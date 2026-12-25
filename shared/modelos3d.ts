import { textos } from './textos/index.ts'
import type { Card } from './types.ts'

/**
 * Los hilos de «Nuevo modelo» (en «Modelos 3D»): una card que no sale en el inicio, como las de Ideas. Cada hilo trabaja
 * en su propia carpeta (`server/modelos3d-acciones.ts`), así que no lleva `cwd`.
 */
export const MODELO3D_CARD: Card = {
  id: 'modelo-3d',
  get title() {
    return textos('galerias').modelo3d
  },
  get description() {
    return textos('galerias').modelo3dDescripcion
  },
  skill: 'modelos-3d',
  icon: 'cubo',
  cwd: ''
}
