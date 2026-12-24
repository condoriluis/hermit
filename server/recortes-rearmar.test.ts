import assert from 'node:assert/strict'
import childProcess, { spawnSync } from 'node:child_process'
import fs, {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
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
 * `revision/args.json` lo que recibió, para ver lo que pide el servidor, y al editar un MP4 terminado escribe en
 * `--salida` su fuente con un byte de más. Sin FFmpeg (hace el clip) o sin Python (corre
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
if "--salida" in sys.argv:
    fuentes = json.load(open(sys.argv[sys.argv.index("--fuentes") + 1], encoding="utf-8"))
    with open(fuentes[0]["ruta"], "rb") as f, open(sys.argv[sys.argv.index("--salida") + 1], "wb") as sale:
        sale.write(f.read() + b"x")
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

/** «Exportar MP4» de `proyecto`, hasta que acaba bien. */
async function exportarMp4(proyecto: string): Promise<EstadoRearme & { log?: string }> {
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
  return estado
}

test('rearmar.json guarda los pasos de unir.py en orden, con su detalle', { skip: !hay }, async () => {
  const estado = await exportarMp4(proyecto)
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
const SEGUN_MODO = `import json, os, sys, time
from pathlib import Path
en = Path(sys.argv[sys.argv.index("--en") + 1]) if "--en" in sys.argv else Path.cwd()
modo = (en / "modo.txt").read_text(encoding="utf-8")
# Una máscara a medio dibujar, que este no borra nunca, como uno al que matan.
if "HERMIT_EFECTOS" in os.environ:
    mascaras = Path(os.environ["HERMIT_EFECTOS"])
    mascaras.mkdir()
    (mascaras / "_a.mkv").write_text("a", encoding="utf-8")
    print("MASCARAS=" + str(mascaras), flush=True)
print("HERMIT_PROGRESO: 10|Analizando clip 1/1", flush=True)
if modo.startswith("distinta"):
    print("HERMIT_GUION: " + json.dumps({"clip": "esc-01", "guion": "Mañana iré.", "oido": "Ayer fui."}), flush=True)
if modo.startswith("motivo"):
    print("HERMIT_MOTIVO: " + json.dumps("No suena nada: añade música."), flush=True)
if modo.endswith("espera"):
    time.sleep(120)
if modo.endswith("mal"):
    print("Se acabó: este es el motivo.", file=sys.stderr, flush=True)
    sys.exit(3)
print("HERMIT_RENDER=" + os.environ.get("HERMIT_RENDER", ""), flush=True)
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
    pedir: (ruta: string, mas?: object) => Promise<Response>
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
  const pedir = (ruta: string, mas: object = {}) =>
    fetch(`${base}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto: suyo, cardId: CARD, ...mas }) })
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
      // Las máscaras de los efectos: en una carpeta temporal, fuera del proyecto, y borradas acabe como acabe.
      const mascaras = /^MASCARAS=(.+)$/m.exec(final.log)?.[1].trim()
      assert.equal(!mascaras, !!mas.sinPrograma || (modo === 'mal' && !!mas.render), final.log)
      if (!mascaras) return
      assert.equal(join(mascaras, '..'), tmpdir())
      assert.equal(existsSync(mascaras), false, 'se borraron')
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

/* ---------- Las escenas que no dicen lo de su guion (Spec 15.F) ---------- */

const DISTINTA = [{ clip: 'esc-01', guion: 'Mañana iré.', oido: 'Ayer fui.' }]

test('las escenas que no dicen su guion van en el estado guardado, hasta un export que salga sin ellas', {
  skip: !hay
}, async () => {
  await conExport({ modo: 'distinta' }, async (e) => {
    const exportar = async (modo: string) => {
      writeFileSync(join(e.proyecto, 'modo.txt'), modo)
      assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
      if (modo.endsWith('espera')) assert.equal((await e.pedir('/api/recortes/cancelar')).status, 200)
      const fin = await e.acabar()
      const enDisco = JSON.parse(readFileSync(join(e.proyecto, 'revision', 'rearmar.json'), 'utf8')) as EstadoRearme
      assert.deepEqual(enDisco.escenas, fin.escenas)
      return fin
    }
    const primero = await exportar('distinta')
    assert.equal(primero.estado, 'listo')
    assert.deepEqual(primero.escenas, DISTINTA)
    // `unir.py` sabe que el export es del Editor: por eso no se detiene.
    assert.match(primero.log ?? '', /^HERMIT_RENDER=editor/m)
    // El que falla o se cancela deja el MP4 de antes, con esa escena.
    const fallo = await exportar('mal')
    assert.equal(fallo.estado, 'error')
    assert.deepEqual(fallo.escenas, DISTINTA)
    const cancelado = await exportar('espera')
    assert.equal(cancelado.estado, 'interrumpido')
    assert.deepEqual(cancelado.escenas, DISTINTA)
    const limpio = await exportar('bien')
    assert.equal(limpio.estado, 'listo')
    assert.equal(limpio.escenas, undefined)
    // Y lo que dijo uno que no acabó no es de ningún video.
    assert.equal((await exportar('distinta mal')).escenas, undefined)
  })
})

test('la acción `render` del agente avisa igual', { skip: !hay }, async () => {
  await conExport({ modo: 'distinta' }, async (e) => {
    assert.equal((await e.pedir('/api/recortes/acciones', { acciones: [{ tipo: 'render' }] })).status, 200)
    const fin = await e.acabar()
    assert.equal(fin.estado, 'listo')
    assert.deepEqual(fin.escenas, DISTINTA)
  })
})

test('el motivo de un export que falla va en el estado, hasta que empieza otro', { skip: !hay }, async () => {
  await conExport({ modo: 'motivo mal' }, async (e) => {
    const exportar = async (modo: string) => {
      writeFileSync(join(e.proyecto, 'modo.txt'), modo)
      assert.equal((await e.pedir('/api/recortes/rearmar')).status, 200)
      assert.equal((await e.estado()).motivo, undefined, 'al empezar no queda el de antes')
      if (modo.endsWith('espera')) assert.equal((await e.pedir('/api/recortes/cancelar')).status, 200)
      return e.acabar()
    }
    const fallo = await exportar('motivo mal')
    assert.equal(fallo.estado, 'error')
    assert.equal(fallo.motivo, 'No suena nada: añade música.')
    // Uno que falla sin decirlo, uno cancelado y uno que sale bien no llevan ninguno.
    assert.equal((await exportar('mal')).motivo, undefined)
    assert.equal((await exportar('motivo mal')).motivo, fallo.motivo)
    assert.equal((await exportar('motivo espera')).motivo, undefined)
    assert.equal((await exportar('motivo bien')).motivo, undefined)
  })
})

test('con el `unir.py` de verdad, exportar una escena que no dice su guion deja el MP4 y el aviso', {
  skip: !hay
}, async () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-guion-'))
  const scripts = join(raiz, 'app', 'skills', 'video-base', 'scripts')
  fs.cpSync(join(import.meta.dirname, '..', 'skills', 'video-base', 'scripts'), scripts, {
    recursive: true,
    filter: (f) => !f.includes('__pycache__')
  })
  // Las tablas de las fuentes, con las que mide el ASS: sin los TTF ni la capa de Remotion.
  for (const f of ['anchos.json', 'ajustes.json']) {
    const de = join('skills', 'video-base', 'assets', 'fonts', f)
    fs.cpSync(join(import.meta.dirname, '..', de), join(raiz, 'app', de))
  }
  // Whisper, de mentira: oye lo mismo en todos los clips y no carga ningún modelo.
  fs.appendFileSync(
    join(scripts, 'hermit.py'),
    '\n\ntranscribir = lambda clip: {"segmentos": [{"start": 0.2, "end": 1.92, "text": "ayer fui al río"}]}\npython_hermit = lambda: Path(sys.executable)\n'
  )
  const suyo = await hacerProyecto(join(raiz, 'trabajo'), 1)
  mkdirSync(join(suyo, 'dialogos'))
  writeFileSync(join(suyo, 'dialogos', 'esc-01.txt'), 'Mañana iré.')
  writeFileSync(join(suyo, 'recortes.json'), JSON.stringify({ version: 2, clips: {}, subtitulos: [] }))
  const app = await servirEditor(join(raiz, 'trabajo'), join(raiz, 'app'))
  const q = `proyecto=${encodeURIComponent(suyo)}`
  try {
    const cuerpo = JSON.stringify({ proyecto: suyo, exportar: { resolucion: '720p' } })
    const r = await fetch(`${app.base}/api/recortes/rearmar`, { method: 'POST', body: cuerpo })
    assert.equal(r.status, 200, await r.text())
    let e: EstadoRearme & { log?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 1200 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 100))
      e = await (await fetch(`${app.base}/api/recortes/estado?${q}`)).json()
    }
    assert.equal(e.estado, 'listo', e.log ?? '')
    assert.deepEqual(e.escenas, [{ clip: 'esc-01', guion: 'Mañana iré.', oido: 'ayer fui al río' }])
    const { clips } = await (await fetch(`${app.base}/api/recortes?${q}`)).json()
    // El corte automático que enseña el Editor es el del MP4: el cuadro 68.
    assert.equal(clips[0].finAuto, 68 / 30)
    const mp4 = fs.readdirSync(join(suyo, 'out')).filter((f) => f.endsWith('.mp4'))
    assert.equal(mp4.length, 1)
    const cuadros = spawnSync(
      'ffprobe',
      [
        ...['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=nb_read_frames'],
        ...['-of', 'csv=p=0', join(suyo, 'out', mp4[0])]
      ],
      { encoding: 'utf8' }
    ).stdout
    assert.equal(Number.parseInt(cuadros, 10), 68)
  } finally {
    await app.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

test('un proyecto armado a mano es el mismo tras exportar, y el segundo MP4 dura lo que el primero (#344)', {
  skip: !hay
}, async () => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-a-mano-'))
  const suyo = join(raiz, 'trabajo', CARD, 'a-mano')
  mkdirSync(join(suyo, 'imagenes'), { recursive: true })
  mkdirSync(join(suyo, 'audio'))
  const ffmpeg = (...args: string[]) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]).status, 0)
  ffmpeg('-f', 'lavfi', '-i', 'color=c=blue:s=90x160', '-frames:v', '1', join(suyo, 'imagenes', 'foto.png'))
  ffmpeg('-f', 'lavfi', '-i', 'sine=duration=2', join(suyo, 'audio', 'musica.wav'))
  writeFileSync(
    join(suyo, 'recortes.json'),
    JSON.stringify({
      version: 2,
      fuentes: [{ id: 'imagen-1', ruta: 'imagenes/foto.png', tipo: 'imagen' }],
      clips: { 'imagen-1': { hasta: 2 } },
      audios: [{ id: 'mus-1', nombre: 'Música', src: 'audio/musica.wav', inicio: 0, fin: 2, en: 0 }],
      subtitulos: [],
      exportar: { resolucion: '720p' }
    })
  )
  const app = await servirEditor(join(raiz, 'trabajo'))
  const q = `proyecto=${encodeURIComponent(suyo)}`
  const leer = async (ruta: string) => (await fetch(`${app.base}${ruta}?${q}`)).json()
  /** Lo que ven el Editor y el agente. */
  const linea = async () => {
    const [d, t] = [await leer('/api/recortes'), await leer('/api/recortes/timeline')]
    return { modo: d.modo, clips: d.clips, portada: d.portada, orden: t.orden, bloques: t.bloques, total: t.total }
  }
  const exportar = async (pedido: object = {}, alEmpezar?: () => Promise<unknown>) => {
    const cuerpo = JSON.stringify({ proyecto: suyo, ...pedido })
    const r = await fetch(`${app.base}/api/recortes/rearmar`, { method: 'POST', body: cuerpo })
    assert.equal(r.status, 200, await r.text())
    await alEmpezar?.()
    let e: EstadoRearme & { log?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 1200 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 50))
      e = await leer('/api/recortes/estado')
    }
    return e
  }
  const mp4 = join(suyo, 'out', `${CARD}-a-mano.mp4`)
  const dura = () => {
    const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4]
    return Number(spawnSync('ffprobe', args, { encoding: 'utf8' }).stdout)
  }
  try {
    const antes = await linea()
    assert.equal(antes.modo, 'clips')
    assert.equal(antes.total, 2)
    // Solo el audio: no deja ningún MP4 y no cambia nada.
    const solo = await exportar({ soloAudio: 'wav' })
    assert.equal(solo.estado, 'listo', solo.log ?? '')
    assert.deepEqual(await linea(), antes)

    const uno = await exportar()
    assert.equal(uno.estado, 'listo', uno.log ?? '')
    assert.deepEqual(await linea(), antes)
    const primero = dura()
    assert.ok(Math.abs(primero - 2) < 0.1, String(primero))

    // Uno cancelado deja el MP4 de antes, que tampoco entra.
    const cancelado = await exportar({ exportar: { resolucion: '1080p' } }, () =>
      fetch(`${app.base}/api/recortes/cancelar`, { method: 'POST', body: JSON.stringify({ proyecto: suyo }) })
    )
    assert.equal(cancelado.estado, 'interrumpido', cancelado.log ?? '')
    assert.deepEqual(await linea(), antes)

    const dos = await exportar({ exportar: { resolucion: '720p', fps: 24 } })
    assert.equal(dos.estado, 'listo', dos.log ?? '')
    assert.deepEqual(await linea(), antes)
    assert.ok(Math.abs(dura() - primero) < 0.1, `${dura()} s tras ${primero} s`)
    assert.ok(!fs.existsSync(join(suyo, 'revision', 'maestro.json')), 'nunca pasa por el export de `post`')
  } finally {
    await app.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
})

/** Una carpeta con dos MP4 terminados, cada uno su proyecto del Editor, y lo que hace falta para editarlos y exportarlos
 *  con el `unir.py` de verdad. Con `alEmpezar`, el export se cancela ahí. */
async function dosTerminados() {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-por-clip-'))
  const suyo = join(raiz, 'trabajo', CARD, 'momentos')
  const redes = join(suyo, 'out', 'redes')
  mkdirSync(redes, { recursive: true })
  mkdirSync(join(suyo, 'portada'))
  const ffmpeg = (...args: string[]) => assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]).status, 0)
  const UNO = '1-el-remate'
  const DOS = '2-la-cifra'
  const mp4 = (video: string) => join(redes, `${video}.mp4`)
  for (const [video, color, seg] of [
    [UNO, 'red', 3],
    [DOS, 'blue', 4]
  ] as const)
    ffmpeg(
      ...['-f', 'lavfi', '-i', `color=c=${color}:s=108x192:r=30:d=${seg}`, '-f', 'lavfi', '-i', `sine=duration=${seg}`],
      ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', mp4(video)]
    )
  ffmpeg('-f', 'lavfi', '-i', 'color=c=green:s=108x192', '-frames:v', '1', join(suyo, 'portada', `${UNO}.png`))
  const app = await servirEditor(join(raiz, 'trabajo'))
  const leer = async (ruta: string, video: string) =>
    (await fetch(`${app.base}${ruta}?${new URLSearchParams({ proyecto: suyo, video })}`)).json()
  const pedir = async (ruta: string, video: string, datos: object) => {
    const r = await fetch(`${app.base}${ruta}`, {
      method: 'POST',
      body: JSON.stringify({ proyecto: suyo, video, ...datos })
    })
    assert.equal(r.status, 200, await r.text())
  }
  const recortar = (video: string, hasta: number | null) =>
    pedir('/api/recortes', video, { recortes: { version: 2, clips: hasta ? { [video]: { hasta } } : {} } })
  const exportar = async (video: string, alEmpezar?: () => Promise<unknown>) => {
    await pedir('/api/recortes/rearmar', video, { exportar: { resolucion: '720p' } })
    await alEmpezar?.()
    let e: EstadoRearme & { log?: string } = { estado: 'corriendo' }
    for (let i = 0; i < 1200 && e.estado === 'corriendo'; i++) {
      await new Promise((listo) => setTimeout(listo, 50))
      e = await leer('/api/recortes/estado', video)
    }
    assert.equal(e.estado, alEmpezar ? 'interrumpido' : 'listo', e.log ?? '')
    return e
  }
  const dura = (video: string) => {
    const args = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4(video)]
    return Number(spawnSync('ffprobe', args, { encoding: 'utf8' }).stdout)
  }
  const mide = (video: string, seg: number) =>
    assert.ok(Math.abs(dura(video) - seg) < 0.15, `${video}: ${dura(video)} s, no ${seg}`)
  const abierto = async (video: string) => {
    const d = await leer('/api/recortes', video)
    return d.clips.map((c: { nombre: string; duracion: number; hasta: number | null }) => [
      c.nombre,
      Math.round(c.duracion),
      c.hasta
    ])
  }
  const cerrar = async () => {
    await app.cerrar()
    rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return { raiz, UNO, DOS, mp4, leer, pedir, recortar, exportar, mide, abierto, cerrar }
}

test('con dos MP4 terminados, cada uno se edita y se exporta solo, y el otro no cambia ni un byte (#351)', {
  skip: !hay
}, async () => {
  const { UNO, DOS, mp4, recortar, exportar, mide, abierto, cerrar } = await dosTerminados()
  try {
    const original = readFileSync(mp4(DOS))
    await recortar(UNO, 1)
    await exportar(UNO)
    mide(UNO, 1)
    assert.ok(readFileSync(mp4(DOS)).equals(original), 'el segundo no se toca')

    const primero = readFileSync(mp4(UNO))
    await recortar(DOS, 2)
    await exportar(DOS)
    mide(DOS, 2)
    assert.ok(readFileSync(mp4(UNO)).equals(primero), 'el primero no se toca')

    // Al volver, cada uno con su edición y sobre su copia sin editar.
    assert.deepEqual(await abierto(UNO), [[UNO, 3, 1]])
    assert.deepEqual(await abierto(DOS), [[DOS, 4, 2]])

    // Volver al original también es de cada uno.
    const segundo = readFileSync(mp4(DOS))
    await recortar(UNO, null)
    await exportar(UNO)
    mide(UNO, 3)
    assert.ok(readFileSync(mp4(DOS)).equals(segundo), 'el segundo sigue con lo suyo')
  } finally {
    await cerrar()
  }
})

test('un efecto en uno de dos MP4 terminados es solo suyo, y sus máscaras se borran también al cancelar (#363)', {
  skip: !hay
}, async () => {
  const { raiz, UNO, DOS, mp4, leer, pedir, exportar, mide, cerrar } = await dosTerminados()
  // La carpeta temporal de esta prueba: la de verdad la usan otras a la vez.
  const temporal = join(raiz, 'temporal')
  mkdirSync(temporal)
  const antes = ['TMPDIR', 'TEMP', 'TMP'].map((k) => [k, process.env[k]] as const)
  for (const [k] of antes) process.env[k] = temporal
  const mascaras = () => fs.readdirSync(temporal).filter((f) => f.startsWith('hermit-efectos-'))
  const conEfecto = (hasta: number) =>
    pedir('/api/recortes', UNO, {
      recortes: { version: 2, clips: {}, efectos: [{ id: 'ef-1', tipo: 'estelas', desde: 0, hasta }] }
    })
  try {
    const [uno, dos] = [readFileSync(mp4(UNO)), readFileSync(mp4(DOS))]
    await conEfecto(1)
    const e = await exportar(UNO)
    assert.ok(
      e.etapas?.some((x) => x.nombre === 'Efectos'),
      'se dibujaron'
    )
    assert.deepEqual(mascaras(), [])
    mide(UNO, 3)
    const exportado = readFileSync(mp4(UNO))
    assert.ok(!exportado.equals(uno))
    assert.equal((await leer('/api/recortes', UNO)).efectos.length, 1)
    assert.equal((await leer('/api/recortes', DOS)).efectos, undefined)

    // Cancelado mientras se dibujan.
    await conEfecto(3)
    await exportar(UNO, async () => {
      for (let i = 0; i < 2400 && !mascaras().length; i++) await new Promise((listo) => setTimeout(listo, 25))
      assert.equal(mascaras().length, 1)
      await pedir('/api/recortes/cancelar', UNO, {})
    })
    assert.deepEqual(mascaras(), [])
    assert.ok(readFileSync(mp4(UNO)).equals(exportado), 'el MP4 de antes sigue')
    assert.ok(readFileSync(mp4(DOS)).equals(dos), 'el otro no cambia ni un byte')
  } finally {
    for (const [k, v] of antes)
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    await cerrar()
  }
})

test('exportar otra vez un MP4 terminado no toca su copia sin editar; un video nuevo sí la cambia', {
  skip: !hay
}, async () => {
  const suyo = join(carpeta, 'trabajo', CARD, 'terminado')
  const mp4 = join(suyo, 'out', 'final.mp4')
  const maestro = join(suyo, 'revision', 'maestro-01.mp4')
  mkdirSync(join(suyo, 'out'), { recursive: true })
  copyFileSync(join(proyecto, 'clips', 'esc-01.mp4'), mp4)
  // De antes de su export: las fechas de los dos no se confunden.
  const antes = new Date(Date.now() - 10_000)
  utimesSync(mp4, antes, antes)
  const original = readFileSync(mp4)
  const exportado = Buffer.concat([original, Buffer.from('x')])
  for (const vez of [1, 2, 3]) {
    await exportarMp4(suyo)
    assert.ok(readFileSync(maestro).equals(original), `export ${vez}: la copia es el original`)
    assert.ok(readFileSync(mp4).equals(exportado), `export ${vez}: el MP4 sale del original`)
  }
  // El estilo vuelve a hacer su video: esa es ahora la copia.
  const nuevo = Buffer.concat([original, Buffer.from('nuevo')])
  writeFileSync(mp4, nuevo)
  const despues = new Date(Date.now() + 10_000)
  utimesSync(mp4, despues, despues)
  await exportarMp4(suyo)
  assert.ok(readFileSync(maestro).equals(nuevo))
})
