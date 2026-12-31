import type { Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  titulo: 'Disk space',
  liberando: 'Freeing up…',
  liberar: (cuanto) => `Free up ${cuanto}`,
  carpeta: 'Videos and work folder',
  porDefecto: (ruta) => `Default: ${ruta}`,
  cargandoCarpeta: 'Loading folder…',
  cambiarCarpeta: 'Change folder',
  ejemplo: (ruta) => `E.g. ${ruta} (leave empty for the default folder)`,
  midiendo: 'Measuring what can be deleted…',
  libres: (libre, total, disco) => `${libre} free of ${total}${disco ? ` on ${disco}` : ''}`,
  seLiberaron: (cuanto) => `Freed up ${cuanto}.`,
  nadaTuyo: 'None of this is yours: your finished videos, recordings, and scripts aren’t touched.',
  nadaSobra: 'There’s nothing to clean up.',
  nota: 'Hermit also deletes what’s under “Free up” by itself every 6 hours, when nothing is working. Anything a working thread is using stays until next time.',
  borrando: 'Deleting…'
}
