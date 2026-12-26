import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { type Caja, huellaDeCapa, seTapan } from '../shared/recortes.ts'
import {
  type CapaHtml,
  cabeEnSuCaja,
  cambiosDeCapas,
  type Edicion,
  type LineaPropia,
  lineasConCapas,
  lugaresDelCollage,
  momentoDe,
  renglonesQueCaben,
  tamQueCabe
} from '../skills/video-propio/plantilla/src/edicion.ts'
import { json as responder } from './http.ts'
import { rutaPython } from './medios.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Las capas editables de «Video con tu material» (S-PRO-2, issue 366): `hacer.py` declara editables el título, el
 * subtítulo y los pies de foto de cada escena, las tarjetas y cada línea de la voz, con su caja, y deja las mismas capas
 * en `montaje.json`; la plantilla les funde lo que el Editor cambió (`public/edicion.json` → `capas`) con sus propias
 * funciones (`plantilla/src/edicion.ts`, las que se prueban aquí). Se pasa por `armar()` de verdad y por el GET y el
 * guardado de verdad, con los tiempos de la voz dados: sin render, sin Whisper, sin generar nada y sin instalar nada.
 */

const APP = join(import.meta.dirname, '..')
const SKILL = join(APP, 'skills', 'video-propio')

const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error
const conNumpy = spawnSync(rutaPython(), ['-I', '-c', 'import numpy']).status === 0
const falta = !hayFfmpeg ? 'sin FFmpeg' : !conNumpy ? 'sin Python con numpy' : false

const correr = (prog: string, args: string[], cwd?: string) =>
  new Promise<string>((listo, falla) =>
    execFile(prog, args, { cwd }, (e, stdout, stderr) =>
      e ? falla(new Error(`${e.message}\n${stdout}\n${stderr}`)) : listo(stdout)
    )
  )
const ffmpeg = (...args: string[]) => correr('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-f', 'lavfi', ...args])

const SEGMENTOS = [
  { start: 0, end: 2, text: 'Hoy fui con' },
  { start: 2, end: 4, text: 'Ana al mar.' },
  { start: 4, end: 6, text: 'Fin del día' }
]

// Intro (0–30), foto (30–90), collage (90–150), otra foto (150–180) y cierre (180–240): sin música, los cortes son los
// del plan.
const PLAN = {
  intro: { titulo: 'Mi viaje', subtitulo: '2025', kicker: 'un video', segundos: 1 },
  cierre: { titulo: 'Gracias', segundos: 2 },
  musica: false,
  voz: 'fuentes/voz.wav',
  voz_desde: 1,
  escenas: [
    { tipo: 'foto', archivo: 'fuentes/a.jpg', segundos: 2, titulo: 'La playa & el sol', subtitulo: 'diciembre' },
    {
      tipo: 'collage',
      segundos: 2,
      titulo: 'La comida',
      fotos: [{ archivo: 'fuentes/a.jpg' }, { archivo: 'fuentes/a.jpg', pie: 'arepas' }]
    },
    { tipo: 'foto', archivo: 'fuentes/a.jpg', segundos: 1, titulo: 'La vuelta' }
  ]
}

type Montaje = {
  ancho: number
  duracion: number
  fps: number
  escenas: { id: string; desde: number; hasta: number }[]
  capas: CapaHtml[]
  subtitulos: { lineas: LineaPropia[]; margen: number; contorno: number; sombra: number }
}

/** Un proyecto como el de `nuevo.py` con su plan, pasado por `armar()` (todo lo de `hacer.py` antes del render). */
async function armado(trabajo: string, plan: unknown = PLAN, formato = 'vertical') {
  const dir = join(trabajo, 'propio-caso')
  for (const d of ['src', 'public', 'fuentes', 'out', 'work']) mkdirSync(join(dir, d), { recursive: true })
  writeFileSync(join(dir, 'formato.txt'), `${formato}\n`)
  for (const n of ['Montaje.tsx', 'edicion.ts']) copyFileSync(join(SKILL, 'plantilla', 'src', n), join(dir, 'src', n))
  await Promise.all([
    ffmpeg('-i', 'color=c=gray:s=64x36', '-frames:v', '1', join(dir, 'fuentes', 'a.jpg')),
    ffmpeg('-i', 'sine=duration=6', join(dir, 'fuentes', 'voz.wav')),
    ffmpeg(
      ...['-i', 'color=c=black:s=36x64:r=30:d=8', '-f', 'lavfi', '-i', 'sine=duration=8', '-pix_fmt', 'yuv420p'],
      ...['-c:a', 'aac', '-shortest', join(dir, 'out', 'final.mp4')]
    )
  ])
  return { dir, montaje: await armar(dir, plan) }
}

async function armar(dir: string, plan: unknown): Promise<Montaje> {
  writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan))
  const programa = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import hacer',
    'hacer.transcribir = lambda voz: {"segmentos": json.loads(sys.argv[2])}',
    'plan, errores = hacer.leer_plan()',
    'assert not errores, errores',
    'hacer.armar(plan, 8.0)'
  ].join('\n')
  await correr(
    rutaPython(),
    ['-I', '-B', '-X', 'utf8', '-c', programa, join(SKILL, 'scripts'), JSON.stringify(SEGMENTOS)],
    dir
  )
  return JSON.parse(readFileSync(join(dir, 'src', 'montaje.json'), 'utf8'))
}

type Fila = {
  id: string
  capa?: string
  texto: string
  textos?: string[]
  desde: number
  hasta: number
  editable?: boolean
  noCabe?: boolean
  cajas?: (Caja | null)[]
  lugar?: string
}
type Linea = {
  id: string
  texto: string
  inicio: number
  fin: number
  editable?: boolean
  noCabe?: boolean
  cajas?: (Caja | null)[]
  lugar?: string
  palabras?: unknown[]
}

/** El GET y el guardado del Editor sobre los proyectos de `trabajo` (sin `final.py`: no dibuja nada). */
async function apiDelEditor(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-propio-'))
  mkdirSync(join(app, 'skills', 'video-base', 'scripts'), { recursive: true })
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'video-propio')
  assert.ok(card, 'video-propio')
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
    if (!(await api(req, res, new URL(req.url ?? '/', 'http://localhost')))) responder(res, 404, {})
  })
  const base = await new Promise<string>((listo) =>
    servidor.listen(0, '127.0.0.1', () => listo(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}`))
  )
  return {
    // Sin las fotos y los videos, que son filas de material (`declaracion-propio.test.ts`).
    get: async (dir: string): Promise<{ textos: Fila[]; subtitulos: Linea[] }> => {
      const d = await (await fetch(`${base}/api/recortes?proyecto=${encodeURIComponent(dir)}`)).json()
      return { ...d, textos: d.textos.filter((t: Fila) => t.capa !== 'material') }
    },
    guardar: async (dir: string, textos: Fila[], subtitulos: Linea[]) => {
      const r = await fetch(`${base}/api/recortes`, {
        method: 'POST',
        body: JSON.stringify({ proyecto: dir, recortes: { version: 2, clips: {}, textos, subtitulos } })
      })
      assert.equal(r.status, 200, await r.text())
    },
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

/** Corre `f` con una carpeta de trabajo propia y la API sobre ella. */
async function conEditor(f: (trabajo: string, p: Awaited<ReturnType<typeof apiDelEditor>>) => Promise<void>) {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-propio-'))
  const p = await apiDelEditor(trabajo)
  try {
    await f(trabajo, p)
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
}

const edicionDe = (dir: string): Edicion => JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8'))
/** Lo que dibuja la plantilla con esa edición. */
const dibuja = (m: Montaje, ed: Edicion) => ({
  textos: cambiosDeCapas(m.capas, ed, m.duracion),
  lineas: lineasConCapas(m.subtitulos.lineas, m.capas, ed, m.duracion, m.fps)
})
/** Lo cambiado de una capa del montaje, con la huella de la versión que tiene ahora. */
const con = (m: Montaje, cambios: Record<string, Record<string, unknown>>): Edicion => ({
  capas: Object.fromEntries(
    Object.entries(cambios).map(([id, cambio]) => {
      const c = m.capas.find((x) => x.id === id)
      assert.ok(c, id)
      return [id, { ...cambio, huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1) }]
    })
  )
})

test(
  'propio: el GET da editable cada texto, tarjeta y línea, con la caja y el lugar en que se dibuja',
  {
    skip: falta
  },
  () =>
    conEditor(async (trabajo, p) => {
      const { dir } = await armado(trabajo)
      const d = await p.get(dir)
      const caja = (ancho: number, tam: number, em: number, renglones: number) => ({ ancho, tam, em, renglones })
      const titulo = caja(885, 78, 0.74, 2)
      assert.deepEqual(
        d.textos.map((t) => [t.id, t.capa, t.editable, t.textos ?? t.texto, t.cajas, t.lugar]),
        [
          [
            'intro-tarjeta',
            'tarjeta',
            true,
            // El título de una tarjeta va con un renglón por palabra: así llega al campo del Editor.
            ['un video', 'Mi\nviaje', '2025'],
            [caja(907, 30, 1.1, 1), caja(907, 96, 0.74, 6), caja(907, 36, 0.66, 2)],
            'left:0;top:0'
          ],
          ['e1-titulo', undefined, true, 'La playa & el sol', [titulo], 'bottom:17%'],
          ['e1-subtitulo', undefined, true, 'diciembre', [caja(950, 34, 0.66, 2)], 'top:calc(83% - 41px)'],
          ['e2-pie-2', undefined, true, 'arepas', [caja(358, 19, 0.66, 1)], 'left:54%;top:48%'],
          ['e2-titulo', undefined, true, 'La comida', [titulo], 'bottom:17%'],
          ['e3-titulo', undefined, true, 'La vuelta', [titulo], 'bottom:17%'],
          ['cierre-tarjeta', 'tarjeta', true, ['Gracias'], [caja(907, 96, 0.74, 6)], 'left:0;top:0']
        ]
      )
      assert.deepEqual(
        d.subtitulos.map((s) => [s.id, s.editable, s.lugar, s.palabras?.length]),
        [
          ['sub-1', true, 'bottom:614px', 4],
          ['sub-2', true, 'bottom:614px', 2],
          ['sub-3', true, 'bottom:614px', 2]
        ]
      )
      for (const s of d.subtitulos)
        assert.ok(s.cajas?.length && s.cajas.every((c) => c?.ancho === 960 && c.tam === 44 && c.renglones === 1))
      // Nada se tapa ni deja de caber tal como lo hizo el estilo: el título y su subtítulo van uno sobre otro.
      assert.deepEqual([...seTapan(d.textos.map((t) => ({ ...t, tipo: t.capa ?? 'texto' })))], [])
      assert.ok([...d.textos, ...d.subtitulos].every((f) => !f.noCabe))
    })
)

test(
  'propio: lo que se guarda en el Editor es lo que dibuja la plantilla: texto, tarjeta, tramo y línea',
  {
    skip: falta
  },
  () =>
    conEditor(async (trabajo, p) => {
      const { dir, montaje } = await armado(trabajo)
      const declaracion = readFileSync(join(dir, 'src', 'edicion.json'), 'utf8')
      const d = await p.get(dir)
      await p.guardar(
        dir,
        d.textos.map((t) => {
          if (t.id === 'intro-tarjeta') return { ...t, textos: ['', 'Al sur\ncon <Ana>', '2025'] }
          if (t.id === 'e1-titulo') return { ...t, texto: 'Una semana\nen la costa' }
          if (t.id === 'e2-pie-2') return { ...t, texto: 'recién hechas', hasta: t.hasta - 0.5 }
          if (t.id === 'e2-titulo') return { ...t, desde: t.desde + 0.5, hasta: t.hasta + 0.5 }
          return t
        }),
        d.subtitulos.map((s) => {
          if (s.id === 'sub-1') return { ...s, texto: 'HOY FUIMOS CON ANA Y LUIS' }
          if (s.id === 'sub-2') return { ...s, inicio: s.inicio + 0.5, fin: s.fin + 0.5 }
          return s
        })
      )
      const { textos, lineas } = dibuja(montaje, edicionDe(dir))
      assert.deepEqual(Object.keys(textos).sort(), [
        'e1-titulo',
        'e2-pie-2',
        'e2-titulo',
        'intro-tarjeta',
        'sub-1',
        'sub-2'
      ])
      // La tarjeta: el antetítulo vaciado, el título en los renglones que se escribieron y lo que no se tocó, igual.
      assert.deepEqual(textos['intro-tarjeta'].textos, {
        kicker: { texto: '', letra: { fontSize: '30px' } },
        titulo: { texto: 'Al sur\ncon <Ana>', letra: { fontSize: '96px' } }
      })
      assert.deepEqual(textos['e1-titulo'], {
        textos: { titulo: { texto: 'Una semana\nen la costa', letra: { fontSize: '78px' } } },
        ...{ f0: 30, f1: 90, inicioMovido: false, finMovido: false }
      })
      assert.equal(textos['e2-pie-2'].textos.pie.texto, 'recién hechas')
      assert.deepEqual([textos['e2-pie-2'].f0, textos['e2-pie-2'].f1], [90, 135])
      assert.deepEqual([textos['e2-titulo'].f0, textos['e2-titulo'].f1], [105, 165])
      // La línea cambiada: cada palabra con el tiempo medido de su pieza; las dos de más se reparten el de la última.
      const [uno, dos, tres] = lineas
      const medidas = montaje.subtitulos.lineas
      const [, , , ana] = medidas[0].palabras
      const red = (n: number) => Math.round(n * 1000) / 1000
      assert.deepEqual(
        uno.palabras.map((w) => [w.t, red(w.s)]),
        [
          ...['HOY', 'FUIMOS', 'CON'].map((t, i) => [t, red(medidas[0].palabras[i].s)]),
          ...['ANA', 'Y', 'LUIS'].map((t, i) => [t, red(ana.s + ((ana.e - ana.s) * i) / 3)])
        ]
      )
      // La movida se enciende corrida lo mismo que su inicio, y la que no se tocó es la misma.
      const corre = dos.inicio - 113 / 30
      assert.equal(red(corre), 0.5)
      assert.deepEqual(
        dos.palabras.map((w) => [w.t, red(w.s)]),
        medidas[1].palabras.map((w) => [w.t, red(w.s + 0.5)])
      )
      assert.equal(tres, medidas[2])
      // El Editor dice lo mismo al volver, avisa de la línea que se encima con la siguiente, y la declaración no se toca.
      const d2 = await p.get(dir)
      assert.deepEqual(d2.textos.find((t) => t.id === 'e1-titulo')?.texto, 'Una semana\nen la costa')
      assert.deepEqual(
        [...seTapan(d2.subtitulos.map((s) => ({ ...s, tipo: 'subtitulo', desde: s.inicio, hasta: s.fin })))],
        ['sub-2', 'sub-3']
      )
      // Los dos títulos que ahora se ven a la vez, también.
      assert.deepEqual(
        [...seTapan(d2.textos.map((t) => ({ ...t, tipo: t.capa ?? 'texto' })))],
        ['e2-titulo', 'e3-titulo']
      )
      assert.equal(readFileSync(join(dir, 'src', 'edicion.json'), 'utf8'), declaracion)
      // Todo restaurado, el cambio sale y se dibuja lo de siempre.
      await p.guardar(dir, d.textos, d.subtitulos)
      const limpio = dibuja(montaje, edicionDe(dir))
      assert.deepEqual(limpio.textos, {})
      for (const [i, l] of limpio.lineas.entries()) assert.equal(l, medidas[i])
    })
)

test(
  'propio: un texto largo baja hasta el 70 % y, si ni así, va recortado en su caja y el Editor lo avisa',
  {
    skip: falta
  },
  () =>
    conEditor(async (trabajo, p) => {
      for (const formato of ['vertical', 'horizontal']) {
        const { dir, montaje } = await armado(join(trabajo, formato), PLAN, formato)
        const largo = 'UN TEXTO MUCHO MÁS LARGO QUE EL DEL PLAN '.repeat(8).trim()
        const cambios = Object.fromEntries(
          montaje.capas.map((c) => [c.id, c.pieza === 'tarjeta' ? { textos: [largo, largo, largo] } : { texto: largo }])
        )
        writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify(con(montaje, cambios)))
        const { textos, lineas } = dibuja(montaje, edicionDe(dir))
        const d = await p.get(dir)
        for (const f of [...d.textos, ...d.subtitulos]) {
          assert.equal(f.noCabe, true, `${formato} ${f.id}`)
          for (const c of f.cajas ?? []) assert.ok(c && c.ancho <= montaje.ancho, f.id)
        }
        for (const t of d.textos)
          for (const [i, { letra, texto, cortado }] of Object.values(textos[t.id].textos).entries()) {
            const c = t.cajas?.[i]
            assert.ok(c)
            assert.deepEqual(
              [letra.fontSize, letra.whiteSpace, letra.overflowX, letra.maxWidth],
              [`${Math.ceil(c.tam * 0.7)}px`, 'nowrap', 'clip', `${c.ancho}px`],
              t.id
            )
            // Solo están los renglones que caben, así que nada de otro (sombra, marcador) puede asomar.
            assert.ok(largo.startsWith(texto.replace(/\n/g, ' ')), t.id)
            assert.deepEqual([texto.split('\n').length, cortado], [c.renglones, true], t.id)
          }
        for (const [i, l] of lineas.entries()) {
          const c = d.subtitulos[i].cajas?.[0]
          assert.deepEqual([l.letra, l.ancho], [Math.ceil((c?.tam ?? 0) * 0.7), c?.ancho], l.id)
        }
        // Uno que cabe achicándose lo justo: sin recorte, y sin aviso.
        const c = d.textos.find((t) => t.id === 'e1-titulo')?.cajas?.[0]
        assert.ok(c)
        const justo = 'X'.repeat(Math.floor(c.ancho / (c.em * c.tam)) + 2)
        assert.ok(tamQueCabe(justo, c) < c.tam && cabeEnSuCaja(justo, c))
        const r = dibuja(montaje, con(montaje, { 'e1-titulo': { texto: justo } })).textos['e1-titulo'].textos.titulo
        assert.deepEqual(r.letra, { fontSize: `${tamQueCabe(justo, c)}px` })
      }
    })
)

test(
  'propio: el título cambiado con su subtítulo nunca llega a la línea de la voz, y el que no cabe se avisa',
  { skip: falta },
  () =>
    conEditor(async (trabajo, p) => {
      // Las medidas del bloque son las de `Titulo` en la plantilla.
      const tsx = readFileSync(join(SKILL, 'plantilla', 'src', 'Montaje.tsx'), 'utf8')
      for (const m of [
        'bottom: VERTICAL ? "17%" : "9%"',
        'fontSize: VERTICAL ? 78 : 84, lineHeight: 1.04',
        'marginTop: 14, fontFamily: \'"Varela Round", sans-serif\', fontSize: 34'
      ])
        assert.ok(tsx.includes(m), m)
      const foto = { tipo: 'foto', archivo: 'fuentes/a.jpg', segundos: 2 }
      const escenas = [
        { ...foto, titulo: 'La playa', subtitulo: 'diciembre' },
        { ...foto, titulo: 'La vuelta' },
        { ...foto, titulo: 'Fin', subtitulo: 'con todos los primos y las tías y los abuelos y el perro' }
      ]
      const largo = 'Una semana entera\nen la costa del norte grande'
      for (const formato of ['vertical', 'horizontal'])
        for (const voz of [true, false]) {
          const v = formato === 'vertical'
          const caso = `${formato} ${voz ? 'con' : 'sin'} voz`
          const plan = { ...PLAN, escenas, voz: voz ? PLAN.voz : undefined }
          const { dir, montaje } = await armado(join(trabajo, caso), plan, formato)
          const ids = ['e1-titulo', 'e1-subtitulo', 'e2-titulo', 'e3-titulo', 'e3-subtitulo']
          const d = await p.get(dir)
          const renglones = ids.map((id) => d.textos.find((t) => t.id === id)?.cajas?.[0]?.renglones)
          // En vertical, y sin voz, los dos de siempre; en horizontal con voz, un título con subtítulo tiene uno.
          assert.deepEqual(renglones, !v && voz ? [1, 2, 2, 1, 2] : [2, 2, 2, 2, 2], caso)
          const cambios = Object.fromEntries(ids.map((id) => [id, { texto: `${largo} ${largo} ${largo}` }]))
          writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify(con(montaje, cambios)))
          const { textos } = { textos: cambiosDeCapas(montaje.capas, edicionDe(dir), montaje.duracion) }
          for (const f of (await p.get(dir)).textos)
            if (ids.includes(f.id)) assert.equal(f.noCabe, true, `${caso} ${f.id}`)
          if (!voz) continue
          const { margen, contorno, sombra } = montaje.subtitulos
          const alto = v ? 1920 : 1080
          for (const e of ['e1', 'e2', 'e3']) {
            const n = (campo: string) => textos[`${e}-${campo}`]?.textos[campo].texto.split('\n').length ?? 0
            const bloque = n('titulo') * (v ? 78 : 84) * 1.04 + (n('subtitulo') ? 14 + n('subtitulo') * 41 : 0)
            assert.ok(alto * (v ? 0.17 : 0.09) + bloque <= margen - contorno - sombra, `${caso} ${e}: ${bloque}`)
          }
        }
      // El título del plan que ya ocupa dos renglones y no se cambia: su subtítulo no le suma otro.
      const plan = {
        ...PLAN,
        escenas: [{ ...foto, titulo: 'Una semana entera en la costa del norte', subtitulo: 'enero' }]
      }
      const { montaje } = await armado(join(trabajo, 'dos'), plan, 'horizontal')
      const caja = /data-caja="([^"]+)"/.exec(montaje.capas.find((c) => c.id === 'e1-subtitulo')?.html ?? '')?.[1]
      assert.equal(caja?.split(' ')[3], '1')
    })
)

test('propio: de un título que no cabe solo se dibujan los renglones que caben, y el marcador de la última palabra no', () => {
  const caja = { ancho: 885, tam: 78, em: 0.74, renglones: 2 }
  const capa: CapaHtml = {
    ...{ id: 'e1-titulo', pieza: 'titulo', f0: 0, f1: 90, editable: true },
    html: '<div class="titulo" style="bottom:17%" data-caja="885 78 0.74 2">La playa</div>'
  }
  const titulo = (texto: string) => {
    const ed = { capas: { 'e1-titulo': { texto, huella: huellaDeCapa(capa.pieza, capa.html, capa.f0, capa.f1) } } }
    return cambiosDeCapas([capa], ed, 90)['e1-titulo'].textos.titulo
  }
  const largo = titulo('Una semana entera\nen la costa del norte grande')
  assert.deepEqual([largo.texto, largo.cortado], ['Una semana entera\nen la costa del norte', true])
  // Una palabra más ancha que la caja se corta a lo ancho: no quedó ninguna fuera.
  const ancha = titulo('X'.repeat(60))
  assert.deepEqual([ancha.texto, ancha.letra.overflowX, ancha.cortado], ['X'.repeat(60), 'clip', undefined])
  // El que cabe va tal cual, sin recorte.
  assert.deepEqual(titulo('Una semana\nen la costa'), {
    ...{ texto: 'Una semana\nen la costa', letra: { fontSize: '78px' } }
  })
  // El reparto cuenta lo mismo que la regla común: todo texto que cabe conserva todas sus palabras.
  for (const t of ['Una semana en la costa', 'Uno\ndos', 'La casa de la playa y el sol', 'AL SUR'])
    for (const renglones of [1, 2, 3]) {
      const c = { ...caja, renglones }
      const dibujado = renglonesQueCaben(t, tamQueCabe(t, c), c).join(' ')
      assert.equal(dibujado === t.replace('\n', ' '), cabeEnSuCaja(t, c), `${t} en ${renglones}`)
    }
})

test(
  'propio: `hacer.py` corrido otra vez: el cambio de una capa que ya es otra no cae en ella; los demás, sí',
  {
    skip: falta
  },
  () =>
    conEditor(async (trabajo, p) => {
      const { dir, montaje } = await armado(trabajo)
      const ed = con(montaje, { 'e1-titulo': { texto: 'VIEJO' }, 'e3-titulo': { texto: 'SIGUE' }, 'sub-1': { f0: 40 } })
      writeFileSync(join(dir, 'public', 'edicion.json'), JSON.stringify(ed))
      const [primera, ...resto] = PLAN.escenas
      const nuevo = await armar(dir, { ...PLAN, escenas: [{ ...primera, titulo: 'Otro lugar' }, ...resto] })
      const { textos } = dibuja(nuevo, edicionDe(dir))
      assert.deepEqual(Object.keys(textos).sort(), ['e3-titulo', 'sub-1'])
      const d = await p.get(dir)
      assert.deepEqual(
        d.textos.filter((t) => t.id.endsWith('-titulo')).map((t) => t.texto),
        ['Otro lugar', 'La comida', 'SIGUE']
      )
      // Sin huella, con otra, de un id que no está o mal formado: se dibuja lo del estilo.
      for (const capas of [
        { 'e1-titulo': { texto: 'X' } },
        { 'e1-titulo': { texto: 'X', huella: '00000000' } },
        { nadie: { texto: 'X', huella: 'x' } },
        { 'sub-1': [1], 'e1-titulo': null },
        'x'
      ]) {
        const r = dibuja(nuevo, { capas } as never)
        assert.deepEqual(r.textos, {}, JSON.stringify(capas))
        for (const [i, l] of r.lineas.entries()) assert.equal(l, nuevo.subtitulos.lineas[i])
      }
    })
)

test('propio: un texto entra y sale con su escena, y si se movió, en los cuadros que dice el Editor', () => {
  const escena = { desde: 30, hasta: 90 }
  const cambio = (f0: number, f1: number) => ({
    ...{ textos: {}, f0, f1 },
    ...{ inicioMovido: f0 !== escena.desde, finMovido: f1 !== escena.hasta }
  })
  // Sin mover (o solo con otro texto), lo de siempre: asoma con su escena, diez cuadros antes del corte.
  for (const c of [undefined, cambio(30, 90)])
    assert.deepEqual(momentoDe(c, escena, 25, 10), { local: 5, dur: 70, visible: true, encima: false })
  const vistos = (f0: number, f1: number) =>
    Array.from({ length: 200 }, (_, f) => f).filter((f) => momentoDe(cambio(f0, f1), escena, f, 10).visible)
  assert.deepEqual([vistos(45, 80).at(0), vistos(45, 80).at(-1)], [45, 79])
  // Solo el fin: entra como siempre y se va en su cuadro.
  assert.deepEqual([vistos(30, 60).at(0), vistos(30, 60).at(-1)], [20, 59])
  // Dentro de su escena va con ella; si se sale, encima de todas.
  assert.equal(momentoDe(cambio(45, 80), escena, 50, 10).encima, false)
  for (const [f0, f1] of [
    [30, 120],
    [10, 60],
    [100, 130]
  ])
    assert.equal(momentoDe(cambio(f0, f1), escena, 50, 10).encima, true)
  assert.deepEqual([vistos(100, 130).at(0), vistos(100, 130).at(-1)], [100, 129])
})

test('propio: el lugar de cada pie que declara `hacer.py` es el de la foto en la plantilla', () => {
  const programa = 'import json, sys\nsys.path.insert(0, sys.argv[1])\nimport hacer\nprint(json.dumps(hacer.LUGARES))'
  const r = spawnSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', programa, join(SKILL, 'scripts')], {
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  const sinGiro = (vertical: boolean) =>
    Object.fromEntries(Object.entries(lugaresDelCollage(vertical)).map(([n, l]) => [n, l.map(([x, y]) => [x, y])]))
  assert.deepEqual(JSON.parse(r.stdout), { v: sinGiro(true), h: sinGiro(false) })
})

test('propio: ningún componente se llama como los que abren en el Editor controles que la plantilla no lee', () => {
  // `Editor.tsx` abre el panel de estilo de los subtítulos (V8) para una pieza que sale de un componente `Subtitulos`.
  assert.doesNotMatch(readFileSync(join(SKILL, 'plantilla', 'src', 'Montaje.tsx'), 'utf8'), /const Subtitulos\b/)
})
