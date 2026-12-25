// Las cinco escenas de ENCARGOS.md en Remotion.
import {
  AbsoluteFill,
  Composition,
  continueRender,
  delayRender,
  Easing,
  interpolate,
  registerRoot,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig
} from 'remotion'
import { FUENTES } from '../datos.mjs'

const FIJO = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
const SALE = { ...FIJO, easing: Easing.bezier(0.16, 1, 0.3, 1) }
const VAIVEN = { ...FIJO, easing: Easing.bezier(0.65, 0, 0.35, 1) }
const Fondo = ({ children }) => (
  <AbsoluteFill style={{ background: '#0b0e11', color: '#e8edf2', fontFamily: 'Archivo Black' }}>
    {children}
  </AbsoluteFill>
)

function Titulo() {
  const f = useCurrentFrame()
  const { fps } = useVideoConfig()
  return (
    <Fondo>
      <div
        style={{
          position: 'absolute',
          top: 700,
          left: 90,
          right: 90,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '10px 36px',
          fontSize: 140,
          lineHeight: 1.15
        }}
      >
        {['Tu', 'idea', 'ya', 'es', 'un', 'video'].map((p, i) => {
          const s = spring({ frame: f - 6 - i * 7, fps, config: { damping: 11, stiffness: 140 } })
          return (
            <span key={p} style={{ opacity: Math.min(1, s * 2), transform: `translateY(${(1 - s) * -260}px)` }}>
              {p}
            </span>
          )
        })}
      </div>
      <div
        style={{
          position: 'absolute',
          top: 1220,
          left: 190,
          width: 700,
          height: 18,
          borderRadius: 9,
          background: '#2dd4bf',
          transformOrigin: 'left',
          transform: `scaleX(${interpolate(f, [70, 95], [0, 1], SALE)})`
        }}
      />
    </Fondo>
  )
}

const DIAS = [
  ['Lun', 120],
  ['Mar', 340],
  ['Mié', 280],
  ['Jue', 560]
]
function Barras() {
  const f = useCurrentFrame()
  return (
    <Fondo>
      <div style={{ position: 'absolute', top: 260, width: '100%', textAlign: 'center', fontSize: 84 }}>
        Vistas por día
      </div>
      {DIAS.map(([dia, n], i) => {
        const p = interpolate(f, [15 + i * 12, 45 + i * 12], [0, 1], SALE)
        const alto = (n / 560) * 900 * p
        return (
          <div
            key={dia}
            style={{ position: 'absolute', left: 110 + i * 225, width: 180, bottom: 380, textAlign: 'center' }}
          >
            <div style={{ fontFamily: 'JetBrains Mono', fontSize: 60, marginBottom: 16 }}>{Math.round(n * p)}</div>
            <div
              style={{ height: alto, borderRadius: '20px 20px 0 0', background: n === 560 ? '#2dd4bf' : '#323c49' }}
            />
            <div
              style={{
                position: 'absolute',
                top: '100%',
                width: '100%',
                paddingTop: 20,
                fontSize: 48,
                color: '#8b97a5'
              }}
            >
              {dia}
            </div>
          </div>
        )
      })}
    </Fondo>
  )
}

const MENSAJES = [
  ['¿Ya está el video?', 0],
  ['Casi, falta la portada', 1],
  ['¡Quedó buenísimo!', 0]
]
function Mensaje({ texto, mio }) {
  const f = useCurrentFrame()
  const escribe = f < 22
  const p = interpolate(f, [22, 34], [0, 1], SALE)
  const lado = {
    alignSelf: mio ? 'flex-end' : 'flex-start',
    background: mio ? '#2dd4bf' : '#181d24',
    color: mio ? '#04201c' : '#e8edf2',
    borderRadius: 44,
    padding: '36px 48px',
    fontSize: 58
  }
  if (escribe)
    return (
      <div style={{ ...lado, display: 'flex', gap: 14, height: 70, boxSizing: 'content-box', alignItems: 'center' }}>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              background: 'currentColor',
              transform: `translateY(${-14 * Math.max(0, Math.sin((f - i * 3) * 0.5))}px)`
            }}
          />
        ))}
      </div>
    )
  return (
    <div
      style={{
        ...lado,
        opacity: p,
        transform: `scale(${0.8 + 0.2 * p})`,
        transformOrigin: mio ? 'right bottom' : 'left bottom'
      }}
    >
      {texto}
    </div>
  )
}
function Chat() {
  return (
    <Fondo>
      <div
        style={{
          position: 'absolute',
          top: 600,
          left: 80,
          right: 80,
          display: 'flex',
          flexDirection: 'column',
          gap: 40,
          fontFamily: 'Inter'
        }}
      >
        {MENSAJES.map(([texto, mio], i) => (
          <Sequence key={texto} from={6 + i * 36} layout="none">
            <Mensaje texto={texto} mio={mio} />
          </Sequence>
        ))}
      </div>
    </Fondo>
  )
}

const Tarjeta = ({ texto, style }) => (
  <div
    style={{
      position: 'absolute',
      inset: 0,
      borderRadius: 48,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: 130,
      ...style
    }}
  >
    {texto}
  </div>
)
function Cortina() {
  const f = useCurrentFrame()
  const p = interpolate(f, [30, 85], [0, 100], VAIVEN)
  return (
    <Fondo>
      <div style={{ position: 'absolute', top: 460, left: 90, width: 900, height: 1000 }}>
        <Tarjeta texto="Antes" style={{ background: '#323c49', color: '#8b97a5' }} />
        <Tarjeta
          texto="Después"
          style={{ background: '#2dd4bf', color: '#04201c', clipPath: `inset(0 ${100 - p}% 0 0)` }}
        />
        <div
          style={{
            position: 'absolute',
            top: -30,
            bottom: -30,
            left: `${p}%`,
            width: 10,
            marginLeft: -5,
            borderRadius: 5,
            background: '#fbbf24',
            opacity: p > 0 && p < 100 ? 1 : 0
          }}
        />
      </div>
    </Fondo>
  )
}

function Pasos() {
  const f = useCurrentFrame()
  const linea = interpolate(f, [15, 90], [0, 1], VAIVEN)
  return (
    <Fondo>
      <svg aria-hidden="true" viewBox="0 0 1080 1920" style={{ position: 'absolute' }}>
        <path d="M220 560 V1360" stroke="#323c49" strokeWidth="12" />
        <path
          d="M220 560 V1360"
          stroke="#2dd4bf"
          strokeWidth="12"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - linea}
        />
        {['Escribe la idea', 'Aprueba el guion', 'Publica'].map((texto, i) => {
          const marca = interpolate(f, [[15, 53, 90][i], [27, 65, 102][i]], [0, 1], SALE)
          const y = 560 + i * 400
          return (
            <g key={texto}>
              <circle
                cx="220"
                cy={y}
                r="70"
                fill="#12161b"
                stroke={marca > 0 ? '#2dd4bf' : '#323c49'}
                strokeWidth="10"
              />
              <path
                d={`M188 ${y + 2} l24 26 l42 -52`}
                fill="none"
                stroke="#2dd4bf"
                strokeWidth="14"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength="1"
                strokeDasharray="1"
                strokeDashoffset={1 - marca}
                opacity={marca > 0 ? 1 : 0}
              />
              <text x="340" y={y + 24} fontSize="70" fill="#e8edf2" opacity={0.35 + 0.65 * marca}>
                {texto}
              </text>
            </g>
          )
        })}
      </svg>
    </Fondo>
  )
}

const espera = delayRender('fuentes')
Promise.all(
  Object.entries(FUENTES).map(async ([n, a]) =>
    document.fonts.add(await new FontFace(n, `url(${staticFile(a)})`).load())
  )
).then(() => continueRender(espera))
registerRoot(() =>
  [Titulo, Barras, Chat, Cortina, Pasos].map((c, i) => (
    <Composition
      key={c.name}
      id={`escena-${i + 1}`}
      component={c}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={150}
    />
  ))
)
