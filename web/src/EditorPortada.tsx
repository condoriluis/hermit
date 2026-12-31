import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { mensaje } from '../../shared/errores.ts'
import { EXT_PORTADA } from '../../shared/recortes-acciones'
import { api, subirArchivo } from './api'
import { type Donde, params } from './archivos'
import { Dialogo } from './Dialogo'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { mandar } from './mandar'
import type { InfoPortada } from './PortadaClip'
import {
  type AjustesPortada,
  ajustarTitulo,
  alternarPalabra,
  conTitulo,
  cuadroVecino,
  htmlPortada,
  LIMITES,
  limitarTamano,
  opcionesDeAjustes,
  palabrasDe,
  portadaDelFormato,
  posicionDesdePuntero,
  rangoResaltado,
  resaltarDe,
  restablecer,
  tamanoDe,
  type Zona,
  zonaDe
} from './portada-titulo'
import { textos } from './textos'
import { toast } from './Toast'
import './EditorPortada.css'

/**
 * El diálogo de la portada del Editor (Spec 15.B.1, `skills/video-base/PORTADA.md`): la vista grande a su proporción
 * (9:16 o 16:9) con la zona segura del perfil, «Importar imagen» (el servidor la escala y recorta a 1080×1920 o
 * 1280×720 y manda la de antes a la Papelera) y «Pedir al agente que la rehaga», que le escribe al hilo como
 * `EntregaPieza.tsx`. Tras importar, un aviso abajo ofrece «Deshacer». `usePortada` lo junta todo: el Editor pone su
 * `info` en la pista de video (`PortadaClip.tsx`) y su `nodo` en la página.
 *
 * La pestaña «Cuadro del video» (Spec 15.B.2) la hace de un cuadro de la línea de tiempo con el título encima: el cuadro
 * se elige recorriendo el video (flechas: un cuadro; con Shift, un segundo) y el título se edita (texto, tamaño, altura,
 * contorno, sombra y palabras resaltadas). La vista previa es la página de `portada_html.mjs` en un iframe a escala, la
 * misma que «Aplicar» captura en el servidor con `portada_sin_ia.mjs`: lo que se ve es lo que se exporta.
 */

/** Cuánto se queda el aviso con «Deshacer». */
const AVISO_MS = 8000

/** La zona que se ve en la cuadrícula del perfil, en fracciones del cuadro (`PORTADA.md`). */
const ZONA_VERTICAL = { x: 120 / 1080, y: 300 / 1920, w: 740 / 1080, h: 1050 / 1920 }
/** En la miniatura: nada en el 5 % de cada borde, ni abajo a la derecha, donde YouTube pone la duración. */
const ZONA_HORIZONTAL = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }

/**
 * El pedido al agente: una portada nueva, hecha como dice `PORTADA.md`. Con `video`, la de ese video de la carpeta.
 * texto-fijo: lo lee el agente
 */
const pedidoAlAgente = (vertical: boolean, video?: string) =>
  (vertical
    ? 'Rehaz la portada del video siguiendo skills/video-base/PORTADA.md: un título nuevo de 2 a 5 palabras del gancho, dentro de la zona segura del perfil, y mírala en chico antes de entregarla. Déjala en el mismo archivo de la portada, para que el export la pegue como primer cuadro.'
    : 'Rehaz la miniatura de YouTube del video siguiendo skills/video-base/PORTADA.md (la horizontal, de 1280×720): un título nuevo de 2 a 5 palabras del gancho a un lado y el protagonista al otro, y mírala en chico antes de entregarla. Déjala en el mismo archivo de la miniatura.') +
  (video ? ` Es solo la de «${video}», en portada/${video}.png: las de los otros videos no se tocan.` : '')

/**
 * `formato` es el de salida que el Editor tiene ahora: la portada lo sigue aunque el GET trajera otro. `antesDeAbrir`
 * guarda lo pendiente para que el servidor dibuje con ese mismo formato.
 */
export function usePortada(
  sesion: string,
  donde: Donde,
  inicial: InfoPortada | undefined,
  trabaja: boolean,
  formato?: string,
  antesDeAbrir?: () => Promise<unknown>
) {
  const t = useTextos('medios').portada
  const base = useTextos('base')
  const [guardada, setInfo] = useState<InfoPortada | undefined>(inicial)
  const info = portadaDelFormato(guardada, formato)
  const [abierta, setAbierta] = useState(false)
  const [deshacer, setDeshacer] = useState(false)
  // Lo que trae el GET manda cuando cambia (el agente la rehízo, se cambió de hilo).
  const clave = inicial ? `${inicial.existe}|${inicial.url}|${inicial.vertical}` : ''
  const [vista, setVista] = useState(clave)
  if (vista !== clave) {
    setVista(clave)
    setInfo(inicial)
  }
  useEffect(() => {
    if (!deshacer) return
    const t = setTimeout(() => setDeshacer(false), AVISO_MS)
    return () => clearTimeout(t)
  }, [deshacer])

  const importar = useCallback(
    async (archivo: File) => {
      const q = params({ ...donde, nombre: archivo.name })
      const r = await subirArchivo<{ portada: InfoPortada }>(`/api/recortes/portada?${q}`, archivo)
      if (!r.ok || !r.datos?.portada) throw new Error(r.datos?.error ?? textos('base').respondio(r.status))
      setInfo(r.datos.portada)
      setDeshacer(true)
    },
    [donde]
  )

  const aplicar = useCallback(
    async (ajustes: AjustesPortada) => {
      const d = await api<{ portada: InfoPortada }>('/api/recortes/portada/aplicar', { ...donde, ajustes })
      setInfo(d.portada)
      setDeshacer(true)
    },
    [donde]
  )

  const volver = async () => {
    setDeshacer(false)
    try {
      const d = await api<{ portada: InfoPortada }>('/api/recortes/portada/deshacer', { ...donde })
      setInfo(d.portada)
      toast.success(textos('medios').portada[d.portada.existe ? 'volvio' : 'quitaste'])
    } catch (e) {
      toast.error(textos('medios').portada.noSeDeshizo, { descripcion: mensaje(e) })
    }
  }

  const nodo = (
    <>
      {abierta && info && (
        <DialogoPortada
          sesion={sesion}
          donde={donde}
          info={info}
          trabaja={trabaja}
          onImportar={importar}
          onAplicar={aplicar}
          onCerrar={() => setAbierta(false)}
        />
      )}
      {deshacer && (
        <div className="portada-aviso" role="status">
          <Icono de="palomita" />
          <span>{t[info?.vertical === false ? 'horizontal' : 'vertical'].cambiada}</span>
          <button type="button" onClick={volver}>
            <Icono de="deshacer" />
            {base.deshacer}
          </button>
          <button
            type="button"
            className="portada-aviso-cerrar"
            aria-label={t.cerrarAviso}
            onClick={() => setDeshacer(false)}
          >
            <Icono de="cerrar" />
          </button>
        </div>
      )}
    </>
  )
  const abrir = () => {
    if (!antesDeAbrir) return setAbierta(true)
    void antesDeAbrir().finally(() => setAbierta(true))
  }
  return { info, abrir, nodo }
}

/** Lo que da el servidor para hacerla desde un cuadro (`GET /api/recortes/portada/ajustes`). */
type DatosCuadro = {
  ajustes: AjustesPortada
  /** Si había `portada.json` (lo dejó el agente o una aplicada antes). */
  guardados: boolean
  /** El largo de la línea de tiempo, en segundos, y sus cuadros por segundo (los del export). */
  duracion: number
  fps: number
  vertical: boolean
  /** La dirección de la letra del estilo, o `null`. */
  fuente: string | null
  /** Cambia con la edición: va en la dirección de cada cuadro. */
  version: string
}

/** El alto del bloque del título y el ancho de su palabra más ancha, medidos en la vista previa a `px`. */
type Medida = { px: number; alto: number; palabra: number }

/** El ancho de la palabra más ancha del título, con su letra y su tamaño: la que no puede partirse en dos renglones. */
function palabraMasAncha(doc: Document, titulo: HTMLElement) {
  const prueba = doc.createElement('span')
  prueba.style.whiteSpace = 'nowrap'
  prueba.style.position = 'absolute'
  prueba.style.visibility = 'hidden'
  titulo.parentElement?.appendChild(prueba)
  let ancho = 0
  for (const p of (titulo.textContent ?? '').split(/\s+/)) {
    prueba.textContent = p
    ancho = Math.max(ancho, prueba.offsetWidth)
  }
  prueba.remove()
  return ancho
}

/** `1:05.12`: minutos, segundos y el cuadro dentro del segundo. */
function tiempoDe(t: number, fps: number) {
  const cuadros = Math.round(t * fps)
  const s = Math.floor(cuadros / fps)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${String(cuadros % fps).padStart(2, '0')}`
}

/** La pestaña «Cuadro del video»: lo guardado, lo que se edita, la página de la vista previa y «Aplicar». */
function useCuadro(donde: Donde, activo: boolean) {
  const [datos, setDatos] = useState<DatosCuadro | null>(null)
  const [ajustes, setAjustes] = useState<AjustesPortada | null>(null)
  const [medida, setMedida] = useState<Medida>()
  const [error, setError] = useState('')
  const [aplicando, setAplicando] = useState(false)

  // Se lee cada vez que se entra a la pestaña: el agente o una aplicada pueden haber cambiado `portada.json`.
  useEffect(() => {
    if (!activo) return
    let vivo = true
    setDatos(null)
    setError('')
    api<DatosCuadro>(`/api/recortes/portada/ajustes?${params(donde)}`)
      .then((d) => {
        if (!vivo) return
        setDatos(d)
        setAjustes({ ...d.ajustes, t: cuadroVecino(d.ajustes.t ?? d.duracion * 0.4, d.fps, 0, d.duracion) })
      })
      .catch((e) => vivo && setError(mensaje(e)))
    return () => {
      vivo = false
    }
  }, [donde, activo])

  const horizontal = datos ? !datos.vertical : false
  const zona = zonaDe(horizontal)
  const html = useMemo(() => {
    if (!datos || !ajustes) return ''
    const q = params({ ...donde, t: (ajustes.t ?? 0).toFixed(3), v: datos.version })
    return htmlPortada({
      ...opcionesDeAjustes(ajustes, horizontal),
      fondo: `/api/recortes/portada/cuadro?${q}`,
      fuente: datos.fuente
    })
  }, [donde, datos, ajustes, horizontal])

  // Lo que mide la vista: si el título ya no cabe en la zona con su tamaño, baja hasta que cabe.
  const alMedir = useCallback(
    (m: Medida) => {
      setMedida(m)
      setAjustes((a) => {
        if (!a || a.tamano === null) return a
        const tamano = limitarTamano(a.tamano, m, zona)
        return tamano === a.tamano ? a : { ...a, tamano }
      })
    },
    [zona]
  )

  const mover = (n: number) =>
    datos && setAjustes((a) => a && { ...a, t: cuadroVecino(a.t ?? 0, datos.fps, n, datos.duracion) })

  async function aplicar(enviar: (a: AjustesPortada) => Promise<void>) {
    if (!ajustes) return false
    setAplicando(true)
    setError('')
    try {
      await enviar(ajustes)
      return true
    } catch (e) {
      setError(mensaje(e))
      return false
    } finally {
      setAplicando(false)
    }
  }

  return { datos, ajustes, setAjustes, medida, alMedir, html, horizontal, zona, mover, aplicar, aplicando, error }
}

/**
 * La página de la portada en un iframe a escala. Dos iframes se turnan: el nuevo se arma detrás y pasa delante cuando
 * cargó su cuadro y su letra (y, sin tamaño, ajustó el título como el script), así recorrer el video no parpadea.
 */
function VistaPortada(props: { html: string; auto: boolean; horizontal: boolean; onMedida(m: Medida): void }) {
  const t = useTextos('medios').portada
  const { html, auto } = props
  const { w, h } = tamanoDe(props.horizontal)
  const caja = useRef<HTMLDivElement>(null)
  const marcos = useRef<(HTMLIFrameElement | null)[]>([])
  const [delante, setDelante] = useState(0)
  const [escala, setEscala] = useState(0)
  const estado = useRef({ delante: 0, ocupado: false, pendiente: null as null | { html: string; auto: boolean } })
  const medir = useRef(props.onMedida)
  useEffect(() => {
    medir.current = props.onMedida
  })

  useEffect(() => {
    const el = caja.current
    if (!el) return
    const ro = new ResizeObserver(() => setEscala(el.clientWidth / w))
    ro.observe(el)
    return () => ro.disconnect()
  }, [w])

  useEffect(() => {
    const e = estado.current
    e.pendiente = { html, auto }
    const siguiente = () => {
      const p = e.pendiente
      if (e.ocupado || !p) return
      const k = 1 - e.delante
      const marco = marcos.current[k]
      if (!marco) return
      e.pendiente = null
      e.ocupado = true
      marco.onload = async () => {
        marco.onload = null
        const doc = marco.contentDocument
        const titulo = doc?.getElementById('t')
        if (doc && titulo?.parentElement) {
          try {
            const px = await ajustarTitulo(doc, !p.auto)
            medir.current({ px, alto: titulo.offsetHeight, palabra: palabraMasAncha(doc, titulo) })
          } catch {}
        }
        e.delante = k
        e.ocupado = false
        setDelante(k)
        siguiente()
      }
      marco.srcdoc = p.html
    }
    siguiente()
  }, [html, auto])

  return (
    <div ref={caja} className="portada-iframes" style={{ '--escala': escala } as React.CSSProperties}>
      {[0, 1].map((k) => (
        <iframe
          key={k}
          ref={(el) => {
            marcos.current[k] = el
          }}
          title={t.vistaPrevia}
          // Sin scripts; Hermit sí lee su documento, para medir el título.
          sandbox="allow-same-origin"
          tabIndex={-1}
          aria-hidden={k !== delante}
          className={k === delante ? 'delante' : ''}
          style={{ width: w, height: h }}
        />
      ))}
    </div>
  )
}

function DialogoPortada(props: {
  sesion: string
  donde: Donde
  info: InfoPortada
  trabaja: boolean
  onImportar(archivo: File): Promise<void>
  onAplicar(ajustes: AjustesPortada): Promise<void>
  onCerrar(): void
}) {
  const t = useTextos('medios').portada
  const comun = useTextos('medios')
  const base = useTextos('base')
  const { info, trabaja } = props
  const entrada = useRef<HTMLInputElement>(null)
  const [modo, setModo] = useState<'actual' | 'cuadro'>('actual')
  const [zona, setZona] = useState(true)
  const [ocupado, setOcupado] = useState<'' | 'importando' | 'pidiendo'>('')
  const [pedido, setPedido] = useState(false)
  const [error, setError] = useState('')
  const cuadro = useCuadro(props.donde, modo === 'cuadro')
  const vertical = info.vertical
  const suyos = t[vertical ? 'vertical' : 'horizontal']
  const { w, h } = tamanoDe(!vertical)
  // Sin nada que mostrar, la zona segura solo taparía el aviso.
  const hayPortada = modo === 'cuadro' ? !!(cuadro.html && cuadro.ajustes) : !!(info.existe && info.url)
  // En «Cuadro del video», la zona del título (en horizontal, la mitad izquierda); si no, la que se ve en la miniatura.
  const zt = zonaDe(!vertical)
  const z =
    modo === 'cuadro'
      ? { x: zt.izquierda / w, y: zt.arriba / h, w: (zt.derecha - zt.izquierda) / w, h: (zt.abajo - zt.arriba) / h }
      : vertical
        ? ZONA_VERTICAL
        : ZONA_HORIZONTAL

  // En «Cuadro del video», las flechas recorren el video (un cuadro; con Shift, un segundo), salvo en un campo que las usa.
  const teclas = (e: React.KeyboardEvent) => {
    if (modo !== 'cuadro' || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    const el = e.target as HTMLElement
    if (el.tagName === 'INPUT' && !el.classList.contains('portada-recorrer')) return
    e.preventDefault()
    cuadro.mover((e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? (cuadro.datos?.fps ?? 30) : 1))
  }

  async function importar(archivo: File | undefined) {
    if (!archivo) return
    setOcupado('importando')
    setError('')
    try {
      await props.onImportar(archivo)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado('')
      if (entrada.current) entrada.current.value = ''
    }
  }

  async function pedir() {
    setOcupado('pidiendo')
    setError('')
    try {
      await mandar(props.sesion, { text: pedidoAlAgente(vertical, props.donde.video) }, 'fuera')
      setPedido(true)
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setOcupado('')
    }
  }

  // Lo aplicado se ve en «Actual»: es el PNG que el export pegará.
  async function aplicar() {
    if (await cuadro.aplicar(props.onAplicar)) setModo('actual')
  }

  return (
    <Dialogo
      titulo={suyos.nombre}
      clase={`portada-dialogo${modo === 'cuadro' ? ' de-cuadro' : ''}`}
      onTecla={teclas}
      onCerrar={props.onCerrar}
    >
      <div className="portada-cabeza">
        <h2>{suyos.nombre}</h2>
        <div className="segmento portada-modos" role="tablist" aria-label={t.deDonde}>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'actual'}
            className={modo === 'actual' ? 'on' : ''}
            onClick={() => setModo('actual')}
          >
            {t.actual}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modo === 'cuadro'}
            className={modo === 'cuadro' ? 'on' : ''}
            onClick={() => setModo('cuadro')}
          >
            {t.cuadroDelVideo}
          </button>
        </div>
        <button type="button" className="portada-cerrar" aria-label={base.cerrar} onClick={props.onCerrar}>
          <Icono de="cerrar" />
        </button>
      </div>
      <div className={`portada-cuerpo${vertical ? '' : ' horizontal'}`}>
        <div className="portada-columna">
          <div className={`portada-vista${vertical ? '' : ' horizontal'}`}>
            {modo === 'cuadro' ? (
              cuadro.html && cuadro.ajustes ? (
                <>
                  <VistaPortada
                    html={cuadro.html}
                    auto={cuadro.ajustes.tamano === null}
                    horizontal={cuadro.horizontal}
                    onMedida={cuadro.alMedir}
                  />
                  <Arrastre cuadro={cuadro} alto={h} />
                </>
              ) : (
                <div className="portada-vista-vacia">
                  <Icono de="video" />
                  <span>{cuadro.error && !cuadro.datos ? cuadro.error : t.abriendo}</span>
                </div>
              )
            ) : info.existe && info.url ? (
              <img src={info.url} alt={suyos.alt} />
            ) : (
              <div className="portada-vista-vacia">
                <Icono de="imagen" />
                <span>{suyos.falta}</span>
              </div>
            )}
            {zona && hayPortada && (
              <div className="portada-zona" aria-hidden="true">
                <div
                  className="portada-zona-caja"
                  style={{
                    left: `${z.x * 100}%`,
                    top: `${z.y * 100}%`,
                    width: `${z.w * 100}%`,
                    height: `${z.h * 100}%`
                  }}
                />
                {!vertical && <div className="portada-zona-duracion" />}
              </div>
            )}
          </div>
          {modo === 'cuadro' && cuadro.datos && cuadro.ajustes && (
            <Recorrido
              t={cuadro.ajustes.t ?? 0}
              datos={cuadro.datos}
              onT={(t) => cuadro.setAjustes((a) => a && { ...a, t })}
              onMover={cuadro.mover}
            />
          )}
        </div>
        <div className="portada-lado">
          {modo === 'cuadro' ? (
            cuadro.ajustes && (
              <ControlesTitulo
                a={cuadro.ajustes}
                medida={cuadro.medida}
                zona={cuadro.zona}
                onCambio={(a) => cuadro.setAjustes(a)}
              />
            )
          ) : (
            <p className="portada-dato">{suyos.dato}</p>
          )}
          <button
            type="button"
            className={`portada-interruptor${zona ? ' activo' : ''}`}
            aria-pressed={zona}
            disabled={!hayPortada}
            onClick={() => setZona(!zona)}
          >
            <Icono de={zona ? 'ojo' : 'ojoOff'} />
            {t.zonaSegura}
          </button>
          {modo === 'cuadro' ? (
            <div className="portada-acciones">
              <button
                type="button"
                className="primary"
                disabled={!cuadro.ajustes?.titulo.trim() || cuadro.aplicando}
                onClick={aplicar}
              >
                <Icono de="palomita" />
                {cuadro.aplicando ? t.aplicando : t.aplicar}
              </button>
              {cuadro.aplicando && (
                <>
                  <div className="modal-progreso" role="progressbar" aria-label={t.dibujando} />
                  <p className="portada-nota">{t.dibujandoNota}</p>
                </>
              )}
              {cuadro.ajustes && !cuadro.ajustes.titulo.trim() && <p className="portada-nota">{t.faltaTitulo}</p>}
              {cuadro.error && cuadro.datos && (
                <p className="bad small" role="alert">
                  {cuadro.error}
                </p>
              )}
            </div>
          ) : (
            <>
              <p className="portada-nota">{suyos.zona}</p>
              <div className="portada-acciones">
                <button type="button" className="primary" disabled={!!ocupado} onClick={() => entrada.current?.click()}>
                  <Icono de="importar" />
                  {ocupado === 'importando' ? comun.importando : t.importar}
                </button>
                <input
                  ref={entrada}
                  type="file"
                  hidden
                  accept={EXT_PORTADA.join(',')}
                  onChange={(e) => void importar(e.target.files?.[0])}
                />
                <button type="button" disabled={trabaja || pedido || !!ocupado} onClick={pedir}>
                  <Icono de="recargar" />
                  {pedido ? t.pedida : t.pedir}
                </button>
                {trabaja && !pedido && <p className="portada-nota">{t.agenteTrabaja}</p>}
                {pedido && <p className="portada-nota">{t.rehaciendo}</p>}
              </div>
              {error && (
                <p className="bad small" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Dialogo>
  )
}

/** Arrastrar sobre la vista sube o baja el título, sin salir de la zona (el control con teclado es «Altura»). */
function Arrastre({ cuadro, alto }: { cuadro: ReturnType<typeof useCuadro>; alto: number }) {
  const t = useTextos('medios').portada
  const [arrastrando, setArrastrando] = useState(false)
  const mover = (e: React.PointerEvent<HTMLDivElement>) => {
    const caja = e.currentTarget.getBoundingClientRect()
    const y = ((e.clientY - caja.top) / caja.height) * alto
    const altoBloque = cuadro.medida?.alto ?? 0
    cuadro.setAjustes((a) => a && { ...a, posicion: posicionDesdePuntero(y, altoBloque, cuadro.zona) })
  }
  return (
    <div
      className={`portada-arrastre${arrastrando ? ' activo' : ''}`}
      aria-hidden="true"
      title={t.arrastrar}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        setArrastrando(true)
        mover(e)
      }}
      onPointerMove={(e) => arrastrando && mover(e)}
      onPointerUp={() => setArrastrando(false)}
      onPointerCancel={() => setArrastrando(false)}
    />
  )
}

/** Recorrer la línea de tiempo cuadro a cuadro: la barra, los pasos y el tiempo. */
function Recorrido(props: { t: number; datos: DatosCuadro; onT(t: number): void; onMover(n: number): void }) {
  const t = useTextos('medios').portada
  const { fps, duracion } = props.datos
  const ultimo = Math.max(0, Math.ceil(duracion * fps - 1e-6) - 1)
  const cuadroActual = Math.round(props.t * fps)
  return (
    <div className="portada-recorrido">
      <div className="portada-recorrido-fila">
        <button type="button" aria-label={t.cuadroAnterior} onClick={() => props.onMover(-1)}>
          <Icono de="anterior" />
        </button>
        <input
          type="range"
          className="portada-recorrer"
          aria-label={t.cuadroDelVideo}
          aria-valuetext={tiempoDe(props.t, fps)}
          min={0}
          max={ultimo}
          step={1}
          value={cuadroActual}
          onChange={(e) => props.onT(Number(e.target.value) / fps)}
        />
        <button type="button" aria-label={t.cuadroSiguiente} onClick={() => props.onMover(1)}>
          <Icono de="siguiente" />
        </button>
      </div>
      <p className="portada-nota portada-tiempo">
        <span>
          {tiempoDe(props.t, fps)} <span className="muted">/ {tiempoDe(duracion, fps)}</span>
        </span>
        <span>{t.teclas}</span>
      </p>
    </div>
  )
}

/** El título encima del cuadro: el texto (y volver al del agente), las palabras resaltadas y su aspecto. */
function ControlesTitulo(props: {
  a: AjustesPortada
  medida: Medida | undefined
  zona: Zona
  onCambio(a: AjustesPortada): void
}) {
  const t = useTextos('medios').portada
  const { a, medida, zona, onCambio } = props
  const palabras = palabrasDe(a.titulo)
  const rango = rangoResaltado(a.titulo, a.resaltar)
  const base = restablecer(a)
  const igualAlAgente = (['titulo', 'tamano', 'posicion', 'contorno', 'sombra', 'resaltar'] as const).every(
    (k) => base[k] === a[k]
  )
  const tamano = a.tamano ?? medida?.px ?? 120
  return (
    <div className="portada-campos">
      <div className="portada-campo">
        <label htmlFor="portada-texto">{t.titulo}</label>
        <div className="portada-titulo-fila">
          <input
            id="portada-texto"
            type="text"
            value={a.titulo}
            maxLength={80}
            placeholder={t.tituloEjemplo}
            onChange={(e) => onCambio(conTitulo(a, e.target.value))}
          />
          <button
            type="button"
            className="portada-restablecer"
            disabled={!a.propuesto || igualAlAgente}
            title={a.propuesto ? t.volverA(a.propuesto) : t.sinPropuesta}
            onClick={() => onCambio(base)}
          >
            <Icono de="deshacer" />
            {t.restablecer}
          </button>
        </div>
      </div>
      {palabras.length > 0 && (
        <fieldset className="portada-campo">
          <legend>{t.resaltar}</legend>
          <div className="portada-palabras">
            {palabras.map((p, i) => {
              const dentro = !!rango && i >= rango[0] && i <= rango[1]
              return (
                <button
                  // biome-ignore lint/suspicious/noArrayIndexKey: la misma palabra puede repetirse; su lugar es su clave
                  key={i}
                  type="button"
                  aria-pressed={dentro}
                  className={dentro ? 'on' : ''}
                  onClick={() => onCambio({ ...a, resaltar: resaltarDe(a.titulo, alternarPalabra(rango, i)) })}
                >
                  {p.texto}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}
      <div className="portada-campo">
        <div className="portada-campo-cabeza">
          <label htmlFor="portada-tamano">{t.tamaño}</label>
          <span className="portada-valor">{Math.round(tamano)} px</span>
          <button
            type="button"
            className={`portada-auto${a.tamano === null ? ' activo' : ''}`}
            aria-pressed={a.tamano === null}
            title={t.autoAyuda}
            onClick={() => onCambio({ ...a, tamano: a.tamano === null ? Math.round(tamano) : null })}
          >
            {t.auto}
          </button>
        </div>
        <input
          id="portada-tamano"
          type="range"
          min={LIMITES.tamano[0]}
          max={LIMITES.tamano[1]}
          step={2}
          value={tamano}
          onChange={(e) => onCambio({ ...a, tamano: limitarTamano(Number(e.target.value), medida, zona) })}
        />
      </div>
      <Deslizador
        id="portada-altura"
        nombre={t.altura}
        valor={a.posicion}
        texto={a.posicion < 0.34 ? t.arriba : a.posicion > 0.66 ? t.abajo : t.alCentro}
        paso={0.01}
        onCambio={(posicion) => onCambio({ ...a, posicion })}
      />
      <Deslizador
        id="portada-contorno"
        nombre={t.contorno}
        valor={a.contorno}
        maximo={LIMITES.contorno[1]}
        texto={a.contorno ? `${Math.round(a.contorno * 100)}` : t.sinContorno}
        paso={0.01}
        onCambio={(contorno) => onCambio({ ...a, contorno })}
      />
      <Deslizador
        id="portada-sombra"
        nombre={t.sombra}
        valor={a.sombra}
        texto={a.sombra ? t.porciento(Math.round(a.sombra * 100)) : t.sinSombra}
        paso={0.05}
        onCambio={(sombra) => onCambio({ ...a, sombra })}
      />
    </div>
  )
}

function Deslizador(props: {
  id: string
  nombre: string
  valor: number
  maximo?: number
  paso: number
  texto: string
  onCambio(v: number): void
}) {
  return (
    <div className="portada-campo">
      <div className="portada-campo-cabeza">
        <label htmlFor={props.id}>{props.nombre}</label>
        <span className="portada-valor">{props.texto}</span>
      </div>
      <input
        id={props.id}
        type="range"
        min={0}
        max={props.maximo ?? 1}
        step={props.paso}
        value={props.valor}
        onChange={(e) => props.onCambio(Math.round(Number(e.target.value) * 1000) / 1000)}
      />
    </div>
  )
}
