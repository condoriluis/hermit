import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

/**
 * El instalador de Windows en español e inglés: lo que pregunta al desinstalar está en los dos. Cómo se ve solo se
 * comprueba en Windows: aquí se mira lo que se le da a NSIS y a electron-builder.
 */
const leer = (f: string) => readFileSync(join(import.meta.dirname, f), 'utf8')
const nsh = leer('instalador.nsh')
/** Los números de Windows para cada idioma de `installerLanguages`. */
const LCID: Record<string, string> = { en_US: '1033', es_ES: '3082' }

const cadenas = [...nsh.matchAll(/^LangString (\S+) (\d+) "(.*)"\r?$/gm)].map(([, nombre, idioma, texto]) => ({
  nombre,
  idioma,
  texto
}))
const preguntas = [...nsh.matchAll(/^\s*MessageBox (.*)$/gm)].map((m) => m[1])

test('las dos preguntas del instalador están en los dos idiomas que lleva', () => {
  const lleva = /installerLanguages: \[(.*)\]/.exec(leer('compilar.mjs'))?.[1].match(/\w+/g) ?? []
  assert.deepEqual(lleva, ['en_US', 'es_ES'], 'el primero es para quien no usa ninguno de los dos')
  assert.equal(preguntas.length, 2)
  for (const p of preguntas) {
    const nombre = /"\$\((\w+)\)"/.exec(p)?.[1]
    assert.ok(nombre, `una pregunta escrita a mano: ${p}`)
    const suyas = cadenas.filter((c) => c.nombre === nombre)
    assert.deepEqual(suyas.map((c) => c.idioma).sort(), lleva.map((l) => LCID[l]).sort(), nombre)
    const [una, otra] = suyas.map((c) => c.texto)
    assert.notEqual(una, otra)
    // La carpeta y los renglones, iguales en los dos.
    const partes = (x: string) => x.match(/\$INSTDIR\\app|\$\\n/g)
    assert.deepEqual(partes(una), partes(otra))
  }
})

test('el primer idioma que aparece en instalador.nsh es el primero de los que lleva: el de quien no usa ninguno', () => {
  const lleva = /installerLanguages: \[(.*)\]/.exec(leer('compilar.mjs'))?.[1].match(/\w+/g) ?? []
  assert.deepEqual(
    [...new Set(cadenas.map((c) => c.idioma))],
    lleva.map((l) => LCID[l])
  )
})

test('en español, las preguntas dicen lo de siempre', () => {
  assert.deepEqual(
    cadenas.filter((c) => c.idioma === LCID.es_ES).map((c) => c.texto),
    [
      '¿Borrar también tus videos y tus hilos?$\\n$\\nSi dices que no, se quedan en $INSTDIR\\app (carpetas «trabajo» y «data»).',
      '¿Borrar también la IA local que bajó Hermit (unos 5 a 10 GB)?$\\n$\\nSi vuelves a instalar Hermit, se baja otra vez.'
    ]
  )
})
