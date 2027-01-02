import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { rutaPython } from './medios.ts'

/*
 * La voz de verdad contra el guion (#847): quien transcribe escribe «74» donde el guion dice «Setenta y cuatro», y se come
 * los signos. Un momento anclado ahí paraba el video, y los subtítulos salían sin la puntuación del guion.
 */

const SKILLS = join(import.meta.dirname, '..', 'skills')
const SCRIPTS = join(SKILLS, 'video-base', 'scripts')
const python = rutaPython()
const skip = Boolean(spawnSync(python, ['--version']).error)

function py(codigo: string, entra: unknown) {
  const cabeza = `import json, sys\nsys.path.insert(0, ${JSON.stringify(SCRIPTS)})\nentra = json.load(sys.stdin)\n`
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', cabeza + codigo], {
    input: JSON.stringify(entra),
    encoding: 'utf8'
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

test('un momento encuentra su cifra, la diga con letras o con números', { skip }, () => {
  const casos: [string, string, number][] = [
    ['Setenta y cuatro', 'El 74, casi', 1],
    ['74', 'El setenta y cuatro, casi', 1],
    ['Setenta y cuatro: casi', '74, casi tres cuartos', 0],
    ['25,000 libras', 'le dio veinticinco mil libras', 2],
    ['veinticinco mil', 'le dio 25,000 libras', 2],
    ['2 de cada 100', 'apenas dos de cada cien', 1],
    ['dos de cada cien', 'apenas 2 de cada 100', 1],
    ['cuatro y medio', 'fueron 4.5 meses', 1],
    ['4.5 meses', 'fueron cuatro y medio meses', 1],
    ['4.5 millones', 'hay cuatro punto cinco millones', 1],
    ['74 %', 'el setenta y cuatro por ciento', 1],
    ['twenty-one', 'about 21 miles', 1],
    // Lo que no se dijo sigue sin encontrarse.
    ['setenta y cinco', 'El 74, casi', -1],
    ['cuatro', 'El 74, casi', -1]
  ]
  const da = py(
    'from momentos import busca, palabras_de\nprint(json.dumps([busca(palabras_de(v), g) for g, v, _ in entra]))',
    casos
  )
  assert.deepEqual(
    da,
    casos.map((c) => c[2])
  )
})

type Segmento = { start: number; end: number; text: string }
const corregir = (segmentos: Segmento[], guion: string, corrige: object | null = null, idioma = 'es-419'): Segmento[] =>
  py('from segun_guion import corregir\nprint(json.dumps(corregir(*entra)))', [segmentos, corrige, guion, idioma])
const dice = (ss: Segmento[]) => ss.map((s) => s.text).join(' ')
/** Una frase, con un segmento por palabra como los da el alineador. */
const sueltas = (frase: string): Segmento[] =>
  frase.split(' ').map((text, i) => ({ start: i * 0.3, end: i * 0.3 + 0.25, text }))

test('los subtítulos llevan las palabras y los signos del guion', { skip }, () => {
  const guion = 'Setenta y cuatro: casi tres cuartos. ¿Y si se cortaran todos? Arriba, una rueda vigila.'
  const voz = [
    { start: 0, end: 2, text: '74, casi tres cuartos.' },
    { start: 2.2, end: 6, text: 'Y si se cortarán todos, Arriba, una rueda vigila.' }
  ]
  const sale = corregir(voz, guion)
  assert.equal(dice(sale), guion)
  assert.equal(sale[0].start, 0)
  assert.equal(sale.at(-1)?.end, 6)
  assert.ok(sale.every((s, i) => s.end > s.start && (!i || s.start >= sale[i - 1].end - 1e-6)))
  // Lo que se escribe igual se queda como vino, con su tiempo.
  const igual = [{ start: 1, end: 2, text: 'una rueda vigila.' }]
  assert.deepEqual(corregir(igual, guion), igual)
  // Con una palabra por segmento, la cifra dura lo que duró.
  const cifra = corregir(sueltas('le ofreció veinticinco mil libras, no'), 'Le ofreció 25,000 libras. No.')
  assert.equal(dice(cifra), 'Le ofreció 25,000 libras. No.')
  assert.deepEqual([cifra[2].start.toFixed(2), cifra[2].end.toFixed(2)], ['0.60', '1.15'])
})

test('si la voz dijo otra cosa, los subtítulos dicen lo que dijo la voz', { skip }, () => {
  const guion = 'Nadie lo esperaba: 30 personas entraron al banco, y salieron ricas. Fin.'
  const voz = 'nadie lo sabía, 40 personas entraron al banco.'
  assert.equal(dice(corregir(sueltas(voz), guion)), 'Nadie lo sabía, 40 personas entraron al banco.')
})

test('`corrige` sigue valiendo, también sin guion', { skip }, () => {
  const voz = [{ start: 0, end: 2, text: 'la marca alvor cerró' }]
  assert.equal(dice(corregir(voz, 'La marca Albor cerró.', { alvor: 'Albor' })), 'La marca Albor cerró.')
  assert.equal(dice(corregir(voz, '', { alvor: 'Albor' })), 'la marca Albor cerró')
})

test('los decimales van con punto en toda la pantalla, y lo que no es un decimal no cambia', { skip }, () => {
  const voz = [{ start: 0, end: 3, text: 'miden apenas 1.3 centímetros, y pesan 2,5 kilos' }]
  assert.equal(
    dice(corregir(voz, 'Miden apenas 1,3 centímetros, o menos.')),
    'Miden apenas 1.3 centímetros, y pesan 2.5 kilos'
  )
  const textos = {
    a: '1,3 cm',
    b: '$9,99',
    c: '12,500 pesos',
    d: '3.4.2026',
    e: '1,2,3',
    f: 'fotos/1,3.jpg',
    g: 'foto-1,3.jpg',
    h: [{ t: '−2,5 °C' }]
  }
  assert.deepEqual(py('from numeros import con_punto\nprint(json.dumps(con_punto(entra)))', textos), {
    ...textos,
    a: '1.3 cm',
    b: '$9.99',
    h: [{ t: '−2.5 °C' }]
  })
})

test('la regla del gigante escribe sus decimales como los subtítulos', { skip }, async () => {
  const { marcas } = await import('../skills/por-dentro/plantilla/src/gigante/mide.ts')
  assert.deepEqual(marcas(0.013).dice, ['0', '0.5', '1'])
  const componentes = JSON.stringify(join(SKILLS, 'por-dentro', 'components'))
  const mide = py(
    `sys.path.insert(0, ${componentes})\nfrom gigante import de_medida\nprint(json.dumps([de_medida(0.013, i) for i in entra]))`,
    ['es-419', 'en']
  )
  assert.deepEqual(mide, ['1.3 CENTÍMETROS', '1.3 CENTIMETERS'])
})

test('todo estilo que transcribe su voz la pasa por el guion', () => {
  const sin: string[] = []
  // video-propio no tiene guion: su voz la trae el usuario ya hecha.
  for (const skill of readdirSync(SKILLS).filter((s) => !['video-base', 'video-propio'].includes(s)))
    for (const carpeta of ['scripts', 'components']) {
      let archivos: string[] = []
      try {
        archivos = readdirSync(join(SKILLS, skill, carpeta)).filter((f) => f.endsWith('.py'))
      } catch {
        continue
      }
      for (const f of archivos)
        for (const renglon of readFileSync(join(SKILLS, skill, carpeta, f), 'utf8').split('\n'))
          if (/segmentos_de\(/.test(renglon) && !/corregir\(segmentos_de\(.*(guion|texto)/.test(renglon))
            sin.push(`${skill}/${carpeta}/${f}`)
    }
  assert.deepEqual(sin, [])
})
