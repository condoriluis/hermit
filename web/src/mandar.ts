import { api } from './api'
import { mensaje as porQue } from '../../shared/errores.ts'
import { guardarPendiente, leerContexto, ponerReferencia, referenciaDe } from './contexto-estudio'
import { toast } from './Toast'

/**
 * Lo único que le escribe al agente de un hilo (`/send`; lo vigila un test). Al llamarlo lee lo que el usuario tiene
 * delante (`contexto-estudio.ts`), guarda lo que haya editado sin guardar, para que el agente abra el mismo video que él
 * ve, y entonces manda. Fuera del estudio no hay ni una cosa ni la otra: sale el mensaje solo.
 *
 * Nada se pierde: si algo falla, lanza, y el texto y la referencia siguen donde estaban. La referencia se quita cuando el
 * mensaje ya salió, y solo si sigue siendo la misma: la que se eligió mientras tanto es para el siguiente.
 */
type Mensaje = { text: string; images?: string[]; steer?: boolean; permitirEspera?: boolean }

/**
 * Qué pasa con lo elegido:
 * - `va`: lo que escribe el usuario habla de ello; al salir, la referencia se quita.
 * - `queda`: un botón que contesta al agente lo lleva, pero la referencia era para lo que se está escribiendo, y sigue.
 * - `fuera`: lo que se pide es del video entero («Hazlo más corto»), no de lo elegido.
 */
type ConLoElegido = 'va' | 'queda' | 'fuera'

/** Los que van en camino de cada hilo, por lo que dicen. */
const enCamino = new Map<string, Map<string, Promise<unknown>>>()

/** Dos clics seguidos mandan uno; dos mensajes distintos salen los dos, en su orden. */
export function mandar(sessionId: string, mensaje: Mensaje, conLoElegido: ConLoElegido = 'va'): Promise<unknown> {
  // Todo se lee ahora: si el usuario cambia de hilo o elige otra cosa mientras se guarda, el mensaje habla de lo de antes.
  const referencia = conLoElegido === 'fuera' ? undefined : referenciaDe(sessionId)
  const contexto = leerContexto(sessionId)
  const elegido = conLoElegido === 'fuera' ? undefined : (referencia?.elegido ?? contexto?.elegido)
  const estudio = contexto || elegido ? { ...contexto, elegido } : undefined

  const suyos = enCamino.get(sessionId) ?? new Map<string, Promise<unknown>>()
  const clave = JSON.stringify([mensaje, elegido])
  const mismo = suyos.get(clave)
  if (mismo) return mismo

  const anteriores = [...suyos.values()]
  const guardado = guardarPendiente(sessionId)
  const envio = (async () => {
    const [bien] = await Promise.all([guardado, Promise.allSettled(anteriores)])
    if (!bien)
      throw new Error('No pude guardar lo que editaste en el video, así que no mandé el mensaje. Inténtalo otra vez.')
    const respuesta = await api(`/api/sessions/${sessionId}/send`, { ...mensaje, estudio })
    if (conLoElegido === 'va' && referencia && referenciaDe(sessionId) === referencia) ponerReferencia(sessionId)
    return respuesta
  })()
    .catch((e) => {
      // Quien lo mandó dice el error en su sitio; si ya se cambió de hilo, no hay dónde verlo.
      if (contexto && !leerContexto(sessionId) && porQue(e))
        toast.error(`No salió tu mensaje: «${mensaje.text.slice(0, 60)}»`, {
          descripcion: `${porQue(e)} Vuelve a su hilo para mandarlo otra vez.`,
          duracion: 0
        })
      throw e
    })
    .finally(() => {
      suyos.delete(clave)
      if (!suyos.size) enCamino.delete(sessionId)
    })
  suyos.set(clave, envio)
  enCamino.set(sessionId, suyos)
  return envio
}
