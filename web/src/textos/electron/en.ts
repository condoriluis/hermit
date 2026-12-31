import type { Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

export const en: Textos<typeof es> = {
  navegador: 'Thread browser',
  esconder: 'Hide the browser',
  agenteLoUsa: 'The agent is using the browser: take a look',
  ver: 'Show the thread’s browser',
  arrastraAncho: 'Drag to change the width',
  atras: 'Back',
  adelante: 'Forward',
  detener: 'Stop',
  recargar: 'Reload (Shift+click: without cache)',
  escribeDireccion: 'Type an address or search Google',
  direccion: 'Address',
  agente: 'Agent',
  agenteAyuda: 'The agent is using this page. You can watch it and use it at the same time.',
  nuevaPestana: 'New tab',
  cerrarPestana: 'Close tab',
  tamanoDelPanel: 'Back to the panel size',
  tamanoYZoom: 'Page size and zoom',
  abrirFuera: 'Open in your browser',
  salirDeCompleta: 'Exit full screen (Esc)',
  pantallaCompleta: 'Full screen',
  ancho: 'Width',
  alto: 'Height',
  girar: 'Rotate',
  alejar: 'Zoom out',
  acercar: 'Zoom in',
  zoomNormal: 'Back to 100%',
  porcentaje: (n) => `${n}%`,
  entraConGoogle: (navegador) => `Sign in with Google in ${navegador}`,
  entraConGoogleAyuda: (navegador) =>
    `Google doesn’t allow signing in from inside an app. A window opened in ${navegador}: sign in there with your account, and this page will continue on its own, already signed in.`,
  noSeAbrio: 'Couldn’t open the page',
  vacio: 'The thread’s browser',
  vacioAyuda:
    'This shows what the agent opens, as it happens. You can also type an address above: wherever you sign in here, the agent is signed in too, in every thread.',
  pestanaVacia: 'New tab',
  pestanaVaciaAyuda: 'Type an address above. The agent works in the first tab; this one is yours.',
  pantallas: {
    ajustar: 'Fit',
    escritorio: 'Desktop',
    tablet: 'Tablet',
    movil: 'Mobile'
  }
}
