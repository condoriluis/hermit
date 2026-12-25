import { idioma } from '../../../../shared/idioma.ts'
import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const cifra = (n: number) => n.toLocaleString(idioma())

export const en: Textos<typeof es> = {
  pesaMucho: (nombre) => `“${nombre}” is larger than 100 MB.`,
  importando: 'Importing…',

  lista: {
    noSeLeyo: 'Couldn’t read the library.',
    buscaAyuda: 'Search by name, format, or category',
    buscarPista: 'Search tracks',
    buscarUnaPista: 'Search for a track',
    limpiar: 'Clear search',
    cuantas: (visibles, total) => `${cifra(visibles)} of ${cifra(total)}`,
    buscando: 'Loading the library…',
    ninguna: (busca) => `No tracks match “${busca}”.`
  },

  biblioteca: {
    titulo: 'Music library',
    pistas: (n) => plural(n, '1 track', `${cifra(n)} tracks`),
    añadiendo: 'Adding…',
    añadir: 'Add music',
    nota: 'The copyright-free tracks in data/musica/: “Turn into video” uses them, and you can listen to them here. You can also copy audio files into that folder yourself. To change a track’s category, type in its label.',
    añadirPista: 'Add a music track',
    vacia: 'The library is empty: add your tracks with “Add music” or by copying them into data/musica/.',
    categoriaDe: (pista) => `Category of “${pista}”`,
    categoriaAyuda: 'Category: type one from the list or a new one',
    detener: 'Stop — use the player below to pause and seek',
    escuchar: (pista) => `Listen to “${pista}”`,
    laPista: 'The track',
    noSeSubio: 'Couldn’t upload the track.',
    noSeCambio: 'Couldn’t change the category.'
  },

  selector: {
    grupo: 'Music',
    sinMusica: 'No music',
    automatica: 'Automatic',
    automaticaAgente: 'Automatic — the agent picks it to suit the video',
    automaticaSintetizada: 'Automatic — synthesized, royalty-free',
    nombre: 'Background music',
    ayuda: 'The music that plays under the voice; with “Automatic”, the agent picks it to suit the topic',
    elegida: (musica) => `Music: ${musica}`,
    pararPista: (pista) => `Stop ${pista}`,
    oirPista: (pista) => `Play ${pista}`,
    parar: 'Stop',
    oirEntera: (pista) => `Play all of “${pista}”`
  },

  panel: {
    medios: 'Media',
    pestañas: 'Media tabs',
    pestaña: {
      proyecto: 'Project',
      imagenes: 'Images',
      musica: 'Music',
      sonidos: 'Sounds',
      texto: 'Text',
      transiciones: 'Transitions',
      efectos: 'Effects'
    },
    plegar: 'Collapse panel',
    abrir: 'Open panel',
    plegarMedios: 'Collapse the media panel',
    abrirMedios: 'Open the media panel',
    ancho: 'Panel width',
    anchoAyuda: 'Drag to change the width',
    audioAyuda: (nombre) => `${nombre}\nDrag it to the timeline or use + to add it at the playhead`,
    fuenteAyuda: (nombre) => `${nombre}\nDrag it to the main track or use + to add it at the playhead`,
    imagenAyuda: (nombre) =>
      `${nombre}\nDrag it to the main track or the Images row, or use the buttons to add it at the playhead`,
    parar: (nombre) => `Stop “${nombre}”`,
    escuchar: (nombre) => `Listen to “${nombre}”`,
    añadirEste: (nombre) => `Add “${nombre}” at the playhead`,
    añadir: 'Add at the playhead',
    ponerEncimaEste: (nombre) => `Place “${nombre}” over the video`,
    ponerEncima: 'Place over the video, at the playhead',
    noSeImporto: (archivo) => `Couldn’t import “${archivo}”.`,
    importar: 'Import',
    importarAyuda: 'Import videos, photos, or audio from your computer',
    videosYFotos: 'Videos and photos',
    leyendo: 'Reading the project…',
    audios: 'Audio',
    proyectoVacio:
      'Import videos and photos: they’re added at the playhead. Audio stays here; there’s more in Music and Sounds.',
    deEsteVideo: 'From this video',
    quitarEsta: (nombre) => `Remove “${nombre}” from this video`,
    quitarDeEste: 'Remove from this video',
    quitarDetalle: (nombre) =>
      `“${nombre}” will no longer appear in this panel. If it’s on the timeline, it stays there. The one in your Images library doesn’t change.`,
    misImagenes: 'My images',
    importarEncima: 'Import and place on top',
    buscarImagen: 'Search images',
    buscandoImagenes: 'Loading your images…',
    sinImagenes: 'There are no images in “My images” yet: the “AI images” card fills it.',
    ningunaImagen: (busca) => `No images match “${busca}”.`,
    musicaVacia: 'The library is empty: add tracks in Settings → Music.',
    buscarSonido: 'Search sounds',
    buscandoSonidos: 'Loading sounds…',
    ningunSonido: (busca) => `No sounds match “${busca}”.`,
    sinSonidos: 'There are no sounds.',
    plantillas: { titulo: 'Title', etiqueta: 'Label', pill: 'Pill', minimal: 'Minimal' },
    textoAyuda: (plantilla) => `${plantilla}\nDrag it to the Text row or use + to add it at the playhead`,
    añadirTexto: (plantilla) => `Add a “${plantilla}” text at the playhead`,
    generandoSubtitulos: 'Generating captions…',
    subtitulosAuto: 'Automatic captions',
    transicionAyuda: (transicion) =>
      `${transicion}\nDrag it to a join on the timeline, or choose it and apply it below`,
    elegir: (transicion) => `Choose “${transicion}”`,
    ponerEnUnion: (transicion) => `Add “${transicion}” to the selected join`,
    ponerEnLaUnion: 'Add to the selected join',
    eligeUnion: 'Select a join ⋮ on the timeline',
    aplicarATodas: (transicion) => `Apply “${transicion}” to all joins`,
    ponerEfecto: (efecto) => `Add “${efecto}” at the playhead`,
    efectoAyuda: (efecto) => `${efecto}\nClick to add it at the playhead, or drag it to the timeline`,
    efectosNota: 'They go over the whole frame, including its images, and behind the text.'
  },

  clip: {
    vertical: {
      nombre: 'Cover',
      cambiar: 'Cover: change it',
      añadir: 'Add cover',
      ayuda: 'The cover: the first frame of the video and what people see on your profile'
    },
    horizontal: {
      nombre: 'Thumbnail',
      cambiar: 'Thumbnail: change it',
      añadir: 'Add thumbnail',
      ayuda: 'The YouTube thumbnail: it isn’t part of the video'
    }
  },

  portada: {
    volvio: 'The previous cover is back',
    quitaste: 'You removed the new cover',
    noSeDeshizo: 'Couldn’t undo the change',
    cerrarAviso: 'Close notification',
    vistaPrevia: 'Cover preview',
    deDonde: 'Where it comes from',
    actual: 'Current',
    cuadroDelVideo: 'Video frame',
    abriendo: 'Opening the video…',
    zonaSegura: 'Safe area',
    aplicando: 'Applying…',
    aplicar: 'Apply',
    dibujando: 'Drawing the cover',
    dibujandoNota: 'Drawing the cover with its title: this takes a few seconds.',
    faltaTitulo: 'Type a title to apply it.',
    importar: 'Import image',
    pedida: 'Asked the agent',
    pedir: 'Ask the agent to redo it',
    agenteTrabaja: 'The agent is working: you can ask when it’s done.',
    rehaciendo: 'The agent is redoing it; you’ll see it here when it’s done.',
    vertical: {
      nombre: 'Cover',
      cambiada: 'Cover changed',
      alt: 'Current cover',
      falta: 'This video doesn’t have a cover yet',
      dato: '1080 × 1920. It’s the first frame of the video and what people see on your profile.',
      zona: 'What shows in the profile grid: keep the title and the main subject inside the box.'
    },
    horizontal: {
      nombre: 'YouTube thumbnail',
      cambiada: 'Thumbnail changed',
      alt: 'Current YouTube thumbnail',
      falta: 'This video doesn’t have a thumbnail yet',
      dato: '1280 × 720. It’s the YouTube thumbnail: it isn’t part of the video.',
      zona: 'Keep the title and the main subject inside the box and away from the corner with the duration.'
    },
    arrastrar: 'Drag to move the title up or down',
    cuadroAnterior: 'Previous frame',
    cuadroSiguiente: 'Next frame',
    teclas: '← → one frame · Shift: one second',
    titulo: 'Title',
    tituloEjemplo: '2 to 5 words from the hook',
    volverA: (titulo) => `Go back to “${titulo}”`,
    sinPropuesta: 'The agent didn’t suggest a title',
    restablecer: 'Reset',
    resaltar: 'Highlight',
    tamaño: 'Size',
    autoAyuda: 'The largest that fits',
    auto: 'Auto',
    altura: 'Height',
    arriba: 'Top',
    abajo: 'Bottom',
    alCentro: 'Middle',
    contorno: 'Outline',
    sinContorno: 'No outline',
    sombra: 'Shadow',
    sinSombra: 'No shadow',
    porciento: (n) => `${n}%`
  }
}
