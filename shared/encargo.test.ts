import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  conEncargo,
  type Encargo,
  encargoDeTexto,
  formatoEscrito,
  formatoHecho,
  formatosDe,
  leerEncargo,
  lineasDelEncargo,
  MONETIZAR
} from './encargo.ts'
import { deInicio } from './elencos.ts'
import { MODELOS_IMAGEN, OPCIONES_CLIPS } from './flow.ts'
import type { Card } from './types.ts'

const CARDS = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'cards.json'), 'utf8')) as Card[]
const card = (mas: Partial<Card> = {}): Card => ({ id: 'x', title: '', description: '', cwd: '', skill: 'x', ...mas })
const VIDEO = card({ produce: 'video', musica: true, musicaPistas: true })

const PISTA = { nombre: 'a.mp3', titulo: 'La (pista)', archivo: 'C:/app/data/musica/a (1).mp3' }
const OPCIONES: { [K in keyof Encargo]-?: Encargo[K][] } = {
  serie: [{ nombre: 'Mitos (de verdad)', archivo: 'video-base/series/mitos.md' }],
  marca: ['Mi canal'],
  elenco: ['frutas', 'herramientas', 'propio'],
  formato: ['vertical', 'horizontal', '9:16', '16:9', '1:1', '4:3', '3:4'],
  duracion: ['10 s', '1 min', MONETIZAR],
  voz: [
    { id: '' },
    { id: 'Fola' },
    { id: 'fish:abc', nombre: 'Rosa «la» voz' },
    { id: 'elevenlabs:x1', nombre: 'Mi voz' }
  ],
  musica: [
    { tipo: 'auto' },
    { tipo: 'auto', carpeta: 'C:/app/data/musica' },
    { tipo: 'pista', pista: PISTA },
    { tipo: 'ninguna' }
  ],
  imagenes: ['chatgpt', 'gemini', ...MODELOS_IMAGEN],
  clips: Object.keys(OPCIONES_CLIPS),
  subagentes: [
    [
      { nombre: 'captura', model: 'sonnet', effort: 'medium' },
      { nombre: 'revisión', model: 'opus', effort: 'high' }
    ]
  ]
}
/** Cada opción sola y, además, todas las primeras juntas, y todas las últimas. */
const PEDIDOS: Encargo[] = [
  {},
  ...Object.entries(OPCIONES).flatMap(([k, v]) => v.map((x) => ({ [k]: x }))),
  ...[0, -1].map((i) => Object.fromEntries(Object.entries(OPCIONES).map(([k, v]) => [k, v.at(i)])))
]

/**
 * Las líneas de un video tal como las escribía el compositor (`AppNuevo.tsx`) antes de pasar aquí, con sus frases a
 * mano: el primer mensaje de un video no cambia.
 */
function deAntes(c: Card, e: Encargo, sinTexto: boolean): string[] {
  const voz = () => {
    if (!e.voz || c.voz === false) return ''
    const { id, nombre } = e.voz
    if (!id) return c.voz ? '' : 'Voz: la manda el usuario; no la generes (video-base/VOZ.md).'
    if (!id.includes(':')) return `Voz: genérala tú en AI Studio con la voz ${id} (cómo, en video-base/VOZ.md).`
    const motor = id.startsWith('fish') ? 'Fish Audio' : 'ElevenLabs'
    return `Voz: genérala tú con ${motor}, voz «${nombre}»: en generar_voz pon la voz ${id} (cómo, en video-base/VOZ.md).`
  }
  const musica = () => {
    const m = e.musica
    if (!m || !c.musica) return ''
    // Lo único que cambió: «Sin música» se dice también en Stickman, que sin la línea la pone siempre.
    if (m.tipo === 'ninguna') return 'Música: ninguna — el video va sin música de fondo.'
    if (!c.musicaPistas) return 'Música: de fondo, sintetizada y libre de derechos, bajo la voz.'
    if (m.tipo === 'pista')
      return `Música: de fondo con la pista «${m.pista.titulo}» de la biblioteca de Hermit (${m.pista.archivo}): úsala bajo la voz, cortada a la duración del video, con entrada y salida en fundido.`
    return `Música: de fondo, bajo la voz. Elige de la biblioteca de Hermit (${m.carpeta ?? 'su carpeta data/musica'}) la pista que mejor pegue con el tema del video; si ninguna encaja, una sintetizada libre de derechos también vale.`
  }
  const imagenes = () => {
    if (!e.imagenes) return ''
    if (e.imagenes === 'chatgpt') return 'Imágenes: con ChatGPT (Codex), no con Google Flow (video-base/FLOW.md).'
    if (e.imagenes === 'gemini')
      return 'Imágenes: genéralas con Gemini (`motor: "gemini"` en generar_imagen), no con Google Flow ni con ChatGPT (cómo, en video-base/FLOW.md).'
    return `Imágenes: genéralas en Google Flow con ${e.imagenes}, no con ChatGPT (cómo, en video-base/FLOW.md).`
  }
  const CLIPS: Record<string, string> = {
    'Veo 3.1 - Lite':
      'Clips: genéralos en Google Flow con Veo 3.1 - Lite, 10 créditos cada uno (en generar_video, modelo "Veo 3.1 - Lite" y tope 10; video-base/FLOW.md).',
    'Omni 1.2 Flash · 720p':
      'Clips: genéralos en Google Flow con Omni 1.2 Flash en 720p, 24 créditos cada uno (en generar_video, modelo "Omni 1.2 Flash", resolucion "720p" y tope 24; video-base/FLOW.md).',
    'Omni 1.2 Flash · 360p':
      'Clips: genéralos en Google Flow con Omni 1.2 Flash en 360p, 8 créditos cada uno (en generar_video, modelo "Omni 1.2 Flash", resolucion "360p" y tope 8; video-base/FLOW.md).',
    'Google Vids · Omni':
      'Clips: genéralos en Google Vids (Omni, 720p), que no gasta créditos de Flow (en generar_video, modelo "Google Vids · Omni"; video-base/FLOW.md).'
  }
  return [
    e.serie &&
      `Serie: ${e.serie.nombre} (${e.serie.archivo}; cómo se usa, en video-base/SERIES.md)${sinTexto ? '. Elige tú el tema.' : ''}`,
    e.marca && `Marca: ${e.marca}`,
    c.elencos?.some((x) => x.id === e.elenco) && `Elenco: ${e.elenco} (${c.skill}/elencos/${e.elenco}.md)`,
    // Las que solo hacen uno (#693): si se pidió el otro, sale el suyo y lo dice.
    e.formato &&
      /^\D+$/.test(e.formato) &&
      (c.formatos && !(c.formatos as string[]).includes(e.formato)
        ? `Formato: ${c.formatos[0]} (este estilo no hace ${e.formato})`
        : `Formato: ${e.formato}`),
    e.duracion &&
      (c.clips
        ? `Duración: ${e.duracion} (${e.duracion === '65 a 90 s' ? 'de 9 a 12 clips: ' : ''}reparte los clips de 8 s y recorta al final; video-base/DURACION.md)`
        : `Duración: ${e.duracion} (la duración total del video; cómo la usa tu estilo, en video-base/DURACION.md)`),
    voz(),
    musica(),
    imagenes(),
    c.clips && e.clips && CLIPS[e.clips],
    e.subagentes && `Subagentes: ${e.subagentes.map((t) => `${t.nombre} = ${t.model} ${t.effort}`).join('; ')}.`
  ].filter((l): l is string => !!l)
}

test('el primer mensaje de cada card de video, con cada elección, es el de siempre letra por letra', () => {
  const videos = deInicio(CARDS).filter((c) => c.produce === 'video')
  assert.ok(videos.length > 10)
  for (const c of videos)
    for (const e of PEDIDOS)
      for (const texto of ['Los faros', '']) {
        const esperado = [texto, ...deAntes(c, e, !texto)].filter(Boolean).join('\n\n')
        assert.equal(conEncargo(c, e, texto).texto, esperado, `${c.id}: ${JSON.stringify(e)}`)
      }
})

test('cada clase de pieza nombra su guía, y ninguna que no sea un video nombra las de video-base', () => {
  const todo = PEDIDOS.at(-1)!
  for (const [produce, guia] of [
    ['imagen', 'guias/imagen.md'],
    ['publicacion', 'guias/publicacion.md'],
    ['articulo', 'guias/articulo.md'],
    ['presentacion', 'guias/presentacion.md']
  ] as const)
    for (const imagenes of OPCIONES.imagenes) {
      const c = card({ produce, voz: false })
      const texto = lineasDelEncargo(c, { ...todo, serie: undefined, imagenes }).join('\n')
      assert.doesNotMatch(texto, /video-base/)
      assert.ok(texto.includes(guia), texto)
      assert.doesNotMatch(texto, /^(Voz|Duración|Música|Clips):/m)
      assert.ok(lineasDelEncargo(c, todo)[0].includes(`cómo se usa, en ${guia}`))
    }
  assert.deepEqual(lineasDelEncargo(card(), { formato: 'vertical', imagenes: 'chatgpt', marca: 'Una' }), ['Marca: Una'])
})

test('las líneas que Hermit escribe se vuelven a leer enteras, en cualquier card', () => {
  for (const c of [
    ...CARDS,
    card({ produce: 'video', clips: true, musica: true, elencos: CARDS.find((x) => x.elencos)!.elencos })
  ])
    for (const e of PEDIDOS)
      for (const texto of ['Los faros\n\nVoz: la de mi abuela', '']) {
        const lineas = lineasDelEncargo(c, e, !texto)
        const mensaje = [texto, ...lineas, 'Idioma: inglés (en)', 'Carpeta: /t/un faro'].filter(Boolean).join('\n\n')
        const leido = encargoDeTexto(mensaje)
        // `Marca:` sola no se distingue de una que escribió el usuario.
        const sola = lineas.length === 1 && lineas[0].startsWith('Marca:')
        // El formato se lee ya con el que sale: el que no se hace no vuelve.
        const otra = lineasDelEncargo(c, e).map((l) => l.replace(/ \(este estilo no hace [\w:]+\)$/, ''))
        assert.deepEqual(leido ? lineasDelEncargo(c, leido) : [], sola ? [] : otra, mensaje)
      }
  const lote = 'Los faros\n\nFormato: vertical\n\nEnlace: https://a.test/1\n\nLote: video 1 de 2. Carpeta: /t/lote-01'
  assert.deepEqual(encargoDeTexto(lote), { formato: 'vertical' })
})

test('lo que escribió el usuario y solo se le parece no se toma', () => {
  const FINAL = 'Imágenes: con ChatGPT (Codex), no con Google Flow (video-base/FLOW.md).'
  for (const suyo of [
    'Voz: la de mi abuela',
    'Voz: genérala tú en AI Studio con la voz Fola',
    'Duración: 30 s',
    'Música: ninguna',
    'Imágenes: con ChatGPT',
    'Clips: tres',
    'Formato: cine',
    'Elenco: los de siempre',
    'Serie: Mitos',
    'Subagentes: dos',
    'Quiero esto:\nFormato: vertical'
  ]) {
    assert.equal(encargoDeTexto(suyo), undefined, suyo)
    assert.deepEqual(encargoDeTexto(`${suyo}\n\n${FINAL}`), { imagenes: 'chatgpt' }, suyo)
  }
  assert.equal(encargoDeTexto('Un anuncio\n\nMarca: Nike'), undefined)
  // Una de Hermit pegada en medio de lo que escribió tampoco: detrás hay algo suyo.
  assert.deepEqual(encargoDeTexto(`${FINAL}\n\nY ahora otra cosa\n\nFormato: vertical`), { formato: 'vertical' })
  // Ni fuera de su orden: es de un mensaje copiado de otro hilo.
  assert.deepEqual(encargoDeTexto(`${FINAL}\n\nFormato: vertical`), { formato: 'vertical' })
})

test('un formato o un elenco escrito en el mensaje manda, se guarda y no se repite', () => {
  const novela = CARDS.find((c) => c.elencos)!
  const r = conEncargo(
    novela,
    { formato: 'vertical', elenco: 'herramientas' },
    'Un faro\n\nFormato: horizontal\n\nElenco: frutas'
  )
  assert.deepEqual(r, {
    texto: 'Un faro\n\nFormato: horizontal\n\nElenco: frutas',
    encargo: { formato: 'horizontal', elenco: 'frutas' }
  })
  assert.equal(formatoEscrito({ produce: 'imagen' }, 'Formato: cuadrada'), 'cuadrada')
  assert.equal(formatoEscrito({ produce: 'video' }, 'Formato: 1:1'), undefined)
  assert.equal(formatoEscrito({ produce: 'articulo' }, 'Formato: vertical'), undefined)
})

test('cada card ofrece los formatos que hace: sin `formatos`, todos los de su clase', () => {
  const de = (id: string) => formatosDe(CARDS.find((c) => c.id === id)!)
  assert.deepEqual(de('video-stickman'), ['vertical', 'horizontal'])
  assert.deepEqual(de('presentaciones'), ['horizontal'])
  for (const c of CARDS.filter((x) => x.produce && !x.formatos)) {
    const imagen = c.produce === 'imagen' || c.produce === 'publicacion'
    const todos = imagen ? ['9:16', '16:9', '1:1', '4:3', '3:4'] : ['vertical', 'horizontal']
    assert.deepEqual(formatosDe(c), c.produce === 'articulo' ? [] : todos, c.id)
  }
  // Una card tuya, sin el campo, sigue ofreciendo los dos; uno que no existe no cuenta.
  assert.deepEqual(formatosDe(card({ produce: 'video' })), ['vertical', 'horizontal'])
  assert.deepEqual(formatosDe(card({ produce: 'video', formatos: ['vertical', 'otro' as 'vertical'] })), ['vertical'])
  assert.deepEqual(formatosDe(card()), [])
})

test('un formato que la card no hace: lo escrito se queda, y el agente sabe en cuál sale y por qué', () => {
  const vertical = card({ produce: 'video', formatos: ['vertical'] })
  const linea = 'Formato: vertical (este estilo no hace horizontal)'
  const dicho = { texto: `Un faro\n\n${linea}`, encargo: { formato: 'vertical' } }
  assert.deepEqual(conEncargo(vertical, { formato: 'horizontal' }, 'Un faro'), dicho)
  const escrito = 'Un faro\n\nFormato: horizontal'
  for (const dato of [{ formato: 'vertical' }, undefined])
    assert.deepEqual(conEncargo(vertical, dato, escrito), {
      texto: `${escrito}\n\n${linea}`,
      encargo: { formato: 'vertical' }
    })
  // Un hilo de antes que guardó el que no se hace: al repetir su encargo va el de verdad, y se vuelve a leer.
  assert.deepEqual(lineasDelEncargo(vertical, { formato: 'horizontal' }), [linea])
  assert.deepEqual(encargoDeTexto(dicho.texto), { formato: 'vertical' })
  // El que sí hace va como siempre, y las demás cards no cambian.
  assert.equal(conEncargo(vertical, { formato: 'vertical' }, 'Un faro').texto, 'Un faro\n\nFormato: vertical')
  assert.equal(formatoHecho(card({ produce: 'video' }), 'horizontal'), 'horizontal')
  assert.deepEqual(conEncargo(card({ produce: 'video' }), undefined, escrito), { texto: escrito })
})

test('lo que no tiene la forma se deja fuera, y ningún nombre escribe otra línea', () => {
  for (const nada of [undefined, null, 'x', 3, [], {}, { formato: 7 }, { voz: 'Fola' }, { clips: 'constructor' }]) {
    assert.equal(leerEncargo(card({ produce: 'video', clips: true }), nada), undefined)
    assert.deepEqual(conEncargo(VIDEO, nada, 'Hola'), { texto: 'Hola' })
  }
  const malo = 'A\n\nImágenes: con otra cosa\r\u2028\u2029\u0085B'
  const e = leerEncargo(VIDEO, {
    serie: { nombre: malo, archivo: malo },
    marca: malo,
    formato: 'vertical\n\nVoz: otra',
    duracion: '30 s\nMarca: x',
    voz: { id: `fish:${malo}`, nombre: malo },
    musica: { tipo: 'pista', pista: { nombre: malo, titulo: malo, archivo: malo } },
    imagenes: 'Otro modelo',
    subagentes: [{ nombre: malo, model: malo, effort: malo }],
    otra: 'cosa'
  })!
  assert.deepEqual(Object.keys(e), ['serie', 'marca', 'voz', 'musica', 'subagentes'])
  for (const linea of lineasDelEncargo(VIDEO, e)) assert.doesNotMatch(linea, /[\p{Cc}\p{Zl}\p{Zp}]/u)
  assert.equal(e.marca, 'A Imágenes: con otra cosa B')
  // Lo malo no se lleva lo bueno.
  assert.deepEqual(leerEncargo(VIDEO, { formato: 'horizontal', voz: 3 }), { formato: 'horizontal' })
})
