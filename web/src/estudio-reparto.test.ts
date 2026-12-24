import assert from 'node:assert/strict'
import test from 'node:test'
import {
  anchoRecordado,
  CENTRO_MIN,
  CHAT_DEFECTO,
  CHAT_MAX,
  CHAT_MIN,
  chatRecordado,
  CLAVE_CHAT,
  modoDelChat,
  repartirEstudio
} from './estudio-reparto.ts'

test('con sitio, el chat tiene el ancho guardado', () => {
  assert.deepEqual(repartirEstudio(1200, 380), { encima: false, chat: 380 })
  assert.deepEqual(repartirEstudio(2320, 700), { encima: false, chat: 700 })
})

test('el centro no baja de su mínimo: cede el chat, hasta el suyo', () => {
  assert.deepEqual(repartirEstudio(1040, 700), { encima: false, chat: 560 })
  assert.deepEqual(repartirEstudio(CENTRO_MIN + CHAT_MIN, 700), { encima: false, chat: CHAT_MIN })
  for (let espacio = CENTRO_MIN + CHAT_MIN; espacio < 2600; espacio += 7)
    for (const guardado of [260, 380, 700, 750]) {
      const { encima, chat } = repartirEstudio(espacio, guardado)
      assert.ok(!encima && chat >= CHAT_MIN && espacio - chat >= CENTRO_MIN, `${espacio} con ${guardado}: ${chat}`)
    }
})

test('si no caben los dos, el chat va encima y no se sale del estudio', () => {
  assert.deepEqual(repartirEstudio(CENTRO_MIN + CHAT_MIN - 1, 380), { encima: true, chat: 380 })
  assert.deepEqual(repartirEstudio(660, 700), { encima: true, chat: 612 })
  assert.deepEqual(repartirEstudio(360, 380), { encima: true, chat: 320 })
  assert.deepEqual(repartirEstudio(300, 380), { encima: true, chat: 300 })
})

test('encoger y agrandar la ventana devuelve el ancho elegido', () => {
  const guardado = 700
  assert.equal(repartirEstudio(660, guardado).encima, true)
  assert.equal(repartirEstudio(1040, guardado).chat, 560)
  assert.deepEqual(repartirEstudio(1700, guardado), { encima: false, chat: 700 })
})

test('un ancho guardado fuera de sus límites se acota, y lo que no es un ancho es el de siempre', () => {
  assert.equal(repartirEstudio(2000, 260).chat, CHAT_MIN)
  assert.equal(repartirEstudio(2000, 5000).chat, CHAT_MAX)
  assert.equal(anchoRecordado('700'), 700)
  assert.equal(anchoRecordado(String(CHAT_MAX)), CHAT_MAX)
  assert.equal(anchoRecordado('260'), 260)
  for (const roto of [null, '', 'ancho', '-4', '0']) assert.equal(anchoRecordado(roto), CHAT_DEFECTO)
})

test('en el Editor el chat va siempre encima, quepa o no al lado', () => {
  assert.equal(modoDelChat(false, true), 'editor')
  assert.equal(modoDelChat(true, true), 'editor')
  assert.equal(modoDelChat(true, false), 'encima')
  assert.equal(modoDelChat(false, false), 'lado')
})

test('cada modo recuerda lo suyo: al lado empieza abierto; en el Editor, cerrado y a la derecha', () => {
  const con = (guardado: Record<string, string>) => chatRecordado((k) => guardado[k] ?? null)
  assert.deepEqual(con({}), { lado: true, encima: false, editor: false, ladoEditor: 'derecha' })
  assert.deepEqual(con({ [CLAVE_CHAT.lado]: 'true' }), { ...con({}), lado: false })
  assert.deepEqual(con({ [CLAVE_CHAT.editor]: 'abierto' }), { ...con({}), editor: true })
  assert.deepEqual(con({ [CLAVE_CHAT.ladoEditor]: 'izquierda' }), { ...con({}), ladoEditor: 'izquierda' })
  assert.deepEqual(con({ [CLAVE_CHAT.ladoEditor]: 'arriba', [CLAVE_CHAT.editor]: 'cerrado' }), con({}))
})
