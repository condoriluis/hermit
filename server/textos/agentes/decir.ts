/**
 * Cómo dicen sus errores y avisos los agentes y sus cuentas, con la `clave` al lado para decirlos en otro idioma. Aparte
 * del diccionario, que también lee la interfaz: `falla` es del servidor.
 */
import type { Dicho } from '../../../shared/errores.ts'
import type { Clave, Datos } from '../../../shared/textos/diccionarios.ts'
import { falla } from '../../http.ts'
import { type Areas, dicho, enIdioma } from '../index.ts'

type Frases = Areas['agentes']['es']
/** Un error como va en `turn_end` o en una cuenta. Sin `clave`, lo dijo el proveedor y se queda como llegó. */
export type Motivo = Dicho & { error: string }

/** Para lanzarlo. Con 500, el estado con que ya salía lo que ninguna ruta atrapa. */
export const fallaAgente = <C extends Clave<Frases>>(clave: C, ...datos: Datos<Frases[C]>) =>
  falla(500, 'agentes', clave, ...datos)

/** `{ error, clave, datos }`, para un `turn_end` o una cuenta. */
export function motivo<C extends Clave<Frases>>(clave: C, ...datos: Datos<Frases[C]>): Motivo {
  const { texto, ...suyo } = dicho('agentes', clave, ...datos)
  return { error: texto, ...suyo }
}

/** Lo que dijo el proveedor, tal como llegó; nada, si no dijo nada. */
export const delProveedor = (texto: string | null | undefined): Motivo | undefined =>
  texto == null ? undefined : { error: texto }

/** `{ text, clave, datos }`, para un evento `info`. */
export function aviso<C extends Clave<Frases>>(clave: C, ...datos: Datos<Frases[C]>): Dicho & { text: string } {
  const { texto, ...suyo } = dicho('agentes', clave, ...datos)
  return { text: texto, ...suyo }
}

/** Uno que se guardó en memoria, en el idioma de ahora. Sin él, `error` sin valor: se reparte igual en una cuenta. */
export const ahora = (m: Motivo | undefined): Dicho & { error?: string } =>
  m ? { ...m, error: enIdioma(m.error, m) } : { error: undefined }
