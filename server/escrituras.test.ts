/**
 * Todo JSON que escribe el servidor va por `guardar()` (`server/disco.ts`): un corte a la mitad deja el de antes. Aquí se
 * lee el código de `server/` buscando los que no, y se prueba el único que podía dañar datos sin decirlo: el
 * `publicacion.json` de un post de Facebook, al programarlo.
 */
import assert from 'node:assert/strict'
import proceso from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { mock, test, type TestContext } from 'node:test'
import type { Sessions } from './sessions.ts'

/** Corre suelto, sin el resto del servidor (lo lanza el agente), así que no puede importar `disco.ts`. */
const EXCEPCION = 'navegador-mcp.mjs'

/** Lo que hay entre el paréntesis que abre en `desde` y el que lo cierra, sin contar los que van dentro de un texto. */
function argumentos(codigo: string, desde: number): string {
  let hondo = 0
  for (let i = desde; i < codigo.length; i++) {
    const c = codigo[i]
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < codigo.length && codigo[i] !== c; i++) if (codigo[i] === '\\') i++
    } else if (c === '(') hondo++
    else if (c === ')' && --hondo === 0) return codigo.slice(desde + 1, i)
  }
  return codigo.slice(desde + 1)
}

/**
 * Las líneas que escriben sin `guardar()` un JSON (con `JSON.stringify` en la llamada, en una variable del archivo que se
 * le pasa, o a una ruta `.json`), o su propio temporal (`.tmp`), que es una copia a mano de `guardar()`.
 */
function directas(codigo: string): number[] {
  // `writeFile`, `writeFileSync` y los otros nombres con que el archivo los importe.
  const nombres = ['writeFile', 'writeFileSync']
  for (const m of codigo.matchAll(/\bwriteFile(?:Sync)?\s+as\s+([\w$]+)/g)) nombres.push(m[1])
  const lineas: number[] = []
  for (const m of codigo.matchAll(new RegExp(`(?<![\\w$])(?:${nombres.join('|')})\\s*\\(`, 'g'))) {
    const dentro = argumentos(codigo, m.index + m[0].length - 1)
    const antes = codigo.slice(0, m.index)
    // De cada nombre que se le pasa, lo que dice su última declaración antes de la llamada.
    const vale = [...dentro.matchAll(/(?<![\w$.])[A-Za-z_$][\w$]*/g)].map(([nombre]) => {
      const suya = new RegExp(`\\b(?:const|let|var)\\s+${nombre.replaceAll('$', '\\$')}\\b[^=\\n]*=\\s*(.*)`, 'g')
      return [...antes.matchAll(suya)].at(-1)?.[1] ?? ''
    })
    if (
      /JSON\.stringify|\.(?:json|tmp)['"`]/.test(dentro) ||
      vale.some((v) => /^JSON\.stringify|\.json['"`]\)?;?$/.test(v))
    )
      lineas.push(antes.split('\n').length)
  }
  return lineas
}

test('el buscador ve cada forma de escribir un JSON sin guardar(), y deja pasar lo demás', () => {
  const malas = [
    'writeFileSync(archivo, JSON.stringify(datos))',
    "writeFileSync(\n  archivo,\n  filas.map((f) => JSON.stringify(f)).join(')') + '\\n'\n)",
    'await writeFile(archivo, JSON.stringify(datos, null, 2))',
    'fs.promises.writeFile(archivo, JSON.stringify(datos))',
    'const texto = JSON.stringify(datos)\nwriteFileSync(archivo, texto)',
    "const archivo = join(app, 'data', 'redes.json')\nwriteFileSync(archivo, texto)",
    "writeFileSync(join(app, 'redes.json'), texto)",
    "import { writeFileSync as escribir } from 'node:fs'\nescribir(archivo, JSON.stringify(datos))",
    // biome-ignore lint/suspicious/noTemplateCurlyInString: es código de muestra, no una plantilla
    'writeFileSync(`${destino}.tmp`, datos)'
  ]
  for (const codigo of malas) assert.equal(directas(codigo).length, 1, codigo)
  const buenas = [
    'guardar(archivo, JSON.stringify(datos))',
    'writeFileSync(medio, Buffer.from(bytes))\nguardar(archivo, JSON.stringify(datos))',
    "writeFileSync(lista, lineas.join('\\n'))",
    // El mismo nombre en otra función: vale el más cercano.
    "const file = join(dir, 'a.json')\nguardar(file, texto)\nconst file = join(dir, 'a.jpg')\nwriteFileSync(file, bytes)"
  ]
  for (const codigo of buenas) assert.deepEqual(directas(codigo), [], codigo)
})

test('ningún JSON de server/ se escribe sin guardar(), salvo en navegador-mcp.mjs', () => {
  const halladas = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.(?:ts|mjs|js)$/.test(f) && !/\.test\.\w+$/.test(f))
    .sort()
    .flatMap((f) => directas(readFileSync(join(import.meta.dirname, f), 'utf8')).map((n) => `${f}:${n}`))
  assert.deepEqual(
    halladas.filter((h) => !h.startsWith(`${EXCEPCION}:`)),
    [],
    'usa guardar() de server/disco.ts'
  )
  assert.equal(halladas.length, 1, `${EXCEPCION} ya no escribe su JSON a mano: quita la excepción`)
})

/**
 * Las redes con una página de Facebook conectada y una nube que acepta todo, con los datos y las llaves en una carpeta
 * temporal. Devuelve cómo programar el post del hilo `h1` y la carpeta de ese hilo.
 */
async function facebookDePrueba(t: TestContext) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-escrituras-'))
  t.after(() => rmSync(app, { recursive: true, force: true }))
  const hilo = join(app, 'facebook-posts', 'h1')
  mkdirSync(hilo, { recursive: true })
  mkdirSync(join(app, 'data', 'redes'), { recursive: true })
  const pagina = { id: 'p1', nombre: 'Página de prueba' }
  const datos = { cuentas: { facebook: 'Prueba' }, facebook: { paginas: [pagina] }, publicaciones: [] }
  writeFileSync(join(app, 'data', 'redes', 'redes.json'), JSON.stringify(datos))

  t.mock.method(process, 'cwd', () => app)
  // Las vueltas de la cola no corren, y nada llega a internet: la nube es esta.
  t.mock.timers.enable({ apis: ['setInterval'] })
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) =>
    Response.json(init?.method === 'PUT' ? {} : [])
  )
  const { redes } = await import('./redes/index.ts')
  const { api } = redes(
    app,
    { list: () => [] } as unknown as Sessions,
    () => [],
    () => {}
  )
  const programar = async () => {
    const cuerpo = Buffer.from(JSON.stringify({ texto: 'Hola', paginas: ['p1'], hilo: 'h1' }))
    const ruta = '/api/redes/facebook/programar'
    const req = Object.assign(Readable.from([cuerpo]), { method: 'POST', url: ruta, headers: {} })
    const r = { status: 0, texto: '' }
    const res = {
      writeHead: (status: number) => {
        r.status = status
        return res
      },
      end: (texto: string) => {
        r.texto = texto
        return res
      }
    }
    await api(req as unknown as IncomingMessage, res as unknown as ServerResponse, new URL(ruta, 'http://127.0.0.1'))
    return { status: r.status, datos: JSON.parse(r.texto) }
  }
  return { hilo, programar }
}

test('programar un post de Facebook apunta su publicacion.json, y si no puede lo dice sin fallar', async (t) => {
  // La dirección de la nube, sin tocar las llaves de verdad: en Mac y Linux se guardan bajo APPDATA, y en Windows con un
  // PowerShell que aquí no se lanza.
  const llaves = mkdtempSync(join(tmpdir(), 'hermit-escrituras-llaves-'))
  const appdata = process.env.APPDATA
  process.env.APPDATA = llaves
  const lanzar = mock.method(proceso, 'execFileSync', () => '')
  syncBuiltinESMExports()
  t.after(() => {
    lanzar.mock.restore()
    syncBuiltinESMExports()
    if (appdata === undefined) delete process.env.APPDATA
    else process.env.APPDATA = appdata
    delete process.env.HERMIT_NUBE
    rmSync(llaves, { recursive: true, force: true })
  })
  const { escribir } = await import('./opciones.ts')
  escribir('HERMIT_NUBE', 'https://nube.prueba')

  const errores = t.mock.method(console, 'error', () => {})
  const dichos = () =>
    errores.mock.calls.map((c) => c.arguments.join(' ')).filter((e) => e.includes('publicacion.json'))
  const { hilo, programar } = await facebookDePrueba(t)
  const archivo = join(hilo, 'publicacion.json')

  await t.test('lo apunta con el formato de siempre', async () => {
    writeFileSync(archivo, '{"texto":"Hola"}')
    const r = await programar()
    assert.equal(r.status, 200, r.datos.error)
    const { ref, pagina, cuando } = r.datos.posts[0]
    assert.equal(readFileSync(archivo, 'utf8'), JSON.stringify({ texto: 'Hola', ref, pagina, cuando }, null, 2))
    assert.deepEqual(readdirSync(hilo), ['publicacion.json'])
    assert.deepEqual(dichos(), [])
  })

  await t.test('si está dañado, el post queda programado y el error se dice', async () => {
    writeFileSync(archivo, '{"texto":')
    const r = await programar()
    assert.equal(r.status, 200, r.datos.error)
    assert.equal(r.datos.posts.length, 1)
    assert.equal(readFileSync(archivo, 'utf8'), '{"texto":')
    assert.equal(dichos().length, 1)
  })

  await t.test('si no se puede escribir, queda el de antes, el post programado y el error dicho', async () => {
    errores.mock.resetCalls()
    writeFileSync(archivo, '{"texto":"Hola"}')
    // Una carpeta en el sitio del temporal: escribir falla igual en los tres sistemas.
    mkdirSync(join(`${archivo}.tmp`, 'dentro'), { recursive: true })
    const r = await programar()
    assert.equal(r.status, 200, r.datos.error)
    assert.equal(r.datos.posts.length, 1)
    assert.equal(readFileSync(archivo, 'utf8'), '{"texto":"Hola"}')
    assert.equal(dichos().length, 1)
  })
})
