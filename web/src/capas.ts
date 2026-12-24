/**
 * Lo que se abre encima de la app. Los diálogos (`Dialogo.tsx`) y el visor de Imágenes (`VisorImagen.tsx`) se apilan
 * aquí: mientras hay uno, lo de detrás queda inerte (ni Tab ni el lector de pantalla llegan), las teclas son del de
 * arriba y, al cerrarlo, el foco vuelve a quien lo abrió. Un aviso con botones («Deshacer», `AvisoDeshacer.tsx`) se
 * anota con `dejarVivo`: sigue a mano encima de todo, y Tab pasa por él tras lo del diálogo. Los menús, en
 * `menu-flotante.ts`.
 *
 * No es un `<dialog>` modal: ese va en la capa superior y deja debajo, tapados y sin clic, los avisos (`Toast.tsx`) y
 * los tooltips (`Tooltip.tsx`), que tienen que verse encima. `inert` da el mismo encierro del foco sin eso.
 */

/** Lo que sigue vivo con un diálogo abierto. */
const AVISOS = '.hermit-tooltip, .hermit-toast-container'
/** Un menú abierto dentro de un diálogo: Escape es suyo antes que del diálogo. */
const MENU_ABIERTO = '.picker.open, :popover-open'

interface Capa {
  fondo: HTMLElement
  escape(): void
  /** Sus demás teclas mientras es la de arriba, tenga el foco quien lo tenga. */
  tecla?(e: KeyboardEvent): void
}
const pila: Capa[] = []
/** Los avisos con botones que haya en la página (`dejarVivo`). */
const vivos: HTMLElement[] = []
let inertes: HTMLElement[] = []

/** Los últimos que tuvieron el foco: si quien abrió el diálogo era una opción de un menú que ya no está, vuelve al anterior. */
let conFoco: HTMLElement[] = []
if (typeof document !== 'undefined')
  document.addEventListener('focusin', (e) => {
    const el = e.target
    if (el instanceof HTMLElement) conFoco = [...conFoco.filter((x) => x !== el && x.isConnected), el].slice(-6)
  })

/**
 * Deja vivo solo el diálogo de arriba (o todo, si no hay). Se rehace entero: los diálogos pueden cerrarse sin orden. Un
 * aviso vive dentro de la página: de los bloques que lo contienen quedan inertes los demás hijos, no el bloque.
 */
function repartir() {
  for (const el of inertes) el.inert = false
  inertes = []
  const arriba = pila.at(-1)?.fondo
  if (!arriba) return
  const raiz = document.getElementById('root')
  const apagar = (bloque: Element) => {
    for (const el of bloque.children as Iterable<HTMLElement>) {
      if (el === arriba || el.inert || vivos.includes(el) || el.matches(AVISOS)) continue
      if (el === raiz || vivos.some((v) => el.contains(v))) apagar(el)
      else {
        el.inert = true
        inertes.push(el)
      }
    }
  }
  apagar(document.body)
}

const enfocable = (el: HTMLElement) => el.isConnected && !el.matches(':disabled') && !el.closest('[inert]')

/** Por dónde pasa Tab dentro de `el`, en orden. De un grupo de opciones, solo la marcada, como hace el navegador. */
const paradas = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, iframe, [tabindex]')].filter(
    (x) =>
      x.tabIndex >= 0 &&
      enfocable(x) &&
      x.getClientRects().length > 0 &&
      !(x.matches('input[type="radio"]:not(:checked)') && conMarcada(x as HTMLInputElement))
  )
const conMarcada = (r: HTMLInputElement) =>
  [...(r.form ?? document).querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].some(
    (o) => o.name === r.name
  )

/**
 * Del último al primero y al revés, del diálogo a los avisos y de vuelta: sin esto, Tab pasa por la página entera (nada a
 * la vista) antes de dar la vuelta. En medio de cada uno lo mueve el navegador.
 */
function darLaVuelta(e: KeyboardEvent, fondo: HTMLElement) {
  const zonas = [fondo, ...vivos]
  const tramos = zonas.map(paradas)
  const actual = document.activeElement
  const i = zonas.findIndex((z) => z.contains(actual))
  const alBorde = actual === (e.shiftKey ? tramos[i]?.[0] : tramos[i]?.at(-1))
  if (i >= 0 && !alBorde && !(e.shiftKey && actual?.getAttribute('role') === 'dialog')) return
  // Fuera de todos (nadie tiene el foco), se entra por el diálogo; Mayús+Tab, por el final.
  const paso = e.shiftKey ? -1 : 1
  const desde = i >= 0 ? i : e.shiftKey ? 0 : -1
  for (let k = 1; k <= zonas.length; k++) {
    const tramo = tramos[(desde + paso * k + 2 * zonas.length) % zonas.length]
    const a = e.shiftKey ? tramo.at(-1) : tramo[0]
    if (!a) continue
    e.preventDefault()
    return a.focus()
  }
}

/** En `document`, después de lo de dentro del diálogo (que puede quedarse la tecla) y antes de los atajos en `window`. */
function alTeclear(e: KeyboardEvent) {
  const arriba = pila.at(-1)
  if (!arriba || (e.key === 'Escape' && arriba.fondo.querySelector(MENU_ABIERTO))) return
  // Ni una sigue hasta los atajos: Supr en un diálogo del Editor borraría el clip elegido detrás.
  e.stopPropagation()
  if (e.defaultPrevented) return
  if (e.key === 'Tab') return darLaVuelta(e, arriba.fondo)
  if (e.key !== 'Escape') return arriba.tecla?.(e)
  e.preventDefault()
  arriba.escape()
}

/** Pone una capa encima de todo; lo que devuelve la quita. */
export function abrirCapa(capa: Capa): () => void {
  if (!pila.length) document.addEventListener('keydown', alTeclear)
  pila.push(capa)
  repartir()
  return () => {
    pila.splice(pila.indexOf(capa), 1)
    if (!pila.length) document.removeEventListener('keydown', alTeclear)
    repartir()
  }
}

/** Un aviso con botones sigue a mano con un diálogo abierto; lo que devuelve lo olvida. */
export function dejarVivo(aviso: HTMLElement): () => void {
  vivos.push(aviso)
  repartir()
  return () => {
    vivos.splice(vivos.indexOf(aviso), 1)
    repartir()
  }
}

/**
 * Devuelve el foco a quien lo tenía al abrir, cuando React ya quitó lo que se cierra. Si alguien lo tomó mientras
 * tanto, se queda con él; si nadie lo tenía al abrir (`null`), no se inventa.
 */
export function devolverFoco(quien: HTMLElement | null) {
  if (!quien) return
  queueMicrotask(() => {
    if (document.activeElement && document.activeElement !== document.body) return
    const a = enfocable(quien) ? quien : conFoco.filter(enfocable).at(-1)
    a?.focus({ preventScroll: true })
  })
}
