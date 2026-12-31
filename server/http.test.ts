import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, request, type ServerResponse } from 'node:http'
import { type AddressInfo, connect } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, test } from 'node:test'
import { setTimeout as esperar } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { ponerIdioma } from '../shared/idioma.ts'
import { bytes, cuerpo, ErrorHttp, falla as fallaDe, guardarCuerpo, json, responderError } from './http.ts'

afterEach(() => ponerIdioma('es-419'))

/** Una petición de prueba: sus trozos y, si se da, su `content-length`. */
const peticion = (trozos: Buffer[], largo?: number) =>
  Object.assign(Readable.from(trozos), {
    headers: largo === undefined ? {} : { 'content-length': String(largo) }
  }) as unknown as IncomingMessage

const de = (texto: string) => peticion([Buffer.from(texto)])

/** Espera que la promesa falle con un `ErrorHttp` de ese estado y devuelve su texto. */
async function falla(promesa: Promise<unknown>, status: number): Promise<string> {
  const error = await promesa.then(
    () => assert.fail('debía fallar'),
    (e: unknown) => e
  )
  assert.ok(error instanceof ErrorHttp, `se esperaba ErrorHttp y llegó ${error}`)
  assert.equal(error.status, status)
  return error.message
}

const Tarea = z.object({ titulo: z.string(), prioridad: z.number().int().optional() })

test('una letra con acento partida entre dos trozos se lee entera', async () => {
  const datos = Buffer.from('{"texto":"ñ"}')
  const corte = datos.indexOf(0xc3) + 1
  const esquema = z.object({ texto: z.string() })
  const partida = peticion([datos.subarray(0, corte), datos.subarray(corte)])
  assert.deepEqual(await cuerpo(partida, esquema), { texto: 'ñ' })
})

test('sin cuerpo es un objeto vacío', async () => {
  assert.deepEqual(await cuerpo(peticion([]), z.object({ nota: z.string().optional() })), {})
})

test('sin cuerpo también se compara con el esquema', async () => {
  assert.match(await falla(cuerpo(peticion([]), Tarea), 400), /^titulo: /)
})

test('un cuerpo válido sale con la forma del esquema', async () => {
  const tarea = await cuerpo(de('{"titulo":"Grabar","prioridad":2}'), Tarea)
  assert.deepEqual(tarea, { titulo: 'Grabar', prioridad: 2 })
})

test('un JSON mal escrito es 400', async () => {
  assert.equal(await falla(cuerpo(de('{"titulo":'), Tarea), 400), 'JSON inválido')
})

test('una forma equivocada es 400 y nombra el campo', async () => {
  assert.match(await falla(cuerpo(de('{"titulo":"a","prioridad":"alta"}'), Tarea), 400), /^prioridad: \S/)
  const anidado = z.object({ video: z.object({ ancho: z.number() }) })
  assert.match(await falla(cuerpo(de('{"video":{"ancho":"x"}}'), anidado), 400), /^video\.ancho: \S/)
})

test('demasiado grande con content-length es 413 sin leer nada', async () => {
  const req = peticion([Buffer.from('{}')], 2_000_000)
  await falla(cuerpo(req, Tarea), 413)
  await falla(bytes(peticion([Buffer.from('{}')], 11), { max: 10 }), 413)
})

test('demasiado grande sin content-length es 413 al pasar el tope', async () => {
  const trozo = Buffer.alloc(400 * 1024, 0x20)
  await falla(cuerpo(peticion([trozo, trozo, trozo]), Tarea), 413)
  await falla(cuerpo(de(`{"titulo":"${'a'.repeat(20)}"}`), Tarea, { max: 10 }), 413)
  await falla(bytes(peticion([Buffer.alloc(6), Buffer.alloc(6)]), { max: 10 }), 413)
})

test('bytes junta los trozos que caben', async () => {
  const datos = await bytes(peticion([Buffer.from('ho'), Buffer.from('la')]), { max: 4 })
  assert.equal(datos.toString(), 'hola')
})

test('guardarCuerpo escribe en disco lo que cabe', async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-http-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const destino = join(carpeta, 'subida.bin')
  await guardarCuerpo(peticion([Buffer.from('ho'), Buffer.from('la')]), destino, { max: 4 })
  assert.equal(readFileSync(destino, 'utf8'), 'hola')
})

test('guardarCuerpo pasado del tope es 413 y no deja el archivo', async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-http-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const destino = join(carpeta, 'subida.bin')
  await falla(guardarCuerpo(peticion([Buffer.alloc(6), Buffer.alloc(6)]), destino, { max: 10 }), 413)
  assert.equal(existsSync(destino), false)
  await falla(guardarCuerpo(peticion([Buffer.alloc(6)], 11), destino, { max: 10 }), 413)
  assert.equal(existsSync(destino), false)
})

test('guardarCuerpo no deja el archivo aunque falle antes de que se abra', async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-http-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  // El 413 de `content-length` llega antes de que el archivo termine de abrirse: si se borrara sin esperar a que se
  // cierre, aparecería después. Se espera un poco y se mira otra vez, varias veces.
  for (let i = 0; i < 20; i++) {
    const destino = join(carpeta, `subida-${i}.bin`)
    await falla(guardarCuerpo(peticion([Buffer.alloc(6)], 11), destino, { max: 10 }), 413)
    await esperar(20)
    assert.deepEqual(readdirSync(carpeta), [], `quedó ${destino}`)
  }
})

/** Un servidor local de verdad que lee cada POST con `leer` y contesta sus errores como `server/index.ts`. */
async function servidor(
  t: { after: (f: () => Promise<unknown>) => void },
  leer: (req: IncomingMessage) => Promise<unknown>
) {
  const server = createServer(async (req, res) => {
    try {
      json(res, 200, { leido: await leer(req) })
    } catch (error) {
      responderError(res, error)
    }
  })
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  // Las peticiones que el cliente aún no termina de mandar: al cerrar el servidor no puede quedar ninguna.
  const abiertas = new Set<unknown>()
  t.after(async () => {
    const quedan = abiertas.size
    await new Promise((ok) => server.close(ok).closeAllConnections())
    assert.equal(quedan, 0, 'el test acabó con el cliente todavía escribiendo')
  })
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`

  /**
   * Manda los trozos; sin `content-length` van por trozos. Acaba cuando el cliente leyó la respuesta y terminó de mandar;
   * falla si la conexión se corta antes de contestar.
   */
  const subir = (trozos: Buffer[], cabeceras: Record<string, string> = {}) =>
    new Promise<{ status: number; datos: { leido?: unknown; error?: string } }>((ok, mal) => {
      let texto = ''
      let leida: IncomingMessage | undefined
      const pedido = request(url, { method: 'POST', headers: cabeceras }, (res) => {
        res.on('data', (trozo) => (texto += trozo)).on('error', mal)
        res.on('end', () => (leida = res))
      })
      abiertas.add(pedido)
      // Un error tras leer la respuesta (una escritura tardía) ya no cuenta.
      pedido.on('error', (error) => leida || mal(error))
      pedido.on('close', () => {
        abiertas.delete(pedido)
        if (leida) ok({ status: leida.statusCode ?? 0, datos: JSON.parse(texto) })
        else mal(new Error('la conexión se cerró sin contestar'))
      })
      pedido.setTimeout(10_000, () => pedido.destroy(new Error('el servidor no contestó')))
      for (const trozo of trozos) pedido.write(trozo)
      pedido.end()
    })
  return Object.assign(subir, { port })
}

/** Mucho más que el tope, en trozos: el cliente sigue mandando después de que el servidor corta. */
const muchos = (cuantos = 64) => Array.from({ length: cuantos }, () => Buffer.alloc(64 * 1024, 1))

test('por HTTP, lo que pasa del tope se contesta con 413 en vez de cortar la conexión', async (t) => {
  const subir = await servidor(t, async (req) => (await bytes(req, { max: 10 })).length)
  assert.deepEqual(await subir([Buffer.from('hola')]), { status: 200, datos: { leido: 4 } })
  const esperado = { status: 413, datos: { error: 'Es demasiado grande: el límite es de 10 bytes.' } }
  assert.deepEqual(await subir(muchos()), esperado)
  // La misma conexión sigue sirviendo: lo que sobraba se descartó.
  assert.deepEqual(await subir([Buffer.from('hola')]), { status: 200, datos: { leido: 4 } })
  assert.deepEqual(await subir([Buffer.alloc(11)], { 'content-length': '11' }), esperado)
})

test('por HTTP, una subida acaba cuando el cliente termina de mandar, no al leer el 413', async (t) => {
  const subir = await servidor(t, async (req) => (await bytes(req, { max: 10 })).length)
  // Lo último del test: si `subir` volviera al leer la respuesta, el servidor cerraría con el cliente escribiendo.
  assert.equal((await subir(muchos(256))).status, 413)
})

/** Como `urllib` en los scripts de las skills: `Connection: close`, y no mira la respuesta hasta mandar el cuerpo. */
async function mandarTodoYLeer(port: number): Promise<{ status: string; datos: unknown }> {
  const trozos = muchos(256)
  const cliente = connect(port, '127.0.0.1').pause()
  cliente.on('error', () => {}) // Lo cuenta la escritura o la lectura que falla.
  cliente.write(
    `POST / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nContent-Length: ${trozos.length * 64 * 1024}\r\n\r\n`
  )
  for (const trozo of trozos)
    await new Promise<void>((ok, mal) => cliente.write(trozo, (error) => (error ? mal(error) : ok())))
  let texto = ''
  for await (const parte of cliente) texto += parte
  return { status: texto.slice(9, 12), datos: JSON.parse(texto.slice(texto.indexOf('\r\n\r\n'))) }
}

test('por HTTP, el 413 llega también a quien manda todo antes de leer y cierra al acabar', async (t) => {
  const { port } = await servidor(t, async (req) => (await bytes(req, { max: 10 })).length)
  assert.deepEqual(await mandarTodoYLeer(port), {
    status: '413',
    datos: { error: 'Es demasiado grande: el límite es de 10 bytes.' }
  })
})

test('por HTTP, lo que una ruta contesta sin leer el cuerpo le llega también a ese', async (t) => {
  const server = createServer((_req, res) => void json(res, 404, { error: 'Ese hilo no existe.' }))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => new Promise((ok) => server.close(ok).closeAllConnections()))
  const { port } = server.address() as AddressInfo
  assert.deepEqual(await mandarTodoYLeer(port), { status: '404', datos: { error: 'Ese hilo no existe.' } })
})

test('por HTTP, guardarCuerpo pasado del tope es 413 y no deja el archivo', async (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-http-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  const destino = join(carpeta, 'subida.bin')
  const subir = await servidor(t, (req) => guardarCuerpo(req, destino, { max: 10 }).then(() => 'ok'))
  assert.deepEqual(await subir([Buffer.from('ho'), Buffer.from('la')]), { status: 200, datos: { leido: 'ok' } })
  assert.equal(readFileSync(destino, 'utf8'), 'hola')
  for (const [trozos, cabeceras] of [
    [muchos(), {}],
    [[Buffer.alloc(11)], { 'content-length': '11' }]
  ] as const) {
    const r = await subir([...trozos], cabeceras)
    assert.equal(r.status, 413)
    assert.equal(r.datos.error, 'Es demasiado grande: el límite es de 10 bytes.')
    await esperar(20)
    assert.deepEqual(readdirSync(carpeta), [])
  }
})

/** Una respuesta de prueba que guarda el estado y el cuerpo que se le escriben. */
function respuesta() {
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
  return { res: res as unknown as ServerResponse, r }
}

test('responderError contesta ErrorHttp con su estado y lo demás con 500', () => {
  for (const [error, status, texto] of [
    [new ErrorHttp(400, 'JSON inválido'), 400, 'JSON inválido'],
    [new ErrorHttp(413, 'Muy grande'), 413, 'Muy grande'],
    [new Error('se rompió'), 500, 'se rompió'],
    [new SyntaxError('Unexpected end of JSON input'), 500, 'Unexpected end of JSON input']
  ] as const) {
    const { res, r } = respuesta()
    responderError(res, error)
    assert.equal(r.status, status)
    assert.deepEqual(JSON.parse(r.texto), { error: texto })
  }
})

test('un error hecho con `falla` se contesta con su texto primero, y luego su clave y sus datos', () => {
  const contestado = (error: unknown) => {
    const { res, r } = respuesta()
    responderError(res, error)
    return [r.status, r.texto]
  }
  const hecho = () => fallaDe(400, 'espacio', 'noEsCarpeta', '/x')
  assert.deepEqual(contestado(hecho()), [
    400,
    '{"error":"/x no es una carpeta.","clave":"espacio.noEsCarpeta","datos":["/x"]}'
  ])
  ponerIdioma('en')
  assert.deepEqual(contestado(hecho()), [
    400,
    '{"error":"/x isn’t a folder.","clave":"espacio.noEsCarpeta","datos":["/x"]}'
  ])
  assert.deepEqual(contestado(fallaDe(409, 'espacio', 'ocupado')), [
    409,
    '{"error":"Space is already being freed up. Wait for it to finish.","clave":"espacio.ocupado"}'
  ])
})

test('con la app en inglés, un cuerpo mal escrito o demasiado grande lo dice en inglés', async () => {
  ponerIdioma('en')
  assert.equal(await falla(cuerpo(de('{mal'), Tarea), 400), 'Invalid JSON')
  assert.match(await falla(cuerpo(de('{"titulo":3}'), Tarea), 400), /^titulo: Invalid input: expected string/)
  assert.match(await falla(cuerpo(de('[]'), Tarea), 400), /^body: /)
  assert.equal(await falla(cuerpo(de('"12345"'), Tarea, { max: 5 }), 413), 'That’s too large: the limit is 5 bytes.')
})

test('server/index.ts contesta sus errores con responderError', () => {
  const index = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.ts'), 'utf8')
  assert.match(index, /catch \(error\) \{\s*return responderError\(res, error\)/)
})

/** Lo que lee un cuerpo sin esquema o sin tope en el código de un archivo del servidor, tal cual está escrito. */
function lecturasSueltas(codigo: string): string[] {
  const peticiones = new Set(['req', ...[...codigo.matchAll(/(\w+)\??: (?:http\.)?IncomingMessage/g)].map((m) => m[1])])
  const req = `(?:${[...peticiones].join('|')})`
  const importa = /import\s*\{([^}]*)\}\s*from\s*'(?:\.\.?\/)+http\.ts'/.exec(codigo)?.[1] ?? ''
  const alias = (nombre: string) => new RegExp(`\\b${nombre}\\s+as\\s+(\\w+)`).exec(importa)?.[1] ?? nombre
  const lectores = `(?:${alias('cuerpo')}|${alias('bytes')})`
  return [
    // Con un solo argumento, o con un esquema que lo acepta todo.
    `\\b${lectores}(?:<[^()]*?>)?\\(\\s*${req}\\s*,?\\s*\\)`,
    `\\b${lectores}\\(\\s*${req}\\s*,\\s*z\\.(?:any|unknown)\\(`,
    // A mano, sin `server/http.ts`: por trozos, por eventos o con un flujo.
    `\\bof\\s+${req}\\b(?!\\.)`,
    `\\b${req}\\s*\\.(?:on|once|addListener)\\(\\s*['"](?:data|readable)['"]`,
    `\\b${req}\\s*\\.(?:pipe|read|iterator|toArray|reduce|forEach|map)\\(`,
    `\\b(?:pipeline|finished|toWeb|text|json|buffer|arrayBuffer|blob)\\(\\s*${req}\\s*[,)]`
  ].flatMap((patron) => codigo.match(new RegExp(patron, 'g')) ?? [])
}

test('la guarda reconoce cada forma de leer un cuerpo sin esquema o sin tope', () => {
  const importa = "import { bytes as leer, cuerpo, json } from '../http.ts'\n"
  for (const suelta of [
    'await cuerpo(req)',
    'await cuerpo<{ ruta?: string }>(req)',
    'await cuerpo<{\n  ruta?: string\n}>(req)',
    'await cuerpo(req, z.unknown())',
    'await leer(req)',
    'for await (const trozo of req) texto += trozo',
    "req.on('data', (t) => trozos.push(t))",
    'req.pipe(createWriteStream(destino))',
    'await pipeline(req, createWriteStream(destino))',
    'const f = (peticion: IncomingMessage) => peticion.pipe(destino)'
  ])
    assert.equal(lecturasSueltas(importa + suelta).length, 1, suelta)
  for (const buena of [
    'await cuerpo(req, Pedido)',
    'await cuerpo(req, Pedido, { max: 5 })',
    'await cuerpo(req, z.object({ ruta: z.string() }))',
    'await leer(req, { max: 5 })',
    'await guardarCuerpo(req, destino, { max: 5 })',
    'req.resume()',
    'for (const [k, v] of req.headers) {}',
    'json(res, 200, {})'
  ])
    assert.deepEqual(lecturasSueltas(importa + buena), [], buena)
})

test('nadie en server/ lee el cuerpo de una petición sin esquema o sin tope', () => {
  const servidor = dirname(fileURLToPath(import.meta.url))
  const sueltas = readdirSync(servidor, { recursive: true, encoding: 'utf8' })
    .filter((a) => /\.(?:ts|mjs)$/.test(a) && !a.endsWith('.test.ts') && a !== 'http.ts')
    .flatMap((a) => lecturasSueltas(readFileSync(join(servidor, a), 'utf8')).map((l) => `${a}: ${l}`))
  assert.deepEqual(sueltas, [], 'usa cuerpo(req, esquema), bytes(req, { max }) o guardarCuerpo(req, destino, { max })')
})
