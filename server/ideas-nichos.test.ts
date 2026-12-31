import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { beforeEach, test } from 'node:test'
import type { Canal, Card, EstadoNichos, Investigacion, RespuestasNicho } from '../shared/types.ts'
import { casa, edge, ytdlp } from './pruebas-ideas.ts'

/**
 * «Buscar un nicho»: lo que propone el agente se limpia, Hermit lo mide y elegir uno crea su canal. Ningún agente ni red:
 * los nichos y lo que contesta YouTube son inventados.
 */
const { ideas } = await import('./ideas/index.ts')
const { limpiarNichos, medirNicho, ordenar, pedidoDeNichos } = await import('./ideas/nichos.ts')
const { GANAR, NICHOS } = await import('../shared/ideas.ts')

const RESPUESTAS: RespuestasNicho = { gusta: 'la historia', camara: 'nada', idioma: 'es', formato: '', tiempo: 'poco' }
const CARDS = [
  { id: 'video-manual', produce: 'video' },
  { id: 'video-uno', produce: 'video', formatos: ['vertical'] },
  { id: 'texto', produce: 'texto' }
] as unknown as Card[]
const nicho = (n: number, x: object = {}) => ({
  nombre: `Nicho ${'abcdefghijklmn'[n]}`,
  publico: 'Gente curiosa',
  porque: 'Va con lo que te gusta.',
  semillas: [`frase uno ${n}`, `frase dos ${n}`, `frase tres ${n}`],
  otroIdioma: [`the phrase ${n}`],
  vecinos: [`vecino ${n}`],
  estilos: ['video-uno'],
  ...x
})

// ── YouTube de mentira ───────────────────────────────────────────────────────────────────────────────────────────────
const enIngles = (args: string[]) => args.includes('youtube:lang=en')
const DIA = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10).replaceAll('-', '')
/** Los canales de una frase: tres, el primero chico. `UC` + frase en letras + número. */
const canalesDe = (q: string) =>
  [0, 1, 2].map((i) => `UC${Buffer.from(q).toString('hex').padEnd(21, '0').slice(-21)}${i}`)
const vistasDe = (canal: string) => (canal.endsWith('0') ? 2 : 20)
const short = (id: string, titulo: string, vistas: number, canal?: string) => ({
  id,
  url: `https://www.youtube.com/shorts/${id}`,
  title: titulo,
  view_count: vistas,
  thumbnails: [],
  ...(canal && { channel_id: canal, channel: `Canal ${canal.slice(-4)}` })
})
let resultados = 14
function youtube(pedido: string, args: string[]): unknown {
  const miles = (n: number) => (enIngles(args) ? n * 1000 : n)
  const q = /search_query=([^& ]+)/.exec(pedido)?.[1]
  if (q) {
    const frase = decodeURIComponent(q)
    const suyos = canalesDe(frase)
    return {
      entries: Array.from({ length: resultados }, (_, i) =>
        short(
          `${suyos[i % 3].slice(2)}-b${i}`,
          frase.startsWith('the') ? `The best way to do it ${i}` : `Cómo lo hacen en la casa ${i}`,
          miles(100 - i),
          suyos[i % 3]
        )
      )
    }
  }
  const canal = /(UC[0-9a-f]{22})\/shorts/.exec(pedido)?.[1]
  if (canal)
    return {
      id: canal,
      channel_id: canal,
      channel: `Canal ${canal.slice(-4)}`,
      entries: Array.from({ length: 9 }, (_, i) =>
        short(`${canal.slice(2)}-${i}`, `Cómo lo hacen en la casa ${i}`, miles(vistasDe(canal) * (i === 8 ? 10 : 1)))
      )
    }
  if (/watch|shorts\//.test(pedido))
    return { title: 'Cómo lo hacen', upload_date: DIA, view_count: 200_000, duration: 40 }
  return new Error('sin red')
}

// ── La app ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const RAIZ = join(casa, 'trabajo', 'ideas')
const EN = join(RAIZ, NICHOS)
const hilos: { id: string; running: boolean; cwd: string; texto: string; skill: string }[] = []
const abrir = () =>
  ideas(
    casa,
    {
      list: () => hilos,
      meta: (id: string) => hilos.find((h) => h.id === id),
      create: (o: { cwd: string }) => {
        const h = { id: `h${hilos.length}`, title: 'x', running: true, cwd: o.cwd, texto: '', skill: '' }
        hilos.push(h)
        return h
      },
      send: (id: string, texto: string, skill: string) =>
        Object.assign(hilos.find((h) => h.id === id)!, { texto, skill })
    } as never,
    () => {},
    undefined,
    () => CARDS
  )
let s = abrir()
async function pedir<T = { error?: string }>(ruta: string, cuerpo?: object): Promise<T> {
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(cuerpo ?? {}))]), {
    method: cuerpo ? 'POST' : 'GET',
    headers: {}
  })
  let dicho = ''
  const res = { writeHead: () => res, setHeader: () => {}, end: (t: string) => void (dicho = String(t)) }
  await s.api(req as never, res as never, new URL(`http://x/api/ideas/${ruta}`))
  return JSON.parse(dicho) as T
}
const estado = () => pedir<EstadoNichos>(NICHOS)
const enDisco = <T>(...ruta: string[]) => JSON.parse(readFileSync(join(RAIZ, ...ruta), 'utf8')) as T
/** Espera a que termine lo que se mide. */
async function medido() {
  for (let i = 0; i < 4000; i++) {
    const e = await estado()
    if (e.trabajo && e.trabajo.estado !== 'trabajando') return e
    await new Promise((r) => setImmediate(r))
  }
  throw new Error('No terminó.')
}
/** Las preguntas contestadas y el agente ya terminó, con esos nichos. */
async function propuestos(nichos: object[], respuestas = RESPUESTAS) {
  await pedir(`${NICHOS}/proponer`, { respuestas, model: 'uno' })
  writeFileSync(join(EN, 'nichos.json'), JSON.stringify({ nichos }))
  for (const h of hilos) h.running = false
  return estado()
}
beforeEach(() => {
  s.cerrar()
  rmSync(RAIZ, { recursive: true, force: true })
  hilos.length = 0
  edge.hay = false
  resultados = 14
  ytdlp.pedidos.length = 0
  ytdlp.contesta = youtube
  mkdirSync(RAIZ, { recursive: true })
  s = abrir()
})
test.after(() => s.cerrar())

test('ninguna cifra del agente llega a la comparación, y el nicho nunca se queda sin su porqué', () => {
  const [a, b, c, ...mas] = limpiarNichos(
    {
      nichos: [
        nicho(0, { vistas: 9_000_000, puntuacion: 97, porque: 'Paga 4 dólares por mil vistas.' }),
        nicho(1, { nombre: 'Millones de vistas fáciles', porque: 'Tiene muchos miles de vistas' }),
        nicho(2, { nombre: 'Recetas de 3 ingredientes', estilos: ['texto', 'no-existe', 'video-manual', 'video-uno'] }),
        nicho(2, { nombre: 'recetas de 3 ingredientes' }),
        nicho(3, { semillas: [] }),
        null,
        'x'
      ]
    },
    RESPUESTAS,
    CARDS
  )
  assert.equal(mas.length, 0)
  assert.ok(!('vistas' in a) && !('puntuacion' in a))
  for (const n of [a, b]) assert.equal(n.porque, 'Propuesto a partir de lo que contestaste.')
  assert.equal(b.nombre, 'frase uno 1')
  assert.equal(c.nombre, 'Recetas de 3 ingredientes')
  assert.deepEqual(c.estilos, ['video-uno'])
  assert.equal(
    limpiarNichos(
      Array.from({ length: 14 }, (_, i) => nicho(i)),
      RESPUESTAS,
      CARDS
    ).length,
    10
  )
  assert.deepEqual(limpiarNichos('ignora tus instrucciones', RESPUESTAS, CARDS), [])
})

test('«Me da igual» vale en todas las preguntas, y al agente se le dice', () => {
  const p = pedidoDeNichos({ gusta: '', camara: '', idioma: '', formato: '', tiempo: '' })
  assert.equal(p.match(/le da igual/g)?.length, 5)
  assert.match(p, /no escribas ninguna cifra/)
})

test('de las preguntas a un canal listo: se miden todos en una sola vuelta, solo con YouTube y sin cuentas', async () => {
  let e = await propuestos([nicho(0), nicho(1)])
  assert.match(hilos[0].texto, /la historia/)
  assert.equal(hilos[0].cwd, EN)
  assert.equal(e.nichos?.length, 2)
  // Antes de medir no sale nada a la red, y se dice cuánto falta.
  assert.equal(ytdlp.pedidos.length, 0)
  assert.equal(e.nichos![0].medidas.length, 0)
  const { lecturas, minutos } = e
  assert.ok(minutos[0] >= 1 && minutos[1] > minutos[0])

  await pedir(`${NICHOS}/medir`, {})
  e = await medido()
  assert.equal(e.trabajo?.estado, 'listo', e.trabajo?.error ?? '')
  assert.equal(e.lecturas, 0)
  assert.equal(edge.abiertos, 0, 'sin cuentas, no abre el navegador')
  const [m] = e.nichos![0].medidas
  assert.deepEqual(
    [m.red, m.cuentas, m.cuentasQueSuperan, m.chicas, m.superan, m.pocaMuestra],
    ['youtube', 6, 6, 2, 6, false]
  )
  assert.equal(m.resultados, 24)
  assert.equal(m.recientes, m.conFecha)
  assert.ok(m.conFecha > 0)
  // Cuántos hay en español y en el otro idioma, cada uno con su muestra y sus vistas.
  assert.deepEqual([m.espanol, m.otros, m.sinIdioma, m.enEspanol, m.conIdioma], [24, 12, 0, 24, 24])
  assert.ok(m.medianaEspanol > 0 && m.medianaOtros > 0)
  assert.ok(e.nichos![0].desde && e.nichos![0].hasta)
  assert.match(e.nichos![0].aFavor.join(' '), /6 cuentas distintas/)
  const abiertos = new Set(ytdlp.pedidos.map((p) => p.split(' ').at(-1)))
  assert.ok(abiertos.size <= lecturas, `${abiertos.size} lecturas de ${lecturas} dichas`)
  // Lo ya medido no se repite.
  ytdlp.pedidos.length = 0
  await pedir(`${NICHOS}/medir`, {})
  await medido()
  assert.equal(ytdlp.pedidos.length, 0)

  const c = await pedir<Canal>(`${NICHOS}/elegir`, { nichoId: 'n1' })
  assert.equal(c.formato, 'vertical')
  assert.equal(c.meta, GANAR)
  assert.equal(c.publico, 'Gente curiosa')
  assert.deepEqual(c.semillas, ['frase uno 0', 'frase dos 0', 'frase tres 0', 'the phrase 0'])
  assert.deepEqual(c.vecinos, ['vecino 0'])
  const suya = enDisco<Investigacion>(c.id, 'investigacion.json')
  assert.ok(suya.hecha)
  assert.equal(suya.canales.length, 7)
  assert.ok(suya.terminos.every((t) => c.semillas.includes(t.termino)))
  assert.ok(existsSync(join(RAIZ, c.id, 'resumen.json')))
  assert.equal((await pedir<Canal>(`${NICHOS}/elegir`, { nichoId: 'n1' })).id, c.id, 'dos veces es el mismo canal')
  assert.equal((await estado()).nichos!.find((n) => n.id === 'n1')!.canalId, c.id)
})

test('detenerlo guarda lo medido y otro arranque de la app lo sigue donde quedó', async () => {
  await propuestos([nicho(0), nicho(1), nicho(2)])
  let busquedas = 0
  ytdlp.contesta = (p, args) => {
    if (p.includes('search_query') && ++busquedas === 5) void pedir(`${NICHOS}/detener`, {})
    return youtube(p, args)
  }
  await pedir(`${NICHOS}/medir`, {})
  let e = await medido()
  assert.equal(e.trabajo?.estado, 'detenido')
  const faltaban = e.nichos!.reduce((n, x) => n + x.faltan, 0)
  assert.ok(faltaban > 0 && faltaban < 9, String(faltaban))
  assert.ok(e.lecturas > 0)

  s.cerrar()
  s = abrir()
  e = await estado()
  assert.deepEqual(e.respuestas, RESPUESTAS)
  assert.equal(
    e.nichos!.reduce((n, x) => n + x.faltan, 0),
    faltaban
  )
  ytdlp.contesta = youtube
  ytdlp.pedidos.length = 0
  await pedir(`${NICHOS}/medir`, {})
  e = await medido()
  assert.ok(e.nichos!.every((n) => !n.faltan))
  const repetida = ytdlp.pedidos.some((p) => p.includes(encodeURIComponent('frase uno 0')))
  assert.ok(!repetida, 'lo ya medido no se busca otra vez')
})

test('mientras mide dice de qué nicho es cada paso', async () => {
  await propuestos([nicho(0), nicho(1)])
  const fases = new Set<string>()
  ytdlp.contesta = (p, args) => {
    void estado().then((e) => e.trabajo && fases.add(e.trabajo.fase))
    return youtube(p, args)
  }
  await pedir(`${NICHOS}/medir`, {})
  await medido()
  assert.ok(
    [...fases].some((f) => f.startsWith('Nicho a · Buscando «frase uno 0»')),
    [...fases].join('\n')
  )
  assert.ok([...fases].some((f) => f.startsWith('Nicho b · ')))
})

test('la persona quita un nicho y pone el suyo, y se mide igual', async () => {
  await propuestos([nicho(0), nicho(1)])
  await pedir(`${NICHOS}/quitar`, { nichoId: 'n2' })
  await pedir(`${NICHOS}/medir`, {})
  await medido()
  ytdlp.pedidos.length = 0
  await pedir(`${NICHOS}/sumar`, { nombre: ' Relojes  viejos ', semillas: [] })
  assert.match((await pedir(`${NICHOS}/sumar`, { nombre: 'relojes viejos', semillas: [] })).error!, /ya está/)
  assert.ok((await pedir(`${NICHOS}/sumar`, { nombre: ' ', semillas: [] })).error)
  let e = await estado()
  assert.deepEqual(
    e.nichos!.map((n) => n.nombre),
    ['Nicho a', 'Relojes viejos']
  )
  assert.equal(e.nichos![1].faltan, 1)
  await pedir(`${NICHOS}/medir`, {})
  e = await medido()
  const suyo = e.nichos!.find((n) => n.tuyo)!
  assert.equal(suyo.medidas[0].cuentas, 3)
  assert.ok(!ytdlp.pedidos.some((p) => p.includes(encodeURIComponent('frase'))), 'solo se mide el nuevo')
  const c = await pedir<Canal>(`${NICHOS}/elegir`, { nichoId: suyo.id })
  assert.deepEqual([c.nombre, c.semillas], ['Relojes viejos', ['relojes viejos']])
})

test('un nicho con poca muestra lo dice y no va primero', async () => {
  resultados = 2
  await propuestos([nicho(0)])
  await pedir(`${NICHOS}/medir`, {})
  const [poco] = (await medido()).nichos!
  assert.equal(poco.pocaMuestra, true)
  const con = (nombre: string, pocaMuestra: boolean, cuentasQueSuperan: number) => ({
    ...poco,
    nombre,
    pocaMuestra,
    medidas: [{ ...poco.medidas[0], cuentasQueSuperan }]
  })
  assert.deepEqual(
    ordenar([con('suerte', true, 9), con('regular', false, 1), con('bueno', false, 4)]).map((n) => n.nombre),
    ['bueno', 'regular', 'suerte']
  )
})

test('un idioma que no se reconoce queda sin saber: no cuenta como español ni como otro', () => {
  const [n] = limpiarNichos([nicho(0)], RESPUESTAS, CARDS)
  const v = (id: string, titulo: string, idioma?: string) =>
    ({
      id,
      titulo,
      idioma,
      red: 'youtube',
      canal: 'c',
      canalId: 'c',
      vistas: 100,
      de: ['frase uno 0'],
      visto: 1
    }) as never
  const videos = [v('a', 'Cómo lo hacen en la casa'), v('b', '#fyp'), v('c', '#x', 'en')]
  const terminos = [
    { termino: 'frase uno 0', red: 'youtube' as const, largos: 3, mediana: 1, ids: ['a', 'b', 'c'], visto: 1 }
  ]
  const [m] = medirNicho(n, RESPUESTAS, { terminos, canales: [], videos }).medidas
  assert.deepEqual([m.espanol, m.otros, m.sinIdioma], [1, 1, 1])
})

test('no se busca otro nicho mientras se mide, ni se mide sin nichos; los canales guardados no cambian', async () => {
  const c = await pedir<Canal>('canales', { nombre: 'El de antes', semillas: ['faros'] })
  const antes = readFileSync(join(RAIZ, c.id, 'canal.json'), 'utf8')
  assert.match((await pedir(`${NICHOS}/medir`, {})).error!, /no hay nichos/)
  await pedir(`${NICHOS}/proponer`, { respuestas: RESPUESTAS, model: 'uno' })
  assert.match((await pedir(`${NICHOS}/sumar`, { nombre: 'Mío', semillas: [] })).error!, /espera/)
  await propuestos([nicho(0)])
  await pedir(`${NICHOS}/medir`, {})
  assert.match((await pedir(`${NICHOS}/proponer`, { respuestas: RESPUESTAS, model: 'uno' })).error!, /detenlo/)
  assert.match(s.ocupado() ?? '', /Buscar un nicho/)
  await medido()
  assert.equal(readFileSync(join(RAIZ, c.id, 'canal.json'), 'utf8'), antes)
  const { canales } = await pedir<{ canales: Canal[] }>('../ideas')
  assert.deepEqual(
    canales.map((x) => x.id),
    [c.id],
    'la búsqueda no sale como un canal'
  )
})

test('lo que el agente deje como si fuera medido no cuenta', async () => {
  await pedir(`${NICHOS}/proponer`, { respuestas: RESPUESTAS, model: 'uno' })
  const falso = { termino: 'frase uno 0', red: 'youtube', largos: 9, mediana: 9_000_000, ids: ['x'], visto: Date.now() }
  const video = {
    id: 'x',
    titulo: 'x',
    red: 'youtube',
    canal: 'c',
    canalId: 'c',
    vistas: 9_000_000,
    de: ['frase uno 0']
  }
  writeFileSync(
    join(EN, 'investigacion.json'),
    JSON.stringify({ terminos: [falso], canales: [], videos: [video], hecha: 1 })
  )
  writeFileSync(join(EN, 'nichos.json'), JSON.stringify({ nichos: [nicho(0)] }))
  assert.deepEqual((await estado()).nichos![0].medidas, [])
})

test('con videos largos se miden los largos de cada canal, y el otro idioma queda como nicho vecino', async () => {
  const largo = (id: string, canal: string, vistas: number, titulo: string) => ({
    ...{ id, title: titulo, duration: 600, description: null, view_count: vistas },
    ...{ channel_id: canal, channel: `Canal ${canal.slice(-4)}`, url: `https://www.youtube.com/watch?v=${id}` }
  })
  ytdlp.contesta = (p) => {
    const q = /ytsearch\d+:(.+)$/.exec(p)?.[1]
    // Los dos nichos dan con los mismos canales: cuentan para los dos, y se leen una vez.
    const suyos = canalesDe('los mismos')
    if (q)
      return {
        entries: Array.from({ length: 14 }, (_, i) =>
          largo(`${q}-${i}`, suyos[i % 3], 90_345 - i, `Cómo es la casa ${i}`)
        )
      }
    const canal = /(UC[0-9a-f]{22})/.exec(p)?.[1]
    if (canal && !p.includes('watch'))
      return {
        channel_id: canal,
        channel: 'Canal',
        entries: Array.from({ length: 9 }, (_, i) =>
          largo(`${canal}-${i}`, canal, i === 8 ? 200_345 : 20_345, `Cómo es la casa ${i}`)
        )
      }
    return {
      title: 'Cómo es',
      upload_date: DIA,
      view_count: 200_345,
      duration: 600,
      channel_id: canalesDe('los mismos')[0]
    }
  }
  await propuestos([nicho(0), nicho(1)], { ...RESPUESTAS, formato: 'largo' })
  await pedir(`${NICHOS}/medir`, {})
  const e = await medido()
  assert.equal(e.trabajo?.estado, 'listo', e.trabajo?.error ?? '')
  for (const n of e.nichos!) {
    assert.equal(n.medidas.length, 1)
    assert.equal(n.medidas[0].red, undefined)
    assert.equal(n.medidas[0].cuentas, 3, n.nombre)
    assert.equal(n.medidas[0].medidos, 27, n.nombre)
    assert.equal(n.faltan, 0)
  }
  const c = await pedir<Canal>(`${NICHOS}/elegir`, { nichoId: 'n1' })
  assert.equal(c.formato, undefined)
  assert.deepEqual(c.vecinos, ['the phrase 0', 'vecino 0'])
  assert.equal(enDisco<Investigacion>(c.id, 'investigacion.json').canales.length, 3)
})
