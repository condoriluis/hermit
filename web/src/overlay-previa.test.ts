import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { capaPrevia } from './overlay-previa.ts'

// La escala a la que Remotion maqueta el overlay antes de ampliarlo al cuadro (`ESCALA_REF` de su Video.tsx).
const remotion = readFileSync(new URL('../../skills/video-base/overlays/src/Video.tsx', import.meta.url), 'utf8')
const ESCALA_REMOTION = Number(remotion.match(/const ESCALA_REF = ([\d.]+)/)?.[1])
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

test('la capa es la que maqueta Remotion: px de video ÷ 2,5, ampliados con zoom', () => {
  assert.ok(ESCALA_REMOTION > 0)
  for (const [video, letra] of [
    [VERTICAL, 81],
    [{ ancho: 1280, alto: 720 }, 61],
    [{ ancho: 1440, alto: 2560 }, 108]
  ] as const) {
    for (const alto of [400, 653, 768, 1100]) {
      const c = capaPrevia(video, alto * (video.alto / 1920), letra)
      // Remotion: un lienzo de ancho/K × alto/K con la letra redondeada a px de ese lienzo (`Video.tsx`).
      assert.ok(Math.abs(c.ancho - video.ancho * ESCALA_REMOTION) < 1e-9)
      assert.ok(Math.abs(c.alto - video.alto * ESCALA_REMOTION) < 1e-9)
      // …ampliado con `zoom` a px de video, como Remotion: las medidas del CSS pesan lo mismo que en el MP4.
      assert.ok(Math.abs(c.zoom - 1 / ESCALA_REMOTION) < 1e-9)
      assert.equal(c.letraSub, Math.max(4, Math.round(letra * ESCALA_REMOTION)))
      assert.equal(c.letraTexto, Math.max(6, Math.round(letra * 0.9 * ESCALA_REMOTION)))
    }
  }
})
