import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { AgentEvent, CambiosTurno, Card, ServerPush } from '../shared/types.ts'
import type * as guardado from '../web/src/guardado.ts'
import { componentes } from '../web/src/react-de-prueba.ts'
import type { DatosRecortes } from '../web/src/recortes-datos.ts'
import type { AgentOptions } from './agent.ts'
import { CambiosDeTurnos, TOPES } from './cambios-turno.ts'
import { errorDe } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'
import { enIdioma, textos as textosServidor } from './textos/index.ts'
import { DeshacerTurnos, MOTIVOS as CLAVES } from './deshacer-turno.ts'
import { etapasApi } from './etapas.ts'
import { json, responderError } from './http.ts'
import { recortes } from './recortes.ts'
import { cerrarMotoresOciosos, motorDe } from './motor.ts'
import { huellaGuardada } from './recortes/proyecto.ts'
import { despachar, type Ruta } from './rutas.ts'
import type { Contexto } from './rutas/contexto.ts'
import { rutasSesionesAcciones } from './rutas/sesiones.ts'
import { Sessions } from './sessions.ts'

/*
 * «Deshacer» el último turno, por las rutas de verdad: el agente es simulado (el turno lo abre `send`, y lo que hace lo
 * hace la prueba) y edita por `/api/recortes/acciones`; la persona guarda por las suyas. Nada va a la Papelera del
 * sistema: la de aquí es una carpeta.
 */

/** Con la máquina de las pruebas ocupada, una foto puede tardar más. */
const HOLGADOS = { ...TOPES, ms: 20_000, espera: 30_000 }
const FUENTES = [{ id: 'img-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }]
/** Como lo dejaría alguien a mano: devolverlo tiene que dar estos bytes, no un JSON igual escrito de otra forma. */
const ANTES = `{ "version": 2,\r\n  "clips": {},   "fuentes": ${JSON.stringify(FUENTES)} }\r\n`

type Respuesta = { status: number; datos: Record<string, unknown> }

async function hermit(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), 'hermit-deshacer-'))
  const cwd = join(base, 'estilo')
  const video = join(cwd, 'uno')
  const card = { id: 'x', title: 'X', cwd, produce: 'video', etapas: [{ nombre: 'Video', listo: 'out/*.mp4' }] }
  const cards = [card as unknown as Card]
  const emitir = new Map<string, AgentOptions['onEvent']>()
  const oyentes = new Set<() => void>()
  const avisos: ServerPush[] = []
  /** Lo que llegó a la Papelera: su ruta en el video y lo que tenía. `lleno`: no acepta nada. */
  const papelera = { hay: [] as string[], lleno: false }
  const tirar = async (rutas: string[]) => {
    if (papelera.lleno) return rutas
    for (const r of rutas) {
      papelera.hay.push(readFileSync(r, 'utf8'))
      rmSync(r)
    }
    return []
  }
  const abrir = () => {
    const s = new Sessions(
      join(base, 'hilos'),
      () => {
        for (const o of oyentes) o()
      },
      () => {},
      () => {},
      () => {},
      (opts) => {
        emitir.set(opts.hilo!, opts.onEvent)
        return { send() {}, steer() {}, compact() {}, async interrupt() {}, close() {} }
      }
    )
    Object.assign(s, { cambios: new CambiosDeTurnos(HOLGADOS), deshacer: new DeshacerTurnos(tirar) })
    return s
  }
  const h = { sesiones: abrir() }
  const poner = (ruta: string, texto: string, carpeta = video) => {
    const archivo = join(carpeta, ruta)
    mkdirSync(dirname(archivo), { recursive: true })
    writeFileSync(archivo, texto)
    // De hace un minuto: lo que se escriba después se distingue aunque el disco cuente de 2 en 2 s.
    const fecha = new Date(Date.now() - 60_000)
    utimesSync(archivo, fecha, fecha)
  }
  poner('imagenes/foto.png', 'foto')
  poner('recortes.json', ANTES)

  const sesiones = new Proxy({} as Sessions, {
    get: (_, k) => {
      const v = Reflect.get(h.sesiones, k)
      return typeof v === 'function' ? v.bind(h.sesiones) : v
    }
  })
  const avisar = (m: ServerPush) => void avisos.push(m)
  const editor = recortes(
    base,
    () => cards,
    sesiones,
    () => false,
    () => '',
    avisar
  )
  const rutas: Ruta[] = [
    {
      nombre: 'etapas',
      delega: (req, res, url) => etapasApi(req, res, url, sesiones, cards, avisar, async (f) => f)
    },
    { nombre: 'recortes', delega: (req, res, url) => editor.api(req, res, url) },
    ...rutasSesionesAcciones({ sessions: sesiones, broadcast: avisar } as unknown as Contexto)
  ]
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await despachar(rutas, req, res, new URL(req.url ?? '/', 'http://x')))) json(res, 418, {})
    } catch (error) {
      responderError(res, error)
    }
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  t.after(async () => {
    await new Promise((ok) => servidor.close(ok).closeAllConnections())
    h.sesiones.closeAll()
    await rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })

  const pedir = async (ruta: string, cuerpo: unknown): Promise<Respuesta> => {
    const r = await fetch(url + ruta, { method: 'POST', body: JSON.stringify(cuerpo) })
    return { status: r.status, datos: (await r.json()) as Respuesta['datos'] }
  }
  const eventos = (id: string) => h.sesiones.get(id)!.events
  const cambios = (id: string) => eventos(id).findLast((e): e is CambiosTurno => e.t === 'cambios')!
  const hilo = (carpeta: string | undefined = 'uno') =>
    h.sesiones.create({ cardId: 'x', title: 'Prueba', model: 'codex:prueba', cwd, carpeta }).id
  const empieza = async (id: string) => {
    h.sesiones.send(id, 'Hazlo')
    assert.equal(await h.sesiones.cambios.fotografiado(id), true)
  }
  let at = Date.now()
  /** Acaba el turno y espera su lista. */
  const acaba = async (id: string): Promise<CambiosTurno> => {
    // Cada turno con su `at`, y nunca antes que lo que apuntaron sus acciones.
    at = Math.max(at + 1, Date.now())
    const turno = at
    const llego = () => eventos(id).some((e) => e.t === 'cambios' && e.turno === turno)
    emitir.get(id)!({ t: 'turn_end', at: turno, ok: true })
    await new Promise<void>((ok) => {
      const mirar = () => {
        if (!llego()) return
        oyentes.delete(mirar)
        ok()
      }
      oyentes.add(mirar)
      mirar()
    })
    return cambios(id)
  }
  const accion = async (a: object, proyecto = video) => {
    const r = await pedir('/api/recortes/acciones', { proyecto, acciones: [a] })
    assert.equal(r.status, 200, JSON.stringify(r.datos))
    return (r.datos.resultados as { idempotente: boolean }[])[0]
  }
  /** El agente recorta el clip, por su herramienta. */
  const recorta = (hasta = 2, idempotencyKey?: string) =>
    accion({ tipo: 'trim', clipId: 'img-1', hasta, idempotencyKey })
  const guardaPersona = async (texto = 'De la persona') => {
    const r = await pedir('/api/recortes', {
      proyecto: video,
      recortes: {
        version: 2,
        clips: {},
        fuentes: FUENTES,
        textos: [{ id: 'mio', texto, desde: 0, hasta: 1 }]
      }
    })
    assert.equal(r.status, 200, JSON.stringify(r.datos))
  }
  /** Lo que contesta, sin la `clave` ni los `datos` del error: su frase es la misma los traiga o no. */
  const deshacer = async (id: string, turno: number, que = 'deshacer'): Promise<Respuesta> => {
    const { status, datos } = await pedir(`/api/sessions/${id}/deshacer-turno`, { turno, accion: que })
    const { clave: _, datos: __, ...resto } = datos
    return { status, datos: resto }
  }
  const leer = (ruta: string) => readFileSync(join(video, ruta), 'utf8')
  /** Todo lo que hay en el video, para saber que no se tocó nada. */
  const todo = () =>
    Object.fromEntries(
      readdirSync(video, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => join(d.parentPath, d.name))
        .sort()
        .map((f) => [f, readFileSync(f, 'utf8')])
    )
  return Object.assign(h, {
    ...{ base, cwd, video, url, avisos, papelera, poner, pedir, eventos, cambios, hilo, empieza, acaba, accion },
    ...{ recorta, guardaPersona, deshacer, leer, todo },
    emitir: (id: string, e: AgentEvent) => emitir.get(id)!(e),
    reabrir: () => {
      h.sesiones.closeAll()
      h.sesiones = abrir()
    },
    /** Un turno en que el agente solo recorta el clip. */
    async turno(id = hilo()) {
      await empieza(id)
      await recorta()
      const c = await acaba(id)
      assert.deepEqual(c.deshacer, { accion: 'deshacer' })
      return { id, turno: c.turno }
    }
  })
}
type Hermit = Awaited<ReturnType<typeof hermit>>

test('el agente recorta un clip: deshacer lo deja byte a byte como estaba, y rehacer lo devuelve', async (t) => {
  const h = await hermit(t)
  const { id, turno } = await h.turno()
  const suyo = h.leer('recortes.json')
  assert.notEqual(suyo, ANTES)
  h.avisos.length = 0

  assert.deepEqual(await h.deshacer(id, turno), { status: 200, datos: { ok: true, accion: 'rehacer' } })
  assert.equal(h.leer('recortes.json'), ANTES)
  // El Editor abierto se entera como de una edición del agente, con la huella de ahora.
  const aviso = (): ServerPush[] => [
    { type: 'recortes', proyecto: h.video, evento: 'timeline', huella: huellaGuardada(h.video) }
  ]
  assert.deepEqual(h.avisos, aviso())
  // El hilo recibe los mismos cambios, con lo que se puede hacer ahora.
  const [primero, segundo] = h.eventos(id).filter((e) => e.t === 'cambios')
  assert.deepEqual(segundo, { ...primero, deshacer: { accion: 'rehacer' } })

  h.avisos.length = 0
  assert.deepEqual(await h.deshacer(id, turno, 'rehacer'), { status: 200, datos: { ok: true, accion: 'deshacer' } })
  assert.equal(h.leer('recortes.json'), suyo)
  assert.deepEqual(h.avisos, aviso())
  // Y otra vez.
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal(h.leer('recortes.json'), ANTES)
  assert.deepEqual(h.papelera.hay, [])
  const registro = h.leer('revision/acciones.jsonl').trim().split('\n')
  assert.deepEqual(
    registro.map((l) => JSON.parse(l).tipo),
    ['trim', 'deshacerTurno', 'rehacerTurno', 'deshacerTurno']
  )
  assert.equal(JSON.parse(registro[1]).detalle, 'La persona deshizo lo que el turno cambió en recortes.json.')
})

test('las ediciones a mano vuelven igual, aunque el agente las escribiera sin decirlo', async (t) => {
  const h = await hermit(t)
  h.poner('public/edicion.json', '{"escenas":{"b01":{"entrada":"fundido"}}}')
  h.poner('src/edicion.json', '{"fps":30}')
  const antes = h.todo()
  const id = h.hilo()
  await h.empieza(id)
  writeFileSync(join(h.video, 'public/edicion.json'), '{"escenas":{}}')
  rmSync(join(h.video, 'src/edicion.json'))
  const { turno, deshacer } = await h.acaba(id)
  assert.deepEqual(deshacer, { accion: 'deshacer' })
  assert.equal((await h.deshacer(id, turno)).status, 200)
  rmSync(join(h.video, 'revision'), { recursive: true })
  assert.deepEqual(h.todo(), antes)
  assert.equal((await h.deshacer(id, turno, 'rehacer')).status, 200)
  assert.equal(h.leer('public/edicion.json'), '{"escenas":{}}')
  assert.equal(existsSync(join(h.video, 'src/edicion.json')), false)
  assert.deepEqual(h.papelera.hay, ['{"fps":30}'])
})

/** Cada motivo, como se lee en español. */
const MOTIVOS = Object.fromEntries(
  Object.entries(CLAVES).map(([motivo, clave]) => [motivo, textosServidor('chat')[clave]])
) as Record<keyof typeof CLAVES, string>
/** El motivo como se guarda en el hilo: con la clave que lo dice en otro idioma. */
const conClave = (motivo: string) => {
  const suyo = Object.values(CLAVES).find((c) => textosServidor('chat')[c] === motivo)
  return { motivo, clave: `chat.${suyo}` }
}

/** Lo que pasa mientras el agente recorta, y por qué entonces no se puede deshacer. */
const DURANTE: [que: string, pasa: (h: Hermit, id: string) => unknown, motivo: string][] = [
  ['la persona guarda en el Editor antes que el agente', (h) => h.guardaPersona(), MOTIVOS.persona],
  [
    'la persona guarda la edición a mano',
    async (h, id) => {
      const r = await h.pedir(`/api/sessions/${id}/edicion`, { escenas: { b01: { entrada: 'fundido' } } })
      assert.equal(r.status, 200)
    },
    MOTIVOS.persona
  ],
  [
    'la persona guarda, y el agente lo deja como lo dejó ella',
    async (h) => {
      await h.recorta(3)
      await h.guardaPersona()
    },
    MOTIVOS.persona
  ],
  ['cambia otro archivo', (h) => writeFileSync(join(h.video, 'guion.md'), 'x'), MOTIVOS.otros],
  ['cambia la edición de uno de varios videos', (h) => h.poner('editor/dos/recortes.json', '{}'), MOTIVOS.otros],
  ['se hace un MP4', (h) => h.poner('out/final.mp4', 'x'), MOTIVOS.otros],
  [
    'cambian muchos archivos',
    (h) => {
      for (let i = 0; i < 60; i++) writeFileSync(join(h.video, 'imagenes', `${i}.txt`), 'x')
    },
    MOTIVOS.otros
  ],
  [
    'otro hilo trabaja en la carpeta',
    async (h) => {
      const otro = h.hilo()
      await h.empieza(otro)
      h.emitir(otro, { t: 'turn_end', at: Date.now(), ok: true })
      // Que su segunda foto no llegue a la vez que la del otro.
      h.sesiones.cambios.olvida(otro)
    },
    MOTIVOS.compartida
  ],
  ['queda algo de fondo', (h, id) => h.emitir(id, { t: 'background', tasks: ['un guion'] }), MOTIVOS.fondo],
  [
    'Hermit exporta, y acaba antes que el turno',
    (h, id) => {
      let donde = [join(h.video, 'out')]
      h.sesiones.cambios.escribiendo = () => donde
      h.sesiones.cambios.empieza('testigo', join(h.base, 'nada'), false)
      h.sesiones.cambios.olvida('testigo')
      donde = []
      assert.ok(id)
    },
    MOTIVOS.hermit
  ]
]

for (const [que, pasa, motivo] of DURANTE)
  test(`mientras el agente recorta, ${que}: no se deshace, y no se toca nada`, async (t) => {
    const h = await hermit(t)
    const id = h.hilo()
    await h.empieza(id)
    await pasa(h, id)
    await h.recorta()
    const { turno, deshacer } = await h.acaba(id)
    assert.deepEqual(deshacer, conClave(motivo))
    h.emitir(id, { t: 'background', tasks: [] })
    const antes = h.todo()
    assert.deepEqual(await h.deshacer(id, turno), { status: 409, datos: { error: motivo } })
    assert.deepEqual(h.todo(), antes)
  })

test('un turno que dejó la edición igual no deshace el de antes', async (t) => {
  const h = await hermit(t)
  // De un archivo grande solo se sabe que se volvió a escribir; uno chico igual ni sale en la lista.
  const suyo = JSON.stringify({ version: 2, clips: {}, nota: 'x'.repeat(100_000) })
  const id = h.hilo()
  const escribe = async () => {
    await h.empieza(id)
    writeFileSync(join(h.video, 'recortes.json'), suyo)
    return h.acaba(id)
  }
  const uno = await escribe()
  assert.deepEqual(uno.deshacer, { accion: 'deshacer' })
  const dos = await escribe()
  assert.deepEqual(await h.deshacer(id, dos.turno), { status: 409, datos: { error: MOTIVOS.nada } })
  assert.deepEqual(await h.deshacer(id, uno.turno), { status: 409, datos: { error: MOTIVOS.noUltimo } })
  assert.equal(h.leer('recortes.json'), suyo)
})

test('un turno que no tocó la edición, que la escribió igual o que no se pudo leer lo dice', async (t) => {
  const h = await hermit(t)
  const de = async (hacer: () => void) => {
    const id = h.hilo()
    await h.empieza(id)
    hacer()
    return (await h.acaba(id)).deshacer
  }
  assert.deepEqual(await de(() => writeFileSync(join(h.video, 'guion.md'), 'x')), conClave(MOTIVOS.otros))
  // De un archivo grande solo se sabe que se volvió a escribir.
  const grande = JSON.stringify({ version: 2, clips: {}, nota: 'x'.repeat(100_000) })
  h.poner('recortes.json', grande)
  // No hay nada que ofrecer, ni pedírselo al agente: van los cambios solos. La ruta sí dice por qué, y no toca nada.
  const id = h.hilo()
  await h.empieza(id)
  writeFileSync(join(h.video, 'recortes.json'), grande)
  const sinNada = await h.acaba(id)
  assert.deepEqual(
    sinNada.lista.map((c) => c.ruta),
    ['recortes.json']
  )
  assert.equal('deshacer' in sinNada, false)
  const antes = h.todo()
  for (const que of ['deshacer', 'rehacer'])
    assert.deepEqual(await h.deshacer(id, sinNada.turno, que), { status: 409, datos: { error: MOTIVOS.nada } })
  assert.deepEqual(h.todo(), antes)
  // Una carpeta con ese nombre no es la edición, y tampoco es que no hubiera.
  mkdirSync(join(h.video, 'src', 'edicion.json'), { recursive: true })
  assert.deepEqual(await de(() => writeFileSync(join(h.video, 'recortes.json'), '{}')), conClave(MOTIVOS.sinCopia))
})

/** Lo que pasa después del turno y antes de pulsar «Deshacer». */
const DESPUES: [que: string, pasa: (h: Hermit, id: string, turno: number) => unknown, motivo: string][] = [
  ['la persona guardó', (h) => h.guardaPersona(), MOTIVOS.cambio],
  ['otro de los tres archivos cambió', (h) => h.poner('public/edicion.json', '{}'), MOTIVOS.cambio],
  ['la edición se borró', (h) => rmSync(join(h.video, 'recortes.json')), MOTIVOS.cambio],
  ['el agente trabaja', (h, id) => h.empieza(id), MOTIVOS.trabajando],
  ['algo trabaja de fondo', (h, id) => h.emitir(id, { t: 'background', tasks: ['algo'] }), MOTIVOS.enFondo],
  ['otro hilo trabaja en la carpeta', (h) => h.empieza(h.hilo()), MOTIVOS.otroHilo],
  [
    'otro hilo trabaja de fondo en la carpeta de la card',
    async (h) => {
      const otro = h.sesiones.create({ cardId: 'x', title: 'Otro', model: 'codex:prueba', cwd: h.cwd }).id
      await h.empieza(otro)
      h.emitir(otro, { t: 'background', tasks: ['algo'] })
      h.emitir(otro, { t: 'turn_end', at: 1, ok: true })
      h.sesiones.cambios.olvida(otro)
    },
    MOTIVOS.otroHilo
  ],
  [
    'se exporta un video de la carpeta',
    (h) => (h.sesiones.cambios.escribiendo = () => [join(h.video, 'editor', 'dos')]),
    MOTIVOS.escribiendo
  ],
  [
    'hubo otro turno, que no cambió nada',
    async (h, id, turno) => {
      await h.empieza(id)
      h.emitir(id, { t: 'turn_end', at: turno + 1, ok: true })
      h.sesiones.cambios.olvida(id)
      await new Promise(setImmediate)
    },
    MOTIVOS.noUltimo
  ],
  ['Hermit se reinició', (h) => h.reabrir(), MOTIVOS.olvidado],
  [
    'el hilo pasó a otra carpeta',
    (h, id) => {
      mkdirSync(join(h.cwd, 'dos'))
      h.sesiones.setCarpeta(id, 'dos')
    },
    MOTIVOS.carpeta
  ],
  [
    'la carpeta de la edición es ahora un enlace a otra',
    (h) => {
      mkdirSync(join(h.base, 'fuera'))
      // En Windows, una unión (`junction`) no pide permisos de administrador.
      symlinkSync(join(h.base, 'fuera'), join(h.video, 'public'), 'junction')
    },
    MOTIVOS.sinLeer
  ]
]

for (const [que, pasa, motivo] of DESPUES)
  test(`después del turno, ${que}: se niega, y no se toca nada`, async (t) => {
    const h = await hermit(t)
    const { id, turno } = await h.turno()
    await pasa(h, id, turno)
    const [antes, eventos] = [h.todo(), h.eventos(id).length]
    assert.deepEqual(await h.deshacer(id, turno), { status: 409, datos: { error: motivo } })
    assert.deepEqual(h.todo(), antes)
    assert.equal(h.eventos(id).length, eventos)
  })

test('tampoco se rehace encima de lo que la persona guardó después de deshacer', async (t) => {
  const h = await hermit(t)
  const { id, turno } = await h.turno()
  assert.deepEqual((await h.deshacer(id, turno, 'rehacer')).datos, { error: MOTIVOS.sinDeshacer })
  await h.deshacer(id, turno)
  assert.deepEqual((await h.deshacer(id, turno)).datos, { error: MOTIVOS.deshecho })
  await h.guardaPersona()
  const antes = h.todo()
  assert.deepEqual(await h.deshacer(id, turno, 'rehacer'), { status: 409, datos: { error: MOTIVOS.cambio } })
  assert.deepEqual(h.todo(), antes)
})

test('un turno no hereda lo que la persona guardó antes, y resumir el chat no quita el «Deshacer»', async (t) => {
  const h = await hermit(t)
  await h.guardaPersona()
  const suyo = h.leer('recortes.json')
  const { id, turno } = await h.turno()
  h.sesiones.compactar(id)
  assert.deepEqual((await h.deshacer(id, turno)).datos, { error: MOTIVOS.trabajando })
  h.emitir(id, { t: 'turn_end', at: turno + 1, ok: true })
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal(h.leer('recortes.json'), suyo)
})

test('un archivo que no existía antes del turno va a la Papelera, y rehacer lo devuelve', async (t) => {
  const h = await hermit(t)
  rmSync(join(h.video, 'recortes.json'))
  const id = h.hilo()
  await h.empieza(id)
  h.poner('recortes.json', ANTES)
  h.poner('public/edicion.json', '{"capas":{}}')
  const { turno } = await h.acaba(id)
  assert.deepEqual(await h.deshacer(id, turno), { status: 200, datos: { ok: true, accion: 'rehacer' } })
  assert.equal(existsSync(join(h.video, 'recortes.json')), false)
  assert.equal(existsSync(join(h.video, 'public/edicion.json')), false)
  assert.deepEqual(h.papelera.hay, [ANTES, '{"capas":{}}'])
  assert.deepEqual(readdirSync(join(h.video, 'revision')), ['acciones.jsonl'])
  assert.equal((await h.deshacer(id, turno, 'rehacer')).status, 200)
  assert.equal(h.leer('recortes.json'), ANTES)

  // Sin Papelera (un Linux sin escritorio, un permiso negado) no se borra: se queda a la vista y se dice.
  h.papelera.lleno = true
  const { status, datos } = await h.deshacer(id, turno)
  assert.equal(status, 200)
  const [, donde] = /se quedó en (revision\/deshecho-\w+)\.$/.exec(String(datos.aviso)) ?? []
  assert.equal(h.leer(`${donde}/recortes.json`), ANTES)
  assert.equal(h.leer(`${donde}/public/edicion.json`), '{"capas":{}}')
})

test('dos peticiones a la vez deshacen una sola vez', async (t) => {
  const h = await hermit(t)
  const { id, turno } = await h.turno()
  const dos = await Promise.all([h.deshacer(id, turno), h.deshacer(id, turno)])
  assert.deepEqual(dos.map((r) => r.status).sort(), [200, 409])
  assert.deepEqual(dos.find((r) => r.status === 409)?.datos, { error: MOTIVOS.deshecho })
  assert.equal(h.leer('recortes.json'), ANTES)
  assert.equal(h.leer('revision/acciones.jsonl').match(/deshacerTurno/g)?.length, 1)
})

test('si un archivo no se deja escribir, el otro vuelve a como estaba', async (t) => {
  const h = await hermit(t)
  h.poner('public/edicion.json', '{"a":1}')
  const id = h.hilo()
  await h.empieza(id)
  await h.recorta()
  writeFileSync(join(h.video, 'public/edicion.json'), '{"a":2}')
  const { turno } = await h.acaba(id)
  // El temporal de `guardar()` no se puede escribir: hay una carpeta con su nombre.
  const estorbo = join(h.video, 'public/edicion.json.tmp')
  mkdirSync(estorbo)
  const antes = h.todo()
  const r = await h.deshacer(id, turno)
  assert.equal(r.status, 409)
  assert.match(String(r.datos.error), /^No se pudo escribir la edición del video, y quedó como estaba: /)
  assert.deepEqual(h.todo(), antes)
  // Y no se dio por deshecho.
  rmSync(estorbo, { recursive: true })
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal(h.leer('public/edicion.json'), '{"a":1}')
})

test('la carpeta de un video que ya no está no se revive', async (t) => {
  const h = await hermit(t)
  const id = h.hilo()
  await h.empieza(id)
  rmSync(join(h.video, 'recortes.json'))
  const { turno } = await h.acaba(id)
  renameSync(h.video, `${h.video}-otra`)
  assert.equal((await h.deshacer(id, turno)).status, 409)
  assert.equal(existsSync(h.video), false)
})

test('lo que se deshizo se puede volver a pedir con la misma llave, y lo que se rehízo no se repite', async (t) => {
  const h = await hermit(t)
  const id = h.hilo()
  await h.recorta(4, 'de-antes')
  // Las acciones se apuntan por su hora: que la del turno no caiga en el mismo milisegundo.
  const apuntada = JSON.parse(h.leer('revision/acciones.jsonl')).ts
  while (Date.now() <= apuntada) await new Promise(setImmediate)
  await h.empieza(id)
  await h.recorta(2, 'corte')
  const { turno } = await h.acaba(id)
  const hecho = h.leer('recortes.json')
  await h.deshacer(id, turno)
  await h.deshacer(id, turno, 'rehacer')
  assert.equal((await h.recorta(2, 'corte')).idempotente, true)
  assert.equal(h.leer('recortes.json'), hecho)
  await h.deshacer(id, turno)
  assert.equal((await h.recorta(4, 'de-antes')).idempotente, true)
  assert.equal((await h.recorta(2, 'corte')).idempotente, false)
  assert.equal(h.leer('recortes.json'), hecho)
  assert.equal((await h.recorta(2, 'corte')).idempotente, true)
})

test('un hilo que no existe es 404', async (t) => {
  const h = await hermit(t)
  assert.equal((await h.deshacer('nadie', 1)).status, 404)
})

/* ---------- Con el Editor abierto: su guardado de verdad (`web/src/guardado.ts`) ---------- */

async function conEditor(t: TestContext, h: Hermit) {
  const escribe: string[] = []
  const deVerdad = globalThis.fetch
  Object.assign(globalThis, { addEventListener() {} })
  const pedir = ((ruta: string, init?: RequestInit) => {
    if (init?.method === 'POST' && ruta.startsWith('/')) escribe.push(ruta)
    return deVerdad(ruta.startsWith('/') ? h.url + ruta : ruta, init)
  }) as typeof fetch
  globalThis.fetch = pedir
  t.after(() => void (globalThis.fetch = deVerdad))
  const m = await componentes<typeof guardado>(`export * from './guardado'`, /^\.\/Iconos$/)
  const leer = async () =>
    (await (await fetch(`${h.url}/api/recortes?proyecto=${encodeURIComponent(h.video)}`)).json()) as DatosRecortes
  const copia = m.copiaDe('uno', { proyecto: h.video } as never, await leer(), true)
  m.abrirCopia(copia, () => {})
  return {
    /** Lo que mandó a guardar. */
    escribe,
    falta: () => m.faltaGuardar(copia),
    guardar: () => m.guardarLinea(copia),
    /** Lo que hace al oír el aviso `recortes`, sin nada a medias. */
    oir: async () => m.juntar(copia, await leer()),
    texto: (texto: string) =>
      m.editar(copia, {
        type: 'MUTAR',
        fn: (p) => ({ ...p, textos: [...(p.textos ?? []), { id: 'mio', texto, desde: 0, hasta: 1 }] })
      })
  }
}

test('un Editor abierto sin cambios no guarda solo tras lo del agente: el turno se deshace y se rehace', async (t) => {
  const h = await hermit(t)
  const e = await conEditor(t, h)
  const id = h.hilo()
  await h.empieza(id)
  await h.recorta()
  await h.accion({ tipo: 'addText', texto: 'Del agente', desde: 0, hasta: 1 })
  await e.oir()
  assert.equal(e.falta(), false)
  assert.equal(await e.guardar(), true)
  const { turno, deshacer } = await h.acaba(id)
  assert.deepEqual(deshacer, { accion: 'deshacer' })
  assert.equal((await h.deshacer(id, turno)).status, 200)
  await e.oir()
  assert.equal(e.falta(), false)
  assert.equal((await h.deshacer(id, turno, 'rehacer')).status, 200)
  await e.oir()
  assert.equal(e.falta(), false)
  assert.deepEqual(e.escribe, [])
})

test('un cambio de la persona sin guardar sobrevive, se deshaga antes o después de guardarse', async (t) => {
  const h = await hermit(t)
  const e = await conEditor(t, h)
  const { id, turno } = await h.turno()
  await e.oir()
  e.texto('Mío')
  // Primero se deshace: el guardado encuentra otra huella, junta y escribe las dos cosas.
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal(await e.guardar(), true)
  const doc = JSON.parse(h.leer('recortes.json'))
  assert.deepEqual(
    doc.textos.map((x: { texto: string }) => x.texto),
    ['Mío']
  )
  assert.deepEqual(doc.clips, {}, 'el recorte del agente sigue deshecho')
  assert.deepEqual((await h.deshacer(id, turno, 'rehacer')).datos, { error: MOTIVOS.cambio })

  // Primero se guarda: deshacer se niega.
  const otro = await h.turno()
  await e.oir()
  e.texto('Otro mío')
  assert.equal(await e.guardar(), true)
  const suyo = h.leer('recortes.json')
  assert.deepEqual((await h.deshacer(otro.id, otro.turno)).datos, { error: MOTIVOS.cambio })
  assert.equal(h.leer('recortes.json'), suyo)
})

test('la vista en vivo relee lo deshecho, aunque sea justo lo último que guardó la persona desde ella', {
  timeout: 60_000
}, async (t) => {
  const h = await hermit(t)
  for (const m of ['@remotion/player', 'remotion', 'esbuild/lib'])
    mkdirSync(join(h.video, 'node_modules', m), { recursive: true })
  h.poner('node_modules/esbuild/lib/main.js', 'module.exports = {}')
  h.poner('src/index.ts', '')
  h.poner('public/edicion.json', '{}')
  let avisado = () => {}
  const vista = () => motorDe(h.video, () => avisado())!
  /** Espera a que la vista diga que hay otra edición que leer. */
  const relee = (n: number) =>
    new Promise<void>((ok) => {
      const mirar = () => void (vista().edicion >= n && ok())
      avisado = mirar
      mirar()
    })
  vista()
  t.after(() => {
    const luego = Date.now() + 3_600_000
    t.mock.method(Date, 'now', () => luego)
    cerrarMotoresOciosos([])
  })
  const id = h.hilo()
  const r = await h.pedir(`/api/sessions/${id}/edicion`, { escenas: { b01: { entrada: 'fundido' } } })
  assert.equal(r.status, 200)
  const suya = h.leer('public/edicion.json')
  const antes = vista().edicion

  await h.empieza(id)
  writeFileSync(join(h.video, 'public', 'edicion.json'), '{"escenas":{"b01":{"entrada":"corte"}}}')
  await relee(antes + 1)
  const { turno, deshacer } = await h.acaba(id)
  assert.deepEqual(deshacer, { accion: 'deshacer' })
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal(h.leer('public/edicion.json'), suya)
  await relee(antes + 2)
})

test('en inglés: el motivo se guarda con su clave y se dice en los dos idiomas, y el registro del agente no cambia', async (t) => {
  t.after(() => ponerIdioma('es-419'))
  const h = await hermit(t)
  const id = h.hilo()
  await h.empieza(id)
  await h.recorta()
  ponerIdioma('en')
  const { turno } = await h.acaba(id)
  assert.equal((await h.deshacer(id, turno)).status, 200)
  assert.equal((await h.deshacer(id, turno)).datos.error, 'This turn is already undone.')
  assert.match(
    h.leer('revision/acciones.jsonl'),
    /"detalle":"La persona deshizo lo que el turno cambió en recortes\.json\."/
  )

  const otro = h.hilo()
  await h.empieza(otro)
  writeFileSync(join(h.video, 'guion.md'), 'x')
  const { deshacer } = await h.acaba(otro)
  assert.ok(deshacer && 'motivo' in deshacer)
  assert.equal(deshacer.motivo, 'This turn changed more than the video edit, and that can’t be undone.')
  ponerIdioma('es-419')
  assert.equal(enIdioma(deshacer.motivo, deshacer), MOTIVOS.otros)
})

test('el error de deshacer lleva su clave, y lo que falla al escribir, sus datos', () => {
  const d = new DeshacerTurnos(async () => [])
  const ahora = { carpeta: 'x', posterior: false }
  const clave = (f: () => unknown) => {
    try {
      f()
    } catch (e) {
      return errorDe(e)
    }
  }
  assert.deepEqual(
    clave(() => d.hacer('a', 1, 'deshacer', { ...ahora, impide: CLAVES.trabajando })),
    { error: MOTIVOS.trabajando, clave: 'chat.turnoTrabajando' }
  )
  assert.equal(clave(() => d.hacer('a', 1, 'deshacer', ahora))?.clave, 'chat.turnoOlvidado')
  assert.equal(
    enIdioma('', { clave: 'chat.turnoAMedias', datos: [['a.json', 'b.json'], 'EBUSY'] }),
    'No se pudo escribir la edición del video, y a.json y b.json quedaron a medias: EBUSY'
  )
})
