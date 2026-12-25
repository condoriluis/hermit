import type { IdiomaPieza } from '../shared/idioma.ts'
import type { VideoHecho } from '../shared/types.ts'
import type { Sessions } from './sessions.ts'

/**
 * El idioma con que se publica un video: el de la pieza, que se eligió al crear su hilo (`idioma` de `SessionMeta`), nunca
 * el de la app. Lo preguntan las redes y YouTube, al escribir los textos y al subir.
 */

/**
 * El de un video de `videosDe`, que ya dice de qué hilo es. Sin hilo (se borró, o el video se movió a otra carpeta) o con
 * uno que no lo eligió, español, como siempre.
 */
export const idiomaDeVideo = (sessions: Pick<Sessions, 'list'>, video?: Pick<VideoHecho, 'sessionId'>): IdiomaPieza =>
  sessions.list().find((m) => m.id === video?.sessionId)?.idioma ?? 'es-419'

/** Cómo se le pide al agente que escriba en ese idioma. */
// texto-fijo: lo lee el agente
export const EN_IDIOMA: Record<IdiomaPieza, string> = {
  'es-419': 'en español latino',
  en: 'en inglés de Estados Unidos'
}

/**
 * La línea que pide `campos`, lo de una respuesta que solo lee la persona, en el idioma de la app, y lo demás en el de la
 * pieza. Vacía si los dos son español, que se pide como siempre, o sin `app` (una solicitud de antes).
 */
// texto-fijo: lo lee el agente
export const lineaExplicaciones = (campos: string, pieza: IdiomaPieza, app?: IdiomaPieza): string =>
  !app || (app === 'es-419' && pieza === 'es-419')
    ? ''
    : `Solo lo lee la persona en la app, y va ${EN_IDIOMA[app]}: ${campos}. Lo demás va ${EN_IDIOMA[pieza]}.`
