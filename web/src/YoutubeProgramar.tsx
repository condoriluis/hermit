import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { Model, VideoHecho } from '../../shared/types'
import { proveedorDe } from '../../shared/providers'
import { mmss } from '../../shared/formato'
import type { BorradorYoutube, CatalogoYoutube, MiniaturaYoutube, VideoParaYoutube } from '../../shared/youtube'
import { resumenRitmo } from '../../shared/ritmo'
import { fechaLocalYoutube, fechasYoutube, type RitmoYoutube } from '../../shared/youtube-fechas'
import { api } from './api'
import './Youtube.css'
import { Dialogo } from './Dialogo'
import { YoutubeRecomendaciones } from './YoutubeRecomendaciones'
import { YoutubeEliminar } from './YoutubeEliminar'
import { idioma } from '../../shared/idioma'
import { subir } from './archivos'
import { rico, useIdioma, useTextos } from './idioma'
import { emitir } from './senales'
import { recordar } from './recordado'
import { textos } from './textos'

/** La revisión por lote de YouTube: guarda borradores, exige revisar título y miniatura y confirma las fechas juntas. */
const enCurso = (v: VideoParaYoutube) => !!v.subida && ['cola', 'subiendo', 'preparando'].includes(v.subida.estado)
const bloqueado = (v: VideoParaYoutube) => enCurso(v) || v.subida?.estado === 'programado'
const consulta = (cardId?: string) => `/api/youtube/catalogo${cardId ? `?cardId=${encodeURIComponent(cardId)}` : ''}`
/** Lo que manda el servidor es JSON: si dos lecturas dicen lo mismo, se queda el objeto de antes y su fila no se dibuja. */
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const fecha = (iso?: string) =>
  iso ? new Date(iso).toLocaleString(idioma(), { dateStyle: 'medium', timeStyle: 'short' }) : ''
const ELECCION_YOUTUBE = 'youtube-agente'

export function YoutubeLote({ videos, cardId }: { videos: VideoHecho[]; cardId?: string }) {
  const t = useTextos('youtube')
  const lengua = useIdioma()
  const [datos, setDatos] = useState<CatalogoYoutube | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [error, setError] = useState('')
  const [quedaron, setQuedaron] = useState<{ quedan: number; motivo?: string } | null>(null)
  const clave = videos.map((v) => `${v.ruta}|${v.t}`).join()
  const leer = () =>
    api<CatalogoYoutube>(consulta(cardId)).then(
      (r) => {
        setDatos(r)
        setError('')
      },
      (e) => setError(e.message)
    )
  useEffect(() => {
    let vivo = true
    api<CatalogoYoutube>(consulta(cardId)).then(
      (r) => {
        if (vivo) setDatos(r)
      },
      (e) => {
        if (vivo) setError(e.message)
      }
    )
    return () => {
      vivo = false
    }
    // El catálogo trae errores y fases ya dichos: al cambiar de idioma se pide otra vez.
  }, [clave, cardId, lengua])
  const trabajando = datos?.videos.some(enCurso)
  useEffect(() => {
    if (!trabajando) return
    const t = setInterval(leer, 5000)
    return () => clearInterval(t)
  }, [trabajando, cardId])
  if (!videos.length) return null
  // Sin videos horizontales (`videos` del catálogo) no hay nada que revisar ni programar: la barra no sale.
  if (datos && !datos.videos.length) return null
  const pendientes = datos?.videos.filter((v) => !bloqueado(v)) ?? []
  const programados = datos?.videos.filter((v) => v.subida?.estado === 'programado') ?? []
  return (
    <>
      <section className="youtube-lote-barra">
        <div>
          <strong>YouTube</strong>
          <span className="muted small">
            {datos ? t.lote(pendientes.length, programados.length, !!trabajando) : error || t.buscandoLargos}
          </span>
        </div>
        <div className="youtube-lote-acciones">
          <YoutubeEliminar
            videos={datos?.videos ?? []}
            onEliminar={async (r) => {
              await leer()
              setQuedaron(r.quedan ? r : null)
            }}
          />
          <button className="primary" onClick={() => setAbierto(true)}>
            {t.revisarYProgramar(pendientes.length)}
          </button>
        </div>
      </section>
      {quedaron && (
        <p className="bad small" role="status">
          {t.noEliminados(quedaron.quedan, quedaron.motivo)}
        </p>
      )}
      {abierto && (
        <RevisionYoutube
          cardId={cardId}
          cerrar={() => {
            setAbierto(false)
            void leer()
          }}
          onCambio={leer}
        />
      )}
    </>
  )
}

export function RevisionYoutube({
  cardId,
  ruta,
  cerrar,
  onCambio
}: {
  cardId?: string
  ruta?: string
  cerrar(): void
  onCambio?(): void
}) {
  const t = useTextos('youtube')
  const lengua = useIdioma()
  const [modelos, setModelos] = useState<Model[]>([])
  const [errorModelos, setErrorModelos] = useState('')
  const [sinModelos, setSinModelos] = useState(false)
  const [agente, setAgente] = useState<{ model: string; effort?: string }>(() => {
    try {
      const r = JSON.parse(localStorage.getItem(ELECCION_YOUTUBE) ?? 'null')
      return r && typeof r.model === 'string' ? r : { model: '' }
    } catch {
      return { model: '' }
    }
  })
  useEffect(() => {
    let vivo = true
    api<{ models: Model[] }>('/api/state').then(
      (r) => {
        if (!vivo) return
        setModelos(r.models)
        setSinModelos(!r.models.length)
        setAgente((a) => {
          const m = r.models.find((m) => m.id === a.model)
          return m
            ? { model: m.id, effort: m.efforts.includes(a.effort ?? '') ? a.effort : m.defaultEffort }
            : { model: '' }
        })
      },
      (e) => {
        if (vivo) setErrorModelos(e.message)
      }
    )
    return () => {
      vivo = false
    }
  }, [])
  function elegirAgente(model: string, effort?: string) {
    const elegido = { model, effort }
    setAgente(elegido)
    recordar(ELECCION_YOUTUBE, JSON.stringify(elegido))
  }
  const modelo = modelos.find((m) => m.id === agente.model)
  const [catalogo, setCatalogo] = useState<CatalogoYoutube | null>(null)
  const [borradores, setBorradores] = useState<Record<string, BorradorYoutube>>({})
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [ritmo, setRitmo] = useState<RitmoYoutube>('tuyo')
  const [inicio, setInicio] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(18, 0, 0, 0)
    return fechaLocalYoutube(d.toISOString())
  })
  const [sucio, setSucio] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [importando, setImportando] = useState('')
  const [error, setError] = useState('')
  /** Cuántos se acaban de poner en cola. */
  const [encolados, setEncolados] = useState<number | null>(null)
  const [previa, setPrevia] = useState<{ src: string; video?: boolean } | null>(null)
  const guardando = useRef(false)
  const rutaNormal = (s: string) => s.replaceAll('\\', '/').toLowerCase()
  async function leer(inicial = false) {
    const r = await api<CatalogoYoutube>(consulta(cardId))
    if (ruta) r.videos = r.videos.filter((v) => rutaNormal(v.ruta) === rutaNormal(ruta))
    setCatalogo((antes) => ({
      ...r,
      videos: r.videos.map((v) => {
        const previo = antes?.videos.find((a) => a.huella === v.huella)
        const nuevo = {
          ...v,
          miniaturas: [...new Map([...(previo?.miniaturas ?? []), ...v.miniaturas].map((m) => [m.ruta, m])).values()]
        }
        return previo && igual(previo, nuevo) ? previo : nuevo
      })
    }))
    if (inicial) {
      const ocupadas = [
        ...r.videos.flatMap((v) =>
          v.borrador.cuando || v.subida?.datos?.cuando ? [v.borrador.cuando ?? v.subida!.datos!.cuando!] : []
        ),
        ...r.ocupadas.map((o) => o.cuando)
      ]
      const fechas = fechasYoutube(inicio, ritmo, r.videos.length, ocupadas, r.ritmo)
      let n = 0
      setBorradores(
        Object.fromEntries(r.videos.map((v) => [v.huella, { ...v.borrador, cuando: v.borrador.cuando ?? fechas[n++] }]))
      )
      setElegidos(new Set(r.videos.filter((v) => !bloqueado(v) && v.formato === 'horizontal').map((v) => v.huella)))
    } else
      setBorradores((bs) =>
        Object.fromEntries(
          r.videos.map((v) => {
            const b = bs[v.huella]
            return [v.huella, b && (!bloqueado(v) || igual(b, v.borrador)) ? b : v.borrador]
          })
        )
      )
    return r
  }
  useEffect(() => {
    let vivo = true
    leer(true).catch((e) => {
      if (vivo) setError(e.message)
    })
    return () => {
      vivo = false
    }
  }, [cardId, ruta])
  const ultimo = useRef({ leer, onCambio })
  useEffect(() => {
    ultimo.current = { leer, onCambio }
  })
  // Los errores y las fases llegan ya dichos: al cambiar de idioma se leen otra vez, sin tocar lo que escribiste.
  const leido = useRef(lengua)
  useEffect(() => {
    if (leido.current === lengua) return
    leido.current = lengua
    ultimo.current.leer().catch((e) => setError(e.message))
  }, [lengua])
  const trabajando = catalogo?.videos.some(enCurso)
  useEffect(() => {
    if (!trabajando) return
    const t = setInterval(() => leer().catch((e) => setError(e.message)), 2000)
    return () => clearInterval(t)
  }, [trabajando, cardId, ruta])
  // Lo que recibe cada fila no cambia entre dibujos, para que `memo` valga. Por eso nada de esto lee el estado que veía al
  // crearse: parte siempre del último, y lo que depende de las props pasa por `ultimo`.
  const cambiar = useCallback((v: VideoParaYoutube, cambios: Partial<BorradorYoutube>, editorial = true) => {
    setBorradores((bs) => ({
      ...bs,
      [v.huella]: { ...bs[v.huella], ...cambios, ...(editorial ? { revisado: false } : {}) }
    }))
    setSucio(true)
    setEncolados(null)
  }, [])
  const seleccionar = useCallback((v: VideoParaYoutube, si: boolean) => {
    setElegidos((s) => {
      const nuevo = new Set(s)
      if (si) nuevo.add(v.huella)
      else nuevo.delete(v.huella)
      return nuevo
    })
  }, [])
  const releer = useCallback(async () => {
    await ultimo.current.leer()
    ultimo.current.onCambio?.()
  }, [])
  const pendientes = catalogo?.videos.filter((v) => !bloqueado(v) && v.formato === 'horizontal') ?? []
  const seleccionados = pendientes.filter((v) => elegidos.has(v.huella))
  const problema = (v: VideoParaYoutube) => {
    const b = borradores[v.huella]
    if (!b?.titulo.trim() || [...b.titulo].length > 100 || /[<>]/.test(b.titulo)) return t.faltaTitulo
    if (new TextEncoder().encode(b.descripcion).length > 5000 || /[<>]/.test(b.descripcion)) return t.faltaDescripcion
    if (!v.miniaturas.some((m) => m.ruta === b.miniatura && m.huella === b.huellaMiniatura)) return t.faltaMiniatura
    if (!b.revisado) return t.faltaRevisar
    if (!b.cuando || Date.parse(b.cuando) < Date.now() + 120_000) return t.faltaFecha
    return ''
  }
  const listos = seleccionados.filter((v) => !problema(v))
  const visibles =
    catalogo?.videos.filter((v) => {
      const b = borradores[v.huella]
      const coincide = `${b?.titulo ?? v.titulo} ${v.titulo} ${v.estilo}`.toLowerCase().includes(busqueda.toLowerCase())
      return (
        coincide &&
        (filtro === 'todos' ||
          (filtro === 'pendientes' && !bloqueado(v)) ||
          (filtro === 'revisados' && b?.revisado && !bloqueado(v)) ||
          (filtro === 'programados' && v.subida?.estado === 'programado') ||
          (filtro === 'errores' && v.subida?.estado === 'error'))
      )
    }) ?? []
  async function guardar() {
    const bs = pendientes.map((v) => borradores[v.huella]).filter(Boolean)
    if (bs.length) await api('/api/youtube/borradores', { borradores: bs })
    setSucio(false)
  }
  async function cerrarGuardando(irOpciones = false) {
    if (guardando.current || importando) return
    guardando.current = true
    setOcupado(true)
    try {
      if (sucio) await guardar()
      cerrar()
      if (irOpciones) location.hash = '/opciones'
    } catch (e) {
      setError(mensaje(e))
    } finally {
      guardando.current = false
      setOcupado(false)
    }
  }
  async function programar() {
    if (guardando.current || seleccionados.length !== listos.length || !listos.length) return
    guardando.current = true
    setOcupado(true)
    setError('')
    try {
      await guardar()
      const r = await api<{ encolados: number }>('/api/youtube/programar', {
        borradores: listos.map((v) => borradores[v.huella])
      })
      emitir('youtube')
      setEncolados(r.encolados)
      setElegidos(new Set())
      await leer()
      onCambio?.()
    } catch (e) {
      setError(mensaje(e))
    } finally {
      guardando.current = false
      setOcupado(false)
    }
  }
  function distribuir() {
    // También las fechas del canal de videos que ya no están en el disco.
    const ocupadas = [
      ...(catalogo?.videos.flatMap((v) =>
        !elegidos.has(v.huella) && (v.subida?.datos?.cuando || borradores[v.huella]?.cuando)
          ? [v.subida?.datos?.cuando ?? borradores[v.huella].cuando!]
          : []
      ) ?? []),
      ...(catalogo?.ocupadas.filter((o) => !elegidos.has(o.huella)).map((o) => o.cuando) ?? [])
    ]
    const fechas = fechasYoutube(inicio, ritmo, seleccionados.length, ocupadas, catalogo?.ritmo)
    setBorradores((bs) => {
      const nuevos = { ...bs }
      seleccionados.forEach((v, n) => {
        nuevos[v.huella] = { ...bs[v.huella], cuando: fechas[n] }
      })
      return nuevos
    })
    setSucio(true)
  }
  const importar = useCallback(
    async (v: VideoParaYoutube, file?: File) => {
      if (!file) return
      setImportando(v.huella)
      setError('')
      try {
        if (file.size > 50 * 1024 * 1024 || !/\.(png|jpe?g)$/i.test(file.name))
          throw new Error(textos('youtube').miniaturaInvalida)
        const subida = await subir(file, file.name)
        if (!subida.ok || subida.path === undefined)
          throw new Error(subida.error ?? textos('youtube').miniaturaSinImportar)
        const m = await api<MiniaturaYoutube>('/api/youtube/elegir-miniatura', {
          cardId: v.cardId,
          ruta: v.ruta,
          imagen: subida.path
        })
        setCatalogo(
          (c) =>
            c && {
              ...c,
              videos: c.videos.map((a) =>
                a.huella === v.huella ? { ...a, miniaturas: [...a.miniaturas.filter((i) => i.ruta !== m.ruta), m] } : a
              )
            }
        )
        cambiar(v, { miniatura: m.ruta, huellaMiniatura: m.huella })
      } catch (e) {
        setError(mensaje(e))
      } finally {
        setImportando('')
      }
    },
    [cambiar]
  )
  const quitar = useCallback(
    async (v: VideoParaYoutube) => {
      try {
        await api('/api/youtube/quitar', { cardId: v.cardId, ruta: v.ruta })
        await releer()
      } catch (e) {
        setError(mensaje(e))
      }
    },
    [releer]
  )
  const eliminado = useCallback(
    async (r: { quedan: number; motivo?: string }) => {
      await releer()
      if (r.quedan) setError(textos('youtube').noEliminado(r.motivo))
    },
    [releer]
  )
  return (
    <Dialogo
      titulo={t.revision}
      clase="youtube-revision"
      ocupado={ocupado}
      onCerrar={() => (previa ? setPrevia(null) : void cerrarGuardando())}
    >
      <header className="youtube-revision-head">
        <div>
          <h2>{t.revision}</h2>
          <p className="muted">{t.revisionAyuda(catalogo?.conexion.cuenta?.nombre)}</p>
        </div>
        <button
          className="ghost"
          aria-label={t.cerrarRevision}
          disabled={ocupado}
          onClick={() => void cerrarGuardando()}
        >
          ✕
        </button>
      </header>
      <div className="youtube-revision-controles">
        <div className="youtube-herramientas">
          <label>
            {t.agenteYModelo}
            <select
              aria-label={t.agenteYModeloDe}
              value={agente.model}
              disabled={!modelos.length}
              onChange={(e) =>
                elegirAgente(e.target.value, modelos.find((m) => m.id === e.target.value)?.defaultEffort)
              }
            >
              <option value="">{t.elegirAgente}</option>
              {(['claude', 'codex'] as const).map((p) => (
                <optgroup label={p === 'claude' ? 'Claude' : 'Codex'} key={p}>
                  {modelos
                    .filter((m) => proveedorDe(m.id) === p)
                    .map((m) => (
                      <option value={m.id} key={m.id}>
                        {p === 'claude' ? 'Claude' : 'Codex'} ·{' '}
                        {m.label.replace(/^(?:Codex|Claude)(?:\s*·\s*|\s+)/, '')}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          {!!modelo?.efforts.length && (
            <label>
              {t.esfuerzo}
              <select
                aria-label={t.esfuerzoDe}
                value={agente.effort ?? ''}
                onChange={(e) => elegirAgente(agente.model, e.target.value)}
              >
                {modelo.efforts.map((e) => (
                  <option key={e} value={e}>
                    {(t.esfuerzos as Record<string, string>)[e] ?? e}
                  </option>
                ))}
              </select>
            </label>
          )}
          <span className="muted small">{t.eleccionAyuda}</span>
          {(errorModelos || sinModelos) && <p className="bad small">{errorModelos || t.modelosCargando}</p>}
        </div>
        {!catalogo?.conexion.programar && catalogo && (
          <p className="youtube-nota">
            {rico(t.sinPermiso, {
              opciones: (dentro) => (
                <a
                  href="#/opciones"
                  onClick={(e) => {
                    e.preventDefault()
                    void cerrarGuardando(true)
                  }}
                >
                  {dentro}
                </a>
              )
            })}
          </p>
        )}
        <div className="youtube-herramientas">
          <label>
            {t.buscar}
            <input
              aria-label={t.buscarVideos}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder={t.buscarEjemplo}
            />
          </label>
          <label>
            {t.ver}
            <select aria-label={t.filtrar} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todos">{t.filtros.todos}</option>
              <option value="pendientes">{t.filtros.pendientes}</option>
              <option value="revisados">{t.filtros.revisados}</option>
              <option value="programados">{t.filtros.programados}</option>
              <option value="errores">{t.filtros.errores}</option>
            </select>
          </label>
          <button
            className="boton"
            disabled={ocupado}
            onClick={() => setElegidos(new Set(pendientes.map((v) => v.huella)))}
          >
            {t.seleccionarPendientes(pendientes.length)}
          </button>
          <button className="ghost" onClick={() => setElegidos(new Set())}>
            {t.quitarSeleccion}
          </button>
        </div>
        <div className="youtube-herramientas">
          {ritmo === 'semana' && (
            <label>
              {t.primeraPublicacion}
              <input
                aria-label={t.primeraPublicacion}
                type="datetime-local"
                value={inicio}
                onChange={(e) => setInicio(e.target.value)}
              />
            </label>
          )}
          <label>
            {t.ritmo}
            <select aria-label={t.ritmoDe} value={ritmo} onChange={(e) => setRitmo(e.target.value as RitmoYoutube)}>
              <option value="tuyo">{t.tuRitmo(catalogo ? resumenRitmo(catalogo.ritmo) : '')}</option>
              <option value="semana">{t.lunMieVie}</option>
              <option value="manual">{t.fechasAMano}</option>
            </select>
          </label>
          <button
            className="boton"
            disabled={ritmo === 'manual' || !seleccionados.length || ocupado || (ritmo === 'semana' && !inicio)}
            onClick={distribuir}
          >
            {t.asignarFechas}
          </button>
          <span className="muted small">{t.horaLocal(Intl.DateTimeFormat().resolvedOptions().timeZone)}</span>
        </div>
      </div>
      <div className="youtube-revision-lista">
        {!catalogo && <p className="muted">{error || t.leyendoVideos}</p>}
        {catalogo && !visibles.length && (
          <p className="muted">{catalogo.videos.length ? t.nadaConFiltro : t.sinLargos}</p>
        )}
        {visibles.map((v) => (
          <FilaYoutube
            key={v.huella}
            video={v}
            borrador={borradores[v.huella] ?? v.borrador}
            elegido={elegidos.has(v.huella)}
            falta={elegidos.has(v.huella) && !bloqueado(v) && !ocupado ? problema(v) : ''}
            ocupado={ocupado}
            importando={importando === v.huella}
            hayImportacion={!!importando}
            agente={modelo ? agente : undefined}
            cambiar={cambiar}
            seleccionar={seleccionar}
            importar={importar}
            quitar={quitar}
            eliminado={eliminado}
            ver={setPrevia}
          />
        ))}
      </div>
      <footer className="youtube-revision-pie">
        <div>
          <strong>{t.listos(listos.length, seleccionados.length)}</strong>
          <span className="muted small">{t.pie(sucio)}</span>
          {error && (
            <p className="bad small" role="alert">
              {error}
            </p>
          )}
          {encolados !== null && (
            <p className="youtube-terminado small" role="status">
              {t.encolados(encolados)}
            </p>
          )}
        </div>
        <button className="ghost" disabled={ocupado || !!importando} onClick={() => void cerrarGuardando()}>
          {t.guardarYCerrar}
        </button>
        <button
          className="primary"
          disabled={
            ocupado ||
            !!importando ||
            !catalogo?.conexion.programar ||
            !listos.length ||
            listos.length !== seleccionados.length
          }
          onClick={() => void programar()}
        >
          {ocupado ? textos('base').guardando : t.programar(listos.length)}
        </button>
      </footer>
      {previa && (
        <div className="youtube-previa" onClick={() => setPrevia(null)}>
          <button className="primary" onClick={() => setPrevia(null)}>
            {t.cerrarVista}
          </button>
          {previa.video ? (
            <video src={previa.src} controls autoPlay onClick={(e) => e.stopPropagation()} />
          ) : (
            <img src={previa.src} alt={t.miniaturaCompleta} />
          )}
        </div>
      )}
    </Dialogo>
  )
}

/** Un video de la revisión. Con `memo`, al escribir en uno o al releer el catálogo solo se dibujan los que cambiaron. */
const FilaYoutube = memo(function FilaYoutube({
  video: v,
  borrador: b,
  elegido,
  falta,
  ocupado,
  importando,
  hayImportacion,
  agente,
  cambiar,
  seleccionar,
  importar,
  quitar,
  eliminado,
  ver
}: {
  video: VideoParaYoutube
  borrador: BorradorYoutube
  elegido: boolean
  /** Lo que le falta para programarse; vacío si está listo, si no está elegido o si no se puede tocar. */
  falta: string
  ocupado: boolean
  /** Se está importando la miniatura de este video; `hayImportacion`, la de cualquiera. */
  importando: boolean
  hayImportacion: boolean
  agente?: { model: string; effort?: string }
  cambiar(v: VideoParaYoutube, cambios: Partial<BorradorYoutube>, editorial?: boolean): void
  seleccionar(v: VideoParaYoutube, si: boolean): void
  importar(v: VideoParaYoutube, file?: File): Promise<void>
  quitar(v: VideoParaYoutube): Promise<void>
  eliminado(r: { quedan: number }): Promise<void>
  ver(previa: { src: string; video?: boolean }): void
}) {
  const t = useTextos('youtube')
  const m = v.miniaturas.find((m) => m.ruta === b.miniatura && m.huella === b.huellaMiniatura)
  const cerrado = bloqueado(v) || ocupado
  const s = v.subida
  return (
    <article className={`youtube-publicacion${elegido && !bloqueado(v) ? ' seleccionada' : ''}`}>
      <label className="youtube-seleccion">
        <input
          type="checkbox"
          aria-label={t.seleccionar(b.titulo)}
          checked={elegido && !bloqueado(v)}
          disabled={cerrado || v.formato !== 'horizontal'}
          onChange={(e) => seleccionar(v, e.target.checked)}
        />
      </label>
      <div className="youtube-portada">
        {m ? (
          <button className="youtube-portada-imagen" onClick={() => ver({ src: m.src })} title={t.verMiniatura}>
            <img src={m.src} alt={t.miniaturaDe(b.titulo)} loading="lazy" />
          </button>
        ) : (
          <div className="youtube-sin-miniatura">{t.sinMiniatura}</div>
        )}
        <strong className="youtube-titulo-previa">{b.titulo || t.tituloPendiente}</strong>
        <span className="muted small">
          {v.estilo} · {mmss(v.duracion)}
        </span>
        <div className="youtube-portada-acciones">
          <label className={`youtube-importar${cerrado ? ' desactivado' : ''}`}>
            {importando ? t.importando : t.importarMiniatura}
            <input
              type="file"
              accept="image/png,image/jpeg"
              hidden
              disabled={cerrado || hayImportacion}
              onChange={(e) => {
                void importar(v, e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <button className="ghost" onClick={() => ver({ src: v.src, video: true })}>
            {t.verVideo}
          </button>
        </div>
        {v.miniaturas.length > 0 && (
          <select
            aria-label={t.miniaturaPara(b.titulo)}
            value={m?.ruta ?? ''}
            disabled={cerrado}
            onChange={(e) => {
              const m = v.miniaturas.find((m) => m.ruta === e.target.value)
              cambiar(v, { miniatura: m?.ruta, huellaMiniatura: m?.huella })
            }}
          >
            <option value="">{t.elegirMiniatura}</option>
            {v.miniaturas.map((m) => (
              <option key={m.ruta} value={m.ruta}>
                {m.nombre}
              </option>
            ))}
          </select>
        )}
      </div>
      <fieldset className="youtube-publicacion-campos" disabled={cerrado}>
        <label>
          {t.titulo}
          <input
            aria-label={t.tituloDe(v.titulo)}
            value={b.titulo}
            maxLength={100}
            onChange={(e) => cambiar(v, { titulo: e.target.value })}
          />
          <span className="muted small">{[...b.titulo].length}/100</span>
        </label>
        {v.alternativas.length > 0 && (
          <details>
            <summary>{t.alternativas(v.alternativas.length)}</summary>
            <div className="youtube-alternativas">
              {v.alternativas.map((titulo) => (
                <button type="button" key={titulo} onClick={() => cambiar(v, { titulo })}>
                  {titulo}
                </button>
              ))}
            </div>
          </details>
        )}
        <label>
          {t.descripcion}
          <textarea
            aria-label={t.descripcionDe(v.titulo)}
            rows={3}
            value={b.descripcion}
            onChange={(e) => cambiar(v, { descripcion: e.target.value })}
          />
        </label>
        {v.propuesta && (
          <details>
            <summary>{t.propuestaOriginal}</summary>
            <pre className="youtube-propuesta">{v.propuesta}</pre>
          </details>
        )}
        <div className="youtube-audiencia">
          <label>
            <input type="checkbox" checked={b.infantil} onChange={(e) => cambiar(v, { infantil: e.target.checked })} />
            {t.infantil}
          </label>
          <label>
            <input
              type="checkbox"
              checked={b.sintetico}
              onChange={(e) => cambiar(v, { sintetico: e.target.checked })}
            />
            {t.sintetico}
          </label>
        </div>
      </fieldset>
      <div className="youtube-publicacion-fecha">
        <label>
          {t.publicacion}
          <input
            aria-label={t.fechaDe(v.titulo)}
            type="datetime-local"
            value={fechaLocalYoutube(b.cuando)}
            disabled={cerrado}
            onChange={(e) =>
              cambiar(v, { cuando: e.target.value ? new Date(e.target.value).toISOString() : undefined }, false)
            }
          />
        </label>
        <label className={`youtube-revisado${b.revisado ? ' listo' : ''}`}>
          <input
            type="checkbox"
            checked={!!b.revisado}
            disabled={cerrado || !m || !b.titulo.trim() || [...b.titulo].length > 100}
            onChange={(e) => cambiar(v, { revisado: e.target.checked }, false)}
          />
          {t.revisados}
        </label>
        <span
          className={`youtube-estado${s?.estado === 'error' ? ' bad' : s?.estado === 'programado' ? ' listo' : ''}`}
        >
          {s?.estado === 'programado'
            ? t.programado(fecha(s.datos?.cuando))
            : s?.estado === 'cola'
              ? t.enCola
              : s?.estado === 'subiendo'
                ? t.subiendo(Math.floor((s.enviados / s.total) * 100))
                : s?.estado === 'preparando'
                  ? t.preparando
                  : s?.estado === 'error'
                    ? t.fallo
                    : s?.id
                      ? t.subidoSinFecha
                      : b.revisado
                        ? t.revisado
                        : t.porRevisar}
        </span>
        {enCurso(v) && <progress aria-label={t.avanceDe(b.titulo)} value={s!.enviados} max={s!.total} />}
        {s?.error && <p className="bad small">{s.error}</p>}
        {v.formato === 'desconocido' && <p className="bad small">{t.formatoDesconocido}</p>}
        {falta && <p className="muted small">{falta}</p>}
        {s?.id && (
          <a
            className="small"
            href={`https://studio.youtube.com/video/${encodeURIComponent(s.id)}/edit`}
            target="_blank"
            rel="noreferrer"
          >
            {t.abrirStudio}
          </a>
        )}
        {s?.estado === 'cola' && !s.id && (
          <button className="ghost small" onClick={() => void quitar(v)}>
            {t.quitarDeCola}
          </button>
        )}
        <YoutubeEliminar videos={[v]} individual disabled={ocupado || hayImportacion} onEliminar={eliminado} />
      </div>
      <YoutubeRecomendaciones
        video={v}
        cerrado={cerrado}
        agente={agente}
        tituloActual={b.titulo}
        descripcionActual={b.descripcion}
        usarDescripcion={(descripcion) => cambiar(v, { descripcion })}
        usarTitulo={(titulo) => cambiar(v, { titulo })}
        verImagen={(src) => ver({ src })}
      />
    </article>
  )
})
