import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type AjusteClip,
  ajusteBase,
  type ClipRecorte,
  calcularPosiciones,
  piezasDeAudio
} from '../../shared/recortes.ts'
import { separarAudioDeClip } from '../../shared/recortes-acciones.ts'
import { fundidosDeTramo, nivelEn, type Onda, picoEntre, sonidoDeTramo, type TramoDeOnda } from './onda-clip.ts'

const clip = (nombre: string, s: number): ClipRecorte => ({
  ...ajusteBase(),
  nombre,
  ruta: `${nombre}.mp4`,
  duracion: s,
  hasta: s
})
/** 8 s de fuente: fuerte los 3 primeros segundos y en silencio el resto. */
const FUERTE_AL_INICIO: Onda = { porSegundo: 50, picos: Array.from({ length: 400 }, (_, i) => (i < 150 ? 200 : 0)) }
const PAREJA: Onda = { porSegundo: 50, picos: Array(400).fill(200) }
const PASO = 0.1

type Dibujo = { t: number; pico: number; ganancia: number }[]

/** Las columnas de un tramo que empieza en `en`, cada `PASO` segundos de la línea. */
function columnas(onda: Onda, en: number, tramo: TramoDeOnda): Dibujo {
  const n = Math.round((tramo.fin - tramo.inicio) / (tramo.velocidad ?? 1) / PASO)
  const sonido = sonidoDeTramo(tramo)
  return Array.from({ length: n }, (_, k) => ({ t: en + k * PASO, ...nivelEn(onda, sonido, k * PASO, PASO) }))
}

/** La onda del audio enlazado de `esc-01`, como la arma `audiosMostrados` del Editor. */
function enlazado(onda: Onda, a: Partial<AjusteClip>, clips = [clip('esc-01', 8)]): Dibujo {
  const pos = calcularPosiciones(clips, { 'esc-01': a })
  return piezasDeAudio(pos, { 'esc-01': a })
    .filter((p) => p.nombre === 'esc-01')
    .flatMap((p) => columnas(onda, p.en, { ...p, volumen: a.volumen, ...fundidosDeTramo(pos, p, a) }))
}

/** La onda del mismo audio ya separado: una pista por tramo. */
function separado(onda: Onda, a: Partial<AjusteClip>): Dibujo {
  const ajuste = { ...ajusteBase(), ...a }
  const pos = calcularPosiciones([clip('esc-01', 8)], { 'esc-01': ajuste })
  const { pistas } = separarAudioDeClip(pos, 'esc-01', 'clips/esc-01.mp4', ajuste, (k) => `a${k}`)
  return pistas.flatMap((p) => columnas(onda, p.en, p))
}

/** De dónde a dónde de la línea se ve onda. */
function fuerte(d: Dibujo): [number, number] {
  const con = d.filter((c) => c.pico > 0).map((c) => c.t)
  return [Number(con[0].toFixed(2)), Number((con[con.length - 1] + PASO).toFixed(2))]
}

const CASOS: [string, Partial<AjusteClip>, [number, number]][] = [
  ['hacia adelante', {}, [0, 3]],
  ['hacia adelante, con un corte dentro', { quita: [[1, 2]] }, [0, 2]],
  ['hacia adelante, a 2×', { velocidad: 2 }, [0, 1.5]],
  ['al revés', { reversa: true }, [5, 8]],
  ['al revés, con un corte dentro', { reversa: true, quita: [[1, 2]] }, [5, 7]],
  ['al revés, a 2×', { reversa: true, velocidad: 2 }, [2.5, 4]],
  ['al revés, con un corte dentro y a 2×', { reversa: true, quita: [[1, 2]], velocidad: 2 }, [2.5, 3.5]]
]
for (const [nombre, ajuste, donde] of CASOS) {
  test(`la onda está donde suena: ${nombre}`, () => {
    assert.deepEqual(fuerte(enlazado(FUERTE_AL_INICIO, ajuste)), donde, 'enlazada')
    assert.deepEqual(fuerte(separado(FUERTE_AL_INICIO, ajuste)), donde, 'separada')
  })
}

const ganancias = (d: Dibujo) => new Map(d.map((c) => [Number(c.t.toFixed(1)), Number(c.ganancia.toFixed(3))]))

for (const reversa of [false, true]) {
  test(`los fundidos van una vez por bloque${reversa ? ', al revés' : ''}: los tramos de dentro no los repiten`, () => {
    // Suena 0–2, 3–5 y 6–8 de la fuente: 6 s seguidos, con las uniones en 2 y 4.
    const g = ganancias(
      enlazado(PAREJA, {
        reversa,
        quita: [
          [2, 3],
          [5, 6]
        ],
        fadeIn: 1,
        fadeOut: 1
      })
    )
    assert.deepEqual([g.get(0), g.get(0.5), g.get(1)], [0, 0.5, 1])
    for (const t of [1.9, 2, 2.1, 3.9, 4, 4.1]) assert.equal(g.get(t), 1, `en ${t} s no hay fundido`)
    assert.deepEqual([g.get(5), g.get(5.5), g.get(5.9)], [1, 0.5, 0.1])
  })
}

test('un fundido más largo que el primer tramo sigue en el segundo', () => {
  const g = ganancias(enlazado(PAREJA, { quita: [[1, 2]], fadeIn: 2 }))
  assert.deepEqual([g.get(0.5), g.get(1), g.get(1.5), g.get(2)], [0.25, 0.5, 0.75, 1])
})

test('cada bloque de un clip partido lleva sus fundidos', () => {
  const g = ganancias(enlazado(PAREJA, { cortes: [{ t: 4 }], fadeIn: 1, fadeOut: 1 }))
  assert.deepEqual([g.get(0), g.get(3.5), g.get(4), g.get(4.5), g.get(7.5)], [0, 0.5, 0, 0.5, 0.5])
})

test('sin fundidos no se dibuja ninguno, ni los que `unir.py` pone solo; el volumen, sí', () => {
  for (const c of enlazado(PAREJA, { volumen: 0.5 }, [clip('esc-01', 8), clip('esc-02', 4)]))
    assert.equal(c.ganancia, 0.5)
})

test('el pico de una columna: el mayor de su trozo, uno como mínimo y nada fuera del archivo', () => {
  const onda: Onda = { porSegundo: 10, picos: [1, 9, 3, 4] }
  assert.equal(picoEntre(onda, 0, 0.3), 9)
  assert.equal(picoEntre(onda, 0.25, 0.26), 3)
  assert.equal(picoEntre(onda, -0.2, 0.05), 1)
  assert.equal(picoEntre(onda, 0.5, 0.9), 0)
})
