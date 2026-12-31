import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { correr } from './comando.ts'
import { ejecutar } from './requisitos.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-comando-'))
after(async () => {
  // Los que se dejaron abiertos acaban solos al faltarles su archivo. Nunca por su pid: los que ya acabaron no lo tienen,
  // y Windows pudo dárselo a otro programa (cerraba un FFmpeg de otra prueba, #736).
  for (const f of readdirSync(raiz).filter((f) => f.endsWith('.listo'))) rmSync(join(raiz, f))
  // Windows no borra una carpeta con un programa dentro: se reintenta hasta que salgan.
  await rm(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

/** Un programa que deja a otro, con `codigo`, escribiendo en su misma salida, y sale enseguida con `sale`. */
function dejaOtro(nombre: string, codigo: string, sale = 0) {
  const otro = join(raiz, `${nombre}-otro.mjs`)
  const listo = join(raiz, `${nombre}.listo`)
  writeFileSync(
    otro,
    `import { existsSync, writeFileSync } from 'node:fs'\nconst listo = ${JSON.stringify(listo)}\nwriteFileSync(listo, '')\n${codigo}`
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
  return programa
}

const corredores = [
  ['correr', (programa: string) => correr(`"${process.execPath}" "${programa}"`, raiz)],
  ['ejecutar', (programa: string) => ejecutar(process.execPath, [programa], raiz)]
] as const

for (const [nombre, lanzar] of corredores) {
  test(`${nombre}: lo que se escribe después de salir el programa también cuenta`, async () => {
    const programa = dejaOtro(`${nombre}-tarde`, `setTimeout(() => console.log('después'), 300)`)
    assert.equal((await lanzar(programa)).replace(/\r/g, ''), 'antes\ndespués')
  })

  test(`${nombre}: si falla, el error también lleva lo que se escribió después`, async () => {
    const programa = dejaOtro(`${nombre}-falla`, `setTimeout(() => console.error('el motivo'), 300)`, 3)
    await assert.rejects(lanzar(programa), /antes\s+el motivo/)
  })

  test(`${nombre}: un programa que deja a otro con la salida abierta no se queda esperando`, async () => {
    // Sigue abierto hasta que el `after` borra su archivo; si nadie lo borra, un minuto.
    const programa = dejaOtro(
      `${nombre}-abierta`,
      `console.log('listo')\nsetTimeout(() => process.exit(), 60_000)\nsetInterval(() => existsSync(listo) || process.exit(), 50)`
    )
    const desde = Date.now()
    assert.equal((await lanzar(programa)).replace(/\r/g, ''), 'antes\nlisto')
    assert.ok(Date.now() - desde < 30_000, 'contesta sin esperar a que cierre el otro')
  })
}

test('ejecutar: da cada línea entera, también las de después de salir; la última sin salto, solo en la salida', async () => {
  const programa = dejaOtro(
    'lineas',
    `process.stdout.write('una\\nd')\nsetTimeout(() => process.stdout.write('os\\nsin salto'), 300)`
  )
  const lineas: string[] = []
  const salida = await ejecutar(process.execPath, [programa], raiz, (l) => lineas.push(l))
  assert.deepEqual(lineas, ['antes', 'una', 'dos'])
  assert.match(salida, /sin salto$/)
})
