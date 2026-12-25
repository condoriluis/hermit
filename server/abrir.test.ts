import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { Card, SessionMeta } from '../shared/types.ts'
import { dentro, raicesAbrir, revelar } from './abrir.ts'

/**
 * Una app de prueba: su carpeta (con `data/` y `skills/`), la de trabajo, la de un hilo viejo (fuera de la de trabajo
 * de hoy), la `videosExtra` de una card y una carpeta fuera de todo. Nada arranca de verdad: el lanzador lo apunta.
 */
function montar(t: { after(fn: () => void): void }) {
  const raiz = realpathSync.native(mkdtempSync(join(tmpdir(), 'hermit-abrir-')))
  const antes = process.env.HERMIT_TRABAJO
  t.after(() => {
    if (antes === undefined) delete process.env.HERMIT_TRABAJO
    else process.env.HERMIT_TRABAJO = antes
    rmSync(raiz, { recursive: true, force: true })
  })
  const poner = (ruta: string) => {
    const p = join(raiz, ruta)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, 'x')
    return p
  }
  const app = join(raiz, 'app')
  const trabajo = join(raiz, 'trabajo')
  process.env.HERMIT_TRABAJO = trabajo
  for (const d of ['app/data/skills-tuyas', 'app/skills/video-base', 'trabajo/estilo', 'viejo/hilo', 'extra', 'fuera'])
    mkdirSync(join(raiz, d), { recursive: true })
  const sessions = { list: () => [{ id: 'h1', cwd: join(raiz, 'viejo') } as SessionMeta] }
  const cards = () => [{ id: 'c1', cwd: join(trabajo, 'estilo'), videosExtra: join(raiz, 'extra') } as Card]
  const lanzados: { programa: string; args: string[]; literal: boolean }[] = []
  const lanzar = (programa: string, args: string[], literal: boolean) => void lanzados.push({ programa, args, literal })
  const pedir = (ruta: unknown, plataforma: NodeJS.Platform = 'linux') =>
    revelar(ruta, raicesAbrir({ APP: app, sessions, cards }), plataforma, lanzar)
  return { raiz, app, trabajo, poner, lanzados, pedir }
}

test('fuera de las carpetas de Hermit: 403 y no se lanza nada', (t) => {
  const { pedir, poner, lanzados } = montar(t)
  const r = pedir(poner('fuera/secreto.txt'))
  assert.equal(r.status, 403)
  assert.equal(typeof (r.body as { error?: unknown }).error, 'string')
  assert.deepEqual(lanzados, [])
})

test('en inglés, dice por qué no lo abre, con la misma clave', (t) => {
  const { pedir, poner, raiz } = montar(t)
  t.after(() => ponerIdioma('es-419'))
  const fuera = poner('fuera/secreto.txt')
  const clave = (r: { body: unknown }) => (r.body as { clave?: string }).clave
  const enEspanol = pedir(fuera)
  ponerIdioma('en')
  const r = pedir(fuera)
  assert.equal((r.body as { error?: string }).error, 'You can only open what’s in Hermit’s folders.')
  assert.equal(clave(r), 'opciones.fueraDeHermit')
  assert.equal(clave(enEspanol), clave(r))
  assert.equal(clave(pedir('')), 'opciones.faltaRuta')
  assert.equal(clave(pedir(join(raiz, 'no-esta'))), 'opciones.noExiste')
})

test('salir con `..` desde la carpeta de trabajo: 403', (t) => {
  const { pedir, poner, trabajo, lanzados } = montar(t)
  poner('fuera/x')
  assert.equal(pedir(`${trabajo}/../fuera/x`).status, 403)
  assert.deepEqual(lanzados, [])
})

test('un enlace dentro que apunta fuera: 403', (t) => {
  const { pedir, poner, trabajo, lanzados } = montar(t)
  const destino = poner('fuera/secreto.txt')
  const enlace = join(trabajo, 'estilo', 'atajo')
  try {
    symlinkSync(dirname(destino), enlace, 'junction')
  } catch {
    t.skip('este sistema no deja crear enlaces')
    return
  }
  assert.equal(pedir(join(enlace, 'secreto.txt')).status, 403)
  assert.equal(pedir(enlace).status, 403)
  assert.deepEqual(lanzados, [])
})

test('`path` que no es texto: 400 y no se lanza nada', (t) => {
  const { pedir, lanzados } = montar(t)
  assert.equal(pedir(1).status, 400)
  assert.equal(pedir(undefined).status, 400)
  assert.equal(pedir('').status, 400)
  assert.deepEqual(lanzados, [])
})

test('dentro de cada raíz: 200, y en Linux abre la carpeta (la del archivo, si es un archivo)', (t) => {
  const { pedir, poner, raiz, trabajo, app, lanzados } = montar(t)
  const casos = [
    [poner('trabajo/estilo/video/final.mp4'), join(trabajo, 'estilo', 'video')],
    [join(raiz, 'viejo', 'hilo'), join(raiz, 'viejo', 'hilo')],
    [join(app, 'data', 'skills-tuyas'), join(app, 'data', 'skills-tuyas')],
    [poner('app/skills/video-base/SKILL.md'), join(app, 'skills', 'video-base')],
    [poner('extra/otro-video.mp4'), join(raiz, 'extra')]
  ]
  for (const [ruta, carpeta] of casos) {
    const r = pedir(ruta)
    assert.equal(r.status, 200, ruta)
    assert.deepEqual(r.body, { ok: true })
    assert.deepEqual(lanzados.pop(), { programa: 'xdg-open', args: [carpeta], literal: false }, ruta)
  }
})

test('en Windows y en Mac lo señala en su carpeta, sin shell y sin abrirlo', (t) => {
  const { pedir, poner, lanzados } = montar(t)
  const video = poner('trabajo/estilo/video/final.mp4')
  assert.equal(pedir(video, 'win32').status, 200)
  assert.deepEqual(lanzados.pop(), { programa: 'explorer.exe', args: [`/select,"${video}"`], literal: true })
  assert.equal(pedir(video, 'darwin').status, 200)
  assert.deepEqual(lanzados.pop(), { programa: 'open', args: ['-R', video], literal: false })
})

test('en Windows y en Mac las mayúsculas no cuentan al comparar con una raíz; en Linux sí', () => {
  assert.equal(dentro('/Users/Ana/Hermit', '/users/ana/hermit/trabajo/x.mp4', 'darwin'), true)
  assert.equal(dentro('/home/ana/hermit', '/home/ana/Hermit/x.mp4', 'linux'), false)
  assert.equal(dentro('/home/ana/hermit', '/home/ana/hermit', 'linux'), true)
  assert.equal(dentro('/home/ana/hermit', '/home/ana/hermit-otra/x', 'linux'), false)
  assert.equal(dentro('/home/ana/hermit', '/home/ana/x', 'linux'), false)
})

test('cada sistema compara con sus propias rutas, corra donde corra', () => {
  assert.equal(dentro('C:\\Users\\Ana\\Hermit', 'c:\\users\\ana\\hermit\\trabajo\\x.mp4', 'win32'), true)
  assert.equal(dentro('C:\\Users\\Ana\\Hermit', 'C:\\Users\\Ana\\Otra\\x.mp4', 'win32'), false)
  assert.equal(dentro('C:\\Users\\Ana\\Hermit', 'D:\\Users\\Ana\\Hermit\\x.mp4', 'win32'), false)
  assert.equal(dentro('/home/ana/hermit', '/home/ana/hermit/a\\b', 'linux'), true)
})
