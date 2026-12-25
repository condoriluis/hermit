import type { Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  editarImagen: 'Edit image',
  volver: 'Back',
  volverEsc: 'Back (Esc)',
  descargar: 'Download',
  masAcciones: 'More actions',
  vistaPrevia: 'Preview',
  herramientasDeEdicion: 'Editing tools',
  herramientaActiva: (nombre) => `Active tool: ${nombre}`,
  seleccionDeZonas: 'Area selection',
  marcas: 'Marks',
  limpiarMarcas: 'Clear all marks',
  deshacerMarca: 'Undo last mark',
  retocarConIA: 'Retouch with AI',
  retocar: 'Retouch',
  composicionConIA: 'Composition with AI',
  composicion: 'Composition',
  aplicarAjuste: 'Apply adjustment to edit',
  exportarTransparente: 'Export with transparency',
  quitarFondoPng: 'Remove background · PNG',
  vista: 'View',
  vistaAjustada: 'View: fit to canvas',
  vistaAmpliada: (cuanto) => `View: ${cuanto}% of fit`,
  zoom: 'Zoom relative to fit',
  ajustarAlLienzo: 'Fit to canvas',
  navegacion: 'Navigation',
  desplazar: 'Drag to pan',
  dejarDeDesplazar: 'Stop panning',
  compararOriginal: 'Compare with the original',
  imagenOriginal: 'Original image',
  dibujaZona: 'Draw freehand to circle an area',
  original: 'Original',
  edicion: 'Edit',
  division: 'Split between original and edit',
  divisionValor: (cuanto) => `${cuanto}% original image`,
  arrastraLienzo: 'Drag the image to move around the canvas.',
  ayudas: {
    editar: 'Draw around the area you want to change.',
    quitar: 'Draw around the object you want to remove.',
    conservar: 'Draw around what you want to keep.'
  },
  zonasMarcadas: (cuantas, tope) => `${cuantas} of ${tope} areas marked`,
  eliminarMarca: (numero, nombre) => `Delete mark ${numero} · ${nombre}`,
  chatDeEdicion: 'Editing chat',
  imagenDePartida: 'Starting image',
  abrirOriginal: 'Open original',
  verPrompt: 'See the improved prompt',
  interrumpida: 'The edit was interrupted',
  enCola: 'In line',
  preparando: 'Preparing the edit…',
  fondoEliminado: 'Background removed',
  editadaCon: (modelo) => `Image edited with ${modelo}`,
  recorteLocal: 'Local cutout',
  verDetalles: 'See details',
  enElLienzo: 'On the canvas',
  abrirVersion: 'Open version',
  terminada: 'Edit finished',
  enviando: 'Sending the edit…',
  ajustesDeEdicion: 'Edit adjustments',
  quitarAjuste: (nombre) => `Remove adjustment: ${nombre}`,
  describeElCambio: 'Describe the change',
  pideUnCambio: 'Ask for a change to the image…',
  directo: 'Direct',
  miDescripcion: 'My description',
  promptCon: (modelo) => `Prompt: ${modelo}`,
  enviarEdicion: 'Send edit',
  activaReferencias: 'Turn on reference images in Settings',
  creada: 'Created <fecha/>',
  editada: 'Edited <fecha/>',
  creadaEl: (fecha) => `Created on ${fecha}`,
  editadaEl: (fecha) => `Edited on ${fecha}`,
  ilustracion: 'Before and after illustration',
  antes: 'Before',
  despues: 'After',
  ejemploDeUso: 'Example',
  ejemplos: {
    ajustar: {
      descripcion: 'Fits the whole image inside the visible area.',
      ejemplo: 'Go back to the full view after checking a detail.'
    },
    ampliar: {
      descripcion: 'Zooms in without changing the file or moving the marks.',
      ejemplo: 'Zoom in to check the outline of the house.'
    },
    editar: {
      descripcion: 'Circle the part you want to edit and describe only the change.',
      ejemplo: 'Turn the marked house blue.'
    },
    quitar: {
      descripcion: 'Circle the object so the AI removes it and rebuilds the background.',
      ejemplo: 'Remove the house from the landscape.'
    },
    conservar: {
      descripcion: 'Mark what should stay the same while you edit the rest of the image.',
      ejemplo: 'Change the landscape to a sunset and keep the house.'
    },
    limpiar: {
      descripcion: 'Clears the selections on the canvas. The image and your description stay.',
      ejemplo: 'Clear the marks before selecting another area.'
    },
    luz: {
      descripcion: 'Recovers detail in the shadows and balances the exposure.',
      ejemplo: 'Brighten a landscape that came out too dark.'
    },
    color: {
      descripcion: 'Adjusts the white balance to bring back natural colors.',
      ejemplo: 'Fix a landscape with a yellow cast.'
    },
    detalle: {
      descripcion: 'Sharpens edges and textures.',
      ejemplo: 'Make the outlines of the mountains sharper.'
    },
    restaurar: {
      descripcion: 'Reduces stains and scratches in a damaged photo.',
      ejemplo: 'Clean up an old photo of the countryside.'
    },
    colorizar: {
      descripcion: 'Adds color to a black-and-white image.',
      ejemplo: 'Bring color back to the sky and the mountains.'
    },
    retrato: {
      descripcion: 'Softens shine and temporary blemishes while keeping the features.',
      ejemplo: 'Reduce the shine on the forehead without changing the expression.'
    },
    reflejos: {
      descripcion: 'Reduces the glare on top to recover what is behind it.',
      ejemplo: 'Reduce the reflection of a window in the landscape.'
    },
    perspectiva: {
      descripcion: 'Straightens tilted lines and fixes leaning verticals.',
      ejemplo: 'Straighten a photo taken with a tilted camera.'
    },
    fondo: {
      descripcion: 'Changes the surroundings and keeps the main subject or element.',
      ejemplo: 'Replace the mountains with a sunset sky.'
    },
    estilo: {
      descripcion: 'Gives the scene a different look while keeping its composition.',
      ejemplo: 'Turn the landscape into an illustration in pastel tones.'
    },
    objeto: {
      descripcion: 'Adds an element in the marked area or wherever you say.',
      ejemplo: 'Add thunder and lightning to the sky.'
    },
    reemplazar: {
      descripcion: 'Swaps one object for another while respecting the surroundings.',
      ejemplo: 'Replace the house with a tree.'
    },
    profundidad: {
      descripcion: 'Softens the background and keeps the main subject sharp.',
      ejemplo: 'Blur the mountains and keep the house in focus.'
    },
    reencuadre: {
      descripcion: 'Moves the subject closer or shifts it within the current aspect ratio.',
      ejemplo: 'Make the house stand out more.'
    },
    producto: {
      descripcion: 'Shows a product with soft light, a clean background, and a contact shadow.',
      ejemplo: 'Turn the photo of a bottle into a catalog image.'
    },
    recorte: {
      descripcion: 'Separates the subject from the background and creates a transparent image.',
      ejemplo: 'Cut out a bottle to use it in another composition.'
    },
    mover: {
      descripcion: 'Moves the zoomed view by dragging the canvas. The pixels stay intact.',
      ejemplo: 'Move to the right to check an edge.'
    }
  }
}
