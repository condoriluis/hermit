/**
 * Las medidas de la capa de subtítulos y textos que la vista previa del Editor de clips dibuja sobre el monitor
 * (`RecortesClip.tsx`), y la animación de cada texto. Remotion (`skills/video-base/overlays/src/Video.tsx`) dibuja el
 * mismo CSS sobre el cuadro del video, en px de video. La previa maqueta igual, en un lienzo del tamaño del video, y lo
 * escala al monitor con un solo `transform`: el trazo, la sombra, el padding, los radios, el recorrido de `slide` y los
 * saltos de línea son los del MP4 a cualquier tamaño de ventana. La letra y las demás medidas salen de la tabla
 * `MEDIDAS_SUB` (`shared/subtitulos.ts`), la misma de Remotion y del ASS.
 */
import { type AnimacionTexto, familiaFuenteTexto } from '../../shared/recortes'
import { type EstiloSub, letraEstilo, letraTextos, MEDIDAS_SUB } from '../../shared/subtitulos'
import { cssSub } from '../../skills/video-base/overlays/src/estado.mjs'

// Las piezas del subtítulo y la palabra que se marca: las de Remotion (`overlays/src/estado.mjs`), no una copia.
export { activasDe, piezasSub } from '../../skills/video-base/overlays/src/estado.mjs'

/**
 * La capa: el lienzo donde se maquetan subtítulos y textos, en px de video (`ancho`×`alto`, sin ampliar: `zoom` es 1),
 * y la escala (`transform`) que lo lleva al monitor.
 */
export type CapaPrevia = {
  ancho: number
  alto: number
  zoom: number
  escala: number
  /** El tamaño de letra de los subtítulos y el de los textos, en px de video. */
  letraSub: number
  letraTexto: number
}

/**
 * La capa para un video de `video.ancho`×`video.alto` px en un monitor de `altoMonitor` px de alto, con la letra de
 * subtítulos pedida `letraVideo` en px de video, redondeada como en la tabla (la de los textos es el 90 %), por la
 * escala del estilo (`escalaSub`: Una a una va más grande).
 */
export function capaPrevia(
  video: { ancho: number; alto: number },
  altoMonitor: number,
  letraVideo: number,
  escalaSub = 1
): CapaPrevia {
  return {
    ancho: video.ancho,
    alto: video.alto,
    zoom: 1,
    escala: altoMonitor / video.alto,
    letraSub: letraEstilo(video, letraVideo, { escala: escalaSub }),
    letraTexto: letraTextos(video, letraVideo)
  }
}

/**
 * El CSS en línea de los subtítulos del estilo resuelto `e` a `letra` px de video: el de Remotion (`cssSub`), con la
 * familia como la declaran las hojas (Inter, en sus caras estáticas `Inter Sub`).
 */
export function cssSubPrevia(e: EstiloSub, letra: number) {
  const familia = e.fuente === 'inter' ? 'Inter Sub' : (familiaFuenteTexto(e.fuente) ?? 'Inter Sub')
  return cssSub(e, letra, `'${familia}', sans-serif`)
}

/**
 * La opacidad y el transform extra de un texto a `localT` s de su entrada y `remT` s de su salida: `fade` funde en
 * 0,22 s; `pop` crece de 0,75 a 1 en 0,16 s; `slide` sube `MEDIDAS_SUB.subirSlide` px de video en 0,22 s. Los mismos
 * números que Remotion (`estadoDe` de `overlays/src/estado.mjs`).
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
    const dy = localT < 0.22 ? (1 - localT / 0.22) * MEDIDAS_SUB.subirSlide : 0
    return { opacidad: Math.min(1, localT / 0.12, remT / 0.12), transform: ` translateY(${dy.toFixed(1)}px)` }
  }
  return { opacidad: 1, transform: '' }
}
