// La vista previa de clips de principio a fin, sin navegador: dos videos de mentira que avanzan con el reloj y el
// motor de `reproduccion-clips.ts` cuadro a cuadro (60 por segundo). En cada cuadro se mira qué video se ve delante
// —el de mayor `zIndex` y, a igual, el que va después en la página, como `.monitor`— y si es el que suena. Y lo que
// exporta `unir.py`: dónde empieza cada tramo y el color de cada cuadro de un fundido, como xfade.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { rutaPython } from '../../server/medios.ts'
import {
  type AjusteClip,
  ajusteBase,
  ANIMACIONES_CLIP,
  aplicarAnimacion,
  CORTE_SUTIL,
  CURVAS_ANIM,
  type ClipRecorte,
  calcularPosiciones,
  type LadoTransicion,
  type GrupoAnimacion,
  keyframesDeAnimacion,
  type KeyframeTransform,
  PARAMS_TRANSICION,
  type ParamsTransicion,
  type PistaAudio,
  proyectarSubtitulos,
  type SubtituloItem,
  subtitulosDeClips,
  subtitulosTrasEdicion
} from '../../shared/recortes.ts'
import { editorClipsReducer, estadoInicialEditor, type SnapshotEdicion } from '../../shared/editor-clips.ts'
import { ponerIdioma } from '../../shared/idioma.ts'
import { SEGUNDOS_VIDEO } from '../../shared/imagen-video.ts'
import * as motor from './reproduccion-clips.ts'
import {
  type Entorno,
  estadoInicial,
  type EstadoMotor,
  type Lienzo,
  localOutDe,
  mezcla,
  otro,
  paso,
  programaDe,
  type SegProg,
  type UnionCompuesta,
  type Video
} from './reproduccion-clips.ts'

const DUR = 4 // cada clip de prueba dura 4 s
const CUADRO = 1000 / 60

class VideoDePrueba implements Video {
  src = ''
  currentTime = 0
  playbackRate = 1
  paused = true
  style = { opacity: '', transform: '', clipPath: '', filter: '', zIndex: '', maskImage: '' }
  /** Lo que xfade pinta píxel a píxel y este video enseña por su lienzo (`Entorno.lienzo`). */
  lienzo: Lienzo | null = null
  /** La foto quieta que enseña su capa de imagen en vez del video (`Entorno.imagen`), o `null`. */
  imagen: string | null = null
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

type EntornoDePrueba = Entorno<VideoDePrueba> & {
  blanco: boolean
  /** La unión nueva que se ve en el lienzo de la unión, o `null` (`Entorno.componer`). */
  union: UnionCompuesta<VideoDePrueba> | null
}

function entorno(): EntornoDePrueba {
  return {
    blanco: false,
    union: null,
    tamano: { ancho: 1080, alto: 1920 },
    componer(u) {
      this.union = u
    },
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
    gananciaClip: () => 1,
    lienzo(v, efecto) {
      v.lienzo = efecto
    },
    imagen(v, src) {
      v.imagen = src
    }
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
      if (/^slide|circleopen|radial|dissolve/.test(tipo) && encima !== entra)
        m.mal.push(`${ms | 0} ms: ${tipo} entra debajo`)
      if (tipo === 'circleclose' && encima !== cur) m.mal.push(`${ms | 0} ms: circleclose sale debajo`)
      continue
    }
    // Fuera de una unión nada se ve por su lienzo ni por una máscara: lo que pintó la transición se va con ella.
    if (env.a.lienzo || env.b.lienzo) m.mal.push(`${ms | 0} ms: el lienzo de una transición sigue a la vista`)
    if (env.a.style.maskImage || env.b.style.maskImage)
      m.mal.push(`${ms | 0} ms: la máscara de una transición sigue puesta`)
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

test('dissolve y pixelize pintan cada cuadro como xfade: píxeles enteros salteados y mosaico', () => {
  // `vf_xfade.c`, con `progress` de 1 a 0. `dissolve`: cada píxel es entero de uno o del otro, y ya es de lo que entra
  // si `frand(x, y) < 1 − progress` (una parte `pr` de ellos). `pixelize`: los dos en mosaico, con cuadros de
  // `2·dist·lado/20` y `dist = ceil(min(p, 1 − p)·50)/50`, fundidos como `fade`.
  const lado = (pr: number) => {
    const p = 1 - pr
    return (2 * (Math.ceil(Math.min(p, 1 - p) * 50) / 50)) / 20
  }
  const [A, B] = [200, 50]
  const mal: string[] = []
  // 0,23 y 0,77 caen en otro escalón del mosaico que los vigésimos.
  const prs = [...Array.from({ length: 21 }, (_, k) => k / 20), 0.23, 0.77]
  for (const tipo of ['dissolve', 'pixelize']) {
    const env = entorno()
    const seg = programa(1)[0]
    env.a.style.zIndex = '-1'
    env.b.style.zIndex = '0'
    for (const pr of prs) {
      mezcla(env, env.a, env.b, pr, tipo, 1, 1, seg, seg)
      const oA = Number(env.a.style.opacity)
      const oB = Number(env.b.style.opacity)
      const ea = env.a.lienzo
      const eb = env.b.lienzo
      if (tipo === 'dissolve') {
        // Lo que entra, encima y opaco, deja ver sus píxeles en la parte `disolver`; lo que sale, debajo, entero.
        const parte = eb && 'disolver' in eb ? eb.disolver : 0
        const enteros = oA === 1 && oB === 1 && !ea
        if (pr > 0 && pr < 1 && (!enteros || Math.abs(parte - pr) > 1e-9))
          mal.push(
            `dissolve al ${pr}: ${(parte * 100).toFixed(0)} % de los píxeles son de lo que entra (opacidades ${oA}/${oB}) y en xfade ${(pr * 100).toFixed(0)} %`
          )
      } else {
        const ba = ea && 'bloque' in ea ? ea.bloque : 0
        const bb = eb && 'bloque' in eb ? eb.bloque : 0
        const esperado = lado(pr)
        if (Math.abs(ba - esperado) > 1e-9 || Math.abs(bb - esperado) > 1e-9)
          mal.push(
            `pixelize al ${pr}: mosaico de ${ba.toFixed(3)}/${bb.toFixed(3)} del lado y xfade ${esperado.toFixed(3)}`
          )
        // Y el fundido de los dos mosaicos, como `fade`.
        const se = B * oB + (1 - oB) * A * oA
        const fade = A * (1 - pr) + B * pr
        if (Math.abs(se - fade) >= 0.5)
          mal.push(`pixelize al ${pr}: se ve ${se.toFixed(1)} y xfade da ${fade.toFixed(1)}`)
      }
    }
  }
  assert.deepEqual(
    mal.filter((x, i) => mal.findIndex((y) => y.split(' ')[0] === x.split(' ')[0]) === i),
    []
  )
})

const media = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
const desvio = (xs: number[]) => {
  const mu = media(xs)
  return Math.sqrt(media(xs.map((x) => (x - mu) ** 2)))
}

test('la máscara de dissolve deja ver lo que entra como el MP4 reducido al monitor: ni más grano ni menos', () => {
  const { MascaraDisolver } = motor as Partial<typeof motor>
  assert.ok(MascaraDisolver, 'no hay máscara de dissolve')
  // El azar de xfade (`frand`), con la precisión de `float` de C.
  const f = Math.fround
  const frand = (x: number, y: number) => {
    const r = f(f(Math.sin(f(f(x * f(12.9898)) + f(y * f(78.233))))) * f(43758.545))
    return r - Math.floor(r)
  }
  // Un MP4 de 216×384 visto en un lienzo de 79×140 (como 1080×1920 en un monitor de 494×880), y en uno de su tamaño.
  const [W, H] = [216, 384]
  // Lo que hace el navegador al reducirlo: cada píxel de pantalla, el bilineal de los cuatro exportados de su centro.
  const bilineal = (i: number, n: number, N: number): [number, number] => {
    const s = Math.min(N - 1, Math.max(0, ((i + 0.5) * N) / n - 0.5))
    return [Math.min(N - 2, Math.floor(s)), s - Math.min(N - 2, Math.floor(s))]
  }
  for (const [w, h] of [
    [79, 140],
    [W, H]
  ]) {
    let semilla = 7
    const azar = () => {
      semilla = (semilla * 16807) % 2147483647
      return semilla / 2147483647
    }
    const m: motor.MascaraDisolver = new MascaraDisolver(w, h, W, H, azar)
    const antes = new Uint8ClampedArray(w * h)
    for (const pr of [0.1, 0.3, 0.5, 0.8, 1, 0.4]) {
      m.hasta(pr)
      // El MP4 a ese tamaño: de cada píxel de pantalla, el peso de sus cuatro exportados que ya son de lo que entra.
      const ref = new Float64Array(w * h)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const [x0, fx] = bilineal(x, w, W)
          const [y0, fy] = bilineal(y, h, H)
          for (const [dx, dy] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1]
          ])
            if (frand(x0 + dx, y0 + dy) < pr) ref[y * w + x] += (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy)
        }
      const vista = Array.from({ length: w * h }, (_, j) => m.alfa[j * 4 + 3] / 255)
      const [mv, mr] = [media(vista), media(Array.from(ref))]
      const [dv, dr] = [desvio(vista), desvio(Array.from(ref))]
      assert.ok(Math.abs(mv - pr) < 0.01, `${w}×${h} al ${pr}: deja ver ${mv.toFixed(4)} de lo que entra`)
      assert.ok(Math.abs(mr - pr) < 0.02, `xfade al ${pr} deja ver ${mr.toFixed(4)}`)
      // El grano: cuánto se aparta cada píxel del lienzo de la media, como en el MP4 reducido.
      if (pr < 1)
        assert.ok(Math.abs(dv - dr) <= 0.1 * dr, `${w}×${h} al ${pr}: grano ${dv.toFixed(3)} y xfade ${dr.toFixed(3)}`)
      // Un píxel que ya pasó no vuelve, salvo al volver atrás (aquí, de 1 a 0,4: empieza de nuevo).
      if (pr !== 0.4)
        for (let j = 0; j < w * h; j++) assert.ok(m.alfa[j * 4 + 3] >= antes[j], `el píxel ${j} volvió atrás`)
      for (let j = 0; j < w * h; j++) antes[j] = m.alfa[j * 4 + 3]
    }
  }
})

/**
 * Lo que pinta el navegador en el píxel de pantalla `(x, y)` de un monitor de `W`×`H`: el fondo y encima cada video, del
 * de atrás al de delante, corrido por su `translateX/Y`, recortado por su `clip-path: circle()` y con el alfa de su
 * `mask-image` (degradados `radial-gradient(circle farthest-corner …)` y `conic-gradient(from 0deg …)`, en las
 * coordenadas del video, entre paradas en línea recta). `img` da el valor de cada píxel de cada video.
 */
function pantalla(
  env: Entorno<VideoDePrueba>,
  W: number,
  H: number,
  img: (v: VideoDePrueba, x: number, y: number) => number,
  bg = 0
): Float64Array {
  const capas = apilado(env)
    .reverse()
    .filter((v) => Number(v.style.opacity || '1') > 0)
    .map((v) => {
      const corre = (eje: 'X' | 'Y') =>
        Number(new RegExp(`translate${eje}\\((-?[\\d.e-]+)%\\)`).exec(v.style.transform)?.[1] ?? 0) / 100
      const circulo = /circle\(([\d.]+)% at 50% 50%\)/.exec(v.style.clipPath)
      const m = v.style.maskImage
      const paradas = [...m.matchAll(/color-mix\(in srgb, black ([\d.]+)%, transparent\) (-?[\d.]+)(?:%|deg)/g)].map(
        (r) => [Number(r[2]), Number(r[1]) / 100]
      )
      assert.ok(!m || paradas.length > 1, `máscara que no se entiende: ${m}`)
      const radio = Math.hypot(W / 2, H / 2)
      // Dónde cae el punto en el degradado: en % del radio a la esquina más lejana, o en grados desde arriba, en horario.
      const donde = m.startsWith('radial-gradient(circle farthest-corner at 50% 50%')
        ? (dx: number, dy: number) => (Math.hypot(dx, dy) / radio) * 100
        : m.startsWith('conic-gradient(from 0deg at 50% 50%')
          ? (dx: number, dy: number) => ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
          : null
      assert.ok(!m || donde, `máscara que no se entiende: ${m}`)
      const alfa = (t: number) => {
        if (t <= paradas[0][0]) return paradas[0][1]
        for (let k = 1; k < paradas.length; k++)
          if (t <= paradas[k][0]) {
            const [[t0, a0], [t1, a1]] = [paradas[k - 1], paradas[k]]
            return t1 > t0 ? a0 + ((a1 - a0) * (t - t0)) / (t1 - t0) : a1
          }
        return paradas[paradas.length - 1][1]
      }
      return { v, op: Number(v.style.opacity || '1'), tx: corre('X') * W, ty: corre('Y') * H, circulo, donde, alfa }
    })
  const out = new Float64Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c = bg
      for (const k of capas) {
        // El centro del píxel, en las coordenadas del video.
        const [lx, ly] = [x + 0.5 - k.tx, y + 0.5 - k.ty]
        if (lx < 0 || ly < 0 || lx >= W || ly >= H) continue
        const [dx, dy] = [lx - W / 2, ly - H / 2]
        if (k.circulo && Math.hypot(dx, dy) > ((Number(k.circulo[1]) / 100) * Math.hypot(W, H)) / Math.SQRT2) continue
        const a = k.op * (k.donde ? k.alfa(k.donde(dx, dy)) : 1)
        c = img(k.v, Math.floor(lx), Math.floor(ly)) * a + c * (1 - a)
      }
      out[y * W + x] = c
    }
  return out
}

test('slide*, circle* y radial pintan cada cuadro como xfade: se corre entero, borde suave y barrido en giro', () => {
  // `vf_xfade.c` (ffmpeg 6.1), con `progress` de 1 a 0, `mix(a, b, m) = a·m + b·(1 − m)` y `x`, `y` enteros.
  const suave = (x: number) => {
    const t = Math.min(1, Math.max(0, x))
    return t * t * (3 - 2 * t)
  }
  const mix = (a: number, b: number, k: number) => a * k + b * (1 - k)
  // Un monitor de 160×288 (9:16) y dos imágenes con dibujo, para que se note dónde cae cada píxel.
  const [W, H] = [160, 288]
  const A = (x: number, y: number) => (x * 7 + y * 3) % 256
  const B = (x: number, y: number) => (x * 5 + y * 11 + 100) % 256
  const xfade = (tipo: string, pr: number, x: number, y: number) => {
    const progress = 1 - pr
    const corre = (z: number, n: number, i: number, f: (k: number) => number, g: (k: number) => number) => {
      const zi = z + i
      const zz = (zi % n) + n * Number(zi % n < 0)
      return zi >= 0 && zi < n ? g(zz) : f(zz)
    }
    const [cx, cy] = [x - Math.trunc(W / 2), y - Math.trunc(H / 2)]
    const z = Math.hypot(Math.trunc(W / 2), Math.trunc(H / 2))
    switch (tipo) {
      case 'slideleft':
        return corre(
          Math.trunc(-progress * W),
          W,
          x,
          (k) => A(k, y),
          (k) => B(k, y)
        )
      case 'slideright':
        return corre(
          Math.trunc(progress * W),
          W,
          x,
          (k) => A(k, y),
          (k) => B(k, y)
        )
      case 'slideup':
        return corre(
          Math.trunc(-progress * H),
          H,
          y,
          (k) => A(x, k),
          (k) => B(x, k)
        )
      case 'slidedown':
        return corre(
          Math.trunc(progress * H),
          H,
          y,
          (k) => A(x, k),
          (k) => B(x, k)
        )
      case 'circleopen':
        return mix(A(x, y), B(x, y), suave(Math.hypot(cx, cy) / z + (progress - 0.5) * 3))
      case 'circleclose':
        return mix(B(x, y), A(x, y), suave(Math.hypot(cx, cy) / z + (1 - progress - 0.5) * 3))
      default:
        return mix(B(x, y), A(x, y), suave(Math.atan2(cx, cy) - (progress - 0.5) * Math.PI * 2.5))
    }
  }
  const mal: string[] = []
  for (const tipo of ['slideleft', 'slideright', 'slideup', 'slidedown', 'circleopen', 'circleclose', 'radial']) {
    const env = entorno()
    const seg = programa(1)[0]
    // Como en `paso`: lo que entra va encima, salvo en `circleclose`.
    const [encima, debajo] = tipo === 'circleclose' ? [env.a, env.b] : [env.b, env.a]
    encima.style.zIndex = '0'
    debajo.style.zIndex = '-1'
    for (let k = 1; k < 8; k++) {
      const pr = k / 8
      mezcla(env, env.a, env.b, pr, tipo, 1, 1, seg, seg)
      const se = pantalla(env, W, H, (v, x, y) => (v === env.a ? A(x, y) : B(x, y)))
      const dif = Array.from(se, (c, j) => Math.abs(c - xfade(tipo, pr, j % W, Math.floor(j / W)))).sort(
        (p, q) => p - q
      )
      const [med, p99] = [media(dif), dif[Math.floor(dif.length * 0.99)]]
      // Lo que queda es el medio píxel en que xfade pone el centro (`x − W/2` con `x` entero) y la rampa en tramos rectos.
      if (med > 0.5 || p99 > 3)
        mal.push(`${tipo} al ${pr}: se aparta ${med.toFixed(2)} de media (p99 ${p99.toFixed(1)}) de lo que pinta xfade`)
    }
  }
  assert.deepEqual(
    mal.filter((x, i) => mal.findIndex((y) => y.split(' ')[0] === x.split(' ')[0]) === i),
    []
  )
})

// Un audio más largo que el video (la música ya no se corta al añadirla): la vista previa suena lo mismo que el MP4.
// `unir.py` lo recorta con `atrim` a su tramo, le pone los fundidos con `afade` y lo mezcla con `amix duration=first`,
// que acaba con el video: nada suena desde el final del video, y el fundido de salida del audio, que cae después, no
// se oye antes.
/** Lo que suena, redondeado a la milésima: los segundos en coma flotante no cambian lo que se oye. */
const redondo = (r: { srcT: number; ganancia: number } | null) =>
  r && { srcT: Math.round(r.srcT * 1000) / 1000, ganancia: Math.round(r.ganancia * 1000) / 1000 }

test('un audio más largo que el video suena en la vista previa lo mismo que en el export', () => {
  const total = 20
  const musica = { inicio: 0, fin: 60, en: 5, volumen: 0.5, fadeIn: 0.4, fadeOut: 0.6, ducking: 0.65 }
  const en = (t: number, vozActiva = false) =>
    redondo(motor.sonidoExtra(musica, t, { total, durArchivo: 60, vozActiva }))
  assert.equal(en(4.9), null, 'antes de su entrada')
  assert.deepEqual(en(5.2), { srcT: 0.2, ganancia: 0.5 * 0.5 })
  assert.deepEqual(en(10), { srcT: 5, ganancia: 0.5 })
  // Hasta el último instante del video, sin el fundido de salida (que en el export cae en el segundo 65).
  assert.deepEqual(en(19.99), { srcT: 14.99, ganancia: 0.5 })
  // Desde el final del video, nada: el MP4 acaba ahí.
  for (const t of [20, 20.01, 30, 64.9]) assert.equal(en(t), null, `suena en ${t} s, después del video`)
  // Bajo la voz de un clip, la música baja su ducking, como en la previa de siempre.
  assert.equal(en(10, true)?.ganancia, 0.175)
})

test('un audio sin fin suena hasta el final del video o del archivo, y sus fundidos no pasan del 90 %', () => {
  const sinFin = { inicio: 2, fin: 0, en: 15, fadeOut: 10 }
  // Sin `fin`, el export toma el resto del video (`total - en`): 5 s, con el fundido recortado a 4,5 s.
  assert.deepEqual(redondo(motor.sonidoExtra(sinFin, 15.5, { total: 20 })), { srcT: 2.5, ganancia: 1 })
  assert.deepEqual(redondo(motor.sonidoExtra(sinFin, 17.75, { total: 20 })), { srcT: 4.75, ganancia: 0.5 })
  assert.equal(motor.sonidoExtra(sinFin, 20, { total: 20 }), null)
  // Un archivo más corto acaba antes.
  assert.equal(motor.sonidoExtra(sinFin, 18, { total: 20, durArchivo: 4 }), null)
  // Callado o en silencio, nada.
  assert.equal(motor.sonidoExtra({ inicio: 0, fin: 3, en: 0, silencio: true }, 1, { total: 20 }), null)
  assert.equal(motor.sonidoExtra({ inicio: 0, fin: 3, en: 0, volumen: 0 }, 1, { total: 20 }), null)
})

// El audio separado de un clip a 2× (15.C): su tramo de 4 s de fuente dura 2 s en la línea y avanza al doble, como el
// clip; y la voz separada nunca baja bajo sí misma, aunque traiga ducking (la regla de `factorDucking`).
test('un audio separado con velocidad suena al ritmo del clip, y la voz no se atenúa bajo sí misma', () => {
  const voz = { inicio: 2, fin: 6, en: 8, velocidad: 2, origenClip: 'esc-02', ducking: 0.65 }
  assert.deepEqual(redondo(motor.sonidoExtra(voz, 9, { total: 20, vozActiva: true })), { srcT: 4, ganancia: 1 })
  assert.equal(motor.sonidoExtra(voz, 10, { total: 20 }), null, 'acaba en 10 s, no en 12')
  // La música sí baja.
  const musica = { inicio: 0, fin: 30, en: 0, ducking: 0.65 }
  assert.equal(redondo(motor.sonidoExtra(musica, 9, { total: 20, vozActiva: true }))?.ganancia, 0.35)
})

// Una escena con voz generada suena en la previa con el audio de `revision/esc-NN-voz.mp4`, no con el del clip, en los
// mismos tramos que su audio enlazado; y lo que ocupa una línea sin regenerar no suena (el MP4 aún lleva la de antes).
test('la voz generada en la previa: el MP4 de la voz por tramos, y nada donde una línea sigue sin regenerar', () => {
  const clips: ClipRecorte[] = [clip('esc-01', 4), { ...clip('esc-02', 8), voz: 'revision/esc-02-voz.mp4' }]
  const ajustes: Record<string, Partial<AjusteClip>> = { 'esc-02': { quita: [[5, 6]], volumen: 0.8 } }
  const pos = calcularPosiciones(clips, ajustes)
  const lineas = (sinRegenerar: boolean[]) =>
    sinRegenerar.map((s, indice) => ({
      clip: 'esc-02',
      indice,
      quien: 'Ana',
      texto: '',
      inicio: [0.3, 1.65][indice],
      fin: [1.3, 3.65][indice],
      sinRegenerar: s,
      tramos: [[{ en: 4.3, fin: 5.3 }], [{ en: 5.65, fin: 7.65 }]][indice]
    }))
  const ver = (l: ReturnType<typeof lineas>, aj = ajustes) =>
    motor.audiosDeVoz(pos, aj, clips, l).map((a) => [a.src, a.inicio, a.fin, a.en, a.volumen, a.origenClip])
  // Todo vigente: los dos tramos de esc-02 (sin su segundo 5–6), con su volumen; esc-01 suena con su propio audio.
  assert.deepEqual(ver(lineas([false, false])), [
    ['revision/esc-02-voz.mp4', 0, 5, 4, 0.8, 'esc-02'],
    ['revision/esc-02-voz.mp4', 6, 8, 9, 0.8, 'esc-02']
  ])
  // La línea 1 sin regenerar: su tramo (5,65–7,65 de salida) calla, y lo demás suena en su sitio.
  const conMuda = motor.audiosDeVoz(pos, ajustes, clips, lineas([false, true]))
  assert.deepEqual(
    [4.5, 5.6, 5.7, 7.6, 7.7, 9.5].map((t) => motor.vozAlRecorrer(conMuda, t, pos.total)?.srcT ?? null),
    [0.5, 1.6, null, null, 3.7, 6.5]
  )
  // Separada o muda, la escena no suena por aquí (su pista separada ya es la voz).
  assert.deepEqual(ver(lineas([false, false]), { 'esc-02': { audioSeparado: true, silencio: true, volumen: 0 } }), [])
  assert.deepEqual(ver(lineas([false, false]), { 'esc-02': { silencio: true } }), [])
  // Al revés tampoco: aquí sonaría hacia delante, y el export le da la vuelta (`sonido-reves.ts`).
  const alReves = { 'esc-02': { reversa: true } }
  assert.deepEqual(motor.audiosDeVoz(calcularPosiciones(clips, alReves), alReves, clips, lineas([false, false])), [])
  // Y el `<video>` de esa escena no suena: su audio es el de antes de la voz.
  assert.equal(motor.suenaSuVideo(clips[1]), false)
  assert.equal(motor.suenaSuVideo(clips[0]), true)
})

test('una pista de voz al revés pierde sus líneas sin regenerar en su sitio, y conserva el fundido de cada punta', () => {
  const clips: ClipRecorte[] = [{ ...clip('esc-02', 8), voz: 'revision/esc-02-voz.mp4' }]
  const lineas = [{ clip: 'esc-02', sinRegenerar: true, inicio: 1, fin: 3 }]
  const audio = {
    ...{ id: 'a', src: 'revision/esc-02-voz.mp4', origenClip: 'esc-02', reversa: true },
    ...{ inicio: 0, fin: 8, en: 10, velocidad: 2, fadeIn: 0.2, fadeOut: 0.3 }
  }
  // Suena del 8 al 0: [3, 8] en 10–12,5, la línea muda en 12,5–13,5 y [0, 1] en 13,5–14.
  const [a] = motor.audiosSinLineasMudas([audio], clips, lineas)
  assert.deepEqual(
    [10.1, 12.4, 12.6, 13.4, 13.6, 13.85].map((t) => redondo(motor.sonidoExtra(a, t, { total: 20 }))),
    [
      { srcT: 7.8, ganancia: 0.5 },
      { srcT: 3.2, ganancia: 1 },
      null,
      null,
      { srcT: 0.8, ganancia: 1 },
      { srcT: 0.3, ganancia: 0.5 }
    ]
  )
})

test('separada o enlazada, la voz calla igual sus líneas sin regenerar, aunque la pista se haya movido', () => {
  const clips: ClipRecorte[] = [clip('esc-01', 4), { ...clip('esc-02', 8), voz: 'revision/esc-02-voz.mp4' }]
  // La línea 1 de esc-02 suena en el segundo 1,65–3,65 de su MP4 y sigue sin regenerar; la 0 está bien.
  const lineas = [
    { clip: 'esc-02', indice: 0, sinRegenerar: false, inicio: 0.3, fin: 1.3 },
    { clip: 'esc-02', indice: 1, sinRegenerar: true, inicio: 1.65, fin: 3.65 }
  ]
  const pista = (id: string, o: Partial<PistaAudio>): PistaAudio => ({
    id,
    nombre: id,
    src: 'revision/esc-02-voz.mp4',
    inicio: 0,
    fin: 8,
    en: 0,
    volumen: 1,
    silencio: false,
    fadeIn: 0.2,
    fadeOut: 0.3,
    origenClip: 'esc-02',
    ...o
  })
  const audios = [
    pista('a', { inicio: 0, fin: 2, en: 10 }),
    pista('b', { inicio: 2, fin: 8, en: 20, velocidad: 2 }),
    pista('musica', { src: 'musica.mp3', origenClip: undefined, inicio: 0, fin: 30 }),
    pista('esc-01', { src: 'clips/esc-01.mp4', origenClip: 'esc-01', fin: 4 })
  ]
  /** Lo que suena de la pista `id` en el segundo `t`: el de su fuente y su ganancia. */
  const suena = (id: string, t: number) => {
    const a = motor.audiosSinLineasMudas(audios, clips, lineas).find((x) => x.id === id)
    return a ? redondo(motor.sonidoExtra(a, t, { total: 60 })) : null
  }
  // La pista `a` (movida al segundo 10) pierde 1,65–2 de su fuente; la `b` (a 2×), 2–3,65, que en salida es 20–20,825.
  assert.deepEqual(suena('a', 11.6), { srcT: 1.6, ganancia: 1 })
  assert.equal(suena('a', 11.7), null)
  assert.equal(suena('b', 20.8), null)
  assert.deepEqual(suena('b', 20.85), { srcT: 3.7, ganancia: 1 })
  assert.deepEqual(suena('b', 22.85), { srcT: 7.7, ganancia: 0.5 })
  // Las que no son esa voz, enteras.
  assert.deepEqual(suena('musica', 2), { srcT: 2, ganancia: 1 })
  assert.deepEqual(suena('esc-01', 2), { srcT: 2, ganancia: 1 })
  // Todo regenerado: las pistas quedan tal cual, con su id.
  assert.deepEqual(motor.audiosSinLineasMudas(audios, clips, [{ ...lineas[1], sinRegenerar: false }]), audios)
})

// Los fundidos de un clip (issue 346) son los de su bloque entero, como los `afade` de `unir.py`: un corte de dentro
// (`quita`) no los empieza ni los acaba. `server/unir-montaje.test.ts` compara la misma ganancia con el MP4.
test('un clip con cortes dentro entra y sale una sola vez, se reproduzca desde donde se reproduzca', () => {
  for (const velocidad of [1, 2]) {
    // De 4 s quedan 3: 0–0,5 y 1,5–4. El fundido de entrada pasa del primer tramo.
    const aj = { hasta: 4, volumen: 0.8, fadeIn: 1, fadeOut: 0.8, velocidad, quita: [[0.5, 1.5]] as [number, number][] }
    const pos = calcularPosiciones([clip('esc-01', 4)], { 'esc-01': aj })
    const p = programaDe(pos, { 'esc-01': aj }, (c) => c.ruta)
    const salidas = [0, p[0].d]
    for (const desde of [0, 0.2, 0.7, 1.2]) {
      const env = entorno()
      const ganancias = new Map<VideoDePrueba, number>()
      env.ganancia = (v, g) => ganancias.set(v, g)
      env.gananciaClip = (seg, local) => motor.gananciaPropia(seg, aj, local)
      const e = motor.arrancar(env, p, salidas, desde, 0)
      assert.ok(e)
      let cuadros = 0
      for (let ahora = 0; ; ahora += CUADRO) {
        // Al arrancar y en el cuadro de un corte, la ganancia es la de lo que ya entró.
        const i: number = e.i
        const t: number = salidas[i] + localOutDe(e, p[i], env[e.cur], ahora)
        if (paso(e, p, env, ahora) === 'fin') break
        if (e.i === i) {
          const debe: number = 0.8 * Math.min(1, t) * Math.min(1, (pos.total - t) / 0.8)
          const da: number = ganancias.get(env[e.cur]) ?? -1
          assert.ok(
            Math.abs(da - debe) < 1e-6,
            `a ${velocidad}×, desde ${desde}, en ${t.toFixed(2)}: ${da} y no ${debe}`
          )
        }
        cuadros++
        env.a.avanzar(CUADRO)
        env.b.avanzar(CUADRO)
      }
      assert.ok(Math.abs(cuadros / 60 - (pos.total - desde)) < 0.1, `sonó ${cuadros} cuadros`)
    }
  }
})

test('una línea de voz que calla no mueve los fundidos de la escena, enlazada o separada', () => {
  // La línea calla en 0,5–1,5, dentro del fundido de entrada de 2 s, y otra hasta el final, dentro del de salida.
  const clips: ClipRecorte[] = [{ ...clip('esc-01', 8), voz: 'revision/esc-01-voz.mp4' }]
  const ajustes = { 'esc-01': { hasta: 8, fadeIn: 2, fadeOut: 2 } }
  const lineas = [
    { clip: 'esc-01', sinRegenerar: true, inicio: 0.5, fin: 1.5 },
    { clip: 'esc-01', sinRegenerar: true, inicio: 7, fin: 8 }
  ]
  const pista: PistaAudio = {
    ...{ id: 'sep-1', nombre: 'Audio esc-01', src: 'revision/esc-01-voz.mp4', inicio: 0, fin: 8, en: 0 },
    ...{ volumen: 1, silencio: false, fadeIn: 2, fadeOut: 2, origenClip: 'esc-01' }
  }
  const pos = calcularPosiciones(clips, ajustes)
  for (const [caso, audios] of [
    ['enlazada', motor.audiosDeVoz(pos, ajustes, clips, lineas)],
    ['separada', motor.audiosSinLineasMudas([pista], clips, lineas)]
  ] as const) {
    const en = (t: number) =>
      audios.reduce((g, a) => g + (redondo(motor.sonidoExtra(a, t, { total: 8 }))?.ganancia ?? 0), 0)
    assert.deepEqual([0.4, 1, 1.6, 4, 6.5, 7.5].map(en), [0.2, 0, 0.8, 1, 0.75, 0], caso)
  }
})

test('la onda y el sonido al recorrer una escena con voz generada son los de su voz, enlazada o separada', () => {
  const tts = { ...clip('esc-02', 8), voz: 'revision/esc-02-voz.mp4' }
  assert.equal(motor.fuenteDeAudio(tts), 'revision/esc-02-voz.mp4')
  assert.equal(motor.fuenteDeAudio(clip('esc-01', 4)), clip('esc-01', 4).ruta)
  // Al recorrer suena lo que sonaría al reproducir: la voz de la escena, y nada donde calla una línea sin regenerar.
  const voz = [
    { id: 'v0', src: 'revision/esc-02-voz.mp4', inicio: 0, fin: 1.65, en: 4, volumen: 1 },
    { id: 'v1', src: 'revision/esc-02-voz.mp4', inicio: 3.65, fin: 8, en: 7.65, volumen: 1 }
  ]
  assert.deepEqual(motor.vozAlRecorrer(voz, 5, 20), { src: 'revision/esc-02-voz.mp4', srcT: 1 })
  assert.equal(motor.vozAlRecorrer(voz, 6, 20), null)
  assert.deepEqual(motor.vozAlRecorrer(voz, 8.65, 20), { src: 'revision/esc-02-voz.mp4', srcT: 4.65 })
  assert.equal(motor.vozAlRecorrer(voz, 2, 20), null)
})

/* ---------- Armar a mano (Spec 15.I) ---------- */

const r2 = (n: number) => Math.round(n * 100) / 100
/** Lo que se ve en la línea: la fuente de cada bloque y su tramo de salida. */
const linea = (clips: ClipRecorte[], ed: { ajustes: Record<string, Partial<AjusteClip>>; orden: string[] }) => {
  const pos = calcularPosiciones(clips, ed.ajustes, ed.orden)
  return pos.eff.map((e, i) => [e.c.fuente ?? e.c.nombre, r2(pos.S[i]), r2(pos.S[i] + e.d)])
}
const foto = (nombre: string, s: number): ClipRecorte => ({ ...clip(nombre, s), ruta: `${nombre}.png`, tipo: 'imagen' })

test('insertar en el cabezal parte el clip de debajo y pone la pieza ahí; lo que sigue se corre lo que ella dura', () => {
  const clips = [clip('esc-01', 10), clip('esc-02', 5)]
  const vacia = { ajustes: {}, orden: [] }
  const pieza = { id: 'imagen-1', hasta: 6 }
  const con = [...clips, foto('imagen-1', 6)]

  // Dentro de un clip: se parte en el cabezal, la foto entra en medio y el resto del clip y el siguiente van después.
  const r = motor.insertarEnLinea(clips, vacia, pieza, 4)
  assert.deepEqual(linea(con, r), [
    ['esc-01', 0, 4],
    ['imagen-1', 4, 10],
    ['esc-01', 10, 16],
    ['esc-02', 16, 21]
  ])
  assert.equal(r.ajustes['imagen-1'].hasta, 6)
  // La mitad que sigue es una copia del clip (`fuente`), con lo que le quedaba de su fuente.
  const copia = r.orden[2]
  assert.equal(r.ajustes[copia].fuente, 'esc-01')
  assert.equal(r.ajustes[copia].desde, 4)
  assert.equal(r.ajustes['esc-01'].hasta, 4)

  // La transición de salida, con su duración y sus ajustes, se va con la segunda mitad.
  const salida = { transicion: 'empuje', transicionDur: 0.8, transicionParams: { dir: 'arriba' as const } }
  const t = motor.insertarEnLinea(clips, { ajustes: { 'esc-01': { ...ajusteBase(), ...salida } }, orden: [] }, pieza, 4)
  const { transicion, transicionDur, transicionParams } = t.ajustes[t.orden[2]]
  assert.deepEqual({ transicion, transicionDur, transicionParams }, salida)
  assert.deepEqual(
    [t.ajustes['esc-01'].transicion, t.ajustes['esc-01'].transicionDur, t.ajustes['esc-01'].transicionParams],
    ['', undefined, undefined]
  )

  // En una unión (o a un pelo de ella) no parte nada: entra entre los dos.
  const u = motor.insertarEnLinea(clips, vacia, pieza, 10.03)
  assert.deepEqual(u.orden, ['esc-01', 'imagen-1', 'esc-02'])
  assert.deepEqual(Object.keys(u.ajustes), ['imagen-1'])
  // Al principio, al final o más allá del final.
  assert.deepEqual(motor.insertarEnLinea(clips, vacia, pieza, 0).orden, ['imagen-1', 'esc-01', 'esc-02'])
  assert.deepEqual(motor.insertarEnLinea(clips, vacia, pieza, 15).orden, ['esc-01', 'esc-02', 'imagen-1'])
  assert.deepEqual(motor.insertarEnLinea(clips, vacia, pieza, 40).orden, ['esc-01', 'esc-02', 'imagen-1'])
  // En una línea vacía (el proyecto vacío), la primera pieza es la pista.
  assert.deepEqual(linea([foto('imagen-1', 6)], motor.insertarEnLinea([], vacia, pieza, 3)), [['imagen-1', 0, 6]])

  // Un clip a 2× (dura 5 s en la línea): el cabezal en el segundo 2 es el 4 de su fuente.
  const rapido = { ajustes: { 'esc-01': { ...ajusteBase(), hasta: 10, velocidad: 2 } }, orden: [] }
  assert.deepEqual(linea(con, motor.insertarEnLinea(clips, rapido, pieza, 2)), [
    ['esc-01', 0, 2],
    ['imagen-1', 2, 8],
    ['esc-01', 8, 11],
    ['esc-02', 11, 16]
  ])
  // Partir una foto ya puesta deja sus dos mitades, y la pieza nueva en medio.
  const conFoto = motor.insertarEnLinea([foto('imagen-1', 6)], vacia, pieza, 0)
  const dos = motor.insertarEnLinea([foto('imagen-1', 6)], conFoto, { id: 'video-1', hasta: 3 }, 2)
  assert.deepEqual(linea([foto('imagen-1', 6), clip('video-1', 3)], dos), [
    ['imagen-1', 0, 2],
    ['video-1', 2, 5],
    ['imagen-1', 5, 9]
  ])
})

/* ---------- Los subtítulos al insertar en medio de un clip (Spec 15, issue 313) ---------- */

/** Dos clips con lo que se dice en ellos: la pista automática, como la da el GET antes del primer guardado. */
const HABLADOS = [clip('esc-01', 10), clip('esc-02', 5)]
const pistaAuto = (ajustes: Record<string, AjusteClip> = {}) =>
  subtitulosDeClips(calcularPosiciones(HABLADOS, ajustes, []), {
    'esc-01': [
      { start: 1, end: 2, text: 'antes' },
      { start: 3, end: 6, text: 'uno dos tres' },
      { start: 7, end: 8, text: 'después' }
    ],
    'esc-02': [{ start: 1, end: 2, text: 'final' }]
  })
/** Inserta una foto de 6 s en `t` como el Editor (`insertarPieza` y `conPista`): una sola acción del historial. Los
 *  clips de la línea son los de antes de la foto: el Editor todavía no la conoce cuando mueve los subtítulos. */
const conFotoEn = (t: number, ajustes: Record<string, AjusteClip> = {}, subtitulos = pistaAuto(ajustes)) => {
  const snapshot = { ajustes, orden: [], audios: [], textos: [], subtitulos } as SnapshotEdicion
  const antes = editorClipsReducer(estadoInicialEditor(), { type: 'INIT', proyecto: 'p', snapshot })
  const fuentes = [{ id: 'imagen-1', ruta: 'imagenes/gato.png', tipo: 'imagen' as const }]
  const fn = (p: SnapshotEdicion) => {
    const linea = motor.insertarEnLinea(HABLADOS, p, { id: 'imagen-1', hasta: 6 }, t)
    const next = { ...p, ...linea, fuentes }
    return { ...next, subtitulos: subtitulosTrasEdicion(p, next, HABLADOS) } as SnapshotEdicion
  }
  return { antes, despues: editorClipsReducer(antes, { type: 'MUTAR', fn }) }
}
const lineasDe = (subs: SubtituloItem[] = []) => subs.map((s) => [s.texto, s.inicio, s.fin])
const palabrasDe = (subs: SubtituloItem[] = []) => subs.flatMap((s) => s.texto.split(' '))
const TODAS = ['antes', 'uno', 'dos', 'tres', 'después', 'final']

test('una foto entre dos líneas: las de después van a la copia y se corren lo que dura la foto', () => {
  const { despues } = conFotoEn(6.5)
  const { subtitulos, ajustes, orden } = despues.present
  assert.deepEqual(lineasDe(subtitulos), [
    ['antes', 1, 2],
    ['uno dos tres', 3, 6],
    ['después', 13, 14],
    ['final', 17, 18]
  ])
  assert.deepEqual(
    subtitulos?.map((s) => s.ancla?.clip),
    ['esc-01', 'esc-01', orden[2], 'esc-02']
  )
  assert.equal(ajustes[orden[2]].fuente, 'esc-01')
  // Lo mismo que quema el export con el montaje ya guardado.
  const pos = calcularPosiciones([...HABLADOS, foto('imagen-1', 6)], ajustes, orden)
  assert.deepEqual(proyectarSubtitulos(subtitulos ?? [], pos), subtitulos)
})

test('una foto antes de una línea la corre entera, y en una unión corre todo el clip siguiente', () => {
  assert.deepEqual(lineasDe(conFotoEn(0.5).despues.present.subtitulos), [
    ['antes', 7, 8],
    ['uno dos tres', 9, 12],
    ['después', 13, 14],
    ['final', 17, 18]
  ])
  assert.deepEqual(lineasDe(conFotoEn(10).despues.present.subtitulos).at(-1), ['final', 17, 18])
})

test('una foto dentro de una línea la parte en dos, cada una con sus palabras y sin repetir su id', () => {
  // «uno» 3–3,9; «dos» 3,9–4,8; «tres» 4,8–6. En 4,2 «dos» suena sobre todo después: va a la copia, desde la foto.
  const { despues } = conFotoEn(4.2)
  const subs = despues.present.subtitulos ?? []
  assert.deepEqual(lineasDe(subs), [
    ['antes', 1, 2],
    ['uno', 3, 3.9],
    ['dos tres', 10.2, 12],
    ['después', 13, 14],
    ['final', 17, 18]
  ])
  assert.equal(new Set(subs.map((s) => s.id)).size, subs.length)
})

test('ninguna palabra se pierde ni se repite, se inserte donde se inserte, tampoco con el clip a otra velocidad', () => {
  for (const velocidad of [1, 2, 4, 0.5]) {
    const ajustes: Record<string, AjusteClip> =
      velocidad === 1 ? {} : { 'esc-01': { ...ajusteBase(), hasta: 10, velocidad } }
    const total = 10 / velocidad + 5
    for (let i = 0; i <= total * 20; i++) {
      const t = i / 20
      const { subtitulos } = conFotoEn(t, ajustes).despues.present
      assert.deepEqual(palabrasDe(subtitulos), TODAS, `a ${velocidad}×, en el segundo ${t}`)
      // Ninguna se ve sobre la foto.
      const { ajustes: aj, orden } = conFotoEn(t, ajustes).despues.present
      const pos = calcularPosiciones([...HABLADOS, foto('imagen-1', 6)], aj, orden)
      const k = pos.eff.findIndex((e) => e.c.nombre === 'imagen-1')
      for (const s of subtitulos ?? [])
        assert.ok(s.fin <= pos.S[k] + 0.011 || s.inicio >= pos.S[k] + 6 - 0.011, `${s.texto} sobre la foto en ${t}`)
    }
  }
  // A 2× la segunda mitad se corre los 6 s de la foto, no 12.
  const rapido = { 'esc-01': { ...ajusteBase(), hasta: 10, velocidad: 2 } }
  assert.deepEqual(lineasDe(conFotoEn(3.25, rapido).despues.present.subtitulos), [
    ['antes', 0.5, 1],
    ['uno dos tres', 1.5, 3],
    ['después', 9.5, 10],
    ['final', 12, 13]
  ])
})

test('una línea junto al final del clip sigue ahí aunque lo que queda detrás de la foto sea demasiado corto para verse', () => {
  // La segunda mitad (0,1 s) no llega a pedazo: la palabra se queda en la primera.
  const pos = calcularPosiciones(HABLADOS, {}, [])
  const subs = subtitulosDeClips(pos, { 'esc-01': [{ start: 9.7, end: 10, text: 'fin' }] })
  assert.deepEqual(lineasDe(conFotoEn(9.9, {}, subs).despues.present.subtitulos), [['fin', 9.7, 9.9]])
  assert.deepEqual(palabrasDe(conFotoEn(9.83, {}, subs).despues.present.subtitulos), ['fin'])
})

test('una línea de antes, sin ancla, también sigue a su mitad; y un deshacer lo devuelve todo', () => {
  const vieja: SubtituloItem = { id: 'vieja', texto: 'de antes', inicio: 7, fin: 8 }
  const { antes, despues } = conFotoEn(6.5, {}, [vieja])
  assert.deepEqual(lineasDe(despues.present.subtitulos), [['de antes', 13, 14]])
  assert.deepEqual(editorClipsReducer(despues, { type: 'UNDO' }).present, antes.present)
  const auto = conFotoEn(4.2)
  const deshecho = editorClipsReducer(auto.despues, { type: 'UNDO' })
  assert.deepEqual(deshecho.present, auto.antes.present)
  assert.deepEqual(editorClipsReducer(deshecho, { type: 'REDO' }).present, auto.despues.present)
})

test('una foto entra con los 6 s de «Pasar a video» (la misma constante), y un video con su largo entero', () => {
  const f = motor.fuenteAlInsertar({ tipo: 'imagen', src: 'imagenes/gato.png', duracion: 0 }, ['imagen-1', 'esc-01'])
  assert.equal(f.hasta, SEGUNDOS_VIDEO.porDefecto)
  assert.deepEqual(f.fuente, { id: 'imagen-2', ruta: 'imagenes/gato.png', tipo: 'imagen' })
  const v = motor.fuenteAlInsertar({ tipo: 'video', src: 'videos/toma.mp4', duracion: 7.456 }, [])
  assert.equal(v.hasta, 7.46)
  assert.deepEqual(v.fuente, { id: 'video-1', ruta: 'videos/toma.mp4', tipo: 'video' })
  // Una foto de «Mis imágenes» se declara con su nombre: su archivo se llama por su contenido.
  const g = motor.fuenteAlInsertar({ tipo: 'imagen', src: 'imagenes/medio-01.png', duracion: 0 }, [], 'Gato')
  assert.deepEqual(g.fuente, { id: 'imagen-1', ruta: 'imagenes/medio-01.png', tipo: 'imagen', nombre: 'Gato' })
})

test('el formato sale del primer video (su forma, su tamaño y sus cuadros); con solo fotos, el elegido', () => {
  const fotos = [foto('imagen-1', 6)]
  assert.deepEqual(motor.formatoAlInsertar(fotos, { ancho: 1920, alto: 1080, fps: 25 }, { formato: 'vertical' }), {
    formato: 'horizontal',
    exportar: { resolucion: '1080p', fps: 24 }
  })
  // Lo demás del export se queda; un video cuadrado y pequeño, a 30.
  assert.deepEqual(
    motor.formatoAlInsertar([], { ancho: 720, alto: 720, fps: 29.97 }, { exportar: { bitrate: 'alta' } }),
    { formato: 'cuadrado', exportar: { bitrate: 'alta', resolucion: '720p', fps: 30 } }
  )
  assert.deepEqual(motor.formatoAlInsertar([], { ancho: 2160, alto: 3840, fps: 59.94 }, {}), {
    formato: 'vertical',
    exportar: { resolucion: '4k', fps: 60 }
  })
  // Solo fotos (sin medida de video): manda el formato elegido al crear el proyecto.
  assert.equal(motor.formatoAlInsertar(fotos, undefined, { formato: 'cuadrado' }), undefined)
  // Ya hay un video: el segundo no cambia nada.
  assert.equal(
    motor.formatoAlInsertar([clip('video-1', 3)], { ancho: 1920, alto: 1080, fps: 30 }, { formato: 'vertical' }),
    undefined
  )
})

test('la vista previa pasa por una foto quieta con el reloj, sin tocar el video, y el clip que sigue entra a su hora', () => {
  const clips = [foto('imagen-1', 2), clip('esc-02', 3)]
  const p = programaDe(calcularPosiciones(clips, {}), {}, (c) => c.ruta)
  assert.equal(p[0].imagen, true)
  assert.equal(p[0].d, 2)
  assert.equal(p[1].imagen, undefined)
  const env = entorno()
  const e: EstadoMotor = estadoInicial(0, 0)
  // Como `empezar`: la foto va a la capa de imagen de `a`; su video no carga nada ni suena.
  assert.equal(motor.ponerFuente(env, env.a, p[0]), false)
  assert.equal(env.a.imagen, 'imagen-1.png')
  assert.equal(env.a.src, '')
  let ms = 0
  for (; ms < 1990; ms += CUADRO) {
    assert.equal(paso(e, p, env, ms), 'sigue')
    env.a.avanzar(CUADRO)
    env.b.avanzar(CUADRO)
    assert.equal(e.i, 0, `a ${ms.toFixed(0)} ms ya no está la foto`)
    assert.ok(Math.abs(localOutDe(e, p[0], env.a, ms) - ms / 1000) < 1e-9)
    assert.ok(env.a.paused, 'la foto no reproduce su video')
  }
  // El clip que sigue ya espera en `b`, sin la foto encima; entra al llegar a los 2 s.
  assert.equal(env.b.src, 'esc-02.mp4')
  assert.equal(env.b.imagen, null)
  for (; ms < 2100; ms += CUADRO) paso(e, p, env, ms)
  assert.equal(e.i, 1)
  assert.equal(e.cur, 'b')
  assert.ok(!env.b.paused, 'el clip suena')
  assert.equal(visible(env), env.b)
  // Un video que vuelve a usar la capa de la foto la apaga.
  assert.equal(motor.ponerFuente(env, env.a, p[1]), true)
  assert.equal(env.a.imagen, null)
  assert.equal(env.a.src, 'esc-02.mp4')
})

test('Proyecto lista los videos y fotos que el proyecto declara: uno por archivo, con su nombre y su largo', () => {
  const fuentes = [
    { id: 'video-1', ruta: 'videos/Mi-toma.mp4', tipo: 'video' as const },
    { id: 'imagen-1', ruta: 'imagenes/medio-0123456789abcdef.png', tipo: 'imagen' as const, nombre: 'Gato' },
    // El mismo video puesto dos veces: una sola fila.
    { id: 'video-2', ruta: 'videos/Mi-toma.mp4', tipo: 'video' as const }
  ]
  const clips = [
    { ...clip('video-1', 7.5), tipo: 'video' as const },
    { ...foto('imagen-1', 6), nombre: 'imagen-1' },
    { ...clip('video-2', 7.5), tipo: 'video' as const }
  ]
  assert.deepEqual(motor.mediosDelProyecto(fuentes, clips), [
    { tipo: 'video', src: 'videos/Mi-toma.mp4', nombre: 'Mi-toma', duracion: 7.5 },
    { tipo: 'imagen', src: 'imagenes/medio-0123456789abcdef.png', nombre: 'Gato', duracion: 0 }
  ])
  // Borrar su clip de la línea no lo quita de la lista: la fuente sigue declarada (si no, se perdería el archivo).
  assert.equal(motor.mediosDelProyecto(fuentes, []).length, 2)
  assert.equal(motor.mediosDelProyecto(fuentes, [])[0].duracion, 0)
  assert.deepEqual(motor.mediosDelProyecto(undefined, clips), [])
  // El nombre es del archivo: vale aunque lo lleve otra de sus fuentes. Sin ninguno, el del archivo.
  const foto1 = { id: 'imagen-1', ruta: 'imagenes/medio-01.png', tipo: 'imagen' as const }
  assert.equal(motor.mediosDelProyecto([foto1, { ...foto1, id: 'imagen-2', nombre: 'Gato' }], [])[0].nombre, 'Gato')
  assert.equal(motor.mediosDelProyecto([foto1], [])[0].nombre, 'medio-01')
})

test('con la línea vacía no hay nada que exportar; un audio o un texto solos sí se exportan', () => {
  const p = programaDe(calcularPosiciones([clip('esc-01', 2)], {}), {}, (c) => c.ruta)
  assert.equal(motor.lineaVacia([], [], []), true)
  assert.equal(motor.lineaVacia(p, [], []), false)
  assert.equal(motor.lineaVacia([], [{ id: 'mus-1' }], []), false)
  assert.equal(motor.lineaVacia([], [], [{ id: 't1' }]), false)
  assert.equal(motor.lineaVacia([], [], [], [{ id: 'img-1' }]), false)
})

test('sin pista principal, un fondo negro da el reloj para ver las imágenes encima; con ella, nada cambia', () => {
  const p = programaDe(calcularPosiciones([clip('esc-01', 2)], {}), {}, (c) => c.ruta)
  assert.equal(motor.conFondo(p, 9), p)
  assert.deepEqual(motor.conFondo([], 0), [])
  const [fondo, ...mas] = motor.conFondo([], 4)
  assert.equal(mas.length, 0)
  assert.deepEqual([fondo.d, fondo.fin, fondo.imagen, fondo.tr], [4, 4, true, 0])
  assert.deepEqual(motor.cuadroEn([fondo], [0], 3), { i: 0, local: 3 })
})

test('una foto no tiene velocidad, reversa, congelado ni audio; duplicarla sí', () => {
  assert.deepEqual(motor.controlesDeClip('imagen'), {
    velocidad: false,
    reversa: false,
    congelar: false,
    audio: false,
    duplicar: true
  })
  const todos = { velocidad: true, reversa: true, congelar: true, audio: true, duplicar: true }
  assert.deepEqual(motor.controlesDeClip('video'), todos)
  assert.deepEqual(motor.controlesDeClip(undefined), todos)
})

test('el audio de un clip partido se llama como su clip en la fila Video, no por su id', () => {
  const ajustes = { 'video-1': {}, 'video-1~p1': { fuente: 'video-1' } }
  assert.equal(motor.nombreDeClip('video-1', ajustes), 'video-1')
  assert.equal(motor.nombreDeClip('video-1~p1', ajustes), 'video-1 copia')
  ponerIdioma('en')
  assert.deepEqual(
    ['video-1', 'video-1~p1'].map((n) => motor.nombreDeClip(n, ajustes)),
    ['video-1', 'video-1 copy'],
    'lo que puso la persona, igual'
  )
  ponerIdioma('es-419')
  const nombre = (a: { nombre: string; origenClip?: string }) => motor.nombreDeAudio(a, ajustes)
  // Enlazado, y separado (se guarda como «Audio <clip>»).
  assert.equal(nombre({ nombre: 'video-1~p1', origenClip: 'video-1~p1' }), 'video-1 copia')
  assert.equal(nombre({ nombre: 'Audio video-1~p1', origenClip: 'video-1~p1' }), 'Audio video-1 copia')
  assert.equal(nombre({ nombre: 'video-1', origenClip: 'video-1' }), 'video-1')
  // Una música no es de un clip: su nombre, tal cual.
  assert.equal(nombre({ nombre: 'Lluvia ~p1' }), 'Lluvia ~p1')
})

/* ---------- Las 5 transiciones nuevas en la previa, con la cuenta del export (Spec 22.D2) ---------- */

/** Un caso para `delExport`: la transición con sus ajustes, sus `F` cuadros y el tamaño del video. */
type CasoUnion = { tipo: string; params: ParamsTransicion; F: number; W: number; H: number }
/** Un cuadro de la unión según el grafo de `unir.py`: las 4 esquinas de cada lado (con sus 2 px de borde), las σ en px
 *  de video y lo que pesa lo que entra. */
type CuadroDelExport = {
  sale: [number, number][]
  entra: [number, number][]
  sigmas: { sale: number; entra: number; junto: number }
  peso: number
}

/**
 * Lo que pinta el export en cada cuadro de cada caso: no una copia de la cuenta, sino las expresiones del grafo que
 * devuelve `ventana_transicion` de `unir.py`, evaluadas cuadro a cuadro.
 */
const LEER_GRAFO = `
import json, math, re, sys
sys.path.insert(0, sys.argv[1])
import unir
FN = {"si": lambda c, a, b: a if c else b, "lt": lambda a, b: a < b, "pow": pow, "floor": math.floor, "abs": abs,
      "cos": math.cos, "sin": math.sin}
def val(e, **v):
    e = re.sub(r"\\bin\\b", "_in", re.sub(r"\\bif\\(", "si(", e))
    return eval(e, {"__builtins__": {}}, {**FN, **v})
def caso(c):
    F, W, H = c["F"], c["W"], c["H"]
    fs = unir.ventana_transicion(c["tipo"], unir.params_transicion(c["tipo"], c["params"]), F, W, H, 30, "a", "b", "s", 1)
    g = ";".join(fs)
    def sigma(n, k):
        m = re.search(r"\\[" + n + str(k) + r"\\]trim=[^\\[]*?gblur=sigma=([\\d.]+)", g)
        return float(m[1]) if m else 0.0
    borde = [(-2, -2), (W + 2, -2), (-2, H + 2), (W + 2, H + 2)]
    out = []
    for k in range(F):
        sale = entra = borde
        pila = re.search(r"\\[(\\w+)\\]\\[(\\w+)\\]([hv])stack=inputs=2,crop=\\d+:\\d+:x='?([^':]+)'?:y='?([^':]+)'?:exact", g)
        if pila:
            x, y = val(pila[4], n=k), val(pila[5], n=k)
            lejos = (W, 0) if pila[3] == "h" else (0, H)
            sitio = {pila[1]: (-x, -y), pila[2]: (lejos[0] - x, lejos[1] - y)}
            sale, entra = ([(p + sitio[n][0], q + sitio[n][1]) for p, q in borde] for n in ("t1a", "t1b"))
        lados = [f for f in fs if "perspective=" in f]
        if lados:
            def esquinas(f):
                e = dict(re.findall(r"([xy]\\d)='([^']+)'", f))
                # perspective da el sitio en el cuadro con borde: el del video está 2 px antes.
                return [(val(e[f"x{n}"], _in=k + 1) - 2, val(e[f"y{n}"], _in=k + 1) - 2) for n in range(4)]
            sale, entra = (esquinas(next(f for f in lados if f.startswith(f"[t1{n}]"))) for n in "ab")
        dur = re.search(r"xfade=transition=fade:duration=([\\d.]+):offset=0", g)
        out.append({"sale": sale, "entra": entra, "peso": k / 30 / float(dur[1]) if dur else 1,
                    "sigmas": {"sale": sigma("t1s", k), "entra": sigma("t1r", k), "junto": sigma("t1l", k)}})
    return out
print(json.dumps([caso(c) for c in json.load(sys.stdin)]))
`
const python = rutaPython()
const hayPython = spawnSync(python, ['--version']).status === 0

function delExport(casos: CasoUnion[]): CuadroDelExport[][] {
  const scripts = join(import.meta.dirname, '..', '..', 'skills', 'video-base', 'scripts')
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', LEER_GRAFO, scripts], {
    encoding: 'utf8',
    input: JSON.stringify(casos),
    maxBuffer: 256 * 1024 * 1024
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/** Las 4 esquinas de un lado como lo pinta la previa, con los 2 px de borde del export, en px de un video de `W`×`H`. */
function esquinasDe(l: LadoTransicion, W: number, H: number): [number, number][] {
  const a = (l.angulo * Math.PI) / 180
  return [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ].map(([sx, sy]) => {
    const [px, py] = [sx * (W / 2 + 2), sy * (H / 2 + 2)]
    return [
      W / 2 + l.x * W + l.escala * (px * Math.cos(a) - py * Math.sin(a)),
      H / 2 + l.y * H + l.escala * (px * Math.sin(a) + py * Math.cos(a))
    ]
  })
}

test('22.D2: cada transición nueva pinta cada cuadro con los números del export, en todas sus direcciones', {
  skip: !hayPython
}, () => {
  const casos: CasoUnion[] = []
  for (const [tipo, base] of Object.entries(PARAMS_TRANSICION))
    for (const [W, H] of [
      [1080, 1920],
      [1920, 1080],
      [1080, 1080]
    ])
      for (const dir of base.dirs ?? [undefined])
        for (const { id: curva } of CURVAS_ANIM)
          for (const fuerza of base.fuerza === undefined ? [undefined] : [0, base.fuerza, 1])
            casos.push({ tipo, params: { dir, curva, fuerza }, F: 11, W, H })
  const mal: string[] = []
  const peor = { esquina: 0, sigma: 0, peso: 0 }
  delExport(casos).forEach((cuadros, n) => {
    const { tipo, params, F, W, H } = casos[n]
    const env = entorno()
    env.tamano = { ancho: W, alto: H }
    const seg = { ...programa(1)[0], tipo, params }
    cuadros.forEach((x, k) => {
      mezcla(env, env.a, env.b, k / F, tipo, 1, 1, seg, seg)
      const c = env.union?.cuadro
      assert.ok(c, `${tipo} no se pinta`)
      assert.equal(env.union?.sale.v, env.a)
      assert.equal(env.union?.entra.v, env.b)
      const lejos = (l: LadoTransicion, es: [number, number][]) =>
        Math.max(...esquinasDe(l, W, H).map(([px, py], j) => Math.hypot(px - es[j][0], py - es[j][1])))
      const lado = Math.min(W, H)
      const dif = {
        esquina: Math.max(lejos(c.sale, x.sale), lejos(c.entra, x.entra)),
        sigma: Math.max(
          Math.abs(c.sale.sigma * lado - x.sigmas.sale),
          Math.abs(c.entra.sigma * lado - x.sigmas.entra),
          Math.abs(c.sigma * lado - x.sigmas.junto)
        ),
        peso: Math.abs(c.peso - x.peso)
      }
      for (const q of ['esquina', 'sigma', 'peso'] as const) peor[q] = Math.max(peor[q], dif[q])
      // Las expresiones del grafo van con 4 a 6 decimales: es todo lo que puede haber entre los dos.
      if (dif.esquina > 0.1 || dif.sigma > 1e-4 || dif.peso > 1e-4)
        mal.push(`${tipo} ${JSON.stringify(params)} ${W}×${H}, cuadro ${k} de ${F}: ${JSON.stringify(dif)}`)
    })
  })
  assert.deepEqual(mal.slice(0, 5), [], `lo que más se aparta: ${JSON.stringify(peor)}`)
})

/** Dónde empieza cada tramo del programa en la salida, como `salidas` del monitor. */
const salidasDe = (p: SegProg[]) => {
  const S = [0]
  for (let i = 1; i < p.length; i++) S.push(S[i - 1] + p[i - 1].d - p[i - 1].tr)
  return S
}

test('22.D2: una unión se ve igual sonando, en pausa, al recorrerla y al arrancar en medio, con sus ajustes', () => {
  const clips = ['esc-01', 'esc-02', 'esc-03'].map((n) => clip(n, 3))
  for (const tipo of [...Object.keys(PARAMS_TRANSICION), 'fade', 'slideleft']) {
    const params: ParamsTransicion | undefined =
      tipo in PARAMS_TRANSICION ? { curva: 'lineal', ...(tipo === 'giro' ? { dir: 'izquierda' } : {}) } : undefined
    const ajustes = { 'esc-01': { transicion: tipo, transicionDur: 0.35, transicionParams: params } }
    const p = programaDe(calcularPosiciones(clips, ajustes), ajustes, (c) => c.ruta, 30)
    assert.deepEqual(p[0].params, params)
    const S = salidasDe(p)
    const ver = (env: EntornoDePrueba) => ({
      cuadro: env.union?.cuadro,
      a: env.a.style.opacity,
      b: env.b.style.opacity,
      ta: env.a.style.transform,
      tb: env.b.style.transform
    })
    const env = entorno()
    env.a.src = p[0].src
    void env.a.play()
    const e = estadoInicial(0, 0)
    let vistos = 0
    for (let ms = CUADRO; ms < 3600; ms += CUADRO) {
      env.a.avanzar(CUADRO)
      env.b.avanzar(CUADRO)
      paso(e, p, env, ms)
      if (!e.blend) {
        assert.equal(env.union, null, `${tipo}: la unión sigue a la vista fuera de ella`)
        continue
      }
      vistos++
      // En pausa, el mismo segundo: los mismos tramos, el mismo avance y la misma pintura.
      const t = S[1] + (ms - e.t0) / 1000
      const c = motor.cuadroEn(p, S, t)
      assert.ok(c?.entra, `${tipo}: en pausa no se ve la unión en ${t.toFixed(3)} s`)
      assert.equal(c.i, 0)
      const quieto = entorno()
      mezcla(quieto, quieto.a, quieto.b, c.entra.pr, tipo, 0, 0, p[0], p[1], c.local, c.entra.local)
      const [x, y] = [ver(env), ver(quieto)]
      const nums = (v: unknown) => (JSON.stringify(v).match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number)
      for (const [k, v] of nums(x).entries())
        assert.ok(Math.abs(v - nums(y)[k]) < 1e-6, `${tipo}: ${v} y en pausa ${nums(y)[k]}`)
    }
    // 0,35 s a 30 cuadros: el export hace 11 cuadros en las nuevas (0,3667 s) y deja 0,35 s en las de xfade.
    const dura = tipo in PARAMS_TRANSICION ? 11 / 30 : 0.35
    assert.ok(Math.abs(vistos / 60 - dura) <= 1.5 / 60, `${tipo}: la unión se vio ${vistos} cuadros`)
    // Arrancar en medio de la unión sigue desde ahí, no la empieza otra vez.
    const otra = entorno()
    const t = S[1] + 0.2
    const m = motor.arrancar(otra, p, S, t, 1000)
    assert.ok(m?.blend, `${tipo}: arrancó fuera de la unión`)
    assert.ok(Math.abs(otra.a.currentTime - t) < 1e-9 && Math.abs(otra.b.currentTime - 0.2) < 1e-9)
    assert.ok(!otra.a.paused && !otra.b.paused)
    paso(m, p, otra, 1000)
    const c = motor.cuadroEn(p, S, t)
    assert.ok(c?.entra)
    assert.ok(Math.abs((1000 - m.t0) / m.dur - c.entra.pr) < 1e-9)
    paso(m, p, otra, 1000 + dura * 1000)
    assert.equal(m.i, 1)
    assert.equal(otra.union, null)
  }
})

test('22.D2: en la unión, una foto y una reversa siguen su propio reloj, no empiezan de nuevo', () => {
  const casos: [ClipRecorte[], Record<string, Partial<AjusteClip>>][] = [
    [[foto('imagen-1', 2), clip('esc-02', 3)], { 'imagen-1': { hasta: 2, transicion: 'zoom' } }],
    [
      [clip('esc-01', 2), clip('esc-02', 3)],
      { 'esc-01': { reversa: true, transicion: 'zoom' }, 'esc-02': { reversa: true } }
    ]
  ]
  for (const [clips, ajustes] of casos) {
    const p = programaDe(calcularPosiciones(clips, ajustes), ajustes, (c) => c.ruta, 30)
    const env = entorno()
    const e = motor.arrancar(env, p, salidasDe(p), 0, 0)
    assert.ok(e)
    let vistos = 0
    for (let ms = CUADRO; ms < 2200; ms += CUADRO) {
      if (!p[0].reversa) env.b.avanzar(CUADRO)
      paso(e, p, env, ms)
      if (!env.union) continue
      vistos++
      // Lo que sale va por el final de su tramo; lo que entra, por su principio.
      assert.ok(Math.abs(env.union.sale.t - Math.min(2, ms / 1000)) < 1e-6, `sale en ${env.union.sale.t}`)
      assert.ok(Math.abs(env.union.entra.t - (ms - e.t0) / 1000) < 1e-6)
      if (p[0].reversa) {
        assert.ok(
          Math.abs(env.a.currentTime - Math.max(0, 2 - ms / 1000)) <= 0.07,
          `a ${ms | 0} ms, ${env.a.currentTime}`
        )
        assert.ok(Math.abs(env.b.currentTime - (3 - env.union.entra.t)) <= 0.07)
      }
    }
    assert.ok(vistos > 20)
  }
})

test('22.D2: Desvanecer acaba en el final del bloque también recortado y con velocidad', () => {
  const keyframes = keyframesDeAnimacion('desvanecer', 4)
  const casos: Partial<AjusteClip>[] = [
    { keyframes },
    { keyframes, hasta: 2.5 },
    { keyframes, desde: 1, quita: [[2, 2.5]] },
    { keyframes, velocidad: 2 }
  ]
  for (const a of casos) {
    const pos = calcularPosiciones([clip('esc-01', 4)], { 'esc-01': a })
    const p = programaDe(pos, { 'esc-01': a }, (c) => c.ruta)
    // Por bloque: su último tramo acaba transparente y 0,6 s antes de su final aún se ve entero.
    for (const e of pos.eff) {
      const suyos = p.splice(0, e.segs.length)
      const op = (t: number) => {
        let s = 0
        for (const x of suyos) {
          if (t <= s + x.d + 1e-9) return motor.transformDe(x, t - s).opacidad
          s += x.d
        }
        return Number.NaN
      }
      const dice = `${JSON.stringify({ ...a, keyframes: 0 })}, bloque de ${e.d} s`
      assert.ok(op(e.d) < 0.01, `${dice}: al final se ve ${op(e.d)}`)
      assert.ok(op(e.d - 0.3) > 0.05 && op(e.d - 0.3) < 0.95, `${dice}: a la mitad se ve ${op(e.d - 0.3)}`)
      assert.equal(op(e.d - 0.61), 1, dice)
    }
  }
})

/** FFmpeg y ffprobe, para mirar lo que de verdad sale del grafo de `unir.py`. */
const hayFfmpeg = !spawnSync('ffprobe', ['-version']).error && !spawnSync('ffmpeg', ['-version']).error

/** Corre `codigo` en Python con `unir` importado y `entra` en `ENTRA`; devuelve el JSON que imprime. */
function conUnir<T>(codigo: string, entra: unknown): T {
  const scripts = join(import.meta.dirname, '..', '..', 'skills', 'video-base', 'scripts')
  const cabeza =
    'import json, re, subprocess, sys, tempfile\nfrom concurrent.futures import ThreadPoolExecutor\n' +
    'from pathlib import Path\nsys.path.insert(0, sys.argv[1])\nimport unir\nENTRA = json.load(sys.stdin)\n'
  const r = spawnSync(python, ['-B', '-X', 'utf8', '-c', cabeza + codigo, scripts], {
    encoding: 'utf8',
    input: JSON.stringify(entra),
    maxBuffer: 64 * 1024 * 1024
  })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}

/**
 * El pedazo `[x, y, ancho, alto]` que toma el `crop` de `unir.py` de una fuente de ese tamaño y formato: el filtro que
 * escribe `unir`, corrido por FFmpeg sobre una imagen en la que cada píxel dice su sitio (módulo 16).
 */
const CROP_DEL_EXPORT = `
def caso(c):
    vw, vh, fmt, crop = c["vw"], c["vh"], c["fmt"], c["crop"]
    m = unir.unir([Path("foto.png")], [[(0, 1)]], None, 1080, 1920, piezas_meta=[{"imagen": True, "crop": crop}])
    f = re.search(r"\\]crop=[^,]*(iw[^,]*),scale=", ";".join(m.video[0]))
    if not f:
        return [0, 0, vw, vh]
    sitio = "mod(X,16)*16+mod(Y,16)"
    pinta = f"geq=r='{sitio}':g='{sitio}':b='{sitio}'" if fmt == "rgb24" else f"geq=lum='{sitio}':cb=128:cr=128"
    vf = f"format={fmt},{pinta},{f[0][1:-len(',scale=')]},showinfo"
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "info", "-f", "lavfi", "-i", f"nullsrc=s={vw}x{vh}:d=0.04", "-vf", vf,
                        "-frames:v", "1", "-f", "rawvideo", "-"], capture_output=True, check=True)
    w, h = map(int, re.search(rb" s:(\\d+)x(\\d+) ", r.stderr).groups())
    def cerca(resto, exacto):
        return min((n for n in range(resto, 4096, 16)), key=lambda n: abs(n - exacto))
    return [cerca(r.stdout[0] // 16, crop["x"] * vw), cerca(r.stdout[0] % 16, crop["y"] * vh), w, h]
with ThreadPoolExecutor(4) as hilos:
    print(json.dumps(list(hilos.map(caso, ENTRA))))
`

test('un recorte toma los mismos píxeles de la fuente que el `crop` de unir.py: videos y fotos', {
  skip: !hayPython || !hayFfmpeg
}, () => {
  const crops = [
    { x: 0, y: 0, w: 1, h: 1 },
    { x: 0.075, y: 0.075, w: 0.85, h: 0.85 },
    { x: 0.14, y: 0.14, w: 0.72, h: 0.72 },
    { x: 0.03, y: 0.23, w: 0.72, h: 0.72 },
    // `unir.py` no recorta menos de un 0,5 %, y no pasa del borde ni baja del 10 %.
    { x: 0.004, y: 0, w: 0.996, h: 1 },
    { x: 0.5, y: 0.5, w: 0.9, h: 0.05 }
  ]
  const casos = [
    { vw: 1920, vh: 1080, fmt: 'yuv420p' },
    { vw: 406, vh: 724, fmt: 'yuv420p' },
    { vw: 854, vh: 480, fmt: 'yuv420p' },
    { vw: 1001, vh: 667, fmt: 'yuv420p' },
    { vw: 1001, vh: 667, fmt: 'rgb24' },
    { vw: 854, vh: 481, fmt: 'rgb24' }
  ].flatMap((f) => crops.map((crop) => ({ ...f, crop })))
  const mal: string[] = []
  conUnir<number[][]>(CROP_DEL_EXPORT, casos).forEach(([X, Y, W, H], n) => {
    const { vw, vh, fmt, crop } = casos[n]
    const entera = fmt === 'rgb24'
    for (const [w, h] of [
      [1080, 1920],
      [1920, 1080],
      [1080, 1080]
    ]) {
      const k = Math.max(w / W, h / H)
      const esperado = [X + (W - w / k) / 2, Y + (H - h / k) / 2, w / k, h / k]
      const da = motor.encuadre(vw, vh, w, h, crop, { w: vw, h: vh, entera })
      if (da.some((v, j) => Math.abs(v - esperado[j]) > 1e-6))
        mal.push(`${fmt} ${vw}×${vh} ${JSON.stringify(crop)} en ${w}×${h}: ${da} ≠ ${esperado}`)
    }
  })
  assert.deepEqual(mal.slice(0, 5), [], `${mal.length} casos`)
  // De un proxy no se sabe lo que mide su fuente: la fracción exacta.
  assert.deepEqual(motor.encuadre(960, 540, 960, 540, crops[1]), [72, 40.5, 816, 459])
  assert.ok(motor.esEntera('/p/foto.PNG') && motor.esEntera('/api/piezas/archivo?ruta=%2Fp%2Ff.png&t=1'))
  assert.ok(!motor.esEntera('/api/piezas/archivo?ruta=%2Fp%2Ff.jpg&t=1') && !motor.esEntera('/p/f.webp'))
})

test('22.D2: un video sin recorte llena el cuadro como en el export: `scale` hasta cubrirlo y `crop` al centro', () => {
  for (const [vw, vh] of [
    [1920, 1080],
    [1080, 1920],
    [640, 480]
  ])
    for (const [w, h] of [
      [1080, 1920],
      [1920, 1080],
      [1080, 1080]
    ]) {
      const k = Math.max(w / vw, h / vh)
      const esperado = [(vw - w / k) / 2, (vh - h / k) / 2, w / k, h / k]
      const da = motor.encuadre(vw, vh, w, h)
      for (const [j, v] of esperado.entries())
        assert.ok(Math.abs(v - da[j]) < 1e-6, `${vw}×${vh} en ${w}×${h}: ${da} ≠ ${esperado}`)
    }
})

/**
 * El cuadro de la fuente que sale en cada cuadro de un clip en el export: el grafo de `unir.py` corrido sobre un clip de
 * 4 s a 30 cuadros cuyo gris dice su número.
 */
const CUADROS_DEL_EXPORT = `
with tempfile.TemporaryDirectory() as d:
    clip = Path(d) / "clip.mkv"
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", "nullsrc=s=32x32:r=30:d=4,format=yuv420p,geq=lum='20+N':cb=128:cr=128",
                    "-c:v", "ffv1", str(clip)], check=True)
    def caso(c):
        m = unir.unir([clip], [[tuple(s) for s in c["segs"]]], None, 32, 32,
                      piezas_meta=[{"reversa": c["reversa"], "velocidad": c["vel"]}])
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(clip), "-filter_complex",
                            ";".join(m.video[0]).replace(unir.ENTRADA, "0"), "-map", "[v0]", "-f", "rawvideo", "-"],
                           capture_output=True, check=True)
        return [b - 20 for b in r.stdout[::32 * 32 * 3 // 2]]
    print(json.dumps([caso(c) for c in ENTRA]))
`

test('un clip al revés con partes quitadas va en el orden del export: sonando, en pausa y al arrancar', {
  skip: !hayPython || !hayFfmpeg
}, () => {
  const casos: Partial<AjusteClip>[] = [
    { reversa: true, quita: [[1, 2]] },
    // Tres tramos de largos distintos, recortado y al doble.
    {
      reversa: true,
      desde: 0.5,
      quita: [
        [1, 1.6],
        [2, 3]
      ],
      velocidad: 2
    },
    { reversa: true },
    { quita: [[1, 2]] }
  ]
  const clips = [clip('esc-01', 4), clip('esc-02', 4)]
  const progs = casos.map((a) => {
    const ajustes = { 'esc-01': a }
    const pos = calcularPosiciones(clips, ajustes)
    return { pos, p: programaDe(pos, ajustes, (c) => c.ruta) }
  })
  const salen = conUnir<number[][]>(
    CUADROS_DEL_EXPORT,
    progs.map(({ pos }) => ({ segs: pos.eff[0].segs, reversa: pos.eff[0].reversa, vel: pos.eff[0].vel }))
  )
  progs.forEach(({ pos, p }, n) => {
    const S = salidasDe(p)
    const d = pos.eff[0].d
    const dice = JSON.stringify(casos[n])
    assert.ok(Math.abs(salen[n].length - d * 30) <= 1, `${dice}: ${salen[n].length} cuadros en ${d} s`)
    const env = entorno()
    const e = motor.arrancar(env, p, S, 0, 0)
    assert.ok(e)
    const mal: string[] = []
    // Cada cuadro, en su mitad. La previa puede ir hasta 1,2 cuadros antes al final de un tramo (`segundoDe`) y, sonando
    // al revés, busca al apartarse 0,05 s y pasa de un tramo a otro en el repintado más cercano: uno antes o después.
    const mira = (como: string, k: number, s: number, tope: number, vecinos = 0) => {
      const va = s * 30 - 0.5
      const cerca = salen[n].slice(Math.max(0, k - vecinos), k + vecinos + 1)
      if (Math.min(...cerca.map((x) => Math.abs(va - x))) > tope)
        mal.push(`${como}, cuadro ${k}: ${va.toFixed(1)} y no ${salen[n][k]}`)
    }
    for (let k = 0; k < salen[n].length - 1; k++) {
      const t = (k + 0.5) / 30
      const c = motor.cuadroEn(p, S, t)
      assert.ok(c)
      const sigue = entorno()
      motor.arrancar(sigue, p, S, t, 0)
      mira('en pausa', k, motor.segundoDe(p[c.i], c.local), 1.3 + pos.eff[0].vel)
      mira('al arrancar', k, sigue.a.currentTime, 1.3 + pos.eff[0].vel)
      const ms = t * 1000
      for (const v of [env.a, env.b]) v.avanzar(k ? 1000 / 30 : ms)
      paso(e, p, env, ms)
      mira('sonando', k, env[e.cur].currentTime, 2.8 + pos.eff[0].vel, 1)
    }
    assert.deepEqual(mal.slice(0, 4), [], `${dice}: ${mal.length} de ${salen[n].length * 3}`)
  })
})

test('al revés con partes quitadas, los keyframes, las animaciones y la unión siguen el orden en que se ve', () => {
  const clips = [clip('esc-01', 4), clip('esc-02', 4)]
  const ajustes: Record<string, Partial<AjusteClip>> = {
    'esc-01': {
      reversa: true,
      quita: [[1, 2.5]],
      transicion: 'zoom',
      transicionDur: 0.4,
      keyframes: keyframesDeAnimacion('desvanecer', 2.5)
    }
  }
  const p = programaDe(calcularPosiciones(clips, ajustes), ajustes, (c) => c.ruta)
  assert.deepEqual(
    p.map((s) => [s.desde, s.fin, s.enBloque, s.largo, s.tipo]),
    [
      [2.5, 4, 0, 2.5, ''],
      [0, 1, 1.5, 2.5, 'zoom'],
      [0, 4, 0, 4, '']
    ]
  )
  // Lo último que se ve es el principio de la fuente: ahí se desvanece, no en el corte.
  assert.equal(motor.transformDe(p[0], 1.5).opacidad, 1)
  assert.ok(motor.transformDe(p[1], 1).opacidad < 0.01)
  // Y hacia delante, o una foto (que no tiene reversa), todo en su orden de siempre.
  const orden = (c: ClipRecorte, a: Partial<AjusteClip>) =>
    programaDe(calcularPosiciones([c], { [c.nombre]: a }), { [c.nombre]: a }, (x) => x.ruta).map((s) => s.desde)
  assert.deepEqual(orden(clips[0], { quita: [[1, 2.5]] }), [0, 2.5])
  assert.deepEqual(orden(foto('imagen-1', 4), { hasta: 4, reversa: true, quita: [[1, 2.5]] }), [0, 2.5])
})

test('22.D3: tocar una unión cambia la huella de las uniones y no la de los tramos: el monitor se queda y se repinta', () => {
  const clips = ['esc-01', 'esc-02', 'esc-03'].map((n) => clip(n, 4))
  const de = (a: Partial<AjusteClip>) => {
    const ajustes = { 'esc-01': { transicion: 'latigazo', transicionDur: 0.6, ...a } }
    return motor.huellasDe(programaDe(calcularPosiciones(clips, ajustes), ajustes, (c) => c.ruta))
  }
  const antes = de({})
  // El mismo programa armado otra vez: nada que pintar.
  assert.deepEqual(de({}), antes)
  const cambios: Partial<AjusteClip>[] = [
    { transicion: 'giro' },
    { transicion: '', transicionDur: undefined },
    { transicionDur: 0.9 },
    { transicionParams: { dir: 'arriba' } },
    { transicionParams: { curva: 'lineal' } },
    { transicionParams: { fuerza: 0.8 } }
  ]
  for (const c of cambios) {
    const dice = JSON.stringify(c)
    assert.equal(de(c).tramos, antes.tramos, dice)
    assert.notEqual(de(c).uniones, antes.uniones, dice)
  }
  // Recortar un clip sí cambia lo que suena.
  assert.notEqual(de({ desde: 1 }).tramos, antes.tramos)
  // Darle la vuelta, su sentido: el monitor se para, y no siguen sonando su video y su sonido al revés a la vez.
  assert.equal(de({ reversa: true }).tramos, antes.tramos)
  assert.notEqual(de({ reversa: true }).sentido, antes.sentido)
})

test('22.D3: los ajustes de un clip que aún no se tocó traen su transición entera, y una copia, su fuente', () => {
  const union = { transicion: 'giro', transicionDur: 0.9, transicionParams: { fuerza: 0.8 } }
  const cortes = [{ t: 2, transicion: 'zoom', transicionDur: 0.7 }]
  const aj = motor.ajusteDeClip({ ...clip('esc-01~c1', 4), ...union, cortes, fuente: 'esc-01', mtime: 1, voz: 'v.mp4' })
  assert.deepEqual(aj, { ...ajusteBase(), hasta: 4, ...union, cortes, fuente: 'esc-01' })
})

test('la unión se pinta cuando cada video ya lleva la imagen de su tramo, también la primera vez que se ve', () => {
  const clips = ['esc-01', 'esc-02'].map((n) => clip(n, 3))
  for (const tipo of Object.keys(PARAMS_TRANSICION)) {
    const ajustes = { 'esc-01': { transicion: tipo }, 'esc-02': { crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } } }
    const p = programaDe(calcularPosiciones(clips, ajustes), ajustes, (c) => c.ruta)
    const env = entorno()
    // Lo que enseña cada video: el lienzo de la unión pinta su recorte (`verRecorte` e `imagenDe` del monitor).
    const lleva = new Map<VideoDePrueba, SegProg | undefined>()
    const pintadas: (SegProg | undefined)[][] = []
    const { visual } = env
    env.visual = (v, seg, ...resto) => {
      lleva.set(v, seg)
      visual(v, seg, ...resto)
    }
    env.componer = (u) => {
      if (u) pintadas.push([lleva.get(u.sale.v), lleva.get(u.entra.v)])
    }
    mezcla(env, env.a, env.b, 0.5, tipo, 0, 0, p[0], p[1], 2.8, 0.2)
    assert.deepEqual(pintadas, [[p[0], p[1]]], tipo)
  }
})

/* ---------- Las animaciones de un clip partido (Spec 22.E2) ---------- */

/** Los keyframes de un clip de 6 s con estas animaciones y uno suelto. */
const animado = (ids: GrupoAnimacion[], largo = 6): KeyframeTransform[] =>
  ids.reduce<KeyframeTransform[]>((k, id) => aplicarAnimacion(k, id, largo), [{ t: 0.5, rotacion: 12 }])

/**
 * Lo que de verdad anima `unir.py` en cada bloque de un proyecto: corre su `main` con el `recortes.json` y se queda con
 * el grafo que arma, antes de exportar. De cada pieza, la escala, la posición y la opacidad en cada cuadro de `ts`.
 */
const ANIMA_EL_EXPORT = `
import contextlib, os
dir = Path(ENTRA["dir"])
(dir / "clips").mkdir()
subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=gray:s=64x64:r=30:d=6",
                "-c:v", "libx264", "-preset", "ultrafast", str(dir / "clips" / "esc-01.mp4")], check=True)
(dir / "recortes.json").write_text(json.dumps({"version": 2, "clips": {"esc-01": ENTRA["ajuste"]}}), encoding="utf-8")
(dir / "fuentes.json").write_text(json.dumps([{"id": "esc-01", "ruta": str(dir / "clips" / "esc-01.mp4")}]), encoding="utf-8")
class Listo(Exception):
    pass
armado = []
def armar(*a, **k):
    armado.append(de_verdad(*a, **k))
    raise Listo
de_verdad, unir.unir = unir.unir, armar
unir.PROYECTO = dir
sys.argv = ["unir.py", "v", "--estilo", "p", "--en", str(dir), "--post", "--resolucion", "720p",
            "--fuentes", str(dir / "fuentes.json")]
with contextlib.redirect_stdout(sys.stderr), contextlib.suppress(Listo):
    unir.main()
def valores(expr, d):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", f"aevalsrc=exprs='{expr}':s=20:d={d}",
                        "-f", "f64le", "-c:a", "pcm_f64le", "-"], capture_output=True, check=True)
    import struct
    return [x[0] for x in struct.iter_unpack("d", r.stdout)]
def pieza(p, d):
    f = ";".join(p)
    def de(patron, base):
        m = re.search(patron, f)
        return valores(m[1].replace("(in-1)/30", "t"), d) if m else [base] * round(d * 20)
    return {"escala": de(r"x0='362\\.0\\+\\(.*?\\)\\*720\\+\\(max\\(0\\.01,(.*?)\\)\\)\\*\\(-362", 1),
            "x": de(r"x0='362\\.0\\+\\((.*?)\\)\\*720\\+", 0),
            "opacidad": de(r"brightness='\\(16\\.5-16\\*\\((clip\\(.*?,0,1\\))\\)\\)/256", 1)}
print(json.dumps([pieza(p, d) for p, d in zip(armado[0].video, ENTRA["duras"])]))
`

test('22.E2: en un clip partido, las de inicio suenan en su primer bloque y Desvanecer en el último, como en el MP4', {
  skip: !hayPython || !hayFfmpeg
}, () => {
  const casos: Partial<AjusteClip>[] = [
    { keyframes: animado(['acercar', 'golpe', 'temblor', 'aparecer', 'desvanecer']), cortes: [{ t: 2 }, { t: 4 }] },
    // Los bloques de los lados miden menos que sus animaciones, y el clip va a 2×.
    { keyframes: animado(['alejar', 'temblor', 'desvanecer']), cortes: [{ t: 1 }, { t: 5.2 }], velocidad: 2 },
    // Recortado, con un pedazo quitado y un solo bloque: todas, en lo que queda.
    { keyframes: animado(['acercar', 'desvanecer']), desde: 1, hasta: 2.4, quita: [[1.5, 1.8]] }
  ]
  for (const a of casos) {
    // Sin el keyframe suelto en lo que se compara: los sueltos valen lo de por defecto y siguen como siempre.
    const ajuste = { ...a, keyframes: a.keyframes?.filter((k) => k.grupo) }
    const { eff, trans } = calcularPosiciones([{ ...clip('esc-01', 6), hasta: 0 }], { 'esc-01': ajuste })
    const p = programaDe({ eff, trans }, { 'esc-01': ajuste }, (c) => c.ruta)
    const dir = mkdtempSync(join(tmpdir(), 'hermit-animado-'))
    try {
      const duras = eff.map((e) => r2(e.d))
      const mp4 = conUnir<Record<'escala' | 'x' | 'opacidad', number[]>[]>(ANIMA_EL_EXPORT, { dir, ajuste, duras })
      assert.equal(mp4.length, eff.length)
      for (const [i, e] of eff.entries()) {
        const suyos = p.splice(0, e.segs.length)
        let se = 0
        for (const campo of ['escala', 'x', 'opacidad'] as const)
          for (const [k, v] of mp4[i][campo].entries()) {
            const t = k / 20
            const s = suyos.findLast((x) => (x.enBloque ?? 0) <= t + 1e-9) as SegProg
            const previa = motor.transformDe(s, t - (s.enBloque ?? 0))[campo]
            assert.ok(Math.abs(previa - v) < 2e-3, `bloque ${i}, ${campo} en ${t} s: la previa ${previa}, el MP4 ${v}`)
            if (Math.abs(v - (campo === 'x' ? 0 : 1)) > 1e-3) se++
          }
        // En los de en medio no se mueve nada; en los de los lados, sí.
        const lado = i === 0 || i === eff.length - 1
        assert.equal(se > 0, lado, `bloque ${i} de ${eff.length}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('22.E2: al insertar en medio, la primera mitad se queda con las de inicio y la copia con las de salida', () => {
  const clips = [clip('esc-01', 6)]
  const keyframes = animado(ANIMACIONES_CLIP.map((a) => a.id))
  const grupos = (k?: KeyframeTransform[]) => [...new Set((k ?? []).map((x) => x.grupo ?? 'suelto'))].sort()
  const de = (kfs: KeyframeTransform[]) => {
    const ed = { ajustes: { 'esc-01': { ...ajusteBase(), keyframes: kfs } }, orden: [] }
    const r = motor.insertarEnLinea(clips, ed, { id: 'imagen-1', hasta: 2 }, 3)
    return [r.ajustes['esc-01'].keyframes, r.ajustes[r.orden[2]].keyframes]
  }
  const [antes, copia] = de(keyframes)
  assert.deepEqual(grupos(antes), ['acercar', 'alejar', 'aparecer', 'golpe', 'suelto', 'temblor'])
  assert.deepEqual(grupos(copia), ['desvanecer', 'suelto'])
  // Los sueltos, como siempre: los mismos en las dos.
  const sueltos: KeyframeTransform[] = [{ t: 0.5, rotacion: 12 }]
  assert.deepEqual(de(sueltos), [sueltos, sueltos])
})

test('22.E2: poner, cambiar o quitar una animación repinta el cuadro del cabezal sin moverlo', () => {
  const de = (keyframes?: KeyframeTransform[], a: Partial<AjusteClip> = {}) => {
    const ajustes = { 'esc-01': { ...a, keyframes } }
    return motor.huellasDe(programaDe(calcularPosiciones([clip('esc-01', 4)], ajustes), ajustes, (c) => c.ruta))
  }
  const huellas = [
    de(),
    de(keyframesDeAnimacion('golpe', 4)),
    de(keyframesDeAnimacion('golpe', 4, 0.8)),
    de(keyframesDeAnimacion('temblor', 4))
  ]
  assert.equal(new Set(huellas.map((h) => h.movimiento)).size, huellas.length)
  for (const h of huellas) assert.deepEqual([h.tramos, h.uniones], [huellas[0].tramos, huellas[0].uniones])
  assert.deepEqual(de(keyframesDeAnimacion('golpe', 4)), huellas[1])
  assert.notEqual(de(undefined, { desde: 1 }).tramos, huellas[0].tramos)
})
