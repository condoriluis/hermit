import { plural, type Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  caida: 'the server closed in the middle of the turn.',
  turnoOtros: 'This turn changed more than the video edit, and that can’t be undone.',
  turnoPersona: 'You also saved changes of your own during this turn, and undoing it would lose them.',
  turnoCompartida: 'Another thread worked in this folder during the turn, and undoing it would lose that work.',
  turnoHermit: 'A video in this folder was being rendered, exported, or captioned during the turn.',
  turnoFondo: 'The agent left something running in the background that may have kept changing the video.',
  turnoSinCopia: 'Couldn’t read how the video edit was in this turn.',
  turnoNada: 'The video edit stayed as it was: there’s nothing to undo.',
  turnoTrabajando: 'The agent is working. Wait for it to finish.',
  turnoMirando: 'Hermit is still checking what changed in this turn. Try again in a moment.',
  turnoEnFondo: 'The agent is still working in the background. Wait for it to finish.',
  turnoOtroHilo: 'Another thread is working in this folder. Wait for it to finish.',
  turnoEscribiendo: 'A video in this folder is being rendered, exported, or captioned. Wait for it to finish.',
  turnoNoUltimo: 'Only the last turn can be undone.',
  turnoOlvidado: 'Hermit restarted after this turn and no longer has how the video was before.',
  turnoCarpeta: 'This thread now works in another folder.',
  turnoDeshecho: 'This turn is already undone.',
  turnoSinDeshacer: 'This turn isn’t undone.',
  turnoCambio: 'The video edit changed afterward, and continuing would lose those changes.',
  turnoSinLeer: 'Couldn’t read the video edit, and nothing was touched.',
  turnoAMedias: (rutas, error) =>
    `Couldn’t write the video edit, and ${rutas.join(' and ')} ${plural(rutas.length, 'was', 'were')} left half done: ${error}`,
  turnoSinEscribir: (error) => `Couldn’t write the video edit, and it stayed as it was: ${error}`,
  turnoSobra: (carpeta) => `What was left over couldn’t be moved to the trash: it’s still in ${carpeta}.`,
  turnoSinApuntar: (error) => `The change is done, but it couldn’t be added to the video’s history: ${error}`
}
