/** La cámara de cine del mundo: el cielo, el mar si lo hay, la luz de cada hora y los pases que hacen la imagen. Todo sale del
 *  estado que se le pide: un cuadro no depende del anterior, y se pueden dibujar en cualquier orden y en varios navegadores. */
import * as THREE from "three";
import { lerp, lim } from "./cuentas.ts";
import { haciaElSol } from "./encuadre.ts";
import { COMUN, Grupo, mat, material, Ojo, texturas, type Clase, type Nivel, type Vista } from "./motor.ts";
import type { Estado } from "./plan.ts";

/** Lo que hay que saber para pintar un cuadro. `clima`: de 0, despejado, a 1, tormenta. `cerca`: desde qué distancia se ve. */
export type Vistazo = Pick<Estado, "cam" | "hora" | "sol" | "sombra" | "foco"> & { clima?: number; cerca?: number; expo?: number; /** Bajo techo: cuánta luz dan las lámparas (1, lo normal). El cielo ya no alumbra y el sol es una lámpara suave. */ dentro?: number };

export type Estela = { x: number; z: number; ry: number; L: number; B: number; v: number; aro: number };
/** Lo que el mar necesita del lugar: la altura del fondo. */
export type Fondo = (x: number, z: number) => number;

/** La altura del agua: la misma cuenta en el mar y en lo que flota. */
const OLAS = [[0.055, 0.021, 0.62, 0.16], [-0.034, 0.082, 0.9, 0.12], [0.15, 0.11, 1.35, 0.065], [-0.21, 0.13, 1.7, 0.045], [0.09, -0.27, 2.0, 0.035]];
export const ola = (x: number, z: number, t: number) => OLAS.reduce((s, [a, b, w, h]) => s + h * Math.sin(a * x + b * z + w * t), 0);
export const inclina = (x: number, z: number, t: number) => OLAS.reduce((s, [a, b, w, h]) => { const c = h * Math.cos(a * x + b * z + w * t); return [s[0] + a * c, s[1] + b * c]; }, [0, 0]);
const OLA_GL = `float olaH(vec2 p, float t){ return ${OLAS.map(([a, b, w, h]) => `${h.toFixed(4)}*sin(${a.toFixed(4)}*p.x+(${b.toFixed(4)})*p.y+${w.toFixed(3)}*t)`).join("+")}; }
vec2 olaG(vec2 p, float t){ return ${OLAS.map(([a, b, w, h]) => `vec2(${a.toFixed(4)},${b.toFixed(4)})*${h.toFixed(4)}*cos(${a.toFixed(4)}*p.x+(${b.toFixed(4)})*p.y+${w.toFixed(3)}*t)`).join("+")}; }`;

const CIELO = /* glsl */ `
uniform vec3 uSol, uCenit, uMedio, uHoriz, uSolC, uNubeL, uNubeS; uniform float uNubes, uNoche, uT; uniform sampler2D uRuido;
float nubeD(vec2 u){ float a = texture2D(uRuido, u).r*0.62 + texture2D(uRuido, u*2.7+0.31).r*0.27 + texture2D(uRuido, u*7.3+0.17).r*0.11; return a; }
vec3 cielo(vec3 d, float disco){
  float y = max(d.y, 0.0);
  vec3 c = mix(uHoriz, uMedio, smoothstep(0.0, 0.2, y)); c = mix(c, uCenit, smoothstep(0.12, 0.62, y));
  float s = max(dot(d, uSol), 0.0);
  c += uSolC * (0.05*pow(s, 6.0) + 0.16*pow(s, 40.0));
  if (d.y > 0.004) {
    vec2 u = d.xz/(d.y+0.16)*0.135 + vec2(uT*0.0016, 0.13);
    float n = nubeD(u); float k = smoothstep(uNubes, uNubes+0.17, n);
    vec2 ls = normalize(uSol.xz + 1e-4) * 0.03; float n2 = nubeD(u + ls);
    float luz = clamp(0.55 + (n - n2)*5.0, 0.0, 1.0); luz = mix(luz, 0.25, smoothstep(uNubes+0.1, uNubes+0.34, n)*0.7);
    vec3 cn = mix(uNubeS, uNubeL, luz) + uSolC*0.22*pow(s, 12.0)*(1.0-k);
    c = mix(c, cn, k*smoothstep(0.015, 0.13, d.y)*0.94);
  }
  c += uSolC * disco * 7.0 * smoothstep(0.99955, 0.9998, dot(d, uSol));
  float e = step(0.9965, texture2D(uRuido, d.xz/(abs(d.y)+0.4)*1.4).b); c += e*0.5*smoothstep(0.75, 1.0, uNoche)*smoothstep(0.25, 0.6, y);
  return c;
}`;

type Paleta = { cenit: string; medio: string; horiz: string; solC: string; luz: number; amb: number; nubeL: string; nubeS: string; nubes: number; niebla: string; densa: number; hondo: string; bajo: string; expo: number; noche: number; k: number };
const HORAS: Paleta[] = [
  { cenit: "#1f74d2", medio: "#6cb7ee", horiz: "#d6eefb", solC: "#fff0d6", luz: 4.6, amb: 1.02, nubeL: "#ffffff", nubeS: "#d3e1ef", nubes: 0.5, niebla: "#9fc9e8", densa: 0.00046, hondo: "#0a5f80", bajo: "#27b3ac", expo: 1, noche: 0, k: 1.16 },
  { cenit: "#4a86c8", medio: "#f0c08a", horiz: "#ffc868", solC: "#ffb25c", luz: 5.4, amb: 1.05, nubeL: "#ffdcae", nubeS: "#a08c9c", nubes: 0.49, niebla: "#ffcf96", densa: 0.00072, hondo: "#0a6c8a", bajo: "#35a39c", expo: 1.12, noche: 0.2, k: 1.2 },
  { cenit: "#2b62bd", medio: "#f0a07c", horiz: "#ffb04e", solC: "#ffc98c", luz: 4.1, amb: 1.2, nubeL: "#ffb184", nubeS: "#c8817e", nubes: 0.6, niebla: "#e6a68a", densa: 0.00042, hondo: "#12466b", bajo: "#2c7f92", expo: 1.24, noche: 1, k: 1.08 },
  { cenit: "#0a1230", medio: "#1c2c58", horiz: "#4a4f78", solC: "#bccfff", luz: 3.4, amb: 3, nubeL: "#3a4670", nubeS: "#1b2444", nubes: 0.55, niebla: "#2b3557", densa: 0.0009, hondo: "#071733", bajo: "#123a52", expo: 1.28, noche: 1, k: 1.06 },
];
/** La tormenta: nubes cerradas, poco sol y el mar de plomo. */
const TORMENTA: Paleta = { cenit: "#3c4f66", medio: "#7d91a5", horiz: "#b4c0c8", solC: "#dbe6f2", luz: 1.9, amb: 1.5, nubeL: "#9fadba", nubeS: "#46566a", nubes: 0.3, niebla: "#93a3b0", densa: 0.0015, hondo: "#16384a", bajo: "#3b6a74", expo: 1.06, noche: 0.1, k: 0.98 };
const entre = (a: Paleta, b: Paleta, f: number): Paleta => {
  const s: Record<string, unknown> = {};
  for (const k of Object.keys(a) as (keyof Paleta)[]) { const [x, y] = [a[k], b[k]]; s[k] = typeof x === "number" ? lerp(x, y as number, f) : `#${new THREE.Color(x).lerp(new THREE.Color(y as string), f).getHexString()}`; }
  return s as Paleta;
};
function paleta(h: number, clima = 0): Paleta {
  const u = lim(h, 0, HORAS.length - 1); const i = Math.min(HORAS.length - 2, Math.floor(u)); const f = u - i; const [a, b] = [HORAS[i], HORAS[i + 1]];
  const p = entre(a, b, f);
  return clima > 0 ? entre(p, TORMENTA, clima) : p;
}

const c3 = (c: string, k = 1) => { const q = new THREE.Color(c).multiplyScalar(k); return new THREE.Vector3(q.r, q.g, q.b); };
/** Las espumas que caben en un cuadro. */
const ESTELAS = 700;

const TELA = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const HONDO = /* glsl */ `uniform sampler2D tHondo; uniform vec2 uCL; uniform vec2 uTan;
float lejos(vec2 u){ float z = texture2D(tHondo, u).x*2.0-1.0; return 2.0*uCL.x*uCL.y/(uCL.y+uCL.x - z*(uCL.y-uCL.x)); }`;

export class Mundo {
  r: THREE.WebGLRenderer; esc = new THREE.Scene(); cam = new THREE.PerspectiveCamera(40, 9 / 16, 0.3, 4200); espejo = new THREE.PerspectiveCamera();
  private mats: Partial<Record<Clase, THREE.MeshStandardMaterial>> = {}; sol = new THREE.DirectionalLight(0xffffff, 4); tex = texturas();
  cielo = 1; g: Record<string, Grupo> = {}; estelas: Estela[] = [];
  private rt; private rtR; private rtE; private rtAO; private rtB1; private rtB2; private rtF; private rtJ;
  private escE = new THREE.Scene(); private camE = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); private espumas?: THREE.InstancedMesh; private mar?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private uC; private pmrem; private ambiente = NaN; private escA = new THREE.Scene(); private sala?: THREE.Scene; private ojo = new Ojo();
  private tela = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private escT = new THREE.Scene(); private camT = new THREE.Camera(); private p!: Record<"ao" | "junta" | "dof" | "brillo" | "borra" | "fin", THREE.ShaderMaterial>;
  /** `fondo`, si el lugar tiene mar. */
  constructor(lienzo: HTMLCanvasElement, public w: number, public h: number, fondo?: Fondo) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }));
    r.setPixelRatio(1); r.setSize(w, h, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
    COMUN.uRuido.value = this.tex.ruido;
    const HF = { type: THREE.HalfFloatType };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...HF, samples: 4 }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.rtR = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...HF, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rtE = new THREE.WebGLRenderTarget(1536, 1536, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rtAO = new THREE.WebGLRenderTarget(w >> 1, h >> 1); this.rtF = new THREE.WebGLRenderTarget(w, h, HF); this.rtJ = new THREE.WebGLRenderTarget(w, h, HF);
    this.rtB1 = new THREE.WebGLRenderTarget(w >> 2, h >> 2, HF); this.rtB2 = new THREE.WebGLRenderTarget(w >> 2, h >> 2, HF);
    const V = () => ({ value: new THREE.Vector3() });
    this.uC = { uSol: V(), uCenit: V(), uMedio: V(), uHoriz: V(), uSolC: V(), uNubeL: V(), uNubeS: V(), uNubes: { value: 0.5 }, uNoche: COMUN.uNoche, uT: COMUN.uT, uRuido: COMUN.uRuido };
    const matCielo = (disco: number) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.uC, vertexShader: "varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.0); gl_Position = p.xyww; }", fragmentShader: `${CIELO} varying vec3 vD; void main(){ gl_FragColor = vec4(cielo(normalize(vD), ${disco}.0), 1.0); }` });
    const domo = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), matCielo(1)); domo.frustumCulled = false; domo.renderOrder = 6; this.esc.add(domo);
    const d2 = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.uC, vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }", fragmentShader: `${CIELO} varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = cielo(vec3(d.x, abs(d.y), d.z), 0.0); if (d.y < 0.0) c = mix(c*0.55, uHoriz*vec3(0.16,0.2,0.2), smoothstep(0.0,-0.35,d.y)); gl_FragColor = vec4(c, 1.0); }` }));
    this.escA.add(d2); this.pmrem = new THREE.PMREMGenerator(r);
    this.sol.castShadow = true; this.sol.shadow.mapSize.set(3072, 3072); this.sol.shadow.bias = -0.0004; this.sol.shadow.radius = 2.2; this.esc.add(this.sol, this.sol.target); this.esc.fog = new THREE.FogExp2(0xffffff, 0.001);
    if (fondo) this.mar = this.haceMar(fondo);
    this.escT.add(this.tela);
    this.pases();
  }

  private haceMar(altura: Fondo) {
    const { r } = this; const V = () => ({ value: new THREE.Vector3() });
    const n = 230; const pos: number[] = []; const ix: number[] = [];
    const q = (i: number) => { const u = (i / n) * 2 - 1; return Math.sign(u) * (70 * Math.abs(u) + 1400 * Math.abs(u) ** 5); };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(q(i), 0, q(j));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    const gm = new THREE.BufferGeometry(); gm.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); gm.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); gm.setIndex(ix);
    const HN = 256; const hd = new Float32Array(HN * HN); for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) hd[j * HN + i] = altura(lerp(-400, 400, i / (HN - 1)), lerp(-400, 200, j / (HN - 1)));
    const ht = new THREE.DataTexture(hd, HN, HN, THREE.RedFormat, THREE.FloatType); ht.needsUpdate = true;
    r.extensions.get("OES_texture_float_linear"); ht.minFilter = ht.magFilter = THREE.LinearFilter;
    const mar = new THREE.Mesh(gm, new THREE.ShaderMaterial({
      lights: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...this.uC, tR: { value: null }, tE: { value: null }, tO: { value: this.tex.ondas }, tH: { value: ht }, uM: { value: new THREE.Matrix4() }, uE: { value: new THREE.Vector3() }, uC0: { value: new THREE.Vector2() }, uHondo: V(), uBajo: V(), uNiebla: { value: new THREE.Vector4() }, uLuz: { value: 1 } },
      vertexShader: `${OLA_GL}
uniform vec2 uC0; uniform float uT; uniform mat4 uM; varying vec3 vW; varying vec4 vR; varying float vA;
#include <common>
#include <shadowmap_pars_vertex>
void main(){ vec3 transformed = position; transformed.xz += uC0; float d = length(position.xz); float k = 1.0 - smoothstep(70.0, 320.0, d);
transformed.y = olaH(transformed.xz, uT)*k; vA = transformed.y; vec3 transformedNormal = normalMatrix*vec3(0.0,1.0,0.0);
vec4 worldPosition = vec4(transformed, 1.0); vW = transformed; vR = uM*vec4(transformed.x, 0.0, transformed.z, 1.0);
gl_Position = projectionMatrix*viewMatrix*worldPosition;
#include <shadowmap_vertex>
}`,
      fragmentShader: `${CIELO}
${OLA_GL}
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D tR, tE, tO, tH; uniform vec3 uE, uHondo, uBajo; uniform vec4 uNiebla; uniform float uLuz; varying vec3 vW; varying vec4 vR; varying float vA;
void main(){
  vec3 V = cameraPosition - vW; float dist = length(V); V /= dist; vec2 p = vW.xz;
  vec2 g = olaG(p, uT)*1.25;
  vec2 a = texture2D(tO, p*0.031 + vec2(uT*0.009, uT*0.006)).xy - 0.5; vec2 b = texture2D(tO, p.yx*0.083 + vec2(-uT*0.017, uT*0.012)).xy - 0.5; vec2 c = texture2D(tO, p*0.27 + vec2(uT*0.03, -uT*0.035)).xy - 0.5;
  float cerca = 1.0/(1.0 + dist*0.011); vec2 dd = (texture2D(tO, p.yx*0.83 + vec2(uT*0.05, uT*0.04)).xy - 0.5)*smoothstep(90.0, 10.0, dist);
  vec4 ancho = texture2D(uRuido, p*0.0042 + uT*0.0006); float viento = 0.65 + 0.7*ancho.r;
  g += (a*0.42 + b*0.32*mix(0.55,1.0,cerca) + c*0.24*cerca + dd*0.26)*viento*mix(1.0, 0.7, smoothstep(60.0, 8.0, dist));
  vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
  vec2 ue = (p - uE.xy)/uE.z*0.5 + 0.5; vec4 E = (ue.x>0.0&&ue.x<1.0&&ue.y>0.0&&ue.y<1.0) ? texture2D(tE, vec2(ue.x, ue.y)) : vec4(0.0);
  float luz = getShadowMask();
  float h = -9.0; vec2 uh = vec2((p.x+400.0)/800.0, (p.y+400.0)/600.0); if (uh.x>0.0&&uh.x<1.0&&uh.y>0.0&&uh.y<1.0) h = texture2D(tH, uh).r;
  float hondo = clamp(-h/9.0, 0.0, 1.0);
  vec3 cuerpo = mix(uBajo, uHondo, smoothstep(0.0, 0.9, hondo)*0.93);
  float mancha = ancho.r; cuerpo = mix(cuerpo, uBajo*0.8, smoothstep(0.48, 0.72, mancha)*0.4); cuerpo *= 0.78 + 0.5*texture2D(uRuido, p*0.013).r + 0.9*vA + (a.x + b.y)*0.9;
  cuerpo *= uLuz*(0.5 + 0.5*luz)*(1.0 - 0.62*E.g);
  float F = 0.02 + 0.98*pow(1.0 - max(dot(N, V), 0.0), 5.0); F = mix(F, 0.35, smoothstep(300.0, 1500.0, dist)*0.4);
  vec2 ur = vR.xy/vR.w + (N.xz)*vec2(0.11, 0.16)*mix(0.35, 1.0, cerca);
  vec3 refl = texture2D(tR, clamp(ur, 0.002, 0.998), 0.6).rgb;
  vec3 col = mix(cuerpo, refl, clamp(F*1.05, 0.0, 0.92));
  vec3 H = normalize(V + uSol); float br = pow(max(dot(normalize(N + vec3((c.x)*0.35, 0.0, (c.y)*0.35)), H), 0.0), 420.0);
  col += uSolC*br*7.0*luz*uLuz;
  float or_ = smoothstep(2.6, 0.2, -h); if (E.r > 0.01 || or_ > 0.0 || vA > 0.14) { // la espuma, solo donde puede haberla
  float ru = texture2D(uRuido, p*0.21 + uT*0.01).a*0.6 + texture2D(uRuido, p*0.075 - uT*0.006).g*0.4; float hil = texture2D(tO, p*0.16 + uT*0.008).b;
  or_ *= 0.55 + 0.45*sin(-h*3.4 + uT*1.6 + ru*5.0);
  float esp = max(E.r*1.25, or_*0.7); float gr = mix(texture2D(uRuido, p*0.36).g, hil, 0.6); esp = smoothstep(0.0, 0.3, esp - (1.0 - gr)*0.82)*min(1.0, esp*1.5);
  float cresta = smoothstep(0.27, 0.42, vA + (ru - 0.5)*0.25)*smoothstep(0.62, 0.8, hil)*cerca*0.35; esp = max(esp, cresta);
  col = mix(col, (uSolC*(0.3+0.7*luz)*0.62 + uMedio*0.42)*uLuz, esp*0.93); }
  float f = 1.0 - exp(-uNiebla.w*uNiebla.w*dist*dist);
  gl_FragColor = vec4(mix(col, uNiebla.rgb, f), 1.0);
}`,
    }));
    mar.frustumCulled = false; mar.renderOrder = 5; mar.receiveShadow = true; this.esc.add(mar);
    const um = mar.material.uniforms; um.tR.value = this.rtR.texture; um.tE.value = this.rtE.texture;

    // la espuma, vista desde arriba: estelas y aros alrededor de lo que flota
    const ge = new THREE.PlaneGeometry(1, 1); ge.rotateX(-Math.PI / 2); ge.setAttribute("iV", new THREE.InstancedBufferAttribute(new Float32Array(ESTELAS * 4), 4));
    const es = new THREE.InstancedMesh(ge, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: "attribute vec4 iV; varying vec2 q; varying vec4 v; void main(){ q = uv*2.0-1.0; v = iV; gl_Position = projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.0); }",
      fragmentShader: `varying vec2 q; varying vec4 v; // v: L, B, velocidad, aro. El cuadro mide 4L de largo por 7B de ancho y el casco va en el centro.
void main(){ vec2 m = vec2(q.x*3.5*v.y, -q.y*2.0*v.x); vec2 c = m/vec2(v.y*0.5, v.x*0.5); 
 float e = length(vec2(c.x, pow(abs(c.y), 1.6)))-1.0; float an = min(0.75, 2.6/v.y); float aro = smoothstep(an, 0.0, abs(e))*v.w; float sombra = smoothstep(0.55, -0.1, e);
 float at = -m.y/v.x + 0.5; float ab = max(at, 0.0);
 float w = v.y*(0.42 + ab*0.55); float V = smoothstep(an*0.6, 0.0, abs(abs(m.x) - w)/v.y)*smoothstep(1.9, 0.15, ab)*step(0.0, at);
 float cen = smoothstep(v.y*(0.55+ab*0.28), 0.0, abs(m.x))*smoothstep(2.4, 0.5, ab)*step(0.75, at);
 float pr = smoothstep(an*1.15, 0.0, abs(e))*smoothstep(-0.1, 0.7, c.y);
 float r = max(aro, v.z*max(max(V*(v.y > 8.0 ? 0.35 : 0.95), cen), pr)); gl_FragColor = vec4(r, sombra*min(1.0, v.w*2.2), 0.0, 1.0); }` }), ESTELAS);
    es.frustumCulled = false; (es.material as THREE.ShaderMaterial).side = THREE.DoubleSide; this.espumas = es; this.escE.add(es); this.escE.background = new THREE.Color(0);

    return mar;
  }

  private pases() {
    const { w, h } = this;
    // los pases de imagen
    this.tela.frustumCulled = false;
    const pase = (u: Record<string, THREE.IUniform>, f: string) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: TELA, fragmentShader: `varying vec2 vUv;\n${f}`, depthTest: false, depthWrite: false });
    const uh = { tHondo: { value: this.rt.depthTexture }, uCL: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() }, uCorre: { value: new THREE.Vector2() } };
    const ao = pase({ ...uh, uPx: { value: new THREE.Vector2(2 / w, 2 / h) } }, `${HONDO} uniform vec2 uPx, uCorre;
vec3 P(vec2 u){ float z = lejos(u); return vec3((u*2.0-1.0-uCorre)*uTan*z, -z); }
void main(){ vec3 p = P(vUv); if (-p.z > 900.0) { gl_FragColor = vec4(1.0); return; }
 vec3 dx1 = P(vUv+vec2(uPx.x,0.0))-p, dx0 = p-P(vUv-vec2(uPx.x,0.0)), dy1 = P(vUv+vec2(0.0,uPx.y))-p, dy0 = p-P(vUv-vec2(0.0,uPx.y));
 vec3 n = normalize(cross(abs(dx1.z)<abs(dx0.z)?dx1:dx0, abs(dy1.z)<abs(dy0.z)?dy1:dy0));
 float R = clamp(-p.z*0.02, 0.22, 2.4); float g = fract(52.98*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711, 0.00583))))*6.283; float o = 0.0;
 for (int i = 0; i < 12; i++) { float f = (float(i)+0.5)/12.0; float a = g + float(i)*2.4; vec2 u = vUv + vec2(cos(a), sin(a))*sqrt(f)*R/(-p.z)/uTan*0.5; vec3 v = P(u)-p; float l = length(v); o += max(dot(v/max(l,1e-4), n)-0.12, 0.0)*smoothstep(R*1.6, R*0.3, l); }
 gl_FragColor = vec4(clamp(1.0 - o/12.0*2.5, 0.0, 1.0)); }`);
    const junta = pase({ ...uh, tC: { value: this.rt.texture }, tAO: { value: this.rtAO.texture }, uFu: { value: 0.8 }, uPx: { value: new THREE.Vector2(1 / w, 1 / h) } }, `${HONDO} uniform sampler2D tC, tAO; uniform vec2 uPx; uniform float uFu;
void main(){ vec2 u = vUv; vec2 q = uPx*2.0; float a = (texture2D(tAO,u+q*vec2(-0.5,-1.5)).r+texture2D(tAO,u+q*vec2(1.5,-0.5)).r+texture2D(tAO,u+q*vec2(0.5,1.5)).r+texture2D(tAO,u+q*vec2(-1.5,0.5)).r)*0.25; gl_FragColor = vec4(min(texture2D(tC,u).rgb, vec3(14.0))*mix(1.0, a, uFu), lejos(u)); }`);
    const dof = pase({ tJ: { value: this.rtJ.texture }, uF: { value: new THREE.Vector2(50, 0) }, uPx: { value: new THREE.Vector2(1 / w, 1 / h) } }, `uniform sampler2D tJ; uniform vec2 uF, uPx;
float coc(float z){ return clamp(uF.y*(z-uF.x)/z, -22.0, 22.0); }
void main(){ vec4 j = texture2D(tJ, vUv); float z0 = j.a; float c0 = coc(z0); vec3 s = j.rgb; float w = 1.0; float gi = fract(52.98*fract(dot(floor(gl_FragCoord.xy), vec2(0.06711, 0.00583))))*6.283;
 float M = max(abs(c0), 9.0); int n = M > 15.0 ? 80 : 56; float in_ = 1.0/float(n);
 for (int i = 1; i < 80; i++) { if (i >= n) break; float f = sqrt(float(i)*in_); float a = gi*0.2 + float(i)*2.39996; float r = f*M; vec4 q = texture2D(tJ, vUv + vec2(cos(a), sin(a))*r*uPx); float c = abs(coc(q.a)); float k = smoothstep(r-2.0, r+1.0, q.a > z0 ? min(c, abs(c0)+0.5) : c); k *= 1.0 + 0.25*min(dot(q.rgb, vec3(0.33)), 4.0); s += q.rgb*k; w += k; }
 gl_FragColor = vec4(s/w, 1.0); }`);
    const brillo = pase({ tC: { value: this.rtF.texture }, uPx: { value: new THREE.Vector2(1 / w, 1 / h) } }, `uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 c = vec3(0.0); for (int i=0;i<4;i++) for (int j=0;j<4;j++) c += min(texture2D(tC, vUv+uPx*(vec2(i,j)-1.5)).rgb, vec3(10.0)); c /= 16.0; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c*smoothstep(0.95, 2.2, l), 1.0); }`);
    const borra = pase({ tC: { value: null }, uD: { value: new THREE.Vector2() } }, `uniform sampler2D tC; uniform vec2 uD; void main(){ vec3 c = vec3(0.0); float w = 0.0; for (int i=-10;i<=10;i++){ float k = exp(-float(i*i)/38.0); c += texture2D(tC, vUv+uD*float(i)).rgb*k; w += k; } gl_FragColor = vec4(c/w, 1.0); }`);
    const fin = pase({ tC: { value: this.rtF.texture }, tB: { value: this.rtB1.texture }, uExpo: { value: 1 }, uK: { value: 1.1 }, uT: COMUN.uT, uNoche: COMUN.uNoche }, `uniform sampler2D tC, tB; uniform float uExpo, uK, uT, uNoche;
vec3 aces(vec3 v){ v = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*v; v = (v*(v+0.0245786)-0.000090537)/(v*(0.983729*v+0.4329510)+0.238081); return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*v, 0.0, 1.0); }
void main(){ vec3 c = texture2D(tC, vUv).rgb + texture2D(tB, vUv).rgb*0.42; vec2 q = vUv-0.5; c *= 1.0 - 0.55*dot(q*vec2(0.8,0.75), q)*1.5; c = aces(c*uExpo*1.32);
 float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, uK); c = mix(c, c*c*(3.0-2.0*c), 0.16); c = max(c, 0.0);
 c = mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c));
 float n = fract(sin(dot(gl_FragCoord.xy + fract(uT*7.13)*311.0, vec2(12.9898,78.233)))*43758.5453); gl_FragColor = vec4(c + (n-0.5)*0.014, 1.0); }`);
    this.p = { ao, junta, dof, brillo, borra, fin };
  }

  /** Una luz más, cálida y sin sombra: la de unos frascos encendidos sobre la mesa. */
  candil?: THREE.PointLight;
  enciende([x, y, z]: [number, number, number], cuanto: number) { if (this.candil) { this.candil.position.set(x, y, z); this.candil.intensity = cuanto; } }
  prepara() { this.candil = new THREE.PointLight("#ffb25a", 0, 0, 1.6); this.esc.add(this.candil); }

  /** Un grupo nuevo. `orden`: lo de cerca se pinta antes, y lo que tapa ya no se calcula. */
  grupo(id: string, geo: THREE.BufferGeometry | Nivel[], max: number, { sombra = true, orden = 0, clase = "pieza" }: { sombra?: THREE.BufferGeometry | boolean; orden?: number; clase?: Clase } = {}): Grupo {
    const n = Array.isArray(geo) ? geo : [{ geo, desde: 0 }];
    this.mats[clase] ??= material(clase);
    const g = new Grupo(n, this.mats[clase], max, sombra === true ? n[n.length - 1].geo : sombra || null, orden);
    this.g[id] = g;
    this.esc.add(g.raiz);
    return g;
  }
  private reparte(v: Vista, c: THREE.Camera, ppm: number) {
    this.ojo.mira(c, ppm);
    for (const g of Object.values(this.g)) g.reparte(v, this.ojo);
  }
  private apaga(v: Vista) {
    for (const g of Object.values(this.g)) g.apaga(v);
  }

  /** Desde muy lejos, menos niebla: lo que se cuenta se ve igual de claro que de cerca. */
  private densa = (e: Vistazo, p: Paleta) => p.densa * Math.min(1, 75 / Math.hypot(...[0, 1, 2].map((i) => e.cam.pos[i] - e.cam.mira[i])));

  /** Lo que se refleja bajo techo: un cuarto claro con sus lámparas, sin nada más. */
  private cuartoDeLuz() {
    const s = new THREE.Scene();
    const pon = (c: string, k: number, e: [number, number, number], p: [number, number, number]) => { const q = new THREE.Mesh(new THREE.BoxGeometry(...e), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); q.position.set(...p); s.add(q); };
    pon("#e9dcc8", 0.62, [0.1, 6, 12], [-6, 1, 0]); pon("#e9dcc8", 0.62, [0.1, 6, 12], [6, 1, 0]); pon("#f0e6d6", 0.8, [12, 6, 0.1], [0, 1, 6]); pon("#d9cbb6", 0.5, [12, 6, 0.1], [0, 1, -6]);
    pon("#fbf4e6", 0.95, [12, 0.1, 12], [0, 4, 0]); pon("#a58f74", 0.42, [12, 0.1, 12], [0, -2, 0]);
    for (const x of [-3, 0, 3]) for (const z of [-3.4, 0.6, 4]) pon("#fff1d8", 7, [1.5, 0.05, 0.7], [x, 3.9, z]);
    pon("#dcecff", 2.2, [3, 2.4, 0.05], [-3, 1.4, 5.9]);
    return s;
  }

  /** La luz y el cielo de esa hora. Lo que rodea se calcula para horas contadas: dos navegadores dan el mismo cuadro. */
  private alumbra(e: Vistazo, p: Paleta, sol: THREE.Vector3) {
    const u = this.uC;
    const cielo = (q: Paleta) => {
      u.uCenit.value.copy(c3(q.cenit)); u.uMedio.value.copy(c3(q.medio)); u.uHoriz.value.copy(c3(q.horiz, 1.05)); u.uSolC.value.copy(c3(q.solC));
      u.uNubeL.value.copy(c3(q.nubeL, 1.25)); u.uNubeS.value.copy(c3(q.nubeS)); u.uNubes.value = q.nubes; COMUN.uNoche.value = q.noche;
    };
    const paso = Math.round(e.hora * 30);
    const clima = Math.round((e.clima ?? 0) * 20) / 20;
    const clave = e.dentro ? -1e9 : paso * 1000 + Math.round(e.sol[0]) + clima * 2e7;
    u.uSol.value.copy(sol);
    if (clave !== this.ambiente) {
      // Al caer el sol, la sombra es gris cálida: con el azul del cenit y el naranja del horizonte, el suelo salía morado.
      const q = paleta(paso / 30, clima);
      const tibio = Math.max(0, 1 - Math.abs(paso / 30 - 1.9) / 1.1);
      cielo({ ...q, cenit: `#${new THREE.Color(q.cenit).lerp(new THREE.Color("#a39d8c"), 0.75 * tibio).getHexString()}` });
      COMUN.uT.value = 0;
      this.esc.environment?.dispose();
      this.esc.environment = this.pmrem.fromScene(e.dentro ? (this.sala ??= this.cuartoDeLuz()) : this.escA, 0.03, 0.1, 100, { size: 128 }).texture;
      this.ambiente = clave;
    }
    cielo(p);
    this.esc.environmentIntensity = p.amb * this.cielo;
    this.sol.color.set(p.solC); this.sol.intensity = p.luz;
    COMUN.uCenit.value.set(p.cenit); COMUN.uHoriz.value.set(p.horiz);
    if (e.dentro) { this.esc.environmentIntensity = e.dentro; this.sol.color.set("#fff0da"); this.sol.intensity = 1.5 * e.dentro; }
    const niebla = this.esc.fog as THREE.FogExp2;
    niebla.color.set(p.niebla); niebla.density = e.dentro ? 0 : this.densa(e, p);
    const c = new THREE.Vector3(...e.sombra.c); const R = e.sombra.r;
    this.sol.target.position.copy(c); this.sol.position.copy(c).addScaledVector(sol, 420); this.sol.target.updateMatrixWorld(); this.sol.updateMatrixWorld();
    const k = this.sol.shadow.camera;
    k.left = k.bottom = -R; k.right = k.top = R; k.near = 60; k.far = 900; k.updateProjectionMatrix(); this.sol.shadow.normalBias = R * 0.0009;
    k.position.copy(this.sol.position); k.lookAt(c); k.updateMatrixWorld();
    this.reparte("sombra", k, 0);
  }

  /** La espuma y el reflejo: lo que el mar necesita antes de pintarse. Deja hecha la sombra. */
  private refleja(e: Vistazo, p: Paleta, ppm: number) {
    const { r, cam, mar, espumas: es, camE: o } = this;
    if (!mar || !es) return;
    const iv = es.geometry.attributes.iV as THREE.InstancedBufferAttribute;
    const van = this.estelas.slice(0, ESTELAS);
    van.forEach((q, i) => { iv.setXYZW(i, q.L, q.B, q.v, q.aro); es.setMatrixAt(i, mat(q.x, 0, q.z, q.ry, [q.B * 7, 1, q.L * 4])); });
    es.count = van.length; iv.needsUpdate = true; es.instanceMatrix.needsUpdate = true;
    const [x, z, R] = [e.sombra.c[0], e.sombra.c[2], Math.max(70, e.sombra.r)];
    o.left = -R; o.right = R; o.top = R; o.bottom = -R; o.position.set(x, 5, z); o.up.set(0, 0, 1); o.lookAt(x, 0, z); o.updateProjectionMatrix();
    // mirando abajo con «arriba» en +z, la x queda al revés: se da la vuelta aquí y la textura va derecha.
    o.projectionMatrix.elements[0] *= -1; r.setRenderTarget(this.rtE); r.render(this.escE, o);

    const m = mar.material.uniforms; const { pos, mira, corre } = e.cam;
    m.uE.value.set(x, z, R); m.uC0.value.set(Math.round(lerp(pos[0], mira[0], 0.55)), Math.round(lerp(pos[2], mira[2], 0.55)));
    m.uHondo.value.copy(c3(p.hondo)); m.uBajo.value.copy(c3(p.bajo)); const n = c3(p.niebla); m.uNiebla.value.set(n.x, n.y, n.z, this.densa(e, p)); m.uLuz.value = lerp(1, 0.62, p.noche) * (e.hora > 2 ? lerp(1, 0.6, e.hora - 2) : 1);
    // la cámara del otro lado del agua, con el mismo lente corrido al revés
    const v = this.espejo; v.position.set(pos[0], -pos[1], pos[2]); v.up.set(0, 1, 0); v.lookAt(mira[0], -mira[1], mira[2]); v.updateMatrixWorld();
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrix.elements[9] = corre[1]; v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    m.uM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02).applyMatrix4(v.matrixWorldInverse); const cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const pe = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + pe[8]) / pe[0], (Math.sign(cp.y) + pe[9]) / pe[5], -1, (1 + pe[10]) / pe[14]); cp.multiplyScalar(2 / cp.dot(q)); pe[2] = cp.x; pe[6] = cp.y; pe[10] = cp.z + 1; pe[14] = cp.w; v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    // Desde muy arriba basta con reflejar el cielo.
    if (pos[1] > 0.9 * Math.hypot(pos[0] - mira[0], pos[2] - mira[2])) this.apaga("reflejo"); else this.reparte("reflejo", v, ppm * 0.4);
    mar.visible = false; r.setRenderTarget(this.rtR); r.clear(); r.render(this.esc, v); mar.visible = true;
  }

  /** `t`, en segundos: las olas, las nubes y el grano. */
  dibuja(e: Vistazo, t: number) {
    const { r, cam, p: pase } = this;
    const p = paleta(e.hora, e.clima);
    const sol = new THREE.Vector3(...haciaElSol(...e.sol));
    const { pos, mira, fov, corre } = e.cam;
    // Desde arriba no hay nada pegado a la cámara: con el plano cercano más lejos, lo pintado en el suelo no parpadea contra él.
    cam.position.set(...pos); cam.up.set(0, 1, 0); cam.lookAt(...mira); cam.fov = fov; cam.near = e.cerca ?? Math.min(6, Math.max(0.3, pos[1] * 0.04)); cam.aspect = this.w / this.h; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    // El lente corrido mueve la imagen sin girar la cámara.
    cam.projectionMatrix.elements[8] = -corre[0]; cam.projectionMatrix.elements[9] = -corre[1]; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const ppm = this.h / (2 * Math.tan((fov * Math.PI) / 360));
    this.apaga("toma"); this.apaga("reflejo");
    r.shadowMap.autoUpdate = true;
    this.alumbra(e, p, sol);
    COMUN.uT.value = t;
    if (this.mar) { this.refleja(e, p, ppm); r.shadowMap.autoUpdate = false; this.apaga("sombra"); this.apaga("reflejo"); }
    this.reparte("toma", cam, ppm); r.setRenderTarget(this.rt); r.clear(); r.render(this.esc, cam);

    const ty = Math.tan((fov * Math.PI) / 360); const abre = ((e.foco?.abre ?? 0) * Math.min(this.w, this.h)) / 1080;
    pase.ao.uniforms.uCL.value.set(cam.near, cam.far); pase.ao.uniforms.uTan.value.set(ty * cam.aspect, ty); pase.ao.uniforms.uCorre.value.set(...corre);
    pase.dof.uniforms.uF.value.set(e.foco?.d ?? 50, abre); pase.fin.uniforms.uExpo.value = p.expo * (e.expo ?? 1); pase.fin.uniforms.uK.value = p.k;
    pase.junta.uniforms.uFu.value = abre ? 0.4 : 0.8;
    const pasa = (m: THREE.ShaderMaterial, d: THREE.WebGLRenderTarget | null) => { this.tela.material = m; r.setRenderTarget(d); r.render(this.escT, this.camT); };
    pasa(pase.ao, this.rtAO); pasa(pase.junta, abre ? this.rtJ : this.rtF); if (abre) pasa(pase.dof, this.rtF); pasa(pase.brillo, this.rtB1);
    const u = pase.borra.uniforms;
    for (const s of [1, 2.6]) { u.tC.value = this.rtB1.texture; u.uD.value.set((s * 4) / this.w, 0); pasa(pase.borra, this.rtB2); u.tC.value = this.rtB2.texture; u.uD.value.set(0, (s * 4) / this.h); pasa(pase.borra, this.rtB1); }
    pasa(pase.fin, null);
    r.getContext().finish();
  }
}
