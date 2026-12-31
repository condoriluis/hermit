import { memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { snapTiempo } from '../../shared/editor-clips'
import { type LineaDeVoz, repartirCarrilesAudio } from '../../shared/recortes'
import type { Tira } from '../../shared/tiras'
import { bajarArchivo } from './api'
import { Icono } from './Iconos'
import { useTextos } from './idioma'
import { mmss } from '../../shared/formato'
import { crearPuntero, GuiaSnap, LineaFantasma } from './LineaFantasma'
import { type Medio, medioDe, MIME_ENCIMA, MIME_MEDIO } from './PanelMedios'
import { type LineaElegida, PistaVoz } from './PistaVoz'
import {
  type AltosPistas,
  altoDePista,
  altoElegido,
  altoMinimo,
  CLAVE_ALTO,
  CLAVE_ALTOS_PISTAS,
  conAltoDePista,
  leerAlto,
  leerAltosPistas,
  type Limites,
  limitesLinea,
  MARCO_MONITOR,
  PASO_BORDE_MS,
  pasoEnBorde
} from './linea-tiempo-alto'
import { type AudioMotor, type Reloj, useTiempo } from './Monitor'
import { type FundidosDeTramo, nivelEn, type Onda, picoEntre, sonidoDeTramo, type TramoDeOnda } from './onda-clip'
import { altoDePico, BANDA_NORMAL, bandaDeNivel, cajaDeOnda, FRANJA_NOMBRE } from './onda-color'
import { BALDOSA, baldosasEnVista, useOnda } from './ondas'
import { textos as textosDe } from './textos/index.ts'
import { TiraClip } from './TiraClip'
import { recordar } from './recordado'
import './LineaDeTiempo.css'

/**
 * La línea de tiempo del estudio, la misma para todos los estilos y en todas las fases: la regla, las escenas, las piezas
 * (cada texto, imagen o 3D en el tramo en que se ve, en carriles) y la onda de lo que suena, con el cabezal. Se maneja como la de un editor de video: clic para ir a un segundo, arrastrar para
 * recorrer el video oyéndolo, Shift+arrastrar para marcar un tramo y Ctrl+rueda (o los botones) para acercar. Un clic en
 * una escena o una pieza la elige para pedir un cambio. El cabezal solo se mueve con el video o con el usuario.
 *
 * Su alto lo marca el divisor de arriba, entre el monitor y la línea (`linea-tiempo-alto.ts`): sin tocarlo, mide lo que
 * sus filas hasta dejarle a la imagen su mínimo. Si las filas no caben, las pistas se desplazan de arriba abajo dentro de
 * la línea; la regla y las filas Texto y Video se quedan fijas arriba, y los nombres de las pistas acompañan a su fila.
 * En una ventana tan baja que las fijas taparían a las demás, solo se queda la regla. Con un gesto abierto, ni el alto ni
 * eso cambian: la imagen no se mueve mientras se arrastra.
 */

/** Una escena en la línea de tiempo, en segundos. `marca`: su número o su id (`b06`); `cuadro`: su miniatura, si la tiene. `escena`: su id si la plantilla lo da (edicion.json, V8). */
export type Clip = {
  id: string
  marca: string
  nombre: string
  desde: number
  hasta: number
  cuadro?: ReactNode
  title?: string
  escena?: string
  /** Su tira de fotogramas, armada con el índice de su fuente (`TiraClip`). */
  tira?: Tira
  /** Una foto de la pista principal (Spec 15.I): su imagen, repetida a lo largo del bloque como una tira. */
  foto?: string
  badge?: string
  /** El audio del clip `clip` (editor de clips): `enlazado` va con su imagen; `separado`, sus pistas van solas. */
  audio?: { clip: string; estado: 'enlazado' | 'separado' }
}

/** Lo que suena, ya como archivo de la carpeta del hilo. */
export type Pista = Omit<AudioMotor, 'src'> & { ruta: string }

/** Clip de texto, subtítulo, o imagen o efecto encima en timeline. */
export type TextoClip = {
  id: string
  tipo: 'texto' | 'sub' | 'imagen' | 'efecto'
  texto: string
  desde: number
  hasta: number
  fila?: number
  /** Una capa que declaró el estilo (`ref`): se ve y se elige, pero no se mueve ni se recorta (Spec 15.O). */
  fija?: boolean
  /** Su tipo de capa, si no es un texto: una tarjeta o un material. */
  capa?: 'tarjeta' | 'material'
  /** Una capa del estilo que se edita (Spec 15.P): se mueve y se recorta como un texto propio. */
  delEstilo?: boolean
  /** Una foto o un clip del estilo (`fija`): su tramo no se mueve, pero en el inspector se pone otro en su lugar. */
  seCambia?: boolean
  /** Esa capa ya no es como la hizo el estilo: lleva la marca «cambiada». */
  cambiada?: boolean
  /** Lo que el Editor avisa de ella (no cabe, se tapa con otra, falta su archivo): lleva la marca de aviso (issue 186). */
  aviso?: string
  /** La miniatura de una imagen. */
  foto?: string
}

/** Clip de audio en timeline (audio de clip enlazado, audio separado o música). */
export type AudioClip = FundidosDeTramo & {
  id: string
  nombre: string
  src: string
  desde: number
  hasta: number
  inicioFuente?: number
  /** Dónde acaba en su fuente; sin él (o 0), sigue hasta el final. */
  finFuente?: number
  duracionFuente?: number
  volumen?: number
  silencio?: boolean
  ducking?: number
  origenClip?: string
  /** Fila de audio elegida a mano; sin ella se reparte sola por solape. */
  carril?: number
  esSeparado?: boolean
  /** Velocidad del tramo (la de su clip): un segundo de línea son `velocidad` de fuente. */
  velocidad?: number
  /** Suena al revés, de `finFuente` a `inicioFuente`: su onda se dibuja así. */
  reversa?: boolean
  /** El bloque de video con el que va, si va enlazado: el clic en el audio lo elige. */
  bloque?: string
}

/** Modo recorte (los videos de clips, `RecortesClip.tsx`): manijas en los bordes de cada escena para arrastrar su
 *  inicio/fin, una marca en cada unión para elegir la transición, y la tijera: un clic en un clip marca el
 *  punto de corte con su línea vertical y sus opciones. `dt` son segundos de la línea; `fase` marca el arrastre. */
export type Editar = {
  onBorde(
    id: string,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ): void
  onUnion(i: number): void
  /** La transición que se exporta en la unión tras la escena `i`, para su marca; vacía si es un corte. */
  union?(i: number): string
  /** Un clic en la línea: `t` es el segundo marcado (el punto de corte) y `pista` sobre cuál cayó
   *  (video o audio: cada una corta lo suyo); sin `t`, el clic soltó la marca. */
  onMarca?(t?: number, pista?: 'video' | 'audio'): void
  /** El segundo marcado para cortar, si lo hay: dibuja la línea vertical y las opciones. */
  marca?: number
  /** La pista sobre la que cayó la marca: el corte afecta solo a ella. */
  marcaPista?: 'video' | 'audio'
  /** «Cortar»: parte el bloque en dos en la marca (o en el cabezal), sin quitar nada. */
  dividir?(): void
  puedeDividir?: boolean
  /** Quita lo que hay a un lado de la marca dentro del bloque (`izq`/`der`). */
  alLado?(lado: 'izq' | 'der'): void
  onSepararAudio?(): void
  /** «Separar audio» o «Enlazar audio» del clip `clip`, desde el menú del clic derecho de su bloque o de su audio. */
  onAlternarAudio?(clip: string): void
  puedeSepararAudio?: boolean
  audioYaSeparado?: boolean
  onEliminar?(): void
  puedeEliminar?: boolean
  onDuplicar?(): void
  puedeDuplicar?: boolean
  onCongelar?(): void
  puedeCongelar?: boolean
  onReordenar?(id: string, destinoIndex: number): void
  seleccionExtra?: string[]
  onToggleMulti?(id: string): void
  videoOculto?: boolean
  videoBloqueado?: boolean
  onToggleOcultarVideo?(): void
  onToggleBloquearVideo?(): void
  pistaAudioSilenciada?: boolean
  audioBloqueado?: boolean
  onToggleSilencioPista?(carril: number | 'voz'): void
  onToggleBloquearAudio?(carril: number | 'voz'): void
  onAgregarTexto?(): void
  /** Soltar un elemento del panel Medios en el segundo `t`: sobre una fila de audio (`carril`), una imagen en la fila
   *  Imágenes (`encima`) o, una transición, en la unión más cercana (`union`). */
  onSoltarMedio?(m: Medio, t: number, donde: { carril?: number | 'voz'; union?: number; encima?: boolean }): void
  /** Soltar archivos de la computadora en el segundo `t` (Spec 15.I): se importan al proyecto y entran ahí. `encima`:
   *  en la fila Imágenes. */
  onSoltarArchivos?(archivos: File[], t: number, encima: boolean): void
  onAbrirSubtitulos?(): void
  onTextoMover?(
    t: TextoClip,
    nuevoDesde: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean; fila?: number }
  ): void
  onTextoBorde?(
    t: TextoClip,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ): void
  onAudioVolumen?(a: AudioClip, volumen: number, fase: 'inicio' | 'mover' | 'fin'): void
  onAudioFade?(a: AudioClip, lado: 'ini' | 'fin', segs: number, fase: 'inicio' | 'mover' | 'fin'): void
  onAudioMover?(
    a: AudioClip,
    nuevoDesde: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ): void
  onAudioBorde?(
    a: AudioClip,
    lado: 'ini' | 'fin',
    dt: number,
    fase: 'inicio' | 'mover' | 'fin',
    opt?: { porSeg: number; sinSnap: boolean }
  ): void
  /** Soltar un audio sobre otra fila de la línea: `carril` es su índice, `'voz'` la fila del audio de los clips. */
  onAudioCarril?(a: AudioClip, carril: number | 'voz'): void
  undo?(): void
  redo?(): void
  canUndo?: boolean
  canRedo?: boolean
  snap?: boolean
  onToggleSnap?(): void
  snapPuntos?: number[]
  snapGuia?: number | null
}

const MAX_POR_SEGUNDO = 960 // a tope, un fotograma de 30 fps mide ~32 px: se ve el cuadro exacto del corte
/** Los carriles de piezas, como mucho: lo que no cabe se pone encima del que acaba antes. */
const MAX_CARRILES = 5
const ALTO_CARRIL = 15
const ALTO_TEXTO = 24
/** La fila «Voz» (las líneas de la voz generada): una línea de texto, como la fila Texto. */
const ALTO_VOZ = 30
const PASOS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
/** Lo que se mueve un clip apretado (px) antes de que el gesto deje de ser un clic y pase a reordenarlo. */
const UMBRAL_REORDEN = 8

/**
 * Dónde caería el clip `id` soltado en el segundo `t`: delante del primer clip cuya mitad queda después de `t`, o al
 * final. `xDrop` es el segundo de esa unión, para la marca; `cambia` es falso si cae junto a sí mismo (el orden queda).
 */
export function soltarClip(
  escenas: Clip[],
  id: string,
  t: number
): { destino: number; xDrop: number; cambia: boolean } {
  let destino = escenas.length
  let xDrop = escenas[escenas.length - 1]?.hasta ?? 0
  for (let i = 0; i < escenas.length; i++) {
    if (t < (escenas[i].desde + escenas[i].hasta) / 2) {
      destino = i
      xDrop = escenas[i].desde
      break
    }
  }
  const desde = escenas.findIndex((c) => c.id === id)
  return { destino, xDrop, cambia: destino !== desde && destino !== desde + 1 }
}

export function LineaDeTiempo(props: {
  sessionId: string
  duracion: number
  reloj: Reloj
  playing: boolean
  escenas: Clip[]
  piezas: Clip[]
  pistas: Pista[]
  audios?: AudioClip[]
  textos?: TextoClip[]
  /** Las imágenes encima del video (Spec 15.J2), cada una con su fila: la de más abajo va delante. */
  imagenes?: TextoClip[]
  /** Los efectos encima del video (Spec 15.K2), igual. */
  efectos?: TextoClip[]
  /** El texto, el subtítulo, la imagen o el efecto elegido. */
  textoElegido?: string
  onTexto?(t: TextoClip): void
  rango?: [number, number]
  /** La escena elegida para pedir un cambio, y en la que trabaja el agente. */
  elegida?: string
  agente?: string
  /** La pieza elegida (un clic en ella o en el cuadro). */
  pieza?: string
  audioElegido?: string
  /** Las demás piezas de audio elegidas junto a `audioElegido` (Ctrl+clic). */
  audioExtras?: string[]
  /** Estado por fila de audio (`voz` o número): silenciada/bloqueada/mudos. */
  audioPistas?: Record<string, { silenciada?: boolean; bloqueada?: boolean; mudos?: string[] }>
  /** Lo que dice la pista de escenas mientras no hay ninguna. */
  sinEscenas: string
  /** Hay un gesto abierto que cambia la edición (`arrastreInicio` / `arrastreFin` de `useRecortes`). */
  gesto: boolean
  /** Ir a un segundo (clic) o recorrer el video arrastrando (`fin` al soltar). */
  onIr(t: number, o: { recorriendo: boolean; fin?: boolean }): void
  /** Un tramo marcado con Shift+arrastrar (`fin` al soltar), o ninguno. */
  onRango(r: [number, number] | undefined, fin?: boolean): void
  onEscena(c: Clip): void
  onPieza(c: Clip): void
  onAudio?(a: AudioClip, multi?: boolean): void
  /** Modo recorte (los videos de clips): ver `Editar`. */
  editar?: Editar
  /** Onda de audio en modo clips. */
  ondaSrc?: (src: string) => string
  /** La portada del video (`PortadaClip`): va en la cabecera de la fila Video, fuera del eje del tiempo. */
  portada?: ReactNode
  /** La voz generada (Spec 15.D): sus líneas van en la fila «Voz», bajo Video; un clic elige una. */
  voz?: { lineas: LineaDeVoz[]; elegida?: LineaElegida; onElegir(l: LineaDeVoz): void }
  /** El proyecto vacío (Spec 15.I): toda la línea es donde se sueltan los primeros videos, fotos o música, con
   *  «Importar» para elegirlos de la computadora. */
  vacia?: { onImportar(): void; importando?: boolean }
}) {
  const t = useTextos('linea')
  const base = useTextos('base')
  const { duracion } = props
  const raiz = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const nombres = useRef<HTMLDivElement>(null)
  const pistasRef = useRef<HTMLDivElement>(null)
  // Lo que mide la barra de desplazamiento de abajo: la columna de nombres la suma a su pie para que, desplazadas hasta
  // el final, las dos columnas sigan alineadas.
  const [barraAbajo, setBarraAbajo] = useState(0)
  const [ancho, setAncho] = useState(0)
  const [izq, setIzq] = useState(0)
  // Ajustada, el video entero cabe a lo ancho; acercar la suelta. El zoom es de cada video: al cambiar de hilo se reinicia.
  const [zoom, setZoom] = useState<number | null>(null)
  useEffect(() => setZoom(null), [props.sessionId])
  // Mientras dura un gesto (`gesto`: un recorte, un deslizador), la escala ajustada es la de antes de empezarlo, aunque
  // cambie la duración: el borde que se recorta sigue bajo el puntero y no se vuelve a dibujar todo en cada paso. Al
  // terminar, como sea, se ajusta una vez. Lo que se escribe o se cambia con el teclado no es un gesto: ajusta en cada paso.
  const escalaAjustada = useRef<number | null>(null)
  if (!props.gesto || escalaAjustada.current === null)
    escalaAjustada.current = duracion > 0 && ancho > 0 ? ancho / duracion : null
  const ajustado = escalaAjustada.current ?? 20
  const porSeg = Math.max(ajustado, Math.min(MAX_POR_SEGUNDO, zoom ?? 0))
  // Un audio o una imagen puede seguir después del video (no se corta al añadirlo): la línea llega hasta su final, y lo que pasa del
  // video se ve sombreado, porque no se exporta.
  const largo = Math.max(
    duracion,
    ...[...(props.audios ?? []), ...(props.imagenes ?? []), ...(props.efectos ?? [])].map((a) => a.hasta)
  )
  const total = Math.max(ancho, Math.ceil(largo * porSeg))

  useLayoutEffect(() => {
    const el = scroller.current!
    const medir = () => {
      setAncho(el.clientWidth)
      setBarraAbajo(el.offsetHeight - el.clientHeight)
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Con la vista ajustada, el borde final de un clip que crece más allá de la vista se sigue viendo: la vista va con él, y
  // al terminar vuelve a donde estaba. Con el zoom a mano no se mueve sola.
  const estirado = useRef<{ id: string; izq: number; va: number } | null>(null)
  useLayoutEffect(() => {
    const b = estirado.current
    if (!b) return
    const hasta = props.escenas.find((c) => c.id === b.id)?.hasta
    const va = props.gesto && !zoom && hasta !== undefined ? Math.max(b.izq, hasta * porSeg - ancho) : b.izq
    if (va !== b.va) scroller.current!.scrollLeft = b.va = va
    if (!props.gesto) estirado.current = null
  }, [props.gesto, props.escenas, zoom, porSeg, ancho])

  /** Acerca o aleja dejando quieto el segundo bajo `x` (en píxeles desde el borde de la vista). */
  function acercar(factor: number, x = ancho / 2) {
    const el = scroller.current!
    const t = (el.scrollLeft + x) / porSeg
    const nuevo = Math.max(ajustado, Math.min(MAX_POR_SEGUNDO, porSeg * factor))
    const libre = nuevo > ajustado * 1.001 ? nuevo : null
    setZoom(libre)
    requestAnimationFrame(() => (el.scrollLeft = t * nuevo - x))
  }

  // Ctrl+rueda acerca; la rueda sola desplaza a lo largo. Shift+rueda sube y baja las pistas cuando no caben (también la
  // rueda sobre sus nombres).
  useEffect(() => {
    const el = scroller.current!
    const rueda = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        acercarRef.current(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - el.getBoundingClientRect().left)
      } else if (e.shiftKey) {
        // Con Shift, el sistema a veces ya lo manda de lado (`deltaX`).
        e.preventDefault()
        el.scrollTop += e.deltaY || e.deltaX
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
      }
    }
    el.addEventListener('wheel', rueda, { passive: false })
    return () => el.removeEventListener('wheel', rueda)
  }, [])
  const acercarRef = useRef(acercar)
  acercarRef.current = acercar

  // El alto: el espacio es el del monitor más el de la línea (del borde de arriba del monitor al final del estudio), y el
  // marco, lo del monitor que no es imagen. Sin el monitor al lado, no hay tope.
  const [espacio, setEspacio] = useState(0)
  const [marco, setMarco] = useState(MARCO_MONITOR)
  const vigia = useRef<{ ro: ResizeObserver; centro: Element | null; caja: Element | null } | null>(null)
  const medirEspacio = () => {
    const padre = raiz.current?.parentElement
    const centro = padre?.querySelector<HTMLElement>(':scope > .estudio-centro')
    const caja = centro?.querySelector('.monitor-marco:not(.flotante) .monitor-caja')
    // Con medidas de maquetación, no de pantalla: la entrada animada del monitor lo desplaza un momento.
    setEspacio(padre && centro?.offsetParent === padre ? padre.clientHeight - centro.offsetTop : 0)
    // Aplastada a cero no dice cuánto ocupa lo de alrededor.
    setMarco(centro && caja?.clientHeight ? centro.clientHeight - caja.clientHeight : MARCO_MONITOR)
  }
  const medirRef = useRef(medirEspacio)
  medirRef.current = medirEspacio
  // El estudio cambia con la ventana; el monitor, cuando cambian las filas de arriba (la cabecera, las fases); la caja de
  // la imagen, además, cuando la barra pasa a dos líneas.
  useLayoutEffect(() => {
    const ro = new ResizeObserver(() => medirRef.current())
    if (raiz.current?.parentElement) ro.observe(raiz.current.parentElement)
    vigia.current = { ro, centro: null, caja: null }
    return () => ro.disconnect()
  }, [])
  // El monitor puede ser otro (Editor o Exportado): se vigila el que haya.
  useLayoutEffect(() => {
    const v = vigia.current
    const centro = raiz.current?.parentElement?.querySelector(':scope > .estudio-centro') ?? null
    const caja = centro?.querySelector('.monitor-caja') ?? null
    if (!v || (centro === v.centro && caja === v.caja)) return
    for (const e of [v.centro, v.caja]) if (e) v.ro.unobserve(e)
    for (const e of [centro, caja]) if (e) v.ro.observe(e)
    v.centro = centro
    v.caja = caja
    medirRef.current()
  })
  // El alto elegido con el divisor, recordado en esta computadora; `null`, automático.
  const [alto, setAlto] = useState(() => {
    try {
      return leerAlto(localStorage.getItem(CLAVE_ALTO))
    } catch {
      return null
    }
  })
  useEffect(() => {
    recordar(CLAVE_ALTO, JSON.stringify({ alto }))
  }, [alto])
  const [divisorActivo, setDivisorActivo] = useState(false)
  // El alto de cada pista de audio, recordado aparte en esta computadora (`linea-tiempo-alto.ts`).
  const [altosPistas, setAltosPistas] = useState<AltosPistas>(() => {
    try {
      return leerAltosPistas(localStorage.getItem(CLAVE_ALTOS_PISTAS))
    } catch {
      return {}
    }
  })
  useEffect(() => {
    recordar(CLAVE_ALTOS_PISTAS, JSON.stringify(altosPistas))
  }, [altosPistas])
  const [pistaActiva, setPistaActiva] = useState<string | null>(null)

  // Arrastrar: recorrer (o marcar un tramo con Shift). Un clic sin moverse sobre una escena la elige. En modo recorte, un
  // clip apretado es `clip` (aún un clic) hasta pasar `UMBRAL_REORDEN`; entonces el gesto entero lo reordena (`reordenar`):
  // el cabezal se queda donde se apretó y la marca `soltarEn` dice dónde caerá. Escape o un puntero perdido lo cancelan.
  const arrastre = useRef<{
    modo: 'recorrer' | 'tramo' | 'clip' | 'reordenar'
    desde: number
    x: number
    movido: boolean
    clip?: Clip
    pieza?: Clip
    audio?: AudioClip
    /** Mientras se aprieta un clip: Escape cancela. */
    tecla?: (e: KeyboardEvent) => void
  } | null>(null)
  const [soltarEn, setSoltarEn] = useState<{ id: string; xDrop: number } | null>(null)
  // El segundo bajo el puntero: no es estado, para que mover el ratón no renderice la línea entera.
  const [puntero] = useState(crearPuntero)
  // Al ajustarse la escala tras un gesto, bajo el puntero queda otro segundo: la línea fantasma se va hasta que se mueva.
  const alAgarrar = useRef(porSeg)
  useLayoutEffect(() => {
    if (props.gesto) alAgarrar.current = porSeg
    else if (alAgarrar.current !== porSeg) puntero.poner(null, null)
  }, [props.gesto])
  const [infoAbierta, setInfoAbierta] = useState(false)
  const infoWrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!infoAbierta) return
    const cerrar = (e: MouseEvent) => {
      if (infoWrap.current && !infoWrap.current.contains(e.target as Node)) setInfoAbierta(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoAbierta(false)
    }
    addEventListener('mousedown', cerrar)
    addEventListener('keydown', esc)
    return () => {
      removeEventListener('mousedown', cerrar)
      removeEventListener('keydown', esc)
    }
  }, [infoAbierta])

  const snapMarca = (t: number, sinSnap = false) =>
    props.editar?.snap && !sinSnap
      ? snapTiempo(t, { activo: true, puntos: props.editar.snapPuntos ?? [], porSeg, max: duracion })
      : { t, snapped: false }
  const tiempoEn = (clientX: number) => {
    const el = scroller.current!
    return Math.max(0, Math.min(duracion, (clientX - el.getBoundingClientRect().left + el.scrollLeft) / porSeg))
  }
  const clipEn = (el: EventTarget) => {
    const id = (el as HTMLElement).closest<HTMLElement>('.clip')?.dataset.id
    return id ? props.escenas.find((c) => c.id === id) : undefined
  }
  const piezaEn = (el: EventTarget) => {
    const id = (el as HTMLElement).closest<HTMLElement>('.pieza')?.dataset.id
    return id ? props.piezas.find((c) => c.id === id) : undefined
  }
  const audioEn = (el: EventTarget) => {
    const id = (el as HTMLElement).closest<HTMLElement>('.audio-clip')?.dataset.id
    return id ? (props.audios ?? []).find((c) => c.id === id) : undefined
  }

  /** Termina el gesto sin aplicarlo: el cabezal se queda donde se apretó. */
  function cancelar() {
    const a = arrastre.current
    arrastre.current = null
    puntero.poner(puntero.t(), null)
    setSoltarEn(null)
    if (a?.tecla) removeEventListener('keydown', a.tecla)
    if (a && (a.modo === 'clip' || a.modo === 'reordenar')) props.onIr(a.desde, { recorriendo: true, fin: true })
  }

  function abajo(e: React.PointerEvent) {
    if (e.button !== 0 || !duracion || (e.target as HTMLElement).closest('.linea-barra')) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const t = tiempoEn(e.clientX)
    const clip = clipEn(e.target)
    const reordena =
      !!clip && !!props.editar?.onReordenar && !props.editar.videoBloqueado && !e.shiftKey && !e.ctrlKey && !e.metaKey
    arrastre.current = {
      modo: e.shiftKey ? 'tramo' : reordena ? 'clip' : 'recorrer',
      desde: t,
      x: e.clientX,
      movido: false,
      clip,
      pieza: piezaEn(e.target),
      audio: audioEn(e.target)
    }
    if (reordena) {
      const tecla = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') cancelar()
      }
      arrastre.current.tecla = tecla
      addEventListener('keydown', tecla)
    }
    if (e.shiftKey) props.onRango([t, t])
    else props.onIr(t, { recorriendo: true })
  }
  function mover(e: React.PointerEvent) {
    if (!duracion) return
    const tRaw = tiempoEn(e.clientX)
    // Con un gesto abierto, la única guía es la de lo que se arrastra: la del puntero diría un segundo donde no está.
    const s =
      props.editar && !arrastre.current && !props.gesto ? snapMarca(tRaw, e.shiftKey) : { t: tRaw, snapped: false }
    puntero.poner(s.t, s.snapped ? s.t : null)
    const a = arrastre.current
    if (!a) return
    if (a.clip && (a.modo === 'clip' || a.modo === 'reordenar')) {
      if (a.modo === 'clip') {
        if (Math.abs(e.clientX - a.x) <= UMBRAL_REORDEN) return
        a.modo = 'reordenar'
        a.movido = true
      }
      setSoltarEn({ id: a.clip.id, xDrop: soltarClip(props.escenas, a.clip.id, tRaw).xDrop })
    } else {
      if (Math.abs(e.clientX - a.x) > 3) a.movido = true
      if (a.modo === 'tramo') props.onRango([Math.min(a.desde, tRaw), Math.max(a.desde, tRaw)])
      else props.onIr(tRaw, { recorriendo: true })
    }
    // Arrastrando junto al borde, la vista se desplaza sola.
    const el = scroller.current!
    const box = el.getBoundingClientRect()
    if (e.clientX > box.right - 24) el.scrollLeft += 12
    else if (e.clientX < box.left + 24) el.scrollLeft -= 12
  }
  function arriba(e: React.PointerEvent) {
    const a = arrastre.current
    if (!a) return
    const t = tiempoEn(e.clientX)
    if (a.modo === 'reordenar' && a.clip) {
      cancelar()
      const s = soltarClip(props.escenas, a.clip.id, t)
      if (s.cambia) props.editar?.onReordenar?.(a.clip.id, s.destino)
      return
    }
    arrastre.current = null
    puntero.poner(puntero.t(), null)
    if (a.tecla) removeEventListener('keydown', a.tecla)
    if (a.modo === 'tramo') {
      const [x, y] = [Math.min(a.desde, t), Math.max(a.desde, t)]
      // En videos de clips el tramo es para la tijera: vale hasta un fotograma; para pedir un cambio al agente, 0,2 s.
      const minimo = props.editar ? 0.02 : 0.2
      return props.onRango(y - x >= minimo ? [x, y] : undefined, true)
    }
    props.onIr(t, { recorriendo: true, fin: true })
    if (!a.movido) {
      const tMarca = snapMarca(t, e.shiftKey).t
      if ((e.ctrlKey || e.metaKey) && a.clip && props.editar?.onToggleMulti) {
        props.editar.onToggleMulti(a.clip.id)
        return
      }
      // En modo recorte el clic en un clip/audio marca el punto de corte en su pista; el clic fuera suelta la marca.
      if (props.editar?.onMarca) {
        if (a.clip || a.pieza) props.editar.onMarca(tMarca, 'video')
        else if (a.audio) props.editar.onMarca(tMarca, 'audio')
        else props.editar.onMarca()
      } else if (a.clip) props.onEscena(a.clip)
      if (a.audio && props.onAudio) props.onAudio(a.audio)
      if (a.pieza) props.onPieza(a.pieza)
    }
  }

  // Soltar algo del panel Medios: la línea marca dónde caerá (con el snap: cabezal y bordes) y, si es una transición,
  // la unión más cercana. Lo que se arrastra se sabe por su tipo (`MIME_MEDIO-<tipo>`): sus datos solo se leen al soltar.
  // Una imagen también puede ir encima: mientras pasa por la línea se ve la fila Imágenes, aunque aún no haya ninguna.
  const [soltarMedio, setSoltarMedio] = useState<{
    t: number
    transicion?: boolean
    imagen?: boolean
    encima?: boolean
    efecto?: boolean
  } | null>(null)
  const sobreImagenes = (e: React.DragEvent) => !!(e.target as HTMLElement).closest?.('.pista-imagenes')
  const marcarSoltar = (d: NonNullable<typeof soltarMedio>) =>
    setSoltarMedio((antes) =>
      antes?.t === d.t &&
      antes.transicion === d.transicion &&
      antes.imagen === d.imagen &&
      antes.encima === d.encima &&
      antes.efecto === d.efecto
        ? antes
        : d
    )
  function dondeSoltar(e: React.DragEvent) {
    const transicion = e.dataTransfer.types.includes(`${MIME_MEDIO}-transicion`)
    const t = snapMarca(tiempoEn(e.clientX), e.shiftKey).t
    if (transicion) {
      let union: number | undefined
      for (let i = 0; i < props.escenas.length - 1; i++)
        if (union === undefined || Math.abs(props.escenas[i].hasta - t) < Math.abs(props.escenas[union].hasta - t))
          union = i
      return { transicion, union, t: union === undefined ? t : props.escenas[union].hasta }
    }
    const fila = (e.target as HTMLElement).closest?.<HTMLElement>('.pista-audio-clips')?.dataset.carril
    const carril = fila === undefined ? undefined : fila === 'voz' ? ('voz' as const) : Number(fila)
    return { transicion, t, carril, encima: sobreImagenes(e) }
  }
  /** Lo que se arrastra son archivos de la computadora (no algo del panel). */
  const sonArchivos = (e: React.DragEvent) =>
    !!props.editar?.onSoltarArchivos &&
    e.dataTransfer.types.includes('Files') &&
    !e.dataTransfer.types.includes(MIME_MEDIO)
  function sobreLinea(e: React.DragEvent) {
    if (sonArchivos(e)) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      marcarSoltar({
        t: snapMarca(tiempoEn(e.clientX), e.shiftKey).t,
        imagen: [...e.dataTransfer.items].some((i) => i.type.startsWith('image/')),
        encima: sobreImagenes(e)
      })
      return
    }
    if (!props.editar?.onSoltarMedio || !e.dataTransfer.types.includes(MIME_MEDIO)) return
    const d = dondeSoltar(e)
    if (d.transicion && d.union === undefined) return setSoltarMedio(null)
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    desplazarEnBorde(e.clientY)
    marcarSoltar({
      t: d.t,
      transicion: d.transicion,
      imagen: e.dataTransfer.types.includes(MIME_ENCIMA),
      encima: d.encima,
      efecto: e.dataTransfer.types.includes(`${MIME_MEDIO}-efecto`)
    })
  }
  function soltar(e: React.DragEvent) {
    if (sonArchivos(e)) {
      setSoltarMedio(null)
      e.preventDefault()
      const archivos = [...e.dataTransfer.files]
      const t = snapMarca(tiempoEn(e.clientX), e.shiftKey).t
      if (archivos.length) props.editar?.onSoltarArchivos?.(archivos, t, sobreImagenes(e))
      return
    }
    const m = medioDe(e.dataTransfer.getData(MIME_MEDIO))
    setSoltarMedio(null)
    if (!m || !props.editar?.onSoltarMedio) return
    e.preventDefault()
    const d = dondeSoltar(e)
    props.editar.onSoltarMedio(m, d.t, { carril: d.carril, union: d.union, encima: d.encima })
  }

  const paso = PASOS.find((s) => s * porSeg >= 72) ?? 1200
  const primera = Math.floor(izq / porSeg / paso) * paso
  const marcas: number[] = []
  for (let t = primera; t <= Math.min(largo, (izq + ancho) / porSeg + paso); t += paso)
    marcas.push(Math.round(t * 100) / 100)

  // Las pistas que hay: las escenas si las marca el video (o mientras no hay nada), las piezas en cuanto se conocen.
  // La onda del motor (`Ondas`) solo se muestra si trae pistas reales o cuando no hay pista de audio por clips (`audios`),
  // evitando una segunda fila "Audio" vacía en proyectos de clips.
  const carriles = useMemo(() => enCarriles(props.piezas), [props.piezas])
  const nCarriles = carriles.length ? Math.max(...carriles) + 1 : 0
  const audios = props.audios ?? []
  // Carriles de audio: el sonido de los clips comparte la fila «voz»; los audios añadidos se
  // reparten en filas por solape — cada uno cae en la primera donde no pisa a otro— y el que el usuario arrastró
  // a otra fila (`carril`) se queda fija ahí. Mientras se arrastra, la pieza queda fijada a su fila de origen
  // (sin saltar a mitad del gesto) y un fantasma la dibuja en la fila que quedaría debajo del puntero.
  const [arrAudio, setArrAudio] = useState<{ id: string; carril: number | 'voz' } | null>(null)
  const [arrDestino, setArrDestino] = useState<string | undefined>(undefined)
  const carrilesAudio = useMemo(() => {
    type Carril = { key: number | 'voz'; items: AudioClip[] }
    const base = arrAudio ? audios.filter((x) => x.id !== arrAudio.id) : audios
    const salida: Carril[] = repartirCarrilesAudio(base)
    // La pieza en arrastre queda clavada a la fila donde empezó, aunque su tiempo la haga solapar otra.
    if (arrAudio) {
      const pieza = audios.find((x) => x.id === arrAudio.id)
      if (pieza) {
        for (const g of salida) g.items = g.items.filter((x) => x.id !== pieza.id)
        let g = salida.find((x) => x.key === arrAudio.carril)
        if (!g) {
          g = { key: arrAudio.carril, items: [] }
          salida.push(g)
        }
        g.items.push(pieza)
      }
    }
    return salida
  }, [audios, arrAudio])
  // La pieza que se arrastra, para dibujarla de fantasma en la fila destino.
  const audioFantasma = arrAudio && arrDestino ? audios.find((x) => x.id === arrAudio.id) : undefined
  const textos = props.textos ?? []
  const carrilesTexto = useMemo(() => enCarriles(textos, 24), [textos])
  const nTexto = carrilesTexto.length ? Math.max(...carrilesTexto) + 1 : 0
  const conTextos = textos.length > 0 || !!props.editar
  const mostrarOndas = props.pistas.length > 0 || audios.length === 0
  const conEscenas = props.escenas.length > 0 || (!nCarriles && !audios.length)
  const altoTexto = conTextos ? Math.max(30, nTexto * ALTO_TEXTO + 8) : 0
  const imagenes = props.imagenes ?? []
  const filasImagen = useMemo(() => imagenes.map((im) => im.fila ?? 0), [imagenes])
  const conImagenes = imagenes.length > 0 || !!soltarMedio?.imagen
  const altoImagenes = conImagenes ? Math.max(30, (Math.max(0, ...filasImagen) + 1) * ALTO_TEXTO + 8) : 0
  const efectos = props.efectos ?? []
  const filasEfecto = useMemo(() => efectos.map((ef) => ef.fila ?? 0), [efectos])
  const conEfectos = efectos.length > 0 || !!soltarMedio?.efecto
  const altoEfectos = conEfectos ? Math.max(30, (Math.max(0, ...filasEfecto) + 1) * ALTO_TEXTO + 8) : 0
  const conVoz = !!props.voz?.lineas.length
  // Las filas, en píxeles. Las primeras (la regla, Texto y Video) se quedan fijas arriba al desplazar las demás.
  const alturas = [
    22,
    altoTexto,
    conEscenas ? 88 : 0,
    altoImagenes,
    altoEfectos,
    conVoz ? ALTO_VOZ : 0,
    nCarriles ? nCarriles * ALTO_CARRIL + 8 : 0,
    ...carrilesAudio.map((c) => altoDePista(altosPistas, String(c.key))),
    mostrarOndas ? 42 : 0
  ].filter((h) => h > 0)
  const fijas = 1 + Number(altoTexto > 0) + Number(conEscenas)
  const altoFijo = 22 + altoTexto + (conEscenas ? 88 : 0)
  const filas = {
    gridTemplateRows: alturas.map((h) => `${h}px`).join(' '),
    '--fila-video': `${22 + altoTexto}px`
  } as React.CSSProperties
  // Con un gesto abierto (una pieza, un medio que se suelta, el borde de una pista o el divisor), los límites y el alto
  // son los de antes de empezar: una fila que aparece bajo el puntero no le quita alto a la imagen.
  const enGesto = !!props.gesto || !!soltarMedio || !!arrAudio || !!pistaActiva || divisorActivo
  const quieto = useRef<{ limites: Limites; alto?: number } | null>(null)
  if (!enGesto || !quieto.current)
    quieto.current = { limites: limitesLinea({ espacio, marco, minimo: altoMinimo(alturas, fijas) }) }
  // Al empezar, lo que hay en pantalla es todavía lo de antes del gesto.
  else quieto.current.alto ??= raiz.current?.offsetHeight
  const { limites } = quieto.current

  // El divisor entre el monitor y la línea: arrastrarlo cambia su alto; doble clic vuelve al automático.
  function redimensionar(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const y0 = e.clientY
    const a0 = raiz.current?.offsetHeight ?? 0
    const l = limites
    setDivisorActivo(true)
    const mover = (ev: PointerEvent) => setAlto(altoElegido(a0 - (ev.clientY - y0), l))
    const fin = () => {
      setDivisorActivo(false)
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerup', fin)
      el.removeEventListener('pointercancel', fin)
    }
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerup', fin)
    el.addEventListener('pointercancel', fin)
  }
  // El borde de abajo del nombre de una pista de audio: arrastrarlo cambia el alto de esa fila; doble clic, el de por
  // defecto. Como el divisor, pero de una sola pista.
  function redimensionarPista(e: React.PointerEvent<HTMLDivElement>, clave: string) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const y0 = e.clientY
    const a0 = altoDePista(altosPistas, clave)
    setPistaActiva(clave)
    const mover = (ev: PointerEvent) => setAltosPistas((m) => conAltoDePista(m, clave, a0 + ev.clientY - y0))
    const fin = () => {
      setPistaActiva(null)
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerup', fin)
      el.removeEventListener('pointercancel', fin)
    }
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerup', fin)
    el.addEventListener('pointercancel', fin)
  }
  // Arrastrando junto al borde de abajo, o justo bajo las filas fijas, las pistas se desplazan para llegar a las que no
  // se ven: lo mismo al soltar un medio del panel que al llevar un audio a otra fila. Dice si se movieron.
  const bordeRef = useRef<(y: number) => boolean>(() => false)
  bordeRef.current = (y: number) => {
    const el = scroller.current
    if (!el) return false
    const box = el.getBoundingClientRect()
    const antes = el.scrollTop
    el.scrollTop += pasoEnBorde(y, { arriba: box.top, abajo: box.bottom, fijo: limites.sueltas ? 22 : altoFijo })
    return el.scrollTop !== antes
  }
  const desplazarEnBorde = useCallback((y: number) => bordeRef.current(y), [])
  const tamano: React.CSSProperties =
    enGesto && !divisorActivo
      ? { height: quieto.current.alto }
      : alto !== null
        ? { height: altoElegido(alto, limites) }
        : Number.isFinite(limites.max)
          ? { maxHeight: limites.max }
          : {}

  // Virtualización ligera cuantizada por bandas de 160 px (con 240 px de margen) para evitar re-renders al hacer scroll.
  const pasoV = 160
  const izqVentana = Math.floor(izq / pasoV) * pasoV
  const overscan = porSeg > 0 ? 240 / porSeg : 10
  const visIni = Math.max(0, izqVentana / porSeg - overscan)
  const visFin = ancho > 0 ? (izqVentana + ancho + pasoV) / porSeg + overscan : Number.POSITIVE_INFINITY

  return (
    <div className={`linea${limites.sueltas ? ' sueltas' : ''}`} ref={raiz} style={tamano}>
      {props.vacia && (
        // biome-ignore lint/a11y/noStaticElementInteractions: soltar archivos es arrastre; con teclado, «Importar»
        <div
          className={`linea-vacia${soltarMedio ? ' encima' : ''}`}
          onDragOver={sobreLinea}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltarMedio(null)
          }}
          onDrop={soltar}
        >
          <Icono de="importar" />
          <b>{t.arrastraAqui}</b>
          <span>{t.arrastraAquiAyuda}</span>
          <button type="button" className="primary" disabled={props.vacia.importando} onClick={props.vacia.onImportar}>
            {props.vacia.importando ? t.importando : t.importar}
          </button>
        </div>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: un borde que se arrastra, no una línea de separación */}
      <div
        className={`linea-divisor${divisorActivo ? ' activo' : ''}`}
        role="separator"
        aria-orientation="horizontal"
        aria-label={t.altoLinea}
        title={t.altoLineaAyuda}
        onPointerDown={redimensionar}
        onDoubleClick={() => setAlto(null)}
      />
      <div className="linea-barra">
        <span className="linea-titulo">{t.titulo}</span>
        {props.editar && (
          <>
            <span className="linea-sep" aria-hidden="true" />
            <button
              data-tip={t.deshacerAtajo}
              aria-label={base.deshacer}
              disabled={!props.editar.canUndo}
              onClick={() => props.editar?.undo?.()}
            >
              <Icono de="deshacer" />
            </button>
            <button
              data-tip={t.rehacerAtajo}
              aria-label={t.rehacer}
              disabled={!props.editar.canRedo}
              onClick={() => props.editar?.redo?.()}
            >
              <Icono de="rehacer" />
            </button>
            <span className="linea-sep" aria-hidden="true" />
            <button
              data-tip={t.dividirAtajo}
              aria-label={t.dividir}
              disabled={
                !props.editar.puedeDividir ||
                (props.editar.marcaPista === 'audio' ? props.editar.audioBloqueado : props.editar.videoBloqueado)
              }
              onClick={() => props.editar?.dividir?.()}
            >
              <Icono de="corte" />
            </button>
            {props.editar.alLado && (
              <>
                <button
                  data-tip={t.recortarIzquierda}
                  aria-label={t.recortarIzquierda}
                  disabled={
                    !props.editar.puedeDividir ||
                    (props.editar.marcaPista === 'audio' ? props.editar.audioBloqueado : props.editar.videoBloqueado)
                  }
                  onClick={() => props.editar?.alLado?.('izq')}
                >
                  <Icono de="corteIzq" />
                </button>
                <button
                  data-tip={t.recortarDerecha}
                  aria-label={t.recortarDerecha}
                  disabled={
                    !props.editar.puedeDividir ||
                    (props.editar.marcaPista === 'audio' ? props.editar.audioBloqueado : props.editar.videoBloqueado)
                  }
                  onClick={() => props.editar?.alLado?.('der')}
                >
                  <Icono de="corteDer" />
                </button>
              </>
            )}
            <button
              data-tip={t.duplicarAtajo}
              aria-label={t.duplicar}
              disabled={!props.editar.puedeDuplicar}
              onClick={() => props.editar?.onDuplicar?.()}
            >
              <Icono de="duplicar" />
            </button>
            <button
              data-tip={t.congelar}
              aria-label={t.congelar}
              disabled={!props.editar.puedeCongelar || props.editar.videoBloqueado}
              onClick={() => props.editar?.onCongelar?.()}
            >
              <Icono de="congelar" />
            </button>
            <button
              data-tip={props.editar.audioYaSeparado ? t.enlazarAudio : t.separarAudio}
              aria-label={props.editar.audioYaSeparado ? t.enlazarAudio : t.separarAudio}
              className={props.editar.audioYaSeparado ? 'activa' : ''}
              disabled={!props.editar.puedeSepararAudio}
              onClick={() => props.editar?.onSepararAudio?.()}
            >
              <Icono de="musica" />
            </button>
            <button
              data-tip={t.anadirTexto}
              aria-label={t.anadirTexto}
              onClick={() => props.editar?.onAgregarTexto?.()}
            >
              <Icono de="texto" />
            </button>
            <button
              data-tip={t.subtitulosSrt}
              aria-label={t.subtitulos}
              onClick={() => props.editar?.onAbrirSubtitulos?.()}
            >
              <Icono de="subtitulos" />
            </button>
            <button
              data-tip={t.eliminarAtajo}
              aria-label={base.eliminar}
              disabled={!props.editar.puedeEliminar}
              onClick={() => props.editar?.onEliminar?.()}
            >
              <Icono de="basura" />
            </button>
            <span className="linea-sep" aria-hidden="true" />
            <button
              data-tip={props.editar.snap ? t.snapActivo : t.snapActivar}
              aria-label={t.snap}
              className={props.editar.snap ? 'activa' : ''}
              aria-pressed={!!props.editar.snap}
              onClick={() => props.editar?.onToggleSnap?.()}
            >
              <Icono de="iman" />
            </button>
          </>
        )}
        <div className="linea-info-wrap" ref={infoWrap}>
          <button
            type="button"
            data-tip={t.guia.abrir}
            aria-label={t.guia.abrirLargo}
            className={infoAbierta ? 'activa' : ''}
            aria-expanded={infoAbierta}
            onClick={() => setInfoAbierta((v) => !v)}
          >
            <Icono de="informacion" />
          </button>
          {infoAbierta && (
            <div className="linea-info" role="dialog" aria-label={t.guia.nombre}>
              <div className="linea-info-head">
                <span>{t.guia.titulo}</span>
                <button
                  type="button"
                  className="linea-info-cerrar"
                  aria-label={base.cerrar}
                  onClick={() => setInfoAbierta(false)}
                >
                  <Icono de="cerrar" />
                </button>
              </div>
              {props.editar ? (
                <div className="linea-info-grid">
                  <div className="linea-info-sec">
                    <div className="linea-info-sub">{t.guia.mouse}</div>
                    <ul>
                      <li>
                        <span>{t.guia.cabezal}</span>
                        <b>{t.guia.cabezalCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.bordes}</span>
                        <b>{t.guia.bordesCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.reordenar}</span>
                        <b>{t.guia.reordenarCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.volumen}</span>
                        <b>{t.guia.volumenCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.fundidos}</span>
                        <b>{t.guia.fundidosCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.varios}</span>
                        <b>{t.guia.variosCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.pistas}</span>
                        <b>{t.guia.pistasCon}</b>
                      </li>
                      <li>
                        <span>{t.guia.alto}</span>
                        <b>{t.guia.altoCon}</b>
                      </li>
                    </ul>
                  </div>
                  <div className="linea-info-sec">
                    <div className="linea-info-sub">{t.guia.teclado}</div>
                    <ul>
                      <li>
                        <span>{t.guia.reproducir}</span>
                        <kbd>{t.guia.reproducirCon}</kbd>
                      </li>
                      <li>
                        <span>{t.guia.mover}</span>
                        <kbd>{t.guia.moverCon}</kbd>
                      </li>
                      <li>
                        <span>{t.guia.dividir}</span>
                        <kbd>{t.guia.dividirCon}</kbd>
                      </li>
                      <li>
                        <span>{t.guia.duplicar}</span>
                        <kbd>{t.guia.duplicarCon}</kbd>
                      </li>
                      <li>
                        <span>{t.guia.deshacer}</span>
                        <kbd>{t.guia.deshacerCon}</kbd>
                      </li>
                      <li>
                        <span>{t.guia.snap}</span>
                        <kbd>{t.guia.snapCon}</kbd>
                      </li>
                    </ul>
                  </div>
                </div>
              ) : (
                <div className="linea-info-sec">
                  <ul>
                    <li>
                      <span>{t.guia.ir}</span>
                      <b>{t.guia.irCon}</b>
                    </li>
                    <li>
                      <span>{t.guia.recorrer}</span>
                      <b>{t.guia.recorrerCon}</b>
                    </li>
                    <li>
                      <span>{t.guia.tramo}</span>
                      <b>{t.guia.tramoCon}</b>
                    </li>
                    <li>
                      <span>{t.guia.elegir}</span>
                      <b>{t.guia.elegirCon}</b>
                    </li>
                    <li>
                      <span>{t.guia.zoom}</span>
                      <b>{t.guia.zoomCon}</b>
                    </li>
                    <li>
                      <span>{t.guia.alto}</span>
                      <b>{t.guia.altoCon}</b>
                    </li>
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        <span className="spacer" />
        <button
          data-tip={t.alejar}
          aria-label={t.alejar}
          disabled={porSeg <= ajustado * 1.001}
          onClick={() => acercar(0.66)}
        >
          <Icono de="alejar" />
        </button>
        <button
          data-tip={t.acercarAtajo}
          aria-label={t.acercar}
          disabled={porSeg >= MAX_POR_SEGUNDO || !duracion}
          onClick={() => acercar(1.5)}
        >
          <Icono de="acercar" />
        </button>
        <button data-tip={t.ajustarVista} aria-label={t.verEntero} disabled={!zoom} onClick={() => acercar(0)}>
          <Icono de="ajustar" />
        </button>
      </div>
      <div
        className="linea-nombres"
        ref={nombres}
        style={{ ...filas, paddingBottom: 8 + barraAbajo }}
        // El foco del teclado los desplaza a ellos: las pistas van detrás, para que cada botón siga junto a su fila.
        onScroll={(e) => {
          const alto = e.currentTarget.scrollTop
          if (scroller.current && scroller.current.scrollTop !== alto) scroller.current.scrollTop = alto
        }}
        onWheel={(e) => {
          if (scroller.current) scroller.current.scrollTop += e.deltaY
        }}
      >
        <span className="fila-regla" />
        {conTextos && (
          <div className="linea-nombre-pista fila-texto">
            <span>{t.pistaTexto}</span>
            {props.editar?.onAgregarTexto && (
              <div className="linea-pista-btns">
                <button
                  type="button"
                  className="linea-pista-btn"
                  data-tip={t.anadirTexto}
                  aria-label={t.anadirTexto}
                  onClick={() => props.editar?.onAgregarTexto?.()}
                >
                  <Icono de="mas" />
                </button>
              </div>
            )}
          </div>
        )}
        {conEscenas && (
          <div className={`linea-nombre-pista fila-video${props.portada ? ' con-portada' : ''}`}>
            <span>{t.pistaVideo}</span>
            {props.portada}
            {props.editar && (
              <div className="linea-pista-btns">
                {props.editar.onToggleOcultarVideo && (
                  <button
                    type="button"
                    className={`linea-pista-btn${props.editar.videoOculto ? ' silenciada' : ''}`}
                    data-tip={props.editar.videoOculto ? t.mostrarVideo : t.ocultarVideo}
                    aria-label={props.editar.videoOculto ? t.mostrarPistaVideo : t.ocultarPistaVideo}
                    onClick={() => props.editar?.onToggleOcultarVideo?.()}
                  >
                    <Icono de={props.editar.videoOculto ? 'ojoOff' : 'ojo'} />
                  </button>
                )}
                {props.editar.onToggleBloquearVideo && (
                  <button
                    type="button"
                    className={`linea-pista-btn${props.editar.videoBloqueado ? ' silenciada' : ''}`}
                    data-tip={props.editar.videoBloqueado ? t.desbloquear : t.bloquear}
                    aria-label={props.editar.videoBloqueado ? t.desbloquearPistaVideo : t.bloquearPistaVideo}
                    onClick={() => props.editar?.onToggleBloquearVideo?.()}
                  >
                    <Icono de={props.editar.videoBloqueado ? 'candado' : 'candadoAbierto'} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {conImagenes && (
          <div className="linea-nombre-pista" title={t.pistaImagenesAyuda}>
            <span>{t.pistaImagenes}</span>
          </div>
        )}
        {conEfectos && (
          <div className="linea-nombre-pista" title={t.pistaEfectosAyuda}>
            <span>{t.pistaEfectos}</span>
          </div>
        )}
        {conVoz && (
          <div className="linea-nombre-pista fila-voz" title={t.pistaVozAyuda}>
            <span>{t.pistaVoz}</span>
          </div>
        )}
        {nCarriles > 0 && <span>{t.pistaPiezas}</span>}
        {carrilesAudio.map((carril, i) => {
          const clave = String(carril.key)
          const est = props.audioPistas?.[clave]
          const silenciada = !!est?.silenciada || carril.items.every((a) => a.silencio || (a.volumen ?? 1) <= 0.001)
          const bloqueada = !!est?.bloqueada || !!props.editar?.audioBloqueado
          const nombre = i === 0 ? t.pistaAudio : t.pistaAudioNumero(i + 1)
          return (
            <div className="linea-nombre-pista pista-audio-nombre" key={carril.items[0]?.id ?? `audio-${i}`}>
              <span>{nombre}</span>
              {props.editar && (
                <div className="linea-pista-btns">
                  {props.editar.onToggleSilencioPista && (
                    <button
                      type="button"
                      className={`linea-pista-btn${silenciada ? ' silenciada' : ''}`}
                      data-tip={silenciada ? t.activarAudio : t.silenciarAudio}
                      aria-label={silenciada ? t.activarFila : t.silenciarFila}
                      onClick={() => props.editar?.onToggleSilencioPista?.(carril.key)}
                    >
                      <Icono de={silenciada ? 'silencio' : 'sonido'} />
                    </button>
                  )}
                  {props.editar.onToggleBloquearAudio && (
                    <button
                      type="button"
                      className={`linea-pista-btn${bloqueada ? ' silenciada' : ''}`}
                      data-tip={bloqueada ? t.desbloquear : t.bloquear}
                      aria-label={bloqueada ? t.desbloquearFila : t.bloquearFila}
                      onClick={() => props.editar?.onToggleBloquearAudio?.(carril.key)}
                    >
                      <Icono de={bloqueada ? 'candado' : 'candadoAbierto'} />
                    </button>
                  )}
                </div>
              )}
              {/* biome-ignore lint/a11y/useSemanticElements: un borde que se arrastra, no una línea de separación */}
              <div
                className={`linea-pista-alto${pistaActiva === clave ? ' activo' : ''}`}
                role="separator"
                aria-orientation="horizontal"
                aria-label={t.altoPista(nombre)}
                title={t.altoPistaAyuda}
                onPointerDown={(e) => redimensionarPista(e, clave)}
                onDoubleClick={() => setAltosPistas((m) => conAltoDePista(m, clave, null))}
              />
            </div>
          )
        })}
        {mostrarOndas && <span>{audios.length > 0 ? t.pistaMezcla : t.pistaAudio}</span>}
      </div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: soltar un medio del panel es arrastre con el puntero; con teclado entra con «+» en el panel */}
      <div
        className="linea-scroll"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          setIzq(el.scrollLeft)
          // Los nombres acompañan a su fila, y las marcas de arriba (el cabezal, las etiquetas) se quedan a la vista.
          if (nombres.current && nombres.current.scrollTop !== el.scrollTop) nombres.current.scrollTop = el.scrollTop
          pistasRef.current?.style.setProperty('--linea-y', `${el.scrollTop}px`)
        }}
        onPointerDownCapture={(e) => {
          const id = (e.target as HTMLElement).closest('.clip-borde.fin') && clipEn(e.target)?.id
          const izq = e.currentTarget.scrollLeft
          estirado.current = id ? { id, izq, va: izq } : null
        }}
        onPointerDown={abajo}
        onPointerMove={mover}
        onPointerUp={arriba}
        onPointerCancel={cancelar}
        onPointerLeave={() => puntero.poner(null, null)}
        onDragOver={sobreLinea}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltarMedio(null)
        }}
        onDrop={soltar}
      >
        <div className="linea-pistas" ref={pistasRef} style={{ width: total, ...filas }}>
          <div className="regla">
            {marcas.map((t) => (
              <span key={t} style={{ left: t * porSeg }}>
                {paso < 1 ? mmss(t, true).replace(/0$/, '') : mmss(t)}
              </span>
            ))}
          </div>
          {conTextos && (
            <PistaTextos
              textos={textos}
              carriles={carrilesTexto}
              porSeg={porSeg}
              elegido={props.textoElegido}
              editar={props.editar}
              onTexto={props.onTexto}
              visIni={visIni}
              visFin={visFin}
            />
          )}
          {conEscenas && (
            <Escenas
              escenas={props.escenas}
              porSeg={porSeg}
              elegida={props.elegida}
              agente={props.agente}
              sin={props.sinEscenas}
              editar={props.editar}
              visIni={visIni}
              visFin={visFin}
              soltarEn={soltarEn}
            />
          )}
          {conImagenes && (
            <PistaTextos
              textos={imagenes}
              carriles={filasImagen}
              porSeg={porSeg}
              elegido={props.textoElegido}
              editar={props.editar}
              onTexto={props.onTexto}
              visIni={visIni}
              visFin={visFin}
              de="imagenes"
              destino={!!soltarMedio?.encima}
            />
          )}
          {conEfectos && (
            <PistaTextos
              textos={efectos}
              carriles={filasEfecto}
              porSeg={porSeg}
              elegido={props.textoElegido}
              editar={props.editar}
              onTexto={props.onTexto}
              visIni={visIni}
              visFin={visFin}
              de="efectos"
              destino={!!soltarMedio?.efecto}
            />
          )}
          {conVoz && props.voz && (
            <PistaVoz
              lineas={props.voz.lineas}
              porSeg={porSeg}
              elegida={props.voz.elegida}
              onElegir={(l) => {
                props.voz?.onElegir(l)
                const t = l.tramos[0]?.en
                if (t !== undefined) props.onIr(t, { recorriendo: false })
              }}
              visIni={visIni}
              visFin={visFin}
            />
          )}
          {nCarriles > 0 && (
            <Piezas
              piezas={props.piezas}
              carriles={carriles}
              porSeg={porSeg}
              elegida={props.pieza}
              visIni={visIni}
              visFin={visFin}
            />
          )}
          {carrilesAudio.map((carril, i) => {
            const esDestino = arrDestino !== undefined && String(carril.key) === arrDestino
            return (
              <PistaAudioClips
                key={carril.items[0]?.id ?? `audio-${i}`}
                audios={carril.items}
                carril={carril.key}
                alArrastrar={(v) => setArrAudio(v || null)}
                alDestino={setArrDestino}
                alBorde={desplazarEnBorde}
                fantasma={esDestino ? audioFantasma : undefined}
                destino={esDestino}
                porSeg={porSeg}
                elegidas={
                  props.audioElegido ? [props.audioElegido, ...(props.audioExtras ?? [])] : (props.audioExtras ?? [])
                }
                ondaSrc={props.ondaSrc}
                editar={props.editar}
                onSeleccionar={(a, t, multi) => {
                  props.editar?.onMarca?.(t, 'audio')
                  props.onAudio?.(a, multi)
                }}
                tiempoEn={tiempoEn}
                visIni={visIni}
                visFin={visFin}
              />
            )
          })}
          {mostrarOndas && (
            <Ondas sessionId={props.sessionId} pistas={props.pistas} porSeg={porSeg} izq={izq} ancho={ancho} />
          )}
          {props.rango && (
            <div
              className="linea-rango"
              style={{ left: props.rango[0] * porSeg, width: (props.rango[1] - props.rango[0]) * porSeg }}
            >
              <span className="linea-rango-tag mono">
                {mmss(props.rango[0], true)} – {mmss(props.rango[1], true)}
              </span>
            </div>
          )}
          {largo > duracion && (
            <div
              className="linea-fuera"
              style={{ left: duracion * porSeg, width: (largo - duracion) * porSeg }}
              title={t.despuesDelFinal}
            />
          )}
          {soltarMedio && (
            <div
              className={`linea-soltar${soltarMedio.transicion ? ' union' : ''}`}
              style={{ left: soltarMedio.t * porSeg }}
            >
              <span className="mono">{mmss(soltarMedio.t, true)}</span>
            </div>
          )}
          <GuiaSnap puntero={puntero} porSeg={porSeg} gesto={props.editar?.snapGuia} />
          {props.editar?.marca !== undefined && props.editar.onMarca && (
            <div
              className={`marca-corte${props.editar.marcaPista === 'audio' ? ' audio' : ''}`}
              style={{ left: props.editar.marca * porSeg }}
            />
          )}
          <LineaFantasma puntero={puntero} porSeg={porSeg} />
          {duracion > 0 && <Cabezal reloj={props.reloj} porSeg={porSeg} playing={props.playing} scroller={scroller} />}
        </div>
      </div>
    </div>
  )
}

/** El cabezal: se pinta solo con el segundo que suena y, mientras suena, no se sale de la vista. */
function Cabezal({
  reloj: r,
  porSeg,
  playing,
  scroller
}: {
  reloj: Reloj
  porSeg: number
  playing: boolean
  scroller: React.RefObject<HTMLDivElement | null>
}) {
  const x = useTiempo(r) * porSeg
  useEffect(() => {
    const el = scroller.current
    if (!el || !playing) return
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = x - 80
  }, [x, playing])
  return <div className="cabezal" style={{ transform: `translateX(${x}px)` }} />
}

/** Captura el puntero con limpieza garantizada al soltar, cancelar o perder foco (evita `e.currentTarget === null` tras
 *  React). `onFin` recibe dónde acaba: al soltar, ese evento; si se cancela o la ventana pierde el foco, el último
 *  movimiento, porque un `pointercancel` puede venir en 0,0 (issue 482). Sin haberse movido, nada. */
export function iniciarArrastrePuntero(
  el: HTMLElement,
  pointerId: number,
  cbs: {
    onMover: (ev: PointerEvent) => void
    onFin: (ev?: PointerEvent) => void
  }
) {
  try {
    el.setPointerCapture(pointerId)
  } catch {
    // Algunos entornos sintéticos no soportan pointer capture
  }
  let terminado = false
  let ultimo: PointerEvent | undefined
  const cerrar = (ev?: PointerEvent) => {
    if (terminado) return
    terminado = true
    removeEventListener('pointermove', mover)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', cancel)
    removeEventListener('blur', blur)
    try {
      if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId)
    } catch {
      // ya liberado
    }
    cbs.onFin(ev)
  }
  const mover = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    // Vuelve sin el botón: se soltó donde no se oye. Sin esto, el gesto seguiría abierto.
    if (ev.buttons === 0) return cerrar(ev)
    ultimo = ev
    cbs.onMover(ev)
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    cerrar(ev)
  }
  const cancel = (ev: PointerEvent) => {
    if (ev.pointerId !== pointerId) return
    cerrar(ultimo)
  }
  const blur = () => cerrar(ultimo)
  addEventListener('pointermove', mover)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', cancel)
  addEventListener('blur', blur)
}

/** Lo que cambia de una fila a otra: su clase y, en su diccionario, lo que dice vacía y cómo se lee una pieza suya. */
const FILAS = {
  textos: { clase: 'pista-texto-clips', vacia: 'sinTextos', pieza: undefined },
  imagenes: { clase: 'pista-imagenes', vacia: 'sueltaImagen', pieza: 'imagen' },
  efectos: { clase: 'pista-efectos', vacia: 'sueltaEfecto', pieza: 'efecto' }
} as const

/** La fila de los textos y los subtítulos o la de lo que va encima del video (`de`), imágenes o efectos: cada pieza se
 *  arrastra para moverla (también de fila) y se recorta por sus bordes. `destino`: lo que se suelte ahora cae en ella. */
const PistaTextos = memo(function PistaTextos({
  textos,
  carriles,
  porSeg,
  elegido,
  editar,
  onTexto,
  visIni,
  visFin,
  de = 'textos',
  destino
}: {
  textos: TextoClip[]
  carriles: number[]
  porSeg: number
  elegido?: string
  editar?: Editar
  onTexto?: (t: TextoClip) => void
  visIni: number
  visFin: number
  de?: keyof typeof FILAS
  destino?: boolean
}) {
  const tx = useTextos('linea')
  const { clase, vacia, pieza } = FILAS[de]
  /** Lo que se sabe de una pieza y, si lo hay, lo que el Editor avisa de ella. */
  const conAviso = (dice: string, aviso?: string) => (aviso ? `${dice} · ${aviso}` : dice)
  const visibles = textos.map((t, i) => ({ t, i })).filter(({ t }) => t.hasta >= visIni && t.desde <= visFin)

  function moverTexto(e: React.PointerEvent, tc: TextoClip) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.clip-borde')) return
    e.preventDefault()
    e.stopPropagation()
    // Una capa del estilo no se mueve: guardarla no la escribe, y el cambio se perdería.
    if (!editar?.onTextoMover || tc.fija) {
      onTexto?.(tc)
      return
    }
    const el = e.currentTarget as HTMLElement
    const pista = el.closest<HTMLElement>('.pista')
    const x0 = e.clientX
    const y0 = e.clientY
    const desde0 = tc.desde
    let movido = false
    const filaDe = (clientY: number) => {
      if (!pista) return undefined
      const r = pista.getBoundingClientRect()
      return Math.max(0, Math.min(23, Math.floor((clientY - r.top - 4) / ALTO_TEXTO)))
    }
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        if (!movido && Math.abs(ev.clientX - x0) <= 4 && Math.abs(ev.clientY - y0) <= 4) return
        if (!movido) {
          movido = true
          editar.onTextoMover!(tc, desde0, 'inicio', { porSeg, sinSnap: ev.shiftKey, fila: filaDe(ev.clientY) })
        }
        editar.onTextoMover!(tc, Math.max(0, desde0 + (ev.clientX - x0) / porSeg), 'mover', {
          porSeg,
          sinSnap: ev.shiftKey,
          fila: filaDe(ev.clientY)
        })
      },
      onFin: (ev) => {
        if (movido) {
          const cx = ev?.clientX ?? x0
          const cy = ev?.clientY ?? y0
          editar.onTextoMover!(tc, Math.max(0, desde0 + (cx - x0) / porSeg), 'fin', {
            porSeg,
            sinSnap: !!ev?.shiftKey,
            fila: filaDe(cy)
          })
        } else {
          onTexto?.(tc)
        }
      }
    })
  }

  function bordeTexto(e: React.PointerEvent, tc: TextoClip, lado: 'ini' | 'fin') {
    if (!editar?.onTextoBorde) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const x0 = e.clientX
    let ultDx = 0
    editar.onTextoBorde(tc, lado, 0, 'inicio', { porSeg, sinSnap: e.shiftKey })
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        ultDx = (ev.clientX - x0) / porSeg
        editar.onTextoBorde!(tc, lado, ultDx, 'mover', { porSeg, sinSnap: ev.shiftKey })
      },
      onFin: (ev) => {
        const dx = ev ? (ev.clientX - x0) / porSeg : ultDx
        editar.onTextoBorde!(tc, lado, dx, 'fin', { porSeg, sinSnap: !!ev?.shiftKey })
      }
    })
  }

  return (
    <div className={`pista ${clase}${destino ? ' destino' : ''}`}>
      {!textos.length && <span className="pista-vacia muted small">{tx[vacia]}</span>}
      {visibles.map(({ t, i }) => {
        const w = Math.max(10, (t.hasta - t.desde) * porSeg)
        return (
          <div
            key={t.id}
            data-id={t.id}
            className={`texto-clip${t.tipo === 'texto' ? '' : ` ${t.tipo}`}${t.fija ? ' fija' : ''}${t.capa ? ` ${t.capa}` : ''}${t.delEstilo ? ' del-estilo' : ''}${t.cambiada ? ' cambiada' : ''}${t.aviso ? ' con-aviso' : ''}${elegido === t.id ? ' elegida' : ''}`}
            style={{ left: t.desde * porSeg, width: w, top: 4 + (carriles[i] ?? 0) * ALTO_TEXTO }}
            title={
              t.fija
                ? conAviso(t.seCambia ? tx.capaSeCambia(t.texto) : tx.capaFija(t.texto), t.aviso)
                : t.delEstilo
                  ? conAviso(t.cambiada ? tx.capaCambiada(t.texto) : tx.capaDelEstilo(t.texto), t.aviso)
                  : pieza
                    ? conAviso(t.texto, t.aviso)
                    : undefined
            }
            onPointerDown={(e) => moverTexto(e, t)}
            {...(pieza && {
              role: 'button',
              tabIndex: 0,
              'aria-pressed': elegido === t.id,
              'aria-label': conAviso(tx[pieza](t.texto), t.aviso),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                e.stopPropagation()
                onTexto?.(t)
              }
            })}
          >
            {t.foto && w >= 40 && <img className="texto-clip-foto" src={t.foto} alt="" draggable={false} />}
            {/* En una pieza corta, el texto antes que el candado: el título dice igual que es del estilo. */}
            {t.fija && w >= 40 && (
              <Icono de={t.capa === 'material' ? 'imagen' : 'candado'} className="ico texto-clip-ico" />
            )}
            {t.aviso && w >= 24 && <Icono de="alerta" className="ico texto-clip-ico aviso" />}
            {t.cambiada && w >= 40 && <Icono de="lapiz" className="ico texto-clip-ico" />}
            <span className="texto-clip-etq">{t.texto}</span>
            {editar?.onTextoBorde && !t.fija && w >= 18 && (
              <>
                <i className="clip-borde ini" onPointerDown={(e) => bordeTexto(e, t, 'ini')} />
                <i className="clip-borde fin" onPointerDown={(e) => bordeTexto(e, t, 'fin')} />
              </>
            )}
          </div>
        )
      })}
    </div>
  )
})

/** Las escenas, una tras otra, con su número y su nombre (o su miniatura). No se vuelven a pintar mientras suena.
 *  Con `editar` (videos de clips), cada bloque lleva manijas en sus bordes para recortar y una marca en la unión
 *  con el siguiente para su transición. */
const Escenas = memo(function Escenas({
  escenas,
  porSeg,
  elegida,
  agente,
  sin,
  editar,
  visIni,
  visFin,
  soltarEn
}: {
  escenas: Clip[]
  porSeg: number
  elegida?: string
  agente?: string
  sin: string
  editar?: Editar
  visIni: number
  visFin: number
  /** El clip que se reordena y la unión donde caería: lo lleva el gesto de la línea (`arrastre`). */
  soltarEn: { id: string; xDrop: number } | null
}) {
  const tx = useTextos('linea')
  const visibles = escenas.filter((c) => c.hasta >= visIni && c.desde <= visFin)
  const multiSet = new Set(editar?.seleccionExtra ?? [])
  const fila = useRef<HTMLDivElement>(null)
  const [menu, cerrarMenu] = useMenuEnlace(fila, !!editar?.onAlternarAudio, (id) => {
    const au = escenas.find((c) => c.id === id)?.audio
    return au ? { clip: au.clip, separado: au.estado === 'separado' } : undefined
  })

  return (
    <div
      ref={fila}
      className={`pista pista-escenas${editar ? ' recorte' : ''}${editar?.videoBloqueado ? ' bloqueada' : ''}${editar?.videoOculto ? ' oculta' : ''}`}
    >
      {!escenas.length && <span className="pista-vacia muted small">{sin}</span>}
      {visibles.map((c) => {
        const ancho = (c.hasta - c.desde) * porSeg
        const isMulti = multiSet.has(c.id)
        return (
          <div
            key={c.id}
            data-id={c.id}
            className={`clip ${c.id === elegida ? 'elegida' : ''} ${isMulti ? 'multi' : ''} ${soltarEn?.id === c.id ? 'arrastrando' : ''} ${c.id === agente ? 'agente' : ''}`}
            style={{ left: c.desde * porSeg, width: Math.max(3, ancho - 2) }}
            // En modo recorte el bloque es para cortar: sin tooltip (su texto largo salía en una cajita angosta).
            title={
              editar
                ? undefined
                : (c.title ??
                  `${c.marca} · ${c.nombre}
${mmss(c.desde, true)} – ${mmss(c.hasta, true)}

${tx.escenaAyuda}`)
            }
          >
            {/* La tira de fotogramas: cuadros del índice de su fuente, sin pedir nada al recortar. */}
            {c.tira && (
              <TiraClip
                tira={c.tira}
                ancho={Math.max(3, ancho - 2)}
                x0={(visIni - c.desde) * porSeg}
                x1={(visFin - c.desde) * porSeg}
              />
            )}
            {c.foto && <span className="clip-tira clip-foto" style={{ backgroundImage: `url("${c.foto}")` }} />}
            {/* Con poco sitio, la escena es solo su bloque: la miniatura y el texto salen al acercar. */}
            {ancho >= 64 && c.cuadro}
            {ancho >= 26 && (
              <span className="clip-texto">
                <b>{c.marca}</b> {c.nombre}
              </span>
            )}
            {c.badge && ancho >= 48 && <span className="clip-badges">{c.badge}</span>}
            {editar && c.audio && ancho >= 40 && <IconoEnlace separado={c.audio.estado === 'separado'} />}
            {editar &&
              !editar.videoBloqueado &&
              (['ini', 'fin'] as const).map((lado) => (
                <BordeClip key={lado} id={c.id} lado={lado} porSeg={porSeg} onBorde={editar.onBorde} />
              ))}
          </div>
        )
      })}
      {soltarEn && <div className="clip-drop" style={{ left: soltarEn.xDrop * porSeg }} />}
      {menu && editar?.onAlternarAudio && (
        <MenuEnlace menu={menu} onAlternar={editar.onAlternarAudio} onCerrar={cerrarMenu} />
      )}
      {/* La marca de cada unión (tras la escena i, menos la última): el clic elige su transición. Va en su franja, bajo
          los bloques, para no tapar las manijas de recorte de los dos lados (#51). */}
      {editar &&
        escenas.slice(0, -1).map((c, i) => {
          const x = escenas[i + 1].desde
          if (x < visIni || x > visFin) return null
          const t = editar.union?.(i)
          return (
            <button
              key={`union-${c.id}`}
              className={`clip-union${t ? ' con' : ''}`}
              // En el centro del hueco de 2 px entre los dos bloques.
              style={{ left: x * porSeg - 1 }}
              aria-label={t ? tx.transicion(t) : tx.elegirTransicion}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                editar.onUnion(i)
              }}
            />
          )
        })}
    </div>
  )
})

type MenuEnlaceAbierto = { x: number; y: number; clip: string; separado: boolean }

/** Si el audio de un clip va enlazado a su imagen (cadena entera) o separado (cadena partida). Lo llevan el bloque de
 *  video y su audio, como en un editor profesional. */
function IconoEnlace({ separado }: { separado: boolean }) {
  const t = useTextos('linea')
  return (
    <span className={`audio-enlace${separado ? ' separado' : ''}`} title={separado ? t.audioSeparado : t.audioEnlazado}>
      <Icono de={separado ? 'desenlazado' : 'enlazado'} />
    </span>
  )
}

/**
 * El clic derecho sobre un bloque de la fila `ref` (su `data-id`): abre el menú del audio de su clip, si `menuDe` lo
 * da. Va con un oyente de la fila, no de cada bloque, que siguen siendo solo para arrastrar.
 */
function useMenuEnlace(
  ref: React.RefObject<HTMLDivElement | null>,
  activo: boolean,
  menuDe: (id: string) => Omit<MenuEnlaceAbierto, 'x' | 'y'> | undefined
) {
  const [menu, setMenu] = useState<MenuEnlaceAbierto | null>(null)
  const deRef = useRef(menuDe)
  deRef.current = menuDe
  useEffect(() => {
    const el = ref.current
    if (!el || !activo) return
    const h = (e: MouseEvent) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id
      const m = id ? deRef.current(id) : undefined
      if (!m) return
      e.preventDefault()
      setMenu({ ...m, x: e.clientX, y: e.clientY })
    }
    el.addEventListener('contextmenu', h)
    return () => el.removeEventListener('contextmenu', h)
  }, [ref, activo])
  const cerrar = useCallback(() => setMenu(null), [])
  return [menu, cerrar] as const
}

/** El menú del clic derecho sobre un clip o su audio: «Separar audio» o «Enlazar audio» (`onAlternarAudio`). Se
 *  cierra con Escape o con un clic fuera. */
function MenuEnlace({
  menu,
  onAlternar,
  onCerrar
}: {
  menu: MenuEnlaceAbierto
  onAlternar(clip: string): void
  onCerrar(): void
}) {
  const t = useTextos('linea')
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    caja.current?.querySelector('button')?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) onCerrar()
    }
    window.addEventListener('keydown', tecla)
    window.addEventListener('pointerdown', fuera, true)
    return () => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('pointerdown', fuera, true)
    }
  }, [onCerrar])
  // En `body`: dentro de la línea, las filas fijas (`sticky`) lo taparían.
  return createPortal(
    <div
      ref={caja}
      className="menu menu-enlace"
      role="menu"
      // Por el portal, React lleva sus eventos a la línea: que el clic no llegue a sus gestos.
      onPointerDown={(e) => e.stopPropagation()}
      style={{ left: Math.min(menu.x, innerWidth - 210), top: Math.min(menu.y, innerHeight - 60) }}
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onAlternar(menu.clip)
          onCerrar()
        }}
      >
        <Icono de={menu.separado ? 'enlazado' : 'desenlazado'} />
        {menu.separado ? t.enlazarAudio : t.separarAudio}
      </button>
    </div>,
    document.body
  )
}

/** Una manija de recorte en el borde de un bloque: arrastrar mueve `desde` (izquierda) o `hasta` (derecha). */
function BordeClip({
  id,
  lado,
  porSeg,
  onBorde
}: {
  id: string
  lado: 'ini' | 'fin'
  porSeg: number
  onBorde: Editar['onBorde']
}) {
  function abajo(e: React.PointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const x0 = e.clientX
    let ultDx = 0
    onBorde(id, lado, 0, 'inicio', { porSeg, sinSnap: e.shiftKey })
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        ultDx = (ev.clientX - x0) / porSeg
        onBorde(id, lado, ultDx, 'mover', { porSeg, sinSnap: ev.shiftKey })
      },
      onFin: (ev) => {
        const dx = ev ? (ev.clientX - x0) / porSeg : ultDx
        onBorde(id, lado, dx, 'fin', { porSeg, sinSnap: !!ev?.shiftKey })
      }
    })
  }
  return <i className={`clip-borde ${lado}`} onPointerDown={abajo} />
}

/** El carril de cada bloque: respeta `fila` manual y auto-ubica el resto por tiempo (sin solaparse). */
function enCarriles<T extends { desde: number; hasta: number; fila?: number }>(
  piezas: T[],
  max = MAX_CARRILES
): number[] {
  const fin: number[] = []
  const res = new Array<number>(piezas.length).fill(0)
  const orden = piezas
    .map((_, i) => i)
    .sort((a, b) => piezas[a].desde - piezas[b].desde || piezas[a].hasta - piezas[b].hasta)
  for (const i of orden) {
    const c = piezas[i]
    let k = Number.isFinite(c.fila)
      ? Math.max(0, Math.min(max - 1, Math.round(c.fila as number)))
      : fin.findIndex((f) => f <= c.desde + 0.01)
    if (k < 0) k = fin.length < max ? fin.length : fin.indexOf(Math.min(...fin))
    while (fin.length <= k) fin.push(0)
    fin[k] = c.hasta
    res[i] = k
  }
  return res
}

/** Las piezas, cada una en su carril y en el tramo en que se ve. No se vuelven a pintar mientras suena. */
const Piezas = memo(function Piezas({
  piezas,
  carriles,
  porSeg,
  elegida,
  visIni,
  visFin
}: {
  piezas: Clip[]
  carriles: number[]
  porSeg: number
  elegida?: string
  visIni: number
  visFin: number
}) {
  return (
    <div className="pista pista-piezas">
      {piezas.map((c, i) => {
        if (c.hasta < visIni || c.desde > visFin) return null
        const ancho = (c.hasta - c.desde) * porSeg
        return (
          <div
            key={c.id}
            data-id={c.id}
            className={`pieza ${c.id === elegida ? 'elegida' : ''}`}
            style={{ left: c.desde * porSeg, width: Math.max(3, ancho - 1), top: 4 + carriles[i] * ALTO_CARRIL }}
            title={c.title}
          >
            {ancho >= 30 && c.nombre}
          </div>
        )
      })}
    </div>
  )
})

/**
 * Los colores de la onda por banda (`onda-color.ts`), de `--onda-normal`, `--onda-fuerte` y `--onda-pico`
 * (`LineaDeTiempo.css`). Se leen una vez, no en cada dibujo: Hermit tiene un solo tema.
 */
let coloresOnda: readonly [string, string, string] | undefined
function coloresDeOnda(el: HTMLElement): readonly [string, string, string] {
  if (coloresOnda) return coloresOnda
  const antes = el.style.color
  const leer = (variable: string) => {
    el.style.color = `var(${variable})`
    return getComputedStyle(el).color
  }
  const leidos = [leer('--onda-normal'), leer('--onda-fuerte'), leer('--onda-pico')] as const
  el.style.color = antes
  // Sin la hoja cargada las tres saldrían iguales: entonces no se guardan y se leen en el próximo dibujo.
  if (leidos[0] !== leidos[2]) coloresOnda = leidos
  return leidos
}

/** Lo que dice el globo mientras se arrastra el volumen. */
const volumenDicho = (v: number) => (v <= 0.001 ? textosDe('linea').silenciado : `${Math.round(v * 100)}%`)

const volTopPct = (vol: number) => 88 - (Math.min(2, Math.max(0, vol)) / 2) * 76

const PistaAudioClips = memo(function PistaAudioClips({
  audios,
  carril,
  alArrastrar,
  alDestino,
  alBorde,
  fantasma,
  destino,
  porSeg,
  elegidas,
  ondaSrc,
  editar,
  onSeleccionar,
  tiempoEn,
  visIni,
  visFin
}: {
  audios: AudioClip[]
  /** La fila que esta pista ocupa (`'voz'` o el `carril` de las piezas): sirve para soltar audios entre filas. */
  carril?: number | 'voz'
  /** Avisa al empezar/terminar de arrastrar un audio de esta fila (congelar el reparto de filas). */
  alArrastrar?(arrastre: { id: string; carril: number | 'voz' } | false): void
  /** La fila de audio que queda bajo el puntero mientras se arrastra (para el fantasma y el resaltado). */
  alDestino?(destino: string | undefined): void
  /** Desplaza las pistas un paso si `clientY` está junto a un borde (`pasoEnBorde`); dice si se movieron. */
  alBorde?(clientY: number): boolean
  /** La pieza en arrastre dibujada aquí como fantasma cuando esta es la fila destino. */
  fantasma?: AudioClip
  /** Esta fila es la que quedaría al soltar el audio arrastrado. */
  destino?: boolean
  porSeg: number
  /** Las piezas elegidas (varias con Ctrl+clic). */
  elegidas?: string[]
  ondaSrc?: (src: string) => string
  editar?: Editar
  onSeleccionar?: (a: AudioClip, t: number, multi?: boolean) => void
  tiempoEn: (clientX: number) => number
  visIni: number
  visFin: number
}) {
  const t = useTextos('linea')
  const [tip, setTip] = useState<{ id: string; txt: string } | null>(null)
  const fila = useRef<HTMLDivElement>(null)
  const [menu, cerrarMenu] = useMenuEnlace(fila, !!editar?.onAlternarAudio, (id) => {
    const a = audios.find((x) => x.id === id)
    return a?.origenClip ? { clip: a.origenClip, separado: !!a.esSeparado } : undefined
  })
  const visibles = audios.filter((a) => a.hasta >= visIni && a.desde <= visFin)
  const durFantasma = fantasma ? Math.max(0.2, fantasma.hasta - fantasma.desde) : 0
  /** Los lienzos a la vista de la onda de un audio que empieza en `desde` y dura `dur` segundos. */
  const lienzosDe = (desde: number, dur: number) => {
    const [primera, ultima] = baldosasEnVista(
      anchoDeOnda(dur, porSeg),
      (visIni - desde) * porSeg,
      (visFin - desde) * porSeg
    )
    return { primera, ultima }
  }

  function arrastrarVolumen(e: React.PointerEvent, a: AudioClip) {
    if (!editar?.onAudioVolumen || editar.audioBloqueado || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const clipEl = el.closest('.audio-clip') as HTMLElement | null
    if (!clipEl) return
    const box = clipEl.getBoundingClientRect()
    const calcular = (clientY: number) => {
      const pct = Math.min(0.88, Math.max(0.12, (clientY - box.top) / Math.max(1, box.height)))
      const raw = ((0.88 - pct) / 0.76) * 2
      const vol = Math.abs(raw - 1) < 0.03 ? 1 : Math.round(raw * 50) / 50
      return Math.min(2, Math.max(0, vol))
    }
    let ultimoVol = calcular(e.clientY)
    setTip({ id: a.id, txt: volumenDicho(ultimoVol) })
    editar.onAudioVolumen(a, ultimoVol, 'inicio')
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        ultimoVol = calcular(ev.clientY)
        setTip({ id: a.id, txt: volumenDicho(ultimoVol) })
        editar.onAudioVolumen!(a, ultimoVol, 'mover')
      },
      onFin: (ev) => {
        const finalVol = ev ? calcular(ev.clientY) : ultimoVol
        editar.onAudioVolumen!(a, finalVol, 'fin')
        setTip(null)
      }
    })
  }

  function arrastrarFade(e: React.PointerEvent, a: AudioClip, lado: 'ini' | 'fin') {
    if (!editar?.onAudioFade || editar.audioBloqueado || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const clipEl = el.closest('.audio-clip') as HTMLElement | null
    if (!clipEl) return
    const box = clipEl.getBoundingClientRect()
    const dur = Math.max(0.2, a.hasta - a.desde)
    const maxFade = Math.min(10, dur / 2)
    const calcular = (clientX: number) => {
      const px = lado === 'ini' ? clientX - box.left : box.right - clientX
      return Math.round(Math.min(maxFade, Math.max(0, px / Math.max(1, porSeg))) * 10) / 10
    }
    let ultS = calcular(e.clientX)
    editar.onAudioFade(a, lado, ultS, 'inicio')
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        ultS = calcular(ev.clientX)
        setTip({ id: a.id, txt: textosDe('linea')[lado === 'ini' ? 'fadeIn' : 'fadeOut'](ultS.toFixed(1)) })
        editar.onAudioFade!(a, lado, ultS, 'mover')
      },
      onFin: (ev) => {
        const finalS = ev ? calcular(ev.clientX) : ultS
        editar.onAudioFade!(a, lado, finalS, 'fin')
        setTip(null)
      }
    })
  }

  function arrastrarBorde(e: React.PointerEvent, a: AudioClip, lado: 'ini' | 'fin') {
    if (!editar?.onAudioBorde || !a.esSeparado || editar.audioBloqueado || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    const x0 = e.clientX
    let ultDx = 0
    editar.onAudioBorde(a, lado, 0, 'inicio', { porSeg, sinSnap: e.shiftKey })
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        ultDx = (ev.clientX - x0) / porSeg
        editar.onAudioBorde!(a, lado, ultDx, 'mover', { porSeg, sinSnap: ev.shiftKey })
      },
      onFin: (ev) => {
        const dx = ev ? (ev.clientX - x0) / porSeg : ultDx
        editar.onAudioBorde!(a, lado, dx, 'fin', { porSeg, sinSnap: !!ev?.shiftKey })
      }
    })
  }

  function arrastrarCuerpo(e: React.PointerEvent, a: AudioClip) {
    if (!a.esSeparado || !editar?.onAudioMover || editar.audioBloqueado || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    // La fila de audio bajo un punto de la pantalla (para soltar el clip en otra pista).
    const carrilEn = (x: number, y: number): string | undefined => {
      for (const n of document.elementsFromPoint(x, y)) {
        const p = (n as HTMLElement).closest?.('.pista-audio-clips') as HTMLElement | null
        if (p?.dataset.carril !== undefined) return p.dataset.carril
      }
      return undefined
    }
    const carrilInicio = carrilEn(e.clientX, e.clientY)
    let carrilFin: string | undefined
    const x0 = e.clientX
    const desde0 = a.desde
    let movido = false
    // Mientras se arrastra, la pieza no captura el puntero para que se vea la fila que queda debajo.
    el.classList.add('arrastrando')
    alArrastrar?.({ id: a.id, carril: carril ?? 'voz' })
    // Junto a un borde, las pistas se desplazan aunque el puntero no se mueva, y la fila bajo él cambia.
    let punto = { x: e.clientX, y: e.clientY }
    const tic = setInterval(() => {
      if (!alBorde?.(punto.y)) return
      carrilFin = carrilEn(punto.x, punto.y)
      alDestino?.(carrilFin)
    }, PASO_BORDE_MS)
    iniciarArrastrePuntero(el, e.pointerId, {
      onMover: (ev) => {
        punto = { x: ev.clientX, y: ev.clientY }
        carrilFin = carrilEn(ev.clientX, ev.clientY)
        alDestino?.(carrilFin)
        if (!movido && Math.abs(ev.clientX - x0) <= 4) return
        if (!movido) {
          movido = true
          editar.onAudioMover!(a, desde0, 'inicio', { porSeg, sinSnap: ev.shiftKey })
        }
        const nuevo = Math.max(0, desde0 + (ev.clientX - x0) / porSeg)
        setTip({ id: a.id, txt: `${mmss(nuevo, true)}` })
        editar.onAudioMover!(a, nuevo, 'mover', { porSeg, sinSnap: ev.shiftKey })
      },
      onFin: (ev) => {
        clearInterval(tic)
        el.classList.remove('arrastrando')
        const destino2 = carrilFin ?? carrilEn(ev?.clientX ?? x0, ev?.clientY ?? 0)
        const cambioFila = !!destino2 && destino2 !== carrilInicio
        if (cambioFila) editar.onAudioCarril?.(a, destino2 === 'voz' ? 'voz' : Number(destino2))
        alDestino?.(undefined)
        alArrastrar?.(false)
        setTip(null)
        if (movido) {
          const cx = ev?.clientX ?? x0
          editar.onAudioMover!(a, Math.max(0, desde0 + (cx - x0) / porSeg), 'fin', { porSeg, sinSnap: !!ev?.shiftKey })
        } else if (!cambioFila) {
          onSeleccionar?.(a, tiempoEn(ev?.clientX ?? x0), !!(ev?.ctrlKey || ev?.metaKey || ev?.shiftKey))
        }
      }
    })
  }

  return (
    <div
      ref={fila}
      className={`pista pista-audio-clips${editar?.audioBloqueado ? ' bloqueada' : ''}${editar?.pistaAudioSilenciada ? ' silenciada' : ''}${destino ? ' destino' : ''}`}
      data-carril={carril === undefined ? undefined : String(carril)}
      style={{ '--franja-nombre': `${FRANJA_NOMBRE}px` } as React.CSSProperties}
    >
      {fantasma && (
        <div
          className="audio-clip fantasma"
          style={{ left: fantasma.desde * porSeg, width: Math.max(8, (fantasma.hasta - fantasma.desde) * porSeg) }}
        >
          {ondaSrc && (
            <OndaClip
              src={ondaSrc(fantasma.src)}
              porSeg={porSeg}
              duracion={durFantasma}
              {...lienzosDe(fantasma.desde, durFantasma)}
              inicio={fantasma.inicioFuente ?? 0}
              fin={fantasma.finFuente ?? 0}
              velocidad={fantasma.velocidad}
              reversa={fantasma.reversa}
              volumen={fantasma.silencio ? 0 : (fantasma.volumen ?? 1)}
              fadeIn={fantasma.fadeIn ?? 0}
              fadeOut={fantasma.fadeOut ?? 0}
              antes={fantasma.antes}
              despues={fantasma.despues}
            />
          )}
        </div>
      )}
      {visibles.map((a) => {
        const dur = Math.max(0.2, a.hasta - a.desde)
        const w = Math.max(8, dur * porSeg)
        const clipMudo = !!editar?.pistaAudioSilenciada || !!a.silencio
        const vol = clipMudo ? 0 : (a.volumen ?? 1)
        const fIn = a.fadeIn ?? 0
        const fOut = a.fadeOut ?? 0
        return (
          <div
            key={a.id}
            data-id={a.id}
            className={`audio-clip${a.esSeparado ? ' separado' : ''}${elegidas?.includes(a.id) ? ' elegida' : ''}${clipMudo ? ' silencio' : ''}`}
            style={{ left: a.desde * porSeg, width: w }}
            onPointerDown={a.esSeparado && editar ? (e) => arrastrarCuerpo(e, a) : undefined}
          >
            {ondaSrc && (
              <OndaClip
                src={ondaSrc(a.src)}
                porSeg={porSeg}
                duracion={dur}
                {...lienzosDe(a.desde, dur)}
                inicio={a.inicioFuente ?? 0}
                fin={a.finFuente ?? 0}
                velocidad={a.velocidad}
                reversa={a.reversa}
                volumen={vol}
                fadeIn={fIn}
                fadeOut={fOut}
                antes={a.antes}
                despues={a.despues}
              />
            )}
            {/* Con las manijas de fundido a la vista, el nombre empieza tras la de la izquierda y el icono va después. */}
            <span className={`audio-clip-nombre${editar && w >= 26 ? ' con-fades' : ''}`}>
              <span className="audio-clip-texto">{a.nombre}</span>
              {a.origenClip && w >= 40 && <IconoEnlace separado={!!a.esSeparado} />}
            </span>
            {w >= 76 && !tip && (a.silencio || Math.abs(vol - 1) >= 0.02) && (
              <span className="audio-clip-vol-etq">{a.silencio ? t.mudo : `${Math.round(vol * 100)}%`}</span>
            )}
            {editar && (
              <>
                <div
                  className={`audio-clip-vol${tip?.id === a.id ? ' activo' : ''}`}
                  style={{ top: `${volTopPct(vol)}%` }}
                  onPointerDown={(e) => arrastrarVolumen(e, a)}
                  onDoubleClick={(e) => {
                    if (!editar?.onAudioVolumen || editar.audioBloqueado) return
                    e.stopPropagation()
                    editar.onAudioVolumen(a, 1, 'inicio')
                    editar.onAudioVolumen(a, 1, 'fin')
                  }}
                />
                {w >= 26 && (
                  <>
                    <i
                      className={`audio-clip-fade ini${fIn - (a.antes ?? 0) > 0.01 ? ' con' : ''}`}
                      onPointerDown={(e) => arrastrarFade(e, a, 'ini')}
                    />
                    <i
                      className={`audio-clip-fade fin${fOut - (a.despues ?? 0) > 0.01 ? ' con' : ''}`}
                      onPointerDown={(e) => arrastrarFade(e, a, 'fin')}
                    />
                  </>
                )}
                {a.esSeparado && w >= 18 && (
                  <>
                    <i className="audio-borde ini" onPointerDown={(e) => arrastrarBorde(e, a, 'ini')} />
                    <i className="audio-borde fin" onPointerDown={(e) => arrastrarBorde(e, a, 'fin')} />
                  </>
                )}
              </>
            )}
            {tip?.id === a.id && <span className="audio-clip-tip">{tip.txt}</span>}
          </div>
        )
      })}
      {menu && editar?.onAlternarAudio && (
        <MenuEnlace menu={menu} onAlternar={editar.onAlternarAudio} onCerrar={cerrarMenu} />
      )}
    </div>
  )
})

/**
 * La onda de un audio de la línea, en lienzos de `BALDOSA` px como mucho: solo los que tocan lo visible (de `primera` a
 * `ultima`, los de `baldosasEnVista`), así que ni el zoom ni el largo del audio la hacen desaparecer.
 */
const OndaClip = memo(function OndaClip({
  src,
  porSeg,
  duracion,
  primera,
  ultima,
  inicio,
  fin,
  velocidad = 1,
  reversa,
  volumen = 1,
  fadeIn = 0,
  fadeOut = 0,
  antes,
  despues
}: TramoDeOnda & {
  src: string
  porSeg: number
  duracion: number
  primera: number
  ultima: number
}) {
  const caja = useRef<HTMLSpanElement>(null)
  const onda = useOnda(src)
  const ancho = anchoDeOnda(duracion, porSeg)
  // El alto del audio sigue al de su pista, que se arrastra: la onda se vuelve a dibujar en su nueva caja.
  const [alto, setAlto] = useState(0)
  useLayoutEffect(() => {
    const c = caja.current
    if (!c) return
    const medir = () => setAlto(c.clientHeight)
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(c)
    return () => ro.disconnect()
  }, [])
  const tramo = useMemo(
    () => ({ inicio, fin, velocidad, reversa, volumen, fadeIn, fadeOut, antes, despues }),
    [inicio, fin, velocidad, reversa, volumen, fadeIn, fadeOut, antes, despues]
  )
  const baldosas: ReactNode[] = []
  if (onda && alto)
    for (let k = primera; k <= ultima; k++)
      baldosas.push(<BaldosaDeOnda key={k} {...{ onda, tramo, porSeg, ancho, alto }} x0={k * BALDOSA} />)
  return (
    <span ref={caja} className="audio-clip-onda">
      {baldosas}
    </span>
  )
})

/** Lo que mide la onda de un audio de la línea, en px. */
const anchoDeOnda = (duracion: number, porSeg: number) => Math.max(8, Math.round(duracion * porSeg))

/** El trozo de una onda de `ancho` px que empieza en `x0`. Todo se dibuja con las medidas de la onda entera. */
const BaldosaDeOnda = memo(function BaldosaDeOnda({
  onda,
  tramo,
  porSeg,
  ancho,
  x0,
  alto
}: {
  onda: Onda
  tramo: TramoDeOnda
  porSeg: number
  ancho: number
  x0: number
  alto: number
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const x1 = Math.min(ancho, x0 + BALDOSA)
  useLayoutEffect(() => {
    const c = lienzo.current
    if (!c) return
    const dpr = devicePixelRatio || 1
    c.width = Math.round((x1 - x0) * dpr)
    c.height = Math.round(alto * dpr)
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.translate(-x0, 0)
    const colores = coloresDeOnda(c)
    // Bajo el nombre y anclada abajo (`cajaDeOnda`): 0 dBFS llega al borde de arriba de la caja.
    const caja = cajaDeOnda(alto)
    const base = caja.y + caja.alto
    const sonido = sonidoDeTramo(tramo)
    g.globalAlpha = 0.72
    // Cada tramo de columnas del mismo color va con un solo `fillStyle`: cuesta lo mismo que la onda de un color.
    let banda = -1
    for (let x = x0; x < x1; x += 2) {
      // El pico de lo que suena en esta columna y su ganancia: el alto y el color salen del mismo nivel.
      const { pico, ganancia } = nivelEn(onda, sonido, x / porSeg, 2 / porSeg)
      const h = altoDePico(pico, ganancia, caja.alto)
      const b = bandaDeNivel(pico, ganancia)
      if (b !== banda) {
        banda = b
        g.fillStyle = colores[b]
      }
      g.fillRect(x, base - h, 1.4, h)
    }
    // Rampa visual de Fade In / Fade Out sobre la onda, en su caja: sube desde el silencio, abajo, hasta el nivel lleno.
    // Va de punta a punta del bloque: en un tramo de dentro cae fuera del lienzo, y una más larga sigue en el siguiente.
    const { fadeIn = 0, fadeOut = 0, antes = 0, despues = 0 } = tramo
    const desde = -antes * porSeg
    const hasta = ancho + despues * porSeg
    g.fillStyle = colores[BANDA_NORMAL]
    g.globalAlpha = 0.14
    const rampa = (borde: number, dentro: number) => {
      g.beginPath()
      g.moveTo(borde, caja.y)
      g.lineTo(dentro, caja.y)
      g.lineTo(borde, base)
      g.closePath()
      g.fill()
    }
    if (fadeIn > 0.01) rampa(desde, Math.min(hasta, desde + fadeIn * porSeg))
    if (fadeOut > 0.01) rampa(hasta, Math.max(desde, hasta - fadeOut * porSeg))
  }, [onda, tramo, porSeg, ancho, x0, x1, alto])
  return <canvas ref={lienzo} style={{ position: 'absolute', top: 0, left: x0, width: x1 - x0, height: '100%' }} />
})

/**
 * La onda de cada audio que suena, en su tramo: la voz arriba y el resto debajo. Se dibuja en un lienzo del ancho de la
 * vista, que se repinta al desplazar o acercar: así sirve igual para un short que para un video de media hora.
 */
function Ondas({
  sessionId,
  pistas,
  porSeg,
  izq,
  ancho
}: {
  sessionId: string
  pistas: Pista[]
  porSeg: number
  izq: number
  ancho: number
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const [datos, setDatos] = useState<Record<string, Onda>>({})
  const orden = [...pistas].sort(
    (a, b) => Number(/voz|narr|voice/i.test(b.ruta)) - Number(/voz|narr|voice/i.test(a.ruta))
  )
  const clave = orden.map((p) => p.ruta).join('|')

  useEffect(() => {
    const corte = new AbortController()
    const rutas = [...new Set(pistas.map((p) => p.ruta))]
    setDatos((d) => Object.fromEntries(rutas.filter((r) => d[r]).map((r) => [r, d[r]])))
    for (const ruta of rutas) {
      const url = `/api/sessions/${sessionId}/onda?ruta=${encodeURIComponent(ruta)}`
      bajarArchivo<Onda>(url, 'json', { signal: corte.signal })
        .then((o) => {
          if (!corte.signal.aborted) setDatos((d) => ({ ...d, [ruta]: o }))
        })
        .catch(() => {})
    }
    return () => corte.abort()
  }, [sessionId, pistas])

  useLayoutEffect(() => {
    const c = lienzo.current
    if (!c || !ancho) return
    const dpr = devicePixelRatio || 1
    const alto = c.clientHeight
    c.width = Math.round(ancho * dpr)
    c.height = Math.round(alto * dpr)
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    g.clearRect(0, 0, ancho, alto)
    const colores = coloresDeOnda(c)
    const carriles = Math.max(1, orden.length)
    orden.forEach((p, k) => {
      const o = datos[p.ruta]
      if (!o) return
      // La voz lleva más alto y más fuerza que lo demás.
      const alto1 = k === 0 && carriles > 1 ? alto * 0.62 : carriles > 1 ? (alto * 0.38) / (carriles - 1) : alto
      const y0 = k === 0 ? 0 : alto * 0.62 + (k - 1) * alto1
      // La misma regla que en cada audio: anclada abajo de su carril y 0 dBFS en el borde (aquí sin nombre encima).
      const caja = cajaDeOnda(alto1, 0)
      const base = y0 + caja.y + caja.alto
      g.globalAlpha = k === 0 ? 0.75 : 0.35
      let banda = -1
      for (let x = 0; x < ancho; x += 2) {
        const t = (izq + x) / porSeg
        if (t < p.desde || t > p.hasta) continue
        const enFuente = t - p.desde + p.recorte
        const v = picoEntre(o, enFuente, enFuente + 2 / porSeg)
        const h = altoDePico(v, 1, caja.alto)
        const b = bandaDeNivel(v, 1)
        if (b !== banda) {
          banda = b
          g.fillStyle = colores[b]
        }
        g.fillRect(x, base - h, 1.4, h)
      }
    })
  }, [datos, porSeg, izq, ancho, clave])

  return (
    <div className="pista pista-audio">
      <canvas ref={lienzo} style={{ left: izq, width: ancho }} />
    </div>
  )
}
