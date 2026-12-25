/**
 * Las ondas de los audios del Editor de clips, una vez por página: las comparten todos los bloques de la línea de tiempo
 * (`OndaClip` en `LineaDeTiempo.tsx`), así que acercar, alejar o desplazar no las vuelve a pedir. La URL de una onda no
 * dice de qué versión del archivo es: cuando un audio pudo cambiar en el disco, el Editor llama a `revisarOndas` y se
 * piden otra vez las que se ven y, al volver a verse, las demás. Mientras llega la nueva se ve la de antes.
 */
import { useEffect, useState } from 'react'
import { bajarArchivo, ErrorApi } from './api'
import type { Onda } from './onda-clip'

/** Cuántos picos se guardan de audios que ya no se ven: unas 5 horas, a 50 por segundo. Lo que se ve no se suelta. */
export const MAX_PICOS = 1_000_000

type Guardada = {
  onda?: Onda
  /** Cuántos picos tiene `onda`. */
  picos: number
  /** La revisión en que se pidió la última vez; `undefined` si falló. */
  revision?: number
  pidiendo: boolean
  oyentes: Set<() => void>
}
/** Por su URL; la que se dejó de ver hace más, primero. */
const ondas = new Map<string, Guardada>()
let revision = 0
let avisada = false

/** Pide la onda si falta o es de una revisión anterior; de una en una por audio. */
async function pedir(src: string, g: Guardada): Promise<void> {
  if (g.pidiendo || g.revision === revision) return
  g.pidiendo = true
  const pedida = revision
  try {
    const onda = await bajarArchivo<Onda>(src, 'json')
    g.picos = onda.picos.length
    g.onda = onda
    g.revision = pedida
  } catch (e) {
    // El servidor contestó que no hay onda: la de antes ya no vale. Sin conexión, se queda. Se pide otra vez al volver a verse.
    if (e instanceof ErrorApi) g.onda = undefined
    g.revision = undefined
  }
  g.pidiendo = false
  for (const avisar of g.oyentes) avisar()
  // Se revisó mientras venía: la que llegó puede ser la del archivo de antes.
  if (pedida !== revision && g.oyentes.size) void pedir(src, g)
  soltar()
}

/** Suelta las que hace más que no se ven, hasta quedar en `MAX_PICOS`. */
function soltar() {
  let picos = 0
  for (const g of ondas.values()) picos += g.picos
  for (const [src, g] of ondas) {
    if (picos <= MAX_PICOS) return
    if (g.oyentes.size || g.pidiendo) continue
    picos -= g.picos
    ondas.delete(src)
  }
}

/** Avisa cuando cambia la onda de `src`, y la pide si hace falta. Devuelve cómo dejar de oírla. */
export function oirOnda(src: string, avisar: () => void): () => void {
  const g = ondas.get(src) ?? { picos: 0, pidiendo: false, oyentes: new Set() }
  ondas.delete(src)
  ondas.set(src, g)
  g.oyentes.add(avisar)
  void pedir(src, g)
  return () => g.oyentes.delete(avisar)
}

/** La onda de `src` que tiene la página, si la tiene. */
export const ondaDe = (src: string): Onda | undefined => ondas.get(src)?.onda

/** Un audio pudo cambiar en el disco: ninguna onda guardada se da por buena sin volver a pedirla. */
export function revisarOndas(): void {
  revision++
  if (avisada) return
  avisada = true
  // Al cerrar el Editor sus bloques se quitan en este mismo momento, y entonces no hay nada que pedir.
  queueMicrotask(() => {
    avisada = false
    for (const [src, g] of ondas) if (g.oyentes.size) void pedir(src, g)
  })
}

/** La onda de `src` para un componente: se dibuja otra vez cuando llega o cambia. */
export function useOnda(src: string): Onda | undefined {
  const [onda, setOnda] = useState(() => ondaDe(src))
  useEffect(() => {
    const leer = () => setOnda(ondaDe(src))
    leer()
    return oirOnda(src, leer)
  }, [src])
  return onda
}

/**
 * Lo que mide cada lienzo de una onda, en px de la página: Chromium no dibuja uno de más de 65.535 px de pantalla, y un
 * audio largo de cerca los pasa. Es múltiplo de 100 y de 3 para que cada lienzo empiece en un píxel de pantalla entero a
 * cualquier zoom de la ventana (110 %, 125 %, 67 %…), y par, como el paso de las columnas: así no se nota la unión.
 */
export const BALDOSA = 1200

/** El primero y el último de los lienzos de un audio de `ancho` px que tocan el trozo a la vista, de `x0` a `x1`. */
export function baldosasEnVista(ancho: number, x0: number, x1: number): [number, number] {
  const ultima = Math.max(0, Math.ceil(ancho / BALDOSA) - 1)
  const cual = (x: number) => Math.min(ultima, Math.max(0, Math.floor(x / BALDOSA)))
  return [cual(x0), cual(x1)]
}
