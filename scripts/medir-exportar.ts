// Mide «Exportar MP4» del Editor de clips (Spec 21, fase A): cuánto tarda cada paso de `unir.py` con proyectos de prueba
// de varios largos, hechos al momento con FFmpeg en una carpeta temporal. Cada largo se exporta tres veces: en frío,
// tras cambiar solo el color de los subtítulos y sin cambiar nada. Saca tablas en Markdown para pegarlas en el PR. Ver
// docs/agents/rendimiento.md. Falla si el video no tiene los cuadros que pide su audio.
//
//   npm run medir-exportar                    30 s, 1, 2, 5 y 10 min (los largos tardan: horas en una máquina lenta)
//   npm run medir-exportar -- 30s 2m          solo esos largos
//   npm run medir-exportar -- --conservar     deja la carpeta (dice dónde)
//   npm run medir-exportar -- --ruido         clips con grano, como los de una cámara o Veo: el patrón de prueba limpio
//                                             se codifica casi gratis y esconde lo que cuesta codificar de verdad
//   npm run medir-exportar -- --cambios       un cambio tras otro, cada uno por separado (Spec 21.D): un recorte de un
//                                             clip, una transición, el estilo de los subtítulos, un texto, el volumen
//                                             de la música y nada; el proyecto lleva un texto y música desde el inicio
//   npm run medir-exportar -- --cambios --equivalencia
//                                             tras cada export, otro de lo mismo con `--sin-cache`, y los compara:
//                                             cuadros, el peor PSNR, el audio (MD5 del PCM) y si son el mismo archivo
//
// El export es el de la app: la API del Editor (`server/recortes.ts`, como `npm run medir-editor`) en otro proceso,
// `POST /api/recortes/rearmar` y las `etapas` que deja en `revision/rearmar.json`. Nunca toca los proyectos de nadie.
//
// El encoder de video es el de la app (`encoder_para` de `hermit.py`): el de hardware si `equipo.json` dice que ganó la
// medida y abre aquí; si no, libx264. La cabecera dice cuál, y con 2 min, si la fila «Tras cambiar un color» cumple la
// meta de la Spec 21 (66 s o menos): en una máquina sin GPU no se alcanza (docs/agents/rendimiento.md, 21.D y 21.E).
//
// Whisper: si hay Python de Hermit, transcribe el de verdad. Si no (un contenedor, una copia sin instalar), en Mac y Linux
// lo reemplaza un transcriptor de mentira que contesta al momento lo que dice el guion de cada clip, y la tabla lo dice:
// ese paso mide entonces solo sacar el WAV y lanzar el proceso, no a Whisper.
import { type ChildProcess, execFile, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { availableParallelism, cpus, loadavg, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import type { EstadoRearme, EtapaRearme, RecortesDoc } from '../shared/recortes.ts'
import { guardar } from '../server/disco.ts'
import { rutaPython } from '../server/medios.ts'
import { BANDERAS } from '../server/requisitos.ts'
import { CARD, servirEditor } from './editor-de-prueba.ts'

const APP = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = join(APP, 'skills', 'video-base', 'scripts')
const execFileP = promisify(execFile)

/** Lo que dura cada clip de prueba, como uno de Veo: 8 s, con voz desde 0,3 s y silencio al final (lo corta `unir.py`). */
const CLIP = 8
const VOZ_DESDE = 0.3
/** Cada cuántos clips va una transición elegida, y cuáles (las demás uniones quedan con el corte sutil). */
const CADA_TRANSICION = 4
const TRANSICIONES = ['fade', 'slideleft', 'dissolve', 'circleopen']
const PALABRAS =
  'the old clock stopped when the stranger knocked at the door and nobody in the house dared to answer the call that night while rain kept falling on the roof'.split(
    ' '
  )
const ESTILO = { plantilla: 'karaoke', color: '#FFFFFF', acento: '#FFD400' } as const
/** El único cambio entre la primera y la segunda exportación: el color de los subtítulos. */
const OTRO_COLOR = '#7FDBFF'
/** Con `--cambios`: la música del proyecto (`audio/musica.wav`) y el texto que lleva desde el inicio. */
const MUSICA = 'audio/musica.wav'
const TEXTO = {
  id: 'texto-1',
  texto: 'Capítulo uno',
  desde: 1,
  hasta: 4,
  plantilla: 'titulo',
  animacion: 'fade'
} as const

type Segmento = { start: number; end: number; text: string }
type Medida = { etapas: EtapaRearme[]; total: number; video: string; mp4: string }
/** Lo que se compara con un export de lo mismo con `--sin-cache` (`--equivalencia`). */
type Igualdad = { cuadros: string; psnr: string; audio: string; archivo: string }
/** Un export de la tanda: qué cambió antes de él y lo que tardó. */
type Paso = { nombre: string; medida: Medida; igualdad?: Igualdad }
type Resultado = { etiqueta: string; clips: number; pasos: Paso[] }
/** Un cambio de la tanda sobre el `recortes.json` del proyecto (en su lugar). */
type Cambio = { nombre: string; cambiar: (doc: RecortesDoc, clips: number) => void }

const dos = (n: number) => String(n).padStart(2, '0')
const ffmpeg = (args: string[]) =>
  execFileP('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 24 })
const ffprobe = async (args: string[]) =>
  (await execFileP('ffprobe', ['-v', 'error', ...args], { windowsHide: true })).stdout.trim()

/** `30s`, `1m`, `2.5m` → segundos. */
function largoDe(texto: string): number {
  const m = /^(\d+(?:\.\d+)?)(s|m)$/.exec(texto)
  if (!m) throw new Error(`No entiendo el largo «${texto}»: usa 30s, 1m, 2m…`)
  return Number(m[1]) * (m[2] === 'm' ? 60 : 1)
}

/** De varios en varios, sin pasar de los núcleos que hay. */
async function enParalelo(trabajos: (() => Promise<unknown>)[]): Promise<void> {
  const cola = [...trabajos]
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism()) }, async () => {
      for (let t = cola.shift(); t; t = cola.shift()) await t()
    })
  )
}

/**
 * Un proyecto de clips de `seg` segundos de video en `<trabajo>/frutinovela/exportar-<etiqueta>`: clips verticales de
 * 720×1280 a 30 cuadros, como los de Veo, con una voz que dice dos frases (FFmpeg con `flite` si lo trae; si no, un
 * tono que sube y baja a ritmo de sílabas) y silencio al final. Con `ruido`, la imagen lleva grano que cambia en cada
 * cuadro. Devuelve la carpeta y lo que dice cada clip.
 */
async function hacerProyecto(
  trabajo: string,
  etiqueta: string,
  seg: number,
  conFlite: boolean,
  ruido: boolean
): Promise<{ proyecto: string; guion: Record<string, Segmento[]> }> {
  const proyecto = join(trabajo, CARD, `exportar-${etiqueta}`)
  const voces = join(proyecto, '..', `.voces-${etiqueta}`)
  mkdirSync(join(proyecto, 'clips'), { recursive: true })
  mkdirSync(voces, { recursive: true })
  // Lo que queda de cada clip tras su corte (la voz, unos 4,3 s con flite, y 0,35 s), menos lo que solapan las
  // uniones: unos 5 s.
  const n = Math.max(2, Math.round(seg / 5))
  const guion: Record<string, Segmento[]> = {}
  const grano = ruido ? ',noise=alls=14:allf=t+u' : ''
  await enParalelo(
    Array.from({ length: n }, (_, i) => async () => {
      const nombre = `esc-${dos(i + 1)}`
      const palabras = Array.from({ length: 14 }, (_, k) => PALABRAS[(i * 5 + k) % PALABRAS.length])
      const frases = [palabras.slice(0, 7).join(' '), palabras.slice(7).join(' ')]
      const wav = join(voces, `${nombre}.wav`)
      if (conFlite) await ffmpeg(['-f', 'lavfi', '-i', `flite=text='${frases.join('. ')}.':voice=slt`, wav])
      else
        await ffmpeg([
          ...['-f', 'lavfi', '-i', `aevalsrc='0.4*sin(2*PI*(150+40*sin(2*PI*3*t))*t)*(0.55+0.45*sin(2*PI*4*t))':d=5.5`],
          ...['-ar', '16000', wav]
        ])
      const voz = Math.min(
        CLIP - VOZ_DESDE - 0.6,
        Number(await ffprobe(['-show_entries', 'format=duration', '-of', 'csv=p=0', wav]))
      )
      const corte = VOZ_DESDE + (voz * frases[0].length) / (frases[0].length + frases[1].length)
      guion[nombre] = [
        { start: VOZ_DESDE, end: corte, text: frases[0] },
        { start: corte, end: VOZ_DESDE + voz, text: frases[1] }
      ]
      await ffmpeg([
        ...['-f', 'lavfi', '-i', `testsrc2=size=720x1280:rate=30:duration=${CLIP},hue=h=${(i * 37) % 360}${grano}`],
        ...['-i', wav],
        ...['-filter_complex', `[1:a]aresample=48000,adelay=${Math.round(VOZ_DESDE * 1000)}:all=1,apad[a]`],
        ...['-map', '0:v', '-map', '[a]', '-t', String(CLIP), '-ac', '2'],
        ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '250', '-pix_fmt', 'yuv420p'],
        ...['-c:a', 'aac', '-b:a', '192k'],
        join(proyecto, 'clips', `${nombre}.mp4`)
      ])
    })
  )
  rmSync(voces, { recursive: true, force: true })
  // La música de `--cambios`: dos tonos que cambian de nota, lo que dure el video.
  mkdirSync(join(proyecto, 'audio'), { recursive: true })
  await ffmpeg([
    ...[
      '-f',
      'lavfi',
      '-i',
      `aevalsrc='0.2*sin(2*PI*(220+55*floor(mod(t,4)))*t)|0.2*sin(2*PI*330*t)':s=48000:d=${seg + 5}`
    ],
    join(proyecto, MUSICA)
  ])
  return { proyecto, guion }
}

/**
 * El `recortes.json` del proyecto: unas transiciones y un estilo de subtítulos. Sin la clave `subtitulos`, como lo deja
 * la skill: `unir.py` los saca de la transcripción. Se escribe a mano y no con `POST /api/recortes`, que guarda
 * `subtitulos: []` («sin subtítulos») cuando la petición no los trae.
 */
function documento(clips: number, color: string, conCambios = false): RecortesDoc {
  const conTransicion = Array.from({ length: clips - 1 }, (_, i) => i + 1).filter((i) => i % CADA_TRANSICION === 0)
  const doc: RecortesDoc = {
    version: 2,
    clips: Object.fromEntries(
      conTransicion.map((i, k) => [`esc-${dos(i)}`, { transicion: TRANSICIONES[k % TRANSICIONES.length] }])
    ),
    subEstilo: { ...ESTILO, color },
    formato: 'vertical'
  }
  if (conCambios) {
    doc.textos = [{ ...TEXTO }]
    doc.audios = [
      {
        ...{ id: 'musica', nombre: 'Música', src: MUSICA, inicio: 0, fin: 0, en: 0, volumen: 0.3 },
        ...{ silencio: false, fadeIn: 1, fadeOut: 2, ducking: 0.5 }
      }
    ]
  }
  return doc
}

/** El clip del medio: el que cambia el recorte de `--cambios` (la mitad del video queda antes y la otra después). */
const delMedio = (clips: number) => `esc-${dos(Math.ceil(clips / 2))}`

/**
 * Los cambios de `--cambios`, en orden y cada uno sobre el anterior: lo que más se toca en el Editor. Cada uno cambia una
 * sola cosa; «Sin cambios» repite el último.
 */
const CAMBIOS: Cambio[] = [
  {
    nombre: 'Un recorte (clip del medio)',
    cambiar: (d, n) => {
      d.clips[delMedio(n)] = { ...d.clips[delMedio(n)], desde: 0.25 }
    }
  },
  {
    nombre: 'Una transición (otro tipo)',
    cambiar: (d) => {
      const [id] = Object.keys(d.clips).filter((k) => d.clips[k].transicion)
      d.clips[id].transicion = 'dissolve'
    }
  },
  { nombre: 'El estilo de los subtítulos', cambiar: (d) => Object.assign(d.subEstilo ?? {}, { color: OTRO_COLOR }) },
  { nombre: 'Un texto', cambiar: (d) => Object.assign(d.textos?.[0] ?? {}, { texto: 'Capítulo dos' }) },
  { nombre: 'El volumen de la música', cambiar: (d) => Object.assign(d.audios?.[0] ?? {}, { volumen: 0.5 }) },
  { nombre: 'Sin cambios', cambiar: () => {} }
]

/**
 * Whisper de mentira para una máquina sin el Python de Hermit: un «Python de Hermit» que es el del sistema (un enlace,
 * en `<carpeta>/appdata`, donde lo busca `hermit.py`) y un `transcribir-ajeno.py` que contesta el guion de cada clip
 * (`guion.json`, por la ruta del clip; `guardar` lo pone al día). Devuelve las variables para el proceso de la API, o
 * null en Windows, donde el Python no se puede enlazar así: ahí hace falta el de verdad.
 */
function whisperDeMentira(
  carpeta: string
): { env: NodeJS.ProcessEnv; guardar: (guion: Record<string, Segmento[]>) => void } | null {
  if (process.platform === 'win32') return null
  const python = spawnSync(rutaPython(), ['-c', 'import sys; print(sys.executable)'], {
    encoding: 'utf8'
  }).stdout?.trim()
  if (!python) return null
  const appdata = join(carpeta, 'appdata')
  const bin = join(appdata, 'youtube', 'piezas', 'python', 'medir-exportar', 'python', 'bin')
  mkdirSync(bin, { recursive: true })
  symlinkSync(python, join(bin, 'python3'))
  // La medida del encoder de esta computadora (`equipo.json`) va con ella: sin eso, codificaría siempre por software.
  const equipo = spawnSync(
    rutaPython(),
    ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(BASE)}); import hermit; print(hermit.MODELOS.parent)`],
    { encoding: 'utf8' }
  ).stdout?.trim()
  if (equipo && existsSync(join(equipo, 'equipo.json')))
    copyFileSync(join(equipo, 'equipo.json'), join(appdata, 'youtube', 'equipo.json'))
  const procesos = join(carpeta, 'procesos')
  mkdirSync(procesos)
  writeFileSync(
    join(procesos, 'transcribir-ajeno.py'),
    [
      '# El Whisper de `npm run medir-exportar` sin modelos: contesta al momento lo que dice el guion de cada clip.',
      'import json, sys',
      'pedido = json.load(sys.stdin)',
      'clip = pedido["files"][0].replace(".16k.wav", ".mp4")',
      'guion = json.load(open("guion.json", encoding="utf-8"))',
      'print(json.dumps({"idioma": "en", "segmentos": guion.get(clip, [])}))',
      ''
    ].join('\n')
  )
  return {
    env: { APPDATA: appdata, HERMIT_PROCESOS: procesos },
    guardar: (guion) => writeFileSync(join(procesos, 'guion.json'), JSON.stringify(guion))
  }
}

/** La meta de la Spec 21 para 2 min tras cambiar el estilo de los subtítulos: 5 veces menos que los 332 s de 21.A. */
const META_2M = 66

/** El encoder de video que usaría `unir.py` aquí (`encoder_para` de `hermit.py`, en vertical 1080p), con su tipo. */
function encoderDeVideo(env: NodeJS.ProcessEnv): string {
  const r = spawnSync(
    rutaPython(),
    [
      '-c',
      `import sys; sys.path.insert(0, ${JSON.stringify(BASE)}); import hermit; a = hermit.encoder_para(1080, 1920);` +
        ' print(a[1], "(hardware)" if hermit.es_hardware(a) else "(software)")'
    ],
    { encoding: 'utf8', env: { ...process.env, ...env } }
  )
  return r.status === 0 ? (r.stdout.trim().split('\n').at(-1) ?? '?') : '?'
}

/** El Python de Hermit que usaría `unir.py` (`python_hermit()` de `hermit.py`), o null si no hay. */
function pythonDeHermit(): string | null {
  const r = spawnSync(
    rutaPython(),
    [
      '-c',
      `import sys; sys.path.insert(0, ${JSON.stringify(BASE)}); from hermit import python_hermit; print(python_hermit())`
    ],
    { encoding: 'utf8' }
  )
  return r.status === 0 ? r.stdout.trim() : null
}

/** Exporta como el botón del Editor y espera a que acabe. Falla si el export falla: medir un error no sirve. */
async function exportar(base: string, proyecto: string): Promise<Medida> {
  const r = await fetch(`${base}/api/recortes/rearmar`, { method: 'POST', body: JSON.stringify({ proyecto }) })
  if (!r.ok) throw new Error(`rearmar: ${r.status} ${await r.text()}`)
  let e: EstadoRearme & { log?: string } = { estado: 'corriendo' }
  while (e.estado === 'corriendo') {
    await new Promise((listo) => setTimeout(listo, 500))
    e = await (await fetch(`${base}/api/recortes/estado?proyecto=${encodeURIComponent(proyecto)}`)).json()
  }
  if (e.estado !== 'listo') throw new Error(`El export acabó en «${e.estado}»:\n${e.log}`)
  // Sin MP4 anterior, `unir.py` lo nombra por la carpeta del proyecto (`nombreDelVideo` de `server/recortes/plan.ts`).
  const mp4 = join(proyecto, 'out', `${CARD}-${basename(proyecto)}.mp4`)
  return { ...(await revisar(mp4)), etapas: e.etapas ?? [], total: ((e.fin ?? 0) - (e.inicio ?? 0)) / 1000 }
}

/** Lo que es el MP4 (códec, tamaño, segundos y cuadros). Falla si no tiene los cuadros que pide su audio. */
async function revisar(mp4: string): Promise<{ video: string; mp4: string }> {
  const [codec, ancho, alto, tasa, cuadros] = (
    await ffprobe([
      ...['-select_streams', 'v:0', '-count_packets'],
      ...['-show_entries', 'stream=codec_name,width,height,r_frame_rate,nb_read_packets', '-of', 'csv=p=0:s=,', mp4]
    ])
  ).split(',')
  const audio = Number(
    await ffprobe(['-select_streams', 'a:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', mp4])
  )
  // Un montaje que se para antes de tiempo deja menos cuadros de los que pide el audio (#126): medir eso no sirve, y
  // codificar un cuadro fijo sale casi gratis.
  const [num, den] = tasa.split('/').map(Number)
  const esperados = (audio * num) / (den || 1)
  if (Math.abs(Number(cuadros) - esperados) > 2)
    throw new Error(`El video tiene ${cuadros} cuadros y su audio pide ${esperados.toFixed(1)}: el montaje falló`)
  return { video: `${codec} ${ancho}×${alto}, ${audio.toFixed(1)} s, ${cuadros} cuadros`, mp4 }
}

/**
 * `--equivalencia`: exporta lo mismo con `unir.py --sin-cache` (los argumentos que el servidor dejó en la primera línea de
 * `revision/rearmar.log`) y lo compara con el MP4 del export con caché. El de `--sin-cache` se guarda aparte (`limpio`):
 * en «Sin cambios» (`repetido`), el de antes es de lo mismo, y `--sin-cache` dos veces debe dar el mismo archivo.
 */
async function equivalencia(
  proyecto: string,
  medida: Medida,
  env: NodeJS.ProcessEnv,
  limpio: string,
  repetido: boolean
): Promise<Igualdad> {
  const conCache = join(proyecto, '..', `${basename(proyecto)}-con-cache.mp4`)
  copyFileSync(medida.mp4, conCache)
  const linea = readFileSync(join(proyecto, 'revision', 'rearmar.log'), 'utf8')
    .split('\n')[0]
    .split(' ')
  if (linea[0] !== 'unir.py') throw new Error(`No sé con qué argumentos se exportó: «${linea.join(' ')}»`)
  const unir = join(BASE, 'unir.py')
  await execFileP(rutaPython(), [...BANDERAS, unir, ...linea.slice(1), '--en', proyecto, '--sin-cache'], {
    env: { ...process.env, ...env },
    maxBuffer: 1 << 26
  })
  const cuadros = async (f: string) =>
    ffprobe([
      '-select_streams',
      'v:0',
      '-count_packets',
      '-show_entries',
      'stream=nb_read_packets',
      '-of',
      'csv=p=0',
      f
    ])
  const pcm = async (f: string) =>
    (await execFileP('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-f', 'md5', '-'])).stdout.trim()
  const md5 = (f: string) => createHash('md5').update(readFileSync(f)).digest('hex')
  // El PSNR de cada cuadro (`inf` si es idéntico); el peor es el que cuenta.
  const psnr = await execFileP(
    'ffmpeg',
    ['-v', 'error', '-i', conCache, '-i', medida.mp4, '-lavfi', '[0:v][1:v]psnr=stats_file=-', '-f', 'null', '-'],
    { maxBuffer: 1 << 28 }
  )
  const valores = [...psnr.stdout.matchAll(/psnr_avg:(\S+)/g)].map((m) => (m[1] === 'inf' ? Infinity : Number(m[1])))
  const peor = Math.min(...valores)
  const [a, b] = [await cuadros(conCache), await cuadros(medida.mp4)]
  const igual = md5(conCache) === md5(medida.mp4)
  const anterior = repetido && existsSync(limpio) ? md5(limpio) === md5(medida.mp4) : undefined
  copyFileSync(medida.mp4, limpio)
  return {
    cuadros: a === b ? `${a} = ${b}` : `${a} ≠ ${b}`,
    psnr: peor === Infinity ? 'idénticos' : `${peor.toFixed(2)} dB`,
    audio: (await pcm(conCache)) === (await pcm(medida.mp4)) ? 'mismo MD5' : 'distinto',
    archivo:
      (igual ? 'mismo archivo' : 'otro archivo') +
      (anterior === undefined
        ? ''
        : anterior
          ? '; `--sin-cache` dos veces, igual'
          : '; `--sin-cache` dos veces, distinto')
  }
}

/** La carga del sistema al acabar un export (Mac y Linux): con otros programas ocupando la CPU, la medida no vale. */
const carga = () =>
  process.platform === 'win32' ? '' : `, carga ${loadavg()[0].toFixed(1)} en ${availableParallelism()} núcleos`

const s = (n: number | undefined) => (n === undefined ? '—' : n < 10 ? `${n.toFixed(2)} s` : `${n.toFixed(1)} s`)

/** Los pasos de una medida, sumados por nombre (Whisper va uno por clip), en el orden en que pasaron. */
function porPaso(m: Medida): Map<string, number> {
  const pasos = new Map<string, number>()
  for (const e of m.etapas) pasos.set(e.nombre, (pasos.get(e.nombre) ?? 0) + e.seg)
  return pasos
}

function tabla(r: Resultado, whisper: string): string {
  const medidas = r.pasos.map((p) => porPaso(p.medida))
  const nombres = [...new Set(medidas.flatMap((m) => [...m.keys()]))]
  const frio = r.pasos[0].medida
  const nota = (n: string) => {
    if (n === 'Whisper') return `Whisper (${r.clips} clips${whisper === 'real' ? '' : ', simulado'})`
    if (n !== 'Subtítulos y textos') return n
    const con = frio.etapas.find((e) => e.nombre === n)?.detalle
    return con ? `${n} (${con})` : n
  }
  const fila = (titulo: string, celdas: string[]) => `| ${titulo} | ${celdas.join(' | ')} |`
  const iguales = r.pasos.some((p) => p.igualdad)
  return [
    `### ${r.etiqueta}: ${r.clips} clips, ${frio.video}`,
    '',
    fila(
      'Paso',
      r.pasos.map((p) => p.nombre)
    ),
    fila(
      '---',
      r.pasos.map(() => '---:')
    ),
    ...nombres.map((n) =>
      fila(
        nota(n),
        medidas.map((m) => s(m.get(n)))
      )
    ),
    fila(
      '**Total, de «Exportar» a listo**',
      r.pasos.map((p) => `**${s(p.medida.total)}**`)
    ),
    ...(iguales
      ? (['cuadros', 'psnr', 'audio', 'archivo'] as const).map((k) =>
          fila(
            { cuadros: 'Cuadros, con caché = sin ella', psnr: 'Peor PSNR', audio: 'Audio', archivo: 'Archivo' }[k],
            r.pasos.map((p) => p.igualdad?.[k] ?? '—')
          )
        )
      : [])
  ].join('\n')
}

if (process.argv[2] === '--servir') {
  // El proceso que atiende, con las variables del Whisper de mentira si las hay.
  const { base } = await servirEditor(process.argv[3])
  process.send?.({ base })
} else {
  if (spawnSync('ffmpeg', ['-version']).error || spawnSync('ffprobe', ['-version']).error) {
    console.error('Hace falta FFmpeg (ffmpeg y ffprobe en el PATH) para hacer los clips de prueba.')
    process.exit(1)
  }
  const pedidos = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const largos = (pedidos.length ? pedidos : ['30s', '1m', '2m', '5m', '10m']).map((e) => ({
    etiqueta: e,
    seg: largoDe(e)
  }))
  const conFlite = / flite /.test(spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout ?? '')
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-medir-exportar-'))
  const trabajo = join(carpeta, 'trabajo')
  const guion: Record<string, Segmento[]> = {}
  let hijo: ChildProcess | undefined
  try {
    const real = pythonDeHermit()
    const mentira = real ? null : whisperDeMentira(carpeta)
    if (!real && !mentira)
      throw new Error('Sin el Python de Hermit, en Windows no se puede medir: instálalo desde Hermit (Requisitos).')
    const whisper = real ? 'real' : 'simulado'
    console.log(
      `${process.platform}, ${cpus()[0]?.model ?? '?'} × ${availableParallelism()}, Node ${process.version}\n` +
        `Whisper ${real ? `de verdad (${real})` : 'simulado: no hay Python de Hermit; ese paso no mide a Whisper'}. ` +
        `Voz de prueba: ${conFlite ? 'flite' : 'tono a ritmo de sílabas (este FFmpeg no trae flite)'}. ` +
        `Imagen: ${process.argv.includes('--ruido') ? 'con grano' : 'patrón de prueba limpio'}. ` +
        `Encoder de video: ${encoderDeVideo(mentira?.env ?? {})}.\n`
    )
    mkdirSync(join(trabajo, CARD), { recursive: true })
    const api = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), '--servir', trabajo], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      env: { ...process.env, ...mentira?.env }
    })
    hijo = api
    const base = await new Promise<string>((listo, fallo) => {
      api.on('message', (m: { base?: string }) => m.base && listo(m.base))
      api.once('exit', (codigo) => fallo(new Error(`La API de medida salió con ${codigo}`)))
    })

    const conCambios = process.argv.includes('--cambios')
    const comparar = conCambios && process.argv.includes('--equivalencia')
    const cambios: Cambio[] = conCambios
      ? CAMBIOS
      : [
          { nombre: 'Tras cambiar un color', cambiar: (d) => Object.assign(d.subEstilo ?? {}, { color: OTRO_COLOR }) },
          { nombre: 'Sin cambios', cambiar: () => {} }
        ]
    const resultados: Resultado[] = []
    for (const { etiqueta, seg } of largos) {
      const t0 = performance.now()
      const p = await hacerProyecto(trabajo, etiqueta, seg, conFlite, process.argv.includes('--ruido'))
      for (const [clip, segs] of Object.entries(p.guion)) guion[join(p.proyecto, 'clips', `${clip}.mp4`)] = segs
      mentira?.guardar(guion)
      const clips = Object.keys(p.guion).length
      console.log(`${etiqueta}: ${clips} clips hechos en ${((performance.now() - t0) / 1000).toFixed(1)} s`)
      const doc = documento(clips, ESTILO.color, conCambios)
      const guardarDoc = () => guardar(join(p.proyecto, 'recortes.json'), JSON.stringify(doc, null, 1))
      const limpio = join(p.proyecto, '..', `${basename(p.proyecto)}-sin-cache.mp4`)
      const pasos: Paso[] = []
      for (const [k, cambio] of [{ nombre: 'En frío', cambiar: () => {} }, ...cambios].entries()) {
        cambio.cambiar(doc, clips)
        if (k === 0 || cambio.nombre !== 'Sin cambios') guardarDoc()
        const medida = await exportar(base, p.proyecto)
        console.log(`  ${cambio.nombre.toLowerCase()}: ${s(medida.total)}${carga()}`)
        const repetido = k > 0 && cambio.nombre === 'Sin cambios'
        const igualdad = comparar
          ? await equivalencia(p.proyecto, medida, mentira?.env ?? {}, limpio, repetido)
          : undefined
        if (igualdad) console.log(`    contra --sin-cache: ${Object.values(igualdad).join(', ')}`)
        pasos.push({ nombre: cambio.nombre, medida, igualdad })
      }
      const r = { etiqueta, clips, pasos }
      resultados.push(r)
      console.log(`\n${tabla(r, whisper)}\n`)
      // Lo de cada largo ocupa gigas en los largos: se borra al acabar, salvo `--conservar`.
      if (!process.argv.includes('--conservar')) rmSync(p.proyecto, { recursive: true, force: true })
    }
    console.log('## Todos los largos\n')
    const titulos = resultados[0]?.pasos.map((p) => p.nombre) ?? []
    console.log(
      [
        `| Largo | Clips | Video | ${titulos.join(' | ')} |`,
        `| --- | ---: | --- | ${titulos.map(() => '---:').join(' | ')} |`,
        ...resultados.map(
          (r) =>
            `| ${r.etiqueta} | ${r.clips} | ${r.pasos[0].medida.video} | ${r.pasos.map((p) => s(p.medida.total)).join(' | ')} |`
        )
      ].join('\n')
    )
    console.log('')
    for (const r of resultados) console.log(`${tabla(r, whisper)}\n`)
    // La meta de la Spec 21: 2 min, tras cambiar solo el estilo de los subtítulos.
    const color = resultados
      .find((r) => r.etiqueta === '2m')
      ?.pasos.find((p) => p.nombre === 'Tras cambiar un color' || p.nombre === 'El estilo de los subtítulos')
    if (color)
      console.log(
        `Meta de la Spec 21 (2 min, el estilo de los subtítulos, ${META_2M} s o menos): ${s(color.medida.total)}, ` +
          `${color.medida.total <= META_2M ? 'cumple' : 'no cumple'}${carga()}.`
      )
  } finally {
    hijo?.kill()
    if (process.argv.includes('--conservar')) console.log(`\nLos proyectos siguen en ${carpeta}`)
    else rmSync(carpeta, { recursive: true, force: true })
  }
}
