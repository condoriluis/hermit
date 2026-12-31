import type { Investigacion, PasoYT, VideoYT } from '../../shared/types.ts'

/** Lo que recibe una investigación de quien la lanza: por dónde avisa, dónde guarda y cómo se detiene. */
export interface Ctx {
  paso(tipo: PasoYT['tipo'], texto: string, detalle?: string): void
  avance(hecho: number, total: number, fase: string): void
  guardar(inv: Investigacion): void
  signal: AbortSignal
  llave: string
  /** La carpeta del canal (`trabajo/ideas/<id>`): ahí van las transcripciones, y en uno vertical las portadas. */
  carpeta: string
  /** Para comparar nichos (`nichos.ts`): la misma investigación, por encima. */
  ligera?: Ligera
}

/**
 * Medir por encima, para comparar varios nichos en minutos: pocas cuentas por búsqueda, la fecha de unos pocos videos de
 * cada nicho, y sin comentarios ni transcripciones. Lo que se lee es lo mismo, con el mismo ritmo y guardado igual: al
 * elegir un nicho, es su primera investigación.
 */
export interface Ligera {
  /** Las frases de cada nicho. La primera es la que también se busca en TikTok e Instagram. */
  grupos: string[][]
  /** Cuántas cuentas se abren de una búsqueda. */
  cuentas(termino: string): number
  /** De cuántos outliers de cada nicho se lee la fecha, si no la da la API. */
  fechas: number
  /** En vertical: buscar también en TikTok e Instagram. Sin él, solo en los Shorts de YouTube, que no piden cuenta. */
  otrasRedes?: boolean
}

/**
 * De qué outliers se lee la fecha uno a uno, cuando la API no la dio: los `tope` mejores. Al comparar nichos, los
 * mejores de cada uno: si no, uno solo se llevaría todas las lecturas.
 */
export function porFechar(outliers: VideoYT[], tope: number, ligera?: Ligera): VideoYT[] {
  const mejores = [...outliers].sort((a, b) => (b.x ?? 0) - (a.x ?? 0))
  const falta = (v: VideoYT) => v.leido === undefined
  if (!ligera) return mejores.filter(falta).slice(0, tope)
  return [
    ...new Set(
      ligera.grupos.flatMap((g) =>
        mejores
          .filter((v) => v.de.some((d) => g.includes(d)))
          .slice(0, ligera.fechas)
          .filter(falta)
      )
    )
  ]
}
