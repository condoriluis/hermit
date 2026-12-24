import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { moverBarra } from './barra-progreso.ts'

/** Lo que queda escrito en el estilo de la barra tras moverla. */
function escrito(segundo: number, total: number) {
  const barra = { style: {} as CSSStyleDeclaration }
  moverBarra(barra, segundo, total)
  return { ...barra.style }
}

test('la barra se mueve con transform, y con nada más', () => {
  assert.deepEqual(escrito(0, 8), { transform: 'scaleX(0)' })
  assert.deepEqual(escrito(4, 8), { transform: 'scaleX(0.5)' })
  assert.deepEqual(escrito(8, 8), { transform: 'scaleX(1)' })
})

test('un segundo fuera del video no saca la barra de su sitio', () => {
  assert.deepEqual(escrito(9, 8), { transform: 'scaleX(1)' })
  assert.deepEqual(escrito(-1, 8), { transform: 'scaleX(0)' })
})

test('sin video la barra queda vacía, y sin barra no pasa nada', () => {
  assert.deepEqual(escrito(0, 0), { transform: 'scaleX(0)' })
  assert.deepEqual(escrito(3, 0), { transform: 'scaleX(0)' })
  assert.doesNotThrow(() => moverBarra(null, 1, 8))
})

test('el monitor solo mueve la barra con moverBarra, y su regla sale de la izquierda', () => {
  const monitor = readFileSync(new URL('./RecortesClip.tsx', import.meta.url), 'utf8')
  assert.match(monitor, /<div ref=\{barra\} \/>/)
  assert.doesNotMatch(monitor, /barra\.current\??\.style/)
  assert.equal(monitor.match(/moverBarra\(barra\.current, /g)?.length, 6)

  const estilos = readFileSync(new URL('./Recortes.css', import.meta.url), 'utf8')
  const regla = estilos.match(/\.rec-progreso > div \{([^}]*)\}/)?.[1] ?? ''
  assert.match(regla, /width: 100%/)
  assert.match(regla, /transform: scaleX\(0\)/)
  assert.match(regla, /transform-origin: left/)
})
