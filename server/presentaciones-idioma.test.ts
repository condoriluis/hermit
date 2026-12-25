import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { pythonDelSistema } from './medios.ts'

/**
 * El idioma de una presentación (`idioma` de `presentacion.json`): qué dicen de él los archivos exportados y qué palabras
 * fijas llevan. Se corre `exportar.py` entero, con PIL, pptx y fpdf de mentira, que apuntan lo que el script les pide; la
 * vista previa y `exportado.json` son los de verdad. Si está python-pptx, el `.pptx` también se hace de verdad.
 */
const script = join(import.meta.dirname, '..', 'skills', 'presentaciones', 'scripts', 'exportar.py')

/** Una presentación en inglés escrita a mano, con lo que pide la guía: titulares que dicen algo y cifras de Estados Unidos. */
const muestra = {
  idioma: 'en',
  titulo: 'A library that fits in a van',
  subtitulo: 'How Maple County took books to 1,240 homes',
  slides: [
    {
      tipo: 'portada',
      titulo: 'A library that fits in a van',
      subtitulo: 'How Maple County took books to 1,240 homes',
      notas: 'Thanks for coming. In ten minutes, I’ll show you how one van did the work of three branches.'
    },
    { tipo: 'seccion', titulo: 'Why the shelves stood still' },
    {
      tipo: 'contenido',
      titulo: 'Six in ten readers live too far away',
      subtitulo: 'The nearest branch is a 45-minute drive',
      puntos: [
        '62% live over 20 miles from a branch',
        'Yearly visits fell from 18,300 to 9,750',
        'A new branch would cost $2.4 million'
      ],
      notas: 'Pause on the first number. Most people in this room have a branch around the corner.'
    },
    {
      tipo: 'contenido',
      titulo: 'One van, 14 stops, every two weeks',
      subtitulo: 'The route since March 3, 2025',
      puntos: ['It carries 2,500 books and two laptops', 'Each stop lasts 90 minutes', 'Late fees are gone for good'],
      notas: 'Walk through a single stop, from parking to the last checkout.'
    },
    { tipo: 'cierre', titulo: 'Bring the van to your town', subtitulo: 'Pick a stop by June 30, 2026' }
  ]
}

const programa = [
  'import json, runpy, sys, types',
  'from unittest.mock import MagicMock',
  'for m in ["PIL", "pptx", "pptx.enum", "pptx.enum.shapes", "pptx.enum.text", "pptx.util", "pptx.dml", "pptx.dml.color", "fpdf"]:',
  '    sys.modules[m] = MagicMock()',
  'dibujo = sys.modules["PIL"].ImageDraw.Draw.return_value',
  'dibujo.textlength.return_value = 10',
  'pdf = sys.modules["fpdf"].FPDF.return_value',
  'try: runpy.run_path(sys.argv[1], run_name="__main__")',
  'finally:',
  '    def dichos(m, n, k): return [str(a) for c in m.mock_calls if c[0] == n for a in c[1][k:k + 1]]',
  '    json.dump({"portada": dichos(dibujo, "text", 1), "pdf": dichos(pdf, "multi_cell", 2), "lang": dichos(pdf, "set_lang", 0)}, open("apuntado.json", "w"))'
].join('\n')

function exportar(t: TestContext, datos: object, conPptx = false) {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-presentacion-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true, maxRetries: 5 }))
  writeFileSync(join(carpeta, 'presentacion.json'), JSON.stringify(datos))
  const correr = conPptx
    ? programa
        .replace(/for m in \[.*\]:/, 'for m in ["fpdf"]:')
        .replace('dibujo = sys.modules["PIL"].ImageDraw.Draw.return_value', 'dibujo = MagicMock()')
    : programa
  const r = spawnSync(pythonDelSistema(), ['-I', '-B', '-X', 'utf8', '-c', correr, script], {
    cwd: carpeta,
    encoding: 'utf8'
  })
  const leer = (n: string) => (existsSync(join(carpeta, n)) ? readFileSync(join(carpeta, n), 'utf8') : '')
  return {
    carpeta,
    estado: r.status,
    error: r.stderr,
    html: leer('vista-previa.html'),
    exportado: JSON.parse(leer('exportado.json') || 'null') as Record<string, unknown> | null,
    apuntado: JSON.parse(leer('apuntado.json')) as { portada: string[]; pdf: string[]; lang: string[] }
  }
}

test('una presentación en inglés lo dice en la vista previa, en el PDF y en exportado.json', (t) => {
  const r = exportar(t, muestra)
  assert.equal(r.estado, 0, r.error)
  assert.match(r.html, /<html lang="en">/)
  assert.deepEqual(r.apuntado.lang, ['en-US'])
  assert.equal(r.exportado?.idioma, 'en')
  assert.equal(r.apuntado.portada.at(-1), '5 slides')
})

test('las palabras que pone el exportador van en el idioma de la presentación', (t) => {
  const vacia = { slides: [{ tipo: 'portada' }, { tipo: 'cierre' }] }
  const en = exportar(t, { ...vacia, idioma: 'en' })
  assert.equal(en.estado, 0, en.error)
  assert.deepEqual(en.apuntado.portada, ['Presentation', '2 slides'])
  assert.deepEqual(en.apuntado.pdf, ['Presentation', 'Thank you'])
  assert.match(en.html, /<title>Presentation<\/title>.*>Thank you</s)
  assert.deepEqual(exportar(t, { idioma: 'en', slides: [{ tipo: 'portada' }] }).apuntado.portada.at(-1), '1 slide')

  const es = exportar(t, vacia)
  assert.equal(es.estado, 0, es.error)
  assert.deepEqual(es.apuntado, {
    portada: ['Presentación', '2 diapositivas'],
    pdf: ['Presentación', '¡Gracias!'],
    lang: []
  })
  assert.match(es.html, /<html lang="es">.*<title>Presentación<\/title>.*>¡Gracias!</s)
  assert.ok(!('idioma' in (es.exportado ?? {})))
  // Decir que es en español no cambia nada.
  const dicho = exportar(t, { ...vacia, idioma: 'es-419' })
  assert.deepEqual([dicho.html, dicho.exportado, dicho.apuntado], [es.html, es.exportado, es.apuntado])
})

test('sin la clave, como cualquier proyecto de antes, sale en español, y en inglés solo cambia lo que dice el idioma', (t) => {
  const { idioma: _, ...antes } = { ...muestra, autor: 'Maple County' }
  const es = exportar(t, antes)
  const en = exportar(t, { ...antes, idioma: 'en' })
  assert.equal(es.estado, 0, es.error)
  assert.deepEqual(es.apuntado, { ...en.apuntado, lang: [] })
  assert.equal(es.html, en.html.replace('<html lang="en">', '<html lang="es">'))
  assert.deepEqual({ idioma: 'en', ...es.exportado }, en.exportado)
})

test('en inglés no pasa una palabra fija en español, y no se escribe nada', (t) => {
  const cierre = (titulo: string) => ({
    ...muestra,
    slides: [...muestra.slides.slice(0, -1), { tipo: 'cierre', titulo }]
  })
  const punto = (p: string) => ({ ...muestra, slides: [{ titulo: 'Reading is back', puntos: [p] }] })
  for (const [datos, donde, palabra, bien] of [
    [cierre('¡Gracias!'), 'diapositiva 5, titulo', '¡Gracias!', 'la idea con que cierras'],
    [cierre('GRACIAS POR SU ATENCIÓN'), 'diapositiva 5, titulo', 'GRACIAS POR SU ATENCIÓN', 'la idea'],
    [{ ...muestra, titulo: 'Presentación' }, 'titulo', 'Presentación', 'Presentation'],
    [{ ...muestra, autor: '5 diapositivas' }, 'autor', '5 diapositivas', 'N slides'],
    [punto('Fuente: Maple County Library'), 'diapositiva 1, punto 1', 'Fuente: Maple County Library', 'Source: …']
  ] as const) {
    const r = exportar(t, datos)
    assert.equal(r.estado, 1, `pasó «${palabra}»`)
    assert.ok(r.error.includes(`${donde}: «${palabra}» -> ${bien}`), r.error)
    assert.ok(!r.html && !r.exportado)
    assert.equal(exportar(t, { ...datos, idioma: 'es-419' }).estado, 0)
  }
  // Un nombre en español dentro de una frase en inglés no es una palabra fija.
  for (const p of ['She wrote “Gracias a la vida” in 1966', 'La Fuente: a town of 900'])
    assert.equal(exportar(t, punto(p)).estado, 0, p)
  // Ni lo es un título que solo dice el tema.
  for (const titulo of ['Día de los Muertos', 'Gracias a la vida', 'Machu Picchu'])
    assert.equal(exportar(t, { ...muestra, titulo, slides: [{ tipo: 'portada', titulo }] }).estado, 0, titulo)
})

test('un idioma que el exportador no conoce se dice, y no sale en español sin avisar', (t) => {
  for (const idioma of ['inglés', 'fr', 7]) {
    const r = exportar(t, { ...muestra, idioma })
    assert.equal(r.estado, 1)
    assert.match(r.error, /"idioma".*"es-419".*"en"/)
  }
})

const hayPptx = spawnSync(pythonDelSistema(), ['-I', '-c', 'import pptx, PIL']).status === 0

test('el .pptx en inglés lleva su idioma en cada texto, también en las notas', {
  skip: !hayPptx && 'sin python-pptx'
}, (t) => {
  const partes = (datos: object) => {
    const r = exportar(t, datos, true)
    assert.equal(r.estado, 0, r.error)
    const s = spawnSync(
      pythonDelSistema(),
      [
        '-I',
        '-X',
        'utf8',
        '-c',
        'import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({n:z.read(n).decode() for n in z.namelist() if n.startswith(("ppt/slides/slide","ppt/notesSlides/notes")) or n=="docProps/core.xml"}))',
        join(r.carpeta, 'presentacion.pptx')
      ],
      { encoding: 'utf8' }
    )
    return JSON.parse(s.stdout) as Record<string, string>
  }
  const { 'docProps/core.xml': nucleo, ...textos } = partes(muestra)
  assert.match(nucleo, /<dc:language>en-US</)
  assert.equal(Object.keys(textos).length, 8, 'cinco diapositivas y tres con notas')
  for (const [n, xml] of Object.entries(textos))
    assert.equal(xml.match(/<a:rPr[^>]*lang="en-US"/g)?.length, xml.match(/<a:r>/g)?.length, n)

  const { idioma: _, ...sinIdioma } = muestra
  for (const [n, xml] of Object.entries(partes(sinIdioma))) assert.doesNotMatch(xml, /lang(uage)?[=>]/, n)
})
