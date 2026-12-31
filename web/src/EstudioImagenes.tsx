import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ESTILOS_IMAGEN,
  MODELO_RECORTE,
  MODELO_SUBIDA,
  PASOS_IMAGEN,
  pedidoEnIdioma,
  type AjusteEdicionImagen,
  type EstiloImagen,
  type ImagenEstudio,
  type MarcaImagen,
  type PasoImagen
} from '../../shared/estilos-imagen'
import { FORMATOS_IMAGEN, IMAGEN_CHATGPT, MODELOS_IMAGEN } from '../../shared/flow'
import { proveedorDe } from '../../shared/providers'
import type { Dicho } from '../../shared/errores'
import type { Card, Model, SessionMeta } from '../../shared/types'
import { api } from './api'
import { gruposModelos, Picker } from './Composer'
import { Dictado } from './Dictado'
import { EditorImagen } from './EditorImagen'
import { Icono } from './Iconos'
import { rico, useIdioma, useTextos } from './idioma'
import { BibliotecaImagenes, type FuenteEstudio, type ImagenBiblioteca, type PuertoEditor } from './MisImagenes'
import './EstudioImagenes.css'

/**
 * «Imágenes» (`#/imagenes`, `server/flow/estudio.ts` → `/api/flow/estudio`): pides una imagen sin abrir un chat, con un
 * estilo, un modelo (los de Google Flow, con tus cuentas de Opciones, o ChatGPT) y un formato. Con «Prompt» y un modelo,
 * un agente escribe antes el pedido. Las hechas quedan en la galería; «Editar» abre el editor (`EditorImagen.tsx`,
 * `#/imagenes/editar/<id>`).
 *
 * Arriba, una fila compacta con el título, el total (las del estudio y las de los chats; con un filtro, «12 de 79») y
 * «Subir imagen»; con la biblioteca vacía, la portada con sus dos botones (`estudio-imagenes-cabecera.ts`). El
 * compositor queda fijo arriba y, al bajar, se pliega a una línea; se abre de nuevo al enfocarlo o al volver arriba del
 * todo. Debajo, la biblioteca (`MisImagenes.tsx`): las del estudio, que llegan aquí por páginas, y las de los chats en
 * una sola rejilla. La que está en el visor va en la URL (`#/imagenes/ver/<clave>`), así «atrás» lo cierra.
 *
 * El editor se dibuja en lugar de la página, que sigue montada y oculta: así la biblioteca guarda sus filtros, su
 * búsqueda y su lista, de donde el editor toma la anterior y la siguiente (← y →). Pasar a otra imagen o a otra versión
 * reemplaza la entrada del historial, y cerrarlo (Esc o la flecha de volver) vuelve atrás: al visor o a la tarjeta
 * desde donde se abrió.
 */
import './EstudioCreacion.css'
import { subirRuta } from './archivos'
import { formaDeFormato } from './estudio-imagenes-tamano'
import { bibliotecaVacia, plegarCompositor, totalBiblioteca } from './estudio-imagenes-cabecera'
import { avisoDeImagen, textoCuenta } from './biblioteca-imagenes'
import { textos } from './textos/index.ts'

const RUTA = '/api/flow/estudio'
/** Cuántas se piden al servidor de una vez; para tenerlas todas (una búsqueda, un filtro), páginas más grandes. */
const PAGINA = 60
const PAGINA_TODO = 200
/** La que está en el visor, según la URL (`#/imagenes/ver/<clave>`). */
function verDeLaUrl() {
  const m = /^#\/imagenes\/ver\/([^/]+)$/.exec(location.hash)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}
type Pedido = ImagenEstudio & Dicho & { estado: string; error?: string; paso?: PasoImagen; cancelable?: boolean }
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
/** Los que aún no empiezan: en la cola del estudio, o en la de Google Flow a la espera de una cuenta. */
const cancelable = (p: Pedido) => p.estado === 'en-fila' || !!p.cancelable
const nombreModelo = (id: string) =>
  id === IMAGEN_CHATGPT
    ? 'ChatGPT'
    : id === MODELO_RECORTE
      ? textos('imagenes').recorteLocal
      : id === MODELO_SUBIDA
        ? textos('imagenes').subida
        : id
/** Una del estudio como imagen de la biblioteca: la misma tarjeta y el mismo visor que las de los chats. */
const aBiblioteca = (i: ImagenEstudio): ImagenBiblioteca => ({
  clave: i.id,
  origen: 'estudio',
  fecha: i.creada,
  titulo: i.nombre || pedidoEnIdioma(i),
  prompt: pedidoEnIdioma(i),
  forma: formaDeFormato(i.formato),
  modelo: nombreModelo(i.modelo),
  estilo: ESTILOS_IMAGEN[i.estilo]?.nombre,
  editada: !!i.origen,
  src: `${RUTA}/${i.id}`,
  mini: `${RUTA}/${i.id}?mini`,
  archivo: `${i.id}.jpg`,
  estudio: i
})
const unirDictado = (base: string, texto: string) =>
  (base.trimEnd() + (base.trim() ? ' ' : '') + texto.trim()).slice(0, 4000)
const FORMATOS = ['1:1', '9:16', '16:9', '4:3', '3:4'] as const

function VistaFormato({ formato }: { formato: string }) {
  return (
    <span className="imagen-formato-vista" data-formato={formato} aria-hidden="true">
      <span />
    </span>
  )
}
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
  const t = useTextos('imagenes')
  const idioma = useIdioma()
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
  const [cargandoMas, setCargandoMas] = useState(false)
  // Tras un fallo al pedir una página, un respiro antes de que la biblioteca pida otra.
  const [pausa, setPausa] = useState(false)
  const pidiendo = useRef(false)
  const [subiendo, setSubiendo] = useState(false)
  const entradaSubida = useRef<HTMLInputElement>(null)
  const [borrando, setBorrando] = useState<string>()
  const campo = useRef<HTMLTextAreaElement>(null)
  const galeria = useRef<HTMLElement>(null)
  const cabecera = useRef<HTMLElement>(null)
  const flotante = useRef<HTMLDivElement>(null)
  const desplazamiento = useRef(0)
  // Las imágenes de los chats y cuántas coinciden con los filtros de la biblioteca, para el total.
  const [cuenta, setCuenta] = useState<{ chats?: number; coinciden?: number }>({})
  const chats = cuenta.chats
  // La que está en el visor: la URL manda, y «atrás» la cierra.
  const [ver, setVer] = useState(verDeLaUrl)
  const abiertoAqui = useRef(false)
  // El editor se abrió desde esta página (no por la URL): cerrarlo es volver atrás.
  const editorAbiertoAqui = useRef(false)
  // Lo que el editor le pide a la biblioteca (`PuertoEditor`): la anterior, la siguiente y las acciones de «Más».
  const puerto = useRef<PuertoEditor | null>(null)
  // «Reutilizar prompt» desde el editor: el campo se enfoca cuando la página vuelve a verse.
  const enfocarCampo = useRef(false)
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
    // Con otro idioma, los motivos de los pedidos se piden otra vez.
  }, [actualizar, imagenId, idioma])

  useLayoutEffect(() => {
    if (!imagenId) galeria.current?.scrollTo({ top: desplazamiento.current })
  }, [imagenId])
  useEffect(() => {
    if (imagenId || !enfocarCampo.current) return
    enfocarCampo.current = false
    campo.current?.focus()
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
  useEffect(() => {
    const alCambiar = () => setVer(verDeLaUrl())
    addEventListener('hashchange', alCambiar)
    return () => removeEventListener('hashchange', alCambiar)
  }, [])
  // Abrir añade una entrada al historial; pasar a otra la reemplaza; cerrar vuelve atrás si la abrió esta página.
  const verImagen = useCallback((clave: string | null, como: 'abrir' | 'cambiar' | 'cerrar') => {
    const hash = clave ? `#/imagenes/ver/${encodeURIComponent(clave)}` : '#/imagenes'
    if (como === 'abrir') {
      abiertoAqui.current = true
      location.hash = hash
    } else if (como === 'cerrar' && abiertoAqui.current) {
      abiertoAqui.current = false
      history.back()
    } else {
      history.replaceState(history.state, '', hash)
      setVer(clave)
    }
  }, [])

  const url = (imagen: ImagenEstudio) => `${RUTA}/${imagen.id}`
  // La página siguiente desde la última que llegó; `todo`, en páginas grandes. La biblioteca decide cuándo hace falta.
  const cargarMas = async (todo: boolean) => {
    const cursor = estado?.siguiente
    if (!estado || !cursor || pidiendo.current) return
    pidiendo.current = true
    setCargandoMas(true)
    try {
      const pagina = await api<Estado>(`${RUTA}?antes=${encodeURIComponent(cursor)}&n=${todo ? PAGINA_TODO : PAGINA}`)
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
      setPausa(true)
      setTimeout(() => setPausa(false), 5000)
    } finally {
      pidiendo.current = false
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
      abrirEditor(subida.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSubiendo(false)
    }
  }
  // Devuelve el token con que se deshace (`server/papelera-imagenes.ts`); un pedido sin terminar no tiene.
  const borrar = async (imagen: ImagenEstudio, terminada = false): Promise<string | undefined> => {
    if (borrando) return
    setBorrando(imagen.id)
    setError('')
    try {
      const { deshacer } = await api<{ deshacer?: string }>(`${url(imagen)}/borrar`, {})
      setEstado(
        (anterior) =>
          anterior && {
            ...anterior,
            imagenes: anterior.imagenes.filter((i) => i.id !== imagen.id),
            total: anterior.total - (anterior.imagenes.some((i) => i.id === imagen.id) ? 1 : 0),
            pedidos: anterior.pedidos.filter((i) => i.id !== imagen.id)
          }
      )
      return deshacer
    } catch (e) {
      if (terminada) throw e
      setError((e as Error).message)
    } finally {
      setBorrando(undefined)
      setActualizar((n) => n + 1)
    }
  }
  // Una que vuelve (deshacer) o cambia (renombrada): en su sitio por id. Si es más vieja que las que llegaron y faltan
  // páginas, llegará con la suya; el total cuenta las que vuelven.
  const devolver = (imagen: ImagenEstudio) =>
    setEstado((anterior) => {
      if (!anterior) return anterior
      const estaba = anterior.imagenes.some((i) => i.id === imagen.id)
      const ultima = anterior.imagenes.at(-1)?.id
      const cabe = estaba || !anterior.siguiente || !ultima || imagen.id > ultima
      const imagenes = cabe
        ? [...anterior.imagenes.filter((i) => i.id !== imagen.id), imagen].sort((a, b) => (a.id < b.id ? 1 : -1))
        : anterior.imagenes
      // La del editor (que llega aparte si es vieja) también cambia: su nombre nuevo se ve en su cabecera.
      const enEditor = anterior.imagen?.id === imagen.id ? imagen : anterior.imagen
      return { ...anterior, imagenes, imagen: enEditor, total: anterior.total + (estaba ? 0 : 1) }
    })
  const reutilizar = (imagen: ImagenEstudio) => {
    if (dictando) return
    setPrompt(pedidoEnIdioma(imagen))
    setEstilo(imagen.estilo)
    if (imagen.modelo !== MODELO_RECORTE && imagen.modelo !== MODELO_SUBIDA) setModelo(imagen.modelo)
    setFormato(imagen.formato)
    setOrquestador(imagen.orquestador ?? '')
    setError('')
    if (imagenId) enfocarCampo.current = true
    else campo.current?.focus()
  }
  const imagenes = estado?.imagenes
  // biome-ignore lint/correctness/useExhaustiveDependencies: su título, su modelo y su estilo van en el idioma de ahora.
  const delEstudio = useMemo(() => imagenes?.map(aBiblioteca), [imagenes, idioma])

  const subir = () => entradaSubida.current?.click()
  const abrirEditor = (id: string, como: 'abrir' | 'cambiar' = 'abrir') => {
    if (como === 'cambiar') {
      // A otra imagen o a otra versión sin otra entrada en el historial: cerrar vuelve a donde se abrió.
      location.replace(`#/imagenes/editar/${encodeURIComponent(id)}`)
      return
    }
    desplazamiento.current = galeria.current?.scrollTop ?? 0
    editorAbiertoAqui.current = true
    setDictando(false)
    setParcial('')
    abrir(id)
  }
  // Cierra el editor: atrás, al visor o a la tarjeta de donde se abrió; si se llegó por la URL, o con `irABiblioteca`,
  // a la biblioteca.
  const cerrarEditor = (irABiblioteca = false) => {
    if (editorAbiertoAqui.current && !irABiblioteca) history.back()
    else location.replace('#/imagenes')
    editorAbiertoAqui.current = false
  }
  const enEditor = imagenId
    ? estado?.imagen?.id === imagenId
      ? estado.imagen
      : estado?.imagenes.find((i) => i.id === imagenId)
    : undefined
  const editor = !imagenId ? null : !enEditor ? (
    <section className="estudio-imagenes">
      <a className="editor-imagen-volver" href="#/imagenes">
        <Icono de="izquierda" />
        {t.volver}
      </a>
      <p role="status">{consulta?.imagenId === imagenId ? consulta.error || t.noDisponible : t.abriendoImagen}</p>
    </section>
  ) : (
    <EditorImagen
      key={enEditor.id}
      imagen={enEditor}
      titulo={enEditor.nombre || pedidoEnIdioma(enEditor)}
      url={url}
      models={models}
      {...hiloDeImagen(enEditor, estado)}
      hayFlow={!!estado?.conectado}
      derechos={!!estado?.derechos}
      hayChatGPT={!!estado?.chatgpt}
      hayRecorte={!!estado?.recorte}
      abrir={(version) => abrirEditor(version.id, 'cambiar')}
      editar={(prompt, modelo, marcas, orquestador, ajustesEdicion) =>
        editar(enEditor, prompt, modelo, marcas, orquestador, ajustesEdicion)
      }
      acciones={() => puerto.current?.acciones(aBiblioteca(enEditor)) ?? []}
      onRenombrar={(texto) => puerto.current?.renombrar(aBiblioteca(enEditor), texto)}
      onPaso={(p) => puerto.current?.paso(enEditor.id, p)}
      onCerrar={cerrarEditor}
    />
  )
  const fuente: FuenteEstudio = {
    imagenes: delEstudio,
    total: estado?.total,
    completo: !!estado && !estado.siguiente,
    cargando: cargandoMas || pausa,
    cargarMas: (todo) => void cargarMas(todo),
    editar: abrirEditor,
    editando: imagenId,
    puerto,
    reutilizar: dictando ? undefined : reutilizar,
    borrar: (imagen) => borrar(imagen, true),
    devolver,
    pedidos: !!estado?.pedidos.length && (
      <div className="imagen-galeria imagen-pedidos">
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
                  ? t.noSeGenero
                  : imagen.estado === 'en-fila'
                    ? t.enCola
                    : imagen.paso
                      ? PASOS_IMAGEN[imagen.paso]
                      : t.generando}
              </span>
              {(imagen.estado === 'error' || cancelable(imagen)) && (
                <div className="imagen-herramientas fija" role="toolbar" aria-label={t.accionesDelPedido}>
                  {imagen.estado === 'error' && (
                    <button
                      type="button"
                      disabled={dictando}
                      aria-label={t.reutilizarPrompt}
                      title={t.reutilizarPrompt}
                      onClick={() => reutilizar(imagen)}
                    >
                      <Icono de="recargar" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!!borrando}
                    aria-label={cancelable(imagen) ? t.cancelarPedido : t.quitarAviso}
                    title={cancelable(imagen) ? t.cancelarPedido : t.quitarAviso}
                    onClick={() => void borrar(imagen)}
                  >
                    <Icono de="cerrar" />
                  </button>
                </div>
              )}
            </div>
            <div className="imagen-celda-pie">
              <span className="imagen-celda-titulo" title={pedidoEnIdioma(imagen)}>
                {pedidoEnIdioma(imagen)}
              </span>
              <small className="imagen-metadatos">{nombreModelo(imagen.modelo)}</small>
              {imagen.error &&
                (avisoDeImagen(imagen) ? (
                  <p className="imagen-error">{avisoDeImagen(imagen)}</p>
                ) : (
                  <details className="imagen-error-detalle">
                    <summary>{t.verMotivo}</summary>
                    <p className="imagen-error">{imagen.error}</p>
                  </details>
                ))}
            </div>
          </article>
        ))}
      </div>
    )
  }
  return (
    <>
      {editor}
      <section ref={galeria} className="estudio-imagenes" hidden={!!imagenId}>
        <input
          ref={entradaSubida}
          type="file"
          accept="image/png,image/jpeg"
          hidden
          aria-label={t.imagenParaEditar}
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
            <h1>{t.titulo}</h1>
            <p>{t.portada}</p>
            <div className="creacion-portada-acciones">
              <button type="button" className="primary" onClick={() => campo.current?.focus()}>
                {t.describeUna}
              </button>
              <button type="button" className="imagenes-subir" disabled={subiendo || dictando} onClick={subir}>
                <Icono de="importar" />
                {subiendo ? t.subiendo : t.subirImagen}
              </button>
            </div>
          </header>
        ) : (
          <header ref={cabecera} className="imagenes-cabecera">
            <Icono de="imagen" />
            <h1>{t.titulo}</h1>
            {total !== undefined && <span className="muted">{textoCuenta(total, cuenta.coinciden)}</span>}
            <button type="button" className="imagenes-subir" disabled={subiendo || dictando} onClick={subir}>
              <Icono de="importar" />
              {subiendo ? t.subiendo : t.subirImagen}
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
              aria-label={t.describeLa}
              required
              maxLength={4000}
              rows={1}
              readOnly={dictando}
              value={parcial ? unirDictado(prompt, parcial) : prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.queImagen}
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
                      <span className="imagen-selector-nombre">{t.estiloDosPuntos}</span>
                      {ESTILOS_IMAGEN[estilo].nombre}
                    </>
                  }
                  groups={[
                    {
                      label: t.estiloVisual,
                      options: Object.entries(ESTILOS_IMAGEN).map(([value, { nombre }]) => ({
                        value,
                        label: nombre,
                        detalle: t.estilos[value as EstiloImagen]
                      }))
                    }
                  ]}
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
                  titulo={t.promptAyuda}
                  value={modeloPrompt?.id ?? ''}
                  onChange={setOrquestador}
                  label={
                    <>
                      <span className="imagen-selector-nombre">{t.promptDosPuntos}</span>
                      {modeloPrompt?.label ?? t.directo}
                    </>
                  }
                  groups={[
                    { label: t.directo, options: [{ value: '', label: t.miDescripcion }] },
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
                      <span className="imagen-selector-nombre">{t.imagenesDosPuntos}</span>
                      {nombreModelo(modelo)}
                    </>
                  }
                  groups={[
                    { label: 'ChatGPT', options: [{ value: IMAGEN_CHATGPT, label: 'ChatGPT', logo: 'codex' }] },
                    {
                      label: t.flowGratis,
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
                      label: t.formatoDeImagen,
                      options: FORMATOS.filter((f) => Object.hasOwn(FORMATOS_IMAGEN, f)).map((f) => ({
                        value: f,
                        label: (
                          <span className="imagen-formato-opcion">
                            <VistaFormato formato={f} />
                            {t.formatos[f]}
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
                aria-label={t.elegirOpciones}
                title={t.elegirOpciones}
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
                  title={t.generarImagenTecla}
                  aria-label={t.generarImagen}
                >
                  <Icono de="flechaArriba" />
                </button>
              </div>
            </div>
            {(faltaFlow || esChatGPT || error) && (
              <div className="imagen-estado">
                {faltaFlow && <a href="#/opciones/flow">{t.conectarFlow}</a>}
                {esChatGPT && <p>{rico(t.conChatGPT, { a: (x) => <a href="#/opciones/agentes">{x}</a> })}</p>}
                {error && (
                  <p className="bad" role="alert">
                    {error}
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
        <section aria-label={t.biblioteca} data-vacia={vacia || undefined}>
          <BibliotecaImagenes
            cards={cards}
            sessions={sessions}
            estudio={fuente}
            ver={ver}
            onVer={verImagen}
            onCuenta={setCuenta}
          />
        </section>
      </section>
    </>
  )
}
