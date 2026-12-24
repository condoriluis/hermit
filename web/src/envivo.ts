import type { VivoEstado, VivoSegmento } from '../../shared/types'
import { bajarArchivo } from './api.ts'

/** Lo de «En vivo» (`ClipsEnVivo.tsx`) que no dibuja nada: la transcripción que llega por partes y la cara que se sigue. */

/**
 * La transcripción con lo que acaba de llegar: `segmentos` reemplaza desde `desde` (el servidor puede corregir lo último).
 * Si falta algo en medio, se queda la misma lista.
 */
export function ponerTexto(
  texto: VivoSegmento[],
  { desde, segmentos }: { desde: number; segmentos: VivoSegmento[] }
): VivoSegmento[] {
  return desde > texto.length ? texto : [...texto.slice(0, desde), ...segmentos]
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
