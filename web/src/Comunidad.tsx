import { type DragEvent, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { AdjuntoComunidad, CategoriaComunidad, FeedComunidad, PublicacionComunidad } from '../../shared/types'
import { api, ErrorApi } from './api'
import { Escribir, type Escrito } from './Escribir'
import { Liberar } from './Liberar'
import { Unirse } from './Licencia'
import { Abierta } from './ComunidadAbierta'
import { Avisos } from './ComunidadAvisos'
import { SECCIONES, Cara, Icono, leerVistas, seccionDe, VISTAS } from './ComunidadBase'
import { Perfil } from './ComunidadPerfil'
import { Tarjeta, Bienvenida, ElegirSeccion } from './ComunidadTarjetas'
import { Votar } from './ComunidadVotar'
import { rico, useTextos } from './idioma'
import { emitir, escuchar } from './senales'
import { olvidar, recordado, recordar } from './recordado'
import './Comunidad.css'
import { idioma } from '../../shared/idioma'

export { SECCIONES } from './ComunidadBase'

/**
 * «Comunidad»: lo que la gente hace con Hermit y cómo lo hace, como la comunidad de Skool y en la paleta de Hermit. Arriba
 * se escribe; luego, las secciones y el feed: lo fijado y después lo que tuvo actividad más reciente (un comentario la
 * sube). Cada publicación se abre en grande, con sus comentarios. A la derecha, la comunidad con sus números y tu perfil.
 * Vive en el Worker del cobro (`licencias/src/comunidad.ts`), por `server/comunidad.ts`, y se vuelve a pedir cada minuto
 * mientras se ve. Quién comentó algo que aún no abres lo recuerda esta computadora (`comunidad:vistas`).
 *
 * Mejoras es lo que la gente quiere que Hermit haga mejor: el creador dice cómo va cada una, y todos lo ven.
 * «Compartir» de un video de «Mis videos» abre el compositor en Lo que hice con ese video (`compartirVideo`).
 *
 * Los comentarios llevan imágenes, como el chat (se pegan, se sueltan o se eligen), se responden (un nivel) y se les da
 * me gusta. Lo de los demás se reporta, y lo reportado por 3 deja de
 * verse hasta que el creador lo revise. La campana junta tus avisos: te comentaron, te respondieron, te dieron me gusta,
 * cambió tu mejora o hay un anuncio; los que no has leído salen también junto a «Comunidad», en la barra lateral. Un
 * anuncio, además, llega como notificación (`avisarAnuncio`).
 */

/** Donde espera, en `sessionStorage`, lo que se trae de otra pantalla. */
const COMPARTIR = 'comunidad:compartir'
const ABRIR = 'comunidad:abrir'

/** Lleva a la comunidad con uno de «Mis videos» listo para publicarlo en Lo que hice. */
export function compartirVideo(v: { ruta: string; titulo: string; src: string }) {
  recordar(COMPARTIR, JSON.stringify(v), 'sessionStorage')
  location.hash = '/comunidad'
  emitir('comunidad-compartir')
}
/** Lleva a la comunidad con una publicación abierta. */
export function abrirPublicacion(id: string) {
  recordar(ABRIR, id, 'sessionStorage')
  location.hash = '/comunidad'
  emitir('comunidad-abrir')
}

export function Comunidad() {
  const t = useTextos('comunidad')
  const base = useTextos('base')
  const [seccion, setSeccion] = useState<CategoriaComunidad | ''>(() => {
    const guardada = recordado('comunidad:seccion')
    return SECCIONES.some((s) => s.id === guardada) ? (guardada as CategoriaComunidad) : ''
  })
  const [feed, setFeed] = useState<FeedComunidad | null>(null)
  const [lista, setLista] = useState<PublicacionComunidad[] | null>(null)
  const [mas, setMas] = useState(false)
  const [cargandoMas, setCargandoMas] = useState(false)
  const [error, setError] = useState('')
  // La app que se vende sin cuenta gratis todavía (401): la crea aquí.
  const [sinCuenta, setSinCuenta] = useState(false)
  const [abierta, setAbierta] = useState<string | null>(null)
  // El compositor abierto: en qué sección y, si llega de «Mis videos», con qué. `clave` lo vuelve a armar.
  const [escribiendo, setEscribiendo] = useState<{
    seccion: CategoriaComunidad
    titulo?: string
    video?: { subida: Promise<AdjuntoComunidad>; poster?: string }
    clave: number
  } | null>(null)
  // Tu perfil: al tocarlo o, sin nombre, antes de publicar, comentar o dar me gusta (`luego`).
  const [perfil, setPerfil] = useState<{ luego?: () => void } | null>(null)
  const [nueva, setNueva] = useState<string | null>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const [vistas, setVistas] = useState(leerVistas)
  const [, setReloj] = useState(0)
  const subirAlCompositor = useRef<((archivos: File[]) => void) | null>(null)
  // La respuesta de una sección vieja que llega tarde no pisa la nueva.
  const pedido = useRef(0)
  const ahora = useRef({ lista, mas })
  ahora.current = { lista, mas }

  const yo = feed?.yo

  async function cargar(s: CategoriaComunidad | '' = seccion) {
    const n = ++pedido.current
    try {
      const f = await api<FeedComunidad>(`/api/comunidad${s ? `?categoria=${s}` : ''}`)
      if (n !== pedido.current) return
      setFeed(f)
      setError('')
      setSinCuenta(false)
      // Al volver a pedir, lo de las páginas siguientes se queda, si aún va después de la primera.
      const l = ahora.current.lista
      const ids = new Set(f.publicaciones.map((p) => p.id))
      const ultima = f.publicaciones.filter((p) => !p.fijada).at(-1)?.actividad
      const resto = l && f.mas && ultima ? l.filter((p) => !ids.has(p.id) && !p.fijada && p.actividad < ultima) : []
      setLista([...f.publicaciones, ...resto])
      setMas(resto.length ? ahora.current.mas : f.mas)
    } catch (e) {
      if (n !== pedido.current) return
      setSinCuenta(e instanceof ErrorApi && e.status === 401)
      setError(mensaje(e))
    }
  }

  async function verMas() {
    const ultima = lista?.filter((p) => !p.fijada).at(-1)?.actividad
    if (!ultima || cargandoMas) return
    setCargandoMas(true)
    try {
      const f = await api<FeedComunidad>(
        `/api/comunidad?${new URLSearchParams({ ...(seccion ? { categoria: seccion } : {}), antes: ultima })}`
      )
      setLista((l) => [...(l ?? []), ...f.publicaciones.filter((p) => !l?.some((x) => x.id === p.id))])
      setMas(f.mas)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setCargandoMas(false)
    }
  }

  // Al abrir, al cambiar de sección y cada minuto mientras se ve; también cuando algo se publica desde un hilo.
  useEffect(() => {
    void cargar()
    recordar('comunidad:seccion', seccion)
  }, [seccion])
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && void cargar(), 60_000)
    const reloj = setInterval(() => setReloj((n) => n + 1), 60_000)
    const dejar = escuchar('comunidad', () => void cargar())
    return () => (clearInterval(t), clearInterval(reloj), dejar())
  }, [seccion])

  // Lo que llega de fuera: un video para compartir o una publicación para abrir.
  useEffect(() => {
    const compartido = () => {
      const v = recordado(COMPARTIR, 'sessionStorage')
      if (!v) return
      olvidar(COMPARTIR, 'sessionStorage')
      const { ruta, titulo, src } = JSON.parse(v) as { ruta: string; titulo: string; src: string }
      setEscribiendo({
        seccion: 'hice',
        titulo,
        video: { subida: api<AdjuntoComunidad>('/api/comunidad/video', { ruta }), poster: `${src}&cuadro` },
        clave: Date.now()
      })
    }
    const abrir = () => {
      const id = recordado(ABRIR, 'sessionStorage')
      if (!id) return
      olvidar(ABRIR, 'sessionStorage')
      setAbierta(id)
    }
    compartido()
    abrir()
    const dejarCompartir = escuchar('comunidad-compartir', compartido)
    const dejarAbrir = escuchar('comunidad-abrir', abrir)
    return () => (dejarCompartir(), dejarAbrir())
  }, [])

  /** Sin nombre no se publica ni se comenta: primero se pide. */
  function conNombre(accion: () => void) {
    if (yo && !yo.nombre) setPerfil({ luego: accion })
    else accion()
  }

  function abrirCompositor(
    s: CategoriaComunidad = seccion && seccion !== 'anuncios' ? seccion : 'general',
    titulo?: string
  ) {
    conNombre(() => setEscribiendo({ seccion: s, titulo, clave: Date.now() }))
  }

  async function publicar(e: Escrito, s: CategoriaComunidad) {
    const p = await api<PublicacionComunidad>('/api/comunidad/publicar', { categoria: s, ...e })
    setEscribiendo(null)
    setFeed((f) => f && { ...f, yo: { ...f.yo, publicaciones: f.yo.publicaciones + 1 } })
    // Entra después de lo fijado, si es de la sección que ves; si no, cambia a la suya.
    if (seccion && seccion !== s) return (setSeccion(s), setLista(null), setNueva(p.id))
    setLista((l) => {
      const fijadas = (l ?? []).filter((x) => x.fijada)
      return [...fijadas, p, ...(l ?? []).filter((x) => !x.fijada)]
    })
    setNueva(p.id)
  }

  const actualizar = (p: PublicacionComunidad) => setLista((l) => l?.map((x) => (x.id === p.id ? p : x)) ?? l)

  async function megusta(p: PublicacionComunidad): Promise<PublicacionComunidad> {
    const antes = p
    const optimista = { ...p, megusta: !p.megusta, likes: p.likes + (p.megusta ? -1 : 1) }
    actualizar(optimista)
    try {
      const r = await api<{ likes: number; megusta: boolean }>(`/api/comunidad/p/${p.id}/megusta`, {})
      const listo = { ...optimista, ...r }
      actualizar(listo)
      return listo
    } catch (e) {
      actualizar(antes)
      setError(mensaje(e))
      return antes
    }
  }

  function visto(id: string) {
    setVistas((v) => {
      const nuevas = Object.fromEntries(
        [...Object.entries({ ...v, [id]: new Date().toISOString() })]
          .sort((a, b) => b[1].localeCompare(a[1]))
          .slice(0, 400)
      )
      recordar(VISTAS, JSON.stringify(nuevas))
      return nuevas
    })
  }

  // Soltar una captura en cualquier parte la lleva al compositor (y lo abre).
  const sirve = (e: DragEvent) => e.dataTransfer.types.includes('Files') && !abierta && !perfil
  const soltar = {
    onDragOver: (e: DragEvent) => {
      if (!sirve(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      setArrastrando(true)
      if (!escribiendo && yo?.nombre) abrirCompositor()
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setArrastrando(false),
    onDrop: (e: DragEvent) => {
      setArrastrando(false)
      if (e.isDefaultPrevented() || !sirve(e)) return
      e.preventDefault()
      subirAlCompositor.current?.([...e.dataTransfer.files])
    }
  }

  const caras = [
    ...new Map(
      (lista ?? [])
        .flatMap((p) => [p.autor, ...p.comentaron])
        .filter((a) => a.nombre)
        .map((a) => [a.id, a])
    ).values()
  ].slice(0, 8)
  const escribe = escribiendo && seccionDe(escribiendo.seccion)

  return (
    <div className="com" {...soltar}>
      <div className="com-rejilla">
        <main className="com-centro">
          <header className="com-cabeza">
            <div>
              <h1>{t.titulo}</h1>
            </div>
            {feed && (
              <Avisos
                sinLeer={feed.avisos}
                onAbrir={setAbierta}
                onLeidos={() => setFeed((f) => f && { ...f, avisos: 0 })}
              />
            )}
          </header>

          {/* texto-fijo: solo el creador anuncia */}
          {yo?.creador && <Liberar onAnunciar={(v) => abrirCompositor('anuncios', `Hermit ${v} ya es para todos`)} />}

          {escribiendo && escribe ? (
            <div className="com-nueva">
              <div className="com-nueva-cabeza">
                <Cara autor={yo} />
                <span>
                  {rico(t.publicaEn, {
                    quien: () => <strong>{yo?.nombre || t.tu}</strong>,
                    seccion: () => <span className="com-nueva-seccion">{escribe.nombre}</span>
                  })}
                </span>
              </div>
              <Escribir
                key={escribiendo.clave}
                conTitulo
                conVideo
                ayuda={escribiendo.seccion === 'mejoras' || escribiendo.seccion === 'ayuda'}
                inicial={{ titulo: escribiendo.titulo }}
                videoCompartido={escribiendo.video}
                placeholder={escribe.escribe}
                accion={t.publicar}
                autoFocus
                subir={subirAlCompositor}
                soltando={arrastrando}
                extra={
                  <ElegirSeccion
                    valor={escribiendo.seccion}
                    creador={!!yo?.creador}
                    onCambio={(s) => setEscribiendo((x) => x && { ...x, seccion: s })}
                  />
                }
                onListo={(e) => publicar(e, escribiendo.seccion)}
                onCancelar={() => setEscribiendo(null)}
              />
            </div>
          ) : (
            <button className="com-escribe" disabled={!feed} onClick={() => abrirCompositor()}>
              <Cara autor={yo} />
              <span>{t.escribeAlgo}</span>
            </button>
          )}

          <nav className="com-secciones" aria-label={t.secciones}>
            <button
              className={seccion === '' ? 'on' : ''}
              onClick={() => seccion !== '' && (setLista(null), setSeccion(''))}
            >
              {t.todo}
            </button>
            {SECCIONES.map((s) => (
              <button
                key={s.id}
                className={seccion === s.id ? 'on' : ''}
                onClick={() => seccion !== s.id && (setLista(null), setSeccion(s.id))}
              >
                <Icono de={s.icono} />
                {s.nombre}
              </button>
            ))}
          </nav>

          {yo && (
            <Bienvenida
              yo={yo}
              onNombre={() => setPerfil({})}
              onPresentarse={() => abrirCompositor('general', t.saludo)}
              onComentar={() => (setLista(null), setSeccion('hice'))}
            />
          )}

          {sinCuenta && <Unirse onListo={() => void cargar()} />}
          {error && !sinCuenta && (
            <div className="com-error">
              {error}
              <button onClick={() => void cargar()}>{base.reintentar}</button>
            </div>
          )}
          {lista === null && !error && <div className="com-cargando">{base.cargando}</div>}
          {lista?.length === 0 && (
            <div className="com-vacio">
              <div className="com-vacio-logo">
                <img src="/icon.svg" alt="" />
              </div>
              <strong>{seccion ? t.nadaEn(seccionDe(seccion).nombre) : t.nadaAqui}</strong>
              <p>{seccion === 'anuncios' ? t.nadaAnuncios : t.seElPrimero}</p>
            </div>
          )}

          {!!lista?.length && (
            <div className="com-feed">
              {lista.map((p) => (
                <Tarjeta
                  key={p.id}
                  p={p}
                  yo={yo}
                  nueva={nueva === p.id}
                  visto={vistas[p.id]}
                  onAbrir={() => setAbierta(p.id)}
                  onMegusta={() => conNombre(() => void megusta(p))}
                />
              ))}
              {mas && (
                <button className="com-mas" disabled={cargandoMas} onClick={() => void verMas()}>
                  {cargandoMas ? base.cargando : t.verMas}
                </button>
              )}
            </div>
          )}
        </main>

        <aside className="com-lado">
          <div className="com-comunidad">
            <div className="com-comunidad-cabeza">
              <img src="/icon.svg" alt="" />
              <div className="com-comunidad-id">
                <h2>{t.nombreComunidad}</h2>
                <p>{t.lema}</p>
              </div>
            </div>
            <div className="com-comunidad-pie">
              <span className="com-stats">
                <span>
                  {rico(t.miembros(feed?.miembros ?? 0), {
                    n: () => <b>{feed ? feed.miembros.toLocaleString(idioma()) : '–'}</b>
                  })}
                </span>
                <span>
                  {rico(t.activos(feed?.activos ?? 0), {
                    n: () => <b>{feed ? feed.activos.toLocaleString(idioma()) : '–'}</b>
                  })}
                </span>
                <span>{rico(t.creadores, { n: () => <b>1</b> })}</span>
              </span>
              <span className="com-comunidad-acciones">
                {caras.length > 0 && (
                  <span className="com-caras">
                    {caras.map((a) => (
                      <Cara key={a.id} autor={a} tam="chica" />
                    ))}
                  </span>
                )}
                <button className="com-perfil" disabled={!yo} onClick={() => setPerfil({})}>
                  <Cara autor={yo} tam="chica" />
                  {yo?.nombre ? t.tuPerfil : t.ponteNombre}
                </button>
              </span>
            </div>
          </div>
          {feed && <Votar roadmap={feed.roadmap} onVoto={(roadmap) => setFeed((f) => f && { ...f, roadmap })} />}
        </aside>
      </div>

      {abierta && yo && (
        <Abierta
          id={abierta}
          previa={lista?.find((p) => p.id === abierta)}
          yo={yo}
          onCambio={actualizar}
          onMegusta={megusta}
          onComento={() => setFeed((f) => f && { ...f, yo: { ...f.yo, comentarios: f.yo.comentarios + 1 } })}
          onBorrada={() => (setLista((l) => l?.filter((x) => x.id !== abierta) ?? l), setAbierta(null))}
          conNombre={conNombre}
          onCerrar={() => (visto(abierta), setAbierta(null))}
        />
      )}
      {perfil && yo && (
        <Perfil
          yo={yo}
          onListo={(a) => {
            setFeed((f) => f && { ...f, yo: { ...f.yo, ...a } })
            // Tu nombre y tu foto también en lo que ya está a la vista.
            setLista(
              (l) =>
                l?.map((p) => ({
                  ...p,
                  autor: p.autor.id === a.id ? a : p.autor,
                  comentaron: p.comentaron.map((c) => (c.id === a.id ? a : c))
                })) ?? l
            )
            const luego = perfil.luego
            setPerfil(null)
            luego?.()
          }}
          onCerrar={() => setPerfil(null)}
        />
      )}
    </div>
  )
}
