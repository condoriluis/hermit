import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const creditos = (n: number) => `${n} ${plural(n, 'credit', 'credits')}`

export const en: Textos<typeof es> = {
  derechosTitulo: 'Rights to your images',
  derechosConfirmo: 'I confirm',
  derechosAyuda:
    'To keep the character and the style consistent, Hermit uploads your reference images to Google Flow and, when it does, accepts what Flow asks on your behalf. Confirm that:',
  derechosTienes: 'You have the necessary rights to the images you send, including any content showing minors.',
  derechosNoDanas:
    'You don’t generate content that infringes other people’s rights, or that deceives, harasses or harms.',
  derechosPolitica: 'You follow <enlace>Google’s Prohibited Use Policy</enlace>.',

  permisoTitulo: 'Google Flow needs permission',
  permisoAviso: (modelo) => `A video wants to generate an 8 s clip with ${modelo}. It’s waiting for your approval.`,
  permisoTexto: (n) =>
    `A video wants to generate an 8 s clip with <modelo/>. It costs ${n ? creditos(n) : 'credits'}, taken from your Google Flow accounts. Nothing is generated until you approve it.`,
  permisoTodos: (n) => `Allow this video’s clips for 30 min (up to ${creditos(n)})`,
  permitirClips: 'Allow the clips',
  generarClip: 'Generate the clip',

  porQue: {
    creditos: 'Out of video credits',
    frenada: 'Throttled by Flow',
    sesion: 'Signed out',
    navegador: 'Browser error',
    limite: 'Image limit reached'
  },
  imagenes: (n, deGemini) => `${n} ${plural(n, 'image', 'images')}${deGemini ? ` (${deGemini} Gemini)` : ''}`,
  videos: (n) => `${n} ${plural(n, 'video', 'videos')}`,
  gasto: (videos, n, imagenes) => `${videos} (${creditos(n)})${imagenes ? ` · ${imagenes}` : ''}`,
  hoyDeCuenta: (hechos) => `today ${hechos.join(' and ')}`,
  sinLeer: 'credits not read yet',
  noSeLeyo: (motivo) => `not read · ${motivo}`,
  reintenta: (hora) => `retrying at ${hora}`,
  minimo: (n) => `at least ${creditos(n)}`,
  creditos,
  seRenuevan: (hora) => `renews at ${hora}`,
  losDelMes: (dia) => `monthly credits renew on ${dia}`,
  vidsSinCupo: (dia) => `Google Vids out of quota until ${dia}`,
  vidsFrenada: (hora) => `throttled by Google Vids until ${hora}`,
  vuelveAProbar: (hora) => `trying again at ${hora}`,
  generando: 'Generating',
  lista: 'Ready',
  listaDeLaVoz: 'Ready · the voice account',
  leido: (hora) => `Read at ${hora}.`,

  imagenesCon: (modelo) => `Images: ${modelo}`,
  imagenesSin: 'Images: none',
  imagenesEntrando: (navegador) => `Images: sign in with Google in ${navegador}…`,
  geminiGratis: 'Google Gemini · free',
  flowGratis: 'Google Flow · free',
  conectarGoogle: 'Connect your Google account (Flow and Gemini)…',
  confirmarDerechos: 'Confirm rights',
  confirmarDerechosAyuda: 'To send references to Google Flow',
  clipsCon: (modelo) => `Clips: ${modelo}`,
  clipsDelEstilo: 'Clips: set by the style',
  loDelEstilo: 'Whatever the style says',
  losDelEstilo: 'Set by the style',
  porClip: 'Google Flow · per 8 s clip',
  cupoPropio: 'Google Vids · its own quota, no credits',

  conectada: (correo) => `${correo} is now connected to Google Flow`,
  conectadaSinCorreo: 'Your Google account is now connected to Google Flow',
  resumen: (cuentas, quedan, porLeer, enFila) =>
    `Veo and Nano Banana with ${cuentas === 1 ? 'one account' : `${cuentas} accounts`} · ${porLeer ? (quedan ? `at least ${creditos(quedan)} left` : 'credits not read yet') : `${creditos(quedan)} left`}${enFila ? ` · generating ${enFila}` : ''}`,
  sinCuentas: 'Connect the voice account above, or add a Google account here.',
  entrando: (navegador) => `Sign in with Google in the ${navegador} window…`,
  agregarCuenta: 'Add account',
  agregandoAyuda:
    'When you reach Flow, accept its notice if it shows one and close the window: the account stays in Hermit. Each free account gives 50 credits a day; when one runs out, Hermit goes on with another.',
  uso: (hoy, mes) => `Today: ${hoy} · this month: ${mes}`,
  quitarPausas: 'Resume all',
  quitarPausasAyuda: 'Resumes every paused account, so it can generate right away if it has credits.',
  leyendoCreditos: 'Reading credits…',
  actualizarCreditos: 'Refresh credits',
  actualizarCreditosAyuda:
    'Opens each account’s Flow, with no window, and reads how much is left. It doesn’t spend anything.',
  prioritaria: '★ Priority',
  cuenta: 'Account',
  abrirFlow: 'Open Flow',
  quitarPausa: 'Resume',
  usarPrimero: 'Use first (priority)',
  quitarPrioridad: 'Remove priority',
  volverAConectar: 'Connect again',
  quitarDeHermit: 'Remove from Hermit',
  plegar: (n) => `Show only the first ${n}`,
  verOtras: (n) => `Show the other ${plural(n, 'account', `${n} accounts`)}`,
  aportar: 'Help improve Flow',
  aportarAyuda:
    'When this is on, Google uses what you generate to improve its products and its AI, and its reviewers can see it. It applies from your next request. The first time, open Flow and accept its notice.',
  tengoDerechos: 'I have the rights to the images I send',
  tengoDerechosAyuda: 'Without this, Flow only gets text: it can’t repeat your character or follow your video’s style.',
  quitarTitulo: 'Remove account',
  quitarTexto: (correo) =>
    `Hermit stops generating with ${correo} and deletes its session. What it already generated stays in its Flow. To use it again, add it again.`,
  desconectada: (correo) => `${correo} is no longer connected to Google Flow`
}
