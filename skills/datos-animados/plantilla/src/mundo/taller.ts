/**
 * Lo que se ve de cada puesta (`puestas.ts`): los tanques del desfile, las maquetas y los cables de una causa, la mesa con sus
 * frascos, la casa abierta y el mapa en relieve; y los personajes que lo miran. Nada lleva marca. En metros; el frente, a +z.
 */
import * as THREE from "three";
import { ampolla, luminaria } from "./cosas.ts";
import { azar, lerp, lim, rebota, sale, suave } from "./cuentas.ts";
import type { Elenco } from "./elenco.ts";
import { toca } from "./encuadre.ts";
import { bola, caja, cilindro, COMUN, mat, piel, Pieza, placa, type P3, type Pinta } from "./motor.ts";
import { PALANCA, ponPersonaje, type Gesto, type Quien } from "./personajes.ts";
import { PLANTA, type Estado, type Toma } from "./plan.ts";
import { alSuelo, asomado, bulto, CASA, CAUSA, centroDe, DESFILE, letrasDe, MESA, pasoMesa, RELIEVE, type Cuarto, type Origen, type Puesta } from "./puestas.ts";

const BLANCO: Pinta = { c: "#f5f1e6", r: 0.5 };
const ACERO: Pinta = { c: "#5a6270", r: 0.35, m: 0.6 };
const OSCURO: Pinta = { c: "#1d2230", r: 0.5 };
const MADERA: Pinta = { c: "#a8713f", r: 0.8 };
const enFila = (q: Puesta, i: number, paso: number) => (i - (q.filas.length - 1) / 2) * paso;
const torno = (ps: [number, number][], n = 40) => new THREE.LatheGeometry(ps.map(([r, y]) => new THREE.Vector2(r, y)), n);

/* ---------- el desfile ---------- */
/** Lo que se llena: su base, su vidrio, por dentro y lo ancho que es a cada altura (de 0 a 1). */
function lleno(cuerpo: Puesta["cuerpo"]) {
  const { r, h, pie } = DESFILE;
  const base = new Pieza();
  base.pon(placa(r * 2.5, r * 2.5, pie * 0.5, r * 1.2, 0.08, 10), BLANCO);
  base.pon(cilindro(r * 1.08, r * 1.02, pie * 0.5, 48), { c: "#22304c", r: 0.4 }, [0, pie * 0.72, 0]);
  const tapa = (y: number, k: number) => { base.pon(cilindro(r * k, r * k * 0.94, 0.3, 48), { c: "#22304c", r: 0.4 }, [0, y, 0]); base.pon(cilindro(r * k * 1.02, r * k * 1.02, 0.07, 48), { c: "#ffffff", r: 0.4 }, [0, y - 0.1, 0]); };
  if (cuerpo === "foco") {
    const k = h / 1.41;
    const vidrio = ampolla(36, 48).translate(0, -0.72, 0).scale(k * 0.72, k, k * 0.72);
    tapa(pie + h + 0.16, 0.42);
    const ancho = (u: number) => { const q = vidrio.attributes.position; let m = 0.01; for (let i = 0; i < q.count; i++) if (Math.abs(q.getY(i) - u * h) < h / 50) m = Math.max(m, Math.hypot(q.getX(i), q.getZ(i))); return m; };
    return { base, vidrio, dentro: vidrio.clone().scale(0.955, 0.985, 0.955), ancho };
  }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.3; base.pon(cilindro(0.085, 0.085, h, 10), ACERO, [Math.cos(a) * r * 1.03, pie + h / 2, Math.sin(a) * r * 1.03]); }
  // Diez rayas en el vidrio: cada una, la décima parte.
  for (let i = 1; i < 10; i++) base.pon(new THREE.TorusGeometry(r * 1.006, i === 5 ? 0.035 : 0.018, 6, 64), { c: "#ffffff", r: 0.4 }, [0, pie + (h * i) / 10, 0], [Math.PI / 2, 0, 0]);
  tapa(pie + h + 0.12, 1.06);
  return { base, vidrio: new THREE.CylinderGeometry(r, r, h, 64, 1, true).translate(0, h / 2, 0), dentro: new THREE.CylinderGeometry(r * 0.965, r * 0.965, h, 64, 1, true).translate(0, h / 2, 0), ancho: () => r * 0.965 };
}

/* ---------- las maquetas de una causa ---------- */
const HACE: Record<Origen, (p: Pieza) => void> = {
  termica(p) {
    p.pon(caja(2, 1.5, 1.5, 0.06), { c: "#c9c2b2", r: 0.8 }, [0.75, 1, -0.1]);
    p.pon(caja(1.1, 2.3, 1.2, 0.06), { c: "#a8a294", r: 0.8 }, [-0.35, 1.4, -0.3]);
    for (let i = 0; i < 4; i++) p.pon(caja(0.3, 0.5, 0.05, 0.02), { c: "#ffd27a", emi: 10.9, r: 0.3 }, [0.12 + i * 0.42, 1.15, 0.67]);
    for (const [x, h] of [[-1.35, 4], [-0.55, 3.4]]) { p.pon(cilindro(0.3, 0.21, h, 24), { c: "#e9e2d2", r: 0.7 }, [x, 0.3 + h / 2, -0.75]); for (const k of [0.8, 0.92]) p.pon(cilindro(0.245 + (1 - k) * 0.16, 0.235 + (1 - k) * 0.1, h * 0.065, 24), { c: "#d8402c", r: 0.6 }, [x, 0.3 + h * k, -0.75]); p.pon(cilindro(0.17, 0.17, 0.04, 20), { c: "#0c0d10", r: 1 }, [x, 0.31 + h, -0.75]); }
    // el carbón y la banda que lo sube
    for (let i = 0; i < 90; i++) { const [a, q] = [i * 2.4, Math.sqrt(azar(i, 5))]; p.pon(new THREE.DodecahedronGeometry(0.09 + azar(i, 6) * 0.08), { c: azar(i, 7) > 0.5 ? "#16171b" : "#26272d", r: 0.5 }, [-1.25 + Math.cos(a) * q * 0.72, 0.34 + (1 - q) * 0.72 * (0.5 + azar(i, 8) * 0.5), 1.05 + Math.sin(a) * q * 0.56], [i, i * 2, 0]); }
    p.pon(caja(2.1, 0.09, 0.34, 0.02), ACERO, [-0.75, 1.3, 0.42], [0, 0.35, 0.72]);
  },
  rio(p) {
    const agua: Pinta = { c: "#2aa3d8", r: 0.12 };
    p.pon(caja(4, 2.5, 1.5, 0.05), { c: "#5f8f45", r: 1 }, [0, 1.35, -1.25]);
    p.pon(caja(2.7, 0.1, 1.45, 0.02), agua, [0, 2.63, -1.2]);
    p.pon(piel([[[-1.5, 0.3, 0.35], [1.5, 0.3, 0.35], [1.5, 0.3, -0.6], [-1.5, 0.3, -0.6]], [[-1.5, 2.95, -0.25], [1.5, 2.95, -0.25], [1.5, 2.95, -0.6], [-1.5, 2.95, -0.6]]] as P3[][], true, true, 0.3), { c: "#d9d5ca", r: 0.9 });
    for (const x of [-1.5, -0.5, 0.5, 1.5]) p.pon(caja(0.22, 2.95, 0.5, 0.04), BLANCO, [x, 1.7, 0], [-0.2, 0, 0]);
    for (const l of [-1, 1]) for (let i = 0; i < 6; i++) p.pon(new THREE.ConeGeometry(0.26, 0.85, 9), { c: i % 2 ? "#3f7a3c" : "#4f8d43", r: 1 }, [l * (1.55 + azar(i, l + 2) * 0.35), 2.95 + azar(i, 3) * 0.1, -0.95 - (i % 3) * 0.35]);
    p.pon(caja(2.9, 0.1, 1.5, 0.03), agua, [0, 0.33, 1.15]);
    for (const x of [-1, 0, 1]) p.pon(piel([[[x - 0.34, 2.62, -0.16], [x + 0.34, 2.62, -0.16]], [[x - 0.34, 2.45, 0.06], [x + 0.34, 2.45, 0.06]], [[x - 0.37, 1.3, 0.42], [x + 0.37, 1.3, 0.42]], [[x - 0.42, 0.36, 0.72], [x + 0.42, 0.36, 0.72]]] as P3[][], false, false), { c: "#dff4fd", r: 0.25, emi: 10.25 });
  },
  viento(p) { p.pon(bola(1, 30, 14), { c: "#6fa04a", r: 1 }, [0, 0.2, -0.5], [0, 0, 0], [2.1, 0.7, 1.3]); },
  sol(p) {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const [x, y, z] = [(i - 1) * 1.34, 0.95 + j * 0.95, 0.75 - j * 1.45];
      p.pon(caja(1.24, 0.06, 1.35, 0.02), BLANCO, [x, y, z], [0.62, 0, 0]);
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const [u, v] = [(a - 1.5) * 0.29, (b - 1.5) * 0.315]; p.pon(caja(0.27, 0.02, 0.295, 0.005), { c: (a + b) % 2 ? "#16408f" : "#1b4da8", r: 0.12, m: 0.3 }, [x + u, y + 0.045 - v * Math.sin(0.62), z + 0.03 + v * Math.cos(0.62)], [0.62, 0, 0]); }
      p.pon(cilindro(0.05, 0.05, y - 0.3, 8), ACERO, [x, (y + 0.3) / 2, z - 0.1]);
    }
  },
};
/** El camino de un cable: del pie de su maqueta al del destino. */
function camino(q: Puesta, i: number): THREE.CatmullRomCurve3 {
  const x = enFila(q, i, CAUSA.paso);
  const r = grueso(q, i);
  const l = x || 0.9;
  return new THREE.CatmullRomCurve3([[x, 0.34 + r, CAUSA.z + 2.1], [x, r + 0.1, CAUSA.z + 3.4], [x + l * 0.16, r + 0.08, CAUSA.z + 6], [l * 0.72, r + 0.08, CAUSA.destino - 3.4], [l * 0.2, r + 0.1, CAUSA.destino - 1.1]].map((p) => new THREE.Vector3(...(p as P3))));
}
/** El grueso de cada cable va con su parte. */
const grueso = (q: Puesta, i: number) => Math.max(0.025, 0.52 * q.filas[i].u);

/* ---------- la casa abierta ---------- */
function casaAbierta(): THREE.BufferGeometry {
  const p = new Pieza();
  const { w, l, piso, alto } = CASA;
  const muro = (x: number, y: number, z: number, a: number, h: number, g: number, c: string) => p.pon(caja(a, h, g, 0.02), { c, r: 0.9 }, [x, y, z]);
  p.pon(caja(w + 0.7, piso, l + 0.7, 0.05), { c: "#b9b2a2", r: 0.9 }, [0, piso / 2, 0]);
  const FONDO: Record<Cuarto, string> = { sala: "#f3c98b", cocina: "#a9d6d0", recamara: "#c5b5e3", lavado: "#f2b6a6" };
  for (const [c, color] of Object.entries(FONDO) as [Cuarto, string][]) {
    const [x, y] = centroDe(c);
    muro(x, y + alto / 2, -l / 2 + 0.06, w / 2 - 0.1, alto, 0.12, color);
    for (let k = 0; k < 7; k++) p.pon(caja(w / 2 - 0.12, 0.05, l / 7 - 0.015, 0.01), { c: k % 2 ? "#b98452" : "#c48f5c", r: 0.7 }, [x, y + 0.02, -l / 2 + (k + 0.5) * (l / 7)]);
  }
  for (const s of [-1, 1]) muro(s * (w / 2 + 0.02), piso + alto, 0, 0.26, alto * 2 + 0.1, l + 0.1, "#fbf6ea");
  muro(0, piso + alto, -0.02, 0.16, alto * 2, l, "#fbf6ea");
  muro(0, piso + alto - 0.05, 0.02, w, 0.2, l + 0.06, "#fbf6ea");
  muro(0, piso + alto * 2 + 0.08, 0, w + 0.2, 0.22, l + 0.1, "#fbf6ea");
  // el techo, a dos aguas, con su chimenea
  for (const s of [-1, 1]) for (let k = 0; k < 9; k++) p.pon(caja(0.66, 0.14, l + 0.9, 0.04), { c: k % 2 ? "#c9532f" : "#b84a2a", r: 0.85 }, [s * (0.3 + k * 0.6), piso + alto * 2 + 2.02 - k * 0.205, 0], [0, 0, -s * 0.33]);
  p.pon(piel([[[-w / 2, piso + alto * 2 + 0.15, l / 2 - 0.2], [w / 2, piso + alto * 2 + 0.15, l / 2 - 0.2], [0, piso + alto * 2 + 1.9, l / 2 - 0.2]], [[-w / 2, piso + alto * 2 + 0.15, l / 2 - 0.35], [w / 2, piso + alto * 2 + 0.15, l / 2 - 0.35], [0, piso + alto * 2 + 1.9, l / 2 - 0.35]]] as P3[][], true, true, 0.3), { c: "#fbf6ea", r: 0.9 });
  p.pon(cilindro(0.42, 0.42, 0.1, 28), { c: "#8fd0ea", r: 0.1 }, [0, piso + alto * 2 + 0.85, l / 2 - 0.16], [Math.PI / 2, 0, 0]);
  const en = (c: Cuarto, x: number, y: number, z: number): P3 => { const o = centroDe(c); return [o[0] + x, o[1] + 0.05 + y, z]; };
  // la sala: un sillón, la tele, una lámpara y una mesa
  p.pon(caja(1.7, 0.42, 0.8, 0.12), { c: "#2f6fe0", r: 0.9 }, en("sala", -0.95, 0.3, -0.9)); p.pon(caja(1.7, 0.72, 0.26, 0.1), { c: "#2a63c9", r: 0.9 }, en("sala", -0.95, 0.68, -1.3));
  for (const s of [-1, 1]) p.pon(caja(0.24, 0.6, 0.84, 0.1), { c: "#2a63c9", r: 0.9 }, en("sala", -0.95 + s * 0.86, 0.4, -0.9));
  p.pon(caja(1.5, 0.4, 0.45, 0.04), MADERA, en("sala", 1.1, 0.22, -1.6)); p.pon(caja(1.3, 0.76, 0.07, 0.03), OSCURO, en("sala", 1.1, 0.88, -1.65)); p.pon(caja(1.2, 0.66, 0.02, 0.01), { c: "#8ed4ff", emi: 11.1, r: 0.2 }, en("sala", 1.1, 0.88, -1.605));
  // la cocina: refrigerador, estufa con su olla y un mueble
  p.pon(caja(0.9, 1.95, 0.8, 0.07), { c: "#f4f4f0", r: 0.3 }, en("cocina", -1.55, 0.98, -1.45)); p.pon(caja(0.92, 0.03, 0.82), { c: "#9aa2ab", r: 0.4 }, en("cocina", -1.55, 1.3, -1.45)); for (const y of [0.85, 1.6]) p.pon(cilindro(0.025, 0.025, 0.42, 8), ACERO, en("cocina", -1.22, y, -1.02));
  p.pon(caja(0.85, 0.95, 0.75, 0.04), { c: "#d9dde0", r: 0.35 }, en("cocina", 0.75, 0.48, -1.5)); p.pon(caja(0.6, 0.42, 0.03, 0.02), OSCURO, en("cocina", 0.75, 0.46, -1.11)); p.pon(cilindro(0.2, 0.22, 0.26, 22), { c: "#e04a30", r: 0.3 }, en("cocina", 0.75, 1.09, -1.5));
  for (const x of [-0.25, 1.65]) { p.pon(caja(0.9, 0.9, 0.72, 0.03), { c: "#f7f1e2", r: 0.7 }, en("cocina", x, 0.45, -1.52)); p.pon(caja(0.95, 0.06, 0.78, 0.02), { c: "#8a5a34", r: 0.5 }, en("cocina", x, 0.93, -1.5)); }
  // la recámara: la cama y el aire acondicionado, con su ventana
  p.pon(caja(2, 0.35, 1.5, 0.08), MADERA, en("recamara", -0.85, 0.25, -1.1)); p.pon(caja(1.9, 0.26, 1.42, 0.12), { c: "#fdfaf2", r: 0.95 }, en("recamara", -0.85, 0.54, -1.08)); p.pon(caja(1.2, 0.28, 1.5, 0.12), { c: "#ff7d5a", r: 0.95 }, en("recamara", -0.45, 0.57, -1.06)); p.pon(caja(0.42, 0.16, 0.9, 0.08), { c: "#ffffff", r: 0.95 }, en("recamara", -1.58, 0.74, -1.08));
  p.pon(caja(1.15, 0.36, 0.3, 0.07), { c: "#ffffff", r: 0.35 }, en("recamara", 1.5, 1.35, -1.9)); p.pon(caja(1, 0.05, 0.04, 0.01), OSCURO, en("recamara", 1.5, 1.23, -1.74));
  // el cuarto de lavado: el calentador de agua, la lavadora y la tina
  p.pon(cilindro(0.34, 0.34, 1.5, 28), { c: "#f2efe6", r: 0.4 }, en("lavado", 1.65, 0.85, -1.5)); p.pon(cilindro(0.355, 0.355, 0.09, 28), { c: "#e0452b", r: 0.4 }, en("lavado", 1.65, 0.4, -1.5)); for (const x of [1.52, 1.78]) p.pon(cilindro(0.035, 0.035, 0.75, 8), { c: "#c9793a", r: 0.3, m: 0.7 }, en("lavado", x, 1.9, -1.5));
  p.pon(caja(0.85, 0.95, 0.78, 0.06), { c: "#ffffff", r: 0.35 }, en("lavado", 0.45, 0.48, -1.45)); p.pon(new THREE.TorusGeometry(0.25, 0.05, 10, 30), ACERO, en("lavado", 0.45, 0.48, -1.05)); p.pon(cilindro(0.24, 0.24, 0.03, 26), { c: "#29506b", r: 0.1 }, en("lavado", 0.45, 0.48, -1.05), [Math.PI / 2, 0, 0]);
  p.pon(caja(1.5, 0.62, 0.8, 0.22), { c: "#ffffff", r: 0.25 }, en("lavado", -1.2, 0.34, -1.35)); p.pon(caja(1.26, 0.04, 0.56, 0.1), { c: "#7fd0ee", r: 0.1 }, en("lavado", -1.2, 0.63, -1.35));
  for (const c of ["sala", "cocina", "recamara", "lavado"] as const) { const o = en(c, 0.15, alto - 0.3, -0.2); p.pon(cilindro(0.015, 0.015, 0.3, 6), OSCURO, [o[0], o[1], o[2]]); p.pon(bola(0.12, 16, 12), { c: "#ffe0a0", emi: 11.8 }, [o[0], o[1] - 0.2, o[2]]); }
  return p.junta();
}
/** De dónde sale el calor de cada cuarto, a la derecha de su centro. */
const CALIENTA: Record<Cuarto, number> = { sala: 1.1, cocina: 0.75, recamara: 1.5, lavado: 1.65 };

/* ---------- el mapa en relieve ---------- */
/** Los anillos de un país (`M x,y L…Z`), en el suelo: se levantan con un canto matado. */
function formas(q: Puesta, d: string): THREE.Shape[] {
  const { pon } = alSuelo(q);
  const anillos = d.split("M").filter(Boolean).map((s) => s.replace("Z", "").split("L").map((p) => { const [x, y] = p.split(",").map(Number); const [a, b] = pon([x, y]); return new THREE.Vector2(a, -b); })).filter((r) => r.length > 2);
  return anillos.map((r) => new THREE.Shape(THREE.ShapeUtils.isClockWise(r) ? [...r].reverse() : r));
}
function pais(q: Puesta, d: string): THREE.BufferGeometry | null {
  const fs = formas(q, d).filter((s) => Math.abs(THREE.ShapeUtils.area(s.getPoints())) > 0.02);
  if (!fs.length) return null;
  const g = new THREE.ExtrudeGeometry(fs, { depth: 1, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2);
  // De frente, el color de cada uno; los cantos, más oscuros hacia abajo.
  return new Pieza().pon(g, { c: "#ffffff", z: 1, r: 0.75, ao: (_, y) => (y > 0.99 ? 1 : 0.5) }).junta();
}

/* ---------- todo ---------- */
/** El cable de la planta de la que le llega la luz a un foco enorme. */
const HILO = new THREE.CatmullRomCurve3([[1.3, 0.42, 1.4], [1.5, 0.14, 2.6], [2.4, 0.13, 4], [2.6, 0.13, 9]].map((p) => new THREE.Vector3(...(p as P3))));
/** Lo que corre por un cable, el humo y el agua. */
function montaCausa(m: Elenco) {
  m.grupo("t_pulso", new Pieza().pon(bola(1, 18, 12), { c: "#ffc24a", emi: 23, r: 0.3 }).junta(), 90, { sombra: false });
  m.grupo("t_humo", new Pieza().pon(bola(1, 16, 12), { c: "#ffffff", z: 1, r: 1, ao: (_, y) => lerp(0.62, 1, suave(-1, 0.6, y)) }).junta(), 160, { clase: "pieza" });
  m.grupo("t_gota", new Pieza().pon(bola(1, 8, 6), { c: "#f2fbff", r: 0.3, emi: 10.3 }).junta(), 160, { sombra: false });
}
export function montaTaller(m: Elenco, tomas: Toma[], color: string) {
  const ps = tomas.flatMap((t, k) => (t.puesta ? [[k, t.puesta] as const] : []));
  m.grupo("t_halo", new Pieza().pon(new THREE.PlaneGeometry(1, 1), { c: "#ffffff", z: 1 }).junta(), 60, { sombra: false, orden: 9, clase: "halo" });
  if (tomas.some((t) => t.planos.some((p) => p.vista === "interruptor"))) {
    const p = new Pieza();
    p.pon(caja(0.13, 1, 0.1, 0.02), { c: "#3a4152", r: 0.5, m: 0.4 }, [0, 0.5, 0]); p.pon(caja(0.34, 0.46, 0.14, 0.04), { c: "#f2ede0", r: 0.45 }, [0, PALANCA.y, 0]); p.pon(caja(0.1, 0.34, 0.05, 0.02), OSCURO, [0, PALANCA.y, 0.07]); p.pon(placa(0.5, 0.4, 0.05, 0.08, 0.01, 6), { c: "#3a4152", r: 0.5 });
    m.grupo("t_poste", p.junta(), 1);
    m.grupo("t_palanca", new Pieza().pon(cilindro(0.022, 0.03, 0.24, 12), ACERO, [0, 0.12, 0]).pon(bola(0.055, 18, 14), { c: "#e8402a", r: 0.3 }, [0, 0.25, 0]).junta(), 1);
  }
  if (tomas.some((t) => t.gigante && t.planos.some((p) => p.vista === "humo"))) {
    const p = new Pieza(); p.pon(placa(CAUSA.w, 4, 0.3, 0.5, 0.06, 6), { c: "#7ba653", r: 1 }); HACE.termica(p); m.grupo("t_planta", p.junta(), 1);
    m.grupo("t_hilo", new Pieza().pon(new THREE.TubeGeometry(HILO, 60, 0.12, 14), { c: "#20242e", r: 0.5 }).junta(), 1);
    if (!ps.some(([, q]) => q.tipo === "causa")) montaCausa(m);
  }
  if (!ps.length) return;
  const hay = (q: Puesta["tipo"]) => ps.filter(([, p]) => p.tipo === q);
  m.grupo("t_tabla", new Pieza().pon(caja(1, 1, 1, 0.03), { c: "#131b2e", r: 0.5 }).junta(), 24);
  m.grupo("t_marco", new Pieza().pon(caja(1, 1, 1, 0.03), { c: color, r: 0.45 }).junta(), 24);
  for (const cuerpo of new Set(hay("desfile").map(([, p]) => p.cuerpo ?? "tanque"))) {
    const q = lleno(cuerpo);
    const n = Math.max(...hay("desfile").map(([, p]) => p.filas.length));
    m.grupo(`t_base_${cuerpo}`, q.base.junta(), n);
    m.grupo(`t_dentro_${cuerpo}`, new Pieza().pon(q.dentro, { c: "#ffffff", z: 1, r: 0.25, emi: 10.55 }).junta(), n, { clase: "lleno" });
    m.grupo(`t_vidrio_${cuerpo}`, new Pieza().pon(q.vidrio, { c: "#dff1fb", r: 0.06 }).junta(), n, { clase: "vidrio", sombra: false, orden: 8 });
    m.g[`t_base_${cuerpo}`].raiz.userData.ancho = q.ancho;
  }
  if (hay("desfile").length) m.grupo("t_nivel", new Pieza().pon(cilindro(1, 1, 0.03, 48), { c: "#ffffff", z: 1, r: 0.15, emi: 10.8 }).junta(), 12);
  if (hay("causa").length) {
    for (const o of new Set(hay("causa").flatMap(([, p]) => p.filas.map((f) => f.origen ?? "termica")))) { const p = new Pieza(); p.pon(placa(CAUSA.w, 4, 0.3, 0.5, 0.06, 6), { c: "#7ba653", r: 1 }); p.pon(placa(CAUSA.w + 0.24, 4.24, 0.16, 0.55, 0.05, 6), BLANCO); HACE[o](p); m.grupo(`t_${o}`, p.junta(), 4); }
    for (const [k, p] of hay("causa")) p.filas.forEach((_, i) => { m.grupo(`t_cable${k}_${i}`, new Pieza().pon(new THREE.TubeGeometry(camino(p, i), 70, grueso(p, i), 18), { c: "#20242e", r: 0.5 }).junta(), 1); });
    montaCausa(m);
    const d = new Pieza(); d.pon(placa(4, 4, 0.34, 1.9, 0.07, 14), BLANCO); d.pon(placa(3.3, 3.3, 0.5, 1.6, 0.05, 14), { c: color, r: 0.5 });
    m.grupo("t_peana", d.junta(), 1);
  }
  if (hay("mesa").length) {
    const p = new Pieza();
    // Larga y honda: la orilla de enfrente queda detrás de la cámara.
    for (let i = 0; i < 20; i++) p.pon(caja(34, 0.4, 0.96, 0.06), { c: ["#a9703f", "#9c6537", "#b27a47"][i % 3], r: 0.62, ao: (x, _, z) => 0.94 + 0.07 * Math.sin(z * 23 + Math.sin(x * 0.7 + i) * 2.4) }, [0, -0.2, -2.6 + i]);
    m.grupo("t_mesa", p.junta(), 1);
    const { r, h } = MESA;
    const perfil: [number, number][] = [[0.001, 0.02], [r * 0.86, 0.02], [r * 0.97, 0.09], [r, 0.22], [r, h * 0.8], [r * 0.94, h * 0.88], [r * 0.78, h * 0.94], [r * 0.78, h]];
    m.grupo("t_frasco", new Pieza().pon(torno(perfil, 48), { c: "#e6f6ff", r: 0.05 }).pon(new THREE.TorusGeometry(r * 0.79, 0.035, 8, 48), { c: "#e6f6ff", r: 0.05 }, [0, h * 0.965, 0], [Math.PI / 2, 0, 0]).junta(), 4, { clase: "vidrio", sombra: false, orden: 8 });
    m.grupo("t_corcho", new Pieza().pon(cilindro(r * 0.74, r * 0.8, 0.3, 36), { c: "#c99a62", r: 0.95 }, [0, h + 0.12, 0]).junta(), 4);
    m.grupo("t_suelta", new Pieza().pon(cilindro(0.2, 0.2, MESA.grueso, 26), { c: "#ffc42e", r: 0.28, m: 0.55 }).pon(cilindro(0.155, 0.155, MESA.grueso + 0.008, 26), { c: "#e8a014", r: 0.35, m: 0.5 }).pon(cilindro(0.135, 0.135, MESA.grueso + 0.012, 24), { c: "#ffcd45", r: 0.3, m: 0.5 }).junta(), 1400);
    m.grupo("t_fuego", new Pieza().pon(torno(perfil.slice(0, 5).map(([a, y]) => [a * 0.94, y + 0.02]), 40), { c: "#ffb020", emi: 22.4, r: 0.3 }).junta(), 4, { clase: "lleno" });
    m.grupo("t_fuegos", new Pieza().pon(bola(1, 12, 9), { c: "#ffb64a", emi: 26, r: 0.3 }).junta(), 26, { sombra: false });
    // Lo que hay en la mesa de alguien: cada cosa se pone por dónde se ve (`ponTaller`).
    const suelto = (id: string, f: (x: Pieza) => void) => { const x = new Pieza(); f(x); m.grupo(`t_cosa_${id}`, x.junta(), 2); };
    suelto("taza", (x) => { x.pon(torno([[0.001, 0], [0.3, 0], [0.36, 0.1], [0.38, 0.72], [0.34, 0.72], [0.32, 0.12], [0.001, 0.1]], 34), { c: "#e8502f", r: 0.3 }); x.pon(new THREE.TorusGeometry(0.2, 0.05, 10, 24), { c: "#e8502f", r: 0.3 }, [0.4, 0.38, 0]); x.pon(cilindro(0.33, 0.33, 0.02, 28), { c: "#3a1d10", r: 0.2 }, [0, 0.6, 0]); });
    suelto("cuaderno", (x) => {
      x.pon(caja(2.3, 0.05, 1.6, 0.03), { c: "#1f5fd6", r: 0.6 }, [0, 0.03, 0]);
      for (const s of [-1, 1]) { x.pon(caja(1.08, 0.07, 1.5, 0.02), { c: "#fbf7ea", r: 0.9 }, [s * 0.55, 0.08, 0], [0, 0, s * 0.03]); for (let i = 0; i < 7; i++) x.pon(caja(0.84 - (i % 3) * 0.16, 0.004, 0.035, 0.001), { c: i ? "#8a93a8" : "#e8502f", r: 0.9 }, [s * 0.55 - (i % 3) * 0.08, 0.13 + s * 0, -0.52 + i * 0.17], [0, 0, s * 0.03]); }
      for (let i = 0; i < 9; i++) x.pon(new THREE.TorusGeometry(0.05, 0.012, 6, 14), ACERO, [0, 0.11, -0.64 + i * 0.16]);
      x.pon(cilindro(0.04, 0.04, 1.2, 8), { c: "#ffb000", r: 0.5 }, [0.5, 0.2, 0.25], [Math.PI / 2, 0, 0.9]); x.pon(cilindro(0.04, 0.004, 0.14, 8), { c: "#e9c99a", r: 0.8 }, [-0.02, 0.2, 0.625], [Math.PI / 2, 0, 0.9]);
    });
    suelto("foco", (x) => { x.pon(ampolla(24, 30).translate(0, -0.72, 0).scale(0.55, 0.55, 0.55), { c: "#f6edd8", r: 0.08, emi: 10.25 }, [0, 0.36, 0], [Math.PI / 2, 0, 0.35]); const a = [Math.sin(0.35), -Math.cos(0.35)]; for (let i = 0; i < 4; i++) x.pon(new THREE.TorusGeometry(0.155 - i * 0.008, 0.03, 8, 24), { c: "#aeb4bd", r: 0.3, m: 0.7 }, [a[0] * (0.05 + i * 0.07), 0.34, a[1] * (0.05 + i * 0.07)], [0, 0.35, 0]); x.pon(bola(0.12, 14, 10), { c: "#22252c", r: 0.4 }, [a[0] * 0.3, 0.34, a[1] * 0.3]); });
    suelto("enchufe", (x) => { const q: P3[] = [[0, 0.1, 0], [0.35, 0.07, 0.25], [0.8, 0.05, 0.12], [1.15, 0.05, 0.45], [1.9, 0.05, 0.5], [3.2, 0.05, 0.9]]; x.pon(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(q.map((p) => new THREE.Vector3(...p))), 50, 0.045, 10), { c: "#f3eee2", r: 0.5 }); x.pon(caja(0.42, 0.2, 0.3, 0.06), { c: "#fbf7ee", r: 0.4 }, [-0.12, 0.1, 0]); for (const s of [-1, 1]) x.pon(caja(0.22, 0.05, 0.02, 0.004), ACERO, [-0.42, 0.1, s * 0.08]); });
    suelto("plato", (x) => { x.pon(torno([[0.001, 0.02], [0.34, 0.02], [0.62, 0.1], [0.66, 0.12], [0.6, 0.13], [0.33, 0.06], [0.001, 0.06]], 40), { c: "#f4efe3", r: 0.25 }); for (let i = 0; i < 5; i++) { const a = i * 1.257; x.pon(cilindro(0.2, 0.2, 0.07, 24), { c: ["#d59a4e", "#c98a3e"][i % 2], r: 0.9 }, [Math.cos(a) * 0.24, 0.12 + (i % 2) * 0.05, Math.sin(a) * 0.24], [0.1, 0, 0.1]); for (let k = 0; k < 5; k++) x.pon(bola(0.024, 8, 6), { c: "#4a2a17", r: 0.6 }, [Math.cos(a) * 0.24 + Math.cos(k * 2.4) * 0.1, 0.165 + (i % 2) * 0.05, Math.sin(a) * 0.24 + Math.sin(k * 2.4) * 0.1]); } });
    m.prepara();
  }
  if (hay("interior").length) m.grupo("t_casa", casaAbierta(), 1, { clase: "casa" });
  for (const [k, p] of hay("relieve")) {
    p.paises?.forEach((q, i) => { const g = pais(p, q.d); if (g) m.grupo(`t_pais${k}_${i}`, g, 1); });
    m.grupo(`t_mar${k}`, new Pieza().pon(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), { c: "#1f8fd0", r: 0.35 }).junta(), 1, { sombra: false, clase: "mar" });
  }
}

/** Un resplandor que mira a la cámara. */
export function brilla(m: Elenco, e: Estado, [x, y, z]: P3, mide: number, color: string, k: number) {
  const g = m.g.t_halo;
  const i = g.cuantos;
  if (i >= g.max) return;
  const [dx, dy, dz] = [0, 1, 2].map((a) => e.cam.pos[a] - [x, y, z][a]);
  const d = Math.hypot(dx, dy, dz);
  const a = mide * 0.16;
  g.pinta(i, color, undefined, undefined, "#ffffff", k);
  g.pon(i, mat(x + (dx / d) * a, y + (dy / d) * a, z + (dz / d) * a, Math.atan2(dx, dz), mide, -Math.asin(dy / d)));
}
const AMBAR = "#ffb13d";

/** El humo de las dos chimeneas de una planta que está en `x`, `z`, `k` veces más grande. */
function humea(m: Elenco, t: number, x: number, z: number, k0 = 1) {
  const h = m.g.t_humo;
  for (const [cx, alto, s] of [[-1.35, 4.3, 0], [-0.55, 3.7, 9]]) for (let k = 0; k < 34; k++) {
    const u = (t * 0.2 + k / 34) % 1;
    const j = h.cuantos;
    h.pinta(j, `#${new THREE.Color("#3c3a40").lerp(new THREE.Color("#a7a4a6"), u).getHexString()}`);
    const w = (0.15 + u * 0.62 + 0.05 * Math.sin(k * 7)) * suave(1, 0.72, u) * k0;
    h.pon(j, mat(x + (cx + u * u * 1.5 + Math.sin(k * 3 + s) * 0.2 * u) * k0, 0.1 + (alto + u * 2.6 + Math.cos(k * 2.3) * 0.16 * u) * k0, z + (-0.75 - u * 3.4 + Math.cos(k * 5 + s) * 0.24 * u) * k0, k, [w, w * 0.9, w]));
  }
}
/** El interruptor de quien prende: en su sitio, junto a su mano. */
export function ponInterruptor(m: Elenco, q: Quien, t: number) {
  const [lado, apaga] = q.hacia ?? [1, 0];
  const l = lado * PALANCA.x;
  const [s, c] = [Math.sin(q.ry), Math.cos(q.ry)];
  const z = PALANCA.z - 0.1;
  const [x, zz] = [q.x + (l * c + z * s) * q.s, q.z + (-l * s + z * c) * q.s];
  m.g.t_poste.pon(0, mat(x, q.y, zz, q.ry, q.s));
  const baja = suave(-0.14, 0.02, t - (q.desde ?? 0));
  const u = apaga ? 1 - baja : baja;
  m.g.t_palanca.pon(0, mat(x + 0.07 * s * q.s, q.y + PALANCA.y * q.s, zz + 0.07 * c * q.s, q.ry, q.s, lerp(0.62, Math.PI - 0.62, u)));
}
/** De dónde le llega la luz a un foco enorme: su planta, que echa humo, y el cable por el que corre. */
export function ponPlanta(m: Elenco, e: Estado, t: number, de: number) {
  m.g.t_planta.pon(0, mat(0, 0.1, 0, 0, PLANTA)); m.g.t_hilo.pon(0, mat(0, 0.1, 0, 0, PLANTA));
  humea(m, t, 0, 0, PLANTA);
  const g = m.g.t_pulso;
  for (let k = 0; k < 7; k++) { const u = (de / 46 + k / 7) % 1; const p = HILO.getPoint(u); const T = HILO.getTangent(u); g.pon(g.cuantos, mat(p.x * PLANTA, 0.1 + (p.y + 0.02) * PLANTA, p.z * PLANTA, Math.atan2(T.x, T.z), [0.15 * PLANTA, 0.15 * PLANTA, 0.34 * PLANTA])); brilla(m, e, [p.x * PLANTA, 0.1 + p.y * PLANTA, p.z * PLANTA], 1.1 * PLANTA, AMBAR, 0.5); }
}

/** Lo que pasa en el cuadro. */
export function ponTaller(m: Elenco, e: Estado, t: number) {
  for (const k of Object.keys(m.g)) if (/^[tp]_/.test(k)) m.g[k].vacia();
  COMUN.uBarre.value = -1e4;
  m.enciende([0, 0, 0], 0);
  const q = e.toma.puesta;
  if (!q) return;
  const { foco, vista, f, antes, primera } = e.puesta as NonNullable<Estado["puesta"]>;
  // Lo que pasa al llegar a una fila por primera vez: se llena, se vacía, se levanta.
  const lleva = f - e.plano.f0;
  const hace = primera && foco >= 0 ? sale((lleva - 3) / 24) : 1;
  const de = f - e.toma.f0;
  const ya = e.toma.f0 ? sale(de / 24) : 1;
  const color = m.color;
  const n = q.filas.length;
  for (const a of letrasDe(q, foco, vista).tablas) {
    const g = m.g.t_tabla;
    m.g.t_marco.pon(m.g.t_marco.cuantos, mat(a.x, a.y, a.z - 0.02, a.ry, [a.w + 0.14, a.h + 0.14, 0.14]));
    g.pon(g.cuantos, mat(a.x, a.y, a.z + 0.03, a.ry, [a.w, a.h, 0.16]));
    if (a.pata !== undefined) for (const s of [-1, 1]) g.pon(g.cuantos, mat(a.x + s * a.w * 0.36, (a.y - a.h / 2 + a.pata) / 2, a.z - 0.1, 0, [0.16, a.y - a.h / 2 - a.pata, 0.14]));
  }
  const persona = (i: number, x: number, y: number, z: number, ry: number, gesto: Gesto, s = 1, hacia?: [number, number], desde?: number) => ponPersonaje(m, { i, x, y, z, ry, gesto, s, hacia, desde }, t);

  if (q.tipo === "desfile") {
    const c = q.cuerpo ?? "tanque";
    const ancho = m.g[`t_base_${c}`].raiz.userData.ancho as (u: number) => number;
    q.filas.forEach((r, i) => {
      const x = i * DESFILE.paso;
      // De un país al siguiente, el nivel sale de donde estaba el de antes.
      const u = i === foco ? lerp(antes !== undefined && antes >= 0 ? q.filas[antes].u : 0, r.u, hace) : r.u;
      m.g[`t_base_${c}`].pon(i, mat(x, 0.1, 0, 0));
      m.g[`t_vidrio_${c}`].pon(i, mat(x, 0.1 + DESFILE.pie, 0));
      const d = m.g[`t_dentro_${c}`];
      d.pinta(i, color); d.camina(i, u * DESFILE.h, 0, 0); d.pon(i, mat(x, 0.1 + DESFILE.pie, 0));
      const v = m.g.t_nivel;
      const a = ancho(Math.max(0.004, u));
      if (u > 0) { v.pinta(i, color); v.pon(i, mat(x, 0.1 + DESFILE.pie + u * DESFILE.h, 0, 0, [a, 1, a])); }
      if (c === "foco" && r.u > 0.1) brilla(m, e, [x, DESFILE.pie + (u * DESFILE.h) / 2, 0], 9 * r.u + 2, AMBAR, 0.5 * r.u);
    });
    // los que pasan por detrás
    for (let k = 0; k < 7; k++) { const L = n * DESFILE.paso + 20; const v = k % 2 ? 1 : -1; const x = ((((k * 7.7 + t * 1.15 * v) % L) + L) % L) - 10; persona(40 + k, x, 0.12, -4.5 - (k % 3) * 1.3, v * 1.57, "anda", 1); }
  } else if (q.tipo === "causa") {
    const llego = de > 34 || !e.toma.f0;
    q.filas.forEach((r, i) => {
      const x = enFila(q, i, CAUSA.paso);
      const o = r.origen ?? "termica";
      const g = m.g[`t_${o}`];
      g.pon(g.cuantos, mat(x, 0.1, CAUSA.z));
      m.g[`t_cable${e.k}_${i}`].pon(0, mat(0, 0.1, 0));
      if (o === "viento") for (const [a, b, s, k] of [[-1.15, -0.5, 0.1, 0], [0.15, -0.9, 0.125, 1], [1.3, -0.3, 0.095, 2]]) m.molino(7600 + i * 4 + k, mat(x + a, 0.55, CAUSA.z + b, 0.15, s), t * 1.6);
      if (o === "termica") humea(m, t, x, CAUSA.z);
      if (o === "rio") for (let k = 0; k < 90; k++) { const u = (t * 0.9 + azar(k, 4)) % 1; const h = m.g.t_gota; const s = (k % 3) - 1; h.pon(h.cuantos, mat(x + s + (azar(k, 5) - 0.5) * 0.7, 0.45 + 2.2 * (1 - u * u), CAUSA.z + 0.1 + u * 0.72, 0, 0.035 + 0.05 * u)); }
      // lo que corre por el cable, tan ancho como su parte
      const c = camino(q, i);
      const w = grueso(q, i);
      const nn = 9;
      for (let k = 0; k < nn; k++) { const u = (t * 0.22 + k / nn) % 1; if (!llego && u > de / 34) continue; const p = c.getPoint(u); const h = m.g.t_pulso; const T = c.getTangent(u); h.pon(h.cuantos, mat(p.x, p.y + 0.1, p.z, Math.atan2(T.x, T.z), [w * 1.12 + 0.012, w * 1.12 + 0.012, w * 1.2 + 0.24])); brilla(m, e, [p.x, p.y + 0.1, p.z], w * 5 + 0.7, AMBAR, 0.5); }
    });
    // De cerca de una maqueta, lo de en medio estorba.
    if (foco >= 0 && foco < n) return;
    m.g.t_peana.pon(0, mat(0, 0.1, CAUSA.destino));
    const [s, y] = [CAUSA.alto / 2.2, 0.6];
    if (q.cuerpo === "casa") m.pon("casa", 7710, mat(0, y, CAUSA.destino, 0.3, 0.46), { luz: llego });
    else { m.pon("foco", 7700, mat(0, y, CAUSA.destino, 0, s), { luz: llego }); if (llego) brilla(m, e, [0, y + s * 1.45, CAUSA.destino], 10, AMBAR, 0.36); }
  } else if (q.tipo === "mesa") {
    const Y = MESA.y;
    m.g.t_mesa.pon(0, mat(0, Y, 0));
    m.enciende([0, Y + 2.2, 2.6], lerp(0, q.cuerpo === "luz" ? 15 : 9, suave(1.6, 2.6, e.hora)));
    const cam = (e.puesta as NonNullable<Estado["puesta"]>).abre;
    const uno = foco >= 0 && foco < n;
    for (const [id, sx, sy, gira, k] of (m.w < m.h ? [["cuaderno", 0.66, 0.86, 0.22, 1], ["taza", 0.15, uno ? 0.99 : 0.79, 0.5, 1], ["plato", uno ? 0.5 : 0.22, uno ? 1.04 : 0.95, 0, 1], ["foco", 0.9, uno ? 0.84 : 0.77, 0.4, 0.95], ["enchufe", 0.52, 0.765, 0.1, 0.8]] : [["cuaderno", 0.72, 0.94, 0.2, 0.9], ["taza", 0.36, 0.88, 0.5, 1], ["plato", 0.14, 0.9, 0, 1], ["foco", 0.94, 0.84, 0.4, 0.95], ["enchufe", 0.48, 0.97, 0.1, 0.8]]) as [string, number, number, number, number][]) { const p = toca(cam, sx, sy, m.w / m.h, Y); if (p) m.g[`t_cosa_${id}`].pon(0, mat(p[0], Y, p[2], gira, k)); }
    const suelta = m.g.t_suelta;
    q.filas.forEach((r, i) => {
      const x = enFila(q, i, pasoMesa(q));
      m.g.t_frasco.pon(i, mat(x, Y, 0));
      // La tapa cae y cierra; quien se llena a la vista espera destapado.
      const cae = vista === "corcho" ? 1 - lim((lleva - 6) / 13) ** 2 : i === foco && primera ? 1 - lim((lleva - 18) / 9) ** 2 : 0;
      m.g.t_corcho.pon(i, mat(x, Y + cae * 2.6, 0, 0, 1, cae * 0.5));
      const alto = r.u * (i === foco ? hace : ya) * MESA.h * 0.8;
      if (q.cuerpo === "luz") { const d = m.g.t_fuego; d.camina(i, alto + 0.02, 0, 0); d.pinta(i, AMBAR, undefined, undefined, undefined, 2.5); d.pon(i, mat(x, Y, 0)); brilla(m, e, [x, Y + alto / 2 + 0.1, 0], 1.6 + 2.6 * r.u, AMBAR, 0.35 + 0.4 * r.u); return; }
      const capas = Math.round(alto / (MESA.grueso * 1.35));
      for (let c = 0; c < capas && suelta.cuantos < 1250; c++) for (let k = 0; k < 8; k++) { const [a, d] = [k ? (k / 7) * 6.283 + c * 0.63 : 0, k ? 0.47 + azar(c * 8 + k, 2) * 0.06 : 0.05]; suelta.pon(suelta.cuantos, mat(x + Math.cos(a) * d, Y + 0.06 + (c + 0.5) * MESA.grueso * 1.35, Math.sin(a) * d, a, 1, (azar(c * 8 + k, 3) - 0.5) * 0.34, (azar(c * 8 + k, 4) - 0.5) * 0.34)); }
    });
    for (let k = 0; k < 34; k++) { const [x, z] = [(azar(k, 11) - 0.5) * 8.4, 1.9 + azar(k, 12) * 0.7]; const pila = k % 4 ? 1 : 2 + Math.floor(azar(k, 13) * 5); for (let j = 0; j < pila; j++) suelta.pon(suelta.cuantos, mat(x + azar(k * 9 + j, 14) * 0.05, Y + MESA.grueso * (j + 0.5), z, k + j, 1)); }
    const mayor = q.filas.reduce((a, r, i) => (r.u > q.filas[a].u ? i : a), 0);
    const [nx, ny, nz] = asomado(q);
    const visto = foco >= 0 && foco < n ? foco : mayor;
    persona(1, nx, ny, nz, 0, vista === "cara" ? "celebra" : "sorpresa", 3, [lim((enFila(q, visto, pasoMesa(q)) - nx) * 0.7, -1, 1), 0]);
    // Una guirnalda de luces detrás: fuera de foco son círculos.
    for (let k = 0; k < 26; k++) { const x = (k - 12.5) * 0.92; const y = Y + 4.6 + 0.55 * Math.cos(x * 1.35) + (k % 2 ? 2.1 : 0); const g = m.g.t_fuegos; g.pon(k, mat(x, y, -5.5 - (k % 3) * 2.2, 0, 0.11)); }
  } else if (q.tipo === "interior") {
    m.g.t_casa.pinta(0, "#ffffff", "#ffffff", "#ffffff", "#ffffff", 2.2);
    m.g.t_casa.pon(0, mat(0, 0.1, 0));
    // La vista de calor barre la casa de izquierda a derecha.
    if (q.calor) { const u = suave(0, 1, (de - (e.toma.f0 ? 22 : 8)) / 34); COMUN.uBarre.value = lerp(-CASA.w, CASA.w, u); if (u > 0 && u < 1) for (let k = 0; k < 9; k++) brilla(m, e, [COMUN.uBarre.value, 0.6 + k * 0.72, CASA.l / 2], 1.5, "#9ff0ff", 0.9); }
    q.filas.forEach((r, i) => { const c = r.cuarto ?? "sala"; const o = centroDe(c); COMUN.uCalor.value[i].set(o[0], o[1] + 0.1 + CASA.alto / 2, o[0] + CALIENTA[c], 0.2 + 0.72 * (r.u / Math.max(...q.filas.map((z) => z.u)))); });
    for (let i = n; i < 4; i++) COMUN.uCalor.value[i].set(0, -50, 0, 0);
    const P = CASA.piso + 0.17;
    persona(2, -0.72, P, 0.95, -0.2, "piensa", 1);
    persona(6, 4.0, P, 0.9, -0.3, "senala", 1, [-0.85, 0.25]);
    persona(4, -0.72, P + CASA.alto, 0.9, 0.1, "abanica", 1);
    persona(3, 4.0, P + CASA.alto, 0.9, -0.3, "sorpresa", 1, [-0.5, 0]);
  } else {
    const k = e.k;
    m.g[`t_mar${k}`].pon(0, mat(0, 0.3, 0));
    const caliente = (u: number) => `#${new THREE.Color("#ffd873").lerp(new THREE.Color("#f0442a"), suave(0.05, 0.85, u)).getHexString()}`;
    q.paises?.forEach((p, i) => {
      const g = m.g[`t_pais${k}_${i}`];
      if (!g) return;
      const j = q.filas.findIndex((r) => r.id === p.id);
      const r = q.filas[j];
      const crece = r ? (j === foco && primera ? rebota((lleva + 1) / 18) : e.toma.f0 ? rebota((de - 4 - j * 2) / 20) : 1) : 1;
      g.pinta(0, r ? caliente(r.u) : "#cfd6cf");
      g.pon(0, mat(0, 0.28, 0, 0, [1, r ? 0.17 + (RELIEVE.base + r.u * RELIEVE.sube - 0.17) * crece : 0.2, 1]));
    });
    // Unas lanchas alrededor: el mar se mueve y se ve lo grande que es.
    const c = bulto(q); const [w, l] = [Math.max(...c.map((v) => v[0])), Math.max(...c.map((v) => v[2]))];
    for (let i = 0; i < 7; i++) { const s = i % 2 ? 1 : -1; const z = lerp(-l * 1.1, l * 1.1, ((i / 7 + t * 0.006 * s) % 1 + 1) % 1); m.pon("lancha", 7900 + i, mat(s * (w * 0.62 + azar(i, 3) * w * 0.5), 0.36 + Math.sin(t * 1.6 + i) * 0.03, z, s > 0 ? Math.PI : 0, 0.42, Math.sin(t * 1.3 + i) * 0.03)); }
  }
}

/* ---------- el barrio ---------- */
/** La calle entre las casas que se cuentan: pasto, banquetas, faroles que alumbran, autos que pasan y vecinos. */
export function montaBarrio(m: Elenco) {
  const llano = () => new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.95 }).junta();
  m.grupo("t_pasto", llano(), 2, { sombra: false, orden: 3, clase: "tierra" });
  m.grupo("t_acera", new Pieza().pon(caja(1, 0.16, 1, 0.02), { c: "#cfc8ba", r: 0.9 }, [0, 0.08, 0]).junta(), 40, { sombra: false, orden: 2 });
  m.grupo("t_farol", luminaria(), 24);
  m.grupo("t_charco", llano(), 24, { sombra: false, orden: 7, clase: "luz" });
  m.grupo("t_cebra", new Pieza().pon(caja(0.55, 0.02, 3.4, 0.004), { c: "#f4f0e4", r: 0.8 }).junta(), 12, { sombra: false, orden: 3 });
  m.grupo("t_seto", new Pieza().pon(bola(1, 12, 9), { c: "#ffffff", z: 1, r: 1, ao: (_, y) => lerp(0.5, 1.05, suave(-1, 0.7, y)) }).junta(), 90);
}
export function ponBarrio(m: Elenco, e: Estado, t: number) {
  const q = e.barrio;
  if (!q) return;
  const { x, z0, z1, medio } = q;
  const [l, zc] = [z1 - z0 + 60, (z0 + z1) / 2];
  for (const [i, s] of [-1, 1].entries()) {
    m.g.t_pasto.pinta(i, "#6d9a4e", undefined, undefined, undefined, 0);
    m.g.t_pasto.pon(i, mat(x + s * (medio + 16), 0.12, zc, 0, [29, 1, l]));
    m.g.t_acera.pon(m.g.t_acera.cuantos, mat(x + s * (medio - 0.4), 0.04, zc, 0, [1.9, 1, l]));
  }
  for (let k = 0; z0 + 8 + k * 12.4 < z1; k++) for (const s of [-1, 1]) {
    const z = z0 + 8 + k * 12.4;
    m.g.t_acera.pon(m.g.t_acera.cuantos, mat(x + s * (medio + 1.6), 0.05, z, 0, [2.6, 1, 1.5]));
    if ((k + (s > 0 ? 1 : 0)) % 2 && (e.letrero ? z + 6.2 < e.letrero.z - 4 : true)) { const g = m.g.t_farol; g.pon(g.cuantos, mat(x + s * (medio - 1.1), 0.1, z + 6.2, s > 0 ? Math.PI : 0, 0.72)); const c = m.g.t_charco; c.pinta(c.cuantos, "#ffc46a"); c.pon(c.cuantos, mat(x + s * (medio - 2.6), 0.24, z + 6.2, 0, [11, 1, 11])); brilla(m, e, [x + s * (medio - 2.7), 5.4, z + 6.2], 3.2, "#ffbe5c", e.hora > 2 ? 0.75 : 0); }
    for (let b = 0; b < 4; b++) { const g = m.g.t_seto; if (g.cuantos >= g.max) break; g.pinta(g.cuantos, ["#4f7f3a", "#5f8f45", "#d8587a", "#e9b23a"][Math.floor(azar(k * 9 + b, s + 4) * 4)]); g.pon(g.cuantos, mat(x + s * (medio + 3.5), 0.45, z + (b < 2 ? -3.6 : 2.2) + (b % 2) * 1.1, b, [0.62, 0.55 + azar(k, b) * 0.2, 0.62])); }
  }
  // Un paso de peatones por donde se camina: el asfalto solo no dice nada.
  if (q.cruce !== undefined) for (let i = 0; i < 7; i++) m.g.t_cebra.pon(i, mat(x + (i - 3) * 1.02, 0.1, q.cruce, 0));
  if (q.puente) {
    const p = q.puente;
    const g = m.g.t_acera;
    g.pon(g.cuantos, mat(x, p.y - 1, p.z, 0, [p.w + 3, 6, 3]));
    for (const s of [-1, 1]) { g.pon(g.cuantos, mat(x + s * (p.w / 2 + 0.4), 0, p.z, 0, [1.3, (p.y - 0.6) / 0.16, 2])); brilla(m, e, [x + s * (p.w / 2 + 0.9), p.y + 0.9, p.z + 1.3], 3, "#ffbe5c", e.hora > 2 ? 0.8 : 0); }
  }
  // Detrás de las casas, la colonia: edificios de otra clase, que no se confunden con lo que se cuenta, y árboles entre medias.
  for (let k = 0; k < 22; k++) for (const s of [-1, 1]) {
    const z = z1 + 6 - k * 12.5;
    const a = azar(k, s + 6);
    if (k > 1) m.pon("edificio", 7300 + k * 2 + (s > 0 ? 1 : 0), mat(x + s * (medio + 24 + a * 7 + Math.max(0, k - 12) * 2.5 * (k % 2)), 0.1, z, s * 0.04, [0.62, 0.3 + azar(k, s + 8) * 0.24, 0.62]));
    for (let b = 0; b < 2; b++) m.pon("arbol", 7350 + k * 4 + b * 2 + (s > 0 ? 1 : 0), mat(x + s * (medio + (b ? 14.5 : 4.9) + a * 1.6), 0.1, z + (b ? -5 : 5.8), k, (b ? 1.15 : 0.62) + a * 0.3));
  }
  const L = z1 - z0 + 20;
  for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1; const z = z0 - 5 + ((((i * 19 - t * 5.2 * s) % L) + L) % L); m.pon("auto", 8360 + i, mat(x + s * 1.75, 0.06, z, s > 0 ? Math.PI : 0)); if (e.hora > 2) for (const a of [-0.55, 0.55]) { brilla(m, e, [x + s * 1.75 + a, 0.75, z - s * 2.15], 1.5, s > 0 ? "#ff3a22" : "#fff0c8", 0.8); } }
  for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1; const v = i % 4 < 2 ? 1 : -1; const z = z0 + ((((i * 9.1 + t * 1.2 * v) % L) + L) % L); ponPersonaje(m, { i: 60 + i, x: x + s * (medio - 0.4 + (azar(i, 5) - 0.5) * 0.7), y: 0.2, z, ry: v > 0 ? 0 : Math.PI, s: 1, gesto: "anda" }, t); }
}
