import assert from 'node:assert/strict'
import test from 'node:test'
import { ponerIdioma } from '../shared/idioma.ts'
import { leerEntrega, textosDeEntrega } from './youtube-entrega.ts'

test('no confunde ajustes de rótulos ni listas de revisión con la entrega editorial posterior', () => {
  const r = leerEntrega(
    '- **Título:** ' +
      'El montaje y sus letras '.repeat(8) +
      '\n- **Miniatura:** sale de la misma página con otra cámara.\n\n## Revisión\n1. **Contraste de valor:** detalles.\n\n## Entrega\n- **Título de YouTube (el del encargo):** «Dame 30 minutos y convierto a Claude Code en tu editor de video».\n- **Primera línea de la descripción:** «Los primeros segundos los hizo una skill,\n  sin editor».\n- **Miniatura:** `portadas/youtube.png`. A la izquierda la línea de tiempo,\n  a la derecha la fábrica.'
  )
  assert.equal(r.titulo, 'Dame 30 minutos y convierto a Claude Code en tu editor de video')
  assert.ok(r.miniatura.includes('A la izquierda'))
  assert.ok(r.descripcion.includes('sin editor'))
  assert.deepEqual(r.alternativas, [])
})

test('lee secciones Markdown completas y sus alternativas editoriales', () => {
  const r = leerEntrega(
    '## Título\n**Una app hecha con Claude**\n\n## Alternativas\n1. **Claude hizo mi editor**\n2. **Probé automatizar mis videos**\n\n## Miniatura\nUna línea de tiempo tachada.\nTexto: 30 MIN\n\n## Descripción\nUna prueba real.'
  )
  assert.equal(r.titulo, 'Una app hecha con Claude')
  assert.equal(r.alternativas.length, 2)
  assert.ok(r.miniatura.includes('Texto: 30 MIN'))
})

test('recupera el título de YouTube y el concepto en viñetas de un informe', () => {
  const r = leerEntrega(
    '- **Título de YouTube (el del encargo):** «Dame 30 minutos y convierto a Claude Code en tu editor de video».\n- **Miniatura:** `portadas/youtube.png`. Una fábrica junto a una línea de tiempo tachada.\n- **TikTok y Shorts:** no aplica.'
  )
  assert.equal(r.titulo, 'Dame 30 minutos y convierto a Claude Code en tu editor de video')
  assert.ok(r.miniatura.includes('Una fábrica'))
  assert.ok(!r.miniatura.includes('TikTok y Shorts'))
})

test('recupera la recomendación explícita del chat sin leer usuarios ni subagentes', () => {
  const textos = textosDeEntrega([
    { t: 'user', text: 'Título: Mi instrucción', at: 0 },
    { t: 'text', id: 'a', delta: 'Título recomendado: ' },
    { t: 'text', id: 'a', delta: '**Probé el Photoshop hecho con IA**\n\nMiniatura: PSD roto y la copia al lado.' },
    { t: 'text', id: 'b', delta: 'Título: Revisión interna', parent: 'subagente' }
  ])
  assert.equal(textos.length, 1)
  const r = leerEntrega(textos[0])
  assert.equal(r.titulo, 'Probé el Photoshop hecho con IA')
  assert.ok(r.miniatura.includes('PSD roto'))
  assert.equal(
    leerEntrega('**Título recomendado**: «Una prueba real»\n\n**Miniatura**: PSD roto.').titulo,
    'Una prueba real'
  )
})

const LEIDA = {
  titulo: 'Claude built my editor',
  alternativas: ['I automated my videos', 'My editor, by AI'],
  descripcion: 'A real test.\n\nWith its source.',
  miniatura: 'A crossed-out timeline.\nText: 30 MIN'
}

test('lee una entrega en inglés como la misma en español, y también mezcladas, esté la app en el que esté', (t) => {
  t.after(() => ponerIdioma('es-419'))
  const entrega = (titulo: string, alternativas: string, miniatura: string, descripcion: string) =>
    `# Entrega\n\n## ${titulo}\n**${LEIDA.titulo}**\n\n## ${alternativas}\n1. **${LEIDA.alternativas[0]}**\n2. “${LEIDA.alternativas[1]}”\n\n${miniatura}\n${LEIDA.miniatura}\n\n## ${descripcion}\n${LEIDA.descripcion}\n`
  for (const app of ['es-419', 'en'] as const) {
    ponerIdioma(app)
    for (const [que, texto] of [
      ['español', entrega('Título', 'Alternativas', '## Miniatura', 'Descripción')],
      ['inglés', entrega('Title', 'Alternatives', '## Thumbnail', 'Description')],
      ['inglés, con otros nombres', entrega('YouTube title', 'Alternative titles', 'Thumbnail:', 'Video description')],
      ['mezclada', entrega('Título', 'Alternatives', 'Thumbnail:', 'Descripción')],
      ['mezclada al revés', entrega('Title', 'Alternativas', '**Miniatura:**', 'Description')]
    ])
      assert.deepEqual(leerEntrega(texto), LEIDA, que)
  }
})

test('recupera en inglés las líneas de un informe, con el título de YouTube antes que el rótulo del montaje', () => {
  const r = leerEntrega(
    '## Subtitles\nBurned in.\n\n- **Title:** the opening card\n- **YouTube title (the requested one):** “Claude built my editor”.\n- **First line of the description:** “A skill made the first seconds,\n  no editor”.\n- **Recommended thumbnail:** `portadas/youtube.png`. A factory.\n- **TikTok and Shorts:** n/a.'
  )
  assert.equal(r.titulo, 'Claude built my editor')
  assert.ok(r.descripcion.includes('no editor'))
  assert.equal(r.miniatura, '`portadas/youtube.png`. A factory.')
})

test('un mensaje con su título en inglés cuenta como entrega; uno que solo habla de títulos, no', () => {
  const mensaje = (id: string, delta: string) => ({ t: 'text' as const, id, delta })
  const entregas = ['## Title\nClaude built my editor', '**Recommended title:** Claude built my editor']
  assert.deepEqual(
    textosDeEntrega([
      mensaje('a', entregas[0]),
      mensaje('b', 'I will change the title card and the subtitles.'),
      mensaje('c', entregas[1])
    ]),
    entregas
  )
})
