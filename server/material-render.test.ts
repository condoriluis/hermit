import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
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
const sinFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'sin FFmpeg'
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
  },
  'historia-real': {
    archivos: {
      'material/a.jpg': 'foto a',
      'material/b.mp4': 'clip b',
      'material/c.jpg': 'foto c',
      'public/assets/historia/tokens.css': ''
    },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/historia-real/components")
import director as D
D.borrosa = lambda *_: "material/fondo.jpg"
p = Path(sys.argv[2])
momentos = [
  {"palabra": "hola", "foto": "material/a.jpg", "fecha": "1950", "lugar": "Aquí", "forma": "copia"},
  {"palabra": "luego", "clip": "material/b.mp4", "fecha": "1951", "lugar": "Allá"},
  {"palabra": "fue", "ano": 1960, "que": "Algo pasa"},
  {"palabra": "antes", "comparacion": {"antes": {"foto": "material/a.jpg", "rotulo": "1950"}, "ahora": {"foto": "material/c.jpg", "rotulo": "2000"}}},
  {"palabra": "dice", "documento": {"foto": "material/c.jpg", "zona": [0.1, 0.1, 0.5, 0.1], "medio": "El Diario", "fecha": "1970", "marca": "Cerró"}}]
momentos = [{**m, "t0": k * 4.0, "t1": k * 4.0 + 4} for k, m in enumerate(momentos)]
archivos = [[p / (i.get("foto") or i["clip"]) for i in D.archivos_de(m)] for m in momentos]
D.armar(momentos, archivos, p, "vertical", {"letra": "cartel", "color": "oxido", "trama": "papel"}, {}, 20.0)
`
  },
  'video-top': {
    archivos: {
      'material/a.jpg': 'foto a',
      'material/b.mp4': 'clip b',
      'material/c.jpg': 'foto c',
      'public/assets/top/tokens.css': ''
    },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/video-top/components")
import director
p = Path(sys.argv[2])
escenas = [
  {"palabra": "hola", "material": [{"foto": "material/a.jpg"}, {"clip": "material/b.mp4", "velocidad": 0.6}], "t0": 0.0, "t1": 3.0},
  {"palabra": "luego", "titular": "Luego", "material": [{"foto": "material/c.jpg"}], "t0": 3.0, "t1": 5.0},
  {"palabra": "nada", "titular": "Sin foto", "t0": 5.0, "t1": 6.0},
  {"palabra": "fin", "material": [{"foto": "material/a.jpg"}], "t0": 6.0, "t1": 8.0}]
archivos = [[p / (i.get("foto") or i["clip"]) for i in e.get("material") or []] for e in escenas]
director.armar(escenas, archivos, p, 1080, 1920, 8.0, audio=None)
`
  },
  'video-crimen': {
    archivos: {
      'material/a.jpg': 'foto a',
      'material/b.mp4': 'clip b',
      'material/c.jpg': 'foto c',
      'public/assets/crimen/tokens.css': ''
    },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/video-crimen/components")
import director
p = Path(sys.argv[2])
escenas = [
  {"palabra": "hola", "material": [{"foto": "material/a.jpg", "pie": "Lo de antes"}, {"clip": "material/b.mp4", "velocidad": 0.6}], "t0": 0.0, "t1": 3.0},
  {"palabra": "luego", "titular": "Luego", "material": [{"foto": "material/c.jpg"}], "t0": 3.0, "t1": 5.0},
  {"palabra": "nada", "titular": "Sin foto", "t0": 5.0, "t1": 6.0},
  {"palabra": "fin", "material": [{"foto": "material/a.jpg"}], "t0": 6.0, "t1": 8.0}]
archivos = [[p / (i.get("foto") or i["clip"]) for i in e.get("material") or []] for e in escenas]
director.armar(escenas, archivos, p, 1080, 1920, 8.0, audio=None)
`
  },
  'video-politica': {
    archivos: {
      'material/a.jpg': 'foto a',
      'material/b.mp4': 'clip b',
      'material/c.jpg': 'foto c',
      'public/assets/politica/tokens.css': ''
    },
    codigo: `
sys.path.insert(0, sys.argv[1] + "/video-politica/components")
import director
p = Path(sys.argv[2])
escenas = [
  {"tipo": "imagen", "palabra": "hola", "imagen": "material/a.jpg", "t0": 0.0, "t1": 3.0},
  {"tipo": "imagen", "palabra": "luego", "imagen": "material/c.jpg", "t0": 3.0, "t1": 6.0},
  {"tipo": "imagen", "palabra": "fin", "imagen": "material/a.jpg", "t0": 6.0, "t1": 8.0}]
director.armar(escenas, p, 1080, 1920, 8.0, audio=None)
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
    const limpia = JSON.parse(JSON.stringify(con).replace(/ data-(hueco|fondo)=\\"[^"]*\\"/g, ''))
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
    const DE = /material\/([em]\d|i-)/
    // Un documento fotografiado de la Historia real no se cambia: su frase está marcada en ese papel.
    const fijo = (c: Capa) => /his-original/.test(c.html ?? '')
    const material = [...d.clips, ...d.videos].filter((c) => DE.test(c.html ?? c.src ?? '') && !fijo(c))
    assert.ok(material.length >= 3)
    for (const c of material) assert.ok(c.hueco && d.huecos?.[c.hueco], `${c.id} sin hueco`)
    assert.deepEqual([...new Set(material.map((c) => c.hueco))].sort(), Object.keys(d.huecos ?? {}).sort())
    assert.equal(d.clips.filter((c) => c.pieza === 'logo' && c.hueco).length, 0)
    const src = 'tuyo/medio-0123456789abcdef.jpg'
    const ed = { material: Object.fromEntries(Object.keys(d.huecos ?? {}).map((h) => [h, { src, tipo: 'foto' }])) }
    const r = conMaterial(d, ed)
    const dibujado = JSON.stringify([r.clips.filter((c) => !fijo(c)), r.videos])
    assert.doesNotMatch(dibujado, DE)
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

test('FUENTES.md: una imagen del proyecto se tacha cuando ya no sale ninguna vez, no antes', () => {
  const fila = '| `fuentes/a.jpg` | Archivo de la ciudad |'
  const hueco = (mas = {}) => ({ tipo: 'foto', ref: 'fuentes/a.jpg', ...mas })
  const caso = (huecos: object, cambiadas: string[]) => {
    const dir = proyecto({
      'src/edicion.json': { huecos },
      'public/edicion.json': { material: Object.fromEntries(cambiadas.map((k) => [k, foto()])) },
      [`public/${JPG}`]: 'x',
      'FUENTES.md': `# Fuentes\n\n| Imagen del proyecto | De quién es |\n|---|---|\n${fila}\n`
    })
    const r = alDia(dir)
    assert.ok(r.bien, r.dicho)
    const dice = readFileSync(join(dir, 'FUENTES.md'), 'utf8')
    // Sin fila en la tabla de los bancos, dice su ruta: es como sale en la otra.
    assert.match(dice, /yo\.jpg \| `fuentes\/a\.jpg` \| Del usuario \|/)
    return dice.includes(fila)
  }
  const dos = { [A]: hueco({ fuente: 'e1-1' }), 'aaaaaaaa-2': hueco({ fuente: 'e2-1' }) }
  assert.equal(caso(dos, [A]), true)
  assert.equal(caso(dos, [A, 'aaaaaaaa-2']), false)
  // También está en un documento, que no se cambia.
  assert.equal(caso({ [A]: hueco({ fuente: 'e1-1', sigue: true }) }, [A]), true)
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

test('a un proyecto de antes no le falta nada de lo que importa la plantilla de ahora, y lo suyo se queda', () => {
  // Cada estilo que la pone al día, con el archivo de su composición.
  const estilos = readdirSync(SKILLS).flatMap((skill) => {
    const scripts = join(SKILLS, skill, 'scripts')
    const suyos = existsSync(scripts) ? readdirSync(scripts).filter((f) => f.endsWith('.py')) : []
    const llama = /plantilla\.al_dia\(\w+, SKILL, "(\w+\.tsx)"\)/
    const principal = suyos.map((f) => llama.exec(readFileSync(join(scripts, f), 'utf8'))?.[1]).find(Boolean)
    return principal ? [{ skill, principal }] : []
  })
  assert.ok(estilos.length >= 8, `solo ${estilos.length} estilos ponen al día su plantilla`)
  for (const { skill, principal } of estilos) {
    const dir = proyecto({ [`src/${principal}`]: '// de antes', 'src/edicion.json': '{"suya":1}' })
    const r = python(
      `${PRE}from plantilla import al_dia\nal_dia(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])`,
      dir,
      join(SKILLS, skill),
      principal
    )
    assert.ok(r.bien, r.dicho)
    const src = join(dir, 'src')
    assert.equal(readFileSync(join(src, 'edicion.json'), 'utf8'), '{"suya":1}', skill)
    for (const f of readdirSync(src).filter((x) => /\.tsx?$/.test(x)))
      for (const [, de] of readFileSync(join(src, f), 'utf8').matchAll(/from ['"]\.\/([^'"]+)['"]/g))
        assert.ok(
          ['', '.ts', '.tsx'].some((x) => existsSync(join(src, de + x))),
          `${skill}: ${f} importa ${de} y no está`
        )
  }
})

test('los cuadros de los clips: los de siempre sin tocar, y el del usuario en su hueco', () => {
  const { clipsDe, esAlfa } = createRequire(import.meta.url)(join(BASE, 'con_material.cjs'))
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
  assert.deepEqual([esAlfa(videos[0]), esAlfa(videos[1])], [false, true])
  escribir(dir, 'public/edicion.json', { material: { [B]: { src: MP4, tipo: 'clip', desde: 1 } } })
  const [suyo, otro] = clipsDe(dir, datos)
  assert.deepEqual([suyo.src, suyo.desde], [MP4, 30])
  assert.equal(otro, videos[1])
  assert.equal(esAlfa({ ...suyo, src: 'tuyo/medio-0123456789abcdef.webm' }), false)
  // Una foto en el hueco de un clip no se saca a cuadros.
  escribir(dir, 'public/edicion.json', { material: { [B]: foto() } })
  assert.deepEqual(clipsDe(dir, datos), [videos[1]])
})

test('historia real: detrás de un dibujo, la foto borrosa lleva el hueco de la suya; la del documento no se cambia', () => {
  const d = armar('historia-real', true)
  const [primera] = Object.keys(d.huecos ?? {})
  const fondos = d.clips.flatMap((c) => /data-fondo="([^"]+)"/.exec(c.html)?.[1] ?? [])
  // El de la propia foto, y los del año y el documento, que es la más cercana.
  assert.deepEqual(fondos, [primera, primera, primera])
  const papel = d.clips.filter((c) => /his-original/.test(c.html))
  assert.ok(papel.length && papel.every((c) => !c.hueco && !/data-hueco/.test(c.html)))
  // La misma imagen está en la comparación (que sí se cambia) y en el documento: sigue saliendo.
  const deC = Object.values(d.huecos ?? {}).filter((h) => (h as { ref?: string }).ref === 'material/c.jpg')
  assert.deepEqual(
    deC.map((h) => (h as { sigue?: boolean }).sigue),
    [true]
  )
})

/** Un proyecto con un clip del usuario de un segundo (rojo y, al final, azul) en un hueco de cuatro. */
function conClipCorto(cambio: object = {}): string {
  const dir = proyecto({
    'package.json': {},
    'node_modules/@remotion/bundler/package.json': { main: 'i.js' },
    'node_modules/@remotion/bundler/i.js': '',
    'node_modules/esbuild/index.js': `module.exports = require(${JSON.stringify(join(RAIZ, 'node_modules', 'esbuild'))})`,
    'src/edicion.json': {
      fps: 30,
      duracion: 200,
      clips: [],
      huecos: HUECOS,
      videos: [{ id: 'v1', f0: 0, f1: 120, src: 'material/b.mp4', desde: 0, hueco: B }]
    },
    'public/edicion.json': { material: { [B]: { src: MP4, tipo: 'clip', ...cambio } } },
    'public/tuyo/x.txt': ''
  })
  cpSync(join(SKILLS, 'publicidad/plantilla/src/material.ts'), join(dir, 'src', 'material.ts'))
  const colores = ['red', 'blue'].flatMap((c) => ['-f', 'lavfi', '-i', `color=${c}:s=64x64:r=30:d=0.5`])
  const union = ['-filter_complex', 'concat=n=2', '-pix_fmt', 'yuv420p']
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...colores, ...union, join(dir, 'public', MP4)])
  return dir
}
/** Los cuadros que saca el script de un estilo: sus nombres y el color del primero. */
async function sacar(estilo: string, dir: string, frames?: string) {
  const serveUrl = join(dir, 'paquete')
  const cuadros = createRequire(import.meta.url)(join(SKILLS, estilo, 'scripts', 'cuadros_render.cjs'))
  await cuadros({ serveUrl, raiz: dir, op: frames ? { frames } : {} })
  const carpeta = join(serveUrl, 'public', '_cuadros', 'v1')
  const hechos = readdirSync(carpeta).sort()
  const aUno = ['-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']
  const [r, g, b] = execFileSync('ffmpeg', ['-v', 'error', '-i', join(carpeta, hechos[0]), ...aUno])
  return { nombres: [hechos[0], hechos.at(-1), hechos.length], color: b > 200 && r < 40 ? 'azul' : `${r},${g},${b}` }
}
/**
 * Un `ffmpeg` delante del de verdad en el PATH. `vacio`: si no deja ningún cuadro termina mal, como FFmpeg 8 (el 6 termina
 * bien). `roto`: al sacar cuadros falla siempre.
 */
async function conFfmpeg(modo: 'vacio' | 'roto', hacer: () => Promise<void>) {
  const antes = process.env.PATH ?? ''
  const dir = proyecto()
  const codigo = `#!${process.execPath}
const { spawnSync } = require('node:child_process')
const { existsSync, readdirSync } = require('node:fs')
const { dirname } = require('node:path')
const args = process.argv.slice(2), salida = args.at(-1), cuadros = salida.includes('%05d')
if (cuadros && ${modo === 'roto'}) { console.error('No space left on device'); process.exit(1) }
const r = spawnSync('ffmpeg', args, { stdio: 'inherit', env: { ...process.env, PATH: ${JSON.stringify(antes)} } })
if (!r.status && (cuadros ? !readdirSync(dirname(salida)).length : salida.endsWith('.jpg') && !existsSync(salida))) {
  console.error('Could not open encoder before EOF')
  process.exit(234)
}
process.exit(r.status ?? 1)
`
  writeFileSync(join(dir, 'ffmpeg'), codigo, { mode: 0o755 })
  process.env.PATH = `${dir}${delimiter}${antes}`
  try {
    await hacer()
  } finally {
    process.env.PATH = antes
  }
}
const sinFalso = sinFfmpeg || (process.platform === 'win32' ? 'Windows no corre un script como ffmpeg.exe' : false)

test('un video por partes: un clip del usuario que se acabó antes de esta parte deja su último cuadro', {
  skip: sinFfmpeg
}, async () => {
  const r = await sacar('video-base', conClipCorto({ dura: 1 }), '60-119')
  assert.deepEqual(r, { nombres: ['00060.jpg', '00119.jpg', 60], color: 'azul' })
})

/** El mismo proyecto con el clip en el sitio del estilo (`src`), sin nada cambiado. */
function conClipDelEstilo(src: string, args: string[] = []): string {
  const dir = conClipCorto()
  escribir(dir, 'public/edicion.json', {})
  const edicion = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
  edicion.videos[0].src = src
  escribir(dir, 'src/edicion.json', edicion)
  mkdirSync(join(dir, 'public', 'material'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, 'public', MP4), ...args, join(dir, 'public', src)])
  return dir
}

test('un video por partes: un clip del estilo que se acabó antes de esta parte deja su último cuadro', {
  skip: sinFfmpeg
}, async () => {
  const dir = conClipDelEstilo('material/b.mp4')
  // Un segundo de clip en un hueco de cuatro, y la parte empieza en el segundo dos.
  assert.deepEqual(await sacar('video-base', dir, '60-119'), { nombres: ['00060.jpg', '00119.jpg', 60], color: 'azul' })
  // Uno con transparencia sale en PNG, también su último cuadro.
  const alfa = conClipDelEstilo('material/b.webm', ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p'])
  assert.deepEqual(await sacar('video-base', alfa, '60-119'), {
    nombres: ['00060.png', '00119.png', 60],
    color: 'azul'
  })
})

test('un clip del estilo que no saca nada desde su principio para el render, como siempre', {
  skip: sinFfmpeg
}, async () => {
  const dir = conClipDelEstilo('material/b.mp4')
  const edicion = JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'))
  edicion.videos[0].desde = 150
  escribir(dir, 'src/edicion.json', edicion)
  await assert.rejects(sacar('video-base', dir), /no salieron cuadros|ffmpeg/)
})

for (const estilo of [
  ...['publicidad', 'video-reddit', 'video-base'],
  ...['video-top', 'video-crimen', 'video-politica', 'video-documental']
]) {
  test(`${estilo}: un clip que ya se acabó deja su último cuadro aunque FFmpeg dé error por no sacar nada`, {
    skip: sinFalso
  }, async () => {
    await conFfmpeg('vacio', async () => {
      const r = await sacar(estilo, conClipCorto({ desde: 5 }))
      assert.deepEqual(r, { nombres: ['00000.jpg', '00119.jpg', 120], color: 'azul' })
    })
  })

  test(`${estilo}: un clip dañado, o un fallo que no es el final del clip, para el render y dice cuál`, {
    skip: sinFalso
  }, async () => {
    const danado = conClipCorto({ desde: 5 })
    writeFileSync(join(danado, 'public', MP4), 'esto no es un video')
    await assert.rejects(sacar(estilo, danado), /Invalid data|moov/)
    // Con el clip entero por delante no se deja un cuadro quieto en su lugar.
    const largo = conClipCorto()
    const seis = ['-f', 'lavfi', '-i', 'color=red:s=64x64:r=30:d=6', '-pix_fmt', 'yuv420p']
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...seis, join(largo, 'public', MP4)])
    await conFfmpeg('roto', () => assert.rejects(sacar(estilo, largo), /No space left/) as Promise<void>)
  })
}
