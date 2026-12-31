import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  fueraDePiezas: 'Outside the folders of your finished work',
  piezaNoEsta: 'That item is no longer there.',
  agenteTrabaja: 'An agent is working in its folder. Wait for it to finish.',
  imagenEnUso: 'Couldn’t move it: another program may have it open.',
  enCola: 'It’s in a social media queue: discard it there (✕ on its badge) before deleting it.',
  enUso: 'Your system wouldn’t let it be moved to the trash: another program may have it open.',
  yaEnPapelera: 'It’s already in your system’s trash.',
  imagenNoEsta: 'That image is no longer there.',
  pistaNoEsta: 'That track isn’t there.',
  sinMusica: 'Couldn’t generate the music.',
  duracion: (min, max) => `The length must be between ${min} and ${max} seconds.`,
  movimientoNoExiste: 'That movement doesn’t exist.',
  volumen: 'The volume must be between 0 and 100.',
  noPasoAVideo: (motivo) => `Couldn’t turn the image into a video: ${motivo}`,
  noExiste: 'Not found',
  seEscribe: 'a video in its folder is being rendered, exported, or captioned',
  noSeBorro: 'Not deleted: a video in its folder is being rendered, exported, or captioned. Wait for it to finish.',
  modeloSinNombre: 'Give the model a name.',
  importandoOtro: 'A model is already being imported. Wait for it to finish.',
  modeloRepetido: (id) => `There’s already a model called “${id}” in the library: give this one another name.`,
  modeloPesado: 'The file is larger than 300 MB.',
  noImportado: 'Couldn’t import the model.',
  sinDescripcion: 'Describe the object you want.',
  referenciaNoVale: 'The reference image has to be a PNG, JPG, WebP, or GIF uploaded from Hermit.',
  sinAgente: 'There’s no agent to make it with yet.',
  tituloHilo: (objeto) => `3D model: ${objeto}`,
  importando: 'A 3D model is being imported. Wait for it to finish.'
}
