import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import {
  editorClipsReducer,
  estadoInicialEditor,
  type EstadoEditorClips,
  type SnapshotEdicion
} from '../../shared/editor-clips.ts'
import {
  type CajaDeImagen,
  cajaDeImagen,
  enOrdenDeDibujo,
  type ImagenEncima,
  normalizarImagenes,
  TOPE_IMAGENES
} from '../../shared/recortes.ts'
import {
  conCaja,
  conCambio,
  duplicarImagen,
  empujar,
  enElCuadro,
  enMarco,
  enPorcentajes,
  escalar,
  type Esquina,
  filasDeImagenes,
  girar,
  grados,
  limitesDe,
  lugarDeGirar,
  mover,
  moverEnLinea,
  ponerEncima,
  puntoDeEsquina
} from './imagenes-encima.ts'

/** Las imágenes encima del video en el Editor (Spec 15.J2): los gestos de sus mandos, el imán, sus filas y el deshacer. */

const MARCO = { ancho: 360, alto: 640 }
const FOTO = { ancho: 300, alto: 200 }
const imagen = (cambio: Partial<ImagenEncima> = {}): ImagenEncima =>
  normalizarImagenes([
    { id: 'img-1', src: 'imagenes/foto.png', desde: 1, hasta: 5, x: 0.5, y: 0.5, ancho: 0.5, ...cambio }
  ])[0]
const cajaDe = (im: ImagenEncima, t = 2) => cajaDeImagen(im, t, MARCO, FOTO) as CajaDeImagen
const casi = (a: number, b: number, tope: number, que: string) =>
  assert.ok(Math.abs(a - b) <= tope, `${que}: ${a} y no ${b}`)
const SE: Esquina = { sx: 1, sy: 1 }
const NO: Esquina = { sx: -1, sy: -1 }
/** Cambia el tamaño desde una esquina y devuelve la imagen como se guarda, con su caja de antes y de después. */
function estirar(im: ImagenEncima, esquina: Esquina, d: { x: number; y: number }, libre = false, iman = false) {
  const antes = cajaDe(im)
  const limites = limitesDe(im, antes, MARCO, FOTO, libre)
  const { caja, guias } = escalar(antes, esquina, d, { marco: MARCO, iman, libre, limites })
  return { antes, caja, guias, im: conCaja(im, antes, caja, MARCO, FOTO) }
}

test('mover: la caja va con el puntero y lo que se guarda da esa misma caja', () => {
  const im = imagen({ rotacion: 20 })
  const { caja, guias } = mover(cajaDe(im), { x: 40, y: -70 }, MARCO, false)
  assert.deepEqual([caja.x, caja.y, guias], [220, 250, { x: [], y: [] }])
  const nueva = conCaja(im, cajaDe(im), caja, MARCO, FOTO)
  casi(cajaDe(nueva).x, 220, 0.04, 'x')
  casi(cajaDe(nueva).y, 250, 0.04, 'y')
  assert.deepEqual([nueva.ancho, nueva.alto, nueva.rotacion], [0.5, undefined, 20], 'lo demás queda igual')
})

test('el imán lleva los bordes y el centro a los del cuadro, con su guía, y se apaga', () => {
  const c = cajaDe(imagen()) // 180×120 en el centro
  assert.deepEqual(mover(c, { x: 4, y: 100 }, MARCO, true), { caja: { ...c, y: 420 }, guias: { x: [180], y: [] } })
  const esquina = mover(c, { x: -87, y: 263 }, MARCO, true)
  assert.deepEqual([esquina.caja.x, esquina.caja.y], [90, 580], 'pegada abajo a la izquierda')
  assert.deepEqual(esquina.guias, { x: [0], y: [640] })
  assert.equal(mover(c, { x: -87, y: 0 }, MARCO, false).caja.x, 93, 'sin imán, donde está el puntero')
  assert.equal(mover(c, { x: 7, y: 0 }, MARCO, true).caja.x, 187, 'más lejos no agarra')
  // Una que llena el ancho toca los dos bordes y el centro a la vez.
  assert.deepEqual(mover(cajaDe(imagen({ ancho: 1 })), { x: 3, y: 90 }, MARCO, true).guias.x, [180, 0, 360])
  // Girada 90°, sus bordes son los de lo que ocupa: 120 de ancho.
  assert.equal(mover(cajaDe(imagen({ rotacion: 90 })), { x: 118, y: 90 }, MARCO, true).caja.x, 300)
})

test('si el monitor cambia de tamaño a medio arrastre, la imagen sigue bajo el puntero y la guía en el centro', () => {
  const im = imagen({ x: 0.4, y: 0.4, rotacion: 20 })
  // El cuadro donde empieza el gesto y el mismo, más chico y en otro sitio, cuando acaba.
  const antes = { left: 500, top: 100, width: MARCO.ancho, height: MARCO.alto }
  const ahora = { left: 512, top: 100, width: 324, height: 576 }
  const en = (cuadro: typeof antes, x: number, y: number) => ({
    x: cuadro.left + x * cuadro.width,
    y: cuadro.top + y * cuadro.height
  })
  const mueve = (x: number, y: number, iman: boolean) => {
    const p = enMarco(en(antes, 0.45, 0.42), antes, MARCO)
    const q = enMarco(en(ahora, x, y), ahora, MARCO)
    return mover(cajaDe(im), { x: q.x - p.x, y: q.y - p.y }, MARCO, iman)
  }
  // Agarrada a un 5 % y un 2 % de su centro, ahí sigue.
  const nueva = conCaja(im, cajaDe(im), mueve(0.65, 0.32, false).caja, MARCO, FOTO)
  assert.deepEqual([nueva.x, nueva.y], [0.6, 0.3])
  const alCentro = mueve(0.555, 0.523, true)
  assert.deepEqual([alCentro.caja.x, alCentro.caja.y], [180, 320])
  assert.deepEqual(enPorcentajes(alCentro.guias, MARCO), { x: [50], y: [50] })
})

test('cambiar de tamaño: la esquina de enfrente no se mueve y la proporción queda, también girada', () => {
  for (const rotacion of [0, 30, -120]) {
    for (const [esquina, otra] of [
      [SE, NO],
      [NO, SE],
      [
        { sx: 1, sy: -1 },
        { sx: -1, sy: 1 }
      ]
    ] as [Esquina, Esquina][]) {
      const im = imagen({ rotacion })
      const c = cajaDe(im)
      // Media diagonal hacia fuera: crece la mitad.
      const [a, b] = [puntoDeEsquina(c, otra), puntoDeEsquina(c, esquina)]
      const r = estirar(im, esquina, { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2 })
      casi(r.caja.ancho, 270, 1e-6, 'ancho')
      casi(r.caja.alto, 180, 1e-6, 'alto')
      const fija = puntoDeEsquina(cajaDe(r.im), otra)
      casi(fija.x, a.x, 0.1, `x de la esquina fija a ${rotacion}°`)
      casi(fija.y, a.y, 0.1, `y de la esquina fija a ${rotacion}°`)
      assert.equal(r.im.alto, undefined, 'la proporción sigue siendo la del archivo')
    }
  }
})

test('con Shift la proporción se suelta: la esquina sigue al puntero en los dos ejes de la caja', () => {
  const im = imagen({ rotacion: 90 })
  // Girada 90°, bajar el puntero ensancha y llevarlo a la izquierda la hace más alta.
  const { caja, im: nueva } = estirar(im, SE, { x: -30, y: 60 }, true)
  casi(caja.ancho, 240, 1e-6, 'ancho')
  casi(caja.alto, 150, 1e-6, 'alto')
  casi(nueva.alto ?? 0, 150 / 640, 1e-4, 'el alto se guarda en partes del cuadro')
  // Una estirada que se cambia sin Shift conserva la proporción que tiene.
  const otra = estirar(nueva, SE, { x: -150, y: 240 })
  casi(otra.caja.ancho / otra.caja.alto, 240 / 150, 1e-3, 'proporción')
  casi((otra.im.alto ?? 0) / (nueva.alto ?? 1), otra.im.ancho / nueva.ancho, 1e-3, 'crecen a la vez')
})

test('al cambiar de tamaño, el imán lleva la esquina a los bordes y al centro del cuadro', () => {
  const r = estirar(imagen(), SE, { x: 87, y: 58 }, false, true)
  casi(puntoDeEsquina(r.caja, SE).x, 360, 1e-6, 'el borde')
  casi(r.caja.ancho / r.caja.alto, 1.5, 1e-9, 'sin perder la proporción')
  assert.deepEqual(r.guias, { x: [360], y: [] })
  const libre = estirar(imagen({ x: 0.3, y: 0.3 }), SE, { x: -16, y: 71 }, true, true)
  assert.deepEqual(libre.guias, { x: [180], y: [320] }, 'libre, cada eje va al suyo')
  assert.deepEqual(puntoDeEsquina(libre.caja, SE), { x: 180, y: 320 })
  assert.deepEqual(estirar(imagen(), SE, { x: 87, y: 58 }).guias, { x: [], y: [] })
})

test('el tamaño no sale de su rango ni se da la vuelta, y la esquina fija sigue en su sitio', () => {
  for (const libre of [false, true]) {
    const chica = estirar(imagen(), SE, { x: -900, y: -900 }, libre)
    assert.equal(chica.im.ancho, 0.01)
    casi(puntoDeEsquina(cajaDe(chica.im), NO).x, 90, 0.05, 'esquina fija')
    const grande = estirar(imagen(), SE, { x: 9000, y: 9000 }, libre)
    assert.equal(grande.im.ancho, 4)
  }
})

test('girar: lo que gira el puntero alrededor del centro; con Shift, de 15° en 15°', () => {
  const im = imagen({ rotacion: 170 })
  const c = cajaDe(im)
  const arriba = { x: c.x, y: c.y - 100 }
  const derecha = { x: c.x + 100, y: c.y }
  const { caja } = girar(c, arriba, derecha, false)
  assert.equal(grados(caja.rotacion), -100)
  assert.equal(conCaja(im, c, caja, MARCO, FOTO).rotacion, -100, 'se guarda entre -180 y 180')
  assert.deepEqual([caja.x, caja.y, caja.ancho, caja.alto], [c.x, c.y, c.ancho, c.alto])
  const poco = { x: c.x + 100 * Math.sin(0.4), y: c.y - 100 * Math.cos(0.4) }
  assert.equal(girar(c, arriba, poco, true).caja.rotacion, 195)
})

test('con keyframes, arrastrar mueve el recorrido entero: cambia lo suyo y no los keyframes', () => {
  const keyframes = [
    { t: 0, x: 0, escala: 1 },
    { t: 4, x: 0.2, escala: 2, rotacion: 40 }
  ]
  const im = imagen({ keyframes })
  const antes = cajaDe(im, 3)
  const nueva = conCaja(im, antes, mover(antes, { x: 36, y: 0 }, MARCO, false).caja, MARCO, FOTO)
  assert.deepEqual(nueva.keyframes, im.keyframes)
  for (const t of [1, 2, 3, 4.9]) {
    casi(cajaDe(nueva, t).x - cajaDe(im, t).x, 36, 0.04, `en ${t} s`)
    assert.equal(cajaDe(nueva, t).ancho, cajaDe(im, t).ancho)
  }
  const { caja } = escalar(
    antes,
    SE,
    { x: 30, y: 20 },
    {
      marco: MARCO,
      iman: false,
      libre: false,
      limites: limitesDe(im, antes, MARCO, FOTO, false)
    }
  )
  const mayor = conCaja(im, antes, caja, MARCO, FOTO)
  casi(cajaDe(mayor, 3).ancho, caja.ancho, 0.06, 'agarra donde se ve, aunque la escale un keyframe')
  casi(cajaDe(mayor, 3).x, caja.x, 0.04, 'y ahí se queda su centro')
})

test('el mando de girar queda a la vista: arriba, abajo, por dentro o en el borde del cuadro', () => {
  const en = (cambio: Partial<ImagenEncima>) => {
    const c = cajaDe(imagen(cambio))
    return enElCuadro(c, lugarDeGirar(c, MARCO, 24))
  }
  assert.deepEqual(en({}), { x: 180, y: 236 })
  assert.deepEqual(en({ y: 0.1 }), { x: 180, y: 148 }, 'pegada arriba, debajo de ella')
  assert.deepEqual(en({ ancho: 1, alto: 1 }), { x: 180, y: 24 }, 'llena el cuadro, por dentro')
  const enorme = en({ ancho: 4, x: 1.5, rotacion: 30 })
  casi(enorme.x, 180, 1e-6, 'x')
  casi(enorme.y, 24, 1e-6, 'y')
})

test('dos que se ven a la vez van en filas distintas, en el orden en que se dibujan', () => {
  const lista = [
    imagen({ id: 'a', desde: 0, hasta: 4 }),
    imagen({ id: 'b', desde: 2, hasta: 6 }),
    imagen({ id: 'c', desde: 5, hasta: 8 }),
    imagen({ id: 'd', desde: 3, hasta: 4, fila: 9 })
  ]
  assert.deepEqual(filasDeImagenes(lista), [0, 1, 2, 3], 'c pisa a b, y d dice una fila de más abajo')
  assert.deepEqual(
    filasDeImagenes([lista[0], imagen({ id: 'e', desde: 4, hasta: 5 })]),
    [0, 0],
    'seguidas, en la misma'
  )
  assert.deepEqual(filasDeImagenes([lista[3], lista[0]]), [1, 0], 'sin filas vacías')
})

/** Las que se ven en el segundo `t`, de atrás hacia delante. */
const alaVista = (lista: ImagenEncima[], t: number) =>
  enOrdenDeDibujo(lista)
    .filter((im) => im.desde <= t && t < im.hasta)
    .map((im) => im.id)
/** Que la fila de más abajo sea siempre la que se dibuja delante. */
function filasDicenElOrden(lista: ImagenEncima[]) {
  const filas = filasDeImagenes(lista)
  const dibujo = enOrdenDeDibujo(lista)
  for (const [i, a] of lista.entries())
    for (const [j, b] of lista.entries())
      if (i !== j && a.desde < b.hasta && b.desde < a.hasta)
        assert.equal(filas[i] < filas[j], dibujo.indexOf(a) < dibujo.indexOf(b), `${a.id} y ${b.id}`)
}

test('cambiar de fila cambia quién va delante, y pasar por encima de otra no la toca', () => {
  const lista = [
    imagen({ id: 'a', desde: 0, hasta: 4 }),
    imagen({ id: 'b', desde: 2, hasta: 6 }),
    imagen({ id: 'c', desde: 10, hasta: 12 })
  ]
  assert.deepEqual(alaVista(lista, 3), ['a', 'b'])
  const sube = moverEnLinea(lista, 'b', 2, 0)
  assert.deepEqual(alaVista(sube, 3), ['b', 'a'], 'b sube: detrás de a')
  const baja = moverEnLinea(lista, 'a', 0, 1)
  assert.deepEqual(alaVista(baja, 3), ['b', 'a'], 'a baja: delante de b')
  for (const l of [lista, sube, baja]) filasDicenElOrden(l)
  const lejos = moverEnLinea(lista, 'c', 20, 0)
  assert.deepEqual([lejos[2].desde, lejos[2].hasta], [20, 22], 'conserva su duración')
  assert.deepEqual(alaVista(lejos, 3), ['a', 'b'])
  const enCero = moverEnLinea(lista, 'b', -3, 1).find((im) => im.id === 'b')
  assert.deepEqual([enCero?.desde, enCero?.hasta], [0, 4], 'no empieza antes del video')
  assert.equal(moverEnLinea(lista, 'nada', 0, 0), lista)
})

test('la que se pone entra delante de las de su hora, y su copia, justo después', () => {
  const detras = [imagen({ id: 'img-2', desde: 0, hasta: 9, fila: 3 })]
  const r = ponerEncima(detras, { src: 'imagenes/logo.png', nombre: 'Logo' }, 1.234)
  assert.deepEqual(r?.imagenes[1], {
    id: 'img-1',
    src: 'imagenes/logo.png',
    desde: 1.23,
    hasta: 7.23,
    x: 0.5,
    y: 0.5,
    ancho: 0.5,
    fila: 3,
    nombre: 'Logo'
  })
  assert.deepEqual(alaVista(r?.imagenes ?? [], 2), ['img-2', 'img-1'])
  const con = imagen({ rotacion: 12, keyframes: [{ t: 1, x: 0.1 }], fadeIn: 0.5 })
  const copia = duplicarImagen([con], 'img-1')
  assert.deepEqual(copia?.imagenes, [con, { ...con, id: 'img-2', desde: 5, hasta: 9 }])
  assert.equal(duplicarImagen([con], 'otra'), undefined)
  const llena = Array.from({ length: TOPE_IMAGENES }, (_, i) => imagen({ id: `x${i}` }))
  assert.equal(ponerEncima(llena, { src: 'imagenes/logo.png', nombre: '' }, 0), undefined, 'no caben más')
  assert.equal(ponerEncima([], { src: 'imagenes/logo.gif', nombre: '' }, 0), undefined, 'no es una imagen que valga')
})

test('lo que se guarda va en su rango y sin lo de por defecto', () => {
  const im = conCambio(imagen({ alto: 0.4, rotacion: 10 }), { alto: undefined, rotacion: 0, x: 9, opacidad: 1 })
  assert.deepEqual(im, { id: 'img-1', src: 'imagenes/foto.png', desde: 1, hasta: 5, x: 2, y: 0.5, ancho: 0.5 })
})

test('un arrastre es un paso de deshacer, y quitar la última también se deshace', () => {
  const im = imagen()
  const foto: SnapshotEdicion = { ajustes: {}, orden: [], audios: [], imagenes: [im] }
  const pasos = (s: EstadoEditorClips, ...a: Parameters<typeof editorClipsReducer>[1][]) =>
    a.reduce(editorClipsReducer, s)
  const mueve = (x: number) => ({
    type: 'ARRASTRE_MOVER' as const,
    fn: (p: SnapshotEdicion) => ({
      ...p,
      imagenes: [conCaja(im, cajaDe(im), mover(cajaDe(im), { x, y: 0 }, MARCO, false).caja, MARCO, FOTO)]
    })
  })
  const inicio = pasos(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot: foto })
  const movida = pasos(inicio, { type: 'ARRASTRE_INICIO' }, mueve(9), mueve(18), mueve(36), { type: 'ARRASTRE_FIN' })
  assert.equal(movida.present.imagenes?.[0].x, 0.6)
  assert.equal(movida.undo.length, 1)
  assert.deepEqual(pasos(movida, { type: 'UNDO' }).present.imagenes, [im])
  const quieta = pasos(inicio, { type: 'ARRASTRE_INICIO' }, mueve(9), mueve(0), { type: 'ARRASTRE_FIN' })
  assert.equal(quieta.undo.length, 0, 'volver a donde estaba no es un paso')
  const vacia = pasos(movida, { type: 'MUTAR', fn: (p) => ({ ...p, imagenes: [] }) })
  assert.equal(pasos(vacia, { type: 'UNDO' }).present.imagenes?.length, 1)
})

test('las flechas la mueven a píxeles enteros del video, sin acumular redondeos', () => {
  const video = { ancho: 1080, alto: 1920 }
  let im = imagen()
  for (let i = 0; i < 100; i++) im = empujar(im, { x: 1, y: 0 }, video)
  for (let i = 0; i < 10; i++) im = empujar(im, { x: 0, y: -10 }, video)
  assert.ok(Math.abs(im.x * 1080 - 640) < 0.1, `${im.x * 1080}`)
  assert.ok(Math.abs(im.y * 1920 - 860) < 0.1, `${im.y * 1920}`)
})

/** Los componentes del Editor, armados para dibujarse sin navegador. */
async function editor() {
  const salida = await build({
    stdin: {
      contents: `
        import { createElement } from 'react'
        import { renderToStaticMarkup } from 'react-dom/server'
        import { LineaDeTiempo } from './LineaDeTiempo'
        export { recortesDe } from './RecortesClip'
        const reloj = { get: () => 0, set() {}, oir: () => () => {} }
        const base = { sessionId: 's', duracion: 0, reloj, escenas: [], piezas: [], pistas: [], sinEscenas: '', editar: {} }
        export const linea = (props) => renderToStaticMarkup(createElement(LineaDeTiempo, { ...base, ...props }))`,
      resolveDir: fileURLToPath(new URL('.', import.meta.url)),
      loader: 'tsx'
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
    loader: { '.css': 'empty' },
    // El de React para el navegador abre uno al cargarse, y el proceso del test no acabaría.
    banner: { js: 'const MessageChannel = class { port1 = {}; port2 = { postMessage() {} } }' },
    logLevel: 'silent'
  })
  return import(`data:text/javascript;base64,${Buffer.from(salida.outputFiles[0].text).toString('base64')}`)
}

test('al guardar van las imágenes, también la lista vacía al quitar la última; la fila sale solo si hay alguna', async () => {
  const { recortesDe, linea } = await editor()
  const foto: SnapshotEdicion = { ajustes: {}, orden: [], audios: [] }
  assert.deepEqual(recortesDe({ ...foto, imagenes: [imagen()] }).imagenes, [imagen()])
  assert.deepEqual(recortesDe({ ...foto, imagenes: [] }).imagenes, [], 'sin la clave, el servidor deja las de antes')

  assert.doesNotMatch(linea({}), /Imágenes/)
  const im = { id: 'img-1', tipo: 'imagen', texto: 'Logo', desde: 1, hasta: 4, fila: 1, foto: '/logo.png' }
  const con = linea({ imagenes: [im], textoElegido: 'img-1' })
  assert.match(con, /<span>Imágenes<\/span>/)
  assert.match(con, /<img[^>]+src="\/logo.png"/)
  assert.match(con, /class="texto-clip imagen elegida" style="left:20px;width:60px;top:28px"/)
  assert.match(linea({ imagenes: [{ ...im, foto: undefined, aviso: 'Falta su archivo' }] }), /Logo · Falta su archivo/)
})
