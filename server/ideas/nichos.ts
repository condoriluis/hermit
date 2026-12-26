import { deInicio, principalDe } from '../../shared/elencos.ts'
import { formatosDe } from '../../shared/encargo.ts'
import { alPerfil, esOutlier, GANAR, idiomaDe, MIN_MUESTRA, viejo } from '../../shared/ideas.ts'
import type {
  Canal,
  Card,
  Investigacion,
  MedidaNicho,
  Nicho,
  NichoMedido,
  RedVertical,
  RespuestasNicho,
  TerminoYT,
  VideoYT
} from '../../shared/types.ts'
import type { Ligera } from './contexto.ts'
import { mediana } from './resumen.ts'

/**
 * «Buscar un nicho», para quien no sabe de qué hacer videos: contesta unas preguntas, el agente propone varios nichos y
 * Hermit los mide y los compara. Aquí está lo que no toca disco ni red; las rutas, en `index.ts`.
 *
 * No hay otro motor: las frases de todos los nichos se investigan en una sola vuelta de `investigar.ts` o de
 * `investigar-vertical.ts`, por encima (`Ligera`), y lo de cada nicho es `alPerfil` con el perfil que tendría su canal.
 * Por eso elegir uno es guardar ese perfil y esa parte de la investigación.
 *
 * Las cifras salen solo de lo leído. Lo del agente (nombres, frases, por qué) se limpia antes de enseñarse, y no tiene
 * dónde poner una.
 */

/** Cuántos nichos se comparan como mucho. */
const MAX_NICHOS = 10
/** Con los que escribe la persona. */
export const MAX_CON_TUYOS = 12
/** De cada nicho se miden dos frases en su idioma y una en el otro. */
const PROPIAS = 2
/** Cuentas que se abren de cada frase en su idioma, y videos de los que se lee la fecha. */
const CUENTAS = 3
const FECHAS = 3
/** Los segundos de una lectura: el respiro que se deja entre dos (`llamar`), y con lo que suele tardar YouTube. */
const SEGUNDOS = [1.85, 5.5]
/** Una cuenta es chica si su video normal no llega a estas vistas: eso se mide siempre; los seguidores, casi nunca. */
export const CHICA = 5000
/** Con menos cuentas medidas o menos resultados que esto, un nicho no se puede comparar, y se dice. */
const MIN_CUENTAS = 3
const MIN_RESULTADOS = 12

export const esVerticalDe = (r: RespuestasNicho) => r.formato !== 'largo'
/** El idioma de los videos y el otro, con el que se compara. */
const idiomasDe = (r: RespuestasNicho) => (r.idioma === 'en' ? (['en', 'es'] as const) : (['es', 'en'] as const))

// ── Lo que propone el agente ───────────────────────────────────────────────────────────────────────────────────────

/** Una línea corta: sin saltos, sin caracteres de control y sin pasar de `max`. */
const linea = (x: unknown, max: number) =>
  typeof x === 'string'
    ? x
        .replace(/[\s\p{C}]+/gu, ' ')
        .trim()
        .slice(0, max)
        .trim()
    : ''
const lineas = (x: unknown, max: number, cuantas: number) =>
  [...new Set((Array.isArray(x) ? x : []).map((y) => linea(y, max)).filter(Boolean))].slice(0, cuantas)

/** Si un texto del agente dice una cantidad: con cifras, en palabras o en dinero. */
const conCifra = (s: string) =>
  /[\d$€%]|(?<!\p{L})(mil|miles|mill[oó]n|millones|cientos|por ciento|d[oó]lares|euros)(?!\p{L})/iu.test(s)
/** Un nombre puede llevar un número («Recetas de 3 ingredientes»), pero no vistas ni dinero. */
const conMedida = (s: string) =>
  /[$€%]|(?<!\p{L})(vistas|views|seguidores|mill[oó]n|millones|d[oó]lares|euros|rpm|cpm)(?!\p{L})/iu.test(s)

/** Los ids de cards de video que hacen ese formato; el del elenco de una vale por el suyo. */
function estilosDe(ids: string[], cards: readonly Card[], formato: string) {
  const sirven = new Set(
    deInicio(cards)
      .filter((c) => c.produce === 'video' && c.id !== 'video-manual' && formatosDe(c).includes(formato))
      .map((c) => c.id)
  )
  return [...new Set(ids.map((id) => principalDe(cards, id)?.id ?? ''))].filter((id) => sirven.has(id)).slice(0, 3)
}

/**
 * Los nichos de `nichos.json`, que escribe el agente. Lo que no tiene nombre, público o frases se queda fuera; lo demás se
 * corta y se limpia. Los campos que no son de un nicho (una cifra, una nota) no pasan.
 */
export function limpiarNichos(escrito: unknown, respuestas: RespuestasNicho, cards: readonly Card[]): Nicho[] {
  const lista = Array.isArray(escrito) ? escrito : (escrito as { nichos?: unknown } | null)?.nichos
  const formato = esVerticalDe(respuestas) ? 'vertical' : 'horizontal'
  const nombres = new Set<string>()
  const nichos: Nicho[] = []
  for (const x of Array.isArray(lista) ? (lista as (Record<string, unknown> | null)[]) : []) {
    if (nichos.length >= MAX_NICHOS) break
    const semillas = lineas(x?.semillas, 60, 8)
    const publico = linea(x?.publico, 300)
    let nombre = linea(x?.nombre, 60)
    if (conMedida(nombre)) nombre = semillas[0] ?? ''
    if (!nombre || !publico || !semillas.length || nombres.has(nombre.toLowerCase())) continue
    nombres.add(nombre.toLowerCase())
    const porque = linea(x?.porque, 220)
    nichos.push({
      id: `n${nichos.length + 1}`,
      nombre,
      publico,
      porque: porque && !conCifra(porque) ? porque : 'Propuesto a partir de lo que contestaste.',
      semillas,
      otroIdioma: lineas(x?.otroIdioma, 60, 3).filter((s) => !semillas.includes(s)),
      vecinos: lineas(x?.vecinos, 60, 5),
      estilos: estilosDe(lineas(x?.estilos, 60, 10), cards, formato)
    })
  }
  return nichos
}

/** El nicho que escribe la persona: basta con decir de qué. Se mide igual que los demás. */
export function nichoTuyo(id: string, nombre: string, semillas: string[]): Nicho {
  const suyo = linea(nombre, 60)
  if (!suyo) throw new Error('Escribe de qué serían los videos.')
  const frases = lineas(semillas, 60, 8)
  if (!frases.length) frases.push(suyo.toLowerCase())
  return {
    id,
    nombre: suyo,
    publico: `Quien busca «${frases[0]}»`,
    porque: 'Lo escribiste tú.',
    tuyo: true,
    semillas: frases,
    otroIdioma: [],
    vecinos: [],
    estilos: []
  }
}

/** Lo que se le pide al agente. El método está en la skill, en «Proponer nichos». */
export function pedidoDeNichos(r: RespuestasNicho): string {
  const nada = 'le da igual'
  const camara = { '': nada, cara: 'quiere salir en cámara', voz: 'pone su voz, sin salir', nada: 'ni cara ni voz' }
  const tiempo = {
    '': nada,
    poco: 'una o dos horas a la semana',
    medio: 'un rato casi cada día',
    mucho: 'varias horas al día'
  }
  const [suyo, otro] = idiomasDe(r).map((i) => (i === 'es' ? 'español' : 'inglés'))
  return [
    'Propón de 6 a 10 nichos para quien no sabe de qué hacer videos, y déjalos en nichos.json. Sigue «Proponer nichos» de la skill: tú propones y Hermit los mide, así que no escribas ninguna cifra.',
    [
      'Lo que contestó:',
      `- Le gusta o conoce: ${linea(r.gusta, 500) || nada}`,
      `- Salir o poner su voz: ${camara[r.camara]}`,
      `- Idioma de los videos: ${suyo}${r.idioma ? '' : ' (le da igual)'}; el otro idioma es ${otro}`,
      `- Formato: ${esVerticalDe(r) ? 'vertical, corto (TikTok, Reels y Shorts)' : 'largo, horizontal (YouTube)'}${r.formato ? '' : ' (le da igual)'}`,
      `- Tiempo a la semana: ${tiempo[r.tiempo]}`
    ].join('\n')
  ].join('\n\n')
}

// ── Lo que se investiga ────────────────────────────────────────────────────────────────────────────────────────────

/** Las frases que se miden de un nicho: la primera es la que mejor lo dice. */
const frasesDe = (n: Nicho) => [...n.semillas.slice(0, PROPIAS), ...n.otroIdioma.slice(0, 1)]

/** El perfil del canal en que se convierte un nicho. En uno largo, el otro idioma es un nicho vecino. */
export function perfilDe(n: Nicho, r: RespuestasNicho): Omit<Canal, 'id' | 'creado'> {
  const vertical = esVerticalDe(r)
  return {
    nombre: n.nombre,
    ...(vertical ? { formato: 'vertical' as const } : {}),
    publico: n.publico,
    meta: GANAR,
    semillas: vertical ? [...n.semillas, ...n.otroIdioma] : n.semillas,
    vecinos: [...new Set([...(vertical ? [] : n.otroIdioma), ...n.vecinos])],
    referencias: []
  }
}

const canalCon = (r: RespuestasNicho, semillas: string[]): Canal => ({
  id: '',
  nombre: '',
  ...(esVerticalDe(r) ? { formato: 'vertical' as const } : {}),
  publico: '',
  meta: '',
  semillas,
  vecinos: [],
  referencias: [],
  creado: 0
})

/**
 * Lo que investiga el motor: un canal con las frases de todos los nichos. Van por turnos, la primera de cada uno, luego
 * la segunda…: si se detiene a medias, los nichos quedan medidos por igual.
 */
export function rondaDe(nichos: Nicho[], r: RespuestasNicho, otrasRedes: boolean): { canal: Canal; ligera: Ligera } {
  const grupos = nichos.map(frasesDe)
  const semillas = [0, 1, 2].flatMap((i) => grupos.flatMap((g) => g[i] ?? []))
  const propias = new Set(nichos.flatMap((n) => n.semillas.slice(0, PROPIAS)))
  return {
    canal: canalCon(r, [...new Set(semillas)]),
    // La demanda se lee en el idioma de los videos; el otro solo da contexto.
    ligera: { grupos, cuentas: (t) => (propias.has(t) ? CUENTAS : 1), fechas: FECHAS, otrasRedes }
  }
}

/**
 * Lo que falta por leer en YouTube de esos nichos, como mucho, y entre cuántos minutos y cuántos: cada búsqueda, sus
 * cuentas y las fechas. `uno`: sin la llave de la API, de los Shorts más vistos se lee además de qué canal son, uno a uno.
 */
export function cuantoFalta(
  nichos: Pick<Nicho, 'semillas' | 'otroIdioma'>[],
  falta: (frase: string) => boolean,
  uno: boolean
): { lecturas: number; minutos: [number, number] } {
  const de = (cuentas: number) => 1 + cuentas * (uno ? 2 : 1)
  let lecturas = 0
  for (const n of nichos) {
    const propias = n.semillas.slice(0, PROPIAS).filter(falta).length
    const otras = n.otroIdioma.slice(0, 1).filter(falta).length
    if (propias + otras) lecturas += propias * de(CUENTAS) + otras * de(1) + FECHAS
  }
  const [pocos, muchos] = SEGUNDOS.map((s) => Math.ceil((lecturas * s) / 60))
  return { lecturas, minutos: [pocos, muchos] }
}

/** La parte de la investigación que es de un nicho, para su canal nuevo. */
export function investigacionDe(inv: Investigacion, canal: Canal): Investigacion {
  const suya = alPerfil(inv, canal)
  const videos = suya.videos
  return {
    ...suya,
    videos,
    // De cada búsqueda se abrieron pocas cuentas: así, la vuelta siguiente la completa sin repetir lo ya leído.
    terminos: suya.terminos.map((t) => ({ ...t, cortado: true })),
    hecha: inv.hecha ?? Math.max(0, ...suya.terminos.map((t) => t.visto))
  }
}

// ── Lo que se midió ────────────────────────────────────────────────────────────────────────────────────────────────

const ORDEN: (RedVertical | undefined)[] = [undefined, 'youtube', 'tiktok', 'instagram']
const NOMBRES: Record<RedVertical, string> = { youtube: 'YouTube Shorts', tiktok: 'TikTok', instagram: 'Instagram' }

function medirEn(red: RedVertical | undefined, inv: Investigacion, n: Nicho, r: RespuestasNicho): MedidaNicho | null {
  const propias = n.semillas.slice(0, PROPIAS)
  const otras = n.otroIdioma.slice(0, 1)
  const deRed = (t: TerminoYT) => t.red === red
  if (!inv.terminos.some((t) => deRed(t) && [...propias, ...otras].includes(t.termino))) return null
  const videos = new Map(inv.videos.map((v) => [v.id, v]))
  /** Los primeros resultados de esas búsquedas que dicen sus vistas. */
  const resultados = (frases: string[]) =>
    [...new Set(inv.terminos.filter((t) => deRed(t) && frases.includes(t.termino)).flatMap((t) => t.ids))].flatMap(
      (id) => {
        const v = videos.get(id)
        return v && v.vistas > 0 ? [v] : []
      }
    )
  const suyos = resultados(propias)
  const otros = resultados(otras)
  // Las cuentas y sus videos, solo de las frases en el idioma de los videos: es la demanda que cuenta.
  const suya = alPerfil(inv, canalCon(r, propias))
  const cuentas = new Set(suya.canales.filter((c) => c.red === red && c.videos >= MIN_MUESTRA).map((c) => c.id))
  const chicas = new Set(suya.canales.filter((c) => c.mediana < CHICA).map((c) => c.id))
  const medidos = suya.videos.filter((v) => v.red === red && v.x !== undefined && cuentas.has(v.canalId))
  const superan = medidos.filter(esOutlier)
  const ganan = new Set(superan.map((v) => v.canalId))
  const conFecha = superan.filter((v) => v.fecha)
  const idioma = (v: VideoYT) => v.idioma ?? idiomaDe(v.titulo)
  const todos = [...new Set([...suyos, ...otros])]
  const espanol = todos.filter((v) => idioma(v) === 'es')
  const deOtros = todos.filter((v) => idioma(v) && idioma(v) !== 'es')
  const buscadosEnEspanol = (r.idioma === 'en' ? otros : suyos).flatMap((v) => idioma(v) ?? [])
  return {
    ...(red ? { red } : {}),
    resultados: suyos.length,
    mediana: mediana(suyos.map((v) => v.vistas)),
    cuentas: cuentas.size,
    medidos: medidos.length,
    superan: superan.length,
    cuentasQueSuperan: ganan.size,
    chicas: [...ganan].filter((id) => chicas.has(id)).length,
    conFecha: conFecha.length,
    recientes: conFecha.filter((v) => !viejo(v.fecha)).length,
    espanol: espanol.length,
    medianaEspanol: mediana(espanol.map((v) => v.vistas)),
    otros: deOtros.length,
    medianaOtros: mediana(deOtros.map((v) => v.vistas)),
    sinIdioma: todos.length - espanol.length - deOtros.length,
    conIdioma: buscadosEnEspanol.length,
    enEspanol: buscadosEnEspanol.filter((i) => i === 'es').length,
    pocaMuestra: cuentas.size < MIN_CUENTAS || suyos.length < MIN_RESULTADOS
  }
}

/** Lo que dicen las cifras de una red, en frases. Solo cuentan lo medido: ni nota, ni pronóstico. */
function frases(m: MedidaNicho): { aFavor: string[]; enContra: string[] } {
  const aFavor: string[] = []
  const enContra: string[] = []
  const n = m.cuentasQueSuperan
  if (n >= 3)
    aFavor.push(`${n} cuentas distintas tienen videos muy por encima de lo suyo: no es la suerte de una sola.`)
  else if (n === 1) enContra.push('Lo que superó lo normal es de una sola cuenta: puede ser ella, y no el tema.')
  else if (!n && m.medidos)
    enContra.push(`Ninguno de los ${m.medidos} videos medidos superó claramente a su propia cuenta.`)
  if (m.chicas)
    aFavor.push(
      n === 1
        ? 'La cuenta que lo logró es chica: no hizo falta tener ya público.'
        : m.chicas === 1
          ? 'También le pasó a una cuenta chica.'
          : `También les pasó a ${m.chicas} cuentas chicas.`
    )
  else if (n > 1) enContra.push('Solo les pasó a cuentas que ya tenían público.')
  if (m.conFecha >= 2) {
    if (m.recientes * 2 > m.conFecha)
      aFavor.push(`Es de ahora: ${m.recientes} de ${m.conFecha} con fecha leída son del último año.`)
    else
      enContra.push(
        `Puede estar pasando: ${m.recientes ? `solo ${m.recientes}` : 'ninguno'} de ${m.conFecha} con fecha leída es del último año.`
      )
  }
  if (m.conIdioma >= 8) {
    if (m.enEspanol * 3 < m.conIdioma)
      aFavor.push(
        `En español hay poco: aun buscando en español, solo ${m.enEspanol} de ${m.conIdioma} resultados lo están.`
      )
    else if (m.enEspanol * 3 >= m.conIdioma * 2)
      enContra.push(
        `Ya hay mucho en español (${m.enEspanol} de ${m.conIdioma} resultados al buscarlo): tendrás que traer algo tuyo.`
      )
  }
  // Siempre las dos caras: si las cifras no dan una, se dice.
  if (!aFavor.length) aFavor.push('Lo medido no le da ningún punto claro.')
  if (!enContra.length)
    enContra.push(
      `Nada claro en lo medido, pero es una muestra: ${m.cuentas} ${m.cuentas === 1 ? 'cuenta' : 'cuentas'}.`
    )
  return { aFavor: aFavor.slice(0, 2), enContra: enContra.slice(0, 2) }
}

/** Un nicho con lo que se leyó de él hasta ahora. */
export function medirNicho(n: Nicho, r: RespuestasNicho, inv: Investigacion | null, canalId?: string): NichoMedido {
  const vacia: Investigacion = { terminos: [], canales: [], videos: [] }
  const todas = frasesDe(n)
  const suya = alPerfil(inv ?? vacia, canalCon(r, todas))
  const medidas = ORDEN.flatMap((red) => medirEn(red, suya, n, r) ?? [])
  // Lo que se cuenta como pendiente es YouTube, que siempre se puede leer.
  const base = esVerticalDe(r) ? 'youtube' : undefined
  const hechas = new Set(suya.terminos.filter((t) => t.red === base && !t.cortado).map((t) => t.termino))
  // Las frases hablan de la red con más cuentas medidas; si hay varias, dicen cuál.
  const mejor = [...medidas].sort((a, b) => b.cuentas - a.cuentas)[0]
  const dichas = mejor ? frases(mejor) : { aFavor: [], enContra: [] }
  const donde = medidas.length > 1 && mejor?.red ? `En ${NOMBRES[mejor.red]}: ` : ''
  const con = (xs: string[]) => xs.map((x) => (donde ? donde + x[0].toLowerCase() + x.slice(1) : x))
  const propia = alPerfil(suya, canalCon(r, n.semillas.slice(0, PROPIAS)))
  const vistos = suya.terminos.map((t) => t.visto)
  return {
    ...n,
    medidas,
    faltan: todas.filter((t) => !hechas.has(t)).length,
    pocaMuestra: medidas.every((m) => m.pocaMuestra),
    aFavor: con(dichas.aFavor),
    enContra: con(dichas.enContra),
    ejemplos: propia.videos
      .filter(esOutlier)
      .sort((a, b) => (b.x ?? 0) - (a.x ?? 0))
      .slice(0, 2),
    ...(vistos.length ? { desde: Math.min(...vistos), hasta: Math.max(...vistos) } : {}),
    ...(canalId ? { canalId } : {})
  }
}

/** Para comparar: primero los que tienen muestra, por cuántas cuentas distintas superaron lo suyo. No es una nota. */
export function ordenar(nichos: NichoMedido[]): NichoMedido[] {
  const cuentas = (n: NichoMedido) => Math.max(0, ...n.medidas.map((m) => m.cuentasQueSuperan))
  return [...nichos].sort((a, b) => Number(a.pocaMuestra) - Number(b.pocaMuestra) || cuentas(b) - cuentas(a))
}
