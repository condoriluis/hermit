/**
 * Quién sale en un gigante: personas que no se confunden, de edades, pieles, pelos y ropas distintas, con lo que lleva cada una (lentes,
 * barba, falda, casco de obra…). El número de quien se pone (`i`) dice quién es, y es el mismo en todo el video. El cuerpo, la cara y los
 * gestos son los de `mundo/personajes.ts`; aquí va solo lo que se les pone encima.
 */
import * as THREE from "three";
import { azar, lerp, suave } from "../mundo/cuentas.ts";
import type { Elenco } from "../mundo/elenco.ts";
import { bola, caja, cilindro, piel, Pieza, tubo, type P3, type Pinta } from "../mundo/motor.ts";
import { casco, frente, MAX, PELO, ponPersonaje, ROPA } from "../mundo/personajes.ts";
import type { Quien } from "../mundo/plan.ts";

const DOS: Pinta = { c: "#ffffff", z: 2, r: 0.84 };
const NEGRO: Pinta = { c: "#14161c", r: 0.35 };

/* ---------- los peinados, además de los cuatro de siempre ---------- */

const mecha = (p: Pieza, pts: P3[], g: number, fin = 0.35) => p.pon(tubo(pts, pts.map((_, i) => { const k = lerp(1, fin, i / (pts.length - 1)); return [g * k, g * k * 0.8] as [number, number]; }), 9, 4), PELO);
const PEINADOS: ((p: Pieza) => void)[] = [
  // 4: calvo, con pelo a los lados
  (p) => { p.pon(new THREE.SphereGeometry(1, 34, 10, Math.PI - 0.12, Math.PI + 0.24, 1.18, 0.72), PELO, [0, 0, -0.006], [0, 0, 0], [0.226, 0.236, 0.212]); for (const l of [-1, 1]) p.pon(bola(1, 12, 10), PELO, [l * 0.208, 0.035, 0.0], [0, 0, 0], [0.017, 0.05, 0.035]); },
  // 5: afro grande
  (p) => { for (let i = 0; i < 120; i++) { const a = i * 2.4; const y = 1 - (i / 119) * 1.35; const r = Math.sqrt(Math.max(0, 1 - y * y)); const z = Math.sin(a) * r; if (z > 0.3 && y < 0.5) continue; p.pon(bola(0.078, 8, 6), { ...PELO, ao: () => 0.8 + azar(i, 3) * 0.35 }, [Math.cos(a) * r * 0.285, y * 0.27 + 0.06, z * 0.25 - 0.045]); } },
  // 6: liso y largo, con raya al medio
  (p) => { casco(p, -0.1, 0.03); p.pon(tubo([[0, 0.1, -0.13], [0, -0.16, -0.16], [0, -0.44, -0.17]], [[0.2, 0.09], [0.19, 0.07], [0.15, 0.035]], 20, 5), PELO); for (const l of [-1, 1]) mecha(p, [[l * 0.02, 0.236, 0.07], [l * 0.16, 0.16, 0.115], [l * 0.222, -0.03, 0.06], [l * 0.218, -0.26, 0.055], [l * 0.19, -0.4, 0.07]], 0.046, 0.6); },
  // 7: corto a la barbilla, con fleco
  (p) => { casco(p, -0.16, 0.05); for (let i = -4; i <= 4; i++) p.pon(bola(1, 10, 8), PELO, [i * 0.038, 0.128 - Math.abs(i) * 0.005, frente(i * 0.038, 0.12) + 0.008], [0.2, i * 0.1, 0], [0.026, 0.05, 0.02]); for (const l of [-1, 1]) p.pon(bola(1, 14, 12), PELO, [l * 0.205, -0.1, 0.01], [0, 0, l * 0.06], [0.045, 0.135, 0.085]); },
  // 8: dos coletas
  (p) => { casco(p, -0.02, 0.01); for (const l of [-1, 1]) { mecha(p, [[l * 0.19, 0.1, -0.06], [l * 0.31, 0.06, -0.06], [l * 0.34, -0.1, -0.03], [l * 0.3, -0.24, 0]], 0.062, 0.3); p.pon(new THREE.TorusGeometry(0.04, 0.018, 8, 16), { c: "#ffc53a", r: 0.6 }, [l * 0.215, 0.1, -0.06], [0, Math.PI / 2, 0]); } },
  // 9: un pañuelo que envuelve la cabeza y cae al cuello
  (p) => { const g = bola(1, 34, 26); const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)]; const cara = suave(0.1, 0.5, z) * suave(0.66, 0.5, Math.hypot(x * 0.92, y * 0.8)); const k = lerp(1.16, 0.88, cara); q.setXYZ(i, x * 0.205 * k, y * 0.222 * k + 0.004, z * 0.19 * k - 0.008); } g.computeVertexNormals(); p.pon(g, PELO); p.pon(tubo([[0, -0.12, -0.03], [0, -0.22, -0.01], [0, -0.3, 0.01]], [[0.15, 0.14], [0.13, 0.12], [0.19, 0.15]], 22, 4), PELO); p.pon(tubo([[0.08, -0.2, 0.11], [0.02, -0.25, 0.15], [-0.07, -0.34, 0.15]], [[0.04, 0.03], [0.05, 0.03], [0.02, 0.012]], 10, 4), PELO); },
  // 10: de punta, corto
  (p) => { casco(p, -0.02, -0.01); for (let i = 0; i < 34; i++) { const a = i * 2.4; const r = Math.sqrt(i / 34) * 0.9; const [x, z] = [Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.16 - 0.01]; const y = 0.2 * Math.sqrt(Math.max(0, 1 - r * r)) + 0.03; p.pon(new THREE.ConeGeometry(0.036, 0.1, 7), PELO, [x * 1.12, y + 0.045, z * 1.12 + 0.02], [0.35 + z * 2, 0, -x * 3.2]); } },
  // 11: cola de caballo
  (p) => { casco(p, -0.03, 0); mecha(p, [[0, 0.14, -0.18], [0, 0.17, -0.27], [0, 0.02, -0.32], [0, -0.2, -0.27]], 0.07, 0.3); },
];

/* ---------- lo que se ponen ---------- */

/** Una tela pegada al torso, del ángulo `a` al `b` (0 al frente), de `y0` a `y1`, `sale` metros por fuera. */
const TORSO: [number, number, number][] = [[0.775, 0.166, 0.13], [0.95, 0.156, 0.122], [1.08, 0.176, 0.12], [1.165, 0.158, 0.1], [1.215, 0.075, 0.07]];
function tela(a: number, b: number, y0: number, y1: number, sale: number, n = 18): THREE.BufferGeometry {
  const an: P3[][] = [];
  for (let k = 0; k <= 10; k++) {
    const y = lerp(y0, y1, k / 10);
    let i = 0; while (i < TORSO.length - 2 && y > TORSO[i + 1][0]) i++;
    const f = suave(0, 1, (y - TORSO[i][0]) / (TORSO[i + 1][0] - TORSO[i][0]));
    const [rx, rz] = [lerp(TORSO[i][1], TORSO[i + 1][1], f) + sale, lerp(TORSO[i][2], TORSO[i + 1][2], f) + sale];
    an.push([...Array(n + 1).keys()].map((q) => { const w = lerp(a, b, q / n); return [Math.sin(w) * rx, y, Math.cos(w) * rz] as P3; }));
  }
  return piel(an, false, false);
}
/** Lo que va en el torso. */
const TRONCO: Record<string, (p: Pieza) => void> = {
  // el saco abierto: la camisa, las solapas y la corbata
  saco: (p) => { p.pon(tela(-0.5, 0.5, 0.8, 1.2, 0.01), { c: "#fbf8ef", r: 0.8 }); for (const l of [-1, 1]) p.pon(tubo([[l * 0.052, 1.212, 0.066], [l * 0.1, 1.1, 0.126], [l * 0.03, 0.92, 0.142], [l * 0.075, 0.79, 0.135]], [[0.014, 0.008], [0.034, 0.008], [0.016, 0.008], [0.02, 0.008]], 8, 5), { ...ROPA, ao: () => 0.8 }); p.pon(tubo([[0, 1.18, 0.1], [0, 1.1, 0.137], [0, 0.96, 0.143], [0, 0.9, 0.14]], [[0.014, 0.01], [0.018, 0.007], [0.028, 0.007], [0.006, 0.006]], 8, 4), { c: "#c9251f", r: 0.6 }); p.pon(tela(-3.14, 3.14, 0.72, 0.8, 0.014, 30), ROPA); },
  // el suéter abierto, con su camiseta
  sueter: (p) => { p.pon(tela(-0.42, 0.42, 0.78, 1.2, 0.01), { c: "#f3ead8", r: 0.85 }); for (const l of [-1, 1]) p.pon(tubo([[l * 0.06, 1.2, 0.072], [l * 0.082, 1.08, 0.128], [l * 0.075, 0.9, 0.132], [l * 0.08, 0.76, 0.135]], [[0.014, 0.012], [0.017, 0.011], [0.017, 0.011], [0.016, 0.011]], 8, 5), { ...ROPA, ao: () => 0.78 }); for (let i = 0; i < 4; i++) p.pon(bola(0.011, 8, 6), { c: "#f5f1e6", r: 0.4 }, [0.08, 0.82 + i * 0.09, 0.145]); },
  // rayas
  rayas: (p) => { for (let i = 0; i < 4; i++) p.pon(tela(-3.14, 3.14, 0.82 + i * 0.088, 0.858 + i * 0.088, 0.009, 30), { c: "#fbf8ef", r: 0.85 }); },
  // el chaleco de obra, con sus franjas que brillan
  chaleco: (p) => { p.pon(tela(0.16, 6.12, 0.76, 1.19, 0.014, 34), { c: "#ff7a1a", r: 0.7, emi: 10.12 }); for (const y of [0.84, 0.98]) p.pon(tela(0.16, 6.12, y, y + 0.045, 0.018, 34), { c: "#f2f5c8", r: 0.3, emi: 10.3 }); for (const l of [-1, 1]) p.pon(tubo([[l * 0.1, 0.99, 0.14], [l * 0.115, 1.12, 0.128], [l * 0.11, 1.2, 0.05]], [[0.02, 0.006], [0.02, 0.006], [0.02, 0.006]], 8, 4), { c: "#f2f5c8", r: 0.3, emi: 10.3 }); },
  // la falda, hasta la rodilla o hasta el tobillo
  falda: (p) => p.pon(tubo([[0, 0.84, 0], [0, 0.66, 0], [0, 0.4, 0.01]], [[0.162, 0.126], [0.2, 0.165], [0.262, 0.222]], 28, 5, false), ROPA),
  faldon: (p) => p.pon(tubo([[0, 0.84, 0], [0, 0.66, 0], [0, 0.17, 0.01]], [[0.164, 0.128], [0.2, 0.165], [0.25, 0.215]], 28, 5, false), DOS),
  cinto: (p) => p.pon(tela(-3.14, 3.14, 0.8, 0.84, 0.01, 30), { c: "#f5f1e6", r: 0.5 }),
  tirantes: (p) => { for (const l of [-1, 1]) p.pon(tubo([[l * 0.075, 0.78, 0.132], [l * 0.08, 0.95, 0.13], [l * 0.085, 1.1, 0.123], [l * 0.085, 1.2, 0.04]], [[0.013, 0.006], [0.013, 0.006], [0.013, 0.006], [0.013, 0.006]], 6, 5), { c: "#3a241a", r: 0.6 }); p.pon(tela(-3.14, 3.14, 0.755, 0.79, 0.008, 30), { c: "#3a241a", r: 0.5 }); },
  // la mochila, con sus correas por delante
  mochila: (p) => { p.pon(caja(0.27, 0.36, 0.15, 0.05), DOS, [0, 1.0, -0.195]); p.pon(caja(0.2, 0.15, 0.06, 0.03), { ...DOS, ao: () => 0.82 }, [0, 0.93, -0.28]); for (const l of [-1, 1]) p.pon(tubo([[l * 0.1, 1.17, -0.1], [l * 0.115, 1.215, 0.0], [l * 0.118, 1.1, 0.128], [l * 0.125, 0.9, 0.118], [l * 0.16, 0.86, 0]], Array(5).fill([0.019, 0.008]) as [number, number][], 8, 4), DOS); },
  // la bufanda, al cuello
  bufanda: (p) => { p.pon(new THREE.TorusGeometry(0.085, 0.036, 10, 26), { c: "#e8633a", r: 0.95 }, [0, 1.225, 0.004], [Math.PI / 2, 0, 0], [1, 0.92, 1]); p.pon(caja(0.07, 0.24, 0.022, 0.01), { c: "#e8633a", r: 0.95 }, [0.055, 1.08, 0.142], [-0.02, 0, 0.06]); },
  // el bolso cruzado
  bolso: (p) => { p.pon(tubo([[-0.12, 1.19, 0.02], [-0.05, 1.05, 0.135], [0.1, 0.88, 0.138], [0.18, 0.78, 0.06]], Array(4).fill([0.011, 0.005]) as [number, number][], 6, 5), { c: "#5d3a22", r: 0.6 }); p.pon(caja(0.07, 0.17, 0.2, 0.03), { c: "#7a4a2a", r: 0.55 }, [0.215, 0.72, 0.03]); },
};
/** Lo que va en la cabeza. */
const TESTA: Record<string, (p: Pieza) => void> = {
  lentes: (p) => { for (const l of [-1, 1]) { p.pon(new THREE.TorusGeometry(0.052, 0.0075, 8, 26), NEGRO, [l * 0.075, 0.03, frente(l * 0.075, 0.03) + 0.014], [-0.08, l * 0.3, 0]); p.pon(tubo([[l * 0.128, 0.04, frente(l * 0.128, 0.04) + 0.012], [l * 0.212, 0.03, 0.04], [l * 0.222, 0.012, -0.02]], [[0.006, 0.006], [0.006, 0.006], [0.005, 0.005]], 6, 3), NEGRO); } p.pon(tubo([[-0.026, 0.036, 0.204], [0, 0.042, 0.208], [0.026, 0.036, 0.204]], [[0.006, 0.006], [0.006, 0.006], [0.006, 0.006]], 6, 3), NEGRO); },
  // la barba cerrada, por las mejillas y el mentón
  barba: (p) => { for (let i = -9; i <= 9; i++) for (let k = 0; k < 4; k++) { const a = i * 0.155; const x = Math.sin(a) * 0.19; const y = -0.07 - 0.1 * Math.cos(a * 0.95) + k * 0.034 * (0.4 + Math.abs(Math.sin(a))); if (Math.abs(x) < 0.075 && y > -0.142) continue; const z = Math.max(0.01, frente(x * 0.93, y * 0.93)); p.pon(bola(0.029, 8, 6), { ...PELO, ao: () => 0.85 + 0.25 * azar(i + 20, k) }, [x, y - 0.006, z - 0.006]); } TESTA.bigote(p); },
  bigote: (p) => { for (const l of [-1, 1]) p.pon(tubo([[0, -0.064, 0.19], [l * 0.032, -0.068, 0.19], [l * 0.068, -0.084, 0.173]], [[0.013, 0.01], [0.016, 0.012], [0.005, 0.005]], 8, 4), PELO); },
  obra: (p) => { p.pon(new THREE.SphereGeometry(0.246, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2), { c: "#fbf8ef", r: 0.3 }, [0, 0.075, -0.012], [-0.1, 0, 0], [1, 1.02, 1.08]); p.pon(cilindro(0.25, 0.25, 0.018, 30), { c: "#fbf8ef", r: 0.3 }, [0, 0.078, 0.02], [-0.1, 0, 0], [0.97, 1, 1.16]); p.pon(caja(0.05, 0.03, 0.3, 0.012), { c: "#f2e6c8", r: 0.35 }, [0, 0.322, -0.02], [-0.1, 0, 0]); },
  gorra: (p) => { p.pon(new THREE.SphereGeometry(0.232, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), DOS, [0, 0.07, -0.014], [-0.12, 0, 0], [1, 0.84, 1.02]); p.pon(tubo([[0, 0.09, 0.14], [0, 0.088, 0.24], [0, 0.07, 0.33]], [[0.15, 0.012], [0.145, 0.011], [0.06, 0.008]], 18, 4), { ...DOS, ao: () => 0.85 }); p.pon(bola(0.018, 8, 6), DOS, [0, 0.268, -0.03]); },
  aretes: (p) => { for (const l of [-1, 1]) p.pon(new THREE.TorusGeometry(0.028, 0.006, 6, 18), { c: "#ffc53a", r: 0.25, m: 0.8 }, [l * 0.222, -0.085, 0.0], [0, Math.PI / 2, 0]); },
};

/* ---------- quiénes son ---------- */

/** La ropa, el pantalón (o las piernas), la piel, el pelo y su peinado; lo que lleva; lo que mide (1, 1,76 m) y lo ancho que es. */
type Persona = { t: [string, string, string, string]; p: number; con?: string[]; s?: number; ancho?: number };
const PIEL = { clara: "#f3c6a5", rosa: "#eab48f", trigo: "#d9a06f", canela: "#b97a4c", cafe: "#8a5433", oscura: "#5b3825" };
const GENTE: Persona[] = [
  // 0: el señor canoso, de lentes y suéter
  { t: ["#3f7f5b", "#8a7355", PIEL.rosa, "#dcd8d0"], p: 4, con: ["sueter", "lentes", "bigote"], s: 0.97 },
  // 1: la de afro y vestido amarillo
  { t: ["#ffbe2e", PIEL.oscura, PIEL.oscura, "#1b1210"], p: 5, con: ["falda", "cinto", "aretes"], s: 0.97 },
  // 2: el de barba y camisa azul
  { t: ["#2f6fe0", "#c8b189", PIEL.canela, "#241712"], p: 0, con: ["barba", "tirantes"], s: 1.03 },
  // 3: la pelirroja de verde, con bolso
  { t: ["#1f8f6f", "#2c3a5c", PIEL.clara, "#c4562a"], p: 6, con: ["bolso"], s: 0.98 },
  // 4: el niño de gorra y rayas
  { t: ["#d8402c", "#2f5fa8", PIEL.trigo, "#4a2c1a"], p: 0, con: ["rayas", "gorra"], s: 0.72 },
  // 5: la abuela de chongo blanco
  { t: ["#a04f9a", "#5a4470", PIEL.trigo, "#eeeae2"], p: 2, con: ["sueter", "faldon", "lentes"], s: 0.9, ancho: 1.1 },
  // 6: la de pañuelo turquesa
  { t: ["#f3ead8", "#3a4a6a", PIEL.trigo, "#1fa3a0"], p: 9, con: ["faldon"], s: 0.97 },
  // 7: el de la obra
  { t: ["#33415e", "#54627e", PIEL.cafe, "#17110f"], p: 0, con: ["chaleco", "obra", "bigote"], s: 1.02, ancho: 1.06 },
  // 8: el estudiante, de mochila
  { t: ["#7f8fa8", "#232a3a", PIEL.clara, "#15151b"], p: 10, con: ["mochila"], s: 0.96 },
  // 9: el señor grande, calvo y de barba gris
  { t: ["#f5f1e6", "#4a3a2c", PIEL.oscura, "#a9a49c"], p: 4, con: ["tirantes", "barba"], s: 1.04, ancho: 1.2 },
  // 10: la niña de coletas
  { t: ["#e8467c", "#f3c6a5", PIEL.clara, "#6b3a1e"], p: 8, con: ["falda"], s: 0.68 },
  // 11: la de traje y pelo corto
  { t: ["#26324a", "#26324a", PIEL.rosa, "#1a1518"], p: 7, con: ["saco"], s: 0.99 },
  // 12: el rubio de bufanda
  { t: ["#8a5a3a", "#33415e", PIEL.clara, "#dcae5a"], p: 1, con: ["bufanda"], s: 1.02 },
  // 13: la deportista, de cola y rayas
  { t: ["#39b7d9", "#1d2233", PIEL.cafe, "#20140f"], p: 11, con: ["rayas"], s: 1 },
];
/** El número que se usa en las vistas y quién es: los que van juntos no se parecen. Los demás salen de su número. */
const QUIEN: Record<number, number> = { 0: 12, 4: 4, 6: 1, 9: 0, 11: 3, 16: 2, 33: 11, 10: 5, 21: 7, 22: 8, 23: 9, 24: 10, 25: 6, 26: 13 };
export const quienEs = (i: number): Persona => GENTE[QUIEN[i] ?? Math.floor(azar(i, 88) * GENTE.length) % GENTE.length];

export function montaReparto(m: Elenco) {
  const pon = (id: string, hace: (p: Pieza) => void) => { const p = new Pieza(); hace(p); m.grupo(`p_${id}`, p.junta(), MAX, { clase: "casa" }); };
  PEINADOS.forEach((f, k) => pon(`pelo${k + 4}`, f));
  for (const [k, f] of Object.entries({ ...TRONCO, ...TESTA })) pon(k, f);
}
/** Pone a uno del reparto, con lo suyo encima. */
export function ponGente(m: Elenco, q: Quien, t: number) {
  const g = quienEs(q.i);
  const r = ponPersonaje(m, { ...q, s: q.s * (g.s ?? 1), viste: { tintes: g.t, pelo: g.p, ancho: g.ancho } }, t);
  for (const id of g.con ?? []) {
    const M = id in TESTA ? r.cabeza : r.tronco;
    const o = m.g[`p_${id}`];
    if (!M || o.cuantos >= o.max || (q.sin?.includes("piernas") && id.startsWith("fald"))) continue;
    const i = o.cuantos;
    o.pinta(i, g.t[0], g.t[1], g.t[2], g.t[3], 0.5);
    o.pon(i, M);
  }
}
