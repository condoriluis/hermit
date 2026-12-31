import type { Textos } from '../../../shared/textos/diccionarios.ts'
import { en as agentes } from '../agentes/en.ts'
import { decirDentro } from '../dentro.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  faltaArchivo: (etapa, archivo, voz) =>
    `“${etapa}” is missing (${archivo}): add it in its stage${voz ? ' or ask the agent to generate it' : ''}. The agent can’t continue without it.`,
  relevoSigue: 'Hermit opened a new session with a summary of the conversation and is continuing from there.',
  relevoEspera: 'Your next message will open a new session with a summary of the conversation.',
  compactaraLuego: 'The older part of the chat will be summarized when the current work finishes.',
  compactando: (agente) => `${agente} is summarizing the older part of the chat…`,
  sinCompactar: (error) => `Couldn’t summarize the chat: ${decirDentro({ composer: en, agentes }, error)}`,
  fondoSigue: 'The background work finished: Hermit is asking the agent to continue.',
  fondoAcabo: 'The background work finished: nothing else is running in this thread.',
  sinAcabarSigue: (falta) =>
    `The agent ended its turn with the video unfinished (missing: ${falta.join(', ')}): Hermit is asking it to continue.`,
  sinAcabarTope: (falta, veces) =>
    `The video is still unfinished (missing: ${falta.join(', ')}), and Hermit has already asked the agent to continue ${veces} times in a row. Tell it how to proceed.`,
  pausaDisco: (gb) =>
    `Only ${gb} GB free on the disk where your videos are, and one render takes up several: free up space and click “Resume”.`,
  pausaError: (titulo, error) => `“${titulo}”: ${error}`,
  pausaDetenido: (titulo) => `“${titulo}”: it stopped`,
  esperaCompactacion: 'Wait for the chat summary to finish.',
  sinSesion: 'That thread doesn’t exist',
  chatDeImagen: 'This chat belongs to an image: ask for the change from its editor, in Images.',
  historialDeImagen: 'This chat keeps the history of an image.',
  noCompacta: 'This agent can’t summarize the chat on request.',
  otroProveedor: (de, a) =>
    `To switch from ${de} to ${a}, open a new thread. Each provider keeps its own conversation.`,
  sigueTrabajando: 'The agent is still working in this thread. Stop it before deleting the thread.',
  sinCard: 'That card doesn’t exist',
  soloCreador: 'Only Hermit’s creator can use that card.',
  sinLotes: 'That card doesn’t make batches',
  pocosEnlaces: 'A batch needs at least two links',
  noExiste: 'Not found',
  sinNombre: 'Enter a name.',
  yaEliminado: 'This chat was already deleted.',
  noSeBorro: 'Not deleted: a video in its folder is being rendered, exported, or captioned. Wait for it to finish.',
  enCola: 'One of its videos is waiting to be published. Remove it from the queue before deleting its files.',
  quedanArchivos: 'The chat was deleted. Some files were in use: they’ll be deleted automatically once they’re free.',
  imagen: 'Image',
  dictadoApoyo: 'Dictation is for people who support Hermit. Support it in Settings → Support.',
  dictadoEnCurso: 'Another dictation is already in progress.',
  dictadoTiempo: 'The dictation ran out of time.',
  dictadoNoAbre: (status) => `Couldn’t start dictation (${status}).`,
  dictadoSinProcesar: 'Deepgram couldn’t process the dictation.',
  dictadoRaro: 'Deepgram sent a response Hermit couldn’t read.',
  dictadoSinConexion: 'Couldn’t connect to Hermit’s dictation service. Check your internet connection.',
  dictadoLento: 'Your connection is very slow. Try a shorter dictation.',
  dictadoRuta: 'Dictation uses /api/dictado/vivo.'
}
