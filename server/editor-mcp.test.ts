import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { hacerProyecto, servirEditor } from '../scripts/editor-de-prueba.ts'

/*
 * El MCP `editor` (`editor/mcp.mjs`) contra la API real del Editor (`server/recortes.ts`, la de `npm run medir-editor`), detrás
 * de un servidor que reparte como `server/index.ts`: lo que empieza por `/api/` va a las rutas y lo demás es la página
 * de la interfaz. Con las rutas de antes (`/timeline`, `/estado`, `/timeline/acciones`) cada herramienta recibía la
 * página y devolvía `{}`. Sin agente y sin FFmpeg se salta.
 */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

test('las herramientas del MCP editor llegan a la API del Editor', { skip: !hayFfmpeg && 'sin FFmpeg' }, async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-mcp-editor-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const proyecto = await hacerProyecto(join(carpeta, 'trabajo'), 2)
  const editor = await servirEditor(join(carpeta, 'trabajo'))
  t.after(() => editor.cerrar())

  const pedidos: string[] = []
  const hermit = createServer(async (req, res) => {
    pedidos.push(`${req.method} ${req.url}`)
    if (!req.url?.startsWith('/api/')) {
      res.setHeader('content-type', 'text/html')
      return res.end('<!doctype html><div id="root"></div>')
    }
    let cuerpo = ''
    for await (const p of req) cuerpo += p
    const r = await fetch(`${editor.base}${req.url}`, {
      method: req.method,
      ...(req.method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: cuerpo } : {})
    })
    res.statusCode = r.status
    res.setHeader('content-type', 'application/json')
    res.end(await r.text())
  })
  await new Promise<void>((r) => hermit.listen(0, '127.0.0.1', r))
  t.after(() => hermit.close())

  const mcp = spawn(process.execPath, [join(import.meta.dirname, 'editor', 'mcp.mjs')], {
    env: { ...process.env, HERMIT_URL: `http://127.0.0.1:${(hermit.address() as AddressInfo).port}` }
  })
  t.after(() => mcp.kill())
  const respuestas = createInterface({ input: mcp.stdout })[Symbol.asyncIterator]()
  let n = 0
  const llamar = async (name: string, args: Record<string, unknown>) => {
    mcp.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { proyecto, ...args } } })}\n`
    )
    const r = JSON.parse(String((await respuestas.next()).value))
    return JSON.parse(r.result.content[0].text)
  }

  const linea = await llamar('timeline_leer', {})
  assert.ok(Array.isArray(linea.clips), `timeline_leer devolvió ${JSON.stringify(linea)}`)
  assert.deepEqual(
    linea.clips.map((c: { nombre: string }) => c.nombre),
    ['esc-01', 'esc-02']
  )
  assert.ok(linea.total > 0)

  const hecho = await llamar('timeline_acciones', { accion: { tipo: 'trim', clipId: 'esc-01', hasta: 3 } })
  assert.equal(hecho.ok, true)
  assert.equal(hecho.resultados[0].cambiado, true)
  assert.equal(JSON.parse(readFileSync(join(proyecto, 'recortes.json'), 'utf8')).clips['esc-01'].hasta, 3)

  assert.ok('estado' in (await llamar('timeline_estado', {})))
  assert.ok(
    pedidos.every((p) => / \/api\/recortes\//.test(p)),
    pedidos.join('\n')
  )
})
