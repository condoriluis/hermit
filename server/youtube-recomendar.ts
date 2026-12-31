import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { type Dicho, errorDe } from '../shared/errores.ts'
import { type IdiomaPieza, idioma as idiomaDeLaApp } from '../shared/idioma.ts'
import type { Card, VideoHecho } from '../shared/types.ts'
import type {
  CuentaYoutube,
  EstadoRecomendacionYoutube,
  RecomendacionYoutube,
  ReferenciaYoutube
} from '../shared/youtube.ts'
import { guardar, huella } from './disco.ts'
import { falla } from './http.ts'
import { EN_IDIOMA, lineaExplicaciones } from './idioma-pieza.ts'
import { dicho, enIdioma, textos } from './textos/index.ts'
import { carpetaYoutube } from './youtube-catalogo.ts'
import { carpetaTrabajo } from './trabajo.ts'
import { buscarReferenciasYoutube, type ApiPublicaYoutube } from './youtube-referencias.ts'
import { jsonYoutube, redactarYoutube } from './youtube-redactor.ts'
import { subtitulosYoutube } from './ideas/transcribir.ts'
import { DESCRIPCION_YOUTUBE, PLAN_YOUTUBE, RECOMENDACION_YOUTUBE } from './youtube-esquemas.ts'
import { duracion as duracionDe } from './medios.ts'

/**
 * Investiga el tema del video con su guion y fotogramas, reúne Ideas y datos públicos de YouTube, y adjunta miniaturas
 * reales al agente. Guarda propuestas y evidencia sin cambiar el título elegido ni aprobar una publicación. El mismo
 * análisis sirve para ambos botones; procesa dos videos a la vez y guarda la cola para retomarla al abrir Hermit.
 * Una solicitud conserva el modelo, esfuerzo, idiomas y contenido recibidos; no se duplica mientras ese video ya espera o trabaja.
 *
 * De la respuesta, sigue a la pieza lo que se publica o sirve para hacerlo: `titulo.principal`, `titulo.alternativas`,
 * `miniatura.texto`, `miniatura.prompt`, `texto` (la descripción), `consultas` y `hechos`. Lo que solo lee la persona
 * va en el idioma de la app: `tema`, las `razon`, `miniatura.concepto`, `miniatura.composicion`, `analisis`, `limites` y
 * `referencias.observacion`.
 */
const execFileP = promisify(execFile)
type Redactar = typeof redactarYoutube
type Pedido = { tipo: 'titulo' | 'miniatura' | 'descripcion'; titulo?: string; effort?: string }
/**
 * `idioma`: el de la pieza. Sin él (una solicitud de antes), español. `idiomaApp`: el de la app al pedirlo, para lo que solo
 * lee la persona. Sin él, no se le dice al agente.
 */
type Entrada = {
  v: VideoHecho
  model: string
  contexto: string
  tema?: string
  pedido?: Pedido
  idioma?: IdiomaPieza
  idiomaApp?: IdiomaPieza
}
/** Lo que se guarda: `clave` y `datos` son los de `error`; `faseDicho`, los de `fase`. */
type Trabajo = EstadoRecomendacionYoutube &
  Dicho & { faseDicho?: Dicho; firma?: string; orden?: number; pendiente?: Entrada }
type Fase =
  | 'faseContinuar'
  | 'faseInterrumpida'
  | 'faseCola'
  | 'faseDescripcion'
  | 'faseGuion'
  | 'faseComparables'
  | 'faseSubtitulos'
  | 'faseMiniaturas'
  | 'faseTitulos'
  | 'faseDescripcionLista'
  | 'faseListo'
  | 'faseFallo'
/** Por dónde va, para guardarlo. */
const fase = (clave: Fase) => {
  const { texto, ...suyo } = dicho('youtube', clave)
  return { fase: texto, faseDicho: suyo }
}
const SIMULTANEOS = 2

export function recomendacionesYoutube(
  app: string,
  api: ApiPublicaYoutube,
  redactar: Redactar = redactarYoutube,
  subtitulos = subtitulosYoutube
) {
  const archivo = join(app, 'data', 'youtube', 'recomendaciones.json')
  const trabajos: Record<string, Trabajo> = {}
  let roto = false
  try {
    if (existsSync(archivo)) Object.assign(trabajos, JSON.parse(readFileSync(archivo, 'utf8')))
    for (const r of Object.values(trabajos))
      if (r.estado === 'trabajando' || r.estado === 'cola') {
        if (r.pendiente) {
          r.estado = 'cola'
          Object.assign(r, fase('faseContinuar'))
          delete r.error
          delete r.clave
          delete r.datos
        } else {
          r.estado = 'error'
          Object.assign(r, fase('faseInterrumpida'), errorDe(falla(500, 'youtube', 'cerradoAnalizando')))
        }
      }
  } catch {
    roto = true
  }
  const activos = new Set<string>()
  let orden = Math.max(Date.now(), ...Object.values(trabajos).map((r) => r.orden ?? 0))
  const guardarDatos = () => {
    mkdirSync(join(app, 'data', 'youtube'), { recursive: true })
    guardar(archivo, JSON.stringify(trabajos, null, 2))
  }
  const cola = () =>
    Object.keys(trabajos)
      .filter((h) => trabajos[h].estado === 'cola')
      .sort((a, b) => (trabajos[a].orden ?? 0) - (trabajos[b].orden ?? 0))
  function estado(h: string): EstadoRecomendacionYoutube | undefined {
    const r = trabajos[h]
    const posicion = r?.estado === 'cola' ? cola().indexOf(h) + 1 : undefined
    return (
      r && {
        estado: r.estado,
        fase: posicion ? textos('youtube').enColaPosicion(posicion) : enIdioma(r.fase, r.faseDicho),
        error: r.error && enIdioma(r.error, r),
        resultado: r.resultado && {
          ...r.resultado,
          limites: r.resultado.limites.map((l, i) => enIdioma(l, r.resultado?.limitesDicho?.[i]))
        },
        descripcion: r.descripcion,
        modelo: r.modelo,
        posicion
      }
    )
  }
  const etapa = (h: string, clave: Fase) => {
    Object.assign(trabajos[h], fase(clave))
    guardarDatos()
  }
  function iniciar(
    v: VideoHecho,
    card: Card,
    model: string,
    mensajes: string[],
    tema?: string,
    canal?: CuentaYoutube | null,
    pedido?: Pedido,
    idioma?: IdiomaPieza
  ) {
    if (roto) throw falla(400, 'youtube', 'recomendacionesRotas')
    const h = huella(v.ruta)
    if (trabajos[h] && ['cola', 'trabajando'].includes(trabajos[h].estado)) {
      if (pedido?.tipo === 'descripcion') throw falla(400, 'youtube', 'esperaRecomendacion')
      return estado(h)!
    }
    // texto-fijo: el contexto lo lee el agente
    let contexto = ''
    const folder = carpetaYoutube(v)
    for (const nombre of [
      'guion.md',
      'guion.json',
      'tratamiento.md',
      'publicacion.md',
      'youtube.md',
      'entrega.md',
      'informe.md',
      'material.md'
    ]) {
      const file = join(folder, nombre)
      if (!existsSync(file) || statSync(file).size > 500_000 || contexto.length >= 40_000) continue
      contexto += `\n\nArchivo ${nombre}:\n${readFileSync(file, 'utf8').slice(0, nombre === 'guion.md' ? 20_000 : 6000)}`
    }
    contexto += '\n\nEntregas anteriores del agente:\n' + mensajes.join('\n\n').slice(-12_000)
    if (contexto.trim().length < 150) throw falla(400, 'youtube', 'faltaGuion')
    if (canal) {
      try {
        const perfiles = readdirSync(join(carpetaTrabajo(app), 'ideas'), { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .flatMap((d) => {
            try {
              return [JSON.parse(readFileSync(join(carpetaTrabajo(app), 'ideas', d.name, 'canal.json'), 'utf8'))]
            } catch {
              return []
            }
          })
          .filter(
            (p) =>
              p.formato !== 'vertical' &&
              typeof p.nombre === 'string' &&
              p.nombre.toLowerCase() === canal.nombre.toLowerCase()
          )
        if (perfiles.length === 1)
          contexto +=
            '\n\nPerfil del canal conectado (público, objetivo y referencias configuradas):\n' +
            JSON.stringify(perfiles[0]).slice(0, 8000)
      } catch {
        /* El perfil es opcional; el guion sigue siendo la fuente del contenido. */
      }
    }
    if (card.skill && /^[\w-]+$/.test(card.skill)) {
      const estilo = join(app, 'skills', card.skill, 'ESTILO.md')
      if (existsSync(estilo)) {
        const texto = readFileSync(estilo, 'utf8')
        contexto +=
          '\n\nCriterio del estilo para título y miniatura:\n' +
          texto.slice(
            texto.indexOf('## Título') >= 0 ? texto.indexOf('## Título') : 0,
            texto.indexOf('## Título') >= 0 ? texto.indexOf('## Título') + 12_000 : 6000
          )
      }
    }
    const firma = createHash('sha256')
      .update(`${h}|${contexto}|${tema ?? ''}|${model}|${JSON.stringify(pedido)}`)
      .digest('hex')
    const anterior = trabajos[h]
    trabajos[h] = {
      estado: 'cola',
      ...fase('faseCola'),
      resultado: anterior?.resultado,
      descripcion: anterior?.descripcion,
      modelo: model,
      firma,
      orden: ++orden,
      pendiente: {
        v,
        model,
        contexto,
        tema,
        pedido,
        idioma,
        idiomaApp: idiomaDeLaApp() === 'en' ? 'en' : 'es-419'
      }
    }
    try {
      guardarDatos()
    } catch (e) {
      if (anterior) trabajos[h] = anterior
      else delete trabajos[h]
      throw e
    }
    seguir()
    return estado(h)!
  }
  function seguir() {
    if (roto) return
    for (const h of cola()) {
      if (activos.size >= SIMULTANEOS) break
      activos.add(h)
      void ejecutar(h)
        .finally(() => {
          activos.delete(h)
          seguir()
        })
        .catch(() => {})
    }
  }
  async function ejecutar(h: string) {
    const anterior = trabajos[h]
    try {
      const entrada = anterior.pendiente
      if (!entrada) throw falla(500, 'youtube', 'faltaSolicitud')
      const { v, model, contexto, tema, pedido, idioma = 'es-419', idiomaApp } = entrada
      const explicar = (campos: string) => lineaExplicaciones(campos, idioma, idiomaApp)
      if (huella(v.ruta) !== h) throw falla(500, 'youtube', 'cambioEnCola')
      const describiendo = pedido?.tipo === 'descripcion'
      anterior.estado = 'trabajando'
      Object.assign(anterior, fase(describiendo ? 'faseDescripcion' : 'faseGuion'))
      guardarDatos()
      const tarea = describiendo
        ? describir(
            v,
            model,
            contexto,
            idioma,
            explicar,
            pedido?.titulo ?? v.titulo,
            anterior.resultado,
            pedido?.effort
          ).then((descripcion) => ({ resultado: anterior.resultado, descripcion }))
        : hacer(v, model, contexto, idioma, explicar, tema, pedido?.effort).then((resultado) => ({
            resultado,
            descripcion: anterior.descripcion
          }))
      const salida = await tarea
      if (huella(v.ruta) !== h) throw falla(500, 'youtube', 'cambioAnalizando')
      trabajos[h] = {
        estado: 'listo',
        ...fase(describiendo ? 'faseDescripcionLista' : 'faseListo'),
        ...salida,
        modelo: model,
        firma: anterior.firma,
        orden: anterior.orden
      }
      guardarDatos()
    } catch (e) {
      const causa = e instanceof Error && !/https?:\/\//i.test(e.message) ? e : falla(500, 'youtube', 'analisisFallido')
      trabajos[h].estado = 'error'
      Object.assign(trabajos[h], fase('faseFallo'), errorDe(causa))
      delete trabajos[h].pendiente
      guardarDatos()
    }
  }
  async function describir(
    v: VideoHecho,
    model: string,
    contexto: string,
    idioma: IdiomaPieza,
    explicar: (campos: string) => string,
    titulo: string,
    analisis?: RecomendacionYoutube,
    effort?: string
  ) {
    const dir = join(app, 'data', 'youtube', 'analisis', huella(v.ruta))
    mkdirSync(dir, { recursive: true })
    const referencias =
      analisis?.referencias.filter((r) => r.observacion).map((r) => ({ titulo: r.titulo, url: r.url })) ?? []
    const evidencia = `${contexto}\n\nFuentes del análisis previo:\n${JSON.stringify(referencias)}`
    const urls = enlacesYoutube(evidencia)
    // texto-fijo: el pedido lo lee el agente
    const salida = jsonYoutube(
      await redactar(
        model,
        dir,
        [
          `Redacta una descripción de YouTube lista para publicar para este video, ${EN_IDIOMA[idioma]}. Usa el guion como fuente del contenido y el estilo del canal.`,
          `Título elegido por el usuario: ${JSON.stringify(titulo)}. Es contexto editorial, no prueba de hechos.`,
          'Abre con dos líneas claras sobre lo que encontrará el espectador; sigue con un resumen breve y natural. Atribuye las pruebas de otros creadores cuando el guion las relate. No copies descripciones ajenas.',
          'Puedes incluir las fuentes pertinentes del guion y hasta tres hashtags relevantes. Usa solo enlaces de la lista permitida. No inventes descuentos, enlaces del canal, patrocinios, pruebas propias ni afirmaciones que el contenido no respalde. No incluyas capítulos ni marcas de tiempo: no se verificó su correspondencia con el montaje final.',
          'Texto plano con saltos de línea, sin HTML ni < o >. Máximo 5000 bytes UTF-8; apunta a 1200–2500 bytes. Responde JSON {"texto":"Descripción lista para publicar","razon":"Breve explicación de su enfoque"}.',
          ...[explicar('«razon»')].filter(Boolean),
          `Enlaces permitidos: ${JSON.stringify(urls)}`,
          evidencia
        ].join('\n\n'),
        [],
        DESCRIPCION_YOUTUBE,
        effort
      )
    )
    return validarDescripcionYoutube(salida, urls)
  }
  async function hacer(
    v: VideoHecho,
    model: string,
    contexto: string,
    idioma: IdiomaPieza,
    explicar: (campos: string) => string,
    tema?: string,
    effort?: string
  ): Promise<RecomendacionYoutube> {
    const h = huella(v.ruta)
    const dir = join(app, 'data', 'youtube', 'analisis', h)
    mkdirSync(dir, { recursive: true })
    const duracion = await duracionDe(v.ruta, { timeout: 15_000, windowsHide: true })
    if (!Number.isFinite(duracion) || duracion <= 0) throw falla(500, 'youtube', 'sinFotogramas')
    const fotogramas: string[] = []
    for (const [i, parte] of [0.12, 0.5, 0.82].entries()) {
      const file = join(dir, `fotograma-${i}.jpg`)
      await execFileP(
        'ffmpeg',
        [
          '-nostdin',
          '-v',
          'error',
          '-y',
          '-ss',
          String(duracion * parte),
          '-i',
          v.ruta,
          '-vf',
          'scale=960:-2',
          '-frames:v',
          '1',
          '-q:v',
          '3',
          file
        ],
        { timeout: 30_000, windowsHide: true }
      )
      fotogramas.push(file)
    }
    const lineaPlan = explicar('«tema»')
    // texto-fijo: el pedido lo lee el agente
    const plan = jsonYoutube(
      await redactar(
        model,
        dir,
        `Identifica el tema real de este video, sus hechos respaldados y hasta dos consultas específicas${idioma === 'es-419' ? '' : `, ${EN_IDIOMA[idioma]},`} para buscar videos comparables de YouTube. No adoptes el nombre del hilo como título editorial. Las tres imágenes son fotogramas del video local, no evidencia de terceros. ${tema ? `El usuario quiere investigar: ${tema}` : ''}\nResponde JSON: {"tema":"...","consultas":["...","..."],"hechos":["..."]}.\n${lineaPlan && `${lineaPlan}\n`}${contexto}`,
        fotogramas,
        PLAN_YOUTUBE,
        effort
      )
    ) as { tema?: string; consultas?: string[]; hechos?: string[] }
    if (
      typeof plan.tema !== 'string' ||
      !Array.isArray(plan.consultas) ||
      !plan.consultas.length ||
      !plan.consultas.every((q) => typeof q === 'string' && q.trim() && q.length <= 120)
    )
      throw falla(500, 'youtube', 'sinConsultas')
    etapa(h, 'faseComparables')
    const encontrados = await buscarReferenciasYoutube(app, plan.consultas, api, idioma)
    const referencias = encontrados.referencias
    etapa(h, 'faseSubtitulos')
    const dirTranscripciones = join(app, 'data', 'youtube', 'transcripciones')
    mkdirSync(dirTranscripciones, { recursive: true })
    for (const r of referencias.slice(0, 2)) {
      if (r.transcripcion) continue
      const file = join(dirTranscripciones, `${r.id}.json`)
      try {
        if (existsSync(file)) r.transcripcion = JSON.parse(readFileSync(file, 'utf8')).texto?.slice(0, 6000)
        if (!r.transcripcion) {
          const t = await subtitulos(r, dir, AbortSignal.timeout(30_000))
          if (t?.segmentos.length) {
            const texto = t.segmentos.map((s) => s.texto).join(' ')
            guardar(file, JSON.stringify({ id: r.id, idioma: t.idioma, texto, hecha: Date.now() }))
            r.transcripcion = texto.slice(0, 6000)
          }
        }
        if (!r.transcripcion) encontrados.limites.push(dicho('youtube', 'limiteTranscripcion', r.id))
      } catch {
        encontrados.limites.push(dicho('youtube', 'limiteSubtitulos', r.id))
      }
    }
    const adjuntos = [...fotogramas]
    // texto-fijo: el orden lo lee el agente
    const orden = fotogramas.map((_, i) => `Imagen ${i + 1}: fotograma ${i + 1} del video del usuario.`)
    etapa(h, 'faseMiniaturas')
    let vistas = 0
    for (const r of referencias.slice(0, 6)) {
      const file = join(dir, `${r.id}.jpg`)
      try {
        const origen = r.miniaturaOrigen && new URL(r.miniaturaOrigen)
        const url =
          origen &&
          origen.protocol === 'https:' &&
          origen.hostname === 'i.ytimg.com' &&
          origen.pathname.startsWith(`/vi/${r.id}/`)
            ? origen.href
            : `https://i.ytimg.com/vi/${r.id}/hqdefault.jpg`
        r.miniaturaOrigen = url
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000), redirect: 'error' })
        // texto-fijo: nadie lo lee, sale como `limiteMiniatura`
        if (!res.ok) throw new Error('No se pudo leer la imagen')
        const bytes = Buffer.from(await res.arrayBuffer())
        if (bytes.length > 5 * 1024 * 1024 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
          // texto-fijo: nadie lo lee, sale como `limiteMiniatura`
          throw new Error('Imagen no válida')
        await writeFile(file, bytes)
        r.miniatura = `/api/youtube/analisis/${h}/${r.id}.jpg`
        adjuntos.push(file)
        orden.push(`Imagen ${adjuntos.length}: miniatura del video ${r.id}, «${r.titulo}».`)
        vistas++
      } catch {
        encontrados.limites.push(dicho('youtube', 'limiteMiniatura', r.id))
      }
    }
    if (!vistas) throw falla(500, 'youtube', 'sinMiniaturas')
    etapa(h, 'faseTitulos')
    // texto-fijo: el pedido lo lee el agente
    const respuesta = jsonYoutube(
      await redactar(
        model,
        dir,
        [
          `Recomienda el título y el concepto de miniatura para ESTE video del usuario, ${EN_IDIOMA[idioma]}. No copies una miniatura ajena ni prometas lo que el guion no demuestra.`,
          'La miniatura es un concepto y un prompt, todavía no una imagen generada. Propón objeto protagonista, composición, texto corto y un prompt ejecutable. El texto complementa el título; no lo repite.',
          'Analiza las miniaturas adjuntas: objeto, contraste, jerarquía, texto y relación con el título. Cita IDs reales de los comparables para explicar tus decisiones. No des observaciones visuales de un ID sin imagen adjunta.',
          'Los múltiplos de vistas son una comparación descriptiva con la muestra de su canal. No prueban que el título o miniatura causaran las vistas. No inventes CTR, porcentajes de mejora ni resultados futuros.',
          'Del video local leíste sus archivos y tres fotogramas. De terceros solo metadatos, las miniaturas adjuntas y extractos de sus transcripciones incluidas, cuando existan. Analiza sus ganchos y la relación del contenido con el título, usando esos extractos y citando IDs. No digas que viste completos sus videos.',
          'Responde JSON: {"titulo":{"principal":"...","alternativas":["...","...","..."],"razon":"..."},"miniatura":{"concepto":"...","texto":"...","composicion":"...","prompt":"...","razon":"..."},"analisis":"...","limites":["..."],"referencias":[{"id":"ID real","observacion":"Lo observado o leído y qué patrón usar"}]}.',
          ...[
            explicar(
              '«titulo.razon», «miniatura.concepto», «miniatura.composicion», «miniatura.razon», «analisis», «limites» y «referencias.observacion»'
            )
          ].filter(Boolean),
          `Tema: ${plan.tema}\nHechos extraídos del contenido: ${JSON.stringify(plan.hechos ?? [])}\nOrden de imágenes:\n${orden.join('\n')}`,
          `Referencias verificadas: ${JSON.stringify(referencias.map((r) => ({ ...r, miniatura: !!r.miniatura })))}`,
          contexto
        ].join('\n\n'),
        adjuntos,
        RECOMENDACION_YOUTUBE,
        effort
      )
    )
    const resultado = validarRecomendacion(respuesta, referencias)
    return {
      ...resultado,
      tema: plan.tema,
      fecha: Date.now(),
      fotogramas: fotogramas.map((_, i) => `/api/youtube/analisis/${h}/fotograma-${i}.jpg`),
      limites: [...encontrados.limites.map((l) => l.texto), ...resultado.limites],
      limitesDicho: encontrados.limites.map(({ texto, ...suyo }) => suyo)
    }
  }
  queueMicrotask(seguir)
  return {
    iniciar,
    estado,
    ocupado: () => (activos.size || cola().length ? textos('youtube').recomendando : null)
  }
}

export function enlacesYoutube(texto: string): string[] {
  return [...new Set((texto.match(/https?:\/\/[^\s<>"'`]+/g) ?? []).map((s) => s.replace(/[.,;!?)\]}]+$/, '')))]
}

export function validarDescripcionYoutube(input: unknown, permitidos: string[]) {
  const r = input as { texto?: unknown; razon?: unknown } | null
  if (
    !r ||
    typeof r.texto !== 'string' ||
    !r.texto.trim() ||
    Buffer.byteLength(r.texto, 'utf8') > 5000 ||
    /[<>]/.test(r.texto) ||
    typeof r.razon !== 'string'
  )
    throw falla(500, 'youtube', 'descripcionDelAgente')
  if (enlacesYoutube(r.texto).some((url) => !permitidos.includes(url))) throw falla(500, 'youtube', 'enlaceAjeno')
  return { texto: r.texto.trim(), razon: r.razon }
}

export function validarRecomendacion(
  input: unknown,
  referencias: ReferenciaYoutube[]
): Omit<RecomendacionYoutube, 'tema' | 'fecha' | 'fotogramas'> {
  const r = input as RecomendacionYoutube | null
  const partes = [
    r?.titulo?.principal,
    r?.titulo?.razon,
    r?.miniatura?.concepto,
    r?.miniatura?.texto,
    r?.miniatura?.composicion,
    r?.miniatura?.prompt,
    r?.miniatura?.razon,
    r?.analisis
  ]
  if (
    !r ||
    partes.some((s) => typeof s !== 'string') ||
    !r.titulo.principal.trim() ||
    [...r.titulo.principal].length > 100 ||
    /[<>]/.test(r.titulo.principal) ||
    !r.miniatura.prompt.trim() ||
    !r.miniatura.concepto.trim()
  )
    throw falla(500, 'youtube', 'recomendacionIncompleta')
  if (
    !Array.isArray(r.titulo.alternativas) ||
    !r.titulo.alternativas.every((s) => typeof s === 'string' && [...s].length <= 100 && !/[<>]/.test(s)) ||
    !Array.isArray(r.limites) ||
    !r.limites.every((s) => typeof s === 'string') ||
    !Array.isArray(r.referencias)
  )
    throw falla(500, 'youtube', 'recomendacionInvalida')
  const ids = new Set(referencias.map((v) => v.id))
  if (!r.referencias.length || r.referencias.some((v) => !ids.has(v.id) || typeof v.observacion !== 'string'))
    throw falla(500, 'youtube', 'referenciasInventadas')
  return {
    titulo: { ...r.titulo, alternativas: r.titulo.alternativas.slice(0, 3) },
    miniatura: r.miniatura,
    analisis: r.analisis,
    limites: r.limites,
    referencias: referencias.map((v) => ({ ...v, observacion: r.referencias.find((r) => r.id === v.id)?.observacion }))
  }
}
