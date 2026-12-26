import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Card } from '../shared/types.ts'

// skills.ts fija ~/.claude/skills al cargarse: el inicio va a una carpeta de prueba antes de importarlo.
const casa = mkdtempSync(join(tmpdir(), 'hermit-skills-'))
process.env.HOME = casa
process.env.USERPROFILE = casa
// Y las skills como las trae Hermit, que `guardarSkillTuya` no toca.
const originales = mkdtempSync(join(tmpdir(), 'hermit-originales-'))
mkdirSync(join(originales, 'video-base'))
process.env.HERMIT_SKILLS_ORIGINALES = originales
process.env.HERMIT_SKILLS = join(casa, '.claude', 'skills')
const { cambiosDeCard, enlazarSkills, enlazarSkillsCodex, guardarSkillTuya } = await import('./skills.ts')

test('Codex lee las mismas skills que Claude, y una copia vieja sale de sus carpetas', (t) => {
  t.after(() => rmSync(casa, { recursive: true, force: true }))
  const app = join(casa, 'app')
  for (const s of ['video-el-diff', 'reel-collage', 'otra']) {
    mkdirSync(join(app, 'skills', s), { recursive: true })
    writeFileSync(join(app, 'skills', s, 'SKILL.md'), `# ${s} de ahora`)
  }
  mkdirSync(join(app, 'skills', 'video-base'))
  writeFileSync(join(app, 'skills', 'LEEME.md'), '')
  enlazarSkills(app)
  const codex = join(casa, '.codex')
  const agents = join(casa, '.agents')
  // Una copia vieja suelta en cada carpeta, un enlace a otro sitio y una skill propia de Codex con otro nombre.
  for (const base of [codex, agents]) {
    mkdirSync(join(base, 'skills', 'video-el-diff'), { recursive: true })
    writeFileSync(join(base, 'skills', 'video-el-diff', 'SKILL.md'), '# vieja')
  }
  mkdirSync(join(casa, 'otro-sitio'))
  writeFileSync(join(casa, 'otro-sitio', 'SKILL.md'), '# de otro sitio')
  symlinkSync(join(casa, 'otro-sitio'), join(codex, 'skills', 'reel-collage'), 'junction')
  mkdirSync(join(codex, 'skills', 'propia'))

  enlazarSkillsCodex(app, [codex, agents])
  enlazarSkillsCodex(app, [codex, agents])

  for (const base of [codex, agents]) {
    for (const s of ['video-el-diff', 'reel-collage', 'otra']) {
      assert.equal(realpathSync(join(base, 'skills', s)), realpathSync(join(app, 'skills', s)))
      assert.equal(readFileSync(join(base, 'skills', s, 'SKILL.md'), 'utf8'), `# ${s} de ahora`)
    }
    assert.equal(realpathSync(join(base, 'skills', 'video-base')), realpathSync(join(app, 'skills', 'video-base')))
    assert.ok(!existsSync(join(base, 'skills', 'LEEME.md')))
    const viejas = readdirSync(join(base, 'skills-viejas'))
    assert.equal(viejas.length, 1)
    assert.equal(readFileSync(join(base, 'skills-viejas', viejas[0], 'SKILL.md'), 'utf8'), '# vieja')
  }
  assert.ok(existsSync(join(codex, 'skills', 'propia')))
  assert.ok(existsSync(join(casa, 'otro-sitio', 'SKILL.md')))
})

test('borrar un estilo tuyo guarda su skill en una copia y quita sus enlaces, sin tocar las de Hermit', (t) => {
  const raiz = mkdtempSync(join(tmpdir(), 'hermit-tuya-'))
  t.after(() => rmSync(raiz, { recursive: true, force: true }))
  t.after(() => rmSync(originales, { recursive: true, force: true }))
  const app = join(raiz, 'app')
  for (const s of ['mio', 'video-base']) {
    mkdirSync(join(app, 'skills', s), { recursive: true })
    writeFileSync(join(app, 'skills', s, 'SKILL.md'), `# ${s}`)
  }
  const enlaces = join(raiz, 'enlaces')
  mkdirSync(enlaces)
  for (const s of ['mio', 'video-base']) symlinkSync(join(app, 'skills', s), join(enlaces, s), 'junction')

  const copia = guardarSkillTuya(app, 'mio', join(app, 'data'), [enlaces])
  assert.ok(copia && /estilo borrado mio$/.test(copia))
  assert.equal(readFileSync(join(copia, 'mio', 'SKILL.md'), 'utf8'), '# mio')
  assert.ok(!existsSync(join(app, 'skills', 'mio')))
  assert.ok(!readdirSync(enlaces).includes('mio'))

  assert.equal(guardarSkillTuya(app, 'video-base', join(app, 'data'), [enlaces]), undefined)
  assert.ok(existsSync(join(app, 'skills', 'video-base', 'SKILL.md')))
  assert.ok(existsSync(join(enlaces, 'video-base', 'SKILL.md')))
})

// Con las skills de verdad: si una deja de enlazar su guía, sus cambios dejarían de verse en su card.
test('lo que cambias en las guías sale en «Con tus cambios» de lo que no es video, y no en un video', async (t) => {
  const datos = mkdtempSync(join(tmpdir(), 'hermit-guias-'))
  const repo = join(import.meta.dirname, '..', 'skills')
  const tuyas = join(casa, '.claude', 'skills')
  const deNadie = ['guias', 'video-base']
  const deCards = ['imagenes', 'facebook-posts', 'articulo-blog', 'presentaciones', 'video-top']
  t.after(() => {
    for (const d of [datos, casa, originales]) rmSync(d, { recursive: true, force: true })
  })
  for (const base of [originales, tuyas])
    for (const s of [...deCards, ...deNadie]) {
      rmSync(join(base, s), { recursive: true, force: true })
      mkdirSync(join(base, s), { recursive: true })
      const archivo = s === 'guias' ? 'imagen.md' : s === 'video-base' ? 'FLOW.md' : 'SKILL.md'
      writeFileSync(join(base, s, archivo), readFileSync(join(repo, s, archivo), 'utf8'))
    }
  for (const s of deNadie) writeFileSync(join(tuyas, s, s === 'guias' ? 'imagen.md' : 'FLOW.md'), '# a mi manera')
  const cards = deCards.map((skill) => ({ id: skill, skill })) as Card[]
  for (const card of cards) {
    const r = await cambiosDeCard(card, cards, datos)
    const donde = r?.cambios.map((c) => `${c.skill}/${c.archivo}`)
    assert.deepEqual(donde, card.id === 'video-top' ? ['video-base/FLOW.md'] : ['guias/imagen.md'], card.id)
  }
})
