import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import { tiempo } from './Equipo.tsx'
import { textos } from './textos/index.ts'

afterEach(() => ponerIdioma('es-419'))

test('lo que tarda nunca dice 60 minutos: se redondea una vez, a minutos', () => {
  for (const idioma of ['es-419', 'en'] as const) {
    ponerIdioma(idioma)
    const t = textos('opciones').equipo
    for (const [s, dice] of [
      [40, t.segundos(40)],
      [180, t.minutos(3)],
      [3540, t.minutos(59)],
      [3580, t.horas(1)],
      [3600, t.horas(1)],
      [7180, t.horas(2)],
      [7800, t.horasYMinutos(2, 10)],
      [26 * 3600 + 3590, t.horas(27)]
    ] as const)
      assert.equal(tiempo(t, s), dice, `${s} s en ${idioma}`)
  }
})
