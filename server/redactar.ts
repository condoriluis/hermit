import { mkdtempSync, rmSync } from 'node:fs'
import { mensaje } from '../shared/errores.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { NOMBRE_AGENTE, proveedorDe } from '../shared/providers.ts'
import { llaveGuardada } from './acceso.ts'
import { asegurarAgente, conAgente, programaClaude, rutaAgente } from './agentes.ts'
import { codexModels } from './codex.ts'
import { entornoDeepSeek, modeloDeepSeek, SIN_LLAVE } from './deepseek.ts'
import { redactarOpenCode } from './opencode.ts'
import { OTROS } from './proveedores.ts'
import { redactarCodexYoutube } from './youtube-redactor.ts'

/**
 * Una respuesta suelta de un agente, sin herramientas ni sesión que se guarde: el pedido de una imagen del estudio
 * (`server/flow/` con `preparar`) u otra ayuda puntual. Va con el agente de `model`, el de un hilo o el que elijas:
 * con Claude, Sonnet; con DeepSeek, Flash; con OpenCode, el suyo; con Codex, ese modelo con poco esfuerzo y la forma de
 * `esquema`; con Grok, Antigravity, Gemini, Cursor, Muse, Pi y Devin, uno de un momento, en una carpeta vacía, y se toma
 * lo que escribe en su turno. Sin `model`, el primero que esté bajado: Claude, OpenCode o Codex. Devuelve lo que
 * contestó; el JSON se lee de ahí.
 */
export async function redactar(
  model: string | undefined,
  cwd: string,
  prompt: string,
  instruccion: string,
  esquema: Record<string, unknown>
): Promise<string> {
  const p = model ? proveedorDe(model) : rutaAgente('claude') ? 'claude' : rutaAgente('opencode') ? 'opencode' : 'codex'
  const nombre = NOMBRE_AGENTE[p]
  const conEsquema = `${prompt}\n\nResponde solo con un JSON que cumpla este esquema:\n${JSON.stringify(esquema)}`
  if (p === 'claude' || p === 'deepseek') return conClaude(prompt, instruccion, p === 'claude' ? undefined : model)
  if (p === 'opencode') return redactarOpenCode(model, cwd, conEsquema, [], instruccion)
  if (p === 'codex') model ??= (await codexModels())[0]?.id
  if (!model) throw new Error('No tienes ningún agente bajado: elige uno en Opciones → Agentes.')
  if (p === 'codex') return conCodex(model, cwd, prompt, instruccion, esquema, nombre)
  return conOtro(
    model,
    `<instrucciones>\n${instruccion}\n</instrucciones>\n\n${conEsquema}\n\nNo uses herramientas ni abras archivos: contesta con lo que ya tienes aquí.`,
    nombre
  )
}

/**
 * Claude Code sin herramientas; con el `model` de DeepSeek, contra su API y su modelo rápido (`server/deepseek.ts`).
 */
async function conClaude(prompt: string, instruccion: string, model?: string): Promise<string> {
  const deepseek = !!model && proveedorDe(model) === 'deepseek'
  const suyo = deepseek ? 'deepseek:deepseek-flash' : undefined
  const nombre = deepseek ? 'DeepSeek' : 'Claude'
  if (deepseek && !llaveGuardada('deepseek')) throw new Error(SIN_LLAVE)
  await asegurarAgente('claude')
  const q = query({
    prompt,
    options: {
      ...programaClaude(),
      ...(deepseek ? { model: `${modeloDeepSeek(suyo!)}[1m]`, env: entornoDeepSeek(suyo!) } : { model: 'sonnet' }),
      systemPrompt: instruccion,
      tools: [],
      maxTurns: 1,
      settingSources: [],
      persistSession: false,
      thinking: { type: 'disabled' }
    }
  })
  const plazo = setTimeout(() => q.close(), 90_000)
  try {
    for await (const m of q) {
      if (m.type !== 'result') continue
      if (m.subtype !== 'success' || m.is_error) throw new Error(`${nombre} no pudo responder. Intenta otra vez.`)
      return m.result
    }
    throw new Error(`${nombre} no respondió a tiempo. Intenta otra vez.`)
  } finally {
    clearTimeout(plazo)
    q.close()
  }
}

function conOtro(model: string, prompt: string, nombre: string): Promise<string> {
  const p = proveedorDe(model)
  const start = OTROS[p]?.start
  if (!start) return Promise.reject(new Error(`${nombre} no puede escribir esto.`))
  const cwd = mkdtempSync(join(tmpdir(), 'hermit-redactar-'))
  return new Promise((ok, mal) => {
    let texto = ''
    let hecho = false
    const acabar = (error?: string) => {
      if (hecho) return
      hecho = true
      clearTimeout(plazo)
      run.close()
      setTimeout(() => rmSync(cwd, { recursive: true, force: true }), 5000).unref()
      if (error) mal(new Error(error))
      else ok(texto)
    }
    const plazo = setTimeout(() => acabar(`${nombre} no respondió a tiempo. Intenta otra vez.`), 180_000)
    const run = conAgente(
      p,
      {
        cwd,
        model,
        onEvent(e) {
          if (e.t === 'text' && !e.parent) texto += e.delta
          if (e.t === 'turn_end')
            acabar(e.ok ? undefined : (e.error ?? `${nombre} no pudo responder. Intenta otra vez.`))
        },
        onProviderSession() {},
        onExit: (caida) => caida && acabar(`${nombre} se cerró antes de responder. Intenta otra vez.`)
      },
      start
    )
    run.send(prompt)
  })
}

async function conCodex(
  model: string,
  cwd: string,
  prompt: string,
  instruccion: string,
  esquema: Record<string, unknown>,
  nombre: string
): Promise<string> {
  try {
    return await redactarCodexYoutube(model, cwd, prompt, [], esquema, undefined, 'low', instruccion)
  } catch (error) {
    const detalle = mensaje(error, '')
    if (/límite/.test(detalle))
      throw new Error(
        `Llegaste al límite de tu plan de ${nombre}. Escríbelo tú, o vuelve a intentarlo cuando se reinicie.`
      )
    if (/Conecta/.test(detalle)) throw new Error(`Conecta tu cuenta de ${nombre} en Opciones → Agentes → Codex.`)
    throw new Error(`${nombre} no pudo responder. Intenta otra vez.`)
  }
}
