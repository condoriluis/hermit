/** Lo que `comprobar-skills` dice de los idiomas, las guías y las líneas de cada card, con un repo de mentira. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import type { Card } from '../shared/types.ts'
import { lineaVoz } from '../shared/voz.ts'

const REPO = join(import.meta.dirname, '..')

/** Corre el script con esas cards (cada una con lo que se le pide a toda card) y esos archivos en `skills/`. */
function correr(cards: { id: string; [campo: string]: unknown }[], skills: Record<string, string>) {
  const repo = mkdtempSync(join(tmpdir(), 'hermit-comprobar-'))
  try {
    mkdirSync(join(repo, 'scripts'), { recursive: true })
    cpSync(join(import.meta.dirname, 'comprobar-skills.mjs'), join(repo, 'scripts', 'comprobar-skills.mjs'))
    const base = { title: 'I', description: 'D', en: { title: 'I', description: 'D' } }
    writeFileSync(join(repo, 'cards.json'), JSON.stringify(cards.map((c) => ({ ...base, skill: c.id, ...c }))))
    for (const [ruta, texto] of Object.entries(skills)) {
      mkdirSync(dirname(join(repo, 'skills', ruta)), { recursive: true })
      writeFileSync(join(repo, 'skills', ruta), texto)
    }
    const r = spawnSync(process.execPath, [join(repo, 'scripts', 'comprobar-skills.mjs')], { encoding: 'utf8' })
    return { status: r.status, salida: r.stdout + r.stderr }
  } finally {
    rmSync(repo, { recursive: true, force: true })
  }
}

/** Las tres maneras de generar una imagen que manda el compositor (`lineaImagenes`, shared/flow.ts). */
const IMAGENES =
  '`Imágenes: genéralas en Google Flow con <modelo>`, `Imágenes: con ChatGPT` e `Imágenes: genéralas con Gemini`.'
const GUIA = { 'guias/imagen.md': `# Una imagen\n\n${IMAGENES} \`Formato: 1:1\`. \`Idioma: inglés (en)\`.` }
const imagen = (skill: string, card = {}, mas = {}) =>
  correr([{ id: 'imagenes', produce: 'imagen', ...card }], { ...GUIA, ...mas, 'imagenes/SKILL.md': skill })
const ENLACE = 'Sigue [la guía](../guias/imagen.md).'

test('una card que ofrece inglés enlaza en su skill la guía que dice qué lo sigue', () => {
  const idiomas = ['es-419', 'en']
  const sin = imagen('Hace imágenes.', { idiomas })
  assert.equal(sin.status, 1, sin.salida)
  assert.match(sin.salida, /imagenes[\s\S]*ofrece otro idioma/)
  const con = imagen(ENLACE, { idiomas })
  assert.equal(con.status, 0, con.salida)
  // En un estilo de video es la de los videos.
  const video = (md: string) =>
    correr([{ id: 'imagenes', produce: 'video', voz: false, idiomas }], {
      'video-base/IDIOMA.md': '`Idioma: inglés (en)`',
      'imagenes/SKILL.md': `\`Formato: vertical\`, \`Duración: 45 s\`, \`Serie: x\`, \`Idioma: inglés\`. ${IMAGENES} ${md}`
    })
  assert.match(video('').salida, /ofrece otro idioma y no enlaza video-base\/IDIOMA\.md/)
  assert.equal(video('[El idioma](../video-base/IDIOMA.md).').status, 0)
})

test('un idioma que Hermit no conoce se dice', () => {
  const r = imagen(ENLACE, { idiomas: ['es-419', 'fr'] })
  assert.equal(r.status, 1, r.salida)
  assert.match(r.salida, /fr/)
})

test('lo que no es video sigue la guía de su tipo, y ninguna de las de video', () => {
  const sin = imagen(`${IMAGENES} \`Formato: 1:1\``)
  assert.equal(sin.status, 1, sin.salida)
  assert.match(sin.salida, /No enlaza guias\/imagen\.md/)
  const deVideo = imagen(`${ENLACE} Y [Flow](../video-base/FLOW.md).`, {}, { 'video-base/FLOW.md': '# Flow' })
  assert.equal(deVideo.status, 1, deVideo.salida)
  assert.match(deVideo.salida, /skills\/imagenes\/SKILL\.md[\s\S]*video-base\/FLOW\.md/)
  // La misma guía no la puede mandar a leer su propia guía, y los scripts de la base sí valen: son código.
  const guia = imagen(ENLACE, {}, { 'guias/imagen.md': `${GUIA['guias/imagen.md']} Ver video-base/PORTADA.md.` })
  assert.match(guia.salida, /skills\/guias\/imagen\.md[\s\S]*video-base\/PORTADA\.md/)
  assert.equal(imagen(`${ENLACE} Corre video-base/scripts/hoja.mjs.`).status, 0)
})

test('toda guía que nombra una skill existe', () => {
  const r = imagen(`${ENLACE} Y [otra](../guias/cartel.md).`)
  assert.equal(r.status, 1, r.salida)
  assert.match(r.salida, /guias\/cartel\.md/)
  const deVideo = correr([], {
    'video-top/SKILL.md': '[a](../video-base/CONVERSAR.md)',
    'video-base/CONVERSAR.md': '`NO_HAY.md`, video-base/NO_HAY.md'
  })
  assert.match(deVideo.salida, /skills\/video-base\/CONVERSAR\.md[\s\S]*video-base\/NO_HAY\.md/)
})

test('cada línea que puede mandar una card está dicha en su skill o en una guía que enlaza', () => {
  const card = { id: 'top', produce: 'video', musica: true, clips: true }
  const guias = {
    'video-base/FLOW.md': `${IMAGENES} \`Clips: genéralos\``,
    'video-base/LEEME.md': '`Serie: x`, `Duración: 45 s`'
  }
  const skill = '`Formato: horizontal`. [Flow](../video-base/FLOW.md). [Léeme](../video-base/LEEME.md).'
  const r = correr([card], { ...guias, 'top/SKILL.md': skill })
  assert.equal(r.status, 1, r.salida)
  // LEEME.md es el índice de la base: nombrarlas ahí no es decir qué hacer con ellas.
  for (const linea of ['Duración:', 'Serie:', 'Voz:', 'Música:'])
    assert.match(r.salida, new RegExp(`top[^\\n]*\\n[^\\n]*${linea}`))
  for (const linea of ['Formato:', 'Clips:', 'Imágenes:', 'Idioma:', 'Elenco:', 'Marca:'])
    assert.doesNotMatch(r.salida, new RegExp(`«${linea}`))
  // Con decir uno de los valores no basta: «Sin música» y Gemini también llegan.
  const media = correr([{ ...card, clips: false }], {
    'top/SKILL.md':
      '`Formato: horizontal`, `Duración: 45 s`, `Serie: x`, `Voz: genérala tú en AI Studio`, `Voz: genérala tú con Fish Audio`, `Voz: la manda el usuario`, `Música: de fondo`, `Imágenes: genéralas en Google Flow`, `Imágenes: con ChatGPT`'
  })
  assert.match(media.salida, /«Música: ninguna»/)
  assert.match(media.salida, /«Imágenes: genéralas con Gemini»/)
  assert.doesNotMatch(media.salida, /«Voz:|«Música: de fondo»|ChatGPT»/)
})

test('una card sin voz no manda la línea «Voz:» ni tiene que decirla; la de Clips, solo si se elige una', () => {
  const skill = { 'top/SKILL.md': `\`Formato: horizontal\`, \`Duración: 45 s\`, \`Serie: x\`. ${IMAGENES}` }
  assert.match(correr([{ id: 'top', produce: 'video' }], skill).salida, /«Voz: la manda el usuario»/)
  const sin = correr([{ id: 'top', produce: 'video', voz: false }], skill)
  assert.equal(sin.status, 0, sin.salida)
  const cards = JSON.parse(readFileSync(join(REPO, 'cards.json'), 'utf8')) as Card[]
  // Un clip suena con la voz de su video; la que se elige es la de lo que se narra encima.
  assert.equal(lineaVoz(cards.find((c) => c.id === 'video-clips')!, ''), '')
})

test('la card de un elenco la responde la skill de su principal', () => {
  const lineas = `\`Formato: horizontal\`, \`Duración: 45 s\`, \`Serie: x\`, \`Elenco: frutas\`. ${IMAGENES}`
  const cards = [
    { id: 'novela', produce: 'video', voz: false, elencos: [{ id: 'frutas', card: 'fruti' }] },
    { id: 'fruti', produce: 'video', voz: false }
  ]
  const r = correr(cards, { 'novela/SKILL.md': lineas, 'fruti/SKILL.md': 'Ver la novela.' })
  assert.equal(r.status, 0, r.salida)
})

test('las guías viajan con la app instalada, como la base de los videos', () => {
  const compilar = readFileSync(join(REPO, 'scripts', 'compilar.mjs'), 'utf8')
  const base = /const SKILLS_BASE = \[([^\]]*)\]/.exec(compilar)?.[1] ?? ''
  assert.ok(base.includes("'video-base'") && base.includes("'guias'"), base)
})
