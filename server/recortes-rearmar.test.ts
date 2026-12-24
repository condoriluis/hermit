import assert from 'node:assert/strict'
import childProcess, { spawnSync } from 'node:child_process'
import fs, { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { CARD, hacerProyecto, servirEditor } from '../scripts/editor-de-prueba.ts'
import { type EstadoRearme, leerLineaUnir } from '../shared/recortes.ts'
import type { Card } from '../shared/types.ts'
import { rutaPython } from './medios.ts'
import { recortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * «Exportar MP4» del Editor (`POST /api/recortes/rearmar`) guarda en `revision/rearmar.json` lo que tardó cada paso de
 * `unir.py` (Spec 21). Aquí `unir.py` es uno de mentira, en una app de prueba, que solo escribe lo que escribiría el de
 * verdad: así se prueba lo que hace el servidor con su salida, en un segundo y sin depender de la máquina. Deja en
 * `revision/args.json` lo que recibió, para ver lo que pide el servidor. Sin FFmpeg (hace el clip) o sin Python (corre
 * `unir.py`), se salta.
 */

const UNIR = `import json, sys
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1])
(en / "revision" / "args.json").write_text(json.dumps(sys.argv[1:]), encoding="utf-8")
print("HERMIT_PROGRESO: 10|Analizando clip 1/1", flush=True)
print("Transcribo 0:05 de voz.", flush=True)
print("HERMIT_ETAPA: Whisper|1.250|esc-01", flush=True)
print("HERMIT_PROGRESO: 50|Uniendo clips", flush=True)
print("HERMIT_ETAPA: Montaje|2.500", flush=True)
print("HERMIT_ETAPA: Subtítulos y textos|0.750|ASS", flush=True)
`

const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

before(async () => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-rearmar-'))
  const scripts = join(carpeta, 'app', 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(join(scripts, 'unir.py'), UNIR)
  proyecto = await hacerProyecto(join(carpeta, 'trabajo'), 1)
  editor = await servirEditor(join(carpeta, 'trabajo'), join(carpeta, 'app'))
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

test('leerLineaUnir distingue el avance, los pasos terminados y lo demás', () => {
  assert.deepEqual(leerLineaUnir('HERMIT_PROGRESO: 74|Masterizando audio\r'), {
    progreso: 74,
    etapa: 'Masterizando audio'
  })
  assert.deepEqual(leerLineaUnir('HERMIT_ETAPA: Whisper|3.210|esc-07'), {
    terminada: { nombre: 'Whisper', seg: 3.21, detalle: 'esc-07' }
  })
  assert.deepEqual(leerLineaUnir('HERMIT_ETAPA: Codificación final|41.5'), {
    terminada: { nombre: 'Codificación final', seg: 41.5 }
  })
  assert.equal(leerLineaUnir('HERMIT_ETAPA: Montaje|rápido'), null)
  assert.equal(leerLineaUnir('Uniendo 3 clips a 1080x1920@30fps (auto): 24.0 s…'), null)
})

test('rearmar.json guarda los pasos de unir.py en orden, con su detalle', { skip: !hay }, async () => {
  if (!editor) throw new Error('La API del Editor no arrancó')
  const r = await fetch(`${editor.base}/api/recortes/rearmar`, { method: 'POST', body: JSON.stringify({ proyecto }) })
  assert.equal(r.status, 200, await r.text())
  let estado: EstadoRearme & { log?: string } = { estado: 'corriendo' }
  for (let i = 0; i < 200 && estado.estado === 'corriendo'; i++) {
    await new Promise((listo) => setTimeout(listo, 50))
    const e = await fetch(`${editor.base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)
    estado = await e.json()
  }
  assert.equal(estado.estado, 'listo', estado.log ?? '')
  const esperadas = [
    { nombre: 'Whisper', seg: 1.25, detalle: 'esc-01' },
    { nombre: 'Montaje', seg: 2.5 },
    { nombre: 'Subtítulos y textos', seg: 0.75, detalle: 'ASS' }
  ]
  assert.deepEqual(estado.etapas, esperadas)
  const enDisco = JSON.parse(readFileSync(join(proyecto, 'revision', 'rearmar.json'), 'utf8')) as EstadoRearme
  assert.deepEqual(enDisco.etapas, esperadas)
  assert.equal(enDisco.progreso, 100)
  // El registro sigue teniendo todo lo que dijo `unir.py`, también las líneas de los pasos.
  assert.match(estado.log ?? '', /HERMIT_ETAPA: Montaje\|2\.500/)
  assert.match(estado.log ?? '', /Transcribo 0:05 de voz\./)
})

/** Pide algo a la API del Editor y, si lanza un export, espera a que acabe: devuelve su estado y lo que recibió `unir.py`. */
async function exportar(
  ruta: string,
  cuerpo: object
): Promise<{ status: number; estado?: EstadoRearme & { log?: string }; args?: string[] }> {
  if (!editor) throw new Error('La API del Editor no arrancó')
  rmSync(join(proyecto, 'revision', 'args.json'), { force: true })
  const r = await fetch(`${editor.base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto, ...cuerpo }) })
  if (r.status !== 200) return { status: r.status }
  let estado: EstadoRearme & { log?: string } = { estado: 'corriendo' }
  for (let i = 0; i < 200 && estado.estado === 'corriendo'; i++) {
    await new Promise((listo) => setTimeout(listo, 50))
    const e = await fetch(`${editor.base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)
    estado = await e.json()
  }
  assert.equal(estado.estado, 'listo', estado.log ?? '')
  return { status: 200, estado, args: JSON.parse(readFileSync(join(proyecto, 'revision', 'args.json'), 'utf8')) }
}

test('«Exportar» pide solo el audio con {soloAudio, audioId}, y el estado dice qué archivo deja', {
  skip: !hay
}, async () => {
  const musica = { id: 'mus-1', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 10, en: 0, volumen: 0.35 }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, audios: [musica] }))
  // La mezcla entera.
  const entera = await exportar('/api/recortes/rearmar', { soloAudio: 'wav' })
  assert.equal(entera.status, 200)
  assert.deepEqual(entera.args?.slice(-2), ['--solo-audio', 'wav'])
  assert.match(entera.estado?.salidaAudio ?? '', /[\\/]out[\\/][^\\/]+-medir-editor\.wav$/)
  // Un audio, en M4A: el mismo nombre con su id.
  const uno = await exportar('/api/recortes/rearmar', { soloAudio: 'm4a', audioId: 'mus-1' })
  assert.deepEqual(uno.args?.slice(-4), ['--solo-audio', 'm4a', '--audio-id', 'mus-1'])
  assert.equal(uno.estado?.salidaAudio, entera.estado?.salidaAudio?.replace(/\.wav$/, '-mus-1.m4a'))
  // El MP4, como siempre: sin nada de audio en lo que recibe `unir.py` ni en el estado.
  const mp4 = await exportar('/api/recortes/rearmar', {})
  assert.ok(!mp4.args?.includes('--solo-audio'), String(mp4.args))
  assert.equal(mp4.estado?.salidaAudio, undefined)
  // Lo que no se exporta: MP3 (todavía no), o un audio que no está en la línea.
  assert.equal((await exportar('/api/recortes/rearmar', { soloAudio: 'mp3' })).status, 400)
  assert.equal((await exportar('/api/recortes/rearmar', { soloAudio: 'wav', audioId: 'mus-9' })).status, 400)
})

test('el agente pide lo mismo con la acción `render {soloAudio, audioId}`', { skip: !hay }, async () => {
  const musica = { id: 'mus-1', nombre: 'musica', src: 'audio/musica.wav', inicio: 0, fin: 10, en: 0, volumen: 0.35 }
  writeFileSync(join(proyecto, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, audios: [musica] }))
  const r = await exportar('/api/recortes/acciones', {
    acciones: [{ tipo: 'render', soloAudio: 'wav', audioId: 'mus-1' }]
  })
  assert.equal(r.status, 200)
  assert.deepEqual(r.args?.slice(-4), ['--solo-audio', 'wav', '--audio-id', 'mus-1'])
  assert.match(r.estado?.salidaAudio ?? '', /-mus-1\.wav$/)
})

/* ---------- El final del export y su registro (issue 315) ---------- */

/** Un `unir.py` (o `final.py`) de mentira que acaba como diga `modo.txt`: bien, mal o quedándose hasta que lo paren. */
const SEGUN_MODO = `import sys, time
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1]) if "--en" in sys.argv else Path.cwd()
modo = (en / "modo.txt").read_text(encoding="utf-8")
print("HERMIT_PROGRESO: 10|Analizando clip 1/1", flush=True)
if modo == "espera":
    time.sleep(120)
if modo == "mal":
    print("Se acabó: este es el motivo.", file=sys.stderr, flush=True)
    sys.exit(3)
print("Se acabó: todo bien.", flush=True)
`

type Final = { estado: EstadoRearme; log: string }
type Registro = 'lento' | 'a mano' | 'disco lleno'

/**
 * La API del Editor sobre un proyecto propio, que anota cada estado que avisa y lo que tiene `rearmar.log` en ese mismo
 * momento (el aviso sale justo al guardar el estado, así que no depende de lo que tarde la máquina). Con `registro`, el
 * stream de `rearmar.log` no escribe nada hasta un rato después de que lo cierran («lento»), hasta `soltar()` («a mano»)
 * o falla en cada escritura («disco lleno»). Con `sinPrograma`, el programa del export no existe.
 */
async function conExport(
  opciones: { modo: string; registro?: Registro; sinPrograma?: boolean; render?: boolean },
  prueba: (e: {
    proyecto: string
    avisos: Final[]
    pedir: (ruta: string) => Promise<Response>
    estado: () => Promise<EstadoRearme & { log?: string }>
    acabar: () => Promise<EstadoRearme & { log?: string }>
    cerrando: Promise<void>
    soltar: () => void
  }) => Promise<void>
) {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-registro-'))
  const scripts = join(raiz, 'app', 'skills', 'video-base', 'scripts')
  mkdirSync(scripts, { recursive: true })
  writeFileSync(join(scripts, 'unir.py'), SEGUN_MODO)
  const final = join(scripts, 'final.py')
  writeFileSync(final, SEGUN_MODO)
  const cwd = join(raiz, 'trabajo', CARD)
  const suyo = join(cwd, 'registro')
  // Con `render`, un video terminado con su `src/` más nuevo: el export pasa antes por `final.py`.
  const video = opciones.render ? join(suyo, 'out', 'video.mp4') : join(suyo, 'clips', 'esc-01.mp4')
  mkdirSync(join(video, '..'), { recursive: true })
  copyFileSync(join(proyecto, 'clips', 'esc-01.mp4'), video)
  if (opciones.render) {
    fs.utimesSync(video, 1_000_000, 1_000_000)
    mkdirSync(join(suyo, 'src'))
    writeFileSync(join(suyo, 'src', 'edicion.json'), '{}')
  }
  mkdirSync(join(suyo, 'revision'))
  writeFileSync(join(suyo, 'modo.txt'), opciones.modo)
  const rutaLog = join(suyo, 'revision', 'rearmar.log')

  let soltar = () => {}
  const suelto = new Promise<void>((listo) => {
    soltar = listo
  })
  let cerrado = () => {}
  const cerrando = new Promise<void>((listo) => {
    cerrado = listo
  })
  const { createWriteStream } = fs
  const { spawn } = childProcess
  // Una escritura del stream, retenida hasta `suelto` o fallida: el último argumento es a quien avisa.
  const retener =
    (escribir: (...a: unknown[]) => void) =>
    (...a: unknown[]) => {
      if (opciones.registro !== 'disco lleno') return void suelto.then(() => escribir(...a))
      const fallo = Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
      setImmediate(a.at(-1) as (e: Error) => void, fallo)
    }
  if (opciones.registro)
    Object.assign(fs, {
      createWriteStream: (ruta: string) => {
        if (ruta !== rutaLog) return createWriteStream(ruta)
        const write = retener(fs.write as (...a: unknown[]) => void)
        const writev = retener(fs.writev as (...a: unknown[]) => void)
        const lento = { open: fs.open, close: fs.close, write, writev }
        const s = createWriteStream(ruta, { fs: lento } as unknown as Parameters<typeof createWriteStream>[1])
        const end = s.end.bind(s) as (...a: unknown[]) => typeof s
        s.end = ((...a: unknown[]) => {
          cerrado()
          if (opciones.registro === 'lento') setTimeout(soltar, 100)
          return end(...a)
        }) as typeof s.end
        return s
      }
    })
  if (opciones.sinPrograma)
    Object.assign(childProcess, {
      spawn: (programa: string, args: string[], op: object) =>
        spawn(args.some((a) => /(unir|final)\.py$/.test(a)) ? join(raiz, 'no-existe') : programa, args, op)
    })
  syncBuiltinESMExports()

  const avisos: Final[] = []
  const { api } = recortes(
    join(raiz, 'app'),
    () => [{ id: CARD, title: 'Prueba', produce: 'video', cwd }] as Card[],
    {} as Sessions,
    () => false,
    () => '',
    (msg) => {
      const m = msg as { evento?: string; estado?: EstadoRearme }
      if (m.evento !== 'render' || !m.estado) return
      let log = ''
      try {
        log = readFileSync(rutaLog, 'utf8')
      } catch {}
      avisos.push({ estado: structuredClone(m.estado), log })
    },
    { finalDe: () => (opciones.render ? final : undefined) }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (await api(req, res, new URL(req.url ?? '/', 'http://localhost'))) return
      res.writeHead(404).end()
    } catch (e) {
      if (!res.headersSent) res.writeHead(500).end(String(e))
    }
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  const pedir = (ruta: string) =>
    fetch(`${base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto: suyo, cardId: CARD }) })
  const estado = async () =>
    (await (await fetch(`${base}/api/recortes/estado?proyecto=${encodeURIComponent(suyo)}`)).json()) as EstadoRearme
  const acabar = async () => {
    let e = await estado()
    for (let i = 0; i < 600 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 50))
      e = await estado()
    }
    return e
  }
  try {
    await prueba({ proyecto: suyo, avisos, pedir, estado, acabar, cerrando, soltar: () => soltar() })
  } finally {
    // Si la prueba falló a medias, que no quede un programa esperando.
    soltar()
    await pedir('/api/recortes/cancelar').catch(() => {})
    await acabar().catch(() => {})
    Object.assign(fs, { createWriteStream })
    Object.assign(childProcess, { spawn })
    syncBuiltinESMExports()
    await new Promise<void>((listo) => {
      servidor.close(() => listo())
      servidor.closeAllConnections()
    })
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

/** Los estados finales que se avisaron: tiene que haber uno solo, y nada después. */
function unFinal(avisos: Final[]): Final {
  const finales = avisos.filter((a) => a.estado.estado !== 'corriendo')
  assert.equal(finales.length, 1, JSON.stringify(finales))
  assert.equal(avisos.at(-1), finales[0], 'nada después del estado final')
  return finales[0]
}

const FINALES = [
  { como: 'listo', modo: 'bien', estado: 'listo', dice: /Se acabó: todo bien\./ },
  { como: 'con error', modo: 'mal', estado: 'error', dice: /este es el motivo\./ },
  { como: 'cancelado', modo: 'espera', estado: 'interrumpido', dice: /Analizando clip 1\/1/ },
  { como: 'sin arrancar', modo: 'bien', estado: 'error', dice: /ENOENT/, sinPrograma: true },
  { como: 'con error de `final.py`', modo: 'mal', estado: 'error', dice: /este es el motivo\./, render: true },
  { como: 'sin arrancar `final.py`', modo: 'bien', estado: 'error', dice: /ENOENT/, sinPrograma: true, render: true }
]

for (const { como, modo, estado, dice, ...mas } of FINALES)
  test(`un export que acaba ${como} guarda su estado final con el registro completo`, { skip: !hay }, async () => {
    await conExport({ modo, registro: 'lento', ...mas }, async (e) => {
      assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
      if (modo === 'espera') {
        // Se cancela cuando el servidor ya leyó algo del programa.
        for (let i = 0; i < 600 && !e.avisos.some((a) => a.estado.progreso === 10); i++)
          await new Promise((listo) => setTimeout(listo, 50))
        assert.equal((await e.pedir('/api/recortes/cancelar')).status, 200)
      }
      assert.equal((await e.acabar()).estado, estado)
      const final = unFinal(e.avisos)
      assert.equal(final.estado.estado, estado)
      assert.equal(final.estado.cancelado, modo === 'espera' ? true : undefined)
      assert.match(final.log, dice)
    })
  })

test('mientras el registro se cierra el export sigue «corriendo», y ya no se puede cancelar ni repetir', {
  skip: !hay
}, async () => {
  await conExport({ modo: 'bien', registro: 'a mano' }, async (e) => {
    assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
    await e.cerrando
    assert.equal((await e.estado()).estado, 'corriendo')
    assert.equal((await e.pedir('/api/recortes/cancelar')).status, 409)
    assert.equal((await e.pedir('/api/recortes/rearmar')).status, 409)
    e.soltar()
    assert.equal((await e.acabar()).estado, 'listo')
    assert.match(unFinal(e.avisos).log, /Se acabó: todo bien\./)
  })
})

for (const [porque, registro] of [
  ['no se puede abrir', undefined],
  ['no cabe en el disco', 'disco lleno']
] as const)
  test(`si el registro ${porque}, el export acaba igual y lo dice`, { skip: !hay }, async () => {
    for (const { modo, estado, dice } of FINALES.slice(0, 2))
      await conExport({ modo, registro }, async (e) => {
        if (!registro) mkdirSync(join(e.proyecto, 'revision', 'rearmar.log'))
        assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
        const fin = await e.acabar()
        assert.equal(fin.estado, estado)
        unFinal(e.avisos)
        // Lo último que dijo el programa no se pierde, y se sabe por qué no está en el archivo.
        assert.match(fin.log ?? '', dice)
        assert.match(fin.log ?? '', /No se pudo escribir el registro del export/)
      })
  })

test('si el estado no se puede guardar, el export acaba igual', { skip: !hay }, async () => {
  await conExport({ modo: 'bien' }, async (e) => {
    mkdirSync(join(e.proyecto, 'revision', 'rearmar.json'))
    assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
    assert.equal((await e.acabar()).estado, 'listo')
    assert.equal(unFinal(e.avisos).estado.progreso, 100)
  })
})

test('si falla antes de lanzar el programa, el export no se queda «corriendo»', { skip: !hay }, async () => {
  await conExport({ modo: 'bien', registro: 'lento', render: true }, async (e) => {
    // Con el MP4 al día no hay `final.py`; la copia de la fuente falla: en su lugar hay una carpeta.
    rmSync(join(e.proyecto, 'src'), { recursive: true })
    mkdirSync(join(e.proyecto, 'revision', 'maestro-01.mp4'))
    assert.equal((await e.pedir('/api/recortes/rearmar')).status, 500)
    assert.equal((await e.estado()).estado, 'error')
    assert.match(unFinal(e.avisos).log, /maestro-01/)
  })
})
