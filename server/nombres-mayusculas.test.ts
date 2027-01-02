import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { setTimeout as espera } from 'node:timers/promises'
import { pythonDelSistema } from './medios.ts'
import { cerrarMotoresOciosos, motorDe } from './motor.ts'

/*
 * Dos archivos que solo se distinguen en las mayúsculas (issue 784). esbuild busca los nombres sin mirarlas, así que con
 * `Graficas.tsx` y `graficas.ts` juntos «./graficas» era el `.tsx` y la previa del Editor no se armaba; en Windows y en Mac
 * el disco tampoco las mira, y el render tomaba el `.ts` por los dos. Aquí se arma cada plantilla con el motor de la previa
 * (`motor.ts`) y se mira que no haya otra pareja en el repo. No se instala ni se descarga nada.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILLS = join(RAIZ, 'skills')
const casa = mkdtempSync(join(tmpdir(), 'hermit-mayusculas-'))
after(() => {
  // Con seis minutos más, todos los motores llevan rato sin mirarse: se cierran y sueltan sus carpetas.
  const ahora = Date.now()
  Date.now = () => ahora + 6 * 60_000
  cerrarMotoresOciosos([])
  rmSync(casa, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

/** Los pares de rutas de una misma carpeta que solo se distinguen en las mayúsculas; en el código, sin contar la extensión. */
function choques(rutas: string[]): string[] {
  const vistos = new Map<string, string>()
  const fuera = new Set<string>()
  for (const ruta of rutas) {
    const partes = ruta.split('/')
    for (let n = 1; n <= partes.length; n++) {
      const entera = partes.slice(0, n).join('/')
      // El código se importa sin extensión: `Pieza.tsx` y `pieza.ts` son el mismo nombre. Un JSON se importa con la suya.
      const formas = n < partes.length ? [entera] : [entera, entera.replace(/\.[cm]?[jt]sx?$/, '')]
      for (const forma of new Set(formas)) {
        const antes = vistos.get(forma.toLowerCase())
        if (antes !== undefined && antes !== forma) fuera.add(`${antes} y ${forma}`)
        else vistos.set(forma.toLowerCase(), forma)
      }
    }
  }
  return [...fuera]
}

test('la búsqueda halla archivos y carpetas que solo cambian en las mayúsculas', () => {
  assert.deepEqual(choques(['a/Pieza.tsx', 'a/pieza.ts']), ['a/Pieza y a/pieza'])
  assert.deepEqual(choques(['a/Foto.png', 'a/foto.png']), ['a/Foto.png y a/foto.png'])
  assert.deepEqual(choques(['Uno/x.md', 'uno/y.md']), ['Uno y uno'])
  assert.deepEqual(choques(['a/Pieza.tsx', 'a/Pieza.css', 'b/pieza.ts', 'a/Montaje.tsx', 'a/montaje.json']), [])
})

test('ningún archivo del repo se distingue de otro solo en las mayúsculas', () => {
  const rutas = execFileSync('git', ['ls-files', '-z'], { cwd: RAIZ, encoding: 'utf8', maxBuffer: 64 << 20 })
  assert.deepEqual(choques(rutas.split('\0').filter(Boolean)), [])
})

/** Los paquetes que pide el código de un proyecto: el esbuild del repo y, lo demás, vacío. Aquí no se dibuja nada. */
function paquetes(dir: string) {
  const nm = join(dir, 'node_modules')
  const poner = (nombre: string, codigo: string) => {
    mkdirSync(dirname(join(nm, nombre)), { recursive: true })
    writeFileSync(join(nm, nombre), codigo)
  }
  const pedidos = new Set([
    'remotion',
    '@remotion/player',
    'react',
    'react/jsx-runtime',
    'react-dom',
    'react-dom/client'
  ])
  for (const f of readdirSync(join(dir, 'src'), { recursive: true, encoding: 'utf8' }))
    if (/\.tsx?$/.test(f))
      for (const [, de] of readFileSync(join(dir, 'src', f), 'utf8').matchAll(
        /(?:from|import)\s*["']([^."'][^"']*)["']/g
      ))
        pedidos.add(de)
  for (const p of pedidos) poner(p.endsWith('.js') ? p : `${p}/index.js`, 'module.exports = {}')
  const esbuild = createRequire(import.meta.url).resolve('esbuild')
  poner('esbuild/lib/main.js', `module.exports = require(${JSON.stringify(esbuild)})`)
}

/** Arma la previa de un proyecto con el motor del Editor; devuelve su error, si no se pudo. */
async function armar(dir: string) {
  const estado = () => {
    const m = motorDe(dir, () => {})
    assert.ok(m, 'no es un proyecto que la previa sepa abrir')
    return m
  }
  while (estado().armando) await espera(20)
  const { error, v } = estado()
  assert.ok(error || v > 0, 'no salió ninguna versión')
  return error
}

const plantillas = readdirSync(SKILLS)
  .flatMap((s) => [join(s, 'plantilla'), join(s, 'ejemplo')])
  .filter((p) => existsSync(join(SKILLS, p, 'src', 'index.ts')))

test('la previa del Editor arma la plantilla de cada estilo', async (t) => {
  assert.ok(plantillas.length >= 16, `solo ${plantillas.length} plantillas`)
  for (const p of plantillas)
    await t.test(p.replaceAll('\\', '/'), async () => {
      const dir = join(casa, p)
      cpSync(join(SKILLS, p, 'src'), join(dir, 'src'), { recursive: true })
      // Lo común de las capas, como lo pone `comunes()` de `plantilla.py`: solo lo que el estilo no trae.
      cpSync(join(SKILLS, 'video-base', 'capas'), join(dir, 'src'), { recursive: true, force: false })
      // El explicativo recibe de la biblioteca lo común de los modelos y el ícono (`modelos.py usar`, en su `nuevo.py`).
      if (p.startsWith('video-explicativo'))
        for (const de of ['comun.tsx', join('plantilla', 'icono-3d', 'icono-3d.tsx')])
          cpSync(join(SKILLS, 'modelos-3d', de), join(dir, 'src', 'modelos', basename(de)))
      // Y «Por dentro», el mundo en 3D de «Datos animados» (`mundo()` de `plantilla.py`).
      if (p.startsWith('por-dentro'))
        cpSync(join(SKILLS, 'datos-animados', 'plantilla', 'src', 'mundo'), join(dir, 'src', 'mundo'), {
          recursive: true
        })
      paquetes(dir)
      assert.equal(await armar(dir), undefined)
    })
})

/** Los dos estilos que traían la pareja: el archivo de antes, su gemelo, el de ahora y quien lo importa. */
const PAREJAS = [
  { skill: 'datos-animados', antes: 'Graficas', gemelo: 'graficas.ts', ahora: 'Trazos', importa: 'Datos.tsx' },
  { skill: 'video-stickman', antes: 'Animales', gemelo: 'animales.ts', ahora: 'Laminas', importa: 'index.ts' }
]
type Pareja = (typeof PAREJAS)[number]
let hechos = 0
/** Un proyecto hecho antes del cambio de nombre, con algo que su dueño le tocó y los finales de línea de Windows. */
function deAntes({ skill, antes, ahora, importa }: Pareja) {
  const dir = join(casa, `antes-${hechos++}`)
  const src = join(dir, 'src')
  cpSync(join(SKILLS, skill, 'plantilla', 'src'), src, { recursive: true })
  const suyo = `${readFileSync(join(src, `${ahora}.tsx`), 'utf8')}// lo mío\n`.replaceAll('\n', '\r\n')
  rmSync(join(src, `${ahora}.tsx`))
  writeFileSync(join(src, `${antes}.tsx`), suyo)
  const quien = readFileSync(join(src, importa), 'utf8').replace(`"./${ahora}"`, `"./${antes}"`)
  writeFileSync(join(src, importa), quien)
  // Una pieza suya en otra carpeta, que también lo pide.
  mkdirSync(join(src, 'mias'))
  writeFileSync(join(src, 'mias', 'pieza.ts'), `export * from "../${antes}";\n`)
  writeFileSync(join(dir, 'package.json'), '{}')
  paquetes(dir)
  return { dir, src, suyo, quien }
}
function python(dir: string, ...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', ...args], { cwd: dir, encoding: 'utf8' })
  return r.stdout + r.stderr
}
const BASE = join(SKILLS, 'video-base', 'scripts')
const renombrar = (dir: string) =>
  python(
    dir,
    '-c',
    `import sys\nsys.path.insert(0, ${JSON.stringify(BASE)})\nfrom plantilla import renombrar\nrenombrar(".")`
  )

test('un proyecto de antes cambia el nombre que chocaba, sin perder lo que su dueño tocó, y su previa se arma', async () => {
  for (const pareja of PAREJAS) {
    const { antes, gemelo, ahora, importa } = pareja
    const { dir, src, suyo, quien } = deAntes(pareja)
    assert.match((await armar(dir)) ?? '', /No matching export/)
    const habia = Object.fromEntries(
      readdirSync(src, { withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => [f.name, readFileSync(join(src, f.name), 'utf8')])
    )
    assert.match(renombrar(dir), new RegExp(`ahora es src/${ahora}`))
    const hay = readdirSync(src)
    assert.ok(!hay.includes(`${antes}.tsx`) && hay.includes(gemelo))
    assert.ok(!hay.some((f) => f.endsWith('.tmp')))
    assert.equal(readFileSync(join(src, `${ahora}.tsx`), 'utf8'), suyo)
    assert.equal(readFileSync(join(src, importa), 'utf8'), quien.replace(`"./${antes}"`, `"./${ahora}"`))
    assert.equal(readFileSync(join(src, 'mias', 'pieza.ts'), 'utf8'), `export * from "../${ahora}";\n`)
    // Ningún otro archivo cambia, y otra pasada no hace nada.
    for (const [f, codigo] of Object.entries(habia))
      if (f !== `${antes}.tsx` && f !== importa) assert.equal(readFileSync(join(src, f), 'utf8'), codigo, f)
    assert.equal(renombrar(dir), '')
    // Otra carpeta igual, para no esperar a que el vigilante de la primera vea el cambio.
    const otra = join(casa, `despues-${hechos++}`)
    cpSync(dir, otra, { recursive: true })
    assert.equal(await armar(otra), undefined)
  }
})

test('si se cortó a medias, sigue; si ya hay otro archivo con el nombre de ahora, no lo pisa', () => {
  const { dir, src, suyo } = deAntes(PAREJAS[0])
  writeFileSync(join(src, 'Trazos.tsx'), suyo)
  assert.match(renombrar(dir), /ahora es src\/Trazos/)
  assert.ok(!readdirSync(src).includes('Graficas.tsx'))

  const otro = deAntes(PAREJAS[0])
  writeFileSync(join(otro.src, 'Trazos.tsx'), '// de su dueño')
  assert.match(renombrar(otro.dir), /cámbiale el nombre a mano/)
  assert.equal(readFileSync(join(otro.src, 'Trazos.tsx'), 'utf8'), '// de su dueño')
  assert.equal(readFileSync(join(otro.src, 'Graficas.tsx'), 'utf8'), otro.suyo)
})

test('el cambio de nombre va solo: al revisar, al rehacer y al renderizar', () => {
  const [datos, stickman] = PAREJAS
  const hacer = `import sys\nfrom pathlib import Path\nsys.path.insert(0, ${JSON.stringify(join(SKILLS, datos.skill, 'scripts'))})\nimport hacer\nhacer.hacer(Path.cwd(), {}, [], {}, 1080, 1920, "")`
  const caminos: [Pareja, string[]][] = [
    [datos, ['-c', hacer]],
    [datos, [join(SKILLS, datos.skill, 'scripts', 'final.py')]],
    [stickman, [join(SKILLS, stickman.skill, 'scripts', 'plan.py')]],
    [stickman, [join(SKILLS, stickman.skill, 'scripts', 'final.py')]]
  ]
  for (const [pareja, args] of caminos) {
    // Sin voz ni sonido, y con los paquetes vacíos, ninguno llega a dibujar: el nombre se arregla antes.
    const { dir, src } = deAntes(pareja)
    const dice = python(dir, ...args)
    assert.ok(readdirSync(src).includes(`${pareja.ahora}.tsx`), dice)
    assert.ok(!readdirSync(src).includes(`${pareja.antes}.tsx`), dice)
  }
})
