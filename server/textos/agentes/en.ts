import { idioma } from '../../../shared/idioma.ts'
import type { Textos } from '../../../shared/textos/diccionarios.ts'
import type { es } from './es.ts'

/** `02:05:03 PM`. */
const hora = (ms: number) =>
  new Date(ms).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/**
 * Las frases que acaban un turno no llevan las palabras con que el chat reconoce lo que dice un proveedor (`usage limit`,
 * `authenticat`, `credential`, `network`…, en `web/src/items.ts`): saldrían con otro título que en español.
 */
export const en: Textos<typeof es> = {
  detenido: 'you stopped it',
  sinCuentaOpenCode: 'Connect your OpenCode account in Settings: it’s free.',
  sinUsoGratis: 'You’ve used up your free OpenCode usage for now (OpenCode doesn’t say when it comes back).',
  modeloSaturado: 'The free model has reached its limit for now. Wait a few minutes or choose another free model.',
  sinCuota: (cuando) =>
    `You’ve used up your quota for this group of models.${cuando ? ` It renews in ${cuando}.` : ''} In the meantime, choose a model from the other group below (Gemini, or Claude and GPT) and click “Retry”.`,

  sinDescargar: (agente) => `${agente} hasn’t been downloaded yet.`,
  noPudoArrancar: (agente, motivo) => `${agente} couldn’t start: ${motivo}`,
  noContesto: (agente) => `${agente} took too long to respond.`,
  noContestoA: (agente, que) => `${agente} took too long to respond (${que}).`,
  seCerro: (agente) => `${agente} closed.`,
  seCerroConCodigo: (agente, codigo, detalle) => `${agente} closed (code ${codigo})${detalle ? `: ${detalle}` : ''}.`,
  yaCerrado: (agente) => `${agente} is already closed.`,
  dejoDeContestar: (agente) => `${agente} stopped responding.`,
  fallo: (agente) => `${agente} failed.`,
  seNego: (agente) => `${agente} refused to continue.`,
  limiteDeUso: (agente) => `You’ve reached your ${agente} limit. Wait, or check your plan.`,
  conectaCuenta: (agente) => `Connect your ${agente} account in Settings.`,
  resumio: (agente) => `${agente} summarized the older part of the chat to keep going.`,
  esperaParaCompactar: (agente) => `Wait for ${agente} to finish before summarizing the chat.`,
  sinSkill: (nombre) => `The ${nombre} skill wasn’t found.`,
  herramienta: 'Tool',
  herramientaSuelta: 'tool',
  subagente: (agente) => `${agente} subagent`,

  claudeAMedias: 'Claude Code was only partly downloaded; your next message downloads it again',
  claudeTermino: 'the Claude process ended partway through the turn',
  claudeSeCerro: (motivo) => `The Claude process closed (${motivo}). Your next message opens it again.`,
  claudeResumio: (solo, habia, quedo) =>
    `Claude summarized the older part of the chat${solo ? ' to keep going' : ''}${quedo === '' ? '' : `: from ${habia.toLocaleString(idioma())} to ${quedo.toLocaleString(idioma())} tokens`}.`,

  codexSinDescargar: 'Codex hasn’t been downloaded yet. Choose it in Settings → Agents to download it.',
  codexIlegible: 'Codex sent a response that couldn’t be read.',
  codexSeCerro: (codigo) => `The Codex process closed (code ${codigo}).`,
  codexYaCerrado: 'The Codex process is already closed.',
  codexSinResponder: 'Codex stopped responding.',
  codexSinLlave:
    'This thread started with your OpenAI API key, which is no longer in Settings → Agents → Codex. Add it again to continue, or start a new thread.',
  codexSinCuentaDelHilo:
    'This thread started with your ChatGPT account and stays on it: connect it in Settings → Agents → Codex to continue, or start a new thread with the API key.',
  codexSinCuenta: 'Connect your ChatGPT account in Settings → Agents → Codex, or use an API key.',
  codexNoRecibio: (motivo) => `Codex couldn’t receive the request: ${motivo}. The turn is still running; try again.`,

  opencodeSinUsoGratis: (at) => `You’ve used up your free OpenCode usage; it tries again at ${hora(at)}.`,
  opencodeSaturado: (at) => `The free model is overloaded; it tries again at ${hora(at)}.`,
  opencodeSinModelo: (at) => `OpenCode couldn’t reach the model; it tries again at ${hora(at)}.`,
  opencodeNoResumio: 'OpenCode couldn’t summarize the chat.',
  opencodeCorto: (motivo) => `OpenCode ended the turn early (${motivo}).`,
  opencodeNoRecibio: (motivo) =>
    `OpenCode couldn’t receive the message: ${motivo}. The turn is still running; try again.`,
  opencodeNoArranco: 'OpenCode took too long to start.',
  opencodeSeCerroAlArrancar: (codigo, salida) => `OpenCode closed while starting (code ${codigo}): ${salida}`,
  opencodeSinModelos: 'OpenCode has no free models right now. Try again later.',
  opencodeTardo: 'OpenCode took too long to respond. Try again.',
  opencodeNoRespondio: 'OpenCode couldn’t respond. Try again.',

  cursorSinContestar: 'Cursor closed without responding.',
  cursorSinSesion: 'Cursor couldn’t open the session.',
  cursorSeCerro: (detalle) => `Cursor closed${detalle ? `: ${detalle}` : '.'}`,
  cursorSinPlan: 'Cursor requires a paid plan to use its agent.',
  cursorLimite: 'You’ve reached your Cursor plan’s limit. Wait, or check your plan.',

  museReintenta: (intento, de) => `Muse couldn’t reach the model; it’s trying again (${intento} of ${de}).`,
  museSinCuenta: 'Connect your Meta account in Settings → Muse Code.',
  museLimite: 'You’ve reached your Muse Code limit. Wait for it to reset.',
  museSinModelo: 'Your Meta account doesn’t have that model. Choose another one from Muse Code.',

  piNoPudo: (que) => `Pi couldn’t do it (${que}).`,
  piSaturado: (intento, de) => `The model is overloaded; it’s trying again (${intento} of ${de}).`,
  piLimite: (intento, de) => `The model has reached its limit for now; it’s trying again (${intento} of ${de}).`,
  piSinModelo: (intento, de) => `Pi couldn’t reach the model; it’s trying again (${intento} of ${de}).`,
  precioDesconocido: 'unknown price',

  geminiSinLlave: 'Paste your Gemini API key in Settings.',
  geminiLlaveMala: 'Google didn’t accept your Gemini key. Change it in Settings.',
  geminiLimite: 'You’ve reached your Gemini key’s limit. Wait a bit or turn on billing in AI Studio.',
  deepseekSinLlave: 'Paste your DeepSeek API key in Settings.',

  antigravitySinCuenta: 'Connect your Google account in Settings → Antigravity.',
  antigravityMuyLarga: 'The conversation is longer than the model can handle.',
  antigravityNoArranco:
    'Antigravity didn’t finish starting within 10 minutes. Every time it opens, it unpacks 335 MB into the temporary folder, and this computer ran out of time: it’s usually the antivirus checking every file, or a nearly full disk. Try again with fewer programs open.',
  antigravitySinTerminar: (motivo) => `Sign-in wasn’t completed (${motivo}). Try again.`,
  antigravityConectando: 'Antigravity’s Google account is being connected. Finish authorizing it first.',
  cuentaDeGoogle: 'Google account',

  devinSinTerminar:
    'The account wasn’t fully authorized. You probably closed the browser tab too soon. Connect again and wait until “Account connected” appears before closing the tab.',
  devinConectando: 'Your Devin account is being connected. Finish authorizing it in the browser.',
  cuentaDeDevin: 'Devin account',

  conectando: (cuenta) => `Your ${cuenta} account is being connected. Finish authorizing it first.`,
  leyendoLimitesClaude: 'Your Claude plan’s limits are being read. It only takes a moment.',
  leyendoLimitesCodex: 'Your Codex limits are being read.',
  claudeCodeAMedias: 'Claude Code was only partly downloaded. “Connect with Claude” downloads it again.',
  claudeCodeNoAbre: (motivo) => `Claude Code couldn’t be opened (${motivo}).`,
  sinAutorizar: 'The account wasn’t fully authorized. Try again.',
  sinIniciarSesion: 'Sign-in wasn’t completed. Try again.',
  sinTerminal: (comando) => `I couldn’t find a terminal to authorize the account in. Run “${comando}” in yours.`,
  chatgptSinConectar: 'Your ChatGPT account couldn’t be connected.',
  chatgptSeCerro: 'The sign-in closed. Try again.',
  codigoVencido: 'The code expired before it was authorized. Connect again.',
  opencodeNoConecta: 'OpenCode isn’t offering to connect the account right now. Try again in a moment.',
  noAdmite: 'This agent doesn’t support that.',
  ventanaDeCuenta: (agente) => `${agente} account`,
  llaveDeApi: (final) => `API key …${final}`,
  llaveDeApiConSaldo: (final, saldo) => `API key …${final} · balance ${saldo}`,
  llaveDeApiDe: (de) => `API key (${de})`,
  pegaLlave: 'Paste your API key first.',
  llaveRechazada: (marca) => `${marca} didn’t accept that key. Check it and paste it again.`,
  llaveSinProbar: (marca, estado) => `${marca} responded with ${estado}. Try again in a moment.`,

  sesion5Horas: '5-hour session',
  sesionHoras: (horas) => `${horas}-hour session`,
  sesionMinutos: (minutos) => `${minutos}-minute session`,
  sesion: 'Session',
  semana: 'Week',
  semanaDe: (modelo) => `Week · ${modelo}`,
  mes: 'Month',

  sinPrograma: (agente, plataforma) => `${agente} doesn’t have a program for this computer (${plataforma}).`,
  versionSinPrograma: (plataforma) => `it doesn’t have a program for this computer (${plataforma})`,
  versionNoArranca: 'the new version doesn’t start on this computer',
  metaRespondio: (estado) => `Meta responded with ${estado} when asked for its installer.`,
  googleRespondio: (estado) => `Google responded with ${estado} when asked for Antigravity.`,
  devinSinManifiesto: (estado) => `Devin responded with ${estado} when asked for its manifest.`,
  devinSinPaquete: (plataforma) => `Devin’s manifest has no package for ${plataforma}.`,
  devinRespondio: (estado) => `Devin responded with ${estado} when asked for its program.`,
  archivoAjeno: (agente, quien) => `The ${agente} file isn’t the one ${quien} publishes. Try again.`,
  descargando: (agente, pesa) => `Downloading ${agente} (${pesa}). This only happens the first time.`,
  descargandoEspera: (agente) => `${agente} is being downloaded. Wait for it to finish.`,
  sinBajar: (agente, motivo) => `${agente} couldn’t be downloaded: ${motivo}`,
  actualizando: (agente) => `Updating ${agente}…`,
  actualizandoEspera: (agente) => `Updating ${agente}… Wait for it to finish.`,
  sinActualizar: (cuales) => `Couldn’t update ${cuales}`
}
