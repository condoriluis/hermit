// Dibuja a la persona inventada de `persona.js` cuadro a cuadro: su cuarto detrás o, para el recorte, nada (alfa de verdad).
import { cabeza, malla, mano, manga, pelo, torso } from './persona.js'

const VERT = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c; layout(location=3) in vec2 l;
uniform mat4 M, VP; uniform vec3 ojo; uniform int que; uniform float parpado;
out vec3 P, N, C, O; out vec2 S;
void main() {
  vec3 q = p;
  vec4 w = M * vec4(q, 1.0);
  vec3 m = mat3(M) * n;
  if (que == 1) { vec3 v = normalize(ojo - w.xyz); w.xyz += normalize(cross(m, v)) * c.z; }
  P = w.xyz; N = m; C = c; S = l; O = p;
  gl_Position = VP * w;
}`
const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec3 P, N, C, O; in vec2 S; out vec4 f;
uniform vec3 ojo, tono, tono2, iris; uniform int que; uniform float gafas;
float az(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ru(vec3 x) { vec3 i = floor(x), u = fract(x); u = u*u*(3.-2.*u);
  return mix(mix(mix(az(i),az(i+vec3(1,0,0)),u.x),mix(az(i+vec3(0,1,0)),az(i+vec3(1,1,0)),u.x),u.y),
             mix(mix(az(i+vec3(0,0,1)),az(i+vec3(1,0,1)),u.x),mix(az(i+vec3(0,1,1)),az(i+vec3(1,1,1)),u.x),u.y),u.z); }
const vec3 K = normalize(vec3(-.62,.62,.62)), R = normalize(vec3(.85,.35,-.55));
const vec3 kc = vec3(1.0,.95,.89)*2.0, rc = vec3(.75,.87,1.0)*1.5;
vec3 cielo(vec3 n) { return mix(vec3(.30,.24,.21), vec3(.52,.56,.64), .5+.5*n.y) * .78; }
void main() {
  vec3 V = normalize(ojo - P), n = normalize(N), col;
  if (que == 1) {                                   // pelo: el brillo corre a lo largo de la hebra
    vec3 T = n; float u = C.y;
    float dk = sqrt(max(0., 1. - pow(dot(T,K),2.))), sk = pow(sqrt(max(0.,1.-pow(dot(T,normalize(K+V)),2.))), 60.);
    float sr = pow(sqrt(max(0.,1.-pow(dot(T,normalize(R+V)),2.))), 24.);
    vec3 b = mix(tono, tono2, smoothstep(.15,1.,u) * .75) * (.6 + .8 * C.x);
    float oc = S.x * (.35 + .65 * smoothstep(0., .5, u));
    col = b * (dk * kc * .62 + cielo(vec3(0,1,0)) * .7) * oc + (sk * kc * .10 + sr * rc * .30 * smoothstep(.0, .35, dot(tono2, vec3(.6)))) * oc * mix(vec3(1), tono2 * 3., .4);
  } else if (que == 2) {                            // ojos
    vec2 q = O.xy; float r = length(q), z = O.z;
    vec3 b = mix(vec3(.80,.74,.70), vec3(.62,.36,.32), smoothstep(.09,.165,r) * .5);
    if (z > 0.) {
      float a = atan(q.y,q.x);
      vec3 ir = iris * (.55 + .75 * ru(vec3(a*7., r*30., 1.))) * mix(.35,1.2,smoothstep(.075,.03,r));
      b = mix(ir, b, smoothstep(.066,.074,r)); b *= mix(.02, 1., smoothstep(.026,.034,r));
    }
    float som = mix(.38, 1., smoothstep(.13, .0, q.y));
    col = b * (max(0.,dot(n,K)*.7+.3) * kc * .55 + cielo(n)) * som;
    vec3 h = normalize(K+V); col += pow(max(0.,dot(n,h)), 420.) * 5.;
    h = normalize(vec3(.3,.25,.9)+V); col += pow(max(0.,dot(n,h)), 260.) * .7;
  } else {
    float piel = que == 0 ? 1. : 0.;
    vec3 b = C;
    if (que == 3) {                                 // tela: punto de media, con sus columnas
      float s = O.x * 64. + O.z * 40., r = O.y * 62.;
      float pt = sin(s) * .5 + .5, v = sin(r + abs(sin(s * .5)) * 2.6) * .5 + .5;
      n = normalize(n + vec3(cos(s) * .16, cos(r) * .2, 0.) * smoothstep(-.2,.5,dot(n,V)));
      b *= .74 + .2 * pt * v + .16 * ru(O * 60.) ;
    } else { b *= .93 + .14 * ru(O * 26.); n = normalize(n + (vec3(ru(O*95.),ru(O*95.+9.),ru(O*95.+21.))-.5) * .13); }
    float nk = dot(n,K), dk = max(0., nk), w = max(0., (nk + .35) / 1.35);
    vec3 dif = que == 0 ? mix(vec3(dk), vec3(w, w*w*.82+dk*.18, w*w*w*.7+dk*.3), .65) : vec3(dk*.75 + w*.25);
    float so = mix(S.y, 1., piel * .12);
    vec3 ao = que == 0 ? pow(vec3(S.x), vec3(.75,1.05,1.2)) : vec3(S.x);
    float rim = pow(1. - max(0., dot(n,V)), 3.) * max(0., dot(n,R) + .35);
    col = b * (dif * kc * so + cielo(n) * ao + max(0.,dot(n,R)) * rc * .35 * S.x) + rim * rc * (que == 0 ? .5 : .22) * S.x;
    vec3 h = normalize(K+V); float bri = que == 0 ? .22 : .03;
    col += (pow(max(0.,dot(n,h)), 26.) * bri * .5 + pow(max(0.,dot(n,h)), 90.) * bri * .6) * kc * so;
  }
  col = col * .82; col = (col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  f = vec4(pow(clamp(col,0.,1.), vec3(1./2.2)), 1.);
}`
const FONDO_V = `#version 300 es
out vec2 u; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); u = p; gl_Position = vec4(p*2.-1., .9999, 1.); }`
const FONDO_F = `#version 300 es
precision highp float; in vec2 u; out vec4 f; uniform sampler2D t; void main(){ f = vec4(texture(t, vec2(u.x, 1.-u.y)).rgb, 1.); }`

// ---------- Matrices ----------
const mul = (a, b) => {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
const mover = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]
const escala = (s) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]
const giroX = (a) => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1]
const giroY = (a) => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1]
const giroZ = (a) => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const nor = (v) => {
  const l = Math.hypot(...v) || 1
  return v.map((x) => x / l)
}
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const menos = (a, b) => a.map((x, i) => x - b[i])
/** Un marco con +Y hacia `y` y +Z lo más cerca de `z`, en `o`. */
const marco = (o, y, z) => {
  const Y = nor(y),
    X = nor(cruz(Y, z)),
    Z = cruz(X, Y)
  return [...X, 0, ...Y, 0, ...Z, 0, ...o, 1]
}

const hex = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2))
const suave = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const NIVELES = [0, 0.12, 0.28, 0.46, 0.68, 0.95]

export class Retrato {
  constructor(gl, g) {
    this.gl = gl
    this.g = g
    const prog = (v, f) => {
      const p = gl.createProgram()
      for (const [t, s] of [
        [gl.VERTEX_SHADER, v],
        [gl.FRAGMENT_SHADER, f]
      ]) {
        const o = gl.createShader(t)
        gl.shaderSource(o, s)
        gl.compileShader(o)
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o))
        gl.attachShader(p, o)
      }
      gl.linkProgram(p)
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
      return p
    }
    this.p = prog(VERT, FRAG)
    this.pf = prog(FONDO_V, FONDO_F)
    this.vacio = gl.createVertexArray()
    const luz = [-0.51, 0.51, 0.69],
      piel = hex(g.piel),
      labio = hex(g.labio),
      tela = hex(g.ropa)
    const cara = (ab) => (x, y, z) => {
      const a = 0.225 * (1 - ab * 0.12),
        b = 0.012 + ab * 0.135,
        cy = -0.55 - ab * 0.05
      const e = Math.hypot(x / (a + 0.04), (y - cy) / (b + (y > cy ? 0.055 : 0.075)))
      const dentro = Math.hypot(x / a, (y - cy) / b) < 0.93 && z < 0.86 && z > 0.3 && Math.abs(y - cy) < 0.2
      let c = piel.map(
        (v, i) =>
          v *
          (1 +
            (i ? -0.16 : 0.1) *
              Math.exp(-(((Math.abs(x) - 0.42) / 0.2) ** 2) - ((y + 0.24) / 0.18) ** 2) *
              (z > 0 ? 1 : 0))
      )
      c = c.map(
        (v, i) =>
          v * (1 + (i ? -0.1 : 0.06) * Math.exp(-((x / 0.14) ** 2) - ((y + 0.29) / 0.12) ** 2) * (z > 0.6 ? 1 : 0))
      )
      const l = z > 0.6 ? 1 - suave(0.82, 1.06, e) : 0
      c = c.map((v, i) => v + (labio[i] - v) * l)
      if (g.barba && z > 0) {
        const s =
          suave(0.05, -0.35, y) *
          (1 - l) *
          suave(0.95, 0.7, Math.abs(x)) *
          (y > -1.05 ? 1 : 0) *
          (Math.hypot(x / 0.2, (y + 0.28) / 0.1) > 1 ? 1 : 0) *
          suave(-0.1, -0.44, y + Math.abs(x) * -0.45 + 0.02)
        c = c.map((v, i) => v + (hex(g.pelo[0])[i] * 1.6 - v) * 0.62 * s)
      }
      // El cuero cabelludo, del color del pelo: ni un claro entre las hebras.
      const u = hex(g.pelo[0]),
        arriba = suave(
          -0.02,
          0.07,
          (y - 0.36) / 0.84 -
            (z > -0.1 ? g.modelo.frente + 0.25 * ((z + 0.14) / 0.92 - 0.5) - 0.32 * Math.abs(x / 0.77) : -0.35)
        )
      c = c.map((v, i) => v + (u[i] * 0.7 - v) * arriba)
      return dentro ? [0.07, 0.012, 0.012] : c
    }
    const tel = (x, y, z) => tela
    const caja = [-1.0, -1.98, -1.18, 1.0, 1.36, 1.22]
    const T = torso(g.modelo)
    this.caras = NIVELES.map((ab) =>
      this.subir(
        malla(cabeza(g.modelo, ab), caja, g.fino || 0.018, luz, cara(ab), (x, y, z) =>
          Math.min(cabeza(g.modelo, ab)(x, y, z), 9)
        )
      )
    )
    const C0 = cabeza(g.modelo, 0)
    this.cuerpo = this.subir(
      malla(T, [-2.1, -5, -1.4, 2.1, -1.35, 0.8], 0.045, luz, tel, (x, y, z) => Math.min(T(x, y, z), C0(x, y, z)))
    )
    this.brazo = this.subir(malla(manga(2.5, 0.43, 0.34), [-0.6, -3, -0.6, 0.6, 0.55, 0.6], 0.04, luz, tel))
    this.ante = this.subir(malla(manga(2.0, 0.34, 0.25), [-0.5, -2.4, -0.5, 0.5, 0.45, 0.5], 0.036, luz, tel))
    const pm = (x, y, z) => {
      const u = suave(0.42, 0.6, y) * 0
      return piel.map((v, i) => v * (1 + (i ? -0.08 : 0.05) * suave(0.2, 0.55, y) + u))
    }
    this.manos = [
      [0.12, 0.05, 0.1, 0.22, 0.0],
      [0.95, 1.0, 1.05, 1.1, 0.5],
      [0.55, 0.5, 0.75, 0.95, 0.75]
    ].map((c) => this.subir(malla(mano(c), [-0.34, -0.62, -0.2, 0.52, 0.95, 0.62], 0.0135, luz, pm)))
    this.hebras = this.subir(pelo(g.modelo, g.semilla || 7))
    const bola = (r, corte) => {
      const dat = [],
        ind = [],
        A = 40,
        B = 26
      for (let j = 0; j <= B; j++)
        for (let i = 0; i <= A; i++) {
          const v = (j / B) * Math.PI * corte,
            u = (i / A) * 6.2832
          const n = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]
          dat.push(...n.map((q) => q * r), ...n, ...piel.map((q, k) => q * (k ? 0.86 : 0.98)), 0.75, 0.85)
          if (i < A && j < B) {
            const q = j * (A + 1) + i
            ind.push(q, q + 1, q + A + 1, q + 1, q + A + 2, q + A + 1)
          }
        }
      return { dat: new Float32Array(dat), ind: new Uint32Array(ind) }
    }
    this.ojo = this.subir(bola(0.166, 1))
    this.tapa = this.subir(bola(0.186, 0.5))
    if (g.gafas)
      this.aro = this.subir(
        malla(
          (x, y, z) => {
            const ax = Math.abs(x)
            const q = Math.hypot(Math.max(Math.abs(ax - 0.3) - 0.13, 0), Math.max(Math.abs(y - 0.02) - 0.09, 0)) - 0.09
            const zc = 0.98 - 0.4 * ax * ax
            let d = Math.hypot(q, z - zc) - 0.02
            const pu = Math.hypot(Math.max(ax - 0.09, 0), y - 0.07, z - 0.99) - 0.02
            const s = [0.53, 0.07, 0.86],
              e = [0.83, 0.04, -0.05]
            const b = menos(e, s),
              t = Math.min(
                1,
                Math.max(
                  0,
                  ((ax - s[0]) * b[0] + (y - s[1]) * b[1] + (z - s[2]) * b[2]) / (b[0] ** 2 + b[1] ** 2 + b[2] ** 2)
                )
              )
            d = Math.min(d, pu, Math.hypot(ax - s[0] - b[0] * t, y - s[1] - b[1] * t, z - s[2] - b[2] * t) - 0.018)
            return d
          },
          [-0.95, -0.3, -0.2, 0.95, 0.35, 1.1],
          0.012,
          luz,
          () => [0.02, 0.016, 0.014],
          () => 1
        )
      )
  }

  subir({ dat, ind }) {
    const gl = this.gl,
      vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, dat, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ind, gl.STATIC_DRAW)
    ;[
      [3, 0],
      [3, 12],
      [3, 24],
      [2, 36]
    ].forEach(([n, o], k) => {
      gl.enableVertexAttribArray(k)
      gl.vertexAttribPointer(k, n, gl.FLOAT, false, 44, o)
    })
    return { vao, n: ind.length }
  }

  /** `e`: boca, giro [yaw, pitch, roll], mira [x, y], parpa (0 a 1), respira, y las muñecas `iz`, `de`: {x, y, z, mano, giro}. */
  cuadro(e, w, h, fondo) {
    const gl = this.gl,
      g = this.g
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    if (fondo) {
      // biome-ignore lint/correctness/useHookAtTopLevel: es WebGL, no un hook de React
      gl.useProgram(this.pf)
      gl.bindVertexArray(this.vacio)
      gl.bindTexture(gl.TEXTURE_2D, fondo)
      gl.disable(gl.DEPTH_TEST)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    gl.enable(gl.DEPTH_TEST)
    // biome-ignore lint/correctness/useHookAtTopLevel: es WebGL, no un hook de React
    gl.useProgram(this.p)
    const u = (n) => gl.getUniformLocation(this.p, n)
    const vertical = h > w,
      alto = vertical ? 6.3 : 5.0,
      centro = vertical ? -0.92 : -0.88,
      lejos = 10.5
    const f = lejos / (alto / 2),
      ojo = [0, centro + 0.25, lejos],
      n = 2,
      l = 30
    const P = [f * (h / w), 0, 0, 0, 0, f, 0, 0, 0, 0, (l + n) / (n - l), -1, 0, 0, (2 * l * n) / (n - l), 0]
    gl.uniformMatrix4fv(u('VP'), false, mul(P, mul(giroX(0.024), mover(0, -centro - 0.25, -lejos))))
    gl.uniform3fv(u('ojo'), ojo)
    gl.uniform3fv(u('iris'), hex(g.ojos))
    const pon = (m, que, M, a = [0, 0, 0], b = a) => {
      gl.uniformMatrix4fv(u('M'), false, M)
      gl.uniform1i(u('que'), que)
      gl.uniform3fv(u('tono'), a)
      gl.uniform3fv(u('tono2'), b)
      gl.bindVertexArray(m.vao)
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0)
    }
    const cu = mul(
      mover(e.giro[0] * 0.1, e.respira * 0.02, 0),
      mul(mover(0, -3, 0), mul(giroY(e.giro[0] * 0.25), mover(0, 3, 0)))
    )
    const CA = mul(
      cu,
      mul(
        mover(0, -1.35, -0.2),
        mul(giroZ(e.giro[2]), mul(giroY(e.giro[0]), mul(giroX(e.giro[1]), mover(0, 1.35, 0.2))))
      )
    )
    const nivel = NIVELES.reduce((m, v, k) => (Math.abs(v - e.boca) < Math.abs(NIVELES[m] - e.boca) ? k : m), 0)
    pon(this.caras[nivel], 0, CA)
    // Los dientes: un arco claro detrás del labio de arriba.
    if (NIVELES[nivel] > 0.1) {
      gl.uniform1i(u('que'), 0)
      if (!this.dientes)
        this.dientes = this.subir(
          malla(
            (x, y, z) =>
              Math.max(
                Math.abs(Math.hypot(x, z - 0.4) - 0.36) - 0.025,
                Math.abs(y + 0.5) - 0.052 + 0.006 * Math.abs(Math.sin(x * 32)),
                0.45 - z
              ),
            [-0.42, -0.6, 0.4, 0.42, -0.4, 0.82],
            0.013,
            [0, 0.5, 0.8],
            () => [0.62, 0.56, 0.48],
            () => 1
          )
        )
      pon(this.dientes, 0, CA)
    }
    for (const s of [-1, 1]) {
      const c = mul(CA, mover(s * 0.285, 0.02, 0.655))
      pon(this.ojo, 2, mul(c, mul(giroY(e.mira[0] - e.giro[0] * 0.8), giroX(-e.mira[1] - e.giro[1] * 0.8))))
      const p = mul(c, giroZ(-s * 0.1))
      pon(this.tapa, 0, mul(p, giroX(-0.27 + 0.75 * e.parpa)))
      pon(this.tapa, 0, mul(p, giroX(Math.PI + 0.52 - 0.25 * e.parpa)))
    }
    pon(this.hebras, 1, CA, hex(g.pelo[0]), hex(g.pelo[1]))
    if (this.aro) pon(this.aro, 4, CA)
    pon(this.cuerpo, 3, cu)
    for (const [s, m] of [
      [-1, e.iz],
      [1, e.de]
    ]) {
      const H = [s * 1.42 * g.modelo.hombros, -2.2, -0.35],
        W = [s * m.x, m.y, m.z]
      const d = menos(W, H),
        D = Math.min(4.35, Math.hypot(...d)),
        dir = nor(d),
        a = 2.5,
        b = 2.0
      const ca = (a * a + D * D - b * b) / (2 * a * D),
        polo = nor([s * 0.75, -1, -0.35])
      const pe = nor(
        menos(
          polo,
          dir.map((v) => v * (polo[0] * dir[0] + polo[1] * dir[1] + polo[2] * dir[2]))
        )
      )
      const E = H.map((v, i) => v + dir[i] * a * ca + pe[i] * a * Math.sqrt(Math.max(0, 1 - ca * ca)))
      pon(this.brazo, 3, marco(H, menos(H, E), [0, 0, 1]))
      pon(this.ante, 3, marco(E, menos(E, W), [0, 0, 1]))
      const fa = nor(menos(W, E)),
        eje = nor([fa[0] * 0.5 + s * -0.1, fa[1] * 0.5 + 0.75, fa[2] * 0.35])
      const M = marco(
        W.map((v, i) => v + fa[i] * 0.05 + eje[i] * 0.6),
        eje,
        [s * -0.55 + m.giro, 0.1, 0.8]
      )
      const esp =
        s > 0 ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
      pon(this.manos[m.mano || 0], 0, mul(M, mul(esp, escala(1.42))))
    }
  }
}

/** Cómo está la persona en el segundo `t`: `voz`, la fuerza de su voz por cuadro (0 a 1); `gestos`, [[desde, hasta, cuál]]. */
export function estado(t, voz, gestos, semilla = 0) {
  const q = (h) => voz[Math.max(0, Math.min(voz.length - 1, Math.round(h * 30)))] || 0
  const o = (a, b, c) => Math.sin(t * a + b + semilla) * 0.6 + Math.sin(t * a * 1.73 + c + semilla * 2) * 0.4
  const boca = Math.min(0.95, 0.5 * q(t) + 0.25 * q(t - 0.033) + 0.25 * q(t + 0.033))
  const ciclo = (t + semilla * 0.7) % 3.4,
    parpa = ciclo < 0.2 ? Math.sin((ciclo / 0.2) * Math.PI) : 0
  const energia = 0.5 * (q(t - 0.1) + q(t))
  let sube = 0,
    cual = 0,
    dentro = 0
  for (const [a, b, c] of gestos) {
    const f = suave(a - 0.35, a + 0.15, t) * suave(b + 0.4, b - 0.05, t)
    if (f > sube) {
      sube = f
      cual = c
      dentro = t - a
    }
  }
  const late = Math.sin(dentro * 7.5) * 0.09 * sube,
    m = (x, y, z, mano, giro) => ({ x, y, z, mano, giro })
  const reposo = { iz: m(0.95, -4.7, 0.9, 1, 0), de: m(0.95, -4.7, 0.9, 1, 0) }
  const G =
    [
      { iz: m(1.55, -3.0 + late, 1.2, 0, 0.1), de: m(1.5, -2.9 - late, 1.2, 0, -0.1) }, // las dos abiertas
      { iz: reposo.iz, de: m(1.6, -2.7 + late, 1.3, 0, 0.1) }, // una, abierta
      { iz: m(1.35, -2.8 + late, 1.3, 2, 0.5), de: reposo.de }, // la otra, precisa
      { iz: m(0.95, -3.1 + late, 1.4, 2, 0.7), de: m(1.0, -3.2 - late, 1.35, 0, 0) } // una sobre otra
    ][cual] || reposo
  const lerp = (a, b) => ({
    x: a.x + (b.x - a.x) * sube,
    y: a.y + (b.y - a.y) * sube,
    z: a.z + (b.z - a.z) * sube,
    giro: b.giro,
    mano: sube > 0.25 ? b.mano : a.mano
  })
  return {
    boca,
    parpa,
    giro: [o(0.9, 0, 1.2) * 0.14, 0.03 + o(1.3, 2, 0.4) * 0.05 + energia * 0.07, o(0.8, 4, 2.2) * 0.05],
    mira: [o(0.5, 1, 3) * 0.04, 0.02],
    respira: Math.sin(t * 1.9),
    iz: lerp(reposo.iz, G.iz),
    de: lerp(reposo.de, G.de)
  }
}

export const GENTE = {
  // Dos personas inventadas: ni nombres de nadie, ni caras de nadie.
  a: {
    piel: '#c4937a',
    labio: '#a4504a',
    ropa: '#9c4a33',
    ojos: '#5a3d22',
    pelo: ['#1b110d', '#4a2a1b'],
    semilla: 11,
    modelo: {
      cara: 0.92,
      menton: 0.95,
      nariz: 0.95,
      cuello: 0.92,
      hombros: 0.93,
      hebras: 9000,
      sueltas: 90,
      frente: 0.33,
      raya: 0.18,
      corto: true,
      recogido: true,
      largo: 0.62,
      rizo: 0.3,
      cae: 1.6,
      volumen: 0.5
    }
  },
  b: {
    piel: '#dfb092',
    labio: '#b06a5c',
    ropa: '#2f4a57',
    ojos: '#47606b',
    pelo: ['#5a5450', '#a39a92'],
    gafas: true,
    barba: true,
    semilla: 23,
    modelo: {
      cara: 1.05,
      menton: 1.2,
      nariz: 1.12,
      cuello: 1.08,
      hombros: 1.04,
      hebras: 9000,
      sueltas: 200,
      frente: 0.46,
      raya: -0.25,
      corto: true,
      largo: 0.4,
      rizo: 0.5,
      cae: 3,
      volumen: 0.6
    }
  }
}
