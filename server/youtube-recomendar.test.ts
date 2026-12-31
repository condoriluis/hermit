import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import test, { afterEach, type TestContext } from 'node:test'
import { type IdiomaPieza, ponerIdioma } from '../shared/idioma.ts'
import type { ReferenciaYoutube } from '../shared/youtube.ts'
import { guardar, huella } from './disco.ts'
import {
  enlacesYoutube,
  recomendacionesYoutube,
  validarDescripcionYoutube,
  validarRecomendacion
} from './youtube-recomendar.ts'

afterEach(() => ponerIdioma('es-419'))

test('la descripción respeta los bytes de YouTube y solo enlaza fuentes verificadas', () => {
  const fuente = 'https://www.youtube.com/watch?v=referencia1'
  assert.deepEqual(enlacesYoutube(`Fuente: (${fuente}).`), [fuente])
  assert.equal(
    validarDescripcionYoutube({ texto: `Una prueba real.\nFuente: ${fuente}`, razon: 'Resumen del guion' }, [fuente])
      .texto,
    `Una prueba real.\nFuente: ${fuente}`
  )
  assert.throws(() => validarDescripcionYoutube({ texto: '🔥'.repeat(1300), razon: '' }, []), /5000 bytes/)
  assert.throws(() => validarDescripcionYoutube({ texto: '<b>Video</b>', razon: '' }, []), /sin HTML/)
  assert.throws(
    () => validarDescripcionYoutube({ texto: 'Compra en https://inventado.example/venta', razon: '' }, [fuente]),
    /enlace/
  )
})

test('acepta recomendaciones de varios videos, ejecuta dos a la vez y continúa aunque falle uno', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-cola-'))
  // Sin tu carpeta de trabajo real: las investigaciones de Ideas no deben colarse en la prueba.
  process.env.HERMIT_TRABAJO = join(app, 'trabajo')
  let servicio: ReturnType<typeof recomendacionesYoutube> | undefined
  const liberar = new Map<string, () => void>()
  t.after(async () => {
    delete process.env.HERMIT_TRABAJO
    for (const ok of liberar.values()) ok()
    const fin = Date.now() + 10_000
    while (servicio?.ocupado() && Date.now() < fin) {
      for (const ok of liberar.values()) ok()
      await new Promise((ok) => setTimeout(ok, 20))
    }
    assert.equal(servicio?.ocupado(), null)
    assert.ok(app.startsWith(base + sep))
    rmSync(app, { recursive: true, force: true })
  })
  const videos = ['red', 'blue', 'gray', 'green'].map((color, i) => {
    const folder = join(app, `episodio-${i}`)
    mkdirSync(folder)
    const ruta = join(folder, 'video.mp4')
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `color=c=${color}:s=320x180:d=1`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        ruta
      ],
      { windowsHide: true }
    )
    guardar(
      join(folder, 'guion.md'),
      '# Una prueba de editor\n' +
        'El guion muestra una prueba de crear un editor con Claude y su resultado. '.repeat(5)
    )
    return { cardId: 'prueba', ruta, archivo: 'video.mp4', titulo: `Video ${i}`, src: '', t: i }
  })
  const hs = videos.map((v) => huella(v.ruta))
  const planes: string[] = []
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9])))
  servicio = recomendacionesYoutube(
    app,
    async (recurso) =>
      recurso === 'search'
        ? { items: [{ id: { videoId: ref.id } }] }
        : recurso === 'videos'
          ? {
              items: [
                {
                  id: ref.id,
                  snippet: {
                    title: ref.titulo,
                    channelTitle: ref.canal,
                    channelId: ref.canalId,
                    publishedAt: '2025-01-01'
                  },
                  statistics: { viewCount: '1500' },
                  contentDetails: { duration: 'PT6M' }
                }
              ]
            }
          : { items: [] },
    async (model, cwd, _prompt, _imagenes, esquema, effort) => {
      const h = basename(cwd)
      assert.equal(model, `modelo-${hs.indexOf(h)}`)
      assert.equal(effort, hs.indexOf(h) === 2 ? 'high' : 'low')
      if ((esquema?.properties as Record<string, unknown>)?.consultas) {
        planes.push(h)
        await new Promise<void>((ok) => liberar.set(h, ok))
        if (h === hs[0]) throw new Error('Fallo de un video de prueba')
        return JSON.stringify({ tema: 'Editor con Claude', consultas: ['Claude editor'], hechos: [] })
      }
      const p = propuesta()
      p.titulo.principal = `Título del video ${hs.indexOf(h)}`
      return JSON.stringify(p)
    },
    async () => null
  )
  const card = { id: 'prueba', title: 'Prueba', description: '', cwd: app }
  for (const [i, v] of videos.entries())
    servicio.iniciar(v, card, `modelo-${i}`, [], undefined, null, {
      tipo: i % 2 ? 'miniatura' : 'titulo',
      effort: i === 2 ? 'high' : 'low'
    })
  assert.equal(servicio.estado(hs[0])?.estado, 'trabajando')
  assert.equal(servicio.estado(hs[1])?.estado, 'trabajando')
  assert.equal(servicio.estado(hs[2])?.estado, 'cola')
  assert.equal(servicio.estado(hs[2])?.posicion, 1)
  assert.equal(servicio.estado(hs[3])?.posicion, 2)
  assert.equal(servicio.iniciar(videos[2], card, 'otro-modelo', []).estado, 'cola')
  const disco = JSON.parse(readFileSync(join(app, 'data', 'youtube', 'recomendaciones.json'), 'utf8'))
  assert.equal(disco[hs[2]].pendiente.model, 'modelo-2')
  assert.equal(disco[hs[2]].pendiente.pedido.effort, 'high')
  const esperar = async (condicion: () => boolean) => {
    const fin = Date.now() + 10_000
    while (!condicion() && Date.now() < fin) await new Promise((ok) => setTimeout(ok, 20))
    assert.ok(condicion())
  }
  await esperar(() => planes.length === 2)
  assert.deepEqual(new Set(planes), new Set(hs.slice(0, 2)))
  liberar.get(hs[0])!()
  await esperar(() => planes.includes(hs[2]))
  assert.equal(servicio.estado(hs[0])?.estado, 'error')
  assert.equal(servicio.estado(hs[3])?.posicion, 1)
  liberar.get(hs[1])!()
  await esperar(() => planes.includes(hs[3]))
  liberar.get(hs[2])!()
  liberar.get(hs[3])!()
  await esperar(() => !servicio!.ocupado())
  assert.equal(planes.length, 4)
  for (const i of [1, 2, 3]) assert.equal(servicio.estado(hs[i])?.resultado?.titulo.principal, `Título del video ${i}`)
})

test('retoma la cola guardada al abrir Hermit y rechaza versiones que cambiaron mientras esperaban', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-retomar-'))
  process.env.HERMIT_TRABAJO = join(app, 'trabajo')
  t.after(() => {
    delete process.env.HERMIT_TRABAJO
    assert.ok(app.startsWith(base + sep))
    rmSync(app, { recursive: true, force: true })
  })
  mkdirSync(join(app, 'data', 'youtube'), { recursive: true })
  guardar(join(app, 'video-a.mp4'), 'Archivo de prueba a')
  guardar(join(app, 'video-b.mp4'), 'Archivo de prueba b')
  const va = { cardId: 'prueba', ruta: join(app, 'video-a.mp4'), archivo: 'video-a.mp4', titulo: 'A', src: '', t: 0 }
  const vb = { ...va, ruta: join(app, 'video-b.mp4'), archivo: 'video-b.mp4', titulo: 'B' }
  const ha = huella(va.ruta),
    hb = huella(vb.ruta)
  const entrada = (v: typeof va) => ({
    v,
    model: 'modelo-elegido',
    contexto: 'Contenido de la prueba'.repeat(20),
    pedido: { tipo: 'descripcion', titulo: v.titulo, effort: 'low' }
  })
  guardar(
    join(app, 'data', 'youtube', 'recomendaciones.json'),
    JSON.stringify({
      [ha]: { estado: 'trabajando', fase: '', orden: 1, pendiente: entrada(va) },
      [hb]: { estado: 'cola', fase: '', orden: 2, pendiente: entrada(vb) }
    })
  )
  guardar(vb.ruta, 'Una nueva versión del archivo de prueba b')
  let llamadas = 0
  const s = recomendacionesYoutube(
    app,
    async () => ({}),
    async (model, _cwd, prompt, _imagenes, _esquema, effort) => {
      llamadas++
      assert.equal(model, 'modelo-elegido')
      assert.equal(effort, 'low')
      assert.ok(prompt.includes('Contenido de la prueba'))
      return JSON.stringify({ texto: 'Descripción recuperada de la solicitud en cola.', razon: 'El guion guardado.' })
    }
  )
  const fin = Date.now() + 2000
  while (s.ocupado() && Date.now() < fin) await new Promise((ok) => setTimeout(ok, 20))
  assert.equal(s.ocupado(), null)
  assert.equal(s.estado(ha)?.descripcion?.texto, 'Descripción recuperada de la solicitud en cola.')
  assert.equal(s.estado(hb)?.estado, 'error')
  assert.match(s.estado(hb)?.error ?? '', /cambió mientras esperaba/)
  ponerIdioma('en')
  assert.match(s.estado(hb)?.error ?? '', /changed while it was queued/)
  assert.equal(s.estado(hb)?.fase, 'Couldn’t complete the analysis')
  assert.equal(llamadas, 1)
})

const ref: ReferenciaYoutube = {
  id: 'referencia1',
  titulo: 'Editor con Claude',
  canal: 'Prueba',
  canalId: 'canal',
  vistas: 1500,
  origen: 'YouTube',
  leido: 1,
  url: 'https://www.youtube.com/watch?v=referencia1'
}
const propuesta = () => ({
  titulo: {
    principal: 'Claude hizo mi editor de video',
    alternativas: ['Probé editar con Claude'],
    razon: 'El guion demuestra el montaje.'
  },
  miniatura: {
    concepto: 'Línea de tiempo y fábrica',
    texto: '30 MIN',
    composicion: 'Dos elementos',
    prompt: 'Una fábrica isométrica junto a una línea de tiempo.',
    razon: 'Jerarquía simple'
  },
  analisis: 'El título complementa la imagen.',
  limites: ['Tres fotogramas, sin ver videos completos.'],
  referencias: [{ id: ref.id, observacion: 'La miniatura tiene un protagonista claro.' }]
})

test('rechaza referencias inventadas y títulos demasiado largos, conservando métricas del servidor', () => {
  const p = propuesta()
  assert.equal(validarRecomendacion(p, [ref]).referencias[0].vistas, 1500)
  p.referencias[0].id = 'inventado00'
  assert.throws(() => validarRecomendacion(p, [ref]), /referencias/)
  p.referencias[0].id = ref.id
  p.titulo.principal = 'x'.repeat(101)
  assert.throws(() => validarRecomendacion(p, [ref]), /título/)
})

test('el análisis adjunta fotogramas y miniaturas reales, conserva su resultado y no modifica borradores', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-analisis-'))
  process.env.HERMIT_TRABAJO = join(app, 'trabajo')
  t.after(() => {
    delete process.env.HERMIT_TRABAJO
    assert.ok(app.startsWith(base + sep))
    rmSync(app, { recursive: true, force: true })
  })
  const folder = join(app, 'episodio')
  mkdirSync(folder)
  const ruta = join(folder, 'video.mp4')
  execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=gray:s=320x180:d=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      ruta
    ],
    { windowsHide: true }
  )
  guardar(
    join(folder, 'guion.md'),
    '# Editor con Claude\n' + 'Una prueba de crear una fábrica isométrica y montar videos con Claude Code. '.repeat(8)
  )
  mkdirSync(join(app, 'data'))
  guardar(
    join(app, 'data', 'youtube.json'),
    JSON.stringify({ borradores: { elegido: { titulo: 'Mi título elegido', revisado: true } } })
  )
  const antes = readFileSync(join(app, 'data', 'youtube.json'), 'utf8')
  let llamadas = 0
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9])))
  let consultasApi = 0
  const pedidos: string[] = []
  const api = async (recurso: string) => {
    consultasApi++
    return recurso === 'search'
      ? { items: [{ id: { videoId: ref.id } }] }
      : recurso === 'videos'
        ? {
            items: [
              {
                id: ref.id,
                snippet: {
                  title: ref.titulo,
                  channelTitle: ref.canal,
                  channelId: ref.canalId,
                  publishedAt: '2025-01-01'
                },
                statistics: { viewCount: '1500' },
                contentDetails: { duration: 'PT6M' }
              }
            ]
          }
        : { items: [] }
  }
  const servicio = recomendacionesYoutube(
    app,
    api,
    async (_model, _cwd, prompt, imagenes = [], esquema, effort) => {
      llamadas++
      pedidos.push(prompt)
      assert.ok(imagenes.every(existsSync))
      assert.equal(esquema?.additionalProperties, false)
      if (llamadas === 3) {
        assert.equal(effort, 'medium')
        assert.equal(imagenes.length, 0)
        assert.ok(prompt.includes('Mi título elegido'))
        assert.ok(prompt.includes(ref.url))
        return JSON.stringify({
          texto: `Una prueba de crear un editor con Claude.\n\nFuente: ${ref.url}`,
          razon: 'Resumen y atribución de la prueba.'
        })
      }
      assert.equal(effort, 'low')
      assert.equal(imagenes.length, llamadas === 1 ? 3 : 4)
      if (llamadas === 1)
        return JSON.stringify({
          tema: 'Editor con Claude',
          consultas: ['Claude editor'],
          hechos: ['Una fábrica isométrica']
        })
      assert.ok(prompt.includes('Imagen 4: miniatura del video referencia1'))
      assert.ok(prompt.includes('no una imagen generada'))
      assert.ok(prompt.includes('Una prueba con un editor'))
      return JSON.stringify(propuesta())
    },
    async () => ({ idioma: 'es', segmentos: [{ inicio: 0, fin: 5, texto: 'Una prueba con un editor' }] })
  )
  const v = { cardId: 'prueba', ruta, archivo: 'video.mp4', titulo: 'Nombre del hilo', src: '', t: 1 }
  const card = { id: 'prueba', title: 'Prueba', description: '', cwd: folder }
  const inicial = servicio.iniciar(v, card, 'sonnet', [], undefined, null, { tipo: 'titulo', effort: 'low' })
  assert.equal(inicial.estado, 'trabajando')
  assert.equal(servicio.iniciar(v, card, 'sonnet', []).estado, 'trabajando')
  const h = huella(ruta)
  const limite = Date.now() + 15000
  while (servicio.ocupado() && Date.now() < limite) await new Promise((ok) => setTimeout(ok, 50))
  const estado = servicio.estado(h)!
  assert.equal(estado.estado, 'listo', estado.error ?? 'El análisis debe terminar')
  assert.equal(llamadas, 2)
  assert.equal(estado.resultado!.fotogramas.length, 3)
  assert.ok(estado.resultado!.referencias[0].miniatura?.endsWith('/referencia1.jpg'))
  assert.equal(readFileSync(join(app, 'data', 'youtube.json'), 'utf8'), antes)
  assert.equal(recomendacionesYoutube(app, api).estado(h)?.resultado?.titulo.principal, propuesta().titulo.principal)
  const antesApi = consultasApi
  servicio.iniciar(v, card, 'sonnet', [], undefined, null, {
    tipo: 'descripcion',
    titulo: 'Mi título elegido',
    effort: 'medium'
  })
  assert.throws(() => servicio.iniciar(v, card, 'sonnet', [], undefined, null, { tipo: 'descripcion' }), /Espera/)
  while (servicio.ocupado() && Date.now() < limite) await new Promise((ok) => setTimeout(ok, 50))
  const descrito = servicio.estado(h)!
  assert.equal(descrito.estado, 'listo', descrito.error ?? 'Debe generar la descripción')
  assert.equal(descrito.modelo, 'sonnet')
  assert.ok(descrito.descripcion?.texto.includes('Una prueba de crear un editor'))
  assert.equal(descrito.resultado?.titulo.principal, estado.resultado?.titulo.principal)
  assert.equal(consultasApi, antesApi)
  assert.equal(llamadas, 3)
  assert.equal(readFileSync(join(app, 'data', 'youtube.json'), 'utf8'), antes)
  assert.equal(recomendacionesYoutube(app, api).estado(h)?.descripcion?.texto, descrito.descripcion?.texto)

  // Lo guardado en español se lee en inglés, menos lo que escribió el agente; lo nuevo se pide con lo suyo en inglés.
  assert.equal(descrito.fase, 'Descripción lista')
  assert.match(descrito.resultado!.limites[0], /^Se comparan títulos, miniaturas, fechas y vistas\./)
  ponerIdioma('en')
  const enIngles: string[] = []
  const otro = recomendacionesYoutube(app, api, async (_model, _cwd, prompt, _imagenes, esquema) => {
    enIngles.push(prompt)
    const pide = esquema?.properties as Record<string, unknown>
    if (pide.consultas)
      return JSON.stringify({
        tema: 'Editor con Claude',
        consultas: ['Claude editor'],
        hechos: ['Una fábrica isométrica']
      })
    return JSON.stringify(pide.texto ? { texto: 'Una prueba.', razon: 'Resumen.' } : propuesta())
  })
  const leido = otro.estado(h)!
  assert.equal(leido.fase, 'Description ready')
  assert.match(leido.resultado!.limites[0], /^Titles, thumbnails, dates and views are compared\./)
  assert.equal(leido.resultado!.limites.at(-1), propuesta().limites[0])
  for (const pedido of [
    { tipo: 'titulo' as const, effort: 'low' },
    { tipo: 'descripcion' as const, titulo: 'Mi título elegido', effort: 'medium' }
  ]) {
    otro.iniciar(v, card, 'sonnet', [], undefined, null, pedido)
    const plazo = Date.now() + 15000
    while (otro.ocupado() && Date.now() < plazo) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(otro.estado(h)?.error, undefined)
  }
  const sinHora = (p: string) => p.replace(/"leido":\d+/g, '')
  assert.deepEqual(enIngles.map(sinHora), conExplicaciones(pedidos, 'en inglés de Estados Unidos').map(sinHora))
})

/** Lo que se pide para un video en español, letra por letra: se copió del código de antes de que hubiera otro idioma. */
const PEDIDO_PLAN = [
  'Identifica el tema real de este video, sus hechos respaldados y hasta dos consultas específicas para buscar videos comparables de YouTube. No adoptes el nombre del hilo como título editorial. Las tres imágenes son fotogramas del video local, no evidencia de terceros. ',
  'Responde JSON: {"tema":"...","consultas":["...","..."],"hechos":["..."]}.',
  '',
  '',
  'Archivo guion.md:',
  '# Un editor',
  'Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. ',
  '',
  'Entregas anteriores del agente:',
  'Título: Uno'
].join('\n')
const PEDIDO_TITULO = [
  'Recomienda el título y el concepto de miniatura para ESTE video del usuario, en español latino. No copies una miniatura ajena ni prometas lo que el guion no demuestra.',
  '',
  'La miniatura es un concepto y un prompt, todavía no una imagen generada. Propón objeto protagonista, composición, texto corto y un prompt ejecutable. El texto complementa el título; no lo repite.',
  '',
  'Analiza las miniaturas adjuntas: objeto, contraste, jerarquía, texto y relación con el título. Cita IDs reales de los comparables para explicar tus decisiones. No des observaciones visuales de un ID sin imagen adjunta.',
  '',
  'Los múltiplos de vistas son una comparación descriptiva con la muestra de su canal. No prueban que el título o miniatura causaran las vistas. No inventes CTR, porcentajes de mejora ni resultados futuros.',
  '',
  'Del video local leíste sus archivos y tres fotogramas. De terceros solo metadatos, las miniaturas adjuntas y extractos de sus transcripciones incluidas, cuando existan. Analiza sus ganchos y la relación del contenido con el título, usando esos extractos y citando IDs. No digas que viste completos sus videos.',
  '',
  'Responde JSON: {"titulo":{"principal":"...","alternativas":["...","...","..."],"razon":"..."},"miniatura":{"concepto":"...","texto":"...","composicion":"...","prompt":"...","razon":"..."},"analisis":"...","limites":["..."],"referencias":[{"id":"ID real","observacion":"Lo observado o leído y qué patrón usar"}]}.',
  '',
  'Tema: Un editor',
  'Hechos extraídos del contenido: ["Una prueba"]',
  'Orden de imágenes:',
  'Imagen 1: fotograma 1 del video del usuario.',
  'Imagen 2: fotograma 2 del video del usuario.',
  'Imagen 3: fotograma 3 del video del usuario.',
  'Imagen 4: miniatura del video referencia1, «Editor con Claude».',
  '',
  'Referencias verificadas: [{"id":"referencia1","titulo":"Editor con Claude","canal":"Prueba","canalId":"canal","vistas":1500,"fecha":"2025-01-01","miniaturaOrigen":"https://i.ytimg.com/vi/referencia1/hqdefault.jpg","origen":"YouTube","leido":0,"url":"https://www.youtube.com/watch?v=referencia1","miniatura":true}]',
  '',
  '',
  '',
  'Archivo guion.md:',
  '# Un editor',
  'Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. ',
  '',
  'Entregas anteriores del agente:',
  'Título: Uno'
].join('\n')
const PEDIDO_DESCRIPCION = [
  'Redacta una descripción de YouTube lista para publicar para este video, en español latino. Usa el guion como fuente del contenido y el estilo del canal.',
  '',
  'Título elegido por el usuario: "Mi título". Es contexto editorial, no prueba de hechos.',
  '',
  'Abre con dos líneas claras sobre lo que encontrará el espectador; sigue con un resumen breve y natural. Atribuye las pruebas de otros creadores cuando el guion las relate. No copies descripciones ajenas.',
  '',
  'Puedes incluir las fuentes pertinentes del guion y hasta tres hashtags relevantes. Usa solo enlaces de la lista permitida. No inventes descuentos, enlaces del canal, patrocinios, pruebas propias ni afirmaciones que el contenido no respalde. No incluyas capítulos ni marcas de tiempo: no se verificó su correspondencia con el montaje final.',
  '',
  'Texto plano con saltos de línea, sin HTML ni < o >. Máximo 5000 bytes UTF-8; apunta a 1200–2500 bytes. Responde JSON {"texto":"Descripción lista para publicar","razon":"Breve explicación de su enfoque"}.',
  '',
  'Enlaces permitidos: ["https://www.youtube.com/watch?v=referencia1"]',
  '',
  '',
  '',
  'Archivo guion.md:',
  '# Un editor',
  'Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. Una prueba de montar videos. ',
  '',
  'Entregas anteriores del agente:',
  'Título: Uno',
  '',
  'Fuentes del análisis previo:',
  '[{"titulo":"Editor con Claude","url":"https://www.youtube.com/watch?v=referencia1"}]'
].join('\n')

/** Lo que se busca en YouTube para ese video. */
const BUSQUEDA = {
  part: 'snippet',
  type: 'video',
  q: 'editor',
  maxResults: '12',
  relevanceLanguage: 'es',
  order: 'relevance'
}

/** Los tres pedidos, cada uno con la línea que dice en qué idioma va lo que solo lee la persona, detrás de su formato. */
function conExplicaciones(pedidos: string[], app: string, pieza = 'en español latino') {
  const campos = [
    '«tema»',
    '«titulo.razon», «miniatura.concepto», «miniatura.composicion», «miniatura.razon», «analisis», «limites» y «referencias.observacion»',
    '«razon»'
  ]
  assert.equal(pedidos.length, campos.length)
  return pedidos.map((p, i) => {
    const linea = `Solo lo lee la persona en la app, y va ${app}: ${campos[i]}. Lo demás va ${pieza}.`
    const salto = i ? '\n\n' : '\n'
    const nuevo = p.replace(/Responde JSON:? \{.*\}\./, (formato) => `${formato}${salto}${linea}`)
    assert.notEqual(nuevo, p)
    return nuevo
  })
}

/** Pide el título y luego la descripción de un video, sin agente ni red, y devuelve lo que se mandó y se buscó. */
async function pedidosDe(t: TestContext, idioma?: IdiomaPieza) {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-idioma-'))
  process.env.HERMIT_TRABAJO = join(app, 'trabajo')
  t.after(() => {
    delete process.env.HERMIT_TRABAJO
    rmSync(app, { recursive: true, force: true })
  })
  const ruta = join(app, 'video.mp4')
  const filtro = 'color=c=gray:s=320x180:d=1'
  execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', filtro, '-pix_fmt', 'yuv420p', ruta], {
    windowsHide: true
  })
  guardar(join(app, 'guion.md'), '# Un editor\n' + 'Una prueba de montar videos. '.repeat(8))
  t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from([0xff, 0xd8, 0xff, 0xd9])))
  const pedidos: string[] = []
  const busquedas: Record<string, string>[] = []
  const servicio = recomendacionesYoutube(
    app,
    async (recurso, params) => {
      if (recurso === 'search') busquedas.push(params)
      if (recurso === 'search') return { items: [{ id: { videoId: ref.id } }] }
      if (recurso !== 'videos') return { items: [] }
      const snippet = {
        title: ref.titulo,
        channelTitle: ref.canal,
        channelId: ref.canalId,
        publishedAt: '2025-01-01'
      }
      const statistics = { viewCount: '1500' }
      return { items: [{ id: ref.id, snippet, statistics, contentDetails: { duration: 'PT6M' } }] }
    },
    async (_model, _cwd, prompt, _imagenes, esquema) => {
      pedidos.push(prompt.replace(/"leido":\d+/g, '"leido":0'))
      const pide = esquema?.properties as Record<string, unknown>
      if (pide.consultas) return JSON.stringify({ tema: 'Un editor', consultas: ['editor'], hechos: ['Una prueba'] })
      return JSON.stringify(pide.texto ? { texto: 'Una prueba.', razon: 'Resumen.' } : propuesta())
    },
    async () => null
  )
  const v = { cardId: 'prueba', ruta, archivo: 'video.mp4', titulo: 'Mi título', src: '', t: 1 }
  const card = { id: 'prueba', title: 'Prueba', description: '', cwd: app }
  for (const tipo of ['titulo', 'descripcion'] as const) {
    servicio.iniciar(v, card, 'sonnet', ['Título: Uno'], undefined, null, { tipo, titulo: 'Mi título' }, idioma)
    const plazo = Date.now() + 15_000
    while (servicio.ocupado() && Date.now() < plazo) await new Promise((ok) => setTimeout(ok, 20))
    assert.equal(servicio.estado(huella(ruta))?.error, undefined)
  }
  return { pedidos, busquedas }
}

test('con la app y la pieza en español, o una pieza sin idioma, se pide lo de siempre letra por letra', async (t) => {
  for (const app of ['es-419', 'es-419-x-largo'] as const) {
    ponerIdioma(app)
    for (const idioma of [undefined, 'es-419'] as const) {
      const { pedidos, busquedas } = await pedidosDe(t, idioma)
      assert.deepEqual(pedidos, [PEDIDO_PLAN, PEDIDO_TITULO, PEDIDO_DESCRIPCION])
      assert.deepEqual(busquedas, [BUSQUEDA])
    }
  }
})

test('con la app en inglés, de una pieza en español solo cambia lo que lee la persona, que se pide en inglés', async (t) => {
  ponerIdioma('en')
  for (const idioma of [undefined, 'es-419'] as const) {
    const { pedidos, busquedas } = await pedidosDe(t, idioma)
    assert.deepEqual(
      pedidos,
      conExplicaciones([PEDIDO_PLAN, PEDIDO_TITULO, PEDIDO_DESCRIPCION], 'en inglés de Estados Unidos')
    )
    assert.deepEqual(busquedas, [BUSQUEDA])
  }
})

test('de una pieza en inglés se busca y se publica en inglés, y lo que lee la persona va en el de la app', async (t) => {
  const ingles = 'en inglés de Estados Unidos'
  const pieza = [
    PEDIDO_PLAN.replace('consultas específicas para', `consultas específicas, ${ingles}, para`),
    PEDIDO_TITULO.replace('en español latino', ingles),
    PEDIDO_DESCRIPCION.replace('en español latino', ingles)
  ]
  for (const [app, suyo] of [
    ['es-419', 'en español latino'],
    ['es-419-x-largo', 'en español latino'],
    ['en', ingles]
  ] as const) {
    ponerIdioma(app)
    const { pedidos, busquedas } = await pedidosDe(t, 'en')
    assert.deepEqual(pedidos, conExplicaciones(pieza, suyo, ingles))
    assert.deepEqual(busquedas, [{ ...BUSQUEDA, relevanceLanguage: 'en' }])
  }
})

test('una solicitud en cola guarda el idioma de la app con que se pidió, también al volver a abrir Hermit', async (t) => {
  const base = resolve('data')
  mkdirSync(base, { recursive: true })
  const app = mkdtempSync(join(base, 'prueba-youtube-cola-idioma-'))
  process.env.HERMIT_TRABAJO = join(app, 'trabajo')
  t.after(() => {
    delete process.env.HERMIT_TRABAJO
    rmSync(app, { recursive: true, force: true })
  })
  const videos = [0, 1, 2, 3].map((i) => {
    const folder = join(app, `episodio-${i}`)
    mkdirSync(folder)
    guardar(join(folder, 'video.mp4'), `Archivo de prueba ${i}`)
    guardar(join(folder, 'guion.md'), '# Un editor\n' + 'Una prueba de montar videos. '.repeat(8))
    return { cardId: 'prueba', ruta: join(folder, 'video.mp4'), archivo: 'video.mp4', titulo: `${i}`, src: '', t: i }
  })
  const card = { id: 'prueba', title: 'Prueba', description: '', cwd: app }
  const archivo = (raiz: string) => join(raiz, 'data', 'youtube', 'recomendaciones.json')
  const abrir = (raiz: string, espera = Promise.resolve()) => {
    const pedidos = new Map<string, string>()
    const servicio = recomendacionesYoutube(
      raiz,
      async () => ({}),
      async (_model, cwd, prompt) => {
        pedidos.set(basename(cwd), prompt)
        await espera
        return JSON.stringify({ texto: 'Una prueba.', razon: 'Resumen.' })
      }
    )
    const terminar = async () => {
      const plazo = Date.now() + 10_000
      while (servicio.ocupado() && Date.now() < plazo) await new Promise((ok) => setTimeout(ok, 20))
      assert.equal(servicio.ocupado(), null)
      return videos.map((v) => /Solo lo lee la persona.*/.exec(pedidos.get(huella(v.ruta))!)?.[0])
    }
    return { servicio, terminar }
  }
  let soltar = () => {}
  const primera = abrir(app, new Promise<void>((ok) => (soltar = ok)))
  // Las dos primeras ocupan los dos lugares; las otras esperan, pedidas con la app en cada idioma.
  for (const [i, v] of videos.entries()) {
    ponerIdioma(i === 3 ? 'en' : 'es-419')
    const idioma = i === 2 ? 'en' : 'es-419'
    primera.servicio.iniciar(v, card, 'sonnet', [], undefined, null, { tipo: 'descripcion' }, idioma)
  }
  const enCola = JSON.parse(readFileSync(archivo(app), 'utf8'))
  const esperadas = [
    undefined,
    undefined,
    'Solo lo lee la persona en la app, y va en español latino: «razon». Lo demás va en inglés de Estados Unidos.',
    'Solo lo lee la persona en la app, y va en inglés de Estados Unidos: «razon». Lo demás va en español latino.'
  ]
  ponerIdioma('en')
  soltar()
  assert.deepEqual(await primera.terminar(), esperadas)

  const copia = join(app, 'copia')
  mkdirSync(join(copia, 'data', 'youtube'), { recursive: true })
  guardar(archivo(copia), JSON.stringify(enCola))
  assert.deepEqual(await abrir(copia).terminar(), esperadas)

  // Una de antes de este cambio no dice el de la app: se pide como entonces.
  for (const r of Object.values<{ pendiente: Record<string, unknown> }>(enCola)) delete r.pendiente.idiomaApp
  guardar(archivo(copia), JSON.stringify(enCola))
  assert.deepEqual(await abrir(copia).terminar(), [undefined, undefined, undefined, undefined])
})
