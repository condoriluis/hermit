/** El motor del mundo: texturas de ruido, mallas hechas por piezas, el material que las pinta todas y los grupos de muchos iguales. */
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { azar, lerp, lim } from "./cuentas.ts";

/** Ruido que se repite sin costura. r: nubes; g: grano fino; b: azar; a: medio. Y las ondas del agua como normales. */
export function texturas() {
  const n = 512;
  const capa = (x: number, y: number, celdas: number, s: number) => {
    const [u, v] = [(x / n) * celdas, (y / n) * celdas];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const [a, b] = [f(u - i), f(v - j)];
    const g = (p: number, q: number) => azar((p % celdas) + (q % celdas) * 57, s);
    return lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b);
  };
  const d = new Uint8Array(n * n * 4);
  const h = new Float32Array(n * n); // ondas: muchas, en todas las direcciones, con la cresta más aguda que el valle
  for (let k = 0; k < 56; k++) {
    const l = 3 * 1.055 ** k; const a = azar(k, 61) * 6.283; const [kx, ky] = [Math.round(l * Math.cos(a)), Math.round(l * Math.sin(a))]; const am = 0.32 / (3 + l) ** 0.95; const fa = azar(k, 62) * 6.283;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const s = Math.sin(((kx * x + ky * y) / n) * 6.283185 + fa); h[y * n + x] += am * (s + 0.35 * s * s); }
  }
  let [mi, ma] = [9, -9]; for (const v of h) { mi = Math.min(mi, v); ma = Math.max(ma, v); } for (let k = 0; k < h.length; k++) h[k] = (h[k] - mi) / (ma - mi);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x;
    d[k * 4] = 255 * (0.5 * capa(x, y, 5, 1) + 0.25 * capa(x, y, 10, 2) + 0.13 * capa(x, y, 20, 3) + 0.08 * capa(x, y, 40, 4) + 0.04 * capa(x, y, 80, 5));
    d[k * 4 + 1] = 255 * (0.6 * capa(x, y, 64, 6) + 0.4 * capa(x, y, 128, 7));
    d[k * 4 + 2] = 255 * azar(k, 8);
    d[k * 4 + 3] = 255 * (0.6 * capa(x, y, 16, 9) + 0.4 * capa(x, y, 32, 10));
  }
  const o = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x;
    const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
    const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
    o[k * 4] = lim(dx * 6 + 0.5) * 255; o[k * 4 + 1] = lim(dy * 6 + 0.5) * 255; o[k * 4 + 2] = h[k] * 255; o[k * 4 + 3] = 255;
  }
  const t = (x: Uint8Array, an: number) => {
    const q = new THREE.DataTexture(x as Uint8Array<ArrayBuffer>, n, n, THREE.RGBAFormat);
    q.wrapS = q.wrapT = THREE.RepeatWrapping; q.minFilter = THREE.LinearMipmapLinearFilter; q.magFilter = THREE.LinearFilter;
    q.generateMipmaps = true; q.anisotropy = an; q.needsUpdate = true;
    return q;
  };
  return { ruido: t(d, 1), ondas: t(o, 2) };
}

/** Qué color lleva una zona: 0 el suyo; 1, 2, 3 y 4, los de cada ejemplar. */
export type Pinta = { c: string; z?: number; emi?: number; r?: number; m?: number; ao?: (x: number, y: number, z: number) => number };
export type P3 = [number, number, number];
const lin = (c: string) => new THREE.Color(c);

export class Pieza {
  partes: THREE.BufferGeometry[] = [];
  pon(g: THREE.BufferGeometry, p: Pinta, pos: P3 = [0, 0, 0], giro: P3 = [0, 0, 0], esc: P3 | number = 1) {
    let q = g.clone();
    if (!q.index) { const n = q.attributes.position.count; q.setIndex([...Array(n).keys()]); }
    const e = typeof esc === "number" ? [esc, esc, esc] : esc;
    q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...giro)), new THREE.Vector3(...e)));
    if (e[0] * e[1] * e[2] < 0) { const i = q.index!.array as Uint16Array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; }
    for (const a of Object.keys(q.attributes)) if (a !== "position" && a !== "normal") q.deleteAttribute(a);
    const n = q.attributes.position.count;
    const [col, ap] = [new Float32Array(n * 3), new Float32Array(n * 4)];
    const c = lin(p.c);
    const at = q.attributes.position;
    for (let i = 0; i < n; i++) {
      const k = p.ao ? p.ao(at.getX(i), at.getY(i), at.getZ(i)) : 1;
      col.set([c.r * k, c.g * k, c.b * k], i * 3);
      ap.set([p.z ?? 0, p.emi ?? 0, p.r ?? 0.7, p.m ?? 0], i * 4);
    }
    q.setAttribute("color", new THREE.BufferAttribute(col, 3));
    q.setAttribute("aP", new THREE.BufferAttribute(ap, 4));
    q.morphAttributes = {};
    this.partes.push(q);
    return this;
  }
  /** Mete otra pieza ya hecha, movida. */
  mete(o: Pieza, m: THREE.Matrix4) { for (const g of o.partes) this.partes.push(g.clone().applyMatrix4(m)); return this; }
  junta() { const g = mergeGeometries(this.partes, false); if (!g) throw new Error("no se juntan"); return g; }
}

const volumen = (g: THREE.BufferGeometry) => {
  const [p, i] = [g.attributes.position, g.index!];
  let v = 0; const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let k = 0; k < i.count; k += 3) { a.fromBufferAttribute(p, i.getX(k)); b.fromBufferAttribute(p, i.getX(k + 1)); c.fromBufferAttribute(p, i.getX(k + 2)); v += a.dot(b.cross(c)); }
  return v;
};
export function derecha(g: THREE.BufferGeometry) {
  if (volumen(g) < 0) { const i = g.index!.array as Uint16Array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; }
  g.computeVertexNormals();
  return g;
}
/** Con cuánto detalle se hacen las piezas: 1, el de cerca; menos, sin cantos matados y con menos caras. */
let DETALLE = 1;
export const conDetalle = <T,>(d: number, f: () => T): T => { const v = DETALLE; DETALLE = d; try { return f(); } finally { DETALLE = v; } };
const menos = (n: number, min: number) => (DETALLE >= 1 ? n : Math.max(min, Math.round(n * DETALLE)));

/** Una piel entre anillos: cada anillo, sus puntos en orden. Cierra las puntas si se pide. */
export function piel(anillos: P3[][], cierra = true, tapas = true, arista = 0) {
  const m = anillos[0].length; const v: number[] = []; const i: number[] = [];
  for (const a of anillos) for (const p of a) v.push(...p);
  const lados = cierra ? m : m - 1;
  for (let r = 0; r < anillos.length - 1; r++) for (let k = 0; k < lados; k++) {
    const [a, b, c, d] = [r * m + k, r * m + ((k + 1) % m), (r + 1) * m + k, (r + 1) * m + ((k + 1) % m)];
    i.push(a, b, c, b, d, c);
  }
  if (tapas) for (const [r, s] of [[0, -1], [anillos.length - 1, 1]]) {
    const c = anillos[r].reduce((q, p) => [q[0] + p[0] / m, q[1] + p[1] / m, q[2] + p[2] / m], [0, 0, 0]);
    const o = v.length / 3; v.push(...c); for (const p of anillos[r]) v.push(...p);
    for (let k = 0; k < m; k++) { const [a, b] = [o + 1 + k, o + 1 + ((k + 1) % m)]; if (s < 0) i.push(o, b, a); else i.push(o, a, b); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setIndex(i);
  g = derecha(g);
  return arista ? toCreasedNormals(g, arista) : g;
}
/** Un miembro: tubo ovalado y curvo por sus puntos, con su grueso en cada uno. */
export function tubo(pts: P3[], rad: [number, number][], seg = 12, pasos = 4, tapas = true) {
  seg = menos(seg, 4); pasos = menos(pasos, 1);
  const curva = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "centripetal");
  const n = (pts.length - 1) * pasos;
  const an: P3[][] = [];
  const eje = Math.abs(pts[0][0] - pts.at(-1)![0]) > Math.abs(pts[0][1] - pts.at(-1)![1]) + Math.abs(pts[0][2] - pts.at(-1)![2]) ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= n; i++) {
    const u = i / pasos; const k = Math.min(pts.length - 2, Math.floor(u)); const f = u - k; const s = f * f * (3 - 2 * f);
    const c = curva.getPoint(u / (pts.length - 1)); const t = curva.getTangent(u / (pts.length - 1));
    const b = new THREE.Vector3().crossVectors(t, eje).normalize(); const a = new THREE.Vector3().crossVectors(b, t).normalize();
    const [ra, rb] = [lerp(rad[k][0], rad[k + 1][0], s), lerp(rad[k][1], rad[k + 1][1], s)];
    an.push([...Array(seg).keys()].map((q) => { const w = (q / seg) * Math.PI * 2; const [x, y] = [Math.cos(w) * ra, Math.sin(w) * rb]; return [c.x + a.x * x + b.x * y, c.y + a.y * x + b.y * y, c.z + a.z * x + b.z * y] as P3; }));
  }
  return piel(an, true, tapas);
}
/** Una placa con las esquinas redondas y los cantos matados, acostada: x por z, de alto h desde y = 0. */
export function placa(w: number, l: number, h: number, r: number, bisel = 0.06, seg = 4) {
  const fina = DETALLE >= 1; seg = menos(seg, 1);
  const s = new THREE.Shape(); const [a, b] = fina ? [w / 2 - bisel, l / 2 - bisel] : [w / 2, l / 2]; const q = Math.min(r, a - 1e-3, b - 1e-3);
  s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.absarc(a - q, -b + q, q, -Math.PI / 2, 0, false); s.lineTo(a, b - q); s.absarc(a - q, b - q, q, 0, Math.PI / 2, false);
  s.lineTo(-a + q, b); s.absarc(-a + q, b - q, q, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + q); s.absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: fina ? h - bisel * 2 : h, bevelEnabled: fina, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 2, curveSegments: seg });
  g.translate(0, 0, fina ? bisel : 0); g.rotateX(-Math.PI / 2);
  return toCreasedNormals(g, 0.7);
}
export const caja = (w: number, h: number, l: number, b = 0.04) => { if (DETALLE < 1) return new THREE.BoxGeometry(w, h, l); const g = placa(w, l, h, b, Math.min(b, h / 3), 1); g.translate(0, -h / 2, 0); return g; };
export const bola = (r = 1, a = 14, b = 10) => new THREE.SphereGeometry(r, menos(a, 5), menos(b, 4));
export const cilindro = (r0: number, r1: number, h: number, s = 12) => new THREE.CylinderGeometry(r1, r0, h, menos(s, 4));

/** La sombra suave, sin mirar dieciséis veces donde no hay borde: si tres puntas alrededor dicen lo mismo, eso es. */
{
  const T = THREE.ShaderChunk; const de = "uv -= f * texelSize;\n\n\t\t\tshadow = ("; const c = T.shadowmap_pars_fragment;
  if (c.includes(de)) T.shadowmap_pars_fragment = c.replace(de, `uv -= f * texelSize; float z0 = shadowCoord.z;
float pun = texture2DCompare(shadowMap, uv - texelSize, z0) + texture2DCompare(shadowMap, uv + vec2(2.0*dx, -dy), z0) + texture2DCompare(shadowMap, uv + vec2(0.0, 2.0*dy), z0);
if (pun < 0.5) shadow = 0.0; else if (pun > 2.5) shadow = 1.0; else shadow = (`);
}

/** El sol, la noche y el ruido, iguales para todo lo que hay en el mundo. */
export const COMUN = { uNoche: { value: 0 }, /** El cielo de esa hora, para lo que lo refleja. */ uCenit: { value: new THREE.Color() }, uHoriz: { value: new THREE.Color() }, uRuido: { value: null as THREE.Texture | null }, uT: { value: 0 }, /** Hasta qué x se ve con sus temperaturas lo que es de la clase `casa`, y el calor de cada cuarto: su centro, de dónde sale y cuánto. */ uBarre: { value: -1e4 }, uCalor: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) } };

/** Quien camina mueve las piernas desde la cadera, dobla la rodilla que va por el aire y balancea los brazos al revés.
 *  `iF`: cuántos pasos lleva, cuánto abre la zancada y cuánto mueve los brazos. */
const PASO = /* glsl */ `
vec2 gira(vec2 q, float y0, float a) { q.x -= y0; return vec2(q.x * cos(a) + q.y * sin(a) + y0, q.y * cos(a) - q.x * sin(a)); }
vec2 paso(vec2 q, vec3 p, vec3 f, float es) {
  if (f.y <= 0.0) return q;
  float l = p.x < 0.0 ? -1.0 : 1.0; float an = sin(f.x * 3.14159) * l * f.y; float sube = max(0.0, cos(f.x * 3.14159) * l) * f.y;
  float brazo = smoothstep(1.42, 1.3, p.y) * smoothstep(0.155, 0.2, abs(p.x)) * step(0.84, p.y) * f.z;
  if (brazo > 0.0) return gira(q, 1.37 * es, -an * 0.55 * brazo);
  q = gira(q, 0.48 * es, -sube * 0.95 * (1.0 - smoothstep(0.42, 0.54, p.y)));
  return gira(q, 0.9 * es, an * 0.46 * (1.0 - smoothstep(0.74, 0.96, p.y)));
}`;

/** Los suelos, pintados por dónde caen en el mundo: así un plano estirado no estira su dibujo. */
const SUELOS: Record<string, string> = {
  tierra: `vec2 pt = vSuyo.xz + vSuyo.y * vec2(0.8, -0.7); vec4 grano = texture2D(uRuido, pt * 0.05); vec4 gr2 = texture2D(uRuido, pt.yx * 0.0071); vec4 gr3 = texture2D(uRuido, pt * 0.19 + 0.3);
diffuseColor.rgb *= vTinte * (0.55 + 0.5 * grano.a + 0.35 * gr3.g) * (0.6 + 0.8 * gr2.r); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.07, 0.8), smoothstep(0.45, 0.65, gr2.a));
if (vAz > 1.5) { float fr = sin(pt.x * 0.6283); float an = fwidth(pt.x) * 0.63; diffuseColor.rgb *= mix(0.86, 1.16, smoothstep(-0.12 - an, 0.12 + an, fr)); } // un prado recién cortado, en franjas`,
  asfalto: `vec2 pt = vSuyo.xz; vec4 grano = texture2D(uRuido, pt * 0.11); vec4 gr2 = texture2D(uRuido, pt.yx * vec2(0.004, 0.019)); vec4 gr3 = texture2D(uRuido, pt * 0.9);
diffuseColor.rgb *= vTinte * (0.72 + 0.2 * gr3.b + 0.3 * grano.g) * (0.75 + 0.5 * gr2.r);`,
  losa: `vec2 pt = vSuyo.xz; vec4 grano = texture2D(uRuido, pt * 0.07); vec4 gr2 = texture2D(uRuido, pt.yx * 0.009); vec2 cu = pt / 1.6; vec2 an = fwidth(cu); vec2 jb = abs(fract(cu) - 0.5);
float raya = max(smoothstep(0.47 - an.x, 0.5, jb.x), smoothstep(0.47 - an.y, 0.5, jb.y)) * (1.0 - smoothstep(0.1, 0.45, max(an.x, an.y)));
float cual = fract(sin(dot(floor(cu), vec2(12.98, 78.23))) * 43758.5); diffuseColor.rgb *= vTinte * (0.78 + 0.3 * grano.a + 0.1 * (cual - 0.5)) * (0.8 + 0.4 * gr2.r) * (1.0 - 0.34 * raya);`,
  mar: `vec2 pt = vSuyo.xz; vec4 grano = texture2D(uRuido, pt * 0.045 + uT * 0.006); vec4 gr2 = texture2D(uRuido, pt.yx * 0.012 - uT * 0.002); float ola = sin(pt.y * 2.6 + grano.r * 9.0 + uT * 0.9) * sin(pt.x * 0.7 + grano.g * 7.0);
diffuseColor.rgb *= vTinte * (0.72 + 0.56 * gr2.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.86, 1.0), 0.34 * smoothstep(0.62, 0.9, ola) * smoothstep(0.4, 0.62, gr2.g + 0.1));`,
  // el concreto de un muro: los tableros del colado, sus hoyos, las manchas y los escurridos
  concreto: `vec3 ca = normalize(vCara); vec2 pt = abs(ca.y) > 0.6 ? vSuyo.xz : vec2(abs(ca.z) > 0.5 ? vSuyo.x : vSuyo.z + 0.37, vSuyo.y); vec4 grano = texture2D(uRuido, pt * 0.37); vec4 gr2 = texture2D(uRuido, pt * 0.045 + 0.2); vec4 gr3 = texture2D(uRuido, vec2(pt.x * 0.31, pt.y * 0.017));
vec2 cu = pt / vec2(1.2, 1.75); vec2 an = fwidth(cu); vec2 jb = abs(fract(cu) - 0.5); float raya = max(smoothstep(0.492 - an.x, 0.5, jb.x), smoothstep(0.494 - an.y, 0.5, jb.y)); vec2 ho = (abs(fract(cu) - 0.5) - vec2(0.3, 0.34)) * vec2(1.2, 1.75); float hoyo = smoothstep(0.03, 0.02, length(ho));
float cual = fract(sin(dot(floor(cu), vec2(12.98, 78.23))) * 43758.5);
diffuseColor.rgb *= vTinte * (0.76 + 0.36 * gr2.r) * (0.86 + 0.28 * grano.g) * (0.94 + 0.12 * cual) * mix(1.0, 0.74, smoothstep(0.52, 0.74, gr3.r)) * (1.0 - 0.45 * raya) * (1.0 - 0.6 * hoyo);`,
  // la tierra cortada: capas que ondulan, cada una con su grano y sus piedras. `vAz`, lo que subió la tierra ahí; `vNivel`, su escala
  estrato: `float es = vNivel > 0.0 ? vNivel : 1.0; vec2 pt = vec2(vSuyo.x + vSuyo.z * 0.8, vSuyo.y - vAz) / es; vec4 grano = texture2D(uRuido, pt * 0.23); vec4 gr2 = texture2D(uRuido, pt * vec2(0.021, 0.05)); vec4 gr3 = texture2D(uRuido, pt * 0.9);
float ho = -pt.y + (gr2.r - 0.5) * 2.1 + (grano.r - 0.5) * 0.35; vec3 tc = vec3(0.16, 0.085, 0.04);
tc = mix(tc, vec3(0.36, 0.19, 0.085), smoothstep(0.55, 0.7, ho)); tc = mix(tc, vec3(0.62, 0.42, 0.2), smoothstep(1.9, 2.05, ho)); tc = mix(tc, vec3(0.43, 0.17, 0.08), smoothstep(3.5, 3.62, ho)); tc = mix(tc, vec3(0.53, 0.4, 0.27), smoothstep(5.2, 5.35, ho)); tc = mix(tc, vec3(0.2, 0.2, 0.22), smoothstep(7.4, 7.6, ho)); tc = mix(tc, vec3(0.31, 0.27, 0.25), smoothstep(10.4, 10.7, ho));
float veta = smoothstep(0.42, 0.5, abs(fract(ho * 1.7 + grano.a * 0.5) - 0.5)); tc *= (0.62 + 0.5 * grano.a + 0.34 * gr3.g) * (1.0 - 0.2 * veta);
for (int k = 0; k < 2; k++) { float pa = k == 0 ? 0.34 : 0.85; vec2 ce = floor(pt / pa); vec2 h2 = fract(sin(vec2(dot(ce, vec2(127.1, 311.7)), dot(ce, vec2(269.5, 183.3)))) * 43758.5); if (h2.x < (k == 0 ? 0.42 : 0.3)) { vec2 q = (fract(pt / pa) - 0.3 - 0.4 * h2) * vec2(1.0, 1.45 + h2.y); float r = length(q) + (grano.g - 0.5) * 0.1; float pi = smoothstep(0.235, 0.205, r); tc = mix(tc, mix(vec3(0.5, 0.44, 0.36), vec3(0.24, 0.21, 0.19), h2.y) * (0.62 + 1.9 * (q.y + 0.24)) * (0.8 + 0.4 * gr3.g), pi); tc *= 1.0 - 0.45 * smoothstep(0.3, 0.235, r) * (1.0 - pi); } }
diffuseColor.rgb *= tc * vTinte;`,
  // un piso pulido: deja ver debajo lo que se le puso al revés (`refleja`)
  espejo: `vec2 pt = vSuyo.xz; vec4 grano = texture2D(uRuido, pt * 0.06); vec4 gr2 = texture2D(uRuido, pt * vec2(0.19, 0.05) + grano.r * 0.25); vec2 cu = pt / 1.2; vec2 an = fwidth(cu); vec2 jb = abs(fract(cu) - 0.5); float raya = max(smoothstep(0.494 - an.x, 0.5, jb.x), smoothstep(0.494 - an.y, 0.5, jb.y));
float cual = fract(sin(dot(floor(cu), vec2(12.98, 78.23))) * 43758.5); float veta = smoothstep(0.05, 0.0, abs(gr2.r - 0.5)) * 0.05; diffuseColor.rgb *= vTinte * (0.8 + 0.3 * grano.r + 0.12 * (cual - 0.5)) * (1.0 - veta) * (1.0 - 0.3 * raya);`,
  cultivo: `vec2 pt = vSuyo.xz; vec4 grano = texture2D(uRuido, pt * 0.09); vec4 gr2 = texture2D(uRuido, pt.yx * 0.011); float cu = (vAz > 0.5 ? pt.x : pt.y) * 0.62 + (grano.r - 0.5) * 0.35; float an = fwidth(cu);
float raya = mix(smoothstep(0.1, 0.42, abs(fract(cu) - 0.5)), 0.55, smoothstep(0.15, 0.5, an)); diffuseColor.rgb *= mix(vec3(0.42, 0.3, 0.19), vTinte, raya) * (0.6 + 0.55 * grano.a) * (0.72 + 0.55 * gr2.r);`,
};
/** La casa vista por su temperatura: cada cuarto, del color de lo suyo, más caliente junto a lo que calienta. */
const CALOR = /* glsl */ `
uniform float uBarre; uniform vec4 uCalor[4];
vec3 tono(float t) { t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.012, 0.02, 0.16), vec3(0.16, 0.02, 0.42), smoothstep(0.0, 0.22, t)); c = mix(c, vec3(0.78, 0.03, 0.22), smoothstep(0.18, 0.46, t));
  c = mix(c, vec3(1.0, 0.22, 0.01), smoothstep(0.42, 0.66, t)); c = mix(c, vec3(1.0, 0.68, 0.03), smoothstep(0.62, 0.86, t)); return mix(c, vec3(1.0, 0.95, 0.62), smoothstep(0.86, 1.0, t)); }
vec3 calor(vec3 p, vec3 luz, float az) {
  float t = 0.06; float s = dot(luz, vec3(0.3, 0.5, 0.2));
  for (int i = 0; i < 4; i++) { vec4 q = uCalor[i]; vec2 d = abs(p.xy - q.xy) - vec2(2.3, 1.5); if (max(d.x, d.y) < 0.0 && abs(p.z) < 2.25) t = q.w * (0.72 + 0.34 * exp(-length(vec2(p.x - q.z, p.y - q.y + 0.6)) * 0.75)); }
  if (az > 0.49 && az < 0.51) t = max(t + 0.16, 0.5);
  return tono(t + (clamp(s, 0.0, 1.2) - 0.42) * 0.22) * 1.15; }`;
/** Una fachada de vidrio: detrás de cada ventana hay un cuarto con su lámpara, sus muebles y a veces alguien, y encima se refleja el cielo
 *  con la ciudad. El cuarto no está: se calcula por dónde entra la mirada. */
const FACHADA = /* glsl */ `
uniform vec3 uCenit, uHoriz; varying vec3 vHacia; varying vec3 vCara;
float hz(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5); }
vec3 cuarto(vec3 o, vec3 d, vec3 n, float piso) {
  bool z = abs(n.z) > 0.5; float s = sign(z ? n.z : n.x); d = z ? vec3(d.x, d.y, -d.z * s) : vec3(d.z, d.y, -d.x * s); vec2 u = z ? o.xy : o.zy; d.z = max(d.z, 1e-3);
  const float W = 4.4; float cx = floor(u.x / W + 0.5); float lado = z ? s : s * 2.0; vec2 id = vec2(cx * 3.1 + lado * 17.0, piso * 7.7); vec3 p = vec3(u.x - (cx - 0.5) * W, u.y, 0.0);
  float h1 = hz(id), h2 = hz(id + 3.3), h3 = hz(id + 8.1); float luz = step(mix(0.42, 0.25, uNoche), h1);
  vec3 a = vec3(d.x > 0.0 ? W : 0.0, d.y > 0.0 ? 3.62 : 0.34, 4.6); vec3 t3 = (a - p) / d; t3 = mix(t3, vec3(1e3), step(abs(d), vec3(1e-4))); float t = min(t3.x, min(t3.y, t3.z)); vec3 q = p + d * t;
  vec3 muro = mix(mix(vec3(0.72, 0.5, 0.3), vec3(0.42, 0.55, 0.55), step(0.5, h2)), vec3(0.8, 0.72, 0.58), step(0.72, h3)); vec3 c;
  if (t == t3.y) c = d.y > 0.0 ? vec3(0.62) + 2.6 * luz * step(abs(q.x - W * 0.5), 0.9) * step(abs(fract(q.z * 0.5) - 0.5), 0.14) : vec3(0.3, 0.17, 0.09) * (0.8 + 0.3 * step(0.5, fract(q.x * 2.0)));
  else if (t == t3.z) { c = muro; vec2 k = q.xy - vec2(W * (0.3 + 0.4 * h3), 2.1); if (max(abs(k.x) - 0.55, abs(k.y) - 0.4) < 0.0) c = mix(vec3(0.75, 0.2, 0.08), vec3(0.06, 0.3, 0.42), h1); if (q.y < 1.9 && abs(q.x - W * h2) < 0.6) c = vec3(0.2, 0.12, 0.08) + 0.5 * step(0.62, hz(floor(vec2(q.x * 9.0, q.y * 2.6)))) * vec3(hz(floor(q.xy * 9.0)), 0.4, 0.3); }
  else c = muro * 0.72;
  c *= 0.42 + 0.3 * smoothstep(0.3, 3.0, q.y) + 0.35 * exp(-q.z * 0.8);
  // los muebles y quien anda ahí, de pie a metro y medio del vidrio
  float tm = 1.5 / d.z; vec2 m = p.xy + d.xy * tm; if (tm < t) { float mx = W * (0.3 + 0.4 * h2); if (m.y < 1.1 && abs(m.x - mx) < 0.85 && (m.y > 1.0 || abs(abs(m.x - mx) - 0.8) < 0.05)) c = vec3(0.5, 0.33, 0.18); if (max(abs(m.x - mx - 0.3) - 0.3, abs(m.y - 1.4) - 0.19) < 0.0) c = mix(vec3(0.06), vec3(0.35, 0.75, 1.1), luz); if (h3 > 0.45) { vec2 g = m - vec2(mx - 0.62 + 0.25 * h1, 0.34); float cu = length((g - vec2(0.0, 0.95)) / vec2(0.25, 0.56)); if (g.y < 0.75 && g.y > 0.0 && abs(g.x) < 0.17) c = vec3(0.05, 0.06, 0.1); if (cu < 1.0) c = mix(vec3(0.85, 0.2, 0.08), vec3(0.1, 0.3, 0.7), step(0.5, h1)); if (length(g - vec2(0.0, 1.66)) < 0.2) c = mix(vec3(0.62, 0.36, 0.2), vec3(0.2, 0.1, 0.06), h2); if (length(g - vec2(0.0, 1.76)) < 0.2 && g.y > 1.72) c = vec3(0.04, 0.03, 0.03); } }
  c *= mix(vec3(0.34, 0.38, 0.45), mix(vec3(1.0, 0.82, 0.58), vec3(1.5, 0.98, 0.52), uNoche), luz);
  // las cortinas, a medio bajar
  float ba = hz(id + 21.0); if (ba > 0.52 && p.y > mix(3.4, 1.5, fract(ba * 7.0))) c = mix(vec3(0.78, 0.7, 0.58), vec3(0.7, 0.36, 0.2), step(0.86, ba)) * (0.5 + 0.2 * step(0.5, fract(p.y * 5.0))) * (0.75 + 0.5 * luz);
  return c; }
vec3 espejea(vec3 d, vec3 n, vec2 hoja) {
  vec3 m = normalize(n + 0.022 * (vec3(hz(hoja), hz(hoja + 5.0), hz(hoja + 9.0)) - 0.5)); vec3 r = reflect(d, m); float y = max(r.y, 0.0);
  vec3 c = mix(uHoriz * vec3(0.72, 0.88, 1.12), uCenit * 1.15, smoothstep(0.0, 0.42, y)); vec2 u = r.xz / (y + 0.25) * 0.2; float nu = texture2D(uRuido, u).r * 0.65 + texture2D(uRuido, u * 2.9).r * 0.35; c = mix(c, vec3(1.0, 0.95, 0.88) * mix(1.0, 0.12, uNoche), smoothstep(0.5, 0.66, nu) * 0.85);
  float az = atan(r.x, r.z) * 9.0; float al = 0.05 + 0.2 * hz(vec2(floor(az), 2.0)) * step(0.25, hz(vec2(floor(az), 4.0))); if (r.y < al) { float ve = step(0.4, fract(az * 5.0)) * step(0.45, fract(r.y * 46.0)); c = mix(mix(vec3(0.46, 0.32, 0.22), vec3(0.34, 0.33, 0.34), hz(vec2(floor(az), 7.0))), vec3(0.1, 0.13, 0.17), ve) * mix(1.0, 0.2, uNoche); }
  return c; }`;
const PIEZA = "vec4 grano = texture2D(uRuido, vec2(vSuyo.x + vSuyo.z * 0.7, vSuyo.y + vSuyo.z * 0.3) * 0.11 + vAz);\ndiffuseColor.rgb *= vTinte * (0.9 + 0.2 * mix(grano.r, grano.g, 0.4));\nif (vAz < -0.5 && vP.y > 9.5) diffuseColor.rgb = vec3(0.13, 0.15, 0.19);";

export type Clase = "concreto" | "estrato" | "espejo" | "fachada" | "humo" | "pieza" | "gente" | "casa" | "vidrio" | "lleno" | "halo" | "luz" | "tierra" | "asfalto" | "losa" | "cultivo" | "mar";
export function material(clase: Clase = "pieza"): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, COMUN);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec3 color; attribute vec4 aP; attribute vec3 iA; attribute vec3 iB; attribute vec3 iC; attribute vec4 iD; attribute vec3 iF;
varying vec3 vTinte; varying vec4 vP; varying vec3 vSuyo; varying float vAz; varying float vNivel;varying vec3 vCara;${clase === "fachada" ? "varying vec3 vHacia;" : ""}${clase === "gente" ? PASO : ""}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>${clase === "gente" ? "\nobjectNormal.yz = paso(objectNormal.yz, position, iF, 0.0);" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>${clase === "gente" ? "\ntransformed.yz = paso(transformed.yz, position, iF, 1.0);" : ""}
vNivel = iF.x; vP = aP; vCara = ${clase === "fachada" ? "objectNormal" : "mat3(instanceMatrix) * objectNormal"};${clase === "fachada" ? " vHacia = position - (inverse(instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;" : ""} vSuyo = ${SUELOS[clase] || clase === "casa" ? "(instanceMatrix * vec4(position, 1.0)).xyz" : "position"}; vAz = iD.w;
vTinte = color * (aP.x < 0.5 ? vec3(1.0) : aP.x < 1.5 ? iA : aP.x < 2.5 ? iB : aP.x < 3.5 ? iC : iD.rgb);`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
uniform sampler2D uRuido; uniform float uNoche, uT; varying vec3 vTinte; varying vec4 vP; varying vec3 vSuyo; varying float vAz; varying float vNivel;${clase === "casa" ? CALOR : ""}${clase === "fachada" ? FACHADA : SUELOS[clase] ? "varying vec3 vCara;" : ""}`)
      .replace("#include <color_fragment>", `
${clase === "lleno" ? "if (vSuyo.y > vNivel) discard;\n" : ""}${SUELOS[clase] ?? PIEZA}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vP.z + (grano.a - 0.5) * 0.16, 0.05, 1.0);")
      .replace("#include <metalnessmap_fragment>", clase === "espejo" ? "float metalnessFactor = 0.0;" : "float metalnessFactor = vP.w;")
      .replace("#include <emissivemap_fragment>", `
// vAz: -1, apagado del todo; de 2 a 3, todo encendido.
if (vAz < -0.5) {}
${clase === "fachada" ? "else if (vP.y > 30.0) { vec3 hd = normalize(vHacia); vec3 hn = normalize(vCara); float fr = pow(1.0 - min(1.0, abs(dot(hd, hn))), 4.0); diffuseColor.rgb *= 0.1; totalEmissiveRadiance += mix(cuarto(vSuyo, hd, hn, floor(vAz * 99.0 + 0.5)) * mix(0.62, 1.15, uNoche), espejea(hd, hn, floor(vSuyo.xy * vec2(0.47, 0.3) + vSuyo.z)) * mix(0.95, 0.4, uNoche), clamp(0.34 + 0.66 * fr, 0.0, 0.92)); }" : ""}
else if (vP.y > 19.5) { float cara = abs(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += mix(vTinte, vec3(1.0, 0.74, 0.36), cara * cara) * (vP.y - 20.0) * mix(0.22, 1.0, pow(cara, 2.2)); } // el vidrio de un foco prendido: blanco por dentro y ámbar en la orilla
else if (vP.y > 9.5) totalEmissiveRadiance += vTinte * (vP.y - 10.0) * mix(0.4, 1.0, uNoche);
else if (vP.y > 0.0) { float id = floor(vP.y * 1000.0 + 0.5); vec3 q = mod(id, 100.0) < 0.5 ? floor(vSuyo * 0.62 + 0.31) : vec3(id, 0.0, 0.0); float h = fract(sin(dot(q, vec3(12.98, 78.23, 37.7)) + vAz * 91.7) * 43758.5);
  float enc = vP.y > 1.5 || vAz > 1.5 ? 1.0 : smoothstep(0.0, 0.08, uNoche * 0.66 - h); totalEmissiveRadiance += (vP.y > 1.5 ? vTinte : mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.6, 0.24), fract(h * 7.0))) * enc * vP.y * mix(0.8, 1.0, uNoche) * 1.25; }`);
    if (clase === "casa") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "if (vSuyo.x < uBarre) outgoingLight = calor(vSuyo, outgoingLight, vAz);\n#include <opaque_fragment>");
    if (clase === "vidrio") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float borde = 1.0 - abs(dot(normal, normalize(vViewPosition))); diffuseColor.a = vP.y > 0.0 ? 1.0 : 0.1 + 0.6 * borde * borde * borde + min(0.5, dot(reflectedLight.directSpecular, vec3(0.5)));\n#include <opaque_fragment>");
    if (clase === "humo") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float cuerpo = abs(dot(normal, normalize(vViewPosition))); diffuseColor.a = smoothstep(0.12, 1.0, cuerpo) * (0.3 + 0.55 * grano.r) * clamp(vAz, 0.0, 1.0);\n#include <opaque_fragment>");
    if (clase === "espejo") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float roce = 1.0 - abs(dot(normal, normalize(vViewPosition))); diffuseColor.a = 1.0 - vP.w * mix(0.5, 1.0, roce * roce);\n#include <opaque_fragment>");
    if (clase === "halo") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float lz = max(0.0, 1.0 - length(vSuyo.xy) * 2.0); gl_FragColor = vec4(vTinte * lz * lz * lz * vAz, 1.0);").replace("#include <fog_fragment>", "");
    if (clase === "luz") s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", "float lz = max(0.0, 1.0 - length(vSuyo.xz) * 2.0); gl_FragColor = vec4(vTinte * lz * lz * uNoche * 0.5, 1.0);").replace("#include <fog_fragment>", "");
  };
  // El charco de luz de un farol en el suelo: solo se ve de noche.
  if (clase === "luz" || clase === "halo") { m.transparent = true; m.depthWrite = false; m.blending = THREE.AdditiveBlending; }
  if (clase === "vidrio") { m.transparent = true; m.depthWrite = false; m.side = THREE.FrontSide; }
  if (clase === "espejo" || clase === "humo") m.transparent = true;
  if (clase === "humo") { m.depthWrite = false; m.side = THREE.FrontSide; }
  m.customProgramCacheKey = () => clase;
  return m;
}

/** Un modelo y desde cuántos píxeles por metro se usa. El primero es el más fino. */
export type Nivel = { geo: THREE.BufferGeometry; desde: number };
export type Vista = "toma" | "reflejo" | "sombra";
const TINTES = [["iA", 3], ["iB", 3], ["iC", 3], ["iD", 4], ["iF", 3]] as const;

/** Lo que mira una vista: su encuadre, desde dónde y cuántos píxeles da a un metro que esté a un metro. */
export class Ojo {
  f = new THREE.Frustum(); p = new THREE.Vector3(); ppm = 0; plana = false;
  mira(c: THREE.Camera, ppm: number, plana = false) { this.f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); this.p.setFromMatrixPosition(c.matrixWorld); this.ppm = ppm; this.plana = plana; return this; }
}

/**
 * Muchos ejemplares de una pieza, cada uno con sus colores. Guarda la lista entera y, para cada vista (la toma, el
 * reflejo y la sombra), dibuja solo los que caen en su encuadre, con el modelo que pide su tamaño y de cerca a lejos.
 */
export class Grupo {
  raiz = new THREE.Group(); cuantos = 0; /** No echa sombra ahora: unas letras sobre otras. */ muda = false; matrices: Float32Array; tintes: Record<string, Float32Array> = {};
  private mallas: Record<Vista, THREE.InstancedMesh[]> = { toma: [], reflejo: [], sombra: [] }; private centro = new THREE.Vector3(); private radio = 1; private e = new THREE.Sphere();
  constructor(public niveles: Nivel[], mat: THREE.Material, public max: number, public sombra: THREE.BufferGeometry | null, orden = 0) {
    this.matrices = new Float32Array(max * 16); for (const [k, n] of TINTES) this.tintes[k] = new Float32Array(max * n).fill(k === "iF" ? 0 : 1);
    niveles[0].geo.computeBoundingSphere(); this.centro.copy(niveles[0].geo.boundingSphere!.center); this.radio = niveles[0].geo.boundingSphere!.radius;
    const malla = (g: THREE.BufferGeometry, v: Vista) => {
      const geo = new THREE.BufferGeometry(); geo.setIndex(g.index); for (const [k, a] of Object.entries(g.attributes)) geo.setAttribute(k, a);
      for (const [k, n] of TINTES) geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.InstancedMesh(geo, mat, max); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = v === "sombra"; m.count = 0; m.renderOrder = orden; m.visible = false; this.raiz.add(m); this.mallas[v].push(m); return m;
    };
    for (const v of ["toma", "reflejo"] as const) for (const n of niveles) malla(n.geo, v);
    if (sombra) { // solo existe en el mapa de sombras: al pintar, no hay ninguno
      const m = malla(sombra, "sombra"); let n = 0; m.onBeforeShadow = () => { m.count = n; }; m.onAfterShadow = () => { m.count = 0; }; m.userData.pon = (k: number) => { n = k; };
    }
  }
  pinta(i: number, a?: string, b?: string, c?: string, d?: string, s = azar(i, 3)) {
    for (const [k, x] of [["iA", a], ["iB", b], ["iC", c], ["iD", d]] as const) if (x) { const q = tinte(x); this.tintes[k].set(q, i * (k === "iD" ? 4 : 3)); }
    this.tintes.iD[i * 4 + 3] = s;
  }
  /** Los pasos que lleva quien camina, lo que abre la zancada y lo que mueve los brazos. */
  camina(i: number, pasos: number, zancada: number, brazos: number) { this.tintes.iF.set([pasos, zancada, brazos], i * 3); }
  vacia() { this.matrices.fill(0); this.cuantos = 0; }
  pon(i: number, m: THREE.Matrix4) { m.toArray(this.matrices, i * 16); this.cuantos = Math.max(this.cuantos, i + 1); }
  apaga(v: Vista) { for (const m of this.mallas[v]) m.visible = false; }
  /** Reparte para esa vista los que se ven, cada uno a su modelo. */
  reparte(v: Vista, o: Ojo) {
    const ms = this.mallas[v]; if (!ms.length) return; const M = this.matrices; const van: [number, number][][] = ms.map(() => []);
    for (let i = 0; i < (v === "sombra" && this.muda ? 0 : this.cuantos); i++) {
      const k = i * 16; const s = Math.sqrt(Math.max(M[k] ** 2 + M[k + 1] ** 2 + M[k + 2] ** 2, M[k + 4] ** 2 + M[k + 5] ** 2 + M[k + 6] ** 2, M[k + 8] ** 2 + M[k + 9] ** 2 + M[k + 10] ** 2)); if (s < 1e-4) continue;
      const { x, y, z } = this.centro; this.e.center.set(M[k] * x + M[k + 4] * y + M[k + 8] * z + M[k + 12], M[k + 1] * x + M[k + 5] * y + M[k + 9] * z + M[k + 13], M[k + 2] * x + M[k + 6] * y + M[k + 10] * z + M[k + 14]); this.e.radius = this.radio * s;
      if (!o.f.intersectsSphere(this.e)) continue; const d = Math.max(0.5, this.e.center.distanceTo(o.p) - (this.cuantos > 1 ? 0 : this.e.radius)); let n = 0;
      if (v !== "sombra") { const q = o.ppm / d; while (n < ms.length - 1 && q < this.niveles[n].desde) n++; }
      van[n].push([d, i]);
    }
    ms.forEach((m, n) => {
      const l = van[n]; m.visible = l.length > 0; if (!l.length) return; if (v === "toma") l.sort((a, b) => a[0] - b[0]);
      const at = m.geometry.attributes; const im = m.instanceMatrix.array as Float32Array; l.forEach(([, i], j) => { for (let q = 0; q < 16; q++) im[j * 16 + q] = M[i * 16 + q]; });
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, l.length * 16); m.instanceMatrix.needsUpdate = true;
      if (v !== "sombra") for (const [k, t] of TINTES) { const a = at[k] as THREE.InstancedBufferAttribute; const [de, en] = [this.tintes[k], a.array as Float32Array]; l.forEach(([, i], j) => { for (let q = 0; q < t; q++) en[j * t + q] = de[i * t + q]; }); a.clearUpdateRanges(); a.addUpdateRange(0, l.length * t); a.needsUpdate = true; }
      if (v === "sombra") m.userData.pon(l.length); else m.count = l.length;
    });
  }
}
const TINTADOS = new Map<string, number[]>();
const tinte = (c: string) => { let q = TINTADOS.get(c); if (!q) { const x = lin(c); TINTADOS.set(c, (q = [x.r, x.g, x.b])); } return q; };
export const NADA = new THREE.Matrix4().makeScale(0, 0, 0);
const _q = new THREE.Quaternion(); const _e = new THREE.Euler();
export const mat = (x: number, y: number, z: number, ry = 0, s: number | P3 = 1, rx = 0, rz = 0) => {
  const e = typeof s === "number" ? [s, s, s] : s;
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, "YXZ")), new THREE.Vector3(...e));
};
