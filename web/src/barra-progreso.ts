import { clamp } from '../../shared/formato.ts'

/**
 * Pone la barra de progreso del monitor en `segundo` de `total`. Va con `transform` y no con `width`: se escribe en
 * cada cuadro al reproducir, y un ancho nuevo obliga al navegador a recolocar la página cada vez.
 */
export function moverBarra(barra: Pick<HTMLElement, 'style'> | null, segundo: number, total: number) {
  if (barra) barra.style.transform = `scaleX(${total > 0 ? clamp(segundo / total, 0, 1) : 0})`
}
