/**
 * Lo que se abre encima de la app. Los diálogos (`Dialogo.tsx`) se apilan aquí: mientras hay uno, lo de detrás queda
 * inerte (ni Tab ni el lector de pantalla llegan), Escape es del de arriba y, al cerrarlo, el foco vuelve a quien lo
 * abrió. Los menús, en `menu-flotante.ts`.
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
}
const pila: Capa[] = []
let inertes: HTMLElement[] = []

/** Los últimos que tuvieron el foco: si quien abrió el diálogo era una opción de un menú que ya no está, vuelve al anterior. */
let conFoco: HTMLElement[] = []
if (typeof document !== 'undefined')
  document.addEventListener('focusin', (e) => {
    const el = e.target
    if (el instanceof HTMLElement) conFoco = [...conFoco.filter((x) => x !== el && x.isConnected), el].slice(-6)
  })

/** Deja vivo solo el diálogo de arriba (o todo, si no hay). Se rehace entero: los diálogos pueden cerrarse sin orden. */
function repartir() {
  for (const el of inertes) el.inert = false
  inertes = []
  const arriba = pila.at(-1)?.fondo
  if (!arriba) return
  const raiz = document.getElementById('root')
  for (const el of [...document.body.children, ...(raiz?.children ?? [])] as HTMLElement[]) {
    if (el === raiz || el === arriba || el.inert || el.matches(AVISOS)) continue
    el.inert = true
    inertes.push(el)
  }
}

const enfocable = (el: HTMLElement) => el.isConnected && !el.matches(':disabled') && !el.closest('[inert]')

/** Del último al primero y al revés: sin esto, Tab pasa por la página entera (nada a la vista) antes de dar la vuelta. */
function darLaVuelta(e: KeyboardEvent, fondo: HTMLElement) {
  const todos = [
    ...fondo.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, iframe, [tabindex]')
  ].filter((el) => el.tabIndex >= 0 && enfocable(el) && el.getClientRects().length > 0)
  const [de, a] = e.shiftKey ? [todos[0], todos.at(-1)] : [todos.at(-1), todos[0]]
  const actual = document.activeElement
  const suelto = !fondo.contains(actual) || (e.shiftKey && actual?.getAttribute('role') === 'dialog')
  if (!a || (actual !== de && !suelto)) return
  e.preventDefault()
  a.focus()
}

/** En `document`, después de lo de dentro del diálogo (que puede quedarse la tecla) y antes de los atajos en `window`. */
function alTeclear(e: KeyboardEvent) {
  const arriba = pila.at(-1)
  if (!arriba || (e.key === 'Escape' && arriba.fondo.querySelector(MENU_ABIERTO))) return
  // Ni una sigue hasta los atajos: Supr en un diálogo del Editor borraría el clip elegido detrás.
  e.stopPropagation()
  if (e.defaultPrevented) return
  if (e.key === 'Tab') return darLaVuelta(e, arriba.fondo)
  if (e.key !== 'Escape') return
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
