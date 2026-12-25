import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { ESTILOS_IMAGEN } from '../../shared/estilos-imagen.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import {
  alBorrar,
  alDeshacer,
  avisoDeImagen,
  CLAVE_FILTROS,
  claveChat,
  conNombres,
  detalleDeVideo,
  type Elemento,
  enlaceAlEditor,
  filtrando,
  filtrar,
  filtrarVideos,
  FILTROS_INICIALES,
  focoTrasBorrar,
  guardarFiltros,
  hayQueCargarTodo,
  leerFiltros,
  moverEnRejilla,
  NOMBRE_MAXIMO,
  nombreDeVideo,
  nombreNuevo,
  pedirOtraPagina,
  pideImagenes,
  podarOcultas,
  sinOcultas,
  teclaEditor,
  textoBorradas,
  textoCuenta,
  unir,
  vecino,
  videoPedido
} from './biblioteca-imagenes.ts'
import { textos } from './textos/index.ts'

afterEach(() => ponerIdioma('es-419'))

const estudio = (n: number, fecha: number, extra: Partial<Elemento> = {}): Elemento => ({
  clave: `e${n}`,
  origen: 'estudio',
  fecha,
  titulo: `Estudio ${n}`,
  ...extra
})
const chat = (n: number, fecha: number, extra: Partial<Elemento> = {}): Elemento => ({
  clave: claveChat(`/trabajo/imagenes/tanda-01/c${n}.png`),
  origen: 'chat',
  fecha,
  titulo: `Chat ${n}`,
  ...extra
})
const claves = (l: Elemento[]) => l.map((e) => e.clave)

test('las dos fuentes se unen en una sola lista, de la más nueva a la más vieja', () => {
  const e = [estudio(1, 900), estudio(2, 700), estudio(3, 500)]
  const c = [chat(1, 800), chat(2, 600), chat(3, 100)]
  assert.deepEqual(claves(unir(e, c, true)), ['e1', c[0].clave, 'e2', c[1].clave, 'e3', c[2].clave])
})

test('con páginas del estudio por llegar, las de los chats más viejas que la última llegada esperan', () => {
  const pagina1 = [estudio(1, 900), estudio(2, 700)]
  const c = [chat(1, 800), chat(2, 600), chat(3, 100)]
  // La 600 podría ir detrás de una del estudio que aún no llegó (650, por ejemplo): no se enseña todavía.
  assert.deepEqual(claves(unir(pagina1, c, false)), ['e1', c[0].clave, 'e2'])
  const pagina2 = [...pagina1, estudio(3, 650), estudio(4, 300)]
  assert.deepEqual(claves(unir(pagina2, c, true)), ['e1', c[0].clave, 'e2', 'e3', c[1].clave, 'e4', c[2].clave])
  // Sin nada del estudio todavía y con páginas por llegar, nada de los chats se puede colocar.
  assert.deepEqual(unir([], c, false), [])
})

test('el empate de fecha se ordena siempre igual', () => {
  const a = unir([estudio(1, 500)], [chat(1, 500)], true)
  const b = unir([estudio(1, 500)], [chat(1, 500)], true)
  assert.deepEqual(claves(a), claves(b))
  assert.equal(a.length, 2)
})

test('el filtro de origen, el de forma y el orden', () => {
  const l = unir(
    [estudio(1, 900, { forma: 'cuadrada' }), estudio(2, 700, { forma: 'vertical' })],
    [chat(1, 800, { forma: 'horizontal' }), chat(2, 600)],
    true
  )
  const f = FILTROS_INICIALES
  assert.equal(filtrar(l, f, '').length, 4)
  assert.deepEqual(claves(filtrar(l, { ...f, origen: 'estudio' }, '')), ['e1', 'e2'])
  assert.deepEqual(claves(filtrar(l, { ...f, origen: 'chat' }, '')), [l[1].clave, l[3].clave])
  // Una de los chats sin medir todavía se ve en cualquier forma: al medirla, se coloca sola.
  assert.deepEqual(claves(filtrar(l, { ...f, forma: 'vertical' }, '')), ['e2', l[3].clave])
  assert.deepEqual(claves(filtrar(l, { ...f, orden: 'antiguas' }, '')), claves(l).reverse())
  assert.deepEqual(claves(filtrar(l, { origen: 'estudio', forma: 'cuadrada', orden: 'antiguas' }, '')), ['e1'])
})

test('la búsqueda mira el prompt y el título, sin mayúsculas ni tildes, y pide cada palabra', () => {
  const l = [
    estudio(1, 900, { titulo: 'Un gato en la playa', prompt: 'Un gato en la playa' }),
    chat(1, 800, { titulo: 'Montaña al amanecer', prompt: 'Cumbre nevada, luz cálida' }),
    chat(2, 700, { titulo: 'Retrato', prompt: undefined })
  ]
  const f = FILTROS_INICIALES
  assert.deepEqual(claves(filtrar(l, f, 'GATO')), ['e1'])
  assert.deepEqual(claves(filtrar(l, f, 'montana')), [l[1].clave])
  assert.deepEqual(claves(filtrar(l, f, 'calida cumbre')), [l[1].clave])
  assert.deepEqual(claves(filtrar(l, f, 'gato montaña')), [])
  assert.equal(filtrar(l, f, '   ').length, 3)
  assert.deepEqual(claves(filtrar(l, { ...f, origen: 'chat' }, 'retrato')), [l[2].clave])
})

test('cuándo se está filtrando y cuándo hay que traer todo el estudio', () => {
  const f = FILTROS_INICIALES
  assert.equal(filtrando(f, ''), false)
  assert.equal(filtrando(f, '  '), false)
  assert.equal(filtrando(f, 'gato'), true)
  assert.equal(filtrando({ ...f, origen: 'chat' }, ''), true)
  assert.equal(filtrando({ ...f, forma: 'vertical' }, ''), true)
  // El orden no filtra: la cuenta sigue siendo el total.
  assert.equal(filtrando({ ...f, orden: 'antiguas' }, ''), false)
  assert.equal(hayQueCargarTodo(f, ''), false)
  assert.equal(hayQueCargarTodo({ ...f, orden: 'antiguas' }, ''), true)
  assert.equal(hayQueCargarTodo(f, 'gato'), true)
  assert.equal(hayQueCargarTodo({ ...f, forma: 'cuadrada' }, ''), true)
})

test('«Mostrar más» pide otra página solo si faltan y hacen falta', () => {
  assert.equal(pedirOtraPagina({ completo: false, largo: 40, limite: 60, todo: false }), true)
  assert.equal(pedirOtraPagina({ completo: false, largo: 60, limite: 60, todo: false }), false)
  assert.equal(pedirOtraPagina({ completo: true, largo: 10, limite: 60, todo: true }), false)
  assert.equal(pedirOtraPagina({ completo: false, largo: 200, limite: 36, todo: true }), true)
})

test('el total de la cabecera dice cuántas coinciden cuando hay filtros', () => {
  assert.equal(textoCuenta(79), '79 imágenes')
  assert.equal(textoCuenta(79, 12), '12 de 79 imágenes')
  assert.equal(textoCuenta(1, 1), '1 de 1 imagen')
  assert.equal(textoCuenta(79, 0), '0 de 79 imágenes')
})

test('anterior y siguiente en el visor, también al borde de una página', () => {
  assert.equal(vecino(3, 1, 10, true), 4)
  assert.equal(vecino(3, -1, 10, true), 2)
  assert.equal(vecino(0, -1, 10, false), null)
  assert.equal(vecino(9, 1, 10, true), null)
  // La última de lo que llegó, con más páginas por llegar: hay que pedir la siguiente.
  assert.equal(vecino(9, 1, 10, false), 'cargar')
  // Una que ya no está en la lista (se borró, o el filtro la deja fuera): no hay vecinas.
  assert.equal(vecino(-1, 1, 10, true), null)

  // De punta a punta: la página 1 acaba en la e2; la siguiente después de pedir la página 2 es la e3.
  const c = [chat(1, 800), chat(2, 600)]
  let lista = unir([estudio(1, 900), estudio(2, 700)], c, false)
  const i = lista.findIndex((e) => e.clave === 'e2')
  assert.equal(vecino(i, 1, lista.length, false), 'cargar')
  lista = unir([estudio(1, 900), estudio(2, 700), estudio(3, 650)], c, true)
  const j = vecino(i, 1, lista.length, true)
  assert.equal(typeof j === 'number' && lista[j].clave, 'e3')
  assert.equal(lista[(j as number) + 1].clave, c[1].clave)
})

test('las flechas mueven el foco por filas y columnas de la rejilla', () => {
  // 10 celdas en 4 columnas: filas 0-3, 4-7 y 8-9.
  assert.equal(moverEnRejilla(0, 'ArrowRight', 4, 10), 1)
  assert.equal(moverEnRejilla(3, 'ArrowRight', 4, 10), 4)
  assert.equal(moverEnRejilla(9, 'ArrowRight', 4, 10), 9)
  assert.equal(moverEnRejilla(0, 'ArrowLeft', 4, 10), 0)
  assert.equal(moverEnRejilla(4, 'ArrowLeft', 4, 10), 3)
  assert.equal(moverEnRejilla(1, 'ArrowDown', 4, 10), 5)
  assert.equal(moverEnRejilla(5, 'ArrowDown', 4, 10), 9)
  // Bajo la 6 no hay celda, pero hay una fila más: va a la última.
  assert.equal(moverEnRejilla(6, 'ArrowDown', 4, 10), 9)
  assert.equal(moverEnRejilla(9, 'ArrowDown', 4, 10), 9)
  assert.equal(moverEnRejilla(9, 'ArrowUp', 4, 10), 5)
  assert.equal(moverEnRejilla(2, 'ArrowUp', 4, 10), 2)
  assert.equal(moverEnRejilla(6, 'Home', 4, 10), 0)
  assert.equal(moverEnRejilla(2, 'End', 4, 10), 9)
  assert.equal(moverEnRejilla(2, 'Enter', 4, 10), null)
  // Una sola columna, y una rejilla vacía.
  assert.equal(moverEnRejilla(0, 'ArrowDown', 1, 3), 1)
  assert.equal(moverEnRejilla(0, 'ArrowDown', 4, 0), null)
})

test('los filtros y el orden se recuerdan; lo que no se entiende vuelve a lo de siempre', () => {
  const datos = new Map<string, string>()
  const usar = (localStorage: object) =>
    Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })
  usar({ getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) })
  assert.deepEqual(leerFiltros(), FILTROS_INICIALES)
  guardarFiltros({ origen: 'chat', forma: 'vertical', orden: 'antiguas' })
  assert.deepEqual(leerFiltros(), { origen: 'chat', forma: 'vertical', orden: 'antiguas' })
  datos.set(CLAVE_FILTROS, '{"origen":"otro","forma":"vertical","orden":3}')
  assert.deepEqual(leerFiltros(), { ...FILTROS_INICIALES, forma: 'vertical' })
  datos.set(CLAVE_FILTROS, 'no es json')
  assert.deepEqual(leerFiltros(), FILTROS_INICIALES)
  usar({
    getItem: () => {
      throw new Error('sin almacenamiento')
    },
    setItem: () => {
      throw new Error('sin almacenamiento')
    }
  })
  assert.deepEqual(leerFiltros(), FILTROS_INICIALES)
  assert.doesNotThrow(() => guardarFiltros(FILTROS_INICIALES))
})

// --- Borrar con deshacer y renombrar (issue 156) ---

test('el aviso dice cuántas se borraron', () => {
  assert.equal(textoBorradas(1), 'Imagen borrada')
  assert.equal(textoBorradas(3), '3 imágenes borradas')
  assert.equal(textoBorradas(1200), `${(1200).toLocaleString('es-419')} imágenes borradas`)
})

test('las borradas desaparecen de la lista al momento y vuelven al deshacer, en su mismo sitio', () => {
  const lista = [estudio(1, 900), chat(1, 800), estudio(2, 700), chat(2, 600)]
  const ocultas = new Set([chat(1, 0).clave, 'e2'])
  assert.deepEqual(claves(sinOcultas(lista, ocultas)), ['e1', chat(2, 0).clave])
  // Deshacer quita sus claves de las ocultas: vuelven por fecha, donde estaban.
  const tras = alDeshacer(ocultas, [chat(1, 0).clave, 'e2'])
  assert.equal(tras.size, 0)
  assert.deepEqual(claves(sinOcultas(lista, tras)), claves(lista))
  // Sin cambios, la misma lista (para no rehacer la rejilla).
  assert.equal(sinOcultas(lista, new Set()), lista)
})

test('las ocultas que ya no llegan de ninguna fuente se olvidan', () => {
  const ocultas = new Set(['e1', 'e2'])
  assert.deepEqual([...podarOcultas(ocultas, ['e2', 'e3'])], ['e2'])
  assert.equal(podarOcultas(ocultas, ['e1', 'e2']), ocultas)
})

test('un borrado nuevo suelta el que esperaba: un solo aviso, un solo deshacer', () => {
  const primero = { id: 1, claves: ['e1'], tokens: [{ origen: 'estudio' as const, token: 'a' }] }
  const segundo = {
    id: 2,
    claves: ['e2', 'e3'],
    tokens: [
      { origen: 'estudio' as const, token: 'b' },
      { origen: 'chat' as const, token: 'c' }
    ]
  }
  assert.deepEqual(alBorrar(null, primero), { aviso: primero, soltar: null })
  assert.deepEqual(alBorrar(primero, segundo), { aviso: segundo, soltar: primero })
})

test('tras borrar, el foco va a la tarjeta que ocupa el lugar de la primera borrada', () => {
  const antes = ['a', 'b', 'c', 'd', 'e']
  assert.equal(focoTrasBorrar(antes, new Set(['b'])), 'c')
  assert.equal(focoTrasBorrar(antes, new Set(['b', 'c'])), 'd')
  // La última: va a la de antes.
  assert.equal(focoTrasBorrar(antes, new Set(['e'])), 'd')
  assert.equal(focoTrasBorrar(antes, new Set(['d', 'e'])), 'c')
  // Marcadas sueltas: la primera que sigue y no se borró.
  assert.equal(focoTrasBorrar(antes, new Set(['a', 'c'])), 'b')
  assert.equal(focoTrasBorrar(antes, new Set(antes)), undefined)
  assert.equal(focoTrasBorrar(antes, new Set(['z'])), undefined)
})

test('renombrar: sin espacios de más; vacío o igual, nada que guardar', () => {
  assert.equal(nombreNuevo('  Mi   foto ', 'Vieja'), 'Mi foto')
  assert.equal(nombreNuevo('   ', 'Vieja'), null)
  assert.equal(nombreNuevo('Vieja', 'Vieja'), null)
  assert.equal(nombreNuevo('x'.repeat(NOMBRE_MAXIMO + 5), 'Vieja'), 'x'.repeat(NOMBRE_MAXIMO))
})

test('el nombre nuevo se ve al momento y la búsqueda lo encuentra', () => {
  const lista = [estudio(1, 900, { prompt: 'un gato' }), chat(1, 800)]
  const con = conNombres(lista, { e1: 'Portada de enero' })
  assert.equal(con[0].titulo, 'Portada de enero')
  assert.equal(con[1], lista[1])
  assert.deepEqual(claves(filtrar(con, FILTROS_INICIALES, 'enero')), ['e1'])
  // El prompt sigue sirviendo para buscarla.
  assert.deepEqual(claves(filtrar(con, FILTROS_INICIALES, 'gato')), ['e1'])
  assert.equal(conNombres(lista, {}), lista)
})

test('el editor salta a la vecina que puede abrir, con el mismo vecino que el visor', () => {
  // e1, c1, c2, e2, c3: en el editor solo se abren las del estudio.
  const lista = [estudio(1, 900), chat(1, 800), chat(2, 700), estudio(2, 600), chat(3, 500)]
  const delEstudio = (j: number) => lista[j].origen === 'estudio'
  assert.equal(vecino(0, 1, lista.length, true, delEstudio), 3)
  assert.equal(vecino(3, -1, lista.length, true, delEstudio), 0)
  assert.equal(vecino(0, -1, lista.length, true, delEstudio), null)
  // Detrás de la e2 solo quedan de los chats: con todo cargado no hay siguiente; si faltan páginas, se pide otra.
  assert.equal(vecino(3, 1, lista.length, true, delEstudio), null)
  assert.equal(vecino(3, 1, lista.length, false, delEstudio), 'cargar')
  // Hacia atrás nunca se pide otra página: las que faltan son más viejas.
  assert.equal(
    vecino(1, -1, lista.length, false, () => false),
    null
  )
  // Sin condición, el visor sigue igual: la de al lado, sea de donde sea.
  assert.equal(vecino(0, 1, lista.length, true), 1)
})

test('las teclas del editor: Esc cierra después del menú o del campo, y las flechas esperan', () => {
  const base = { modificador: false, escribiendo: false, capaAbierta: false, ocupado: false }
  assert.equal(teclaEditor({ ...base, tecla: 'Escape' }), 'cerrar')
  assert.equal(teclaEditor({ ...base, tecla: 'ArrowLeft' }), 'anterior')
  assert.equal(teclaEditor({ ...base, tecla: 'ArrowRight' }), 'siguiente')
  // Un menú o un diálogo abierto atiende su Esc y sus flechas primero.
  assert.equal(teclaEditor({ ...base, capaAbierta: true, tecla: 'Escape' }), null)
  assert.equal(teclaEditor({ ...base, capaAbierta: true, tecla: 'ArrowRight' }), null)
  // Escribiendo, Esc solo deja el campo (lo escrito sigue ahí) y las flechas son del texto.
  assert.equal(teclaEditor({ ...base, escribiendo: true, tecla: 'Escape' }), 'salir')
  assert.equal(teclaEditor({ ...base, escribiendo: true, tecla: 'ArrowLeft' }), null)
  assert.equal(teclaEditor({ ...base, escribiendo: true, tecla: 'ArrowRight' }), null)
  // Con una edición en marcha (o algo sin mandar), las flechas no cambian de imagen; Esc sí cierra.
  assert.equal(teclaEditor({ ...base, ocupado: true, tecla: 'ArrowRight' }), null)
  assert.equal(teclaEditor({ ...base, ocupado: true, tecla: 'Escape' }), 'cerrar')
  // Con Ctrl, Alt o Cmd son atajos de otros; las demás teclas no hacen nada.
  assert.equal(teclaEditor({ ...base, modificador: true, tecla: 'ArrowRight' }), null)
  assert.equal(teclaEditor({ ...base, modificador: true, tecla: 'Escape' }), null)
  assert.equal(teclaEditor({ ...base, tecla: 'a' }), null)
})

test('los videos de «Usar en video»: su nombre, su detalle, la búsqueda y la dirección que los abre en el Editor', () => {
  const ahora = new Date(2026, 5, 20, 12).getTime()
  const uno = { sesion: 'h1', titulo: 'Viaje al sur', estilo: 'Video manual', t: ahora, exportando: false }
  const deVarios = { ...uno, sesion: 'h2', titulo: 'Clips de julio', video: 'día 2', archivo: 'out/día 2.mp4' }
  assert.equal(nombreDeVideo(uno), 'Viaje al sur')
  assert.equal(nombreDeVideo(deVarios), 'día 2')
  assert.equal(detalleDeVideo(uno, ahora), 'Video manual · Hoy')
  assert.equal(detalleDeVideo({ ...uno, t: ahora - 86_400_000 }, ahora), 'Video manual · Ayer')
  assert.match(detalleDeVideo({ ...uno, t: new Date(2025, 0, 3).getTime() }, ahora), /^Video manual · 3 .*2025$/)
  assert.equal(
    detalleDeVideo({ ...deVarios, exportando: true }, ahora),
    'Clips de julio · Video manual · Hoy · Exportando'
  )
  const lista = [uno, deVarios]
  assert.deepEqual(filtrarVideos(lista, ''), lista)
  assert.deepEqual(filtrarVideos(lista, ' DIA julio'), [deVarios])
  assert.deepEqual(filtrarVideos(lista, 'nada'), [])
  // El hilo, el MP4 que se ve (si hay varios) y la pestaña Imágenes: `PanelMedios` lee el último.
  assert.equal(enlaceAlEditor(uno), '/s/h1//imagenes')
  assert.equal(enlaceAlEditor(deVarios), `/s/h2/${encodeURIComponent('out/día 2.mp4')}/imagenes`)
  assert.equal(pideImagenes(`#${enlaceAlEditor(uno)}`), true)
  assert.equal(pideImagenes(`#${enlaceAlEditor(deVarios)}`), true)
  assert.equal(videoPedido(`#${enlaceAlEditor(deVarios)}`), 'día 2')
  assert.equal(videoPedido(`#${enlaceAlEditor(uno)}`), undefined)
  assert.equal(videoPedido('#/s/h1/out%2Fa.mp4'), undefined)
  for (const otro of ['#/s/h1', '#/s/h1/out%2Fa.mp4', '#/imagenes', '']) assert.equal(pideImagenes(otro), false, otro)
})

test('un pedido en pausa enseña su hora en los dos idiomas: de su clave o, si es de antes, de su frase', () => {
  const hasta = new Date(2026, 5, 20, 14, 5).getTime()
  // `error` no trae la hora: sale de `datos`.
  for (const clave of ['imagenes.pausa', 'flow.frenada']) {
    const pedido = { error: 'Lo que sea.', clave, datos: [hasta] }
    ponerIdioma('es-419')
    assert.match(avisoDeImagen(pedido) ?? '', /^Flow pausó la generación\. .* después de las 0?2:05\sp\.\s?m\.\.$/)
    ponerIdioma('en')
    assert.match(avisoDeImagen(pedido) ?? '', /^Flow has paused image generation\. .* after 2:05\sPM\.$/)
  }
  const deAntes = [
    'Google Flow limitó temporalmente la generación. Prueba después de las 02:05 p. m. o elige ChatGPT.',
    'Google Flow limitó temporalmente la generación. Vuelve a probar después de las 02:05 p. m. o elige ChatGPT.',
    'Flow detectó actividad inusual: prueba desde las 02:05 p. m.'
  ]
  for (const error of deAntes) {
    ponerIdioma('es-419')
    assert.equal(
      avisoDeImagen({ error }),
      'Flow pausó la generación. Puedes volver a probar después de las 02:05 p. m..'
    )
    ponerIdioma('en')
    assert.equal(avisoDeImagen({ error }), 'Flow has paused image generation. You can try again after 02:05 p. m.')
  }
  assert.equal(avisoDeImagen({ error: 'Unusual activity' }), 'Flow has temporarily paused image generation.')
  assert.equal(avisoDeImagen({ error: 'ChatGPT didn’t finish.', clave: 'imagenes.chatgptSinTerminar' }), null)
  assert.equal(avisoDeImagen({}), null)
})

test('la biblioteca cuenta, borra y fecha en inglés; los nombres son los de la persona', () => {
  ponerIdioma('en')
  assert.equal(textoCuenta(1), '1 image')
  assert.equal(textoCuenta(1600, 1200), '1,200 of 1,600 images')
  assert.equal(textoBorradas(1), 'Image deleted')
  assert.equal(textoBorradas(3), '3 images deleted')
  const ahora = new Date(2026, 5, 20, 12).getTime()
  const video = { sesion: 'h', titulo: 'Clips de julio', video: 'día 2', estilo: 'Manual', t: ahora, exportando: true }
  assert.equal(nombreDeVideo(video), 'día 2')
  assert.equal(detalleDeVideo(video, ahora), 'Clips de julio · Manual · Today · Exporting')
  assert.match(detalleDeVideo({ ...video, t: new Date(2025, 0, 3).getTime() }, ahora), /Jan 3, 2025/)
})

test('en español, el menú de estilos enseña la misma guía que lee el modelo', () => {
  const { libre, ...estilos } = textos('imagenes').estilos
  assert.equal(libre, 'Solo tu descripción')
  for (const [id, texto] of Object.entries(estilos))
    assert.equal(texto, ESTILOS_IMAGEN[id as keyof typeof estilos].guia)
  assert.deepEqual(Object.keys(textos('imagenes').estilos), Object.keys(ESTILOS_IMAGEN))
})
