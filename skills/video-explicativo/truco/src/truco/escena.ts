/** El pintor: sube a la tarjeta lo que arma `arma.ts`, pone la luz y la cámara del plan, y revela el cuadro (sombra, vidrio y agua,
 *  rayos, resplandor, profundidad de campo y color). Es lo único de este aspecto que usa three. Todo sale del segundo `t`. */
import * as THREE from 'three'
import { Arma, MOTAS } from './arma.ts'
import { anchoOlla, cuarto } from './cosas.ts'
import { Malla } from './malla.ts'
import type { Plan } from './plan.ts'
import { maiz } from './plantas.ts'
import {
  F_BRILLO,
  F_CIELO,
  F_CLARO,
  F_COPIA,
  F_MOTA,
  F_RAYOS,
  F_REVELA,
  F_SUELO,
  F_VIVO,
  V_MOTA,
  V_SUELO,
  V_TODO,
  V_VIVO
} from './sombra.ts'
import { alto, azar, col, entre, lim, mez, paso, ponLlano, uni, type V } from './util.ts'

const CIELOS: [string, string, string, string, string, string][] = [
  // arriba, horizonte, nube, monte, ambiente, rebote
  ['#4f8fbf', '#ffd9a0', '#fff0d8', '#4d6f78', '#8fb0c8', '#6a5136'],
  ['#1f78c8', '#bfe3ee', '#ffffff', '#3f7480', '#9cc4de', '#75603e'],
  ['#2a78c4', '#ffbe70', '#ffe2c0', '#48678c', '#a3a0c0', '#7a4c30'],
  ['#0d1c40', '#2c4a78', '#4a6394', '#1a2a4a', '#3a558a', '#1c2030']
]

const textura = () => {
  // r nubes, g distancia a la piedra más cercana, b azar, a medio
  const n = 512
  const d = new Uint8Array(n * n * 4)
  const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const capa = (x: number, y: number, c: number, s: number) => {
    const u = (x / n) * c
    const v = (y / n) * c
    const i = Math.floor(u)
    const j = Math.floor(v)
    const a = f(u - i)
    const b = f(v - j)
    const g = (p: number, q: number) => azar((p % c) + (q % c) * 57, s)
    return mez(mez(g(i, j), g(i + 1, j), a), mez(g(i, j + 1), g(i + 1, j + 1), a), b)
  }
  const W = 14
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4
      const u = (x / n) * W
      const v = (y / n) * W
      let m = 9
      for (let q = -1; q < 2; q++)
        for (let p = -1; p < 2; p++) {
          const i = Math.floor(u) + p
          const j = Math.floor(v) + q
          const id = ((i + W) % W) + ((j + W) % W) * 31
          const e = Math.hypot(i + azar(id, 91) - u, j + azar(id, 92) - v)
          if (e < m) m = e
        }
      d[k] =
        255 *
        lim(
          (0.5 * capa(x, y, 5, 1) +
            0.25 * capa(x, y, 10, 2) +
            0.13 * capa(x, y, 20, 3) +
            0.08 * capa(x, y, 40, 4) +
            0.04 * capa(x, y, 80, 5) -
            0.5) *
            1.5 +
            0.5
        )
      d[k + 1] = 255 * lim(m)
      d[k + 2] = 255 * azar(y * n + x, 8)
      d[k + 3] = 255 * (0.6 * capa(x, y, 16, 9) + 0.4 * capa(x, y, 32, 10))
    }
  const q = new THREE.DataTexture(d, n, n, THREE.RGBAFormat)
  q.wrapS = q.wrapT = THREE.RepeatWrapping
  q.minFilter = THREE.LinearMipmapLinearFilter
  q.magFilter = THREE.LinearFilter
  q.generateMipmaps = true
  q.needsUpdate = true
  return q
}
/** El corte, la tierra de arriba y los terrones y piedras que asoman, en una sola malla quieta. */
function suelo() {
  const p: number[] = []
  const n: number[] = []
  const c: number[] = []
  const D: number[] = []
  const ix: number[] = []
  const cara = (x: number, y: number) =>
    -0.02 +
    0.024 * Math.sin(x * 2.3 + y * 1.7) * Math.sin(y * 3.1 + x) +
    0.03 * Math.sin(x * 7.1 + y * 5.3) -
    0.05 * Math.exp(-((x - 0.2) ** 2) * 2 - y * y)
  const tela = (a: number, b: number, f: (i: number, j: number) => [V, V, number]) => {
    const o = p.length / 3
    for (let i = 0; i <= a; i++)
      for (let j = 0; j <= b; j++) {
        const [P, N, d] = f(i, j)
        p.push(...P)
        n.push(...N)
        c.push(0, 0, 0)
        D.push(d)
      }
    for (let i = 0; i < a; i++)
      for (let j = 0; j < b; j++) {
        const k = o + i * (b + 1) + j
        ix.push(k, k + 1, k + b + 1, k + 1, k + b + 2, k + b + 1)
      }
  }
  tela(260, 90, (i, j) => {
    const x = (i / 260) * 2 - 1
    const X = Math.sign(x) * Math.abs(x) ** 1.5 * 16
    const d = (j / 90) ** 1.5 * 9
    const y = alto(X, 0) - d
    const z = cara(X, y) * lim(d * 6)
    const e = 0.01
    return [
      [X, y, z],
      uni([
        -(cara(X + e, y) - cara(X - e, y)) / (2 * e),
        -(cara(X, y + e) - cara(X, y - e)) / (2 * e) + 1.4 * Math.exp(-d * 30),
        1
      ]),
      d
    ]
  })
  tela(200, 150, (i, j) => {
    const x = (i / 200) * 2 - 1
    const q = j / 150
    const z = -(q ** 2.3) * 70
    const X = Math.sign(x) * Math.abs(x) ** 1.5 * (16 + q * 50)
    const e = 0.02
    return [
      [X, alto(X, z), z],
      uni([-(alto(X + e, z) - alto(X - e, z)) / (2 * e), 1, -(alto(X, z + e) - alto(X, z - e)) / (2 * e)]),
      -1
    ]
  })
  const ico = new THREE.IcosahedronGeometry(1, 2)
  const ip = ico.attributes.position
  const pega = (P: V, r: V, s: number, piedra: number, d: number) => {
    const o = p.length / 3
    const g = azar(s, 3) * 6.28
    for (let i = 0; i < ip.count; i += 3) {
      const q: V[] = [0, 1, 2].map((k) => {
        const v: V = [ip.getX(i + k), ip.getY(i + k), ip.getZ(i + k)]
        const a =
          1 +
          0.2 * Math.sin(v[0] * 3.1 + s) * Math.sin(v[1] * 2.7 + s * 2) +
          0.13 * Math.sin(v[2] * 5 + s * 3 + v[0] * 2)
        const w: V = [v[0] * a * r[0], v[1] * a * r[1], v[2] * a * r[2]]
        return [
          P[0] + w[0] * Math.cos(g) - w[1] * Math.sin(g),
          P[1] + w[0] * Math.sin(g) + w[1] * Math.cos(g),
          P[2] + w[2]
        ]
      })
      for (const v of q) {
        p.push(...v)
        n.push(...uni([(v[0] - P[0]) / r[0], (v[1] - P[1]) / r[1], (v[2] - P[2]) / r[2]]))
        c.push(1, azar(s, 5), piedra)
        D.push(d)
      }
    }
    for (let i = 0; i < ip.count; i++) ix.push(o + i)
  }
  const libre = (x: number, y: number) =>
    !((Math.abs(x - 0.25) < 0.75 && y > -1.9) || (Math.abs(x + 1.05) < 0.25 && y > -0.6))
  for (let i = 0; i < 210; i++) {
    const x = (azar(i, 31) * 2 - 1) ** 3 * 9 + (azar(i, 32) - 0.5) * 3.5
    const d = 0.25 + 5.5 * azar(i, 33) ** 0.8
    const r = (0.035 + 0.16 * azar(i, 34) ** 3.2) * (1 + d * 0.16)
    const y = alto(x, 0) - d
    if (!libre(x, y) && r > 0.05) continue
    pega([x, y, cara(x, y) + r * 0.12], [r * (1 + azar(i, 35) * 0.7), r * (0.7 + 0.3 * azar(i, 36)), r * 0.62], i, 1, d)
  }
  for (let i = 0; i < 520; i++) {
    const x = (azar(i, 41) * 2 - 1) ** 3 * 8 + (azar(i, 42) - 0.5) * 4
    const d = 0.04 + 1.6 * azar(i, 43) ** 1.7
    const r = 0.02 + 0.05 * azar(i, 44) ** 2
    const y = alto(x, 0) - d
    pega([x, y, cara(x, y) + r * 0.2], [r * 1.25, r, r * 0.8], i + 900, 0, d)
  }
  for (let i = 0; i < 620; i++) {
    const x = (azar(i, 51) * 2 - 1) ** 3 * 8 + (azar(i, 52) - 0.5) * 4
    const z = -0.02 - 7 * azar(i, 53) ** 2.4
    const r = (0.014 + 0.05 * azar(i, 54) ** 2.4) * (1 - z * 0.12)
    pega([x, alto(x, z) + r * 0.3, z], [r * 1.2, r * 0.8, r], i + 2000, azar(i, 55) > 0.82 ? 1 : 0, -1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 1))
  g.setIndex(ix)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
  return g
}
const PAREDES: Record<string, [string, boolean]> = {
  azulejo: ['#4f8f80', false],
  blanca: ['#d2c3a8', false],
  terracota: ['#a8644a', true],
  verde: ['#5f8560', true],
  crema: ['#dcc08c', true],
  azul: ['#3f7592', false]
}
export const PARED = Object.keys(PAREDES)
const CAMPOS = [
  ['position', 'p', 3],
  ['normal', 'n', 3],
  ['color', 'c', 3],
  ['aM', 'm', 4],
  ['uv', 'u', 2]
] as const
/** Una malla que cambia en cada cuadro, en la tarjeta: solo se sube lo que se usó. */
class Viva {
  geo = new THREE.BufferGeometry()
  constructor(private m: Malla) {
    for (const [k, a, n] of CAMPOS)
      this.geo.setAttribute(k, new THREE.BufferAttribute(m[a], n).setUsage(THREE.DynamicDrawUsage))
    this.geo.setIndex(new THREE.BufferAttribute(m.i, 1).setUsage(THREE.DynamicDrawUsage))
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4)
  }
  sube() {
    for (const [k] of CAMPOS) {
      const a = this.geo.attributes[k] as THREE.BufferAttribute
      a.clearUpdateRanges()
      a.addUpdateRange(0, this.m.nv * a.itemSize)
      a.needsUpdate = true
    }
    const x = this.geo.index as THREE.BufferAttribute
    x.clearUpdateRanges()
    x.addUpdateRange(0, this.m.ni)
    x.needsUpdate = true
    this.geo.setDrawRange(0, this.m.ni)
  }
}
/** Una malla quieta, en la tarjeta una sola vez. */
const quieta = (M: Malla, g: THREE.BufferGeometry = new THREE.BufferGeometry()) => {
  for (const [k, a, n] of CAMPOS) g.setAttribute(k, new THREE.BufferAttribute(M[a].slice(0, M.nv * n), n))
  g.setIndex(new THREE.BufferAttribute(M.i.slice(0, M.ni), 1))
  return g
}

export class Escena {
  r: THREE.WebGLRenderer
  cam: THREE.PerspectiveCamera
  arma: Arma
  private vivas: Viva[]
  private s = new THREE.Scene()
  private st = new THREE.Scene()
  private so = new THREE.Scene()
  private sol = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 60)
  private sombra: THREE.WebGLRenderTarget
  private foto: THREE.WebGLRenderTarget
  private fondo: THREE.WebGLRenderTarget
  private b1: THREE.WebGLRenderTarget
  private b2: THREE.WebGLRenderTarget
  private ra: THREE.WebGLRenderTarget
  private u: Record<string, THREE.IUniform>
  private q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private qs = new THREE.Scene()
  private qc = new THREE.Camera()
  private mR: THREE.ShaderMaterial
  private mB: THREE.ShaderMaterial
  private mY: THREE.ShaderMaterial
  private mC: THREE.ShaderMaterial
  private mo: THREE.InstancedBufferGeometry
  constructor(
    c: HTMLCanvasElement,
    public plan: Plan,
    w: number,
    h: number
  ) {
    const ll = plan.llano
    ponLlano(ll)
    this.arma = new Arma(plan)
    this.vivas = [this.arma.M, this.arma.T, this.arma.W].map((m) => new Viva(m))
    this.cam = new THREE.PerspectiveCamera(30, w / h, 0.15, 120)
    const r = (this.r = new THREE.WebGLRenderer({ canvas: c, antialias: false, preserveDrawingBuffer: true }))
    r.setSize(w, h, false)
    r.autoClear = false
    r.outputColorSpace = THREE.LinearSRGBColorSpace
    r.toneMapping = THREE.NoToneMapping
    const con = (a: number, b: number, o: object = {}) =>
      new THREE.WebGLRenderTarget(a, b, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        ...o
      })
    const hondo = (a: number, b: number) => {
      const t = new THREE.DepthTexture(a, b, THREE.UnsignedIntType)
      t.minFilter = t.magFilter = THREE.NearestFilter
      return t
    }
    this.foto = con(w, h, { samples: 4, depthTexture: hondo(w, h) })
    this.fondo = con(Math.ceil(w / 2), Math.ceil(h / 2))
    this.sombra = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: hondo(2048, 2048) })
    const [a, b] = [Math.ceil(w / 4), Math.ceil(h / 4)]
    this.b1 = con(a, b)
    this.b2 = con(a, b)
    this.ra = con(Math.ceil(w / 2.5), Math.ceil(h / 2.5))
    const v3 = () => ({ value: new THREE.Vector3() })
    const v4 = (n: number) => ({ value: Array.from({ length: n }, () => new THREE.Vector4()) })
    const px = { value: new THREE.Vector2(1 / w, 1 / h) }
    this.u = {
      uR: { value: textura() },
      uSol: v3(),
      uSolC: v3(),
      uCielo: v3(),
      uRebote: v3(),
      uFoco: v3(),
      uFocoC: v3(),
      uNiebla: v3(),
      uT: { value: 0 },
      uMojado: { value: 0 },
      uBrillaSuelo: { value: 0 },
      uSM: { value: this.sombra.depthTexture },
      uSMat: { value: new THREE.Matrix4() },
      cam: v3(),
      uFrente: { value: new THREE.Vector4(0, 0, 0.3, 0) },
      uInv: { value: new THREE.Matrix4() },
      uArriba: v3(),
      uHoriz: v3(),
      uNube: v3(),
      uMonte: v3(),
      uAz: { value: 0 },
      uHo: v4(6),
      uFoso: { value: new THREE.Vector4() },
      uHr: { value: Array.from({ length: 6 }, () => new THREE.Vector2()) },
      uOlla: v4(2),
      uHalo: v4(2),
      uPerfil: { value: Array.from({ length: 14 }, (_, i) => anchoOlla((i / 13) * 1.3)) },
      uZ: { value: this.foto.depthTexture },
      uFondo: { value: this.fondo.texture },
      uPx: px
    }
    const mat = (v: string, f: string, o: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: v,
        fragmentShader: f,
        uniforms: this.u,
        ...o,
        defines: { ...(ll ? { LLANO: 1 } : {}), ...o.defines }
      })
    const pon = (e: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, orden = 0) => {
      const x = new THREE.Mesh(g, m)
      x.frustumCulled = false
      x.renderOrder = orden
      e.add(x)
      return x
    }
    const [gv, gt, gw] = this.vivas.map((v) => v.geo)
    const mv = mat(V_VIVO, F_VIVO, { side: THREE.DoubleSide })
    pon(this.s, gv, mv, 0)
    pon(this.s, new THREE.PlaneGeometry(2, 2), mat(V_TODO, F_CIELO, { depthFunc: THREE.LessEqualDepth }), 3)
    const oscuro = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
    pon(this.so, gv, oscuro)
    if (ll) {
      const M = new Malla(140000)
      const [pa, liso] = PAREDES[plan.doc.lugar.pared ?? 'azulejo'] ?? PAREDES.azulejo
      cuarto(M, pa, plan.doc.lugar.mesa ?? 'piedra', liso)
      pon(this.s, quieta(M), mv, 1)
    } else {
      const gs = suelo()
      pon(this.s, gs, mat(V_SUELO, F_SUELO, { side: THREE.DoubleSide }), 1)
      pon(this.so, gs, oscuro)
      this.milpaDeAtras((g) =>
        pon(this.s, g, mat(V_VIVO, F_VIVO, { side: THREE.DoubleSide, defines: { QUIETO: 1 } }), 2)
      )
    }
    pon(this.st, gt, mat(V_VIVO, F_CLARO, { side: THREE.BackSide, transparent: true, depthWrite: false }), 5)
    pon(this.st, gw, mat(V_VIVO, F_CLARO, { side: THREE.DoubleSide }), 6)
    pon(this.st, gt, mat(V_VIVO, F_CLARO, { side: THREE.FrontSide, transparent: true }), 7)
    const mo = (this.mo = new THREE.InstancedBufferGeometry())
    const pl = new THREE.PlaneGeometry(1, 1)
    mo.setAttribute('position', pl.attributes.position)
    mo.setIndex(pl.index)
    for (const [k, v, n] of [
      ['aO', this.arma.mO, 3],
      ['aC', this.arma.mC, 4],
      ['aT', this.arma.mT, 3]
    ] as const)
      mo.setAttribute(k, new THREE.InstancedBufferAttribute(v, n).setUsage(THREE.DynamicDrawUsage))
    pon(this.st, mo, mat(V_MOTA, F_MOTA, { transparent: true, depthWrite: false }), 8)
    const B = plan.banda
    this.mR = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: V_TODO,
      fragmentShader: F_REVELA,
      depthTest: false,
      uniforms: {
        uC: { value: this.foto.texture },
        uZ: { value: this.foto.depthTexture },
        uB: { value: this.b1.texture },
        uY: { value: this.ra.texture },
        uPx: px,
        uF: { value: 5 },
        uAp: { value: 0.02 },
        uT: this.u.uT,
        uCerca: { value: 0.15 },
        uLejos: { value: 120 },
        uVin: { value: 0.55 },
        uTinte: { value: new THREE.Vector3(1, 1, 1) },
        uColor: { value: ll ? new THREE.Vector2(1.13, 0.4) : new THREE.Vector2(1.2, 0.22) },
        uLetra: {
          value: new THREE.Vector4((B[0] + B[2]) / 2, 1 - (B[1] + B[3]) / 2, (B[2] - B[0]) / 2, (B[3] - B[1]) / 2)
        },
        uLetraK: { value: new THREE.Vector2(0, 0.72) }
      }
    })
    this.mB = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: V_TODO,
      fragmentShader: F_BRILLO,
      depthTest: false,
      uniforms: { uC: { value: null }, uD: { value: new THREE.Vector2() }, uCorta: { value: 0 } }
    })
    this.mY = mat(V_TODO, F_RAYOS, { depthTest: false })
    this.mC = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: V_TODO,
      fragmentShader: F_COPIA,
      depthTest: false,
      uniforms: { uC: { value: this.foto.texture } }
    })
    this.q.frustumCulled = false
    this.qs.add(this.q)
  }
  /** Las hileras de maíz del fondo, quietas salvo el viento. */
  private milpaDeAtras(pon: (g: THREE.BufferGeometry) => void) {
    for (let k = 0; k < 4; k++) {
      const M = new Malla(5000)
      maiz(
        M,
        { x: 0, z: 0, alto: k > 2 ? 2.4 : 3.9, s: 5 + k * 7, edad: k > 2 ? 0.4 : 0.93 + 0.03 * k, giro: k, lod: 1 },
        { t: k * 9, fuerza: 0.5, seco: 0 }
      )
      const g = quieta(M, new THREE.InstancedBufferGeometry()) as THREE.InstancedBufferGeometry
      const I: number[] = []
      if (k > 2)
        for (let f = 0; f < 6; f++)
          for (let j = 0; j < 34; j++) {
            const i = 900 + f * 40 + j
            I.push((j - 16.5) * 0.72 + (azar(i, 71) - 0.5) * 0.25, 0, -3.9 - f * 1.31, azar(i, 73))
          }
      else
        for (let f = 0; f < 11; f++)
          for (let j = 0; j < 46; j++) {
            const i = f * 50 + j
            if (i % 3 !== k) continue
            const z = -10.5 - f * 2.5 + (azar(i, 72) - 0.5) * 0.7
            const x = (j - 22.5) * (0.92 + f * 0.05) + (azar(i, 71) - 0.5) * 0.5
            if (Math.abs(x + 1.4) < 1.5 + f * 0.42) continue
            I.push(x, 0, z, azar(i, 73))
          }
      g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(I), 4))
      g.instanceCount = I.length / 4
      pon(g)
    }
  }
  private pase(m: THREE.Material, t: THREE.WebGLRenderTarget | null) {
    this.q.material = m
    this.r.setRenderTarget(t)
    this.r.render(this.qs, this.qc)
  }
  /** Un punto del mundo en la pantalla, de 0 a 1. */
  enPantalla(p: V): [number, number] {
    const v = new THREE.Vector3(...p).project(this.cam)
    return [v.x * 0.5 + 0.5, 0.5 - v.y * 0.5]
  }
  /** Pinta el segundo `t`. `letra`: cuánto se aquieta lo que pasa detrás de los subtítulos, de 0 a 1. */
  pinta(t: number, letra = 1) {
    const u = this.u
    const P = this.plan
    const [x, y, z, d, g, i] = P.camara(t)
    const C = this.cam
    const D = P.dura
    const res = 0.006 * d * (P.llano ? 0.5 : 1)
    const v1 = Math.round(D / 3.7)
    const v2 = Math.round(D / 2.6)
    C.position.set(
      x + d * Math.sin(g) * Math.cos(i) + res * Math.sin((t / D) * 6.28319 * v1),
      y + d * Math.sin(i) + res * 0.6 * Math.sin((t / D) * 6.28319 * v2),
      z + d * Math.cos(g) * Math.cos(i)
    )
    C.lookAt(x, y, z)
    C.updateMatrixWorld()
    C.updateProjectionMatrix()
    const w = this.arma.arma(t)
    for (const v of this.vivas) v.sube()
    for (const k of ['aO', 'aC', 'aT']) this.mo.attributes[k].needsUpdate = true
    this.mo.instanceCount = Math.min(MOTAS, this.arma.nm)
    u.uT.value = t
    u.cam.value.copy(C.position)
    u.uInv.value.multiplyMatrices(C.matrixWorld, C.projectionMatrixInverse)
    const [az, al, fu, r1, g1, b1, tono] = P.luz(t)
    const S = new THREE.Vector3(
      Math.sin(az) * Math.cos(al),
      Math.sin(al),
      Math.cos(az) * Math.cos(al) * 0.75 + 0.1
    ).normalize()
    u.uSol.value.copy(S)
    u.uSolC.value.set(r1, g1, b1).multiplyScalar(fu * (P.llano ? 1.02 : 0.82))
    u.uAz.value = Math.sin(az) * 0.55
    const k = Math.min(2.999, Math.max(0, tono))
    const n = Math.floor(k)
    const mc = (j: number) => entre(col(CIELOS[n][j]), col(CIELOS[n + 1][j]), k - n)
    for (const [q, j, m] of [
      ['uArriba', 0, 1],
      ['uHoriz', 1, 1],
      ['uNube', 2, 1],
      ['uMonte', 3, 1],
      ['uCielo', 4, 0.72],
      ['uRebote', 5, 0.75],
      ['uNiebla', 1, 0.8]
    ] as const)
      u[q].value.set(...mc(j)).multiplyScalar(m)
    if (P.llano) {
      u.uCielo.value.lerp(new THREE.Vector3(0.3, 0.29, 0.27).multiplyScalar(0.3 + 0.2 * fu), 0.6)
      u.uRebote.value.set(0.34, 0.24, 0.16).multiplyScalar(0.3 + 0.18 * fu)
    }
    const ba = P.llano ? 0 : paso(0.5, -0.5, y)
    if (P.llano) {
      // Dentro del refrigerador manda su luz, fría; muy de cerca, una lámpara junto a la cámara.
      const ce = paso(3.6, 1.4, Math.abs(x - w.lampara[0])) * w.fuerza
      const cerca = paso(2.2, 0.8, d)
      u.uSolC.value.multiplyScalar(1 - 0.82 * ce)
      u.uCielo.value.lerp(new THREE.Vector3(0.13, 0.2, 0.27), ce)
      u.uRebote.value.lerp(new THREE.Vector3(0.1, 0.12, 0.15), ce)
      u.uFoco.value.set(...(ce > 0 ? w.lampara : ([x - d * 0.5, y + d * 0.6, z + d * 0.7] as V)))
      if (ce > 0) u.uFocoC.value.set(0.86, 1, 1.1).multiplyScalar(1.5 * ce)
      else u.uFocoC.value.set(1, 0.9, 0.74).multiplyScalar(0.5 * cerca)
    } else {
      u.uFoco.value.set(x - d * 0.28, y + d * 0.22, d * 0.5)
      u.uFocoC.value.set(1, 0.8, 0.58).multiplyScalar(mez(0.75, 2.3, ba) * (1 - 0.35 * paso(1.3, 0.7, d)))
    }
    u.uFrente.value.set(w.frente, 0, 0.22, w.hayFrente)
    u.uMojado.value = w.mojado
    u.uBrillaSuelo.value = w.brilla
    const ho = [...w.hoyos]
    const tu = P.andar.find((m) => m.modo === 'galeria')
    if (tu) {
      const e = this.arma.tunel(tu, t)
      ho.push(
        [e[0] + 0.05, e[1] + 0.07, e[0] - 1.2, e[1] + 0.07, 0.12],
        [e[0] - 1.2, e[1] + 0.07, e[0] - 2.4, e[1] - 0.38, 0.075]
      )
    }
    for (let q = 0; q < 6; q++) {
      const h = ho[q]
      u.uHo.value[q].set(...(h ? (h.slice(0, 4) as [number, number, number, number]) : [0, 0, 0, 0]))
      u.uHr.value[q].set(h?.[4] ?? 0, 0)
    }
    u.uFoso.value.set(...w.foso)
    for (let q = 0; q < 2; q++) {
      u.uOlla.value[q].set(...(w.ollas[q] ?? [0, 0, 0, 0]))
      u.uHalo.value[q].set(...(w.halos[q] ?? [0, 0, 0, 0]))
    }
    const Rz = Math.min(7.5, d * 0.5 + 0.9)
    const q = this.sol
    q.left = q.bottom = -Rz
    q.right = q.top = Rz
    const o = new THREE.Vector3(x, Math.max(y, -0.5) + (d > 9 ? 1 : 0), -0.3)
    q.position.copy(o).addScaledVector(S, 25)
    q.lookAt(o)
    q.updateMatrixWorld()
    q.updateProjectionMatrix()
    u.uSMat.value.multiplyMatrices(q.projectionMatrix, q.matrixWorldInverse)
    const R = this.mR.uniforms
    R.uF.value = d - 0.05
    R.uAp.value = mez(0.021, 0.0125, paso(6, 15, d)) * (P.llano ? 1.25 : 1)
    R.uVin.value = mez(P.llano ? 0.3 : 0.26, 0.6, ba)
    R.uLetraK.value.x = letra
    this.revela()
  }
  private revela() {
    const r = this.r
    r.setRenderTarget(this.sombra)
    r.clear()
    r.render(this.so, this.sol)
    r.setRenderTarget(this.foto)
    r.clear()
    r.render(this.s, this.cam)
    if (this.arma.T.nv + this.arma.W.nv > 0) this.pase(this.mC, this.fondo)
    r.setRenderTarget(this.foto)
    r.render(this.st, this.cam)
    this.pase(this.mY, this.ra)
    const B = this.mB.uniforms
    B.uC.value = this.foto.texture
    B.uD.value.set(0, 1.5 / this.b1.height)
    B.uCorta.value = 0.95
    this.pase(this.mB, this.b2)
    B.uC.value = this.b2.texture
    B.uD.value.set(1.5 / this.b1.width, 0)
    B.uCorta.value = 0
    this.pase(this.mB, this.b1)
    this.pase(this.mR, null)
  }
}
