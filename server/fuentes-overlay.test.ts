// Las 17 fuentes de subtítulos y textos (`FUENTES_TEXTO`) se dibujan igual en la previa del Editor y en el export de
// Remotion (`skills/video-base/overlays`): las dos hojas declaran cada familia con el MISMO archivo local y el mismo
// peso, y ese archivo es la copia única de `skills/video-base/assets/fonts`, la que también quema el ASS. Así no
// dependen del servicio de fuentes en línea, y la Hermit instalada, que copia las skills lejos de `web/`, las encuentra.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FUENTES } from '../shared/fuentes.ts'
import { FUENTES_TEXTO } from '../shared/recortes.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const VIDEO_BASE = join(REPO, 'skills', 'video-base')
const FUENTES_DIR = join(VIDEO_BASE, 'assets', 'fonts')
const HOJA_WEB = join(REPO, 'web', 'src', 'styles.css')
const HOJA_OVERLAY = join(VIDEO_BASE, 'overlays', 'src', 'estilos.css')

type Cara = { archivo: string; peso: string }

/** Las caras `@font-face` de una hoja: familia → sus caras, con el archivo ya resuelto desde la hoja. */
function caras(hoja: string): Map<string, Cara[]> {
  const css = readFileSync(hoja, 'utf8')
  const out = new Map<string, Cara[]>()
  for (const [, cuerpo] of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const familia = /font-family:\s*'([^']+)'/.exec(cuerpo)?.[1]
    const url = /url\('([^']+)'\)/.exec(cuerpo)?.[1]
    const peso = /font-weight:\s*([^;]+);/.exec(cuerpo)?.[1].trim() ?? '400'
    assert.ok(familia && url, `una @font-face sin familia o sin url en ${hoja}`)
    out.set(familia, [...(out.get(familia) ?? []), { archivo: resolve(dirname(hoja), url), peso }])
  }
  return out
}

/** El nombre CSS de cada id según `FAMILIAS` del overlay. */
function familiasOverlay(): Record<string, string> {
  const src = readFileSync(join(VIDEO_BASE, 'overlays', 'src', 'Video.tsx'), 'utf8')
  const bloque = /const FAMILIAS[^{]*\{([^}]*)\}/.exec(src)?.[1] ?? ''
  return Object.fromEntries([...bloque.matchAll(/'?([\w-]+)'?:\s*'([^']+)'/g)].map((m) => [m[1], m[2]]))
}

/** La letra fina del código (`--mono`): solo la usa la interfaz, y va con ella en `web/src/fuentes`. */
const CODIGO = join(REPO, 'web', 'src', 'fuentes')
const enLaHoja = caras(HOJA_WEB)
const codigo = [...enLaHoja.values()].flat().filter((c) => dirname(c.archivo) === CODIGO)
/** Las de los subtítulos y los textos, sin la del código. */
const web = new Map([...enLaHoja].map(([familia, lista]) => [familia, lista.filter((c) => !codigo.includes(c))]))
const overlay = caras(HOJA_OVERLAY)
const dentro = (archivo: string, carpeta: string) => !relative(carpeta, archivo).startsWith('..')

test('cada fuente de FUENTES_TEXTO tiene su familia en el overlay de Remotion', () => {
  const familias = familiasOverlay()
  for (const f of FUENTES_TEXTO) {
    // Inter es la letra de la página en los dos: no pasa por FAMILIAS.
    if (f.id === 'inter') continue
    assert.equal(familias[f.id], f.familia, `el overlay no sabe dibujar «${f.nombre}» (${f.id}): saldría en Inter`)
  }
})

test('la previa y el overlay cargan cada familia del mismo archivo local, con el mismo peso', () => {
  const familias = [...new Set(['Inter', ...FUENTES_TEXTO.filter((f) => f.id !== 'inter').map((f) => f.familia)])]
  for (const familia of familias) {
    const enWeb = web.get(familia)
    const enOverlay = overlay.get(familia)
    assert.ok(enWeb?.length, `la previa no declara «${familia}» en local (dependería del servicio en línea)`)
    assert.ok(enOverlay?.length, `el overlay no declara «${familia}»`)
    assert.deepEqual(enOverlay, enWeb, `«${familia}» no es la misma cara en la previa y en el overlay`)
    for (const c of enWeb) {
      assert.ok(existsSync(c.archivo), `falta ${c.archivo}`)
      assert.ok(dentro(c.archivo, FUENTES_DIR), `«${familia}» no sale de la copia única (${c.archivo})`)
    }
  }
})

test('la cara de cada fuente es el .ttf que quema el ASS, con su peso real', () => {
  // El peso del archivo (OS/2 usWeightClass): con el declarado igual, Chromium elige y engruesa igual en los dos.
  const pesoDe = (archivo: string) => readFileSync(archivo).readUInt16BE(os2(readFileSync(archivo)) + 4)
  for (const f of FUENTES) {
    if (f.id === 'inter' || !f.familia || !f.ass) continue
    const [cara] = web.get(f.familia) ?? []
    assert.ok(cara, `sin cara local para ${f.familia}`)
    assert.equal(cara.archivo, join(FUENTES_DIR, f.ass), `${f.familia} no usa el .ttf del ASS`)
    assert.equal(cara.peso, String(pesoDe(cara.archivo)), `${f.familia} declara un peso que su archivo no tiene`)
  }
})

test('la Hermit instalada encuentra las fuentes del overlay dentro de la skill', () => {
  // compilar.mjs copia cada skill entera (resources/skills → app/skills, enlazada en ~/.claude/skills) y la interfaz
  // va aparte, ya armada: una url que salga de video-base no existiría allí.
  for (const [familia, lista] of overlay)
    for (const c of lista)
      assert.ok(
        dentro(c.archivo, VIDEO_BASE),
        `«${familia}» sale de la skill: ${relative(REPO, c.archivo).split(sep).join('/')}`
      )
})

test('cada fuente que lleva la skill trae su licencia', () => {
  const licencias = join(VIDEO_BASE, 'assets', 'licenses')
  for (const c of [...web.values()].flat()) {
    if (!dentro(c.archivo, FUENTES_DIR)) continue
    const base = c.archivo.endsWith('.woff2') ? 'Inter' : /^[A-Za-z]+/.exec(c.archivo.split(sep).pop() ?? '')?.[0]
    assert.ok(
      existsSync(join(licencias, `${base}-OFL.txt`)) || existsSync(join(licencias, `${base}-Apache.txt`)),
      `sin licencia para ${base}`
    )
  }
})

test('ninguna otra hoja de la interfaz declara una cara propia: la de styles.css es la única', () => {
  // Una @font-face de la misma familia en otra hoja (p. ej. desde web/public/fonts) taparía la copia única según el
  // orden en que lleguen las hojas.
  const dir = join(REPO, 'web', 'src')
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.css') && n !== 'styles.css'))
    assert.equal(caras(join(dir, f)).size, 0, `${f} declara @font-face: van en styles.css, desde la copia única`)
  assert.ok(!existsSync(join(REPO, 'web', 'public', 'fonts')), 'web/public/fonts es otra copia de las fuentes')
})

test('la letra del código va con la interfaz, con su licencia, y no tapa la negrita de los subtítulos', () => {
  assert.deepEqual(codigo, [{ archivo: join(CODIGO, 'JetBrainsMono-Regular.woff2'), peso: '400' }])
  assert.ok(enLaHoja.get('JetBrains Mono')?.includes(codigo[0]), 'es la familia que pide `--mono`')
  assert.ok(existsSync(codigo[0].archivo), `falta ${codigo[0].archivo}`)
  assert.ok(existsSync(join(CODIGO, 'JetBrainsMono-OFL.txt')), 'sin su licencia')
  // Con el peso de una cara de los subtítulos, la previa dependería de cuál se declaró después.
  assert.ok(!web.get('JetBrains Mono')?.some((c) => c.peso === codigo[0].peso))
})

/** Desplazamiento de la tabla OS/2 en un .ttf. */
function os2(buf: Buffer): number {
  const n = buf.readUInt16BE(4)
  for (let i = 0; i < n; i++) {
    const r = 12 + i * 16
    if (buf.toString('latin1', r, r + 4) === 'OS/2') return buf.readUInt32BE(r + 8)
  }
  throw new Error('sin tabla OS/2')
}
