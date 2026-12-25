/**
 * Las cards que ve Hermit: las de `cards.json` y las tuyas (`data/tus-cards.json`), leídas una vez y vueltas a leer solo
 * si alguno de los dos cambió. Las rutas de `/api/cards` (`server/rutas/cards.ts`) y casi todo el servidor pasan por aquí.
 */
import { existsSync, statSync, watch } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { mensaje } from '../shared/errores.ts'
import { alCambiarIdioma } from '../shared/idioma.ts'
import { diccionarios } from '../shared/textos/diccionarios.ts'
import type { Card, Etapa, ServerPush } from '../shared/types.ts'
import { VENTA } from '../shared/venta.ts'
import { permite } from './permisos.ts'
import { enlazarSkills, enlazarSkillsCodex, readCards } from './skills.ts'

/**
 * Lo que se lee de una card, en el idioma de ahora: `cards.json` hace de diccionario, con el español en sus campos de
 * siempre y el inglés en `en`. Lo que no lo tenga (una card tuya) sale como está escrito.
 */
function textosDe({ en, ...c }: Card) {
  const tareas = c.modelos?.tareas ?? []
  const es = {
    title: c.title ?? '',
    description: c.description ?? '',
    propia: (c.voz && c.voz.propia) || '',
    medido: c.modelos?.principal?.medido ?? '',
    elencos: (c.elencos ?? []).map((e) => e.nombre ?? ''),
    etapas: (c.etapas ?? []).map((e) => ({ rotulo: e.nombre ?? '', espera: e.espera ?? '' })),
    tareas: tareas.map((t) => ({ rotulo: t.nombre ?? '', para: t.para ?? '', medido: t.medido ?? '' }))
  }
  const ingles = {
    title: en?.title || es.title,
    description: en?.description || es.description,
    propia: en?.voz?.propia || es.propia,
    medido: en?.modelos?.principal || es.medido,
    elencos: (c.elencos ?? []).map((e, i) => en?.elencos?.[e.id] || es.elencos[i]),
    etapas: (c.etapas ?? []).map((e, i) => {
      const suya = en?.etapas?.[e.nombre]
      return { rotulo: suya?.nombre || es.etapas[i].rotulo, espera: suya?.espera || es.etapas[i].espera }
    }),
    tareas: tareas.map((t, i) => {
      const suya = en?.modelos?.tareas?.[t.nombre]
      const { rotulo, para, medido } = es.tareas[i]
      return { rotulo: suya?.nombre || rotulo, para: suya?.para || para, medido: suya?.medido || medido }
    })
  }
  return diccionarios({ card: { es, en: ingles } }).textos('card')
}

/** Las etapas de una card para enseñarlas: con su `rotulo` y su `espera` en el idioma de ahora. El `nombre` es su id. */
export function etapasEnPantalla(card: Card): Etapa[] {
  if (!card.etapas) return []
  const t = textosDe(card).etapas
  return card.etapas.map((e, i) => ({
    ...e,
    rotulo: t[i].rotulo || undefined,
    ...(e.espera ? { espera: t[i].espera } : {})
  }))
}

/**
 * La card como le llega a la ventana, en el idioma de ahora. El servidor trabaja con la de siempre (`cards()`), en español:
 * es la que lee el agente y la que se guarda.
 */
export function cardEnPantalla(card: Card): Card {
  const { en: _, ...c } = card
  const t = textosDe(card)
  const { principal, tareas } = c.modelos ?? {}
  return {
    ...c,
    title: t.title || c.title,
    description: t.description || c.description,
    ...(c.voz ? { voz: { ...c.voz, propia: t.propia || c.voz.propia } } : {}),
    ...(c.elencos ? { elencos: c.elencos.map((e, i) => ({ ...e, nombre: t.elencos[i] })) } : {}),
    ...(c.etapas ? { etapas: etapasEnPantalla(card) } : {}),
    ...(c.modelos
      ? {
          modelos: {
            ...c.modelos,
            ...(principal?.medido ? { principal: { ...principal, medido: t.medido } } : {}),
            ...(tareas
              ? {
                  tareas: tareas.map((x, i) => ({
                    ...x,
                    rotulo: t.tareas[i].rotulo,
                    para: t.tareas[i].para,
                    ...(x.medido ? { medido: t.tareas[i].medido } : {})
                  }))
                }
              : {})
          }
        }
      : {})
  }
}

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

  /**
   * Las cards que ve esta copia, en el idioma de ahora: las `soloCreador` solo le llegan a la del creador
   * (`server/permisos.ts`).
   */
  function cardsVisibles(): Card[] {
    return (permite('privadas') ? cards() : cards().filter((c) => !c.soloCreador)).map(cardEnPantalla)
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
      const mandar = () => broadcast({ type: 'cards', cards: cardsVisibles() })
      // Si el agente (o tú) edita cards.json, las cards se actualizan solas.
      watch(CARDS, mandar)
      // Van con sus textos: en otro idioma, otra vez. La barra lateral oye este aviso y relee sus avances (`avances.ts`).
      alCambiarIdioma(mandar)
      // Y si «Nuevo estilo» hizo uno: su skill se enlaza donde la buscan Claude y Codex antes del primer hilo con su card.
      watch(dirname(CARDS_TUYAS), (_, archivo) => {
        if (archivo !== basename(CARDS_TUYAS)) return
        if (VENTA) enlazarSkills(APP), enlazarSkillsCodex(APP)
        mandar()
      })
    }
  }
}
