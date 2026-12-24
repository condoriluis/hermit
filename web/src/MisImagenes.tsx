import {
  type CSSProperties,
  type KeyboardEvent,
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { ImagenEstudio } from '../../shared/estilos-imagen'
import { type Card, deTipo, type ImagenHecha, type SessionMeta } from '../../shared/types'
import { api } from './api'
import { subirRuta, urlPieza } from './archivos'
import {
  alBorrar,
  alDeshacer,
  type Borrado,
  claveChat,
  conNombres,
  type FiltroOrigen,
  type Filtros,
  FILTROS_INICIALES,
  filtrando,
  filtrar,
  focoTrasBorrar,
  guardarFiltros,
  hayQueCargarTodo,
  leerFiltros,
  moverEnRejilla,
  nombreNuevo,
  type Orden,
  pedirOtraPagina,
  podarOcultas,
  SEGUNDOS_DESHACER,
  sinOcultas,
  textoBorradas,
  textoCuenta,
  type TokenBorrado,
  unir,
  vecino
} from './biblioteca-imagenes'
import { AvisoDeshacer } from './AvisoDeshacer'
import { Picker } from './Composer'
import type { FiltroForma } from './estudio-imagenes-cabecera'
import {
  CELDA_PX,
  type Forma,
  formaDe,
  guardarTamano,
  leerTamano,
  NOMBRE_FORMA,
  NOMBRE_TAMANO,
  TAMANOS_CELDA,
  type TamanoCelda
} from './estudio-imagenes-tamano'
import { Icono } from './Iconos'
import { MetadatosImagen } from './MetadatosImagen'
import { PasarVideo } from './PasarVideo'
import { Galeria, usePiezas } from './Piezas'
import { toast } from './Toast'
import { UsarEnVideo } from './UsarEnVideo'
import { type AccionImagen, CampoNombre, type DatosVisor, VisorImagen } from './VisorImagen'

/**
 * La biblioteca de Imágenes: las del estudio (`EstudioImagenes.tsx`, que la incrusta y le da sus páginas) y las de las
 * skills dentro de los chats (`GET /api/piezas`) en una sola rejilla, de la más nueva a la más vieja. Arriba, una barra
 * con la búsqueda (prompt y título), el origen, la forma, el orden y el tamaño de las celdas; los filtros y el orden se
 * recuerdan (`biblioteca-imagenes.ts`). Cada imagen es la misma tarjeta, venga de donde venga, y un clic o Intro la
 * abre en el visor (`VisorImagen.tsx`).
 *
 * Con el teclado, la rejilla es una sola parada de Tab: las flechas van por filas y columnas, Intro abre, Espacio marca,
 * «.» o la tecla de menú abren sus acciones, Supr la borra (o borra las marcadas) y Ctrl+A las marca todas. «/» lleva a
 * la búsqueda. Las marcadas pasan a video o se borran de una vez.
 *
 * Borrar no pregunta: la imagen sale de la rejilla y del visor al momento y el servidor la aparta
 * (`server/papelera-imagenes.ts`). El aviso de abajo (`AvisoDeshacer.tsx`, justo después de la rejilla con Tab) o
 * Ctrl+Z la devuelven a su sitio; al vencer, o al salir de la página, va a la papelera del sistema. Un borrado nuevo
 * suelta el anterior: siempre se deshace el último. «Renombrar» cambia solo el nombre que se ve, en la tarjeta o en el
 * visor: Intro guarda, Esc deja el de antes, y vacío no cambia nada. «Usar en video» la copia a un video del Editor
 * (`UsarEnVideo.tsx`); la de aquí no cambia.
 *
 * Mientras el editor de una del estudio está abierto (`estudio.editando`), la biblioteca sigue montada pero oculta: el
 * editor le pide por `estudio.puerto` la anterior y la siguiente de esta misma lista (solo las del estudio) y las
 * acciones de su menú «Más», las mismas de la tarjeta. Al cerrarlo, el foco vuelve a la tarjeta desde la que se abrió.
 *
 * Sola, en `#/mis-imagenes`, es la página «Mis imágenes» con las de los chats.
 */

/** Cuántas se enseñan al abrir y cuántas más con «Mostrar más». */
const LIMITE = 48
const MAS = 48

/** Una imagen de la biblioteca, venga del estudio o de un chat. */
export interface ImagenBiblioteca extends DatosVisor {
  forma?: Forma
  /** El nombre con que se descarga. */
  archivo: string
  estudio?: ImagenEstudio
  chat?: ImagenHecha
}

/** Lo que el estudio le da a la biblioteca: sus imágenes por páginas y lo que se hace con ellas. */
export interface FuenteEstudio {
  /** Las que llegaron, de la más nueva a la más vieja; `undefined` mientras llega la primera página. */
  imagenes?: ImagenBiblioteca[]
  total?: number
  /** Ya llegaron todas las páginas. */
  completo: boolean
  cargando: boolean
  /** Pide la página siguiente; `todo`, en páginas grandes, para tenerlas todas. */
  cargarMas(todo: boolean): void
  /** Abre el editor (`#/imagenes/editar/<id>`); `cambiar`, desde el editor a otra, sin otra entrada en el historial. */
  editar(id: string, como?: 'abrir' | 'cambiar'): void
  /** El id de la que está en el editor: mientras tanto, la biblioteca no se ve. */
  editando?: string
  /** Lo que el editor le pide a la biblioteca; ella lo pone aquí. */
  puerto?: MutableRefObject<PuertoEditor | null>
  /** Lleva su prompt, su estilo, su modelo y su formato al compositor. Sin él (dictando), no se ofrece. */
  reutilizar?(imagen: ImagenEstudio): void
  /** La borra (el servidor la aparta) y devuelve el token con que se deshace; lanza si no se pudo. */
  borrar(imagen: ImagenEstudio): Promise<string | undefined>
  /** La pone de vuelta en su lista, o la cambia por la de datos nuevos (deshacer, renombrar). */
  devolver(imagen: ImagenEstudio): void
  /** Los pedidos en curso, en su propia rejilla antes de las imágenes. */
  pedidos?: ReactNode
}

/** Lo que el editor de una imagen del estudio le pide a la biblioteca. */
export interface PuertoEditor {
  /** Pasa a la anterior o a la siguiente del estudio en la lista filtrada y ordenada, como el visor. */
  paso(clave: string, paso: 1 | -1): void
  /** Las acciones de su menú «Más»: las de la tarjeta, sin las que ahí no hacen falta o ya son un botón. */
  acciones(e: ImagenBiblioteca): AccionImagen[]
  renombrar(e: ImagenBiblioteca, texto: string | null): void
}

/** El nombre del archivo de una ruta (con \ o con /): el mismo con el que el servidor elige el movimiento del video. */
const base = (ruta: string) => ruta.split(/[\\/]/).pop() ?? ruta
const escribiendo = (e: Event | KeyboardEvent) =>
  e.target instanceof HTMLElement && !!e.target.closest('input, textarea, select, [contenteditable="true"]')
const hayModal = () => !!document.querySelector('[aria-modal="true"]')
/** Un diálogo abierto que no es el visor: ahí Ctrl+Z no deshace un borrado. */
const otroModal = () => !!document.querySelector('[aria-modal="true"]:not(.visor-imagen)')
/** A la papelera ya lo que esperaba un aviso: sin esperar respuesta, y aunque la página se esté cerrando. */
function soltar(tokens: TokenBorrado[]) {
  for (const { origen, token } of tokens)
    void fetch(origen === 'estudio' ? '/api/flow/estudio/soltar' : '/api/piezas/soltar', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      keepalive: true
    }).catch(() => {})
}

/** Cuántas columnas tiene la rejilla ahora mismo, para mover el foco por filas. */
const columnasDe = (rejilla: HTMLElement | null) =>
  rejilla ? getComputedStyle(rejilla).gridTemplateColumns.split(' ').filter(Boolean).length || 1 : 1

const ORIGENES: [FiltroOrigen, string][] = [
  ['todas', 'Todas'],
  ['estudio', 'Estudio'],
  ['chat', 'De chats']
]
const FORMAS: Forma[] = ['cuadrada', 'vertical', 'horizontal']
const ORDENES: { value: Orden; label: string }[] = [
  { value: 'nuevas', label: 'Más nuevas primero' },
  { value: 'antiguas', label: 'Más antiguas primero' }
]

type OpcionVideo = {
  conMusica: boolean
  segundos: number
  volumen?: number
  pista?: string
  pistas?: (string | undefined)[]
  modo?: number
  modos?: (number | undefined)[]
}

export function BibliotecaImagenes({
  cards,
  sessions,
  estudio,
  ver: verControlado,
  onVer,
  onCuenta
}: {
  cards: Card[]
  sessions: SessionMeta[]
  /** Dentro de «Imágenes»: las del estudio. Sin él, solo las de los chats. */
  estudio?: FuenteEstudio
  /**
   * La que está en el visor, si quien la incrusta la guarda en la URL (`#/imagenes/ver/<clave>`): `abrir` añade una
   * entrada al historial (atrás la cierra), `cambiar` la reemplaza y `cerrar` vuelve. Sin ellos, el visor vive aquí.
   */
  ver?: string | null
  onVer?(clave: string | null, como: 'abrir' | 'cambiar' | 'cerrar'): void
  /** Cuántas hay de los chats y cuántas coinciden con los filtros (sin filtros, `undefined`), para la cabecera. */
  onCuenta?(cuenta: { chats?: number; coinciden?: number }): void
}) {
  const { datos, error } = usePiezas(cards, sessions)
  const [guardados, setGuardados] = useState(leerFiltros)
  // Sin el estudio todas son de los chats: el filtro de origen no se ve ni cuenta.
  const filtros: Filtros = estudio ? guardados : { ...guardados, origen: 'todas' }
  const [busqueda, setBusqueda] = useState('')
  const [tamano, setTamano] = useState(leerTamano)
  const [limite, setLimite] = useState(LIMITE)
  // La orientación de cada imagen de los chats, cuando su tarjeta la midió al cargarla.
  const [orientadas, setOrientadas] = useState<Record<string, Forma>>({})
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set())
  const [videoDe, setVideoDe] = useState<ImagenBiblioteca[] | null>(null)
  const [usando, setUsando] = useState<ImagenBiblioteca | null>(null)
  const [pasando, setPasando] = useState<ReadonlySet<string>>(new Set())
  // Las del estudio que ya se pasaron a video en esta visita (las de los chats lo dicen ellas, con `video`).
  const [videosHechos, setVideosHechos] = useState<ReadonlySet<string>>(new Set())
  // Las borradas (o en camino) que no se ven, el aviso que aún puede deshacer y los nombres nuevos de esta visita.
  const [ocultas, setOcultas] = useState<ReadonlySet<string>>(new Set())
  const [aviso, setAviso] = useState<(Borrado & { texto: string }) | null>(null)
  const avisoActual = useRef(aviso)
  avisoActual.current = aviso
  const borrados = useRef(0)
  const [renombradas, setRenombradas] = useState<Record<string, string>>({})
  const [renombrando, setRenombrando] = useState<string | null>(null)
  const [renombrandoVisor, setRenombrandoVisor] = useState(false)
  const [menu, setMenu] = useState<string | null>(null)
  const [activo, setActivo] = useState<string | null>(null)
  const [verLocal, setVerLocal] = useState<string | null>(null)
  const [focoVisor, setFocoVisor] = useState(0)
  const [abriendo, setAbriendo] = useState(false)
  const rejilla = useRef<HTMLUListElement>(null)
  const buscador = useRef<HTMLInputElement>(null)
  const botones = useRef(new Map<string, HTMLButtonElement>())
  const idAyuda = useId()

  const cambiarFiltros = (f: Partial<Filtros>) => {
    const nuevos = { ...guardados, ...f }
    setGuardados(nuevos)
    guardarFiltros(nuevos)
    setLimite(LIMITE)
  }

  // Las de los chats, como elementos de la biblioteca.
  const todasChats = useMemo<ImagenBiblioteca[]>(
    () =>
      (datos ? deTipo(datos.piezas, 'imagen') : []).map((i) => ({
        clave: claveChat(i.ruta),
        origen: 'chat',
        fecha: i.t,
        titulo: i.titulo,
        prompt: i.prompt,
        forma: orientadas[i.ruta] ?? (i.ancho && i.alto ? formaDe(i.ancho, i.alto) : undefined),
        estilo: cards.find((c) => c.id === i.cardId)?.title,
        src: urlPieza(i.ruta, { t: Math.round(i.t) }),
        mini: urlPieza(i.ruta, { t: Math.round(i.t), previa: true }),
        archivo: base(i.ruta),
        ancho: i.ancho,
        alto: i.alto,
        chat: i
      })),
    [datos, orientadas, cards]
  )
  const chats = useMemo(
    () => sinOcultas(conNombres(todasChats, renombradas), ocultas),
    [todasChats, renombradas, ocultas]
  )
  const imagenesEstudio = estudio?.imagenes
  const delEstudio = useMemo(
    () => sinOcultas(conNombres(imagenesEstudio ?? [], renombradas), ocultas),
    [imagenesEstudio, renombradas, ocultas]
  )
  const completo = estudio ? estudio.completo : true
  // Lo que ya llegó de las dos fuentes (un error cuenta como llegada: no se espera para siempre).
  const listo = (!estudio || !!estudio.imagenes) && (!!datos || !!error)
  const unida = useMemo(() => unir(delEstudio, chats, completo), [delEstudio, chats, completo])
  const todo = hayQueCargarTodo(filtros, busqueda)
  // Para ordenar de la más vieja o para contar bien, se esperan todas las páginas del estudio.
  const esperandoTodo = todo && !completo
  const lista = useMemo(
    () => (esperandoTodo ? [] : filtrar(unida, filtros, busqueda)),
    [esperandoTodo, unida, filtros, busqueda]
  )
  const visibles = lista.slice(0, limite)
  const conFiltro = filtrando(filtros, busqueda)
  const coinciden = conFiltro && !esperandoTodo ? lista.length : undefined
  const cuantasChats = datos ? chats.length : error ? 0 : undefined
  useEffect(() => onCuenta?.({ chats: cuantasChats, coinciden }), [cuantasChats, coinciden, onCuenta])

  // El visor: la que está abierta, dónde está en la lista y cómo se abre, se cambia y se cierra.
  const verClave = verControlado !== undefined ? verControlado : verLocal
  const enVisor = verClave
    ? (delEstudio.find((e) => e.clave === verClave) ?? chats.find((e) => e.clave === verClave))
    : undefined
  const posicion = verClave ? lista.findIndex((e) => e.clave === verClave) : -1
  // Abierta por la URL pero todavía sin llegar: se piden todas las páginas para encontrarla.
  const buscandoVer = !!verClave && !enVisor && !completo
  const ultimaPos = useRef(-1)
  if (posicion >= 0) ultimaPos.current = posicion
  const pendiente = useRef<number | null>(null)
  // Al cerrar el visor el foco vuelve a su tarjeta, salvo si la acción lleva a otro sitio (el editor, el compositor).
  const sinFoco = useRef(false)
  // La tarjeta desde la que se abrió el editor: al cerrarlo, el foco vuelve a ella.
  const origenEditor = useRef<string | null>(null)
  const editando = estudio?.editando

  const verImagen = useCallback(
    (clave: string | null, como: 'abrir' | 'cambiar' | 'cerrar') => {
      if (onVer) onVer(clave, como)
      else setVerLocal(clave)
    },
    [onVer]
  )
  const abrirVisor = (clave: string) => {
    setActivo(clave)
    setMenu(null)
    verImagen(clave, 'abrir')
  }
  const cerrarVisor = (devolverFoco = true) => {
    sinFoco.current = !devolverFoco
    verImagen(null, 'cerrar')
  }
  const paso = (p: 1 | -1) => {
    const j = vecino(posicion, p, lista.length, completo)
    if (j === 'cargar') {
      // La siguiente está en la página que aún no llegó: se pide, y al llegar se pasa a ella.
      pendiente.current = posicion + 1
      setLimite((l) => Math.max(l, posicion + 2))
    } else if (j !== null) verImagen(lista[j].clave, 'cambiar')
  }

  // Se pide otra página del estudio cuando lo que se ve no llega al límite, cuando hacen falta todas o cuando el visor
  // busca una que aún no llegó.
  useEffect(() => {
    if (!estudio || estudio.cargando || !estudio.imagenes) return
    if (pedirOtraPagina({ completo, largo: lista.length, limite, todo: todo || buscandoVer }))
      estudio.cargarMas(todo || buscandoVer)
  }, [estudio, completo, lista.length, limite, todo, buscandoVer])

  // La siguiente del visor llegó con la página nueva (o no había más).
  useEffect(() => {
    const j = pendiente.current
    if (j === null) return
    if (lista.length > j) {
      pendiente.current = null
      verImagen(lista[j].clave, 'cambiar')
    } else if (completo) pendiente.current = null
  }, [lista, completo, verImagen])

  // La del visor siempre tiene su tarjeta dibujada: al cerrar, el foco vuelve a ella.
  useEffect(() => {
    if (posicion >= limite) setLimite(posicion + 1)
  }, [posicion, limite])

  // La del visor ya no está (se borró, o la URL es vieja): se pasa a la que ocupa su lugar, o se cierra.
  const resuelta = useRef<string | null>(null)
  useEffect(() => {
    if (!verClave || enVisor || !listo || buscandoVer || resuelta.current === verClave) return
    resuelta.current = verClave
    const otra = ultimaPos.current >= 0 ? lista[Math.min(ultimaPos.current, lista.length - 1)] : undefined
    if (otra) verImagen(otra.clave, 'cambiar')
    else cerrarVisor(false)
  })

  // Al cerrarse el visor (con Esc, con su botón o con «atrás»), el foco vuelve a la tarjeta de la que se veía.
  const visorAntes = useRef<string | null>(null)
  useEffect(() => {
    const antes = visorAntes.current
    visorAntes.current = verClave
    if (!antes || verClave) return
    if (sinFoco.current) {
      sinFoco.current = false
      return
    }
    setActivo(antes)
    requestAnimationFrame(() => botones.current.get(antes)?.focus())
  }, [verClave])

  // «/» lleva a la búsqueda, como en cualquier biblioteca.
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || escribiendo(e) || hayModal()) return
      if (!buscador.current?.offsetParent) return
      e.preventDefault()
      buscador.current.focus()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  const enfocar = (clave: string | undefined) => {
    if (!clave) return
    setActivo(clave)
    const b = botones.current.get(clave)
    b?.focus({ preventScroll: true })
    b?.scrollIntoView({ block: 'nearest' })
  }

  // Lo que se puede pasar a video: las de los chats que aún no tienen su video y las del estudio que no se pasaron ya.
  // Se marcan entre las que se ven.
  const hecho = (e: ImagenBiblioteca) => !!e.chat?.video || videosHechos.has(e.clave)
  const candidatos = visibles.filter((e) => !hecho(e))
  const seleccion = candidatos.filter((e) => marcadas.has(e.clave))
  const marcar = (clave: string, on: boolean) =>
    setMarcadas((s) => {
      const n = new Set(s)
      if (on) n.add(clave)
      else n.delete(clave)
      return n
    })
  const marcarTodas = (on: boolean) => setMarcadas(on ? new Set(candidatos.map((e) => e.clave)) : new Set())

  const pasarAVideo = async (opcion: OpcionVideo) => {
    const lote = videoDe ?? []
    setPasando(new Set(lote.map((e) => e.clave)))
    let hechas = 0
    for (const [k, e] of lote.entries()) {
      const comun = {
        musica: opcion.conMusica,
        pista: opcion.pistas?.[k] ?? opcion.pista,
        segundos: opcion.segundos,
        volumen: opcion.volumen,
        modo: opcion.modos?.[k] ?? opcion.modo
      }
      try {
        if (e.estudio) {
          await api('/api/flow/estudio/video', { id: e.estudio.id, ...comun })
          setVideosHechos((s) => new Set(s).add(e.clave))
        } else if (e.chat) await api('/api/piezas/video', { ruta: e.chat.ruta, ...comun })
        marcar(e.clave, false)
        hechas++
      } catch (err) {
        const texto = mensaje(err, 'No pude pasar la imagen a video.')
        if (hechas)
          toast.error(`Se pasaron ${hechas === 1 ? '1 imagen' : `${hechas} imágenes`} y falló una`, {
            descripcion: texto
          })
        else toast.error(texto)
        break
      }
    }
    setPasando(new Set())
    if (hechas === lote.length && hechas)
      toast.success(hechas === 1 ? 'Imagen pasada a video' : `${hechas} imágenes pasadas a video`, {
        descripcion: 'Ya están en «Mis videos» para programarlas en tus redes.'
      })
    dispatchEvent(new Event('hermit-videos'))
  }

  const editar = (id: string, desde: string) => {
    // Desde la tarjeta, al cerrar el editor el foco vuelve a ella; desde el visor, vuelve el visor.
    if (verClave) sinFoco.current = true
    else if (estudio) origenEditor.current = desde
    if (estudio) estudio.editar(id)
    else location.hash = `/imagenes/editar/${id}`
  }
  // «Editar con IA»: una del estudio abre su editor; una de un chat entra antes al estudio como una imagen subida, con
  // su título (o el nombre que le pusieron) como nombre: en el editor y en la biblioteca se sigue llamando igual.
  const editarConIA = async (e: ImagenBiblioteca) => {
    setActivo(e.clave)
    if (e.estudio) {
      editar(e.estudio.id, e.clave)
      return
    }
    setAbriendo(true)
    try {
      const r = await fetch(e.src)
      if (!r.ok) throw new Error('No pude leer la imagen.')
      const blob = await r.blob()
      const ruta = await subirRuta(new File([blob], e.archivo, { type: blob.type }), e.archivo)
      const subida = await api<ImagenEstudio>('/api/flow/estudio/subir', { ruta, nombre: e.titulo })
      editar(subida.id, e.clave)
    } catch (err) {
      toast.error(mensaje(err, 'No pude abrir la imagen en el editor.'))
    } finally {
      setAbriendo(false)
    }
  }
  const copiarRuta = (ruta: string) =>
    navigator.clipboard.writeText(ruta).then(
      () => toast.success('Ruta copiada', { descripcion: 'Pégala en un chat para pedirle algo con esta imagen.' }),
      () => toast.error('No pude copiar la ruta.')
    )
  // Ir a otra página: el visor se cierra solo al cambiar la URL, y «atrás» vuelve a él.
  const irA = (hash: string) => {
    sinFoco.current = true
    if (!onVer) setVerLocal(null)
    location.hash = hash
  }

  /** Lo que se puede hacer con una imagen: lo mismo en el menú de su tarjeta y en el visor. */
  const acciones = (e: ImagenBiblioteca, enVisor = false): AccionImagen[] => {
    const todas: (AccionImagen | false | undefined)[] = [
      { clave: 'ver', texto: 'Ver en grande', icono: 'ojo', soloMenu: true, hacer: () => abrirVisor(e.clave) },
      { clave: 'descargar', texto: 'Descargar', icono: 'descargar', href: e.src, descarga: e.archivo },
      {
        clave: 'editar',
        texto: abriendo ? 'Abriendo el editor…' : 'Editar con IA',
        icono: 'lapiz',
        desactivada: abriendo,
        hacer: () => void editarConIA(e)
      },
      hecho(e)
        ? { clave: 'video', texto: 'Ver en Mis videos', icono: 'video', hacer: () => irA('/mis-videos/imagenes') }
        : {
            clave: 'video',
            texto: pasando.has(e.clave) ? 'Pasando a video…' : 'Pasar a video',
            icono: 'video',
            desactivada: pasando.size > 0,
            hacer: () => setVideoDe([e])
          },
      { clave: 'usar', texto: 'Usar en video', icono: 'escena', hacer: () => setUsando(e) },
      !hecho(e) && {
        clave: 'marcar',
        texto: marcadas.has(e.clave) ? 'Quitar la marca' : 'Marcar para pasar a video',
        icono: 'palomita',
        soloMenu: true,
        hacer: () => marcar(e.clave, !marcadas.has(e.clave))
      },
      !!e.estudio &&
        !!estudio?.reutilizar && {
          clave: 'reutilizar',
          texto: 'Reutilizar prompt',
          icono: 'recargar',
          hacer: () => {
            if (verClave) cerrarVisor(false)
            if (e.estudio) estudio.reutilizar?.(e.estudio)
          }
        },
      {
        clave: 'renombrar',
        texto: 'Renombrar',
        icono: 'texto',
        hacer: () => (enVisor ? setRenombrandoVisor(true) : setRenombrando(e.clave))
      },
      !!e.chat && {
        clave: 'ruta',
        texto: 'Copiar ruta',
        icono: 'copiar',
        hacer: () => void copiarRuta(e.chat?.ruta ?? '')
      },
      !!e.chat?.sessionId && {
        clave: 'hilo',
        texto: 'Abrir su hilo',
        icono: 'hilo',
        hacer: () => irA(`/s/${e.chat?.sessionId}/${encodeURIComponent(e.chat?.archivo ?? '')}`)
      },
      {
        clave: 'borrar',
        texto: 'Borrar',
        icono: 'basura',
        peligro: true,
        hacer: () => void borrar([e])
      }
    ]
    return todas.filter((a): a is AccionImagen => !!a)
  }

  // Tras borrar o deshacer, el foco va a la tarjeta que toca en cuanto la rejilla la dibuja: la que ocupa el lugar de la
  // borrada, o la que volvió. Con el visor abierto, el foco se queda en él.
  const focoPendiente = useRef<string | null>(null)
  useEffect(() => {
    const clave = focoPendiente.current
    if (!clave || !visibles.some((e) => e.clave === clave)) return
    focoPendiente.current = null
    enfocar(clave)
  })

  // Las ocultas que ya no llega de ninguna fuente (su borrado terminó) se olvidan.
  useEffect(() => {
    setOcultas((o) =>
      o.size
        ? podarOcultas(
            o,
            [...(imagenesEstudio ?? []), ...todasChats].map((e) => e.clave)
          )
        : o
    )
  }, [imagenesEstudio, todasChats])

  /**
   * Borra sin preguntar: se ocultan ya, el servidor las aparta una a una y un solo aviso las deshace todas. Las que
   * fallan (en uso para una edición, un agente en su carpeta) vuelven, y se dice por qué.
   */
  const borrar = async (lote: ImagenBiblioteca[]) => {
    if (!lote.length) return
    const claves = new Set(lote.map((e) => e.clave))
    const tras = focoTrasBorrar(
      visibles.map((e) => e.clave),
      claves
    )
    // Borrada desde el editor: al cerrarlo, el foco va a la que ocupa su lugar.
    if (editando) {
      if (origenEditor.current && claves.has(origenEditor.current)) origenEditor.current = tras ?? null
    } else if (!verClave) focoPendiente.current = tras ?? null
    setOcultas((o) => new Set([...o, ...claves]))
    setMarcadas((m) => new Set([...m].filter((c) => !claves.has(c))))
    setMenu(null)
    const hechas: string[] = []
    const tokens: TokenBorrado[] = []
    const fallidas: string[] = []
    let error = ''
    for (const e of lote) {
      try {
        const token = e.estudio
          ? await estudio?.borrar(e.estudio)
          : (await api<{ deshacer?: string }>('/api/piezas/borrar', { ruta: e.chat?.ruta })).deshacer
        if (!token) throw new Error('No pude borrar la imagen. Intenta otra vez.')
        hechas.push(e.clave)
        tokens.push({ origen: e.origen, token })
      } catch (err) {
        fallidas.push(e.clave)
        error ||= mensaje(err, 'No pude borrar la imagen.')
      }
    }
    if (fallidas.length) {
      setOcultas((o) => alDeshacer(o, fallidas))
      if (!verClave && !editando && fallidas.length === lote.length) focoPendiente.current = fallidas[0]
    }
    if (lote.some((e) => e.chat)) dispatchEvent(new Event('hermit-videos'))
    if (tokens.length) {
      const nuevo = { id: ++borrados.current, claves: hechas, tokens, texto: textoBorradas(tokens.length) }
      const { soltar: anterior } = alBorrar(avisoActual.current, nuevo)
      if (anterior) soltar(anterior.tokens)
      avisoActual.current = nuevo
      setAviso(nuevo)
    }
    if (error)
      toast.error(
        fallidas.length === lote.length
          ? error
          : `No se borraron ${fallidas.length === 1 ? '1 imagen' : `${fallidas.length} imágenes`}`,
        fallidas.length === lote.length ? undefined : { descripcion: error }
      )
  }

  /** «Deshacer» o Ctrl+Z: lo del último aviso vuelve a su sitio, igual que estaba. */
  const deshacer = async () => {
    const a = avisoActual.current
    if (!a) return
    avisoActual.current = null
    setAviso(null)
    const vuelven: string[] = []
    let error = ''
    for (const [i, { origen, token }] of a.tokens.entries()) {
      try {
        if (origen === 'estudio') {
          const r = await api<{ imagen?: ImagenEstudio | null }>('/api/flow/estudio/deshacer', { token })
          if (r.imagen) estudio?.devolver(r.imagen)
        } else await api('/api/piezas/deshacer', { token })
        vuelven.push(a.claves[i])
      } catch (err) {
        error ||= mensaje(err, 'No pude devolver la imagen.')
      }
    }
    // Todas dejan de ocultarse: las que volvieron, y lo que ocupe el sitio de una que no pudo volver.
    setOcultas((o) => alDeshacer(o, a.claves))
    if (a.tokens.some((t) => t.origen === 'chat')) dispatchEvent(new Event('hermit-videos'))
    if (!verClave && !editando && vuelven.length) focoPendiente.current = vuelven[0]
    if (error) toast.error(error)
  }
  const vencerAviso = () => {
    const a = avisoActual.current
    if (!a) return
    avisoActual.current = null
    setAviso(null)
    soltar(a.tokens)
  }

  // Ctrl+Z deshace el último borrado mientras su aviso se ve, salvo escribiendo (ahí deshace el texto) o en otro diálogo.
  const atajoDeshacer = useRef(deshacer)
  atajoDeshacer.current = deshacer
  const editandoAhora = useRef(editando)
  editandoAhora.current = editando
  useEffect(() => {
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return
      // Con el editor abierto, el aviso no se ve: Ctrl+Z no deshace a ciegas.
      if (!avisoActual.current || editandoAhora.current || escribiendo(e) || otroModal()) return
      e.preventDefault()
      void atajoDeshacer.current()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  // Al salir de la página (o de la biblioteca), lo que esperaba su aviso va a la papelera.
  useEffect(() => {
    const salir = () => {
      const a = avisoActual.current
      avisoActual.current = null
      if (a) soltar(a.tokens)
    }
    addEventListener('pagehide', salir)
    return () => {
      removeEventListener('pagehide', salir)
      salir()
    }
  }, [])

  /** Guarda el nombre nuevo (solo el que se ve): se ve al momento; si falla, vuelve el de antes. */
  const renombrar = async (e: ImagenBiblioteca, texto: string | null) => {
    const nombre = texto === null ? null : nombreNuevo(texto, e.titulo)
    if (!nombre) return
    setRenombradas((r) => ({ ...r, [e.clave]: nombre }))
    try {
      if (e.estudio) {
        const r = await api<{ imagen: ImagenEstudio }>(`/api/flow/estudio/${e.estudio.id}/nombre`, { nombre })
        estudio?.devolver(r.imagen)
      } else if (e.chat) {
        await api('/api/piezas/nombre', { ruta: e.chat.ruta, nombre })
        dispatchEvent(new Event('hermit-videos'))
      }
    } catch (err) {
      setRenombradas((r) => {
        const { [e.clave]: _, ...resto } = r
        return resto
      })
      toast.error(mensaje(err, 'No pude cambiarle el nombre.'))
    }
  }

  // El editor pasa a la anterior o la siguiente del estudio de esta lista; si la siguiente está en una página que aún no
  // llegó, se pide, y al llegar se pasa a ella.
  const pendienteEditor = useRef<{ clave: string; paso: 1 | -1 } | null>(null)
  const delEstudioEn = (j: number) => !!lista[j]?.estudio
  const pasoEditor = (clave: string, p: 1 | -1) => {
    const j = vecino(
      lista.findIndex((e) => e.clave === clave),
      p,
      lista.length,
      completo,
      delEstudioEn
    )
    pendienteEditor.current = j === 'cargar' ? { clave, paso: p } : null
    if (j === 'cargar') setLimite((l) => Math.max(l, lista.length + 1))
    else if (j !== null && lista[j].estudio) estudio?.editar(lista[j].estudio.id, 'cambiar')
  }
  const pasoEditorAhora = useRef(pasoEditor)
  pasoEditorAhora.current = pasoEditor
  useEffect(() => {
    const p = pendienteEditor.current
    if (!p) return
    if (p.clave !== editando) pendienteEditor.current = null
    else if (lista.length >= limite || completo) pasoEditorAhora.current(p.clave, p.paso)
  }, [lista, limite, completo, editando])
  if (estudio?.puerto)
    estudio.puerto.current = {
      paso: pasoEditor,
      // Sin «Editar con IA» (ya se está editando) ni «Descargar», que el editor tiene como botón a su lado.
      acciones: (e) => acciones(e, true).filter((a) => !a.soloMenu && a.clave !== 'editar' && a.clave !== 'descargar'),
      renombrar: (e, texto) => void renombrar(e, texto)
    }

  // Al cerrar el editor (sin volver al visor), el foco vuelve a la tarjeta desde la que se abrió.
  const editandoAntes = useRef(editando)
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando el editor se cierra.
  useEffect(() => {
    const antes = editandoAntes.current
    editandoAntes.current = editando
    if (!antes || editando) return
    const clave = origenEditor.current
    origenEditor.current = null
    if (clave && !verClave) enfocar(clave)
  }, [editando])

  function teclaRejilla(e: KeyboardEvent<HTMLUListElement>) {
    const t = e.target as HTMLElement
    if (!t.classList.contains('imagen-celda-ver')) return
    const i = visibles.findIndex((x) => x.clave === t.dataset.clave)
    const actual = visibles[i]
    if (!actual) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault()
      marcarTodas(true)
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const j = moverEnRejilla(i, e.key, columnasDe(rejilla.current), visibles.length)
    if (j !== null) {
      e.preventDefault()
      enfocar(visibles[j].clave)
    } else if (e.key === ' ') {
      e.preventDefault()
      if (!hecho(actual)) marcar(actual.clave, !marcadas.has(actual.clave))
    } else if (e.key === 'Delete') {
      e.preventDefault()
      void borrar(seleccion.length ? seleccion : [actual])
    } else if (e.key === '.') {
      e.preventDefault()
      setMenu(actual.clave)
    } else if (e.key === 'Escape' && marcadas.size) {
      e.preventDefault()
      setMarcadas(new Set())
    }
  }

  const sinNada = listo && !unida.length && !estudio?.pedidos
  const cuantas = coinciden ?? lista.length
  const mostrarOrigen = !!estudio && filtros.origen === 'todas'
  // La que tiene la parada de Tab: la activa si se ve; si no, la primera.
  const conTab = visibles.some((e) => e.clave === activo) ? activo : visibles[0]?.clave

  const barra = (
    <div className="biblioteca-barra">
      <label className="biblioteca-buscar">
        <Icono de="buscar" />
        <span className="biblioteca-oculto">Buscar imágenes</span>
        <input
          ref={buscador}
          type="search"
          placeholder="Buscar por prompt o título"
          aria-keyshortcuts="/"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value)
            setLimite(LIMITE)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && conTab) {
              e.preventDefault()
              enfocar(conTab)
            }
          }}
        />
        {!busqueda && (
          <kbd className="biblioteca-atajo" title="Pulsa / para buscar">
            /
          </kbd>
        )}
      </label>
      {estudio && (
        <Segmento
          nombre="Origen"
          valor={filtros.origen}
          opciones={ORIGENES.map(([v, texto]) => ({ valor: v, texto }))}
          onCambio={(origen) => cambiarFiltros({ origen })}
        />
      )}
      <Segmento<FiltroForma>
        nombre="Forma"
        valor={filtros.forma}
        opciones={[
          { valor: 'todas', texto: 'Todas' },
          ...FORMAS.map((f) => ({ valor: f, texto: NOMBRE_FORMA[f], icono: f }))
        ]}
        onCambio={(forma) => cambiarFiltros({ forma })}
      />
      <div className="biblioteca-orden">
        <Picker
          abajo
          nombre="Orden"
          titulo="Orden"
          value={filtros.orden}
          label={
            <>
              <Icono de="ordenar" />
              {filtros.orden === 'nuevas' ? 'Más nuevas' : 'Más antiguas'}
            </>
          }
          groups={[{ label: 'Orden', options: ORDENES }]}
          onChange={(orden) => cambiarFiltros({ orden: orden as Orden })}
        />
      </div>
      <TamanoCeldas
        tamano={tamano}
        onCambio={(t) => {
          setTamano(t)
          guardarTamano(t)
        }}
      />
    </div>
  )

  return (
    <div
      className="biblioteca-imagenes"
      data-aviso={aviso ? true : undefined}
      style={{ '--celda': `${CELDA_PX[tamano]}px` } as CSSProperties}
    >
      {barra}
      {seleccion.length > 0 && (
        <div className="biblioteca-seleccion" role="status">
          <span>{seleccion.length === 1 ? '1 marcada' : `${seleccion.length} marcadas`}</span>
          {seleccion.length < candidatos.length && (
            <button type="button" className="biblioteca-boton" onClick={() => marcarTodas(true)}>
              Marcar todas
            </button>
          )}
          <button type="button" className="biblioteca-boton" onClick={() => marcarTodas(false)}>
            Quitar marcas
          </button>
          <button
            type="button"
            className="biblioteca-boton principal"
            disabled={pasando.size > 0}
            title="Cada una se vuelve un video con acercamiento suave —de 5 a 20 s, con o sin música— y aparece en «Mis videos»"
            onClick={() => setVideoDe(seleccion)}
          >
            <Icono de="video" />
            {pasando.size ? 'Pasando a video…' : `Pasar a video (${seleccion.length})`}
          </button>
          <button
            type="button"
            className="biblioteca-boton peligro"
            aria-keyshortcuts="Delete"
            title="Borrar las marcadas (Supr). Podrás deshacerlo."
            onClick={() => void borrar(seleccion)}
          >
            <Icono de="basura" />
            {`Borrar (${seleccion.length})`}
          </button>
        </div>
      )}
      {error && <p className="bad small">{error}</p>}
      {filtros.origen !== 'chat' && estudio?.pedidos}
      <p id={idAyuda} className="biblioteca-oculto">
        Flechas para moverte, Intro para abrirla, Espacio para marcarla, punto o la tecla de menú para sus acciones y
        Suprimir para borrarla, o borrar las marcadas. Control más Z deshace el último borrado. Al renombrarla, Intro
        guarda y Escape deja el nombre de antes.
      </p>
      {esperandoTodo ? (
        <p className="muted biblioteca-aviso" role="status">
          Cargando toda la biblioteca…
        </p>
      ) : !listo ? (
        <p className="muted biblioteca-aviso" role="status">
          Buscando tus imágenes…
        </p>
      ) : sinNada ? (
        <p className="muted biblioteca-aviso">Aún no hay imágenes. Cada una sale aquí en cuanto su skill la genera.</p>
      ) : !lista.length && unida.length ? (
        <div className="biblioteca-vacia">
          <p>Ninguna imagen coincide</p>
          <button
            type="button"
            className="biblioteca-boton"
            onClick={() => {
              setBusqueda('')
              cambiarFiltros({ origen: FILTROS_INICIALES.origen, forma: FILTROS_INICIALES.forma })
            }}
          >
            Quitar filtros
          </button>
        </div>
      ) : (
        <ul
          ref={rejilla}
          className="imagen-galeria"
          aria-label={`Imágenes: ${cuantas}`}
          data-marcando={marcadas.size > 0 || undefined}
          onKeyDown={teclaRejilla}
        >
          {visibles.map((e) => (
            <CeldaImagen
              key={e.clave}
              imagen={e}
              tab={e.clave === conTab}
              ayuda={idAyuda}
              mostrarOrigen={mostrarOrigen}
              marcada={marcadas.has(e.clave)}
              candidata={!hecho(e)}
              pasando={pasando.has(e.clave)}
              acciones={acciones(e)}
              menuAbierto={menu === e.clave}
              renombrando={renombrando === e.clave}
              onRenombrar={(texto) => {
                setRenombrando(null)
                void renombrar(e, texto)
              }}
              boton={(b) => {
                if (b) botones.current.set(e.clave, b)
                else botones.current.delete(e.clave)
              }}
              onFoco={() => setActivo(e.clave)}
              onVer={() => abrirVisor(e.clave)}
              onMarcar={(on) => marcar(e.clave, on)}
              onMenu={(abrir) => {
                setActivo(e.clave)
                setMenu(abrir ? e.clave : null)
              }}
              onMedir={(o) =>
                e.chat && setOrientadas((t) => (t[e.chat?.ruta ?? ''] === o ? t : { ...t, [e.chat?.ruta ?? '']: o }))
              }
            />
          ))}
        </ul>
      )}
      <AvisoDeshacer
        aviso={aviso}
        segundos={SEGUNDOS_DESHACER}
        onDeshacer={() => void deshacer()}
        onVencer={vencerAviso}
      />
      {lista.length > 0 && (lista.length > limite || !completo) && (
        <button
          type="button"
          className="boton imagen-mostrar-mas"
          disabled={!!estudio?.cargando}
          onClick={() => setLimite((l) => l + MAS)}
        >
          {estudio?.cargando ? 'Cargando…' : 'Mostrar más imágenes'}
        </button>
      )}
      {enVisor && (
        <VisorImagen
          imagen={enVisor}
          posicion={posicion}
          total={conFiltro ? coinciden : (estudio?.total ?? 0) + (cuantasChats ?? 0)}
          anterior={vecino(posicion, -1, lista.length, completo) !== null}
          siguiente={vecino(posicion, 1, lista.length, completo) !== null}
          vecinas={[lista[posicion - 1], lista[posicion + 1]]
            .filter((x) => x && posicion >= 0)
            .map((x) => x.src)
            .join('\n')}
          acciones={acciones(enVisor, true)}
          foco={focoVisor}
          renombrando={renombrandoVisor}
          onRenombrar={(texto) => {
            setRenombrandoVisor(false)
            void renombrar(enVisor, texto)
          }}
          onPaso={paso}
          onCerrar={() => cerrarVisor()}
        />
      )}
      {videoDe && (
        <PasarVideo
          key={videoDe.map((e) => e.clave).join('|')}
          titulo={videoDe.length === 1 ? 'Pasar a video' : `Pasar ${videoDe.length} imágenes a video`}
          muestra={videoDe.length === 1 ? { src: videoDe[0].src, nombre: videoDe[0].archivo } : undefined}
          muestras={videoDe.length > 1 ? videoDe.map((e) => ({ src: e.src, nombre: e.archivo })) : undefined}
          audio={
            videoDe.length === 1
              ? (seg) =>
                  videoDe[0].estudio
                    ? `/api/flow/estudio/musica?id=${encodeURIComponent(videoDe[0].estudio.id)}&seg=${seg}`
                    : `/api/piezas/musica?ruta=${encodeURIComponent(videoDe[0].chat?.ruta ?? '')}&seg=${seg}`
              : undefined
          }
          onConfirm={pasarAVideo}
          onClose={() => {
            setVideoDe(null)
            if (verClave) setFocoVisor((n) => n + 1)
          }}
        />
      )}
      {usando && (
        <UsarEnVideo
          imagen={{
            origen: usando.origen,
            id: usando.estudio?.id ?? usando.chat?.ruta ?? '',
            titulo: usando.titulo
          }}
          onIr={irA}
          onClose={() => setUsando(null)}
        />
      )}
    </div>
  )
}

/** Un grupo de botones donde uno está elegido (`aria-pressed`): el origen y la forma. */
function Segmento<T extends string>({
  nombre,
  valor,
  opciones,
  onCambio
}: {
  nombre: string
  valor: T
  opciones: { valor: T; texto: string; icono?: Forma }[]
  onCambio(v: T): void
}) {
  return (
    <fieldset className="mis-formas biblioteca-segmento">
      <legend className="biblioteca-oculto">{nombre}</legend>
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          className={`${o.icono ? '' : 'todas'}${valor === o.valor ? ' on' : ''}`}
          aria-pressed={valor === o.valor}
          aria-label={o.icono ? o.texto : undefined}
          title={o.icono ? o.texto : undefined}
          onClick={() => onCambio(o.valor)}
        >
          {o.icono ? <Icono de={o.icono} /> : o.texto}
        </button>
      ))}
    </fieldset>
  )
}

/**
 * El tamaño de las celdas: pequeñas, medianas o grandes. Cada botón dibuja un cuadrado de su tamaño; el elegido queda
 * marcado (`aria-pressed`) y se recuerda en esta computadora (`estudio-imagenes-tamano.ts`).
 */
export function TamanoCeldas({ tamano, onCambio }: { tamano: TamanoCelda; onCambio(t: TamanoCelda): void }) {
  return (
    <fieldset className="mis-formas imagen-tamanos">
      <legend className="biblioteca-oculto">Tamaño de las miniaturas</legend>
      {TAMANOS_CELDA.map((t) => (
        <button
          key={t}
          type="button"
          className={tamano === t ? 'on' : ''}
          aria-pressed={tamano === t}
          aria-label={NOMBRE_TAMANO[t]}
          title={NOMBRE_TAMANO[t]}
          onClick={() => onCambio(t)}
        >
          <Icono de="cuadrada" className={`ico imagen-tamano-${t}`} />
        </button>
      ))}
    </fieldset>
  )
}

/**
 * Una imagen en su celda, sea del estudio o de un chat: la imagen entera (su miniatura; si falla, la entera), su forma
 * en el sello, la casilla para marcarla (arriba a la izquierda) y sus acciones (arriba a la derecha, con el ratón).
 * Debajo, el prompt o el título y «Modelo o estilo · fecha», con su origen delante si se ven las dos fuentes. Solo el
 * botón de la imagen toma el foco con Tab (y solo el de la activa): lo demás se alcanza con «.» o la tecla de menú.
 */
function CeldaImagen({
  imagen: e,
  tab,
  ayuda,
  mostrarOrigen,
  marcada,
  candidata,
  pasando,
  acciones,
  menuAbierto,
  renombrando,
  onRenombrar,
  boton,
  onFoco,
  onVer,
  onMarcar,
  onMenu,
  onMedir
}: {
  imagen: ImagenBiblioteca
  tab: boolean
  ayuda: string
  mostrarOrigen: boolean
  marcada: boolean
  candidata: boolean
  pasando: boolean
  acciones: AccionImagen[]
  menuAbierto: boolean
  renombrando: boolean
  /** El texto del campo al guardar; `null` si se dejó el de antes (Esc). */
  onRenombrar(texto: string | null): void
  boton(b: HTMLButtonElement | null): void
  onFoco(): void
  onVer(): void
  onMarcar(on: boolean): void
  onMenu(abrir: boolean): void
  onMedir(forma: Forma): void
}) {
  const [entera, setEntera] = useState(false)
  const [lista, setLista] = useState(false)
  const propio = useRef<HTMLButtonElement | null>(null)
  const descargar = acciones.find((a) => a.clave === 'descargar')
  const editar = acciones.find((a) => a.clave === 'editar')
  return (
    <li
      className="imagen-celda"
      data-marcada={marcada || undefined}
      onContextMenu={(ev) => {
        // La tecla de menú y el clic derecho abren las acciones de la tarjeta.
        ev.preventDefault()
        onMenu(true)
      }}
    >
      <div className="imagen-celda-marco">
        <button
          ref={(b) => {
            propio.current = b
            boton(b)
          }}
          type="button"
          className="imagen-celda-ver"
          data-clave={e.clave}
          tabIndex={tab ? 0 : -1}
          aria-label={`Ver imagen: ${e.titulo}`}
          aria-describedby={ayuda}
          aria-haspopup="dialog"
          onFocus={onFoco}
          onClick={onVer}
        >
          <img
            className="imagen-mini"
            src={entera ? e.src : e.mini}
            alt=""
            loading="lazy"
            decoding="async"
            data-lista={lista || undefined}
            onError={() => setEntera(true)}
            onLoad={(ev) => {
              setLista(true)
              const i = ev.currentTarget
              if (i.naturalWidth && i.naturalHeight) onMedir(formaDe(i.naturalWidth, i.naturalHeight))
            }}
          />
          {!lista && <Icono de="imagen" />}
        </button>
        {e.forma && <span className="video-forma">{NOMBRE_FORMA[e.forma]}</span>}
        {pasando && (
          <span className="imagen-celda-estado" role="status">
            Pasando a video…
          </span>
        )}
        {candidata && (
          <input
            type="checkbox"
            className="imagen-check"
            tabIndex={-1}
            checked={marcada}
            title="Marcarla para pasarla a video"
            aria-label={`Marcar «${e.titulo}» para pasarla a video`}
            onChange={(ev) => onMarcar(ev.target.checked)}
          />
        )}
        <div className="imagen-herramientas">
          {descargar && (
            <a
              href={descargar.href}
              download={descargar.descarga}
              tabIndex={-1}
              title="Descargar"
              aria-label="Descargar"
            >
              <Icono de="descargar" />
            </a>
          )}
          {editar && (
            <button
              type="button"
              tabIndex={-1}
              title="Editar con IA"
              aria-label="Editar con IA"
              disabled={editar.desactivada}
              onClick={editar.hacer}
            >
              <Icono de="lapiz" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            title="Más acciones (.)"
            aria-label="Más acciones"
            aria-haspopup="menu"
            aria-expanded={menuAbierto}
            onClick={() => onMenu(!menuAbierto)}
          >
            <Icono de="puntos" />
          </button>
        </div>
      </div>
      {menuAbierto && (
        <MenuAcciones
          acciones={acciones}
          titulo={e.titulo}
          onCerrar={(volver) => {
            onMenu(false)
            if (volver) propio.current?.focus({ preventScroll: true })
          }}
        />
      )}
      <div className="imagen-celda-pie">
        {renombrando ? (
          <CampoNombre
            inicial={e.titulo}
            className="imagen-celda-nombre"
            onFin={(texto) => {
              onRenombrar(texto)
              requestAnimationFrame(() => propio.current?.focus({ preventScroll: true }))
            }}
          />
        ) : (
          <span className="imagen-celda-titulo" title={e.titulo}>
            {e.titulo}
          </span>
        )}
        <span className="imagen-celda-datos">
          {mostrarOrigen && (
            <span className="imagen-origen" title={e.origen === 'estudio' ? 'Del estudio' : 'De un chat'}>
              <Icono de={e.origen === 'estudio' ? 'imagen' : 'hilo'} />
              <span className="biblioteca-oculto">{e.origen === 'estudio' ? 'Del estudio' : 'De un chat'}</span>
            </span>
          )}
          <MetadatosImagen
            imagen={{ creada: e.fecha, origen: e.editada ? 'editada' : undefined }}
            quien={e.modelo ?? e.estilo}
            corta
          />
        </span>
      </div>
    </li>
  )
}

/**
 * Las acciones de una imagen, en un menú bajo su botón «Más» (el de la tarjeta, o el del editor): ↑ y ↓ las recorren,
 * Intro elige, Esc y Tab lo cierran (Esc devuelve el foco a su botón), y un clic fuera también.
 */
export function MenuAcciones({
  acciones,
  titulo,
  onCerrar
}: {
  acciones: AccionImagen[]
  titulo: string
  onCerrar(volver: boolean): void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const cerrar = useRef(onCerrar)
  cerrar.current = onCerrar
  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])]
  useEffect(() => {
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true })
    menu.current?.scrollIntoView({ block: 'nearest' })
    const fuera = (ev: PointerEvent) => {
      const dentro = menu.current?.contains(ev.target as Node)
      const disparador = (ev.target as HTMLElement).closest?.('[aria-haspopup="menu"]')
      if (!dentro && !disparador) cerrar.current(false)
    }
    addEventListener('pointerdown', fuera)
    return () => removeEventListener('pointerdown', fuera)
  }, [])
  function tecla(ev: KeyboardEvent<HTMLDivElement>) {
    const hay = items()
    const i = hay.indexOf(document.activeElement as HTMLElement)
    const ir = (j: number) => {
      ev.preventDefault()
      hay[(j + hay.length) % hay.length]?.focus()
    }
    ev.stopPropagation()
    if (ev.key === 'ArrowDown') ir(i + 1)
    else if (ev.key === 'ArrowUp') ir(i - 1)
    else if (ev.key === 'Home') ir(0)
    else if (ev.key === 'End') ir(hay.length - 1)
    else if (ev.key === 'Escape') {
      ev.preventDefault()
      onCerrar(true)
    } else if (ev.key === 'Tab') onCerrar(false)
  }
  const elegir = (a: AccionImagen) => {
    // Las que abren un diálogo o el visor se ocupan del foco; las demás lo devuelven a la tarjeta.
    onCerrar(!['ver', 'video', 'borrar', 'editar', 'reutilizar', 'hilo', 'renombrar'].includes(a.clave))
    a.hacer?.()
  }
  return (
    <div ref={menu} className="imagen-menu" role="menu" aria-label={`Acciones de «${titulo}»`} onKeyDown={tecla}>
      {acciones.map((a) =>
        a.href ? (
          <a key={a.clave} role="menuitem" href={a.href} download={a.descarga ?? true} onClick={() => onCerrar(true)}>
            <Icono de={a.icono} />
            {a.texto}
          </a>
        ) : (
          <button
            key={a.clave}
            type="button"
            role="menuitem"
            className={a.peligro ? 'peligro' : undefined}
            disabled={a.desactivada}
            onClick={() => elegir(a)}
          >
            <Icono de={a.icono} />
            {a.texto}
          </button>
        )
      )}
    </div>
  )
}

/** «Mis imágenes» (`#/mis-imagenes`): la biblioteca con las de los chats, en su propia página. */
export function MisImagenes({ cards, sessions }: { cards: Card[]; sessions: SessionMeta[] }) {
  const [cuenta, setCuenta] = useState<{ chats?: number; coinciden?: number }>({})
  return (
    <Galeria
      titulo="Mis imágenes"
      cuenta={
        cuenta.chats === undefined ? 'Buscando las imágenes terminadas…' : textoCuenta(cuenta.chats, cuenta.coinciden)
      }
    >
      <BibliotecaImagenes cards={cards} sessions={sessions} onCuenta={setCuenta} />
    </Galeria>
  )
}
