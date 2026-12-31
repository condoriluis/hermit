import assert from 'node:assert/strict'
import test from 'node:test'
import { archivosDelIssue, esIntegracion, fueraDeLista, issuesQueCierra } from './archivos-del-issue.ts'

const ISSUE = `## Goal

Algo.

## Files

.claude/settings.json
- \`.claude/skills/\`
scripts/
AGENTS.md
<!-- un comentario no es una ruta -->

## Depends on

None.
`

test('lee las rutas de la sección Files hasta el título siguiente', () => {
  assert.deepEqual(archivosDelIssue(ISSUE), ['.claude/settings.json', '.claude/skills/', 'scripts/', 'AGENTS.md'])
})

test('también lee **Files** en negrita, y sin esa sección no hay lista', () => {
  assert.deepEqual(archivosDelIssue('**Files**\n\nweb/src/App.tsx\n\n**Depends on**\n\n#3'), ['web/src/App.tsx'])
  assert.deepEqual(archivosDelIssue('## Goal\n\nnada'), [])
})

test('lee la sección Files del formulario de issue (### y bloque de código), no sus vallas ni campos vacíos', () => {
  const formulario = '### Files\n\n```text\nweb/src/\nAGENTS.md\n```\n\n### Depends on\n\n_No response_'
  assert.deepEqual(archivosDelIssue(formulario), ['web/src/', 'AGENTS.md'])
  assert.deepEqual(archivosDelIssue('### Files\n\n_No response_'), [])
})

test('un PR que solo toca lo listado pasa; una carpeta con / cubre lo de debajo', () => {
  const lista = archivosDelIssue(ISSUE)
  const cambiadas = ['AGENTS.md', '.claude/skills/revisar-pr/SKILL.md', 'scripts/archivos-del-issue.ts']
  assert.deepEqual(fueraDeLista(cambiadas, lista), [])
})

test('un PR que toca un archivo no listado falla con esa ruta', () => {
  const lista = archivosDelIssue(ISSUE)
  const cambiadas = ['AGENTS.md', 'server/index.ts', 'scripts-viejos/x.mjs', '.claude/settings.local.json']
  assert.deepEqual(fueraDeLista(cambiadas, lista), [
    '.claude/settings.local.json',
    'scripts-viejos/x.mjs',
    'server/index.ts'
  ])
})

test('una ruta sin / al final cubre solo ese archivo, no una carpeta con ese prefijo', () => {
  assert.deepEqual(fueraDeLista(['AGENTS.md.bak', 'scripts'], ['AGENTS.md', 'scripts/']), ['AGENTS.md.bak', 'scripts'])
})

test('encuentra las issues que el PR cierra con las palabras de GitHub', () => {
  assert.deepEqual(issuesQueCierra('Closes #54\n\nFixes #7, resolves: #7 y close #9'), [54, 7, 9])
  assert.deepEqual(issuesQueCierra('Relacionado con #54'), [])
})

test('solo se salta la guardia el PR que integra desarrollo o una spec del mismo repo', () => {
  assert.equal(esIntegracion('spec/21-exportar', true), true)
  assert.equal(esIntegracion('desarrollo', true), true)
  assert.equal(esIntegracion('spec/21-exportar', false), false)
  assert.equal(esIntegracion('fix/marca-union', true), false)
})
