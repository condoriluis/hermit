import { plural } from '../../../../shared/textos/diccionarios.ts'

/** El marco de la ventana, la bienvenida, el inicio, la barra lateral y los diálogos que usa toda la app. */
export const es = {
  // Actualizar.tsx
  actualizar: {
    listaAlAcabar: 'Lista: se pone al acabar',
    lista: 'Lista',
    ponerAhora: 'Poner ahora',
    ponerVersion: (version: string) => `Poner ahora Hermit ${version}`,
    poniendo: 'Poniendo la versión nueva…',
    sinInternet: (version: string) => `Sin internet: Hermit ${version} sigue bajando cuando vuelva`,
    bajando: (version: string, cuanto: number) => `Bajando Hermit ${version}… ${cuanto} %`,
    aHermit: (version: string) => `Actualizar a Hermit ${version}`,
    nuevaVersion: (version: string) => `Nueva versión · ${version}`,
    preguntaHermit: (version: string) => `¿Actualizar a Hermit ${version}?`,
    descargar: 'Descargar',
    actualizar: 'Actualizar',
    aMano:
      'Se baja en tu navegador. Cierra Hermit y arrastra la nueva a Aplicaciones, encima de esta: tus videos y tus hilos se quedan.',
    comoVa:
      'Se baja solo lo que cambió desde tu versión, y puedes seguir trabajando. Después Hermit se cierra y se vuelve a abrir ya actualizada. Tus videos y tus hilos se quedan.',
    espera: 'No se corta nada. Antes de cerrarse, espera a que acabe esto:',
    unAgente: (nombre: string) => `Actualizar ${nombre}`,
    losAgentes: 'Actualizar los agentes',
    preguntaUnAgente: (nombre: string) => `¿Actualizar ${nombre}?`,
    preguntaLosAgentes: '¿Actualizar los agentes?',
    agente: (nombre: string, de: string, a: string, pesa: string) => `${nombre} (${de} → ${a}, unos ${pesa})`,
    /** «Claude Code», «Claude Code y Codex», «Claude Code, Codex y OpenCode». */
    seBajan: (cuales: string[]) =>
      `Se baja la versión nueva de ${cuales.length > 1 ? `${cuales.slice(0, -1).join(', ')} y ${cuales.at(-1)}` : cuales[0]}, con sus modelos nuevos. Puedes seguir trabajando: los chats abiertos siguen con la de antes, y los nuevos ya van con la nueva.`,
    fallo: (error: string) => `La última vez falló: ${error}`
  },

  // App.tsx, y los nombres de cada sección de la barra lateral
  sinEstado: (error: string) => `No se pudo leer el estado de Hermit: ${error}`,
  nuevoChat: 'Nuevo chat',
  crear: 'Crear',
  secciones: {
    ideas: 'Ideas',
    clips: 'Clips',
    videos: 'Mis videos',
    imagenes: 'Imágenes',
    articulos: 'Mis artículos',
    presentaciones: 'Mis presentaciones',
    publicaciones: 'Mis publicaciones',
    modelos3d: 'Modelos 3D'
  },
  hilos: (n: number) => `${n} ${plural(n, 'hilo', 'hilos')}`,
  ningunHilo: (busca: string) => `Ningún hilo dice «${busca}».`,
  proyectos: 'Proyectos',
  archivados: 'Archivados',
  archivadosAyuda:
    'Los hilos sin estudio que ya viste terminar bien se archivan solos a las 12 h. Desarchívalos con clic derecho.',
  naceEnProyecto: (nombre: string) => `Este chat nace en el proyecto «${nombre}».`,
  sinProyecto: 'Que vaya a la lista por fechas',

  // AppBarra.tsx: las filas de la barra lateral, su menú y la selección
  enPausa: 'En pausa',
  enEspera: 'En espera',
  trabajando: 'Trabajando',
  segundoPlano: (tareas: string) => `En segundo plano: ${tareas}`,
  sinAbrir: 'Terminó su turno; aún no lo has abierto',
  opcionesHilo: 'Opciones del hilo',
  opcionesDe: (hilo: string) => `Opciones de «${hilo}»`,
  menu: {
    copiarReferencia: 'Copiar referencia',
    copiarAyuda: 'Para dárselo como contexto a otro hilo',
    renombrar: 'Renombrar',
    renombrarAyuda: 'También con doble clic en el hilo',
    otroProyecto: 'Mover a otro proyecto',
    unProyecto: 'Mover a un proyecto',
    proyectoAyuda: 'Lo junta en una carpeta de la barra lateral',
    seleccionar: 'Seleccionar',
    seleccionarAyuda: 'Para archivar o eliminar varios a la vez (también con Ctrl+clic)',
    archivar: 'Archivar',
    desarchivar: 'Desarchivar',
    ocupado: 'El agente sigue trabajando en este hilo'
  },
  seleccion: {
    cuenta: 'Clic para marcar · Mayús+clic para un tramo',
    copiado: 'Copiado',
    copiarReferencias: 'Copiar referencias',
    copiarAyuda: 'Para dárselos como contexto a otro hilo',
    aProyecto: 'A un proyecto',
    proyectoAyuda: 'Los junta en una carpeta de la barra lateral',
    dejar: 'Dejar de seleccionar (Esc)'
  },
  lote: {
    // También el título de su notificación (avisos.ts).
    nombre: (videos: number, card: string) => `Lote de ${videos}${card ? ` · ${card}` : ''}`,
    ayuda: (nombre: string, listos: number, trabajan: number, esperan: number) =>
      `${nombre}: ${listos} ${plural(listos, 'terminó o espera', 'terminaron o esperan')} tu respuesta · ${trabajan} trabajando · ${esperan} en espera`,
    seguir: 'Seguir'
  },

  // AppBase.tsx y AppNuevo.tsx: los formatos, por lo que se guarda (`valor`)
  formatos: {
    vertical: { nombre: 'Vertical', detalle: '9:16 · TikTok, Shorts' },
    horizontal: { nombre: 'Horizontal', detalle: '16:9 · YouTube' },
    cuadrado: { nombre: 'Cuadrado', detalle: '1:1' },
    '9:16': { nombre: 'Vertical', detalle: '9:16 · TikTok, Shorts' },
    '16:9': { nombre: 'Horizontal', detalle: '16:9 · YouTube' },
    '1:1': { nombre: 'Cuadrada', detalle: '1:1 · feed, posts' },
    '4:3': { nombre: '4:3', detalle: '4:3 · foto clásica' },
    '3:4': { nombre: '3:4', detalle: '3:4 · retrato' }
  },
  sinGuardar: 'Lo que escribes en este hilo no se está guardando',
  sinGuardarAyuda: 'No queda espacio para guardarlo. Mándalo o cópialo antes de cerrar Hermit.',
  hoy: 'Hoy',
  ayer: 'Ayer',
  estaSemana: 'Esta semana',
  antes: 'Antes',

  // AppBorradores.tsx
  borradores: 'Borradores',
  borrador: 'Borrador',
  borradorDe: (titulo: string) => `Borrador: ${titulo}`,
  borrarBorrador: 'Borrar el borrador',
  imagen: 'Imagen',

  // AppEstante.tsx
  estante: {
    tipo: 'Tipo de estilo',
    grupos: {
      video: 'Videos',
      articulo: 'Artículos',
      imagen: 'Imágenes',
      presentacion: 'Presentaciones',
      publicacion: 'Publicaciones',
      herramientas: 'Herramientas'
    },
    estilosDe: (grupo: string) => `Estilos de ${grupo}`,
    creditos: 'Créditos',
    creditosAyuda: 'Se hace con clips de Google Flow: gasta créditos de tus cuentas de Google',
    duplicar: (skill: string) =>
      `Duplicar: sale una card nueva con la misma skill${skill ? ` /${skill}` : ''}, que se guarda en tus cards y puedes pedirle a Hermit que cambie a tu gusto`,
    trabajando: (n: number) => `${n} trabajando`,
    sinHilos: 'Sin hilos aún'
  },

  // AppNuevo.tsx
  nuevo: {
    ayuda: 'Elige un formato para empezar a crear o escribe directamente en el compositor.',
    noDuplicada: (card: string, error: string) => `No se pudo duplicar «${card}»: ${error}`,
    sinCuenta: 'Primero conecta tu cuenta (arriba)',
    quePideSkill: (skill: string) => `Qué quieres de /${skill}…`,
    quePideHermit: 'Qué cambio quieres en Hermit…',
    todos: '← Todos los estilos',
    sinVideos: 'Aún no hay videos terminados de este estilo.',
    ocultarFicha: 'Ocultar la ficha del estilo',
    verFicha: 'Ver la ficha del estilo',
    gastaCreditos: 'Se hace con clips de Google Flow: gasta créditos de tus cuentas.',
    soloEspanol: 'Solo en español por ahora'
  },
  manual: {
    nuevo: 'Nuevo video manual',
    crear: 'Crear y abrir el editor',
    nombre: 'Nombre',
    ejemplo: 'Mi video',
    nombreVideo: 'Nombre del video',
    formato: 'Formato',
    ayuda:
      'Se abre el editor vacío: arrastra ahí tus videos, fotos y música. Si el primero es un video, el formato sigue al video; se puede cambiar después.'
  },
  pedido: {
    sinSerie: 'Sin serie',
    temaLibre: 'Tema libre',
    series: 'Serie: elige sola el tema si no escribes uno',
    marca: (nombre: string) => `Marca: ${nombre}`,
    marcaDeSiempre: 'Marca: la de siempre',
    marcaSinElegir: 'Marca: sin elegir',
    marcas: 'El tono, el nicho y el cierre del canal',
    sinElegir: 'Sin elegir',
    laDeSiempre: 'La de siempre',
    laDeSiempreEs: (nombre: string) => `La de siempre (${nombre})`,
    elenco: (cual: string) => `Elenco: ${cual}`,
    elencoSinElegir: 'Elenco: que me pregunte',
    elencos: 'Quiénes son los personajes',
    preguntaElenco: 'Que me pregunte',
    formatoDeLaIdea: 'Lo trae la idea',
    formatoImagenes: 'La proporción de cada imagen',
    formatoVideo: 'Para TikTok o para YouTube',
    idioma: (cual: string) => `Idioma: ${cual}`,
    idiomaPieza: 'El idioma de lo que se crea',
    idiomas: { 'es-419': 'Español', en: 'Inglés' },
    duracion: (cuanto: string) => `Duración: ${cuanto}`,
    duracionDelMensaje: 'Duración: la que pida el mensaje',
    laDelMensaje: 'La que pida el mensaje',
    paraMonetizar: 'Para monetizar (65 a 90 s)',
    de65a90: '65 a 90 s',
    clipsPara65a90: '9 a 12 clips',
    video: 'Video',
    segundos: (n: number) => `${n} segundos`,
    minutos: (n: number) => `${n} ${plural(n, 'minuto', 'minutos')}`,
    lote: 'Lote',
    unVideo: '1 video',
    unVideoAyuda: 'Un solo hilo: los enlaces son las fuentes de un mismo video',
    varios: (n: number) => `${n} videos`,
    variosAyuda: (n: number) =>
      `Se crean ${n} hilos, uno por enlace, cada uno con su carpeta. Arrancan solos, tantos a la vez como aguante la máquina`
  },
  borrarCard: {
    pregunta: (card: string) => `¿Eliminar «${card}»?`,
    tuya: 'Se quitan tu estilo y su skill, que se guarda en una copia por si te arrepientes. Los hilos y los videos que hiciste con él se quedan.',
    tuyaConSkill:
      'Se quitan tu estilo y su skill <skill/>, que se guarda en una copia por si te arrepientes. Los hilos y los videos que hiciste con él se quedan.',
    deHermit: 'Se quita de las cards. Su carpeta de trabajo sigue ahí y los hilos que hiciste con ella se quedan.',
    deHermitConSkill:
      'Se quita de las cards. La skill <skill/> sigue instalada y los hilos que hiciste con ella se quedan.'
  },

  // AppSesion.tsx
  sesion: {
    noAbre: (error: string) => `No se pudo abrir este hilo: ${error}`,
    mejora: (agente: string) => `Pedir una mejora: ¿algo no salió como esperabas? ${agente} te ayuda a decirlo`,
    deImagen: 'Este chat es de una imagen: <enlace>ábrela en el editor</enlace> para pedirle otro cambio.',
    loteEnPausa: 'Lote en pausa',
    turno: (n: number, de: number) => `Video ${n} de ${de}: empieza solo cuando haya sitio en la máquina.`,
    seguirLote: 'Seguir con el lote',
    seguirLoteAyuda: 'Los que esperan vuelven a arrancar cuando haya sitio',
    empezar: 'Empezar ya',
    empezarAyuda: 'Que este empiece ya, sin esperar su turno',
    faltaArchivo: 'Falta un archivo',
    responde: 'Responde, pide un cambio, pega una imagen o suelta un archivo…',
    verIdeas: 'Ver en Ideas'
  },

  // Arranque.tsx
  porCiento: (n: number) => `${n} %`,

  // AvisoVideos.tsx
  masVideos: (tope: number) => `¿Más de ${tope} videos a la vez?`,
  continuar: 'Continuar',

  // Barra.tsx: el avance de un video o de un lote bajo su título
  avance: {
    terminado: 'Terminado',
    terminadoAyuda: (etapas: number) =>
      `Terminado: ${plural(etapas, 'su etapa está hecha', `sus ${etapas} etapas están hechas`)}`,
    teEspera: (fase: string) => `${fase} · te espera`,
    va: (fase: string, etapa: string, hechas: number, total: number) =>
      `${fase}: va en «${etapa}» · ${hechas} de ${total} ${plural(total, 'etapa', 'etapas')}`,
    esperaDeTi: (fase: string, etapa: string, hechas: number, total: number) =>
      `${fase}: espera de ti en «${etapa}» · ${hechas} de ${total} ${plural(total, 'etapa', 'etapas')}`,
    terminados: 'Terminados',
    terminadosDe: (n: number, total: number) => `${n}/${total} terminados`,
    enFase: (n: number, total: number, fase: string) => `${n}/${total} en ${fase}`,
    porFase: (fase: string, n: number) => `${fase}: ${n}`,
    teEsperan: (n: number) => (n === 1 ? 'uno te espera' : `${n} te esperan`)
  },

  // BarraEstado.tsx: la campana y el estado
  notificaciones: 'Notificaciones',
  sinVer: (n: number) => `${n} ${plural(n, 'novedad', 'novedades')} sin ver`,
  alDia: 'Todo al día: no hay nada nuevo.',
  conError: 'Se detuvo con un error',
  teEspera: 'Te espera',
  termino: 'Terminó',
  masEnLaBarra: (n: number) => `y ${n} más en la barra lateral`,
  comunidad: 'Comunidad',
  avisosSinLeer: (n: number) => `${n} ${plural(n, 'aviso', 'avisos')} sin leer`,
  enLinea: 'En línea',
  reconectando: 'Reconectando…',
  trabajan: (n: number) => `${n} trabajando`,
  reiniciar: 'Reiniciar backend',
  reiniciarAyuda: 'Aplica los cambios del servidor (la interfaz se actualiza sola)',
  reiniciarOcupado: 'Espera a que ningún agente esté trabajando',

  // Bienvenida.tsx
  bienvenida: {
    titulo: 'Bienvenida',
    saludo: 'Te damos la bienvenida a Hermit',
    que: 'Hermit hace videos con agentes de IA: eliges un estilo, le das un tema y lo ves trabajar paso a paso.',
    puntoEstilo: 'Eliges el estilo y el tema; el agente hace el resto a la vista.',
    puntoVoz: 'Grabas tu voz una vez y la reutilizas en todos tus videos.',
    puntoPlan: 'Hermit no te cobra aparte: usa los límites de tu plan.',
    agente: 'Elige con qué trabaja',
    agenteAyuda: 'Conecta al menos un agente; Hermit no te cobra aparte. Todos se conectan en Opciones → Agentes.',
    dePaga: 'De paga',
    gratis: 'Rango gratis',
    gratisAyuda: 'Su uso gratis tiene límites, y esos límites varían.',
    computadora: 'Prepara tu computadora',
    computadoraAyuda:
      'Los estilos usan unas herramientas (FFmpeg, Python…). Si falta alguna, descárgala aquí; se hace una sola vez.',
    aMano: 'Ten Hermit a mano (opcional)',
    anclada: 'Hermit está anclada a la barra de tareas.',
    sinAnclar: 'Ánclala a la barra de tareas para abrirla con un clic.',
    anclando: 'Windows te pregunta…',
    anclar: 'Anclar a la barra de tareas',
    sinPermiso:
      'Windows no dejó anclarla desde aquí. Haz clic derecho en el icono de Hermit en la barra de tareas y elige «Anclar a la barra de tareas».',
    primerVideo: 'Haz tu primer video',
    primerVideoAyuda:
      'Elige un estilo, escribe el tema o pega un enlace y pulsa <b>↑</b>. Cuando el guion está listo, te pide tu voz: grábala con el celular y súbela en «Tu voz». Al acabar, el video queda en «Mis videos».',
    gasto: 'Lo que gasta',
    gastoAyuda:
      'Cada video usa parte de los límites de tu plan, que ves en Opciones. Las cifras en dólares son lo que costaría pagado aparte, no lo que se te cobra. Con una llave de API no hay límites: ahí esas cifras son lo que pagas. Los modelos gratis de OpenCode tienen tope, y vuelven solos en unas horas.',
    empezar: 'Empezar'
  },

  // BorrarChats.tsx
  borrarHilos: {
    varios: (n: number) => `¿Eliminar ${n} hilos?`,
    uno: (hilo: string) => `¿Eliminar «${hilo}»?`,
    soloLosHilos: 'Eliminar solo los hilos',
    soloElHilo: 'Eliminar solo el hilo',
    tambien: {
      todo: 'Eliminar también sus videos e imágenes',
      videos: 'Eliminar también sus videos',
      imagenes: 'Eliminar también sus imágenes'
    },
    seBorra: 'Se borra su historial y no se puede deshacer.',
    ocupados: (n: number) => plural(n, 'Uno sigue trabajando y se queda.', `${n} siguen trabajando y se quedan.`),
    queSeBorra: {
      todo: 'Con «Eliminar también», se borran sus videos e imágenes y sus archivos de trabajo. Lo que comparte con otro hilo se queda.',
      videos:
        'Con «Eliminar también», se borran sus videos y sus archivos de trabajo. Lo que comparte con otro hilo se queda.',
      imagenes:
        'Con «Eliminar también», se borran sus imágenes y sus archivos de trabajo. Lo que comparte con otro hilo se queda.'
    }
  },

  // Cabecera.tsx
  cabecera: {
    marca: 'Hermit · nuevo chat',
    marcaNombre: 'Hermit, nuevo chat',
    desplegar: 'Desplegar la barra (Ctrl+B)',
    desplegarNombre: 'Desplegar la barra lateral',
    plegar: 'Plegar la barra (Ctrl+B)',
    plegarNombre: 'Plegar la barra lateral',
    atras: 'Atrás',
    adelante: 'Adelante',
    buscar: 'Buscar',
    buscarAyuda: 'Buscar (Ctrl K)',
    buscarHilos: 'Buscar hilos',
    borrarBusqueda: 'Borrar la búsqueda',
    comunidadSinLeer: (n: number) => `Comunidad · ${n} ${plural(n, 'aviso', 'avisos')} sin leer`,
    opciones: 'Opciones',
    minimizar: 'Minimizar',
    maximizar: 'Maximizar',
    restaurar: 'Restaurar',
    creditos: (n: number) => `${n}<palabra> ${plural(n, 'crédito', 'créditos')}</palabra>`,
    abrirFlow: 'Google Flow — abrir opciones',
    creditosNombre: (creditos: number, cuentas: number) =>
      `Google Flow: ${creditos} ${plural(creditos, 'crédito', 'créditos')} en ${cuentas} ${plural(cuentas, 'cuenta', 'cuentas')}. Abrir opciones`,
    // Cuánto rinden: nada, menos de un clip, o `tiempo` («~1 min 20 s») en `clips`.
    sinCreditos: (creditos: number, cuentas: number) =>
      `${creditos} créditos en ${cuentas} ${plural(cuentas, 'cuenta', 'cuentas')} de Google Flow · No queda saldo para videos con Veo Lite. Las imágenes con Nano Banana son gratis.`,
    pocosCreditos: (creditos: number, cuentas: number) =>
      `${creditos} ${plural(creditos, 'crédito', 'créditos')} en ${cuentas} ${plural(cuentas, 'cuenta', 'cuentas')} de Google Flow · No alcanza para un clip con Veo Lite, que usa 10. Las imágenes con Nano Banana son gratis.`,
    creditosRinden: (creditos: number, cuentas: number, tiempo: string, clips: number) =>
      `${creditos} créditos en ${cuentas} ${plural(cuentas, 'cuenta', 'cuentas')} de Google Flow · Rinde aprox. ${tiempo} de video (~${clips} ${plural(clips, 'clip', 'clips')} de 8 s) con Veo Lite. Las imágenes con Nano Banana son gratis.`
  },

  // CerrarHermit.tsx
  noVolverAMostrar: 'No volver a mostrar',

  // ElegirImagen.tsx
  elegirImagen: {
    titulo: 'De Mis imágenes',
    ayuda: 'La que elijas viaja como imagen adjunta.',
    vacio: 'Aún no hay imágenes en «Mis imágenes»: las llena la card «Imágenes con IA».'
  },
  // También Novedades.tsx y PedirMejora.tsx
  cerrarEsc: 'Cerrar (Esc)',

  // Images.tsx
  imagenAmpliada: 'Imagen ampliada',
  ampliar: 'Ampliar',
  ampliarImagen: (n: number, de: number) => `Ampliar la imagen${de > 1 ? ` ${n} de ${de}` : ''}`,
  quitarImagen: (n: number, de: number) => `Quitar la imagen${de > 1 ? ` ${n} de ${de}` : ''}`,

  // Novedades.tsx
  novedades: (version: string) => `Novedades de Hermit ${version}`,
  novedadesSello: (version: string) => `Novedades <b>Hermit ${version}</b>`,
  novedadesGuia: (version: string) => `Lo nuevo de la ${version}`,

  // PedirMejora.tsx, y su botón en AppSesion.tsx
  mejora: {
    pedir: 'Pedir una mejora',
    ayuda: (agente: string) =>
      `Dilo como te salga: se publica en Mejoras de la comunidad, sin este hilo. Si no sabes cómo decirlo, ${agente} te ayuda con lo que pasó aquí.`,
    desde: (hilo: string) => `Desde «${hilo}»`,
    desdeEste: 'Desde «este hilo»',
    ejemplo: '¿Qué debería ser distinto? Dilo como te salga.',
    publicar: 'Publicar mejora',
    publicada: 'Publicada en Mejoras',
    verla: 'Verla'
  },

  // Proyectos.tsx
  proyecto: {
    nuevo: 'Nuevo proyecto',
    nombreNuevo: 'Nombre del proyecto nuevo',
    nombre: 'Nombre del proyecto',
    crear: 'Crear',
    sacar: (nombre: string) => `Sacar de «${nombre}»`,
    plegado: (nombre: string, hilos: number) => `${nombre} · ${hilos} ${plural(hilos, 'hilo', 'hilos')}`,
    ayuda: (hilos: number) => `${hilos} ${plural(hilos, 'hilo', 'hilos')} · clic derecho para renombrarlo`,
    chatNuevo: 'Nuevo chat en este proyecto',
    chatNuevoEn: (nombre: string) => `Nuevo chat en ${nombre}`,
    chatAqui: 'Nuevo chat aquí',
    dobleClic: 'También con doble clic',
    deshacer: 'Deshacer la carpeta',
    deshacerAyuda: 'Sus hilos vuelven a la lista por fechas; no se borra ninguno'
  },

  // Renombrar.tsx, y el campo de Proyectos.tsx
  nombreDelHilo: 'Nombre del hilo',
  comoSeGuarda: 'Enter lo guarda · Esc lo deja como estaba',
  renombrarDobleClic: (hilo: string) => `${hilo}\n\nDoble clic para renombrarlo`,
  renombrarHilo: 'Renombrar el hilo',

  // Reproductor.tsx
  pausar: 'Pausar',
  reproducir: 'Reproducir',
  posicion: 'Posición',

  // Soltar.tsx
  sueltalo: 'Suéltalo y va al mensaje',

  // TusCambios.tsx
  cambios: {
    original: 'La skill volvió a la original. Lo tuyo quedó en una copia: <ver>Verla</ver>',
    con: (n: number) => `Con tus cambios (${n})`,
    conAyuda: 'Lo que tú o tu agente cambiaron en esta skill',
    titulo: (card: string) => `Tus cambios en «${card}»`,
    volver: 'Volver a la original',
    ayuda:
      'Esto ya no es como lo trae Hermit: lo cambiaste tú o tu agente al pedirle que guardara algo. Por eso tus videos pueden salir distintos. Lo que quites se guarda antes en una copia.',
    loQuitaste: '(lo quitaste)',
    quitarAyuda: 'Vuelve a dejar solo este archivo como lo trae Hermit',
    noSeQuito: (error: string) => `No se pudo quitar: ${error}`,
    verCopia: 'Ver tu última copia'
  },

  // archivos.ts
  noSubido: (nombre: string, error: string) => `No se pudo subir «${nombre}»: ${error}`,
  noSubidoEstado: (nombre: string, status: number) => `No se pudo subir «${nombre}»: el servidor respondió ${status}`,

  // avisos.ts: las notificaciones del sistema
  aviso: {
    /** Cómo quedó un lote en el que ya no trabaja ninguno: solo cuenta los que hay de cada clase. */
    loteQuieto: (listos: number, fallaron: number, esperan: number) => {
      const partes = [
        listos && !fallaron && !esperan
          ? plural(listos, '1 terminó o te espera', `los ${listos} terminaron o te esperan`)
          : listos && `${listos} ${plural(listos, 'terminó o te espera', 'terminaron o te esperan')}`,
        fallaron && `${fallaron} ${plural(fallaron, 'se detuvo con un error', 'se detuvieron con un error')}`,
        esperan && `${esperan} ${plural(esperan, 'espera', 'esperan')} a que sigas el lote`
      ].filter(Boolean)
      return `Ya no trabaja ninguno: ${partes.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`
    },
    error: 'Se detuvo con un error.',
    errorEnLote: 'Se detuvo con un error. El lote quedó en pausa.',
    termino: 'Terminó y te espera.',
    varios: (n: number) => `${n} hilos te esperan`,
    anuncio: (quien: string) => `${quien} publicó un anuncio`
  },

  // etiquetas.ts
  comando: 'Comando'
}
