import type { Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  clip: (nombre) => `the clip “${nombre}”`,
  copia: (fuente) => `${fuente} copy`,
  ordenClips: 'the order of the clips',
  audio: (nombre) => `the audio “${nombre}”`,
  texto: (texto) => `the text “${texto}”`,
  imagen: (nombre) => `the image “${nombre}”`,
  efecto: (nombre) => `the effect “${nombre}”`,
  subtitulo: (texto) => `the caption “${texto}”`,
  vozPersonaje: (personaje) => `the voice of “${personaje}”`,
  lineaVoz: (texto) => `the voice line “${texto}”`,
  estiloSubtitulos: 'the caption style',
  formato: 'the format',
  exportar: 'the export settings',
  pistaVideo: 'the video track',
  pistaAudio: 'the audio track',
  filaAudio: 'an audio track'
}
