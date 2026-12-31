/**
 * `guardar()` (`server/disco.ts`): el archivo queda entero, el de antes o el nuevo, y nunca deja su `.tmp`. Los fallos
 * del disco se provocan en `node:fs` (`syncBuiltinESMExports` los pasa a lo que ya lo importó) o con una carpeta en el
 * sitio del archivo, que falla igual en los tres sistemas.
 */
import assert from 'node:assert/strict'
import fs, { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { guardar } from './disco.ts'

function carpeta(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-disco-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const fallo = (code: string) => Object.assign(new Error(code), { code })

/** Corre `hacer` con una función de `node:fs` cambiada, y la devuelve a su sitio aunque falle. */
function conFs(t: TestContext, nombre: 'writeFileSync' | 'renameSync', falsa: () => void, hacer: () => void) {
  const m = t.mock.method(fs, nombre, falsa)
  syncBuiltinESMExports()
  try {
    hacer()
  } finally {
    m.mock.restore()
    syncBuiltinESMExports()
  }
  return m.mock.callCount()
}

test('guardar crea el archivo, lo reemplaza y no deja su temporal, con texto o con bytes', (t) => {
  const dir = carpeta(t)
  const archivo = join(dir, 'datos.json')
  guardar(archivo, '{"a":1}')
  guardar(archivo, '{"a":"ñ"}')
  assert.equal(readFileSync(archivo, 'utf8'), '{"a":"ñ"}')
  // Un trozo de un búfer más grande: solo se escribe el trozo.
  const bytes = new Uint8Array([9, 0, 255, 128, 9]).subarray(1, 4)
  guardar(join(dir, 'vectores.bin'), bytes)
  assert.deepEqual([...readFileSync(join(dir, 'vectores.bin'))], [0, 255, 128])
  assert.deepEqual(readdirSync(dir).sort(), ['datos.json', 'vectores.bin'])
})

test('si la escritura se corta a la mitad, queda lo de antes, el fallo se dice y no queda el temporal', (t) => {
  const dir = carpeta(t)
  const archivo = join(dir, 'datos.json')
  guardar(archivo, '{"a":1}')
  const abrir = fs.openSync
  const llamadas = conFs(
    t,
    'writeFileSync',
    // El disco se llena: deja escrito un trozo y lanza.
    () => {
      const fd = abrir(`${archivo}.tmp`, 'w')
      fs.writeSync(fd, '{"a"')
      fs.closeSync(fd)
      throw fallo('ENOSPC')
    },
    () => assert.throws(() => guardar(archivo, '{"a":2}'), { code: 'ENOSPC' })
  )
  assert.equal(llamadas, 1, 'no intenta escribir encima del bueno')
  assert.equal(readFileSync(archivo, 'utf8'), '{"a":1}')
  assert.deepEqual(readdirSync(dir), ['datos.json'])
})

test('si no se puede reemplazar (Windows, con el archivo abierto), escribe directo y no deja el temporal', (t) => {
  const dir = carpeta(t)
  const archivo = join(dir, 'datos.json')
  guardar(archivo, '{"a":1}')
  const llamadas = conFs(
    t,
    'renameSync',
    () => {
      throw fallo('EPERM')
    },
    () => guardar(archivo, '{"a":2}')
  )
  assert.equal(llamadas, 1)
  assert.equal(readFileSync(archivo, 'utf8'), '{"a":2}')
  assert.deepEqual(readdirSync(dir), ['datos.json'])
})

test('si tampoco se puede escribir directo, el fallo se dice y no queda el temporal', (t) => {
  const dir = carpeta(t)
  // Una carpeta con algo dentro en el sitio del archivo: ni se reemplaza ni se escribe.
  const archivo = join(dir, 'datos.json')
  mkdirSync(join(archivo, 'dentro'), { recursive: true })
  assert.throws(() => guardar(archivo, '{}'))
  assert.deepEqual(readdirSync(dir), ['datos.json'])
  assert.deepEqual(readdirSync(archivo), ['dentro'])
})

test('si el temporal no se puede ni quitar, el fallo que se dice es el de escribir', (t) => {
  const dir = carpeta(t)
  const archivo = join(dir, 'datos.json')
  guardar(archivo, '{"a":1}')
  mkdirSync(join(`${archivo}.tmp`, 'dentro'), { recursive: true })
  assert.throws(() => guardar(archivo, '{"a":2}'), { syscall: 'open' })
  assert.equal(readFileSync(archivo, 'utf8'), '{"a":1}')
  assert.ok(existsSync(join(`${archivo}.tmp`, 'dentro')), 'no borra una carpeta ajena')
})

test('si la carpeta ya no existe, falla y no la revive', (t) => {
  const dir = join(carpeta(t), 'borrada')
  assert.throws(() => guardar(join(dir, 'datos.json'), '{}'), { code: 'ENOENT' })
  assert.equal(existsSync(dir), false)
})
