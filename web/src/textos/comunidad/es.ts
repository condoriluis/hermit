import { plural } from '../../../../shared/textos/diccionarios.ts'

export const es = {
  // Comunidad.tsx
  titulo: 'Comunidad',
  tu: 'Tú',
  publicaEn: '<quien/> publica en <seccion/>',
  publicar: 'Publicar',
  escribeAlgo: 'Escribe algo',
  secciones: 'Secciones',
  todo: 'Todo',
  saludo: '¡Hola! Soy…',
  nadaEn: (seccion: string) => `Aún no hay nada en ${seccion}`,
  nadaAqui: 'Aún no hay nada aquí',
  nadaAnuncios: 'Lo nuevo de Hermit saldrá aquí.',
  seElPrimero: 'Sé el primero: preséntate o comparte un video que hiciste con Hermit.',
  verMas: 'Ver más',
  nombreComunidad: 'Comunidad Hermit',
  lema: 'Comparte, pregunta y pide lo que le falta.',
  /** Con la cifra escrita aparte. */
  miembros: (cuantos: number) => `<n/> ${plural(cuantos, 'miembro', 'miembros')}`,
  activos: (cuantos: number) => `<n/> ${plural(cuantos, 'activo', 'activos')} hoy`,
  creadores: '<n/> creador',
  tuPerfil: 'Tu perfil',
  ponteNombre: 'Ponte tu nombre',

  // ComunidadBase.tsx
  general: { nombre: 'General', escribe: 'Preséntate, platica o comparte lo que quieras.' },
  hice: {
    nombre: 'Lo que hice',
    escribe: 'Cuenta cómo lo hiciste: el estilo, lo que le pediste a Hermit, lo que aprendiste.'
  },
  ayuda: { nombre: 'Ayuda', escribe: '¿Qué no te sale? Cuéntalo y, si puedes, pega una captura.' },
  mejoras: { nombre: 'Mejoras', escribe: '¿Qué le falta a Hermit o qué debería hacer mejor?' },
  anuncios: 'Anuncios',
  sinNombre: 'Sin nombre',
  creador: 'Creador',
  fundador: 'Fundador',
  apoya: 'Apoya',

  // ComunidadTarjetas.tsx
  dondeSePublica: 'La sección donde se publica',
  hecha: 'Hecha',
  haciendo: 'Se está haciendo',
  idea: 'Idea',
  pasoNombre: 'Ponte tu nombre y tu foto',
  pasoPresentarse: 'Preséntate: quién eres y qué quieres hacer con Hermit',
  pasoComentar: 'Comenta un video que hizo alguien',
  avance: (hechos: number, pasos: number) => `${hechos} de ${pasos}`,
  bienvenido: '¡Bienvenido! Comienza aquí',
  ocultar: 'Ocultar',
  fijada: 'Fijada',
  comentarios: 'Comentarios',
  nuevoComentario: (hace: string) => `Nuevo comentario ${hace}`,
  ultimoComentario: (hace: string) => `Último comentario ${hace}`,

  // También ComunidadComentarios.tsx y ComunidadAbierta.tsx
  meGusta: 'Me gusta',
  yaNoMeGusta: 'Ya no me gusta',
  ampliar: 'Ampliar',
  /** Lo que alguien escribió, entre comillas. */
  cita: (texto: string) => `«${texto}»`,
  unaImagen: 'Una imagen',

  // ComunidadAbierta.tsx
  publicacion: 'Publicación',
  cerrarEsc: 'Cerrar (Esc)',
  editada: '· editada',
  yaReportada: 'Ya la reportaste',
  reportarPublicacion: 'Reportar la publicación',
  editar: 'Editar',
  gustas: (n: number) => `${n} me gusta`,
  cuantosComentarios: (n: number) => `${n} ${plural(n, 'comentario', 'comentarios')}`,
  cargandoComentarios: 'Cargando comentarios…',
  respondeA: (nombre: string) => `Responde a ${nombre}`,
  esteComentario: 'este comentario',
  escribeComentario: 'Escribe un comentario',
  borrarPublicacion: '¿Borrar esta publicación?',
  borraTambien: 'Se borran también sus comentarios, sus imágenes y su video.',

  // ComunidadComentarios.tsx
  reportarComentario: 'Reportar el comentario',
  borrarElComentario: 'Borrar el comentario',
  responder: 'Responder',
  borrarComentario: '¿Borrar este comentario?',
  unasImagenes: 'Unas imágenes',
  borraRespuestas: 'Se borran también sus respuestas.',
  soloImagenes: 'En un comentario solo van imágenes.',
  hastaImagenes: (max: number) => `Un comentario lleva hasta ${max} imágenes.`,
  agregarImagenes: (max: number) => `Agregar imágenes (también puedes pegarlas o soltarlas), hasta ${max}`,
  esperaSubida: 'Espera a que termine de subir',
  comentar: 'Comentar (Enter)',
  subiendo: 'Subiendo…',

  // ComunidadAvisos.tsx
  avisos: 'Avisos',
  sinAvisos: 'Aún no tienes avisos. Te avisamos aquí cuando alguien comente, responda o le guste lo tuyo.',
  alguien: 'Alguien',
  aviso: {
    comento: '<quien/> comentó en <sobre/>',
    respondio: '<quien/> respondió a tu comentario en <sobre/>',
    gusta: 'A <quien/> le gustó <sobre/>',
    gustaComentario: 'A <quien/> le gustó tu comentario en <sobre/>',
    hecha: '<quien/> marcó hecha tu mejora <sobre/>',
    haciendo: '<quien/> está haciendo tu mejora <sobre/>',
    anuncio: '<quien/> publicó un anuncio: <sobre/>'
  },

  // ComunidadPerfil.tsx
  fotoNoEsImagen: 'Tu foto debe ser una imagen.',
  fotoNoSubio: 'No se pudo subir tu foto.',
  comoTeLlamas: '¿Cómo te llamas?',
  asiTeVen: 'Así te ven en la comunidad: tu nombre y, si quieres, tu foto.',
  elegirFoto: 'Elegir una foto',
  cambiarFoto: 'Cambiar la foto',
  ponerFoto: 'Poner una foto',
  quitarFoto: 'Quitarla',
  tuNombre: 'Tu nombre',
  creditos: 'Salir con este nombre en los créditos de los Fundadores, en myhermit.vercel.app',

  // ComunidadReportar.tsx
  motivos: {
    spam: 'Es spam o publicidad',
    ofensivo: 'Es ofensivo o agresivo',
    ajeno: 'No tiene que ver con Hermit',
    otro: 'Otro'
  },
  reportarEsta: { publicacion: 'Reportar esta publicación', comentario: 'Reportar este comentario' },
  gracias: 'Gracias',
  loRevisara: 'El creador de Hermit lo va a revisar. Si más personas lo reportan, deja de verse mientras tanto.',
  listo: 'Listo',
  queTiene: '¿Qué tiene? Solo lo ve el creador de Hermit.',
  cuentanos: 'Cuéntanos qué pasa',
  algoMas: 'Algo más (si quieres)',
  reportar: 'Reportar',

  // ComunidadVotar.tsx
  votaQueSigue: 'Vota qué sigue',
  unVoto: 'Un voto por persona. Puedes cambiarlo cuando quieras.',
  metaLista: 'Lista',

  // Escribir.tsx
  noSubio: (archivo: string) => `No se pudo subir ${archivo}.`,
  laCaptura: 'la captura',
  sueltaImagenes: 'Aquí solo se sueltan imágenes; un video, elígelo de «Mis videos».',
  tituloCampo: 'Título',
  subiendoVideo: 'Subiendo sus primeros 5 segundos…',
  loQueEntendi: 'Lo que entendí',
  descartar: 'Descartar',
  usarTexto: 'Usar este texto',
  paraAfinarlo: 'Para afinarlo, toca una pregunta, contéstala en tu texto y vuelve a pedir ayuda:',
  agregarCapturas: 'Agregar capturas (también puedes pegarlas o soltarlas)',
  sueltala: 'Suéltala aquí',
  captura: 'Captura',
  primerosSegundos: 'Los primeros 5 segundos de un video que hiciste con Hermit',
  video: 'Video',
  ayudaDelHilo: (agente: string) =>
    `${agente} lee lo que pasaba en el hilo y lo que escribiste, y te propone cómo decirlo`,
  ayudaSinHilo: (agente: string) => `Escribe aunque sea a medias: ${agente} te propone cómo decirlo`,
  pensando: (agente: string) => `${agente} está pensando…`,
  ayudame: 'Ayúdame a decirlo',
  /** `accion`: lo que dice el botón. */
  pista: (accion: string) => `Enter para ${accion.toLowerCase()} · Mayús+Enter, otra línea`,
  eligeVideo: 'Elige un video',
  tusVideos: 'Tus videos',
  notaVideos: 'Se suben sus primeros 5 segundos. Para enseñarlo entero, pega su enlace en el texto.',
  sinVideos: 'Aún no terminas ningún video con Hermit.'
}
