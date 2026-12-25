/**
 * Un hilo de `frutinovela` o `devnovela` al que el agente no llegó a contestar vuelve a mandar la skill que tiene
 * guardada. Esas skills ya no las elige el agente por su cuenta (`disable-model-invocation`, `agents/openai.yaml`), así que
 * Hermit tiene que seguir pidiéndolas por su nombre: como la orden `/nombre` a Claude, que es como la pide el usuario, y
 * con su ruta y su `type: 'skill'` a Codex. Con los adaptadores de verdad y sus programas simulados: no arranca ninguno.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-novela-skill-'))
// Las llaves y los programas de los agentes se buscan ahí, que se lee al cargar los módulos.
process.env.APPDATA = raiz

/** Lo que recibiría Claude Code: `query` lee los mensajes y no abre nada. */
const aClaude: unknown[] = []
Object.assign(globalThis, { __hermitAClaude: aClaude })
const SDK = `export const query = ({ prompt }) => ({
  async *[Symbol.asyncIterator]() { for await (const m of prompt) globalThis.__hermitAClaude.push(m.message.content) },
  close() {}, async interrupt() {}, async mcpServerStatus() { return [] }
})
export const createSdkMcpServer = () => ({})
export const tool = () => ({})`
registerHooks({
  resolve(modulo, contexto, sigue) {
    if (modulo !== '@anthropic-ai/claude-agent-sdk') return sigue(modulo, contexto)
    return { url: `data:text/javascript,${encodeURIComponent(SDK)}`, shortCircuit: true }
  }
})
const { startClaude } = await import('./claude.ts')
const { startCodex } = await import('./codex.ts')
const { Sessions } = await import('./sessions.ts')
const { SKILLS } = await import('./skills.ts')

const nada = () => {}
after(async () => {
  // Lo último de cada hilo se guarda justo después de cerrar.
  await new Promise((listo) => setTimeout(listo, 50))
  rmSync(raiz, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

/** Un hilo con la skill de antes al que nadie contestó: al volver a abrir Hermit, su mensaje se manda solo otra vez. */
function retomar(skill: string, model: string, crear: ConstructorParameters<typeof Sessions>[5]) {
  const dir = mkdtempSync(join(raiz, 'hilos-'))
  const mudo = () => ({ send: nada, steer: nada, async interrupt() {}, close: nada })
  const antes = new Sessions(dir, nada, nada, nada, nada, mudo)
  const { id } = antes.create({ cardId: skill, title: 'Sin respuesta', model, cwd: raiz })
  antes.send(id, 'La boda del mango', { name: skill, path: join(SKILLS, skill, 'SKILL.md') })
  antes.closeAll()
  const ahora = new Sessions(dir, nada, nada, nada, nada, crear)
  assert.equal(ahora.meta(id)?.providerSessionId, undefined)
  return ahora
}
async function llega<T>(que: string, leer: () => T | undefined): Promise<T> {
  const limite = Date.now() + 15_000
  for (;;) {
    const v = leer()
    if (v !== undefined) return v
    if (Date.now() > limite) assert.fail(`No llegó ${que}`)
    await new Promise((r) => setTimeout(r, 10))
  }
}

for (const skill of ['frutinovela', 'devnovela']) {
  test(`${skill}: Claude recibe la orden /${skill} al principio del mensaje`, async (t) => {
    aClaude.length = 0
    const s = retomar(skill, 'claude-prueba', (o) => startClaude(o))
    t.after(() => s.closeAll())
    const texto = await llega('el mensaje', () => aClaude[0])
    assert.match(String(texto), new RegExp(`^/${skill} [^]*La boda del mango`))
    // La marca quita la skill de lo que Claude elige; que el usuario no la pueda pedir sería esta otra.
    assert.doesNotMatch(readFileSync(join(SKILLS, skill, 'SKILL.md'), 'utf8'), /user-invocable/)
  })

  test(`${skill}: Codex recibe la skill por su nombre y con la ruta de la de Hermit`, async (t) => {
    let entrada: { type: string; name?: string; path?: string; text?: string }[] | undefined
    const s = retomar(skill, 'codex:gpt-prueba', (o) =>
      startCodex(o, () => ({
        ready: Promise.resolve(),
        async request<T>(method: string, params?: unknown): Promise<T> {
          if (method === 'turn/start') entrada = (params as { input: typeof entrada }).input
          return { account: { type: 'chatgpt' }, thread: { id: 'h' }, turn: { id: 't', status: 'inProgress' } } as T
        },
        close: nada
      }))
    )
    t.after(() => s.closeAll())
    const input = await llega('el turno', () => entrada)
    const path = join(SKILLS, skill, 'SKILL.md')
    assert.deepEqual(
      input.find((i) => i.type === 'skill'),
      { type: 'skill', name: skill, path }
    )
    const texto = input.find((i) => i.type === 'text')?.text ?? ''
    assert.ok(texto.includes(`Usa la skill ${skill} de Hermit, la de ${path}`), texto)
    assert.match(texto, /La boda del mango/)
  })
}
