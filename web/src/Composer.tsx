import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { mensaje } from '../../shared/errores.ts'
import type { GastoFlow, Model } from '../../shared/types'
import { proveedorDe, type Proveedor } from '../../shared/providers'
import { imageUrl, Thumbs, type Attached } from './Images'
import { ElegirImagen } from './ElegirImagen'
import { esIcono, Icono } from './Iconos'
import { useIdioma, useTextos } from './idioma'
import { Logo } from './Logos'
import { VistaAyuda } from './Ayuda'
import { Dictado } from './Dictado'
import { FlowEnUso, LimitesContexto } from './LimitesContexto'
import { useMenuFlotante } from './menu-flotante'
import { algoEncima, ARCHIVO, type Escrito, ESPERA_ESC, queHace } from './composer-teclas'
import {
  invocacion,
  LINK,
  LINK_ICON,
  linkParts,
  QUOTE,
  QUOTE_ICON,
  quoteRef,
  quoteText,
  THREAD,
  THREAD_ICON,
  threadIconOf
} from './etiquetas'
import { subirRuta } from './archivos'
import { escuchar } from './senales'
import { textos } from './textos/index.ts'
import { toast } from './Toast'

/**
 * El aviso con el que el inicio le pasa al compositor lo que se soltó fuera de él (`Soltar.tsx`): los archivos y el texto
 * (un enlace). Le pasa lo mismo que si se hubiera soltado encima.
 */
export type Soltado = { files: File[]; texto: string }

/**
 * Si lo que se arrastra salió de esta misma página (un texto del campo, la imagen de una card): eso no se adjunta. Solo
 * lo de esta página dispara `dragstart`. Se olvida con `dragend` o, si lo arrastrado ya no está en la página para
 * avisarlo, después de soltarlo.
 */
let deAqui = false
addEventListener('dragstart', () => (deAqui = true), true)
addEventListener('dragend', () => (deAqui = false), true)
addEventListener('drop', () => setTimeout(() => (deAqui = false)), true)
export const desdeFuera = () => !deAqui

/** Lo que trae algo soltado: sus archivos o, si no trae, el enlace o el texto. Se lee durante el `drop`, después ya no está. */
export function soltado(dt: DataTransfer): Soltado {
  const files = Array.from(dt.files)
  // `text/uri-list` lleva un enlace por línea, y comentarios con `#`.
  const enlaces = dt
    .getData('text/uri-list')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith('#'))
  return { files, texto: files.length ? '' : enlaces.join(' ') || dt.getData('text/plain') }
}

/**
 * Lo escrito en el campo sin mandar: el HTML con sus etiquetas, el texto que saldría y las imágenes subidas. `aparte` es lo
 * que se estaba escribiendo cuando un mensaje del chat ocupó el campo para editarlo.
 */
export interface Draft {
  html: string
  text: string
  images: (Attached & { chip: boolean })[]
  aparte?: Draft
}

export interface Choice {
  model: string
  effort?: string
}

/** Los desplegables separan las dos familias para encontrar cada modelo de un vistazo. */
export function gruposModelos(models: Model[], conectados?: Proveedor[]) {
  const t = textos('composer')
  // texto-fijo: nombres propios; lo demás sale del diccionario
  const grupos = [
    { id: 'claude', label: 'Anthropic' },
    { id: 'codex', label: 'OpenAI' },
    { id: 'opencode', label: t.grupoOpenCodeGratis },
    // Los de pago de OpenCode, debajo de los gratis: se cobran del saldo de la cuenta.
    { id: 'opencode', label: t.grupoOpenCodePago, pago: true },
    { id: 'deepseek', label: 'DeepSeek · beta' },
    { id: 'grok', label: 'Grok · beta' },
    { id: 'antigravity', label: 'Antigravity · beta' },
    { id: 'gemini', label: 'Gemini · beta' },
    { id: 'cursor', label: 'Cursor' },
    { id: 'muse', label: 'Muse Code (Meta)' },
    { id: 'pi', label: t.grupoPiGratis },
    { id: 'pi', label: t.grupoPiPago, pago: true },
    { id: 'devin', label: 'Devin · beta' }
  ]

  // Si se pasan proveedores conectados, priorizamos los que tienen cuenta activa primero
  const ordenados =
    conectados && conectados.length > 0
      ? [...grupos].sort((a, b) => {
          const aCon = conectados.includes(a.id as Proveedor) ? 1 : 0
          const bCon = conectados.includes(b.id as Proveedor) ? 1 : 0
          return bCon - aCon
        })
      : grupos

  return ordenados
    .map((p) => {
      const estaConectado = conectados ? conectados.includes(p.id as Proveedor) : true
      return {
        label: p.label + (conectados && estaConectado ? ' ✓' : ''),
        options: models
          .filter((m) => proveedorDe(m.id) === p.id && !!m.precio === !!p.pago)
          .map((m) => ({ value: m.id, label: m.precio ? `${m.label} · ${m.precio}` : m.label }))
      }
    })
    .filter((g) => g.options.length > 0)
}

/** Las que Claude sabe leer. */
const IMAGE = /^image\/(png|jpeg|gif|webp)$/

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** El icono de una card: una imagen (`/icon.svg`), el nombre de un icono de trazo (`Iconos.tsx`) o un emoji de las de antes. */
export const Icon = ({ icon }: { icon: string }) =>
  icon.startsWith('/') ? (
    <img className="icon-img" src={icon} alt="" />
  ) : esIcono(icon) ? (
    <Icono de={icon} className="icon-trazo" />
  ) : (
    <>{icon}</>
  )

/**
 * El texto del campo, sin las etiquetas de imagen: las imágenes viajan aparte. La etiqueta de un archivo se vuelve su
 * ruta entre comillas, para que el agente la abra aunque tenga espacios; la de un hilo, su referencia entera.
 */
function read(el: Node): string {
  let out = ''
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent
    else if (n instanceof HTMLElement && n.dataset.path !== undefined) out += `"${n.dataset.path}"`
    else if (n instanceof HTMLElement && n.dataset.ref !== undefined) out += n.dataset.ref
    else if (n instanceof HTMLElement && !n.dataset.src) {
      if (n.tagName === 'BR') out += '\n'
      else out += (n.tagName === 'DIV' && out && !out.endsWith('\n') ? '\n' : '') + read(n)
    }
  })
  return out
}

/**
 * El foco no se pierde: si lo que lo tenía con el teclado se va o se apaga (el botón que mandó, el de parar, una fila que
 * se plegó), pasa a `destino`. Con el ratón todo queda igual, y si alguien ya lo tomó, se lo queda.
 */
export function useFocoSeguro(caja: RefObject<HTMLElement | null>, destino: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = caja.current
    if (!el) return
    let ultimo: Element | null = null
    const enfocar = ({ target: t }: FocusEvent) => {
      ultimo = t instanceof Element && t !== destino.current && el.contains(t) && t.matches(':focus-visible') ? t : null
    }
    const tocar = () => void (ultimo = null)
    const mirar = () => {
      if (!ultimo || (ultimo.isConnected && !ultimo.matches(':disabled'))) return
      const foco = document.activeElement
      const suelto = !foco || foco === document.body || foco === ultimo
      ultimo = null
      if (suelto) destino.current?.focus({ preventScroll: true })
    }
    const cambios = new MutationObserver(mirar)
    cambios.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] })
    document.addEventListener('focusin', enfocar)
    document.addEventListener('pointerdown', tocar, true)
    return () => {
      cambios.disconnect()
      document.removeEventListener('focusin', enfocar)
      document.removeEventListener('pointerdown', tocar, true)
    }
  }, [caja, destino])
}

/** Lo que hay ahora en el campo. Lo que se escriba detrás queda fuera: el final no se mueve al seguir escribiendo. */
function loEscrito(campo: HTMLElement): Range {
  const r = document.createRange()
  r.selectNodeContents(campo)
  const ultimo = campo.lastChild
  if (ultimo?.nodeType === Node.TEXT_NODE) r.setEnd(ultimo, ultimo.textContent?.length ?? 0)
  return r
}

/**
 * Quita del campo lo que ya se mandó y deja lo que se añadió mientras viajaba, con el cursor donde estaba. Si lo mandado
 * también se tocó, no se puede separar: se queda todo, y da `false`.
 */
function quitarMandado(campo: HTMLElement, mandado: Range, texto: string): boolean {
  if (read(mandado.cloneContents()).trim() !== texto) return false
  mandado.deleteContents()
  if (!read(campo).trim() && !campo.querySelector('[data-src]')) campo.replaceChildren()
  return true
}

/** Qué es la invocación marcada, en el idioma de ahora. El `dataset` se queda con su palabra: va en los borradores. */
function titularInvocacion(el: HTMLElement) {
  const etiqueta = el.querySelector<HTMLElement>('.invocacion-chip')
  if (!etiqueta) return
  const nombre = etiqueta.textContent ?? ''
  const t = textos('composer')
  etiqueta.title = etiqueta.dataset.tipo === 'Comando' ? t.comando(nombre) : t.skill(nombre)
}

/** Marca la invocación sin cambiar el texto enviado ni perder el cursor al seguir escribiendo. */
function etiquetarInvocacion(el: HTMLElement) {
  const sel = getSelection()
  const rango = sel?.rangeCount ? sel.getRangeAt(0) : undefined
  const dentro = rango && el.contains(rango.startContainer) && el.contains(rango.endContainer)
  const posicion = (node: Node, offset: number) => {
    const r = document.createRange()
    r.selectNodeContents(el)
    r.setEnd(node, offset)
    return r.toString().length
  }
  const cursor = dentro
    ? [posicion(rango.startContainer, rango.startOffset), posicion(rango.endContainer, rango.endOffset)]
    : undefined

  // Chromium puede conservar el estilo de una etiqueta borrada como <font>/<span style>. El campo sigue siendo plano.
  el.querySelectorAll<HTMLElement>('font, span[style], b').forEach((n) => {
    if (!n.closest('.chip')) n.replaceWith(...n.childNodes)
  })
  el.normalize()
  const anterior = el.querySelector<HTMLElement>('.invocacion-chip')
  const primero = el.firstChild
  const texto = primero?.textContent ?? ''
  const comando = invocacion(texto)
  if (anterior === primero && comando?.nombre === texto && anterior?.dataset.tipo === comando.tipo) return
  if (anterior) anterior.replaceWith(...anterior.childNodes)
  el.normalize()
  const nodo = el.firstChild
  const actual = nodo?.nodeType === Node.TEXT_NODE ? invocacion(nodo.textContent ?? '') : undefined
  if (actual && nodo) {
    const r = document.createRange()
    r.setStart(nodo, actual.inicio)
    r.setEnd(nodo, actual.inicio + actual.nombre.length)
    const etiqueta = document.createElement('span')
    etiqueta.className = 'chip invocacion-chip'
    etiqueta.dataset.tipo = actual.tipo
    r.surroundContents(etiqueta)
    titularInvocacion(el)
    // surroundContents deja un nodo vacío delante si la invocación empieza en el primer carácter.
    if (!el.firstChild?.textContent) el.firstChild?.remove()
  }

  if (cursor && sel) {
    const r = document.createRange()
    r.selectNodeContents(el)
    r.collapse(true)
    for (const [i, offset] of cursor.entries()) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let restante = offset
      let n = walker.nextNode()
      while (n && restante > (n.textContent?.length ?? 0)) {
        restante -= n.textContent?.length ?? 0
        n = walker.nextNode()
      }
      if (n) {
        if (i === 0) r.setStart(n, restante)
        else r.setEnd(n, restante)
      }
    }
    sel.removeAllRanges()
    sel.addRange(r)
  }
}

/** La etiqueta de una imagen dentro del texto, como en T3 Code: miniatura, nombre y peso. Se borra como una letra. */
function chip(file: File, src: string): HTMLElement {
  return chipImagen(file.name || 'imagen.png', size(file.size), src)
}

/** La misma etiqueta con nombre y detalle ya dados: la usa también una imagen que viene de «Mis imágenes». */
function chipImagen(nombre: string, detalle: string, src: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'chip'
  el.contentEditable = 'false'
  el.dataset.src = src
  const img = document.createElement('img')
  img.src = src
  const small = document.createElement('small')
  small.textContent = detalle
  el.append(img, nombre, small)
  return el
}

/** La etiqueta de cualquier otro archivo: extensión, nombre y peso. Su ruta se pone al terminar de subir. */
function fileChip(file: File): HTMLElement {
  const el = chipArchivo(file.name, '')
  const small = document.createElement('small')
  small.textContent = size(file.size)
  el.append(small)
  return el
}

/** La misma etiqueta con la ruta ya puesta y sin el peso: la de un archivo de un mensaje que vuelve al campo. */
function chipArchivo(nombre: string, ruta: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'chip'
  el.contentEditable = 'false'
  el.dataset.path = ruta
  const ext = document.createElement('b')
  ext.className = 'ext'
  ext.textContent = (/\.(\w{1,5})$/.exec(nombre)?.[1] ?? textos('composer').archivo).toUpperCase()
  el.append(ext, nombre)
  return el
}

/** La etiqueta de un hilo pegado: icono de su card y título. Guarda la referencia entera, que es lo que se manda. */
function threadChip(ref: string, title: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'chip'
  el.contentEditable = 'false'
  el.dataset.ref = ref
  el.title = ref
  const icon = threadIconOf(ref)
  el.innerHTML = `${icon ? '<span class="chip-emoji"></span>' : `<svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${THREAD_ICON}"/></svg>`}<span class="chip-name"></span>`
  if (icon?.startsWith('/'))
    el.querySelector('.chip-emoji')!.innerHTML = `<img class="icon-img" src="${icon}" alt="" />`
  else if (icon) el.querySelector('.chip-emoji')!.textContent = icon
  el.querySelector('.chip-name')!.textContent = title
  return el
}

/** La etiqueta de un enlace pegado: eslabón, sitio y ruta. Guarda el enlace entero, que es lo que se manda. */
function linkChip(url: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'chip link-chip'
  el.contentEditable = 'false'
  el.dataset.ref = url
  el.title = url
  el.innerHTML = `<svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${LINK_ICON}"/></svg><span class="chip-name"><span></span><small></small></span>`
  const [host, rest] = linkParts(url)
  el.querySelector('.chip-name span')!.textContent = host
  el.querySelector('.chip-name small')!.textContent = rest
  return el
}

/** La etiqueta de una cita: comillas y el texto en una línea. Guarda el bloque `>` entero, que es lo que se manda. */
function quoteChip(text: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'chip quote-chip'
  el.contentEditable = 'false'
  el.dataset.ref = quoteRef(text)
  el.title = text
  el.innerHTML = `<svg class="chip-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${QUOTE_ICON}"/></svg><span class="chip-name"></span>`
  el.querySelector('.chip-name')!.textContent = text.trim().replace(/\s+/g, ' ')
  return el
}

/** El texto pegado, con cada referencia a un hilo y cada enlace vueltos etiqueta. Sin ninguno, nada: pega el navegador. */
function withChips(text: string): Node[] {
  if (!new RegExp(THREAD).test(text) && !LINK.test(text)) return []
  // `split` con un grupo deja: texto, título, texto, título…; la referencia entera se recupera con `match`.
  const refs = text.match(new RegExp(THREAD, 'g')) ?? []
  return text
    .split(new RegExp(THREAD, 'g'))
    .flatMap((part, i) =>
      i % 2 === 0 ? withLinks(part) : [threadChip(refs[(i - 1) / 2], part), document.createTextNode(' ')]
    )
}

function withLinks(text: string): Node[] {
  const links = text.match(new RegExp(LINK, 'g')) ?? []
  const parts = text.split(new RegExp(LINK, 'g'))
  return parts.flatMap((part, i) => [
    ...(part ? [document.createTextNode(part)] : []),
    // Un espacio tras la etiqueta solo si cierra lo pegado: ahí hace falta para que el cursor quede después.
    ...(i < links.length ? [linkChip(links[i]), ...(parts[i + 1] ? [] : [document.createTextNode(' ')])] : [])
  ])
}

/**
 * Un mensaje ya mandado, otra vez como estaba en el campo: sus citas, archivos, hilos y enlaces vuelven a ser etiquetas.
 * Lo que se lee de ellas (`read`) es el mismo texto. Un `split` con grupos deja lo suelto y lo suyo por turnos.
 */
function comoEstaba(mensaje: string): Node[] {
  const suelto = (t: string) =>
    t.split(new RegExp(ARCHIVO, 'g')).flatMap((parte, i, partes) => {
      if (i % 3 === 1) return []
      if (i % 3 === 2) return [chipArchivo(parte, partes[i - 1])]
      const refs = parte.match(new RegExp(THREAD, 'g')) ?? []
      return parte
        .split(new RegExp(THREAD, 'g'))
        .flatMap((p, k) => (k % 2 === 0 ? withLinks(p) : [threadChip(refs[(k - 1) / 2], p)]))
    })
  const nodos = mensaje
    .split(new RegExp(QUOTE, 'g'))
    .flatMap((parte, i) => (i % 2 === 0 ? suelto(parte) : [quoteChip(quoteText(parte))]))
  // Detrás de una etiqueta hace falta texto para que el cursor quede después.
  return nodos.at(-1) instanceof HTMLElement ? [...nodos, document.createTextNode(' ')] : nodos
}

/**
 * «Uso»: cuánto le queda al agente para recordar este chat y cuánto queda de tu plan, a un clic. Antes era un círculo con
 * un % junto a Enviar, y se leía como el avance del video. Todo se mide en lo que queda. Con el chat casi lleno sale un
 * punto menta y se puede resumir ya (lo mismo que escribir /compact); si no, el agente lo resume solo al llenarse. El plan
 * se consulta solo con la tarjeta abierta: pedirlo abre Claude Code o Codex.
 */
function Uso({
  used,
  max,
  proveedor,
  flow,
  onCompactar
}: {
  used: number
  max: number
  proveedor: Proveedor
  flow?: GastoFlow
  onCompactar?(): Promise<unknown>
}) {
  const t = useTextos('composer')
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const boton = useRef<HTMLButtonElement>(null)
  const tarjeta = useRef<HTMLSpanElement>(null)
  const queda = Math.max(0, 1 - used / max)
  const pct = Math.round(queda * 100)
  const full = queda < 0.15

  const { estilo } = useMenuFlotante({
    abierto: open,
    ancla: boton,
    menu: tarjeta,
    cerrar: () => setOpen(false),
    ancho: 320,
    alto: 520,
    derecha: true,
    // Encima del compositor y a su ancho, para no tapar lo escrito, «Adjuntar» ni la línea de tiempo de al lado.
    junto: () => {
      const b = boton.current?.getBoundingClientRect()
      const c = boton.current?.closest('.composer')?.getBoundingClientRect()
      return b && c && { left: c.left, top: c.top, right: b.right + 6, bottom: c.bottom }
    }
  })

  return (
    <span className={`uso ${full ? 'full' : ''} ${open ? 'open' : ''}`}>
      <button
        ref={boton}
        type="button"
        className="picker-trigger"
        aria-expanded={open}
        title={t.usoAyuda}
        onClick={() => (setError(''), setOpen(!open))}
      >
        {full && <span className="punto" aria-label={t.chatCasiLleno} />}
        {t.uso}
      </button>
      {open && (
        <span
          ref={tarjeta}
          popover="manual"
          className="picker-menu picker-flotante context-card"
          style={estilo}
          role="dialog"
          aria-label={t.uso}
        >
          <span className="picker-label">{t.memoria}</span>
          <span className="context-figure">{full ? t.casiLlena : t.queda(pct)}</span>
          <span className="context-bar">
            <span style={{ width: `${queda * 100}%` }} />
          </span>
          <span className="context-nota">{t.memoriaNota}</span>
          {full && onCompactar && (
            <button
              className="context-resumir"
              onClick={() =>
                onCompactar().then(
                  () => setOpen(false),
                  (e) => setError(mensaje(e))
                )
              }
            >
              {t.resumirAhora}
            </button>
          )}
          {error && <span className="bad small">{error}</span>}
          <LimitesContexto proveedor={proveedor} />
          <FlowEnUso delChat={flow} />
        </span>
      )}
    </span>
  )
}

/**
 * Un desplegable con la cara de la app, en vez del nativo: el del sistema no se deja pintar. Se abre hacia arriba
 * (el compositor suele vivir abajo), salvo que arriba no quepa: en «Nuevo chat» el compositor está cerca del borde.
 * Se cierra al elegir, al hacer clic fuera o con Escape. También lo usa Opciones → Redes.
 */
/** Desde cuántas opciones un desplegable con `buscar` enseña su buscador (`Picker`). */
const BUSCAR_DESDE = 20

/** Un selector de la barra avisa al composer cuando su menú se abre o cierra. */
const MenusContexto = createContext<((abierto: boolean) => void) | null>(null)

export function Picker(props: {
  label: ReactNode
  className?: string
  menuClassName?: string
  menuWidth?: number
  /** Dentro de otro menú: sube la lista a la capa superior para que no la recorte su contenedor. */
  flotante?: boolean
  value: string
  disabled?: boolean
  /** En una página, no en el compositor: se abre hacia abajo si cabe, y su lista es al menos tan ancha como el botón. */
  abajo?: boolean
  /** Qué se elige, para quien no ve; y la ayuda al pasar el ratón. */
  nombre?: string
  titulo?: string
  /** Con más de `BUSCAR_DESDE` opciones, un buscador arriba de la lista. */
  buscar?: boolean
  /** `detalle` va a la derecha de la opción, apagado (lo que cuesta y tarda cada modelo). Con `proveedor`, su logo; con `logo`, el de esa opción. */
  groups: {
    label: string
    proveedor?: string
    options: { value: string; label: ReactNode; detalle?: string; logo?: string }[]
  }[]
  /** Lo mismo que `nombre`, para quien no ve. */
  etiqueta?: string
  /**
   * Una ayuda por opción (las del editor de imágenes): un botón de información a su lado que, al pasar el ratón o al
   * enfocarlo, enseña `vista` junto a la lista (`Ayuda.tsx`).
   */
  ayuda?: { etiqueta(value: string): string | undefined; vista(value: string): ReactNode }
  onChange(value: string): void
}) {
  const t = useTextos('composer')
  const [open, setOpen] = useState(false)
  const [vista, setVista] = useState<{ valor: string; ancla: HTMLButtonElement }>()
  const esperaVista = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const idVista = useId()
  const mantenerVista = () => clearTimeout(esperaVista.current)
  const mostrarVista = (valor: string, ancla: HTMLButtonElement) => {
    mantenerVista()
    setVista((actual) => (actual?.ancla === ancla ? actual : { valor, ancla }))
  }
  const ocultarVista = () => {
    mantenerVista()
    esperaVista.current = setTimeout(() => setVista(undefined), 180)
  }
  useEffect(() => {
    if (!open) setVista(undefined)
    return () => clearTimeout(esperaVista.current)
  }, [open])
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const avisar = useContext(MenusContexto)
  const estaba = useRef(false)
  useEffect(() => {
    avisar?.(open)
    estaba.current = open
  }, [open, avisar])
  useEffect(() => () => void (estaba.current && avisar?.(false)), [avisar])
  const [busca, setBusca] = useState('')
  const largo = !!props.buscar && props.groups.reduce((n, g) => n + g.options.length, 0) > BUSCAR_DESDE
  const palabras = largo ? busca.toLowerCase().split(/\s+/).filter(Boolean) : []
  const groups = palabras.length
    ? props.groups
        .map((g) => ({
          ...g,
          options: g.options.filter((o) =>
            palabras.every((p) => `${g.label} ${typeof o.label === 'string' ? o.label : ''}`.toLowerCase().includes(p))
          )
        }))
        .filter((g) => g.options.length)
    : props.groups

  const toggle = () => {
    if (!open) setBusca('')
    setOpen(!open)
  }

  const { estilo, abajo } = useMenuFlotante({
    abierto: open,
    ancla: root,
    menu,
    cerrar: () => setOpen(false),
    enCapa: !!props.flotante,
    abajo: props.abajo,
    ancho: props.menuWidth ?? (open && props.abajo ? Math.max(220, root.current?.offsetWidth ?? 0) : 280)
  })

  useEffect(() => {
    if (!open) return
    // Que se vea la opción elegida aunque la lista sea larga.
    const elegido = menu.current?.querySelector<HTMLButtonElement>('.picker-option.on')
    elegido?.scrollIntoView({ block: 'nearest' })
    // Con buscador, el foco va a él para escribir: aquí y no con `autoFocus`, que en la capa superior llega antes de que se vea.
    if (largo) menu.current?.querySelector<HTMLInputElement>('.picker-buscar')?.focus({ preventScroll: true })
    else if (props.flotante)
      (elegido ?? menu.current?.querySelector<HTMLButtonElement>('.picker-option'))?.focus({ preventScroll: true })
    // La ayuda de una opción no la sigue al desplazar la lista.
    const mover = () => setVista(undefined)
    addEventListener('scroll', mover, true)
    return () => removeEventListener('scroll', mover, true)
  }, [open, props.flotante])

  return (
    <div ref={root} className={`picker ${props.className ?? ''} ${open ? 'open' : ''}`}>
      <button
        type="button"
        className="picker-trigger"
        disabled={props.disabled}
        aria-label={props.nombre ?? props.etiqueta}
        title={props.titulo}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            toggle()
          }
        }}
      >
        {props.label}
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          popover={props.flotante ? 'manual' : undefined}
          className={`picker-menu ${props.menuClassName ?? ''} ${props.flotante ? 'picker-flotante' : ''} ${abajo ? 'down' : ''}`}
          style={estilo}
          role="listbox"
          onKeyDown={(e) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
            // En el buscador, Inicio y Fin mueven el cursor por lo escrito.
            if (e.target instanceof HTMLInputElement && (e.key === 'Home' || e.key === 'End')) return
            e.preventDefault()
            const opciones = Array.from(
              menu.current?.querySelectorAll<HTMLButtonElement>('.picker-option, .picker-info') ?? []
            )
            const actual = opciones.indexOf(document.activeElement as HTMLButtonElement)
            const siguiente =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? opciones.length - 1
                  : (actual + (e.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length
            opciones[siguiente]?.focus()
          }}
        >
          {largo && (
            <input
              className="picker-buscar"
              placeholder={t.buscar}
              aria-label={t.buscarEnLista}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) =>
                e.key === 'Enter' && menu.current?.querySelector<HTMLButtonElement>('.picker-option')?.click()
              }
            />
          )}
          {largo && !groups.length && <span className="picker-label">{t.nadaConEseNombre}</span>}
          {groups.map((g, i) => (
            // Por su lugar: el nombre del grupo cambia con el idioma, y con él se iría el foco.
            // biome-ignore lint/suspicious/noArrayIndexKey: el grupo no tiene id
            <div key={i} className="picker-group" data-proveedor={g.proveedor}>
              <span className="picker-label">
                {g.proveedor && <Logo de={g.proveedor} chico />}
                {g.label}
              </span>
              {g.options.map((o) => {
                const opcion = (
                  <button
                    type="button"
                    key={o.value}
                    role="option"
                    aria-selected={o.value === props.value}
                    className={`picker-option ${o.value === props.value ? 'on' : ''}`}
                    onClick={() => {
                      setOpen(false)
                      // El foco vuelve al trigger: si se queda en la opción, al desmontarse el menú cae a body
                      // y el composer pierde :focus-within (las opciones del estilo se esconderían).
                      root.current?.querySelector<HTMLButtonElement>('.picker-trigger')?.focus()
                      if (o.value !== props.value) props.onChange(o.value)
                    }}
                  >
                    {o.logo ? (
                      <span className="picker-modelo-logo">
                        <Logo de={o.logo} chico />
                        {o.label}
                      </span>
                    ) : (
                      o.label
                    )}
                    {o.detalle && <span className="picker-detalle">{o.detalle}</span>}
                    {o.value === props.value && (
                      <svg
                        aria-hidden="true"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    )}
                  </button>
                )
                const ayuda = props.ayuda?.etiqueta(o.value)
                if (!ayuda) return opcion
                return (
                  <div className="picker-fila-info" key={o.value}>
                    {opcion}
                    <button
                      type="button"
                      className="picker-info"
                      aria-label={t.informacion(ayuda)}
                      aria-describedby={vista?.valor === o.value ? idVista : undefined}
                      onPointerEnter={(e) => e.pointerType !== 'touch' && mostrarVista(o.value, e.currentTarget)}
                      onPointerLeave={ocultarVista}
                      onFocus={(e) =>
                        e.currentTarget.matches(':focus-visible') && mostrarVista(o.value, e.currentTarget)
                      }
                      onBlur={ocultarVista}
                      onClick={(e) => mostrarVista(o.value, e.currentTarget)}
                    >
                      <Icono de="informacion" />
                    </button>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
      {open && vista && menu.current && props.ayuda && (
        <VistaAyuda
          id={idVista}
          ancla={vista.ancla}
          menu={menu.current}
          mantener={mantenerVista}
          ocultar={ocultarVista}
        >
          {props.ayuda.vista(vista.valor)}
        </VistaAyuda>
      )}
    </div>
  )
}

/**
 * El campo de texto y el modelo. Enter manda, Shift+Enter baja de línea, Escape dos veces para al agente y ↑ con el campo
 * vacío trae el último mensaje (`composer-teclas.ts`). Una imagen pegada o soltada se adjunta (se ve
 * en miniatura y, si ya hay texto, como etiqueta donde está el cursor); cualquier otro archivo entra como etiqueta y
 * le llega al agente como su ruta. Un enlace pegado también se ve como etiqueta. El clip abre el explorador y hace lo mismo con lo que elijas.
 */
export function Composer(props: {
  models: Model[]
  initial?: Choice
  /** Si llega, manda sobre lo que el compositor eligió: el inicio lo usa para que la card cambie el modelo. */
  choice?: Choice
  running?: boolean
  /** Sigue algo corriendo en segundo plano (subagentes, comandos): Detener lo para aunque el turno haya acabado. */
  background?: boolean
  /** Cambiar de modelo cierra el agente, y con él lo que corre en segundo plano. */
  lockModel?: boolean
  autoFocus?: boolean
  /** Lo que ocupa la conversación en la ventana del modelo. Sin él no sale «Uso». */
  context?: { used: number; max: number }
  /** Los videos de Google Flow de este chat y sus créditos, para «Uso». */
  flow?: GastoFlow
  /** «Resumir ahora» en «Uso», con el chat casi lleno: lo mismo que escribir /compact. */
  onCompactar?(): Promise<unknown>
  /** Lo que va delante del campo: en el chat nuevo, el estilo elegido. */
  antes?: ReactNode
  /** Lo que la card añade a la barra, junto al modelo (la serie, la carpeta, el lote…). */
  extra?: ReactNode
  /** Una fila propia encima de la barra: lo elegido en el hilo (`Encargo.tsx`). */
  fila?: ReactNode
  /** Lo que espera el mensaje antes de salir: el botón de enviar lo dice mientras tanto. */
  esperando?: string
  /** Se puede mandar sin escribir nada: lo que se pide ya va en la barra (una serie, que elige sola su tema). */
  vacio?: boolean
  /** En vez de elegir modelo y esfuerzo aquí: el hilo nuevo trae su propio selector («Optimizado» o «Avanzado»). */
  modelos?: ReactNode
  placeholder: string
  /** Por qué aún no se puede mandar (falta la cuenta…): el botón de enviar lo dice y no manda. */
  bloqueo?: string
  /** Lo que había escrito, para retomar un borrador. Solo cuenta al montarse. */
  draft?: Draft
  /** Cada cambio del campo, para guardarlo como borrador. */
  onDraft?(draft: Draft): void
  /** El último mensaje del hilo, que ↑ vuelve a poner en el campo vacío. */
  onUltimo?(): Escrito | undefined
  /** Aquí deja el compositor cómo poner en el campo un mensaje del hilo, para «Editar» (`MensajeUsuario.tsx`). */
  alCampo?: RefObject<((m: Escrito) => void) | undefined>
  /** Con el agente trabajando, le llega sin abrir otro turno. Cuándo lo lee lo dice la marca del mensaje. */
  onSend(text: string, choice: Choice, images: string[]): Promise<unknown>
  /** Si falla, el modelo vuelve al de antes y el error sale en la barra, como los de mandar. Lo mismo al detener. */
  onChoice?(choice: Choice): Promise<unknown> | void
  onStop?(): Promise<unknown> | void
}) {
  const t = useTextos('composer')
  const [text, setText] = useState(props.draft?.text ?? '')
  const [images, setImages] = useState(props.draft?.images ?? [])
  const [uploading, setUploading] = useState(0)
  const [own, setChoice] = useState<Choice | undefined>(props.initial)
  const choice = props.choice ?? own
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [elegir, setElegir] = useState(false)
  const [enfocado, setEnfocado] = useState(false)
  const [menus, setMenus] = useState(0)
  /** Tras el primer Escape: el siguiente para al agente. */
  const [avisado, setAvisado] = useState(false)
  /** Lo que se escribía al traer un mensaje del chat al campo. No vuelve solo: un Enter de más lo mandaría. */
  const [aparte, setAparte] = useState(props.draft?.aparte)
  /** Cómo quedó el campo al traer un mensaje: si sigue igual, no hay nada escrito que guardar. */
  const traido = useRef<string>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  useFocoSeguro(caja, box)
  const picker = useRef<HTMLInputElement>(null)
  const avisarMenu = useCallback((abierto: boolean) => setMenus((n) => Math.max(0, n + (abierto ? 1 : -1))), [])

  useEffect(() => {
    if (!own && props.initial) setChoice(props.initial)
  }, [props.initial, own])

  useEffect(() => {
    if (!props.draft) return
    box.current!.innerHTML = props.draft.html
    etiquetarInvocacion(box.current!)
    if (!props.autoFocus) return
    // El cursor al final, para seguir escribiendo donde se dejó.
    box.current!.focus()
    getSelection()?.selectAllChildren(box.current!)
    getSelection()?.collapseToEnd()
  }, [])

  useEffect(() => {
    if (props.autoFocus && !props.draft) box.current?.focus()
  }, [props.autoFocus])

  // Al cambiar de idioma, la etiqueta de la invocación. Al abrirlo no: tocaría el borrador, y mirarlo no lo cambia.
  const suIdioma = useIdioma()
  const deEntonces = useRef(suIdioma)
  useEffect(() => {
    if (deEntonces.current === suIdioma) return
    deEntonces.current = suIdioma
    titularInvocacion(box.current!)
  }, [suIdioma])

  /** Lo que hay en el campo. Las vistas previas `blob:` mueren con la página: guarda la URL del servidor de cada imagen. */
  function comoBorrador(): Draft {
    let html = box.current!.innerHTML
    const saved = images.map((i) => {
      const src = i.src.startsWith('blob:') ? imageUrl(i.path) : i.src
      html = html.replaceAll(i.src, src)
      return { ...i, src }
    })
    return { html, text: read(box.current!), images: saved }
  }

  useEffect(() => {
    if (!props.onDraft) return
    // Con el campo vacío, lo que quedó aparte es el borrador: al volver al hilo está en el campo.
    if (aparte && !text.trim() && !images.length) return props.onDraft(aparte)
    props.onDraft({ ...comoBorrador(), ...(aparte && { aparte }) })
  }, [text, images, aparte])

  /** Lee el campo tras cada cambio. Borrar una etiqueta quita su imagen. */
  function sync() {
    const el = box.current!
    etiquetarInvocacion(el)
    setText(read(el))
    const shown = new Set(Array.from(el.querySelectorAll<HTMLElement>('[data-src]'), (c) => c.dataset.src))
    setImages((list) => list.filter((i) => !i.chip || shown.has(i.src)))
  }

  /**
   * Lo dictado (`Dictado.tsx`) entra al final del campo, en un solo trozo provisional que Deepgram corrige mientras
   * hablas; al confirmarlo, el siguiente empieza otro. No sigue al cursor: reemplazar el texto provisional lo movería.
   */
  const dictando = useRef<HTMLSpanElement | null>(null)
  function textoDictado(texto: string, final: boolean) {
    const campo = box.current
    if (!campo) return
    let trozo = dictando.current
    if (trozo && !campo.contains(trozo)) trozo = dictando.current = null
    if (!trozo && texto) {
      trozo = document.createElement('span')
      campo.append(document.createTextNode(read(campo).trim() ? ' ' : ''), trozo)
      dictando.current = trozo
    }
    if (!trozo) return
    trozo.textContent = texto
    if (final) dictando.current = null
    sync()
  }

  /** Pone algo donde está el cursor, o al final si el cursor no está en el campo. */
  function insert(...nodes: Node[]) {
    const el = box.current!
    if (!nodes.length) return
    const sel = getSelection()
    let range = sel?.rangeCount ? sel.getRangeAt(0) : null
    if (!range || !el.contains(range.commonAncestorContainer)) {
      range = document.createRange()
      range.selectNodeContents(el)
      range.collapse(false)
    }
    range.deleteContents()
    for (const n of [...nodes].reverse()) range.insertNode(n)
    range.setStartAfter(nodes[nodes.length - 1])
    range.collapse(true)
    sel?.removeAllRanges()
    sel?.addRange(range)
    sync()
  }

  // Una cita elegida en la conversación entra al final del campo, y el cursor queda detrás para comentarla.
  useEffect(() => {
    const quote = (cita: string) => {
      insert(quoteChip(cita), document.createTextNode(' '))
      box.current?.focus()
    }
    return escuchar('cita', quote)
  }, [])

  /** Lo soltado, aquí o en cualquier parte del inicio: los archivos se adjuntan; un enlace entra como etiqueta, como al pegarlo. */
  function soltar({ files, texto }: Soltado) {
    const el = box.current!
    const sel = getSelection()
    const dentro = !!sel?.rangeCount && el.contains(sel.getRangeAt(0).commonAncestorContainer)
    el.focus()
    // Si el cursor no estaba en el campo, va al final: ahí entra lo soltado.
    if (!dentro) sel?.selectAllChildren(el), sel?.collapseToEnd()
    if (files.length) return void attach(files)
    if (!texto.trim()) return
    const nodes = withChips(texto)
    insert(...(nodes.length ? nodes : [document.createTextNode(texto)]))
  }
  const alSoltar = useRef(soltar)
  alSoltar.current = soltar
  useEffect(() => {
    return escuchar('soltar', (s) => alSoltar.current(s))
  }, [])

  const model = props.models.find((m) => m.id === choice?.model)

  const empty = !props.vacio && !text.trim() && !images.length
  const tieneAlgo = !!text.trim() || images.length > 0
  const trabajando = props.running || props.background
  const ayuda = props.running ? t.otroMensaje : props.placeholder
  // Las opciones del estilo (serie, formato, voz…) se muestran mientras el composer está en uso:
  // con el foco dentro, con un selector abierto o con algo escrito. Lo decide este estado, no el CSS.
  const extraVisible = enfocado || menus > 0 || tieneAlgo

  // El aviso se olvida solo al rato, y también si el agente acaba: el segundo Escape no puede parar otro turno.
  useEffect(() => {
    if (!avisado) return
    if (!trabajando) return setAvisado(false)
    const reloj = setTimeout(() => setAvisado(false), ESPERA_ESC)
    return () => clearTimeout(reloj)
  }, [avisado, trabajando])

  const enCampo = (imagenes: Draft['images']) =>
    JSON.stringify([read(box.current!).trim(), imagenes.map((i) => i.path)])

  /** Pone algo en el campo, con el cursor al final. Lo que se estuviera escribiendo pasa a estar aparte, sobre `debajo`. */
  function ocupar(nodos: Node[], imagenes: Draft['images'], debajo?: Draft) {
    const campo = box.current!
    const escrito = (!!read(campo).trim() || images.length > 0) && traido.current !== enCampo(images)
    setAparte(escrito ? { ...comoBorrador(), aparte: debajo } : debajo)
    dictando.current = null
    campo.replaceChildren(...nodos)
    setImages(imagenes)
    sync()
    campo.focus()
    getSelection()?.selectAllChildren(campo)
    getSelection()?.collapseToEnd()
    campo.scrollTop = campo.scrollHeight
  }

  /** Vuelve a poner un mensaje del hilo, con sus imágenes, para mandarlo como uno nuevo: lo usan ↑ y «Editar». */
  function traer(m: Escrito) {
    // Lo que viaja o se sube sigue en el campo hasta que acabe: apartarlo dejaría guardado algo ya mandado, o a medias.
    if (busy || uploading)
      return toast.info(t.esperaUnMomento, {
        descripcion: busy ? t.seEstaMandando : t.seEstaSubiendo
      })
    const imagenes = m.images.map((path) => ({ path, src: imageUrl(path), chip: false }))
    ocupar(comoEstaba(m.text), imagenes, aparte)
    traido.current = enCampo(imagenes)
  }
  useEffect(() => {
    const { alCampo } = props
    if (!alCampo) return
    alCampo.current = traer
    return () => void (alCampo.current = undefined)
  })

  /** Lo que estaba aparte vuelve al campo; lo que se cambió del mensaje traído queda aparte en su lugar. */
  function recuperar(d: Draft) {
    const plantilla = document.createElement('template')
    plantilla.innerHTML = d.html
    ocupar([...plantilla.content.childNodes], d.images, d.aparte)
    traido.current = undefined
  }

  function traerUltimo(): boolean {
    const ultimo = props.onUltimo?.()
    if (ultimo) traer(ultimo)
    return !!ultimo
  }

  function alTeclear(e: React.KeyboardEvent<HTMLDivElement>) {
    const accion = queHace(e.nativeEvent, {
      // Un campo que se vació a mano puede guardar un `<br>`; un salto de línea escrito son dos.
      vacio: !images.length && !uploading && ['', '\n'].includes(read(e.currentTarget)),
      trabaja: !!trabajando && !!props.onStop,
      encima: algoEncima(e.currentTarget),
      avisado
    })
    if (accion === 'igual') return
    setAvisado(accion === 'avisar')
    if (accion === 'nada' || (accion === 'traer' && !traerUltimo())) return
    e.preventDefault()
    // Apretado se repite: manda la primera. El que paró al agente con su botón no manda además lo escrito.
    if (accion === 'mandar' && !e.repeat) submit()
    if (accion === 'parar') stop()
  }

  async function submit() {
    if (empty || !choice || busy || uploading || props.bloqueo) return
    setBusy(true)
    setError('')
    const texto = text.trim()
    const mandado = loEscrito(box.current!)
    try {
      await props.onSend(
        texto,
        choice,
        images.map((i) => i.path)
      )
      // Se cambió de hilo mientras viajaba: el campo ya no está, y el borrador es de quien manda.
      const campo = box.current
      if (!campo) return
      const quitado = quitarMandado(campo, mandado, texto)
      // Las que llevan etiqueta se van con ella (`sync`); las que se adjuntaron mientras, se quedan.
      setImages((list) => list.filter((i) => !images.includes(i) || (i.chip && !quitado)))
      sync()
    } catch (e) {
      setError(mensaje(e))
    } finally {
      setBusy(false)
    }
  }

  /** El modelo cambia a la vista al elegirlo; si el servidor no lo acepta, vuelve al de antes y dice por qué. */
  async function pick(next: Choice) {
    const antes = own
    setChoice(next)
    setError('')
    try {
      await props.onChoice?.(next)
    } catch (e) {
      setChoice(antes)
      setError(mensaje(e))
    }
  }

  async function stop() {
    setError('')
    try {
      await props.onStop?.()
    } catch (e) {
      setError(mensaje(e))
    }
  }

  async function attach(files: File[]) {
    setUploading((n) => n + files.length)
    // Como en T3: sin texto escrito, la imagen solo sale arriba en miniatura; con texto, además lleva su etiqueta. Las
    // etiquetas entran ya, donde está el cursor; la vista previa sale del archivo mismo y no espera al servidor.
    const chipped = !!read(box.current!).trim()
    // Los demás archivos siempre llevan etiqueta: es lo que el agente recibe como ruta.
    const srcs = files.map((f) => (IMAGE.test(f.type) ? URL.createObjectURL(f) : ''))
    const chips = files.map((f, i) => (srcs[i] ? (chipped ? chip(f, srcs[i]) : null) : fileChip(f)))
    insert(...chips.flatMap((c) => (c ? [c, document.createTextNode(' ')] : [])))
    for (const [i, file] of files.entries()) {
      const src = srcs[i]
      try {
        // Si el servidor no la guardó, no hay ruta: `subirRuta` lanza, y adjuntarla no le manda "undefined" al agente.
        const path = await subirRuta(file, file.name || 'imagen.png')
        const chip = chipped && !!src
        // Si borraron la etiqueta mientras subía, la imagen ya no va.
        if (chip && !box.current?.querySelector(`[data-src="${src}"]`)) continue
        if (src) setImages((list) => [...list, { path, src, chip }])
        else {
          chips[i]!.dataset.path = path
          sync()
        }
      } catch (e) {
        // Su etiqueta se va también: a la vista no queda nada que no vaya a llegar.
        chips[i]?.remove()
        sync()
        setError(mensaje(e))
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  /** Una imagen que ya está en el servidor (la copió «De Mis imágenes» a `data/attachments`): entra como las demás. */
  function adjuntarServidor(p: { path: string; nombre: string; bytes: number }) {
    const src = imageUrl(p.path)
    const chipped = !!read(box.current!).trim()
    if (chipped) insert(chipImagen(p.nombre, size(p.bytes), src), document.createTextNode(' '))
    setImages((list) => [...list, { path: p.path, src, chip: chipped }])
  }

  return (
    <MenusContexto.Provider value={avisarMenu}>
      <div
        ref={caja}
        className={`composer ${dragging ? 'dragging' : ''} ${extraVisible ? 'en-uso' : ''}`}
        onFocus={() => setEnfocado(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEnfocado(false)
        }}
        onDragOver={(e) => (e.preventDefault(), setDragging(true))}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (desdeFuera()) soltar(soltado(e.dataTransfer))
        }}
      >
        <Thumbs
          images={images}
          onRemove={(image) => {
            box.current?.querySelector(`[data-src="${image.src}"]`)?.remove()
            setImages((list) => list.filter((i) => i !== image))
            sync()
          }}
        />
        {aparte && (
          <div className="composer-aparte">
            <span>{t.loQueEscribias(aparte.text.trim().replace(/\s+/g, ' ') || t.imagenes(aparte.images.length))}</span>
            <button type="button" disabled={busy || uploading > 0} onClick={() => recuperar(aparte)}>
              {t.recuperarlo}
            </button>
          </div>
        )}
        {props.antes}
        <div className="editor">
          {!text.trim() && !images.some((i) => i.chip) && (
            <span className="placeholder" aria-hidden="true">
              {ayuda}
            </span>
          )}
          <div
            ref={box}
            className="field"
            contentEditable="plaintext-only"
            role="textbox"
            aria-multiline
            aria-label={t.mensaje}
            aria-placeholder={ayuda}
            onInput={sync}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files)
              if (files.length) {
                e.preventDefault()
                attach(files)
                return
              }
              const nodes = withChips(e.clipboardData.getData('text/plain'))
              if (!nodes.length) return
              e.preventDefault()
              insert(...nodes)
            }}
            onKeyDown={alTeclear}
            onBlur={() => setAvisado(false)}
          />
        </div>
        {props.fila}
        <div className="composer-bar">
          <span className="adjuntos">
            <button
              className="attach"
              title={t.adjuntarArchivos}
              aria-label={t.adjuntarArchivos}
              onClick={() => picker.current?.click()}
            >
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m21.4 11.6-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />
              </svg>
            </button>
            <button
              className="attach"
              title={t.deMisImagenes}
              aria-label={t.adjuntarDeMisImagenes}
              onClick={() => setElegir(true)}
            >
              <Icono de="imagen" />
            </button>
          </span>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              attach(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          {props.modelos ?? (
            <>
              <Picker
                label={model?.label ?? choice?.model ?? t.modelo}
                nombre={t.modeloDe(model?.label ?? choice?.model ?? t.sinElegir)}
                disabled={props.running || props.lockModel}
                groups={gruposModelos(props.models)}
                value={model?.id ?? choice?.model ?? ''}
                onChange={(id) => {
                  const m = props.models.find((x) => x.id === id)!
                  pick({
                    model: id,
                    effort: m.efforts.includes(choice?.effort ?? '') ? choice?.effort : m.defaultEffort
                  })
                }}
              />
              {model && model.efforts.length > 0 && (
                <Picker
                  label={choice?.effort ?? ''}
                  nombre={t.esfuerzoDe(choice?.effort ?? t.sinElegir)}
                  disabled={props.running || props.lockModel}
                  groups={[{ label: t.esfuerzo, options: model.efforts.map((e) => ({ value: e, label: e })) }]}
                  value={choice?.effort ?? ''}
                  onChange={(effort) => pick({ ...choice!, effort })}
                />
              )}
            </>
          )}
          {props.extra != null && (
            <div className={`composer-extra ${extraVisible ? 'visible' : ''}`}>{props.extra}</div>
          )}
          <span className="spacer" />
          {props.context && (
            <Uso
              {...props.context}
              proveedor={proveedorDe(choice?.model ?? '')}
              flow={props.flow}
              onCompactar={props.onCompactar}
            />
          )}
          {uploading > 0 && <span className="muted small">{t.subiendo}</span>}
          {error && (
            <span className="bad small" role="alert">
              {error}
            </span>
          )}
          {avisado && (
            <span className="muted small" role="status">
              {t.escOtraVez}
            </span>
          )}
          <Dictado onTexto={textoDictado} onFin={() => (dictando.current = null)} />
          {(!trabajando || !empty) && (
            <button
              className="send"
              title={props.esperando ?? props.bloqueo ?? (props.running ? t.enviarSinParar : t.enviarEnter)}
              disabled={empty || busy || uploading > 0 || !!props.bloqueo}
              aria-label={props.esperando ?? t.enviar}
              aria-busy={!!props.esperando}
              onClick={() => submit()}
            >
              {props.esperando ? <span className="dictado-giro" /> : <Icono de="flechaArriba" />}
            </button>
          )}
          {trabajando && (
            <button
              className="send stop"
              title={props.running ? t.detener : t.detenerFondo}
              aria-label={props.running ? t.detener : t.detenerFondo}
              onClick={stop}
            >
              <Icono de="parar" />
            </button>
          )}
        </div>
        {elegir && (
          <ElegirImagen onCerrar={() => setElegir(false)} onAdjuntar={(p) => (setElegir(false), adjuntarServidor(p))} />
        )}
      </div>
    </MenusContexto.Provider>
  )
}
