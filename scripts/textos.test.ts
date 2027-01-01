/**
 * La guardia de los idiomas: ningún texto que lee la persona se escribe en el código, va en el diccionario de su área.
 * Lee cada archivo como árbol, con el analizador de Vite, y mira dónde está el texto, no en qué idioma: uno en inglés
 * también falla. Lo que mira:
 * - en una pantalla, el texto entre etiquetas, el que sale de `{…}` y los atributos que se ven (`ATRIBUTOS`);
 * - en la web, `shared/` y Electron, las propiedades que son un rótulo (`ROTULOS`);
 * - en todas partes, `new Error('…')`, `toast.error('…')`, `setError('…')` y sus parientes, y `{ error: '…' }`
 *   (en los Workers vale con su `clave` al lado).
 * No ve lo que pasa por una variable o por una función: para eso están la revisión y el español alargado.
 *
 * Lo que aún no se traduce está en `scripts/textos-pendientes/<area>.txt`, un archivo por renglón. Dos listas no se vacían:
 * `solo-agente.txt` y `creador.txt`. Guía: `docs/agents/idiomas.md`.
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { parseSync } from 'vite'
import { textos as textosDeElectron } from '../electron/textos.ts'
import { textos } from '../server/textos/index.ts'
import { CLAVES_TURNO } from '../shared/errores.ts'
import { ponerIdioma } from '../shared/idioma.ts'

const RAIZ = join(import.meta.dirname, '..')
const PENDIENTES = join(RAIZ, 'scripts', 'textos-pendientes')
const CARPETAS = ['web/src', 'server', 'shared', 'electron', 'licencias/src', 'nube/src']

const ATRIBUTOS = new Set(
  'title placeholder alt label aria-label aria-description aria-placeholder aria-roledescription aria-valuetext data-tip accion action cuando cuenta detalle etiqueta nombre nota ocupado para texto tipo titulo'.split(
    ' '
  )
)
const ROTULOS = new Set(
  'label title titulo nombre texto descripcion ayuda nota placeholder detalle cuerpo si no message detail'.split(' ')
)

/** Los errores de la app, con los que no lo dicen en su nombre, y las llamadas que enseñan un texto. */
const ERRORES = /^((Error|Fallo)\w*|\w+Error|Rechazado|SinEmpezar|Pasajero|LimiteMeta)$/
const AVISAN = /^(toast\.\w+|set\w*(Error|Fallo|Aviso)\w*|fallar)$/

/**
 * Lo que se escribe igual en los dos idiomas: nombres propios, unidades y teclas. Lo que use un área sola no entra aquí:
 * lleva su `texto-fijo: nombre propio`.
 */
const NOMBRES = new Set(
  `Hermit Claude Code Codex ChatGPT OpenAI OpenCode Anthropic DeepSeek Grok Antigravity Gemini Cursor Muse Pi Devin
  Google Flow Vids Studio AI Edge Chrome Windows Mac macOS Linux Meta Facebook Instagram TikTok YouTube Shorts Reels
  Cloudflare PayPal Deepgram ElevenLabs Fish Audio Python FFmpeg Whisper Parakeet Remotion NVIDIA GitHub Reddit API
  GB MB KB px fps kbps Hz kHz dB ms s min h x K USD MP4 MP3 WAV PNG JPG WebP GIF PDF HTML GLB SRT
  Ctrl Alt Shift Enter Esc Tab`.split(/\s+/)
)

type Nodo = { type: string; start: number; end: number; [k: string]: unknown }
type Hallazgo = { linea: number; texto: string }

const esNombre = (texto: string) =>
  (texto.match(/[\p{L}\p{N}]+/gu) ?? []).every((p) => /^\d+$/.test(p) || NOMBRES.has(p))

/** Los textos escritos a mano en un archivo, sin los que llevan `texto-fijo: <por qué>` en el renglón de encima. */
function escritos(ruta: string, codigo: string): Hallazgo[] {
  const { program, errors } = parseSync(ruta, codigo)
  assert.deepEqual(
    errors.map((e) => e.message),
    [],
    ruta
  )
  const hallazgos: Hallazgo[] = []
  const renglones = codigo.split('\n')
  const lineaDe = (pos: number) => codigo.slice(0, pos).split('\n').length
  /** Si encima de ese renglón, en su comentario, dice por qué se queda. */
  const fijo = (linea: number) => {
    for (let i = linea - 2; i >= 0 && /^\s*(\/\/|\/?\*|\{\/\*)/.test(renglones[i]); i--)
      if (/texto-fijo: *[^\s*]/.test(renglones[i])) return true
    return false
  }
  const anotar = (texto: string, nodo: Nodo, dueños: Nodo[]) => {
    if (!/\p{L}/u.test(texto) || esNombre(texto)) return
    const lineas = [nodo, ...dueños].map((n) => lineaDe(n.start))
    // Un texto entre etiquetas empieza en el salto de renglón de antes: cuenta donde se ve la primera letra.
    if (nodo.type === 'JSXText') lineas[0] = lineaDe(nodo.start + texto.search(/\S/))
    if (!lineas.some(fijo)) hallazgos.push({ linea: lineas[0], texto: texto.replace(/\s+/g, ' ').trim() })
  }

  /** Lo que una expresión puede dejar a la vista: no lo que solo compara o pasa a una función. */
  const aLaVista = (e: Nodo | null | undefined, dueños: Nodo[]): void => {
    if (!e) return
    const ver = (...claves: string[]) => {
      for (const k of claves) aLaVista(e[k] as Nodo, dueños)
    }
    if (e.type === 'Literal' && typeof e.value === 'string') anotar(e.value, e, dueños)
    else if (e.type === 'TemplateLiteral') {
      const texto = (e.quasis as { value: { cooked: string } }[]).map((q) => q.value.cooked).join('…')
      if (/\p{L}/u.test(texto) && !esNombre(texto)) anotar(texto, e, dueños)
      else for (const x of e.expressions as Nodo[]) aLaVista(x, dueños)
    } else if (e.type === 'ConditionalExpression') ver('consequent', 'alternate')
    else if (e.type === 'LogicalExpression') ver(...(e.operator === '&&' ? ['right'] : ['left', 'right']))
    else if (e.type === 'BinaryExpression' && e.operator === '+') ver('left', 'right')
    else if (e.type === 'ParenthesizedExpression' || /^TS\w+Expression$/.test(e.type)) ver('expression')
  }

  const rotulos = /^(web|shared|electron)\//.test(ruta)
  // Los Workers mandan su error en español con su `clave`, y la app lo dice en su idioma.
  const conClave = /^(nube|licencias)\//.test(ruta)
    ? (n: Nodo) => (n.properties as { key?: { name?: string } }[]).some((p) => p.key?.name === 'clave')
    : () => false
  /** `frase`: la instrucción donde está, que también puede llevar el comentario. */
  const andar = (x: unknown, frase: Nodo[]): void => {
    if (!x || typeof x !== 'object') return
    if (Array.isArray(x)) {
      for (const y of x) andar(y, frase)
      return
    }
    const n = x as Nodo
    if (/^(Variable|Expression|Throw|Return|Property)\w*(Declaration|Statement|Definition)$/.test(n.type)) frase = [n]
    if (n.type === 'JSXText') anotar(n.value as string, n, [])
    else if (n.type === 'JSXElement' || n.type === 'JSXFragment') {
      for (const h of n.children as Nodo[]) if (h.type === 'JSXExpressionContainer') aLaVista(h.expression as Nodo, [h])
    } else if (n.type === 'JSXAttribute' && ATRIBUTOS.has((n.name as { name: string }).name)) {
      const v = n.value as Nodo | null
      aLaVista(v?.type === 'JSXExpressionContainer' ? (v.expression as Nodo) : v, [n])
    } else if (
      (n.type === 'NewExpression' && ERRORES.test(codigo.slice((n.callee as Nodo).start, (n.callee as Nodo).end))) ||
      (n.type === 'CallExpression' && AVISAN.test(codigo.slice((n.callee as Nodo).start, (n.callee as Nodo).end)))
    ) {
      for (const a of n.arguments as Nodo[]) aLaVista(a, [n, ...frase])
    } else if (n.type === 'ObjectExpression' && conClave(n)) return
    else if (n.type === 'Property') {
      const k = n.key as { name?: string; value?: string }
      const clave = k.name ?? k.value ?? ''
      if (clave === 'error' || (rotulos && ROTULOS.has(clave))) aLaVista(n.value as Nodo, [n, ...frase])
    }
    for (const k in n) if (typeof n[k] === 'object') andar(n[k], frase)
  }
  andar(program, [])
  return hallazgos
}

/** Los archivos que lee la guardia, por su ruta desde la raíz y con `/`. */
const archivos = CARPETAS.flatMap((carpeta) =>
  readdirSync(join(RAIZ, carpeta), { recursive: true, encoding: 'utf8' }).map(
    (f) => `${carpeta}/${f.replaceAll('\\', '/')}`
  )
).filter(
  (f) =>
    /\.(ts|tsx|jsx)$/.test(f) &&
    !/\.(test|d)\.ts$|-de-prueba\.ts$|^(web\/src|server|shared)\/textos\/|^(electron|licencias\/src)\/textos\.ts$/.test(
      f
    )
)
const listas = readdirSync(PENDIENTES).map((lista) => ({
  lista,
  suyos: readFileSync(join(PENDIENTES, lista), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#'))
}))

test('ningún texto que lee la persona está escrito en el código', () => {
  const pendientes = new Set(listas.flatMap((l) => l.suyos))
  const mal = archivos
    .filter((f) => !pendientes.has(f))
    .flatMap((f) => escritos(f, readFileSync(join(RAIZ, f), 'utf8')).map((h) => `${f}:${h.linea}  «${h.texto}»`))
  assert.ok(
    !mal.length,
    `${mal.length} textos escritos en el código:\n\n${mal.join('\n')}\n
Pásalos a es.ts y en.ts de su área (<carpeta>/textos/<area>/) y léelos con useTextos, textos o falla.
Si es para el agente o un nombre propio, pon en el renglón de encima: // texto-fijo: <por qué>
Ejemplos: docs/agents/idiomas.md`
  )
})

test('las listas de pendientes solo nombran archivos que existen, cada uno en una', () => {
  const vistos = new Map<string, string>()
  for (const { lista, suyos } of listas)
    for (const f of suyos) {
      assert.ok(existsSync(join(RAIZ, f)), `scripts/textos-pendientes/${lista} nombra ${f}, que ya no está: quítalo`)
      assert.equal(vistos.get(f), undefined, `${f} está en ${lista} y en ${vistos.get(f)}`)
      vistos.set(f, lista)
    }
})

/** Las pantallas del creador que escriben fechas y cifras fijas en español. Todas están en `creador.txt`. */
const FIJAS_EN_ESPANOL = [
  'web/src/IdeasBase.tsx',
  'web/src/IdeasCanal.tsx',
  'web/src/IdeasInvestigacion.tsx',
  'web/src/IdeasPropuestas.tsx',
  'web/src/Liberar.tsx',
  'web/src/MisPublicaciones.tsx'
]

test('`IDIOMA` y `MESES_CORTOS`, fijos en español, solo los usan las pantallas del creador', () => {
  const usan = archivos.filter((f) => {
    const codigo = readFileSync(join(RAIZ, f), 'utf8')
    return [...codigo.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'[^']*\/(?:idioma|formato)(?:\.ts)?'/g)].some(
      (m) => /\b(IDIOMA|MESES_CORTOS)\b/.test(m[1])
    )
  })
  assert.deepEqual(usan.sort(), FIJAS_EN_ESPANOL, 'en lo demás, `idioma()` y `meses()`, leídos al escribir')
  const creador = listas.find((l) => l.lista === 'creador.txt')!.suyos
  assert.deepEqual(
    FIJAS_EN_ESPANOL.filter((f) => !creador.includes(f)),
    []
  )
})

/** Las marcas (`<b>`, `<nombre/>`) de cada texto de un diccionario, por su clave: `grupos.python.nombre` → `<b>`. */
function marcas(ruta: string, idioma: 'es' | 'en') {
  const codigo = readFileSync(join(RAIZ, ruta), 'utf8')
  const salida = new Map<string, string>()
  const andar = (o: Nodo, sitio: string) => {
    for (const p of o.properties as (Nodo & { key: { name?: string; value?: string }; value: Nodo })[]) {
      const clave = `${sitio}${p.key.name ?? p.key.value}`
      if (p.value.type === 'ObjectExpression') andar(p.value, `${clave}.`)
      else salida.set(clave, [...new Set(codigo.slice(p.start, p.end).match(/<\/?\w+\/?>/g))].sort().join(' '))
    }
  }
  const visitar = (x: unknown): void => {
    if (!x || typeof x !== 'object') return
    const n = x as Nodo
    if (n.type === 'VariableDeclarator' && (n.id as { name?: string }).name === idioma) andar(n.init as Nodo, '')
    else for (const k in n) if (typeof n[k] === 'object') visitar(n[k])
  }
  visitar(parseSync(ruta, codigo).program)
  return salida
}

test('cada texto lleva las mismas marcas en los dos idiomas', () => {
  const pares = ['web/src', 'server', 'shared'].flatMap((c) =>
    readdirSync(join(RAIZ, c, 'textos'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => [`${c}/textos/${d.name}/es.ts`, `${c}/textos/${d.name}/en.ts`])
  )
  pares.push(['electron/textos.ts', 'electron/textos.ts'])
  for (const [es, en] of pares) {
    const suyas = marcas(en, 'en')
    for (const [clave, m] of marcas(es, 'es')) assert.equal(suyas.get(clave), m, `${en}: las marcas de «${clave}»`)
  }
})

/**
 * Una misma frase en español se dice igual en inglés en toda la app. Aquí, las claves que la dicen de otra forma a
 * propósito, cada una con su porqué: `<carpeta>/<área>.<clave>`, o el grupo donde están. Van por clave y no por texto,
 * para que corregir el español no obligue a tocar esta lista.
 */
const OTRO_INGLES: Record<string, string> = {
  'web/chat.busca.0': 'va seguido de dónde busca («Search in…»); en los campos, de lo que busca («Search for»)',
  'web/medios.lista.cuantas': 'las mismas palabras; en inglés, además, pone los miles a las cifras',
  'server/opciones.paginaEstado': 'va seguido de una dirección («404 at…»), no de dónde se busca («in»)',
  'web/marco.antes': 'el grupo de los hilos más viejos («Earlier»), no el lado de una comparación («Before»)',
  'server/redes.nubeNo': 'la nube rechaza la petición («Not authorized»), no contesta que no a una pregunta',
  'web/opciones.requisitos.listo': 'el programa ya se puede usar («Ready»), no es algo que acabó («Done»)',
  'web/comunidad.metaLista': 'la meta ya se cumplió («Done»), no es algo que se puede usar («Ready»)',
  'web/composer.flow.actualizar': 'vuelve a leer los créditos («Refresh»), no baja una versión («Update»)',
  'web/youtube.publicacion': 'la fecha en que sale («Publish date»), no una publicación de la comunidad («Post»)',
  'web/opciones.radar.descartar': 'tira las fuentes propuestas («Discard»), no solo cierra un aviso («Dismiss»)',
  'web/voz.motor': 'la empresa que hace la voz («Provider»), no el programa que renderiza («Engine»)',
  'web/editor.direcciones': 'hacia dónde se mueve («Up», «Down»), no dónde está («Top», «Bottom»)',
  'web/linea.activarAudio': 'hace pareja con «Mute audio»; el del Editor, con «Mute»',
  'web/editor.fuente': 'el tipo de letra («Font»), no de dónde sale un dato («Source»)',
  'web/legible.valores': 'las cosas que se ven dibujadas en una escena («Desk», un mueble), no las partes de la app',
  'web/linea.pistaPiezas':
    'los trozos del video en la línea de tiempo («Pieces»), no las partes de un objeto («Parts»)',
  'server/exportar.sonidos': 'el nombre de cada efecto de sonido, como se conoce en inglés («Riser», «Bass», «Hit»)',
  'web/youtube.ver': 'el rótulo de un filtro («Show: All»), no un botón que abre algo («View»)',
  'web/opciones.apoyo.termino': 'se venció el apoyo («Ended»), no es un trabajo que acabó («Finished»)',
  'web/opciones.radar.volverAccion': 'contesta «Go back to…?»; no es el botón de la pantalla anterior («Back»)',
  'server/exportar.rearmandoVideo':
    'la segunda mitad de la exportación, después de renderizar; en el chat es todo el render',
  'electron.menu.voz': 'el menú de Mac que lee en voz alta («Speech»), no la voz de un video («Voice»)',
  'web/electron.direccion': 'la dirección de una página («Address»), no hacia dónde va una animación («Direction»)',
  'web/youtube.esfuerzos': 'cuánto piensa el modelo («High»), no el alto de una página («Height»)'
}

/** El código de una frase con datos, con cada dato por su orden: `(n) => `Van ${n}`` y `(v) => `Van ${v}`` son la misma. */
function sinNombres(codigo: string): string {
  const { program } = parseSync('frase.ts', `(${codigo})`)
  const nombres = [...codigo.split('=>')[0].matchAll(/[\p{L}_$][\p{L}\p{N}_$]*/gu)].map(([n]) => n)
  const sitios: Nodo[] = []
  const andar = (x: unknown): void => {
    if (!x || typeof x !== 'object') return
    const n = x as Nodo
    if (n.type === 'Identifier' && nombres.includes(n.name as string)) sitios.push(n)
    else for (const k in n) if (typeof n[k] === 'object') andar(n[k])
  }
  andar(program)
  let suyo = `(${codigo})`
  for (const n of sitios.sort((a, b) => b.start - a.start))
    suyo = `${suyo.slice(0, n.start)}#${nombres.indexOf(n.name as string)}${suyo.slice(n.end)}`
  return suyo
}

/** Los textos de un diccionario por su clave. */
function frases(o: object, sitio: string, salida = new Map<string, string>()) {
  for (const [k, v] of Object.entries(o)) {
    const clave = `${sitio}.${k}`
    if (typeof v === 'object') frases(v, clave, salida)
    else salida.set(clave, typeof v === 'function' ? sinNombres(String(v)) : v)
  }
  return salida
}

type Par = [es: Map<string, string>, en: Map<string, string>]

/** Cada frase en español con más de un inglés, con las claves de cada uno. */
function conVariosIngleses(pares: Par[], permitidas: string[]): string[] {
  const vistas = new Map<string, Map<string, string[]>>()
  for (const [es, en] of pares)
    for (const [clave, texto] of es) {
      if (permitidas.some((p) => clave === p || clave.startsWith(`${p}.`))) continue
      const suyas = vistas.get(texto) ?? new Map<string, string[]>()
      const ingles = en.get(clave) ?? ''
      vistas.set(texto, suyas.set(ingles, [...(suyas.get(ingles) ?? []), clave]))
    }
  return [...vistas]
    .filter(([, suyas]) => suyas.size > 1)
    .map(([es, suyas]) => [`«${es}»`, ...[...suyas].map(([en, c]) => `    “${en}”  ${c.join(', ')}`)].join('\n'))
}

test('una misma frase en español se dice igual en inglés en toda la app', async () => {
  const pares: Par[] = []
  for (const carpeta of ['web/src', 'server', 'shared'])
    for (const d of readdirSync(join(RAIZ, carpeta, 'textos'), { withFileTypes: true })) {
      if (!d.isDirectory()) continue
      const leer = async (i: 'es' | 'en') => {
        const modulo = await import(pathToFileURL(join(RAIZ, carpeta, 'textos', d.name, `${i}.ts`)).href)
        return frases(modulo[i], `${carpeta.split('/')[0]}/${d.name}`)
      }
      pares.push([await leer('es'), await leer('en')])
    }
  try {
    const deElectron = (i: 'es-419' | 'en') => {
      ponerIdioma(i)
      return frases(textosDeElectron('electron'), 'electron')
    }
    pares.push([deElectron('es-419'), deElectron('en')])
  } finally {
    ponerIdioma('es-419')
  }

  const claves = pares.flatMap(([es]) => [...es.keys()])
  assert.ok(claves.length > 1000, 'se leen todos los diccionarios')
  for (const p of Object.keys(OTRO_INGLES))
    assert.ok(
      claves.some((c) => c === p || c.startsWith(`${p}.`)),
      `OTRO_INGLES nombra ${p}, que ya no está: quítalo`
    )
  const mal = conVariosIngleses(pares, Object.keys(OTRO_INGLES))
  assert.ok(
    !mal.length,
    `${mal.length} frases con más de un inglés:\n\n${mal.join('\n')}\n
Di lo mismo en todos los en.ts. Si en uno significa otra cosa, pon su clave y su porqué en OTRO_INGLES, en este archivo.`
  )
})

test('dos frases con datos se comparan aunque sus datos se llamen distinto', () => {
  const par = (es: object, en: object, sitio: string): Par => [frases(es, sitio), frases(en, sitio)]
  const una = par({ x: (n: number) => `Van ${n}` }, { x: (n: number) => `${n} so far` }, 'una')
  const igual = par({ x: (v: number) => `Van ${v}` }, { x: (v: number) => `${v} so far` }, 'igual')
  const otra = par({ g: { x: (v: number) => `Van ${v}` } }, { g: { x: (v: number) => `${v} done` } }, 'otra')
  assert.deepEqual(conVariosIngleses([una, igual], []), [])
  assert.equal(conVariosIngleses([una, igual, otra], []).length, 1)
  assert.deepEqual(conVariosIngleses([una, igual, otra], ['otra.g']), [], 'una clave permitida vale por su grupo')
})

test('las claves con que el chat explica un turno cortado existen', () => {
  for (const clave of Object.values(CLAVES_TURNO)) {
    const [area, suya] = clave.split('.') as ['chat' | 'agentes', string]
    assert.ok(suya in textos(area), `falta «${suya}» en server/textos/${area}/ (CLAVES_TURNO, shared/errores.ts)`)
  }
})

test('la guardia ve un texto escrito a mano, y lo deja con su `texto-fijo`', () => {
  const ve = (codigo: string, ruta = 'web/src/Prueba.tsx') => escritos(ruta, codigo).map((h) => h.texto)
  const jsx = (dentro: string) => `export const X = () => (\n  <div>\n${dentro}\n  </div>\n)`

  assert.deepEqual(ve(jsx('    <b>Guardar</b>')), ['Guardar'])
  assert.deepEqual(ve(jsx('    <b>Save</b>')), ['Save'], 'en cualquier idioma')
  assert.deepEqual(ve(jsx('    {/* texto-fijo: nombre propio */}\n    <b>Guardar</b>')), [])
  assert.deepEqual(ve(jsx('    {/* texto-fijo: */}\n    <b>Guardar</b>')), ['Guardar'], 'sin decir por qué, no vale')
  assert.deepEqual(ve(jsx("    {va ? 'Guardando…' : 'Guardar'}")), ['Guardando…', 'Guardar'])
  assert.deepEqual(ve(jsx("    {estado === 'listo' && ver('listo')}")), [], 'lo que se compara o se pasa no se ve')
  assert.deepEqual(ve(jsx(`    <input placeholder={\`Busca en \${x}\`} className="campo ancho" />`)), ['Busca en …'])
  assert.deepEqual(ve(jsx('    <b>Hermit · {n} GB</b>')), [], 'nombres propios y unidades')
  assert.deepEqual(ve("export const T = [{ id: 'voz', nombre: 'Voz' }]"), ['Voz'])
  assert.deepEqual(ve("throw new Error('Se rompió')", 'server/x.ts'), ['Se rompió'])
  assert.deepEqual(ve("// texto-fijo: lo lee el agente\nthrow new Error('Se rompió')", 'server/x.ts'), [])
  assert.deepEqual(ve("toast.error('Se rompió'); setErrorCuenta(x ? '' : 'No se pudo')"), ['Se rompió', 'No se pudo'])
  assert.deepEqual(ve("json(res, 400, { error: 'Falta el video.' })", 'server/x.ts'), ['Falta el video.'])
  const conClave = "json({ error: 'Falta el video.', clave: 'redes.sinVideo' })"
  assert.deepEqual(ve(conClave, 'server/x.ts'), ['Falta el video.'])
  assert.deepEqual(ve(conClave, 'nube/src/x.ts'), [], 'el Worker no sabe el idioma: lo dice la app')
})
