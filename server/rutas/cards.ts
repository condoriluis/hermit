/**
 * Las rutas de una card (`/api/cards/:id/…`): sus series y marcas, sus cambios frente a la original, duplicarla y
 * borrarla. Van en su sitio de la tabla (`server/rutas/tabla.ts`); las cards llegan por el `Contexto` (`server/cards.ts`).
 */
import { join } from 'node:path'
import { z } from 'zod'
import { esDeVideo } from '../../shared/types.ts'
import { VENTA } from '../../shared/venta.ts'
import { cuerpo as body, json as send } from '../http.ts'
import type { Ruta } from '../rutas.ts'
import {
  cambiosDeCard,
  duplicateCard,
  guardarSkillTuya,
  marcasDe,
  removeCard,
  seriesDe,
  volverAOriginal
} from '../skills.ts'
import type { Contexto } from './contexto.ts'

/** Volver a la original (`TusCambios.tsx`): sin nada, toda la card; con `skill` y `archivo`, solo ese archivo. */
const Original = z.object({ skill: z.string().optional(), archivo: z.string().optional() })

/** Solo arma cierres: no toca el contexto hasta que llega una petición. */
export function rutasCards(c: Contexto): Ruta[] {
  return [
    // Las series de la skill de una card, para elegir una al crear un video. Se leen cada vez: viven en las skills, y
    // todo estilo de video (la card con `produce: 'video'`) tiene las de video-base.
    {
      nombre: 'cards.series',
      metodo: 'GET',
      ruta: /^\/api\/cards\/([\w-]+)\/series$/,
      manejador: ({ res, p: ser }) => {
        const card = c.cards().find((t) => t.id === ser[0])
        return (send(res, 200, card?.skill ? seriesDe(card.skill, esDeVideo(card)) : []), true)
      }
    },

    // Sus marcas (una por canal), para elegir cuál lleva el video: el compositor manda la línea `Marca:`.
    {
      nombre: 'cards.marcas',
      metodo: 'GET',
      ruta: /^\/api\/cards\/([\w-]+)\/marcas$/,
      manejador: ({ res, p: mar }) => {
        const card = c.cards().find((t) => t.id === mar[0])
        return (send(res, 200, card ? marcasDe(card.cwd) : { otras: [] }), true)
      }
    },

    // «Con tus cambios»: lo que el usuario (o su agente) cambió en la skill de una card, y volver a la original, entera o
    // un archivo. Solo en la app que se vende, que trae la original (`server/originales.ts`). Sin la card, 404 con
    // cualquier método; con ella y otro método, sigue buscando.
    {
      nombre: 'cards.cambios',
      metodo: '*',
      ruta: /^\/api\/cards\/([\w-]+)\/(cambios|original)$/,
      manejador: async ({ req, res, p: cam, metodo: method }) => {
        const todas = c.cards()
        const card = todas.find((t) => t.id === cam[0])
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (cam[1] === 'cambios' && method === 'GET')
          return (send(res, 200, await cambiosDeCard(card, todas, join(c.APP, 'data'))), true)
        if (cam[1] === 'original' && method === 'POST') {
          const { skill, archivo } = await body(req, Original)
          await volverAOriginal(card, todas, join(c.APP, 'data'), skill && archivo ? { skill, archivo } : undefined)
          return (send(res, 200, await cambiosDeCard(card, todas, join(c.APP, 'data'))), true)
        }
        return false
      }
    },

    // Duplicar y borrar, en el repo. En la app que se vende, solo se borran los estilos tuyos: con su card se va su skill,
    // a una copia (`guardarSkillTuya`), si no la usa otra card.
    {
      nombre: 'cards.duplicar-borrar',
      metodo: 'POST',
      ruta: /^\/api\/cards\/([\w-]+)\/(duplicate|delete)$/,
      manejador: ({ res, p: [id, action] }) => {
        const todas = c.cards()
        const card = todas.find((t) => t.id === id)
        if (!card) return (send(res, 404, { error: 'No existe esa card' }), true)
        if (VENTA && !card.tuya)
          return (send(res, 403, { error: 'Las cards de Hermit no se duplican ni se borran.' }), true)
        const archivo = card.tuya ? c.CARDS_TUYAS : c.CARDS
        if (action === 'duplicate') return (send(res, 200, { id: duplicateCard(archivo, id) }), true)
        if (card.tuya) {
          if (c.sessions.list().some((s) => s.cardId === id && (s.running || s.background?.length))) {
            return (send(res, 409, { error: 'Un hilo de este estilo está trabajando. Espera a que termine.' }), true)
          }
          if (card.skill && !todas.some((t) => t.id !== id && t.skill === card.skill))
            guardarSkillTuya(c.APP, card.skill, join(c.APP, 'data'))
        }
        removeCard(archivo, id)
        send(res, 200, { ok: true })
        return true
      }
    }
  ]
}
