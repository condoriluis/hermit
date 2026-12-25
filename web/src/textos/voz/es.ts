import { plural } from '../../../../shared/textos/diccionarios.ts'

export const es = {
  // ElegirVoz.tsx: de dónde sale cada voz y cómo suena
  tuCuentaDeGoogle: 'tu cuenta de Google',
  tuLlave: 'tu llave',
  mujer: 'Mujer',
  hombre: 'Hombre',
  tonos: { grave: 'Grave', media: 'Media', aguda: 'Aguda' },
  tuVoz: 'Tu voz',
  usos: (n: number, cifra: string) => `${cifra} ${plural(n, 'uso', 'usos')}`,
  // ElegirVoz.tsx: los títulos de la lista
  pidenPago: (n: number) => `ElevenLabs · ${n} ${plural(n, 'pide', 'piden')} plan de pago · se oye su muestra`,
  conPlanGratis: (n: number, letras: string) =>
    `ElevenLabs · ${n} con tu plan gratis${letras ? ` · quedan ${letras} letras` : ''}`,
  motorConPlanGratis: (motor: string, letras: string) =>
    `${motor} · con tu plan gratis${letras ? ` · quedan ${letras} letras` : ''}`,
  cuantasVoces: (n: number) => `${n} ${plural(n, 'voz', 'voces')}`,
  bibliotecaFish: 'En toda la biblioteca de Fish Audio',
  recientes: 'Recientes',
  favoritas: 'Favoritas',
  tusVoces: (motor: string) => `Tus voces · ${motor}`,
  // ElegirVoz.tsx: el panel
  elegirLaVoz: 'Elegir la voz',
  buscarUna: 'Buscar una voz',
  busca: 'Busca: grave, cálida, narración, Fola…',
  borrarBusqueda: 'Borrar la búsqueda',
  motor: 'Motor',
  todas: 'Todas',
  todasLasVoces: 'Todas las voces',
  lasFavoritas: 'Las que marcaste con la estrella',
  genero: 'Género',
  tono: 'Tono',
  voces: 'Voces',
  grabasTu: 'Grabas tú la voz y la subes en su etapa',
  planDePago: 'Plan de pago',
  sinFavoritas: 'Aún no tienes favoritas: pulsa la estrella de una voz y quedará aquí, y arriba de la lista.',
  nada: (busqueda: string) =>
    `Nada con «${busqueda || 'ese filtro'}». Prueba con grave, cálida, hombre, mujer o narración.`,
  buscandoEnFish: 'Buscando en la biblioteca de Fish Audio…',
  conectaGoogle: 'Conectar tu cuenta de Google',
  studioGratis: 'Las voces de AI Studio, gratis',
  anadirMotor: (motores: string[]) => `Añadir ${motores.join(' o ')}`,
  conTuLlave: 'Con tu llave, en Opciones → Voz',
  // ElegirVoz.tsx: los botones de una voz
  escuchar: (voz: string) => `Escuchar ${voz}`,
  parar: (voz: string) => `Parar ${voz}`,
  oirFrase: (frase: string, voz: string) => `Oír «${frase}» con ${voz}`,
  oirFraseGasta: (frase: string, voz: string) => `Oír «${frase}» con ${voz} (gasta un pedido de AI Studio)`,
  oirMuestra: 'Oír su muestra',
  oirMuestraEnIngles: 'Oír su muestra (en inglés)',
  sinMuestraGasta: (motor: string) =>
    `Esta voz no trae muestra: oírla genera una frase de prueba con ${motor}, que gasta de tu cuenta`,
  quitarDeAqui: (voz: string) => `Quitar ${voz} de esta computadora`,
  quitarDeAquiAyuda: 'Quitar tu voz de esta computadora',
  quitarSeguro: (voz: string) => `Pulsa otra vez para quitar ${voz}`,
  quitarSeguroAyuda: 'Pulsa otra vez para quitarla, con su grabación',
  aFavoritas: (voz: string) => `Guardar ${voz} en favoritas`,
  deFavoritas: (voz: string) => `Quitar ${voz} de favoritas`,
  // ElegirVoz.tsx: «Tu frase» y sus avisos
  tuFrase: 'Tu frase',
  escribeFrase: 'Escribe algo y oye cualquier voz diciéndolo',
  avisoSinMuestra: (motor: string) => `Sin muestra: oírla genera una frase con ${motor} y gasta de tu cuenta.`,
  avisoEnIngles: 'Su muestra es en inglés: escribe tu frase para oírla en español.',
  teclasConFrase: '↑↓ otra voz · Enter la oye: se genera una vez y luego suena al instante.',
  teclas: '↑↓ moverte · → escuchar · Enter elegir · Esc cerrar',
  fraseConPago: (voz: string) =>
    `${voz}: Pide un plan de pago de ElevenLabs. Su muestra sí se oye (borra tu frase); para tu frase, usa otra voz.`,
  elegirConPago: (voz: string) =>
    `${voz}: Pide un plan de pago de ElevenLabs para generar con ella. Su muestra sí se oye; para el video, usa otra voz.`,
  sinSonar: (voz: string) => `No se pudo oír ${voz}: su muestra no está disponible ahora. Prueba con tu frase.`,
  noSeOyo: 'No se pudo oír esta voz.',
  // ElegirVoz.tsx: clonar tu voz
  clonarTuVoz: 'Clonar tu voz',
  volverALasVoces: 'Volver a las voces',
  dondeSeClona: 'Dónde se clona',
  /** Textos para leer al grabar tu voz: unos 30 s cada uno, con palabras de todos los días. */
  paraLeer: [
    'El sábado fui al mercado temprano. Compré mangos, un poco de queso y pan recién hecho. De regreso me encontré a una vecina y nos quedamos platicando media hora sobre el clima, los precios y lo rápido que se va el año.',
    'Hoy les quiero contar algo que me pasó en el trabajo. Llegué tarde por el tráfico, pero nadie se dio cuenta porque la reunión también empezó tarde. Al final salió todo bien, y hasta nos invitaron un café.',
    'Si tuviera una tarde libre, me iría al parque con un libro y unos audífonos. Me sentaría bajo un árbol, vería pasar a la gente y dejaría el celular en la mochila por lo menos una hora.',
    'Para preparar un buen café de olla necesitas agua, canela, piloncillo y café molido. Hierve todo junto unos minutos, apaga el fuego, deja que repose y cuélalo antes de servirlo bien caliente.'
  ],
  dilo: 'No hace falta leerlo igual: dilo a tu modo.',
  otroTexto: 'Otro texto',
  pararDeGrabar: (segundos: number) => `Parar · ${segundos} s`,
  grabarOtraVez: 'Grabar otra vez',
  grabarAhora: 'Grabar ahora',
  subirGrabacion: 'Subir grabación',
  leeEnVozAlta: (faltan: number) =>
    `Lee en voz alta, natural, sin ruido de fondo. ${plural(faltan, '1 s', `Unos ${faltan} s`)} más.`,
  listoCuandoQuieras: 'Listo cuando quieras: con 30 s a un minuto sale mejor.',
  grabacionEn: (archivo: string, mb: string, motor: string) =>
    `${archivo}, ${mb} MB. Queda privada: en tu cuenta de ${motor}.`,
  grabacionEnFish: (archivo: string, mb: string) =>
    `${archivo}, ${mb} MB. Queda privada: en tu cuenta de Fish Audio o, si no deja crearla sin saldo, en esta computadora.`,
  queGrabar: 'De 30 s a un minuto hablando tú, sin música. Queda privada, en tu cuenta.',
  planSinClonar: 'Tu plan gratis de ElevenLabs no deja clonar: elige Fish Audio, o sube de plan en ElevenLabs.',
  sinMicrofono: 'No pude usar tu micrófono. Dale permiso o sube una grabación.',
  miVoz: 'Mi voz',
  comoSeLlama: 'Cómo se llama',
  comoSeLlamaTuVoz: 'Cómo se llama tu voz',
  clonando: 'Clonando…',
  clonarYUsarla: 'Clonar y usarla',
  // Voz.tsx: el selector del compositor y la etapa que espera tu voz
  voz: 'Voz',
  laMandoYo: 'La mando yo',
  vozElegida: (voz: string) => `Voz: ${voz}`,
  vozPropia: (propia: string) => `Voz: ${propia.toLowerCase()}`,
  vozEntrando: (navegador: string) => `Voz: entra con Google en ${navegador}…`,
  queLaGenere:
    'O que la genere el agente con una voz de AI Studio, gratis con tu cuenta de Google (o con Fish Audio o ElevenLabs, en Opciones → Voz).',
  queLaGenereCon: 'O que la genere el agente con una de estas voces:',
  entraEnVentana: (navegador: string) => `Entra con Google en la ventana de ${navegador}…`,
  conectarGoogle: 'Conectar con Google',
  pidiendola: 'Pidiéndola…',
  generarLaVoz: 'Generar la voz',
  // Voz.tsx: Opciones → Voz
  studioListo: (voces: number, enFila: number) =>
    `Gemini 3.8 Flash TTS · ${voces} ${plural(voces, 'voz', 'voces')} en el menú Voz${enFila ? ` · generando ${enFila}` : ''}`,
  studioPara: (navegador: string) =>
    `Genera la voz de tus videos con Gemini 3.8 Flash TTS, gratis, con tu cuenta de Google. Entras una vez, en ${navegador}; la misma cuenta sirve para las imágenes de Gemini.`,
  cuenta: 'Cuenta',
  volverAConectar: 'Volver a conectar',
  desconectar: 'Desconectar',
  entrandoAyuda: (navegador: string) =>
    `Google no deja entrar desde una app. Al entrar en ${navegador} (la primera vez, AI Studio te pide aceptar sus términos), la ventana se cierra y la sesión pasa sola a Hermit.`,
  // Voz.tsx: Fish Audio y ElevenLabs en Opciones
  proveedores: {
    fish: {
      para: 'Voces naturales en español y la tuya clonada. Gratis hasta el 30 de noviembre de 2026; después, unos 10 centavos de dólar por 6 minutos de voz.',
      ayuda:
        'Crea una cuenta gratis en fish.audio (sin tarjeta) y una llave en «API Keys». Mientras sea gratis, Fish puede usar lo que generes para mejorar su modelo. <llaves>Sacar la llave ↗</llaves> Se guarda en tu usuario de esta computadora, no en la app.'
    },
    elevenlabs: {
      para: 'Voces muy expresivas y la tuya clonada (clonar pide su plan de pago). Gasta los créditos de tu plan: el gratis da 10.000 letras al mes.',
      ayuda:
        'En elevenlabs.io, crea una llave en «API Keys» con permiso para Text to Speech y Voices. <llaves>Sacar la llave ↗</llaves> Se guarda en tu usuario de esta computadora, no en la app.'
    }
  },
  enElMenu: (voces: number, tuyas: number) =>
    `${voces} ${plural(voces, 'voz', 'voces')} en el menú Voz${tuyas ? `, ${plural(tuyas, 'una tuya', `${tuyas} tuyas`)}` : ''}`,
  planGratis: 'plan gratis',
  letrasDelMes: (quedan: string, limite: string) => `te quedan ${quedan} de ${limite} letras este mes`,
  cuantasDePago: (n: number) => `${n} ${plural(n, 'pide', 'piden')} plan de pago`,
  clonarEsDePago: 'clonar pide plan de pago',
  clonarOpcion: 'Clonar tu voz…',
  releer: 'Volver a leer sus voces',
  cambiarLlave: 'Cambiar de llave',
  verLlaves: 'Ver tus llaves ↗',
  leyendo: 'Leyendo…',
  quitando: 'Quitando…',
  probando: 'Probando…',
  anadirLlave: 'Añadir llave',
  pegaLlave: 'Pega tu llave',
  clonar: 'Clonar',
  clonarAyuda: (motor: string) =>
    `Una grabación tuya hablando, de 30 s a un minuto, sin música ni ruido de fondo. La voz queda en tu cuenta de ${motor}, privada, y sale en el menú Voz.`
}
