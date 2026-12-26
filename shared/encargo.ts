import { z } from 'zod'
import { elencoEscrito, lineaElenco } from './elencos.ts'
import { IMAGEN_CHATGPT, IMAGEN_GEMINI, lineaClips, lineaImagenes, MODELOS_IMAGEN, OPCIONES_CLIPS } from './flow.ts'
import type { Card, Produce } from './tipos/cards.ts'
import type { Encargo } from './tipos/sesiones.ts'
import { lineaMusica, lineaVoz } from './voz.ts'

/**
 * El encargo: lo que el usuario eligió en los selectores del compositor para un hilo. La página lo manda como datos, el
 * servidor lo guarda en el hilo (`encargo` de `SessionMeta`) y escribe con él las líneas del primer mensaje
 * (`conEncargo`, en `server/rutas/sesiones.ts`). Cuando la sesión del agente las pierde, `server/sessions.ts` las vuelve
 * a decir. El idioma de la pieza va aparte, en `idioma` del hilo (`shared/idioma.ts`).
 */

export type { Encargo }

/** La duración «Para monetizar», como se guarda y como la lee la skill (`video-base/DURACION.md`). */
// texto-fijo: lo lee el agente
export const MONETIZAR = '65 a 90 s'

const FORMATOS = ['vertical', 'horizontal']
const PROPORCIONES = ['9:16', '16:9', '1:1', '4:3', '3:4']
const DURACION = /^\d+(?: a \d+)? (?:s|min)$/

const deImagen = (produce?: Produce) => produce === 'imagen' || produce === 'publicacion'
const conFormato = (produce?: Produce) => !!produce && produce !== 'articulo'

/**
 * Los formatos que hace una card, los que ofrece el compositor: los de su clase o, si dice menos (`formatos`), esos. Uno
 * guardado o escrito que no esté aquí se le dice al usuario en la pantalla, y al agente en su línea (`lineaFormato`).
 */
export function formatosDe({ produce, formatos }: Pick<Card, 'produce' | 'formatos'>): string[] {
  if (!conFormato(produce)) return []
  if (deImagen(produce)) return PROPORCIONES
  return formatos ? FORMATOS.filter((f) => (formatos as string[]).includes(f)) : FORMATOS
}

/** El formato en que saldrá la pieza: el pedido o, si la card no lo hace (`formatos`), el suyo. */
export function formatoHecho(card: Pick<Card, 'produce' | 'formatos'>, formato: string): string {
  if (!card.formatos || deImagen(card.produce)) return formato
  const hace = formatosDe(card)
  return hace.includes(formato) ? formato : (hace[0] ?? formato)
}

function lineaFormato(card: Card, formato: string): string {
  const hecho = formatoHecho(card, formato)
  return `Formato: ${hecho}${hecho === formato ? '' : ` (este estilo no hace ${formato})`}`
}

/** La guía que nombra una línea: cada clase de pieza tiene la suya, y las de `video-base` son de los videos. */
const guiaDe = ({ produce }: Pick<Card, 'produce'>, deVideo: string) =>
  !produce || produce === 'video' ? `video-base/${deVideo}` : `guias/${produce}.md`

/** El formato que ya dice el mensaje (el de una idea, o el que escribió el usuario): manda sobre el elegido. */
export function formatoEscrito({ produce }: Pick<Card, 'produce'>, texto = ''): string | undefined {
  if (!conFormato(produce)) return undefined
  const valen = deImagen(produce) ? [...PROPORCIONES, ...FORMATOS, 'cuadrada'] : FORMATOS
  return new RegExp(`^Formato: (${valen.join('|')})\\s*$`, 'm').exec(texto)?.[1]
}

/** Lo que esa card ofrece de un encargo; lo demás, y lo que quedó sin valor, se quita. */
function loSuyo(card: Card, e: Encargo): Encargo {
  const video = card.produce === 'video'
  const ofrece: Record<keyof Encargo, boolean> = {
    serie: true,
    marca: true,
    elenco: !!card.elencos?.some((x) => x.id === e.elenco),
    formato: conFormato(card.produce),
    duracion: video,
    voz: video && card.voz !== false,
    musica: video && !!card.musica,
    imagenes: !!card.produce,
    clips: !!card.clips,
    subagentes: !!e.subagentes?.length
  }
  return Object.fromEntries(Object.entries(e).filter(([k, v]) => v && ofrece[k as keyof Encargo]))
}

function lineaDuracion(card: Pick<Card, 'produce' | 'clips'>, duracion: string): string {
  const guia = guiaDe(card, 'DURACION.md')
  return card.clips
    ? `Duración: ${duracion} (${duracion === MONETIZAR ? 'de 9 a 12 clips: ' : ''}reparte los clips de 8 s y recorta al final; ${guia})`
    : `Duración: ${duracion} (la duración total del video; cómo la usa tu estilo, en ${guia})`
}

/**
 * Las líneas del encargo, en su orden: lo que leen las skills. No cambian con el idioma de la app. `card`: la principal,
 * si el hilo es de un elenco. `sinTexto`: el usuario no escribió nada, y el tema de la serie lo elige el agente.
 */
export function lineasDelEncargo(card: Card, encargo: Encargo, sinTexto = false): string[] {
  const e = loSuyo(card, encargo)
  return [
    e.serie &&
      `Serie: ${e.serie.nombre} (${e.serie.archivo}; cómo se usa, en ${guiaDe(card, 'SERIES.md')})${sinTexto ? '. Elige tú el tema.' : ''}`,
    e.marca && `Marca: ${e.marca}`,
    lineaElenco(card, e.elenco),
    e.formato && lineaFormato(card, e.formato),
    e.duracion && lineaDuracion(card, e.duracion),
    e.voz && lineaVoz(card, e.voz.id, e.voz.nombre),
    lineaMusica(card, e.musica),
    e.imagenes && lineaImagenes(e.imagenes, guiaDe(card, 'FLOW.md')),
    e.clips && lineaClips(e.clips),
    e.subagentes && `Subagentes: ${e.subagentes.map((t) => `${t.nombre} = ${t.model} ${t.effort}`).join('; ')}.`
  ].filter((l): l is string => !!l)
}

/** Un nombre o una ruta, en una línea: con un salto dentro, un nombre podría escribir otra línea del encargo. */
const Texto = z
  .string()
  .max(1000)
  .transform((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' '))
const Nombre = Texto.refine((s) => !!s.trim())
/** Lo que no tiene la forma se deja fuera, sin perder lo demás. */
const suelto = <T extends z.ZodType>(t: T) => t.optional().catch(undefined)

const Dato = z.object({
  serie: suelto(z.object({ nombre: Nombre, archivo: Nombre })),
  marca: suelto(Nombre),
  elenco: suelto(z.string()),
  formato: suelto(z.string()),
  duracion: suelto(z.string().regex(DURACION)),
  voz: suelto(z.object({ id: Texto, nombre: suelto(Texto) })),
  musica: suelto(
    z.discriminatedUnion('tipo', [
      z.object({ tipo: z.literal('auto'), carpeta: suelto(Nombre) }),
      z.object({
        tipo: z.literal('pista'),
        pista: z.object({ nombre: Nombre, titulo: Texto, archivo: suelto(Nombre) })
      }),
      z.object({ tipo: z.literal('ninguna') })
    ])
  ),
  imagenes: suelto(z.enum([IMAGEN_CHATGPT, IMAGEN_GEMINI, ...MODELOS_IMAGEN])),
  clips: suelto(z.string().refine((c) => Object.hasOwn(OPCIONES_CLIPS, c))),
  subagentes: suelto(z.array(z.object({ nombre: Nombre, model: Nombre, effort: Nombre })).max(20))
})

/** El encargo que manda la página, comprobado y solo con lo que la card ofrece; `undefined` si no queda nada. */
export function leerEncargo(card: Card, dato: unknown): Encargo | undefined {
  const e = loSuyo(card, Dato.safeParse(dato).data ?? {})
  const valen = deImagen(card.produce) ? PROPORCIONES : FORMATOS
  if (e.formato && !valen.includes(e.formato)) delete e.formato
  return Object.keys(e).length ? e : undefined
}

/**
 * El primer mensaje con las líneas de lo elegido detrás de lo que escribió el usuario, y el encargo que se guarda. Un
 * formato o un elenco escrito en el mensaje manda: se guarda ese, y su línea no se repite. Si la card no hace el formato
 * pedido, lo escrito se queda como está, la línea dice en cuál sale y por qué, y se guarda ese.
 */
export function conEncargo(card: Card, dato: unknown, texto: string): { texto: string; encargo?: Encargo } {
  const formato = formatoEscrito(card, texto)
  const imposible = !!formato && formatoHecho(card, formato) !== formato
  const elegido = leerEncargo(card, dato) ?? (imposible ? {} : undefined)
  if (!elegido) return { texto }
  const pedido = formato ?? elegido.formato
  const elenco = elencoEscrito(card, texto)
  const lineas = lineasDelEncargo(
    card,
    { ...elegido, ...(formato && { formato: imposible ? formato : undefined }), ...(elenco && { elenco: undefined }) },
    !texto
  )
  return {
    texto: [texto, ...lineas].filter(Boolean).join('\n\n'),
    encargo: { ...elegido, ...(pedido && { formato: formatoHecho(card, pedido) }), ...(elenco && { elenco }) }
  }
}

const GUIA = String.raw`(?:video-base/[A-Z]+|guias/[a-z]+)\.md`
const lineaDe = (patron: string) => new RegExp(`^${patron}$`)

/** Cómo se lee cada línea, en el orden en que Hermit las escribe. Son las de `lineasDelEncargo`: lo comprueba su test. */
const LECTURAS: [RegExp, (m: string[], linea: string) => Encargo][] = [
  [
    lineaDe(String.raw`Serie: (.+) \((\S.*); cómo se usa, en ${GUIA}\)(?:\. Elige tú el tema\.)?`),
    ([, nombre, archivo]) => ({ serie: { nombre, archivo } })
  ],
  [/^Marca: (.+)$/, ([, marca]) => ({ marca })],
  [/^Elenco: ([\w-]+) \([\w-]+\/elencos\/\1\.md\)$/, ([, elenco]) => ({ elenco })],
  [
    lineaDe(String.raw`Formato: (${[...FORMATOS, ...PROPORCIONES].join('|')})(?: \(este estilo no hace [\w:]+\))?`),
    ([, formato]) => ({ formato })
  ],
  [
    lineaDe(
      String.raw`Duración: (\d+(?: a \d+)? (?:s|min)) \((?:la duración total del video; cómo la usa tu estilo, en|(?:de 9 a 12 clips: )?reparte los clips de 8 s y recorta al final;) ${GUIA}\)`
    ),
    ([, duracion]) => ({ duracion })
  ],
  [lineaDe(String.raw`Voz: la manda el usuario; no la generes \(${GUIA}\)\.`), () => ({ voz: { id: '' } })],
  [
    lineaDe(String.raw`Voz: genérala tú en AI Studio con la voz (.+) \(cómo, en ${GUIA}\)\.`),
    ([, id]) => ({ voz: { id } })
  ],
  [
    lineaDe(
      String.raw`Voz: genérala tú con [^,]+, voz «(.*)»: en generar_voz pon la voz ((?:fish|elevenlabs):.+) \(cómo, en ${GUIA}\)\.`
    ),
    ([, nombre, id]) => ({ voz: { id, nombre } })
  ],
  [/^Música: ninguna — el video va sin música de fondo\.$/, () => ({ musica: { tipo: 'ninguna' } })],
  [/^Música: de fondo, sintetizada y libre de derechos, bajo la voz\.$/, () => ({ musica: { tipo: 'auto' } })],
  [
    /^Música: de fondo con la pista «(.*)» de la biblioteca de Hermit \((.+)\): úsala bajo la voz, /,
    ([, titulo, archivo]) => ({ musica: { tipo: 'pista', pista: { nombre: archivo, titulo, archivo } } })
  ],
  [
    /^Música: de fondo, bajo la voz\. Elige de la biblioteca de Hermit \((.+)\) la pista que mejor pegue /,
    ([, carpeta]) => ({ musica: { tipo: 'auto', carpeta } })
  ],
  [lineaDe(String.raw`Imágenes: con ChatGPT \(Codex\), .* \(${GUIA}\)\.`), () => ({ imagenes: IMAGEN_CHATGPT })],
  [lineaDe(String.raw`Imágenes: genéralas con Gemini .*${GUIA}\)\.`), () => ({ imagenes: IMAGEN_GEMINI })],
  [
    lineaDe(String.raw`Imágenes: genéralas en Google Flow con (.+), no con ChatGPT \(cómo, en ${GUIA}\)\.`),
    ([, imagenes]) => ({ imagenes })
  ],
  // La de un modelo que Flow ya retiró se salta: no hay con qué volver a decirla.
  [
    /^Clips: genéralos en Google .*video-base\/FLOW\.md\)\.$/,
    (_, linea) => ({ clips: Object.keys(OPCIONES_CLIPS).find((o) => lineaClips(o) === linea) })
  ],
  [
    /^Subagentes: ([^=;]+ = \S+ \S+(?:; [^=;]+ = \S+ \S+)*)\.$/,
    ([, lista]) => ({
      subagentes: [...lista.matchAll(/([^=;]+?) = (\S+) ([^\s;]+)/g)].map(([, nombre, model, effort]) => ({
        nombre: nombre.trim(),
        model,
        effort
      }))
    })
  ]
]

/** Lo que el servidor pone detrás de las líneas del encargo. */
const DETRAS =
  /^(?:Idioma: (?:español latino \(es-419\)|inglés \(en\))|Carpeta: .+|Enlace: \S+|Lote: video \d+ de \d+\. .+)$/

/**
 * El encargo de un hilo de antes, que solo lo guarda en su primer mensaje. Se leen las líneas del final, con la frase
 * exacta de Hermit y en su orden, y se para en la primera que no lo es: lo de más arriba lo escribió el usuario. `Marca:`
 * no trae frase propia: sola, sin otra línea de Hermit detrás, no cuenta.
 */
export function encargoDeTexto(texto: string): Encargo | undefined {
  const parrafos = texto.split('\n\n')
  while (parrafos.length && DETRAS.test(parrafos.at(-1)!)) parrafos.pop()
  let encargo: Encargo | undefined
  let tope = LECTURAS.length
  while (parrafos.length) {
    const linea = parrafos.pop()!
    const i = LECTURAS.findIndex(([patron]) => patron.test(linea))
    if (i < 0 || i >= tope) break
    const leido = LECTURAS[i][1](LECTURAS[i][0].exec(linea)!, linea)
    if (leido.marca && !encargo) break
    encargo = { ...leido, ...encargo }
    tope = i
  }
  return encargo
}
