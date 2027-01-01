export const es = {
  // server/redes/index.ts
  redesRoto: (_causa: string) =>
    `Tus redes guardadas están dañadas y no se pueden leer. Pídele a Hermit en un chat que las repare o empiece de cero, y reinicia; mientras, no se programa nada, para no repetir lo que ya estaba.`,
  seCorto: 'Se cortó a la mitad: revisa en la red si quedó antes de reintentar.',
  videoCambio: 'El video cambió (o ya no está) después de ponerlo en la cola: no se subió.',
  subiendo: (destino: string) => `Se está subiendo un video a ${destino}. Espera a que termine.`,
  escribiendoTexto: 'Un agente está escribiendo el texto de un video para redes. Espera a que termine.',
  entrandoConGoogle: 'Estás iniciando sesión con Google en Edge. Espera a que termine.',
  fueraDeLaCarpeta: 'Fuera de la carpeta',
  faltaTokenCloudflare: 'Pega el token de Cloudflare.',
  unaSolaCuenta: 'Esa red no admite varias cuentas.',
  cuentaNoExiste: 'Esa cuenta no existe.',
  cuentaYaNoExiste: 'Esa cuenta ya no existe.',
  cuentaQuitada: 'Se quitó la cuenta mientras se subía: revisa en TikTok si quedó.',
  estiloNoExiste: 'No existe ese estilo',
  destinoNoExiste: 'Ese destino no existe.',
  cupoYoutube: (n: number) =>
    `YouTube admite unas ${n} subidas al día (su API tiene cupo diario). Baja «por día» o pon «cada N días».`,
  sinRedes: 'Conecta una red en Opciones antes de programar.',
  noDescartado: 'Ese video no está descartado',
  noEnCola: 'Ese video no está en la cola ni falló',
  noSeQuito: (red: string, causa: string) => `No pude quitarlo de ${red}: ${causa}`,
  // server/redes/limpieza.ts
  agenteEnCarpeta: 'un agente trabaja en su carpeta',
  // server/redes/textos.ts
  sinQuienEscriba: 'Hermit escribe estos textos con Claude, Codex u OpenCode, y no tienes ninguno en Opciones',
  codexSinModelos: 'Codex no tiene modelos ahora',
  sinTexto: (agente: string) => `${agente} no devolvió el texto`,
  noEsDelEstilo: 'No es un video de este estilo',
  // server/redes/nube.ts
  faltaNube: 'Falta tu nube: móntala en Opciones → Redes → Instagram.',
  nubeSinLlegar: (causa: string) => `No llegué a la nube de Hermit: ${causa}`,
  nubeRespondio: (status: number) => `La nube de Hermit respondió ${status}`,
  nubeEstrenando:
    'Tu nube aún se está estrenando: Cloudflare tarda unos minutos la primera vez. Prueba otra vez en un momento.',
  // server/redes/instagram.ts
  sinVideoEnNingunLado: 'La nube no tiene el video, y en el disco ya no está (o cambió): no se puede reintentar.',
  falloEnLaNube: 'Falló en la nube',
  // nube/src/index.ts: el Worker manda estas claves con su frase en español. Una nube de otra versión puede no conocerlas,
  // o tener otras: no se renombran.
  nubeNo: 'No',
  nubeNoExiste: 'No existe',
  nubeSinVideo: 'Ese video no está en la nube.',
  nubeSinToken: 'Falta el token de Instagram: pégalo en Hermit, en ⚙ Opciones → Redes.',
  tokenSinPermiso: 'Ese token no tiene permiso para publicar. Genéralo con instagram_business_content_publish marcado.',
  instagramNoProceso: (causa: string) => `Instagram no pudo procesar el video: ${causa}`,
  instagramDijo: (causa: string) => `Instagram: ${causa}`,
  instagramRespondio: (status: number) => `Instagram: respondió ${status}`,
  instagramSinLlegar: (causa: string) => `No llegué a Instagram: ${causa}`,
  // Las tres de arriba, al probar un token.
  instagramDijoToken: (causa: string) =>
    `Instagram no aceptó ese token (Instagram: ${causa}). Cópialo entero, sin espacios.`,
  instagramRespondioToken: (status: number) =>
    `Instagram no aceptó ese token (Instagram: respondió ${status}). Cópialo entero, sin espacios.`,
  instagramSinLlegarToken: (causa: string) =>
    `Instagram no aceptó ese token (No llegué a Instagram: ${causa}). Cópialo entero, sin espacios.`,
  // Y al renovarlo.
  renovarDijo: (causa: string) => `Instagram no renovó el token: ${causa}`,
  renovarRespondio: (status: number) => `Instagram no renovó el token: respondió ${status}`,
  renovarSinLlegar: (causa: string) => `Instagram no renovó el token: no llegué (${causa})`,
  renovarSinToken: 'Instagram no renovó el token: respondió sin token',
  // server/redes/cloudflare.ts
  cloudflareSinLlegar: (causa: string) => `No llegué a Cloudflare: ${causa}`,
  cloudflareRespondio: (status: number) => `Cloudflare respondió ${status}`,
  cloudflareNoAcepto: 'Cloudflare no aceptó ese token. Créalo con el enlace de Hermit y cópialo entero.',
  cloudflareSinCuenta: 'Ese token no tiene permiso sobre ninguna cuenta. Créalo otra vez con el enlace de Hermit.',
  faltaR2: 'Falta activar R2 en tu cuenta de Cloudflare (el paso 2). Actívalo y vuelve a pulsar «Montar».',
  sinBucket: (causa: string) => `No pude crear el bucket R2: ${causa}`,
  // server/redes/navegador.ts
  sinNavegador:
    'No encontré Microsoft Edge ni Chrome: son los navegadores con los que Hermit publica. Instala uno o bájalo desde Herramientas de Hermit.',
  edgeSinDepuracion: 'Edge no abrió su depuración: no pude conectar con él.',
  // server/redes/tiktok.ts: en qué paso falló, con lo que dijo el navegador; y lo que Hermit sabe explicar, ya con su paso.
  tiktokSubir: (causa: string) => `Al subir el video: ${causa}`,
  tiktokTexto: (causa: string) => `Al escribir el texto: ${causa}`,
  tiktokHora: (causa: string) => `Al poner la hora: ${causa}`,
  tiktokConfirmar: (causa: string) => `Al confirmar: ${causa}`,
  tiktokSinSesion: 'La sesión de TikTok se cerró: vuelve a conectarla en Opciones.',
  tiktokSinArchivo: 'Al subir el video: No encontré dónde elegir el archivo.',
  tiktokTextoMal: 'Al escribir el texto: El texto no quedó como debía en TikTok.',
  tiktokSinProgramacion: 'Al poner la hora: No pude marcar «Programación».',
  tiktokSinFecha: 'Al poner la hora: No encontré la fecha ni la hora: TikTok cambió su página.',
  tiktokVisibilidad: 'Al poner la hora: La visibilidad no es «Todo el mundo».',
  tiktokDiaLejano: (dia: string) => `Al poner la hora: TikTok todavía no deja programar para el ${dia}.`,
  tiktokHoraMal: (puesto: string) => `Al poner la hora: La hora no quedó: ${puesto}.`,
  tiktokSinConfirmar: 'Al confirmar: TikTok no confirmó la programación.',
  tiktokNoSale: (cuando: string) => `Al confirmar: En la lista de TikTok no sale programado para el ${cuando}.`,
  // server/redes/youtube.ts
  youtubeRoto: (_causa: string) =>
    `Tus subidas de YouTube guardadas están dañadas y no se pueden leer. Pídele a Hermit en un chat que las repare o empiece de cero, y reinicia; las subidas de Shorts no se repiten solas.`,
  datosInvalidos: 'Datos inválidos',
  youtubeSinSesion: 'La sesión de YouTube se cerró: vuelve a conectar el canal en Opciones → YouTube.',
  youtubeFaltaAutorizar: 'Falta autorizar la programación del canal: en «YouTube», abajo, «Autorizar programación».',
  youtubeSinPermiso:
    'El canal no autorizó programar publicaciones. En Opciones → Redes → YouTube, pulsa «Autorizar programación» y la cola sigue sola.',
  youtubeSinArchivo: 'El video ya no está en el disco: no se puede subir a YouTube.',
  videoVacio: 'El video está vacío.',
  youtubeNoSalio: 'YouTube no lo publicó a su hora. Revísalo en YouTube Studio.',
  youtubeSinFecha: 'El video quedó privado sin fecha de publicación. Revísalo en YouTube Studio.',
  youtubeBorrado: 'El video ya no está en YouTube. ¿Lo borraste en Studio?'
}
