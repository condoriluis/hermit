import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import type { ponerIdioma } from '../../shared/idioma.ts'
import { en as EN } from '../../shared/textos/editor/en.ts'
import { es as ES } from '../../shared/textos/editor/es.ts'
import type { guardarEdiciones, useEdicion } from './edicion.ts'
import type { guardarAlCerrar } from './guardado.ts'
import type { InspectorVoz } from './PistaVoz.tsx'
import { componentes } from './react-de-prueba.ts'

/**
 * Los cambios a mano (`public/edicion.json`) al cerrar Hermit (issue 528). El servidor es de mentira; la hora la mueve el
 * test. Lo demás de `edicion.ts` se prueba en `api.test.ts`.
 */
const asentar = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r))
}

let paginas = 0
async function app(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const disco: Record<string, unknown> = {}
  const servidor = { mal: undefined as (() => Response | Promise<Response>) | undefined }
  const ventana = new EventTarget()
  Object.assign(globalThis, {
    window: globalThis,
    addEventListener: ventana.addEventListener.bind(ventana),
    removeEventListener: ventana.removeEventListener.bind(ventana),
    dispatchEvent: ventana.dispatchEvent.bind(ventana),
    fetch: async (url: string, init?: RequestInit) => {
      const hilo = url.split('/')[3]
      if (init?.method !== 'POST') return Response.json(disco[hilo] ?? {})
      if (servidor.mal) return servidor.mal()
      disco[hilo] = JSON.parse(String(init.body))
      return Response.json({ ok: true })
    }
  })
  const m = await componentes<{
    useEdicion: typeof useEdicion
    guardarEdiciones: typeof guardarEdiciones
    guardarAlCerrar: typeof guardarAlCerrar
    ponerIdioma: typeof ponerIdioma
  }>(
    `export { useEdicion, guardarEdiciones } from './edicion'
     export { guardarAlCerrar } from './guardado'
     export { ponerIdioma } from '../../shared/idioma'
     export const pagina = ${++paginas}`,
    /^\.\/Iconos$/
  )
  const paneles: Record<string, ReturnType<typeof useEdicion>> = {}
  const piezas: { ver(): Promise<unknown> }[] = []
  const abrir = async (hilo: string) => {
    const pieza = m.montar(m.jsx(() => void (paneles[hilo] = m.useEdicion(hilo)), {}))
    piezas.push(pieza)
    t.after(() => pieza.quitar())
    await pieza.ver()
    await asentar()
    await pieza.ver()
  }
  await abrir('uno')
  await abrir('dos')
  const ver = async () => {
    await asentar()
    for (const p of piezas) await p.ver()
  }
  return { ...m, disco, servidor, paneles, ver }
}
const conTamano = (tamano: number) => (e: object) => ({ ...e, subtitulos: { tamano } })

test('cerrar Hermit 100 ms después de un cambio a mano: queda escrito, en todos los hilos', async (t) => {
  const a = await app(t)
  a.paneles.uno.cambiar(conTamano(80))
  a.paneles.dos.cambiar(conTamano(90))
  t.mock.timers.tick(100)
  await asentar()
  assert.deepEqual(a.disco, {}, 'aún no tocaba guardarlo')
  assert.deepEqual(await a.guardarAlCerrar(), [])
  assert.deepEqual(a.disco, { uno: { subtitulos: { tamano: 80 } }, dos: { subtitulos: { tamano: 90 } } })
  assert.equal(await a.guardarEdiciones(), true, 'sin nada pendiente, ya está')
})

test('un cambio a mano que no se puede guardar al cerrar se dice, y al reintentar se guarda', async (t) => {
  const a = await app(t)
  const FALTA = ['Lo último que cambiaste a mano en los subtítulos o las escenas']
  a.servidor.mal = () => Response.json({ error: 'sin disco' }, { status: 500 })
  a.paneles.uno.cambiar(conTamano(80))
  assert.deepEqual(await a.guardarAlCerrar(), FALTA)
  // Un servidor colgado: a los 3 s ya se sabe.
  a.servidor.mal = () => new Promise(() => {})
  let dicho: string[] | undefined
  void a.guardarAlCerrar().then((f) => (dicho = f))
  await asentar()
  t.mock.timers.tick(2999)
  await asentar()
  assert.equal(dicho, undefined)
  t.mock.timers.tick(1)
  await asentar()
  assert.deepEqual(dicho, FALTA)
})

test('lo que el servidor no acepta se dice una vez: ya se quitó, y volver a cerrar no lo repite', async (t) => {
  const a = await app(t)
  a.servidor.mal = () => Response.json({ error: 'no vale' }, { status: 400 })
  a.paneles.uno.cambiar(conTamano(9999))
  assert.equal((await a.guardarAlCerrar()).length, 1)
  assert.deepEqual(await a.guardarAlCerrar(), [])
})

test('por qué no se guardó un cambio se dice en el idioma de la app, también si cambia con el aviso a la vista', async (t) => {
  const a = await app(t)
  const FRASES = Array.from({ length: 501 }, () => ({ palabras: [{ t: 'hola', s: 0, e: 1 }] }))
  a.servidor.mal = () => Response.json({ error: 'no vale' }, { status: 400 })
  a.paneles.uno.cambiar((e) => ({ ...e, subtitulos: { frases: FRASES } }) as typeof e)
  await a.guardarEdiciones()
  await a.ver()
  assert.equal(a.paneles.uno.error, 'Son 501 líneas y caben 500: junta algunas o importa menos.')
  a.ponerIdioma('en')
  await a.ver()
  assert.equal(a.paneles.uno.error, 'There are 501 lines and the limit is 500: merge some or import fewer.')
})

test('un error del servidor cambia de idioma si trae su clave, y si no la trae sale como llegó', async (t) => {
  for (const [cuerpo, es, en] of [
    [
      { error: 'Es demasiado grande: el límite es de 5 MB.', clave: 'base.demasiadoGrande', datos: ['5 MB'] },
      'Es demasiado grande: el límite es de 5 MB.',
      'That’s too large: the limit is 5 MB.'
    ],
    [{ error: 'sin disco' }, 'sin disco', 'sin disco']
  ] as const) {
    const a = await app(t)
    a.servidor.mal = () => Response.json(cuerpo, { status: 500 })
    a.paneles.uno.cambiar(conTamano(80))
    await a.guardarEdiciones()
    await a.ver()
    assert.equal(a.paneles.uno.error, es)
    a.ponerIdioma('en')
    await a.ver()
    assert.equal(a.paneles.uno.error, en)
    t.mock.timers.reset()
  }
})

test('por qué no vale una línea de voz se dice en el idioma de la app, también si cambia con el aviso a la vista', async (t) => {
  const m = await componentes<{ InspectorVoz: typeof InspectorVoz; ponerIdioma: typeof ponerIdioma }>(
    `export { InspectorVoz } from './PistaVoz'
     export { ponerIdioma } from '../../shared/idioma'
     export const pagina = ${++paginas}`,
    /^\.\/Iconos$/
  )
  const linea = { clip: 'esc-01', indice: 0, quien: 'Ana', texto: 'Hola', sinRegenerar: false }
  const cambios: unknown[] = []
  const pieza = m.montar(
    m.jsx(m.InspectorVoz, {
      linea,
      voces: { personajes: { Ana: 'voz-a' }, escenas: { 'esc-01': [{ quien: 'Ana', texto: 'Hola' }] } },
      conocidas: ['voz-a'],
      onCambiar: (v: unknown) => cambios.push(v),
      regen: { enCurso: null, error: '' },
      onRegenerar: () => {},
      exportando: false
    })
  )
  t.after(() => pieza.quitar())
  const campo = async () => (await pieza.ver()).nodos.find((n) => n.type === 'textarea')!.props
  const aviso = async () =>
    (await pieza.ver()).nodos.find((n) => n.props.className === 'voz-estado error')?.props.children
  const salir = async () => ((await campo()).onBlur as () => void)()
  ;(await campo()).onChange?.({ target: { value: '  ' } })
  m.ponerIdioma('en')
  await salir()
  const en = await aviso()
  assert.equal(en, EN.lineaVoz.vacia)
  m.ponerIdioma('es-419')
  assert.equal(await aviso(), ES.lineaVoz.vacia)
  assert.notEqual(en, ES.lineaVoz.vacia)
  assert.deepEqual(cambios, [], 'lo que no vale no se guarda')
})
