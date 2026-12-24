// Las flechas del Editor: cada una mueve un cuadro (un segundo con Shift) desde donde dejó el cabezal la anterior,
// aunque la vista previa siga buscando el fotograma de la anterior. El atajo es el de `Editor.tsx`: ir al reloj ± el
// paso. En el editor de clips en pausa, `ir` es `verFrame` (`RecortesClip.tsx`), que pasa por `verEnPausa`: pinta el
// fotograma (aquí queda pendiente, como un video que busca) y le da el segundo al reloj (`onTiempo`). En el monitor,
// `m.ir` pone el reloj al pedir.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deshaceElCampo, destinoCabezal, type LineaEditor } from './editor-teclas.ts'
import { verEnPausa } from './reproduccion-clips.ts'

const FPS = 30
const CUADRO = 1 / FPS
const DURA = 8

function crearReloj() {
  let t = 0
  return {
    get: () => t,
    set(v: number) {
      t = v
    }
  }
}

type Reloj = ReturnType<typeof crearReloj>

/** La vista previa y su `ir`: lo pedido llega a la imagen después, cuando acaba de buscar. */
function vistaPrevia(reloj: Reloj, modo: 'monitor' | 'clips') {
  const pintados: number[] = []
  const ir =
    modo === 'clips'
      ? (t: number) => verEnPausa(t, DURA, (s) => pintados.push(s), reloj.set)
      : (t: number) => {
          const s = Math.max(0, Math.min(t, DURA))
          reloj.set(s)
          pintados.push(s)
        }
  return { pintados, ir }
}

/** El atajo de `Editor.tsx`: ←/→ un cuadro, con Shift un segundo, desde el reloj. */
const flecha = (reloj: Reloj, ir: (t: number) => void, derecha: boolean, shift = false) =>
  ir(reloj.get() + (derecha ? 1 : -1) * (shift ? 1 : CUADRO))

const cuadros = (t: number) => Math.round(t * FPS)
const ultimo = (xs: number[]) => xs.at(-1) ?? Number.NaN

for (const modo of ['monitor', 'clips'] as const) {
  test(`${modo}: 5 flechas seguidas, con la búsqueda a medias, avanzan 5 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 5; i++) flecha(reloj, v.ir, true)
    assert.deepEqual(v.pintados.map(cuadros), [1, 2, 3, 4, 5])
    assert.equal(cuadros(reloj.get()), 5)
  })

  test(`${modo}: Shift ×3 avanza 3 s y ← ×10 vuelve 10 cuadros`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) flecha(reloj, v.ir, true, true)
    assert.equal(cuadros(reloj.get()), 90)
    for (let i = 0; i < 10; i++) flecha(reloj, v.ir, false)
    assert.equal(cuadros(reloj.get()), 80)
    assert.equal(cuadros(ultimo(v.pintados)), 80, 'la imagen acaba donde el reloj')
  })

  test(`${modo}: en 0 y en el final se queda`, () => {
    const reloj = crearReloj()
    const v = vistaPrevia(reloj, modo)
    for (let i = 0; i < 3; i++) flecha(reloj, v.ir, false)
    assert.equal(reloj.get(), 0)
    for (let i = 0; i < 12; i++) flecha(reloj, v.ir, true, true)
    assert.equal(reloj.get(), DURA)
    flecha(reloj, v.ir, true)
    assert.equal(reloj.get(), DURA)
    flecha(reloj, v.ir, false)
    assert.equal(cuadros(reloj.get()), DURA * FPS - 1)
  })
}

test('la barra de progreso de los clips: el reloj va donde la imagen y la flecha sigue de ahí', () => {
  const reloj = crearReloj()
  const v = vistaPrevia(reloj, 'clips')
  v.ir(0.5 * DURA) // `irAlProgreso`: la mitad de la barra
  assert.equal(reloj.get(), 4)
  flecha(reloj, v.ir, true)
  assert.equal(cuadros(ultimo(v.pintados)), 121)
  assert.equal(cuadros(reloj.get()), 121)
})

test('una orden del Editor (tramo o marca) pinta su fotograma sin tocar el reloj', () => {
  const reloj = crearReloj()
  reloj.set(2)
  const pintados: number[] = []
  verEnPausa(1.5, DURA, (s) => pintados.push(s))
  assert.deepEqual(pintados, [1.5])
  assert.equal(reloj.get(), 2)
})

// El cabezal de la regla (issue 136): `irA` de `Editor.tsx` pone el reloj y, si `destinoCabezal` lo dice, se lo pasa al
// monitor, cuyo `ir` lo topa en el largo de lo que carga (`Monitor.tsx`). Aquí el monitor carga el MP4 exportado.
const LINEA = 12

function editor(exportado: number, vista?: LineaEditor) {
  const reloj = crearReloj()
  const monitor = (t: number) => reloj.set(Math.max(0, exportado ? Math.min(t, exportado) : t))
  const irA = (pedido: number) => {
    const d = destinoCabezal(pedido, vista)
    reloj.set(d.t)
    if (d.monitor) monitor(d.t)
  }
  return { reloj, irA }
}

const clips: LineaEditor = { total: LINEA, motorEnVivo: false }

for (const [caso, exportado] of [
  ['sin exportar aún', 0],
  ['con un MP4 exportado más corto que la línea', 8],
  ['con un MP4 exportado más largo que la línea', 20]
] as const) {
  test(`vista Editor ${caso}: el cabezal llega al final de la línea y no pasa de él`, () => {
    const e = editor(exportado, clips)
    for (let t = 0; t <= LINEA + 3; t += 0.5) e.irA(t) // arrastrar por la regla, hasta pasarse
    assert.equal(e.reloj.get(), LINEA)
    e.irA(10) // un clic más allá de los 8 s
    assert.equal(e.reloj.get(), 10)
    e.irA(-2)
    assert.equal(e.reloj.get(), 0)
  })
}

test('vista Editor: después del clic, las flechas siguen desde ahí hasta el final de la línea', () => {
  const e = editor(8, clips)
  e.irA(10)
  // En la vista Editor las flechas van a la vista previa de los clips, que topa en su propio largo: el de la línea.
  const pintados: number[] = []
  const ir = (t: number) => verEnPausa(t, LINEA, (s) => pintados.push(s), e.reloj.set)
  flecha(e.reloj, ir, true, true)
  assert.equal(e.reloj.get(), 11)
  for (let i = 0; i < 3; i++) flecha(e.reloj, ir, true, true)
  assert.equal(e.reloj.get(), LINEA)
  assert.equal(ultimo(pintados), LINEA)
})

test('las vistas del monitor («Exportado») siguen topando en su propio archivo', () => {
  const e = editor(8)
  e.irA(10)
  assert.equal(e.reloj.get(), 8)
  e.irA(-1)
  assert.equal(e.reloj.get(), 0)
})

test('vista Editor de un estilo de motor: la composición en vivo del monitor sigue al cabezal', () => {
  assert.deepEqual(destinoCabezal(5, { total: LINEA, motorEnVivo: true }), { t: 5, monitor: true })
  assert.deepEqual(destinoCabezal(5, clips), { t: 5, monitor: false })
})

test('Ctrl+Z deshace la edición con el foco en un deslizador, y lo escrito dentro de un campo de texto', () => {
  for (const type of ['range', 'color', 'checkbox', 'radio'])
    assert.equal(deshaceElCampo({ tagName: 'INPUT', type }), false, type)
  for (const tagName of ['SELECT', 'BUTTON', 'BODY']) assert.equal(deshaceElCampo({ tagName }), false, tagName)
  assert.equal(deshaceElCampo(null), false)
  for (const type of ['text', 'number']) assert.equal(deshaceElCampo({ tagName: 'INPUT', type }), true, type)
  assert.equal(deshaceElCampo({ tagName: 'TEXTAREA', type: 'textarea' }), true)
  assert.equal(deshaceElCampo({ tagName: 'DIV', isContentEditable: true }), true)
})
