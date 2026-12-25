import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { mensaje } from '../../shared/errores.ts'
import { calcularPosiciones, subtitulosDeClips } from '../../shared/recortes.ts'
import { guardar } from '../disco.ts'
import { json } from '../http.ts'
import { rutaPython } from '../medios.ts'
import { BANDERAS } from '../requisitos.ts'
import { leerDocumento } from './proyecto.ts'
import { leerVoces, transcripcionesDe } from './voz.ts'

/**
 * «Auto» (`/api/recortes/subtitulos`): los subtítulos de lo que se dice, con `subtitular.py` para lo que aún no se oyó.
 * Este archivo nunca importa `server/recortes.ts`.
 */
export function subtitulosDelEditor({
  app,
  trabajaEnPieza
}: {
  app: string
  /** Si un agente trabaja en la carpeta de un archivo. */
  trabajaEnPieza: (ruta: string) => boolean
}) {
  const subtitular = join(app, 'skills', 'video-base', 'scripts', 'subtitular.py')

  async function autoSubtitulos(res: ServerResponse, proyecto: string): Promise<boolean> {
    if (trabajaEnPieza(proyecto))
      return (json(res, 409, { error: 'El hilo está editando el vídeo ahora mismo.' }), true)
    // «Auto» (Spec 15.E): lo que se dice en cada clip que se ve, en su segundo de salida de la línea guardada, con la
    // regla del export. Lo ya oído (`revision/transcripcion-clips.json`) no se vuelve a transcribir; las escenas con
    // voz generada van con su guion. Solo los clips que faltan pasan por `subtitular.py`, uno por uno.
    const { modo, clipsBase, doc } = await leerDocumento(proyecto)
    if (!clipsBase.some((c) => c.tipo !== 'imagen'))
      return (json(res, 404, { error: 'No encontré vídeo o clips para transcribir.' }), true)
    const voces =
      modo === 'clips'
        ? leerVoces(
            proyecto,
            clipsBase.map((c) => c.nombre)
          )
        : undefined
    const pos = calcularPosiciones(clipsBase, doc.clips, doc.orden)
    const enLinea = new Set(pos.eff.map((e) => e.c.fuente ?? e.c.nombre))
    const deLaLinea = clipsBase.filter((c) => enLinea.has(c.nombre))
    let { trans, faltan } = await transcripcionesDe(proyecto, deLaLinea, voces)
    let idioma: string | undefined
    if (faltan.length) {
      const revDir = join(proyecto, 'revision')
      mkdirSync(revDir, { recursive: true })
      const fuentesJson = join(revDir, 'subs-fuentes.json')
      guardar(fuentesJson, JSON.stringify(faltan.map((f) => ({ id: f.nombre, ruta: resolve(proyecto, f.ruta) }))))
      const python = rutaPython()
      const resSub = await new Promise<{ ok: true; idioma?: string } | { ok: false; error: string }>((resolveProc) => {
        const proc = spawn(python, [...BANDERAS, subtitular, '--en', proyecto, '--fuentes', fuentesJson], {
          cwd: app,
          windowsHide: true
        })
        let out = ''
        let err = ''
        proc.stdout?.on('data', (c) => {
          out += String(c)
        })
        proc.stderr?.on('data', (c) => {
          err += String(c)
        })
        proc.on('close', (code) => {
          if (code !== 0) {
            const msg =
              (err || out).trim().split(/\r?\n/).slice(-3).join(' ').slice(0, 320) ||
              `Error al transcribir (código ${code ?? -1})`
            return resolveProc({ ok: false, error: msg })
          }
          try {
            const parsed = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop() ?? '{}')
            resolveProc({ ok: true, idioma: typeof parsed.idioma === 'string' ? parsed.idioma : undefined })
          } catch (e) {
            resolveProc({ ok: false, error: `Respuesta inválida al transcribir: ${mensaje(e)}` })
          }
        })
        proc.on('error', (e) => resolveProc({ ok: false, error: String(e) }))
      })
      if (!resSub.ok) return (json(res, 500, { error: resSub.error }), true)
      idioma = resSub.idioma
      ;({ trans, faltan } = await transcripcionesDe(proyecto, deLaLinea, voces))
    }
    const subtitulos = subtitulosDeClips(pos, trans)
    if (!subtitulos.length) return (json(res, 422, { error: 'No se detectó voz audible para subtitular.' }), true)
    return (json(res, 200, { ok: true, ...(idioma ? { idioma } : {}), subtitulos }), true)
  }

  return { autoSubtitulos }
}
