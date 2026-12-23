import React, { Fragment } from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import './estilos.css'
import { estadoDe, MEDIDAS } from './estado.mjs'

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

// Todo se maqueta en px de video, sobre el cuadro entero: las medidas de estilos.css están en px de video y la letra
// sale de la tabla (`MEDIDAS` de estado.mjs, la misma de la previa y del ASS).

/** La letra pedida (o la de omisión del cuadro) por `factor`, redondeada a los pasos de la tabla con su mínimo. */
function letraDe(ancho: number, alto: number, tamano: number | undefined, factor: number, minima: number): number {
  const pedida = tamano || (alto > ancho ? Math.round(ancho * MEDIDAS.letraAncho) : Math.round(alto * MEDIDAS.letraAlto))
  return Math.max(minima / MEDIDAS.paso, Math.round((pedida * factor) / MEDIDAS.paso)) * MEDIDAS.paso
}

type Palabra = { t: string; s: number; e: number }
// Una página (`paginar_subtitulos` de unir.py, con máximo de renglones) trae `fichas` (sus palabras, o los trozos de
// una que no cabía, `pegada` al anterior; `p` es su palabra) y `lineas`, cuántas lleva cada renglón. Sin ellas, el
// navegador parte la línea como siempre.
type Ficha = { t: string; p?: number; pegada?: true }
type Subtitulo = {
  id: string
  inicio: number
  fin: number
  texto: string
  palabras?: Palabra[]
  fichas?: Ficha[]
  lineas?: number[]
}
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
  tamano?: number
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
    renglones?: number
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
  const { ancho, alto, subtitulos, subEstilo, textos } = props
  const { fps } = useVideoConfig()
  // Todo lo que cambia con el tiempo sale de `estadoDe`: mismo estado, mismos píxeles. render.mjs se apoya en eso para
  // dibujar cada estado distinto una sola vez.
  const estado = estadoDe(props, useCurrentFrame(), fps)

  const est = subEstilo ?? {}
  const tpl = est.plantilla ?? 'clasico'
  const letraSub = letraDe(ancho, alto, est.tamano, 1, MEDIDAS.letraMinima)
  const letraTexto = letraDe(ancho, alto, est.tamano, MEDIDAS.textos, MEDIDAS.textosMinima)
  const acento = est.acento ?? COLOR_ACENTO
  const color = est.color ?? COLOR_TEXTO

  const sub = estado.sub && subtitulos ? subtitulos[estado.sub.i] : undefined
  const estiloActiva = (activa: boolean) =>
    !activa
      ? undefined
      : tpl === 'karaoke'
        ? { background: acento, color: 'var(--media-bg)' }
        : tpl === 'neon'
          ? { color: acento, textShadow: `0 0 25px ${acento}, 0 0 55px ${acento}, 0 5px 15px var(--media-bg)` }
          : { color: acento }
  // Dónde empieza cada renglón de la página (después de la primera ficha).
  const cortes = new Set((sub?.lineas ?? []).slice(0, -1).map((_, j, ls) => ls.slice(0, j + 1).reduce((a, b) => a + b, 0)))

  return (
    <AbsoluteFill style={{ background: 'transparent' }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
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
                  // Un texto con tamaño propio no depende de los subtítulos ni del 50 % que deja `left`: llega al
                  // `textosAncho` del cuadro. Los de antes, como siempre.
                  fontSize: `${ov.tamano ? letraDe(ancho, alto, ov.tamano, 1, MEDIDAS.textosMinima) : letraTexto}px`,
                  ...(ov.tamano ? { width: 'max-content', maxWidth: `${MEDIDAS.textosAncho * 100}%` } : {}),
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
              top: `${(est.posicionY ?? MEDIDAS.posicionY) * 100}%`,
              fontSize: `${letraSub}px`,
              color,
              ...(sub.lineas ? { whiteSpace: 'nowrap' } : {}),
              ...(est.fuente && est.fuente !== 'inter' && FAMILIAS[est.fuente]
                ? { fontFamily: `'${FAMILIAS[est.fuente]}', sans-serif` }
                : {}),
            }}
          >
            {sub.fichas ? (
              // Una página (con máximo de renglones): sus fichas con un salto en cada renglón, fuera de la palabra (la
              // activa del karaoke es inline-block y no partiría la línea).
              <span>
                {sub.fichas.map((f, idx) => {
                  const activa = f.p !== undefined && (estado.sub?.activas.includes(f.p) ?? false)
                  return (
                    <Fragment key={`${sub.id}-${idx}`}>
                      {cortes.has(idx) ? <br /> : idx > 0 && !f.pegada ? ' ' : null}
                      <span
                        className={activa && tpl === 'karaoke' ? 'sub-pal-activa' : undefined}
                        style={estiloActiva(activa)}
                      >
                        {f.t}
                      </span>
                    </Fragment>
                  )
                })}
              </span>
            ) : (
            <span>
              {sub.palabras?.length
                ? sub.palabras.map((w, idx) => {
                    const activa = estado.sub?.activas.includes(idx) ?? false
                    return (
                      <span
                        key={`${sub.id}-${idx}`}
                        className={activa && tpl === 'karaoke' ? 'sub-pal-activa' : undefined}
                        style={estiloActiva(activa)}
                      >
                        {idx > 0 ? ' ' : ''}
                        {w.t}
                      </span>
                    )
                  })
                : sub.texto}
            </span>
            )}
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
