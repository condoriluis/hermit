import { useState } from 'react'
import { deTipo, type Card, type PresentacionHecha, type SessionMeta } from '../../shared/types'
import { api } from './api'
import { Confirm } from './Confirm'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { Galeria, Rejilla, usePiezas } from './Piezas'
import { fechaCorta } from '../../shared/formato'
import { urlPieza } from './archivos'
import { emitir } from './senales'

/**
 * «Mis presentaciones»: las terminadas de las cards que las hacen, de la más nueva a la más vieja. Cada tarjeta es su
 * portada, su título y su fecha; un clic abre su hilo con el guion en el monitor. Su ✕ manda la carpeta entera
 * (guion, imágenes y los `.pptx`/`.pdf` exportados) a la Papelera.
 */

export function MisPresentaciones({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { datos, error } = usePiezas(cards, sessions)
  const t = useTextos('galerias').presentaciones
  const [viendo, setViendo] = useState<string | null>(null)
  const presentaciones = datos ? deTipo(datos.piezas, 'presentacion') : []

  return (
    <Galeria titulo={t.titulo} cuenta={datos ? t.cuenta(presentaciones.length) : !error && t.buscando}>
      {error && <p className="bad small">{error}</p>}
      {!datos ? null : presentaciones.length ? (
        <Rejilla clase="presentaciones" items={presentaciones}>
          {(p) => <PresentacionDe key={p.ruta} presentacion={p} onVer={setViendo} />}
        </Rejilla>
      ) : (
        <p className="estilo-vacio">{t.vacio}</p>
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
 * Una presentación terminada: su portada 16:9 (o su icono, si aún no tiene), su título y su fecha. Un clic abre su hilo
 * con el guion en el monitor; si es de una carpeta de fuera, sin hilo, enseña su portada en grande (`onVer`).
 */
function PresentacionDe({ presentacion, onVer }: { presentacion: PresentacionHecha; onVer(src: string): void }) {
  const [borrar, setBorrar] = useState(false)
  const textos = useTextos('galerias')
  const base = useTextos('base')
  const t = Math.round(presentacion.t)
  const abrir = () => {
    if (presentacion.sessionId)
      location.hash = `/s/${presentacion.sessionId}/${encodeURIComponent(presentacion.archivo)}`
    else if (presentacion.portada) onVer(urlPieza(presentacion.portada, { t }))
  }
  return (
    <div className="pieza-card">
      <button className="pieza-borrar" title={textos.presentaciones.borrarAyuda} onClick={() => setBorrar(true)}>
        ✕
      </button>
      {borrar && (
        <Confirm
          title={textos.borrarTitulo(presentacion.titulo)}
          action={base.borrar}
          danger
          onClose={() => setBorrar(false)}
          onConfirm={async () => {
            await api('/api/piezas/borrar', { ruta: presentacion.ruta })
            emitir('videos', { borrada: presentacion.ruta })
          }}
        >
          {textos.presentaciones.borrarAviso}
        </Confirm>
      )}
      <button
        className="presentacion-tile"
        title={presentacion.sessionId ? textos.abrirHilo : textos.presentaciones.ver}
        onClick={abrir}
      >
        <span className="presentacion-marco">
          {presentacion.portada ? (
            <img src={urlPieza(presentacion.portada, { previa: true, t })} alt="" loading="lazy" />
          ) : (
            <Icono de="diapositivas" />
          )}
        </span>
        <span className="pieza-titulo">{presentacion.titulo}</span>
        <span className="pieza-dato">{fechaCorta(presentacion.t)}</span>
      </button>
    </div>
  )
}
