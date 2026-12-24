import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { huellaDeCapa, piezasDeTexto } from '../shared/recortes.ts'
import {
  cabeEnSuCaja,
  conCapas,
  corrimiento,
  esSalida,
  huellaDeCapa as huellaDeLaPlantilla,
  leerCaja,
  piezasDeTexto as piezasDeLaPlantilla,
  tamQueCabe
} from '../skills/video-politica/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Las capas editables de «Política sin filtro» (S-POL-2, issue 180), como las de Publicidad (Spec 15.P): el director
 * declara editables el titular y cada línea de subtítulos, el Editor guarda lo cambiado en `public/edicion.json`
 * (`capas`) y la plantilla lo funde con su composición (`conCapas` de `plantilla/src/edicion.ts`) antes de montarla,
 * también en el render sin agente (`scripts/final.py` → `remate.py`). Cada palabra de una línea es su propia pieza de
 * texto: así una línea cambiada pone cada palabra en su sitio, con su espacio.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-politica')

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean; z: number }
const capa = (id: string, f0: number, f1: number, html: string, pieza: string, editable = true): Capa => ({
  id,
  f0,
  f1,
  html,
  pieza,
  z: 5,
  ...(editable ? { editable: true } : {})
})

const TITULAR = capa(
  'c3',
  0,
  90,
  '<div class="pol-titular" style="font-size:37px;top:86px">Alerta: la deuda sube</div>',
  'titular'
)
const LINEA = capa(
  'c8',
  57,
  84,
  '<div class="pol-subs" style="font-size:71px"><span>UN</span> <span class="ala">FRAUDE</span> <span>ENORME</span></div>',
  'subtitulo'
)
// Política no tiene tarjetas hoy; la regla es la misma que la de Publicidad, así que también las funde.
const TARJETA = capa(
  'c9',
  90,
  120,
  '<div class="t">CASO 4</div><div class="l"></div><div class="s">HOY</div>',
  'tarjeta'
)
const MATERIAL = capa(
  'c2',
  0,
  90,
  '<div class="pol-img"><img id="img1" src="material/i-a.jpg"></div>',
  'material',
  false
)
const CLIPS = [MATERIAL, TITULAR, LINEA, TARJETA]

/** Lo cambiado de una capa, con la huella de la versión del estilo sobre la que se hizo. */
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

test('Política: el texto de un titular cambia, con su HTML intacto, y las demás capas son las mismas', () => {
  const { clips, corridas } = conCapas(CLIPS, { capas: { c3: con(TITULAR, { texto: 'Cae & <sube>' }) } }, 195)
  assert.equal(clips[1].html, '<div class="pol-titular" style="font-size:37px;top:86px">Cae &amp; &lt;sube&gt;</div>')
  assert.deepEqual(piezasDeLaPlantilla(clips[1].html), ['Cae & <sube>'])
  assert.deepEqual([clips[1].f0, clips[1].f1], [0, 90])
  assert.deepEqual(corridas, {})
  assert.equal(clips[0], MATERIAL)
  assert.equal(clips[2], LINEA)
  assert.equal(clips[3], TARJETA)
})

test('Política: los tiempos mueven la capa, y solo su inicio corre sus animaciones', () => {
  const { clips, corridas } = conCapas(
    CLIPS,
    { capas: { c3: con(TITULAR, { f0: 12, f1: 80 }), c8: con(LINEA, { f1: 70 }) } },
    195
  )
  assert.deepEqual([clips[1].f0, clips[1].f1], [12, 80])
  assert.deepEqual([clips[2].f0, clips[2].f1], [57, 70])
  assert.deepEqual(corridas, { c3: 12 })
})

test('Política: una línea de subtítulos cambiada pone cada palabra en su pieza, con su espacio', () => {
  const linea = (texto: string) => conCapas(CLIPS, { capas: { c8: con(LINEA, { texto }) } }, 195).clips[2].html
  const abre = '<div class="pol-subs" style="font-size:71px">'
  // Las mismas palabras de más o de menos: el color de cada sitio se queda (la alarma, en el segundo).
  assert.equal(
    linea('UN FRAUDE GIGANTE'),
    `${abre}<span>UN</span> <span class="ala">FRAUDE</span> <span>GIGANTE</span></div>`
  )
  // Las que sobran van en la última pieza, separadas por su espacio: nunca pegadas.
  assert.equal(
    linea('OTRO FRAUDE MUY GRANDE'),
    `${abre}<span>OTRO</span> <span class="ala">FRAUDE</span> <span>MUY GRANDE</span></div>`
  )
  assert.deepEqual(piezasDeLaPlantilla(linea('OTRO FRAUDE MUY GRANDE')), ['OTRO', 'FRAUDE', 'MUY GRANDE'])
  // Las que faltan dejan su pieza vacía: el texto que se ve es solo el nuevo.
  assert.equal(linea('SOLO'), `${abre}<span>SOLO</span> <span class="ala"></span> <span></span></div>`)
  assert.deepEqual(piezasDeLaPlantilla(linea('SOLO')), ['SOLO'])
})

test('Política: cada texto de una tarjeta, en orden; lo que no es texto deja el del estilo', () => {
  const t = (textos: unknown) => conCapas(CLIPS, { capas: { c9: con(TARJETA, { textos }) } }, 195).clips[3].html
  assert.deepEqual(piezasDeLaPlantilla(t(['CASO 5', 7])), ['CASO 5', 'HOY'])
  assert.match(t(['CASO 5', 7]), /<div class="l"><\/div>/)
  assert.deepEqual(piezasDeLaPlantilla(t(['CASO 6', 'MAÑANA', 'DE MÁS'])), ['CASO 6', 'MAÑANA'])
})

test('Política: lo desconocido, lo mal formado o lo huérfano se ignora, nunca rompe el render', () => {
  const malos: unknown[] = [
    { capas: { nadie: con(TITULAR, { texto: 'X' }) } },
    { capas: { c2: con(MATERIAL, { texto: 'NO EDITABLE', f0: 3 }) } },
    { capas: { c3: con(TITULAR, { texto: 5, textos: 'x', f0: 'a', f1: -3 }) } },
    { capas: { c3: con(TITULAR, { f0: 50, f1: 40 }) } },
    { capas: { c3: con(TITULAR, { f1: 999 }) } },
    { capas: { c3: con(TITULAR, { f0: 1.5 }) } },
    { capas: { c3: con(TITULAR, { texto: '   ' }) } },
    // Sin huella, o con la de otra versión de la capa: no se sabe sobre qué se hizo.
    { capas: { c3: { texto: 'SIN HUELLA' } } },
    { capas: { c3: { texto: 'OTRA', huella: 'x' } } },
    { capas: { c3: { texto: 'OTRA', huella: 5 } } },
    { capas: { c3: con(LINEA, { texto: 'LA DE OTRA CAPA' }) } },
    { capas: { c3: [1, 2] } },
    { capas: { c3: null } },
    { capas: [] },
    { capas: 'x' },
    {}
  ]
  for (const ed of malos) {
    const r = conCapas(CLIPS, ed as never, 195)
    assert.deepEqual(r.clips, CLIPS, JSON.stringify(ed))
    assert.deepEqual(r.corridas, {})
  }
  // Rehecha la declaración, `c3` es ahora otro titular: el cambio de antes no cae en él.
  const otro = capa('c3', 0, 90, '<div class="pol-titular">Otra cosa</div>', 'titular')
  const r = conCapas([otro], { capas: { c3: con(TITULAR, { texto: 'VIEJO', f0: 4 }) } }, 195)
  assert.equal(r.clips[0], otro)
})

test('Política: un proyecto sin `capas` da a la plantilla las mismas capas, una por una', () => {
  for (const ed of [{}, { escenas: { 'Escena 1': { entrada: 'fundido' as const } } }]) {
    const r = conCapas(CLIPS, ed, 195)
    for (const [i, c] of r.clips.entries()) assert.equal(c, CLIPS[i])
    assert.deepEqual(r.corridas, {})
  }
})

test('Política: las piezas de texto y la huella son las mismas para el servidor y para la plantilla', () => {
  for (const html of [
    TITULAR.html,
    LINEA.html,
    TARJETA.html,
    MATERIAL.html,
    '<div class="pol-subs"><span class="num">10</span> <span class="num">MILLONES</span> <span>EN</span></div>',
    '<div class="pol-titular">DON&#x27;T &amp; GO&nbsp;YA &#233;</div>',
    '<div>   </div>',
    ''
  ])
    assert.deepEqual(piezasDeLaPlantilla(html), piezasDeTexto(html), html)
  const casos: [unknown, unknown, unknown, unknown][] = [
    [TITULAR.pieza, TITULAR.html, TITULAR.f0, TITULAR.f1],
    [LINEA.pieza, LINEA.html, LINEA.f0, LINEA.f1],
    [TARJETA.pieza, TARJETA.html, TARJETA.f0, TARJETA.f1],
    ['titular', '<div>ÑANDÚ &amp; 🦜</div>', 0, 1],
    [undefined, undefined, undefined, undefined],
    ['texto', 7, '3', null]
  ]
  for (const c of casos) assert.equal(huellaDeLaPlantilla(...c), huellaDeCapa(...c), JSON.stringify(c))
})

/* ---------- El director de verdad y el servidor ---------- */

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stderr}`)) : listo(stdout)
    )
  )

/**
 * El `armar()` real del director de Política sobre un proyecto sintético (`dir`): dos escenas, una con titular, y la
 * transcripción de la voz. Las imágenes son de mentira: el director solo las enlaza en `public/material/`.
 */
async function armar(dir: string) {
  const programa = [
    'import shutil, sys',
    'from pathlib import Path',
    'skill, dir = Path(sys.argv[1]), Path(sys.argv[2])',
    'sys.path.insert(0, str(skill / "components"))',
    'import director',
    '(dir / "public/assets/politica").mkdir(parents=True, exist_ok=True)',
    'shutil.copy(skill / "assets/tokens.css", dir / "public/assets/politica/tokens.css")',
    '(dir / "src").mkdir(exist_ok=True); (dir / "fuentes").mkdir(exist_ok=True)',
    'for n in ("a.jpg", "b.jpg"): (dir / "fuentes" / n).write_bytes(b"x")',
    'escenas = [{"t0": 0.0, "t1": 3.0, "imagen": "fuentes/a.jpg", "titular": "Alerta: la deuda sube"},',
    '           {"t0": 3.0, "t1": 6.5, "imagen": "fuentes/b.jpg", "titular": ""}]',
    'segs = [{"start": 0.2, "end": 2.8, "text": "El gobierno gastó 10 millones en un fraude enorme"},',
    '        {"start": 3.1, "end": 6.2, "text": "Nadie explica la crisis de hoy, dice el informe"}]',
    'director.armar(escenas, dir, 1080, 1920, 6.5, audio=None, segmentos=segs)',
    ''
  ].join('\n')
  await correr(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, SKILL, dir])
  return JSON.parse(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')) as { clips: Capa[]; videos: unknown[] }
}

test('el director de Política declara editables el titular y cada línea de subtítulos, una pieza por palabra', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-pol-'))
  try {
    const doc = await armar(join(trabajo, 'politica-caso'))
    assert.deepEqual(
      doc.clips.map((c) => [c.pieza, !!c.editable]),
      [
        ['material', false],
        ['titular', true],
        ['material', false],
        ...Array.from({ length: 6 }, () => ['subtitulo', true])
      ]
    )
    // Cada palabra de una línea es su pieza de texto (antes, las palabras sin color iban juntas en una): así el texto
    // cambiado de una línea pone cada palabra en su sitio. La cifra y la alarma siguen con su color.
    const lineas = doc.clips.filter((c) => c.pieza === 'subtitulo').map((c) => piezasDeTexto(c.html))
    assert.deepEqual(lineas, [
      ['EL', 'GOBIERNO', 'GASTÓ'],
      ['10', 'MILLONES', 'EN'],
      ['UN', 'FRAUDE', 'ENORME'],
      ['NADIE', 'EXPLICA', 'LA'],
      ['CRISIS', 'DE', 'HOY'],
      ['DICE', 'EL', 'INFORME']
    ])
    const fraude = doc.clips.find((c) => c.html.includes('FRAUDE'))
    assert.match(fraude?.html ?? '', />UN<\/span> <span class="ala">FRAUDE<\/span> <span>ENORME<\/span><\/div>$/)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/** La API del Editor sobre `trabajo`, con la card de Política y una app de prueba (sin `final.py`: no dibuja nada). */
async function apiDePolitica(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-pol-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-politica')
  assert.ok(card, 'video-politica')
  const { api } = apiRecortes(
    app,
    () => [{ ...card, cwd: trabajo }],
    {} as Sessions,
    () => false,
    () => '',
    undefined,
    { finalDe: () => undefined }
  )
  const servidor = createServer(async (req, res) => {
    try {
      if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
    } catch (e) {
      if (!res.headersSent) responder(res, 500, { error: String(e) })
    }
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    base,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

/** Un proyecto de Política ya hecho: la declaración del director y su MP4 en `out/`. */
async function proyecto(trabajo: string) {
  const dir = join(trabajo, 'politica-caso')
  const doc = await armar(dir)
  mkdirSync(join(dir, 'out'), { recursive: true })
  await correr('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=6.5'],
    ...['-f', 'lavfi', '-i', 'sine=duration=6.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac'],
    ...['-shortest', join(dir, 'out', 'politica-caso.mp4')]
  ])
  return { dir, doc }
}

const huella = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')
type Fila = { id: string; capa?: string; texto: string; desde: number; hasta: number; editable?: boolean }
type Linea = { id: string; texto: string; inicio: number; fin: number; editable?: boolean }
type ConEstilo<T> = T & { estilo?: Partial<T> }

test('Política en el Editor: el titular y las líneas salen editables, lo cambiado va y vuelve, y se restaura', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-pol-'))
  const p = await apiDePolitica(trabajo)
  try {
    const { dir, doc } = await proyecto(trabajo)
    const qd = `proyecto=${encodeURIComponent(dir)}`
    const declaracion = join(dir, 'src', 'edicion.json')
    const edicion = join(dir, 'public', 'edicion.json')
    const antes = huella(declaracion)
    const d = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    assert.equal(d.modo, 'post')
    assert.deepEqual(
      d.textos.map((t: Fila) => [t.id, t.capa ?? 'texto', !!t.editable]),
      [
        ['c2', 'material', false],
        ['c3', 'texto', true],
        ['c5', 'material', false]
      ]
    )
    assert.equal(d.subtitulos.length, 6)
    assert.ok(d.subtitulos.every((s: Linea) => s.editable))
    assert.equal(d.subtitulos[2].texto, 'UN FRAUDE ENORME')

    const guardar = async (textos: unknown[], subtitulos: unknown[]) => {
      const r = await fetch(`${p.base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    }
    // Un titular con otro texto, una línea movida y otra con otras palabras.
    await guardar(
      d.textos.map((t: Fila) => (t.id === 'c3' ? { ...t, texto: 'La deuda baja' } : t)),
      d.subtitulos.map((s: Linea, i: number) =>
        i === 0 ? { ...s, inicio: 0.5, fin: 1.4 } : i === 2 ? { ...s, texto: 'UN FRAUDE GIGANTE' } : s
      )
    )
    const c = (id: string) => doc.clips.find((x) => x.id === id) as Capa
    const ids = d.subtitulos.map((s: Linea) => s.id)
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), {
      capas: {
        c3: con(c('c3'), { texto: 'La deuda baja' }),
        [ids[0]]: con(c(ids[0]), { f0: 15, f1: 42 }),
        [ids[2]]: con(c(ids[2]), { texto: 'UN FRAUDE GIGANTE' })
      }
    })
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
    // La plantilla dibuja con lo guardado lo mismo que el GET enseña.
    const fundidas = conCapas(doc.clips, JSON.parse(readFileSync(edicion, 'utf8')), 195).clips
    assert.deepEqual(piezasDeLaPlantilla(fundidas[1].html), ['La deuda baja'])
    assert.deepEqual(
      fundidas.filter((x) => x.pieza === 'subtitulo').map((x) => [piezasDeLaPlantilla(x.html).join(' '), x.f0, x.f1]),
      d.subtitulos.map((s: Linea, i: number) =>
        i === 0
          ? [s.texto, 15, 42]
          : [i === 2 ? 'UN FRAUDE GIGANTE' : s.texto, Math.round(s.inicio * 30), Math.round(s.fin * 30)]
      )
    )

    const d2 = await (await fetch(`${p.base}/api/recortes?${qd}`)).json()
    const titular: ConEstilo<Fila> = d2.textos.find((t: Fila) => t.id === 'c3')
    assert.deepEqual([titular.texto, titular.estilo?.texto], ['La deuda baja', 'Alerta: la deuda sube'])
    assert.deepEqual([d2.subtitulos[0].inicio, d2.subtitulos[0].fin], [0.5, 1.4])
    assert.equal(d2.subtitulos[2].texto, 'UN FRAUDE GIGANTE')
    // Restaurar todo: cada fila vuelve a la del estilo y `capas` sale de la edición.
    await guardar(
      d2.textos.map((t: ConEstilo<Fila>) => ({ ...t, ...t.estilo })),
      d2.subtitulos.map((s: ConEstilo<Linea>) => ({ ...s, ...s.estilo }))
    )
    assert.deepEqual(JSON.parse(readFileSync(edicion, 'utf8')), {})
    assert.equal(huella(declaracion), antes, 'src/edicion.json no cambia')
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

test('un proyecto de Política de antes (sin `editable` ni `capas`) se abre de solo lectura y se dibuja igual', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-pol-'))
  const p = await apiDePolitica(trabajo)
  try {
    const { dir, doc } = await proyecto(trabajo)
    // La declaración como la escribía el director de antes: sin la marca `editable`.
    const viejas = doc.clips.map(({ editable: _, ...c }) => c)
    writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify({ ...doc, clips: viejas }))
    // Aunque la edición traiga `capas` (escritas a mano), ni el GET ni la plantilla las aplican.
    const ed = { capas: { c3: con({ ...viejas[1], z: 5 } as Capa, { texto: 'NO' }) } }
    writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify(ed))
    const d = await (await fetch(`${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json()
    assert.ok(d.textos.every((t: Fila) => !t.editable))
    assert.ok(d.subtitulos.every((s: Linea) => !s.editable))
    assert.equal(d.textos.find((t: Fila) => t.id === 'c3')?.texto, 'Alerta: la deuda sube')
    const r = conCapas(viejas as Capa[], ed, 195)
    for (const [i, c] of r.clips.entries()) assert.equal(c, viejas[i])
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})

/* ---------- La caja de cada texto y la salida de cada capa (issue 186) ---------- */

type Doc = { ancho: number; duracion: number; fps: number; js: string; clips: Capa[] }

/** Los textos visibles de un HTML que no van dentro de un elemento con su caja (`data-caja`). */
function sinCaja(html: string): string[] {
  const pila: boolean[] = []
  const fuera: string[] = []
  for (const t of html.split(/(<[^>]*>)/)) {
    if (t.startsWith('</')) pila.pop()
    else if (t.startsWith('<')) {
      if (!t.endsWith('/>') && !/^<(br|img|hr)\b/i.test(t)) pila.push(/\sdata-caja="/.test(t))
    } else if (t.trim() && !pila.includes(true)) fuera.push(t.trim())
  }
  return fuera
}

/** Cada caja de un HTML, con la letra que lleva su elemento. */
const cajasDe = (html: string) =>
  [...html.matchAll(/<[^>]*\sdata-caja="([^"]*)"[^>]*>/g)].map(([tag, v]) => ({
    caja: leerCaja(v),
    tam: Number(/font-size:(\d+(?:\.\d+)?)px/.exec(tag)?.[1])
  }))

/**
 * Cada texto de cada capa editable va en su caja, dentro del cuadro; con un texto mucho más largo, la letra de cada
 * caja baja lo justo para caber (nunca pasa la del estilo). Dice cuántas cajas tuvieron que achicarse.
 */
function revisarCajas(doc: Doc): number {
  const largo = 'ESTE ES UN TEXTO MUCHO MÁS LARGO QUE EL QUE ESCRIBIÓ EL DIRECTOR PARA ESTA CAPA DEL VIDEO'
  let achicadas = 0
  for (const c of doc.clips.filter((x) => x.editable)) {
    assert.deepEqual(sinCaja(c.html), [], `${c.id}: textos sin caja`)
    const antes = cajasDe(c.html)
    assert.ok(antes.length, `${c.id}: sin caja`)
    for (const { caja } of antes) assert.ok(caja && caja.ancho <= doc.ancho, `${c.id}: caja fuera del cuadro`)
    const n = piezasDeLaPlantilla(c.html).length
    const cambio = c.pieza === 'tarjeta' ? { textos: Array.from({ length: n }, () => largo) } : { texto: largo }
    const r = conCapas(doc.clips, { capas: { [c.id]: con(c, cambio) } }, doc.duracion).clips.find((x) => x.id === c.id)
    assert.ok(r)
    for (const { caja, tam } of cajasDe(r.html)) {
      assert.ok(caja && tam <= caja.tam, `${c.id}: ${tam} pasa la letra del estilo`)
      assert.equal(tam, tamQueCabe(largo, caja), c.id)
      // Cabe, o se queda en la letra mínima (el 70 % de la del estilo), recortado en su caja y marcado.
      if (cabeEnSuCaja(largo, caja)) assert.ok([...largo].length * caja.em * tam <= caja.ancho * caja.renglones, c.id)
      else {
        assert.equal(tam, Math.ceil(caja.tam * 0.7), c.id)
        assert.match(r.html, /data-no-cabe/, c.id)
      }
      if (tam < caja.tam) achicadas++
    }
  }
  return achicadas
}

/** Las animaciones de la línea de GSAP que escribió el director (`js`), sin GSAP: cada `tl.to`, `tl.fromTo` y `tl.set`
 *  con su selector, lo que pone al final (`vars`, como las guarda GSAP) y su segundo. */
function animaciones(js: string) {
  const tws: { sel: string; vars: Record<string, unknown>; t: number }[] = []
  const tl = {
    to: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    set: (sel: string, vars: Record<string, unknown>, t: number) => tws.push({ sel, vars, t }),
    fromTo: (sel: string, desde: unknown, vars: Record<string, unknown>, t: number) =>
      tws.push({ sel, vars: { ...vars, startAt: desde }, t })
  }
  new Function('gsap', 'tl', js)({}, tl)
  return tws
}

/** Las animaciones cuyo objetivo está dentro de la capa `c` (su id o uno de los ids de su HTML). */
const deLaCapa = (doc: Doc, c: Capa) => {
  const ids = new Set([c.id, ...[...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])])
  return animaciones(doc.js).filter((a) => ids.has(a.sel.split(/[\s,.:[]/)[0].slice(1)))
}

/**
 * El estilo no tiene salidas en sus capas editables (ninguna animación las apaga): alargar o acortar una capa no corre
 * nada, y moverla corre todo con su inicio.
 */
function sinSalidas(doc: Doc) {
  for (const c of doc.clips.filter((x) => x.editable)) {
    const suyas = deLaCapa(doc, c)
    for (const a of suyas) assert.equal(esSalida(a.vars), false, `${c.id}: ${a.sel} es una salida`)
    const f1 = c.f1 + 15 <= doc.duracion ? c.f1 + 15 : c.f1 - 1
    const r = conCapas(doc.clips, { capas: { [c.id]: con(c, { f1 }) } }, doc.duracion)
    assert.deepEqual(r.finales, { [c.id]: f1 - c.f1 })
    for (const a of suyas) assert.equal(corrimiento(a.vars, c.id, r), 0, `${c.id}: ${a.sel}`)
    if (c.f1 - c.f0 <= 3) continue
    const movida = conCapas(doc.clips, { capas: { [c.id]: con(c, { f0: c.f0 + 3 }) } }, doc.duracion)
    for (const a of suyas) assert.equal(corrimiento(a.vars, c.id, movida), 3, `${c.id}: ${a.sel}`)
  }
}

test('Política: el director mide la caja de cada texto editable, uno mucho más largo cabe, y ninguna capa tiene salida', async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-pol-'))
  try {
    const doc = (await armar(join(trabajo, 'politica-caso'))) as unknown as Doc
    // El titular y las líneas van en un renglón (su `nowrap`), en el ancho útil del marco (60 px de cada lado).
    for (const c of doc.clips.filter((x) => x.editable))
      for (const { caja } of cajasDe(c.html)) assert.deepEqual([caja?.renglones, (caja?.ancho ?? 0) <= 960], [1, true])
    assert.ok(revisarCajas(doc) >= 7)
    // El titular aparece y desaparece con su escena; las líneas, enteras: no hay salida que seguir.
    sinSalidas(doc)
  } finally {
    rmSync(trabajo, { recursive: true, force: true })
  }
})
