// Pone la portada como primer fotograma de un vídeo vertical: es lo que TikTok, Reels y Shorts enseñan de portada y en
// la cuadrícula del perfil. Cómo se hace la imagen: PORTADA.md de video-base.
const USO = `
Uso:
  node portada.mjs <video.mp4> <portada.png>

Añade la imagen como un solo fotograma delante del vídeo (y el audio se corre ese fotograma, para que no se desfase), en
el mismo archivo. La imagen se ajusta al tamaño del vídeo cubriéndolo: lo que sobra de los lados se recorta. Un vídeo que
ya tenía portada (lo marca en sus metadatos) cambia la suya: correrlo dos veces no suma dos.
`
import { mkdtempSync, openSync, readSync, closeSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ffmpeg, opciones, probar, uso } from './ffmpeg.mjs'

// El encoder de video de esta computadora (el de hardware si ganó la medida): `encoderArgs` de equipo.cjs.
const equipo = createRequire(import.meta.url)('./equipo.cjs')

const MARCA = 'hermit-portada'
// Los presets de x264 y x265, del más usado al menos: el que da las mismas cabeceras que el vídeo es el suyo.
const PRESETS = ['medium', 'slow', 'slower', 'fast', 'veryslow', 'faster', 'veryfast', 'superfast', 'ultrafast']
// El tipo de NAL de un SEI (prefijo) en HEVC: información que el decodificador no necesita.
const SEI = 39

const o = opciones()
uso(o, 2, USO)
const video = resolve(o._[0])
const imagen = resolve(o._[1])

const info = probar(video)
const v = info.streams.find((s) => s.codec_type === 'video')
const a = info.streams.find((s) => s.codec_type === 'audio')
if (!v) throw new Error(`${video} no tiene vídeo.`)
const { width: W, height: H } = v
const [fn, fd] = v.r_frame_rate.split('/').map(Number)
const fps = `${fn}/${fd}`
const yaTenia = info.format.tags?.comment === MARCA
// Las muestras de audio que dura un fotograma: el silencio que se pone delante (y el que se quita si ya tenía portada).
const muestras = a ? Math.round((Number(a.sample_rate) * fd) / fn) : 0

const img = probar(imagen).streams[0]
const escala = Math.max(W / img.width, H / img.height)
const sobra = [Math.round(img.width * escala) - W, Math.round(img.height * escala) - H]

/**
 * Las cabeceras del vídeo (`extradata`) que deciden si dos trozos se pueden pegar: las que lee el decodificador (en HEVC,
 * VPS, SPS y PPS). x265 mete ahí además un SEI con sus ajustes en texto, y entre ellos los hilos que usó
 * (`frame-threads`, `numa-pools`). Eso no cambia cómo se decodifica, pero sí de una compu a otra: comparado con lo demás,
 * ningún preset salía igual y el vídeo se recodificaba entero.
 */
function cabeceras(archivo) {
  const volcado = probar(archivo, ['-select_streams', 'v', '-show_data']).streams[0]?.extradata ?? ''
  // Cada línea del volcado: la posición, 16 bytes en hexadecimal y los mismos en texto.
  const hex = volcado.split('\n').map((l) => l.slice(10, 50).replaceAll(' ', '')).join('')
  if (v.codec_name !== 'hevc') return hex
  // hvcC: 22 bytes con el perfil, cuántas listas hay y, en cada una, el tipo, cuántas cabeceras y cada una con su largo.
  const datos = Buffer.from(hex, 'hex')
  const partes = [datos.toString('hex', 0, 22)]
  for (let i = 23; i < datos.length; ) {
    const tipo = datos[i] & 0x3f
    const cuantas = datos.readUInt16BE(i + 1)
    i += 3
    for (let k = 0; k < cuantas; k++) {
      const fin = i + 2 + datos.readUInt16BE(i)
      if (tipo !== SEI) partes.push(`${tipo}:${datos.toString('hex', i + 2, fin)}`)
      i = fin
    }
  }
  return partes.join(' ')
}

/** Los ajustes que libx264 o libx265 dejaron escritos al principio del vídeo (`options: …`), o '' si no hay. */
function ajustesDelEncoder() {
  const buf = Buffer.alloc(2_000_000)
  const f = openSync(video, 'r')
  readSync(f, buf, 0, buf.length, 0)
  closeSync(f)
  const firma = v.codec_name === 'hevc' ? /x265 \(build .*?options: ([ -~]*)/s : /x264 - core .*?options: ([ -~]*)/s
  return firma.exec(buf.toString('latin1'))?.[1] ?? ''
}

/** La calidad del vídeo, como la escribió su encoder: su crf, o '' si fue por otra cosa (una tasa). */
const crfDe = (ajustes) => (/\brc=crf\b/.test(ajustes) && /\bcrf=([\d.]+)/.exec(ajustes)?.[1]) || ''

/**
 * Sin recodificar el vídeo: se codifica solo el fotograma de la portada con el mismo encoder (libx264 para H.264,
 * libx265 para HEVC) y los mismos ajustes que el vídeo (su crf, que el encoder deja escrito en el archivo, y el preset
 * cuyas cabeceras salen idénticas), y se pega delante; el audio se copia corrido un fotograma. Así el vídeo no pasa por
 * una segunda compresión y tarda un segundo en vez de recodificarlo entero. En un vídeo del explicativo, los 2451
 * fotogramas y el audio salieron idénticos. Devuelve '' si salió y, si no se puede (otro códec, otros ajustes, una
 * portada de antes que sí recodificó), por qué: entonces se recodifica.
 */
function sinRecodificar(salida, dir) {
  const hevc = v.codec_name === 'hevc'
  if (v.codec_name !== 'h264' && !hevc) return `el vídeo es ${v.codec_name}, no H.264 ni HEVC`
  const crf = crfDe(ajustesDelEncoder())
  if (!crf) return 'el vídeo no dice con qué crf se hizo (otro encoder, o una tasa)'
  const llaves = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=flags', '-of', 'csv=p=0', '-read_intervals', '%+#2', video], { encoding: 'utf8' })
    .stdout.trim().split(/\s+/)
  // Una portada puesta así es su propio fotograma clave y el vídeo sigue con otro: se quita sin recodificar.
  if (yaTenia && !llaves[1]?.startsWith('K')) return 'la portada que ya tenía no se puede quitar aparte'

  const portada = join(dir, 'portada.mp4')
  // El color, como el del vídeo: la imagen se pasa a YUV con su matriz y su rango, y lleva sus mismas etiquetas (un PNG
  // trae las suyas, que ganan a -color_primaries y -color_trc: por eso van en setparams).
  const sabido = (x) => x && x !== 'unknown' && x !== 'unspecified'
  const matriz = { bt709: 'bt709', bt470bg: 'bt470', smpte170m: 'smpte170m', bt2020nc: 'bt2020' }[v.color_space]
  const escalar = `scale=${W}:${H}:force_original_aspect_ratio=increase${matriz ? `:out_color_matrix=${matriz}` : ''}` +
    `${sabido(v.color_range) ? `:out_range=${v.color_range}` : ''}`
  const etiquetas = [['color_primaries', v.color_primaries], ['color_trc', v.color_transfer], ['colorspace', v.color_space], ['range', v.color_range]]
    .filter(([, x]) => sabido(x)).map(([k, x]) => `${k}=${x}`).join(':')
  const color = [['-color_range', v.color_range], ['-colorspace', v.color_space], ['-color_primaries', v.color_primaries],
    ['-color_trc', v.color_transfer], ['-chroma_sample_location', hevc ? '' : v.chroma_location]].filter(([, x]) => sabido(x)).flat()
  const objetivo = cabeceras(video)
  // Dónde va el color en el vídeo (`chroma_location`): el PNG trae el suyo y gana a -chroma_sample_location, así que se
  // le dice a x264 directo. Sin esto las cabeceras no salían iguales con ningún preset (el render de Remotion lo marca
  // `center`) y el vídeo se recodificaba entero.
  const chromaloc = { left: 0, center: 1, topleft: 2, top: 3, bottomleft: 4, bottom: 5 }[v.chroma_location]
  // x265 solo escribe dónde va el color si se le dice (por eso tampoco lleva -chroma_sample_location), y ffprobe da
  // `left` también cuando no está: se prueba sin y con.
  const variantes = hevc
    ? ['log-level=error', ...(chromaloc === undefined ? [] : [`log-level=error:chromaloc=${chromaloc}`])].map((x) => [
        '-x265-params',
        x
      ])
    : [chromaloc === undefined ? [] : ['-x264-params', `chromaloc=${chromaloc}`]]
  // HEVC en MP4 se etiqueta hvc1 para que lo abran los teléfonos; el trozo de la portada lleva la del vídeo.
  const etiqueta = v.codec_tag_string === 'hvc1' ? ['-tag:v', 'hvc1'] : []
  // x265 calcula el tiempo de decodificación (dts) del primer fotograma con un dato que solo conoce al recibir el tercero.
  // Con uno solo queda sin iniciar y a veces trae basura: FFmpeg 9 no deja guardarlo («pts/dts pair unsupported») y uno
  // anterior lo guarda y descoloca el vídeo entero. En un fotograma suelto, el dts es su propio pts. (Van los
  // dos: si `setts` recibe solo el dts, pone en el pts el dts que entró, o sea, la basura).
  const tiempos = hevc ? ['-bsf:v', 'setts=pts=PTS:dts=PTS'] : []
  const preset = PRESETS.flatMap((p) => variantes.map((propios) => [p, propios])).find(([p, propios]) => {
    ffmpeg(['-v', 'error', '-framerate', fps, '-i', imagen,
      '-vf', `${escalar},crop=${W}:${H},setsar=${(v.sample_aspect_ratio ?? '1:1').replace(':', '/')},format=${v.pix_fmt}` +
        (etiquetas ? `,setparams=${etiquetas}` : ''),
      '-frames:v', '1', '-c:v', hevc ? 'libx265' : 'libx264', '-preset', p, '-crf', crf, ...propios, ...etiqueta,
      '-pix_fmt', v.pix_fmt, ...color, '-r', fps, ...tiempos,
      '-video_track_timescale', v.time_base.split('/')[1], portada])
    return cabeceras(portada) === objetivo
  })
  if (!preset) return `ningún preset de ${hevc ? 'libx265' : 'libx264'} da las cabeceras del vídeo`

  const resto = join(dir, 'resto.mp4')
  ffmpeg(['-v', 'error', '-i', video, '-map', '0:v', '-c', 'copy', ...(yaTenia ? ['-bsf:v', 'noise=drop=eq(n\\,0)'] : []), resto])
  const lista = join(dir, 'lista.txt')
  writeFileSync(lista, `file '${portada.replaceAll('\\', '/')}'\nfile '${resto.replaceAll('\\', '/')}'\n`)
  const unido = join(dir, 'unido.mp4')
  ffmpeg(['-v', 'error', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', unido])
  // El audio ya venía corrido si tenía portada; si no, se corre un fotograma (sin recodificarlo).
  ffmpeg(['-v', 'error', '-i', unido, ...(a && !yaTenia ? ['-itsoffset', (fd / fn).toFixed(6)] : []), '-i', video,
    '-map', '0:v', ...(a ? ['-map', '1:a'] : []), '-c', 'copy', '-metadata', `comment=${MARCA}`, '-movflags', '+faststart', salida])
  const hecho = probar(salida).streams.find((s) => s.codec_type === 'video')
  const cuadros = Number(v.nb_frames) + (yaTenia ? 0 : 1)
  return Number(hecho.nb_frames) === cuadros ? '' : `al pegarla salieron ${hecho.nb_frames} fotogramas y no ${cuadros}`
}

/**
 * Recodifica el vídeo entero con la portada delante, cuando no se puede sin recodificar. Con el mismo códec que el
 * vídeo: un HEVC sigue en HEVC (libx265, con su crf si lo dejó escrito; si no, uno que da lo mismo que el crf 16 de
 * x264). Lo demás, con el encoder de esta computadora a crf 16.
 */
async function recodificar(salida) {
  const codificar =
    v.codec_name === 'hevc'
      ? ['-c:v', 'libx265', '-crf', crfDe(ajustesDelEncoder()) || '20', '-preset', 'medium', '-pix_fmt', 'yuv420p',
          '-x265-params', 'log-level=error', '-tag:v', 'hvc1']
      : await equipo.encoderArgs(16)
  // La portada, en bt709 de rango limitado como el vídeo: con la matriz por defecto (bt601) los colores salen corridos.
  const filtros = [
    `[1:v]scale=${W}:${H}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop=${W}:${H},setsar=1,format=yuv420p,trim=end_frame=1[p]`,
    `[0:v]${yaTenia ? 'trim=start_frame=1,setpts=PTS-STARTPTS,' : ''}setsar=1,format=yuv420p[v]`,
    `[p][v]concat=n=2:v=1:a=0[vo]`
  ]
  if (a) filtros.push(`[0:a]${yaTenia ? `atrim=start_sample=${muestras},asetpts=PTS-STARTPTS,` : ''}adelay=delays=${muestras}S:all=1[ao]`)
  ffmpeg([
    '-v', 'error',
    '-i', video,
    '-framerate', fps, '-i', imagen,
    '-filter_complex', filtros.join(';'),
    '-map', '[vo]', ...(a ? ['-map', '[ao]'] : []),
    ...codificar, '-r', fps,
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    ...(a ? ['-c:a', 'aac', '-b:a', '320k', '-ar', a.sample_rate, '-ac', String(a.channels)] : []),
    '-metadata', `comment=${MARCA}`,
    '-movflags', '+faststart',
    salida
  ])
}

const tmp = video.replace(/\.mp4$/i, '') + '.portada-tmp.mp4'
const dir = mkdtempSync(join(tmpdir(), 'portada-'))
let como = 'sin recodificar el vídeo'
try {
  let motivo
  try {
    motivo = sinRecodificar(tmp, dir)
  } catch (e) {
    motivo = String(e.message).trim().split(/\s*\n\s*/).join(' ')
  }
  if (motivo) {
    console.error(`Recodifico el vídeo entero: ${motivo}.`)
    como = 'recodificando el vídeo'
    await recodificar(tmp)
  }
  try {
    renameSync(tmp, video)
  } catch (err) {
    if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw err
    // Hermit tiene el vídeo abierto (lo sirve al panel): Windows no deja reemplazarlo, pero sí apartarlo y borrarlo.
    const viejo = `${tmp}.viejo`
    renameSync(video, viejo)
    renameSync(tmp, video)
    rmSync(viejo, { force: true })
  }
} finally {
  rmSync(tmp, { force: true })
  rmSync(dir, { recursive: true, force: true })
}
const recorte = sobra[0] > 2 ? `; se recortaron ${sobra[0]} px de ancho` : sobra[1] > 2 ? `; se recortaron ${sobra[1]} px de alto` : ''
console.log(`${yaTenia ? 'Portada cambiada' : 'Portada puesta'} en ${video}, ${como} (${W}×${H}${recorte})`)
