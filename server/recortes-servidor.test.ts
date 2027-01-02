import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { SHARE_ENV, Worker } from 'node:worker_threads'
import { type Bloqueo, CLIPS, cpuSostenida, hacerProyecto, type Paso, recorrer } from '../scripts/editor-de-prueba.ts'
import { mensaje } from '../shared/errores.ts'
import { ajusteBase, type ClipRecorte, huellaDeCapa } from '../shared/recortes.ts'
import { json as responder, responderError } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes, wavDeLinea } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import * as previa from '../web/src/reproduccion-clips.ts'

/*
 * La API del Editor (`server/recortes.ts`) sobre el proyecto de `npm run medir-editor`: lo que contesta cada ruta,
 * comparado con lo que dice ffprobe del disco, y que atenderlo no detenga el servidor (Spec 14, fase A). Sin FFmpeg,
 * se salta.
 *
 * La API corre en su propio hilo (un `Worker`) y el test le pide por HTTP, como la web. En el mismo hilo, la CPU del
 * `fetch` del test (el de Node, en JavaScript, que procesa cada respuesta) contaba como trabajo del servidor: era casi
 * todo lo de las vueltas más pesadas, y en el Mac Intel del CI llegó a 61 ms con las 20 tiras (#118). En la app, quien
 * pide es el navegador, en otro proceso.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEnHilo>> | undefined

/**
 * Lo que corre en el hilo de la API: `servirEditor`, y lo que se detuvo ese hilo cuando el test lo pide. Con un
 * `Estorbo`, una ruta trabaja `ms` de CPU sin soltarse las primeras `veces` que la piden.
 */
const EN_HILO = `const { parentPort, workerData } = require('node:worker_threads')
import(workerData.modulo).then(async ({ servirEditor, crearLazo, vigilarProgramas, trabajarSinSoltar }) => {
  let estorbo
  const editor = await servirEditor(workerData.trabajo, undefined, (ruta) => {
    if (ruta === estorbo?.ruta && estorbo.veces-- > 0) trabajarSinSoltar(estorbo.ms)
  })
  let programas
  let lazo
  parentPort.on('message', async (pide) => {
    if (typeof pide === 'object') {
      estorbo = pide
      parentPort.postMessage(null)
    } else if (pide === 'vigilar') {
      programas = vigilarProgramas()
      lazo = crearLazo(programas.cpu)
      parentPort.postMessage(null)
    } else if (pide === 'paso') parentPort.postMessage(await lazo.paso())
    else if (pide === 'total') parentPort.postMessage(await lazo.total())
    else if (pide === 'soltar') {
      programas.soltar()
      parentPort.postMessage({ sincronos: programas.sincronos, porVuelta: programas.porVuelta() })
    } else if (pide === 'cerrar') parentPort.postMessage(await editor.cerrar())
  })
  parentPort.postMessage(editor.base)
})`

type Estorbo = { ruta: string; veces: number; ms: number }

/** `servirEditor` en otro hilo. `pedir` le pregunta y espera su respuesta, de una en una. */
async function servirEnHilo(trabajo: string) {
  const modulo = pathToFileURL(join(import.meta.dirname, '..', 'scripts', 'editor-de-prueba.ts')).href
  // El entorno de este proceso, no una copia: en Windows la copia de un Worker distingue `Path` de `PATH`, y
  // `aplicarEntorno` (`server/almacenamiento.ts`) dejaba un `PATH` nuevo sin FFmpeg.
  const hilo = new Worker(EN_HILO, { eval: true, env: SHARE_ENV, workerData: { modulo, trabajo } })
  const pedir = <T>(que?: string | Estorbo) =>
    new Promise<T>((listo, fallo) => {
      hilo.once('message', listo).once('error', fallo)
      if (que) hilo.postMessage(que)
    }).finally(() => hilo.removeAllListeners('error'))
  const base = await pedir<string>()
  return {
    base,
    pedir,
    cerrar: async () => {
      await pedir('cerrar')
      await hilo.terminate()
    }
  }
}

before(async () => {
  if (!hayFfmpeg) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-editor-'))
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'))
  editor = await servirEnHilo(join(carpeta, 'trabajo'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function base(): string {
  if (!editor) throw new Error('La API del Editor no arrancó')
  return editor.base
}
const q = () => `proyecto=${encodeURIComponent(proyecto)}`
async function pedir(ruta: string, init?: RequestInit) {
  const r = await fetch(`${base()}${ruta}`, init)
  return { status: r.status, tipo: r.headers.get('content-type'), cuerpo: Buffer.from(await r.arrayBuffer()) }
}
const pedirCon = (ruta: string, init?: RequestInit) => fetch(`${base()}${ruta}`, init)
const json = async (ruta: string, init?: RequestInit) => JSON.parse((await pedir(ruta, init)).cuerpo.toString('utf8'))

/**
 * Lo que ffprobe dice del archivo, como lo preguntaba `recortes.ts` antes de Spec 14. Sin detener el hilo, que es
 * también el del servidor: con la máquina ocupada, unos segundos detenido y el servidor cerraba la conexión que el
 * `fetch` siguiente iba a reusar (ECONNRESET).
 */
const ffprobe = (ruta: string, args: string[]) =>
  new Promise<string>((listo) =>
    execFile('ffprobe', ['-v', 'error', ...args, ruta], (_e, stdout) => listo(stdout ?? ''))
  )
const duracionDelVideo = async (ruta: string) =>
  (
    await ffprobe(ruta, [
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=duration:format=duration',
      '-of',
      'default=nw=1:nk=1'
    ])
  )
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)[0] ?? 0
const duracion = async (ruta: string) =>
  Math.max(0, Number((await ffprobe(ruta, ['-show_entries', 'format=duration', '-of', 'csv=p=0'])).trim()) || 0)

/**
 * Pasa una vez por las rutas del recorrido (`recorrer`) sobre otro proyecto, de un clip, que luego se borra: el hilo
 * compila su código, carga lo que carga la primera vez y lanza su primer programa. Eso lo paga una sola vez la app al
 * abrir el Editor, y en el Mac Intel del CI llegó a 66 ms de CPU de una vez (#279). Lo que el servidor guarda de cada
 * proyecto (duraciones, tiras, lo medido) va por su ruta: el proyecto de la medida sigue en frío.
 */
async function calentar() {
  const otro = join(dirname(proyecto), 'calentar')
  for (const n of ['clips/esc-01.mp4', 'audio/musica.wav']) cpSync(join(proyecto, n), join(otro, n))
  const qo = `proyecto=${encodeURIComponent(otro)}`
  const bien = async (ruta: string, init?: RequestInit) => {
    const r = await pedir(ruta, init)
    assert.equal(r.status, 200, `${ruta}: ${r.cuerpo.toString('utf8').slice(0, 200)}`)
    return r.cuerpo
  }
  try {
    await bien(`/api/recortes?${qo}`)
    for (let i = 0; ; i++) {
      const { fuentes } = JSON.parse((await bien(`/api/recortes/tiras?${qo}`)).toString('utf8'))
      const f = fuentes['esc-01'] as { v: string; listas: number[]; pendientes: number }
      if (!f.pendientes) {
        await bien(`/api/recortes/tiras/hoja?${qo}&v=${f.v}&hoja=${f.listas[0]}`)
        break
      }
      assert.ok(i < 600, 'la tira del proyecto de calentar no termina')
      await new Promise((listo) => setTimeout(listo, 100))
    }
    await bien(`/api/recortes/audios?${qo}`)
    await bien(`/api/recortes/onda?${qo}&src=audio/musica.wav`)
    const recortes = { version: 2, clips: { 'esc-01': { desde: 1 } } }
    await bien('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto: otro, recortes }) })
  } finally {
    rmSync(otro, { recursive: true, force: true })
  }
}

/** Las veces que se recorre el Editor para juzgarlo: siempre todas, salgan como salgan. */
const PASADAS = 3
type Medida = { pasadas: Paso[][]; sincronos: string[]; porVuelta: number }

/** Recorre el Editor una vez por proyecto, vigilando el hilo de la API. */
async function medirPasadas(proyectos: string[]): Promise<Medida> {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const { pedir } = editor
  const pasadas: Paso[][] = []
  await pedir('vigilar')
  try {
    for (const p of proyectos) {
      const { pasos } = await recorrer(base(), p, {
        paso: () => pedir<Bloqueo>('paso'),
        total: () => pedir<Bloqueo>('total')
      })
      pasadas.push(pasos)
    }
  } finally {
    // Lo que guardó el recorrido (un recorte) no entra en las demás pruebas.
    for (const p of proyectos) rmSync(join(p, 'recortes.json'), { force: true })
  }
  return { pasadas, ...(await pedir<{ sincronos: string[]; porVuelta: number }>('soltar')) }
}

const ms = (n = Number.NaN) => `${Math.round(n)} ms`

/** Cada paso con lo que dio en cada pasada, y qué estaba haciendo el hilo en la más larga. */
function contar({ pasadas, porVuelta }: Medida): string {
  const lineas = cpuSostenida(pasadas).map(({ nombre, veces, mediana }) => {
    const pasos = pasadas.map((p) => p.find((x) => x.nombre === nombre))
    const peor = pasos.reduce((a, b) => ((b?.cpu ?? 0) > (a?.cpu ?? 0) ? b : a))
    const reloj = Math.max(...pasos.map((p) => p?.bloqueo ?? 0))
    const lanzar = Math.max(...pasos.map((p) => p?.lanzar ?? 0))
    const p = peor?.pico
    const pico = p
      ? `; la más larga: ${ms(p.usuario)} en el código y ${ms(p.sistema)} en el sistema, en ${ms(p.reloj)} de reloj, ` +
        `${p.vueltas} vueltas, ${p.avisos} avisos y ${ms(p.basura)} de basura`
      : ''
    return (
      `${nombre}: ${pasos.map((x) => ms(x?.ms)).join(', ')}; CPU sin soltarse ${veces.map(ms).join(', ')} ` +
      `(mediana ${ms(mediana)}), reloj ${ms(reloj)}, lanzando ${ms(lanzar)}${pico}`
    )
  })
  return [`${porVuelta} programas lanzados sin soltarse`, ...lineas].join('\n')
}

/** Falla si atender las peticiones detiene el servidor. */
function juzgar(m: Medida) {
  // Un programa síncrono detiene todo lo que dure el programa.
  const cuales = [...new Set(m.sincronos)].join(', ')
  assert.equal(m.sincronos.length, 0, `${m.sincronos.length} programas síncronos (${cuales})`)
  // Lanzar uno detiene de 10 a 15 ms en Linux: más de 4 seguidos pasan de 50 ms (`fila` de `server/medios.ts`).
  assert.ok(m.porVuelta <= 4, `${m.porVuelta} programas lanzados sin soltar el servidor`)
  // El trabajo del propio hilo (JSON, lecturas síncronas, cálculos). La CPU de lanzar los programas no entra: ya se
  // cuentan arriba, y lo que cuesta cada uno cambia mucho con el sistema.
  for (const { nombre, mediana } of cpuSostenida(m.pasadas))
    assert.ok(mediana < 50, `el servidor trabaja ${ms(mediana)} de CPU sin soltarse en «${nombre}»:\n${contar(m)}`)
}

// Va primero, con los datos en frío: lo que el servidor ya midió de este proyecto no cuenta. El código sí va caliente
// (`calentar`): lo que se mide es lo que cada petición detiene al servidor, no lo que cuesta su primera vez en el hilo.
//
// Lo que detiene al servidor se cuenta en unidades que no cambian con la máquina: con la CPU ocupada por otros (los
// demás tests de `npm test` corren a la vez), el sistema le quita el núcleo al hilo y el reloj pasaba de 50 ms aunque el
// código estuviera bien. `npm run medir-editor` sigue dando los milisegundos de reloj, en su propio proceso. Se mide el
// hilo de la API, no el del test (`servirEnHilo`).
//
// Tampoco la CPU del hilo es exacta: en las máquinas virtuales del CI, un cálculo fijo en un hilo aparte, sin memoria ni
// disco, cuesta 16 ms en el Mac Intel y a veces marca 70 (#395). Por eso se juzga la mediana de `PASADAS` recorridos
// iguales y no el peor momento de uno: el trabajo de una ruta (un cálculo, una lectura síncrona) se repite en todos, y un
// pico suelto sale en uno.
test('atender las peticiones del Editor no detiene el servidor más de 50 ms', { skip: !hayFfmpeg }, async (t) => {
  await calentar()
  // Cada pasada con su copia: otra ruta es otro proyecto para el servidor, sin nada medido.
  const copias = Array.from({ length: PASADAS - 1 }, (_, i) => join(dirname(proyecto), `pasada-${i + 1}`))
  try {
    for (const c of copias) cpSync(proyecto, c, { recursive: true })
    const m = await medirPasadas([...copias, proyecto])
    t.diagnostic(contar(m))
    juzgar(m)
  } finally {
    for (const c of copias) rmSync(c, { recursive: true, force: true })
  }
})

/**
 * Las pasadas de la prueba que mete un pico a propósito: más que `PASADAS`. La mediana de tres aguanta un solo pico, y el
 * nuestro ya lo gasta: con otro de la máquina (54 ms en el Mac Intel) la prueba fallaba con el código bien (#771). Con
 * cinco caben los dos, y hacen falta tres lentas para fallar.
 */
const PASADAS_CON_PICO = PASADAS + 2

/** Una medida con la CPU de cada pasada ya puesta, para comprobar el juicio sin medir nada. */
const medidaDe = (...cpus: number[]): Medida => ({
  pasadas: cpus.map((cpu) => [{ nombre: 'Las 20 tiras', ms: cpu, bloqueo: cpu, cpu }]),
  sincronos: [],
  porVuelta: 0
})

// Las cifras son las del CI (#771): nuestro pico (83 ms), el de la máquina (54) y la ruta como es (12).
test('el pico puesto y otro de la máquina caben en las pasadas; una ruta lenta en la mayoría, no', () => {
  const lenta = /de CPU sin soltarse en «Las 20 tiras/
  assert.throws(() => juzgar(medidaDe(83, 54, 12)), lenta, 'con tres pasadas no caben los dos picos')
  const conLentas = (...lentas: number[]) =>
    medidaDe(...lentas, ...Array.from({ length: PASADAS_CON_PICO - lentas.length }, () => 12))
  assert.doesNotThrow(() => juzgar(conLentas(83, 54)))
  assert.throws(() => juzgar(conLentas(83, 54, 80)), lenta, 'lenta en la mayoría')
  assert.throws(() => juzgar(medidaDe(...Array.from({ length: PASADAS_CON_PICO }, () => 80))), lenta, 'lenta en todas')
  // La medida de verdad sigue con `PASADAS`: dos lentas de tres bastan.
  assert.throws(() => juzgar(medidaDe(80, 80, 12)), lenta)
})

// Los dos sentidos de la medida, con el mismo recorrido y el mismo juicio. El proyecto ya está medido: es rápido. El
// pico suelto va con `PASADAS_CON_PICO`; la ruta siempre lenta sale en todas, y le bastan las de la medida de verdad.
test('una ruta que trabaja 80 ms sin soltarse falla; un pico suelto, no', { skip: !hayFfmpeg }, async () => {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const { pedir } = editor
  const veces = (n: number) => Array.from({ length: n }, () => proyecto)
  const ruta = '/api/recortes/tiras'
  try {
    await pedir({ ruta, ms: 80, veces: 1 })
    const suelto = await medirPasadas(veces(PASADAS_CON_PICO))
    const picos = suelto.pasadas.flat().filter((p) => (p.cpu ?? 0) >= 50)
    assert.ok(picos.length >= 1, `el pico no se midió:\n${contar(suelto)}`)
    juzgar(suelto)

    await pedir({ ruta, ms: 80, veces: Number.POSITIVE_INFINITY })
    const lenta = await medirPasadas(veces(PASADAS))
    assert.throws(() => juzgar(lenta), /de CPU sin soltarse en «Las 20 tiras/)
  } finally {
    await pedir({ ruta: '', ms: 0, veces: 0 })
  }
})

test('GET /api/recortes contesta los clips con la duración y la fecha de su archivo', {
  skip: !hayFfmpeg
}, async () => {
  const nombres = readdirSync(join(proyecto, 'clips')).sort()
  assert.equal(nombres.length, CLIPS)
  const clips = await Promise.all(
    nombres.map(async (f) => {
      const ruta = join(proyecto, 'clips', f)
      return {
        nombre: f.replace('.mp4', ''),
        ruta: ruta.replaceAll('\\', '/'),
        src: `clips/${f}`,
        duracion: await duracionDelVideo(ruta),
        mtime: Math.round(statSync(ruta).mtimeMs),
        ...ajusteBase()
      }
    })
  )
  const d = await json(`/api/recortes?${q()}`)
  assert.match(d.huella, /^[0-9a-f]{16}$/)
  assert.deepEqual(d, {
    proyecto,
    huella: d.huella,
    modo: 'clips',
    clips,
    audios: [],
    textos: [],
    subtitulos: [],
    portada: { existe: false, vertical: true },
    estado: { estado: 'listo' }
  })
  // Otra vez, igual: lo que ya se midió se reusa sin cambiar la respuesta.
  assert.deepEqual(await json(`/api/recortes?${q()}`), d)
})

test('guardar un recorte cambia lo que contestan el GET y la línea de tiempo', { skip: !hayFfmpeg }, async () => {
  const recortes = { version: 2, clips: { 'esc-02': { desde: 1, hasta: 4 } }, orden: ['esc-02', 'esc-01'] }
  const g = await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.equal(g.ok, true)
  const d = await json(`/api/recortes?${q()}`)
  const c = d.clips.find((x: { nombre: string }) => x.nombre === 'esc-02')
  assert.equal(c.desde, 1)
  assert.equal(c.hasta, 4)
  assert.equal(d.orden[0], 'esc-02')
  const t = await json(`/api/recortes/timeline?${q()}`)
  assert.equal(t.clips.length, CLIPS)
  assert.equal(t.bloques[0].clip, 'esc-02')
  assert.equal(t.bloques[0].duracion, 3)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})

// Los ajustes de una transición (`transicionParams`, Spec 22.D2) llegan al Editor y vuelven iguales al guardar, sin que
// nadie los toque: en un clip, en una copia y en un corte de dentro. La línea que lee el agente también los trae.
test('abrir y guardar no pierde los ajustes de las transiciones', { skip: !hayFfmpeg }, async () => {
  const archivo = join(proyecto, 'recortes.json')
  const recortes = {
    version: 2,
    clips: {
      'esc-01': {
        transicion: 'giro',
        transicionDur: 0.8,
        transicionParams: { dir: 'izquierda', fuerza: 0.8 },
        cortes: [{ t: 2, transicion: 'empuje', transicionParams: { dir: 'arriba', curva: 'lineal' } }]
      },
      'esc-01~p1': { fuente: 'esc-01', transicion: 'zoom', transicionParams: { fuerza: 0.2 } }
    },
    orden: ['esc-01', 'esc-01~p1', 'esc-02']
  }
  try {
    assert.equal(
      (await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })).ok,
      true
    )
    const antes = JSON.parse(readFileSync(archivo, 'utf8')).clips
    assert.deepEqual(antes['esc-01'].transicionParams, recortes.clips['esc-01'].transicionParams)
    // Lo que hace el Editor: los ajustes de los clips del GET (`aplicarDatos`) y las copias, guardados tal cual.
    const d = await json(`/api/recortes?${q()}`)
    const abierto = d.clips.find((c: ClipRecorte) => c.nombre === 'esc-01')
    assert.deepEqual(abierto.transicionParams, recortes.clips['esc-01'].transicionParams, 'el GET los pierde')
    const clips = {
      ...Object.fromEntries(d.clips.map((c: ClipRecorte) => [c.nombre, previa.ajusteDeClip(c)])),
      ...d.copias
    }
    assert.deepEqual(clips['esc-01'].transicionParams, recortes.clips['esc-01'].transicionParams)
    const otraVez = { version: 2, clips, orden: d.orden }
    await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes: otraVez }) })
    assert.deepEqual(JSON.parse(readFileSync(archivo, 'utf8')).clips, antes)
    const t = await json(`/api/recortes/timeline?${q()}`)
    assert.deepEqual(
      t.bloques.slice(0, 3).map((b: { transicion: string; transicionParams?: unknown }) => b.transicionParams),
      [{ dir: 'arriba', curva: 'lineal' }, { dir: 'izquierda', fuerza: 0.8 }, { fuerza: 0.2 }]
    )
    assert.equal('transicionParams' in t.bloques[3], false)
  } finally {
    rmSync(archivo, { force: true })
  }
})

// Sin la clave `subtitulos`, el export los saca de la transcripción; con `[]`, va sin ellos (`unir.py`). Guardar desde
// el Editor (que manda la lista aunque esté vacía) o con una acción del agente no la inventa: solo quitar a propósito
// los subtítulos que había deja `[]`.
test('guardar sin tocar los subtítulos no los apaga; quitarlos todos sí', { skip: !hayFfmpeg }, async () => {
  const archivo = join(proyecto, 'recortes.json')
  const enDisco = () => JSON.parse(readFileSync(archivo, 'utf8'))
  const guardarRec = (recortes: object) =>
    json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  const accion = (a: object) =>
    json('/api/recortes/acciones', { method: 'POST', body: JSON.stringify({ proyecto, accion: a }) })
  try {
    // Lo que manda el autoguardado del Editor tras recortar un clip en un proyecto sin subtítulos guardados.
    assert.equal(
      (await guardarRec({ version: 2, clips: { 'esc-01': { desde: 1, hasta: 0 } }, textos: [], subtitulos: [] })).ok,
      true
    )
    assert.equal('subtitulos' in enDisco(), false, 'el Editor guardó `subtitulos: []` sin que nadie los quitara')
    assert.equal((await accion({ tipo: 'trim', clipId: 'esc-02', desde: 1 })).ok, true)
    assert.equal('subtitulos' in enDisco(), false, 'una acción del agente guardó `subtitulos: []`')

    // Con subtítulos guardados, quitarlos todos a propósito sí guarda `[]`, y una acción después lo conserva.
    const sub = { id: 'sub-1', texto: 'hola', inicio: 0, fin: 1 }
    await guardarRec({ version: 2, clips: {}, subtitulos: [sub] })
    assert.equal(enDisco().subtitulos.length, 1)
    await guardarRec({ version: 2, clips: {}, subtitulos: [] })
    assert.deepEqual(enDisco().subtitulos, [])
    assert.equal((await accion({ tipo: 'trim', clipId: 'esc-02', desde: 2 })).ok, true)
    assert.deepEqual(enDisco().subtitulos, [])
  } finally {
    rmSync(archivo, { force: true })
    rmSync(join(proyecto, 'revision', 'acciones.jsonl'), { force: true })
  }
})

/** La huella de un clip como la apunta `unir.py` (`_huella`): su SHA-256 si pesa menos de 1 MiB, si no tamaño y fecha. */
function huellaDeClip(ruta: string): string {
  const st = statSync(ruta, { bigint: true })
  return st.size < 1n << 20n
    ? createHash('sha256').update(readFileSync(ruta)).digest('hex')
    : `${st.size}:${st.mtimeNs}`
}

// Spec 15.E: en un video recién hecho (sin la clave `subtitulos`), la pista es lo que quemaría el export: lo que `unir.py`
// oyó en cada clip (`revision/transcripcion-clips.json`, con la huella del clip) y el guion de las escenas con voz
// generada, cada línea en su segundo de salida. «Auto» da lo mismo sobre la línea editada, sin volver a transcribir.
test('un video recién hecho: la pista de subtítulos es la del export, y «Auto» la da en tiempo de salida', {
  skip: !hayFfmpeg
}, async () => {
  const revision = join(proyecto, 'revision')
  const voces = join(proyecto, 'voces')
  const archivo = join(proyecto, 'recortes.json')
  mkdirSync(revision, { recursive: true })
  mkdirSync(voces, { recursive: true })
  const lineas = (subs: { texto: string; inicio: number; fin: number }[]) => subs.map((s) => [s.texto, s.inicio, s.fin])
  const guardarRec = (recortes: object) =>
    json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  try {
    const oido: Record<string, { huella: string; segmentos: object[] }> = {}
    for (const f of readdirSync(join(proyecto, 'clips')).filter((n) => n.endsWith('.mp4'))) {
      const id = f.replace(/\.mp4$/, '')
      oido[id] = { huella: huellaDeClip(join(proyecto, 'clips', f)), segmentos: [] }
    }
    oido['esc-01'].segmentos = [{ start: 0.5, end: 2, text: 'uno dos tres cuatro' }]
    oido['esc-02'].segmentos = [{ start: 1, end: 2, text: 'hola mundo' }]
    // Lo que oyó de un clip que después cambió no vale: el export lo volvería a oír.
    oido['esc-04'] = { huella: 'otro clip', segmentos: [{ start: 0, end: 1, text: 'ya no suena' }] }
    // esc-03 tiene voz generada: sus subtítulos son su guion, no lo que se oiga en el clip.
    oido['esc-03'].segmentos = [{ start: 0, end: 1, text: 'lo que dice el clip' }]
    writeFileSync(join(voces, 'personajes.json'), JSON.stringify({ Ana: 'voz-a' }))
    writeFileSync(join(voces, 'esc-03.json'), JSON.stringify([{ quien: 'Ana', texto: 'Hola.' }]))
    copyFileSync(join(proyecto, 'clips', 'esc-03.mp4'), join(revision, 'esc-03-voz.mp4'))
    writeFileSync(
      join(revision, 'esc-03-voz.json'),
      JSON.stringify({ lineas: [{ quien: 'Ana', voz: 'voz-a', texto: 'Hola.', wav: 'a.wav', dur: 1 }] })
    )
    writeFileSync(join(revision, 'transcripcion-clips.json'), JSON.stringify(oido))

    // esc-01 dura 5 s y esc-02 6: esc-03 empieza en 11.
    const d = await json(`/api/recortes?${q()}`)
    assert.equal(d.subtitulosAuto, true)
    assert.deepEqual(lineas(d.subtitulos), [
      ['uno dos tres', 0.5, 1.5],
      ['cuatro', 1.5, 2],
      ['hola mundo', 6, 7],
      ['Hola.', 11.3, 12.3]
    ])
    // El agente ve la misma pista.
    assert.deepEqual(lineas((await json(`/api/recortes/timeline?${q()}`)).subtitulos), lineas(d.subtitulos))

    // Recortar sin tocar los subtítulos no crea la clave, y la pista sigue al recorte.
    await guardarRec({ version: 2, clips: { 'esc-01': { desde: 1, hasta: 0 } }, subtitulos: [] })
    assert.equal('subtitulos' in JSON.parse(readFileSync(archivo, 'utf8')), false)
    const recortado = [
      ['tres', 0.1, 0.5],
      ['cuatro', 0.5, 1],
      ['hola mundo', 5, 6],
      ['Hola.', 10.3, 11.3]
    ]
    assert.deepEqual(lineas((await json(`/api/recortes?${q()}`)).subtitulos), recortado)

    // «Auto» sobre la línea editada: de lo que ya se oyó (ningún clip falta, nada se transcribe), en tiempo de salida.
    oido['esc-04'] = { huella: huellaDeClip(join(proyecto, 'clips', 'esc-04.mp4')), segmentos: [] }
    writeFileSync(join(revision, 'transcripcion-clips.json'), JSON.stringify(oido))
    const auto = await json('/api/recortes/subtitulos', { method: 'POST', body: JSON.stringify({ proyecto }) })
    assert.equal(auto.ok, true)
    assert.deepEqual(lineas(auto.subtitulos), recortado)
    assert.equal(auto.subtitulos[2].ancla.clip, 'esc-02')

    // Quitar todas las líneas de la pista automática es «sin subtítulos»: queda `[]`.
    await guardarRec({ version: 2, clips: {}, subtitulos: [], subtitulosAuto: true })
    assert.deepEqual(JSON.parse(readFileSync(archivo, 'utf8')).subtitulos, [])
    const sin = await json(`/api/recortes?${q()}`)
    assert.deepEqual(sin.subtitulos, [])
    assert.equal(sin.subtitulosAuto, undefined)
  } finally {
    // Solo lo de esta prueba: `revision/` ya tiene las tiras que hizo la primera.
    for (const f of ['transcripcion-clips.json', 'esc-03-voz.mp4', 'esc-03-voz.json', 'subs-fuentes.json'])
      rmSync(join(revision, f), { force: true })
    rmSync(voces, { recursive: true, force: true })
    rmSync(archivo, { force: true })
  }
})

// Spec 15.F: dónde se corta solo cada clip lo guarda `unir.py` sin redondear, con la huella del clip. Un proyecto
// exportado antes no lo tiene: su corte sigue saliendo de `revision/transcripcion.txt`, con un decimal.
test('el corte automático sale exacto de `transcripcion-clips.json`, y de `transcripcion.txt` en un proyecto de antes', {
  skip: !hayFfmpeg
}, async () => {
  const revision = join(proyecto, 'revision')
  mkdirSync(revision, { recursive: true })
  const finales = async () => {
    const { clips } = await json(`/api/recortes?${q()}`)
    return clips.slice(0, 4).map((c: { finAuto?: number }) => c.finAuto)
  }
  const huella = (id: string) => huellaDeClip(join(proyecto, 'clips', `${id}.mp4`))
  try {
    writeFileSync(
      join(revision, 'transcripcion.txt'),
      ['01', '02', '03', '04'].map((n) => `esc-${n} (0.0-2.3 s, de 5.0, recorte 0.0-2.3): hola\n`).join('')
    )
    assert.deepEqual(await finales(), [2.3, 2.3, 2.3, 2.3])
    writeFileSync(
      join(revision, 'transcripcion-clips.json'),
      JSON.stringify({
        'esc-01': { huella: huella('esc-01'), segmentos: [], fin: 68 / 30 },
        // De otro clip: ese corte ya no vale, y el del `.txt` es del mismo export.
        'esc-02': { huella: 'otro clip', segmentos: [], fin: 68 / 30 },
        // Lo oyó «Auto» o un `unir.py` de antes: sin su corte.
        'esc-03': { huella: huella('esc-03'), segmentos: [] }
      })
    )
    assert.deepEqual(await finales(), [68 / 30, undefined, 2.3, 2.3])
  } finally {
    for (const f of ['transcripcion.txt', 'transcripcion-clips.json']) rmSync(join(revision, f), { force: true })
  }
})

// Una escena con voz generada (`voces/esc-NN.json` y su `revision/esc-NN-voz.mp4`, como las deja `voz_tts.py`): el
// GET lo dice en el clip, y separar su audio (aquí, la acción del agente) da esa voz, no el audio del clip.
test('una escena con voz generada: el GET la nombra y separar su audio da esa voz', { skip: !hayFfmpeg }, async () => {
  const voces = join(proyecto, 'voces')
  const revision = join(proyecto, 'revision')
  mkdirSync(voces, { recursive: true })
  mkdirSync(revision, { recursive: true })
  const voz = join(revision, 'esc-03-voz.mp4')
  try {
    writeFileSync(join(voces, 'personajes.json'), JSON.stringify({ Ana: 'voz-1' }))
    writeFileSync(join(voces, 'esc-03.json'), JSON.stringify([{ quien: 'Ana', texto: 'Hola.' }]))
    // Sin el MP4 de la voz todavía (no se ha armado), no hay voz que separar.
    const antes = await json(`/api/recortes?${q()}`)
    assert.equal(antes.clips.find((c: { nombre: string }) => c.nombre === 'esc-03').voz, undefined)
    copyFileSync(join(proyecto, 'clips', 'esc-03.mp4'), voz)
    const d = await json(`/api/recortes?${q()}`)
    assert.deepEqual(
      d.clips.filter((c: { voz?: string }) => c.voz).map((c: { nombre: string; voz: string }) => [c.nombre, c.voz]),
      [['esc-03', 'revision/esc-03-voz.mp4']]
    )
    const r = await json('/api/recortes/acciones', {
      method: 'POST',
      body: JSON.stringify({ proyecto, accion: { tipo: 'detachAudio', clipId: 'esc-03' } })
    })
    assert.equal(r.ok, true)
    const guardado = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    assert.deepEqual(
      guardado.audios.map((a: { src: string; origenClip: string }) => [a.origenClip, a.src]),
      [['esc-03', 'revision/esc-03-voz.mp4']]
    )
  } finally {
    rmSync(voces, { recursive: true, force: true })
    rmSync(voz, { force: true })
    rmSync(join(proyecto, 'recortes.json'), { force: true })
    rmSync(join(revision, 'acciones.jsonl'), { force: true })
  }
})

test('los audios del proyecto y su onda', { skip: !hayFfmpeg }, async () => {
  const musica = join(proyecto, 'audio', 'musica.wav')
  assert.deepEqual(await json(`/api/recortes/audios?${q()}`), {
    audios: [{ nombre: 'musica', src: 'audio/musica.wav', duracion: await duracion(musica) }]
  })
  const onda = await json(`/api/recortes/onda?${q()}&src=audio/musica.wav`)
  assert.equal(onda.porSegundo, 50)
  assert.ok(Math.abs(onda.picos.length - 30 * 50) <= 2, `${onda.picos.length} picos`)
})

test('las tiras: un índice por fuente, hojas con caché larga, y recortar no rehace nada', {
  skip: !hayFfmpeg
}, async () => {
  // El recorrido de la primera prueba ya dejó hechos los índices.
  const { fuentes } = await json(`/api/recortes/tiras?${q()}`)
  assert.equal(Object.keys(fuentes).length, CLIPS)
  const ruta = join(proyecto, 'clips', 'esc-03.mp4')
  const f = fuentes['esc-03']
  // 720×1280 a 80 px de alto: 45 px, que FFmpeg deja en 46 (par). Un cuadro cada medio segundo.
  assert.deepEqual(
    { ...f, v: '' },
    {
      v: '',
      cada: 0.5,
      n: Math.ceil((await duracionDelVideo(ruta)) / 0.5),
      porHoja: 60,
      ancho: 46,
      alto: 80,
      listas: [0],
      pendientes: 0
    }
  )
  const hoja = await fetch(`${base()}/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=0`)
  assert.equal(hoja.status, 200)
  assert.equal(hoja.headers.get('content-type'), 'image/jpeg')
  assert.match(hoja.headers.get('cache-control') ?? '', /immutable/)
  const jpg = Buffer.from(await hoja.arrayBuffer())
  assert.equal(jpg.subarray(0, 2).toString('hex'), 'ffd8')
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=${f.v}&hoja=1`)).status, 404)
  assert.equal((await pedir(`/api/recortes/tiras/hoja?${q()}&v=../x&hoja=0`)).status, 400)
  // Recortar no cambia el índice: la web ya tiene lo que necesita.
  const recortes = { version: 2, clips: { 'esc-03': { desde: 2, hasta: 4 } } }
  await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
  assert.deepEqual((await json(`/api/recortes/tiras?${q()}`)).fuentes['esc-03'], f)
  rmSync(join(proyecto, 'recortes.json'), { force: true })
})

// El panel Medios: un sonido de las skills se copia al proyecto una vez, la copia que nadie usa se borra al abrirlo, y
// lo que no es del panel (los clips, la música del proyecto, lo importado) se queda.
test('el panel Medios: catálogo, copia única, limpieza al abrir e importar crudo', { skip: !hayFfmpeg }, async () => {
  const audio = join(proyecto, 'audio')
  const antes = readdirSync(audio).sort()
  try {
    const { sonidos } = await json('/api/recortes/sonidos')
    assert.equal(sonidos.length, 106)
    assert.ok(
      sonidos.every((s: object) => !('ruta' in s)),
      'el catálogo no expone rutas del disco'
    )
    const sonido = await pedir(`/api/recortes/sonido?id=${sonidos[0].id}`)
    assert.equal(sonido.status, 200)
    assert.equal(sonido.cuerpo.subarray(0, 4).toString('ascii'), 'RIFF')
    assert.equal((await pedir('/api/recortes/sonido?id=nada')).status, 404)

    // Añadir dos veces el mismo sonido: una copia.
    const medio = () =>
      json('/api/recortes/medio', {
        method: 'POST',
        body: JSON.stringify({ proyecto, origen: 'sonido', id: sonidos[0].id })
      })
    const a = await medio()
    const b = await medio()
    assert.equal(a.audio.src, b.audio.src)
    assert.equal(a.audio.nombre, sonidos[0].nombre)
    assert.match(a.audio.src, /^audio\/medio-[0-9a-f]{16}\.wav$/)
    assert.deepEqual(readdirSync(audio).sort(), [...antes, a.audio.src.slice('audio/'.length)].sort())
    const otro = await json('/api/recortes/medio', {
      method: 'POST',
      body: JSON.stringify({ proyecto, origen: 'musica', id: '../../etc/passwd' })
    })
    assert.match(otro.error, /no está/)

    // Importar: el cuerpo crudo, a `audio/` del proyecto; lo que no es audio no queda. El que pasa del tope
    // (413, sin dejar archivo) está en `esquemas-editor.test.ts`, con los errores contestados como en el servidor.
    const wav = readFileSync(join(audio, 'musica.wav'))
    const imp = await json(`/api/recortes/importar?${q()}&nombre=${encodeURIComponent('Mi voz.wav')}`, {
      method: 'POST',
      body: wav
    })
    assert.equal(imp.ok, true)
    assert.equal(imp.medio, 'audio')
    assert.equal(imp.src, 'audio/Mi-voz.wav')
    assert.ok(imp.duracion > 29)
    const falso = await pedir(`/api/recortes/importar?${q()}&nombre=x.mp3`, { method: 'POST', body: 'no es audio' })
    assert.equal(falso.status, 400)
    // La ruta vieja en base64 ya no existe.
    const vieja = await pedir('/api/recortes/audio', {
      method: 'POST',
      body: JSON.stringify({ proyecto, nombre: 'a.wav', base64: wav.toString('base64') })
    })
    assert.equal(vieja.status, 404)

    // Al abrir: la copia no la usa ningún audio guardado y se borra; lo importado y la música del proyecto se quedan.
    await json(`/api/recortes?${q()}&abrir=1`)
    assert.deepEqual(readdirSync(audio).sort(), [...antes, 'Mi-voz.wav'].sort())
    assert.equal(readdirSync(join(proyecto, 'clips')).length, CLIPS)
    // Una copia que sí se usa no se borra.
    const c = await medio()
    const recortes = { version: 2, clips: {}, audios: [{ id: 'm1', src: c.audio.src, inicio: 0, fin: 1, en: 0 }] }
    await json('/api/recortes', { method: 'POST', body: JSON.stringify({ proyecto, recortes }) })
    await json(`/api/recortes?${q()}&abrir=1`)
    assert.ok(readdirSync(audio).includes(c.audio.src.slice('audio/'.length)))
    // Sin `abrir`, una lectura no limpia nada (el Editor abierto puede deshacer el borrado de su audio).
    await json('/api/recortes', {
      method: 'POST',
      body: JSON.stringify({ proyecto, recortes: { version: 2, clips: {} } })
    })
    await json(`/api/recortes?${q()}`)
    assert.ok(readdirSync(audio).includes(c.audio.src.slice('audio/'.length)))
  } finally {
    for (const f of readdirSync(audio)) if (!antes.includes(f)) rmSync(join(audio, f), { force: true })
    rmSync(join(proyecto, 'recortes.json'), { force: true })
  }
})

/* ---------- La voz generada (Spec 15.D) ---------- */

/** Una escena con voz generada y armada (`voces/`, sus WAV y el MP4 de la voz con lo que suena en él), para `fn`. */
async function conVozGenerada(fn: (voces: string, revision: string) => Promise<void>) {
  const voces = join(proyecto, 'voces')
  const revision = join(proyecto, 'revision')
  mkdirSync(voces, { recursive: true })
  mkdirSync(join(revision, 'voz'), { recursive: true })
  writeFileSync(join(voces, 'personajes.json'), JSON.stringify({ Ana: 'voz-a', Beto: 'voz-b' }))
  writeFileSync(
    join(voces, 'esc-02.json'),
    JSON.stringify([
      { quien: 'Ana', texto: 'Hola.' },
      { quien: 'Beto', texto: '¿Qué tal?' }
    ])
  )
  copyFileSync(join(proyecto, 'clips', 'esc-02.mp4'), join(revision, 'esc-02-voz.mp4'))
  writeFileSync(
    join(revision, 'esc-02-voz.json'),
    JSON.stringify({
      lineas: [
        { quien: 'Ana', voz: 'voz-a', texto: 'Hola.', wav: 'a.wav', dur: 1 },
        { quien: 'Beto', voz: 'voz-b', texto: '¿Qué tal?', wav: 'b.wav', dur: 2 }
      ]
    })
  )
  try {
    await fn(voces, revision)
  } finally {
    rmSync(voces, { recursive: true, force: true })
    rmSync(revision, { recursive: true, force: true })
    rmSync(join(proyecto, 'recortes.json'), { force: true })
  }
}

test('la voz generada: el GET trae las líneas y lo que suena en el MP4 de su voz', { skip: !hayFfmpeg }, async () => {
  await conVozGenerada(async (_voces, revision) => {
    const d = await json(`/api/recortes?${q()}`)
    assert.deepEqual(d.voces, {
      personajes: { Ana: 'voz-a', Beto: 'voz-b' },
      escenas: {
        'esc-02': [
          { quien: 'Ana', texto: 'Hola.' },
          { quien: 'Beto', texto: '¿Qué tal?' }
        ]
      }
    })
    assert.deepEqual(d.vozEnMp4, {
      'esc-02': [
        { voz: 'voz-a', texto: 'Hola.', dur: 1 },
        { voz: 'voz-b', texto: '¿Qué tal?', dur: 2 }
      ]
    })
    // La línea de tiempo del agente las pone en su segundo de salida: esc-02 empieza tras esc-01.
    const tl = await json(`/api/recortes/timeline?${q()}`)
    const ini = tl.bloques.find((b: { clip: string }) => b.clip === 'esc-02').inicio
    assert.deepEqual(
      tl.lineasVoz.map((l: { indice: number; tramos: { en: number }[]; sinRegenerar: boolean }) => [
        l.indice,
        Math.round((l.tramos[0].en - ini) * 100) / 100,
        l.sinRegenerar
      ]),
      [
        [0, 0.3, false],
        [1, 1.65, false]
      ]
    )
    // Un MP4 armado antes de ese archivo: suenan los WAV de las líneas tal como están (con la huella de voz_tts.py).
    rmSync(join(revision, 'esc-02-voz.json'))
    const ffmpeg = (destino: string, s: number) =>
      spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `sine=duration=${s}`, destino])
    ffmpeg(join(revision, 'voz', wavDeLinea('esc-02', 'voz-a', 'Hola.')), 0.5)
    assert.deepEqual(
      (await json(`/api/recortes?${q()}`)).vozEnMp4['esc-02'].map((l: { texto: string; dur: number }) => [
        l.texto,
        Math.round(l.dur * 10) / 10
      ]),
      [['Hola.', 0.5]],
      'desde la primera línea sin WAV no se sabe qué suena'
    )
  })
})

test('editar una línea de voz escribe voces/*.json, y escribir lo de antes (deshacer) lo devuelve', {
  skip: !hayFfmpeg
}, async () => {
  await conVozGenerada(async (voces) => {
    const leer = (f: string) => JSON.parse(readFileSync(join(voces, f), 'utf8'))
    const antes = (await json(`/api/recortes?${q()}`)).voces
    const guardarVoces = (v: unknown) =>
      pedir('/api/recortes/voz', { method: 'POST', body: JSON.stringify({ proyecto, voces: v }) })
    const editadas = {
      personajes: { Ana: 'voz-b', Beto: 'voz-b' },
      escenas: { 'esc-02': [{ quien: 'Ana', texto: ' Hola, Beto. ' }, antes.escenas['esc-02'][1]] }
    }
    assert.equal((await guardarVoces(editadas)).status, 200)
    assert.deepEqual(leer('esc-02.json')[0], { quien: 'Ana', texto: 'Hola, Beto.' })
    assert.deepEqual(leer('personajes.json'), { Ana: 'voz-b', Beto: 'voz-b' })
    // El MP4 aún lleva lo de antes: la línea 0 queda sin regenerar (lo dice la línea de tiempo del agente).
    const tl = await json(`/api/recortes/timeline?${q()}`)
    assert.deepEqual(
      tl.lineasVoz.map((l: { sinRegenerar: boolean }) => l.sinRegenerar),
      [true, false]
    )
    // Deshacer en el Editor guarda lo de antes: los archivos vuelven a ser los de antes.
    assert.equal((await guardarVoces(antes)).status, 200)
    assert.deepEqual(leer('esc-02.json'), antes.escenas['esc-02'])
    assert.deepEqual(leer('personajes.json'), antes.personajes)
    // Lo que el Editor no hace: personajes o voces nuevas, otro número de líneas, textos vacíos.
    for (const mal of [
      { ...antes, personajes: { ...antes.personajes, Carla: 'voz-a' } },
      { ...antes, personajes: { Ana: 'voz-z', Beto: 'voz-b' } },
      { ...antes, escenas: { 'esc-02': [antes.escenas['esc-02'][0]] } },
      { ...antes, escenas: { 'esc-02': [{ quien: 'Ana', texto: ' ' }, antes.escenas['esc-02'][1]] } }
    ])
      assert.equal((await guardarVoces(mal)).status, 400, JSON.stringify(mal))
    assert.deepEqual(leer('esc-02.json'), antes.escenas['esc-02'])
    // El agente, por su acción: el mismo archivo, sin tocar recortes.json.
    const r = await json('/api/recortes/acciones', {
      method: 'POST',
      body: JSON.stringify({ proyecto, accion: { tipo: 'setVoiceLine', clip: 'esc-02', indice: 1, texto: '¿Y tú?' } })
    })
    assert.equal(r.ok, true)
    assert.deepEqual(leer('esc-02.json')[1], { quien: 'Beto', texto: '¿Y tú?' })
    assert.ok(!statSync(join(proyecto, 'recortes.json'), { throwIfNoEntry: false }), 'recortes.json no se crea')
  })
})

/*
 * Regenerar una línea con su propia API del Editor: la app de prueba lleva el `voz_tts.py` de verdad y un `unir.py` de
 * mentira que tarda (un export en curso), y la API de voz es un servidor de mentira que deja un tono corto de FFmpeg.
 */
test('regenerar una línea: solo esa, y nunca mientras se exporta (409)', { skip: !hayFfmpeg }, async () => {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-voz-'))
  const scripts = join(app, 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  const reales = join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts')
  // Con disco.py, que escribe el JSON de la voz.
  for (const f of ['voz_tts.py', 'disco.py']) copyFileSync(join(reales, f), join(scripts, f))
  writeFileSync(join(scripts, 'unir.py'), 'import time\ntime.sleep(4)\n')
  const APP = join(import.meta.dirname, '..')
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'frutinovela')
  assert.ok(card)
  const cards = [{ ...card, cwd: dirname(proyecto) }]
  const { api } = apiRecortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: mensaje(e) })
    }
  })
  // La API de voz de mentira: anota cada pedido y, tras `espera` ms, deja un tono en `salida`.
  const pedidos: string[] = []
  let espera = 0
  const vozFalsa: Server = createServer((req, res) => {
    let cuerpo = ''
    req.on('data', (c) => {
      cuerpo += c
    })
    req.on('end', () => {
      const d = JSON.parse(cuerpo || '{}')
      pedidos.push(`${d.voz}|${d.texto}`)
      setTimeout(() => {
        execFile('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=0.6', d.salida], () =>
          responder(res, 200, { estado: 'lista' })
        )
      }, espera)
    })
  })
  const escuchar = (s: Server) =>
    new Promise<string>((listo) =>
      s.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(s.address() as AddressInfo).port}`))
    )
  const base2 = await escuchar(servidor)
  const urlAntes = process.env.HERMIT_URL
  process.env.HERMIT_URL = await escuchar(vozFalsa)
  const post = async (ruta: string, datos: object) => {
    const r = await fetch(`${base2}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto, ...datos }) })
    return { status: r.status, cuerpo: await r.json() }
  }
  try {
    await conVozGenerada(async (voces, revision) => {
      // La línea 1 cambia; la 0 no se pide aunque su WAV de antes (`a.wav`) no esté.
      writeFileSync(
        join(voces, 'esc-02.json'),
        JSON.stringify([
          { quien: 'Ana', texto: 'Hola.' },
          { quien: 'Beto', texto: '¿Y tú?' }
        ])
      )
      const r = await post('/api/recortes/voz/regenerar', { clip: 'esc-02', indice: 1 })
      assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
      assert.deepEqual(pedidos, ['voz-b|¿Y tú?'])
      const m = JSON.parse(readFileSync(join(revision, 'esc-02-voz.json'), 'utf8'))
      assert.deepEqual(
        m.lineas.map((l: { texto: string | null }) => l.texto),
        [null, '¿Y tú?']
      )
      const d = await (await fetch(`${base2}/api/recortes?${q()}`)).json()
      assert.deepEqual(
        d.vozEnMp4['esc-02'].map((l: { texto: string | null }) => l.texto),
        [null, '¿Y tú?']
      )
      // Una línea que no existe.
      assert.equal((await post('/api/recortes/voz/regenerar', { clip: 'esc-02', indice: 9 })).status, 400)

      // Mientras regenera, ni otra línea ni un export; y se ve cómo va.
      espera = 1500
      writeFileSync(
        join(voces, 'esc-02.json'),
        JSON.stringify([
          { quien: 'Ana', texto: 'Hola otra vez.' },
          { quien: 'Beto', texto: '¿Y tú?' }
        ])
      )
      const enCurso = post('/api/recortes/voz/regenerar', { clip: 'esc-02', indice: 0 })
      let estado = null
      for (let i = 0; i < 40 && !estado; i++) {
        await new Promise((r2) => setTimeout(r2, 50))
        estado = (await (await fetch(`${base2}/api/recortes/voz/estado?${q()}`)).json()).regenerando
      }
      assert.equal(estado?.clip, 'esc-02')
      assert.equal(estado?.indice, 0)
      assert.equal((await post('/api/recortes/voz/regenerar', { clip: 'esc-02', indice: 1 })).status, 409)
      assert.equal((await post('/api/recortes/rearmar', {})).status, 409)
      assert.equal((await enCurso).status, 200)
      espera = 0

      // Con un export en curso, regenerar se niega (409), también por la acción del agente, y no pide nada.
      assert.equal((await post('/api/recortes/rearmar', {})).status, 200)
      pedidos.length = 0
      const r409 = await post('/api/recortes/voz/regenerar', { clip: 'esc-02', indice: 1 })
      assert.equal(r409.status, 409)
      assert.match(r409.cuerpo.error, /export/i)
      const acc = await post('/api/recortes/acciones', {
        accion: { tipo: 'regenVoiceLine', clip: 'esc-02', indice: 1 }
      })
      assert.equal(acc.status, 409)
      assert.deepEqual(pedidos, [])
      // Al terminar el export, ya se puede.
      for (let i = 0; i < 100; i++) {
        const e = await (await fetch(`${base2}/api/recortes/estado?${q()}`)).json()
        if (e.estado !== 'corriendo') break
        await new Promise((r2) => setTimeout(r2, 100))
      }
      const acc2 = await post('/api/recortes/acciones', {
        accion: { tipo: 'regenVoiceLine', clip: 'esc-02', indice: 1 }
      })
      assert.equal(acc2.status, 200, JSON.stringify(acc2.cuerpo))
    })
  } finally {
    process.env.HERMIT_URL = urlAntes
    if (urlAntes === undefined) delete process.env.HERMIT_URL
    await new Promise((listo) => vozFalsa.close(listo))
    await new Promise((listo) => {
      servidor.close(listo)
      servidor.closeAllConnections()
    })
    rmSync(app, { recursive: true, force: true })
    rmSync(join(proyecto, 'out'), { recursive: true, force: true })
  }
})

/* ---------- Exportar en modo post sin perder nada (Spec 15.M, issue 165) ---------- */

const correr = (prog: string, args: string[], cwd?: string, env?: NodeJS.ProcessEnv) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd, env }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)
    )
  )
/** Un MP4 de `seg` segundos de un color, con audio, como los que deja un estilo en `out/`. */
const mp4De = (ruta: string, color: string, seg = 1) =>
  correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=108x192:r=30:d=${seg}`],
    ...[
      '-f',
      'lavfi',
      '-i',
      `sine=duration=${seg}`,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest'
    ],
    ruta
  ])
/**
 * Un test nunca instala ni baja nada. El `final.py` de «El Diff» llena la primera vez una carpeta de `node_modules`
 * con `npm ci` (`_compartidos` de su `comun.py`, en `MODULOS`) bajo un candado en la carpeta temporal: esto dice si
 * apareció algo de eso durante `fn`. Se miran los dos lugares que usaría: el del sistema y el que se le pasa.
 */
async function sinInstalar(fn: () => Promise<void>, otros: string[] = []) {
  const modulos = join(process.env.LOCALAPPDATA || join(homedir(), '.cache'), 'video-el-diff')
  const candados = (d: string) => {
    try {
      return readdirSync(d).filter((f) => /^hermit-modulos-.*\.lock$/.test(f))
    } catch {
      return []
    }
  }
  const lugares = [modulos, ...otros]
  const antes = lugares.map((l) => !!statSync(l, { throwIfNoEntry: false }))
  const candadosAntes = candados(tmpdir()).length
  await fn()
  lugares.forEach((l, i) => {
    if (!antes[i]) assert.ok(!statSync(l, { throwIfNoEntry: false }), `un test creó ${l}`)
  })
  assert.equal(candados(tmpdir()).length, candadosAntes, 'un test tomó el candado de node_modules de «El Diff»')
}

const huella = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')

/**
 * Una API del Editor aparte, con su app de prueba (`unir.py` de mentira que deja `crudo.mkv` y escribe la salida con la
 * primera fuente) y la card `id` apuntando a `trabajo`. `final` es el `final.py` que correría el estilo.
 */
async function apiPost(id: string, trabajo: string, final?: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-post-'))
  const scripts = join(app, 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(
    join(scripts, 'unir.py'),
    [
      'import json, shutil, sys',
      'from pathlib import Path',
      'a = sys.argv',
      'en = Path(a[a.index("--en") + 1])',
      '(en / "unir-corrio.txt").write_text(" ".join(a[1:]), encoding="utf-8")',
      '(en / "revision" / "crudo.mkv").write_bytes(b"crudo")',
      'if "--post" in a:',
      '    fuentes = json.loads(Path(a[a.index("--fuentes") + 1]).read_text(encoding="utf-8"))',
      '    shutil.copyfile(fuentes[0]["ruta"], a[a.index("--salida") + 1])',
      ''
    ].join('\n')
  )
  const APP = join(import.meta.dirname, '..')
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === id)
  assert.ok(card, id)
  const cards = [{ ...card, cwd: trabajo }]
  const { api } = apiRecortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => final }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responderError(res, e)
    }
  })
  const base2 = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    app,
    base: base2,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

/** Una carpeta de «Clips» con dos MP4 terminados (rojo y azul, un segundo cada uno) y su API. */
async function dosVideos() {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-clips-'))
  const dir = join(trabajo, 'clips-de-prueba')
  const redes = join(dir, 'out', 'redes')
  mkdirSync(redes, { recursive: true })
  const [uno, dos] = ['1-el-remate', '2-la-cifra'].map((n) => join(redes, `${n}.mp4`))
  await mp4De(uno, 'red')
  await mp4De(dos, 'blue')
  const p = await apiPost('video-clips', trabajo)
  const responde = async (r: Response) => ({ status: r.status, cuerpo: await r.json() })
  const pedir = async (ruta: string, donde: Record<string, string> = {}) =>
    responde(await fetch(`${p.base}${ruta}?${new URLSearchParams({ proyecto: dir, ...donde })}`))
  const post = async (ruta: string, datos: object) =>
    responde(await fetch(`${p.base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto: dir, ...datos }) }))
  const exportar = async (video: string) => {
    const r = await post('/api/recortes/rearmar', { video })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    let e: { estado?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 150 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = (await pedir('/api/recortes/estado', { video })).cuerpo
    }
    assert.equal(e.estado, 'listo', JSON.stringify(e))
  }
  return {
    ...{ dir, uno, dos, base: p.base, pedir, post, exportar },
    /** La carpeta del Editor de un video. */
    editor: (video: string, ...mas: string[]) => join(dir, 'editor', video, ...mas),
    cerrar: async () => {
      await p.cerrar()
      rmSync(trabajo, { recursive: true, force: true })
    }
  }
}
const leer = (ruta: string) => JSON.parse(readFileSync(ruta, 'utf8'))
/** Como da la API la ruta de un clip, también en Windows. */
const conBarras = (ruta: string) => ruta.replaceAll('\\', '/')

test('varios MP4 terminados: se abre el primero, y lo demás pide decir cuál (#351)', { skip: !hayFfmpeg }, async () => {
  const c = await dosVideos()
  try {
    const { cuerpo: d } = await c.pedir('/api/recortes')
    assert.equal(d.modo, 'post')
    assert.equal(d.video, '1-el-remate')
    assert.deepEqual(
      d.videos.map((v: { nombre: string; ruta: string }) => [v.nombre, v.ruta]),
      [
        ['1-el-remate', c.uno],
        ['2-la-cifra', c.dos]
      ]
    )
    assert.deepEqual(
      d.clips.map((x: { nombre: string }) => x.nombre),
      ['1-el-remate']
    )
    assert.equal((await c.pedir('/api/recortes', { video: '2-la-cifra' })).cuerpo.clips[0].nombre, '2-la-cifra')
    // Por su MP4 se abre él, y por su carpeta también.
    const suyo = await (await fetch(`${c.base}/api/recortes?ruta=${encodeURIComponent(c.dos)}`)).json()
    assert.equal(suyo.video, '2-la-cifra')
    assert.equal((await c.pedir('/api/recortes', { proyecto: c.editor('2-la-cifra') })).cuerpo.video, '2-la-cifra')

    // La copia ligera de la vista previa se pide con una URL que también dice cuál.
    let proxy = ''
    for (let i = 0; i < 100 && !proxy; i++) {
      proxy = (await c.pedir('/api/recortes/proxies', { video: '2-la-cifra' })).cuerpo.proxies[conBarras(c.dos)] ?? ''
      if (!proxy) await new Promise((listo) => setTimeout(listo, 100))
    }
    const ligera = await fetch(`${c.base}${proxy}`)
    assert.equal(ligera.status, 200, proxy)
    // Leída entera: Windows no deja borrar un archivo abierto.
    await ligera.arrayBuffer()
    // Y el sonido al revés también.
    const alReves = { src: c.dos, desde: '0', hasta: '1', velocidad: '1' }
    assert.equal((await c.pedir('/api/recortes/reves', alReves)).status, 409)
    const reves = await fetch(
      `${c.base}/api/recortes/reves?${new URLSearchParams({ proyecto: c.dir, video: '2-la-cifra', ...alReves })}`
    )
    assert.equal(reves.status, 200)
    rmSync(join(c.dir, 'editor'), { recursive: true, maxRetries: 5, retryDelay: 200 })

    // Sin decir cuál, nada de lo que cambia o exporta, y el error los nombra.
    for (const r of [
      await c.post('/api/recortes', { recortes: { version: 2, clips: {} } }),
      await c.post('/api/recortes/rearmar', {}),
      await c.post('/api/recortes/acciones', { accion: { tipo: 'render' } }),
      await c.pedir('/api/recortes/timeline'),
      await c.pedir('/api/recortes/portada')
    ]) {
      assert.equal(r.status, 409, JSON.stringify(r.cuerpo))
      assert.match(r.cuerpo.error, /2 videos.*«1-el-remate», «2-la-cifra»/)
    }
    // Uno que no está, o una ruta disfrazada de nombre.
    for (const video of ['3-otro', '../../fuera', '..', c.dos]) {
      const r = await c.post('/api/recortes', { video, recortes: { version: 2, clips: {} } })
      assert.equal(r.status, 404, video)
      assert.match(r.cuerpo.error, /Tiene «1-el-remate», «2-la-cifra»/)
    }
    assert.deepEqual(readdirSync(c.dir), ['out'], 'nada de esto escribe')
  } finally {
    await c.cerrar()
  }
})

test('cada video exporta solo su MP4, con su copia sin editar, y el otro no cambia (#351)', {
  skip: !hayFfmpeg
}, async () => {
  const c = await dosVideos()
  try {
    const [rojo, azul] = [huella(c.uno), huella(c.dos)]
    await c.exportar('2-la-cifra')
    const args = readFileSync(c.editor('2-la-cifra', 'unir-corrio.txt'), 'utf8')
    assert.ok(args.includes(`--salida ${c.dos}`), args)
    assert.ok(args.includes(`--en ${c.editor('2-la-cifra')} `), args)
    assert.equal(huella(c.uno), rojo)
    assert.equal(huella(c.editor('2-la-cifra', 'revision', 'maestro-01.mp4')), azul)
    assert.deepEqual(readdirSync(join(c.dir, 'editor')), ['2-la-cifra'])
    assert.ok(!existsSync(join(c.dir, 'revision')), 'nada en la carpeta de todos')

    // Una copia sin editar que dice otra salida (la carpeta se copió o se movió) no lleva el export encima de otro.
    const maestro = c.editor('2-la-cifra', 'revision', 'maestro.json')
    const { mtimeMs } = statSync(c.uno)
    writeFileSync(maestro, JSON.stringify({ ...leer(maestro), salida: c.uno, exportadoMtime: mtimeMs }))
    await c.exportar('2-la-cifra')
    assert.equal(huella(c.uno), rojo)
  } finally {
    await c.cerrar()
  }
})

test('lo editado con la carpeta entera pasa una vez a cada video, y no pisa lo de después (#351)', {
  skip: !hayFfmpeg
}, async () => {
  const c = await dosVideos()
  try {
    const conjunta = {
      version: 2,
      formato: 'horizontal',
      clips: { '1-el-remate': { desde: 0.2 }, '2-la-cifra': { desde: 0.5 } },
      orden: ['1-el-remate', '2-la-cifra'],
      audios: [
        {
          id: 'a',
          nombre: 'Golpe',
          src: 'audio/golpe.wav',
          inicio: 0,
          fin: 1,
          en: 1,
          volumen: 1,
          silencio: false,
          fadeIn: 0,
          fadeOut: 0
        }
      ],
      textos: [{ id: 't', texto: 'Hola', desde: 0.1, hasta: 0.6 }]
    }
    writeFileSync(join(c.dir, 'recortes.json'), JSON.stringify(conjunta))
    mkdirSync(join(c.dir, 'audio'))
    writeFileSync(join(c.dir, 'audio', 'golpe.wav'), 'golpe')
    const antes = huella(join(c.dir, 'recortes.json'))

    // El Editor pide varias cosas a la vez; una, además, guarda.
    const guardado = { version: 2, clips: { '1-el-remate': { desde: 0.4 } } }
    await Promise.all([
      c.pedir('/api/recortes'),
      c.pedir('/api/recortes/estado', { video: '2-la-cifra' }),
      c.post('/api/recortes', { video: '1-el-remate', recortes: guardado }),
      c.pedir('/api/recortes/audios', { video: '1-el-remate' })
    ])
    const uno = (await c.pedir('/api/recortes')).cuerpo
    assert.equal(uno.clips[0].desde, 0.4, 'manda lo que se guardó después')
    const { cuerpo: dos } = await c.pedir('/api/recortes', { video: '2-la-cifra' })
    assert.equal(dos.clips[0].desde, 0.5)
    assert.equal(dos.formato, 'horizontal')
    // El golpe empezaba 0,2 s dentro del segundo (el primero dura 0,8).
    assert.deepEqual(
      dos.audios.map((a: { src: string; en: number }) => [a.src, Math.round(a.en * 10) / 10]),
      [['audio/golpe.wav', 0.2]]
    )
    assert.deepEqual(dos.textos, [])
    assert.equal(readFileSync(c.editor('2-la-cifra', 'audio', 'golpe.wav'), 'utf8'), 'golpe')
    assert.ok(!existsSync(c.editor('1-el-remate', 'audio')), 'cada uno, solo sus medios')
    assert.equal(huella(join(c.dir, 'recortes.json')), antes, 'lo de antes se queda como estaba')
  } finally {
    await c.cerrar()
  }
})

test('la copia sin editar de un export de la carpeta entera pasa al video que escribió (#351)', {
  skip: !hayFfmpeg
}, async () => {
  const c = await dosVideos()
  try {
    // Como la dejaba el export que unía los dos encima del primero.
    const rev = join(c.dir, 'revision')
    mkdirSync(rev)
    const original = huella(c.uno)
    const [t1, t2] = [statSync(c.uno).mtimeMs, statSync(c.dos).mtimeMs]
    copyFileSync(c.uno, join(rev, 'maestro-01.mp4'))
    copyFileSync(c.dos, join(rev, 'maestro-02.mp4'))
    await mp4De(c.uno, 'green')
    const fuente = (nombre: string, origen: string, n: number, origenMtime: number) => ({
      ...{ nombre, origen, origenMtime },
      maestro: join('revision', `maestro-0${n}.mp4`)
    })
    writeFileSync(
      join(rev, 'maestro.json'),
      JSON.stringify({
        modo: 'post',
        salida: c.uno,
        exportadoMtime: statSync(c.uno).mtimeMs,
        fuentes: [fuente('1-el-remate', c.uno, 1, t1), fuente('2-la-cifra', c.dos, 2, t2)]
      })
    )
    const { cuerpo: d } = await c.pedir('/api/recortes')
    assert.equal(huella(d.clips[0].ruta), original, 'el Editor vuelve a partir del original')
    assert.equal((await c.pedir('/api/recortes', { video: '2-la-cifra' })).cuerpo.clips[0].ruta, conBarras(c.dos))
    await c.exportar('1-el-remate')
    assert.equal(huella(c.uno), original)
  } finally {
    await c.cerrar()
  }
})

test('un MP4 editado solo conserva su edición cuando a su lado aparece otro (#351)', { skip: !hayFfmpeg }, async () => {
  const c = await dosVideos()
  try {
    const out = join(c.dir, 'out')
    rmSync(join(out, 'redes'), { recursive: true })
    await mp4De(join(out, 'final.mp4'), 'red')
    const r = await c.post('/api/recortes', { recortes: { version: 2, clips: { 'video-01': { desde: 0.3 } } } })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    const solo = (await c.pedir('/api/recortes')).cuerpo
    assert.deepEqual([solo.video, solo.videos, solo.clips[0].nombre], [undefined, undefined, 'video-01'])
    assert.ok(!existsSync(join(c.dir, 'editor')), 'uno solo sigue como siempre')
    assert.equal((await c.pedir('/api/recortes', { video: 'final' })).status, 404)

    await new Promise((listo) => setTimeout(listo, 50))
    await mp4De(join(out, 'final-2.mp4'), 'blue')
    const { cuerpo: d } = await c.pedir('/api/recortes', { video: 'final' })
    assert.deepEqual([d.clips[0].nombre, d.clips[0].desde], ['final', 0.3])
    assert.equal((await c.pedir('/api/recortes', { video: 'final-2' })).cuerpo.clips[0].desde, 0)
  } finally {
    await c.cerrar()
  }
})

test('un video borrado sale del selector, y su edición vuelve si él vuelve (#351)', { skip: !hayFfmpeg }, async () => {
  const c = await dosVideos()
  try {
    const recortes = { version: 2, clips: { '2-la-cifra': { desde: 0.5 } } }
    assert.equal((await c.post('/api/recortes', { video: '2-la-cifra', recortes })).status, 200)
    await c.exportar('2-la-cifra')
    const [rojo, azul] = [huella(c.uno), readFileSync(c.dos)]
    rmSync(c.dos)
    // Queda uno, sin nada suyo: se abre como cualquier proyecto de un MP4.
    assert.equal((await c.pedir('/api/recortes')).cuerpo.videos, undefined)
    for (const [ruta, datos] of [
      ['/api/recortes', { recortes }],
      ['/api/recortes/rearmar', {}]
    ] as const) {
      assert.equal((await c.post(ruta, { video: '2-la-cifra', ...datos })).status, 404)
      assert.equal((await c.post(ruta, { proyecto: c.editor('2-la-cifra'), ...datos })).status, 404)
    }
    assert.equal(huella(c.uno), rojo)
    assert.ok(!existsSync(c.dos), 'su copia sin editar no se escribe en ningún sitio')

    writeFileSync(c.dos, azul)
    const { cuerpo: d } = await c.pedir('/api/recortes', { video: '2-la-cifra' })
    assert.equal(d.clips[0].desde, 0.5)

    // Si el que se va es el otro, este sigue con lo suyo.
    rmSync(c.uno)
    const { cuerpo: queda } = await c.pedir('/api/recortes')
    assert.deepEqual([queda.video, queda.videos.length, queda.clips[0].desde], ['2-la-cifra', 1, 0.5])
  } finally {
    await c.cerrar()
  }
})

test('una carpeta `editor` del propio estilo no cambia nada (#351)', { skip: !hayFfmpeg }, async () => {
  const c = await dosVideos()
  try {
    rmSync(c.dos)
    mkdirSync(c.editor('1-el-remate'), { recursive: true })
    writeFileSync(c.editor('1-el-remate', 'notas.txt'), 'del estilo')
    const { cuerpo: d } = await c.pedir('/api/recortes')
    assert.deepEqual([d.videos, d.proyecto], [undefined, c.dir])
  } finally {
    await c.cerrar()
  }
})

test('el render que pide el Editor: final.py recibe HERMIT_RENDER=editor, y el export limpia solo sus restos', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-post-'))
  const dir = join(trabajo, 'episodio')
  const out = join(dir, 'out')
  const rev = join(dir, 'revision')
  mkdirSync(out, { recursive: true })
  mkdirSync(join(dir, 'src'), { recursive: true })
  mkdirSync(rev, { recursive: true })
  const video = join(out, 'el-diff-final.mp4')
  await mp4De(video, 'red')
  // La composición quedó más nueva que el MP4: el export corre antes el `final.py` del estilo.
  writeFileSync(join(dir, 'src', 'edicion.json'), '{}')
  const viejo = new Date(Date.now() - 60_000)
  utimesSync(video, viejo, viejo)
  // El `final.py` de mentira anota lo que recibió.
  const final = join(trabajo, 'final.py')
  writeFileSync(
    final,
    [
      'import os',
      'from pathlib import Path',
      'Path("revision", "entorno.txt").write_text(os.environ.get("HERMIT_RENDER", "(sin valor)"), encoding="utf-8")',
      ''
    ].join('\n')
  )
  // Lo que no es del export se queda: una copia maestra de otra vez que ya nadie nombra sí se va.
  writeFileSync(join(rev, 'maestro-02.mp4'), 'vieja')
  writeFileSync(join(rev, 'maestro-notas.txt'), 'mía')
  writeFileSync(join(rev, 'crudo.mkv.txt'), 'mía')
  writeFileSync(join(dir, 'maestro-01.mp4'), 'fuera de revision')
  const p = await apiPost('video-el-diff', trabajo, final)
  const qd = `proyecto=${encodeURIComponent(dir)}`
  try {
    await sinInstalar(async () => {
      const r = await fetch(`${p.base}/api/recortes/rearmar`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir })
      })
      assert.equal(r.status, 200, await r.text())
      let e: { estado?: string } = {}
      for (let i = 0; i < 150; i++) {
        e = await (await fetch(`${p.base}/api/recortes/estado?${qd}`)).json()
        if (e.estado !== 'corriendo') break
        await new Promise((r2) => setTimeout(r2, 100))
      }
      assert.equal(e.estado, 'listo', JSON.stringify(e))
      assert.equal(readFileSync(join(rev, 'entorno.txt'), 'utf8'), 'editor')

      // Los restos del export se van; la copia que nombra `maestro.json` y lo ajeno, no.
      const quedan = readdirSync(rev).sort()
      assert.ok(!quedan.includes('crudo.mkv'), quedan.join(', '))
      assert.ok(!quedan.includes('maestro-02.mp4'), quedan.join(', '))
      for (const f of ['maestro-01.mp4', 'maestro.json', 'maestro-notas.txt', 'crudo.mkv.txt', 'entorno.txt'])
        assert.ok(quedan.includes(f), `${f} se queda (${quedan.join(', ')})`)
      assert.ok(statSync(join(dir, 'maestro-01.mp4'), { throwIfNoEntry: false }), 'nada fuera de revision/')
      const doc = JSON.parse(readFileSync(join(rev, 'maestro.json'), 'utf8'))
      assert.deepEqual(
        doc.fuentes.map((f: { maestro: string }) => f.maestro.replaceAll('\\', '/')),
        ['revision/maestro-01.mp4']
      )

      // Volver a abrirlo lee la copia sin editar, no el MP4 exportado: los recortes y la portada no se aplican dos veces.
      const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
      assert.equal(d.modo, 'post')
      assert.equal(d.clips.length, 1)
      assert.match(d.clips[0].ruta, /revision\/maestro-01\.mp4$/)
    })
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('exportar dos veces un MP4 terminado no pierde su copia sin editar; un render nuevo del estilo sí la cambia', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-maestro-'))
  const dir = join(trabajo, 'episodio')
  mkdirSync(join(dir, 'out'), { recursive: true })
  const video = join(dir, 'out', 'el-diff-final.mp4')
  await mp4De(video, 'red')
  const original = huella(video)
  const p = await apiPost('video-el-diff', trabajo)
  // El `unir.py` de esta prueba deja en la salida otra cosa que la fuente, como un export con recortes.
  const unir = join(p.app, 'skills', 'video-base', 'scripts', 'unir.py')
  writeFileSync(unir, `${readFileSync(unir, 'utf8')}    open(a[a.index("--salida") + 1], "ab").write(b"editado")\n`)
  const exportar = async () => {
    const r = await fetch(`${p.base}/api/recortes/rearmar`, { method: 'POST', body: JSON.stringify({ proyecto: dir }) })
    assert.equal(r.status, 200, await r.text())
    let e: { estado?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 150 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await (await fetch(`${p.base}/api/recortes/estado?proyecto=${encodeURIComponent(dir)}`)).json()
    }
    assert.equal(e.estado, 'listo', JSON.stringify(e))
    return huella(join(dir, 'revision', 'maestro-01.mp4'))
  }
  try {
    assert.equal(await exportar(), original)
    const exportado = huella(video)
    assert.notEqual(exportado, original)
    assert.equal(await exportar(), original, 'la segunda exportación parte del original')
    assert.equal(await exportar(), original, 'y la tercera')
    assert.equal(huella(video), exportado, 'lo editado no se aplica encima de lo ya editado')
    // El estilo vuelve a hacer el video: ese es el original nuevo.
    await mp4De(video, 'blue')
    const nuevo = huella(video)
    assert.equal(await exportar(), nuevo)
    assert.equal(await exportar(), nuevo)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/*
 * La portada que «El Diff» pega delante (su tramo `00-portada`) va marcada como la de `portada.mjs` de video-base, para
 * que el export la cambie en vez de sumar otra. Se une con su propio `unir_tramos` sobre tramos sintéticos.
 */
test('la portada de «El Diff» sale marcada con hermit-portada, y solo cuando va delante', {
  skip: !hayFfmpeg
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-el-diff-'))
  try {
    const tramo = (nombre: string, color: string, cuadros: number) =>
      correr('ffmpeg', [
        ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=108x192:r=30`],
        ...['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-frames:v', String(cuadros)],
        ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-shortest', join(dir, nombre)]
      ])
    await tramo('00-portada.mov', 'red', 1)
    await tramo('01-cuerpo.mov', 'blue', 30)
    writeFileSync(join(dir, 'lista.txt'), "file '00-portada.mov'\nfile '01-cuerpo.mov'\n")
    writeFileSync(join(dir, 'solo.txt'), "file '01-cuerpo.mov'\n")
    await correr(
      'ffmpeg',
      ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=duration=1.1', '-c:a', 'aac', 'master.m4a'],
      dir
    )
    const scripts = join(import.meta.dirname, '..', 'skills', 'video-el-diff', 'scripts')
    const py = [
      'import sys, types',
      'from pathlib import Path',
      // Pillow solo lo usa la hoja del final: si esta máquina no lo tiene, no hace falta para unir.
      'try:\n    import PIL  # noqa: F401\nexcept ImportError:\n    sys.modules["PIL"] = types.SimpleNamespace(Image=None)',
      `sys.path.insert(0, ${JSON.stringify(scripts)})`,
      'import comun',
      'import final',
      // Lo que instalaría `node_modules` (`npm ci`) o tomaría su turno no corre en un test: si se llama, falla.
      'def _prohibido(*_a, **_k):\n    raise SystemExit("un test no instala nada: se llamó al arreglo de node_modules")',
      'comun._compartidos = comun.enlazar_modulos = final.enlazar_modulos = final.turno_render = _prohibido',
      'd = Path(sys.argv[1])',
      'final.unir_tramos(d / "lista.txt", d / "master.m4a", d / "con.mp4", True)',
      'final.unir_tramos(d / "solo.txt", d / "master.m4a", d / "sin.mp4", False)',
      'print(final.marcada(d / "con.mp4"), final.marcada(d / "sin.mp4"))'
    ].join('\n')
    // Su LOCALAPPDATA y su carpeta temporal son las del test: aun si algo llegara a instalar, no saldría de aquí.
    const casa = join(dir, 'casa')
    mkdirSync(casa)
    await sinInstalar(async () => {
      const salida = await correr(rutaPython(), ['-B', '-X', 'utf8', '-c', py, dir], undefined, {
        ...process.env,
        LOCALAPPDATA: casa,
        TMPDIR: casa,
        TEMP: casa,
        TMP: casa
      })
      assert.equal(salida.trim(), 'True False')
    }, [join(casa, 'video-el-diff')])
    const comentario = async (f: string) =>
      (await ffprobe(join(dir, f), ['-show_entries', 'format_tags=comment', '-of', 'default=nw=1:nk=1'])).trim()
    assert.equal(await comentario('con.mp4'), 'hermit-portada')
    assert.equal(await comentario('sin.mp4'), '')
    // El primer cuadro es la portada (roja), con un cuadro más que el cuerpo.
    const rgb = await new Promise<Buffer>((listo) =>
      execFile(
        'ffmpeg',
        [
          '-v',
          'error',
          '-i',
          join(dir, 'con.mp4'),
          '-frames:v',
          '1',
          '-vf',
          'scale=1:1',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          '-'
        ],
        { encoding: 'buffer' },
        (_e, stdout) => listo(stdout)
      )
    )
    assert.ok(rgb[0] > 200 && rgb[2] < 60, `primer cuadro ${[...rgb].join(',')}`)
    const cuadros = async (f: string) =>
      Number(
        (
          await ffprobe(join(dir, f), [
            '-select_streams',
            'v:0',
            '-count_packets',
            '-show_entries',
            'stream=nb_read_packets',
            '-of',
            'csv=p=0'
          ])
        ).trim()
      )
    assert.equal(await cuadros('con.mp4'), (await cuadros('sin.mp4')) + 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

/* ---------- El contrato de las capas: filas de solo lectura (Spec 15.O, issue 171) ---------- */

/**
 * Un proyecto `post` de un estilo del motor: su MP4 en `out/`, la voz en `public/sonido/` y un `src/edicion.json`
 * escrito por el `Comp` de la base, con una tarjeta, un titular, la marca, el CTA, un subtítulo, un adorno y el material.
 */
async function proyectoDelMotor(trabajo: string, editables = false) {
  const dir = join(trabajo, 'caso')
  mkdirSync(join(dir, 'out'), { recursive: true })
  mkdirSync(join(dir, 'public', 'sonido'), { recursive: true })
  await mp4De(join(dir, 'out', 'caso.mp4'), 'black', 2)
  writeFileSync(join(dir, 'public', 'sonido', 'voz.wav'), 'wav')
  const programa = [
    'import os, sys',
    'sys.path.insert(0, sys.argv[1])',
    'from comp import Comp',
    'os.chdir(sys.argv[2])',
    'os.makedirs("src", exist_ok=True)',
    'open("tokens.css", "w").write(":root{}")',
    `c = Comp(2, 1080, 1920, cid="cri", editables=${editables ? 'True' : 'False'})`,
    'c.escena("Tarjeta 1", 0, 1)',
    'c.clip(0, 1, \'<div class="cri-quote">CASO 4</div>\', 1, pieza="tarjeta")',
    'c.clip(1, 2, \'<div class="pol-titular">ÚLTIMA HORA</div>\', 20, pieza="titular")',
    'c.clip(0, 2, \'<div class="pub-marca">ACME</div>\', 8, pieza="marca")',
    'c.clip(1.5, 2, \'<div class="pub-pill"><span>COMPRA YA</span></div>\', 10, pieza="cta")',
    'c.clip(0.2, 0.9, \'<div><span class="w">HOLA</span> <span class="w">YA</span></div>\', 85, pieza="subtitulo")',
    'c.clip(1, 1.4, \'<div class="top-flash"></div>\', 95, pieza="flash")',
    'c.video(1, 2, "material/clip.mp4", 0, 1, pieza="material")',
    'c.write("src/edicion.json", tokens="tokens.css", title="Caso",',
    '        sonido={"voz": {"src": "sonido/voz.wav", "desde": 0, "hasta": 60, "volumen": 1}})',
    ''
  ].join('\n')
  await correr(rutaPython(), [
    '-I',
    '-B',
    '-X',
    'utf8',
    '-c',
    programa,
    join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts'),
    dir
  ])
  return dir
}

test('el GET de un proyecto del motor trae cada capa declarada como fila de solo lectura', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-'))
  const p = await apiPost('video-crimen', trabajo)
  try {
    const dir = await proyectoDelMotor(trabajo)
    const d = await (await fetch(`${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json()
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: { id: string; capa?: string; texto: string; desde: number; hasta: number; ref?: boolean }) => [
        t.id,
        t.capa ?? 'texto',
        t.texto,
        t.desde,
        t.hasta,
        t.ref
      ]),
      [
        ['c1', 'tarjeta', 'CASO 4', 0, 1, true],
        ['c2', 'texto', 'ÚLTIMA HORA', 1, 2, true],
        ['c3', 'texto', 'ACME', 0, 2, true],
        ['c4', 'texto', 'COMPRA YA', 1.5, 2, true],
        ['v7', 'material', 'clip.mp4', 1, 2, true]
      ]
    )
    assert.deepEqual(
      d.subtitulos.map((s: { id: string; texto: string; inicio: number; fin: number; ref?: boolean }) => [
        s.id,
        s.texto,
        s.inicio,
        s.fin,
        s.ref
      ]),
      [['c5', 'HOLA YA', 0.2, 0.9, true]]
    )
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('guardar con una fila de solo lectura cambiada no aplica el cambio, y la declaración queda igual byte a byte', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-'))
  const p = await apiPost('video-crimen', trabajo)
  try {
    const dir = await proyectoDelMotor(trabajo)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const declaracion = join(dir, 'src', 'edicion.json')
    const antes = huella(declaracion)
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    // El Editor manda las filas como las tiene: una de solo lectura con otro texto, otra sin la marca `ref` (un
    // cliente viejo o un error) y una línea de subtítulo cambiada. Más un texto propio, que sí se guarda.
    const textos = d.textos.map((t: { id: string; texto: string; ref?: boolean }) =>
      t.id === 'c1' ? { ...t, texto: 'OTRO CASO' } : t.id === 'c2' ? { ...t, ref: undefined, texto: 'CAMBIADO' } : t
    )
    textos.push({ id: 'txt-mio', texto: 'Mío', desde: 0, hasta: 1 })
    const subtitulos = d.subtitulos.map((s: { texto: string }) => ({ ...s, texto: 'OTRA COSA' }))
    const r = await fetch(`${p.base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
    })
    assert.equal(r.status, 200, await r.text())
    const guardado = JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8'))
    assert.deepEqual(
      (guardado.textos ?? []).map((t: { id: string }) => t.id),
      ['txt-mio']
    )
    assert.deepEqual(guardado.subtitulos ?? [], [])
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
    // Un estilo que no lee las capas cambiadas no recibe ninguna: su render las ignoraría (X6).
    assert.ok(!existsSync(join(dir, 'public', 'edicion.json')), 'sin capas para un estilo que no las lee')
    // Al volver a abrirlo, las filas son las de la declaración.
    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    assert.deepEqual(
      d2.textos.map((t: { id: string; texto: string }) => [t.id, t.texto]),
      [
        ['txt-mio', 'Mío'],
        ['c1', 'CASO 4'],
        ['c2', 'ÚLTIMA HORA'],
        ['c3', 'ACME'],
        ['c4', 'COMPRA YA'],
        ['v7', 'clip.mp4']
      ]
    )
    assert.deepEqual(
      d2.subtitulos.map((s: { texto: string }) => s.texto),
      ['HOLA YA']
    )
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('una acción addText nunca toma el id de una capa declarada: con ese id se niega, sin id recibe uno libre', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-'))
  const p = await apiPost('video-crimen', trabajo)
  try {
    const dir = await proyectoDelMotor(trabajo)
    // Otro estilo puede nombrar sus capas como el Editor nombra los textos nuevos: una capa `txt-1`.
    const declaracion = join(dir, 'src', 'edicion.json')
    const doc = JSON.parse(readFileSync(declaracion, 'utf8'))
    doc.clips.push({
      id: 'txt-1',
      f0: 0,
      f1: 30,
      z: 5,
      cls: '',
      style: '',
      html: '<div>DEL ESTILO</div>',
      pieza: 'texto'
    })
    writeFileSync(declaracion, JSON.stringify(doc))
    const antes = huella(declaracion)
    const accion = async (a: object) =>
      fetch(`${p.base}/api/recortes/acciones`, { method: 'POST', body: JSON.stringify({ proyecto: dir, accion: a }) })
    const guardados = () => {
      try {
        return (JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8')).textos ?? []).map(
          (t: { id: string; texto: string }) => [t.id, t.texto]
        )
      } catch {
        return []
      }
    }
    // Con el id de una capa declarada: se niega y no guarda nada.
    for (const id of ['c1', 'v7', 'txt-1']) {
      const r = await accion({ tipo: 'addText', id, texto: 'PISADO', desde: 0, hasta: 1 })
      assert.equal(r.status, 400, `addText con id ${id}`)
      assert.match((await r.json()).error, /capa del estilo/)
    }
    assert.deepEqual(guardados(), [])
    // Sin id: recibe uno que ninguna capa declarada usa.
    const r = await accion({ tipo: 'addText', texto: 'Mío', desde: 0, hasta: 1 })
    assert.equal(r.status, 200, await r.text())
    const [[id, texto]] = guardados()
    assert.equal(texto, 'Mío')
    assert.ok(!['c1', 'c2', 'c3', 'c4', 'c5', 'v7', 'txt-1'].includes(id), `id libre, no ${id}`)
    // Al abrirlo, el texto propio y la capa del estilo están los dos, cada uno con lo suyo.
    const d = await (await fetch(`${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json()
    const filas = d.textos.map((t: { id: string; texto: string; ref?: boolean }) => [t.id, t.texto, !!t.ref])
    assert.deepEqual(
      filas.filter((f: unknown[]) => f[0] === id || f[0] === 'txt-1'),
      [
        [id, 'Mío', false],
        ['txt-1', 'DEL ESTILO', true]
      ]
    )
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

// Spec 15.P (issue 173): las capas de un estilo que las lee (`editable`) se guardan en `public/edicion.json` (`capas`).
test('una capa editable cambiada se guarda en la edición, vuelve en el GET, y restaurarla quita su cambio', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-'))
  const p = await apiPost('publicidad', trabajo)
  try {
    const dir = await proyectoDelMotor(trabajo, true)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const declaracion = join(dir, 'src', 'edicion.json')
    const edicion = join(dir, 'public', 'edicion.json')
    const antes = huella(declaracion)
    // Lo que ya había en la edición a mano (la entrada de una escena) se queda.
    writeFileSync(edicion, JSON.stringify({ escenas: { 'Tarjeta 1': { entrada: 'fundido' } } }))
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    type Fila = { id: string; texto: string; desde: number; hasta: number; editable?: boolean; textos?: string[] }
    type Linea = { id: string; texto: string; inicio: number; fin: number; editable?: boolean }
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, !!t.editable]),
      [
        ['c1', true],
        ['c2', true],
        ['c3', true],
        ['c4', true],
        ['v7', false]
      ]
    )
    const guardar = async (textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${p.base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    }
    // La tarjeta con su texto nuevo, el titular movido y recortado, una línea de subtítulos con otras palabras; el
    // material (que no es editable) llega cambiado y no se guarda.
    const textos = d.textos.map((t: Fila) =>
      t.id === 'c1'
        ? { ...t, textos: ['CASO 5'], texto: 'CASO 5' }
        : t.id === 'c2'
          ? { ...t, desde: 1.2, hasta: 1.8 }
          : t.id === 'v7'
            ? { ...t, texto: 'otro.mp4', desde: 0 }
            : t
    )
    const subtitulos = d.subtitulos.map((s: Linea) => ({ ...s, texto: 'HOLA YA MISMO' }))
    await guardar(textos, subtitulos)
    const ed = JSON.parse(readFileSync(edicion, 'utf8'))
    // Cada cambio lleva la huella de la versión del estilo sobre la que se hizo.
    const capasDecl: { id: string; pieza: string; html: string; f0: number; f1: number }[] = JSON.parse(
      readFileSync(declaracion, 'utf8')
    ).clips
    const con = (id: string, cambio: object) => {
      const c = capasDecl.find((x) => x.id === id)
      assert.ok(c)
      return { ...cambio, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
    }
    assert.deepEqual(ed, {
      escenas: { 'Tarjeta 1': { entrada: 'fundido' } },
      capas: {
        c1: con('c1', { textos: ['CASO 5'] }),
        c2: con('c2', { f0: 36, f1: 54 }),
        c5: con('c5', { texto: 'HOLA YA MISMO' })
      }
    })
    // Nada de eso va a recortes.json: es del estilo, y su render lo dibuja.
    const guardado = JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8'))
    assert.deepEqual(guardado.textos ?? [], [])
    assert.deepEqual(guardado.subtitulos ?? [], [])
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
    // El GET devuelve las filas cambiadas, con la versión del estilo para restaurarlas.
    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    const fila = (id: string) => d2.textos.find((t: Fila) => t.id === id)
    assert.deepEqual([fila('c1').texto, fila('c1').textos], ['CASO 5', ['CASO 5']])
    assert.deepEqual(
      [fila('c2').desde, fila('c2').hasta, fila('c2').estilo],
      [1.2, 1.8, { texto: 'ÚLTIMA HORA', desde: 1, hasta: 2 }]
    )
    assert.deepEqual([fila('v7').texto, fila('v7').desde], ['clip.mp4', 1])
    assert.deepEqual(
      d2.subtitulos.map((s: Linea) => [s.id, s.texto, s.inicio, s.fin]),
      [['c5', 'HOLA YA MISMO', 0.2, 0.9]]
    )
    // Restaurar: la fila vuelve a la versión del estilo y su cambio sale de `capas`; sin cambios, sin la clave.
    await guardar(
      d2.textos.map((t: Fila & { estilo?: Fila }) => (t.id === 'c2' && t.estilo ? { ...t, ...t.estilo } : t)),
      d2.subtitulos
    )
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')).capas, {
      c1: con('c1', { textos: ['CASO 5'] }),
      c5: con('c5', { texto: 'HOLA YA MISMO' })
    })
    await guardar(
      d2.textos.map((t: Fila & { estilo?: Fila }) => (t.estilo ? { ...t, ...t.estilo } : t)),
      d2.subtitulos.map((s: Linea & { estilo?: Linea }) => ({ ...s, ...s.estilo }))
    )
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), { escenas: { 'Tarjeta 1': { entrada: 'fundido' } } })
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('exportar y cancelar no detienen el servidor con programas síncronos', { skip: !hayFfmpeg }, async () => {
  // Un proyecto en modo post (un video en `out/`: sin Whisper ni capa), junto al de las demás pruebas.
  const post = join(carpeta, 'trabajo', 'frutinovela', 'cancelar-servidor')
  mkdirSync(join(post, 'out'), { recursive: true })
  const r = spawnSync(
    'ffmpeg',
    [
      ...['-nostdin', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=6'],
      ...['-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest'],
      join(post, 'out', 'video.mp4')
    ],
    { encoding: 'utf8' }
  )
  assert.equal(r.status, 0, r.stderr)
  const qp = `proyecto=${encodeURIComponent(post)}`
  if (!editor) throw new Error('La API del Editor no arrancó')
  // Se vigila el hilo de la API (`servirEnHilo`), no el del test.
  const { pedir: alHilo } = editor
  await alHilo('vigilar')
  let programas: { sincronos: string[] } | undefined
  try {
    const pedir = (ruta: string) => pedirCon(ruta, { method: 'POST', body: JSON.stringify({ proyecto: post }) })
    assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
    let e = await json(`/api/recortes/estado?${qp}`)
    for (let i = 0; i < 600 && e.estado === 'corriendo' && (e.progreso ?? 0) < 30; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await json(`/api/recortes/estado?${qp}`)
    }
    assert.equal(e.estado, 'corriendo', e.log)
    assert.equal((await pedir('/api/recortes/cancelar')).status, 200)
    for (let i = 0; i < 300 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await json(`/api/recortes/estado?${qp}`)
    }
    assert.equal(e.estado, 'interrumpido', e.log)
    programas = await alHilo<{ sincronos: string[] }>('soltar')
    const cuales = [...new Set(programas.sincronos)].join(', ')
    assert.equal(programas.sincronos.length, 0, `${programas.sincronos.length} programas síncronos (${cuales})`)
  } finally {
    if (!programas) await alHilo('soltar')
    rmSync(post, { recursive: true, force: true })
  }
})

/* ---------- El proyecto vacío y las fuentes declaradas (Spec 15.H) ---------- */

/**
 * Una API del Editor con una card de prueba que produce video (la card «Video manual» es de 15.I) y unos hilos de
 * mentira que anotan lo que se les pide: `enviados` son los mensajes que le llegarían a un agente.
 */
async function apiVacio(trabajo: string, otras: Card[] = []) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-vacio-'))
  const cards = [
    { id: 'video-de-prueba', title: 'Video de prueba', produce: 'video', cwd: trabajo },
    { id: 'herramienta', title: 'Herramienta', cwd: trabajo },
    ...otras
  ] as Card[]
  const hilos: SessionMeta[] = []
  const enviados: unknown[] = []
  const sessions = {
    create: (input: Omit<SessionMeta, 'id' | 'createdAt' | 'updatedAt' | 'running'>) => {
      const meta = { ...input, id: `hilo-${hilos.length + 1}`, createdAt: 0, updatedAt: 0, running: false }
      hilos.push(meta)
      return meta
    },
    send: (...args: unknown[]) => enviados.push(args),
    list: () => hilos,
    meta: (id: string) => hilos.find((h) => h.id === id)
  } as unknown as Sessions
  const { api } = apiRecortes(
    app,
    () => cards,
    sessions,
    () => false,
    () => 'modelo-de-prueba'
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: mensaje(e) })
    }
  })
  const url = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  const post = async (ruta: string, datos: object) => {
    const r = await fetch(`${url}${ruta}`, { method: 'POST', body: JSON.stringify(datos) })
    return { status: r.status, cuerpo: await r.json() }
  }
  /** Un archivo de la computadora, como lo sube el panel Medios: el cuerpo crudo. */
  const subir = async (ruta: string, cuerpo: Buffer) => {
    const r = await fetch(`${url}${ruta}`, { method: 'POST', body: new Uint8Array(cuerpo) })
    return { status: r.status, cuerpo: await r.json() }
  }
  const get = async (ruta: string) => {
    const r = await fetch(`${url}${ruta}`)
    return { status: r.status, cuerpo: await r.json() }
  }
  return {
    post,
    subir,
    get,
    hilos,
    enviados,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

test('el proyecto vacío: nace su hilo y su carpeta sin mandarle nada al agente, y el Editor lo abre', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-vacio-'))
  const p = await apiVacio(trabajo)
  try {
    const r = await p.post('/api/recortes/nuevo', {
      cardId: 'video-de-prueba',
      nombre: 'Receta de pan',
      formato: 'horizontal'
    })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.deepEqual(p.enviados, [], 'ningún mensaje al agente')
    assert.equal(p.hilos.length, 1)
    const [hilo] = p.hilos
    assert.equal(r.cuerpo.id, hilo.id)
    assert.equal(hilo.cardId, 'video-de-prueba')
    assert.equal(hilo.cwd, trabajo)
    assert.equal(hilo.model, 'modelo-de-prueba')
    // La carpeta se nombra como la de cualquier pieza (`carpetaDePieza`): las palabras que sirven de su nombre.
    assert.equal(hilo.title, 'Receta de pan')
    assert.equal(hilo.carpeta, 'receta-pan')
    const proyecto = join(trabajo, 'receta-pan')
    assert.equal(r.cuerpo.proyecto, proyecto)
    // Sin subtítulos automáticos hasta que los pidan, y sin clips: un proyecto que declara sus fuentes (ninguna).
    assert.deepEqual(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')), {
      version: 2,
      clips: {},
      fuentes: [],
      subtitulos: [],
      formato: 'horizontal'
    })

    // El Editor lo abre por su hilo o por su carpeta (antes, 404: no tenía clips).
    const d = await p.get(`/api/recortes?sesion=${hilo.id}`)
    assert.equal(d.status, 200, JSON.stringify(d.cuerpo))
    assert.deepEqual(d.cuerpo.clips, [])
    assert.deepEqual(d.cuerpo.fuentes, [])
    assert.deepEqual(d.cuerpo.subtitulos, [])
    assert.equal(d.cuerpo.formato, 'horizontal')
    const t = await p.get(`/api/recortes/timeline?proyecto=${encodeURIComponent(proyecto)}`)
    assert.equal(t.status, 200, JSON.stringify(t.cuerpo))
    assert.equal(t.cuerpo.total, 0)
    assert.deepEqual(t.cuerpo.fuentes, [])

    // Otro con el mismo nombre va en su propia carpeta; sin nombre ni formato, uno vertical con la carpeta de fecha de
    // `carpetaDePieza` (`video-MMDD-HHMM`) y el hilo «Video manual».
    const r2 = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba', nombre: 'Receta de pan' })
    assert.equal(r2.cuerpo.proyecto, join(trabajo, 'receta-pan-2'))
    const r3 = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba' })
    assert.match(r3.cuerpo.proyecto, /[\\/]video-\d{4}-\d{4}$/)
    assert.equal(p.hilos[2].title, 'Video manual')
    assert.equal(JSON.parse(readFileSync(join(r3.cuerpo.proyecto, 'recortes.json'), 'utf8')).formato, 'vertical')
    assert.deepEqual(p.enviados, [])

    // Solo de una card que produce video.
    assert.equal((await p.post('/api/recortes/nuevo', { cardId: 'herramienta' })).status, 404)
    assert.equal((await p.post('/api/recortes/nuevo', { cardId: 'no-existe' })).status, 404)
    assert.equal(p.hilos.length, 3)

    // Una carpeta sin clips ni `fuentes` sigue sin abrirse, como antes.
    mkdirSync(join(trabajo, 'otra'))
    assert.equal((await p.get(`/api/recortes?proyecto=${encodeURIComponent(join(trabajo, 'otra'))}`)).status, 404)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('addMedia por la API: mide lo que añade, lo guarda relativo al proyecto y niega lo de fuera', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-vacio-'))
  const p = await apiVacio(trabajo)
  try {
    const { cuerpo } = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba', nombre: 'Medios' })
    const proyecto: string = cuerpo.proyecto
    mkdirSync(join(proyecto, 'medios'))
    mkdirSync(join(proyecto, 'audio'))
    await mp4De(join(proyecto, 'medios', 'toma.mp4'), 'red', 2)
    await correr('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=64x96',
      '-frames:v',
      '1',
      join(proyecto, 'medios', 'foto.png')
    ])
    await correr('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=3',
      join(proyecto, 'audio', 'musica.wav')
    ])
    writeFileSync(join(trabajo, 'fuera.png'), 'no es del proyecto')

    const r = await p.post('/api/recortes/acciones', {
      proyecto,
      acciones: [
        { tipo: 'addMedia', medio: 'video', ruta: 'medios/toma.mp4' },
        // Una ruta absoluta dentro del proyecto se guarda relativa a él.
        { tipo: 'addMedia', medio: 'imagen', ruta: join(proyecto, 'medios', 'foto.png'), duracion: 1.5 },
        { tipo: 'addMedia', medio: 'audio', ruta: 'audio/musica.wav', en: 0.5 },
        { tipo: 'trim', clipId: 'imagen-1', hasta: 2.5 }
      ]
    })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.deepEqual(
      r.cuerpo.resultados.map((x: { id?: string }) => x.id),
      ['video-1', 'imagen-1', 'mus-1', undefined]
    )
    assert.ok(Math.abs(r.cuerpo.total - 4.5) < 0.05, String(r.cuerpo.total))
    const doc = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    assert.deepEqual(doc.fuentes, [
      { id: 'video-1', ruta: 'medios/toma.mp4', tipo: 'video' },
      { id: 'imagen-1', ruta: 'medios/foto.png', tipo: 'imagen' }
    ])
    assert.ok(Math.abs(doc.clips['video-1'].hasta - 2) < 0.05)
    assert.equal(doc.clips['imagen-1'].hasta, 2.5)
    assert.equal(doc.audios[0].src, 'audio/musica.wav')
    assert.ok(Math.abs(doc.audios[0].fin - 3) < 0.05)

    // La línea de tiempo y el GET las ven como clips, cada una con su tipo.
    const t = await p.get(`/api/recortes/timeline?proyecto=${encodeURIComponent(proyecto)}`)
    assert.deepEqual(t.cuerpo.orden, ['video-1', 'imagen-1'])
    assert.deepEqual(t.cuerpo.fuentes, doc.fuentes)
    const d = await p.get(`/api/recortes?proyecto=${encodeURIComponent(proyecto)}`)
    assert.deepEqual(
      d.cuerpo.clips.map((c: { nombre: string; ruta: string; tipo?: string }) => [c.nombre, c.ruta, c.tipo]),
      [
        ['video-1', join(proyecto, 'medios', 'toma.mp4').replaceAll('\\', '/'), 'video'],
        ['imagen-1', join(proyecto, 'medios', 'foto.png').replaceAll('\\', '/'), 'imagen']
      ]
    )

    // Lo de fuera del proyecto, o lo que no está, no entra y el lote no cambia nada.
    const antes = readFileSync(join(proyecto, 'recortes.json'), 'utf8')
    for (const ruta of ['../fuera.png', join(trabajo, 'fuera.png'), 'medios/no-esta.png']) {
      const mal = await p.post('/api/recortes/acciones', {
        proyecto,
        acciones: [{ tipo: 'addMedia', medio: 'imagen', ruta }]
      })
      assert.equal(mal.status, 400, ruta)
    }
    assert.equal(readFileSync(join(proyecto, 'recortes.json'), 'utf8'), antes)

    // Borrar las dos deja el proyecto vacío, que se sigue abriendo.
    const v = await p.post('/api/recortes/acciones', {
      proyecto,
      acciones: [
        { tipo: 'delete', clipId: 'video-1' },
        { tipo: 'delete', clipId: 'imagen-1' }
      ]
    })
    assert.equal(v.status, 200, JSON.stringify(v.cuerpo))
    assert.deepEqual(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')).fuentes, [])
    assert.equal((await p.get(`/api/recortes?proyecto=${encodeURIComponent(proyecto)}`)).status, 200)
    assert.deepEqual(p.enviados, [])
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('armar a mano: importar videos y fotos a sus carpetas, y una foto de «Mis imágenes» copiada por contenido', {
  skip: !hayFfmpeg
}, async () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-manual-'))
  const trabajo = join(raiz, 'video')
  const galeria = join(raiz, 'imagenes')
  mkdirSync(trabajo)
  mkdirSync(join(galeria, 'lote'), { recursive: true })
  const p = await apiVacio(trabajo, [
    { id: 'imagenes-de-prueba', title: 'Imágenes', produce: 'imagen', cwd: galeria } as Card
  ])
  try {
    const { cuerpo } = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba', nombre: 'A mano' })
    const proyecto: string = cuerpo.proyecto
    const q = `proyecto=${encodeURIComponent(proyecto)}`
    const hechos = join(raiz, 'hechos')
    mkdirSync(hechos)
    await mp4De(join(hechos, 'toma.mp4'), 'red', 2)
    await correr('ffmpeg', [
      ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=64x96', '-frames:v', '1'],
      join(galeria, 'lote', 'foto.png')
    ])
    const mp4 = readFileSync(join(hechos, 'toma.mp4'))
    const png = readFileSync(join(galeria, 'lote', 'foto.png'))

    // Un video: a `videos/`, medido con ffprobe (su tamaño y sus cuadros por segundo).
    const v = await p.subir(`/api/recortes/importar?${q}&nombre=${encodeURIComponent('Mi toma.mp4')}`, mp4)
    assert.equal(v.status, 200, JSON.stringify(v.cuerpo))
    assert.deepEqual(
      [v.cuerpo.medio, v.cuerpo.src, v.cuerpo.ancho, v.cuerpo.alto, v.cuerpo.fps],
      ['video', 'videos/Mi-toma.mp4', 108, 192, 30]
    )
    assert.ok(Math.abs(v.cuerpo.duracion - 2) < 0.1, String(v.cuerpo.duracion))
    // Una foto: a `imagenes/`.
    const f = await p.subir(`/api/recortes/importar?${q}&nombre=foto.png`, png)
    assert.equal(f.status, 200, JSON.stringify(f.cuerpo))
    assert.deepEqual([f.cuerpo.medio, f.cuerpo.src], ['imagen', 'imagenes/foto.png'])
    // Lo que no es video, foto ni audio: 400 y nada en disco. Un nombre que sube de carpeta cae dentro.
    assert.equal((await p.subir(`/api/recortes/importar?${q}&nombre=x.gif`, png)).status, 400)
    assert.equal((await p.subir(`/api/recortes/importar?${q}&nombre=x.mp4`, Buffer.from('texto'))).status, 400)
    const subeCarpeta = await p.subir(`/api/recortes/importar?${q}&nombre=${encodeURIComponent('../../x.png')}`, png)
    assert.equal(subeCarpeta.cuerpo.src, 'imagenes/x.png')
    assert.deepEqual(readdirSync(raiz).sort(), ['hechos', 'imagenes', 'video'])
    // Un proyecto de fuera de las carpetas de las piezas no recibe nada.
    const ajeno = await p.subir(`/api/recortes/importar?proyecto=${encodeURIComponent(hechos)}&nombre=y.png`, png)
    assert.equal(ajeno.status, 404)
    assert.deepEqual(readdirSync(hechos), ['toma.mp4'])

    // «Mis imágenes»: la foto de la galería se copia al proyecto por su contenido, una vez aunque se añada dos.
    const pieza = join(galeria, 'lote', 'foto.png')
    const a = await p.post('/api/recortes/medio', { proyecto, origen: 'imagen', id: pieza })
    const b = await p.post('/api/recortes/medio', { proyecto, origen: 'imagen', id: pieza })
    assert.equal(a.status, 200, JSON.stringify(a.cuerpo))
    assert.match(a.cuerpo.imagen.src, /^imagenes\/medio-[0-9a-f]{16}\.png$/)
    assert.equal(a.cuerpo.imagen.src, b.cuerpo.imagen.src)
    assert.deepEqual(readFileSync(join(proyecto, a.cuerpo.imagen.src)), png)
    // Solo lo que la galería lista como imagen terminada: una ruta de fuera, o una que no es pieza, no.
    for (const id of [join(hechos, 'toma.mp4'), join(proyecto, 'imagenes', 'foto.png'), '../../etc/passwd']) {
      const mal = await p.post('/api/recortes/medio', { proyecto, origen: 'imagen', id })
      assert.equal(mal.status, 404, id)
    }

    // Lo importado y la copia entran como fuentes con `addMedia`, igual que lo hace la interfaz al soltarlos.
    const r = await p.post('/api/recortes/acciones', {
      proyecto,
      acciones: [
        { tipo: 'addMedia', medio: 'video', ruta: v.cuerpo.src },
        { tipo: 'addMedia', medio: 'imagen', ruta: a.cuerpo.imagen.src }
      ]
    })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    // Al abrir, la copia que usa una fuente se queda.
    await p.get(`/api/recortes?${q}&abrir=1`)
    assert.ok(existsSync(join(proyecto, a.cuerpo.imagen.src)))
    assert.deepEqual(p.enviados, [])
  } finally {
    await p.cerrar()
    rmSync(raiz, { recursive: true, force: true })
  }
})

test('una imagen encima: entra por la API, el GET la trae y avisa si falta su archivo, y guardar no la pierde', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-encima-'))
  const p = await apiVacio(trabajo)
  try {
    const { cuerpo } = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba', nombre: 'Encima' })
    const proyecto: string = cuerpo.proyecto
    const q = `proyecto=${encodeURIComponent(proyecto)}`
    const guardado = () => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    mkdirSync(join(proyecto, 'imagenes'), { recursive: true })
    writeFileSync(join(proyecto, 'imagenes', 'logo.png'), 'la imagen la abre el export')
    writeFileSync(join(trabajo, 'fuera.png'), 'no es del proyecto')

    const pone = (ruta: string) =>
      p.post('/api/recortes/acciones', {
        proyecto,
        acciones: [{ tipo: 'addMedia', medio: 'imagenSuperpuesta', ruta, en: 1, duracion: 2 }]
      })
    // Una ruta absoluta de dentro se guarda relativa; lo de fuera o lo que no está, no entra.
    const r = await pone(join(proyecto, 'imagenes', 'logo.png'))
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(r.cuerpo.resultados[0].id, 'img-1')
    assert.equal(r.cuerpo.total, 3, 'lo último del proyecto es la imagen')
    const imagen = { id: 'img-1', src: 'imagenes/logo.png', desde: 1, hasta: 3, x: 0.5, y: 0.5, ancho: 0.5 }
    assert.deepEqual(guardado().imagenes, [{ ...imagen, nombre: 'logo' }])
    for (const ruta of ['../fuera.png', 'imagenes/no-esta.png']) assert.equal((await pone(ruta)).status, 400, ruta)

    const linea = await p.get(`/api/recortes/timeline?${q}`)
    assert.equal(linea.cuerpo.total, 3)
    assert.deepEqual(linea.cuerpo.imagenes, guardado().imagenes)
    assert.deepEqual((await p.get(`/api/recortes?${q}`)).cuerpo.imagenes, guardado().imagenes)

    // Guardar sin la clave (una ventana que aún no las conoce) deja las que había; con ella, las que manda.
    const recortes = { version: 2, clips: {}, fuentes: [], subtitulos: [] }
    assert.equal((await p.post('/api/recortes', { proyecto, recortes })).status, 200)
    assert.deepEqual(guardado().imagenes, [{ ...imagen, nombre: 'logo' }])
    const movida = { ...imagen, x: 0.2 }
    await p.post('/api/recortes', { proyecto, recortes: { ...recortes, imagenes: [{ ...movida, falta: true }] } })
    assert.deepEqual(guardado().imagenes, [movida])

    // Una copia del panel Medios que solo usa una imagen encima sigue ahí al abrir el proyecto, y al volver a abrirlo.
    const copia = 'imagenes/medio-0123456789abcdef.png'
    writeFileSync(join(proyecto, copia), 'una copia del panel')
    const deCopia = { ...recortes, imagenes: [{ ...movida, src: copia }] }
    assert.equal((await p.post('/api/recortes', { proyecto, recortes: deCopia })).status, 200)
    for (const _ of [1, 2]) {
      const abierto = await p.get(`/api/recortes?${q}&abrir=1`)
      assert.deepEqual(abierto.cuerpo.imagenes, [{ ...movida, src: copia }])
      assert.ok(existsSync(join(proyecto, copia)))
    }
    await p.post('/api/recortes', { proyecto, recortes: { ...recortes, imagenes: [movida] } })
    await p.get(`/api/recortes?${q}&abrir=1`)
    assert.ok(!existsSync(join(proyecto, copia)), 'sin nadie que la use, se limpia')

    // Sin su archivo, el Editor abre igual y dice cuál falta.
    rmSync(join(proyecto, 'imagenes', 'logo.png'))
    const d = await p.get(`/api/recortes?${q}`)
    assert.equal(d.status, 200)
    assert.deepEqual(d.cuerpo.imagenes, [{ ...movida, falta: true }])
    await p.post('/api/recortes', { proyecto, recortes: { ...recortes, imagenes: [] } })
    assert.equal('imagenes' in guardado(), false)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un efecto encima: entra por la API, los dos GET lo traen y guardar sin nombrarlo no lo pierde', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-efectos-'))
  const p = await apiVacio(trabajo)
  try {
    const { cuerpo } = await p.post('/api/recortes/nuevo', { cardId: 'video-de-prueba', nombre: 'Efectos' })
    const proyecto: string = cuerpo.proyecto
    const q = `proyecto=${encodeURIComponent(proyecto)}`
    const guardado = () => JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
    const r = await p.post('/api/recortes/acciones', {
      proyecto,
      acciones: [
        { tipo: 'addText', id: 't', texto: 'hola', desde: 0, hasta: 2 },
        { tipo: 'addEffect', efecto: 'vineta', hasta: 8, params: { intensidad: 0.6, respira: false } }
      ]
    })
    assert.equal(r.status, 200, JSON.stringify(r.cuerpo))
    assert.equal(r.cuerpo.resultados[1].id, 'ef-1')
    assert.equal(r.cuerpo.total, 2, 'el efecto no alarga el proyecto')
    const efecto = { id: 'ef-1', tipo: 'vineta', desde: 0, hasta: 8, params: { intensidad: 0.6 } }
    assert.deepEqual(guardado().efectos, [efecto])
    assert.deepEqual((await p.get(`/api/recortes/timeline?${q}`)).cuerpo.efectos, [efecto])
    assert.deepEqual((await p.get(`/api/recortes?${q}`)).cuerpo.efectos, [efecto])

    // Un guardado que no los nombra los deja como estaban; con la lista, manda la lista, comprobada.
    const { efectos: _, ...recortes } = guardado()
    await p.post('/api/recortes', { proyecto, recortes })
    assert.deepEqual(guardado().efectos, [efecto])
    const otro = { id: 'ef-2', tipo: 'estelas', desde: 1, hasta: 1.3 }
    await p.post('/api/recortes', { proyecto, recortes: { ...recortes, efectos: [otro, { id: 'x', tipo: 'no' }] } })
    assert.deepEqual(guardado().efectos, [otro])
    const mal = await p.post('/api/recortes/acciones', {
      proyecto,
      acciones: [{ tipo: 'addEffect', efecto: 'estelas', params: { intensidad: 9 } }]
    })
    assert.equal(mal.status, 400)
    assert.match(mal.cuerpo.error, /va de 0 a 3/)
    await p.post('/api/recortes', { proyecto, recortes: { ...recortes, efectos: [] } })
    assert.equal('efectos' in guardado(), false)
    assert.equal('efectos' in (await p.get(`/api/recortes?${q}`)).cuerpo, false)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/*
 * El MP4 que deja el export de un proyecto armado a mano no es una fuente suya (issue 344). Aquí el montaje ya hecho va
 * escrito a mano (`revision/transcripcion.txt`, la nota de `unir.py`); el export entero, en `recortes-rearmar.test.ts`.
 */
async function armado(trabajo: string, nombre: string, doc: object, notas?: string) {
  const dir = join(trabajo, nombre)
  for (const d of ['out', 'imagenes', 'revision']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'imagenes', 'foto.png'), 'foto')
  await mp4De(join(dir, 'out', `final-${nombre}.mp4`), 'red', 2)
  writeFileSync(join(dir, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, ...doc }))
  if (notas !== undefined) writeFileSync(join(dir, 'revision', 'transcripcion.txt'), notas)
  return dir
}
const FOTO = { id: 'imagen-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }
const NOTA_FOTO = 'foto (0.0-2.0 s, de 2.0): (sin voz)\n'

test('un proyecto armado a mano y ya afectado se abre limpio, con lo de la persona en su sitio', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-armado-'))
  const p = await apiVacio(trabajo)
  try {
    const dir = await armado(
      trabajo,
      'afectado',
      {
        fuentes: [FOTO],
        clips: { 'imagen-1': { hasta: 2 }, 'video-01': { volumen: 0.4 } },
        orden: ['video-01', 'imagen-1'],
        textos: [{ id: 'txt-1', texto: 'Hola', desde: 2.5, hasta: 3.5 }],
        subtitulos: []
      },
      NOTA_FOTO
    )
    // Ya exportó dos veces: su primer MP4 está copiado como si fuera el video sin editar.
    const mp4 = join(dir, 'out', 'final-afectado.mp4')
    const maestro = join('revision', 'maestro-01.mp4')
    copyFileSync(mp4, join(dir, maestro))
    const { mtimeMs } = statSync(mp4)
    writeFileSync(
      join(dir, 'revision', 'maestro.json'),
      JSON.stringify({
        modo: 'post',
        salida: mp4,
        exportadoMtime: mtimeMs,
        fuentes: [{ nombre: 'video-01', origen: mp4, maestro, origenMtime: mtimeMs }]
      })
    )
    const q = `proyecto=${encodeURIComponent(dir)}`
    // El agente lo abre antes que nadie: tampoco ve el export.
    const t = await p.get(`/api/recortes/timeline?${q}`)
    assert.deepEqual(t.cuerpo.orden, ['imagen-1'])
    assert.equal(t.cuerpo.total, 2)
    const d = await p.get(`/api/recortes?${q}`)
    assert.equal(d.cuerpo.modo, 'clips')
    assert.deepEqual(
      d.cuerpo.clips.map((c: { nombre: string }) => c.nombre),
      ['imagen-1']
    )
    // El texto estaba medio segundo dentro de la foto, y ahí sigue.
    assert.deepEqual([d.cuerpo.textos[0].desde, d.cuerpo.textos[0].hasta], [0.5, 1.5])
    const doc = JSON.parse(readFileSync(join(dir, 'recortes.json'), 'utf8'))
    assert.deepEqual([doc.orden, Object.keys(doc.clips)], [['imagen-1'], ['imagen-1']])
    // Una vez limpio, abrirlo no lo vuelve a escribir.
    const antes = statSync(join(dir, 'recortes.json')).mtimeMs
    await p.get(`/api/recortes?${q}`)
    assert.equal(statSync(join(dir, 'recortes.json')).mtimeMs, antes)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un MP4 de `out/` que no salió de las fuentes declaradas se sigue editando como antes', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-armado-'))
  const p = await apiVacio(trabajo)
  const clipsDe = async (dir: string) => {
    const { cuerpo } = await p.get(`/api/recortes?proyecto=${encodeURIComponent(dir)}`)
    return [cuerpo.modo, ...cuerpo.clips.map((c: { nombre: string }) => c.nombre)]
  }
  try {
    const conFoto = { fuentes: [FOTO], clips: { 'imagen-1': { hasta: 2 } } }
    // El video de un estilo, con una foto que la persona puso encima.
    assert.deepEqual(await clipsDe(await armado(trabajo, 'estilo', conFoto)), ['post', 'video-01', 'imagen-1'])
    // Una novela terminada cuyos `clips/` ya no están: su MP4 es todo lo que queda de las escenas.
    const novela = 'esc-01 (0.0-2.0 s, de 8.0, recorte 0.0-2.0): hola\n'
    assert.deepEqual(await clipsDe(await armado(trabajo, 'novela', conFoto, novela)), ['post', 'video-01', 'imagen-1'])
    // Un video soltado que se llama como una escena es una fuente declarada más, también después de borrarlo.
    const toma = await armado(trabajo, 'toma', conFoto, novela)
    mkdirSync(join(toma, 'videos'))
    writeFileSync(join(toma, 'videos', 'esc-01.mp4'), 'toma')
    assert.deepEqual(await clipsDe(toma), ['clips', 'imagen-1'])
    // Quien borró sus fotos y se quedó con el video exportado no se queda sin nada.
    const soloExport = { fuentes: [], orden: ['video-01'] }
    assert.deepEqual(await clipsDe(await armado(trabajo, 'solo', soloExport, NOTA_FOTO)), ['post', 'video-01'])
    // Pero uno que se vacía sin haber tomado su export sigue vacío.
    assert.deepEqual(await clipsDe(await armado(trabajo, 'vacio', { fuentes: [] }, NOTA_FOTO)), ['clips'])
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})
