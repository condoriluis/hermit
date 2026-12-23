import assert from 'node:assert/strict'
import { test } from 'node:test'
import { familiaFuenteTexto, PLANTILLAS_SUB } from '../../shared/recortes.ts'
import { estiloSub, letraEstilo, letraSubtitulos, letraTextos, MEDIDAS_SUB } from '../../shared/subtitulos.ts'
import { cssSub, estadoDe } from '../../skills/video-base/overlays/src/estado.mjs'
import { activasDe, animacionTexto, capaPrevia, cssSubPrevia, piezasSub } from './overlay-previa.ts'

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

test('la previa y Remotion animan los textos igual: `slide` sube los mismos px de video', () => {
  assert.equal(animacionTexto('slide', 0, 2).transform, ` translateY(${MEDIDAS_SUB.subirSlide.toFixed(1)}px)`)
  for (const animacion of ['fade', 'pop', 'slide', undefined] as const)
    for (const cuadro of [30, 31, 33, 36, 40, 45, 88]) {
      const t = cuadro / 30
      const texto = { desde: 1, hasta: 3, animacion }
      const remotion = estadoDe({ textos: [texto] }, cuadro, 30).textos[0]
      const previa = animacionTexto(animacion, t - texto.desde, texto.hasta - t)
      assert.equal(previa.transform, remotion.extraT, `${animacion} en el cuadro ${cuadro}`)
      assert.ok(Math.abs(previa.opacidad - remotion.op) < 1e-9, `${animacion} en el cuadro ${cuadro}`)
    }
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
  assert.deepEqual(piezasSub(sub, [1], una), [{ t: 'dos', antes: '', activa: false }])
  assert.deepEqual(
    piezasSub(sub, [1], nitido).map((p) => [p.antes, p.t, p.activa]),
    [
      ['', 'uno', false],
      [' ', 'dos', true],
      [' ', 'tres', false]
    ]
  )
  // Remotion firma el cuadro con la palabra que se ve: dos cuadros de la misma palabra son el mismo.
  const props = { subtitulos: [sub], estilo: una }
  assert.equal(JSON.stringify(estadoDe(props, 33, 30)), JSON.stringify(estadoDe(props, 50, 30)))
  assert.notEqual(JSON.stringify(estadoDe(props, 33, 30)), JSON.stringify(estadoDe(props, 66, 30)))
})
