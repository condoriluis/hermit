import React, { Fragment } from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import './estilos.css'
import {
  animSubDe,
  capaAnimada,
  cssSub,
  cssTexto,
  ESTILO_CURSOR,
  estiloPiezaTexto,
  ESTILO_OCULTO,
  estadoDe,
  MEDIDAS,
  partesPieza,
  piezasSub,
  piezasTexto,
  type EstiloSubResuelto,
  type ParamsAnim,
  type ParteAnim,
} from './estado.mjs'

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
  /** Lo que se cambió de su animación (Spec 22.C2). */
  anim?: ParamsAnim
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
    /** La animación de los subtítulos (Spec 22.C2); sin ella, la de su estilo. */
    animacion?: string
    anim?: ParamsAnim
  }
  /** El estilo de los subtítulos ya resuelto (`estilo_sub` de unir.py): lo que dibuja `cssSub`. Sin él, Nítido. */
  estilo?: EstiloSubResuelto
  textos?: Texto[]
}

/** Una parte de una pieza animada: lo que se ve, el cursor (sin ocupar sitio) o lo que aún no se escribió. */
const parte = (pa: ParteAnim, j: number) => (
  <span key={j} style={pa.cursor ? ESTILO_CURSOR : pa.oculta ? ESTILO_OCULTO : undefined}>
    {pa.t}
  </span>
)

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
  const e: EstiloSubResuelto = props.estilo ?? {
    id: 'nitido',
    ...MEDIDAS.estilos.nitido,
    color: est.color ?? MEDIDAS.color,
    trazoColor: MEDIDAS.trazoColor,
  }
  // La letra de la tabla, por la escala del estilo (Una a una, más grande), redondeada igual.
  const letraSub = letraDe(ancho, alto, est.tamano, e.escala, MEDIDAS.letraMinima)
  const letraTexto = letraDe(ancho, alto, est.tamano, MEDIDAS.textos, MEDIDAS.textosMinima)
  // Inter va en la cara estática de su peso, la misma que quema el ASS (`Inter Sub` de estilos.css).
  const familia = e.fuente !== 'inter' && FAMILIAS[e.fuente] ? `'${FAMILIAS[e.fuente]}', sans-serif` : `'Inter Sub', sans-serif`
  // Con animación, cada capa se funde por su cuenta (`capaAnimada`), como en libass.
  const css = cssSub(e, letraSub, familia, !!animSubDe(subEstilo, e))

  const sub = estado.sub && subtitulos ? subtitulos[estado.sub.i] : undefined
  const piezas = sub ? piezasSub(sub, estado.sub?.activas ?? [], e) : []
  const an = estado.sub?.an

  return (
    <AbsoluteFill style={{ background: 'transparent' }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        {estado.textos.map(({ i, op, extraT, an: anTexto }) => {
            const ov = (textos ?? [])[i]
            // Palabra a palabra y Máquina de escribir van por palabra, como en la previa.
            const trozos = anTexto ? piezasTexto(ov) : null
            return (
              <div
                key={ov.id}
                className={`monitor-texto ${ov.plantilla ?? 'titulo'}`}
                style={{
                  left: `${(ov.x ?? 0.5) * 100}%`,
                  top: `${(ov.y ?? 0.22) * 100}%`,
                  transform: `translate(-50%, -50%) scale(${ov.escala ?? 1})${extraT}`,
                  // Su plantilla (#219), la misma de la previa y del ASS. Un texto con tamaño propio no depende de los
                  // subtítulos ni del 50 % que deja `left`: llega al `textosAncho` del cuadro. Los de antes, como siempre.
                  ...cssTexto(
                    ov,
                    ov.tamano ? letraDe(ancho, alto, ov.tamano, 1, MEDIDAS.textosMinima) : letraTexto,
                    ov.fuente && ov.fuente !== 'inter' && FAMILIAS[ov.fuente]
                      ? `'${FAMILIAS[ov.fuente]}', sans-serif`
                      : `'Inter Sub', sans-serif`,
                    op,
                  ),
                  ...(ov.tamano ? { width: 'max-content', maxWidth: `${MEDIDAS.textosAncho * 100}%` } : {}),
                }}
              >
                {trozos
                  ? [
                      ...trozos.piezas.map((p, idx) => {
                        const { estilo, partes } = partesPieza(p, anTexto)
                        return (
                          <Fragment key={idx}>
                            {p.antes}
                            <span style={estiloPiezaTexto(ov, estilo, op)}>{partes.map(parte)}</span>
                          </Fragment>
                        )
                      }),
                      trozos.fin,
                    ]
                  : ov.texto}
              </div>
            )
          })}
        {sub && (
          <div
            className="monitor-sub"
            style={{
              top: `${(est.posicionY ?? MEDIDAS.posicionY) * 100}%`,
              ...css.caja,
              ...(sub.lineas ? { whiteSpace: 'nowrap' } : {}),
              ...(an ? { transform: `translateY(-50%)${an.t}` } : {}),
            }}
          >
            {/* Cada capa con las mismas piezas, cada una con lo que va antes, fuera de ella: un salto de renglón de la
                página, o un espacio. */}
            {css.capas.map((c, k) => (
              <div key={k} style={capaAnimada(c, an)}>
                <span style={c.texto}>
                  {piezas.map((p, idx) => {
                    const { estilo, partes } = partesPieza(p, an)
                    return (
                      <Fragment key={`${sub.id}-${idx}`}>
                        {p.antes === '\n' ? <br /> : p.antes}
                        <span style={{ ...c.palabra(p.activa), ...estilo }}>
                          {partes.length === 1 && !partes[0].oculta ? partes[0].t : partes.map(parte)}
                        </span>
                      </Fragment>
                    )
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
