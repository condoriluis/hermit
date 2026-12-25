/** Lo que `comprobar-skills` dice de los idiomas de una card, con un repo de mentira. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

/** Corre el script con una card de esos idiomas y esa skill. */
function comprobar(idiomas: unknown, skill: string) {
  const repo = mkdtempSync(join(tmpdir(), 'hermit-comprobar-'))
  try {
    for (const d of ['scripts', 'skills/imagenes', 'skills/video-base']) mkdirSync(join(repo, d), { recursive: true })
    cpSync(join(import.meta.dirname, 'comprobar-skills.mjs'), join(repo, 'scripts', 'comprobar-skills.mjs'))
    const card = {
      id: 'imagenes',
      title: 'I',
      description: 'D',
      en: { title: 'I', description: 'D' },
      skill: 'imagenes'
    }
    writeFileSync(join(repo, 'cards.json'), JSON.stringify([{ ...card, idiomas }]))
    writeFileSync(join(repo, 'skills', 'imagenes', 'SKILL.md'), skill)
    writeFileSync(join(repo, 'skills', 'video-base', 'IDIOMA.md'), '# Idioma')
    const r = spawnSync(process.execPath, [join(repo, 'scripts', 'comprobar-skills.mjs')], { encoding: 'utf8' })
    return { status: r.status, salida: r.stdout + r.stderr }
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
}

test('una card que ofrece inglés enlaza IDIOMA.md en su skill', () => {
  const sin = comprobar(['es-419', 'en'], 'Hace imágenes.')
  assert.equal(sin.status, 1, sin.salida)
  assert.match(sin.salida, /imagenes[\s\S]*IDIOMA\.md/)
  const con = comprobar(['es-419', 'en'], 'Ver [el idioma](../video-base/IDIOMA.md).')
  assert.equal(con.status, 0, con.salida)
  const solo = comprobar(undefined, 'Hace imágenes.')
  assert.equal(solo.status, 0, solo.salida)
})

test('un idioma que Hermit no conoce se dice', () => {
  const r = comprobar(['es-419', 'fr'], 'Ver [el idioma](../video-base/IDIOMA.md).')
  assert.equal(r.status, 1, r.salida)
  assert.match(r.salida, /fr/)
})
