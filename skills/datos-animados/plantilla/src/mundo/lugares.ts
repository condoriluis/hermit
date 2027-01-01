/**
 * Los lugares del mundo: el puerto, la ciudad y el campo. Cada uno pone lo que no se mueve, viste cada toma alrededor de lo que
 * se cuenta (nada tapa: lo pregunta a `claro.estorba`) y mueve lo que ambienta, que nunca es de la clase que se cuenta.
 */
import * as THREE from "three";
import { azar, fbm, lerp, lim, ruido, suave } from "./cuentas.ts";
import * as C from "./cosas.ts";
import type { Elenco } from "./elenco.ts";
import { ola } from "./escena.ts";
import * as X from "./modelos.ts";
import { conDetalle, mat, Pieza, type Grupo } from "./motor.ts";
import { CRUCE, ORILLA } from "./tramoya.ts";
import { MUELLE, TRAVESIA, type Claro, type Estado, type Lugar, type Objeto } from "./plan.ts";

export interface Sitio {
  /** La altura del fondo, si tiene mar. */
  mar?: (x: number, z: number) => number;
  /** Lo que no cambia en todo el video. */
  monta(m: Elenco): void;
  /** Lo de alrededor de una toma; `cuenta`, lo que se cuenta en ella. */
  viste?(m: Elenco, c: Claro, e: Estado, cuenta: Set<Objeto>): void;
  mueve(m: Elenco, e: Estado, t: number, cuenta: Set<Objeto>): void;
  /** Cuánta luz llega del cielo, sobre la de la hora: en la calle rebota en las fachadas. */
  cielo?: number;
}

const I = new THREE.Matrix4();
export const VERDES = ["#4c7a35", "#3f6b30", "#5f8a3a", "#6f9444", "#39602f", "#7f9a48"];
export const MUROS = ["#f6e7c8", "#f0c05e", "#e58a5c", "#f7f1e2", "#d9735a", "#8fb9c4", "#f2d3b0", "#e9b0a0", "#fbf3df", "#c9d2a8", "#6fa3b8"];
export const TEJAS = ["#b5552f", "#a8492a", "#c26a3c", "#9c4a30"];
export const POSTIGOS = ["#2f6f6a", "#31506b", "#7a3b2c", "#4f7a4a", "#f3ead8"];
export const de = <T>(l: T[], a: number) => l[Math.floor(a * l.length) % l.length];

/** La tierra en una malla más fina cerca: `malla` dice dónde cae cada punto. */
export function tierra(m: Elenco, [nx, nz]: [number, number], malla: (u: number, v: number) => [number, number], altura: (x: number, z: number) => number, pinta: (c: THREE.Color, x: number, z: number, h: number, pendiente: number) => void) {
  const pos: number[] = [];
  const col: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const [x, z] = malla((i / nx) * 2 - 1, j / nz);
    const h = altura(x, z);
    const c = new THREE.Color();
    pinta(c, x, z, h, Math.hypot(altura(x + 3, z) - h, altura(x, z + 3) - h) / 3);
    pos.push(x, h, z);
    col.push(c.r, c.g, c.b);
  }
  const caras = (k: number) => { const ix: number[] = []; for (let j = 0; j < nz; j += k) for (let i = 0; i < nx; i += k) { const a = j * (nx + 1) + i; const b = a + k * (nx + 1); ix.push(a, a + k, b, a + k, b + k, b); } return ix; };
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(caras(1));
  g.computeVertexNormals();
  g.setAttribute("aP", new THREE.Float32BufferAttribute(new Float32Array((col.length / 3) * 4).map((_, i) => (i % 4 === 2 ? 0.95 : 0)), 4));
  const lejos = g.clone();
  lejos.setIndex(caras(2));
  m.grupo("tierra", g, 1, { sombra: lejos, orden: 4, clase: "tierra" }).pon(0, I);
}
const PASTO = ["#4b7a46", "#74904e", "#857a6b"].map((c) => new THREE.Color(c));
export function pasto(c: THREE.Color, x: number, z: number, _h: number, pendiente: number) {
  c.copy(PASTO[0]).lerp(PASTO[1], lim(fbm(x / 60 + 3, z / 60) * 1.7 - 0.45));
  c.multiplyScalar(0.7 + 0.6 * fbm(x / 14, z / 14, 3));
  c.lerp(PASTO[2], suave(0.55, 1.05, pendiente + 0.35 * (ruido(x / 9, z / 9) - 0.5)));
}

/** Los árboles: los de cerca, con su tronco, y los de lejos, que son copa. */
export const arboles = (m: Elenco, cerca: number, lejos: number) => ({
  cerca: [0, 1].map((k) => m.grupo(`arbol${k}`, [{ geo: X.arbol(k + 5, true), desde: 40 }, { geo: X.arbol(k + 5, true, 2), desde: 14 }, { geo: X.arbol(k + 5, true, 1), desde: 0 }], cerca, { orden: 3 })),
  lejos: [0, 1, 2].map((k) => m.grupo(`bosque${k}`, [{ geo: X.arbol(k, false), desde: 3.6 }, { geo: X.arbol(k, false, 0), desde: 0 }], lejos, { orden: 3 })),
});
export const casas = (m: Elenco, max: number) => [0, 1, 2].map((t) => m.grupo(`casa${t}`, [{ geo: conDetalle(0.6, () => X.casa(t)), desde: 6.5 }, { geo: conDetalle(0.6, () => X.casa(t, true)), desde: 0 }], max, { sombra: X.casa(t, false, true), orden: 2 }));
/** Pone el siguiente de un grupo, si le cabe. */
export const suma = (g: Grupo, q: THREE.Matrix4, ...tintes: (string | undefined)[]) => {
  if (g.cuantos >= g.max) return;
  const i = g.cuantos;
  g.pinta(i, tintes[0], tintes[1], tintes[2]);
  g.pon(i, q);
};
export const bandada = (m: Elenco) => {
  const a = new Pieza();
  for (const l of [-1, 1]) a.pon(new THREE.PlaneGeometry(1, 0.28, 4, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0), { c: "#fbfbf7", r: 0.8 }, [0, 0, 0], [0, l * 0.25, 0.25], [l * 0.75, 1, 1]);
  a.pon(new THREE.SphereGeometry(1, 10, 8), { c: "#ffffff" }, [0, 0, 0], [0, 0, 0], [0.09, 0.08, 0.36]);
  m.grupo("aves", a.junta(), 12, { sombra: false });
};
/** Unas aves que dan vueltas sobre un punto. De noche no vuelan. */
export function vuelan(m: Elenco, e: Estado, t: number, [x, y, z]: [number, number, number], r: number, n = 7) {
  const g = m.g.aves;
  g.vacia();
  if (e.hora > 2.3) return;
  for (let i = 0; i < n; i++) {
    const a = t * (0.35 + azar(i, 71) * 0.15) + i * 1.7;
    const R = r * (0.5 + azar(i, 72));
    g.pon(i, mat(x + Math.cos(a) * R, y + azar(i, 73) * 8 + Math.sin(t + i), z + Math.sin(a) * R * 0.6, -a, [1.5, 1.8 * Math.sin(t * 7 + i * 2), 1.5], 0, 0.25));
  }
}

/* ---------- el puerto ---------- */
const orilla = (x: number) => -128 + 88 * suave(95, 240, Math.abs(x + 12)) + 7 * (fbm(x / 40 + 5, 2) - 0.5) * suave(110, 150, Math.abs(x));
function bahia(x: number, z: number) {
  const d = orilla(x) - z;
  if (d < -40) return -9;
  const lado = suave(110, 230, Math.abs(x + 12));
  let h = d < 0 ? lerp(-0.6, -9, lim(-d / 40)) : 2.1 * suave(-1, 5, d);
  h += (74 + 30 * lado) * suave(16, 330, d) * (0.62 + 0.75 * fbm(x / 170 + 3, z / 170, 3)) + lado * 16 * suave(2, 45, d);
  h += 5 * (fbm(x / 34, z / 34, 3) - 0.5) * suave(30, 90, d) * 2;
  const cresta = 1 - Math.abs(fbm(x / 420 + 7, z / 420 + 2, 5) * 2 - 1);
  return h + 330 * suave(330, 1150, d) * cresta ** 1.6 * (0.75 + 0.5 * ruido(x / 300 + 1, 4));
}
const ARENA = ["#e3cc9a", "#a58f68"].map((c) => new THREE.Color(c));

const puerto: Sitio = {
  mar: bahia,
  monta(m) {
    tierra(m, [260, 210], (u, v) => [Math.sign(u) * (330 * Math.abs(u) + 1500 * Math.abs(u) ** 3), 30 - 330 * v - 1900 * v ** 3], bahia, (c, x, z, h, p) => {
      pasto(c, x, z, h, p);
      c.lerp(ARENA[0], suave(3.2, 1.6, h)).lerp(ARENA[1], suave(0.7, 0, h));
    });
    const fijo = (id: string, hace: () => THREE.BufferGeometry, orden: number) => m.grupo(id, [{ geo: hace(), desde: 25 }, { geo: conDetalle(0.6, hace), desde: 0 }], 1, { orden }).pon(0, I);
    fijo("malecon", () => X.malecon(orilla), 2);
    // Empieza donde acaba el malecón: metido en él, las dos tapas compartían plano y parpadeaban.
    fijo("muelle", () => X.muelle(orilla(MUELLE.x) + 1.68), 1);
    // el pueblo, en terrazas
    const pueblo = casas(m, 190);
    const ocupa: [number, number][] = [];
    for (let f = 0; f < 11; f++) {
      const d = 21 + f * 12.5;
      for (let x = -128 + azar(f, 1) * 8; x < 125; ) {
        const s = azar(Math.round(x * 10), f);
        const t = f < 2 ? (s > 0.35 ? 2 : 1) : f < 5 ? (s > 0.6 ? 1 : 0) : s > 0.8 ? 1 : 0;
        const z = orilla(x) - d - azar(x, 4) * 3;
        const deja = (Math.abs(x + 20) < 11 && f > 1 && f < 4) || (f > 2 && azar(Math.round(x), f + 9) > 1.12 - f * 0.055 - Math.abs(x) * 0.0022);
        if (!deja) {
          suma(pueblo[t], mat(x, bahia(x, z) - 0.2, z, (azar(x, 6) - 0.5) * (f < 2 ? 0.04 : 0.3), [1, 0.94 + azar(x, 8) * 0.14, 1]), MUROS[Math.floor(s * 97) % MUROS.length], TEJAS[Math.floor(s * 53) % 4], POSTIGOS[Math.floor(s * 31) % 5]);
          ocupa.push([x, z]);
        }
        x += [8, 9.5, 10.5][t] + (f < 2 ? 0.25 : 0.8 + azar(x, 7) * 3);
      }
    }
    const zi = orilla(-20) - 56;
    m.grupo("iglesia", conDetalle(0.8, () => X.iglesia()), 1, { orden: 2 }).pon(0, mat(-20, bahia(-20, zi) + 0.5, zi, 0.08));
    ocupa.push([-20, zi], [-26, zi + 6], [-16, zi + 6]);
    m.grupo("faro", X.faro(), 1, { orden: 2 }).pon(0, mat(-58, 0, -98, 0, 1.15));
    const { cerca, lejos } = arboles(m, 14, 700);
    for (let k = 0; k < 9000; k++) {
      const x = (azar(k, 11) - 0.5) * 900;
      const d = 26 + azar(k, 12) ** 1.4 * 560;
      const z = orilla(x) - d;
      const pueblo = Math.abs(x) < 132 && d < 150;
      if (fbm(x / 55 + 9, z / 55 + 4, 3) < (pueblo ? 0.4 : 0.47)) continue;
      const h = bahia(x, z);
      if (h < 2.4 || (pueblo && ocupa.some(([a, b]) => Math.abs(a - x) < 7 && Math.abs(b - z) < 6.6))) continue;
      const s = (pueblo ? 0.75 : 1.15) * (0.75 + azar(k, 14) * 0.75);
      suma(lejos[k % 3], mat(x, h - 0.6, z, azar(k, 16) * 6.3, [s, s * (0.85 + azar(k, 17) * 0.35), s]), de(VERDES, azar(k, 15)));
    }
    const palmas = m.grupo("palmas", X.palma(), 30, { orden: 3 });
    for (let x = -120, i = 0; x < 125; x += 8.6, i++) {
      if (Math.abs(x - MUELLE.x) < 7) continue;
      const z = orilla(x) - 9.5;
      if (i % 3 === 1) suma(cerca[i % 2], mat(x, 2, z, i, 1.05), VERDES[i % 4]);
      else palmas.pon(palmas.cuantos, mat(x, 2, z, i * 1.9, 1 + azar(i, 2) * 0.35));
    }
    bandada(m);
    m.grupo("ferry", [{ geo: X.ferry(), desde: 14 }, { geo: conDetalle(0.6, X.ferry), desde: 0 }], 1);
  },
  mueve(m, e, t, cuenta) {
    for (let z = MUELLE.z1 - 0.6; z > MUELLE.z0; z -= 5) for (const s of [-1, 0, 1]) m.estelas.push({ x: MUELLE.x + s * 6.5, z, ry: 0, L: 1.1, B: 1.1, v: 0, aro: 0.4 });
    m.g.ferry.vacia();
    if (e.toma.forma === "paisaje" && !cuenta.has("ferry")) {
      const { x, z, ry, v } = TRAVESIA;
      const a = -27 + (t - e.toma.f0 / 30) * v;
      const [px, pz] = [x + Math.sin(ry) * a, z + Math.cos(ry) * a];
      m.g.ferry.pon(0, mat(px, ola(px, pz, t) * 0.3, pz, ry, 1, Math.sin(t * 0.7) * 0.004, Math.sin(t * 0.55) * 0.008));
      m.estelas.push({ x: px, z: pz, ry, L: X.FERRY.L, B: X.FERRY.B, v: 0.9, aro: 0.5 });
    }
    vuelan(m, e, t, e.toma.forma === "paisaje" ? [2, 20, -30] : [-30, 30, -70], 28);
  },
};

/* ---------- la ciudad ---------- */
export const FACHADAS = ["#efe3cd", "#e9c79a", "#d98f6c", "#f4efe3", "#c9d3d6", "#e3b6a0", "#b9c8c0", "#f0d9a8", "#a9bac6"];
/** Los cerros del fondo. La ciudad, plana. */
const cerros = (x: number, z: number) => {
  const d = Math.hypot(x, z + 60);
  return -0.6 + 420 * suave(620, 1900, d) * (1 - Math.abs(fbm(x / 620 + 11, z / 620 + 2, 3) * 2 - 1)) ** 1.3;
};
/** Los edificios, del más bajo al más alto: su tipo y sus metros. */
const TORRES: [number, number][] = [[0, 20], [2, 30], [0, 41], [1, 46], [2, 58], [1, 74]];
const CALLE = 15;
const [CUADRA, FONDO] = [50, 64];
const plano = () => new Pieza().pon(new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.92 }).junta();

/** Un carril con autos que pasan: su x, hacia dónde van, y de dónde a dónde. */
type Carril = { x: number; s: 1 | -1; z0: number; z1: number };
let carriles: Carril[] = [];
let aceras: { x: number; z0: number; z1: number }[] = [];

const ciudad: Sitio = {
  cielo: 1.55,
  monta(m) {
    tierra(m, [150, 150], (u, v) => [Math.sign(u) * (500 * Math.abs(u) + 2200 * Math.abs(u) ** 3), 500 - 1100 * v - 1900 * v ** 3], cerros, pasto);
    m.grupo("asfalto", plano(), 1, { sombra: false, orden: 4, clase: "asfalto" }).pinta(0, "#74767a");
    m.g.asfalto.pon(0, mat(0, 0, -200, 0, [1500, 1, 1700]));
    m.grupo("losa", new Pieza().pon(new THREE.BoxGeometry(1, 0.18, 1), { c: "#ffffff", z: 1, r: 0.9 }, [0, 0.09, 0]).junta(), 260, { sombra: false, orden: 3, clase: "losa" });
    m.grupo("jardin", new Pieza().pon(new THREE.BoxGeometry(1, 0.34, 1), { c: "#6c8f43", r: 1 }, [0, 0.17, 0]).junta(), 60, { orden: 3 });
    TORRES.forEach(([t, alto], k) => m.grupo(`torre${k}`, [{ geo: conDetalle(0.6, () => C.edificio(t, alto)), desde: 5.5 }, { geo: conDetalle(0.6, () => C.edificio(t, alto, true)), desde: 0 }], 260, { sombra: conDetalle(0.6, () => C.edificio(t, alto, true, true)), orden: 2 }));
    arboles(m, 90, 1);
    m.grupo("luminaria", [{ geo: C.luminaria(), desde: 20 }, { geo: conDetalle(0.6, C.luminaria), desde: 0 }], 60, { orden: 1 });
    m.grupo("charco", plano(), 60, { sombra: false, orden: 7, clase: "luz" });
    bandada(m);
  },
  viste(m, c, e, cuenta) {
    for (const k of Object.keys(m.g)) if (/^(torre|losa|jardin|arbol|luminaria|charco)/.test(k)) m.g[k].vacia();
    const plaza = !c.vacia && !e.suelo.some((s) => s.tipo === "asfalto");
    // Lo que se cuenta tiene su avenida o su plaza; de ahí hacia fuera, calles y cuadras.
    const medio = c.vacia ? 11 : Math.max(Math.abs(c.x0), Math.abs(c.x1)) + (plaza ? 5 : 1.5);
    const ancho = medio + (plaza && c.x1 < 80 ? 6 : 0);
    const losa = (x: number, z: number, w: number, l: number, color = "#d9cfbf") => suma(m.g.losa, mat(x, 0, z, 0, [w, 1, l]), color);
    // Con una tarima, el piso acaba en una calle que cruza por delante; quien mira está en ella.
    const cruza = e.tarima ? ORILLA(e.tarima) : undefined;
    const fin = Math.max(c.z1, 40) + 60;
    const atras = c.vacia ? -900 : c.z0 - 22;
    if (cruza !== undefined) {
      losa(0, (atras + cruza) / 2, ancho * 2, cruza - atras, "#d3ccbd");
      // Las rayas, al ras: la losa mide 18 cm y aquí asoma 3.
      const RAS = 0.75;
      for (const u of [1 / 6, 1 / 3, 2 / 3, 5 / 6]) for (let x = -70; x < 70; x += 6) suma(m.g.losa, mat(x, -0.1, cruza + CRUCE * u, 0, [3, RAS, 0.16]), "#f4f2ea");
      for (const d of [-0.16, 0.16]) suma(m.g.losa, mat(0, -0.1, cruza + CRUCE / 2 + d, 0, [300, RAS, 0.13]), "#f2c230");
      if (e.tarima?.poca) for (let x = -4.4; x < 4.5; x += 0.98) suma(m.g.losa, mat(x, -0.1, cruza + 2.1, 0, [0.5, RAS, 3.2]), "#f4f2ea");
    } else if (plaza) losa(0, (atras + fin) / 2, ancho * 2, fin - atras, "#d6d0c4");
    const torre = (x: number, z: number, lejos: number, ry: number) => {
      const a = azar(Math.round(x * 3.1), Math.round(z * 1.7));
      const k = Math.min(TORRES.length - 1, Math.floor((a * 0.8 + lejos * 0.55) * TORRES.length));
      for (let q = k; q >= 0; q--) {
        const [, alto] = TORRES[q];
        if (c.estorba([x, 0, z], 17, alto + 6, 17) || c.sombrea(x, z, 10, alto)) continue;
        suma(m.g[`torre${q}`], mat(x, 0.1, z, ry, 1), de(FACHADAS, azar(Math.round(x), Math.round(z) + 7)), de(["#c9503a", "#2f6f6a", "#31506b", "#d99a2b", "#7a3b2c"], azar(Math.round(x), 9)));
        return true;
      }
      return false;
    };
    const arbol = (x: number, z: number, s = 1) => {
      if (cuenta.has("arbol") || c.estorba([x, 0, z], 4, 6.4 * s, 4)) return;
      const k = Math.floor(azar(Math.round(x * 7), Math.round(z * 3)) * 97);
      suma(m.g[`arbol${k % 2}`], mat(x, 0.1, z, k, s * (0.85 + (k % 7) * 0.05)), VERDES[k % 5]);
    };
    const cuadra = (x: number, z: number, w: number, l: number) => {
      if (cruza !== undefined && z + l / 2 > cruza) return;
      losa(x, z, w, l);
      const [nx, nz] = [Math.max(1, Math.floor(w / 21)), Math.max(1, Math.floor(l / 20))];
      let hay = 0;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const [px, pz] = [x + ((i + 0.5) / nx - 0.5) * (w - 6), z + ((j + 0.5) / nz - 0.5) * (l - 4)];
        if (torre(px, pz, lim((Math.hypot(px, pz) - 60) / 420), azar(Math.round(px), Math.round(pz)) > 0.5 ? 0 : Math.PI)) hay++;
      }
      if (hay > nx * nz * 0.4) return;
      // Donde nada alto cabe sin tapar, un parque.
      suma(m.g.jardin, mat(x, 0.02, z, 0, [w - 8, 1, l - 8]));
      for (let k = 0; k < 9; k++) arbol(x + (azar(k, 81) - 0.5) * (w - 14), z + (azar(k, 82) - 0.5) * (l - 14), 1.1);
    };
    const filas: number[] = [];
    // Las cuadras se cuentan desde la calle de atrás: así la plaza acaba en una calle y no en un hueco.
    const paso = FONDO + CALLE;
    const desde = c.vacia ? fin : atras - CALLE + Math.ceil((fin - atras) / paso) * paso;
    for (let z = desde; z > -560; z -= paso) filas.push(z - FONDO / 2);
    for (const z of filas) {
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) cuadra(s * (ancho + (plaza ? CALLE : 0) + CUADRA / 2 + i * (CUADRA + CALLE)), z, CUADRA, FONDO);
      // Detrás de una plaza, más ciudad.
      if (plaza && z + FONDO / 2 < atras - CALLE) {
        const n = Math.max(1, Math.round((ancho * 2) / (CUADRA + CALLE)));
        const w = (ancho * 2 - (n - 1) * CALLE) / n;
        for (let i = 0; i < n; i++) cuadra(-ancho + w / 2 + i * (w + CALLE), z, w, FONDO);
      }
    }
    // árboles y faroles a los lados
    const borde = ancho + (plaza ? -2 : 2.6);
    for (let z = Math.min(fin - 4, cruza !== undefined ? cruza - 2 : c.z1 + 20), i = 0; z > (plaza ? atras + 4 : -420); z -= 9.5, i++) {
      if (!plaza && (((desde - z) % paso) + paso) % paso > FONDO) continue;
      for (const s of [-1, 1]) {
        if (i % 3 === 1) { if (!c.estorba([s * borde, 0, z], 1, 8, 1)) { suma(m.g.luminaria, mat(s * borde, 0.1, z, s > 0 ? Math.PI : 0, 1)); suma(m.g.charco, mat(s * (borde - 2.5), 0.24, z, 0, [19, 1, 19]), "#ffc98a"); } } else arbol(s * borde, z, 0.9);
      }
    }
    // por dónde pasan los autos que ambientan, si no son lo que se cuenta
    const ruedas = ["auto", "bus", "camion"].some((o) => cuenta.has(o as Objeto));
    const libre = (x: number, z0: number, z1: number) => { for (let z = z0; z < z1; z += 12) if (c.estorba([x, 0, z], 2.4, 2, 8)) return false; return true; };
    carriles = [];
    if (!ruedas) {
      const xs = c.vacia ? [-7.4, -3.8, 3.8, 7.4] : [-1, 1].flatMap((s) => [s * (ancho + 4.4), s * (ancho + 8.4)]);
      for (const x of xs) for (const z1 of [c.vacia ? 48 : cruza ?? 110, 20, c.z0 - 10]) if (c.vacia || libre(x, -260, z1)) { carriles.push({ x, s: x < 0 ? 1 : -1, z0: -330, z1 }); break; }
    }
    aceras = [];
    if (!cuenta.has("persona") && cruza === undefined) for (const s of [-1, 1]) { const x = s * (ancho + (plaza ? CALLE + 2 : 5)); for (const z1 of [60, 20, c.z0 - 6]) if (c.vacia || libre(x, -60, z1)) { aceras.push({ x, z0: -130, z1 }); break; } }
  },
  mueve(m, e, t) {
    for (let i = 0; i < 54 && carriles.length; i++) {
      const c = carriles[i % carriles.length];
      const largo = c.z1 - c.z0;
      const v = (8 + (i % carriles.length) * 1.1) * c.s;
      const z = c.z0 + ((((azar(i % carriles.length, 91) * 20 + Math.floor(i / carriles.length) * 27 + azar(i, 92) * 9 + t * v) % largo) + largo) % largo);
      if (Math.floor(i / carriles.length) * 27 > largo - 20) continue;
      m.pon("auto", 7000 + i, mat(c.x, 0.02, z, c.s > 0 ? 0 : Math.PI));
    }
    for (let i = 0; i < 46 && aceras.length; i++) {
      const c = aceras[i % aceras.length];
      const s = azar(i, 93) > 0.5 ? 1 : -1;
      const largo = c.z1 - c.z0;
      const v = 1.15 + azar(i, 94) * 0.35;
      const z = c.z0 + ((((azar(i, 95) * largo + t * v * s) % largo) + largo) % largo);
      m.pon("persona", 7000 + i, mat(c.x + (azar(i, 96) - 0.5) * 3.2, 0.18, z, s > 0 ? 0 : Math.PI, 0.95 + azar(i, 97) * 0.1), { pasos: (t * v) / 0.72 + i * 0.37 });
    }
    vuelan(m, e, t, [-10, 46, -70], 34);
  },
};

/* ---------- el campo ---------- */
export const lomas = (x: number, z: number) => {
  // Llano hasta donde llegan las siembras, que van planas encima.
  const d = Math.max(Math.abs(x) - 178, -z - 178, 0);
  const cresta = 1 - Math.abs(fbm(x / 620 + 3, z / 620 + 8, 3) * 2 - 1);
  return 46 * suave(0, 340, d) * (0.35 + 1.1 * fbm(x / 190 + 5, z / 190 + 1, 3)) + 420 * suave(420, 1500, d) * cresta ** 1.5;
};
const SIEMBRAS = ["#6f8f3a", "#8aa548", "#c9a94e", "#5b7d34", "#a3b052", "#d6b863", "#7c5a3a"];

const campo: Sitio = {
  monta(m) {
    tierra(m, [230, 200], (u, v) => [Math.sign(u) * (420 * Math.abs(u) + 1700 * Math.abs(u) ** 3), 420 - 900 * v - 1700 * v ** 3], lomas, pasto);
    m.grupo("siembra", plano(), 90, { sombra: false, orden: 3, clase: "cultivo" });
    m.grupo("pasto", plano(), 2, { sombra: false, orden: 3, clase: "tierra" });
    m.grupo("carretera", plano(), 8, { sombra: false, orden: 3, clase: "asfalto" });
    casas(m, 24);
    arboles(m, 90, 620);
    m.grupo("cerca", C.cerca(), 500, { orden: 2 });
    m.grupo("paca", C.paca(), 60, { orden: 2 });
    bandada(m);
  },
  viste(m, c, e, cuenta) {
    for (const k of Object.keys(m.g)) if (/^(siembra|pasto|carretera|casa\d|arbol|bosque|cerca|paca)/.test(k)) m.g[k].vacia();
    const camino = e.suelo.filter((s) => s.tipo === "asfalto");
    const medio = c.vacia ? 9 : Math.max(Math.abs(c.x0), Math.abs(c.x1)) + 3;
    if (!camino.length) { m.g.pasto.pinta(0, "#659a4b", undefined, undefined, undefined, 2); m.g.pasto.pon(0, mat(0, 0.04, -20, 0, [medio * 2, 1, 640])); }
    else { m.g.carretera.pinta(0, "#b39a72"); m.g.carretera.pon(0, mat(0, 0.03, -40, 0, [medio * 2 + 3, 1, 1000])); camino.forEach((s, i) => { m.g.carretera.pinta(i + 1, "#77797c"); m.g.carretera.pon(i + 1, mat(s.x, 0.06, -40, 0, [s.carriles * s.dx + 1.4, 1, 1000])); }); }
    const verde = !cuenta.has("arbol");
    const arbol = (x: number, z: number, s: number, k: number) => {
      if (!verde || Math.abs(x) < medio + 3 || c.estorba([x, 0, z], 5 * s, 6.6 * s, 5 * s)) return;
      const cerca = Math.hypot(x, z) < 170 && z > -140;
      suma(m.g[cerca ? `arbol${k % 2}` : `bosque${k % 3}`], mat(x, lomas(x, z) - 0.3, z, k, [s, s * (0.9 + azar(k, 17) * 0.3), s]), de(VERDES, azar(k, 15)));
    };
    if (e.tarima?.con === "cosecha" && !e.tarima.poca) { m.g.carretera.pinta(0, "#6b4a2a"); m.g.carretera.pon(0, mat(0, 0.06, e.tarima.z + e.tarima.l / 2 + 20, 0, [32, 1, 35])); }
    // las siembras, en cuadros, con árboles y cercas en sus lindes
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 9; j++) {
      const [w, l] = [44, 62];
      const [x, z] = [s * (medio + 6 + w / 2 + i * (w + 5)), 250 - j * (l + 5)];
      const a = azar(i * 7 + j, s + 3);
      if (Math.abs(x) + w / 2 > 172 || z - l / 2 < -165) continue;
      suma(m.g.siembra, mat(x, 0.07, z, 0, [w, 1, l]), de(SIEMBRAS, a));
      m.g.siembra.tintes.iD[(m.g.siembra.cuantos - 1) * 4 + 3] = a > 0.45 ? 1 : 0;
      for (let k = 0; k < 4; k++) if (azar(k + j * 9, i + s + 5) > 0.45) arbol(x + s * (w / 2 + 2.5), z - l / 2 + k * 16, 0.9 + azar(k, j) * 0.5, k + j * 5 + i * 31);
      if (a > 0.62 && a < 0.95) for (let k = 0; k < 7; k++) { const [px, pz] = [x + (azar(k, 84 + j) - 0.5) * 34, z + (azar(k, 85 + i) - 0.5) * 50]; if (!c.estorba([px, 0, pz], 2, 1.6, 2)) suma(m.g.paca, mat(px, 0.05, pz, azar(k, 86) * 3)); }
    }
    for (const s of [-1, 1]) for (let z = -160; z < 250; z += 4) if (!c.estorba([s * (medio + 2), 0, z], 1, 1.4, 4)) suma(m.g.cerca, mat(s * (medio + 2), 0, z, 0, 1));
    // unas casas lejos del camino, y el monte
    for (let k = 0, n = 0; k < 60 && n < 13 && !cuenta.has("casa"); k++) {
      const [x, z] = [(azar(k, 87) > 0.5 ? 1 : -1) * (medio + 22 + azar(k, 88) * 120), 90 - azar(k, 89) * 290];
      if (c.estorba([x, 0, z], 13, 11, 12)) continue;
      const a = azar(k, 90);
      suma(m.g[`casa${a > 0.72 ? 1 : 0}`], mat(x, lomas(x, z), z, (a - 0.5) * 1.2, 1), de(MUROS, azar(k, 98)), de(TEJAS, a), de(POSTIGOS, azar(k, 99)));
      n++;
    }
    for (let k = 0; k < 5200; k++) {
      const [x, z] = [(azar(k, 11) - 0.5) * 1100, 200 - azar(k, 12) * 860];
      if (lomas(x, z) < 1.2 || fbm(x / 70 + 9, z / 70 + 4, 3) < 0.5) continue;
      arbol(x, z, 1.1 + azar(k, 14) * 0.9, k);
    }
  },
  mueve(m, e, t, cuenta) {
    const ruedas = ["auto", "bus", "camion"].some((o) => cuenta.has(o as Objeto));
    if (!ruedas && e.toma.forma === "paisaje" && !e.toma.gigante) for (let i = 0; i < 9; i++) {
      const s = i % 2 ? 1 : -1;
      const z = -300 + ((((i * 47 + t * 15 * s) % 360) + 360) % 360);
      m.pon(i % 4 === 3 ? "camion" : "auto", 7000 + i, mat(s * -2, 0.1, z, s > 0 ? 0 : Math.PI));
    }
    vuelan(m, e, t, [12, 26, -50], 30, 9);
  },
};

export const LUGARES: Record<Lugar, Sitio> = { puerto, ciudad, campo };
