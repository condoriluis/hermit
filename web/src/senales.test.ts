import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { AvisoRedes, CalendarioRed, EstadoRitmo } from '../../shared/types'
import { componentes } from './react-de-prueba'
import { emitir, escuchar } from './senales'

// Los avisos viajan por la ventana: aquí la hace un `EventTarget`.
const ventana = new EventTarget()
Object.assign(globalThis, {
  document: { body: null },
  addEventListener: ventana.addEventListener.bind(ventana),
  removeEventListener: ventana.removeEventListener.bind(ventana),
  dispatchEvent: ventana.dispatchEvent.bind(ventana)
})
for (const guardado of ['localStorage', 'sessionStorage'])
  Object.defineProperty(globalThis, guardado, { value: { getItem: () => null } })

test('quien escucha recibe lo que se emite, y al dejar de escuchar ya no', () => {
  const citas: string[] = []
  const hilos: unknown[] = []
  const dejarCita = escuchar('cita', (c) => citas.push(c))
  const dejarEtapas = escuchar('etapas', (id) => hilos.push(id))
  emitir('cita', 'uno')
  emitir('etapas', 'h1')
  emitir('etapas')
  assert.deepEqual(citas, ['uno'], 'cada aviso llega solo a los suyos')
  assert.deepEqual(hilos, ['h1', undefined], 'sin nada llega `undefined`, no `null`')
  dejarCita()
  emitir('cita', 'dos')
  emitir('etapas', 'h2')
  dejarEtapas()
  assert.deepEqual(citas, ['uno'])
  assert.deepEqual(hilos, ['h1', undefined, 'h2'], 'dejar uno no deja los demás')
})

test('se entiende con los eventos de la ventana de siempre, en los dos sentidos', () => {
  let veces = 0
  const dejar = escuchar('videos', () => veces++)
  dispatchEvent(new Event('hermit-videos'))
  assert.equal(veces, 1)
  dejar()

  const llegan: unknown[] = []
  const oir = (e: Event) => llegan.push((e as CustomEvent).detail)
  const nombres = ['hermit-recortes', 'hermit:cita', 'comunidad:abrir', 'hermit-envivo']
  for (const n of nombres) addEventListener(n, oir)
  const push = { type: 'recortes', proyecto: 'p', evento: 'timeline' } as const
  emitir('recortes', push)
  emitir('cita', 'uno')
  emitir('comunidad-abrir')
  emitir('envivo', null)
  for (const n of nombres) removeEventListener(n, oir)
  assert.deepEqual(llegan, [push, 'uno', undefined, null])
})

test('los avisos del Editor salen con su nombre de siempre y lo que llevaban', () => {
  const llegan: [string, unknown][] = []
  const oir = (e: Event) => llegan.push([e.type, (e as CustomEvent).detail])
  const nombres = ['hermit-edicion-viva', 'hermit-edicion', 'hermit-sub-eliminar', 'hermit-sub-duplicar']
  for (const n of nombres) addEventListener(n, oir)
  const viva = { sessionId: 's1', edicion: { escenas: {} } }
  emitir('edicion-viva', viva)
  emitir('edicion', 's1')
  emitir('sub-eliminar', 'sub-1')
  emitir('sub-duplicar', 'sub-2')
  for (const n of nombres) removeEventListener(n, oir)
  assert.deepEqual(llegan, [
    ['hermit-edicion-viva', viva],
    ['hermit-edicion', 's1'],
    ['hermit-sub-eliminar', 'sub-1'],
    ['hermit-sub-duplicar', 'sub-2']
  ])
  assert.equal(llegan[0][1], viva, 'la misma edición, no una copia')
})

test('un nombre o un dato equivocado no pasa el typecheck', () => {
  // No se llama: lo comprueba `npm run typecheck`, que falla si una de estas líneas deja de ser un error.
  void (() => {
    // @ts-expect-error: no existe
    emitir('vidoes')
    // @ts-expect-error: no existe
    escuchar('vidoes', () => {})
    // @ts-expect-error: `redes` siempre lleva su aviso
    emitir('redes')
    // @ts-expect-error: `redes-releer` no lleva nada
    emitir('redes-releer', AVISO)
    // @ts-expect-error: hay que decir de qué hilo es la edición
    emitir('edicion')
    // @ts-expect-error: una cita es texto
    emitir('cita', 1)
    // @ts-expect-error: lo que llega es texto
    escuchar('cita', (c: number) => c)
  })
})

test('en web/src, los avisos propios de la ventana pasan por senales.ts', () => {
  // Los que aún van a mano, que está cambiando la Spec 23. Al pasarlos, salen de aquí.
  const A_MANO = ['EstudioImagenes', 'MisImagenes']
  const carpeta = new URL('./', import.meta.url)
  const sueltos = readdirSync(carpeta, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && f !== 'senales.ts')
    .filter((f) => !A_MANO.includes(f.replace(/\.tsx$/, '')))
    .flatMap((f) => {
      const texto = readFileSync(new URL(f.replaceAll('\\', '/'), carpeta), 'utf8')
      // Un evento del navegador es una palabra en minúsculas («keydown»); un nombre con guion o dos puntos, o guardado en
      // una constante, es propio.
      const oye = /\b(?:add|remove)EventListener\(\s*(?!'[a-z]+')[^\s,]+/g
      const avisa = /\bnew (?:Custom)?Event\b(?!Source)/g
      return [...texto.matchAll(oye), ...texto.matchAll(avisa)].map((m) => `${f}: ${m[0]}`)
    })
  assert.deepEqual(sueltos, [], 'usa `emitir` y `escuchar` de senales.ts')
})

const AVISO: AvisoRedes = {
  fallos: [{ cardId: 'top', titulo: 'Top', n: 2 }],
  sinVideo: [{ red: 'instagram', estado: 'error', texto: '', tags: [], ruta: 'a.mp4', huella: 'h', t: 0 }],
  sinSesion: []
}
const RITMO: EstadoRitmo = {
  ritmo: { porDia: 1, cadaDias: 1, inicio: '2026-01-01', desde: '09:00', cadaMin: 60 },
  conectada: true,
  cambian: 3,
  fijas: 0
}

test('lo que falló en redes sigue a la vista cuando otra pantalla solo pide volver a leer', async (t) => {
  const pedidas: string[] = []
  const respuestas: Record<string, unknown> = {
    '/api/redes': [{ id: 'instagram', nombre: 'Instagram', cuenta: '@yo', ritmo: RITMO.ritmo, token: true }],
    '/api/redes/aviso': AVISO,
    '/api/redes/calendario': [
      { red: 'instagram', porDia: 1, dias: [], siguiente: '2026-01-02 09:00' }
    ] satisfies CalendarioRed[],
    '/api/redes/reacomodar': { ...RITMO, cambian: 0, movidas: 3 },
    '/api/youtube/ritmo': { ...RITMO, conectada: false }
  }
  t.mock.method(globalThis, 'fetch', async (ruta: string) => {
    pedidas.push(ruta)
    return Response.json(respuestas[ruta] ?? RITMO)
  })
  const { montar, jsx, AvisoRedes, RedesOpciones, Ritmos } = await componentes<{
    AvisoRedes: unknown
    RedesOpciones: unknown
    Ritmos: unknown
  }>(
    `export { AvisoRedes, RedesOpciones } from './Redes'
export { Ritmos } from './Ritmos'`,
    /^\.\/(Composer|GuiaFacebook|Logos|Navegador|avisos)$/
  )
  const barra = montar(jsx(AvisoRedes, { connected: true }))
  const opciones = montar(jsx(RedesOpciones, {}))
  const ritmos = montar(jsx(Ritmos, {}))
  t.after(() => {
    for (const p of [barra, opciones, ritmos]) p.quitar()
  })
  const pulsar = async (texto: string) => {
    const { nodos } = await ritmos.ver()
    const botones = nodos.filter((n) => n.type === 'button' && n.props.className === 'primary')
    const boton = botones.findLast((n) => JSON.stringify(n.props.children).includes(texto))
    assert.ok(boton, `está el botón «${texto}»`)
    boton.props.onClick?.()
  }
  assert.match((await barra.ver()).texto, /2 fallaron en redes · Top/)
  const antes = (await opciones.ver()).texto
  assert.match(antes, /a\.mp4Falló en Instagram/)

  // «Pasar al ritmo nuevo»: el botón y su confirmación. Al terminar avisa a las demás pantallas para que vuelvan a leer.
  await pulsar('Pasar al ritmo nuevo')
  const calendarios = () => pedidas.filter((r) => r === '/api/redes/calendario').length
  const leidos = calendarios()
  await pulsar('Pasar al ritmo nuevo')
  assert.match((await ritmos.ver()).texto, /3 publicaciones cambiaron de hora/)
  assert.ok(calendarios() > leidos, 'las que solo leen sí vuelven a leer')
  assert.match((await barra.ver()).texto, /2 fallaron en redes · Top/, 'el aviso de la barra lateral sigue')
  assert.equal((await opciones.ver()).texto, antes, 'y el de Opciones también')
})
