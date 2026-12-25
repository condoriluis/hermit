import type { Textos } from '../diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  estilos: {
    libre: 'Freeform',
    realista: 'Realistic',
    anime: 'Anime',
    futurista: 'Futuristic',
    editorial: 'Editorial',
    acuarela: 'Watercolor'
  },
  herramientas: {
    editar: 'Change area',
    quitar: 'Remove object',
    conservar: 'Keep area'
  },
  ajustes: {
    luz: 'Improve lighting',
    color: 'Correct color',
    detalle: 'Recover detail',
    restaurar: 'Restore photo',
    colorizar: 'Colorize old photo',
    retrato: 'Retouch portrait',
    reflejos: 'Reduce reflections',
    perspectiva: 'Fix perspective',
    fondo: 'Replace background',
    estilo: 'Change visual style',
    objeto: 'Add an element',
    reemplazar: 'Replace an element',
    profundidad: 'Blur background',
    reencuadre: 'Reframe image',
    producto: 'Product photo'
  },
  pasos: {
    referencia: 'Loading the reference image…',
    prompt: 'Preparing the prompt…',
    turno: 'Waiting for its turn in Google Flow…',
    configurar: 'Setting up the model and format…',
    generar: 'Generating the image…',
    recortar: 'Removing the background on your computer…',
    descargar: 'Downloading the result…',
    guardar: 'Saving to the gallery…'
  },
  quitarMarcados: 'Remove the marked objects',
  quitarElFondo: 'Remove the background',
  imagenSubida: 'Uploaded image'
}
