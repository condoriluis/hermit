import proceso from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs, { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import type { Canal, Investigacion } from '../shared/types.ts'

/**
 * Lo común de los tests de una investigación de Ideas: yt-dlp de mentira, que contesta lo que diga cada test, y sin red
 * ni esperas. Se importa antes que los módulos de `server/ideas/`, que se cargan después con `import()`.
 */

export const casa = mkdtempSync(join(tmpdir(), 'hermit-ideas-'))
process.env.APPDATA = process.env.HOME = casa
process.env.HERMIT_TRABAJO = join(casa, 'trabajo')
process.on('exit', () => rmSync(casa, { recursive: true, force: true }))

/** Lo que contesta yt-dlp a cada pedido: su JSON, o un `Error` con lo que diría en su salida de errores. */
export const ytdlp = {
  pedidos: [] as string[],
  contesta: (_pedido: string, _args: string[]): unknown => ({ entries: [] })
}

/**
 * El navegador de las cuentas de investigación (`navegador-investigacion.ts`), igual en cada equipo tenga lo que tenga
 * instalado: `hay` dice si se encuentra, y nunca se abre.
 */
export const edge = { hay: false, abiertos: 0 }
const esEdge = (ruta: unknown) => /msedge(\.exe)?$/i.test(String(ruta))
const existe = fs.existsSync
fs.existsSync = ((ruta: fs.PathLike) => (esEdge(ruta) ? edge.hay : existe(ruta))) as typeof fs.existsSync

proceso.execFileSync = (() => Buffer.from('')) as unknown as typeof proceso.execFileSync
proceso.spawn = ((programa: string, args: string[]) => {
  if (esEdge(programa)) {
    edge.abiertos++
    const p = Object.assign(new EventEmitter(), { unref: () => {} })
    // texto-fijo: solo lo lee quien corre los tests.
    setImmediate(() => p.emit('error', new Error('spawn EACCES')))
    return p
  }
  // texto-fijo: solo lo lee quien corre los tests.
  if (!args.includes('yt_dlp')) throw new Error(`Un test quiso abrir ${programa} ${args.join(' ')}`)
  const p = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: () => true
  })
  const pedido = args.join(' ')
  ytdlp.pedidos.push(pedido)
  setImmediate(() => {
    const r = ytdlp.contesta(pedido, args)
    if (r instanceof Error) p.stderr.end(`ERROR: ${r.message}\n`)
    else p.stdout.end(JSON.stringify(r))
    setImmediate(() => setImmediate(() => p.emit('close', r instanceof Error ? 1 : 0)))
  })
  return p
}) as unknown as typeof proceso.spawn
syncBuiltinESMExports()

/** Las peticiones de red de los módulos: ninguna sale. Un test pone la suya. */
export const red = { contesta: (_url: string): Response | null => null, pedidas: [] as string[] }
globalThis.fetch = (async (url: string | URL | Request) => {
  red.pedidas.push(String(url))
  const r = red.contesta(String(url))
  // texto-fijo: solo lo lee quien corre los tests.
  if (!r) throw new Error('sin red')
  return r
}) as typeof fetch

// Las pausas entre pedidos, sin esperar.
const reloj = globalThis.setTimeout
globalThis.setTimeout = ((fn: () => void, ms = 0, ...a: []) =>
  reloj(fn, ms < 100_000 ? 0 : ms, ...a)) as typeof setTimeout

export const canalDe = (x: Partial<Canal>): Canal => ({
  id: 'prueba',
  nombre: 'Prueba',
  publico: '',
  meta: '',
  semillas: [],
  vecinos: [],
  referencias: [],
  creado: 0,
  ...x
})

/** Lo que recibe una investigación, y los pasos que fue diciendo. */
export function contexto(llave = '') {
  const carpeta = mkdtempSync(join(casa, 'canal-'))
  mkdirSync(carpeta, { recursive: true })
  const pasos: string[] = []
  const guardadas: Investigacion[] = []
  return {
    pasos,
    guardadas,
    app: casa,
    meta: '',
    llave,
    carpeta,
    signal: new AbortController().signal,
    paso: (tipo: string, texto: string, detalle?: string) => void pasos.push(`${tipo}: ${texto} ${detalle ?? ''}`),
    avance: () => {},
    guardar: (inv: Investigacion) => void guardadas.push(structuredClone(inv))
  }
}
