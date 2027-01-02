import { filaDeVideo } from './fila-herramienta'
import { toolSummary, type Item } from './items'
import { textos } from './textos/index'

/**
 * Qué hace el agente ahora, para la línea del final del chat (`PasoActual.tsx`): lo que hace («Recortando»), a qué
 * (`que`), desde cuándo, si se sabe, y el subagente que lo hace, si no es él.
 */
export type Paso = { hace: string; que: string; desde?: number; subagente?: string }

type Herramienta = Extract<Item, { kind: 'tool' }>

/**
 * La última herramienta que sigue abierta, del agente o de un subagente que espera; si no hay, lo que escribe o que
 * piensa. Lo de un subagente que va por su cuenta (su herramienta ya acabó) no es el paso del agente: tiene su fila.
 * `items`: los de `buildTimeline`, donde lo de un subagente va detrás de quien lo lanzó. Se leen desde el final y solo
 * los de este turno: el fin de uno cierra lo que quedó abierto.
 */
export function pasoActual(items: Item[], enVideo = false): Paso {
  const deHerramienta = (item: Herramienta, subagente?: string) => pasoDe(item, enVideo, subagente)
  const lanzadores = new Map<string, Herramienta>()
  for (const item of items) if (item.kind === 'tool' && item.subagente) lanzadores.set(item.id, item)
  /** El subagente que lo hizo. Lo de uno que no se sabe cuál es va suelto en el hilo, como lo del agente. */
  const quien = (item: Item) => ('parent' in item && item.parent ? lanzadores.get(item.parent) : undefined)
  /** Si el agente espera a ese subagente, y a los que lo lanzaron. */
  const espera = (sub: Herramienta) => {
    for (let s: Herramienta | undefined = sub; s; s = quien(s)) if (s.done) return false
    return true
  }

  let ultimo: Item | undefined
  let esperado: Herramienta | undefined
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    const de = quien(item)
    if (!de) {
      if (item.kind === 'turn_end') break
      ultimo ??= item
    }
    if (item.kind !== 'tool' || item.done || item.error) continue
    if (!de && !item.subagente) return deHerramienta(item)
    // Codex sigue hablando mientras trabajan sus subagentes: si dijo algo después, eso es lo que hace.
    if (ultimo?.kind === 'text' || ultimo?.kind === 'thinking') continue
    if (!de) esperado ??= item
    else if (!item.subagente && espera(de)) return deHerramienta(item, de.subagente!.titulo)
  }
  if (esperado) return deHerramienta(esperado)
  if (ultimo?.kind === 'arranque') return { hace: textos('chat').arrancando, que: '' }
  return { hace: ultimo?.kind === 'text' ? textos('chat').escribiendo : textos('chat').pensando, que: '' }
}

function pasoDe(item: Herramienta, enVideo: boolean, subagente?: string): Paso {
  const { ahora, corto, detail }: { ahora: string; corto?: string; detail: string } = enVideo
    ? filaDeVideo(item.name, item.input)
    : toolSummary(item.name, item.input)
  return {
    hace: ahora,
    que: (corto ?? detail).replace(/\s+/g, ' ').trim().slice(0, 160),
    ...(item.at === undefined ? {} : { desde: item.at }),
    ...(subagente ? { subagente } : {})
  }
}
