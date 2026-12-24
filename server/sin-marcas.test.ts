/*
 * Ningún estilo de subtítulos lleva el nombre de una marca ni de una persona (Spec 22.C1, #213): los 8 estilos se
 * llaman con las palabras aprobadas, sus ids son los de la tabla de medidas, y un id de antes que coincide con el de una
 * red social solo queda como llave de `IDS_VIEJOS` (la que abre los proyectos guardados con él).
 *
 * Las 6 animaciones de 22.C2 (y sus curvas) también: se llaman por lo que hacen, con las palabras aprobadas.
 *
 * Las redes salen de `RedId` (`shared/tipos/redes.ts`), no de una lista escrita aquí.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { ANIMACIONES_TEXTO, CURVAS_ANIM, PLANTILLAS_SUB } from '../shared/recortes.ts'
import { IDS_VIEJOS, MEDIDAS_SUB } from '../shared/subtitulos.ts'

const REPO = join(import.meta.dirname, '..')

/** Los nombres aprobados de los 8 estilos, en el orden del Editor. */
const APROBADOS = ['Nítido', 'Placa', 'Susurro', 'Marcador', 'Halo', 'Relieve', 'Bloque', 'Una a una']

/** Los ids de las redes de Hermit, leídos del tipo `RedId`. */
function redes(): string[] {
  const tipos = readFileSync(join(REPO, 'shared', 'tipos', 'redes.ts'), 'utf8')
  const linea = /export type RedId = ([^\n]+)/.exec(tipos)?.[1] ?? ''
  const ids = [...linea.matchAll(/'([a-z]+)'/g)].map((m) => m[1])
  assert.ok(ids.length >= 2, 'no encontré los ids de las redes en RedId')
  return ids
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

test('los 8 estilos se llaman con las palabras aprobadas, y sus ids son los de la tabla de medidas', () => {
  assert.deepEqual(
    PLANTILLAS_SUB.map((p) => p.nombre),
    APROBADOS
  )
  assert.deepEqual(
    PLANTILLAS_SUB.map((p) => p.id),
    Object.keys(MEDIDAS_SUB.estilos)
  )
  // Cada id es su nombre, en minúsculas, sin tildes y con guiones.
  for (const p of PLANTILLAS_SUB) assert.equal(p.id, sinTildes(p.nombre).replaceAll(' ', '-'))
})

test('ningún estilo nuevo se llama como una red, ni la lleva dentro', () => {
  for (const red of redes())
    for (const p of PLANTILLAS_SUB) {
      assert.ok(!sinTildes(p.nombre).replaceAll(' ', '').includes(red), `${p.nombre} lleva «${red}»`)
      assert.ok(!p.id.replaceAll('-', '').includes(red), `${p.id} lleva «${red}»`)
    }
})

/** Los nombres aprobados de las animaciones (Spec 22.C2), en el orden del Editor. */
const ANIMACIONES_APROBADAS = [
  'Fundido',
  'Pop',
  'Subir',
  'Zoom suave',
  'Palabra a palabra',
  'Máquina de escribir',
  'Ninguna'
]

test('las animaciones se llaman por lo que hacen: los nombres aprobados, sin una red ni un nombre propio', () => {
  assert.deepEqual(
    ANIMACIONES_TEXTO.map((a) => a.nombre),
    ANIMACIONES_APROBADAS
  )
  assert.deepEqual(
    ANIMACIONES_TEXTO.filter((a) => a.id !== 'ninguna').map((a) => a.id),
    Object.keys(MEDIDAS_SUB.animaciones)
  )
  assert.deepEqual(
    CURVAS_ANIM.map((c) => c.nombre),
    ['Suave', 'Lineal', 'Pausada']
  )
  for (const red of redes())
    for (const a of [...ANIMACIONES_TEXTO, ...CURVAS_ANIM]) {
      assert.ok(!sinTildes(a.nombre).replaceAll(' ', '').includes(red), `${a.nombre} lleva «${red}»`)
      assert.ok(!a.id.includes(red), `${a.id} lleva «${red}»`)
    }
  // Un nombre propio empezaría en mayúscula a media frase: cada nombre es una palabra común, solo con su inicial.
  for (const a of [...ANIMACIONES_TEXTO, ...CURVAS_ANIM])
    assert.equal(a.nombre.slice(1), a.nombre.slice(1).toLowerCase(), a.nombre)
})

// Los archivos que dibujan o eligen los estilos de subtítulos, y su documentación. `RecortesClip.tsx` queda fuera: nombra
// las redes en el selector de formato del video, que no es un estilo.
const ARCHIVOS_ESTILO = [
  'web/src/Editor.tsx',
  'shared/subtitulos.ts',
  'shared/recortes.ts',
  'skills/video-base/overlays/src/estado.mjs',
  'skills/video-base/overlays/src/estado.d.mts',
  'skills/video-base/overlays/src/Video.tsx',
  'skills/video-base/overlays/src/estilos.css',
  'skills/video-base/scripts/unir.py',
  'web/src/Recortes.css',
  'web/src/overlay-previa.ts',
  'web/src/overlay-previa.test.ts',
  'server/subtitulos.test.ts',
  'server/subtitulos-renderers.test.ts',
  'docs/agents/estilos-subtitulos.md'
]

test('un id de antes con el nombre de una red solo queda como llave de IDS_VIEJOS', () => {
  const viejos = Object.keys(IDS_VIEJOS).filter((id) => redes().includes(id))
  assert.ok(viejos.length > 0, 'la prueba debe vigilar al menos un id de antes')
  for (const archivo of ARCHIVOS_ESTILO) {
    const lineas = readFileSync(join(REPO, archivo), 'utf8').split('\n')
    for (const id of viejos)
      lineas.forEach((linea, n) => {
        if (!new RegExp(`\\b${id}\\b`, 'i').test(linea)) return
        // La llave de la tabla, en TS (`id: 'bloque',`) o en Python (`"id": "bloque",`).
        const llave = new RegExp(`^\\s*["']?${id}["']?: ["']${IDS_VIEJOS[id as keyof typeof IDS_VIEJOS]}["'],?$`)
        assert.match(linea, llave, `${archivo}:${n + 1} nombra un id de antes fuera de IDS_VIEJOS`)
      })
  }
})
