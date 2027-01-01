import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guardar } from './disco.ts'
import { rutaPython } from './medios.ts'

/** La historia inventada con que se prueba el aspecto cómic, y su proyecto en una carpeta temporal. */

export const RAIZ = join(import.meta.dirname, '..')
export const SKILL = join(RAIZ, 'skills', 'historia-real')
export const sinPillow =
  spawnSync(rutaPython(), ['-I', '-c', 'import PIL']).status === 0 ? false : 'sin Python con Pillow'

export type Plano = Record<string, unknown>
export type Historia = { momentos: Plano[]; dibujos: Record<string, Plano>; personajes: Record<string, Plano> }

const GUION = `## Gancho
Elena cruzó el río Lento en una balsa hecha con doce barriles viejos.

## Reto
El puente se había caído y nadie traía medicinas al pueblo de Albor.

## Choque
A media noche la corriente rompió una cuerda y la balsa empezó a girar.

## Vuelta
Ella saltó al agua, ató los barriles con su abrigo y siguió remando.

## Final
Llegó al amanecer con todas las cajas secas. ¿Tú habrías cruzado esa noche?
`
const INVESTIGACION = `## H1 · El cruce
- Dato: Elena Albor cruzó el río Lento en 1931 y murió en 1962.
- Estado: probado
- Fuente: Revista Onda, 3 mar 1931 — https://ejemplo.org/a
- Fuente: Diario Norte, 4 mar 1931 — https://ejemplo.org/b
`

/** Cinco planos sencillos: lo demás lo pone el estilo. */
function historia(): Historia {
  const plano = (palabra: string, tipo: string, fondo: string, gesto: string, otro: string): Plano => ({
    palabra,
    hecho: 'H1',
    plano: tipo,
    fondo,
    capas: [{ dibujo: 'elena', reacciona: { cuando: gesto, como: 'asiente' } }],
    golpes: [gesto, otro]
  })
  return {
    momentos: [
      plano('Elena cruzó', 'medio', 'rio-fondo', 'balsa', 'barriles'),
      plano('El puente', 'entero', 'pueblo-fondo', 'medicinas', 'caído'),
      plano('A media', 'medio', 'rio-fondo', 'cuerda', 'girar'),
      plano('Ella saltó', 'primer', 'rio-fondo', 'barriles', 'remando'),
      plano('Llegó al', 'entero', 'pueblo-fondo', 'cajas', 'cruzado')
    ],
    personajes: {
      elena: {
        es: 'A tall woman of about forty with a long black braid, a wide straw hat over her eyes, a red wool coat',
        murio: 1962,
        hecho: 'H1',
        referencia: 'elena'
      }
    },
    dibujos: {
      'rio-fondo': { que: 'A wide dark river at night between two wooded banks' },
      'pueblo-fondo': { que: 'A small mountain village with tin roofs beside a broken bridge' },
      elena: {
        que: 'The woman from the front, from the knees up, holding a wooden oar',
        personajes: ['elena'],
        puntos: { cara: [0.5, 0.2], cuello: [0.5, 0.3] }
      }
    }
  }
}

export function proyecto(cambia: (h: Historia) => void = () => {}, formato = 'vertical'): string {
  const dir = mkdtempSync(join(tmpdir(), 'hermit-comic-'))
  const h = historia()
  cambia(h)
  mkdirSync(join(dir, 'fuentes'))
  writeFileSync(join(dir, 'guion.md'), GUION)
  writeFileSync(join(dir, 'fuentes', 'investigacion.md'), INVESTIGACION)
  const portada = { titulo: 'La balsa', portada_titulo: 'La balsa', aspecto: 'comic' }
  guardar(join(dir, 'momentos.json'), JSON.stringify({ formato, dura: 25, ...portada, momentos: h.momentos }))
  const dibujos = { epoca: '1931', lugar: 'A village in the Andes', personajes: h.personajes, dibujos: h.dibujos }
  guardar(join(dir, 'dibujos.json'), JSON.stringify(dibujos))
  return dir
}
