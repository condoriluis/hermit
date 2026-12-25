import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { conCapas } from '../skills/publicidad/plantilla/src/edicion.ts'
import { cambiosDe, conMaterial } from '../skills/publicidad/plantilla/src/material.ts'
import { pythonDelSistema } from './medios.ts'

/*
 * Cambiar una foto o un clip del estilo (issue 662), del lado de las skills: los huecos que marca cada director, que sin
 * cambios la edición es la de siempre, y lo que hace la base antes del render (`cambiados.py`, `plantilla.py` y
 * `con_material.cjs`). Nada se renderiza.
 */

const RAIZ = join(import.meta.dirname, '..')
const SKILLS = join(RAIZ, 'skills')
const BASE = join(SKILLS, 'video-base', 'scripts')
const carpetas: string[] = []
after(() => {
  for (const c of carpetas) rmSync(c, { recursive: true, force: true })
})
function proyecto(archivos: Record<string, unknown> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-huecos-'))
  carpetas.push(dir)
  for (const [nombre, v] of Object.entries(archivos)) escribir(dir, nombre, v)
  return dir
}
function escribir(dir: string, nombre: string, v: unknown) {
  mkdirSync(dirname(join(dir, nombre)), { recursive: true })
  writeFileSync(join(dir, nombre), typeof v === 'string' ? v : JSON.stringify(v))
}
function python(codigo: string, ...args: string[]) {
  const r = spawnSync(pythonDelSistema(), ['-B', '-X', 'utf8', '-c', codigo, ...args], { encoding: 'utf8' })
  return { bien: r.status === 0, dicho: `${r.stdout}${r.stderr}`.replaceAll('\r\n', '\n'), salida: r.stdout }
}
const PRE = `import json, sys\nfrom pathlib import Path\nsys.path.insert(0, ${JSON.stringify(BASE)})\n`

// ——— Los huecos

const huecos = (usos: object[]): string[] => {
  const r = python(
    `${PRE}from declaracion import huecos\nprint(json.dumps(huecos(json.loads(sys.argv[1]))[0]))`,
    JSON.stringify(usos)
  )
  assert.ok(r.bien, r.dicho)
  return JSON.parse(r.salida)
}
const uso = (ref: string, lugar: string, tipo = 'foto') => ({ tipo, ref, lugar, fuente: 'e1-1' })

test('huecos: el id dice de qué archivo es y en qué momento va, sin contar las escenas', () => {
  const [a, b] = huecos([uso('commons:A', 'hola'), uso('commons:B', 'luego')])
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{6}$/)
  // Una escena más antes no cambia los demás.
  assert.deepEqual(huecos([uso('commons:C', 'antes'), uso('commons:A', 'hola'), uso('commons:B', 'luego')]).slice(1), [
    a,
    b
  ])
  // Otra foto en el mismo momento es otro archivo; la misma en otro momento, el mismo archivo.
  assert.notEqual(huecos([uso('commons:X', 'hola')])[0].split('-')[0], a.split('-')[0])
  assert.equal(huecos([uso('commons:A', 'otra')])[0].split('-')[0], a.split('-')[0])
  assert.notEqual(huecos([uso('commons:A', 'hola', 'clip')])[0].split('-')[0], a.split('-')[0])
})

test('huecos: la misma foto dos veces: añadir otra antes no lleva el cambio a otra escena', () => {
  const material = (id: string, unico?: boolean) => ({
    material: { [id]: { src: 'tuyo/medio-0123456789abcdef.jpg', tipo: 'foto', ...(unico ? { unico } : {}) } }
  })
  const vale = (ids: string[], ed: object) =>
    Object.keys(cambiosDe(Object.fromEntries(ids.map((i) => [i, { tipo: 'foto' }])), ed))
  // En dos momentos distintos: cada una es la suya.
  const [, segunda] = huecos([uso('commons:A', 'uno'), uso('commons:A', 'dos')])
  const conOtra = huecos([uso('commons:A', 'cero'), uso('commons:A', 'uno'), uso('commons:A', 'dos')])
  assert.deepEqual(vale(conOtra, material(segunda)), [conOtra[2]])
  // Dos en el mismo momento, y luego tres: no se sabe cuál es, así que a ninguna.
  const mismas = huecos([uso('commons:A', 'uno'), uso('commons:A', 'uno')])
  assert.equal(new Set(mismas).size, 2)
  const tres = huecos([uso('commons:A', 'uno'), uso('commons:A', 'uno'), uso('commons:A', 'uno')])
  assert.deepEqual(vale(tres, material(mismas[1])), [])
  // Y de una a dos, tampoco.
  const [sola] = huecos([uso('commons:A', 'uno')])
  assert.deepEqual(vale(mismas, material(sola, true)), [])
})

test('huecos: si el agente guarda otra foto en el mismo archivo, es otra', () => {
  const dir = proyecto({ 'a.jpg': 'una' })
  const suya = () => huecos([{ ...uso('a.jpg', 'uno'), archivo: join(dir, 'a.jpg') }])[0]
  const antes = suya()
  assert.equal(suya(), antes)
  escribir(dir, 'a.jpg', 'otra')
  assert.notEqual(suya(), antes)
})

// ——— Cada director

type Capa = { id: string; pieza: string; html?: string; src?: string; hueco?: string; f0: number; f1: number }
type Edicion = {
  fps: number
  duracion: number
  clips: (Capa & { html: string })[]
  videos: (Capa & { src: string; desde: number })[]
  huecos?: Record<string, { tipo: string }>
}
const ARMAR: Record<string, { archivos: Record<string, string>; codigo: string }> = {
  publicidad: {
    archivos: {
      'material/a.jpg': 'foto a',
      'material/b.mp4': 'clip b',
      'public/assets/pub/tokens.css': '',
      'public/marca/logo.png': 'logo'
    },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/publicidad/components")
import director
p = Path(sys.argv[2])
escenas = [
  {"tipo": "gancho", "palabra": "hola", "titular": "Hola", "material": [{"foto": "material/a.jpg"}, {"clip": "material/b.mp4", "velocidad": 0.6}], "t0": 0.0, "t1": 3.0},
  {"tipo": "solucion", "palabra": "luego", "sub": "Luego", "material": [{"foto": "material/a.jpg"}], "t0": 3.0, "t1": 5.0},
  {"tipo": "oferta", "palabra": "nada", "titular": "Sin foto", "t0": 5.0, "t1": 6.0},
  {"tipo": "cierre", "palabra": "fin", "t0": 6.0, "t1": 8.0}]
archivos = [[p / (i.get("foto") or i["clip"]) for i in e.get("material") or []] for e in escenas]
director.armar(escenas, archivos, p, 1080, 1920, 8.0, marca={"nombre": "Acme", "cta": "Ya", "logo": "public/marca/logo.png"}, audio=None)
`
  },
  'video-reddit': {
    archivos: { 'material/a.jpg': 'foto a', 'material/b.mp4': 'clip b' },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/video-reddit/components")
import escenas as E
p = Path(sys.argv[2])
lista = [
  {"trato": "lugar", "palabra": "hola", "material": [{"clip": "material/b.mp4"}]},
  {"trato": "objeto", "palabra": "luego", "rotulo": "Algo", "material": [{"foto": "material/a.jpg"}]},
  {"trato": "giro", "palabra": "fin", "frase": "No era yo", "material": [{"foto": "material/a.jpg"}]}]
escenas = E.con_tiempos(lista, [{**e, "t0": t, "t1": t + 9} for e, t in zip(E.anclas(lista), (0.0, 9.0, 18.0))], 27.0)
archivos = [[p / (i.get("foto") or i["clip"]) for i in e["material"]] for e in escenas]
E.armar({"tono": sorted(E.VESTIDO)[0], "portada_titulo": "Prueba"}, escenas, archivos, p, 1080, 1920, 27.0, duracion=lambda _: 5.0, audio=None)
`
  }
}
function armar(estilo: string, conRegla: boolean): Edicion {
  const { archivos, codigo } = ARMAR[estilo]
  const dir = proyecto({ ...archivos, 'src/x.txt': '', ...(conRegla ? { 'src/material.ts': '' } : {}) })
  const r = python(PRE + codigo, SKILLS, dir)
  assert.ok(r.bien, r.dicho)
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
}

for (const estilo of Object.keys(ARMAR)) {
  test(`${estilo}: con los huecos marcados y sin ningún cambio, la edición es la de siempre`, () => {
    const con = armar(estilo, true)
    const sin = armar(estilo, false)
    assert.doesNotMatch(JSON.stringify(sin), /hueco/)
    const limpia = JSON.parse(JSON.stringify(con).replace(/ data-hueco=\\"[^"]*\\"/g, ''))
    delete limpia.huecos
    for (const c of [...limpia.clips, ...limpia.videos]) delete c.hueco
    assert.deepEqual(limpia, sin)
    // Y la plantilla dibuja las mismas capas, el mismo objeto.
    const r = conMaterial(con, { capas: {} })
    assert.equal(r.clips, con.clips)
    assert.equal(r.videos, con.videos)
  })

  test(`${estilo}: cada foto y cada clip tiene su hueco, y cambiarlo solo cambia eso`, () => {
    const d = armar(estilo, true)
    const material = [...d.clips, ...d.videos].filter((c) => /material\/e\d/.test(c.html ?? c.src ?? ''))
    assert.ok(material.length >= 3)
    for (const c of material) assert.ok(c.hueco && d.huecos?.[c.hueco], `${c.id} sin hueco`)
    assert.deepEqual([...new Set(material.map((c) => c.hueco))].sort(), Object.keys(d.huecos ?? {}).sort())
    assert.equal(d.clips.filter((c) => c.pieza === 'logo' && c.hueco).length, 0)
    const src = 'tuyo/medio-0123456789abcdef.jpg'
    const ed = { material: Object.fromEntries(Object.keys(d.huecos ?? {}).map((h) => [h, { src, tipo: 'foto' }])) }
    const r = conMaterial(d, ed)
    const dibujado = JSON.stringify([r.clips, r.videos])
    assert.doesNotMatch(dibujado, /material\/e\d/)
    assert.equal(dibujado.split(src).length - 1, material.length)
    // Las palabras y los tramos cambiados siguen aplicándose encima.
    assert.equal(conCapas(r.clips as never, ed as never, d.duracion).clips.length, d.clips.length)
    assert.deepEqual(
      r.videos.map((v) => [v.id, v.f0, v.f1]),
      d.videos.map((v) => [v.id, v.f0, v.f1])
    )
  })
}

// ——— Antes del render

const A = 'aaaaaaaa-111111'
const B = 'bbbbbbbb-222222'
const HUECOS = {
  [A]: { tipo: 'foto', ref: 'commons:A', fuente: 'e1-1' },
  [B]: { tipo: 'clip', ref: 'mixkit:1', fuente: 'e2-1' }
}
const JPG = 'tuyo/medio-0123456789abcdef.jpg'
const MP4 = 'tuyo/medio-fedcba9876543210.mp4'
const foto = (mas = {}) => ({ src: JPG, tipo: 'foto', nombre: 'yo.jpg', ...mas })
const FUENTES =
  '# Fuentes\n\n| Material | Fuente | Licencia | Revisar derechos |\n|---|---|---|---|\n' +
  '| `e1-1` (foto) | https://commons | CC BY | — |\n| `e2-1` (clip) | https://mixkit | Mixkit | — |\n'
const alDia = (dir: string) => python(`${PRE}from cambiados import al_dia\nal_dia(Path(sys.argv[1]))`, dir)

test('antes del render: la regla es la misma que la de la plantilla', () => {
  const casos: [object, object][] = [
    [HUECOS, { [A]: foto(), [B]: { src: MP4, tipo: 'clip' } }],
    [HUECOS, { [A]: { src: MP4, tipo: 'clip' }, [B]: foto() }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' } }, { [A]: foto({ unico: true }) }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' }, 'aaaaaaaa-8': { tipo: 'foto' } }, { [A]: foto({ unico: true }) }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' } }, { [A]: foto() }],
    [{ 'aaaaaaaa-9': { tipo: 'foto' } }, { [A]: foto({ unico: true }), 'aaaaaaaa-3': foto({ unico: true }) }],
    [HUECOS, { [A]: foto({ src: '../a.jpg' }), [B]: 'x' }],
    [HUECOS, { [A]: foto({ src: `${JPG}\n` }) }]
  ]
  const r = python(
    `${PRE}from cambiados import vigentes\nprint(json.dumps([list(vigentes(h, m)) for h, m in json.loads(sys.argv[1])]))`,
    JSON.stringify(casos)
  )
  assert.ok(r.bien, r.dicho)
  assert.deepEqual(
    JSON.parse(r.salida),
    casos.map(([h, material]) => Object.keys(cambiosDe(h, { material })))
  )
})

test('antes del render: un archivo que falta lo para y dice cuál', () => {
  const dir = proyecto({
    'src/edicion.json': { huecos: HUECOS },
    'public/edicion.json': { material: { [A]: foto() } },
    'FUENTES.md': FUENTES
  })
  const r = alDia(dir)
  assert.equal(r.bien, false)
  assert.match(r.dicho, /Falta un archivo .*«yo\.jpg»/)
  assert.doesNotMatch(r.dicho, /Traceback/)
  assert.equal(readFileSync(join(dir, 'FUENTES.md'), 'utf8'), FUENTES)
})

test('FUENTES.md dice lo que sale en pantalla, una vez, y restaurar la deja como estaba', () => {
  const dir = proyecto({
    'src/edicion.json': { huecos: HUECOS },
    'public/edicion.json': {
      material: { [B]: foto({ nombre: 'mi | foto.jpg' }), 'cccccccc-1': foto({ nombre: 'vieja.jpg' }) }
    },
    [`public/${JPG}`]: 'x',
    'FUENTES.md': FUENTES
  })
  const leer = () => readFileSync(join(dir, 'FUENTES.md'), 'utf8').replaceAll('\r\n', '\n')
  const r = alDia(dir)
  assert.ok(r.bien, r.dicho)
  assert.match(r.dicho, /va la foto del usuario «mi foto\.jpg» en lugar de e2-1/)
  assert.match(r.dicho, /«vieja\.jpg».* ya no va en el video/)
  const una = leer()
  assert.match(una, /\| `e2-1` \(clip\) \(ya no sale en el video: el usuario puso otro\) \|/)
  assert.match(una, /\| `e1-1` \(foto\) \| https/)
  assert.match(una, /\| `public\/tuyo\/medio-0123456789abcdef\.jpg` \(foto\): mi foto\.jpg \| `e2-1` \| Del usuario \|/)
  assert.ok(alDia(dir).bien)
  assert.equal(leer(), una)
  escribir(dir, 'public/edicion.json', {})
  assert.ok(alDia(dir).bien)
  assert.equal(leer(), FUENTES)
})

test('un proyecto sin huecos, o sin nada cambiado, no se toca', () => {
  for (const [doc, ed] of [
    [{}, { material: { [A]: foto() } }],
    [{ huecos: HUECOS }, {}]
  ]) {
    const dir = proyecto({ 'src/edicion.json': doc, 'public/edicion.json': ed })
    const r = alDia(dir)
    assert.ok(r.bien, r.dicho)
    assert.equal(r.dicho, '')
    assert.equal(existsSync(join(dir, 'FUENTES.md')), false)
  }
})

test('una plantilla de antes se cambia por la de ahora y la suya se guarda; una al día no se toca', () => {
  const dir = proyecto({ 'src/Publicidad.tsx': 'de antes', 'src/edicion.ts': 'de antes', 'src/edicion.json': '{}' })
  const correr = () =>
    python(
      `${PRE}from plantilla import al_dia\nprint(al_dia(Path(sys.argv[1]), Path(sys.argv[2]), "Publicidad.tsx"))`,
      dir,
      join(SKILLS, 'publicidad')
    )
  const src = join(SKILLS, 'publicidad', 'plantilla', 'src')
  assert.match(correr().dicho, /True/)
  for (const f of ['Publicidad.tsx', 'edicion.ts', 'material.ts', 'Root.tsx'])
    assert.equal(readFileSync(join(dir, 'src', f), 'utf8'), readFileSync(join(src, f), 'utf8'), f)
  assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), '{}')
  assert.equal(readFileSync(join(dir, 'work', 'plantilla-antes', 'Publicidad.tsx'), 'utf8'), 'de antes')
  // Tocada a mano, pero ya lee lo cambiado: se queda.
  escribir(dir, 'src/Publicidad.tsx', `${readFileSync(join(src, 'Publicidad.tsx'), 'utf8')}// mía\n`)
  assert.equal(correr().dicho.trim(), 'False')
})

test('los cuadros de los clips: los de siempre sin tocar, y el del usuario en su hueco', () => {
  const { clipsDe, filtroDe, esAlfa } = createRequire(import.meta.url)(join(BASE, 'con_material.cjs'))
  const videos = [
    { id: 'v1', f0: 0, f1: 30, src: 'material/b.mp4', desde: 9, hueco: B },
    { id: 'v2', f0: 30, f1: 60, src: 'material/c.webm', desde: 0 }
  ]
  const datos = { fps: 30, clips: [], videos, huecos: HUECOS }
  const dir = proyecto({
    'package.json': {},
    'node_modules/@remotion/bundler/package.json': { main: 'i.js' },
    'node_modules/@remotion/bundler/i.js': '',
    'node_modules/esbuild/index.js': `module.exports = require(${JSON.stringify(join(RAIZ, 'node_modules', 'esbuild'))})`
  })
  mkdirSync(join(dir, 'src'))
  cpSync(join(SKILLS, 'publicidad/plantilla/src/material.ts'), join(dir, 'src', 'material.ts'))
  assert.equal(clipsDe(dir, datos), videos)
  assert.deepEqual([filtroDe(videos[0]), esAlfa(videos[0]), esAlfa(videos[1])], ['', false, true])
  escribir(dir, 'public/edicion.json', { material: { [B]: { src: MP4, tipo: 'clip', desde: 1 } } })
  const [suyo, otro] = clipsDe(dir, datos)
  assert.deepEqual([suyo.src, suyo.desde], [MP4, 30])
  assert.match(filtroDe(suyo), /out_color_matrix/)
  assert.equal(otro, videos[1])
  assert.equal(esAlfa({ ...suyo, src: 'tuyo/medio-0123456789abcdef.webm' }), false)
  // Una foto en el hueco de un clip no se saca a cuadros.
  escribir(dir, 'public/edicion.json', { material: { [B]: foto() } })
  assert.deepEqual(clipsDe(dir, datos), [videos[1]])
})
