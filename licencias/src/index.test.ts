import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { CUPO } from './comun.ts'
import {
  aPodar,
  deTodos,
  instaladorDe,
  liberada,
  rangoDe,
  sistema,
  sistemaDelBinario,
  sistemaDelYml,
  sobran
} from './descargas.ts'
import { esFundador, faltaAvisar, tarifa, vigencia } from './licencias.ts'
import { leerPagos, leerPaypal } from './paypal.ts'

test('autorizada abre una semana sin conexión; cancelada, hasta el fin de lo pagado; pendiente, no', () => {
  const ahora = Date.parse('2026-10-21T12:00:00Z')
  const dia = 24 * 3600_000
  assert.deepEqual(vigencia({ estado: 'authorized', pagado_hasta: '2026-11-21T12:00:00Z' }, ahora), {
    activa: true,
    hasta: ahora + 7 * dia
  })
  assert.deepEqual(vigencia({ estado: 'cancelled', pagado_hasta: '2026-10-24T12:00:00Z' }, ahora), {
    activa: true,
    hasta: ahora + 3 * dia
  })
  assert.deepEqual(vigencia({ estado: 'cancelled', pagado_hasta: '2026-11-21T12:00:00Z' }, ahora), {
    activa: true,
    hasta: ahora + 7 * dia
  })
  assert.deepEqual(vigencia({ estado: 'cancelled', pagado_hasta: '2026-10-20T12:00:00Z' }, ahora), {
    activa: false,
    hasta: ahora
  })
  assert.deepEqual(vigencia({ estado: 'pending', pagado_hasta: null }, ahora), { activa: false, hasta: ahora })
})

test('lee los rangos que pide el navegador al retomar una descarga', () => {
  assert.deepEqual(rangoDe('bytes=100-199', 1000), { offset: 100, length: 100 })
  assert.deepEqual(rangoDe('bytes=900-', 1000), { offset: 900, length: 100 })
  assert.deepEqual(rangoDe('bytes=-50', 1000), { offset: 950, length: 50 })
  assert.deepEqual(rangoDe('bytes=990-5000', 1000), { offset: 990, length: 10 })
  assert.equal(rangoDe(null, 1000), undefined)
  assert.equal(rangoDe('bytes=0-1,5-9', 1000), undefined)
  assert.equal(rangoDe('bytes=2000-', 1000), undefined)
})

test('avisa del cobro cuando faltan 7 días o menos, una sola vez por cobro', () => {
  const ahora = Date.parse('2026-11-15T15:00:00Z')
  const cobro = '2026-11-21T14:58:42.000-04:00'
  assert.equal(faltaAvisar({ estado: 'authorized', pagado_hasta: cobro, avisado_para: null }, ahora), true)
  assert.equal(faltaAvisar({ estado: 'authorized', pagado_hasta: cobro, avisado_para: cobro }, ahora), false)
  assert.equal(
    faltaAvisar({ estado: 'authorized', pagado_hasta: cobro, avisado_para: null }, Date.parse('2026-11-10T15:00:00Z')),
    false
  )
  assert.equal(faltaAvisar({ estado: 'cancelled', pagado_hasta: cobro, avisado_para: null }, ahora), false)
  assert.equal(
    faltaAvisar({ estado: 'authorized', pagado_hasta: '2026-11-01T00:00:00Z', avisado_para: null }, ahora),
    false
  )
})

test('cada pago del año que vale suma un año desde que se aprobó, o desde que acaba lo pagado si se renueva antes', () => {
  const f = { monto: 2990, moneda: 'BOB' }
  const pago = (status: string, date_approved: string | null, transaction_amount = 2990, currency_id = 'BOB') => ({
    status,
    date_approved,
    transaction_amount,
    currency_id
  })
  assert.deepEqual(leerPagos([pago('approved', '2026-10-28T10:00:00.000-06:00')], f), {
    estado: 'pagado',
    hasta: '2027-10-28T16:00:00.000Z'
  })
  // Renovado una semana antes de que se acabe: el año nuevo empieza cuando acaba el primero.
  assert.equal(
    leerPagos([pago('approved', '2027-10-21T16:00:00Z'), pago('approved', '2026-10-28T16:00:00Z')], f).hasta,
    '2028-10-28T16:00:00.000Z'
  )
  // Renovado cuando ya se había acabado: el año nuevo empieza ese día.
  assert.equal(
    leerPagos([pago('approved', '2026-10-28T16:00:00Z'), pago('approved', '2028-01-10T16:00:00Z')], f).hasta,
    '2029-01-10T16:00:00.000Z'
  )
  // En reclamo sigue valiendo; reembolsado o con contracargo, ya no.
  assert.equal(leerPagos([pago('in_mediation', '2026-10-28T16:00:00Z')], f).estado, 'pagado')
  assert.deepEqual(leerPagos([pago('refunded', '2026-10-28T16:00:00Z')], f), { estado: 'cancelled' })
  assert.deepEqual(
    leerPagos([pago('charged_back', '2026-10-28T16:00:00Z'), pago('approved', '2027-10-28T16:00:00Z')], f).hasta,
    '2028-10-28T16:00:00.000Z'
  )
  // Un cobro pendiente, o nada todavía: espera el pago.
  assert.deepEqual(leerPagos([pago('pending', null)], f), { estado: 'pending' })
  assert.deepEqual(leerPagos([], f), { estado: 'pending' })
  // Uno de menos o en otra moneda no cuenta.
  assert.equal(leerPagos([pago('approved', '2026-10-28T16:00:00Z', 299)], f).estado, 'pending')
  assert.equal(leerPagos([pago('approved', '2026-10-28T16:00:00Z', 2990, 'USD')], f).estado, 'pending')
  // El año en dólares se paga en dólares: 50 USD valen, 50 bolivianos no.
  const enDolares = { monto: 50, moneda: 'USD' }
  assert.equal(leerPagos([pago('approved', '2026-10-30T16:00:00Z', 50, 'USD')], enDolares).estado, 'pagado')
  assert.equal(leerPagos([pago('approved', '2026-10-30T16:00:00Z', 50, 'BOB')], enDolares).estado, 'pending')
})

test('una suscripción de PayPal se lee con los estados de Hermit; solo activa dice su próximo cobro', () => {
  const cobro = { next_billing_time: '2026-11-29T10:00:00Z' }
  assert.deepEqual(leerPaypal({ status: 'ACTIVE', billing_info: cobro }), {
    estado: 'authorized',
    hasta: '2026-11-29T10:00:00Z'
  })
  assert.deepEqual(leerPaypal({ status: 'APPROVAL_PENDING' }), { estado: 'pending', hasta: undefined })
  assert.deepEqual(leerPaypal({ status: 'APPROVED' }), { estado: 'pending', hasta: undefined })
  assert.deepEqual(leerPaypal({ status: 'SUSPENDED', billing_info: cobro }), { estado: 'paused', hasta: undefined })
  assert.equal(leerPaypal({ status: 'CANCELLED', billing_info: cobro }).estado, 'cancelled')
  assert.equal(leerPaypal({ status: 'EXPIRED' }).estado, 'cancelled')
})

test('un año pagado de una vez abre hasta su fin y avisa antes de que se acabe, una sola vez', () => {
  const ahora = Date.parse('2027-10-21T12:00:00Z')
  const fin = '2027-10-28T16:00:00.000Z'
  assert.deepEqual(vigencia({ estado: 'pagado', pagado_hasta: fin }, ahora), {
    activa: true,
    hasta: ahora + 7 * 24 * 3600_000
  })
  assert.deepEqual(vigencia({ estado: 'pagado', pagado_hasta: fin }, Date.parse('2027-10-29T00:00:00Z')), {
    activa: false,
    hasta: Date.parse('2027-10-29T00:00:00Z')
  })
  assert.equal(
    faltaAvisar({ estado: 'pagado', pagado_hasta: fin, avisado_para: null }, Date.parse('2027-10-22T15:00:00Z')),
    true
  )
  assert.equal(
    faltaAvisar({ estado: 'pagado', pagado_hasta: fin, avisado_para: fin }, Date.parse('2027-10-22T15:00:00Z')),
    false
  )
  assert.equal(
    faltaAvisar({ estado: 'pagado', pagado_hasta: fin, avisado_para: null }, Date.parse('2027-10-01T15:00:00Z')),
    false
  )
})

test('el precio es el mismo para todos; las 25 primeras personas que apoyan son fundadoras', () => {
  const env = { FUNDADORES: 25, PRECIO_MENSUAL: 5, PRECIO_ANUAL: 50, MONEDA: 'USD' }
  assert.deepEqual(tarifa({ fundadores: 0, apoyan: 0 }, env), {
    quedan: 25,
    mensual: 5,
    anual: 50,
    moneda: 'USD',
    apoyan: 0
  })
  assert.deepEqual(tarifa({ fundadores: 3, apoyan: 2 }, env), {
    quedan: 22,
    mensual: 5,
    anual: 50,
    moneda: 'USD',
    apoyan: 2
  })
  assert.deepEqual(tarifa({ fundadores: 25, apoyan: 80 }, env), {
    quedan: 0,
    mensual: 5,
    anual: 50,
    moneda: 'USD',
    apoyan: 80
  })
  // Con la fecha de fundadores ya pasada, no queda ninguno.
  assert.equal(tarifa({ fundadores: 0, apoyan: 0 }, { ...env, FUNDADORES_HASTA: '2026-01-01T00:00:00Z' }).quedan, 0)
})

test('un lugar gratis abre siempre; quitado (cancelled, sin nada pagado), ya no', () => {
  const ahora = Date.parse('2026-10-21T12:00:00Z')
  assert.deepEqual(vigencia({ estado: 'gratis', pagado_hasta: null }, ahora), {
    activa: true,
    hasta: ahora + 7 * 24 * 3600_000
  })
  assert.deepEqual(vigencia({ estado: 'cancelled', pagado_hasta: null }, ahora), { activa: false, hasta: ahora })
})

test('son fundadoras para siempre los primeros apoyos pagados y los lugares gratis de por vida que siguen en pie', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE licencias (id TEXT, plan TEXT, estado TEXT, fundador INTEGER, autorizada TEXT)')
  const filas = [
    ['primer-apoyo', 'mensual', 'cancelled', 1, '2026-09-01'],
    ['apoyo-sin-pagar', 'mensual', 'pending', 1, null],
    ['apoyo-de-despues', 'anual', 'authorized', 0, '2026-10-01'],
    ['gratis-de-por-vida', 'gratis', 'gratis', 0, '2026-08-01'],
    ['gratis-quitado', 'gratis', 'cancelled', 0, '2026-08-01'],
    ['cuenta-gratis', 'cuenta', 'gratis', 0, '2026-10-01']
  ]
  for (const f of filas) db.prepare('INSERT INTO licencias VALUES (?, ?, ?, ?, ?)').run(...f)
  const fundadoras = db
    .prepare(`SELECT l.id FROM licencias l WHERE ${esFundador('l')} ORDER BY l.id`)
    .all()
    .map((f) => f.id)
  assert.deepEqual(fundadoras, ['gratis-de-por-vida', 'primer-apoyo'])
})

test('reconoce el instalador de cada sistema, y nada más pasa por la última versión', () => {
  assert.equal(instaladorDe('Hermit-Setup-0.3.4.exe'), 'windows')
  assert.equal(instaladorDe('Hermit-0.3.4-mac-x64.dmg'), 'mac')
  assert.equal(instaladorDe('Hermit-0.3.4-mac-arm64.dmg'), 'mac-arm64')
  assert.equal(instaladorDe('Hermit-0.3.4-linux-x86_64.AppImage'), 'linux')
  assert.equal(instaladorDe('Hermit-0.3.4-mac-arm64.zip'), undefined)
  assert.equal(instaladorDe('Hermit-0.3.4-mac-arm64.dmg.blockmap'), undefined)
  assert.equal(instaladorDe('latest-mac.yml'), undefined)
  assert.equal(instaladorDe('Hermit-0.3.4-linux-x86_64.AppImage/../x'), undefined)
})

test('cada Mac tiene su sistema: la de Apple Silicon, su última y su latest.yml', () => {
  assert.equal(sistema('mac'), 'mac')
  assert.equal(sistema('mac-arm64'), 'mac-arm64')
  assert.equal(sistema('linux'), 'linux')
  assert.equal(sistema(null), 'windows')
  assert.equal(sistema('toString'), 'windows')
  assert.equal(sistemaDelYml('latest.yml'), 'windows')
  assert.equal(sistemaDelYml('latest-mac.yml'), 'mac')
  assert.equal(sistemaDelYml('latest-arm64-mac.yml'), 'mac-arm64')
  assert.equal(sistemaDelYml('latest-linux.yml'), 'linux')
})

test('al publicar se borran los instaladores de más, pero no el de la versión que aún se da a quien no apoya', () => {
  const de = (v: string, dia: number) => ({ key: `Hermit-Setup-${v}.exe`, uploaded: new Date(2026, 9, dia) })
  const r2 = [de('0.3.31', 28), de('0.3.30', 27), de('0.3.29', 26), de('0.3.28', 25), de('0.3.27', 24)]
  assert.deepEqual(sobran(r2, []), ['Hermit-Setup-0.3.29.exe', 'Hermit-Setup-0.3.28.exe', 'Hermit-Setup-0.3.27.exe'])
  assert.deepEqual(sobran(r2, ['0.3.29']), ['Hermit-Setup-0.3.28.exe', 'Hermit-Setup-0.3.27.exe'])
  assert.deepEqual(sobran(r2, ['0.3.2']), [
    'Hermit-Setup-0.3.29.exe',
    'Hermit-Setup-0.3.28.exe',
    'Hermit-Setup-0.3.27.exe'
  ])
})

test('la poda a fondo borra todo binario versionado que no sea la última ni la anterior', () => {
  const conservar = new Set(['0.5.1', '0.4.1'])
  const claves = [
    'Hermit-Setup-0.5.1.exe',
    'Hermit-Setup-0.5.1.exe.blockmap',
    'Hermit-Setup-0.4.1.exe',
    'Hermit-Setup-0.4.1.exe.blockmap',
    'Hermit-Setup-0.5.0.exe',
    'Hermit-Setup-0.5.0.exe.blockmap',
    'Hermit-0.5.0-mac-arm64.dmg',
    'Hermit-0.4.1-mac-arm64.dmg',
    'Hermit-0.4.1-mac-arm64.zip',
    'latest.yml',
    'latest-mac.yml',
    'otra-cosa.txt',
    'comunidad/foto.png'
  ]
  assert.deepEqual(aPodar(claves, conservar).sort(), [
    'Hermit-0.5.0-mac-arm64.dmg',
    'Hermit-Setup-0.5.0.exe',
    'Hermit-Setup-0.5.0.exe.blockmap'
  ])
  assert.deepEqual(
    aPodar(claves, new Set()),
    claves.filter((k) => /\d+\.\d+\.\d+/.test(k))
  )
})

test('el sistema de un instalador, su .zip de Mac o su mapa de bloques', () => {
  assert.equal(sistemaDelBinario('Hermit-Setup-0.3.4.exe'), 'windows')
  assert.equal(sistemaDelBinario('Hermit-Setup-0.3.4.exe.blockmap'), 'windows')
  assert.equal(sistemaDelBinario('Hermit-0.3.4-mac-x64.dmg'), 'mac')
  assert.equal(sistemaDelBinario('Hermit-0.3.4-mac-x64.zip'), 'mac')
  assert.equal(sistemaDelBinario('Hermit-0.3.4-mac-arm64.dmg'), 'mac-arm64')
  assert.equal(sistemaDelBinario('Hermit-0.3.4-mac-arm64.zip.blockmap'), 'mac-arm64')
  assert.equal(sistemaDelBinario('Hermit-0.3.4-linux-x86_64.AppImage'), 'linux')
  assert.equal(sistemaDelBinario('latest-mac.yml'), undefined)
})

test('una versión nueva es de quien apoya hasta su fecha `todos`; las de antes, sin ella, ya son de todos', () => {
  const ahora = Date.parse('2026-11-05T12:00:00Z')
  assert.equal(deTodos({}, ahora), true)
  assert.equal(deTodos({ todos: '2026-11-10T12:00:00Z' }, ahora), false)
  assert.equal(deTodos({ todos: '2026-11-01T12:00:00Z' }, ahora), true)
})

test('liberar da a todos ya la versión que aún era de quien apoya; la que ya era de todos no cambia', () => {
  const ahora = '2026-11-05T12:00:00Z'
  const pendiente = { version: '0.3.20', todos: '2026-11-12T12:00:00Z' }
  assert.deepEqual(liberada(pendiente, ahora), { version: '0.3.20', todos: ahora })
  assert.equal(deTodos(liberada(pendiente, ahora)), true)
  const yaDeTodos = { version: '0.3.19' }
  assert.equal(liberada(yaDeTodos, ahora), yaDeTodos)
  const deAntes = { version: '0.3.18', todos: '2026-11-01T12:00:00Z' }
  assert.equal(liberada(deAntes, ahora), deAntes)
})

test('el cupo del día no deja pasar de su máximo, y cada quien tiene el suyo', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../migrations/0012_cupos.sql', import.meta.url), 'utf8'))
  const ahora = Date.parse('2026-11-03T19:48:00Z')
  const anotar = (quien: string, max: number, cuando = ahora) =>
    db
      .prepare(CUPO)
      .run(quien, 'publicaciones', new Date(cuando).toISOString(), new Date(cuando - 24 * 3600_000).toISOString(), max)
      .changes > 0
  const hechas = Array.from({ length: 15 }, () => anotar('probe', 10))
  assert.equal(hechas.filter(Boolean).length, 10)
  // Otro miembro tiene su propio cupo; lo de hace más de un día ya no cuenta.
  assert.equal(anotar('otro', 10), true)
  assert.equal(anotar('probe', 10, ahora + 25 * 3600_000), true)
})

test('solo la entrada importa index.ts: ningún otro módulo del Worker la importa de vuelta', () => {
  const carpeta = new URL('./', import.meta.url)
  const modulos = readdirSync(carpeta).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'index.ts')
  const deIndex = /(?:from\s*|import\s*\(\s*)['"]\.\/index(?:\.ts)?['"]/
  assert.ok(modulos.length > 0)
  assert.deepEqual(
    modulos.filter((f) => deIndex.test(readFileSync(new URL(f, carpeta), 'utf8'))),
    []
  )
})

test('index.ts es solo la entrada: menos de 80 líneas y nada más que su export default', async () => {
  const texto = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
  const lineas = texto.trimEnd().split('\n').length
  assert.ok(lineas < 80, `index.ts tiene ${lineas} líneas`)
  assert.deepEqual(texto.match(/^export\s+\S+/gm), ['export default'])
  assert.deepEqual(Object.keys(await import('./index.ts')), ['default'])
})
