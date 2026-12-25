import { idioma } from '../../../../shared/idioma.ts'
import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const cifra = (n: number) => n.toLocaleString(idioma())

export const en: Textos<typeof es> = {
  videos: {
    titulo: 'My videos',
    cuenta: (n) =>
      `${cifra(n)} ${plural(n, 'finished video', 'finished videos')} from all your styles, newest to oldest.`,
    buscando: 'Looking for finished videos…',
    forma: 'Video shape',
    formas: {
      todas: 'All',
      todasAyuda: 'All videos',
      vertical: 'Vertical · TikTok, Reels, and Shorts',
      horizontal: 'Horizontal · YouTube and non-vertical videos'
    },
    ritmo: 'Posting pace',
    ritmoAyuda: 'How many videos go out and how often, on TikTok, Instagram, and YouTube',
    eliminarProgramados: (n) => `Delete the ones already scheduled (${cifra(n)})`,
    eliminarAyuda: 'Removes them from your disk, not from social media',
    todos: 'All',
    sinVerticales: 'No vertical videos yet.',
    sinHorizontales: 'No horizontal videos yet.',
    vacio: 'No finished videos yet. Each one shows up here as soon as its style finishes it.',
    eliminarTitulo: (n) => `Delete ${cifra(n)} ${plural(n, 'video', 'videos')} from your disk?`,
    eliminarDelDisco: 'Delete from disk',
    eliminarAviso: (estilo) =>
      `The ${estilo ? `${estilo} videos` : 'videos'} already scheduled or published on all your social media go to the trash. Nothing changes on social media: they still go out on time. The ones that are queued or that failed stay.`,
    quedan: (n, motivo) => `${plural(n, 'One wasn’t deleted', `${cifra(n)} weren’t deleted`)}: ${motivo}.`,
    quedanSinMotivo: 'an agent is working in its folder, or your system wouldn’t let it be moved',
    borrarAyuda: 'Delete this video',
    compartir: 'Share with the community',
    borrarAviso:
      'The video file goes to the trash, where you can recover it. Everything else in its folder stays, and whatever is already scheduled or uploaded to your social media doesn’t change.',
    ver: 'View it',
    vertical: 'Vertical',
    horizontal: 'Horizontal',
    recortar: 'Trim',
    recortarAyuda: 'Remove the noise from each clip and choose transitions, in its thread’s timeline'
  },
  presentaciones: {
    titulo: 'My presentations',
    cuenta: (n) => `${cifra(n)} ${plural(n, 'presentation', 'presentations')}, newest to oldest.`,
    buscando: 'Looking for finished presentations…',
    vacio: 'No presentations yet. Each one shows up here as soon as its skill finishes it.',
    borrarAyuda: 'Delete this presentation',
    borrarAviso:
      'Its whole folder (the script, the images, and the exported files) goes to the trash, where you can recover it.',
    ver: 'View it'
  },
  borrarTitulo: (titulo) => `Delete “${titulo}”?`,
  abrirHilo: 'Open its thread',
  abriendo: 'Opening…',
  sinActualizar: (error) => `Couldn’t refresh; you’re seeing the last list. ${error}`,
  modelos: {
    titulo: '3D models',
    intro:
      'What’s already made for your videos. Before modeling something, the agent looks here; anything new it makes, it saves here.',
    teclas: (ultima) => `On the keyboard, / searches and 1 to ${ultima} choose the type.`,
    teclaBuscar: '/ key',
    buscar: 'Search: box, money, opens…',
    borrarBusqueda: 'Clear search',
    tipos: 'Types',
    todos: 'All',
    tipoAyuda: (para, tecla) => `${para ? `${para} ` : ''}(${tecla} key)`,
    ordenar: 'Sort',
    orden: { tipo: 'By type', recientes: 'Recent', nombre: 'A–Z' },
    cuenta: (n, conTipo, conBusca) =>
      `<b>${cifra(n)} ${plural(n, 'model', 'models')}</b>${conTipo ? ' in <tipo/>' : ''}${conBusca ? ' matching “<busca/>”' : ''}`,
    enter: 'Enter opens the first one',
    vacia: 'The library is empty',
    vaciaTexto: 'Every video that makes a 3D model leaves it here, with its picture and what it’s for.',
    ninguno: (tipo, busca) => `No models${tipo ? ` in ${tipo}` : ''}${busca ? ` matching “${busca}”` : ''}`,
    ningunoTexto: 'The next video that needs it will make it and save it here.',
    verTodos: 'View all',
    sinFoto: 'No picture',
    copiarAyuda: (id) => `Copy its name (“${id}”) to ask the agent for it (C key)`,
    copiado: 'Copied',
    arrastra: 'Drag to see it from every side',
    arrastraYRueda: 'Drag to see it from every side; scroll to zoom in',
    arrastraGirar: 'Drag to rotate it',
    anterior: 'Previous',
    anteriorTecla: 'Previous (←)',
    siguiente: 'Next',
    siguienteTecla: 'Next (→)',
    cerrarTecla: 'Close (Esc)',
    verTipo: (tipo) => `View everything in ${tipo}`,
    puede: 'What it can do',
    seEncuentra: 'Found by',
    buscarEtiqueta: (etiqueta) => `Search for “${etiqueta}”`,
    codigo: 'In the code',
    necesita: 'Needs',
    deLaPlantilla: 'Comes with the video template',
    salio: 'Came from',
    mejorado: 'Improved',
    usar: 'To use it, ask the agent for it by name: <id/>',
    visor: '3D model'
  },
  acciones3d: {
    nuevo: 'New model',
    importarGlb: 'Import .glb',
    respondio: (status) => `Hermit responded with ${status}.`,
    importarTitulo: 'Import a .glb model',
    importarTexto:
      'A model made outside Hermit (Sketchfab, Blender…). It’s saved to the library with its preview; it takes about a minute.',
    archivo: '.glb file',
    pasaDe: (mb) => `It’s larger than ${mb} MB.`,
    nombre: 'Name',
    nombreEjemplo: 'Safe',
    tipo: 'Type',
    licencia: 'License (optional)',
    licenciaEjemplo: 'CC0, CC BY 4.0, my own…',
    importar: 'Import',
    importando: 'Importing…',
    noSubio: 'Couldn’t upload the image.',
    nuevoTitulo: 'New 3D model',
    nuevoTexto:
      'Describe the object. A thread opens where the agent models it, creates its preview, and saves it here.',
    objeto: 'What object',
    objetoEjemplo: 'A steel safe with a combination dial that can be opened',
    referencia: 'Reference image (optional)',
    deMisImagenes: 'From My images',
    abrirHilo: 'Open thread'
  },
  tipos: {
    protagonistas: { nombre: 'Main subjects', para: 'What the video follows from start to finish.' },
    objetos: { nombre: 'Objects', para: 'Things that appear when they’re mentioned.' },
    logos: { nombre: 'Logos and icons', para: 'Who’s who, without writing their name.' },
    medidores: { nombre: 'Gauges', para: 'An amount that goes up and down.' },
    flujos: { nombre: 'Flows', para: 'Something that moves from one place to another.' },
    escenarios: { nombre: 'Settings', para: 'Where the story happens; it stays in the background.' },
    senales: { nombre: 'Markers', para: 'For grouping, marking, or pointing things out.' },
    naturaleza: { nombre: 'Nature', para: 'Living things and nature: plants, animals, the weather.' },
    otros: { nombre: 'Other', para: '' }
  }
}
