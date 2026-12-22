/**
 * Las medidas de la capa de subtítulos y textos que la vista previa del Editor de clips dibuja sobre el monitor
 * (`RecortesClip.tsx`), y la animación de cada texto. Remotion (`skills/video-base/overlays/src/Video.tsx`) dibuja el
 * mismo CSS sobre el cuadro del video.
 */
import type { AnimacionTexto } from '../../shared/recortes'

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
  const e = altoMonitor / video.alto
  return {
    ancho: video.ancho * e,
    alto: altoMonitor,
    zoom: 1,
    escala: 1,
    letraSub: Math.max(4, Math.round(letraVideo * e)),
    letraTexto: Math.max(6, Math.round(letraVideo * 0.9 * e))
  }
}

/**
 * La opacidad y el transform extra de un texto a `localT` s de su entrada y `remT` s de su salida: `fade` funde en
 * 0,22 s; `pop` crece de 0,75 a 1 en 0,16 s; `slide` sube 18 px del lienzo en 0,22 s. Los mismos números que Remotion.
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
