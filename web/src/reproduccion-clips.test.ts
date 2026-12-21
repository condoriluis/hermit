// La vista previa de clips de principio a fin, sin navegador: dos videos de mentira que avanzan con el reloj y el
// motor de `reproduccion-clips.ts` cuadro a cuadro (60 por segundo). En cada cuadro se mira qué video se ve delante
// —el de mayor `zIndex` y, a igual, el que va después en la página, como `.monitor`— y si es el que suena.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type Entorno,
  estadoInicial,
  type EstadoMotor,
  otro,
  paso,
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

function entorno(): Entorno<VideoDePrueba> & { a: VideoDePrueba; b: VideoDePrueba } {
  return {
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
  fuente = (k: number) => `esc-0${k + 1}.mp4`
): SegProg[] {
  return Array.from({ length: n }, (_, k) => {
    const tipo = k < n - 1 ? (uniones[k] ?? '') : ''
    return {
      clipNombre: `esc-0${k + 1}`,
      src: fuente(k),
      desde: 0,
      fin: DUR,
      d: DUR,
      vel: 1,
      reversa: false,
      tipo,
      tr: tipo ? dur : 0
    }
  })
}

type Medida = { cuadros: number[]; congelados: string[]; mal: string[]; acabo: boolean; ms: number }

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
  const m: Medida = { cuadros: p.map(() => 0), congelados: [], mal: [], acabo: false, ms: 0 }
  let prog = p
  for (let ms = CUADRO; ms < 60_000; ms += CUADRO) {
    env.a.avanzar(CUADRO)
    env.b.avanzar(CUADRO)
    prog = cambio?.(ms, prog) ?? prog
    if (paso(e, prog, env, ms) === 'fin') {
      m.acabo = true
      m.ms = ms
      break
    }
    const cur = env[e.cur]
    const delante = visible(env)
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
    if (delante === cur && !cur.paused) m.cuadros[e.i]++
    else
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
  // Cada tramo pasa al siguiente 40 ms antes de su final (`paso`): el video no se acerca a su último cuadro.
  const margen = 45 * p.length + CUADRO
  assert.ok(m.ms <= total + CUADRO && m.ms >= total - margen, `duró ${m.ms | 0} ms y el montaje ${total | 0} ms`)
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
