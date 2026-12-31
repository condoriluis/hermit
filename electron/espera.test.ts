import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { paginaDeEspera } from './espera.ts'

const leer = (url: string) => decodeURIComponent(url.slice(url.indexOf(',') + 1))

test('la espera dice que es la primera vez solo al estrenar una versión, en el idioma de la app', (t) => {
  t.after(() => ponerIdioma('es-419'))
  ponerIdioma('es-419')
  assert.match(leer(paginaDeEspera('es-419', true)), /Preparando Hermit.*primera vez/s)
  assert.doesNotMatch(leer(paginaDeEspera('es-419', false)), /primera vez/)
  ponerIdioma('en')
  assert.match(leer(paginaDeEspera('en', true)), /lang="en".*Getting Hermit ready.*first time/s)
})

test('la espera no trae nada de fuera ni programas', () => {
  const html = leer(paginaDeEspera('es-419', true))
  assert.doesNotMatch(html, /<script|https?:|url\(|infinite/)
})
