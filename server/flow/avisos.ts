import { IDIOMA } from '../../shared/idioma.ts'

/** Lo que dicen igual la fila de Google Flow (`index.ts`) y el estudio de Imágenes (`estudio.ts` y sus rutas). */

export const SIN_CUENTA =
  'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz o agregue una en Opciones → Google Flow.'
export const SIN_DERECHOS =
  'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Google Flow. No se generó nada.'
/** Una hora, como la lee la persona: «14:05». */
export const hora = (ms: number) => new Date(ms).toLocaleTimeString(IDIOMA, { hour: '2-digit', minute: '2-digit' })
