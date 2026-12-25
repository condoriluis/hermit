import { plural, sinPunto } from '../../../../shared/textos/diccionarios.ts'

const cuantos = (creditos: number) => `${creditos} ${plural(creditos, 'crédito', 'créditos')}`

export const es = {
  // Flow.tsx: los derechos de las imágenes
  derechosTitulo: 'Derechos de tus imágenes',
  derechosConfirmo: 'Confirmo',
  derechosAyuda:
    'Para que el personaje y el estilo salgan iguales, Hermit sube a Google Flow tus imágenes de referencia, y al subirlas acepta en tu nombre lo que Flow pide. Confirma que:',
  derechosTienes: 'Tienes los derechos necesarios de las imágenes que mandas, incluido el contenido de menores.',
  derechosNoDanas: 'No generas contenido que infrinja los derechos de otras personas, ni que engañe, hostigue o dañe.',
  derechosPolitica: 'Cumples la <enlace>Política de Uso Prohibido de Google</enlace>.',

  // Flow.tsx: el permiso para gastar créditos
  permisoTitulo: 'Google Flow pide permiso',
  permisoAviso: (modelo: string) => `Un video quiere generar un clip de 8 s con ${modelo}. Espera tu autorización.`,
  permisoTexto: (creditos: number) =>
    `Un video quiere generar un clip de 8 s con <modelo/>. Cuesta ${creditos ? cuantos(creditos) : 'créditos'} y se ${plural(creditos, 'descuenta', 'descuentan')} de tus cuentas de Google Flow. No se genera nada hasta que lo autorices.`,
  permisoTodos: (creditos: number) => `Permitir los clips de este video por 30 min (hasta ${cuantos(creditos)})`,
  permitirClips: 'Permitir los clips',
  generarClip: 'Generar el clip',

  // Flow.tsx: cómo está cada cuenta
  porQue: {
    creditos: 'Sin créditos de video',
    frenada: 'Flow la frenó',
    sesion: 'Sin sesión',
    navegador: 'Fallo del navegador',
    limite: 'Límite de imágenes'
  },
  /** `deGemini`: cuántas de ellas son de Gemini. */
  imagenes: (n: number, deGemini: number) =>
    `${n} ${n === 1 ? 'imagen' : 'imágenes'}${deGemini ? ` (${deGemini} Gemini)` : ''}`,
  videos: (n: number) => `${n} ${n === 1 ? 'video' : 'videos'}`,
  gasto: (videos: string, creditos: number, imagenes: string) =>
    `${videos} (${cuantos(creditos)})${imagenes ? ` · ${imagenes}` : ''}`,
  hoyDeCuenta: (hechos: string[]) => `hoy ${hechos.join(' y ')}`,
  sinLeer: 'créditos sin leer',
  noSeLeyo: (motivo: string) => `sin leer · ${motivo}`,
  reintenta: (hora: string) => `reintenta ${hora}`,
  minimo: (creditos: number) => `mínimo ${cuantos(creditos)}`,
  creditos: (n: number) => cuantos(n),
  seRenuevan: (hora: string) => `se renuevan a las ${hora}`,
  losDelMes: (dia: string) => `los del mes se renuevan el ${dia}`,
  vidsSinCupo: (dia: string) => `Google Vids sin cupo hasta el ${dia}`,
  vidsFrenada: (hora: string) => `Google Vids la frenó hasta las ${hora}`,
  vuelveAProbar: (hora: string) => `vuelve a probar a las ${hora}`,
  generando: 'Generando',
  lista: 'Lista',
  listaDeLaVoz: 'Lista · la de la voz',
  leido: (hora: string) => `Leído a las ${sinPunto(hora)}.`,

  // Flow.tsx: los menús del compositor
  imagenesCon: (modelo: string) => `Imágenes: ${modelo}`,
  imagenesSin: 'Imágenes: sin generar',
  imagenesEntrando: (navegador: string) => `Imágenes: entra con Google en ${navegador}…`,
  geminiGratis: 'Google Gemini · gratis',
  flowGratis: 'Google Flow · gratis',
  conectarGoogle: 'Conectar tu cuenta de Google (Flow y Gemini)…',
  confirmarDerechos: 'Confirmar derechos',
  confirmarDerechosAyuda: 'Para mandar referencias a Google Flow',
  clipsCon: (modelo: string) => `Clips: ${modelo}`,
  clipsDelEstilo: 'Clips: los del estilo',
  loDelEstilo: 'Lo que diga el estilo',
  losDelEstilo: 'Los del estilo',
  porClip: 'Google Flow · por clip de 8 s',
  cupoPropio: 'Google Vids · su propio cupo, sin créditos',

  // Flow.tsx: Opciones → Google Flow
  conectada: (correo: string) => `Cuenta ${correo} conectada con éxito a Google Flow`,
  conectadaSinCorreo: 'Cuenta de Google conectada con éxito a Google Flow',
  /** `porLeer`: si falta leer alguna, lo que queda es un mínimo. */
  resumen: (cuentas: number, quedan: number, porLeer: boolean, enFila: number) =>
    `Veo y Nano Banana con ${cuentas === 1 ? 'una cuenta' : `${cuentas} cuentas`} · ${porLeer ? (quedan ? `al menos ${cuantos(quedan)}` : 'créditos por leer') : `${plural(quedan, 'queda', 'quedan')} ${cuantos(quedan)}`}${enFila ? ` · generando ${enFila}` : ''}`,
  sinCuentas: 'Conecta arriba la cuenta de la voz o agrega aquí una cuenta de Google.',
  entrando: (navegador: string) => `Entra con Google en la ventana de ${navegador}…`,
  agregarCuenta: 'Agregar cuenta',
  agregandoAyuda:
    'Al llegar a Flow, acepta su aviso si te lo enseña y cierra la ventana: la cuenta queda en Hermit. Cada cuenta gratis da 50 créditos al día; cuando una se queda sin ellos, Hermit sigue con otra.',
  uso: (hoy: string, mes: string) => `Hoy: ${hoy} · este mes: ${mes}`,
  quitarPausas: 'Quitar pausas',
  quitarPausasAyuda: 'Quita la pausa a todas las cuentas para que puedan generar de inmediato si tienen créditos.',
  leyendoCreditos: 'Leyendo créditos…',
  actualizarCreditos: 'Actualizar créditos',
  actualizarCreditosAyuda: 'Abre el Flow de cada cuenta, sin ventana, y lee cuánto le queda. No gasta.',
  prioritaria: '★ Prioritaria',
  cuenta: 'Cuenta',
  abrirFlow: 'Abrir Flow',
  quitarPausa: 'Quitar pausa (Reanudar)',
  usarPrimero: 'Usar primero (Prioritaria)',
  quitarPrioridad: 'Quitar prioridad',
  volverAConectar: 'Volver a conectar',
  quitarDeHermit: 'Quitar de Hermit',
  plegar: (n: number) => `Plegar a los primeros ${n}`,
  verOtras: (n: number) => plural(n, 'Ver la otra cuenta', `Ver las otras ${n} cuentas`),
  aportar: 'Ayudar a mejorar Flow',
  aportarAyuda:
    'Encendido, Google usa lo que generes para mejorar sus productos y su IA, y sus revisores pueden verlo. Se aplica en tu siguiente pedido. La primera vez, abre Flow y acepta su aviso.',
  tengoDerechos: 'Tengo los derechos de las imágenes que mando',
  tengoDerechosAyuda:
    'Sin esto, Flow solo recibe texto: no puede repetir tu personaje ni seguir el estilo de tu video.',
  quitarTitulo: 'Quitar la cuenta',
  quitarTexto: (correo: string) =>
    `Hermit deja de generar con ${correo} y borra su sesión. Lo que ya generó sigue en su Flow. Para volver a usarla, agrégala otra vez.`,
  desconectada: (correo: string) => `Cuenta ${correo} desconectada de Google Flow`
}
