import { heredocs, sinDatos } from '../../shared/heredocs.ts'
import { leerJson, nombreDeTexto } from './legible.ts'
import { textos } from './textos/index'
import {
  accionesDe,
  deAccion,
  enPalabras,
  primeros,
  programa,
  rutasDeCambio,
  sinMcp,
  toolSummary,
  type Item
} from './items'

/**
 * Lo que la fila de una herramienta (`FilaHerramienta.tsx`) enseña sin abrir su JSON: lo que se le pidió, con etiquetas
 * (`camposDe`); en qué falló (`lineaDeError`), y las imágenes, videos y audios que dejó en la carpeta del proyecto
 * (`archivosProducidos`). Cada agente manda lo mismo con otra forma: de dónde sale cada una lo dice su adaptador en
 * `server/`.
 */

/** `titulo`: la ruta entera, si el valor dice qué archivo es. */
export type Campo = { etiqueta: string; valor: string; titulo?: string }

// En un video, un archivo se dice por lo que es. Su ruta queda en el `title` de la fila, para quien dé soporte.

const CLASES: Record<string, RegExp> = {
  datos: /^(json|jsonl|csv)$/,
  imagen: /^(png|jpe?g|gif|webp|svg|avif)$/,
  video: /^(mp4|webm|mov|mkv)$/,
  audio: /^(wav|mp3|m4a|ogg|flac|aac)$/,
  texto: /^(md|txt)$/,
  programa: /^(tsx?|jsx?|mjs|cjs|py|sh|ps1)$/,
  pagina: /^(html?|css)$/,
  subtitulos: /^(srt|vtt|ass)$/
}
const claseDe = (ruta: string) => {
  const ext = /\.(\w+)$/.exec(ruta)?.[1].toLowerCase() ?? ''
  return Object.keys(CLASES).find((c) => CLASES[c].test(ext))
}

/** «escena 3», si la ruta lo dice (`clips/esc-03.mp4`). */
export function deEscena(ruta: string): string {
  const n = /(?:^|[\\/_-])(?:esc|escena|scene)[-_]?0*(\d+)/i.exec(ruta)?.[1]
  return n ? textos('chat').laEscena(Number(n)) : ''
}

/** Lo que es un archivo de un video: «Escenas», «Guion», «una imagen · escena 3». */
export function loQueEs(ruta: string): string {
  const { unArchivo } = textos('chat')
  const r = ruta.trim().replaceAll('\\', '/')
  const clase = claseDe(r)
  if (clase === 'texto' && /(^|\/)(skills\/|SKILL\.md$)/.test(r)) return unArchivo.instrucciones
  const conocido = (clase === 'datos' || clase === 'texto' || /\.tsx?$/i.test(r)) && nombreDeTexto(r)
  if (conocido) return conocido
  const que = unArchivo[(clase ?? 'otro') as keyof typeof unArchivo]
  return /^(imagen|video|audio)$/.test(clase ?? '') ? [que, deEscena(r)].filter(Boolean).join(' · ') : que
}

/** Una frase sin nombres de archivo: «Valida momentos.json» → «Valida Escenas». Los enlaces y «Node.js» se quedan. */
export const sinNombres = (frase: string) =>
  frase.replace(/[^\s"'`«»“”(),;:]+\.\w+(?![\w/\\])/g, (x, en: number) =>
    !claseDe(x) ||
    /^(node|three|next|vue|react|vite)\.js$/i.test(x) ||
    /:\/\/\S*$/.test(frase.slice(0, en + 1)) ||
    x.startsWith('//')
      ? x
      : loQueEs(x)
  )

/** La fila de una herramienta en un video: qué hace y a qué, sin nombres de archivo. */
export function filaDeVideo(name: string, input: any): { verb: string; ahora: string; detail: string } {
  const { verb, ahora, detail, corto } = toolSummary(name, input)
  const con = (que: string) => ({ verb, ahora, detail: que })
  const rutas = /^(Read|Write|Edit|MultiEdit)$/.test(name)
    ? rutasDeCambio(input)
    : [input?.notebook_path ?? (name === 'imageView' ? input?.path : undefined)].filter((x) => typeof x === 'string')
  if (rutas.length) return con(primeros([...new Set(rutas.map(loQueEs))]))
  if (name === 'LS') return con('')
  if (name === 'Glob' || name === 'Grep') {
    const donde = String((name === 'Glob' ? input?.pattern : (input?.path ?? input?.glob)) ?? '')
    return con(claseDe(donde) ? loQueEs(donde) : '')
  }
  if (name === 'Bash' || name === 'PowerShell') {
    const { description: que, command } = input ?? {}
    if (que && que !== command) return con(sinNombres(String(que)))
    return con(programa(command) ? textos('chat').unArchivo.programa : '')
  }
  if (/^generar_(video|imagen|voz)$/.test(sinMcp(name))) return con(deEscena(String(input?.salida ?? '')))
  return con(sinNombres(corto || detail))
}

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

/**
 * En un video (`enVideo`), todo lo que no es para leer: sus `.json` y su código. En otro hilo, solo el `.json` que se llama
 * como uno de una etapa.
 */
const esDeDatos = (ruta: unknown, enVideo: boolean): ruta is string =>
  typeof ruta === 'string' &&
  (enVideo
    ? /^(datos|programa|pagina)$/.test(claseDe(ruta) ?? '')
    : /\.json$/i.test(ruta) && !!nombreDeTexto(ruta.replaceAll('\\', '/')))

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
  if (enVideo && name === 'Read' && esDeDatos(input?.file_path, true) && !/\.json$/i.test(input.file_path))
    return { ruta: input.file_path, text: '' }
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
export function camposDe(name: string, input: unknown, carpeta = '', enVideo = false, completo = false): Campo[] {
  if (!input || typeof input !== 'object') return []
  const i = input as Record<string, unknown>
  const t = textos('chat')
  const decir = (v: unknown) => {
    const dicho = legible(v)
    return /^([a-z]:)?[\\/][^\n]+$/i.test(dicho) ? (dentroDe(dicho, carpeta) ?? dicho) : dicho
  }
  const lista = (v: unknown): Record<string, any>[] =>
    Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []

  const cabe = completo ? (x: string) => x : corto
  const acciones = sinMcp(name) === 'timeline_acciones' ? accionesDe(i) : []
  if (acciones.length)
    return acciones.map((a) => {
      const { nombre, que } = deAccion(a)
      const cambia = Object.entries(t.deAccion).flatMap(([campo, dicho]) => {
        const v = legible(a[campo])
        return v && v !== que ? [`${dicho} ${v}`] : []
      })
      return { etiqueta: nombre[0], valor: cabe([que, ...cambia].filter(Boolean).join(' · ')) }
    })
  if (name === 'TodoWrite')
    return lista(i.todos).map((x) => ({
      etiqueta: t.tareas[x.status as keyof typeof t.tareas] ?? t.tareas.pending,
      valor: cabe(legible(x.content))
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

/** Los campos que son lo que alguien escribió: se dejan como están. */
const PROSA = /^(texto|text|prompt|content|old_string|new_string|url|query|buscar|termino|message|args)$/

/**
 * Lo mismo en un hilo de video, para quien no sabe de programas: sin comandos, sin nombres de archivo y solo con los campos
 * que tienen nombre. `completo`: con «Ver todo», enteros y con lo que llevan dentro.
 */
export function camposDeVideo(name: string, input: unknown, completo = false): Campo[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return []
  const t = textos('chat')
  const i = input as Record<string, unknown>
  const cabe = completo ? (x: string) => x : corto
  if (sinMcp(name) === 'timeline_acciones' || name === 'TodoWrite' || (name === 'Edit' && Array.isArray(i.changes)))
    return camposDe(name, input, '', true, completo).map((c) =>
      name === 'Edit' ? { ...c, valor: loQueEs(c.valor), titulo: c.valor } : { ...c, valor: sinNombres(c.valor) }
    )
  const etiquetas: Record<string, string> = t.campos
  const conDatos = datosEscritos(name, input, true).length > 0
  const esRuta = (v: string) => /^([a-z]:)?[\\/][^\n]+$/i.test(v)
  const decir = (campo: string, v: unknown): string => {
    if (Array.isArray(v)) return [...new Set(v.map((x) => decir(campo, x)).filter(Boolean))].join('\n')
    if (v && typeof v === 'object') return completo ? dentro(v as Record<string, unknown>) : ''
    const dicho = legible(v)
    if (!dicho || PROSA.test(campo)) return dicho
    // De una carpeta no hay nada que decir.
    if (esRuta(dicho)) return claseDe(dicho) ? loQueEs(dicho) : ''
    return sinNombres(dicho)
  }
  const dentro = (o: Record<string, unknown>): string => {
    const suyo = legible(o.question ?? o.content ?? o.label)
    if (suyo) return suyo
    if (typeof o.name === 'string' && o.value !== undefined) return `${o.name}: ${legible(o.value)}`
    return Object.entries(o)
      .flatMap(([k, v]) => {
        const valor = Object.hasOwn(etiquetas, k) && decir(k, v)
        return valor ? [`${etiquetas[k]}: ${valor}`] : []
      })
      .join(' · ')
  }
  const campos: Campo[] = []
  for (const [campo, v] of Object.entries(i)) {
    if (campo === 'command' || !Object.hasOwn(etiquetas, campo)) continue
    if (conDatos && /^(content|old_string|new_string)$/.test(campo)) continue
    if (name === 'Grep' && campo === 'pattern') continue
    const valor = cabe(decir(campo, v))
    if (!valor || campos.some((c) => c.valor === valor)) continue
    const ruta = typeof v === 'string' && esRuta(v.trim())
    campos.push({ etiqueta: etiquetas[campo], valor, ...(ruta && { titulo: v }) })
  }
  return campos
}

/** En un video, lo que contestó una herramienta en JSON, con lo que se entiende de él. `undefined` si contestó texto. */
export function camposDeSalida(salida: string): Campo[] | undefined {
  if (!/^\s*[[{]\s*("|[[{]|[\]}])/.test(salida)) return
  const dato = leerJson(salida)
  return (Array.isArray(dato) ? dato : [dato]).slice(0, 30).flatMap((x) => camposDeVideo('', x, true))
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
