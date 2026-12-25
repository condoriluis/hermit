import assert from 'node:assert/strict'
import test from 'node:test'
import { en as enOpciones } from '../../web/src/textos/opciones/en.ts'
import { es as esOpciones } from '../../web/src/textos/opciones/es.ts'
import { textos } from './textos.ts'

test('el correo del cobro nombra la sección y el botón como los dice la app, en los dos idiomas', () => {
  const [es, en] = [textos('es-419').correos.cobro.cancelar, textos('en').correos.cobro.cancelar]
  assert.ok(es.includes(`Opciones, ${esOpciones.secciones.apoyo}, «${esOpciones.apoyo.cancelar}».`), es)
  assert.ok(en.includes(`Settings, ${enOpciones.secciones.apoyo}, “${enOpciones.apoyo.cancelar}”.`), en)
})
