/** `primerJson` (`server/redes/comentarios-facebook.ts`): el JSON de un agente que a veces escribe algo más que el JSON. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { primerJson } from './redes/comentarios-facebook.ts'

const CASOS: [string, string, string | null][] = [
  ['un objeto solo', '{"a":1}', '{"a":1}'],
  ['objetos y listas dentro', '{"a":{"b":[1,{"c":2}]}}', '{"a":{"b":[1,{"c":2}]}}'],
  ['llaves dentro de un texto', '{"a":"} ] {","b":1}', '{"a":"} ] {","b":1}'],
  ['comillas escapadas', String.raw`{"a":"dijo \"}\" y ya"} fin`, String.raw`{"a":"dijo \"}\" y ya"}`],
  ['una barra escapada antes de cerrar el texto', String.raw`{"a":"C:\\"} }`, String.raw`{"a":"C:\\"}`],
  ['una lista', '[{"id":"1"},{"id":"2"}]', '[{"id":"1"},{"id":"2"}]'],
  ['texto alrededor', 'Aquí va:\n```json\n{"a":1}\n```\nListo.', '{"a":1}'],
  ['un segundo bloque', '{"a":1} o quizá {"b":2}', '{"a":1}'],
  ['sin JSON', 'No pude analizarlos.', null],
  ['vacío', '', null],
  ['cortado a la mitad', '{"a":[1,2]', null]
]

for (const [nombre, texto, json] of CASOS)
  test(`primerJson: ${nombre}`, () => {
    assert.equal(primerJson(texto), json)
    if (json !== null) assert.doesNotThrow(() => JSON.parse(json))
  })
