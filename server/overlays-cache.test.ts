// La caché de la capa de subtítulos y textos de «Exportar MP4» (Spec 21.B): `render.mjs` reutiliza `overlays.mov` si
// su clave (`skills/video-base/overlays/clave.mjs`) es la de ahora. Sin Remotion ni red: solo la clave.
import assert from 'node:assert/strict'
import { appendFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { claveOverlays, rutaClave, vigente } from '../skills/video-base/overlays/clave.mjs'

const OVERLAYS = join(import.meta.dirname, '..', 'skills', 'video-base', 'overlays')
const carpeta = mkdtempSync(join(tmpdir(), 'hermit-overlays-cache-'))
after(() => rmSync(carpeta, { recursive: true, force: true }))

const props = () => ({
  ancho: 1080,
  alto: 1920,
  fps: 30,
  duracion: 12.2,
  formato: 'vertical',
  subtitulos: [
    {
      id: 's1',
      inicio: 0.3,
      fin: 1.4,
      texto: 'the old clock',
      palabras: [
        { t: 'the', s: 0.3, e: 0.5 },
        { t: 'old', s: 0.5, e: 0.9 },
        { t: 'clock', s: 0.9, e: 1.4 }
      ]
    }
  ],
  subEstilo: { plantilla: 'karaoke', color: '#FFFFFF', acento: '#FFD400' },
  textos: [{ id: 't1', texto: 'Hola', desde: 1, hasta: 3, animacion: 'pop' }]
})

/** Un overlays.mov de mentira con la clave de `p`, como lo deja un render que acabó bien. */
function renderizado(p: unknown, raiz?: string): string {
  const mov = join(carpeta, `overlays-${Math.random().toString(36).slice(2)}.mov`)
  writeFileSync(mov, 'video')
  writeFileSync(rutaClave(mov), claveOverlays(p, raiz))
  return mov
}

test('sin cambios se reutiliza, aunque las claves del JSON vengan en otro orden', () => {
  const mov = renderizado(props())
  assert.equal(vigente(props(), mov), true)
  const { textos, subtitulos, ...resto } = props()
  assert.equal(vigente({ textos, ...resto, subtitulos }, mov), true)
})

test('un campo del estilo cambia la clave', () => {
  const mov = renderizado(props())
  const p = props()
  p.subEstilo.color = '#7FDBFF'
  assert.equal(vigente(p, mov), false)
})

test('la animación o uno de sus parámetros cambia la clave (Spec 22.C2)', () => {
  const mov = renderizado(props())
  const conAnim = (cambio: (p: ReturnType<typeof props>) => void) => {
    const p = props()
    cambio(p)
    return p
  }
  assert.equal(
    vigente(
      conAnim((p) => Object.assign(p.subEstilo, { animacion: 'zoom' })),
      mov
    ),
    false
  )
  assert.equal(
    vigente(
      conAnim((p) => Object.assign(p.textos[0], { anim: { dur: 0.3 } })),
      mov
    ),
    false
  )
  const zoom = renderizado(conAnim((p) => Object.assign(p.subEstilo, { animacion: 'zoom', anim: { escala: 1.2 } })))
  assert.equal(
    vigente(
      conAnim((p) => Object.assign(p.subEstilo, { animacion: 'zoom', anim: { escala: 1.25 } })),
      zoom
    ),
    false
  )
})

test('una palabra de un subtítulo cambia la clave', () => {
  const mov = renderizado(props())
  const p = props()
  p.subtitulos[0].palabras[1].t = 'new'
  assert.equal(vigente(p, mov), false)
})

test('un cambio en el código de los overlays cambia la clave', () => {
  const raiz = join(carpeta, 'overlays')
  for (const n of ['src', 'render.mjs', 'clave.mjs', 'package.json', 'remotion.config.ts'])
    cpSync(join(OVERLAYS, n), join(raiz, n), { recursive: true })
  const mov = renderizado(props(), raiz)
  assert.equal(vigente(props(), mov, raiz), true)
  appendFileSync(join(raiz, 'src', 'Video.tsx'), '\n// otro cuadro\n')
  assert.equal(vigente(props(), mov, raiz), false)
})

test('sin el video o sin su clave no hay nada que reutilizar', () => {
  const mov = renderizado(props())
  rmSync(rutaClave(mov))
  assert.equal(vigente(props(), mov), false)
  assert.equal(vigente(props(), join(carpeta, 'no-existe.mov')), false)
})
