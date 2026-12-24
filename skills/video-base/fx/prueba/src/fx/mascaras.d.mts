// Tipos de mascaras.mjs (JS para que también lo importe `scripts/efectos.mjs`, que corre en Node sin TypeScript).

export type TipoEfecto = 'vineta' | 'cine' | 'estelas' | 'barrido'
/** Los ajustes de un efecto; cada uno lleva solo los suyos (`PARAMS_EFECTO`). */
export type ParamsEfecto = { intensidad?: number; respira?: boolean; alto?: number; color?: string }
export type ParamEfecto = { defecto: number | boolean | string; rango?: [number, number] }

export const PARAMS_EFECTO: Record<TipoEfecto, Partial<Record<keyof ParamsEfecto, ParamEfecto>>>
export const LATIDO: { base: number; amplitud: number; periodo: number }
export const ENTRADA_CINE: number
export function valeParam(param: ParamEfecto, valor: unknown): boolean
export function paramsPropios(tipo: TipoEfecto, crudo: unknown): ParamsEfecto
export function paramsDeEfecto(tipo: TipoEfecto, params?: ParamsEfecto): ParamsEfecto
export function colorDeEfecto(tipo: TipoEfecto, params?: ParamsEfecto): string
export function ritmoDeEfecto(tipo: TipoEfecto, params?: ParamsEfecto): { cambia: number; repite: boolean }
/** `entrada` (de `cine`): lo que tardan en entrar las barras, en segundos; sin ella, `ENTRADA_CINE`. */
export function mascaraDeEfecto(
  tipo: TipoEfecto,
  params: (ParamsEfecto & { entrada?: number }) | undefined,
  t: number,
  dur: number,
  ancho: number,
  alto: number,
  destino?: Uint8Array
): Uint8Array
