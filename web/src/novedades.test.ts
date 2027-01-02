import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import test from 'node:test'

/** La guía de lo nuevo (`Novedades.tsx`): la de la versión que se publica existe, en los dos idiomas y con los mismos pasos. */
const RAIZ = join(import.meta.dirname, '..', '..')
const leer = (...ruta: string[]) => readFileSync(join(RAIZ, ...ruta), 'utf8')
const codigo = leer('web', 'src', 'Novedades.tsx')
const VERSION = codigo.match(/^const VERSION = '([^']+)'$/m)?.[1]
const ruta = (archivo: string) => join(RAIZ, 'web', 'public', 'novedades', archivo)
const pasos = (html: string) => [...html.matchAll(/<g class="escena" id="(e\d+)">/g)].map((m) => m[1])

test('la guía es la de la versión de package.json, sin su parte de prueba', () => {
  assert.equal(VERSION, JSON.parse(leer('package.json')).version.replace(/-.*$/, ''))
})

test('la guía de esta versión está en español y en inglés, con los mismos pasos', () => {
  assert.match(codigo, /^const EN_INGLES(: boolean)? = true$/m, 'en inglés saldría la española')
  const paginas = [
    ['es', `${VERSION}.html`],
    ['en', `${VERSION}.en.html`]
  ].map(([idioma, archivo]) => {
    assert.ok(existsSync(ruta(archivo)), `falta web/public/novedades/${archivo}`)
    const html = readFileSync(ruta(archivo), 'utf8')
    assert.match(html, new RegExp(`<html lang="${idioma}">`), archivo)
    assert.ok(html.includes(`<title>Hermit ${VERSION}</title>`), `${archivo}: su título es de otra versión`)
    return pasos(html)
  })
  assert.ok(paginas[0].length > 2, 'no se encontró ningún paso')
  assert.deepEqual(paginas[1], paginas[0])
})

test('cada imagen de la guía está a su lado, y la app que se vende la sirve como imagen', () => {
  const servidor = leer('server', 'estaticos.ts')
  for (const pagina of [`${VERSION}.html`, `${VERSION}.en.html`]) {
    const html = readFileSync(ruta(pagina), 'utf8')
    for (const [, imagen] of html.matchAll(/<image href="([^"]+)"/g)) {
      assert.ok(existsSync(ruta(imagen)), `${pagina}: falta ${imagen}`)
      assert.ok(servidor.includes(`'${extname(imagen)}': 'image/`), `${imagen}: server/estaticos.ts no sabe su tipo`)
    }
  }
})
