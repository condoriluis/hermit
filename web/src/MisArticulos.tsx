import { useState } from 'react'
import { deTipo, type ArticuloHecho, type Card, type SessionMeta } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { Galeria, Rejilla, usePiezas } from './Piezas'
import { fechaCorta } from '../../shared/formato'
import { urlPieza } from './archivos'
import { emitir } from './senales'

/**
 * «Mis artículos»: los artículos terminados de las skills que escriben artículos, del más nuevo al más viejo. Cada tarjeta
 * es su portada, su título, su fecha y su estado en el blog (publicado, borrador o sin publicar); un clic abre su hilo
 * con el artículo en el monitor. Su ✕ manda la carpeta entera (el artículo, su portada y lo publicado) a la Papelera.
 */

export function MisArticulos({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { datos, error } = usePiezas(cards, sessions)
  const [viendo, setViendo] = useState<string | null>(null)
  const articulos = datos ? deTipo(datos.piezas, 'articulo') : []

  return (
    <Galeria
      titulo="Mis artículos"
      cuenta={
        datos
          ? `${articulos.length === 1 ? '1 artículo' : `${articulos.length} artículos`}, del más nuevo al más viejo.`
          : !error && 'Buscando los artículos terminados…'
      }
    >
      {error && <p className="bad small">{error}</p>}
      {!datos ? null : articulos.length ? (
        <Rejilla items={articulos}>{(a) => <ArticuloDe key={a.ruta} articulo={a} onVer={setViendo} />}</Rejilla>
      ) : (
        <p className="estilo-vacio">Aún no hay artículos. Cada uno sale aquí en cuanto su skill lo termina.</p>
      )}
      {viendo && (
        <div className="lightbox" onClick={() => setViendo(null)}>
          <img src={viendo} alt="" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </Galeria>
  )
}

/**
 * Un artículo terminado: su portada 16:9 (o su icono, si aún no tiene), su título y su fecha. Un clic abre su hilo con el
 * artículo en el monitor; si es de una carpeta de fuera, sin hilo, enseña su portada en grande (`onVer`).
 */
function ArticuloDe({ articulo, onVer }: { articulo: ArticuloHecho; onVer(src: string): void }) {
  const [borrar, setBorrar] = useState(false)
  const t = Math.round(articulo.t)
  const abrir = () => {
    if (articulo.sessionId) location.hash = `/s/${articulo.sessionId}/${encodeURIComponent(articulo.archivo)}`
    else if (articulo.portada) onVer(urlPieza(articulo.portada, { t }))
  }
  return (
    <div className="pieza-card">
      <button className="pieza-borrar" title="Borrar este artículo" onClick={() => setBorrar(true)}>
        ✕
      </button>
      {borrar && (
        <Confirm
          title={`¿Borrar «${articulo.titulo}»?`}
          action="Borrar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={async () => {
            await api('/api/piezas/borrar', { ruta: articulo.ruta })
            emitir('videos', { borrada: articulo.ruta })
          }}
        >
          Su carpeta entera (el artículo, su portada y lo publicado) va a la Papelera de reciclaje, de donde puedes
          recuperarla. Lo que ya está publicado en tu blog sigue igual.
        </Confirm>
      )}
      <button className="articulo-tile" title={articulo.sessionId ? 'Abrir su hilo' : 'Verlo'} onClick={abrir}>
        <span className="articulo-marco">
          {articulo.portada ? (
            <img src={urlPieza(articulo.portada, { previa: true, t })} alt="" loading="lazy" />
          ) : (
            <Icono de="lapiz" />
          )}
        </span>
        <span className="pieza-titulo">{articulo.titulo}</span>
        <span className="pieza-dato">{fechaCorta(articulo.t)}</span>
      </button>
      {articulo.publicado?.estado === 'PUBLISHED' ? (
        articulo.publicado.url ? (
          <a
            className="insignia hecho"
            href={articulo.publicado.url}
            target="_blank"
            rel="noopener"
            title="Verlo en tu blog"
          >
            Publicado
          </a>
        ) : (
          <span className="insignia hecho">Publicado</span>
        )
      ) : articulo.publicado ? (
        <span className="insignia falta" title="Está en tu blog como borrador; ábrelo en su hilo para publicarlo">
          Borrador
        </span>
      ) : (
        <span className="insignia falta" title="Aún no se envía a tu blog; ábrelo en su hilo y pide publicarlo">
          Sin publicar
        </span>
      )}
    </div>
  )
}
