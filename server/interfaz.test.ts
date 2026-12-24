import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build, type Rolldown } from 'vite'
import { conCsp } from './interfaz.ts'
import { COBRO } from './licencia.ts'

const web = (archivo: string) => readFileSync(new URL(`../web/${archivo}`, import.meta.url), 'utf8')
const origen = (url: string) => new URL(url).origin

/** Una CSP como `directiva → fuentes`. */
function directivas(cabecera: string) {
  return new Map(
    cabecera
      .split(';')
      .map((d) => d.trim().split(/\s+/))
      .filter((d) => d[0])
      .map(([nombre, ...fuentes]) => [nombre, fuentes] as const)
  )
}

/** Pide `rutas` a la interfaz con su CSP, con un `servir` que solo contesta «ok». */
async function cabeceras(...rutas: string[]) {
  const server = createServer(conCsp((_req, res) => res.end('ok')))
  await new Promise<void>((listo) => server.listen(0, '127.0.0.1', listo))
  const { port } = server.address() as AddressInfo
  try {
    const respuestas = await Promise.all(rutas.map((ruta) => fetch(`http://127.0.0.1:${port}${ruta}`)))
    return { port, respuestas: respuestas.map((r) => r.headers) }
  } finally {
    server.close()
  }
}

test('la interfaz manda la CSP de verdad con solo object-src, base-uri y frame-ancestors, y el resto en reporte', async () => {
  const {
    respuestas: [h]
  } = await cabeceras('/')
  assert.equal(h.get('content-security-policy'), "object-src 'none'; base-uri 'self'; frame-ancestors 'self'")
  const reporte = h.get('content-security-policy-report-only')
  assert.ok(reporte, 'falta la CSP en reporte')
  const d = directivas(reporte)
  assert.deepEqual(d.get('default-src'), ["'self'"])
  // Lo que ya se aplica no se repite en el reporte: cada aviso saldría dos veces.
  for (const aplicada of ['object-src', 'base-uri', 'frame-ancestors']) assert.equal(d.has(aplicada), false, aplicada)
})

test('la lista en reporte trae cada fuente que la interfaz de verdad carga, leída del código', async () => {
  const {
    port,
    respuestas: [h]
  } = await cabeceras('/')
  const d = directivas(h.get('content-security-policy-report-only') ?? '')
  const tiene = (directiva: string, fuente: string) =>
    assert.ok(d.get(directiva)?.includes(fuente), `${directiva} no trae ${fuente}: ${d.get(directiva)?.join(' ')}`)

  // Las hojas y las letras van con la app: de fuera, ninguna.
  assert.deepEqual(d.get('style-src'), ["'self'", "'unsafe-inline'"])
  assert.deepEqual(d.get('font-src'), ["'self'"])

  // Las miniaturas de los videos de Ideas (`miniatura` de web/src/IdeasBase.tsx).
  const miniatura = web('src/IdeasBase.tsx').match(/export const miniatura = \(id: string\) => `(https:\/\/[^/]+)/)
  assert.ok(miniatura, 'web/src/IdeasBase.tsx ya no arma `miniatura`: revisa esta prueba')
  tiene('img-src', miniatura[1])

  // Las imágenes y los videos de la comunidad vienen del Worker del cobro (`urlDe` de licencias/src/comunidad.ts).
  tiene('img-src', origen(COBRO))
  tiene('media-src', origen(COBRO))

  // Los marcos en la otra dirección de esta computadora, en el mismo puerto (Monitor, RecortesClip y Visor3D).
  for (const archivo of ['Monitor.tsx', 'Visor3D.tsx'])
    assert.match(
      web(`src/${archivo}`),
      /'127\.0\.0\.1' \? 'localhost' : '127\.0\.0\.1'\}:\$\{location\.port\}/,
      archivo
    )
  tiene('frame-src', `http://127.0.0.1:${port}`)
  tiene('frame-src', `http://localhost:${port}`)
})

test('las respuestas de /api no llevan ninguna de las dos CSP', async () => {
  const { respuestas } = await cabeceras('/api/nada', '/api/sessions/abc/vivo/out/index.html')
  for (const h of respuestas) {
    assert.equal(h.get('content-security-policy'), null)
    assert.equal(h.get('content-security-policy-report-only'), null)
  }
})

// Una hoja o una letra de otro servidor frena el primer dibujo lo que ese servidor tarde, y le avisa de cada arranque.
test('la página armada no pide nada a otro servidor para dibujarse, y trae la letra del código', async () => {
  // Como `scripts/compilar.mjs`, pero sin escribirla en el disco.
  const { output } = (await build({
    root: fileURLToPath(new URL('../web', import.meta.url)),
    configFile: false,
    logLevel: 'silent',
    plugins: [react()],
    define: { __VENTA__: 'true' },
    build: { write: false, minify: false, chunkSizeWarningLimit: 9000 }
  })) as Rolldown.RolldownOutput
  const texto = (fin: string) =>
    output
      .filter((o) => o.fileName.endsWith(fin))
      .map((o) => (o.type === 'asset' ? String(o.source) : o.code))
      .join('\n')

  const html = texto('.html')
  assert.match(html, /<script[^>]+src="\/assets\//, 'la página armada no carga su programa')
  const fuera = /(?:https?:)?\/\//
  for (const [etiqueta, url] of html.matchAll(/<[^>]+\s(?:href|src)="([^"]+)"[^>]*>/g))
    assert.doesNotMatch(url, new RegExp(`^${fuera.source}`), etiqueta)

  const css = texto('.css')
  assert.match(css, /@font-face/, 'la página armada no trae su hoja')
  const pedidas = [...css.matchAll(/(?:url\(|@import\s+)\s*["']?([^"')\s]+)/g)].map((m) => m[1])
  assert.deepEqual(
    pedidas.filter((url) => new RegExp(`^${fuera.source}`).test(url)),
    []
  )

  const letra = css.match(/url\(["']?\/(assets\/JetBrainsMono-Regular-[\w-]+\.woff2)/)?.[1]
  assert.ok(letra, 'la hoja no declara la letra del código')
  assert.ok(
    output.some((o) => o.fileName === letra),
    `${letra} no va con la página`
  )
})
