import { dos } from '../../shared/formato.ts'

/** Los meses en español e inglés (largo y abreviado) que pueden aparecer en el título de un live. */
const MESES_LIVE =
  'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|' +
  'january|february|march|april|may|june|july|august|september|october|november|december|' +
  'ene\\.?|feb\\.?|mar\\.?|abr\\.?|may\\.?|jun\\.?|jul\\.?|ago\\.?|sep\\.?|oct\\.?|nov\\.?|dic\\.?|' +
  'jan\\.?|feb\\.?|mar\\.?|apr\\.?|jun\\.?|jul\\.?|aug\\.?|sep\\.?|oct\\.?|nov\\.?|dec\\.?'
/** Una fecha completa en texto: ISO, dd/mm/aaaa, «19 de noviembre de 2026» o «November 19, 2026». */
const FECHA_LIVE =
  '(?:\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}' +
  '|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{2,4}' +
  `|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:de\\s+)?(?:${MESES_LIVE})\\.?,?\\s*(?:de\\s+)?\\d{4}` +
  `|(?:${MESES_LIVE})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})`
/** Una hora: 22:17, 22.17, 22h17, con segundos y a.m./p.m. opcionales. */
const HORA_LIVE = '\\d{1,2}[:.h]\\d{2}(?::\\d{2})?\\s*(?:[ap]\\.?m\\.?)?'
/** Fecha (+hora, con «a las»/«at»/«hrs» opcional) pegada al final del título, con su separador; o el título que es solo eso. */
const RE_FECHA_LIVE = new RegExp(
  `(?:^|[\\s·|\\-—:;,]+)(?:${FECHA_LIVE})(?:(?:[\\sT]+(?:(?:a\\s+las|at|hrs?\\.?|h)\\s+)?)?${HORA_LIVE})?[\\s.]*$`,
  'i'
)
/** Una hora suelta al final solo cuenta si lleva a.m./p.m. («Episode 42 22:17» no se toca). */
const RE_HORA_LIVE = new RegExp(`[\\s·|\\-—:;,]+\\d{1,2}[:.h]\\d{2}\\s*[ap]\\.?m\\.?[\\s.]*$`, 'i')

/**
 * El título del live sin la fecha y la hora que las plataformas agregan al final (TikTok pone
 * «2026-11-19 22:17», otros «19/11/2026», «November 19, 2026»…). Solo recorta sufijos de fecha-hora:
 * un «Top 10 2026» o un «Episode 42» se conservan. Si no queda nada, devuelve ''.
 */
export function limpiarTituloLive(titulo: string): string {
  let t = titulo
  for (let i = 0; i < 3; i++) {
    const antes = t
    t = t
      .replace(RE_FECHA_LIVE, '')
      .replace(RE_HORA_LIVE, '')
      .replace(/[\s·|:;,.—–-]+$/u, '')
      .trim()
    if (t === antes) break
  }
  return t
}

/** Los enlaces de live compartidos traen parámetros de tracking que confunden al extractor de TikTok
 * («not currently live» con el directo emitiendo): en `/@canal/live` no hace falta ninguno y se quitan.
 * El resto de plataformas conserva los suyos (`v=` de YouTube, firmas de Twitch…). */
export function limpiarUrlLive(url: string): string {
  try {
    const u = new URL(url)
    if (/(^|\.)tiktok\.com$/i.test(u.hostname) && /\/live\/?$/i.test(u.pathname)) u.search = ''
    return u.toString()
  } catch {
    return url
  }
}

/**
 * El fallo de yt-dlp dicho para el usuario: los mensajes crudos («ERROR: [tiktok:live] canal: The channel is
 * not currently live») no explican nada. Se reconocen los casos que más salen —directo terminado, sin empezar,
 * privado, con login, protegido, por región, enlace caducado— y se devuelve una frase clara; lo que no se
 * reconoce conserva la línea de yt-dlp para no esconder un fallo nuevo.
 */
export function explicarFalloLive(fallo: string): string {
  const f = fallo.toLowerCase()
  const casos: [RegExp, string][] = [
    [
      /not currently live|livestream has ended|isn'?t live|this live (event )?(has|will) end|will begin|premieres in|starts in/,
      'Ese directo ya terminó o todavía no empieza. Cuando esté emitiendo, vuelve a pegar el enlace.'
    ],
    [/private|unlisted/, 'Ese contenido es privado o no listado: no se puede leer.'],
    [
      /sign in|log ?in|cookies|members.?only|channel'?s members|sponsors only/,
      'Esa plataforma pide iniciar sesión o ser miembro para ver el directo.'
    ],
    [/drm|encrypted/, 'Ese directo está protegido y no se puede grabar.'],
    [/not available in your (country|region)|geo|region.?blocked/, 'Ese directo no está disponible en tu región.'],
    [
      /404|not found|does not exist|no longer available/,
      'El enlace no existe o ya caducó: cópialo de nuevo desde el directo.'
    ],
    [
      /captcha|challenge|verify you|are you a robot|unusual traffic/,
      'La plataforma está pidiendo verificación: espera un momento y vuelve a intentarlo.'
    ],
    [
      /unsupported url|not a valid url|no suitable|unable to extract|does not support/,
      'No reconozco ese enlace como directo. Prueba con la dirección de la emisión (la que abre el reproductor del live).'
    ],
    [
      /timed? ?out|timeout|timed out|connection (reset|refused|closed)/,
      'El directo tardó demasiado en responder: puede que esté caído o saturado. Inténtalo de nuevo.'
    ]
  ]
  for (const [re, msg] of casos) if (re.test(f)) return msg
  const linea =
    fallo
      .trim()
      .split('\n')
      .filter((l) => l.trim())
      .at(-1) ?? ''
  return linea
    ? `No pude leer ese directo: ${linea.slice(0, 160)}`
    : 'No pude leer ese directo. Revisa que el enlace sea el del live y esté emitiendo ahora.'
}

/**
 * Si el fallo de yt-dlp merece otro intento. Las plataformas de live —sobre todo TikTok, que a veces
 * responde «not currently live» o un error pasajero con el directo emitiendo— fallan al primer golpe y
 * conectan al segundo o tercero. Los definitivos (privado, login, DRM, región, enlace muerto, URL que no
 * es directo) no mejoran reintentando: se dicen tal cual.
 */
export function esReintentableLive(error: string | undefined): boolean {
  if (!error) return false
  return !/privado|no listado|iniciar sesión|ser miembro|protegido|región|caducó|no existe|No reconozco/.test(error)
}

/** La URL de un live de TikTok con nombre de canal: la que yt-dlp tiene que scrapear, y donde su WAF estorba. */
export function esLiveTikTok(url: string): boolean {
  return /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[\w.-]+\/live(?:[/?#]|$)/i.test(url)
}

/**
 * La URL de un live de Facebook (o su acortador fb.watch). Meta no deja leer nada —ni el directo ni su
 * página— sin sesión, y las cookies del navegador del usuario no se pueden sacar (el cifrado app-bound de
 * Chromium moderno se las lleva): la sesión vive en el navegador de las redes, de donde sí se exportan.
 */
export function esLiveFacebook(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase()
    return h === 'fb.watch' || h === 'facebook.com' || h.endsWith('.facebook.com')
  } catch {
    return false
  }
}

/** El `roomId` en el HTML de la página del live de TikTok (su JSON embebido o la URL del reproductor). */
export function sacarRoomId(html: string): string | null {
  return /"roomId"\s*:\s*"?(\d{10,})"?/.exec(html)?.[1] ?? /[?&]room_id=(\d{10,})/.exec(html)?.[1] ?? null
}

/** Un nombre corto y único para la carpeta del live: fecha, hora y un pedazo del título o de la URL. */
export function slugEnVivo(titulo: string, url: string, ahora = new Date()): string {
  const fecha = `${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}`
  let base = titulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '')
  if (!base) {
    const yt = /(?:youtube\.com\/(?:watch\?[^ ]*v=|live\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(url)
    base = yt ? yt[1] : (url.split('/').filter(Boolean).at(-1) ?? 'live').slice(0, 24)
  }
  return `en-vivo-${fecha}-${base}`
}
