import { useEffect, useRef, useState } from 'react'
import { mmss } from '../../shared/formato'
import { Icono } from './Iconos'
import { useTextos } from './idioma'

/**
 * El reproductor de Hermit: play/pausa, barra para adelantar y atrasar, y tiempo — sin los controles del navegador.
 * `src` suena desde el principio si `autoPlay`; al cambiar de `src` (o remontarlo con `key`) empieza de cero.
 */
export function Reproductor(props: {
  src: string
  titulo?: string
  autoPlay?: boolean
  className?: string
  volumen?: number
}) {
  const textos = useTextos('marco')
  const audio = useRef<HTMLAudioElement>(null)
  const barra = useRef<HTMLDivElement>(null)
  const [sonando, setSonando] = useState(false)
  const [t, setT] = useState(0)
  const [d, setD] = useState(0)

  useEffect(() => {
    if (props.autoPlay) void audio.current?.play().catch(() => {})
    // Solo al montar o cambiar de src (el padre lo remonta con `key`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // El volumen de la previa sigue al del diálogo (0–1): lo que se baja en el slider se oye más bajo al instante.
  useEffect(() => {
    if (audio.current) audio.current.volume = props.volumen ?? 1
  }, [props.volumen])

  const alternar = () => {
    const a = audio.current
    if (!a) return
    if (sonando) a.pause()
    else {
      if (a.ended || a.currentTime >= a.duration - 0.05) a.currentTime = 0
      void a.play().catch(() => {})
    }
  }
  const buscar = (e: React.MouseEvent) => {
    const a = audio.current
    const el = barra.current
    if (!a || !el || !d) return
    const r = el.getBoundingClientRect()
    a.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d
  }

  return (
    <div className={`reproductor${props.className ? ` ${props.className}` : ''}`}>
      <audio
        ref={audio}
        src={props.src}
        preload="metadata"
        onPlay={() => setSonando(true)}
        onPause={() => setSonando(false)}
        onEnded={() => {
          setSonando(false)
          setT(0)
        }}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setD(e.currentTarget.duration || 0)}
      />
      <button
        type="button"
        className="reproductor-boton"
        onClick={alternar}
        aria-label={sonando ? textos.pausar : textos.reproducir}
        title={sonando ? textos.pausar : textos.reproducir}
      >
        <Icono de={sonando ? 'pausa' : 'play'} />
      </button>
      <div className="reproductor-cuerpo">
        {props.titulo && <span className="reproductor-titulo">{props.titulo}</span>}
        <div
          ref={barra}
          className="reproductor-barra"
          role="slider"
          aria-label={textos.posicion}
          aria-valuemin={0}
          aria-valuemax={d || 0}
          aria-valuenow={t}
          onClick={buscar}
        >
          <div className="reproductor-lleno" style={{ width: `${d ? (t / d) * 100 : 0}%` }} />
        </div>
        <span className="reproductor-tiempo">
          {mmss(t)} / {mmss(d)}
        </span>
      </div>
    </div>
  )
}
