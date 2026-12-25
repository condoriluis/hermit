import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import {
  alCambiarIdioma,
  IDIOMAS,
  type Idioma,
  idioma,
  idiomaDeLang,
  idiomaInicial,
  langDe,
  ponerIdioma
} from './idioma.ts'
import { diccionarios, plural, type Textos } from './textos/diccionarios.ts'

afterEach(() => ponerIdioma('es-419'))

test('quien ya tenía hilos sigue en español; quien empieza, en el idioma de su computadora', () => {
  const nueva = (sistema: string) => idiomaInicial({ hayHilos: false, sistema })
  assert.equal(nueva('es-MX'), 'es-419')
  assert.equal(nueva('es'), 'es-419')
  assert.equal(nueva('en-GB'), 'en')
  assert.equal(nueva('fr'), 'en')
  assert.equal(nueva('est'), 'en', 'el estonio no es español')
  assert.equal(idiomaInicial({ hayHilos: true, sistema: 'en-US' }), 'es-419')
  assert.equal(idiomaInicial({ guardado: 'en', hayHilos: true, sistema: 'es-MX' }), 'en', 'manda el guardado')
  assert.equal(idiomaInicial({ guardado: 'klingon', hayHilos: false, sistema: 'en-US' }), 'en')
})

test('cambiar el idioma avisa una vez, y poner el mismo no avisa', () => {
  const vistos: Idioma[] = []
  const dejar = alCambiarIdioma(() => vistos.push(idioma()))
  ponerIdioma('en')
  ponerIdioma('en')
  ponerIdioma('es-419')
  dejar()
  ponerIdioma('en')
  assert.deepEqual(vistos, ['en', 'es-419'])
})

test('la página en español sigue diciendo `es`, y de su `lang` sale el mismo idioma', () => {
  assert.equal(langDe('es-419'), 'es')
  for (const i of IDIOMAS) assert.equal(idiomaDeLang(langDe(i)), i)
  assert.equal(idiomaDeLang(''), 'es-419')
})

const es = {
  guardar: 'Guardar',
  grupo: { nombre: 'Videos' },
  borrados: (n: number, donde: string) => `Se ${plural(n, 'borró', 'borraron')} ${n} de ${donde}.`
}
const en: Textos<typeof es> = {
  guardar: 'Save',
  grupo: { nombre: 'Videos' },
  borrados: (n, donde) => `Deleted ${n} from ${donde}.`
}
const { textos, dicho, enIdioma } = diccionarios({ prueba: { es, en } })

test('un error en un diccionario no pasa `npm run typecheck`', () => {
  // Cada `@ts-expect-error` falla ahí si el renglón de debajo deja de ser un error.
  const malos: Textos<typeof es>[] = [
    // @ts-expect-error: falta `grupo`
    { guardar: 'Save', borrados: () => '' },
    // @ts-expect-error: falta un texto dentro de un grupo
    { ...en, grupo: {} },
    // @ts-expect-error: pide un valor más que el español
    { ...en, borrados: (n: number, donde: string, otro: string) => `${n}${donde}${otro}` },
    // @ts-expect-error: ese valor es un número
    { ...en, borrados: (n: string) => n.trim() },
    // @ts-expect-error: en español es un texto suelto
    { ...en, guardar: () => 'Save' },
    // @ts-expect-error: sobra uno que el español no tiene
    { ...en, borrar: 'Delete' }
  ]
  assert.equal(malos.length, 6)
  const nunca = () => {
    // @ts-expect-error: no hay esa clave
    dicho('prueba', 'gaurdar')
    // @ts-expect-error: `grupo` no es un texto
    dicho('prueba', 'grupo')
    // @ts-expect-error: faltan sus datos
    dicho('prueba', 'borrados')
    // @ts-expect-error: no lleva datos
    dicho('prueba', 'guardar', 3)
    // @ts-expect-error: no hay esa área
    dicho('otra', 'guardar')
  }
  assert.ok(nunca)
})

test('los textos salen en el idioma de ahora, con su plural', () => {
  assert.equal(textos('prueba').guardar, 'Guardar')
  assert.equal(textos('prueba').borrados(1, 'tu disco'), 'Se borró 1 de tu disco.')
  assert.equal(textos('prueba').borrados(0, 'tu disco'), 'Se borraron 0 de tu disco.')
  ponerIdioma('en')
  assert.equal(textos('prueba').guardar, 'Save')
  assert.equal(textos('prueba').borrados(2, 'your disk'), 'Deleted 2 from your disk.')
})

test('lo guardado con su `clave` se vuelve a decir en otro idioma; lo de antes se queda como estaba', () => {
  const guardado = JSON.parse(JSON.stringify(dicho('prueba', 'borrados', 2, 'D:')))
  assert.deepEqual(guardado, { texto: 'Se borraron 2 de D:.', clave: 'prueba.borrados', datos: [2, 'D:'] })
  assert.deepEqual(dicho('prueba', 'guardar'), { texto: 'Guardar', clave: 'prueba.guardar' })
  ponerIdioma('en')
  assert.equal(enIdioma(guardado.texto, guardado), 'Deleted 2 from D:.')
  assert.equal(enIdioma('Se rompió.'), 'Se rompió.', 'sin clave')
  for (const clave of ['prueba.yaNoEsta', 'otra.guardar', 'prueba.grupo', 'prueba.toString', 'suelta', ''])
    assert.equal(enIdioma('Se rompió.', { clave }), 'Se rompió.', clave)
  // Otra versión de la app: la frase pide otros datos de los que se guardaron.
  for (const datos of [undefined, [2], [2, 'D:', 'más'], [null, 'D:', 'más']] as (number[] | undefined)[])
    assert.equal(enIdioma('Se rompió.', { clave: 'prueba.borrados', datos }), 'Se rompió.', String(datos))
  assert.equal(enIdioma('Se rompió.', { clave: 'prueba.guardar', datos: [2] }), 'Se rompió.')
})

test('el español alargado alarga cada texto un tercio, también los de dentro y los que llevan datos', () => {
  ponerIdioma('es-419-x-largo')
  const t = textos('prueba')
  assert.equal(t.guardar, 'Guardar ~~~')
  assert.equal(t.grupo.nombre, 'Videos ~~~')
  assert.match(t.borrados(3, 'D:'), /^Se borraron 3 de D:\. ~+( ~+)*$/)
  assert.equal((1234.5).toLocaleString(idioma()), (1234.5).toLocaleString('es-419'), 'las cifras, como en español')
})

test('una etiqueta con `get` cambia con el idioma, también dentro de una pareja; copiarla la congela', () => {
  const objeto = {
    id: 'g',
    get nombre() {
      return textos('prueba').guardar
    }
  }
  const pareja = Object.defineProperty(['g', ''], 1, { get: () => textos('prueba').guardar, enumerable: true })
  const [copia, [...parejaCopia]] = [{ ...objeto }, pareja]
  const lista = [...[objeto]]
  ponerIdioma('en')
  assert.equal(objeto.nombre, 'Save')
  assert.equal(lista[0].nombre, 'Save', 'copiar la lista no copia sus objetos')
  assert.deepEqual(
    [pareja].map(([, nombre]) => nombre),
    ['Save']
  )
  assert.equal(copia.nombre, 'Guardar')
  assert.equal(parejaCopia[1], 'Guardar')
})
