/** Las piezas del ascensor, hechas aquí: sin marcas ni el diseño de ninguno. En metros; el hueco va a lo alto de y, abierto por +z. */
import * as THREE from "three";
import { lerp, suave } from "../mundo/cuentas.ts";
import { bola, caja, cilindro, piel, Pieza, placa, tubo, type P3, type Pinta } from "../mundo/motor.ts";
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
/** Un piso del hueco, lo de concreto: el fondo, los lados, una viga y las repisas de cada piso. */
export function hueco(): THREE.BufferGeometry {
  const p = new Pieza();
  const A = H.piso;
  const [W, c] = [H.der - H.izq, (H.izq + H.der) / 2];
  const gris: Pinta = { c: "#a9a59c", r: 0.96 };
  p.pon(new THREE.BoxGeometry(W, A, 0.18), { ...gris, ao: (_, y) => 0.72 + 0.28 * suave(0, 1.6, y) * suave(3.5, 2.7, y) }, [c, A / 2, H.fondo - 0.1]);
  for (const s of [-1, 1]) {
    const x = s < 0 ? H.izq - 0.11 : H.der + 0.11;
    p.pon(new THREE.BoxGeometry(0.22, A, H.frente - H.fondo, 1, 1, 6), { ...gris, ao: (_, __, z) => lerp(0.5, 1, suave(H.fondo, H.fondo + 1.5, z)) }, [x, A / 2, (H.frente + H.fondo) / 2]);
  }
  p.pon(new THREE.BoxGeometry(W, 0.34, 0.34), { ...gris, ao: () => 1.12 }, [c, -0.17, H.fondo + 0.06]);
  return p.junta();
}
/** Lo que va en el hueco de un piso: el corte, las puertas por dentro con su franja de peligro, los soportes de los rieles, la escalera, la lámpara y los tubos. */
export function avios(): THREE.BufferGeometry {
  const p = new Pieza();
  const A = H.piso;
  const LILA: Pinta = { c: "#3b4250", r: 0.45, m: 0.45 };
  for (const s of [-1, 1]) p.pon(new THREE.BoxGeometry(0.22, A, 0.05), { c: "#ffe2a6", r: 0.8, emi: 10.12 }, [s < 0 ? H.izq - 0.11 : H.der + 0.11, A / 2, H.frente + 0.03]);
  // las puertas del piso, vistas desde el hueco: sus hojas, sus refuerzos, el riel de arriba con sus ruedas y el marco
  for (const s of [-1, 1]) {
    p.pon(caja(0.58, 2.1, 0.05, 0.015), { c: "#b9a07a", r: 0.42, m: 0.45 }, [s * 0.3, 1.08, H.fondo + 0.06]);
    for (const y of [0.35, 1.05, 1.75]) p.pon(caja(0.5, 0.07, 0.04, 0.01), { c: "#8d7654", r: 0.5, m: 0.4 }, [s * 0.3, y, H.fondo + 0.1]);
    for (const x of [0.12, 0.48]) { p.pon(cilindro(0.055, 0.055, 0.04, 18), LILA, [s * x, 2.24, H.fondo + 0.16], [Math.PI / 2, 0, 0]); p.pon(cilindro(0.02, 0.02, 0.06, 8), METAL, [s * x, 2.24, H.fondo + 0.17], [Math.PI / 2, 0, 0]); }
    p.pon(caja(0.09, 2.3, 0.14, 0.01), LILA, [s * 0.66, 1.13, H.fondo + 0.06]);
    // los rieles se agarran del muro: la ménsula, la placa y sus tornillos
    for (const y of [0.6, 2.35]) {
      const x = s * (H.riel + 0.13);
      p.pon(caja(0.09, 0.15, 1.24, 0.012), LILA, [x, y, -0.66]); p.pon(caja(0.34, 0.26, 0.035, 0.01), LILA, [x - s * 0.02, y, -0.03]); p.pon(caja(0.3, 0.34, 0.04, 0.01), LILA, [x, y, H.fondo + 0.03]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) { p.pon(cilindro(0.021, 0.021, 0.03, 6), METAL, [x - s * 0.02 + a * 0.12, y + b * 0.085, 0.0], [Math.PI / 2, 0, 0]); p.pon(cilindro(0.021, 0.021, 0.03, 6), METAL, [x + a * 0.11, y + b * 0.12, H.fondo + 0.06], [Math.PI / 2, 0, 0]); }
    }
  }
  p.pon(caja(1.5, 0.2, 0.1, 0.015), LILA, [0, 2.24, H.fondo + 0.08]);
  // la orilla del piso, a franjas
  p.pon(new THREE.BoxGeometry(1.5, 0.16, 0.05), { c: "#1b1d22", r: 0.7 }, [0, -0.08, H.fondo + 0.26]);
  for (let i = 0; i < 7; i++) { const q = new THREE.Shape(); const x = -0.72 + i * 0.21; q.moveTo(x, -0.155); q.lineTo(x + 0.1, -0.155); q.lineTo(x + 0.19, -0.005); q.lineTo(x + 0.09, -0.005); p.pon(new THREE.ShapeGeometry(q), { c: "#ffc024", r: 0.6 }, [0, 0, H.fondo + 0.288]); }
  // la escalera marina, a un lado del contrapeso
  for (const x of [1.44, 1.72]) p.pon(caja(0.035, A, 0.05, 0.008), { c: "#f0b429", r: 0.5, m: 0.15 }, [x, A / 2, H.fondo + 0.16]);
  for (let i = 0; i < 12; i++) p.pon(cilindro(0.014, 0.014, 0.28, 8), { c: "#f0b429", r: 0.5, m: 0.15 }, [1.58, 0.15 + i * (A / 12), H.fondo + 0.16], [0, 0, Math.PI / 2]);
  // los tubos de la luz y la lámpara, con su rejilla
  p.pon(cilindro(0.022, 0.022, A, 10), METAL, [H.izq + 0.12, A / 2, H.fondo + 0.05]); p.pon(cilindro(0.03, 0.03, A, 10), { c: "#c9502c", r: 0.5 }, [H.izq + 0.2, A / 2, H.fondo + 0.05]);
  p.pon(caja(0.12, 0.4, 0.09, 0.03), { c: "#ffe3b0", emi: 13.4, r: 0.4 }, [H.izq + 0.16, 2.75, H.fondo + 0.14]);
  for (const y of [2.58, 2.69, 2.81, 2.92]) p.pon(caja(0.17, 0.014, 0.13, 0.004), LILA, [H.izq + 0.16, y, H.fondo + 0.14]);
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
  const CANTO: Pinta = { c: "#ffe2a6", r: 0.6, emi: 10.3 };
  const ACANALADO: Pinta = { c: "#b06a38", r: 0.42 };
  p.pon(caja(X * 2, 0.12, Z * 2, 0.02), { c: "#39404e", r: 0.7 }, [0, -0.06, 0]);
  // el piso, de dos piedras con su cenefa
  p.pon(new THREE.BoxGeometry(X * 2 - 0.08, 0.012, Z * 2 - 0.1), { c: "#2c3444", r: 0.3 }, [0, 0.006, 0]); p.pon(new THREE.BoxGeometry(X * 2 - 0.36, 0.006, Z * 2 - 0.4), { c: "#d8c3a0", r: 0.28 }, [0, 0.014, 0]);
  p.pon(new THREE.BoxGeometry(0.66, 0.006, 0.66), { c: "#b5472c", r: 0.3 }, [0, 0.018, 0], [0, Math.PI / 4, 0]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, 0.05), CANTO, [0, -0.05, Z + 0.02]);
  p.pon(caja(X * 2, 0.16, Z * 2, 0.02), { c: "#dfe3e6", r: 0.5 }, [0, A + 0.08, 0]);
  p.pon(new THREE.BoxGeometry(X * 2, 0.16, 0.05), CANTO, [0, A + 0.08, Z + 0.02]);
  for (const s of [-1, 1]) {
    // los costados: madera acanalada abajo, un filo de latón y el panel claro arriba
    p.pon(caja(0.06, A, Z * 2, 0.01), { c: "#8a4f2a", r: 0.5 }, [s * (X - 0.03), A / 2, 0]);
    for (let i = 0; i < 26; i++) p.pon(cilindro(0.03, 0.03, 1.28, 8), ACANALADO, [s * (X - 0.062), 0.76, -Z + 0.2 + i * 0.071]);
    p.pon(caja(0.03, 0.04, Z * 2 - 0.16, 0.008), { c: "#e0aa48", r: 0.22, m: 0.85 }, [s * (X - 0.075), 1.43, 0]); p.pon(caja(0.03, 0.12, Z * 2 - 0.16, 0.008), { c: "#cfd5da", r: 0.25, m: 0.75 }, [s * (X - 0.07), 0.07, 0]);
    p.pon(caja(0.02, 0.8, Z * 2 - 0.2, 0.008), { c: "#f0e0c2", r: 0.35 }, [s * (X - 0.065), 1.88, 0]);
    // el pasamanos y sus soportes
    p.pon(cilindro(0.027, 0.027, Z * 1.66, 14), PULIDO, [s * (X - 0.16), 0.97, 0], [Math.PI / 2, 0, 0]); for (const z of [-0.6, 0, 0.6]) p.pon(cilindro(0.014, 0.014, 0.12, 8), PULIDO, [s * (X - 0.11), 0.97, z], [0, 0, Math.PI / 2]);
    p.pon(new THREE.BoxGeometry(0.07, A, 0.05), CANTO, [s * (X - 0.02), A / 2, Z + 0.02]);
    // las puertas de la cabina, al fondo
    p.pon(caja(0.74, 2.1, 0.05, 0.02), PULIDO, [s * 0.375, 1.06, -Z + 0.05]);
    p.pon(new THREE.BoxGeometry(0.02, 2.06, 0.01), { c: "#7f8891", r: 0.5 }, [s * 0.2, 1.06, -Z + 0.08]);
    p.pon(caja(0.27, 2.3, 0.1, 0.02), { c: "#8e5630", r: 0.45 }, [s * 0.885, 1.16, -Z + 0.05]);
  }
  p.pon(caja(1.56, 0.24, 0.08, 0.02), { c: "#232a38", r: 0.4 }, [0, 2.22, -Z + 0.06]);
  // el tablero: la pantalla, doce botones con su aro y el de emergencia
  p.pon(caja(0.23, 1.16, 0.035, 0.02), PULIDO, [0.87, 1.36, -Z + 0.12]);
  p.pon(caja(0.17, 0.15, 0.02, 0.012), { c: "#101622", r: 0.2 }, [0.87, 1.82, -Z + 0.145]); p.pon(new THREE.ConeGeometry(0.03, 0.05, 3), { c: "#ff8a2a", emi: 13 }, [0.915, 1.82, -Z + 0.16]);
  for (let i = 0; i < 12; i++) { const [x, y] = [0.825 + (i % 2) * 0.09, 1.06 + Math.floor(i / 2) * 0.108]; p.pon(new THREE.TorusGeometry(0.031, 0.006, 8, 20), { c: "#8b949c", r: 0.3, m: 0.7 }, [x, y, -Z + 0.142]); p.pon(cilindro(0.027, 0.027, 0.02, 16), { c: i === 7 ? "#ff8a2a" : "#fff6e2", emi: i === 7 ? 13 : 10.5, r: 0.4 }, [x, y, -Z + 0.142], [Math.PI / 2, 0, 0]); }
  p.pon(cilindro(0.034, 0.034, 0.03, 18), { c: "#d8281a", r: 0.35, emi: 10.4 }, [0.87, 0.9, -Z + 0.145], [Math.PI / 2, 0, 0]);
  return p.junta();
}
/** El plafón de la cabina: se pinta con la luz que tenga. */
export function plafon(): THREE.BufferGeometry {
  const p = new Pieza().pon(caja(1.9, 0.05, 1.8, 0.02), { c: "#e9e1d2", r: 0.5 }, [0, 0.02, 0]);
  for (const x of [-0.6, 0, 0.6]) for (const z of [-0.5, 0.45]) { p.pon(cilindro(0.13, 0.13, 0.03, 24), { c: "#ffffff", z: 1, r: 0.5, emi: 13 }, [x, -0.02, z]); p.pon(new THREE.TorusGeometry(0.14, 0.016, 8, 26), { c: "#e0aa48", r: 0.25, m: 0.8 }, [x, -0.02, z], [Math.PI / 2, 0, 0]); }
  return p.junta();
}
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

/** El vestíbulo donde se espera: el muro con la puerta del ascensor, los botones, la escalera a un lado, las plantas y la banca. Mide `V`. */
export const V = { izq: -3.3, der: 5, alto: 3.3, hondo: 9, escalera: 2.5 };
const LATON: Pinta = { c: "#e0aa48", r: 0.24, m: 0.85 };
export function vestibulo(): THREE.BufferGeometry {
  const p = new Pieza();
  const { izq, der, alto, hondo, escalera: E } = V;
  const YESO: Pinta = { c: "#f3e7d2", r: 0.9 };
  const VERDE: Pinta = { c: "#1f6c68", r: 0.5 };
  const NOGAL: Pinta = { c: "#8d5230", r: 0.5 };
  const muro = (x0: number, x1: number, y0: number, y1: number, c: Pinta, z = -0.1) => p.pon(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.2), c, [(x0 + x1) / 2, (y0 + y1) / 2, z]);
  // el muro del fondo, con dos huecos: el del ascensor y el de la escalera
  const [e0, e1] = [E - 0.86, E + 0.86];
  muro(izq, -0.9, 0, alto, YESO); muro(0.9, e0, 0, alto, YESO); muro(-0.9, 0.9, 2.3, alto, YESO); muro(e0, e1, 2.66, alto, YESO); muro(e1, der, 0, alto, YESO);
  // los paneles acanalados verdes, con sus filos de latón
  const panel = (x0: number, x1: number) => { muro(x0, x1, 0.12, 2.62, VERDE, 0.0); const n = Math.round((x1 - x0) / 0.088); for (let i = 0; i < n; i++) p.pon(cilindro(0.036, 0.036, 2.44, 9), { ...VERDE, c: "#27827c" }, [x0 + ((i + 0.5) * (x1 - x0)) / n, 1.37, 0.1]); p.pon(caja(x1 - x0, 0.045, 0.08, 0.01), LATON, [(x0 + x1) / 2, 2.64, 0.1]); };
  panel(izq, -1.66); panel(e1 + 0.14, der);
  for (const x of [-1.38, 1.2]) { p.pon(caja(x < 0 ? 0.5 : 0.42, 2.5, 0.06, 0.01), NOGAL, [x, 1.37, 0.02]); }
  p.pon(caja(2.9, 0.34, 0.06, 0.01), NOGAL, [-0.1, 2.48, 0.02]);
  for (const [a, b] of [[izq, -1.02], [1.02, e0], [e1, der]]) p.pon(caja(b - a, 0.13, 0.06, 0.01), { c: "#2b3240", r: 0.5 }, [(a + b) / 2, 0.065, 0.13]);
  // el marco del ascensor y su tablero de arriba
  for (const s of [-1, 1]) { p.pon(caja(0.15, 2.36, 0.34, 0.025), LATON, [s * 0.94, 1.18, 0.0]); p.pon(caja(0.05, 2.3, 0.4, 0.015), { c: "#a97a2e", r: 0.3, m: 0.8 }, [s * 0.865, 1.15, -0.02]); }
  p.pon(caja(2.03, 0.16, 0.34, 0.025), LATON, [0, 2.36, 0.0]); p.pon(caja(1.72, 0.03, 0.5, 0.005), { c: "#9aa2aa", r: 0.3, m: 0.8 }, [0, 0.008, -0.05]);
  p.pon(caja(0.74, 0.23, 0.06, 0.03), { c: "#10151f", r: 0.2 }, [0, 2.62, 0.08]); p.pon(new THREE.ConeGeometry(0.055, 0.085, 3), { c: "#ff8a2a", emi: 13.2 }, [0.2, 2.61, 0.115]);
  // los botones de llamar: uno sube y otro baja, cada uno con su flecha
  p.pon(caja(0.2, 0.46, 0.04, 0.03), { c: "#dfe4e8", r: 0.22, m: 0.7 }, [1.2, 1.2, 0.07]);
  for (const s of [-1, 1]) {
    const c: Pinta = s > 0 ? { c: "#ffb040", emi: 12.4, r: 0.3 } : { c: "#f5f1e6", r: 0.3, emi: 10.4 };
    p.pon(cilindro(0.066, 0.066, 0.03, 28), c, [1.2, 1.2 + s * 0.1, 0.1], [Math.PI / 2, 0, 0]); p.pon(new THREE.TorusGeometry(0.07, 0.009, 8, 28), { c: "#8b949c", r: 0.25, m: 0.8 }, [1.2, 1.2 + s * 0.1, 0.105]);
    const f = new THREE.Shape(); f.moveTo(-0.034, -0.02); f.lineTo(0.034, -0.02); f.lineTo(0, 0.034); p.pon(new THREE.ExtrudeGeometry(f, { depth: 0.008, bevelEnabled: false }), { c: "#20242c", r: 0.5 }, [1.2, 1.2 + s * 0.1, 0.116], [0, 0, s > 0 ? 0 : Math.PI]);
  }
  // los brazos de luz a los lados
  for (const x of [-1.38, 1.2]) { p.pon(caja(0.08, 0.34, 0.05, 0.015), LATON, [x, 1.98, 0.07]); p.pon(cilindro(0.075, 0.075, 0.42, 20), { c: "#ffe6bd", emi: 12.2, r: 0.5 }, [x, 2, 0.17]); for (const y of [1.77, 2.23]) p.pon(cilindro(0.082, 0.082, 0.03, 20), LATON, [x, y, 0.17]); }
  // la escalera: sus peldaños, sus muros, el descanso con una ventana y el barandal
  const [pasos, sube, huella] = [11, 0.175, 0.29];
  for (let i = 0; i < pasos; i++) { p.pon(new THREE.BoxGeometry(1.72, sube * (i + 1), huella + 0.02), { c: "#c9b08a", r: 0.6, ao: () => 1 - 0.02 * i }, [E, (sube * (i + 1)) / 2, -0.25 - i * huella]); p.pon(caja(1.72, 0.04, huella + 0.06, 0.01), { c: "#f0e2c8", r: 0.35 }, [E, sube * (i + 1) + 0.005, -0.23 - i * huella]); p.pon(new THREE.BoxGeometry(1.72, 0.02, 0.03), { c: "#2b3240", r: 0.5 }, [E, sube * (i + 1) + 0.018, -0.1 - i * huella]); }
  const fin = -0.1 - pasos * huella;
  p.pon(new THREE.BoxGeometry(1.72, 0.2, 1.4), { c: "#e6d3b2", r: 0.5 }, [E, pasos * sube - 0.08, fin - 0.7]);
  for (const s of [-1, 1]) p.pon(new THREE.BoxGeometry(0.14, 6, 5.2), { c: "#e9b46a", r: 0.9 }, [E + s * 0.93, 2.6, -2.7]);
  p.pon(new THREE.BoxGeometry(2, 6, 0.14), { c: "#f0c487", r: 0.9 }, [E, 2.6, fin - 1.4]);
  p.pon(caja(0.9, 1.3, 0.06, 0.02), { c: "#f5f1e6", r: 0.6 }, [E, 3.1, fin - 1.31]); p.pon(new THREE.BoxGeometry(0.76, 1.16, 0.04), { c: "#ffe9c2", emi: 12.3, r: 0.4 }, [E, 3.1, fin - 1.28]); p.pon(caja(0.05, 1.2, 0.05, 0.01), { c: "#f5f1e6", r: 0.6 }, [E, 3.1, fin - 1.25]);
  const baja = (y: number): P3[] => [[E - 0.74, y, 0.02], [E - 0.74, y + pasos * sube, fin + 0.1]];
  p.pon(tubo(baja(0.94), [[0.032, 0.032], [0.032, 0.032]], 12, 6), LATON); for (let i = 0; i <= pasos; i += 1) p.pon(cilindro(0.013, 0.013, 0.9, 8), { c: "#2b3240", r: 0.4, m: 0.4 }, [E - 0.74, i * sube + 0.5, 0.0 - i * huella]);
  for (const s of [-1, 1]) p.pon(caja(0.1, 2.72, 0.3, 0.02), NOGAL, [E + s * 0.86, 1.36, -0.02]); p.pon(caja(1.82, 0.12, 0.3, 0.02), NOGAL, [E, 2.68, -0.02]);
  // el letrero de la escalera: alguien que sube, sin palabras
  p.pon(caja(0.34, 0.34, 0.03, 0.02), { c: "#1c8a55", r: 0.4, emi: 10.25 }, [E, 2.95, 0.04]);
  for (let i = 0; i < 4; i++) p.pon(new THREE.BoxGeometry(0.06, 0.035 * (i + 1), 0.01), { c: "#ffffff", r: 0.5, emi: 10.8 }, [E - 0.1 + i * 0.06, 2.83 + 0.0175 * (i + 1), 0.06]); p.pon(cilindro(0.026, 0.026, 0.01, 14), { c: "#ffffff", r: 0.5, emi: 10.8 }, [E - 0.03, 3.07, 0.06], [Math.PI / 2, 0, 0]); p.pon(caja(0.035, 0.1, 0.01, 0.004), { c: "#ffffff", r: 0.5, emi: 10.8 }, [E - 0.035, 2.985, 0.06], [0, 0, -0.25]);
  // los muros de los lados y lo de atrás, que solo se ve en los reflejos
  for (const x of [izq - 0.1, der + 0.1]) { p.pon(new THREE.BoxGeometry(0.2, alto, hondo), YESO, [x, alto / 2, hondo / 2]); p.pon(caja(0.06, 0.13, hondo, 0.01), { c: "#2b3240", r: 0.5 }, [x - Math.sign(x) * 0.12, 0.065, hondo / 2]); for (let i = 0; i < 3; i++) { p.pon(caja(0.05, 1.5, 1.7, 0.02), NOGAL, [x - Math.sign(x) * 0.12, 1.6, 1.5 + i * 2.4]); p.pon(new THREE.BoxGeometry(0.02, 1.3, 1.5), { c: ["#e8633a", "#ffc53a", "#2f6fe0"][i], r: 0.8 }, [x - Math.sign(x) * 0.15, 1.6, 1.5 + i * 2.4]); } }
  // la banca y las plantas
  p.pon(caja(1.1, 0.1, 0.46, 0.04), { c: "#d9603a", r: 0.85 }, [-2.45, 0.46, 0.48]); p.pon(caja(1.14, 0.06, 0.5, 0.02), NOGAL, [-2.45, 0.39, 0.48]); for (const s of [-1, 1]) p.pon(caja(0.05, 0.36, 0.42, 0.01), LATON, [-2.45 + s * 0.48, 0.18, 0.48]);
  mata(p, -1.62, 0.52, 1.28); mata(p, e1 + 0.5, 0.6, 1.5); mata(p, izq + 0.45, 2.6, 1.4);
  return p.junta();
}
/** Una planta en su maceta, de hojas anchas que caen. */
function mata(p: Pieza, x: number, z: number, k: number) {
  p.pon(cilindro(0.13 * k, 0.19 * k, 0.4 * k, 22), { c: "#f2ede2", r: 0.35 }, [x, 0.2 * k, z]); p.pon(cilindro(0.175 * k, 0.175 * k, 0.02, 20), { c: "#3a2618", r: 1 }, [x, 0.395 * k, z]);
  for (let i = 0; i < 17; i++) { const a = i * 2.4; const [r, h] = [0.2 + (i % 4) * 0.075, 0.95 - (i % 5) * 0.13]; p.pon(tubo([[0, 0, 0], [Math.cos(a) * r * 0.35, h * 0.62, Math.sin(a) * r * 0.35], [Math.cos(a) * r, h, Math.sin(a) * r], [Math.cos(a) * r * 1.7, h * 0.86, Math.sin(a) * r * 1.7]], [[0.012, 0.01], [0.018, 0.008], [0.072, 0.008], [0.004, 0.003]], 8, 5), { c: ["#2f7a45", "#3f9350", "#56a85a", "#256a3d"][i % 4], r: 0.5 }, [x, 0.38 * k, z], [0, 0, 0], k); }
}
/** El techo del vestíbulo, con sus lámparas: va aparte porque no echa sombra. */
export function techo(): THREE.BufferGeometry {
  const p = new Pieza();
  const { izq, der, alto, hondo } = V;
  const c = (izq + der) / 2;
  p.pon(new THREE.BoxGeometry(der - izq, 0.1, hondo), { c: "#f7efdf", r: 0.9 }, [c, alto + 0.05, hondo / 2]);
  for (let i = 0; i < 9; i++) p.pon(caja(der - izq, 0.13, 0.07, 0.01), { c: "#9a5c34", r: 0.55 }, [c, alto - 0.06, 0.5 + i * 0.95]);
  for (const x of [-1.9, 0, 1.9, 3.9]) for (let i = 0; i < 4; i++) { p.pon(cilindro(0.15, 0.15, 0.08, 26), { c: "#fff0d2", emi: 13.4, r: 0.4 }, [x, alto - 0.05, 0.97 + i * 1.9]); p.pon(new THREE.TorusGeometry(0.16, 0.022, 8, 28), LATON, [x, alto - 0.08, 0.97 + i * 1.9], [Math.PI / 2, 0, 0]); }
  p.pon(new THREE.BoxGeometry(der - izq, 0.05, 0.05), { c: "#ffe2ae", emi: 13, r: 0.5 }, [c, alto - 0.04, 0.16]);
  return p.junta();
}
/** Cinco centímetros de una soga de acero de radio 1, de cerca: ocho cordones y, en cada uno, sus alambres. */
export function trenza(): THREE.BufferGeometry {
  const an: P3[][] = [];
  const n = 240;
  const L = 8;
  for (let i = 0; i <= 40; i++) { const u = i / 40; an.push([...Array(n).keys()].map((k) => { const a = (k / n) * Math.PI * 2; const q = ((a * 8) / (Math.PI * 2)) % 1; const hilo = Math.abs(Math.sin((q * 6 + u * 5) * Math.PI)); const r = 0.78 + 0.18 * Math.sqrt(Math.sin(q * Math.PI)) + 0.04 * Math.sqrt(hilo); const g = a + (u * Math.PI * 2 * 3) / 8; return [Math.cos(g) * r, (u - 0.5) * L, Math.sin(g) * r] as P3; })); }
  return new Pieza().pon(piel(an, true, false), { c: "#ffffff", z: 1, r: 0.34, m: 0.8 }).junta();
}
/** La hoja de una puerta de ascensor, de canto en x = 0: se abre hacia +x. Acero cepillado con dos filetes de latón. */
export function hojaMetal(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(0.86, 2.26, 0.05, 0.01), { c: "#c3cad0", r: 0.27, m: 0.82 }, [0.43, 1.14, 0]);
  for (const x of [0.13, 0.73]) p.pon(caja(0.022, 2.12, 0.016, 0.004), LATON, [x, 1.14, 0.03]); for (const y of [0.09, 2.19]) p.pon(caja(0.62, 0.022, 0.016, 0.004), LATON, [0.43, y, 0.03]);
  p.pon(caja(0.008, 2.24, 0.06, 0.002), { c: "#20242c", r: 0.6 }, [0.004, 1.14, 0]);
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
/** Un dedo que señala hacia abajo, a su tamaño: la yema en y = 0 y la uña hacia +z. */
export function dedo(): THREE.BufferGeometry {
  const p = new Pieza();
  const PIEL: Pinta = { c: "#d9966a", r: 0.5 };
  p.pon(tubo([[0, 0.0006, 0], [0, 0.004, 0], [0, 0.013, 0.0003], [0, 0.025, 0], [0, 0.029, -0.0004], [0, 0.045, 0], [0, 0.053, 0], [0, 0.075, -0.002]], [[0.003, 0.0026], [0.0071, 0.0062], [0.0088, 0.0076], [0.0088, 0.0079], [0.0093, 0.0084], [0.0092, 0.0084], [0.0099, 0.009], [0.0104, 0.0096]], 40, 8), { ...PIEL, ao: (_, y) => 1 - 0.1 * Math.exp(-(((y - 0.027) / 0.0016) ** 2)) - 0.1 * Math.exp(-(((y - 0.0295) / 0.0012) ** 2)) });
  p.pon(bola(1, 30, 20), { c: "#f0bda0", r: 0.22 }, [0, 0.0098, 0.0046], [0.13, 0, 0], [0.0062, 0.0078, 0.0036]);
  p.pon(bola(1, 20, 12), { c: "#fbe6d8", r: 0.3 }, [0, 0.0036, 0.0052], [0.3, 0, 0], [0.005, 0.0018, 0.0022]);
  p.pon(tubo([[0, 0.068, -0.002], [0, 0.09, -0.003], [0, 0.13, -0.004]], [[0.0135, 0.013], [0.0145, 0.014], [0.016, 0.015]], 30, 4), { c: "#2f6fe0", r: 0.9 });
  return p.junta();
}
/** El cuarto de la máquina: el tablero con sus luces, los tubos, la ventana y la franja que no se pisa. Su piso, en y = 0; el fondo, en z = 0. */
export function maquinas(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(caja(1.1, 2.1, 0.45, 0.03), { c: "#5e7d7a", r: 0.5 }, [-2.1, 1.05, 0.3]); for (const x of [-2.36, -1.84]) { p.pon(caja(0.48, 1.9, 0.03, 0.015), { c: "#6f918d", r: 0.45 }, [x, 1.08, 0.54]); p.pon(caja(0.03, 0.2, 0.05, 0.01), METAL, [x + (x < -2.1 ? 0.17 : -0.17), 1.1, 0.57]); }
  for (let i = 0; i < 6; i++) p.pon(cilindro(0.028, 0.028, 0.03, 14), { c: ["#3ddc6a", "#ffc53a", "#ff5a2c"][i % 3], emi: 12.6, r: 0.3 }, [-2.5 + i * 0.16, 1.78, 0.57], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) p.pon(cilindro(0.04, 0.04, 4.4, 12), { c: ["#c9502c", "#8d9aa3", "#8d9aa3"][i], r: 0.5 }, [0.6, 3.3 - i * 0.13, 0.12], [0, 0, Math.PI / 2]);
  p.pon(caja(1.5, 1.1, 0.08, 0.02), CLARO, [0.9, 2.1, 0.05]); p.pon(new THREE.BoxGeometry(1.34, 0.94, 0.03), { c: "#bfe0f2", emi: 11.5, r: 0.3 }, [0.9, 2.1, 0.09]); p.pon(caja(0.05, 1, 0.05, 0.01), CLARO, [0.9, 2.1, 0.12]);
  for (let i = 0; i < 16; i++) p.pon(new THREE.BoxGeometry(0.17, 0.006, 0.14), { c: i % 2 ? "#1b1d22" : "#ffc024", r: 0.6 }, [-1.28 + i * 0.17, 0.005, 3.85]);
  p.pon(cilindro(0.34, 0.1, 0.2, 24), OSCURO, [-0.6, 3.55, 1.8]); p.pon(bola(0.13, 16, 10), { c: "#ffe3b0", emi: 14, r: 0.4 }, [-0.6, 3.42, 1.8]);
  return p.junta();
}
/** Lo de abajo de la cabina: sus vigas, su franja de peligro y la placa donde la esperan los resortes. */
export function bajos(): THREE.BufferGeometry {
  const p = new Pieza();
  for (const z of [-0.8, -0.4, 0.4, 0.8]) viga(p, [-0.98, -0.16, z], [0.98, -0.16, z], 0.07, 0.1, { c: "#6c7582", r: 0.45, m: 0.4 }); for (const x of [-0.9, -0.45, 0, 0.45, 0.9]) viga(p, [x, -0.15, -0.95], [x, -0.15, 0.95], 0.06, 0.07, { c: "#59616c", r: 0.5, m: 0.4 });
  for (const s of [-1, 1]) for (let i = 0; i < 20; i++) p.pon(new THREE.BoxGeometry(0.1, 0.03, 0.1), { c: i % 2 ? "#1b1d22" : "#ffc024", r: 0.6 }, [-0.95 + i * 0.1, -0.225, s * 0.93]);
  for (const x of [-0.55, 0.55]) { p.pon(caja(0.5, 0.06, 0.5, 0.02), METAL, [x, -0.24, 0]); for (const a of [-1, 1]) for (const b of [-1, 1]) p.pon(cilindro(0.03, 0.03, 0.05, 6), METAL, [x + a * 0.19, -0.28, b * 0.19]); }
  p.pon(cilindro(0.09, 0.09, 0.05, 18), { c: "#ffe3b0", emi: 13, r: 0.4 }, [0, -0.22, 0.6]);
  return p.junta();
}
/** La cuña de madera que atora una puerta. Su punta mira a −z. */
export function tope(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0.34, 0); s.lineTo(0.34, 0.11); s.lineTo(0, 0.012);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }).translate(0, 0, -0.065).rotateY(-Math.PI / 2);
  return new Pieza().pon(g, { c: "#ffffff", z: 1, r: 0.7 }).junta();
}
/** El cuarto de la puerta, por dentro y a los dos lados: piso de tablas, muros con zócalo, cuadros, una mesita, una lámpara y el techo. */
export function cuarto(): THREE.BufferGeometry {
  const p = new Pieza();
  for (let i = 0; i < 44; i++) for (let k = 0; k < 5; k++) p.pon(caja(0.194, 0.04, 2.47, 0.006), { c: ["#a8703f", "#b67b47", "#9c6537", "#ad7642"][(i * 3 + k * 5) % 4], r: 0.38 }, [-4.3 + i * 0.2, -0.02, -4.9 + k * 2.5 + (i % 2) * 1.1]);
  const [A, AZUL]: [number, Pinta] = [3, { c: "#3f8f98", r: 0.92 }];
  const MIEL: Pinta = { c: "#f0b968", r: 0.92 };
  // el muro de la puerta: azul de un lado y miel del otro
  for (const [x, w, y, h] of [[-2.2, 4.2, A / 2, A], [2.9, 3.7, A / 2, A], [0.47, 1.1, 2.65, 0.7]]) { p.pon(new THREE.BoxGeometry(w, h, 0.07), AZUL, [x, y, 0.035]); p.pon(new THREE.BoxGeometry(w, h, 0.07), MIEL, [x, y, -0.035]); }
  for (const x of [-0.06, 1]) p.pon(caja(0.12, 2.22, 0.26, 0.02), CLARO, [x, 1.11, 0]); p.pon(caja(1.22, 0.13, 0.26, 0.02), CLARO, [0.47, 2.26, 0]);
  for (const z of [-0.09, 0.09]) { p.pon(caja(4.1, 0.18, 0.05, 0.01), CLARO, [-2.2, 0.09, z]); p.pon(caja(3.6, 0.18, 0.05, 0.01), CLARO, [2.92, 0.09, z]); }
  // los otros tres muros de cada lado, y el techo
  for (const [s, c] of [[1, AZUL], [-1, MIEL]] as const) { p.pon(new THREE.BoxGeometry(9, A, 0.1), c, [0, A / 2, s * 4.6]); for (const x of [-4.3, 4.75]) p.pon(new THREE.BoxGeometry(0.1, A, 4.6), c, [x, A / 2, s * 2.3]); }
  const cuadro = (x: number, y: number, z: number, s: number, c: string, w = 0.8, h = 0.62) => { p.pon(caja(w, h, 0.05, 0.02), { c: "#3a2b20", r: 0.5 }, [x, y, z]); p.pon(new THREE.BoxGeometry(w - 0.13, h - 0.13, 0.02), { c, r: 0.8 }, [x, y, z + s * 0.025]); };
  cuadro(-1, 1.7, 0.1, 1, "#ffc53a"); cuadro(-1.9, 1.62, 0.1, 1, "#e8633a", 0.56, 0.76); cuadro(-1.1, 1.66, -0.1, -1, "#2f6fe0");
  for (const [x, z, c] of [[-4.2, -2, "#2f6fe0"], [-4.2, 2.2, "#e8633a"]] as const) { p.pon(caja(0.05, 0.9, 1.2, 0.02), { c: "#3a2b20", r: 0.5 }, [x, 1.65, z]); p.pon(new THREE.BoxGeometry(0.03, 0.74, 1.04), { c, r: 0.8 }, [x + 0.02, 1.65, z]); }
  // una ventana al fondo del lado miel
  p.pon(caja(0.08, 1.3, 1.5, 0.02), CLARO, [-4.22, 1.7, -3.4]); p.pon(new THREE.BoxGeometry(0.03, 1.14, 1.34), { c: "#cfe8f6", emi: 11.8, r: 0.3 }, [-4.17, 1.7, -3.4]);
  p.pon(caja(0.44, 0.05, 1.1, 0.02), MADERA, [-3.9, 0.8, 1.1]); for (const s of [-1, 1]) p.pon(caja(0.36, 0.8, 0.05, 0.01), MADERA, [-3.9, 0.4, 1.1 + s * 0.48]); mata(p, -3.9, 0.95, 0.5); mata(p, -3.7, -1, 1.25);
  p.pon(placa(2.6, 1.9, 0.02, 0.1, 0.008), { c: "#e9dcc0", r: 1 }, [-1.6, 0, 1.9]); p.pon(placa(2.3, 1.6, 0.024, 0.08, 0.008), { c: "#c9502c", r: 1 }, [-1.6, 0, 1.9]);
  return p.junta();
}
/** El techo del cuarto: no echa sombra. */
export const cielo = () => new Pieza().pon(new THREE.BoxGeometry(9.2, 0.1, 9.4), { c: "#f7efdf", r: 0.9 }, [0.2, 3.05, 0]).pon(cilindro(0.3, 0.3, 0.06, 30), { c: "#fff0d2", emi: 13.2, r: 0.4 }, [-1.4, 2.97, 1.9]).pon(cilindro(0.3, 0.3, 0.06, 30), { c: "#fff0d2", emi: 13.2, r: 0.4 }, [-1.4, 2.97, -1.9]).junta();
export { CONCRETO };
