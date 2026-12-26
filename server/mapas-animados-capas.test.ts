import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import type { Card } from '../shared/types.ts'
import { conCapas, entradaDe, palabraEn, piezasDeTexto } from '../skills/mapas-animados/plantilla/src/edicion.ts'
import { conMaterial } from '../skills/mapas-animados/plantilla/src/material.ts'
import { json as responder } from './http.ts'
import { armar, leer, python, video } from './pruebas-mapas-animados/proyecto.ts'
import { recortes as apiRecortes } from './recortes.ts'
import type { Sessions } from './sessions.ts'

/*
 * Lo que el Editor cambia en un video de «Mapas animados» (issue 703): cada texto, cada nombre del mapa, los subtítulos, la
 * foto y las pistas del sonido; y cómo queda la carpeta al entregarla.
 */

const falta = spawnSync('ffprobe', ['-version']).error || spawnSync('ffmpeg', ['-version']).error ? 'sin FFmpeg' : false

async function editor(casa: string) {
  const app = mkdtempSync(join(tmpdir(), 'hermit-app-mapas-'))
  const cards = [{ id: 'mapas-animados', cwd: casa }] as unknown as Card[]
  const { api } = apiRecortes(
    app,
    () => cards,
    {} as Sessions,
    () => false,
    () => ''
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

type Fila = { id: string; capa?: string; texto: string; textos?: string[]; editable?: boolean }

test('mapas: el Editor trae cada texto, nombre, subtítulo, foto y sonido, y lo cambiado llega a la plantilla', {
  skip: falta
}, async () => {
  const v = video('vuelta')
  const p = await editor(dirname(v.dir))
  try {
    const { ed, golpes } = armar(v.dir, 'vertical')
    const foto = ed.clips.find((c) => c.hueco)
    assert.ok(foto?.hueco && golpes.length > 5)
    // El sonido, declarado como lo hace `hacer.py`: una pista por la voz, otra por la música y una por efecto.
    const pista = (id: string, src: string) => ({ id, src, desde: 0, hasta: 12, dur: 0.4, volumen: 1 })
    const sonido = {
      voz: pista('dec-voz', 'sonido/voz.wav'),
      musica: pista('dec-musica', 'sonido/musica.wav'),
      sfx: [pista('dec-sfx-0', 'sonido/marca.wav')]
    }
    const huecos = { [foto.hueco]: { tipo: 'foto', ref: 'x', fuente: '' } }
    for (const d of ['src', 'out', 'public/sonido']) mkdirSync(join(v.dir, d), { recursive: true })
    writeFileSync(join(v.dir, 'src', 'edicion.json'), JSON.stringify({ ...ed, sonido, huecos }))
    const negro = ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=108x192:r=30:d=2', '-pix_fmt', 'yuv420p']
    execFileSync('ffmpeg', [...negro, join(v.dir, 'out', 'mapas-prueba.mp4')])
    for (const s of ['voz', 'musica', 'marca'])
      execFileSync('ffmpeg', [
        ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=d=0.4'],
        join(v.dir, 'public', 'sonido', `${s}.wav`)
      ])

    const url = `${p.base}/api/recortes?proyecto=${encodeURIComponent(v.dir)}`
    const d = await (await fetch(url)).json()
    const filas = [...d.textos, ...d.subtitulos] as Fila[]
    const deVer = ed.clips.filter((c) => c.pieza !== 'adorno')
    assert.deepEqual(filas.map((f) => f.id).sort(), deVer.map((c) => c.id).sort())
    // Los nombres del mapa también: son capas como las demás.
    for (const c of deVer) assert.equal(!!filas.find((f) => f.id === c.id)?.editable, !!c.editable, c.id)
    const nombre = d.textos.find((t: Fila) => t.texto.includes('Guam')) as Fila
    const titulo = d.textos.find((t: Fila) => t.texto.includes('mundo') || t.texto.includes('Mundo')) as Fila
    assert.ok(nombre?.editable && titulo?.editable)
    for (const id of ['dec-voz', 'dec-musica', 'dec-sfx-0'])
      assert.ok(JSON.stringify(d).includes(`"${id}"`), `sin la pista ${id}`)

    const guarda = (t: Fila) => {
      if (t.id !== nombre.id) return t
      const textos = t.textos?.map((x) => (x.includes('Guam') ? 'Guaján' : x))
      return { ...t, texto: textos ? textos.join(' ') : 'Guaján', ...(textos ? { textos } : {}) }
    }
    const r = await fetch(`${p.base}/api/recortes`, {
      method: 'POST',
      body: JSON.stringify({
        proyecto: v.dir,
        recortes: {
          version: 2,
          clips: {},
          textos: d.textos.map(guarda),
          subtitulos: d.subtitulos.map((s: Fila, i: number) => (i ? s : { ...s, texto: 'Otra línea' }))
        }
      })
    })
    assert.equal(r.status, 200, await r.text())
    const { clips } = conCapas(ed.clips, JSON.parse(leer(v.dir, 'public/edicion.json')), ed.duracion)
    const html = (id: string) => clips.find((c) => c.id === id)?.html ?? ''
    assert.ok(piezasDeTexto(html(nombre.id)).includes('Guaján') && !html(nombre.id).includes('>Guam<'))
    // Sigue clavado en su isla.
    const ancla = (h: string) => /data-ancla="([^"]+)"/.exec(h)?.[1]
    assert.equal(ancla(html(nombre.id)), ancla(ed.clips.find((c) => c.id === nombre.id)?.html ?? ''))
    assert.deepEqual(piezasDeTexto(html(d.subtitulos[0].id)), ['Otra', 'línea'])
  } finally {
    await p.cerrar()
    v.borrar()
  }
})

test('mapas: la foto se cambia por la del usuario en su sitio, y nada más', () => {
  const v = video('vuelta')
  try {
    const { ed } = armar(v.dir, 'vertical')
    const foto = ed.clips.find((c) => c.hueco)
    assert.ok(foto?.hueco)
    const src = 'tuyo/medio-0123456789abcdef.jpg'
    const datos = { fps: ed.fps, clips: ed.clips, videos: [], huecos: { [foto.hueco]: { tipo: 'foto' } } }
    assert.equal(conMaterial(datos, {}).clips, ed.clips)
    const { clips } = conMaterial(datos, { material: { [foto.hueco]: { src, tipo: 'foto', x: 0.2, zoom: 2 } } })
    assert.deepEqual(
      clips.filter((c, i) => c !== ed.clips[i]).map((c) => c.id),
      [foto.id]
    )
    const suya = clips.find((c) => c.id === foto.id)?.html ?? ''
    assert.ok(suya.includes(` src="${src}"`) && suya.includes('object-view-box'))
  } finally {
    v.borrar()
  }
})

test('mapas: una capa entra contada desde su inicio, y el karaoke sigue a su línea: moverla no la deja a medias', () => {
  assert.deepEqual([entradaDe(0, 4, 10), entradaDe(14, 4, 10), entradaDe(99, 4, 10)], [0, 1, 1])
  const tramos: [number, number][] = [
    [0, 10],
    [10, 40]
  ]
  assert.deepEqual(
    [5, 15, 45].map((d) => palabraEn(d, tramos)),
    [0, 1, -1]
  )
})

test('mapas: el proyecto entregado queda limpio', () => {
  const casa = mkdtempSync(join(tmpdir(), 'hermit-mapas-'))
  try {
    const poner = (f: string) => {
      mkdirSync(dirname(join(casa, f)), { recursive: true })
      writeFileSync(join(casa, f), 'x')
    }
    const queda = [
      ...['FUENTES.md', 'capitulos.txt', 'fuentes/voz/voz.wav', 'guion.md', 'mapa.json', 'momentos.json'],
      ...['node_modules/remotion/algo.huella', 'out/mapas-x.mp4', 'portada.png', 'public/sonido.wav'],
      ...['revision/hoja.png', 'revision/transcripcion.json', 'src/edicion.json', 'src/geometria.json']
    ]
    const sobra = [
      ...['out/_mapas-x-video.mp4', 'out/_mapas-x.mp4', 'out/partes/001.mp4', 'out/tmp/remotion-1/a.js'],
      ...['revision/mezcla.wav', 'fuentes/voz/voz.huella']
    ]
    for (const f of [...queda, ...sobra]) poner(f)
    mkdirSync(join(casa, 'work'))
    python('import hacer\nhacer.limpiar(Path(sys.argv[1]))\nprint("[]")', casa)
    const hay = (readdirSync(casa, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
      .filter((f) => f.isFile())
      .map((f) =>
        join(f.parentPath, f.name)
          .slice(casa.length + 1)
          .replaceAll('\\', '/')
      )
    assert.deepEqual(hay.sort(), queda.sort())
    assert.ok(!existsSync(join(casa, 'work')) && !existsSync(join(casa, 'out', 'partes')))
  } finally {
    rmSync(casa, { recursive: true, force: true })
  }
})
