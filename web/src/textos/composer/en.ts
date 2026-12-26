import { plural, type Textos } from '../../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

const CLAUDE_EN_OPCIONES =
  '“Optimized” uses Claude: you can choose it once you connect your Claude account in Settings.'

export const en: Textos<typeof es> = {
  grupoOpenCodeGratis: 'OpenCode · free',
  grupoOpenCodePago: 'OpenCode · paid (from your balance, per million tokens)',
  grupoPiGratis: 'Pi · beta · free',
  grupoPiPago: 'Pi · beta · paid (per million tokens)',
  modelo: 'Model',
  modeloDe: (modelo) => `Model: ${modelo}`,
  esfuerzo: 'Effort',
  esfuerzoDe: (esfuerzo) => `Effort: ${esfuerzo}`,
  sinElegir: 'not chosen',
  uso: 'Usage',
  usoAyuda: 'This chat’s memory and your plan',
  chatCasiLleno: 'Chat almost full',
  memoria: 'This chat’s memory',
  casiLlena: 'Almost full',
  queda: (porcentaje) => `${porcentaje}% left`,
  memoriaNota:
    'This is what the agent remembers from this conversation. If it fills up, the agent summarizes the older part by itself and keeps working.',
  resumirAhora: 'Summarize now',
  buscar: 'Search',
  buscarEnLista: 'Search the list',
  nadaConEseNombre: 'Nothing with that name',
  informacion: (de) => `Information: ${de}`,
  skill: (nombre) => `Skill: ${nombre}`,
  comando: (nombre) => `Command: ${nombre}`,
  archivo: 'file',
  mensaje: 'Message to the agent',
  otroMensaje: 'Write another message: it won’t stop the agent',
  esperaUnMomento: 'Wait a moment',
  seEstaMandando: 'What you wrote is being sent.',
  seEstaSubiendo: 'A file is uploading.',
  loQueEscribias: (texto) => `What you were writing: ${texto}`,
  imagenes: (n) => `${n} ${plural(n, 'image', 'images')}`,
  recuperarlo: 'Bring it back',
  adjuntarArchivos: 'Attach files',
  deMisImagenes: 'From My images',
  adjuntarDeMisImagenes: 'Attach from My images',
  subiendo: 'Uploading…',
  escOtraVez: 'Press Esc again to stop',
  enviar: 'Send',
  enviarEnter: 'Send (Enter)',
  enviarSinParar: 'Send without stopping the agent (Enter)',
  detener: 'Stop',
  detenerFondo: 'Stop what’s running in the background',
  marcas: {
    entrePasos: 'The agent will read it between steps',
    alAcabar: 'Queued: the agent will read it when this turn ends',
    enviado: 'Sent'
  },
  dictado: {
    dictar: 'Dictate your message',
    dictarAyuda: 'Dictate (up to one minute). Your voice is sent to Deepgram to turn it into text; it isn’t saved.',
    terminar: 'Finish dictating',
    escuchando: 'Listening · your voice goes to Deepgram',
    abriendo: 'Turning on the microphone…',
    pasando: 'Turning it into text…',
    sinGrabar: 'This browser can’t record audio.',
    sinLeer: 'Couldn’t read the response from the dictation service.',
    cortado: 'Dictation was cut off. If you just updated Hermit, restart the backend.',
    sinConectar: 'Couldn’t connect to dictation.',
    tardo: 'Dictation took too long to connect.',
    permiso: 'Allow Hermit to use the microphone to dictate.',
    sinMicrofono: 'Couldn’t turn on the microphone.'
  },
  entrega: {
    presentacion: {
      titulo: () => 'Presentation ready',
      cierre: 'When you’re done, export the presentation again.',
      cambios: {
        corta: {
          texto: 'Make it shorter',
          pide: 'Make it shorter: remove the slides that aren’t needed and keep the essentials, without losing the message or the ending.'
        },
        visual: {
          texto: 'More visual',
          pide: 'Make it more visual: more images and less text per slide, with the same content.'
        },
        estilo: {
          texto: 'Change the style',
          pide: 'Change the visual style: different colors, fonts, and layout, keeping the content and any images that still work.'
        }
      }
    },
    imagen: {
      titulo: (n) => (n > 1 ? 'Images ready' : 'Image ready'),
      cierre: 'When you’re done, leave the new images in the folder.',
      cambios: {
        otra: {
          texto: 'Generate another',
          pide: 'Generate another image from the same request, with a different composition or style.'
        },
        estilo: {
          texto: 'Change the style',
          pide: 'Change the visual style of the image, keeping the topic and the request.'
        }
      }
    },
    articulo: {
      titulo: () => 'Article ready',
      cierre: 'When you’re done, publish the article again.',
      cambios: {
        reescribe: {
          texto: 'Rewrite the article',
          pide: 'Rewrite the article: a better structure and clearer, stronger writing, without losing the topic or the sources.'
        },
        tono: {
          texto: 'Change the tone',
          pide: 'Change the tone of the article (friendlier, more technical, or easier for a general audience), keeping the facts and the sources.'
        },
        seo: {
          texto: 'Improve the SEO',
          pide: 'Improve the article’s SEO: title, excerpt, subheadings, and keywords, without losing the content.'
        }
      }
    },
    publicacion: {
      titulo: () => 'Post ready',
      cierre: 'When you’re done, save it as a draft again with lista.mjs.',
      cambios: {
        reescribe: {
          texto: 'Rewrite the text',
          pide: 'Rewrite the text of the post: a stronger hook in the first line and an ending with a call to action, without losing the topic.'
        },
        imagen: {
          texto: 'Change the image',
          pide: 'Generate another image for the post, with a different composition or style.'
        },
        tono: {
          texto: 'Change the tone',
          pide: 'Change the tone of the post (friendlier, more technical, or more direct), keeping the topic.'
        }
      }
    }
  },
  descargar: {
    powerpoint: 'Download PowerPoint',
    pdf: 'Download PDF',
    imagen: 'Download image'
  },
  bajarloComo: (nombre) => `Download as “${nombre}”`,
  abrirArticulo: 'Open the article on your blog',
  verEnProduccion: 'View live ↗',
  verEnCarpeta: 'Show in folder',
  algunCambio: 'Any changes?',
  otraVersion: 'Make another version',
  otraVersionAyuda: 'It’s made in a new folder next to this one; the current version stays as it is',
  agenteTrabajando: 'The agent is working. When it finishes, you can ask for another change.',
  gasto: {
    todo: 'Time, cost, and tokens',
    boton: (nombre, valor) => `Time, cost, and tokens. ${nombre}: ${valor}`,
    tiempo: 'Working time',
    costo: 'Cost',
    sinCosto: (turnos) =>
      `Not counting ${plural(turnos, 'one turn', `${turnos} turns`)} with no cost: cut off before it was known, first after resuming the thread, or run on a Codex model with no price`,
    creditos: (n) => `${n} ${plural(n, 'credit', 'credits')}`,
    creditosDeFlow: (n) => `${n} Flow ${plural(n, 'credit', 'credits')}`,
    videosDeFlow: (n) => `${n} Google Flow ${plural(n, 'video', 'videos')} in this chat`,
    leidos: 'Tokens read',
    tokensLeidos: (cifra) => `${cifra} tokens read`,
    escritos: 'Tokens written',
    tokensEscritos: (cifra) => `${cifra} tokens written`
  },
  plan: {
    tuPlan: (agente) => `Your ${agente} plan`,
    sinLimites: 'The provider doesn’t report plan limits.',
    sinPlanOpenCode:
      'Without OpenCode Go: free usage has a limit that OpenCode doesn’t publish or show, and it applies to your computer, so switching accounts doesn’t reset it. Once it runs out, it comes back by itself in a few hours or the next day. Paid models are charged to your balance.',
    fallo: 'Couldn’t check the limits.',
    consultando: 'Checking limits…',
    conLlave:
      'You pay with your API key: you’re charged for what you use, and there are no plan limits. To see them, switch to “Your subscription” in Settings → Agents.',
    sesionLarga: '5-hour session',
    sesion: 'Session',
    disponible: (porcentaje) => `${porcentaje}% available`,
    barra: (agente, ventana) => `${agente}: ${ventana}, available`,
    seRestablece: (cuanto) => `↻ Resets in ${cuanto}`,
    sinFecha: '↻ No reset date',
    porActualizar: '↻ Waiting for an update'
  },
  flow: {
    motivos: {
      creditos: 'Out of credits',
      frenada: 'Throttled by Flow',
      sesion: 'Signed out',
      navegador: 'Browser error',
      limite: 'Image limit reached'
    },
    generando: 'Generating',
    descansa: (motivo, hora) => `${motivo} · trying again at ${hora}`,
    sinLeerPor: (fallo) => `Not read: ${fallo}`,
    reintenta: (hora) => `retrying at ${hora}`,
    porLeerDesde: (hora) => `↻ Renewed at ${hora}: not read yet`,
    seRenuevan: (hora) => `↻ Renews at ${hora}`,
    sinLeer: 'not read',
    minimo: (creditos) => `at least ${creditos}`,
    creditos: (n) => `${n} ${plural(n, 'credit', 'credits')}`,
    barra: (correo) => `${correo}: Flow credits`,
    leyendo: 'Reading…',
    actualizar: 'Refresh',
    actualizarAyuda:
      'Opens each account’s Flow, with no window, and reads how much is left. It doesn’t spend anything.',
    porLeer: 'Credits not read yet',
    alMenos: (creditos) => `At least ${creditos} ${plural(creditos, 'credit', 'credits')}`,
    quedan: (creditos) => `${creditos} ${plural(creditos, 'credit', 'credits')} left`,
    alMenosClips: (n) => `At least ${n} Lite ${plural(n, 'clip', 'clips')}`,
    alcanzanClips: (n) => `Enough for ${n} Lite ${plural(n, 'clip', 'clips')}`,
    noAlcanzan: 'Not enough for a Lite clip',
    cuentas: (n) => `${n} ${plural(n, 'account', 'accounts')}`,
    cuentasSinLeer: (n) => `${n} not read`,
    gastoDelChat: (creditos, clips) => `This chat used ${creditos} on ${clips} ${plural(clips, 'clip', 'clips')}`,
    masCuentas: (n) => `And ${n} more ${plural(n, 'account', 'accounts')}, in Settings → Google Flow.`
  },
  modelos: {
    ayuda: 'Which model does each task',
    modo: 'Mode',
    optimizado: 'Optimized',
    botonOptimizado: '✦ Optimized',
    avanzado: 'Advanced',
    botonAvanzado: (modelo, esfuerzo) => `Advanced · ${modelo} ${esfuerzo}`,
    vaConClaude: 'Uses Claude: connect your account in Settings',
    principal: 'Main thread',
    principalPara: 'Writes, decides, and puts it all together',
    medido: 'tested',
    notaChatGPT: `With your ChatGPT account, the thread uses one of its models: GPT-6.1 Terra, unless you choose another. ${CLAUDE_EN_OPCIONES}`,
    notaOpenCode: `With your OpenCode account, the thread uses one of its free models: Big Pickle, unless you choose another. ${CLAUDE_EN_OPCIONES}`,
    notaSinClaude: (agente) =>
      `Without Claude, the thread uses ${agente}, with the model you choose. ${CLAUDE_EN_OPCIONES}`,
    notaAvanzado:
      'Your choices are kept for this card. “Optimized” goes back to what we tested or, if the skill hasn’t been tested, to your last choice.',
    notaMedido:
      'What worked best for each task in our tests: the same quality for less time and money. Hover over “tested” to see the test.',
    notaSinMedir:
      'This skill hasn’t been tested yet: the thread uses the last model you chose yourself (or Opus high, if you never chose one), and its subagents use whatever the skill says.'
  },
  sugerencias: {
    elemento: {
      grande: 'Make it bigger',
      mover: 'Move it so it doesn’t cover anything important',
      despues: 'Make it appear a little later',
      color: 'Change its color to match the scene'
    },
    escena: { corta: 'Make it shorter', movimiento: 'Give it more movement', entrada: 'Change how it comes in' },
    tramo: { quitar: 'Remove this section', ritmo: 'Pick up the pace', musica: 'Turn the music down here' }
  },
  quitarElegido: 'Remove the selection',
  escribeQueCambiar: 'Write what to change: the agent will know what you mean.',
  elegido: {
    clip: (id, mas) => `Clip ${id}${mas ? ` and ${mas} more` : ''}`,
    union: (a, b) => `Transition between ${a} and ${b}`,
    escena: (n) => `Scene ${n}`,
    tramo: 'Section',
    conTexto: (que, texto) => `${que} “${texto}”`,
    capas: { audio: 'Audio', texto: 'Text', imagen: 'Image', efecto: 'Effect', sub: 'Caption' },
    que: {
      texto: 'Text',
      imagen: 'Image',
      video: 'Video',
      tresD: '3D',
      dibujo: 'Drawing',
      forma: 'Shape',
      elemento: 'Element',
      lineaDeVoz: 'Voice line'
    }
  },
  borradoresSinGuardar: 'Your drafts aren’t being saved',
  borradoresSinSitio: 'There’s no space left to save them. Send or copy what you wrote before closing Hermit.',
  encargo: {
    elegido: (cuanto) => `Your choices: ${cuanto}`,
    cambiar: 'What you picked. Open it to change it',
    cerrar: 'Close',
    delPrincipio: 'Picked at the start; it can’t be changed',
    porDecir: 'The agent will know with your next message.',
    rehace: 'The video is already finished: this change means redoing it.',
    esperando: 'Checking what you picked…',
    noSeMando: 'Not sent: change the option that can’t be used.',
    loQueHaya: 'Whatever is connected',
    sinGoogle: 'No Google account: connect it or pick another option',
    sinLlave: (motor) => `No ${motor} key: add it in Settings or pick another voice`,
    sinChatGPT: 'ChatGPT isn’t connected: connect it in Settings or pick another option',
    sinPista: 'That track is no longer in the library: pick another',
    sinModelo: 'That model is no longer available: pick another',
    sinFormato: (pedido, hace) => `This style can’t do ${pedido}: only ${hace}.`,
    usarFormato: (hace) => `Make it ${hace}`
  },
  edicionSinGuardar: 'Couldn’t save your edits to the video, so the message wasn’t sent. Try again.',
  noSalio: (principio) => `Your message wasn’t sent: “${principio}”`,
  vuelveASuHilo: (error) => `${error} Go back to its thread to send it again.`
}
