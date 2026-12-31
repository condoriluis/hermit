import { idioma } from '../../../../shared/idioma.ts'
import { plural, sinPunto } from '../../../../shared/textos/diccionarios.ts'

/** YouTube: la conexión en Opciones, el calendario, la revisión de los videos largos y sus recomendaciones. */
export const es = {
  // Youtube.tsx
  jsonGrande: 'El JSON de credenciales es demasiado grande.',
  /** El nombre de su fila en Opciones, junto a la de los Shorts, que sale de Redes.tsx. */
  videosLargos: 'YouTube · videos largos',
  tuCanal: 'Tu canal: aquí se revisan y programan los videos largos; los Shorts salen desde «Mis videos» → Redes',
  conexionYAyuda: 'Conexión y ayuda',
  esperandoGoogle: 'Esperando a Google…',
  sinConectar: 'Sin conectar',
  cambiarCanal: 'Cambiar canal',
  autorizarProgramacion: 'Autorizar programación',
  conectarCanal: 'Conectar canal',
  configurar: 'Configurar',
  tuApp: 'Subes con tu propia app de Google: es gratis y se hace una sola vez.',
  pasoProyecto:
    'En Google Cloud, <proyecto>crea un proyecto</proyecto> (por ejemplo, «Hermit») y <api>activa YouTube Data API v3</api>.',
  pasoApp:
    'En <plataforma>Google Auth Platform</plataforma>, pulsa «Comenzar»: un nombre para la app, tu correo y el público «Externo».',
  pasoPublico:
    'En <publico>Público</publico>, pulsa «Publicar app». Si se queda en «Prueba», Google te pide conectar el canal otra vez cada 7 días.',
  pasoCliente:
    'En <clientes>Clientes</clientes>, crea uno de tipo «App de escritorio», descarga su JSON e impórtalo aquí.',
  pasoConectar:
    'Pulsa «Conectar canal» y elige tu canal. Google avisa «no ha verificado esta app»: es la tuya, así que entra con «Configuración avanzada» → «Ir a…».',
  credenciales: 'Credenciales OAuth de YouTube',
  cambiarJson: 'Cambiar JSON OAuth',
  importarJson: 'Importar JSON OAuth',
  desconectar: 'Desconectar canal',
  continuarEnGoogle: 'Continuar autorización en Google',
  faltaAutorizar:
    'Conectaste el canal para subir. Pulsa «Autorizar programación» para poder aplicar miniaturas y fechas a tus publicaciones.',
  revisar: 'Revisar YouTube',
  revisarUno: (nombre: string) => `Revisar ${nombre} para YouTube`,
  // YoutubeCalendario.tsx
  calendario: 'Calendario de YouTube',
  calendarioSinLeer: (error: string) => `No se pudo leer el calendario de YouTube: ${error}`,
  calendarioSinActualizar: (error: string) => `No se pudo actualizar el calendario: ${error}`,
  hoy: 'hoy',
  salto: 'Hay un salto entre estas fechas',
  videosDelDia: (n: number) =>
    n ? `${n} ${plural(n, 'video programado', 'videos programados')}` : 'sin videos programados',
  videoDelDia: (hora: string, titulo: string, salio: boolean) => `${hora} · ${salio ? 'salió · ' : ''}${titulo}`,
  // Acaba en «;» porque sigue otra frase, en minúscula.
  salieronHoy: (n: number, total: number) =>
    n === total
      ? plural(total, 'hoy ya salió;', `hoy ya salieron los ${total};`)
      : `hoy ${plural(n, 'salió', 'salieron')} ${n} de ${total};`,
  programadosHasta: (n: number, dia: string) =>
    `${n} ${plural(n, 'video programado', 'videos programados')} hasta el <b>${dia}</b>.`,
  sinProgramados: 'sin videos programados.',
  siguiente: (dia: string, hora: string) => `El siguiente va el <hueco>${dia}, a las ${hora}</hueco>.`,
  diaLibre: (dia: string) => `Próximo día libre (desde mañana): <hueco>${dia}</hueco>.`,
  porSubir: (n: number) => `${n} ${plural(n, 'pendiente', 'pendientes')} de subir.`,
  // YoutubeEliminar.tsx
  eliminarAyuda: 'Envía los archivos locales a la Papelera de reciclaje',
  eliminarUno: 'Eliminar del disco',
  eliminarVarios: (n: number) => `Eliminar subidos del disco (${n})`,
  eliminarPregunta: (n: number) => `¿Eliminar ${n} ${plural(n, 'video', 'videos')} del disco?`,
  eliminarAccion: 'Enviar a la Papelera',
  eliminarQue:
    'Se enviarán a la Papelera de reciclaje los archivos de video que ya se subieron a YouTube, incluidos los programados. La publicación de YouTube conserva su miniatura, descripción y fecha.',
  eliminarQueda:
    'Se conservan el guion, las miniaturas y los materiales del proyecto. Los archivos con subidas incompletas o trabajos en curso se quedan.',
  // YoutubeProgramar.tsx: la barra del lote
  lote: (porRevisar: number, programados: number, subiendo: boolean) =>
    `Horizontales · ${porRevisar} por revisar · ${programados} ${plural(programados, 'programado', 'programados')}${subiendo ? ' · Subiendo el lote…' : ''}`,
  buscandoLargos: 'Buscando videos largos…',
  noEliminados: (n: number, motivo: string | undefined) =>
    `${n} ${plural(n, 'no se pudo', 'no se pudieron')} eliminar: ${sinPunto(motivo ?? plural(n, 'sigue pendiente, en uso o tu sistema no lo dejó mover', 'siguen pendientes, en uso o tu sistema no los dejó mover'))}.`,
  revisarYProgramar: (n: number) => `Revisar y programar${n ? ` (${n})` : ''}`,
  // YoutubeProgramar.tsx: la revisión
  modelosCargando: 'Los modelos aún se están cargando. Vuelve a abrir la revisión en unos segundos.',
  faltaTitulo: 'Revisa el título (1–100 caracteres, sin < ni >).',
  faltaDescripcion: 'Revisa la descripción (hasta 5000 bytes, sin < ni >).',
  faltaMiniatura: 'Falta elegir la miniatura actual.',
  faltaRevisar: 'Falta revisar el título y la miniatura.',
  faltaFecha: 'Falta una fecha futura, con al menos dos minutos de margen.',
  encolados: (n: number) =>
    plural(
      n,
      '1 video en cola. Hermit lo sube y YouTube lo publica a su hora.',
      `${n} videos en cola. Hermit los sube de uno en uno y YouTube los publica a su hora.`
    ),
  miniaturaInvalida: 'Elige una miniatura PNG o JPEG de hasta 50 MB.',
  miniaturaSinImportar: 'No se pudo importar la miniatura.',
  noEliminado: (motivo: string | undefined) =>
    `No se eliminó: ${sinPunto(motivo ?? 'el archivo sigue en uso o tu sistema no lo dejó mover')}. Puedes reintentarlo.`,
  revision: 'Revisar y programar YouTube',
  revisionAyuda: (canal: string | undefined) =>
    `${canal ?? 'Prepara tus publicaciones'} · Revisa el título junto a su miniatura antes de programar.`,
  cerrarRevision: 'Cerrar revisión',
  agenteYModelo: 'Agente y modelo para las recomendaciones',
  agenteYModeloDe: 'Agente y modelo para YouTube',
  elegirAgente: 'Elegir agente y modelo…',
  esfuerzo: 'Esfuerzo',
  esfuerzoDe: 'Esfuerzo para YouTube',
  esfuerzos: {
    none: 'Sin razonamiento',
    minimal: 'Mínimo',
    low: 'Bajo',
    medium: 'Medio',
    high: 'Alto',
    xhigh: 'Muy alto',
    max: 'Máximo',
    ultra: 'Máximo'
  },
  eleccionAyuda: 'Tu elección se usa para título, miniatura y descripción, y se recuerda para la próxima vez.',
  sinPermiso:
    'Puedes guardar la revisión. Para programar, <opciones>vuelve a conectar YouTube en Opciones → Redes</opciones> y concede el permiso de editar las publicaciones.',
  buscar: 'Buscar',
  buscarVideos: 'Buscar videos para YouTube',
  buscarEjemplo: 'Título o estilo…',
  ver: 'Ver',
  filtrar: 'Filtrar publicaciones',
  filtros: {
    todos: 'Todos',
    pendientes: 'Pendientes',
    revisados: 'Revisados',
    programados: 'Programados',
    errores: 'Fallaron'
  },
  seleccionarPendientes: (n: number) => `Seleccionar pendientes (${n})`,
  quitarSeleccion: 'Quitar selección',
  primeraPublicacion: 'Primera publicación',
  ritmo: 'Ritmo',
  ritmoDe: 'Ritmo de publicación',
  tuRitmo: (resumen: string) => `Tu ritmo${resumen && `: ${resumen}`}`,
  lunMieVie: 'Lunes, miércoles y viernes',
  fechasAMano: 'Fechas a mano',
  asignarFechas: 'Asignar fechas a la selección',
  horaLocal: (zona: string) => `Hora local · ${zona}`,
  leyendoVideos: 'Leyendo los videos y sus propuestas…',
  nadaConFiltro: 'No hay videos con este filtro.',
  sinLargos: 'No hay videos largos terminados en esta selección.',
  listos: (n: number, total: number) => `${n} de ${total} seleccionados listos`,
  pie: (sinGuardar: boolean) =>
    `${sinGuardar ? 'Cambios sin guardar.' : 'Puedes cerrar y continuar la revisión después.'} Los videos se suben privados y se publican en las fechas elegidas.`,
  guardarYCerrar: 'Guardar y cerrar',
  programar: (n: number) => `Programar ${n} ${plural(n, 'video', 'videos')}`,
  cerrarVista: 'Cerrar vista',
  miniaturaCompleta: 'Miniatura completa',
  // YoutubeProgramar.tsx: cada video
  seleccionar: (titulo: string) => `Seleccionar ${titulo}`,
  verMiniatura: 'Ver la miniatura en grande',
  miniaturaDe: (titulo: string) => `Miniatura de ${titulo}`,
  sinMiniatura: 'Sin miniatura elegida',
  tituloPendiente: 'Título pendiente',
  importando: 'Importando…',
  importarMiniatura: 'Importar miniatura',
  verVideo: 'Ver video',
  miniaturaPara: (titulo: string) => `Miniatura para ${titulo}`,
  elegirMiniatura: 'Elegir miniatura…',
  titulo: 'Título',
  tituloDe: (titulo: string) => `Título de ${titulo}`,
  alternativas: (n: number) => `Alternativas de título (${n})`,
  descripcion: 'Descripción',
  descripcionDe: (titulo: string) => `Descripción de ${titulo}`,
  propuestaOriginal: 'Propuesta original de título y miniatura',
  infantil: 'Creado para niños',
  sintetico: 'Material sintético que parece real',
  publicacion: 'Publicación',
  fechaDe: (titulo: string) => `Fecha de ${titulo}`,
  revisados: 'Título y miniatura revisados',
  programado: (fecha: string) => `Programado · ${fecha}`,
  enCola: 'En cola',
  subiendo: (porciento: number) => `Subiendo · ${porciento} %`,
  preparando: 'Aplicando miniatura y fecha…',
  fallo: 'Falló · Puedes reintentar',
  subidoSinFecha: 'Subido · Sin fecha',
  revisado: 'Revisado',
  porRevisar: 'Pendiente de revisión',
  avanceDe: (titulo: string) => `Avance de ${titulo}`,
  formatoDesconocido: 'No se pudo leer el formato del video.',
  abrirStudio: 'Abrir en YouTube Studio',
  quitarDeCola: 'Quitar de la cola',
  // YoutubeRecomendaciones.tsx
  avisos: {
    conservados: 'Conservé tus cambios. Puedes aplicar la descripción sugerida con el botón de abajo.',
    rellenada: 'Descripción rellenada. Puedes editarla arriba antes de guardar.',
    aplicada: 'Descripción aplicada. Puedes editarla arriba antes de guardar.'
  },
  recomendacionesPara: (titulo: string) => `Recomendaciones para ${titulo}`,
  recomendarTitulo: 'Recomendar título',
  recomendarMiniatura: 'Recomendar miniatura',
  rellenarDescripcion: 'Rellenar descripción con IA',
  ajustarTema: 'Ajustar tema de búsqueda',
  tema: 'Tema o enfoque (opcional)',
  temaPara: (titulo: string) => `Tema para recomendar ${titulo}`,
  temaEjemplo: 'Se obtiene del guion y del video',
  recomendarAyuda:
    'Título y miniatura se analizan juntos con el guion y referencias de YouTube. Puedes pedir recomendaciones en varios videos: se procesan dos a la vez y los demás quedan en cola. Las sugerencias se guardan para continuar después.',
  faltaAgente: 'Elige el agente y modelo arriba para usar IA.',
  descripcionSugerida: 'Descripción sugerida',
  usarDescripcion: 'Usar esta descripción',
  recomendacionAnterior: 'Recomendación anterior',
  usarTitulo: 'Usar este título',
  miniaturaPropuesta: 'Miniatura propuesta',
  tituloRecomendado: 'Título recomendado',
  otrosTitulos: (n: number) => `Otros títulos (${n})`,
  miniaturaRecomendada: 'Miniatura recomendada · Concepto',
  textoEnImagen: 'Texto en la imagen: <texto/>',
  promptMiniatura: 'Prompt para crear la miniatura',
  propuestaVisual: 'Es una propuesta visual. Para publicarla, crea la imagen e impórtala como miniatura arriba.',
  analisisY: (tema: string) => `Análisis y referencias · ${tema}`,
  ampliarMiniatura: (titulo: string) => `Ampliar miniatura de ${titulo}`,
  referencia: (titulo: string) => `Referencia: ${titulo}`,
  vistas: (n: number) => `${n.toLocaleString(idioma())} ${plural(n, 'vista', 'vistas')}`,
  sobreMediana: (veces: string, videos: number | undefined) =>
    `${veces}× la mediana de ${videos} ${videos === 1 ? 'video' : 'videos'} de su canal`,
  sinComparacion: 'Sin comparación suficiente con su canal',
  conTranscripcion: 'Extracto de transcripción analizado',
  sinTranscripcion: 'Contenido: título y descripción',
  miniaturaVista: 'Miniatura inspeccionada',
  sinVisual: 'Sin análisis visual',
  consultados: (fecha: string) => `Datos consultados el ${fecha}`,
  contenidoYLimites: 'Contenido analizado y límites',
  fotograma: (n: number) => `Fotograma ${n} analizado del video`,
  analisisDel: (fecha: string) =>
    `Análisis del ${sinPunto(fecha)}. Se leen extractos de subtítulos cuando existen; no se ven completos los videos de referencia.`
}
