/**
 * El título de la portada de respaldo (`portada_sin_ia.mjs` de video-base, la que comparten los estilos): la tilde de una
 * mayúscula no se mete en el renglón de arriba, sea cual sea la letra del estilo. Se dibuja de verdad y se miden los
 * píxeles; sin Chromium en la computadora, se salta.
 */
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'
import { chromiumDelSistema } from './chromium.ts'

const correr = promisify(execFile)
const BASE = join(import.meta.dirname, '..', 'skills', 'video-base')
const CHROME = [process.env.HERMIT_CHROME, chromium.executablePath(), chromiumDelSistema(true)].find(
  (ruta) => ruta && existsSync(ruta)
)
const skip = !CHROME && 'sin Chromium (HERMIT_CHROME, el de Playwright o el del sistema)'

let casa = ''
const negro = () => join(casa, 'negro.png')
before(async () => {
  casa = mkdtempSync(join(tmpdir(), 'portada-tildes-'))
  await correr('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=540x960', '-frames:v', '1', negro()])
})
after(() => rmSync(casa, { recursive: true, force: true }))

/** Las franjas de filas con letra (blanco sobre negro) de una portada: [desde, hasta) de cada renglón. */
async function franjas(nombre: string, titulo: string, fuente: string, mas: string[] = []) {
  const salida = join(casa, `${nombre}.png`)
  await correr(
    process.execPath,
    [
      join(BASE, 'scripts', 'portada_sin_ia.mjs'),
      negro(),
      salida,
      `--titulo=${titulo}`,
      '--fuente',
      join(BASE, 'assets', 'fonts', fuente),
      ...mas
    ],
    { env: { ...process.env, CHROME } }
  )
  const { stdout, status } = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', salida, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    { maxBuffer: 1 << 24 }
  )
  assert.equal(status, 0)
  const hay = Array.from({ length: 1920 }, (_, y) => stdout.subarray(y * 1080, (y + 1) * 1080).some((v) => v > 128))
  const fuera: [number, number][] = []
  hay.forEach((si, y) => {
    if (!si) return
    const va = fuera.at(-1)
    if (va && va[1] === y) va[1] = y + 1
    else fuera.push([y, y + 1])
  })
  return fuera
}

for (const fuente of ['Anton-Regular.ttf', 'ArchivoBlack-Regular.ttf', 'Inter-Black.ttf', 'BodoniModa-Bold.ttf'])
  test(`la tilde de una mayúscula deja aire bajo el renglón de arriba (${fuente})`, { skip }, async () => {
    // A 150 px, en dos renglones: «ESCENA» arriba y «APAGÓ» debajo. El contorno negro mide 0,09 em (13,5 px).
    const suyas = await franjas(fuente, 'ESCENAS APAGÓ', fuente, ['--tamano=150', '--sombra=0'])
    // Con el renglón de arriba separado, la primera franja acaba donde acaban sus letras y la siguiente es la tilde.
    assert.ok(suyas.length >= 2, `los dos renglones se juntan: ${JSON.stringify(suyas)}`)
    const aire = suyas[1][0] - suyas[0][1]
    assert.ok(aire >= 0.09 * 150, `entre los dos renglones quedan ${aire} px y el contorno mide 13,5`)
  })

test('sin tildes en mayúscula, o en el primer renglón, el título va tan junto como siempre', { skip }, async () => {
  const alto = async (nombre: string, titulo: string) => {
    const f = await franjas(nombre, titulo, 'Anton-Regular.ttf', ['--tamano=150', '--sombra=0'])
    return (f.at(-1) as [number, number])[1]
  }
  // El bloque va centrado: si su último renglón acaba en la misma fila, el interlineado es el mismo.
  assert.equal(await alto('primera', 'ESCÉNAS APAGO'), await alto('llano', 'ESCENAS APAGO'))
})
