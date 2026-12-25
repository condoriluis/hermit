import { type RefObject, useEffect } from 'react'

/**
 * Mientras se desplaza una rejilla, y hasta 200 ms después, lleva la clase `desplazando`, que le quita el ratón a lo de
 * dentro (`.desplazando > *` en Nuevo.css): lo que pasa bajo el cursor no se levanta ni arranca su video, que era casi
 * todo el trabajo de cada cuadro del scroll. `ref` es solo la rejilla, no una caja que también tenga botones: callarían
 * con ella. Se mira en cada scroll: puede llegar después de montar, quitarse y volver a ponerse. Va directo a la clase,
 * sin estado: cambiarla no redibuja nada.
 */
export function useDesplazando(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let marcada: HTMLElement | null = null
    let t = 0
    const marcar = (el: HTMLElement | null) => {
      if (el === marcada) return
      marcada?.classList.remove('desplazando')
      el?.classList.add('desplazando')
      marcada = el
    }
    const alDesplazar = () => {
      marcar(ref.current)
      clearTimeout(t)
      t = window.setTimeout(() => marcar(null), 200)
    }
    // El scroll no burbujea pero sí baja en captura: así vale tanto si scrollea la propia rejilla
    // como un ancestro (el estante de Nuevo chat scrollea la página, no cada grupo).
    addEventListener('scroll', alDesplazar, { capture: true, passive: true })
    return () => {
      removeEventListener('scroll', alDesplazar, { capture: true })
      clearTimeout(t)
    }
  }, [ref])
}
