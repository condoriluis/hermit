import { idioma } from '../../../shared/idioma.ts'
import { plural, sinPunto } from '../../../shared/textos/diccionarios.ts'

/** `5 days, 2 hours`, como lo escribe Antigravity, con sus palabras en español. */
const tiempo = (cuando: string) =>
  cuando
    .replace(/\bdays?\b/g, (d) => (d === 'day' ? 'día' : 'días'))
    .replace(/\bhours?\b/g, (h) => (h === 'hour' ? 'hora' : 'horas'))
    .replace(/\bminutes?\b/g, (m) => (m === 'minute' ? 'minuto' : 'minutos'))

/** `14:05:03`. Con `es`, y no `es-419`, que la da en 12 horas. */
const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export const es = {
  // Los adaptadores (`CLAVES_TURNO`)
  detenido: 'lo detuviste',
  sinCuentaOpenCode: 'Conecta tu cuenta de OpenCode en Opciones: es gratis.',
  sinUsoGratis: 'Se acabó tu uso gratis de OpenCode por ahora (OpenCode no dice cuándo vuelve).',
  modeloSaturado: 'El modelo gratis llegó a su límite por ahora. Espera unos minutos o elige otro modelo gratis.',
  /** `cuando`, como lo escribe Antigravity (`5 days, 2 hours`); vacío si no lo dice. */
  sinCuota: (cuando: string) =>
    `Se acabó tu cuota de este grupo de modelos.${cuando ? ` Se renueva en ${tiempo(cuando)}.` : ''} Mientras, elige abajo un modelo del otro grupo (Gemini, o Claude y GPT) y pulsa «Reintentar».`,

  // El proceso de cualquier agente: `server/rpc-lineas.ts`, `acp.ts` y los que hablan su propio protocolo
  sinDescargar: (agente: string) => `${agente} aún no está descargado.`,
  noPudoArrancar: (agente: string, motivo: string) => `${agente} no pudo arrancar: ${motivo}`,
  noContesto: (agente: string) => `${agente} no contestó a tiempo.`,
  /** `que`: el nombre de la petición en el protocolo (`session/new`). */
  noContestoA: (agente: string, que: string) => `${agente} no contestó a tiempo (${que}).`,
  seCerro: (agente: string) => `Se cerró ${agente}.`,
  /** `detalle`: el último renglón de lo que escribió, o vacío. */
  seCerroConCodigo: (agente: string, codigo: string, detalle: string) =>
    `${agente} se cerró (código ${codigo})${detalle ? `: ${sinPunto(detalle)}` : ''}.`,
  yaCerrado: (agente: string) => `${agente} ya está cerrado.`,
  dejoDeContestar: (agente: string) => `${agente} dejó de contestar.`,
  fallo: (agente: string) => `${agente} falló.`,
  seNego: (agente: string) => `${agente} se negó a seguir.`,
  limiteDeUso: (agente: string) => `Llegaste al límite de uso de ${agente}. Espera o revisa tu plan.`,
  conectaCuenta: (agente: string) => `Conecta tu cuenta de ${agente} en Opciones.`,
  resumio: (agente: string) => `${agente} resumió lo antiguo del chat para seguir.`,
  esperaParaCompactar: (agente: string) => `Espera a que ${agente} termine antes de compactar.`,
  sinSkill: (nombre: string) => `No se encontró la skill ${nombre}.`,
  /** Una herramienta y un subagente que llegan sin nombre. */
  herramienta: 'Herramienta',
  herramientaSuelta: 'herramienta',
  subagente: (agente: string) => `Subagente de ${agente}`,

  // `server/claude.ts`
  claudeAMedias: 'el programa de Claude Code se había bajado a medias; el siguiente mensaje lo baja otra vez',
  claudeTermino: 'el proceso de Claude terminó a mitad del turno',
  claudeSeCerro: (motivo: string) =>
    `El proceso de Claude se cerró (${motivo}). El siguiente mensaje lo vuelve a abrir.`,
  /** `solo`: lo hizo Claude Code al llenarse el contexto. `quedo`: vacío si no lo dice. */
  claudeResumio: (solo: boolean, habia: number, quedo: number | string) =>
    `Claude resumió lo antiguo del chat${solo ? ' para seguir' : ''}${quedo === '' ? '' : `: de ${habia.toLocaleString(idioma())} a ${quedo.toLocaleString(idioma())} tokens`}.`,

  // `server/codex-rpc.ts` y `server/codex.ts`
  codexSinDescargar: 'Codex aún no está descargado. Elígelo en Opciones → Agentes para descargarlo.',
  codexIlegible: 'Codex envió una respuesta que no se pudo leer.',
  codexSeCerro: (codigo: string) => `El proceso de Codex se cerró (código ${codigo}).`,
  codexYaCerrado: 'El proceso de Codex ya está cerrado.',
  codexSinResponder: 'Codex dejó de responder.',
  codexSinLlave:
    'Este hilo empezó con tu llave de API de OpenAI, y ya no está en Opciones → Agentes → Codex. Vuelve a ponerla para seguirlo, o abre un hilo nuevo.',
  codexSinCuentaDelHilo:
    'Este hilo empezó con tu cuenta de ChatGPT y sigue con ella: conéctala en Opciones → Agentes → Codex para seguirlo, o abre un hilo nuevo con la llave de API.',
  codexSinCuenta: 'Conecta tu cuenta de ChatGPT en Opciones → Agentes → Codex, o usa una llave de API.',
  codexNoRecibio: (motivo: string) =>
    `Codex no pudo recibir la petición: ${sinPunto(motivo)}. El turno sigue trabajando; vuelve a intentarlo.`,

  // `server/opencode.ts`. `at`: cuándo lo intenta otra vez, en milisegundos
  opencodeSinUsoGratis: (at: number) => `Se acabó tu uso gratis de OpenCode; vuelve a intentarlo ${hora(at)}.`,
  opencodeSaturado: (at: number) => `El modelo gratis está saturado; vuelve a intentarlo ${hora(at)}.`,
  opencodeSinModelo: (at: number) => `OpenCode no pudo hablar con el modelo; vuelve a intentarlo ${hora(at)}.`,
  opencodeNoResumio: 'OpenCode no pudo resumir el chat.',
  opencodeCorto: (motivo: string) => `OpenCode cortó el turno (${motivo}).`,
  opencodeNoRecibio: (motivo: string) =>
    `OpenCode no pudo recibir el mensaje: ${sinPunto(motivo)}. El turno sigue trabajando; vuelve a intentarlo.`,
  opencodeNoArranco: 'OpenCode tardó demasiado en arrancar.',
  opencodeSeCerroAlArrancar: (codigo: string, salida: string) =>
    `OpenCode se cerró al arrancar (código ${codigo}): ${salida}`,
  opencodeSinModelos: 'OpenCode no tiene modelos gratis ahora. Intenta más tarde.',
  opencodeTardo: 'OpenCode tardó demasiado en responder. Intenta otra vez.',
  opencodeNoRespondio: 'OpenCode no pudo responder. Intenta otra vez.',

  // `server/cursor.ts`
  cursorSinContestar: 'Cursor se cerró sin contestar.',
  cursorSinSesion: 'Cursor no pudo abrir la sesión.',
  /** `detalle`: el último renglón de lo que escribió, o vacío. */
  cursorSeCerro: (detalle: string) => `Cursor se cerró${detalle ? `: ${detalle}` : '.'}`,
  cursorSinPlan: 'Cursor pide un plan de pago para usar su agente.',
  cursorLimite: 'Llegaste al límite de uso de tu plan de Cursor. Espera o revisa tu plan.',

  // `server/muse.ts`
  museReintenta: (intento: number, de: number) =>
    `Muse no pudo hablar con el modelo; lo intenta otra vez (${intento} de ${de}).`,
  museSinCuenta: 'Conecta tu cuenta de Meta en Opciones → Muse Code.',
  museLimite: 'Llegaste al límite de uso de Muse Code. Espera a que se reinicie.',
  museSinModelo: 'Tu cuenta de Meta no tiene ese modelo. Elige otro de Muse Code.',

  // `server/pi.ts`
  piNoPudo: (que: string) => `Pi no pudo (${que}).`,
  piSaturado: (intento: number, de: number) => `El modelo está saturado; lo intenta otra vez (${intento} de ${de}).`,
  piLimite: (intento: number, de: number) =>
    `El modelo llegó a su límite por ahora; lo intenta otra vez (${intento} de ${de}).`,
  piSinModelo: (intento: number, de: number) =>
    `Pi no pudo hablar con el modelo; lo intenta otra vez (${intento} de ${de}).`,
  precioDesconocido: 'precio desconocido',

  // `server/gemini.ts` y `server/deepseek.ts`
  geminiSinLlave: 'Pega tu llave de API de Gemini en Opciones.',
  geminiLlaveMala: 'Google no aceptó tu llave de Gemini. Cámbiala en Opciones.',
  geminiLimite: 'Llegaste al límite de tu llave de Gemini. Espera un poco o activa la facturación en AI Studio.',
  deepseekSinLlave: 'Pega tu llave de API de DeepSeek en Opciones.',

  // `server/antigravity.ts`
  antigravitySinCuenta: 'Conecta tu cuenta de Google en Opciones → Antigravity.',
  antigravityMuyLarga: 'La conversación se pasó del tamaño que aguanta el modelo.',
  antigravityNoArranco:
    'Antigravity no terminó de arrancar en 10 minutos. Cada vez que se abre desempaca 335 MB en la carpeta temporal, y en esta computadora no le alcanzó el tiempo: suele ser el antivirus revisando cada archivo, o el disco casi lleno. Vuelve a intentarlo con menos programas abiertos.',
  antigravitySinTerminar: (motivo: string) => `No se terminó de iniciar sesión (${motivo}). Vuelve a intentarlo.`,
  antigravityConectando: 'Se está conectando la cuenta de Google de Antigravity. Termina de autorizarla primero.',
  cuentaDeGoogle: 'Cuenta de Google',

  // `server/devin.ts`
  devinSinTerminar:
    'No se terminó de autorizar la cuenta. Probablemente cerraste la pestaña del navegador antes de tiempo. Vuelve a conectar y espera a que aparezca «Cuenta conectada» antes de cerrar la pestaña.',
  devinConectando: 'Se está conectando la cuenta de Devin. Termina de autorizarla en el navegador.',
  cuentaDeDevin: 'Cuenta de Devin',

  // Las cuentas: `server/cuenta*.ts`, `server/acceso.ts` y `server/rutas/agentes.ts`
  conectando: (cuenta: string) => `Se está conectando la cuenta de ${cuenta}. Termina de autorizarla primero.`,
  leyendoLimitesClaude: 'Se están leyendo los límites del plan de Claude. Es un momento.',
  leyendoLimitesCodex: 'Se están leyendo los límites de Codex.',
  claudeCodeAMedias: 'El programa de Claude Code se había bajado a medias. «Conectar con Claude» lo baja otra vez.',
  claudeCodeNoAbre: (motivo: string) => `No se pudo abrir Claude Code (${motivo}).`,
  sinAutorizar: 'No se terminó de autorizar la cuenta. Vuelve a intentarlo.',
  sinIniciarSesion: 'No se terminó de iniciar sesión. Vuelve a intentarlo.',
  sinTerminal: (comando: string) =>
    `No encontré una terminal donde autorizar la cuenta. Corre «${comando}» en la tuya.`,
  chatgptSinConectar: 'No se pudo conectar la cuenta de ChatGPT.',
  chatgptSeCerro: 'Se cerró el inicio de sesión. Vuelve a intentarlo.',
  codigoVencido: 'El código venció antes de autorizarlo. Vuelve a conectar.',
  opencodeNoConecta: 'OpenCode no ofrece conectar la cuenta ahora. Intenta otra vez en un momento.',
  noAdmite: 'Este agente no admite eso.',
  /** El título de la ventana donde se inicia sesión. En Windows necesita un espacio (`enVentana`). */
  ventanaDeCuenta: (agente: string) => `Cuenta de ${agente}`,
  llaveDeApi: (final: string) => `Llave de API …${final}`,
  llaveDeApiConSaldo: (final: string, saldo: string) => `Llave de API …${final} · saldo ${saldo}`,
  /** `de`: de dónde la sacó Claude Code (`ANTHROPIC_API_KEY`). */
  llaveDeApiDe: (de: string) => `llave de API (${de})`,
  pegaLlave: 'Pega primero tu llave de API.',
  llaveRechazada: (marca: string) => `${marca} no aceptó esa llave. Revísala y vuelve a pegarla.`,
  llaveSinProbar: (marca: string, estado: number) => `${marca} respondió ${estado}. Vuelve a intentarlo en un momento.`,

  // Los límites del plan: `server/cuenta.ts`, `cuenta-opencode.ts` y `limites-codex.ts`
  sesion5Horas: 'Sesión de 5 horas',
  sesionHoras: (horas: number) => `Sesión de ${horas} ${plural(horas, 'hora', 'horas')}`,
  sesionMinutos: (minutos: number) => `Sesión de ${minutos} ${plural(minutos, 'minuto', 'minutos')}`,
  sesion: 'Sesión',
  semana: 'Semana',
  semanaDe: (modelo: string) => `Semana · ${modelo}`,
  mes: 'Mes',

  // El programa de cada agente: `server/agentes.ts`
  sinPrograma: (agente: string, plataforma: string) =>
    `${agente} no trae un programa para esta computadora (${plataforma}).`,
  versionSinPrograma: (plataforma: string) => `no trae un programa para esta computadora (${plataforma})`,
  versionNoArranca: 'la versión nueva no arranca en esta computadora',
  metaRespondio: (estado: number) => `Meta respondió ${estado} al pedir su instalador.`,
  googleRespondio: (estado: number) => `Google respondió ${estado} al pedir Antigravity.`,
  devinSinManifiesto: (estado: number) => `Devin respondió ${estado} al pedir su manifiesto.`,
  devinSinPaquete: (plataforma: string) => `El manifiesto de Devin no trae paquete para ${plataforma}.`,
  devinRespondio: (estado: number) => `Devin respondió ${estado} al pedir su programa.`,
  archivoAjeno: (agente: string, quien: string) =>
    `El archivo de ${agente} no es el que publica ${quien}. Vuelve a intentarlo.`,
  descargando: (agente: string, pesa: string) => `Descargando ${agente} (${pesa}). Solo pasa la primera vez.`,
  descargandoEspera: (agente: string) => `Se está descargando ${agente}. Espera a que termine.`,
  sinBajar: (agente: string, motivo: string) => `No se pudo descargar ${agente}: ${motivo}`,
  actualizando: (agente: string) => `Actualizando ${agente}…`,
  actualizandoEspera: (agente: string) => `Actualizando ${agente}… Espera a que termine.`,
  /** `cuales`: cada agente con su motivo (`Codex: …; OpenCode: …`). */
  sinActualizar: (cuales: string) => `No se pudo actualizar ${cuales}`
}
