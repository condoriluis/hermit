import type { VivoEstado, VivoSegmento } from '../../shared/types'
import { bajarArchivo } from './api.ts'
import type { Senales } from './senales.ts'

/** Lo de «En vivo» (`ClipsEnVivo.tsx`) que no dibuja nada: la transcripción que llega por partes y la cara que se sigue. */

/**
 * La transcripción con lo que acaba de llegar: `segmentos` reemplaza desde `desde` (el servidor puede corregir lo último).
 * Si falta algo en medio, o si todo eso ya estaba, se queda la misma lista, que no se vuelve a dibujar.
 */
export function ponerTexto(
  texto: VivoSegmento[],
  { desde, segmentos }: { desde: number; segmentos: VivoSegmento[] }
): VivoSegmento[] {
  if (desde > texto.length) return texto
  const yaEsta = segmentos.every((s, i) => {
    const t = texto[desde + i]
    return t && t.start === s.start && t.end === s.end && t.text === s.text
  })
  return yaEsta ? texto : [...texto.slice(0, desde), ...segmentos]
}

/** Lo que devuelve `GET /api/en-vivo`: el estado público más la transcripción entera. */
type VivoCompleto = VivoEstado & { texto: VivoSegmento[] }
type Frases = Senales['envivo-texto']

/** Lo que se espera para leer otra vez el estado si la lectura falló: un servidor que se reinicia no recibe una ráfaga. */
const OTRA_LECTURA = 5000

/**
 * El live que tiene el servidor y su transcripción, siempre al día. Los avisos del WebSocket llegan en orden, pero se
 * pierden mientras no hay conexión; el estado se lee por HTTP y puede cruzarse con ellos. Por eso:
 * - Se lee entero al abrir, al reconectar y cuando un aviso deja un hueco: una lectura a la vez, no una por aviso.
 * - Las frases que llegan mientras se lee se ven ya, y se ponen otra vez sobre lo leído.
 * - Si mientras tanto cambió el live, lo leído de otro no vale. Cerrarlo anula la lectura: después todo llega por avisos.
 */
export function seguirVivo(alVivo: (vivo: VivoEstado | null) => void, alTexto: (texto: VivoSegmento[]) => void) {
  /** El live que se sigue; `null`, no hay; `undefined`, aún no se sabe. */
  let id: string | null | undefined
  let texto: VivoSegmento[] = []
  /** La lectura en camino, con lo que llegó desde que se pidió. */
  let lectura: { frases: Frases[]; vivo?: VivoEstado; otroLive?: boolean } | undefined
  let reloj: ReturnType<typeof setTimeout> | undefined

  const poner = (nuevo: VivoSegmento[]) => {
    if (nuevo === texto) return
    texto = nuevo
    alTexto(texto)
  }
  const parar = () => {
    clearTimeout(reloj)
    reloj = undefined
    lectura = undefined
  }
  const masTarde = () => {
    reloj = setTimeout(leer, OTRA_LECTURA)
  }

  /** Lee el estado entero. Si había otra lectura en camino, su respuesta ya no cuenta: puede ser de antes de un corte. */
  async function leer() {
    parar()
    const esta: NonNullable<typeof lectura> = { frases: [] }
    lectura = esta
    let leido: VivoCompleto | null
    try {
      // Con `bajarArchivo`, que pide una vez: los reintentos los pone `masTarde`.
      leido = (JSON.parse(await bajarArchivo('/api/en-vivo', 'texto')) as { vivo: VivoCompleto | null }).vivo
    } catch {
      if (lectura === esta) {
        lectura = undefined
        masTarde()
      }
      return
    }
    if (lectura !== esta) return
    lectura = undefined
    const suyo = leido?.id ?? null
    if (esta.otroLive && suyo !== id) return masTarde()
    // Si es otro live, lo que había era del anterior.
    const base = id === undefined || suyo === id ? texto : []
    id = suyo
    let entero = ponerTexto(base, { desde: 0, segmentos: leido?.texto ?? [] })
    let hueco = false
    for (const frases of esta.frases) {
      hueco ||= frases.desde > entero.length
      entero = ponerTexto(entero, frases)
    }
    if (!leido) alVivo(null)
    else {
      const { texto: _, ...estado } = leido
      alVivo(esta.vivo?.id === suyo ? esta.vivo : estado)
    }
    poner(entero)
    if (hueco) masTarde()
  }

  return {
    leer,
    /** El estado del live, de un aviso o de conectarlo. No trae la transcripción: se queda la que hay si es el mismo. */
    vivo(vivo: VivoEstado | null) {
      const nuevo = vivo?.id ?? null
      if (!vivo) parar()
      if (lectura) {
        lectura.otroLive ||= nuevo !== id
        lectura.vivo = vivo ?? undefined
      }
      if (nuevo !== id && id !== undefined && texto.length) poner([])
      id = nuevo
      alVivo(vivo)
    },
    /** Frases nuevas, de un aviso. Si falta algo antes de ellas, se lee el estado, que ya las trae. */
    texto(frases: Frases) {
      lectura?.frases.push(frases)
      if (frases.desde <= texto.length) poner(ponerTexto(texto, frases))
      else if (!lectura && !reloj) void leer()
    },
    dejar: parar
  }
}

/**
 * Lo que se dice mientras no hay ninguna frase; con `cargando`, debajo de las líneas-hueso. Si los trozos se amontonan,
 * dice cuántos van de retraso: la espera se entiende, no parece rota.
 */
export function sinTexto(vivo: Pick<VivoEstado, 'estado' | 'voz' | 'vozPendientes'> | null): {
  cargando: boolean
  nota: string
} {
  if (!vivo) return { cargando: false, nota: 'La transcripción del directo aparece aquí.' }
  if (vivo.estado === 'conectando' || (vivo.voz && vivo.estado === 'en-vivo'))
    return {
      cargando: true,
      nota:
        vivo.vozPendientes && vivo.vozPendientes > 2
          ? `El transcriptor va con ${vivo.vozPendientes} trozos de retraso: la transcripción llega unos minutos detrás del directo.`
          : 'La primera frase tarda ~1 min: el audio se escucha en trozos de 20 s.'
    }
  return {
    cargando: false,
    nota:
      vivo.estado === 'terminado'
        ? 'El live terminó sin frases transcritas.'
        : 'Este live no trae voz transcribible: la grabación sigue.'
  }
}

let pidiendoCara = false

/**
 * Dónde va el reencuadre «quien habla» (0–1 del recorrido), o nada si no se pudo saber: se vuelve a preguntar en el
 * siguiente turno. Va con `bajarArchivo`, que pide una vez: `api()` reintenta 15 s y, preguntando cada 2,5 s, los pedidos
 * se amontonarían en un servidor que se reinicia. Por lo mismo, si el anterior sigue en camino no se manda otro; el
 * servidor mide una cara a la vez y a los demás les contesta el centro, que haría saltar la previa.
 */
export async function pedirCara(formato: 'vertical' | 'horizontal'): Promise<{ x: number; y: number } | undefined> {
  if (pidiendoCara) return
  pidiendoCara = true
  try {
    const d = JSON.parse(await bajarArchivo(`/api/en-vivo/cara?formato=${formato}`, 'texto')) as {
      x?: number
      y?: number
    } | null
    if (typeof d?.x === 'number') return { x: d.x, y: typeof d.y === 'number' ? d.y : 0.5 }
  } catch {
    // El live puede estar reiniciando el buffer, o el servidor caído.
  } finally {
    pidiendoCara = false
  }
}
