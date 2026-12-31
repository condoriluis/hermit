import type { CambioArchivo, CambiosTurno } from '../../shared/types'
import { finDeRuta } from './items'
import { textos } from './textos/index'

/**
 * Qué cambió en el video durante un turno, dicho para quien hace videos (`FinDeTurno.tsx`): «la línea de tiempo · 2
 * imágenes · la voz de esc-03». Sale del evento `cambios` (`server/cambios-turno.ts`), que solo sabe qué archivos cambiaron:
 * aquí nunca se dice quién lo hizo, y lo que no se reconoce va por su nombre.
 */

/** Un sitio del estudio al que se puede ir. */
export type Lugar =
  { a: 'editor' } | { a: 'escena'; escena: string } | { a: 'etapa'; etapa: number; nombre: string } | { a: 'entrega' }

/** Lo que el estudio enseña ahora: sin él, o si algo ya no está, no hay botón. */
export interface Sitios {
  /** En qué etapa se ve cada archivo. */
  etapas: ReadonlyMap<string, { etapa: number; nombre: string }>
  /** Los videos terminados, que se ven en la Entrega. */
  finales: ReadonlySet<string>
  /** Las escenas del Editor. Sin él, no se puede abrir. */
  escenas?: readonly string[]
}

export type Cosa = { texto: string; lugar?: Lugar }

/** En el orden en que se dicen. Cada uno se llama igual en `textos/chat/`: los que se cuentan piden cuántos. */
const GRUPOS = [
  'linea',
  'guion',
  'estilo',
  'voz',
  'subtitulos',
  'portada',
  'imagenes',
  'clips',
  'audios',
  'videos',
  'borradores',
  'otros'
] as const
type Grupo = (typeof GRUPOS)[number]

/** Los que se dicen por su escena, si cada archivo es de una y no son más de dos. */
const DE_ESCENA: Partial<Record<Grupo, 'vozDe' | 'imagenDe' | 'clipDe'>> = {
  voz: 'vozDe',
  imagenes: 'imagenDe',
  clips: 'clipDe'
}

const IMAGEN = /\.(png|jpe?g|webp|gif|avif|bmp|heic|svg)$/i
const VIDEO = /\.(mp4|mov|webm|mkv|m4v|avi)$/i
const AUDIO = /\.(wav|mp3|m4a|aac|ogg|opus|flac)$/i
/** Una escena, como la llaman los archivos y la línea de tiempo. */
const ESCENA = /^esc-\d+[a-z]?$/i
/** El archivo entero de una escena, donde lo dejan los estilos: `voces/esc-03.json`, `cuadros/esc-03.jpg`. */
const DE_UNA = /^(?:voces|cuadros|imagenes|clips)\/(esc-\d+[a-z]?)\.\w+$/i

/**
 * De un archivo borrado solo se nombra lo que era una sola cosa: borrar una toma de la voz o una de varias portadas no
 * es quedarse sin voz ni sin portada.
 */
function grupoDe({ ruta, que }: CambioArchivo): Grupo {
  const borrado = que === 'borrado'
  if (/(^|\/)recortes\.json$/i.test(ruta)) return 'linea'
  if (/(^|\/)guion\.(md|json)$/i.test(ruta)) return 'guion'
  if (/^out\//i.test(ruta) && VIDEO.test(ruta))
    return /\/(_|borrador|render)[^/]*$/i.test(ruta) ? 'borradores' : 'videos'
  if (/^voces\/[^/]+\.json$/i.test(ruta) && (!borrado || DE_UNA.test(ruta))) return 'voz'
  if (/^(public\/)?portada\.(png|jpe?g|webp)$/i.test(ruta)) return 'portada'
  if (!borrado) {
    if (/(^|\/)edicion\.json$/i.test(ruta)) return 'estilo'
    if (AUDIO.test(ruta) && /(^|\/)(voz|voces)[/.]/i.test(ruta)) return 'voz'
    if (/^subtitulos\/|\.(srt|vtt|ass)$/i.test(ruta)) return 'subtitulos'
    if (/^portada\.json$|^portada\/(?!ref-)[^/]+\.png$/i.test(ruta)) return 'portada'
  }
  return IMAGEN.test(ruta) ? 'imagenes' : VIDEO.test(ruta) ? 'clips' : AUDIO.test(ruta) ? 'audios' : 'otros'
}

function lugarDe(ruta: string, grupo: Grupo, sitios?: Sitios): Lugar | undefined {
  if (!sitios) return undefined
  const escena = DE_UNA.exec(ruta)?.[1]
  if (escena && sitios.escenas?.includes(escena)) return { a: 'escena', escena }
  // La línea de tiempo y los textos del estilo se ven en el Editor; los de otra carpeta son de otro video.
  if (sitios.escenas && /^(recortes\.json|(public|src)\/edicion\.json)$/i.test(ruta)) return { a: 'editor' }
  if (grupo === 'videos' && sitios.finales.has(ruta)) return { a: 'entrega' }
  const etapa = sitios.etapas.get(ruta)
  return etapa && { a: 'etapa', ...etapa }
}

const mismo = (x: Lugar, y: Lugar) => JSON.stringify(x) === JSON.stringify(y)

/** El sitio de varios archivos: el que comparten. Si son de varias escenas, el Editor, que las tiene todas. */
function comun(lugares: (Lugar | undefined)[]): Lugar | undefined {
  const [primero] = lugares
  if (!primero || lugares.some((l) => !l)) return undefined
  if (lugares.every((l) => mismo(l!, primero))) return primero
  return lugares.every((l) => l!.a === 'escena') ? { a: 'editor' } : undefined
}

/** Lo borrado no tiene sitio al que ir, ni la línea de tiempo borrada, escenas tocadas. */
function cosasDe(lista: CambioArchivo[], escenas: string[], sitios?: Sitios): Cosa[] {
  const t = textos('chat')
  const grupos = new Map<Grupo, string[]>()
  for (const c of lista) {
    const g = grupoDe(c)
    grupos.set(g, [...(grupos.get(g) ?? []), c.ruta])
  }
  return GRUPOS.flatMap((g): Cosa[] => {
    const rutas = grupos.get(g)
    if (!rutas) return []
    const lugares = rutas.map((r) => lugarDe(r, g, sitios))
    const lugar = comun(lugares)
    const deQue = DE_ESCENA[g]
    const suyas = rutas.map((r) => DE_UNA.exec(r)?.[1])
    if (deQue && suyas.every((e) => e)) {
      const distintas = [...new Set(suyas)]
      if (distintas.length <= 2)
        return distintas.map((e) => ({ texto: t[deQue](e!), lugar: lugares[suyas.indexOf(e)] }))
      if (g === 'voz') return [{ texto: t.vozDeEscenas(distintas.length), lugar }]
    }
    if (g === 'otros' && rutas.length <= 2) return rutas.map((r, i) => ({ texto: finDeRuta(r), lugar: lugares[i] }))
    const nombre = t[g]
    // Puede quedar otro: de uno borrado solo se dice que era uno.
    if (g === 'videos' && rutas.length === 1 && lista[0].que !== 'borrado') return [{ texto: t.elVideo, lugar }]
    if (typeof nombre !== 'string') return [{ texto: nombre(rutas.length), lugar }]
    if (g !== 'linea') return [{ texto: nombre, lugar }]
    const tocadas = escenas.filter((e) => ESCENA.test(e))
    const una = (e: string): Cosa => ({
      texto: t.escena(e),
      lugar: sitios?.escenas?.includes(e) ? { a: 'escena', escena: e } : undefined
    })
    return [
      { texto: nombre, lugar },
      ...(tocadas.length <= 2 ? tocadas.map(una) : [{ texto: t.escenas(tocadas.length), lugar }])
    ]
  })
}

export type Resumen = {
  cambio: Cosa[]
  borrado: Cosa[]
  /** Cuántos archivos más cambiaron y no se saben. */
  mas: number
  /** Quién más pudo tocar la carpeta. */
  avisos: string
}

/** `escenas`: las que nombró en ese turno el montaje (`timeline_acciones`). */
export function resumirCambios(c: CambiosTurno, escenas: string[] = [], sitios?: Sitios): Resumen {
  const t = textos('chat')
  const cambio = cosasDe(
    c.lista.filter((x) => x.que !== 'borrado'),
    escenas,
    sitios
  )
  const nombrado = new Set(cambio.map((x) => x.texto))
  return {
    cambio,
    // Una portada que pasó de PNG a JPG cambió, no se borró: la lista entera dice los dos archivos.
    borrado: cosasDe(
      c.lista.filter((x) => x.que === 'borrado'),
      []
    ).filter((x) => /^\d/.test(x.texto) || !nombrado.has(x.texto)),
    mas: c.mas ?? 0,
    avisos: [
      c.compartida && t.tambienOtroHilo,
      // La marca es también de lo que Hermit pudo escribir (`DEL_EDITOR`), así que no se da por hecho.
      c.hermit && t.pudoHermit,
      c.fondo && t.sigueEnMarcha
    ]
      .filter(Boolean)
      .join(' · ')
      .replace(/^./, (x) => x.toUpperCase())
  }
}

/** Qué pasa al pulsar una cosa. */
export function aDonde(l: Lugar): string {
  const t = textos('chat')
  if (l.a === 'escena') return t.verEscena(l.escena)
  if (l.a === 'editor') return t.abrirEditor
  return l.a === 'entrega' ? t.irEntrega : t.irEtapa(l.nombre)
}
