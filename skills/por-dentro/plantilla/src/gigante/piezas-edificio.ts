/** Las piezas del edificio que aguanta un terremoto, hechas aquí: sin marcas ni el diseño de ninguno. En metros. */
import * as THREE from "three";
import { bola, caja, cilindro, piel, Pieza, placa, tubo, type P3, type Pinta } from "../mundo/motor.ts";
import { azar } from "../mundo/cuentas.ts";
import { ACERO, CLARO, METAL, viga } from "./piezas.ts";

/** El edificio: lo que mide un piso, cuántos tiene y su planta. */
export const E = { piso: 3.8, pisos: 24, w: 22, l: 13.2 };
/** Lo ancho de cada cuarto de la fachada: lo mismo que mide en el vidrio (`fachada` de mundo/motor.ts). */
const CUARTO = 4.4;
const MADERA: Pinta = { c: "#a9673a", r: 0.55 };
const OSCURO: Pinta = { c: "#2b3240", r: 0.5, m: 0.3 };
const GOMA: Pinta = { c: "#23262d", r: 0.85 };

const HUESO: Pinta = { c: "#f4ead8", r: 0.62 };
const MARCO: Pinta = { c: "#20262f", r: 0.38, m: 0.35 };
/** Una mata de hojas, baja y tupida. */
const verde = (p: Pieza, x: number, y: number, z: number, w: number, n: number, s: number) => { for (let i = 0; i < n; i++) p.pon(bola(s * (0.8 + 0.5 * azar(i, 3)), 7, 5), { c: ["#3f7f3a", "#5c9a45", "#2f6a35", "#79a94e"][i % 4], r: 0.9 }, [x + ((i + 0.5) / n - 0.5) * w, y + s * 0.5 * azar(i, 5), z + (azar(i, 7) - 0.5) * s]); };
/** Un piso por fuera, sin sus vidrios: la losa, las costillas, los marcos, y unos balcones con sus plantas que cambian de lugar (`par`: 0 o 1; 2, sin balcones). */
export function nivel(cerca: boolean, par: number): THREE.BufferGeometry {
  const p = new Pieza();
  const { piso: h, w, l } = E;
  const caras: [number, number, number][] = [[w, l, 0], [l, w, Math.PI / 2], [w, l, Math.PI], [l, w, -Math.PI / 2]];
  p.pon(cerca ? caja(w + 0.5, 0.34, l + 0.5, 0.05) : new THREE.BoxGeometry(w + 0.5, 0.34, l + 0.5), HUESO, [0, 0.02, 0]);
  p.pon(new THREE.BoxGeometry(w - 0.9, 0.1, l - 0.9), { c: "#4a3a30", r: 0.9 }, [0, h - 0.2, 0]);
  for (const [largo, otro, a] of caras) {
    const q = new Pieza();
    const n = Math.round(largo / CUARTO);
    const z = otro / 2;
    // las costillas que suben, y el antepecho de color bajo cada ventana
    for (let i = 0; i <= n; i++) q.pon(cerca ? caja(0.34, h, 0.62, 0.03) : new THREE.BoxGeometry(0.34, h, 0.62), i % n ? HUESO : ACERO, [-largo / 2 + i * CUARTO, h / 2, z - 0.02]);
    for (let i = 0; i < n; i++) {
      const x = -largo / 2 + (i + 0.5) * CUARTO;
      const sale = par > 1 ? false : a % Math.PI === 0 ? (i + par) % 2 === 0 && i % 4 !== 3 : i === 1 && par === 0;
      if (cerca) { for (const u of [-1.37, 0, 1.37]) q.pon(new THREE.BoxGeometry(0.07, h - 0.36, 0.1), MARCO, [x + u, h / 2 + 0.02, z - 0.2]); for (const y of [0.24, 2.9, h - 0.2]) q.pon(new THREE.BoxGeometry(CUARTO - 0.3, 0.07, 0.1), MARCO, [x, y, z - 0.2]); }
      else q.pon(new THREE.BoxGeometry(CUARTO - 0.3, 0.12, 0.1), MARCO, [x, 2.9, z - 0.2]);
      if (!sale) { q.pon(new THREE.BoxGeometry(CUARTO - 0.34, 0.46, 0.14), { c: "#ffffff", z: 1, r: 0.55 }, [x, 0.42, z - 0.08]); continue; }
      // el balcón: su piso, el barandal de vidrio con pasamanos, las plantas y una silla
      const d = 1.5;
      q.pon(cerca ? caja(CUARTO - 0.1, 0.2, d, 0.03) : new THREE.BoxGeometry(CUARTO - 0.1, 0.2, d), HUESO, [x, 0.05, z + d / 2]);
      q.pon(new THREE.BoxGeometry(CUARTO - 0.3, 0.03, d - 0.1), { c: "#a8683a", r: 0.6 }, [x, -0.065, z + d / 2]);
      q.pon(new THREE.BoxGeometry(CUARTO - 0.2, 0.86, 0.04), { c: "#86b9c4", r: 0.08, m: 0.35 }, [x, 0.62, z + d - 0.06]);
      for (const s of [-1, 1]) q.pon(new THREE.BoxGeometry(0.04, 0.86, d - 0.1), { c: "#86b9c4", r: 0.08, m: 0.35 }, [x + s * (CUARTO / 2 - 0.08), 0.62, z + d / 2]);
      q.pon(new THREE.BoxGeometry(CUARTO - 0.1, 0.06, 0.09), { c: "#d9a24a", r: 0.35, m: 0.6 }, [x, 1.07, z + d - 0.06]);
      if (cerca) {
        q.pon(caja(1.7, 0.34, 0.34, 0.03), { c: "#e9dcc6", r: 0.8 }, [x - 1, 0.32, z + d - 0.34]); verde(q, x - 1, 0.62, z + d - 0.32, 1.5, 9, 0.2);
        q.pon(caja(0.55, 0.08, 0.5, 0.03), { c: "#ffffff", z: 1, r: 0.8 }, [x + 1.1, 0.5, z + 0.7]); q.pon(caja(0.55, 0.5, 0.07, 0.03), { c: "#ffffff", z: 1, r: 0.8 }, [x + 1.1, 0.76, z + 0.45]);
      } else verde(q, x - 1, 0.6, z + d - 0.32, 1.5, 3, 0.36);
    }
    p.mete(q, new THREE.Matrix4().makeRotationY(a));
  }
  return p.junta();
}
/** Los vidrios de un piso: uno por cara. Lo de adentro y lo que reflejan lo pinta su material (`fachada`). */
export function vidrios(): THREE.BufferGeometry {
  const p = new Pieza();
  const { piso: h, w, l } = E;
  for (const [largo, otro, a] of [[w, l, 0], [l, w, Math.PI / 2], [w, l, Math.PI], [l, w, -Math.PI / 2]] as const) { const q = new Pieza().pon(new THREE.PlaneGeometry(largo - 0.3, h - 0.3), { c: "#ffffff", r: 0.07, m: 0.3, emi: 31 }, [0, h / 2 + 0.05, otro / 2 - 0.24]); p.mete(q, new THREE.Matrix4().makeRotationY(a)); }
  return p.junta();
}
/** El mismo piso sin fachada: la losa, las columnas y las vigas. */
export function hueso(): THREE.BufferGeometry {
  const p = new Pieza();
  const { piso: h, w, l } = E;
  p.pon(new THREE.BoxGeometry(w, 0.28, l), { c: "#e4dac6", r: 0.85 }, [0, 0, 0]);
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 2; j++) p.pon(new THREE.BoxGeometry(0.62, h, 0.62), ACERO, [-w / 2 + 0.4 + (i * (w - 0.8)) / 4, h / 2, -l / 2 + 0.4 + (j * (l - 0.8)) / 2]);
  for (const s of [-1, 0, 1]) p.pon(new THREE.BoxGeometry(w, 0.5, 0.34), ACERO, [0, h - 0.34, s * (l / 2 - 0.4)]);
  for (let i = 0; i <= 4; i++) p.pon(new THREE.BoxGeometry(0.34, 0.5, l), ACERO, [-w / 2 + 0.4 + (i * (w - 0.8)) / 4, h - 0.34, 0]);
  // lo que hay en el piso: escritorios, libreros, plantas y sus lámparas
  p.pon(new THREE.BoxGeometry(w - 0.6, 0.02, l - 0.6), { c: "#b98652", r: 0.6 }, [0, 0.15, 0]);
  p.pon(new THREE.BoxGeometry(5, h - 0.7, 3.6), { c: "#d9c6a4", r: 0.9 }, [0, h / 2 - 0.2, -0.6]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * (4 + i * 2.5); for (const z of [3.4, -3.6]) { p.pon(new THREE.BoxGeometry(1.6, 0.07, 0.8), { c: "#f1ece0", r: 0.5 }, [x, 0.88, z]); p.pon(new THREE.BoxGeometry(1.5, 0.66, 0.06), { c: "#7d5334", r: 0.6 }, [x, 0.5, z]); p.pon(new THREE.BoxGeometry(0.62, 0.38, 0.05), { c: "#9ad6ff", emi: 10.9, r: 0.3 }, [x, 1.2, z - 0.1]); p.pon(new THREE.BoxGeometry(0.5, 0.9, 0.5), { c: ["#e8633a", "#1f9a8a", "#ffc53a"][i], r: 0.9 }, [x, 0.6, z + 0.8]); } p.pon(new THREE.BoxGeometry(1.5, 0.06, 0.3), { c: "#fff0d0", emi: 13, r: 0.4 }, [x, h - 0.66, 1]); }
  for (const x of [-9.6, 2.9]) verde(p, x, 0.9, 4.6, 0.7, 6, 0.3);
  return p.junta();
}
/** La azotea: su pretil, un jardín con pérgola y mesas, el cuarto de máquinas, los tanques y la antena. */
export function azotea(): THREE.BufferGeometry {
  const p = new Pieza();
  const { w, l } = E;
  p.pon(caja(w + 0.9, 0.5, l + 0.9, 0.06), HUESO, [0, 0.1, 0]); p.pon(new THREE.BoxGeometry(w - 0.8, 0.04, l - 0.8), { c: "#b98a5a", r: 0.8 }, [0, 0.37, 0]);
  for (const s of [-1, 1]) { p.pon(new THREE.BoxGeometry(w + 0.6, 0.9, 0.24), ACERO, [0, 0.75, s * (l / 2 + 0.2)]); p.pon(new THREE.BoxGeometry(0.24, 0.9, l + 0.6), ACERO, [s * (w / 2 + 0.2), 0.75, 0]); verde(p, 0, 1, s * (l / 2 - 0.5), w - 3, 26, 0.5); }
  p.pon(caja(6.4, 3.6, 5, 0.1), { c: "#e9dfcb", r: 0.8 }, [-5, 2.1, -1.6]); p.pon(caja(6.9, 0.3, 5.5, 0.08), ACERO, [-5, 4, -1.6]); p.pon(caja(1, 2.1, 0.08, 0.02), { c: "#2f6f6a", r: 0.5 }, [-5, 1.4, 0.95]);
  for (let i = 0; i < 5; i++) p.pon(new THREE.BoxGeometry(0.9, 0.5, 0.1), MARCO, [-7.2 + i * 1.1, 3, 0.94]);
  for (const x of [-7, -4]) { p.pon(cilindro(0.95, 0.95, 1.9, 24), { c: "#3a4048", r: 0.7 }, [x, 5.1, -2]); p.pon(cilindro(1, 0.2, 0.4, 24), { c: "#4a515a", r: 0.7 }, [x, 6.25, -2]); }
  // la pérgola, sus mesas y sus sombrillas
  for (const x of [0.5, 5.5]) for (const z of [-4.4, -0.4]) p.pon(caja(0.18, 2.6, 0.18, 0.02), { c: "#9a5f35", r: 0.7 }, [x, 1.7, z]); for (let i = 0; i < 9; i++) p.pon(caja(5.6, 0.14, 0.1, 0.02), { c: "#a8683a", r: 0.7 }, [3, 3.05, -4.5 + i * 0.52]); verde(p, 3, 3.15, -3, 4.6, 12, 0.34);
  for (const [x, z, c] of [[2, 2.6, "#ffc53a"], [6.4, 2.2, "#1f9a8a"], [8.8, -2.6, "#e8633a"]] as const) { p.pon(cilindro(0.05, 0.05, 2.5, 8), METAL, [x, 1.6, z]); p.pon(new THREE.ConeGeometry(1.5, 0.6, 10), { c, r: 0.85 }, [x, 2.9, z]); p.pon(cilindro(0.55, 0.55, 0.06, 18), { c: "#f5f1e6", r: 0.5 }, [x, 1.1, z]); for (const a of [0.6, 2.7, 4.8]) p.pon(cilindro(0.22, 0.22, 0.5, 12), { c, r: 0.8 }, [x + Math.cos(a) * 1.05, 0.65, z + Math.sin(a) * 1.05]); }
  p.pon(cilindro(0.16, 0.05, 11, 10), { c: "#f4ecdc", r: 0.5 }, [-5.4, 9.6, -2]); for (const y of [7, 10]) p.pon(cilindro(0.2, 0.17, 1.2, 10), { c: "#e2401f", r: 0.5 }, [-5.4, y, -2]);
  p.pon(bola(0.28, 12, 8), { c: "#ff4a2c", emi: 13 }, [-5.4, 15.2, -2]);
  return p.junta();
}
/** La planta baja: las puertas de vidrio, la marquesina con sus luces, los toldos y las jardineras. */
export function entrada(): THREE.BufferGeometry {
  const p = new Pieza();
  const { w, l } = E;
  const z = l / 2;
  p.pon(caja(8.6, 0.32, 3.8, 0.06), HUESO, [0, 3.46, z + 1.8]); p.pon(caja(8.64, 0.12, 3.84, 0.03), ACERO, [0, 3.26, z + 1.8]); p.pon(new THREE.BoxGeometry(8.2, 0.03, 3.4), { c: "#a8683a", r: 0.6 }, [0, 3.18, z + 1.8]);
  for (let i = 0; i < 5; i++) p.pon(cilindro(0.14, 0.14, 0.04, 16), { c: "#fff0d0", emi: 14, r: 0.4 }, [-3.2 + i * 1.6, 3.15, z + 2.4]);
  for (const s of [-1, 1]) { p.pon(cilindro(0.17, 0.17, 3.2, 18), METAL, [s * 3.9, 1.6, z + 3.3]); p.pon(caja(0.5, 0.2, 0.5, 0.04), HUESO, [s * 3.9, 0.3, z + 3.3]); }
  for (let i = -2; i < 2; i++) { const x = (i + 0.5) * 1.9; for (const s of [-1, 1]) p.pon(caja(0.09, 2.9, 0.12, 0.01), MARCO, [x + s * 0.88, 1.7, z + 0.02]); for (const y of [0.28, 2.6, 3.12]) p.pon(caja(1.8, 0.09, 0.12, 0.01), MARCO, [x, y, z + 0.02]); p.pon(cilindro(0.03, 0.03, 1.1, 10), { c: "#d9a24a", r: 0.25, m: 0.8 }, [x + (i % 2 ? -0.66 : 0.66), 1.5, z + 0.14]); }
  // los toldos de los dos locales y su jardinera
  for (const s of [-1, 1]) {
    const x = s * 7.4;
    for (let i = 0; i < 12; i++) p.pon(new THREE.BoxGeometry(0.48, 0.05, 1.5), { c: i % 2 ? "#f5f1e6" : s > 0 ? "#1f8f86" : "#e0a02c", r: 0.85 }, [x - 2.64 + i * 0.48, 2.95, z + 0.8], [0.42, 0, 0]);
    p.pon(caja(5.2, 0.5, 0.8, 0.06), { c: "#cdbb9c", r: 0.9 }, [x, 0.45, z + 2.1]); verde(p, x, 0.95, z + 2.1, 4.8, 20, 0.34);
    for (let i = 0; i < 9; i++) p.pon(bola(0.1, 8, 6), { c: ["#ff6a45", "#ffc53a", "#f7f1e2"][i % 3], r: 0.7 }, [x - 2.2 + i * 0.55, 1.28, z + 2.15 + (i % 2) * 0.2]);
  }
  p.pon(new THREE.BoxGeometry(w + 2, 0.3, l + 2), { c: "#cbb898", r: 0.9 }, [0, 0.06, 0]);
  return p.junta();
}
/** La plaza que rodea la torre: prados con su borde, sus setos y sus flores, y franjas de dos piedras hasta la calle. */
export function plaza(): THREE.BufferGeometry {
  const p = new Pieza();
  for (const s of [-1, 1]) for (const [z, l] of [[-15, 15], [3.5, 15]] as const) {
    p.pon(caja(9.6, 0.34, l, 0.08), { c: "#e6d6b6", r: 0.9 }, [s * 18.6, 0.24, z]); p.pon(caja(9, 0.2, l - 0.6, 0.06), { c: "#6fa548", r: 1 }, [s * 18.6, 0.38, z]);
    verde(p, s * 18.6, 0.66, z + l / 2 - 0.8, 8.4, 20, 0.42); verde(p, s * 18.6, 0.66, z - l / 2 + 0.8, 8.4, 20, 0.42);
    for (let i = 0; i < 40; i++) p.pon(bola(0.12, 6, 4), { c: ["#ff6a45", "#ffc53a", "#f7f1e2", "#e85a8a"][i % 4], r: 0.7 }, [s * 18.6 + (azar(i, z + 31) - 0.5) * 8, 0.56, z + (azar(i, 32) - 0.5) * (l - 3)]);
  }
  for (let i = 0; i < 11; i++) p.pon(new THREE.BoxGeometry(1.1, 0.03, 9.4), { c: i % 2 ? "#c99a63" : "#eadcbc", r: 0.85 }, [-12 + i * 2.4, 0.2, 16.6]);
  for (const z of [11.6, 21.4]) p.pon(new THREE.BoxGeometry(27, 0.032, 0.6), { c: "#a8683a", r: 0.85 }, [0, 0.2, z]);
  for (const s of [-1, 1]) for (const z of [12.8, 20]) { p.pon(cilindro(0.9, 0.75, 0.8, 24), { c: "#e6d6b6", r: 0.85 }, [s * 11.6, 0.6, z]); verde(p, s * 11.6, 1.2, z, 1, 7, 0.45); }
  return p.junta();
}
/** La banqueta de enfrente: la guarnición, las bancas, los arriates, los bolardos, las bicicletas y la parada. De x −24 a 24; la orilla de la calle, en z = 0. */
export function acera(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(48, 0.24, 0.34, 0.03), { c: "#e9dfcb", r: 0.85 }, [0, 0.1, 0]);
  for (let i = -4; i <= 4; i++) { const x = i * 5.2 + 1.3; p.pon(caja(1.7, 0.16, 1.7, 0.03), { c: "#8f8572", r: 0.95 }, [x, 0.19, -1.6]); p.pon(new THREE.BoxGeometry(1.4, 0.06, 1.4), { c: "#4a3322", r: 1 }, [x, 0.26, -1.6]); verde(p, x, 0.34, -1.6, 1.2, 6, 0.17); }
  for (const x of [-9, 9.6, 17]) { for (let i = 0; i < 4; i++) p.pon(caja(2.2, 0.05, 0.12, 0.01), { c: "#a8683a", r: 0.6 }, [x, 0.6, -3.2 + i * 0.15]); for (let i = 0; i < 2; i++) p.pon(caja(2.2, 0.12, 0.04, 0.01), { c: "#a8683a", r: 0.6 }, [x, 0.84 + i * 0.18, -3.32]); for (const s of [-1, 1]) p.pon(caja(0.07, 0.95, 0.5, 0.02), OSCURO, [x + s * 0.9, 0.5, -3.05]); }
  // frente a la puerta no hay: ahí se para la cámara
  for (let i = 0; i < 17; i++) { const x = -22 + i * 2.75; if (Math.abs(x) < 4) continue; p.pon(cilindro(0.08, 0.08, 0.8, 12), OSCURO, [x, 0.5, -0.45]); p.pon(cilindro(0.085, 0.085, 0.1, 12), { c: "#ffc53a", r: 0.5 }, [x, 0.78, -0.45]); }
  for (let k = 0; k < 3; k++) { const x = -15 + k * 0.9; for (const s of [-1, 1]) p.pon(new THREE.TorusGeometry(0.33, 0.025, 8, 24), OSCURO, [x, 0.5, -2.6 + s * 0.52], [0, Math.PI / 2, 0]); const c: Pinta = { c: ["#e2401f", "#1f8f86", "#ffc53a"][k], r: 0.4 }; viga(p, [x, 0.5, -3.12], [x, 1, -2.5], 0.04, 0.04, c); viga(p, [x, 1, -2.5], [x, 0.5, -2.08], 0.04, 0.04, c); viga(p, [x, 0.5, -2.7], [x, 1, -2.95], 0.04, 0.04, c); p.pon(caja(0.14, 0.05, 0.26, 0.02), OSCURO, [x, 1.05, -2.96]); p.pon(caja(0.5, 0.03, 0.03, 0.01), OSCURO, [x, 1.1, -2.44]); }
  return p.junta();
}
/** Un tenis de treinta centímetros justos, de la punta (en x = 0.3) al talón (en x = 0). Pisa en y = 0. */
export function zapato(): THREE.BufferGeometry {
  const p = new Pieza();
  const suela: [number, number][] = [[0, 0.03], [0.02, 0.039], [0.09, 0.037], [0.17, 0.045], [0.235, 0.049], [0.28, 0.034], [0.3, 0.012]];
  const s = new THREE.Shape(); s.moveTo(0, 0); s.splineThru(suela.map(([x, z]) => new THREE.Vector2(x, z))); s.splineThru([...suela].reverse().map(([x, z]) => new THREE.Vector2(x, -z * 0.92)));
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false, curveSegments: 30 }).rotateX(-Math.PI / 2), { c: "#f7f3ea", r: 0.6 }, [0, 0.004, 0]);
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 30 }).rotateX(-Math.PI / 2), { c: "#c98a4a", r: 0.8 }, [0, 0, 0]);
  const corte = (x: number, w: number, h: number): P3[] => Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return [x, 0.024 + (Math.sin(a) > 0 ? h * Math.sin(a) ** 0.75 : 0), Math.cos(a) * w]; });
  p.pon(piel([corte(0.006, 0.024, 0.07), corte(0.02, 0.035, 0.084), corte(0.075, 0.036, 0.09), corte(0.13, 0.038, 0.088), corte(0.18, 0.043, 0.066), corte(0.235, 0.045, 0.048), corte(0.275, 0.033, 0.038), corte(0.292, 0.014, 0.02)], true, true, 0), { c: "#ffffff", z: 1, r: 0.75 });
  p.pon(bola(1, 20, 12), { c: "#1c2029", r: 0.9 }, [0.066, 0.108, 0], [0, 0, -0.05], [0.05, 0.016, 0.026]); p.pon(new THREE.TorusGeometry(1, 0.17, 10, 30), { c: "#ffffff", z: 1, r: 0.8, ao: () => 0.85 }, [0.066, 0.11, 0], [Math.PI / 2, 0.05, 0], [0.055, 0.031, 0.04]);
  for (let i = 0; i < 5; i++) { const x = 0.128 + i * 0.017; const y = 0.112 - i * 0.0125; p.pon(tubo([[x, y - 0.012, 0.028], [x + 0.002, y + 0.004, 0], [x, y - 0.012, -0.028]], [[0.0035, 0.0035], [0.004, 0.004], [0.0035, 0.0035]], 8, 5), { c: "#ffffff", r: 0.8 }); }
  p.pon(tubo([[0.05, 0.05, 0.0385], [0.09, 0.066, 0.0385], [0.14, 0.05, 0.0415], [0.2, 0.034, 0.045]], [[0.005, 0.002], [0.009, 0.002], [0.007, 0.002], [0.002, 0.001]], 8, 6), { c: "#ffffff", r: 0.6 });
  return p.junta();
}
/** Un tubo enterrado, con sus coples: de x −4 a 4, de radio 1. */
export function tuberia(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(1, 1, 8, 26), { c: "#ffffff", z: 1, r: 0.5, m: 0.1 }, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const x of [-3.4, 0.6]) { p.pon(cilindro(1.22, 1.22, 0.5, 26), { c: "#ffffff", z: 1, r: 0.45, m: 0.2, ao: () => 0.86 }, [x, 0, 0], [0, 0, Math.PI / 2]); for (let i = 0; i < 8; i++) p.pon(cilindro(0.1, 0.1, 0.62, 6), METAL, [x, Math.cos(i * 0.785) * 1.1, Math.sin(i * 0.785) * 1.1], [0, 0, Math.PI / 2]); }
  return p.junta();
}
/** Las raíces de un árbol, que cuelgan de y = 0 tres metros. */
export function raices(): THREE.BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.5; const L = 1.5 + 1.4 * azar(i, 2); const q = (k: number): P3 => [Math.sin(a) * L * k + 0.16 * Math.sin(k * 7 + i), -Math.cos(a) * L * k * 1.05, 0.16 * Math.sin(k * 5 + i * 2)]; const g = 0.1 * (1.2 - Math.abs(a) * 0.35); p.pon(tubo([[0, 0.15, 0], q(0.25), q(0.5), q(0.75), q(1)], [[g, g], [g * 0.75, g * 0.75], [g * 0.5, g * 0.5], [g * 0.3, g * 0.3], [0.008, 0.008]], 8, 5), { c: i % 2 ? "#7a5636" : "#8e6844", r: 0.95 }); if (i % 2) p.pon(tubo([q(0.5), mezcla3(q(0.7), [0.3, -0.1, 0.1]), mezcla3(q(0.9), [0.55, -0.2, 0])], [[g * 0.4, g * 0.4], [g * 0.24, g * 0.24], [0.006, 0.006]], 7, 4), { c: "#8e6844", r: 0.95 }); }
  return p.junta();
}
const mezcla3 = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** La fachada transparente de un piso, para ver su esqueleto. */
export const cristal = () => new Pieza().pon(new THREE.BoxGeometry(E.w + 0.1, E.piso - 0.34, E.l + 0.1), { c: "#bfe4f2", r: 0.06, m: 0.2 }, [0, E.piso / 2, 0]).junta();

/** Un aislador, de un metro de alto: hojas de goma y de acero, apiladas, entre dos placas con sus tornillos. `medio`: cortado, para verle el corazón de plomo. */
export function aislador(medio = false): THREE.BufferGeometry {
  const p = new Pieza();
  const n = medio ? 14 : 9;
  const a0 = Math.PI / 2 - 0.3;
  const arco = medio ? Math.PI * 1.5 : Math.PI * 2;
  const alto = 0.74 / n;
  const perfil = (pts: [number, number][], c: Pinta) => p.pon(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), medio ? 84 : 44, medio ? a0 - Math.PI / 2 + Math.PI / 2 : 0, arco), c);
  const cara = (r0: number, r1: number, y: number, h: number, c: Pinta) => { if (medio) for (const a of [a0, a0 + arco]) p.pon(new THREE.PlaneGeometry(r1 - r0, h).translate((r0 + r1) / 2, 0, 0), c, [0, y, 0], [0, a - Math.PI / 2, 0]); };
  for (let i = 0; i < n; i++) {
    const y = 0.13 + i * alto;
    // la goma, con la panza un poco salida, y la hoja de acero que la sigue, con su óxido en la orilla
    perfil([[0.545, y], [0.566, y + alto * 0.16], [0.573, y + alto * 0.34], [0.566, y + alto * 0.52], [0.545, y + alto * 0.68]], { ...GOMA, ao: (x, _, z) => 0.9 + 0.35 * azar(Math.round(Math.atan2(z, x) * 9), i) });
    cara(0.15, 0.56, y + alto * 0.34, alto * 0.68, GOMA);
    if (i < n - 1) { perfil([[0.54, y + alto * 0.68], [0.588, y + alto * 0.7], [0.588, y + alto * 0.98], [0.54, y + alto]], { c: "#c7cfd6", r: 0.3, m: 0.75, ao: (x, _, z) => (azar(Math.round(Math.atan2(z, x) * 14), i + 40) > 0.78 ? 0.62 : 1) }); cara(0.15, 0.585, y + alto * 0.84, alto * 0.32, { c: "#dfe5ea", r: 0.22, m: 0.8 }); }
  }
  if (medio) { p.pon(cilindro(0.15, 0.15, 0.78, 44), { c: "#8893a6", r: 0.34, m: 0.6, ao: (_, y) => 1 + 0.07 * Math.sin(y * 90) }, [0, 0.5, 0]); for (const y of [0.13, 0.87]) p.pon(new THREE.TorusGeometry(0.153, 0.012, 8, 44), METAL, [0, y, 0], [Math.PI / 2, 0, 0]); }
  for (const s of [-1, 1]) {
    const y = s < 0 ? 0.06 : 0.94;
    p.pon(caja(1.5, 0.07, 1.5, 0.02), { c: "#ffffff", z: 1, r: 0.42, m: 0.25 }, [0, y - s * -0.025, 0]); p.pon(cilindro(0.64, 0.64, 0.05, 56), { c: "#aab4bd", r: 0.35, m: 0.7 }, [0, y - s * 0.03, 0]);
    // las cartelas y los pernos, con rondana y tuerca
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const [x, z] = [a * 0.64, b * 0.64]; p.pon(cilindro(0.075, 0.075, 0.012, 22), METAL, [x, y - s * 0.014, z]); p.pon(cilindro(0.055, 0.055, 0.05, 6), METAL, [x, y - s * 0.045, z], [0, a * 0.4, 0]); p.pon(cilindro(0.026, 0.026, 0.05, 12), { c: "#8d969e", r: 0.35, m: 0.8 }, [x, y - s * 0.09, z]); }
    for (const a of [-1, 1]) { p.pon(cilindro(0.05, 0.05, 0.05, 6), METAL, [a * 0.67, y - s * 0.045, 0]); p.pon(cilindro(0.05, 0.05, 0.05, 6), METAL, [0, y - s * 0.045, a * 0.67]); }
  }
  return p.junta();
}

/** El piso de una oficina, abierto por el frente: el suelo, el plafón y el ventanal con la ciudad detrás. */
export function oficina(): THREE.BufferGeometry {
  const p = new Pieza();
  const [X, Z, A] = [6.4, 4, 3.1];
  for (let i = 0; i < 16; i++) for (let k = 0; k < 11; k++) p.pon(new THREE.BoxGeometry(0.79, 0.04, 0.79), { c: (i + k) % 2 ? "#7d8ea0" : "#73849a", r: 0.95 }, [-X + 0.4 + i * 0.8, -0.02, -Z + 0.4 + k * 0.8]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, Z * 2 + 1), { c: "#f2ede2", r: 0.9 }, [0, A + 0.08, 0.5]);
  for (let i = 0; i < 9; i++) p.pon(new THREE.BoxGeometry(0.04, 0.02, Z * 2 + 1), { c: "#c9c2b4", r: 0.9 }, [-X + i * 1.6, A - 0.005, 0.5]);
  for (let k = 0; k < 7; k++) p.pon(new THREE.BoxGeometry(X * 2, 0.02, 0.04), { c: "#c9c2b4", r: 0.9 }, [0, A - 0.005, -Z + k * 1.3]);
  for (const x of [-4, -0.8, 2.4, 5.6]) for (const z of [-2.05, 0.55, 3.15]) p.pon(new THREE.BoxGeometry(1.4, 0.03, 0.6), { c: "#fff3d8", emi: 11.6, r: 0.4 }, [x, A - 0.01, z]);
  for (const s of [-1, 1]) { p.pon(caja(0.5, 0.5, 0.5, 0.06), { c: "#e9dcc6", r: 0.8 }, [s * 5.6, 0.25, -3.1]); verde(p, s * 5.6, 0.8, -3.1, 0.5, 12, 0.24); }
  for (let i = 0; i <= 5; i++) p.pon(caja(0.24, A, 0.3, 0.02), ACERO, [-X + (i * X * 2) / 5, A / 2, -Z]);
  p.pon(caja(X * 2, 0.5, 0.3, 0.03), CLARO, [0, 0.25, -Z]); p.pon(caja(X * 2, 0.24, 0.3, 0.03), CLARO, [0, A - 0.12, -Z]);
  for (const s of [-1, 1]) { p.pon(new THREE.BoxGeometry(0.16, A, Z * 2 + 1), { c: "#f0d9a8", r: 0.9 }, [s * X, A / 2, 0.5]); p.pon(caja(0.06, 1, 1.5, 0.02), { c: s > 0 ? "#2f6fe0" : "#e8633a", r: 0.8 }, [s * (X - 0.12), 1.8, -1.4]); }
  return p.junta();
}
/** Un escritorio con su pantalla, sus papeles y su taza. */
export function escritorio(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(1.9, 0.06, 0.85, 0.02), { c: "#f1ece0", r: 0.5 }, [0, 0.74, 0]); for (const s of [-1, 1]) p.pon(caja(0.06, 0.72, 0.7, 0.01), OSCURO, [s * 0.86, 0.37, 0]);
  p.pon(caja(1.7, 0.36, 0.04, 0.01), MADERA, [0, 0.52, -0.36]);
  p.pon(caja(0.84, 0.5, 0.05, 0.02), OSCURO, [-0.25, 1.2, -0.18]); p.pon(new THREE.BoxGeometry(0.76, 0.42, 0.01), { c: "#8fd0ff", emi: 10.8, r: 0.4 }, [-0.25, 1.2, -0.15]); p.pon(caja(0.08, 0.2, 0.06, 0.02), OSCURO, [-0.25, 0.86, -0.2]); p.pon(caja(0.34, 0.02, 0.2, 0.005), OSCURO, [-0.25, 0.78, -0.18]);
  p.pon(caja(0.5, 0.025, 0.17, 0.01), { c: "#39404e", r: 0.7 }, [-0.25, 0.785, 0.14]);
  for (let i = 0; i < 3; i++) p.pon(new THREE.BoxGeometry(0.24, 0.006, 0.32), { c: "#fffdf5", r: 0.95 }, [0.5 + i * 0.03, 0.775 + i * 0.007, 0.05], [0, i * 0.3, 0]);
  p.pon(cilindro(0.045, 0.045, 0.1, 16), { c: "#ffc53a", r: 0.5 }, [0.25, 0.82, 0.18]);
  return p.junta();
}
/** La silla de ruedas chicas. */
export function silla(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(0.5, 0.09, 0.5, 0.04), { c: "#ffffff", z: 1, r: 0.9 }, [0, 0.5, 0]); p.pon(caja(0.48, 0.6, 0.08, 0.04), { c: "#ffffff", z: 1, r: 0.9 }, [0, 0.9, 0.25], [0.1, 0, 0]);
  p.pon(cilindro(0.035, 0.035, 0.4, 10), METAL, [0, 0.28, 0]);
  for (let i = 0; i < 5; i++) { const a = i * 1.257; viga(p, [0, 0.09, 0], [Math.cos(a) * 0.28, 0.07, Math.sin(a) * 0.28], 0.04, 0.03, METAL); p.pon(bola(0.035, 8, 6), OSCURO, [Math.cos(a) * 0.28, 0.035, Math.sin(a) * 0.28]); }
  return p.junta();
}
/** Una lámpara que cuelga de y = 0. */
export function lampara(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.012, 0.012, 0.8, 8), OSCURO, [0, -0.4, 0]);
  p.pon(cilindro(0.36, 0.07, 0.3, 26), { c: "#ffffff", z: 1, r: 0.5 }, [0, -0.92, 0]);
  p.pon(bola(0.15, 16, 12), { c: "#ffe6b0", emi: 13, r: 0.4 }, [0, -1.02, 0]);
  return p.junta();
}

/** La bola que cuelga en lo alto, de discos de acero soldados; su centro va en el origen. De radio 1. */
export function masa(): THREE.BufferGeometry {
  const p = new Pieza();
  const n = 21;
  for (let i = 0; i < n; i++) { const y = -1 + ((i + 0.5) * 2) / n; const r = Math.sqrt(Math.max(0, 1 - y * y)); p.pon(cilindro(r, r, (2 / n) * 0.86, 56), { c: "#ffffff", z: 1, r: 0.32, m: 0.45 }, [0, y, 0]); }
  p.pon(new THREE.SphereGeometry(0.965, 40, 24), { c: "#6d4a12", r: 0.6, m: 0.3 });
  p.pon(cilindro(0.42, 0.34, 0.3, 30), OSCURO, [0, -1.02, 0]);
  return p.junta();
}
/** El balcón desde donde se mira, de ancho `w`. */
export function balcon(w: number): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(w, 0.24, 2.4, 0.03), { c: "#d8cdb8", r: 0.7 }, [0, -0.12, 0]);
  for (let x = -w / 2; x <= w / 2; x += 0.9) p.pon(cilindro(0.025, 0.025, 1, 8), METAL, [x, 0.5, -1.1]);
  p.pon(cilindro(0.04, 0.04, w, 12), METAL, [0, 1.04, -1.1], [0, 0, Math.PI / 2]); p.pon(cilindro(0.02, 0.02, w, 8), METAL, [0, 0.55, -1.1], [0, 0, Math.PI / 2]);
  return p.junta();
}

/** La tabla con ruedas, a lo largo de x; su cara de arriba queda en y = 0.14. */
export function patineta(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(placa(0.94, 0.26, 0.025, 0.13, 0.008, 8), { c: "#ffffff", z: 1, r: 0.6 }, [0, 0.115, 0]);
  p.pon(placa(0.9, 0.23, 0.006, 0.115, 0.002, 8), { c: "#1a2030", r: 0.95 }, [0, 0.139, 0]);
  for (const s of [-1, 1]) { p.pon(caja(0.07, 0.045, 0.12, 0.01), METAL, [s * 0.28, 0.095, 0]); p.pon(cilindro(0.012, 0.012, 0.26, 8), METAL, [s * 0.28, 0.06, 0], [Math.PI / 2, 0, 0]); }
  return p.junta();
}
export function ruedita(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.055, 0.055, 0.05, 24), { c: "#ffc53a", r: 0.5 }, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) p.pon(new THREE.BoxGeometry(0.02, 0.09, 0.054), { c: "#e2401f", r: 0.5 }, [0, 0, 0], [0, 0, (i * Math.PI) / 3]);
  return p.junta();
}

/** Un pedazo de muro de ladrillo de 2 × 1.75 m, con su ventana si `v`. */
export function muro(v: boolean): THREE.BufferGeometry {
  const p = new Pieza();
  const [w, h] = [2, 1.75];
  const hila = 0.125;
  p.pon(new THREE.BoxGeometry(w, h, 0.2), { c: "#c9b8a0", r: 1 }, [0, 0, -0.02]);
  for (let j = 0; j < h / hila; j++) for (let i = 0; i < 9; i++) {
    const x = -w / 2 + 0.125 + i * 0.25 - (j % 2 ? 0.125 : 0);
    const y = -h / 2 + hila * (j + 0.5);
    const [a, b] = [Math.max(-w / 2, x - 0.1175), Math.min(w / 2, x + 0.1175)];
    if (b - a < 0.02 || (v && Math.abs(x) < 0.5 && Math.abs(y + 0.02) < 0.62)) continue;
    p.pon(new THREE.BoxGeometry(b - a, hila - 0.018, 0.1), { c: ["#a94f35", "#b85a3c", "#9c452e", "#c0664a"][(i * 3 + j * 5) % 4], r: 0.95 }, [(a + b) / 2, y, 0.07]);
  }
  if (v) {
    p.pon(new THREE.BoxGeometry(1, 1.3, 0.05), { c: "#31465a", r: 0.15, m: 0.4 }, [0, -0.02, 0.1]);
    for (const s of [-1, 1]) p.pon(new THREE.BoxGeometry(0.1, 1.4, 0.16), CLARO, [s * 0.52, -0.02, 0.1]);
    for (const y of [-0.68, 0.64]) p.pon(new THREE.BoxGeometry(1.2, 0.12, 0.24), CLARO, [0, y, 0.12]);
    p.pon(new THREE.BoxGeometry(0.05, 1.3, 0.07), CLARO, [0, -0.02, 0.12]); p.pon(new THREE.BoxGeometry(1, 0.05, 0.07), CLARO, [0, 0.05, 0.12]);
  }
  return p.junta();
}
/** Un semáforo sin marca, parado en y = 0, con su brazo hacia −x. */
export function semaforo(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(tubo([[0, 0, 0], [0, 3, 0], [0, 5.2, 0], [-0.6, 5.7, 0], [-3.4, 5.8, 0]] as P3[], [[0.11, 0.11], [0.09, 0.09], [0.08, 0.08], [0.07, 0.07], [0.05, 0.05]], 14, 6), OSCURO);
  for (const x of [-3.2, -1.7]) { p.pon(caja(0.42, 1.15, 0.34, 0.06), { c: "#ffc53a", r: 0.5 }, [x, 5.2, 0]); ["#ff4a2c", "#4a3a10", "#123a20"].forEach((c, i) => p.pon(cilindro(0.13, 0.13, 0.06, 20), { c, r: 0.4, emi: i ? undefined : 13 }, [x, 5.55 - i * 0.34, 0.18], [Math.PI / 2, 0, 0])); }
  return p.junta();
}
