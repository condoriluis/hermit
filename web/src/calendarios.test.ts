import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Idioma, ponerIdioma } from '../../shared/idioma.ts'
import { componentes, type Nodo } from './react-de-prueba.ts'

/** Los dos calendarios de «Mis videos», el de YouTube y el de las redes, montados con los mismos días. */
const ventana = new EventTarget()
Object.assign(globalThis, {
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})

const { montar, jsx, CalendarioYoutube, CalendarioRedes, enIdioma } = await componentes<{
  CalendarioYoutube: unknown
  CalendarioRedes: unknown
  enIdioma(i: Idioma): void
}>(
  `export { CalendarioYoutube } from './YoutubeCalendario'
export { CalendarioRedes } from './Redes'
export { ponerIdioma as enIdioma } from '../../shared/idioma'`,
  /^\.\/(Composer|Confirm|Navegador|avisos)$/
)

/** Lo que dice cada día, en su primer renglón. */
const dias = (nodos: Nodo[]) =>
  nodos
    .filter((n) => /^calendario-dia( |$)/.test(n.props.className ?? ''))
    .map((n) => (n.props.children as { props: { children: string } }[])[0].props.children)

test('un mismo día se llama igual en el calendario de YouTube y en el de las redes, en cada idioma', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T12:00') })
  t.after(() => ponerIdioma('es-419'))
  const cuando = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      cuenta: { id: 'c' },
      pendientes: 0,
      siguiente: '2026-12-25 12:00',
      publicaciones: cuando.map((dia) => ({ id: dia, titulo: dia, cuando: new Date(`${dia}T18:00`).toISOString() }))
    })
  )
  const marcas = {
    calendario: [
      {
        red: 'instagram',
        porDia: 1,
        siguiente: '2026-12-31 12:00',
        dias: cuando.map((dia) => ({ dia, videos: [{ cuando: `${dia} 18:00` }] }))
      }
    ]
  }
  for (const [idioma, dice] of [
    ['es-419', ['hoy', 'vie 25', 'sáb 26', 'dom 27', 'lun 28', 'mar 29', 'mié 30']],
    ['en', ['today', 'Fri 25', 'Sat 26', 'Sun 27', 'Mon 28', 'Tue 29', 'Wed 30']]
  ] as const) {
    enIdioma(idioma)
    const youtube = montar(jsx(CalendarioYoutube, {}))
    const redes = montar(jsx(CalendarioRedes, { marcas }))
    t.after(youtube.quitar)
    t.after(redes.quitar)
    assert.deepEqual(dias((await redes.ver()).nodos), dice, `las redes en ${idioma}`)
    assert.deepEqual(dias((await youtube.ver()).nodos), dice, `YouTube en ${idioma}`)
  }
})
