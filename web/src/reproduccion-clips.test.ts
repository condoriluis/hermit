// La vista previa de clips de principio a fin, sin navegador: dos videos de mentira que avanzan con el reloj y el
// motor de `reproduccion-clips.ts` cuadro a cuadro (60 por segundo). En cada cuadro se mira qué video se ve delante
// —el de mayor `zIndex` y, a igual, el que va después en la página, como `.monitor`— y si es el que suena. Y lo que
// exporta `unir.py`: dónde empieza cada tramo y el color de cada cuadro de un fundido, como xfade.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type AjusteClip,
  ajusteBase,
  CORTE_SUTIL,
  type ClipRecorte,
  calcularPosiciones
} from '../../shared/recortes.ts'
import {
  type Entorno,
  estadoInicial,
  type EstadoMotor,
  localOutDe,
  mezcla,
  otro,
  paso,
  programaDe,
  type SegProg,
  type Video
} from './reproduccion-clips.ts'

const DUR = 4 // cada clip de prueba dura 4 s
const CUADRO = 1000 / 60

class VideoDePrueba implements Video {
  src = ''
  currentTime = 0
  playbackRate = 1
  paused = true
  style = { opacity: '', transform: '', clipPath: '', filter: '', zIndex: '' }
  constructor(readonly orden: number) {}
  get ended() {
    return this.currentTime >= DUR
  }
  getAttribute(nombre: string) {
    return nombre === 'src' ? this.src || null : null
  }
  play() {
    this.paused = false
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
  avanzar(ms: number) {
    if (!this.paused) this.currentTime = Math.min(DUR, this.currentTime + (ms / 1000) * this.playbackRate)
  }
}

function entorno(): Entorno<VideoDePrueba> & { a: VideoDePrueba; b: VideoDePrueba; blanco: boolean } {
  return {
    blanco: false,
    fondo(blanco) {
      this.blanco = blanco
    },
    a: new VideoDePrueba(0),
    b: new VideoDePrueba(1),
    // Como `aplicarVisual` sin crop, color ni keyframes.
    visual(v, seg, _t, mult = 1, extra = '') {
      v.style.transform = extra
      v.style.clipPath = ''
      v.style.opacity = seg ? String(Math.min(1, Math.max(0, mult))) : '0'
    },
    ganancia() {},
    gananciaClip: () => 1
  }
}

/** Lo que tapa a lo demás: delante va el de mayor `zIndex` y, a igual, el que sigue en la página. */
const apilado = (env: Entorno<VideoDePrueba>) =>
  [env.a, env.b].sort((x, y) => (Number(y.style.zIndex) || 0) - (Number(x.style.zIndex) || 0) || y.orden - x.orden)
/** Lo que se ve: el de delante que no es transparente. */
const visible = (env: Entorno<VideoDePrueba>) => apilado(env).find((v) => Number(v.style.opacity || '1') > 0.5)

/**
 * `n` clips de 4 s seguidos; `uniones[k]` es la transición tras el clip `k` (`''` o sin dar: corte) y `dur` su duración.
 * `fuente` cambia el archivo (la fuente o su proxy).
 */
function programa(
  n: number,
  uniones: string[] = [],
  dur = 0.4,
  fuente = (k: number) => `esc-0${k + 1}.mp4`,
  fin = DUR
): SegProg[] {
  return Array.from({ length: n }, (_, k) => {
    const tipo = k < n - 1 ? (uniones[k] ?? '') : ''
    return {
      clipNombre: `esc-0${k + 1}`,
      src: fuente(k),
      desde: 0,
      fin,
      d: fin,
      vel: 1,
      reversa: false,
      tipo,
      tr: tipo ? dur : 0
    }
  })
}

type Medida = {
  cuadros: number[]
  congelados: string[]
  mal: string[]
  acabo: boolean
  ms: number
  /** El último segundo que se vio de cada tramo, y cuánto le quedaba al empezar su transición. */
  hasta: number[]
  restaban: number[]
}

/** Reproduce `p` desde el principio y anota, por tramo, cuántos cuadros se ven del video que suena. */
function reproducir(p: SegProg[], cambio?: (ms: number, p: SegProg[]) => SegProg[]): Medida {
  const env = entorno()
  const e: EstadoMotor = estadoInicial(0, 0)
  // Como `empezar`: el primer tramo en `a`, el otro oculto.
  env.a.src = p[0].src
  env.a.currentTime = p[0].desde
  env.visual(env.a, p[0], 0)
  env.b.style.opacity = '0'
  void env.a.play()
  const m: Medida = {
    cuadros: p.map(() => 0),
    congelados: [],
    mal: [],
    acabo: false,
    ms: 0,
    hasta: p.map(() => 0),
    restaban: []
  }
  let prog = p
  for (let ms = CUADRO; ms < 60_000; ms += CUADRO) {
    env.a.avanzar(CUADRO)
    env.b.avanzar(CUADRO)
    prog = cambio?.(ms, prog) ?? prog
    const enMezcla = e.blend
    const antes = { i: e.i, local: localOutDe(e, prog[e.i], env[e.cur], ms) }
    if (paso(e, prog, env, ms) === 'fin') {
      m.acabo = true
      m.ms = ms
      break
    }
    const cur = env[e.cur]
    const delante = visible(env)
    if (e.blend && !enMezcla) m.restaban.push(prog[antes.i].d - antes.local)
    if (e.blend) {
      // En la unión, lo que entra va encima (se desliza o se abre sobre lo que sale); en `circleclose`, lo que sale
      // se cierra encima de lo que entra. Los fundidos no dependen del orden.
      const tipo = e.tipo
      const encima = apilado(env)[0]
      const entra = env[otro(e.cur)]
      if (/^slide|circleopen|radial/.test(tipo) && encima !== entra) m.mal.push(`${ms | 0} ms: ${tipo} entra debajo`)
      if (tipo === 'circleclose' && encima !== cur) m.mal.push(`${ms | 0} ms: circleclose sale debajo`)
      continue
    }
    if (delante === cur && !cur.paused) {
      m.cuadros[e.i]++
      m.hasta[e.i] = Math.max(m.hasta[e.i], localOutDe(e, prog[e.i], cur, ms))
    } else
      m.congelados.push(
        `${ms | 0} ms, tramo ${e.i}: se ve ${delante === cur ? 'el que suena, en pausa' : 'el otro video'}`
      )
  }
  return m
}

/** Lo que pide #45: se ve cada tramo, nada congelado, y la reproducción llega al final a su hora. */
function comprobar(p: SegProg[], m: Medida) {
  assert.deepEqual(m.congelados.slice(0, 3), [], 'la imagen se queda quieta mientras suena otro tramo')
  assert.deepEqual(m.mal.slice(0, 3), [], 'la transición se pinta en el orden equivocado')
  assert.ok(m.acabo, 'no llegó al final')
  const total = p.reduce((s, x) => s + x.d - x.tr, 0) * 1000
  // Ni se adelanta ni se atrasa: cada unión cae en el cuadro de pantalla más cercano a su hora (medio cuadro, como
  // mucho), y lo que se desvía una no se suma a la siguiente.
  assert.ok(Math.abs(m.ms - total) <= CUADRO * 1.5, `duró ${m.ms | 0} ms y el montaje ${total | 0} ms`)
  m.cuadros.forEach((n, i) => {
    // Lo que se ve de cada tramo sin solape: su duración menos las transiciones que lo tocan, a 60 cuadros por segundo.
    const solo = (p[i].d - p[i].tr - (p[i - 1]?.tr ?? 0)) * 60
    assert.ok(n >= solo - 6, `el tramo ${i} pintó ${n} cuadros de ${solo | 0}`)
  })
}

test('con cortes, se ve cada clip hasta el final (3, 4 y 5 clips)', () => {
  for (const n of [3, 4, 5]) {
    const p = programa(n)
    comprobar(p, reproducir(p))
  }
})

test('cada transición de unir.py, con su duración por defecto y con otra, en 3 y 4 clips', () => {
  const familias = [
    'fade',
    'dissolve',
    'fadeblack',
    'fadewhite',
    'slideleft',
    'slideright',
    'slideup',
    'slidedown',
    'circleopen',
    'circleclose',
    'radial',
    'pixelize'
  ]
  for (const tipo of familias)
    for (const dur of [0.4, 1])
      for (const n of [3, 4]) {
        const p = programa(n, Array(n - 1).fill(tipo), dur)
        comprobar(p, reproducir(p))
      }
})

test('cortes y transiciones mezclados, y una sola transición seguida de cortes', () => {
  for (const uniones of [['fade', 'slideleft', 'circleopen'], ['fade', '', ''], ['', 'circleclose', ''], ['slideup']]) {
    const p = programa(uniones.length + 1, uniones, 0.8)
    comprobar(p, reproducir(p))
  }
})

test('con proxy o con la fuente, y si el proxy llega a media reproducción', () => {
  const proxy = (k: number) => `/api/recortes/proxy?v=${k}`
  for (const uniones of [[], ['fade', 'slideleft']]) {
    comprobar(programa(3, uniones, 0.4, proxy), reproducir(programa(3, uniones, 0.4, proxy)))
    const p = programa(3, uniones)
    // A los 2,5 s la vista previa recibe los proxies: el programa cambia de archivo sin parar.
    comprobar(
      p,
      reproducir(p, (ms, actual) => (ms > 2500 && actual === p ? programa(3, uniones, 0.4, proxy) : actual))
    )
  }
})

test('cada tramo se ve hasta su último cuadro y cada unión llega a su hora, sin derivar (12 cortes)', () => {
  // Tramos de 3,31 s de clips de 4 s: el video sigue más allá de `fin`, y los finales no caen en un cuadro de pantalla
  // (198,6 cuadros): si lo que se pasa cada relevo se sumara, al final serían 80 ms.
  const p = programa(13, [], 0.4, undefined, 3.31)
  const m = reproducir(p)
  comprobar(p, m)
  // Lo último que se ve de cada tramo: como mucho dos cuadros de pantalla antes de su final (el que lo cubre y lo que
  // se descuenta del relevo anterior), menos que un cuadro de un video de 30 fps.
  m.hasta.forEach((h, i) => {
    assert.ok(h >= p[i].d - (2 * CUADRO) / 1000, `el tramo ${i} se dejó de ver en ${h.toFixed(3)} s de ${p[i].d} s`)
  })
  // Y con transiciones: la mezcla empieza a `tr` del final, ni antes ni un cuadro después.
  const q = programa(6, Array(5).fill('fade'), 0.5, undefined, 3.31)
  const mq = reproducir(q)
  comprobar(q, mq)
  assert.equal(mq.restaban.length, 5)
  for (const r of mq.restaban)
    assert.ok(Math.abs(r - 0.5) <= CUADRO / 1000, `la transición empezó a ${r.toFixed(3)} s del final`)
})

/** Un clip de prueba de `s` segundos, como los da `GET /api/recortes`. */
const clip = (nombre: string, s: number): ClipRecorte => ({
  ...ajusteBase(),
  nombre,
  ruta: `${nombre}.mp4`,
  duracion: s,
  hasta: s
})

test('las uniones sin transición se comen CORTE_SUTIL como en unir.py, si hay alguna transición', () => {
  const clips = ['esc-01', 'esc-02', 'esc-03', 'esc-04', 'esc-05'].map((n) => clip(n, 3))
  const casos: Record<string, Partial<AjusteClip>>[] = [
    // Una transición y tres cortes; uno de los clips en dos tramos (lo quitado de en medio se pega, sin solape).
    { 'esc-02': { transicion: 'slideleft', transicionDur: 0.5 }, 'esc-04': { quita: [[1, 1.5]] } },
    // Sin ninguna transición: concat, nada se solapa.
    {}
  ]
  for (const ajustes of casos) {
    const pos = calcularPosiciones(clips, ajustes)
    const p = programaDe(pos, ajustes, (c) => c.ruta)
    // Dónde empieza cada bloque en la vista previa (el primer tramo de cada clip) y cuánto dura todo.
    const inicios: number[] = []
    let t = 0
    p.forEach((s, i) => {
      if (i === 0 || p[i - 1].clipNombre !== s.clipNombre) inicios.push(t)
      t += s.d - s.tr
    })
    assert.deepEqual(
      inicios.map((x) => x.toFixed(4)),
      pos.S.map((x) => x.toFixed(4))
    )
    assert.equal(t.toFixed(4), pos.total.toFixed(4))
    const hay = Object.keys(ajustes).length > 0
    const uniones = p.filter((s, i) => i < p.length - 1 && s.clipNombre !== p[i + 1].clipNombre)
    assert.deepEqual(
      uniones.map((s) => [s.tipo, s.tr]),
      hay
        ? [
            ['fade', CORTE_SUTIL],
            ['slideleft', 0.5],
            ['fade', CORTE_SUTIL],
            ['fade', CORTE_SUTIL]
          ]
        : [
            ['', 0],
            ['', 0],
            ['', 0],
            ['', 0]
          ]
    )
    comprobar(p, reproducir(p))
  }
})

test('los fundidos pintan cada cuadro como xfade: fade, fadeblack y fadewhite (a blanco, no a negro)', () => {
  // `vf_xfade.c`: `progress` va de 1 a 0 y `mix(a, b, m) = a·m + b·(1 − m)`.
  const mix = (a: number, b: number, k: number) => a * k + b * (1 - k)
  const suave = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const xfade = (tipo: string, A: number, B: number, pr: number) => {
    const p = 1 - pr
    if (tipo === 'fade') return mix(A, B, p)
    const bg = tipo === 'fadewhite' ? 255 : 0
    return mix(mix(A, bg, suave(0.8, 1, p)), mix(bg, B, suave(0.2, 1, p)), p)
  }
  const [A, B] = [200, 50]
  const mal: string[] = []
  for (const tipo of ['fade', 'fadeblack', 'fadewhite']) {
    const env = entorno()
    const seg = programa(1)[0]
    // Como en `paso`: lo que entra (`b`) va encima.
    env.a.style.zIndex = '-1'
    env.b.style.zIndex = '0'
    for (let k = 0; k <= 20; k++) {
      const pr = k / 20
      mezcla(env, env.a, env.b, pr, tipo, 1, 1, seg, seg)
      const bg = env.blanco ? 255 : 0
      const oA = Number(env.a.style.opacity)
      const oB = Number(env.b.style.opacity)
      // El navegador: `b` encima de `a` encima del fondo del monitor.
      const se = B * oB + (1 - oB) * (A * oA + (1 - oA) * bg)
      const esperado = xfade(tipo, A, B, pr)
      if (Math.abs(se - esperado) >= 0.5)
        mal.push(`${tipo} al ${pr}: se ve ${se.toFixed(1)} y xfade da ${esperado.toFixed(1)}`)
    }
  }
  // El primero de cada tipo que no coincide.
  assert.deepEqual(
    mal.filter((x, i) => mal.findIndex((y) => y.split(' ')[0] === x.split(' ')[0]) === i),
    []
  )
})
