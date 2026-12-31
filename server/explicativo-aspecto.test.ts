/** Los aspectos del explicativo (issue 721): la guía, Python y la plantilla ofrecen los mismos, y todos se leen. */
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { build } from 'esbuild'
import { type Datos, python, REPO, SKILL } from './pruebas-explicativo/proyecto.ts'

const raiz = mkdtempSync(join(tmpdir(), 'hermit-explicativo-aspecto-'))
after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

type Piel = { fondo: string; texto: string; tenue: string; viva: string }
type Modulo = {
  ASPECTO: { nombre: Record<string, string> } | null
  LETRAS_DE: { titulo: string; marca: string }
  pielDe: (n: string, claro: boolean) => Piel
  contraste: (a: string, b: string) => number
  legible: (c: string, fondo: string, meta: number) => string
}
let hechos = 0
/** `aspecto.ts` de la plantilla con este aspecto y esta luz, sin las fuentes. */
async function modulo(aspecto?: Datos, luz = '#ffb347'): Promise<Modulo> {
  const r = await build({
    entryPoints: [join(SKILL, 'plantilla', 'src', 'aspecto.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
    plugins: [
      {
        name: 'de-mentira',
        setup(b) {
          b.onResolve({ filter: /^(remotion|@remotion\/.*)$/ }, (a) => ({ path: a.path, namespace: 'falso' }))
          b.onResolve({ filter: /momentos\.json$/ }, () => ({ path: 'momentos', namespace: 'falso' }))
          b.onLoad({ filter: /.*/, namespace: 'falso' }, (a) =>
            a.path === 'momentos'
              ? { contents: JSON.stringify({ aspecto, paleta: { luz }, momentos: [] }), loader: 'json' }
              : {
                  contents: `exports.loadFont = () => ({ fontFamily: ${JSON.stringify(a.path)}, waitUntilDone: () => Promise.resolve() }); exports.staticFile = (s) => s; exports.interpolate = () => 0; exports.interpolateColors = () => "#000000"; exports.Easing = { bezier: () => (t) => t }`,
                  loader: 'js'
                }
          )
        }
      }
    ]
  })
  const salida = join(raiz, `aspecto-${hechos++}.cjs`)
  writeFileSync(salida, r.outputFiles[0].contents)
  return createRequire(import.meta.url)(salida)
}

const EJES: Record<string, string[]> = JSON.parse(
  python(
    REPO,
    '-c',
    `import json, sys; sys.path.insert(0, sys.argv[1]); import aspecto; print(json.dumps({k: list(v) for k, v in aspecto.EJES.items()}))`,
    join(SKILL, 'scripts')
  ).dice
)

test('hay cuatro o más de cada cosa, y la guía las dice todas', () => {
  assert.deepEqual(Object.keys(EJES), ['letras', 'tarjetas', 'cierre'])
  const guia = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  for (const [eje, hay] of Object.entries(EJES)) {
    assert.ok(hay.length >= 4, eje)
    const fila = guia.split('\n').find((l) => l.startsWith(`| \`${eje}\``)) ?? ''
    assert.deepEqual(
      [...fila.slice(fila.indexOf('|', 2)).matchAll(/`(\w+)`/g)].map((m) => m[1]),
      hay,
      `la guía y ${eje}`
    )
  }
})

test('cada letra es distinta, y sin aspecto no hay ninguno puesto', async () => {
  assert.equal((await modulo()).ASPECTO, null)
  const titulos = new Set<string>()
  for (const letras of EJES.letras) {
    const m = await modulo({ letras, tarjetas: 'limpia', cierre: 'tarjeta' })
    assert.equal(m.ASPECTO?.nombre.letras, letras)
    titulos.add(m.LETRAS_DE.titulo)
  }
  assert.equal(titulos.size, EJES.letras.length)
})

test('en las cuatro tarjetas el texto se lee, con la luz que sea', async () => {
  for (const luz of ['#ffb347', '#1b2a6b', '#7fd1b9', '#d11f3a', '#ffffff', '#111111']) {
    const m = await modulo({ letras: 'cartel', tarjetas: 'papel', cierre: 'boleto' }, luz)
    const fondos = new Set<string>()
    for (const t of EJES.tarjetas)
      for (const claro of [true, false]) {
        const p = m.pielDe(t, claro)
        fondos.add(p.fondo)
        const sobre = p.fondo.startsWith('#') ? p.fondo : claro ? '#ffffff' : '#1b1d22'
        for (const [que, color] of [
          ['texto', p.texto],
          ['tenue', p.tenue]
        ])
          if (color.startsWith('#'))
            assert.ok(m.contraste(color, sobre) >= 4.5, `${t}, ${claro}, ${que}, ${luz}: ${m.contraste(color, sobre)}`)
      }
    assert.ok(fondos.size >= 4)
    assert.ok(m.contraste(m.legible(luz, '#ffffff', 3), '#ffffff') >= 3)
  }
})

test('los sonidos nuevos son nuestros: los hace sonidos.py, y no hay ninguno que nadie toque', () => {
  const carpeta = join(SKILL, 'plantilla', 'public', 'sfx')
  const fuente = readFileSync(join(SKILL, 'plantilla', 'src', 'director', 'sonidos.ts'), 'utf8')
  const receta = readFileSync(join(SKILL, 'scripts', 'sonidos.py'), 'utf8')
  const deAntes = ['pop', 'clic', 'barrido']
  const nuevos = readdirSync(carpeta)
    .filter((f) => f.endsWith('.wav'))
    .map((f) => f.slice(0, -4))
    .filter((n) => !deAntes.includes(n))
  assert.ok(nuevos.length >= 20)
  for (const n of nuevos) {
    const familia = n.replace(/-\d$/, '')
    assert.match(receta, new RegExp(`\\b${familia}\\b`), `${n}: sonidos.py no lo hace`)
    assert.match(fuente, new RegExp(`\\b${familia}\\b`), `${n}: nadie lo toca`)
  }
})
