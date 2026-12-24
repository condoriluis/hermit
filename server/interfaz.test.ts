import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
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

  // Las fuentes en línea de `web/index.html`: la hoja (style-src) y el origen de sus archivos, el preconnect `crossorigin`.
  const index = web('index.html')
  const hojas = [...index.matchAll(/<link href="(https:[^"]+)" rel="stylesheet"/g)].map((m) => origen(m[1]))
  const archivos = [...index.matchAll(/<link rel="preconnect" href="(https:[^"]+)" crossorigin/g)].map((m) =>
    origen(m[1])
  )
  assert.ok(hojas.length && archivos.length, 'web/index.html ya no carga fuentes en línea: revisa esta prueba')
  for (const hoja of hojas) tiene('style-src', hoja)
  for (const archivo of archivos) tiene('font-src', archivo)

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
