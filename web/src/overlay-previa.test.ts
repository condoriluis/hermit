import assert from 'node:assert/strict'
import { test } from 'node:test'
import { familiaFuenteTexto, PLANTILLAS_SUB } from '../../shared/recortes.ts'
import { estiloSub, letraEstilo, letraSubtitulos, letraTextos, MEDIDAS_SUB } from '../../shared/subtitulos.ts'
import { cssSub, cssTexto, estadoDe, estiloPiezaTexto } from '../../skills/video-base/overlays/src/estado.mjs'
import {
  activasDe,
  animSubDe,
  capaPrevia,
  cssSubPrevia,
  cssTextoPrevia,
  estadoSubAnim,
  estadoTexto,
  partesPieza,
  piezasSub,
  piezasTexto
} from './overlay-previa.ts'

const VERTICAL = { ancho: 1080, alto: 1920 }

test('la capa es la misma a cualquier tamaño del monitor: solo cambia la escala', () => {
  const chica = capaPrevia(VERTICAL, 576, 81) // monitor a escala 0,30
  const grande = capaPrevia(VERTICAL, 960, 81) // a escala 0,50
  const { escala: e1, ...lienzo1 } = chica
  const { escala: e2, ...lienzo2 } = grande
  assert.deepEqual(lienzo1, lienzo2)
  assert.ok(Math.abs(chica.alto * chica.zoom * e1 - 576) < 1e-9)
  assert.ok(Math.abs(grande.alto * grande.zoom * e2 - 960) < 1e-9)
})

test('la capa es el cuadro del video, sin ampliar, con la letra de la tabla (como Remotion)', () => {
  for (const [video, letra] of [
    [VERTICAL, 81],
    [{ ancho: 1280, alto: 720 }, 61],
    [{ ancho: 1440, alto: 2560 }, 108],
    [VERTICAL, 7]
  ] as const) {
    for (const alto of [400, 653, 768, 1100]) {
      const c = capaPrevia(video, alto * (video.alto / 1920), letra)
      assert.equal(c.ancho, video.ancho)
      assert.equal(c.alto, video.alto)
      assert.equal(c.zoom, 1)
      assert.equal(c.letraSub, letraSubtitulos(video, letra))
      assert.equal(c.letraTexto, letraTextos(video, letra))
    }
  }
})

test('un proyecto guardado sale con la letra de siempre (el lienzo a 0,4 del video, ampliado)', () => {
  // Antes: round(letra × 0,4) px de lienzo, ampliados × 2,5; los textos, round(letra × 0,9 × 0,4), con 4 y 6 px de
  // mínimo.
  for (const letra of [7, 40, 61, 74, 81, 92, 108, 120]) {
    const c = capaPrevia(VERTICAL, 768, letra)
    // La letra en px de video: la del lienzo por lo que lo amplía `zoom`.
    assert.equal(c.letraSub * c.zoom, Math.max(4, Math.round(letra * 0.4)) * 2.5)
    assert.equal(c.letraTexto * c.zoom, Math.max(6, Math.round(letra * 0.9 * 0.4)) * 2.5)
  }
})

test('un texto de antes se anima como antes: `slide` sube los mismos px de video', () => {
  // Sin `anim` (los textos de antes de 22.C2), `fade`, `pop` y `slide` siguen con sus números de siempre.
  const en = (animacion: string, t: number) => estadoTexto({ desde: 1, hasta: 3, animacion }, 1 + t)
  assert.equal(en('slide', 0)?.extraT, ` translateY(${MEDIDAS_SUB.subirSlide.toFixed(1)}px)`)
  assert.equal(en('pop', 0)?.extraT, ' scale(0.750)')
  assert.equal(en('pop', 0.08)?.extraT, ' scale(0.875)')
  assert.ok(Math.abs((en('fade', 0.11)?.op ?? 0) - 0.5) < 1e-9)
  assert.ok(Math.abs((en('pop', 0.06)?.op ?? 0) - 0.5) < 1e-9)
})

test('la previa y Remotion animan los textos y los subtítulos igual, cuadro a cuadro', () => {
  const sub = {
    inicio: 0.5,
    fin: 2.5,
    texto: '¿Qué pasó aquí?',
    palabras: [
      { t: '¿Qué', s: 0.5, e: 1.1 },
      { t: 'pasó', s: 1.1, e: 1.7 },
      { t: 'aquí?', s: 1.7, e: 2.5 }
    ]
  }
  const nitido = estiloSub({ plantilla: 'nitido' })
  for (const animacion of ['fade', 'pop', 'slide', 'zoom', 'palabras', 'maquina', 'ninguna', undefined]) {
    const anim = animacion === 'maquina' ? { cursor: true } : {}
    const texto = { desde: 1, hasta: 3, texto: 'Hola a todos', animacion, anim }
    const subEstilo = { plantilla: 'nitido', animacion, anim }
    for (let cuadro = 0; cuadro <= 95; cuadro++) {
      const t = cuadro / 30
      const remotion = estadoDe({ textos: [texto], subtitulos: [sub], estilo: nitido, subEstilo }, cuadro, 30)
      const previa = estadoTexto(texto, t)
      assert.deepEqual(remotion.textos[0] ?? null, previa ? { i: 0, ...previa } : null, `${animacion} ${cuadro}`)
      const an = estadoSubAnim(sub, t, nitido, animSubDe(subEstilo, nitido))
      assert.deepEqual(remotion.sub?.an ?? null, remotion.sub ? an : null, `${animacion} ${cuadro}`)
    }
  }
})

test('cada animación entra y sale: de nada (o de su pose) a quieta, y de vuelta', () => {
  const nitido = estiloSub({ plantilla: 'nitido' })
  const sub = { inicio: 1, fin: 3, texto: 'hola a todos' }
  const en = (animacion: string, t: number, anim = {}) =>
    estadoSubAnim(sub, t, nitido, animSubDe({ animacion, anim }, nitido))
  // Fundido: de 0 a 1 y de 1 a 0; en el medio, quieto.
  assert.equal(en('fade', 1)?.op, 0)
  assert.deepEqual(en('fade', 2), { op: 1, t: '' })
  assert.equal(en('fade', 3)?.op, 0)
  // Pop: de 0,80 con un rebote por encima de 1, y se asienta.
  assert.equal(en('pop', 1)?.t, ' scale(0.8)')
  const escalas = Array.from({ length: 19 }, (_, k) => en('pop', 1 + k / 100)?.t ?? '').map((x) =>
    Number(/scale\(([\d.]+)\)/.exec(x)?.[1] ?? 1)
  )
  assert.ok(Math.max(...escalas) > 1.05 && Math.max(...escalas) <= 1.06, `${escalas}`)
  assert.ok(Math.max(...escalas.map((_, k) => en('pop', 1 + k / 100, { rebote: 0 })?.op ?? 0)) <= 1)
  // Subir: entra desde 0,5 em más abajo; hacia abajo, desde arriba.
  assert.equal(en('slide', 1)?.t, ' translateY(0.5em)')
  assert.equal(en('slide', 1, { direccion: 'abajo', recorrido: 1 })?.t, ' translateY(-1em)')
  // Zoom suave: de su escala de partida a 1.
  assert.equal(en('zoom', 1, { escala: 1.3 })?.t, ' scale(1.3)')
  // Palabra a palabra: cada palabra a su tiempo, desde 0,3 em más abajo; las demás, ocultas.
  assert.deepEqual(en('palabras', 1)?.pal, [
    [0, 0.3],
    [0, 0.3],
    [0, 0.3]
  ])
  assert.deepEqual(en('palabras', 2)?.pal?.[0], [1, 0])
  // Máquina de escribir: 25 letras por segundo, por palabra en los subtítulos; con cursor, tras la última escrita.
  assert.deepEqual(en('maquina', 1.05, { cursor: true }), { op: 1, t: '', letras: [2, 0, 0], cursor: [0, 2] })
  assert.deepEqual(en('maquina', 1.05, { letras: 40 })?.letras, [3, 0, 0])
  // En los textos recorre la frase entera.
  assert.deepEqual(
    estadoTexto({ desde: 1, hasta: 3, texto: 'hola a todos', animacion: 'maquina', anim: {} }, 1.2)?.an,
    {
      letras: [6]
    }
  )
})

test('las piezas animadas: lo que aún no se escribió ocupa su sitio, y el cursor no ocupa nada', () => {
  const pieza = { t: 'hola', w: 0, o: 0 }
  assert.deepEqual(partesPieza(pieza, { letras: [2], cursor: [0, 2] }).partes, [
    { t: 'ho' },
    { t: '|', cursor: true },
    { t: 'la', oculta: true }
  ])
  assert.deepEqual(partesPieza(pieza, { letras: [0] }).partes, [{ t: 'hola', oculta: true }])
  assert.deepEqual(partesPieza(pieza, undefined), { estilo: undefined, partes: [{ t: 'hola' }] })
  // Una palabra partida en dos piezas: la segunda sabe cuántas letras van antes.
  assert.deepEqual(partesPieza({ t: 'la', w: 0, o: 2 }, { letras: [3] }).partes, [{ t: 'l' }, { t: 'a', oculta: true }])
  assert.deepEqual(partesPieza(pieza, { pal: [[0.5, 0.15]] }).estilo, {
    opacity: 0.5,
    position: 'relative',
    top: '0.15em'
  })
  // Los textos, palabra por palabra con sus espacios y saltos; en Máquina de escribir, la frase es una tanda.
  assert.deepEqual(piezasTexto({ desde: 0, hasta: 2, texto: 'Hola  a\ntodos ', animacion: 'maquina', anim: {} }), {
    piezas: [
      { t: 'Hola', antes: '', w: 0, o: 0 },
      { t: 'a', antes: '  ', w: 0, o: 4 },
      { t: 'todos', antes: '\n', w: 0, o: 5 }
    ],
    fin: ' '
  })
})

// --- Spec 22.C1: el CSS de los 8 estilos ------------------------------------------------------------------------------

test('la previa dibuja cada estilo con el mismo CSS que Remotion, en las mismas capas', () => {
  for (const p of PLANTILLAS_SUB) {
    const e = estiloSub({ plantilla: p.id })
    const letra = letraEstilo(VERTICAL, undefined, e)
    const previa = cssSubPrevia(e, letra)
    // Remotion pone la misma familia (`Video.tsx`): Inter en sus caras estáticas, otra fuente con su nombre.
    const familia = e.fuente === 'inter' ? 'Inter Sub' : (familiaFuenteTexto(e.fuente) ?? 'Inter Sub')
    const remotion = cssSub(e, letra, `'${familia}', sans-serif`)
    assert.deepEqual(previa.caja, remotion.caja, p.id)
    assert.equal(previa.capas.length, remotion.capas.length, p.id)
    previa.capas.forEach((c, i) => {
      assert.deepEqual(c.capa, remotion.capas[i].capa)
      assert.deepEqual(c.texto, remotion.capas[i].texto)
      for (const activa of [true, false]) assert.deepEqual(c.palabra(activa), remotion.capas[i].palabra(activa))
    })
    // El fondo (si lo hay) va debajo, sin letra; el texto, encima, con el trazo de su `em`.
    const texto = previa.capas.at(-1)
    assert.ok(texto)
    if (e.trazo > 0) assert.match(String(texto.capa.textShadow), new RegExp(`${+(e.trazo * letra).toFixed(2)}px 0px 0`))
    if (previa.capas.length === 2) assert.equal(previa.capas[0].capa.color, 'transparent')
    // Sin fuente sintética: la cara de su peso, en la misma fuente que quema el ASS.
    assert.equal(previa.caja.fontWeight, e.peso)
  }
  // Una a una, más grande: su `escala` va en la letra de la capa.
  const una = estiloSub({ plantilla: 'una-a-una' })
  assert.equal(capaPrevia(VERTICAL, 768, 81, una.escala).letraSub, letraEstilo(VERTICAL, 81, una))
  assert.ok(letraEstilo(VERTICAL, 81, una) > letraSubtitulos(VERTICAL, 81))
})

test('las piezas de la previa son las de Remotion, y Una a una muestra la última palabra que empezó', () => {
  const sub = {
    inicio: 0,
    fin: 3,
    texto: 'uno dos tres',
    palabras: [
      { t: 'uno', s: 0, e: 0.8 },
      { t: 'dos', s: 1, e: 1.8 },
      { t: 'tres', s: 2, e: 2.8 }
    ]
  }
  const nitido = estiloSub({ plantilla: 'nitido' })
  const una = estiloSub({ plantilla: 'una-a-una' })
  assert.deepEqual(activasDe(sub, 1.2, nitido), [1])
  assert.deepEqual(activasDe(sub, 0.9, nitido), [])
  // En el hueco entre palabras sigue la que sonó.
  assert.deepEqual(activasDe(sub, 0.9, una), [0])
  assert.deepEqual(activasDe(sub, 2.9, una), [2])
  assert.deepEqual(piezasSub(sub, [1], una), [{ t: 'dos', antes: '', activa: false, w: 0, o: 0 }])
  assert.deepEqual(
    piezasSub(sub, [1], nitido).map((p) => [p.antes, p.t, p.activa]),
    [
      ['', 'uno', false],
      [' ', 'dos', true],
      [' ', 'tres', false]
    ]
  )
  // Remotion firma el cuadro con la palabra que se ve: dos cuadros de la misma palabra, ya entrada su fundido, son el
  // mismo.
  const props = { subtitulos: [sub], estilo: una }
  assert.equal(JSON.stringify(estadoDe(props, 40, 30)), JSON.stringify(estadoDe(props, 50, 30)))
  assert.notEqual(JSON.stringify(estadoDe(props, 40, 30)), JSON.stringify(estadoDe(props, 66, 30)))
  // Una a una entra con un fundido en cada palabra (22.C2): al empezar «dos», de nada; sin escala ni recorrido.
  assert.deepEqual(estadoDe(props, 30, 30).sub?.an, { op: 0, t: '' })
})

test('la previa dibuja cada plantilla de texto con el CSS de Remotion, el de la tabla, y funde cada color (issue 219)', () => {
  for (const [plantilla, t] of Object.entries(MEDIDAS_SUB.plantillasTexto)) {
    const ov = { plantilla, texto: 'Hola' }
    const previa = cssTextoPrevia(ov, 72.5)
    assert.deepEqual(previa, cssTexto(ov, 72.5, "'Inter Sub', sans-serif"))
    assert.equal(previa.fontWeight, t.peso)
    assert.equal(previa.fontSize, '72.5px')
    assert.equal(previa.lineHeight, MEDIDAS_SUB.interlineadoTextos)
    assert.equal(previa.fontSynthesis, 'none')
    assert.equal(previa.boxSizing, 'border-box')
    assert.equal(previa.padding, `${t.rellenoY}px ${t.rellenoX}px`)
    assert.equal(previa.borderRadius, `${t.radio}px`)
    assert.equal(previa.border, t.borde ? `${t.borde}px solid ${t.bordeColor}` : 'none')
    assert.equal(previa.color, MEDIDAS_SUB.color)
    assert.match(String(previa.textShadow), new RegExp(`^0 ${t.sombraY}px ${t.sombraDifuso}px `))
    // Sin plantilla de fondo, ninguno; con su fondo propio, el suyo, opaco.
    if (!t.fondoOpacidad) assert.equal(previa.background, 'none')
    assert.equal(cssTextoPrevia({ ...ov, fondo: t.bordeColor }, 72.5).background, t.bordeColor)
    // Medio fundido: la opacidad va en cada color, no en el grupo (como libass, capa por capa).
    const medio = cssTextoPrevia(ov, 72.5, 0.5)
    assert.equal(medio.opacity, undefined)
    assert.equal(medio.color, `color-mix(in srgb, ${MEDIDAS_SUB.color} 50%, transparent)`)
    assert.match(String(medio.textShadow), new RegExp(`${t.sombraOpacidad * 50}%, transparent\\)$`))
  }
  // Otra fuente, con su familia; una plantilla desconocida, Título.
  assert.equal(cssTextoPrevia({ fuente: 'anton' }, 50).fontFamily, `'${familiaFuenteTexto('anton')}', sans-serif`)
  assert.deepEqual(cssTextoPrevia({ plantilla: 'otra' }, 50), cssTextoPrevia({ plantilla: 'titulo' }, 50))
  // Una palabra que se funde sola lleva su opacidad (por la del texto) en sus colores.
  const pieza = estiloPiezaTexto({ plantilla: 'pill' }, { opacity: 0.5, position: 'relative', top: '0.1em' }, 0.5)
  assert.equal(pieza?.opacity, undefined)
  assert.equal(pieza?.color, `color-mix(in srgb, ${MEDIDAS_SUB.color} 25%, transparent)`)
  assert.equal(pieza?.top, '0.1em')
})
