import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { afterEach } from 'node:test'
import { transformSync } from 'esbuild'
import { bajarArchivo, ErrorApi, subirArchivo } from './api.ts'

const fetchReal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchReal
})

/** Un servidor de mentira que contesta siempre lo mismo, y lo que se le pidió. */
function simular(respuesta: Response | Error) {
  const llamadas: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init })
    if (respuesta instanceof Error) throw respuesta
    return respuesta
  }) as typeof fetch
  return llamadas
}
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status })
const archivo = new File(['x'], 'foto.png', { type: 'image/png' })

test('subirArchivo manda el archivo de cuerpo, una vez, y devuelve lo que contestó el servidor', async () => {
  const llamadas = simular(json({ llave: 'k', url: '/u' }))
  const r = await subirArchivo<{ llave: string; url: string }>('/api/x?tipo=image%2Fpng', archivo)
  assert.deepEqual(r, { ok: true, status: 200, datos: { llave: 'k', url: '/u' } })
  // Sin `headers`: el tipo lo pone el navegador con el del archivo.
  assert.deepEqual(llamadas, [{ url: '/api/x?tipo=image%2Fpng', init: { method: 'POST', body: archivo } }])
  assert.equal(llamadas[0].init?.body, archivo, 'el mismo archivo, no una copia')
})

test('subirArchivo manda el content-type que se le pide', async () => {
  const llamadas = simular(json({}))
  await subirArchivo('/api/x', archivo, 'audio/wav')
  assert.deepEqual(llamadas[0].init?.headers, { 'content-type': 'audio/wav' })
})

test('subirArchivo no lanza por una respuesta mala: con JSON trae su error y sin JSON, nada', async () => {
  const conJson = simular(json({ error: 'Pasa de 8 MB.' }, 413))
  assert.deepEqual(await subirArchivo('/api/x', archivo), {
    ok: false,
    status: 413,
    datos: { error: 'Pasa de 8 MB.' }
  })
  assert.equal(conJson.length, 1)
  for (const status of [200, 404, 502]) {
    const sinJson = simular(new Response('<html>', { status, headers: { 'content-type': 'text/html' } }))
    assert.deepEqual(await subirArchivo('/api/x', archivo), { ok: status === 200, status, datos: undefined })
    assert.equal(sinJson.length, 1)
  }
})

/** Sin red, se pide una vez y sale el error de `fetch` tal cual. `api()`, al leer, reintentaría cada 1,5 s. */
async function unaVez(pedir: () => Promise<unknown>) {
  const fallo = new TypeError('Failed to fetch')
  const llamadas = simular(fallo)
  const esperas: number[] = []
  const relojReal = globalThis.setTimeout
  // Con el reloj adelantado, los reintentos de 15 s se verían al momento.
  globalThis.setTimeout = ((f: () => void, ms: number) => (esperas.push(ms), relojReal(f, 0))) as typeof setTimeout
  try {
    // El mismo error de siempre, sin cambiarle el texto.
    await assert.rejects(pedir(), (e) => e === fallo)
  } finally {
    globalThis.setTimeout = relojReal
  }
  assert.equal(llamadas.length, 1, 'se pide una sola vez')
  assert.deepEqual(esperas, [], 'no espera para reintentar')
}

test('sin respuesta, una subida va una sola vez y lanza el error de fetch', () =>
  unaVez(() => subirArchivo('/api/x', archivo)))

test('sin respuesta, una bajada va una sola vez y lanza el error de fetch', async () => {
  await unaVez(() => bajarArchivo('/a.mp3', 'blob'))
  await unaVez(() => bajarArchivo('/a.md', 'texto'))
})

test('bajarArchivo da el blob con su tipo, o el texto', async () => {
  const llamadas = simular(new Response('audio', { headers: { 'content-type': 'audio/mpeg' } }))
  const blob = await bajarArchivo('/a.mp3', 'blob')
  assert.equal(blob.type, 'audio/mpeg')
  assert.equal(await blob.text(), 'audio')
  assert.deepEqual(llamadas, [{ url: '/a.mp3', init: undefined }])
  simular(new Response('# Título\n'))
  assert.equal(await bajarArchivo('/a.md', 'texto'), '# Título\n')
})

test('bajarArchivo lanza con el estado si la respuesta es mala, y no da su cuerpo por bueno', async () => {
  for (const como of ['blob', 'texto'] as const) {
    const llamadas = simular(json({ error: 'no está' }, 404))
    await assert.rejects(
      bajarArchivo('/a', como as 'blob'),
      (e) => e instanceof ErrorApi && e.status === 404 && e.message === 'El servidor respondió 404'
    )
    assert.equal(llamadas.length, 1)
  }
})

/**
 * Los que aún llaman a `fetch` por su cuenta: esta lista solo baja. Al pasar uno a `api.ts`, se quita de aquí.
 * `EditorPortada` y `PanelMedios` llegan con la Spec 22.
 */
const PENDIENTES = new Set([
  'ClipsEnVivo.tsx',
  'Etapas.tsx',
  'MisPublicaciones.tsx',
  'archivos.ts',
  'Editor.tsx',
  'EditorPortada.tsx',
  'LineaDeTiempo.tsx',
  'Musica.tsx',
  'PanelMedios.tsx',
  'RecortesClip.tsx'
])

/**
 * ¿Usa el `fetch` del navegador? Lo dice esbuild, que entiende el código: cambia el `fetch` global por una marca, y no
 * toca comentarios, textos, `prefetch(`, `algo.fetch(` ni una variable de aquí que se llame igual.
 */
function usaFetch(codigo: string, loader: 'ts' | 'tsx' = 'tsx'): boolean {
  const marca = '__FETCH_DEL_NAVEGADOR__'
  const define = Object.fromEntries(['fetch', 'window.fetch', 'globalThis.fetch', 'self.fetch'].map((n) => [n, marca]))
  return transformSync(codigo, { loader, jsx: 'preserve', define }).code.includes(marca)
}

test('usaFetch no se confunde con comentarios, textos ni nombres parecidos', () => {
  for (const si of [
    "fetch('/a')",
    "const f = async () => (await fetch('/a')).json()",
    "window.fetch('/a')",
    "globalThis.fetch('/a')",
    'const pedir = fetch',
    "const a = <button onClick={() => void fetch('/a')}>Ir</button>",
    "fetch\n  ('/a')",
    "const u = 'https://a.b'; fetch(u)"
  ])
    assert.equal(usaFetch(si), true, si)
  for (const no of [
    "// fetch('/a')",
    "/* fetch('/a') */ const a = 1",
    "const a = <p>{/* fetch('/a') */} fetch('/a')</p>",
    'const a = "fetch(\'/a\')"',
    'const a = `fetch(${1})`',
    "prefetch('/a')",
    "cola.fetch('/a')",
    'const f = (fetch: () => void) => fetch()',
    'type F = typeof fetch'
  ])
    assert.equal(usaFetch(no), false, no)
})

test('nadie llama a fetch fuera de api.ts', () => {
  const web = import.meta.dirname
  const culpables = readdirSync(web, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'api.ts' && !PENDIENTES.has(f))
    .filter((f) => usaFetch(readFileSync(join(web, f), 'utf8'), f.endsWith('x') ? 'tsx' : 'ts'))
  assert.deepEqual(culpables, [], `usan fetch: ${culpables.join(', ')}. Pásalos a los ayudantes de web/src/api.ts`)
})
