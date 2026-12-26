import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  statSync,
  writeSync
} from 'node:fs'
import { type Dicho, errorDe, mensaje } from '../shared/errores.ts'
import { join } from 'node:path'
import { type ContextoEstudio, sinCarpeta, textoEstudio } from '../shared/contexto-estudio.ts'
import { type Encargo, encargoDeTexto, leerEncargo, lineasDelEncargo } from '../shared/encargo.ts'
import { lineaVoz } from '../shared/voz.ts'
import { hardware, ramLibreBytes } from './gobernador.ts'
import { critico, fijarHilos, vigilar } from './recursos.ts'
import { historialLigero } from '../shared/historial.ts'
import { type IdiomaPieza, lineaIdioma } from '../shared/idioma.ts'
import { partirOpciones } from '../shared/opciones.ts'
import { leerHistorial, primerUsuario } from './historial.ts'
import type { AgentEvent, Card, FileDraft, Pendiente, SessionMeta } from '../shared/types.ts'
import { NOMBRE_AGENTE, programaDe, proveedorDe } from '../shared/providers.ts'
import { llaveEnUso } from './acceso.ts'
import { conRutas, type AgentRun, type SkillRef } from './agent.ts'
import { conAgente } from './agentes.ts'
import { startClaude } from './claude.ts'
import { startCodex } from './codex.ts'
import { startOpenCode } from './opencode.ts'
import { OTROS } from './proveedores.ts'
import { CambiosDeTurnos } from './cambios-turno.ts'
import { type AccionTurno, DeshacerTurnos, MOTIVOS } from './deshacer-turno.ts'
import { seEscribe, seTocan } from './carpetas.ts'
import { guardar } from './disco.ts'
import { ErrorHttp, falla } from './http.ts'
import { avisoDeEncargo, cambioDeIdioma, idiomaDelAgente } from './instrucciones.ts'
import { skillRef } from './skills.ts'
import { resumenDelHilo } from './relevo.ts'
import { type Espera, traeArchivo } from './espera.ts'
import { dentro } from './textos/dentro.ts'
import { dicho, enIdioma } from './textos/index.ts'

/**
 * Cuántos agentes trabajan a la vez mientras un lote espera: uno por cada 3 hilos de CPU (un render ya abre un Chrome por
 * cada 3) y por cada 4 GB de memoria. Y uno más no arranca con menos de 2 GB libres, que piden los renders; pero si no
 * trabaja ninguno, arranca igual: si no, un lote se quedaría esperando para siempre en una máquina con poca memoria.
 */
export const CABEN = Math.max(
  1,
  Math.min(Math.floor(hardware.nucleos / 3), Math.floor((hardware.totalMb * 1024 * 1024) / 4e9))
)
/**
 * Cuántos agentes que no son video pueden esperar turno a la vez. Un chat suelto siempre arranca, pero si el
 * servidor vuelve con muchos hilos a medias, sus procesos no se levantan todos juntos y saturan la memoria.
 */
const TOPE_OTROS = Math.max(3, Math.floor(hardware.nucleos / 3))
const LIBRE = 2e9
/** Cuánto espera el hilo, con el segundo plano recién vacío, antes de decir que ya no queda nada (`avisarFondo`). */
const CALMA = 4000
/**
 * Cuántas veces seguidas, sin que escribas, Hermit le pide a un agente que siga: uno de Codex u OpenCode que acabó su turno
 * con algo en segundo plano (`avisarFondo`) o cualquiera que lo cerró con el video a medias (`sinAcabar`).
 */
const DESPERTARES = 3
/** Las herramientas con que el agente le pregunta algo al usuario: el turno que acaba con una espera su respuesta. */
const PREGUNTAS = /AskUserQuestion|request_user_input/i
/**
 * Un video del lote no arranca con menos de esto libre en el disco de su carpeta. Un render deja varios GB de temporales,
 * y con el disco lleno se cae todo: los renders, los agentes y este servidor, que ya no puede guardar los hilos.
 */
const DISCO = 15e9
/** Cuántas caídas seguidas se retoman solas. Más es que algo se rompe cada vez, y lo decide el usuario. */
const RETOMAS = 2
/**
 * Cuánto espera el proceso de un video del lote, tras un turno que acabó bien, antes de cerrarse (cada uno ocupa cientos
 * de MB). Con margen: al acabar el turno, Claude Code aún puede abrir otro él solo, por una tarea en segundo plano que
 * terminó mientras tanto. El siguiente mensaje lo retoma.
 */
const OCIOSO = 30_000
/** Un chat conserva el proceso para volver pronto; tras media hora quieto, el siguiente mensaje retoma la sesión. */
export const AGENTE_OCIOSO = 30 * 60_000
/**
 * Cuántos historiales de hilos quietos se quedan en memoria, los últimos que se leyeron. Los de los hilos que trabajan o
 * esperan se quedan siempre. Sin límite, mirar los videos de un estilo dejaba en memoria los de todos sus hilos.
 */
const EN_MEMORIA = 8
/** Cuánto se deja abierto el registro de un hilo sin eventos (`Sessions.anotar`). */
const QUIETO_REGISTRO = 60_000

/** Los bytes libres en el disco de `ruta`, o null si no se pueden saber. */
function libreEn(ruta: string): number | null {
  try {
    const s = statfsSync(ruta)
    return s.bavail * s.bsize
  } catch {
    return null
  }
}

/**
 * Un hilo de antes, sin lo que ya no se usa: el campo antiguo de proveedor, la cola de mensajes y el sufijo `[1m]`
 * del modelo (`claude-opus-5-5[1m]`), que pedía la ventana de un millón de tokens que el modelo ya trae sin él. La skill
 * de un video del lote que esperaba iba en `pendiente`. Se guarda así la próxima vez que cambie.
 */
function alDia(
  meta: SessionMeta & { provider?: string; queue?: unknown; pendiente?: { skill?: { name: string } } }
): SessionMeta {
  const { provider: _, queue: __, ...resto } = meta
  if (resto.pendiente?.skill) {
    resto.skill ??= resto.pendiente.skill.name
    delete resto.pendiente.skill
  }
  return { ...resto, model: resto.model.replace('[1m]', '') }
}

type Mensaje = Extract<AgentEvent, { t: 'user' }>

/**
 * Los avisos con que un agente dice que resumió él solo lo antiguo del chat: Claude (y DeepSeek, que corre en él), Codex,
 * OpenCode, Pi y Cursor. Los de ACP (Grok, Antigravity, Gemini, Devin) y Muse no lo dicen.
 */
const RESUMIO = ['agentes.claudeResumio', 'agentes.resumio']

/** Las etapas que le faltan a un video: su nombre de siempre, para el agente, y su rótulo, para la persona. */
export interface Falta {
  nombres: string[]
  rotulos: string[]
}

/** Una frase para la persona, con lo que hace falta para decirla en otro idioma (`dicho`). */
type Frase = Dicho & { texto: string }

/** Cómo se manda un mensaje. */
interface Envio {
  /** Abre el turno aunque la etapa siga esperando su archivo. */
  permitirEspera?: boolean
  /** Lo que el usuario tenía delante en el estudio al mandarlo. */
  estudio?: ContextoEstudio
  /** Lo escribe Hermit, no el usuario: en un video, el agente recibe con él solo la carpeta. */
  deHermit?: boolean
}

/** La ruta completa de la carpeta del hilo, si tiene una suya. */
function rutaCarpeta(meta: SessionMeta): string | undefined {
  const carpeta = meta.carpeta ?? meta.lote?.carpeta
  return carpeta ? join(meta.cwd, carpeta) : undefined
}

/** El evento de un mensaje: `text` como lo escribió el usuario, y aparte lo que tenía delante, sin la carpeta. */
function eventoDe(
  meta: SessionMeta,
  text: string,
  images: string[],
  estudio?: ContextoEstudio,
  cambios: string[] = []
): Mensaje {
  return {
    t: 'user',
    text,
    at: Date.now(),
    ...(images.length ? { images } : {}),
    ...(estudio ? { estudio: sinCarpeta(estudio, rutaCarpeta(meta)) } : {}),
    ...(cambios.length ? { cambios } : {})
  }
}

/** Lo elegido que se puede cambiar en un hilo ya empezado. La serie, la marca y el elenco son los del principio. */
export const CAMBIABLES = ['formato', 'duracion', 'voz', 'musica', 'imagenes', 'clips'] as const
type Cambiable = (typeof CAMBIABLES)[number]

// texto-fijo: lo lee el agente
/** Cómo se dice que ahora no hay nada elegido, donde al empezar no se escribe ninguna línea. */
const SIN_ELEGIR: Record<Cambiable, string> = {
  formato: 'Formato: el de tu estilo.',
  duracion: 'Duración: ya no hay una elegida; la que pida el mensaje.',
  voz: 'Voz: la de tu estilo.',
  musica: 'Música: ninguna.',
  imagenes: 'Imágenes: con lo que use tu estilo.',
  clips: 'Clips: con lo que use tu estilo.'
}
const lineaDelCambio = (card: Card, encargo: Encargo, clave: Cambiable) =>
  lineasDelEncargo(card, { [clave]: encargo[clave] })[0] ?? SIN_ELEGIR[clave]

/** La clase de pieza de una card que no hace videos; `false` si no hace ninguna. */
const otraPieza = (card?: Card) => !!card?.produce && card.produce !== 'video' && card.produce

/** Un mensaje que empieza por un comando del agente (`/algo …`): solo lo reconoce si es lo primero. Una ruta no lo es. */
const COMANDO = /^\s*\/([\w:-]+)(?=\s|$)/

/**
 * El mensaje con el bloque del estudio delante. Detrás de la skill de Hermit que pide el usuario (`/video-explicativo …`); y con
 * cualquier otro comando no va, que lo leería como sus instrucciones (`/compact …`) o no sabría qué hacer con él.
 */
function conBloque(bloque: string, text: string): string {
  if (!bloque) return text
  const comando = COMANDO.exec(text)?.[1]
  if (!comando) return text ? `${bloque}\n\n${text}` : bloque
  return skillRef(comando) ? `${text}\n\n${bloque}` : text
}

/** El último mensaje del agente en estos eventos (no el de un subagente), entero. */
function ultimoTexto(events: AgentEvent[]): string {
  const ultimo = events.findLast((e) => e.t === 'text' && !e.parent)
  if (ultimo?.t !== 'text') return ''
  return events.map((e) => (e.t === 'text' && e.id === ultimo.id ? e.delta : '')).join('')
}

/**
 * Cuándo pidió esperar el agente en su última herramienta, si lo dijo: el MCP de Flow acaba su salida con
 * `(espera <ms>)`, la hora a la que Hermit vuelve a probar solo. Sin eso, el hilo se despertaría a los `CALMA` y el
 * agente volvería a preguntar por un clip que aún duerme horas.
 */
function esperaDeFlow(events: AgentEvent[]): number | null {
  const ultimo = events.findLast((e) => e.t === 'tool_update' && e.output)
  if (ultimo?.t !== 'tool_update' || !ultimo.output) return null
  const ms = Number(/(?:espera|wait)\s+(\d{10,})/i.exec(ultimo.output)?.[1])
  return ms && ms > Date.now() ? ms : null
}

/** Los mensajes del final del hilo que el agente no llegó a leer: después de ellos no hay nada suyo. */
function sinLeer(events: AgentEvent[]): Mensaje[] {
  const mensajes: Mensaje[] = []
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.t === 'user') mensajes.unshift(e)
    else if (e.t === 'text' || e.t === 'thinking' || e.t === 'tool' || e.t === 'tool_update') break
  }
  return mensajes
}

/**
 * Si el historial tiene la aguja fuera de lo que el usuario tenía delante (`estudio`) y de los archivos que cambiaron
 * (`cambios`), que no son algo que se dijera.
 */
function menciona(historial: Buffer, aguja: Buffer): boolean {
  let i = historial.indexOf(aguja)
  while (i !== -1) {
    const salto = historial.indexOf(10, i)
    const fin = salto === -1 ? historial.length : salto
    if (!soloEnEstudio(historial.subarray(historial.lastIndexOf(10, i) + 1, fin), aguja)) return true
    i = historial.indexOf(aguja, fin)
  }
  return false
}

const DE_USUARIO = Buffer.from('{"t":"user"')
const DE_CAMBIOS = Buffer.from('{"t":"cambios"')
function soloEnEstudio(linea: Buffer, aguja: Buffer): boolean {
  // Los archivos que cambiaron en la carpeta tampoco los dijo nadie: pueden ser del video de otro hilo.
  if (linea.subarray(0, DE_CAMBIOS.length).equals(DE_CAMBIOS)) return true
  if (!linea.subarray(0, DE_USUARIO.length).equals(DE_USUARIO) || !linea.includes('"estudio":')) return false
  try {
    const { estudio, ...resto } = JSON.parse(linea.toString())
    return !!estudio && !Buffer.from(JSON.stringify(resto)).includes(aguja)
  } catch {
    return false // una línea dañada se mira entera, como siempre
  }
}

/**
 * El primero de estos hilos cuyo historial tiene alguna de las agujas. Se buscan sus bytes en los del archivo: convertir
 * antes cada historial en texto costaba más que la búsqueda, y el servidor no atiende nada mientras tanto. Va fuera de
 * `Sessions` para que `npm run medir-datos` mida esto mismo: abrir un `Sessions` retoma hilos y escribe en ellos.
 */
export function primeroQueMenciona(dir: string, ids: Iterable<string>, agujas: string[]): string | undefined {
  // En Windows quien llama puede repetir una: cada aguja recorre el historial entero.
  const bytes = [...new Set(agujas)].map((a) => Buffer.from(a))
  for (const id of ids) {
    try {
      const historial = readFileSync(join(dir, `${id}.jsonl`))
      if (bytes.some((a) => menciona(historial, a))) return id
    } catch {
      // sin historial legible: no es el que lo hizo
    }
  }
  return undefined
}

/**
 * Las sesiones viven en `data/sessions`: `<id>.json` con lo que es y `<id>.jsonl` con lo que pasó, un evento por
 * línea. Lo que está en disco es la verdad; el agente vivo se vuelve a abrir (retomando) cuando hace falta.
 */
export class Sessions {
  private metas = new Map<string, SessionMeta>()
  private events = new Map<string, AgentEvent[]>()
  private runs = new Map<string, AgentRun>()
  private compactarPendiente = new Set<string>()
  private compactando = new Set<string>()
  /** Si el hilo hace un video: lo decide su card, que este módulo no conoce. */
  esVideo: (meta: SessionMeta) => boolean = () => false
  /** Su card o, si es la de un elenco, la principal: con ella se escriben las líneas de su encargo. */
  cardDe: (meta: SessionMeta) => Card | undefined = () => undefined
  /** Lo que su card no le ofrece al agente (`Card.sinHerramientas`). */
  sinHerramientas: (meta: SessionMeta) => string[] | undefined = () => undefined

  /** Qué cambió en la carpeta de cada hilo durante su turno. */
  readonly cambios = new CambiosDeTurnos()
  /** El último turno de cada hilo, mientras se pueda deshacer. */
  readonly deshacer = new DeshacerTurnos()

  constructor(
    private dir: string,
    private push: (sessionId: string, from: number, events: AgentEvent[]) => void,
    private pushMeta: (meta: SessionMeta) => void,
    private pushRemoved: (id: string) => void,
    private pushDraft: (sessionId: string, draft: FileDraft) => void,
    private crearAgente: (opts: Parameters<typeof startCodex>[0]) => AgentRun = (opts) => {
      const p = proveedorDe(opts.model)
      const start = OTROS[p]?.start ?? (p === 'codex' ? startCodex : p === 'opencode' ? startOpenCode : startClaude)
      return conAgente(p, opts, (o) => start(o))
    },
    /** Lo que le falta al video del hilo, leído de su carpeta (`queFalta`, etapas.ts); nada si no es de un estilo. */
    private faltaDe: (meta: SessionMeta) => Falta | undefined = () => undefined,
    /** La etapa que espera al usuario y aún no tiene su archivo (`esperaDe`, etapas.ts); nada si no espera. */
    private esperaDe: (meta: SessionMeta) => Espera | undefined = () => undefined
  ) {
    mkdirSync(dir, { recursive: true })
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      let meta: SessionMeta
      try {
        meta = alDia(JSON.parse(readFileSync(join(dir, file), 'utf8')))
      } catch (error) {
        // Un hilo que no se puede leer no impide abrir los demás. Su archivo se queda donde está, para recuperarlo.
        console.error(`No se pudo leer el hilo ${file}, y se salta: ${mensaje(error)}`)
        continue
      }
      this.metas.set(meta.id, meta)
      const cortado = meta.running
      // Los hilos de antes de guardar cómo acabó su último turno lo leen una vez de su historial.
      if (!cortado && meta.acaboBien === undefined) {
        const cierre = this.load(meta.id).findLast((e) => e.t === 'turn_end')
        if (cierre?.t === 'turn_end') (meta.acaboBien = cierre.ok), this.save(meta)
      }
      const tareas = meta.background ?? []
      const mensajes = cortado ? sinLeer(this.load(meta.id)) : []
      // Un turno que seguía abierto cuando el servidor se cayó ya no va a terminar: se cierra a la vista.
      if (cortado) {
        const { texto, ...suyo } = dicho('chat', 'caida')
        this.emit(meta.id, { t: 'turn_end', at: Date.now(), ok: false, error: texto, ...suyo, caida: true })
      }
      // Lo que corría en segundo plano murió con el servidor.
      if (tareas.length) this.emit(meta.id, { t: 'background', tasks: [] })
      // El chat de una imagen del estudio no tiene agente que retomar: lo escribe el estudio (`hilo-imagen.ts`).
      if (!meta.imagenEstudio) this.retomar(meta, mensajes, cortado, tareas)
    }
    // La memoria se libera sin que nada lo avise: cada tanto se mira si ya cabe el siguiente video.
    // Y el vigilante de recursos toma el pulso del sistema y de los procesos de los agentes.
    vigilar()
    setTimeout(() => this.repartir())
    setInterval(() => (this.repartir(), this.cerrarRegistros()), 20_000).unref()
  }

  list(): SessionMeta[] {
    return [...this.metas.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  }

  get(id: string): { meta: SessionMeta; events: AgentEvent[] } | null {
    const meta = this.metas.get(id)
    return meta ? { meta, events: this.load(id) } : null
  }

  /** Lectura para la pantalla: el disco se lee sin bloquear otros hilos y las salidas repetidas no viajan. */
  async historial(id: string): Promise<{ meta: SessionMeta; events: AgentEvent[] } | null> {
    const meta = this.metas.get(id)
    if (!meta) return null
    let events = this.events.get(id)
    if (!events) {
      const file = join(this.dir, `${id}.jsonl`)
      const leidos = await leerHistorial(file, join(this.dir, 'vistas', `${id}.json`))
      // Si empezó a trabajar durante la lectura, el registro vivo ya incluye los nuevos eventos.
      events = this.events.get(id) ?? leidos
      if (!this.metas.has(id)) return null
      this.events.set(id, events)
      this.soltar(id)
    }
    return { meta, events: historialLigero(events) }
  }

  /** Lo que es un hilo, sin leer su historial. */
  meta(id: string): SessionMeta | undefined {
    return this.metas.get(id)
  }

  /** Su primer mensaje, sin cargar el historial si no estaba ya: Ideas y Mejoras unen los hilos por él. */
  primerUsuario(id: string): Extract<AgentEvent, { t: 'user' }> | undefined {
    if (!this.metas.has(id)) return undefined
    const vivos = this.events.get(id)
    if (vivos) return vivos.find((e): e is Extract<AgentEvent, { t: 'user' }> => e.t === 'user')
    return primerUsuario(join(this.dir, `${id}.jsonl`))
  }

  /** Panel de etapas: la carpeta del hilo, que el usuario cambia por otra (`server/etapas.ts`). */
  setCarpeta(id: string, carpeta: string) {
    const meta = this.metas.get(id)
    if (!meta) return
    meta.carpeta = carpeta
    this.save(meta)
  }

  /**
   * El hilo pasa a otra card y carpeta: el video que un chat de otra card hizo (una frutinovela pedida en «Nuevo
   * estilo») se adopta por el estilo que le toca, y su pestaña Video amanece con sus etapas. Conserva su historial.
   */
  adoptar(id: string, input: { cardId: string; cwd: string; carpeta?: string; title?: string }) {
    const meta = this.metas.get(id)
    if (!meta) return
    Object.assign(meta, input)
    this.save(meta)
  }

  /** El primer hilo cuyo historial menciona la ruta (el chat que trabajó ese proyecto desde otra card). */
  buscaEnHistorial(...agujas: string[]): string | undefined {
    return primeroQueMenciona(this.dir, this.metas.keys(), agujas)
  }

  /** Si hay un agente trabajando, en su turno o en segundo plano. Reiniciar el servidor lo cortaría. */
  anyRunning(): boolean {
    return [...this.metas.values()].some((m) => m.running || m.background?.length)
  }

  /** Con `carpeta`, el hilo nace sabiendo dónde trabaja: la de su video, nuevo o que ya existe. */
  create(input: {
    cardId: string
    title: string
    model: string
    effort?: string
    cwd: string
    carpeta?: string
    imagenEstudio?: string
    idioma?: IdiomaPieza
    encargo?: Encargo
  }): SessionMeta {
    const now = Date.now()
    const meta: SessionMeta = {
      id: now.toString(36) + Math.random().toString(36).slice(2, 6),
      ...input,
      createdAt: now,
      updatedAt: now,
      running: false
    }
    this.metas.set(meta.id, meta)
    this.events.set(meta.id, [])
    this.save(meta)
    return meta
  }

  /** Lo que pasó en el chat de una imagen del estudio (`hilo-imagen.ts`), sin mandarle nada a un agente. */
  registrarImagen(id: string, ...events: AgentEvent[]) {
    if (!this.metas.get(id)?.imagenEstudio) return
    for (const event of events) this.emit(id, event)
  }

  send(id: string, text: string, skill?: SkillRef, images: string[] = [], opts: Envio = {}): void {
    if (text.trim() === '/compact' && !images.length) return this.compactar(id)
    if (this.compactando.has(id)) throw falla(409, 'composer', 'esperaCompactacion')
    const meta = this.metas.get(id)
    if (!meta) throw falla(404, 'composer', 'sinSesion')
    if (meta.imagenEstudio) throw falla(409, 'composer', 'chatDeImagen')
    const falta = this.faltaArchivo(id, text, images, opts)
    if (falta) return this.avisar(id, falta)
    // Escribirle a un video que esperaba lo arranca ya, y lo que escribiste le llega en ese primer turno.
    if (meta.pendiente) {
      this.empezar(meta)
      return this.steer(id, text, images, opts)
    }
    const evento = eventoDe(meta, text, images, opts.estudio, this.cambiosDe(meta))
    this.emit(id, evento)
    const envio = opts.deHermit ? { text, images, deHermit: true } : { text: '', images, mensajes: [evento] }
    this.turno(meta, envio, skill, opts, 1)
  }

  /**
   * Por qué no se puede abrir un turno nuevo: la etapa actual espera un archivo del usuario y no está. Nada si no espera,
   * si ya lo entregó en el mensaje, si el turno es el primero (el agente tiene que pedirlo) o si se pide seguir igual.
   * El primer turno se deja pasar para que el agente pueda preguntar por él; después, sin el archivo no se gasta nada.
   */
  bloqueoEspera(...mensaje: Parameters<Sessions['faltaArchivo']>): string | undefined {
    return this.faltaArchivo(...mensaje)?.texto
  }

  /** Lo mismo con su clave, para guardarlo en el hilo o contestarlo. */
  faltaArchivo(
    id: string,
    text: string,
    images: string[] = [],
    opts: { permitirEspera?: boolean } = {}
  ): Frase | undefined {
    const meta = this.metas.get(id)
    if (!meta || meta.running || opts.permitirEspera) return undefined
    const espera = this.esperaDe(meta)
    if (!espera || this.esPrimerTurno(meta)) return undefined
    if (traeArchivo([text, ...images].join('\n'), espera)) return undefined
    return dicho('composer', 'faltaArchivo', espera.etapa, espera.archivo, espera.voz)
  }

  /** Un aviso para la persona, que se guarda en el hilo y se vuelve a decir en el idioma de quien lo lea. */
  private avisar(id: string, { texto, ...suyo }: Frase) {
    this.emit(id, { t: 'info', text: texto, ...suyo })
  }

  /** Si el agente no ha abierto ningún turno todavía: el primero siempre pasa, aunque falte lo que pide su etapa. */
  private esPrimerTurno(meta: SessionMeta): boolean {
    return !this.load(meta.id).some((e) => e.t === 'turn_start')
  }

  /** Cuántos videos tienen un agente trabajando, en su turno o en segundo plano. */
  videosTrabajando(): number {
    return [...this.metas.values()].filter((m) => (m.running || m.background?.length) && this.esVideo(m)).length
  }

  /** Cuántos agentes trabajan ahora, de video o no: el denominador del reparto de hilos. */
  private trabajando(): number {
    let n = 0
    for (const m of this.metas.values()) if (m.running || m.background?.length) n++
    return n
  }

  /** Si mandarle algo a este hilo pone a trabajar un video más: el que ya trabaja no suma, ni lo que no es video. */
  sumaVideo(meta: SessionMeta): boolean {
    return !meta.running && !meta.background?.length && this.esVideo(meta)
  }

  /**
   * Abre un turno. La skill del primer mensaje se recuerda en el hilo: mientras el agente no haya respondido no hay sesión
   * que retomar, y lo que se le vuelva a mandar (tras una caída, o un video del lote que empieza) la tiene que pedir.
   *
   * El agente recibe, en este orden, el resumen de un relevo, el encargo si lo perdió, el bloque del estudio y el mensaje;
   * las rutas de las imágenes, al final. `actuales`: cuántos mensajes del final del historial son los que van aquí, y no se
   * resumen.
   */
  private turno(
    meta: SessionMeta,
    envio: Pendiente,
    skill?: SkillRef,
    opts: Envio = {},
    actuales = envio.mensajes?.length ?? 0
  ) {
    const { text, images = [], mensajes = [], deHermit } = envio
    // Sin el bloque: el archivo de un clip elegido no es el que espera la etapa.
    const escrito = [text, ...mensajes.map((m) => m.text)].join('\n\n')
    const falta = this.faltaArchivo(meta.id, escrito, images, opts)
    if (falta) return this.avisar(meta.id, falta)
    if (skill) meta.skill = skill.name
    const pide = skill ?? (!meta.providerSessionId && meta.skill ? { name: meta.skill } : undefined)
    const relevo = !!meta.resumir
    const partes = [
      ...(relevo
        ? [resumenDelHilo(this.load(meta.id), rutaCarpeta(meta), actuales, meta.idioma, this.lineasDeSiempre(meta))]
        : []),
      ...(text ? [conBloque(this.bloqueEstudio(meta, undefined, deHermit), text)] : []),
      ...mensajes.map((m) => conBloque(this.bloqueEstudio(meta, m.estudio), m.text))
    ]
    // Los avisos van con el mensaje, detrás del resumen de un relevo.
    const suyo = relevo ? 1 : 0
    if (partes.length > suyo) partes[suyo] = this.conIdioma(meta, this.conEncargo(meta, partes[suyo], relevo))
    this.emit(meta.id, { t: 'turn_start', at: Date.now() })
    // Los procesos que nazcan de este agente (y los suyos: FFmpeg, WhisperX, Remotion) heredan el techo de
    // hilos que toca ahora: con varios agentes a la vez se reparten los núcleos en vez de pisarse.
    fijarHilos(this.trabajando())
    const visto = mensajes.length ? mensajes.map((m) => m.text).join('\n\n') : text
    this.runFor(meta).send(conRutas(partes.join('\n\n'), images), pide, images, visto)
  }

  /**
   * El mensaje con el aviso de que cambió el idioma de la app, si el agente aún no lo sabe. Solo lo lee él. Uno que empieza
   * no lo necesita: lo dicen sus instrucciones. Con un comando del agente, que va solo, espera al siguiente mensaje.
   */
  private conIdioma(meta: SessionMeta, text: string): string {
    const ahora = idiomaDelAgente()
    if (meta.idiomaRespuesta === ahora) return text
    const primero = this.esPrimerTurno(meta)
    const con = primero ? text : conBloque(cambioDeIdioma(), text)
    if (!primero && con === text) return text
    meta.idiomaRespuesta = ahora
    this.save(meta)
    return con
  }

  /** Lo que se eligió en el compositor. Un hilo de antes no lo guarda aparte: sale de su primer mensaje. */
  private encargo(meta: SessionMeta): Encargo | undefined {
    return meta.encargo ?? this.alEmpezar(meta)
  }

  /**
   * Lo elegido que vale ahora en un hilo, para las herramientas de voz, imágenes y clips de su agente: solo lo que su card
   * ofrece, y sin la voz vacía si el estilo hace la suya, que no es una elección. Se lee en cada pedido: puede cambiar.
   */
  encargoDe(id: string): Encargo | undefined {
    const meta = this.metas.get(id)
    const card = meta && this.cardDe(meta)
    if (!card) return undefined
    const encargo = leerEncargo(card, this.encargo(meta))
    if (encargo?.voz && !lineaVoz(card, encargo.voz.id)) delete encargo.voz
    return encargo
  }

  /** Las líneas de lo que se eligió en el compositor. */
  private lineas(meta: SessionMeta): string[] {
    const card = this.cardDe(meta)
    const encargo = this.encargo(meta)
    return card && encargo ? lineasDelEncargo(card, encargo) : []
  }

  /** Lo que se eligió al empezar, como lo dice su primer mensaje. */
  private alEmpezar(meta: SessionMeta): Encargo | undefined {
    return encargoDeTexto(this.primerUsuario(meta.id)?.text ?? '')
  }

  /** Las líneas de ahora y las del primer mensaje: si algo cambió, la vieja tampoco puede quedarse en un resumen. */
  private lineasDeSiempre(meta: SessionMeta): string[] {
    const card = this.cardDe(meta)
    const antes = this.alEmpezar(meta)
    return [...this.lineas(meta), ...(card && antes ? lineasDelEncargo(card, antes) : [])]
  }

  /** Lo que cambió en los selectores y el agente aún no sabe, en sus líneas. Lo que ya va en camino no cuenta. */
  private cambiosDe(meta: SessionMeta, enCamino = false): string[] {
    const { encargo, encargoDicho } = meta
    const card = encargoDicho && this.cardDe(meta)
    if (!card || !encargo || (meta.repetirEncargo === 'mandado' && !enCamino)) return []
    return CAMBIABLES.flatMap((clave) => {
      const linea = lineaDelCambio(card, encargo, clave)
      return linea === lineaDelCambio(card, encargoDicho, clave) ? [] : [linea]
    })
  }

  /**
   * Cambia lo elegido en un hilo ya empezado: solo lo que trae `dato`, comprobado como al empezar. El agente lo sabe con el
   * siguiente mensaje (`conEncargo`), y ningún turno empieza por esto. Volver a lo que ya sabía no le dice nada.
   */
  cambiarEncargo(id: string, dato: Partial<Record<Cambiable, unknown>>) {
    const meta = this.metas.get(id)
    const card = meta && this.cardDe(meta)
    const antes = meta && this.encargo(meta)
    if (!card || !antes) throw falla(404, 'composer', 'noExiste')
    const valido = leerEncargo(card, dato) ?? {}
    const encargo: Encargo = { ...antes }
    for (const clave of CAMBIABLES) {
      if (dato[clave] === undefined) continue
      const vacio = !dato[clave] && (clave === 'duracion' || clave === 'clips')
      // texto-fijo: el campo que está mal, como los de un cuerpo mal hecho (`server/http.ts`)
      if (!valido[clave] && !vacio) throw new ErrorHttp(400, `encargo.${clave}`)
      if (vacio) delete encargo[clave]
      else Object.assign(encargo, { [clave]: valido[clave] })
    }
    // Con un cambio en camino, lo que cuenta es lo que ese mensaje le dice; y va todo otra vez, por si no llega.
    const enCamino = meta.repetirEncargo === 'mandado'
    if (enCamino) meta.repetirEncargo = 'pendiente'
    meta.encargoDicho = enCamino ? antes : (meta.encargoDicho ?? antes)
    meta.encargo = encargo
    if (!this.cambiosDe(meta).length) delete meta.encargoDicho
    this.save(meta)
  }

  /**
   * El mensaje con lo elegido en el compositor, si la sesión del agente lo perdió (`repetirEncargo`) o el usuario lo cambió
   * (`encargoDicho`). Va una vez por cambio o por pérdida; tras un `relevo`, con cada resumen, porque uno que se repite es
   * de una sesión que no llegó a abrirse. La línea del idioma ya va en el resumen. Con un comando del agente, que va solo,
   * espera al siguiente mensaje.
   */
  private conEncargo(meta: SessionMeta, text: string, relevo = false): string {
    const cambios = this.cambiosDe(meta, relevo)
    const perdido = relevo || meta.repetirEncargo === 'pendiente'
    if (!perdido && !cambios.length) return text
    const lineas = perdido ? this.lineas(meta).filter((l) => !cambios.includes(l)) : []
    if (perdido && !relevo && meta.idioma) lineas.push(lineaIdioma(meta.idioma))
    const hay = lineas.length > 0 || cambios.length > 0
    const con = hay ? conBloque(avisoDeEncargo(lineas, cambios), text) : text
    if (hay && con === text) return text
    if (hay) meta.repetirEncargo = 'mandado'
    else delete meta.repetirEncargo
    this.save(meta)
    return con
  }

  /**
   * Cuándo hay que volver a decir el encargo: al acabar bien un `/compact`, cuando el agente avisa de que resumió él solo, y
   * si el turno que lo llevaba falló antes de que el agente hiciera nada, que no se sabe si lo leyó.
   */
  private mirarEncargo(meta: SessionMeta, event: AgentEvent) {
    const antes = meta.repetirEncargo
    const resumio =
      event.t === 'info'
        ? RESUMIO.includes(event.clave ?? '')
        : event.t === 'turn_end' && event.ok && this.compactando.has(meta.id)
    if (resumio) meta.repetirEncargo = 'pendiente'
    else if (antes !== 'mandado') return
    else if (event.t === 'text' || event.t === 'thinking' || event.t === 'tool') {
      delete meta.repetirEncargo
      delete meta.encargoDicho
    } else if (event.t === 'turn_end' && !event.ok) meta.repetirEncargo = 'pendiente'
    if (meta.repetirEncargo !== antes) this.save(meta)
  }

  /**
   * El bloque del estudio de un mensaje, con la carpeta de ahora; `''` si no lleva. Lo que Hermit escribe por su cuenta
   * lleva solo la carpeta, y solo en un video. Un fallo aquí no detiene el mensaje: sale sin bloque.
   */
  private bloqueEstudio(meta: SessionMeta, estudio?: ContextoEstudio, deHermit?: boolean): string {
    try {
      return estudio || (deHermit && this.esVideo(meta)) ? textoEstudio(estudio, rutaCarpeta(meta)) : ''
    } catch (error) {
      console.error(`El mensaje de ${meta.id} va sin lo del estudio: ${mensaje(error)}`)
      return ''
    }
  }

  /**
   * Un lote: un hilo por video, todos esperando, con su primer mensaje ya a la vista. `repartir` los arranca en orden
   * mientras quepan en la máquina.
   */
  crearLote(
    input: { cardId: string; model: string; effort?: string; cwd: string; idioma?: IdiomaPieza; encargo?: Encargo },
    videos: { title: string; text: string; carpeta: string }[],
    skill?: SkillRef,
    images: string[] = []
  ): SessionMeta[] {
    const lote = Date.now().toString(36)
    const metas = videos.map((v, i) => {
      const meta = this.create({ ...input, title: v.title })
      meta.lote = { id: lote, n: i + 1, de: videos.length, carpeta: v.carpeta }
      if (skill) meta.skill = skill.name
      meta.pendiente = { text: v.text, ...(images.length ? { images } : {}) }
      this.emit(meta.id, { t: 'user', text: v.text, at: Date.now(), ...(images.length ? { images } : {}) })
      return meta
    })
    this.repartir()
    return metas
  }

  /** «Empezar ya»: el video no espera su turno. */
  empezarYa(id: string) {
    const meta = this.metas.get(id)
    if (meta?.pendiente) this.empezar(meta)
  }

  /** Quita la pausa del lote: los que esperan vuelven a arrancar cuando quepan. */
  seguirLote(lote: string) {
    for (const meta of this.metas.values()) {
      if (meta.lote?.id !== lote || !meta.lote.pausa) continue
      delete meta.lote.pausa
      delete meta.lote.pausaDicho
      this.save(meta)
    }
    this.repartir()
  }

  private empezar(meta: SessionMeta) {
    const p = meta.pendiente
    if (!p) return
    delete meta.pendiente
    if (meta.lote) {
      delete meta.lote.pausa
      delete meta.lote.pausaDicho
    }
    this.turno(meta, p)
  }

  /**
   * Arranca los videos que esperan, del lote más viejo al más nuevo y en su orden, mientras quepan en la memoria y en el
   * disco. Los videos cuentan entre sí (`CABEN`): un chat que trabaja ya no les quita el sitio. En zona crítica de
   * memoria (`critico`, el vigilante de `recursos.ts`) no arranca nada pesado: la cola espera a que baje, y el trabajo
   * en curso nunca se interrumpe. A un hilo suelto no lo frena nada salvo eso.
   */
  private repartir() {
    const todos = [...this.metas.values()]
    const activos = todos.filter((m) => m.running || m.background?.length)
    let videos = activos.filter((m) => this.esVideo(m)).length
    let otros = activos.length - videos
    let total = activos.length
    const ahogado = critico()
    const esperan = todos
      .filter((m) => m.pendiente && !m.lote?.pausa)
      .sort((a, b) => a.createdAt - b.createdAt || (a.lote?.n ?? 0) - (b.lote?.n ?? 0))
    // Los sueltos que no son video arrancan siempre (con un tope de procesos); un video suelto también, salvo ahogado.
    for (const meta of esperan.filter((m) => !m.lote)) {
      const video = this.esVideo(meta)
      if (video ? ahogado : otros >= TOPE_OTROS || (ahogado && total > 0)) continue
      if (video) videos++
      else otros++
      total++
      this.empezar(meta)
    }
    for (const meta of esperan.filter((m) => m.lote)) {
      if (ahogado || videos >= CABEN || (total > 0 && ramLibreBytes() < LIBRE)) return
      const libre = libreEn(meta.cwd)
      if (libre !== null && libre < DISCO) {
        return this.pausar(meta.lote!.id, dicho('composer', 'pausaDisco', (libre / 1e9).toFixed(1)))
      }
      videos++
      total++
      this.empezar(meta)
    }
  }

  /**
   * Lo que una caída (del servidor o del proceso del agente) dejó a medias. Lo que le escribiste y el agente no llegó a
   * leer se le vuelve a mandar. Un video de un lote, que nadie mira mientras trabaja, además sigue solo donde se quedó.
   * Espera su turno como cualquier video del lote; un hilo suelto arranca ya.
   */
  private retomar(meta: SessionMeta, mensajes: Mensaje[], cortado: boolean, tareas: string[]) {
    if ((meta.retomas ?? 0) >= RETOMAS) return
    let text = ''
    // Cada mensaje va con lo que el usuario tenía delante al escribirlo.
    const resto: Omit<Pendiente, 'text'> = mensajes.length
      ? { mensajes: mensajes.map((m) => ({ text: m.text, ...(m.estudio ? { estudio: m.estudio } : {}) })) }
      : { deHermit: true }
    if (mensajes.length) {
      const varios = mensajes.length > 1
      // texto-fijo: lo lee el agente
      text = `(Hermit se cerró antes de que leyeras ${varios ? 'estos mensajes' : 'este mensaje'}. Te ${varios ? 'los' : 'lo'} vuelvo a mandar.)`
    } else if (meta.lote && (cortado || tareas.length)) {
      // texto-fijo: lo lee el agente
      const muerto = tareas.length ? `, y se cortó lo que corría en segundo plano (${tareas.join('; ')})` : ''
      text = `(Hermit se cerró a mitad de tu trabajo${muerto}.) Continúa donde te quedaste. Antes, mira en tu carpeta qué quedó a medias: un render o un subagente cortado no terminó.`
    }
    if (!text) return
    const images = mensajes.flatMap((m) => m.images ?? [])
    meta.retomas = (meta.retomas ?? 0) + 1
    meta.pendiente = { text, ...resto, ...(images.length ? { images } : {}) }
    this.save(meta)
    setTimeout(() => this.repartir())
  }

  /**
   * Una sesión del agente que ya no sirve: se pasó del tamaño del modelo o se colgó, y retomarla no la arregla. El hilo
   * sigue en otra, que empieza con el resumen de lo hablado. Si el fallo cortó el trabajo (`seguir`), arranca sola.
   */
  private relevar(meta: SessionMeta, seguir: boolean) {
    this.cerrar(meta.id)
    delete meta.providerSessionId
    meta.resumir = true
    meta.repetirEncargo = 'pendiente'
    const sola = seguir && (meta.retomas ?? 0) < RETOMAS
    if (sola) {
      meta.retomas = (meta.retomas ?? 0) + 1
      // texto-fijo: lo lee el agente
      meta.pendiente = { text: 'Sigue con lo que estabas haciendo, sin preguntar si no hace falta.', deHermit: true }
    }
    this.save(meta)
    this.avisar(meta.id, dicho('composer', sola ? 'relevoSigue' : 'relevoEspera'))
    if (sola) setTimeout(() => this.repartir())
  }

  /**
   * Un video que acaba con error (se cortó, el proveedor falló, llegaste al límite) para el lote: los que esperan no
   * arrancan hasta que digas «Seguir». Así un límite de uso no quema la cola entera en errores.
   */
  private pausar(lote: string, { texto, ...suyo }: Frase) {
    for (const meta of this.metas.values()) {
      if (!meta.pendiente || meta.lote?.id !== lote || meta.lote.pausa) continue
      meta.lote.pausa = texto
      meta.lote.pausaDicho = suyo
      this.save(meta)
    }
  }

  /**
   * Le habla al agente sin esperar a que acabe el turno; el mensaje guarda cuándo lo leerá (`entrega`). Sin turno en curso,
   * abre uno.
   */
  steer(id: string, text: string, images: string[] = [], opts: Envio = {}) {
    if (text.trim() === '/compact' && !images.length) return this.compactar(id)
    if (this.compactando.has(id)) throw falla(409, 'composer', 'esperaCompactacion')
    const meta = this.metas.get(id)
    if (!meta) throw falla(404, 'composer', 'sinSesion')
    if (meta.imagenEstudio) throw falla(409, 'composer', 'chatDeImagen')
    if (!meta.running) return this.send(id, text, undefined, images, opts)
    // Un comando del agente (`/algo`) no se sabe si lo atiende entre pasos. En la cola de Hermit espera como los demás.
    const suya = this.runs.get(id)?.entrega
    const entrega = suya === 'entre-pasos' && COMANDO.test(text) ? 'enviado' : suya
    const evento: Mensaje = {
      ...eventoDe(meta, text, images, opts.estudio, this.cambiosDe(meta)),
      ...(entrega ? { entrega } : {})
    }
    this.emit(id, evento)
    const suyo = conBloque(this.bloqueEstudio(meta, evento.estudio, opts.deHermit), text)
    const texto = this.conIdioma(meta, this.conEncargo(meta, suyo))
    this.runFor(meta).steer(conRutas(texto, images), images, text)
  }

  async interrupt(id: string) {
    this.compactarPendiente.delete(id)
    await this.runs.get(id)?.interrupt()
  }

  /** /compact es una operación del proveedor. Si está trabajando, se ejecuta al quedar libre. */
  compactar(id: string) {
    const meta = this.metas.get(id)
    if (!meta) throw falla(404, 'composer', 'sinSesion')
    if (meta.imagenEstudio) throw falla(409, 'composer', 'historialDeImagen')
    if (this.compactando.has(id) || this.compactarPendiente.has(id)) return
    if (meta.running || meta.background?.length) {
      this.compactarPendiente.add(id)
      this.avisar(id, dicho('composer', 'compactaraLuego'))
      return
    }
    const run = this.runFor(meta)
    if (!run.compact) throw falla(409, 'composer', 'noCompacta')
    this.compactando.add(id)
    const agente = proveedorDe(meta.model) === 'codex' ? 'Codex' : NOMBRE_AGENTE[proveedorDe(meta.model)]
    this.avisar(id, dicho('composer', 'compactando', agente))
    this.emit(id, { t: 'turn_start', at: Date.now() })
    try {
      run.compact()
    } catch (error) {
      this.emit(id, { t: 'turn_end', at: Date.now(), ok: false, ...errorDe(error) })
    }
  }

  /** Cambia el modelo de las siguientes respuestas. Se cierra el agente y el siguiente mensaje lo retoma con el nuevo. */
  setModel(id: string, model: string, effort?: string) {
    const meta = this.metas.get(id)
    // Cerrar el agente mataría lo que corre en segundo plano.
    if (!meta || meta.running || meta.background?.length) return
    if (proveedorDe(meta.model) !== proveedorDe(model))
      throw falla(
        400,
        'composer',
        'otroProveedor',
        NOMBRE_AGENTE[proveedorDe(meta.model)],
        NOMBRE_AGENTE[proveedorDe(model)]
      )
    meta.model = model
    meta.effort = effort
    this.cerrar(id)
    this.save(meta)
  }

  /** Un hilo archivado no espera respuesta: si está quieto, su proceso se cierra. */
  archive(id: string, archived: boolean) {
    const meta = this.metas.get(id)
    if (!meta) return
    meta.archived = archived || undefined
    if (archived) this.cerrarQuieto(id)
    this.save(meta)
  }

  /** Lo mete en una carpeta de «Proyectos» de la barra lateral; sin nombre, lo saca. No cambia su fecha. */
  aProyecto(id: string, proyecto: string) {
    const meta = this.metas.get(id)
    if (!meta) return
    meta.proyecto = proyecto || undefined
    this.save(meta)
  }

  /** Le pone otro nombre. Sin tocar `updatedAt`: renombrarlo no lo sube en la lista ni lo marca como terminado. */
  rename(id: string, title: string) {
    const meta = this.metas.get(id)
    if (!meta) return
    meta.title = title
    this.save(meta)
  }

  /** Borra la sesión del disco. Con el agente trabajando no: se cortaría a medias. */
  /**
   * `borrarArchivos` aparta los archivos del hilo (`server/borrar-hilo.ts`) después de cerrar su agente y antes de borrar
   * el hilo: si falla, el hilo se queda.
   */
  remove(id: string, borrarArchivos?: () => void) {
    const meta = this.metas.get(id)
    if (!meta) return
    if (meta.running || meta.background?.length) throw falla(409, 'composer', 'sigueTrabajando')
    this.cerrar(id)
    this.cambios.olvida(id)
    this.deshacer.olvida(id)
    this.cerrarRegistro(id)
    borrarArchivos?.()
    this.metas.delete(id)
    this.events.delete(id)
    rmSync(join(this.dir, `${id}.json`), { force: true })
    rmSync(join(this.dir, `${id}.jsonl`), { force: true })
    rmSync(join(this.dir, 'vistas', `${id}.json`), { force: true })
    this.pushRemoved(id)
  }

  /** Cierra el proceso del agente de un hilo. El siguiente mensaje abre otro que retoma la sesión (`providerSessionId`). */
  private cerrar(id: string) {
    clearTimeout(this.relojes.get(id))
    this.relojes.delete(id)
    this.despertadores.delete(id)
    const run = this.runs.get(id)
    this.runs.delete(id)
    run?.close()
  }

  /** Cierra el proceso de un hilo quieto: sin turno en curso ni nada en segundo plano, que se cortaría. */
  private cerrarQuieto(id: string) {
    const meta = this.metas.get(id)
    if (meta && !meta.running && !meta.background?.length) this.cerrar(id)
  }

  /** El reloj de un proceso quieto: corto en un lote, largo en un chat. */
  private relojes = new Map<string, ReturnType<typeof setTimeout>>()
  /** Los que dejaron un despertador (ScheduleWakeup, CronCreate): vive dentro del proceso, y cerrarlo lo perdería. */
  private despertadores = new Set<string>()

  /**
   * Cuando lo de segundo plano (subagentes, comandos, un Monitor) termina con el turno ya acabado, el hilo lo dice: el
   * agente suele cerrar su turno con «todo listo» mientras algo sigue, y sin esto había que preguntarle si ya acabó. Espera
   * `CALMA`: al terminar una tarea, Claude Code abre él solo un turno para leerla, y eso no es quedarse quieto. Solo con el
   * proceso del agente vivo: si se cerró o se reinició Hermit, lo de fondo se cortó, no terminó.
   *
   * Codex y OpenCode no abren ese turno: un video de Codex cerraba el suyo con sus subagentes trabajando y se quedaba
   * parado cuando acababan (29 de octubre). A ellos se les despierta para que sigan (`DESPERTARES`).
   */
  private avisarFondo(id: string, meta: SessionMeta, event: AgentEvent, habia: number) {
    if (event.t === 'user') this.despertados.delete(id)
    if (event.t === 'turn_start' || (event.t === 'background' && event.tasks.length)) {
      clearTimeout(this.fondoVacio.get(id))
      this.fondoVacio.delete(id)
    }
    if (event.t !== 'background' || event.tasks.length || !habia || meta.running || !this.runs.has(id)) return
    clearTimeout(this.fondoVacio.get(id))
    const reloj = setTimeout(() => {
      this.fondoVacio.delete(id)
      if (meta.running || meta.background?.length || !this.metas.has(id)) return
      // Solo si su último turno acabó bien: uno que detuviste, o que falló, no se retoma solo.
      const veces = this.despertados.get(id) ?? 0
      if (
        programaDe(proveedorDe(meta.model)) !== 'claude' &&
        meta.acaboBien &&
        veces < DESPERTARES &&
        this.runs.has(id)
      ) {
        this.despertados.set(id, veces + 1)
        this.avisar(id, dicho('composer', 'fondoSigue'))
        return this.turno(meta, {
          // texto-fijo: lo lee el agente
          text: 'Terminó lo que tenías en segundo plano (tus subagentes o comandos). Si lo que pidió el usuario aún no está acabado, sigue con lo que falta sin preguntar; si ya lo está, no hagas nada más.',
          deHermit: true
        })
      }
      this.avisar(id, dicho('composer', 'fondoAcabo'))
    }, CALMA)
    reloj.unref()
    this.fondoVacio.set(id, reloj)
  }
  private fondoVacio = new Map<string, ReturnType<typeof setTimeout>>()
  /** Cuántas veces seguidas se despertó a cada hilo sin que le escribiera el usuario. */
  private despertados = new Map<string, number>()

  /**
   * Un agente que cierra su turno con el video a medias se queda parado hasta que le escribes: un video de Codex, con el
   * borrador sin pasar la comprobación de movimiento, dijo «el video aún no está terminado» y acabó (29 de octubre).
   * Pasados `CALMA`, si el turno acabó bien, trabajó (usó alguna herramienta), no acaba preguntándote algo, no deja nada
   * en segundo plano (de eso se ocupa `avisarFondo`) y a la carpeta le falta algo que no tienes que dar tú (`faltaDe`),
   * Hermit le pide que siga. Vale para todos los estilos, también los tuyos: lo que falta sale de las etapas de su card.
   */
  private sinAcabar(id: string, meta: SessionMeta, event: AgentEvent) {
    if (event.t === 'turn_start' || event.t === 'user') {
      clearTimeout(this.aMedias.get(id))
      this.aMedias.delete(id)
    }
    if (event.t !== 'turn_end' || !event.ok || meta.background?.length || !this.runs.has(id)) return
    const list = this.load(id)
    const turno = list.slice(list.findLastIndex((e) => e.t === 'turn_start') + 1)
    const suyas = turno.filter((e) => e.t === 'tool' && !e.parent)
    // El bloque `<opciones>` va detrás de la pregunta, así que se quita antes de mirar si el turno acaba preguntando algo.
    const cierre = partirOpciones(ultimoTexto(turno)).texto
    if (!suyas.length || suyas.some((e) => e.t === 'tool' && PREGUNTAS.test(e.name)) || /\?[\s*_`)"»]*$/.test(cierre))
      return
    // Si el agente dijo que Flow lo reintenta solo, se le despierta a esa hora y no a los `CALMA`.
    const espera = esperaDeFlow(turno)
    clearTimeout(this.aMedias.get(id))
    const reloj = setTimeout(
      () => {
        this.aMedias.delete(id)
        if (meta.running || meta.background?.length || !meta.acaboBien || !this.metas.has(id) || !this.runs.has(id))
          return
        let falta: Falta | undefined
        try {
          falta = this.faltaDe(meta)
        } catch (error) {
          return console.error(`No se pudo leer qué le falta a ${id}: ${mensaje(error)}`)
        }
        if (!falta?.nombres.length) return
        const veces = this.despertados.get(id) ?? 0
        if (veces >= DESPERTARES) {
          return this.avisar(id, dicho('composer', 'sinAcabarTope', falta.rotulos, veces))
        }
        this.despertados.set(id, veces + 1)
        this.avisar(id, dicho('composer', 'sinAcabarSigue', falta.rotulos))
        this.turno(meta, {
          // texto-fijo: lo lee el agente
          text: `Cerraste tu turno, pero el video aún no está terminado: en su carpeta falta ${falta.nombres.join(', ')}. Sigue sin preguntar hasta terminarlo. Si una comprobación falla, arregla lo que dice y vuelve a probar; no cierres el turno con un borrador. Para solo si necesitas algo que únicamente puede darte el usuario, y entonces pídeselo con una pregunta.`,
          deHermit: true
        })
      },
      espera ? Math.max(CALMA, espera - Date.now()) : CALMA
    )
    reloj.unref()
    this.aMedias.set(id, reloj)
  }
  private aMedias = new Map<string, ReturnType<typeof setTimeout>>()

  /**
   * Conserva calientes los chats recientes y libera los quietos. Una tarea de fondo o un despertador impiden cerrarlo:
   * Claude Code puede abrir un turno él solo cuando termina una tarea. Los avisos tardíos renuevan el reposo. Un chat
   * solo se libera si retomarlo está comprobado: sin sesión guardada, o con un agente que abre una nueva si no sabe
   * retomar (ACP), perdería lo hablado.
   */
  private ocioso(id: string, meta: SessionMeta, event: AgentEvent) {
    clearTimeout(this.relojes.get(id))
    this.relojes.delete(id)
    if (event.t === 'turn_start' && meta.lote) this.despertadores.delete(id)
    if (
      event.t === 'tool' &&
      (event.name === 'ScheduleWakeup' || event.name === 'CronCreate') &&
      !(event.input as { stop?: boolean } | null)?.stop
    ) {
      this.despertadores.add(id)
    }
    if (
      meta.running ||
      meta.background?.length ||
      meta.pendiente ||
      (meta.lote && !meta.acaboBien) ||
      this.despertadores.has(id) ||
      !this.runs.has(id)
    )
      return
    const programa = programaDe(proveedorDe(meta.model))
    if (
      !meta.lote &&
      (!meta.providerSessionId || (programa !== 'claude' && programa !== 'codex' && programa !== 'opencode'))
    )
      return
    const reloj = setTimeout(
      () => {
        this.relojes.delete(id)
        this.cerrarQuieto(id)
      },
      meta.lote ? OCIOSO : AGENTE_OCIOSO
    )
    reloj.unref()
    this.relojes.set(id, reloj)
  }

  closeAll() {
    for (const reloj of this.relojes.values()) clearTimeout(reloj)
    this.relojes.clear()
    this.despertadores.clear()
    this.cambios.olvidaTodo()
    this.cerrarRegistros(true)
    for (const id of [...this.runs.keys()]) this.cerrar(id)
    // Si Hermit no se reinicia después (una actualización que falló), el siguiente mensaje retoma la sesión.
    this.runs.clear()
  }

  private runFor(meta: SessionMeta): AgentRun {
    const live = this.runs.get(meta.id)
    if (live) return live
    // Un hilo de Codex sigue con la llave o con la cuenta con que empezó; los de antes de las llaves, con la cuenta.
    const conLlave =
      proveedorDe(meta.model) === 'codex'
        ? meta.providerSessionId
          ? !!meta.conLlave
          : !!llaveEnUso('codex')
        : undefined
    const run = this.crearAgente({
      cwd: meta.cwd,
      model: meta.model,
      effort: meta.effort,
      resume: meta.providerSessionId,
      lote: !!meta.lote,
      hilo: meta.id,
      conLlave,
      sinHerramientas: this.sinHerramientas(meta),
      estudio: this.esVideo(meta) || otraPieza(this.cardDe(meta)),
      onEvent: (event) => this.emit(meta.id, event),
      onDraft: (draft) => this.pushDraft(meta.id, draft),
      // Un proceso muerto no recibe nada: se olvida, y el siguiente mensaje abre otro que retoma la sesión. Si se cayó,
      // lo que no leyó o lo que cortó sigue como tras una caída del servidor.
      onExit: (caida) => {
        if (this.runs.get(meta.id) === run) {
          clearTimeout(this.relojes.get(meta.id))
          this.relojes.delete(meta.id)
          this.despertadores.delete(meta.id)
          this.runs.delete(meta.id)
        }
        if (caida && this.metas.has(meta.id))
          this.retomar(meta, caida.turno ? sinLeer(this.load(meta.id)) : [], caida.turno, meta.background ?? [])
      },
      onProviderSession: (providerId) => {
        meta.providerSessionId = providerId
        meta.conLlave = conLlave || undefined
        delete meta.resumir
        this.save(meta)
      }
    })
    this.runs.set(meta.id, run)
    return run
  }

  private emit(id: string, event: AgentEvent) {
    // Un hilo borrado con su agente vivo: al cerrarse, el agente aún avisa de que se cerró, y ya no hay a quién.
    const meta = this.metas.get(id)
    if (!meta) return
    const habia = meta.background?.length ?? 0
    if (event.t === 'background') {
      if (event.tasks.join('\n') === (meta.background ?? []).join('\n')) return
      meta.background = event.tasks
      this.save(meta)
    }
    // Cuándo empezó: el chat dice cuánto lleva cada paso, también al abrir un hilo que ya trabajaba.
    if (event.t === 'thinking' || event.t === 'tool') event.at ??= Date.now()
    const list = this.load(id)
    list.push(event)
    this.anotar(id, JSON.stringify(event) + '\n')
    this.push(id, list.length - 1, [event])
    const running = event.t === 'turn_end' ? false : event.t === 'turn_start' ? true : meta.running
    if (event.t === 'turn_end' && event.ok) delete meta.retomas
    if (event.t === 'turn_end') meta.acaboBien = event.ok
    if (running !== meta.running || event.t === 'user') {
      meta.running = running
      meta.updatedAt = Date.now()
      this.save(meta)
    }
    this.mirarEncargo(meta, event)
    if (event.t === 'turn_end') this.compactando.delete(id)
    if (
      (event.t === 'turn_end' || event.t === 'background') &&
      !meta.running &&
      !meta.background?.length &&
      this.compactarPendiente.delete(id)
    ) {
      setTimeout(() => {
        try {
          this.compactar(id)
        } catch (error) {
          this.avisar(id, dicho('composer', 'sinCompactar', dentro(error)))
        }
      })
    }
    this.mirarCambios(id, meta, event)
    // Una caída es de este hilo y se retoma sola; un error del proveedor (un límite de uso) le pasaría a todos.
    if (event.t === 'turn_end' && !event.ok && !event.caida && meta.lote)
      this.pausar(
        meta.lote.id,
        event.error === undefined
          ? dicho('composer', 'pausaDetenido', meta.title)
          : dicho('composer', 'pausaError', meta.title, enIdioma(event.error, event))
      )
    // Los lotes liberan pronto su proceso; un chat lo conserva para volver y se cierra tras un reposo más largo.
    this.ocioso(id, meta, event)
    this.avisarFondo(id, meta, event, habia)
    this.sinAcabar(id, meta, event)
    if (event.t === 'turn_end' && event.relevo) this.relevar(meta, event.relevo === 'sigue')
    // Un agente que deja de trabajar libera sitio.
    if (event.t === 'turn_end' || event.t === 'background') setTimeout(() => this.repartir())
  }

  /** La lista de lo que cambió en el turno va en su propio evento, detrás del `turn_end`: ni el mensaje ni el fin la esperan. */
  private mirarCambios(id: string, meta: SessionMeta, event: AgentEvent) {
    // Resumir lo hablado no toca archivos, y no debe cancelar la lista del turno que acaba de terminar.
    if (meta.imagenEstudio || this.compactando.has(id)) return
    const carpeta = rutaCarpeta(meta) ?? meta.cwd
    if (event.t === 'turn_start' || (event.t === 'background' && event.tasks.length)) this.cambios.trabaja(id, carpeta)
    if (event.t === 'turn_start') {
      this.deshacer.olvida(id)
      this.cambios.empieza(id, carpeta, this.otroEn(id, carpeta))
    }
    if (event.t !== 'turn_end') return
    const fondo = !!meta.background?.length
    void this.cambios.acaba(id, carpeta).then((c) => {
      if (!c) return
      // Claude avisa a veces de lo que dejó de fondo justo después de cerrar el turno.
      const sigue = fondo || meta.background?.length ? { fondo: true } : {}
      this.emit(
        id,
        this.deshacer.acaba(id, carpeta, { t: 'cambios', turno: event.at, ...c.cambios, ...sigue }, c.durante)
      )
    })
  }

  /** Si otro hilo trabaja ahora en esa carpeta, en su turno o de fondo. */
  private otroEn(id: string, carpeta: string): boolean {
    const otros = [...this.metas.values()].filter((m) => m.id !== id && (m.running || m.background?.length))
    return otros.some((m) => seTocan(carpeta, rutaCarpeta(m) ?? m.cwd))
  }

  /**
   * Deshace el último turno del hilo, o lo rehace (`server/deshacer-turno.ts`); si no se puede, lanza el motivo. El hilo
   * recibe otra vez los `cambios` de ese turno, con lo que se puede hacer ahora: vale el último.
   */
  deshacerTurno(
    id: string,
    turno: number,
    accion: AccionTurno
  ): { carpeta: string; limpio: Promise<string | undefined> } {
    const meta = this.metas.get(id)
    if (!meta) throw falla(404, 'composer', 'sinSesion')
    const carpeta = rutaCarpeta(meta) ?? meta.cwd
    const impide = meta.running
      ? MOTIVOS.trabajando
      : this.cambios.mirando(id)
        ? MOTIVOS.mirando
        : meta.background?.length
          ? MOTIVOS.enFondo
          : this.otroEn(id, carpeta)
            ? MOTIVOS.otroHilo
            : seEscribe(carpeta, this.cambios.escribiendo?.() ?? [])
              ? MOTIVOS.escribiendo
              : undefined
    const posterior = this.load(id).some((e) => e.t === 'turn_end' && e.at > turno)
    const { cambios, limpio } = this.deshacer.hacer(id, turno, accion, { carpeta, impide, posterior })
    this.emit(id, cambios)
    return { carpeta, limpio }
  }

  /**
   * El historial de un hilo, del disco la primera vez. Quien lo quiera lo pide aquí cada vez, sin guardárselo: los de los
   * hilos quietos se sueltan (`soltar`), y una lista soltada ya no recibe lo nuevo.
   */
  private load(id: string): AgentEvent[] {
    let list = this.events.get(id)
    if (list) {
      // El más reciente al final: los primeros son los que se sueltan.
      this.events.delete(id)
      this.events.set(id, list)
    } else {
      const file = join(this.dir, `${id}.jsonl`)
      try {
        const fuente = statSync(file)
        const vista = JSON.parse(readFileSync(join(this.dir, 'vistas', `${id}.json`), 'utf8'))
        if (
          vista.version === 1 &&
          vista.bytes === fuente.size &&
          vista.mtime === fuente.mtimeMs &&
          Array.isArray(vista.events)
        ) {
          if (vista.terminado === false) escribir(() => appendFileSync(file, '\n'))
          list = vista.events as AgentEvent[]
          this.events.set(id, list)
          this.soltar(id)
          return list
        }
      } catch {
        /* La vista es regenerable; el registro original sigue siendo la fuente de verdad. */
      }
      const texto = existsSync(file) ? readFileSync(file, 'utf8') : ''
      // Una línea a medias (se cortó al escribirla) se salta, en vez de perder el hilo entero. Si es la última, se cierra
      // para que lo siguiente no se pegue a ella.
      if (texto && !texto.endsWith('\n')) escribir(() => appendFileSync(file, '\n'))
      list = []
      for (const linea of texto.split('\n').filter(Boolean)) {
        try {
          list.push(JSON.parse(linea))
        } catch {
          console.error(`El hilo ${id} tiene una línea dañada, y se salta.`)
        }
      }
      this.events.set(id, list)
      this.soltar(id)
    }
    return list
  }

  /**
   * Suelta los historiales que llevan más tiempo sin leerse, hasta dejar `EN_MEMORIA`, salvo el que se acaba de leer. Los
   * de los hilos que trabajan o esperan no: les llegan eventos a cada rato; y al que acaba de terminar le falta el de sus
   * cambios, que volvería a leer entero el historial. Lo que se suelta ya está en el disco, y se vuelve a leer de ahí.
   */
  private soltar(leido: string) {
    let sobran = this.events.size - EN_MEMORIA
    for (const id of this.events.keys()) {
      if (sobran <= 0) return
      const meta = this.metas.get(id)
      if (
        id === leido ||
        this.cambios.mirando(id) ||
        (meta && (meta.running || meta.background?.length || meta.pendiente))
      )
        continue
      this.events.delete(id)
      sobran--
    }
  }

  /**
   * Los registros (`<id>.jsonl`) que se están escribiendo, abiertos: abrir y cerrar el archivo con cada evento costaba 60
   * veces más, y mientras el agente escribe llegan decenas por segundo. Se cierran tras `QUIETO_REGISTRO` sin eventos, y
   * antes de borrar el hilo. Lo escrito llega al disco igual que antes: con cada evento, sin esperar a cerrarlo.
   */
  private registros = new Map<string, { fd: number; ultimo: number }>()

  private anotar(id: string, linea: string) {
    escribir(() => {
      let r = this.registros.get(id)
      if (!r) this.registros.set(id, (r = { fd: openSync(join(this.dir, `${id}.jsonl`), 'a'), ultimo: 0 }))
      r.ultimo = Date.now()
      try {
        writeSync(r.fd, linea)
      } catch (error) {
        // Un descriptor que dejó de valer no se reintenta: el siguiente evento abre otro.
        this.cerrarRegistro(id)
        throw error
      }
    })
  }

  private cerrarRegistro(id: string) {
    const r = this.registros.get(id)
    if (!r) return
    this.registros.delete(id)
    try {
      closeSync(r.fd)
    } catch {
      // Ya estaba cerrado.
    }
  }

  /** Los registros que llevan un rato sin eventos se cierran. Con `todos`, todos (al cerrar Hermit). */
  cerrarRegistros(todos = false) {
    const antes = Date.now() - QUIETO_REGISTRO
    for (const [id, r] of this.registros) if (todos || r.ultimo < antes) this.cerrarRegistro(id)
  }

  private save(meta: SessionMeta) {
    escribir(() => guardar(join(this.dir, `${meta.id}.json`), JSON.stringify(meta, null, 2)))
    this.pushMeta(meta)
  }
}

/**
 * Guarda en disco sin dejar que un error lo tumbe todo. Con el disco lleno, una escritura que falla cortaba el mensaje a
 * la mitad: se veía, pero nunca llegaba al agente. Así el hilo sigue en memoria y el agente lo recibe.
 */
function escribir(guardar: () => void) {
  try {
    guardar()
  } catch (error) {
    console.error(`No se pudo guardar el hilo: ${mensaje(error)}`)
  }
}
