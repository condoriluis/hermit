import { mkdtempSync, rmSync } from 'node:fs'
import { ErrorConClave, mensaje } from '../shared/errores.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { NOMBRE_AGENTE, proveedorDe } from '../shared/providers.ts'
import type { Clave, Datos } from '../shared/textos/diccionarios.ts'
import { llaveGuardada } from './acceso.ts'
import { asegurarAgente, conAgente, programaClaude, rutaAgente } from './agentes.ts'
import { codexModels } from './codex.ts'
import { entornoDeepSeek, modeloDeepSeek } from './deepseek.ts'
import { redactarOpenCode } from './opencode.ts'
import { OTROS } from './proveedores.ts'
import { type Areas, dicho } from './textos/index.ts'
import { redactarCodexYoutube } from './youtube-redactor.ts'

type Textos = Areas['comunidad']['es']

/**
 * Un error de un agente que escribe (`server/textos/comunidad/`), con su clave. No es `falla`: quien llama aquí contesta con
 * el estado que él le da, y un `ErrorHttp` se lo cambiaría.
 */
export function noEscribio<C extends Clave<Textos>>(clave: C, ...datos: Datos<Textos[C]>): ErrorConClave {
  const { texto, ...suyo } = dicho('comunidad', clave, ...datos)
  return new ErrorConClave(texto, suyo)
}

const CLAVES_CODEX = {
  limite: ['youtube.limiteSemanal', 'youtube.limiteUso'],
  conecta: ['youtube.conectaCodex', 'youtube.conectaAgente']
}
/** Por qué no escribió Codex (`redactarCodexYoutube`): por su clave o, si no la trae, por sus palabras. */
export function motivoDeCodex(error: unknown): 'limite' | 'conecta' | undefined {
  const clave = error instanceof ErrorConClave ? error.clave : undefined
  const detalle = clave ? '' : mensaje(error, '')
  if (clave ? CLAVES_CODEX.limite.includes(clave) : /límite/.test(detalle)) return 'limite'
  if (clave ? CLAVES_CODEX.conecta.includes(clave) : /Conecta/.test(detalle)) return 'conecta'
}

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
  if (!model) throw noEscribio('sinAgentes')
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
  if (deepseek && !llaveGuardada('deepseek')) throw noEscribio('sinLlaveDeepSeek')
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
      if (m.subtype !== 'success' || m.is_error) throw noEscribio('noPudo', nombre)
      return m.result
    }
    throw noEscribio('tardo', nombre)
  } finally {
    clearTimeout(plazo)
    q.close()
  }
}

function conOtro(model: string, prompt: string, nombre: string): Promise<string> {
  const p = proveedorDe(model)
  const start = OTROS[p]?.start
  if (!start) return Promise.reject(noEscribio('noPuedeEscribir', nombre))
  const cwd = mkdtempSync(join(tmpdir(), 'hermit-redactar-'))
  return new Promise((ok, mal) => {
    let texto = ''
    let hecho = false
    const acabar = (error?: Error) => {
      if (hecho) return
      hecho = true
      clearTimeout(plazo)
      run.close()
      setTimeout(() => rmSync(cwd, { recursive: true, force: true }), 5000).unref()
      if (error) mal(error)
      else ok(texto)
    }
    const plazo = setTimeout(() => acabar(noEscribio('tardo', nombre)), 180_000)
    const run = conAgente(
      p,
      {
        cwd,
        model,
        onEvent(e) {
          if (e.t === 'text' && !e.parent) texto += e.delta
          if (e.t === 'turn_end')
            acabar(e.ok ? undefined : e.error ? new ErrorConClave(e.error, e) : noEscribio('noPudo', nombre))
        },
        onProviderSession() {},
        onExit: (caida) => caida && acabar(noEscribio('seCerro', nombre))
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
    const motivo = motivoDeCodex(error)
    if (motivo) throw noEscribio(motivo, nombre)
    throw noEscribio('noPudo', nombre)
  }
}
