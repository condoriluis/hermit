import { plural } from '../../../../shared/textos/diccionarios.ts'

export const es = {
  // PanelMedios.tsx, ListaMusica.tsx y Musica.tsx
  pesaMucho: (nombre: string) => `«${nombre}» pesa más de 100 MB.`,
  importando: 'Importando…',

  // ListaMusica.tsx
  lista: {
    noSeLeyo: 'No pude leer la biblioteca.',
    buscaAyuda: 'Buscar por nombre, formato o categoría',
    buscarPista: 'Buscar pista',
    buscarUnaPista: 'Buscar una pista',
    limpiar: 'Limpiar la búsqueda',
    cuantas: (visibles: number, total: number) => `${visibles} de ${total}`,
    buscando: 'Buscando la biblioteca…',
    ninguna: (busca: string) => `Ninguna pista coincide con «${busca}».`
  },

  // Musica.tsx (Opciones → Música)
  biblioteca: {
    titulo: 'Biblioteca de música',
    pistas: (n: number) => plural(n, '1 pista', `${n} pistas`),
    añadiendo: 'Añadiendo…',
    añadir: 'Añadir música',
    nota: 'Las pistas de data/musica/, sin copyright: las usa «Pasar a video» y puedes escucharlas aquí. También vale copiar archivos de audio a esa carpeta a mano. La categoría se cambia escribiendo en su etiqueta.',
    añadirPista: 'Añadir una pista de música',
    vacia: 'La biblioteca está vacía: añade tus pistas con «Añadir música» o copiándolas a data/musica/.',
    categoriaDe: (pista: string) => `Categoría de «${pista}»`,
    categoriaAyuda: 'Categoría: escribe una de la lista o una nueva',
    detener: 'Detener — el reproductor de abajo pausa y busca',
    escuchar: (pista: string) => `Escuchar «${pista}»`,
    laPista: 'La pista',
    noSeSubio: 'No pude subir la pista.',
    noSeCambio: 'No pude cambiar la categoría.'
  },

  // MusicaSelector.tsx (el compositor de un video)
  selector: {
    grupo: 'Música',
    sinMusica: 'Sin música',
    automatica: 'Automática',
    automaticaAgente: 'Automática — la elige el agente según el video',
    automaticaSintetizada: 'Automática — sintetizada, libre de derechos',
    nombre: 'Música de fondo',
    ayuda: 'La música que suena debajo de la voz; «Automática» la elige el agente según el tema',
    elegida: (musica: string) => `Música: ${musica}`,
    pararPista: (pista: string) => `Parar ${pista}`,
    oirPista: (pista: string) => `Oír ${pista}`,
    parar: 'Parar',
    oirEntera: (pista: string) => `Oír «${pista}» entera`
  },

  // PanelMedios.tsx
  panel: {
    medios: 'Medios',
    pestañas: 'Pestañas de medios',
    pestaña: {
      proyecto: 'Proyecto',
      imagenes: 'Imágenes',
      musica: 'Música',
      sonidos: 'Sonidos',
      texto: 'Texto',
      transiciones: 'Transiciones',
      efectos: 'Efectos'
    },
    plegar: 'Plegar el panel',
    abrir: 'Abrir el panel',
    plegarMedios: 'Plegar el panel de medios',
    abrirMedios: 'Abrir el panel de medios',
    ancho: 'Ancho del panel',
    anchoAyuda: 'Arrastra para cambiar el ancho',
    // Un elemento: su ayuda, escucharlo y ponerlo en la línea
    audioAyuda: (nombre: string) => `${nombre}\nArrastra a la línea de tiempo o usa + para ponerlo en el cabezal`,
    fuenteAyuda: (nombre: string) => `${nombre}\nArrastra a la pista principal o usa + para ponerlo en el cabezal`,
    imagenAyuda: (nombre: string) =>
      `${nombre}\nArrastra a la pista principal o a la fila Imágenes, o usa los botones para ponerla en el cabezal`,
    parar: (nombre: string) => `Parar «${nombre}»`,
    escuchar: (nombre: string) => `Escuchar «${nombre}»`,
    añadirEste: (nombre: string) => `Añadir «${nombre}» en el cabezal`,
    añadir: 'Añadir en el cabezal',
    ponerEncimaEste: (nombre: string) => `Poner «${nombre}» encima del video`,
    ponerEncima: 'Poner encima del video, en el cabezal',
    // Proyecto
    noSeImporto: (archivo: string) => `No pude importar «${archivo}».`,
    importar: 'Importar',
    importarAyuda: 'Importar videos, fotos o audios de la computadora',
    videosYFotos: 'Videos y fotos',
    leyendo: 'Leyendo el proyecto…',
    audios: 'Audios',
    proyectoVacio:
      'Importa videos y fotos: entran en el cabezal. Los audios quedan aquí; también los hay en Música y Sonidos.',
    // Imágenes
    deEsteVideo: 'De este video',
    quitarEsta: (nombre: string) => `Quitar «${nombre}» de este video`,
    quitarDeEste: 'Quitar de este video',
    quitarDetalle: (nombre: string) =>
      `«${nombre}» deja de salir en este panel. Si está en la línea de tiempo, ahí sigue. La de tu biblioteca de Imágenes no cambia.`,
    misImagenes: 'Mis imágenes',
    importarEncima: 'Importar y poner encima',
    buscarImagen: 'Buscar imagen',
    buscandoImagenes: 'Buscando tus imágenes…',
    sinImagenes: 'Aún no hay imágenes en «Mis imágenes»: las llena la card «Imágenes con IA».',
    ningunaImagen: (busca: string) => `Ninguna imagen coincide con «${busca}».`,
    // Música y sonidos
    musicaVacia: 'La biblioteca está vacía: añade pistas en Opciones → Música.',
    buscarSonido: 'Buscar sonido',
    buscandoSonidos: 'Buscando los sonidos…',
    ningunSonido: (busca: string) => `Ningún sonido coincide con «${busca}».`,
    sinSonidos: 'No hay sonidos.',
    // Texto
    plantillas: { titulo: 'Título', etiqueta: 'Etiqueta', pill: 'Píldora', minimal: 'Mínimo' },
    textoAyuda: (plantilla: string) => `${plantilla}\nArrastra a la fila Texto o usa + para ponerlo en el cabezal`,
    añadirTexto: (plantilla: string) => `Añadir un texto «${plantilla}» en el cabezal`,
    generandoSubtitulos: 'Generando subtítulos…',
    subtitulosAuto: 'Subtítulos automáticos',
    // Transiciones
    transicionAyuda: (transicion: string) =>
      `${transicion}\nArrastra a una unión de la línea, o elígela y aplícala abajo`,
    elegir: (transicion: string) => `Elegir «${transicion}»`,
    ponerEnUnion: (transicion: string) => `Poner «${transicion}» en la unión elegida`,
    ponerEnLaUnion: 'Poner en la unión elegida',
    eligeUnion: 'Elige una unión ⋮ en la línea de tiempo',
    aplicarATodas: (transicion: string) => `Aplicar «${transicion}» a todas las uniones`,
    // Efectos
    ponerEfecto: (efecto: string) => `Poner «${efecto}» en el cabezal`,
    efectoAyuda: (efecto: string) => `${efecto}\nUn clic lo pone en el cabezal, o arrástralo a la línea de tiempo`,
    efectosNota: 'Van encima de todo el cuadro, con sus imágenes, y detrás de los textos.'
  },

  // PortadaClip.tsx: `vertical` es la portada; `horizontal`, la miniatura de YouTube
  clip: {
    vertical: {
      nombre: 'Portada',
      cambiar: 'Portada: cambiarla',
      añadir: 'Añadir portada',
      ayuda: 'La portada: el primer cuadro del video y lo que se ve en el perfil'
    },
    horizontal: {
      nombre: 'Miniatura',
      cambiar: 'Miniatura: cambiarla',
      añadir: 'Añadir miniatura',
      ayuda: 'La miniatura de YouTube: no entra en el video'
    }
  },

  // EditorPortada.tsx
  portada: {
    volvio: 'Volvió la portada de antes',
    quitaste: 'Quitaste la portada nueva',
    noSeDeshizo: 'No pude deshacer el cambio',
    cerrarAviso: 'Cerrar aviso',
    vistaPrevia: 'Vista previa de la portada',
    deDonde: 'De dónde sale',
    actual: 'Actual',
    cuadroDelVideo: 'Cuadro del video',
    abriendo: 'Abriendo el video…',
    zonaSegura: 'Zona segura',
    aplicando: 'Aplicando…',
    aplicar: 'Aplicar',
    dibujando: 'Dibujando la portada',
    dibujandoNota: 'Dibujando la portada con su título: tarda unos segundos.',
    faltaTitulo: 'Escribe el título para aplicarla.',
    importar: 'Importar imagen',
    pedida: 'Pedida al agente',
    pedir: 'Pedir al agente que la rehaga',
    agenteTrabaja: 'El agente está trabajando: cuando termine, puedes pedírsela.',
    rehaciendo: 'El agente la está rehaciendo; aquí la verás al terminar.',
    vertical: {
      nombre: 'Portada',
      cambiada: 'Portada cambiada',
      alt: 'Portada actual',
      falta: 'Este video aún no tiene portada',
      dato: '1080 × 1920. Es el primer cuadro del video y lo que se ve en el perfil.',
      zona: 'Lo que se lee en la cuadrícula del perfil: el título y el protagonista van dentro del recuadro.'
    },
    horizontal: {
      nombre: 'Miniatura de YouTube',
      cambiada: 'Miniatura cambiada',
      alt: 'Miniatura de YouTube actual',
      falta: 'Este video aún no tiene miniatura',
      dato: '1280 × 720. Es la miniatura de YouTube: no entra en el video.',
      zona: 'El título y el protagonista, dentro del recuadro y lejos de la esquina de la duración.'
    },
    // El cuadro y su título
    arrastrar: 'Arrastra para subir o bajar el título',
    cuadroAnterior: 'Cuadro anterior',
    cuadroSiguiente: 'Cuadro siguiente',
    teclas: '← → un cuadro · Shift: un segundo',
    titulo: 'Título',
    tituloEjemplo: 'De 2 a 5 palabras del gancho',
    volverA: (titulo: string) => `Volver a «${titulo}»`,
    sinPropuesta: 'El agente no propuso un título',
    restablecer: 'Restablecer',
    resaltar: 'Resaltar',
    tamaño: 'Tamaño',
    autoAyuda: 'El más grande que cabe',
    auto: 'Auto',
    altura: 'Altura',
    arriba: 'Arriba',
    abajo: 'Abajo',
    alCentro: 'Al centro',
    contorno: 'Contorno',
    sinContorno: 'Sin contorno',
    sombra: 'Sombra',
    sinSombra: 'Sin sombra',
    porciento: (n: number) => `${n} %`
  }
}
