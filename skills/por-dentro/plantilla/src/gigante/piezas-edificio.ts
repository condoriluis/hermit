/** Las piezas del edificio que aguanta un terremoto, hechas aquí: sin marcas ni el diseño de ninguno. En metros. */
import * as THREE from "three";
import { bola, caja, cilindro, Pieza, placa, tubo, type P3, type Pinta } from "../mundo/motor.ts";
import { ACERO, CLARO, METAL, viga } from "./piezas.ts";

/** El edificio: lo que mide un piso, cuántos tiene y su planta. */
export const E = { piso: 3.8, pisos: 24, w: 22, l: 16 };
const MADERA: Pinta = { c: "#a9673a", r: 0.55 };
const OSCURO: Pinta = { c: "#2b3240", r: 0.5, m: 0.3 };
const GOMA: Pinta = { c: "#23262d", r: 0.85 };

/** Un piso por fuera: la losa, las columnas de color y sus ventanas, que de noche se encienden unas sí y otras no. */
export function nivel(cerca: boolean): THREE.BufferGeometry {
  const p = new Pieza();
  const { piso: h, w, l } = E;
  p.pon(cerca ? caja(w + 0.7, 0.5, l + 0.7, 0.05) : new THREE.BoxGeometry(w + 0.7, 0.5, l + 0.7), { c: "#f4ecdc", r: 0.75 }, [0, 0.05, 0]);
  p.pon(new THREE.BoxGeometry(w - 0.5, h - 0.4, l - 0.5), { c: "#274a63", r: 0.16, m: 0.35 }, [0, h / 2 + 0.1, 0]);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 5; i++) p.pon(new THREE.BoxGeometry(0.7, h - 0.3, 0.7), ACERO, [-w / 2 + 0.25 + (i * (w - 0.5)) / 5, h / 2 + 0.1, s * (l / 2 - 0.1)]);
    for (let i = 1; i < 4; i++) p.pon(new THREE.BoxGeometry(0.7, h - 0.3, 0.7), ACERO, [s * (w / 2 - 0.1), h / 2 + 0.1, -l / 2 + (i * l) / 4]);
    for (let i = 0; i < 10; i++) {
      const x = -w / 2 + 0.25 + ((i + 0.5) * (w - 0.5)) / 10;
      p.pon(new THREE.BoxGeometry(1.7, h - 1.15, 0.06), { c: i % 3 ? "#8fc3dd" : "#b9dcea", r: 0.1, m: 0.4, emi: (i * 7 + (s > 0 ? 1 : 52)) / 1000 + 0.9 }, [x, h / 2 + 0.05, s * (l / 2 - 0.2)]);
      if (cerca) p.pon(new THREE.BoxGeometry(1.7, 0.05, 0.1), CLARO, [x, h / 2 + 0.5, s * (l / 2 - 0.17)]);
    }
    for (let i = 0; i < 8; i++) p.pon(new THREE.BoxGeometry(0.06, h - 1.15, 1.4), { c: i % 3 ? "#8fc3dd" : "#b9dcea", r: 0.1, m: 0.4, emi: (i * 11 + (s > 0 ? 3 : 57)) / 1000 + 0.9 }, [s * (w / 2 - 0.2), h / 2 + 0.05, -l / 2 + 0.3 + ((i + 0.5) * (l - 0.6)) / 8]);
  }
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
  return p.junta();
}
/** La azotea: su pretil, el cuarto de máquinas, los tanques y la antena. */
export function azotea(): THREE.BufferGeometry {
  const p = new Pieza();
  const { w, l } = E;
  p.pon(caja(w + 0.9, 0.6, l + 0.9, 0.06), { c: "#f4ecdc", r: 0.75 }, [0, 0.1, 0]);
  for (const s of [-1, 1]) { p.pon(new THREE.BoxGeometry(w + 0.6, 1, 0.3), ACERO, [0, 0.8, s * (l / 2 + 0.2)]); p.pon(new THREE.BoxGeometry(0.3, 1, l + 0.6), ACERO, [s * (w / 2 + 0.2), 0.8, 0]); }
  p.pon(caja(9, 3.6, 7, 0.1), { c: "#e9dfcb", r: 0.8 }, [-3, 2.1, -1]); p.pon(caja(9.5, 0.4, 7.5, 0.08), ACERO, [-3, 4, -1]);
  for (const x of [5, 7.6]) { p.pon(cilindro(1.1, 1.1, 2.2, 22), METAL, [x, 1.5, -2]); p.pon(cilindro(1.15, 0.2, 0.5, 22), METAL, [x, 2.85, -2]); }
  p.pon(cilindro(0.2, 0.05, 13, 10), { c: "#f4ecdc", r: 0.5 }, [-3, 10.4, -1]);
  for (const y of [7, 10.5]) p.pon(cilindro(0.24, 0.2, 1.3, 10), { c: "#e2401f", r: 0.5 }, [-3, y, -1]);
  p.pon(bola(0.28, 12, 8), { c: "#ff4a2c", emi: 13 }, [-3, 17, -1]);
  return p.junta();
}
/** La planta baja: las puertas de vidrio, la marquesina y las letras de nadie. */
export function entrada(): THREE.BufferGeometry {
  const p = new Pieza();
  const { w, l } = E;
  p.pon(caja(7.4, 0.35, 3.4, 0.06), ACERO, [0, 3.3, l / 2 + 1.5]);
  for (const s of [-1, 1]) p.pon(cilindro(0.16, 0.16, 3.2, 14), METAL, [s * 3.2, 1.6, l / 2 + 2.8]);
  for (let i = -2; i < 2; i++) { p.pon(caja(1.5, 2.7, 0.08, 0.02), { c: "#cfe6ef", r: 0.08, m: 0.4, emi: 10.25 }, [(i + 0.5) * 1.62, 1.5, l / 2 + 0.28]); p.pon(cilindro(0.03, 0.03, 1, 10), METAL, [(i + (i % 2 ? 0.1 : 0.9)) * 1.62, 1.4, l / 2 + 0.38]); }
  for (const s of [-1, 1]) for (const x of [6, 9]) { p.pon(caja(2, 0.6, 1, 0.08), { c: "#d8cdb8", r: 0.9 }, [s * x, 0.3, l / 2 + 1.6]); for (let k = 0; k < 7; k++) p.pon(bola(0.34, 9, 7), { c: k % 2 ? "#4f8f3f" : "#6aa84a", r: 0.9 }, [s * x - 0.8 + k * 0.27, 0.72, l / 2 + 1.6]); }
  p.pon(new THREE.BoxGeometry(w + 1, 0.3, l + 1), { c: "#d8cdb8", r: 0.9 }, [0, 0.06, 0]);
  return p.junta();
}
/** La fachada transparente de un piso, para ver su esqueleto. */
export const cristal = () => new Pieza().pon(new THREE.BoxGeometry(E.w + 0.1, E.piso - 0.34, E.l + 0.1), { c: "#bfe4f2", r: 0.06, m: 0.2 }, [0, E.piso / 2, 0]).junta();

/** Un aislador, de un metro de alto: hojas de goma y de acero, apiladas, entre dos placas. `medio`: cortado, para verle el centro de plomo. */
export function aislador(medio = false): THREE.BufferGeometry {
  const p = new Pieza();
  const n = medio ? 13 : 9;
  const arco = medio ? Math.PI * 1.5 : Math.PI * 2;
  const disco = (r: number, h: number, y: number, c: Pinta, de = 0.0001) => {
    const g = new THREE.CylinderGeometry(r, r, h, 56, 1, false, medio ? Math.PI / 2 - 0.3 : 0, arco);
    p.pon(g, c, [0, y, 0]);
    // las caras del corte
    if (medio) for (const a of [Math.PI / 2 - 0.3, Math.PI / 2 - 0.3 + arco]) p.pon(new THREE.PlaneGeometry(r - de, h).translate((r + de) / 2, 0, 0), c, [0, y, 0], [0, a - Math.PI / 2, 0]);
  };
  const alto = 0.76 / n;
  for (let i = 0; i < n; i++) { disco(0.56, alto * 0.66, 0.12 + (i + 0.5) * alto, GOMA); if (i) disco(0.58, alto * 0.34, 0.12 + i * alto, { c: "#c9d3da", r: 0.3, m: 0.7 }); }
  if (medio) { p.pon(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 36), { c: "#8d97a8", r: 0.45, m: 0.55 }, [0, 0.5, 0]); }
  for (const y of [0.06, 0.94]) { p.pon(caja(1.5, 0.12, 1.5, 0.03), { c: "#ffffff", z: 1, r: 0.45, m: 0.3 }, [0, y, 0]); for (const a of [-1, 1]) for (const b of [-1, 1]) p.pon(cilindro(0.06, 0.06, 0.07, 6), METAL, [a * 0.62, y + (y < 0.5 ? 0.09 : -0.09), b * 0.62]); }
  return p.junta();
}

/** El piso de una oficina, abierto por el frente: el suelo, el plafón y el ventanal con la ciudad detrás. */
export function oficina(): THREE.BufferGeometry {
  const p = new Pieza();
  const [X, Z, A] = [6.4, 4, 3.1];
  for (let i = 0; i < 16; i++) for (let k = 0; k < 11; k++) p.pon(new THREE.BoxGeometry(0.79, 0.04, 0.79), { c: (i + k) % 2 ? "#7d8ea0" : "#73849a", r: 0.95 }, [-X + 0.4 + i * 0.8, -0.02, -Z + 0.4 + k * 0.8]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, Z * 2 + 1), { c: "#f2ede2", r: 0.9 }, [0, A + 0.08, 0.5]);
  for (let i = 0; i < 9; i++) p.pon(new THREE.BoxGeometry(0.04, 0.02, Z * 2 + 1), { c: "#c9c2b4", r: 0.9 }, [-X + i * 1.6, A - 0.005, 0.5]);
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
