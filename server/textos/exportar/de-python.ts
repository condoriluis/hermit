import type { Dato, Dicho } from '../../../shared/errores.ts'
import type { Clave } from '../../../shared/textos/diccionarios.ts'
import { ErrorHttp } from '../../http.ts'
import { enIdioma } from '../index.ts'
import { es } from './es.ts'

/**
 * Lo que dicen los scripts de Python de `video-base` (`unir.py`, `voz_tts.py`, `subtitular.py`, `palabras.py`) sale
 * siempre en español: también lo leen el agente y el registro. Aquí se reconoce cada frase para decirla en el idioma de
 * la app; la que nadie conoce se enseña como llega.
 *
 * Y las frases de esta área en español, las diga quien las diga, para lo que lee el agente (`enEspanol`).
 */

type ClaveExportar = Clave<typeof es>

/** Las que llevan datos: cómo se reconocen. Un dato de solo cifras pasa a número si su frase pide uno (`numeros`). */
const CON_DATOS: [clave: ClaveExportar, patron: RegExp, numeros?: number[]][] = [
  ['midiendoClips', /^Midiendo clips (\d+)\/(\d+)$/, [0, 1]],
  ['generandoVoces', /^Generando voces (\d+)\/(\d+)$/, [0, 1]],
  ['analizandoClip', /^Analizando clip (\d+)\/(\d+)$/, [0, 1]],
  ['componiendoTramos', /^Componiendo y codificando (\d+) de (\d+) tramos$/, [0, 1]],
  ['vozFallo', /^Voz TTS: (.+) \(4 intentos; si es la cuota del día de AI Studio, mañana sale\)$/],
  ['escenaSinLinea', /^(.+?): no tiene la línea (-?\d+) \(tiene (\d+)\)\.$/, [1, 2]],
  ['escenaSinClip', /^(.+?): no está (.+)\.$/],
  ['personajeSinVoz', /^(.+?): «(.*)» no tiene voz en voces\/personajes\.json \(hay: (.*)\)\.$/],
  ['transcriboVoz', /^Transcribo (\d+:\d\d) de voz\.$/],
  ['transcriboVozEn', /^Transcribo (\d+:\d\d) de voz; en este equipo, unos (\d+) (s|min)\.$/, [1]],
  ['transcribiendo', /^Transcribiendo: (\d+) % \(faltan unos (\d+) (s|min)\)\.$/, [0, 1]],
  ['bajandoIngles', /^Bajo una sola vez lo que mide cuándo se dice cada palabra en inglés \((\d+) MB\)\.$/, [0]],
  ['sinPython', /^No encontré el Python de Hermit en (.+)$/]
]

/** Las que la persona lee corregidas: así las sigue diciendo Python, y así las lee el agente. */
const COMO_SIEMPRE: { [C in ClaveExportar]?: string } = {
  rearmandoVideo: 'Rearmando video',
  sinAudioQueTranscribir: 'No encontré vídeo o clips con audio para transcribir.',
  esperandoTurno: 'Esperando: otro vídeo está transcribiendo.'
}

/** Las que son siempre iguales: se reconocen por su texto en español. */
const FIJAS = new Map(
  (
    [
      'leyendoClips',
      'leyendoClipsYVoz',
      'preparandoMontaje',
      'preparandoTextos',
      'renderizandoTextos',
      'componiendo',
      'mezclandoAudio',
      'guardandoMp4',
      'completado',
      'audioNoSuena',
      'nadaSuena',
      'ffmpegParado',
      'generandoLinea',
      'armandoVoz',
      'lineaLista',
      'sinAudioQueTranscribir',
      'esperandoTurno',
      'inglesSinBajar',
      'videoSinSonido'
    ] as const
  ).map((clave) => [(COMO_SIEMPRE as Record<string, string>)[clave] ?? (es[clave] as string), clave as ClaveExportar])
)

/** Esa frase en español; `undefined` si no es de esta área. */
function enEs(clave: string | undefined, datos: readonly Dato[] = []): string | undefined {
  const [area, suya] = clave?.split('.') ?? []
  if (area !== 'exportar' || !Object.hasOwn(es, suya)) return undefined
  const frase = COMO_SIEMPRE[suya as ClaveExportar] ?? es[suya as ClaveExportar]
  return typeof frase === 'function' ? (frase as (...d: readonly Dato[]) => string)(...datos) : frase
}

/**
 * Qué dijo Python, para guardarlo al lado de su frase; nada si nadie la conoce. Solo cuenta si con esos datos sale la
 * misma frase, letra por letra: en español se ve lo que dijo, menos lo de `COMO_SIEMPRE`.
 */
export function dePython(frase: string): Dicho | undefined {
  const fija = FIJAS.get(frase)
  if (fija) return { clave: `exportar.${fija}` }
  for (const [suya, patron, numeros = []] of CON_DATOS) {
    const m = patron.exec(frase)
    if (!m) continue
    const clave = `exportar.${suya}`
    const datos = m.slice(1).map((d, i) => (numeros.includes(i) ? Number(d) : d))
    if (enEs(clave, datos) === frase) return { clave, datos }
  }
  return undefined
}

/** Un error con lo que dijo Python, en el idioma de la app si se conoce. */
export function errorDePython(status: number, frase: string): ErrorHttp {
  const dicho = dePython(frase)
  return new ErrorHttp(status, enIdioma(frase, dicho), dicho)
}

/** Lo que lee el agente está en español sea cual sea el idioma de la app. Lo que no es de esta área, como venga. */
export const enEspanol = (texto: string, { clave, datos }: Dicho = {}): string => enEs(clave, datos) ?? texto
