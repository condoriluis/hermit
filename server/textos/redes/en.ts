import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  redesRoto: (_causa) =>
    `Your saved social media is damaged and can’t be read. Ask Hermit in a chat to repair it or start over, then restart. Until then, nothing gets scheduled, so nothing is posted twice.`,
  seCorto: 'The upload was cut off halfway. Check the site to see whether it went through before you retry.',
  videoCambio: 'The video changed (or is gone) after it was added to the queue, so it wasn’t uploaded.',
  subiendo: (destino) => `A video is uploading to ${destino}. Wait for it to finish.`,
  escribiendoTexto: 'An agent is writing the caption for a social media video. Wait for it to finish.',
  entrandoConGoogle: 'You’re signing in with Google in Edge. Wait for it to finish.',
  fueraDeLaCarpeta: 'Outside the folder',
  faltaTokenCloudflare: 'Paste your Cloudflare token.',
  unaSolaCuenta: 'That platform doesn’t support multiple accounts.',
  cuentaNoExiste: 'That account doesn’t exist.',
  cuentaYaNoExiste: 'That account no longer exists.',
  cuentaQuitada: 'The account was removed during the upload. Check TikTok to see whether it went through.',
  estiloNoExiste: 'That style doesn’t exist',
  destinoNoExiste: 'That destination doesn’t exist.',
  cupoYoutube: (n) =>
    `YouTube allows about ${n} uploads a day (its API has a daily quota). Post fewer per day, or every few days.`,
  sinRedes: 'Connect an account in Settings before scheduling.',
  noDescartado: 'That video isn’t discarded',
  noEnCola: 'That video isn’t in the queue and hasn’t failed',
  noSeQuito: (red, causa) => `Couldn’t remove it from ${red}: ${causa}`,
  agenteEnCarpeta: 'an agent is working in its folder',
  sinQuienEscriba:
    'Hermit writes these captions with Claude, Codex, or OpenCode, and none of them is set up in Settings',
  codexSinModelos: 'Codex has no models available right now',
  sinTexto: (agente) => `${agente} didn’t return a caption`,
  noEsDelEstilo: 'This video doesn’t belong to this style',
  faltaNube: 'You don’t have a cloud yet. Set it up in Settings → Social media → Instagram.',
  nubeSinLlegar: (causa) => `Couldn’t reach Hermit’s cloud: ${causa}`,
  nubeRespondio: (status) => `Hermit’s cloud responded with ${status}`,
  nubeEstrenando:
    'Your cloud is still starting up. Cloudflare takes a few minutes the first time. Try again in a moment.',
  sinVideoEnNingunLado:
    'The video isn’t in the cloud, and it’s gone from the disk (or changed), so it can’t be retried.',
  falloEnLaNube: 'It failed in the cloud',
  nubeNo: 'Not authorized',
  nubeNoExiste: 'Not found',
  nubeSinVideo: 'That video isn’t in the cloud.',
  nubeSinToken: 'The Instagram token is missing. Paste it in Hermit, in ⚙ Settings → Social media.',
  tokenSinPermiso:
    'That token doesn’t have permission to publish. Generate it with instagram_business_content_publish selected.',
  instagramNoProceso: (causa) => `Instagram couldn’t process the video: ${causa}`,
  instagramDijo: (causa) => `Instagram: ${causa}`,
  instagramRespondio: (status) => `Instagram: responded with ${status}`,
  instagramSinLlegar: (causa) => `Couldn’t reach Instagram: ${causa}`,
  instagramDijoToken: (causa) =>
    `Instagram didn’t accept that token (Instagram: ${causa}). Copy all of it, with no spaces.`,
  instagramRespondioToken: (status) =>
    `Instagram didn’t accept that token (it responded with ${status}). Copy all of it, with no spaces.`,
  instagramSinLlegarToken: (causa) =>
    `Instagram didn’t accept that token (couldn’t reach Instagram: ${causa}). Copy all of it, with no spaces.`,
  renovarDijo: (causa) => `Instagram didn’t renew the token: ${causa}`,
  renovarRespondio: (status) => `Instagram didn’t renew the token: it responded with ${status}`,
  renovarSinLlegar: (causa) => `Instagram didn’t renew the token: couldn’t reach it (${causa})`,
  renovarSinToken: 'Instagram didn’t renew the token: it responded without one',
  cloudflareSinLlegar: (causa) => `Couldn’t reach Cloudflare: ${causa}`,
  cloudflareRespondio: (status) => `Cloudflare responded with ${status}`,
  cloudflareNoAcepto: 'Cloudflare didn’t accept that token. Create it with Hermit’s link and copy all of it.',
  cloudflareSinCuenta: 'That token doesn’t have access to any account. Create it again with Hermit’s link.',
  faltaR2: 'R2 isn’t turned on in your Cloudflare account (step 2). Turn it on, then click “Set up” again.',
  sinBucket: (causa) => `Couldn’t create the R2 bucket: ${causa}`,
  sinNavegador:
    'Couldn’t find Microsoft Edge or Chrome, the browsers Hermit uses to publish. Install one, or download it from Hermit’s Tools.',
  edgeSinDepuracion: 'Couldn’t connect to Edge: it didn’t open its debugging port.',
  tiktokSubir: (causa) => `While uploading the video: ${causa}`,
  tiktokTexto: (causa) => `While writing the caption: ${causa}`,
  tiktokHora: (causa) => `While setting the time: ${causa}`,
  tiktokConfirmar: (causa) => `While confirming: ${causa}`,
  tiktokSinSesion: 'You were signed out of TikTok. Connect it again in Settings.',
  tiktokSinArchivo: 'While uploading the video: couldn’t find where to choose the file.',
  tiktokTextoMal: 'While writing the caption: the text didn’t come out right on TikTok.',
  tiktokSinProgramacion: 'While setting the time: couldn’t select “Programación” (schedule).',
  tiktokSinFecha: 'While setting the time: couldn’t find the date or time. TikTok changed its page.',
  tiktokVisibilidad: 'While setting the time: the visibility isn’t “Todo el mundo” (everyone).',
  tiktokDiaLejano: (dia) => `While setting the time: TikTok doesn’t allow scheduling for ${dia} yet.`,
  tiktokHoraMal: (puesto) => `While setting the time: the time didn’t stick (${puesto}).`,
  tiktokSinConfirmar: 'While confirming: TikTok didn’t confirm that the video was scheduled.',
  tiktokNoSale: (cuando) => `While confirming: TikTok’s list doesn’t show it scheduled for ${cuando}.`,
  youtubeRoto: (_causa) =>
    `Your saved YouTube uploads are damaged and can’t be read. Ask Hermit in a chat to repair them or start over, then restart. Shorts uploads aren’t repeated automatically.`,
  datosInvalidos: 'Invalid data',
  youtubeSinSesion: 'You were signed out of YouTube. Connect the channel again in Settings → YouTube.',
  youtubeFaltaAutorizar:
    'Scheduling isn’t authorized for this channel yet: use “Authorize scheduling” under “YouTube” below',
  youtubeSinPermiso:
    'The channel hasn’t authorized scheduling. In Settings → Social media → YouTube, click “Authorize scheduling” and the queue will continue on its own.',
  youtubeSinArchivo: 'The video is no longer on the disk, so it can’t be uploaded to YouTube.',
  videoVacio: 'The video is empty.',
  youtubeNoSalio: 'YouTube didn’t publish it on time. Check it in YouTube Studio.',
  youtubeSinFecha: 'The video ended up private with no publish date. Check it in YouTube Studio.',
  youtubeBorrado: 'The video is no longer on YouTube. Did you delete it in Studio?'
}
