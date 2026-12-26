import { memo, useEffect, useId, useRef, useState } from 'react'
import { deInicio, mismaFamilia } from '../../shared/elencos'
import type { Card, Previa, Produce, SessionMeta } from '../../shared/types'
import { VENTA } from '../../shared/venta'
import { useDesplazando } from './desplazando'
import { hace } from '../../shared/formato'
import { useStored } from './AppBase'
import { Icono, type NombreIcono } from './Iconos'
import { Icon } from './Composer'
import { useTextos } from './idioma'

export type AccionesCartel = { elegir(c: Card): void; duplicar(c: Card): void; borrar(c: Card): void }

/**
 * Las skills del inicio, agrupadas por lo que produce cada una (`produce`): Videos, Artículos, Imágenes y, al final, las
 * que no producen nada (herramientas). Cada cartel enseña la muestra de su estilo; sin ella, su último video o, si no lo
 * tiene, su icono y qué hace; abajo, cuánto se usa. Memorizado: escribir en el compositor de abajo no las vuelve a dibujar (ni a sus videos de fondo).
 */
/** Los grupos del estante, en orden: lo que produce cada card y, al final, las que no producen nada (herramientas). */
const GRUPOS: { icono: NombreIcono; produce?: Produce }[] = [
  { icono: 'video', produce: 'video' },
  { icono: 'documento', produce: 'articulo' },
  { icono: 'imagen', produce: 'imagen' },
  { icono: 'diapositivas', produce: 'presentacion' },
  { icono: 'megafono', produce: 'publicacion' },
  { icono: 'lapiz' }
]

/** El estante: una fila de botones centrada elige el grupo; debajo, solo su parrilla. Se recuerda el último grupo. */
export const Carteles = memo(function Carteles({
  cards,
  activa,
  previas,
  sessions,
  acciones
}: {
  cards: Card[]
  activa: string
  previas: Record<string, Previa>
  sessions: SessionMeta[]
  acciones: AccionesCartel
}) {
  const { estante: t } = useTextos('marco')
  // Al desplazarlas, las que pasan bajo el cursor no arrancan su video; los botones de los grupos sí responden.
  const rejilla = useRef<HTMLDivElement>(null)
  useDesplazando(rejilla)
  // Un grupo por tipo de producción; los grupos sin carteles no salen.
  const grupos = GRUPOS.map((g) => [g, deInicio(cards).filter((c) => c.produce === g.produce)] as const).filter(
    ([, lista]) => lista.length
  )
  const [grupo, setGrupo] = useStored<string>('grupoEstilos', '')
  const grupoActiva = cards.find((c) => c.id === activa)?.produce ?? 'herramientas'
  // Si el grupo guardado ya no existe, abre el de la card elegida (o el primero). Un grupo es su `produce` o «herramientas».
  const activo =
    grupos.find(([g]) => (g.produce ?? 'herramientas') === grupo) ??
    grupos.find(([g]) => (g.produce ?? 'herramientas') === grupoActiva) ??
    grupos[0]
  const claveActiva = activo ? (activo[0].produce ?? 'herramientas') : ''
  // Al cambiar de grupo, el estante vuelve arriba (quien scrollea es .new-top).
  useEffect(() => {
    rejilla.current?.closest('.new-top')?.scrollTo({ top: 0 })
  }, [claveActiva])
  if (!activo) return null
  return (
    <div className="estantes">
      {grupos.length > 1 && (
        <div className="estantes-filtro" role="group" aria-label={t.tipo}>
          {grupos.map(([g, lista]) => {
            const clave = g.produce ?? 'herramientas'
            return (
              <button
                key={clave}
                className={`estante-filtro${clave === claveActiva ? ' on' : ''}`}
                aria-pressed={clave === claveActiva}
                onClick={() => setGrupo(clave)}
              >
                <Icono de={g.icono} />
                {t.grupos[clave]}
                <span className="cuenta">{lista.length}</span>
              </button>
            )
          })}
        </div>
      )}
      <div
        className="cards"
        ref={rejilla}
        role="region"
        aria-label={t.estilosDe(t.grupos[activo[0].produce ?? 'herramientas'])}
      >
        {activo[1].map((c) => (
          <Cartel
            key={c.id}
            c={c}
            activa={c.id === activa}
            previa={previas[c.id]}
            hilos={sessions.filter((s) => !s.archived && mismaFamilia(cards, s.cardId, c.id))}
            acciones={acciones}
          />
        ))}
      </div>
    </div>
  )
})

/** Las muestras son de Hermit y van en `web/public/estilos/`: una card tuya puede usar una de ellas, nunca una dirección de fuera. */
const MUESTRA = /^estilos\/[\w-]+\.webp$/

/** Si se está encima de un cartel, con el ratón o con el teclado. */
const encima = (e: Element) => e.matches(':hover, :focus-visible')

/**
 * Un cartel del estante. Con `muestra`, quieto enseña siempre esa imagen; al pasar el ratón o llegar con el teclado sale
 * encima su último video o, si no lo hay, qué hace el estilo. Sin ella (o si no carga): su último video, quieto hasta
 * entonces, su última imagen, la portada de su último artículo o su icono y qué hace. Abajo, cuánto se usa.
 */
function Cartel({
  c,
  activa,
  previa,
  hilos,
  acciones
}: {
  c: Card
  activa: boolean
  previa?: Previa
  hilos: SessionMeta[]
  acciones: AccionesCartel
}) {
  const { estante: t } = useTextos('marco')
  const base = useTextos('base')
  const id = useId()
  const [rota, setRota] = useState('')
  const [rueda, setRueda] = useState(false)
  const muestra = c.muestra && c.muestra !== rota && MUESTRA.test(c.muestra) ? c.muestra : undefined
  const video = previa?.tipo === 'video' ? previa : undefined
  const empezar = (cartel: Element) =>
    cartel
      .querySelector('video')
      ?.play()
      .catch(() => {})
  // `load()` deja el video como al principio y lo suelta.
  const parar = (cartel: Element) => {
    if (encima(cartel)) return
    setRueda(false)
    cartel.querySelector('video')?.load()
  }
  return (
    <button
      className={`card ${activa ? 'active' : ''}`}
      onClick={() => acciones.elegir(c)}
      // Con muestra y sin video, la descripción ya sale en el cartel: en un globo estaría dos veces.
      title={muestra && !video ? undefined : c.description}
      aria-labelledby={muestra && `${id}-titulo`}
      aria-describedby={muestra && `${id}-hace ${id}-uso${c.clips ? ` ${id}-creditos` : ''}`}
      onMouseEnter={(e) => empezar(e.currentTarget)}
      onMouseLeave={(e) => parar(e.currentTarget)}
      onFocus={(e) => encima(e.currentTarget) && empezar(e.currentTarget)}
      onBlur={(e) => parar(e.currentTarget)}
    >
      {muestra && (
        <img
          className="card-previa card-muestra"
          src={`/${muestra}`}
          alt=""
          width={896}
          height={1200}
          loading="lazy"
          decoding="async"
          onError={() => setRota(muestra)}
        />
      )}
      {/* previas de las cards: con muestra, el video no se ve hasta que rueda; sin ella, su cuadro quieto. En las de
          imágenes, la última imagen. */}
      {video ? (
        <video
          key={muestra ? 'encima' : 'solo'}
          className={`card-previa${muestra ? ` card-encima${rueda ? ' rueda' : ''}` : ''}`}
          src={video.video}
          poster={muestra ? undefined : video.cuadro}
          muted
          loop
          playsInline
          preload="none"
          onPlaying={(e) => setRueda(encima(e.currentTarget.closest('.card')!))}
        />
      ) : previa?.tipo === 'imagen' && !muestra ? (
        <img className="card-previa" src={previa.imagen} alt="" loading="lazy" />
      ) : (
        !muestra && (
          <span className="card-fondo">
            <span className="card-icon">
              <Icon icon={c.icon ?? '✦'} />
            </span>
            <span className="card-desc">{c.description}</span>
          </span>
        )
      )}
      {muestra && !video && <span className="card-velo" />}
      {/* Los estilos que se arman con clips de Flow gastan créditos de Google: se avisa con una cinta en la esquina. */}
      {c.clips && (
        <span className="card-cinta" title={t.creditosAyuda}>
          <span id={`${id}-creditos`}>{t.creditos}</span>
        </span>
      )}
      {/* En la app que se vende, las cards de Hermit ni se duplican ni se borran; las de tus estilos se borran. */}
      {(!VENTA || c.tuya) && (
        <span className="card-actions">
          {!VENTA && (
            <span
              role="button"
              title={t.duplicar(c.skill ?? '')}
              onClick={(e) => (e.stopPropagation(), acciones.duplicar(c))}
            >
              ⧉
            </span>
          )}
          <span
            role="button"
            className="danger"
            title={base.eliminar}
            onClick={(e) => (e.stopPropagation(), acciones.borrar(c))}
          >
            ✕
          </span>
        </span>
      )}
      <span className="card-pie">
        <span id={`${id}-titulo`} className="card-title">
          {c.title}
        </span>
        <Uso id={`${id}-uso`} hilos={hilos} />
        {/* Va en el pie para quedar siempre encima del título, ocupe una línea o dos. Escondida, la lee el lector. */}
        {muestra && (
          <span id={`${id}-hace`} className="card-desc" hidden={!!video}>
            {c.description}
          </span>
        )}
      </span>
    </button>
  )
}

/** Cuánto se usa una skill: los hilos que trabajan ahora, que es lo que más importa, o cuántos hay y cuándo fue el último. */
function Uso({ id, hilos }: { id: string; hilos: SessionMeta[] }) {
  const t = useTextos('marco')
  const trabajando = hilos.filter((s) => s.running).length
  if (trabajando)
    return (
      <span id={id} className="card-uso vivo">
        ● {t.estante.trabajando(trabajando)}
      </span>
    )
  if (!hilos.length)
    return (
      <span id={id} className="card-uso">
        {t.estante.sinHilos}
      </span>
    )
  return (
    <span id={id} className="card-uso">
      {t.hilos(hilos.length)} · {hace(Math.max(...hilos.map((s) => s.updatedAt)))}
    </span>
  )
}
