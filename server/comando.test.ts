import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { correr } from './comando.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-comando-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }))

/** El comando de un programa que deja a otro, con `codigo`, escribiendo en su misma salida, y sale enseguida con `sale`. */
function dejaOtro(nombre: string, codigo: string, sale = 0) {
  const otro = join(raiz, `${nombre}-otro.mjs`)
  const listo = join(raiz, `${nombre}.pid`)
  writeFileSync(
    otro,
    `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(listo)}, String(process.pid))\n${codigo}`
  )
  const programa = join(raiz, `${nombre}.mjs`)
  writeFileSync(
    programa,
    `import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
console.log('antes')
spawn(process.execPath, [${JSON.stringify(otro)}], { stdio: ['ignore', 'inherit', 'inherit'], detached: true, windowsHide: true }).unref()
// Sale con el otro ya en marcha: lo que tarde Node en arrancar no cuenta.
const espera = setInterval(() => existsSync(${JSON.stringify(listo)}) && (clearInterval(espera), (process.exitCode = ${sale})), 20)`
  )
  return `"${process.execPath}" "${programa}"`
}

test('lo que se escribe después de salir el programa también cuenta', async () => {
  const comando = dejaOtro('tarde', `setTimeout(() => console.log('después'), 300)`)
  assert.equal((await correr(comando, raiz)).replace(/\r/g, ''), 'antes\ndespués')
})

test('si falla, el error también lleva lo que se escribió después', async () => {
  const comando = dejaOtro('falla', `setTimeout(() => console.error('el motivo'), 300)`, 3)
  await assert.rejects(correr(comando, raiz), /antes\s+el motivo/)
})

test('un programa que deja a otro con la salida abierta no se queda esperando', async (t) => {
  const comando = dejaOtro('abierta', `console.log('listo')\nsetTimeout(() => {}, 60_000)`)
  t.after(() => process.kill(Number(readFileSync(join(raiz, 'abierta.pid'), 'utf8'))))
  const desde = Date.now()
  assert.equal((await correr(comando, raiz)).replace(/\r/g, ''), 'antes\nlisto')
  assert.ok(Date.now() - desde < 30_000, 'contesta sin esperar a que cierre el otro')
})
