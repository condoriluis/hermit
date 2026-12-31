import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Logo } from './Logos.tsx'

test('un logo con degradado dibujado dos veces lleva cada vez el suyo', () => {
  for (const de of ['python', 'gemini', 'antigravity']) {
    const html = renderToStaticMarkup(
      createElement('div', null, createElement(Logo, { de }), createElement(Logo, { de, chico: true }))
    )
    const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, 2, `${de}: ${ids}`)
    assert.deepEqual(
      [...html.matchAll(/fill="url\(#([^)]+)\)"/g)].map((m) => m[1]),
      ids,
      `${de}: cada dibujo usa su degradado`
    )
  }
})
