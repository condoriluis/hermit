import type { Investigacion, PasoYT } from '../../shared/types.ts'

/** Lo que recibe una investigación de quien la lanza: por dónde avisa, dónde guarda y cómo se detiene. */
export interface Ctx {
  paso(tipo: PasoYT['tipo'], texto: string, detalle?: string): void
  avance(hecho: number, total: number, fase: string): void
  guardar(inv: Investigacion): void
  signal: AbortSignal
  llave: string
  /** La carpeta del canal (`trabajo/ideas/<id>`): ahí van las transcripciones, y en uno vertical las portadas. */
  carpeta: string
}
