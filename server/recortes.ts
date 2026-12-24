/**
 * El editor de recortes de los videos de clips (frutinovela y los estilos con `clips: true`): cada `clips/esc-NN.mp4`
 * se puede recortar por dentro —`desde` para quitar el ruido del arranque, `hasta` para fijar el final, `quita`
 * para eliminar pedazos del medio, `cortes` para partirlo en bloques con su propia transición— y unirse con
 * una transición por borde. Los ajustes viven en `recortes.json` de la carpeta del proyecto y `unir.py` los aplica
 * al rearmar. Vive en la pestaña Video del hilo (`Editor.tsx` → `RecortesClip.tsx`), donde la línea de tiempo es la
 * de siempre. Rutas:
 *
 *   GET  /api/recortes?sesion=<id> | ?ruta=<video>   → los clips del proyecto, sus duraciones y lo guardado
 *   POST /api/recortes            {sesion|ruta, recortes, huella?} → guarda recortes.json (409 si cambió desde `huella`)
 *   POST /api/recortes/rearmar    {sesion|ruta, formato?, exportar?, soloAudio?, audioId?} → lanza `unir.py` en
 *                                 segundo plano y devuelve al momento; con `soloAudio` ('wav' | 'm4a') exporta solo el
 *                                 audio (Spec 15.L): la mezcla entera o, con `audioId`, ese audio de la línea
 *   POST /api/recortes/cancelar   {sesion|ruta}             → para el export en curso (todo su árbol de programas)
 *   GET  /api/recortes/estado?sesion=<id> | ?ruta=<video>  → cómo va el rearme (y el final de su registro)
 *   GET  /api/recortes/reves?…&src=&desde=&hasta=&velocidad=  → un bloque del sonido de un clip al revés, para la vista
 *                                 previa (`server/sonido-reves.ts`)
 *   POST /api/recortes/nuevo      {cardId, nombre?, formato?} → {id, proyecto}: un proyecto vacío (abajo)
 *
 * Varios MP4 terminados en una carpeta (los de «Clips», issue 351): cada uno es su propio proyecto, en
 * `editor/<nombre del MP4>/` (`videosSueltos`), con su edición, su copia sin editar, su portada y su export. Todas las
 * rutas dicen cuál con `video` (o con su MP4 en `ruta`); sin decirlo, el GET abre el primero y trae `videos`, y las demás
 * responden 409 con los nombres. Lo editado cuando la carpeta era un solo proyecto se reparte una vez (`repartir`).
 *
 * Las fuentes declaradas (Spec 15.H): `recortes.json` puede nombrar en `fuentes` videos e imágenes del proyecto que van
 * en la pista principal, detrás de los que se descubren (`fuentesDeProyecto`). Un proyecto que tiene la clave se abre
 * aunque no tenga ninguno: es el proyecto vacío que crea `POST /api/recortes/nuevo` para una card de video, con su hilo
 * y su carpeta, sin mandarle nada al agente. La acción `addMedia` del agente añade videos, imágenes y audios: aquí se
 * comprueba que el archivo está dentro del proyecto, se guarda su ruta relativa y se mide. El MP4 que exporta un
 * proyecto armado solo con ellas no es una fuente suya (`armadoAMano`, issue 344).
 *
 * El panel Medios (`server/biblioteca-medios.ts`): `GET /api/recortes/sonidos` (el catálogo), `GET
 * /api/recortes/sonido?id=` (uno, para escucharlo), `POST /api/recortes/medio {…, origen, id}` (copia música o un sonido
 * a `audio/` del proyecto; con `origen: 'imagen'`, una foto de «Mis imágenes» a `imagenes/`, Spec 15.I) y `POST
 * /api/recortes/importar?…&nombre=` (un audio, un video o una foto de la computadora, cuerpo crudo → `MedioImportado`).
 * `GET /api/recortes?…&abrir=1`, la primera lectura al abrir el proyecto, borra las copias que ya nadie usa. Las que manda
 * «Usar en video» (`/api/recortes/enviadas*`, `server/recortes/usar-en-video.ts`) se quedan hasta que se quitan.
 *
 * La portada (Spec 15.B.1, `skills/video-base/PORTADA.md`): el GET trae `portada` (si hay, su dirección con versión, y si
 * el video es vertical). `GET /api/recortes/portada?…` la sirve; `POST /api/recortes/portada?…` (una imagen, cuerpo
 * crudo) la cambia, escalada y recortada a su tamaño, en el archivo que lee `unir.py` y con la de antes a la Papelera; y
 * `POST /api/recortes/portada/deshacer {sesion|ruta|proyecto}` la devuelve. El agente la cambia con la acción `setCover`.
 *
 * Desde un cuadro del video (15.B.2): `GET /api/recortes/portada/ajustes?…` (lo de `portada.json`, el largo de la línea
 * de tiempo y sus cuadros por segundo), `GET /api/recortes/portada/cuadro?…&t=` (el cuadro del clip bajo el cabezal, al
 * tamaño de la portada), `GET /api/recortes/portada/fuente?…` (la letra del estilo) y `POST /api/recortes/portada/aplicar
 * {…, ajustes}`, que la dibuja con `portada_sin_ia.mjs` (la misma página de la vista previa, `portada_html.mjs`) y la
 * cambia como una importada: la de antes a la Papelera, con «Deshacer», que también devuelve el `portada.json` de antes.
 *
 * La voz generada (Spec 15.D, `skills/video-base/scripts/voz_tts.py`): el GET trae `voces` (el elenco y las líneas de
 * cada escena con TTS) y `vozEnMp4` (lo que suena en cada `revision/esc-NN-voz.mp4`, línea por línea). `POST
 * /api/recortes/voz {…, voces}` guarda `voces/*.json`; `POST /api/recortes/voz/regenerar {…, clip, indice}` regenera
 * esa línea sola (`voz_tts.py linea`) y vuelve a armar el MP4 de su escena, nunca mientras se exporta (409), y `GET
 * /api/recortes/voz/estado?…` dice cómo va. El agente usa `setVoiceLine` y `regenVoiceLine`.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { mensaje } from '../shared/errores.ts'
import { type EfectoEncima, normalizarEfectos } from '../shared/efectos.ts'
import { dos } from '../shared/formato.ts'
import { createHash, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { copyFile, readFile, rm, utimes } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { finished, pipeline } from 'node:stream/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path'
import { z } from 'zod'
import type { Card, ServerPush } from '../shared/types.ts'
import { bytes, cuerpo, ErrorHttp, json } from './http.ts'
import { aLaPapelera, guardar } from './disco.ts'
import { enPiezas, finalDe, folderOf, imagenPieza, servir } from './etapas.ts'
import { BANDERAS } from './requisitos.ts'
import { SKILLS } from './skills.ts'
import type { Sessions } from './sessions.ts'
import { usarEnVideoApi } from './recortes/usar-en-video.ts'
import {
  ajusteBase,
  ajustesDeGanancia,
  type CambioDeCapa,
  calcularPosiciones,
  cambioDeCapa,
  huellaDeCapa,
  fuenteEn,
  limpiarAjuste,
  leerEscenaDistinta,
  leerLineaUnir,
  leerMotivo,
  normalizarAudios,
  normalizarAudioPistas,
  normalizarEstadoPista,
  normalizarEstiloSubtitulo,
  normalizarExport,
  normalizarSoloAudio,
  argsSoloAudio,
  salidaDeAudio,
  type PedidoAudio,
  normalizarFormato,
  largoDelProyecto,
  normalizarFuentes,
  normalizarImagenes,
  normalizarOrden,
  normalizarRecortes,
  normalizarSubtitulos,
  normalizarTextos,
  nombraClip,
  proyectarSubtitulos,
  type RangoVoz,
  renombrarClip,
  rutaDeFuente,
  type SegmentoVoz,
  segmentosDeVoz,
  serializarRecortes,
  sinExportPropio,
  soloDelClip,
  subtitulosAGuardar,
  subtitulosDeClips,
  subtitulosGuardados,
  type AjusteClip,
  type ClipRecorte,
  type CropClip,
  duracionesDe,
  type EstadoPista,
  type EstadoPistaAudio,
  type EscenaDistinta,
  type EstadoRearme,
  type EstiloSubtitulo,
  type EtapaRearme,
  type ExportPreset,
  type FormatoVideo,
  type FuenteDeclarada,
  type LineaEnMp4,
  lineasDeVoz,
  type ImagenEncima,
  type OverlayTexto,
  type PistaAudio,
  cajasDePiezas,
  lugarDe,
  noCabeLaFila,
  piezasConSaltos,
  piezasDeTexto,
  type RecortesDoc,
  type ResultadoPosiciones,
  type SubtituloItem,
  TIPOS_EDITABLES,
  textoConSaltos,
  type TipoCapa,
  type TipoFuente,
  tipoDePieza,
  type VocesProyecto,
  vocesDelElenco,
  videoQueNombra
} from '../shared/recortes.ts'
// @ts-expect-error: un script de la skill, sin tipos (los de abajo, `ModuloPortada`)
import * as moduloPortada from '../skills/video-base/scripts/portada_html.mjs'
import {
  aplicarAccionTimeline,
  fuentesDelDoc,
  type AccionTimeline,
  type PedidoRender
} from '../shared/recortes-acciones.ts'
import { SEGUNDOS_VIDEO } from '../shared/imagen-video.ts'
import { esDeVideo } from '../shared/types.ts'
import { permite } from './permisos.ts'
import { carpetaDePieza } from './carpeta-de-pieza.ts'
import { servirOnda } from './motor.ts'
import {
  archivoDeSonido,
  catalogoSonidos,
  conNombresDeCopias,
  copiarAlProyecto,
  copiarImagenAlProyecto,
  esCopia,
  importarMedio,
  limpiarCopias
} from './biblioteca-medios.ts'
import { archivoDePista, listaPistas } from './video-de-imagen.ts'
import { duracion, duracionDelVideo, fila, rutaPython, tamanoDelVideo } from './medios.ts'
import { indicesDe, servirHoja } from './tiras.ts'
import { proxiesApi } from './proxies.ts'
import { servirReves } from './sonido-reves.ts'

type Estado = EstadoRearme
type Clip = ClipRecorte

/*
 * Los cuerpos de las rutas del Editor, con esquema y tope como pide la Spec 5 (`cuerpo(req, esquema)`). El esquema dice
 * la forma; lo demás de cada campo lo comprueba su ruta, como antes.
 */
const DONDE = {
  sesion: z.string().optional(),
  ruta: z.string().optional(),
  proyecto: z.string().optional(),
  /** Cuál de los videos de una carpeta con varios MP4 terminados (`videosSueltos`). */
  video: z.string().optional()
}
type Donde = z.output<z.ZodObject<typeof DONDE>>
const PedidoPortada = z.object({ ...DONDE, ajustes: z.unknown().optional() })
const PedidoVoz = z.object({
  ...DONDE,
  voces: z.unknown().optional(),
  clip: z.unknown().optional(),
  indice: z.unknown().optional(),
  huella: z.string().optional()
})
const PedidoNuevo = z.object({
  cardId: z.string().optional(),
  nombre: z.unknown().optional(),
  formato: z.unknown().optional()
})
const PedidoHilo = z.object({ ruta: z.string().optional(), cardId: z.string().optional() })
const OBJETO = z.record(z.string(), z.unknown())
/** Guardar, las acciones del agente, un medio de la biblioteca, «Auto», «Rearmar» y «Cancelar». */
const PedidoEditor = z.object({
  ...DONDE,
  cardId: z.string().optional(),
  recortes: OBJETO.optional(),
  origen: z.string().optional(),
  id: z.string().optional(),
  formato: z.unknown().optional(),
  exportar: z.unknown().optional(),
  soloAudio: z.unknown().optional(),
  audioId: z.unknown().optional(),
  accion: OBJETO.nullish(),
  acciones: z.array(OBJETO).nullish()
})
/**
 * Guardar pide `recortes`: sin él se escribiría un proyecto vacío encima del bueno. Dentro cabe cualquier campo, de una
 * versión vieja o de una que aún no existe: las funciones `normalizar…` guardan lo que conocen y dejan fuera lo demás.
 */
const PedidoGuardar = PedidoEditor.extend({ recortes: OBJETO, huella: z.string().optional() })
/** El tope de lo que guarda el Editor: un video de horas, con sus subtítulos línea a línea, son pocos MB. */
const MAX_EDITOR = 16 * 1024 * 1024

/**
 * Un export en curso: el programa que corre ahora (`final.py` o `unir.py`), si se pidió cancelarlo y si ya acabó
 * (`cerrado`: solo falta cerrar su registro y guardar su estado final; ya no se puede cancelar).
 */
type Exportacion = { proc?: ChildProcess; cancelado: boolean; cerrado: boolean }

/** El export en curso por proyecto: si el servidor se reinicia, el estado guardado queda «interrumpido». */
const corriendo = new Map<string, Exportacion>()

/**
 * Lo del último export de cada proyecto que el disco no dejó escribir (lleno, sin permiso): su `estado`, o el final de su
 * `registro` con el motivo. Así el Editor sabe cómo acabó aunque no esté en `revision/`.
 */
const sinEscribir = new Map<string, { estado?: Estado; registro?: string }>()

/**
 * Los programas del export corren en su propio grupo (`detached` fuera de Windows): `final.py` o `unir.py` y todo lo que
 * lanzan (FFmpeg, Node). Así «Cancelar» los para todos a la vez, como `matarArbol` de `rpc-lineas.ts`, que en Mac y
 * Linux solo para al primero. Sin esperar nada en el hilo del servidor.
 */
const APARTE = process.platform !== 'win32'

/**
 * Para el árbol entero de un export. En Windows, `taskkill /T /F`. En Mac y Linux, SIGTERM al grupo (FFmpeg y Node
 * acaban limpios, y Remotion cierra su Chrome) y, si a los 3 s algo sigue, SIGKILL.
 */
function pararExport(e: Exportacion) {
  const pid = e.proc?.pid
  if (!pid) return
  if (!APARTE) {
    spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () =>
      e.proc?.kill()
    )
    return
  }
  const grupo = (senal: NodeJS.Signals) => {
    try {
      process.kill(-pid, senal)
    } catch {
      // El grupo ya no existe: todo acabó.
    }
  }
  grupo('SIGTERM')
  setTimeout(() => {
    if (!e.cerrado) grupo('SIGKILL')
  }, 3000).unref()
}

/** Lo que falta del export, de una línea de `unir.py`: `HERMIT_RESTA: <s>`, o `-` (null) cuando ya no lo puede medir. */
function leerResta(linea: string): number | null | undefined {
  const m = /^HERMIT_RESTA:\s*(\d+|-)\s*$/.exec(linea.trim())
  if (!m) return undefined
  return m[1] === '-' ? null : Number(m[1])
}

/** La carpeta del proyecto de un video: la de `out/` un nivel arriba, o la del propio video. */
const proyectoDe = (video: string) => {
  let dir = dirname(video)
  if (basename(dir) === 'redes' && basename(dirname(dir)) === 'out') dir = dirname(dir)
  return basename(dir).toLowerCase() === 'out' ? dirname(dir) : dir
}

/** Copia un archivo, con su carpeta si falta. */
async function copiarA(origen: string, destino: string): Promise<void> {
  mkdirSync(dirname(destino), { recursive: true })
  await copyFile(origen, destino)
}

/** Solo rutas de archivo locales razonables para audios desprendidos. */
function rutaSegura(src: string): string | null {
  const s = (src || '').trim()
  if (!s || /[\x00-\x1f]/.test(s)) return null
  // Permitimos rutas absolutas o relativas; el render corre en la carpeta del proyecto.
  // Bloquea URLs remotas.
  if (/^[a-z]+:\/\//i.test(s)) return null
  return s
}

/** El archivo que pide `src`, del proyecto o de uno de sus clips. */
async function archivoPedido(
  proyecto: string,
  url: URL
): Promise<{ ruta: string } | { error: string; status: 400 | 403 }> {
  const segura = rutaSegura(url.searchParams.get('src') ?? '')
  if (!segura) return { error: 'Ruta inválida', status: 400 }
  const pedida = resolve(proyecto, rutaDeAhora(proyecto, segura))
  const videos =
    escenasDe(proyecto).length || armadoAMano(proyecto) ? [] : ((await terminadosSinMedir(proyecto))?.fuentes ?? [])
  const ruta = resolve(videoQueNombra(pedida, videos)?.ruta ?? pedida)
  if (ruta.startsWith(resolve(proyecto) + sep) || (await clipsDe(proyecto)).some((c) => resolve(c.ruta) === ruta))
    return { ruta }
  return { error: 'Fuera del proyecto', status: 403 }
}

const AUDIO_EXT = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'])

/** La duración de un audio; `0` si ffprobe no la sabe. */
async function duracionAudio(ruta: string): Promise<number> {
  return Math.max(0, (await duracion(ruta).catch(() => 0)) || 0)
}

/** La duración de un clip; `0` si ffprobe no la sabe. */
const duracionClip = (ruta: string) => duracionDelVideo(ruta).catch(() => 0)

/** Los audios que ya están en el proyecto, con su ruta dentro de él. */
async function audiosDe(proyecto: string): Promise<{ nombre: string; src: string; duracion: number }[]> {
  const out: { nombre: string; src: string; abs: string }[] = []
  for (const sub of ['audio', 'musica', 'voz', 'voces', '']) {
    const dir = sub ? join(proyecto, sub) : proyecto
    if (!existsSync(dir)) continue
    let files: string[] = []
    try {
      files = readdirSync(dir).sort()
    } catch {
      continue
    }
    for (const f of files) {
      const ext = extname(f).toLowerCase()
      if (!AUDIO_EXT.has(ext)) continue
      const abs = join(dir, f)
      try {
        if (!statSync(abs).isFile()) continue
      } catch {
        continue
      }
      out.push({ nombre: basename(f, ext), src: sub ? `${sub}/${f}` : f, abs })
    }
  }
  return Promise.all(out.map(async ({ abs, ...a }) => ({ ...a, duracion: await duracionAudio(abs) })))
}

type ModoProyecto = 'clips' | 'post'
/** Una fuente de la pista principal. `tipo` solo lo llevan las declaradas en `recortes.json` (Spec 15.H). */
type FuenteVideo = {
  nombre: string
  ruta: string
  duracion: number
  t: number
  tipo?: TipoFuente
  /** En un MP4 terminado, todo lo que lo nombra (`archivosDelVideo`). */
  archivos?: string[]
}
type MaestroDoc = {
  modo: 'post'
  salida: string
  /** El MP4 que dejó el último export: su fecha y, si la carpeta se copia sin ella, su contenido (`esElExportado`). */
  exportadoMtime?: number
  exportado?: { bytes: number; sha256: string }
  /** La copia es el video sin sus textos, que son filas de `recortes.json` (los de «Clips», issue 371). */
  limpia?: true
  fuentes: { nombre: string; origen: string; maestro: string; origenMtime: number }[]
}

/** Una ruta con `/`, venga del sistema que venga. */
const conBarras = (ruta: string) => ruta.replaceAll('\\', '/')

/**
 * Una ruta de un MP4 terminado o de una copia sin editar, partida en la carpeta del proyecto y su lugar dentro de ella;
 * nada si no es ninguno de los dos.
 */
function partirRuta(guardada: string): { carpeta: string; lugar: string } | undefined {
  const m = /^(?:(.*?)\/)?((?:out\/(?:redes\/)?|(?:editor\/[^/]+\/)?revision\/)[^/]+\.mp4)$/i.exec(conBarras(guardada))
  return m ? { carpeta: m[1] ?? '', lugar: m[2] } : undefined
}

/**
 * El archivo de `raiz` que nombra una ruta de `maestro.json` (issue 377), que siempre es del proyecto. Guarda la ruta
 * entera, y si la carpeta se mueve o se copia esa ruta es la de antes: vale su lugar dentro del proyecto, nunca lo de
 * delante. Así una copia no lee ni escribe en la carpeta de la que salió.
 */
function enEstaCarpeta(raiz: string, guardada: string): string | undefined {
  const partida = partirRuta(guardada)
  return partida && join(raiz, partida.lugar)
}

/** Las carpetas donde estuvo un proyecto y los audios que nombran una de ellas (`traerAudios`). */
const CARPETAS = join('revision', 'carpetas.json')

/**
 * Las carpetas donde estuvo el proyecto antes de moverse o copiarse (issue 378), con `/`. Solo las que él mismo dice, por
 * una ruta entera que seguro es suya: el MP4 de su último export (`exportar.clave`, `maestro.json`), el audio que se
 * separó de uno de sus clips, y las que ya se sabían (`CARPETAS`). Que dos archivos se llamen igual no dice nada.
 */
function carpetasDeAntes(proyecto: string): string[] {
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  const carpetas: string[] = []
  const propia = (ruta: unknown) => {
    const partida = typeof ruta === 'string' && partirRuta(ruta)
    if (partida) carpetas.push(partida.carpeta)
  }
  for (const dir of new Set([proyecto, raiz])) {
    const leer = (f: string) => (leerJson(join(dir, f)) ?? {}) as Record<string, unknown>
    propia(leer(join('revision', 'exportar.clave')).salida)
    propia(leer(join('revision', 'maestro.json')).salida)
    const { carpetas: sabidas } = leer(CARPETAS)
    if (Array.isArray(sabidas)) carpetas.push(...sabidas.filter((c) => typeof c === 'string'))
  }
  const crudo = recortesCrudos(proyecto) as RecortesDoc | undefined
  const fuentes = normalizarFuentes(crudo) ?? []
  for (const { src, origenClip } of normalizarAudios(crudo)) {
    if (!origenClip) continue
    // El archivo de su clip: el de la escena, el de la fuente declarada (los de una copia son los del suyo) o, si no es
    // ninguna de las dos, uno de los MP4 terminados que hay aquí.
    const clip = crudo?.clips?.[origenClip]?.fuente ?? origenClip
    const suyo = /^esc-\d+$/i.test(clip) ? `clips/${clip}.mp4` : fuentes.find((f) => f.id === clip)?.ruta
    if (suyo) {
      const fin = `/${conBarras(join(relative(raiz, proyecto), suyo))}`
      if (conBarras(src).endsWith(fin)) carpetas.push(conBarras(src).slice(0, -fin.length))
    } else {
      const aqui = enEstaCarpeta(raiz, src)
      if (aqui && existsSync(aqui)) propia(src)
    }
  }
  // Una carpeta vacía o una unidad entera (`C:`) no es la de un proyecto. La más larga, antes: una puede estar en otra.
  return [...new Set(carpetas.map(normal))]
    .filter((c) => /^([a-z]:)?\/[^/]/i.test(c))
    .sort((a, b) => b.length - a.length)
}

/** Una ruta entera, de Windows, Mac o Linux: no se mira con `isAbsolute`, que solo conoce las de este sistema. */
const esEntera = (ruta: string) => /^([a-z]:)?[\\/]/i.test(ruta)

/** Una ruta con `/` y sin `.`, `..` ni barras de más: así se comparan dos. */
const normal = (ruta: string) => posix.normalize(conBarras(ruta))

/** El lugar de una ruta entera dentro de `carpeta`, las dos con `/`; en una de Windows dan igual las mayúsculas. */
function lugarEn(carpeta: string, ruta: string): string | undefined {
  const delante = ruta.slice(0, carpeta.length + 1)
  const igual = /^[a-z]:/i.test(carpeta)
    ? delante.toLowerCase() === `${carpeta}/`.toLowerCase()
    : delante === `${carpeta}/`
  return igual ? ruta.slice(carpeta.length + 1) : undefined
}

/**
 * Dónde está ahora el archivo que nombra el `src` guardado de una pista (issue 378): la única regla, la de la previa, la
 * onda, el export y lo que se guarda. Lo del proyecto, por su ruta dentro de él; también si se guardó con la ruta entera
 * de una carpeta donde estuvo (`carpetasDeAntes`), que no se lee. El MP4 de un video suelto está fuera de su carpeta: ese
 * va con su ruta entera de ahora. Una ruta entera de otro lugar, o de la que no se sabe, se queda como está.
 */
function rutaDeAhora(proyecto: string, src: string, deAntes?: string[]): string {
  if (!esEntera(src)) return src
  const entera = normal(src)
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  let lugar = lugarEn(normal(raiz), entera)
  if (lugar === undefined)
    for (const carpeta of deAntes ?? carpetasDeAntes(proyecto)) lugar ??= lugarEn(carpeta, entera)
  if (lugar === undefined) {
    // Una copia de la biblioteca se llama por su contenido: la de aquí con ese nombre es ese audio.
    const copia = posix.join('audio', posix.basename(entera))
    return esCopia(basename(copia)) && entera.endsWith(`/${copia}`) && existsSync(join(proyecto, copia)) ? copia : src
  }
  const aqui = join(raiz, lugar)
  return rutaDeFuente(relative(proyecto, aqui)) ?? conBarras(aqui)
}

/** Las pistas de audio de un documento del proyecto, cada una con su archivo de ahora (`rutaDeAhora`). */
function audiosDelDoc(proyecto: string, crudo: unknown): PistaAudio[] {
  const audios = normalizarAudios(crudo)
  if (!audios.some((a) => esEntera(a.src))) return audios
  const deAntes = carpetasDeAntes(proyecto)
  return audios.map((a) => ({ ...a, src: rutaDeAhora(proyecto, a.src, deAntes) }))
}

/**
 * Los audios guardados con la ruta de una carpeta de antes, para `unir.py`: escribe dónde está cada uno ahora y devuelve
 * ese archivo (`--audios`); nada si no hay ninguno. Con ellos se apuntan esas carpetas, porque el export reescribe lo
 * que las dice (`exportar.clave`, `maestro.json`) y `recortes.json` no se toca.
 */
function traerAudios(proyecto: string): string | undefined {
  const guardados = normalizarAudios(recortesCrudos(proyecto))
  const audios = Object.fromEntries(
    audiosDelDoc(proyecto, { audios: guardados }).flatMap(({ src }, i) =>
      resolve(proyecto, src) === resolve(proyecto, guardados[i].src) ? [] : [[guardados[i].src, src]]
    )
  )
  if (!Object.keys(audios).length) return undefined
  const ruta = join(proyecto, CARPETAS)
  guardar(ruta, JSON.stringify({ carpetas: carpetasDeAntes(proyecto), audios }, null, 1))
  return ruta
}

/** `revision/maestro.json`, con su `salida` y sus `origen` en esta carpeta. El archivo no se reescribe al leerlo. */
function leerMaestro(proyecto: string): MaestroDoc | null {
  try {
    const raw = JSON.parse(readFileSync(join(proyecto, 'revision', 'maestro.json'), 'utf8')) as MaestroDoc
    if (raw?.modo !== 'post') return null
    // Un video suelto es siempre el MP4 de su carpeta, diga lo que diga una copia de ella: nunca otro.
    const suelto = videoDeCarpeta(proyecto)?.video.ruta
    const deAqui = (guardada: string) => {
      const ruta = suelto ?? enEstaCarpeta(proyecto, guardada)
      if (!ruta) throw new Error(`«${guardada}» no es un MP4 terminado`)
      return ruta
    }
    return {
      ...raw,
      salida: deAqui(raw.salida),
      fuentes: raw.fuentes.map((f) => ({ ...f, origen: deAqui(f.origen), maestro: conBarras(f.maestro) }))
    }
  } catch {}
  return null
}

/** El contenido de cada archivo ya leído, mientras no cambien su tamaño ni su fecha: se lee entero una sola vez. */
const contenidos = new Map<string, { firma: string; sha256: Promise<string> }>()
function sha256De(ruta: string): Promise<string> {
  const { size, mtimeMs } = statSync(ruta)
  const firma = `${size}:${mtimeMs}`
  const leido = contenidos.get(ruta)
  if (leido?.firma === firma) return leido.sha256
  const hash = createHash('sha256')
  const sha256 = pipeline(createReadStream(ruta, { highWaterMark: 1 << 20 }), hash).then(() => hash.digest('hex'))
  contenidos.set(ruta, { firma, sha256 })
  sha256.catch(() => contenidos.delete(ruta))
  return sha256
}

/**
 * ¿Es `ruta` el MP4 que dejó el último export, y no uno que el estilo rehízo después? Lo dice su fecha. Una copia de la
 * carpeta puede no conservarla (`cp -r`, un ZIP, una memoria USB): entonces lo dice su contenido, que solo se lee si el
 * tamaño es el mismo. Tomar el export por un video nuevo editaría otra vez lo ya editado y pisaría la copia sin editar.
 */
async function esElExportado(maestro: MaestroDoc | null, ruta: string): Promise<boolean> {
  const st = statSync(ruta, { throwIfNoEntry: false })
  if (!st || !maestro?.exportadoMtime) return false
  if (Math.abs(st.mtimeMs - maestro.exportadoMtime) <= 25) return true
  const { exportado } = maestro
  return exportado?.bytes === st.size && exportado.sha256 === (await sha256De(ruta))
}

/** Un MP4 terminado del proyecto, con la fecha de su archivo. */
type VideoTerminado = { nombre: string; ruta: string; t: number }

function mp4DeOut(proyecto: string): VideoTerminado[] {
  const suyo = videoDeCarpeta(proyecto)
  if (suyo) return [suyo.video]
  const esValido = (f: string) => /\.mp4$/i.test(f) && !/^(_|borrador|render-)/i.test(f)
  const out = join(proyecto, 'out')
  if (existsSync(out)) {
    try {
      const top = readdirSync(out).filter(esValido).sort()
      if (top.length) {
        return top.map((f) => {
          const ruta = join(out, f)
          return { nombre: top.length === 1 ? 'video-01' : basename(f, extname(f)), ruta, t: statSync(ruta).mtimeMs }
        })
      }
      const redes = join(out, 'redes')
      if (existsSync(redes)) {
        const sub = readdirSync(redes).filter(esValido).sort()
        if (sub.length) {
          return sub.map((f) => {
            const ruta = join(redes, f)
            return { nombre: basename(f, extname(f)), ruta, t: statSync(ruta).mtimeMs }
          })
        }
      }
    } catch {}
  }
  return []
}

/*
 * Una carpeta con varios MP4 terminados (los de «Clips», issue 351): cada uno es su propio proyecto del Editor, en
 * `editor/<nombre del MP4>/`. Ahí van su `recortes.json`, su `revision/` y sus medios, y desde ahí todo lo demás de este
 * archivo trabaja como con cualquier proyecto de un solo MP4: `mp4DeOut` de esa carpeta es solo el suyo.
 */

/** La carpeta del Editor de un video de `padre`. `nombre` sale siempre de `videosSueltos`, nunca de una petición. */
const carpetaDelVideo = (padre: string, nombre: string) => join(padre, 'editor', nombre)

/** Los MP4 terminados de una carpeta por el nombre de su archivo (`mp4DeOut` llama `video-01` al que está solo). */
const terminadosPorNombre = (proyecto: string): VideoTerminado[] =>
  mp4DeOut(proyecto).map((v) => ({ ...v, nombre: basename(v.ruta, extname(v.ruta)) }))

/** Si `proyecto` es la carpeta del Editor de un video, de quién es; nada si no lo es o si su MP4 ya no está. */
function videoDeCarpeta(proyecto: string): { padre: string; video: VideoTerminado } | undefined {
  const editor = dirname(proyecto)
  if (basename(editor) !== 'editor') return undefined
  const padre = dirname(editor)
  const video = terminadosPorNombre(padre).find((v) => v.nombre === basename(proyecto))
  return video && { padre, video }
}

/**
 * Todo lo que nombra al mismo MP4 terminado que `ruta`: él, en `out/`, y sus copias sin editar, la del proyecto y, en un
 * video suelto, la de cuando su carpeta era un solo proyecto. El audio que se separó de él guarda uno de esos nombres, y
 * lee siempre el video que se edita (issue 362): el MP4 de `out/` es el que escribe el export, y una copia es la de
 * antes si el estilo rehízo el video. Una pista de cuando la carpeta estaba en otro lugar llega aquí ya con su ruta de
 * ahora (`rutaDeAhora`). De aquí salen lo que lee el export (`post-fuentes.json`), la previa y la onda.
 */
function archivosDelVideo(proyecto: string, ruta: string): string[] {
  const raiz = videoDeCarpeta(proyecto)?.padre ?? proyecto
  const copias = [...new Set([proyecto, raiz])].flatMap((dir) =>
    (leerMaestro(dir)?.fuentes ?? []).map((f) => ({ copia: resolve(dir, f.maestro), original: resolve(f.origen) }))
  )
  const original = copias.find((c) => c.copia === resolve(ruta))?.original ?? resolve(ruta)
  const suyos = [original, ...copias.filter((c) => c.original === original).map((c) => c.copia)]
  return [...new Set(suyos.map(conBarras))]
}

/**
 * Los videos que se editan cada uno por su lado: los de una carpeta con varios MP4 terminados. Uno que se quedó solo
 * sigue así si ya tiene lo suyo en `editor/`. Vacío en los demás proyectos (un MP4, escenas, armado a mano).
 */
function videosSueltos(proyecto: string): VideoTerminado[] {
  const videos = terminadosPorNombre(proyecto)
  if (!videos.length || escenasDe(proyecto).length || armadoAMano(proyecto)) return []
  const conLoSuyo = (nombre: string) =>
    ['recortes.json', 'revision'].some((f) => existsSync(join(carpetaDelVideo(proyecto, nombre), f)))
  return videos.length > 1 || conLoSuyo(videos[0].nombre) ? videos : []
}

/**
 * Cuál de los `videos` era el que estaba solo cuando se editó: el `origen` de su copia sin editar o, si no se exportó,
 * el único que ya estaba al guardar. Sin saberlo seguro, ninguno.
 */
function nombreDelSolo(padre: string, videos: VideoTerminado[], origen: string | undefined): string | undefined {
  if (origen) return videos.find((v) => resolve(v.ruta) === resolve(origen))?.nombre
  const guardado = statSync(join(padre, 'recortes.json'), { throwIfNoEntry: false })?.mtimeMs ?? 0
  const estaban = videos.filter((v) => v.t <= guardado)
  return estaban.length === 1 ? estaban[0].nombre : undefined
}

/** Las escenas de `clips/` (`esc-NN.mp4`), en orden. */
function escenasDe(proyecto: string): string[] {
  const dir = join(proyecto, 'clips')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /^esc-\d+\.mp4$/i.test(f))
    .sort()
}

/** `recortes.json` del proyecto, crudo; `undefined` si no hay o está roto. */
function recortesCrudos(proyecto: string): unknown {
  try {
    return JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * Las fuentes que declara `recortes.json` (Spec 15.H), con su archivo y medidas: un video, lo que dura; una imagen, su
 * `hasta` (o los segundos de «Pasar a video»). Las que ya no están en el disco no entran. `undefined` si el documento
 * no tiene la clave: un proyecto de antes, que se abre como siempre.
 */
async function declaradasDe(proyecto: string, descubiertas: Set<string>): Promise<FuenteVideo[] | undefined> {
  const crudo = recortesCrudos(proyecto)
  const fuentes = normalizarFuentes(crudo)
  if (!fuentes) return undefined
  const medidas = await Promise.all(
    fuentes
      .filter((f) => !descubiertas.has(f.id))
      .map(async (f): Promise<FuenteVideo | undefined> => {
        const ruta = join(proyecto, f.ruta)
        const st = statSync(ruta, { throwIfNoEntry: false })
        if (!st?.isFile()) return undefined
        const hasta = Number((crudo as { clips?: Record<string, { hasta?: unknown }> })?.clips?.[f.id]?.hasta) || 0
        const duracion = f.tipo === 'imagen' ? hasta || SEGUNDOS_VIDEO.porDefecto : await duracionClip(ruta)
        return { nombre: f.id, ruta, duracion, t: st.mtimeMs, tipo: f.tipo }
      })
  )
  return medidas.filter((f): f is FuenteVideo => !!f)
}

/** `recortes.json` de un proyecto que declara sus fuentes, con sus listas comprobadas; `undefined` si no las declara. */
function documentoDeclarado(proyecto: string): (RecortesDoc & { fuentes: FuenteDeclarada[] }) | undefined {
  const crudo = recortesCrudos(proyecto) as RecortesDoc | undefined
  const fuentes = normalizarFuentes(crudo)
  if (!crudo || !fuentes) return undefined
  const subtitulos = subtitulosGuardados(crudo)
  return {
    ...crudo,
    clips: crudo.clips ?? {},
    fuentes,
    ...(crudo.orden ? { orden: normalizarOrden(crudo) } : {}),
    ...(crudo.audios ? { audios: audiosDelDoc(proyecto, crudo) } : {}),
    ...(crudo.textos ? { textos: normalizarTextos(crudo) } : {}),
    ...(crudo.imagenes ? { imagenes: normalizarImagenes(crudo) } : {}),
    ...(crudo.efectos ? { efectos: normalizarEfectos(crudo) } : {}),
    ...(subtitulos ? { subtitulos } : {})
  }
}

/** Los nombres con que los MP4 de `out/` entran en la línea, los de ahora y los de su última copia sin editar, menos los
 *  que ya son de una fuente declarada. */
function nombresDeOut(proyecto: string, fuentes: FuenteDeclarada[]): Set<string> {
  const nombres = [...mp4DeOut(proyecto), ...(leerMaestro(proyecto)?.fuentes ?? [])].map((f) => f.nombre)
  return new Set(nombres.filter((n) => !fuentes.some((f) => f.id === n)))
}

/**
 * ¿Se armó el proyecto en el Editor, solo con sus fuentes declaradas? Entonces lo que hay en `out/` es su propio export y
 * no una fuente (issue 344). Lo dice `revision/transcripcion.txt`, la nota que `unir.py` deja de cada montaje, aunque el
 * export se cancele o sea solo el audio, y nunca al editar un MP4 terminado (`--post`). No lo es una novela terminada
 * cuyos `clips/` ya no están (sus notas nombran escenas que no son videos soltados aquí), ni el proyecto donde alguien
 * borró sus fuentes y se quedó con el clip de su export: sin él no le quedaría nada.
 */
function armadoAMano(proyecto: string): boolean {
  const doc = documentoDeclarado(proyecto)
  if (!doc) return false
  let notas = ''
  try {
    notas = readFileSync(join(proyecto, 'revision', 'transcripcion.txt'), 'utf8')
  } catch {
    return false
  }
  const suya = (escena: string) =>
    doc.fuentes.some((f) => basename(f.ruta, extname(f.ruta)) === escena) ||
    existsSync(join(proyecto, 'videos', `${escena}.mp4`))
  if ([...notas.matchAll(/^(esc-\d+) [[(]/gm)].some((m) => !suya(m[1]))) return false
  return doc.fuentes.length > 0 || !nombraClip(doc, nombresDeOut(proyecto, doc.fuentes))
}

/**
 * Un proyecto armado a mano que se guardó con su propio export en la línea, antes de la issue 344: lo quita de
 * `recortes.json`, que también lee `unir.py`, sin perder lo de la persona (`sinExportPropio`). Una sola vez: después ya
 * no lo nombra nada.
 */
async function quitarExportPropio(proyecto: string): Promise<void> {
  const afectado = () => {
    const doc = documentoDeclarado(proyecto)
    const propios = nombresDeOut(proyecto, doc?.fuentes ?? [])
    return doc && nombraClip(doc, propios) && armadoAMano(proyecto) ? { doc, propios } : undefined
  }
  if (!afectado()) return
  const suyos = (await terminadosDe(proyecto))?.fuentes ?? []
  const declaradas = (await declaradasDe(proyecto, new Set())) ?? []
  const clips = [...suyos, ...declaradas].map((f) => ({ ...ajusteBase(), ...f }))
  // Se vuelve a leer: medir espera, y mientras se pudo guardar otra cosa.
  const a = afectado()
  if (a) guardar(join(proyecto, 'recortes.json'), JSON.stringify(sinExportPropio(a.doc, clips, a.propios), null, 1))
}

/**
 * Fuentes editables de un proyecto: `clips/esc-*.mp4` (Frutinovela) o los MP4 finales de `out/` (todos los demás
 * estilos, menos lo armado a mano) y, detrás, las que declara `recortes.json` (Spec 15.H). `declara`: el documento
 * tiene la clave `fuentes`, aunque esté vacía (el proyecto vacío).
 */
export async function fuentesDeProyecto(proyecto: string): Promise<{
  modo: ModoProyecto
  fuentes: FuenteVideo[]
  salidaPost?: string
  declara?: boolean
}> {
  const info = await descubiertasDe(proyecto)
  const declaradas = await declaradasDe(proyecto, new Set(info.fuentes.map((f) => f.nombre)))
  return declaradas ? { ...info, fuentes: [...info.fuentes, ...declaradas], declara: true } : info
}

/** Las fuentes que se descubren en la carpeta del proyecto, sin las declaradas. */
async function descubiertasDe(proyecto: string): Promise<{
  modo: ModoProyecto
  fuentes: FuenteVideo[]
  salidaPost?: string
}> {
  const escs = escenasDe(proyecto)
  if (escs.length) {
    return {
      modo: 'clips',
      fuentes: await Promise.all(
        escs.map(async (f) => {
          const ruta = join(proyecto, 'clips', f)
          return { nombre: basename(f, '.mp4'), ruta, duracion: await duracionClip(ruta), t: statSync(ruta).mtimeMs }
        })
      )
    }
  }
  const terminados = armadoAMano(proyecto) ? undefined : await terminadosDe(proyecto)
  return terminados ?? { modo: 'clips', fuentes: [] }
}

/**
 * El video terminado que se edita encima: su copia sin editar o los MP4 de `out/`. Nada si no hay. Es `post`, con los
 * textos en la imagen, salvo si la copia no los lleva (`limpia`): entonces son filas del Editor, como las de un proyecto
 * de clips, y la fuente es siempre la copia, tenga el MP4 la fecha que tenga. Sin ella no se abre: las filas irían sobre
 * el MP4 que ya las lleva.
 */
async function terminadosDe(
  proyecto: string
): Promise<{ modo: ModoProyecto; fuentes: FuenteVideo[]; salidaPost: string } | undefined> {
  const info = await terminadosSinMedir(proyecto)
  if (!info) return undefined
  const fuentes = await Promise.all(info.fuentes.map(async (f) => ({ ...f, duracion: await duracionClip(f.ruta) })))
  return { ...info, fuentes }
}

/** Lo de `terminadosDe` sin lo que dura cada uno: no lanza ningún programa. */
async function terminadosSinMedir(
  proyecto: string
): Promise<{ modo: ModoProyecto; fuentes: Omit<FuenteVideo, 'duracion'>[]; salidaPost: string } | undefined> {
  const outMp4 = mp4DeOut(proyecto)
  const maestro = leerMaestro(proyecto)
  const estanCopias = !!maestro?.fuentes.every((f) => existsSync(join(proyecto, f.maestro)))
  if (maestro?.limpia && outMp4.length && !estanCopias)
    throw new ErrorHttp(
      409,
      'Falta la copia de este clip sin sus textos, y sobre el MP4 terminado saldrían dos veces. Pídele al agente que lo vuelva a hacer.'
    )
  if (maestro?.exportadoMtime && maestro.fuentes.length && estanCopias) {
    if (maestro.limpia ? existsSync(maestro.salida) : await esElExportado(maestro, maestro.salida)) {
      return {
        modo: maestro.limpia ? 'clips' : 'post',
        salidaPost: maestro.salida,
        fuentes: maestro.fuentes.map((f) => {
          const ruta = join(proyecto, f.maestro)
          return { nombre: f.nombre, ruta, t: statSync(ruta).mtimeMs, archivos: archivosDelVideo(proyecto, ruta) }
        })
      }
    }
  }

  if (!outMp4.length) return undefined
  return {
    modo: 'post',
    salidaPost: outMp4[0].ruta,
    fuentes: outMp4.map((o) => ({ ...o, archivos: archivosDelVideo(proyecto, o.ruta) }))
  }
}

/** Los videos de la pista principal de un proyecto, los que tienen cuadros que sacar: sin las imágenes declaradas. */
async function clipsDe(proyecto: string): Promise<FuenteVideo[]> {
  return (await fuentesDeProyecto(proyecto)).fuentes.filter((f) => f.tipo !== 'imagen')
}

/**
 * ¿Quedó vieja la composición del estilo? La lee el render (`final.py`/`remate.py`): `src/` y `public/` —edicion.json,
 * modelos, imágenes, la voz—; `recortes.json` no entra porque lo aplica `unir.py`, no el render. El MP4 más nuevo de
 * `out/` es la referencia: si no hay, o algo de esas carpetas es más nuevo, hay que re-dibujar antes de rearmar.
 */
function renderViejo(proyecto: string): boolean {
  const out = join(proyecto, 'out')
  let videoT = 0
  try {
    for (const f of readdirSync(out)) {
      if (/\.(mp4|webm)$/i.test(f) && !/^(_|borrador|render-)/i.test(f)) {
        videoT = Math.max(videoT, statSync(join(out, f)).mtimeMs)
      }
    }
  } catch {}
  if (!videoT) return true
  const pila = ['src', 'public'].map((s) => join(proyecto, s))
  while (pila.length) {
    const d = pila.pop()!
    let ents
    try {
      ents = readdirSync(d, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of ents) {
      const p = join(d, e.name)
      if (e.isDirectory()) {
        if (e.name !== 'node_modules') pila.push(p)
      } else {
        try {
          if (statSync(p).mtimeMs > videoT) return true
        } catch {}
      }
    }
  }
  return false
}

/**
 * Lo que un export `post` que salió bien deja y ya no sirve (issue 165): `revision/crudo.mkv`, el montaje sin audio de
 * `unir.py`, y las copias `revision/maestro-NN.mp4` que el `maestro.json` nuevo no nombra (de una vez con más fuentes).
 * Las que nombra se quedan: son el video sin editar del que el Editor vuelve a partir (`fuentesDeProyecto`), y sin ellas
 * el siguiente export aplicaría los recortes y la portada otra vez sobre el MP4 ya exportado. Nada más, y nada fuera de
 * `revision/`.
 */
function limpiarRestosPost(proyecto: string, doc: MaestroDoc): void {
  const revision = join(proyecto, 'revision')
  const usadas = new Set(doc.fuentes.map((f) => resolve(proyecto, f.maestro)))
  let nombres: string[] = []
  try {
    nombres = readdirSync(revision)
  } catch {
    return
  }
  for (const f of nombres) {
    const ruta = join(revision, f)
    if (f === 'crudo.mkv' || (/^maestro-\d+\.mp4$/.test(f) && !usadas.has(resolve(ruta)))) rmSync(ruta, { force: true })
  }
}

function tieneFuentesProyecto(proyecto: string): boolean {
  // Un proyecto que declara sus fuentes se abre aunque no tenga ninguna (el proyecto vacío, Spec 15.H).
  if (normalizarFuentes(recortesCrudos(proyecto))) return true
  if (escenasDe(proyecto).length) return true
  if (mp4DeOut(proyecto).length > 0) return true
  return !!leerMaestro(proyecto)?.fuentes.some((f) => existsSync(join(proyecto, f.maestro)))
}

/**
 * El corte automático de un clip (su `finAuto`), como lo guardó el último export: exacto, en
 * `revision/transcripcion-clips.json`, si es del clip de ahora (su huella). Un proyecto exportado antes de la Spec 15.F
 * no lo tiene ahí: se lee de `revision/transcripcion.txt` (`…, recorte 0.0-6.2): …`), con un decimal, si el clip no se
 * regeneró después. Devuelve quien lo busca, por clip.
 */
function finAutoDe(proyecto: string): (c: { nombre: string; ruta: string; t: number }) => number | undefined {
  const exactos = transcripcionesGuardadas(proyecto)
  const fin = new Map<string, number>()
  let del = 0
  try {
    const f = join(proyecto, 'revision', 'transcripcion.txt')
    del = statSync(f).mtimeMs
    for (const linea of readFileSync(f, 'utf8').split('\n')) {
      const m = /^(esc-\d+)\b.*?recorte [\d.]+-([\d.]+)/.exec(linea)
      if (m) fin.set(m[1], Number(m[2]))
    }
  } catch {}
  return (c) => {
    const e = exactos[c.nombre]
    if (typeof e?.fin === 'number') return e.huella === huellaDeClip(resolve(proyecto, c.ruta)) ? e.fin : undefined
    return c.t <= del ? fin.get(c.nombre) : undefined
  }
}

/** `recortes.json` del proyecto, crudo; {} si no hay o está roto (un archivo roto no tira el editor). */
function leerRecortes(
  proyecto: string,
  nombres: Set<string>,
  duraciones: Record<string, number>
): Record<string, AjusteClip> {
  try {
    return normalizarRecortes(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')), nombres, duraciones)
  } catch {
    return {}
  }
}

function estadoDe(proyecto: string): Estado {
  const enMemoria = sinEscribir.get(proyecto)?.estado
  if (enMemoria) return enMemoria
  try {
    return JSON.parse(readFileSync(join(proyecto, 'revision', 'rearmar.json'), 'utf8')) as Estado
  } catch {
    return { estado: 'listo' }
  }
}

/** El texto plano del HTML de una capa (`<span class="w">hola</span>` → `hola`), para su fila en la línea. */
function textoDe(html: unknown): string {
  if (typeof html !== 'string') return ''
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(Number(d)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** El archivo de un material: el `src` de un clip de `videos[]`, o el de la primera imagen o video de su HTML. */
function archivoDe(c: { src?: unknown; html?: unknown }): string {
  if (typeof c.src === 'string' && c.src.trim()) return c.src.trim()
  if (typeof c.html !== 'string') return ''
  return /<(?:img|video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i.exec(c.html)?.[1]?.trim() ?? ''
}

/**
 * Lo que la skill declaró al montar el video (`<proyecto>/src/edicion.json`): sus pistas de sonido (voz, música
 * y cada efecto, con su tiempo en cuadros), sus capas y —si los midió palabra a palabra— los subtítulos.
 * Es lo que deja al Editor mostrar el video por partes —video, audio, música, efectos, textos, subtítulos— en vez de
 * un solo bloque. Los subtítulos solo entran si la skill los declara (`subtitulos[]`, o capas de subtítulo); si van
 * quemados en el MP4 sin declarar, la línea no los inventa.
 * Cada capa de `clips[]` y `videos[]` es del tipo que dice su `pieza` (el contrato de `docs/agents/editor-declaracion.md`
 * y la tabla `PIEZAS_DECLARADAS`): un texto, una tarjeta o un material es una fila de texto, un subtítulo una de
 * subtítulo, y un adorno (o una pieza fuera de la tabla) no es fila. Todas son de referencia (`ref`): se ven y se
 * eligen, pero no se guardan en `recortes.json` (Spec 15.O). Las que la declaración marca `editable` (un texto, una
 * tarjeta o un subtítulo de un estilo que vuelve a dibujarlas con lo cambiado, Spec 15.P) salen `editable`, con la
 * versión del estilo (`estilo`) y ya con lo que el Editor les cambió (`capasDe`, de `public/edicion.json`).
 * También sus escenas (`escenas[]`): son las del montaje de verdad, y así la línea las marca aunque el motor en vivo
 * ya no esté corriendo (un video terminado).
 * `origenClip` (el nombre del MP4 del proyecto `post`) se marca en la voz: su fila ocupa el lugar del audio del
 * clip —que el montaje ya quemó en ese MP4— en vez de sumarse encima.
 */
export function leerDeclaracion(
  proyecto: string,
  origenClip?: string
): {
  audios: PistaAudio[]
  textos: OverlayTexto[]
  subtitulos: SubtituloItem[]
  escenas: { nombre: string; desde: number; hasta: number }[]
  estiloSubtitulos?: EstiloSubtitulo
} | null {
  let doc: any
  try {
    doc = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
  } catch {
    return null
  }
  if (!doc || typeof doc !== 'object') return null
  const fps = Number(doc.fps) > 0 ? Number(doc.fps) : 30
  const totalF = Math.max(0, Math.round(Number(doc.duracion) || 0))
  const seg = (f: number) => Math.round((f / fps) * 100) / 100
  // `src` va relativo a `public/` (lo deja `pistas.py`): se resuelve a la carpeta del proyecto y debe existir.
  const ruta = (src: unknown): string | null => {
    if (typeof src !== 'string' || !src.trim()) return null
    const rel = src.trim().replaceAll('\\', '/')
    const abs = isAbsolute(rel) ? rel : join(proyecto, 'public', rel)
    if (!existsSync(abs)) return null
    return isAbsolute(rel) ? rel : `public/${rel}`
  }
  const audios: PistaAudio[] = []
  const pista = (id: string, nombre: string, e: any, carril: number, esVoz = false) => {
    const src = e && typeof e === 'object' ? ruta(e.src) : null
    if (!src) return
    const desde = Math.max(0, Math.round(Number(e.desde) || 0))
    const crudo = Number.isFinite(Number(e.hasta)) && Number(e.hasta) > desde ? Math.round(Number(e.hasta)) : 0
    const hasta = Math.max(
      desde + 1,
      crudo ? (totalF ? Math.min(totalF, crudo) : crudo) : totalF || desde + Math.round(fps * 4)
    )
    const volumen = Number.isFinite(Number(e.volumen)) ? Math.min(2, Math.max(0, Number(e.volumen))) : 1
    const fin = seg(hasta - desde)
    if (fin <= 0) return
    audios.push({
      id,
      nombre,
      src,
      inicio: 0,
      fin,
      en: seg(desde),
      volumen,
      silencio: false,
      fadeIn: 0,
      fadeOut: 0,
      carril,
      ...(esVoz && origenClip ? { origenClip } : {})
    })
  }
  const sonido = doc.sonido && typeof doc.sonido === 'object' ? doc.sonido : {}
  pista('dec-voz', 'Voz', sonido.voz, 0, true)
  pista('dec-musica', 'Música', sonido.musica, 1)
  // La envolvente de la música (`ganancia`), como los fundidos y el ducking de su pista (15.N).
  const voz = audios.find((a) => a.id === 'dec-voz')
  const musica = audios.find((a) => a.id === 'dec-musica')
  if (musica) {
    const rango: RangoVoz | undefined = voz && [voz.en - musica.en, voz.en + voz.fin - musica.en]
    Object.assign(musica, ajustesDeGanancia(sonido.musica.ganancia, musica.fin, rango))
  }
  if (Array.isArray(sonido.sfx)) sonido.sfx.forEach((e: any, i: number) => pista(`dec-sfx-${i}`, 'Efecto', e, 2))
  const capas: any[] = [
    ...(Array.isArray(doc.clips) ? doc.clips : []),
    ...(Array.isArray(doc.videos) ? doc.videos : [])
  ].filter((c) => c && typeof c === 'object')
  const idDe = (c: { id?: unknown }, i: number) => (typeof c.id === 'string' && c.id ? c.id : `dec-capa-${i + 1}`)
  // Lo que el Editor cambió de las capas editables: solo se lee si alguna lo es (un proyecto de antes no lo toca).
  const cambios = capas.some((c) => esEditable(c)) ? capasDe(proyecto) : {}
  // Los textos van al Editor con sus saltos de línea (`piezasConSaltos`); una línea de subtítulos, en un renglón.
  const editable = (c: CapaDeclarada, id: string) => {
    const piezas = tipoDePieza(c.pieza) === 'subtitulo' ? piezasDeTexto(c.html) : piezasConSaltos(c.html)
    const f0 = Math.round(Number(c.f0) || 0)
    const f1 = Math.round(Number(c.f1) || 0)
    const o = vigente(c, cambios[id])
    const nf0 = o?.f0 ?? f0
    const nf1 = o?.f1 ?? f1
    const tramo = nf1 > nf0 && (!totalF || nf1 <= totalF) ? [nf0, nf1] : [f0, f1]
    const textos = tipoDePieza(c.pieza) === 'tarjeta' ? piezas.map((p, k) => o?.textos?.[k] ?? p) : undefined
    const texto = textos ? juntar(textos) : (o?.texto ?? piezas.join(' '))
    // Para los avisos del Editor (issue 186): la caja de cada pieza, dónde la dibuja el estilo y si lo cambiado no cabe
    // ni con la letra mínima (la misma regla con que la plantilla lo recorta).
    const cajas = cajasDePiezas(c.html)
    const subtitulo = tipoDePieza(c.pieza) === 'subtitulo'
    const noCabe = noCabeLaFila({
      texto,
      textos,
      estilo: { texto: piezas.join(' '), textos: textos ? piezas : undefined },
      cajas,
      subtitulo
    })
    return {
      texto,
      estiloTexto: piezas.join(' '),
      piezas,
      textos,
      avisos: { cajas, lugar: lugarDe(c.html), ...(noCabe ? { noCabe: true } : {}) },
      f0,
      f1,
      desde: seg(tramo[0]),
      hasta: seg(tramo[1])
    }
  }
  const textos = normalizarTextos(
    capas.flatMap((c, i) => {
      const tipo = tipoDePieza(c.pieza)
      if (tipo !== 'texto' && tipo !== 'tarjeta' && tipo !== 'material') return []
      if (esEditable(c)) {
        const e = editable(c, idDe(c, i))
        return [
          {
            id: idDe(c, i),
            texto: e.texto,
            desde: e.desde,
            hasta: e.hasta,
            ref: true,
            ...(tipo === 'texto' ? {} : { capa: tipo }),
            editable: true,
            ...(e.textos ? { textos: e.textos } : {}),
            ...e.avisos,
            estilo: {
              texto: e.estiloTexto,
              desde: seg(e.f0),
              hasta: seg(e.f1),
              ...(e.textos ? { textos: e.piezas } : {})
            }
          }
        ]
      }
      const archivo = tipo === 'material' ? archivoDe(c) : ''
      const texto = tipo === 'material' ? basename(archivo.replaceAll('\\', '/')) : textoDe(c.html)
      return [
        {
          id: idDe(c, i),
          texto,
          desde: seg(Number(c.f0) || 0),
          hasta: seg(Number(c.f1) || 0),
          ref: true,
          ...(tipo === 'texto' ? {} : { capa: tipo })
        }
      ]
    })
  )
  // Los subtítulos que la skill midió palabra a palabra (`subtitulos[]`, con `inicio`/`fin` en segundos y sus
  // `palabras`): los que el render quemó en el MP4. Son de referencia (`ref`, como los textos): se ven y se recorren,
  // pero no se guardan ni se vuelven a dibujar en la previa. Sin ellos, las capas de subtítulo de la composición (el
  // motor), con su texto y su tramo; con ellos no, que saldrían dobles. Si no van declarados, la línea no los inventa.
  // Una línea de subtítulos editable (la de una capa que el estilo vuelve a dibujar con lo cambiado), con su texto y su
  // tramo de ahora y los del estilo.
  const lineaEditable = (c: CapaDeclarada, id: string) => {
    const e = editable(c, id)
    return {
      id,
      texto: e.texto,
      inicio: e.desde,
      fin: e.hasta,
      ref: true,
      editable: true,
      ...e.avisos,
      estilo: { texto: e.estiloTexto, inicio: seg(e.f0), fin: seg(e.f1) }
    }
  }
  // Una línea medida que es la de una capa editable (su id) sale como esa capa, editable; sus palabras medidas van
  // mientras su texto y su tramo sean los del estilo (S-DOC-2).
  const lineasEditables = new Map<string, CapaDeclarada>(
    capas.flatMap((c, i) => (tipoDePieza(c.pieza) === 'subtitulo' && esEditable(c) ? [[idDe(c, i), c]] : []))
  )
  const medidos = normalizarSubtitulos(doc.subtitulos ?? [])
  const subtitulos = (
    medidos.length
      ? !lineasEditables.size
        ? medidos
        : normalizarSubtitulos(
            medidos.map((s) => {
              const c = lineasEditables.get(s.id)
              if (!c) return s
              const l = lineaEditable(c, s.id)
              const igual = l.texto === l.estilo.texto && l.inicio === l.estilo.inicio && l.fin === l.estilo.fin
              return igual && s.palabras ? { ...l, palabras: s.palabras } : l
            })
          )
      : normalizarSubtitulos(
          capas.flatMap((c, i) => {
            if (tipoDePieza(c.pieza) !== 'subtitulo') return []
            if (esEditable(c)) return [lineaEditable(c, idDe(c, i))]
            return [
              { id: idDe(c, i), texto: textoDe(c.html), inicio: seg(Number(c.f0) || 0), fin: seg(Number(c.f1) || 0) }
            ]
          })
        )
  ).map((s) => ({ ...s, ref: true as const }))
  // El estilo propio de los subtítulos del estilo (`estiloSubtitulos` de la declaración: posición, tamaño, caja…):
  // la línea lo usa para la previa fiel y el Editor sabe que el genérico no aplica.
  const estiloSubtitulos = normalizarEstiloSubtitulo(doc.estiloSubtitulos)
  // Las escenas del montaje (`escenas[]`, en cuadros): las del video de verdad, para que la línea las marque aunque
  // el motor en vivo ya no corra.
  const escenas = (Array.isArray(doc.escenas) ? doc.escenas : [])
    .map((e: any) => ({
      nombre: typeof e?.nombre === 'string' ? e.nombre.trim() : '',
      desde: seg(Number(e?.f0) || 0),
      hasta: seg(Number(e?.f1) || 0)
    }))
    .filter((e: { nombre: string; desde: number; hasta: number }) => e.nombre && e.hasta > e.desde)
  if (!audios.length && !textos.length && !subtitulos.length && !escenas.length) return null
  return { audios, textos, subtitulos, escenas, ...(estiloSubtitulos ? { estiloSubtitulos } : {}) }
}

/** La declaración de un proyecto `post`, con la voz en el lugar del audio de su MP4 si es uno solo (`origenClip`). */
const declaracionPost = (proyecto: string, clips: { nombre: string }[]) =>
  leerDeclaracion(proyecto, clips.length === 1 ? clips[0].nombre : undefined)

/**
 * Las pistas que la declaración pone mientras `recortes.json` (`crudo`) no tenga las suyas: el GET del Editor y las
 * acciones del agente (`leerDocumento`, el MCP `editor`) las sacan de aquí y ven la misma línea (issue 202). El MP4 ya
 * trae ese audio quemado: al rearmarlo desde las pistas separadas no se suma otra vez, así que cada clip sin ajuste
 * guardado sale mudo y con el audio separado (`mudos`), como lo guarda el Editor. `null`: la línea se queda como está.
 */
function pistasDeclaradas<T extends Clip>(
  decl: { audios: PistaAudio[] } | null,
  crudo: unknown,
  clips: T[],
  guardados: Record<string, AjusteClip>
): { audios: PistaAudio[]; clips: T[]; mudos: T[] } | null {
  const enArchivo = !!crudo && typeof crudo === 'object' && Array.isArray((crudo as { audios?: unknown }).audios)
  if (!decl?.audios.length || enArchivo) return null
  const mudos = clips
    .filter((c) => !guardados[c.nombre])
    .map((c) => ({ ...c, silencio: true, audioSeparado: true, volumen: 0 }))
  return { audios: decl.audios, clips: clips.map((c) => mudos.find((m) => m.nombre === c.nombre) ?? c), mudos }
}

/** Una capa de `clips[]` tal como llega del archivo: cada campo se comprueba al usarlo. */
type CapaDeclarada = { id?: unknown; f0?: unknown; f1?: unknown; html?: unknown; pieza?: unknown; editable?: unknown }

/** Una capa que su estilo vuelve a dibujar con lo cambiado (`editable: true`) y de un tipo que el Editor edita. */
const esEditable = (c: CapaDeclarada) =>
  c.editable === true && TIPOS_EDITABLES.includes(tipoDePieza(c.pieza) as TipoCapa)

/**
 * El cambio guardado de una capa, si se hizo sobre la versión que la declaración tiene ahora (su `huella`): uno sin
 * huella, o el de una capa vieja que tenía el mismo id, es huérfano y no se aplica.
 */
function vigente(c: CapaDeclarada, v: unknown): CambioDeCapa | undefined {
  const o = cambioDeCapa(v)
  return o?.huella && o.huella === huellaDeCapa(c.pieza, c.html, c.f0, c.f1) ? o : undefined
}

/** Los textos de una tarjeta como una sola línea: su `texto` en la fila. */
const juntar = (textos: string[]) => textos.join(' ').replace(/\s+/g, ' ').trim()

/** La edición a mano del video (`public/edicion.json`, V8), o `{}` si no está o no es un objeto. */
function edicionDe(proyecto: string): Record<string, unknown> {
  try {
    const d = JSON.parse(readFileSync(join(proyecto, 'public', 'edicion.json'), 'utf8'))
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  } catch {
    return {}
  }
}

/** Lo que el Editor cambió de las capas del estilo (`capas` de `public/edicion.json`), por su id. */
function capasDe(proyecto: string): Record<string, unknown> {
  const c = edicionDe(proyecto).capas
  return c && typeof c === 'object' && !Array.isArray(c) ? (c as Record<string, unknown>) : {}
}

/**
 * Guarda lo que el Editor cambió de las capas editables del estilo (Spec 15.P) en `public/edicion.json` → `capas`: por
 * el id de cada capa, solo lo que difiere de la declaración (el `texto`, los `textos` de una tarjeta, `f0` y `f1` en
 * cuadros). Una fila igual a la del estilo (restaurada) quita su cambio; una capa que no es editable, o un estilo cuyo
 * render no las lee, no recibe nada (X6). Lo demás de la edición (las escenas, los subtítulos V8) se queda. La
 * declaración (`src/edicion.json`) no se escribe nunca. Dice si cambió el archivo. Lo llama el guardado del Editor.
 */
export function guardarCapasDelEstilo(proyecto: string, textos: unknown, subtitulos: unknown): boolean {
  let doc: { fps?: unknown; clips?: unknown } | null
  try {
    doc = JSON.parse(readFileSync(join(proyecto, 'src', 'edicion.json'), 'utf8'))
  } catch {
    return false
  }
  const fps = Number(doc?.fps) > 0 ? Number(doc?.fps) : 30
  const declaradas = new Map<string, CapaDeclarada>()
  for (const c of Array.isArray(doc?.clips) ? (doc.clips as CapaDeclarada[]) : [])
    if (c && typeof c === 'object' && typeof c.id === 'string' && esEditable(c)) declaradas.set(c.id, c)
  if (!declaradas.size) return false
  const ed = edicionDe(proyecto)
  const capas: Record<string, CambioDeCapa> = {}
  // Lo guardado de una capa que sigue siendo editable se queda si su fila no llega (un texto vaciado no es fila); el
  // huérfano (hecho sobre otra versión de la capa con ese id) sale.
  for (const [id, v] of Object.entries(capasDe(proyecto))) {
    const c = declaradas.get(id)
    const o = c && vigente(c, v)
    if (o) capas[id] = o
  }
  // Un texto se guarda con sus saltos de línea (`\n`), como los trae el campo del Editor; en una línea de subtítulos,
  // que va en un renglón, un salto es un espacio.
  const cambio = (id: string, texto: string, textos: string[] | undefined, desde: number, hasta: number) => {
    const c = declaradas.get(id)
    if (!c) return
    const linea = tipoDePieza(c.pieza) === 'subtitulo'
    const piezas = linea ? piezasDeTexto(c.html) : piezasConSaltos(c.html)
    const f0 = Math.round(Number(c.f0) || 0)
    const f1 = Math.round(Number(c.f1) || 0)
    const o: CambioDeCapa = {}
    if (tipoDePieza(c.pieza) === 'tarjeta') {
      const nuevos = piezas.map((p, k) => (typeof textos?.[k] === 'string' ? textoConSaltos(textos[k]) : p))
      if (nuevos.some((t, k) => t !== piezas[k])) o.textos = nuevos
    } else {
      const t = linea ? texto.replace(/\s+/g, ' ').trim() : textoConSaltos(texto)
      if (t && t !== piezas.join(' ')) o.texto = t
    }
    const n0 = Math.round(desde * fps)
    const n1 = Math.round(hasta * fps)
    if (n1 > n0) {
      if (n0 !== f0) o.f0 = n0
      if (n1 !== f1) o.f1 = n1
    }
    if (Object.keys(o).length) capas[id] = { ...o, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }
    else delete capas[id]
  }
  const esLinea = (id: string) => tipoDePieza(declaradas.get(id)?.pieza) === 'subtitulo'
  for (const t of normalizarTextos(textos))
    if (t.ref && declaradas.has(t.id) && !esLinea(t.id)) cambio(t.id, t.texto, t.textos, t.desde, t.hasta)
  for (const s of normalizarSubtitulos(subtitulos))
    if (s.ref && esLinea(s.id)) cambio(s.id, s.texto, undefined, s.inicio, s.fin)
  const { capas: _, ...resto } = ed
  const nuevo = Object.keys(capas).length ? { ...resto, capas } : resto
  if (JSON.stringify(nuevo) === JSON.stringify(ed)) return false
  mkdirSync(join(proyecto, 'public'), { recursive: true })
  guardar(join(proyecto, 'public', 'edicion.json'), `${JSON.stringify(nuevo, null, 2)}\n`)
  return true
}

/**
 * Los ids de las filas de texto que salen de la declaración (las de solo lectura), para no guardarlas nunca como
 * propias. Los subtítulos no: los medidos se llaman `sub-N`, como los que el usuario hace con «Auto-subtítulos», y a
 * esos los separa su marca `ref`.
 */
function textosDeclarados(proyecto: string): Set<string> {
  return new Set((leerDeclaracion(proyecto)?.textos ?? []).map((x) => x.id))
}

/**
 * Un `addText` (del MCP o de un agente) nunca toma el id de una capa declarada: con ese id se niega —la capa es de
 * solo lectura—, y sin id recibe el primer `txt-N` libre, el que el Editor le habría dado si no lo usa una capa.
 */
function conIdPropio(a: AccionTimeline, textos: OverlayTexto[], declarados: Set<string>): AccionTimeline {
  if (a?.tipo !== 'addText' || !declarados.size) return a
  const pedido = typeof a.id === 'string' ? a.id.trim() : ''
  if (pedido) {
    if (declarados.has(pedido))
      throw new Error(`«${pedido}» es una capa del estilo: es de solo lectura. Usa otro id para un texto propio.`)
    return a
  }
  let n = textos.length + 1
  if (!declarados.has(`txt-${n}`)) return a
  const propios = new Set(textos.map((t) => t.id))
  while (declarados.has(`txt-${n}`) || propios.has(`txt-${n}`)) n++
  return { ...a, id: `txt-${n}` }
}

/** Las fechas de los clips y de lo que el GET devuelve: si ninguna cambió, se reusa la medición. */
const huellaDe = (proyecto: string, clips: { t: number }[]): string =>
  [
    ...clips.map((c) => c.t),
    ...['recortes.json', join('revision', 'transcripcion.txt'), TRANSCRIPCIONES].map(
      (f) => statSync(join(proyecto, f), { throwIfNoEntry: false })?.mtimeMs
    )
  ].join()

/**
 * La marca de lo guardado de un proyecto (issue 361): todo lo que el Editor lee y vuelve a escribir. El GET la da, el
 * guardado la devuelve, y si ya no es la misma, alguien escribió en medio. Es del contenido y no de la fecha: también ve
 * lo que se cambió a mano en la carpeta, y escribir lo mismo no es un cambio.
 */
function huellaGuardada(proyecto: string): string {
  const h = createHash('sha256')
  const archivo = (f: string) => {
    try {
      h.update(readFileSync(join(proyecto, f)))
    } catch {}
    h.update(`\0${f}\0`)
  }
  archivo('recortes.json')
  // Las capas del estilo: lo declarado, y lo cambiado encima (`guardarCapasDelEstilo`).
  archivo(join('src', 'edicion.json'))
  h.update(JSON.stringify(capasDe(proyecto)))
  try {
    for (const f of readdirSync(join(proyecto, 'voces')).sort()) if (f.endsWith('.json')) archivo(join('voces', f))
  } catch {}
  return h.digest('hex').slice(0, 16)
}

/**
 * Lo que contesta un guardado hecho sobre algo que ya no es lo guardado, sin escribir nada: el Editor lo lee otra vez y
 * junta las dos ediciones (`juntarEdiciones`). Sin `huella` (una página de antes, un script) se guarda como siempre. Se
 * mira justo antes de escribir, sin esperas en medio.
 */
const cambioEnMedio = (proyecto: string, huella: string | undefined) => {
  const ahora = huella === undefined ? huella : huellaGuardada(proyecto)
  return ahora === huella ? undefined : { error: 'La edición cambió mientras tanto.', huella: ahora }
}

/** El GET medido hace un momento sigue valiendo: los clips no cambiaron ni los ajustes. */
const medidas = new Map<string, { huella: string; modo: ModoProyecto; clips: Clip[] }>()

/**
 * La voz generada de cada escena, como la usa `unir.py`: con `voces/personajes.json` y `voces/<nombre>.json`,
 * `voz_tts.py` deja `revision/<nombre>-voz.mp4` (la misma imagen, con la voz). Solo cuando ya existe: antes del primer
 * armado no hay voz que separar. Va fuera de la caché de `medidas`: armar la crea sin tocar los clips.
 */
function conVoz(proyecto: string, modo: ModoProyecto, clips: Clip[]): Clip[] {
  if (modo !== 'clips' || !existsSync(join(proyecto, 'voces', 'personajes.json'))) return clips
  return clips.map((c) => {
    const voz = `revision/${c.nombre}-voz.mp4`
    return existsSync(join(proyecto, 'voces', `${c.nombre}.json`)) && existsSync(join(proyecto, voz))
      ? { ...c, voz }
      : c
  })
}

/* ---------- La voz generada (Spec 15.D) ---------- */

/** Lee un JSON; `undefined` si no está o no se entiende. */
function leerJson(ruta: string): unknown {
  try {
    return JSON.parse(readFileSync(ruta, 'utf8'))
  } catch {
    return undefined
  }
}

/**
 * La voz del proyecto como la lee `voz_tts.py`: el elenco de `voces/personajes.json` y las líneas de `voces/<nombre>.json`
 * de cada escena de `nombres` que lo tenga. `undefined` sin elenco o sin ninguna escena con voz.
 */
export function leerVoces(proyecto: string, nombres: string[]): VocesProyecto | undefined {
  const crudo = leerJson(join(proyecto, 'voces', 'personajes.json'))
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return undefined
  const personajes = Object.fromEntries(
    Object.entries(crudo).filter((e): e is [string, string] => typeof e[1] === 'string')
  )
  const escenas: VocesProyecto['escenas'] = {}
  for (const nombre of nombres) {
    const lineas = leerJson(join(proyecto, 'voces', `${nombre}.json`))
    if (!Array.isArray(lineas) || !lineas.length) continue
    escenas[nombre] = lineas.map((l) => ({
      quien: typeof l?.quien === 'string' ? l.quien : '',
      texto: typeof l?.texto === 'string' ? l.texto : ''
    }))
  }
  return Object.keys(escenas).length ? { personajes, escenas } : undefined
}

/* ---------- La pista de subtítulos (Spec 15.E) ---------- */

/** Lo que guardan `unir.py` y «Auto» de cada clip, relativo al proyecto (`TRANSCRIPCIONES` de `unir.py`). */
const TRANSCRIPCIONES = join('revision', 'transcripcion-clips.json')
type Transcripcion = { huella?: unknown; segmentos?: unknown; fin?: unknown }

function transcripcionesGuardadas(proyecto: string): Record<string, Transcripcion | undefined> {
  const d = leerJson(join(proyecto, TRANSCRIPCIONES))
  return d && typeof d === 'object' ? (d as Record<string, Transcripcion | undefined>) : {}
}

/** Las huellas de los clips chicos ya leídos, por su ruta, con el tamaño y la fecha de cuando se leyeron. */
const huellasDeClips = new Map<string, { clave: string; huella: string }>()

/** La huella de un clip como la apunta `unir.py` (`_huella`): su SHA-256 si pesa menos de 1 MiB, si no tamaño y fecha. */
function huellaDeClip(ruta: string): string {
  const st = statSync(ruta, { bigint: true, throwIfNoEntry: false })
  if (!st?.isFile()) return '-'
  const clave = `${st.size}:${st.mtimeNs}`
  if (st.size >= BigInt(1 << 20)) return clave
  const guardada = huellasDeClips.get(ruta)
  if (guardada?.clave === clave) return guardada.huella
  const huella = createHash('sha256').update(readFileSync(ruta)).digest('hex')
  huellasDeClips.set(ruta, { clave, huella })
  return huella
}

/**
 * Lo que se dice en cada clip, en segundos de su fuente, como lo usa el export para la pista de subtítulos: en una
 * escena con voz generada, su guion (`segmentosDeVoz`); en las demás, lo que oyó Whisper (`unir.py` o «Auto», en
 * `revision/transcripcion-clips.json`) si es del clip de ahora (su huella). `faltan`: los clips que hay que oír.
 */
async function transcripcionesDe(
  proyecto: string,
  clips: Clip[],
  voces: VocesProyecto | undefined
): Promise<{ trans: Record<string, SegmentoVoz[]>; faltan: Clip[] }> {
  const oido = transcripcionesGuardadas(proyecto)
  const enMp4 = voces ? await vozEnMp4(proyecto, voces) : {}
  const trans: Record<string, SegmentoVoz[]> = {}
  const faltan: Clip[] = []
  for (const c of clips) {
    if (c.tipo === 'imagen') continue
    const lineas = c.voz ? voces?.escenas[c.nombre] : undefined
    if (lineas?.length) {
      trans[c.nombre] = segmentosDeVoz(lineas, enMp4[c.nombre] ?? [], c.duracion)
      continue
    }
    const e = oido[c.nombre]
    if (e && Array.isArray(e.segmentos) && e.huella === huellaDeClip(resolve(proyecto, c.ruta)))
      trans[c.nombre] = e.segmentos.flatMap((x): SegmentoVoz[] => {
        const start = Number(x?.start)
        const end = Number(x?.end)
        const text = typeof x?.text === 'string' ? x.text : ''
        return Number.isFinite(start) && end > start && text.trim() ? [{ start, end, text }] : []
      })
    else faltan.push(c)
  }
  return { trans, faltan }
}

/**
 * Los subtítulos que ve el Editor, los que quema el export: los guardados, cada uno anclado en su clip
 * (`proyectarSubtitulos`); sin la clave en `recortes.json`, en un proyecto de clips, la pista automática
 * (`subtitulosDeClips`), y `auto` lo dice.
 */
async function subtitulosDeLaLinea(
  proyecto: string,
  modo: ModoProyecto,
  clips: Clip[],
  guardados: SubtituloItem[] | undefined,
  pos: ResultadoPosiciones
): Promise<{ subtitulos: SubtituloItem[]; auto: boolean }> {
  if (guardados) return { subtitulos: proyectarSubtitulos(guardados, pos), auto: false }
  if (modo !== 'clips') return { subtitulos: [], auto: false }
  const voces = leerVoces(
    proyecto,
    clips.map((c) => c.nombre)
  )
  const subtitulos = subtitulosDeClips(pos, (await transcripcionesDe(proyecto, clips, voces)).trans)
  return { subtitulos, auto: subtitulos.length > 0 }
}

/** El nombre del WAV de una línea en `revision/voz/`: la huella de `_wav_para` de `voz_tts.py` (sha1 del JSON de
 *  `[voz, texto]` como lo escribe Python, con «, » entre los dos). */
export const wavDeLinea = (nombre: string, voz: string, texto: string) =>
  `${nombre}-${createHash('sha1')
    .update(`[${JSON.stringify(voz)}, ${JSON.stringify(texto)}]`)
    .digest('hex')
    .slice(0, 12)}.wav`

/**
 * Lo que suena en `revision/<nombre>-voz.mp4`, línea por línea: lo que dejó `voz_tts.py` en `revision/<nombre>-voz.json`.
 * Un MP4 armado antes de ese archivo suena los WAV de las líneas tal como están, mientras estén todos (se miden); desde
 * la primera que falta no se sabe. Sin MP4, nada suena.
 */
async function enMp4De(proyecto: string, nombre: string, voces: VocesProyecto): Promise<LineaEnMp4[]> {
  const revision = join(proyecto, 'revision')
  if (!existsSync(join(revision, `${nombre}-voz.mp4`))) return []
  const m = leerJson(join(revision, `${nombre}-voz.json`)) as { lineas?: unknown } | undefined
  if (Array.isArray(m?.lineas))
    return m.lineas.map((l) => ({
      voz: typeof l?.voz === 'string' ? l.voz : null,
      texto: typeof l?.texto === 'string' ? l.texto : null,
      dur: Number.isFinite(l?.dur) ? Math.max(0, Number(l.dur)) : 0
    }))
  const out: LineaEnMp4[] = []
  for (const l of voces.escenas[nombre] ?? []) {
    const voz = voces.personajes[l.quien]
    const texto = l.texto.trim()
    const wav = voz ? join(revision, 'voz', wavDeLinea(nombre, voz, texto)) : ''
    if (!wav || !existsSync(wav)) break
    out.push({ voz, texto, dur: await duracionAudio(wav) })
  }
  return out
}

/** Lo que suena en el MP4 de la voz de cada escena con líneas. */
async function vozEnMp4(proyecto: string, voces: VocesProyecto | undefined): Promise<Record<string, LineaEnMp4[]>> {
  const out: Record<string, LineaEnMp4[]> = {}
  if (!voces) return out
  for (const nombre of Object.keys(voces.escenas)) out[nombre] = await enMp4De(proyecto, nombre, voces)
  return out
}

/**
 * Lo que el Editor pide guardar en `voces/`, contra lo que hay: las mismas escenas y el mismo número de líneas, cada
 * una de un personaje del elenco y con texto, y el mismo elenco con voces que ya conoce (`vocesDelElenco`, con las que
 * suenan en los MP4 de la voz: `enMp4`). Añadir o quitar líneas o
 * personajes no se hace desde aquí. Devuelve lo que se escribe, o el error.
 */
export function vocesAGuardar(
  actual: VocesProyecto,
  pedido: unknown,
  enMp4: Record<string, LineaEnMp4[]> = {}
): VocesProyecto | { error: string } {
  const p = pedido as Partial<VocesProyecto> | undefined
  if (!p || typeof p.personajes !== 'object' || typeof p.escenas !== 'object') return { error: 'Faltan las voces.' }
  const nombres = Object.keys(actual.personajes)
  const voces = new Set(vocesDelElenco(actual, enMp4))
  const personajes: Record<string, string> = {}
  for (const n of nombres) {
    const v = (p.personajes as Record<string, unknown>)[n]
    if (typeof v !== 'string' || !voces.has(v)) return { error: `La voz de «${n}» tiene que ser una del elenco.` }
    personajes[n] = v
  }
  if (Object.keys(p.personajes).some((n) => !(n in actual.personajes)))
    return { error: 'Desde el Editor no se añaden personajes.' }
  const escenas: VocesProyecto['escenas'] = {}
  for (const [nombre, lineas] of Object.entries(actual.escenas)) {
    const pedidas = (p.escenas as Record<string, unknown>)[nombre] ?? lineas
    if (!Array.isArray(pedidas) || pedidas.length !== lineas.length)
      return { error: `«${nombre}» tiene que seguir con ${lineas.length} líneas.` }
    escenas[nombre] = []
    for (const l of pedidas) {
      const quien = typeof l?.quien === 'string' ? l.quien : ''
      const texto = typeof l?.texto === 'string' ? l.texto.trim() : ''
      if (!(quien in actual.personajes)) return { error: `«${quien}» no está en el elenco.` }
      if (!texto) return { error: 'El texto de una línea no puede quedar vacío.' }
      escenas[nombre].push({ quien, texto })
    }
  }
  if (Object.keys(p.escenas).some((n) => !(n in actual.escenas))) return { error: 'Esa escena no tiene voz generada.' }
  return { personajes, escenas }
}

/** Escribe en `voces/` lo que cambió (`guardar`, temporal y reemplazo). Dice si escribió algo. */
function escribirVoces(proyecto: string, antes: VocesProyecto, nuevas: VocesProyecto): boolean {
  const texto = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
  let cambio = false
  if (JSON.stringify(antes.personajes) !== JSON.stringify(nuevas.personajes)) {
    guardar(join(proyecto, 'voces', 'personajes.json'), texto(nuevas.personajes))
    cambio = true
  }
  for (const [nombre, lineas] of Object.entries(nuevas.escenas)) {
    if (JSON.stringify(antes.escenas[nombre]) === JSON.stringify(lineas)) continue
    guardar(join(proyecto, 'voces', `${nombre}.json`), texto(lineas))
    cambio = true
  }
  return cambio
}

async function clipsMedidos(proyecto: string): Promise<{ modo: ModoProyecto; clips: Clip[] }> {
  const info = await fuentesDeProyecto(proyecto)
  const crudos = info.fuentes
  const h = huellaDe(proyecto, crudos)
  const guardada = medidas.get(proyecto)
  if (guardada && guardada.huella === h && guardada.modo === info.modo)
    return { modo: guardada.modo, clips: conVoz(proyecto, guardada.modo, guardada.clips) }
  const nombres = new Set(crudos.map((c) => c.nombre))
  const guardados = leerRecortes(proyecto, nombres, duracionesDe(crudos))
  const finAutoPor = info.modo === 'clips' ? finAutoDe(proyecto) : undefined
  const clips: Clip[] = crudos.map((c) => {
    const { t, ...resto } = c
    const r = guardados[c.nombre] ?? ajusteBase()
    return {
      ...resto,
      mtime: Math.round(t),
      ruta: conBarras(resto.ruta),
      src: rutaDeFuente(relative(proyecto, resto.ruta)),
      desde: r.desde,
      hasta: r.hasta,
      transicion: r.transicion,
      ...(r.transicionDur ? { transicionDur: r.transicionDur } : {}),
      ...(r.transicionParams ? { transicionParams: r.transicionParams } : {}),
      finAuto: finAutoPor?.(c),
      quita: r.quita,
      cortes: r.cortes,
      ...(r.velocidad ? { velocidad: r.velocidad } : {}),
      ...(r.reversa ? { reversa: true } : {}),
      ...(r.congelarEn !== undefined ? { congelarEn: r.congelarEn } : {}),
      ...(r.crop ? { crop: r.crop } : {}),
      ...(r.color ? { color: r.color } : {}),
      ...(r.keyframes?.length ? { keyframes: r.keyframes } : {}),
      volumen: r.volumen,
      silencio: r.silencio,
      audioSeparado: r.audioSeparado,
      ...(r.audioOffset ? { audioOffset: r.audioOffset } : {}),
      fadeIn: r.fadeIn,
      fadeOut: r.fadeOut
    }
  })
  medidas.set(proyecto, { huella: h, modo: info.modo, clips })
  return { modo: info.modo, clips: conVoz(proyecto, info.modo, clips) }
}

/**
 * El archivo que nombra un `addMedia`, comprobado: dentro de la carpeta del proyecto (una ruta absoluta de dentro pasa a
 * relativa) y en el disco. Mide los videos y los audios en `largos`, por esa ruta relativa, que devuelve. Lo de fuera del
 * proyecto no entra: copiarlo dentro es cosa del panel Medios (15.I).
 */
async function medioDelProyecto(
  proyecto: string,
  accion: { medio?: unknown; ruta?: unknown },
  largos: Record<string, number>
): Promise<string> {
  const pedida = typeof accion.ruta === 'string' ? accion.ruta.trim() : ''
  const abs = resolve(proyecto, pedida)
  const relativa = relative(resolve(proyecto), abs)
  const ruta = !pedida || isAbsolute(relativa) ? undefined : rutaDeFuente(relativa)
  if (!ruta) throw new Error(`«${pedida}» no está dentro de la carpeta del proyecto.`)
  if (!statSync(abs, { throwIfNoEntry: false })?.isFile()) throw new Error(`«${ruta}» no está en el proyecto.`)
  if (accion.medio === 'video') largos[ruta] = await duracionClip(abs)
  else if (accion.medio === 'audio') largos[ruta] = await duracionAudio(abs)
  return ruta
}

/** Las imágenes encima, con `falta` la que ya no tiene su archivo: el Editor la avisa y el export no sale sin ella. */
const conFalta = (proyecto: string, imagenes: ImagenEncima[]): (ImagenEncima & { falta?: true })[] =>
  imagenes.map((im) =>
    statSync(join(proyecto, im.src), { throwIfNoEntry: false })?.isFile() ? im : { ...im, falta: true }
  )

/** El `nombre` con el que `unir.py` llama al video (`out/<estilo>-<nombre>.mp4`): del mp4 que ya está en `out/`, o la
 *  carpeta del proyecto. */
function nombreDelVideo(proyecto: string, estilo: string): { nombre: string; video?: string } {
  const out = join(proyecto, 'out')
  const pref = estilo ? `${estilo}-` : ''
  let mejor: { f: string; t: number } | undefined
  try {
    for (const f of readdirSync(out).filter((x) => /^.+\.mp4$/i.test(x))) {
      if (pref && !f.startsWith(pref)) continue
      const t = statSync(join(out, f)).mtimeMs
      if (!mejor || t > mejor.t) mejor = { f, t }
    }
  } catch {
    // sin out/: se usará el nombre de la carpeta
  }
  if (mejor) {
    const plano = mejor.f.replace(/\.mp4$/i, '')
    return { nombre: pref && plano.startsWith(pref) ? plano.slice(pref.length) : plano, video: join(out, mejor.f) }
  }
  return { nombre: basename(proyecto) }
}

export function recortes(
  app: string,
  cards: () => Card[],
  sessions: Sessions,
  trabajaEnPieza: (ruta: string) => boolean,
  modeloDefecto: () => string,
  avisar?: (msg: ServerPush) => void,
  /**
   * `papelera`: a dónde va la portada que se cambia (la del sistema; los tests ponen la suya). `ejecutarPortada`: corre
   * Node con estos argumentos (el script de la portada y lo suyo); los tests ponen uno que no abre Chrome.
   */
  {
    papelera = aLaPapelera,
    ejecutarPortada = ejecutarNode,
    finalDe: finalDelEstilo = finalDe
  }: {
    papelera?: (rutas: string[]) => Promise<string[]>
    ejecutarPortada?: (args: string[]) => Promise<void>
    /** El `final.py` del estilo de una card (`finalDe`); los tests ponen uno que anota lo que recibe. */
    finalDe?: (card: Card | undefined) => string | undefined
  } = {}
) {
  const unir = join(app, 'skills', 'video-base', 'scripts', 'unir.py')
  const portadaSinIa = join(app, 'skills', 'video-base', 'scripts', 'portada_sin_ia.mjs')
  const subtitular = join(app, 'skills', 'video-base', 'scripts', 'subtitular.py')
  const vozTts = join(app, 'skills', 'video-base', 'scripts', 'voz_tts.py')

  /** La línea de voz que se está regenerando, por proyecto, y cómo va. Una a la vez por proyecto. */
  const regenerando = new Map<string, { clip: string; indice: number; progreso: number; etapa: string }>()

  /**
   * Regenera la línea `indice` de la escena `clip` con `voz_tts.py linea`: solo su WAV, y el MP4 de la voz de esa
   * escena. Nunca mientras se exporta (el export lee esos archivos), con otra línea en curso o con un agente en la
   * carpeta: 409. Espera a que termine.
   */
  async function regenerarLinea(
    proyecto: string,
    clip: unknown,
    indice: unknown
  ): Promise<{ ok: true } | { error: string; status: number }> {
    if (corriendo.has(proyecto))
      return { error: 'Se está exportando el video: regenera la línea cuando termine.', status: 409 }
    if (regenerando.has(proyecto)) return { error: 'Ya se está regenerando una línea de este video.', status: 409 }
    if (trabajaEnPieza(join(proyecto, 'clips', 'x.mp4')))
      return { error: 'Un agente trabaja en su carpeta. Espera a que termine.', status: 409 }
    const nombre = typeof clip === 'string' ? clip : ''
    const lineas = leerVoces(proyecto, [nombre])?.escenas[nombre]
    if (!lineas) return { error: `La escena «${nombre}» no tiene voz generada.`, status: 404 }
    if (typeof indice !== 'number' || !Number.isInteger(indice) || !lineas[indice])
      return { error: `«${nombre}» no tiene la línea ${String(indice)}.`, status: 400 }
    if (!existsSync(vozTts)) return { error: 'No encuentro voz_tts.py en las skills.', status: 500 }
    const estado = { clip: nombre, indice, progreso: 0, etapa: 'Empezando' }
    regenerando.set(proyecto, estado)
    try {
      return await new Promise((listo) => {
        const proc = spawn(rutaPython(), [...BANDERAS, vozTts, 'linea', proyecto, nombre, String(indice)], {
          windowsHide: true
        })
        let cola = ''
        let buf = ''
        const leer = (t: unknown) => {
          const s = String(t)
          cola = (cola + s).slice(-2000)
          buf += s
          const lineasSalida = buf.split(/\r?\n/)
          buf = lineasSalida.pop() ?? ''
          for (const ln of lineasSalida) {
            const m = /^HERMIT_PROGRESO:\s*(\d{1,3})\|(.+)$/.exec(ln.trim())
            if (m) Object.assign(estado, { progreso: Math.min(100, Number(m[1])), etapa: m[2].trim() })
          }
        }
        proc.stdout?.on('data', leer)
        proc.stderr?.on('data', leer)
        proc.on('error', (e) => listo({ error: `No pude regenerar la línea: ${mensaje(e)}`, status: 500 }))
        proc.on('close', (codigo) => {
          if (codigo === 0) return listo({ ok: true })
          const ultima = cola
            .trim()
            .split(/\r?\n/)
            .filter((l) => !l.startsWith('HERMIT_PROGRESO'))
            .pop()
          listo({ error: ultima || `No pude regenerar la línea (código ${codigo ?? -1}).`, status: 500 })
        })
      })
    } finally {
      regenerando.delete(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
    }
  }

  function cardDeProyecto(proyecto: string): Card | undefined {
    const pAbs = resolve(proyecto)
    return cards().find((c) => {
      if (!c.cwd) return false
      const rel = relative(resolve(c.cwd), pAbs)
      return !!rel && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
    })
  }

  /** La carpeta pedida, con su card: por `sesion` (hilo), `ruta` (MP4) o `proyecto` (dentro de una card). */
  function carpetaPedida({ sesion, ruta, proyecto }: Donde): { proyecto: string; cardId?: string } | null {
    if (sesion) {
      const meta = sessions.meta(sesion)
      if (!meta) return null
      const proyecto = folderOf(meta)
      return tieneFuentesProyecto(proyecto) ? { proyecto, cardId: meta.cardId } : null
    }
    if (proyecto) {
      const abs = resolve(proyecto)
      const card = cardDeProyecto(abs)
      if (!card || !tieneFuentesProyecto(abs)) return null
      return { proyecto: abs, cardId: card.id }
    }
    const video = resolve(ruta ?? '')
    if (!enPiezas(cards(), video)) return null
    const py = proyectoDe(video)
    return { proyecto: py, cardId: cardDeProyecto(py)?.id }
  }

  /**
   * El proyecto del Editor que pide una petición. En una carpeta con varios videos, la del que diga `video` (o su MP4 en
   * `ruta`, o su carpeta en `proyecto`): el que se pide se busca entre los que hay, y nunca forma una ruta. Sin decirlo,
   * con `elPrimero` se abre el primero, y si no, 409 con sus nombres; uno que no está, 404 con los que quedan.
   */
  async function proyectoDePeticion(
    donde: Donde,
    elPrimero = false
  ): Promise<{ proyecto: string; cardId?: string; video?: string; videos?: VideoTerminado[] } | null> {
    const p = carpetaPedida(donde)
    if (!p) return null
    const deUno = basename(dirname(p.proyecto)) === 'editor' && !!cardDeProyecto(dirname(dirname(p.proyecto)))
    const padre = deUno ? dirname(dirname(p.proyecto)) : p.proyecto
    const videos = videosSueltos(padre)
    const porRuta = !donde.sesion && !donde.proyecto && donde.ruta ? resolve(donde.ruta) : undefined
    const pedido =
      donde.video ||
      (deUno ? basename(p.proyecto) : undefined) ||
      videos.find((v) => porRuta && resolve(v.ruta) === porRuta)?.nombre
    if (!videos.length && !pedido) return p
    const nombres = videos.map((v) => `«${v.nombre}»`).join(', ')
    if (!pedido && videos.length > 1 && !elPrimero)
      throw new ErrorHttp(409, `Este proyecto tiene ${videos.length} videos: di cuál en \`video\`. Son ${nombres}.`)
    const video = pedido ? videos.find((v) => v.nombre === pedido) : videos[0]
    if (!video)
      throw new ErrorHttp(
        404,
        videos.length
          ? `Este proyecto no tiene un video «${pedido}». Tiene ${nombres}.`
          : `Este proyecto no tiene varios videos: «${pedido}» sobra en \`video\`.`
      )
    await repartirEdicion(padre, videos)
    return { proyecto: carpetaDelVideo(padre, video.nombre), cardId: p.cardId, video: video.nombre, videos }
  }

  /** Los repartos en marcha, por carpeta: el Editor pide varias cosas a la vez, y todas esperan al mismo. */
  const repartiendo = new Map<string, Promise<void>>()
  function repartirEdicion(padre: string, videos: VideoTerminado[]): Promise<void> {
    const enMarcha = repartiendo.get(padre)
    if (enMarcha) return enMarcha
    const reparto = repartir(padre, videos).finally(() => repartiendo.delete(padre))
    repartiendo.set(padre, reparto)
    return reparto
  }

  /**
   * Lo que se editó cuando la carpeta era un solo proyecto pasa una vez a la carpeta de cada video: su edición
   * (`soloDelClip`), los medios que usa y su copia sin editar. Lo de antes se queda donde estaba, sin tocar. Primero se
   * copia todo y después se escriben los `recortes.json` seguidos, sin esperas en medio: con uno escrito ya está hecho,
   * y nada pisa lo que se edite después.
   */
  async function repartir(padre: string, videos: VideoTerminado[]): Promise<void> {
    const deVideo = (nombre: string) => join(carpetaDelVideo(padre, nombre), 'recortes.json')
    // Un clip que ya salió con su copia limpia (issue 371) nació con lo suyo: ni cuenta como repartido ni se le pisa.
    const deAntes = videos.filter((v) => !leerMaestro(carpetaDelVideo(padre, v.nombre))?.limpia)
    const hecho = () => !deAntes.length || deAntes.some((v) => existsSync(deVideo(v.nombre)))
    const editado = existsSync(join(padre, 'recortes.json'))
    const maestro = leerMaestro(padre)
    if ((!editado && !maestro) || hecho()) return
    const { modo, clips: enLinea } = await clipsMedidos(padre)
    if (modo !== 'post' && !maestro?.limpia) return
    // Mientras estuvo solo, el video se llamaba `video-01` en lo guardado y en su copia sin editar.
    const solo = 'video-01'
    const nuevo = nombreDelSolo(padre, videos, maestro?.fuentes.find((f) => f.nombre === solo)?.origen)
    const seLlama = enLinea.some((c) => c.nombre === solo)
    const crudo = recortesCrudos(padre) as RecortesDoc | undefined
    const linea = await leerDocumento(
      padre,
      nuevo && !seLlama && crudo?.clips ? renombrarClip(crudo, solo, nuevo) : crudo
    )
    const clips = linea.clipsBase.map((c) => (nuevo && c.nombre === solo ? { ...c, nombre: nuevo } : c))
    // Sin nada guardado no hay edición que repartir: solo la copia sin editar.
    const guardada: RecortesDoc = editado ? linea.doc : { version: 2, clips: {} }
    const doc = nuevo ? renombrarClip(guardada, solo, nuevo) : guardada
    const suyos = deAntes.filter((v) => clips.some((c) => c.nombre === v.nombre))
    // El audio separado de un MP4 sigue saliendo de él, que se queda en `out/`: no es un medio que copiar.
    const conSuVideo = (d: RecortesDoc): RecortesDoc => {
      const audios = d.audios?.map((a) => {
        const clip = videoQueNombra(resolve(padre, a.src), clips)
        const suyo = videos.find((v) => v.nombre === clip?.nombre)
        return suyo ? { ...a, src: conBarras(suyo.ruta) } : a
      })
      return audios ? { ...d, audios } : d
    }
    const partes = suyos.map((v) => ({
      v,
      carpeta: carpetaDelVideo(padre, v.nombre),
      doc: conSuVideo(soloDelClip(doc, clips, v.nombre))
    }))
    const copias: { ruta: string; maestro: MaestroDoc }[] = []
    for (const { v, carpeta, doc: suya } of partes) {
      const medios = [...(suya.audios ?? []), ...(suya.imagenes ?? [])].map((m) => m.src)
      for (const src of new Set([...medios, ...(suya.fuentes ?? []).map((f) => f.ruta)])) {
        const rel = rutaDeFuente(src)
        if (rel && statSync(join(padre, rel), { throwIfNoEntry: false })?.isFile())
          await copiarA(join(padre, rel), join(carpeta, rel))
      }
      // Solo el MP4 que escribió el export de la carpeta tiene su original en la copia; los demás lo son ellos mismos.
      const original = clips.find((c) => c.nombre === v.nombre)?.ruta ?? v.ruta
      if (!maestro || resolve(original) === resolve(v.ruta) || resolve(maestro.salida) !== resolve(v.ruta)) continue
      const nombreCopia = join('revision', 'maestro-01.mp4')
      await copiarA(original, join(carpeta, nombreCopia))
      const de = maestro.fuentes.find((f) => resolve(padre, f.maestro) === resolve(original))
      copias.push({
        ruta: join(carpeta, 'revision', 'maestro.json'),
        maestro: {
          modo: 'post',
          salida: v.ruta,
          exportadoMtime: maestro.exportadoMtime,
          exportado: maestro.exportado,
          ...(maestro.limpia ? { limpia: true } : {}),
          fuentes: [{ nombre: v.nombre, origen: v.ruta, maestro: nombreCopia, origenMtime: de?.origenMtime ?? 0 }]
        }
      })
    }
    if (hecho()) return
    try {
      for (const c of copias) guardar(c.ruta, JSON.stringify(c.maestro, null, 2))
      for (const { v, carpeta, doc: suya } of partes) {
        mkdirSync(carpeta, { recursive: true })
        guardar(deVideo(v.nombre), JSON.stringify(suya, null, 1))
      }
    } catch (e) {
      // A medias (un disco lleno) parecería hecho: se quita lo escrito, y la próxima petición lo intenta entero.
      for (const { v } of partes) rmSync(deVideo(v.nombre), { force: true })
      throw e
    }
  }

  async function leerDocumento(
    proyecto: string,
    guardado: unknown = recortesCrudos(proyecto)
  ): Promise<{ modo: ModoProyecto; clipsBase: Clip[]; doc: RecortesDoc }> {
    const { modo, clips } = await clipsMedidos(proyecto)
    const nombres = new Set(clips.map((c) => c.nombre))
    const duraciones = duracionesDe(clips)
    let audios: PistaAudio[] = []
    let orden: string[] = []
    let ajustes: Record<string, AjusteClip> = {}
    let textos: OverlayTexto[] = []
    let imagenes: ImagenEncima[] = []
    let efectos: EfectoEncima[] = []
    // Sin la clave en el archivo sigue sin ella: las acciones del agente guardan este documento.
    let subtitulos: SubtituloItem[] | undefined
    let subEstilo: EstiloSubtitulo | undefined
    let formato: FormatoVideo | undefined
    let exportar: ExportPreset | undefined
    let pistaVideo: EstadoPista | undefined
    let pistaAudio: EstadoPista | undefined
    let audioPistas: Record<string, EstadoPistaAudio> | undefined
    let fuentes: RecortesDoc['fuentes']
    try {
      const crudo = guardado as { [clave: string]: unknown } | undefined
      fuentes = normalizarFuentes(crudo)
      audios = audiosDelDoc(proyecto, crudo)
      ajustes = normalizarRecortes(crudo, nombres, duraciones)
      orden = normalizarOrden(crudo, new Set([...nombres, ...Object.keys(ajustes)]))
      textos = normalizarTextos(crudo)
      imagenes = normalizarImagenes(crudo)
      efectos = normalizarEfectos(crudo)
      subtitulos = subtitulosGuardados(crudo)
      subEstilo = normalizarEstiloSubtitulo(crudo)
      formato = normalizarFormato(crudo)
      exportar = normalizarExport(crudo)
      pistaVideo = normalizarEstadoPista(crudo?.pistaVideo)
      pistaAudio = normalizarEstadoPista(crudo?.pistaAudio)
      audioPistas = normalizarAudioPistas(crudo?.audioPistas)
    } catch {}
    // Las pistas que el Editor muestra de la declaración: el agente las ve y las cambia igual, y la primera acción que
    // guarda las deja en `recortes.json` con sus clips mudos, como el primer guardado del Editor.
    const declaradas =
      modo === 'post' ? pistasDeclaradas(declaracionPost(proyecto, clips), guardado, clips, ajustes) : null
    if (declaradas) {
      audios = declaradas.audios
      for (const c of declaradas.mudos) {
        const ajuste = limpiarAjuste(c, c.duracion)
        if (ajuste) ajustes[c.nombre] = ajuste
      }
    }
    const doc: RecortesDoc = serializarRecortes(ajustes, nombres, audios, orden, {
      textos,
      imagenes,
      efectos,
      subtitulos,
      subEstilo,
      formato,
      exportar,
      pistaVideo,
      pistaAudio,
      audioPistas,
      fuentes
    })
    return { modo, clipsBase: declaradas?.clips ?? clips, doc }
  }

  function estadoConLog(proyecto: string) {
    const e = estadoDe(proyecto)
    const estado = e.estado === 'corriendo' && !corriendo.get(proyecto) ? { ...e, estado: 'interrumpido' as const } : e
    let log = sinEscribir.get(proyecto)?.registro ?? ''
    try {
      log ||= readFileSync(join(proyecto, 'revision', 'rearmar.log'), 'utf8')
    } catch {}
    return { estado, log: log.split('\n').slice(-40).join('\n') }
  }

  /**
   * Lo que el export le pasa a `unir.py`: la card y su estilo, el `nombre` del video, el MP4 que deja (`salida`, su
   * `final`), el formato (el pedido, el guardado o la forma del video) y el preset guardado. La portada sale de lo
   * mismo, y así el Editor la busca y la escribe donde `unir.py` la va a leer.
   */
  async function planDelExport(
    proyecto: string,
    cardId: string | undefined,
    info: Awaited<ReturnType<typeof fuentesDeProyecto>>,
    formatoPedido?: unknown
  ) {
    const card = (cardId ? cards().find((c) => c.id === cardId) : undefined) ?? cardDeProyecto(proyecto)
    const estilo = card?.skill ?? card?.id ?? ''
    const { nombre, video } = nombreDelVideo(proyecto, estilo)
    let formatoGuardado: FormatoVideo | undefined
    let exportar: ExportPreset | undefined
    try {
      const crudoDoc = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
      formatoGuardado = normalizarFormato(crudoDoc)
      exportar = normalizarExport(crudoDoc)
    } catch {}
    const porDefecto = join(proyecto, 'out', `${estilo}-${nombre}.mp4`)
    // `salidaPost`: se edita un MP4 terminado, y el export va a ese MP4.
    const salida = info.salidaPost ?? porDefecto
    const refVideo = info.salidaPost ?? video
    const formato =
      normalizarFormato(formatoPedido) ?? formatoGuardado ?? (refVideo ? await formaDe(refVideo) : 'vertical')
    return { card, estilo, nombre, salida, formato, exportar }
  }

  /**
   * La portada como la ve el export: el archivo que `unir.py` pegaría (`actual`), dónde va una nueva (ese mismo o, sin
   * ninguna, `portada.png`) y si el video sale vertical. En horizontal es la miniatura de YouTube y no entra al video.
   * La de un video suelto es la de su estilo, junto a los demás (`portada/<nombre>`): ahí la buscan también las redes.
   * Si solo hay una para todos, se ve, pero la nueva es suya y la de todos no se toca.
   */
  async function portadaDelExport(proyecto: string, cardId: string | undefined) {
    const { salida, formato } = await planDelExport(proyecto, cardId, await fuentesDeProyecto(proyecto))
    const stem = basename(salida, extname(salida))
    const padre = videoDeCarpeta(proyecto)?.padre
    const actual = portadaDe(padre ?? proyecto, stem)
    const propias = ['png', 'jpg'].map((ext) => join(padre ?? proyecto, 'portada', `${stem}.${ext}`))
    const destino = padre
      ? (propias.find((r) => r === actual) ?? propias[0])
      : (actual ?? join(proyecto, 'portada.png'))
    return { actual, destino, vertical: formato === 'vertical' }
  }

  /** Lo que el Editor sabe de la portada: si hay, su dirección (con su fecha, para que el navegador no la guarde vieja) y
   *  si es vertical. `consulta` nombra el proyecto como lo nombró la petición. */
  function infoPortada(p: { actual: string | null; vertical: boolean }, consulta: string) {
    const t = p.actual ? statSync(p.actual, { throwIfNoEntry: false })?.mtimeMs : undefined
    return t
      ? { existe: true, url: `/api/recortes/portada?${consulta}&v=${Math.round(t)}`, vertical: p.vertical }
      : { existe: false, vertical: p.vertical }
  }

  /** El tamaño y la fecha de un archivo: si cambian, alguien lo reescribió. */
  const firma = (ruta: string) => {
    const st = statSync(ruta, { throwIfNoEntry: false })
    return st ? `${st.size}:${st.mtimeMs}` : ''
  }

  /**
   * Lo que «Deshacer» devuelve, por proyecto: el archivo que se escribió, su firma al escribirlo y la portada de antes
   * (sus bytes; `null` si no había). Vive en memoria: en el disco no queda ninguna copia, y la de antes también está en
   * la Papelera. Solo el último cambio de cada proyecto.
   */
  const portadasPrevias = new Map<
    string,
    { ruta: string; escrita: string; previa: Buffer | null; ajustes?: { ruta: string; previa: Buffer | null } }
  >()

  type Fallo = { error: string; status: number }

  /**
   * Cambia la portada por `imagen`, escalada y recortada a su tamaño; la de antes va a la Papelera. Con `ajustes` (una
   * hecha desde un cuadro), escribe también su `portada.json`, y «Deshacer» devuelve el de antes.
   */
  function cambiarPortada(
    proyecto: string,
    cardId: string | undefined,
    imagen: Buffer,
    ajustes?: (destino: string) => AjustesPortada
  ) {
    return colaPortada(async (): Promise<Fallo | { actual: string; vertical: boolean }> => {
      if (corriendo.has(proyecto))
        return { error: 'Se está exportando el video: cambia la portada cuando termine.', status: 409 }
      const p = await portadaDelExport(proyecto, cardId)
      const nueva = await escalarPortada(imagen, p.vertical, extname(p.destino).toLowerCase() === '.jpg')
      if (!nueva) return { error: 'No pude abrir esa imagen: usa un PNG, un JPG o un WebP.', status: 400 }
      // La que se reemplaza, si la hay: la de todos los videos de la carpeta no es la de este.
      const anterior = p.actual === p.destino ? p.actual : null
      const previa = anterior ? await readFile(anterior) : null
      if (anterior && (await papelera([anterior])).length)
        return {
          error: 'No pude mandar la portada de antes a la Papelera: puede que otro programa la tenga abierta.',
          status: 409
        }
      mkdirSync(dirname(p.destino), { recursive: true })
      guardar(p.destino, nueva)
      let deAjustes: { ruta: string; previa: Buffer | null } | undefined
      if (ajustes) {
        const ruta = jsonDePortada(p.destino)
        deAjustes = { ruta, previa: existsSync(ruta) ? await readFile(ruta) : null }
        guardar(ruta, `${JSON.stringify(ajustes(p.destino), null, 2)}\n`)
      }
      portadasPrevias.set(proyecto, { ruta: p.destino, escrita: firma(p.destino), previa, ajustes: deAjustes })
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      return { actual: p.destino, vertical: p.vertical }
    })
  }

  /** «Deshacer»: la portada nueva va a la Papelera y vuelve la de antes (o ninguna, si no había). */
  function deshacerPortada(proyecto: string) {
    return colaPortada(async (): Promise<Fallo | { ok: true }> => {
      const u = portadasPrevias.get(proyecto)
      if (!u) return { error: 'No hay un cambio de portada que deshacer.', status: 409 }
      if (firma(u.ruta) !== u.escrita) {
        portadasPrevias.delete(proyecto)
        return { error: 'La portada cambió después: ese cambio ya no se puede deshacer.', status: 409 }
      }
      if ((await papelera([u.ruta])).length)
        return {
          error: 'No pude mandar la portada a la Papelera: puede que otro programa la tenga abierta.',
          status: 409
        }
      if (u.previa) guardar(u.ruta, u.previa)
      // Su `portada.json` vuelve con ella; si no había, el que escribió el Editor se quita (es suyo, sin copia que guardar).
      if (u.ajustes?.previa) guardar(u.ajustes.ruta, u.ajustes.previa)
      else if (u.ajustes) rmSync(u.ajustes.ruta, { force: true })
      portadasPrevias.delete(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      return { ok: true }
    })
  }

  /** La línea de tiempo del Editor, para sacar de ella un cuadro: los bloques, su largo y sus cuadros por segundo. */
  async function lineaDelProyecto(proyecto: string) {
    const { clipsBase, doc } = await leerDocumento(proyecto)
    const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
    // Cambia si cambian los clips o la edición: la dirección del cuadro la lleva, y el navegador no guarda uno viejo.
    const version = createHash('sha1')
      .update(`${firma(join(proyecto, 'recortes.json'))}|${clipsBase.map((c) => `${c.ruta}:${c.mtime}`).join(',')}`)
      .digest('hex')
      .slice(0, 12)
    return { pos, fps: doc.exportar?.fps ?? 30, version }
  }

  /** Lo que el diálogo necesita para hacer la portada desde un cuadro. `consulta` nombra el proyecto como la petición. */
  async function ajustesDelDialogo(proyecto: string, cardId: string | undefined, consulta: string) {
    const p = await portadaDelExport(proyecto, cardId)
    const ruta = jsonDePortada(p.destino)
    const guardados = leerAjustes(ruta)
    const { pos, fps, version } = await lineaDelProyecto(proyecto)
    const letra = guardados && letraDe(ruta, guardados.fuente)
    const t = letra ? statSync(letra).mtimeMs : 0
    return {
      ajustes: guardados ?? moduloPortada.normalizarAjustes({}),
      guardados: !!guardados,
      duracion: pos.total,
      fps,
      vertical: p.vertical,
      fuente: letra ? `/api/recortes/portada/fuente?${consulta}&v=${Math.round(t)}` : null,
      version
    }
  }

  /**
   * «Aplicar» la portada desde un cuadro: saca el cuadro de la línea de tiempo, la dibuja con `portada_sin_ia.mjs` fuera
   * del proyecto y la cambia como una importada (`cambiarPortada`). El propuesto, la letra y el color no los cambia el
   * Editor: son del agente y del estilo, y siguen los de `portada.json`.
   */
  async function aplicarPortada(
    proyecto: string,
    cardId: string | undefined,
    crudo: unknown
  ): Promise<Fallo | { actual: string; vertical: boolean }> {
    const pedidos: AjustesPortada | null = moduloPortada.normalizarAjustes(crudo)
    if (!pedidos?.titulo.trim()) return { error: 'Escribe el título de la portada.', status: 400 }
    if (corriendo.has(proyecto))
      return { error: 'Se está exportando el video: cambia la portada cuando termine.', status: 409 }
    const p = await portadaDelExport(proyecto, cardId)
    const ruta = jsonDePortada(p.destino)
    const guardados = leerAjustes(ruta)
    const { pos } = await lineaDelProyecto(proyecto)
    const ajustes: AjustesPortada = {
      ...pedidos,
      t: pedidos.t ?? Math.round(pos.total * 0.4 * 1000) / 1000,
      propuesto: guardados?.propuesto ?? '',
      fuente: guardados?.fuente ?? null,
      color: guardados?.color ?? null
    }
    const cuadro = cuadroEn(pos, ajustes.t as number)
    if (!cuadro) return { error: 'Este video no tiene clips de donde sacar un cuadro.', status: 404 }
    const temporal = mkdtempSync(join(tmpdir(), 'hermit-portada-'))
    try {
      const jpg = await sacarCuadro(cuadro, p.vertical)
      if (!jpg) return { error: 'No pude sacar ese cuadro del video.', status: 500 }
      const fondo = join(temporal, 'cuadro.jpg')
      const salida = join(temporal, 'portada.png')
      writeFileSync(fondo, jpg)
      const letra = letraDe(ruta, ajustes.fuente)
      try {
        await ejecutarPortada([
          portadaSinIa,
          fondo,
          salida,
          ...moduloPortada.banderasDe(ajustes),
          ...(letra ? [`--fuente=${letra}`] : []),
          ...(p.vertical ? [] : ['--horizontal'])
        ])
      } catch (e) {
        return { error: `No pude dibujar la portada: ${mensaje(e)}`, status: 500 }
      }
      const png = existsSync(salida) ? readFileSync(salida) : null
      if (!png?.length) return { error: 'No pude dibujar la portada: el navegador no dejó la imagen.', status: 500 }
      return await cambiarPortada(proyecto, cardId, png, () => ajustes)
    } finally {
      rmSync(temporal, { recursive: true, force: true })
    }
  }

  /**
   * `unir.py` busca la portada dentro de su carpeta, y la de un video suelto está con las de su estilo: se le deja una
   * copia de la de ahora, con su fecha (la clave del export la mira), o ninguna si ya no hay.
   */
  async function traerPortada(proyecto: string): Promise<void> {
    const suyo = videoDeCarpeta(proyecto)
    if (!suyo) return
    const dir = join(proyecto, 'portada')
    rmSync(dir, { recursive: true, force: true })
    const portada = portadaDe(suyo.padre, suyo.video.nombre)
    if (!portada) return
    const copia = join(dir, `${suyo.video.nombre}${extname(portada)}`)
    await copiarA(portada, copia)
    const { atime, mtime } = statSync(portada)
    await utimes(copia, atime, mtime)
  }

  async function lanzarRearme(
    proyecto: string,
    cardId: string | undefined,
    opts?: { formato?: unknown; exportar?: unknown; audio?: PedidoAudio }
  ): Promise<{ ok: true } | { error: string; status: number }> {
    const info = await fuentesDeProyecto(proyecto)
    // Las fuentes declaradas las lee `unir.py` de `recortes.json`: aquí solo las descubiertas (las copias `maestro-*`).
    const clips = info.fuentes.filter((f) => !f.tipo)
    if (!clips.length && !info.declara)
      return { error: 'Ese proyecto no tiene clips o video para exportar.', status: 404 }
    if (trabajaEnPieza(join(proyecto, 'clips', 'x.mp4')))
      return { error: 'Un agente trabaja en su carpeta. Espera a que termine.', status: 409 }
    if (!existsSync(unir)) return { error: 'No encuentro unir.py en las skills.', status: 500 }

    const plan = await planDelExport(proyecto, cardId, info, opts?.formato)
    if (!plan.estilo) return { error: 'No sé de qué estilo es este video.', status: 400 }
    const { card, estilo, nombre, formato } = plan
    const exportPreset = normalizarExport(opts?.exportar) ?? plan.exportar
    // Solo el audio (Spec 15.L): el archivo que deja, junto al MP4, y el audio pedido tiene que estar en la línea.
    const audio = opts?.audio
    if (audio?.audioId && !normalizarAudios(recortesCrudos(proyecto)).some((a) => a.id === audio.audioId))
      return { error: `No hay un audio «${audio.audioId}» en la línea de tiempo.`, status: 400 }
    const salidaAudio = audio ? salidaDeAudio(plan.salida, audio) : undefined
    // Aquí, tras lo último que espera (`formaDe`) y antes de marcarlo: dos «Exportar» seguidos no lanzan dos rearmes.
    if (corriendo.has(proyecto)) return { error: 'Ya se está exportando este video.', status: 409 }
    if (regenerando.has(proyecto))
      return { error: 'Se está regenerando una línea de voz: exporta cuando termine.', status: 409 }
    const python = rutaPython()
    const revision = join(proyecto, 'revision')
    mkdirSync(revision, { recursive: true })
    const audiosTraidos = traerAudios(proyecto)
    // Las escenas que no dicen su guion (Spec 15.F): las del MP4 que hay, hasta que este export acabe bien con las suyas.
    let escenas = estadoDe(proyecto).escenas
    const distintas: EscenaDistinta[] = []
    sinEscribir.delete(proyecto)
    const log = createWriteStream(join(revision, 'rearmar.log'))
    // Sin quien lo escuche, un error del stream (un disco lleno) tumbaría el servidor.
    let falloLog: unknown
    log.on('error', (e) => {
      falloLog ??= e
    })
    // Lo último que se anotó, por si el archivo no se puede escribir.
    let cola = ''
    const anotar = (t: string | Buffer) => {
      log.write(t)
      cola = (cola + String(t)).slice(-4000)
    }
    const extraArgs = [
      ...(exportPreset?.resolucion ? ['--resolucion', exportPreset.resolucion] : []),
      ...(exportPreset?.fps ? ['--fps', String(exportPreset.fps)] : []),
      ...(exportPreset?.bitrate ? ['--bitrate', exportPreset.bitrate] : []),
      ...(exportPreset?.codec ? ['--codec', exportPreset.codec] : []),
      ...(exportPreset?.audioBitrate ? ['--audiobitrate', exportPreset.audioBitrate] : []),
      ...argsSoloAudio(audio),
      ...(audiosTraidos ? ['--audios', audiosTraidos] : [])
    ]

    const exportacion: Exportacion = { cancelado: false, cerrado: false }
    corriendo.set(proyecto, exportacion)
    // Dónde dibuja `unir.py` las máscaras de los efectos. La borra él al acabar, y aquí `acabar`: a uno cancelado se le
    // mata y no llega a borrarla.
    const mascaras = join(tmpdir(), `hermit-efectos-${randomUUID()}`)
    const inicio = Date.now()
    let ultimaEtapa = 'Iniciando'
    // El avance solo sube: el de `final.py` y el de `unir.py` van en tramos distintos de la barra, y nada vuelve atrás.
    let ultimoPct = 0
    let restan: number | undefined
    const etapas: EtapaRearme[] = []
    const guardarEstado = (patch: Partial<Estado>) => {
      // Un avance que llega cuando ya acabó no vuelve a dejarlo «corriendo».
      if (exportacion.cerrado && !patch.estado) return
      const est: Estado = {
        estado: 'corriendo',
        inicio,
        progreso: ultimoPct,
        etapa: ultimaEtapa,
        etapas,
        ...(restan === undefined ? {} : { restan }),
        ...(salidaAudio ? { salidaAudio } : {}),
        ...(escenas?.length ? { escenas } : {}),
        ...patch
      }
      try {
        guardar(join(revision, 'rearmar.json'), JSON.stringify(est))
        const falta = sinEscribir.get(proyecto)
        if (falta) falta.estado = undefined
      } catch {
        sinEscribir.set(proyecto, { ...sinEscribir.get(proyecto), estado: est })
      }
      avisar?.({ type: 'recortes', proyecto, evento: 'render', estado: est })
    }

    // En los estilos del motor (post con `final.py`) la composición lee `public/edicion.json`: si `src/` o `public/`
    // quedaron más nuevos que el MP4 hay que re-dibujarla primero —las copias `maestro-*` y el `--fuentes` se arman
    // después, ya sobre el video nuevo— y luego `unir.py` aplica audio, textos y el preset. Un solo «Exportar MP4».
    // Un video suelto no: el `final.py` rehace la carpeta entera, con los demás.
    const final = info.modo === 'post' && !videoDeCarpeta(proyecto) ? finalDelEstilo(card) : undefined
    const necesitaRender = !!final && renderViejo(proyecto)
    const pctUnir = (p: number) =>
      necesitaRender ? Math.min(99, 65 + Math.round((p / 100) * 35)) : Math.min(99, Math.max(0, p))

    /**
     * Cómo acaba un export, siempre: cierra el registro, espera a que esté entero en el disco (o a que no se pueda
     * escribir) y solo entonces guarda el estado final. Sin `final`, acabó con error. Uno cancelado queda
     * «interrumpido», con el MP4 de antes igual (`unir.py` solo lo reemplaza al acabar). Un programa que no arranca
     * avisa dos veces (`error` y `close`): cuenta la primera.
     */
    const acabar = async (final: Partial<Estado> = {}) => {
      if (exportacion.cerrado) return
      exportacion.cerrado = true
      const como: Partial<Estado> = exportacion.cancelado
        ? { estado: 'interrumpido', cancelado: true, etapa: 'Cancelado' }
        : { estado: 'error', codigo: -1, ...final }
      log.end()
      await finished(log).catch((e) => {
        falloLog ??= e
      })
      if (falloLog)
        sinEscribir.set(proyecto, {
          ...sinEscribir.get(proyecto),
          registro: `${cola.trimEnd()}\nNo se pudo escribir el registro del export: ${mensaje(falloLog)}`
        })
      await rm(mascaras, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
      corriendo.delete(proyecto)
      restan = undefined
      guardarEstado({ ...como, fin: Date.now() })
    }
    /** Un export que no pudo arrancar un programa o preparar lo suyo: el motivo va al registro. */
    const fallar = (err: unknown) => {
      if (!exportacion.cerrado) anotar(String(err))
      return acabar()
    }

    const continuar = async () => {
      let maestroDoc: MaestroDoc | null = null
      let salidaPost = ''
      if (info.salidaPost) {
        const previo = leerMaestro(proyecto)
        salidaPost = plan.salida
        await traerPortada(proyecto)
        // Cuando las fuentes son las copias `maestro-*` de la vez anterior, el origen real está en `previo.fuentes`:
        // tras un `final.py` hay que recopiar desde ahí —la copia quedó con los píxeles del video viejo—.
        const origenDe = new Map((previo?.fuentes ?? []).map((f) => [resolve(join(proyecto, f.maestro)), f.origen]))
        // Copiar un MP4 entero lleva su rato: se copia sin detener el servidor, de uno en uno como antes.
        const fuentesMaestro: MaestroDoc['fuentes'] = []
        for (const [idx, c] of clips.entries()) {
          const nomRel = join('revision', `maestro-${dos(idx + 1)}.mp4`)
          const destAbs = join(proyecto, nomRel)
          const ya = previo?.fuentes.find((f) => f.nombre === c.nombre)
          const origen = origenDe.get(resolve(c.ruta)) ?? c.ruta
          // `c.t` es de cuando llegó la petición: si antes corrió `final.py`, el MP4 ya es otro — se vuelve a mirar.
          const tAhora = statSync(origen, { throwIfNoEntry: false })?.mtimeMs ?? c.t
          // Se copia el video nuevo, nunca el que dejó el export de antes: pisaría el original con lo ya editado.
          // La copia limpia no se toca: el MP4 lleva los textos.
          const conocido =
            previo?.limpia ||
            (ya?.origenMtime && Math.abs(tAhora - ya.origenMtime) <= 25) ||
            (await esElExportado(previo, origen))
          if (resolve(origen) !== resolve(destAbs) && !(ya && conocido && existsSync(destAbs)))
            await copyFile(origen, destAbs)
          fuentesMaestro.push({ nombre: c.nombre, origen, maestro: nomRel, origenMtime: tAhora })
        }
        maestroDoc = {
          modo: 'post',
          salida: salidaPost,
          exportadoMtime: previo?.exportadoMtime,
          exportado: previo?.exportado,
          ...(previo?.limpia ? { limpia: true } : {}),
          fuentes: fuentesMaestro
        }
        guardar(join(revision, 'maestro.json'), JSON.stringify(maestroDoc, null, 2))
        const fuentesJson = join(revision, 'post-fuentes.json')
        guardar(
          fuentesJson,
          JSON.stringify(
            fuentesMaestro.map((f) => {
              const ruta = join(proyecto, f.maestro)
              return { id: f.nombre, ruta, archivos: archivosDelVideo(proyecto, ruta) }
            })
          )
        )
        extraArgs.push('--post', '--fuentes', fuentesJson, '--salida', salidaPost)
        if (previo?.limpia) extraArgs.push('--con-subtitulos')
      }

      // Si se canceló mientras se copiaban las fuentes, no se lanza.
      if (exportacion.cancelado) return acabar()
      anotar(
        `unir.py ${nombre} --estilo ${estilo} --formato ${formato}${extraArgs.length ? ' ' + extraArgs.join(' ') : ''}\n`
      )
      const proc = spawn(
        python,
        [...BANDERAS, unir, nombre, '--estilo', estilo, '--en', proyecto, '--formato', formato, ...extraArgs],
        // `HERMIT_RENDER=editor`: la puerta del guion no para el export, dice qué escenas no coinciden.
        {
          windowsHide: true,
          detached: APARTE,
          env: { ...process.env, HERMIT_RENDER: 'editor', HERMIT_EFECTOS: mascaras }
        }
      )
      exportacion.proc = proc
      if (necesitaRender) guardarEstado({ progreso: 66, etapa: 'Rearmando video' })
      let bufOut = ''
      let motivo = ''
      proc.stdout?.on('data', (t) => {
        const s = String(t)
        anotar(s)
        bufOut += s
        const lines = bufOut.split(/\r?\n/)
        bufOut = lines.pop() ?? ''
        for (const ln of lines) {
          const falta = leerResta(ln)
          if (falta !== undefined) {
            restan = falta ?? undefined
            guardarEstado({})
            continue
          }
          const dicho = leerMotivo(ln)
          if (dicho) {
            motivo = dicho
            continue
          }
          const distinta = leerEscenaDistinta(ln)
          if (distinta) {
            distintas.push(distinta)
            continue
          }
          const l = leerLineaUnir(ln)
          if (!l) continue
          if ('terminada' in l) etapas.push(l.terminada)
          else {
            ultimoPct = Math.max(ultimoPct, pctUnir(l.progreso))
            ultimaEtapa = l.etapa
          }
          guardarEstado({})
        }
      })
      proc.stderr?.on('data', anotar)
      proc.on('close', async (codigo) => {
        if (exportacion.cerrado || exportacion.cancelado) return acabar()
        if (codigo === 0 && maestroDoc && salidaPost) {
          try {
            const { mtimeMs, size } = statSync(salidaPost)
            const anotado = (exportado?: MaestroDoc['exportado']) =>
              guardar(
                join(revision, 'maestro.json'),
                JSON.stringify({ ...maestroDoc, exportadoMtime: mtimeMs, exportado }, null, 2)
              )
            // La fecha, al momento: si Hermit se cierra mientras se lee el MP4, no pasa por uno nuevo.
            anotado()
            medidas.delete(proyecto)
            limpiarRestosPost(proyecto, maestroDoc)
            anotado({ bytes: size, sha256: await sha256De(salidaPost) })
          } catch {}
        }
        if (codigo === 0) escenas = distintas
        await acabar({
          estado: codigo === 0 ? 'listo' : 'error',
          codigo: codigo ?? -1,
          ...(codigo !== 0 && motivo ? { motivo } : {}),
          progreso: codigo === 0 ? 100 : ultimoPct,
          etapa: codigo === 0 ? 'Completado' : ultimaEtapa
        })
        if (codigo === 0) avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
      })
      proc.on('error', fallar)
    }

    const dibujar = (final: string) => {
      guardarEstado({ progreso: 1, etapa: 'Renderizando video' })
      // `HERMIT_RENDER=editor`: el render lo pidió la persona desde el Editor, con sus cambios. Un `final.py` que solo
      // rehace un final ya hecho si se lo piden («El Diff», `--otra-vez`) lo toma como ese pedido
      // (`docs/agents/editor-clips.md`, «Exportar en modo post»).
      const p1 = spawn(python, ['-B', '-X', 'utf8', final], {
        cwd: proyecto,
        env: { ...process.env, HERMIT_SKILLS: SKILLS, HERMIT_RENDER: 'editor' },
        windowsHide: true,
        detached: APARTE
      })
      exportacion.proc = p1
      let buf1 = ''
      p1.stdout?.on('data', (t) => {
        const s = String(t)
        anotar(s)
        buf1 += s
        const lines = buf1.split(/\r?\n/)
        buf1 = lines.pop() ?? ''
        for (const ln of lines) {
          const m = /^(\d{1,3}) %/.exec(ln.trim())
          if (m) {
            ultimoPct = Math.max(ultimoPct, Math.round((Number(m[1]) / 100) * 65))
            guardarEstado({})
          }
        }
      })
      p1.stderr?.on('data', anotar)
      p1.on('close', (codigo) => {
        if (exportacion.cerrado || exportacion.cancelado || codigo !== 0) return acabar({ codigo: codigo ?? -1 })
        ultimaEtapa = 'Rearmando video'
        continuar().catch(fallar)
      })
      p1.on('error', fallar)
    }

    try {
      if (necesitaRender && final) dibujar(final)
      else {
        guardarEstado({ progreso: 2, etapa: info.salidaPost ? 'Preparando exportación' : 'Analizando clips' })
        await continuar()
      }
    } catch (err) {
      await fallar(err)
      throw err
    }
    return { ok: true }
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const q = url.searchParams.get('sesion') ?? ''
    const qr = url.searchParams.get('ruta') ?? ''
    const qp = url.searchParams.get('proyecto') ?? ''
    const qv = url.searchParams.get('video') ?? ''
    /** Dónde trabaja la petición: lo que diga su cuerpo y, lo que no, su dirección. */
    const dondeDe = (d: Donde = {}): Donde => ({
      sesion: d.sesion || q || undefined,
      ruta: d.ruta || qr || undefined,
      proyecto: d.proyecto || qp || undefined,
      video: d.video || qv || undefined
    })
    const comoConsulta = (donde: Donde) =>
      new URLSearchParams(Object.entries(donde).filter((e): e is [string, string] => !!e[1])).toString()
    // Los proxies de la vista previa (`server/proxies.ts`): el proyecto se nombra igual que en las demás rutas.
    if (url.pathname.startsWith('/api/recortes/prox') && req.method === 'GET') {
      const p = await proyectoDePeticion(dondeDe())
      if (!p) return json(res, 404, { error: 'Ese proyecto no tiene clips.' })
      return proxiesApi(req, res, url, p.proyecto, () => clipsDe(p.proyecto))
    }
    // El sonido de un clip al revés, por bloques, para la vista previa (`server/sonido-reves.ts`).
    if (url.pathname === '/api/recortes/reves' && req.method === 'GET') {
      const p = await proyectoDePeticion(dondeDe())
      if (!p) return json(res, 404, { error: 'Ese proyecto no tiene clips.' })
      const src = await archivoPedido(p.proyecto, url)
      if ('error' in src) return json(res, src.status, { error: src.error })
      return servirReves(res, src.ruta, url.searchParams)
    }
    // El catálogo de sonidos del panel Medios y cada sonido para escucharlo: de las skills, no de un proyecto.
    if (url.pathname === '/api/recortes/sonidos' && req.method === 'GET') {
      const sonidos = await catalogoSonidos()
      json(res, 200, { sonidos: sonidos.map(({ ruta: _r, ...s }) => s) })
      return true
    }
    if (url.pathname === '/api/recortes/sonido' && req.method === 'GET') {
      const ruta = await archivoDeSonido(url.searchParams.get('id') ?? '')
      if (!ruta) {
        json(res, 404, { error: 'Ese sonido no está.' })
        return true
      }
      servir(req, res, ruta, 'no-cache')
      return true
    }
    // «Usar en video»: las imágenes de la biblioteca que la persona manda a un video.
    if (url.pathname.startsWith('/api/recortes/enviadas'))
      return usarEnVideoApi(req, res, url, {
        app,
        cards: cards(),
        sessions,
        proyectoDe: proyectoDePeticion,
        seAbre: tieneFuentesProyecto,
        videosDe: videosSueltos,
        carpetaDelVideo,
        exportando: (proyecto) => corriendo.has(proyecto),
        avisar: (proyecto) =>
          avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })
      })
    // Importar de la computadora: el cuerpo crudo, como «Añadir música». Un audio a `audio/`; un video a `videos/` y una
    // foto a `imagenes/`, que la interfaz pone en la pista principal (Spec 15.I).
    if (url.pathname === '/api/recortes/importar' && req.method === 'POST') {
      const p = await proyectoDePeticion(dondeDe())
      if (!p) {
        req.resume()
        json(res, 404, { error: 'Ese hilo no tiene clips para recortar.' })
        return true
      }
      const medio = await importarMedio(req, p.proyecto, url.searchParams.get('nombre') ?? '')
      if (medio) json(res, 200, { ok: true, ...medio })
      else
        json(res, 400, {
          error:
            'Sube un video (.mp4, .mov, .webm), una foto (.png, .jpg, .webp) o un audio (.mp3, .wav, .m4a, .ogg, .aac, .flac) de verdad, de menos de 100 MB.'
        })
      return true
    }
    // La portada: verla, cambiarla por una imagen de la computadora (cuerpo crudo) y deshacer el último cambio. Y
    // hacerla desde un cuadro del video: sus ajustes, el cuadro, la letra y «Aplicar».
    if (url.pathname.startsWith('/api/recortes/portada') && (req.method === 'GET' || req.method === 'POST')) {
      const sub = url.pathname.slice('/api/recortes/portada'.length)
      const esDeshacer = sub === '/deshacer' && req.method === 'POST'
      const esAplicar = sub === '/aplicar' && req.method === 'POST'
      const esLectura = ['/ajustes', '/cuadro', '/fuente'].includes(sub) && req.method === 'GET'
      if (sub !== '' && !esDeshacer && !esAplicar && !esLectura) return false
      const d: z.output<typeof PedidoPortada> = esDeshacer || esAplicar ? await cuerpo(req, PedidoPortada) : {}
      const donde = dondeDe(d)
      const p = await proyectoDePeticion(donde)
      if (!p) {
        req.resume()
        return json(res, 404, { error: 'Ese proyecto no tiene clips.' })
      }
      const consulta = comoConsulta(donde)
      if (sub === '/ajustes') return json(res, 200, await ajustesDelDialogo(p.proyecto, p.cardId, consulta))
      if (sub === '/cuadro') {
        const t = Number(url.searchParams.get('t') ?? Number.NaN)
        if (!Number.isFinite(t)) return json(res, 400, { error: 'Falta el segundo del cuadro.' })
        const [{ pos }, { vertical }] = await Promise.all([
          lineaDelProyecto(p.proyecto),
          portadaDelExport(p.proyecto, p.cardId)
        ])
        const cuadro = cuadroEn(pos, t)
        const jpg = cuadro && (await sacarCuadro(cuadro, vertical))
        if (!jpg) return json(res, 404, { error: 'No hay un cuadro en ese segundo.' })
        // La dirección lleva la versión de la línea de tiempo: el mismo segundo de la misma edición es el mismo cuadro.
        res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' })
        res.end(jpg)
        return true
      }
      if (sub === '/fuente') {
        const ruta = jsonDePortada((await portadaDelExport(p.proyecto, p.cardId)).destino)
        const letra = letraDe(ruta, leerAjustes(ruta)?.fuente ?? null)
        if (!letra) return json(res, 404, { error: 'La portada no tiene letra propia.' })
        return servir(req, res, letra, 'no-cache')
      }
      if (esAplicar) {
        const r = await aplicarPortada(p.proyecto, p.cardId, d.ajustes)
        if ('error' in r) return json(res, r.status, { error: r.error })
        return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
      }
      if (req.method === 'GET') {
        const { actual } = await portadaDelExport(p.proyecto, p.cardId)
        if (!actual) return json(res, 404, { error: 'El proyecto aún no tiene portada.' })
        return servir(req, res, actual, 'no-cache')
      }
      if (esDeshacer) {
        const r = await deshacerPortada(p.proyecto)
        if ('error' in r) return json(res, r.status, { error: r.error })
        return json(res, 200, {
          ok: true,
          portada: infoPortada(await portadaDelExport(p.proyecto, p.cardId), consulta)
        })
      }
      const imagen = await bytes(req, { max: MAX_IMAGEN, aviso: 'Sube una imagen de menos de 40 MB.' })
      if (!imagen.length) return json(res, 400, { error: 'Sube una imagen de menos de 40 MB.' })
      const r = await cambiarPortada(p.proyecto, p.cardId, imagen)
      if ('error' in r) return json(res, r.status, { error: r.error })
      return json(res, 200, { ok: true, portada: infoPortada(r, consulta) })
    }
    // La voz generada: guardar las líneas y el elenco, regenerar una línea y cómo va.
    if (url.pathname.startsWith('/api/recortes/voz')) {
      const sub = url.pathname.slice('/api/recortes/voz'.length)
      const esEstadoVoz = sub === '/estado' && req.method === 'GET'
      const esRegenerar = sub === '/regenerar' && req.method === 'POST'
      const esGuardarVoz = sub === '' && req.method === 'POST'
      if (!esEstadoVoz && !esRegenerar && !esGuardarVoz) return false
      const d: z.output<typeof PedidoVoz> = esEstadoVoz ? {} : await cuerpo(req, PedidoVoz)
      const p = await proyectoDePeticion(dondeDe(d))
      if (!p) return json(res, 404, { error: 'Ese proyecto no tiene clips.' })
      if (esEstadoVoz) return json(res, 200, { regenerando: regenerando.get(p.proyecto) ?? null })
      if (esRegenerar) {
        const r = await regenerarLinea(p.proyecto, d.clip, d.indice)
        return 'error' in r ? json(res, r.status, { error: r.error }) : json(res, 200, { ok: true })
      }
      const { clips } = await clipsMedidos(p.proyecto)
      const actual = leerVoces(
        p.proyecto,
        clips.map((c) => c.nombre)
      )
      if (!actual) return json(res, 404, { error: 'Este video no tiene voz generada.' })
      const nuevas = vocesAGuardar(actual, d.voces, await vozEnMp4(p.proyecto, actual))
      const cambio = cambioEnMedio(p.proyecto, d.huella)
      if (cambio) return json(res, 409, cambio)
      if ('error' in nuevas) return json(res, 400, { error: nuevas.error })
      const escrito = escribirVoces(p.proyecto, actual, nuevas)
      const huella = huellaGuardada(p.proyecto)
      if (escrito) avisar?.({ type: 'recortes', proyecto: p.proyecto, evento: 'timeline', huella })
      return json(res, 200, { ok: true, voces: nuevas, huella })
    }
    const esGet = url.pathname === '/api/recortes' && req.method === 'GET'
    const esTimelineGet =
      (url.pathname === '/timeline' || url.pathname === '/api/recortes/timeline') && req.method === 'GET'
    const esAudios = url.pathname === '/api/recortes/audios' && req.method === 'GET'
    const esEstado = (url.pathname === '/api/recortes/estado' || url.pathname === '/estado') && req.method === 'GET'
    const esTiras = url.pathname === '/api/recortes/tiras' && req.method === 'GET'
    const esHoja = url.pathname === '/api/recortes/tiras/hoja' && req.method === 'GET'
    const esOnda = url.pathname === '/api/recortes/onda' && req.method === 'GET'
    const esGuardar = url.pathname === '/api/recortes' && req.method === 'POST'
    const esAcciones =
      (url.pathname === '/timeline/acciones' || url.pathname === '/api/recortes/acciones') && req.method === 'POST'
    const esMedio = url.pathname === '/api/recortes/medio' && req.method === 'POST'
    const esAutoSubs = url.pathname === '/api/recortes/subtitulos' && req.method === 'POST'
    const esRearmar = url.pathname === '/api/recortes/rearmar' && req.method === 'POST'
    const esCancelar = url.pathname === '/api/recortes/cancelar' && req.method === 'POST'
    const esHilo = url.pathname === '/api/recortes/hilo' && req.method === 'POST'
    const esNuevo = url.pathname === '/api/recortes/nuevo' && req.method === 'POST'
    if (
      !esGet &&
      !esTimelineGet &&
      !esAudios &&
      !esEstado &&
      !esTiras &&
      !esHoja &&
      !esOnda &&
      !esGuardar &&
      !esAcciones &&
      !esMedio &&
      !esAutoSubs &&
      !esRearmar &&
      !esCancelar &&
      !esHilo &&
      !esNuevo
    )
      return false

    // El proyecto vacío (Spec 15.H): el hilo de una card de video y su carpeta, con un `recortes.json` que declara sus
    // fuentes (ninguna) y sus subtítulos (ninguno, hasta que los pidan). Sin mandarle nada al agente, como «Abrir su
    // hilo»: el usuario arma el video en el Editor, y el agente entra solo si le escribe.
    if (esNuevo) {
      const d = await cuerpo(req, PedidoNuevo)
      const card = cards().find((c) => c.id === d.cardId)
      if (!card || !esDeVideo(card)) return (json(res, 404, { error: 'Esa card no hace videos.' }), true)
      if (card.soloCreador && !permite('privadas'))
        return (json(res, 403, { error: 'Esa card es solo del creador de Hermit.' }), true)
      const nombre = typeof d.nombre === 'string' ? d.nombre.trim().slice(0, 80) : ''
      mkdirSync(card.cwd, { recursive: true })
      // La carpeta, como la de cualquier pieza: las palabras de su nombre o, sin nombre, `video-MMDD-HHMM`.
      const carpeta = carpetaDePieza(sessions, card, nombre)
      const titulo = nombre || 'Video manual'
      const proyecto = join(card.cwd, carpeta)
      mkdirSync(proyecto)
      const doc: RecortesDoc = {
        version: 2,
        clips: {},
        fuentes: [],
        subtitulos: [],
        formato: normalizarFormato({ formato: d.formato }) ?? 'vertical'
      }
      guardar(join(proyecto, 'recortes.json'), JSON.stringify(doc, null, 1))
      const meta = sessions.create({ cardId: card.id, title: titulo, model: modeloDefecto(), cwd: card.cwd, carpeta })
      return (json(res, 200, { id: meta.id, proyecto }), true)
    }

    // «Abrir su hilo»: un video de clips hecho desde otro chat (una frutinovela pedida en «Nuevo estilo») no tiene
    // hilo propio; se le crea uno de su card que ya apunta a la carpeta del proyecto —sin mandar mensaje, así que
    // no gasta agente— y el usuario cae en su pestaña Video con la línea de tiempo y el editor.
    if (esHilo) {
      const d = await cuerpo(req, PedidoHilo)
      const card = cards().find((c) => c.id === d.cardId)
      const video = resolve(d.ruta ?? '')
      if (!card?.etapas?.length || !enPiezas(cards(), video))
        return (json(res, 404, { error: 'Ese video no tiene clips para recortar.' }), true)
      const proyecto = proyectoDe(video)
      const rel = relative(card.cwd, proyecto)
      if (!rel || rel === '..' || isAbsolute(rel) || rel.includes(sep))
        return (json(res, 400, { error: 'Ese proyecto no está en la carpeta de su estilo.' }), true)
      const yaEsta = sessions.list().find((s) => s.cardId === card.id && resolve(folderOf(s)) === resolve(proyecto))
      if (yaEsta) return (json(res, 200, { id: yaEsta.id }), true)
      // El chat que lo hizo desde otra card (una frutinovela pedida en «Nuevo estilo») se adopta: pasa a la card del
      // estilo y a la carpeta del proyecto, y amanece con sus pestañas de video. Si no aparece, nace un hilo vacío.
      const aguja = proyecto.replaceAll('/', '\\')
      const donor =
        sessions.buscaEnHistorial(aguja, aguja.replaceAll('\\', '\\\\'), proyecto) ??
        sessions.buscaEnHistorial(basename(proyecto))
      if (donor) {
        sessions.adoptar(donor, { cardId: card.id, cwd: card.cwd, carpeta: rel, title: basename(proyecto) })
        return (json(res, 200, { id: donor }), true)
      }
      const meta = sessions.create({
        cardId: card.id,
        title: basename(proyecto),
        model: modeloDefecto(),
        cwd: card.cwd,
        carpeta: rel
      })
      return (json(res, 200, { id: meta.id }), true)
    }

    let donde: Donde
    let recs: unknown
    let huellaPedida: string | undefined
    let cardIdPeticion: string | undefined
    let medio: { origen?: unknown; id?: unknown } = {}
    let formatoPeticion: unknown
    let exportarPeticion: unknown
    let audioPeticion: { soloAudio?: unknown; audioId?: unknown } = {}
    let accionesBody: { accion?: AccionTimeline; acciones?: AccionTimeline[] } | undefined
    if (esGet || esTimelineGet || esAudios || esEstado || esTiras || esHoja || esOnda) {
      donde = dondeDe()
    } else {
      const d: z.output<typeof PedidoEditor> & { huella?: string } = await cuerpo(
        req,
        esGuardar ? PedidoGuardar : PedidoEditor,
        { max: MAX_EDITOR }
      )
      donde = { sesion: d.sesion, ruta: d.ruta, proyecto: d.proyecto, video: d.video }
      recs = d.recortes
      huellaPedida = d.huella
      cardIdPeticion = d.cardId
      medio = { origen: d.origen, id: d.id }
      formatoPeticion = d.formato
      exportarPeticion = d.exportar
      audioPeticion = { soloAudio: d.soloAudio, audioId: d.audioId }
      // Cada acción la comprueba quien la aplica: aquí solo se sabe que es un objeto.
      if (esAcciones) accionesBody = { accion: d.accion, acciones: d.acciones } as typeof accionesBody
    }

    const p = await proyectoDePeticion(donde, esGet)
    if (!p)
      return (
        json(res, esGet || esTimelineGet || esAudios || esEstado || esTiras || esHoja || esOnda ? 404 : 403, {
          error: donde.sesion ? 'Ese hilo no tiene clips para recortar.' : 'Fuera de las carpetas de tus piezas'
        }),
        true
      )
    const { proyecto } = p
    const cardId = p.cardId ?? cardIdPeticion
    await quitarExportPropio(proyecto)

    // Las tiras de fotogramas de la línea de tiempo (`server/tiras.ts`): el índice de cada fuente y sus hojas.
    if (esTiras) return (json(res, 200, { fuentes: await indicesDe(proyecto, await clipsDe(proyecto)) }), true)
    if (esHoja) {
      await servirHoja(res, proyecto, url.searchParams.get('v') ?? '', url.searchParams.get('hoja') ?? '')
      return true
    }

    if (esOnda) {
      const src = await archivoPedido(proyecto, url)
      if ('error' in src) return json(res, src.status, { error: src.error })
      return (servirOnda(res, src.ruta), true)
    }

    if (esAudios) {
      json(res, 200, { audios: conNombresDeCopias(proyecto, await audiosDe(proyecto)) })
      return true
    }

    // Música de `data/musica` o un sonido del catálogo, copiado al proyecto (una copia por contenido). Una foto de «Mis
    // imágenes», igual, a `imagenes/`: solo la que la galería lista como imagen terminada.
    if (esMedio) {
      const id = typeof medio.id === 'string' ? medio.id : ''
      if (medio.origen === 'imagen') {
        const pieza = imagenPieza(cards(), sessions, id)
        if (!pieza) json(res, 404, { error: 'Esa imagen ya no está en «Mis imágenes».' })
        else json(res, 200, { ok: true, imagen: await copiarImagenAlProyecto(proyecto, pieza.ruta, pieza.titulo) })
        return true
      }
      let origen: string | undefined
      let nombre = ''
      if (medio.origen === 'musica') {
        origen = archivoDePista(id)
        nombre = listaPistas().find((x) => x.nombre === id)?.titulo ?? basename(id, extname(id))
      } else if (medio.origen === 'sonido') {
        const s = (await catalogoSonidos()).find((x) => x.id === id)
        origen = s?.ruta
        nombre = s?.nombre ?? ''
      }
      if (!origen) {
        json(res, 404, { error: 'Ese medio ya no está en la biblioteca.' })
        return true
      }
      json(res, 200, { ok: true, audio: await copiarAlProyecto(proyecto, origen, nombre) })
      return true
    }

    if (esAutoSubs) {
      if (trabajaEnPieza(proyecto))
        return (json(res, 409, { error: 'El hilo está editando el vídeo ahora mismo.' }), true)
      // «Auto» (Spec 15.E): lo que se dice en cada clip que se ve, en su segundo de salida de la línea guardada, con la
      // regla del export. Lo ya oído (`revision/transcripcion-clips.json`) no se vuelve a transcribir; las escenas con
      // voz generada van con su guion. Solo los clips que faltan pasan por `subtitular.py`, uno por uno.
      const { modo, clipsBase, doc } = await leerDocumento(proyecto)
      if (!clipsBase.some((c) => c.tipo !== 'imagen'))
        return (json(res, 404, { error: 'No encontré vídeo o clips para transcribir.' }), true)
      const voces =
        modo === 'clips'
          ? leerVoces(
              proyecto,
              clipsBase.map((c) => c.nombre)
            )
          : undefined
      const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
      const enLinea = new Set(pos.eff.map((e) => e.c.fuente ?? e.c.nombre))
      const deLaLinea = clipsBase.filter((c) => enLinea.has(c.nombre))
      let { trans, faltan } = await transcripcionesDe(proyecto, deLaLinea, voces)
      let idioma: string | undefined
      if (faltan.length) {
        const revDir = join(proyecto, 'revision')
        mkdirSync(revDir, { recursive: true })
        const fuentesJson = join(revDir, 'subs-fuentes.json')
        guardar(fuentesJson, JSON.stringify(faltan.map((f) => ({ id: f.nombre, ruta: resolve(proyecto, f.ruta) }))))
        const python = rutaPython()
        const resSub = await new Promise<{ ok: true; idioma?: string } | { ok: false; error: string }>(
          (resolveProc) => {
            const proc = spawn(python, [...BANDERAS, subtitular, '--en', proyecto, '--fuentes', fuentesJson], {
              cwd: app,
              windowsHide: true
            })
            let out = ''
            let err = ''
            proc.stdout?.on('data', (c) => {
              out += String(c)
            })
            proc.stderr?.on('data', (c) => {
              err += String(c)
            })
            proc.on('close', (code) => {
              if (code !== 0) {
                const msg =
                  (err || out).trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 320) ||
                  `Error al transcribir (código ${code ?? -1})`
                return resolveProc({ ok: false, error: msg })
              }
              try {
                const parsed = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop() ?? '{}')
                resolveProc({ ok: true, idioma: typeof parsed.idioma === 'string' ? parsed.idioma : undefined })
              } catch (e) {
                resolveProc({ ok: false, error: `Respuesta inválida al transcribir: ${mensaje(e)}` })
              }
            })
            proc.on('error', (e) => resolveProc({ ok: false, error: String(e) }))
          }
        )
        if (!resSub.ok) return (json(res, 500, { error: resSub.error }), true)
        idioma = resSub.idioma
        ;({ trans, faltan } = await transcripcionesDe(proyecto, deLaLinea, voces))
      }
      const subtitulos = subtitulosDeClips(pos, trans)
      if (!subtitulos.length) return (json(res, 422, { error: 'No se detectó voz audible para subtitular.' }), true)
      return (json(res, 200, { ok: true, ...(idioma ? { idioma } : {}), subtitulos }), true)
    }

    if (esGet) {
      // Al abrir el proyecto (la primera lectura del Editor, aún sin historial de deshacer) se borran las copias del
      // panel Medios que ya no usa ningún audio guardado. Nunca mientras se exporta: el export las está leyendo.
      if (url.searchParams.get('abrir') === '1' && !corriendo.has(proyecto)) await limpiarCopias(proyecto)
      // Antes de leer: si algo cambia a mitad de la lectura, la marca es la vieja y el siguiente guardado vuelve a leer.
      const huella = huellaGuardada(proyecto)
      const { modo, clips } = await clipsMedidos(proyecto)
      const nombres = new Set(clips.map((c) => c.nombre))
      const duraciones = duracionesDe(clips)
      let audios: PistaAudio[] = []
      let orden: string[] = []
      let fuentes: RecortesDoc['fuentes']
      let copias: Record<string, AjusteClip> = {}
      let textos: OverlayTexto[] = []
      let imagenes: ImagenEncima[] = []
      let efectos: EfectoEncima[] = []
      let subtitulos: SubtituloItem[] = []
      let subEstilo: EstiloSubtitulo | undefined
      let formato: FormatoVideo | undefined
      let exportar: ExportPreset | undefined
      let pistaVideo: EstadoPista | undefined
      let pistaAudio: EstadoPista | undefined
      let audioPistas: Record<string, EstadoPistaAudio> | undefined
      let guardado: unknown
      let clipsGuardados: Record<string, AjusteClip> = {}
      try {
        const crudo = JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8'))
        guardado = crudo
        fuentes = normalizarFuentes(crudo)
        audios = audiosDelDoc(proyecto, crudo)
        clipsGuardados = normalizarRecortes(crudo, nombres, duraciones)
        for (const [k, v] of Object.entries(clipsGuardados)) {
          if (!nombres.has(k)) copias[k] = v
        }
        orden = normalizarOrden(crudo, new Set([...nombres, ...Object.keys(copias)]))
        textos = normalizarTextos(crudo)
        imagenes = normalizarImagenes(crudo)
        efectos = normalizarEfectos(crudo)
        subtitulos = normalizarSubtitulos(crudo)
        subEstilo = normalizarEstiloSubtitulo(crudo)
        formato = normalizarFormato(crudo)
        exportar = normalizarExport(crudo)
        pistaVideo = normalizarEstadoPista(crudo?.pistaVideo)
        pistaAudio = normalizarEstadoPista(crudo?.pistaAudio)
        audioPistas = normalizarAudioPistas(crudo?.audioPistas)
      } catch {}
      // Los subtítulos tampoco se inventan: solo salen los de `recortes.json` (los que el usuario puso a mano o con
      // «Auto-subtítulos») más los de la skill, que son de referencia (`ref`) y los rellena la declaración de abajo —
      // ya quemados en el MP4, así que la previa no los dibuja. Lo que la skill declaró al montar el video
      // (`src/edicion.json`) rellena lo que `recortes.json` todavía no tiene, y así el Editor muestra el video por
      // partes —voz, música, efectos, textos, subtítulos— sin que la skill cambie nada. Frutinovela (modo `clips`)
      // manda con su `recortes.json`, y lo ya guardado no se toca.
      let clipsRespuesta = clips
      let escenasDecl: { nombre: string; desde: number; hasta: number }[] = []
      let subtitulosPropios = false
      if (modo === 'post') {
        const decl = declaracionPost(proyecto, clips)
        if (decl) {
          const declaradas = pistasDeclaradas(decl, guardado, clips, clipsGuardados)
          if (declaradas) {
            audios = declaradas.audios
            clipsRespuesta = declaradas.clips
          }
          // Los textos van quemados en el MP4: sus filas son de referencia (`ref`) —se ven y se recorren, pero ni se
          // guardan ni se vuelven a quemar— así que siempre se rearman de la declaración vigente.
          textos = [...textos.filter((t) => !t.ref), ...decl.textos]
          // Los subtítulos de la skill son de referencia (`ref`): los declarados entran mientras el usuario no tenga
          // los suyos guardados, y los `ref` guardados de antes se descartan —la declaración vigente manda.
          if (decl.subtitulos.length) subtitulos = [...subtitulos.filter((s) => !s.ref), ...decl.subtitulos]
          // El estilo propio de esos subtítulos (el karaoke del explicativo): es la base de la previa fiel; lo que
          // el usuario guarde en `recortes.json` manda sobre él, y el `edicion.json` del video (V8) manda en el render.
          // El contenido no se edita a mano (lo mide la voz), así que la declaración es siempre la verdad.
          if (decl.estiloSubtitulos) {
            subtitulosPropios = true
            if (decl.subtitulos.length) subtitulos = decl.subtitulos
            if (!subEstilo) subEstilo = decl.estiloSubtitulos
            // Si el Editor guardó las frases (`edicion.json` → `subtitulos.frases`), esas son las que el render
            // dibuja: la línea y el inspector muestran el contenido efectivo, no el medido por la voz.
            const edicionFile = join(proyecto, 'public', 'edicion.json')
            if (existsSync(edicionFile)) {
              try {
                const ed = JSON.parse(readFileSync(edicionFile, 'utf8')) as {
                  subtitulos?: {
                    frases?: {
                      palabras?: {
                        t?: unknown
                        s?: unknown
                        e?: unknown
                        clave?: unknown
                        caja?: unknown
                        icono?: unknown
                      }[]
                    }[]
                  }
                }
                const frases = ed?.subtitulos?.frases
                if (Array.isArray(frases) && frases.length) {
                  const items = frases
                    .map((fr, i) => {
                      const palabras = (fr?.palabras ?? []).filter(
                        (
                          p
                        ): p is { t: string; s: number; e: number; clave?: unknown; caja?: unknown; icono?: unknown } =>
                          !!p && typeof p.t === 'string' && typeof p.s === 'number' && typeof p.e === 'number'
                      )
                      if (!palabras.length) return null
                      return {
                        id: `sub-${i + 1}`,
                        inicio: palabras[0].s,
                        fin: palabras[palabras.length - 1].e,
                        texto: palabras.map((p) => p.t).join(' '),
                        palabras: palabras.map((p) => ({
                          t: p.t,
                          s: p.s,
                          e: p.e,
                          ...(p.clave ? { clave: true } : {}),
                          ...(p.caja ? { caja: true } : {}),
                          ...(p.icono != null ? { icono: String(p.icono) } : {})
                        })),
                        ref: true as const
                      }
                    })
                    .filter((x): x is NonNullable<typeof x> => !!x)
                  if (items.length) subtitulos = items
                }
              } catch {}
            }
          }
          // Las escenas del montaje: la línea las marca aunque el motor en vivo ya no corra.
          escenasDecl = decl.escenas
        }
      }
      const voces = modo === 'clips' ? leerVoces(proyecto, [...nombres]) : undefined
      // La pista de subtítulos (Spec 15.E): la que quema el export, en su segundo de salida. Sin la clave guardada, la
      // automática; guardarla (`subtitulosAuto` del Editor) la hace de la persona.
      let subtitulosAuto = false
      const posSubs = calcularPosiciones(clipsRespuesta, clipsGuardados, orden)
      if (modo === 'clips') {
        const linea = await subtitulosDeLaLinea(proyecto, modo, clips, subtitulosGuardados(guardado), posSubs)
        subtitulos = linea.subtitulos
        subtitulosAuto = linea.auto
      } else subtitulos = proyectarSubtitulos(subtitulos, posSubs)
      return (
        json(res, 200, {
          proyecto,
          huella,
          modo,
          ...(p.videos ? { video: p.video, videos: p.videos } : {}),
          clips: clipsRespuesta,
          ...(fuentes ? { fuentes } : {}),
          ...(voces ? { voces, vozEnMp4: await vozEnMp4(proyecto, voces) } : {}),
          ...(Object.keys(copias).length ? { copias } : {}),
          ...(orden.length ? { orden } : {}),
          audios,
          textos,
          ...(imagenes.length ? { imagenes: conFalta(proyecto, imagenes) } : {}),
          ...(efectos.length ? { efectos } : {}),
          subtitulos,
          ...(subtitulosAuto ? { subtitulosAuto: true } : {}),
          ...(escenasDecl.length ? { escenas: escenasDecl } : {}),
          ...(subtitulosPropios ? { subtitulosPropios: true } : {}),
          ...(subEstilo ? { subEstilo } : {}),
          ...(formato ? { formato } : {}),
          ...(exportar ? { exportar } : {}),
          ...(pistaVideo ? { pistaVideo } : {}),
          ...(pistaAudio ? { pistaAudio } : {}),
          ...(audioPistas ? { audioPistas } : {}),
          portada: infoPortada(await portadaDelExport(proyecto, cardId), comoConsulta({ ...donde, video: p.video })),
          estado: estadoDe(proyecto)
        }),
        true
      )
    }

    if (esTimelineGet) {
      const { modo, clipsBase, doc } = await leerDocumento(proyecto)
      const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
      const linea = await subtitulosDeLaLinea(proyecto, modo, clipsBase, doc.subtitulos, pos)
      const { estado } = estadoConLog(proyecto)
      return (
        json(res, 200, {
          proyecto,
          total: Math.round(largoDelProyecto(pos.total, doc) * 100) / 100,
          orden: doc.orden ?? clipsBase.map((c) => c.nombre),
          clips: clipsBase.map((c) => ({
            nombre: c.nombre,
            duracion: c.duracion,
            finAuto: c.finAuto,
            ...(c.tipo ? { tipo: c.tipo } : {})
          })),
          ...(doc.fuentes ? { fuentes: doc.fuentes } : {}),
          bloques: pos.eff.map((e, i) => ({
            id: e.id,
            clip: e.c.nombre,
            inicio: Math.round(pos.S[i] * 100) / 100,
            fin: Math.round((pos.S[i] + e.d) * 100) / 100,
            duracion: Math.round(e.d * 100) / 100,
            segs: e.segs,
            transicion: e.transicion,
            transicionDur: e.transicionDur,
            ...(e.transicionParams ? { transicionParams: e.transicionParams } : {})
          })),
          audios: doc.audios ?? [],
          textos: doc.textos ?? [],
          ...(doc.imagenes ? { imagenes: conFalta(proyecto, doc.imagenes) } : {}),
          ...(doc.efectos ? { efectos: doc.efectos } : {}),
          // Los que quema el export, en segundos de salida: sin guardar, los automáticos (`subtitulosAuto`).
          subtitulos: linea.subtitulos,
          ...(linea.auto ? { subtitulosAuto: true } : {}),
          // Las líneas de la voz generada, en segundos de salida (`setVoiceLine` y `regenVoiceLine` las cambian).
          lineasVoz: await (async () => {
            const voces = leerVoces(
              proyecto,
              clipsBase.map((c) => c.nombre)
            )
            return lineasDeVoz(pos, doc.clips, voces, await vozEnMp4(proyecto, voces), doc.audios ?? []).map((l) => ({
              clip: l.clip,
              indice: l.indice,
              quien: l.quien,
              texto: l.texto,
              ...(l.voz ? { voz: l.voz } : {}),
              sinRegenerar: l.sinRegenerar,
              tramos: l.tramos
            }))
          })(),
          formato: doc.formato ?? 'vertical',
          exportar: doc.exportar ?? null,
          estado
        }),
        true
      )
    }

    if (esEstado) {
      const { estado, log } = estadoConLog(proyecto)
      return (json(res, 200, { ...estado, proyecto, log }), true)
    }

    if (esAcciones) {
      const lista = Array.isArray(accionesBody?.acciones)
        ? accionesBody!.acciones
        : accionesBody?.accion
          ? [accionesBody.accion]
          : []
      if (!lista.length) return (json(res, 400, { error: 'Envía `accion` o `acciones`.' }), true)

      const revision = join(proyecto, 'revision')
      const logAcc = join(revision, 'acciones.jsonl')
      const llavesPrevias = new Set<string>()
      try {
        for (const ln of readFileSync(logAcc, 'utf8').split(/\r?\n/)) {
          if (!ln.trim()) continue
          const obj = JSON.parse(ln)
          if (typeof obj.idempotencyKey === 'string' && obj.idempotencyKey) llavesPrevias.add(obj.idempotencyKey)
        }
      } catch {}

      // Lo que espera va antes de leer el documento: lo que dura cada archivo que añade `addMedia`, por su ruta relativa
      // (`medioDelProyecto`). Leído el documento, nada espera hasta escribirlo, y lo que la persona guarde mientras no se
      // pisa (issue 361).
      const largos: Record<string, number> = {}
      const rutas = new Map<AccionTimeline, string>()
      try {
        for (const a of lista)
          if (a?.tipo === 'addMedia' && !llavesPrevias.has(String(a.idempotencyKey ?? '').trim()))
            rutas.set(a, await medioDelProyecto(proyecto, a, largos))
      } catch (e) {
        return (json(res, 400, { error: mensaje(e) }), true)
      }
      let leido: { huella: string; documento: Awaited<ReturnType<typeof leerDocumento>> }
      do leido = { huella: huellaGuardada(proyecto), documento: await leerDocumento(proyecto) }
      while (leido.huella !== huellaGuardada(proyecto))
      const { clipsBase, doc: inicial } = leido.documento
      if (!clipsBase.length && !inicial.fuentes)
        return (json(res, 404, { error: 'Ese proyecto no tiene clips para recortar.' }), true)
      mkdirSync(revision, { recursive: true })

      let docActual = inicial
      // Los ids de las capas del estilo: un texto propio no toma uno (se vería como la capa y guardar lo dejaría caer).
      const declaradosAcc = textosDeclarados(proyecto)
      let renderPedido: PedidoRender | undefined
      let portadaPedida: string | undefined
      // La voz generada: `setVoiceLine` la cambia (se escribe en `voces/` al final) y `regenVoiceLine` pide una línea.
      const vocesIniciales = leerVoces(
        proyecto,
        clipsBase.map((c) => c.nombre)
      )
      let vocesActuales = vocesIniciales
      let docCambiado = false
      const regenPedidas: { clip: string; indice: number }[] = []
      const resultados: {
        tipo: string
        idempotencyKey?: string
        cambiado: boolean
        idempotente: boolean
        detalle: string
        id?: string
      }[] = []

      try {
        for (const a of lista) {
          const ik = typeof a?.idempotencyKey === 'string' ? a.idempotencyKey.trim() : ''
          if (ik && llavesPrevias.has(ik)) {
            resultados.push({
              tipo: a.tipo,
              idempotencyKey: ik,
              cambiado: false,
              idempotente: true,
              detalle: `Ya aplicada (${ik})`
            })
            continue
          }
          const accion = a?.tipo === 'addMedia' ? { ...a, ruta: rutas.get(a) ?? a.ruta } : a
          const r = aplicarAccionTimeline(
            { clipsBase, doc: docActual, voces: vocesActuales, largos },
            conIdPropio(accion, docActual.textos ?? [], declaradosAcc)
          )
          if (r.voces) vocesActuales = r.voces
          else if (r.cambiado) docCambiado = true
          if (r.regenerarVoz) regenPedidas.push(r.regenerarVoz)
          if (r.portada) {
            // `setCover`: solo una imagen que ya esté dentro de la carpeta del proyecto (la de todos, si es un video suelto).
            const carpetas = [proyecto, videoDeCarpeta(proyecto)?.padre ?? proyecto].map((c) => resolve(c))
            const abs = carpetas
              .map((c) => resolve(c, r.portada as string))
              .find((f) => statSync(f, { throwIfNoEntry: false })?.isFile())
            if (!abs || !carpetas.some((c) => abs.startsWith(c + sep)))
              throw new Error(`La portada tiene que ser una imagen dentro del proyecto: «${r.portada}» no lo es.`)
            portadaPedida = abs
          }
          docActual = r.doc
          if (r.render) renderPedido = r.render
          if (ik) llavesPrevias.add(ik)
          resultados.push({
            tipo: a.tipo,
            ...(ik ? { idempotencyKey: ik } : {}),
            cambiado: r.cambiado,
            idempotente: false,
            detalle: r.detalle,
            ...(r.id ? { id: r.id } : {})
          })
          appendFileSync(
            logAcc,
            JSON.stringify({
              ts: Date.now(),
              ...(ik ? { idempotencyKey: ik } : {}),
              tipo: a.tipo,
              cambiado: r.cambiado,
              detalle: r.detalle,
              accion: a
            }) + '\n',
            'utf8'
          )
        }
      } catch (e) {
        return (json(res, 400, { error: mensaje(e) }), true)
      }

      if (docCambiado) {
        guardar(join(proyecto, 'recortes.json'), JSON.stringify(docActual, null, 1))
        medidas.delete(proyecto)
      }
      const vocesCambiadas =
        !!vocesIniciales && !!vocesActuales && escribirVoces(proyecto, vocesIniciales, vocesActuales)
      if (docCambiado || vocesCambiadas)
        avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella: huellaGuardada(proyecto) })

      // Las líneas que pidió regenerar, de una en una y con lo de arriba ya escrito (la línea nueva es la que suena).
      for (const rv of regenPedidas) {
        const rr = await regenerarLinea(proyecto, rv.clip, rv.indice)
        if ('error' in rr) return json(res, rr.status, { error: rr.error, resultados })
      }

      // La portada antes que el render: un `setCover` y un `render` en el mismo lote exportan ya con la nueva.
      if (portadaPedida) {
        const rp = await cambiarPortada(proyecto, cardId, await readFile(portadaPedida))
        if ('error' in rp) return json(res, rp.status, { error: rp.error, resultados })
      }

      let renderResp: { ok?: boolean; error?: string } | undefined
      if (renderPedido) {
        const rr = await lanzarRearme(proyecto, cardId, { ...renderPedido, audio: normalizarSoloAudio(renderPedido) })
        if ('error' in rr) return (json(res, rr.status, { error: rr.error, resultados }), true)
        renderResp = { ok: true }
      }

      const pos = calcularPosiciones(fuentesDelDoc(clipsBase, docActual, largos), docActual.clips, docActual.orden)
      return (
        json(res, 200, {
          ok: true,
          resultados,
          total: Math.round(largoDelProyecto(pos.total, docActual) * 100) / 100,
          ...(renderResp ? { render: renderResp } : {})
        }),
        true
      )
    }

    if (esGuardar) {
      const info = await fuentesDeProyecto(proyecto)
      const clips = info.fuentes
      if (!clips.length && !info.declara)
        return (json(res, 404, { error: 'Ese proyecto no tiene clips para recortar.' }), true)
      const payload =
        recs && typeof recs === 'object' && !Array.isArray(recs) && (recs as any).version === 2
          ? recs
          : { clips: recs, orden: (recs as any)?.orden, audios: (recs as any)?.audios }
      // Las fuentes declaradas: las que manda el Editor si las manda, o las que ya tenía el proyecto.
      const fuentes = normalizarFuentes(payload) ?? normalizarFuentes(recortesCrudos(proyecto))
      const nombres = new Set([...clips.map((c) => c.nombre), ...(fuentes ?? []).map((f) => f.id)])
      const duraciones = duracionesDe([
        ...clips,
        ...(fuentes ?? []).filter((f) => f.tipo === 'imagen').map((f) => ({ nombre: f.id, duracion: 0, tipo: f.tipo }))
      ])
      const limpio = normalizarRecortes(payload, nombres, duraciones)
      const permitidos = new Set([...nombres, ...Object.keys(limpio)])
      const orden = normalizarOrden(payload, permitidos)
      const audios = audiosDelDoc(proyecto, payload)
      // Las filas de referencia (los textos que la skill ya quemó en el video) se ven en la línea, pero no se guardan:
      // quemarlas otra vez en el export las duplicaría. Vuelven a armarse del `edicion.json` en cada GET. Son de solo
      // lectura: una que llegue cambiada, o sin su marca `ref` pero con el id de una capa declarada, tampoco se guarda.
      const declarados = textosDeclarados(proyecto)
      const textos = normalizarTextos(payload).filter((t) => !t.ref && !declarados.has(t.id))
      // Las imágenes encima: las que manda el Editor si las manda, o las que ya tenía el proyecto (como las fuentes).
      const imagenes = normalizarImagenes('imagenes' in payload ? payload : recortesCrudos(proyecto))
      // Los efectos encima, igual.
      const efectos = normalizarEfectos('efectos' in payload ? payload : recortesCrudos(proyecto))
      // Lo cambiado en las capas editables del estilo va a la edición del video (`public/edicion.json`), que su render
      // lee: no a `recortes.json`, que quemaría la capa otra vez encima.
      const { textos: filas, subtitulos: lineas } = payload as { textos?: unknown; subtitulos?: unknown }
      const cambio = cambioEnMedio(proyecto, huellaPedida)
      if (cambio) return (json(res, 409, cambio), true)
      const edicion = guardarCapasDelEstilo(proyecto, filas, lineas)
      // Las filas de referencia (los subtítulos que la skill ya quemó en el video) tampoco se guardan: vuelven a
      // armarse de la declaración en cada GET, con sus marcas y tiempos de la voz medida. Una lista vacía solo guarda
      // `[]` (sin subtítulos en el export) si el archivo ya tenía la clave o el Editor mostraba la pista automática
      // (`subtitulosAuto`, Spec 15.E: guardarla la hace de la persona) (`subtitulosAGuardar`).
      let previos: SubtituloItem[] | undefined
      try {
        previos = subtitulosGuardados(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')))
      } catch {}
      const subtitulos = subtitulosAGuardar(
        subtitulosGuardados(payload)?.filter((s) => !s.ref),
        previos,
        (payload as { subtitulosAuto?: unknown }).subtitulosAuto === true
      )
      const subEstilo = normalizarEstiloSubtitulo(payload)
      const formato = normalizarFormato(payload)
      const exportar = normalizarExport(payload)
      const pistaVideo = normalizarEstadoPista((payload as any)?.pistaVideo)
      const pistaAudio = normalizarEstadoPista((payload as any)?.pistaAudio)
      const audioPistas = normalizarAudioPistas((payload as any)?.audioPistas)
      for (const a of audios) {
        const fuente = rutaSegura(a.src)
        if (!fuente) return (json(res, 400, { error: `Ruta de audio no permitida: ${a.src}` }), true)
      }
      // La carpeta de un video suelto nace con lo primero que se guarda.
      if (p.videos) mkdirSync(proyecto, { recursive: true })
      guardar(
        join(proyecto, 'recortes.json'),
        JSON.stringify(
          serializarRecortes(limpio, nombres, audios, orden, {
            formato,
            exportar,
            pistaVideo,
            pistaAudio,
            audioPistas,
            textos,
            imagenes,
            efectos,
            subtitulos,
            subEstilo,
            fuentes
          }),
          null,
          1
        )
      )
      medidas.delete(proyecto) // lo guardado cambia la huella: la próxima lectura lo mide de nuevo
      const huella = huellaGuardada(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline', huella })
      return (
        json(res, 200, {
          ok: true,
          huella,
          orden,
          audios,
          formato,
          exportar,
          textos,
          subtitulos: subtitulos ?? [],
          edicion
        }),
        true
      )
    }

    // Cancelar el export en curso: responde al momento; el estado pasa a «interrumpido» cuando ya no queda nada vivo.
    if (esCancelar) {
      const e = corriendo.get(proyecto)
      if (!e || e.cerrado) {
        json(res, 409, { error: 'No se está exportando este video.' })
        return true
      }
      if (!e.cancelado) {
        e.cancelado = true
        pararExport(e)
      }
      json(res, 200, { ok: true })
      return true
    }

    // Rearmar: el MP4 o, con `soloAudio`, solo su audio (Spec 15.L).
    const audio = normalizarSoloAudio(audioPeticion)
    if (!audio && (audioPeticion.soloAudio !== undefined || audioPeticion.audioId !== undefined))
      return (json(res, 400, { error: 'Solo el audio sale en WAV o M4A: `soloAudio` es «wav» o «m4a».' }), true)
    const rr = await lanzarRearme(proyecto, cardId, { formato: formatoPeticion, exportar: exportarPeticion, audio })
    if ('error' in rr) return (json(res, rr.status, { error: rr.error }), true)
    return (json(res, 200, { ok: true }), true)
  }
  return { api }
}

/* ---------- La portada ---------- */

/**
 * Dónde busca `unir.py` la portada del video `stem` (el nombre de su MP4) al exportar, en su orden: pega la primera que
 * exista. Es su misma lista (`recortes-portada.test.ts` lo comprueba), y el Editor escribe en ese mismo archivo.
 */
export const RUTAS_PORTADA = (stem: string) => [
  `portada/${stem}.png`,
  `portada/${stem}.jpg`,
  'portada.png',
  'public/portada.png',
  'portada/portada.png',
  'portada/portada.jpg'
]

/** La portada que `unir.py` pegaría al video `stem`, o `null` si el proyecto no tiene. */
export function portadaDe(proyecto: string, stem: string): string | null {
  for (const rel of RUTAS_PORTADA(stem)) {
    const abs = join(proyecto, rel)
    if (statSync(abs, { throwIfNoEntry: false })?.isFile()) return abs
  }
  return null
}

/** El tamaño de la portada: 1080×1920 la vertical, que es el primer cuadro del video, y 1280×720 la de YouTube. */
export const tamanoPortada = (vertical: boolean) => (vertical ? { w: 1080, h: 1920 } : { w: 1280, h: 720 })

/** Una imagen importada no pasa de esto: una foto grande de cámara mide unos 20 MB. */
const MAX_IMAGEN = 40 * 1024 * 1024

/** De una en una en todo el servidor: cambiar una portada lanza FFmpeg, y cambiarla y deshacer no se cruzan. */
const colaPortada = fila(1)

/** `portada.json` limpio (`portada_html.mjs`, que también lo escribe el script): cómo se hizo la portada. */
export type AjustesPortada = {
  version: 1
  propuesto: string
  titulo: string
  t: number | null
  fuente: string | null
  color: string | null
  tamano: number | null
  posicion: number
  contorno: number
  sombra: number
  resaltar: string
}

/** Dónde guarda una portada cómo se hizo: a su lado, con su nombre (`portada.png` → `portada.json`). */
export const jsonDePortada = (portada: string) => `${portada.slice(0, portada.length - extname(portada).length)}.json`

/** El `portada.json` de esa ruta, limpio, o `null` si no hay o no se lee. */
function leerAjustes(ruta: string): AjustesPortada | null {
  try {
    return moduloPortada.normalizarAjustes(JSON.parse(readFileSync(ruta, 'utf8')))
  } catch {
    return null
  }
}

const EXT_LETRA = new Set(['.ttf', '.otf', '.woff', '.woff2'])

/** La letra del estilo que guardó `portada.json` (relativa a su carpeta, o absoluta), si existe y es una letra. */
function letraDe(json: string, fuente: string | null): string | null {
  if (!fuente) return null
  const abs = resolve(dirname(json), fuente)
  return EXT_LETRA.has(extname(abs).toLowerCase()) && statSync(abs, { throwIfNoEntry: false })?.isFile() ? abs : null
}

/**
 * El cuadro que se ve en el segundo `t` de la línea de tiempo: el archivo del clip bajo el cabezal, su segundo y su
 * recorte, como lo arma `unir.py` (`calcularPosiciones`). En una transición, el que entra. `null` sin clips.
 */
export function cuadroEn(pos: ResultadoPosiciones, t: number): { ruta: string; t: number; crop?: CropClip } | null {
  const { eff, S, total } = pos
  if (!eff.length) return null
  const en = Math.min(Math.max(0, t), Math.max(0, total - 1e-3))
  let i = 0
  for (let k = 0; k < eff.length; k++) if (S[k] <= en) i = k
  const b = eff[i]
  const crop = b.c.crop
  if (b.congelarEn !== undefined) return { ruta: b.c.ruta, t: b.congelarEn, crop }
  const dentro = Math.min(Math.max(0, en - S[i]), b.d) * b.vel
  const largo = b.segs.reduce((s, [a, e]) => s + e - a, 0)
  return { ruta: b.c.ruta, t: fuenteEn(b.segs, b.reversa ? Math.max(0, largo - dentro) : dentro), crop }
}

/** De dos en dos: al recorrer la línea en el diálogo se piden varios cuadros seguidos. */
const colaCuadros = fila(2)

/**
 * El cuadro, escalado y recortado al tamaño de la portada con los filtros de `portada_sin_ia.mjs`, en JPG (el mismo que
 * él guarda). Con el recorte del clip, como en `unir.py`. FFmpeg de fondo; `null` si no sale.
 */
function sacarCuadro(c: { ruta: string; t: number; crop?: CropClip }, vertical: boolean): Promise<Buffer | null> {
  const { w, h } = tamanoPortada(vertical)
  let recorte = ''
  if (c.crop) {
    const x = Math.max(0, Math.min(0.9, c.crop.x || 0))
    const y = Math.max(0, Math.min(0.9, c.crop.y || 0))
    const cw = Math.max(0.1, Math.min(1 - x, c.crop.w || 1))
    const ch = Math.max(0.1, Math.min(1 - y, c.crop.h || 1))
    if (cw < 0.999 || ch < 0.999)
      recorte = `crop=iw*${cw.toFixed(4)}:ih*${ch.toFixed(4)}:iw*${x.toFixed(4)}:ih*${y.toFixed(4)},`
  }
  return colaCuadros(
    () =>
      new Promise<Buffer | null>((listo) => {
        const proc = spawn(
          'ffmpeg',
          [
            ...['-v', 'error', '-nostdin', '-ss', String(Math.max(0, c.t)), '-i', c.ruta, '-frames:v', '1'],
            ...['-vf', `${recorte}scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`],
            ...['-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '2', 'pipe:1']
          ],
          { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
        )
        const trozos: Buffer[] = []
        proc.stdout.on('data', (t: Buffer) => trozos.push(t))
        proc.on('error', () => listo(null))
        proc.on('close', (codigo) => listo(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null))
      })
  )
}

/** Hasta aquí espera una portada: Chrome abre en segundos, o espera su turno si otros hilos tienen el suyo abierto. */
const TOPE_PORTADA = 3 * 60 * 1000

/** Corre Node (el de la app: Electron como Node) con `args`, de fondo. Falla con lo último que dijo. */
function ejecutarNode(args: string[]): Promise<void> {
  return new Promise((listo, mal) => {
    const proc = spawn(process.execPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    })
    let errores = ''
    proc.stderr.on('data', (d: Buffer) => (errores = (errores + d).slice(-2000)))
    const tope = setTimeout(() => proc.kill(), TOPE_PORTADA)
    proc.on('error', (e) => {
      clearTimeout(tope)
      mal(e)
    })
    proc.on('close', (codigo) => {
      clearTimeout(tope)
      if (codigo === 0) listo()
      else mal(new Error(errores.trim().split('\n').slice(-3).join(' ') || `Node salió con ${codigo}`))
    })
  })
}

/**
 * La imagen escalada y recortada al tamaño de la portada con los filtros de `PORTADA.md`, en PNG (en JPG si el archivo
 * que lee `unir.py` es un `.jpg`). FFmpeg la lee de su entrada y la deja en su salida: nada pasa por el disco. `null` si
 * no es una imagen.
 */
function escalarPortada(imagen: Buffer, vertical: boolean, jpg: boolean): Promise<Buffer | null> {
  const { w, h } = tamanoPortada(vertical)
  return new Promise((listo) => {
    const proc = spawn(
      'ffmpeg',
      [
        ...['-v', 'error', '-nostdin', '-i', 'pipe:0', '-frames:v', '1'],
        ...['-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}`],
        ...['-f', 'image2pipe', ...(jpg ? ['-c:v', 'mjpeg', '-q:v', '2'] : ['-c:v', 'png']), 'pipe:1']
      ],
      { windowsHide: true }
    )
    const trozos: Buffer[] = []
    proc.stdout.on('data', (t: Buffer) => trozos.push(t))
    proc.stderr.resume()
    // Si no la reconoce, FFmpeg cierra su entrada sin leerla entera: no es un error aparte.
    proc.stdin.on('error', () => {})
    proc.on('error', () => listo(null))
    proc.on('close', (codigo) => listo(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null))
    proc.stdin.end(imagen)
  })
}

/** El ancho y alto del video, para saber si es vertical u horizontal; horizontal si ffprobe no lo sabe. */
async function formaDe(video: string): Promise<'vertical' | 'horizontal'> {
  const { w, h } = await tamanoDelVideo(video).catch(() => ({ w: 0, h: 0 }))
  return h > w ? 'vertical' : 'horizontal'
}
