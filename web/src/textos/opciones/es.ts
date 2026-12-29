import { plural } from '../../../../shared/textos/diccionarios.ts'

const cifra = (n: number) => n.toLocaleString('es-419')

export const es = {
  // Opciones.tsx
  volver: '← Volver',
  titulo: 'Opciones',
  seccionesDe: 'Secciones',
  /** Los nombres del menú, y el título de casi todas. */
  secciones: {
    redes: 'Redes',
    agentes: 'Agentes',
    voz: 'Voz',
    flow: 'Google Flow',
    musica: 'Música',
    articulos: 'Artículos',
    llaves: 'Llaves de API',
    dictado: 'Dictado',
    radar: 'Radar',
    avisos: 'Avisos',
    equipo: 'Equipo',
    herramientas: 'Herramientas',
    apoyo: 'Apoyo',
    ayuda: 'Ayuda'
  },
  redes: {
    intro: 'Por donde salen tus videos. Hermit los programa en cada red y te avisa si algo falla.',
    programar: 'Programar videos',
    programarAyuda: 'Revisa y programa los que faltan, de todos los estilos',
    nota: 'Los verticales salen en TikTok, Instagram y YouTube Shorts; los largos, en tu canal de YouTube. Hermit tiene que estar abierto mientras sube a TikTok y a YouTube; Instagram y YouTube publican aunque la computadora esté apagada.'
  },
  notas: {
    agentes:
      'Cada agente se descarga la primera vez que lo eliges. Claude necesita plan de pago o llave de API; ChatGPT y OpenCode tienen nivel gratis con límites. Los demás, la cuenta o la llave de cada uno.',
    voz: 'Al pedir un video eliges en «Voz» si la mandas tú o si el agente la genera con una de estas. La sesión de Google vive en un perfil aparte del navegador de Hermit, que ningún agente usa; las llaves, en tu usuario de esta computadora.',
    flow: 'Los agentes generan imágenes y videos con tus cuentas de Google: la de la Voz y las que agregues aquí, hasta 50. Las imágenes —en Gemini o en Flow— son gratis; los videos gastan créditos de Flow, y si una cuenta se queda sin ellos, Hermit sigue con otra. Agrega solo cuentas tuyas: Google puede limitar o bloquear las que usa de más.',
    articulos:
      'La card «Artículo para tu blog» escribe y publica en el blog que conectes aquí: solo pide la dirección y la llave. Las llaves se quedan en tu usuario de esta computadora, no en la app.',
    dictado:
      'Cuánto se usa Deepgram con las llaves del cobro: lo que dicta cada quien al día y el saldo que queda en cada llave.',
    radar:
      'El Diff investiga aquí primero: el radar lee estas fuentes cada 5 minutos y guarda sus noticias, así cada noticiero sale con lo último.',
    apoyo:
      'Hermit es gratis. El apoyo es opcional y se cobra con PayPal; cancelado, lo ya pagado sigue valiendo hasta su fecha.'
  },
  ayuda: {
    bienvenida: 'La bienvenida',
    bienvenidaDetalle: 'Qué hace Hermit, qué hace falta en tu computadora y cómo va un video, paso a paso.',
    verBienvenida: 'Ver la bienvenida',
    novedades: 'Las novedades',
    novedadesDetalle: 'Lo que trajo la última versión, paso a paso y con movimiento.',
    verNovedades: 'Ver novedades'
  },
  // Opciones.tsx: las llaves de API
  llaves: {
    youtube: {
      para: 'Opcional. En Ideas, la fecha y los comentarios de todos los outliers, en segundos',
      ayuda:
        'Es gratis: en <cloud>Google Cloud</cloud> activa «YouTube Data API v3» y crea una llave en Credenciales. Sin ella, Ideas saca las fechas solo de los 30 mejores outliers, uno por uno. Para subir videos, conecta tu canal en Redes → YouTube; esta llave solo consulta.'
    },
    meta: {
      para: 'Opcional. En Ideas, los Reels de otras cuentas y los tuyos, con sus vistas',
      ayuda:
        'Es un token de la API de Meta, distinto del que publica:<br/>1. Vincula una Página de Facebook a tu cuenta de Instagram, que tiene que ser profesional (en Instagram: Editar perfil → Página).<br/>2. En <apps>developers.facebook.com</apps>, en tu app de Meta, añade «Inicio de sesión con Facebook».<br/>3. En el <explorador>Graph API Explorer</explorador>, elige tu app, marca instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement y business_management, y pulsa «Generate Access Token».<br/>4. Alárgalo a 60 días en el <depurador>depurador de tokens</depurador> («Extend Access Token») y pégalo aquí.<br/>'
    }
  },
  llave: {
    caduco: (dia: string) => `El token caducó el ${dia}. Genera otro y pégalo con «Cambiar de llave».`,
    caduca: (dia: string) => `El token caduca el ${dia}. Genera otro y pégalo con «Cambiar de llave».`,
    titulo: 'Llave',
    cambiar: 'Cambiar de llave',
    ver: 'Ver tus llaves ↗',
    anadir: 'Añadir llave',
    pega: 'Pega tu llave',
    probando: 'Probando…',
    dondeQueda: 'Se guarda en tu usuario de esta computadora, no en la app.'
  },
  mirando: 'Mirando…',
  // OpcionesAvisos.tsx
  avisos: {
    prueba: 'Así avisa Hermit',
    pruebaCuerpo: 'Cuando un hilo termine mientras miras otra cosa.',
    titulo: 'Cuando un hilo termina o hay un anuncio',
    detalle: 'Te avisa si estás en otra cosa; la notificación abre el hilo o el anuncio.',
    bloqueadas: 'Bloqueadas en Edge',
    notificacion: 'Notificación',
    sonido: 'Sonido',
    permiso:
      'Edge no deja avisar a Hermit. Para permitirlo, escribe <mono>edge://settings/content/notifications</mono> en una ventana de Edge, añade <sitio/> en «Permitir» (o quítalo de «No permitir») y vuelve aquí.',
    noSalio: (app: string) =>
      `¿No salió? Mira que Windows deje avisar a ${app} (Configuración → Sistema → Notificaciones) y que «No molestar» esté apagado.`
  },
  // OpcionesRequisitos.tsx
  requisitos: {
    falta: 'Falta descargar algunas cosas',
    faltaDetalle: 'Los estilos de video las usan para armar, transcribir y revisar. Puede tardar unos minutos.',
    descargarTodo: 'Descargar todo lo que falta',
    titulo: 'Herramientas de video',
    todoListo: 'Todo listo',
    ver: 'Ver',
    descargar: 'Descargar',
    /** El estado de cada una. */
    listo: 'Listo',
    opcional: 'Opcional',
    descargando: 'Descargando…',
    enEspera: 'En espera',
    noEsta: 'Falta'
  },
  // Equipo.tsx
  equipo: {
    titulo: 'Tu equipo',
    medirOtraVez: 'Medir otra vez',
    mirando: 'Mirando tu equipo…',
    segundos: (n: number) => `unos ${n} s`,
    minutos: (n: number) => `unos ${n} min`,
    horas: (h: number) => `${plural(h, 'cerca de', 'unas')} ${h} h`,
    horasYMinutos: (h: number, min: number) => `${plural(h, 'cerca de', 'unas')} ${h} h ${min} min`,
    /** Cada encoder de video en palabras, tras «El video se exporta por». */
    codificadores: {
      h264_nvenc: 'tu tarjeta NVIDIA',
      h264_qsv: 'Intel Quick Sync',
      h264_videotoolbox: 'VideoToolbox de Apple',
      h264_mf: 'la aceleración de video de Windows'
    },
    whisperTarjeta: 'Con Whisper, en tu tarjeta NVIDIA',
    whisperProcesador: 'Con Whisper, en el procesador (lento)',
    parakeet: 'Con Parakeet, en el procesador',
    parakeetSolo: 'Con Parakeet, en el procesador (sin afinar los tiempos)',
    porQue:
      'Tu computadora no tiene una tarjeta NVIDIA que aguante Whisper, así que hoy transcribe tu voz en el procesador, lento. Con Parakeet lo hace unas cinco veces más rápido, con el mismo tiempo para cada palabra. Se baja una vez (unos 670 MB) y puedes seguir trabajando mientras.',
    acelerandoEquipo: 'Acelerando tu equipo…',
    ultimaFallo: (error: string) => `La última vez falló: ${error}`,
    masRapido: 'Transcribir tu voz unas cinco veces más rápido',
    acelerarHermit: '↑ Acelerar Hermit en tu equipo',
    preguntaAcelerar: '¿Acelerar Hermit en tu equipo?',
    acelerar: 'Acelerar',
    acelerando: 'Acelerando…',
    faltaPython: 'Falta el Python de Hermit: descárgalo en Herramientas de video.',
    midiendo: 'Midiendo cuánto tarda aquí… (unos 30 s)',
    vozTarda: (cuanto: string) => `10 min de voz se transcriben en ${cuanto}.`,
    sinMedir: (error: string) => `No se pudo medir: ${error}`,
    vozSinMedir: 'Se mide la primera vez que transcribas una voz.',
    procesador: 'Procesador',
    hilos: (n: number) => `${n} ${plural(n, 'hilo', 'hilos')}`,
    memoria: (gb: number) => `${gb} GB de memoria`,
    tuVoz: 'Tu voz',
    vozIngles: 'Voz en inglés',
    vozInglesLista: (mb: number) => `Lista para medir cada palabra en inglés (${mb} MB).`,
    vozInglesSeBaja: (mb: number) => `Lo que mide cada palabra se baja solo con tu primer video en inglés (${mb} MB).`,
    render: 'El render',
    sinTarjeta: 'El 3D se dibuja sin tu tarjeta de video, por software, y va muy lento: actualiza su controlador.',
    renderTarda: (cuanto: string) => `Un minuto de video sale en ${cuanto}.`,
    renderSinMedir: 'Se mide en el primer video que termines.',
    exportaProcesador: 'El video se exporta por el procesador.',
    exportaPor: (quien: string) => `El video se exporta por ${quien}.`,
    exportaMasRapido: (quien: string, veces: number) =>
      `El video se exporta por ${quien}, ${veces}× más rápido que el procesador.`,
    aLaVez: (n: number) => (n === 1 ? 'Un video a la vez' : `${n} videos a la vez`),
    aLaVezDetalle: 'En un lote: uno por cada 3 hilos del procesador y cada 4 GB de memoria.',
    memoriaLimite: 'Memoria al límite',
    memoriaJusta: 'Memoria justa',
    limite: (mb: number) =>
      `Quedan unos ${mb} MB libres: los videos nuevos esperan en cola hasta que baje. Los que ya van no se interrumpen.`,
    limiteConAgentes: (mb: number, gb: number) =>
      `Quedan unos ${mb} MB libres: los videos nuevos esperan en cola hasta que baje. Los que ya van no se interrumpen, y los agentes llevan unos ${gb} GB.`,
    justa: (mb: number) => `Quedan unos ${mb} MB libres: Hermit va con cuidado y no abre videos de más.`,
    nota: 'Hermit elige solo cómo trabajar en esta computadora. Los tiempos salen de lo que ya hizo aquí, y los scripts los usan para decirte cuánto falta.'
  },
  // Licencia.tsx: el recordatorio
  apoyo: {
    recordatorio: 'Apoya a Hermit',
    esGratis: 'Hermit es gratis',
    porQue:
      'A Hermit la hace una sola persona. Si te sirve, <b>apóyala al mes</b>: quien apoya recibe lo nuevo antes y decide qué sale primero. Mira lo que viene en myhermit.vercel.app.',
    apoyar: 'Apoyar',
    yaApoyo: 'Ya apoyo',
    luego: 'Recordarme más tarde',
    // El estado del apoyo, en Opciones
    planes: {
      gratis: 'Gratis de por vida',
      mensual: 'Apoyo mensual',
      anual: 'Apoyo anual',
      ninguno: 'Sin apoyo'
    },
    fundador: (plan: string) => `${plan} · Fundador`,
    deLasPrimeras: 'De las primeras personas: no te sale el recordatorio',
    sinAcceso: 'Sin acceso',
    conCuenta: 'Tienes tu cuenta gratis de la comunidad',
    siTeSirve: 'Hermit es gratis: si te sirve, apóyala',
    alMes: (monto: string) => `${monto} al mes`,
    alAnio: (monto: string) => `${monto} al año`,
    activo: 'Activo',
    proximoCobro: (pago: string, fecha: string) => `${pago} · próximo cobro el ${fecha}`,
    pagadoHasta: (fecha: string) => `Pagado hasta el ${fecha} · no se renueva solo`,
    cancelado: (fecha: string) => `Cancelado: vale hasta el ${fecha}`,
    canceladoConFolio: (fecha: string, folio: string) => `Cancelado: vale hasta el ${fecha} · folio ${folio}`,
    termino: 'Terminó',
    renovar: 'Renovar',
    copiada: 'Copiada',
    tuClaveSirve: 'Tu clave: con ella entras desde otra computadora (dos a la vez).',
    terminos: 'Términos y condiciones',
    privacidad: 'Aviso de privacidad',
    cancelar: 'Cancelar apoyo',
    preguntaCancelar: '¿Cancelar tu apoyo?',
    alCancelar: (fecha: string) =>
      `Dejamos de cobrarte desde ahora, sin penalización. Hermit sigue siendo gratis; lo que ya pagaste vale hasta el ${fecha}. Te damos un folio de la cancelación.`
  },
  // Licencia.tsx: la clave
  clave: {
    titulo: 'Escribe tu clave',
    llego:
      '<b>Te llegó a tu correo</b> al apoyar en myhermit.vercel.app, en «Tu clave de Hermit» (si no lo ves, revisa spam o promociones).',
    seQuedaTuCuenta: 'Tu cuenta de la comunidad se queda: es la misma con tu correo.',
    tuClave: 'Tu clave',
    sirveEnDos: 'Sirve en dos computadoras a la vez. Si ya la usas en otra, también está en sus Opciones.',
    revisando: 'Revisando…',
    usar: 'Usar clave',
    volver: 'Volver',
    sinConfirmar: 'Todavía no se confirma el pago de esa clave.',
    yaTermino: 'Ese apoyo ya terminó. Puedes renovarlo en myhermit.vercel.app.'
  },
  // Licencia.tsx: la cuenta gratis de la comunidad
  unirse: {
    titulo: 'Entra a la comunidad',
    intro:
      'Mira qué hace la gente con Hermit y cómo, y enseña lo tuyo. Crea tu cuenta gratis con tu correo: ahí te llega tu clave.',
    correo: 'Tu correo',
    acepto: 'Soy mayor de 18 años y acepto los <terminos>términos y condiciones</terminos>.',
    creando: 'Creando…',
    crear: 'Crear mi cuenta',
    enviada: '<b>Te la mandamos a <correo/></b>, en «Tu cuenta de Hermit» (si no lo ves, revisa spam o promociones).',
    privacidad:
      'Tu correo, tu clave y un identificador de esta computadora solo sirven para tu cuenta, tu apoyo y darte soporte; nunca para publicidad. Todo en el <aviso>aviso de privacidad</aviso>.'
  },
  // RadarOpciones.tsx
  radar: {
    webs: 'Webs',
    cuentasX: 'Cuentas de X',
    tendencias: 'Tendencias',
    web: 'Web',
    cuentaX: 'Cuenta de X',
    /** Las fuentes de siempre que no se llaman igual en los dos idiomas, por el nombre con que se guardan. */
    nombres: {
      'Google IA': 'Google IA',
      'TechCrunch IA': 'TechCrunch IA',
      'The Verge IA': 'The Verge IA',
      'Wired IA': 'Wired IA',
      'Anthropic ingeniería': 'Anthropic ingeniería'
    },
    deSiempre: 'Noticias de IA y tecnología',
    tusFuentes: 'Tus fuentes de noticias',
    ninguna: 'Ninguna fuente: El Diff solo busca en la web',
    fuentes: (n: number) => `${cifra(n)} ${plural(n, 'fuente', 'fuentes')}`,
    resumen: (fuentes: string, noticias: number, cuando: string) =>
      `${fuentes} · ${cifra(noticias)} ${plural(noticias, 'noticia', 'noticias')} en 24 h · leídas ${cuando}`,
    porLeer: (fuentes: string) => `${fuentes} · se leen por primera vez en un minuto`,
    plegar: 'Plegar',
    ver: 'Ver fuentes',
    noRespondio: (error: string) => `No respondió: ${error}`,
    leida: (cuando: string, noticias: number) =>
      `Leída ${cuando} · ${cifra(noticias)} ${plural(noticias, 'noticia guardada', 'noticias guardadas')}`,
    seLeePronto: 'Se lee en los próximos minutos',
    quitar: (nombre: string) => `Quitar ${nombre}`,
    fallan: (n: number) =>
      n === 1 ? 'Una no respondió en la última lectura' : `${n} no respondieron en la última lectura`,
    quitarFallan: (n: number) => plural(n, 'Quitarla', 'Quitarlas'),
    volver: 'Volver a las de siempre',
    preguntaVolver: '¿Volver a las fuentes de siempre?',
    volverAccion: 'Volver',
    alVolver: (n: number) =>
      `${plural(n, 'Se quita la', `Se quitan las ${n}`)} que tienes ahora y vuelven las de IA y tecnología con que viene Hermit. Lo que ya ${plural(n, 'leyó', 'leyeron')} se queda en el radar.`,
    campo: 'Una web, una @cuenta de X o un tema: Fórmula 1, cripto…',
    probando: 'Probando…',
    buscando: 'Buscando…',
    buscar: 'Buscar fuentes',
    anadir: 'Añadir',
    noSirve: (nombre: string, porQue: string) => `${nombre}: ${porQue}`,
    yaEsta: (nombre: string) => `${nombre} ya está en el radar.`,
    anadida: (nombre: string, trae: string) => `Añadida: ${nombre} · ${trae}. Se lee en los próximos minutos.`,
    claudeBusca: (tema: string) =>
      `Claude busca de dónde salen primero las noticias de «${tema}» y se prueba cada una: unos 20 segundos.`,
    propuestas: (n: number, tema: string) =>
      `${cifra(n)} ${plural(n, 'fuente', 'fuentes')} para «${tema}». Van marcadas las que respondieron.`,
    yaEstaCorto: 'Ya está en el radar',
    anadirMarcadas: (n: number) => (n > 1 ? `Añadir las ${n}` : n ? 'Añadir la marcada' : 'Añadir'),
    soloEstas: 'Usar solo estas',
    descartar: 'Descartar',
    preguntaSolo: '¿Usar solo estas fuentes?',
    alUsarSolo: (n: number) =>
      `El radar deja de leer las que tiene ahora y lee solo ${n === 1 ? 'la que marcaste' : `las ${n} que marcaste`}. Lo que ya leyó se queda, y puedes volver a las de siempre cuando quieras.`
  }
}
