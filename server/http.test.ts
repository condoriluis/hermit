import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { bytes, cuerpo, ErrorHttp, guardarCuerpo, responderError } from './http.ts'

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
  assert.deepEqual(await cuerpo(peticion([datos.subarray(0, corte), datos.subarray(corte)])), { texto: 'ñ' })
  const esquema = z.object({ texto: z.string() })
  const partida = peticion([datos.subarray(0, corte), datos.subarray(corte)])
  assert.deepEqual(await cuerpo(partida, esquema), { texto: 'ñ' })
})

test('sin cuerpo es un objeto vacío', async () => {
  assert.deepEqual(await cuerpo(peticion([])), {})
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

test('server/index.ts contesta sus errores con responderError', () => {
  const index = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.ts'), 'utf8')
  assert.match(index, /catch \(error\) \{\s*return responderError\(res, error\)/)
})

/**
 * Las lecturas sin esquema (`cuerpo<T>(req)`) se van quitando por fases hasta desaparecer en la 5.7. Este número solo
 * puede bajar: al pasar rutas a `cuerpo(req, esquema)`, bájalo aquí.
 */
const SIN_ESQUEMA = 76

test(`no hay más de ${SIN_ESQUEMA} lecturas de cuerpo sin esquema`, () => {
  const servidor = dirname(fileURLToPath(import.meta.url))
  let llamadas = 0
  for (const archivo of readdirSync(servidor, { recursive: true, encoding: 'utf8' })) {
    if (!archivo.endsWith('.ts') || archivo.endsWith('.test.ts')) continue
    const codigo = readFileSync(join(servidor, archivo), 'utf8')
    const importa = /import\s*\{([^}]*)\}\s*from\s*'(?:\.\.?\/)+http\.ts'/.exec(codigo)
    const nombre = importa && /\bcuerpo(?:\s+as\s+(\w+))?\b/.exec(importa[1])
    if (!nombre) continue
    // `cuerpo(req)` o `cuerpo<T>(req)`: un solo argumento; la lectura con esquema lleva dos.
    const sinEsquema = new RegExp(`\\b${nombre[1] ?? 'cuerpo'}(?:<[^()]*?>)?\\(\\s*\\w+\\s*\\)`, 'g')
    llamadas += codigo.match(sinEsquema)?.length ?? 0
  }
  assert.ok(llamadas <= SIN_ESQUEMA, `${llamadas} lecturas sin esquema: usa cuerpo(req, esquema)`)
})
