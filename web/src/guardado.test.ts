import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import type { SnapshotEdicion } from '../../shared/editor-clips.ts'
import type { ponerIdioma } from '../../shared/idioma.ts'
import type { guardarAlCerrar } from './guardado.ts'
import type { DatosRecortes, useRecortes } from './recortes-datos.ts'
import { componentes } from './react-de-prueba.ts'
import type { ToastItem } from './Toast.tsx'

/**
 * Lo que se edita en la línea de tiempo no se pierde al irse del Editor (issue 507): cada salida (otro hilo, recargar,
 * cerrar la ventana) con cada estado del guardado. El servidor es de mentira, con su huella y su 409; la hora la mueve el
 * test.
 */
type Rec = ReturnType<typeof useRecortes>
type Pedido = {
  sesion: string
  proyecto?: string
  huella?: string
  recortes: { audios: { en: number }[]; textos: { id: string }[] }
  voces?: { v: number }
}
type Contesta = Response | Error | undefined

const almacen = new Map<string, string>()
/** La ventana de cada prueba: lo que oía la de antes no cuenta. */
let ventana = new EventTarget()
Object.assign(globalThis, {
  window: globalThis,
  location: { hash: '' },
  localStorage: {
    getItem: (k: string) => almacen.get(k) ?? null,
    setItem: (k: string, v: string) => void almacen.set(k, v),
    removeItem: (k: string) => void almacen.delete(k)
  },
  addEventListener: (tipo: string, f: () => void) => ventana.addEventListener(tipo, f),
  removeEventListener: (tipo: string, f: () => void) => ventana.removeEventListener(tipo, f),
  dispatchEvent: (e: Event) => ventana.dispatchEvent(e)
})

const espera = setImmediate
const asentar = async () => {
  for (let i = 0; i < 30; i++) await new Promise((r) => espera(r))
}
const audio = (en: number) => ({ id: 'a', src: 'a.mp3', en })
const poner = (en: number) => (p: SnapshotEdicion) => ({ ...p, audios: [audio(en)] }) as unknown as SnapshotEdicion

let paginas = 0
/** Una página recién cargada, sin nada en memoria: dos hilos, cada uno con su proyecto, que se abren de a uno. */
async function app(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  almacen.clear()
  ventana = new EventTarget()
  const m = await componentes<{
    useRecortes: typeof useRecortes
    guardarAlCerrar: typeof guardarAlCerrar
    ponerIdioma: typeof ponerIdioma
    toast: {
      agregar(tipo: string, titulo: string, o?: { descripcion?: string; duracion?: number }): string
      quitar(id: string): void
    }
  }>(
    `export { useRecortes } from './recortes-datos'
     export { guardarAlCerrar } from './guardado'
     export { toast } from './Toast'
     export { ponerIdioma } from '../../shared/idioma'
     export const pagina = ${++paginas}`,
    /^\.\/Iconos$/
  )
  const disco: Record<string, DatosRecortes & { escrituras: number }> = {}
  for (const s of ['uno', 'dos'])
    disco[s] = {
      proyecto: `/videos/mi ${s}`,
      modo: 'clips',
      clips: [{ nombre: 'esc-01', ruta: `/videos/mi ${s}/clips/esc-01.mp4`, duracion: 4, mtime: 1, audio: true }],
      estado: { estado: 'nada' },
      audios: [],
      huella: `${s}-0`,
      escrituras: 0
    } as unknown as DatosRecortes & { escrituras: number }
  /** Lo que se ve de los avisos: los que hay ahora. */
  const avisos: Pick<ToastItem, 'id' | 'tipo' | 'titulo' | 'descripcion' | 'duracion'>[] = []
  m.toast.agregar = (tipo, titulo, o) => {
    const id = `${avisos.length}-${titulo}`
    avisos.push({ id, tipo: tipo as ToastItem['tipo'], titulo, ...o })
    return id
  }
  m.toast.quitar = (id) => {
    const i = avisos.findIndex((a) => a.id === id)
    if (i >= 0) avisos.splice(i, 1)
  }
  const enviados: (Pedido & { url: string; keepalive?: boolean })[] = []
  const servidor = {
    /** Lo que contesta antes de escribir, si no es lo de siempre; `tras`, después de escribir. */
    antes: undefined as ((p: Pedido, url: string) => Contesta | Promise<Contesta>) | undefined,
    tras: undefined as ((p: Pedido, url: string) => Contesta | Promise<Contesta>) | undefined
  }
  const escribir = (sesion: string, cambio: object) => {
    const d = disco[sesion]
    d.escrituras++
    disco[sesion] = { ...d, ...cambio, huella: `${sesion}-${d.escrituras}` } as (typeof disco)[string]
    return disco[sesion].huella
  }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') {
      const q = new URLSearchParams(url.split('?')[1])
      return Response.json(disco[q.get('sesion') ?? q.get('proyecto') ?? ''])
    }
    const p = JSON.parse(String(init.body)) as Pedido
    enviados.push({ ...p, url, keepalive: init.keepalive })
    const dicho = await servidor.antes?.(p, url)
    if (dicho instanceof Error) throw dicho
    if (dicho) return dicho
    const quien = p.sesion ?? p.proyecto
    if (p.huella !== disco[quien].huella)
      return Response.json({ error: 'cambió', huella: disco[quien].huella }, { status: 409 })
    const { audios, textos } = p.recortes ?? {}
    const huella = escribir(quien, url.endsWith('/voz') ? { voces: p.voces } : { audios, textos })
    const luego = await servidor.tras?.(p, url)
    if (luego instanceof Error) throw luego
    return luego ?? Response.json({ ok: true, huella })
  }) as unknown as typeof fetch

  let rec: Rec | undefined
  let montada: { ver(): Promise<unknown>; quitar(): void } | undefined
  const irse = () => {
    montada?.quitar()
    montada = undefined
  }
  const ver = async () => {
    await montada?.ver()
    await asentar()
    await montada?.ver()
  }
  /** Abre un hilo, como un clic en la barra: el Editor del que se veía se quita en el acto. */
  const abrir = (sesion: string) => {
    irse()
    const donde = { sesion }
    montada = m.montar(
      m.jsx(() => {
        rec = m.useRecortes(donde)
      }, {})
    )
    return ver()
  }
  t.after(irse)
  return {
    abrir,
    irse,
    ver,
    disco,
    servidor,
    enviados,
    avisos,
    escribir,
    guardarAlCerrar: m.guardarAlCerrar,
    ponerIdioma: m.ponerIdioma,
    rec: () => {
      assert.ok(rec)
      return rec
    },
    pasar: async (ms: number) => {
      t.mock.timers.tick(ms)
      await ver()
    },
    /** Lo que guardó cada pedido: de quién y qué. */
    mandado: () => enviados.map((e) => [e.sesion, e.recortes?.audios[0]?.en]),
    en: (sesion: string) => disco[sesion].audios?.[0]?.en
  }
}
/** Un guardado que contesta cuando el test dice. */
function lento(s: { antes?: unknown }) {
  const abiertos: ((r?: Contesta) => void)[] = []
  s.antes = () => new Promise<Contesta>((r) => abiertos.push(r))
  return async (r?: Contesta) => {
    abiertos.shift()?.(r)
    await asentar()
  }
}
const sinRed = () => new TypeError('Failed to fetch')
const sinDisco = () => Response.json({ error: 'sin disco' }, { status: 500 })

test('irse antes de los 750 ms guarda lo último, una vez y en su hilo', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.rec().mutar(poner(1))
  await a.ver()
  a.rec().mutar(poner(2))
  await a.abrir('dos')
  await a.pasar(5000)
  assert.deepEqual(a.mandado(), [['uno', 2]])
  assert.deepEqual([a.en('uno'), a.en('dos')], [2, undefined])
  assert.deepEqual(a.avisos, [])
  await a.abrir('uno')
  assert.equal(a.rec().audios[0].en, 2)
})

test('irse sin nada pendiente, o tras deshacerlo, no guarda nada', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  await a.abrir('dos')
  a.rec().mutar(poner(1))
  a.rec().undo()
  await a.abrir('uno')
  a.irse()
  await a.pasar(5000)
  assert.deepEqual(a.enviados, [])
})

test('irse durante un guardado: lo que ya iba no va otra vez, y lo cambiado después va detrás', async (t) => {
  for (const otro of [false, true]) {
    t.mock.timers.reset()
    const a = await app(t)
    await a.abrir('uno')
    const contestar = lento(a.servidor)
    a.rec().mutar(poner(1))
    await a.ver()
    await a.pasar(750)
    assert.deepEqual(a.mandado(), [['uno', 1]])
    if (otro) a.rec().mutar(poner(2))
    await a.abrir('dos')
    assert.equal(a.enviados.length, 1, 'uno a la vez')
    await contestar()
    await contestar()
    assert.deepEqual(
      a.mandado(),
      otro
        ? [
            ['uno', 1],
            ['uno', 2]
          ]
        : [['uno', 1]]
    )
    assert.equal(a.en('uno'), otro ? 2 : 1)
    assert.deepEqual(a.avisos, [])
  }
})

test('irse durante un guardado tras deshacerlo deja lo deshecho, no lo que iba', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  const contestar = lento(a.servidor)
  a.rec().mutar(poner(1))
  await a.ver()
  await a.pasar(750)
  a.rec().undo()
  a.irse()
  await contestar()
  await contestar()
  assert.equal(a.disco.uno.audios?.length, 0)
})

test('irse tras un guardado que falló lo intenta otra vez; si no puede, dice de qué video es y lo recupera al volver', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.servidor.antes = sinDisco
  a.rec().mutar(poner(3))
  await a.ver()
  await a.pasar(750)
  assert.equal(a.rec().estadoGuardado, 'error')
  await a.abrir('dos')
  assert.equal(a.avisos.length, 1)
  assert.match(`${a.avisos[0].titulo}`, /mi uno/)
  assert.match(`${a.avisos[0].descripcion}`, /sin disco/)
  assert.equal(a.avisos[0].duracion, 0, 'se queda hasta que se vea')
  // Sigue sin poderse: al volver está lo que se dejó, sin el aviso, y se puede deshacer.
  await a.abrir('uno')
  assert.equal(a.rec().audios[0].en, 3)
  assert.deepEqual([a.rec().estadoGuardado, a.rec().errorGuardado, a.avisos.length], ['error', 'sin disco', 0])
  assert.equal(a.rec().canUndo, true)
  // Y otra vez fuera, con el servidor ya bien.
  a.servidor.antes = undefined
  a.enviados.length = 0
  await a.abrir('dos')
  assert.deepEqual(a.mandado(), [['uno', 3]])
  assert.deepEqual([a.en('uno'), a.avisos], [3, []])
})

test('lo que no se pudo guardar al irse va solo cuando vuelve el servidor, y el aviso se quita', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.servidor.antes = sinRed
  a.rec().mutar(poner(3))
  await a.abrir('dos')
  assert.deepEqual(
    a.avisos.map((x) => x.tipo),
    ['error']
  )
  a.servidor.antes = undefined
  // App lo avisa al reconectar, sin hilo; con uno, es otra cosa.
  dispatchEvent(new CustomEvent('hermit-etapas', { detail: 'uno' }))
  await a.ver()
  assert.equal(a.en('uno'), undefined)
  dispatchEvent(new Event('hermit-etapas'))
  await a.ver()
  assert.equal(a.en('uno'), 3)
  assert.deepEqual(
    a.avisos.map((x) => x.tipo),
    ['success']
  )
  a.enviados.length = 0
  dispatchEvent(new Event('hermit-etapas'))
  await a.ver()
  assert.deepEqual(a.enviados, [])
})

test('si su hilo, su carpeta o ese video ya no existen, se dice una vez, sin prometer nada, y se olvida', async (t) => {
  // Lo que contesta el servidor al guardar (`server/recortes.ts`): sin el hilo o su carpeta, 403; sin ese video, 404.
  const sinHilo = () => Response.json({ error: 'Ese hilo no tiene clips para recortar.' }, { status: 403 })
  const sinVideo = () => Response.json({ error: 'Este proyecto no tiene un video «uno».' }, { status: 404 })
  for (const [antes, noEsta] of [
    [sinHilo, sinHilo],
    [sinVideo, sinVideo],
    [sinRed, sinHilo]
  ]) {
    t.mock.timers.reset()
    const a = await app(t)
    await a.abrir('uno')
    a.servidor.antes = antes
    a.rec().mutar(poner(3))
    await a.abrir('dos')
    // Si antes solo faltaba el servidor, su aviso prometía otro intento: el nuevo lo sustituye.
    a.servidor.antes = noEsta
    dispatchEvent(new Event('hermit-etapas'))
    await a.ver()
    assert.equal(a.avisos.length, 1)
    assert.match(a.avisos[0].titulo, /mi uno/)
    assert.match(`${a.avisos[0].descripcion}`, /ya no existe/)
    assert.doesNotMatch(`${a.avisos[0].descripcion}`, /No se ha perdido|se intentará/)
    // Olvidada: ni al reconectar ni al cerrar se manda otra vez.
    a.enviados.length = 0
    dispatchEvent(new Event('hermit-etapas'))
    dispatchEvent(new Event('pagehide'))
    await a.ver()
    assert.deepEqual([a.enviados.length, a.avisos.length], [0, 1])
  }
})

test('solo se guarda la edición que se ve: abrir y cerrar hilos no va dejando otras', async (t) => {
  // Las ediciones que siguen en algún `Set`: lo que se añade menos lo que se quita.
  const vivas = new Set<unknown>()
  const { add, delete: quitar, has } = Set.prototype
  const esEdicion = (x: unknown) => !!x && typeof x === 'object' && 'cola' in x
  t.mock.method(Set.prototype, 'add', function (this: Set<unknown>, x: unknown) {
    if (this !== vivas && esEdicion(x)) add.call(vivas, x)
    return add.call(this, x)
  })
  t.mock.method(Set.prototype, 'delete', function (this: Set<unknown>, x: unknown) {
    if (this !== vivas && has.call(vivas, x)) quitar.call(vivas, x)
    return quitar.call(this, x)
  })
  const a = await app(t)
  for (const s of ['uno', 'dos', 'uno']) {
    await a.abrir(s)
    assert.equal(vivas.size, 1)
  }
  a.irse()
  assert.equal(vivas.size, 0)
})

test('irse en medio de un arrastre guarda lo que se veía, y lo que llegue tarde del gesto no cuenta', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  const viejo = a.rec()
  viejo.arrastreInicio()
  viejo.arrastreMover(poner(4))
  await a.ver()
  viejo.arrastreMover(poner(5))
  a.irse()
  viejo.arrastreMover(poner(9))
  viejo.arrastreFin()
  await a.pasar(5000)
  assert.deepEqual(a.mandado(), [['uno', 5]])
  assert.equal(a.en('uno'), 5)
})

test('ir y volver deprisa espera a que acabe el guardado y lee lo guardado', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  const contestar = lento(a.servidor)
  a.rec().mutar(poner(1))
  void a.abrir('dos')
  void a.abrir('uno')
  void a.abrir('dos')
  await a.abrir('uno')
  assert.equal(a.rec().listo, false, 'aún no se sabe qué hay')
  await contestar()
  await a.ver()
  assert.equal(a.rec().listo, true)
  assert.deepEqual([a.rec().audios[0].en, a.rec().estadoGuardado], [1, 'guardado'])
  await a.pasar(5000)
  assert.deepEqual(a.mandado(), [['uno', 1]])
})

test('lo que cambió el agente mientras se guardaba al irse se junta, y no se pisa', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.rec().mutar(poner(1))
  await a.ver()
  a.escribir('uno', { textos: [{ id: 't', texto: 'del agente', desde: 0, hasta: 1 }] })
  await a.abrir('dos')
  assert.deepEqual([a.en('uno'), a.disco.uno.textos?.[0]?.texto], [1, 'del agente'])
  assert.equal(a.enviados.length, 2, 'el 409 y el bueno')
  assert.deepEqual(a.avisos, [])
})

test('si el hilo cambió de carpeta, lo pendiente va a su proyecto y no toca el de ahora', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.rec().mutar(poner(1))
  await a.ver()
  // `uno` abre ahora la carpeta de `dos`; la suya sigue en su sitio.
  const suya = `${a.disco.uno.proyecto}`
  a.disco[suya] = a.disco.uno
  a.disco.uno = { ...a.disco.dos, huella: 'dos-0' }
  a.irse()
  await asentar()
  assert.equal(a.en(suya), 1)
  assert.equal(a.disco.uno.escrituras, 0)
  await a.abrir('uno')
  assert.deepEqual([a.rec().datos?.proyecto, a.rec().audios.length, a.avisos.length], ['/videos/mi dos', 0, 0])
})

test('un guardado que llegó sin que se supiera no se repite, ni devuelve lo que se deshizo después', async (t) => {
  for (const deshecho of [false, true]) {
    t.mock.timers.reset()
    const a = await app(t)
    await a.abrir('uno')
    // Se escribió, y el servidor se reinició antes de contestar.
    a.servidor.tras = sinRed
    a.rec().mutar(poner(1))
    await a.ver()
    await a.pasar(750)
    assert.equal(a.en('uno'), 1)
    a.servidor.tras = undefined
    if (deshecho) a.rec().undo()
    await a.abrir('dos')
    assert.equal(a.en('uno'), deshecho ? undefined : 1)
    assert.equal(a.disco.uno.escrituras, deshecho ? 2 : 1)
    assert.deepEqual(a.avisos, [])
  }
})

test('cerrar o recargar manda lo pendiente con `keepalive`, con su huella; sin nada pendiente, nada', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  dispatchEvent(new Event('pagehide'))
  assert.equal(a.enviados.length, 0)
  a.rec().arrastreInicio()
  a.rec().arrastreMover(poner(6))
  dispatchEvent(new Event('pagehide'))
  assert.deepEqual(
    a.enviados.map((e) => [e.url, e.sesion, e.huella, e.recortes.audios[0].en, e.keepalive]),
    [['/api/recortes', 'uno', 'uno-0', 6, true]]
  )
  await asentar()
  assert.equal(a.en('uno'), 6)
  // Al volver a cargar no hay nada que contar.
  await a.abrir('uno')
  assert.deepEqual(a.avisos, [])
})

test('cerrar manda también lo que falló al irse de otro hilo', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.servidor.antes = sinDisco
  a.rec().mutar(poner(3))
  await a.abrir('dos')
  a.servidor.antes = undefined
  a.enviados.length = 0
  dispatchEvent(new Event('pagehide'))
  assert.deepEqual(a.mandado(), [['uno', 3]])
})

test('si solo cambió la voz, al cerrar va la voz', async (t) => {
  const a = await app(t)
  Object.assign(a.disco.uno, { voces: { v: 1 } })
  await a.abrir('uno')
  a.rec().mutar((p) => ({ ...p, voces: { v: 2 } }) as unknown as SnapshotEdicion)
  dispatchEvent(new Event('pagehide'))
  assert.deepEqual(
    a.enviados.map((e) => [e.url, e.voces, e.keepalive]),
    [['/api/recortes/voz', { v: 2 }, true]]
  )
})

test('lo que no cabe al cerrar se intenta igual, y al volver a abrir ese video se dice, una vez', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.servidor.antes = sinRed
  const largo = 'á'.repeat(35_000)
  a.rec().mutar(
    (p) => ({ ...p, textos: [{ id: 't', texto: largo, desde: 0, hasta: 1 }] }) as unknown as SnapshotEdicion
  )
  dispatchEvent(new Event('pagehide'))
  assert.deepEqual(
    a.enviados.map((e) => e.keepalive),
    [undefined]
  )
  await asentar()
  // La página nueva empieza sin nada en memoria, y con lo que se apuntó en este equipo.
  const apuntado = new Map(almacen)
  t.mock.timers.reset()
  const b = await app(t)
  for (const [k, v] of apuntado) almacen.set(k, v)
  await b.abrir('dos')
  assert.equal(b.avisos.length, 0)
  await b.abrir('uno')
  assert.equal(b.avisos.length, 1)
  assert.match(b.avisos[0].titulo, /mi uno/)
  await b.abrir('dos')
  await b.abrir('uno')
  assert.equal(b.avisos.length, 1)
})

/** Lo que contesta la página al cerrar Hermit (`electron/cierre.ts`), con la hora parada. */
async function alCerrar(a: { guardarAlCerrar: typeof guardarAlCerrar }) {
  const dicho = { faltan: undefined as string[] | undefined }
  void a.guardarAlCerrar().then((f) => (dicho.faltan = f))
  await asentar()
  return dicho
}

test('cerrar Hermit 100 ms después de editar: la edición queda escrita antes de que se cierre, también a medio arrastre', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.rec().mutar(poner(1))
  await a.pasar(100)
  assert.equal(a.en('uno'), undefined, 'aún no tocaba guardarla')
  assert.deepEqual((await alCerrar(a)).faltan, [])
  assert.equal(a.en('uno'), 1)
  await a.ver()
  a.rec().arrastreInicio()
  a.rec().arrastreMover(poner(2))
  assert.deepEqual((await alCerrar(a)).faltan, [])
  assert.equal(a.en('uno'), 2)
  // Sin nada pendiente, contesta sin pedir nada; y al volver a abrir no se avisa de nada.
  const antes = a.enviados.length
  assert.deepEqual((await alCerrar(a)).faltan, [])
  assert.equal(a.enviados.length, antes)
  assert.deepEqual(
    [...almacen.keys()].filter((k) => k.startsWith('recortes-a-medias')),
    []
  )
})

test('cerrar Hermit cuando no se puede guardar dice de qué video, y la edición sigue ahí', async (t) => {
  for (const mal of [sinDisco, sinRed]) {
    t.mock.timers.reset()
    const a = await app(t)
    await a.abrir('uno')
    a.servidor.antes = mal
    a.rec().mutar(poner(3))
    assert.deepEqual((await alCerrar(a)).faltan, ['Lo último de «mi uno»'])
    await a.ver()
    assert.equal(a.rec().audios[0].en, 3)
    a.servidor.antes = undefined
    assert.deepEqual((await alCerrar(a)).faltan, [])
    assert.equal(a.en('uno'), 3)
  }
})

test('cerrar Hermit con un servidor que no contesta: a los 3 s dice qué falta; si se corta antes, se dice al volver', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  const contestar = lento(a.servidor)
  a.rec().mutar(poner(3))
  const dicho = await alCerrar(a)
  assert.equal(almacen.get('recortes-a-medias:sesion=uno'), '1')
  await a.pasar(2999)
  assert.equal(dicho.faltan, undefined)
  await a.pasar(1)
  assert.deepEqual(dicho.faltan, ['Lo último de «mi uno»'])
  await contestar()
})

test('cambiar de idioma con cambios sin guardar no pierde nada, y se guarda una sola vez', async (t) => {
  const a = await app(t)
  await a.abrir('uno')
  a.rec().mutar(poner(3))
  await a.ver()
  a.ponerIdioma('en')
  await a.ver()
  assert.deepEqual([a.rec().audios[0].en, a.rec().estadoGuardado, a.enviados.length], [3, 'pendiente', 0])
  await a.pasar(750)
  await a.pasar(5000)
  assert.deepEqual([a.mandado(), a.en('uno'), a.rec().estadoGuardado], [[['uno', 3]], 3, 'guardado'])
})

test('en inglés, lo que no se pudo guardar al irse dice el nombre del video como lo escribió la persona', async (t) => {
  const a = await app(t)
  a.ponerIdioma('en')
  await a.abrir('uno')
  a.servidor.antes = () => Response.json({ error: 'sin disco' }, { status: 500 })
  a.rec().mutar(poner(3))
  await a.ver()
  a.irse()
  await a.pasar(5000)
  assert.deepEqual(
    a.avisos.map((x) => [x.titulo, x.descripcion]),
    [
      [
        'The latest changes to “mi uno” weren’t saved',
        'sin disco They aren’t lost: Hermit will try again when it reconnects or when you reopen it.'
      ]
    ]
  )
})
