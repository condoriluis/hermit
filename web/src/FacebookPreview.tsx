import { useState, type ReactNode } from 'react'
import { Icono, type NombreIcono } from './Iconos'
import './FacebookPreview.css'

/**
 * La vista previa de un post de Facebook, como se ve en el feed: la página con su foto y su nombre, el texto con los
 * enlaces y los hashtags en azul, la imagen, la tarjeta del enlace y el pie de reacciones. La usan «Nueva publicación»
 * en Mis publicaciones y las tarjetas de esa galería, donde va en `compacta` (la foto se agranda con el clic, dentro
 * de la tarjeta).
 */

type Fragmento = { type: 'text' | 'link' | 'tag'; value: string }

/** El texto del post partido en texto, enlaces y hashtags, como los pinta Facebook. */
function fragmentos(contenido: string): Fragmento[] {
  const re = /(https?:\/\/[^\s]+)|(#[A-Za-z0-9_áéíóúñÁÉÍÓÚÑ]+)/g
  return contenido
    .split(re)
    .filter(Boolean)
    .map((p) => (/^https?:\/\//.test(p) ? { type: 'link' as const, value: p } : /^#/.test(p) ? { type: 'tag' as const, value: p } : { type: 'text' as const, value: p }))
}

/** La tarjeta que Facebook pone debajo cuando el post lleva un enlace que no está ya escrito en el texto. */
function TarjetaEnlace({ url }: { url: string }) {
  let host = url
  try {
    host = new URL(url).hostname
  } catch {
    // URL a medio escribir: se muestra como está.
  }
  return (
    <div className="fb-previa-enlace">
      <span className="fb-previa-enlace-host">{host}</span>
      <span className="fb-previa-enlace-cuerpo">
        <strong>{host}</strong>
        <span>{url}</span>
      </span>
      <span className="fb-previa-enlace-pie">Enlace</span>
    </div>
  )
}

/** La acción rápida de la esquina: un icono que abre el post, su hilo o el programador, según la tarjeta. */
export interface AccionPrevia {
  icono: NombreIcono
  title: string
  onClick?: () => void
  href?: string
}

export function FacebookPreview({ pagina, contenido, imagen, enlace, cuando = 'Ahora', compacta = false, accion, acciones, reacciones }: { pagina: { nombre: string; foto?: string; verificada?: boolean }; contenido: string; imagen?: string; enlace?: string; cuando?: string; compacta?: boolean; accion?: AccionPrevia; acciones?: ReactNode; reacciones?: ReactNode }) {
  const [grande, setGrande] = useState(false)
  const enlaceEnTexto = !!enlace && contenido.includes(enlace)
  const iniciales = (pagina.nombre || 'P').slice(0, 2).toUpperCase()
  return (
    <div className={`fb-previa${compacta ? ' compacta' : ''}`}>
      <div className="fb-previa-cabeza">
        <span className="fb-previa-avatar">
          {pagina.foto ? <img src={pagina.foto} alt="" loading="lazy" /> : iniciales}
        </span>
        <span className="fb-previa-quien">
          <strong>
            {pagina.nombre || 'Página'}
            {pagina.verificada && (
              <svg viewBox="0 0 16 16" aria-label="Verificada">
                <path d="M8 0a8 8 0 108 8 8 8 0 00-8-8zm3.53 5.85l-4.05 4.06a1 1 0 01-1.42 0l-2-2a1 1 0 111.42-1.41l1.31 1.3 3.34-3.35a1 1 0 111.4 1.4z" />
              </svg>
            )}
          </strong>
          <span>
            {cuando} · Público
          </span>
        </span>
        {/* Esquina superior derecha: la acción rápida de la tarjeta si la trae; si no, el «···» decorativo del feed
            en la previa completa (en la compacta no hay nada que abrir ahí). */}
        {accion ? (
          accion.href ? (
            <a className="fb-previa-accion" href={accion.href} target="_blank" rel="noreferrer" title={accion.title}>
              <Icono de={accion.icono} />
            </a>
          ) : (
            <button type="button" className="fb-previa-accion" onClick={accion.onClick} title={accion.title}>
              <Icono de={accion.icono} />
            </button>
          )
        ) : (
          !compacta && <Icono de="tres" />
        )}
      </div>
      {contenido.trim() ? (
        <p className="fb-previa-texto">
          {fragmentos(contenido).map((f, i) =>
            f.type === 'link' ? (
              <a key={i} href={f.value} target="_blank" rel="noopener noreferrer">
                {f.value}
              </a>
            ) : f.type === 'tag' ? (
              <span key={i} className="fb-previa-tag">
                {f.value}
              </span>
            ) : (
              <span key={i}>{f.value}</span>
            )
          )}
        </p>
      ) : (
        <p className="fb-previa-texto vacio">El texto de tu publicación…</p>
      )}
      {enlace && !enlaceEnTexto && <TarjetaEnlace url={enlace} />}
      {imagen && (
        <button className={`fb-previa-img${grande ? ' grande' : ''}`} onClick={() => setGrande(!grande)} title={grande ? 'Ver pequeña' : 'Ver grande'}>
          <img src={imagen} alt="" loading="lazy" />
        </button>
      )}
      <div className="fb-previa-pie">
        {reacciones}
        {/* Sin datos reales la fila muestra la misma barra en gris que la de los posts sondeados: me gusta a la
            izquierda, comentar al centro y compartir a la derecha — todos los estados se ven iguales. */}
        {acciones ?? (
          <div className="fb-social-fila">
            <span className="fb-social-izq"><Icono de="pulgar" />Me gusta</span>
            <span className="fb-social-centro"><Icono de="hilo" />Comentar</span>
            <span className="fb-social-der"><Icono de="compartir" />Compartir</span>
          </div>
        )}
      </div>
    </div>
  )
}
