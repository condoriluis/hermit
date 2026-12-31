import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import * as datos from '../skills/datos-animados/plantilla/src/edicion.ts'
import * as publicidad from '../skills/publicidad/plantilla/src/edicion.ts'
import * as explicativo from '../skills/video-explicativo/plantilla/src/edicion.ts'
import * as historia from '../skills/historia-real/plantilla/src/edicion.ts'
import * as base from '../skills/video-base/capas/edicion.ts'
import * as crimen from '../skills/video-crimen/plantilla/src/edicion.ts'
import * as politica from '../skills/video-politica/plantilla/src/edicion.ts'
import * as propio from '../skills/video-propio/plantilla/src/edicion.ts'
import * as relato from '../skills/video-reddit/plantilla/src/edicion.ts'
import * as top from '../skills/video-top/plantilla/src/edicion.ts'
import { rutaPython } from './medios.ts'
import { cabeEnSuCaja, huellaDeCapa, tamQueCabe } from '../shared/recortes.ts'

/*
 * Lo que se edita en las capas de los cinco estilos con capas editables (Spec 15, issue 186), con una sola regla: un
 * texto cambiado cabe en la caja que usó el director (`data-caja`: su ancho, la letra del estilo, lo que ocupa cada
 * carácter y los renglones que el estilo parte solo), sus saltos de línea se quedan, y la salida de una capa sigue a su
 * fin. La regla es pura y está igual en las cinco plantillas (`plantilla/src/edicion.ts`), en la de «Video con tu
 * material» (issue 366) y en la de `video-base/capas/`: este test lo comprueba.
 */

const RAIZ = join(import.meta.dirname, '..')
const CARPETAS = [
  'publicidad',
  'video-crimen',
  'video-top',
  'video-politica',
  'video-reddit',
  'video-propio',
  'historia-real',
  'datos-animados',
  'video-explicativo'
].map((s) => join(s, 'plantilla', 'src'))
// La que comparten los estilos que no llevan su copia: la pone `comunes()` de `plantilla.py`.
CARPETAS.push(join('video-base', 'capas'))
const ESTILOS = { publicidad, crimen, top, politica, relato, propio, historia, datos, explicativo, base }

const INICIO = '// ---- Lo común de las cinco plantillas con capas editables'
const FIN = '// ---- Fin de lo común'

test('las copias de la regla son la misma, letra por letra', () => {
  const comunes = CARPETAS.map((s) => {
    const fuente = readFileSync(join(RAIZ, 'skills', s, 'edicion.ts'), 'utf8')
    const i = fuente.indexOf(INICIO)
    const f = fuente.indexOf(FIN)
    assert.ok(i >= 0 && f > i, `${s}: sin las marcas de lo común`)
    return fuente.slice(i, f)
  })
  for (const [k, c] of comunes.entries()) assert.equal(c, comunes[0], `${CARPETAS[k]} difiere de ${CARPETAS[0]}`)
  // Lo común lleva lo de esta issue: la medida, los saltos y la salida.
  for (const nombre of ['tamQueCabe', 'cabeEnSuCaja', 'leerCaja', 'conCapas', 'esSalida', 'corrimiento'])
    assert.match(comunes[0], new RegExp(`export (const|function) ${nombre}\\b`))
})

type Capa = { id: string; f0: number; f1: number; html: string; pieza: string; editable?: boolean; z: number }
const capa = (id: string, f0: number, f1: number, html: string, pieza: string): Capa => ({
  id,
  f0,
  f1,
  html,
  pieza,
  z: 10,
  editable: true
})
const con = (c: Capa, cambio: Record<string, unknown>) => ({
  ...cambio,
  huella: huellaDeCapa(c.pieza, c.html, c.f0, c.f1)
})

// Un titular de una línea en 1000 px a 100 px de letra (0,5 em por carácter: caben 20), una tarjeta de dos renglones
// partidos a mano (como la del expediente, con `\n` y `pre-line`) y una línea de karaoke.
const TITULAR = capa(
  'c1',
  0,
  60,
  '<div id="t1" class="tit" style="top:9px;font-size:90px" data-caja="1000 100 0.5 1">CORTO Y CLARO</div>',
  'texto'
)
const TARJETA = capa(
  'c2',
  0,
  45,
  '<div class="fill"><div class="doc"><i></i><div class="quote" id="q0" style="font-size:54px" ' +
    'data-caja="950 54 0.6 6">11:42 PM\nMARTES</div></div></div>',
  'tarjeta'
)
const LINEA = capa(
  'c3',
  6,
  27,
  '<div class="k" style="font-size:76px;bottom:400px" data-caja="960 76 0.48 1">' +
    '<span class="w" id="w1">HOLA</span> <span class="w" id="w2">YA</span></div>',
  'subtitulo'
)
const CLIPS = [TITULAR, TARJETA, LINEA]
const letra = (html: string) => Number(/font-size:(\d+)px/.exec(html)?.[1])

for (const [nombre, m] of Object.entries(ESTILOS)) {
  test(`${nombre}: la letra que cabe: la del estilo si cabe, la justa si no, y nunca menos del 70 %`, () => {
    const caja = { ancho: 1000, tam: 100, em: 0.5, renglones: 1 }
    assert.equal(m.tamQueCabe('CORTO', caja), 100)
    assert.equal(m.cabeEnSuCaja('CORTO', caja), true)
    // 26 caracteres a 0,5 em en 1000 px: 76 px, lo justo (un pixel más ya no cabe).
    const justo = 'X'.repeat(26)
    assert.equal(m.tamQueCabe(justo, caja), 76)
    assert.equal(m.cabeEnSuCaja(justo, caja), true)
    // 40 caracteres pedirían 50 px: se queda en el mínimo legible, 70 px, y no cabe.
    const largo = 'X'.repeat(40)
    assert.equal(m.tamQueCabe(largo, caja), 70)
    assert.equal(m.cabeEnSuCaja(largo, caja), false)
    // El mínimo es el 70 % de la letra del estilo, redondeado hacia arriba: nunca por debajo.
    assert.equal(m.tamQueCabe('X'.repeat(80), { ...caja, tam: 55 }), 39)
    // Donde el estilo parte renglones, parte en palabras antes de achicar.
    const dos = { ...caja, renglones: 2 }
    assert.equal(m.tamQueCabe('AAAAAAAAA BBBBBBBBB CCCCCCCCC', dos), 100)
    assert.ok(m.tamQueCabe('AAAAAAAAA BBBBBBBBB CCCCCCCCC DDDDDDDDD EEEEE', dos) < 100)
    // Un salto escrito a mano es un renglón como cualquiera: no parte la letra a la mitad. Donde el estilo pone dos
    // renglones, dos caben con su letra; donde pone uno, no caben, y la letra se queda en el mínimo.
    assert.equal(m.tamQueCabe('UNO\nDOS', dos), 100)
    assert.equal(m.cabeEnSuCaja('UNO\nDOS', dos), true)
    assert.equal(m.tamQueCabe('UNO\nDOS', caja), 70)
    assert.equal(m.cabeEnSuCaja('UNO\nDOS', caja), false)
    assert.equal(m.tamQueCabe('UNO\nDOS', { ...caja, renglones: 6 }), 100)
    // Una palabra sola que no cabe en el ancho achica la letra aunque se puedan partir renglones.
    assert.equal(m.tamQueCabe('X'.repeat(30), dos), 70)
    assert.equal(m.cabeEnSuCaja('X'.repeat(30), dos), false)
  })

  test(`${nombre}: la regla de la plantilla y la del servidor dicen lo mismo`, () => {
    const textos = [
      'A',
      'CORTO Y CLARO',
      'X'.repeat(26),
      'X'.repeat(40),
      'UNO\nDOS',
      'UNO\nDOS\nTRES',
      'AAAAAAAAA BBBBBBBBB CCCCCCCCC DDDDDDDDD EEEEE',
      '¿QUÉ TE PASÓ AYER?\nYO TODAVÍA NO LO PUEDO CREER',
      'NADIE VOLVIÓ A VERLO NUNCA MÁS EN TODO EL PUEBLO'
    ]
    const cajas = [
      { ancho: 1000, tam: 100, em: 0.5, renglones: 1 },
      { ancho: 994, tam: 58, em: 0.48, renglones: 2 },
      { ancho: 950, tam: 54, em: 0.6, renglones: 22 },
      { ancho: 960, tam: 76, em: 0.48, renglones: 1 },
      { ancho: 300, tam: 22, em: 0.64, renglones: 1 }
    ]
    for (const t of textos)
      for (const c of cajas) {
        assert.equal(m.tamQueCabe(t, c), tamQueCabe(t, c), `${t} ${JSON.stringify(c)}`)
        assert.equal(m.cabeEnSuCaja(t, c), cabeEnSuCaja(t, c), `${t} ${JSON.stringify(c)}`)
      }
  })

  test(`${nombre}: la caja se lee del HTML, y una mala no se usa`, () => {
    assert.deepEqual(m.leerCaja('972 113 0.48 2'), { ancho: 972, tam: 113, em: 0.48, renglones: 2 })
    for (const mala of [undefined, '', '972 113', '0 10 0.5 1', '972 113 x 1', '972 -3 0.5 1', 5])
      assert.equal(m.leerCaja(mala), undefined, String(mala))
  })

  test(`${nombre}: un texto cambiado más largo achica su letra hasta caber; uno sin cambios queda igual`, () => {
    const largo = 'UN FRAUDE MUY CALCULADO YA'
    const { clips } = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { texto: largo }) } }, 60)
    const tam = letra(clips[0].html)
    assert.ok(tam < 90 && tam >= 70, `${tam}`)
    assert.ok([...largo].length * 0.5 * tam <= 1000)
    assert.ok([...largo].length * 0.5 * (tam + 1) > 1000)
    // Lo demás de su HTML no cambia.
    assert.equal(
      clips[0].html,
      TITULAR.html.replace('font-size:90px', `font-size:${tam}px`).replace('CORTO Y CLARO', largo)
    )
    // Las capas sin cambios son las mismas.
    assert.equal(clips[1], TARJETA)
    assert.equal(clips[2], LINEA)
    // Una capa movida sin cambiar su texto deja su letra como la dejó el director.
    const movida = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { f0: 10 }) } }, 60).clips[0]
    assert.equal(letra(movida.html), 90)
  })

  test(`${nombre}: un texto que no cabe ni en el mínimo se queda en él, recortado dentro de su caja`, () => {
    const largo = 'UN FRAUDE GIGANTE Y CALCULADO DESDE EL GOBIERNO'
    const c = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { texto: largo }) } }, 60).clips[0]
    assert.equal(letra(c.html), 70)
    assert.match(
      c.html,
      /^<div id="t1" class="tit" style="top:9px;font-size:70px;overflow:hidden;max-width:1000px;max-height:1lh;margin-inline:auto" data-caja="1000 100 0.5 1" data-no-cabe>/
    )
    // Uno que cabe no lleva la marca ni el recorte.
    const cabe = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { texto: 'YA' }) } }, 60).clips[0]
    assert.doesNotMatch(cabe.html, /data-no-cabe|overflow/)
    // En una tarjeta, solo el texto que no cabe; con dos renglones escritos donde el estilo pone seis, cabe.
    const t = m.conCapas(CLIPS, { capas: { c2: con(TARJETA, { textos: ['3:10 AM\nLUNES'] }) } }, 60).clips[1]
    assert.doesNotMatch(t.html, /data-no-cabe/)
  })

  test(`${nombre}: un texto más corto nunca pasa la letra del estilo`, () => {
    // El director la había achicado (90 de 100); corto, vuelve a la del estilo y no más.
    const { clips } = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { texto: 'YA' }) } }, 60)
    assert.equal(letra(clips[0].html), 100)
    // Una línea de karaoke más larga se achica entera, en el div que lleva su letra.
    const larga = m.conCapas(
      CLIPS,
      { capas: { c3: con(LINEA, { texto: 'HOLA YA MISMO TODOS LOS DIAS DEL AÑO' }) } },
      60
    ).clips[2]
    assert.ok(letra(larga.html) < 76)
    assert.match(larga.html, /^<div class="k" style="font-size:\d+px;bottom:400px" data-caja=/)
    const corta = m.conCapas(CLIPS, { capas: { c3: con(LINEA, { texto: 'OK' }) } }, 60).clips[2]
    assert.equal(letra(corta.html), 76)
  })

  test(`${nombre}: los saltos de una tarjeta se dibujan; en una línea de subtítulos, un salto es un espacio`, () => {
    const { clips } = m.conCapas(
      CLIPS,
      { capas: { c2: con(TARJETA, { textos: ['3:10 AM\nLUNES'] }), c3: con(LINEA, { texto: 'HOLA\nYA MISMO' }) } },
      60
    )
    assert.match(clips[1].html, /id="q0" style="font-size:54px" data-caja="950 54 0.6 6">3:10 AM<br>LUNES<\/div>/)
    assert.doesNotMatch(clips[2].html, /<br>|\n/)
    assert.deepEqual(m.piezasDeTexto(clips[2].html), ['HOLA', 'YA', 'MISMO'])
    // Un título de una pieza también guarda el salto que escribió el usuario.
    const dos = m.conCapas(CLIPS, { capas: { c1: con(TITULAR, { texto: 'CORTO\nY CLARO' }) } }, 60).clips[0]
    assert.match(dos.html, />CORTO<br>Y CLARO<\/div>$/)
    // Una línea sin la caja (un proyecto declarado antes) recibe el texto, sin medida nueva.
    const vieja = capa('c9', 0, 30, '<div style="font-size:40px">A</div>', 'texto')
    const r = m.conCapas([vieja], { capas: { c9: con(vieja, { texto: 'MUCHO MÁS LARGO QUE ANTES' }) } }, 60).clips[0]
    assert.equal(r.html, '<div style="font-size:40px">MUCHO MÁS LARGO QUE ANTES</div>')
  })

  test(`${nombre}: la salida de una capa sigue a su fin; lo demás, a su inicio`, () => {
    const r = m.conCapas(CLIPS, { capas: { c2: con(TARJETA, { f0: 5, f1: 60 }) } }, 60)
    assert.deepEqual([r.corridas, r.finales], [{ c2: 5 }, { c2: 15 }])
    assert.equal(m.corrimiento({ opacity: 0, duration: 0.3 }, 'c2', r), 15)
    assert.equal(m.corrimiento({ opacity: 1, startAt: { opacity: 0 } }, 'c2', r), 5)
    assert.equal(m.corrimiento({ className: 'w' }, 'c2', r), 5)
    assert.equal(m.corrimiento({ opacity: 0 }, 'c1', r), 0)
    assert.equal(m.esSalida({ opacity: 0 }), true)
    assert.equal(m.esSalida({ opacity: 1 }), false)
    assert.equal(m.esSalida(null), false)
  })
}

test('las huellas de las capas sin cambios son las de antes de la caja y los saltos', () => {
  // Calculadas antes de esta issue: un cambio guardado entonces sigue cayendo en su capa.
  const sinCaja = (html: string) => html.replace(/ data-caja="[^"]*"/, '')
  assert.equal(huellaDeCapa('texto', sinCaja(TITULAR.html).replace('CORTO Y CLARO', 'ÚLTIMA HORA'), 30, 60), 'b3a84af9')
  assert.equal(
    huellaDeCapa(
      'tarjeta',
      '<div class="cri-fill cri-card"><div class="cri-doc"><i></i><i></i><i></i><i></i><div class="cri-quote" id="q0" ' +
        'style="font-size:54px">11:42 PM\nMARTES</div></div></div>',
      0,
      45
    ),
    '0cb15446'
  )
  // La caja que escribe el director no cambia la huella: solo cuenta lo que se ve.
  for (const c of CLIPS) {
    assert.equal(huellaDeCapa(c.pieza, c.html, c.f0, c.f1), huellaDeCapa(c.pieza, sinCaja(c.html), c.f0, c.f1))
    for (const m of Object.values(ESTILOS))
      assert.equal(m.huellaDeCapa(c.pieza, c.html, c.f0, c.f1), huellaDeCapa(c.pieza, c.html, c.f0, c.f1))
  }
})

test('lo común de las capas llega al proyecto, y lo que el usuario tocó ahí no se pisa', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-comunes-'))
  try {
    mkdirSync(join(dir, 'src'))
    writeFileSync(join(dir, 'src', 'material.ts'), '// suyo')
    const orden = 'import sys; sys.path.insert(0, sys.argv[1]); from plantilla import comunes; comunes(sys.argv[2])'
    const scripts = join(RAIZ, 'skills', 'video-base', 'scripts')
    execFileSync(rutaPython(), ['-I', '-B', '-X', 'utf8', '-c', orden, scripts, dir])
    assert.deepEqual(readdirSync(join(dir, 'src')).sort(), ['capas.tsx', 'edicion.ts', 'material.ts'])
    assert.equal(readFileSync(join(dir, 'src', 'material.ts'), 'utf8'), '// suyo')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
