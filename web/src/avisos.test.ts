import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { AvisoComunidad } from '../../shared/types.ts'
import { anuncioPorAvisar } from './avisos.ts'
import { textos } from './textos/index.ts'

afterEach(() => ponerIdioma('es-419'))

const aviso = (id: string, creado: string, extra: Partial<AvisoComunidad> = {}): AvisoComunidad => ({
  id,
  tipo: 'anuncio',
  de: { id: 'creador', nombre: 'luchodev' },
  publicacion: `p-${id}`,
  sobre: 'NUEVA ACTUALIZACION',
  creado,
  leido: false,
  ...extra
})

test('de varios anuncios sin leer se avisa solo del más nuevo', () => {
  const lista = [aviso('b', '2026-10-30T10:00:00.000Z'), aviso('a', '2026-10-29T10:00:00.000Z')]
  assert.equal(anuncioPorAvisar(lista, '')?.id, 'b')
})

test('lo que no es anuncio no avisa, aunque sea lo más nuevo', () => {
  const lista = [aviso('c', '2026-10-30T10:00:00.000Z', { tipo: 'comento' }), aviso('a', '2026-10-29T10:00:00.000Z')]
  assert.equal(anuncioPorAvisar(lista, '')?.id, 'a')
})

test('un anuncio ya avisado o ya leído no vuelve a avisar', () => {
  const lista = [aviso('b', '2026-10-30T10:00:00.000Z', { leido: true }), aviso('a', '2026-10-29T10:00:00.000Z')]
  assert.equal(anuncioPorAvisar(lista, '2026-10-29T10:00:00.000Z'), undefined)
})

test('la notificación de un lote dice cómo quedó, en cada idioma', () => {
  const quieto = (...n: [number, number, number]) => textos('marco').aviso.loteQuieto(...n)
  assert.equal(quieto(3, 0, 0), 'Ya no trabaja ninguno: los 3 terminaron o te esperan.')
  assert.equal(
    quieto(1, 1, 2),
    'Ya no trabaja ninguno: 1 terminó o te espera, 1 se detuvo con un error y 2 esperan a que sigas el lote.'
  )
  assert.equal(quieto(0, 2, 1), 'Ya no trabaja ninguno: 2 se detuvieron con un error y 1 espera a que sigas el lote.')
  ponerIdioma('en')
  assert.equal(quieto(3, 0, 0), 'None are working anymore: all 3 finished or are waiting for you.')
  assert.equal(
    quieto(1, 1, 2),
    'None are working anymore: 1 finished or is waiting for you, 1 stopped with an error, and 2 are waiting for you to resume the batch.'
  )
  assert.equal(
    quieto(0, 2, 1),
    'None are working anymore: 2 stopped with an error and 1 is waiting for you to resume the batch.'
  )
})
