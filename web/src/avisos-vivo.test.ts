import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { avisoVivo } from './avisos-vivo.ts'

test('los avisos del motor y los de la vista en vivo de una skill pasan como son', () => {
  const caja = { x: 0, y: 0.1, w: 0.5, h: 0.2 }
  const elemento = { tipo: 'texto', texto: 'Hola', componentes: ['Titulo'], caja, t: 1, clave: 'Titulo' }
  const tramo = { desde: 0, hasta: 2 }
  for (const aviso of [
    { vivo: 'listo', duracion: 4, fps: 30, ancho: 1080, alto: 1920 },
    { vivo: 'tiempo', t: 0, playing: true },
    { vivo: 'elegido', elemento },
    { vivo: 'elegido', elemento: null },
    { vivo: 'tecla', code: 'Space', shift: false },
    { vivo: 'error', mensaje: 'falló' },
    { vivo: 'piezas', piezas: [{ clave: 'A', componentes: ['A'], tipo: 'forma', texto: '', ...tramo }] },
    {
      vivo: 'escenas',
      escenas: [{ nombre: 'Uno', escena: 'E1', ...tramo }],
      audios: [{ src: '/api/sessions/a/vivo/public/voz.wav', recorte: 0, ...tramo }]
    }
  ])
    assert.deepEqual(avisoVivo(aviso), aviso)
  // La de una skill solo dice cuánto dura.
  assert.deepEqual(avisoVivo({ vivo: 'listo', duracion: 4 }), {
    vivo: 'listo',
    duracion: 4,
    fps: undefined,
    ancho: 0,
    alto: 0
  })
})

test('lo que no tiene la forma de un aviso no llega al monitor', () => {
  for (const x of [
    undefined,
    null,
    'ir',
    7,
    {},
    { vivo: 'otro' },
    { vivo: 'tiempo', t: '3' },
    { vivo: 'tecla', code: 'Delete' },
    { vivo: 'elegido', elemento: { texto: 'x' } }
  ])
    assert.equal(avisoVivo(x), undefined)
  // De una lista solo queda lo que sirve, y un texto que no lo es no se dibuja.
  assert.deepEqual(
    avisoVivo({ vivo: 'escenas', escenas: [null, 3, { nombre: { a: 1 }, desde: 0, hasta: 1 }], audios: 'x' }),
    {
      vivo: 'escenas',
      escenas: [{ nombre: '', desde: 0, hasta: 1, escena: undefined }],
      audios: []
    }
  )
})

test('los marcos de lo que hizo un agente llevan sandbox, con los permisos justos', () => {
  const sandbox = (archivo: string) =>
    [...readFileSync(new URL(archivo, import.meta.url), 'utf8').matchAll(/<iframe[\s\S]*?\/>/g)].map(
      (m) => /sandbox="([^"]*)"/.exec(m[0])?.[1]
    )
  assert.deepEqual(sandbox('./Etapas.tsx'), ['allow-popups allow-popups-to-escape-sandbox'])
  assert.deepEqual(sandbox('./EditorPortada.tsx'), ['allow-same-origin'])
  // Estos dos corren en su propia dirección (`shared/aparte.ts`), nunca en la de Hermit.
  assert.deepEqual(sandbox('./Monitor.tsx'), ['allow-scripts allow-same-origin'])
  assert.deepEqual(sandbox('./Visor3D.tsx'), ['allow-scripts allow-same-origin'])
})
