/**
 * El primer plano: lo que llena el tercio de abajo del cuadro, entre quien mira y lo que se cuenta. Ahí van los subtítulos,
 * así que nada de esto pasa de la línea donde empiezan (`bajoLinea`): un muro, una cerca o un puesto de pie, o el suelo
 * sembrado, con agua o con un camino. Cuál toca lo reparte el director (`primer`, en cada plano). En metros; miden lo suyo.
 */
import * as THREE from "three";
import { azar, lerp, lim } from "./cuentas.ts";
import type { Elenco } from "./elenco.ts";
import { bajoLinea, proyecta } from "./encuadre.ts";
import { bola, caja, cilindro, conDetalle, mat, piel, Pieza, type P3, type Pinta } from "./motor.ts";
import type { Estado, Lugar, Primer, Toma } from "./plan.ts";
import { DESFILE } from "./puestas.ts";

const SIEMBRA = new Set<Primer>(["trigo", "maiz", "col", "flores"]);
const DE_PIE = new Set<Primer>(["muro", "cerca", "puesto", "jardinera"]);
const PETALOS = ["#ffc51f", "#ff6a45", "#ffffff", "#ff8fb0"];
const FRUTAS = ["#e0452b", "#ff9d1f", "#8fbf3a", "#ffcb3d", "#7a2f6b"];
const hoja = (p: Pieza, a: number, y: number, L: number, w: number, c: Pinta, cae = 0.05) => {
  const q = (u: number, h: number, g: number): P3[] => [-1, 1].map((s): P3 => [Math.cos(a) * u - Math.sin(a) * g * s, h, Math.sin(a) * u + Math.cos(a) * g * s]);
  p.pon(piel([q(0.01, y, w * 0.3), q(L * 0.5, y + L * 0.45, w), q(L, y + L * 0.3 - cae, w * 0.1)], false, false), { ...c, ao: (x, _, z) => lerp(0.68, 1.15, Math.min(1, Math.hypot(x, z) / L)) });
};

/** Un manojo de trigo, de 1 m. */
function trigo(): THREE.BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < 9; i++) {
    const [a, r] = [i * 2.4, 0.16 * Math.sqrt(i / 9)];
    const [x, z, h] = [Math.cos(a) * r, Math.sin(a) * r, 0.78 + azar(i, 3) * 0.2];
    const [rx, rz] = [Math.sin(a) * 0.14, -Math.cos(a) * 0.14];
    p.pon(cilindro(0.008, 0.006, h, 4), { c: "#c99a3a", r: 0.9, ao: (_, y) => lerp(0.5, 1.1, y) }, [x, h / 2, z], [rx, 0, rz]);
    p.pon(new THREE.SphereGeometry(1, 7, 6), { c: "#ffffff", z: 1, r: 0.8 }, [x + Math.cos(a) * 0.1, h + 0.05, z + Math.sin(a) * 0.1], [rx * 2, 0, rz * 2], [0.028, 0.11, 0.028]);
  }
  for (let i = 0; i < 5; i++) hoja(p, i * 1.3, 0.1 + i * 0.07, 0.34, 0.016, { c: "#b9a544", r: 0.9 });
  return p.junta();
}
/** Una col: hojas abiertas alrededor de su cogollo. */
function col(): THREE.BufferGeometry {
  const p = new Pieza();
  // Hojas anchas que se cierran hacia el centro, con la orilla más clara.
  for (const [n, L, y, sube] of [[7, 0.4, 0.02, 0.12], [7, 0.33, 0.05, 0.2], [6, 0.24, 0.09, 0.26], [5, 0.15, 0.13, 0.24]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + L * 9;
    const q = (u: number, h: number, g: number): P3[] => [-1, -0.5, 0, 0.5, 1].map((s): P3 => [Math.cos(a) * u - Math.sin(a) * g * s, h + Math.abs(s) * g * 0.45 + (Math.abs(s) === 0.5 ? 0.012 : 0), Math.sin(a) * u + Math.cos(a) * g * s]);
    p.pon(piel([q(0.03, y, L * 0.25), q(L * 0.45, y + sube * 0.5, L * 0.55), q(L * 0.8, y + sube * 0.95, L * 0.5), q(L, y + sube * 0.85, L * 0.22)], false, false), { c: "#ffffff", z: L > 0.3 ? 2 : 1, r: 0.7, ao: (x, _, z) => lerp(0.55, 1.2, Math.min(1, Math.hypot(x, z) / L)) });
  }
  p.pon(bola(0.1, 12, 9), { c: "#ffffff", z: 3, r: 0.65 }, [0, 0.19, 0]);
  return p.junta();
}
/** Una calabaza con su hoja. */
function calabaza(): THREE.BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; p.pon(new THREE.SphereGeometry(1, 10, 8), { c: "#ffffff", z: 1, r: 0.5 }, [Math.cos(a) * 0.11, 0.15, Math.sin(a) * 0.11], [0, -a, 0], [0.125, 0.15, 0.085]); }
  p.pon(cilindro(0.032, 0.02, 0.11, 7), { c: "#5d7a34", r: 0.9 }, [0.01, 0.33, 0], [0.1, 0, -0.25]);
  for (const a of [0.6, 2.9, 4.6]) hoja(p, a, 0.03, 0.42, 0.13, { c: "#5f9a3c", r: 0.85 });
  return p.junta();
}
/** Un ave de corral, de 0,5 m: su cuerpo, del color de cada una. Mira a +z. */
function ave(): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#ffffff", z: 1, r: 0.8 };
  p.pon(new THREE.SphereGeometry(1, 16, 12), C, [0, 0.24, 0], [-0.18, 0, 0], [0.13, 0.135, 0.19]);
  p.pon(new THREE.SphereGeometry(1, 12, 9), { c: "#ffffff", z: 2, r: 0.8 }, [0, 0.33, -0.19], [0.7, 0, 0], [0.05, 0.13, 0.075]);
  p.pon(cilindro(0.075, 0.05, 0.17, 12), C, [0, 0.37, 0.14], [0.35, 0, 0]);
  p.pon(bola(0.066, 14, 10), C, [0, 0.46, 0.175]);
  p.pon(cilindro(0.025, 0.002, 0.07, 8), { c: "#ff9d1f", r: 0.5 }, [0, 0.452, 0.262], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) p.pon(bola(0.022, 8, 6), { c: "#ffffff", z: 3, r: 0.6 }, [0, 0.52 - Math.abs(i - 1) * 0.008, 0.145 + i * 0.03]);
  for (const s of [-1, 1]) {
    p.pon(bola(0.011, 8, 6), { c: "#15130f", r: 0.2 }, [s * 0.056, 0.475, 0.205]);
    p.pon(new THREE.SphereGeometry(1, 12, 9), { c: "#ffffff", z: 2, r: 0.8 }, [s * 0.118, 0.255, -0.02], [-0.25, 0, 0], [0.03, 0.085, 0.14]);
    p.pon(cilindro(0.01, 0.01, 0.13, 5), { c: "#ff9d1f", r: 0.6 }, [s * 0.05, 0.065, 0.02]);
    p.pon(caja(0.055, 0.012, 0.08, 0.004), { c: "#ff9d1f", r: 0.6 }, [s * 0.05, 0.008, 0.035]);
  }
  return p.junta();
}
/** Un tramo de muro de adobe, de 1 m de ancho, con la albardilla en y = 0 y el resto hacia abajo. */
function muro(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(1, 2.4, 0.3, 0.01), { c: "#e9a15c", r: 0.95 }, [0, -1.27, 0]);
  for (let i = 0; i < 6; i++) { const x = (i - 2.5) / 6; p.pon(cilindro(0.06, 0.06, 0.44, 14), { c: i % 2 ? "#c2573a" : "#b24c32", r: 0.8 }, [x, -0.06, 0], [Math.PI / 2, 0, 0]); p.pon(cilindro(0.042, 0.042, 0.446, 12), { c: "#4a2318", r: 1 }, [x, -0.064, 0], [Math.PI / 2, 0, 0]); }
  p.pon(caja(1, 0.1, 0.4, 0.01), { c: "#f2e4c8", r: 0.9 }, [0, -0.15, 0]);
  // Unos ladrillos a la vista, donde se cayó el repello.
  for (const [x, y, n] of [[-0.2, -0.52, 2], [-0.26, -0.6, 3], [-0.18, -0.68, 2]]) for (let i = 0; i < n; i++) p.pon(caja(0.15, 0.066, 0.02, 0.006), { c: ["#b65a3c", "#a64e33", "#c46a48"][(i + n) % 3], r: 0.95 }, [x + i * 0.16, y, 0.15]);
  return p.junta();
}
/** Una enredadera que cuelga, de 0,6 m. */
function guia(): THREE.BufferGeometry {
  const p = new Pieza();
  // Hojas chicas y apretadas, que se abren en la punta, y una flor de cada seis.
  for (let i = 0; i < 190; i++) {
    const u = i / 190;
    const flor = i % 6 === 0;
    const k = flor ? 0.021 : 0.014 + azar(i, 7) * 0.009;
    p.pon(new THREE.SphereGeometry(1, 6, 4), { c: "#ffffff", z: flor ? 2 : 1, r: 0.9, ao: () => 0.6 + azar(i, 5) * 0.6 }, [(azar(i, 2) - 0.5) * 0.36 * (1 - u * 0.65) + Math.sin(u * 5) * 0.03, -u * 0.62, (flor ? 0.05 : 0.02) + azar(i, 3) * 0.05], [0.4, 0, azar(i, 4) * 3], [k * (flor ? 1 : 1.7), k, k * 0.6]);
  }
  return p.junta();
}
/** Un tramo de cerca de tablas blancas, de 1 m, con la punta en y = 0. */
function tablas(): THREE.BufferGeometry {
  const p = new Pieza();
  const B: Pinta = { c: "#f6f1e4", r: 0.75 };
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) / 5;
    p.pon(caja(0.135, 1.9, 0.035, 0.012), B, [x, -1.07, 0.03]);
    p.pon(caja(0.0955, 0.0955, 0.034, 0.008), B, [x, -0.12, 0.03], [0, 0, Math.PI / 4]);
  }
  for (const y of [-0.34, -1]) p.pon(caja(1, 0.1, 0.04, 0.01), { ...B, c: "#ddd6c4" }, [0, y, -0.015]);
  return p.junta();
}
/** La tabla de un puesto, de 1 m de ancho, con su mantel de rayas; la cubierta, en y = 0. */
function puesto(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(1, 0.06, 0.9, 0.01), { c: "#a8713f", r: 0.8 }, [0, -0.03, 0]);
  for (let i = 0; i < 8; i++) { p.pon(caja(0.125, 1.6, 0.02, 0.004), { c: i % 2 ? "#fbf6ea" : "#1f7ac4", r: 0.9 }, [(i - 3.5) / 8, -0.84, 0.455]); p.pon(new THREE.CylinderGeometry(0.0625, 0.0625, 0.022, 14), { c: i % 2 ? "#fbf6ea" : "#1f7ac4", r: 0.9 }, [(i - 3.5) / 8, -0.07, 0.47], [Math.PI / 2, 0, 0]); }
  return p.junta();
}
/** Una caja de fruta, de 0,46 m. */
function fruta(): THREE.BufferGeometry {
  const p = new Pieza();
  const M: Pinta = { c: "#c99a62", r: 0.9 };
  for (const s of [-1, 1]) for (const y of [0.045, 0.12]) { p.pon(caja(0.46, 0.06, 0.018, 0.005), M, [0, y, s * 0.16]); p.pon(caja(0.018, 0.06, 0.32, 0.005), M, [s * 0.22, y, 0]); }
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { p.pon(bola(0.048, 14, 10), { c: "#ffffff", z: 1, r: 0.35, ao: () => 0.85 + azar(i, j) * 0.3 }, [(i - 2) * 0.086, 0.15 + azar(i, j + 9) * 0.02, (j - 1.5) * 0.078]); p.pon(cilindro(0.005, 0.003, 0.025, 4), { c: "#4f7f3a", r: 0.9 }, [(i - 2) * 0.086, 0.205 + azar(i, j + 9) * 0.02, (j - 1.5) * 0.078]); }
  return p.junta();
}
/** Una jardinera de 1 m; la orilla, en y = 0. */
function jardinera(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(1, 1.5, 0.5, 0.02), { c: "#d8d0c0", r: 0.85 }, [0, -0.95, 0]);
  p.pon(caja(1, 0.09, 0.58, 0.02), { c: "#f2ece0", r: 0.8 }, [0, -0.22, 0]);
  for (let i = 0; i < 60; i++) p.pon(new THREE.SphereGeometry(1, 7, 5), { c: "#ffffff", z: 1 + (i % 3 === 0 ? 1 : 0), r: 0.9, ao: () => 0.75 + azar(i, 5) * 0.5 }, [(azar(i, 1) - 0.5) * 0.96, -0.15 + azar(i, 2) * 0.1, (azar(i, 3) - 0.5) * 0.44], [azar(i, 6), azar(i, 4) * 3, 0.4], [0.075, 0.05, 0.05]);
  return p.junta();
}

/** Lo que usan los planos de este video, una vez. */
export function montaPrimeros(m: Elenco, tomas: Toma[]) {
  const hay = new Set(tomas.flatMap((t) => t.planos.flatMap((p) => (p.primer ? [p.primer] : []))));
  if (!hay.size) return;
  const llano = () => new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.92 }).junta();
  const planta = (id: string, f: () => THREE.BufferGeometry, max: number) => m.grupo(`k_${id}`, [{ geo: f(), desde: 90 }, { geo: conDetalle(0.5, f), desde: 0 }], max, { orden: 1 });
  m.grupo("k_surcos", llano(), 2, { sombra: false, orden: 4, clase: "cultivo" });
  m.grupo("k_tierra", llano(), 4, { sombra: false, orden: 4, clase: "tierra" });
  m.grupo("k_calle", llano(), 2, { sombra: false, orden: 4, clase: "asfalto" });
  m.grupo("k_raya", llano(), 30, { sombra: false, orden: 4 });
  if (hay.has("trigo") || hay.has("camino")) planta("trigo", trigo, 700);
  if (hay.has("col") || tomas.some((t) => t.forma === "desfile")) { planta("col", col, 420); planta("calabaza", calabaza, 200); }
  if (hay.has("camino") || hay.has("agua")) m.grupo("k_ave", ave(), 24);
  if (hay.has("agua")) {
    m.grupo("k_agua", new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.06, m: 0.1 }).junta(), 1, { sombra: false, orden: 4 });
    m.grupo("k_hoja", new Pieza().pon(new THREE.CylinderGeometry(1, 1, 0.03, 26, 1, false, 0.25, 5.8), { c: "#ffffff", z: 1, r: 0.5 }).junta(), 60, { orden: 2 });
    m.grupo("k_onda", new Pieza().pon(new THREE.RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2), { c: "#d9f3fb", r: 0.3, emi: 10.25 }).junta(), 24, { sombra: false, orden: 3 });
  }
  if (hay.has("muro")) { m.grupo("k_muro", muro(), 24, { orden: 1 }); m.grupo("k_guia", guia(), 72, { orden: 1 }); }
  if (hay.has("cerca")) { m.grupo("k_cerca", tablas(), 24, { orden: 1 }); m.g.k_guia ?? m.grupo("k_guia", guia(), 72, { orden: 1 }); }
  if (hay.has("puesto")) { m.grupo("k_puesto", puesto(), 24, { orden: 1 }); m.grupo("k_fruta", fruta(), 30, { orden: 1 }); }
  if (hay.has("jardinera") || (m.g.asfalto && tomas.some((t) => t.forma === "desfile"))) { m.grupo("k_jardinera", jardinera(), 24, { orden: 1 }); m.g.k_guia ?? m.grupo("k_guia", guia(), 72, { orden: 1 }); }
}

/** El primer plano de este cuadro, puesto desde la cámara: lo de pie va casi con ella; el suelo está quieto. */
export function ponPrimero(m: Elenco, e: Estado, lugar: Lugar, t: number) {
  for (const k of Object.keys(m.g)) if (k.startsWith("k_")) m.g[k].vacia();
  m.g.flor?.vacia();
  const q = e.primer;
  if (!q || !m.g.k_tierra) return;
  const s = bajoLinea(q.cam, q.linea, m.w / m.h, 0.06);
  const suma = (id: string, M: THREE.Matrix4, a?: string, b?: string, c?: string, k?: number) => { const g = m.g[id]; if (!g || g.cuantos >= g.max) return; g.pinta(g.cuantos, a, b, c, undefined, k); g.pon(g.cuantos, M); };
  /** Un punto a `d` de quien mira y a `x` del centro, a la derecha. */
  const en = (d: number, x: number): [number, number] => [s.x - Math.sin(s.az) * d + Math.cos(s.az) * x, s.z - Math.cos(s.az) * d - Math.sin(s.az) * x];
  const mece = (x: number, z: number) => [Math.sin(t * 1.5 + x * 0.6 + z * 0.3) * 0.05, Math.sin(t * 1.1 + x) * 0.035];
  const planta = (tipo: Primer, x: number, z: number, k: number, a: number, fila: number) => {
    const [rx, rz] = mece(x, z);
    if (tipo === "flores") suma("flor", mat(x, 0.05, z, (a - 0.5) * 0.9, k * 0.7, rx, rz), PETALOS[fila % 4]);
    else if (tipo === "maiz") suma("mata", mat(x, 0.05, z, a * 6.3, k * 0.48, rx, rz), ["#5f9a35", "#6fa83c", "#548c31"][Math.floor(a * 3)]);
    else if (tipo === "col") suma("k_col", mat(x, 0.05, z, a * 6.3, k * (0.9 + a * 0.2)), fila % 2 ? "#a06cc0" : "#9ccb5c", fila % 2 ? "#74529c" : "#6aa544", fila % 2 ? "#c79ad8" : "#cfe693");
    else suma("k_trigo", mat(x, 0.05, z, a * 6.3, k * (0.88 + a * 0.2), rx, rz), ["#e9bd4a", "#dca93a", "#f2cc62"][Math.floor(a * 3)]);
  };
  const MIDE: Partial<Record<Primer, number>> = { flores: 1.16, maiz: 1.1, col: 0.46, trigo: 1.28 };
  const aves = (n: number, d0: number, d1: number, y: number, nada: boolean) => {
    const colores = lugar === "ciudad" ? ["#8d97a8", "#a9b2c0", "#76808f"] : nada ? ["#ffffff", "#f3e7c8", "#8a6a4a"] : ["#c8642f", "#ffffff", "#8a4a2a", "#f0c070"];
    for (let i = 0; i < n; i++) {
      const d = lerp(d0, d1, (i + 0.5) / n);
      const [w, v] = [s.medio(d) * 1.15, i % 2 ? 1 : -1];
      const va = (azar(i, 41) * 2 + t * (nada ? 0.1 : 0.14) * v + 8) % 2;
      const x = s.centro(d) + (va - 1) * w;
      const pica = nada ? 0 : Math.max(0, Math.sin(t * 2.3 + i * 2.1)) ** 3 * 0.55;
      const k = Math.min(1.25 * Math.sqrt(Math.max(1, (s.y - 0.06) / 2.6)), (s.alto(d) - 0.03) / 0.56);
      if (k < 0.45) continue;
      const [px, pz] = en(d, x);
      suma("k_ave", mat(px, nada ? y - 0.13 * k : y, pz, s.az + v * 1.45, k, pica, 0), colores[i % colores.length], colores[(i + 1) % colores.length], lugar === "ciudad" ? "#8d97a8" : nada ? colores[i % colores.length] : "#e0331f");
      if (nada) for (let j = 0; j < 2; j++) { const u = (t * 0.5 + j / 2 + i * 0.3) % 1; suma("k_onda", mat(px, y + 0.012 + j * 0.002, pz, 0, k * (0.22 + u * 0.55))); }
    }
  };

  if (q.corre) {
    // Un desfile se recorre de lado: el camino va junto a los tanques y las hileras son largas.
    const z = (d: number) => s.z - Math.cos(s.az) * d;
    const [lejos, cerca] = [Math.min(z(s.d1 * 0.8), DESFILE.r + 10), z(s.d0 * 0.7)];
    const ancho = (cerca - lejos) * 0.5;
    suma(lugar === "ciudad" ? "k_calle" : "k_tierra", mat(s.x, 0.075, lejos + ancho / 2, 0, [90, 1, ancho]), lugar === "ciudad" ? "#6f7278" : "#cfa06a", undefined, undefined, 0);
    const palomas = () => {
      for (let i = 0; i < 9; i++) { const v = i % 2 ? 1 : -1; const x = ((i * 4.3 + t * 0.45 * v + 400) % 39) - 4; suma("k_ave", mat(x, 0.08, lejos + ancho * (0.25 + azar(i, 7) * 0.55), v * 1.5, 1.05, Math.max(0, Math.sin(t * 2.3 + i * 2.1)) ** 3 * 0.55), (lugar === "ciudad" ? ["#8d97a8", "#a9b2c0", "#76808f"] : ["#c8642f", "#ffffff", "#8a4a2a"])[i % 3], (lugar === "ciudad" ? ["#5c6675", "#8d97a8", "#5c6675"] : ["#8a4a2a", "#e6dcc8", "#c8642f"])[i % 3], lugar === "ciudad" ? "#8d97a8" : "#e0331f"); }
    };
    if (lugar === "ciudad") {
      // En la ciudad, una calle y un jardín en alto al borde.
      for (let i = Math.floor(s.x / 3) - 14; i < s.x / 3 + 14; i++) suma("k_raya", mat(i * 3, 0.09, lejos + ancho / 2, 0, [1.5, 1, 0.14]), "#f4f0e4");
      const zz = s.z - Math.max(1.6, s.d0 * 0.55);
      const y = s.alto((s.z - zz) / Math.cos(s.az)) + 0.04;
      for (let i = Math.floor(s.x) - 9; i < s.x + 9; i++) suma("k_jardinera", mat(i, y, zz, 0), i % 2 ? "#5f9a3c" : "#8fbf4a", "#4c8a3a");
      return palomas();
    }
    suma("k_surcos", mat(s.x, 0.08, lejos + ancho + 4, 0, [90, 1, 8]), "#7c5a3a", undefined, undefined, 0);
    for (let j = 0; lejos + ancho + 0.3 + j * 0.62 < cerca + 0.6; j++) { const zz = lejos + ancho + 0.3 + j * 0.62; const i0 = Math.round(s.x / 0.62); for (let i = i0 - 16; i < i0 + 16; i++) {
        // Cada tanque, con su siembra delante, y nunca la del que se acaba de ver: se reparten por los planos.
        const x = i * 0.62;
        const suyo = Math.floor((x + 3) / DESFILE.paso) + 1;
        const visto = e.toma.planos.filter((p) => (p.grupo ?? -1) >= 0).findIndex((p) => p.grupo === suyo);
        const cual = suyo < 0 ? 1 : ((visto < 0 ? suyo : visto) + 2) % 3;
        const a = azar(i + 90, j);
        const k = (mide: number, tope: number) => lim(s.alto((s.z - zz) / Math.cos(s.az)) / mide, 0, tope);
        if (cual === 1) { if ((i + j) % 2) suma("k_calabaza", mat(x + (a - 0.5) * 0.2, 0.06, zz, a * 6.3, k(0.38, 1.5) * (0.8 + a * 0.3)), ["#ff8a1f", "#f5741a", "#ffa63a"][Math.floor(a * 3)]); }
        else if (cual === 2) { for (const o of [0, 0.3]) planta("trigo", x + o, zz + (a - 0.5) * 0.3, k(1.02, 0.62), a, j); }
        else planta("col", x, zz, k(0.4, 1.25), a, j);
      } }
    palomas();
    return;
  }
  if (DE_PIE.has(q.tipo)) {
    /** Enredaderas en flor que caen por el muro, unas más largas que otras. */
    const cuelga = (M: (X: number, Y: number, Z: number, K?: number, ry?: number) => THREE.Matrix4, x: number, Y: number, Z: number) => {
      for (const i of [0, 1, 2]) { const b = azar(x * 3 + i + 50, 62); if (b > 0.2) suma("k_guia", M((i - 1) / 3 + (b - 0.5) * 0.2, Y, Z + i * 0.012, 0.75 + b * 1.15), b > 0.6 ? "#4c8a3a" : "#5f9a3c", ["#ff5f95", "#ffffff", "#ffc23a"][Math.floor(azar(x * 3 + i + 50, 63) * 3)]); }
    };
    const d = q.d ?? 3;
    const y = s.y + s.cae(d);
    const k = lim(d / 3, 0.8, 3);
    const w = s.medio(d + 0.5) + 1.2 * k;
    const c = s.centro(d);
    for (let x = Math.floor((c - w) / k); x * k <= c + w; x++) {
      const [px, pz] = en(d, x * k);
      const M = (X: number, Y: number, Z: number, K = 1, ry = 0) => mat(px, y, pz, s.az, k).multiply(mat(X, Y, Z, ry, K));
      const a = azar(x + 50, 61);
      if (q.tipo === "muro") { suma("k_muro", M(0, 0, 0)); cuelga(M, x, -0.13, 0.2); }
      else if (q.tipo === "cerca") { suma("k_cerca", M(0, 0, 0)); if (a > 0.35) suma("k_guia", M(a * 0.5 - 0.2, -0.16, 0.06, 0.7 + a * 0.5), "#5f9a3c", "#ffffff"); }
      else if (q.tipo === "jardinera") { suma("k_jardinera", M(0, 0, 0), "#5f9a3c", "#4c8a3a"); cuelga(M, x, -0.12, 0.3); }
      else { suma("k_puesto", M(0, -0.2, 0)); for (const i of [0, 1]) suma("k_fruta", M(i * 0.5 - 0.25, -0.2, 0.2), FRUTAS[(x * 2 + i + 40) % FRUTAS.length]); }
    }
    return;
  }
  // El suelo: de lo más cerca que se ve hasta un poco antes de la línea. De más alto, todo más grande.
  const esc = Math.max(1, (s.y - 0.06) / 2.1);
  const [d0, d1] = [s.d0 * 0.82 - (q.atras ?? 0), s.d1 * 0.86];
  const largo = d1 - d0;
  const lado = q.atras ?? 0;
  const ancho = (s.medio(d1) + 1 + lado) * 2.6;
  const placa = (id: string, a: number, b: number, color: string, y: number, k = 0) => { const [x, z] = en((a + b) / 2, s.centro((a + b) / 2)); suma(id, mat(x, y, z, s.az, [ancho, 1, b - a]), color, undefined, undefined, k); };
  const filas = (tipo: Primer, a: number, b: number, paso: number, tope = 1) => {
    const p = paso * esc;
    for (let j = 0, d = a; d < b; d = a + ++j * p) for (let i = Math.floor((s.centro(d) - Math.max(1, s.medio(d)) - lado - p) / p); i * p <= s.centro(d) + Math.max(1, s.medio(d)) + lado + p; i++) {
      const r = azar(i + 400, j);
      const k = Math.min(esc * tope, s.alto(d) / (MIDE[tipo] ?? 1));
      if (k < 0.18 * esc) continue;
      const [x, z] = en(d + (r - 0.5) * p * (tipo === "col" ? 0.1 : 0.5), i * p + (azar(i, j + 30) - 0.5) * p * (tipo === "col" ? 0.1 : 0.6));
      if (q.cams && !q.cams.some((c) => { const v = proyecta(c, [x, k * 0.6, z], m.w / m.h); return v.lejos > 0.3 && v.x > -0.12 && v.x < 1.12 && v.y < 1.25; })) continue;
      planta(tipo, x, z, k, r, j);
    }
  };
  if (SIEMBRA.has(q.tipo)) {
    placa("k_surcos", d0 - 2 * esc, d1, q.tipo === "trigo" ? "#a88338" : "#6b4a2c", 0.075);
    filas(q.tipo, d0, d1, { flores: 0.5, maiz: 0.6, col: 0.52, trigo: 0.27 }[q.tipo as "trigo"]);
  } else if (q.tipo === "agua") {
    const [a, b] = [d0 - 2 * esc, d1];
    placa("k_agua", a, b, e.hora > 2 ? "#16506e" : "#2f9fc0", 0.08);
    for (let i = 0; i < 26; i++) { const d = lerp(s.d0, b, azar(i, 71) ** 1.4); const r = esc * (0.1 + azar(i, 73) * 0.16); const [x, z] = en(d, s.centro(d) + (azar(i, 72) - 0.5) * 2.3 * s.medio(d)); suma("k_hoja", mat(x, 0.1, z, i, [r, 1, r]), i % 3 ? "#5fa344" : "#7dbb52"); }
    aves(5, s.d0 * 1.25, b * 0.9, 0.1, true);
  } else {
    const [a, b] = [d0 + largo * (lugar === "ciudad" ? 0 : 0.1), d1];
    placa(lugar === "ciudad" ? "k_calle" : "k_tierra", a, b, lugar === "ciudad" ? "#74777d" : "#d0a06a", 0.08);
    if (lugar === "ciudad") for (let i = -6; i <= 6; i++) { const d = lerp(a, b, 0.5); const [x, z] = en(d, s.centro(d) + i * 0.9 * esc); suma("k_raya", mat(x, 0.09, z, s.az, [0.48 * esc, 1, (b - a) * 0.8]), "#f4f0e4"); }
    else for (const v of [0.3, 0.62]) { const d = lerp(a, b, v); placa("k_tierra", d, d + 0.22 * esc, "#a87c4c", 0.09); }
    aves(8, s.d0 * 1.15, b * 0.92, 0.09, false);
    // La orilla del camino, con pasto alto.
    if (lugar !== "ciudad") filas("trigo", d0, Math.max(a, s.d0 * 1.02), 0.34, 0.42);
  }
}
