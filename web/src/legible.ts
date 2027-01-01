import { mmss } from '../../shared/formato.ts'
import { idioma } from '../../shared/idioma.ts'
import { textos } from './textos/index.ts'

/**
 * Lo que un estilo de video deja en un archivo de datos (`momentos.json`, `datos.json`, `expediente.json`…), dicho como se
 * lo contarías a alguien: escenas, tablas y fichas con sus fuentes. Lo dibuja `Legible.tsx`.
 *
 * No hay un lector por estilo: uno solo recorre cualquier forma con una lista de lo que sí se enseña (`campos`, `tipos` y
 * `valores` de `textos/legible`). Lo que no está en ella se calla, así que un campo técnico o de un estilo nuevo nunca sale
 * con su clave. Un estilo nuevo solo añade ahí las palabras que quiera decir mejor. Lo escribió un agente: aquí todo es
 * texto, y un enlace solo vale si es `http(s)`.
 */
export type Fuente = { nombre: string; url?: string }
export type Linea = { etiqueta: string; valor: string | string[] }
export type Ficha = {
  tipo?: string
  /** Las palabras del guion con las que entra. */
  entra?: string
  titulo?: string
  /** Lo que alguien dice o lo que pone un documento: va entre comillas. */
  citas: string[]
  lineas: Linea[]
  fuentes: Fuente[]
  /** Su `fuente` es el enlace que lleva, no de dónde sale. */
  enlace?: boolean
  /** Rutas dentro de la carpeta del video. */
  fotos: string[]
  /** Los dibujos con que se arma, por su nombre y sin extensión: están en `DIBUJOS`, o aún faltan. */
  dibujos?: string[]
}
export type Tabla = {
  titulo: string
  detalle: string
  columnas: string[]
  filas: string[][]
  /** Alguna celda no tiene dato. */
  huecos: boolean
  notas: string[]
  fuentes: Fuente[]
}
export type Seccion = {
  titulo?: string
  /** Sus fichas llevan número: son las escenas, en orden. */
  numeradas?: boolean
  fichas?: Ficha[]
  tablas?: Tabla[]
  /** Markdown. */
  texto?: string
  /** Tal cual, con sus saltos de línea. */
  parrafos?: string
}
export type Legible = { titulo?: string; subtitulo?: string; datos: string[]; secciones: Seccion[] }
/** Los demás archivos de la etapa o de sus hermanas, por su nombre: de ahí salen los nombres y las fuentes de cada id. */
export type Vecinos = Record<string, unknown>

type Objeto = Record<string, unknown>
const esObjeto = (x: unknown): x is Objeto => !!x && typeof x === 'object' && !Array.isArray(x)
const objeto = (x: unknown): Objeto => (esObjeto(x) ? x : {})
const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x])
const objetos = (x: unknown) => lista(x).filter(esObjeto)
const unicos = (x: string[]) => [...new Set(x.filter(Boolean))]
/** Una entrada de un diccionario, sin lo que todo objeto hereda (`constructor`). */
const de = <T>(mapa: Record<string, T>, clave: unknown): T | undefined =>
  typeof clave === 'string' && Object.hasOwn(mapa, clave) ? mapa[clave] : undefined

// Lo que es para la máquina y no para leer

const IMAGEN = /\.(png|jpe?g|webp|gif|avif)$/i
const enlace = (x: unknown) =>
  typeof x === 'string' && /^https?:\/\/[^\s"<>]+$/i.test(x.trim()) ? x.trim() : undefined
/** Una ruta, una dirección, un color, un id con guiones o un trozo de datos: nada de eso se lee. */
const tecnico = (s: string) =>
  /^[a-z][a-z\d+.-]*:\S/i.test(s) ||
  /^#[\da-f]{3,8}$/i.test(s) ||
  /^[a-z\d]+([_-][a-z\d]+)+$/.test(s) ||
  /^\S*[\\/]\S*\.\w{2,5}$/.test(s) ||
  /^\S+\.(json|md|tsx?|jsx?|py|png|jpe?g|webp|gif|avif|mp4|webm|mov|wav|mp3|svg|glb|html)$/i.test(s) ||
  /^[[{]/.test(s)
/** De un campo que nadie conoce solo se enseña lo que es una frase, y sin nada que huela a código. */
const esFrase = (s: string) => !tecnico(s) && !/[{}[\]<>=;_\\|]/.test(s) && /\p{L}{2,}[^\p{L}]*\s+.*\p{L}{2,}/u.test(s)
/** Frases, pero del agente para sí mismo: por qué se saltó una regla, qué corrige, qué palabras se subrayan. */
const PARA_EL_AGENTE =
  /^(sin_(?!respuesta)|corrige|marca$|resaltar?$|se_dice$|origen$|cuentas$|aviso|revis|porque?$|motivo|alt$|hecho$|dibujo$|pedido$|golpe$|mira$|manos$)/

// El contexto: cómo se llama cada id y de dónde sale cada hecho

type Contexto = {
  nombres: Map<string, string>
  fuentes: Map<string, Fuente>
  hechos: Map<string, Fuente[]>
  material: Objeto
  /** El idioma con que se escriben las cifras. */
  cifras: string
  /** Son escenas de gráficas: la que no dice cuál sigue con la de antes. */
  graficas: boolean
  /** Es algo enorme por dentro: la `forma` dice qué se cuenta de él. */
  gigante: boolean
}

/** Los archivos que `legible` aprovecha si están en la etapa o en sus hermanas. */
export const VECINOS = ['datos.json', 'mapa.json', 'objeto.json', 'hechos.json', 'investigacion.md']
const CON_NOMBRE = ['lugares', 'territorios', 'rutas', 'flujos', 'frentes', 'caminos', 'puntos', 'piezas', 'variantes']

/** Los elementos de `{id: {…}}` o de `[{id, …}]`, con su id. */
const conId = (x: unknown): [string, Objeto][] =>
  Array.isArray(x)
    ? objetos(x).map((o) => [String(o.id ?? ''), o])
    : Object.entries(objeto(x)).filter((e): e is [string, Objeto] => esObjeto(e[1]))

/**
 * Las cifras van como las escribe el idioma de la app, salvo que los textos del archivo usen sin duda la otra manera
 * («84.000 vecinos»): esos no se tocan, y en una misma lista no puede haber dos. «3.125» no decide: puede ser cualquiera.
 */
function comoCuenta(dato: unknown): string {
  const textos: string[] = []
  const mirar = (x: unknown) => {
    if (typeof x === 'string') !tecnico(x) && textos.push(x)
    else if (x && typeof x === 'object') Object.values(x).forEach(mirar)
  }
  mirar(dato)
  const todo = textos.join('\n')
  // Separa miles si va dos veces (1.234.567), si tras él va el otro (1.234,5), si acaba en 000, o si el otro es el decimal.
  const separaMiles = (s: string, otro: string) => {
    const miles = `[1-9]\\d{0,2}(?:${s}\\d{3}`
    const formas = [
      `${miles}){2,}(?:${otro}\\d+)?`,
      `${miles})+${otro}\\d+`,
      `[1-9]\\d{0,2}${s}000`,
      `\\d+${otro}\\d{1,2}`
    ]
    return new RegExp(`(^|[^\\w.,])(?:${formas.join('|')})(?![.,]?\\d)`, 'm').test(todo)
  }
  const [punto, coma] = [separaMiles('\\.', ','), separaMiles(',', '\\.')]
  return punto === coma ? idioma() : punto ? 'de' : 'en'
}

function contexto(dato: unknown, vecinos: Vecinos): Contexto {
  const c: Contexto = {
    nombres: new Map(),
    fuentes: new Map(),
    hechos: new Map(),
    material: objeto(objeto(dato).material),
    cifras: comoCuenta(dato),
    graficas: false,
    gigante: typeof objeto(dato).gigante === 'string'
  }
  const llamar = (id: string, nombre: unknown) => {
    if (id && typeof nombre === 'string' && nombre.trim() && !c.nombres.has(id)) c.nombres.set(id, nombre.trim())
  }
  const { valores } = textos('legible')
  for (const x of [dato, ...VECINOS.map((v) => de(vecinos, v))]) {
    if (typeof x === 'string') leerInvestigacion(x, c)
    if (!esObjeto(x)) continue
    for (const grupo of [...CON_NOMBRE, 'personas', 'personajes', 'logos', 'clips'])
      for (const [id, o] of conId(x[grupo])) llamar(id, o.nombre)
    for (const [id, quien] of Object.entries(objeto(x.elenco))) llamar(id, de(valores, quien))
    for (const [id, t] of conId(x.tablas)) {
      llamar(id, t.titulo)
      for (const f of objetos(t.filas)) llamar(String(f.id ?? ''), f.nombre)
    }
    for (const o of objetos(objeto(x.tablero).piezas)) llamar(String(o.id ?? ''), o.nombre)
    for (const [id, f] of Object.entries(objeto(x.fuentes))) {
      const url = enlace(esObjeto(f) ? f.url : f)
      const nombre = esObjeto(f) ? (f.nombre ?? f.pie ?? f.titulo) : undefined
      const suyo = typeof nombre === 'string' && nombre.trim() ? nombre.trim() : url && sitio(url)
      if (suyo) c.fuentes.set(id, { nombre: suyo, url })
    }
    for (const h of objetos(x.hechos)) if (h.id) c.hechos.set(String(h.id), fuentesDe(h, c))
    if (esObjeto(x.tablas)) c.graficas = true
  }
  if (escenasDe(dato)?.some((m) => m.tabla && FORMAS.has(String(m.forma)))) c.graficas = true
  return c
}

/** Las fuentes de cada hecho, de `investigacion.md`: `## H3 · …` y debajo `- Fuente: nombre — https://…`. */
function leerInvestigacion(md: string, c: Contexto) {
  let suyas: Fuente[] | undefined
  for (const linea of md.split('\n')) {
    const hecho = /^#{2,4}\s+(H\d+)\b/i.exec(linea)?.[1]
    if (hecho) c.hechos.set(hecho.toUpperCase(), (suyas = []))
    else if (/^#{1,4}\s/.test(linea)) suyas = undefined
    const fuente = /^\s*[-*]\s*\**(?:Fuente|Source)\**:\**\s*(.+)$/i.exec(linea)?.[1]
    if (!suyas || !fuente) continue
    const url = enlaceEn(fuente)
    const nombre = fuente
      .replace(/\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, '$1')
      .replace(url ?? '', '')
      .replace(/<?https?:\/\/\S+|<>|\(\)/gi, '')
      .replace(/[\s—–·:(-]+$/, '')
      .trim()
    if (nombre || url) suyas.push({ nombre: nombre || sitio(url!), url })
  }
}

/** El primer enlace de un texto. Un paréntesis es suyo si se abre en él: `…/Yelcho_(1906_tug)`. */
function enlaceEn(texto: string): string | undefined {
  const todo = /https?:\/\/[^\s>\]"]+/i.exec(texto)?.[0] ?? ''
  let abiertos = 0
  let fin = 0
  for (; fin < todo.length; fin++) {
    if (todo[fin] === '(') abiertos++
    else if (todo[fin] === ')' && --abiertos < 0) break
  }
  return enlace(todo.slice(0, fin).replace(/[.,;:»]+$/, ''))
}

const sitio = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function sinRepetir(fuentes: Fuente[]): Fuente[] {
  const vistas = new Set<string>()
  return fuentes.filter((f) => {
    const clave = f.url ?? f.nombre
    return !vistas.has(clave) && !!vistas.add(clave)
  })
}

/** Los hechos que cita algo, también los de sus partes. */
function hechosDe(x: unknown, hondo = 0): unknown[] {
  if (hondo > 4) return []
  if (Array.isArray(x)) return x.flatMap((y) => hechosDe(y, hondo + 1))
  if (!esObjeto(x)) return []
  return [...lista(x.hecho), ...Object.values(x).flatMap((y) => hechosDe(y, hondo + 1))]
}

/** De dónde sale algo: su `fuente` (un id o su nombre, con `url` aparte) y las de los hechos que cita. */
function fuentesDe(o: Objeto, c: Contexto): Fuente[] {
  const url = enlace(o.url ?? o.enlace ?? o.link)
  const suyas = lista(o.fuente).flatMap((f): Fuente[] => {
    if (esObjeto(f)) return fuentesDe({ fuente: f.nombre, url: f.url }, c)
    if (typeof f !== 'string' || !f.trim()) return []
    const conocida = c.fuentes.get(f)
    if (conocida) return [conocida]
    const directa = enlace(f)
    if (directa) return [{ nombre: sitio(directa), url: directa }]
    return tecnico(f) || /^[a-z\d]+$/.test(f) ? [] : [{ nombre: f.trim(), url }]
  })
  if (!suyas.length && url) suyas.push({ nombre: sitio(url), url })
  const otras = objetos(o.otras).flatMap((x) => fuentesDe(x, c))
  const citados = hechosDe(o).flatMap((h) => c.hechos.get(String(h)) ?? c.hechos.get(String(h).toUpperCase()) ?? [])
  return sinRepetir([...suyas, ...otras, ...citados])
}

// Un valor, en palabras

const cifra = (n: number, c: Contexto) => n.toLocaleString(c.cifras, { maximumFractionDigits: 2 })
const ano = (n: number) => (n < 0 ? textos('legible').antesDeCristo(-n) : String(n))
const conMayuscula = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1)

/** Los campos cuyo número es un año. */
const ANOS = new Set(['ano', 'fecha', 'desde', 'hasta', 'cuando', 'periodo', 'fechas'])
/** Los que guardan el id de algo: si no se sabe cómo se llama, no se enseña. */
const IDS = new Set(
  'tabla resalta enfoca fila lados con territorio ruta flujo frente lugares detalle abierto mecanismo nombres cambio escala persona ficha tablero este sobre'.split(
    ' '
  )
)

/** Un país por su código de dos letras, en el idioma de la app. */
function pais(codigo: string): string | undefined {
  if (!/^[A-Z]{2}$/.test(codigo)) return
  return new Intl.DisplayNames([idioma()], { type: 'region', fallback: 'none' }).of(codigo)
}

/** El aviso de que una imagen solo ilustra o la hizo una IA: no se enseña, la escena dice «Foto». */
const AVISO_DE_IMAGEN =
  /^\W*(?:imagen|foto|image|illustrative|ai[- ]generated)\b[^.]{0,30}(?:ilustrativa|image|photo|\b(?:con|por) (?:ia|inteligencia artificial)|\b(?:with|by) ai)\W*$/i

/** Un texto suelto: el nombre de un id, la palabra de una lista conocida o el texto mismo. Vacío si no es para leer. */
function decir(clave: string, v: string, c: Contexto): string {
  const s = v.trim()
  // Las barras del gancho son sus saltos de línea en la pantalla.
  if (clave === 'gancho') return s.replace(/\s+\/\s+/g, ' ')
  if (clave === 'tags') return s
  if (AVISO_DE_IMAGEN.test(s)) return ''
  const [id, fecha] = s.split('@')
  if (fecha !== undefined && c.nombres.has(id))
    return /^-?\d+$/.test(fecha) ? `${c.nombres.get(id)} (${ano(Number(fecha))})` : c.nombres.get(id)!
  const conocido = c.nombres.get(s) ?? de(textos('legible').valores, s) ?? (IDS.has(clave) ? pais(s) : undefined)
  if (conocido) return conocido
  const dia = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s)
  if (dia)
    return new Date(Date.UTC(+dia[1], +dia[2] - 1, +dia[3])).toLocaleDateString(idioma(), {
      dateStyle: 'long',
      timeZone: 'UTC'
    })
  if (tecnico(s) || (IDS.has(clave) && /^[a-z\d]*$/.test(s))) return ''
  return s
}

/** En qué orden se cuenta algo de una lista: cuándo, quién, qué. */
const ORDEN =
  'cuando fecha periodo hora rotulo nombre persona es quien cargo papel lugar texto dice dato valor que nota frase titulo pregunta anio ano'.split(
    ' '
  )
const posicion = (k: string) => (ORDEN.includes(k) ? ORDEN.indexOf(k) : ORDEN.length)

/** Algo dentro de una lista, en una línea: «14 de mayo · Primer cambio: 190 · Gobierno de Quiroga». */
function enLinea(o: Objeto, c: Contexto, hondo: number): string {
  const t = textos('legible')
  const habla = o.persona ?? o.quien ?? o.de
  const dicho = o.dice ?? (o.de !== undefined ? o.texto : undefined)
  const tramo = o.a !== undefined && [enTexto('este', o.de, c), enTexto('este', o.a, c)]
  const partes = Object.keys(o)
    .filter((k) => !(tramo && tramo[0] && tramo[1] && (k === 'de' || k === 'a')))
    .sort((a, b) => posicion(a) - posicion(b))
    .filter((k) => !(typeof dicho === 'string' && (o[k] === dicho || o[k] === habla)))
    .map((k) => {
      const v = o[k]
      if (k === 'palabra' || PARA_EL_AGENTE.test(k)) return ''
      if (k === 'en' && typeof v === 'number') return ''
      if (k === 'donde' && o.es !== undefined) return ''
      if (k === 'tacha' && typeof v === 'string') return `${t.campos.tacha}: ${v.trim()}`
      if (k === 'km2' && typeof v === 'number') return t.superficie(cifra(v, c))
      const conocido = ORDEN.includes(k) || de(t.campos, k) !== undefined
      if (typeof v === 'number' && !conocido) return ''
      if (typeof v === 'number' && !ORDEN.includes(k)) return `${de(t.campos, k) || ''} ${cifra(v, c)}`.trim()
      if (typeof v === 'string' && !conocido)
        return esFrase(v) ? v.trim() : k === 'hace' ? (de(t.valores, v) ?? '') : ''
      return enTexto(k, v, c, hondo + 1)
    })
  if (typeof dicho === 'string' && dicho.trim()) {
    const quien = typeof habla === 'string' ? decir('de', habla, c) : ''
    partes.push(quien ? t.dice(quien, dicho.trim()) : t.cita(dicho.trim()))
  }
  if (tramo && tramo[0] && tramo[1]) partes.unshift(t.deA(tramo[0], tramo[1]))
  return unicos(partes).join(' · ')
}

/** Cualquier valor, en una frase. Vacío si no hay nada que leer. */
function enTexto(clave: string, v: unknown, c: Contexto, hondo = 0): string {
  if (typeof v === 'string') return decir(clave, v, c)
  if (typeof v === 'number') return ANOS.has(clave) && Number.isInteger(v) ? ano(v) : cifra(v, c)
  if (hondo > 3) return ''
  if (Array.isArray(v)) return varios(clave, v, c, hondo).join(', ')
  return esObjeto(v) ? enLinea(v, c, hondo) : ''
}

/** Los elementos de una lista, cada uno en su frase. Un par de números es un punto de un dibujo y no se enseña. */
function varios(clave: string, v: unknown[], c: Contexto, hondo = 0): string[] {
  if (clave === 'serie')
    return v
      .filter((x): x is unknown[] => Array.isArray(x) && x.length > 1)
      .map(([cuando, n]) => `${enTexto('fecha', cuando, c)}: ${enTexto('valor', n, c) || textos('legible').sinDato}`)
  return unicos(
    v.map((x) => {
      if (typeof x === 'number') return ANOS.has(clave) ? ano(x) : ''
      // `{"perno-2": "Su perno"}`: el id y el rótulo que lleva.
      if (clave === 'nombres' && esObjeto(x))
        return Object.values(x)
          .filter((s) => typeof s === 'string')
          .join(', ')
      return enTexto(clave, x, c, hondo + 1)
    })
  )
}

// Una escena

/**
 * Lo que hace de una escena lo que es, en el orden en que se mira: la clave que lo dice y de qué tipo es cuando lo dice. La
 * misma clave es otra cosa en otros estilos (`plano: "medio"` es un encuadre; `plano: {…}`, el plano de una casa).
 */
const TRATOS: [clave: string, tipos: string][] = [
  ['capitulo', 'string object'],
  ['documento', 'object'],
  ['recorte', 'object'],
  ['cronologia', 'object'],
  ['plano', 'object'],
  ['testimonios', 'array'],
  ['tablero', 'array'],
  ['teoria', 'object'],
  ['ficha', 'string'],
  ['prueba', 'object'],
  ['mesa', 'boolean'],
  ['preguntas', 'array'],
  ['antes_despues', 'object'],
  ['decisiones', 'object'],
  ['promesa', 'object'],
  ['declaracion', 'object'],
  ['version', 'object'],
  ['cierre', 'object'],
  ['diagrama', 'object'],
  ['comparacion', 'object'],
  ['recuento', 'object'],
  ['territorio', 'string array'],
  ['ruta', 'string array'],
  ['flujo', 'string array'],
  ['frente', 'string array'],
  ['lugares', 'array'],
  ['abierto', 'boolean array'],
  ['detalle', 'string array'],
  ['mecanismo', 'string array boolean'],
  ['escala', 'string'],
  ['cambio', 'string'],
  ['entero', 'boolean'],
  ['corte', 'string object'],
  ['hora', 'string'],
  ['ano', 'string number'],
  ['cifra', 'string number object'],
  ['frase', 'string'],
  ['mapa', 'object'],
  ['quien', 'object'],
  ['foto', 'string object'],
  ['clip', 'string object'],
  ['meme', 'string object'],
  ['imagen', 'string object'],
  ['titular', 'string object'],
  ['cita', 'string'],
  ['persona', 'string'],
  ['logo', 'string object boolean'],
  ['texto', 'string'],
  ['lugar', 'string object']
]
const FORMAS = new Set(['ranking', 'linea', 'tamanos', 'mapa', 'duelo', 'partes', 'cifra', 'tarjeta'])
const tipoDe = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

/** Qué clase de escena es y la clave que lo dice, si es una clave. */
function trato(m: Objeto, c: Contexto): { tipo: string; clave?: string } {
  const t = textos('legible')
  const suya = c.gigante ? de(t.gigante, m.forma) : undefined
  if (suya) return { tipo: suya }
  if (typeof m.forma === 'string' && FORMAS.has(m.forma) && !m.trato) return { tipo: de(t.tipos, m.forma)! }
  for (const dicho of [m.trato, m.accion, m.tipo, objeto(m.v).tipo]) {
    const tipo = de(t.tipos, dicho)
    if (tipo) return { tipo }
  }
  for (const [clave, tipos] of TRATOS)
    if (m[clave] && tipos.split(' ').includes(tipoDe(m[clave])))
      return { tipo: clave === 'cita' ? t.tipos.captura : (de(t.tipos, clave) ?? t.escena), clave }
  const visto = lista(m.ve).map((x) => seVe(x, c))[0]
  if (visto) return { tipo: visto }
  if (c.graficas) return { tipo: m.forma ? t.grafica : t.sigue }
  const plano = de(t.planos, m.plano)
  if (plano) return { tipo: plano, clave: 'plano' }
  return { tipo: t.escena }
}

/** En el documental, `ve` nombra algo del material o una toma fija. */
function seVe(x: unknown, c: Contexto): string {
  const t = textos('legible')
  const id = typeof x === 'string' ? x : String(objeto(x).material ?? objeto(x).id ?? '')
  const fija = de({ cara: t.aCamara, negro: t.negro, maquina: t.tecleado }, id)
  if (fija) return fija
  const m = de(c.material, id)
  if (!esObjeto(m)) return ''
  const pagina = enlace(m.pagina ?? m.url)
  if (m.logo) return pagina ? t.logoDe(sitio(pagina)) : t.tipos.logo
  if (m.post) return t.publicacionDeX
  if (m.clip) return t.clipDeArchivo
  if (pagina) return t.paginaDe(sitio(pagina))
  if (m.foto) return t.fotoDeArchivo
  return m.archivo ? t.materialTuyo : ''
}

/** Las imágenes de una escena que están en la carpeta del video. */
function fotosDe(m: Objeto, c: Contexto): string[] {
  const rutas: unknown[] = [m.foto, m.archivo, m.imagen]
  for (const x of [m.foto, m.antes, m.ahora, ...lista(m.fotos), ...lista(m.material)])
    if (esObjeto(x)) rutas.push(x.archivo, x.foto)
    else rutas.push(x)
  for (const id of lista(m.ve)) rutas.push(objeto(de(c.material, id)).archivo)
  return unicos(
    rutas.map((r) =>
      typeof r === 'string' && IMAGEN.test(r) && !/^[\\/]|\.\.|:/.test(r) ? r.replace(/^\.\//, '') : ''
    )
  ).slice(0, 4)
}

// Una escena dibujada: un fondo y unas capas, cada una con su dibujo

/** Dónde están los dibujos de un video. */
export const DIBUJOS = 'fuentes/dibujos/'
/** El nombre de un dibujo. De una pieza suya (`barco#helice`), el del dibujo entero. */
const dibujo = (x: unknown) => {
  const nombre = typeof x === 'string' ? x.split('#')[0].trim() : ''
  return /^[\p{L}\d][\p{L}\d_-]*$/u.test(nombre) ? nombre : ''
}
/** Los de una escena: primero el fondo. */
function dibujosDe(m: Objeto): string[] {
  const capas = objetos(m.capas).map((x) => dibujo(x.dibujo))
  const fondo = typeof m.fondo === 'string' ? (Array.isArray(m.capas) ? m.fondo : '') : objeto(m.fondo).dibujo
  return unicos([dibujo(fondo), ...capas])
}
/** «1-isla-fondo» → «Isla», que es un fondo. */
function nombreDeDibujo(id: string): { nombre: string; tipo: string } {
  const t = textos('legible')
  const [, suyo, clase] = /^(?:\d+-)?(.*?)(?:-?(fondo|frente))?$/.exec(id) ?? []
  const nombre = conMayuscula((suyo || id).replace(/[-_]+/g, ' ').trim())
  return { nombre, tipo: clase === 'fondo' ? t.fondo : clase === 'frente' ? t.delante : t.campos.dibujo }
}

/** Lo que se lee en la pantalla. `en` y `cuando` son de cómo se pone. */
function letrasDe(x: unknown, c: Contexto): string[] {
  const t = textos('legible')
  return lista(x).map((l) => {
    if (typeof l === 'string') return esFrase(l) ? l : ''
    const o = objeto(l)
    const dicho = [...lista(o.arriba), ...lista(o.texto)].filter((s) => typeof s === 'string' || typeof s === 'number')
    if (dicho.length) return dicho.join(' ').trim()
    if (typeof o.minutos === 'number') return t.reloj(cifra(o.minutos, c))
    if (typeof o.a !== 'number') return ''
    const a = `${cifra(o.a, c)} ${typeof o.unidad === 'string' ? o.unidad : ''}`.trim()
    return typeof o.de === 'number' ? t.cuentaDe(cifra(o.de, c), a) : a
  })
}

/** Cómo se mueve la cámara, qué hay en el aire y el color: la palabra suelta o la de su objeto. */
const enPlano = (mapa: Record<string, string>, x: unknown) =>
  unicos(
    lista(x).map((y) => {
      const dicho = esObjeto(y) ? (y.idea ?? y.tipo) : y
      return de(mapa, dicho) ?? (typeof dicho === 'string' && esFrase(dicho) ? dicho : '')
    })
  )

/** Lo que va de título, el primero que haya; lo que se cita, entre comillas. */
const TITULOS = 'titulo titular letrero grande mega rotulo nombre promesa hora cifra valor ano subtitulo'.split(' ')
const CITAN = new Set(['documento', 'recorte', 'declaracion', 'version', 'frase', 'cita'])
/** Lo que ya sale en otra parte de la ficha, o es de cómo se dibuja. */
const YA = new Set(
  'palabra say trato accion tipo forma hecho fuente url enlace link otras id foto fotos archivo imagen clip ilustra inventado desde hasta v ve material logo corte elenco estructura'.split(
    ' '
  )
)

/** Una cosa de una lista (una escena, una persona, un hecho) como ficha. */
function ficha(m: Objeto, c: Contexto, fijo?: string): Ficha {
  const t = textos('legible')
  const { tipo, clave } = fijo === undefined ? trato(m, c) : { tipo: fijo, clave: undefined }
  const suyo = clave ? m[clave] : undefined
  // Lo de dentro del trato sube a la ficha; lo que la escena dice de sí misma manda.
  const { [clave ?? '']: _, ...demas } = m
  const plano: Objeto = { ...objeto(m.v), ...objeto(suyo), ...demas }
  if (clave === 'persona' || clave === 'ficha') plano.nombre ??= enTexto('ficha', suyo, c)
  else if (clave === 'tablero' || clave === 'preguntas' || clave === 'testimonios') plano[clave] = suyo
  else if (clave && !esObjeto(suyo) && typeof suyo !== 'boolean' && !['foto', 'clip', 'cita', 'imagen'].includes(clave))
    plano[clave] = suyo
  for (const k of ['tablero', 'puntos']) if (esObjeto(plano[k])) delete plano[k]
  const dicho: [string, string[]][] = [
    [t.campos.letras, letrasDe(m.letras, c)],
    [t.campos.plano, clave === 'plano' || esObjeto(m.plano) ? [] : enPlano(t.planos, m.plano)],
    [t.campos.camara, enPlano(t.camaras, m.camara)],
    [t.campos.clima, enPlano(t.climas, m.clima)],
    [t.campos.animo, enPlano(t.animos, m.animo)]
  ]
  for (const k of ['letras', 'camara', 'clima', 'animo']) delete plano[k]
  if (c.gigante) {
    // La hora es la de la luz, y un letrero de varios renglones es uno solo.
    delete plano.hora
    const cuelga = [m, ...objetos(m.pasos)].map((p) => lista(p.letrero).join(' ')).filter(Boolean)
    plano.letrero = cuelga.shift()
    dicho[0][1].push(...cuelga)
  }
  if (!esObjeto(m.plano)) delete plano.plano

  const citas: string[] = []
  const lineas: Linea[] = []
  const poner = (etiqueta: string, valor: string | string[]) => {
    const limpio = Array.isArray(valor) ? unicos(valor) : valor.trim()
    if (limpio.length)
      lineas.push({ etiqueta, valor: Array.isArray(limpio) && limpio.length === 1 ? limpio[0] : limpio })
  }

  let titulo = ''
  const titulares = [
    'capitulo',
    'cambio',
    ...(clave && ['foto', 'clip', 'lugar'].includes(clave) ? ['lugar'] : []),
    'texto'
  ]
  for (const k of [
    ...(clave && clave !== 'texto' ? [] : ['titulo']),
    ...(clave === 'hora' || clave === 'ano' || clave === 'capitulo' ? [clave] : []),
    ...TITULOS,
    ...titulares,
    ...(m.accion ? [] : ['que'])
  ]) {
    const v = k === 'grande' || k === 'mega' ? (objeto(plano[k]).texto ?? plano[k]) : plano[k]
    if (typeof v !== 'string' && typeof v !== 'number') continue
    if (k === 'texto' && clave && CITAN.has(clave)) continue
    titulo = k === 'ano' && typeof v === 'number' ? ano(v) : enTexto(k, v, c)
    if (!titulo) continue
    delete plano[k]
    break
  }

  for (const k of ['frase', 'cita', 'dice', ...(clave && CITAN.has(clave) ? ['texto'] : [])]) {
    const v = k === 'cita' && clave === 'cita' ? suyo : plano[k]
    if (typeof v === 'string' && v.trim()) citas.push(v.trim())
    delete plano[k]
  }

  if (clave && ['territorio', 'ruta', 'frente', 'flujo'].includes(clave) && plano[clave] !== undefined) {
    poner('', varios(clave, lista(plano[clave]), c))
    delete plano[clave]
  }
  if (clave === 'recuento') {
    titulo = t.quedan(
      enTexto('valor', plano.quedan, c),
      enTexto('valor', plano.de, c),
      enTexto('que', objeto(suyo).que, c)
    )
    for (const k of ['quedan', 'de', 'que']) delete plano[k]
  }
  // De cuándo a cuándo: segundos de un video, o años, fechas y lugares.
  const enSegundos = fijo !== undefined || !!m.archivo || !!m.clip
  const extremo = (v: unknown) =>
    enSegundos && typeof v === 'number'
      ? mmss(v)
      : typeof v === 'number' || typeof v === 'string'
        ? enTexto('desde', v, c)
        : ''
  const [desde, hasta] = [extremo(m.desde), extremo(m.hasta)]
  if (desde && hasta) poner('', desde === hasta ? desde : t.deA(desde, hasta))
  else if (hasta) poner('', t.hasta(hasta))
  if (clave === 'comparacion' && plano.este && plano.sobre) {
    poner('', t.encimaDe(enTexto('este', plano.este, c), enTexto('sobre', plano.sobre, c)))
    delete plano.este
    delete plano.sobre
  }
  // De la noche al alba: lo que pasa entre dos ratos.
  if (typeof plano.de === 'string' && typeof plano.a === 'string') {
    poner('', t.deA(enTexto('de', plano.de, c), enTexto('a', plano.a, c)))
    delete plano.de
    delete plano.a
  }
  // En un objeto por dentro, los pasos mueven la cámara: de ellos solo se leen los rótulos que aparecen.
  const pasos = objetos(plano.pasos)
  if (pasos.length && !pasos.some((p) => p.que || p.texto)) {
    plano.nombres = [...lista(plano.nombres), ...pasos.flatMap((p) => lista(p.nombres))]
    delete plano.pasos
  }

  if (clave && lista(plano.nombres).join() === lista(plano[clave]).join()) delete plano.nombres

  const campos = Object.keys(t.campos)
  for (const k of Object.keys(plano).sort((a, b) => (campos.indexOf(a) + 1 || 999) - (campos.indexOf(b) + 1 || 999))) {
    const v = plano[k]
    if (YA.has(k) || v === null || typeof v === 'boolean' || PARA_EL_AGENTE.test(k)) continue
    const etiqueta =
      (k === 'que' && m.accion ? t.campos.con : de(t.campos, k)) ??
      (TITULOS.includes(k) || titulares.includes(k) ? '' : undefined)
    if (etiqueta === undefined) {
      if (typeof v === 'string' && esFrase(v)) poner('', v)
      continue
    }
    poner(etiqueta, Array.isArray(v) ? varios(k, v, c) : enTexto(k, v, c))
  }
  for (const [etiqueta, valor] of dicho) poner(etiqueta, valor)
  for (const x of lista(m.ve).slice(1)) poner(t.campos.ve, seVe(x, c))

  // Lo que se ve de cerca es un objeto: cuál es sí importa.
  if (m.trato === 'objeto') poner(t.campos.dibujo, enTexto('dibujo', m.dibujo, c))

  const texto = (s: unknown) => (typeof s === 'string' ? s.trim() : '')
  return {
    tipo,
    entra: texto(m.palabra) || texto(m.say) || undefined,
    titulo: titulo || undefined,
    citas: unicos(citas),
    lineas: lineas.filter((l) => l.valor !== titulo),
    fuentes: sinRepetir([
      ...fuentesDe(objeto(suyo), c),
      ...fuentesDe(m, c),
      ...lista(m.ve).flatMap((x) => fuentesDe({ url: objeto(de(c.material, x)).pagina }, c))
    ]),
    fotos: fotosDe({ ...objeto(suyo), ...m }, c),
    dibujos: dibujosDe(m)
  }
}

/** Una ficha sin nada que leer: no se dibuja. */
const vacia = (f: Ficha) =>
  !f.titulo &&
  !f.entra &&
  !f.citas.length &&
  !f.lineas.length &&
  !f.fuentes.length &&
  !f.fotos.length &&
  !f.dibujos?.length

// Una tabla

function tabla(x: Objeto, c: Contexto): Tabla | undefined {
  const t = textos('legible')
  const filas = objetos(x.filas)
  if (!filas.length) return
  const periodos = lista(x.periodos)
  const [antes, despues] = [x.antes, x.despues].map((s) => (typeof s === 'string' ? s : ''))
  const celda = (v: unknown) =>
    typeof v === 'number'
      ? `${antes}${cifra(v, c)}${despues}`
      : typeof v === 'string' && v.trim()
        ? decir('valor', v, c) || '—'
        : '—'
  const unidad = typeof x.unidad === 'string' ? x.unidad.trim() : ''
  const cuerpo = filas.map((f) => {
    const nombre = typeof f.nombre === 'string' ? f.nombre.trim() : decir('fila', String(f.id ?? ''), c)
    const valores = periodos.length
      ? periodos.map((p, n) => (Array.isArray(f.valores) ? f.valores[n] : objeto(f.valores)[String(p)]))
      : [f.valor]
    return [nombre || '—', ...valores.map(celda)]
  })
  return {
    titulo: typeof x.titulo === 'string' ? x.titulo.trim() : t.pestanas.datos,
    detalle: conMayuscula(unidad),
    columnas: [t.nombreColumna, ...(periodos.length ? periodos.map((p) => enTexto('fecha', p, c)) : [t.valorColumna])],
    filas: cuerpo,
    huecos: cuerpo.some((f) => f.slice(1).includes('—')),
    notas: unicos([
      typeof x.nota === 'string' && !tecnico(x.nota) ? x.nota.trim() : '',
      x.fecha === undefined ? '' : `${t.campos.fecha}: ${enTexto('fecha', x.fecha, c)}`,
      x.inventado === true ? t.inventados : ''
    ]),
    fuentes: fuentesDe(x, c)
  }
}

// El archivo entero

const LISTAS = ['momentos', 'escenas', 'planos', 'cortes', 'slides', 'parrafos']

function escenasDe(dato: unknown): Objeto[] | undefined {
  const d = objeto(dato)
  const clave = LISTAS.find((k) => Array.isArray(d[k]))
  if (!clave) return
  return clave === 'parrafos' ? objetos(d.parrafos).flatMap((p) => objetos(p.beats)) : objetos(d[clave])
}

/** El artículo trae HTML: se pasa a Markdown, que es lo que la app sabe dibujar sin dejar pasar etiquetas. */
function deHtml(html: string): string {
  const entidades: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", apos: "'" }
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6][^>]*>/gi, '\n\n### ')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/?(strong|b)(\s[^>]*)?>/gi, '**')
    .replace(/<\/?(em|i)(\s[^>]*)?>/gi, '*')
    .replace(/<a\s[^>]*?href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, url, texto) =>
      enlace(url) ? `[${texto}](${url})` : texto
    )
    .replace(/<br[^>]*>/gi, '\n')
    .replace(/<\/?(p|div|section|article|ul|ol|blockquote|h[1-6]|figure|table|tr)(\s[^>]*)?>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#39|\w+);/g, (todo, e) => entidades[e] ?? todo)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * `dibujos.json`: a quién y qué hay que dibujar. Lo que dice de cada uno (`es`, `que`) es el pedido para quien dibuja, en
 * inglés: no se enseña. `undefined` si el archivo es otra cosa.
 */
function pedidosDeDibujo(d: Objeto, c: Contexto): Legible | undefined {
  const t = textos('legible')
  const personajes = conId(d.personajes)
  // Mientras se escribe llegan antes la época y el lugar, que también son del pedido.
  const empieza =
    typeof d.epoca === 'string' && Object.keys(d).every((k) => /^(epoca|lugar|personajes|dibujos)$/.test(k))
  if (escenasDe(d) || !(esObjeto(d.dibujos) || empieza || personajes.some(([, o]) => typeof o.es === 'string'))) return
  const una = (o: Objeto, tipo: string, nombre: string, dibujos: string[], lineas: Linea[] = []): Ficha => ({
    tipo,
    titulo: typeof o.nombre === 'string' && o.nombre.trim() ? o.nombre.trim() : nombre,
    citas: [],
    lineas,
    fuentes: fuentesDe({ hecho: o.hecho }, c),
    fotos: [],
    dibujos: unicos(dibujos.map(dibujo))
  })
  const gente = personajes.map(([id, o]) => {
    const murio = typeof o.murio === 'number' ? ano(o.murio) : typeof o.murio === 'string' ? o.murio.trim() : ''
    const valor = murio ? t.murioEn(murio) : o.inventado === true ? t.personajeInventado : ''
    return una(o, '', nombreDeDibujo(id).nombre, [String(o.referencia ?? '')], valor ? [{ etiqueta: '', valor }] : [])
  })
  const dibujos = conId(d.dibujos).map(([id, o]) => {
    const { nombre, tipo } = nombreDeDibujo(id)
    return una(o, tipo, nombre, [id])
  })
  return {
    datos: dibujos.length ? [t.dibujos(dibujos.length)] : [],
    secciones: [
      { titulo: t.secciones.personajes, fichas: gente },
      { titulo: t.secciones.dibujos, fichas: dibujos }
    ].filter((s) => s.fichas.length)
  }
}

/** El archivo, listo para leer; `null` si no trae nada que una persona pueda leer. */
export function legible(dato: unknown, vecinos: Vecinos = {}): Legible | null {
  const t = textos('legible')
  const c = contexto(dato, vecinos)
  const d: Objeto = Array.isArray(dato)
    ? { [objetos(dato).some((x) => 'palabra' in x) ? 'momentos' : 'hechos']: dato }
    : objeto(dato)
  const pedidos = pedidosDeDibujo(d, c)
  if (pedidos) return pedidos.secciones.length ? pedidos : null
  const s = t.secciones
  const secciones: Seccion[] = []
  const usadas = new Set<string>()
  const suelto = (k: string) => {
    usadas.add(k)
    return typeof d[k] === 'string' ? decir(k, d[k], c) : ''
  }
  const fichas = (x: unknown, tipo = '') =>
    conId(x)
      .map(([, o]) => ficha(o, c, tipo))
      .filter((f) => !vacia(f))
  const poner = (x: Seccion) => {
    if (x.fichas?.length || x.tablas?.length || x.texto || x.parrafos) secciones.push(x)
  }

  const titulo = suelto('titulo') || suelto('title') || suelto('portada_titulo') || suelto('nombre') || undefined
  usadas.add('portada_titulo')
  const datos: string[] = []
  const formato = de(t.formatos, d.formato)
  if (formato) datos.push(formato)

  const escenas = escenasDe(d)
  if (escenas) {
    for (const k of LISTAS) usadas.add(k)
    usadas.add('cierre')
    usadas.add('material')
    const corte = Array.isArray(d.cortes) ? t.clip : undefined
    const todas = escenas.map((m) => ficha(m, c, corte)).filter((f) => !vacia(f))
    if (esObjeto(d.cierre)) todas.push({ ...ficha(d.cierre, c, t.tipos.cierre) })
    if (todas.length) datos.push((corte ? t.clips : d.slides ? t.diapositivas : t.escenas)(todas.length))
    poner({ numeradas: true, fichas: todas })
    const resto = fichas([d.de_quien].filter(esObjeto), t.campos.de_quien)
    poner({ fichas: resto })
    usadas.add('de_quien')
  }

  usadas.add('tablas')
  poner({ tablas: conId(d.tablas).flatMap(([, x]) => tabla(x, c) ?? []) })

  const hechos = objetos(d.hechos).map((h) => {
    const f = ficha({ ...h, titulo: h.dato ?? h.titulo }, c, '')
    f.lineas = f.lineas.filter((l) => l.valor !== f.titulo)
    return f
  })
  usadas.add('hechos')
  poner({ titulo: Array.isArray(dato) ? undefined : s.hechos, fichas: hechos.filter((f) => !vacia(f)) })
  for (const k of ['personas', 'personajes'] as const) {
    usadas.add(k)
    poner({ titulo: s[k], fichas: fichas(d[k]) })
  }
  const tablero = objeto(d.tablero)
  usadas.add('tablero')
  poner({ titulo: s.tablero, fichas: fichas(objetos(tablero.piezas).filter((p) => p.nombre)) })
  for (const k of ['rutas', 'flujos', 'frentes', 'variantes'] as const) {
    usadas.add(k)
    // El `medio` de una ruta es con qué dibujo viaja, no dónde se publicó.
    poner({ titulo: s[k], fichas: fichas(conId(d[k]).map(([, o]) => ({ ...o, medio: undefined }))) })
  }
  // De muchos sitios y piezas importa cuáles son: van juntos, no una ficha por cada uno.
  for (const k of ['territorios', 'lugares', 'piezas', 'puntos'] as const) {
    usadas.add(k)
    const suyos = conId(d[k]).map(([, o]) => o)
    const nombres = unicos(suyos.map((o) => (typeof o.nombre === 'string' ? o.nombre.trim() : '')))
    const fuentes = sinRepetir(suyos.flatMap((o) => fuentesDe(o, c)))
    if (nombres.length)
      poner({ titulo: s[k], fichas: [{ citas: [], lineas: [{ etiqueta: '', valor: nombres }], fuentes, fotos: [] }] })
  }
  usadas.add('simplificado')
  poner({ titulo: s.simplificado, fichas: fichas(d.simplificado) })
  usadas.add('compilacion')
  if (esObjeto(d.compilacion)) poner({ titulo: s.compilacion, fichas: fichas([d.compilacion]) })

  // Un artículo o una publicación: su texto, como se va a leer.
  const cuerpo = typeof d.content === 'string' ? deHtml(d.content) : ''
  if (cuerpo) poner({ texto: cuerpo })
  usadas.add('content')
  if (!escenas && typeof d.texto === 'string') {
    usadas.add('texto')
    poner({ parrafos: d.texto.trim() })
  }

  const resto: Objeto = {}
  for (const [k, v] of Object.entries(d)) if (!usadas.has(k) && k !== 'fuentes' && k !== 'fuente') resto[k] = v
  // Con escenas, lo demás de arriba es cómo se dibuja; solo se leen el subtítulo o el gancho, en la cabeza.
  const suelta = ficha(escenas ? {} : { ...resto, fuente: d.fuente, titulo: '' }, c, '')
  const gancho = enTexto('gancho', d.gancho, c)
  const subtitulo = escenas && (suelto('subtitulo') || (gancho && `${t.campos.gancho}: ${gancho}`))
  // El enlace de una publicación no es su fuente.
  if (enlace(d.link) || enlace(d.enlace)) suelta.enlace = true
  if (!vacia(suelta)) secciones.unshift({ fichas: [suelta] })

  // Y lo que trae un estilo que esta pantalla no conoce: sus listas, ficha por ficha.
  if (!secciones.some((x) => x !== secciones[0] || vacia(suelta)))
    for (const [k, v] of Object.entries(resto)) {
      if (k === 'fuentes' || de(t.campos, k) !== undefined) continue
      const suyas = conId(v)
        .map(([, o]) => ficha(o, c, ''))
        .filter((f) => !vacia(f))
      poner({ fichas: suyas })
    }

  const citadas = sinRepetir([...c.fuentes].filter(([id]) => id in objeto(d.fuentes)).map(([, f]) => f))
  if (citadas.length && !escenas?.length)
    poner({ titulo: s.fuentes, fichas: [{ citas: [], lineas: [], fuentes: citadas, fotos: [] }] })

  return secciones.length || titulo ? { titulo, subtitulo: subtitulo || undefined, datos, secciones } : null
}

// Un archivo a medio escribir

/**
 * Lo que ya está entero de un JSON que el agente aún escribe: se corta en el último elemento completo y se cierra lo
 * abierto. Solo cambia cuando se completa otro, así que la pantalla suma una escena cada vez en vez de parpadear.
 */
export function enteros(texto: string): string {
  const inicio = texto.search(/[[{]/)
  if (inicio < 0) return ''
  const pila: string[] = []
  let corte = ''
  let cadena = false
  let clave = true
  const completo = (fin: number) => {
    if (pila.length <= 2) corte = texto.slice(inicio, fin) + [...pila].reverse().join('')
  }
  for (let i = inicio; i < texto.length; i++) {
    const x = texto[i]
    if (cadena) {
      if (x === '\\') i++
      else if (x === '"') {
        cadena = false
        if (!clave) completo(i + 1)
      }
    } else if (x === '"') cadena = true
    else if (x === '{' || x === '[') {
      pila.push(x === '{' ? '}' : ']')
      clave = x === '{'
    } else if (x === '}' || x === ']') {
      if (pila.pop() !== x) break
      completo(i + 1)
      if (!pila.length) break
      clave = false
    } else if (x === ':') clave = false
    else if (x === ',') {
      // Un número o un `true` acaban en su coma.
      if (/[\w.]/.test(texto.slice(inicio, i).trimEnd().slice(-1))) completo(i)
      clave = pila.at(-1) === '}'
    }
  }
  return corte
}

/** El JSON de un texto, entero o lo que se pueda salvar de él; `undefined` si no hay nada. */
export function leerJson(texto: string): unknown {
  for (const intento of [texto, enteros(texto)])
    try {
      return JSON.parse(intento.replace(/^\uFEFF/, ''))
    } catch {
      // Está a medias o roto: se prueba con lo que quedó entero.
    }
  return undefined
}

// Las pestañas

/** Cómo se llama un texto de la etapa: por lo que es, nunca por su archivo. `undefined` si no se sabe. */
export function nombreDeTexto(ruta: string): string | undefined {
  const t = textos('legible')
  const [, base, ext] = /([^/]*?)\.(\w+)$/.exec(ruta) ?? []
  if (!base) return
  const json = ext.toLowerCase() === 'json'
  if (json && base === 'guion') return t.pestanas.guionEscenas
  if (json && (base === 'articulo' || base === 'publicacion')) return t.pestanas.ficha
  if (/^tsx?$/i.test(ext)) return t.pestanas.escenas
  return de(t.pestanas, base.toLowerCase())
}
