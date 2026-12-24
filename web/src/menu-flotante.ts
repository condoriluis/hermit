import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * Un menú de Hermit: en la capa superior, donde nada lo recorta, y siempre dentro de la ventana. `useMenuFlotante` lo
 * muestra, le busca sitio, lo sigue si algo se mueve y lo cierra con Escape o un clic fuera. Lo usan los desplegables
 * (`Picker`) y «Uso» (`Composer.tsx`).
 *
 * El elemento del menú lleva `popover="manual"`, las clases `picker-menu picker-flotante` y el `estilo` que devuelve, y
 * solo existe mientras está abierto: por esa clase el navegador de Hermit sabe que un menú lo tapa.
 */

/** Lo que queda libre entre un menú y la ventana, a los lados y arriba o abajo; y entre el menú y lo que lo abre. */
const LADO = 12
const BORDE = 8
const SEPARA = 8
/** Con `abajo`, desde qué alto vale la pena abrirlo hacia abajo aunque arriba haya más sitio. */
const BASTA = 220

type Caja = { left: number; top: number; right: number; bottom: number }
export type OpcionesMenu = {
  /** El alto que tendría con sitio de sobra. */
  alto?: number
  /** Se prefiere hacia abajo (en una página); si no, hacia arriba (el compositor vive abajo). */
  abajo?: boolean
  /** Alineado con la derecha de `ancla`, sin pasar de su izquierda. */
  derecha?: boolean
}

/** Dónde va un menú de `ancho` px junto a `ancla`. `max` es el alto que le queda: lo que no quepa, se desplaza dentro. */
export function lugarDeMenu(
  ancla: Caja,
  ancho: number,
  { alto = 360, abajo = false, derecha = false }: OpcionesMenu,
  ventana: { ancho: number; alto: number }
): { abajo: boolean; izquierda: number; ancho: number; max: number; borde: number } {
  const encima = ancla.top - SEPARA - BORDE
  const debajo = ventana.alto - ancla.bottom - SEPARA - BORDE
  const baja = abajo ? debajo >= BASTA || debajo > encima : encima < alto && debajo > encima
  const cabe = Math.min(ancho, ventana.ancho - 2 * LADO)
  const desde = derecha ? Math.max(ancla.left, ancla.right - cabe) : ancla.left
  return {
    abajo: baja,
    izquierda: Math.max(LADO, Math.min(desde, ventana.ancho - cabe - LADO)),
    ancho: cabe,
    max: Math.max(0, Math.min(alto, baja ? debajo : encima)),
    borde: baja ? ancla.bottom + SEPARA : ventana.alto - ancla.top + SEPARA
  }
}

export interface MenuAbierto {
  ancla(): HTMLElement | null
  menu(): HTMLElement | null
  cerrar(): void
}
const abiertos: MenuAbierto[] = []

/** Si `nodo` está en el menú, en lo que lo abre o en un menú abierto desde dentro de él. */
function dentro(m: MenuAbierto, nodo: Node): boolean {
  if (m.menu()?.contains(nodo) || m.ancla()?.contains(nodo)) return true
  return abiertos.some((o) => o !== m && !!o.ancla() && !!m.menu()?.contains(o.ancla()) && dentro(o, nodo))
}

function alApretar(e: PointerEvent) {
  for (const m of [...abiertos]) if (!dentro(m, e.target as Node)) m.cerrar()
}

/** En `document`, antes que los atajos en `window`: Escape cierra solo el último menú y no llega más lejos. */
function alTeclear(e: KeyboardEvent) {
  const m = abiertos.at(-1)
  if (e.key !== 'Escape' || e.defaultPrevented || !m) return
  e.preventDefault()
  e.stopPropagation()
  const ancla = m.ancla()
  m.cerrar()
  ;(ancla?.matches('button') ? ancla : ancla?.querySelector<HTMLElement>('button'))?.focus()
}

/** Anota un menú abierto; lo que devuelve lo quita. */
export function anotarMenu(m: MenuAbierto): () => void {
  if (!abiertos.length) {
    document.addEventListener('pointerdown', alApretar, true)
    document.addEventListener('keydown', alTeclear)
  }
  abiertos.push(m)
  return () => {
    abiertos.splice(abiertos.indexOf(m), 1)
    if (abiertos.length) return
    document.removeEventListener('pointerdown', alApretar, true)
    document.removeEventListener('keydown', alTeclear)
  }
}

export function useMenuFlotante({
  abierto,
  ancla,
  menu,
  cerrar,
  ancho,
  junto,
  enCapa = true,
  ...opciones
}: OpcionesMenu & {
  abierto: boolean
  /** Lo que lo abre: un clic ahí no es fuera, y Escape le devuelve el foco (a él o a su primer botón). */
  ancla: RefObject<HTMLElement | null>
  menu: RefObject<HTMLElement | null>
  cerrar(): void
  /** Sin él, lo que mida su contenido. */
  ancho?: number
  /** Junto a qué va, si no es a `ancla` («Uso»: encima de todo el compositor). */
  junto?(): Caja | undefined
  /** `false`: se queda en su sitio de la página (`Picker` sin `flotante`), y solo se le da hacia dónde y cuánto alto. */
  enCapa?: boolean
}): { estilo: CSSProperties; abajo: boolean } {
  const [lugar, setLugar] = useState<ReturnType<typeof lugarDeMenu>>()

  const colocar = () => {
    const caja = junto?.() ?? ancla.current?.getBoundingClientRect()
    if (!caja || !menu.current) return
    const l = lugarDeMenu(caja, ancho ?? menu.current.offsetWidth, opciones, { ancho: innerWidth, alto: innerHeight })
    setLugar((a) => (a && (Object.keys(l) as (keyof typeof l)[]).every((k) => a[k] === l[k]) ? a : l))
  }
  // Lo de este render, para lo que se queda escuchando mientras está abierto.
  const ultimo = useRef({ colocar, cerrar })
  useLayoutEffect(() => {
    ultimo.current = { colocar, cerrar }
  })

  useLayoutEffect(() => {
    if (!abierto) return
    if (enCapa && !menu.current?.matches(':popover-open')) menu.current?.showPopover()
    ultimo.current.colocar()
  }, [abierto, enCapa, menu])

  useEffect(() => {
    if (!abierto) return
    const quitar = anotarMenu({
      ancla: () => ancla.current,
      menu: () => menu.current,
      cerrar: () => ultimo.current.cerrar()
    })
    const mover = () => ultimo.current.colocar()
    const alDesplazar = (e: Event) => {
      const [zona, a] = [e.target, ancla.current?.getBoundingClientRect()]
      if (!enCapa || !a || !(zona instanceof Node) || menu.current?.contains(zona) || !zona.contains(ancla.current))
        return
      // Lo que lo abre se fue de la vista con la página: el menú se quedaría suelto.
      const v = zona instanceof Element ? zona.getBoundingClientRect() : { top: 0, bottom: innerHeight }
      if (a.bottom <= v.top || a.top >= v.bottom) return ultimo.current.cerrar()
      mover()
    }
    addEventListener('resize', mover)
    addEventListener('scroll', alDesplazar, true)
    return () => {
      quitar()
      removeEventListener('resize', mover)
      removeEventListener('scroll', alDesplazar, true)
    }
  }, [abierto, enCapa, ancla, menu])

  const abajo = lugar?.abajo ?? !!opciones.abajo
  if (!lugar) return { estilo: {}, abajo }
  if (!enCapa) return { estilo: { maxHeight: lugar.max }, abajo }
  return {
    abajo,
    estilo: {
      left: lugar.izquierda,
      right: 'auto',
      top: abajo ? lugar.borde : 'auto',
      bottom: abajo ? 'auto' : lugar.borde,
      width: ancho === undefined ? undefined : lugar.ancho,
      maxWidth: `calc(100vw - ${2 * LADO}px)`,
      maxHeight: lugar.max
    }
  }
}
