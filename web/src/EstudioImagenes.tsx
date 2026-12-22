import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { mensaje } from '../../shared/errores.ts'
import {
  ESTILOS_IMAGEN,
  MODELO_RECORTE,
  MODELO_SUBIDA,
  PASOS_IMAGEN,
  type AjusteEdicionImagen,
  type EstiloImagen,
  type ImagenEstudio,
  type MarcaImagen,
  type PasoImagen
} from '../../shared/estilos-imagen'
import { FORMATOS_IMAGEN, IMAGEN_CHATGPT, MODELOS_IMAGEN } from '../../shared/flow'
import { proveedorDe } from '../../shared/providers'
import type { Card, Model, SessionMeta } from '../../shared/types'
import { api } from './api'
import { gruposModelos, Picker } from './Composer'
import { Confirm } from './Confirm'
import { Dictado } from './Dictado'
import { EditorImagen } from './EditorImagen'
import { Icono } from './Iconos'
import { MisImagenes, TamanoCeldas } from './MisImagenes'
import { PasarVideo } from './PasarVideo'
import { toast } from './Toast'
import './EstudioImagenes.css'

/**
 * «Imágenes» (`#/imagenes`, `server/flow/index.ts` → `/api/flow/estudio`): pides una imagen sin abrir un chat, con un
 * estilo, un modelo (los de Google Flow, con tus cuentas de Opciones, o ChatGPT) y un formato. Con «Prompt» y un modelo,
 * un agente escribe antes el pedido. Las hechas quedan en la galería; «Editar» abre el editor (`EditorImagen.tsx`,
 * `#/imagenes/editar/<id>`).
 *
 * Arriba, una fila compacta con el título, el total (las del estudio y las de los chats) y «Subir imagen»; con la
 * biblioteca vacía, la portada con sus dos botones (`estudio-imagenes-cabecera.ts`). El compositor queda fijo arriba y,
 * al bajar, se pliega a una línea; se abre de nuevo al enfocarlo o al volver arriba del todo.
 */
import { MetadatosImagen } from './MetadatosImagen'
import './EstudioCreacion.css'
import { subirRuta } from './archivos'
import { CELDA_PX, formaDeFormato, guardarTamano, leerTamano, NOMBRE_FORMA } from './estudio-imagenes-tamano'
import { bibliotecaVacia, plegarCompositor, textoImagenes, totalBiblioteca } from './estudio-imagenes-cabecera'

const RUTA = '/api/flow/estudio'
/**
 * Cuántas se piden al servidor de una vez, y cuántas más enseña «Mostrar más». Un botón y no un scroll infinito: debajo
 * está la sección de las imágenes de los chats, que un scroll sin fin dejaría siempre más lejos.
 */
const PAGINA = 60
const MAS = 24
type Pedido = ImagenEstudio & { estado: string; error?: string; paso?: PasoImagen }
type Estado = {
  /** Las que ya llegaron, página tras página, de la más nueva a la más vieja. */
  imagenes: ImagenEstudio[]
  /** Todas las terminadas, también las que aún no se piden. */
  total: number
  /** Desde dónde sigue la página siguiente; `null` si ya llegaron todas. */
  siguiente: string | null
  pedidos: Pedido[]
  imagen?: ImagenEstudio | null
  conectado: boolean
  chatgpt?: boolean
  recorte?: boolean
  derechos?: boolean
}
const activo = (p: Pedido) => p.estado === 'en-fila' || p.estado === 'generando' || p.estado === 'preparando'
function avisoDeImagen(error: string) {
  if (!/actividad inusual|unusual activity|limitó temporalmente/i.test(error)) return null
  const hora = /(?:después de las|desde las)\s+(\d{1,2}:\d{2}(?:\s*[ap]\.\s*m\.)?)/i.exec(error)?.[1]
  return hora
    ? `Flow pausó la generación. Puedes volver a probar después de las ${hora}.`
    : 'Flow pausó la generación temporalmente.'
}
const nombreModelo = (id: string) =>
  id === IMAGEN_CHATGPT ? 'ChatGPT' : id === MODELO_RECORTE ? 'Recorte local' : id === MODELO_SUBIDA ? 'Subida' : id
const unirDictado = (base: string, texto: string) =>
  (base.trimEnd() + (base.trim() ? ' ' : '') + texto.trim()).slice(0, 4000)
const formatos = {
  '1:1': 'Cuadrado',
  '9:16': 'Vertical',
  '16:9': 'Horizontal',
  '4:3': 'Apaisado',
  '3:4': 'Retrato'
}
/** El sello de la celda: Cuadrada, Vertical u Horizontal, los mismos nombres que en las imágenes de los chats. */
const formaTexto = (f: string) => NOMBRE_FORMA[formaDeFormato(f)]

function VistaFormato({ formato }: { formato: string }) {
  return (
    <span className="imagen-formato-vista" data-formato={formato} aria-hidden="true">
      <span />
    </span>
  )
}
const estilos = Object.entries(ESTILOS_IMAGEN).map(([value, estilo]) => ({
  value,
  label: estilo.nombre,
  detalle: estilo.guia || 'Solo tu descripción'
}))

function hiloDeImagen(imagen: ImagenEstudio, estado: Estado | undefined) {
  const originales = new Map(estado?.imagenes.map((i) => [i.id, i]))
  originales.set(imagen.id, imagen)
  let inicial = imagen
  const visitadas = new Set([imagen.id])
  while (inicial.origen && !visitadas.has(inicial.origen)) {
    const anterior = originales.get(inicial.origen)
    if (!anterior) break
    inicial = anterior
    visitadas.add(inicial.id)
  }
  const hijas = new Map<string, ImagenEstudio[]>()
  for (const i of [...originales.values(), ...(estado?.pedidos.filter((p) => !originales.has(p.id)) ?? [])]) {
    if (!i.origen) continue
    const grupo = hijas.get(i.origen)
    if (grupo) grupo.push(i)
    else hijas.set(i.origen, [i])
  }
  const versiones = new Map([[inicial.id, inicial]])
  for (const i of versiones.values()) {
    for (const hija of hijas.get(i.id) ?? []) {
      if (!versiones.has(hija.id)) versiones.set(hija.id, hija)
    }
  }
  versiones.delete(inicial.id)
  return { inicial, versiones: [...versiones.values()].sort((a, b) => a.creada - b.creada) }
}

/**
 * La primera página recién leída, con las más viejas que ya habían llegado con «Mostrar más»: refrescar la galería no
 * la recorta.
 */
function conLasCargadas(anterior: Estado | undefined, nuevo: Estado): Estado {
  const ultima = nuevo.imagenes.at(-1)?.id
  const viejas = nuevo.siguiente && ultima ? (anterior?.imagenes ?? []).filter((i) => i.id < ultima) : []
  if (!viejas.length) return nuevo
  return { ...nuevo, imagenes: [...nuevo.imagenes, ...viejas], siguiente: anterior?.siguiente ?? null }
}

/**
 * La miniatura de una imagen de la galería (`?mini`, un WebP pequeño): el navegador la pide al acercarse a la vista y la
 * decodifica aparte. Hasta que llega se ve la celda con el icono, del mismo tamaño, sin saltos; si falla, va la entera.
 */
function Miniatura({ src }: { src: string }) {
  const [entera, setEntera] = useState(false)
  const [lista, setLista] = useState(false)
  return (
    <>
      <img
        className="imagen-mini"
        src={entera ? src : `${src}?mini`}
        alt=""
        loading="lazy"
        decoding="async"
        data-lista={lista || undefined}
        onLoad={() => setLista(true)}
        onError={() => setEntera(true)}
      />
      {!lista && <Icono de="imagen" />}
    </>
  )
}

export function EstudioImagenes({
  models,
  imagenId,
  abrir,
  cards,
  sessions
}: {
  models: Model[]
  imagenId?: string
  abrir(id: string): void
  cards: Card[]
  sessions: SessionMeta[]
}) {
  const [estado, setEstado] = useState<Estado>()
  const [actualizar, setActualizar] = useState(0)
  const [estilo, setEstilo] = useState<EstiloImagen>('realista')
  const [modelo, setModelo] = useState(MODELOS_IMAGEN[0])
  const [formato, setFormato] = useState('1:1')
  const [orquestador, setOrquestador] = useState('')
  const [prompt, setPrompt] = useState('')
  const [dictando, setDictando] = useState(false)
  const [parcial, setParcial] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [consulta, setConsulta] = useState<{ imagenId?: string; error?: string }>()
  const [limiteGaleria, setLimiteGaleria] = useState(12)
  // El tamaño de las celdas de las dos secciones (`--celda`), recordado en esta computadora.
  const [tamano, setTamano] = useState(leerTamano)
  const [cargandoMas, setCargandoMas] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const entradaSubida = useRef<HTMLInputElement>(null)
  const imagenesGaleria = estado?.imagenes.slice(0, limiteGaleria) ?? []
  const [borrando, setBorrando] = useState<string>()
  const [porBorrar, setPorBorrar] = useState<ImagenEstudio>()
  // Las que ya se pasaron a video para las redes en esta visita (`<slug>-video.mp4` en `data/imagenes/videos/`): quedan
  // en «Mis videos» para programarlas.
  const [videosHechos, setVideosHechos] = useState<ReadonlySet<string>>(new Set())
  const [pasandoVideo, setPasandoVideo] = useState<string>()
  const [falloVideo, setFalloVideo] = useState('')
  const campo = useRef<HTMLTextAreaElement>(null)
  const galeria = useRef<HTMLElement>(null)
  const cabecera = useRef<HTMLElement>(null)
  const flotante = useRef<HTMLDivElement>(null)
  const desplazamiento = useRef(0)
  // Las imágenes de los chats (`MisImagenes`), para el total; `undefined` mientras se buscan.
  const [chats, setChats] = useState<number>()
  // Plegado por el scroll; `abierto`, desplegado otra vez porque se enfocó su campo.
  const [plegado, setPlegado] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const total = totalBiblioteca(estado?.total, chats)
  const vacia = bibliotecaVacia({ estudio: estado?.total, pedidos: estado?.pedidos.length ?? 0, chats })
  const esChatGPT = modelo === IMAGEN_CHATGPT
  const faltaFlow = !!estado && !esChatGPT && !estado.conectado
  const disponible = esChatGPT ? estado?.chatgpt : estado?.conectado
  const modeloPrompt = models.find((m) => m.id === orquestador)
  const puedeGenerar = !dictando && !enviando && !!prompt.trim() && !!disponible

  useEffect(() => {
    let vigente = true
    let leyendo = false
    let reloj: ReturnType<typeof setTimeout>
    async function leer() {
      if (leyendo || document.hidden) return
      leyendo = true
      try {
        const nuevo = await api<Estado>(
          `${RUTA}?n=${PAGINA}${imagenId ? `&imagen=${encodeURIComponent(imagenId)}` : ''}`
        )
        if (!vigente) return
        setEstado((anterior) => conLasCargadas(anterior, nuevo))
        setConsulta({ imagenId })
        if (nuevo.pedidos.some(activo) && !document.hidden) reloj = setTimeout(leer, 2500)
      } catch (e) {
        if (!vigente) return
        const mensaje = (e as Error).message
        if (!imagenId) setError(mensaje)
        setConsulta({ imagenId, error: mensaje })
        if (!document.hidden) reloj = setTimeout(leer, 5000)
      } finally {
        leyendo = false
      }
    }
    void leer()
    const alVolver = () => {
      clearTimeout(reloj)
      if (!document.hidden) void leer()
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vigente = false
      clearTimeout(reloj)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [actualizar, imagenId])

  useLayoutEffect(() => {
    if (!imagenId) galeria.current?.scrollTo({ top: desplazamiento.current })
  }, [imagenId])

  // El compositor se pliega cuando el scroll deja atrás la cabecera, y vuelve a abrirse arriba del todo. Una vez por
  // cuadro, no por cada evento.
  useEffect(() => {
    const pagina = galeria.current
    if (imagenId || !pagina) return
    let cuadro = 0
    const medir = () => {
      cuadro = 0
      const fin = cabecera.current
        ? cabecera.current.getBoundingClientRect().bottom - pagina.getBoundingClientRect().top + pagina.scrollTop
        : 0
      setPlegado((antes) => plegarCompositor(antes, pagina.scrollTop, fin))
    }
    const alMover = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir)
    }
    pagina.addEventListener('scroll', alMover, { passive: true })
    medir()
    return () => {
      pagina.removeEventListener('scroll', alMover)
      cancelAnimationFrame(cuadro)
    }
  }, [imagenId])

  // El foco nunca queda debajo del compositor fijo: la página reserva su alto arriba (`scroll-padding-top`).
  useEffect(() => {
    const pagina = galeria.current
    const fijo = flotante.current
    if (imagenId || !pagina || !fijo) return
    const observador = new ResizeObserver(() => pagina.style.setProperty('--alto-compositor', `${fijo.offsetHeight}px`))
    observador.observe(fijo)
    return () => observador.disconnect()
  }, [imagenId])

  const crear = async () => {
    if (!puedeGenerar) return
    setError('')
    setEnviando(true)
    try {
      const nuevo = await api<Pedido>(RUTA, { prompt, estilo, modelo, formato, orquestador: modeloPrompt?.id })
      setEstado(
        (anterior) =>
          anterior && { ...anterior, pedidos: [...anterior.pedidos.filter((p) => p.id !== nuevo.id), nuevo] }
      )
      setPrompt((actual) => (actual === prompt ? '' : actual))
      setActualizar((n) => n + 1)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  const url = (imagen: ImagenEstudio) => `${RUTA}/${imagen.id}`
  // Enseña unas más y, si no habían llegado, pide la página siguiente desde la última que llegó.
  const mostrarMas = async () => {
    const limite = limiteGaleria + MAS
    setLimiteGaleria(limite)
    const cursor = estado?.siguiente
    if (!estado || !cursor || limite <= estado.imagenes.length) return
    setCargandoMas(true)
    try {
      const pagina = await api<Estado>(`${RUTA}?antes=${encodeURIComponent(cursor)}&n=${PAGINA}`)
      setEstado(
        (anterior) =>
          anterior &&
          (anterior.siguiente === cursor
            ? {
                ...anterior,
                imagenes: [...anterior.imagenes, ...pagina.imagenes.filter((i) => i.id < cursor)],
                total: pagina.total,
                siguiente: pagina.siguiente
              }
            : anterior)
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setCargandoMas(false)
    }
  }
  const editar = async (
    origen: ImagenEstudio,
    prompt: string,
    modelo: string,
    marcas: MarcaImagen[],
    orquestador?: string,
    ajustesEdicion?: AjusteEdicionImagen[]
  ) => {
    const nuevo = await api<Pedido>(RUTA, {
      prompt,
      modelo,
      marcas,
      orquestador,
      ajustesEdicion,
      origen: origen.id,
      formato: origen.formato,
      estilo: origen.estilo
    })
    setEstado(
      (anterior) => anterior && { ...anterior, pedidos: [...anterior.pedidos.filter((p) => p.id !== nuevo.id), nuevo] }
    )
    setActualizar((n) => n + 1)
  }
  // Sube una imagen propia y la abre en el editor, donde se edita con IA como cualquier otra de la galería.
  const subirImagen = async (archivo: File) => {
    setError('')
    setSubiendo(true)
    try {
      const nombre = archivo.name || 'imagen.png'
      const path = await subirRuta(archivo, nombre)
      const subida = await api<ImagenEstudio>(`${RUTA}/subir`, { ruta: path })
      setActualizar((n) => n + 1)
      abrir(subida.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSubiendo(false)
    }
  }
  const borrar = async (imagen: ImagenEstudio, terminada = false) => {
    if (borrando) return
    setBorrando(imagen.id)
    setError('')
    try {
      await api(`${url(imagen)}/borrar`, {})
      setEstado(
        (anterior) =>
          anterior && {
            ...anterior,
            imagenes: anterior.imagenes.filter((i) => i.id !== imagen.id),
            total: anterior.total - (anterior.imagenes.some((i) => i.id === imagen.id) ? 1 : 0),
            pedidos: anterior.pedidos.filter((i) => i.id !== imagen.id)
          }
      )
    } catch (e) {
      if (terminada) throw e
      setError((e as Error).message)
    } finally {
      setBorrando(undefined)
      setActualizar((n) => n + 1)
    }
  }
  const reutilizar = (imagen: ImagenEstudio) => {
    if (dictando) return
    setPrompt(imagen.prompt)
    setEstilo(imagen.estilo)
    if (imagen.modelo !== MODELO_RECORTE && imagen.modelo !== MODELO_SUBIDA) setModelo(imagen.modelo)
    setFormato(imagen.formato)
    setOrquestador(imagen.orquestador ?? '')
    setError('')
    campo.current?.focus()
  }
  // La imagen se vuelve un video con acercamiento suave y aparece en «Mis videos», lista para las redes. Antes se
  // eligen duración y música; la galería muestra su movimiento y deja escuchar la música.
  const [musicaDe, setMusicaDe] = useState<ImagenEstudio | null>(null)
  const pasarVideo = async (opcion: {
    conMusica: boolean
    segundos: number
    volumen?: number
    pista?: string
    modo?: number
  }) => {
    const imagen = musicaDe
    if (!imagen) return
    setPasandoVideo(imagen.id)
    setFalloVideo('')
    try {
      await api<{ ok: boolean; video: string }>(`${RUTA}/video`, {
        id: imagen.id,
        musica: opcion.conMusica,
        pista: opcion.pista,
        segundos: opcion.segundos,
        volumen: opcion.volumen,
        modo: opcion.modo
      })
      setVideosHechos((s) => new Set(s).add(imagen.id))
      toast.success('Imagen pasada a video', { descripcion: 'Ya está en «Mis videos» para programarla en tus redes.' })
      dispatchEvent(new Event('hermit-videos'))
    } catch (e) {
      const texto = mensaje(e, 'No pude pasar la imagen a video.')
      setFalloVideo(texto)
      toast.error(texto)
    } finally {
      setPasandoVideo(undefined)
    }
  }

  if (imagenId) {
    const imagen = estado?.imagen?.id === imagenId ? estado.imagen : estado?.imagenes.find((i) => i.id === imagenId)
    if (!imagen)
      return (
        <section className="estudio-imagenes">
          <a className="editor-imagen-volver" href="#/imagenes">
            <Icono de="izquierda" />
            Volver a Imágenes
          </a>
          <p role="status">
            {consulta?.imagenId === imagenId
              ? consulta.error || 'Esta imagen ya no está disponible.'
              : 'Abriendo imagen…'}
          </p>
        </section>
      )
    return (
      <EditorImagen
        key={imagen.id}
        imagen={imagen}
        url={url}
        models={models}
        {...hiloDeImagen(imagen, estado)}
        hayFlow={!!estado?.conectado}
        derechos={!!estado?.derechos}
        hayChatGPT={!!estado?.chatgpt}
        hayRecorte={!!estado?.recorte}
        abrir={(version) => abrir(version.id)}
        editar={(prompt, modelo, marcas, orquestador, ajustesEdicion) =>
          editar(imagen, prompt, modelo, marcas, orquestador, ajustesEdicion)
        }
      />
    )
  }

  const subir = () => entradaSubida.current?.click()
  const abrirEditor = (id: string) => {
    desplazamiento.current = galeria.current?.scrollTop ?? 0
    setDictando(false)
    setParcial('')
    abrir(id)
  }
  return (
    <section ref={galeria} className="estudio-imagenes" style={{ '--celda': `${CELDA_PX[tamano]}px` } as CSSProperties}>
      <input
        ref={entradaSubida}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        aria-label="Imagen para editar"
        onChange={(e) => {
          const archivo = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (archivo) void subirImagen(archivo)
        }}
      />
      {vacia ? (
        <header ref={cabecera} className="creacion-portada">
          <img
            className="creacion-portada-fondo"
            src="/estudio-imagenes-2.webp"
            alt=""
            width={1440}
            height={803}
            fetchPriority="high"
            decoding="async"
          />
          <span className="creacion-portada-icono" aria-hidden="true">
            <Icono de="imagen" />
          </span>
          <h1>Imágenes</h1>
          <p>Describe la imagen que quieres o sube una tuya para editarla.</p>
          <div className="creacion-portada-acciones">
            <button type="button" className="primary" onClick={() => campo.current?.focus()}>
              Describe una imagen
            </button>
            <button type="button" className="imagenes-subir" disabled={subiendo || dictando} onClick={subir}>
              <Icono de="importar" />
              {subiendo ? 'Subiendo…' : 'Subir imagen'}
            </button>
          </div>
        </header>
      ) : (
        <header ref={cabecera} className="imagenes-cabecera">
          <Icono de="imagen" />
          <h1>Imágenes</h1>
          {total !== undefined && <span className="muted">{textoImagenes(total)}</span>}
          <button type="button" className="imagenes-subir" disabled={subiendo || dictando} onClick={subir}>
            <Icono de="importar" />
            {subiendo ? 'Subiendo…' : 'Subir imagen'}
          </button>
        </header>
      )}
      <div ref={flotante} className="creacion-flotante" data-plegado={(plegado && !abierto) || undefined}>
        <form
          className="composer imagen-formulario"
          onFocus={(e) => {
            if (campo.current?.contains(e.target)) setAbierto(true)
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierto(false)
          }}
          onSubmit={(e) => {
            e.preventDefault()
            void crear()
          }}
        >
          <textarea
            ref={campo}
            aria-label="Describe la imagen"
            required
            maxLength={4000}
            rows={1}
            readOnly={dictando}
            value={parcial ? unirDictado(prompt, parcial) : prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="¿Qué imagen quieres crear?"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault()
                e.currentTarget.form?.requestSubmit()
              }
            }}
          />
          <div className="composer-bar imagen-controles">
            <div className="imagen-selector imagen-selector-estilo" data-elegido={estilo !== 'realista' || undefined}>
              <Picker
                flotante
                menuClassName="imagen-menu-estilos"
                menuWidth={340}
                value={estilo}
                onChange={(id) => setEstilo(id as EstiloImagen)}
                label={
                  <>
                    <span className="imagen-selector-nombre">Estilo:</span>
                    {ESTILOS_IMAGEN[estilo].nombre}
                  </>
                }
                groups={[{ label: 'Estilo visual', options: estilos }]}
              />
            </div>
            <div
              className="imagen-selector"
              data-proveedor={modeloPrompt ? proveedorDe(modeloPrompt.id) : undefined}
              data-elegido={!!modeloPrompt || undefined}
            >
              <Picker
                flotante
                buscar
                titulo="Con un modelo, un agente escribe el pedido antes de generar; «Directo» manda lo que escribiste"
                value={modeloPrompt?.id ?? ''}
                onChange={setOrquestador}
                label={
                  <>
                    <span className="imagen-selector-nombre">Prompt:</span>
                    {modeloPrompt?.label ?? 'Directo'}
                  </>
                }
                groups={[
                  { label: 'Directo', options: [{ value: '', label: 'Mi descripción' }] },
                  ...gruposModelos(models)
                ]}
              />
            </div>
            <div
              className="imagen-selector"
              data-proveedor={esChatGPT ? 'codex' : 'gemini'}
              data-elegido={modelo !== MODELOS_IMAGEN[0] || undefined}
            >
              <Picker
                flotante
                value={modelo}
                onChange={setModelo}
                label={
                  <>
                    <span className="imagen-selector-nombre">Imágenes:</span>
                    {nombreModelo(modelo)}
                  </>
                }
                groups={[
                  { label: 'ChatGPT', options: [{ value: IMAGEN_CHATGPT, label: 'ChatGPT', logo: 'codex' }] },
                  {
                    label: 'Google Flow · 0 créditos',
                    options: MODELOS_IMAGEN.map((m) => ({ value: m, label: m, logo: 'flow' }))
                  }
                ]}
              />
            </div>
            <div className="imagen-selector" data-elegido={formato !== '1:1' || undefined}>
              <Picker
                flotante
                value={formato}
                label={
                  <>
                    <VistaFormato formato={formato} />
                    {formato}
                  </>
                }
                onChange={setFormato}
                groups={[
                  {
                    label: 'Formato de imagen',
                    options: Object.entries(formatos)
                      .filter(([f]) => Object.hasOwn(FORMATOS_IMAGEN, f))
                      .map(([f, nombre]) => ({
                        value: f,
                        label: (
                          <span className="imagen-formato-opcion">
                            <VistaFormato formato={f} />
                            {nombre}
                          </span>
                        ),
                        detalle: f
                      }))
                  }
                ]}
              />
            </div>
            <button
              type="button"
              className="imagen-desplegar"
              aria-label="Elegir estilo, modelo y formato"
              title="Elegir estilo, modelo y formato"
              onClick={() => campo.current?.focus({ preventScroll: true })}
            >
              <Icono de="ajustes" />
            </button>
            <div className="imagen-enviar">
              <Dictado
                onActivo={setDictando}
                onFin={() => setParcial('')}
                onTexto={(texto, final) => {
                  if (final) {
                    setPrompt((actual) => unirDictado(actual, texto))
                    setParcial('')
                  } else setParcial(texto)
                }}
              />
              <button
                className="send"
                type="submit"
                disabled={!puedeGenerar}
                title="Generar imagen (Ctrl + Enter)"
                aria-label="Generar imagen"
              >
                <Icono de="flechaArriba" />
              </button>
            </div>
          </div>
          {(faltaFlow || esChatGPT || error) && (
            <div className="imagen-estado">
              {faltaFlow && <a href="#/opciones/flow">Conectar Google Flow en Opciones</a>}
              {esChatGPT && (
                <p>
                  Usa tu cuenta de <a href="#/opciones/agentes">ChatGPT en Hermit</a>. La proporción se pide al modelo y
                  puede variar.
                </p>
              )}
              {error && (
                <p className="bad" role="alert">
                  {error}
                </p>
              )}
              {falloVideo && (
                <p className="bad" role="alert">
                  {falloVideo}
                </p>
              )}
            </div>
          )}
        </form>
      </div>
      <section aria-label="Galería de imágenes" hidden={vacia}>
        <header className="galeria-head">
          <div>
            <h2>Del estudio</h2>
            <p className="muted">
              {estado
                ? `${textoImagenes(estado.total + estado.pedidos.length)}, de la más nueva a la más vieja.`
                : 'Buscando tus imágenes…'}
            </p>
          </div>
          <div className="galeria-acciones">
            <TamanoCeldas
              tamano={tamano}
              onCambio={(t) => {
                setTamano(t)
                guardarTamano(t)
              }}
            />
          </div>
        </header>
        {estado && !estado.imagenes.length && !estado.pedidos.length && (
          <div className="imagen-galeria-vacia">
            <Icono de="imagen" />
            <p>Tus imágenes generadas aparecerán aquí.</p>
          </div>
        )}
        <div className="imagen-galeria">
          {[...(estado?.pedidos ?? [])].reverse().map((imagen) => (
            <article key={imagen.id} className="imagen-celda">
              <div
                className="imagen-celda-marco imagen-cargando"
                data-estado={imagen.estado}
                role={activo(imagen) ? 'status' : undefined}
              >
                {activo(imagen) ? <span className="imagen-matriz" aria-hidden="true" /> : <Icono de="imagen" />}
                <span className="imagen-cargando-etapa">
                  {imagen.estado === 'error'
                    ? 'No se pudo generar'
                    : imagen.estado === 'en-fila'
                      ? 'En cola'
                      : imagen.paso
                        ? PASOS_IMAGEN[imagen.paso]
                        : 'Generando la imagen…'}
                </span>
                {(imagen.estado === 'error' || imagen.estado === 'en-fila') && (
                  <div className="imagen-herramientas fija" role="toolbar" aria-label="Acciones del pedido">
                    {imagen.estado === 'error' && (
                      <button
                        type="button"
                        disabled={dictando}
                        aria-label="Reutilizar prompt"
                        title="Reutilizar prompt"
                        onClick={() => reutilizar(imagen)}
                      >
                        <Icono de="recargar" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!!borrando}
                      aria-label={imagen.estado === 'en-fila' ? 'Cancelar pedido' : 'Quitar aviso'}
                      title={imagen.estado === 'en-fila' ? 'Cancelar pedido' : 'Quitar aviso'}
                      onClick={() => void borrar(imagen)}
                    >
                      <Icono de="cerrar" />
                    </button>
                  </div>
                )}
              </div>
              <div className="imagen-celda-pie">
                <span className="imagen-celda-titulo" title={imagen.prompt}>
                  {imagen.prompt}
                </span>
                <small className="imagen-metadatos">{nombreModelo(imagen.modelo)}</small>
                {imagen.error &&
                  (avisoDeImagen(imagen.error) ? (
                    <p className="imagen-error">{avisoDeImagen(imagen.error)}</p>
                  ) : (
                    <details className="imagen-error-detalle">
                      <summary>Ver motivo</summary>
                      <p className="imagen-error">{imagen.error}</p>
                    </details>
                  ))}
              </div>
            </article>
          ))}
          {imagenesGaleria.map((imagen) => (
            <article key={imagen.id} className="imagen-celda">
              <div className="imagen-celda-marco">
                <button
                  type="button"
                  className="imagen-celda-ver"
                  aria-label={`Ver imagen: ${imagen.prompt}`}
                  onClick={() => abrirEditor(imagen.id)}
                >
                  <Miniatura src={url(imagen)} />
                </button>
                <span className="video-forma">{formaTexto(imagen.formato)}</span>
                {pasandoVideo === imagen.id && (
                  <span className="imagen-celda-estado" role="status">
                    Pasando a video…
                  </span>
                )}
                <div className="imagen-herramientas" role="toolbar" aria-label="Acciones de la imagen">
                  <a href={url(imagen)} download aria-label="Descargar imagen" title="Descargar imagen">
                    <Icono de="descargar" />
                  </a>
                  <button
                    type="button"
                    aria-label="Editar imagen"
                    title="Editar imagen"
                    onClick={() => abrirEditor(imagen.id)}
                  >
                    <Icono de="lapiz" />
                  </button>
                  <Picker
                    flotante
                    nombre="Más acciones"
                    titulo="Más acciones"
                    label={<Icono de="puntos" />}
                    value=""
                    disabled={!!borrando}
                    groups={[
                      {
                        label: 'Imagen',
                        options: [
                          ...(videosHechos.has(imagen.id)
                            ? [{ value: 'mis-videos', label: 'Ver en Mis videos' }]
                            : pasandoVideo === imagen.id
                              ? []
                              : [{ value: 'video', label: 'Pasar a video' }]),
                          ...(!dictando ? [{ value: 'reutilizar', label: 'Reutilizar prompt' }] : []),
                          { value: 'borrar', label: 'Borrar imagen…' }
                        ]
                      }
                    ]}
                    onChange={(accion) => {
                      if (accion === 'mis-videos') location.hash = '/mis-videos/imagenes'
                      if (accion === 'video') setMusicaDe(imagen)
                      if (accion === 'reutilizar') reutilizar(imagen)
                      if (accion === 'borrar') setPorBorrar(imagen)
                    }}
                  />
                </div>
              </div>
              <div className="imagen-celda-pie">
                <span className="imagen-celda-titulo" title={imagen.prompt}>
                  {imagen.prompt}
                </span>
                <MetadatosImagen imagen={imagen} quien={nombreModelo(imagen.modelo)} corta />
              </div>
            </article>
          ))}
        </div>
        {!!estado && (estado.imagenes.length > limiteGaleria || !!estado.siguiente) && (
          <button
            className="boton imagen-mostrar-mas"
            type="button"
            disabled={cargandoMas}
            onClick={() => void mostrarMas()}
          >
            {cargandoMas ? 'Cargando…' : 'Mostrar más imágenes'}
          </button>
        )}
      </section>
      {/* «Mis imágenes» completa: las de las skills dentro de los chats, con sus filtros y su ficha. La del estudio
        queda arriba, en «Del estudio». */}
      <MisImagenes cards={cards} sessions={sessions} ocultarVacia titulo="De estilo de imágenes" onCuenta={setChats} />
      {porBorrar && (
        <Confirm
          title="¿Borrar esta imagen?"
          action="Borrar imagen"
          danger
          enfocarCancelar
          onConfirm={() => borrar(porBorrar, true)}
          onClose={() => setPorBorrar(undefined)}
        >
          Se eliminará de tu galería.
        </Confirm>
      )}
      {musicaDe && (
        <PasarVideo
          key={musicaDe.id}
          titulo="Pasar a video"
          muestra={{ src: url(musicaDe), nombre: `${musicaDe.id}.jpg` }}
          audio={(seg) => `${RUTA}/musica?id=${encodeURIComponent(musicaDe.id)}&seg=${seg}`}
          onConfirm={pasarVideo}
          onClose={() => setMusicaDe(null)}
        />
      )}
    </section>
  )
}
