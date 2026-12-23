/**
 * Las medidas de la capa de subtítulos y textos que la vista previa del Editor de clips dibuja sobre el monitor
 * (`RecortesClip.tsx`), y su animación. Remotion (`skills/video-base/overlays/src/Video.tsx`) dibuja el mismo CSS
 * sobre el cuadro del video, en px de video. La previa maqueta igual, en un lienzo del tamaño del video, y lo escala al
 * monitor con un solo `transform`: el trazo, la sombra, el padding, los radios, los recorridos de las animaciones y los
 * saltos de línea son los del MP4 a cualquier tamaño de ventana. La letra y las demás medidas salen de la tabla
 * `MEDIDAS_SUB` (`shared/subtitulos.ts`), la misma de Remotion y del ASS.
 */
import { familiaFuenteTexto } from '../../shared/recortes'
import { type EstiloSub, letraEstilo, letraTextos } from '../../shared/subtitulos'
import { cssSub, cssTexto, estiloPiezaTexto } from '../../skills/video-base/overlays/src/estado.mjs'

// Las piezas del subtítulo, la palabra que se marca y la animación de cada cuadro (Spec 22.C2): las de Remotion
// (`overlays/src/estado.mjs`), no una copia.
export {
  activasDe,
  animSubDe,
  capaAnimada,
  ESTILO_CURSOR,
  ESTILO_OCULTO,
  estadoSubAnim,
  estadoTexto,
  partesPieza,
  piezasSub,
  piezasTexto
} from '../../skills/video-base/overlays/src/estado.mjs'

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
 * familia como la declaran las hojas (Inter, en sus caras estáticas `Inter Sub`). Con animación (`animada`), la sombra
 * va en su capa.
 */
export function cssSubPrevia(e: EstiloSub, letra: number, animada = false) {
  const familia = e.fuente === 'inter' ? 'Inter Sub' : (familiaFuenteTexto(e.fuente) ?? 'Inter Sub')
  return cssSub(e, letra, `'${familia}', sans-serif`, animada)
}

/**
 * El CSS en línea de un texto encima del video a `letra` px de video: el de Remotion (`cssTexto`, el de su plantilla),
 * con la familia como la declaran las hojas (Inter, en sus caras estáticas `Inter Sub`) y la opacidad `op` de su
 * animación en cada color.
 */
export function cssTextoPrevia(
  ov: { plantilla?: string; color?: string; fondo?: string; fuente?: string },
  letra: number,
  op = 1
): Record<string, string | number> {
  const familia = ov.fuente && ov.fuente !== 'inter' ? (familiaFuenteTexto(ov.fuente) ?? 'Inter Sub') : 'Inter Sub'
  return cssTexto(ov, letra, `'${familia}', sans-serif`, op)
}

export { estiloPiezaTexto }
