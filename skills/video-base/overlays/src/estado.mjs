// Lo que se ve en un cuadro de la capa de overlays: qué subtítulo y qué palabra activa, qué textos y en qué punto de su
// animación. `Video.tsx` dibuja solo desde esto, así que dos cuadros con el mismo estado dan los mismos píxeles:
// `render.mjs` dibuja cada estado distinto una vez y arma la capa entera con FFmpeg (la mayoría de los cuadros de una
// capa de subtítulos repiten el anterior o están vacíos).

/**
 * El estado del cuadro `frame` (a `fps` cuadros por segundo). Los números de las animaciones van ya como el estilo que
 * se pinta (`toFixed`), para que dos cuadros que se pintan igual tengan el mismo estado.
 */
export function estadoDe({ subtitulos, textos }, frame, fps) {
  const pos = frame / fps
  const visibles = (textos ?? []).flatMap((ov, i) => {
    if (!(pos >= ov.desde && pos <= ov.hasta)) return []
    const localT = pos - ov.desde
    const remT = ov.hasta - pos
    let op = 1
    let extraT = ''
    if (ov.animacion === 'fade') op = Math.min(1, localT / 0.22, remT / 0.22)
    else if (ov.animacion === 'pop') {
      const sc = localT < 0.16 ? 0.75 + (localT / 0.16) * 0.25 : 1
      extraT = ` scale(${sc.toFixed(3)})`
      op = Math.min(1, localT / 0.12, remT / 0.12)
    } else if (ov.animacion === 'slide') {
      const dy = localT < 0.22 ? (1 - localT / 0.22) * 18 : 0
      extraT = ` translateY(${dy.toFixed(1)}px)`
      op = Math.min(1, localT / 0.12, remT / 0.12)
    }
    return [{ i, op, extraT }]
  })
  const si = (subtitulos ?? []).findIndex((s) => pos >= s.inicio && pos <= s.fin)
  const sub = si < 0 ? null : subtitulos[si]
  const activas = sub?.palabras?.length ? sub.palabras.flatMap((w, k) => (pos >= w.s && pos <= w.e ? [k] : [])) : []
  return { sub: si < 0 ? null : { i: si, activas }, textos: visibles }
}

/** La firma de un estado: igual firma, mismo cuadro. */
export const firmaDe = (estado) => JSON.stringify(estado)
