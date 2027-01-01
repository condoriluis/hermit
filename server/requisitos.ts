import { execFile, execFileSync, spawn } from 'node:child_process'
import { type Dicho, errorDe, mensaje } from '../shared/errores.ts'
import {
  chmodSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { copyFile, cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { MotorVoz as Motor, Requisito } from '../shared/types.ts'
import { llaveEnUso } from './acceso.ts'
import { rutas } from './almacenamiento.ts'
import { CFT_VERSION, chromiumDelSistema, cft, nombreDe, navegadorBajado } from './chromium.ts'
import { alCerrar, correr } from './comando.ts'
import { dicho, enIdioma, textos } from './textos/index.ts'
import { error } from './textos/opciones/error.ts'
import type { es } from './textos/opciones/es.ts'

/**
 * Lo que las skills necesitan fuera de Hermit: FFmpeg, Python y sus paquetes, el Python de Hermit y, opcional, la cuenta de
 * ChatGPT. Quien abre la app por primera vez ve encima del compositor lo que le falta al estilo elegido (de los paquetes,
 * solo los que importa su skill), y «Descargar todo» lo instala uno tras otro, sin permisos de administrador (todo va a
 * su usuario). ChatGPT no se instala: se conecta en Opciones.
 *
 * FFmpeg y el Python de las skills se bajan ya armados a `BAJADAS` (que scripts/start.mjs pone primero en el PATH). El
 * Python, en Mac y Linux, es siempre ese: el del sistema
 * falta (Mac) o no deja instalar paquetes con pip (Ubuntu). En Windows sirve el que ya tengas mientras haya paquetes
 * compilados para él; si no, `paquetes` pasa al de Hermit.
 */

/**
 * Los paquetes de Python que importan los scripts de las skills: módulo → paquete de pip, su nombre, para qué es (su
 * clave en `usos`) y las skills que lo importan. La card de cada estilo pide solo los de su skill; Opciones, todos.
 * `requisitos-paquetes.test.ts` lee los imports de cada skill y falla si aquí falta o sobra alguno. Lo que un estilo puede no
 * tener (lo atrapa y sigue) no se apunta. Uno sin skills es solo de los proyectos de antes (la voz y las capturas del reel):
 * ninguna card lo pide y Opciones lo instala, que es donde los scripts dicen que está.
 */
type Paquete = { pip: string; nombre: string; usos: (keyof typeof es.usos)[]; skills: string[]; fueraDeWindows?: true }
export const PAQUETES: Record<string, Paquete> = {
  PIL: {
    pip: 'pillow',
    nombre: 'Pillow',
    usos: ['imagenes'],
    skills: [
      'video-el-diff',
      'video-explicativo',
      'reel-collage',
      'video-documental',
      'presentaciones',
      'imagenes',
      'publicidad',
      'video-top',
      'historia-real'
    ]
  },
  pptx: { pip: 'python-pptx', nombre: 'python-pptx', usos: ['powerpoint'], skills: ['presentaciones'] },
  fpdf: { pip: 'fpdf2', nombre: 'fpdf2', usos: ['pdf'], skills: ['presentaciones'] },
  numpy: {
    pip: 'numpy',
    nombre: 'NumPy',
    usos: ['imagenes', 'sonido'],
    skills: [
      'video-el-diff',
      'video-explicativo',
      'reel-collage',
      'video-documental',
      'novela-clips',
      'frutinovela',
      'devnovela',
      'video-stickman',
      'video-propio',
      'video-top',
      'video-reddit',
      'video-crimen',
      'video-politica',
      'historia-real',
      'datos-animados',
      'mapas-animados',
      'por-dentro',
      'publicidad'
    ]
  },
  cv2: {
    pip: 'opencv-python-headless',
    nombre: 'OpenCV',
    usos: ['color'],
    skills: ['video-documental']
  },
  soundfile: { pip: 'soundfile', nombre: 'soundfile', usos: ['sonido'], skills: ['video-documental'] },
  scipy: {
    pip: 'scipy',
    nombre: 'SciPy',
    usos: ['sonido'],
    skills: ['video-el-diff', 'video-explicativo', 'video-propio']
  },
  playwright: { pip: 'playwright', nombre: 'Playwright', usos: ['capturas'], skills: [] },
  // El Diff recorta con `recorte.py` de video-base.
  rembg: {
    pip: 'rembg[cpu]',
    nombre: 'rembg',
    usos: ['recortes'],
    skills: ['video-el-diff', 'video-explicativo', 'reel-collage']
  },
  edge_tts: { pip: 'edge-tts', nombre: 'edge-tts', usos: ['voz'], skills: [] },
  // El OCR de `ubicar.py` en Mac y Linux (en Windows usa el del sistema). Corre con el onnxruntime que trae rembg[cpu].
  rapidocr: {
    pip: 'rapidocr',
    nombre: 'RapidOCR',
    usos: ['leerTexto'],
    skills: ['video-el-diff'],
    fueraDeWindows: true
  }
}

/** Una frase que se queda un rato en memoria: con su clave, para volver a decirla en el idioma de cada consulta. */
type Frase = Dicho & { texto: string }
/** Lo que no tiene clave (una versión, lo que dijo pip) sale tal cual. */
const decir = (f: Frase | undefined) => (f && enIdioma(f.texto, f)) || undefined
/** Lo que va al lado de su texto: `<campo>Dicho`, como manda `docs/agents/idiomas.md`. */
const suClave = (f: Frase | undefined): Dicho | undefined => (f?.clave ? { clave: f.clave, datos: f.datos } : undefined)

interface Pieza {
  id: string
  /** Sus textos en el idioma de ahora: nunca copiados, siempre leídos al contestar. */
  textos(): { nombre: string; para: string; aMano?: string }
  /** Sin ella todo funciona, peor: no avisa como lo que falta. */
  opcional?: boolean
  /** `null` si falta; si no, lo que se encontró (la versión). */
  mirar(app: string): Promise<string | Frase | null>
  /** Se vuelve a mirar en cada consulta aunque la lista esté guardada: su `mirar` es barato (un `existsSync`). */
  siempre?: true
  /** Lo que falta, cuando no basta con decir que falta. */
  falta?(app: string): Promise<Frase | undefined>
  /** El comando que la instala. Sin él, se consigue a mano (`aMano`). */
  instalar?(app: string): Promise<string>
}

const version = (comando: string, patron: RegExp) => (app: string) =>
  correr(comando, app).then(
    (s) => patron.exec(s)?.[1] ?? '',
    () => null
  )

/** La versión de FFmpeg más vieja que sirve (decisión 10 de la Spec 22): lo que piden las transiciones del export. */
export const FFMPEG_MINIMO = 6
const versionFfmpeg = version('ffmpeg -version', /ffmpeg version n?(\d+(?:\.\d+)+)/)

/** Si la versión que dijo `ffmpeg -version` sirve. Una sin número (una compilación de git, `N-…`) se da por buena. */
export function ffmpegAlcanza(version: string): boolean {
  const mayor = /^(\d+)\./.exec(version)
  return !mayor || Number(mayor[1]) >= FFMPEG_MINIMO
}

/** Lo que se dice de un FFmpeg que no sirve; nada si no hay ninguno o si sirve. */
export const faltaFfmpeg = (version: string | null): Frase | undefined =>
  version && !ffmpegAlcanza(version) ? dicho('opciones', 'ffmpegViejo', version, FFMPEG_MINIMO) : undefined

/** Los de `modulos` que faltan, sin importarlos (rembg tarda segundos en cargar). `null` si no hay Python. */
async function modulosQueFaltan(app: string, modulos: string[]): Promise<string[] | null> {
  // Con comillas simples: las dobles las lee cmd.
  const codigo = `import importlib.util as u;print(','.join(m for m in [${modulos.map((m) => `'${m}'`)}] if not u.find_spec(m)))`
  return correr(`python -c "${codigo}"`, app).then(
    (s) => s.split(',').filter(Boolean),
    () => null
  )
}

const WINDOWS = process.platform === 'win32'
/** El ejecutable dentro de un Python de python-build-standalone. */
const EXE_PY = WINDOWS ? 'python.exe' : join('bin', 'python3')
export const BANDERAS = ['-E', '-s', '-B', '-X', 'utf8']
/**
 * Donde lo buscan todos (aquí, `hermit.py` de video-base y `comun.py` de El Diff): `<id>\python\python.exe`, o
 * `<id>/python/bin/python3` en Mac y Linux. %APPDATA% fuera de Windows lo pone scripts/start.mjs.
 */
/** Las rutas de ahora (`server/almacenamiento.ts`): cambiar de carpeta no reinicia el servidor. */
const PYTHONES = () => rutas().pythonHermit
export const rutaModelos = () => rutas().modelos
/** Lo medido en este equipo (voz, render, encoder, etapas): `equipo.json`, junto a los modelos. */
export const rutaEquipoJson = () => join(dirname(rutaModelos()), 'equipo.json')
/** Lo que Hermit baja para las skills (FFmpeg; fuera de Windows, también Python). `bin` va primero en el PATH. */
const BAJADAS = () => rutas().piezas
const BAJADAS_BIN = () => join(BAJADAS(), 'bin')
/** El Python propio con que corren las skills: en Windows, su carpeta va en el PATH. */
const PYTHON_BAJADO = () => join(BAJADAS(), 'python', 'python', EXE_PY)

/**
 * El `python.exe` del Python de Hermit, o null. Trae yt-dlp y WhisperX y se lanza siempre con `-E -s -B -X utf8`: sin
 * -B, el que instaló la app de YouTube (archivada) reescribe sus .pyc, aquella app cree que se dañó y vuelve a bajar 4 GB.
 */
export function rutaPythonHermit(): string | null {
  const id = elegirPython(
    existsSync(PYTHONES())
      ? readdirSync(PYTHONES()).filter((id) => existsSync(join(PYTHONES(), id, 'python', EXE_PY)))
      : [],
    (id) => statSync(join(PYTHONES(), id, 'python', EXE_PY)).mtimeMs
  )
  return id ? join(PYTHONES(), id, 'python', EXE_PY) : null
}

/**
 * Cuál de los Python de Hermit se usa si hay más de uno (el que instaló esta app, `*-hermit`, y uno de la app de YouTube
 * archivada): el de esta app y, entre iguales, el más nuevo. `python_hermit()` de `hermit.py` elige igual: antes esta
 * miraba uno y las skills usaban otro.
 */
export function elegirPython(ids: string[], fecha: (id: string) => number): string | undefined {
  return [...ids].sort(
    (a, b) => Number(b.endsWith('-hermit')) - Number(a.endsWith('-hermit')) || fecha(b) - fecha(a)
  )[0]
}

/** La carpeta del Python de Hermit que se usa (`<piezas>/python/<id>`), si está entero (para borrar los otros); si no, null. */
export async function pythonHermitEntero(app: string): Promise<string | null> {
  const python = rutaPythonHermit()
  if (!python) return null
  const falta = await faltaAlPythonHermit(app)
  return falta && !falta.length ? dirname(dirname(WINDOWS ? python : dirname(python))) : null
}

/**
 * Con qué transcribe la voz el Python de Hermit (`MotorVoz`): sin NVIDIA, Parakeet va unas cinco veces más rápido que
 * Whisper en el procesador. Se elige al instalarlo y lo dice el nombre de su carpeta.
 */
export const motorDe = (carpeta: string): Motor =>
  /-cu\d+/.test(carpeta) ? 'whisper' : /-onnx-/.test(carpeta) ? 'parakeet-solo' : 'parakeet'

/** El motor del Python de Hermit que se usa, o null si no hay. */
export function motorHermit(): Motor | null {
  const python = rutaPythonHermit()
  return python ? motorDe(python.slice(PYTHONES().length)) : null
}

/**
 * Lo que contesta `check` de `modelos_transcripcion.py`: lo que falta para transcribir, lo que lo haría más rápido y el
 * alineador del inglés, que no falta nunca (se baja con el primer video en inglés) y no viene en un motor sin torch.
 */
interface RevisionPython {
  falta: string[]
  mejora: string[]
  ingles?: { listo: boolean; bytes: number }
}

/**
 * Lo que le falta al Python de Hermit (`falta`: módulos y modelos sin los que no transcribe) y lo que lo haría más rápido
 * (`mejora`: Parakeet, en uno sin NVIDIA que ya transcribe con Whisper), de `check()` de
 * `python/procesos/modelos_transcripcion.py`, que sabe los tamaños de los modelos. `null` si no hay Python de Hermit o no
 * se pudo mirar.
 */
export function revisarPythonHermit(app: string): Promise<RevisionPython | null> {
  const python = rutaPythonHermit()
  const motor = motorHermit()
  if (!python || !motor) return Promise.resolve(null)
  const codigo =
    'import sys,json,pathlib,modelos_transcripcion as m;print(json.dumps(m.check(pathlib.Path(sys.argv[1]),sys.argv[2])))'
  return new Promise((ok) =>
    execFile(
      python,
      [...BANDERAS, '-c', codigo, rutaModelos(), motor],
      { cwd: join(app, 'python', 'procesos'), windowsHide: true },
      (error, salida) => {
        try {
          ok(error ? null : JSON.parse(salida.trim().split(/\r?\n/).pop()!))
        } catch {
          ok(null)
        }
      }
    )
  )
}

const faltaAlPythonHermit = (app: string) => revisarPythonHermit(app).then((r) => r?.falta ?? null)

/** Lo que haría más rápido al Python de Hermit (vacío si nada), o null si no hay o no se pudo mirar. */
const mejoraDelPythonHermit = (app: string) => revisarPythonHermit(app).then((r) => r?.mejora ?? null)

/**
 * El Python de Hermit en una computadora nueva: un Python propio (python-build-standalone, sin tocar el del sistema) en
 * `PYTHONES`, con las versiones con que se hizo todo (3.12, torch 2.8, WhisperX 3.8.6), y sus modelos en `MODELOS`. Con
 * una NVIDIA, torch con CUDA y Whisper; sin ella, el torch de CPU y Parakeet (`Motor`). Si se corta, volver a pulsar
 * sigue donde se quedó: pip y los modelos se saltan lo que ya está.
 */
const SISTEMA: Record<string, string> = {
  'win32-x64': 'x86_64-pc-windows-msvc',
  'darwin-arm64': 'aarch64-apple-darwin',
  'darwin-x64': 'x86_64-apple-darwin',
  'linux-x64': 'x86_64-unknown-linux-gnu',
  'linux-arm64': 'aarch64-unknown-linux-gnu'
}

/**
 * Para qué procesador se baja lo de fuera (Python, FFmpeg). La de Mac con Intel, en un Mac con Apple Silicon, corre con
 * Rosetta (`sysctl.proc_translated` vale 1): ahí se bajan los de ARM, que corren nativos y tienen torch (el de Intel
 * dejó de salir en la 2.3). La de Apple Silicon ya es de ARM.
 */
export const ARQUITECTURA = (() => {
  if (process.platform !== 'darwin' || process.arch !== 'x64') return process.arch
  try {
    return execFileSync('sysctl', ['-n', 'sysctl.proc_translated'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim() === '1'
      ? 'arm64'
      : 'x64'
  } catch {
    return 'x64'
  }
})()
/** Un Mac con Intel: no hay torch 2.8 para él, así que su Python de Hermit no lleva torch (`parakeet-solo`). */
const SIN_TORCH = process.platform === 'darwin' && ARQUITECTURA === 'x64'
const PYTHON_STANDALONE = `https://github.com/astral-sh/python-build-standalone/releases/download/20261013/cpython-3.12.15%2B20261013-${SISTEMA[`${process.platform}-${ARQUITECTURA}`] ?? SISTEMA['win32-x64']}-install_only.tar.gz`
const TORCH = ['torch==2.8.0', 'torchaudio==2.8.0', 'torchvision==0.23.0']
// `hf_xet` baja los modelos de Hugging Face más rápido; `deno` resuelve los retos de JavaScript de YouTube en yt-dlp.
const PIP_HERMIT = ['whisperx==3.8.6', 'transformers==4.57.6', 'hf_xet', 'yt-dlp[default]', 'deno', 'scikit-learn']
const PARAKEET = 'onnx-asr[cpu]==0.12.0'
const PIP_SIN_TORCH = [PARAKEET, 'huggingface_hub', 'hf_xet', 'yt-dlp[default]', 'deno']
/** Baja lo que falte de los modelos del motor (`sys.argv[2]`): el suyo, el alineador de la voz y el de vectores (huellas.py), que pide torch. */
const BAJAR_MODELOS = [
  'import sys,pathlib,modelos_transcripcion as m',
  'd=pathlib.Path(sys.argv[1]); motor=sys.argv[2]',
  "xs=m.needed('voxpopuli-es',motor)",
  "if motor!='parakeet-solo':",
  '  from vectores import E5; xs.append(E5)',
  'for x in xs:',
  "  if not x.installed(d): print('Bajando',x.name,flush=True); x.download(d)"
].join('\n')

/** WhisperX en la GPU ocupa unos 3 GB: con menos memoria que esta (en MiB), mejor Parakeet en el procesador. */
const MEMORIA_CUDA = 3900

/**
 * Si la NVIDIA aguanta el torch de CUDA 12.8 y Whisper (`nvidia-smi --query-gpu=compute_cap,driver_version,memory.total`,
 * una línea por tarjeta): cómputo 7.0 o más (de 2017 en adelante), un controlador 528.33 o más nuevo y 4 GB de memoria
 * (las MX450 y MX550 de las laptops traen 2). Con una que no, serían ~5 GB de más para nada: va el de CPU, con Parakeet.
 * Las dos primeras cifras son las de la app de YouTube archivada.
 */
export function aguantaCuda(salida: string): boolean {
  return salida.split(/\r?\n/).some((linea) => {
    const [computo = '', controlador = '', memoria = ''] = linea.split(',').map((x) => x.trim())
    const [mayor = 0, menor = 0] = controlador.split('.').map(Number)
    return Number(computo) >= 7 && (mayor > 528 || (mayor === 528 && menor >= 33)) && Number(memoria) >= MEMORIA_CUDA
  })
}

export async function instalarPythonHermit(
  app: string,
  { raiz = PYTHONES(), modelos = rutaModelos(), cuda }: { raiz?: string; modelos?: string; cuda?: boolean } = {}
) {
  cuda ??= await correr(
    'nvidia-smi --query-gpu=compute_cap,driver_version,memory.total --format=csv,noheader,nounits',
    app
  ).then(aguantaCuda, () => false)
  const motor: Motor = cuda ? 'whisper' : SIN_TORCH ? 'parakeet-solo' : 'parakeet'
  const carpeta = join(raiz, `3.12.15-${cuda ? 'cu128' : SIN_TORCH ? 'onnx' : 'cpu'}-hermit`)
  paso = dicho('opciones', 'bajandoPython')
  const python = await pythonStandalone(carpeta, app)
  paso = dicho('opciones', 'preparandoPaquetes')
  const pip = (...args: string[]) =>
    ejecutar(
      python,
      [
        '-E',
        '-s',
        '-X',
        'utf8',
        '-m',
        'pip',
        'install',
        '--disable-pip-version-check',
        '--no-warn-script-location',
        ...args
      ],
      app,
      verPaso
    )
  if (motor === 'parakeet-solo') await pip(...PIP_SIN_TORCH)
  else {
    // En Windows y Mac, el torch de PyPI es el de CPU (en Mac, con la GPU de Apple); en Linux, el de CUDA, que pesa gigas
    // de más sin una NVIDIA: ahí va antes el de CPU.
    const indice = cuda ? 'cu128' : process.platform === 'linux' ? 'cpu' : null
    if (indice) await pip(...TORCH, '--index-url', `https://download.pytorch.org/whl/${indice}`)
    await pip(...TORCH, ...PIP_HERMIT, ...(motor === 'parakeet' ? [PARAKEET] : []))
  }
  mkdirSync(modelos, { recursive: true })
  return ejecutar(python, [...BANDERAS, '-c', BAJAR_MODELOS, modelos, motor], join(app, 'python', 'procesos'), verPaso)
}

/**
 * yt-dlp se pone al día una vez al día, cuando no trabaja nadie (`libre`): YouTube cambia seguido, y con el que dejó la
 * instalación, que nunca se tocaba, la descarga acaba pidiendo «Sign in to confirm you're not a bot». Si falla, sigue
 * el que había, y se vuelve a intentar la siguiente vez.
 */
export async function actualizarYtDlp(app: string, libre: () => boolean) {
  const python = rutaPythonHermit()
  const marca = join(app, 'data', 'yt-dlp.txt')
  const hoy = new Date().toISOString().slice(0, 10)
  if (!python || instalando || ytDlp || !libre() || (existsSync(marca) && readFileSync(marca, 'utf8') === hoy)) return
  ytDlp = true
  try {
    await ejecutar(
      python,
      [
        '-E',
        '-s',
        '-X',
        'utf8',
        '-m',
        'pip',
        'install',
        '--disable-pip-version-check',
        '--no-warn-script-location',
        '--upgrade',
        'yt-dlp[default]'
      ],
      app
    )
    writeFileSync(marca, hoy)
  } catch (e) {
    console.error(`No se pudo poner al día yt-dlp: ${mensaje(e)}`)
  } finally {
    ytDlp = false
  }
}
let ytDlp = false

/**
 * Lo que va haciendo la instalación en curso, en su fila en vez de «Descargando…»: el Python de Hermit baja gigas durante
 * muchos minutos y, sin decir qué, parece atascado.
 */
let paso: Frase | undefined
const verPaso = (linea: string) => void (paso = pasoDePip(linea) ?? paso)

/** «Bajando torch (3,4 GB)» de las líneas de pip (y de `BAJAR_MODELOS`) que dicen en qué va; `undefined` de las demás. */
export function pasoDePip(linea: string): Frase | undefined {
  const bajando = /^\s*Downloading (?:\S*\/)?([A-Za-z0-9_.]+?)-\d\S*\s+\(([\d.]+) (kB|MB|GB)\)/.exec(linea)
  if (bajando) {
    const [, nombre, cuanto, unidad] = bajando
    const [n, u] = unidad === 'MB' && +cuanto >= 1000 ? [(+cuanto / 1000).toFixed(1), 'GB'] : [cuanto, unidad]
    return dicho('opciones', 'bajandoPaquete', nombre, n, u)
  }
  if (/^\s*Installing collected packages/.test(linea)) return dicho('opciones', 'instalandoPaquetes')
  const modelo = /^Bajando (\S+)/.exec(linea)
  if (modelo) return dicho('opciones', 'bajandoModelo', modelo[1])
}

/**
 * Un Python de python-build-standalone en `<carpeta>/python`, si no está ya. Devuelve su ejecutable. Se descomprime
 * aparte y se mueve entero: uno a medias no se confunde con uno listo.
 */
async function pythonStandalone(carpeta: string, app: string): Promise<string> {
  const python = join(carpeta, 'python', EXE_PY)
  if (existsSync(python)) return python
  const tar = join(tmpdir(), `hermit-python-${Date.now()}.tar.gz`)
  const aparte = `${carpeta}.bajando`
  try {
    await bajar(PYTHON_STANDALONE, tar)
    rmSync(aparte, { recursive: true, force: true, ...REINTENTOS })
    mkdirSync(aparte, { recursive: true })
    await ejecutar(
      WINDOWS ? join(process.env.WINDIR ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar',
      ['-xzf', tar, '-C', aparte],
      app
    )
    await moverPython(join(aparte, 'python'), join(carpeta, 'python'))
  } finally {
    rmSync(tar, { force: true })
    // Si el antivirus aún la tiene abierta, se queda: la borra el próximo intento.
    try {
      rmSync(aparte, { recursive: true, force: true, ...REINTENTOS })
    } catch {}
  }
  return python
}

/**
 * El Python con que corren los scripts de las skills (`python` en el PATH): uno propio en `BAJADAS`, el mismo de
 * python-build-standalone. Fuera de Windows, con `python`, `python3` y `pip` en `BAJADAS_BIN`; en Windows, scripts/start.mjs
 * ya pone su carpeta en el PATH.
 */
async function instalarPython(app: string) {
  const python = await pythonStandalone(join(BAJADAS(), 'python'), app)
  if (!WINDOWS) {
    mkdirSync(BAJADAS_BIN(), { recursive: true })
    for (const [nombre, destino] of [
      ['python', python],
      ['python3', python],
      ['pip', join(dirname(python), 'pip3')]
    ]) {
      rmSync(join(BAJADAS_BIN(), nombre), { force: true })
      symlinkSync(destino, join(BAJADAS_BIN(), nombre))
    }
  }
  return ejecutar(python, ['-m', 'pip', 'install', '--disable-pip-version-check', '--upgrade', 'pip'], app)
}

/**
 * La URL del FFmpeg de BtbN (hoy FFmpeg-Builds/FFmpeg-Builds) para esta plataforma. Los `n*` de la release `latest`
 * llevan la versión en el nombre dos veces (`ffmpeg-n9.1-latest-win64-gpl-9.1.zip`) y la sueltan al salir la
 * siguiente: escribirla a mano la dejó en 404 el día que llegó la n9.1. Se pregunta a la API cuál es la más nueva.
 */
async function ffmpegDeBtbN(plataforma: string, ext: 'zip' | 'tar.xz'): Promise<string> {
  const r = await fetch('https://api.github.com/repos/FFmpeg-Builds/FFmpeg-Builds/releases/latest', {
    headers: { 'User-Agent': 'Hermit', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(60_000)
  })
  if (!r.ok) throw error('sinLeerFfmpeg', r.status)
  const { assets } = (await r.json()) as { assets?: { name: string }[] }
  const patron = new RegExp(
    `^ffmpeg-n(\\d+(?:\\.\\d+)*)-latest-${plataforma}-gpl-[\\d.]+\\.${ext === 'zip' ? 'zip' : 'tar\\.xz'}$`
  )
  const candidatos = (assets ?? [])
    .map((a) => ({ nombre: a.name, v: patron.exec(a.name)?.[1] }))
    .filter((x): x is { nombre: string; v: string } => !!x.v)
    .sort((x, y) => y.v.localeCompare(x.v, undefined, { numeric: true }))
  if (!candidatos.length) throw error('sinFfmpegPara', plataforma)
  return `https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/${candidatos[0].nombre}`
}

/**
 * FFmpeg y FFprobe ya compilados en `BAJADAS_BIN`: en Mac, los de Martin Riedl (para Apple Silicon o Intel, su
 * «latest» se actualiza solo); en Windows y Linux, los de BtbN, estáticos (`ffmpegDeBtbN`). En Windows antes iban con
 * winget, pero el que trae un Windows sin actualizar (la 1.3) no conoce sus opciones y solo enseñaba su ayuda, y hay
 * Windows sin winget.
 */
async function instalarFfmpeg(app: string) {
  const aparte = join(tmpdir(), `hermit-ffmpeg-${Date.now()}`)
  mkdirSync(aparte, { recursive: true })
  mkdirSync(BAJADAS_BIN(), { recursive: true })
  const exe = WINDOWS ? '.exe' : ''
  try {
    if (WINDOWS) {
      const zip = join(aparte, 'ffmpeg.zip')
      const plataforma = `win${ARQUITECTURA === 'arm64' ? 'arm64' : '64'}`
      await bajar(await ffmpegDeBtbN(plataforma, 'zip'), zip)
      // El `tar` de Windows abre zips; el de Git, si va antes en el PATH, no.
      const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      await ejecutar(
        tar,
        ['-xf', zip, '-C', aparte, '--strip-components=2', '*/bin/ffmpeg.exe', '*/bin/ffprobe.exe'],
        app
      )
    } else if (process.platform === 'darwin') {
      for (const f of ['ffmpeg', 'ffprobe']) {
        const zip = join(aparte, `${f}.zip`)
        await bajar(
          `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${ARQUITECTURA === 'arm64' ? 'arm64' : 'amd64'}/release/${f}.zip`,
          zip
        )
        await ejecutar('unzip', ['-o', zip, '-d', aparte], app)
      }
    } else {
      const tar = join(aparte, 'ffmpeg.tar.xz')
      const plataforma = `linux${ARQUITECTURA === 'arm64' ? 'arm64' : '64'}`
      await bajar(await ffmpegDeBtbN(plataforma, 'tar.xz'), tar)
      await ejecutar(
        'tar',
        ['-xJf', tar, '-C', aparte, '--strip-components=2', '--wildcards', '*/bin/ffmpeg', '*/bin/ffprobe'],
        app
      )
    }
    for (const f of ['ffmpeg', 'ffprobe']) {
      await copyFile(join(aparte, f + exe), join(BAJADAS_BIN(), f + exe))
      if (!WINDOWS) chmodSync(join(BAJADAS_BIN(), f), 0o755)
    }
  } finally {
    rmSync(aparte, { recursive: true, force: true, ...REINTENTOS })
  }
  return 'listo'
}

/**
 * Chrome for Testing, el Chrome de Google para automatización, en `piezas/navegador`: sin admin y para Windows, Mac
 * (Intel y ARM) y Linux x64. Es el respaldo de `chromium.ts` donde no hay Chrome ni Edge, y el navegador que usan los
 * agentes cuando Hermit corre sin ventana. La versión es la que espera Playwright (`CFT_VERSION`).
 */
async function instalarNavegador(app: string) {
  const c = cft()!
  const aparte = join(tmpdir(), `hermit-chrome-${Date.now()}`)
  mkdirSync(aparte, { recursive: true })
  try {
    const zip = join(aparte, 'chrome.zip')
    paso = dicho('opciones', 'bajandoChrome')
    await bajar(c.url, zip)
    paso = dicho('opciones', 'instalandoChrome')
    mkdirSync(c.destino, { recursive: true })
    if (WINDOWS) {
      // El `tar` de Windows abre zips; el de Git, si va antes en el PATH, no.
      const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      await ejecutar(tar, ['-xf', zip, '-C', c.destino], app)
    } else {
      try {
        await ejecutar('unzip', ['-o', zip, '-d', c.destino], app)
      } catch {
        // Sin unzip (un Linux pelado), el zipfile del Python del sistema lo abre igual.
        await ejecutar('python3', ['-m', 'zipfile', '-e', zip, c.destino], app)
      }
    }
    if (!existsSync(c.exe)) throw error('sinEjecutableChrome')
    if (!WINDOWS) chmodSync(c.exe, 0o755)
  } finally {
    rmSync(aparte, { recursive: true, force: true, ...REINTENTOS })
  }
  return 'listo'
}

/** Para borrar lo que el antivirus de Windows tiene abierto un momento. */
const REINTENTOS = { maxRetries: 10, retryDelay: 500 }

/**
 * Lleva el Python recién descomprimido a su sitio. En Windows, el antivirus revisa lo recién escrito y lo deja abierto
 * unos segundos, y mover la carpeta sale con EPERM: se reintenta casi un minuto y, si sigue, se copia, con `python.exe` al
 * final (sin él, uno a medias no cuenta). Lo que hubiera en el destino ya no tenía `python.exe`: se quita.
 */
export async function moverPython(de: string, a: string, espera = 500) {
  rmSync(a, { recursive: true, force: true, ...REINTENTOS })
  mkdirSync(dirname(a), { recursive: true })
  for (let i = 0; i < 20; i++) {
    try {
      return renameSync(de, a)
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      await new Promise((r) => setTimeout(r, espera * Math.min(i + 1, 6)))
    }
  }
  const exe = join(de, EXE_PY)
  await cp(de, a, { recursive: true, filter: (x) => x !== exe })
  await copyFile(exe, join(a, EXE_PY))
}

async function bajar(url: string, destino: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) })
  if (!res.ok || !res.body) throw error('sinBajar', url, res.status)
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(destino))
}

/**
 * Como `correr`, sin shell: las rutas con espacios (el nombre del usuario) van tal cual. `alLeer` recibe cada línea al
 * acabar en su salto; lo último, si no lo lleva, solo va en la salida (y en el error).
 */
export function ejecutar(exe: string, args: string[], cwd: string, alLeer?: (linea: string) => void): Promise<string> {
  return new Promise((ok, falla) => {
    const proc = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let salida = ''
    let resto = ''
    const leer = (d: Buffer) => {
      salida += d
      if (!alLeer) return
      const lineas = (resto + d).split(/\r?\n/)
      resto = lineas.pop()!
      lineas.forEach(alLeer)
    }
    proc.stdout.on('data', leer)
    proc.stderr.on('data', leer)
    proc.on('error', falla)
    alCerrar(proc, (code) =>
      code === 0
        ? ok(salida.trim())
        : falla(salida.trim() ? new Error(salida.trim().slice(-600)) : error('salioConCodigo', exe, String(code)))
    )
  })
}

/** En orden: los paquetes van después de Python. */
const PIEZAS: Pieza[] = [
  {
    id: 'ffmpeg',
    textos: () => textos('opciones').piezas.ffmpeg,
    // Uno más viejo que `FFMPEG_MINIMO` cuenta como que falta: el que baja Hermit va primero en el PATH.
    mirar: async (app) => {
      const v = await versionFfmpeg(app)
      return v !== null && ffmpegAlcanza(v) ? v : null
    },
    falta: async (app) => faltaFfmpeg(await versionFfmpeg(app)),
    instalar: instalarFfmpeg
  },
  {
    id: 'python',
    textos: () => textos('opciones').piezas.python,
    // Sin Python, `python` es el atajo de la Microsoft Store, que sale con 9009. Fuera de Windows cuenta solo el propio.
    mirar: async (app) =>
      WINDOWS || existsSync(join(BAJADAS_BIN(), 'python')) ? version('python --version', /Python (3\.\S+)/)(app) : null,
    instalar: instalarPython
  },
  paquetes(Object.keys(PAQUETES)),
  {
    id: 'navegador',
    textos: () => textos('opciones').piezas.navegador,
    opcional: true,
    // Con Chrome, Edge o cualquier Chromium del sistema ya está: el propio solo hace falta donde no hay ninguno.
    siempre: true,
    mirar: async () => {
      const sistema = chromiumDelSistema(true)
      if (sistema) return nombreDe(sistema)
      return navegadorBajado() ? `Chrome for Testing ${CFT_VERSION}` : null
    },
    instalar: cft() ? instalarNavegador : undefined
  },
  {
    id: 'python-hermit',
    textos: () => textos('opciones').piezas.pythonHermit,
    mirar: async (app) => ((await faltaAlPythonHermit(app))?.length === 0 ? '' : null),
    falta: async (app) => {
      if (!rutaPythonHermit()) return undefined
      const faltan = await faltaAlPythonHermit(app)
      return faltan ? dicho('opciones', 'faltan', faltan) : dicho('opciones', 'sinMirar')
    },
    instalar: (app) => instalarPythonHermit(app)
  },
  {
    id: 'chatgpt',
    textos: () => textos('opciones').piezas.chatgpt,
    opcional: true,
    // `codex` lo pone en el PATH scripts/start.mjs (o `npm start`). Sale con 0 si hay sesión. Con la llave de API
    // (`server/acceso.ts`), `codex exec` la lee de CODEX_API_KEY.
    mirar: (app) =>
      llaveEnUso('codex')
        ? Promise.resolve(dicho('opciones', 'conLlave'))
        : correr('codex login status', app).then(
            () => dicho('opciones', 'conectado'),
            () => null
          )
  }
]

/** Lo que dice pip cuando un paquete no tiene rueda para este Python. */
export const sinRueda = (error: string) =>
  /No matching distribution found|Could not find a version|ResolutionImpossible/i.test(error)

/**
 * Lo que pip no compila. Fuera de Windows, numba y llvmlite (de rembg, por pymatting): desde la 0.63 y la 0.46 no salen
 * para Mac con Intel, y compilar llvmlite pide LLVM. En Windows, nada: el Python puede ser el tuyo, y en uno recién salido
 * (3.15) pip compilaba scikit-image, también de rembg, y fallaba con un error que nadie entiende. Con esto se queda con la
 * última versión que trae rueda o, si ninguna la trae para tu Python, `paquetes` sigue con el de Hermit.
 */
const SOLO_RUEDAS = WINDOWS ? ':all:' : 'numba,llvmlite'

/** Los paquetes de `modulos` en una sola fila, que los baja todos con pip. */
export function paquetes(modulos: string[]): Pieza {
  return {
    id: 'paquetes',
    textos: () => {
      const { piezas, usos } = textos('opciones')
      const { nombre, para } = piezas.paquetes
      const suyos = modulos.map((m) => PAQUETES[m])
      return {
        nombre,
        para: para(
          suyos.map((p) => p.nombre),
          suyos.flatMap((p) => p.usos.map((u) => usos[u]))
        )
      }
    },
    mirar: async (app) => ((await modulosQueFaltan(app, modulos))?.length === 0 ? '' : null),
    falta: async (app) => {
      const faltan = await modulosQueFaltan(app, modulos)
      if (!faltan) return dicho('opciones', 'antesPython')
      return dicho(
        'opciones',
        'faltan',
        faltan.map((m) => PAQUETES[m].pip)
      )
    },
    instalar: async (app) => {
      const pip = async () => {
        const faltan = (await modulosQueFaltan(app, modulos)) ?? modulos
        return correr(
          `python -m pip install --disable-pip-version-check --only-binary=${SOLO_RUEDAS} ${faltan.map((m) => `"${PAQUETES[m].pip}"`).join(' ')}`,
          app
        )
      }
      try {
        return await pip()
      } catch (e) {
        if (!WINDOWS || existsSync(PYTHON_BAJADO()) || !sinRueda(String(e))) throw e
        paso = dicho('opciones', 'bajandoPython')
        await instalarPython(app)
        paso = dicho('opciones', 'instalandoPaquetes')
        return pip()
      }
    }
  }
}

/**
 * Lo que pide una skill: todo, menos los paquetes que no importa. Sin skill (Opciones), todo, con los paquetes de las
 * skills que trae la app (la que se vende no trae todas).
 */
function piezas(app: string, skill?: string): Pieza[] {
  const modulos = Object.keys(PAQUETES)
    .filter((m) => !(WINDOWS && PAQUETES[m].fueraDeWindows))
    .filter((m) => {
      const { skills } = PAQUETES[m]
      if (skill) return skills.includes(skill)
      return !skills.length || skills.some((s) => existsSync(join(app, 'skills', s)))
    })
  return PIEZAS.flatMap((p) => (p.id !== 'paquetes' ? [p] : modulos.length ? [paquetes(modulos)] : []))
}

/** La que se está instalando y las que esperan su turno. */
let instalando: Pieza | null = null
let cola: Pieza[] = []
/** Si se está instalando algo: reiniciar el servidor cortaría una descarga o pip a la mitad. */
export const instalandoAlgo = () =>
  instalando
    ? textos('opciones').instalando(instalando.textos().nombre)
    : ytDlp
      ? textos('opciones').actualizandoYtDlp
      : null
/** Por qué falló la última vez cada pieza. */
const fallos: Record<string, Frase> = {}
/**
 * Por skill, la última vez que no había nada que bajar. Mirarlo son cinco procesos (ffmpeg, python…), y se miraba en
 * cada hilo nuevo: mientras siga así no se vuelve a mirar. Instalar y abrir Opciones (`fresco`) miran de nuevo. Se guarda
 * lo hallado, no sus frases: cada consulta sale en el idioma de ese momento.
 */
const listos = new Map<string, Estado[]>()

/** Cómo está una pieza al mirarla. */
interface Estado {
  pieza: Pieza
  listo: boolean
  detalle?: Frase
}

export async function requisitos(app: string, fresco = false, skill?: string): Promise<Requisito[]> {
  const ya = listos.get(skill ?? '')
  if (ya && !fresco) {
    // Las piezas `siempre` se miran de nuevo aunque la lista esté guardada: un Chrome recién instalado se nota al momento.
    return Promise.all(ya.map(async (e) => comoRequisito(e.pieza.siempre ? await mirar(e.pieza, app) : e)))
  }
  const estados: Estado[] = []
  const lista = await Promise.all(
    piezas(app, skill).map(async (p, i) => {
      estados[i] = await mirar(p, app)
      // En cuanto se mira, no al acabar todas: su instalación pudo terminar mientras tanto.
      return comoRequisito(estados[i])
    })
  )
  // Lo que no se puede bajar desde aquí (el Python de Hermit) no se arregla volviendo a mirar.
  if (lista.every((r) => (r.listo || !r.instalable) && !r.estado && !r.error)) listos.set(skill ?? '', estados)
  else listos.delete(skill ?? '')
  return lista
}

async function mirar(pieza: Pieza, app: string): Promise<Estado> {
  const hallado = await pieza.mirar(app)
  if (hallado === null)
    return { pieza, listo: false, detalle: instalando?.id === pieza.id ? undefined : await pieza.falta?.(app) }
  return { pieza, listo: true, detalle: typeof hallado === 'string' ? { texto: hallado } : hallado }
}

/** Lo que se contesta de una pieza, con sus frases en el idioma de ahora. */
function comoRequisito({ pieza: p, listo, detalle }: Estado): Requisito {
  const { nombre, para, aMano } = p.textos()
  // Mientras se instala, en qué va; si no, lo que se encontró o lo que falta.
  const frase = instalando?.id === p.id ? paso : detalle
  return {
    id: p.id,
    nombre,
    para,
    listo,
    detalle: decir(frase),
    detalleDicho: suClave(frase),
    instalable: !!p.instalar,
    aMano,
    opcional: p.opcional,
    estado: instalando?.id === p.id ? 'instalando' : cola.some((c) => c.id === p.id) ? 'esperando' : undefined,
    error: decir(fallos[p.id]),
    ...suClave(fallos[p.id])
  }
}

/** Pone en la cola las que faltan de `ids` (o todas) de lo que pide `skill`, y responde sin esperar. */
export async function instalar(app: string, ids?: string[], skill?: string) {
  const estado = await requisitos(app, true, skill)
  const nuevas = piezas(app, skill).filter((p) => {
    const r = estado.find((r) => r.id === p.id)!
    return p.instalar && !r.listo && !r.estado && (!ids || ids.includes(p.id))
  })
  for (const p of nuevas) delete fallos[p.id]
  cola.push(...nuevas)
  if (!instalando) void siguiente(app)
  return requisitos(app, false, skill)
}

/**
 * Instala la mejora del Python de Hermit (Parakeet, `mejoraDelPythonHermit`) aunque ya cuente como listo: es su misma
 * instalación, que se salta lo que ya está. La pide el aviso del hilo nuevo y Opciones → Tu equipo.
 */
export function instalarMejora(app: string) {
  if (instalando?.id === MEJORA.id || cola.some((c) => c.id === MEJORA.id)) return
  delete fallos[MEJORA.id]
  cola.push(MEJORA)
  if (!instalando) void siguiente(app)
}

/** La mejora va en la cola como una pieza más (pip no puede correr dos veces en el mismo Python), con su id y sus fallos. */
const MEJORA: Pieza = {
  id: 'mejora',
  textos: () => textos('opciones').piezas.mejora,
  mirar: async (app) => ((await mejoraDelPythonHermit(app))?.length === 0 ? '' : null),
  instalar: (app) => instalarPythonHermit(app)
}

/** Cómo va la instalación de una pieza: si se instala o espera, en qué paso va y por qué falló la última vez. */
export const instalacionDe = (id: string) => ({
  estado:
    instalando?.id === id
      ? ('instalando' as const)
      : cola.some((c) => c.id === id)
        ? ('esperando' as const)
        : undefined,
  paso: instalando?.id === id ? decir(paso) : undefined,
  pasoDicho: instalando?.id === id ? suClave(paso) : undefined,
  error: decir(fallos[id]),
  ...suClave(fallos[id])
})

async function siguiente(app: string) {
  const pieza = cola[0]
  if (!pieza) return void (instalando = null)
  cola = cola.slice(1)
  instalando = pieza
  try {
    await pieza.instalar!(app)
  } catch (e) {
    const { error: texto, ...suyo } = errorDe(e)
    fallos[pieza.id] = { texto, ...suyo }
  }
  paso = undefined
  refrescarPath()
  // Lo que cuenta es si ahora se encuentra: un instalador puede salir con error si ya estaba (fuera del PATH de este proceso).
  if ((await pieza.mirar(app)) !== null) delete fallos[pieza.id]
  else fallos[pieza.id] ??= dicho('opciones', 'instaladoSinAparecer')
  await siguiente(app)
}

/**
 * Lo recién instalado entra en el PATH del usuario, no en el de este proceso, que se leyó al arrancar. Se vuelve a leer
 * para encontrarlo sin reiniciar Hermit, y así lo heredan también los agentes que se lancen desde ahora.
 */
function refrescarPath() {
  // Fuera de Windows, todo va a `BAJADAS_BIN`, que ya estaba en el PATH.
  if (!WINDOWS) return
  const leer = (de: string) =>
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-Command', `[Environment]::GetEnvironmentVariable('Path', '${de}')`],
      { encoding: 'utf8' }
    ).trim()
  try {
    // Lo de este proceso va primero: el Python de Hermit debe seguir delante del que haya en el sistema.
    const nuevo = [process.env.PATH ?? '', leer('Machine'), leer('User')].join(';').split(';').filter(Boolean)
    process.env.PATH = [...new Set(nuevo)].join(';')
  } catch {
    // Sin PowerShell se queda como estaba: se verá al reiniciar.
  }
}
