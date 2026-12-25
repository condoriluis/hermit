/**
 * Quien había cambiado una de las dos skills de novela de antes: al actualizar, su versión queda en `skills-tuyas`, y
 * «Novela» enseña esa copia. Va aparte porque `skills.ts` fija las carpetas de las skills al cargarse.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const casa = mkdtempSync(join(tmpdir(), 'hermit-novela-copias-'))
process.env.HERMIT_SKILLS = join(casa, 'skills')
process.env.HERMIT_SKILLS_ORIGINALES = join(casa, 'originales')
const { cambiosDeCard, readCards } = await import('./skills.ts')

test('«Novela» enseña la copia de una skill de antes que habías cambiado, y otra card no', async (t) => {
  t.after(() => rmSync(casa, { recursive: true, force: true }))
  const app = fileURLToPath(new URL('..', import.meta.url))
  const cards = readCards(join(app, 'cards.json'), app)
  for (const raiz of ['skills', 'originales'])
    for (const skill of ['novela-clips', 'frutinovela', 'devnovela', 'video-top']) {
      mkdirSync(join(casa, raiz, skill), { recursive: true })
      writeFileSync(join(casa, raiz, skill, 'SKILL.md'), `# ${skill}\n`)
    }
  const copia = join(casa, 'data', 'skills-tuyas', '2026-01-01 antes de actualizar')
  mkdirSync(join(copia, 'devnovela'), { recursive: true })
  const de = (id: string) => {
    const card = cards.find((c) => c.id === id)
    assert.ok(card, `cards.json no tiene ${id}`)
    return cambiosDeCard(card, cards, join(casa, 'data'))
  }
  assert.deepEqual(await de('novela-clips'), { cambios: [], copia })
  assert.deepEqual(await de('video-top'), { cambios: [] })
})
