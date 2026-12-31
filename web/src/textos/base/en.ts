import type { Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  borrar: 'Delete',
  cancelar: 'Cancel',
  cargando: 'Loading…',
  cerrar: 'Close',
  copiar: 'Copy',
  deshacer: 'Undo',
  eliminar: 'Delete',
  guardando: 'Saving…',
  guardar: 'Save',
  quitar: 'Remove',
  reintentar: 'Retry',
  sinHermit: 'Couldn’t reach Hermit: it may be restarting. Try again in a few seconds.',
  rutaDesconocida: 'The server doesn’t know this feature yet: click “Restart backend”.',
  respondio: (status) => `The server responded with ${status}`,
  idioma: 'Language',
  idiomaDeHermit: 'Hermit’s language',
  idiomaAyuda: 'Used for menus, notifications, and errors. Your videos and threads don’t change.',
  alargado: 'Lengthened Spanish (test)'
}
