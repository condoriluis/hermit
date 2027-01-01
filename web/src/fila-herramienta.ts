import { heredocs, sinDatos } from '../../shared/heredocs.ts'
import { nombreDeTexto } from './legible.ts'
import { textos } from './textos/index'
import { accionesDe, deAccion, enPalabras, rutasDeCambio, sinMcp, toolSummary, type Item } from './items'

/**
 * Lo que la fila de una herramienta (`FilaHerramienta.tsx`) enseña sin abrir su JSON: lo que se le pidió, con etiquetas
 * (`camposDe`); en qué falló (`lineaDeError`), y las imágenes, videos y audios que dejó en la carpeta del proyecto
 * (`archivosProducidos`). Cada agente manda lo mismo con otra forma: de dónde sale cada una lo dice su adaptador en
 * `server/`.
 */

export type Campo = { etiqueta: string; valor: string }

/** Un valor que se lee tal cual. Lo que lleva más cosas dentro, no: está en «Ver todo». */
function legible(v: unknown): string {
  if (typeof v === 'boolean') return v ? textos('chat').si : textos('chat').no
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.every((x) => typeof x === 'string' || typeof x === 'number') ? v.join('\n') : ''
  // Un archivo de datos (`momentos.json`) no se lee: lo cuenta su etapa (`legible.ts`).
  if (typeof v !== 'string' || /^\s*(\{\s*"|\[\s*[[{"\d])/.test(v)) return ''
  return v.trim()
}

/** Un archivo de datos del video en una herramienta. `text` va vacío si solo se sabe un trozo. */
export type DeDatos = { ruta: string; text: string }

/** En un video (`enVideo`), todo `.json` es suyo; en otro hilo, solo el que se llama como uno de una etapa. */
const esDeDatos = (ruta: unknown, enVideo: boolean): ruta is string =>
  typeof ruta === 'string' && /\.json$/i.test(ruta) && (enVideo || !!nombreDeTexto(ruta.replaceAll('\\', '/')))

/**
 * Los archivos de datos que escribe una herramienta: con «Ver todo» se leen como en su etapa (`DatosLegibles.tsx`), no en
 * crudo. De uno que solo se retoca no se sabe el resto: basta con decir que está guardado.
 */
export function datosEscritos(name: string, input: any, enVideo = false): DeDatos[] {
  const texto = (x: unknown) => (typeof x === 'string' ? x : '')
  const todos: DeDatos[] =
    name === 'Write'
      ? [{ ruta: input?.file_path, text: texto(input?.content) }]
      : name === 'Edit' || name === 'MultiEdit'
        ? Array.isArray(input?.changes)
          ? input.changes.map((c: any) => ({
              ruta: c?.path,
              text: (c?.kind?.type ?? c?.kind) === 'add' ? texto(c?.diff) : ''
            }))
          : [{ ruta: input?.file_path, text: '' }]
        : name === 'Bash' || name === 'PowerShell'
          ? heredocs(texto(input?.command)).map((h) => ({ ruta: h.path, text: h.text }))
          : []
  return todos.filter((d) => esDeDatos(d.ruta, enVideo))
}

/**
 * Lo que devolvió una herramienta, si es un archivo de datos del video: `Read`, `cat`, lo que encontró `Grep`. En un video,
 * también lo que una consola saca en JSON sin decir de dónde.
 */
export function datosLeidos(name: string, input: any, salida: string, enVideo = false): DeDatos | undefined {
  if (!/"[^"\n]+"\s*:/.test(salida)) return
  const nombrados = [
    input?.file_path,
    input?.path,
    ...(String(input?.command ?? '').match(/[^\s"'`<>|;&()=]+\.json\b/gi) ?? []),
    /^(\S+\.json):/im.exec(salida)?.[1]
  ]
  // `Read` numera los renglones.
  const text = salida.replace(/^ *\d+[\t→]/gm, '').trim()
  const entero = /^[[{]/.test(text) && !input?.offset
  const ruta = nombrados.find((r) => esDeDatos(r, enVideo))
  if (ruta) return { ruta, text: entero ? text : '' }
  return enVideo && entero && /^(Bash|PowerShell)$/.test(name) ? { ruta: '', text } : undefined
}

const TOPE_VALOR = 400
const corto = (t: string) => (t.length > TOPE_VALOR ? `${t.slice(0, TOPE_VALOR).trimEnd()}…` : t)

/** Lo que se le pidió a una herramienta, con etiquetas. Una ruta de dentro de `carpeta` se dice desde ella. */
export function camposDe(name: string, input: unknown, carpeta = '', enVideo = false): Campo[] {
  if (!input || typeof input !== 'object') return []
  const i = input as Record<string, unknown>
  const t = textos('chat')
  const decir = (v: unknown) => {
    const dicho = legible(v)
    return /^([a-z]:)?[\\/][^\n]+$/i.test(dicho) ? (dentroDe(dicho, carpeta) ?? dicho) : dicho
  }
  const lista = (v: unknown): Record<string, any>[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []

  const acciones = sinMcp(name) === 'timeline_acciones' ? accionesDe(i) : []
  if (acciones.length)
    return acciones.map((a) => {
      const { nombre, que } = deAccion(a)
      const cambia = Object.entries(t.deAccion).flatMap(([campo, dicho]) => {
        const v = legible(a[campo])
        return v && v !== que ? [`${dicho} ${v}`] : []
      })
      return { etiqueta: nombre[0], valor: corto([que, ...cambia].filter(Boolean).join(' · ')) }
    })
  if (name === 'TodoWrite')
    return lista(i.todos).map((x) => ({
      etiqueta: t.tareas[x.status as keyof typeof t.tareas] ?? t.tareas.pending,
      valor: corto(legible(x.content))
    }))
  // Codex: cada archivo que cambia, y qué le hace.
  if (name === 'Edit' && Array.isArray(i.changes))
    return lista(i.changes).map((c) => ({
      etiqueta: t.deCambio[(c.kind?.type ?? c.kind) as keyof typeof t.deCambio] ?? t.deCambio.update,
      valor: decir(c.path)
    }))

  const desconocida = esDesconocida(name)
  const campos: Campo[] = []
  // Los que se entienden solos, de las herramientas de los agentes y de las de Hermit. Los demás, en «Ver todo».
  const etiquetas: Record<string, string> = t.campos
  const conDatos = datosEscritos(name, input, enVideo).length > 0
  for (const [campo, crudo] of Object.entries(i)) {
    // Lo que lleva un archivo de datos se lee en «Ver todo».
    if (conDatos && /^(content|old_string|new_string)$/.test(campo)) continue
    const v = campo === 'command' && typeof crudo === 'string' ? sinDatos(crudo) : crudo
    const nombre = Object.hasOwn(etiquetas, campo) ? etiquetas[campo] : desconocida ? enPalabras(campo) : ''
    const valor = decir(v)
    // Los adaptadores ponen la ruta también como `file_path`: se dice una vez.
    if (!nombre || !valor || campos.some((c) => c.valor === corto(valor))) continue
    campos.push({ etiqueta: nombre.charAt(0).toUpperCase() + nombre.slice(1), valor: corto(valor) })
  }
  return campos
}

/** Una de otro MCP, o una nueva de un agente. */
const esDesconocida = (name: string) => !!toolSummary(name, {}).desconocida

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
