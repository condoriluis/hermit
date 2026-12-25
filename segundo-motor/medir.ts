/**
 * `npm run medir-motores`: los mismos tres videos con cada motor, en esta máquina, y una tabla. Es una evaluación
 * (Spec 18): no toca ningún estilo ni proyecto, y sus paquetes solo se instalan aquí dentro si se pide.
 *
 *   --instalar        instala los paquetes de esta carpeta y, si no se da CHROME, baja un Chrome sin ventana
 *   --vueltas 20      renders seguidos de cada video con cada motor (por defecto, 3)
 *   --videos A,B,C    solo esos
 *   --a-la-vez 2      pestañas de Remotion y navegadores de HyperFrames (por defecto, la mitad de los núcleos)
 *   --sin-frio        no mide el primer render con las cachés vacías
 *   --sin-calidad     no hace las referencias sin pérdida
 *
 *   --nombre medidas  el archivo de los números, para tener varias mediciones
 *
 * Los dos motores van intercalados, cambiando quién empieza en cada vuelta. Deja los números en `salida/medidas.json`
 * (se guardan en cada render: si se corta, `--seguir` continúa) y borra cada video al medirlo.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cpus, platform, release, tmpdir, totalmem } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { guardar } from '../server/disco.ts'
import { type Motor, motores } from './motor.ts'
import { vigilar } from './procesos.ts'

const AQUI = dirname(fileURLToPath(import.meta.url))
const SALIDA = join(AQUI, 'salida')
const CLI = join(AQUI, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs')
const { values: op } = parseArgs({
  options: {
    instalar: { type: 'boolean' },
    vueltas: { type: 'string', default: '3' },
    videos: { type: 'string', default: 'A,B,C' },
    'a-la-vez': { type: 'string', default: String(Math.max(1, Math.floor(cpus().length / 2))) },
    'sin-frio': { type: 'boolean' },
    'sin-calidad': { type: 'boolean' },
    seguir: { type: 'boolean' },
    nombre: { type: 'string', default: 'medidas' }
  }
})

const MEDIDAS = join(SALIDA, `${op.nombre}.json`)

type Medida = {
  video: string
  motor: Motor
  tipo: 'frio' | 'caliente'
  segundos: number
  rss: number
  pss?: number
  bytes: number
  imagen: string
  sonido: string
  error?: string
}
type Calidad = { video: string; motor: Motor; ssim: number; psnr: number; vmaf?: number }
type Todo = {
  equipo: string
  aLaVez: number
  medidas: Medida[]
  calidad: Calidad[]
  entreMotores: Record<string, number>
}

if (motores().length < 2) throw new Error('Esto solo existe en Hermit dev.')

/** La casa de los dos motores en esta medición: su configuración y sus cachés no tocan las de nadie, y nada se envía. */
const CASA = join(SALIDA, 'casa')
const entorno: NodeJS.ProcessEnv = {
  ...process.env,
  HYPERFRAMES_CONFIG_DIR: join(CASA, 'hyperframes'),
  DO_NOT_TRACK: '1',
  HYPERFRAMES_NO_TELEMETRY: '1',
  HYPERFRAMES_NO_UPDATE_CHECK: '1',
  HYPERFRAMES_NO_AUTO_INSTALL: '1',
  HYPERFRAMES_SKIP_SKILLS: '1'
}

if (op.instalar) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const r = spawnSync(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: AQUI,
    stdio: 'inherit',
    shell: process.platform === 'win32'
  })
  if (r.status) throw new Error('No se pudieron instalar los paquetes de la evaluación.')
}
if (!existsSync(CLI)) {
  console.error('Faltan los paquetes de la evaluación. Se instalan solo aquí dentro con:')
  console.error('  npm run medir-motores -- --instalar')
  process.exit(1)
}
mkdirSync(CASA, { recursive: true })

/** El mismo Chrome para los dos: el de CHROME o el que tiene (o baja, con --instalar) HyperFrames. */
function chrome(): string {
  if (process.env.CHROME) return process.env.CHROME
  // Un navegador puesto por otra herramienta no vale: con el Chrome normal se mide otra captura.
  const env = { ...entorno }
  for (const v of ['HYPERFRAMES_BROWSER_PATH', 'PRODUCER_HEADLESS_SHELL_PATH', 'PUPPETEER_EXECUTABLE_PATH'])
    delete env[v]
  if (op.instalar) execFileSync(process.execPath, [CLI, 'browser', 'ensure'], { env, stdio: 'inherit' })
  const r = spawnSync(process.execPath, [CLI, 'browser', 'path'], { env, encoding: 'utf8' })
  const ruta = r.stdout?.trim().split(/\r?\n/).at(-1) ?? ''
  if (r.status || !existsSync(ruta))
    throw new Error('No hay un Chrome sin ventana: pon su ruta en CHROME o usa --instalar, que lo baja.')
  return ruta
}
entorno.MOTORES_CHROME = entorno.HYPERFRAMES_BROWSER_PATH = chrome()

const { armar, PUBLICA, proyecto } = await import('./armar.mjs')
const { video } = await import('./datos.mjs')
armar()

const aLaVez = Number(op['a-la-vez'])
const vueltas = Number(op.vueltas)
const ids = op.videos.split(',')
const equipo = `${platform()} ${release()}, ${cpus()[0]?.model.trim()} × ${cpus().length}, ${Math.round(totalmem() / 2 ** 30)} GB`
const todo: Todo =
  op.seguir && existsSync(MEDIDAS)
    ? JSON.parse(readFileSync(MEDIDAS, 'utf8'))
    : { equipo, aLaVez, medidas: [], calidad: [], entreMotores: {} }
const apuntar = () => guardar(MEDIDAS, JSON.stringify(todo, null, 1))

function orden(motor: Motor, id: string, archivo: string, perfecto: boolean): string[] {
  if (motor === 'remotion')
    return [
      join(AQUI, 'remotion', 'render.mjs'),
      id,
      archivo,
      PUBLICA,
      String(aLaVez),
      ...(perfecto ? ['--perfecto'] : [])
    ]
  // «standard» es CRF 18 y x264 «faster», lo mismo que se le pide a Remotion.
  const calidad = perfecto ? ['--crf', '1', '--chroma-subsampling', '444'] : []
  return [
    CLI,
    'render',
    proyecto(id),
    '--output',
    archivo,
    '--quality',
    'standard',
    '--workers',
    String(aLaVez),
    ...calidad
  ]
}

async function correr(motor: Motor, id: string, archivo: string, perfecto = false) {
  const temporal = mkdtempSync(join(tmpdir(), 'motores-'))
  const inicio = performance.now()
  const hijo = spawn(process.execPath, orden(motor, id, archivo, perfecto), {
    cwd: AQUI,
    env: { ...entorno, TMPDIR: temporal, TEMP: temporal, TMP: temporal },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  })
  let dicho = ''
  for (const s of [hijo.stdout, hijo.stderr]) s.on('data', (d) => (dicho = (dicho + d).slice(-400_000)))
  const parar = vigilar(hijo.pid ?? -1)
  const codigo = await new Promise<number | null>((listo) => {
    hijo.on('error', () => listo(-1))
    hijo.on('exit', (c) => listo(c))
  })
  const segundos = (performance.now() - inicio) / 1000
  const memoria = parar()
  rmSync(temporal, { recursive: true, force: true, maxRetries: 5 })
  // HyperFrames termina bien aunque el código de la escena falle: lo dice y dibuja lo que haya. Aquí cuenta como fallo.
  const roto = /PAGEERROR\].*/.exec(dicho)?.[0]
  const error =
    codigo === 0 && existsSync(archivo) && !roto ? undefined : `salió con ${codigo}: ${roto ?? dicho.slice(-600)}`
  return { segundos, memoria, error }
}

/** La huella de una pista ya decodificada: la imagen, cuadro a cuadro, y el sonido, muestra a muestra. */
function huella(archivo: string, pista: 'v' | 'a'): string {
  const r = spawnSync(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-i', archivo, '-map', `0:${pista}`, '-f', 'framemd5', '-'],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 28
    }
  )
  return r.status ? '' : createHash('md5').update(r.stdout).digest('hex').slice(0, 12)
}

async function medir(motor: Motor, id: string, tipo: Medida['tipo']) {
  const archivo = join(SALIDA, `${id}-${motor}.mp4`)
  rmSync(archivo, { force: true })
  const r = await correr(motor, id, archivo)
  const m: Medida = {
    video: id,
    motor,
    tipo,
    segundos: r.segundos,
    rss: r.memoria.rss,
    pss: r.memoria.pss,
    bytes: r.error ? 0 : statSync(archivo).size,
    imagen: r.error ? '' : huella(archivo, 'v'),
    sonido: r.error || !video(id).audios.length ? '' : huella(archivo, 'a'),
    error: r.error
  }
  todo.medidas.push(m)
  apuntar()
  const cuenta = todo.medidas.filter((x) => x.video === id && x.motor === motor && x.tipo === tipo).length
  console.log(
    `${id} ${motor} ${tipo} ${cuenta}: ${m.error ? `✗ ${m.error}` : `${m.segundos.toFixed(1)} s · ${m.imagen}`}`
  )
}

/** Vacía lo que cada motor guarda entre renders y, si el sistema deja, los archivos que tiene en memoria. */
function enfriar() {
  rmSync(join(CASA, 'hyperframes'), { recursive: true, force: true })
  rmSync(join(AQUI, 'node_modules', '.cache'), { recursive: true, force: true })
  if (process.platform !== 'linux') return
  try {
    execFileSync('sync')
    writeFileSync('/proc/sys/vm/drop_caches', '3')
  } catch {}
}

const nota = (salida: string, clave: RegExp) => Number(clave.exec(salida)?.[1] ?? Number.NaN)
const conVmaf = /libvmaf/.test(spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout)
function comparar(a: string, b: string, filtro: string): string {
  const grafo = `[0:v]format=yuv420p[x];[1:v]format=yuv420p[y];[x][y]${filtro}`
  const r = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-i', a, '-i', b, '-lavfi', grafo, '-f', 'null', '-'], {
    encoding: 'utf8',
    maxBuffer: 1 << 28
  })
  return r.stderr
}

/** Cada motor contra su propia referencia casi sin pérdida (captura en PNG, 4:4:4, CRF 1), y las dos referencias entre sí. */
async function calidad(id: string) {
  const refs: string[] = []
  for (const motor of motores()) {
    const ref = join(SALIDA, `${id}-${motor}-ref.mp4`)
    const normal = join(SALIDA, `${id}-${motor}.mp4`)
    const r = await correr(motor, id, ref, true)
    if (r.error || !existsSync(normal)) {
      console.log(`${id} ${motor} calidad: ✗ ${r.error ?? 'falta el video'}`)
      continue
    }
    refs.push(ref)
    const c: Calidad = {
      video: id,
      motor,
      ssim: nota(comparar(normal, ref, 'ssim'), /All:([\d.]+)/),
      psnr: nota(comparar(normal, ref, 'psnr'), /average:([\d.]+)/)
    }
    if (conVmaf) c.vmaf = nota(comparar(normal, ref, 'libvmaf'), /VMAF score: ([\d.]+)/)
    todo.calidad.push(c)
    console.log(`${id} ${motor} calidad: SSIM ${c.ssim} · PSNR ${c.psnr}${c.vmaf ? ` · VMAF ${c.vmaf}` : ''}`)
  }
  if (refs.length === 2) todo.entreMotores[id] = nota(comparar(refs[0], refs[1], 'ssim'), /All:([\d.]+)/)
  for (const r of refs) rmSync(r, { force: true })
  apuntar()
}

const hechas = (id: string, motor: Motor, tipo: Medida['tipo']) =>
  todo.medidas.filter((m) => m.video === id && m.motor === motor && m.tipo === tipo).length
if (!op['sin-frio'])
  for (const id of ids)
    for (const motor of motores())
      if (!hechas(id, motor, 'frio')) {
        enfriar()
        await medir(motor, id, 'frio')
      }

/** Antes de medir en serio: si los dos no dibujan lo mismo, sus tiempos no se comparan. */
for (const id of ids) {
  const [a, b] = motores().map((m) => join(SALIDA, `${id}-${m}.mp4`))
  if (!existsSync(a) || !existsSync(b)) continue
  const parecido = nota(comparar(a, b, 'ssim'), /All:([\d.]+)/)
  console.log(`${id}: los dos videos se parecen ${parecido} (SSIM).`)
  if (!(parecido > 0.97)) throw new Error(`${id}: los dos motores no dibujan lo mismo.`)
}
for (let n = 0; n < vueltas; n++)
  for (const id of ids)
    for (const motor of n % 2 ? motores().reverse() : motores())
      if (hechas(id, motor, 'caliente') <= n) await medir(motor, id, 'caliente')
if (!op['sin-calidad']) for (const id of ids) if (!todo.calidad.some((c) => c.video === id)) await calidad(id)
for (const id of ids) for (const motor of motores()) rmSync(join(SALIDA, `${id}-${motor}.mp4`), { force: true })

const orden2 = (l: number[]) => [...l].sort((a, b) => a - b)
const parte = (l: number[], p: number) => orden2(l)[Math.round((l.length - 1) * p)] ?? Number.NaN
const GB = (b: number) => (b / 2 ** 30).toFixed(2)
const coma = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2')

console.log(`\n${equipo}. A la vez: ${aLaVez}. Mediana (mínimo–máximo).\n`)
const cabeza = [
  'Video',
  'Motor',
  'Frío',
  'Caliente',
  'ms/cuadro',
  'RAM',
  'RAM sin repetir',
  'MB',
  'SSIM',
  'PSNR',
  'VMAF',
  'Fallos',
  'Imágenes distintas',
  'Sonidos distintos'
]
console.log(`| ${cabeza.join(' | ')} |\n|${' --- |'.repeat(cabeza.length)}`)
for (const id of ids)
  for (const motor of motores()) {
    const suyas = todo.medidas.filter((m) => m.video === id && m.motor === motor)
    const bien = suyas.filter((m) => m.tipo === 'caliente' && !m.error)
    const s = bien.map((m) => m.segundos)
    const frio = suyas.filter((m) => m.tipo === 'frio' && !m.error).map((m) => m.segundos)
    const c = todo.calidad.find((x) => x.video === id && x.motor === motor)
    const v = video(id)
    const fila = [
      id,
      motor,
      frio.length ? `${parte(frio, 0.5).toFixed(1)} s` : '—',
      `${parte(s, 0.5).toFixed(1)} s (${parte(s, 0).toFixed(1)}–${parte(s, 1).toFixed(1)})`,
      ((parte(s, 0.5) * 1000) / (v.segundos * v.fps)).toFixed(1),
      `${GB(
        parte(
          bien.map((m) => m.rss),
          0.5
        )
      )} GB`,
      bien[0]?.pss
        ? `${GB(
            parte(
              bien.map((m) => m.pss ?? 0),
              0.5
            )
          )} GB`
        : '—',
      (
        parte(
          bien.map((m) => m.bytes),
          0.5
        ) / 1e6
      ).toFixed(1),
      c?.ssim.toFixed(4) ?? '—',
      c?.psnr.toFixed(1) ?? '—',
      c?.vmaf?.toFixed(1) ?? '—',
      `${suyas.filter((m) => m.error).length} de ${suyas.length}`,
      new Set(suyas.filter((m) => !m.error).map((m) => m.imagen)).size,
      v.audios.length ? new Set(suyas.filter((m) => !m.error).map((m) => m.sonido)).size : '—'
    ]
    console.log(coma(`| ${fila.join(' | ')} |`))
  }
for (const [id, s] of Object.entries(todo.entreMotores))
  console.log(`${id}: las dos referencias se parecen ${coma(s.toFixed(4))} (SSIM).`)

/** Lo que ocupan los dos motores instalados, sin Chrome (los dos lo necesitan) ni lo que guardan entre renders. */
function pesa(carpeta: string): number {
  return readdirSync(carpeta, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.parentPath.includes('.cache'))
    .reduce((s, f) => s + statSync(join(f.parentPath, f.name)).size, 0)
}
console.log(`\nLos paquetes de los dos, instalados: ${Math.round(pesa(join(AQUI, 'node_modules')) / 1e6)} MB.`)
console.log(`Los números, en ${MEDIDAS}`)
