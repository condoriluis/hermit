/** Lo que le da sentido a una cifra: la gasolinera, la estación, el mercado… La tarima la sostiene y a su alrededor pasa lo que
 *  cuenta. Nada lleva marca ni letrero. En metros; el frente mira a +z. */
import * as THREE from "three";
import { azar, lerp } from "./cuentas.ts";
import type { Elenco } from "./elenco.ts";
import { bola, caja, cilindro, conDetalle, mat, piel, Pieza, tubo, type P3, type Pinta } from "./motor.ts";
import { MEDIDAS, type Con, type Estado, type Tarima } from "./plan.ts";

const BLANCO: Pinta = { c: "#f6f2e8", r: 0.45 };
const ACERO: Pinta = { c: "#4a525c", r: 0.4, m: 0.5 };
const VIDRIO: Pinta = { c: "#8fb4bd", r: 0.06, m: 0.35 };
const MADERA: Pinta = { c: "#a8794a", r: 0.9 };
const LADRILLO: Pinta = { c: "#b4643f", r: 0.95 };
/** La luz de un techo: prendida de noche. */
const LUZ: Pinta = { c: "#fff0d0", emi: 11.1, r: 0.3 };
const entre = (n: number, w: number) => Array.from({ length: n }, (_, i) => (n > 1 ? (i / (n - 1) - 0.5) * w : 0));

const HACE: Record<Con, (t: Tarima) => Pieza> = {
  gasolinera({ w, l, alto }) {
    const p = new Pieza();
    p.pon(caja(w, 0.95, l, 0.12), BLANCO, [0, alto - 0.475, 0]);
    p.pon(caja(w + 0.08, 0.34, l + 0.08, 0.05), { c: "#e0452b", r: 0.35 }, [0, alto - 0.3, 0]);
    p.pon(caja(w + 0.1, 0.09, l + 0.1, 0.02), { c: "#ffc21f", r: 0.4 }, [0, alto - 0.58, 0]);
    for (const x of entre(4, w - 3.4)) for (const z of [-l * 0.3, 0, l * 0.3]) p.pon(caja(1.3, 0.05, 0.6, 0.02), LUZ, [x, alto - 0.97, z]);
    const islas = w > 13 ? 3 : 2;
    for (const x of entre(islas, w - 5.4)) {
      p.pon(caja(1.3, 0.2, l * 0.78, 0.08), { c: "#d9d4c6", r: 0.9 }, [x, 0.3, 0]);
      for (const z of [-l * 0.3, l * 0.3]) p.pon(cilindro(0.17, 0.17, alto - 1, 14), BLANCO, [x, alto / 2 - 0.3, z]);
      for (const z of [-1.3, 1.3]) {
        p.pon(caja(0.72, 1.75, 1, 0.1), { c: "#e0452b", r: 0.35 }, [x, 1.27, z]);
        p.pon(caja(0.76, 0.5, 0.9, 0.05), BLANCO, [x, 2.05, z]);
        for (const s of [-1, 1]) {
          p.pon(caja(0.05, 0.42, 0.62, 0.02), { c: "#1d2b33", r: 0.15, emi: 0 }, [x + s * 0.37, 1.72, z]);
          p.pon(tubo([[x + s * 0.4, 1.35, z + 0.34], [x + s * 0.62, 0.75, z + 0.42], [x + s * 0.5, 0.5, z + 0.1], [x + s * 0.42, 1.2, z - 0.2]], [[0.03, 0.03], [0.03, 0.03], [0.03, 0.03], [0.045, 0.045]], 7, 5), { c: "#1b1d21", r: 0.6 });
        }
      }
    }
    // la tienda del fondo
    const [tw, tz] = [w * 0.66, -l / 2 - 7];
    p.pon(caja(tw, 3.7, 5, 0.08), BLANCO, [0, 1.85, tz]);
    p.pon(caja(tw + 0.5, 0.5, 5.6, 0.06), { c: "#e0452b", r: 0.4 }, [0, 3.8, tz]);
    for (const x of entre(Math.round(tw / 1.9), tw - 1.9)) { p.pon(caja(1.66, 2.5, 0.08, 0.03), { c: "#ffe2ac", emi: 10.75, r: 0.12 }, [x, 1.45, tz + 2.52]); p.pon(caja(0.1, 2.6, 0.14, 0.02), ACERO, [x + 0.9, 1.45, tz + 2.54]); }
    for (const x of entre(5, tw - 2.6)) for (const y of [0.55, 1.05, 1.55]) p.pon(caja(1.1, 0.3, 0.03, 0.01), { c: ["#e8731c", "#2f8f6b", "#c9251f", "#3b8df2"][Math.floor(azar(x * 7 + 50, y * 3) * 4)], r: 0.7 }, [x, y, tz + 2.58]);
    return p;
  },
  estacion({ w, l, alto }) {
    const p = new Pieza();
    p.pon(caja(w, 0.85, l, 0.08), { c: "#cfc9bb", r: 0.9 }, [0, 0.42, 0]);
    p.pon(caja(w + 0.06, 0.16, l + 0.06, 0.03), { c: "#ffc21f", r: 0.6 }, [0, 0.8, 0]);
    p.pon(caja(w + 1, 0.3, l + 1.2, 0.12), BLANCO, [0, alto - 0.15, 0]);
    p.pon(caja(w + 1.05, 0.12, l + 1.25, 0.04), { c: "#1f6fe0", r: 0.4 }, [0, alto - 0.22, 0]);
    for (const x of entre(6, w - 2)) p.pon(caja(1.5, 0.05, 0.35, 0.02), LUZ, [x, alto - 0.34, 0]);
    const n = Math.round(w / 2.2);
    entre(n + 1, w - 0.3).forEach((x, i) => {
      for (const z of [-l / 2 + 0.12, l / 2 - 0.12]) p.pon(caja(0.11, alto - 1.1, 0.11, 0.03), ACERO, [x, 0.85 + (alto - 1.1) / 2, z]);
      if (i === n || i % 3 === 1) return;
      const a = (w - 0.3) / n;
      // El vidrio solo llega a la mitad: se ve a quien espera.
      for (const z of [-l / 2 + 0.12, l / 2 - 0.12]) { p.pon(caja(a - 0.2, 0.72, 0.05, 0.02), VIDRIO, [x + a / 2, 1.3, z]); p.pon(caja(a - 0.1, 0.07, 0.08, 0.02), ACERO, [x + a / 2, 1.7, z]); }
    });
    for (const s of [-1, 1]) p.pon(piel([[[s * w / 2, 0.84, -1.4], [s * w / 2, 0.84, 1.4]], [[s * (w / 2 + 4.2), 0.02, -1.4], [s * (w / 2 + 4.2), 0.02, 1.4]]] as P3[][], false, false), { c: "#bfb9ab", r: 0.95 });
    return p;
  },
  parada({ w, l, alto }) {
    const p = new Pieza();
    p.pon(caja(w + 0.3, 0.14, l + 0.3, 0.05), BLANCO, [0, alto - 0.07, 0]);
    p.pon(caja(w + 0.34, 0.07, l + 0.34, 0.02), { c: "#1f6fe0", r: 0.4 }, [0, alto - 0.1, 0]);
    for (const x of entre(Math.max(2, Math.round(w / 2.4)), w * 0.6)) p.pon(caja(0.9, 0.03, 0.2, 0.01), LUZ, [x, alto - 0.155, 0.2]);
    const n = Math.max(2, Math.round(w / 1.3));
    entre(n + 1, w - 0.1).forEach((x, i) => {
      p.pon(caja(0.07, alto - 0.1, 0.07, 0.02), ACERO, [x, alto / 2 - 0.05, -l / 2 + 0.1]);
      if (i < n) p.pon(caja((w - 0.1) / n - 0.1, 1.7, 0.03, 0.01), VIDRIO, [x + (w - 0.1) / n / 2, 1.25, -l / 2 + 0.1]);
    });
    for (const s of [-1, 1]) p.pon(caja(0.08, alto - 0.1, 0.08, 0.02), ACERO, [s * (w / 2 - 0.06), alto / 2 - 0.05, l / 2 - 0.15]);
    for (const y of [0.5, 0.56]) p.pon(caja(w * 0.7, 0.05, 0.42, 0.02), MADERA, [0, y, -l / 2 + 0.45]);
    for (const x of entre(3, w * 0.6)) p.pon(caja(0.06, 0.5, 0.36, 0.02), ACERO, [x, 0.25, -l / 2 + 0.45]);
    return p;
  },
  mercado({ w, l, alto }) {
    const p = new Pieza();
    p.pon(caja(w, 0.2, l * 0.7, 0.05), MADERA, [0, alto - 0.1, -l * 0.12]);
    const n = Math.max(2, Math.round(w / 3.2));
    for (const x of entre(n + 1, w - 0.3)) for (const z of [-l / 2 + 0.15, l / 2 - 0.5]) p.pon(caja(0.16, alto, 0.16, 0.03), MADERA, [x, alto / 2, z]);
    // el toldo a rayas, que cae hacia la gente
    const k = Math.round(w / 0.62);
    for (let i = 0; i < k; i++) {
      const [a, b] = [(i / k - 0.5) * (w + 0.5), ((i + 1) / k - 0.5) * (w + 0.5)];
      const c: Pinta = { c: i % 2 ? "#fbf4e4" : "#d8402c", r: 0.85 };
      p.pon(piel([[[a, alto - 0.05, l * 0.2], [b, alto - 0.05, l * 0.2]], [[a, alto - 0.62, l / 2 + 0.95], [b, alto - 0.62, l / 2 + 0.95]], [[a, alto - 0.98, l / 2 + 0.97], [(a + b) / 2, alto - 1.06, l / 2 + 0.97], [b, alto - 0.98, l / 2 + 0.97]].filter((_, q) => q !== 1)] as P3[][], false, false, 0.3), c);
    }
    for (const x of entre(n, w - w / n)) p.pon(bola(0.15, 12, 8), { c: "#fff0c8", emi: 11.5 }, [x, alto - 0.5, 0.1]);
    for (const [y, z] of [[0.62, l / 2 - 0.35], [0.95, l / 2 - 1.15]]) p.pon(caja(w - 0.7, 0.12, 0.95, 0.03), MADERA, [0, y, z]);
    p.pon(caja(w - 0.8, 0.6, 1.7, 0.03), { c: "#7d5a38", r: 0.95 }, [0, 0.31, l / 2 - 0.85]);
    return p;
  },
  dinero({ w, l }) {
    return new Pieza().pon(caja(w + 1.2, 0.14, l + 1.2, 0.05), { c: "#c9a25a", r: 0.5, m: 0.2 }, [0, 0.07, 0]);
  },
  cosecha({ w, l, alto }) {
    const p = new Pieza();
    const [a, h] = [1.72, alto / 3];
    for (let f = 0; f < 3; f++) {
      const n = Math.max(1, Math.round((w + 0.6) / a) - (f === 2 ? 0 : 0));
      entre(n, (n - 1) * a).forEach((x, i) => {
        for (const z of [-l / 4, l / 4]) {
          const o = (azar(i + f * 9, 5) - 0.5) * 0.07;
          const X = x + (f % 2 ? a * 0.22 : 0) + o;
          const t = 0.86 + azar(i, f + 7) * 0.24;
          p.pon(caja(a - 0.05, h - 0.03, l / 2 - 0.03, 0.09), { c: "#d8b35c", r: 1, ao: (q, y) => t * (0.84 + 0.22 * Math.sin(q * 41 + y * 17)) }, [X, h * (f + 0.5), z + o]);
          for (const s of [-0.42, 0.42]) p.pon(caja(0.035, h, l / 2, 0.01), { c: "#8a5a2c", r: 0.9 }, [X + s, h * (f + 0.5), z + o]);
        }
      });
    }
    return p;
  },
  hogar({ w, l, alto }) {
    const p = new Pieza();
    const largo = w + 3;
    const [n, filas] = [Math.round(largo / 0.5), 7];
    p.pon(caja(largo, alto - 0.12, l - 0.06, 0.02), { c: "#d8c7ac", r: 0.95 }, [0, (alto - 0.12) / 2, 0]);
    for (let f = 0; f < filas; f++) for (let i = 0; i < n; i++) {
      const x = ((i + (f % 2 ? 0.5 : 0)) / n - 0.5) * largo + 0.12;
      const t = 0.8 + azar(i, f) * 0.35;
      if (Math.abs(x) < largo / 2 - 0.15) p.pon(caja(0.46, 0.135, l, 0.02), { ...LADRILLO, ao: () => t }, [x, 0.1 + f * 0.162, 0]);
    }
    p.pon(caja(largo + 0.2, 0.13, l + 0.2, 0.04), { c: "#efe3cb", r: 0.8 }, [0, alto - 0.065, 0]);
    for (const s of [-1, 1]) { p.pon(caja(1, alto + 0.7, l + 0.3, 0.06), { c: "#efe3cb", r: 0.85 }, [s * (largo / 2 + 0.4), (alto + 0.7) / 2, 0]); p.pon(bola(0.34, 14, 10), { c: "#fff0c8", emi: 11.3 }, [s * (largo / 2 + 0.4), alto + 1, 0]); }
    return p;
  },
};

/** Un huacal con su fruta, del color de cada ejemplar. */
function huacal(): THREE.BufferGeometry {
  const p = new Pieza();
  for (const s of [-1, 1]) for (const y of [0.08, 0.24]) { p.pon(caja(0.94, 0.12, 0.03, 0.01), MADERA, [0, y, s * 0.3]); p.pon(caja(0.03, 0.12, 0.6, 0.01), MADERA, [s * 0.46, y, 0]); }
  p.pon(caja(0.9, 0.03, 0.58), MADERA, [0, 0.03, 0]);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 2; k++) {
    if (k && (i === 0 || i === 5 || j === 0 || j === 3)) continue;
    p.pon(bola(0.085, 9, 7), { c: "#ffffff", z: 1, r: 0.45, ao: () => 0.85 + azar(i * 4 + j, k) * 0.3 }, [(i - 2.5) * 0.15, 0.27 + k * 0.1 + azar(i, j) * 0.03, (j - 1.5) * 0.145]);
  }
  return p.junta();
}
/** Una mata de maíz. */
function mata(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.03, 0.02, 1.9, 5), { c: "#ffffff", z: 1, r: 0.9 }, [0, 0.95, 0]);
  for (let i = 0; i < 7; i++) {
    const [a, y, L] = [i * 2.5, 0.35 + i * 0.21, 0.8 - i * 0.04];
    const q = (u: number, h: number, g: number): P3[] => [[Math.cos(a) * u - Math.sin(a) * g, h, Math.sin(a) * u + Math.cos(a) * g], [Math.cos(a) * u + Math.sin(a) * g, h, Math.sin(a) * u - Math.cos(a) * g]];
    p.pon(piel([q(0.02, y, 0.03), q(L * 0.45, y + 0.34, 0.055), q(L * 0.8, y + 0.22, 0.04), q(L, y - 0.05, 0.005)], false, false), { c: "#ffffff", z: 1, r: 0.8, ao: (x, _, z) => lerp(0.72, 1.15, Math.min(1, Math.hypot(x, z) * 1.5)) });
  }
  p.pon(cilindro(0.055, 0.035, 0.26, 7), { c: "#e9bd3e", r: 0.7 }, [0.07, 1.02, 0.03], [0, 0, -0.35]);
  p.pon(cilindro(0.05, 0.01, 0.3, 5), { c: "#cfae62", r: 1 }, [0, 2, 0]);
  return p.junta();
}
/** Lo ancho del sembrado de delante y las rayas de un paso de cebra, para el lugar. */
export const FRUTAS = ["#e0452b", "#ff9d1f", "#8fbf3a", "#ffcb3d", "#7a2f6b", "#d8402c", "#4f9a3c"];

/** Lo que se hace una vez: la tarima de cada toma que la lleva y lo que la acompaña. */
export function montaTramoya(m: Elenco, tarimas: (Tarima | undefined)[]) {
  tarimas.forEach((t, k) => { if (t) m.grupo(`tarima${k}`, HACE[t.con](t).junta(), 1); });
  const hay = new Set(tarimas.flatMap((t) => (t ? [t.con] : [])));
  if (hay.has("mercado") || hay.has("cosecha")) m.grupo("huacal", [{ geo: huacal(), desde: 40 }, { geo: conDetalle(0.6, huacal), desde: 0 }], 90);
  if (hay.has("cosecha")) {
    m.grupo("mata", mata(), 860, { orden: 2 });
    m.grupo("surco", new Pieza().pon(cilindro(0.5, 0.5, 1, 10), { c: "#ffffff", z: 1, r: 1, ao: (x, _, z) => 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - 4 * x * x)) + 0 * z }, [0, 0, 0], [Math.PI / 2, 0, 0]).junta(), 40, { orden: 2 });
  }
}

/** Hasta dónde llega el piso de la tarima hacia quien mira; después va la calle, si cabe. */
export const ORILLA = (t: Tarima) => t.z + t.l / 2 + (t.poca ? 4.6 : t.con === "gasolinera" ? 3.5 : 6);
export const CRUCE = 34;

/** Todo lo que rodea la cifra, en cada cuadro. */
export function ponTramoya(m: Elenco, e: Estado, t: number) {
  for (const k of Object.keys(m.g)) if (/^(tarima|huacal|mata|surco)/.test(k)) m.g[k].vacia();
  const q = e.tarima;
  if (!q) return;
  const ciudad = m.g.asfalto !== undefined;
  const piso = ciudad ? 0.18 : 0.06;
  m.g[`tarima${e.k}`].pon(0, mat(q.x, piso, q.z));
  const s = e.plano.lado;
  const frente = q.z + q.l / 2;
  const n = { persona: 8200, auto: 8300, bus: 8400, billete: 8500, moneda: 8700, casa: 8900, arbol: 8950, camion: 8980 };
  const gente = (x: number, z: number, ry: number, k = 1, y = piso) => m.pon("persona", n.persona++, mat(q.x + x, y, z, ry + Math.sin(t * 0.8 + x) * 0.06, [k, k * (1 + 0.004 * Math.sin(t * 2.1 + x)), k], 0, Math.sin(t * 0.8 + x * 3) * 0.012));
  const pasa = (x: number, z: number, v: number, largo: number, k = 1) => { const u = x + t * v; m.pon("persona", n.persona++, mat(q.x + ((((u + largo / 2) % largo) + largo) % largo) - largo / 2, piso, z, v > 0 ? Math.PI / 2 : -Math.PI / 2, k), { pasos: (t * Math.abs(v)) / 0.72 + x }); };
  const fruta = (x: number, y: number, z: number, i: number, ry = 0) => { const g = m.g.huacal; g.pinta(g.cuantos, FRUTAS[i % FRUTAS.length]); g.pon(g.cuantos, mat(q.x + x, piso + y, z, ry, 1.15)); };
  const fajos = (x: number, z: number, alto: number, ry = 0) => { const { h } = MEDIDAS.billete; for (let i = 0; i < alto; i++) m.pon("billete", n.billete++, mat(q.x + x + (azar(i, x * 9 + 40) - 0.5) * 0.06, piso + 0.14 + i * h, z, ry + (azar(i, z * 7 + 90) - 0.5) * 0.05)); };
  const monedas = (x: number, z: number, alto: number) => { const { h } = MEDIDAS.moneda; for (let i = 0; i < alto; i++) m.pon("moneda", n.moneda++, mat(q.x + x + (azar(i, x * 5 + 33) - 0.5) * 0.12, piso + i * h, z + (azar(i, 6) - 0.5) * 0.1, i)); };

  if (q.con === "gasolinera") {
    const sitios = (q.w > 13 ? 3 : 2) - 1;
    for (let i = 0; i <= sitios; i++) {
      const x = (i / sitios - 0.5) * (q.w - 5.4) + 1.95;
      if (i !== 1) m.pon("auto", n.auto++, mat(q.x + x, piso, q.z + (i ? -0.6 : 0.9), i ? 0.02 : Math.PI));
      gente(x - 1.15, q.z + (i ? 1.9 : -1.7), i ? 1.9 : -1.2);
    }
    m.pon("auto", n.auto++, mat(q.x - s * (q.w / 2 + 2.6), piso, q.z + 3, 0.35 * s));
    gente(-s * (q.w / 2 - 0.9), frente + 1.2, 0.3); gente(-s * (q.w / 2 - 1.8), frente + 1.5, -0.6, 0.97);
    pasa(3, frente + 2.4, 1.2, 46);
  } else if (q.con === "estacion") {
    for (let i = 0; i < 15; i++) gente((azar(i, 61) - 0.5) * (q.w - 2), q.z + (azar(i, 62) - 0.5) * (q.l - 1.4), azar(i, 63) * 6.3, 0.95 + azar(i, 64) * 0.1, piso + 0.85);
    m.pon("bus", n.bus++, mat(q.x - s * 4, 0.02, q.z - q.l / 2 - 2.2, Math.PI / 2));
    for (let i = 0; i < 7; i++) pasa(i * 9.3, frente + 1.3 + (i % 3) * 1.1, i % 2 ? 1.25 : -1.15, 60);
    gente(s * (q.w / 2 - 3), frente + 2, -0.5); gente(s * (q.w / 2 - 3.9), frente + 2.2, 0.7, 0.96);
  } else if (q.con === "parada") {
    m.pon("bus", n.bus++, mat(q.x - s * 3.4, 0.02, q.z - 4.2, Math.PI / 2), { grupo: "#f1efe6" });
  } else if (q.con === "mercado") {
    const k = Math.floor((q.w - 1) / 1.12);
    for (let i = 0; i < k; i++) for (let j = 0; j < 2; j++) fruta((i - (k - 1) / 2) * 1.12, j ? 1.01 : 0.68, frente - (j ? 1.15 : 0.35), Math.floor(i / 2) + j * 3, 0);
    for (const x of [-0.34, 0.02, 0.33]) gente(x * q.w, q.z - q.l / 2 + 0.45, 0.2 - x, 1);
    const van = [[-0.42, 1.5, 2.9], [-0.33, 1.9, 3.4], [-0.34, 1.35, 2.7, 0.66], [0.3, 1.6, 3.3], [0.39, 1.4, 2.6], [0.46, 2.5, -0.4]];
    for (const [x, z, ry, es = 1] of van) gente(x * q.w, frente + z, ry, es);
    for (let i = 0; i < 4; i++) fruta(s * (q.w / 2 + 1 + (i % 2) * 1.15), i > 1 ? 0.4 : 0, frente - 0.3, i + 2, 0.1);
    for (let i = 0; i < 3; i++) pasa(i * 13 + 4, frente + 3.6 + i * 0.5, i % 2 ? 1.15 : -1.2, 44);
  } else if (q.con === "dinero") {
    const { w: bw, l: bl } = MEDIDAS.billete;
    const cols = Math.ceil(q.w / (bw + 0.08));
    for (let i = 0; i < cols; i++) for (const z of [-0.5, 0.5]) fajos((i - (cols - 1) / 2) * (bw + 0.08), q.z + z * (bl + 0.12), Math.round(q.alto / MEDIDAS.billete.h) - 0);
    // A los lados y delante, cada vez más bajas: la cifra no se tapa.
    [[-0.56, 0.6, 9], [-0.68, 2, 6], [0.57, 0.5, 10], [0.7, 1.7, 7], [-0.44, 3.1, 4], [0.42, 3, 5], [0.24, 4.3, 2], [-0.22, 4.1, 3], [0.6, 4, 3], [-0.62, 4.4, 2]].forEach(([x, z, a]) => monedas(x * q.w, frente + z, a));
    fajos(0.02 * q.w, frente + 3, 2, 0.25); fajos(-0.84 * q.w, frente + 0.6, 4, 0.5); fajos(0.86 * q.w, frente + 0.9, 3, -0.4);
    gente(-s * 0.95 * q.w, frente + 3, s * 1.9); gente(-s * 1.04 * q.w, frente + 3.4, s * 1.7, 0.95);
    for (let i = 0; i < 3; i++) pasa(i * 15, frente + 5.4, i % 2 ? 1.2 : -1.1, 50);
  } else if (q.con === "cosecha") {
    if (!q.poca) {
      m.pon("casa", n.casa++, mat(q.x + s * (q.w / 2 + 7), 0.05, q.z - 9, -s * 0.35));
      m.pon("camion", n.camion++, mat(q.x - s * (q.w / 2 + 4.6), 0.05, q.z - 1.5, s * 0.62));
      for (const [x, z, ry, es = 1] of [[0.36, 1.7, -0.3], [0.44, 1.9, -0.5], [0.4, 2.3, -0.2, 0.62], [-0.4, 1.9, 0.9], [-0.49, 1.5, 1.4]]) gente(s * x * q.w, frente + z, ry * s, es);
    }
    const lado = q.poca ? q.w / 2 + 0.4 : q.w / 2 - 0.6;
    for (let i = 0; i < 9; i++) fruta(-s * (lado - (i % 3) * 1.2 - (q.poca ? -2.4 : 0)), Math.floor(i / 6) * 0.42, frente + 0.55 + (Math.floor(i / 3) % 2) * 0.8, i, azar(i, 3) * 0.2);
    // la milpa: detrás y a los lados, y delante si hay lugar
    const g = m.g.mata;
    const hilera = (z: number, x0: number, x1: number) => { for (let x = x0; x < x1 && g.cuantos < g.max; x += 0.85) { g.pinta(g.cuantos, ["#5f8f35", "#77a33e", "#4d7f30"][Math.floor(azar(Math.round(x * 9), Math.round(z * 5)) * 3)]); const a = azar(Math.round(x * 7), Math.round(z)); g.pon(g.cuantos, mat(q.x + x + a * 0.2, 0.04, z, a * 6.3, 0.85 + a * 0.3, Math.sin(t * 1.3 + x * 0.6) * 0.03)); } };
    for (let i = 0; i < 4; i++) hilera(q.z - q.l / 2 - 3 - i * 1.3, -q.w * 0.5 - 12, q.w * 0.5 + 12);
    // Delante, lo recién sembrado en surcos que llegan hasta quien mira, y la milpa alta solo a los lados.
    if (!q.poca) {
      for (let i = 0; i < 4; i++) for (const k of [-1, 1]) hilera(frente + 3 + i * 1.3, k > 0 ? q.w * 0.62 : -q.w * 0.62 - 9, k > 0 ? q.w * 0.62 + 9 : -q.w * 0.62);
      for (let i = -14; i <= 14; i++) { const u = m.g.surco; u.pinta(u.cuantos, i % 2 ? "#94683c" : "#a07344"); u.pon(u.cuantos, mat(q.x + i * 1.1, 0.02, frente + 20, 0, [0.98, 0.34, 34])); }
      for (let i = -11; i <= 11; i++) for (let j = 0; j < 27 && g.cuantos < g.max; j++) { const a = azar(i + 40, j); g.pinta(g.cuantos, ["#7fb043", "#93bd4c", "#6aa03c"][Math.floor(a * 3)]); g.pon(g.cuantos, mat(q.x + i * 1.1 + a * 0.1, 0.1, frente + 4.4 + j * 1.15, a * 6.3, 0.26 + a * 0.07, Math.sin(t * 1.7 + i + j * 0.5) * 0.05)); }
    }
  } else if (q.con === "hogar") {
    m.pon("casa", n.casa++, mat(q.x + s * (q.w * 0.3), piso - 0.1, q.z - 12, -s * 0.12));
    m.pon("casa", n.casa++, mat(q.x - s * (q.w * 0.62), piso - 0.1, q.z - 14, s * 0.1));
    m.pon("arbol", n.arbol++, mat(q.x - s * (q.w * 0.14), piso, q.z - 8, 1, 0.95));
    m.pon("auto", n.auto++, mat(q.x - s * (q.w / 2 + 4.6), piso, q.z + 1, s * 0.5));
    for (const [x, z, ry, es = 1] of [[0.3, 1.7, -0.2], [0.37, 1.9, -0.5], [0.335, 2.25, -0.3, 0.6], [-0.36, 1.8, 0.8]]) gente(s * x * q.w, frente + z, ry * s, es);
    for (let i = 0; i < 2; i++) pasa(i * 18, frente + 4.2, i ? 1.15 : -1.1, 44);
  }
  if (q.poca || !ciudad) return;
  // la calle de delante: autos y buses que cruzan por debajo de la cifra
  const z0 = ORILLA(q);
  for (let i = 0; i < 9; i++) {
    const v = i % 2 ? 9 : -8;
    const carril = i % 4 === 2 ? 0.083 : [0.25, 0.417, 0.25, 0.417][i % 4];
    const largo = 130;
    const x = ((((i * 31 + azar(i, 51) * 12 + t * v) % largo) + largo) % largo) - largo / 2;
    m.pon(i % 4 === 2 ? "bus" : "auto", (i % 4 === 2 ? n.bus : n.auto) + 40 + i, mat(q.x + x, 0.02, z0 + CRUCE * carril, v > 0 ? Math.PI / 2 : -Math.PI / 2));
  }
}
