import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { utimes } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { type ExportPreset, type FormatoVideo, normalizarExport, normalizarFormato } from '../../shared/recortes.ts'
import type { Card } from '../../shared/types.ts'
import { copiarA } from '../disco.ts'
import { tamanoDelVideo } from '../medios.ts'
import { fuentesDeProyecto, type MaestroDoc, videoDeCarpeta } from './fuentes.ts'
import { portadaDe } from './portada.ts'

/**
 * El plan de un export del Editor, sin lanzarlo: qué nombre, formato y calidad se le piden a `unir.py`, si antes hay que
 * rehacer el video del estilo, qué portada lleva y qué restos se quitan al acabar. Lo corre `exportar.ts`. Este archivo
 * nunca importa `server/recortes.ts`.
 */

/**
 * ¿Quedó vieja la composición del estilo? La lee el render (`final.py`/`remate.py`): `src/` y `public/` —edicion.json,
 * modelos, imágenes, la voz—; `recortes.json` no entra porque lo aplica `unir.py`, no el render. El MP4 más nuevo de
 * `out/` es la referencia: si no hay, o algo de esas carpetas es más nuevo, hay que re-dibujar antes de rearmar.
 */
export function renderViejo(proyecto: string): boolean {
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
export function limpiarRestosPost(proyecto: string, doc: MaestroDoc): void {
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

/** El plan del export y su portada, con las cards de `recortes()`. */
export function planDelEditor({
  cards,
  cardDeProyecto
}: {
  cards: () => Card[]
  /** La card en cuya carpeta está un proyecto. */
  cardDeProyecto: (proyecto: string) => Card | undefined
}) {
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

  return { planDelExport, portadaDelExport }
}

/**
 * `unir.py` busca la portada dentro de su carpeta, y la de un video suelto está con las de su estilo: se le deja una
 * copia de la de ahora, con su fecha (la clave del export la mira), o ninguna si ya no hay.
 */
export async function traerPortada(proyecto: string): Promise<void> {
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

/** El ancho y alto del video, para saber si es vertical u horizontal; horizontal si ffprobe no lo sabe. */
async function formaDe(video: string): Promise<'vertical' | 'horizontal'> {
  const { w, h } = await tamanoDelVideo(video).catch(() => ({ w: 0, h: 0 }))
  return h > w ? 'vertical' : 'horizontal'
}
