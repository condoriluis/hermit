import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

// El script de la skill facebook-posts contra un Hermit falso en local: nunca toca la nube ni una cuenta.
const SCRIPT = fileURLToPath(new URL('../skills/facebook-posts/scripts/programar.mjs', import.meta.url))

type Pedido = { metodo: string; ruta: string; cuerpo: string }

async function conServidor(
  responder: (pedido: Pedido, res: ServerResponse) => void,
  prueba: (url: string, pedidos: Pedido[]) => Promise<void>
) {
  const pedidos: Pedido[] = []
  const servidor = createServer((req: IncomingMessage, res) => {
    let cuerpo = ''
    req.on('data', (trozo) => {
      cuerpo += trozo
    })
    req.on('end', () => {
      const pedido = { metodo: req.method ?? '', ruta: req.url ?? '', cuerpo }
      pedidos.push(pedido)
      responder(pedido, res)
    })
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const { port } = servidor.address() as AddressInfo
  try {
    await prueba(`http://127.0.0.1:${port}`, pedidos)
  } finally {
    servidor.close()
  }
}

function correr(carpeta: string, url: string): Promise<{ codigo: number; salida: Record<string, unknown> }> {
  return new Promise((listo) => {
    execFile(
      process.execPath,
      [SCRIPT, '--en', carpeta],
      { env: { ...process.env, HERMIT_URL: url } },
      (err, stdout) => {
        const codigo = err ? (typeof err.code === 'number' ? err.code : 1) : 0
        listo({ codigo, salida: JSON.parse(stdout) })
      }
    )
  })
}

function carpetaConPublicacion() {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-fb-'))
  writeFileSync(
    join(carpeta, 'publicacion.json'),
    JSON.stringify({ texto: 'Hola', pagina: 'pagina-1', cuando: '2030-01-01T10:00:00.000Z' })
  )
  return carpeta
}

const responderJson = (res: ServerResponse, codigo: number, datos: unknown) => {
  res.writeHead(codigo, { 'content-type': 'application/json' })
  res.end(JSON.stringify(datos))
}

test('programa en la ruta de crear y guarda el ref que da Hermit', async () => {
  const carpeta = carpetaConPublicacion()
  try {
    await conServidor(
      (_pedido, res) => responderJson(res, 200, { ok: true, ref: 'ref-de-la-nube' }),
      async (url, pedidos) => {
        const { codigo, salida } = await correr(carpeta, url)
        assert.equal(codigo, 0, JSON.stringify(salida))
        assert.equal(pedidos.length, 1)
        assert.equal(pedidos[0].metodo, 'POST')
        assert.equal(pedidos[0].ruta, '/api/redes/facebook/posts')
        assert.deepEqual(JSON.parse(pedidos[0].cuerpo), {
          tipo: 'texto',
          texto: 'Hola',
          cuando: '2030-01-01T10:00:00.000Z',
          pagina: 'pagina-1'
        })
        assert.equal(salida.ref, 'ref-de-la-nube')
        const programada = JSON.parse(readFileSync(join(carpeta, 'programada.json'), 'utf8'))
        assert.equal(programada.ref, 'ref-de-la-nube')
        const publicacion = JSON.parse(readFileSync(join(carpeta, 'publicacion.json'), 'utf8'))
        assert.equal(publicacion.ref, 'ref-de-la-nube')
      }
    )
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})

test('sin ref en la respuesta falla con un mensaje claro y no escribe nada', async () => {
  const carpeta = carpetaConPublicacion()
  const antes = readFileSync(join(carpeta, 'publicacion.json'), 'utf8')
  try {
    await conServidor(
      (_pedido, res) => responderJson(res, 200, { ok: true }),
      async (url) => {
        const { codigo, salida } = await correr(carpeta, url)
        assert.equal(codigo, 1)
        assert.match(String(salida.error), /ref/)
        assert.throws(() => readFileSync(join(carpeta, 'programada.json')))
        assert.equal(readFileSync(join(carpeta, 'publicacion.json'), 'utf8'), antes)
      }
    )
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
