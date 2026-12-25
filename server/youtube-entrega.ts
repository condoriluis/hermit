import type { AgentEvent } from '../shared/types.ts'

/**
 * Los rótulos de una entrega, en español y en inglés. Valen los dos siempre, en cualquier idioma de la app y de la pieza, y
 * mezclados: un agente escribe cualquiera. Cada dato se busca primero en español, así que lo que ya se leía no cambia.
 */
interface Rotulos {
  /** El de cada sección (`## Título`), dentro de su línea. */
  titulo: string
  alternativas: string
  descripcion: string
  miniatura: string
  /** Los de una línea (`Título: …`). En el del título, los grupos 1 y 2 dicen si es el de YouTube o el recomendado. */
  lineaTitulo: RegExp
  lineaDescripcion: RegExp
  lineaMiniatura: RegExp
}
const ES: Rotulos = {
  titulo: 't[ií]tulos?',
  alternativas: 'alternativas',
  descripcion: 'descripci[oó]n',
  miniatura: 'miniatura',
  lineaTitulo:
    /^\s*(?:[-*]\s+)?(?:\*\*)?()T[ií]tulo( (?:recomendado|propuesto|para YouTube|de YouTube))?(?:\s*\([^\n)]*\))?(?:\*\*)?\s*:(?:\*\*)?\s*(.+)$/gim,
  lineaDescripcion:
    /^\s*(?:[-*]\s+)?\*\*(?:Primera l[ií]nea de la )?[Dd]escripci[oó]n[^:\n]*:\*\*\s*([\s\S]*?)(?=\n\s*[-*] \*\*|\n#{1,6} |$(?![\s\S]))/m,
  lineaMiniatura:
    /^\s*(?:[-*]\s+)?(?:\*\*)?[Mm]iniatura(?: recomendada)?(?:\*\*)?\s*:(?:\*\*)?\s*([\s\S]*?)(?=\n\s*[-*] \*\*|\n#{1,6} |$(?![\s\S]))/gm
}
// En inglés, palabras enteras: «Subtitles» no es un título.
const EN: Rotulos = {
  titulo: '\\btitles?\\b',
  alternativas: '\\balternat(?:iv)?es?\\b',
  descripcion: '\\bdescription\\b',
  miniatura: '\\bthumbnail\\b',
  lineaTitulo:
    /^\s*(?:[-*]\s+)?(?:\*\*)?((?:(?:recommended|proposed|suggested|YouTube) )*)title( (?:for|on) YouTube)?(?:\s*\([^\n)]*\))?(?:\*\*)?\s*:(?:\*\*)?\s*(.+)$/gim,
  lineaDescripcion:
    /^\s*(?:[-*]\s+)?\*\*(?:First line of the )?(?:YouTube )?[Dd]escription[^:\n]*:\*\*\s*([\s\S]*?)(?=\n\s*[-*] \*\*|\n#{1,6} |$(?![\s\S]))/m,
  lineaMiniatura:
    /^\s*(?:[-*]\s+)?(?:\*\*)?(?:(?:Recommended|YouTube) )?[Tt]humbnail(?:\*\*)?\s*:(?:\*\*)?\s*([\s\S]*?)(?=\n\s*[-*] \*\*|\n#{1,6} |$(?![\s\S]))/gm
}
/** Un mensaje con el título en inglés: solo si es un rótulo, porque «title» sale en cualquier charla sobre un video. */
const TITULO_EN = /^#{1,6}[^\n]*\btitles?\b/im

/** Recupera entregas editoriales de archivos y mensajes, sin confundirlas con los rótulos del montaje. */
export function textosDeEntrega(events: AgentEvent[]): string[] {
  const mensajes = new Map<string, string>()
  for (const e of events) if (e.t === 'text' && !e.parent) mensajes.set(e.id, (mensajes.get(e.id) ?? '') + e.delta)
  return [...mensajes.values()]
    .filter((s) => /t[ií]tulo|miniatura|thumbnail/i.test(s) || TITULO_EN.test(s) || s.search(EN.lineaTitulo) >= 0)
    .slice(-15)
}

export function leerEntrega(texto: string) {
  const seccion = (patron: string) =>
    new RegExp(`^#{1,6}[^\\n]*${patron}[^\\n]*\\n([\\s\\S]*?)(?=^#{1,6} |$(?![\\s\\S]))`, 'im')
      .exec(texto)?.[1]
      ?.trim() ?? ''
  const limpio = (s: string) => {
    const citado = /^(?:«([^»]+)»|“([^”]+)”|"([^"\n]+)"|\*\*([^*\n]+)\*\*)/.exec(s.trim())
    return (
      citado?.slice(1).find(Boolean) ??
      s
        .replace(/\*\*/g, '')
        .replace(/^[>\s]+/, '')
        .trim()
    ).trim()
  }
  /** Lo primero que se encuentre: en español y, si no, en inglés. */
  const enCual = (leer: (r: Rotulos) => string) => leer(ES) || leer(EN)
  const titulos = enCual((r) => seccion(r.titulo))
  const titulo = enCual((r) => {
    const inline = [...texto.matchAll(r.lineaTitulo)]
      .sort((a, b) => Number(!!(b[1] || b[2])) - Number(!!(a[1] || a[2])))
      .map((m) => limpio(m[3]))
      .find((s) => s && [...s].length <= 100)
    const primera = seccion(r.titulo)
      .split('\n')
      .find((s) => s.trim())
    return inline ?? limpio((primera ?? '').replace(/^\d+[.)]\s+/, ''))
  })
  const alternativas = [
    ...`${titulos}\n${enCual((r) => seccion(r.alternativas))}`.matchAll(
      /^\d+[.)]\s+(\*\*[^*\n]+\*\*|«[^»]+»|“[^”]+”)/gm
    )
  ]
    .map((m) => limpio(m[1]))
    .filter((s) => s !== titulo && [...s].length <= 100)
    .slice(0, 4)
  const descripcion = enCual((r) => seccion(r.descripcion) || r.lineaDescripcion.exec(texto)?.[1]?.trim() || '')
  const miniatura = enCual(
    (r) => seccion(r.miniatura) || [...texto.matchAll(r.lineaMiniatura)].at(-1)?.[1]?.trim() || ''
  )
  return {
    titulo: titulo && [...titulo].length <= 100 ? titulo : '',
    alternativas,
    descripcion,
    miniatura: miniatura.slice(0, 12_000)
  }
}
