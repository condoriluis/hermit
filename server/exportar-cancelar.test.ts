import assert from 'node:assert/strict'
import childProcess, { type ChildProcess, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, type TestContext, test } from 'node:test'
import { CARD, servirEditor } from '../scripts/editor-de-prueba.ts'
import type { EstadoRearme } from '../shared/recortes.ts'
import { rutaPython } from './medios.ts'
import { cancelar, estadoDe, exportando, exportDelEditor } from './recortes/exportar.ts'

/*
 * «Cancelar» de «Exportar MP4» (Spec 21.E): para todos los programas del export (`unir.py` y sus FFmpeg), deja el MP4 de
 * antes tal cual y la caché válida, y el export siguiente funciona y reutiliza lo que ya estaba hecho. Corre la API del
 * Editor con el `unir.py` de esta copia sobre un proyecto en modo post (un video en `out/`, partido en cuatro bloques:
 * sin Whisper ni capa de subtítulos), con grano para que codificar tarde lo bastante para cancelar a mitad. Es un solo
 * video porque con varios en `out/` el Editor no exporta (issue 165). Sin FFmpeg ni Python, se salta.
 */

const python = rutaPython()
const hay =
  !spawnSync('ffmpeg', ['-version']).error &&
  !spawnSync('ffprobe', ['-version']).error &&
  !spawnSync(python, ['--version']).error
let carpeta = ''
let proyecto = ''
let editor: Awaited<ReturnType<typeof servirEditor>> | undefined

type Estado = EstadoRearme & { log?: string }
/** Los cortes que parten el video en cuatro bloques de 3 s: cada bloque es una pieza y un tramo. */
const CORTES = [3, 6, 9]
const TRAMOS = CORTES.length + 1

const ffmpeg = (...args: string[]) => {
  const r = spawnSync('ffmpeg', ['-nostdin', '-y', '-v', 'error', ...args], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const md5 = (f: string) => createHash('md5').update(readFileSync(f)).digest('hex')
const espera = (ms: number) => new Promise((listo) => setTimeout(listo, ms))
const q = () => `proyecto=${encodeURIComponent(proyecto)}`

before(async () => {
  if (!hay) return
  carpeta = mkdtempSync(join(tmpdir(), 'hermit-cancelar-'))
  const trabajo = join(carpeta, 'trabajo')
  proyecto = join(trabajo, CARD, 'cancelar')
  mkdirSync(join(proyecto, 'out'), { recursive: true })
  // Un video de 12 s con grano.
  ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=12,noise=alls=20:allf=t+u'],
    ...['-f', 'lavfi', '-i', 'sine=f=300:d=12'],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    join(proyecto, 'out', 'a.mp4')
  )
  editor = await servirEditor(trabajo)
})

after(async () => {
  await editor?.cerrar()
  if (carpeta) rmSync(carpeta, { recursive: true, force: true })
})

function base(): string {
  if (!editor) throw new Error('La API del Editor no arrancó')
  return editor.base
}
const estado = async (): Promise<Estado> => (await fetch(`${base()}/api/recortes/estado?${q()}`)).json()
const pedir = (ruta: string) => fetch(`${base()}${ruta}`, { method: 'POST', body: JSON.stringify({ proyecto }) })

/** Espera a que el export acabe (o a `hasta`) y devuelve su estado. */
async function esperar(hasta: (e: Estado) => boolean = (e) => e.estado !== 'corriendo'): Promise<Estado> {
  for (let i = 0; i < 2400; i++) {
    const e = await estado()
    if (hasta(e)) return e
    await espera(100)
  }
  throw new Error('El export no acabó en 4 minutos')
}

/** Los programas que siguen vivos con algo de la carpeta de la prueba en su línea de órdenes. */
function vivos(): string[] {
  const lista =
    process.platform === 'win32'
      ? spawnSync(
          'powershell',
          ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }'],
          { encoding: 'utf8' }
        ).stdout
      : spawnSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).stdout
  return lista.split(/\r?\n/).filter((l) => l.includes(carpeta) && !l.includes(' ps -eo'))
}

/** Cuántos tramos hizo el export (los demás salieron de la caché) y cuántos hay. */
function tramos(log: string): { hechos: number; total: number } {
  const total = /\|\d+ de (\d+) tramos/.exec(log)
  return { hechos: [...log.matchAll(/^Tramo \d+ de \d+/gm)].length, total: Number(total?.[1] ?? 0) }
}

test('sin export en curso, cancelar no hace nada', { skip: !hay }, async () => {
  const r = await pedir('/api/recortes/cancelar')
  assert.equal(r.status, 409)
})

test('cancelar a mitad para todo, deja el MP4 de antes y la caché, y el siguiente export la reutiliza', {
  skip: !hay
}, async () => {
  // El MP4 de antes es el que el export reemplaza: en modo post, el primero de `out/`.
  const mp4 = join(proyecto, 'out', 'a.mp4')
  const antes = md5(mp4)
  const lugar = join(proyecto, 'recortes.json')
  // Otro color en todo. Se cancela cuando el primer tramo ya está en la caché.
  const nombres = () => {
    try {
      const indice = JSON.parse(readFileSync(join(proyecto, 'revision', 'cache', 'indice.json'), 'utf8'))
      return Object.keys(indice).filter((n) => n.endsWith('.mp4'))
    } catch {
      return []
    }
  }
  const viejos = new Set(nombres())
  writeFileSync(
    lugar,
    JSON.stringify({
      version: 2,
      // Un solo video en `out/` es el clip `video-01` (`mp4DeOut` de `server/recortes.ts`).
      clips: { 'video-01': { color: { brillo: 0.15 }, cortes: CORTES.map((t) => ({ t })) } },
      exportar: { resolucion: '720p' }
    })
  )
  assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
  await esperar((e) => e.estado !== 'corriendo' || nombres().some((n) => !viejos.has(n)))
  const r = await pedir('/api/recortes/cancelar')
  assert.equal(r.status, 200, await r.text())
  const cancelado = await esperar()
  assert.equal(cancelado.estado, 'interrumpido', cancelado.log ?? '')
  assert.equal(cancelado.cancelado, true)
  // Ningún programa del export sigue vivo (unir.py, sus FFmpeg).
  let quedan = vivos()
  for (let i = 0; i < 50 && quedan.length; i++) {
    await espera(100)
    quedan = vivos()
  }
  assert.deepEqual(quedan, [], 'programas del export que siguen vivos')
  // El MP4 de antes, igual byte a byte, y nada a medias que se vea en `out/`.
  assert.equal(md5(mp4), antes)
  assert.deepEqual(
    readdirSync(join(proyecto, 'out')).filter((f) => !f.startsWith('_')),
    ['a.mp4']
  )
  // El siguiente export funciona y no rehace lo que ya estaba hecho antes de cancelar.
  assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
  const despues = await esperar()
  assert.equal(despues.estado, 'listo', despues.log ?? '')
  const { hechos, total } = tramos(despues.log ?? '')
  assert.equal(total, TRAMOS)
  assert.ok(hechos < total, `rehízo ${hechos} de ${total} tramos: lo de antes de cancelar no se reutilizó`)
  assert.notEqual(md5(mp4), antes, 'el MP4 nuevo, con el otro color')
  assert.ok(!existsSync(join(proyecto, 'out', '_a.mp4')))
})

test('cancelar mientras el audio se masteriza otra vez, por el pico de su AAC, también para todo', {
  skip: !hay
}, async () => {
  const mp4 = join(proyecto, 'out', 'a.mp4')
  const antes = md5(mp4)
  // Golpes de ruido de 20 ms: su AAC pasa de −1 dBTP y se masteriza más bajo (#352).
  const golpes = '0.9*lt(mod(t+0.125,0.25),0.02)*(2*random(1)-1)'
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${golpes}':d=12:s=48000`, join(proyecto, 'audio', 'golpes.wav'))
  writeFileSync(
    join(proyecto, 'recortes.json'),
    JSON.stringify({
      version: 2,
      clips: { 'video-01': { silencio: true } },
      audios: [{ id: 'g', nombre: 'Golpes', src: 'audio/golpes.wav', inicio: 0, fin: 12, en: 0, volumen: 1 }],
      exportar: { resolucion: '720p' }
    })
  )
  const cache = join(proyecto, 'revision', 'cache')
  // El segundo master corre cuando ya hay un AAC sin guardar y su WAV aún no está.
  const otraVez = () => {
    const ahi = existsSync(cache) ? readdirSync(cache) : []
    return ahi.some((f) => /^_[0-9a-f]+\.m4a$/.test(f)) && ahi.includes('_crudo.wav') && !ahi.includes('_audio.wav')
  }
  assert.equal((await pedir('/api/recortes/rearmar')).status, 200)
  const a = await esperar((e) => e.estado !== 'corriendo' || otraVez())
  assert.equal(a.estado, 'corriendo', a.log ?? '')
  assert.equal((await pedir('/api/recortes/cancelar')).status, 200)
  const cancelado = await esperar()
  assert.equal(cancelado.estado, 'interrumpido', cancelado.log ?? '')
  assert.equal(cancelado.cancelado, true)
  let quedan = vivos()
  for (let i = 0; i < 50 && quedan.length; i++) {
    await espera(100)
    quedan = vivos()
  }
  assert.deepEqual(quedan, [], 'programas del export que siguen vivos')
  assert.equal(md5(mp4), antes)
})

/*
 * Cancelar cuando el programa del export ya acabó (issue 737): el sistema puede haberle dado su número a otro, así que no
 * se manda ninguna parada. Con un `final.py` y un `unir.py` de mentira, y las paradas apuntadas en vez de mandadas: aquí
 * no se cierra nada por su número.
 */
const hayPython = !spawnSync(python, ['--version']).error
const NUEVO = 'el MP4 nuevo'
const LISTO = 'import sys, time, pathlib\n'
/** El `unir.py` de mentira: deja el MP4 nuevo donde se le pide y acaba bien. */
const UNE = `${LISTO}pathlib.Path(sys.argv[sys.argv.index('--salida') + 1]).write_text('${NUEVO}')\n`
/** Espera a que la prueba deje el archivo `seguir` en el proyecto, 60 s como mucho. */
const esperaA = (dir: string) => `
for _ in range(1200):
    if pathlib.Path(${JSON.stringify(join(dir, 'seguir'))}).exists(): break
    time.sleep(0.05)
`

/** Un proyecto con un MP4 terminado, sus programas de mentira y lo que el export lanza y para. */
function deMentira(
  t: TestContext,
  programas: (dir: string) => { unir: string; final?: string },
  /** Las paradas, además de apuntarse, se mandan. */
  deVerdad = false
) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'hermit-cancelar-fin-')))
  const mp4 = join(dir, 'out', 'a.mp4')
  const { unir, final } = programas(dir)
  mkdirSync(join(dir, 'out'))
  writeFileSync(mp4, 'el MP4 de antes')
  writeFileSync(join(dir, 'unir.py'), unir)
  if (final) {
    // `src/` más nuevo que el MP4: el export corre antes `final.py`.
    writeFileSync(join(dir, 'final.py'), final)
    mkdirSync(join(dir, 'src'))
    writeFileSync(join(dir, 'src', 'a.ts'), '')
    utimesSync(mp4, new Date(1e12), new Date(1e12))
  }
  const paradas: string[] = []
  const lanzados: string[] = []
  const lanzar = childProcess.spawn
  /** Lo que se hace con cada programa recién lanzado, antes de que el export lo escuche. */
  let alLanzar = (_nombre: string, _proc: ChildProcess) => {}
  t.mock.method(childProcess, 'spawn', ((programa: string, args: string[], opciones: object) => {
    if (programa === 'taskkill') {
      paradas.push('taskkill')
      return new EventEmitter()
    }
    const proc = lanzar(programa, args, opciones)
    const nombre = args.includes(join(dir, 'unir.py')) ? 'unir.py' : 'final.py'
    lanzados.push(nombre)
    alLanzar(nombre, proc)
    return proc
  }) as typeof lanzar)
  syncBuiltinESMExports()
  const mandar = process.kill.bind(process)
  t.mock.method(process, 'kill', (pid: number, senal: string | number) => {
    // La señal 0 no para a nadie: pregunta si sigue ahí, y contesta el sistema.
    if (senal === 0) return mandar(pid, senal)
    paradas.push(String(senal))
    return deVerdad ? mandar(pid, senal) : true
  })
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  })
  const { lanzarRearme } = exportDelEditor({
    unir: join(dir, 'unir.py'),
    planDelExport: async () => ({
      card: undefined,
      estilo: 'prueba',
      nombre: 'a',
      salida: mp4,
      formato: 'vertical',
      exportar: undefined
    }),
    regenerando: new Set<string>(),
    trabajaEnPieza: () => false,
    finalDelEstilo: () => (final ? join(dir, 'final.py') : undefined)
  })
  return {
    dir,
    mp4,
    paradas,
    lanzados,
    /** Exporta y, cuando `programa` avisa con `evento` y el export ya lo atendió, corre `hacer`. */
    async exportar(programa: string, evento: 'spawn' | 'exit' | 'close', hacer: () => void) {
      const hecho = new Promise<void>((listo, mal) => {
        alLanzar = (nombre, proc) => {
          if (nombre !== programa) return
          proc.once(evento, () =>
            process.nextTick(() => {
              try {
                hacer()
                listo()
              } catch (e) {
                mal(e)
              }
            })
          )
        }
      })
      assert.deepEqual(await lanzarRearme(dir, undefined), { ok: true })
      await hecho
    },
    async fin() {
      for (let i = 0; i < 1200 && exportando.has(dir); i++) await espera(50)
      return estadoDe(dir)
    }
  }
}

test('cancelar entre final.py y unir.py cancela sin parar a nadie', { skip: !hayPython }, async (t) => {
  const p = deMentira(t, () => ({ unir: UNE, final: LISTO }))
  await p.exportar('final.py', 'close', () => assert.equal(cancelar(p.dir), true))
  const e = await p.fin()
  assert.equal(e.estado, 'interrumpido')
  assert.equal(e.cancelado, true)
  assert.deepEqual(p.paradas, [])
  assert.deepEqual(p.lanzados, ['final.py'], 'unir.py no arranca')
  assert.equal(readFileSync(p.mp4, 'utf8'), 'el MP4 de antes')
})

/** El export acabó, con su MP4 nuevo anotado entero. */
function acabado(p: ReturnType<typeof deMentira>, e: EstadoRearme) {
  assert.equal(e.estado, 'listo')
  assert.equal(e.cancelado, undefined)
  assert.equal(readFileSync(p.mp4, 'utf8'), NUEVO)
  const { exportado } = JSON.parse(readFileSync(join(p.dir, 'revision', 'maestro.json'), 'utf8'))
  assert.equal(exportado.sha256, createHash('sha256').update(NUEVO).digest('hex'))
}

for (const evento of ['exit', 'close'] as const)
  test(`cancelar tras acabar bien unir.py («${evento}») no para a nadie y el export acaba`, {
    skip: !hayPython
  }, async (t) => {
    const p = deMentira(t, () => ({ unir: UNE }))
    await p.exportar('unir.py', evento, () => assert.equal(cancelar(p.dir), false))
    acabado(p, await p.fin())
    assert.deepEqual(p.paradas, [])
  })

test('si unir.py acaba bien al cancelarlo, el export acaba, y a los 3 s no se para a nadie', {
  skip: !hayPython
}, async (t) => {
  const p = deMentira(t, (dir) => ({ unir: `${LISTO}${esperaA(dir)}${UNE}` }))
  let alos3s: (() => void) | undefined
  await p.exportar('unir.py', 'spawn', () => {
    const reloj = t.mock.method(globalThis, 'setTimeout', (f: () => void) => {
      alos3s = f
      return { unref() {} }
    })
    assert.equal(cancelar(p.dir), true)
    reloj.mock.restore()
  })
  const parada = process.platform === 'win32' ? 'taskkill' : 'SIGTERM'
  assert.deepEqual(p.paradas, [parada], 'al que corre sí se le para')
  writeFileSync(join(p.dir, 'seguir'), '')
  acabado(p, await p.fin())
  if (process.platform !== 'win32') assert.ok(alos3s)
  alos3s?.()
  assert.deepEqual(p.paradas, [parada])
})

test('de un programa que acabó se para lo que queda de su grupo; en Windows, nada', { skip: !hayPython }, async (t) => {
  const p = deMentira(t, (dir) => ({
    unir: UNE,
    // El hijo se queda con la salida de `final.py`, que acaba sin esperarlo.
    final: `import subprocess, sys\nsubprocess.Popen([sys.executable, '-c', ${JSON.stringify(LISTO + esperaA(dir))}])\n`
  }))
  await p.exportar('final.py', 'exit', () => assert.equal(cancelar(p.dir), true))
  assert.deepEqual(p.paradas, process.platform === 'win32' ? [] : ['SIGTERM'])
  writeFileSync(join(p.dir, 'seguir'), '')
  assert.equal((await p.fin()).estado, 'interrumpido')
  assert.deepEqual(p.lanzados, ['final.py'])
})

test('un programa del export que no atiende la parada se corta aunque unir.py ya haya acabado (#822)', {
  skip: !hayPython || process.platform === 'win32'
}, async (t) => {
  // El hijo escribe para `unir.py`, no para el servidor, como sus FFmpeg: al acabar él, el export ya se cierra.
  const terco = (dir: string) =>
    `${LISTO}import os, signal\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\n` +
    `pathlib.Path(${JSON.stringify(join(dir, 'terco'))}).write_text(str(os.getpid()))\ntime.sleep(60)\n`
  const p = deMentira(
    t,
    (dir) => ({
      unir: `import subprocess, sys, time\nsubprocess.Popen([sys.executable, '-c', ${JSON.stringify(terco(dir))}], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)\ntime.sleep(60)\n`
    }),
    true
  )
  await p.exportar('unir.py', 'spawn', () => {})
  const nota = join(p.dir, 'terco')
  for (let i = 0; i < 400 && !(existsSync(nota) && readFileSync(nota, 'utf8')); i++) await espera(50)
  const pid = Number(readFileSync(nota, 'utf8'))
  const vive = () => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }
  t.after(() => void (vive() && process.kill(pid, 'SIGKILL')))
  assert.equal(cancelar(p.dir), true)
  assert.equal((await p.fin()).estado, 'interrumpido')
  assert.equal(vive(), true, 'el hijo no atendió la primera parada')
  for (let i = 0; i < 100 && vive(); i++) await espera(100)
  assert.equal(vive(), false, 'el hijo sigue vivo')
})
