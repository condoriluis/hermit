/** Las piezas del puente colgante y lo que se ve con él, hechas aquí: sin marcas ni el diseño de ninguno. En metros. */
import * as THREE from "three";
import { azar, fbm, lerp, ruido, suave } from "../mundo/cuentas.ts";
import { bola, caja, cilindro, piel, Pieza, placa, tubo, type P3, type Pinta } from "../mundo/motor.ts";
import { ACERO, ASFALTO, CLARO, CONCRETO, METAL, viga } from "./piezas.ts";

/** Un tramo del camino, de `l` metros: el asfalto con sus rayas, las banquetas y los barandales. `medio`: la mitad de su ancho. */
export function camino(medio: number, l: number, cerca: boolean): THREE.BufferGeometry {
  const p = new Pieza();
  const calle = medio > 9 ? medio - 3.6 : medio - 1.6;
  const L = l + 0.06;
  p.pon(new THREE.BoxGeometry(calle * 2, 0.5, L), ASFALTO, [0, -0.25, 0]);
  for (const s of [-1, 1]) {
    p.pon(new THREE.BoxGeometry(medio - calle, 0.72, L), { c: "#b7b1a5", r: 0.9 }, [(s * (calle + medio)) / 2, -0.14, 0]);
    p.pon(new THREE.BoxGeometry(0.22, 0.26, L), CLARO, [s * (calle + 0.1), 0.12, 0]);
    p.pon(new THREE.BoxGeometry(0.3, 1, L), ACERO, [s * (medio - 0.1), -0.25, 0]);
    // los barandales
    for (const y of cerca ? [0.5, 0.78, 1.06, 1.36] : [0.7, 1.36]) p.pon(new THREE.BoxGeometry(y > 1.3 ? 0.13 : 0.06, y > 1.3 ? 0.12 : 0.06, L), ACERO, [s * (medio - 0.35), y, 0]);
    for (let z = -l / 2 + 1; z < l / 2; z += 2) p.pon(new THREE.BoxGeometry(0.12, 1.2, 0.12), ACERO, [s * (medio - 0.35), 0.78, z]);
    p.pon(new THREE.BoxGeometry(0.14, 0.02, L), CLARO, [s * (calle - 0.35), 0.012, 0]);
    if (calle > 7) p.pon(new THREE.BoxGeometry(0.16, 0.02, 3.4), CLARO, [s * 4.5, 0.012, 0]);
    p.pon(new THREE.BoxGeometry(0.13, 0.02, L), { c: "#f2b72a", r: 0.8 }, [s * 0.16, 0.012, 0]);
  }
  return p.junta();
}
/** La armadura que va debajo: dos paredes de triángulos y una cama de cruces. */
export function armadura(medio: number, l: number, alto = 6.8): THREE.BufferGeometry {
  const p = new Pieza();
  const [a, b, x] = [-0.75, -alto, medio - 0.55];
  for (const s of [-1, 1]) {
    viga(p, [s * x, a, -l / 2], [s * x, a, l / 2], 0.6, 0.7);
    viga(p, [s * x, b, -l / 2], [s * x, b, l / 2], 0.6, 0.7);
    viga(p, [s * x, a, -l / 2], [s * x, b, -l / 2], 0.45, 0.45);
    viga(p, [s * x, a, 0], [s * x, b, 0], 0.34, 0.34);
    viga(p, [s * x, b, -l / 2], [s * x, a, 0], 0.42, 0.42);
    viga(p, [s * x, a, 0], [s * x, b, l / 2], 0.42, 0.42);
  }
  for (const z of [-l / 2, 0]) { viga(p, [-x, a - 0.1, z], [x, a - 0.1, z], 0.34, 0.9); viga(p, [-x, b, z], [x, b, z], 0.34, 0.5); }
  viga(p, [-x, b, -l / 2], [x, b, l / 2], 0.3, 0.3);
  viga(p, [x, b, -l / 2], [-x, b, l / 2], 0.3, 0.3);
  for (const s of [-6, -2, 2, 6]) if (Math.abs(s) < x) viga(p, [s, -0.7, -l / 2], [s, -0.7, l / 2], 0.28, 0.5);
  return p.junta();
}
/** Dos placas lisas en vez de armadura: así eran las del puente de 1940. */
export function placas(medio: number, l: number): THREE.BufferGeometry {
  const p = new Pieza();
  for (const s of [-1, 1]) {
    p.pon(new THREE.BoxGeometry(0.16, 2.4, l + 0.05), ACERO, [s * (medio - 0.1), -0.6, 0]);
    for (const y of [-1.8, 0.6]) p.pon(new THREE.BoxGeometry(0.6, 0.14, l + 0.05), ACERO, [s * (medio - 0.1), y, 0]);
    for (const z of [-l / 4, l / 4]) p.pon(new THREE.BoxGeometry(0.4, 2.3, 0.12), ACERO, [s * (medio + 0.05), -0.6, z]);
  }
  for (const z of [-l / 4, l / 4]) viga(p, [-medio, -1.3, z], [medio, -1.3, z], 0.3, 0.8);
  return p.junta();
}
/** El camino cortado, visto de frente: la cara del corte va en claro para que se lea. */
export function corte(medio: number, alto = 6.8): THREE.BufferGeometry {
  const p = new Pieza();
  const C: Pinta = { c: "#ffd15c", r: 0.55, emi: 10.5 };
  const x = medio - 0.55;
  p.pon(new THREE.BoxGeometry(medio * 2, 0.62, 0.22), C, [0, -0.25, 0]);
  for (const s of [-1, 1]) {
    for (const y of [-0.85, -alto]) p.pon(new THREE.BoxGeometry(0.95, 0.95, 0.26), C, [s * x, y, 0]);
    viga(p, [s * x, -0.8, 0], [s * x, -alto, 0], 0.5, 0.24, C);
    viga(p, [s * x, -alto, 0], [0, -1, 0], 0.42, 0.24, C);
  }
  viga(p, [-x, -alto, 0], [x, -alto, 0], 0.24, 0.55, C);
  return p.junta();
}

/** Una torre: dos patas que se cierran hacia arriba, tres arcos y una cruz bajo el camino. `medio`: el del puente. */
export function torre(medio: number, cima: number, y: number): THREE.BufferGeometry {
  const p = new Pieza();
  const pie = 6;
  const X = (h: number) => lerp(medio + 4.4, medio, suave(pie, cima, h) * 0.5 + 0.5 * ((h - pie) / (cima - pie)));
  const W = (h: number) => lerp(2.7, 1.75, (h - pie) / (cima - pie));
  const D = (h: number) => lerp(4.1, 2.5, (h - pie) / (cima - pie));
  for (const s of [-1, 1]) {
    // las patas, con las esquinas metidas: la luz les dibuja el canto
    const an: P3[][] = [];
    for (let i = 0; i <= 14; i++) {
      const h = lerp(pie, cima - 2, i / 14);
      const [a, b, c, k] = [X(h) * s, W(h), D(h), 0.62];
      an.push(([[-b + k, -c], [b - k, -c], [b - k, -c + k], [b, -c + k], [b, c - k], [b - k, c - k], [b - k, c], [-b + k, c], [-b + k, c - k], [-b, c - k], [-b, -c + k], [-b + k, -c + k]] as [number, number][]).map(([u, v]) => [a + u, h, v] as P3));
    }
    p.pon(piel(an, true, true, 0.4), { ...ACERO, ao: (_, yy) => lerp(0.72, 1, suave(pie, pie + 26, yy)) });
    for (let h = pie + 9; h < cima - 4; h += 9) p.pon(new THREE.BoxGeometry(W(h) * 2 + 0.16, 0.34, D(h) * 2 + 0.16), ACERO, [X(h) * s, h, 0]);
    p.pon(caja(W(cima) * 2 + 1.5, 1.6, D(cima) * 2 + 1.6, 0.25), ACERO, [X(cima) * s, cima - 1.6, 0]);
    // la silla por donde pasa el cable
    p.pon(caja(1.9, 1.1, 5.4, 0.2), METAL, [medio * s, cima - 0.9, 0]);
    for (const q of [-0.72, 0.72]) p.pon(caja(0.32, 1.5, 4.4, 0.1), METAL, [medio * s + q, cima - 0.2, 0]);
    // el pilar en el agua
    p.pon(placa(13, 17, 11, 3.5, 0.4, 8), CONCRETO, [(medio + 4.4) * s, -5, 0]);
    p.pon(placa(14.6, 18.6, 1.2, 4, 0.3, 8), { c: "#ded7c8", r: 0.95 }, [(medio + 4.4) * s, 4.6, 0]);
    p.pon(cilindro(0.12, 0.1, 3, 8), ACERO, [medio * s, cima + 1.8, 0]);
    p.pon(bola(0.42, 14, 10), { c: "#ff5a3c", emi: 12.4, r: 0.3 }, [medio * s, cima + 3.4, 0]);
  }
  // los travesaños, en arco por debajo
  const travesano = (h: number, alto: number, hondo: number) => {
    const x = X(h) - W(h) + 0.4;
    const s = new THREE.Shape();
    s.moveTo(-x, alto / 2); s.lineTo(x, alto / 2); s.lineTo(x, -alto / 2 - 3); s.quadraticCurveTo(x * 0.72, -alto / 2, 0, -alto / 2); s.quadraticCurveTo(-x * 0.72, -alto / 2, -x, -alto / 2 - 3); s.lineTo(-x, alto / 2);
    p.pon(new THREE.ExtrudeGeometry(s, { depth: hondo, bevelEnabled: true, bevelSize: 0.16, bevelThickness: 0.16, bevelSegments: 1, curveSegments: 16 }).translate(0, 0, -hondo / 2), ACERO, [0, h, 0]);
  };
  travesano(cima - 7, 7, 3.6); travesano(lerp(y, cima, 0.55), 5, 4); travesano(y - 11.5, 4, 4.6);
  const [h0, h1] = [pie + 3, y - 13.5];
  for (const s of [-1, 1]) viga(p, [s * (X(h0) - 1), h0, 0], [-s * (X(h1) - 1), h1, 0], 1.7, 2.2);
  return p.junta();
}

/** La abrazadera del cable, con sus tornillos; el cable va a lo largo de y, y los tirantes cuelgan hacia −z. */
export function abrazadera(r: number): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(r * 1.16, r * 1.16, 1.5, 28), ACERO);
  for (const y of [-0.72, 0.72]) p.pon(cilindro(r * 1.26, r * 1.26, 0.14, 28), ACERO, [0, y, 0]);
  for (const s of [-1, 1]) {
    p.pon(caja(0.24, 1.36, 0.3, 0.05), ACERO, [s * r * 1.22, 0, 0]);
    for (const y of [-0.45, -0.15, 0.15, 0.45]) p.pon(cilindro(0.055, 0.055, 0.46, 8), METAL, [s * r * 1.24, y, 0], [Math.PI / 2, 0, 0]);
    p.pon(new THREE.TorusGeometry(r * 1.2, 0.075, 8, 26, Math.PI), METAL, [0, s * 0.3, 0], [-Math.PI / 2, 0, 0]);
  }
  return p.junta();
}
/** Donde el tirante se agarra del camino: el vaso que lo muerde, la horquilla y el perno. */
export function agarre(): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.2, 0.13, 0.7, 20), METAL, [0, 1.5, 0]);
  p.pon(cilindro(0.22, 0.22, 0.12, 20), METAL, [0, 1.15, 0]);
  for (const s of [-1, 1]) p.pon(caja(0.1, 0.95, 0.44, 0.04), METAL, [s * 0.17, 0.72, 0]);
  p.pon(cilindro(0.11, 0.11, 0.62, 16), { c: "#e9eef2", r: 0.2, m: 0.95 }, [0, 0.45, 0], [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) p.pon(cilindro(0.17, 0.17, 0.07, 6), METAL, [s * 0.3, 0.45, 0], [0, 0, Math.PI / 2]);
  p.pon(caja(0.2, 1, 0.9, 0.05), ACERO, [0, 0.15, 0]);
  p.pon(caja(0.9, 0.14, 1.3, 0.04), ACERO, [0, -0.3, 0]);
  return p.junta();
}

/** La peana de un auto sin techo: quien va dentro se ve. Mira a +z. */
export function descapotable(base: THREE.BufferGeometry): THREE.BufferGeometry {
  // De la carrocería de un auto se queda lo que va por debajo de las ventanas.
  const g = base.clone();
  const [at, ix] = [g.attributes.position, g.index!];
  const quedan: number[] = [];
  for (let i = 0; i < ix.count; i += 3) { const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; if (t.every((k) => at.getY(k) < 1.0 && !(at.getY(k) > 0.86 && Math.abs(at.getX(k)) > 0.6 && Math.abs(at.getX(k)) < 0.845 && at.getZ(k) < 1.2 && at.getZ(k) > -1.7))) quedan.push(...t); }
  g.setIndex(quedan);
  const p = new Pieza();
  p.partes.push(g);
  const C: Pinta = { c: "#ffffff", z: 1, r: 0.3, m: 0.1 };
  const CUERO: Pinta = { c: "#f1dfbd", r: 0.7 };
  const NEGRO: Pinta = { c: "#1b1d22", r: 0.6 };
  p.pon(placa(1.52, 2.35, 0.05, 0.26, 0.02, 6), { c: "#2a2225", r: 0.9 }, [0, 0.945, -0.5]);
  // el borde de la cabina, los asientos y el tablero
  p.pon(tubo([[-0.77, 0.97, 0.62], [-0.8, 0.98, -0.5], [-0.72, 0.99, -1.62], [0, 1, -1.72], [0.72, 0.99, -1.62], [0.8, 0.98, -0.5], [0.77, 0.97, 0.62]], Array(7).fill([0.055, 0.045]), 10, 6), C);
  for (const s of [-1, 1]) { p.pon(caja(0.6, 0.62, 0.2, 0.09), CUERO, [s * 0.4, 1.17, -0.62], [-0.16, 0, 0]); p.pon(caja(0.34, 0.2, 0.14, 0.06), CUERO, [s * 0.4, 1.55, -0.68], [-0.16, 0, 0]); }
  p.pon(caja(1.3, 0.5, 0.2, 0.09), CUERO, [0, 1.08, -1.45], [-0.14, 0, 0]);
  p.pon(caja(1.5, 0.2, 0.4, 0.07), NEGRO, [0, 1.0, 0.6]);
  for (const x of [0.3, 0.5]) p.pon(cilindro(0.075, 0.075, 0.03, 20), { c: "#f4f1e8", r: 0.3, emi: 10.3 }, [x, 1.08, 0.4], [Math.PI / 2 - 0.5, 0, 0]);
  p.pon(new THREE.TorusGeometry(0.19, 0.022, 10, 34), NEGRO, [0.4, 1.06, 0.26], [-0.45, 0, 0]);
  p.pon(cilindro(0.03, 0.03, 0.3, 10), NEGRO, [0.4, 1.01, 0.4], [Math.PI / 2 - 0.45, 0, 0]);
  p.pon(caja(0.34, 0.05, 0.03, 0.01), NEGRO, [0.4, 1.06, 0.265], [-0.45, 0, 0]);
  // el marco del parabrisas, con su espejo
  p.pon(tubo([[-0.78, 0.95, 0.9], [-0.72, 1.27, 0.66], [-0.55, 1.34, 0.62], [0.55, 1.34, 0.62], [0.72, 1.27, 0.66], [0.78, 0.95, 0.9]], Array(6).fill([0.032, 0.032]), 10, 5), C);
  p.pon(caja(0.3, 0.09, 0.03, 0.03), NEGRO, [0, 1.3, 0.59]);
  return p.junta();
}

/** La hamaca, colgada entre (0,0,−l/2) y (0,0,l/2): franjas de tela y las cuerdas de las puntas. */
export function hamaca(l: number, cae: number): THREE.BufferGeometry {
  const p = new Pieza();
  const [n, m] = [26, 14];
  const punto = (u: number, v: number): P3 => { const z = lerp(-l * 0.33, l * 0.33, u); const w = 0.62 * Math.sin(Math.PI * lerp(0.13, 0.87, u)) ** 0.6; const a = v * 1.15; return [Math.sin(a) * w, -cae * (1 - (z / (l / 2)) ** 2) + (1 - Math.cos(a)) * w * 0.8, z]; };
  const COL = ["#e8452b", "#ffc63a", "#f5f1e6", "#1f9a8a", "#f5f1e6", "#ffc63a", "#e8452b"];
  for (let k = 0; k < m; k++) { const an: P3[][] = []; for (let i = 0; i <= n; i++) an.push([punto(i / n, (k / m) * 2 - 1), punto(i / n, ((k + 1) / m) * 2 - 1)]); p.pon(piel(an, false, false), { c: COL[Math.floor(k / 2) % 7], r: 0.95 }); }
  for (const s of [0, 1]) for (let k = 0; k <= 8; k++) viga(p, punto(s, (k / 8) * 2 - 1), [0, 0, (s ? 1 : -1) * (l / 2)], 0.018, 0.018, { c: "#efe3c8", r: 0.9 });
  return p.junta();
}

/** Una hoja de palma, que sale del origen hacia +z y cae. */
export function hoja(): THREE.BufferGeometry {
  const p = new Pieza();
  const an: P3[][] = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14; const w = 0.5 * Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.07)) ** 0.7 * (i % 2 ? 1 : 0.55); const y = 0.7 * t - 1.5 * t * t; an.push([[-w, y - w * 0.55, 3.3 * t], [0, y, 3.3 * t], [w, y - w * 0.55, 3.3 * t]]); }
  p.pon(piel(an, false, false), { c: "#ffffff", z: 1, r: 0.7, ao: (_, __, z) => lerp(0.75, 1.1, z / 3.3) });
  return p.junta();
}
/** Un tramo de tronco de palma, de un metro. */
export const tronco = () => new Pieza().pon(cilindro(0.21, 0.19, 1.04, 14), { c: "#9a7b58", r: 0.95 }).pon(cilindro(0.235, 0.2, 0.16, 14), { c: "#7d6245", r: 0.95 }, [0, 0.42, 0]).pon(cilindro(0.235, 0.2, 0.16, 14), { c: "#7d6245", r: 0.95 }, [0, -0.08, 0]).junta();
/** La corteza: surcos hondos que suben torcidos, con nudos. `radio`, el del tronco a cada altura; `filo`, cuánto sube o baja la orilla de arriba. */
function corteza(y0: number, y1: number, radio: (y: number) => number, eje: (y: number) => [number, number], filo?: (a: number) => number, filoAbajo?: (a: number) => number): { geo: THREE.BufferGeometry; surco: (x: number, y: number, z: number) => number } {
  const [N, H] = [96, 54];
  const hondo = (a: number, y: number) => {
    const g = a + 0.18 * Math.sin(y * 1.3) + 0.1 * y;
    const raya = Math.abs(Math.sin(g * 8.5 + 1.6 * fbm(Math.cos(a) * 2 + 4, y * 0.9 + Math.sin(a) * 2, 3) * 3));
    const corta = suave(0.52, 0.66, ruido(Math.cos(a) * 5 + 9, y * 3.4 + Math.sin(a) * 5));
    return raya ** 0.55 * (1 - 0.55 * corta);
  };
  const an: P3[][] = [];
  for (let i = 0; i <= H; i++) {
    const u = i / H;
    an.push([...Array(N).keys()].map((q) => {
      const a = (q / N) * Math.PI * 2;
      const y = lerp(y0, y1, u) + (filo ? filo(a) * suave(0.72, 1, u) : 0) + (filoAbajo ? filoAbajo(a) * suave(0.28, 0, u) : 0);
      const r = radio(y) * (0.86 + 0.2 * hondo(a, y));
      const [x, z] = eje(y);
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r] as P3;
    }));
  }
  return { geo: piel(an, true, false), surco: (x, y, z) => { const [ex, ez] = eje(y); return lerp(0.34, 1.16, hondo(Math.atan2(z - ez, x - ex), y)); } };
}
/** La orilla de una madera que se arranca: picos desiguales, más altos de un lado. */
const pico = (a: number) => 0.34 * ruido(Math.cos(a) * 3.1 + 2, Math.sin(a) * 3.1 + 6) + 0.3 * Math.abs(Math.sin(a * 6.5 + 2 * Math.sin(a * 3))) ** 2 + 0.24 * Math.cos(a - 2.6);
/** Un árbol seco, de donde se quiebra hacia arriba (`arriba`) o lo que queda en pie. La madera viva se ve clara en la rotura. */
export function seco(arriba: boolean): THREE.BufferGeometry {
  const p = new Pieza();
  const pinta = (ao: Pinta["ao"]): Pinta => ({ c: "#8a715a", r: 0.97, ao });
  const C = pinta((x, y, z) => 0.62 + 0.5 * azar(Math.round(Math.atan2(z, x) * 7) + Math.round(y * 9), 3));
  const madera = (y: number, s: number) => {
    for (let k = 0; k < 46; k++) {
      const a = k * 2.4; const r = 0.265 * Math.sqrt((k + 0.5) / 46); const l = 0.16 + 0.62 * azar(k, 8) ** 1.6 + 0.16 * Math.cos(a - 2.6);
      p.pon(new THREE.ConeGeometry(0.034 + 0.03 * azar(k, 5), l * 1.25, 4), { c: ["#f0cf98", "#dcae72", "#c98f55"][k % 3], r: 0.88 }, [Math.cos(a) * r, y + s * l * 0.42, Math.sin(a) * r], [(s > 0 ? 0 : Math.PI) + 0.16 * (azar(k, 6) - 0.5), k, 0.2 * (azar(k, 7) - 0.5)], [1.2, 1, 0.55]);
    }
    p.pon(cilindro(0.27, 0.27, 0.3, 20), { c: "#b57f4b", r: 0.95 }, [0, y - s * 0.16, 0]);
  };
  if (!arriba) {
    const t = corteza(-0.8, 3, (y) => lerp(0.33, 0.47, suave(3, 0.2, y)) + 0.34 * suave(0.7, -0.5, y), (y) => [0.04 * Math.sin(y), 0], (a) => pico(a) - 0.1);
    p.pon(t.geo, pinta(t.surco));
    // las raíces, que se agarran del suelo
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.3; const l = 1 + 0.7 * azar(k, 2); p.pon(tubo([[Math.cos(a) * 0.3, 0.5, Math.sin(a) * 0.3], [Math.cos(a) * 0.62, 0.16, Math.sin(a) * 0.62], [Math.cos(a + 0.2) * l, -0.12, Math.sin(a + 0.2) * l]], [[0.17, 0.17], [0.12, 0.13], [0.03, 0.03]], 9, 5), C); }
    p.pon(new THREE.TorusGeometry(0.1, 0.045, 8, 16), C, [0.1, 1.7, 0.36], [0.1, 0.2, 0]); p.pon(bola(0.08, 10, 8), { c: "#2b211a", r: 1 }, [0.1, 1.7, 0.36], undefined, [1, 1.2, 0.4]);
    madera(2.95, 1);
    return p.junta();
  }
  const t = corteza(0, 4.6, (y) => lerp(0.33, 0.07, suave(-0.3, 4.9, y)), (y) => [0.05 * Math.sin(y * 0.9), 0.03 * y * 0.5], undefined, (a) => pico(a) - 0.1);
  p.pon(t.geo, pinta(t.surco));
  madera(0.05, -1);
  for (const [y, a, l] of [[0.9, 0.5, 1.9], [1.5, 3.4, 2.2], [2.1, 1.9, 1.7], [2.6, 5.1, 1.6], [3.1, 0.1, 1.3], [3.5, 3.1, 1.2], [3.9, 1.2, 0.9]]) {
    const q = (k: number, h: number, g = 0): P3 => [Math.cos(a + g) * l * k, y + l * h, Math.sin(a + g) * l * k];
    p.pon(tubo([[0.03, y - 0.1, 0], q(0.3, 0.12), q(0.55, 0.42), q(0.95, 0.72)], [[0.12, 0.12], [0.08, 0.08], [0.055, 0.055], [0.012, 0.012]], 9, 4), C);
    for (const [k, h, g, x] of [[0.3, 0.12, 0.5, 0.4], [0.55, 0.42, -0.5, 0.35], [0.7, 0.52, 0.4, 0.3]]) p.pon(tubo([q(k, h), q(k + x * 0.5, h + 0.05, g * 0.5), q(k + x, h + 0.26, g)], [[0.045, 0.045], [0.028, 0.028], [0.006, 0.006]], 6, 3), C);
  }
  return p.junta();
}

/** La junta: un peine de acero de `n` dientes, de `w` metros de ancho. Sus dientes miran a +z y la orilla de atrás está en 0. */
export const PEINE = { w: 4.8, n: 16, largo: 0.52, hondo: 0.5 };
export function peine(): THREE.BufferGeometry {
  const { w, n, largo, hondo } = PEINE;
  const paso = w / n;
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -hondo); s.lineTo(w / 2, -hondo); s.lineTo(w / 2, 0);
  for (let k = n - 1; k >= 0; k--) { const c = -w / 2 + paso * (k + 0.25); const [a, b] = [paso * 0.22, paso * 0.15]; s.lineTo(c + a, 0); s.lineTo(c + b, largo - 0.03); s.lineTo(c + b - 0.03, largo); s.lineTo(c - b + 0.03, largo); s.lineTo(c - b, largo - 0.03); s.lineTo(c - a, 0); }
  s.lineTo(-w / 2, 0);
  const p = new Pieza();
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }).rotateX(Math.PI / 2), { c: "#ffffff", z: 1, r: 0.3, m: 0.75 }, [0, 0, 0]);
  for (let k = 0; k < n; k++) for (const z of [-0.14, -0.36]) { p.pon(cilindro(0.045, 0.045, 0.03, 6), { c: "#dfe4e8", r: 0.25, m: 0.9 }, [-w / 2 + paso * (k + 0.5), 0.022, z]); p.pon(cilindro(0.066, 0.066, 0.012, 18), { c: "#6c747c", r: 0.4, m: 0.8 }, [-w / 2 + paso * (k + 0.5), 0.016, z]); }
  return p.junta();
}
/** Una rueda grande, de cerca: la llanta con su dibujo y el rin de cinco brazos. El eje, a lo largo de x. */
export function rueda(r = 0.36, a = 0.25): THREE.BufferGeometry {
  const p = new Pieza();
  const giro: P3 = [0, 0, Math.PI / 2];
  p.pon(new THREE.LatheGeometry([[r * 0.62, -a / 2], [r * 0.93, -a / 2], [r * 0.985, -a * 0.38], [r, -a * 0.25], [r, a * 0.25], [r * 0.985, a * 0.38], [r * 0.93, a / 2], [r * 0.62, a / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 60), { c: "#1c1d20", r: 0.92 }, [0, 0, 0], giro);
  for (let k = 0; k < 44; k++) { const w = (k / 44) * Math.PI * 2; for (const s of [-1, 1]) p.pon(new THREE.BoxGeometry(a * 0.36, 0.016, 0.026), { c: "#26282c", r: 0.95 }, [s * a * 0.24, Math.cos(w) * r * 1.004, Math.sin(w) * r * 1.004], [w + s * 0.25, 0, 0]); }
  p.pon(cilindro(r * 0.64, r * 0.64, a * 0.7, 40), { c: "#33373d", r: 0.5, m: 0.5 }, [0, 0, 0], giro);
  for (const s of [-1, 1]) {
    p.pon(new THREE.TorusGeometry(r * 0.62, 0.018, 10, 48), METAL, [s * a * 0.44, 0, 0], [0, Math.PI / 2, 0]);
    for (let k = 0; k < 5; k++) { const w = (k / 5) * Math.PI * 2; viga(p, [s * a * 0.45, Math.cos(w) * 0.03, Math.sin(w) * 0.03], [s * a * 0.42, Math.cos(w) * r * 0.61, Math.sin(w) * r * 0.61], 0.03, 0.07, METAL); }
    p.pon(cilindro(0.05, 0.04, 0.05, 20), METAL, [s * a * 0.48, 0, 0], [0, 0, (-s * Math.PI) / 2]);
  }
  return p.junta();
}

/** El bloque que sujeta el cable: de concreto, macizo, cortado por la mitad para ver cómo se abre el cable dentro. */
export function anclaje(): THREE.BufferGeometry {
  const p = new Pieza();
  const s = new THREE.Shape();
  for (const [k, [x, y]] of ([[-2, 11], [3, 13], [22, 13], [25, 10], [25, -7], [21, -11], [4, -11], [-2, -5]] as [number, number][]).entries()) if (k) s.lineTo(x, y); else s.moveTo(x, y);
  const hueco = new THREE.Path();
  for (const [k, [x, y]] of ([[0.6, 6.2], [3, 8.2], [22, 5.4], [22, -8], [18, -8]] as [number, number][]).entries()) if (k) hueco.lineTo(x, y); else hueco.moveTo(x, y);
  s.holes.push(hueco);
  // el corte deja ver la cámara de dentro: la cara tiene un hueco, y detrás sigue el bloque
  const gris = (c: string): Pinta => ({ c, r: 0.96, ao: (_, y, z) => (0.8 + 0.34 * fbm(z / 2.6, y / 2.6 + 9, 3)) * lerp(0.74, 1, suave(-12, 6, y)) });
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 3.4, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-3.4, 0, 0), gris("#b3aea2"));
  s.holes = [];
  p.pon(new THREE.ExtrudeGeometry(s, { depth: 14, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-17.4, 0, 0), gris("#5f5c58"));
  return p.junta();
}
/** La misma pieza, vuelta de adelante para atrás. */
function espejo(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const q = g.index ? g.toNonIndexed() : g;
  for (const k of ["position", "normal"]) { const a = q.attributes[k]; for (let i = 0; i < a.count; i++) a.setZ(i, -a.getZ(i)); }
  for (const a of Object.values(q.attributes)) for (let i = 0; i < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) { const v = a.getComponent(i + 1, c); a.setComponent(i + 1, c, a.getComponent(i + 2, c)); a.setComponent(i + 2, c, v); }
  return q;
}
/** Lo que se ve de la cara del bloque: las juntas del colado, los huecos de la cimbra, la escalera, el barandal y su luz. */
export function detalles(): THREE.BufferGeometry {
  const p = new Pieza();
  const J: Pinta = { c: "#6f6b64", r: 1 };
  for (const y of [9.4, 11.2, -9.4]) viga(p, [0.02, y, y > 0 ? 0 : 4.5], [0.02, y, y > 0 ? 24 : 21.5], 0.1, 0.1, J);
  for (const z of [6, 10, 14, 18]) { viga(p, [0.02, 8.2, z], [0.02, 13, z], 0.1, 0.1, J); viga(p, [0.02, -11, z], [0.02, -8.4, z], 0.1, 0.1, J); }
  for (let z = 1; z < 24; z += 2) for (const y of [10.3, 12.2, -10.1]) if (y > 0 || (z > 4 && z < 21)) p.pon(cilindro(0.13, 0.13, 0.1, 10), { c: "#4d4a45", r: 1 }, [0.02, y, z], [0, 0, Math.PI / 2]);
  // escurre: manchas de años
  for (let k = 0; k < 16; k++) { const l = 0.6 + azar(k, 3) * 1.6; p.pon(new THREE.BoxGeometry(0.03, l, 0.1 + 0.16 * azar(k, 5)), { c: "#8b857a", r: 1 }, [0.02, 13 - l / 2, 1 + azar(k, 4) * 20]); }
  const AM: Pinta = { c: "#f2b21c", r: 0.5, m: 0.3 };
  // el barandal de arriba y el andamio donde se trabaja
  for (let z = 3; z <= 22; z += 1.9) viga(p, [-0.3, 13, z], [-0.3, 14.1, z], 0.08, 0.08, AM);
  for (const y of [13.55, 14.1]) viga(p, [-0.3, y, 3], [-0.3, y, 22], 0.08, 0.08, AM);
  p.pon(new THREE.BoxGeometry(2.2, 0.18, 9), { c: "#8a6a44", r: 0.9 }, [1.1, -8.3, 15.5]);
  for (const z of [11.2, 15.5, 19.8]) { viga(p, [2.1, -12, z], [2.1, -7.1, z], 0.12, 0.12, AM); viga(p, [0.1, -11, z], [2.1, -8.3, z], 0.1, 0.1, AM); }
  for (const y of [-7.6, -7.1]) viga(p, [2.1, y, 11.2], [2.1, y, 19.8], 0.07, 0.07, AM);
  return espejo(p.junta());
}
/** Un perno de roca: la barra que entra en la peña, de `l` metros hacia +z, con su placa y su tuerca en el origen. */
export function perno(l = 9): THREE.BufferGeometry {
  const p = new Pieza();
  p.pon(cilindro(0.34, 0.34, l, 14), { c: "#3b3229", r: 1 }, [-0.18, 0, l / 2], [Math.PI / 2, 0, 0]);
  p.pon(cilindro(0.17, 0.17, l, 12), { c: "#dfe5ea", r: 0.35, m: 0.7 }, [0.1, 0, l / 2], [Math.PI / 2, 0, 0]);
  for (let z = 0.6; z < l; z += 0.55) p.pon(new THREE.TorusGeometry(0.18, 0.045, 6, 14), { c: "#b4bdc6", r: 0.4, m: 0.7 }, [0.1, 0, z]);
  p.pon(new THREE.BoxGeometry(1.5, 1.5, 0.28), { c: "#dd4327", r: 0.5, m: 0.3 }, [0, 0, -0.05]);
  p.pon(cilindro(0.4, 0.4, 0.4, 6), { c: "#e9eef2", r: 0.3, m: 0.8 }, [0, 0, -0.35], [Math.PI / 2, 0, 0]);
  return p.junta();
}
/** El suelo cortado, de la orilla hacia dentro: pasto, tierra con raíces y piedras, y la peña en capas torcidas y agrietadas.
 *  La cara queda en x = 0; `alto(z)`, la altura del terreno ahí. Va de z = −`a` a −`b`. */
export function estratos(a: number, b: number, alto: (z: number) => number, fondo = 120): THREE.BufferGeometry {
  const p = new Pieza();
  const n = 130;
  const dobla = (z: number, y: number) => 2.6 * Math.sin(z / 15 + 1) + 1.3 * Math.sin(z / 5.3) + 0.05 * (z - a) * (y > 3 ? 1 : 0) + 1.1 * (fbm(z / 3.5, y, 3) - 0.5);
  const capa = (y0: number, y1: number, c: string, k: number) => {
    const s = new THREE.Shape();
    const zs = [...Array(n + 1).keys()].map((i) => lerp(a, b, i / n));
    const borde = (z: number, y: number) => Math.max(-14, alto(-z) - y - (y > 0 ? Math.min(1, y / 4) * dobla(z, y) : 0));
    zs.forEach((z, i) => { if (i) s.lineTo(z, borde(z, y0)); else s.moveTo(z, borde(z, y0)); });
    for (const z of [...zs].reverse()) s.lineTo(z, borde(z, y1) - 0.06);
    const sale = 0.5 * azar(k, 77);
    p.pon(new THREE.ExtrudeGeometry(s, { depth: fondo, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-fondo + (k > 2 ? sale - 0.25 : 0), 0, 0), { c, r: 0.97, ao: (_, y, z) => 0.7 + 0.55 * fbm(z / 1.7 + k * 9, y / 0.9, 3) });
  };
  ([[0, 0.7, "#6fa044"], [0.7, 2.2, "#5a3b25"], [2.2, 5, "#8f5f38"], [5, 7.4, "#c98d4e"], [7.4, 9, "#8b5a3e"], [9, 12.4, "#b9a88c"], [12.4, 13.6, "#6b5a50"], [13.6, 17.5, "#9a958c"], [17.5, 18.6, "#c8b592"], [18.6, 23, "#78756f"], [23, 24.4, "#a7a195"], [24.4, 29.5, "#605f5f"], [29.5, 30.8, "#948d82"], [30.8, 66, "#4f5054"]] as [number, number, string][]).forEach(([q, w, c], k) => capa(q, w, c, k));
  for (let k = 0; k < 230; k++) {
    // las grietas de la peña: quiebres cortos, casi a plomo
    const z = lerp(a, b, azar(k, 13)); const y = alto(-z) - lerp(10, 44, azar(k, 14)); const l = 0.5 + 1.5 * azar(k, 15); const g = (azar(k, 16) - 0.5) * 1.1;
    viga(p, [0.24, y, -z], [0.24, y - l, -z + g], 0.05, 0.09, { c: "#35322f", r: 1 }); if (k % 3 === 0) viga(p, [0.24, y - l, -z + g], [0.24, y - l - 0.1, -z + g + 1.1], 0.05, 0.08, { c: "#35322f", r: 1 });
  }
  for (let k = 0; k < 110; k++) { const z = lerp(a, b, azar(k, 3)); const e = 0.16 + azar(k, 5) ** 3 * 0.9; p.pon(new THREE.DodecahedronGeometry(e, 1), { c: ["#b3a694", "#8f857a", "#cbbfa8"][k % 3], r: 0.95 }, [0, alto(-z) - lerp(1.6, 7, azar(k, 4)), -z], [k, k * 2, 0], [0.6, 0.8, 1.2]); }
  for (let k = 0; k < 70; k++) { const z = lerp(a, b, azar(k, 23)); const y = alto(-z); const l = 0.8 + azar(k, 24) * 2; p.pon(tubo([[0.05, y - 0.4, -z], [0.14, y - 0.4 - l * 0.5, -z + 0.3], [0.06, y - 0.4 - l, -z + (azar(k, 25) - 0.5) * 1.6]], [[0.07, 0.07], [0.045, 0.045], [0.01, 0.01]], 5, 3), { c: "#c9a57a", r: 1 }); }
  for (let k = 0; k < 420; k++) { const z = lerp(a, b, azar(k, 33)); p.pon(new THREE.ConeGeometry(0.09, 0.7 + azar(k, 34) * 0.7, 4), { c: ["#86b04c", "#6a9a40", "#a3b75a"][k % 3], r: 0.95 }, [-azar(k, 35) * 1.2, alto(-z) + 0.25, -z], [0, k, (azar(k, 36) - 0.5) * 0.5]); }
  return p.junta();
}
