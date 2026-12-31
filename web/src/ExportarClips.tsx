import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { enIdioma } from '../../server/textos/index.ts'
import type { Dicho } from '../../shared/errores.ts'
import { Dialogo } from './Dialogo'
import { textoDe } from './edicion'
import { Icono } from './Iconos'
import { rico, useTextos } from './idioma'
import { clamp, mmss } from '../../shared/formato'
import { api } from './api'
import { emitir, escuchar } from './senales'
import { textos } from './textos/index.ts'
import { toast } from './Toast'
import type { EstadoGuardado } from '../../shared/editor-clips'
import {
  avisoDeEscenas,
  numeroDeEscena,
  type EscenaDistinta,
  type EstadoRearme,
  type ExportPreset,
  type FormatoAudio,
  type FormatoVideo
} from '../../shared/recortes'
import { type Donde, params } from './archivos'
import { recordar } from './recordado'
import type { DatosRecortes } from './recortes-datos'
import { guardarTodo } from './PildoraGuardado'

/**
 * El export del Editor de clips: cómo va (lo que dice el servidor y su sondeo), y lo que lo enseña y lo maneja en el monitor:
 * el avance sobre el video, el del transporte, sus botones y el diálogo. `MonitorRecortes` va dentro de `ConExport` y pone
 * cada pieza en su sitio; cuando llega un sondeo se dibujan solo ellas, no el monitor con sus capas.
 */

/**
 * Su `clave` y sus `datos` dicen `etapa` en el idioma de ahora; los de `motivo`, en `motivoDicho`. Lo de antes, sin ellos,
 * sale como se guardó. `pidiendo`: se acaba de pedir y el servidor aún no dice en qué va.
 */
type Estado = EstadoRearme & Dicho & { motivoDicho?: Dicho; pidiendo?: boolean }
const motivoDe = (e: Estado) => (e.motivo === undefined ? undefined : enIdioma(e.motivo, e.motivoDicho))

/** El estado que llega, sin que el avance del mismo export vuelva atrás (un sondeo viejo que llega tarde, por ejemplo). */
function siguienteEstado(antes: Estado, ahora: Estado): Estado {
  if (antes.estado !== 'corriendo' || ahora.estado !== 'corriendo' || antes.inicio !== ahora.inicio) return ahora
  return { ...ahora, progreso: Math.max(antes.progreso ?? 0, ahora.progreso ?? 0) }
}

/**
 * Las escenas del video exportado que no dicen lo de su guion (Spec 15.F): una línea que las nombra, entre el monitor y
 * el transporte. Abierta, lo que pide el guion y lo que se oye van encima del monitor, sin quitarle sitio y sin pasar de
 * su alto (`altoMonitor`), para comparar con lo que se ve y poder reproducir. Un botón y no `<details>`: con el foco en
 * él, Espacio lo abre en vez de reproducir.
 */
function AvisoGuion({ escenas, altoMonitor }: { escenas: EscenaDistinta[]; altoMonitor: number }) {
  const t = useTextos('linea').exportar
  const [abierto, setAbierto] = useState(false)
  const linea = useRef<HTMLButtonElement>(null)
  // En la ventana y no en la línea: al hacer clic en el texto de la lista, el foco se va de aquí.
  useEffect(() => {
    if (!abierto) return
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setAbierto(false)
      linea.current?.focus()
    }
    window.addEventListener('keydown', alTeclear, true)
    return () => window.removeEventListener('keydown', alTeclear, true)
  }, [abierto])
  return (
    <div className="rec-guion small">
      <button
        ref={linea}
        type="button"
        className="rec-guion-linea"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <Icono de="alerta" />
        <span>{avisoDeEscenas(escenas)}</span>
        <span className="muted">{abierto ? t.ocultar : t.ver}</span>
      </button>
      {abierto && (
        <section
          className="rec-guion-lista"
          aria-label={t.guion}
          style={{ maxHeight: Math.min(altoMonitor, Math.max(altoMonitor * 0.6, 160)) }}
        >
          <p className="muted">{t.guionAyuda}</p>
          <ul>
            {escenas.map((e) => (
              <li key={e.clip}>
                <b>{t.escena(numeroDeEscena(e.clip))}</b>
                <span>{t.pide(e.guion)}</span>
                <span>{e.oido ? t.seOye(e.oido) : t.nadieHabla}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/** El formato del último export de solo el audio, recordado en este equipo. */
const CLAVE_FORMATO_AUDIO = 'hermit-export-audio'
function formatoAudioGuardado(): FormatoAudio {
  try {
    return localStorage.getItem(CLAVE_FORMATO_AUDIO) === 'm4a' ? 'm4a' : 'wav'
  } catch {
    return 'wav'
  }
}

type PropsExport = {
  donde: Donde
  datos: DatosRecortes
  formato?: FormatoVideo
  exportar?: ExportPreset
  onCambiarFormato?: (f: FormatoVideo) => void
  onCambiarExport?: (e: ExportPreset) => void
  estadoGuardado: EstadoGuardado
  errorGuardado?: string
  onGuardarAhora: () => Promise<boolean>
  /** Aviso cuando el rearme termina (listo, error o interrumpido): para notificar y saltar a «Exportado». Con
   *  `salidaAudio`, lo exportado fue solo el audio, en ese archivo. */
  onRearmeFin?: (estado: 'listo' | 'error' | 'interrumpido', salidaAudio?: string, motivo?: string) => void
}

/** El estado del export, su sondeo y sus órdenes: empezar y cancelar. */
function useExport(props: PropsExport) {
  const { datos } = props
  const t = useTextos('linea').exportar
  const [fallo, setFallo] = useState<unknown>()
  const [ocupado, setOcupado] = useState<'rearmar' | null>(null)
  const [cancelando, setCancelando] = useState(false)
  const [exportAbierto, setExportAbierto] = useState(false)
  // Lo que exporta el diálogo: el MP4 o solo el audio, en WAV o M4A; la mezcla entera o un audio (Spec 15.L).
  const [soloAudio, setSoloAudio] = useState(false)
  const [formatoAudio, setFormatoAudio] = useState<FormatoAudio>(formatoAudioGuardado)
  const [audioElegido, setAudioElegido] = useState<{ id: string; nombre: string } | null>(null)
  const elegirFormatoAudio = (f: FormatoAudio) => {
    setFormatoAudio(f)
    recordar(CLAVE_FORMATO_AUDIO, f)
  }
  const abrirExport = (audio: { id: string; nombre: string } | null = null) => {
    setAudioElegido(audio)
    if (audio) setSoloAudio(true)
    setExportAbierto(true)
  }
  const [estado, setEstado] = useState<Estado>(datos.estado)
  const [log, setLog] = useState('')
  const sondeo = useRef<ReturnType<typeof setInterval> | null>(null)
  const corriendo = estado.estado === 'corriendo'

  // Un rearme que ya venía corriendo (o que se lanzó antes de abrir el monitor o por acción del agente) se sigue en vivo.
  useEffect(() => {
    setEstado(datos.estado)
    if (datos.estado.estado === 'corriendo') sondear()
    return escuchar('recortes', (det) => {
      if (det.proyecto !== datos.proyecto || det.evento !== 'render' || !det.estado) return
      const llegado = det.estado as Estado
      setEstado((antes) => siguienteEstado(antes, llegado))
      if (det.estado.estado === 'corriendo') sondear()
      else if (det.estado.estado === 'listo') emitir('videos')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos.proyecto])
  useEffect(
    () => () => {
      if (sondeo.current) clearInterval(sondeo.current)
    },
    []
  )

  function sondear() {
    if (sondeo.current) return
    sondeo.current = setInterval(async () => {
      try {
        const e = await api<Estado & { log?: string }>(`/api/recortes/estado?${params(props.donde)}`)
        setEstado((antes) => siguienteEstado(antes, e))
        if (e.log) setLog(e.log)
        if (e.estado !== 'corriendo') {
          if (sondeo.current) clearInterval(sondeo.current)
          sondeo.current = null
          if (e.estado === 'listo') emitir('videos')
          props.onRearmeFin?.(e.estado, e.salidaAudio, motivoDe(e))
          // Al acabar, el Editor pasa a «Exportado», donde el aviso del transporte no se ve.
          if (e.estado === 'listo' && e.escenas?.length)
            toast.info(avisoDeEscenas(e.escenas), {
              descripcion: textos('linea').exportar.miraEscenas,
              duracion: 9000
            })
        }
      } catch {
        // Un fallo de red no corta el sondeo: el siguiente intento lo retoma.
      }
    }, 850)
  }

  async function rearmar() {
    if (corriendo || ocupado) return
    setExportAbierto(false)
    setOcupado('rearmar')
    setFallo(undefined)
    try {
      // Lo que se re-arma es lo guardado: si queda algún cambio pendiente, se vacía el autoguardado antes.
      if (!(await guardarTodo(props))) return
      const audio = soloAudio ? { soloAudio: formatoAudio, ...(audioElegido ? { audioId: audioElegido.id } : {}) } : {}
      await api('/api/recortes/rearmar', { ...props.donde, formato: props.formato, exportar: props.exportar, ...audio })
      // Si el servidor ya avisó de cómo va, eso manda: no se vuelve a empezar.
      setEstado((antes) =>
        antes.estado === 'corriendo' ? antes : { estado: 'corriendo', progreso: 2, pidiendo: true }
      )
      sondear()
    } catch (e) {
      setFallo(e)
    } finally {
      setOcupado(null)
    }
  }

  /** Para el export en curso: el servidor para todos sus programas y el MP4 de antes queda como estaba. */
  async function cancelarExport() {
    if (!corriendo || cancelando) return
    setCancelando(true)
    setFallo(undefined)
    try {
      await api('/api/recortes/cancelar', { ...props.donde })
      sondear()
    } catch (e) {
      setFallo(e)
    } finally {
      setCancelando(false)
    }
  }

  const pctProg = clamp(estado.progreso ?? 0, 0, 100)
  // Lo que falta, solo si `unir.py` ya lo midió: sin datos no se inventa.
  const restaTxt = corriendo && estado.restan !== undefined ? t.quedan(mmss(estado.restan)) : ''
  // Del último export que salió bien (Spec 15.F): mientras corre otro, no se sabe si sigue siendo cierto.
  const distintas = corriendo ? [] : (estado.escenas ?? [])
  const motivo = motivoDe(estado)
  const error = fallo === undefined ? '' : textoDe(fallo)
  const estadoTxt =
    estado.estado === 'corriendo'
      ? estado.pidiendo
        ? t.analizando
        : enIdioma(estado.etapa ?? '', estado) || t.rearmando
      : estado.estado === 'error'
        ? (motivo ?? (estado.codigo !== undefined ? t.falloCodigo(estado.codigo) : t.fallo))
        : estado.estado === 'interrumpido'
          ? estado.cancelado
            ? estado.salidaAudio
              ? t.canceladoAudio
              : t.canceladoVideo
            : t.aMedias
          : estado.salidaAudio
            ? t.audioListo(estado.salidaAudio.split(/[\\/]/).pop() ?? '')
            : ''
  return {
    props,
    estado,
    corriendo,
    ocupado,
    cancelando,
    error,
    motivo,
    log,
    pctProg,
    restaTxt,
    estadoTxt,
    distintas,
    exportAbierto,
    setExportAbierto,
    abrirExport,
    soloAudio,
    setSoloAudio,
    formatoAudio,
    elegirFormatoAudio,
    audioElegido,
    rearmar,
    cancelarExport
  }
}

const Export = createContext<ReturnType<typeof useExport> | null>(null)
function useElExport() {
  const e = useContext(Export)
  // texto-fijo: solo lo ve quien programa
  if (!e) throw new Error('Las piezas del export van dentro de `ConExport`.')
  return e
}

/** Lleva el export y se lo da a sus piezas, estén donde estén en `children`. `abrir`: abre el diálogo, con solo ese audio. */
export function ConExport({
  abrir,
  children,
  ...props
}: PropsExport & {
  abrir: React.MutableRefObject<((audio?: { id: string; nombre: string }) => void) | null>
  children: ReactNode
}) {
  const e = useExport(props)
  abrir.current = e.abrirExport
  return <Export.Provider value={e}>{children}</Export.Provider>
}

/** Lo que no se ve mientras se exporta. */
export function SinExportar({ children }: { children: ReactNode }) {
  return useElExport().corriendo ? null : children
}

/** El avance sobre el video, que mientras tanto no acepta clics. */
export function VeloExport() {
  const { corriendo, pctProg } = useElExport()
  const refRender = useRef<HTMLDivElement>(null)
  const [tamRender, setTamRender] = useState({ w: 0, h: 0 })
  // Tamaño del marco para el SVG del barrido de exportación (borde horario).
  useEffect(() => {
    const el = refRender.current
    if (!el || !corriendo) return
    const medir = () => {
      const r = el.getBoundingClientRect()
      setTamRender((t) =>
        Math.abs(t.w - r.width) > 1 || Math.abs(t.h - r.height) > 1 ? { w: r.width, h: r.height } : t
      )
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [corriendo])
  if (!corriendo) return null
  return (
    <div className="monitor-render" ref={refRender} aria-hidden="true">
      {/* Velo: el preview se apaga mientras renderiza y no acepta clics. */}
      <div className="monitor-render-vello" />
      {tamRender.w > 8 &&
        tamRender.h > 8 &&
        (() => {
          // Borde horario: el % recorre el perímetro del marco en sentido horario desde la
          // esquina superior izquierda, con cabeza brillante; el resto queda en un borde tenue. Va pegado
          // al filo del monitor (m = 3): más adentro se veía un hueco entre el marco y el recorrido.
          const m = 3
          const w = tamRender.w - m * 2
          const h = tamRender.h - m * 2
          const per = 2 * (w + h)
          const cabeza = (pctProg / 100) * per
          return (
            <svg className="monitor-render-svg" width={tamRender.w} height={tamRender.h}>
              <rect className="monitor-render-borde-fondo" x={m} y={m} width={w} height={h} rx="5" />
              <rect
                className="monitor-render-borde-lleno"
                x={m}
                y={m}
                width={w}
                height={h}
                rx="5"
                strokeDasharray={`${Math.max(cabeza, 0.01)} ${per}`}
              />
              <rect
                className="monitor-render-cabeza"
                x={m}
                y={m}
                width={w}
                height={h}
                rx="5"
                strokeDasharray={`1.6 ${per - 1.6}`}
                strokeDashoffset={-cabeza}
              />
            </svg>
          )
        })()}
      <span className="monitor-render-pct mono">{pctProg}%</span>
    </div>
  )
}

/** Las escenas del último export que no dicen lo de su guion, si las hay. */
export function GuionExport({ altoMonitor }: { altoMonitor: number }) {
  const { distintas, estado } = useElExport()
  return distintas.length > 0 && <AvisoGuion key={estado.fin} escenas={distintas} altoMonitor={altoMonitor} />
}

/** Cómo va o cómo acabó, en el transporte. */
export function EstadoExport() {
  const t = useTextos('linea').exportar
  const { estado, corriendo, error, motivo, log, estadoTxt, restaTxt, pctProg } = useElExport()
  return (
    <>
      {(estadoTxt || error || log) && (
        <span
          className={`small ${estado.estado === 'error' || error ? 'bad' : 'muted'} rec-estado`}
          title={error || motivo || estado.salidaAudio || estadoTxt || log}
        >
          {corriendo && (
            <span className="rec-rearmar-prog" aria-hidden="true">
              <span style={{ width: `${pctProg}%` }} />
            </span>
          )}
          {!corriendo && (estado.estado === 'error' || estado.estado === 'interrumpido' || error) && (
            <Icono de="alerta" />
          )}
          <span className="rec-estado-txt">{error || (corriendo ? t.avance(pctProg, estadoTxt) : estadoTxt)}</span>
        </span>
      )}
      {restaTxt && (
        <span className="small muted mono rec-resta" title={t.quedanAyuda}>
          {restaTxt}
        </span>
      )}
    </>
  )
}

/** Los ajustes, «Exportar» y «Cancelar», al final del transporte. `vacia`: no hay nada en la línea. */
export function BotonesExport({ vacia }: { vacia: boolean }) {
  const t = useTextos('linea').exportar
  const base = useTextos('base')
  const { props, corriendo, ocupado, cancelando, exportAbierto, setExportAbierto, abrirExport, cancelarExport, ...e } =
    useElExport()
  const { estadoTxt, restaTxt, pctProg } = e
  return (
    <>
      <div className="rec-export-wrap">
        <button
          type="button"
          className={`ghost small${exportAbierto ? ' activa' : ''}`}
          title={t.ajustes}
          onClick={() => setExportAbierto((v) => !v)}
        >
          {/* texto-fijo: medidas y códecs, iguales en todos los idiomas */}
          {props.exportar?.resolucion === '4k' ? '4K' : (props.exportar?.resolucion ?? '1080p')} ·{' '}
          {/* texto-fijo: lo mismo */}
          {props.exportar?.fps ?? 30}fps{props.exportar?.codec === 'hevc' ? ' · HEVC' : ''}
        </button>
      </div>
      <button
        className="primary small rec-accion"
        disabled={!!ocupado || corriendo || vacia}
        title={corriendo ? [estadoTxt, restaTxt].filter(Boolean).join(' · ') : vacia ? t.vacia : t.botonAyuda}
        onClick={() => abrirExport()}
      >
        {ocupado === 'rearmar' && <span className="btn-spinner" aria-hidden="true" />}
        {corriendo ? (
          <span>{rico(t.exportando(pctProg), { que: (x) => <span className="rec-accion-txt">{x}</span> })}</span>
        ) : (
          t.boton
        )}
      </button>
      {/* «Cancelar», el último: al irse no corre otro botón bajo el puntero (y su tooltip no tapa el reloj). */}
      {corriendo && (
        <button
          type="button"
          className="ghost small rec-cancelar"
          aria-label={t.cancelar}
          disabled={cancelando}
          title={t.cancelarAyuda}
          onClick={() => void cancelarExport()}
        >
          {cancelando && <span className="btn-spinner" aria-hidden="true" />}
          <Icono de="cerrar" />
          <span className="rec-cancelar-txt">{base.cancelar}</span>
        </button>
      )}
    </>
  )
}

/** El diálogo «Exportar»: qué, con qué formato y con qué calidad. */
export function DialogoExport() {
  const t = useTextos('linea').exportar
  const base = useTextos('base')
  const { props, corriendo, ocupado, exportAbierto, setExportAbierto, audioElegido, rearmar, ...e } = useElExport()
  const { soloAudio, setSoloAudio, formatoAudio, elegirFormatoAudio } = e
  if (!exportAbierto) return null
  const titulo = audioElegido ? t.tituloAudio : t.titulo
  return (
    <Dialogo titulo={titulo} clase="rec-export-modal" ocupado={corriendo} onCerrar={() => setExportAbierto(false)}>
      <h2>{titulo}</h2>
      <div className="rec-export-campos">
        {audioElegido ? (
          <p className="small muted">{t.unAudio(audioElegido.nombre)}</p>
        ) : (
          <div className="rec-campo">
            <span className="muted">{t.que}</span>
            <div className="rec-pills">
              <button
                type="button"
                className={`rec-pill${soloAudio ? '' : ' activa'}`}
                onClick={() => setSoloAudio(false)}
                title={t.videoAyuda}
              >
                {t.video}
              </button>
              <button
                type="button"
                className={`rec-pill${soloAudio ? ' activa' : ''}`}
                onClick={() => setSoloAudio(true)}
                title={t.soloAudioAyuda}
              >
                {t.soloAudio}
              </button>
            </div>
          </div>
        )}
        {soloAudio ? (
          <>
            <div className="rec-campo">
              <span className="muted">{t.formatoAudio}</span>
              <div className="rec-pills">
                {(
                  [
                    ['wav', t.wav, t.wavAyuda],
                    ['m4a', t.m4a, t.m4aAyuda]
                  ] as const
                ).map(([f, l, ayuda]) => (
                  <button
                    key={f}
                    type="button"
                    className={`rec-pill${formatoAudio === f ? ' activa' : ''}`}
                    onClick={() => elegirFormatoAudio(f)}
                    title={ayuda}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {!audioElegido && <p className="small muted">{t.mezcla}</p>}
          </>
        ) : (
          <>
            <div className="rec-campo">
              <span className="muted">{t.forma}</span>
              <div className="rec-pills rec-pills-formato">
                {[
                  { v: 'vertical' as const, nombre: t.vertical, uso: 'TikTok · Reels · Shorts', w: 9, h: 16 },
                  { v: 'horizontal' as const, nombre: t.horizontal, uso: 'YouTube', w: 16, h: 9 },
                  { v: 'cuadrado' as const, nombre: t.cuadrado, uso: t.cuadradoUso, w: 1, h: 1 }
                ].map((f) => (
                  <button
                    key={f.v}
                    type="button"
                    className={`rec-pill rec-pill-formato${(props.formato ?? 'vertical') === f.v ? ' activa' : ''}`}
                    onClick={() => props.onCambiarFormato?.(f.v)}
                  >
                    <span className="rec-forma" style={{ aspectRatio: `${f.w} / ${f.h}` }} aria-hidden="true" />
                    <span className="rec-forma-txt">
                      <b>{f.nombre}</b>
                      <i>{f.uso}</i>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="rec-campo">
              <span className="muted">{t.calidad}</span>
              <div className="rec-pills">
                {(['720p', '1080p', '1440p', '4k'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`rec-pill${(props.exportar?.resolucion ?? '1080p') === r ? ' activa' : ''}`}
                    onClick={() => props.onCambiarExport?.({ ...props.exportar, resolucion: r })}
                    title={t.calidadesAyuda[r]}
                  >
                    {t.calidades[r]}
                  </button>
                ))}
              </div>
            </div>
            <div className="rec-campo">
              <span className="muted">{t.suavidad}</span>
              <div className="rec-pills">
                {([24, 30, 60] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`rec-pill${(props.exportar?.fps ?? 30) === f ? ' activa' : ''}`}
                    onClick={() => props.onCambiarExport?.({ ...props.exportar, fps: f })}
                    title={t.suavidadAyuda}
                  >
                    {f} fps
                  </button>
                ))}
              </div>
            </div>
            <div className="rec-campo">
              <span className="muted">{t.peso}</span>
              <div className="rec-pills">
                {(['auto', 'alta', 'media', 'ligera'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={`rec-pill${(props.exportar?.bitrate ?? 'auto') === b ? ' activa' : ''}`}
                    onClick={() => props.onCambiarExport?.({ ...props.exportar, bitrate: b })}
                    title={t.pesosAyuda[b]}
                  >
                    {t.pesos[b]}
                  </button>
                ))}
              </div>
            </div>
            <div className="rec-campo">
              <span className="muted">{t.compatibilidad}</span>
              <div className="rec-pills">
                {(
                  [
                    ['h264', t.universal, t.universalAyuda],
                    ['hevc', t.liviano, t.livianoAyuda]
                  ] as const
                ).map(([c, l, ayuda]) => (
                  <button
                    key={c}
                    type="button"
                    className={`rec-pill${(props.exportar?.codec ?? 'h264') === c ? ' activa' : ''}`}
                    onClick={() => props.onCambiarExport?.({ ...props.exportar, codec: c })}
                    title={ayuda}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
        {(!soloAudio || formatoAudio === 'm4a') && (
          <div className="rec-campo">
            <span className="muted">{t.calidadAudio}</span>
            <div className="rec-pills">
              {(['128k', '192k', '256k', '320k'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`rec-pill${(props.exportar?.audioBitrate ?? '192k') === a ? ' activa' : ''}`}
                  onClick={() => props.onCambiarExport?.({ ...props.exportar, audioBitrate: a })}
                  title={t.calidadAudioAyuda(a)}
                >
                  {t.calidadesAudio[a]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="modal-actions">
        <button type="button" className="ghost" disabled={corriendo} onClick={() => setExportAbierto(false)}>
          {base.cancelar}
        </button>
        <button
          type="button"
          className="primary"
          disabled={!!ocupado || corriendo}
          onClick={() => {
            setExportAbierto(false)
            void rearmar()
          }}
        >
          {ocupado === 'rearmar' && <span className="btn-spinner" aria-hidden="true" />}
          {t.ahora(soloAudio ? formatoAudio.toUpperCase() : 'MP4')}
        </button>
      </div>
    </Dialogo>
  )
}
