import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type TestContext, test } from 'node:test'
import { CALMA, RECUERDA_RECHAZO, VIDEO_MAS_BARATO } from '../shared/flow.ts'
import { guardar } from './disco.ts'
import { almacenFlow, dia } from './flow/almacen.ts'

const YO = 'yo@gmail.com'
const OTRA = 'otra@gmail.com'
const DIA = 86_400_000

/** Una carpeta de Flow temporal, con `ajustes.json` ya escrito si se da. */
function carpetaNueva(t: TestContext, ajustes?: unknown) {
  const carpeta = mkdtempSync(join(tmpdir(), 'hermit-flow-almacen-'))
  t.after(() => rmSync(carpeta, { recursive: true, force: true }))
  if (ajustes) guardar(join(carpeta, 'ajustes.json'), JSON.stringify(ajustes))
  return carpeta
}
const enDisco = (carpeta: string) => JSON.parse(readFileSync(join(carpeta, 'ajustes.json'), 'utf8'))

test('el uso de hace más de 62 días se olvida al apuntar el de hoy, que se suma', (t) => {
  // Al mediodía: a esa hora, sumar o restar días enteros no cambia de fecha aunque cambie el horario.
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 5, 15, 12) })
  const gasto = { videos: 1, creditos: 10 }
  const viejo = dia(Date.now() - 63 * DIA)
  const ultimo = dia(Date.now() - 62 * DIA)
  const hoy = dia(Date.now())
  const carpeta = carpetaNueva(t, { uso: { [viejo]: { [YO]: gasto }, [ultimo]: { [YO]: gasto } } })
  const a = almacenFlow(carpeta)
  a.apuntarUso(YO, { creditos: 20 })
  a.apuntarUso(YO, { creditos: 0, videos: 0, gemini: 1 })
  assert.deepEqual(enDisco(carpeta).uso, {
    [ultimo]: { [YO]: gasto },
    [hoy]: { [YO]: { videos: 1, creditos: 20, imagenes: 0, gemini: 1 } }
  })
})

test('un rechazo de hace más de RECUERDA_RECHAZO ya no cuenta, y se borra al apuntar otro', (t) => {
  const carpeta = carpetaNueva(t)
  const a = almacenFlow(carpeta)
  const ahora = 1_800_000_000_000
  assert.equal(a.apuntarRechazo('esc-01', ahora), 1)
  assert.equal(a.apuntarRechazo('esc-01', ahora), 2)
  assert.equal(a.rechazosDe('esc-01', ahora + RECUERDA_RECHAZO - 1), 2)
  assert.equal(a.rechazosDe('esc-01', ahora + RECUERDA_RECHAZO), 0)
  assert.equal(a.apuntarRechazo('esc-02', ahora + RECUERDA_RECHAZO), 1)
  assert.deepEqual(Object.keys(enDisco(carpeta).rechazos), ['esc-02'])
})

test('la escena se cuenta por su nombre, o por su salida si no lo mandan', (t) => {
  const a = almacenFlow(carpetaNueva(t))
  assert.equal(a.claveDe({ escena: ' esc-01 ', salida: 'x.mp4' }), 'esc-01')
  assert.equal(a.claveDe({ escena: '  ', salida: 'x.mp4' }), 'x.mp4')
})

test('sin saldo para un video la cuenta descansa, y uno bueno solo levanta el descanso por créditos', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const a = almacenFlow(carpetaNueva(t))
  const renueva = Date.now() + 5 * 60 * 60_000
  a.apuntarSaldo(YO, { creditos: VIDEO_MAS_BARATO - 1, renueva })
  assert.deepEqual(a.ajustes.descansos?.[YO], { hasta: renueva, motivo: 'creditos' })
  a.apuntarSaldo(YO, { creditos: VIDEO_MAS_BARATO, renueva })
  assert.equal(a.ajustes.descansos?.[YO], undefined)
  // `maximo` es lo más que se le vio: no baja con el saldo.
  a.apuntarSaldo(YO, { creditos: 50, renueva })
  a.apuntarSaldo(YO, { creditos: 20, renueva })
  assert.equal(a.ajustes.saldos?.[YO]?.maximo, 50)

  for (const motivo of ['frenada', 'sesion', 'navegador'] as const) {
    a.descansar(OTRA, motivo)
    a.apuntarSaldo(OTRA, { creditos: 50 })
    assert.equal(a.ajustes.descansos?.[OTRA]?.motivo, motivo)
  }
})

test('una frenada pone la calma de todas; un fallo del navegador, otro motivo o una frenada de Vids, no', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  const carpeta = carpetaNueva(t)
  const a = almacenFlow(carpeta)
  for (const motivo of ['navegador', 'creditos', 'sesion', 'limite'] as const) a.descansar(YO, motivo)
  a.descansarVids(YO, 'frenada')
  assert.equal(a.ajustes.descansosVids?.[YO]?.motivo, 'frenada')
  assert.equal(a.ajustes.calmaHasta, undefined)
  a.descansar(YO, 'frenada')
  assert.equal(a.ajustes.calmaHasta, Date.now() + CALMA)
  assert.equal(enDisco(carpeta).calmaHasta, Date.now() + CALMA)
})

test('otro almacén en la misma carpeta lo lee todo de vuelta', (t) => {
  const carpeta = carpetaNueva(t)
  const a = almacenFlow(carpeta)
  assert.deepEqual(a.ajustes, {})
  a.ajustes.aportar = true
  a.ajustes.prioritaria = YO
  a.descansar(YO, 'frenada', 'actividad inusual')
  a.descansarVids(OTRA, 'creditos')
  a.apuntarSaldo(OTRA, { creditos: 50 })
  a.apuntarUso(OTRA, { creditos: 10 })
  a.apuntarRechazo('esc-01', Date.now())
  a.fallarLectura(YO, 'flow', 'no salió el menú')
  a.fallarLectura(OTRA, 'navegador')
  a.fallarLectura(OTRA, 'navegador')
  assert.equal(a.ajustes.erroresLeer?.[OTRA]?.veces, 2)
  a.olvidarFallo(OTRA)
  a.guardarAjustes()

  const b = almacenFlow(carpeta)
  assert.deepEqual(b.ajustes, a.ajustes)
  assert.deepEqual(Object.keys(b.ajustes).sort(), [
    'aportar',
    'calmaHasta',
    'descansos',
    'descansosVids',
    'erroresLeer',
    'prioritaria',
    'rechazos',
    'saldos',
    'uso'
  ])
  assert.deepEqual(Object.keys(b.ajustes.erroresLeer ?? {}), [YO])
  assert.equal(b.rechazosDe('esc-01', Date.now()), 1)
  assert.deepEqual(b.saldoVigente(OTRA, Date.now()), { creditos: 50, piso: false })
})
