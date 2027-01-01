/** Las piezas del ascensor, hechas aquí: sin marcas ni el diseño de ninguno. En metros; el hueco va a lo alto de y, abierto por +z. */
import * as THREE from "three";
import { lerp, suave } from "../mundo/cuentas.ts";
import { bola, caja, cilindro, Pieza, placa, tubo, type P3, type Pinta } from "../mundo/motor.ts";
import { ACERO, CLARO, CONCRETO, METAL, viga } from "./piezas.ts";

/** El hueco: dónde van los rieles de la cabina y el contrapeso, y lo que mide un piso. */
export const H = { piso: 3.5, pisos: 18, riel: 1.2, contra: 1.86, izq: -1.42, der: 2.34, fondo: -1.3, frente: 1.25 };
const MADERA: Pinta = { c: "#a9673a", r: 0.55 };
const OSCURO: Pinta = { c: "#2b3240", r: 0.5, m: 0.3 };
const PULIDO: Pinta = { c: "#d5dbe0", r: 0.24, m: 0.8 };

/** Un piso del edificio cortado por el frente: la losa, los muros, la ventana del fondo y las puertas del ascensor por dentro. */
export function planta(): THREE.BufferGeometry {
  const p = new Pieza();
  const [X, Z] = [11, 7.2];
  const corte: Pinta = { c: "#ffe2a6", r: 0.8, emi: 10.12 };
  for (const [a, b] of [[-X, H.izq - 0.22], [H.der + 0.22, X]]) {
    const [w, c] = [b - a, (a + b) / 2];
    p.pon(new THREE.BoxGeometry(w, 0.26, Z + 1.3), { c: "#b98352", r: 0.6 }, [c, -0.13, (1.3 - Z) / 2]);
    p.pon(new THREE.BoxGeometry(w, 0.3, 0.05), corte, [c, -0.15, 1.31]);
    // el muro del fondo, con su ventanal
    p.pon(new THREE.BoxGeometry(w, 0.7, 0.16), { c: "#ffffff", z: 1, r: 0.9 }, [c, 0.35, -Z]);
    p.pon(new THREE.BoxGeometry(w, 0.66, 0.16), { c: "#ffffff", z: 1, r: 0.9 }, [c, H.piso - 0.59, -Z]);
    const n = 3;
    for (let i = 0; i <= n; i++) p.pon(new THREE.BoxGeometry(i % n ? 0.5 : 1, 2, 0.16), { c: "#ffffff", z: 1, r: 0.9 }, [lerp(a + 0.5, b - 0.5, i / n), 1.6, -Z]);
    for (let i = 0; i < n; i++) { const x = lerp(a + 0.5, b - 0.5, (i + 0.5) / n); p.pon(new THREE.BoxGeometry(0.07, 2, 0.07), CLARO, [x, 1.6, -Z]); p.pon(new THREE.BoxGeometry(w / n - 0.4, 0.07, 0.07), CLARO, [x, 1.6, -Z]); }
    p.pon(new THREE.BoxGeometry(w, 0.14, 0.05), CLARO, [c, 0.07, -Z + 0.12]);
    // la pared de fuera
    const f = a < 0 ? a : b;
    p.pon(new THREE.BoxGeometry(0.34, H.piso, Z + 1.3), { c: "#ffffff", z: 2, r: 0.9 }, [f, H.piso / 2 - 0.13, (1.3 - Z) / 2]);
    p.pon(new THREE.BoxGeometry(0.34, H.piso, 0.05), corte, [f, H.piso / 2 - 0.13, 1.31]);
  }
  return p.junta();
}
/** Un piso del hueco: el concreto de atrás y de los lados, el corte, los soportes de los rieles y las puertas de ese piso. */
export function hueco(): THREE.BufferGeometry {
  const p = new Pieza();
  const A = H.piso;
  const W = H.der - H.izq;
  const gris: Pinta = { c: "#9aa0a6", r: 0.95, ao: (_, y) => lerp(0.82, 1, suave(0, 2.4, y)) };
  p.pon(new THREE.BoxGeometry(W, A, 0.18), gris, [(H.izq + H.der) / 2, A / 2, H.fondo - 0.1]);
  for (const s of [-1, 1]) {
    const x = s < 0 ? H.izq - 0.11 : H.der + 0.11;
    p.pon(new THREE.BoxGeometry(0.22, A, H.frente - H.fondo), gris, [x, A / 2, (H.frente + H.fondo) / 2]);
    p.pon(new THREE.BoxGeometry(0.22, A, 0.05), { c: "#ffe2a6", r: 0.8, emi: 10.12 }, [x, A / 2, H.frente + 0.03]);
  }
  for (const y of [0.02, A / 2]) p.pon(new THREE.BoxGeometry(W, 0.03, 0.03), { c: "#7d848c", r: 0.9 }, [(H.izq + H.der) / 2, y, H.fondo]);
  // las puertas del piso, vistas desde el hueco
  for (const s of [-1, 1]) { p.pon(caja(0.56, 2.12, 0.05, 0.02), { c: "#c3a878", r: 0.5, m: 0.4 }, [s * 0.29, 1.08, H.fondo + 0.04]); viga(p, [s * 0.1, 0.3, H.fondo + 0.08], [s * 0.48, 1.9, H.fondo + 0.08], 0.05, 0.03, METAL); }
  p.pon(caja(1.5, 0.16, 0.14, 0.02), METAL, [0, 2.26, H.fondo + 0.08]);
  p.pon(caja(1.3, 0.1, 0.16, 0.02), METAL, [0, 0, H.fondo + 0.08]);
  p.pon(bola(0.07, 12, 8), { c: "#ffd99a", emi: 13 }, [H.der - 0.12, 2.5, H.fondo + 0.12]);
  for (const x of [-H.riel, H.riel]) { p.pon(caja(0.1, 0.16, 1.3, 0.02), OSCURO, [x + Math.sign(x) * 0.13, 0.5, -0.65]); p.pon(caja(0.34, 0.26, 0.04, 0.01), OSCURO, [x + Math.sign(x) * 0.1, 0.5, -0.02]); }
  return p.junta();
}
/** Lo que hay en los cuartos: 0, una sala; 1, una oficina; 2, una cocina. Da a +z y se reparte alrededor de x = 0. */
export function muebles(tipo: number): THREE.BufferGeometry {
  const p = new Pieza();
  const tela: Pinta = { c: "#ffffff", z: 1, r: 0.92 };
  const mata = (x: number, z: number, k = 1) => {
    p.pon(cilindro(0.16 * k, 0.22 * k, 0.4 * k, 14), { c: "#e9dcc6", r: 0.8 }, [x, 0.2 * k, z]);
    for (let i = 0; i < 9; i++) { const a = i * 2.4; p.pon(tubo([[0, 0, 0], [Math.cos(a) * 0.16, 0.5, Math.sin(a) * 0.16], [Math.cos(a) * 0.44, 0.72 + (i % 3) * 0.14, Math.sin(a) * 0.44]], [[0.03, 0.01], [0.09, 0.015], [0.006, 0.004]], 6, 3), { c: i % 2 ? "#3f7f45" : "#5b9a4c", r: 0.7 }, [x, 0.36 * k, z], [0, 0, 0], k); }
  };
  const cuadro = (x: number, y: number, c: string) => { p.pon(caja(0.9, 0.66, 0.05, 0.02), { c: "#3a2b20", r: 0.6 }, [x, y, -4.6]); p.pon(new THREE.BoxGeometry(0.76, 0.52, 0.02), { c, r: 0.8 }, [x, y, -4.56]); };
  // una pared clara a media sala: tapa el ventanal a ratos y da fondo
  if (tipo === 0) {
    p.pon(placa(3.4, 2.2, 0.03, 0.1, 0.01), { c: "#d8c6a8", r: 1 }, [-0.3, 0, -1.6]);
    p.pon(caja(2.5, 0.42, 0.95, 0.1), tela, [-0.4, 0.3, -2.9]); p.pon(caja(2.5, 0.62, 0.26, 0.1), tela, [-0.4, 0.68, -3.3]);
    for (const s of [-1, 1]) p.pon(caja(0.26, 0.62, 0.95, 0.09), tela, [-0.4 + s * 1.25, 0.42, -2.9]);
    for (const s of [-1, 1]) p.pon(caja(0.46, 0.44, 0.16, 0.07), { c: "#ffd15c", r: 0.95 }, [-0.4 + s * 0.8, 0.72, -3.05], [-0.2, 0, s * 0.1]);
    p.pon(caja(1.3, 0.07, 0.7, 0.03), MADERA, [-0.4, 0.42, -1.4]); for (const a of [-1, 1]) for (const b of [-1, 1]) p.pon(cilindro(0.03, 0.03, 0.4, 8), OSCURO, [-0.4 + a * 0.55, 0.2, -1.4 + b * 0.27]);
    p.pon(cilindro(0.025, 0.025, 1.55, 8), OSCURO, [2.3, 0.78, -3]); p.pon(cilindro(0.3, 0.19, 0.34, 18), { c: "#ffe1a8", r: 0.7, emi: 11.1 }, [2.3, 1.6, -3]); p.pon(cilindro(0.18, 0.18, 0.04, 16), OSCURO, [2.3, 0.02, -3]);
    cuadro(-0.9, 1.9, "#2f6fe0"); cuadro(0.3, 1.9, "#e8633a"); mata(-2.8, -3.2, 1.2);
  } else if (tipo === 1) {
    for (const x of [-1.7, 1.5]) {
      p.pon(caja(1.9, 0.06, 0.85, 0.02), { c: "#f1ece0", r: 0.5 }, [x, 0.74, -2.2]); for (const s of [-1, 1]) p.pon(caja(0.06, 0.72, 0.7, 0.01), OSCURO, [x + s * 0.86, 0.37, -2.2]);
      p.pon(caja(0.84, 0.5, 0.05, 0.02), OSCURO, [x, 1.2, -2.42]); p.pon(new THREE.BoxGeometry(0.76, 0.42, 0.01), { c: "#8fd0ff", emi: 10.7, r: 0.4 }, [x, 1.2, -2.39]); p.pon(caja(0.08, 0.2, 0.06, 0.02), OSCURO, [x, 0.86, -2.42]);
      p.pon(caja(0.5, 0.09, 0.5, 0.04), tela, [x, 0.5, -1.3]); p.pon(caja(0.5, 0.6, 0.08, 0.04), tela, [x, 0.86, -1.04]); p.pon(cilindro(0.04, 0.04, 0.44, 8), METAL, [x, 0.26, -1.3]); p.pon(cilindro(0.26, 0.05, 0.06, 5), METAL, [x, 0.05, -1.3]);
    }
    for (let i = 0; i < 4; i++) { p.pon(caja(1.5, 0.04, 0.34, 0.01), MADERA, [0, 0.5 + i * 0.5, -4.4]); for (let k = 0; k < 9; k++) p.pon(new THREE.BoxGeometry(0.09, 0.26 + ((k * 7 + i) % 4) * 0.03, 0.22), { c: ["#e8633a", "#2f6fe0", "#ffc53a", "#1f9a8a", "#f5f1e6"][(k + i * 2) % 5], r: 0.8 }, [-0.6 + k * 0.14, 0.67 + i * 0.5, -4.4]); }
    mata(3, -3.6, 1.1);
  } else {
    p.pon(caja(3.6, 0.9, 0.66, 0.03), tela, [-0.6, 0.45, -4.1]); p.pon(caja(3.7, 0.06, 0.72, 0.02), { c: "#f5f1e6", r: 0.35 }, [-0.6, 0.92, -4.1]);
    for (let i = 0; i < 4; i++) p.pon(caja(0.84, 0.7, 0.03, 0.01), { c: "#fff6e2", r: 0.6 }, [-1.95 + i * 0.9, 0.46, -3.76]);
    p.pon(caja(0.86, 1.95, 0.72, 0.06), { c: "#e7ecef", r: 0.35, m: 0.3 }, [1.9, 0.98, -4.1]); p.pon(caja(0.04, 0.6, 0.05, 0.01), METAL, [1.58, 1.3, -3.72]);
    p.pon(cilindro(0.66, 0.66, 0.05, 28), MADERA, [0.3, 0.75, -1.7]); p.pon(cilindro(0.05, 0.05, 0.72, 10), OSCURO, [0.3, 0.37, -1.7]); p.pon(cilindro(0.3, 0.3, 0.03, 18), OSCURO, [0.3, 0.015, -1.7]);
    for (const s of [-1, 1]) { p.pon(cilindro(0.2, 0.2, 0.06, 18), { c: "#e8633a", r: 0.8 }, [0.3 + s * 1, 0.48, -1.7]); for (let k = 0; k < 4; k++) p.pon(cilindro(0.018, 0.018, 0.48, 6), METAL, [0.3 + s + Math.cos(k * 1.57 + 0.8) * 0.14, 0.24, -1.7 + Math.sin(k * 1.57 + 0.8) * 0.14]); }
    p.pon(cilindro(0.008, 0.008, 1.1, 6), OSCURO, [0.3, 2.66, -1.7]); p.pon(cilindro(0.34, 0.08, 0.26, 20), { c: "#ffe1a8", emi: 11.2, r: 0.7 }, [0.3, 2, -1.7]);
    p.pon(bola(0.13, 14, 10), { c: "#ff9d1f", r: 0.6 }, [0.3, 0.9, -1.7]); mata(-3, -3.4);
  }
  return p.junta();
}

/** La cabina, cortada por el frente: se ve a quien va dentro. El piso queda en y = 0. */
export function cabina(): THREE.BufferGeometry {
  const p = new Pieza();
  const [X, Z, A] = [1.02, 1, 2.35];
  p.pon(caja(X * 2, 0.12, Z * 2, 0.02), { c: "#39404e", r: 0.7 }, [0, -0.06, 0]);
  p.pon(new THREE.BoxGeometry(X * 2 - 0.08, 0.012, Z * 2 - 0.1), { c: "#8b3a34", r: 1 }, [0, 0.006, 0]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, 0.05), { c: "#ffe2a6", r: 0.6, emi: 10.3 }, [0, -0.05, Z + 0.02]);
  p.pon(caja(X * 2, 0.16, Z * 2, 0.02), { c: "#dfe3e6", r: 0.5 }, [0, A + 0.08, 0]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, 0.05), { c: "#ffe2a6", r: 0.6, emi: 10.3 }, [0, A + 0.08, Z + 0.02]);
  for (const s of [-1, 1]) {
    p.pon(caja(0.06, A, Z * 2, 0.01), MADERA, [s * (X - 0.03), A / 2, 0]);
    for (const z of [-0.33, 0.33]) p.pon(new THREE.BoxGeometry(0.02, A - 0.2, 0.02), { c: "#6f4023", r: 0.6 }, [s * (X - 0.065), A / 2, z]);
    p.pon(cilindro(0.025, 0.025, Z * 1.7, 12), PULIDO, [s * (X - 0.13), 0.95, 0], [Math.PI / 2, 0, 0]);
    p.pon(new THREE.BoxGeometry(0.07, A, 0.05), { c: "#ffe2a6", r: 0.6, emi: 10.3 }, [s * (X - 0.02), A / 2, Z + 0.02]);
    // las puertas de la cabina, al fondo
    p.pon(caja(0.74, 2.1, 0.05, 0.02), PULIDO, [s * 0.375, 1.06, -Z + 0.05]);
    p.pon(new THREE.BoxGeometry(0.02, 2.06, 0.01), { c: "#7f8891", r: 0.5 }, [s * 0.2, 1.06, -Z + 0.08]);
    p.pon(caja(0.24, 2.3, 0.1, 0.02), { c: "#8e5630", r: 0.55 }, [s * 0.88, 1.16, -Z + 0.05]);
  }
  p.pon(caja(1.56, 0.24, 0.08, 0.02), { c: "#232a38", r: 0.4 }, [0, 2.22, -Z + 0.06]);
  // los botones
  p.pon(caja(0.16, 0.86, 0.03, 0.02), PULIDO, [0.88, 1.28, -Z + 0.12]);
  for (let i = 0; i < 12; i++) p.pon(cilindro(0.02, 0.02, 0.02, 12), { c: i === 7 ? "#ff8a2a" : "#fff6e2", emi: i === 7 ? 13 : 10.6, r: 0.4 }, [0.845 + (i % 2) * 0.07, 0.95 + Math.floor(i / 2) * 0.12, -Z + 0.145], [Math.PI / 2, 0, 0]);
  return p.junta();
}
/** El plafón de la cabina: se pinta con la luz que tenga. */
export const plafon = () => new Pieza().pon(caja(1.3, 0.05, 1.1, 0.02), { c: "#ffffff", z: 1, r: 0.5, emi: 12.2 }).junta();
/** La pared que le falta a la cabina por el frente, con su espejo: para verla desde el pasillo. */
export function respaldo(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(2, 2.35, 0.06, 0.01), MADERA, [0, 1.17, 0.97]);
  p.pon(caja(1.5, 1.2, 0.02, 0.01), { c: "#cfe0ea", r: 0.1, m: 0.5 }, [0, 1.55, 0.93]);
  p.pon(cilindro(0.025, 0.025, 1.7, 12), PULIDO, [0, 0.92, 0.86], [0, 0, Math.PI / 2]);
  return p.junta();
}
/** El marco de acero que carga la cabina, con las cajas del freno en las puntas de abajo. */
export function marco(): THREE.BufferGeometry {
  const p = new Pieza();
  const x = 1.09;
  for (const s of [-1, 1]) {
    p.pon(caja(0.1, 3.5, 0.26, 0.02), ACERO, [s * x, 1.3, 0]);
    p.pon(caja(0.16, 0.3, 0.3, 0.04), METAL, [s * (x + 0.06), 3, 0]);
  }
  for (const z of [-0.14, 0.14]) { p.pon(caja(x * 2 + 0.1, 0.24, 0.07, 0.02), ACERO, [0, 2.92, z]); p.pon(caja(x * 2 + 0.1, 0.2, 0.07, 0.02), ACERO, [0, -0.28, z]); }
  p.pon(caja(1.1, 0.06, 0.5, 0.02), METAL, [0, 3.07, 0]);
  for (let i = 0; i < 6; i++) { p.pon(cilindro(0.035, 0.03, 0.3, 12), METAL, [-0.4 + i * 0.16, 3.24, 0]); p.pon(cilindro(0.045, 0.045, 0.05, 6), METAL, [-0.4 + i * 0.16, 3.12, 0]); }
  return p.junta();
}
/** El riel en T, de un metro. Su filo mira a −x. */
export function riel(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(new THREE.BoxGeometry(0.03, 1, 0.14), { ...METAL, c: "#9ca6b0" }, [0.1, 0, 0]);
  p.pon(new THREE.BoxGeometry(0.1, 1, 0.032), PULIDO, [0.045, 0, 0]);
  return p.junta();
}
/** La caja del freno, abierta por el frente para ver sus cuñas. Centrada en el filo del riel. */
export function freno(): THREE.BufferGeometry {
  const p = new Pieza();
  // dos quijadas con la cara inclinada: se cierran hacia arriba
  for (const s of [-1, 1]) {
    const f = new THREE.Shape();
    f.moveTo(s * 0.145, -0.2); f.lineTo(s * 0.25, -0.2); f.lineTo(s * 0.25, 0.2); f.lineTo(s * 0.08, 0.2); f.lineTo(s * 0.145, -0.2);
    p.pon(new THREE.ExtrudeGeometry(f, { depth: 0.2, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, -0.1), ACERO);
    for (const y of [-0.13, 0.13]) p.pon(cilindro(0.022, 0.022, 0.03, 6), METAL, [s * 0.205, y, 0.115], [Math.PI / 2, 0, 0]);
  }
  p.pon(caja(0.56, 0.06, 0.24, 0.015), ACERO, [0, 0.24, -0.01]);
  p.pon(caja(0.56, 0.44, 0.04, 0.01), { c: "#39404e", r: 0.6, m: 0.4 }, [0, 0.02, -0.13]);
  return p.junta();
}
/** Una cuña del freno: lisa por la cara inclinada, con dientes por la que muerde. Mira a +x. */
export function cuna(): THREE.BufferGeometry {
  const p = new Pieza();
  const f = new THREE.Shape();
  f.moveTo(0, -0.17); f.lineTo(-0.108, -0.17); f.lineTo(-0.053, 0.17); f.lineTo(0, 0.17);
  for (let i = 0; i < 12; i++) { const y = 0.17 - (i * 0.34) / 12; f.lineTo(-0.009, y - 0.014); f.lineTo(0, y - 0.0283); }
  p.pon(new THREE.ExtrudeGeometry(f, { depth: 0.17, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }).translate(0, 0, -0.085), { c: "#ffffff", z: 1, r: 0.35, m: 0.5 });
  return p.junta();
}
/** El contrapeso: un marco con sus lingotes. Su base queda en y = 0. */
export function contrapeso(): THREE.BufferGeometry {
  const p = new Pieza();
  for (const z of [-0.78, 0.78]) p.pon(caja(0.3, 3.1, 0.09, 0.02), ACERO, [0, 1.55, z]);
  for (const y of [0.06, 3.04]) p.pon(caja(0.32, 0.14, 1.66, 0.02), ACERO, [0, y, 0]);
  for (let i = 0; i < 12; i++) p.pon(caja(0.26, 0.185, 1.44, 0.025), { c: i % 2 ? "#59616c" : "#6c7580", r: 0.7, m: 0.35 }, [0, 0.24 + i * 0.2, 0]);
  return p.junta();
}
/** La polea de arriba, de radio 1 por sus canales: gira sobre z. */
export function polea(): THREE.BufferGeometry {
  const p = new Pieza();
  const perfil: [number, number][] = [[0.72, -0.5], [1.06, -0.5]];
  for (let i = 0; i < 6; i++) { const z = -0.4 + i * 0.16; perfil.push([1.06, z - 0.06], [1, z], [1.06, z + 0.06]); }
  perfil.push([1.06, 0.5], [0.72, 0.5], [0.72, -0.5]);
  p.pon(new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), 64).rotateX(Math.PI / 2), ACERO);
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; viga(p, [Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0], [Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0], 0.24, 0.16); }
  p.pon(cilindro(0.24, 0.24, 1.1, 24), METAL, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.5; p.pon(cilindro(0.035, 0.035, 0.06, 6), PULIDO, [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.56], [Math.PI / 2, 0, 0]); }
  return p.junta();
}
/** El motor de la polea: va detrás de ella, a lo largo de z. */
export function motor(): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#2f6f8f", r: 0.45, m: 0.2 };
  p.pon(cilindro(0.55, 0.55, 1.5, 36), C, [0, 0, -1.6], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2; p.pon(new THREE.BoxGeometry(0.1, 0.03, 1.2), C, [Math.cos(a) * 0.58, Math.sin(a) * 0.58, -1.6], [0, 0, a]); }
  p.pon(cilindro(0.5, 0.36, 0.2, 30), OSCURO, [0, 0, -2.44], [-Math.PI / 2, 0, 0]);
  p.pon(cilindro(0.72, 0.72, 0.14, 40), METAL, [0, 0, -0.72], [Math.PI / 2, 0, 0]);
  p.pon(caja(0.34, 0.5, 0.34, 0.05), { c: "#ffc53a", r: 0.5 }, [0.62, 0.3, -0.74]);
  for (const s of [-1, 1]) p.pon(caja(0.24, 0.6, 2.9, 0.04), { c: "#39404e", r: 0.6, m: 0.3 }, [s * 0.66, -0.82, -1]);
  p.pon(caja(1.7, 0.22, 3.2, 0.04), { c: "#39404e", r: 0.6, m: 0.3 }, [0, -1.18, -1]);
  return p.junta();
}
/** La rueda del que vigila la velocidad, de radio 0.5, con su canal y sus rayos: gira sobre z. */
export function vigila(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(new THREE.LatheGeometry(([[0.42, -0.05], [0.54, -0.05], [0.5, 0], [0.54, 0.05], [0.42, 0.05], [0.42, -0.05]] as [number, number][]).map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateX(Math.PI / 2), ACERO);
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; viga(p, [0, 0, 0], [Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0], 0.07, 0.05); }
  p.pon(cilindro(0.09, 0.09, 0.2, 20), METAL, [0, 0, 0.03], [Math.PI / 2, 0, 0]);
  return p.junta();
}
/** Una de sus pesas: gira sobre su perno, en el origen, y su gancho se abre hacia +x. */
export function pesa(): THREE.BufferGeometry {
  const p = new Pieza();
  const s = new THREE.Shape();
  s.moveTo(-0.05, -0.04); s.lineTo(0.05, -0.05); s.quadraticCurveTo(0.14, 0.12, 0.06, 0.3); s.lineTo(0.12, 0.33); s.lineTo(0.1, 0.38); s.lineTo(-0.02, 0.36); s.quadraticCurveTo(-0.1, 0.16, -0.05, -0.04);
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 10 }), { c: "#ffffff", z: 1, r: 0.4, m: 0.3 }, [0, 0, 0.04]);
  p.pon(cilindro(0.03, 0.03, 0.14, 14), METAL, [0, 0, 0.07], [Math.PI / 2, 0, 0]);
  return p.junta();
}
/** El aro con dientes donde se atoran sus pesas. */
export function aro(): THREE.BufferGeometry {
  const p = new Pieza();
  const s = new THREE.Shape();
  s.absarc(0, 0, 0.72, 0, Math.PI * 2, false);
  const q = new THREE.Path();
  const n = 20;
  for (let i = 0; i <= n; i++) { const a = (-i / n) * Math.PI * 2; const b = a - 0.05; if (i) q.lineTo(Math.cos(a) * 0.64, Math.sin(a) * 0.64); else q.moveTo(0.64, 0); q.lineTo(Math.cos(b) * 0.585, Math.sin(b) * 0.585); }
  s.holes.push(q);
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 60 }).translate(0, 0, 0.06), { c: "#3d4656", r: 0.5, m: 0.4 });
  for (const s2 of [-1, 1]) viga(p, [s2 * 0.5, -0.5, 0.05], [s2 * 0.72, -1.05, 0.05], 0.1, 0.12, { c: "#3d4656", r: 0.5, m: 0.4 });
  p.pon(caja(1.9, 0.1, 0.6, 0.02), { c: "#3d4656", r: 0.5, m: 0.4 }, [0, -1.08, 0]);
  return p.junta();
}
/** La quijada que le muerde la soga. Muerde hacia +x. */
export function quijada(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(0.2, 0.28, 0.2, 0.02), { c: "#ffffff", z: 1, r: 0.4, m: 0.2 }, [-0.1, 0, 0]);
  for (let i = 0; i < 6; i++) p.pon(caja(0.02, 0.022, 0.18, 0.004), PULIDO, [0.005, -0.11 + i * 0.044, 0]);
  return p.junta();
}
/** Un resorte de un metro de alto, parado en y = 0. */
export function resorte(): THREE.BufferGeometry {
  const ps: P3[] = [];
  for (let i = 0; i <= 84; i++) { const a = (i / 12) * Math.PI * 2; ps.push([Math.cos(a) * 0.24, 0.04 + (i / 84) * 0.92, Math.sin(a) * 0.24]); }
  return new Pieza().pon(tubo(ps, ps.map(() => [0.042, 0.042] as [number, number]), 10, 2), { c: "#ffffff", z: 1, r: 0.4, m: 0.2 }).junta();
}

/** El pasillo donde se espera el ascensor: la pared con su puerta, el piso, una planta y el tablero que dice por dónde va. */
export function pasillo(): THREE.BufferGeometry {
  const p = new Pieza();
  const muro: Pinta = { c: "#f2e6cf", r: 0.9 };
  for (const s of [-1, 1]) p.pon(new THREE.BoxGeometry(5, 3.4, 0.2), muro, [s * 3.44, 1.7, 0]);
  p.pon(new THREE.BoxGeometry(2, 1.14, 0.2), muro, [0, 2.83, 0]);
  p.pon(new THREE.BoxGeometry(12, 0.14, 0.06), { c: "#7a3b2c", r: 0.7 }, [3.9 + 3, 0.07, 0.12]); p.pon(new THREE.BoxGeometry(12, 0.14, 0.06), { c: "#7a3b2c", r: 0.7 }, [-6.9, 0.07, 0.12]);
  for (const s of [-1, 1]) for (const x of [1.9, 3.5]) p.pon(caja(1.3, 1.3, 0.04, 0.02), { c: "#e6d5b4", r: 0.9 }, [s * x, 0.85, 0.11]);
  for (const s of [-1, 1]) p.pon(caja(0.16, 2.3, 0.34, 0.03), { c: "#d9a441", r: 0.3, m: 0.7 }, [s * 0.94, 1.15, 0.04]);
  p.pon(caja(2.04, 0.18, 0.34, 0.03), { c: "#d9a441", r: 0.3, m: 0.7 }, [0, 2.34, 0.04]);
  p.pon(new THREE.BoxGeometry(12, 0.1, 9), { c: "#cdb28a", r: 0.35 }, [0, -0.05, 4.3]);
  for (let i = -6; i < 6; i++) for (let k = 0; k < 9; k++) if ((i + k) % 2) p.pon(new THREE.BoxGeometry(0.985, 0.01, 0.985), { c: "#8f6a46", r: 0.35 }, [i + 0.5, 0.004, k + 0.4]);
  p.pon(caja(0.16, 0.36, 0.04, 0.02), PULIDO, [1.32, 1.2, 0.12]); for (const y of [1.13, 1.27]) p.pon(cilindro(0.032, 0.032, 0.03, 16), { c: "#ff8a2a", emi: 12.4 }, [1.32, y, 0.15], [Math.PI / 2, 0, 0]);
  p.pon(caja(0.66, 0.24, 0.05, 0.02), { c: "#1a2030", r: 0.3 }, [0, 2.62, 0.13]);
  for (const s of [-1, 1]) { p.pon(cilindro(0.1, 0.16, 0.3, 18), { c: "#ffe1a8", emi: 11.6, r: 0.6 }, [s * 1.75, 2.1, 0.22]); }
  p.pon(caja(1, 1.3, 0.05, 0.02), { c: "#3a2b20", r: 0.5 }, [-2.75, 1.75, 0.13]); p.pon(new THREE.BoxGeometry(0.84, 1.14, 0.02), { c: "#1f9a8a", r: 0.8 }, [-2.75, 1.75, 0.16]); p.pon(cilindro(0.27, 0.27, 0.02, 30), { c: "#ffc53a", r: 0.8 }, [-2.66, 1.9, 0.175], [Math.PI / 2, 0, 0]); p.pon(new THREE.BoxGeometry(0.84, 0.3, 0.02), { c: "#e8633a", r: 0.8 }, [-2.75, 1.33, 0.18]);
  return p.junta();
}
/** La hoja de una puerta de ascensor, de canto en x = 0: se abre hacia +x. */
export function hojaMetal(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(0.86, 2.24, 0.05, 0.01), PULIDO, [0.43, 1.13, 0]);
  for (const x of [0.16, 0.7]) p.pon(new THREE.BoxGeometry(0.015, 2.16, 0.01), { c: "#8b949c", r: 0.4, m: 0.6 }, [x, 1.13, 0.03]);
  return p.junta();
}
/** Una puerta de casa, con su bisagra en x = 0. */
export function puerta(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(0.94, 2.1, 0.06, 0.015), { c: "#ffffff", z: 1, r: 0.6 }, [0.47, 1.08, 0]);
  for (const [y, a] of [[0.55, 0.7], [1.5, 0.85]]) for (const s of [-1, 1]) { p.pon(caja(0.66, a, 0.02, 0.01), { c: "#ffffff", z: 2, r: 0.6 }, [0.47, y, s * 0.033]); }
  for (const s of [-1, 1]) { p.pon(bola(0.045, 18, 12), { c: "#d9a441", r: 0.25, m: 0.8 }, [0.86, 1.02, s * 0.085]); p.pon(cilindro(0.05, 0.05, 0.015, 18), { c: "#d9a441", r: 0.25, m: 0.8 }, [0.86, 1.02, s * 0.038], [Math.PI / 2, 0, 0]); }
  return p.junta();
}
/** La cuña de madera que atora una puerta. Su punta mira a −z. */
export function tope(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0.34, 0); s.lineTo(0.34, 0.11); s.lineTo(0, 0.012);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }).translate(0, 0, -0.065).rotateY(-Math.PI / 2);
  return new Pieza().pon(g, { c: "#ffffff", z: 1, r: 0.7 }).junta();
}
/** El cuarto de la puerta: piso de tablas, dos muros, un tapete y una mesita. */
export function cuarto(): THREE.BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < 34; i++) for (let k = 0; k < 4; k++) p.pon(new THREE.BoxGeometry(0.196, 0.04, 2.48), { c: ["#a8703f", "#b67b47", "#9c6537", "#ad7642"][(i * 3 + k * 5) % 4], r: 0.5 }, [-3.3 + i * 0.2, -0.02, -4.4 + k * 2.5 + (i % 2) * 1.1]);
  const muro: Pinta = { c: "#8fb9c4", r: 0.92 };
  p.pon(new THREE.BoxGeometry(2.9, 3, 0.14), muro, [-1.53, 1.5, 0]); p.pon(new THREE.BoxGeometry(2.6, 3, 0.14), muro, [2.32, 1.5, 0]); p.pon(new THREE.BoxGeometry(1.1, 0.8, 0.14), muro, [0.47, 2.6, 0]);
  for (const x of [-0.06, 1]) p.pon(caja(0.12, 2.22, 0.24, 0.02), CLARO, [x, 1.11, 0]); p.pon(caja(1.18, 0.12, 0.24, 0.02), CLARO, [0.47, 2.25, 0]);
  p.pon(new THREE.BoxGeometry(2.85, 0.16, 0.05), CLARO, [-1.55, 0.08, 0.09]); p.pon(new THREE.BoxGeometry(2.6, 0.16, 0.05), CLARO, [2.36, 0.08, 0.09]);
  p.pon(new THREE.BoxGeometry(8, 3, 0.1), { c: "#f2d3b0", r: 0.95 }, [0, 1.5, -3.4]);
  p.pon(caja(1.1, 0.9, 0.05, 0.02), { c: "#3a2b20", r: 0.6 }, [0.9, 1.7, -3.32]); p.pon(new THREE.BoxGeometry(0.94, 0.74, 0.02), { c: "#ffc53a", r: 0.8 }, [0.9, 1.7, -3.28]);
  p.pon(caja(0.9, 0.05, 0.4, 0.02), MADERA, [2, 0.8, 0.32]); for (const s of [-1, 1]) p.pon(caja(0.05, 0.8, 0.34, 0.01), MADERA, [2 + s * 0.4, 0.4, 0.32]);
  p.pon(cilindro(0.1, 0.06, 0.26, 18), { c: "#e8633a", r: 0.4 }, [2.1, 0.96, 0.32]);
  for (let i = 0; i < 7; i++) p.pon(tubo([[0, 0, 0], [Math.cos(i) * 0.08, 0.2, Math.sin(i) * 0.08], [Math.cos(i) * 0.2, 0.38, Math.sin(i) * 0.2]], [[0.01, 0.01], [0.05, 0.01], [0.004, 0.004]], 6, 3), { c: "#4f9a4c", r: 0.7 }, [2.1, 1.06, 0.32]);
  return p.junta();
}
export { CONCRETO };
