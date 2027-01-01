import { plural } from '../../../shared/textos/diccionarios.ts'

export const es = {
  // server/sessions.ts (`CLAVES_TURNO`)
  caida: 'el servidor se cerró a mitad del turno.',
  // deshacer-turno.ts: por qué no se puede, visto al acabar el turno (`MOTIVOS`)
  turnoOtros: 'Este turno cambió algo más que la edición del video, y eso no se puede deshacer.',
  turnoPersona: 'También guardaste cambios tuyos durante este turno, y deshacerlo se los llevaría.',
  turnoCompartida: 'Otro hilo trabajó en esta carpeta durante el turno, y deshacerlo se llevaría lo suyo.',
  turnoHermit: 'Durante el turno se renderizaba, exportaba o subtitulaba un video de esta carpeta.',
  turnoFondo: 'El agente dejó algo trabajando en segundo plano, que pudo seguir cambiando el video.',
  turnoSinCopia: 'No se pudo leer cómo estaba la edición del video en este turno.',
  turnoNada: 'La edición del video quedó como estaba: no hay nada que deshacer.',
  // deshacer-turno.ts: por qué no se puede, visto al pedirlo (`MOTIVOS`)
  turnoTrabajando: 'El agente está trabajando. Espera a que termine.',
  turnoMirando: 'Aún se está mirando qué cambió en este turno. Prueba otra vez en un momento.',
  turnoEnFondo: 'El agente sigue trabajando en segundo plano. Espera a que termine.',
  turnoOtroHilo: 'Otro hilo está trabajando en esta carpeta. Espera a que termine.',
  turnoEscribiendo: 'Se está renderizando, exportando o subtitulando un video de esta carpeta. Espera a que termine.',
  turnoNoUltimo: 'Solo se puede deshacer el último turno.',
  turnoOlvidado: 'Hermit se reinició después de este turno y ya no guarda cómo estaba el video antes.',
  turnoCarpeta: 'Este hilo ya trabaja en otra carpeta.',
  turnoDeshecho: 'Este turno ya está deshecho.',
  turnoSinDeshacer: 'Este turno no está deshecho.',
  turnoCambio: 'La edición del video cambió después, y seguir se llevaría esos cambios.',
  turnoSinLeer: 'No se pudo leer la edición del video, y no se tocó nada.',
  // deshacer-turno.ts: al escribir
  turnoAMedias: (rutas: readonly string[], error: string) =>
    `No se pudo escribir la edición del video, y ${rutas.join(' y ')} ${plural(rutas.length, 'quedó', 'quedaron')} a medias: ${error}`,
  turnoSinEscribir: (error: string) => `No se pudo escribir la edición del video, y quedó como estaba: ${error}`,
  turnoSobra: (carpeta: string) => `Lo que sobraba no se pudo mandar a la Papelera: se quedó en ${carpeta}.`,
  turnoSinApuntar: (error: string) => `El cambio está hecho, pero no se pudo anotar en el historial del video: ${error}`
}
