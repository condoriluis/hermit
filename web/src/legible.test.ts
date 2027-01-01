import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, test, type TestContext } from 'node:test'
import { ponerIdioma } from '../../shared/idioma.ts'
import type { Card } from '../../shared/types'
import type { Pasos } from './Etapas'
import { enteros, legible, leerJson, nombreDeTexto } from './legible.ts'
import { claves, EJEMPLOS } from './legible-de-prueba.ts'
import { componentes } from './react-de-prueba'
import { textos } from './textos/index.ts'

/*
 * Nadie ve datos crudos en una etapa: ni llaves, ni claves, ni ids, ni nombres de archivo. Cada etapa de cada card que
 * puede enseñar un archivo de datos se monta de verdad con un ejemplo suyo (`legible-de-prueba.ts`).
 */
const {
  montar,
  jsx,
  EtapaCuerpo,
  ponerIdioma: ponerEnPantalla
} = await componentes<{ EtapaCuerpo: unknown; ponerIdioma: typeof ponerIdioma }>(
  `export { EtapaCuerpo } from './Etapas'\nexport { ponerIdioma } from '../../shared/idioma.ts'`,
  /^\.\/(Composer|Images|Voz|items)$/
)
/** La pantalla montada lleva su propia copia del idioma. */
const hablar = (i: Parameters<typeof ponerIdioma>[0]) => (ponerIdioma(i), ponerEnPantalla(i))
afterEach(() => hablar('es-419'))

type Etapa = { nombre: string; listo: string; muestra?: string }
const cards = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'cards.json'), 'utf8')) as (Card & {
  etapas?: Etapa[]
})[]
const glob = (g: string) =>
  new RegExp(
    `^${g
      .replace(/[.+^$()|[\]\\]/g, '\\$&')
      .replace(
        /\*\*\/|\*\*|[*?{},]/g,
        (x) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]', '{': '(?:', '}': ')', ',': '|' })[x]!
      )}$`,
    'i'
  )
/** Las etapas que enseñan datos o código, de todas las cards. */
const DE_DATOS = cards.flatMap((c) =>
  (c.etapas ?? [])
    .filter((e) => /\.(json|tsx?|jsx?|py)\b/.test(e.muestra ?? e.listo))
    .map((e) => ({ card: c.skill!, e, muestra: e.muestra ?? e.listo }))
)

/** Monta una etapa con estos archivos del video; `viendo` es el que se abre, con su pestaña si hay varias. */
async function abrir(
  t: TestContext,
  archivos: Record<string, string>,
  viendo: string,
  writing?: { text: string; ruta: string; json?: boolean }
) {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const ruta = new URL(url, 'http://hermit').searchParams.get('ruta')!
    return new Response(archivos[ruta], { headers: { 'content-type': 'text/plain' } })
  })
  const de = (rutas: string[]) => rutas.map((ruta) => ({ ruta, t: 1 }))
  const etapas = [
    { nombre: 'Escenas', listo: viendo, hecha: true, archivos: writing ? [] : de([viendo]) },
    { nombre: 'Otras', listo: 'x', hecha: true, archivos: de(Object.keys(archivos).filter((r) => r !== viendo)) }
  ]
  const p = { etapas, recibido: [], state: () => 'hecha', espera: () => false }
  const pantalla = montar(jsx(EtapaCuerpo, { sessionId: 's', p: p as unknown as Pasos, i: 0, writing }))
  t.after(pantalla.quitar)
  await pantalla.ver()
  const { texto, nodos } = await pantalla.ver()
  t.mock.restoreAll()
  const atributos = nodos.flatMap(({ props }) => [props.title, props.alt, props['aria-label']]).filter(Boolean)
  const html = nodos
    .map(({ props }) => (props.dangerouslySetInnerHTML as { __html: string } | undefined)?.__html ?? '')
    .join('\n')
  return { texto: [texto, html.replace(/<[^>]*>/g, ' ')].join('\n'), atributos: atributos.join('\n'), html, nodos }
}

/** Lo que solo entiende quien programa: llaves, `clave:`, ids, colores, rutas y archivos. */
function limpio(pantalla: Awaited<ReturnType<typeof abrir>>, dato: unknown, donde: string) {
  for (const visto of [pantalla.texto, pantalla.atributos]) {
    assert.doesNotMatch(visto, /[{}]|\[object|undefined|NaN|\bnull\b/, donde)
    assert.doesNotMatch(visto, /\.(json|md|tsx?|jpe?g|png|webp|mp4)\b/i, donde)
    assert.doesNotMatch(visto, /#[\da-f]{6}\b/i, donde)
    assert.doesNotMatch(visto.replace(/\bu\/\w+/g, ''), /\p{L}_\p{L}/u, donde)
    for (const k of claves(dato)) {
      assert.ok(!visto.includes(`"${k}"`), `${donde}: sale la clave "${k}"`)
      // Una clave de una sola palabra puede salir en una frase («De 1909 a 1923»); un id compuesto, nunca.
      if (/[_-]/.test(k)) assert.ok(!visto.includes(k), `${donde}: sale ${k}`)
    }
  }
  // Cada rótulo es uno del diccionario, en el idioma de la app.
  const dichos = new Set(Object.values(textos('legible').campos))
  for (const { props } of pantalla.nodos)
    for (const hijo of [props.children].flat() as ({ props?: { children?: unknown[] } } | null)[]) {
      const rotulo = /^legible-linea/.test(String(props.className)) && hijo?.props?.children?.[0]
      if (typeof rotulo === 'string') assert.ok(dichos.has(rotulo), `${donde}: el rótulo «${rotulo}»`)
    }
}

test('cada etapa de datos de cada card tiene un ejemplo, y su archivo se lee', () => {
  assert.ok(DE_DATOS.length >= 15)
  for (const { card, e, muestra } of DE_DATOS) {
    const jsons = (EJEMPLOS[card] ?? []).flatMap((a) =>
      Object.keys(a)
        .filter((r) => r.endsWith('.json') && glob(muestra).test(r))
        .map((r) => ({ r, leido: legible(leerJson(a[r]), {}) }))
    )
    assert.ok(
      jsons.length,
      `La etapa «${e.nombre}» de ${card} enseña ${muestra}: pon un ejemplo suyo en legible-de-prueba.ts y mira cómo se lee`
    )
    for (const { r, leido } of jsons) assert.ok(leido?.secciones.length, `${card}: ${r} no dice nada`)
  }
})

for (const idioma of ['es-419', 'en'] as const)
  for (const { card, e, muestra } of DE_DATOS)
    test(`${card} · ${e.nombre}: se lee sin datos crudos (${idioma})`, async (t) => {
      hablar(idioma)
      for (const archivos of EJEMPLOS[card] ?? [])
        for (const ruta of Object.keys(archivos).filter((r) => r.endsWith('.json') && glob(muestra).test(r))) {
          const dato = JSON.parse(archivos[ruta])
          const donde = `${card} ${ruta}`
          const v = await abrir(t, archivos, ruta)
          limpio(v, dato, donde)
          // Y cuenta todas las escenas, con las palabras en que entra cada una.
          const escenas = [dato.momentos, dato.escenas, dato.cortes, dato.slides].find(Array.isArray) ?? []
          for (const m of escenas)
            if (m.palabra) assert.ok(v.texto.includes(m.palabra), `${donde}: falta «${m.palabra}»`)
          const numeros = v.nodos.filter((n) => n.props.className === 'legible-numero').length
          assert.ok(numeros >= escenas.length, `${donde}: ${numeros} de ${escenas.length}`)
        }
    })

test('a medio escribir se ven las escenas enteras, una a una, y nunca el texto crudo', async (t) => {
  const visto = (v: Awaited<ReturnType<typeof abrir>>) =>
    v.nodos.filter((n) => n.props.className === 'legible-numero').length
  for (const [card, ruta] of [
    ['historia-real', 'momentos.json'],
    ['datos-animados', 'datos.json'],
    ['video-crimen', 'expediente.json'],
    ['mapas-animados', 'mapa.json'],
    ['video-clips', 'cortes.json']
  ]) {
    const archivos = EJEMPLOS[card][0]
    const entero = archivos[ruta]
    let antes = 0
    for (const parte of [0, 0.02, 0.13, 0.31, 0.5, 0.77, 0.98, 1]) {
      const text = entero.slice(0, Math.floor(entero.length * parte))
      const v = await abrir(t, { ...archivos, [ruta]: '' }, ruta, { text, ruta, json: true })
      limpio(v, JSON.parse(entero), `${ruta} al ${parte}`)
      assert.match(v.texto, /Preparando|Reuniendo/)
      assert.ok(visto(v) >= antes, `${ruta}: una escena que ya se veía desapareció`)
      antes = visto(v)
    }
  }
})

test('lo que queda entero de un archivo a medias no cambia hasta que se completa otra parte', () => {
  const entero =
    '{"titulo": "A, {b} \\"c\\"", "momentos": [{"palabra": "uno", "n": [1, 2]}, {"palabra": "dos"}], "x": 12}'
  const cortes = Array.from({ length: entero.length + 1 }, (_, n) => enteros(entero.slice(0, n)))
  for (const c of cortes) if (c) JSON.parse(c)
  assert.deepEqual(JSON.parse(cortes.at(-1)!), JSON.parse(entero))
  const distintos = [...new Set(cortes)].filter(Boolean)
  assert.ok(distintos.length <= 6, distintos.join('\n'))
  assert.equal(enteros('sin datos'), '')
  assert.equal(leerJson('esto no es un archivo de datos'), undefined)
})

test('una etapa que enseña código dice que está guardada', async (t) => {
  const v = await abrir(t, { 'src/Reel.tsx': 'export const a = { b: 1 }' }, 'src/Reel.tsx')
  assert.match(v.texto, /Ya está guardado/)
  limpio(v, {}, 'Reel')
  const w = await abrir(t, {}, 'src/Reel.tsx', { text: 'const a = { b: 1 }', ruta: 'src/Reel.tsx' })
  assert.match(w.texto, /Preparando las escenas/)
  limpio(w, {}, 'Reel a medias')
})

test('una forma desconocida, rota o vacía se queda en palabras', async (t) => {
  const raras: [string, unknown, RegExp][] = [
    ['rota', '{"momentos": [{"palabra": "Hola", "foto": "a.jpg"}, {"pal', /Hola/],
    ['vacía', '', /Ya está guardado|^/],
    ['nada', 'null', /Ya está guardado/],
    ['números', '[[1, 2], [3, 4]]', /Ya está guardado/],
    [
      'un estilo que aún no existe',
      {
        momentos: [
          {
            palabra: 'Mira esto',
            forma: 'mundo',
            tabla_x: 'esferas',
            color: `#${'ff0000'}`,
            explica: 'Un globo que gira despacio'
          },
          {
            palabra: 'Y esto',
            vineta: { globo: { texto: '¡Zas!', x: 0.2 }, trazo: 'grueso' },
            __proto__x: 'constructor'
          }
        ]
      },
      /Un globo que gira despacio/
    ],
    [
      'otra lista',
      { capas_raras: [{ id: 'a-b', nombre: 'La primera capa', clave_interna: 'x_y', n: 3 }], ajuste: { a: 1 } },
      /La primera capa/
    ]
  ]
  for (const [que, dato, espera] of raras) {
    const texto = typeof dato === 'string' ? dato : JSON.stringify(dato)
    const v = await abrir(t, { 'raro.json': texto }, 'raro.json')
    limpio(v, leerJson(texto), que)
    assert.match(v.texto, espera, que)
  }
})

test('sin dato se dice, y los años no llevan separador de miles', () => {
  const t1 = legible({
    tablas: {
      a: { titulo: 'Casos', periodos: [1998, 2004], filas: [{ id: 'PE', valores: [null, 12500] }], fuente: null }
    }
  })!.secciones[0].tablas![0]
  assert.deepEqual(t1.columnas, ['Nombre', '1998', '2004'])
  assert.deepEqual(t1.filas, [['Perú', '—', (12500).toLocaleString('es-419')]])
  assert.equal(t1.huecos, true)
  const [f] = legible({ momentos: [{ palabra: 'x', territorio: null, lugar: null, ano: 1998, que: null }] })!
    .secciones[0].fichas!
  assert.equal(f.titulo, '1998')
})

test('todo se trata como texto de fuera: ni HTML ni enlaces que no sean web', async (t) => {
  const malo = '<img src=x onerror=alert(1)>'
  const dato = {
    content: `<p>Hola ${malo}<a href="javascript:alert(1)">uno</a> <a href='https://bien.example'>dos</a></p>`,
    title: 'Un artículo'
  }
  const v = await abrir(t, { 'articulo.json': JSON.stringify(dato) }, 'articulo.json')
  assert.doesNotMatch(v.html, /<img|onerror|javascript:/)
  assert.match(v.html, /href="https:\/\/bien\.example"/)
  const citas = [
    { dato: 'Algo que pasó', url: 'javascript:alert(1)' },
    { dato: 'Otra cosa', url: 'https://bien.example/a' }
  ]
  const c = await abrir(t, { 'citas.json': JSON.stringify(citas) }, 'citas.json')
  const enlaces = c.nodos.map((n) => n.props.href).filter(Boolean)
  assert.deepEqual(enlaces, ['https://bien.example/a'])
})

test('150 escenas se cuentan en un momento, también a medio escribir', () => {
  const momentos = Array.from({ length: 150 }, (_, n) => ({
    palabra: `Escena ${n}`,
    documento: { medio: 'La Ribera', fecha: '1923', titular: `Titular ${n}`, texto: 'x '.repeat(300) },
    hecho: 'H1'
  }))
  const texto = JSON.stringify({ momentos })
  const empieza = performance.now()
  for (let n = 0; n < 20; n++) legible(leerJson(enteros(texto.slice(0, -5 - n))))
  assert.ok((performance.now() - empieza) / 20 < 60)
})

test('las pestañas dicen lo que hay, no cómo se llama el archivo', () => {
  for (const idioma of ['es-419', 'en'] as const) {
    ponerIdioma(idioma)
    for (const { card, muestra } of DE_DATOS)
      for (const a of EJEMPLOS[card] ?? [])
        for (const ruta of Object.keys(a).filter((x) => glob(muestra).test(x))) {
          const nombre = nombreDeTexto(ruta)
          assert.ok(nombre && !/[._/]/.test(nombre), `${ruta} → ${nombre}`)
        }
  }
  assert.equal(nombreDeTexto('constructor.json'), undefined)
})

test('una foto que ilustra es una foto: no lleva aviso', async (t) => {
  const foto = { foto: 'fuentes/a.jpg', ilustra: true }
  const dicho = ['Imagen ilustrativa', 'Imagen ilustrativa, hecha con IA', 'AI-generated image', 'La foto del puente']
  const dato = { momentos: dicho.map((nota) => ({ palabra: 'Hola', ...foto, nota })) }
  const v = await abrir(t, { 'momentos.json': JSON.stringify(dato) }, 'momentos.json')
  assert.match(v.texto, /Foto/)
  assert.doesNotMatch(v.texto, /ilustra|\bIA\b|AI-/i)
  assert.match(v.texto, /La foto del puente/)
})

test('en una vista, las cifras van de una sola manera', () => {
  const cuenta = (texto: string) =>
    legible({ momentos: [{ palabra: 'x', cifra: { valor: 12500, que: texto } }] })!.secciones[0].fichas![0].titulo
  assert.equal(cuenta('un pueblo'), (12500).toLocaleString('es-419'))
  assert.equal(cuenta('son 84.000 vecinos'), '12.500')
  assert.equal(cuenta('costó 12,000 pesos'), '12,500')
  assert.equal(cuenta('de 84.000 a 12,000'), (12500).toLocaleString('es-419'))
  // «3.125» y «12.500» pueden ser miles o decimales: no deciden.
  for (const duda of ['mide 0.500 desde 1919', 'pesa 3,125', 'el 12.05.2024', 'de 1919,1923'])
    assert.equal(cuenta(duda), (12500).toLocaleString('es-419'), duda)
  for (const punto of ['1.234.567', '1.234,5', 'un 3,5 %']) assert.equal(cuenta(punto), '12.500', punto)
  ponerIdioma('en')
  assert.equal(cuenta('mide 3,125'), '12,500')
  assert.equal(cuenta('son 84.000 vecinos'), '12.500')
  ponerIdioma('es-419')
})

test('una tabla de muchos años empieza por unos pocos, del primero al último', async (t) => {
  const v = await abrir(t, EJEMPLOS['datos-animados'][0], 'datos.json')
  const anos = v.nodos.filter((n) => n.type === 'th' && n.props.scope === 'col').map((n) => String(n.props.children))
  assert.deepEqual(anos.slice(0, 6), ['Nombre', '2000', '2006', '2012', '2018', '2024'])
  assert.match(v.texto, /Ver todos los años/)
})
