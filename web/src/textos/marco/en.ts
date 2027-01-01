import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  // Actualizar.tsx
  actualizar: {
    listaAlAcabar: 'Ready: installs when work finishes',
    lista: 'Ready',
    ponerAhora: 'Install now',
    ponerVersion: (version) => `Install Hermit ${version} now`,
    poniendo: 'Installing the new version…',
    sinInternet: (version) => `Offline: Hermit ${version} will keep downloading once you’re back online`,
    bajando: (version, cuanto) => `Downloading Hermit ${version}… ${cuanto}%`,
    aHermit: (version) => `Update to Hermit ${version}`,
    nuevaVersion: (version) => `New version · ${version}`,
    preguntaHermit: (version) => `Update to Hermit ${version}?`,
    descargar: 'Download',
    actualizar: 'Update',
    aMano:
      'It downloads in your browser. Close Hermit and drag the new one to Applications, over this one: your videos and threads stay.',
    comoVa:
      'Only what changed since your version is downloaded, and you can keep working. Then Hermit closes and reopens, already updated. Your videos and threads stay.',
    espera: 'Nothing gets interrupted. Before closing, Hermit waits for this to finish:',
    unAgente: (nombre) => `Update ${nombre}`,
    losAgentes: 'Update the agents',
    preguntaUnAgente: (nombre) => `Update ${nombre}?`,
    preguntaLosAgentes: 'Update the agents?',
    agente: (nombre, de, a, pesa) => `${nombre} (${de} → ${a}, about ${pesa})`,
    seBajan: (cuales) =>
      `This downloads the new version of ${cuales.length > 2 ? `${cuales.slice(0, -1).join(', ')}, and ${cuales.at(-1)}` : cuales.join(' and ')}, with the new models. You can keep working: open chats stay on the old version, and new ones use the new version.`,
    fallo: (error) => `The last attempt failed: ${error}`
  },

  // App.tsx, y los nombres de cada sección de la barra lateral
  sinEstado: (error) => `Couldn’t read Hermit’s state: ${error}`,
  nuevoChat: 'New chat',
  crear: 'Create',
  secciones: {
    ideas: 'Ideas',
    clips: 'Clips',
    videos: 'My videos',
    imagenes: 'Images',
    articulos: 'My articles',
    presentaciones: 'My presentations',
    publicaciones: 'My posts',
    modelos3d: '3D models'
  },
  hilos: (n) => `${n} ${plural(n, 'thread', 'threads')}`,
  ningunHilo: (busca) => `No threads match “${busca}”.`,
  proyectos: 'Projects',
  archivados: 'Archived',
  archivadosAyuda:
    'Threads without a studio that you’ve already seen finish successfully are archived automatically after 12 hours. Right-click one to unarchive it.',
  naceEnProyecto: (nombre) => `This chat will be created in the project “${nombre}”.`,
  sinProyecto: 'Put it in the list by date instead',

  // AppBarra.tsx: las filas de la barra lateral, su menú y la selección
  enPausa: 'Paused',
  enEspera: 'Waiting',
  trabajando: 'Working',
  segundoPlano: (tareas) => `In the background: ${tareas}`,
  sinAbrir: 'Finished its turn; you haven’t opened it yet',
  opcionesHilo: 'Thread options',
  opcionesDe: (hilo) => `Options for “${hilo}”`,
  menu: {
    copiarReferencia: 'Copy reference',
    copiarAyuda: 'To give it to another thread as context',
    renombrar: 'Rename',
    renombrarAyuda: 'You can also double-click the thread',
    otroProyecto: 'Move to another project',
    unProyecto: 'Move to a project',
    proyectoAyuda: 'Puts it in a folder in the sidebar',
    seleccionar: 'Select',
    seleccionarAyuda: 'To archive or delete several at once (Ctrl+click also works)',
    archivar: 'Archive',
    desarchivar: 'Unarchive',
    ocupado: 'The agent is still working in this thread'
  },
  seleccion: {
    cuenta: 'Click to select · Shift+click for a range',
    copiado: 'Copied',
    copiarReferencias: 'Copy references',
    copiarAyuda: 'To give them to another thread as context',
    aProyecto: 'To a project',
    proyectoAyuda: 'Puts them in a folder in the sidebar',
    dejar: 'Stop selecting (Esc)'
  },
  lote: {
    nombre: (videos, card) => `Batch of ${videos}${card ? ` · ${card}` : ''}`,
    ayuda: (nombre, listos, trabajan, esperan) =>
      `${nombre}: ${listos} finished or waiting for your reply · ${trabajan} working · ${esperan} waiting to start`,
    seguir: 'Resume'
  },

  // AppBase.tsx y AppNuevo.tsx: los formatos, por lo que se guarda (`valor`)
  formatos: {
    vertical: { nombre: 'Vertical', detalle: '9:16 · TikTok, Shorts' },
    horizontal: { nombre: 'Horizontal', detalle: '16:9 · YouTube' },
    cuadrado: { nombre: 'Square', detalle: '1:1' },
    '9:16': { nombre: 'Vertical', detalle: '9:16 · TikTok, Shorts' },
    '16:9': { nombre: 'Horizontal', detalle: '16:9 · YouTube' },
    '1:1': { nombre: 'Square', detalle: '1:1 · feed, posts' },
    '4:3': { nombre: '4:3', detalle: '4:3 · classic photo' },
    '3:4': { nombre: '3:4', detalle: '3:4 · portrait' }
  },
  sinGuardar: 'What you’re typing in this thread isn’t being saved',
  sinGuardarAyuda: 'There’s no space left to save it. Send it or copy it before closing Hermit.',
  hoy: 'Today',
  ayer: 'Yesterday',
  estaSemana: 'This week',
  antes: 'Earlier',

  // AppBorradores.tsx
  borradores: 'Drafts',
  borrador: 'Draft',
  borradorDe: (titulo) => `Draft: ${titulo}`,
  borrarBorrador: 'Delete the draft',
  imagen: 'Image',

  // AppEstante.tsx
  estante: {
    tipo: 'Style type',
    grupos: {
      video: 'Videos',
      articulo: 'Articles',
      imagen: 'Images',
      presentacion: 'Presentations',
      publicacion: 'Posts',
      herramientas: 'Tools'
    },
    estilosDe: (grupo) => `Styles: ${grupo}`,
    creditos: 'Credits',
    creditosAyuda: 'Made with Google Flow clips: uses credits from your Google accounts',
    duplicar: (skill) =>
      `Duplicate: creates a new card with the same skill${skill ? ` /${skill}` : ''}, which is saved with your cards, and you can ask Hermit to customize it`,
    trabajando: (n) => `${n} working`,
    sinHilos: 'No threads yet'
  },

  // AppNuevo.tsx
  nuevo: {
    ayuda: 'Choose a format to start creating, or type right in the message box.',
    noDuplicada: (card, error) => `Couldn’t duplicate “${card}”: ${error}`,
    sinCuenta: 'Connect your account first (above)',
    quePideSkill: (skill) => `What do you want from /${skill}…`,
    quePideHermit: 'What do you want to change in Hermit…',
    todos: '← All styles',
    sinVideos: 'No finished videos in this style yet.',
    ocultarFicha: 'Hide the style details',
    verFicha: 'Show the style details',
    gastaCreditos: 'Made with Google Flow clips: uses credits from your accounts.',
    soloEspanol: 'Spanish only for now'
  },
  manual: {
    nuevo: 'New manual video',
    crear: 'Create and open the editor',
    nombre: 'Name',
    ejemplo: 'My video',
    nombreVideo: 'Video name',
    formato: 'Format',
    ayuda:
      'The editor opens empty: drag your videos, photos, and music into it. If the first item is a video, the format follows that video; you can change it later.'
  },
  pedido: {
    sinSerie: 'No series',
    temaLibre: 'Any topic',
    series: 'Series: picks the topic if you don’t type one',
    marca: (nombre) => `Brand: ${nombre}`,
    marcaDeSiempre: 'Brand: default',
    marcaSinElegir: 'Brand: not chosen',
    marcas: 'The channel’s tone, niche, and sign-off',
    sinElegir: 'Not chosen',
    laDeSiempre: 'Default',
    laDeSiempreEs: (nombre) => `Default (${nombre})`,
    elenco: (cual) => `Cast: ${cual}`,
    elencoSinElegir: 'Cast: ask me',
    elencos: 'Who the characters are',
    preguntaElenco: 'Ask me',
    formatoDeLaIdea: 'Set by the idea',
    formatoImagenes: 'The aspect ratio of each image',
    formatoVideo: 'For TikTok or YouTube',
    idioma: (cual) => `Language: ${cual}`,
    idiomaPieza: 'The language of what you create',
    idiomas: { 'es-419': 'Spanish', en: 'English' },
    duracion: (cuanto) => `Length: ${cuanto}`,
    duracionDelMensaje: 'Length: as the message says',
    laDelMensaje: 'As the message says',
    paraMonetizar: 'To monetize (65 to 90 s)',
    de65a90: '65 to 90 s',
    clipsPara65a90: '9 to 12 clips',
    video: 'Video',
    segundos: (n) => `${n} seconds`,
    minutos: (n) => `${n} ${plural(n, 'minute', 'minutes')}`,
    lote: 'Batch',
    unVideo: '1 video',
    unVideoAyuda: 'A single thread: the links are the sources for one video',
    varios: (n) => `${n} videos`,
    variosAyuda: (n) =>
      `Creates ${n} threads, one per link, each with its own folder. They start on their own, as many at once as your computer can handle`
  },
  borrarCard: {
    pregunta: (card) => `Delete “${card}”?`,
    tuya: 'This removes your style and its skill, which is saved in a backup in case you change your mind. The threads and videos you made with it stay.',
    tuyaConSkill:
      'This removes your style and its skill <skill/>, which is saved in a backup in case you change your mind. The threads and videos you made with it stay.',
    deHermit:
      'This removes it from the cards. Its working folder is still there, and the threads you made with it stay.',
    deHermitConSkill:
      'This removes it from the cards. The skill <skill/> is still installed, and the threads you made with it stay.'
  },

  // AppSesion.tsx
  sesion: {
    noAbre: (error) => `Couldn’t open this thread: ${error}`,
    mejora: (agente) =>
      `Suggest an improvement: did something not turn out as expected? ${agente} helps you explain it`,
    deImagen: 'This chat belongs to an image: <enlace>open it in the editor</enlace> to ask for another change.',
    loteEnPausa: 'Batch paused',
    turno: (n, de) => `Video ${n} of ${de}: starts on its own when your computer has room.`,
    seguirLote: 'Resume the batch',
    seguirLoteAyuda: 'The ones waiting will start again when there’s room',
    empezar: 'Start now',
    empezarAyuda: 'Start this one now, without waiting its turn',
    faltaArchivo: 'A file is missing',
    responde: 'Reply, ask for a change, paste an image, or drop a file…',
    verIdeas: 'View in Ideas'
  },

  // Arranque.tsx
  porCiento: (n) => `${n}%`,

  // AvisoVideos.tsx
  masVideos: (tope) => `More than ${tope} videos at once?`,
  continuar: 'Continue',

  // Barra.tsx: el avance de un video o de un lote bajo su título
  avance: {
    terminado: 'Finished',
    terminadoAyuda: (etapas) =>
      plural(etapas, 'Finished: its only stage is done', `Finished: all ${etapas} stages are done`),
    teEspera: (fase) => `${fase} · waiting for you`,
    va: (fase, etapa, hechas, total) => `${fase}: working on “${etapa}” · ${hechas} of ${total} stages`,
    esperaDeTi: (fase, etapa, hechas, total) => `${fase}: waiting for you in “${etapa}” · ${hechas} of ${total} stages`,
    terminados: 'Finished',
    terminadosDe: (n, total) => `${n}/${total} finished`,
    enFase: (n, total, fase) => `${n}/${total} in ${fase}`,
    porFase: (fase, n) => `${fase}: ${n}`,
    teEsperan: (n) => (n === 1 ? 'one is waiting for you' : `${n} are waiting for you`)
  },

  // BarraEstado.tsx: la campana y el estado
  notificaciones: 'Notifications',
  sinVer: (n) => `${n} new ${plural(n, 'notification', 'notifications')}`,
  alDia: 'You’re all caught up: nothing new.',
  conError: 'Stopped with an error',
  teEspera: 'Waiting for you',
  termino: 'Finished',
  masEnLaBarra: (n) => `and ${n} more in the sidebar`,
  comunidad: 'Community',
  avisosSinLeer: (n) => `${n} unread ${plural(n, 'notification', 'notifications')}`,
  enLinea: 'Online',
  reconectando: 'Reconnecting…',
  trabajan: (n) => `${n} working`,
  reiniciar: 'Restart backend',
  reiniciarAyuda: 'Applies server changes (the interface updates on its own)',
  reiniciarOcupado: 'Wait until no agents are working',

  // Bienvenida.tsx
  bienvenida: {
    titulo: 'Welcome',
    saludo: 'Welcome to Hermit',
    que: 'Hermit makes videos with AI agents: you choose a style, give it a topic, and watch it work step by step.',
    puntoEstilo: 'You choose the style and the topic; the agent does the rest in plain sight.',
    puntoVoz: 'Record your voice once and reuse it in all your videos.',
    puntoPlan: 'Hermit doesn’t charge you extra: it uses your plan’s limits.',
    agente: 'Choose what it works with',
    agenteAyuda:
      'Connect at least one agent; Hermit doesn’t charge you extra. You can connect them all in Settings → Agents.',
    dePaga: 'Paid',
    gratis: 'Free tier',
    gratisAyuda: 'Free use has limits, and those limits vary.',
    computadora: 'Set up your computer',
    computadoraAyuda:
      'Styles use a few tools (FFmpeg, Python…). If any are missing, download them here; you only do it once.',
    aMano: 'Keep Hermit handy (optional)',
    anclada: 'Hermit is pinned to the taskbar.',
    sinAnclar: 'Pin it to the taskbar to open it with one click.',
    anclando: 'Windows is asking you…',
    anclar: 'Pin to taskbar',
    sinPermiso:
      'Windows didn’t allow pinning it from here. Right-click the Hermit icon in the taskbar and choose “Pin to taskbar.”',
    primerVideo: 'Make your first video',
    primerVideoAyuda:
      'Choose a style, type the topic or paste a link, and click <b>↑</b>. When the script is ready, it asks for your voice: record it on your phone and upload it in “Your voice.” When it’s done, the video is in “My videos.”',
    gasto: 'What it uses',
    gastoAyuda:
      'Each video uses part of your plan’s limits, which you can see in Settings. The dollar amounts are what it would cost if paid separately, not what you’re charged. With an API key there are no limits: those amounts are what you pay. OpenCode’s free models have a cap, which resets on its own after a few hours.',
    empezar: 'Get started'
  },

  // BorrarChats.tsx
  borrarHilos: {
    varios: (n) => `Delete ${n} threads?`,
    uno: (hilo) => `Delete “${hilo}”?`,
    soloLosHilos: 'Delete only the threads',
    soloElHilo: 'Delete only the thread',
    tambien: {
      todo: 'Also delete videos and images',
      videos: 'Also delete videos',
      imagenes: 'Also delete images'
    },
    seBorra: 'The history will be deleted, and this can’t be undone.',
    ocupados: (n) => plural(n, 'One is still working and will stay.', `${n} are still working and will stay.`),
    queSeBorra: {
      todo: '“Also delete” removes the videos and images and their working files. Anything shared with another thread stays.',
      videos: '“Also delete” removes the videos and their working files. Anything shared with another thread stays.',
      imagenes: '“Also delete” removes the images and their working files. Anything shared with another thread stays.'
    }
  },

  // Cabecera.tsx
  cabecera: {
    marca: 'Hermit · new chat',
    marcaNombre: 'Hermit, new chat',
    desplegar: 'Expand the sidebar (Ctrl+B)',
    desplegarNombre: 'Expand the sidebar',
    plegar: 'Collapse the sidebar (Ctrl+B)',
    plegarNombre: 'Collapse the sidebar',
    atras: 'Back',
    adelante: 'Forward',
    buscar: 'Search',
    buscarAyuda: 'Search (Ctrl K)',
    buscarHilos: 'Search threads',
    borrarBusqueda: 'Clear search',
    comunidadSinLeer: (n) => `Community · ${n} unread ${plural(n, 'notification', 'notifications')}`,
    opciones: 'Settings',
    minimizar: 'Minimize',
    maximizar: 'Maximize',
    restaurar: 'Restore',
    creditos: (n) => `${n}<palabra> ${plural(n, 'credit', 'credits')}</palabra>`,
    abrirFlow: 'Google Flow — open settings',
    creditosNombre: (creditos, cuentas) =>
      `Google Flow: ${creditos} ${plural(creditos, 'credit', 'credits')} in ${cuentas} ${plural(cuentas, 'account', 'accounts')}. Open settings`,
    sinCreditos: (creditos, cuentas) =>
      `${creditos} ${plural(creditos, 'credit', 'credits')} in ${cuentas} Google Flow ${plural(cuentas, 'account', 'accounts')} · Not enough for video with Veo Lite. Images with Nano Banana are free.`,
    pocosCreditos: (creditos, cuentas) =>
      `${creditos} ${plural(creditos, 'credit', 'credits')} in ${cuentas} Google Flow ${plural(cuentas, 'account', 'accounts')} · Enough for less than 1 clip (Veo Lite uses 10). Images with Nano Banana are free.`,
    creditosRinden: (creditos, cuentas, tiempo, clips) =>
      `${creditos} ${plural(creditos, 'credit', 'credits')} in ${cuentas} Google Flow ${plural(cuentas, 'account', 'accounts')} · Enough for ${tiempo} of video (~${clips} 8 s ${plural(clips, 'clip', 'clips')}) with Veo Lite. Images with Nano Banana are free.`
  },

  // CerrarHermit.tsx
  noVolverAMostrar: 'Don’t show again',

  // ElegirImagen.tsx
  elegirImagen: {
    titulo: 'From My images',
    ayuda: 'The one you choose is sent as an attached image.',
    vacio: 'No images in “My images” yet: the “AI images” card adds them.'
  },
  cerrarEsc: 'Close (Esc)',

  // Images.tsx
  imagenAmpliada: 'Enlarged image',
  ampliar: 'Enlarge',
  ampliarImagen: (n, de) => (de > 1 ? `Enlarge image ${n} of ${de}` : 'Enlarge the image'),
  quitarImagen: (n, de) => (de > 1 ? `Remove image ${n} of ${de}` : 'Remove the image'),

  // Novedades.tsx
  novedades: (version) => `What’s new in Hermit ${version}`,
  novedadesSello: (version) => `What’s new <b>Hermit ${version}</b>`,
  novedadesGuia: (version) => `What’s new in ${version}`,

  // PedirMejora.tsx, y su botón en AppSesion.tsx
  mejora: {
    pedir: 'Suggest an improvement',
    ayuda: (agente) =>
      `Say it in your own words: it’s posted in the community’s Improvements, without this thread. If you’re not sure how to put it, ${agente} can help using what happened here.`,
    desde: (hilo) => `From “${hilo}”`,
    desdeEste: 'From this thread',
    ejemplo: 'What should be different? Say it in your own words.',
    publicar: 'Post improvement',
    publicada: 'Posted in Improvements',
    verla: 'View it'
  },

  // Proyectos.tsx
  proyecto: {
    nuevo: 'New project',
    nombreNuevo: 'New project name',
    nombre: 'Project name',
    crear: 'Create',
    sacar: (nombre) => `Remove from “${nombre}”`,
    plegado: (nombre, hilos) => `${nombre} · ${hilos} ${plural(hilos, 'thread', 'threads')}`,
    ayuda: (hilos) => `${hilos} ${plural(hilos, 'thread', 'threads')} · right-click to rename it`,
    chatNuevo: 'New chat in this project',
    chatNuevoEn: (nombre) => `New chat in ${nombre}`,
    chatAqui: 'New chat here',
    dobleClic: 'You can also double-click it',
    deshacer: 'Ungroup the folder',
    deshacerAyuda: 'Its threads go back to the list by date; none are deleted'
  },

  // Renombrar.tsx, y el campo de Proyectos.tsx
  nombreDelHilo: 'Thread name',
  comoSeGuarda: 'Enter saves it · Esc leaves it as it was',
  renombrarDobleClic: (hilo) => `${hilo}\n\nDouble-click to rename it`,
  renombrarHilo: 'Rename the thread',

  // Reproductor.tsx
  pausar: 'Pause',
  reproducir: 'Play',
  posicion: 'Position',

  // Soltar.tsx
  sueltalo: 'Drop it to add it to the message',

  // TusCambios.tsx
  cambios: {
    original: 'The skill is back to the original. Your version was saved in a backup: <ver>View it</ver>',
    con: (n) => `With your changes (${n})`,
    conAyuda: 'What you or your agent changed in this skill',
    titulo: (card) => `Your changes to “${card}”`,
    volver: 'Restore the original',
    ayuda:
      'This is no longer how Hermit ships it: you changed it, or your agent did when you asked it to save something. That’s why your videos may turn out different. Anything you remove is backed up first.',
    loQuitaste: '(you removed it)',
    quitarAyuda: 'Restores just this file to how Hermit ships it',
    noSeQuito: (error) => `Couldn’t remove it: ${error}`,
    verCopia: 'View your latest backup'
  },

  // archivos.ts
  noSubido: (nombre, error) => `Couldn’t upload “${nombre}”: ${error}`,
  noSubidoEstado: (nombre, status) => `Couldn’t upload “${nombre}”: the server responded with ${status}`,

  // avisos.ts: las notificaciones del sistema
  aviso: {
    loteQuieto: (listos, fallaron, esperan) => {
      const partes = [
        listos && !fallaron && !esperan
          ? plural(listos, 'it finished or is waiting for you', `all ${listos} finished or are waiting for you`)
          : listos &&
            `${listos} ${plural(listos, 'finished or is waiting for you', 'finished or are waiting for you')}`,
        fallaron && `${fallaron} stopped with an error`,
        esperan && `${esperan} ${plural(esperan, 'is', 'are')} waiting for you to resume the batch`
      ].filter(Boolean)
      return `None are working anymore: ${partes.join(', ').replace(/, ([^,]*)$/, partes.length > 2 ? ', and $1' : ' and $1')}.`
    },
    error: 'Stopped with an error.',
    errorEnLote: 'Stopped with an error. The batch is paused.',
    termino: 'Finished and waiting for you.',
    varios: (n) => `${n} threads are waiting for you`,
    anuncio: (quien) => `${quien} posted an announcement`
  },

  // etiquetas.ts
  comando: 'Command'
}
