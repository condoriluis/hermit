import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { mensaje } from '../../shared/errores.ts'
import type { ServerPush } from '../../shared/types.ts'
import { rutaPython } from '../medios.ts'
import { BANDERAS } from '../requisitos.ts'
import { leerVoces } from './voz.ts'

/**
 * Regenerar una línea de la voz de un proyecto del Editor (`voz_tts.py linea`, Spec 15.D). No va a la vez que un export:
 * cada uno recibe el `has` del otro, y ninguno importa al otro. Este archivo nunca importa `server/recortes.ts`.
 */
export function vozDelEditor({
  vozTts,
  corriendo,
  trabajaEnPieza,
  avisar
}: {
  /** El `voz_tts.py` de las skills. */
  vozTts: string
  /** Los proyectos que se están exportando: mientras, su voz no se regenera. */
  corriendo: { has(proyecto: string): boolean }
  /** Si un agente trabaja en la carpeta de un archivo. */
  trabajaEnPieza: (ruta: string) => boolean
  avisar?: (msg: ServerPush) => void
}) {
  /** La línea de voz que se está regenerando, por proyecto, y cómo va. Una a la vez por proyecto. */
  const regenerando = new Map<string, { clip: string; indice: number; progreso: number; etapa: string }>()

  /**
   * Regenera la línea `indice` de la escena `clip` con `voz_tts.py linea`: solo su WAV, y el MP4 de la voz de esa
   * escena. Nunca mientras se exporta (el export lee esos archivos), con otra línea en curso o con un agente en la
   * carpeta: 409. Espera a que termine.
   */
  async function regenerarLinea(
    proyecto: string,
    clip: unknown,
    indice: unknown
  ): Promise<{ ok: true } | { error: string; status: number }> {
    if (corriendo.has(proyecto))
      return { error: 'Se está exportando el video: regenera la línea cuando termine.', status: 409 }
    if (regenerando.has(proyecto)) return { error: 'Ya se está regenerando una línea de este video.', status: 409 }
    if (trabajaEnPieza(join(proyecto, 'clips', 'x.mp4')))
      return { error: 'Un agente trabaja en su carpeta. Espera a que termine.', status: 409 }
    const nombre = typeof clip === 'string' ? clip : ''
    const lineas = leerVoces(proyecto, [nombre])?.escenas[nombre]
    if (!lineas) return { error: `La escena «${nombre}» no tiene voz generada.`, status: 404 }
    if (typeof indice !== 'number' || !Number.isInteger(indice) || !lineas[indice])
      return { error: `«${nombre}» no tiene la línea ${String(indice)}.`, status: 400 }
    if (!existsSync(vozTts)) return { error: 'No encuentro voz_tts.py en las skills.', status: 500 }
    const estado = { clip: nombre, indice, progreso: 0, etapa: 'Empezando' }
    regenerando.set(proyecto, estado)
    try {
      return await new Promise((listo) => {
        const proc = spawn(rutaPython(), [...BANDERAS, vozTts, 'linea', proyecto, nombre, String(indice)], {
          windowsHide: true
        })
        let cola = ''
        let buf = ''
        const leer = (t: unknown) => {
          const s = String(t)
          cola = (cola + s).slice(-2000)
          buf += s
          const lineasSalida = buf.split(/\r?\n/)
          buf = lineasSalida.pop() ?? ''
          for (const ln of lineasSalida) {
            const m = /^HERMIT_PROGRESO:\s*(\d{1,3})\|(.+)$/.exec(ln.trim())
            if (m) Object.assign(estado, { progreso: Math.min(100, Number(m[1])), etapa: m[2].trim() })
          }
        }
        proc.stdout?.on('data', leer)
        proc.stderr?.on('data', leer)
        proc.on('error', (e) => listo({ error: `No pude regenerar la línea: ${mensaje(e)}`, status: 500 }))
        proc.on('close', (codigo) => {
          if (codigo === 0) return listo({ ok: true })
          const ultima = cola
            .trim()
            .split(/\r?\n/)
            .filter((l) => !l.startsWith('HERMIT_PROGRESO'))
            .pop()
          listo({ error: ultima || `No pude regenerar la línea (código ${codigo ?? -1}).`, status: 500 })
        })
      })
    } finally {
      regenerando.delete(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
    }
  }

  return { regenerando, regenerarLinea }
}
