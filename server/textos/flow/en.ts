import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'
import { decir, hora, renglon } from './partes.ts'

const descanso = (frenada: boolean) =>
  frenada ? ' Flow throttled that account: it’s resting for a while, and the next requests will be slower.' : ''

export const en: Textos<typeof es> = {
  sinCuenta: 'No Google account is connected. Connect one in Settings → Voice, or add one in Settings → Google Flow.',
  sinDerechos:
    'To send images to Flow (references or frames), first confirm that you have the rights to them, in Settings → Google Flow. Nothing was generated.',

  noAbrio: (navegador) => `${navegador} didn’t open.`,
  noEntraste: (navegador) =>
    `You didn’t sign in with Google in ${navegador}, or you closed the window before reaching Flow. Try again.`,
  cerrasteAntes:
    'You closed the window before Flow opened with your account. Try again, and close it when you see your photo at the top right of Flow.',
  sinCorreo: 'You signed in, but Flow didn’t say with which account. Try again.',
  esLaDeLaVoz: (correo) => `${correo} is the voice account: it already generates in Flow.`,
  maximoDeCuentas: (cuantas) =>
    `You already have ${cuantas} accounts in Flow, counting the voice one. Remove one to add another.`,

  generandoAbrir: (correo) => `${correo} is generating. Open it when it finishes.`,
  generandoQuitar: (correo) => `${correo} is generating. Remove it when it finishes.`,
  faltaCorreo: 'The email is missing.',
  yaNoEsperaPermiso: 'That request is no longer waiting for permission.',
  ocupadoImagenes: 'An image request is in progress in Images.',
  ocupadoGenerando: 'Hermit is generating in Google Flow. Wait for it to finish.',
  ocupadoEntrando: 'A window is open to sign in to Flow with Google. Finish there or close it.',

  nadieAutorizo: 'Nobody approved the spending, so nothing was generated.',
  noAutorizado: 'The user didn’t approve spending credits on this clip.',
  cancelado: 'It was canceled before it started, so nothing was generated.',
  noEsVideoDeVids: 'What Google Vids downloaded isn’t a video (did the session end?).',
  noEsImagenDeGemini: 'What Gemini downloaded isn’t an image (did the session end?).',
  noEsLoPedido: 'What Flow downloaded isn’t what was requested (did the session end?).',
  sinCreditos: (correo, quedan) => `${correo} is out of credits for video (${quedan} left).`,
  saldoSinLeer: (correo) => `${correo}: couldn’t read its balance, and Hermit doesn’t spend blindly.`,
  modeloPasaTope: (modelo, creditos, tope) =>
    `${modelo} costs ${creditos} credits and the limit is ${tope}, so nothing was requested. Raise the limit, or use a cheaper model.`,
  pasaTope: (error) =>
    `${renglon(en, error)} The request doesn’t fit within its credit limit. It isn’t about the account, so it won’t be retried with another one. Raise the limit, or choose a cheaper model.`,
  falloTecnico: (error) =>
    `${renglon(en, error)} Flow couldn’t generate it (a technical failure, not the content) and didn’t charge for it. Try again; if it fails again, ask for something shorter or with less dialogue.`,
  limitada: (hasta) =>
    `Google Flow temporarily limited generation. Try again after ${hora(hasta, 'en')}, or choose ChatGPT.`,
  rechazadoSinGasto: (error, frenada) =>
    `${renglon(en, error)} Flow didn’t accept the request (rights, content policy) and didn’t spend credits. Make a real change and try again. If it’s rejected again, a 100% original version (with no protected characters, brands or people) is the last attempt; after the third rejection, Hermit skips that scene and goes on with the rest.${descanso(frenada)}`,
  rechazadoConGasto: (error, creditos, frenada) =>
    `${renglon(en, error)} Flow charged ${creditos} credits even though it didn’t make it. Keep that in mind before asking for it again.${descanso(frenada)}`,
  rechazadoSinSaber: (error, frenada) =>
    `${renglon(en, error)} Hermit couldn’t check whether it spent credits. Keep that in mind before asking for it again.${descanso(frenada)}`,
  rechazadoVids: (error) =>
    `${renglon(en, error)} It’s not known whether it used the account’s Vids quota. Keep that in mind before asking for it again.`,
  ningunaPuede: (correo, error) =>
    `${correo ? `${correo}: ${renglon(en, error)} ` : ''}No Google account can generate it right now. Nothing was spent. To have more, add accounts in Settings → Google Flow.`,

  sinSesion:
    'Flow no longer has this Google account’s session. Connect it again (the voice account in Settings → Voice; the others, by adding them again in Settings → Google Flow).',
  sinAportar: 'Couldn’t change “Help improve Flow.” Nothing was generated.',
  menuCerrado: 'the account menu didn’t open',
  sinSaldo: (error, pantalla, menu, captura) =>
    [
      decir(en, error),
      pantalla && `screen: “${pantalla}”`,
      menu && `menu: “${menu}”`,
      captura && `screenshot: ${captura}`
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 290),
  sinProyecto:
    'Flow didn’t allow creating a project. If it’s the first time, open Flow once with this account (Settings → Google Flow → Open Flow) and accept its notice.',
  sinSegundos: (segundos) => `Couldn’t set the video to ${segundos} s in Flow. Nothing was generated.`,
  sinModelo: (modelo, hay) => `Flow no longer has ${modelo}. It now has: ${hay}. Nothing was generated.`,
  sinCosto: 'Flow didn’t say how much it costs. Nothing was generated.',
  sinReferencia: (ruta, aviso) => `Flow didn’t take the reference ${ruta}${aviso}.`,
  sinHuecos: 'Flow didn’t show the slots for the frames. Nothing was generated.',
  sinPrimerFotograma: (ruta, aviso) => `Flow didn’t take the first frame, ${ruta}${aviso}.`,
  sinUltimoFotograma: (ruta, aviso) => `Flow didn’t take the last frame, ${ruta}${aviso}.`,
  rechazo: (aviso) => `Flow rejected the request${aviso}`,
  noEmpezo: (aviso) => `Flow didn’t start generating${aviso}.`,
  noLoGenero: (dicho) => `Flow didn’t generate it: ${dicho}`,
  noAcabo: (minutos) => `Flow didn’t finish in ${minutos} minutes.`,
  descargaCancelada: 'Edge canceled the download.',
  noBajo: 'The result didn’t download within 2 minutes.',
  cuestaMas: (creditos, tope) => `It costs ${creditos} credits and the limit is ${tope}. Nothing was generated.`,
  frenoAlPreparar: (error, aviso) => `Flow throttled the account during setup: ${decir(en, error)}${aviso}`,
  noPreparo: (error, aviso) => `Flow didn’t set up the request (${decir(en, error)})${aviso}.`,
  panelEncima: 'Flow left a panel open on top of the prompt box.',
  frenoAlEnviar: (error, aviso) => `Flow throttled the account while sending the prompt: ${decir(en, error)}${aviso}`,
  noEnvio: (error, aviso) => `Flow didn’t send the prompt (${decir(en, error)})${aviso}.`,

  geminiSinSesion: 'Gemini no longer has this Google account’s session. Connect it again.',
  geminiLimite: 'Gemini throttled the account: it reached its image limit. Nothing was generated.',
  geminiNoQuiso:
    'Gemini declined to generate that image because of its content. It isn’t about the account: change the request.',
  geminiTarde: 'Gemini didn’t finish the image in time. Nothing was generated.',
  geminiSinArchivo: 'The Gemini download didn’t leave a file.',

  vidsSinSesion:
    'Google Vids no longer has this Google account’s session. Connect it again (the voice account in Settings → Voice; the others, by adding them again in Settings → Google Flow).',
  vidsSinArchivo: 'Google Vids didn’t allow creating a file with this account. Nothing was generated.',
  vidsSinPanel: 'Google Vids didn’t open its AI video panel. Nothing was generated.',
  vidsSinSubir: 'Google Vids didn’t show where to upload the image from. Nothing was generated.',
  vidsNoDejoSubir: (ruta) => `Google Vids didn’t allow uploading the reference ${ruta}. Nothing was generated.`,
  vidsSinReferencia: (ruta) => `Google Vids didn’t take the reference ${ruta}. Nothing was generated.`,
  vidsSinSegundos: (segundos) => `Couldn’t set the video to ${segundos} s in Google Vids. Nothing was generated.`,
  vidsSinResolucion: (dice) => `Google Vids isn’t set to 720p (it says “${dice}”). Nothing was generated.`,
  vidsNoEmpezo: (aviso) => `Google Vids didn’t start it: ${aviso}`,
  vidsNoLoGenero: (aviso) => `Google Vids didn’t generate it: ${aviso}`,
  vidsNoAcabo: (minutos) => `Google Vids didn’t finish in ${minutos} minutes.`,
  vidsNoEsVideo: (status) => `What Google Vids downloaded isn’t a video (it responded ${status}).`
}
