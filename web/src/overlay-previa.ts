/**
 * Las medidas de la capa de subtítulos y textos que la vista previa del Editor de clips dibuja sobre el monitor
 * (`RecortesClip.tsx`), y la animación de cada texto. Remotion (`skills/video-base/overlays/src/Video.tsx`) dibuja el
 * mismo CSS sobre el cuadro del video: lo maqueta en un lienzo de `ancho/K × alto/K` px y lo amplía a px de video con
 * `zoom: K`. La previa hace lo mismo y luego lo escala al monitor con un solo `transform`, así el trazo, la sombra, el
 * padding, los radios, el recorrido de `slide` y los saltos de línea son los del MP4 a cualquier tamaño de ventana.
 */
import type { AnimacionTexto } from '../../shared/recortes'

/**
 * La escala de referencia de Remotion (`ESCALA_REF` de `overlays/src/Video.tsx`; un test comprueba que es la misma):
 * el CSS de subtítulos y textos está escrito para un monitor de ese tamaño.
 */
const ESCALA_REF = 0.4
const K = 1 / ESCALA_REF

/**
 * La capa: el lienzo en px CSS donde se maquetan subtítulos y textos (`ancho`×`alto`, ampliado con `zoom`) y la escala
 * (`transform`) que lo lleva al monitor.
 */
export type CapaPrevia = {
  ancho: number
  alto: number
  zoom: number
  escala: number
  /** El tamaño de letra de los subtítulos y el de los textos, en px del lienzo. */
  letraSub: number
  letraTexto: number
}

/**
 * La capa para un video de `video.ancho`×`video.alto` px en un monitor de `altoMonitor` px de alto, con la letra de
 * subtítulos `letraVideo` en px de video (la de los textos es el 90 %, como en `unir.py`).
 */
export function capaPrevia(
  video: { ancho: number; alto: number },
  altoMonitor: number,
  letraVideo: number
): CapaPrevia {
  // Las mismas cuentas que `Video.tsx`, para que el redondeo de la letra caiga igual.
  return {
    ancho: video.ancho / K,
    alto: video.alto / K,
    zoom: K,
    escala: altoMonitor / video.alto,
    letraSub: Math.max(4, Math.round(letraVideo / K)),
    letraTexto: Math.max(6, Math.round((letraVideo * 0.9) / K))
  }
}

/**
 * La opacidad y el transform extra de un texto a `localT` s de su entrada y `remT` s de su salida: `fade` funde en
 * 0,22 s; `pop` crece de 0,75 a 1 en 0,16 s; `slide` sube 18 px del lienzo (45 px de video) en 0,22 s. Los mismos
 * números que Remotion.
 */
export function animacionTexto(
  animacion: AnimacionTexto | undefined,
  localT: number,
  remT: number
): { opacidad: number; transform: string } {
  if (animacion === 'fade') return { opacidad: Math.min(1, localT / 0.22, remT / 0.22), transform: '' }
  if (animacion === 'pop') {
    const sc = localT < 0.16 ? 0.75 + (localT / 0.16) * 0.25 : 1
    return { opacidad: Math.min(1, localT / 0.12, remT / 0.12), transform: ` scale(${sc.toFixed(3)})` }
  }
  if (animacion === 'slide') {
    const dy = localT < 0.22 ? (1 - localT / 0.22) * 18 : 0
    return { opacidad: Math.min(1, localT / 0.12, remT / 0.12), transform: ` translateY(${dy.toFixed(1)}px)` }
  }
  return { opacidad: 1, transform: '' }
}
