import { plural } from '../../../shared/textos/diccionarios.ts'

const lista = (nombres: readonly string[]) => nombres.map((n) => `«${n}»`).join(', ')

export const es = {
  // server/recortes.ts y las rutas de server/recortes/
  sinClips: 'Ese proyecto no tiene clips.',
  hiloSinClips: 'Ese hilo no tiene clips para recortar.',
  fueraDeTusPiezas: 'Fuera de las carpetas de tus piezas',
  noSeExporta: 'No se está exportando este video.',
  formatoDeSoloAudio: 'Solo el audio sale en WAV o M4A: `soloAudio` es «wav» o «m4a».',
  sinClipsParaRecortar: 'Ese proyecto no tiene clips para recortar.',
  audioNoPermitido: (src: string) => `Ruta de audio no permitida: ${src}`,
  edicionCambio: 'La edición cambió mientras tanto.',
  // server/recortes/peticion.ts
  variosVideos: (cuantos: number, nombres: readonly string[]) =>
    `Este proyecto tiene ${cuantos} videos: di cuál en \`video\`. Son ${lista(nombres)}.`,
  sinEseVideo: (pedido: string, nombres: readonly string[]) =>
    `Este proyecto no tiene un video «${pedido}». Tiene ${lista(nombres)}.`,
  videoSobra: (pedido: string) => `Este proyecto no tiene varios videos: «${pedido}» sobra en \`video\`.`,
  // server/recortes/fuentes.ts
  faltaLaCopia:
    'Falta la copia de este clip sin sus textos, y sobre el MP4 terminado saldrían dos veces. Pídele al agente que lo vuelva a hacer.',
  // server/recortes/medios.ts
  rutaInvalida: 'Ruta inválida',
  fueraDelProyecto: 'Fuera del proyecto',
  // server/recortes/rutas-hilo.ts
  cardSinVideos: 'Esa card no hace videos.',
  cardDelCreador: 'Esa card es solo del creador de Hermit.',
  videoManual: 'Video manual',
  videoSinClips: 'Ese video no tiene clips para recortar.',
  fueraDeSuEstilo: 'Ese proyecto no está en la carpeta de su estilo.',

  // server/recortes/exportar.ts: por qué no empieza
  nadaQueExportar: 'Ese proyecto no tiene clips o video para exportar.',
  agenteEnSuCarpeta: 'Un agente trabaja en su carpeta. Espera a que termine.',
  sinUnir: 'No encuentro unir.py en las skills.',
  estiloDesconocido: 'No sé de qué estilo es este video.',
  sinEseAudio: (id: string) => `No hay un audio «${id}» en la línea de tiempo.`,
  yaSeExporta: 'Ya se está exportando este video.',
  regenerandoVoz: 'Se está regenerando una línea de voz: exporta cuando termine.',
  // server/recortes/exportar.ts: por dónde va. Se guardan con el proyecto
  iniciando: 'Iniciando',
  preparandoExport: 'Preparando exportación',
  analizandoClips: 'Analizando clips',
  renderizandoVideo: 'Renderizando video',
  rearmandoVideo: 'Armando el video',
  completado: 'Completado',
  cancelado: 'Cancelado',
  // Lo que dice unir.py mientras exporta (`de-python.ts`)
  leyendoClips: 'Leyendo clips',
  leyendoClipsYVoz: 'Leyendo clips y transcripción',
  midiendoClips: (n: number, total: number) => `Midiendo clips ${n}/${total}`,
  generandoVoces: (n: number, total: number) => `Generando voces ${n}/${total}`,
  analizandoClip: (n: number, total: number) => `Analizando clip ${n}/${total}`,
  preparandoMontaje: 'Preparando montaje',
  preparandoTextos: 'Preparando subtítulos y textos',
  renderizandoTextos: 'Renderizando subtítulos y textos',
  componiendoTramos: (n: number, total: number) => `Componiendo y codificando ${n} de ${total} tramos`,
  componiendo: 'Componiendo y codificando video',
  mezclandoAudio: 'Mezclando el audio',
  guardandoMp4: 'Guardando el MP4',
  // Por qué no salió, si unir.py lo dijo (`de-python.ts`)
  audioNoSuena: 'Ese audio no suena: quítale el silencio o súbele el volumen.',
  nadaSuena: 'No suena nada: añade música o una voz, o sube el volumen.',
  ffmpegParado: 'FFmpeg se quedó parado y el export no pudo acabar. Exporta otra vez; si se repite, actualiza FFmpeg.',

  // server/recortes/declaracion.ts: las pistas que declara un estilo
  pistaVoz: 'Voz',
  pistaMusica: 'Música',
  pistaEfecto: 'Efecto',

  // server/recortes/portada.ts y rutas-portada.ts
  nodeSalio: (codigo: string) => `Node salió con ${codigo}`,
  portadaMientrasExporta: 'Se está exportando el video: cambia la portada cuando termine.',
  imagenNoAbre: 'No pude abrir esa imagen: usa un PNG, un JPG o un WebP.',
  portadaDeAntesAbierta: 'No pude mandar la portada de antes a la Papelera: puede que otro programa la tenga abierta.',
  portadaAbierta: 'No pude mandar la portada a la Papelera: puede que otro programa la tenga abierta.',
  sinCambioDePortada: 'No hay un cambio de portada que deshacer.',
  portadaCambioDespues: 'La portada cambió después: ese cambio ya no se puede deshacer.',
  portadaSinTitulo: 'Escribe el título de la portada.',
  sinClipsParaCuadro: 'Este video no tiene clips de donde sacar un cuadro.',
  cuadroNoSale: 'No pude sacar ese cuadro del video.',
  portadaNoSale: (porque: string) => `No pude dibujar la portada: ${porque}`,
  portadaSinImagen: 'No pude dibujar la portada: el navegador no dejó la imagen.',
  faltaElSegundo: 'Falta el segundo del cuadro.',
  sinCuadroAhi: 'No hay un cuadro en ese segundo.',
  portadaSinLetra: 'La portada no tiene letra propia.',
  sinPortada: 'El proyecto aún no tiene portada.',
  imagenMuyGrande: 'Sube una imagen de menos de 40 MB.',

  // server/recortes/voz.ts y rutas-voz.ts
  sinVoz: 'Este video no tiene voz generada.',
  faltanVoces: 'Faltan las voces.',
  vozFueraDelElenco: (quien: string) => `La voz de «${quien}» tiene que ser una del elenco.`,
  sinPersonajesNuevos: 'Desde el Editor no se añaden personajes.',
  mismasLineas: (escena: string, cuantas: number) =>
    `«${escena}» tiene que seguir con ${cuantas} ${plural(cuantas, 'línea', 'líneas')}.`,
  noEstaEnElElenco: (quien: string) => `«${quien}» no está en el elenco.`,
  lineaVacia: 'El texto de una línea no puede quedar vacío.',
  esaEscenaSinVoz: 'Esa escena no tiene voz generada.',
  // server/recortes/regenerar.ts
  vozMientrasExporta: 'Se está exportando el video: regenera la línea cuando termine.',
  yaSeRegenera: 'Ya se está regenerando una línea de este video.',
  escenaSinVoz: (escena: string) => `La escena «${escena}» no tiene voz generada.`,
  sinEsaLinea: (escena: string, linea: string) => `«${escena}» no tiene la línea ${linea}.`,
  sinVozTts: 'No encuentro voz_tts.py en las skills.',
  empezandoLinea: 'Empezando',
  lineaNoArranca: (porque: string) => `No pude regenerar la línea: ${porque}`,
  lineaNoSale: (codigo: number) => `No pude regenerar la línea (código ${codigo}).`,
  // Lo que dice voz_tts.py (`de-python.ts`)
  generandoLinea: 'Generando la línea',
  armandoVoz: 'Armando la voz de la escena',
  lineaLista: 'Listo',
  vozFallo: (porque: string) => `Voz TTS: ${porque} (4 intentos; si es la cuota del día de AI Studio, mañana sale)`,
  escenaSinLinea: (escena: string, linea: number, tiene: number) =>
    `${escena}: no tiene la línea ${linea} (tiene ${tiene}).`,
  escenaSinClip: (escena: string, clip: string) => `${escena}: no está ${clip}.`,
  personajeSinVoz: (escena: string, quien: string, hay: string) =>
    `${escena}: «${quien}» no tiene una voz elegida (la tienen: ${hay}).`,

  // server/recortes/rutas-subtitulos.ts
  hiloEditando: 'El hilo está editando el video ahora mismo.',
  nadaQueTranscribir: 'No encontré video o clips para transcribir.',
  transcribirFallo: (codigo: number) => `Error al transcribir (código ${codigo})`,
  transcribirRespuesta: (porque: string) => `Respuesta inválida al transcribir: ${porque}`,
  nadieHabla: 'No se detectó voz audible para subtitular.',
  // Lo que dice subtitular.py (`de-python.ts`)
  sinAudioQueTranscribir: 'No encontré video o clips con audio para transcribir.',

  // server/subtitulos.ts
  videoIlegible: 'No pude leer el video: ¿es un archivo de video?',
  archivoSinImagen: 'El archivo no tiene imagen.',
  grabarFallo: (porque: string) => `FFmpeg no pudo grabarlos: ${porque}`,
  faltaTranscriptor: 'Falta el transcriptor de Hermit: descárgalo en Opciones → Requisitos («Python de Hermit»).',
  noSeTranscribio: 'No se pudo transcribir.',
  nadieHablaEnElVideo: 'No se oye a nadie hablar en el video.',
  sinVideo: 'No existe ese video.',
  otroSubtitulando: 'Ya se están poniendo subtítulos a otro video. Espera a que terminen.',
  subtitulando: 'Se están poniendo subtítulos a un video. Espera a que terminen.',
  empezandoSubtitulos: 'Empezando…',
  transcribiendoVoz: 'Transcribiendo la voz en tu computadora…',
  grabandoSubtitulos: 'Grabando los subtítulos en el video…',
  // Lo que dice palabras.py mientras transcribe (`de-python.ts`). `unidad`: «s» o «min»
  transcriboVoz: (largo: string) => `Transcribo ${largo} de voz.`,
  transcriboVozEn: (largo: string, cuanto: number, unidad: string) =>
    `Transcribo ${largo} de voz; en este equipo, unos ${cuanto} ${unidad}.`,
  transcribiendo: (parte: number, faltan: number, unidad: string) =>
    `Transcribiendo: ${parte} % (faltan unos ${faltan} ${unidad}).`,
  bajandoIngles: (mb: number) => `Bajo una sola vez lo que mide cuándo se dice cada palabra en inglés (${mb} MB).`,
  inglesSinBajar: 'No se pudo bajar lo que mide las palabras en inglés: esta vez sus tiempos van con menos precisión.',
  esperandoTurno: 'Esperando: otro video está transcribiendo.',
  videoSinSonido: 'No pude sacar el sonido del video: ¿tiene audio?',
  sinPython: (carpeta: string) => `No encontré el Python de Hermit en ${carpeta}`,

  // server/biblioteca-medios.ts y server/recortes/rutas-medios.ts
  formatoDeAudio: 'Formato de audio no admitido.',
  formatoDeImagen: 'Formato de imagen no admitido.',
  sinSonido: 'Ese sonido no está.',
  medioNoVale:
    'Sube un video (.mp4, .mov, .webm), una foto (.png, .jpg, .webp) o un audio (.mp3, .wav, .m4a, .ogg, .aac, .flac) de verdad, de menos de 100 MB.',
  // server/recortes/rutas-medios.ts y exportar.ts: una foto o un clip en lugar de uno del estilo
  materialNoVale: 'Pon una foto (.png, .jpg, .webp) o un video (.mp4, .mov, .webm) de verdad, de menos de 100 MB.',
  faltaMaterial: (nombres: string) =>
    `Falta un archivo que pusiste en el video: ${nombres}. Elige otro en el Editor o restaura el del estilo.`,
  sinEsaImagen: 'Esa imagen ya no está en «Mis imágenes».',
  sinEseMedio: 'Ese medio ya no está en la biblioteca.',
  gruposDeSonido: {
    golpes: 'Golpes e impactos',
    transiciones: 'Transiciones',
    clics: 'Clics e interfaz',
    glitch: 'Glitch',
    cierres: 'Cierres y logros',
    objetos: 'Objetos',
    ambientes: 'Ambientes',
    otros: 'Otros'
  },
  /** Por cómo empieza el archivo del sonido. */
  sonidos: {
    impact: 'Impacto',
    hit: 'Golpe seco',
    golpe: 'Golpe',
    subboom: 'Sub boom',
    explosion: 'Explosión',
    sub: 'Grave',
    subtone: 'Tono grave',
    boom_profundo: 'Boom profundo',
    impacto_madera: 'Impacto de madera',
    whoosh: 'Barrido',
    swish: 'Silbido',
    riser: 'Subida',
    sweepdown: 'Bajada',
    deslize: 'Deslizar',
    entra: 'Entrada',
    sale: 'Salida',
    whoosh_aire: 'Barrido de aire',
    whoosh_corto: 'Barrido corto',
    whoosh_rapido: 'Barrido rápido',
    click: 'Clic',
    clicktrain: 'Ráfaga de clics',
    tick: 'Tic',
    bleep: 'Pitido',
    pop: 'Pop',
    ok: 'Confirmar',
    burbuja: 'Burbuja',
    mini: 'Toque',
    enchufe: 'Enchufe',
    obturador: 'Obturador',
    reloj: 'Reloj',
    click_suave: 'Clic suave',
    interruptor: 'Interruptor',
    pop_entrada: 'Pop de entrada',
    pop_gota: 'Gota',
    tick_cuenta: 'Tic de cuenta',
    ui_abrir: 'Abrir',
    ui_activar: 'Activar',
    ui_cerrar: 'Cerrar',
    ui_confirmar: 'Confirmar',
    glitch: 'Glitch',
    outro: 'Cierre',
    cierre: 'Cierre suave',
    logro: 'Logro',
    campana: 'Campana',
    remate_exito: 'Éxito',
    remate_gong: 'Gong',
    cristal: 'Cristal',
    papel: 'Papel',
    pagina: 'Página',
    brillo_cristal: 'Brillo de cristal',
    pagina_pasar: 'Pasar página',
    corte: 'Corte de metal',
    moneda: 'Moneda',
    latido: 'Latido',
    retumba: 'Retumbo',
    tac: 'Toc',
    trueno: 'Trueno',
    derrumbe: 'Derrumbe',
    silba: 'Silbo de aire',
    crac: 'Crujido seco',
    cruje: 'Crujido',
    metal: 'Metal',
    latigazo: 'Latigazo',
    freno: 'Freno',
    zumba: 'Zumbido',
    gira: 'Giro',
    desliza: 'Roce',
    estira: 'Goma que se estira',
    traqueteo: 'Traqueteo',
    timbre: 'Timbre',
    viento: 'Viento',
    tormenta: 'Tormenta',
    hueco: 'Aire en un pozo',
    ciudad: 'Ciudad',
    motor: 'Motor',
    temblor: 'Temblor'
  },
  // server/video-de-imagen.ts
  pistaNoVale: 'Sube un audio de verdad (.mp3, .wav, .m4a, .ogg, .aac o .flac), de menos de 100 MB.',

  // server/recortes/usar-en-video.ts y enviadas.ts
  imagen: 'Imagen',
  imagenNoEsta: 'Esa imagen ya no está en tu biblioteca.',
  imagenPesada: 'Esa imagen pesa más de 100 MB.',
  imagenDanada: 'Esa imagen está dañada: no se puede usar en un video.',
  videoNoSeAbre: 'Ese video ya no está o no se abre en el Editor.',
  imagenNoEnviada: 'Esa imagen ya no está en este video.',

  // server/motor.ts y server/motor-pagina.jsx
  noExiste: 'No existe',
  ffmpegSalio: (codigo: string) => `ffmpeg salió con ${codigo}`,
  sinArmar: 'Aún no está armado',
  enVivo: 'Hermit · en vivo',
  sinRegisterRoot: 'El proyecto no llama a registerRoot.',
  sinComposicion: 'El proyecto no registra ningún video (<Composition>).',
  // server/proxies.ts
  sinProxy: 'Ese proxy no existe.',
  // server/tiras.ts
  sinHoja: 'Esa hoja no existe.',
  hojaPendiente: 'Esa hoja aún no está.',
  // server/sonido-reves.ts
  sinTramo: 'Ese tramo no existe.',
  velocidadFuera: 'La velocidad va de 0,25 a 4.',
  bloqueLargo: (segundos: number) => `Un bloque dura ${segundos} s como mucho.`,
  archivoSinSonido: 'Ese archivo no tiene sonido.',
  sonidoIlegible: 'FFmpeg no pudo leer ese sonido.'
}
