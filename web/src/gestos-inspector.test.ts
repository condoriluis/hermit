import assert from 'node:assert/strict'
import { type TestContext, test } from 'node:test'
import {
  type AccionEditorClips,
  editorClipsReducer,
  estadoInicialEditor,
  type SnapshotEdicion
} from '../../shared/editor-clips.ts'
import { componentes } from './react-de-prueba'

/** El Inspector con los campos de verdad del Editor sobre su historial, sin navegador: los eventos se repiten como los
 *  despacha React (la bajada en la envoltura, el campo y la subida). */
const ventana = new EventTarget()
let escuchando = 0
Object.assign(globalThis, {
  addEventListener: (tipo: string, f: EventListener) => {
    escuchando++
    ventana.addEventListener(tipo, f)
  },
  removeEventListener: (tipo: string, f: EventListener) => {
    escuchando--
    ventana.removeEventListener(tipo, f)
  }
})
const enVentana = (tipo: string, datos = {}) => ventana.dispatchEvent(Object.assign(new Event(tipo), datos))

type Oyentes = Record<string, (e: object) => void>
class Campo extends EventTarget {
  disabled = false
  constructor(
    readonly type: string,
    readonly tagName = type === 'textarea' ? 'TEXTAREA' : 'INPUT'
  ) {
    super()
  }
}

async function inspector(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date'], now: 10_000 })
  const { montar, jsx, conGestos } = await componentes<{ conGestos(rec: object, f: () => unknown): unknown }>(
    `export { conGestos } from './CamposInspector'`,
    /^$/
  )
  const inicial: SnapshotEdicion = { ajustes: {}, orden: ['inicio'], audios: [] }
  let st = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot: inicial })
  const hacer = (a: AccionEditorClips) => {
    st = editorClipsReducer(st, a)
  }
  const rec = {
    arrastreInicio: () => hacer({ type: 'ARRASTRE_INICIO' }),
    arrastreFin: () => hacer({ type: 'ARRASTRE_FIN' }),
    seguirRacha: (racha?: string) => hacer({ type: 'RACHA', racha })
  }
  const app = montar(jsx(() => conGestos(rec, () => 'campos'), {}))
  const { nodos } = await app.ver()
  const oye = nodos.find((n) => n.type === 'div')?.props as unknown as Oyentes
  const mutar = (valor: string) => hacer({ type: 'MUTAR', fn: (p) => ({ ...p, orden: [valor] }) })
  t.after(() => {
    app.quitar()
    assert.equal(escuchando, 0, 'no queda nadie oyendo en la ventana')
  })
  return {
    quitar: app.quitar,
    mutar,
    estado: () => st,
    valor: () => st.present.orden[0],
    deshacer: () => hacer({ type: 'UNDO' }),
    elegir: (id: string) => hacer({ type: 'SELECCIONAR', seleccion: { tipo: 'clip', id } }),
    rec,
    apretar: (target: Campo, button = 0) => oye.onPointerDownCapture({ target, button }),
    salir: (target: Campo) => oye.onBlurCapture({ target }),
    cambiar(target: Campo, valor: string) {
      oye.onChangeCapture({ target })
      mutar(valor)
      oye.onChange({ target })
    },
    tecla(target: Campo, repeat = false, alPulsar = () => {}) {
      oye.onKeyDownCapture({ target, key: 'ArrowUp', repeat })
      alPulsar()
      oye.onKeyDown({ target })
    }
  }
}

test('arrastrar un deslizador 80 pasos es un deshacer', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('range')
  i.mutar('antes')
  i.apretar(campo)
  for (let n = 1; n <= 80; n++) i.cambiar(campo, `v${n}`)
  assert.ok(i.estado().dragBase)
  enVentana('pointerup')
  assert.equal(i.estado().dragBase, null)
  assert.equal(i.estado().undo.length, 2)
  i.deshacer()
  assert.equal(i.valor(), 'antes')
  i.deshacer()
  assert.equal(i.valor(), 'inicio')
})

for (const [nombre, tipo, datos] of [
  ['se cancela', 'pointercancel', {}],
  ['la ventana pierde el foco', 'blur', {}],
  ['el puntero vuelve sin el botón', 'pointermove', { buttons: 0 }]
] as const)
  test(`el gesto se cierra si ${nombre}, y se vuelve a guardar`, async (t) => {
    const i = await inspector(t)
    const campo = new Campo('range')
    i.apretar(campo)
    i.cambiar(campo, 'v1')
    enVentana('pointermove', { buttons: 1 })
    assert.ok(i.estado().dragBase)
    enVentana(tipo, datos)
    assert.equal(i.estado().dragBase, null)
    assert.equal(i.estado().undo.length, 1)
    assert.equal(escuchando, 0)
    // Y se puede volver a agarrar.
    i.apretar(campo)
    i.cambiar(campo, 'v2')
    enVentana('pointerup')
    assert.equal(i.estado().undo.length, 2)
  })

test('el gesto se cierra si el Inspector desaparece a medias', async (t) => {
  const i = await inspector(t)
  i.apretar(new Campo('range'))
  i.quitar()
  assert.equal(i.estado().dragBase, null)
  assert.equal(escuchando, 0)
})

test('el gesto se cierra aunque el deslizador ya no esté: se eligió otra cosa con el puntero apretado', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('range')
  i.apretar(campo)
  i.cambiar(campo, 'v1')
  i.elegir('esc-02')
  assert.ok(i.estado().dragBase)
  enVentana('pointerup')
  assert.equal(i.estado().dragBase, null)
  assert.equal(i.estado().undo.length, 1)
})

test('apretar un deslizador sin moverlo no deja paso ni borra lo que se podía rehacer', async (t) => {
  const i = await inspector(t)
  i.mutar('antes')
  i.deshacer()
  i.apretar(new Campo('range'))
  enVentana('pointerup')
  assert.equal(i.estado().undo.length, 0)
  assert.equal(i.estado().redo.length, 1)
})

test('un control que ya agrupaba por su cuenta sigue siendo un solo gesto', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('range')
  i.apretar(campo)
  // Lo que hace el suyo (`useAgarre`) después de la envoltura, y otra vez al soltar.
  i.rec.arrastreInicio()
  addEventListener('pointerup', i.rec.arrastreFin)
  for (let n = 0; n < 70; n++) i.cambiar(campo, `v${n}`)
  enVentana('pointerup')
  removeEventListener('pointerup', i.rec.arrastreFin)
  assert.equal(i.estado().dragBase, null)
  assert.equal(i.estado().undo.length, 1)
  i.deshacer()
  assert.equal(i.valor(), 'inicio')
})

test('el mismo campo de la página con otra cosa elegida es otro paso', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('text')
  i.cambiar(campo, 'a')
  i.cambiar(campo, 'ab')
  i.elegir('esc-02')
  i.cambiar(campo, 'b')
  assert.equal(i.estado().undo.length, 2)
})

test('no abre un gesto lo que no arrastra un deslizador', async (t) => {
  const i = await inspector(t)
  i.apretar(new Campo('range'), 2)
  i.apretar(new Campo('text'))
  i.apretar(Object.assign(new Campo('range'), { disabled: true }))
  assert.equal(i.estado().dragBase, null)
})

test('diez letras seguidas son un deshacer; tras una pausa o al salir del campo, otro', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('textarea')
  const escribir = (texto: string) => {
    for (let n = 1; n <= texto.length; n++) {
      t.mock.timers.tick(200)
      i.cambiar(campo, texto.slice(0, n))
      assert.equal(i.estado().dragBase, null, 'escribir no detiene el guardado')
    }
  }
  escribir('diez letra')
  assert.equal(i.estado().undo.length, 1)
  t.mock.timers.tick(1100)
  escribir('otras')
  assert.equal(i.estado().undo.length, 2)
  i.salir(campo)
  escribir('más')
  assert.equal(i.estado().undo.length, 3)
  i.deshacer()
  assert.equal(i.valor(), 'otras')
  i.deshacer()
  assert.equal(i.valor(), 'diez letra')
})

test('dos campos seguidos son dos pasos, y un cambio de fuera no entra en lo que se escribe', async (t) => {
  const i = await inspector(t)
  const [uno, dos] = [new Campo('text'), new Campo('number')]
  i.cambiar(uno, 'a')
  i.cambiar(dos, 'b')
  assert.equal(i.estado().undo.length, 2)
  i.mutar('importado')
  i.cambiar(dos, 'c')
  assert.equal(i.estado().undo.length, 4)
})

test('una tecla es un paso cada vez que se aprieta, y uno solo si se deja apretada', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('range')
  for (const v of ['1', '2', '3']) {
    i.tecla(campo)
    i.cambiar(campo, v)
  }
  assert.equal(i.estado().undo.length, 3)
  for (let n = 4; n < 80; n++) {
    i.tecla(campo, true)
    i.cambiar(campo, String(n))
  }
  assert.equal(i.estado().undo.length, 3)
  // `CampoNumero` cambia con la tecla misma, sin `change`.
  const numero = new Campo('text')
  for (let n = 0; n < 70; n++) i.tecla(numero, n > 0, () => i.mutar(`n${n}`))
  assert.equal(i.estado().undo.length, 4)
})

test('pasear por el selector de color es un paso, aunque se tarde, hasta cerrarlo', async (t) => {
  const i = await inspector(t)
  const campo = new Campo('color')
  for (const v of ['rojo', 'verde', 'azul']) {
    i.cambiar(campo, v)
    t.mock.timers.tick(5000)
  }
  assert.equal(i.estado().dragBase, null)
  assert.equal(i.estado().undo.length, 1)
  campo.dispatchEvent(new Event('change'))
  i.cambiar(campo, 'negro')
  assert.equal(i.estado().undo.length, 2)
})

test('con el selector de color de un efecto abierto no queda ningún arrastre: se guarda mientras se pasea', async (t) => {
  const { montar, jsx, InspectorEfecto } = await componentes<{ InspectorEfecto: unknown }>(
    `export { InspectorEfecto } from './EfectosEncima'`,
    /^\.\/(RecortesClip|Toast|Iconos)$/
  )
  const cambios: unknown[] = []
  const app = montar(
    jsx(InspectorEfecto, {
      efecto: { id: 'e1', tipo: 'barrido', desde: 0, hasta: 2 },
      cambiar: (_: unknown, arrastrando?: boolean) => cambios.push(arrastrando ?? false),
      alAgarrar: () => cambios.push('agarrar'),
      alSoltar: () => cambios.push('soltar'),
      onEliminar() {}
    })
  )
  t.after(app.quitar)
  const color = (await app.ver()).nodos.find((n) => n.props.type === 'color')
  for (const value of ['#102030', '#112131']) color?.props.onChange?.({ target: { value } })
  assert.deepEqual(cambios, [false, false])
})
