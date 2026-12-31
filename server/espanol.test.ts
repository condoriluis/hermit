import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { rutaPython } from './medios.ts'
import { es as agentes } from './textos/agentes/es.ts'
import { es as chat } from './textos/chat/es.ts'
import { dePython, enEspanol } from './textos/exportar/de-python.ts'
import { es as exportar } from './textos/exportar/es.ts'
import { es as galerias } from './textos/galerias/es.ts'
import { dicho, enIdioma } from './textos/index.ts'
import { es as opciones } from './textos/opciones/es.ts'

/** El español que dice el servidor a la persona (issue 601), y lo que se guardó o lee el agente con las palabras de antes. */

test('uno va en singular, y varios en plural', () => {
  assert.equal(
    chat.turnoAMedias(['a.json'], 'EBUSY'),
    'No se pudo escribir la edición del video, y a.json quedó a medias: EBUSY'
  )
  assert.match(chat.turnoAMedias(['a.json', 'b.json'], 'EBUSY'), /y a\.json y b\.json quedaron a medias: EBUSY$/)
  assert.equal(agentes.sesionHoras(1), 'Sesión de 1 hora')
  assert.equal(agentes.sesionHoras(5), 'Sesión de 5 horas')
  assert.equal(agentes.sesionMinutos(1), 'Sesión de 1 minuto')
  assert.equal(agentes.sesionMinutos(15), 'Sesión de 15 minutos')
  assert.equal(exportar.mismasLineas('esc-01', 1), '«esc-01» tiene que seguir con 1 línea.')
  assert.equal(exportar.mismasLineas('esc-01', 3), '«esc-01» tiene que seguir con 3 líneas.')
  assert.equal(opciones.faltan(['rembg']), 'Falta rembg')
  assert.equal(opciones.faltan(['rembg', 'torch']), 'Faltan rembg, torch')
})

test('un motivo que ya acaba en punto no lleva dos', () => {
  for (const motivo of ['No hay conexión', 'No hay conexión.']) {
    assert.match(agentes.codexNoRecibio(motivo), /: No hay conexión\. El turno/)
    assert.match(agentes.opencodeNoRecibio(motivo), /: No hay conexión\. El turno/)
    assert.equal(agentes.seCerroConCodigo('Codex', '1', motivo), 'Codex se cerró (código 1): No hay conexión.')
  }
})

test('lo que el sistema no dejó mover se dice igual en Windows, Mac y Linux', () => {
  assert.equal(galerias.enUso, 'Tu sistema no lo dejó mover a la Papelera: puede que otro programa lo tenga abierto.')
})

test('lo que dice Python y lo guardado con las palabras de antes se reconoce; el agente lo lee igual', () => {
  for (const [antes, ahora] of [
    ['No encontré vídeo o clips con audio para transcribir.', 'No encontré video o clips con audio para transcribir.'],
    ['Esperando: otro vídeo está transcribiendo.', 'Esperando: otro video está transcribiendo.']
  ]) {
    const suyo = dePython(antes)
    assert.equal(enIdioma(antes, suyo), ahora)
    assert.equal(enEspanol(ahora, suyo), antes)
  }
  // `revision/rearmar.json`: con su clave se dice como ahora, y sin ella, como se guardó.
  const { texto, ...paso } = dicho('exportar', 'rearmandoVideo')
  assert.equal(texto, 'Armando el video')
  assert.equal(enIdioma('Rearmando video', paso), 'Armando el video')
  assert.equal(enIdioma('Rearmando video'), 'Rearmando video')
  assert.equal(enEspanol(texto, paso), 'Rearmando video')
})

test('`modelos.py` acepta el tipo de antes, «naturaleza», y sigue sin aceptar uno que no hay', (t) => {
  const python = rutaPython()
  if (spawnSync(python, ['--version']).error) return t.skip('sin Python')
  const dir = mkdtempSync(join(tmpdir(), 'hermit-tipo-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // Una copia con un modelo «Caja»: importar otro con su nombre para justo después de mirar el tipo, sin tocar nada.
  const skills = join(import.meta.dirname, '..', 'skills')
  for (const f of ['modelos-3d/scripts/modelos.py', 'modelos-3d/categorias.json', 'video-base/scripts/disco.py'])
    cpSync(join(skills, f), join(dir, f))
  mkdirSync(join(dir, 'modelos-3d', 'modelos', 'caja'), { recursive: true })
  writeFileSync(join(dir, 'modelos-3d', 'modelos', 'caja', 'modelo.json'), '{}')
  const json = '{"asset":{"version":"2.0"}} '
  const cabeza = Buffer.alloc(20)
  cabeza.write('glTF')
  for (const [i, n] of [2, 20 + json.length, json.length, 0x4e4f534a].entries()) cabeza.writeUInt32LE(n, 4 + i * 4)
  writeFileSync(join(dir, 'caja.glb'), Buffer.concat([cabeza, Buffer.from(json)]))
  const importar = (tipo: string) =>
    spawnSync(
      python,
      ['-B', '-X', 'utf8', join(dir, 'modelos-3d', 'scripts', 'modelos.py'), 'importar', join(dir, 'caja.glb')].concat([
        '--nombre',
        'Caja',
        '--proyecto',
        join(dir, 'prueba'),
        '--categoria',
        tipo,
        '--sin-modulos'
      ]),
      { encoding: 'utf8' }
    ).stderr
  for (const tipo of ['naturaleza', 'Naturaleza']) assert.match(importar(tipo), /^Ya hay un modelo «caja»/)
  assert.match(importar('otra'), /^«otra» no es un tipo/)
})
