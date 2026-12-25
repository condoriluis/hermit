import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { afterEach } from 'node:test'
import type { AgentEvent } from '../../shared/types.ts'
import { partirOpciones } from '../../shared/opciones.ts'
import { TIPOS_ACCION } from '../../shared/recortes-acciones.ts'
import { porcentaje } from './Arranque.tsx'
import { buildTimeline, errorLlano, toolSummary, type EstadoSubagente, type Item, type Subagente } from './items.ts'
import { IDIOMA, ponerIdioma } from '../../shared/idioma.ts'
import { CLAVES_TURNO } from '../../shared/errores.ts'
import { dicho, enIdioma } from '../../server/textos/index.ts'
import { textos } from './textos/index.ts'

afterEach(() => ponerIdioma('es-419'))

/** Como se armaba el hilo antes de leerlo por partes: todo de cero cada vez. Es la referencia. */
function deCero(events: AgentEvent[]): Item[] {
  const lanza = (name: string, input: any) =>
    (name === 'Agent' || name === 'Task') && (input?.tool === undefined || input.tool === 'spawnAgent')
  const items: Item[] = []
  const byId = new Map<string, Item>()
  let turnStart = 0
  const avisos = new Map<string, { status: EstadoSubagente; desde?: number; hasta?: number; cortado?: boolean }>()
  const lanzadores = new Set<string>()
  let fondo: string[] = []
  const finales: number[] = []
  events.forEach((e, i) => {
    switch (e.t) {
      case 'user':
        items.push({ kind: 'user', key: `u${i}`, text: e.text, images: e.images ?? [] })
        break
      case 'turn_start':
        turnStart = e.at
        break
      case 'text':
      case 'thinking': {
        const key = `${e.t}:${e.id}`
        const found = byId.get(key)
        if (found && (found.kind === 'text' || found.kind === 'thinking')) found.text += e.delta
        else {
          const item: Item =
            e.t === 'thinking'
              ? { kind: e.t, key, text: e.delta, parent: e.parent, at: e.at }
              : { kind: e.t, key, text: e.delta, parent: e.parent }
          byId.set(key, item)
          items.push(item)
        }
        break
      }
      case 'tool': {
        const item: Item = {
          kind: 'tool',
          key: `tool:${e.id}`,
          id: e.id,
          name: e.name,
          input: e.input,
          output: '',
          done: false,
          error: false,
          parent: e.parent
        }
        byId.set(item.key, item)
        items.push(item)
        if (lanza(e.name, e.input)) lanzadores.add(e.id)
        break
      }
      case 'tool_update': {
        const item = byId.get(`tool:${e.id}`)
        if (item?.kind !== 'tool') break
        if (e.output !== undefined) item.output = e.output
        if (e.delta) item.output += e.delta
        if (e.done) item.done = true
        if (e.error) item.error = true
        break
      }
      case 'turn_end':
        items.push({
          kind: 'turn_end',
          key: `end${i}`,
          ok: e.ok,
          error: e.error,
          caida: e.caida,
          costUsd: e.costUsd,
          ms: turnStart ? e.at - turnStart : 0
        })
        finales.push(e.at)
        for (const it of items)
          if (it.kind === 'tool' && !it.done && !(it.parent && lanzadores.has(it.parent))) it.done = true
        break
      case 'cambios': {
        const suyo = items.filter((it) => it.kind === 'turn_end')[finales.lastIndexOf(e.turno)]
        if (suyo) Object.assign(suyo, { cambios: e, escenas: [] })
        break
      }
      case 'info':
        items.push({ kind: 'info', key: `i${i}`, text: e.text })
        break
      case 'subagent': {
        const a = avisos.get(e.id)
        if (e.status !== 'running') avisos.set(e.id, { ...a, status: e.status, hasta: e.at })
        else if (a?.status !== 'running' || a.cortado) avisos.set(e.id, { status: 'running', desde: e.at })
        break
      }
      case 'background':
        fondo = e.tasks
        if (!e.tasks.length) for (const a of avisos.values()) if (a.status === 'running') a.cortado = true
        break
    }
  })
  const subagentes = new Map<string, Subagente>()
  for (const item of items) {
    if (item.kind !== 'tool' || !lanza(item.name, item.input)) continue
    const i = item.input ?? {}
    const titulo = toolSummary(item.name, i).detail || 'Subagente'
    const a = avisos.get(item.id)
    const estado: EstadoSubagente = a
      ? a.cortado && a.status === 'running'
        ? 'stopped'
        : a.status
      : !item.done || fondo.includes(titulo)
        ? 'running'
        : item.error
          ? 'failed'
          : 'completed'
    item.subagente = {
      id: item.id,
      titulo,
      tarea: titulo,
      encargo: String(i.prompt ?? ''),
      modelo: i.model,
      esfuerzo: i.effort,
      estado,
      desde: a?.desde,
      hasta: a?.hasta,
      items: []
    }
    subagentes.set(item.id, item.subagente)
  }
  for (const item of items) {
    const sub = 'parent' in item && item.parent ? subagentes.get(item.parent) : undefined
    if (!sub) continue
    sub.items.push(item)
    if (item.kind === 'tool' && !item.done && sub.estado !== 'running') item.done = true
  }
  for (const item of items) {
    if (item.kind !== 'text') continue
    const { texto, opciones } = partirOpciones(item.text)
    item.text = texto
    if (opciones.length) item.opciones = opciones
  }
  return items
}

/** Un generador con semilla, para que cada vuelta salga igual. */
function azar(semilla: number) {
  let s = semilla
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
}

/** Un hilo inventado con todo lo que puede pasar: texto con opciones, herramientas, subagentes dentro de subagentes, cortes. */
function hilo(semilla: number, largo: number): AgentEvent[] {
  const r = azar(semilla)
  const elige = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const events: AgentEvent[] = []
  const herramientas: string[] = []
  const lanzadores: string[] = []
  const finales: number[] = []
  let at = 1000
  for (let n = 0; n < largo; n++) {
    at += Math.floor(r() * 500)
    const padre = lanzadores.length && r() < 0.4 ? elige(lanzadores) : undefined
    const x = r()
    if (x < 0.05) events.push({ t: 'user', text: `hola ${n}`, at })
    else if (x < 0.1) events.push({ t: 'turn_start', at })
    else if (x < 0.35)
      events.push({
        t: 'text',
        id: `t${Math.floor(r() * 6)}`,
        delta: elige(['palabra ', '\n<opciones>\nSí\n', 'No\n</opciones>\n', '```\ncódigo\n', '```\n', '<op']),
        parent: padre
      })
    else if (x < 0.42) events.push({ t: 'thinking', id: `p${Math.floor(r() * 4)}`, delta: 'pienso ', parent: padre })
    else if (x < 0.52) {
      const id = `h${n}`
      const agente = r() < 0.3
      events.push({
        t: 'tool',
        id,
        name: agente ? 'Agent' : elige(['Bash', 'Read', 'Edit']),
        input: agente ? { description: `sub ${n}`, prompt: 'haz algo' } : { command: 'ls' },
        parent: padre
      })
      herramientas.push(id)
      if (agente) lanzadores.push(id)
    } else if (x < 0.75 && herramientas.length) {
      const id = r() < 0.05 ? 'nadie' : elige(herramientas)
      events.push({
        t: 'tool_update',
        id,
        ...(r() < 0.5 ? { output: `salida ${n}` } : { delta: `+${n}` }),
        ...(r() < 0.3 ? { done: true } : {}),
        ...(r() < 0.05 ? { error: true } : {})
      })
    } else if (x < 0.79) {
      // Dos fines en el mismo milisegundo no pasan.
      events.push({ t: 'turn_end', at: ++at, ok: r() < 0.8, costUsd: r() })
      finales.push(at)
    } else if (x < 0.8)
      // La lista de un turno cualquiera, también repetida, o de uno que no está.
      events.push({ t: 'cambios', turno: elige([...finales, 1]), lista: [{ ruta: `a${n}.md`, que: 'creado' }] })
    else if (x < 0.85 && lanzadores.length)
      events.push({
        t: 'subagent',
        id: elige(lanzadores),
        status: elige(['running', 'running', 'completed', 'failed', 'stopped']),
        at
      })
    else if (x < 0.9)
      events.push({ t: 'background', tasks: r() < 0.5 ? [] : lanzadores.slice(-2).map((l) => `sub ${l.slice(1)}`) })
    else if (x < 0.93 && herramientas.length)
      events.push({ t: 'tool', id: elige(herramientas), name: 'Bash', input: { command: 'otra vez' } })
    else events.push({ t: 'info', text: `aviso ${n}` })
  }
  return events
}

/** Lo que se dibuja, sin las referencias: dos armados iguales dan el mismo JSON. */
const plano = (items: Item[]) => JSON.parse(JSON.stringify(items))

test('Timeline: leer el hilo por partes da lo mismo que armarlo de cero', () => {
  for (let semilla = 1; semilla <= 40; semilla++) {
    const events = hilo(semilla, 400)
    const r = azar(semilla * 7)
    // Como llegan por el WebSocket: la lista crece por trozos de cualquier tamaño, cada vez otra lista.
    let lista: AgentEvent[] = []
    while (lista.length < events.length) {
      lista = [...lista, ...events.slice(lista.length, lista.length + 1 + Math.floor(r() * 12))]
      assert.deepEqual(
        plano(buildTimeline(lista)),
        plano(deCero(structuredClone(lista))),
        `semilla ${semilla}, ${lista.length} eventos`
      )
    }
  }
})

test('Timeline: el mensaje lleva lo que se tenía delante, y uno de antes sale igual que siempre', () => {
  const estudio = { t: 12.4, elegido: { tipo: 'clip', clipId: 'esc-03', desde: 10, hasta: 15 } } as const
  const [nuevo, viejo] = buildTimeline([
    { t: 'user', at: 1, text: 'hazlo más corto', estudio },
    { t: 'user', at: 2, text: 'Sobre el video: la escena 3 (0:10 – 0:15)\n\nhazlo más corto' }
  ] as AgentEvent[])
  assert.deepEqual(plano([nuevo]), [{ kind: 'user', key: 'u0', text: 'hazlo más corto', images: [], estudio }])
  assert.deepEqual(plano([viejo]), [
    { kind: 'user', key: 'u1', text: 'Sobre el video: la escena 3 (0:10 – 0:15)\n\nhazlo más corto', images: [] }
  ])
})

test('Timeline: la barra del arranque se ve hasta que arranca o acaba el turno', () => {
  const inicio: AgentEvent = { t: 'arranque', nombre: 'Antigravity', desde: 1, dura: 1000 }
  const barras = (events: AgentEvent[]) => buildTimeline(events).filter((i) => i.kind === 'arranque').length
  assert.equal(barras([inicio]), 1)
  assert.equal(barras([inicio, { ...inicio, listo: true }]), 0)
  assert.equal(barras([inicio, { t: 'turn_end', at: 2, ok: false, error: 'falló' }]), 0)
})

test('Arranque: el porcentaje sube con el tiempo y para en 95 hasta que acabe de verdad', () => {
  assert.equal(porcentaje(0, 1000, 0), 1)
  assert.equal(porcentaje(0, 1000, 500), 50)
  assert.equal(porcentaje(0, 1000, 5000), 95)
})

test('Timeline: lo que no cambió sigue siendo el mismo objeto', () => {
  const base: AgentEvent[] = [
    { t: 'user', text: 'hola', at: 1 },
    { t: 'turn_start', at: 1 },
    { t: 'text', id: 'a', delta: 'Uno' },
    { t: 'tool', id: 'h1', name: 'Bash', input: { command: 'ls' } },
    { t: 'tool_update', id: 'h1', output: 'x', done: true },
    { t: 'text', id: 'b', delta: 'Dos' }
  ]
  const antes = buildTimeline(base)
  const despues = buildTimeline([...base, { t: 'text', id: 'b', delta: ' y tres' }])
  assert.equal(despues[0], antes[0])
  assert.equal(despues[1], antes[1])
  assert.equal(despues[2], antes[2])
  assert.notEqual(despues[3], antes[3])
  assert.equal(despues[3].kind === 'text' && despues[3].text, 'Dos y tres')
  // La misma lista, otra vez: lo mismo, sin volver a armarlo.
  assert.equal(buildTimeline(base), antes)
})

test('Timeline: un subagente que no cambió es el mismo; el que trabaja, otro', () => {
  const base: AgentEvent[] = [
    { t: 'user', text: 'hola', at: 1 },
    { t: 'tool', id: 'a1', name: 'Agent', input: { description: 'Uno', prompt: 'p' } },
    { t: 'tool', id: 'a2', name: 'Agent', input: { description: 'Dos', prompt: 'p' } },
    { t: 'text', id: 'x', delta: 'del uno', parent: 'a1' },
    { t: 'text', id: 'y', delta: 'del dos', parent: 'a2' }
  ]
  const antes = buildTimeline(base)
  const despues = buildTimeline([...base, { t: 'text', id: 'y', delta: ' y más', parent: 'a2' }])
  assert.equal(despues[1], antes[1])
  assert.notEqual(despues[2], antes[2])
  assert.equal(despues[2].kind === 'tool' && despues[2].subagente?.items.length, 1)
})

test('Timeline: un hilo de Codex de antes enseña cada subagente en una fila, no un paso por aviso', () => {
  const aviso = (id: string, kind: string, hijo: string): AgentEvent => ({
    t: 'tool',
    id,
    name: 'subAgentActivity',
    input: {
      type: 'subAgentActivity',
      kind,
      model: kind === 'started' ? 'gpt-6.1-terra' : null,
      reasoningEffort: null,
      agentThreadId: hijo,
      agentPath: `/root/${hijo}`
    }
  })
  const items = buildTimeline([
    { t: 'user', text: 'hola', at: 1 },
    { t: 'turn_start', at: 1 },
    aviso('t:1', 'started', 'escenas'),
    { t: 'tool_update', id: 't:1', done: true, output: '' },
    aviso('t:2', 'interacted', 'escenas'),
    aviso('t:3', 'completed', 'escenas'),
    { t: 'tool', id: 't:4', name: 'Agent', input: { tool: 'wait', prompt: null } },
    { t: 'turn_end', at: 5, ok: true }
  ])
  const pasos = items.flatMap((i) => (i.kind === 'tool' ? [[i.name, i.subagente?.titulo, i.subagente?.estado]] : []))
  assert.deepEqual(pasos, [
    ['Agent', 'escenas', 'completed'],
    ['Agent', undefined, undefined]
  ])
  assert.equal(toolSummary('Agent', { tool: 'wait', prompt: null }).verb, 'Espera a sus subagentes')
})

test('errorLlano: el límite y la cuenta son los del agente del hilo, y con ChatGPT dice cuándo se reinicia', () => {
  const limite =
    'You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at Oct 27th, 2026 1:12 AM.'
  const codex = errorLlano(limite, false, 'codex')
  assert.equal(codex.titulo, 'Llegaste al límite de tu plan de ChatGPT')
  const hora = new Date('Oct 27, 2026 1:12 AM').toLocaleString(IDIOMA, {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
  assert.equal(codex.ayuda, `Se reinicia: ${hora}. Entonces pulsa «Reintentar».`)
  assert.equal(errorLlano('401 Unauthorized', false, 'codex').titulo, 'Tu cuenta de ChatGPT se desconectó')
  assert.equal(errorLlano('API Error: 529 overloaded').titulo, 'Claude no respondió')
  assert.equal(
    errorLlano('Se acabó tu uso gratis de OpenCode por ahora.', false, 'opencode').titulo,
    'Se acabó tu uso gratis de OpenCode'
  )
  assert.equal(
    errorLlano('El modelo gratis llegó a su límite por ahora.', false, 'opencode').titulo,
    'El modelo gratis está saturado'
  )
  assert.equal(
    errorLlano('Conecta tu cuenta de OpenCode en Opciones: es gratis.', false, 'opencode').titulo,
    'Falta tu cuenta de OpenCode'
  )
})

test('errorLlano: con su clave, un error en inglés da el mismo título y el mismo botón que el de siempre en español', () => {
  const casos = [
    [CLAVES_TURNO.caida, 'claude', 'Se cortó a mitad del trabajo'],
    [CLAVES_TURNO.detenido, 'claude', 'Lo detuviste'],
    [CLAVES_TURNO.sinCuentaOpenCode, 'opencode', 'Falta tu cuenta de OpenCode'],
    [CLAVES_TURNO.sinUsoGratis, 'opencode', 'Se acabó tu uso gratis de OpenCode'],
    [CLAVES_TURNO.modeloSaturado, 'opencode', 'El modelo gratis está saturado'],
    [CLAVES_TURNO.sinCuota, 'antigravity', 'Se acabó tu cuota de Antigravity']
  ] as const
  assert.equal(casos.length, Object.keys(CLAVES_TURNO).length)
  for (const [clave, agente, titulo] of casos) {
    const suyo = { clave, ...(clave === CLAVES_TURNO.sinCuota ? { datos: ['3 h'] } : {}) }
    const deAntes = enIdioma('', suyo)
    ponerIdioma('en')
    const ingles = enIdioma('', suyo)
    assert.notEqual(ingles, deAntes)
    const enIngles = errorLlano(ingles, false, agente, suyo)
    // El hilo de antes, sin clave y en español, se reconoce también con la app en inglés.
    assert.deepEqual(errorLlano(deAntes, false, agente).titulo, enIngles.titulo)
    ponerIdioma('es-419')
    assert.equal(errorLlano(ingles, false, agente, suyo).titulo, titulo)
    assert.deepEqual(errorLlano(ingles, false, agente, suyo), errorLlano(deAntes, false, agente))
  }
})

test('errorLlano en inglés: cuándo se reinicia, con AM y PM, y lo que dice el proveedor, tal cual', () => {
  ponerIdioma('en')
  const limite = errorLlano('usage limit, try again at Oct 27th, 2026 1:12 AM.', false, 'codex')
  assert.equal(limite.titulo, 'You’ve reached your ChatGPT plan limit')
  assert.match(limite.ayuda, /^It resets: Tuesday\b.*\b1:12\sAM\. Click “Retry” then\.$/)
  assert.match(errorLlano('se rompió').ayuda, /^The error says: “se rompió”\./)
  assert.equal(errorLlano('lo detuviste').tuyo, true)
})

test('lo guardado con clave llega a su fila con ella, y un subagente sin título se dice en el idioma de ahora', () => {
  const { texto, ...suyo } = dicho('agentes', 'detenido')
  const events: AgentEvent[] = [
    { t: 'turn_start', at: 1 },
    { t: 'tool', id: 'a', name: 'Agent', input: {} },
    { t: 'tool', id: 'b', name: 'subAgentActivity', input: { agentThreadId: 'h' } },
    { t: 'info', text: 'Un aviso', clave: 'composer.x', datos: [1] },
    { t: 'turn_end', at: 2, ok: false, error: texto, ...suyo },
    { t: 'background', tasks: ['Subagente de Codex'] }
  ]
  const items = buildTimeline(events)
  assert.deepEqual(
    items.find((i) => i.kind === 'info'),
    { kind: 'info', key: 'i3', text: 'Un aviso', clave: 'composer.x', datos: [1] }
  )
  assert.equal(items.find((i) => i.kind === 'turn_end')?.clave, CLAVES_TURNO.detenido)
  const suyos = () =>
    buildTimeline(events).flatMap((i) => (i.kind === 'tool' ? [[i.subagente?.titulo, i.subagente?.estado]] : []))
  const enEspanol = [
    ['Subagente', 'completed'],
    ['Subagente de Codex', 'running']
  ]
  assert.deepEqual(suyos(), enEspanol)
  ponerIdioma('en')
  assert.deepEqual(suyos(), [
    ['Subagent', 'completed'],
    ['Codex subagent', 'running']
  ])
  // Armado de cero en inglés, el segundo plano lo sigue reconociendo.
  assert.equal(buildTimeline(structuredClone(events)).filter((i) => i.kind === 'tool').length, 2)
  assert.deepEqual(
    buildTimeline(structuredClone(events)).flatMap((i) => (i.kind === 'tool' ? [i.subagente?.estado] : [])),
    ['completed', 'running']
  )
})

test('cada herramienta tiene sus dos formas en los dos idiomas', () => {
  for (const i of ['es-419', 'en'] as const) {
    ponerIdioma(i)
    const t = textos('chat')
    const parejas = [
      ...Object.values(t).filter((x) => Array.isArray(x)),
      ...[t.acciones, t.herramientas, t.conSubagentes].flatMap((x) => Object.values(x))
    ]
    assert.ok(parejas.length > 80)
    for (const p of parejas) assert.ok(p.length === 2 && p.every(Boolean), `${i}: ${p}`)
  }
  for (const [, ahora] of Object.values(textos('chat').acciones)) assert.match(ahora, /^[A-Z][a-z]+ing\b/)
  assert.deepEqual(nombre('mcp__editor__timeline_acciones', { accion: { tipo: 'trim', clipId: 'esc-03' } }), [
    'Trim',
    'Trimming',
    'esc-03'
  ])
})

const nombre = (name: string, input: object = {}) => {
  const { verb, ahora, detail } = toolSummary(name, input)
  return [verb, ahora, detail]
}
/** Las herramientas de un MCP de Hermit, leídas de su archivo. */
const deMcp = (archivo: string, forma: RegExp) =>
  [...readFileSync(join(import.meta.dirname, '../..', archivo), 'utf8').matchAll(forma)].map((m) => m[1])

test('toda herramienta de los MCP de Hermit tiene su nombre en español, la llame como la llame cada agente', () => {
  const suyas = {
    editor: deMcp('server/editor/mcp.mjs', /^ {4}name: '(\w+)'/gm),
    voz: deMcp('server/voz/mcp.mjs', /^ {4}name: '(\w+)'/gm),
    flow: deMcp('server/flow/mcp.mjs', /^ {4}name: '(\w+)'/gm),
    ideas: deMcp('server/ideas/mcp.ts', /\btool\(\s*'(\w+)'/g)
  }
  assert.deepEqual(
    Object.values(suyas).map((x) => x.length),
    [3, 3, 3, 6]
  )
  for (const [servidor, tools] of Object.entries(suyas))
    for (const tool of tools)
      for (const name of [
        `mcp__${servidor}__${tool}`,
        `${servidor}_${tool}`,
        `${tool} (${servidor} MCP Server)`,
        tool
      ]) {
        const { verb, ahora } = toolSummary(name, {})
        assert.doesNotMatch(verb + ahora, /_|herramienta/, `«${name}» se lee «${verb}»`)
        assert.equal(verb, toolSummary(`mcp__${servidor}__${tool}`, {}).verb, name)
      }
})

test('cada acción del Editor se dice por lo que hace', () => {
  for (const tipo of TIPOS_ACCION) {
    const [verb, ahora] = nombre('mcp__editor__timeline_acciones', { accion: { tipo } })
    assert.notEqual(verb, 'Edita el video', tipo)
    assert.match(ahora, /^\p{Lu}\p{L}*(ando|iendo|yendo)\b/u, tipo)
  }
  const acciones = (...xs: object[]) => nombre('mcp__editor__timeline_acciones', { acciones: xs })
  const recorta = (clipId: string) => ({ tipo: 'trim', clipId })
  assert.deepEqual(nombre('mcp__editor__timeline_acciones', { accion: recorta('esc-03') }), [
    'Recorta',
    'Recortando',
    'esc-03'
  ])
  assert.deepEqual(acciones(...['esc-01', 'esc-02', 'esc-03', 'esc-04', 'esc-04'].map(recorta)), [
    'Recorta',
    'Recortando',
    'esc-01, esc-02 y 2 más'
  ])
  assert.deepEqual(acciones(recorta('esc-01'), { tipo: 'delete', clipId: 'esc-02' }), [
    'Edita el video',
    'Editando el video',
    '2 cambios'
  ])
  assert.equal(acciones({ tipo: 'render', soloAudio: 'wav' })[0], 'Exporta el audio')
  // Lo que un agente mande mal no rompe la fila.
  for (const malo of [{}, { accion: 'trim' }, { acciones: [null, 3] }, { accion: { tipo: 'inventada' } }])
    assert.equal(nombre('mcp__editor__timeline_acciones', malo)[0], 'Edita el video')
})

test('las herramientas de cada agente, con la forma en que llegan', () => {
  // Claude
  assert.deepEqual(nombre('Glob', { pattern: 'clips/*.mp4' }), ['Busca archivos', 'Buscando archivos', 'clips/*.mp4'])
  const todos = [
    { content: 'Guion', status: 'completed' },
    { content: 'Voz', status: 'in_progress' }
  ]
  assert.equal(nombre('TodoWrite', { todos })[2], '1 de 2 · Voz')
  assert.deepEqual(nombre('mcp__navegador__browser_navigate', { url: 'https://a.test' }), [
    'Abre una página',
    'Abriendo una página',
    'https://a.test'
  ])
  assert.equal(nombre('mcp__navegador__browser_route_list')[0], 'Usa el navegador')
  // Codex: los archivos van en `changes`, y lo que no es comando ni cambio llega con el nombre de su tipo.
  const changes = ['a.md', 'b.md', 'c.md', 'd.md'].map((x) => ({ path: `/p/${x}`, kind: { type: 'update' }, diff: '' }))
  assert.equal(nombre('Edit', { changes })[2], '/p/a.md, /p/b.md y 2 más')
  assert.deepEqual(nombre('imageView', { type: 'imageView', id: 'x', path: '/p/a.png' }), [
    'Mira una imagen',
    'Mirando una imagen',
    '/p/a.png'
  ])
  assert.equal(nombre('Agent', { tool: 'closeAgent', prompt: null })[1], 'Cerrando un subagente')
  // Los de ACP y Pi, que repiten el comando o no describen nada.
  assert.equal(nombre('Bash', { command: 'ls', description: 'ls' })[2], 'ls')
  assert.equal(nombre('Grep', { query: 'marte' })[2], 'marte')
})

test('una herramienta que Hermit no conoce se dice en palabras, nunca con su nombre tal cual', () => {
  assert.deepEqual(nombre('mcp__github__create_issue', { title: 'Falla' }), [
    'Usa una herramienta',
    'Usando una herramienta',
    'create issue · Falla'
  ])
  assert.equal(nombre('dynamicToolCall', { n: 1 })[2], 'dynamic tool call')
  // Un título de ACP puede ser el JSON de lo que pide; un nombre, el de algo que ya tienen los objetos.
  assert.equal(nombre('{"proyecto":"x"}')[2], '')
  assert.equal(nombre('constructor')[0], 'Usa una herramienta')
  for (const input of [undefined, null, 'texto', 3]) assert.ok(toolSummary('mcp__x__y', input).verb)
})

const FIN = (at: number, mas: object = {}): AgentEvent => ({ t: 'turn_end', at, ok: true, ...mas })
const LISTA = (turno: number, ruta = 'recortes.json'): AgentEvent => ({
  t: 'cambios',
  turno,
  lista: [{ ruta, que: 'cambiado' }]
})
const finesDe = (...events: AgentEvent[]) =>
  buildTimeline(events).flatMap((i) => (i.kind === 'turn_end' ? [i.cambios?.lista[0].ruta] : []))

test('lo que cambió va en el fin de su turno, llegue cuando llegue', () => {
  const pide: AgentEvent = { t: 'user', text: 'hazlo', at: 1 }
  const empieza = (at: number): AgentEvent => ({ t: 'turn_start', at })
  // Sin lista no hay nada que decir: los hilos de antes.
  assert.deepEqual(finesDe(pide, empieza(1), FIN(2)), [undefined])
  // Dos turnos seguidos, cada uno con la suya.
  const dos = [pide, empieza(1), FIN(2), LISTA(2, 'a.md'), pide, empieza(3), FIN(4), LISTA(4, 'b.md')]
  assert.deepEqual(finesDe(...dos), ['a.md', 'b.md'])
  // La del primero llega con el segundo ya en marcha, y hasta cuando ya acabó.
  assert.deepEqual(finesDe(pide, empieza(1), FIN(2), pide, empieza(3), LISTA(2, 'a.md')), ['a.md'])
  assert.deepEqual(finesDe(pide, empieza(1), FIN(2), empieza(3), FIN(4), LISTA(2, 'a.md')), ['a.md', undefined])
  // Uno que falló o que detuviste también cambió cosas.
  assert.deepEqual(finesDe(pide, empieza(1), FIN(2, { ok: false, error: 'lo detuviste' }), LISTA(2, 'a.md')), ['a.md'])
  // De un turno que no está, nada.
  assert.deepEqual(finesDe(pide, empieza(1), FIN(2), LISTA(9)), [undefined])
})

test('si la lista de un turno llega otra vez, vale la última y sigue siendo una', () => {
  const events = [FIN(2), LISTA(2, 'a.md'), FIN(4)]
  assert.deepEqual(finesDe(...events), ['a.md', undefined])
  assert.deepEqual(finesDe(...events, { t: 'text', id: 'x', delta: 'sigo' }, LISTA(2, 'b.md')), ['b.md', undefined])
})

test('las escenas que tocó el montaje son las de su turno, sin lo que falló o se cortó', () => {
  const edita = (id: string, clipId: string, fin?: object): AgentEvent[] => [
    { t: 'tool', id, name: 'mcp__editor__timeline_acciones', input: { acciones: [{ tipo: 'trim', clipId }] } },
    ...(fin ? [{ t: 'tool_update', id, done: true, ...fin } as AgentEvent] : [])
  ]
  const items = buildTimeline([
    ...edita('a', 'esc-01', { output: '{}' }),
    FIN(2),
    ...edita('b', 'esc-03', { output: '{}' }),
    // Una salida larga se queda en el servidor al abrir el hilo.
    ...edita('c', 'esc-02', { largo: 9000 }),
    ...edita('d', 'esc-04', { output: 'no existe', error: true }),
    ...edita('e', 'esc-05'),
    FIN(4),
    LISTA(4)
  ])
  const fin = items.at(-1)
  assert.deepEqual(fin?.kind === 'turn_end' && fin.escenas, ['esc-02', 'esc-03'])
})
