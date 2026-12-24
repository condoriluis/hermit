import { VENTA } from '../shared/venta.ts'

/**
 * El motor con que se dibuja un estilo (Spec 18, evaluación). Un estilo que no dice nada sigue en Remotion, y en la app
 * que se vende no hay otro: el segundo solo existe en Hermit dev. El diseño completo está en `LEEME.md`.
 */
export type Motor = 'remotion' | 'hyperframes'

/** Los que se pueden elegir en esta copia. */
export const motores = (): Motor[] => (VENTA ? ['remotion'] : ['remotion', 'hyperframes'])

/** El de un estilo (su campo `motor`): lo que falta, no se conoce o no toca en esta copia, es Remotion. */
export const motorDe = (estilo?: { motor?: unknown }): Motor => motores().find((m) => m === estilo?.motor) ?? 'remotion'
