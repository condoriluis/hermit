import { plural } from '../../../../shared/textos/diccionarios.ts'

export const es = {
  // Redes.tsx: lo que se repite
  lista: (nombres: string[]) =>
    nombres.join(', ').replace(/, ([^,]+)$/, (_, u: string) => (/^i/i.test(u) ? ` e ${u}` : ` y ${u}`)),
  mirando: 'Mirando…',
  conectar: 'Conectar',
  quitarCuenta: 'Quitar cuenta',
  // Redes.tsx: Opciones → Redes, una red con varias cuentas
  cuentasDe: (n: number) => `${n} ${plural(n, 'cuenta', 'cuentas')} · cada una con su sesión, su cola y su ritmo.`,
  primeraCuenta: 'Conecta tu primera cuenta.',
  anadirCuenta: 'Añadir cuenta',
  cuentas: (n: number) => `${n} ${plural(n, 'cuenta', 'cuentas')}`,
  plegar: 'Plegar',
  verCuentas: 'Ver cuentas',
  // Redes.tsx: Opciones → Redes, la fila de una cuenta
  tokenCaduca: (dia: string) => `El token caduca el ${dia}. Genera otro y pégalo con «Cambiar de cuenta».`,
  tokenCaducaPor: (dia: string, causa: string) =>
    `El token caduca el ${dia} (${causa}). Genera otro y pégalo con «Cambiar de cuenta».`,
  tokenSinRenovar: (causa: string) =>
    `${causa}. Se vuelve a intentar sola; si sigue fallando, genera otro token y pégalo con «Cambiar de cuenta».`,
  abrir: (pagina: string) => `Abrir ${pagina}`,
  cambiarCanal: 'Cambiar de canal',
  conectarCanal: 'Conectar canal',
  verPerfil: 'Ver perfil ↗',
  cambiarCuenta: 'Cambiar de cuenta',
  sinEntrar: (red: string) => `${red} (sin entrar)`,
  salenYDonde: (horas: string[]) =>
    `Salen a las ${horas.join(', ')}. Se cambia en «Mis videos» → Ritmo de publicación.`,
  entraConGoogle: 'Entra con Google en la ventana de Edge…',
  entraEnNavegador: 'Inicia sesión en el navegador…',
  entraEnEdge: 'Inicia sesión en la ventana de Edge…',
  abriendo: 'Abriendo…',
  cuenta: 'Cuenta',
  conectarOtraVez: 'Conectar otra vez',
  googleAyuda:
    'Google no deja entrar desde una app. Al terminar en Edge, la ventana se cierra y la sesión pasa sola a Hermit.',
  qrAyuda: (red: string) =>
    `Lo más rápido: «Usar código QR» con la app de ${red} en tu teléfono. Si entras con Google, se abre Edge para ese paso.`,
  seCerro: 'Se cerró la sesión: conéctala otra vez. Lo que espera en su cola sigue solo.',
  seCerroDe: (cuenta: string) =>
    `Se cerró la sesión de ${cuenta}: conéctala otra vez. Lo que espera en su cola sigue solo.`,
  sinArchivo: 'Su archivo ya no está en el disco, pero el video ya está en la red: se reintenta o se quita desde aquí.',
  quitarTitulo: (cuenta: string, red: string) => `¿Quitar la cuenta ${cuenta} de ${red}?`,
  quitarAyuda:
    'Su sesión se borra y lo que espera en su cola se olvida; lo que ya salió se queda en el historial. Para volver a usarla, añádela otra vez y entra con ella.',
  // Redes.tsx: pegar el token de Instagram
  appOtra:
    '<b>Otra cuenta · Tu app de Instagram.</b> Publicas con tu propia app de Meta: sin revisión de Meta y en público, porque es tuya.',
  appPaso:
    '<b>Paso 2 de 2 · Tu app de Instagram.</b> Publicas con tu propia app de Meta: sin revisión de Meta y en público, porque es tuya.',
  appProfesional:
    'Tu cuenta de Instagram tiene que ser profesional: en Instagram, Configuración → Tipo de cuenta y herramientas → Cambiar a cuenta profesional (de creador o de empresa). Es gratis.',
  appCrear:
    'Entra a <meta/> con tu Facebook y crea una app (por ejemplo, «Hermit») con el caso de uso «Administrar mensajes y contenido en Instagram», sin portafolio comercial.',
  appCuenta:
    'En ese caso de uso, abre «Configuración de la API con el inicio de sesión de Instagram» → «Generar tokens de acceso» → «Agregar cuenta», y entra con tu Instagram. Si te pide un rol: en Roles de la app, añade tu cuenta como evaluador de Instagram y acepta la invitación en Instagram (Configuración → Apps y sitios web).',
  appToken:
    'Pulsa «Generar token», cópialo y pégalo aquí. Hermit lo prueba al momento y lo renueva solo cada día: no caduca.',
  pegaInstagram: 'Pega el token de Instagram',
  probando: 'Probando…',
  // Redes.tsx: montar la nube
  nubePaso:
    '<b>Paso 1 de 2 · Tu nube.</b> Instagram no programa ni recibe el archivo: baja el video de una dirección pública a su hora. Esa dirección es tu nube, en tu cuenta de Cloudflare: publica aunque tu computadora esté apagada, y cada video se borra al salir.',
  nubeCuenta: 'Crea tu cuenta gratis en <cloudflare/> y confirma tu correo.',
  nubeR2:
    'Activa <r2/>, donde esperan los videos. Pide una tarjeta, pero no cobra hasta pasar de 10 GB, y Hermit borra cada video al publicarlo.',
  nubeToken:
    'Abre <enlace>este enlace</enlace>, que ya trae los permisos. Baja hasta «Continuar», pulsa «Crear token» y cópialo.',
  nubePegar: 'Pégalo aquí. Hermit monta tu nube en menos de un minuto y la pone al día con cada versión.',
  pegaCloudflare: 'Pega el token de Cloudflare',
  montando: 'Montando…',
  montar: 'Montar mi nube',
  // Redes.tsx: la barra de los videos de un estilo
  mirandoRedes: 'Mirando qué hay en redes…',
  sinRedes: 'Para programar estos videos en TikTok o Instagram, conecta tu cuenta en ⚙ Opciones → Redes.',
  programarFaltan: (n: number) => `Programar los que faltan (${n})`,
  noFalta: 'No falta ninguno',
  hashtagsFijos: 'Hashtags fijos',
  anadir: 'Añadir…',
  // Redes.tsx: el estado de cada video en cada red
  versionNueva: 'Versión nueva, sin programar',
  versionNuevaAyuda:
    'Este archivo cambió después de programarlo, y la versión de antes sigue en la red. Si quieres esta también, va con «Programar los que faltan».',
  sinProgramar: 'Sin programar',
  listoAyuda: 'Listo: no le falta nada en tus redes',
  faltaEn: (red: string) => `Falta en ${red}`,
  descartarAyuda: (red: string) =>
    `Descartar: no se sube a ${red}, y «Programar los que faltan» no lo vuelve a proponer`,
  subiendoA: (red: string) => `Subiendo a ${red}…`,
  enCola: (red: string) => `${red}, en cola`,
  enColaPara: (red: string, cuando: string) => `${red}, en cola · ${cuando}`,
  falloEn: (red: string) => `Falló en ${red}`,
  verCaptura: 'Ver',
  verCapturaAyuda: 'Lo que se veía en la página al fallar',
  reintentarAyuda: (error: string) => `${error}\nVolver a intentarlo`,
  descartadoEn: (red: string) => `Descartado en ${red}`,
  descartadoAyuda: (red: string) => `Lo descartaste: no se sube a ${red}.`,
  deshacerAyuda: (red: string) => `Vuelve a faltar en ${red}: va con «Programar los que faltan»`,
  salioEl: (cuando: string) => `Salió el ${cuando}`,
  saleEl: (cuando: string) => `Sale el ${cuando}`,
  publicadoEn: (red: string) => `${red} · publicado`,
  programadoEn: (red: string, cuando: string) => `${red} · ${cuando}`,
  // Redes.tsx: el resumen de «Mis videos»
  estados: {
    fallaron: (n: number) => `${n} ${plural(n, 'falló', 'fallaron')}`,
    faltan: (n: number) => `${n} ${plural(n, 'falta', 'faltan')}`,
    enCola: (n: number) => `${n} en cola`,
    listos: (n: number) => `${n} ${plural(n, 'listo', 'listos')}`
  },
  todoProgramado: (n: number, donde: string, ultimo: string) =>
    `<b>Todo programado.</b> ${plural(n, 'El video ya está', `Los ${n} videos ya están`)} en ${donde}; el último sale el ${ultimo}.`,
  todoSalio: (n: number, donde: string) =>
    `<b>Todo programado.</b> ${plural(n, 'El video ya está', `Los ${n} videos ya están`)} en ${donde}, y ya salieron.`,
  videos: 'Videos ·',
  verTodos: 'Ver todos',
  verEstos: 'Ver solo estos',
  colaSola: 'Los de la cola los sube Hermit solo.',
  revisar: (n: number) => `Revisar y programar (${n})`,
  revisarAyuda: 'Eliges cuáles van ahora; cada uno, al siguiente hueco libre',
  // Redes.tsx: el calendario de cada red (`posts`, solo en Facebook)
  hoy: 'hoy',
  horaSalio: (hora: string) => `${hora} · salió`,
  horaProgramado: (hora: string) => `${hora} · programado`,
  diaAyuda: (dia: string, n: number, porDia: number, posts: boolean) =>
    `${dia}: ${n} de ${porDia} ${posts ? 'posts' : 'videos'}`,
  dePosts: (red: string) => `${red} · posts`,
  hoySalieron: (salieron: number, n: number) =>
    salieron === n ? `hoy ${plural(n, 'ya salió', `ya salieron los ${n}`)}.` : `hoy salieron ${salieron} de ${n}.`,
  nadaProgramado: (cuando: string, posts: boolean) =>
    `nada programado. El siguiente ${posts ? 'post' : 'video'} sale el ${cuando}.`,
  sinHuecos: (porDia: number, posts: boolean, dia: string, cuando: string) =>
    `${porDia} ${posts ? 'posts' : 'videos'} al día hasta el <b>${dia}</b>. El siguiente sale el ${cuando}.`,
  primerHueco: (cuando: string, posts: boolean, dia: string) =>
    `primer hueco el <hueco>${cuando}</hueco>, ahí va el siguiente. Hay ${posts ? 'posts' : 'videos'} hasta el ${dia}.`,
  // Redes.tsx: la notificación al acabar una tanda
  tandaBien: 'Redes: todo programado ✓',
  tandaAcabo: 'Redes: terminó de programar',
  tandaTodos: (n: number, redes: string) =>
    `${plural(n, 'El video quedó programado', `Los ${n} videos quedaron programados`)} en ${redes}. Todo bien.`,
  tandaAlgunos: (n: number, redes: string) => `${n} ${plural(n, 'video', 'videos')} ya en ${redes}.`,
  tandaFallaron: (n: number) => `${n} ${plural(n, 'falló', 'fallaron')}: en «Mis videos» está «Reintentar».`,
  tandaEsperan: (n: number) =>
    plural(
      n,
      '1 sigue en la cola: sale solo cuando entre en el calendario de su red, o al volver a conectarla.',
      `${n} siguen en la cola: salen solos cuando entren en el calendario de su red, o al volver a conectarla.`
    ),
  // Redes.tsx: los avisos de la barra lateral
  enPausa: 'Redes en pausa: redes.json dañado',
  sesionCerrada: (red: string) => `${red}: se cerró la sesión`,
  sesionCerradaAyuda: 'Conéctala otra vez en Opciones → Redes. Lo que espera en su cola sigue solo.',
  fallaron: (n: number, estilo: string) => `${n} ${plural(n, 'falló', 'fallaron')} en redes · ${estilo}`,
  fallaronAyuda: (estilo: string) => `En los videos de ${estilo} está qué falló y «Reintentar»`,
  fallaronSinArchivo: (n: number) => `${n} ${plural(n, 'falló', 'fallaron')} en redes · sin archivo`,
  fallaronSinArchivoAyuda:
    'Su archivo ya no está en el disco, pero el video ya está en la red: en Opciones → Redes está qué falló, «Reintentar» y la ✕',
  // Redes.tsx: elegir los que van y su texto
  programarEn: (redes: string) => `Programar en ${redes}`,
  escribiendoTextos: (listos: number, n: number) => `El agente escribe los textos… ${listos} de ${n}.`,
  quedaronSinTexto: (n: number) => `${n} quedaron sin texto: escríbelos a mano.`,
  programarAyuda:
    'Elige qué videos subir ahora: los que no marques siguen esperando. En cada uno eliges a qué cuentas va y cae en el siguiente hueco libre de su calendario; si ya va a otro destino, lleva su mismo texto.',
  fijosPuestos: 'Los hashtags fijos del estilo ya van puestos.',
  marcados: (n: number, total: number) => `${n} de ${total} marcados`,
  escribiendo: 'Escribiendo…',
  marcalo: 'Márcalo y el agente escribe su texto.',
  noSeEscribio: (causa: string) => `No se pudo escribir solo (${causa}). Escríbelo tú:`,
  sinTexto: 'Este video quedó sin texto: escríbelo tú.',
  textoDelVideo: 'El texto del video',
  anadirHashtag: 'Añadir hashtag…',
  vaA: 'Va a:',
  quitarDestino: 'Quitar este destino',
  anadirDestino: 'Añadir este destino',
  sinDestino: 'Sin destino: este no se programa.',
  programando: 'Programando…',
  programar: (n: number) => `Programar ${n}`,

  // Ritmos.tsx
  ritmo: {
    conecta: 'Conecta TikTok, Instagram o YouTube en Opciones → Redes para elegir a qué ritmo salen.',
    ahora: (resumen: string) => `· ahora ${resumen}`,
    /** La frase con los campos dentro. `posts`, solo en Facebook. */
    campos: (porDia: number, cadaDias: number, posts: boolean) =>
      `<porDia/>${posts ? plural(porDia, 'post', 'posts') : plural(porDia, 'video', 'videos')} cada<cadaDias/>${plural(cadaDias, 'día', 'días')}${
        cadaDias > 1 ? ', desde el<inicio/>' : ''
      }, ${plural(porDia, 'a las', 'el primero a las')}<desde/>${porDia > 1 ? 'y uno cada<cadaMin/>min' : ''}`,
    porDia: 'Por día',
    cadaDias: 'Cada cuántos días',
    primerDia: 'Primer día',
    horaPrimero: 'Hora del primero',
    minutos: 'Minutos entre uno y otro',
    salen: (horas: string[]) =>
      `Salen a las ${horas.length > 1 ? `${horas.slice(0, -1).join(', ')} y ${horas.at(-1)}` : horas[0]}. Vale para lo que programes después; lo ya programado no cambia hasta que lo decidas.`,
    cambian: (n: number) =>
      `${plural(n, '1 publicación que aún no sale va', `${n} publicaciones que aún no salen van`)} con otro ritmo, o dejan huecos.`,
    pasar: 'Pasar al ritmo nuevo',
    fijas: (n: number) =>
      `${plural(n, '1 ya está en TikTok y se queda', `${n} ya están en TikTok y se quedan`)} a su hora: TikTok no deja cambiarla desde Hermit. Las que aún esperan en la cola sí se mueven.`,
    movidas: (n: number) =>
      plural(n, 'Listo: 1 publicación cambió de hora.', `Listo: ${n} publicaciones cambiaron de hora.`),
    pasarTitulo: (red: string) => `Pasar ${red} al ritmo nuevo`,
    pasarAyuda: (n: number, resumen: string) =>
      `${plural(n, 'La publicación que aún no sale cambia', `Las ${n} publicaciones que aún no salen cambian`)} de hora: van, en el mismo orden, a los huecos de «${resumen}», desde el primero libre.`,
    noSeRepite: 'Lo que ya está en la red no se vuelve a subir: solo cambia su hora.',
    fijasQuedan: (n: number) =>
      `${plural(n, 'La que ya está en TikTok se queda', `Las ${n} que ya están en TikTok se quedan`)} como están.`
  },

  // PasarVideo.tsx
  pasar: {
    accion: 'Pasar a video',
    renderizando: 'Renderizando…',
    anterior: 'Movimiento anterior',
    anteriorDe: (imagen: string) => `Movimiento anterior de ${imagen}`,
    siguiente: 'Movimiento siguiente',
    siguienteDe: (imagen: string) => `Movimiento siguiente de ${imagen}`,
    autoAyuda: 'Automático: el que elige su nombre',
    auto: 'Auto',
    detener: 'Detener la previa',
    escuchar: (pista: string, segundos: number) => `Escuchar «${pista}» (${segundos} s)`,
    musicaDe: (imagen: string) => `Música de ${imagen}`,
    pista: 'Pista de música',
    pistaAyuda: 'La pista de música de este video',
    yMas: (n: number) => `y ${n} más…`,
    loteAyuda: 'Cada imagen se mueve a su manera: es su propio video. Con ‹ › le cambias el movimiento a una sola.',
    movimientoTodas: 'Movimiento para todas',
    movimiento: 'Movimiento',
    automatico: 'Automático',
    automaticoAyuda: 'Cada imagen elige el suyo por su nombre',
    todosCon: (movimiento: string) => `Todos con «${movimiento}»`,
    automaticoLote:
      '«Automático» deja que cada una elija el suyo; con ‹ › de cada mini-video le pones uno distinto a esa imagen.',
    duracion: 'Duración',
    duracionAyuda: 'Duración del video en segundos',
    duraLoMismo: 'El video dura lo que elijas; la música, si la lleva, dura lo mismo.',
    volumen: 'Volumen',
    volumenAyuda: 'Volumen de la música',
    musicaDeFondo: 'Música de fondo',
    conMusica: 'Con música',
    sinMusica: 'Sin música',
    repartir: 'Repartir al azar',
    alAzar: 'Al azar',
    escucharMusica: 'Escuchar la música',
    seGenera: 'La música se genera para esa imagen y esa duración; la primera vez puede tardar unos segundos.',
    biblioteca:
      'Las pistas son de `data/musica/`, sin copyright; puedes añadir o quitar archivos ahí. Cada una suena el tramo exacto del video.',
    /** Cómo se enseña cada categoría de `shared/tipos-musica.ts`: su id es la palabra en español, que está guardada. */
    categorias: {
      Enérgica: 'Enérgica',
      'De fondo': 'De fondo',
      Neutra: 'Neutra',
      Cinemática: 'Cinemática',
      General: 'General'
    }
  }
}
