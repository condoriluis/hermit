import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import type { guardarEdiciones, useEdicion } from './edicion.ts'
import type { guardarAlCerrar } from './guardado.ts'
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
  }>(
    `export { useEdicion, guardarEdiciones } from './edicion'
     export { guardarAlCerrar } from './guardado'
     export const pagina = ${++paginas}`,
    /^\.\/Iconos$/
  )
  const paneles: Record<string, ReturnType<typeof useEdicion>> = {}
  const abrir = async (hilo: string) => {
    const pieza = m.montar(m.jsx(() => void (paneles[hilo] = m.useEdicion(hilo)), {}))
    t.after(() => pieza.quitar())
    await pieza.ver()
    await asentar()
    await pieza.ver()
  }
  await abrir('uno')
  await abrir('dos')
  return { ...m, disco, servidor, paneles }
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
