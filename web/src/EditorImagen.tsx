import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import {
  ESTILOS_IMAGEN,
  HERRAMIENTAS_IMAGEN,
  LIMITE_MARCAS,
  MODELO_RECORTE,
  PASOS_IMAGEN,
  PEDIDO_RECORTE,
  pedidoAutomatico,
  pedidoEnIdioma,
  type AjusteEdicionImagen,
  type HerramientaImagen,
  type ImagenEstudio,
  type MarcaImagen,
  type PasoImagen,
  type PuntoImagen
} from '../../shared/estilos-imagen'
import { IMAGEN_CHATGPT, MODELOS_IMAGEN } from '../../shared/flow'
import { textos as textosCompartidos } from '../../shared/textos/index'
import { proveedorDe } from '../../shared/providers'
import type { Model } from '../../shared/types'
import { teclaEditor } from './biblioteca-imagenes'
import { gruposModelos, Picker } from './Composer'
import { Dictado, useDictadoEnCampo } from './Dictado'
import { Icono, type NombreIcono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import { Logo } from './Logos'
import { MetadatosImagen } from './MetadatosImagen'
import { EjemploEdicionImagen, nombreDeEjemplo } from './EjemploEdicionImagen'
import { LienzoZonas, puntosSvg } from './LienzoZonas'
import { MenuAcciones } from './MisImagenes'
import { textos } from './textos/index'
import { type AccionImagen, CampoNombre } from './VisorImagen'

/**
 * El editor de una imagen del estudio (`#/imagenes/editar/<id>`): a la izquierda la imagen, donde se dibuja a mano alzada
 * alrededor de lo que se quiere cambiar, quitar o conservar (hasta `LIMITE_MARCAS` zonas, `LienzoZonas.tsx`); a la
 * derecha, el chat de sus versiones, los ajustes de un clic (`AJUSTES_EDICION_IMAGEN`, cada uno con su ejemplo) y el
 * campo para pedir el cambio. «Quitar fondo» lo hace aquí mismo, sin gastar (`server/flow/recorte.ts`). Cada edición es
 * otra imagen de la galería, que guarda de cuál salió (`origen`).
 *
 * Arriba, su nombre (el que le pusieron, o su prompt), «Descargar» y «Más», con las mismas acciones de la tarjeta de la
 * biblioteca (`MenuAcciones`, por `acciones`): ahí se renombra, en la cabecera, y se borra con «Deshacer». Esc cierra el
 * editor (antes, el menú o el diálogo abierto; escribiendo, solo deja el campo) y ← y → pasan a la anterior y a la
 * siguiente del estudio en la lista de la biblioteca, salvo escribiendo, con una edición en marcha o con algo sin mandar
 * (`teclaEditor` de `biblioteca-imagenes.ts`).
 */

type Version = ImagenEstudio & { estado?: string; error?: string; paso?: PasoImagen }
type TrazoImagen = MarcaImagen & { herramienta: HerramientaImagen; contorno: PuntoImagen[] }
const herramientas = [
  { id: 'editar', icono: 'lapiz' },
  { id: 'quitar', icono: 'basura' },
  { id: 'conservar', icono: 'escudo' }
] as const satisfies { id: HerramientaImagen; icono: NombreIcono }[]
type AjusteImagen = { id: AjusteEdicionImagen; icono: NombreIcono }
const nombreDeAjuste = (id: AjusteEdicionImagen) => textosCompartidos('retoque').ajustes[id]
const ajustesRetoque = [
  { id: 'luz', icono: 'foco' },
  { id: 'color', icono: 'paleta' },
  { id: 'detalle', icono: 'mira' },
  { id: 'restaurar', icono: 'reabrir' },
  { id: 'colorizar', icono: 'pincel' },
  { id: 'retrato', icono: 'personas' },
  { id: 'reflejos', icono: 'atenuar' },
  { id: 'perspectiva', icono: 'perspectiva' }
] as const satisfies readonly AjusteImagen[]

const ajustesComposicion = [
  { id: 'fondo', icono: 'imagen' },
  { id: 'estilo', icono: 'estrella' },
  { id: 'objeto', icono: 'mas' },
  { id: 'reemplazar', icono: 'girar' },
  { id: 'profundidad', icono: 'mira' },
  { id: 'reencuadre', icono: 'ajustar' },
  { id: 'producto', icono: 'cubo' }
] as const satisfies readonly AjusteImagen[]

const ajustesDisponibles = [...ajustesRetoque, ...ajustesComposicion]

const nivelesVista = [1, 1.25, 1.5, 2, 3] as const

function menuAjustes(ajustes: readonly AjusteImagen[]) {
  return [
    {
      label: textos('retoque').aplicarAjuste,
      options: ajustes.map(({ id, icono }) => ({
        value: id,
        label: <OpcionEdicion icono={icono} nombre={nombreDeAjuste(id)} />
      }))
    }
  ]
}

function OpcionEdicion({ icono, nombre, zona }: { icono: NombreIcono; nombre: string; zona?: HerramientaImagen }) {
  return (
    <span className="editor-imagen-etiqueta-herramienta" data-herramienta={zona}>
      <Icono de={icono} />
      <span>{nombre}</span>
    </span>
  )
}

const gruposImagen = [
  { label: 'ChatGPT', proveedor: 'codex', options: [{ value: IMAGEN_CHATGPT, label: 'ChatGPT', logo: 'codex' }] },
  {
    label: 'Google Flow',
    proveedor: 'gemini',
    options: MODELOS_IMAGEN.map((m) => ({ value: m, label: m, logo: 'flow' }))
  }
] satisfies Parameters<typeof Picker>[0]['groups']

function VerPrompt({ texto }: { texto: string }) {
  return (
    <details className="editor-imagen-prompt-listo">
      <summary>{useTextos('retoque').verPrompt}</summary>
      <p>{texto}</p>
    </details>
  )
}

function marcaDeTrazo(contorno: PuntoImagen[], herramienta: HerramientaImagen): TrazoImagen {
  const xs = contorno.map((p) => p.x)
  const ys = contorno.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, ancho: Math.max(...xs) - x, alto: Math.max(...ys) - y, herramienta, contorno }
}

function TurnoEdicion({
  version,
  actual,
  reciente,
  url,
  abrir
}: {
  version: Version
  actual: boolean
  reciente: boolean
  url: string
  abrir(): void
}) {
  const t = useTextos('retoque')
  const local = version.modelo === MODELO_RECORTE
  const proveedor = local ? undefined : version.modelo === IMAGEN_CHATGPT ? 'codex' : 'gemini'
  const fallida = version.estado === 'error'
  const estado = fallida
    ? t.interrumpida
    : version.estado === 'en-fila'
      ? t.enCola
      : version.paso
        ? PASOS_IMAGEN[version.paso]
        : t.preparando
  return (
    <article className="editor-imagen-turno" data-reciente={reciente || undefined}>
      <div className="user-msg">
        <div className="bubble">{pedidoEnIdioma(version)}</div>
      </div>
      <div
        className="assistant editor-imagen-respuesta"
        data-scroll-respuesta={
          version.estado
            ? estado
            : local
              ? t.fondoEliminado
              : t.editadaCon(proveedor === 'codex' ? 'ChatGPT' : version.modelo)
        }
      >
        <div className="editor-imagen-respuesta-modelo">
          {local ? <Icono de="imagen" /> : <Logo de={proveedor === 'codex' ? 'codex' : 'flow'} chico />}
          <span>{local ? t.recorteLocal : version.modelo === IMAGEN_CHATGPT ? 'ChatGPT' : version.modelo}</span>
        </div>
        {version.promptPreparado && <VerPrompt texto={version.promptPreparado} />}
        {version.estado ? (
          <div key={fallida ? 'error' : (version.paso ?? version.estado)} className="editor-imagen-paso">
            <div role="status" className={fallida ? 'bad' : undefined}>
              {fallida ? <Icono de="alerta" /> : <span className="spinner" aria-hidden="true" />}
              {estado}
            </div>
            {fallida && version.error && (
              <details className="imagen-error-detalle">
                <summary>{t.verDetalles}</summary>
                <p>{version.error}</p>
              </details>
            )}
          </div>
        ) : (
          <button
            className="editor-imagen-resultado"
            type="button"
            onClick={abrir}
            disabled={actual}
            aria-current={actual || undefined}
          >
            <img src={url} alt="" loading={reciente ? 'eager' : 'lazy'} decoding="async" />
            <span>
              {actual ? <Icono de="palomita" /> : <Icono de="imagen" />}
              {actual ? t.enElLienzo : t.abrirVersion}
              {!actual && <Icono de="flecha" />}
            </span>
          </button>
        )}
      </div>
      {!version.estado && <div className="turn-end">{t.terminada}</div>}
    </article>
  )
}

export function EditorImagen({
  imagen,
  inicial,
  url,
  versiones,
  models,
  hayFlow,
  derechos,
  hayChatGPT,
  hayRecorte,
  abrir,
  editar,
  titulo: nombre,
  acciones,
  onRenombrar,
  onPaso,
  onCerrar
}: {
  imagen: ImagenEstudio
  /** Su nombre: el que le pusieron, o su prompt. */
  titulo: string
  inicial: ImagenEstudio
  url(imagen: ImagenEstudio): string
  versiones: Version[]
  models: Model[]
  hayFlow: boolean
  derechos: boolean
  hayChatGPT: boolean
  hayRecorte: boolean
  abrir(imagen: ImagenEstudio): void
  editar(
    prompt: string,
    modelo: string,
    marcas: MarcaImagen[],
    orquestador?: string,
    ajustesEdicion?: AjusteEdicionImagen[]
  ): Promise<void>
  /** Las acciones de «Más», las de su tarjeta en la biblioteca. */
  acciones(): AccionImagen[]
  /** El nombre nuevo; `null` si se dejó el de antes. */
  onRenombrar(texto: string | null): void
  onPaso(paso: 1 | -1): void
  /** Cierra el editor; `aLaBiblioteca`, a la biblioteca aunque se abriera desde el visor. */
  onCerrar(aLaBiblioteca?: boolean): void
}) {
  const t = useTextos('retoque')
  const idioma = useIdioma()
  const [marcas, setMarcas] = useState<TrazoImagen[]>([])
  const [ajustes, setAjustes] = useState<AjusteEdicionImagen[]>([])
  const ayudaHerramienta = { etiqueta: nombreDeEjemplo, vista: (id: string) => <EjemploEdicionImagen id={id} /> }
  const [herramienta, setHerramienta] = useState<HerramientaImagen>('editar')
  const [zoom, setZoom] = useState<(typeof nivelesVista)[number]>(1)
  const [medidas, setMedidas] = useState<{ ancho: number; alto: number }>()
  const [moverLienzo, setMoverLienzo] = useState(false)
  const [comparar, setComparar] = useState(false)
  const [division, setDivision] = useState(50)
  const dictado = useDictadoEnCampo(4000)
  const [orquestador, setOrquestador] = useState(imagen.orquestador ?? '')
  const [modelo, setModelo] = useState(() => {
    // La imagen subida (`MODELO_SUBIDA`) no tiene modelo propio: se edita con el primero disponible.
    const propio =
      imagen.modelo === IMAGEN_CHATGPT || MODELOS_IMAGEN.includes(imagen.modelo) ? imagen.modelo : undefined
    const base = propio ?? (hayChatGPT ? IMAGEN_CHATGPT : MODELOS_IMAGEN[0])
    const usable = base === IMAGEN_CHATGPT ? hayChatGPT : hayFlow
    return imagen.modelo === MODELO_RECORTE || !usable ? (hayChatGPT ? IMAGEN_CHATGPT : MODELOS_IMAGEN[0]) : base
  })
  /** Lo que se está mandando, con lo que hace falta para decirlo en el idioma de ahora. */
  const [enviando, setEnviando] = useState<Parameters<typeof pedidoEnIdioma>[0]>()
  const [error, setError] = useState('')
  const arrastre = useRef<{ x: number; y: number; izquierda: number; arriba: number }>(undefined)
  const titulo = useRef<HTMLHeadingElement>(null)
  const seccion = useRef<HTMLElement>(null)
  const botonMas = useRef<HTMLButtonElement>(null)
  const [menu, setMenu] = useState(false)
  const [renombrando, setRenombrando] = useState(false)
  const campo = useRef<HTMLTextAreaElement>(null)
  const historial = useRef<HTMLDivElement>(null)
  const seguirChat = useRef(true)
  const modeloPrompt = models.find((m) => m.id === orquestador)
  const gruposPrompt = useMemo(
    () => [{ label: t.directo, options: [{ value: '', label: t.miDescripcion }] }, ...gruposModelos(models)],
    [models, idioma]
  )
  const proveedorImagen = modelo === IMAGEN_CHATGPT ? 'codex' : 'gemini'
  const nombreModeloEdicion = modelo === IMAGEN_CHATGPT ? 'ChatGPT' : modelo
  const permitido = modelo === IMAGEN_CHATGPT ? hayChatGPT : hayFlow && derechos
  const ocupado = !!enviando
  const bloqueado = ocupado || dictado.activo
  const ajustesElegidos = ajustesDisponibles.filter((ajuste) => ajustes.includes(ajuste.id))
  const prompt = dictado.texto.trim() || pedidoAutomatico({ marcas, ajustesEdicion: ajustes })
  const herramientaActiva = herramientas.find((opcion) => opcion.id === herramienta) ?? herramientas[0]
  const puedeEnviar = !!prompt && !ocupado && !dictado.activo && permitido

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true })
  }, [])

  // Esc y ← →, estén donde estén el foco o el ratón dentro del editor. Lo que hay sin mandar (texto, zonas, ajustes) se
  // perdería al cambiar de imagen: entonces las flechas esperan.
  const sinMandar = !!dictado.texto.trim() || marcas.length > 0 || ajustes.length > 0
  const teclas = useRef({ ocupado: false, onPaso, onCerrar })
  teclas.current = { ocupado: bloqueado || sinMandar, onPaso, onCerrar }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      const accion = teclaEditor({
        tecla: e.key,
        modificador: e.ctrlKey || e.metaKey || e.altKey,
        escribiendo: !!t?.closest('input, textarea, select, [contenteditable="true"]'),
        capaAbierta:
          !!document.querySelector(':popover-open, [aria-modal="true"]') ||
          !!seccion.current?.querySelector('[aria-expanded="true"]'),
        ocupado: teclas.current.ocupado
      })
      if (!accion) return
      e.preventDefault()
      if (accion === 'salir') titulo.current?.focus({ preventScroll: true })
      else if (accion === 'cerrar') teclas.current.onCerrar()
      else teclas.current.onPaso(accion === 'siguiente' ? 1 : -1)
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  // Las de «Más»: renombrar se hace aquí, en la cabecera; borrar y reutilizar el prompt cierran el editor.
  const accionesMenu = () =>
    acciones().map(
      (a): AccionImagen =>
        a.clave === 'renombrar'
          ? { ...a, hacer: () => setRenombrando(true) }
          : a.clave === 'borrar' || a.clave === 'reutilizar'
            ? {
                ...a,
                hacer: () => {
                  onCerrar(a.clave === 'reutilizar')
                  a.hacer?.()
                }
              }
            : a
    )
  useLayoutEffect(() => {
    const panel = historial.current
    if (panel && seguirChat.current) panel.scrollTop = panel.scrollHeight
  }, [versiones, enviando])

  const enviar = async (recorte = false) => {
    if (recorte ? !hayRecorte || ocupado || dictado.activo : !puedeEnviar) return
    seguirChat.current = true
    setEnviando(
      recorte ? { prompt: PEDIDO_RECORTE, modelo: MODELO_RECORTE } : { prompt, modelo, marcas, ajustesEdicion: ajustes }
    )
    setError('')
    try {
      if (recorte)
        await editar(
          PEDIDO_RECORTE,
          MODELO_RECORTE,
          marcas.filter((m) => m.herramienta === 'conservar')
        )
      else {
        await editar(prompt, modelo, marcas, modeloPrompt?.id, ajustes.length ? ajustes : undefined)
        dictado.setTexto('')
        setMarcas([])
        setAjustes([])
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(undefined)
    }
  }

  function elegirZona(id: string) {
    if (id === 'limpiar') {
      setMarcas([])
      return
    }
    const zona = herramientas.find((opcion) => opcion.id === id)
    if (zona) {
      setHerramienta(zona.id)
      setMoverLienzo(false)
    }
  }

  function elegirVista(id: string) {
    if (id === 'mover') {
      setMoverLienzo((activo) => !activo)
      return
    }
    const nivel = nivelesVista.find((opcion) => String(opcion) === id)
    if (!nivel) return
    setZoom(nivel)
    if (nivel === 1) setMoverLienzo(false)
  }

  function iniciarArrastre(e: PointerEvent<HTMLDivElement>) {
    if (!moverLienzo || !e.isPrimary || e.button !== 0 || e.pointerType === 'touch') return
    const lienzo = e.currentTarget
    arrastre.current = { x: e.clientX, y: e.clientY, izquierda: lienzo.scrollLeft, arriba: lienzo.scrollTop }
    lienzo.setPointerCapture(e.pointerId)
  }

  function desplazarLienzo(e: PointerEvent<HTMLDivElement>) {
    const inicio = arrastre.current
    if (!inicio || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    e.currentTarget.scrollLeft = inicio.izquierda + inicio.x - e.clientX
    e.currentTarget.scrollTop = inicio.arriba + inicio.y - e.clientY
  }

  function elegirComposicion(id: string) {
    if (id === 'recorte') {
      void enviar(true)
      return
    }
    agregarAjuste(id)
  }

  function agregarAjuste(id: string) {
    const ajuste = ajustesDisponibles.find((opcion) => opcion.id === id)
    if (!ajuste) return
    const elegido = ajuste.id
    setAjustes((actuales) => (actuales.includes(elegido) ? actuales : [...actuales, elegido]))
    campo.current?.focus()
  }

  return (
    <section ref={seccion} className="editor-imagen" data-proveedor={proveedorImagen} aria-label={t.editarImagen}>
      <header className="editor-imagen-cabecera">
        <div className="editor-imagen-titulo">
          <button
            type="button"
            className="editor-imagen-volver"
            aria-label={t.volver}
            aria-keyshortcuts="Escape"
            title={t.volverEsc}
            onClick={() => onCerrar()}
          >
            <Icono de="izquierda" />
          </button>
          <div className="editor-imagen-nombre">
            {renombrando ? (
              <CampoNombre
                inicial={nombre}
                className="editor-imagen-campo-nombre"
                onFin={(texto) => {
                  setRenombrando(false)
                  onRenombrar(texto)
                  requestAnimationFrame(() => botonMas.current?.focus({ preventScroll: true }))
                }}
              />
            ) : (
              <h1 ref={titulo} tabIndex={-1} title={nombre} aria-keyshortcuts="ArrowLeft ArrowRight">
                {nombre}
              </h1>
            )}
            <div className="editor-imagen-datos">
              <small>
                {ESTILOS_IMAGEN[imagen.estilo].nombre} · {imagen.formato}
              </small>
              <MetadatosImagen imagen={imagen} />
            </div>
          </div>
        </div>
        <div className="editor-imagen-cabecera-acciones">
          <a className="boton editor-imagen-boton" href={url(imagen)} download={`${imagen.id}.jpg`} title={t.descargar}>
            <Icono de="descargar" />
            <span>{t.descargar}</span>
          </a>
          <div className="editor-imagen-mas">
            <button
              ref={botonMas}
              type="button"
              className="boton editor-imagen-boton"
              title={t.masAcciones}
              aria-label={t.masAcciones}
              aria-haspopup="menu"
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Icono de="puntos" />
            </button>
            {menu && (
              <MenuAcciones
                acciones={accionesMenu()}
                titulo={nombre}
                onCerrar={(volver) => {
                  setMenu(false)
                  if (volver) botonMas.current?.focus({ preventScroll: true })
                }}
              />
            )}
          </div>
        </div>
      </header>
      <div className="editor-imagen-paneles">
        <section className="editor-imagen-visual" aria-label={t.vistaPrevia}>
          <div className="editor-imagen-herramientas" aria-label={t.herramientasDeEdicion} role="group">
            <div className="editor-imagen-grupo">
              <Picker
                flotante
                ayuda={ayudaHerramienta}
                etiqueta={t.herramientaActiva(HERRAMIENTAS_IMAGEN[herramienta].nombre)}
                titulo={t.herramientaActiva(HERRAMIENTAS_IMAGEN[herramienta].nombre)}
                className="editor-imagen-selector-herramientas"
                menuClassName="editor-imagen-menu-herramientas"
                menuWidth={248}
                value={herramienta}
                label={
                  <OpcionEdicion
                    icono={herramientaActiva.icono}
                    nombre={HERRAMIENTAS_IMAGEN[herramienta].nombre}
                    zona={herramienta}
                  />
                }
                disabled={bloqueado || comparar}
                onChange={elegirZona}
                groups={[
                  {
                    label: t.seleccionDeZonas,
                    options: herramientas.map(({ id, icono }) => ({
                      value: id,
                      label: <OpcionEdicion icono={icono} nombre={HERRAMIENTAS_IMAGEN[id].nombre} zona={id} />
                    }))
                  },
                  ...(marcas.length
                    ? [
                        {
                          label: t.marcas,
                          options: [
                            {
                              value: 'limpiar',
                              label: <OpcionEdicion icono="basura" nombre={t.limpiarMarcas} />
                            }
                          ]
                        }
                      ]
                    : [])
                ]}
              />
              <button
                type="button"
                className="editor-imagen-control"
                aria-label={t.deshacerMarca}
                title={t.deshacerMarca}
                disabled={!marcas.length || bloqueado || comparar}
                onClick={() => setMarcas((m) => m.slice(0, -1))}
              >
                <Icono de="reabrir" />
              </button>
            </div>
            <div className="editor-imagen-grupo editor-imagen-grupo-ajustes">
              <Picker
                flotante
                ayuda={ayudaHerramienta}
                etiqueta={t.retocarConIA}
                titulo={t.retocarConIA}
                className="editor-imagen-selector-herramientas editor-imagen-menu-retoque"
                menuClassName="editor-imagen-menu-herramientas"
                menuWidth={248}
                label={<OpcionEdicion icono="ajustar" nombre={t.retocar} />}
                value=""
                disabled={bloqueado}
                onChange={agregarAjuste}
                groups={menuAjustes(ajustesRetoque)}
              />
              <Picker
                flotante
                ayuda={ayudaHerramienta}
                etiqueta={t.composicionConIA}
                titulo={t.composicionConIA}
                className="editor-imagen-selector-herramientas editor-imagen-menu-composicion"
                menuClassName="editor-imagen-menu-herramientas"
                menuWidth={268}
                label={<OpcionEdicion icono="imagen" nombre={t.composicion} />}
                value=""
                disabled={bloqueado}
                onChange={elegirComposicion}
                groups={[
                  ...menuAjustes(ajustesComposicion),
                  ...(hayRecorte
                    ? [
                        {
                          label: t.exportarTransparente,
                          options: [
                            { value: 'recorte', label: <OpcionEdicion icono="descargar" nombre={t.quitarFondoPng} /> }
                          ]
                        }
                      ]
                    : [])
                ]}
              />
            </div>
            <div className="editor-imagen-grupo editor-imagen-grupo-vista">
              <Picker
                flotante
                ayuda={ayudaHerramienta}
                etiqueta={zoom === 1 ? t.vistaAjustada : t.vistaAmpliada(zoom * 100)}
                titulo={zoom === 1 ? t.vistaAjustada : t.vistaAmpliada(zoom * 100)}
                className="editor-imagen-selector-herramientas editor-imagen-selector-vista"
                menuClassName="editor-imagen-menu-herramientas"
                menuWidth={200}
                value={String(zoom)}
                label={<OpcionEdicion icono="acercar" nombre={zoom === 1 ? t.vista : zoom * 100 + '%'} />}
                onChange={elegirVista}
                groups={[
                  {
                    label: t.zoom,
                    options: nivelesVista.map((nivel) => ({
                      value: String(nivel),
                      label: nivel === 1 ? t.ajustarAlLienzo : nivel * 100 + '%'
                    }))
                  },
                  ...(zoom > 1
                    ? [
                        {
                          label: t.navegacion,
                          options: [
                            {
                              value: 'mover',
                              label: moverLienzo ? t.dejarDeDesplazar : t.desplazar
                            }
                          ]
                        }
                      ]
                    : [])
                ]}
              />
              {imagen.id !== inicial.id && (
                <button
                  type="button"
                  className="editor-imagen-control"
                  aria-pressed={comparar}
                  aria-label={t.compararOriginal}
                  title={t.compararOriginal}
                  onClick={() => setComparar(!comparar)}
                >
                  <Icono de="pizarra" />
                </button>
              )}
            </div>
          </div>
          <div
            className="editor-imagen-lienzo"
            data-zoom={zoom > 1 || undefined}
            data-mover={moverLienzo || undefined}
            onPointerDown={iniciarArrastre}
            onPointerMove={desplazarLienzo}
            onLostPointerCapture={(e) => {
              if (e.target === e.currentTarget) arrastre.current = undefined
            }}
          >
            <div
              className="editor-imagen-marco"
              data-recorte={imagen.modelo === MODELO_RECORTE || undefined}
              style={
                medidas
                  ? {
                      width:
                        'calc(min(' +
                        medidas.ancho +
                        'px, 100cqw, var(--editor-alto) * ' +
                        medidas.ancho / medidas.alto +
                        ') * ' +
                        zoom +
                        ')'
                    }
                  : undefined
              }
            >
              <img
                src={url(imagen)}
                alt={pedidoEnIdioma(imagen)}
                draggable={false}
                decoding="async"
                onLoad={({ currentTarget: img }) => {
                  if (img.naturalWidth && img.naturalHeight)
                    setMedidas({ ancho: img.naturalWidth, alto: img.naturalHeight })
                }}
              />
              {comparar && (
                <div className="editor-imagen-comparacion" style={{ '--division': division + '%' } as CSSProperties}>
                  <div className="editor-imagen-antes">
                    <img src={url(inicial)} alt={t.imagenOriginal} draggable={false} decoding="async" />
                  </div>
                  <span className="editor-imagen-guia-comparacion" aria-hidden="true" />
                </div>
              )}
              <div hidden={comparar}>
                <LienzoZonas
                  key={herramienta + imagen.id}
                  className="editor-imagen-capa"
                  herramienta={herramienta}
                  etiqueta={t.dibujaZona}
                  habilitado={marcas.length < LIMITE_MARCAS && !bloqueado && !comparar}
                  onZona={(puntos) =>
                    setMarcas((previas) => [...previas, marcaDeTrazo(puntos, herramienta)].slice(0, LIMITE_MARCAS))
                  }
                >
                  {marcas.map((m, i) => (
                    <polygon
                      key={i}
                      data-herramienta={m.herramienta}
                      points={puntosSvg(m.contorno)}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </LienzoZonas>
                {marcas.map((m, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className="editor-imagen-marca"
                    data-herramienta={m.herramienta}
                    style={{ left: `${m.x}%`, top: `${m.y}%` }}
                  >
                    {i + 1}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="editor-imagen-zonas">
            {comparar ? (
              <div className="editor-imagen-control-comparacion">
                <span>{t.original}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={division}
                  aria-label={t.division}
                  aria-valuetext={t.divisionValor(division)}
                  onChange={(e) => setDivision(e.currentTarget.valueAsNumber)}
                />
                <span>{t.edicion}</span>
              </div>
            ) : (
              <>
                <div className="editor-imagen-estado-zonas">
                  <span>{moverLienzo ? t.arrastraLienzo : t.ayudas[herramienta]}</span>
                  <span aria-live="polite">{marcas.length ? t.zonasMarcadas(marcas.length, LIMITE_MARCAS) : ''}</span>
                </div>
                {marcas.length > 0 && (
                  <>
                    <div className="editor-imagen-lista-marcas">
                      {marcas.map((m, i) => (
                        <button
                          key={i}
                          type="button"
                          className="boton editor-imagen-boton"
                          data-herramienta={m.herramienta}
                          disabled={bloqueado}
                          onClick={() => setMarcas((previas) => previas.filter((_, j) => i !== j))}
                          aria-label={t.eliminarMarca(i + 1, HERRAMIENTAS_IMAGEN[m.herramienta].nombre)}
                        >
                          {i + 1} · {HERRAMIENTAS_IMAGEN[m.herramienta].nombre}
                          <Icono de="cerrar" />
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </section>
        <section className="editor-imagen-chat estudio-chat" aria-label={t.chatDeEdicion}>
          <header className="editor-imagen-chat-cabecera">
            <span className="editor-imagen-chat-icono">
              <Icono de="hilo" />
            </span>
            <h2>{t.chatDeEdicion}</h2>
            <span className="editor-imagen-chat-modelo" title={nombreModeloEdicion}>
              <Logo de={proveedorImagen === 'codex' ? 'codex' : 'flow'} chico />
              <span>{nombreModeloEdicion}</span>
            </span>
          </header>
          <div
            className="timeline editor-imagen-historial"
            data-scroll-chat
            ref={historial}
            onScroll={({ currentTarget: panel }) => {
              seguirChat.current = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 56
            }}
          >
            <div className="timeline-inner">
              <div className="editor-imagen-origen assistant">
                <div>
                  <Icono de="imagen" />
                  <strong>{t.imagenDePartida}</strong>
                  {inicial.id !== imagen.id && (
                    <button className="ghost" type="button" onClick={() => abrir(inicial)}>
                      {t.abrirOriginal}
                    </button>
                  )}
                </div>
                <p>{pedidoEnIdioma(inicial)}</p>
                {inicial.promptPreparado && <VerPrompt texto={inicial.promptPreparado} />}
              </div>
              {versiones.map((v, i) => (
                <TurnoEdicion
                  key={v.id}
                  version={v}
                  url={url(v)}
                  actual={imagen.id === v.id}
                  reciente={i === versiones.length - 1}
                  abrir={() => abrir(v)}
                />
              ))}
              {enviando && (
                <article className="editor-imagen-turno" data-reciente>
                  <div className="user-msg">
                    <div className="bubble">{pedidoEnIdioma(enviando)}</div>
                  </div>
                  <div className="editor-imagen-paso">
                    <div role="status">
                      <span className="spinner" aria-hidden="true" />
                      {t.enviando}
                    </div>
                  </div>
                </article>
              )}
            </div>
          </div>
          <div className="session-composer editor-imagen-compositor">
            {ajustesElegidos.length > 0 && (
              <div className="editor-imagen-ajustes" aria-label={t.ajustesDeEdicion} role="group">
                {ajustesElegidos.map(({ id, icono }) => (
                  <button
                    key={id}
                    type="button"
                    className="editor-imagen-referencia"
                    disabled={bloqueado}
                    aria-label={t.quitarAjuste(nombreDeAjuste(id))}
                    onClick={() => setAjustes((actuales) => actuales.filter((ajuste) => ajuste !== id))}
                  >
                    <Icono de={icono} />
                    {nombreDeAjuste(id)}
                    <Icono de="cerrar" />
                  </button>
                ))}
              </div>
            )}
            <form
              className="composer editor-imagen-prompt"
              data-proveedor={proveedorImagen}
              onSubmit={(e) => {
                e.preventDefault()
                void enviar()
              }}
            >
              <textarea
                ref={campo}
                aria-label={t.describeElCambio}
                rows={2}
                value={dictado.visible}
                readOnly={dictado.activo || ocupado}
                maxLength={4000}
                onChange={(e) => dictado.setTexto(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    if (puedeEnviar) e.currentTarget.form?.requestSubmit()
                  }
                }}
                placeholder={t.pideUnCambio}
              />
              <div className="composer-bar">
                <div className="editor-imagen-selectores">
                  <div
                    className="imagen-selector editor-imagen-orquestador"
                    data-proveedor={modeloPrompt ? proveedorDe(modeloPrompt.id) : undefined}
                  >
                    <Picker
                      flotante
                      buscar
                      value={modeloPrompt?.id ?? ''}
                      onChange={setOrquestador}
                      label={t.promptCon(modeloPrompt?.label ?? t.directo)}
                      groups={gruposPrompt}
                    />
                  </div>
                  <Picker
                    flotante
                    className="imagen-selector editor-imagen-modelo"
                    value={modelo}
                    label={nombreModeloEdicion}
                    onChange={setModelo}
                    disabled={!hayChatGPT && !hayFlow}
                    groups={gruposImagen.filter((g) => (g.proveedor === 'codex' ? hayChatGPT : hayFlow))}
                  />
                </div>
                <div className="imagen-enviar">
                  <Dictado {...dictado.eventos} />
                  <button className="send" type="submit" aria-label={t.enviarEdicion} disabled={!puedeEnviar}>
                    <Icono de="flechaArriba" />
                  </button>
                </div>
              </div>
            </form>
            {modelo !== IMAGEN_CHATGPT && hayFlow && !derechos && <a href="#/opciones/flow">{t.activaReferencias}</a>}
            {error && (
              <p className="bad" role="alert">
                {error}
              </p>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}
