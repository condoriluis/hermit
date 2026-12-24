import { useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import {
  deTipo,
  type BorradorFB,
  type Card,
  type ImagenHecha,
  type PublicacionHecha,
  type Red,
  type SessionMeta
} from '../../shared/types'
import { api, ErrorApi } from './api'
import { notificar } from './avisos'
import { Confirm } from './Confirm'
import { Picker } from './Composer'
import { Icono } from './Iconos'
import { Galeria, Rejilla, usePiezas } from './Piezas'
import { CalendarioRedes } from './Redes'
import { FacebookPreview } from './FacebookPreview'
import './Redes.css'
import { IDIOMA } from '../../shared/idioma'
import { dos, fechaCorta, MESES_CORTOS } from '../../shared/formato'
import { urlPieza } from './archivos'

/**
 * «Mis publicaciones»: los posts de Facebook, del más nuevo al más viejo — los que programan las cards (cada uno es su
 * pieza) y los que escribes aquí a mano con «Nueva publicación». Cada tarjeta es el post como se verá en el feed (la
 * previa real de Facebook: su página, su texto, su foto o su enlace), y debajo su estado —la nube dice si ya salió,
 * sigue esperando o falló— con la hora y sus acciones. «Abrir hilo» va a su conversación; la basura la quita de la cola
 * y manda la carpeta a la Papelera (la escrita a mano solo sale de la cola).
 */

/** Lo que la nube sabe de cada publicación programada, por su `ref`. */
interface PostNube {
  ref: string
  tipo: 'texto' | 'foto' | 'enlace'
  texto: string
  link?: string
  foto?: string
  estado: 'espera' | 'publicado' | 'error'
  error?: string
  /** Cuándo se dejó en la cola; sin él (posts viejos) se ordena por `cuando`. */
  creado?: number
  /** El id que devolvió Meta al publicar: `página_post` en el feed, el de la foto en una foto. */
  media?: string
  cuando: number
  pagina: string
}

/** El enlace real al post en Facebook, armado con el id que devolvió Meta. Solo existe si ya salió. */
function enlaceFacebook(post: PostNube): string | undefined {
  if (post.estado !== 'publicado' || !post.media) return undefined
  const [pagina, historia] = post.media.split('_')
  return historia ? `https://www.facebook.com/${pagina}/posts/${historia}` : `https://www.facebook.com/${post.media}`
}

/** Un comentario de una página de Facebook, tal como lo guarda la nube tras sondear el feed. */
interface FbComentario {
  id: string
  de: string
  mensaje: string
  creado: number
  oculto: boolean
  /** Lo escribió la propia página (una respuesta nuestra). */
  mio: boolean
  padre?: string
}

/** Un post publicado con sus comentarios y contadores, de `GET /api/redes/facebook/comentarios`. */
/** Lo que necesita la vista previa completa de un post — la misma del diálogo de programar — en solo lectura. */
interface PreviaFb {
  pagina: { nombre: string; foto?: string }
  contenido: string
  imagen?: string
  enlace?: string
  cuando: string
  pie: string
}

interface FbPostComentarios {
  post: string
  pagina: string
  texto: string
  cuando: number
  actualizado: number
  likes: number
  shares: number
  comentarios: FbComentario[]
}

/** Lo que la IA propuso de un comentario, de `GET /api/redes/facebook/comentarios/analisis`, por id de Meta. */
interface FbAnalisis {
  categoria?: string
  clasificacion?: string
  confianza?: number
  sentimiento?: string
  tema?: string
  razon?: string
  accion?: 'responder' | 'ocultar' | 'borrar' | 'ninguna' | string
  respuesta?: string | null
  respondido?: boolean
}
type AnalisisFb = Record<string, FbAnalisis>

/** `1797022932783` → `12 oct, 16:00` (hora local). */
const fecha = (ms: number) => {
  const d = new Date(ms)
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}, ${dos(d.getHours())}:${dos(d.getMinutes())}`
}

export function MisPublicaciones({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const { datos, error } = usePiezas(cards, sessions)
  const [posts, setPosts] = useState<Map<string, PostNube>>(new Map())
  const [borradores, setBorradores] = useState<BorradorFB[]>([])
  const [papelera, setPapelera] = useState<BorradorFB[]>([])
  const [paginas, setPaginas] = useState<Map<string, string>>(new Map())
  const [comentarios, setComentarios] = useState<FbPostComentarios[]>([])
  const [analisis, setAnalisis] = useState<AnalisisFb>({})
  // null = cerrada; { pagina } = abierta, filtrada a esa página cuando se entra desde la barra de un post.
  const [verComentarios, setVerComentarios] = useState<{ pagina?: string } | null>(null)
  const [borradorAbierto, setBorradorAbierto] = useState<BorradorFB | null>(null)
  const [nuevaAbierta, setNuevaAbierta] = useState(false)
  // El filtro por página de Facebook: '' = todas; un id = solo los posts de esa página (los borradores aún no tienen página).
  const [filtroPagina, setFiltroPagina] = useState('')
  const [verPapelera, setVerPapelera] = useState(false)
  const [listo, setListo] = useState(false)
  // La vista previa completa de un post que aún no salió (programada, fallida o sin programar): solo lectura.
  const [vistaPrevia, setVistaPrevia] = useState<PreviaFb | null>(null)
  // Mientras la nube no sabe los números de un post publicado, su fila muestra esqueleto en vez de las etiquetas.
  const [cargandoC, setCargandoC] = useState(true)
  const sondeoAuto = useRef(false)

  // El estado real vive en la nube y los borradores en el servidor: se piden junto con las piezas y se repiten con sus avisos.
  useEffect(() => {
    let vivo = true
    let cargadas = 0
    const terminar = () => {
      cargadas++
      if (cargadas >= 6 && vivo) setListo(true)
    }
    const leer = () => {
      api<PostNube[]>('/api/redes/facebook/posts')
        .then((ps) => vivo && setPosts(new Map(ps.map((p) => [p.ref, p]))))
        .catch(() => {})
        .finally(terminar)
      api<BorradorFB[]>('/api/redes/facebook/borradores')
        .then((bs) => vivo && setBorradores(bs))
        .catch(() => {})
        .finally(terminar)
      api<BorradorFB[]>('/api/redes/facebook/papelera')
        .then((bs) => vivo && setPapelera(bs))
        .catch(() => {})
        .finally(terminar)
      api<Red[]>('/api/redes')
        .then((rs) => {
          const fb = rs.find((r) => r.id === 'facebook')
          if (fb?.cuentas) vivo && setPaginas(new Map(fb.cuentas.map((c) => [c.id, c.nombre ?? c.id])))
        })
        .catch(() => {})
        .finally(terminar)
      api<FbPostComentarios[]>('/api/redes/facebook/comentarios')
        .then((cs) => vivo && setComentarios(cs))
        .catch(() => {})
        .finally(terminar)
        .finally(() => vivo && setCargandoC(false))
      api<AnalisisFb>('/api/redes/facebook/comentarios/analisis')
        .then((a) => vivo && setAnalisis(a))
        .catch(() => {})
        .finally(terminar)
    }
    leer()
    addEventListener('hermit-redes', leer)
    return () => {
      vivo = false
      removeEventListener('hermit-redes', leer)
    }
  }, [])

  const publicaciones = datos ? deTipo(datos.piezas, 'publicacion') : []
  const conPieza = new Set(publicaciones.map((p) => p.ref).filter(Boolean))
  // Los posts que no salieron de una card (los de «Nueva publicación») también salen aquí, del más nuevo al más viejo.
  const sueltas = [...posts.values()]
    .filter((p) => !conPieza.has(p.ref))
    .sort((a, b) => (b.creado ?? b.cuando) - (a.creado ?? a.cuando))
  const paginasLista = [...paginas].map(([id, nombre]) => ({ id, nombre }))
  // La página como la pinta la previa de Facebook: su nombre y el retrato que resuelve la nube.
  const paginaDe = (id?: string) =>
    id ? { nombre: paginas.get(id) ?? 'Tu página', foto: `/api/redes/facebook/foto/${id}` } : undefined
  const primeraPagina = { nombre: 'Tu página', foto: undefined }
  // Los comentarios que escribió la gente (los de la página no cuentan: son nuestras respuestas).
  const totalComentarios = comentarios.reduce((n, p) => n + p.comentarios.filter((c) => !c.mio).length, 0)
  // Los posts sondeados por la nube, por su id de Facebook (`página_post`): cada tarjeta encuentra los suyos.
  const comentariosPorPost = new Map(comentarios.map((c) => [c.post, c]))
  // La bandeja de comentarios: un solo lugar para leer, responder, ocultar, borrar y analizar.
  const abrirComentarios = (pagina?: string) => setVerComentarios(pagina ? { pagina } : {})

  // Si un post publicado aún no tiene datos en la nube, se revisa solo — pero con mesura: una vez cada 5 minutos
  // como mucho (sobrevive a salir y volver a la vista) y solo las páginas que tienen posts sin datos, en paralelo.
  // Sin eso cada visita disparaba un sondeo de todas las páginas y el esqueleto se quedaba cargando más de 10 s.
  useEffect(() => {
    if (!listo || sondeoAuto.current) return
    sondeoAuto.current = true
    const tienen = new Set(comentarios.map((c) => c.post))
    const faltan = [...posts.values()].filter((p) => p.estado === 'publicado' && p.media && !tienen.has(p.media))
    if (!faltan.length) return
    const ultimo = Number(sessionStorage.getItem('hermit-fb-sondeo-auto') ?? 0)
    if (Date.now() - ultimo < 5 * 60_000) return
    sessionStorage.setItem('hermit-fb-sondeo-auto', String(Date.now()))
    const deQuien = [...new Set(faltan.map((p) => p.pagina).filter((x): x is string => !!x))]
    setCargandoC(true)
    const sondas = deQuien.length
      ? deQuien.map((pagina) => api('/api/redes/facebook/comentarios/sondear', { pagina }))
      : [api('/api/redes/facebook/comentarios/sondear', {})]
    Promise.all(sondas)
      .then(() => api<FbPostComentarios[]>('/api/redes/facebook/comentarios'))
      .then(setComentarios)
      .catch(() => {})
      .finally(() => setCargandoC(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, posts, comentarios])

  // Lista unificada: borradores, publicaciones de cards y posts sueltos, del más nuevo al más viejo
  // según cuándo se crearon (no cuándo salen: un post programado a futuro no flota arriba).
  type Item = {
    tipo: 'borrador' | 'publicacion' | 'suelto'
    fecha: number
    borrador?: BorradorFB
    publicacion?: PublicacionHecha
    post?: PostNube
  }
  const items: Item[] = [
    ...borradores.map((b) => ({ tipo: 'borrador' as const, fecha: b.creado, borrador: b })),
    ...publicaciones.map((p) => ({
      tipo: 'publicacion' as const,
      fecha: p.t,
      publicacion: p,
      post: p.ref ? posts.get(p.ref) : undefined
    })),
    ...sueltas.map((p) => ({ tipo: 'suelto' as const, fecha: p.creado ?? p.cuando, post: p }))
  ].sort((a, b) => b.fecha - a.fecha)

  // La página de cada pieza: la publicación la sabe por su card y el post suelto por la nube. Los borradores no
  // tienen página hasta que se programan, así que solo salen en «Todas».
  const paginaDeItem = (i: Item) => i.publicacion?.pagina ?? i.post?.pagina
  const itemsVisibles = filtroPagina ? items.filter((i) => paginaDeItem(i) === filtroPagina) : items
  const cuentaPagina = new Map<string, number>()
  for (const i of items) {
    const id = paginaDeItem(i)
    if (id) cuentaPagina.set(id, (cuentaPagina.get(id) ?? 0) + 1)
  }

  const total = items.length
  return (
    <Galeria
      titulo="Mis publicaciones"
      cuenta={
        datos && listo
          ? `${total === 1 ? '1 publicación' : `${total} publicaciones`}, del más nuevo al más viejo.`
          : !error && 'Buscando las publicaciones…'
      }
      acciones={
        <>
          {paginasLista.length > 0 && (
            <button
              className="mis-ritmo"
              title="Escribir y programar una publicación a mano"
              onClick={() => setNuevaAbierta(true)}
            >
              <Icono de="lapiz" /> Nueva publicación
            </button>
          )}
          {papelera.length > 0 && (
            <button className="mis-ritmo" title="Ver borradores eliminados" onClick={() => setVerPapelera(true)}>
              <Icono de="basura" /> Papelera ({papelera.length})
            </button>
          )}
          <button
            className="mis-ritmo"
            title="Comentarios y contadores de tus publicaciones en Facebook"
            onClick={() => setVerComentarios({})}
          >
            <Icono de="hilo" /> Comentarios{totalComentarios ? ` (${totalComentarios})` : ''}
          </button>
          <button
            className="mis-ritmo"
            title="Ver posts programados en Meta Business Suite"
            onClick={() => window.open('https://business.facebook.com/latest/posts', '_blank')}
          >
            <Icono de="megafono" /> Ver en Facebook
          </button>
        </>
      }
    >
      {error && <p className="bad small">{error}</p>}
      {/* El calendario de posts de cada página de Facebook (su ritmo de 2 al día), como el de videos en «Mis videos». */}
      <CalendarioRedes marcas={datos?.redes} posts />
      {/* El filtro por página: ver solo los posts de una página, o todas revueltas. */}
      {paginas.size > 0 && (
        <div className="programar-destinos">
          <button className={`chip destino${filtroPagina === '' ? ' on' : ''}`} onClick={() => setFiltroPagina('')}>
            Todas ({items.length})
          </button>
          {[...paginas].map(([id, nombre]) => (
            <button
              key={id}
              className={`chip destino${filtroPagina === id ? ' on' : ''}`}
              title={filtroPagina === id ? 'Quitar el filtro' : `Ver solo los posts de ${nombre}`}
              onClick={() => setFiltroPagina((f) => (f === id ? '' : id))}
            >
              {nombre}
              {cuentaPagina.get(id) ? ` (${cuentaPagina.get(id)})` : ''}
            </button>
          ))}
        </div>
      )}
      {!datos || !listo ? null : !total ? (
        <p className="estilo-vacio">
          Aún no hay publicaciones. Pide una a la card «Publicación para Facebook» o programa una ya hecha.
        </p>
      ) : !itemsVisibles.length ? (
        <p className="estilo-vacio">Esta página aún no tiene publicaciones.</p>
      ) : (
        <Rejilla clase="videos publicaciones" items={itemsVisibles}>
          {(item) => {
            if (item.tipo === 'borrador' && item.borrador) {
              return (
                <BorradorCard
                  key={item.borrador.id}
                  borrador={item.borrador}
                  pagina={primeraPagina}
                  onProgramar={() => setBorradorAbierto(item.borrador!)}
                  onCambio={() => dispatchEvent(new Event('hermit-redes'))}
                />
              )
            }
            if (item.tipo === 'publicacion' && item.publicacion) {
              const p = item.publicacion
              const post = p.ref ? posts.get(p.ref) : undefined
              return (
                <PublicacionDe
                  key={p.ruta}
                  publicacion={p}
                  post={post}
                  pagina={paginaDe(p.pagina ?? post?.pagina)}
                  comentarios={post?.media ? comentariosPorPost.get(post.media) : undefined}
                  cargando={cargandoC}
                  onVerComentarios={abrirComentarios}
                  onVer={setVistaPrevia}
                  onCambio={() => dispatchEvent(new Event('hermit-redes'))}
                />
              )
            }
            if (item.tipo === 'suelto' && item.post) {
              return (
                <PostSuelto
                  key={item.post.ref}
                  post={item.post}
                  pagina={paginaDe(item.post.pagina)}
                  comentarios={item.post.media ? comentariosPorPost.get(item.post.media) : undefined}
                  cargando={cargandoC}
                  onVerComentarios={abrirComentarios}
                  onVer={setVistaPrevia}
                  onCambio={() => dispatchEvent(new Event('hermit-redes'))}
                />
              )
            }
            return null
          }}
        </Rejilla>
      )}
      {(borradorAbierto || nuevaAbierta) && paginasLista.length > 0 && (
        <NuevaPublicacion
          paginas={paginasLista}
          imagenes={datos ? deTipo(datos.piezas, 'imagen').slice(0, 60) : []}
          borrador={borradorAbierto ?? undefined}
          onClose={() => {
            setBorradorAbierto(null)
            setNuevaAbierta(false)
          }}
          onHecho={async () => {
            // El borrador ya se programó/publicó: se consume del todo, no va a la papelera (eso es para los que el usuario descarta).
            if (borradorAbierto)
              await api(`/api/redes/facebook/borradores/${borradorAbierto.id}`, { definitivo: true }).catch(() => {})
            setBorradorAbierto(null)
            setNuevaAbierta(false)
            dispatchEvent(new Event('hermit-redes'))
          }}
        />
      )}
      {verComentarios && (
        <ComentariosFb
          inicial={comentarios}
          pagina={verComentarios.pagina}
          analisis={analisis}
          paginas={paginas}
          onClose={() => setVerComentarios(null)}
          onCambio={(cs) => {
            setComentarios(cs)
            dispatchEvent(new Event('hermit-redes'))
          }}
          onAnalisis={setAnalisis}
        />
      )}
      {vistaPrevia && (
        <div className="modal-backdrop" onClick={() => setVistaPrevia(null)}>
          {/* Sin título: el dialog entero es la previa del post, lo más grande posible. */}
          <div className="modal previa-post" onClick={(e) => e.stopPropagation()}>
            <div className="modal-body">
              <FacebookPreview
                pagina={vistaPrevia.pagina}
                contenido={vistaPrevia.contenido}
                imagen={vistaPrevia.imagen}
                enlace={vistaPrevia.enlace}
                cuando={vistaPrevia.cuando}
              />
              <p className="muted small">{vistaPrevia.pie}</p>
            </div>
          </div>
        </div>
      )}
      {verPapelera && (
        <div className="modal-fondo" onClick={() => setVerPapelera(false)}>
          <div className="modal papelera" onClick={(e) => e.stopPropagation()}>
            <h2>Papelera de borradores</h2>
            <p className="muted small">Los borradores eliminados se pueden restaurar. Se borran a los 7 días.</p>
            <div className="papelera-lista">
              {papelera.map((b) => (
                <div key={b.id} className="papelera-item">
                  <div className="papelera-info">
                    <strong>{b.titulo}</strong>
                    <span className="muted small">
                      {b.texto.slice(0, 80)}
                      {b.texto.length > 80 ? '…' : ''}
                    </span>
                    <span className="muted small">
                      Eliminado {new Date(b.eliminado ?? 0).toLocaleDateString(IDIOMA)}
                    </span>
                  </div>
                  <div className="papelera-acciones">
                    <button
                      className="publicacion-accion"
                      onClick={async () => {
                        await api(`/api/redes/facebook/papelera/${b.id}`, { accion: 'restaurar' })
                        setVerPapelera(false)
                        dispatchEvent(new Event('hermit-redes'))
                      }}
                    >
                      Restaurar
                    </button>
                    <button
                      className="publicacion-quitar"
                      onClick={async () => {
                        await api(`/api/redes/facebook/papelera/${b.id}`, { accion: 'borrar' })
                        dispatchEvent(new Event('hermit-redes'))
                      }}
                    >
                      <Icono de="basura" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button className="boton" onClick={() => setVerPapelera(false)}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </Galeria>
  )
}

/**
 * Una publicación escrita a mano, vista como el post real de Facebook: el texto, la foto o el enlace tal como saldrán
 * en el feed, y debajo su estado y su hora. Su ✕ la saca de la cola de la nube si aún no sale (la que ya se publicó
 * queda en el historial de Facebook).
 */
function PostSuelto({
  post,
  pagina,
  comentarios,
  cargando,
  onVerComentarios,
  onVer,
  onCambio
}: {
  post: PostNube
  pagina?: { nombre: string; foto?: string }
  comentarios?: FbPostComentarios
  cargando?: boolean
  onVerComentarios(pagina?: string): void
  onVer(v: PreviaFb): void
  onCambio(): void
}) {
  const [borrar, setBorrar] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const [fallo, setFallo] = useState('')
  const imagen = post.foto ? `/api/redes/facebook/fotos/${post.foto}?previa` : undefined
  // La tarjeta usa la versión de 400px (`?previa`); la vista previa completa del ojo pide la foto entera.
  const imagenFull = post.foto ? `/api/redes/facebook/fotos/${post.foto}` : undefined
  const enlace = enlaceFacebook(post)
  const insignia = post.estado === 'publicado' ? 'hecho' : post.estado === 'error' ? 'mal' : 'falta'
  const texto = post.estado === 'publicado' ? 'Publicada' : post.estado === 'error' ? 'Falló' : 'Programada'
  const seQuita = post.estado !== 'publicado'

  async function quitar() {
    setQuitando(true)
    setFallo('')
    try {
      await api(`/api/redes/facebook/posts/${post.ref}`, {})
      onCambio()
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setQuitando(false)
    }
  }

  return (
    <div className="pieza-card">
      {borrar && (
        <Confirm
          title="¿Quitar esta publicación?"
          action="Quitar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={quitar}
        >
          {post.estado === 'espera'
            ? 'Sale de la cola de Facebook: no llegará a publicarse.'
            : 'Se borra su registro; lo que pasó en Facebook sigue igual.'}
        </Confirm>
      )}
      <div className="publicacion-tile">
        <FacebookPreview
          compacta
          pagina={pagina ?? { nombre: 'Tu página' }}
          contenido={post.texto}
          imagen={imagen}
          enlace={post.link}
          cuando={fecha(post.cuando)}
          accion={enlace ? { icono: 'fuera', title: 'Ver la publicación en Facebook', href: enlace } : undefined}
          acciones={
            post.estado === 'publicado' ? (
              comentarios ? (
                <FbSocial comentarios={comentarios} onComentar={() => onVerComentarios(comentarios.pagina)} />
              ) : cargando ? (
                <FbEsqueleto />
              ) : undefined
            ) : undefined
          }
          reacciones={post.estado === 'publicado' ? (comentarios || cargando ? false : undefined) : undefined}
        />
        <div className="publicacion-pie">
          <span className={`insignia ${insignia}`}>{texto}</span>
          {post.error && (
            <span className="publicacion-error" title={post.error}>
              {post.error}
            </span>
          )}
          <div className="publicacion-acciones">
            {post.estado === 'publicado' && <span className="publicacion-fecha">{fecha(post.cuando)}</span>}
            {/* «Ver post» ya está en la esquina de la previa; aquí solo queda lo que no se repite. */}
            {post.estado !== 'publicado' && (
              <button
                className="publicacion-accion"
                title="Ver la vista previa completa"
                onClick={() =>
                  onVer({
                    pagina: pagina ?? { nombre: 'Tu página' },
                    contenido: post.texto,
                    imagen: imagenFull ?? imagen,
                    enlace: post.link,
                    cuando: fecha(post.cuando),
                    pie: `${pagina?.nombre ?? 'Tu página'} · ${texto}`
                  })
                }
              >
                <Icono de="ojo" />
              </button>
            )}
            {seQuita && (
              <button className="publicacion-quitar" title="Quitar esta publicación" onClick={() => setBorrar(true)}>
                <Icono de="basura" />
              </button>
            )}
          </div>
        </div>
      </div>
      {quitando && <span className="muted small">Quitando…</span>}
      {fallo && <span className="bad small">{fallo}</span>}
    </div>
  )
}

/**
 * Un borrador que dejó la card «Publicación para Facebook», visto como el post real de Facebook, con el sello
 * «Borrador». «Programar» abre el compositor ya lleno para elegir las páginas; su ✕ lo descarta.
 */
function BorradorCard({
  borrador,
  pagina,
  onProgramar,
  onCambio
}: {
  borrador: BorradorFB
  pagina?: { nombre: string; foto?: string }
  onProgramar(): void
  onCambio(): void
}) {
  const [borrar, setBorrar] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const [fallo, setFallo] = useState('')
  const imagen = borrador.foto ? `/api/redes/facebook/fotos/${borrador.foto}?previa` : undefined

  async function quitar() {
    setQuitando(true)
    setFallo('')
    try {
      await api(`/api/redes/facebook/borradores/${borrador.id}`, {})
      onCambio()
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setQuitando(false)
    }
  }

  return (
    <div className="pieza-card">
      {borrar && (
        <Confirm
          title="¿Descartar este borrador?"
          action="Descartar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={quitar}
        >
          El post que escribió el agente se borra; no se publica nada.
        </Confirm>
      )}
      <div className="publicacion-tile">
        <FacebookPreview
          compacta
          pagina={pagina ?? { nombre: 'Tu página' }}
          contenido={borrador.texto}
          imagen={imagen}
          enlace={borrador.link}
          cuando="Borrador"
          accion={{ icono: 'calendario', title: 'Programar este borrador', onClick: onProgramar }}
        />
        <div className="publicacion-pie">
          <span className="insignia falta">Borrador</span>
          <span className="publicacion-nombre" title={borrador.titulo}>
            {borrador.titulo}
          </span>
          <div className="publicacion-acciones">
            {/* «Programar» ya está en la esquina de la previa; aquí solo queda descartar. */}
            <button className="publicacion-quitar" title="Descartar este borrador" onClick={() => setBorrar(true)}>
              <Icono de="basura" />
            </button>
          </div>
        </div>
      </div>
      {quitando && <span className="muted small">Descartando…</span>}
      {fallo && <span className="bad small">{fallo}</span>}
    </div>
  )
}

/**
 * Una publicación terminada, vista como el post real de Facebook (su texto, su foto o su enlace), con su estado y su
 * hora debajo. «Abrir hilo» va a su conversación; su ✕ la quita de la cola de la nube si aún espera y manda la carpeta
 * a la Papelera.
 */
function PublicacionDe({
  publicacion,
  post,
  pagina,
  comentarios,
  cargando,
  onVerComentarios,
  onVer,
  onCambio
}: {
  publicacion: PublicacionHecha
  post?: PostNube
  pagina?: { nombre: string; foto?: string }
  comentarios?: FbPostComentarios
  cargando?: boolean
  onVerComentarios(pagina?: string): void
  onVer(v: PreviaFb): void
  onCambio(): void
}) {
  const [borrar, setBorrar] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const [fallo, setFallo] = useState('')
  const imagen = post?.foto
    ? `/api/redes/facebook/fotos/${post.foto}?previa`
    : publicacion.portada
      ? urlPieza(publicacion.portada, { previa: true, t: Math.round(publicacion.t) })
      : undefined
  // La tarjeta usa la versión de 400px (`?previa`); la vista previa completa del ojo pide la imagen entera.
  const imagenFull = post?.foto
    ? `/api/redes/facebook/fotos/${post.foto}`
    : publicacion.portada
      ? urlPieza(publicacion.portada, { t: Math.round(publicacion.t) })
      : undefined
  const contenido = post?.texto ?? publicacion.texto
  const enlace = post?.link
  const enlacePost = post ? enlaceFacebook(post) : undefined
  const abrir = () => {
    if (publicacion.sessionId) location.hash = `/s/${publicacion.sessionId}/${encodeURIComponent(publicacion.archivo)}`
  }
  const estado = !publicacion.ref ? 'sin' : (post?.estado ?? 'espera')
  const insignia = estado === 'publicado' ? 'hecho' : estado === 'error' ? 'mal' : 'falta'
  const texto =
    estado === 'publicado'
      ? 'Publicada'
      : estado === 'error'
        ? 'Falló'
        : estado === 'sin'
          ? 'Sin programar'
          : 'Programada'
  const cuando = post?.cuando ?? publicacion.cuando

  async function quitar() {
    setQuitando(true)
    setFallo('')
    try {
      // Si sigue en la cola de la nube, sale de ahí primero; la que ya salió no se puede quitar.
      if (publicacion.ref && post?.estado === 'espera') await api(`/api/redes/facebook/posts/${publicacion.ref}`, {})
      await api('/api/piezas/borrar', { ruta: publicacion.ruta })
      dispatchEvent(new Event('hermit-videos'))
      onCambio()
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setQuitando(false)
    }
  }

  return (
    <div className="pieza-card">
      {borrar && (
        <Confirm
          title={`¿Borrar «${publicacion.titulo}»?`}
          action="Borrar"
          danger
          onClose={() => setBorrar(false)}
          onConfirm={quitar}
        >
          {publicacion.ref && post?.estado === 'espera'
            ? 'Sale de la cola de Facebook y su carpeta va a la Papelera, de donde puedes recuperarla.'
            : 'Su carpeta va a la Papelera de reciclaje, de donde puedes recuperarla. Lo que ya se publicó en Facebook sigue igual.'}
        </Confirm>
      )}
      <div className="publicacion-tile">
        <FacebookPreview
          compacta
          pagina={pagina ?? { nombre: 'Tu página' }}
          contenido={contenido}
          imagen={imagen}
          enlace={enlace}
          cuando={cuando ? fecha(cuando) : fechaCorta(publicacion.t)}
          accion={
            enlacePost
              ? { icono: 'fuera', title: 'Ver la publicación en Facebook', href: enlacePost }
              : publicacion.sessionId
                ? { icono: 'hilo', title: 'Abrir su hilo', onClick: abrir }
                : undefined
          }
          acciones={
            estado === 'publicado' ? (
              comentarios ? (
                <FbSocial comentarios={comentarios} onComentar={() => onVerComentarios(comentarios.pagina)} />
              ) : cargando ? (
                <FbEsqueleto />
              ) : undefined
            ) : undefined
          }
          reacciones={estado === 'publicado' ? (comentarios || cargando ? false : undefined) : undefined}
        />
        <div className="publicacion-pie">
          <span className={`insignia ${insignia}`}>{texto}</span>
          {post?.error ? (
            <span className="publicacion-error" title={post.error}>
              {post.error}
            </span>
          ) : (
            <span className="publicacion-nombre" title={publicacion.titulo}>
              {publicacion.titulo}
            </span>
          )}
          <div className="publicacion-acciones">
            {estado === 'publicado' && cuando && <span className="publicacion-fecha">{fecha(cuando)}</span>}
            {estado !== 'publicado' && (
              <button
                className="publicacion-accion"
                title="Ver la vista previa completa"
                onClick={() =>
                  onVer({
                    pagina: pagina ?? { nombre: 'Tu página' },
                    contenido,
                    imagen: imagenFull ?? imagen,
                    enlace,
                    cuando: cuando ? fecha(cuando) : fechaCorta(publicacion.t),
                    pie: `${pagina?.nombre ?? 'Tu página'} · ${texto}`
                  })
                }
              >
                <Icono de="ojo" />
              </button>
            )}
            {/* La esquina ya lleva «Ver post» (publicada) o «Abrir hilo»; en el pie solo va lo que no se repite. */}
            {enlacePost && publicacion.sessionId && (
              <button className="publicacion-accion" onClick={abrir} title="Abrir su hilo">
                Abrir hilo
              </button>
            )}
            <button className="publicacion-quitar" title="Borrar esta publicación" onClick={() => setBorrar(true)}>
              <Icono de="basura" />
            </button>
          </div>
        </div>
      </div>
      {quitando && <span className="muted small">Quitando…</span>}
      {fallo && <span className="bad small">{fallo}</span>}
    </div>
  )
}

/** `2026-12-12 16:00` (la hora del servidor) → `12 dic, 16:00`. */
const cuandoLocal = (s: string) => fecha(new Date(s.replace(' ', 'T')).getTime())

/**
 * Escribir una publicación de Facebook a mano: el texto, un enlace y una
 * imagen opcionales, y las páginas a las que va. Cada página toma su siguiente hueco libre del ritmo —el mismo de los
 * videos, contando los posts que ya esperan— así que nunca pisa uno ya programado. Sale a su hora aunque Hermit esté
 * apagado: la cola vive en la nube.
 */
function NuevaPublicacion({
  paginas,
  imagenes,
  borrador,
  onClose,
  onHecho
}: {
  paginas: { id: string; nombre: string }[]
  imagenes: ImagenHecha[]
  borrador?: BorradorFB
  onClose(): void
  onHecho(): void
}) {
  // Un texto por página: cada una tiene su nicho y el agente escribe el suyo. `paginaTexto` es la que se ve y se edita.
  // Con un borrador de la card, todas las páginas empiezan con su texto: se edita por página con «Para:».
  const [textos, setTextos] = useState<Record<string, string>>(() =>
    borrador ? Object.fromEntries(paginas.map((p) => [p.id, borrador.texto])) : {}
  )
  const [paginaTexto, setPaginaTexto] = useState('')
  const [link, setLink] = useState(borrador?.link ?? '')
  const [archivo, setArchivo] = useState<File | null>(null)
  const [vista, setVista] = useState('')
  const [verGaleria, setVerGaleria] = useState(false)
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [huecos, setHuecos] = useState<Record<string, string>>({})
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  // De qué post se trata: con él, el servidor sabe que reintentar es el mismo y no lo repite donde ya quedó.
  const [idPost] = useState(() => borrador?.id ?? crypto.randomUUID())
  // Las páginas donde ya quedó, si otra falló, con su hora.
  const [hechas, setHechas] = useState<Record<string, string>>({})
  const faltan = [...sel].filter((id) => !hechas[id]).length
  const texto = textos[paginaTexto] ?? ''

  // El siguiente hueco de cada página elegida, para enseñarlo antes de programar.
  useEffect(() => {
    const ids = [...sel]
    if (!ids.length) return void setHuecos({})
    api<{ paginas: Record<string, string> }>(`/api/redes/facebook/huecos?paginas=${ids.join(',')}`)
      .then((r) => setHuecos(r.paginas))
      .catch(() => {})
  }, [sel])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  // La imagen se sube tal cual: si es más alta que 4:5, Facebook la enseña con su propio recorte, como siempre.
  // Las versiones para Facebook se generan ya en 1:1 (card «Publicación para Facebook» o skill imagenes,
  // `Formato: 1:1`), no se adaptan aquí.
  function elegirArchivo(f: File | null) {
    setArchivo(f)
    setVista((v) => {
      if (v) URL.revokeObjectURL(v)
      return f ? URL.createObjectURL(f) : ''
    })
  }
  useEffect(() => {
    return () => {
      if (vista) URL.revokeObjectURL(vista)
    }
  }, [vista])

  // Una imagen de «Mis imágenes»: se baja como archivo y entra por el mismo camino que una del disco (se sube a la
  // nube al programar). Si no se puede leer, se queda como error visible.
  async function elegirGaleria(i: ImagenHecha) {
    const url = urlPieza(i.ruta, { t: Math.round(i.t) })
    try {
      const blob = await (await fetch(url)).blob()
      elegirArchivo(new File([blob], i.archivo || 'imagen', { type: blob.type || 'image/png' }))
      setVerGaleria(false)
    } catch {
      setError('No pude leer esa imagen de la galería')
    }
  }

  function alternar(id: string) {
    setSel((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }
  // Qué texto se edita: solo cambia si la página elegida se quita o aún no hay ninguna. Elegir páginas para el post
  // no mueve el editor — eso lo hace el «Para:» de arriba.
  useEffect(() => {
    if (paginaTexto && sel.has(paginaTexto)) return
    setPaginaTexto(paginas.find((p) => sel.has(p.id))?.id ?? '')
  }, [sel, paginaTexto, paginas])

  async function programar() {
    setEnviando(true)
    setError('')
    try {
      // La imagen: la subida ahora, la del borrador si no se cambió, o ninguna.
      let foto = borrador?.foto
      if (archivo) {
        const res = await fetch('/api/redes/facebook/fotos', {
          method: 'POST',
          headers: { 'content-type': archivo.type || 'image/jpeg' },
          body: archivo
        })
        const d = (await res.json().catch(() => ({}))) as { ref?: string; error?: string }
        if (!res.ok || !d.ref) throw new Error(d.error ?? 'No pude subir la imagen')
        foto = d.ref
      }
      const r = await api<{ ok: true; posts: { ref: string; pagina: string; cuando: string }[] }>(
        '/api/redes/facebook/programar',
        {
          texto,
          link: link.trim() || undefined,
          foto,
          paginas: [...sel],
          porPagina: textos,
          hilo: borrador?.hilo,
          borrador: idPost
        }
      )
      // Notificación suave de que se programó
      const nombres = paginas.filter((p) => sel.has(p.id)).map((p) => p.nombre)
      const fechas = r.posts.map((p) => {
        const fecha = new Date(p.cuando)
        return `${fecha.getDate()} ${MESES_CORTOS[fecha.getMonth()]} ${fecha.getHours()}:${dos(fecha.getMinutes())}`
      })
      const cuerpo =
        nombres.length === 1
          ? `Programado para ${fechas[0]}`
          : `${nombres.length} posts programados:\n${fechas.join(', ')}`
      notificar({ titulo: 'Post programado', cuerpo, ids: [] })
      onHecho()
      onClose()
    } catch (e) {
      setError(mensaje(e))
      setEnviando(false)
      // Lo que sí quedó se ve ya en el diálogo y, detrás, en la lista.
      const posts = e instanceof ErrorApi ? (e.datos?.posts as { pagina: string; cuando: string }[] | undefined) : []
      if (posts?.length) {
        setHechas((h) => ({ ...h, ...Object.fromEntries(posts.map((p) => [p.pagina, p.cuando])) }))
        dispatchEvent(new Event('hermit-redes'))
      }
    }
  }

  // Basta una página elegida y algo que publicar: texto, enlace o imagen (una foto puede salir sin texto).
  const hayAlgo = archivo !== null || !!borrador?.foto || !!link.trim() || [...sel].some((id) => textos[id]?.trim())
  const listos = sel.size > 0 && hayAlgo
  // La vista previa muestra la página cuyo texto se está escribiendo (el post es el mismo formato en todas).
  const paginaVista = paginas.find((p) => p.id === paginaTexto) ?? paginas.find((p) => sel.has(p.id))
  // La imagen que se ve: la subida ahora, o la del borrador de la card.
  const imagenVista = vista || (borrador?.foto ? `/api/redes/facebook/fotos/${borrador.foto}` : '')
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal publicacion" onClick={(e) => e.stopPropagation()}>
        <h2>{borrador ? 'Programar publicación' : 'Nueva publicación'}</h2>
        <div className="modal-body">
          <div className="publicacion-cuerpo">
            <div className="publicacion-form">
              {!borrador && (
                <p className="muted small">
                  Escribe el post, elige las páginas y cada una lo suelta en su siguiente hueco libre del ritmo. Sale a
                  su hora aunque Hermit esté apagado.
                </p>
              )}
              <div className="publicacion-campo">
                <span className="publicacion-rotulo">
                  Texto
                  {(archivo || link.trim() || borrador?.foto) && ![...sel].some((id) => textos[id]?.trim())
                    ? ' (opcional: ya va la imagen o el enlace)'
                    : sel.size > 1
                      ? ` de ${paginas.find((p) => p.id === paginaTexto)?.nombre ?? ''}`
                      : ''}
                </span>
                {sel.size > 1 && (
                  <div className="programar-destinos">
                    <span className="muted small">Para:</span>
                    {paginas
                      .filter((p) => sel.has(p.id))
                      .map((p) => (
                        <button
                          key={p.id}
                          className={`chip destino${paginaTexto === p.id ? ' on' : ''}`}
                          title="El texto que se escribe y se ve en la previa es el de esta página"
                          onClick={() => setPaginaTexto(p.id)}
                        >
                          {p.nombre}
                        </button>
                      ))}
                  </div>
                )}
                <textarea
                  rows={6}
                  value={texto}
                  placeholder="¿Qué quieres contar?"
                  onChange={(e) => setTextos((t) => ({ ...t, [paginaTexto]: e.target.value }))}
                />
                {!borrador && (
                  <span className="muted small">
                    Consejo: un texto corto y concreto rinde más que uno largo — la primera línea es la que frena el
                    scroll en el feed.
                  </span>
                )}
              </div>
              <div className="publicacion-campo">
                <span className="publicacion-rotulo">Enlace (opcional)</span>
                <input type="url" value={link} placeholder="https://…" onChange={(e) => setLink(e.target.value)} />
              </div>
              <div className="publicacion-campo">
                <span className="publicacion-rotulo">Imagen (opcional)</span>
                <div className="publicacion-imagen">
                  {imagenVista && <img src={imagenVista} alt="" />}
                  <label className="publicacion-elegir">
                    {archivo ? 'Cambiar imagen' : 'Elegir imagen'}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {!!imagenes.length && (
                    <button
                      className="publicacion-elegir"
                      title="Elegir una imagen de «Mis imágenes»"
                      onClick={() => setVerGaleria((v) => !v)}
                    >
                      Mis imágenes
                    </button>
                  )}
                  {archivo && (
                    <button className="ghost" onClick={() => elegirArchivo(null)}>
                      Quitar
                    </button>
                  )}
                </div>
                {verGaleria && !!imagenes.length && (
                  <div className="publicacion-galeria">
                    {imagenes.map((i) => (
                      <button
                        key={i.ruta}
                        className="publicacion-galeria-item"
                        title={i.titulo}
                        onClick={() => elegirGaleria(i)}
                      >
                        <img src={urlPieza(i.ruta, { t: Math.round(i.t) })} alt="" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="publicacion-campo">
                <span className="publicacion-rotulo">Páginas</span>
                <div className="publicacion-paginas">
                  {paginas.map((p) => (
                    <button
                      key={p.id}
                      className={`pagina-elegir${sel.has(p.id) ? ' on' : ''}`}
                      title={sel.has(p.id) ? 'Quitar esta página' : 'Añadir esta página'}
                      onClick={() => alternar(p.id)}
                    >
                      <span className="pagina-check">
                        <Icono de="palomita" />
                      </span>
                      <img src={`/api/redes/facebook/foto/${p.id}`} alt="" loading="lazy" />
                      <span className="pagina-nombre">{p.nombre}</span>
                    </button>
                  ))}
                </div>
                {sel.size > 0 && (
                  <div className="publicacion-huecos">
                    {[...sel].map((id) => {
                      const p = paginas.find((x) => x.id === id)!
                      return hechas[id] ? (
                        <span key={id} className="muted small">
                          {p.nombre} → ya programada, {cuandoLocal(hechas[id])}
                        </span>
                      ) : huecos[id] ? (
                        <span key={id} className="muted small">
                          {p.nombre} → {cuandoLocal(huecos[id])}
                        </span>
                      ) : null
                    })}
                  </div>
                )}
                {sel.size > 1 && (
                  <span className="muted small">
                    Cada página puede llevar su propio texto; la que no tenga usa el de «
                    {paginas.find((p) => p.id === paginaTexto)?.nombre ?? ''}».
                  </span>
                )}
                {!sel.size && <span className="muted small">Elige al menos una página.</span>}
              </div>
            </div>
            <div className="publicacion-previa">
              <span className="publicacion-rotulo">Vista previa</span>
              {paginaVista ? (
                <FacebookPreview
                  pagina={{ nombre: paginaVista.nombre, foto: `/api/redes/facebook/foto/${paginaVista.id}` }}
                  contenido={texto}
                  imagen={imagenVista || undefined}
                  enlace={link.trim() || borrador?.link || undefined}
                  cuando={huecos[paginaVista.id] ? cuandoLocal(huecos[paginaVista.id]) : 'Ahora'}
                />
              ) : (
                <p className="muted small">Elige una página para ver cómo quedará el post.</p>
              )}
              {sel.size > 1 && <p className="muted small">El mismo post sale en las {sel.size} páginas elegidas.</p>}
            </div>
          </div>
          {error && <p className="bad small">{error}</p>}
        </div>
        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={enviando || !listos} onClick={programar}>
            {enviando ? 'Programando…' : `Programar en ${faltan || ''} ${faltan === 1 ? 'página' : 'páginas'}`}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * La bandeja de comentarios de Facebook: cada post publicado con sus likes, compartidos y comentarios. Cada
 * comentario se puede responder (se publica en Facebook al momento), ocultar o borrar; lo que escribe la propia
 * página se marca como nuestro. «Sondear ahora» pide a la nube leer el feed otra vez sin esperar sus 30 minutos.
 */
function ComentariosFb({
  inicial,
  pagina,
  analisis,
  paginas,
  onClose,
  onCambio,
  onAnalisis
}: {
  inicial: FbPostComentarios[]
  pagina?: string
  analisis: AnalisisFb
  paginas: Map<string, string>
  onClose(): void
  onCambio(cs: FbPostComentarios[]): void
  onAnalisis(a: AnalisisFb): void
}) {
  const [items, setItems] = useState(inicial)
  const [sondeando, setSondeando] = useState(false)
  const [analizando, setAnalizando] = useState(false)
  const [fallo, setFallo] = useState('')
  // '' = todas las páginas; un id = solo esa. Filtra lo que se ve y, al sondear, a quién se le pregunta a Meta.
  // Si se entró desde «Comentar N» de una tarjeta, arranca filtrada a la página de ese post.
  const [filtro, setFiltro] = useState(pagina ?? '')

  const leer = () => {
    api<FbPostComentarios[]>('/api/redes/facebook/comentarios')
      .then((cs) => {
        setItems(cs)
        onCambio(cs)
      })
      .catch((e) => setFallo(mensaje(e)))
    // Tras cada acción (responder, ocultar, borrar) el análisis también se refresca: la marca «respondido» y las
    // propuestas nuevas vienen del servidor, no del estado local.
    api<AnalisisFb>('/api/redes/facebook/comentarios/analisis')
      .then(onAnalisis)
      .catch(() => {})
  }

  async function sondear() {
    setSondeando(true)
    setFallo('')
    try {
      const r = await api<{ errores?: string[] }>('/api/redes/facebook/comentarios/sondear', {
        pagina: filtro || undefined
      })
      if (r.errores?.length) setFallo(`La revisión falló en: ${r.errores.join(' · ')}`)
      await leer()
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setSondeando(false)
    }
  }

  // La IA clasifica los comentarios que aún no tienen análisis y propone respuestas; cada una se aprueba a mano.
  async function analizar() {
    setAnalizando(true)
    setFallo('')
    try {
      onAnalisis(await api<AnalisisFb>('/api/redes/facebook/comentarios/analizar', {}))
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setAnalizando(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  const enlacePost = (post: string) => {
    const [pagina, historia] = post.split('_')
    return historia ? `https://www.facebook.com/${pagina}/posts/${historia}` : `https://www.facebook.com/${post}`
  }

  const nombreFiltro = filtro ? paginas.get(filtro) : ''
  const visibles = filtro ? items.filter((p) => p.pagina === filtro) : items
  // Como la bandeja de Facebook: agrupadas por página (cabecera con su foto y nombre) y dentro, del post más
  // nuevo al más viejo. Los grupos se ordenan por el post más reciente de cada página.
  const grupos = [
    ...visibles.reduce(
      (m, p) => m.set(p.pagina, [...(m.get(p.pagina) ?? []), p]),
      new Map<string, FbPostComentarios[]>()
    )
  ]
    .map(([pid, ps]) => ({ pid, ps: [...ps].sort((a, b) => b.cuando - a.cuando) }))
    .sort((a, b) => b.ps[0].cuando - a.ps[0].cuando)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal comentarios" onClick={(e) => e.stopPropagation()}>
        <div className="comentarios-cabeza">
          <div>
            <h2>Comentarios de Facebook</h2>
            <p className="muted small">La nube revisa tus páginas cada media hora; aquí respondes, ocultas o borras.</p>
          </div>
          <div className="comentarios-acciones-cabeza">
            <button
              className="publicacion-accion"
              disabled={analizando}
              onClick={analizar}
              title="La IA clasifica los comentarios nuevos y propone respuestas"
            >
              {analizando ? <span className="spinner" /> : <Icono de="mira" />}{' '}
              {analizando ? 'Analizando comentarios…' : 'Analizar comentarios'}
            </button>
            <button
              className="publicacion-accion"
              disabled={sondeando}
              onClick={sondear}
              title={
                filtro
                  ? `Revisar ahora los comentarios y contadores de ${nombreFiltro ?? 'esa página'}, sin esperar a la revisión de cada media hora`
                  : 'Revisar ahora los comentarios y contadores de todas tus páginas, sin esperar a la revisión de cada media hora'
              }
            >
              {sondeando ? <span className="spinner" /> : <Icono de="recargar" />}{' '}
              {sondeando ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button className="publicacion-quitar" title="Cerrar" onClick={onClose}>
              <Icono de="cerrar" />
            </button>
          </div>
        </div>
        {fallo && <p className="bad small">{fallo}</p>}
        {paginas.size > 1 && (
          <div className="comentarios-filtro">
            <Picker
              flotante
              abajo
              buscar
              menuWidth={280}
              nombre="Página de Facebook"
              titulo="Ver y actualizar solo una página"
              label={`Página: ${nombreFiltro || 'Todas'}`}
              value={filtro}
              groups={[
                {
                  label: 'Páginas',
                  options: [
                    { value: '', label: 'Todas' },
                    ...[...paginas].map(([id, nombre]) => ({ value: id, label: nombre }))
                  ]
                }
              ]}
              onChange={setFiltro}
            />
          </div>
        )}
        <div className="comentarios-lista">
          {!visibles.length ? (
            <p className="muted small">
              {items.length
                ? 'Esta página no tiene publicaciones revisadas todavía.'
                : 'Aún no hay publicaciones revisadas. Publica algo o pulsa «Actualizar» para leer tus páginas.'}
            </p>
          ) : (
            grupos.map((g) => (
              <section key={g.pid} className="comentarios-grupo">
                <header className="comentarios-grupo-cabeza">
                  <img
                    src={`/api/redes/facebook/foto/${g.pid}`}
                    alt=""
                    onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')}
                  />
                  <strong>{paginas.get(g.pid) ?? 'Tu página'}</strong>
                  <span className="muted small">
                    {g.ps.length} {g.ps.length === 1 ? 'publicación' : 'publicaciones'}
                  </span>
                </header>
                {g.ps.map((p) => (
                  <PostComentarios
                    key={`${p.pagina}/${p.post}`}
                    post={p}
                    nombrePagina={paginas.get(p.pagina)}
                    enlace={enlacePost(p.post)}
                    analisis={analisis}
                    onAccion={leer}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Las acciones sociales de un post publicado, como las pinta Facebook en el pie de la previa: «Me gusta», «Comentar»
 * y «Compartir» con sus números reales. Van dentro de la fila de la previa (`acciones` de `FacebookPreview`); al
 * abrir «Comentar» los comentarios se despliegan debajo, dentro de la misma tarjeta.
 */
/** Mientras la nube no sabe los números del post, la fila muestra su forma en gris: like a la izquierda,
    comentar al centro y compartir a la derecha — la misma silueta que la barra real. */
function FbEsqueleto() {
  return (
    <div className="fb-social-fila">
      <span className="fb-social-izq">
        <span className="fb-hueso fb-hueso-accion" />
      </span>
      <span className="fb-hueso fb-hueso-accion" />
      <span className="fb-social-der">
        <span className="fb-hueso fb-hueso-accion fb-hueso-corto" />
      </span>
    </div>
  )
}

/** La barra social de una tarjeta: solo números y acceso. Leer y responder comentarios vive en la bandeja
    («Comentarios de Facebook»), un solo lugar — la tarjeta abre esa bandeja filtrada a la página del post. */
function FbSocial({ comentarios, onComentar }: { comentarios: FbPostComentarios; onComentar(): void }) {
  const cuantos = comentarios.comentarios.length
  return (
    <div className="fb-social-fila">
      <span className="fb-social-izq">
        <Icono de="pulgar" />
        {comentarios.likes} Me gusta
      </span>
      <button className="fb-social-accion" onClick={onComentar} title="Ver y responder los comentarios en la bandeja">
        <Icono de="hilo" /> Comentar{cuantos ? ` ${cuantos}` : ''}
      </button>
      <span className="fb-social-der" title="Veces compartido">
        <Icono de="compartir" /> {comentarios.shares}
      </span>
    </div>
  )
}

/** Un post con sus contadores y su lista de comentarios (las respuestas a un comentario van debajo de él). */
function PostComentarios({
  post,
  nombrePagina,
  enlace,
  analisis,
  onAccion
}: {
  post: FbPostComentarios
  nombrePagina?: string
  enlace: string
  analisis?: AnalisisFb
  onAccion(): void
}) {
  const [respondiendo, setRespondiendo] = useState<string | null>(null)
  const [borrando, setBorrando] = useState<FbComentario | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [fallo, setFallo] = useState('')
  // Los comentarios recién borrados: la fila queda marcada «Borrado» unos segundos antes de que la recarga la quite.
  const [borrados, setBorrados] = useState<ReadonlySet<string>>(new Set())
  const temporizadores = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => temporizadores.current.forEach(clearTimeout), [])
  const principales = post.comentarios.filter((c) => !c.padre).sort((a, b) => a.creado - b.creado)
  const respuestasDe = (id: string) =>
    post.comentarios.filter((c) => c.padre === id).sort((a, b) => a.creado - b.creado)
  const delPublico = post.comentarios.filter((c) => !c.mio && !borrados.has(c.id)).length

  async function actuar(
    comentario: FbComentario,
    ruta: 'responder' | 'ocultar' | 'borrar',
    extra?: { mensaje?: string; oculto?: boolean }
  ) {
    setFallo('')
    setOcupado(comentario.id)
    try {
      await api(`/api/redes/facebook/comentarios/${ruta}`, { comentario: comentario.id, ...extra })
      setRespondiendo(null)
      if (ruta === 'borrar') {
        // Ya se borró en Facebook: se marca la fila (y sus respuestas) como borrada, se avisa y en 5 s se recarga
        // la lista para que desaparezca del todo — nada queda colgado ni se esfuma de golpe.
        const conjunto = new Set(borrados)
        const marcar = (id: string) => {
          conjunto.add(id)
          for (const r of post.comentarios.filter((x) => x.padre === id)) marcar(r.id)
        }
        marcar(comentario.id)
        setBorrados(conjunto)
        notificar({ titulo: 'Comentario borrado', cuerpo: 'Se eliminó en Facebook.', ids: [] })
        temporizadores.current.push(
          setTimeout(() => {
            setBorrados(new Set())
            onAccion()
          }, 5000)
        )
        return
      }
      // Una respuesta tarda un momento en indexarse en Facebook: el sondeo va con una pausa para no pedir los
      // comentarios antes de que Meta la cuente, y la lista se relee otra vez más tarde por si tarda más.
      // Mientras, el aviso confirma que ya se envió — nada queda en el aire.
      if (ruta === 'responder') {
        notificar({
          titulo: 'Respuesta enviada',
          cuerpo: 'Ya está en Facebook; aparecerá en la lista en unos segundos.',
          ids: []
        })
        temporizadores.current.push(
          setTimeout(() => {
            // `fresco`: la respuesta puede no haber movido aún el contador del post; sin esto el sondeo
            // incremental reutilizaría los comentarios viejos y la respuesta no aparecería.
            api('/api/redes/facebook/comentarios/sondear', { pagina: post.pagina, fresco: true })
              .catch(() => {})
              .finally(onAccion)
          }, 2500),
          setTimeout(onAccion, 9000)
        )
        return
      }
      onAccion()
    } catch (e) {
      setFallo(mensaje(e))
    } finally {
      setOcupado('')
    }
  }

  return (
    <div className="comentario-post">
      {borrando && (
        <Confirm
          title="¿Borrar este comentario?"
          action="Borrar"
          danger
          onClose={() => setBorrando(null)}
          onConfirm={() => actuar(borrando, 'borrar').then(() => setBorrando(null))}
        >
          Se borra en Facebook para siempre; no se puede deshacer.
        </Confirm>
      )}
      <div className="comentario-post-cabeza">
        <a
          href={enlace}
          target="_blank"
          rel="noreferrer"
          className="comentario-post-texto"
          title={post.texto || 'Publicación sin texto'}
        >
          {post.texto || 'Publicación sin texto'}
        </a>
        <div className="comentario-post-meta">
          <span className="muted small">
            {nombrePagina ?? 'Tu página'} · {fecha(post.cuando)}
          </span>
          <span className="comentario-contadores muted small">
            <Icono de="pulgar" /> {post.likes} · <Icono de="hilo" /> {delPublico} · <Icono de="compartir" />{' '}
            {post.shares}
          </span>
        </div>
      </div>
      <div className="comentario-lista">
        {principales.map((c) => (
          <ComentarioFila
            key={c.id}
            c={c}
            respuestas={respuestasDe(c.id)}
            respondiendo={respondiendo === c.id}
            ocupado={ocupado === c.id}
            borrados={borrados}
            onRespuestas={() => setRespondiendo(respondiendo === c.id ? null : c.id)}
            onActuar={(ruta, extra) => void actuar(c, ruta, extra)}
            onBorrar={() => setBorrando(c)}
            analisis={analisis?.[c.id]}
          />
        ))}
        {!principales.length && <p className="muted small">Sin comentarios todavía.</p>}
      </div>
      {fallo && <p className="bad small">{fallo}</p>}
    </div>
  )
}

/** Un comentario con sus acciones; las respuestas (nuestras o de otros) se muestran debajo, indentadas. */
function ComentarioFila({
  c,
  respuestas,
  respondiendo,
  ocupado,
  borrados,
  onRespuestas,
  onActuar,
  onBorrar,
  analisis
}: {
  c: FbComentario
  respuestas: FbComentario[]
  respondiendo: boolean
  ocupado: boolean
  borrados: ReadonlySet<string>
  onRespuestas(): void
  onActuar(ruta: 'responder' | 'ocultar' | 'borrar', extra?: { mensaje?: string; oculto?: boolean }): void
  onBorrar(): void
  analisis?: FbAnalisis
}) {
  const borrado = borrados.has(c.id)
  const datos = (
    <>
      <div className="comentario-info">
        <strong>{c.de}</strong>
        <span className="muted small">
          {fecha(c.creado)}
          {c.mio ? ' · Tu página' : ''}
          {c.oculto ? ' · Oculto' : ''}
        </span>
        {!c.mio && analisis?.clasificacion && (
          <span
            // «PELGROSO»: así quedaron guardados los análisis de antes.
            className={`comentario-ia ${analisis.categoria === 'OPORTUNIDAD' ? ' oportunidad' : /^PELI?GROSO$/.test(analisis.categoria ?? '') ? ' peligroso' : ''}`}
            title={analisis.razon ?? 'Análisis de la IA'}
          >
            {analisis.clasificacion}
            {typeof analisis.confianza === 'number' ? ` · ${analisis.confianza}%` : ''}
          </span>
        )}
      </div>
      <p className="comentario-texto">{c.mensaje}</p>
    </>
  )
  // La propuesta de la IA: si sugiere responder y aún no se contestó, se ofrece el texto para aprobarlo o editarlo.
  const propuesta =
    !c.mio && analisis?.accion === 'responder' && analisis.respuesta && !analisis.respondido ? analisis : null
  return (
    <div className={`comentario${c.oculto ? ' oculto' : ''}${borrado ? ' borrado' : ''}`}>
      {datos}
      {borrado && <span className="comentario-borrado-tag">Borrado</span>}
      {!c.mio && !borrado && (
        <div className="comentario-acciones">
          <button className="publicacion-accion" disabled={ocupado} onClick={onRespuestas}>
            <Icono de="responder" /> {respondiendo ? 'Cerrar' : propuesta ? 'Revisar respuesta' : 'Responder'}
          </button>
          <button
            className="publicacion-accion"
            disabled={ocupado}
            onClick={() => onActuar('ocultar', { oculto: !c.oculto })}
          >
            {c.oculto ? 'Mostrar' : 'Ocultar'}
          </button>
          <button className="publicacion-quitar" title="Borrar el comentario" disabled={ocupado} onClick={onBorrar}>
            <Icono de="basura" />
          </button>
        </div>
      )}
      {propuesta && !borrado && (
        <div className="comentario-propuesta">
          <p className="comentario-propuesta-texto">{propuesta.respuesta}</p>
          {propuesta.razon && <p className="muted small">Por qué: {propuesta.razon}</p>}
          <div className="comentario-propuesta-acciones">
            <button
              className="publicacion-accion"
              disabled={ocupado}
              title="Abrir la respuesta propuesta para corregirla antes de enviarla"
              onClick={onRespuestas}
            >
              <Icono de="lapiz" /> Editar y enviar
            </button>
          </div>
        </div>
      )}
      {respondiendo && !c.mio && !borrado && (
        <Responder
          de={c.de}
          inicial={propuesta?.respuesta ?? ''}
          ocupado={ocupado}
          onEnviar={(mensaje) => onActuar('responder', { mensaje })}
          onCerrar={onRespuestas}
        />
      )}
      {analisis &&
        !c.mio &&
        !borrado &&
        !propuesta &&
        analisis.accion &&
        analisis.accion !== 'ninguna' &&
        analisis.accion !== 'responder' && (
          <p className="muted small comentario-sugerencia">
            La IA sugiere {analisis.accion}
            {analisis.razon ? `: ${analisis.razon}` : ''}
          </p>
        )}
      {respuestas.length > 0 && (
        <div className="comentario-respuestas">
          {respuestas.map((r) => (
            <div
              key={r.id}
              className={`comentario respuesta${r.oculto ? ' oculto' : ''}${borrados.has(r.id) ? ' borrado' : ''}`}
            >
              <div className="comentario-info">
                <strong>{r.de}</strong>
                <span className="muted small">
                  {fecha(r.creado)}
                  {r.mio ? ' · Tu página' : ''}
                  {r.oculto ? ' · Oculto' : ''}
                  {borrados.has(r.id) ? ' · Borrado' : ''}
                </span>
              </div>
              <p className="comentario-texto">{r.mensaje}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** La cajita para escribir la respuesta pública a un comentario; se publica en Facebook al enviarla. */
function Responder({
  de,
  inicial,
  ocupado,
  onEnviar,
  onCerrar
}: {
  de: string
  inicial?: string
  ocupado: boolean
  onEnviar(mensaje: string): void
  onCerrar(): void
}) {
  const [texto, setTexto] = useState(inicial ?? '')
  const enviar = () => {
    if (!texto.trim() || ocupado) return
    onEnviar(texto.trim())
  }
  return (
    <div className="comentario-responder">
      <textarea
        rows={2}
        value={texto}
        placeholder={`Responder a ${de}…`}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && enviar()}
        autoFocus
      />
      <div className="comentario-responder-acciones">
        <button className="ghost" onClick={onCerrar}>
          Cancelar
        </button>
        <button className="primary" disabled={ocupado || !texto.trim()} onClick={enviar}>
          {ocupado ? 'Publicando…' : 'Responder en Facebook'}
        </button>
      </div>
      <span className="muted small">Se publica como respuesta de tu página.</span>
    </div>
  )
}
