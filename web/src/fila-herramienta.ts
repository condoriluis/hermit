import { accionesDe, deAccion, enPalabras, rutasDeCambio, sinMcp, toolSummary, type Item } from './items'

/**
 * Lo que la fila de una herramienta (`FilaHerramienta.tsx`) enseña sin abrir su JSON: lo que se le pidió, con etiquetas
 * (`camposDe`); en qué falló (`lineaDeError`), y las imágenes, videos y audios que dejó en la carpeta del proyecto
 * (`archivosProducidos`). Cada agente manda lo mismo con otra forma: de dónde sale cada una lo dice su adaptador en
 * `server/`.
 */

export type Campo = { etiqueta: string; valor: string }

/** Los campos que se entienden solos, de las herramientas de los agentes y de las de Hermit. Los demás, en «Ver todo». */
const ETIQUETAS: Record<string, string> = {
  command: 'Comando',
  description: 'Para qué',
  file_path: 'Archivo',
  notebook_path: 'Archivo',
  path: 'Dónde',
  pattern: 'Busca',
  query: 'Busca',
  glob: 'En archivos',
  url: 'Página',
  prompt: 'Pedido',
  old_string: 'Antes',
  new_string: 'Ahora',
  content: 'Contenido',
  offset: 'Desde la línea',
  limit: 'Líneas',
  skill: 'Skill',
  args: 'Con',
  message: 'Mensaje',
  subject: 'Tarea',
  reason: 'Por qué',
  model: 'Modelo',
  effort: 'Esfuerzo',
  // El navegador
  element: 'En',
  text: 'Texto',
  key: 'Tecla',
  // La voz, Flow, Ideas y el Editor
  voz: 'Voz',
  texto: 'Texto',
  archivo: 'Archivo',
  salida: 'Lo deja en',
  buscar: 'Busca',
  termino: 'Busca',
  usuario: 'Cuenta',
  cuenta: 'Cuenta',
  escena: 'Escena',
  formato: 'Formato',
  modelo: 'Modelo',
  motor: 'Con',
  resolucion: 'Resolución',
  segundos: 'Segundos',
  primerCuadro: 'Empieza en',
  ultimoCuadro: 'Acaba en',
  referencias: 'Referencias',
  tope: 'Tope de créditos',
  proyecto: 'Proyecto',
  ruta: 'Video',
  video: 'Video'
}

/** Lo que cambia una acción del Editor, dicho detrás de su clip. */
const DE_ACCION: Record<string, string> = {
  desde: 'desde',
  hasta: 'hasta',
  t: 'en',
  en: 'en',
  inicio: 'desde',
  fin: 'hasta',
  indice: 'puesto',
  volumen: 'volumen',
  velocidad: 'velocidad',
  transicion: 'transición',
  transicionDur: 'dura',
  animacion: 'animación',
  dur: 'dura',
  duracion: 'dura',
  efecto: 'efecto',
  fadeIn: 'entrada',
  fadeOut: 'salida',
  formato: 'formato',
  texto: 'texto'
}

const DE_TAREA: Record<string, string> = { completed: 'Hecha', in_progress: 'En curso', pending: 'Pendiente' }
const DE_CAMBIO: Record<string, string> = { add: 'Crea', delete: 'Borra', update: 'Cambia' }

/** Un valor que se lee tal cual. Lo que lleva más cosas dentro, no: está en «Ver todo». */
function legible(v: unknown): string {
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.every((x) => typeof x === 'string' || typeof x === 'number') ? v.join('\n') : ''
  return typeof v === 'string' ? v.trim() : ''
}

const TOPE_VALOR = 400
const corto = (t: string) => (t.length > TOPE_VALOR ? `${t.slice(0, TOPE_VALOR).trimEnd()}…` : t)

/** Lo que se le pidió a una herramienta, con etiquetas. Una ruta de dentro de `carpeta` se dice desde ella. */
export function camposDe(name: string, input: unknown, carpeta = ''): Campo[] {
  if (!input || typeof input !== 'object') return []
  const i = input as Record<string, unknown>
  const decir = (v: unknown) => {
    const t = legible(v)
    return /^([a-z]:)?[\\/][^\n]+$/i.test(t) ? (dentroDe(t, carpeta) ?? t) : t
  }
  const lista = (v: unknown): Record<string, any>[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []

  const acciones = sinMcp(name) === 'timeline_acciones' ? accionesDe(i) : []
  if (acciones.length)
    return acciones.map((a) => {
      const { nombre, que } = deAccion(a)
      const cambia = Object.entries(DE_ACCION).flatMap(([campo, dicho]) => {
        const v = legible(a[campo])
        return v && v !== que ? [`${dicho} ${v}`] : []
      })
      return { etiqueta: nombre[0], valor: corto([que, ...cambia].filter(Boolean).join(' · ')) }
    })
  if (name === 'TodoWrite')
    return lista(i.todos).map((t) => ({
      etiqueta: DE_TAREA[t.status] ?? 'Pendiente',
      valor: corto(legible(t.content))
    }))
  // Codex: cada archivo que cambia, y qué le hace.
  if (name === 'Edit' && Array.isArray(i.changes))
    return lista(i.changes).map((c) => ({
      etiqueta: DE_CAMBIO[c.kind?.type ?? c.kind] ?? 'Cambia',
      valor: decir(c.path)
    }))

  const desconocida = esDesconocida(name)
  const campos: Campo[] = []
  for (const [campo, v] of Object.entries(i)) {
    const nombre = Object.hasOwn(ETIQUETAS, campo) ? ETIQUETAS[campo] : desconocida ? enPalabras(campo) : ''
    const valor = decir(v)
    // Los adaptadores ponen la ruta también como `file_path`: se dice una vez.
    if (!nombre || !valor || campos.some((c) => c.valor === corto(valor))) continue
    campos.push({ etiqueta: nombre.charAt(0).toUpperCase() + nombre.slice(1), valor: corto(valor) })
  }
  return campos
}

/** Una de otro MCP, o una nueva de un agente. */
const esDesconocida = (name: string) => toolSummary(name, {}).verb === 'Usa una herramienta'

/** El texto que devolvió una herramienta. Codex da lo de un MCP como su JSON (`{"content":[…]}`), y los demás, como texto. */
export function textoDeSalida(salida: string): string {
  const t = salida.trim()
  if (!/^[{[]/.test(t)) return salida
  try {
    const json = JSON.parse(t)
    const partes = Array.isArray(json) ? json : json.content
    if (!Array.isArray(partes)) return salida
    const textos = partes.flatMap((p) => (typeof p?.text === 'string' ? [p.text] : []))
    return textos.length ? textos.join('\n') : salida
  } catch {
    return salida
  }
}

// Los colores y los movimientos de cursor de una terminal.
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[\\d;?]*[A-Za-z]`, 'g')
/** Lo que no dice en qué falló: la pila de Node y de Python, los signos sueltos, el código de salida y la versión. */
const RUIDO = [
  /^\s*at .+/,
  /^\s*File ".+", line \d+/,
  /^[\s^~\-=_*{}[\]().,;:|]*$/,
  /^\s+[\w$]+: .*[,{]?$/,
  /^\s*(exit code|código de salida):? *\d+\s*$/i,
  /^Node\.js v\d/,
  /^npm (ERR!|error) A complete log/
]
const TOPE_ERROR = 160

/** La última línea de una salida que dice en qué falló, hasta 160 caracteres. */
export function lineaDeError(salida: string): string {
  const lineas = textoDeSalida(salida)
    .replace(ANSI, '')
    .replace(/<\/?tool_use_error>/g, '')
    .split(/\r\n|\r|\n/)
  const util = lineas.findLast((l) => !RUIDO.some((r) => r.test(l))) ?? lineas.findLast((l) => /\w/.test(l)) ?? ''
  const linea = util.replace(/\s+/g, ' ').trim()
  return linea.length > TOPE_ERROR ? `${linea.slice(0, TOPE_ERROR - 1).trimEnd()}…` : linea
}

export type Producido = { ruta: string; tipo: 'imagen' | 'video' | 'audio' }

const TIPOS: Record<string, Producido['tipo']> = {
  png: 'imagen',
  jpg: 'imagen',
  jpeg: 'imagen',
  webp: 'imagen',
  mp4: 'video',
  wav: 'audio',
  mp3: 'audio'
}
const tipoDe = (ruta: string) => TIPOS[/\.(\w+)$/.exec(ruta)?.[1].toLowerCase() ?? '']

/**
 * La ruta de un archivo dentro de `carpeta`, con `/`, o nada si está fuera. Una relativa es de la carpeta del hilo o, si
 * empieza por su nombre, de donde trabaja su card.
 */
export function dentroDe(ruta: string, carpeta: string): string | undefined {
  const barras = (r: string) => r.trim().replaceAll('\\', '/').replace(/\/+/g, '/')
  const base = barras(carpeta).replace(/\/$/, '')
  const r = barras(ruta).replace(/^(\.\/)+/, '')
  if (!base || !r || r.split('/').includes('..') || /^~|^[a-z][\w+.-]+:/i.test(r)) return undefined
  if (/^([a-z]:)?\//i.test(r)) {
    // Windows no distingue mayúsculas en sus rutas.
    const igual = /^[a-z]:/i.test(base) ? (t: string) => t.toLowerCase() : (t: string) => t
    return igual(r).startsWith(`${igual(base)}/`) ? r.slice(base.length + 1) : undefined
  }
  const nombre = `${base.split('/').at(-1)}/`
  return r.startsWith(nombre) ? r.slice(nombre.length) : r
}

const EXT = Object.keys(TIPOS).join('|')
/** Las rutas de archivos que se pueden ver en un texto: las de dentro de `carpeta`, aunque lleven espacios, y las sueltas. */
function rutasEn(texto: string, carpeta: string): string[] {
  const t = texto.replaceAll('\\\\', '\\')
  const escapar = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const base = carpeta
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .map(escapar)
    .join('[\\\\/]')
  const propias = new RegExp(`${base}[\\\\/][^\\n"'\`<>|*?]*?\\.(?:${EXT})(?![\\p{L}\\d])`, 'giu')
  const sueltas = new RegExp(`(?:^|[^\\p{L}\\d:/\\\\._-])([\\p{L}\\d./\\\\_-]+\\.(?:${EXT}))(?![\\p{L}\\d])`, 'giu')
  return [...(t.match(propias) ?? []), ...[...t.replace(propias, ' ').matchAll(sueltas)].map((m) => m[1])]
}

/** Las herramientas de Hermit que dejan un archivo: dicen «Lista: <archivo> (…)» cuando está. */
const DE_HERMIT = /^(generar_video|generar_imagen|estado_flow|generar_voz|estado_voz)$/
/** Dónde dice una herramienta de fuera que deja su archivo. */
const SALIDAS = /^(salida|destino|out|output|filename|(output|save|dest|target)_?(path|file)?)$/i
/** Las que solo miran nombran archivos que no hicieron. */
const SOLO_MIRA = /^(get|list|read|search|find|show|describe|view|leer|listar|buscar|ver)(?![a-z])/
const TOPE_PRODUCIDOS = 4

/**
 * Las imágenes, los videos y los audios que dejó una herramienta ya acabada en la carpeta del proyecto. Los de fuera no
 * se enseñan. Si el archivo sigue ahí no se sabe hasta pedirlo. Lo que nombra un comando no cuenta: igual los hace que
 * los lista.
 */
export function archivosProducidos(
  item: Pick<Extract<Item, { kind: 'tool' }>, 'name' | 'input' | 'output' | 'done' | 'error'>,
  carpeta: string
): Producido[] {
  if (!item.done || item.error || !carpeta) return []
  const i = item.input && typeof item.input === 'object' ? item.input : {}
  const suya = sinMcp(item.name)
  let rutas: string[] = []
  if (item.name === 'Write' || item.name === 'Edit') rutas = rutasDeCambio(i)
  else if (DE_HERMIT.test(suya)) rutas = [/^Lista: (.+?) \(/.exec(textoDeSalida(item.output).trim())?.[1] ?? '']
  else if (esDesconocida(item.name) && !SOLO_MIRA.test(suya.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()))
    rutas = [
      ...Object.entries(i).flatMap(([campo, v]) => (SALIDAS.test(campo) && typeof v === 'string' ? [v] : [])),
      ...rutasEn(textoDeSalida(item.output), carpeta)
    ]
  const vistas = new Set<string>()
  return rutas
    .flatMap((r) => {
      const ruta = dentroDe(r, carpeta)
      const tipo = ruta && tipoDe(ruta)
      if (!ruta || !tipo || vistas.has(ruta)) return []
      vistas.add(ruta)
      return [{ ruta, tipo }]
    })
    .slice(0, TOPE_PRODUCIDOS)
}
