import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  tuCuentaDeGoogle: 'your Google account',
  tuLlave: 'your key',
  mujer: 'Female',
  hombre: 'Male',
  tonos: { grave: 'Low', media: 'Medium', aguda: 'High' },
  tuVoz: 'Your voice',
  usos: (n, cifra) => `${cifra} ${plural(n, 'use', 'uses')}`,
  pidenPago: (n) => `ElevenLabs · ${n} ${plural(n, 'needs', 'need')} a paid plan · samples still play`,
  conPlanGratis: (n, letras) => `ElevenLabs · ${n} with your free plan${letras ? ` · ${letras} characters left` : ''}`,
  motorConPlanGratis: (motor, letras) => `${motor} · free plan${letras ? ` · ${letras} characters left` : ''}`,
  cuantasVoces: (n) => `${n} ${plural(n, 'voice', 'voices')}`,
  bibliotecaFish: 'From the full Fish Audio library',
  recientes: 'Recent',
  favoritas: 'Favorites',
  tusVoces: (motor) => `Your voices · ${motor}`,
  elegirLaVoz: 'Choose a voice',
  buscarUna: 'Search voices',
  busca: 'Search: low, warm, narration, Fola…',
  borrarBusqueda: 'Clear search',
  motor: 'Provider',
  todas: 'All',
  todasLasVoces: 'All voices',
  lasFavoritas: 'Voices you starred',
  genero: 'Gender',
  tono: 'Pitch',
  voces: 'Voices',
  grabasTu: 'Record it yourself and upload it at its stage',
  planDePago: 'Paid plan',
  sinFavoritas: 'No favorites yet. Click the star on a voice to keep it here and at the top of the list.',
  nada: (busqueda) =>
    busqueda
      ? `Nothing for “${busqueda}”. Try low, warm, male, female, or narration.`
      : 'No voices match that filter. Try low, warm, male, female, or narration.',
  buscandoEnFish: 'Searching the Fish Audio library…',
  conectaGoogle: 'Connect your Google account',
  studioGratis: 'AI Studio voices, for free',
  anadirMotor: (motores) => `Add ${motores.join(' or ')}`,
  conTuLlave: 'With your key, in Settings → Voice',
  escuchar: (voz) => `Listen to ${voz}`,
  parar: (voz) => `Stop ${voz}`,
  oirFrase: (frase, voz) => `Hear “${frase}” in ${voz}’s voice`,
  oirFraseGasta: (frase, voz) => `Hear “${frase}” in ${voz}’s voice (uses one AI Studio request)`,
  oirMuestra: 'Play the sample',
  oirMuestraEnIngles: 'Play the sample (in English)',
  sinMuestraGasta: (motor) =>
    `This voice has no sample. Listening generates a test phrase with ${motor}, which counts against your account`,
  quitarDeAqui: (voz) => `Remove ${voz} from this computer`,
  quitarDeAquiAyuda: 'Remove your voice from this computer',
  quitarSeguro: (voz) => `Click again to remove ${voz}`,
  quitarSeguroAyuda: 'Click again to remove it, along with its recording',
  aFavoritas: (voz) => `Add ${voz} to favorites`,
  deFavoritas: (voz) => `Remove ${voz} from favorites`,
  tuFrase: 'Your phrase',
  escribeFrase: 'Type something and hear any voice say it',
  avisoSinMuestra: () => 'No sample: listening uses your account.',
  avisoEnIngles: 'Sample is in English. Type your own phrase.',
  teclasConFrase: '↑↓ voice · Enter to hear it, generated once',
  teclas: '↑↓ move · → listen · Enter choose · Esc close',
  fraseConPago: (voz) =>
    `${voz} needs a paid ElevenLabs plan. You can still play its sample (clear your phrase). For your phrase, use another voice.`,
  elegirConPago: (voz) =>
    `${voz} needs a paid ElevenLabs plan to generate audio. You can still play its sample. For the video, use another voice.`,
  sinSonar: (voz) => `Couldn’t play ${voz}: its sample isn’t available right now. Try it with your phrase.`,
  noSeOyo: 'Couldn’t play this voice.',
  clonarTuVoz: 'Clone your voice',
  volverALasVoces: 'Back to voices',
  dondeSeClona: 'Where to clone it',
  paraLeer: [
    'On Saturday I went to the market early. I bought mangoes, a little cheese, and some fresh bread. On the way home I ran into a neighbor, and we stood there talking for half an hour about the weather, the prices, and how fast the year is going by.',
    'Today I want to tell you about something that happened to me at work. I got there late because of traffic, but nobody noticed, because the meeting started late too. In the end it all went well, and they even bought us coffee.',
    'If I had a free afternoon, I’d go to the park with a book and a pair of headphones. I’d sit under a tree, watch people go by, and leave my phone in my backpack for at least an hour.',
    'To make a good pot of spiced coffee, you need water, cinnamon, brown sugar, and ground coffee. Boil it all together for a few minutes, turn off the heat, let it rest, and strain it before you serve it nice and hot.'
  ],
  dilo: 'No need to read it word for word: say it your way.',
  otroTexto: 'Another text',
  pararDeGrabar: (segundos) => `Stop · ${segundos} s`,
  grabarOtraVez: 'Record again',
  grabarAhora: 'Record now',
  subirGrabacion: 'Upload recording',
  leeEnVozAlta: (faltan) => `Read aloud, naturally, with no background noise. About ${faltan} s to go.`,
  listoCuandoQuieras: 'Stop whenever you like. Between 30 s and a minute works best.',
  grabacionEn: (archivo, mb, motor) => `${archivo}, ${mb} MB. It stays private, in your ${motor} account.`,
  grabacionEnFish: (archivo, mb) =>
    `${archivo}, ${mb} MB. It stays private: in your Fish Audio account or, if it can’t be created there without a balance, on this computer.`,
  queGrabar: '30 s to a minute of you talking, with no music. It stays private, in your account.',
  planSinClonar:
    'Your free ElevenLabs plan doesn’t include cloning. Choose Fish Audio, or upgrade your ElevenLabs plan.',
  sinMicrofono: 'Couldn’t use your microphone. Allow access or upload a recording.',
  miVoz: 'My voice',
  comoSeLlama: 'Name',
  comoSeLlamaTuVoz: 'Name of your voice',
  clonando: 'Cloning…',
  clonarYUsarla: 'Clone and use',
  voz: 'Voice',
  laMandoYo: 'I’ll record it',
  vozElegida: (voz) => `Voice: ${voz}`,
  vozPropia: (propia) => `Voice: ${propia}`,
  vozEntrando: (navegador) => `Voice: sign in to Google in ${navegador}…`,
  queLaGenere:
    'Or have the agent generate it with an AI Studio voice, free with your Google account (or with Fish Audio or ElevenLabs, in Settings → Voice).',
  queLaGenereCon: 'Or have the agent generate it with one of these voices:',
  entraEnVentana: (navegador) => `Sign in with Google in the ${navegador} window…`,
  conectarGoogle: 'Connect Google',
  pidiendola: 'Requesting…',
  generarLaVoz: 'Generate voice',
  studioListo: (voces, enFila) =>
    `Gemini 3.8 Flash TTS · ${voces} ${plural(voces, 'voice', 'voices')} in the Voice menu${enFila ? ` · generating ${enFila}` : ''}`,
  studioPara: (navegador) =>
    `Generates the voice for your videos with Gemini 3.8 Flash TTS, for free, with your Google account. You sign in once, in ${navegador}. The same account works for Gemini images.`,
  cuenta: 'Account',
  volverAConectar: 'Reconnect',
  desconectar: 'Disconnect',
  entrandoAyuda: (navegador) =>
    `Google doesn’t allow signing in from inside an app. Once you sign in with ${navegador} (AI Studio asks you to accept its terms the first time), the window closes and Hermit picks up the session.`,
  proveedores: {
    fish: {
      para: 'Natural voices in Spanish, plus a clone of your own. Free until November 30, 2026; after that, about 10 US cents for 6 minutes of audio.',
      ayuda:
        'Create a free account at fish.audio (no card needed) and a key under “API Keys”. While it’s free, Fish may use what you generate to improve its model. <llaves>Get a key ↗</llaves> It’s saved in your user account on this computer, not in the app.'
    },
    elevenlabs: {
      para: 'Very expressive voices, plus a clone of your own (cloning needs a paid plan). Uses your plan’s credits: the free plan includes 10,000 characters a month.',
      ayuda:
        'At elevenlabs.io, create a key under “API Keys” with access to Text to Speech and Voices. <llaves>Get a key ↗</llaves> It’s saved in your user account on this computer, not in the app.'
    }
  },
  enElMenu: (voces, tuyas) =>
    `${voces} ${plural(voces, 'voice', 'voices')} in the Voice menu${tuyas ? `, ${tuyas} of them yours` : ''}`,
  planGratis: 'free plan',
  letrasDelMes: (quedan, limite) => `${quedan} of ${limite} characters left this month`,
  cuantasDePago: (n) => `${n} ${plural(n, 'needs', 'need')} a paid plan`,
  clonarEsDePago: 'cloning needs a paid plan',
  clonarOpcion: 'Clone your voice…',
  releer: 'Refresh voices',
  cambiarLlave: 'Change key',
  verLlaves: 'View your keys ↗',
  leyendo: 'Reading…',
  quitando: 'Removing…',
  probando: 'Testing…',
  anadirLlave: 'Add key',
  pegaLlave: 'Paste your key',
  clonar: 'Clone',
  clonarAyuda: (motor) =>
    `A recording of you talking, 30 s to a minute, with no music or background noise. The voice stays private in your ${motor} account and appears in the Voice menu.`
}
