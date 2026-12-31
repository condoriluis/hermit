import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, type TestContext, test } from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import type { ActualizacionHermit, PreguntaCierre, RespuestaCierre } from '../shared/tipos/ventana.ts'
import { type Nodo, componentes } from '../web/src/react-de-prueba.ts'
import { crearCierre, LIMITES, type Respuesta, trabajosDe } from './cierre.ts'

/**
 * Cerrar Hermit (issue 528): qué pide cerrar (la X, Cmd+Q, el Dock, el sistema, una versión nueva) por cómo está (quieta,
 * trabajando, sin servidor, con la página colgada). La ventana, la página y el servidor son de mentira; la hora la mueve
 * el test.
 */
const nunca = <T>() => new Promise<T>(() => {})
const asentar = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r))
}
afterEach(() => ponerIdioma('es-419'))
const AGENTE = 'Hay un agente trabajando.'
const EXPORT = 'Se está exportando un video en el Editor.'

function ventana(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const m = {
    /** Lo que pasó, en orden. */
    pasos: [] as string[],
    servidor: true,
    pagina: true,
    sinAviso: false,
    trabajos: (async () => []) as () => Promise<string[]>,
    /** La página: qué hace al recibir una pregunta, y qué contesta al pedirle guardar (`undefined`: no contesta). */
    alPreguntar: (p: PreguntaCierre) => cierre.vista(p.id),
    faltan: [] as string[] | undefined,
    cierraServidor: (async () => {}) as () => Promise<unknown>,
    /** Lo que se eligió en el diálogo del sistema; sin nada, sigue abierto. */
    sistema: undefined as Respuesta | undefined,
    enPagina: null as PreguntaCierre | null,
    enSistema: undefined as Omit<PreguntaCierre, 'id'> | undefined,
    espera: undefined as 'acabar' | 'ti' | undefined
  }
  const cierre = crearCierre({
    conServidor: () => m.servidor,
    conPagina: () => m.pagina,
    sinAviso: () => m.sinAviso,
    callar: () => (m.sinAviso = true),
    trabajos: () => m.trabajos(),
    preguntar(p) {
      m.enPagina = p
      if (p) m.alPreguntar(p)
    },
    preguntarSistema(p) {
      m.enSistema = p
      return m.sistema ? Promise.resolve(m.sistema) : nunca()
    },
    guardar(id) {
      m.pasos.push('guarda')
      if (m.faltan) cierre.guardado(id, m.faltan)
    },
    cerrarServidor() {
      m.pasos.push('cierra el servidor')
      return m.cierraServidor()
    },
    cortar(colgado) {
      m.pasos.push(colgado ? 'corta lo colgado' : 'corta')
      m.servidor = false
    },
    esconder: () => m.pasos.push('esconde'),
    salir: (aLaFuerza) => m.pasos.push(aLaFuerza ? 'sale a la fuerza' : 'sale'),
    instalar: () => m.pasos.push('instala'),
    esperar: (e) => (m.espera = e)
  })
  return Object.assign(m, {
    cierre,
    sistemaDijo() {
      assert.ok(m.enSistema, 'el sistema no preguntó')
      return m.enSistema
    },
    async pedir() {
      const sigue = cierre.pedir()
      await asentar()
      return sigue
    },
    async contestar(r: Respuesta) {
      const p = m.enPagina
      assert.ok(p, 'no hay pregunta en la página')
      m.enPagina = null
      cierre.responder(p.id, r)
      await asentar()
    },
    async pasar(ms: number) {
      t.mock.timers.tick(ms)
      await asentar()
    }
  })
}
const CERRADA = ['guarda', 'esconde', 'cierra el servidor', 'corta', 'sale']
const PUESTA = ['guarda', 'cierra el servidor', 'corta', 'instala']

test('sin nada trabajando: la pregunta general, o directo con «No volver a mostrar»; antes se guarda lo último', async (t) => {
  const v = ventana(t)
  assert.equal(await v.pedir(), false, 'la ventana no se cierra todavía')
  assert.deepEqual(
    [v.enPagina?.titulo, v.enPagina?.texto, v.enPagina?.si, v.enPagina?.no, v.enPagina?.casilla],
    [
      '¿Cerrar Hermit?',
      'Se cierra por completo, sin quedarse de fondo. Ahora no hay nada trabajando.',
      'Cerrar Hermit',
      'Cancelar',
      true
    ]
  )
  await v.contestar({ si: false, sinAviso: true })
  assert.deepEqual([v.pasos, v.sinAviso, v.cierre.cerrando()], [[], false, false])
  await v.pedir()
  await v.contestar({ si: true, sinAviso: true })
  assert.deepEqual([v.pasos, v.sinAviso, v.cierre.cerrando()], [CERRADA, true, true])
  assert.equal(await v.pedir(), true, 'ya decidido, nada lo para')

  t.mock.timers.reset()
  const callada = ventana(t)
  callada.sinAviso = true
  await callada.pedir()
  assert.deepEqual([callada.enPagina, callada.pasos], [null, CERRADA])
})

test('con la app en inglés pregunta en inglés, con los mismos botones en el mismo orden', async (t) => {
  ponerIdioma('en')
  const v = ventana(t)
  v.trabajos = async () => ['An agent is working.']
  await v.pedir()
  assert.ok(v.enPagina)
  const { id, ...p } = v.enPagina
  assert.deepEqual(p, {
    titulo: 'Hermit is working',
    texto: 'If you close now, this will be interrupted:',
    lista: ['An agent is working.'],
    si: 'Close anyway',
    no: 'Wait'
  })
  await v.contestar({ si: false })
  assert.deepEqual([v.pasos, v.cierre.cerrando()], [[], false], '«Wait» no cierra')
  await v.pedir()
  await v.contestar({ si: true })
  assert.deepEqual(v.pasos, CERRADA)

  // Con la página colgada, el diálogo del sistema también, con lo que dice de ella.
  t.mock.timers.reset()
  const colgada = ventana(t)
  colgada.alPreguntar = () => {}
  await colgada.pedir()
  await colgada.pasar(LIMITES.pagina)
  assert.equal(colgada.enSistema?.titulo, 'Close Hermit?')
  assert.match(colgada.enSistema?.texto ?? '', /^The window isn’t responding: .+ It closes completely/)
})

test('trabajando: dice qué se corta, también con «No volver a mostrar»; «Esperar» no cambia nada', async (t) => {
  for (const sinAviso of [false, true]) {
    t.mock.timers.reset()
    const v = ventana(t)
    v.sinAviso = sinAviso
    v.trabajos = async () => [AGENTE, EXPORT]
    await v.pedir()
    const { id: _, ...p } = v.enPagina!
    assert.deepEqual(p, {
      titulo: 'Hermit está trabajando',
      texto: 'Si cierras ahora, se corta esto:',
      lista: [AGENTE, EXPORT],
      si: 'Cerrar de todos modos',
      no: 'Esperar'
    })
    await v.contestar({ si: false })
    await v.pasar(600_000)
    assert.deepEqual([v.pasos, v.sinAviso, v.cierre.cerrando(), v.enPagina], [[], sinAviso, false, null])
    await v.pedir()
    await v.contestar({ si: true })
    assert.deepEqual([v.pasos, v.sinAviso], [CERRADA, sinAviso])
  }
})

test('si algo empieza mientras se piensa una pregunta, se dice antes de cortarlo', async (t) => {
  const v = ventana(t)
  await v.pedir()
  v.trabajos = async () => [AGENTE]
  await v.contestar({ si: true })
  assert.deepEqual([v.enPagina?.lista, v.pasos], [[AGENTE], []])
  await v.contestar({ si: true })
  assert.deepEqual(v.pasos, CERRADA)

  // Igual con la de lo que falta guardar.
  t.mock.timers.reset()
  const otra = ventana(t)
  otra.sinAviso = true
  otra.faltan = ['Lo último de «mi video»']
  await otra.pedir()
  assert.equal(otra.enPagina?.titulo, 'Falta guardar un cambio')
  otra.trabajos = async () => [AGENTE]
  await otra.contestar({ si: true })
  assert.deepEqual([otra.enPagina?.lista, otra.pasos], [[AGENTE], ['guarda']])
  await otra.contestar({ si: true })
  assert.deepEqual(otra.pasos, CERRADA)
})

test('el servidor no contesta: se dice, y se puede cerrar igual aunque tampoco conteste al cerrarlo', async (t) => {
  for (const mal of [() => nunca<string[]>(), async () => Promise.reject(new Error('500'))]) {
    t.mock.timers.reset()
    const v = ventana(t)
    v.sinAviso = true
    v.trabajos = mal
    v.cierraServidor = nunca
    await v.pedir()
    await v.pasar(LIMITES.trabajo)
    assert.equal(v.enPagina?.titulo, 'Hermit no contesta')
    assert.equal(v.enPagina?.texto, 'No se puede saber si hay algo a medias. Si lo hay, se corta.')
    await v.contestar({ si: true })
    assert.deepEqual(v.pasos, ['guarda', 'esconde', 'cierra el servidor'])
    await v.pasar(LIMITES.servidor)
    assert.deepEqual(v.pasos, ['guarda', 'esconde', 'cierra el servidor', 'corta lo colgado', 'sale'])
  }
})

test('la página no contesta: sale el diálogo del sistema, dice lo que puede perderse y se cierra a la fuerza', async (t) => {
  const v = ventana(t)
  v.trabajos = async () => [EXPORT]
  v.alPreguntar = () => {}
  v.faltan = undefined
  await v.pedir()
  const { id } = v.enPagina!
  await v.pasar(LIMITES.pagina - 1)
  assert.equal(v.enSistema, undefined)
  v.sistema = { si: true }
  await v.pasar(1)
  assert.equal(v.enPagina, null, 'si despierta tarde, no enseña otra')
  assert.deepEqual(v.sistemaDijo().lista, [EXPORT])
  assert.match(v.sistemaDijo().texto, /^La ventana no contesta: puede perderse lo último que cambiaste\. Si cierras/)
  assert.deepEqual(v.pasos, ['esconde', 'cierra el servidor', 'corta', 'sale a la fuerza'])
  v.cierre.responder(id, { si: false })
  assert.equal(v.cierre.cerrando(), true)
})

test('la página se cuelga con la pregunta general callada: no se cierra sin decirlo, y se puede cerrar', async (t) => {
  const v = ventana(t)
  v.sinAviso = true
  v.faltan = undefined
  await v.pedir()
  await v.pasar(LIMITES.guardar)
  assert.deepEqual(
    [v.enSistema?.titulo, v.enSistema?.texto, v.enPagina],
    ['La ventana no contesta', 'Si sigues, puede perderse lo último que cambiaste.', null]
  )
  assert.deepEqual(v.pasos, ['guarda'])
})

test('la página contesta después del límite, o a una pregunta de antes: no cuenta', async (t) => {
  const v = ventana(t)
  v.alPreguntar = () => {}
  await v.pedir()
  const vieja = v.enPagina!.id
  await v.pasar(LIMITES.pagina)
  assert.ok(v.enSistema)
  v.cierre.vista(vieja)
  v.cierre.responder(vieja, { si: true })
  await v.pasar(600_000)
  assert.deepEqual([v.pasos, v.cierre.cerrando()], [[], false], 'manda el diálogo que se ve')

  t.mock.timers.reset()
  const otra = ventana(t)
  await otra.pedir()
  const primera = otra.enPagina!.id
  await otra.contestar({ si: false })
  await otra.pedir()
  otra.cierre.responder(primera, { si: true })
  otra.cierre.guardado(primera, [])
  await asentar()
  assert.deepEqual([otra.pasos, otra.enPagina?.titulo], [[], '¿Cerrar Hermit?'])
})

test('con la pregunta a la vista se piensa sin límite; otro clic en la X no abre otra, y si la página se colgó sale la del sistema', async (t) => {
  const v = ventana(t)
  const vistas: number[] = []
  v.alPreguntar = (p) => {
    vistas.push(p.id)
    v.cierre.vista(p.id)
  }
  await v.pedir()
  await v.pasar(3_600_000)
  assert.equal(v.enSistema, undefined)
  await v.pedir()
  await v.pasar(LIMITES.pagina)
  assert.deepEqual([vistas.length, vistas[0], v.enSistema], [2, vistas[1], undefined], 'la misma, otra vez')
  v.alPreguntar = () => {}
  await v.pedir()
  await v.pasar(LIMITES.pagina)
  assert.ok(v.enSistema)
  // Con la del sistema abierta, más clics no hacen nada.
  assert.equal(await v.pedir(), false)
  assert.deepEqual(v.pasos, [])
})

test('otro clic en la X mientras se le pregunta al servidor no pregunta dos veces', async (t) => {
  const v = ventana(t)
  let contestar = (_: string[]) => {}
  let veces = 0
  v.trabajos = () => {
    veces++
    return new Promise((ok) => (contestar = ok))
  }
  await v.pedir()
  await v.pedir()
  contestar([AGENTE])
  await asentar()
  assert.deepEqual([veces, v.enPagina?.lista], [1, [AGENTE]])
})

test('lo que no se pudo guardar se dice y no se cierra; se puede cerrar de todos modos', async (t) => {
  const v = ventana(t)
  v.sinAviso = true
  v.faltan = ['Lo último de «mi video»']
  await v.pedir()
  const { id: _, ...p } = v.enPagina!
  assert.deepEqual(p, {
    titulo: 'Falta guardar un cambio',
    texto: 'No se pudo guardar. Si sigues, se pierde esto:',
    lista: ['Lo último de «mi video»'],
    si: 'Cerrar de todos modos',
    no: 'Esperar'
  })
  await v.contestar({ si: false })
  assert.deepEqual([v.pasos, v.cierre.cerrando()], [['guarda'], false])
  await v.pedir()
  await v.contestar({ si: true })
  assert.deepEqual(v.pasos, ['guarda', ...CERRADA])
})

test('sin servidor propio se cierra sin preguntar ni detener nada; sin página, pregunta el sistema', async (t) => {
  const v = ventana(t)
  v.servidor = false
  assert.equal(await v.pedir(), true)
  assert.deepEqual([v.pasos, v.enPagina], [[], null])

  t.mock.timers.reset()
  const sola = ventana(t)
  sola.pagina = false
  sola.sistema = { si: true, sinAviso: true }
  await sola.pedir()
  assert.equal(sola.enSistema?.texto, 'Se cierra por completo, sin quedarse de fondo. Ahora no hay nada trabajando.')
  assert.deepEqual([sola.pasos, sola.sinAviso], [['esconde', 'cierra el servidor', 'corta', 'sale'], true])
})

test('el equipo se apaga: no se pregunta ni se espera nada, tampoco si ya se estaba preguntando', async (t) => {
  const v = ventana(t)
  v.trabajos = async () => [EXPORT]
  v.faltan = undefined
  v.cierre.apagar()
  assert.deepEqual(v.pasos, ['guarda'], 'la página guarda lo que alcance')
  assert.equal(await v.pedir(), true)
  // Otra app lo canceló: pasado un rato, se vuelve a preguntar.
  await v.pasar(LIMITES.apagado)
  assert.equal(await v.pedir(), false)
  v.cierre.apagar()
  assert.deepEqual(v.pasos, ['guarda', 'guarda', 'corta', 'sale'])
  await v.pasar(600_000)
  assert.equal(v.pasos.length, 4)
})

test('una versión bajada con todo quieto se pone sin preguntar', async (t) => {
  const v = ventana(t)
  await v.cierre.lista()
  assert.deepEqual([v.pasos, v.espera, v.enPagina], [PUESTA, undefined, null])
})

test('si algo empezó mientras bajaba, la versión espera sin cortarlo, y se pone al acabar', async (t) => {
  const v = ventana(t)
  v.trabajos = async () => [AGENTE]
  await v.cierre.lista()
  assert.equal(v.espera, 'acabar')
  for (let i = 0; i < 20; i++) await v.pasar(LIMITES.vuelta)
  assert.deepEqual([v.pasos, v.enPagina, v.enSistema], [[], null, undefined])
  // Un hueco entre un video de un lote y el siguiente no es haber acabado.
  v.trabajos = async () => []
  await v.pasar(LIMITES.vuelta)
  v.trabajos = async () => [AGENTE]
  await v.pasar(LIMITES.vuelta)
  assert.deepEqual(v.pasos, [])
  // Un servidor que no contesta tampoco.
  v.trabajos = async () => Promise.reject(new Error('500'))
  for (let i = 0; i < 4; i++) await v.pasar(LIMITES.vuelta)
  assert.deepEqual(v.pasos, [])
  v.trabajos = async () => []
  await v.pasar(LIMITES.vuelta)
  assert.deepEqual(v.pasos, [])
  await v.pasar(LIMITES.vuelta)
  assert.deepEqual([v.pasos, v.espera], [PUESTA, undefined])
})

test('«Poner ahora» con algo trabajando lo dice antes; «Esperar» la deja esperando', async (t) => {
  const v = ventana(t)
  v.trabajos = async () => [EXPORT]
  await v.cierre.lista()
  void v.cierre.ponerYa()
  await asentar()
  const { id: _, ...p } = v.enPagina!
  assert.deepEqual(p, {
    titulo: 'Hermit está trabajando',
    texto: 'Si pones ahora la versión nueva, se corta esto:',
    lista: [EXPORT],
    si: 'Ponerla de todos modos',
    no: 'Esperar'
  })
  await v.contestar({ si: false })
  assert.deepEqual([v.pasos, v.espera], [[], 'acabar'])
  void v.cierre.ponerYa()
  await asentar()
  await v.contestar({ si: true })
  assert.deepEqual(v.pasos, PUESTA)
})

test('la versión nueva no se pone si falta guardar algo: lo dice una vez y espera a «Poner ahora»', async (t) => {
  const v = ventana(t)
  v.faltan = ['Lo último de «mi video»']
  void v.cierre.lista()
  await asentar()
  assert.equal(v.enPagina?.titulo, 'Falta guardar un cambio')
  await v.contestar({ si: false })
  assert.equal(v.espera, 'ti')
  await v.pasar(600_000)
  assert.deepEqual([v.pasos, v.enPagina], [['guarda'], null])
  v.faltan = []
  void v.cierre.ponerYa()
  await asentar()
  assert.deepEqual(v.pasos, ['guarda', ...PUESTA])
})

test('la versión acaba de bajar con la pregunta de cerrar a la vista: no la quita, y cerrar sigue siendo cerrar', async (t) => {
  const v = ventana(t)
  await v.pedir()
  void v.cierre.lista()
  for (let i = 0; i < 5; i++) await v.pasar(LIMITES.vuelta)
  assert.deepEqual([v.enPagina?.titulo, v.pasos, v.espera], ['¿Cerrar Hermit?', [], 'acabar'])
  await v.contestar({ si: true })
  await v.pasar(600_000)
  assert.deepEqual(v.pasos, CERRADA)
})

test('lo que trabaja lo dice el servidor; si no hay nadie escuchando, nada; si contesta mal, no se sabe', async () => {
  let contesta: [number, string] = [200, JSON.stringify({ trabajos: [AGENTE] })]
  const servidor: Server = createServer((_q, r) => void r.writeHead(contesta[0]).end(contesta[1]))
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  assert.deepEqual(await trabajosDe(url), [AGENTE])
  for (const mala of [
    [500, '{"error":"x"}'],
    [200, '<html>'],
    [200, '{}']
  ] as [number, string][]) {
    contesta = mala
    await assert.rejects(trabajosDe(url))
  }
  servidor.closeAllConnections()
  await new Promise((ok) => servidor.close(ok))
  assert.deepEqual(await trabajosDe(url), [])
})

/** El diálogo y el header de verdad, con el puente que les da la ventana. */
async function pagina(t: TestContext) {
  const dichas: RespuestaCierre[] = []
  let oir = (_: PreguntaCierre | null) => {}
  let guardar = (_: number) => {}
  const estado = { a: { actual: '1', nueva: '2' } as ActualizacionHermit, puestas: 0, trabajos: [EXPORT] }
  const hermit = {
    actualizacion: async () => estado.a,
    actualizar: async () => {
      estado.puestas++
      return estado.a
    },
    ventana: {
      oirCierre: (f: typeof oir) => {
        oir = f
        return () => {}
      },
      oirGuardar: (f: typeof guardar) => {
        guardar = f
        return () => {}
      },
      responderCierre: (r: RespuestaCierre) => void dichas.push(r)
    }
  }
  const almacen = new Map<string, string>()
  Object.assign(globalThis, {
    window: globalThis,
    hermit,
    HTMLElement: globalThis.HTMLElement ?? class {},
    localStorage: {
      getItem: (k: string) => almacen.get(k) ?? null,
      setItem: (k: string, x: string) => void almacen.set(k, x),
      removeItem: (k: string) => void almacen.delete(k)
    },
    fetch: async () => Response.json({ trabajos: estado.trabajos })
  })
  globalThis.document ??= { activeElement: null } as unknown as Document
  const m = await componentes<{ CerrarHermit: unknown; ActualizarHermit: unknown }>(
    `export { CerrarHermit } from './CerrarHermit'
     export { ActualizarHermit } from './Actualizar'`,
    /^\.\/(Iconos|capas)$/
  )
  const montar = (c: unknown) => {
    const pieza = m.montar(m.jsx(c, {}))
    t.after(() => pieza.quitar())
    return async () => {
      await pieza.ver()
      await asentar()
      return pieza.ver()
    }
  }
  return {
    dichas,
    estado,
    preguntar: (p: PreguntaCierre | null) => oir(p),
    guardar: (id: number) => guardar(id),
    cerrar: montar(m.CerrarHermit),
    header: montar(m.ActualizarHermit)
  }
}
const boton = (nodos: Nodo[], texto: string) => {
  const b = nodos.find((n) => n.type === 'button' && JSON.stringify(n.props.children).includes(texto))
  assert.ok(b, `no está el botón «${texto}»`)
  return b.props
}

test('la página enseña la pregunta con sus palabras, avisa que la enseña y contesta; guarda aunque no haya diálogo', async (t) => {
  const { cerrar, preguntar, guardar, dichas } = await pagina(t)
  guardar(7)
  await asentar()
  assert.deepEqual(dichas, [{ id: 7, faltan: [] }])
  dichas.length = 0
  assert.equal((await cerrar()).texto, '')
  const p = {
    id: 1,
    titulo: 'Hermit está trabajando',
    texto: 'Se corta:',
    lista: [EXPORT],
    si: 'Cerrar',
    no: 'Esperar'
  }
  preguntar(p)
  let v = await cerrar()
  for (const x of [p.titulo, p.texto, EXPORT, 'Cerrar', 'Esperar']) assert.ok(v.texto.includes(x), x)
  assert.doesNotMatch(v.texto, /No volver a mostrar/, 'eso solo calla la general')
  assert.deepEqual(dichas, [{ id: 1, vista: true }])
  preguntar({ ...p })
  await cerrar()
  assert.equal(dichas.length, 2, 'otro clic en la X: sigue ahí')
  boton(v.nodos, 'Esperar').onClick?.()
  assert.deepEqual(dichas.at(-1), { id: 1, si: false, sinAviso: false })
  assert.equal((await cerrar()).texto, '')

  preguntar({ id: 2, titulo: '¿Cerrar Hermit?', texto: '', si: 'Cerrar Hermit', no: 'Cancelar', casilla: true })
  v = await cerrar()
  v.nodos.find((n) => n.props.type === 'checkbox')?.props.onChange?.({ target: { checked: true } } as never)
  v = await cerrar()
  boton(v.nodos, 'Cerrar Hermit').onClick?.()
  assert.deepEqual(dichas.at(-1), { id: 2, si: true, sinAviso: true })
  preguntar(p)
  await cerrar()
  preguntar(null)
  assert.equal((await cerrar()).texto, '', 'ya pregunta el sistema')
})

test('el header: antes de bajar dice qué trabaja, y una versión lista espera con «Poner ahora»', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const { header, estado } = await pagina(t)
  let v = await header()
  boton(v.nodos, 'Nueva versión').onClick?.()
  v = await header()
  assert.match(v.texto, /puedes seguir trabajando/)
  assert.match(v.texto, /No se corta nada\. Antes de cerrarse, espera a que acabe esto:/)
  assert.ok(v.texto.includes(EXPORT))
  assert.doesNotMatch(v.texto, /se detiene lo que esté haciendo/)
  estado.a = { ...estado.a, avance: 1, espera: 'acabar' }
  boton(v.nodos, 'Actualizar').onClick?.()
  v = await header()
  assert.match(v.texto, /Lista: se pone al acabar/)
  boton(v.nodos, 'Poner ahora').onClick?.()
  assert.equal(estado.puestas, 2)
  estado.a = { ...estado.a, espera: undefined }
  t.mock.timers.tick(1000)
  assert.match((await header()).texto, /Poniendo la versión nueva…/)
})
