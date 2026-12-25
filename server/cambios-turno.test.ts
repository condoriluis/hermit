import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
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
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import type { AgentEvent, CambiosTurno, SessionMeta } from '../shared/types.ts'
import type { AgentOptions } from './agent.ts'
import { avances } from './avances.ts'
import { CambiosDeTurnos, TOPES } from './cambios-turno.ts'
import { MOTIVOS } from './deshacer-turno.ts'
import { textos } from './textos/index.ts'
import { resumenDelHilo } from './relevo.ts'
import { Sessions } from './sessions.ts'
import { textosDeEntrega } from './youtube-entrega.ts'
import { historialLigero, paraMandar, rellenar, sinSalidasLargas } from '../shared/historial.ts'
import { chatSinVer } from '../web/src/chat-sin-ver.ts'
import { buildTimeline } from '../web/src/items.ts'

/** Con la máquina de las pruebas ocupada, una foto puede tardar más: ninguna depende de los topes de verdad. */
const HOLGADOS = { ...TOPES, ms: 20_000, espera: 30_000 }

/** Un Hermit con agentes simulados: el turno lo abre `send`, y lo que hace el agente lo hace la prueba. */
function hermit(t: TestContext, topes = HOLGADOS) {
  const base = mkdtempSync(join(tmpdir(), 'hermit-cambios-'))
  const cwd = join(base, 'estilo')
  mkdirSync(cwd)
  const emitir = new Map<string, AgentOptions['onEvent']>()
  const oyentes = new Set<() => void>()
  const fichas: SessionMeta[] = []
  const abrir = () => {
    const s = new Sessions(
      join(base, 'hilos'),
      () => {
        for (const o of oyentes) o()
      },
      (meta) => fichas.push(meta),
      () => {},
      () => {},
      (opts) => {
        emitir.set(opts.hilo!, opts.onEvent)
        return { send() {}, steer() {}, compact() {}, async interrupt() {}, close() {} }
      }
    )
    Object.assign(s, { cambios: new CambiosDeTurnos(topes) })
    return s
  }
  const h = { sesiones: abrir() }
  t.after(async () => {
    h.sesiones.closeAll()
    await rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  const eventos = (id: string) => h.sesiones.get(id)!.events
  const esperar = (cumple: () => boolean) =>
    new Promise<void>((listo) => {
      const mirar = () => {
        if (!cumple()) return
        oyentes.delete(mirar)
        listo()
      }
      oyentes.add(mirar)
      mirar()
    })
  return Object.assign(h, {
    base,
    cwd,
    eventos,
    esperar,
    fichas,
    reabrir: () => (h.sesiones = abrir()),
    hilo: (carpeta?: string) =>
      h.sesiones.create({ cardId: 'x', title: 'Prueba', model: 'codex:prueba', cwd, ...(carpeta ? { carpeta } : {}) })
        .id,
    /** Manda un mensaje y espera a la foto del principio, que el mensaje no espera. */
    async empieza(id: string) {
      h.sesiones.send(id, 'Hola')
      return h.sesiones.cambios.fotografiado(id)
    },
    emitir: (id: string, e: AgentEvent) => emitir.get(id)!(e),
    acaba: (id: string, at = Date.now(), ok = true) => emitir.get(id)!({ t: 'turn_end', at, ok }),
    async cambios(id: string): Promise<CambiosTurno> {
      await esperar(() => eventos(id).some((e) => e.t === 'cambios'))
      return eventos(id).findLast((e) => e.t === 'cambios')!
    }
  })
}

const reloj = (archivo: string, segundos: number) => {
  const fecha = new Date(Date.now() + segundos * 1000)
  utimesSync(archivo, fecha, fecha)
}

/** Escribe con una fecha de hace un minuto: lo que se escriba después se distingue aunque el disco cuente de 2 en 2 s. */
function viejo(archivo: string, texto: string | Buffer) {
  mkdirSync(dirname(archivo), { recursive: true })
  writeFileSync(archivo, texto)
  reloj(archivo, -60)
}

test('crear, cambiar y borrar, también desde un comando: la lista va detrás del fin del turno y en el registro', async (t) => {
  const h = hermit(t)
  const p = join(h.cwd, 'video')
  viejo(join(p, 'guion.md'), 'uno')
  viejo(join(p, 'igual.md'), 'igual')
  viejo(join(p, 'fuentes', 'sobra.txt'), 'x')
  const id = h.hilo('video')
  assert.equal(await h.empieza(id), true)
  // Un programa cualquiera, como el que lanza un agente desde la consola: no dice qué archivos toca.
  execFileSync(
    process.execPath,
    [
      '-e',
      `const fs = require('fs')
fs.writeFileSync('guion.md', 'dos y tres')
fs.mkdirSync('fuentes/voz')
fs.writeFileSync('fuentes/voz/uno.txt', '')
fs.rmSync('fuentes/sobra.txt')`
    ],
    { cwd: p }
  )
  h.acaba(id, 1234)
  assert.equal(h.sesiones.meta(id)!.running, false, 'el fin del turno no espera a la lista')
  assert.deepEqual(await h.cambios(id), {
    t: 'cambios',
    turno: 1234,
    lista: [
      { ruta: 'guion.md', que: 'cambiado' },
      { ruta: 'fuentes/sobra.txt', que: 'borrado' },
      { ruta: 'fuentes/voz/uno.txt', que: 'creado' }
    ],
    deshacer: { motivo: textos('chat')[MOTIVOS.otros], clave: 'chat.turnoOtros' }
  })
  assert.deepEqual(
    h
      .eventos(id)
      .slice(-2)
      .map((e) => e.t),
    ['turn_end', 'cambios']
  )
  // Otro Hermit lo lee del disco, detrás del `turn_end` de siempre.
  h.sesiones.closeAll()
  h.reabrir()
  assert.deepEqual(
    h
      .eventos(id)
      .slice(-2)
      .map((e) => e.t),
    ['turn_end', 'cambios']
  )
  assert.deepEqual(h.eventos(id).at(-2), { t: 'turn_end', at: 1234, ok: true })
})

/** Lo que cambió con `hacer` entre las dos fotos, o null. */
async function entre(t: TestContext, antes: (p: string) => void, hacer: (p: string) => void, topes = HOLGADOS) {
  const base = mkdtempSync(join(tmpdir(), 'hermit-fotos-'))
  t.after(() => rm(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const p = join(base, 'video')
  mkdirSync(p)
  antes(p)
  const c = new CambiosDeTurnos(topes)
  c.empieza('a', p, false)
  await c.fotografiado('a')
  hacer(p)
  return (await c.acaba('a', p))?.cambios ?? null
}

test('lo reescrito con lo mismo no cambió, y un cambio del mismo tamaño sí', async (t) => {
  const r = await entre(
    t,
    (p) => {
      viejo(join(p, 'mismo.json'), '{"a":1}')
      viejo(join(p, 'otro.json'), '{"a":1}')
      viejo(join(p, 'grande.wav'), Buffer.alloc(100_000))
    },
    (p) => {
      writeFileSync(join(p, 'mismo.json'), '{"a":1}')
      writeFileSync(join(p, 'otro.json'), '{"a":2}')
      writeFileSync(join(p, 'grande.wav'), Buffer.alloc(100_000, 1))
    }
  )
  assert.deepEqual(r, {
    lista: [
      { ruta: 'grande.wav', que: 'cambiado' },
      { ruta: 'otro.json', que: 'cambiado' }
    ]
  })
})

test('lo creado y borrado en el mismo turno no sale, y sin cambios no hay lista', async (t) => {
  const r = await entre(
    t,
    (p) => viejo(join(p, 'a.txt'), 'a'),
    (p) => {
      writeFileSync(join(p, 'paso.txt'), 'x')
      rmSync(join(p, 'paso.txt'))
    }
  )
  assert.equal(r, null)
})

test('no se sigue un enlace que sale de la carpeta', async (t) => {
  const r = await entre(
    t,
    (p) => {
      viejo(join(p, '..', 'fuera', 'ajeno.txt'), 'a')
      // En Windows, una unión (`junction`) no pide permisos de administrador; en los demás es un enlace normal.
      symlinkSync(join(p, '..', 'fuera'), join(p, 'enlace'), 'junction')
    },
    (p) => {
      writeFileSync(join(p, '..', 'fuera', 'ajeno.txt'), 'cambiado')
      writeFileSync(join(p, '..', 'fuera', 'nuevo.txt'), 'x')
      symlinkSync(join(p, '..', 'fuera'), join(p, 'otro'), 'junction')
      writeFileSync(join(p, 'propio.txt'), 'x')
    }
  )
  assert.deepEqual(r, { lista: [{ ruta: 'propio.txt', que: 'creado' }] })
})

test('lo que rehace una máquina no se cuenta: dependencias, cachés, proxies, cuadros y temporales', async (t) => {
  const r = await entre(
    t,
    () => {},
    (p) => {
      for (const f of [
        'node_modules/x/index.js',
        '.cache/x',
        'revision/proxies/a.mp4',
        'fuentes/__pycache__/a.pyc',
        'out/partes/p1.mp4',
        'out/cuadro-0001.png',
        'recortes.json.tmp',
        'a.mp4.parte',
        '.DS_Store',
        'Thumbs.db',
        // Y lo que sí:
        'out/final.mp4',
        'out/redes/tiktok.mp4',
        'cuadros/esc-001.jpg'
      ])
        viejo(join(p, f), 'x')
    }
  )
  assert.deepEqual(
    r?.lista.map((c) => c.ruta),
    ['out/final.mp4', 'out/redes/tiktok.mp4', 'cuadros/esc-001.jpg']
  )
})

test('más de los que caben: los de arriba primero, y cuántos faltan', async (t) => {
  const r = await entre(
    t,
    () => {},
    (p) => {
      for (let i = 0; i < 60; i++) viejo(join(p, 'clips', `${i}.txt`), 'x')
      viejo(join(p, 'recortes.json'), '{}')
    }
  )
  assert.equal(r?.lista.length, 50)
  assert.equal(r?.lista[0].ruta, 'recortes.json')
  assert.equal(r?.mas, 11)
})

test('lo que más importa se nombra primero: la edición, el guion, la voz, los subtítulos, la portada y los videos', async (t) => {
  // En el orden en que tienen que salir, aunque estén más hondo que lo demás.
  const importan = [
    'recortes.json',
    'src/edicion.json',
    'guion.md',
    'voces/uno.json',
    'fuentes/voz/original.wav',
    'subtitulos/uno.json',
    'portada.png',
    'portada/uno.png',
    'out/final.mp4'
  ]
  const r = await entre(
    t,
    () => {},
    (p) => {
      for (let i = 10; i < 70; i++) viejo(join(p, `${i}.png`), 'x')
      // Un borrador no es un video terminado, y `guiones` no es el guion.
      for (const ruta of [...importan, 'out/_borrador.mp4', 'guiones.txt']) viejo(join(p, ruta), 'x')
    }
  )
  assert.deepEqual(
    r?.lista.map((c) => c.ruta),
    [...importan, ...Array.from({ length: 41 }, (_, i) => `${i + 10}.png`)]
  )
  assert.equal(r?.mas, 21)
})

test('una carpeta por encima del tope de archivos o de tiempo, o que tarda de más: ni lista ni error', async (t) => {
  const llenar = (p: string) => {
    for (let i = 0; i < 20; i++) viejo(join(p, `${i}.txt`), 'x')
  }
  const crear = (p: string) => writeFileSync(join(p, 'nuevo.txt'), 'x')
  assert.equal(await entre(t, llenar, crear, { ...HOLGADOS, archivos: 19 }), null)
  // Cabía al empezar y ya no: el turno creó de más.
  assert.equal(await entre(t, llenar, crear, { ...HOLGADOS, archivos: 20 }), null)
  assert.equal((await entre(t, llenar, crear, { ...HOLGADOS, archivos: 21 }))?.lista.length, 1)
  assert.equal(await entre(t, llenar, crear, { ...HOLGADOS, ms: 0 }), null)
  assert.equal(await entre(t, llenar, crear, { ...HOLGADOS, espera: 0 }), null)
})

test('la carpeta sin crear aún está vacía; la que desaparece o se cambia por otra no da lista', async (t) => {
  assert.deepEqual(
    await entre(
      t,
      (p) => rmSync(p, { recursive: true }),
      (p) => viejo(join(p, 'guion.md'), 'x')
    ),
    { lista: [{ ruta: 'guion.md', que: 'creado' }] }
  )
  const llena = (p: string) => viejo(join(p, 'guion.md'), 'x')
  assert.equal(await entre(t, llena, (p) => renameSync(p, `${p}-2`)), null)
  // Ni la carpeta que la contiene está (un disco desconectado): que vuelva no es que el agente lo creara todo.
  const sin = (p: string) => rmSync(dirname(p), { recursive: true })
  assert.equal(await entre(t, sin, llena), null)

  const h = hermit(t)
  llena(join(h.cwd, 'uno'))
  llena(join(h.cwd, 'dos'))
  const id = h.hilo('uno')
  await h.empieza(id)
  h.sesiones.setCarpeta(id, 'dos')
  assert.equal(await h.sesiones.cambios.acaba(id, join(h.cwd, 'dos')), null)
})

test('lo que no se pudo leer al empezar no se da por creado', {
  // Quitarle la lectura a una carpeta no vale en Windows, ni para root.
  skip: process.platform === 'win32' || process.getuid?.() === 0
}, async (t) => {
  const { chmodSync } = await import('node:fs')
  const r = await entre(
    t,
    (p) => {
      viejo(join(p, 'cerrada', 'a.txt'), 'x')
      chmodSync(join(p, 'cerrada'), 0)
    },
    (p) => {
      chmodSync(join(p, 'cerrada'), 0o700)
      writeFileSync(join(p, 'b.txt'), 'x')
    }
  )
  assert.deepEqual(r, { lista: [{ ruta: 'b.txt', que: 'creado' }] })
})

test('dos hilos en una carpeta lo dicen, y dos en carpetas distintas no', async (t) => {
  const h = hermit(t)
  for (const c of ['uno', 'dos']) mkdirSync(join(h.cwd, c))
  const [a, b, otro] = [h.hilo('uno'), h.hilo('uno'), h.hilo('dos')]
  await Promise.all([h.empieza(a), h.empieza(b), h.empieza(otro)])
  for (const c of ['uno', 'dos']) writeFileSync(join(h.cwd, c, 'nuevo.txt'), 'x')
  // El que acaba segundo también la compartió, aunque ya trabaje solo.
  for (const id of [a, b, otro]) h.acaba(id)
  assert.equal((await h.cambios(a)).compartida, true)
  assert.equal((await h.cambios(b)).compartida, true)
  assert.equal((await h.cambios(otro)).compartida, undefined)
})

test('un hilo que solo trabaja de fondo también comparte la carpeta, y el suyo dice que sigue', async (t) => {
  const h = hermit(t)
  mkdirSync(join(h.cwd, 'uno'))
  const [a, chat] = [h.hilo('uno'), h.hilo()] // el chat sin carpeta trabaja en la de la card, que contiene a la otra
  await h.empieza(a)
  h.emitir(a, { t: 'background', tasks: ['un render'] })
  writeFileSync(join(h.cwd, 'uno', 'a.txt'), 'x')
  h.acaba(a)
  const suyo = await h.cambios(a)
  assert.deepEqual([suyo.fondo, suyo.compartida], [true, undefined])
  await h.empieza(chat)
  writeFileSync(join(h.cwd, 'uno', 'b.txt'), 'x')
  h.acaba(chat)
  assert.deepEqual(await h.cambios(chat).then((c) => [c.lista, c.compartida, c.fondo]), [
    [{ ruta: 'uno/b.txt', que: 'creado' }],
    true,
    undefined
  ])
})

test('lo que Hermit escribe por su cuenta mientras tanto se distingue, aunque acabe antes que el turno', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const h = hermit(t)
  const [a, b] = [h.hilo('uno'), h.hilo('dos')]
  let donde: string[] = []
  h.sesiones.cambios.escribiendo = () => donde
  await Promise.all([h.empieza(a), h.empieza(b)])
  donde = [join(h.cwd, 'uno', 'out')]
  t.mock.timers.tick(1000)
  donde = []
  for (const c of ['uno', 'dos']) viejo(join(h.cwd, c, 'out', 'final.mp4'), 'x')
  h.acaba(a)
  h.acaba(b)
  assert.equal((await h.cambios(a)).hermit, true)
  assert.equal((await h.cambios(b)).hermit, undefined)
})

test('un turno cortado dice lo que sí cambió', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  h.acaba(id, 5, false)
  assert.deepEqual((await h.cambios(id)).lista, [{ ruta: 'a.txt', que: 'creado' }])
})

test('Hermit reiniciado a mitad del turno, o un turno más corto que su foto: sin cambios inventados', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  // Se cae: nadie cierra el turno, y otro Hermit abre los mismos hilos.
  const caido = h.sesiones
  h.reabrir()
  t.after(() => caido.closeAll())
  assert.deepEqual(h.eventos(id).at(-1), { ...h.eventos(id).at(-1), t: 'turn_end', caida: true })
  assert.equal(await h.sesiones.cambios.acaba(id, join(h.cwd, 'uno')), null)

  const c = new CambiosDeTurnos(HOLGADOS)
  c.empieza('corto', h.cwd, false)
  assert.equal(await c.acaba('corto', h.cwd), null)
  // El siguiente turno empieza limpio.
  c.empieza('corto', h.cwd, false)
  assert.equal(await c.fotografiado('corto'), true)
  writeFileSync(join(h.cwd, 'b.txt'), 'x')
  assert.deepEqual((await c.acaba('corto', h.cwd))?.cambios, { lista: [{ ruta: 'b.txt', que: 'creado' }] })
})

test('cerrar Hermit o borrar el hilo mientras se mira la carpeta no escribe nada después', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  const mirando = h.sesiones.cambios.acaba(id, join(h.cwd, 'uno'))
  h.sesiones.closeAll()
  assert.equal(await mirando, null)

  const otro = h.hilo('uno')
  await h.empieza(otro)
  viejo(join(h.cwd, 'uno', 'b.txt'), 'x')
  h.acaba(otro)
  h.sesiones.remove(otro)
  await new Promise(setImmediate)
  assert.equal(existsSync(join(h.base, 'hilos', `${otro}.jsonl`)), false)
})

test('el mensaje sale sin esperar a la foto', (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  h.sesiones.send(id, 'Hola')
  assert.deepEqual(
    h.eventos(id).map((e) => e.t),
    ['user', 'turn_start']
  )
  assert.equal(h.sesiones.meta(id)!.running, true)
})

test('un hilo de antes, sin cambios, se abre igual', (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  h.sesiones.closeAll()
  const registro = join(h.base, 'hilos', `${id}.jsonl`)
  const viejos = '{"t":"user","text":"Hola","at":1}\n{"t":"turn_start","at":2}\n{"t":"turn_end","at":3,"ok":true}\n'
  writeFileSync(registro, viejos)
  h.reabrir()
  assert.deepEqual(h.eventos(id).at(-1), { t: 'turn_end', at: 3, ok: true })
  assert.equal(readFileSync(registro, 'utf8'), viejos)
  assert.equal(readdirSync(join(h.base, 'hilos')).filter((f) => f.endsWith('.jsonl')).length, 1)
})

test('2.000 archivos en muchas carpetas: la lista es justo lo que cambió', async (t) => {
  // Cuánto tarda depende de la máquina: está medido en el PR.
  const r = await entre(
    t,
    (p) => {
      for (let d = 0; d < 20; d++) {
        mkdirSync(join(p, `d${d}`))
        for (let i = 0; i < 100; i++) writeFileSync(join(p, `d${d}`, `${i}.txt`), String(i))
      }
    },
    (p) => {
      writeFileSync(join(p, 'd7', '50.txt'), 'otro texto')
      writeFileSync(join(p, 'd7', 'nuevo.txt'), 'x')
      rmSync(join(p, 'd19', '99.txt'))
    }
  )
  assert.deepEqual(r, {
    lista: [
      { ruta: 'd19/99.txt', que: 'borrado' },
      { ruta: 'd7/50.txt', que: 'cambiado' },
      { ruta: 'd7/nuevo.txt', que: 'creado' }
    ]
  })
})

test('un turno nuevo antes de que esté la lista la cancela: nunca lleva los archivos del nuevo', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  h.acaba(id, 1)
  h.sesiones.send(id, 'Otra cosa')
  viejo(join(h.cwd, 'uno', 'enseguida.txt'), 'x')
  // El agente del turno nuevo ya escribe mientras se hace la segunda foto del anterior.
  assert.equal(await h.sesiones.cambios.fotografiado(id), true)
  viejo(join(h.cwd, 'uno', 'b.txt'), 'x')
  h.acaba(id, 2)
  const c = await h.cambios(id)
  assert.equal(c.turno, 2)
  // Lo escrito antes de la primera foto del nuevo puede no salir, pero nunca como cosa del anterior.
  assert.ok(c.lista.some((x) => x.ruta === 'b.txt'))
  assert.ok(!c.lista.some((x) => x.ruta === 'a.txt'))
  assert.equal(h.eventos(id).filter((e) => e.t === 'cambios').length, 1)
})

test('lo que también guarda el Editor lleva `hermit`, aunque lo escribiera el agente', async (t) => {
  const con = async (...archivos: string[]) =>
    (
      await entre(
        t,
        () => {},
        (p) => {
          for (const a of archivos) viejo(join(p, a), 'x')
        }
      )
    )?.hermit
  for (const a of [
    'recortes.json',
    'editor/video-02/recortes.json',
    'public/edicion.json',
    'portada.png',
    'voces/esc-01.json',
    'subtitulos/final/final.srt',
    'imagenes/enviadas.json'
  ])
    assert.equal(await con(a), true, a)
  assert.equal(await con('guion.md', 'out/final.mp4', 'public/voz.wav'), undefined)
  // También si el archivo no cabe entre los nombrados.
  assert.equal(await con(...Array.from({ length: 60 }, (_, i) => `${i}.txt`), 'voces/esc-01.json'), true)
})

/** Un hilo que acaba con su lista, como queda en el disco. */
const CON_CAMBIOS: AgentEvent[] = [
  { t: 'user', text: 'Hazlo', at: 1 },
  { t: 'turn_start', at: 2 },
  { t: 'text', id: 'x', delta: 'Listo' },
  { t: 'turn_end', at: 3, ok: true },
  { t: 'cambios', turno: 3, lista: [{ ruta: 'el-mango/secreto.md', que: 'creado' }] }
]

test('la lista nunca llega al agente: ni al retomar el hilo ni en el resumen de un relevo', async (t) => {
  assert.doesNotMatch(resumenDelHilo(CON_CAMBIOS, '/t/x'), /secreto|cambios/)
  assert.equal(resumenDelHilo(CON_CAMBIOS, '/t/x'), resumenDelHilo(CON_CAMBIOS.slice(0, -1), '/t/x'))
  assert.deepEqual(textosDeEntrega(CON_CAMBIOS), textosDeEntrega(CON_CAMBIOS.slice(0, -1)))

  const dir = mkdtempSync(join(tmpdir(), 'hermit-leer-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const mandado: string[] = []
  const nada = () => {}
  const abrir = () =>
    new Sessions(dir, nada, nada, nada, nada, () => ({
      send: (texto) => mandado.push(texto),
      steer: (texto) => mandado.push(texto),
      async interrupt() {},
      close() {}
    }))
  const antes = abrir()
  const { id } = antes.create({ cardId: 'x', title: 'Prueba', model: 'codex:prueba', cwd: dir })
  antes.closeAll()
  const escribir = (events: AgentEvent[], cambia: object) => {
    writeFileSync(join(dir, `${id}.jsonl`), events.map((e) => `${JSON.stringify(e)}\n`).join(''))
    const meta = JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
    delete meta.acaboBien
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ ...meta, ...cambia }))
  }

  // Quieto: cómo acabó sale del `turn_end`, y abrirlo no manda nada ni lo da por cortado.
  escribir(CON_CAMBIOS, {})
  const quieto = abrir()
  assert.equal(quieto.meta(id)?.acaboBien, true)
  assert.deepEqual(quieto.get(id)?.events, CON_CAMBIOS)
  quieto.send(id, 'Sigue')
  quieto.closeAll()
  assert.deepEqual(mandado, ['Sigue'])

  // Cortado con un mensaje sin leer y la lista del turno de antes detrás: se le vuelve a mandar el mensaje, y nada más.
  mandado.length = 0
  const [lista] = CON_CAMBIOS.slice(-1)
  escribir([...CON_CAMBIOS.slice(0, -1), { t: 'user', text: 'Y esto', at: 4 }, { t: 'turn_start', at: 5 }, lista], {
    running: true
  })
  const cortado = abrir()
  t.after(() => cortado.closeAll())
  assert.equal(cortado.get(id)?.events.at(-1)?.t, 'turn_end')
  cortado.empezarYa(id)
  assert.equal(mandado.length, 1)
  assert.match(mandado[0], /Y esto$/)
  assert.doesNotMatch(mandado[0], /secreto/)
  // Buscar el hilo que hizo un proyecto no se fía de los archivos que solo cambiaron a su lado.
  assert.equal(cortado.buscaEnHistorial('el-mango'), undefined)
})

test('la pantalla sigue leyendo el fin del turno con la lista detrás', () => {
  const sin = CON_CAMBIOS.slice(0, -1)
  const items = (e: AgentEvent[]) => buildTimeline(rellenar(paraMandar(sinSalidasLargas(historialLigero(e)))))
  // Va en ese mismo fin, para su tarjeta (`FinDeTurno.tsx`): lo demás se dibuja igual que sin ella.
  const solo = items(sin)
  assert.deepEqual(items(CON_CAMBIOS), [...solo.slice(0, -1), { ...solo.at(-1), cambios: CON_CAMBIOS[4], escenas: [] }])
  assert.equal(items(CON_CAMBIOS).at(-1)?.kind, 'turn_end')
  // Llega sola, cuando el hilo ya estaba dibujado.
  const vivo = [...sin]
  buildTimeline(vivo)
  assert.equal(buildTimeline([...vivo, CON_CAMBIOS[4]]).at(-1)?.kind, 'turn_end')
  // Con el chat cerrado, no cuenta como un mensaje sin ver.
  assert.equal(chatSinVer(CON_CAMBIOS, sin.length), null)
  assert.equal(chatSinVer(CON_CAMBIOS, 2), 'mensaje')
})

test('compactar justo al acabar el turno no pierde su lista', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  h.acaba(id, 1)
  h.sesiones.compactar(id)
  assert.equal((await h.cambios(id)).turno, 1)
})

test('la lista llega con el hilo ya quieto: no lo pone a trabajar, ni lo actualiza, ni lo deja sin leer', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  h.acaba(id, 1)
  const ficha = join(h.base, 'hilos', `${id}.json`)
  // «Sin leer» en la barra lateral y el aviso del sistema salen de la ficha: `updatedAt`, `running`, `acaboBien`.
  const [antes, avisos] = [readFileSync(ficha, 'utf8'), h.fichas.length]
  await h.cambios(id)
  assert.equal(readFileSync(ficha, 'utf8'), antes)
  assert.equal(h.fichas.length, avisos)
  assert.equal(h.sesiones.meta(id)?.running, false)
  assert.equal(h.sesiones.anyRunning(), false)
})

test('el historial del hilo que espera su lista no se suelta, y después sí', async (t) => {
  const h = hermit(t)
  const id = h.hilo('uno')
  const otros = Array.from({ length: 12 }, () => h.hilo('otra'))
  h.sesiones.closeAll()
  h.reabrir()
  const enMemoria = () => (h.sesiones as unknown as { events: Map<string, AgentEvent[]> }).events
  const leerOtros = () => {
    for (const otro of otros) h.sesiones.get(otro)
  }
  await h.empieza(id)
  viejo(join(h.cwd, 'uno', 'a.txt'), 'x')
  const suyo = enMemoria().get(id)
  h.acaba(id, 1)
  leerOtros()
  assert.equal(enMemoria().get(id), suyo)
  // Sin mirar el hilo desde aquí: leerlo lo volvería a cargar.
  await h.esperar(() => suyo?.at(-1)?.t === 'cambios')
  leerOtros()
  assert.equal(enMemoria().has(id), false)
  assert.ok(enMemoria().size <= 8)
})

test('ni el avance de la barra lateral ni `npm run hilo` notan la lista', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setImmediate'] })
  let miradas = 0
  const sesiones = { list: () => [], meta: () => void miradas++ } as unknown as Sessions
  const a = avances(
    sesiones,
    () => [],
    () => {}
  )
  a.oir({ type: 'events', sessionId: 'x', from: 4, events: CON_CAMBIOS.slice(4) })
  t.mock.timers.tick(10_000)
  assert.equal(miradas, 0)
  a.oir({ type: 'events', sessionId: 'x', from: 3, events: CON_CAMBIOS.slice(3, 4) })
  t.mock.timers.tick(10_000)
  assert.equal(miradas, 1)

  const repo = mkdtempSync(join(tmpdir(), 'hermit-resumen-'))
  t.after(() => rm(repo, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const hilos = join(repo, 'data', 'sessions')
  mkdirSync(hilos, { recursive: true })
  mkdirSync(join(repo, 'scripts'))
  copyFileSync(new URL('../scripts/hilo.mjs', import.meta.url), join(repo, 'scripts', 'hilo.mjs'))
  writeFileSync(
    join(hilos, 'x.json'),
    JSON.stringify({ id: 'x', title: 'Prueba', cardId: 'x', cwd: repo, acaboBien: true })
  )
  const resumen = (events: AgentEvent[]) => {
    writeFileSync(join(hilos, 'x.jsonl'), events.map((e) => `${JSON.stringify(e)}\n`).join(''))
    const salida = execFileSync(process.execPath, [join(repo, 'scripts', 'hilo.mjs'), 'x'], { encoding: 'utf8' })
    return salida.replace(/^disco libre.*$/m, '')
  }
  const con = resumen(CON_CAMBIOS)
  assert.match(con, /quieto.*1 turnos/)
  assert.equal(con, resumen(CON_CAMBIOS.slice(0, -1)))
})
