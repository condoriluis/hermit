import { type Dentro, decir, hora, renglon } from './partes.ts'

// Estas frases van fijas en español, también su hora: el agente las lee así aunque la app esté en inglés.
const enEspanol = (ms: number) => hora(ms, 'es-419')
const descanso = (frenada: boolean) =>
  frenada ? ' Flow frenó esa cuenta: descansa un rato y los pedidos siguientes van más despacio.' : ''

export const es = {
  // server/flow/avisos.ts
  sinCuenta:
    'No hay cuenta de Google conectada: que el usuario conecte una en Opciones → Voz o agregue una en Opciones → Google Flow.',
  sinDerechos:
    'Para mandar imágenes a Flow (referencias o fotogramas), el usuario debe confirmar que tiene sus derechos, en Opciones → Google Flow. No se generó nada.',

  // server/flow/cuentas.ts
  noAbrio: (navegador: string) => `${navegador} no abrió.`,
  noEntraste: (navegador: string) =>
    `No entraste con Google en ${navegador}, o cerraste la ventana antes de llegar a Flow. Vuelve a intentarlo.`,
  cerrasteAntes:
    'Cerraste la ventana antes de que Flow abriera con tu cuenta. Vuelve a intentarlo y ciérrala cuando veas tu foto arriba a la derecha de Flow.',
  sinCorreo: 'Entraste, pero Flow no dijo con qué cuenta. Vuelve a intentarlo.',
  esLaDeLaVoz: (correo: string) => `${correo} es la cuenta de la voz: ya genera en Flow.`,
  maximoDeCuentas: (cuantas: number) =>
    `Ya tienes ${cuantas} cuentas en Flow, contando la de la voz: quita una para agregar otra.`,

  // server/flow/index.ts: las rutas de Opciones y del permiso
  generandoAbrir: (correo: string) => `${correo} está generando: ábrela cuando acabe.`,
  generandoQuitar: (correo: string) => `${correo} está generando: quítala cuando acabe.`,
  faltaCorreo: 'Falta el correo.',
  yaNoEsperaPermiso: 'Ese pedido ya no espera permiso.',
  ocupadoImagenes: 'Hay un pedido en curso en Imágenes.',
  ocupadoGenerando: 'Hermit está generando en Google Flow. Espera a que termine.',
  ocupadoEntrando: 'Hay una ventana abierta para entrar con Google en Flow: termina o ciérrala.',

  // server/flow/index.ts: por qué no salió un pedido
  nadieAutorizo: 'Nadie autorizó el gasto: no se generó nada.',
  noAutorizado: 'El usuario no autorizó gastar créditos en este clip.',
  cancelado: 'Se canceló antes de empezar: no se generó nada.',
  noEsVideoDeVids: 'Lo que bajó de Google Vids no es un video (¿se fue la sesión?).',
  noEsImagenDeGemini: 'Lo que bajó de Gemini no es una imagen (¿se fue la sesión?).',
  noEsLoPedido: 'Lo que bajó de Flow no es lo pedido (¿se fue la sesión?).',
  sinCreditos: (correo: string, quedan: number) => `${correo} ya no tiene créditos para video (le quedan ${quedan}).`,
  saldoSinLeer: (correo: string) => `${correo}: no se pudo leer su saldo y no se gasta a ciegas.`,
  modeloPasaTope: (modelo: string, creditos: number, tope: number) =>
    `${modelo} cuesta ${creditos} créditos y el tope es ${tope}: no se pidió nada. Sube \`tope\` si el usuario lo permite, o usa un modelo más barato.`,
  pasaTope: (error: Dentro): string =>
    `${renglon(es, error)} El pedido no cabe en su tope de créditos: no es cosa de la cuenta ni se reintenta en otra. Súbelo con \`tope\` si el usuario lo permite, o pide un modelo más barato.`,
  falloTecnico: (error: Dentro): string =>
    `${renglon(es, error)} Flow no pudo generarlo (falla técnica, no de contenido) y no cobró: reinténtalo; si vuelve a caer, pide el clip más corto o con menos diálogo.`,
  limitada: (hasta: number) =>
    `Google Flow limitó temporalmente la generación. Vuelve a probar después de las ${enEspanol(hasta)} o elige ChatGPT.`,
  rechazadoSinGasto: (error: Dentro, frenada: boolean): string =>
    `${renglon(es, error)} Flow no aceptó lo que se le pidió (derechos, política de contenido) y no gastó créditos: cámbialo de verdad y pídelo otra vez —si vuelve a caer, una versión 100 % original (sin personajes, marcas ni personas con derechos) es su último intento—; si cae la tercera, Hermit deja esa escena y sigue con las demás.${descanso(frenada)}`,
  rechazadoConGasto: (error: Dentro, creditos: number, frenada: boolean): string =>
    `${renglon(es, error)} Flow cobró ${creditos} créditos aunque no lo hizo. No lo pidas otra vez sin decírselo al usuario.${descanso(frenada)}`,
  rechazadoSinSaber: (error: Dentro, frenada: boolean): string =>
    `${renglon(es, error)} No se pudo comprobar si gastó créditos. No lo pidas otra vez sin decírselo al usuario.${descanso(frenada)}`,
  rechazadoVids: (error: Dentro): string =>
    `${renglon(es, error)} No se sabe si gastó el cupo de Vids de la cuenta: no lo pidas otra vez sin decírselo al usuario.`,
  ningunaPuede: (correo: string, error: Dentro): string =>
    `${correo ? `${correo}: ${renglon(es, error)} ` : ''}Ninguna cuenta de Google puede generarlo ahora. No se gastó nada. Para tener más, el usuario puede agregar cuentas en Opciones → Google Flow.`,

  // server/flow/pagina.ts
  sinSesion:
    'Flow ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla (la de la voz en Opciones → Voz; las demás, agregándola otra vez en Opciones → Google Flow).',
  sinAportar: 'No pude cambiar «Ayudar a mejorar Flow». No se generó nada.',
  menuCerrado: 'el menú de la cuenta no llegó a abrirse',
  sinSaldo: (error: Dentro, pantalla: string, menu: string, captura: string): string =>
    [
      decir(es, error),
      pantalla && `pantalla: «${pantalla}»`,
      menu && `menú: «${menu}»`,
      captura && `captura: ${captura}`
    ]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 290),
  sinProyecto:
    'Flow no dejó crear un proyecto. Si es la primera vez, ábrelo una vez con esta cuenta (Opciones → Google Flow → Abrir Flow) y acepta su aviso.',
  sinSegundos: (segundos: number) => `No pude poner el video en ${segundos} s en Flow. No se generó nada.`,
  sinModelo: (modelo: string, hay: string) => `Flow ya no tiene ${modelo}. Hoy tiene: ${hay}. No se generó nada.`,
  sinCosto: 'Flow no dijo cuánto cuesta. No se generó nada.',
  sinReferencia: (ruta: string, aviso: string) => `Flow no tomó la referencia ${ruta}${aviso}.`,
  sinHuecos: 'Flow no enseñó los huecos de los fotogramas. No se generó nada.',
  sinPrimerFotograma: (ruta: string, aviso: string) => `Flow no tomó el primer fotograma, ${ruta}${aviso}.`,
  sinUltimoFotograma: (ruta: string, aviso: string) => `Flow no tomó el último fotograma, ${ruta}${aviso}.`,
  rechazo: (aviso: string) => `Flow rechazó el pedido${aviso}`,
  noEmpezo: (aviso: string) => `Flow no empezó a generar${aviso}.`,
  noLoGenero: (dicho: string) => `Flow no lo generó: ${dicho}`,
  noAcabo: (minutos: number) => `Flow no acabó en ${minutos} minutos.`,
  descargaCancelada: 'Edge canceló la descarga.',
  noBajo: 'Lo generado no bajó en 2 minutos.',
  cuestaMas: (creditos: number, tope: number) => `Cuesta ${creditos} créditos y el tope es ${tope}. No se generó nada.`,
  frenoAlPreparar: (error: Dentro, aviso: string): string =>
    `Flow frenó la cuenta al preparar: ${decir(es, error)}${aviso}`,
  noPreparo: (error: Dentro, aviso: string): string => `Flow no preparó el pedido (${decir(es, error)})${aviso}.`,
  panelEncima: 'Flow dejó un panel abierto encima del compositor.',
  frenoAlEnviar: (error: Dentro, aviso: string): string =>
    `Flow frenó la cuenta al enviar el prompt: ${decir(es, error)}${aviso}`,
  noEnvio: (error: Dentro, aviso: string): string => `Flow no envió el prompt (${decir(es, error)})${aviso}.`,

  // server/flow/gemini.ts
  geminiSinSesion: 'Gemini ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla.',
  geminiLimite: 'Gemini frenó a la cuenta por límite de imágenes. No se generó nada.',
  geminiNoQuiso: 'Gemini no quiso generar esa imagen (su contenido). No es de la cuenta: cambia el pedido.',
  geminiTarde: 'Gemini no terminó la imagen a tiempo. No se generó nada.',
  geminiSinArchivo: 'La descarga de Gemini no dejó archivo.',

  // server/flow/vids.ts
  vidsSinSesion:
    'Google Vids ya no tiene la sesión de esta cuenta de Google: vuelve a conectarla (la de la voz en Opciones → Voz; las demás, agregándola otra vez en Opciones → Google Flow).',
  vidsSinArchivo: 'Google Vids no dejó crear un archivo con esta cuenta. No se generó nada.',
  vidsSinPanel: 'Google Vids no abrió su panel de video con IA. No se generó nada.',
  vidsSinSubir: 'Google Vids no enseñó de dónde subir la imagen. No se generó nada.',
  vidsNoDejoSubir: (ruta: string) => `Google Vids no dejó subir la referencia ${ruta}. No se generó nada.`,
  vidsSinReferencia: (ruta: string) => `Google Vids no tomó la referencia ${ruta}. No se generó nada.`,
  vidsSinSegundos: (segundos: number) => `No pude poner el video en ${segundos} s en Google Vids. No se generó nada.`,
  vidsSinResolucion: (dice: string) => `Google Vids no está en 720p (dice «${dice}»). No se generó nada.`,
  vidsNoEmpezo: (aviso: string) => `Google Vids no lo empezó: ${aviso}`,
  vidsNoLoGenero: (aviso: string) => `Google Vids no lo generó: ${aviso}`,
  vidsNoAcabo: (minutos: number) => `Google Vids no acabó en ${minutos} minutos.`,
  vidsNoEsVideo: (status: number) => `Lo que bajó de Google Vids no es un video (respondió ${status}).`
}
