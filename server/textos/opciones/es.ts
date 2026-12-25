import { plural } from '../../../shared/textos/diccionarios.ts'

/** «Pillow, NumPy y rembg», sin repetidos. */
const lista = (xs: readonly string[]) => [...new Set(xs)].join(', ').replace(/, ([^,]*)$/, ' y $1')

/** Lo que dice el servidor de Opciones: la computadora, lo que se instala, el apoyo y el radar. */
export const es = {
  // server/abrir.ts
  faltaRuta: 'Falta la ruta que abrir.',
  noExiste: (ruta: string) => `No existe: ${ruta}`,
  fueraDeHermit: 'Solo se puede abrir lo que está en las carpetas de Hermit.',
  // server/almacenamiento.ts
  elegidaNoEsCarpeta: (ruta: string) => `La carpeta elegida no es una carpeta: ${ruta}`,
  descargasNoEsCarpeta: (ruta: string) => `La carpeta de descargas no es una carpeta: ${ruta}`,
  sinEscribir: (ruta: string) => `No se puede escribir en ${ruta}.`,
  existeYNoEsCarpeta: (ruta: string) => `${ruta} ya existe y no es una carpeta.`,
  carpetaConDatos: (ruta: string) => `La carpeta ${ruta} ya tiene datos. Elige una carpeta vacía.`,
  raizDelDisco: 'Elige una carpeta, no la raíz del disco.',
  dentroDeHermit: 'Esa carpeta está dentro de Hermit. Elige otra.',
  dentroDeLoQueSeMueve: 'Esa carpeta está dentro de lo que se va a mover. Elige otra.',
  sinEspacio: (ruta: string, necesita: string, libre: string) =>
    `No hay espacio en ${ruta}: hacen falta ${necesita} y quedan ${libre}.`,
  moviendoYa: 'Ya se están moviendo las descargas. Espera a que termine.',
  moviendo: 'Hermit está moviendo sus descargas. Espera a que termine.',
  // server/chromium.ts
  sinChromiumWindows:
    'Para entrar con Google hace falta Chrome, Edge o Brave: Firefox no deja pasar la sesión a Hermit. Instala Chrome desde google.com/chrome o bájalo desde Herramientas de Hermit, y vuelve a intentarlo.',
  sinChromiumMac:
    'Para entrar con Google hace falta Google Chrome (o Microsoft Edge): Safari no deja pasar la sesión a Hermit. Instálalo desde google.com/chrome o bájalo desde Herramientas de Hermit, y vuelve a intentarlo.',
  sinChromiumLinux:
    'No encontré Google Chrome ni Microsoft Edge: instala uno para entrar con Google, o bájalo desde Herramientas de Hermit.',
  // server/comando.ts, server/requisitos.ts y server/equipo.ts
  salioConCodigo: (programa: string, codigo: string) => `${programa} salió con código ${codigo}`,
  medirSalio: (codigo: number) => `medir.py salió con ${codigo}`,
  // server/equipo.ts
  faltaPythonHermit: 'Antes hay que descargar el Python de Hermit (Herramientas de video).',
  midiendo: 'Hermit está midiendo tu equipo. Espera unos segundos.',
  // server/licencia.ts
  sinConexion: 'No hay conexión con el cobro de Hermit. Revisa tu internet e intenta otra vez.',
  cobroRespondio: (status: number) => `El cobro de Hermit respondió ${status}.`,
  sinSuscripcion: 'No hay una suscripción en esta computadora.',
  // server/opciones.ts
  llaveRechazada: 'Google no aceptó esa llave.',
  llaveRechazadaPor: (motivo: string) => `Google no aceptó esa llave: ${motivo}`,
  googleRespondio: (status: number) => `Google respondió ${status}.`,
  tokenCaducado: 'Meta no aceptó ese token: caducó o no es válido.',
  tokenRechazado: (motivo: string) => `Meta no aceptó ese token: ${motivo}`,
  metaRespondio: (status: number) => `Meta respondió ${status}.`,
  tokenSinPagina:
    'El token vale, pero no ve ninguna Página de Facebook vinculada a una cuenta profesional de Instagram. Vincula una Página a tu Instagram y genera el token con los permisos instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement y business_management.',
  // server/requisitos.ts: cada pieza, con lo que hace y cómo se consigue a mano
  piezas: {
    ffmpeg: { nombre: 'FFmpeg', para: 'Arma, mide y comprime los videos. Lo usan todos los estilos.' },
    python: { nombre: 'Python', para: 'Corre los scripts de los estilos de video.' },
    paquetes: {
      nombre: 'Paquetes de Python',
      para: (nombres: readonly string[], usos: readonly string[]) => `${lista(nombres)}: ${lista(usos)}.`
    },
    navegador: {
      nombre: 'Navegador',
      para: 'Un Chrome propio para que el agente abra páginas y para entrar con Google (Flow, la voz y las redes) en un equipo sin Chrome ni Edge. Si ya tienes uno, no hace falta.',
      aMano: 'Instala Google Chrome o Chromium desde el centro de software o google.com/chrome.'
    },
    pythonHermit: {
      nombre: 'Python de Hermit',
      para: 'El transcriptor y yt-dlp, con sus modelos: bajar y transcribir el video del tema y tu voz (con una tarjeta NVIDIA, Whisper; sin ella, Parakeet, rápido en el procesador). Se baja una vez y ocupa unos 6 GB (unos 10 con NVIDIA).'
    },
    chatgpt: {
      nombre: 'ChatGPT (Codex)',
      para: 'Opcional. Hace las portadas y las imágenes de los videos; sin él, salen sin imágenes generadas.',
      aMano: 'Conecta tu cuenta de ChatGPT en Opciones → Agentes → Codex, o usa una llave de API.'
    },
    mejora: {
      nombre: 'Parakeet',
      para: 'Transcribe tu voz unas cinco veces más rápido en una computadora sin NVIDIA.'
    }
  },
  /** Para qué es cada paquete de Python. */
  usos: {
    imagenes: 'imágenes',
    powerpoint: 'PowerPoint',
    pdf: 'PDF',
    sonido: 'sonido',
    color: 'el color de las imágenes',
    capturas: 'capturas',
    recortes: 'recortes',
    voz: 'voz',
    leerTexto: 'leer texto en imágenes'
  },
  // server/requisitos.ts: lo que se encontró o lo que falta
  ffmpegViejo: (version: string, minimo: number) =>
    `Tienes FFmpeg ${version} y hace falta ${minimo}.0 o uno más nuevo: Hermit baja el suyo.`,
  faltan: (cuales: readonly string[]) => `${plural(cuales.length, 'Falta', 'Faltan')} ${cuales.join(', ')}`,
  sinMirar: 'No se pudo mirar qué tiene',
  antesPython: 'Antes hace falta Python',
  conLlave: 'con llave de API',
  conectado: 'conectado',
  // server/requisitos.ts: en qué va la instalación
  bajandoPython: 'Bajando Python',
  preparandoPaquetes: 'Preparando los paquetes',
  instalandoPaquetes: 'Instalando los paquetes',
  bajandoChrome: 'Bajando Chrome',
  instalandoChrome: 'Instalando Chrome',
  bajandoPaquete: (nombre: string, cuanto: string, unidad: string) =>
    `Bajando ${nombre} (${cuanto.replace('.', ',')} ${unidad})`,
  bajandoModelo: (nombre: string) => `Bajando el modelo ${nombre}`,
  instalando: (nombre: string) => `Se está instalando ${nombre}. Espera a que termine.`,
  actualizandoYtDlp: 'Se está poniendo al día yt-dlp. Espera a que termine.',
  // server/requisitos.ts: por qué falló
  sinLeerFfmpeg: (status: number) => `No se pudieron leer los envases de FFmpeg (${status})`,
  sinFfmpegPara: (plataforma: string) => `La última versión de FFmpeg ya no trae build para ${plataforma}`,
  sinEjecutableChrome: 'Se bajó, pero no apareció el ejecutable de Chrome',
  sinBajar: (url: string, status: number) => `No se pudo bajar ${url} (${status})`,
  instaladoSinAparecer: 'Se instaló, pero no aparece. Cierra Hermit y vuelve a abrirlo.',
  // server/radar/index.ts y server/radar/proponer.ts
  escribeTema: 'Escribe un tema.',
  claudeNoRespondio: (motivo: string) => `Claude no respondió (${motivo}); van solo las búsquedas de Google Noticias.`,
  sinLista: 'no devolvió una lista',
  sinRespuesta: 'no devolvió nada',
  // server/radar/leer.ts y server/radar/rastrear.ts: van entre paréntesis o tras «No respondió:»
  paginaEstado: (status: number, url: string) => `${status} en ${url}`,
  noEsPagina: (tipo: string) => `no es una página (${tipo})`,
  feedVacio: 'el feed no trae entradas',
  xSinPosts: 'FxTwitter no trajo posts',
  trendingCambio: 'GitHub Trending cambió: no hay filas',
  // server/radar/probar.ts
  noEsFuente: 'Escribe la dirección de una página, una cuenta de X (@cuenta) o unas palabras para buscar.',
  direccionInvalida: 'Esa dirección no es válida.',
  paginaNoRespondio: (motivo: string) => `La página no respondió (${motivo}).`,
  fuenteIncompleta: 'Le faltan datos o no tiene una dirección válida.',
  traeHackerNews: 'Lo más votado de Hacker News',
  traeGithub: 'Los proyectos del día en GitHub',
  noEsFeed: 'No es un feed: pega la dirección de la página y lo busco.',
  noticias: (n: number) => `${n} ${plural(n, 'noticia', 'noticias')}`,
  feedSinNoticias: 'El feed responde, pero no trae noticias.',
  articulosEnlazados: (n: number) => `${n} ${plural(n, 'artículo enlazado', 'artículos enlazados')}`,
  paginaSinArticulos: 'La página responde, pero no se ven artículos en ella.',
  postsRecientes: (n: number) => `${n} ${plural(n, 'post reciente', 'posts recientes')}`,
  cuentaSinPosts: 'No se encontraron posts de esa cuenta.',
  noRespondio: (motivo: string) => `No respondió (${motivo}).`
}
