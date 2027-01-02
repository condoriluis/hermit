/** La portada: el mejor momento del video, con el título enorme encima. En vertical queda dentro de lo que enseña la cuadrícula del
 *  perfil; en horizontal es la miniatura, con el título a la izquierda. */
import { useEffect, useMemo, useState, type FC } from 'react'
import { AbsoluteFill, continueRender, delayRender, useVideoConfig } from 'remotion'
import { cargarFuentes, css, datos, Lienzo, PACIENCIA } from './Truco'

export const Portada: FC = () => {
  const { width: w, height: h } = useVideoConfig()
  const [espera] = useState(() => delayRender('La portada', { timeoutInMilliseconds: PACIENCIA }))
  const [letras, hay] = useState(false)
  useEffect(() => void cargarFuentes().then(() => hay(true)), [])
  const vertical = h > w
  const p = datos.portada
  const doc = useMemo(
    () => ({
      ...datos.truco,
      ancho: w,
      alto: h,
      banda: vertical
        ? ([0.06, 0.13, 0.94, 0.4] as [number, number, number, number])
        : ([0.02, 0.1, 0.5, 0.32] as [number, number, number, number])
    }),
    [w, h, vertical]
  )
  if (!p || !letras) return null
  const { tam, renglones } = vertical ? p.v : p.h
  return (
    <AbsoluteFill className="tr-marco">
      <style>{css}</style>
      <Lienzo doc={doc} t={p.t} letra={vertical ? 0.55 : 0} lista={() => continueRender(espera)} />
      <div
        className="tr-portada"
        style={{
          fontSize: tam,
          left: vertical ? 70 : 44,
          right: vertical ? 70 : 640,
          top: vertical ? 270 : 0,
          height: vertical ? 500 : h
        }}
      >
        {renglones.map((r, i) => (
          <div key={r} className={i === renglones.length - 1 ? 'tr-clave' : ''}>
            {r}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}
