/** Lo de la calle y lo de la casa, hecho aquí: autos, buses, edificios, dinero, teléfonos… En metros; el frente mira a +z.
 *  Nada lleva marca, bandera ni logotipo. Lo que cabe en una mano va grande (`MEDIDAS` de `plan.ts`). */
import * as THREE from "three";
import { lerp, suave } from "./cuentas.ts";
import { bola, caja, cilindro, piel, Pieza, placa, tubo, type P3, type Pinta } from "./motor.ts";

const COLOR: Pinta = { c: "#ffffff", z: 1, r: 0.3, m: 0.1 };
const VIDRIO: Pinta = { c: "#16242d", r: 0.06, m: 0.5 };
const NEGRO: Pinta = { c: "#1b1d21", r: 0.7 };
const CROMO: Pinta = { c: "#c9ced3", r: 0.22, m: 0.9 };

/** Un corte redondeado de la carrocería, de lado a lado: más o menos un rectángulo con las esquinas gastadas. */
const corte = (z: number, w: number, y0: number, y1: number, n = 20, k = 5): P3[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / k);
    return [f(Math.cos(a)) * w, lerp(y0, y1, (f(Math.sin(a)) + 1) / 2), z];
  });

function rueda(p: Pieza, x: number, z: number, r: number, ancho: number) {
  const s = Math.sign(x);
  p.pon(cilindro(r, r, ancho, 20), { c: "#17181a", r: 0.95 }, [x, r, z], [0, 0, Math.PI / 2]);
  p.pon(cilindro(r * 0.64, r * 0.6, 0.05, 16), CROMO, [x + s * (ancho / 2), r, z], [0, 0, (-s * Math.PI) / 2]);
  p.pon(cilindro(r * 0.22, r * 0.2, 0.07, 8), { c: "#3a3d42", r: 0.5, m: 0.5 }, [x + s * (ancho / 2 + 0.01), r, z], [0, 0, (-s * Math.PI) / 2]);
}
/** El hueco oscuro de una rueda. */
const salpicadera = (p: Pieza, x: number, z: number, r: number) => p.pon(cilindro(r * 1.17, r * 1.17, 0.07, 22), { c: "#101114", r: 0.9 }, [x, r * 1.02, z], [0, 0, Math.PI / 2]);

/** Un auto: 0, el de ciudad; 1, la camioneta familiar. */
export function auto(tipo = 0): THREE.BufferGeometry {
  const p = new Pieza();
  const alta = tipo === 1;
  const [L, W, sube] = [4.3, 0.9, alta ? 0.14 : 0];
  // de atrás adelante: la posición, medio ancho, el bajo y lo alto
  const talle: [number, number, number, number][] = [
    [-L / 2, 0.7, 0.5, 0.84], [-L / 2 + 0.09, 0.82, 0.34, 0.94], [-1.72, 0.885, 0.26, 0.98], [-0.9, W, 0.25, 0.97], [0.5, W, 0.25, 0.95],
    [0.95, W, 0.25, 0.93], [1.55, 0.88, 0.26, 0.84], [L / 2 - 0.16, 0.8, 0.3, 0.74], [L / 2 - 0.03, 0.7, 0.36, 0.66], [L / 2, 0.58, 0.42, 0.6],
  ];
  p.pon(piel(talle.map(([z, w, a, b]) => corte(z, w, a, b + sube)), true, true, 0.7), { ...COLOR, ao: (_, y) => lerp(0.5, 1, suave(0.2, 0.55, y)) });
  p.pon(caja(W * 2 - 0.12, 0.2, L - 0.5), NEGRO, [0, 0.27, 0]);
  // la cabina: el vidrio entero, y encima el techo y los parantes
  const [c0, c1, t0, t1] = alta ? [-1.98, 1.0, -1.78, 0.36] : [-1.62, 1.05, -0.92, 0.3];
  const [y0, y1] = [0.88 + sube, 1.46 + (alta ? 0.2 : 0)];
  const aro = (y: number, k: number, e = 0): P3[] => {
    const [a, b, w] = [lerp(c0, t0, k) - e, lerp(c1, t1, k) + e, lerp(0.83, 0.64, k) + e];
    const c = 0.16;
    return [[-w + c, y, a], [w - c, y, a], [w, y, a + c], [w, y, b - c * 1.6], [w - c * 1.4, y, b], [-w + c * 1.4, y, b], [-w, y, b - c * 1.6], [-w, y, a + c]];
  };
  p.pon(piel([aro(y0, 0), aro(y1 - 0.05, 0.93)], true, false, 0.3), VIDRIO);
  p.pon(piel([aro(y1 - 0.075, 0.9, 0.02), aro(y1 - 0.02, 0.97, 0.005), aro(y1 + 0.02, 1, -0.12)], true, true, 0.9), COLOR);
  for (const s of [-1, 1]) {
    const pilar = (za: number, zb: number, g: number) => p.pon(tubo([[s * 0.825, y0 - 0.02, za], [s * 0.655, y1 - 0.06, zb]], [[g, 0.03], [g * 0.8, 0.03]], 6, 1), COLOR);
    pilar(c1 - 0.12, t1 - 0.06, 0.045);
    pilar(c0 + 0.1, t0 + 0.08, 0.09);
    pilar(-0.28, -0.3, 0.045);
    if (alta) pilar(-1.15, -1.1, 0.05);
    p.pon(bola(1, 10, 8), COLOR, [s * 0.98, 1.0 + sube, 0.72], [0, 0, 0], [0.1, 0.075, 0.06]);
    for (const z of [-0.5, 0.55]) p.pon(caja(0.03, 0.03, 0.17, 0.01), CROMO, [s * 0.905, 0.79 + sube, z]);
    for (const z of [-0.27, 0.78]) p.pon(caja(0.012, 0.52, 0.016), NEGRO, [s * 0.9, 0.63 + sube, z]);
    p.pon(caja(0.016, 0.02, 2.5), { c: "#33363b", r: 0.5 }, [s * 0.902, 0.46 + sube, -0.05]);
    // faros, calaveras y ruedas
    p.pon(bola(1, 12, 8), { c: "#fff3d6", emi: 2.4, r: 0.1 }, [s * 0.6, 0.62 + sube * 0.8, 2.05], [0, s * 0.35, 0], [0.18, 0.075, 0.06]);
    p.pon(caja(0.3, 0.13, 0.08, 0.03), { c: "#d4160f", emi: 11.1, r: 0.2 }, [s * 0.63, 0.77 + sube, -2.1], [0, s * 0.3, 0]);
    for (const z of [-1.34, 1.34]) { salpicadera(p, s * 0.872, z, 0.33); rueda(p, s * 0.82, z, 0.33 + sube * 0.3, 0.2); }
  }
  p.pon(caja(0.9, 0.13, 0.05, 0.02), NEGRO, [0, 0.45, 2.13]);
  p.pon(caja(0.42, 0.13, 0.03, 0.01), { c: "#e9e6dc", r: 0.5 }, [0, 0.56 + sube, -2.17]);
  p.pon(caja(1.5, 0.12, 0.08, 0.03), { c: "#2a2c31", r: 0.6 }, [0, 0.38, -2.12]);
  return p.junta();
}

/** Una caja de bus o de furgón con los cantos redondos. */
const furgon = (w: number, y0: number, y1: number, z0: number, z1: number, r = 0.16, k = 11): THREE.BufferGeometry =>
  piel(([[z0, 0.93], [z0 + r * 0.35, 0.985], [z0 + r, 1], [z1 - r, 1], [z1 - r * 0.35, 0.985], [z1, 0.93]] as const).map(([z, e]) => corte(z, (w / 2) * e, y0 + (1 - e), y1 - (1 - e) * 1.4, 28, k)), true, true, 0.6);

export function bus(): THREE.BufferGeometry {
  const p = new Pieza();
  const [L, W, H] = [11.5, 2.5, 3.05];
  p.pon(furgon(W, 0.34, H, -L / 2, L / 2, 0.34), { ...COLOR, ao: (_, y) => lerp(0.55, 1, suave(0.3, 0.8, y)) });
  p.pon(caja(W - 0.2, 0.3, L - 0.8), NEGRO, [0, 0.36, 0]);
  p.pon(caja(W + 0.03, 0.16, L - 0.9), { c: "#f6f1e2", r: 0.35 }, [0, 1.12, 0]);
  // los vidrios, de punta a punta, y sus parantes
  for (const s of [-1, 1]) {
    p.pon(caja(0.05, 1.0, L - 1.1, 0.02), { ...VIDRIO, emi: 1.3 }, [s * (W / 2 - 0.005), 1.95, 0.05]);
    for (let z = -4.6; z < 5; z += 1.55) p.pon(caja(0.07, 1.02, 0.07), { c: "#22262b", r: 0.5 }, [s * (W / 2), 1.95, z]);
    for (const z of [-3.5, 3.55]) { salpicadera(p, s * (W / 2 - 0.02), z, 0.48); rueda(p, s * (W / 2 - 0.12), z, 0.48, 0.26); }
    p.pon(caja(0.32, 0.16, 0.06, 0.03), { c: "#fff3d6", emi: 2.4, r: 0.1 }, [s * 0.85, 0.8, L / 2 - 0.02]);
    p.pon(caja(0.16, 0.42, 0.06, 0.03), { c: "#d4160f", emi: 11.1, r: 0.2 }, [s * 1.0, 1.0, -L / 2 + 0.01]);
    p.pon(tubo([[s * 1.15, 2.6, L / 2 - 0.1], [s * 1.38, 2.62, L / 2 + 0.16], [s * 1.42, 2.3, L / 2 + 0.2]], [[0.025, 0.025], [0.025, 0.025], [0.07, 0.12]], 6, 3), NEGRO);
  }
  for (const z of [4.55, 0.3]) for (const o of [-0.34, 0.34]) p.pon(caja(0.05, 2.1, 0.6, 0.03), VIDRIO, [W / 2 + 0.01, 1.55, z + o]);
  p.pon(caja(W - 0.34, 1.35, 0.06, 0.08), VIDRIO, [0, 1.95, L / 2 - 0.02]);
  p.pon(caja(W - 0.5, 0.26, 0.07, 0.03), { c: "#ffb52e", emi: 11.2, r: 0.4 }, [0, 2.78, L / 2 - 0.05]);
  p.pon(caja(W - 0.6, 0.75, 0.05, 0.05), VIDRIO, [0, 2.1, -L / 2 + 0.01]);
  p.pon(caja(W - 0.9, 0.5, 0.05), { c: "#2a2c31", r: 0.7 }, [0, 0.75, -L / 2 + 0.02]);
  for (const z of [-3, 1.6]) p.pon(placa(1.5, 2.1, 0.2, 0.15, 0.05), { c: "#eceae2", r: 0.5 }, [0, H - 0.04, z]);
  return p.junta();
}

export function camion(): THREE.BufferGeometry {
  const p = new Pieza();
  // la caja, blanca y con sus costillas, para que el color diga cuál es la cabina
  p.pon(caja(2.48, 2.7, 9.6, 0.06), { c: "#f4f2ea", r: 0.5, ao: (_, y) => lerp(0.75, 1, suave(1, 2, y)) }, [0, 2.45, -1.65]);
  for (const s of [-1, 1]) for (let z = -6.1; z < 3; z += 0.8) p.pon(caja(0.03, 2.5, 0.06), { c: "#dedbd0", r: 0.5 }, [s * 1.25, 2.45, z]);
  p.pon(caja(2.5, 0.24, 9.5), { c: "#ffffff", z: 1, r: 0.4 }, [0, 1.2, -1.65]);
  for (const x of [-0.6, 0.6]) p.pon(caja(1.1, 2.4, 0.04, 0.02), { c: "#e4e1d6", r: 0.5 }, [x, 2.45, -6.47]);
  p.pon(caja(0.9, 0.3, 12), NEGRO, [0, 0.85, -0.3]);
  p.pon(furgon(2.4, 0.55, 3.05, 3.55, 6.5, 0.3, 8), COLOR);
  p.pon(furgon(2.2, 2.9, 3.55, 3.5, 5.3, 0.5, 5), COLOR);
  p.pon(caja(2.1, 0.95, 0.06, 0.08), VIDRIO, [0, 2.3, 6.48], [-0.05, 0, 0]);
  p.pon(caja(1.7, 0.6, 0.06, 0.04), { c: "#24272c", r: 0.5 }, [0, 1.15, 6.5]);
  p.pon(caja(2.4, 0.3, 0.3, 0.06), { c: "#d9dcdf", r: 0.3, m: 0.6 }, [0, 0.66, 6.45]);
  for (const s of [-1, 1]) {
    p.pon(caja(0.05, 0.75, 1.05, 0.04), VIDRIO, [s * 1.2, 2.3, 5.45]);
    p.pon(caja(0.34, 0.18, 0.06, 0.03), { c: "#fff3d6", emi: 2.4, r: 0.1 }, [s * 0.95, 0.98, 6.5]);
    p.pon(caja(0.3, 0.14, 0.05, 0.02), { c: "#d4160f", emi: 11.1, r: 0.2 }, [s * 0.95, 1.05, -6.47]);
    p.pon(cilindro(0.3, 0.3, 1.1, 12), CROMO, [s * 0.95, 0.9, 2.5], [Math.PI / 2, 0, 0]);
    p.pon(tubo([[s * 1.2, 2.75, 6.2], [s * 1.5, 2.7, 6.35], [s * 1.52, 2.2, 6.35]], [[0.025, 0.025], [0.03, 0.03], [0.06, 0.12]], 6, 3), NEGRO);
    for (const z of [5.1, 2, -3.9, -5.1]) rueda(p, s * 1.06, z, 0.5, 0.3);
  }
  return p.junta();
}

/** Un edificio de `alto` metros: 0, de departamentos con balcones; 1, de oficinas, de vidrio; 2, escalonado. `bulto`, solo su forma. */
export function edificio(tipo: number, alto = 44, lejos = false, bulto = false): THREE.BufferGeometry {
  const p = new Pieza();
  const MURO: Pinta = { c: "#ffffff", z: 1, r: 0.85, ao: (_, y) => lerp(0.6, 1, suave(-1, 9, y)) };
  const cuerpos: [number, number, number, number][] = tipo === 2 ? [[15, 15, 0, 26], [11.5, 11.5, 26, 37], [7.5, 7.5, 37, 44]] : tipo === 1 ? [[14, 14, 0, 44]] : [[15, 12.5, 0, 41]];
  for (const q of cuerpos) for (const k of [2, 3]) q[k] *= alto / 44;
  for (const [w, d, a, b] of cuerpos) p.pon(caja(w, b - a, d, 0.12), MURO, [0, (a + b) / 2, 0]);
  if (bulto) return p.junta();
  const plana = (w: number, h: number, c: Pinta, x: number, y: number, z: number, lado: number, cuerpo: [number, number]) => {
    // `x`, a lo largo de la cara; `z`, cuánto sale de ella
    const [W, D] = cuerpo;
    const fuera = (lado % 2 ? W : D) / 2 + z;
    const a = (lado * Math.PI) / 2;
    p.pon(new THREE.PlaneGeometry(w, h), c, [Math.sin(a) * fuera + Math.cos(a) * x, y, Math.cos(a) * fuera - Math.sin(a) * x], [0, a, 0]);
  };
  // cada ventana con su número, del que sale si está encendida
  let num = 0;
  const ventana = (): Pinta => { num++; return { c: "#22313d", emi: 1 + ((num % 4) + 1) / 10 + ((num * 7) % 99) / 1000 + 0.0001, r: 0.1, m: 0.45 }; };
  for (const [w, d, a, b] of cuerpos) for (let lado = 0; lado < 4; lado++) {
    const largo = lado % 2 ? d : w;
    for (let y = a + (a ? 0.9 : 4.4); y < b - 2; y += 3.3) {
      if (tipo === 1) {
        // bandas de vidrio de lado a lado
        if (lejos) { plana(largo - 0.5, 2.2, ventana(), 0, y + 1.1, 0.05, lado, [w, d]); continue; }
        const n = 7;
        for (let i = 0; i < n; i++) plana(largo / n - 0.16, 2.3, ventana(), ((i + 0.5) / n - 0.5) * largo, y + 1.1, 0.06, lado, [w, d]);
        continue;
      }
      const n = Math.max(2, Math.round(largo / 2.5));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * largo * 0.96;
        plana(1.5, 1.75, ventana(), x, y + 1.1, 0.05, lado, [w, d]);
        if (!lejos) plana(1.7, 0.12, { c: "#f3ece0", r: 0.8 }, x, y + 0.16, 0.14, lado, [w, d]);
      }
      if (tipo === 0 && lado % 2 === 0 && !lejos) for (const x of [-w / 4, w / 4]) {
        const s = lado ? -1 : 1;
        p.pon(caja(5.2, 0.16, 1.3, 0.03), { c: "#ece4d6", r: 0.8 }, [x, y - 0.1, s * (d / 2 + 0.65)]);
        p.pon(caja(5.2, 0.85, 0.06, 0.02), { c: "#9fb6bf", r: 0.15, m: 0.3 }, [x, y + 0.45, s * (d / 2 + 1.27)]);
      } else if (tipo === 0 && lado === 0) for (const x of [-w / 4, w / 4]) p.pon(caja(5.2, 0.9, 1.3), { c: "#dfd8ca", r: 0.8 }, [x, y + 0.3, d / 2 + 0.65]);
    }
    if (!a) { // la planta baja, de tiendas
      plana(largo - 1, 2.9, { c: "#1e2a33", emi: 1.9, r: 0.1, m: 0.3 }, 0, 1.75, 0.06, lado, [w, d]);
      if (!lejos) for (let i = 0; i <= 5; i++) plana(0.28, 3, { c: "#e9e1d2", r: 0.8 }, (i / 5 - 0.5) * (largo - 1), 1.75, 0.1, lado, [w, d]);
    }
  }
  for (const [w, d, a, b] of cuerpos) {
    p.pon(caja(w + 0.4, 0.5, d + 0.4, 0.05), { c: "#efe7d9", r: 0.85 }, [0, b + 0.1, 0]);
    if (!a && !lejos) p.pon(caja(w + 1.6, 0.25, d + 1.6, 0.05), { c: "#ffffff", z: 2, r: 0.6 }, [0, 3.6, 0]);
  }
  const techo = cuerpos[cuerpos.length - 1][3];
  p.pon(caja(3.4, 2.6, 3, 0.05), { c: "#d8cfc0", r: 0.9 }, [tipo === 2 ? 0 : -2.5, techo + 1.5, 0]);
  if (tipo === 0) { p.pon(cilindro(1.2, 1.2, 2, 14), { c: "#3c4046", r: 0.8 }, [3.5, techo + 1.9, 1]); for (const x of [2.8, 4.2]) p.pon(cilindro(0.08, 0.08, 1, 5), NEGRO, [x, techo + 0.5, 1]); }
  if (tipo === 1) { p.pon(cilindro(0.16, 0.05, 7, 6), { c: "#cfd3d6", r: 0.4 }, [-2.5, techo + 5.5, 0]); p.pon(bola(0.22, 8, 6), { c: "#ff3b2e", emi: 13 }, [-2.5, techo + 9, 0]); }
  return p.junta();
}

/** Una moneda acostada, con su canto rayado y un relieve sin dibujo de nadie. */
export function moneda(): THREE.BufferGeometry {
  const p = new Pieza();
  const [R, h] = [1.15, 0.36];
  const M: Pinta = { c: "#ffffff", z: 1, r: 0.3, m: 0.45 };
  p.pon(cilindro(R * 0.99, R * 0.99, h * 0.72, 48), M, [0, h / 2, 0]);
  const canto = Array.from({ length: 96 }, (_, i) => { const a = (i / 96) * Math.PI * 2; const r = R * (i % 2 ? 1 : 0.975); return [Math.cos(a) * r, Math.sin(a) * r] as const; });
  p.pon(piel([0.03, h - 0.03].map((y) => canto.map(([x, z]) => [x, y, z] as P3)), true, false, 0.2), { ...M, ao: (_, y) => lerp(0.72, 1, suave(0, h, y)) });
  const aro = (r0: number, r1: number, y0: number, y1: number) => p.pon(new THREE.LatheGeometry([[r0, y0], [r0 + 0.02, y1], [r1 - 0.03, y1], [r1, y0]].map(([r, y]) => new THREE.Vector2(r, y)), 48), M);
  aro(R * 0.86, R * 0.995, h - 0.06, h);
  aro(R * 0.66, R * 0.71, h - 0.06, h - 0.02);
  const s = new THREE.Shape();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const r = R * (i % 2 ? 0.5 : 0.24); if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }), M, [0, h - 0.07, 0], [-Math.PI / 2, 0, 0]);
  return p.junta();
}

/** Un fajo de billetes con su faja de papel. */
export function billete(): THREE.BufferGeometry {
  const p = new Pieza();
  const [w, h, l] = [2.7, 0.5, 1.3];
  const B: Pinta = { c: "#ffffff", z: 1, r: 0.85 };
  for (let i = 0; i < 9; i++) p.pon(caja(w - (i % 3) * 0.018, h / 9 - 0.008, l - ((i * 2) % 3) * 0.018, 0.004), { ...B, ao: () => (i === 8 ? 1 : 0.78 + 0.16 * (i % 2)) }, [(i % 2) * 0.012, (i + 0.5) * (h / 9), ((i * 2) % 3) * 0.008]);
  const capa = (a: number, b: number, c: string, y: number, x = 0) => p.pon(new THREE.PlaneGeometry(a, b), { c, r: 0.85 }, [x, h + y, 0], [-Math.PI / 2, 0, 0]);
  capa(w - 0.16, l - 0.16, "#f4efdc", 0.004);
  p.pon(new THREE.PlaneGeometry(w - 0.24, l - 0.24), { ...B, ao: () => 0.82 }, [0, h + 0.008, 0], [-Math.PI / 2, 0, 0]);
  for (const x of [-0.92, 0.92]) p.pon(new THREE.CircleGeometry(0.2, 20), { c: "#f4efdc", r: 0.85 }, [x, h + 0.012, 0], [-Math.PI / 2, 0, 0]);
  p.pon(caja(0.62, h + 0.03, l + 0.03, 0.01), { c: "#fbf7ea", r: 0.7 }, [0, h / 2 + 0.005, 0]);
  p.pon(caja(0.16, h + 0.036, l + 0.036, 0.01), { c: "#ffffff", z: 2, r: 0.7 }, [0, h / 2 + 0.005, 0]);
  return p.junta();
}

/** Un teléfono de pie en su base, con la pantalla prendida. */
export function telefono(): THREE.BufferGeometry {
  const p = new Pieza();
  const [w, h] = [1.62, 3.3];
  const gira: P3 = [Math.PI / 2 - 0.12, 0, 0];
  const pon = (a: number, b: number, e: number, r: number, c: Pinta, x: number, y: number, z: number) => {
    const g = placa(a, b, e, r, Math.min(0.03, e / 3), 6);
    p.pon(g, c, [x, 0.16 + h / 2 + y * Math.cos(0.12) + z * Math.sin(0.12) * 0, z - y * Math.sin(0.12) - 0.04], gira);
  };
  pon(w, h, 0.17, 0.24, { c: "#ffffff", z: 1, r: 0.3, m: 0.3 }, 0, 0, 0);
  pon(w - 0.1, h - 0.1, 0.03, 0.2, { c: "#0c0e12", r: 0.12 }, 0, 0, 0.16);
  pon(w - 0.2, h - 0.24, 0.012, 0.13, { c: "#ffffff", z: 2, r: 0.3, emi: 10.5 }, 0, 0, 0.19);
  // una app cualquiera: el saludo, una tarjeta y sus botones
  pon(0.8, 0.13, 0.01, 0.06, { c: "#ffffff", r: 0.4, emi: 10.5 }, -0.22, 1.18, 0.202);
  pon(1.22, 0.82, 0.01, 0.12, { c: "#ffffff", r: 0.4, emi: 10.5 }, 0, 0.56, 0.202);
  for (let i = 0; i < 6; i++) pon(0.33, 0.33, 0.01, 0.1, { c: "#ffffff", r: 0.4, emi: 10.35 }, -0.44 + (i % 3) * 0.44, -0.22 - Math.floor(i / 3) * 0.46, 0.202);
  pon(1.22, 0.24, 0.01, 0.1, { c: "#ffffff", r: 0.4, emi: 10.35 }, 0, -1.24, 0.202);
  pon(0.34, 0.07, 0.012, 0.03, { c: "#0c0e12", r: 0.2 }, 0, 1.43, 0.203);
  p.pon(placa(1.3, 1, 0.14, 0.3, 0.04, 6), { c: "#e8e4da", r: 0.5 }, [0, 0, -0.05]);
  p.pon(caja(0.9, 0.3, 0.3, 0.06), { c: "#e8e4da", r: 0.5 }, [0, 0.2, 0.02]);
  return p.junta();
}

/** Un foco encendido, de pie sobre su rosca. */
/** El vidrio de un foco, de 0.72 a 2.13 de alto. */
export const AMPOLLA = [[0.3, 0.72], [0.34, 0.84], [0.44, 1.02], [0.58, 1.24], [0.64, 1.46], [0.61, 1.7], [0.48, 1.93], [0.27, 2.08], [0.001, 2.13]];
export const ampolla = (n = 22, lados = 26) => new THREE.LatheGeometry(new THREE.SplineCurve(AMPOLLA.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n), lados);
export function foco(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(ampolla(), { c: "#ffab2e", emi: 21.7, r: 0.12, ao: (_, y) => lerp(0.75, 1.1, suave(0.7, 1.6, y)) });
  for (let i = 0; i < 5; i++) p.pon(new THREE.TorusGeometry(0.3 - i * 0.006, 0.05, 6, 22), CROMO, [0, 0.66 - i * 0.1, 0], [Math.PI / 2 + 0.06, 0, 0]);
  p.pon(cilindro(0.28, 0.3, 0.52, 20), CROMO, [0, 0.46, 0]);
  p.pon(cilindro(0.12, 0.26, 0.14, 16), { c: "#1f2024", r: 0.5 }, [0, 0.16, 0]);
  p.pon(cilindro(0.5, 0.42, 0.12, 22), { c: "#ffffff", z: 1, r: 0.5 }, [0, 0.06, 0]);
  return p.junta();
}

export function refrigerador(): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#ffffff", z: 1, r: 0.28, m: 0.15 };
  p.pon(caja(0.84, 1.8, 0.7, 0.03), { ...C, ao: () => 0.85 }, [0, 0.98, -0.04]);
  p.pon(caja(0.82, 1.16, 0.08, 0.03), C, [0, 0.69, 0.35]);
  p.pon(caja(0.82, 0.58, 0.08, 0.03), C, [0, 1.58, 0.35]);
  p.pon(caja(0.78, 0.02, 0.06), NEGRO, [0, 1.28, 0.33]);
  for (const [y, h] of [[0.95, 0.5], [1.5, 0.3]]) { p.pon(cilindro(0.018, 0.018, h, 8), CROMO, [-0.32, y, 0.44]); for (const e of [-1, 1]) p.pon(caja(0.03, 0.03, 0.06), CROMO, [-0.32, y + e * (h / 2 - 0.03), 0.41]); }
  p.pon(caja(0.2, 0.1, 0.02, 0.01), { c: "#17323c", emi: 1.6, r: 0.1 }, [0.1, 1.66, 0.395]);
  for (const x of [-0.34, 0.34]) for (const z of [-0.3, 0.26]) p.pon(cilindro(0.03, 0.03, 0.1, 6), NEGRO, [x, 0.05, z]);
  return p.junta();
}

/** Una torre de celular de 30 m. */
export function antena(): THREE.BufferGeometry {
  const p = new Pieza();
  const H = 27;
  const ancho = (y: number) => lerp(1.9, 0.5, y / H);
  for (let k = 0; k < 9; k++) {
    const [a, b] = [k * 3, (k + 1) * 3];
    const c: Pinta = { c: k % 2 ? "#f4f1ea" : "#d9472b", r: 0.55 };
    const [A, B] = [ancho(a), ancho(b)];
    const E: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    E.forEach(([x, z], i) => {
      const [u, v] = E[(i + 1) % 4];
      const barra = (m: P3, n: P3, g: number) => p.pon(tubo([m, n], [[g, g], [g, g]], 5, 1, false), c);
      barra([x * A, a, z * A], [x * B, b, z * B], 0.1);
      barra([x * A, a, z * A], [u * B, b, v * B], 0.045);
      barra([u * A, a, v * A], [x * B, b, z * B], 0.045);
      barra([x * B, b, z * B], [u * B, b, v * B], 0.045);
    });
  }
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; for (const [y, r] of [[25.4, 1.5], [21.5, 1.6]]) { p.pon(caja(0.36, 2.3, 0.18, 0.05), { c: "#f4f1ea", r: 0.5 }, [Math.cos(a) * r, y, Math.sin(a) * r], [0, Math.PI / 2 - a, 0]); } }
  for (const y of [25.4, 21.5]) for (const e of [-0.7, 0.7]) p.pon(new THREE.TorusGeometry(1.4, 0.05, 5, 24), { c: "#8d9196", r: 0.5 }, [0, y + e, 0], [Math.PI / 2, 0, 0]);
  for (const [y, a] of [[17.5, 0.4], [15, 2.6]]) p.pon(new THREE.SphereGeometry(0.85, 18, 8, 0, Math.PI * 2, 0, 1.1), { c: "#f7f5ee", r: 0.4 }, [Math.sin(a) * (ancho(y) + 0.9), y, Math.cos(a) * (ancho(y) + 0.9)], [Math.PI / 2, 0, -a]);
  p.pon(cilindro(0.07, 0.03, 3.4, 6), { c: "#f4f1ea", r: 0.5 }, [0, H + 1.6, 0]);
  p.pon(bola(0.2, 10, 8), { c: "#ff3b2e", emi: 13 }, [0, H + 3.3, 0]);
  p.pon(caja(5.2, 0.3, 5.2, 0.05), { c: "#cbc4b6", r: 0.95 }, [0, 0.1, 0]);
  p.pon(caja(1.6, 2, 1.1, 0.05), { c: "#e6e3da", r: 0.6 }, [1.2, 1.2, 1.7]);
  return p.junta();
}

/** Un farol de calle, alto. */
export function luminaria(): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#3a4048", r: 0.5, m: 0.4 };
  p.pon(cilindro(0.2, 0.15, 0.8, 10), C, [0, 0.4, 0]);
  p.pon(tubo([[0, 0.6, 0], [0, 6.4, 0], [0.5, 7.4, 0], [2.2, 7.7, 0]], [[0.09, 0.09], [0.07, 0.07], [0.06, 0.06], [0.05, 0.05]], 8, 4), C);
  p.pon(caja(0.9, 0.12, 0.3, 0.04), C, [2.5, 7.72, 0]);
  p.pon(caja(0.75, 0.05, 0.24, 0.02), { c: "#ffd9a0", emi: 14, r: 0.3 }, [2.5, 7.64, 0]);
  return p.junta();
}
/** Un tramo de cerca de madera, de 4 m. */
export function cerca(): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#a88a66", r: 0.95 };
  p.pon(caja(0.16, 1.4, 0.16, 0.03), C, [0, 0.6, 0]);
  for (const y of [0.55, 1.05]) p.pon(caja(0.07, 0.13, 4, 0.02), { ...C, ao: () => 1.12 }, [0.06, y, 2]);
  return p.junta();
}
/** Una paca de heno. */
export function paca(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.75, 0.75, 1.3, 22), { c: "#d9b661", r: 1, ao: (x, y) => 0.82 + 0.25 * Math.sin(Math.atan2(y, x) * 11) }, [0, 0.72, 0], [0, 0, Math.PI / 2]);
  return p.junta();
}

/** Un molino de los que dan luz, de los chicos: la torre, y aparte sus aspas, que giran. El eje está en `EJE_MOLINO`. */
export const EJE_MOLINO: P3 = [0, 23.5, 1.7];
export function molino(): THREE.BufferGeometry {
  const p = new Pieza();
  const c: Pinta = { c: "#f4f3ee", r: 0.4 };
  p.pon(cilindro(0.85, 0.42, 23, 18), c, [0, 11.5, 0]);
  p.pon(cilindro(1.9, 1.9, 0.3, 18), { c: "#c9c3b4", r: 0.95 }, [0, 0.15, 0]);
  p.pon(caja(0.7, 1.5, 0.08, 0.03), { c: "#5b6570", r: 0.6 }, [0, 1.1, 0.84]);
  p.pon(caja(1.3, 1.3, 3.1, 0.4), c, [0, 23.5, -0.3]);
  p.pon(bola(0.13, 8, 6), { c: "#ff3b2a", emi: 12 }, [0, 24.3, -1.3]);
  return p.junta();
}
export function aspas(): THREE.BufferGeometry {
  const p = new Pieza();
  const c: Pinta = { c: "#fbfaf6", r: 0.35 };
  p.pon(bola(0.62, 14, 10), c, [0, 0, 0.1], [0, 0, 0], [1, 1, 1.25]);
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    const [s, q] = [Math.sin(a), Math.cos(a)];
    const punto = (x: number, y: number, z: number): P3 => [x * q - y * s, x * s + y * q, z];
    // De la raíz redonda a la punta fina, algo torcida, como las de verdad.
    const aro = (y: number, ancho: number, grueso: number, tuerce: number): P3[] => Array.from({ length: 9 }, (_, i) => {
      const u = (i / 8) * Math.PI * 2;
      const [x, z] = [Math.cos(u) * ancho * 0.5 + ancho * 0.18, Math.sin(u) * grueso * 0.5];
      return punto(x * Math.cos(tuerce) - z * Math.sin(tuerce), y, x * Math.sin(tuerce) + z * Math.cos(tuerce) + 0.15);
    });
    p.pon(piel([aro(0.3, 0.42, 0.42, 0), aro(1.3, 0.6, 0.36, 0.3), aro(2.6, 1.12, 0.28, 0.28), aro(5, 0.86, 0.18, 0.16), aro(7.6, 0.56, 0.11, 0.07), aro(9.3, 0.2, 0.05, 0)], false, true), c);
  }
  return p.junta();
}
