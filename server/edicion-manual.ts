import { FUENTES } from '../shared/fuentes.ts'

/**
 * La edición a mano de un video (`public/edicion.json`, `POST /api/sessions/<id>/edicion` en `server/etapas.ts`): qué se
 * reconoce de lo que manda el Editor y qué no vale.
 */

/** Lo que `edicion.json` puede traer hoy (V8: subtítulos y la entrada de cada escena); lo que no se reconoce se descarta. */
type Edicion = {
  subtitulos?: {
    tamano?: number
    color?: string
    fuente?: string
    desplazaX?: number
    desplazaY?: number
    cajaColor?: string
    colores?: { activa?: string; resto?: string; inactiva?: string }
    frases?: {
      palabras: { t: string; s: number; e: number; clave?: boolean; caja?: boolean; icono?: string | null }[]
    }[]
  }
  escenas?: Record<string, { entrada?: 'desenfoque' | 'destello' | 'fundido' }>
}
const ENTRADAS = ['desenfoque', 'destello', 'fundido']
const FUENTES_IDS = new Set(FUENTES.map((f) => f.id))

export function edicionValida(v: unknown): Edicion | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const e = v as Record<string, unknown>
  const ed: Edicion = {}

  const s = e.subtitulos
  if (s !== undefined) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) return null
    const sub = s as Record<string, unknown>
    const out: NonNullable<Edicion['subtitulos']> = {}
    const num = (k: 'tamano' | 'desplazaX' | 'desplazaY', min: number, max: number) => {
      const n = sub[k]
      if (n === undefined) return true
      if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return false
      out[k] = n
      return true
    }
    if (sub.color !== undefined) {
      if (typeof sub.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(sub.color)) return null
      out.color = sub.color
    }
    if (sub.fuente !== undefined) {
      // «mono» era el id viejo de la monoespaciada antes del registro global: se acepta y se traduce.
      const fuente = sub.fuente === 'mono' ? 'jbmono' : sub.fuente
      if (typeof fuente !== 'string' || !FUENTES_IDS.has(fuente)) return null
      out.fuente = fuente
    }
    if (sub.cajaColor !== undefined) {
      if (typeof sub.cajaColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(sub.cajaColor)) return null
      out.cajaColor = sub.cajaColor
    }
    if (sub.colores !== undefined) {
      // Los tres estados del karaoke (activa / resto / inactiva) que pinta el estilo de motor (p. ej. stickman):
      // cada uno es un #rrggbb; el que no viene, el estilo lo resuelve con el suyo.
      if (!sub.colores || typeof sub.colores !== 'object' || Array.isArray(sub.colores)) return null
      const c = sub.colores as Record<string, unknown>
      const cols: { activa?: string; resto?: string; inactiva?: string } = {}
      for (const k of ['activa', 'resto', 'inactiva'] as const) {
        const v = c[k]
        if (v === undefined) continue
        if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) return null
        cols[k] = v
      }
      if (Object.keys(cols).length) out.colores = cols
    }
    if (sub.frases !== undefined) {
      if (!Array.isArray(sub.frases) || sub.frases.length > 500) return null
      const frases = sub.frases.map((fr) => {
        const palabras = (fr as { palabras?: unknown })?.palabras
        if (!Array.isArray(palabras) || !palabras.length || palabras.length > 60) return null
        return {
          palabras: palabras.map((w) => {
            const p = w as Record<string, unknown>
            if (typeof p.t !== 'string' || p.t.length > 200) return null
            if (
              typeof p.s !== 'number' ||
              typeof p.e !== 'number' ||
              !Number.isFinite(p.s) ||
              !Number.isFinite(p.e) ||
              p.s < 0 ||
              p.e <= p.s
            )
              return null
            return {
              t: p.t,
              s: p.s,
              e: p.e,
              ...(p.clave ? { clave: true } : {}),
              ...(p.caja ? { caja: true } : {}),
              ...(p.icono !== undefined && p.icono !== null ? { icono: String(p.icono).slice(0, 200) } : {})
            }
          })
        }
      })
      if (frases.some((fr) => !fr || fr.palabras.some((p) => !p))) return null
      out.frases = frases as NonNullable<typeof out.frases>
    }
    if (!num('tamano', 20, 200) || !num('desplazaX', -600, 600) || !num('desplazaY', -600, 600)) return null
    ed.subtitulos = out
  }

  const esc = e.escenas
  if (esc !== undefined) {
    if (!esc || typeof esc !== 'object' || Array.isArray(esc)) return null
    const escenas: NonNullable<Edicion['escenas']> = {}
    for (const [id, valor] of Object.entries(esc).slice(0, 300)) {
      if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null
      const entrada = (valor as Record<string, unknown>).entrada
      if (entrada !== undefined && !ENTRADAS.includes(String(entrada))) return null
      if (entrada !== undefined) escenas[id] = { entrada: entrada as 'desenfoque' | 'destello' | 'fundido' }
    }
    ed.escenas = escenas
  }

  return ed
}
