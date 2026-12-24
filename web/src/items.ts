import { NOMBRE_AGENTE, type Proveedor } from '../../shared/providers'
import { partirOpciones } from '../../shared/opciones'
import type { ContextoEstudio } from '../../shared/contexto-estudio'
import type { AgentEvent, CambiosTurno } from '../../shared/types'
import { IDIOMA } from '../../shared/idioma'
import type { AccionTimeline } from '../../shared/recortes-acciones'

/** Lo que se dibuja: los eventos de la sesión juntados en bloques. */
export type Item =
  | { kind: 'user'; key: string; text: string; images: string[]; estudio?: ContextoEstudio }
  | { kind: 'text'; key: string; text: string; parent?: string; opciones?: string[] }
  | { kind: 'thinking'; key: string; text: string; parent?: string; at?: number }
  | {
      kind: 'tool'
      key: string
      id: string
      name: string
      input: any
      output: string
      largo?: number
      done: boolean
      error: boolean
      parent?: string
      subagente?: Subagente
      /** Cuándo empezó. Los hilos de antes no lo guardaban. */
      at?: number
    }
  | {
      kind: 'turn_end'
      key: string
      ok: boolean
      error?: string
      caida?: boolean
      costUsd?: number
      ms: number
      /** Lo que cambió en la carpeta durante el turno, si se sabe, y las escenas que tocó su montaje (`timeline_acciones`). */
      cambios?: CambiosTurno
      escenas?: string[]
    }
  | { kind: 'info'; key: string; text: string }
  | { kind: 'arranque'; key: string; nombre: string; desde: number; dura: number; acabado?: boolean }

export type EstadoSubagente = Extract<AgentEvent, { t: 'subagent' }>['status']

/**
 * Un subagente, como en T3 Code: en el hilo es una fila que dice cómo va, y abierta enseña lo suyo. Cuelga de la
 * herramienta que lo lanzó, y su `id` es el de ella: el `parent` de lo que hace, que va en `items`.
 */
export interface Subagente {
  id: string
  titulo: string
  encargo: string
  modelo?: string
  esfuerzo?: string
  estado: EstadoSubagente
  /** Cuándo empezó y cuándo acabó. Los hilos de antes no lo guardaban. */
  desde?: number
  hasta?: number
  items: Item[]
}

/** La herramienta que lanza un subagente: `Agent` (antes `Task`) en Claude; en Codex, la que lo crea. */
const lanzaSubagente = (name: string, input: any) =>
  (name === 'Agent' || name === 'Task') && (input?.tool === undefined || input.tool === 'spawnAgent')

/** Lo que se sabe de un subagente por sus avisos. `cortado`: el segundo plano se vació sin que avisara de su fin. */
type Aviso = { status: EstadoSubagente; desde?: number; hasta?: number; cortado?: boolean }

/**
 * Lo que va armado de los eventos de un hilo. Los eventos solo crecen por el final, así que cada vez se lee solo lo que
 * llegó. Un bloque que cambia se copia en vez de tocarse: el de antes sigue siendo el mismo objeto y su fila, memorizada
 * (`Timeline.tsx`), no se vuelve a dibujar.
 */
type Armado = {
  /** Cuántos eventos lleva leídos, y el último: si la lista ya no empieza igual, se arma de cero. */
  n: number
  ultimo?: AgentEvent
  bloques: Item[]
  /** Dónde está cada bloque que puede crecer (`text:<id>`, `tool:<id>`). */
  donde: Map<string, number>
  /** Las herramientas sin acabar, que el final del turno cierra. */
  abiertas: Set<number>
  /** Las herramientas que lanzan un subagente, en su orden. */
  lanzadores: number[]
  /** Sus ids, para saber qué cuelga de ellas. */
  idsLanzadores: Set<string>
  avisos: Map<string, Aviso>
  fondo: string[]
  turnStart: number
  /** Dónde está el fin de cada turno, por su hora: su lista de cambios llega después, a veces con el siguiente en marcha. */
  fines: Map<number, number>
  /** Dónde está la barra del arranque que sigue en curso. */
  arranque?: number
  /** El subagente de cada lanzador la vez anterior: si nada suyo cambió, va el mismo. */
  previos: Map<number, { bloque: Item; estado: EstadoSubagente; aviso?: Aviso; sub: Subagente; fila: Item }>
}

/** Por el primer evento de cada hilo: lo que lleva armado. */
const armados = new WeakMap<AgentEvent, Armado>()
/** Por la lista de eventos: lo que salió. El estudio y el chat piden la misma lista en el mismo dibujo. */
const salidas = new WeakMap<AgentEvent[], Item[]>()
/** El texto con sus opciones separadas, y la herramienta que un subagente parado dejó a medias, ya cerrada. */
const partidos = new WeakMap<Item, Item>()
const cerradas = new WeakMap<Item, Item>()
const NADA: Item[] = []

export function buildTimeline(events: AgentEvent[]): Item[] {
  if (!events.length) return NADA
  const hecho = salidas.get(events)
  if (hecho) return hecho
  let a = armados.get(events[0])
  if (!a || a.n > events.length || events[a.n - 1] !== a.ultimo) {
    a = {
      n: 0,
      bloques: [],
      donde: new Map(),
      abiertas: new Set(),
      lanzadores: [],
      idsLanzadores: new Set(),
      avisos: new Map(),
      fondo: [],
      turnStart: 0,
      fines: new Map(),
      previos: new Map()
    }
    armados.set(events[0], a)
  }
  for (let i = a.n; i < events.length; i++) leer(a, events[i], i)
  a.n = events.length
  a.ultimo = events[events.length - 1]
  const items = colgarSubagentes(a, a.bloques.map(partido)).filter((i) => i.kind !== 'arranque' || !i.acabado)
  salidas.set(events, items)
  return items
}

/** El agente ya arrancó, o el turno acabó sin que arrancara: su barra deja de verse. */
function acabarArranque(a: Armado) {
  const k = a.arranque
  const it = k === undefined ? undefined : a.bloques[k]
  if (it?.kind === 'arranque') a.bloques[k!] = { ...it, acabado: true }
  a.arranque = undefined
}

/** Suma un evento a lo armado. */
function leer(a: Armado, e: AgentEvent, i: number) {
  const { bloques, donde } = a
  const poner = (item: Item) => {
    bloques.push(item)
    return bloques.length - 1
  }
  switch (e.t) {
    case 'user':
      poner({
        kind: 'user',
        key: `u${i}`,
        text: e.text,
        images: e.images ?? [],
        ...(e.estudio ? { estudio: e.estudio } : {})
      })
      break
    case 'turn_start':
      a.turnStart = e.at
      break
    case 'text':
    case 'thinking': {
      const key = `${e.t}:${e.id}`
      const k = donde.get(key)
      const found = k === undefined ? undefined : bloques[k]
      if (found && (found.kind === 'text' || found.kind === 'thinking'))
        bloques[k!] = { ...found, text: found.text + e.delta }
      else
        donde.set(
          key,
          poner(
            e.t === 'thinking'
              ? { kind: e.t, key, text: e.delta, parent: e.parent, at: e.at }
              : { kind: e.t, key, text: e.delta, parent: e.parent }
          )
        )
      break
    }
    case 'tool': {
      let { id, name, input } = e
      // Los hilos de Codex de antes guardaron cada aviso de un subagente (`subAgentActivity`) como un paso: el primero de
      // cada uno es su fila, como la que hace ahora server/codex.ts, y los demás no se ven.
      if (name === 'subAgentActivity') {
        const s = (input ?? {}) as {
          agentThreadId?: string
          agentPath?: string
          model?: string | null
          reasoningEffort?: string | null
        }
        id = `subagente:${s.agentThreadId}`
        if (donde.has(`tool:${id}`)) break
        name = 'Agent'
        input = {
          description: s.agentPath?.split('/').filter(Boolean).pop() || 'Subagente de Codex',
          model: s.model ?? undefined,
          effort: s.reasoningEffort ?? undefined
        }
      }
      const key = `tool:${id}`
      const k = poner({
        kind: 'tool',
        key,
        id,
        name,
        input,
        output: '',
        done: false,
        error: false,
        parent: e.parent,
        ...(e.at === undefined ? {} : { at: e.at })
      })
      donde.set(key, k)
      a.abiertas.add(k)
      if (lanzaSubagente(name, input)) a.lanzadores.push(k), a.idsLanzadores.add(id)
      break
    }
    case 'tool_update': {
      const k = donde.get(`tool:${e.id}`)
      const item = k === undefined ? undefined : bloques[k]
      // Uno que no trae nada (las salidas viejas que quita `historialLigero`) deja el bloque como estaba.
      if (item?.kind !== 'tool' || (e.output === undefined && !e.delta && !e.done && !e.error && !e.largo)) break
      const nuevo = { ...item }
      if (e.output !== undefined) nuevo.output = e.output
      if (e.delta) nuevo.output += e.delta
      if (e.largo) nuevo.largo = e.largo
      if (e.done) nuevo.done = true
      if (e.error) nuevo.error = true
      bloques[k!] = nuevo
      if (nuevo.done) a.abiertas.delete(k!)
      break
    }
    case 'turn_end':
      acabarArranque(a)
      a.fines.set(e.at, bloques.length)
      poner({
        kind: 'turn_end',
        key: `end${i}`,
        ok: e.ok,
        error: e.error,
        caida: e.caida,
        costUsd: e.costUsd,
        ms: a.turnStart ? e.at - a.turnStart : 0
      })
      // Lo que quedó a medias cuando el turno acabó (cortado o con error) ya no va a terminar. Lo de un subagente sí
      // puede: trabaja aparte, y lo suyo se cierra con él.
      for (const k of a.abiertas) {
        const it = bloques[k]
        if (it.kind !== 'tool' || (it.parent && a.idsLanzadores.has(it.parent))) continue
        bloques[k] = { ...it, done: true }
        a.abiertas.delete(k)
      }
      break
    case 'cambios': {
      const k = a.fines.get(e.turno)
      const fin = k === undefined ? undefined : bloques[k]
      if (fin?.kind === 'turn_end') bloques[k!] = { ...fin, cambios: e, escenas: escenasTocadas(bloques, k!) }
      break
    }
    case 'info':
      poner({ kind: 'info', key: `i${i}`, text: e.text })
      break
    case 'arranque':
      if (e.listo) acabarArranque(a)
      else a.arranque = poner({ kind: 'arranque', key: `a${i}`, nombre: e.nombre, desde: e.desde, dura: e.dura })
      break
    case 'subagent': {
      const aviso = a.avisos.get(e.id)
      if (e.status !== 'running') a.avisos.set(e.id, { ...aviso, status: e.status, hasta: e.at })
      // Si ya trabajaba, sigue contando desde que empezó; si había acabado o se cortó, vuelve a empezar.
      else if (aviso?.status !== 'running' || aviso.cortado) a.avisos.set(e.id, { status: 'running', desde: e.at })
      break
    }
    case 'background':
      a.fondo = e.tasks
      // Sin nada en segundo plano no queda ningún subagente vivo: el que no avisó de su fin se cortó con su proceso.
      if (!e.tasks.length)
        for (const [id, aviso] of a.avisos)
          if (aviso.status === 'running') a.avisos.set(id, { ...aviso, cortado: true })
      break
  }
}

/** Las escenas que nombró el montaje del turno que acaba en `fin`, sin lo que falló. */
function escenasTocadas(bloques: Item[], fin: number): string[] {
  const escenas = new Set<string>()
  for (let k = fin - 1; k >= 0 && bloques[k].kind !== 'turn_end'; k--) {
    const b = bloques[k]
    // Sin salida, el turno se cortó antes de que contestara: no se sabe si se hizo.
    if (b.kind !== 'tool' || b.error || !(b.output || b.largo) || sinMcp(b.name) !== 'timeline_acciones') continue
    for (const { clipId } of accionesDe(b.input)) if (typeof clipId === 'string') escenas.add(clipId)
  }
  return [...escenas].sort()
}

/** El texto llega a trozos: el bloque de opciones se separa ya entero, o hasta donde llegó. */
function partido(item: Item): Item {
  if (item.kind !== 'text') return item
  let listo = partidos.get(item)
  if (!listo) {
    const { texto, opciones } = partirOpciones(item.text)
    listo = { ...item, text: texto }
    if (opciones.length) listo.opciones = opciones
    partidos.set(item, listo)
  }
  return listo
}

/**
 * Cada subagente cuelga de la herramienta que lo lanzó, con lo que hizo y cómo va. Sin sus avisos (un hilo de antes),
 * trabaja mientras su herramienta no acaba o mientras su título sigue en segundo plano. Lo de un subagente va siempre
 * después de quien lo lanzó: de atrás adelante, uno lanzado por otro ya está listo cuando se arma el que lo lanzó.
 */
function colgarSubagentes(a: Armado, items: Item[]): Item[] {
  if (!a.lanzadores.length) return items
  const hijos = new Map<string, number[]>()
  items.forEach((item, k) => {
    if ('parent' in item && item.parent && a.idsLanzadores.has(item.parent)) {
      const lista = hijos.get(item.parent)
      if (lista) lista.push(k)
      else hijos.set(item.parent, [k])
    }
  })
  // Si dos lanzadores dicen el mismo id, lo suyo cuelga del último.
  const ultimo = new Map<string, number>()
  for (const k of a.lanzadores) {
    const item = items[k]
    if (item.kind === 'tool') ultimo.set(item.id, k)
  }
  for (let j = a.lanzadores.length - 1; j >= 0; j--) {
    const k = a.lanzadores[j]
    const item = items[k]
    if (item.kind !== 'tool') continue
    const i = item.input ?? {}
    const titulo = toolSummary(item.name, i).detail || 'Subagente'
    const aviso = a.avisos.get(item.id)
    const estado: EstadoSubagente = aviso
      ? aviso.cortado && aviso.status === 'running'
        ? 'stopped'
        : aviso.status
      : !item.done || a.fondo.includes(titulo)
        ? 'running'
        : item.error
          ? 'failed'
          : 'completed'
    const suyos = (ultimo.get(item.id) === k ? (hijos.get(item.id) ?? []) : []).map((h) => {
      let hijo = items[h]
      // Lo que dejó a medias un subagente que ya no trabaja no va a terminar.
      if (hijo.kind === 'tool' && !hijo.done && estado !== 'running') {
        let cerrada = cerradas.get(hijo)
        if (!cerrada) cerradas.set(hijo, (cerrada = { ...hijo, done: true }))
        items[h] = hijo = cerrada
      }
      return hijo
    })
    const previo = a.previos.get(k)
    if (
      previo &&
      previo.bloque === item &&
      previo.estado === estado &&
      previo.aviso === aviso &&
      mismos(previo.sub.items, suyos)
    ) {
      items[k] = previo.fila
      continue
    }
    const sub: Subagente = {
      id: item.id,
      titulo,
      encargo: String(i.prompt ?? ''),
      modelo: i.model,
      esfuerzo: i.effort,
      estado,
      desde: aviso?.desde,
      hasta: aviso?.hasta,
      items: suyos
    }
    const fila = { ...item, subagente: sub }
    a.previos.set(k, { bloque: item, estado, aviso, sub, fila })
    items[k] = fila
  }
  return items
}

const mismos = (x: Item[], y: Item[]) => x.length === y.length && x.every((item, i) => item === y[i])

/** Lo que se ve en el hilo: lo de cada subagente va dentro de su fila. Lo de uno que no se sabe cuál es, suelto. */
export function delHilo(items: Item[]): Item[] {
  const lanzados = new Set(items.flatMap((i) => (i.kind === 'tool' && i.subagente ? [i.id] : [])))
  return items.filter((i) => !('parent' in i && i.parent && lanzados.has(i.parent)))
}

export const ESTADO_SUBAGENTE: Record<EstadoSubagente, string> = {
  running: 'Trabajando',
  completed: 'Listo',
  failed: 'Falló',
  stopped: 'Detenido'
}

/**
 * La segunda línea de su fila: lo último que hace, o en qué estaba si falló o se detuvo; si acabó bien, el principio
 * de su respuesta.
 */
export function lineaDeSubagente(s: Subagente): string {
  const llano = (t: string) =>
    t
      .slice(0, 400)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[`*_#>|]/g, '')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/\s+/g, ' ')
      .trim()
  if (s.estado === 'completed') {
    const respuesta = s.items.findLast((i) => i.kind === 'text' && i.text.trim())
    return respuesta?.kind === 'text' ? llano(respuesta.text) : ''
  }
  const ultimo = s.items.findLast((i) => i.kind !== 'thinking' || i.text.trim())
  if (ultimo?.kind === 'tool') {
    const { verb, detail } = toolSummary(ultimo.name, ultimo.input)
    return detail ? `${verb} · ${detail}` : verb
  }
  if (ultimo?.kind === 'thinking') return 'Pensando…'
  return ultimo?.kind === 'text' ? llano(ultimo.text) : ''
}

/** Su modelo y su esfuerzo, como los pidió el agente: «Sonnet · medium», «GPT-6.1 Terra · high». */
export const modeloDeSubagente = (s: Subagente) =>
  [s.modelo && nombreDeModelo(s.modelo), s.esfuerzo].filter(Boolean).join(' · ')
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const nombreDeModelo = (m: string) => {
  const gpt = /^gpt-([\d.]+)(?:-(.+))?$/i.exec(m)
  return gpt ? [`GPT-${gpt[1]}`, ...(gpt[2]?.split('-') ?? []).map(mayuscula)].join(' ') : mayuscula(m)
}

/** Lo que se le manda al agente al pulsar «Reintentar». */
export const REINTENTAR = 'Sigue donde te quedaste.'

/**
 * Un turno que acabó mal, en palabras de todos los días: qué pasó y qué hacer. `reintentar`: pedirle que siga puede
 * bastar. `tuyo`: lo detuviste tú, no es un fallo. El error tal cual se ve al pasar el ratón. `agente`: el del hilo, que
 * nombra el plan y la cuenta (con Codex, los de ChatGPT). Con OpenCode, sus modelos gratis se saturan o se acaba el uso gratis.
 */
export function errorLlano(
  error = '',
  caida = false,
  agente: Proveedor = 'claude'
): { titulo: string; ayuda: string; reintentar: boolean; tuyo?: boolean } {
  const nombre = NOMBRE_AGENTE[agente]
  // La caída la marca el servidor. Los hilos de antes de la marca traen la frase con que sessions.ts cierra el turno.
  if (caida || /^el servidor se cerró a mitad del turno/.test(error)) {
    return {
      titulo: 'Se cortó a mitad del trabajo',
      ayuda: 'Lo que ya hizo sigue en su carpeta. Pulsa «Reintentar» y sigue desde ahí.',
      reintentar: true
    }
  }
  if (/^lo detuviste/i.test(error))
    return {
      titulo: 'Lo detuviste',
      ayuda: 'Dile qué cambiar, o pulsa «Reintentar» para que siga.',
      reintentar: true,
      tuyo: true
    }
  if (agente === 'opencode' && /^Conecta tu cuenta de OpenCode/.test(error)) {
    return {
      titulo: 'Falta tu cuenta de OpenCode',
      ayuda: 'Conéctala en Opciones: es gratis. Luego pulsa «Reintentar».',
      reintentar: true
    }
  }
  // El uso gratis se acaba en todos los modelos gratis a la vez: cambiar a otro gratis no sirve.
  if (agente === 'opencode' && /uso gratis|free usage/i.test(error)) {
    return {
      titulo: 'Se acabó tu uso gratis de OpenCode',
      ayuda:
        'Vuelve solo, en unas horas o al día siguiente: OpenCode no dice cuándo. Es de tu computadora: cambiar de cuenta no lo repone. Mientras, elige abajo un modelo de pago de OpenCode, Claude o ChatGPT, y pulsa «Reintentar».',
      reintentar: true
    }
  }
  if (agente === 'opencode' && /modelo gratis|rate.?limit|too many requests|\b429\b/i.test(error)) {
    return {
      titulo: 'El modelo gratis está saturado',
      ayuda: 'Espera unos minutos y pulsa «Reintentar», o elige otro modelo gratis.',
      reintentar: true
    }
  }
  if (agente === 'antigravity' && /^Se acabó tu cuota/.test(error))
    return { titulo: 'Se acabó tu cuota de Antigravity', ayuda: error, reintentar: true }
  if (/hit your .*limit|usage limit|rate.?limit|out of usage|spend limit|credit balance|\b429\b/i.test(error)) {
    const cuando = reinicio(error)
    return {
      titulo: `Llegaste al límite de tu plan de ${nombre}`,
      ayuda: `${cuando ? `Se reinicia: ${cuando}.` : 'En Opciones ves cuándo se reinicia.'} Entonces pulsa «Reintentar».`,
      reintentar: true
    }
  }
  if (/\/login|not logged in|authenticat|oauth|\b401\b|invalid api key|credential/i.test(error)) {
    return {
      titulo: `Tu cuenta de ${nombre} se desconectó`,
      ayuda: 'Vuelve a conectarla en Opciones y pulsa «Reintentar».',
      reintentar: true
    }
  }
  if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|network|fetch failed|connection error|socket hang up/i.test(error)) {
    return { titulo: 'No hay conexión a internet', ayuda: 'Revisa la conexión y pulsa «Reintentar».', reintentar: true }
  }
  if (
    /overload|API Error:? 5\d\d|ETIMEDOUT|timed? ?out|service unavailable|internal server error|bad gateway/i.test(
      error
    )
  ) {
    return {
      titulo: `${nombre} no respondió`,
      ayuda: 'Suele ser pasajero: espera un momento y pulsa «Reintentar».',
      reintentar: true
    }
  }
  if (/prompt is too long|too many tokens|context (window|length)/i.test(error)) {
    return {
      titulo: 'La conversación ya es demasiado larga',
      ayuda: 'Abre un hilo nuevo y cuéntale dónde se quedó este.',
      reintentar: false
    }
  }
  if (/ENOSPC|no space left/i.test(error))
    return { titulo: 'El disco está lleno', ayuda: 'Libera espacio y pulsa «Reintentar».', reintentar: true }
  // Casi siempre es que lo detuviste, en los hilos de antes de que el servidor lo dijera.
  if (error === 'error_during_execution')
    return {
      titulo: 'Se detuvo antes de terminar',
      ayuda: 'Si lo detuviste tú, dile qué cambiar. Si no, pulsa «Reintentar».',
      reintentar: true
    }
  return {
    titulo: 'Se detuvo por un error',
    ayuda: `${error ? `El error dice: «${error.slice(0, 160)}». ` : ''}Pulsa «Reintentar» o cuéntale qué pasó.`,
    reintentar: true
  }
}

/**
 * Cuándo se reinicia el límite, si el error lo dice. Claude: «· resets 5pm (<zona horaria>)» o, en los de antes,
 * «|<segundos>». ChatGPT: «try again at Oct 27th, 2026 1:12 AM.», en la hora de esta computadora.
 */
function reinicio(error: string): string | undefined {
  const fecha = (d: Date) =>
    d.toLocaleString(IDIOMA, { weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const segundos = /\|(\d{10})\b/.exec(error)?.[1]
  if (segundos) return fecha(new Date(Number(segundos) * 1000))
  const chatgpt = /try again at (.+?)\.?\s*$/i.exec(error)?.[1]
  if (chatgpt) {
    const d = new Date(chatgpt.replace(/(\d)(st|nd|rd|th)\b/, '$1'))
    return isNaN(d.getTime()) ? chatgpt : fecha(d)
  }
  return /\bresets? (?:at )?([^·(\n]+)/i.exec(error)?.[1].trim() || undefined
}

/** Lo que se lee de una herramienta: qué hace, dicho en su fila («Lee») y mientras trabaja («Leyendo»). */
type Nombre = readonly [verb: string, ahora: string]

/** Lo que hace Codex con sus subagentes, aparte de lanzarlos. */
const CON_SUBAGENTES: Record<string, Nombre> = {
  wait: ['Espera a sus subagentes', 'Esperando a sus subagentes'],
  sendInput: ['Escribe al subagente', 'Escribiendo al subagente'],
  sendMessage: ['Escribe al subagente', 'Escribiendo al subagente'],
  followupTask: ['Le encarga más al subagente', 'Encargando más al subagente'],
  resumeAgent: ['Retoma un subagente', 'Retomando un subagente'],
  closeAgent: ['Cierra un subagente', 'Cerrando un subagente'],
  interruptAgent: ['Detiene un subagente', 'Deteniendo un subagente'],
  listAgents: ['Mira sus subagentes', 'Mirando sus subagentes']
}

/** Cada acción del Editor (`timeline_acciones`). Una nueva en `AccionTimeline` no compila hasta tener aquí su nombre. */
const ACCIONES: Record<AccionTimeline['tipo'], Nombre> = {
  split: ['Corta', 'Cortando'],
  trim: ['Recorta', 'Recortando'],
  move: ['Mueve', 'Moviendo'],
  delete: ['Quita', 'Quitando'],
  duplicate: ['Duplica', 'Duplicando'],
  reorder: ['Cambia el orden', 'Cambiando el orden'],
  detachAudio: ['Separa el audio', 'Separando el audio'],
  setVolume: ['Cambia el volumen', 'Cambiando el volumen'],
  setFade: ['Suaviza el sonido', 'Suavizando el sonido'],
  setTransition: ['Cambia la transición', 'Cambiando la transición'],
  setSpeed: ['Cambia la velocidad', 'Cambiando la velocidad'],
  addText: ['Pone un texto', 'Poniendo un texto'],
  setKeyframes: ['Pone movimiento', 'Poniendo movimiento'],
  setAnimation: ['Pone una animación', 'Poniendo una animación'],
  render: ['Arma el video', 'Armando el video'],
  setCover: ['Cambia la portada', 'Cambiando la portada'],
  setVoiceLine: ['Cambia la voz', 'Cambiando la voz'],
  regenVoiceLine: ['Repite la voz', 'Repitiendo la voz'],
  addMedia: ['Añade un archivo', 'Añadiendo un archivo'],
  setSubtitles: ['Cambia los subtítulos', 'Cambiando los subtítulos'],
  setSubtitleStyle: ['Cambia el estilo de los subtítulos', 'Cambiando el estilo de los subtítulos'],
  setImage: ['Ajusta una imagen', 'Ajustando una imagen'],
  addEffect: ['Pone un efecto', 'Poniendo un efecto'],
  setEffect: ['Ajusta un efecto', 'Ajustando un efecto']
}

/**
 * Las herramientas que no llevan nada más que decir que su nombre y un campo: las de los MCP de Hermit (voz, Ideas y el
 * navegador), las demás de Claude y las de Codex que no son un comando ni un cambio.
 */
const HERRAMIENTAS: Record<string, readonly [...Nombre, campo?: string]> = {
  voces: ['Busca una voz', 'Buscando una voz', 'buscar'],
  generar_voz: ['Genera la voz', 'Generando la voz', 'salida'],
  estado_voz: ['Espera la voz', 'Esperando la voz'],
  parecidos: ['Busca videos parecidos', 'Buscando videos parecidos', 'texto'],
  buscar_tiktok: ['Busca en TikTok', 'Buscando en TikTok', 'termino'],
  buscar_instagram: ['Busca en Instagram', 'Buscando en Instagram', 'termino'],
  cuenta_tiktok: ['Mira una cuenta de TikTok', 'Mirando una cuenta de TikTok', 'usuario'],
  comentarios_tiktok: ['Lee comentarios de TikTok', 'Leyendo comentarios de TikTok', 'usuario'],
  cuenta_instagram: ['Mira una cuenta de Instagram', 'Mirando una cuenta de Instagram', 'usuario'],
  browser_navigate: ['Abre una página', 'Abriendo una página', 'url'],
  browser_navigate_back: ['Vuelve a la página anterior', 'Volviendo a la página anterior'],
  browser_reload: ['Recarga la página', 'Recargando la página'],
  browser_snapshot: ['Mira la página', 'Mirando la página'],
  browser_take_screenshot: ['Captura la página', 'Capturando la página'],
  browser_find: ['Busca en la página', 'Buscando en la página'],
  browser_click: ['Pulsa', 'Pulsando', 'element'],
  browser_hover: ['Señala', 'Señalando', 'element'],
  browser_type: ['Escribe en la página', 'Escribiendo en la página', 'element'],
  browser_fill_form: ['Rellena un formulario', 'Rellenando un formulario'],
  browser_select_option: ['Elige una opción', 'Eligiendo una opción', 'element'],
  browser_press_key: ['Pulsa una tecla', 'Pulsando una tecla', 'key'],
  browser_file_upload: ['Sube un archivo', 'Subiendo un archivo'],
  browser_wait_for: ['Espera a la página', 'Esperando a la página', 'text'],
  browser_tabs: ['Cambia de pestaña', 'Cambiando de pestaña'],
  browser_close: ['Cierra el navegador', 'Cerrando el navegador'],
  Glob: ['Busca archivos', 'Buscando archivos', 'pattern'],
  LS: ['Mira una carpeta', 'Mirando una carpeta', 'path'],
  NotebookEdit: ['Edita', 'Editando', 'notebook_path'],
  TaskCreate: ['Apunta una tarea', 'Apuntando una tarea', 'subject'],
  TaskUpdate: ['Pone al día una tarea', 'Poniendo al día una tarea', 'subject'],
  TaskList: ['Mira sus tareas', 'Mirando sus tareas'],
  TaskGet: ['Mira sus tareas', 'Mirando sus tareas'],
  TaskOutput: ['Mira cómo va una tarea', 'Mirando cómo va una tarea'],
  BashOutput: ['Mira cómo va un comando', 'Mirando cómo va un comando'],
  KillShell: ['Detiene un comando', 'Deteniendo un comando'],
  AskUserQuestion: ['Te pregunta', 'Preparando una pregunta'],
  EnterPlanMode: ['Prepara un plan', 'Preparando un plan'],
  ExitPlanMode: ['Presenta su plan', 'Presentando su plan'],
  imageView: ['Mira una imagen', 'Mirando una imagen', 'path'],
  imageGeneration: ['Genera una imagen', 'Generando una imagen'],
  plan: ['Prepara un plan', 'Preparando un plan']
}

/** El final de una ruta, que es lo que cambia de un clip a otro (`clips/esc-03.mp4`). */
export const finDeRuta = (ruta: string) => ruta.split(/[\\/]/).slice(-2).join('/')

/** El nombre de una herramienta sin su MCP, que cada agente escribe a su manera: `mcp__voz__voces`, `voz_voces`, `voz/voces`. */
export function sinMcp(name: string): string {
  return name
    .replace(/^mcp__.+?__/, '')
    .replace(/^(?:editor|voz|flow|ideas|navegador)(?:__|[_.:/-])(?=[a-z])/, '')
    .replace(/ \([^)]* MCP Server\)$/i, '')
}

/** El nombre de una herramienta que Hermit no conoce, en palabras: `create_issue` → «create issue». Lo que no son palabras, nada. */
export const enPalabras = (name: string) =>
  /[{}[\]<>]/.test(name)
    ? ''
    : name
        .replace(/([a-z\d])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .trim()
        .toLowerCase()
        .slice(0, 60)

/** Los archivos que cambia un `Edit`: uno en Claude; en Codex, los de sus `changes`. */
export const rutasDeCambio = (input: any): string[] =>
  input?.file_path
    ? [String(input.file_path)]
    : Array.isArray(input?.changes)
      ? input.changes.flatMap((c: any) => (typeof c?.path === 'string' ? [c.path] : []))
      : []

/** Las acciones de un `timeline_acciones`: una (`accion`) o un lote (`acciones`). */
export const accionesDe = (input: any): Record<string, any>[] =>
  (Array.isArray(input?.acciones) ? input.acciones : [input?.accion]).filter((a: any) => a && typeof a === 'object')

/** Una acción del Editor dicha en llano: qué hace y a qué. */
export function deAccion(a: Record<string, any>): { nombre: Nombre; que: string } {
  const nombre = a.tipo === 'render' && a.soloAudio ? (['Exporta el audio', 'Exportando el audio'] as const) : undefined
  const id = a.clipId ?? a.clip ?? a.imagenId ?? a.textoId ?? a.efectoId ?? a.audioId
  const archivo = a.ruta ?? a.archivo
  return {
    nombre: nombre ?? ACCIONES[a.tipo as AccionTimeline['tipo']] ?? ['Edita el video', 'Editando el video'],
    que: String(id ?? (archivo ? finDeRuta(String(archivo)) : (a.texto ?? '')))
  }
}

/** Los primeros de una lista: «esc-01, esc-02 y 3 más». */
const primeros = (cosas: string[], n = 2) =>
  cosas.length > n + 1 ? `${cosas.slice(0, n).join(', ')} y ${cosas.length - n} más` : cosas.join(', ')

/** El archivo que corre un comando (`python skills/x/unir.py …` → `unir.py`): lo único suyo que dice algo sin saber de comandos. */
const programa = (comando: unknown) =>
  /(?:^|[\s"'\\/])([\w.-]+\.(?:py|mjs|cjs|js|ts|sh|ps1))(?=["'\s]|$)/.exec(String(comando ?? ''))?.[1] ?? ''

/**
 * Una línea que dice qué hizo la herramienta, como en T3 Code: el verbo y su objeto. `ahora` es el verbo mientras trabaja
 * (`paso-actual.ts`), con `corto` si su objeto se dice con menos: ahí y en su fila.
 */
export function toolSummary(name: string, input: any): { verb: string; ahora: string; detail: string; corto?: string } {
  const i = input ?? {}
  const short = (p: unknown) => String(p ?? '').replace(/^[A-Z]:\\Users\\[^\\]+/i, '~')
  const con = ([verb, ahora]: Nombre, detail: unknown = '', corto?: string) => ({
    verb,
    ahora,
    detail: typeof detail === 'string' ? detail : String(detail ?? ''),
    ...(corto === undefined ? {} : { corto })
  })
  switch (name) {
    case 'Bash':
    case 'PowerShell': {
      // Un agente que no describe sus comandos repite el comando donde iría.
      const que = i.description && i.description !== i.command ? String(i.description) : ''
      return con(
        [name === 'Bash' ? 'Comando' : 'PowerShell', 'Ejecutando un comando'],
        que ? `${que} · ${i.command}` : i.command,
        que || programa(i.command)
      )
    }
    case 'Read':
      return con(['Lee', 'Leyendo'], short(i.file_path), finDeRuta(String(i.file_path ?? '')))
    case 'Write':
      return con(['Escribe', 'Escribiendo'], short(i.file_path), finDeRuta(String(i.file_path ?? '')))
    case 'Edit':
    case 'MultiEdit': {
      const rutas = rutasDeCambio(i)
      return con(['Edita', 'Editando'], primeros(rutas.map(short)), primeros(rutas.map(finDeRuta)))
    }
    case 'Grep':
      return con(['Busca', 'Buscando'], `${i.pattern ?? i.query ?? ''}${i.path ? ` en ${short(i.path)}` : ''}`)
    case 'WebSearch':
      return con(['Busca en la web', 'Buscando en la web'], i.query)
    case 'WebFetch':
      return con(['Lee la web', 'Leyendo una página'], i.url)
    case 'Skill':
      return con(['Skill', 'Usando la skill'], i.skill ?? i.name)
    case 'Agent':
      // En Codex, `tool` dice qué hace con sus subagentes: solo `spawnAgent` lanza uno.
      if (i.tool && i.tool !== 'spawnAgent')
        return con(CON_SUBAGENTES[i.tool] ?? ['Subagentes', 'Con sus subagentes'], i.prompt?.slice(0, 120))
      return con(['Subagente', 'Esperando al subagente'], i.description ?? i.prompt?.slice(0, 120))
    case 'SendMessage':
      return con(['Escribe al subagente', 'Escribiendo al subagente'], i.summary ?? i.message)
    case 'TaskStop':
      return con(['Detiene la tarea', 'Deteniendo la tarea'], i.task_id, '')
    case 'Monitor':
      return con(['Vigila', 'Vigilando'], i.description ?? i.command, String(i.description ?? ''))
    case 'ScheduleWakeup': {
      if (i.stop) return con(['Ya no vuelve', 'Cancelando su aviso'], 'cancela su aviso', '')
      const s = Number(i.delaySeconds) || 0
      return con(
        ['Vuelve en', 'Programando su vuelta'],
        `${s < 60 ? `${s} s` : `${Math.round(s / 60)} min`}${i.reason ? ` · ${i.reason}` : ''}`
      )
    }
    case 'ToolSearch':
      // `select:WebSearch,WebFetch` dice qué herramientas carga.
      return con(
        ['Carga herramientas', 'Cargando herramientas'],
        String(i.query ?? '')
          .replace(/^select:/, '')
          .replaceAll(',', ', '),
        ''
      )
    case 'TodoWrite': {
      const tareas: any[] = Array.isArray(i.todos) ? i.todos : []
      const hechas = tareas.filter((t) => t?.status === 'completed').length
      const una = tareas.find((t) => t?.status === 'in_progress')?.content
      return con(
        ['Lista de tareas', 'Organizando sus tareas'],
        tareas.length ? `${hechas} de ${tareas.length}${una ? ` · ${una}` : ''}` : ''
      )
    }
  }
  const suya = sinMcp(name)
  switch (suya) {
    case 'generar_video':
      return con(['Video', 'Generando el video'], finDeRuta(String(i.salida ?? '')))
    case 'generar_imagen':
      return con(['Imagen', 'Generando la imagen'], finDeRuta(String(i.salida ?? '')))
    case 'estado_flow':
      return i.id
        ? con(['Espera en Flow', 'Esperando a Flow'], `pedido ${i.id}`, '')
        : con(['Créditos de Flow', 'Mirando los créditos de Flow'], 'lo que les queda a tus cuentas', '')
    case 'timeline_leer':
      return con(['Mira la línea de tiempo', 'Mirando la línea de tiempo'], i.video)
    case 'timeline_estado':
      return con(['Mira cómo va el video', 'Mirando cómo va el video'], i.video)
    case 'timeline_acciones': {
      const acciones = accionesDe(i).map(deAccion)
      const iguales = acciones.length > 0 && acciones.every((a) => a.nombre === acciones[0].nombre)
      if (iguales) return con(acciones[0].nombre, primeros([...new Set(acciones.map((a) => a.que).filter(Boolean))]))
      return con(['Edita el video', 'Editando el video'], acciones.length ? `${acciones.length} cambios` : '')
    }
  }
  const conocida = Object.hasOwn(HERRAMIENTAS, suya) ? HERRAMIENTAS[suya] : undefined
  if (conocida) {
    const [verb, ahora, campo] = conocida
    const valor = campo && typeof i[campo] === 'string' ? (i[campo] as string) : ''
    return con([verb, ahora], valor, /^(salida|path|notebook_path)$/.test(campo ?? '') ? finDeRuta(valor) : undefined)
  }
  if (suya.startsWith('browser_')) return con(['Usa el navegador', 'Usando el navegador'])
  // Las demás (las de otro MCP, una nueva de un agente): cómo se llama, en palabras, y el primer texto que lleva.
  const primero = typeof input === 'object' ? Object.values(i).find((v) => typeof v === 'string') : String(input ?? '')
  const palabras = enPalabras(suya)
  return con(
    ['Usa una herramienta', 'Usando una herramienta'],
    [palabras, primero].filter(Boolean).join(' · '),
    palabras
  )
}

export function duration(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`
}

export function compact(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} M` : n >= 1000 ? `${Math.round(n / 1000)} k` : String(n)
}
