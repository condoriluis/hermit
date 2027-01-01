/**
 * Los personajes: muñecos de cabeza grande, con cara, que hacen algo con lo que ven (señalan, se sorprenden, se abanican…).
 * Van por partes —tronco, brazos, piernas, cabeza, pelo y cara— y cada cuadro sale de dónde están sus manos: el codo se
 * calcula. Miden 1,75 m, pisan en el origen y miran a +z.
 */
import * as THREE from "three";
import { azar, lerp, suave } from "./cuentas.ts";
import type { Elenco } from "./elenco.ts";
import { bola, caja, cilindro, Pieza, tubo, type P3, type Pinta } from "./motor.ts";
import type { Cara, Gesto, Quien } from "./plan.ts";


export const ROPA: Pinta = { c: "#ffffff", z: 1, r: 0.82 };
export const PAN: Pinta = { c: "#ffffff", z: 2, r: 0.86 };
export const PIEL: Pinta = { c: "#ffffff", z: 3, r: 0.55 };
export const PELO: Pinta = { c: "#ffffff", z: 4, r: 0.7 };
const TINTA: Pinta = { c: "#1a1418", r: 0.28 };

/** La cabeza: ancha de mejillas y plana por delante. `frente`, dónde queda la piel en ese punto de la cara. */
const [RX, RY, RZ] = [0.205, 0.222, 0.19];
const mejilla = (y: number) => 1 + 0.07 * suave(0.35, -0.35, y) - 0.2 * suave(-0.5, -1, y);
export const frente = (x: number, y: number) => RZ * Math.sqrt(Math.max(0, 1 - (x / (RX * mejilla(y / RY))) ** 2 - (y / RY) ** 2));
const sobre = (x: number, y: number, sale = 0): P3 => [x, y, frente(x, y) + sale];

function cabeza(): THREE.BufferGeometry {
  const p = new Pieza();
  const g = bola(1, 36, 28);
  const q = g.attributes.position;
  for (let i = 0; i < q.count; i++) q.setXYZ(i, q.getX(i) * RX * mejilla(q.getY(i)), q.getY(i) * RY, q.getZ(i) * RZ);
  g.computeVertexNormals();
  p.pon(g, { ...PIEL, ao: (_, y) => lerp(0.86, 1, suave(-0.22, -0.1, y)) });
  for (const l of [-1, 1]) p.pon(bola(1, 14, 10), PIEL, [l * 0.207, -0.01, -0.005], [0, l * 0.3, 0], [0.026, 0.048, 0.034]);
  p.pon(bola(1, 14, 10), { ...PIEL, ao: () => 0.94 }, sobre(0, -0.022, 0.008), [0, 0, 0], [0.026, 0.022, 0.026]);
  p.pon(cilindro(0.062, 0.066, 0.12, 16), { ...PIEL, ao: () => 0.84 }, [0, -0.235, -0.015]);
  return p.junta();
}
const PEINADOS: ((p: Pieza) => void)[] = [
  (p) => casco(p, -0.02, 0), // corto
  (p) => { casco(p, -0.27, 0.02); for (const l of [-1, 1]) p.pon(bola(1, 14, 12), PELO, [l * 0.19, -0.14, -0.045], [0, 0, l * 0.12], [0.052, 0.17, 0.11]); }, // melena
  (p) => { casco(p, -0.03, 0.01); p.pon(bola(0.098, 18, 14), PELO, [0, 0.235, -0.07]); }, // moño
  (p) => { for (let i = 0; i < 46; i++) { const a = i * 2.4; const y = 1 - (i / 45) * 1.15; const r = Math.sqrt(Math.max(0, 1 - y * y)); const z = Math.sin(a) * r; if (z > 0.35 && y < 0.55) continue; p.pon(bola(0.072, 9, 7), { ...PELO, ao: () => 0.84 + azar(i, 3) * 0.3 }, [Math.cos(a) * r * 0.205, y * 0.215 + 0.02, z * 0.19 - 0.02]); } }, // rizos
];
/** El pelo que envuelve la cabeza por detrás y deja libre la cara. `baja`: hasta dónde llega por la nuca. */
export function casco(p: Pieza, baja: number, gordo: number) {
  const g = bola(1, 34, 26);
  const q = g.attributes.position;
  for (let i = 0; i < q.count; i++) {
    let [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
    const cara = suave(0.02, 0.3, z) * suave(0.56 + x * 0.14, 0.34 + x * 0.14, y);
    const k = lerp(1.1 + gordo, 0.9, cara);
    const pie = baja / RY;
    y = y < pie ? pie + (y - pie) * 0.16 : y;
    q.setXYZ(i, x * RX * k * 1.01, y * RY * k + 0.008, z * RZ * k - 0.012);
  }
  g.computeVertexNormals();
  p.pon(g, PELO);
}

const arco = (x0: number, x1: number, y: number, sube: number, grueso: number, sale = 0.002): THREE.BufferGeometry =>
  tubo([0, 0.25, 0.5, 0.75, 1].map((u) => sobre(lerp(x0, x1, u), y + sube * (1 - (2 * u - 1) ** 2), sale)), [0.6, 1, 1.1, 1, 0.6].map((k) => [grueso * k, grueso * k]), 8, 4);
function cara(que: Cara): THREE.BufferGeometry {
  const p = new Pieza();
  const BLANCO: Pinta = { c: "#fffdf6", r: 0.25 };
  const [ojo, abre] = que === "sorpresa" ? [0.056, 1.16] : que === "calor" ? [0.05, 0.62] : [0.05, 1];
  for (const l of [-1, 1]) {
    const [x, y] = [l * 0.073, 0.034];
    if (que === "feliz" || que === "cierra") p.pon(arco(x - 0.036, x + 0.036, y - 0.006, que === "feliz" ? 0.03 : -0.016, 0.0095, 0.004), TINTA);
    else {
      p.pon(bola(1, 20, 16), BLANCO, sobre(x, y, -0.008), [-0.1, l * 0.34, 0], [0.041, ojo * abre, 0.02]);
      const k = que === "sorpresa" ? 0.72 : 0.92;
      p.pon(bola(1, 16, 12), TINTA, sobre(x - l * 0.005, y - 0.004, 0.006), [-0.1, l * 0.34, 0], [0.026 * k, 0.033 * k * Math.min(1, abre + 0.1), 0.0115]);
      p.pon(bola(1, 8, 6), { c: "#ffffff", r: 0.2, emi: 10.5 }, sobre(x + 0.006, y + 0.01, 0.017), [0, 0, 0], [0.0075, 0.0085, 0.004]);
    }
    const ceja = { normal: [0.1, 0], feliz: [0.112, 0.004], sorpresa: [0.134, 0.006], preocupa: [0.108, -0.03], calor: [0.094, -0.022], cierra: [0.1, 0] }[que];
    const [de, a] = [sobre(l * 0.036, y + ceja[0] - 0.014 - ceja[1] * 0.9, 0.006), sobre(l * 0.112, y + ceja[0] - 0.02 + ceja[1] * 0.5, 0.006)];
    p.pon(tubo([de, sobre(l * 0.076, (de[1] + a[1]) / 2 + 0.011, 0.01), a], [[0.011, 0.011], [0.0135, 0.0135], [0.008, 0.008]], 8, 4), PELO);
  }
  const ROJO: Pinta = { c: "#8c2a2c", r: 0.5 };
  if (que === "sorpresa") { p.pon(bola(1, 18, 14), { c: "#5c1418", r: 0.6 }, sobre(0, -0.108, -0.006), [0.3, 0, 0], [0.036, 0.046, 0.016]); p.pon(bola(1, 12, 8), { c: "#e26a66", r: 0.5 }, sobre(0, -0.128, 0.002), [0.3, 0, 0], [0.023, 0.017, 0.011]); }
  else if (que === "feliz") {
    const s = new THREE.Shape(); s.moveTo(-0.07, 0); s.quadraticCurveTo(0, -0.012, 0.07, 0); s.bezierCurveTo(0.06, -0.075, -0.06, -0.075, -0.07, 0);
    const boca = new THREE.ShapeGeometry(s, 14); const q = boca.attributes.position; const d = boca.clone(); const e = d.attributes.position;
    for (let i = 0; i < q.count; i++) { const [x, y] = [q.getX(i), q.getY(i) - 0.072]; q.setXYZ(i, ...sobre(x, y, 0.005)); e.setXYZ(i, ...sobre(x * 0.84, -0.0775 + (y + 0.072) * 0.3, 0.0068)); }
    boca.computeVertexNormals(); d.computeVertexNormals();
    p.pon(boca, { c: "#6d181c", r: 0.6 }); p.pon(d, BLANCO);
  } else if (que === "calor") { p.pon(arco(-0.046, 0.046, -0.1, 0.018, 0.012), ROJO); p.pon(bola(1, 12, 8), { c: "#ef7f78", r: 0.5 }, sobre(0.012, -0.108, 0.004), [0.3, 0, 0], [0.019, 0.026, 0.009]); }
  else p.pon(arco(-0.046, 0.046, que === "preocupa" ? -0.118 : -0.096, que === "preocupa" ? 0.024 : -0.02, 0.0095), ROJO);
  // las mejillas
  for (const l of [-1, 1]) p.pon(bola(1, 12, 8), { c: que === "calor" ? "#ff6a50" : "#f08a78", z: 0, r: 0.8 }, sobre(l * 0.125, -0.062, -0.0035), [0, l * 0.7, 0], [0.026, 0.018, 0.005]);
  return p.junta();
}

/** Lo largo del brazo y del antebrazo, y dónde salen. Las piezas cuelgan hacia −y desde su articulación. */
const [BRAZO, ANTE, MUSLO, PIERNA] = [0.235, 0.225, 0.34, 0.33];
const HOMBRO: P3 = [0.178, 1.135, 0];
const CADERA: P3 = [0.086, 0.72, 0];
const miembro = (l: number, [a, b, c]: [number, number, number], q: Pinta) => new Pieza().pon(tubo([[0, 0.02, 0], [0, -l * 0.5, 0.004], [0, -l, 0]], [[a, a], [b, b], [c, c]], 16, 4), q).pon(bola(a * 1.02, 14, 10), q).pon(bola(c * 1.02, 14, 10), q, [0, -l, 0]);
function mano(como: "suelta" | "dedo" | "abierta"): Pieza {
  const p = miembro(ANTE, [0.043, 0.039, 0.033], PIEL);
  p.pon(cilindro(0.046, 0.05, 0.05, 16), { ...ROPA, ao: () => 0.9 }, [0, -0.012, 0]);
  p.pon(bola(1, 16, 12), PIEL, [0, -ANTE - 0.045, 0], [0, 0, 0], [0.045, 0.054, 0.03]);
  const dedo = (x: number, l: number, r = 0.0145, abre = 0) => p.pon(tubo([[x, -ANTE - 0.08, 0], [x + abre * 0.5, -ANTE - 0.08 - l / 2, 0.004], [x + abre, -ANTE - 0.08 - l, 0.002]], [[r, r], [r, r], [r * 0.8, r * 0.8]], 8, 3), PIEL);
  if (como === "abierta") for (const [x, l, a] of [[-0.033, 0.05, -0.02], [-0.011, 0.064, -0.006], [0.011, 0.062, 0.007], [0.033, 0.046, 0.02]]) dedo(x, l, 0.0142, a);
  else if (como === "dedo") { dedo(-0.016, 0.088, 0.0165); for (const x of [0.008, 0.028]) p.pon(bola(0.019, 8, 6), PIEL, [x, -ANTE - 0.082, 0.014]); }
  else for (const x of [-0.027, 0, 0.026]) p.pon(bola(1, 8, 6), PIEL, [x, -ANTE - 0.082, 0.01], [0, 0, 0], [0.017, 0.026, 0.02]);
  p.pon(tubo([[-0.03, -ANTE - 0.03, 0.01], [-0.055, -ANTE - 0.055, 0.02], [-0.05, -ANTE - 0.086, 0.024]], [[0.015, 0.015], [0.0155, 0.0155], [0.012, 0.012]], 8, 3), PIEL);
  return p;
}
function tronco(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(tubo([[0, 0.66, 0], [0, 0.72, 0], [0, 0.82, 0]], [[0.13, 0.11], [0.158, 0.118], [0.15, 0.11]], 22, 4), PAN);
  p.pon(tubo([[0, 0.775, 0.002], [0, 0.95, 0.006], [0, 1.08, 0.004], [0, 1.165, -0.002], [0, 1.215, -0.008]], [[0.166, 0.13], [0.156, 0.122], [0.176, 0.12], [0.158, 0.1], [0.075, 0.07]], 24, 5), { ...ROPA, ao: (_, y) => lerp(0.82, 1, suave(0.78, 0.98, y)) });
  p.pon(new THREE.TorusGeometry(0.07, 0.014, 8, 24), { ...ROPA, ao: () => 0.84 }, [0, 1.212, -0.008], [Math.PI / 2 - 0.12, 0, 0]);
  return p.junta();
}
function pierna(): THREE.BufferGeometry {
  const p = miembro(PIERNA, [0.062, 0.056, 0.05], PAN);
  p.pon(bola(1, 18, 12), { c: "#f4f1ea", r: 0.5 }, [0, -PIERNA - 0.012, 0.042], [0, 0, 0], [0.062, 0.05, 0.112]);
  p.pon(caja(0.118, 0.026, 0.216, 0.02), { c: "#2a2c33", r: 0.8 }, [0, -PIERNA - 0.042, 0.044]);
  return p.junta();
}
/** Un abanico de papel, abierto, con el mango en el origen y hacia arriba. */
function abanico(): THREE.BufferGeometry {
  const p = new Pieza();
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = lerp(-1.15, 1.15, (i + 0.5) / n);
    p.pon(caja(0.052, 0.17, 0.006, 0.002), { c: i % 2 ? "#ffcf3d" : "#ff6a45", r: 0.8 }, [Math.sin(a) * 0.19, Math.cos(a) * 0.19, i % 2 ? 0.004 : -0.004], [0, i % 2 ? 0.25 : -0.25, -a]);
    p.pon(caja(0.008, 0.13, 0.006, 0.002), { c: "#8a5a2c", r: 0.8 }, [Math.sin(a) * 0.065, Math.cos(a) * 0.065, 0], [0, 0, -a]);
  }
  return p.junta();
}

/** Dónde queda la palanca del interruptor de quien la mueve: a su lado, y lo que sube y baja. */
export const PALANCA = { x: 0.34, y: 1.16, z: 0.36, l: 0.13 };
export const MAX = 48;
const CARAS: Cara[] = ["normal", "feliz", "sorpresa", "preocupa", "calor", "cierra"];
/** Los modelos, una vez. */
export function montaPersonajes(m: Elenco) {
  const pon = (id: string, geo: THREE.BufferGeometry, sombra = true) => m.grupo(`p_${id}`, geo, MAX, { clase: "casa", sombra });
  pon("tronco", tronco());
  pon("brazo", miembro(BRAZO, [0.056, 0.05, 0.046], ROPA).junta());
  pon("muslo", miembro(MUSLO, [0.082, 0.07, 0.062], PAN).junta());
  pon("pierna", pierna());
  for (const q of ["suelta", "dedo", "abierta"] as const) pon(`mano_${q}`, mano(q).junta());
  pon("cabeza", cabeza());
  PEINADOS.forEach((f, k) => { const p = new Pieza(); f(p); pon(`pelo${k}`, p.junta()); });
  for (const q of CARAS) pon(`cara_${q}`, cara(q), false);
  pon("abanico", abanico());
}

const ROPAS = ["#ff6a45", "#2f7bff", "#ffc21f", "#16a085", "#8a4fff", "#f3eee2", "#e8467c", "#39b7d9"];
const PANTALONES = ["#26324a", "#4a5876", "#7a5a3c", "#2b2e38", "#c9b48c"];
const PIELES = ["#f2c19c", "#d99a6c", "#b27448", "#8a5433", "#6a402a", "#e6ae84"];
const PELOS = ["#1d1512", "#3a241a", "#5d3a22", "#17151a", "#8c5a2e", "#b9b3ab"];

const Y = new THREE.Vector3(0, 1, 0);
const v3 = (p: P3) => new THREE.Vector3(...p);
/** Una pieza que cuelga de `a` hacia `b`. */
const tiende = (a: THREE.Vector3, b: THREE.Vector3, gira = 0, k = 1) => {
  const d = a.clone().sub(b).normalize();
  return new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(Y, d).multiply(new THREE.Quaternion().setFromAxisAngle(Y, gira)), new THREE.Vector3(k, k, k));
};
/** El codo o la rodilla: a lo largo de los dos huesos y hacia `dobla`. */
function junta(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, dobla: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const d = b.clone().sub(a);
  const L = Math.min(d.length(), (l1 + l2) * 0.999);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n = dobla.clone().addScaledVector(d, -dobla.dot(d)).normalize();
  return [a.clone().addScaledVector(d, x).addScaledVector(n, h), a.clone().addScaledVector(d, L)];
}

type Pose = { manos: [P3, P3]; codos: [P3, P3]; como: ["suelta" | "dedo" | "abierta", "suelta" | "dedo" | "abierta"]; cara: Cara; cabeza: P3; tronco: P3; salta: number };
/** Cada gesto, en el segundo `t`: `k`, de 0 a 1, cuánto entró ya. La mano 0 es la de su derecha (−x). */
function posa(q: Quien, t: number): Pose {
  const k = q.desde === undefined ? 1 : suave(0, 0.32, t - q.desde);
  const s = (v: number, f = 0) => Math.sin(t * v + q.i * 1.7 + f);
  const [hx, hy] = q.hacia ?? [-0.8, 0.6];
  const suelto = (l: number): P3 => [l * 0.235, 0.7 + 0.006 * s(1.3, l), 0.05];
  const cadera = (l: number): P3 => [l * 0.17, 0.83, 0.055];
  const base: Pose = { manos: [suelto(-1), suelto(1)], codos: [[-0.3, 0, -1], [0.3, 0, -1]], como: ["suelta", "suelta"], cara: "normal", cabeza: [0.02 * s(0.9), 0.08 * s(0.5), 0.02 * s(0.7)], tronco: [0, 0, 0.012 * s(0.8)], salta: 0 };
  const van: Partial<Record<Gesto, () => Partial<Pose>>> = {
    senala: () => {
      const l = hx < 0 ? 0 : 1;
      const d = new THREE.Vector3(hx, hy, 0.35).normalize().multiplyScalar(0.45 + 0.012 * s(5));
      const dedo: P3 = [(l ? 1 : -1) * 0.178 + d.x, 1.135 + d.y, d.z];
      return { manos: l ? [cadera(-1), dedo] : [dedo, cadera(1)], codos: [[-1, -0.5, -0.3], [1, -0.5, -0.3]], como: l ? ["suelta", "dedo"] : ["dedo", "suelta"], cara: "feliz", cabeza: [-hy * 0.16 + 0.03 * s(2.2), hx * 0.42, -hx * 0.07], tronco: [0, hx * 0.14, -hx * 0.05] };
    },
    sorpresa: () => ({ manos: [[-0.188, 1.3 + 0.006 * s(7), 0.13], [0.188, 1.3 + 0.006 * s(7, 1), 0.13]], codos: [[-1, -0.9, 0.1], [1, -0.9, 0.1]], como: ["abierta", "abierta"], cara: "sorpresa", cabeza: [-0.1 + 0.02 * s(6), hx * 0.16, 0.02 * s(5)], tronco: [-0.07, hx * 0.1, 0] }),
    abanica: () => ({ manos: [[-0.27 + 0.055 * s(9), 1.2, 0.27], [0.15, 1.5, 0.11]], codos: [[-1, -1, 0], [1, -0.2, 0.2]], como: ["suelta", "suelta"], cara: "calor", cabeza: [-0.05, -0.18 + 0.05 * s(1.2), 0.11 + 0.02 * s(1.7)], tronco: [-0.05, -0.06, 0.03] }),
    piensa: () => ({ manos: [[-0.045, 1.245, 0.185], [0.1, 0.99, 0.17]], codos: [[-1, -1, 0.2], [1, -0.6, 0]], como: ["dedo", "suelta"], cara: "preocupa", cabeza: [-0.06, hx * 0.34, -0.1 + 0.02 * s(1.4)], tronco: [0, hx * 0.1, 0.02] }),
    celebra: () => ({ manos: [[-0.31, 1.52 + 0.03 * s(9), 0.06], [0.31, 1.52 + 0.03 * s(9, 0.7), 0.06]], codos: [[-1, -0.2, -0.2], [1, -0.2, -0.2]], como: ["abierta", "abierta"], cara: "feliz", cabeza: [-0.12, 0.08 * s(3), 0.06 * s(4.5)], tronco: [-0.03, 0, 0.03 * s(4.5)], salta: 0.07 * Math.abs(s(6.5)) }),
    preocupa: () => ({ manos: [[-0.215, 1.5, 0.075], [0.215, 1.5, 0.075]], codos: [[-1, 0.1, 0.35], [1, 0.1, 0.35]], como: ["abierta", "abierta"], cara: "preocupa", cabeza: [0.06, 0.09 * s(2.4), 0], tronco: [0.05, 0, 0] }),
  };
  Object.assign(van, {
    maneja: () => ({ manos: [[-0.17, 1.06 + 0.012 * s(8), 0.34], [0.17, 1.06 + 0.012 * s(8, 1), 0.34]], codos: [[-1, -0.8, 0], [1, -0.8, 0]], cara: "sorpresa", cabeza: [-0.04 + 0.03 * s(5), hx * 0.4 + 0.1 * s(2.3), 0.05 * s(3)], tronco: [0.05, 0, 0.05 * s(2.6)] }),
    equilibra: () => ({ manos: [[-0.52, 1.2 + 0.09 * s(5), 0.1], [0.52, 1.2 - 0.09 * s(5), 0.1]], codos: [[-0.3, -1, -0.3], [0.3, -1, -0.3]], como: ["abierta", "abierta"], cara: "sorpresa", cabeza: [0.06, hx * 0.3, -0.1 * s(5)], tronco: [0.05, 0, 0.13 * s(5)] }),
    descansa: () => ({ manos: [[-0.17, 1.5, -0.1], [0.17, 1.5, -0.1]], codos: [[-1, 0.3, 0], [1, 0.3, 0]], cara: "feliz", cabeza: [0.1, 0.1 * s(0.7), 0], tronco: [0, 0, 0] }),
  } satisfies Partial<Record<Gesto, () => Partial<Pose>>>);
  if (q.gesto === "prende") {
    // La mano va en la palanca y la baja (o la sube, si apaga): `desde` es cuando hace clic.
    const baja = suave(-0.14, 0.02, t - (q.desde ?? 0));
    const y = PALANCA.y + PALANCA.l * (hy ? 2 * baja - 1 : 1 - 2 * baja);
    const mano: P3 = [hx * PALANCA.x, y, PALANCA.z];
    return { ...base, manos: hx < 0 ? [mano, suelto(1)] : [suelto(-1), mano], codos: [[-1, -0.7, 0], [1, -0.7, 0]], cara: t > (q.desde ?? 0) ? (hy ? "normal" : "feliz") : "normal", cabeza: [-0.12 - 0.18 * suave(0.05, 0.4, t - (q.desde ?? 0)), hx * 0.3, 0], tronco: [0.04, hx * 0.16, 0] };
  }
  const p = { ...base, ...van[q.gesto]?.(), ...(q.cara ? { cara: q.cara } : {}) };
  if (q.gesto === "anda") {
    const a = Math.sin((t * 1.9 + q.i) * Math.PI);
    return { ...base, manos: [[-0.23, 0.74, 0.05 - a * 0.19], [0.23, 0.74, 0.05 + a * 0.19]], cara: "feliz" };
  }
  const mezcla = (a: P3, b: P3): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  // Parpadea de vez en cuando, menos con los ojos como platos.
  const pestana = (t * 0.31 + azar(q.i, 4)) % 1 < 0.035 && p.cara !== "sorpresa" && p.cara !== "feliz";
  return { ...p, manos: [mezcla(base.manos[0], p.manos[0]), mezcla(base.manos[1], p.manos[1])], cabeza: mezcla(base.cabeza, p.cabeza), tronco: mezcla(base.tronco, p.tronco), salta: p.salta * k, cara: pestana ? "cierra" : k > 0.5 ? p.cara : "normal", como: k > 0.4 ? p.como : base.como };
}

const CUELLO: P3 = [0, 1.19, -0.004];
/** Pone a uno y devuelve dónde le quedan el tronco y la cabeza. Quién es (su ropa, su piel, su pelo) sale de su número, o de `viste`. */
export function ponPersonaje(m: Elenco, q: Quien, t: number): { tronco: THREE.Matrix4; cabeza?: THREE.Matrix4 } {
  const p = posa(q, t);
  const e = (l: string[], k: number) => l[Math.floor(azar(q.i, k) * l.length) % l.length];
  const tintes = q.viste?.tintes ?? [ROPAS[q.i % ROPAS.length], e(PANTALONES, 51), e(PIELES, 52), e(PELOS, 53)];
  const gordo = q.viste?.ancho ?? 1;
  const raiz = new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y + p.salta * q.s, q.z), new THREE.Quaternion().setFromAxisAngle(Y, q.ry), new THREE.Vector3(q.s, q.s, q.s));
  if (q.en) raiz.premultiply(new THREE.Matrix4().fromArray(q.en.elements));
  const pon = (id: string, local: THREE.Matrix4) => { const g = m.g[`p_${id}`]; const i = g.cuantos; if (i >= g.max) return; g.pinta(i, ...(tintes as [string, string, string, string]), 0.5); g.pon(i, raiz.clone().multiply(local)); };
  const respira = 1 + 0.006 * Math.sin(t * 2.1 + q.i);
  const T = new THREE.Matrix4().makeTranslation(0, 0.74, 0).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...p.tronco))).multiply(new THREE.Matrix4().makeScale(respira, 1, respira)).multiply(new THREE.Matrix4().makeTranslation(0, -0.74, 0));
  const pecho = gordo === 1 ? T : T.clone().multiply(new THREE.Matrix4().makeScale(gordo, 1, gordo));
  pon("tronco", pecho);
  for (const k of [0, 1] as const) {
    const l = k ? 1 : -1;
    const [codo, mano] = junta(v3([l * HOMBRO[0], HOMBRO[1], HOMBRO[2]]), v3(p.manos[k]), BRAZO, ANTE, v3(p.codos[k]));
    pon("brazo", T.clone().multiply(tiende(v3([l * HOMBRO[0], HOMBRO[1], HOMBRO[2]]), codo)));
    pon(`mano_${p.como[k]}`, T.clone().multiply(tiende(codo, mano, l < 0 ? Math.PI : 0)));
    if (q.gesto === "abanica" && !k) pon("abanico", T.clone().multiply(new THREE.Matrix4().compose(mano.clone().add(new THREE.Vector3(0.02, 0.05, 0.02)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0.5, -0.45 + 0.3 * Math.sin(t * 9 + q.i * 1.7))), new THREE.Vector3(0.95, 0.95, 0.95))));
    if (q.sin?.includes("piernas")) continue;
    // las piernas: al andar, cada pie va y viene y se levanta al adelantarse
    const a = q.gesto === "anda" ? (t * 1.9 + q.i) * Math.PI + (k ? Math.PI : 0) : 0;
    const pie: P3 = q.gesto === "anda" ? [l * 0.08, 0.055 + Math.max(0, Math.cos(a)) * 0.09, Math.sin(a) * 0.2] : [l * (0.1 + (q.gesto === "celebra" ? 0.03 : 0)), 0.055, k ? 0.02 : -0.01];
    const [rodilla, tobillo] = junta(v3([l * CADERA[0], CADERA[1], CADERA[2]]), v3(pie), MUSLO, PIERNA, new THREE.Vector3(l * 0.15, 0, 1));
    pon("muslo", tiende(v3([l * CADERA[0], CADERA[1], CADERA[2]]), rodilla));
    pon("pierna", tiende(rodilla, tobillo, l * 0.16));
  }
  if (q.sin?.includes("cabeza")) return { tronco: raiz.clone().multiply(pecho) };
  const C = T.clone().multiply(new THREE.Matrix4().makeTranslation(...CUELLO)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.cabeza[0], p.cabeza[1], p.cabeza[2], "YXZ"))).multiply(new THREE.Matrix4().makeTranslation(0, 0.262, 0.014)).multiply(new THREE.Matrix4().makeScale(1.12, 1.12, 1.12));
  pon("cabeza", C);
  pon(`pelo${q.viste?.pelo ?? Math.floor(azar(q.i, 54) * PEINADOS.length) % PEINADOS.length}`, C);
  pon(`cara_${p.cara}`, C);
  return { tronco: raiz.clone().multiply(pecho), cabeza: raiz.clone().multiply(C) };
}
/** Lo que mide de alto, hasta el pelo. */
export const ALTO = 1.76;
