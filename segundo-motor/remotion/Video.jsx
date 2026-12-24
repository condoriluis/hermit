// Un video de datos.mjs en Remotion: cada capa es una <Sequence> y sus movimientos, funciones del cuadro.
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from 'remotion'
import { CURVAS, cifra, valorCss } from '../datos.mjs'

const FIJO = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
const avance = (t, x) =>
  interpolate(t, [x.desde, x.desde + x.dura], [0, 1], { ...FIJO, easing: Easing.bezier(...CURVAS[x.curva]) })
const entre = (de, a, p) => (Array.isArray(de) ? de.map((d, i) => d + (a[i] - d) * p) : de + (a - de) * p)

/** El valor de cada propiedad en el segundo `t`: manda el último tramo que ya empezó; antes del primero, su `de`. */
function estiloEn(anim, t) {
  const estilo = {}
  for (const [prop, tramos] of Map.groupBy(anim, (a) => a.prop)) {
    const orden = [...tramos].sort((a, b) => a.desde - b.desde)
    const x = orden.findLast((o) => o.desde <= t + 1e-6) ?? orden[0]
    estilo[prop] = valorCss(prop, entre(x.de, x.a, avance(t, x)))
  }
  return estilo
}

function Capa({ capa: c }) {
  const { fps } = useVideoConfig()
  const t = useCurrentFrame() / fps + c.desde
  return (
    <div style={{ position: 'absolute', boxSizing: 'border-box', ...c.css, ...estiloEn(c.anim, t) }}>
      {c.tipo === 'imagen' && (
        <Img src={staticFile(c.src)} style={{ width: '100%', height: '100%', display: 'block' }} />
      )}
      {c.tipo === 'contador' && cifra(entre(c.cuenta.de, c.cuenta.a, avance(t, c.cuenta)))}
      {c.tipo === 'subtitulo' &&
        c.palabras.map((p, i) => (
          <span key={p.desde}>
            <span style={{ color: t + 1e-6 >= p.desde && t + 1e-6 < p.hasta ? c.color : undefined }}>{p.texto}</span>
            {i < c.palabras.length - 1 && ' '}
          </span>
        ))}
      {c.texto}
    </div>
  )
}

export function Video({ video }) {
  const { fps } = useVideoConfig()
  const cuadro = (s) => Math.round(s * fps)
  return (
    <AbsoluteFill style={{ background: video.fondo, overflow: 'hidden' }}>
      {video.capas.map((c) => (
        <Sequence key={c.id} name={c.id} from={cuadro(c.desde)} durationInFrames={cuadro(c.hasta) - cuadro(c.desde)}>
          <Capa capa={c} />
        </Sequence>
      ))}
      {video.audios.map((a) => (
        <Audio key={a.id} src={staticFile(a.src)} volume={a.volumen} />
      ))}
    </AbsoluteFill>
  )
}
