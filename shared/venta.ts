import { IDIOMAS, type Idioma } from './idioma.ts'

/**
 * La app que se vende (`npm run compilar`, `scripts/compilar.mjs`) no lleva lo que solo sirve en la computadora del
 * dueño: lo que edita o actualiza la propia app. El compilador cambia `__VENTA__`
 * por `true`; aquí, en el repo, no existe y vale `false`. Ideas sí viaja, pero solo la abre la copia del creador,
 * por su llave de publicar (`server/permisos.ts`).
 */
declare const __VENTA__: boolean | undefined
export const VENTA: boolean = typeof __VENTA__ !== 'undefined' && __VENTA__

/** Si el idioma se elige (Opciones → Idioma). En la que se vende espera a que todo esté en inglés (13.W, #12). */
export const SE_ELIGE = !VENTA

/** Los que se pueden elegir: el español alargado solo sirve para programar, y no sale de aquí. */
export const IDIOMAS_A_ELEGIR: readonly Idioma[] = SE_ELIGE
  ? IDIOMAS.filter((i) => !VENTA || i !== 'es-419-x-largo')
  : []
