import { plural } from '../../../../shared/textos/diccionarios.ts'

const CLAUDE_EN_OPCIONES = '«Optimizado» va con Claude: se puede elegir al conectar tu cuenta de Claude en Opciones.'

export const es = {
  // Composer.tsx: los modelos
  grupoOpenCodeGratis: 'OpenCode · gratis',
  grupoOpenCodePago: 'OpenCode · de pago (de tu saldo, por millón de tokens)',
  grupoPiGratis: 'Pi · beta · gratis',
  grupoPiPago: 'Pi · beta · de pago (por millón de tokens)',
  modelo: 'Modelo',
  modeloDe: (modelo: string) => `Modelo: ${modelo}`,
  esfuerzo: 'Esfuerzo',
  esfuerzoDe: (esfuerzo: string) => `Esfuerzo: ${esfuerzo}`,
  sinElegir: 'sin elegir',
  // Composer.tsx: «Uso»
  uso: 'Uso',
  usoAyuda: 'Memoria de este chat y tu plan',
  chatCasiLleno: 'Chat casi lleno',
  memoria: 'Memoria de este chat',
  casiLlena: 'Casi llena',
  queda: (porcentaje: number) => `Queda ${porcentaje} %`,
  memoriaNota:
    'Es lo que el agente recuerda de esta conversación. Si se llena, resume lo antiguo solo y sigue trabajando.',
  resumirAhora: 'Resumir ahora',
  // Composer.tsx: los desplegables
  buscar: 'Buscar',
  buscarEnLista: 'Buscar en la lista',
  nadaConEseNombre: 'Nada con ese nombre',
  informacion: (de: string) => `Información: ${de}`,
  // Composer.tsx: el campo
  skill: (nombre: string) => `Skill: ${nombre}`,
  comando: (nombre: string) => `Comando: ${nombre}`,
  /** En la etiqueta de un archivo sin extensión, en mayúsculas. */
  archivo: 'archivo',
  mensaje: 'Mensaje para el agente',
  otroMensaje: 'Escribe otro mensaje: no para al agente',
  esperaUnMomento: 'Espera un momento',
  seEstaMandando: 'Lo que escribiste se está mandando.',
  seEstaSubiendo: 'Se está subiendo un archivo.',
  loQueEscribias: (texto: string) => `Lo que escribías: ${texto}`,
  imagenes: (n: number) => `${n} ${plural(n, 'imagen', 'imágenes')}`,
  recuperarlo: 'Recuperarlo',
  adjuntarArchivos: 'Adjuntar archivos',
  deMisImagenes: 'De Mis imágenes',
  adjuntarDeMisImagenes: 'Adjuntar de Mis imágenes',
  subiendo: 'Subiendo…',
  escOtraVez: 'Esc otra vez para parar',
  enviar: 'Enviar',
  enviarEnter: 'Enviar (Enter)',
  enviarSinParar: 'Enviar sin parar al agente (Enter)',
  detener: 'Detener',
  detenerFondo: 'Detener lo que corre en segundo plano',
  // composer-teclas.ts: la marca de un mensaje mandado a mitad del turno
  marcas: {
    entrePasos: 'Lo leerá entre pasos',
    alAcabar: 'En cola: lo leerá al acabar el turno',
    enviado: 'Enviado'
  },
  // Dictado.tsx
  dictado: {
    dictar: 'Dictar el mensaje',
    dictarAyuda: 'Dictar (hasta un minuto). Tu voz se manda a Deepgram para pasarla a texto; no se guarda.',
    terminar: 'Terminar el dictado',
    escuchando: 'Escuchando · tu voz va a Deepgram',
    abriendo: 'Abriendo el micrófono…',
    pasando: 'Pasando a texto…',
    sinGrabar: 'Este navegador no deja grabar audio.',
    sinLeer: 'No se pudo leer lo que contestó el dictado.',
    cortado: 'Se cortó el dictado. Si acabas de actualizar Hermit, reinicia el backend.',
    sinConectar: 'No se pudo conectar el dictado.',
    tardo: 'El dictado tardó demasiado en conectarse.',
    permiso: 'Deja que Hermit use el micrófono para dictar.',
    sinMicrofono: 'No se pudo abrir el micrófono.'
  },
  // EntregaPieza.tsx. `pide` y `cierre` van juntos en un mensaje de la persona al agente.
  entrega: {
    presentacion: {
      titulo: () => 'Presentación lista',
      cierre: 'Cuando acabes, vuelve a exportar la presentación.',
      cambios: {
        corta: {
          texto: 'Hazla más corta',
          pide: 'Hazla más corta: quita las diapositivas que sobren y deja lo esencial, sin perder el mensaje ni el cierre.'
        },
        visual: {
          texto: 'Más visual',
          pide: 'Hazla más visual: más imágenes y menos texto por diapositiva, con el mismo contenido.'
        },
        estilo: {
          texto: 'Cambia el estilo',
          pide: 'Cambia el estilo visual: otros colores, tipografía y distribución, manteniendo el contenido y las imágenes que sirvan.'
        }
      }
    },
    imagen: {
      titulo: (n: number) => (n > 1 ? 'Imágenes listas' : 'Imagen lista'),
      cierre: 'Cuando acabes, deja las imágenes nuevas en la carpeta.',
      cambios: {
        otra: {
          texto: 'Genera otra',
          pide: 'Genera otra imagen con el mismo encargo, con una composición o estilo distinto.'
        },
        estilo: {
          texto: 'Cambia el estilo',
          pide: 'Cambia el estilo visual de la imagen, manteniendo el tema y el encargo.'
        }
      }
    },
    articulo: {
      titulo: () => 'Artículo listo',
      cierre: 'Cuando acabes, vuelve a publicar el artículo.',
      cambios: {
        reescribe: {
          texto: 'Reescribe el artículo',
          pide: 'Reescribe el artículo: mejor estructura y textos más claros y contundentes, sin perder el tema ni las fuentes.'
        },
        tono: {
          texto: 'Cambia el tono',
          pide: 'Cambia el tono del artículo (más cercano, más técnico o más divulgativo), manteniendo los datos y las fuentes.'
        },
        seo: {
          texto: 'Mejora el SEO',
          pide: 'Mejora el SEO del artículo: título, extracto, subtítulos y palabras clave, sin perder el contenido.'
        }
      }
    },
    publicacion: {
      titulo: () => 'Publicación lista',
      cierre: 'Cuando acabes, vuelve a dejarla como borrador con lista.mjs.',
      cambios: {
        reescribe: {
          texto: 'Reescribe el texto',
          pide: 'Reescribe el texto de la publicación: más gancho en la primera línea y un cierre con llamada a la acción, sin perder el tema.'
        },
        imagen: {
          texto: 'Cambia la imagen',
          pide: 'Genera otra imagen para la publicación, con una composición o estilo distinto.'
        },
        tono: {
          texto: 'Cambia el tono',
          pide: 'Cambia el tono de la publicación (más cercano, más técnico o más directo), manteniendo el tema.'
        }
      }
    }
  },
  descargar: {
    powerpoint: 'Descargar PowerPoint',
    pdf: 'Descargar PDF',
    imagen: 'Descargar imagen'
  },
  bajarloComo: (nombre: string) => `Bajarlo como «${nombre}»`,
  abrirArticulo: 'Abrir el artículo en tu blog',
  verEnProduccion: 'Ver en producción ↗',
  verEnCarpeta: 'Ver en la carpeta',
  algunCambio: '¿Algún cambio?',
  otraVersion: 'Haz otra versión',
  otraVersionAyuda: 'La hace en una carpeta nueva junto a esta: la versión de ahora se queda como está',
  agenteTrabajando: 'El agente está trabajando: cuando termine, puedes pedir otro.',
  // gasto-del-hilo.ts y GastoDelHilo.tsx
  gasto: {
    todo: 'Tiempo, costo y tokens',
    boton: (nombre: string, valor: string) => `Tiempo, costo y tokens. ${nombre}: ${valor}`,
    tiempo: 'Tiempo de trabajo',
    costo: 'Costo',
    sinCosto: (turnos: number) =>
      `Sin contar ${plural(turnos, 'un turno', `${turnos} turnos`)} sin costo: se cortaron antes de saberlo, fueron el primero tras retomar el hilo o su modelo de Codex no tenía precio`,
    creditos: (n: number) => `${n} ${plural(n, 'crédito', 'créditos')}`,
    creditosDeFlow: (n: number) => `${n} ${plural(n, 'crédito', 'créditos')} de Flow`,
    videosDeFlow: (n: number) => `${n} ${plural(n, 'video', 'videos')} de Google Flow en este chat`,
    leidos: 'Tokens leídos',
    tokensLeidos: (cifra: string) => `${cifra} ${cifra === '1' ? 'token leído' : 'tokens leídos'}`,
    escritos: 'Tokens escritos',
    tokensEscritos: (cifra: string) => `${cifra} ${cifra === '1' ? 'token escrito' : 'tokens escritos'}`
  },
  // LimitesContexto.tsx: el plan
  plan: {
    tuPlan: (agente: string) => `Tu plan de ${agente}`,
    sinLimites: 'El proveedor no informa límites del plan.',
    sinPlanOpenCode:
      'Sin OpenCode Go: el uso gratis tiene un tope que OpenCode no publica ni deja ver, y es de tu computadora: cambiar de cuenta no lo repone. Al acabarse, vuelve solo en unas horas o al día siguiente. Los modelos de pago se cobran de tu saldo.',
    fallo: 'No se pudieron consultar los límites.',
    consultando: 'Consultando límites…',
    conLlave:
      'Pagas con tu llave de API: se cobra por uso y no hay límites del plan. Para verlos, cambia a «Tu suscripción» en Opciones → Agentes.',
    /** Como la llama el servidor, que aquí se dice más corta. */
    sesionLarga: 'Sesión de 5 horas',
    sesion: 'Sesión',
    disponible: (porcentaje: number) => `${porcentaje}% disponible`,
    barra: (agente: string, ventana: string) => `${agente}: ${ventana}, disponible`,
    seRestablece: (cuanto: string) => `↻ Se restablece en ${cuanto}`,
    sinFecha: '↻ Sin fecha de reinicio',
    porActualizar: '↻ Pendiente de actualizar'
  },
  // LimitesContexto.tsx: Google Flow
  flow: {
    motivos: {
      creditos: 'Sin créditos',
      frenada: 'Flow la frenó',
      sesion: 'Sin sesión',
      navegador: 'Fallo del navegador',
      limite: 'Límite de imágenes'
    },
    generando: 'Generando',
    descansa: (motivo: string, hora: string) => `${motivo} · vuelve a probar a las ${hora}`,
    sinLeerPor: (fallo: string) => `Sin leer: ${fallo}`,
    reintenta: (hora: string) => `reintenta ${hora}`,
    porLeerDesde: (hora: string) => `↻ Se renovaron a las ${hora}: por leer`,
    seRenuevan: (hora: string) => `↻ Se renuevan a las ${hora}`,
    sinLeer: 'sin leer',
    minimo: (creditos: number) => `mínimo ${creditos}`,
    creditos: (n: number) => `${n} ${plural(n, 'crédito', 'créditos')}`,
    barra: (correo: string) => `${correo}: créditos de Flow`,
    leyendo: 'Leyendo…',
    actualizar: 'Actualizar',
    actualizarAyuda: 'Abre el Flow de cada cuenta, sin ventana, y lee cuánto le queda. No gasta.',
    porLeer: 'Créditos por leer',
    alMenos: (creditos: number) => `Al menos ${creditos} ${plural(creditos, 'crédito', 'créditos')}`,
    quedan: (creditos: number) => plural(creditos, 'Queda 1 crédito', `Quedan ${creditos} créditos`),
    alMenosClips: (n: number) => `Al menos ${n} ${plural(n, 'clip', 'clips')} en Lite`,
    alcanzanClips: (n: number) => `Alcanzan para ${n} ${plural(n, 'clip', 'clips')} en Lite`,
    noAlcanzan: 'No alcanzan para un clip en Lite',
    cuentas: (n: number) => `${n} ${plural(n, 'cuenta', 'cuentas')}`,
    cuentasSinLeer: (n: number) => `${n} sin leer`,
    gastoDelChat: (creditos: number, clips: number) =>
      `Este chat gastó ${creditos} en ${clips} ${plural(clips, 'clip', 'clips')}`,
    masCuentas: (n: number) => `Y ${n} ${plural(n, 'cuenta', 'cuentas')} más, en Opciones → Google Flow.`
  },
  // Modelos.tsx
  modelos: {
    ayuda: 'Qué modelo hace cada tarea',
    modo: 'Modo',
    optimizado: 'Optimizado',
    botonOptimizado: '✦ Optimizado',
    avanzado: 'Avanzado',
    botonAvanzado: (modelo: string, esfuerzo: string) => `Avanzado · ${modelo} ${esfuerzo}`,
    vaConClaude: 'Va con Claude: conecta tu cuenta en Opciones',
    principal: 'Hilo principal',
    principalPara: 'Lo que escribe, decide y arma',
    medido: 'medido',
    notaChatGPT: `Con tu cuenta de ChatGPT, el hilo va en uno de sus modelos: GPT-6.1 Terra, si no eliges otro. ${CLAUDE_EN_OPCIONES}`,
    notaOpenCode: `Con tu cuenta de OpenCode, el hilo va en uno de sus modelos gratis: Big Pickle, si no eliges otro. ${CLAUDE_EN_OPCIONES}`,
    notaSinClaude: (agente: string) =>
      `Sin Claude, el hilo va con ${agente}, en el modelo que elijas. ${CLAUDE_EN_OPCIONES}`,
    notaAvanzado:
      'Tus elecciones se quedan para esta card. «Optimizado» vuelve a lo medido o, si la skill no se ha medido, a lo último que elegiste.',
    notaMedido:
      'Lo que medimos como mejor en cada tarea: misma calidad por menos tiempo y dinero. Pasa el ratón por «medido» para ver la prueba.',
    notaSinMedir:
      'Esta skill aún no se ha medido: el hilo va en lo último que elegiste a mano (o en Opus high, si nunca elegiste), y sus subagentes, en lo que diga la skill.'
  },
  // Referencia.tsx. Las sugerencias se mandan tal cual, como un mensaje de la persona.
  sugerencias: {
    elemento: {
      grande: 'Hazlo más grande',
      mover: 'Muévelo para que no tape nada importante',
      despues: 'Que aparezca un poco después',
      color: 'Cámbiale el color para que combine con la escena'
    },
    escena: { corta: 'Hazla más corta', movimiento: 'Dale más movimiento', entrada: 'Cambia cómo entra' },
    tramo: { quitar: 'Quita este tramo', ritmo: 'Dale más ritmo', musica: 'Baja la música aquí' }
  },
  quitarElegido: 'Quitar lo elegido',
  escribeQueCambiar: 'Escribe qué cambiar: el agente sabrá de qué hablas.',
  // contexto-estudio.ts: lo elegido, en su etiqueta y en el globo del mensaje
  elegido: {
    /** `mas`: cuántos clips más hay elegidos. */
    clip: (id: string, mas: number) => `Clip ${id}${mas ? ` y ${mas} más` : ''}`,
    union: (a: string, b: string) => `Unión de ${a} y ${b}`,
    escena: (n: number) => `Escena ${n}`,
    tramo: 'Tramo',
    conTexto: (que: string, texto: string) => `${que} «${texto}»`,
    capas: { audio: 'Audio', texto: 'Texto', imagen: 'Imagen', efecto: 'Efecto', sub: 'Subtítulo' },
    que: {
      texto: 'Texto',
      imagen: 'Imagen',
      video: 'Video',
      tresD: '3D',
      dibujo: 'Dibujo',
      forma: 'Forma',
      elemento: 'Elemento',
      lineaDeVoz: 'Línea de voz'
    }
  },
  // borradores.ts
  borradoresSinGuardar: 'Tus borradores no se están guardando',
  borradoresSinSitio: 'No queda espacio para guardarlos. Manda o copia lo que escribiste antes de cerrar Hermit.',
  // Encargo.tsx y AppNuevo.tsx: lo elegido en los selectores
  encargo: {
    elegido: (cuanto: string) => `Lo elegido: ${cuanto}`,
    cambiar: 'Lo que elegiste. Ábrelo para cambiarlo',
    cerrar: 'Cerrar',
    delPrincipio: 'Se eligió al empezar y no se cambia',
    porDecir: 'El agente lo sabrá con tu próximo mensaje.',
    rehace: 'El video ya está terminado: con este cambio hay que rehacerlo.',
    esperando: 'Comprobando lo que elegiste…',
    noSeMando: 'No se mandó: cambia la opción que no se puede usar.',
    loQueHaya: 'Lo que tenga conectado',
    sinGoogle: 'Sin cuenta de Google: conéctala o elige otra opción',
    sinLlave: (motor: string) => `Sin llave de ${motor}: ponla en Opciones o elige otra voz`,
    sinChatGPT: 'ChatGPT no está conectado: conéctalo en Opciones o elige otra opción',
    sinPista: 'Esa pista ya no está en la biblioteca: elige otra',
    sinModelo: 'Ese modelo ya no está: elige otro',
    sinFormato: (pedido: string, hace: string) => `Este estilo no hace ${pedido}: solo ${hace}.`,
    usarFormato: (hace: string) => `Hacerlo en ${hace}`
  },
  // mandar.ts
  edicionSinGuardar: 'No pude guardar lo que editaste en el video, así que no mandé el mensaje. Inténtalo otra vez.',
  noSalio: (principio: string) => `No salió tu mensaje: «${principio}»`,
  vuelveASuHilo: (error: string) => `${error} Vuelve a su hilo para mandarlo otra vez.`
}
