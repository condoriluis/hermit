/**
 * Las cards que ve Hermit: las de `cards.json` y las tuyas (`data/tus-cards.json`), leídas una vez y vueltas a leer solo
 * si alguno de los dos cambió. Las rutas de `/api/cards` (`server/rutas/cards.ts`) y casi todo el servidor pasan por aquí.
 */
import { existsSync, statSync, watch } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { mensaje } from '../shared/errores.ts'
import type { Card, ServerPush } from '../shared/types.ts'
import { VENTA } from '../shared/venta.ts'
import { permite } from './permisos.ts'
import { enlazarSkills, enlazarSkillsCodex, readCards } from './skills.ts'

/** Las cards de la app que vive en `APP`. Guarda las leídas: una copia por servidor. */
export function cardsDe(APP: string) {
  const CARDS = join(APP, 'cards.json')
  /**
   * Los estilos que hizo cada quien con la card «Nuevo estilo» (skill `crear-estilo`): sus cards van aquí, en `data/`,
   * que ninguna versión nueva toca, y sus skills en `<app>/skills/<id>`, que tampoco.
   */
  const CARDS_TUYAS = join(APP, 'data', 'tus-cards.json')

  /**
   * Las cards de cards.json, más las tuyas (`CARDS_TUYAS`) si hay; una tuya sin `id` o con el de una de Hermit no cuenta.
   * Se releen solo si alguno cambió. Si quedó a medio escribir o con un error, siguen las últimas buenas: una coma de más no
   * puede dejarte sin «Detener» ni «Reiniciar backend», que pasan por aquí. Un error en las tuyas no se lleva las de Hermit.
   */
  let leidas: { mtime: number; cards: Card[] } | undefined
  let mala = 0 // la fecha del archivo que falló, para avisar una sola vez
  function cards(): Card[] {
    let mtime = 0
    try {
      const tuyas = existsSync(CARDS_TUYAS)
      mtime = statSync(CARDS).mtimeMs + (tuyas ? statSync(CARDS_TUYAS).mtimeMs : 0)
      if (leidas?.mtime !== mtime && mala !== mtime) {
        const deHermit = readCards(CARDS, APP)
        const ids = new Set(deHermit.map((c) => c.id))
        let suyas: Card[] = []
        try {
          if (tuyas)
            suyas = readCards(CARDS_TUYAS, APP)
              .filter((c) => !ids.has(c.id))
              .map((c) => ({ ...c, tuya: true }))
        } catch (error) {
          console.error(`${CARDS_TUYAS} tiene un error; van solo las cards de Hermit. ${mensaje(error)}`)
        }
        leidas = { mtime, cards: [...deHermit, ...suyas] }
      }
    } catch (error) {
      if (mala !== mtime) console.error(`cards.json tiene un error; siguen las cards de antes. ${mensaje(error)}`)
      mala = mtime
    }
    return leidas?.cards ?? []
  }

  /** Las cards que ve esta copia: las `soloCreador` solo le llegan a la del creador (`server/permisos.ts`). */
  function cardsVisibles(): Card[] {
    return permite('privadas') ? cards() : cards().filter((c) => !c.soloCreador)
  }

  return {
    CARDS,
    CARDS_TUYAS,
    cards,
    cardsVisibles,
    /** Que la próxima `cards()` las vuelva a leer: el `cwd` de cada card cambia con la carpeta de trabajo. */
    olvidarCards: () => {
      leidas = undefined
    },
    vigilarCards: (broadcast: (msg: ServerPush) => void) => {
      // Si el agente (o tú) edita cards.json, las cards se actualizan solas.
      watch(CARDS, () => broadcast({ type: 'cards', cards: cardsVisibles() }))
      // Y si «Nuevo estilo» hizo uno: su skill se enlaza donde la buscan Claude y Codex antes del primer hilo con su card.
      watch(dirname(CARDS_TUYAS), (_, archivo) => {
        if (archivo !== basename(CARDS_TUYAS)) return
        if (VENTA) enlazarSkills(APP), enlazarSkillsCodex(APP)
        broadcast({ type: 'cards', cards: cardsVisibles() })
      })
    }
  }
}
