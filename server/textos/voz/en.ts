import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

/** Lo que dijo el proveedor, que a veces viene sin punto y le sigue otra frase. */
const detalle = (dicho: string) => (dicho ? `: ${dicho}${/[.!?]$/.test(dicho) ? '' : '.'}` : '.')

export const en: Textos<typeof es> = {
  sinWav: 'Fish Audio didn’t return a 16-bit WAV file.',
  sinGrabacion: 'The recording for that voice is no longer on this computer. Clone it again from the Voice menu.',
  planSinClonar:
    'Your free ElevenLabs plan doesn’t include voice cloning. Clone it in Fish Audio, or upgrade your ElevenLabs plan.',
  soloTuyas: 'Only your own voices saved on this computer can be removed here.',
  formatosDistintos: (motor) => `${motor} returned audio in mismatched formats.`,
  planSinBiblioteca:
    'Your free ElevenLabs plan doesn’t allow library voices through the API. Use one of ElevenLabs’ default voices or your own, or upgrade your plan.',
  sinPermiso: (motor, dicho) =>
    `Your ${motor} key is missing a permission${detalle(dicho)} Turn on Text to Speech and Voices for it, or create a new key.`,
  llaveMala: (motor, dicho) => `${motor} didn’t accept the key${detalle(dicho)} Check it in Settings → Voice.`,
  sinSaldo: (dicho) =>
    `This Fish Audio key has no balance${detalle(dicho)} S2.1 Pro was free until November 30, 2026; you can now add credit at fish.audio.`,
  sinCreditos: (dicho) =>
    `ElevenLabs is out of credits for this month, or your plan doesn’t allow this${detalle(dicho)}`,
  sinEsaVoz: (motor, dicho) =>
    `${motor} doesn’t have that voice${detalle(dicho)} Choose another one from the Voice menu.`,
  saturado: (motor, dicho) => `${motor} is busy, or you’ve reached your limit${detalle(dicho)} Try again in a while.`,
  respondio: (motor, estado, dicho) => `${motor} responded with ${estado}${detalle(dicho)}`,
  bienvenida:
    'AI Studio asks you to accept its terms the first time. Click “Connect Google” (Settings → Voice) and accept them in the window that opens. It closes by itself when you’re done.',
  noAbrio: (navegador) => `${navegador} didn’t open.`,
  edgeSinRespuesta: 'Edge didn’t respond.',
  edgeCerrado: 'Edge closed.',
  sinSesion: 'AI Studio is no longer signed in to Google. Connect your account again (Settings → Voice).',
  noEstaEnStudio: (voz, puesta) =>
    `AI Studio doesn’t have the voice “${voz}” (it stayed on “${puesta}”). Choose another one from the Voice menu.`,
  noEntraste: (navegador) => `You didn’t sign in to Google in ${navegador}. Try again.`,
  sesionSinGuardar: (navegador) => `${navegador} didn’t save your Google session. Try again.`,
  studioNoAbrio: 'AI Studio didn’t open with your Google account.',
  noGenero: (estado, avisos) =>
    `AI Studio didn’t generate the voice (${estado}${avisos ? `: ${avisos}` : ''}). You may have reached today’s limit.`,
  cortada: (corte) => `AI Studio cut the voice off partway through (${corte}). Try again.`,
  sinAudio: (avisos) => `AI Studio didn’t return the audio${avisos ? `: ${avisos}` : ''}.`,
  noBajo: 'The WAV file from AI Studio didn’t download.',
  ocupado: 'Hermit is generating a voice. Wait for it to finish.',
  sinCuenta: 'No Google account connected.',
  pideFrase: 'Type a phrase and choose a voice.',
  sinConectar: 'That voice isn’t connected yet.',
  limiteDeHoy:
    'Your account has reached today’s AI Studio limit. Listen to the sample (without your phrase) or try a voice from another provider.',
  sigueGenerando: 'Still generating. Click again in a moment.',
  pruebaPerdida: 'It’s no longer here. Try the voice again.',
  faltaVoz: 'The voice is missing.',
  faltaGrabacion: 'Choose a recording of your voice.',
  grabacionGrande: 'The recording is larger than 25 MB. One minute is enough.'
}
