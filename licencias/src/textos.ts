/**
 * Los textos del Worker del cobro en los dos idiomas: sus correos, sus páginas sueltas y sus errores. No usa los
 * diccionarios de la app, que leen un idioma por proceso: aquí cada petición trae el suyo, y se pasa a `textos`.
 *
 * De dónde sale:
 * - La app o la página lo dicen (`idiomaDicho`): la cabecera `x-hermit-idioma`, `?idioma=` en un enlace o, en `/suscribir`
 *   y `/suscripcion`, `idioma` en el cuerpo. Solo entonces un error sale en ese idioma; a quien no lo dice (toda app de
 *   antes), en español. Su `clave` va siempre.
 * - El navegador (`idiomaDelNavegador`), en las páginas sueltas y al pagar desde la página.
 * - La fila de `licencias` (`idioma`, migración 0015): el de sus correos y sus páginas, guardado al crearla.
 *
 * `es` manda y `en` lo copia, con el mismo orden y las mismas etiquetas. La clave de un error (`licencias.fallo`) y el
 * orden de sus datos no cambian una vez publicados: la app puede tener su propia frase para ellos.
 */
import type { Textos } from '../../shared/textos/diccionarios.ts'

export type Idioma = 'es-419' | 'en'

/** El idioma que dice un valor; `undefined` si no dice uno de los dos. */
export function idiomaDe(valor: unknown): Idioma | undefined {
  if (typeof valor !== 'string') return
  if (/^es(?![a-z])/i.test(valor)) return 'es-419'
  if (/^en(?![a-z])/i.test(valor)) return 'en'
}

/** El que dice la app o la página en su petición; `undefined` si no lo dice, como toda app de antes. */
export const idiomaDicho = (req: Request, url: URL): Idioma | undefined =>
  idiomaDe(req.headers.get('x-hermit-idioma')) ?? idiomaDe(url.searchParams.get('idioma'))

/**
 * El del navegador: de los idiomas que pide (`Accept-Language`), el que prefiera de los dos que hay; si no pide ninguno de
 * los dos, inglés, como la app en una computadora en otro idioma. Sin la cabecera, o con `*` (lo que manda Node), español.
 */
export function idiomaDelNavegador(req: Request): Idioma {
  const pide = (req.headers.get('accept-language') ?? '')
    .split(',')
    .map((parte) => {
      const [idioma, ...resto] = parte.split(';').map((x) => x.trim())
      const q = resto.find((x) => x.startsWith('q='))
      return { idioma, q: q ? Number(q.slice(2)) || 0 : 1 }
    })
    .filter((p) => p.idioma && p.idioma !== '*' && p.q > 0)
    .sort((a, b) => b.q - a.q)
  if (!pide.length) return 'es-419'
  for (const p of pide) {
    const suyo = idiomaDe(p.idioma)
    if (suyo) return suyo
  }
  return 'en'
}

const SISTEMAS: Record<string, string> = {
  windows: 'Windows',
  mac: 'Mac con Intel',
  'mac-arm64': 'Mac con Apple Silicon',
  linux: 'Linux'
}
const SYSTEMS: Record<string, string> = {
  windows: 'Windows',
  mac: 'Mac with Intel',
  'mac-arm64': 'Mac with Apple silicon',
  linux: 'Linux'
}

const es = {
  /** El `lang` de las páginas y el `locale` de la de PayPal. */
  lang: 'es',
  paypal: { locale: 'es-XL', anual: 'Hermit - plan anual' },

  // correo.ts y licencias.ts
  correos: {
    hola: 'Hola:',
    pie: 'Hermit, de luchodev · Quién vende, su domicilio y su contacto: https://myhermit.vercel.app/terminos',
    tuCuentaDeIA:
      'Hermit trabaja con tu propia cuenta de IA (Claude, ChatGPT, Gemini, Devin y más), que pagas aparte a su proveedor. Si tienes dudas, responde a este correo.',
    bienvenida: {
      asunto: (clave: string) => `Tu clave de Hermit: ${clave}`,
      paypal: 'PayPal confirmó tu pago: gracias por apoyar a Hermit. Guarda este correo, es donde queda tu clave.',
      manual: 'Confirmamos tu pago: gracias por apoyar a Hermit. Guarda este correo, es donde queda tu clave.',
      clave: (clave: string) => `Tu clave: ${clave}`,
      pegala: (origen: string) =>
        `Pégala en Hermit, en Opciones, y deja de salirte el recordatorio. Si aún no la tienes, descárgala en ${origen}/descargar (Mac: ${origen}/descargar?so=mac; Linux: ${origen}/descargar?so=linux). La clave sirve en dos computadoras a la vez.`
    },
    cuenta: {
      asunto: 'Tu cuenta de Hermit',
      lista: 'Ya tienes tu cuenta de Hermit: con ella entras a la comunidad. Hermit es gratis y lo seguirá siendo.',
      clave: (clave: string) =>
        `Tu clave es ${clave}. Escríbela en Hermit para entrar, y guárdala: con ella entras desde otra computadora (dos a la vez). También queda en Opciones de Hermit.`
    },
    cancelada: {
      asunto: (folio: string) => `Cancelaste tu suscripción a Hermit · folio ${folio}`,
      folio: (folio: string) =>
        `Cancelamos tu suscripción a Hermit. Tu folio de cancelación es ${folio}. PayPal ya no te hará más cobros.`,
      folioHasta: (folio: string, hasta: string) =>
        `Cancelamos tu suscripción a Hermit. Tu folio de cancelación es ${folio}. PayPal ya no te hará más cobros. Hermit sigue abierta hasta el ${hasta}, lo que ya pagaste.`,
      noFuiste: 'Si no fuiste tú, responde a este correo.'
    },
    seAcaba: {
      asunto: (fecha: string) => `Tu año de Hermit se acaba el ${fecha}`,
      noSeRenueva: (fecha: string) =>
        `Tu año de apoyo a Hermit se acaba el ${fecha}. No se renueva solo: no te vamos a cobrar nada.`,
      siguiente: (precio: string, enlace: string) =>
        `Si quieres seguir apoyando, paga el año siguiente (${precio}, IVA incluido) con PayPal: ${enlace}. Tu clave es la misma y el año nuevo empieza cuando se acabe este.`,
      desdeHermit:
        'También lo renuevas desde Hermit: Opciones, Apoyo, «Renovar». Si tienes dudas, responde a este correo.'
    },
    cobro: {
      asunto: (fecha: string) => `Tu próximo cobro de Hermit: ${fecha}`,
      mensual: (fecha: string, precio: string) =>
        `El ${fecha} PayPal te cobrará ${precio} (IVA incluido) por tu suscripción mensual a Hermit.`,
      anual: (fecha: string, precio: string) =>
        `El ${fecha} PayPal te cobrará ${precio} (IVA incluido) por tu suscripción anual a Hermit.`,
      cancelar:
        'Si no quieres que se renueve, cancélala antes de esa fecha en Hermit: Opciones, Suscripción, «Cancelar suscripción». También puedes responder a este correo o escribirnos por WhatsApp. Lo ya pagado sigue valiendo hasta su fecha.'
    }
  },

  // paginas.ts: son HTML, y lo que entra ya va escapado.
  paginas: {
    tuCorreo: 'tu correo',
    correo: (para: string) =>
      `<b>Tu clave también te llega a ${para}</b>, con el enlace para descargar Hermit. Puedes cerrar esta página: la tienes ahí. Si no la ves en unos minutos, revisa spam o promociones.`,
    listo: {
      titulo: '¡Listo!',
      cuerpo: '<p>Tu clave te llega por correo en cuanto se confirme tu pago: pégala en Hermit, en Opciones.</p>'
    },
    gracias: {
      titulo: '¡Gracias por apoyar a Hermit!',
      clave: '<p>Esta es tu clave:</p>',
      copiar: 'Copiar',
      copiada: 'Copiada',
      descargar: 'Descargar Hermit para Windows',
      otros: 'También para <a href="/descargar?so=mac">Mac</a> y <a href="/descargar?so=linux">Linux</a>.',
      pasos: `<li>Instálala. Si Windows dice «Windows protegió tu PC», da clic en <b>Más información</b> y luego en <b>Ejecutar de todas formas</b>.</li>
<li>Ábrela y pega tu clave en Opciones: deja de salirte el recordatorio. Sirve en dos computadoras a la vez.</li>
<li>Conecta tu cuenta de Claude, elige un estilo y escribe el tema.</li>`
    },
    esperando: {
      titulo: 'Esperando tu pago…',
      cuerpo:
        '<p>En cuanto PayPal lo confirme, aquí aparecen tu clave y el instalador. Suele tardar unos segundos.</p>',
      volver: (enlace: string) => `¿Saliste sin pagar? <a href="${enlace}">Volver al pago</a>`
    },
    sinPago: {
      titulo: 'PayPal no confirmó el pago',
      cuerpo:
        '<p>Vuelve a <a href="https://myhermit.vercel.app">myhermit.vercel.app</a> e inténtalo otra vez, o escríbenos desde ahí.</p>'
    },
    enlaceViejo: {
      titulo: 'Este enlace ya no sirve',
      cuerpo:
        '<p>Para apoyar a Hermit, entra a <a href="https://myhermit.vercel.app">myhermit.vercel.app</a>, o responde al correo y te ayudamos.</p>'
    },
    mac: {
      titulo: 'Hermit para Mac',
      descargar: (version: string) => `Descargar Hermit ${version} para Mac`,
      descargarArm: (version: string) => `Descargar Hermit ${version} para Mac con Apple Silicon (M1 o más nuevo)`,
      descargarIntel: (version: string) => `Descargar Hermit ${version} para Mac con Intel (i5, i7 o i9)`,
      elige:
        '<p>Elige la de tu Mac: en el menú de Apple → <b>Acerca de esta Mac</b>, si dice <b>Chip Apple M1</b> o más nuevo, es Apple Silicon; si dice <b>Procesador Intel</b>, es Intel. Las dos piden macOS 13 o más nuevo.</p>',
      pide: '<p>Pide macOS 13 o más nuevo.</p>',
      sinFirma: '<p>Hermit para Mac todavía no lleva la firma de Apple: macOS pide un paso más la primera vez.</p>',
      sinFirmaArm:
        '<p>La de Apple Silicon todavía no lleva la firma de Apple: macOS pide un paso más la primera vez.</p>',
      sinFirmaIntel: '<p>La de Intel todavía no lleva la firma de Apple: macOS pide un paso más la primera vez.</p>',
      pasosSinFirma: `<li>Abre el archivo que se baja y arrastra <b>Hermit</b> a <b>Aplicaciones</b>.</li>
<li>Ábrela. macOS dirá que no puede comprobarla: cierra ese aviso, ve a <b>Configuración del Sistema → Privacidad y seguridad</b> y pulsa <b>«Abrir de todos modos»</b>. Solo la primera vez.</li>
<li>Cuando salga una versión nueva, Hermit te avisa y la bajas aquí otra vez, encima de la que tienes: tus videos y tus hilos se quedan.</li>`,
      pasos: `<li>Abre el archivo que se baja y arrastra <b>Hermit</b> a <b>Aplicaciones</b>.</li>
<li>Ábrela. Las versiones nuevas se ponen solas: Hermit te avisa y basta con «Actualizar».</li>`,
      soloIntel:
        'Para Mac con Intel. En un Mac con M1 o más nuevo también abre: la primera vez, macOS pide instalar Rosetta.'
    }
  },

  // comunidad.ts: las metas que se votan y el aviso de una publicación sin título ni texto.
  metas: {
    firma: 'Hermit firmada por Apple',
    youtube: 'Publicar en YouTube',
    meta: 'Publicar en Instagram y Facebook',
    tiktok: 'Publicar en TikTok',
    tienda: 'La tienda de estilos'
  },
  unaPublicacion: 'una publicación',

  errores: {
    licencias: {
      // comun.ts y rutas.ts
      peticionInvalida: 'Petición inválida.',
      noExiste: 'No existe',
      noAutorizado: 'No autorizado.',
      fallo: 'Algo falló en el cobro de Hermit. Intenta otra vez en un momento.',

      // licencias.ts
      correoInvalido: 'Escribe un correo válido.',
      aceptaTerminos: 'Para unirte, acepta los términos.',
      aceptaCobro: 'Para suscribirte, acepta el cobro automático y los términos.',
      muchosPagos: 'Desde esta conexión ya se hicieron muchos pagos hoy. Prueba mañana.',
      paypalNoAbrio: 'PayPal no pudo abrir el pago. Revisa tu correo e intenta otra vez.',
      suscripcionInvalida: 'Suscripción inválida.',
      otroPlan: 'Esa suscripción no es del plan de Hermit.',
      noVigente: 'Esa suscripción ya no está vigente. Vuelve a pagarla desde la página.',
      otroCorreo: 'La suscripción está a nombre de otro correo.',
      muchasCuentas: 'Desde esta conexión ya se pidieron muchas cuentas hoy. Prueba mañana.',
      correoNoSalio: 'No pudimos mandarte el correo con tu clave. Prueba en un rato.',
      claveMandada: (email: string) =>
        `Te mandamos tu clave a ${email}. Escríbela en Opciones de Hermit, en «Ya apoyo».`,
      yaGratis:
        'Ese correo ya tiene Hermit gratis de por vida. Usa su clave: está en Opciones de Hermit, en la computadora donde te uniste.',
      yaApoya:
        'Ya hay un apoyo activo con ese correo. Usa su clave: te la mandamos por correo y está en Opciones de Hermit.',
      yaCuenta: 'Ese correo ya tiene una cuenta de Hermit. Su clave te llegó por correo, en «Tu cuenta de Hermit».',
      muchasComputadoras: (max: number) =>
        `Esta clave ya se usa en ${max} computadoras. Si cambiaste de computadora, escríbenos y la liberamos.`,
      paypalNoCancelo: 'PayPal no pudo cancelar la suscripción. Intenta otra vez en un momento.',
      tarjetaEnPaypal: 'Esta suscripción se paga con PayPal: cambia tu tarjeta desde tu cuenta de PayPal.',
      faltaCorreo: 'Falta un correo válido.',
      planDesconocido: 'El plan es «mensual» o «anual».',
      yaSeRenueva: 'Ese correo ya tiene un apoyo de PayPal que se renueva solo: no se le suma otro pago a mano.',
      claveDesconocida: 'No encontramos esa clave. Revisa que esté bien escrita.',
      faltaEquipo: 'Falta el identificador de esta computadora.',

      // paypal.ts
      paypalNoDisponible: 'El pago con PayPal no está disponible ahora. Intenta en un rato.',
      paypalSinEnlace: (rel: string) => `PayPal no dio el enlace ${rel}`,
      paypalRespondio: (estado: number) => `PayPal respondió ${estado}`,

      // descargas.ts
      sinVersionWindows: 'Todavía no hay una versión de Hermit para descargar.',
      sinVersion: (so: string) => `Todavía no hay una versión de Hermit para ${SISTEMAS[so] ?? so}.`,
      sinArchivo: 'No se encontró el archivo.',
      noPublicable:
        'El archivo debe ser un instalador de Hermit (.exe, .dmg, .zip de Mac o .AppImage), su .blockmap o latest.yml.',
      parteInvalida: 'Parte inválida.',
      sinFirma: (so: string) =>
        `La última de ${SISTEMAS[so] ?? so} va firmada por Apple: una sin firma no se podría poner encima. Faltan los secretos de Apple en GitHub.`,
      nadaQuePodar: 'No hay versiones registradas: no se poda un bucket vacío.',

      // dictado.ts
      dictadoSoloApoyo: 'El dictado es para quien apoya a Hermit. Apóyalo en Opciones → Apoyo.',
      dictadoEnCurso: 'Ya tienes un dictado en curso.',
      dictadoTope: (minutos: number) => `Ya dictaste los ${minutos} minutos de hoy. Mañana tienes otros ${minutos}.`,
      dictadoLleno: 'El dictado está lleno ahora mismo. Intenta en un momento.',
      dictadoNoDisponible: 'El dictado no está disponible ahora. Intenta más tarde.',
      dictadoSoloCreador: 'Esto solo lo ve el creador de Hermit.',
      dictadoSinLlaves: 'El dictado aún no está listo.',
      dictadoWebSocket: 'El dictado va por WebSocket.',
      dictadoTiempo: 'Se agotó el tiempo del dictado.',
      dictadoFallo: 'No se pudo dictar. Intenta de nuevo.',
      dictadoLargo: 'El dictado es demasiado largo. Intenta uno más corto.',
      dictadoCortado: 'Se cortó la conexión con Deepgram.',
      dictadoSinCuenta: 'Para dictar, abre Hermit con tu cuenta o tu apoyo.'
    },

    comunidad: {
      metaDesconocida: 'Esa meta no está en el roadmap.',
      metaLista: 'Esa meta ya está lista.',
      soloCreador: 'Eso solo lo hace el creador de Hermit.',
      sinPublicacion: 'Esa publicación ya no existe.',
      sinComentario: 'Ese comentario ya no existe.',
      sinCuenta: 'Para entrar a la comunidad, crea tu cuenta gratis de Hermit.',
      noExiste: 'No existe',
      seccionDesconocida: 'Esa sección no existe.',
      eligeSeccion: 'Elige en qué sección va.',
      anunciosSoloCreador: 'En Anuncios solo publica el creador de Hermit.',
      dinosTuNombre: 'Antes, dinos cómo te llamas: así te ven los demás.',
      publicacionVacia: 'Escribe algo o agrega una imagen.',
      topePublicaciones: (cuantas: string, n: number) =>
        `Ya publicaste ${cuantas} ${n === 1 ? 'vez' : 'veces'} hoy. Mañana sigues.`,
      soloQuienPublico: 'Solo quien la escribió puede cambiarla.',
      noQuedaVacia: 'No puede quedar vacía: bórrala.',
      soloQuienPublicoBorra: 'Solo quien la escribió puede borrarla.',
      comentarioVacio: 'Escribe tu comentario o agrega una imagen.',
      topeComentarios: 'Ya comentaste mucho hoy. Mañana sigues.',
      sinRespondido: 'El comentario al que respondes ya no existe.',
      soloQuienComentoBorra: 'Solo quien lo escribió puede borrarlo.',
      reportarLoTuyo: 'No puedes reportar lo tuyo: bórralo.',
      faltaMotivo: 'Dinos por qué lo reportas.',
      topeReportes: 'Ya reportaste mucho hoy. Si algo es grave, escríbele al creador.',
      escribeTuNombre: 'Escribe tu nombre.',
      fotoNoEsImagen: 'La foto debe ser una imagen.',
      creditosFundadores: 'Los créditos de la página son de los Fundadores.',
      tipoDeArchivo: 'Solo se suben imágenes (PNG, JPG, WebP, GIF) y videos (MP4, WebM, MOV).',
      faltaTamano: 'Falta el tamaño del archivo.',
      videoPesado: (peso: string) => `El video pesa más de ${peso}.`,
      imagenPesada: (peso: string) => `La imagen pesa más de ${peso}.`,
      faltaArchivo: 'Falta el archivo.'
    }
  }
}

const en: Textos<typeof es> = {
  lang: 'en',
  paypal: { locale: 'en-US', anual: 'Hermit - annual plan' },

  correos: {
    hola: 'Hi,',
    pie: 'Hermit, by luchodev · Who sells it, their address and how to contact them: https://myhermit.vercel.app/terminos',
    tuCuentaDeIA:
      'Hermit works with your own AI account (Claude, ChatGPT, Gemini, Devin and more), which you pay for separately to its provider. If you have any questions, reply to this email.',
    bienvenida: {
      asunto: (clave) => `Your Hermit key: ${clave}`,
      paypal: 'PayPal confirmed your payment. Thank you for supporting Hermit! Keep this email: it has your key.',
      manual: 'We confirmed your payment. Thank you for supporting Hermit! Keep this email: it has your key.',
      clave: (clave) => `Your key: ${clave}`,
      pegala: (origen) =>
        `Paste it in Hermit, in Settings, and the reminder will stop showing up. If you don’t have Hermit yet, download it at ${origen}/descargar (Mac: ${origen}/descargar?so=mac; Linux: ${origen}/descargar?so=linux). The key works on two computers at a time.`
    },
    cuenta: {
      asunto: 'Your Hermit account',
      lista: 'Your Hermit account is ready: use it to join the community. Hermit is free, and it will stay free.',
      clave: (clave) =>
        `Your key is ${clave}. Type it in Hermit to sign in, and keep it: you can use it to sign in from another computer (two at a time). You can also find it in Hermit’s Settings.`
    },
    cancelada: {
      asunto: (folio) => `You canceled your Hermit subscription · reference ${folio}`,
      folio: (folio) =>
        `We canceled your Hermit subscription. Your cancellation reference is ${folio}. PayPal won’t charge you again.`,
      folioHasta: (folio, hasta) =>
        `We canceled your Hermit subscription. Your cancellation reference is ${folio}. PayPal won’t charge you again. Hermit stays open until ${hasta}, which you already paid for.`,
      noFuiste: 'If this wasn’t you, reply to this email.'
    },
    seAcaba: {
      asunto: (fecha) => `Your year of Hermit ends on ${fecha}`,
      noSeRenueva: (fecha) =>
        `Your year supporting Hermit ends on ${fecha}. It doesn’t renew on its own: we won’t charge you anything.`,
      siguiente: (precio, enlace) =>
        `If you’d like to keep supporting Hermit, pay for the next year (${precio}, VAT included) with PayPal: ${enlace}. Your key stays the same, and the new year starts when this one ends.`,
      desdeHermit:
        'You can also renew from Hermit: Settings, Support, “Renew”. If you have any questions, reply to this email.'
    },
    cobro: {
      asunto: (fecha) => `Your next Hermit payment: ${fecha}`,
      mensual: (fecha, precio) =>
        `On ${fecha}, PayPal will charge you ${precio} (VAT included) for your monthly Hermit subscription.`,
      anual: (fecha, precio) =>
        `On ${fecha}, PayPal will charge you ${precio} (VAT included) for your annual Hermit subscription.`,
      cancelar:
        'If you don’t want it to renew, cancel it before that date in Hermit: Settings, Subscription, “Cancel subscription”. You can also reply to this email or message us on WhatsApp. What you’ve already paid for stays valid until its end date.'
    }
  },

  paginas: {
    tuCorreo: 'your email',
    correo: (para) =>
      `<b>We’re also sending your key to ${para}</b>, with the link to download Hermit. You can close this page: it’s all there. If you don’t see it in a few minutes, check your spam or promotions folder.`,
    listo: {
      titulo: 'All set!',
      cuerpo:
        '<p>You’ll get your key by email as soon as your payment is confirmed: paste it in Hermit, in Settings.</p>'
    },
    gracias: {
      titulo: 'Thank you for supporting Hermit!',
      clave: '<p>This is your key:</p>',
      copiar: 'Copy',
      copiada: 'Copied',
      descargar: 'Download Hermit for Windows',
      otros: 'Also for <a href="/descargar?so=mac">Mac</a> and <a href="/descargar?so=linux">Linux</a>.',
      pasos: `<li>Install it. If Windows says “Windows protected your PC”, click <b>More info</b> and then <b>Run anyway</b>.</li>
<li>Open it and paste your key in Settings: the reminder will stop showing up. It works on two computers at a time.</li>
<li>Connect your Claude account, choose a style and type your topic.</li>`
    },
    esperando: {
      titulo: 'Waiting for your payment…',
      cuerpo:
        '<p>As soon as PayPal confirms it, your key and the installer will show up here. It usually takes a few seconds.</p>',
      volver: (enlace) => `Left without paying? <a href="${enlace}">Go back to the payment</a>`
    },
    sinPago: {
      titulo: 'PayPal didn’t confirm the payment',
      cuerpo:
        '<p>Go back to <a href="https://myhermit.vercel.app">myhermit.vercel.app</a> and try again, or write to us from there.</p>'
    },
    enlaceViejo: {
      titulo: 'This link no longer works',
      cuerpo:
        '<p>To support Hermit, go to <a href="https://myhermit.vercel.app">myhermit.vercel.app</a>, or reply to the email and we’ll help you.</p>'
    },
    mac: {
      titulo: 'Hermit for Mac',
      descargar: (version) => `Download Hermit ${version} for Mac`,
      descargarArm: (version) => `Download Hermit ${version} for Mac with Apple silicon (M1 or newer)`,
      descargarIntel: (version) => `Download Hermit ${version} for Mac with Intel (i5, i7 or i9)`,
      elige:
        '<p>Choose the one for your Mac: in the Apple menu → <b>About This Mac</b>, if it says <b>Chip Apple M1</b> or newer, it’s Apple silicon; if it says <b>Processor Intel</b>, it’s Intel. Both need macOS 13 or newer.</p>',
      pide: '<p>It needs macOS 13 or newer.</p>',
      sinFirma: '<p>Hermit for Mac isn’t signed by Apple yet: macOS asks for one more step the first time.</p>',
      sinFirmaArm:
        '<p>The Apple silicon version isn’t signed by Apple yet: macOS asks for one more step the first time.</p>',
      sinFirmaIntel: '<p>The Intel version isn’t signed by Apple yet: macOS asks for one more step the first time.</p>',
      pasosSinFirma: `<li>Open the downloaded file and drag <b>Hermit</b> to <b>Applications</b>.</li>
<li>Open it. macOS will say it can’t verify it: close that message, go to <b>System Settings → Privacy &amp; Security</b> and click <b>“Open Anyway”</b>. Only the first time.</li>
<li>When a new version comes out, Hermit lets you know and you download it here again, over the one you have: your videos and threads stay.</li>`,
      pasos: `<li>Open the downloaded file and drag <b>Hermit</b> to <b>Applications</b>.</li>
<li>Open it. New versions install themselves: Hermit lets you know, and all you do is click “Update”.</li>`,
      soloIntel:
        'For Mac with Intel. It also opens on a Mac with M1 or newer: the first time, macOS asks you to install Rosetta.'
    }
  },

  metas: {
    firma: 'Hermit signed by Apple',
    youtube: 'Post to YouTube',
    meta: 'Post to Instagram and Facebook',
    tiktok: 'Post to TikTok',
    tienda: 'The style store'
  },
  unaPublicacion: 'a post',

  errores: {
    licencias: {
      peticionInvalida: 'Invalid request.',
      noExiste: 'Not found',
      noAutorizado: 'Not authorized.',
      fallo: 'Something went wrong with Hermit’s billing service. Try again in a moment.',

      correoInvalido: 'Enter a valid email.',
      aceptaTerminos: 'To join, accept the terms.',
      aceptaCobro: 'To subscribe, accept the automatic payments and the terms.',
      muchosPagos: 'There have been too many payments from this connection today. Try again tomorrow.',
      paypalNoAbrio: 'PayPal couldn’t open the payment. Check your email address and try again.',
      suscripcionInvalida: 'Invalid subscription.',
      otroPlan: 'That subscription isn’t for the Hermit plan.',
      noVigente: 'That subscription is no longer active. Pay for it again from the website.',
      otroCorreo: 'The subscription is under a different email.',
      muchasCuentas: 'Too many accounts have been requested from this connection today. Try again tomorrow.',
      correoNoSalio: 'We couldn’t send you the email with your key. Try again in a while.',
      claveMandada: (email) =>
        `We sent your key to ${email}. Type it in Hermit’s Settings, under “I already support Hermit”.`,
      yaGratis:
        'That email already has Hermit free for life. Use its key: it’s in Hermit’s Settings, on the computer where you joined.',
      yaApoya:
        'That email is already supporting Hermit. Use its key: we sent it by email and it’s in Hermit’s Settings.',
      yaCuenta: 'That email already has a Hermit account. We sent you its key by email, in “Your Hermit account”.',
      muchasComputadoras: (max) =>
        `This key is already in use on ${max} computers. If you changed computers, write to us and we’ll free it up.`,
      paypalNoCancelo: 'PayPal couldn’t cancel the subscription. Try again in a moment.',
      tarjetaEnPaypal: 'This subscription is paid through PayPal: change your card in your PayPal account.',
      faltaCorreo: 'A valid email is missing.',
      planDesconocido: 'The plan is “mensual” or “anual”.',
      yaSeRenueva:
        'That email already has PayPal support that renews on its own: a manual payment can’t be added to it.',
      claveDesconocida: 'We couldn’t find that key. Check that it’s typed correctly.',
      faltaEquipo: 'This computer’s identifier is missing.',

      paypalNoDisponible: 'Paying with PayPal isn’t available right now. Try again in a while.',
      paypalSinEnlace: (rel) => `PayPal didn’t provide the ${rel} link`,
      paypalRespondio: (estado) => `PayPal responded ${estado}`,

      sinVersionWindows: 'There’s no version of Hermit to download yet.',
      sinVersion: (so) => `There’s no version of Hermit for ${SYSTEMS[so] ?? so} yet.`,
      sinArchivo: 'The file wasn’t found.',
      noPublicable:
        'The file must be a Hermit installer (.exe, .dmg, .zip for Mac or .AppImage), its .blockmap or latest.yml.',
      parteInvalida: 'Invalid part.',
      sinFirma: (so) =>
        `The latest version for ${SYSTEMS[so] ?? so} is signed by Apple: an unsigned one couldn’t be installed over it. The Apple secrets are missing in GitHub.`,
      nadaQuePodar: 'There are no registered versions: an empty bucket isn’t pruned.',

      dictadoSoloApoyo: 'Dictation is for people who support Hermit. Support it in Settings → Support.',
      dictadoEnCurso: 'You already have a dictation in progress.',
      dictadoTope: (minutos) =>
        `You’ve used today’s ${minutos} minutes of dictation. You get another ${minutos} tomorrow.`,
      dictadoLleno: 'Dictation is full right now. Try again in a moment.',
      dictadoNoDisponible: 'Dictation isn’t available right now. Try again later.',
      dictadoSoloCreador: 'Only Hermit’s creator can see this.',
      dictadoSinLlaves: 'Dictation isn’t ready yet.',
      dictadoWebSocket: 'Dictation works over WebSocket.',
      dictadoTiempo: 'The dictation ran out of time.',
      dictadoFallo: 'Dictation failed. Try again.',
      dictadoLargo: 'The dictation is too long. Try a shorter one.',
      dictadoCortado: 'The connection to Deepgram was lost.',
      dictadoSinCuenta: 'To dictate, open Hermit with your account or your support key.'
    },

    comunidad: {
      metaDesconocida: 'That goal isn’t on the roadmap.',
      metaLista: 'That goal is already done.',
      soloCreador: 'Only Hermit’s creator can do that.',
      sinPublicacion: 'That post no longer exists.',
      sinComentario: 'That comment no longer exists.',
      sinCuenta: 'To join the community, create your free Hermit account.',
      noExiste: 'Not found',
      seccionDesconocida: 'That section doesn’t exist.',
      eligeSeccion: 'Choose a section for it.',
      anunciosSoloCreador: 'Only Hermit’s creator posts in Announcements.',
      dinosTuNombre: 'First, tell us your name: it’s how others will see you.',
      publicacionVacia: 'Write something or add an image.',
      topePublicaciones: (cuantas, n) =>
        `You’ve already posted ${cuantas} ${n === 1 ? 'time' : 'times'} today. You can post again tomorrow.`,
      soloQuienPublico: 'Only the person who wrote it can change it.',
      noQuedaVacia: 'It can’t be left empty: delete it instead.',
      soloQuienPublicoBorra: 'Only the person who wrote it can delete it.',
      comentarioVacio: 'Write your comment or add an image.',
      topeComentarios: 'You’ve commented a lot today. You can comment again tomorrow.',
      sinRespondido: 'The comment you’re replying to no longer exists.',
      soloQuienComentoBorra: 'Only the person who wrote it can delete it.',
      reportarLoTuyo: 'You can’t report your own: delete it instead.',
      faltaMotivo: 'Tell us why you’re reporting it.',
      topeReportes: 'You’ve reported a lot today. If something is serious, write to the creator.',
      escribeTuNombre: 'Enter your name.',
      fotoNoEsImagen: 'The photo must be an image.',
      creditosFundadores: 'The credits on the website are for Founders.',
      tipoDeArchivo: 'You can only upload images (PNG, JPG, WebP, GIF) and videos (MP4, WebM, MOV).',
      faltaTamano: 'The file size is missing.',
      videoPesado: (peso) => `The video is larger than ${peso}.`,
      imagenPesada: (peso) => `The image is larger than ${peso}.`,
      faltaArchivo: 'The file is missing.'
    }
  }
}

/** Los dos diccionarios, para comprobarlos. */
export const DICCIONARIOS = { es, en }

/** Los textos en un idioma: el que guarda una fila (sin él, español) o el de una petición. */
export const textos = (idioma?: string): Textos<typeof es> => (idioma === 'en' ? en : es)

type Errores = (typeof es)['errores']
/** `licencias.fallo`, `comunidad.sinCuenta`: así se manda. Las de `comunidad` se llaman igual en el diccionario de la app. */
export type ClaveError = { [A in keyof Errores]: `${A}.${keyof Errores[A] & string}` }[keyof Errores]
type FraseDe<C> = C extends `${infer A extends keyof Errores}.${infer K}` ? Errores[A][K & keyof Errores[A]] : never
export type DatosError<C extends ClaveError> =
  FraseDe<C> extends (...datos: infer D extends (string | number)[]) => string ? D : []

/** Qué error es, aparte de cómo se dice: su clave y los datos de la frase, en orden. */
export interface DichoError {
  clave: ClaveError
  datos: readonly (string | number)[]
}

/** La frase de un error en un idioma. */
export function fraseError({ clave, datos }: DichoError, idioma?: string): string {
  const [area, suya] = clave.split('.') as [keyof Errores, string]
  const f: unknown = (textos(idioma).errores[area] as Record<string, unknown>)[suya]
  return typeof f === 'function' ? f(...datos) : (f as string)
}
