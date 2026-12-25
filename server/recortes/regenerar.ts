import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { type Dicho, mensaje } from '../../shared/errores.ts'
import type { ServerPush } from '../../shared/types.ts'
import { type ErrorHttp, falla } from '../http.ts'
import { rutaPython } from '../medios.ts'
import { BANDERAS } from '../requisitos.ts'
import { dePython, errorDePython } from '../textos/exportar/de-python.ts'
import { dicho } from '../textos/index.ts'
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
  /** La línea de voz que se está regenerando, por proyecto, y cómo va. Una a la vez. `clave` y `datos` dicen `etapa`. */
  const regenerando = new Map<string, Dicho & { clip: string; indice: number; progreso: number; etapa: string }>()

  /**
   * Regenera la línea `indice` de la escena `clip` con `voz_tts.py linea`: solo su WAV, y el MP4 de la voz de esa
   * escena. Nunca mientras se exporta (el export lee esos archivos), con otra línea en curso o con un agente en la
   * carpeta: 409. Espera a que termine.
   */
  async function regenerarLinea(proyecto: string, clip: unknown, indice: unknown): Promise<{ ok: true } | ErrorHttp> {
    if (corriendo.has(proyecto)) return falla(409, 'exportar', 'vozMientrasExporta')
    if (regenerando.has(proyecto)) return falla(409, 'exportar', 'yaSeRegenera')
    if (trabajaEnPieza(join(proyecto, 'clips', 'x.mp4'))) return falla(409, 'exportar', 'agenteEnSuCarpeta')
    const nombre = typeof clip === 'string' ? clip : ''
    const lineas = leerVoces(proyecto, [nombre])?.escenas[nombre]
    if (!lineas) return falla(404, 'exportar', 'escenaSinVoz', nombre)
    if (typeof indice !== 'number' || !Number.isInteger(indice) || !lineas[indice])
      return falla(400, 'exportar', 'sinEsaLinea', nombre, String(indice))
    if (!existsSync(vozTts)) return falla(500, 'exportar', 'sinVozTts')
    const { texto: etapa, ...suDicho } = dicho('exportar', 'empezandoLinea')
    const estado = { clip: nombre, indice, progreso: 0, etapa, ...suDicho }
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
            if (!m) continue
            const suya = m[2].trim()
            // `clave` y `datos` van siempre, aunque vacíos: así no se quedan los de la etapa de antes.
            const { clave, datos } = dePython(suya) ?? {}
            Object.assign(estado, { progreso: Math.min(100, Number(m[1])), etapa: suya, clave, datos })
          }
        }
        proc.stdout?.on('data', leer)
        proc.stderr?.on('data', leer)
        proc.on('error', (e) => listo(falla(500, 'exportar', 'lineaNoArranca', mensaje(e))))
        proc.on('close', (codigo) => {
          if (codigo === 0) return listo({ ok: true })
          const ultima = cola
            .trim()
            .split(/\r?\n/)
            .filter((l) => !l.startsWith('HERMIT_PROGRESO'))
            .pop()
          listo(ultima ? errorDePython(500, ultima) : falla(500, 'exportar', 'lineaNoSale', codigo ?? -1))
        })
      })
    } finally {
      regenerando.delete(proyecto)
      avisar?.({ type: 'recortes', proyecto, evento: 'timeline' })
    }
  }

  return { regenerando, regenerarLinea }
}
