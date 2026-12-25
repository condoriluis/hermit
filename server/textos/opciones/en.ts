import { idioma } from '../../../shared/idioma.ts'
import { plural, type Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

/** “Pillow, NumPy, and rembg”, sin repetidos. */
const lista = (xs: readonly string[]) => new Intl.ListFormat('en').format(new Set(xs))
const cifra = (n: number) => n.toLocaleString(idioma())

export const en: Textos<typeof es> = {
  faltaRuta: 'The path to open is missing.',
  noExiste: (ruta) => `This doesn’t exist: ${ruta}`,
  fueraDeHermit: 'You can only open what’s in Hermit’s folders.',
  elegidaNoEsCarpeta: (ruta) => `The folder you chose isn’t a folder: ${ruta}`,
  descargasNoEsCarpeta: (ruta) => `The downloads folder isn’t a folder: ${ruta}`,
  sinEscribir: (ruta) => `Hermit can’t write to ${ruta}.`,
  existeYNoEsCarpeta: (ruta) => `${ruta} already exists and isn’t a folder.`,
  carpetaConDatos: (ruta) => `The folder ${ruta} already has data in it. Choose an empty folder.`,
  raizDelDisco: 'Choose a folder, not the root of the disk.',
  dentroDeHermit: 'That folder is inside Hermit. Choose another one.',
  dentroDeLoQueSeMueve: 'That folder is inside what’s about to be moved. Choose another one.',
  sinEspacio: (ruta, necesita, libre) => `Not enough space in ${ruta}: it needs ${necesita} and ${libre} is free.`,
  moviendoYa: 'The downloads are already being moved. Wait for it to finish.',
  moviendo: 'Hermit is moving its downloads. Wait for it to finish.',
  sinChromiumWindows:
    'To sign in with Google you need Chrome, Edge, or Brave: Firefox doesn’t let the session through to Hermit. Install Chrome from google.com/chrome or download it from Hermit’s Tools, and try again.',
  sinChromiumMac:
    'To sign in with Google you need Google Chrome (or Microsoft Edge): Safari doesn’t let the session through to Hermit. Install it from google.com/chrome or download it from Hermit’s Tools, and try again.',
  sinChromiumLinux:
    'Couldn’t find Google Chrome or Microsoft Edge: install one to sign in with Google, or download it from Hermit’s Tools.',
  salioConCodigo: (programa, codigo) => `${programa} exited with code ${codigo}`,
  medirSalio: (codigo) => `medir.py exited with ${codigo}`,
  faltaPythonHermit: 'First you need to download Hermit’s Python (Video tools).',
  midiendo: 'Hermit is measuring your computer. Wait a few seconds.',
  sinConexion: 'Couldn’t connect to Hermit’s billing service. Check your internet connection and try again.',
  cobroRespondio: (status) => `Hermit’s billing service responded with ${status}.`,
  sinSuscripcion: 'There’s no subscription on this computer.',
  llaveRechazada: 'Google didn’t accept that key.',
  llaveRechazadaPor: (motivo) => `Google didn’t accept that key: ${motivo}`,
  googleRespondio: (status) => `Google responded with ${status}.`,
  tokenCaducado: 'Meta didn’t accept that token: it expired or isn’t valid.',
  tokenRechazado: (motivo) => `Meta didn’t accept that token: ${motivo}`,
  metaRespondio: (status) => `Meta responded with ${status}.`,
  tokenSinPagina:
    'The token works, but it can’t see any Facebook Page linked to a professional Instagram account. Link a Page to your Instagram and generate the token with the permissions instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement, and business_management.',
  piezas: {
    ffmpeg: { nombre: 'FFmpeg', para: 'Assembles, measures, and compresses the videos. Every style uses it.' },
    python: { nombre: 'Python', para: 'Runs the scripts of the video styles.' },
    paquetes: {
      nombre: 'Python packages',
      para: (nombres, usos) => `${lista(nombres)}: ${lista(usos)}.`
    },
    navegador: {
      nombre: 'Browser',
      para: 'A Chrome of its own so the agent can open pages and you can sign in with Google (Flow, voice, and social media) on a computer without Chrome or Edge. If you already have one, you don’t need it.',
      aMano: 'Install Google Chrome or Chromium from your software center or google.com/chrome.'
    },
    pythonHermit: {
      nombre: 'Hermit’s Python',
      para: 'The transcriber and yt-dlp, with their models: to download and transcribe the topic’s video and your voice (with an NVIDIA card, Whisper; without one, Parakeet, which is fast on the processor). It downloads once and takes up about 6 GB (about 10 with NVIDIA).'
    },
    chatgpt: {
      nombre: 'ChatGPT (Codex)',
      para: 'Optional. Makes the covers and images for the videos; without it, they come out with no generated images.',
      aMano: 'Connect your ChatGPT account in Settings → Agents → Codex, or use an API key.'
    },
    mejora: {
      nombre: 'Parakeet',
      para: 'Transcribes your voice about five times faster on a computer without NVIDIA.'
    }
  },
  usos: {
    imagenes: 'images',
    powerpoint: 'PowerPoint',
    pdf: 'PDF',
    sonido: 'sound',
    color: 'image color',
    capturas: 'screenshots',
    recortes: 'cutouts',
    voz: 'voice',
    leerTexto: 'reading text in images'
  },
  ffmpegViejo: (version, minimo) =>
    `You have FFmpeg ${version} and need ${minimo}.0 or newer: Hermit downloads its own.`,
  faltan: (cuales) => `Missing ${cuales.join(', ')}`,
  sinMirar: 'Couldn’t check what it has',
  antesPython: 'Python is needed first',
  conLlave: 'with an API key',
  conectado: 'connected',
  bajandoPython: 'Downloading Python',
  preparandoPaquetes: 'Preparing the packages',
  instalandoPaquetes: 'Installing the packages',
  bajandoChrome: 'Downloading Chrome',
  instalandoChrome: 'Installing Chrome',
  bajandoPaquete: (nombre, cuanto, unidad) => `Downloading ${nombre} (${cuanto} ${unidad})`,
  bajandoModelo: (nombre) => `Downloading the ${nombre} model`,
  instalando: (nombre) => `Installing ${nombre}. Wait for it to finish.`,
  actualizandoYtDlp: 'Updating yt-dlp. Wait for it to finish.',
  sinLeerFfmpeg: (status) => `Couldn’t read the list of FFmpeg builds (${status})`,
  sinFfmpegPara: (plataforma) => `The latest version of FFmpeg no longer has a build for ${plataforma}`,
  sinEjecutableChrome: 'It downloaded, but the Chrome executable didn’t show up',
  sinBajar: (url, status) => `Couldn’t download ${url} (${status})`,
  instaladoSinAparecer: 'It was installed, but Hermit can’t find it. Close Hermit and open it again.',
  escribeTema: 'Type a topic.',
  claudeNoRespondio: (motivo) => `Claude didn’t respond (${motivo}); these are only the Google News searches.`,
  sinLista: 'it didn’t return a list',
  sinRespuesta: 'it didn’t return anything',
  paginaEstado: (status, url) => `${status} at ${url}`,
  noEsPagina: (tipo) => `it isn’t a page (${tipo})`,
  feedVacio: 'the feed has no entries',
  xSinPosts: 'FxTwitter returned no posts',
  trendingCambio: 'GitHub Trending changed: there are no rows',
  noEsFuente: 'Type the address of a page, an X account (@account), or a few words to search for.',
  direccionInvalida: 'That address isn’t valid.',
  paginaNoRespondio: (motivo) => `The page didn’t respond (${motivo}).`,
  fuenteIncompleta: 'It’s missing details or doesn’t have a valid address.',
  traeHackerNews: 'The most upvoted on Hacker News',
  traeGithub: 'Today’s projects on GitHub',
  noEsFeed: 'It isn’t a feed: paste the address of the page and I’ll look for it.',
  noticias: (n) => `${cifra(n)} ${plural(n, 'news item', 'news items')}`,
  feedSinNoticias: 'The feed responds, but it has no news.',
  articulosEnlazados: (n) => `${cifra(n)} ${plural(n, 'linked article', 'linked articles')}`,
  paginaSinArticulos: 'The page responds, but no articles can be seen on it.',
  postsRecientes: (n) => `${cifra(n)} ${plural(n, 'recent post', 'recent posts')}`,
  cuentaSinPosts: 'No posts were found for that account.',
  noRespondio: (motivo) => `It didn’t respond (${motivo}).`
}
