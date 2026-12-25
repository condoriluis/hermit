import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { ContextoEstudio } from '../../shared/contexto-estudio'
import type { SeleccionEditor } from '../../shared/editor-clips'
import { mmss } from '../../shared/formato'
import type { LineaDeVoz, ResultadoPosiciones } from '../../shared/recortes'
import type { NombreIcono } from './Iconos'
import type { AudioClip, Clip, TextoClip } from './LineaDeTiempo'
import { textos } from './textos/index.ts'

/**
 * Lo que el usuario tiene delante en el estudio, fuera del estado de React. `Estudio` pone la fase y la etapa; `Editor`,
 * la vista, el segundo, la escena y lo elegido. Cada uno deja una función que solo se llama al mandar un mensaje
 * (`mandar.ts`): mover el cabezal o reproducir no avisa a nadie ni dibuja nada en el chat.
 *
 * Lo elegido va además en una etiqueta encima del campo (`Referencia.tsx`), que sí se dibuja, pero solo al elegir otra
 * cosa: lo que el usuario eligió para pedir un cambio (`ponerReferencia`: un elemento, una escena, un tramo), que se
 * queda hasta que se manda; y si no hay, lo elegido en el Editor (`etiquetar`). Las dos salen de los mismos datos que se
 * mandan.
 */

export type Elegido = NonNullable<ContextoEstudio['elegido']>
export type EscenaDelContexto = NonNullable<ContextoEstudio['escena']>

/** Lo que cada parte del estudio sabe decir y, si edita algo, cómo guardarlo antes de mandar. */
export type ParteDelEstudio = {
  leer(): ContextoEstudio
  /** Guarda lo que quede sin guardar. `false` si no se pudo. */
  guardar?(): Promise<boolean>
}

/** Quien enseña la referencia o la etiqueta de un hilo. Lo demás no avisa a nadie. */
const oyentes = new Set<() => void>()
const oir = (f: () => void) => {
  oyentes.add(f)
  return () => void oyentes.delete(f)
}
const avisar = () => {
  for (const f of [...oyentes]) f()
}

const partes = new Map<string, Set<() => ParteDelEstudio>>()

/** Deja una parte del estudio de un hilo. Devuelve cómo quitarla. */
export function registrarParte(sessionId: string, parte: () => ParteDelEstudio): () => void {
  const suyas = partes.get(sessionId) ?? new Set()
  partes.set(sessionId, suyas.add(parte))
  return () => {
    suyas.delete(parte)
    if (!suyas.size && partes.get(sessionId) === suyas) partes.delete(sessionId)
  }
}

/** Lo mismo desde un componente: siempre con lo de su último dibujo, sin volver a registrarse. */
export function useParteDelEstudio(sessionId: string, parte: ParteDelEstudio) {
  const ahora = useRef(parte)
  ahora.current = parte
  useEffect(() => registrarParte(sessionId, () => ahora.current), [sessionId])
}

/** Lo que hay delante en este momento. `undefined` si el hilo no se ve en el estudio. */
export function leerContexto(sessionId: string): ContextoEstudio | undefined {
  const suyas = partes.get(sessionId)
  if (!suyas) return undefined
  return Object.assign({}, ...[...suyas].map((parte) => parte().leer()))
}

/** Guarda lo editado a mano que aún no se ha guardado. `false` si algo no se pudo. */
export async function guardarPendiente(sessionId: string): Promise<boolean> {
  const suyas = [...(partes.get(sessionId) ?? [])]
  return (await Promise.all(suyas.map((parte) => parte().guardar?.() ?? true))).every(Boolean)
}

/** Lo elegido en el video para pedir un cambio, con los datos que lee el agente. Uno por hilo: elegir otro lo cambia. */
export type Referencia = {
  /** Lo que se lee en la etiqueta. */
  nombre: string
  elegido: Extract<Elegido, { tipo: 'elemento' | 'escena' | 'tramo' }>
}

const referencias = new Map<string, Referencia>()

export function ponerReferencia(sessionId: string, r?: Referencia) {
  if (r) referencias.set(sessionId, r)
  else if (!referencias.delete(sessionId)) return
  avisar()
}
export const referenciaDe = (sessionId: string) => referencias.get(sessionId)
export const useReferencia = (sessionId: string) => useSyncExternalStore(oir, () => referencias.get(sessionId))

/** Lo elegido en el Editor, como se ve en el chat. */
export type Etiqueta = { tipo: Elegido['tipo']; nombre: string; quitar(): void }

const etiquetas = new Map<string, Etiqueta>()

export function etiquetar(sessionId: string, e?: Etiqueta) {
  if (e) etiquetas.set(sessionId, e)
  else if (!etiquetas.delete(sessionId)) return
  avisar()
}
export const useEtiqueta = (sessionId: string) => useSyncExternalStore(oir, () => etiquetas.get(sessionId))

/** El Editor de un hilo: las escenas de su línea de tiempo y cómo abrirlo, en una de ellas si se dice. */
export type EditorAbrible = { escenas: readonly string[]; abrir(escena?: string): void }

const editores = new Map<string, EditorAbrible>()

/** Deja dicho que el Editor de un hilo se puede abrir. Devuelve cómo quitarlo: sin él, nada lleva a su línea de tiempo. */
export function ponerEditor(sessionId: string, e: EditorAbrible): () => void {
  editores.set(sessionId, e)
  avisar()
  return () => {
    if (editores.get(sessionId) !== e) return
    editores.delete(sessionId)
    avisar()
  }
}
export const escenasDelEditor = (sessionId: string) => editores.get(sessionId)?.escenas
export const useEscenasDelEditor = (sessionId: string) => useSyncExternalStore(oir, () => escenasDelEditor(sessionId))
export const abrirEnEditor = (sessionId: string, escena?: string) => editores.get(sessionId)?.abrir(escena)

/**
 * Los hilos cuyo chat tiene el teclado: lo último que se tocó fue el chat, aunque el foco ya no esté en ninguna parte
 * (el botón de mandar se apaga al pulsarlo, y su foco se pierde). `Estudio` lo anota; con él, las teclas no son del
 * Editor, que está debajo: un Supr borraría el clip del que se está hablando.
 */
const conTeclado = new Set<string>()
export const darTeclado = (sessionId: string, alChat: boolean) =>
  void (alChat ? conTeclado.add(sessionId) : conTeclado.delete(sessionId))
export const tecladoEnElChat = (sessionId: string) => conTeclado.has(sessionId)

/** Segundos con tres decimales: los de más son ruido del cálculo. */
export const seg = (t: number) => (Number.isFinite(t) ? Math.round(t * 1000) / 1000 : 0)

/** La escena de un segundo, si cae en una. */
export function escenaEn(escenas: EscenaDelContexto[], t: number): EscenaDelContexto | undefined {
  const e = escenas.findLast((x) => x.desde <= t + 0.001)
  return e && t <= e.hasta + 0.05 ? e : undefined
}

/** Lo que el Editor enseña en su línea de tiempo: los bloques, en su orden, y lo que va encima o debajo de ellos. */
export type LineaDelEditor = {
  bloques?: Pick<ResultadoPosiciones, 'eff' | 'S'>
  audios: AudioClip[]
  capas: TextoClip[]
  voz: LineaDeVoz[]
  /** Los subtítulos del estilo se editan en su propio panel. */
  subtitulosPropios?: boolean
}

/** Los bloques de los clips como escenas. Un clip partido son varios bloques con el mismo `clipId`, el que pide el MCP. */
export const escenasDeClips = (eff: ResultadoPosiciones['eff'], bloques: Clip[]): EscenaDelContexto[] =>
  bloques.map((b, i) => ({
    n: i + 1,
    clipId: eff[i].c.nombre,
    nombre: b.nombre,
    desde: seg(b.desde),
    hasta: seg(b.hasta)
  }))

/** Lo elegido en el Editor, con sus segundos en el video y, si es un clip, en su archivo. */
export function elegidoEnEditor(s: SeleccionEditor, l: LineaDelEditor): Elegido | undefined {
  if (!s) return undefined
  const { eff, S } = l.bloques ?? { eff: [], S: [] }
  switch (s.tipo) {
    case 'clip': {
      const i = eff.findIndex((e) => e.id === s.id)
      if (i < 0) return undefined
      const e = eff[i]
      const clipId = e.c.nombre
      const mas = new Set(s.extra?.map((id) => eff.find((x) => x.id === id)?.c.nombre).filter((id) => id !== undefined))
      mas.delete(clipId)
      // Un cuadro congelado y una foto no tienen un tramo de archivo que cortar.
      const fuente = e.congelarEn === undefined && e.c.tipo !== 'imagen' && e.segs.length > 0
      return {
        tipo: 'clip',
        clipId,
        archivo: e.c.ruta,
        desde: seg(S[i]),
        hasta: seg(S[i] + e.d),
        ...(fuente ? { fuenteDesde: seg(e.segs[0][0]), fuenteHasta: seg(e.segs[e.segs.length - 1][1]) } : {}),
        ...(mas.size ? { mas: [...mas] } : {})
      }
    }
    case 'union': {
      const [a, b] = [eff[s.index], eff[s.index + 1]]
      if (!a || !b) return undefined
      return { tipo: 'union', entre: [a.c.nombre, b.c.nombre], t: seg(S[s.index + 1]) }
    }
    case 'audio': {
      const a = l.audios.find((x) => x.id === s.id)
      if (!a) return undefined
      return { tipo: 'audio', id: a.id, archivo: a.src, texto: a.nombre, desde: seg(a.desde), hasta: seg(a.hasta) }
    }
    case 'voz': {
      const v = l.voz.find((x) => x.clip === s.clip && x.indice === s.indice)
      if (!v) return undefined
      const desde = seg(v.tramos[0]?.en ?? S[eff.findIndex((e) => e.c.nombre === v.clip)] ?? 0)
      return {
        tipo: 'elemento',
        // texto-fijo: lo lee el agente, con `lugar`
        que: 'línea de voz',
        texto: v.texto,
        lugar: `línea ${v.indice + 1} del clip ${v.clip}`,
        t: desde,
        ...(v.tramos.length ? { desde, hasta: seg(v.tramos[v.tramos.length - 1].fin) } : {})
      }
    }
    default: {
      const c = l.capas.find((x) => x.tipo === s.tipo && x.id === s.id)
      if (!c) return undefined
      const fija = c.fija && !(c.tipo === 'sub' && l.subtitulosPropios)
      return {
        tipo: c.tipo,
        id: c.id,
        texto: c.texto,
        desde: seg(c.desde),
        hasta: seg(c.hasta),
        ...(fija ? { editable: false } : {})
      }
    }
  }
}

/** El icono de lo elegido, en la etiqueta y en el globo. */
// texto-fijo: nombres de iconos
export const ICONO_ELEGIDO: Record<Elegido['tipo'], NombreIcono> = {
  clip: 'claqueta',
  union: 'transicion',
  audio: 'musica',
  texto: 'texto',
  imagen: 'imagen',
  efecto: 'destello',
  sub: 'subtitulos',
  escena: 'escena',
  elemento: 'mira',
  tramo: 'tramo'
}

/** Lo que es un elemento va en el mensaje con su palabra en español, que lee el agente. Aquí, cómo se le dice a la persona. */
// texto-fijo: claves del diccionario
const QUE: Record<string, keyof ReturnType<typeof textos<'composer'>>['elegido']['que']> = {
  texto: 'texto',
  imagen: 'imagen',
  video: 'video',
  '3D': 'tresD',
  dibujo: 'dibujo',
  forma: 'forma',
  elemento: 'elemento',
  'línea de voz': 'lineaDeVoz'
}

/** Lo elegido en pocas palabras, sin sus segundos: así la etiqueta no cambia al recortarlo o moverlo. */
export function nombreElegido(e: Elegido): string {
  const t = textos('composer').elegido
  const citar = (nombre: string, texto?: string) => (texto?.trim() ? t.conTexto(nombre, texto.trim()) : nombre)
  switch (e.tipo) {
    case 'clip':
      return t.clip(e.clipId, e.mas?.length ?? 0)
    case 'union':
      return t.union(e.entre[0], e.entre[1])
    case 'escena':
      return t.escena(e.n)
    case 'elemento': {
      const que = Object.hasOwn(QUE, e.que) ? t.que[QUE[e.que]] : `${e.que.charAt(0).toUpperCase()}${e.que.slice(1)}`
      return citar(que, e.texto)
    }
    case 'tramo':
      return t.tramo
    default:
      return citar(t.capas[e.tipo], e.texto)
  }
}

/** De qué hablaba un mensaje ya mandado, para su globo: «Escena 3 · 0:10». Sin nada elegido, la escena que se veía. */
export function etiquetaDe(ctx?: ContextoEstudio): { icono: NombreIcono; texto: string } | undefined {
  const e: Elegido | undefined = ctx?.elegido ?? (ctx?.escena && { tipo: 'escena', ...ctx.escena })
  if (!e) return undefined
  const inicio = mmss('desde' in e && e.desde !== undefined ? e.desde : 't' in e ? e.t : 0)
  const cuando = e.tipo === 'tramo' ? `${inicio} – ${mmss(e.hasta)}` : inicio
  return { icono: ICONO_ELEGIDO[e.tipo], texto: `${nombreElegido(e)} · ${cuando}` }
}
