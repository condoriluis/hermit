import React from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import './estilos.css'
import { estadoDe } from './estado.mjs'

// La misma lista que FUENTES_TEXTO en shared/recortes.ts (el id viaja en recortes.json), las 17: cada familia la
// declara estilos.css desde la copia única de assets/fonts. `inter` es la letra de la página y no necesita entrada.
// server/fuentes-overlay.test.ts comprueba que las dos listas sigan iguales.
const FAMILIAS: Record<string, string> = {
  inter: 'Inter',
  anton: 'Anton',
  archivo: 'Archivo Black',
  bebas: 'Bebas Neue',
  varela: 'Varela Round',
  courier: 'Courier Prime',
  figtree: 'Figtree',
  jbmono: 'JetBrains Mono',
  marcador: 'Permanent Marker',
  lilita: 'Lilita One',
  silkscreen: 'Silkscreen',
  newsreader: 'Newsreader',
  playfair: 'Playfair Display',
  arimo: 'Arimo',
  bodoni: 'Bodoni Moda',
  caveat: 'Caveat',
  'archivo-var': 'Archivo',
}

const COLOR_TEXTO = '#ffffff'
const COLOR_ACENTO = '#ffe600'

// La previa dibuja a escala de pantalla: `escalaVideo = altoMonitor/altoVideo` (~0.3-0.45 en el editor) y los
// tamaños fijos del CSS (padding 5px, radio 5px, sombras) quedan en px de pantalla — al exportar a resolución
// de video hay que llevarlos a px de video. Se renderiza el lienzo a 1/ESCALA_REF y se amplía con `zoom`, así
// las constantes del CSS pesan lo mismo que en el monitor (fuentes incluidas: se compensa abajo).
const ESCALA_REF = 0.4
const K = 1 / ESCALA_REF

type Palabra = { t: string; s: number; e: number }
type Subtitulo = { id: string; inicio: number; fin: number; texto: string; palabras?: Palabra[] }
type Texto = {
  id: string
  texto: string
  desde: number
  hasta: number
  x?: number
  y?: number
  escala?: number
  plantilla?: string
  color?: string
  fondo?: string
  fuente?: string
  animacion?: string
}

export type OverlaysProps = {
  ancho: number
  alto: number
  fps: number
  duracion: number
  formato: 'vertical' | 'horizontal' | 'cuadrado'
  subtitulos?: Subtitulo[]
  subEstilo?: {
    plantilla?: string
    tamano?: number
    posicionY?: number
    color?: string
    acento?: string
    fuente?: string
  }
  textos?: Texto[]
}

/**
 * Los subtítulos y textos del editor, renderizados con el MISMO CSS y las mismas fuentes de la vista
 * previa (estilos.css es copia literal de Recortes.css/tokens.css/styles.css). unir.py lo renderiza a
 * un .mov sin pérdida con canal alpha (render.mjs) y lo superpone al video: el MP4 lleva los mismos
 * píxeles que el monitor.
 */
export const Video: React.FC<OverlaysProps> = (props) => {
  const { ancho, alto, formato, subtitulos, subEstilo, textos } = props
  const { fps } = useVideoConfig()
  // Todo lo que cambia con el tiempo sale de `estadoDe`: mismo estado, mismos píxeles. render.mjs se apoya en eso para
  // dibujar cada estado distinto una sola vez.
  const estado = estadoDe(props, useCurrentFrame(), fps)

  const est = subEstilo ?? {}
  const tpl = est.plantilla ?? 'clasico'
  // Misma fórmula que la previa (RecortesClip.tsx): escalaVideo = 1 porque se dibuja a resolución de video.
  const letraVideo = est.tamano ?? (formato === 'vertical' ? Math.round(ancho * 0.075) : Math.round(alto * 0.085))
  const acento = est.acento ?? COLOR_ACENTO
  const color = est.color ?? COLOR_TEXTO

  const sub = estado.sub && subtitulos ? subtitulos[estado.sub.i] : undefined

  return (
    <AbsoluteFill style={{ background: 'transparent' }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: ancho / K, height: alto / K, zoom: K } as React.CSSProperties}>
        {estado.textos.map(({ i, op, extraT }) => {
            const ov = (textos ?? [])[i]
            return (
              <div
                key={ov.id}
                className={`monitor-texto ${ov.plantilla ?? 'titulo'}`}
                style={{
                  left: `${(ov.x ?? 0.5) * 100}%`,
                  top: `${(ov.y ?? 0.22) * 100}%`,
                  transform: `translate(-50%, -50%) scale(${ov.escala ?? 1})${extraT}`,
                  fontSize: `${Math.max(6, Math.round((letraVideo * 0.9) / K))}px`,
                  color: ov.color ?? COLOR_TEXTO,
                  ...(ov.fondo ? { background: ov.fondo } : {}),
                  ...(ov.fuente && ov.fuente !== 'inter' && FAMILIAS[ov.fuente]
                    ? { fontFamily: `'${FAMILIAS[ov.fuente]}', sans-serif` }
                    : {}),
                  opacity: op,
                }}
              >
                {ov.texto}
              </div>
            )
          })}
        {sub && (
          <div
            className={`monitor-sub ${tpl}`}
            style={{
              top: `${(est.posicionY ?? 0.76) * 100}%`,
              fontSize: `${Math.max(4, Math.round(letraVideo / K))}px`,
              color,
              ...(est.fuente && est.fuente !== 'inter' && FAMILIAS[est.fuente]
                ? { fontFamily: `'${FAMILIAS[est.fuente]}', sans-serif` }
                : {}),
            }}
          >
            <span>
              {sub.palabras?.length
                ? sub.palabras.map((w, idx) => {
                    const activa = estado.sub?.activas.includes(idx) ?? false
                    const palStyle = !activa
                      ? undefined
                      : tpl === 'karaoke'
                        ? { background: acento, color: 'var(--media-bg)' }
                        : tpl === 'neon'
                          ? { color: acento, textShadow: `0 0 10px ${acento}, 0 0 22px ${acento}, 0 2px 6px var(--media-bg)` }
                          : { color: acento }
                    return (
                      <span
                        key={`${sub.id}-${idx}`}
                        className={activa && tpl === 'karaoke' ? 'sub-pal-activa' : undefined}
                        style={palStyle}
                      >
                        {idx > 0 ? ' ' : ''}
                        {w.t}
                      </span>
                    )
                  })
                : sub.texto}
            </span>
          </div>
        )}
        </div>
      </div>
    </AbsoluteFill>
  )
}
