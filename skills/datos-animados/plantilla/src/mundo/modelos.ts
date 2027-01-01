/** La gente, los barcos, las casas y lo demás del puerto, hechos aquí. En metros; el frente mira a +z. */
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fbm, lerp, ruido, suave } from "./cuentas.ts";
import { bola, caja, cilindro, piel, Pieza, placa, tubo, type P3, type Pinta } from "./motor.ts";
import { MUELLE } from "./plan.ts";

export const TINTA = "#16130a", AMARILLO = "#ffcb3d", AZUL = "#1b2fd6", ROJO = "#c9251f", CREMA = "#fff8e4";
const V: Pinta = { c: "#ffffff", z: 1, r: 0.85 }; // camisa
const PAN: Pinta = { c: "#ffffff", z: 2, r: 0.9 };
const PIEL: Pinta = { c: "#ffffff", z: 3, r: 0.6 };
const PELO: Pinta = { c: "#ffffff", z: 4, r: 0.75 };

export type Pose = "pie" | "vestido" | "mochila" | "maleta" | "cruza" | "sentada";
/** `fino`, para verla de cerca; si no, `s` lados y `k` tramos por miembro. */
export function persona(pose: Pose, fino: boolean, [s, k] = fino ? [16, 5] : [7, 2]): THREE.BufferGeometry {
  const p = new Pieza();
  const sent = pose === "sentada"; const mujer = pose === "vestido" || pose === "cruza";
  const b = sent ? -0.46 : 0; // el tronco baja al sentarse
  const paso = pose === "mochila" ? 0.1 : pose === "maleta" ? -0.06 : 0.02;
  const tela = pose === "vestido" ? PIEL : PAN;
  for (const l of [-1, 1]) {
    const z = l * paso;
    const cad: P3 = [l * 0.08, 0.91 + b, 0];
    const pts: P3[] = sent ? [cad, [l * 0.11, 0.5, 0.2], [l * 0.12, 0.47, 0.42], [l * 0.12, 0.26, 0.47], [l * 0.12, 0.08, 0.44]] : [cad, [l * 0.095, 0.7, z * 0.5 + 0.015], [l * 0.1, 0.48, z * 0.8 + 0.02], [l * 0.105, 0.27, z - 0.015], [l * 0.105, 0.07, z - 0.02]];
    const gr = pose === "vestido" ? [0.08, 0.07, 0.05, 0.048, 0.034] : [0.1, 0.086, 0.068, 0.062, 0.058];
    p.pon(tubo(pts, gr.map((g) => [g, g * 1.08]), s, k), { ...tela, ao: (_, y) => lerp(0.72, 1, suave(0, 0.5, y)) });
    const pie = pts.at(-1)!;
    p.pon(bola(1, s, fino ? 10 : 5), { c: l * 0 ? "#fff" : pose === "vestido" ? "#e8e2d4" : "#2b2a30", r: 0.6 }, [pie[0] + l * 0.008, 0.045, pie[2] + 0.055], [0, l * 0.12, 0], [0.05, 0.05, 0.135]);
  }
  // cadera y tronco
  const T = (y: number, z = 0): P3 => [0, y + b, z];
  if (pose === "vestido") p.pon(tubo([T(0.56, 0.01), T(0.75), T(0.93), T(1.08), T(1.27), T(1.4), T(1.47)], [[0.23, 0.2], [0.195, 0.165], [0.165, 0.125], [0.122, 0.092], [0.155, 0.112], [0.158, 0.088], [0.075, 0.062]], s + 2, k), { ...V, ao: (_, y) => lerp(0.75, 1, suave(0.5, 1, y)) });
  else {
    p.pon(tubo([T(0.82), T(0.9), T(1.02)], [[0.13, 0.1], [0.168, 0.118], [0.155, 0.112]], s, k), PAN);
    const a = mujer ? 0.9 : 1;
    p.pon(tubo([T(0.875), T(1.1, 0.004), T(1.27, 0.008), T(1.385), T(1.455, -0.006), T(1.5, -0.008)], [[0.192, 0.142], [0.152 * a, 0.114], [0.182 * a, 0.124], [0.207 * a, 0.108], [0.158 * a, 0.088], [0.066, 0.06]], s + 2, k), { ...V, ao: (_, y) => lerp(0.8, 1, suave(0.9 + b, 1.15 + b, y)) });
  }
  // brazos
  for (const l of [-1, 1]) {
    const h = mujer ? 0.165 : 0.19;
    let codo: P3 = [l * (h + 0.062), 1.17, -0.02], mano: P3 = [l * (h + 0.05), 0.93, 0.05];
    if (pose === "mochila") { codo = [l * (h + 0.055), 1.16, 0.0]; mano = [l * 0.12, 1.29, 0.15]; }
    if (pose === "cruza") { codo = [l * (h + 0.05), 1.16, 0.05]; mano = [-l * 0.07, 1.17 + l * 0.03, 0.17]; }
    if (pose === "maleta" && l === 1) { codo = [h + 0.07, 1.17, -0.06]; mano = [h + 0.1, 0.94, -0.14]; }
    if (sent) { codo = [l * (h + 0.05), 1.16, 0.05]; mano = [l * 0.12, 1.02, 0.28]; }
    const H: P3 = [l * (h - 0.006), 1.372 + b, -0.006]; const C: P3 = [codo[0], codo[1] + b, codo[2]]; const M: P3 = [mano[0], mano[1] + b, mano[2]];
    const medio: P3 = [lerp(H[0], C[0], 0.62), lerp(H[1], C[1], 0.62), lerp(H[2], C[2], 0.62)];
    const larga = pose === "maleta" || pose === "cruza";
    p.pon(tubo([[H[0] - l * 0.055, H[1] + 0.03, H[2]], H, medio, ...(larga ? [C, M] : [])], larga ? [[0.03, 0.04], [0.054, 0.058], [0.05, 0.053], [0.046, 0.046], [0.036, 0.036]] : [[0.03, 0.04], [0.055, 0.058], [0.062, 0.064]], s, k), V);
    if (!larga) p.pon(tubo([H, medio, C, M], [[0.045, 0.045], [0.046, 0.046], [0.041, 0.041], [0.028, 0.03]], s, k), PIEL);
    p.pon(bola(1, fino ? 12 : 5, fino ? 8 : 4), PIEL, [M[0], M[1] - (sent || pose === "cruza" ? 0.01 : 0.045), M[2] + 0.02], [0.3, 0, 0], [0.033, 0.062, 0.045]);
  }
  // cuello, cabeza y pelo
  p.pon(tubo([T(1.44, -0.01), T(1.52, 0), T(1.6, 0.008)], [[0.075, 0.066], [0.056, 0.058], [0.055, 0.058]], s, k), { ...PIEL, ao: () => 0.86 });
  const desde = p.partes.length;
  const cab = bola(1, fino ? 28 : 9, fino ? 20 : 7);
  const cp = cab.attributes.position;
  for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); const m = y < 0 ? 1 - 0.24 * y * y - 0.06 * -y : 1; cp.setX(i, cp.getX(i) * m); cp.setZ(i, cp.getZ(i) * (y < 0 && cp.getZ(i) < 0 ? 1 + 0.16 * y : 1)); }
  cab.computeVertexNormals();
  p.pon(cab, PIEL, T(1.665, 0.012), [0, 0, 0], [0.077, 0.112, 0.093]);
  for (const l of [-1, 1]) p.pon(bola(1, 8, 6), { ...PIEL, ao: () => 0.9 }, T(1.66, 0.004).map((v, i) => (i ? v : l * 0.077)) as P3, [0, l * 0.3, 0], [0.012, 0.028, 0.019]);
  if (fino) {
    p.pon(tubo([[0, 1.69 + b, 0.098], [0, 1.665 + b, 0.112], [0, 1.647 + b, 0.115], [0, 1.638 + b, 0.1]], [[0.008, 0.006], [0.011, 0.01], [0.016, 0.012], [0.01, 0.006]], 8, 3), PIEL);
    for (const l of [-1, 1]) { p.pon(bola(1, 10, 8), { c: "#231a16", r: 0.25 }, [l * 0.029, 1.682 + b, 0.0945], [0, l * 0.25, 0], [0.0085, 0.0105, 0.006]); p.pon(bola(1, 8, 6), PELO, [l * 0.03, 1.704 + b, 0.095], [0, l * 0.3, -l * 0.12], [0.018, 0.0045, 0.007]); }
    p.pon(tubo([[-0.026, 1.623 + b, 0.0925], [0, 1.612 + b, 0.0995], [0.026, 1.623 + b, 0.0925]], [[0.002, 0.002], [0.005, 0.005], [0.002, 0.002]], 6, 4), { c: "#9c4a42", r: 0.6 });
  }
  const pelo = bola(1, fino ? 30 : 10, fino ? 22 : 8); const pp = pelo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    let [x, y, z] = [pp.getX(i), pp.getY(i), pp.getZ(i)];
    const cara = suave(0.1, 0.45, z + (0.32 - y) * 0.35 - 0.1) * (1 - suave(0.32, 0.55, y));
    const nuca = mujer ? 0 : suave(-0.2, -0.6, y);
    const m = 1 - 0.22 * Math.max(cara, nuca) + (fino ? 0.035 * (ruido(x * 7 + 9, y * 5 + z * 7 + 9) - 0.5) : 0);
    x *= m; y *= m; z *= m;
    if (mujer && y < 0 && z < 0.1) { z = Math.min(z, 0.05) * (1 + 0.1 * y); y *= 1 + (pose === "vestido" ? 1.15 : 0.35) * suave(0.1, -0.5, z); }
    pp.setXYZ(i, x, y, z);
  }
  pelo.computeVertexNormals();
  p.pon(pelo, PELO, T(1.682, -0.002), [0, 0, 0], [0.087, 0.118, 0.104]);
  const cabeza = new THREE.Matrix4().makeTranslation(0, 1.6 + b - 0.028, 0).scale(new THREE.Vector3(1.13, 1.1, 1.13)).multiply(new THREE.Matrix4().makeTranslation(0, -1.6 - b, 0));
  if (pose === "mochila") {
    p.pon(tubo([[0, 1.02, -0.19], [0, 1.1, -0.215], [0, 1.28, -0.21], [0, 1.4, -0.18], [0, 1.45, -0.15]], [[0.12, 0.05], [0.155, 0.095], [0.155, 0.095], [0.13, 0.075], [0.06, 0.03]], s, k), { c: "#d88a1f", r: 0.85 });
    p.pon(tubo([[0, 1.08, -0.3], [0, 1.13, -0.31], [0, 1.22, -0.305], [0, 1.25, -0.29]], [[0.08, 0.02], [0.105, 0.035], [0.105, 0.035], [0.08, 0.02]], s, k), { c: "#a8620f", r: 0.85 });
    for (const l of [-1, 1]) p.pon(tubo([[l * 0.12, 1.4, -0.14], [l * 0.125, 1.485, -0.03], [l * 0.125, 1.41, 0.105], [l * 0.125, 1.24, 0.135], [l * 0.15, 1.1, 0.02], [l * 0.13, 1.08, -0.14]], Array(6).fill([0.021, 0.009]), 6, k), { c: "#7a4710", r: 0.8 });
  }
  if (pose === "maleta") {
    p.pon(caja(0.24, 0.52, 0.36, 0.05), { c: AZUL, r: 0.35 }, [0.32, 0.36, -0.2]);
    for (const y of [0.2, 0.3, 0.42, 0.52]) p.pon(caja(0.252, 0.012, 0.372, 0.004), { c: "#101c80", r: 0.4 }, [0.32, y, -0.2]);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.pon(cilindro(0.035, 0.035, 0.03, 8), { c: "#222", r: 0.5 }, [0.32 + x * 0.08, 0.05, -0.2 + z * 0.13], [0, 0, Math.PI / 2]);
    for (const z of [-0.26, -0.12]) p.pon(cilindro(0.008, 0.008, 0.32, 6), { c: "#c4c8cc", r: 0.25, m: 0.9 }, [0.3, 0.76, z]);
    p.pon(caja(0.03, 0.03, 0.18, 0.01), { c: "#222", r: 0.5 }, [0.3, 0.92, -0.19]);
    // sombrero de paja
    p.pon(cilindro(0.165, 0.16, 0.012, s + 6), { c: "#e2bf7e", r: 0.95 }, [0, 1.735, 0], [-0.06, 0, 0]);
    p.pon(tubo([[0, 1.73, 0], [0, 1.8, 0], [0, 1.835, 0]], [[0.098, 0.112], [0.09, 0.103], [0.066, 0.08]], s, k), { c: "#e2bf7e", r: 0.95 });
    p.pon(tubo([[0, 1.738, 0], [0, 1.765, 0]], [[0.101, 0.115], [0.098, 0.112]], s, 1), { c: ROJO, r: 0.8 });
  }
  // la cabeza, con su sombrero, baja a su sitio
  p.partes.forEach((g, k) => { if (k >= desde && g.boundingBox === null) { g.computeBoundingBox(); if (g.boundingBox!.min.y > 1.38 + b) g.applyMatrix4(cabeza); } });
  if (sent) p.pon(tubo([T(0.98), T(1.15, 0.004), T(1.33), T(1.42)], [[0.18, 0.14], [0.19, 0.148], [0.2, 0.145], [0.15, 0.11]], s, 1), { c: "#f2600c", r: 0.8 });
  return p.junta();
}

/** Un casco: cada costado, de la quilla a la borda, por estaciones de popa (z -) a proa (z +). */
function casco(L: number, B: number, _y0: number, y1: (t: number) => number, forma: (t: number) => number, quilla: (t: number) => number, abre: number, desde: number, hasta: number, est: number, fil: number) {
  const an: P3[][] = [];
  for (let i = 0; i <= est; i++) {
    const t = i / est; const lado: P3[] = [];
    for (let j = 0; j <= fil; j++) {
      const v = lerp(desde, hasta, j / fil); // 0 en la quilla, 1 en la borda
      const y = lerp(quilla(t), y1(t), v);
      const w = (B / 2) * forma(t) * (1 - abre + abre * v ** 0.55) * (v < 0.001 ? 0.02 : 1);
      const zz = (t - 0.5) * L + (t > 0.7 ? ((t - 0.7) / 0.3) ** 2 * (v - 0.4) * L * 0.075 : 0);
      lado.push([w, y, zz]);
    }
    an.push([...lado, ...lado.map(([x, y, z]) => [-x, y, z] as P3).reverse()]);
  }
  return piel(an, true, true, 0.9);
}

export function lancha(): THREE.BufferGeometry {
  const p = new Pieza(); const [L, B] = [6.6, 2.35];
  const forma = (t: number) => (t < 0.55 ? lerp(0.9, 1, suave(0, 0.5, t)) : Math.max(0.015, Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2.3))));
  const borda = (t: number) => 0.66 + 0.34 * t ** 2.2; const quilla = (t: number) => -0.42 + 0.72 * Math.max(0, t - 0.6) ** 1.5 * 2.2;
  p.pon(casco(L, B, 0, borda, forma, quilla, 0.42, 0, 0.56, 24, 5), { c: CREMA, r: 0.35 });
  p.pon(casco(L, B, 0, borda, forma, quilla, 0.42, 0.56, 0.86, 24, 2), { c: "#ffffff", z: 1, r: 0.28 });
  p.pon(casco(L, B, 0, borda, forma, quilla, 0.42, 0.86, 1, 24, 1), { c: CREMA, r: 0.35 });
  // borda, piso hundido (oscuro hacia los lados) y bancos
  const cont = (k: number, t0: number, t1: number, y: (t: number) => number, n = 26): P3[] => { const d: P3[] = []; for (let i = 0; i <= n; i++) { const t = lerp(t0, t1, i / n); d.push([(B / 2) * forma(t) * k, y(t), (t - 0.5) * L + (t > 0.7 ? ((t - 0.7) / 0.3) ** 2 * 0.6 * L * 0.075 : 0)]); } return [...d, ...d.map(([x, a, z]) => [-x, a, z] as P3).reverse()]; };
  const aro = (a: P3[], b: P3[]) => piel([a, b], true, false);
  const [fu, de] = [cont(1.02, 0, 1, (t) => borda(t) + 0.03), cont(0.84, 0.04, 0.93, (t) => borda(t) + 0.05)];
  p.pon(piel([cont(1.01, 0, 1, (t) => borda(t) - 0.05), fu, de, cont(0.8, 0.045, 0.925, (t) => borda(t) - 0.02)], true, false), { c: "#ffffff", z: 1, r: 0.35 });
  const [ar, ab] = [cont(0.81, 0.045, 0.925, (t) => borda(t)), cont(0.74, 0.05, 0.9, () => 0.16)];
  p.pon(aro(ar, ab), { c: "#e9e2cf", r: 0.7, ao: (_, y) => lerp(0.45, 0.95, suave(0.1, 0.8, y)) });
  p.pon(piel([ab, ab.map(([x, y, z]) => [x * 0.05, y, z] as P3)], true, false), { c: "#ffffff", z: 2, r: 0.8, ao: (x) => lerp(0.5, 0.85, 1 - Math.abs(x)) });
  for (const z of [-1.75, -0.6]) p.pon(placa(1.8, 0.5, 0.1, 0.08, 0.03), { c: "#b06f35", r: 0.55 }, [0, 0.42, z]);
  p.pon(placa(1.7, 1.25, 0.09, 0.3, 0.03), { c: "#ffffff", z: 1, r: 0.35 }, [0, 0.74, 1.72]);
  // consola, parabrisas y timón
  p.pon(caja(0.75, 0.62, 0.42, 0.08), { c: "#ffffff", z: 1, r: 0.35 }, [0.42, 0.46, 0.86]);
  p.pon(placa(1.75, 0.035, 0.42, 0.02, 0.01), { c: "#9fd0e0", r: 0.06, m: 0.3 }, [0, 0.78, 1.12], [-0.5, 0, 0]);
  p.pon(new THREE.TorusGeometry(0.16, 0.02, 6, 16), { c: "#222", r: 0.4 }, [0.42, 0.88, 0.62], [-0.5, 0, 0]);
  // motor
  p.pon(caja(0.44, 0.56, 0.5, 0.12), { c: "#20242c", r: 0.3 }, [0, 0.95, -3.42]);
  p.pon(caja(0.445, 0.07, 0.505, 0.03), { c: AMARILLO, r: 0.4 }, [0, 0.86, -3.42]);
  p.pon(caja(0.2, 0.9, 0.26, 0.06), { c: "#20242c", r: 0.4 }, [0, 0.3, -3.42]);
  // farol de proa: se enciende al caer la tarde
  p.pon(cilindro(0.03, 0.03, 0.5, 6), { c: "#cfd3d6", r: 0.3, m: 0.8 }, [0, 1.02, 2.35]);
  p.pon(bola(0.1, 10, 8), { c: "#ffd98a", emi: 5, r: 0.4 }, [0, 1.32, 2.35]);
  return p.junta();
}
/** Dónde van los cinco de cada lancha. */
export const PUESTOS: [number, number, number][] = [[-0.45, -1.75, 0.15], [0.45, -1.75, -0.1], [-0.45, -0.6, 0.05], [0.42, -0.6, 0], [-0.42, 0.55, 0.1]];

export const FERRY = { L: 64, B: 14, techo: 11.1 };
export function ferry(): THREE.BufferGeometry {
  const p = new Pieza(); const { L, B } = FERRY;
  const forma = (t: number) => (t < 0.62 ? lerp(0.86, 1, suave(0, 0.22, t)) : Math.max(0.02, (1 - ((t - 0.62) / 0.38) ** 2.4) ** 0.62));
  const borda = (t: number) => 5 + 1.7 * suave(0.72, 1, t); const quilla = (t: number) => -2 + 0.6 * suave(0.9, 1, t);
  const v = (y: number) => (y + 2) / 7;
  const banda = (a: number, b: number, c: string, n: number, r = 0.32) => p.pon(casco(L, B, 0, borda, forma, quilla, 0.12, a, b, 56, n), { c, r });
  banda(0, v(0.35), "#7a1d18", 3, 0.6); banda(v(0.35), v(0.6), CREMA, 1); banda(v(0.6), v(3.3), AZUL, 3); banda(v(3.3), v(3.75), AMARILLO, 1); banda(v(3.75), 1, "#f7f4ea", 2);
  const cont = (k: number, y: (t: number) => number): P3[] => { const d: P3[] = []; for (let i = 0; i <= 50; i++) { const t = i / 50; d.push([(B / 2) * forma(t) * k, y(t), (t - 0.5) * L + (t > 0.7 ? ((t - 0.7) / 0.3) ** 2 * 0.6 * L * 0.075 : 0)]); } return [...d, ...d.map(([x, a, z]) => [-x, a, z] as P3).reverse()]; };
  const cub = cont(0.985, (t) => borda(t) - 0.9);
  p.pon(piel([cont(0.99, borda), cub], true, false), { c: "#e6e1d2", r: 0.7, ao: () => 0.8 });
  p.pon(piel([cub, cub.map(([x, y, z]) => [x * 0.03, y, z] as P3)], true, false), { c: "#4f7f74", r: 0.8 });
  p.pon(piel([cont(1.012, (t) => borda(t) - 0.12), cont(1.012, (t) => borda(t) + 0.1), cont(0.965, (t) => borda(t) + 0.1), cont(0.965, (t) => borda(t) - 0.12)], true, false, 0.5), { c: "#b06f35", r: 0.5 });
  // ojos de buey en el casco
  for (const l of [-1, 1]) for (let z = -24; z <= 14; z += 2.4) { p.pon(cilindro(0.36, 0.36, 0.16, 16), { c: CREMA, r: 0.4 }, [l * 6.95, 2.2, z], [0, 0, Math.PI / 2]); p.pon(cilindro(0.26, 0.26, 0.2, 16), { c: "#1a2733", emi: 1, r: 0.08, m: 0.4 }, [l * 6.96, 2.2, z], [0, 0, Math.PI / 2]); }
  // cubiertas, con sus ventanas
  const VID: Pinta = { c: "#1d3442", emi: 1.2, r: 0.06, m: 0.45 };
  const piso = (y: number, h: number, w: number, z0: number, z1: number, cada: number, alto: number, r = 2.6) => {
    const [l, c] = [z1 - z0, (z0 + z1) / 2];
    p.pon(placa(w, l, h, r, 0.08, 8), { c: "#f7f4ea", r: 0.5, ao: (_, yy) => lerp(0.8, 1, suave(y, y + 0.7, yy)) }, [0, y, c]);
    p.pon(placa(w + 1.1, l + 1.4, 0.22, r + 0.3, 0.07, 8), { c: "#f3ead2", r: 0.5 }, [0, y + h, c]);
    for (const s of [-1, 1]) for (let z = z0 + r + 0.3; z <= z1 - r - 0.2; z += cada) {
      p.pon(placa(cada * 0.72, 0.12, alto + 0.16, 0.05, 0.03), { c: CREMA, r: 0.4 }, [s * (w / 2), y + h * 0.36 - 0.08, z], [0, Math.PI / 2, 0]);
      p.pon(placa(cada * 0.64, 0.2, alto, 0.05, 0.03), VID, [s * (w / 2), y + h * 0.36, z], [0, Math.PI / 2, 0]);
    }
    for (const [zz] of [[z0], [z1]]) for (let x = -w / 2 + r + 0.4; x <= w / 2 - r - 0.2; x += 1.5) p.pon(placa(1.05, 0.2, alto, 0.05, 0.03), VID, [x, y + h * 0.36, zz]);
  };
  piso(4.6, 3, 12.2, -27, 19, 1.9, 1.15); piso(7.8, 2.8, 11.8, -26, 14.5, 1.9, 1.1);
  p.pon(placa(12.6, 41, 0.12, 2.6, 0.03, 8), { c: "#c58f56", r: 0.8 }, [0, 10.82, -5.8]); // la terraza, de madera
  // barandas
  const baranda = (w: number, z0: number, z1: number, y: number) => {
    const rec = (h: number): P3[] => [[-w / 2, y + h, z1], [-w / 2, y + h, z0], [w / 2, y + h, z0], [w / 2, y + h, z1]];
    for (const h of [0.4, 0.75, 1.1]) { const q = rec(h); for (let i = 0; i < 3; i++) { const [a, b] = [q[i], q[i + 1]]; const largo = Math.hypot(a[0] - b[0], a[2] - b[2]); p.pon(cilindro(h > 1 ? 0.055 : 0.028, h > 1 ? 0.055 : 0.028, largo, 6), { c: h > 1 ? "#b06f35" : CREMA, r: 0.5 }, [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], i === 1 ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0]); } }
    for (let z = z0; z <= z1; z += 1.6) for (const s of [-1, 1]) p.pon(cilindro(0.035, 0.035, 1.1, 5), { c: CREMA, r: 0.5 }, [(s * w) / 2, y + 0.55, z]);
    for (let x = -w / 2; x <= w / 2; x += 1.6) p.pon(cilindro(0.035, 0.035, 1.1, 5), { c: CREMA, r: 0.5 }, [x, y + 0.55, z0]);
  };
  baranda(12.5, -26.4, 9, 10.9);
  // puente de mando
  p.pon(placa(9.4, 5, 2.7, 1, 0.1, 6), { c: "#f7f4ea", r: 0.45 }, [0, 10.9, 11.6]);
  p.pon(placa(9.7, 5.3, 1.05, 1.1, 0.04, 6), { ...VID, emi: 0.9 }, [0, 12.05, 11.6]);
  for (let x = -3.6; x <= 3.7; x += 1.45) for (const z of [8.95, 14.25]) p.pon(caja(0.12, 1.05, 0.1, 0.02), { c: CREMA }, [x, 12.58, z]);
  p.pon(placa(10.8, 6.4, 0.24, 1.3, 0.08, 6), { c: "#f3ead2", r: 0.5 }, [0, 13.6, 11.6]);
  for (const s of [-1, 1]) p.pon(caja(2.2, 1.1, 1.8, 0.1), { c: "#f7f4ea", r: 0.5 }, [s * 5.5, 11.45, 12.6]);
  // chimenea
  const chi = (y0: number, y1: number, c: string, k = 1) => p.pon(piel([y0, y1].map((y) => [...Array(28).keys()].map((q) => { const w = (q / 28) * Math.PI * 2; return [Math.cos(w) * 1.35 * k, y, -20.6 - (y - 11) * 0.22 + Math.sin(w) * 2.3 * k] as P3; }))), { c, r: 0.35 });
  chi(10.9, 14, AMARILLO); chi(14, 14.9, CREMA); chi(14.9, 16.4, AZUL); chi(16.4, 16.7, "#22242c", 1.05);
  // mástil, radar y antenas
  p.pon(cilindro(0.17, 0.09, 5.4, 10), { c: CREMA, r: 0.4 }, [0, 16.4, 11]); p.pon(caja(2.8, 0.1, 0.12, 0.03), { c: CREMA }, [0, 17.4, 11]); p.pon(caja(2, 0.28, 0.26, 0.08), { c: "#f7f4ea" }, [0, 16.2, 11.5]);
  p.pon(bola(0.17, 10, 8), { c: "#ffe6b0", emi: 6 }, [0, 19.2, 11]);
  p.pon(bola(0.62, 18, 12), { c: "#fffdf5", r: 0.35 }, [2.7, 14.5, 10.5]); p.pon(cilindro(0.25, 0.25, 0.5, 10), { c: CREMA }, [2.7, 13.95, 10.5]);
  // botes salvavidas
  for (const s of [-1, 1]) for (const z of [-15, -6.5, 2]) {
    p.pon(bola(1, 20, 12), { c: "#f2600c", r: 0.45 }, [s * 6.95, 9.7, z], [0, 0, 0], [0.8, 0.72, 2.6]); p.pon(bola(1, 20, 12), { c: CREMA, r: 0.45 }, [s * 6.95, 9.5, z], [0, 0, 0], [0.83, 0.62, 2.66]);
    for (const q of [-1.7, 1.7]) p.pon(caja(0.14, 2.1, 0.16, 0.03), { c: CREMA }, [s * 6.5, 10, z + q], [0, 0, s * -0.12]);
  }
  // cubierta de proa: cabrestantes, bitas y su baranda
  for (const s of [-1, 1]) { p.pon(cilindro(0.45, 0.45, 0.7, 14), { c: "#2f5f9c", r: 0.4 }, [s * 1.6, 4.9, 23.5]); p.pon(cilindro(0.6, 0.6, 0.12, 14), { c: "#d8d3c4" }, [s * 1.6, 5.3, 23.5]); }
  p.pon(cilindro(0.08, 0.04, 3.4, 8), { c: CREMA }, [0, 7.4, 29.5]);
  // faroles de la terraza
  for (const s of [-1, 1]) for (let z = -25; z <= 8; z += 4.1) { p.pon(cilindro(0.05, 0.05, 2.5, 6), { c: CREMA }, [s * 6.15, 12.1, z]); p.pon(bola(0.17, 10, 8), { c: "#ffd48a", emi: 6 }, [s * 6.15, 13.4, z]); }
  return p.junta();
}

const TEJA: Pinta = { c: "#ffffff", z: 2, r: 0.85 };
/** Una casa. `lejos`: las ventanas y las contraventanas, planas, y el techo liso. `bulto`: lo que da su sombra, un poco metido. */
export function casa(tipo: number, lejos = false, bulto = false): THREE.BufferGeometry {
  const p = new Pieza(); const [w, d, pisos] = [[8, 7.5, 2], [9.5, 8, 3], [10.5, 8.5, 4]][tipo]; const h = pisos * 3;
  const MURO: Pinta = { c: "#ffffff", z: 1, r: 0.9, ao: (_, y) => lerp(0.62, 1, suave(-1, 3.5, y)) };
  if (bulto) {
    p.pon(new THREE.BoxGeometry(w - 0.3, h + 8, d - 0.3), MURO, [0, h / 2 - 4.4, 0]); const [a, b, cu, alto] = tipo === 2 ? [w / 2 + 0.1, d / 2 + 0.1, w / 2, 0.1] : [w / 2 + 0.4, d / 2 + 0.4, tipo ? w / 2 - 2.4 : w / 2 + 0.4, tipo ? 2 : 2.3];
    p.pon(piel([[[-a, h - 0.15, -b], [-a, h - 0.15, b]], [[-cu, h + alto - 0.2, 0], [-cu, h + alto - 0.2, 0.01]], [[cu, h + alto - 0.2, 0], [cu, h + alto - 0.2, 0.01]], [[a, h - 0.15, -b], [a, h - 0.15, b]]] as P3[][], false, false), TEJA);
    p.pon(piel([[[-a, h - 0.15, b], [a, h - 0.15, b]], [[-cu, h + alto - 0.2, 0], [cu, h + alto - 0.2, 0]], [[-a, h - 0.15, -b], [a, h - 0.15, -b]]] as P3[][], false, false), TEJA);
    if (tipo === 2) p.pon(new THREE.BoxGeometry(3, 2.4, 2.8), MURO, [-w * 0.2, h + 1.2, -1]);
    return p.junta();
  }
  p.pon(caja(w, h + 9, d, 0.1), MURO, [0, h / 2 - 4.5, 0]);
  p.pon(caja(w + 0.12, 0.9, d + 0.12, 0.04), { c: "#b9ab97", r: 0.95 }, [0, 0.3, 0]);
  if (tipo < 2) {
    // techo a dos o a cuatro aguas, con alero y tejas marcadas
    const [a, b, alto] = [w / 2 + 0.6, d / 2 + 0.6, tipo ? 2.2 : 2.5]; const cu = tipo ? w / 2 - 2.4 : a;
    const n = lejos ? 1 : 14; const filas = lejos ? 1 : 6;
    for (const s of [-1, 1]) for (let f = 0; f < filas; f++) {
      const [t0, t1] = [f / filas, (f + 1) / filas]; const e = (t: number) => lerp(a, cu, t);
      const an: P3[][] = []; for (const [t, y] of [[t0, 0.13], [t1, 0.02], [t1, -0.2], [t0, -0.2]]) an.push([...Array(n + 1).keys()].map((k) => [lerp(-e(t), e(t), k / n), h + alto * t + y + (k % 2 ? 0.07 : 0), s * lerp(b, 0.02, t)] as P3));
      p.pon(piel(an, false, false, 0.4), { ...TEJA, ao: () => 0.86 + 0.2 * ruido(f * 3 + s, tipo * 5) });
    }
    if (tipo) for (const s of [-1, 1]) p.pon(piel([[[s * a, h + 0.12, -b], [s * a, h + 0.12, b]], [[s * cu, h + alto + 0.05, 0], [s * cu, h + alto + 0.05, 0]], [[s * a, h - 0.1, 0], [s * a, h - 0.1, 0]]] as P3[][], false, false, 0.3), TEJA);
    else for (const s of [-1, 1]) p.pon(piel([[[s * (w / 2), h - 0.1, -d / 2], [s * (w / 2), h - 0.1, d / 2]], [[s * (w / 2), h + alto - 0.25, 0], [s * (w / 2), h + alto - 0.25, 0.01]]] as P3[][], false, false), { c: "#ffffff", z: 1, r: 0.9 });
    p.pon(caja(a + cu, 0.18, 0.4, 0.06), TEJA, [0, h + alto + 0.08, 0]);
    p.pon(caja(0.8, 1.7, 0.8, 0.05), { c: "#e6d9c4" }, [w * 0.25, h + alto * 0.8, -d * 0.18]);
  } else {
    p.pon(caja(w + 0.5, 0.35, d + 0.5, 0.08), { c: "#f3ead8" }, [0, h + 0.1, 0]); p.pon(caja(w - 0.6, 0.1, d - 0.6, 0.02), { c: "#b5714e", r: 0.9 }, [0, h + 0.3, 0]);
    p.pon(caja(3.2, 2.3, 3, 0.08), { c: "#ffffff", z: 1 }, [-w * 0.2, h + 1.3, -1]); p.pon(caja(3.7, 0.2, 3.5, 0.05), TEJA, [-w * 0.2, h + 2.5, -1]);
  }
  for (let f = 0; f < pisos; f++) {
    const y = f * 3 + 1.75; const n = Math.round(w / 2.6);
    if (f) p.pon(caja(w + 0.16, 0.14, d + 0.16, 0.03), { c: "#f3ead8" }, [0, f * 3, 0]);
    for (const [eje, largo, cu] of [[0, w, n], [1, d, 2]] as const) for (const s of eje ? [-1, 1] : [1]) for (let i = 0; i < cu; i++) {
      const q = ((i + 0.5) / cu - 0.5) * largo * 0.94; const pos = (o: number, dy = 0): P3 => (eje ? [s * (w / 2 + o), y + dy, q] : [q, y + dy, s * (d / 2 + o)]); const g: P3 = [0, eje ? Math.PI / 2 : 0, 0];
      const puerta = !eje && !f && i === 1; const [vw, vh] = puerta ? [1.25, 2.2] : [1.02, 1.45]; const dy = puerta ? -0.55 : 0;
      if (lejos) { // el marco, el vidrio y las hojas, en tres láminas
        for (const l of [-1, 1]) if (!puerta) { const r = pos(0.05, dy); r[eje ? 2 : 0] += l * (vw / 2 + 0.36); p.pon(new THREE.PlaneGeometry(0.52, vh + 0.12), { c: "#ffffff", z: 3, r: 0.8 }, r, [0, eje ? s * Math.PI / 2 : 0, 0]); }
        p.pon(new THREE.PlaneGeometry(vw + 0.2, vh + 0.2), { c: "#f7efdf" }, pos(0.04, dy), [0, eje ? s * Math.PI / 2 : 0, 0]); p.pon(new THREE.PlaneGeometry(vw, vh), puerta ? { c: "#7a4a2a", r: 0.6 } : { c: "#26333c", emi: 1, r: 0.12, m: 0.3 }, pos(0.08, dy), [0, eje ? s * Math.PI / 2 : 0, 0]);
        if (!eje && f && (i + f) % 2 === 0) p.pon(caja(2, 0.14, 0.9), { c: "#efe5d2" }, pos(0.45, -0.95));
        continue;
      }
      p.pon(caja(vw + 0.3, vh + 0.3, 0.12, 0.02), { c: "#f7efdf" }, pos(0.02, dy), g);
      p.pon(caja(vw, vh, 0.12, 0.02), puerta ? { c: "#7a4a2a", r: 0.6 } : { c: "#26333c", emi: 1, r: 0.12, m: 0.3 }, pos(0.06, dy), g);
      if (!puerta) {
        p.pon(caja(0.06, vh, 0.08, 0.01), { c: "#f7efdf" }, pos(0.1), g);
        for (const l of [-1, 1]) { const r = pos(0.07); r[eje ? 2 : 0] += l * (vw / 2 + 0.36); p.pon(caja(0.52, vh + 0.12, 0.08, 0.02), { c: "#ffffff", z: 3, r: 0.8 }, r, g); }
        if (!eje && f && (i + f) % 2 === 0) { p.pon(caja(2, 0.14, 0.9, 0.03), { c: "#efe5d2" }, pos(0.45, -0.95), g); for (let x = -0.9; x <= 0.91; x += 0.2) p.pon(cilindro(0.025, 0.025, 0.85, 4), { c: "#2b2b30", r: 0.5 }, [q + x, y - 0.5, d / 2 + 0.85]); p.pon(caja(1.95, 0.06, 0.06, 0.01), { c: "#2b2b30" }, [q, y - 0.07, d / 2 + 0.85]); }
      }
    }
    if (!f && tipo) for (let k = 0; k < 6; k++) p.pon(piel([[[-w * 0.44 + k * (w * 0.88) / 6, 2.95, d / 2 + 0.05], [-w * 0.44 + (k + 1) * (w * 0.88) / 6, 2.95, d / 2 + 0.05]], [[-w * 0.44 + k * (w * 0.88) / 6, 2.35, d / 2 + 1.4], [-w * 0.44 + (k + 1) * (w * 0.88) / 6, 2.35, d / 2 + 1.4]]] as P3[][], false, false), { c: k % 2 ? CREMA : "#ffffff", z: k % 2 ? 0 : 3, r: 0.8 });
  }
  return p.junta();
}

export function iglesia(): THREE.BufferGeometry {
  const p = new Pieza(); const M: Pinta = { c: "#fbf1da", r: 0.9 };
  p.pon(caja(11, 20, 20, 0.1), M, [0, 2, 0]);
  p.pon(piel([[[-6, 11.7, 10.4], [-6, 11.7, -10.4]], [[0, 16, 10.4], [0, 16, -10.4]], [[6, 11.7, 10.4], [6, 11.7, -10.4]]] as P3[][], false, false, 0.3), { c: "#b5552f", r: 0.85 });
  p.pon(piel([[[-5.5, 11.8, 10], [5.5, 11.8, 10]], [[0, 15.8, 10], [0.01, 15.8, 10]]] as P3[][], false, false), M);
  p.pon(caja(5, 34, 5, 0.12), M, [-7, 7, 8]);
  for (const y of [12, 17.6, 23.6]) p.pon(caja(5.6, 0.45, 5.6, 0.1), { c: "#e0c896" }, [-7, y, 8]);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; p.pon(placa(1.7, 0.2, 3.4, 0.05, 0.03), { c: "#2a2a30", emi: 1.6 }, [-7 + Math.sin(a) * 2.5, 19, 8 + Math.cos(a) * 2.5], [0, a, 0]); }
  p.pon(cilindro(3.5, 0.05, 6.5, 8), { c: "#b5552f", r: 0.8 }, [-7, 27, 8]); p.pon(bola(0.35, 10, 8), { c: "#e8b93c", r: 0.3, m: 0.9 }, [-7, 30.6, 8]);
  p.pon(placa(2.6, 0.3, 5, 0.1, 0.04), { c: "#6b4023" }, [0, 0.4, 10]); p.pon(cilindro(1.5, 1.5, 0.3, 24), { c: "#31506b", emi: 1.2, r: 0.2 }, [0, 9.4, 10], [Math.PI / 2, 0, 0]);
  return p.junta();
}

export function faro(): THREE.BufferGeometry {
  const p = new Pieza(); const cu: P3[][] = [];
  for (let i = 0; i <= 5; i++) { cu.push([...Array(26).keys()].map((k) => { const a = (k / 26) * Math.PI * 2; const r = lerp(7, 4, i / 5) * (0.85 + 0.35 * ruido(k * 0.7, i * 1.3)); return [Math.cos(a) * r, lerp(-3, 2.4, i / 5), Math.sin(a) * r] as P3; })); }
  p.pon(piel(cu, true, true, 0.5), { c: "#8b8071", r: 0.95 });
  const R = (y: number) => lerp(2.6, 1.6, (y - 2) / 17);
  for (let k = 0; k < 5; k++) { const [a, b] = [2 + k * 3.4, 2 + (k + 1) * 3.4]; p.pon(cilindro(R(a), R(b), 3.4, 32), { c: k % 2 ? ROJO : CREMA, r: 0.6 }, [0, (a + b) / 2, 0]); }
  p.pon(cilindro(2.4, 2.5, 0.4, 28), { c: CREMA }, [0, 19.2, 0]);
  for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; p.pon(cilindro(0.04, 0.04, 1, 4), { c: "#333" }, [Math.cos(a) * 2.3, 19.9, Math.sin(a) * 2.3]); }
  p.pon(new THREE.TorusGeometry(2.3, 0.05, 5, 32), { c: "#333" }, [0, 20.4, 0], [Math.PI / 2, 0, 0]);
  p.pon(cilindro(1.2, 1.2, 2, 16), { c: "#ffcf80", emi: 3.5, r: 0.1 }, [0, 20.4, 0]);
  p.pon(cilindro(1.75, 0.1, 1.5, 20), { c: ROJO, r: 0.5 }, [0, 22.1, 0]); p.pon(bola(0.22, 8, 8), { c: ROJO }, [0, 23, 0]);
  return p.junta();
}

/** Un árbol de copa: racimos de hojas, más oscuros por abajo y por dentro. */
export function arbol(s: number, fino: boolean, grano = fino ? 3 : 1): THREE.BufferGeometry {
  const p = new Pieza(); const az = (k: number) => ruido(k * 7.31 + s * 13.7, s * 3.1 + k);
  if (fino) p.pon(tubo([[0, -1, 0], [0.1, 1.2, 0], [0, 3, 0.1]], [[0.3, 0.3], [0.2, 0.2], [0.13, 0.13]], 7, 2), { c: "#6d5138", r: 0.95 });
  const n = fino ? 15 : 7;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + s; const u = k / (n - 1); const r = Math.sqrt(Math.max(0, 1 - (u * 2 - 0.8) ** 2 * 0.6)) * 1.35 * (k % 3 ? 1 : 0.45);
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, grano); if (grano > 1) { g.deleteAttribute("normal"); g.deleteAttribute("uv"); g = mergeVertices(g); } const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) { const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)]; const m = 0.72 + 0.62 * fbm(x * 2.6 + k * 3 + y * 1.7 + 20, z * 2.6 + y * 2.1 + 20 + s, 3); q.setXYZ(i, x * m, y * m * 0.86, z * m); }
    g.computeVertexNormals();
    const c: P3 = [Math.cos(a) * r, 2.5 + u * 2.5, Math.sin(a) * r];
    p.pon(g, { c: "#ffffff", z: 1, r: 0.95, ao: (x, y, z) => lerp(0.32, 1.12, suave(1.4, 5.4, y)) * lerp(0.7, 1.1, suave(0.4, 2.3, Math.hypot(x, z, (y - 3.6) * 0.8))) * (0.82 + 0.4 * ruido(x * 5 + 50, y * 5 + z * 4 + 50)) }, c, [0, a, 0], 0.95 + 0.45 * az(k));
  }
  return p.junta();
}
export function palma(): THREE.BufferGeometry {
  const p = new Pieza();
  const tr: P3[] = [[0, -0.5, 0], [0.25, 2, 0], [0.55, 4.5, 0.1], [0.7, 7.2, 0.1]];
  p.pon(tubo(tr, [[0.26, 0.26], [0.19, 0.19], [0.16, 0.16], [0.14, 0.14]], 9, 5), { c: "#927556", r: 0.95 });
  for (let k = 0; k < 17; k++) {
    const a = k * 2.4; const cae = k < 6 ? 0.25 : k < 12 ? 0.75 : 1.25; const L = 3.4 - (k % 3) * 0.3; const an: P3[][] = [];
    for (let i = 0; i <= 12; i++) { const t = i / 12; const x = L * t * (1 - 0.18 * cae * t); const y = 0.9 * t * (1.2 - cae * 0.6) - cae * 2 * t * t; const w = 0.52 * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.07)) ** 0.7 * (i % 2 ? 1 : 0.62); an.push([[-w, y - w * 0.5, x], [0, y, x], [w, y - w * 0.5, x]].map(([q, r, s]) => [Math.cos(a) * q + Math.sin(a) * s + 0.7, r + 7.2, -Math.sin(a) * q + Math.cos(a) * s + 0.1] as P3)); }
    p.pon(piel(an, false, false), { c: k >= 12 ? "#6f8a35" : "#4f8f3a", r: 0.7, ao: () => 0.75 + 0.35 * ruido(k * 3.1, 4) });
  }
  for (let k = 0; k < 5; k++) p.pon(bola(0.17, 8, 6), { c: "#6b4a22" }, [0.7 + Math.cos(k * 1.26) * 0.25, 6.95, 0.1 + Math.sin(k * 1.26) * 0.25]);
  return p.junta();
}

/** El muelle, desde `z0`, donde acaba el malecón: si entrara en él, las dos tapas parpadearían. */
export function muelle(z0: number): THREE.BufferGeometry {
  const p = new Pieza(); const { x, w, z1, y } = MUELLE;
  // tablones, uno por uno
  for (let z = z0, i = 0; z < z1; z += 0.62, i++) p.pon(caja(w, 0.16, 0.585, 0.02), { c: ["#a98660", "#b8946c", "#9b7a56", "#b08d69", "#a48461"][Math.floor(ruido(i * 1.7, 3) * 5) % 5], r: 0.85, ao: () => 0.8 + 0.35 * ruido(i * 2.3, 9) }, [x, y - 0.08, z + 0.3]);
  for (const s of [-1, 1]) { p.pon(caja(0.4, 0.5, z1 - z0, 0.05), { c: "#7d5d3e", r: 0.85 }, [x + s * (w / 2 - 0.1), y - 0.35, (z0 + z1) / 2]); p.pon(caja(0.3, 0.26, z1 - z0, 0.04), { c: CREMA, r: 0.7 }, [x + s * (w / 2 - 0.2), y + 0.13, (z0 + z1) / 2]); }
  p.pon(caja(w, 0.5, 0.4, 0.05), { c: "#7d5d3e" }, [x, y - 0.35, z1]);
  for (let z = z1 - 0.6; z > z0; z -= 5) for (const s of [-1, 0, 1]) p.pon(cilindro(0.3, 0.27, 6, 12), { c: "#5f4a36", r: 0.95, ao: (_, yy) => lerp(0.45, 1, suave(-0.2, 1.4, yy)) }, [x + s * (w / 2 - 0.5), y - 3.3, z]);
  // baranda de cuerda, faroles y bitas
  for (let z = z1 - 0.4; z > z0; z -= 2.5) for (const s of [-1, 1]) {
    p.pon(cilindro(0.08, 0.07, 1.1, 8), { c: CREMA, r: 0.6 }, [x + s * (w / 2 - 0.2), y + 0.7, z]); p.pon(bola(0.1, 8, 6), { c: AMARILLO }, [x + s * (w / 2 - 0.2), y + 1.3, z]);
    if (z - 2.5 > z0) p.pon(tubo([[x + s * (w / 2 - 0.2), y + 1.12, z], [x + s * (w / 2 - 0.2), y + 0.92, z - 1.25], [x + s * (w / 2 - 0.2), y + 1.12, z - 2.5]], [[0.028, 0.028], [0.028, 0.028], [0.028, 0.028]], 6, 4), { c: "#e6d3a8", r: 0.95 });
  }
  for (let z = z1 - 1.65; z > z0; z -= 10) for (const s of [-1, 1]) farol(p, x + s * (w / 2 - 0.2), y, z, -s);
  return p.junta();
}
export function farol(p: Pieza, x: number, y: number, z: number, s: number) {
  p.pon(cilindro(0.13, 0.09, 0.7, 10), { c: "#1d2433", r: 0.45 }, [x, y + 0.35, z]);
  p.pon(tubo([[x, y, z], [x, y + 3.2, z], [x + s * 0.12, y + 4.15, z], [x + s * 0.6, y + 4.4, z], [x + s * 0.95, y + 4.15, z]], Array(5).fill([0.055, 0.055]), 8, 5), { c: "#1d2433", r: 0.45 });
  p.pon(cilindro(0.3, 0.1, 0.24, 14), { c: "#1d2433", r: 0.45 }, [x + s * 0.95, y + 4.1, z]); p.pon(bola(0.17, 12, 8), { c: "#ffd48a", emi: 6, r: 0.3 }, [x + s * 0.95, y + 3.95, z]);
}
/** El malecón: muro, paseo y faroles. */
export function malecon(z: (x: number) => number): THREE.BufferGeometry {
  const p = new Pieza();
  for (let x = -130; x < 130; x += 6) { const zz = z(x + 3); p.pon(caja(6.05, 7, 15, 0.06), { c: "#cdbb9d", r: 0.95, ao: (_, y) => lerp(0.5, 1, suave(-0.5, 1.2, y)) }, [x + 3, -1.3, zz - 6]); p.pon(caja(6.05, 0.5, 0.7, 0.06), { c: "#efe2c6" }, [x + 3, 2.35, zz + 1.3]); if (Math.abs(x + 3 - MUELLE.x) > 9 && (x / 6) % 2 === 0) farol(p, x + 3, 2.2, zz + 0.4, 0.4); }
  return p.junta();
}
