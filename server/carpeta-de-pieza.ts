/**
 * El nombre de la carpeta de una pieza suelta, aparte para que lo usen las rutas de los hilos (`POST /api/sessions`) y
 * el proyecto vacío del Editor (`POST /api/recortes/nuevo`) sin cargar lo demás de esas rutas: solo imports ligeros.
 */
import { readdirSync } from 'node:fs'
import { dos } from '../shared/formato.ts'
import type { Card } from '../shared/types.ts'
import { mismaCwd } from './carpetas.ts'
import type { Sessions } from './sessions.ts'

/** Lo que se dice al pedir un video y no dice de qué va: no entra en el nombre de su carpeta. */
const RELLENO = new Set(
  'a al ayudame como con crea de del el en es esta este esto haz hazme hacer hola la las lo los me mi oye para por porfavor favor puedas puedes que quiero rapido se sobre su un una unos video videos y ya'.split(
    ' '
  )
)

/**
 * La carpeta de una pieza suelta (un video, un artículo), como las de un lote: unas palabras de su título
 * (`t-rex-naciendo`), sin enlaces ni duración, con el prefijo de la card delante; sin palabras que sirvan,
 * `video-1007-1530` (mes, día, hora y minuto). Si ese nombre ya lo usa una carpeta u otro hilo, aunque su carpeta aún no
 * exista, va `-2`, `-3`…
 */
export function carpetaDePieza(sessions: Sessions, card: Card, title: string): string {
  const palabras = title
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b\d+\s*(segundos?|minutos?)\b/gi, ' ')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !RELLENO.has(p))
  const d = new Date()
  const base = `${card.lote?.prefijo ?? ''}${palabras.slice(0, 4).join('-') || `video-${dos(d.getMonth() + 1)}${dos(d.getDate())}-${dos(d.getHours())}${dos(d.getMinutes())}`}`
  const usadas = new Set(
    [
      ...readdirSync(card.cwd),
      ...sessions.list().flatMap((s) => (mismaCwd(s.cwd, card.cwd) ? [s.carpeta ?? '', s.lote?.carpeta ?? ''] : []))
    ].map((u) => u.toLowerCase())
  )
  let nombre = base
  for (let k = 2; usadas.has(nombre); k++) nombre = `${base}-${k}`
  return nombre
}
