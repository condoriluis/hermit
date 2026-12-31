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
  type EfectoEncima,
  mascaraDeEfecto,
  NOMBRES_EFECTO,
  normalizarEfectos,
  TIPOS_EFECTO,
  TOPE_EFECTOS
} from '../../shared/efectos.ts'
import {
  conCambioEfecto,
  conParams,
  cuadroDeEfecto,
  duplicarEfecto,
  medidaDeLienzo,
  moverEfecto,
  pintar,
  ponerEfecto
} from './efectos-encima.ts'

/** Los efectos encima del video en el Editor (Spec 15.K2): cómo entran y cambian, y que se vea el cuadro del export. */

const efecto = (cambio: Partial<EfectoEncima> = {}): EfectoEncima =>
  normalizarEfectos([{ id: 'ef-1', tipo: 'vineta', desde: 1, hasta: 6, ...cambio }])[0]

test('un efecto entra donde se pide, delante de los de su hora, y acaba con el video', () => {
  const detras = efecto({ id: 'ef-2', fila: 2 })
  assert.deepEqual(ponerEfecto([detras], 'cine', 2, 20)?.lista, [
    detras,
    { id: 'ef-1', tipo: 'cine', desde: 2, hasta: 7, fila: 2 }
  ])
  assert.deepEqual(ponerEfecto([], 'vineta', 8, 10)?.pieza, { id: 'ef-1', tipo: 'vineta', desde: 8, hasta: 10 })
  // Con el cabezal al final (el video acabó de sonar), entra antes: puesto ahí no se vería nunca.
  assert.deepEqual(ponerEfecto([], 'estelas', 10, 10)?.pieza, { id: 'ef-1', tipo: 'estelas', desde: 9.7, hasta: 10 })
  assert.deepEqual(ponerEfecto([], 'cine', 3, 3)?.pieza, { id: 'ef-1', tipo: 'cine', desde: 0, hasta: 3 })
  const llena = Array.from({ length: TOPE_EFECTOS }, (_, i) => efecto({ id: `x${i}` }))
  assert.equal(ponerEfecto(llena, 'cine', 0, 20), undefined, 'no caben más')
})

test('se mueve, cambia de fila y se duplica como una imagen encima, con lo suyo', () => {
  const lista = [efecto({ params: { intensidad: 0.8 } }), efecto({ id: 'ef-2', tipo: 'cine', desde: 3, hasta: 8 })]
  const movida = moverEfecto(lista, 'ef-1', 2, 1)
  assert.deepEqual(
    movida.map(({ id, desde, hasta, fila = 0 }) => [id, desde, hasta, fila]),
    [
      ['ef-2', 3, 8, 1],
      ['ef-1', 2, 7, 1]
    ],
    'baja a la fila del otro: queda delante'
  )
  assert.deepEqual(duplicarEfecto(lista, 'ef-1')?.pieza, { ...lista[0], id: 'ef-3', desde: 6, hasta: 11 })
})

test('un ajuste cambia solo lo suyo, y lo que vale por defecto no se guarda', () => {
  const con = conParams(efecto(), { intensidad: 0.7 })
  assert.deepEqual(con.params, { intensidad: 0.7 })
  assert.deepEqual(conParams(con, { respira: true }).params, { intensidad: 0.7, respira: true })
  assert.equal(conParams(con, { intensidad: 0.42 }).params, undefined)
  assert.deepEqual(conCambioEfecto(con, { params: undefined }), efecto(), 'restablecer')
})

test('se ve el mismo cuadro que en el export: los suyos, a sus fps', () => {
  const ef = efecto({ tipo: 'estelas', desde: 1.01, hasta: 1.31 })
  const visto = (t: number, fps = 30) => cuadroDeEfecto(ef, t, fps)?.t
  // `tramo_encima` de unir.py: el primero es el 31 (1,0333 s), y el 40 (1,3333 s) ya no.
  assert.equal(visto(1.02), undefined)
  assert.equal(visto(31 / 30), 0.023333)
  assert.equal(visto(1.05), 0.023333, 'entre dos cuadros, el que está puesto')
  assert.equal(visto(39 / 30), 0.29)
  assert.equal(visto(40 / 30), undefined)
  assert.equal(visto(1.05, 60), 0.04, 'a 60 fps hay más')
})

test('lo que no cambia es siempre el mismo cuadro: no se vuelve a dibujar', () => {
  const distintos = (ef: EfectoEncima) => {
    const vistos = new Set<string>()
    for (let n = 0; n < 20 * 60; n++) vistos.add(JSON.stringify(cuadroDeEfecto(ef, n / 60, 30)))
    vistos.delete(undefined as never)
    return vistos.size
  }
  const entero = { desde: 0, hasta: 20 }
  assert.equal(distintos(efecto(entero)), 1, 'una viñeta quieta')
  assert.equal(distintos(efecto({ ...entero, tipo: 'cine' })), 16, 'las barras, mientras entran')
  assert.equal(distintos(efecto({ ...entero, params: { respira: true } })), 90, 'una vuelta del latido')
  assert.equal(distintos(efecto({ ...entero, tipo: 'barrido' })), 600, 'lo demás, a los fps del video y no más')
  const cuadro = (hasta: number) => cuadroDeEfecto(efecto({ hasta }), 2, 30)
  assert.deepEqual(cuadro(6), cuadro(9), 'alargar una viñeta tampoco la dibuja')
})

test('la máscara va a píxeles con su color, y el lienzo no pasa del video', () => {
  const pixeles = new Uint8ClampedArray(8)
  pintar(pixeles, Uint8Array.of(0, 200), `#${'2dd4bf'}`)
  assert.deepEqual([...pixeles], [0x2d, 0xd4, 0xbf, 0, 0x2d, 0xd4, 0xbf, 200])
  const video = { ancho: 1080, alto: 1920 }
  assert.deepEqual(medidaDeLienzo({ ancho: 270.4, alto: 480 }, video, 2), { ancho: 541, alto: 960 })
  assert.deepEqual(medidaDeLienzo({ ancho: 900, alto: 1600 }, video, 2), video)
})

test('dibujado al tamaño del monitor es el mismo efecto que al del video', () => {
  const [chico, grande] = [
    [90, 160],
    [360, 640]
  ]
  for (const tipo of TIPOS_EFECTO) {
    const dibuja = ([w, h]: number[]) => mascaraDeEfecto(tipo, undefined, 0.14, 0.3, w, h)
    const [a, b] = [dibuja(chico), dibuja(grande)]
    let suma = 0
    for (let y = 0; y < 160; y++)
      for (let x = 0; x < 90; x++) {
        // La media de los 16 píxeles del grande que caen en uno del chico.
        let media = 0
        for (let j = 0; j < 16; j++) media += b[(y * 4 + (j >> 2)) * 360 + x * 4 + (j & 3)] / 16
        suma += Math.abs(media - a[y * 90 + x])
      }
    assert.ok(suma / a.length < 2.5, `${tipo}: ${suma / a.length} de 255`)
  }
})

test('un arrastre es un paso de deshacer, y quitar el último también se deshace', () => {
  const ef = efecto()
  const pasos = (s: EstadoEditorClips, ...a: Parameters<typeof editorClipsReducer>[1][]) =>
    a.reduce(editorClipsReducer, s)
  const snapshot: SnapshotEdicion = { ajustes: {}, orden: [], audios: [], efectos: [ef] }
  const inicio = pasos(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot })
  const mueve = (desde: number) => ({
    type: 'ARRASTRE_MOVER' as const,
    fn: (p: SnapshotEdicion) => ({ ...p, efectos: moverEfecto([ef], 'ef-1', desde, 0) })
  })
  const movido = pasos(inicio, { type: 'ARRASTRE_INICIO' }, mueve(2), mueve(3), { type: 'ARRASTRE_FIN' })
  assert.deepEqual([movido.present.efectos?.[0].desde, movido.undo.length], [3, 1])
  const vacio = pasos(movido, { type: 'MUTAR', fn: (p) => ({ ...p, efectos: [] }) })
  assert.equal(pasos(vacio, { type: 'UNDO' }).present.efectos?.length, 1)
  assert.deepEqual(pasos(vacio, { type: 'UNDO' }, { type: 'UNDO' }).present.efectos, [ef])
})

/** Los componentes del Editor, armados para dibujarse sin navegador. */
async function editor() {
  const salida = await build({
    stdin: {
      contents: `
        import { createElement } from 'react'
        import { renderToStaticMarkup } from 'react-dom/server'
        import { LineaDeTiempo } from './LineaDeTiempo'
        import { CapaEfectos, InspectorEfecto } from './EfectosEncima'
        export { recortesDe } from './recortes-datos'
        export { medioDe } from './PanelMedios'
        globalThis.window ??= { devicePixelRatio: 1 }
        const reloj = { get: () => 0, set() {}, oir: () => () => {} }
        const base = { sessionId: 's', duracion: 0, reloj, escenas: [], piezas: [], pistas: [], sinEscenas: '', editar: {} }
        const html = (que, props) => renderToStaticMarkup(createElement(que, props))
        export const linea = (props) => html(LineaDeTiempo, { ...base, ...props })
        export const capa = (props) => html(CapaEfectos, props)
        export const inspector = (efecto) => html(InspectorEfecto, { efecto })`,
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

test('se guardan siempre, tienen su fila, y el monitor dibuja solo los que se ven', async () => {
  const { recortesDe, medioDe, linea, capa, inspector } = await editor()
  const foto: SnapshotEdicion = { ajustes: {}, orden: [], audios: [] }
  assert.deepEqual(recortesDe({ ...foto, efectos: [efecto()] }).efectos, [efecto()])
  assert.deepEqual(recortesDe(foto).efectos, [], 'sin la clave, el servidor deja los de antes')
  const medio = { tipo: 'efecto', efecto: 'cine' }
  assert.deepEqual(medioDe(JSON.stringify(medio)), medio, 'se suelta en la línea')

  assert.doesNotMatch(linea({}), /Efectos/)
  const ef = { id: 'ef-1', tipo: 'efecto', texto: NOMBRES_EFECTO.cine, desde: 1, hasta: 4, fila: 1 }
  const con = linea({ efectos: [ef], textoElegido: 'ef-1' })
  assert.match(con, /<span>Efectos<\/span>/)
  assert.match(con, /class="texto-clip efecto elegida" style="left:20px;width:60px;top:28px"/)
  assert.match(con, /aria-label="Efecto «Barras de cine»"/)

  const video = { ancho: 1080, alto: 1920 }
  const monitor = { efectos: [efecto(), efecto({ id: 'b', desde: 4, hasta: 9 })], marco: { ancho: 90, alto: 160 } }
  const lienzos = (t: number) => capa({ ...monitor, video, fps: 30, t }).match(/<canvas/g)?.length ?? 0
  assert.deepEqual([0, 2, 5, 7, 9].map(lienzos), [0, 1, 2, 1, 0])

  // Cada uno enseña sus ajustes con sus topes, y la viñeta dice que no es el filtro del clip.
  assert.match(inspector(efecto({ tipo: 'estelas' })), /Intensidad.*max="300".*type="color" value="#f{6}"/)
  assert.match(inspector(efecto({ tipo: 'cine' })), /Alto de cada barra.*min="1" max="50"/)
  assert.match(inspector(efecto()), /filtro «Viñeta» de un clip/)
  assert.match(inspector(efecto()), /disabled="">Restablecer/)
  assert.doesNotMatch(inspector(efecto({ params: { intensidad: 1 } })), /disabled/)
})
