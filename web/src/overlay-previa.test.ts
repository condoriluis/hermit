import assert from 'node:assert/strict'
import { test } from 'node:test'
import { estadoDe } from '../../skills/video-base/overlays/src/estado.mjs'
import { letraSubtitulos, letraTextos, MEDIDAS_SUB } from '../../shared/subtitulos.ts'
import { animacionTexto, capaPrevia } from './overlay-previa.ts'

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
