import type { Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  escenasDistintas: (n) =>
    n.length === 1
      ? `Scene ${n[0]} doesn’t say what its script asks for`
      : `Scenes ${new Intl.ListFormat('en').format(n)} don’t say what their scripts ask for`,
  estilos: {
    nitido: 'Crisp',
    placa: 'Plate',
    susurro: 'Whisper',
    marcador: 'Highlighter',
    halo: 'Halo',
    relieve: 'Raised',
    bloque: 'Block',
    'una-a-una': 'One by one'
  },
  animacionesTexto: {
    fade: 'Fade',
    pop: 'Pop',
    slide: 'Slide up',
    zoom: 'Soft zoom',
    palabras: 'Word by word',
    maquina: 'Typewriter',
    ninguna: 'None'
  },
  curvas: { suave: 'Smooth', lineal: 'Linear', pausada: 'Gradual' },
  filtros: {
    ninguno: 'Natural',
    calido: 'Warm',
    frio: 'Cool',
    vivido: 'Vivid',
    cinematografico: 'Cinematic',
    bn: 'B&W',
    sepia: 'Sepia',
    vigneta: 'Vignette'
  },
  transiciones: {
    corte: 'Cut',
    fade: 'Fade',
    fadeblack: 'Fade to black',
    fadewhite: 'Flash',
    empuje: 'Push',
    zoom: 'Zoom',
    desenfoque: 'Blur',
    giro: 'Spin',
    latigazo: 'Whip',
    dissolve: 'Dissolve',
    slideleft: 'Slide ←',
    slideright: 'Slide →',
    slideup: 'Slide ↑',
    slidedown: 'Slide ↓',
    circleopen: 'Circle open',
    circleclose: 'Circle close',
    pixelize: 'Pixelate',
    radial: 'Radial'
  },
  animacionesClip: {
    acercar: 'Zoom in',
    alejar: 'Zoom out',
    golpe: 'Punch',
    temblor: 'Shake',
    aparecer: 'Fade in',
    desvanecer: 'Fade out'
  },
  lineaVoz: {
    sinVoz: (clip) => `Scene “${clip}” has no generated voice.`,
    sinLinea: (clip, linea, hay) => `“${clip}” has no line ${linea} (it has ${hay}).`,
    vacia: 'The line’s text can’t be empty.',
    sinPersonaje: (quien, hay) => `“${quien}” isn’t in the cast (available: ${hay}).`,
    vozAjena: (voz) => `The voice “${voz}” doesn’t belong to any character in the cast.`
  },
  efectos: { vineta: 'Vignette', cine: 'Cinema bars', estelas: 'Streaks', barrido: 'Light sweep' },
  movimientos: {
    acercarSuave: 'Gentle zoom in',
    alejar: 'Zoom out',
    derecha: 'Pan right',
    izquierda: 'Pan left',
    abajo: 'Pan down',
    diagonal: 'Diagonal',
    respiro: 'Breathe',
    granAcercamiento: 'Big zoom in',
    quieto: 'Still',
    latido: 'Heartbeat'
  },
  subtitulos: {
    resaltada: 'Highlighted word',
    resaltadaDetalle: 'A few large words; the one being spoken is in Hermit’s color',
    clasicos: 'Classic',
    clasicosDetalle: 'One or two white lines, like in a movie',
    mediano: 'Medium',
    chico: 'Small',
    grande: 'Large',
    abajo: 'Bottom',
    centro: 'Middle',
    arriba: 'Top'
  }
}
