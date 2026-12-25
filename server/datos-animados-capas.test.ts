import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  conCapas,
  cuentaEn,
  entradaDe,
  palabraEn,
  piezasDeTexto,
  rotulosDe
} from '../skills/datos-animados/plantilla/src/edicion.ts'
import { type Ranking, ranking } from '../skills/datos-animados/plantilla/src/graficas.ts'
import { edicionDePrueba, PROYECTOS } from './datos-animados/proyecto.ts'
import { json as responder } from './http.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'
import { readCards } from './skills.ts'

/*
 * Lo que el Editor cambia en un video de datos: los títulos, las notas, los subtítulos y los nombres de cada gráfica, que
 * viven en una capa que no se ve y la gráfica lee en cada cuadro. Las cifras salen de los datos y no se tocan ahí.
 */

test('una cifra que corre acaba tal como se escribió, y por el camino guarda su forma', () => {
  for (const t of ['97.0', '$1,350,000', '50 %', '12,500.5 km', 'casi 3 de 10', '0', 'sin cifra', '1.234.567'])
    for (const k of [1, 1.2]) assert.equal(cuentaEn(t, k), t)
  assert.equal(cuentaEn('$1,350,000', 0), '$0')
  assert.equal(cuentaEn('$1,350,000', 0.5), '$675,000')
  assert.equal(cuentaEn('12.50 %', 0.5), '6.25 %')
  assert.equal(cuentaEn('sin cifra', 0.3), 'sin cifra')
  // Nunca se pasa de la que va a mostrar.
  for (let k = 0; k <= 1; k += 0.01) assert.ok(Number(cuentaEn('999', k)) <= 999)
})

test('la entrada va de 0 a 1 contada desde su capa, y el karaoke reparte el tramo de la última palabra', () => {
  assert.deepEqual([entradaDe(0, 4, 10), entradaDe(4, 4, 10), entradaDe(14, 4, 10), entradaDe(99, 4, 10)], [0, 0, 1, 1])
  const tramos: [number, number][] = [
    [0, 10],
    [10, 40]
  ]
  assert.deepEqual(
    [5, 15, 45].map((d) => palabraEn(d, tramos)),
    [0, 1, -1]
  )
  assert.deepEqual(
    [5, 15, 25, 39].map((d) => palabraEn(d, tramos, 2)),
    [0, 1, 2, 3]
  )
})

test('los nombres de una gráfica se leen de su capa, con sus signos', () => {
  assert.deepEqual(
    rotulosDe(
      '<div><span data-k="fila:mx">M&eacute;xico &amp; &quot;más&quot;</span><span data-k="evento:0">Abre<br>la red</span></div>'
    ),
    { 'fila:mx': piezasDeTexto('M&eacute;xico &amp; &quot;más&quot;')[0], 'evento:0': 'Abre la red' }
  )
})

const hayFfmpeg = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error

/** Un proyecto montado por el director de verdad, con un MP4 negro en `out/`. */
function proyecto(trabajo: string) {
  const dir = join(trabajo, 'bicicletas')
  cpSync(join(PROYECTOS, 'bicicletas'), dir, { recursive: true })
  for (const d of ['src', 'out', 'public']) mkdirSync(join(dir, d))
  const { golpes: _, ...ed } = edicionDePrueba('bicicletas', 'vertical')
  writeFileSync(join(dir, 'src', 'edicion.json'), JSON.stringify(ed))
  const r = spawnSync('ffmpeg', [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=108x192:r=30:d=${ed.duracion / 30}`],
    ...['-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'out', 'datos-bicicletas.mp4')]
  ])
  assert.equal(r.status, 0, String(r.stderr))
  return { dir, ed }
}

async function api(trabajo: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-datos-'))
  const APP = join(import.meta.dirname, '..')
  const card = readCards(join(APP, 'cards.json'), APP).find((c) => c.id === 'datos-animados')
  assert.ok(card)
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
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  return {
    base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    cerrar: async () => {
      await new Promise((listo) => {
        servidor.close(listo)
        servidor.closeAllConnections()
      })
      rmSync(app, { recursive: true, force: true })
    }
  }
}

type Fila = { id: string; texto: string; desde: number; hasta: number; editable?: boolean; textos?: string[] }
type Linea = { id: string; texto: string; inicio: number; fin: number; editable?: boolean }

test('en el Editor todo texto se cambia, y el nombre de una fila sigue pegado a su barra mientras se adelanta', {
  skip: !hayFfmpeg
}, async () => {
  const trabajo = mkdtempSync(join(tmpdir(), 'hermit-capas-datos-'))
  const p = await api(trabajo)
  try {
    const { dir, ed } = proyecto(trabajo)
    const url = `${p.base}/api/recortes?proyecto=${encodeURIComponent(dir)}`
    const d = await (await fetch(url)).json()
    const textos = d.textos as Fila[]
    const lineas = d.subtitulos as Linea[]
    assert.equal(textos.length + lineas.length, ed.clips.length)
    for (const t of [...textos, ...lineas]) assert.equal(t.editable, true, t.id)

    const carrera = ed.graficos.find((g: Ranking) => g.forma === 'ranking') as Ranking
    const capa = textos.find((t) => t.id === carrera.rotulos)
    const titulo = textos.find((t) => t.texto === 'Una baja y la otra no para')
    assert.ok(capa?.textos && titulo)
    const lugar = capa.textos.indexOf('Cumbre')
    assert.ok(lugar >= 0)
    const cambiados = textos.map((t) =>
      t.id === capa.id
        ? { ...t, textos: capa.textos?.map((x, i) => (i === lugar ? 'Villa <Nueva> & Cía.' : x)) }
        : t.id === titulo.id
          ? { ...t, texto: 'Una se hunde y la otra sube' }
          : t
    )
    const r = await fetch(`${p.base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({
        proyecto: dir,
        recortes: {
          version: 2,
          clips: {},
          textos: cambiados,
          subtitulos: lineas.map((s, i) => (i ? s : { ...s, texto: 'Otra línea' }))
        }
      })
    })
    assert.equal(r.status, 200, await r.text())

    // Lo que dibuja la plantilla con lo guardado.
    const guardado = JSON.parse(readFileSync(join(dir, 'public', 'edicion.json'), 'utf8'))
    const { clips } = conCapas(
      ed.clips as { id: string; f0: number; f1: number; html: string; pieza: string }[],
      guardado,
      ed.duracion
    )
    const html = (id: string) => clips.find((c) => c.id === id)?.html ?? ''
    assert.deepEqual(piezasDeTexto(html(titulo.id)), ['Una se hunde y la otra sube'])
    assert.deepEqual(piezasDeTexto(html(lineas[0].id)), ['Otra', 'línea'])
    const antes = rotulosDe(ed.clips.find((c: { id: string }) => c.id === capa.id).html)
    const ahora: Record<string, string> = rotulosDe(html(capa.id))
    assert.deepEqual(ahora, { ...antes, 'fila:cumbre': 'Villa <Nueva> & Cía.' }, 'solo cambia el suyo')

    // La fila sube de puesto con los años, y el nombre va con ella: se busca por la fila, no por el lugar.
    const de = (f: number) => {
      const q = ranking(carrera, f, ed.letra).filas.find((x) => x.id === 'cumbre')
      assert.ok(q)
      return {
        puesto: Number(q.puesto),
        y: q.y,
        dy: (q.nombre.y - q.barra.y) / q.h,
        nombre: new Map(Object.entries(ahora)).get(`fila:${q.id}`)
      }
    }
    const [al, fin] = [de(carrera.f0 + 40), de(carrera.f1 - 1)]
    assert.ok(al.puesto > 5 && fin.puesto === 1 && fin.y < al.y, `${al.puesto} → ${fin.puesto}`)
    for (let f = carrera.f0; f < carrera.f1; f += 3) {
      assert.equal(de(f).nombre, 'Villa <Nueva> & Cía.')
      assert.ok(Math.abs(de(f).dy - al.dy) < 0.01, 'a la misma distancia de su barra')
    }
  } finally {
    await p.cerrar()
    rmSync(trabajo, { recursive: true, force: true })
  }
})
