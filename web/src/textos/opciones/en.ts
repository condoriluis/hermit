import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const cifra = (n: number) => n.toLocaleString('en')

export const en: Textos<typeof es> = {
  volver: '← Back',
  titulo: 'Settings',
  seccionesDe: 'Sections',
  secciones: {
    redes: 'Social media',
    agentes: 'Agents',
    voz: 'Voice',
    flow: 'Google Flow',
    musica: 'Music',
    articulos: 'Articles',
    llaves: 'API keys',
    dictado: 'Dictation',
    radar: 'Radar',
    avisos: 'Notifications',
    equipo: 'Computer',
    herramientas: 'Tools',
    apoyo: 'Support',
    ayuda: 'Help'
  },
  redes: {
    intro: 'Where your videos go out. Hermit schedules them on each platform and lets you know if something fails.',
    programar: 'Schedule videos',
    programarAyuda: 'Review and schedule the ones left, from every style',
    nota: 'Vertical videos go to TikTok, Instagram, and YouTube Shorts; long ones, to your YouTube channel. Hermit has to stay open while it uploads to TikTok and YouTube; Instagram and YouTube publish even if the computer is off.'
  },
  notas: {
    agentes:
      'Each agent downloads the first time you choose it. Claude needs a paid plan or an API key; ChatGPT and OpenCode have a free tier with limits. The others use their own account or key.',
    voz: 'When you ask for a video, you choose under “Voice” whether you send it yourself or the agent generates it with one of these. The Google session lives in a separate profile of Hermit’s browser that no agent uses; the keys, in your user account on this computer.',
    flow: 'Agents generate images and videos with your Google accounts: the one for Voice and the ones you add here, up to 50. Images (in Gemini or Flow) are free; videos use Flow credits, and if one account runs out, Hermit continues with another. Only add accounts that are yours: Google can limit or block accounts that are overused.',
    articulos:
      'The “Blog article” card writes and publishes on the blog you connect here: it only asks for the address and the key. The keys stay in your user account on this computer, not in the app.',
    dictado:
      'How much Deepgram is used with the billing service’s keys: what each person dictates per day and the balance left on each key.',
    radar:
      'El Diff does its research here first: the radar reads these sources every 5 minutes and saves their news, so every newscast goes out with the latest.',
    apoyo:
      'Hermit is free. Support is optional and billed through PayPal; if you cancel, what you already paid for stays valid until its date.'
  },
  ayuda: {
    bienvenida: 'The welcome tour',
    bienvenidaDetalle: 'What Hermit does, what your computer needs, and how a video comes together, step by step.',
    verBienvenida: 'See the welcome tour',
    novedades: 'What’s new',
    novedadesDetalle: 'What the latest version brought, step by step and in motion.',
    verNovedades: 'See what’s new'
  },
  llaves: {
    youtube: {
      para: 'Optional. In Ideas, the date and comments of every outlier, in seconds',
      ayuda:
        'It’s free: in <cloud>Google Cloud</cloud>, turn on “YouTube Data API v3” and create a key under Credentials. Without it, Ideas only gets the dates of the 30 best outliers, one by one. To upload videos, connect your channel in Social media → YouTube; this key only reads.'
    },
    meta: {
      para: 'Optional. In Ideas, Reels from other accounts and your own, with their views',
      ayuda:
        'It’s a Meta API token, different from the one that publishes:<br/>1. Link a Facebook Page to your Instagram account, which has to be professional (in Instagram: Edit profile → Page).<br/>2. In <apps>developers.facebook.com</apps>, in your Meta app, add “Facebook Login”.<br/>3. In the <explorador>Graph API Explorer</explorador>, choose your app, check instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement, and business_management, and click “Generate Access Token”.<br/>4. Extend it to 60 days in the <depurador>token debugger</depurador> (“Extend Access Token”) and paste it here.<br/>'
    }
  },
  llave: {
    caduco: (dia) => `The token expired on ${dia}. Generate another one and paste it with “Change key”.`,
    caduca: (dia) => `The token expires on ${dia}. Generate another one and paste it with “Change key”.`,
    titulo: 'Key',
    cambiar: 'Change key',
    ver: 'View your keys ↗',
    anadir: 'Add key',
    pega: 'Paste your key',
    probando: 'Testing…',
    dondeQueda: 'It’s saved in your user account on this computer, not in the app.'
  },
  mirando: 'Checking…',
  avisos: {
    prueba: 'This is how Hermit notifies you',
    pruebaCuerpo: 'When a thread finishes while you’re looking at something else.',
    titulo: 'When a thread finishes or there’s an announcement',
    detalle: 'Lets you know if you’re busy with something else; the notification opens the thread or the announcement.',
    bloqueadas: 'Blocked in Edge',
    notificacion: 'Notification',
    sonido: 'Sound',
    permiso:
      'Edge isn’t letting Hermit notify you. To allow it, type <mono>edge://settings/content/notifications</mono> in an Edge window, add <sitio/> under “Allow” (or remove it from “Block”), and come back here.',
    noSalio: (app) =>
      `Didn’t show up? Check that Windows lets ${app} send notifications (Settings → System → Notifications) and that “Do not disturb” is off.`
  },
  requisitos: {
    falta: 'Some things still need to be downloaded',
    faltaDetalle: 'Video styles use them to assemble, transcribe, and review. It can take a few minutes.',
    descargarTodo: 'Download everything missing',
    titulo: 'Video tools',
    todoListo: 'All set',
    ver: 'View',
    descargar: 'Download',
    listo: 'Ready',
    opcional: 'Optional',
    descargando: 'Downloading…',
    enEspera: 'Waiting',
    noEsta: 'Missing'
  },
  equipo: {
    titulo: 'Your computer',
    medirOtraVez: 'Measure again',
    mirando: 'Checking your computer…',
    segundos: (n) => `about ${n} s`,
    minutos: (n) => `about ${n} min`,
    horas: (h) => `about ${h} h`,
    horasYMinutos: (h, min) => `about ${h} h ${min} min`,
    codificadores: {
      h264_nvenc: 'your NVIDIA card',
      h264_qsv: 'Intel Quick Sync',
      h264_videotoolbox: 'Apple’s VideoToolbox',
      h264_mf: 'Windows video acceleration'
    },
    whisperTarjeta: 'With Whisper, on your NVIDIA card',
    whisperProcesador: 'With Whisper, on the processor (slow)',
    parakeet: 'With Parakeet, on the processor',
    parakeetSolo: 'With Parakeet, on the processor (without fine-tuning the timing)',
    porQue:
      'Your computer doesn’t have an NVIDIA card that can handle Whisper, so right now it transcribes your voice on the processor, slowly. Parakeet does it about five times faster, with the same timing for each word. It downloads once (about 670 MB), and you can keep working in the meantime.',
    acelerandoEquipo: 'Speeding up your computer…',
    ultimaFallo: (error) => `The last attempt failed: ${error}`,
    masRapido: 'Transcribe your voice about five times faster',
    acelerarHermit: '↑ Speed up Hermit on your computer',
    preguntaAcelerar: 'Speed up Hermit on your computer?',
    acelerar: 'Speed up',
    acelerando: 'Speeding up…',
    faltaPython: 'Hermit’s Python is missing: download it in Video tools.',
    midiendo: 'Measuring how long it takes here… (about 30 s)',
    vozTarda: (cuanto) => `10 min of voice is transcribed in ${cuanto}.`,
    sinMedir: (error) => `Couldn’t measure it: ${error}`,
    vozSinMedir: 'It’s measured the first time you transcribe a voice.',
    procesador: 'Processor',
    hilos: (n) => `${n} ${plural(n, 'thread', 'threads')}`,
    memoria: (gb) => `${gb} GB of memory`,
    tuVoz: 'Your voice',
    vozIngles: 'Voice in English',
    vozInglesLista: (mb) => `Ready to time each English word (${mb} MB).`,
    vozInglesSeBaja: (mb) => `What times each word downloads by itself with your first video in English (${mb} MB).`,
    render: 'Rendering',
    sinTarjeta: '3D is drawn without your video card, in software, and it’s very slow: update the card’s driver.',
    renderTarda: (cuanto) => `One minute of video takes ${cuanto}.`,
    renderSinMedir: 'It’s measured with the first video you finish.',
    exportaProcesador: 'Video is exported by the processor.',
    exportaPor: (quien) => `Video is exported by ${quien}.`,
    exportaMasRapido: (quien, veces) => `Video is exported by ${quien}, ${veces}× faster than the processor.`,
    aLaVez: (n) => (n === 1 ? 'One video at a time' : `${n} videos at a time`),
    aLaVezDetalle: 'In a batch: one for every 3 processor threads and every 4 GB of memory.',
    memoriaLimite: 'Memory almost full',
    memoriaJusta: 'Memory running low',
    limite: (mb) =>
      `About ${cifra(mb)} MB free: new videos wait in the queue until usage drops. The ones already running aren’t interrupted.`,
    limiteConAgentes: (mb, gb) =>
      `About ${cifra(mb)} MB free: new videos wait in the queue until usage drops. The ones already running aren’t interrupted, and the agents are using about ${gb} GB.`,
    justa: (mb) => `About ${cifra(mb)} MB free: Hermit is being careful and won’t open extra videos.`,
    nota: 'Hermit decides on its own how to work on this computer. The times come from what it has already done here, and the scripts use them to tell you how long is left.'
  },
  apoyo: {
    recordatorio: 'Support Hermit',
    esGratis: 'Hermit is free',
    porQue:
      'It’s made by just one person. If it’s useful to you, <b>support it monthly</b>: supporters get new things first and decide what comes out next. See what’s coming at myhermit.vercel.app.',
    apoyar: 'Support',
    yaApoyo: 'I already support Hermit',
    luego: 'Remind me later',
    planes: {
      gratis: 'Free for life',
      mensual: 'Monthly support',
      anual: 'Annual support',
      ninguno: 'No support'
    },
    fundador: (plan) => `${plan} · Founder`,
    deLasPrimeras: 'One of the first people: you don’t get the reminder',
    sinAcceso: 'No access',
    conCuenta: 'You have your free community account',
    siTeSirve: 'Hermit is free: if it’s useful to you, support it',
    alMes: (monto) => `${monto} a month`,
    alAnio: (monto) => `${monto} a year`,
    activo: 'Active',
    proximoCobro: (pago, fecha) => `${pago} · next charge on ${fecha}`,
    pagadoHasta: (fecha) => `Paid until ${fecha} · doesn’t renew on its own`,
    cancelado: (fecha) => `Canceled: valid until ${fecha}`,
    canceladoConFolio: (fecha, folio) => `Canceled: valid until ${fecha} · reference ${folio}`,
    termino: 'Ended',
    renovar: 'Renew',
    copiada: 'Copied',
    tuClaveSirve: 'Your key: use it to sign in from another computer (two at a time).',
    terminos: 'Terms and conditions',
    privacidad: 'Privacy notice',
    cancelar: 'Cancel support',
    preguntaCancelar: 'Cancel your support?',
    alCancelar: (fecha) =>
      `We stop charging you right now, with no penalty. Hermit is still free; what you already paid for is valid until ${fecha}. We’ll give you a cancellation reference.`
  },
  clave: {
    titulo: 'Enter your key',
    llego:
      '<b>It was emailed to you</b> when you supported Hermit at myhermit.vercel.app, in “Your Hermit key” (if you don’t see it, check spam or promotions).',
    seQuedaTuCuenta: 'Your community account stays: it’s the same one, with your email.',
    tuClave: 'Your key',
    sirveEnDos: 'It works on two computers at a time. If you already use it on another one, it’s also in its Settings.',
    revisando: 'Checking…',
    usar: 'Use key',
    volver: 'Back',
    sinConfirmar: 'The payment for that key hasn’t been confirmed yet.',
    yaTermino: 'That support has already ended. You can renew it at myhermit.vercel.app.'
  },
  unirse: {
    titulo: 'Join the community',
    intro:
      'See what people make with Hermit and how, and show your own work. Create your free account with your email: that’s where your key will arrive.',
    correo: 'Your email',
    acepto: 'I’m over 18 and I accept the <terminos>terms and conditions</terminos>.',
    creando: 'Creating…',
    crear: 'Create my account',
    enviada:
      '<b>We sent it to <correo/></b>, in “Your Hermit account” (if you don’t see it, check spam or promotions).',
    privacidad:
      'Your email, your key, and an identifier for this computer are only used for your account, your support, and helping you; never for advertising. It’s all in the <aviso>privacy notice</aviso>.'
  },
  radar: {
    webs: 'Websites',
    cuentasX: 'X accounts',
    tendencias: 'Trends',
    web: 'Website',
    cuentaX: 'X account',
    nombres: {
      'Google IA': 'Google AI',
      'TechCrunch IA': 'TechCrunch AI',
      'The Verge IA': 'The Verge AI',
      'Wired IA': 'Wired AI',
      'Anthropic ingeniería': 'Anthropic Engineering'
    },
    deSiempre: 'AI and technology news',
    tusFuentes: 'Your news sources',
    ninguna: 'No sources: El Diff only searches the web',
    fuentes: (n) => `${cifra(n)} ${plural(n, 'source', 'sources')}`,
    resumen: (fuentes, noticias, cuando) =>
      `${fuentes} · ${cifra(noticias)} ${plural(noticias, 'news item', 'news items')} in 24 h · read ${cuando}`,
    porLeer: (fuentes) => `${fuentes} · first read in a minute`,
    plegar: 'Collapse',
    ver: 'View sources',
    noRespondio: (error) => `Didn’t respond: ${error}`,
    leida: (cuando, noticias) =>
      `Read ${cuando} · ${cifra(noticias)} ${plural(noticias, 'saved news item', 'saved news items')}`,
    seLeePronto: 'It will be read in the next few minutes',
    quitar: (nombre) => `Remove ${nombre}`,
    fallan: (n) => (n === 1 ? 'One didn’t respond on the last read' : `${cifra(n)} didn’t respond on the last read`),
    quitarFallan: (n) => plural(n, 'Remove it', 'Remove them'),
    volver: 'Go back to the defaults',
    preguntaVolver: 'Go back to the default sources?',
    volverAccion: 'Go back',
    alVolver: (n) =>
      n === 1
        ? 'The one you have now is removed, and the AI and technology sources that come with Hermit return. What it already read stays in the radar.'
        : `The ${cifra(n)} you have now are removed, and the AI and technology sources that come with Hermit return. What they already read stays in the radar.`,
    campo: 'A website, an X @account, or a topic: Formula 1, crypto…',
    probando: 'Testing…',
    buscando: 'Searching…',
    buscar: 'Find sources',
    anadir: 'Add',
    noSirve: (nombre, porQue) => `${nombre}: ${porQue}`,
    yaEsta: (nombre) => `${nombre} is already in the radar.`,
    anadida: (nombre, trae) => `Added: ${nombre} · ${trae}. It will be read in the next few minutes.`,
    claudeBusca: (tema) =>
      `Claude is looking for where news about “${tema}” breaks first, and each source is tested: about 20 seconds.`,
    propuestas: (n, tema) =>
      `${cifra(n)} ${plural(n, 'source', 'sources')} for “${tema}”. The ones that responded are checked.`,
    yaEstaCorto: 'Already in the radar',
    anadirMarcadas: (n) => (n > 1 ? `Add these ${n}` : n ? 'Add the checked one' : 'Add'),
    soloEstas: 'Use only these',
    descartar: 'Discard',
    preguntaSolo: 'Use only these sources?',
    alUsarSolo: (n) =>
      `The radar stops reading the ones it has now and reads only ${n === 1 ? 'the one you checked' : `the ${n} you checked`}. What it already read stays, and you can go back to the defaults whenever you want.`
  }
}
