import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { type Env, errorDe, type Fila, rechazo } from './comun.ts'
import { abrirDeepgram, puente, type Tubo } from './dictado.ts'
import { avisarCobros } from './licencias.ts'
import { atender, PUBLICAS } from './rutas.ts'

/** Sin base ni llaves: lo que se prueba aquí responde antes de tocarlas. */
const env = {} as Env
const ctx = { waitUntil() {} } as unknown as ExecutionContext
const pedir = (ruta: string, init?: RequestInit) => {
  const req = new Request(`https://licencias.prueba${ruta}`, init)
  return atender(req, env, ctx, new URL(req.url))
}

test('una ruta que no existe da 404, y un cuerpo que no es JSON, 400 con su mensaje', async () => {
  const nada = await pedir('/nada')
  assert.equal(nada.status, 404)
  assert.deepEqual(await nada.json(), { error: 'No existe', clave: 'licencias.noExiste' })
  const roto = await pedir('/suscribir', { method: 'POST', body: 'no es json' })
  assert.equal(roto.status, 400)
  assert.deepEqual(await roto.json(), { error: 'Petición inválida.', clave: 'licencias.peticionInvalida' })
})

test('solo lo que llama la página desde el navegador es público', () => {
  for (const ruta of ['/precio', '/version', '/suscribir', '/suscripcion', '/paypal', '/creditos', '/mide'])
    assert.ok(PUBLICAS.has(ruta), ruta)
  for (const ruta of ['/licencia', '/cancelar', '/webhook/paypal', '/admin/apoyo', '/panel'])
    assert.ok(!PUBLICAS.has(ruta), ruta)
})

/**
 * El Worker entero sin salir de aquí: D1 sobre SQLite en memoria con sus migraciones, y Resend y PayPal de mentira. Nada
 * de esto manda un correo ni cobra. `antes` corre justo antes de la migración del idioma.
 */
function cobro(t: TestContext, antes: (db: DatabaseSync) => void = () => {}) {
  const db = new DatabaseSync(':memory:')
  const migraciones = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(migraciones).sort()) {
    if (f === '0015_idioma.sql') antes(db)
    db.exec(readFileSync(new URL(f, migraciones), 'utf8'))
  }
  const consulta = (sql: string, valores: SQLInputValue[] = []) => ({
    bind: (...v: SQLInputValue[]) => consulta(sql, v),
    first: async () => db.prepare(sql).get(...valores) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...valores) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...valores).changes) } })
  })
  const env = {
    DB: { prepare: (sql: string) => consulta(sql) },
    PAYPAL_MODO: 'prueba',
    PAYPAL_CLIENT_ID: 'id',
    PAYPAL_SECRET: 'secreto',
    ORIGEN: 'https://cobro.prueba',
    PRECIO_MENSUAL: 5,
    PRECIO_ANUAL: 50,
    MONEDA: 'USD',
    FUNDADORES: 25,
    RESEND_API_KEY: 'llave',
    CORREO_DE: 'Hermit <avisos@correo.prueba>',
    CORREO_RESPUESTA: 'soporte@correo.prueba'
  } as unknown as Env
  const correos: { to: string[]; subject: string; text: string; html: string }[] = []
  /** Las órdenes que se abrieron en PayPal, como las pidió el Worker. */
  const ordenes: Orden[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    const ruta = new URL(url).pathname
    if (ruta === '/v1/oauth2/token') return Response.json({ access_token: 'acceso', expires_in: 3600 })
    if (ruta === '/emails') {
      correos.push(JSON.parse(String(init?.body)))
      return Response.json({})
    }
    if (ruta === '/v2/checkout/orders') {
      ordenes.push(JSON.parse(String(init?.body)))
      const links = [{ rel: 'payer-action', href: 'https://paypal.prueba/pagar' }]
      return Response.json({ id: `ORDEN-${ordenes.length}`, status: 'PAYER_ACTION_REQUIRED', links })
    }
    const orden = /^\/v2\/checkout\/orders\/ORDEN-(\d+)$/.exec(ruta)
    assert.ok(orden, `pide ${url}`)
    const [{ custom_id, amount }] = ordenes[Number(orden[1]) - 1].purchase_units
    const captures = [{ status: 'COMPLETED', amount, create_time: new Date().toISOString() }]
    return Response.json({ status: 'COMPLETED', purchase_units: [{ custom_id, payments: { captures } }] })
  })
  const fila = (email: string) => db.prepare('SELECT * FROM licencias WHERE email = ?').get(email) as unknown as Fila
  const ir = async (ruta: string, cuerpo?: object, cabeceras: Record<string, string> = {}) => {
    const req = new Request(`https://cobro.prueba${ruta}`, {
      ...(cuerpo ? { method: 'POST', body: JSON.stringify(cuerpo) } : {}),
      headers: cabeceras
    })
    return atender(req, env, ctx, new URL(req.url))
  }
  return { db, env, correos, ordenes, fila, ir }
}
/** Lo que se mira de una orden de PayPal. */
interface Orden {
  purchase_units: [{ custom_id: string; description: string; amount: { currency_code: string; value: string } }]
  payment_source: { paypal: { experience_context: { locale: string } } }
}
const INGLES = { 'accept-language': 'en-US,en;q=0.9,es;q=0.8' }
const ACEPTO = { acepto: true, terminos: '2026-11-07' }

test('quien paga con el navegador en inglés recibe su clave, su página y la de PayPal en inglés, con los mismos enlaces', async (t) => {
  const c = cobro(t)
  await c.ir('/suscribir', { email: 'ana@correo.prueba', plan: 'anual', ...ACEPTO }, INGLES)
  const { id, clave, idioma } = c.fila('ana@correo.prueba')
  assert.equal(idioma, 'en')
  assert.equal(c.ordenes[0].purchase_units[0].description, 'Hermit - annual plan')
  assert.equal(c.ordenes[0].payment_source.paypal.experience_context.locale, 'en-US')
  assert.deepEqual(c.ordenes[0].purchase_units[0].amount, { currency_code: 'USD', value: '50.00' })

  c.db.prepare('UPDATE licencias SET revisada = NULL').run()
  // Su página va en el idioma de la fila, la abra quien la abra.
  const html = await (await c.ir(`/gracias?s=${id}`, undefined, { 'accept-language': 'es' })).text()
  assert.ok(html.includes('<html lang="en">'))
  assert.ok(html.includes('<h1>Thank you for supporting Hermit!</h1>'))
  assert.ok(html.includes(`<code>${clave}</code>`))
  assert.equal(c.correos.length, 1)
  assert.equal(c.correos[0].subject, `Your Hermit key: ${clave}`)
  assert.equal(
    c.correos[0].text,
    [
      'Hi,',
      'PayPal confirmed your payment. Thank you for supporting Hermit! Keep this email: it has your key.',
      `Your key: ${clave}`,
      'Paste it in Hermit, in Settings, and the reminder will stop showing up. If you don’t have Hermit yet, download it at https://cobro.prueba/descargar (Mac: https://cobro.prueba/descargar?so=mac; Linux: https://cobro.prueba/descargar?so=linux). The key works on two computers at a time.',
      'Hermit works with your own AI account (Claude, ChatGPT, Gemini, Devin and more), which you pay for separately to its provider. If you have any questions, reply to this email.',
      '',
      'Hermit, by luchodev · Who sells it, their address and how to contact them: https://myhermit.vercel.app/terminos · soporte@correo.prueba'
    ].join('\n\n')
  )
})

test('una cuenta de antes de la migración recibe el correo de siempre, letra por letra, aunque la pida una app en inglés', async (t) => {
  const clave = 'HERMIT-AAAA-BBBB-CCCC-DDDD'
  const c = cobro(t, (db) =>
    db
      .prepare(
        "INSERT INTO licencias (id, clave, email, plan, monto, estado, creada) VALUES ('1', ?, 'eva@correo.prueba', 'cuenta', 0, 'gratis', '2026-11-01')"
      )
      .run(clave)
  )
  const pedido = { email: 'eva@correo.prueba', plan: 'gratis', equipo: 'equipo-de-prueba', porCorreo: true, ...ACEPTO }
  const r = await c.ir('/suscribir', pedido, { 'x-hermit-idioma': 'en' })
  assert.deepEqual(await r.json(), { enviada: true })
  assert.equal(c.fila('eva@correo.prueba').idioma, 'es-419')
  assert.equal(c.correos[0].subject, 'Tu cuenta de Hermit')
  assert.equal(
    c.correos[0].text,
    [
      'Hola:',
      'Ya tienes tu cuenta de Hermit: con ella entras a la comunidad. Hermit es gratis y lo seguirá siendo.',
      `Tu clave es ${clave}. Escríbela en Hermit para entrar, y guárdala: con ella entras desde otra computadora (dos a la vez). También queda en Opciones de Hermit.`,
      'Hermit trabaja con tu propia cuenta de IA (Claude, ChatGPT, Gemini, Devin y más), que pagas aparte a su proveedor. Si tienes dudas, responde a este correo.',
      '',
      'Hermit, de luchodev · Quién vende, su domicilio y su contacto: https://myhermit.vercel.app/terminos · soporte@correo.prueba'
    ].join('\n\n')
  )
})

test('una cuenta nueva guarda el idioma que dice la app; una app de antes, que no lo dice, español', async (t) => {
  const c = cobro(t)
  const pedir = (quien: string, extra: object, cabeceras: Record<string, string>) =>
    c.ir(
      '/suscribir',
      {
        email: `${quien}@correo.prueba`,
        plan: 'gratis',
        equipo: `equipo-${quien}`,
        porCorreo: true,
        ...ACEPTO,
        ...extra
      },
      cabeceras
    )
  await pedir('cabecera', {}, { 'x-hermit-idioma': 'en' })
  await pedir('cuerpo', { idioma: 'en' }, {})
  await pedir('antes', {}, INGLES)
  assert.deepEqual(
    ['cabecera', 'cuerpo', 'antes'].map((q) => c.fila(`${q}@correo.prueba`).idioma),
    ['en', 'en', 'es-419']
  )
  assert.deepEqual(
    c.correos.map((m) => m.subject),
    ['Your Hermit account', 'Your Hermit account', 'Tu cuenta de Hermit']
  )
})

test('un error sale en el idioma que dijo quien pide, con su clave; a quien no lo dice, en español', async (t) => {
  const c = cobro(t)
  const mal = { clave: 'HERMIT-AAAA-BBBB-CCCC-DDDD', equipo: 'equipo-de-prueba' }
  const es = 'No encontramos esa clave. Revisa que esté bien escrita.'
  const clave = 'licencias.claveDesconocida'
  assert.deepEqual(await (await c.ir('/licencia', mal)).json(), { error: es, clave })
  // El idioma del navegador no cuenta: una app de antes en una computadora en inglés sigue en español.
  assert.deepEqual(await (await c.ir('/licencia', mal, INGLES)).json(), { error: es, clave })
  assert.deepEqual(await (await c.ir('/licencia', mal, { 'x-hermit-idioma': 'es-419' })).json(), { error: es, clave })
  const en = await c.ir('/licencia', mal, { 'x-hermit-idioma': 'en' })
  assert.equal(en.status, 404)
  assert.deepEqual(await en.json(), { error: 'We couldn’t find that key. Check that it’s typed correctly.', clave })
  // En un enlace y en el cuerpo de la página.
  assert.deepEqual(await (await c.ir('/nada?idioma=en')).json(), { error: 'Not found', clave: 'licencias.noExiste' })
  assert.deepEqual(await (await c.ir('/suscribir', { email: 'x', idioma: 'en' })).json(), {
    error: 'Enter a valid email.',
    clave: 'licencias.correoInvalido'
  })
})

test('un error con datos los manda en orden, para que la app lo diga a su manera', async (t) => {
  const c = cobro(t)
  const clave = 'HERMIT-AAAA-BBBB-CCCC-DDDD'
  c.db.exec(
    `INSERT INTO licencias (id, clave, email, plan, monto, estado, creada) VALUES ('1', '${clave}', 'eva@correo.prueba', 'cuenta', 0, 'gratis', '2026-11-01')`
  )
  for (const e of ['equipo-uno', 'equipo-dos'])
    c.db.prepare('INSERT INTO equipos VALUES (?, ?, ?)').run(clave, e, new Date().toISOString())
  const r = await c.ir('/licencia', { clave, equipo: 'equipo-tres' }, { 'x-hermit-idioma': 'en' })
  assert.equal(r.status, 409)
  assert.deepEqual(await r.json(), {
    error: 'This key is already in use on 2 computers. If you changed computers, write to us and we’ll free it up.',
    clave: 'licencias.muchasComputadoras',
    datos: [2]
  })
})

test('el aviso de que se acaba el año, en el idioma de cada quien, con su fecha y su enlace', async (t) => {
  const c = cobro(t)
  await c.ir('/suscribir', { email: 'en@correo.prueba', plan: 'anual', ...ACEPTO }, INGLES)
  await c.ir('/suscribir', { email: 'es@correo.prueba', plan: 'anual', ...ACEPTO }, { 'accept-language': 'es-BO' })
  c.db.exec('UPDATE licencias SET revisada = NULL')
  for (const q of ['en', 'es']) await c.ir(`/gracias?s=${c.fila(`${q}@correo.prueba`).id}`)
  c.correos.length = 0
  const { id, pagado_hasta } = c.fila('en@correo.prueba')
  await avisarCobros(c.env, Date.parse(pagado_hasta!) - 5 * 24 * 3600_000)
  const [en, es] = ['en', 'es'].map((q) => c.correos.find((m) => m.to[0] === `${q}@correo.prueba`)!)
  assert.match(en.subject, /^Your year of Hermit ends on [A-Z][a-z]+ \d+, \d{4}$/)
  assert.match(es.subject, /^Tu año de Hermit se acaba el \d+ de [a-z]+ de \d{4}$/)
  assert.ok(en.text.includes(`(50 USD, VAT included) with PayPal: https://cobro.prueba/renovar?s=${id}. Your key`))
  assert.ok(es.text.includes('(50 USD, IVA incluido) con PayPal: https://cobro.prueba/renovar?s='))
})

test('las metas del roadmap, en el idioma que dijo la app: cambia el título, no su id ni sus votos', async (t) => {
  const c = cobro(t)
  const clave = 'HERMIT-AAAA-BBBB-CCCC-DDDD'
  c.db.exec(
    `INSERT INTO licencias (id, clave, email, plan, monto, estado, creada) VALUES ('1', '${clave}', 'eva@correo.prueba', 'cuenta', 0, 'gratis', '2026-11-01')`
  )
  c.db.prepare('INSERT INTO equipos VALUES (?, ?, ?)').run(clave, 'equipo-uno', new Date().toISOString())
  const yo = { 'x-hermit-clave': clave, 'x-hermit-equipo': 'equipo-uno' }
  const votar = async (h: Record<string, string>) =>
    ((await (await c.ir('/comunidad/roadmap', { meta: 'tienda' }, h)).json()) as { metas: object[] }).metas
  const es = await votar(yo)
  assert.deepEqual(es[1], { id: 'youtube', titulo: 'Publicar en YouTube', hecha: true, votos: 0 })
  assert.deepEqual(es[4], { id: 'tienda', titulo: 'La tienda de estilos', votos: 1 })
  const en = await votar({ ...yo, 'x-hermit-idioma': 'en' })
  assert.deepEqual(en[4], { id: 'tienda', titulo: 'The style store', votos: 1 })
})

test('los errores de la comunidad llevan la clave y los datos con que los conoce la app', async (t) => {
  const c = cobro(t)
  const env = { ...c.env, PUBLICAR: 'llave' } as Env
  const pedir = async (ruta: string, init: RequestInit) => {
    const headers = { authorization: 'Bearer llave', 'x-hermit-idioma': 'en', ...(init.headers as object) }
    const req = new Request(`https://cobro.prueba${ruta}`, { ...init, headers })
    return (await atender(req, env, ctx, new URL(req.url))).json()
  }
  assert.deepEqual(await (await c.ir('/comunidad')).json(), {
    error: 'Para entrar a la comunidad, crea tu cuenta gratis de Hermit.',
    clave: 'comunidad.sinCuenta'
  })
  assert.deepEqual(await pedir('/comunidad/nada', {}), { error: 'Not found', clave: 'comunidad.noExiste' })
  const pesado = { method: 'PUT', headers: { 'content-type': 'video/mp4', 'content-length': '99999999' } }
  assert.deepEqual(await pedir('/comunidad/archivo', pesado), {
    error: 'The video is larger than 50 MB.',
    clave: 'comunidad.videoPesado',
    datos: ['50 MB']
  })
  const tope = rechazo(429, 'comunidad.topePublicaciones', '10', 10)
  assert.deepEqual(errorDe(tope), {
    error: 'Ya publicaste 10 veces hoy. Mañana sigues.',
    clave: 'comunidad.topePublicaciones',
    datos: ['10', 10]
  })
})

test('el error de un dictado ya abierto va con su clave, y en inglés si la app lo dijo', () => {
  const cortar = (idioma?: 'en') => {
    const enviados: string[] = []
    const oye = new Map<string, () => void>()
    const tubo: Tubo = {
      send: (d) => enviados.push(String(d)),
      close() {},
      addEventListener: (tipo: string, f: unknown) => oye.set(tipo, f as () => void)
    }
    puente({ ...tubo, addEventListener() {} }, { ...tubo, send() {} }, () => {}, Date.now, idioma)
    oye.get('error')?.()
    return JSON.parse(enviados[0])
  }
  const clave = 'licencias.dictadoCortado'
  assert.deepEqual(cortar(), { error: 'Se cortó la conexión con Deepgram.', clave })
  assert.deepEqual(cortar('en'), { error: 'The connection to Deepgram was lost.', clave })
})

test('Deepgram espera el idioma de la app: inglés si lo dice, y si no, español como siempre', async (t) => {
  const abiertas: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string | URL) => {
    abiertas.push(String(url))
    return { status: 101, webSocket: {} }
  })
  const llave = { nombre: 'DEEPGRAM_API_KEY', valor: 'de-mentira', fin: 'tira', id: 'x' }
  for (const idioma of [undefined, 'es-419', 'en'] as const)
    await abrirDeepgram(env, [llave], new Map(), { saldo: async () => 5, idioma })
  const antes =
    'https://api.deepgram.com/v1/listen?model=nova-3&language=multi&language_hint=es&smart_format=true&interim_results=true&endpointing=300'
  assert.deepEqual(abiertas, [antes, antes, antes.replace('language_hint=es', 'language_hint=en')])
})
