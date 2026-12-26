/**
 * Las válvulas del corazón: láminas finas prendidas de un anillo, que se abren y se cierran. Se dibujan en sus dos posturas
 * con los mismos puntos, y el estudio va de una a la otra.
 *
 * Una `entrada` (tricúspide, mitral) cuelga hacia donde va la sangre y la sujetan sus cuerdas; una `salida` (aórtica,
 * pulmonar) son bolsillos que la sangre que vuelve llena y cierra. `hacia` es para dónde deja pasar.
 */
import type { V3 } from "./formas.ts";

export type Valvula = {
  tipo: "entrada" | "salida";
  en: V3;
  hacia: V3;
  r: number;
  /** Lo que ocupa cada hoja del anillo: `[1, 1, 1]` son tres iguales; `[1, 1.6]`, dos distintas. */
  hojas: number[];
  /** Grados que gira el anillo sobre su eje. */
  vuelta?: number;
  /** Cuánto cuelga una hoja, en radios. */
  largo?: number;
  /** Las puntas de los músculos papilares: de cada hoja salen cuerdas a la más cercana. */
  puntas?: V3[];
};
export type Dos = { pos: number[]; pos2: number[]; idx: number[] };

const suma = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const entre = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const uno = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** El marco de la válvula: su eje es hacia donde deja pasar. */
function marco(v: Valvula) {
  const z = uno(v.hacia);
  const x = uno(cruz(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z));
  const y = cruz(z, x);
  return (p: V3): V3 => [0, 1, 2].map((e) => v.en[e] + x[e] * p[0] + y[e] * p[1] + z[e] * p[2]) as V3;
}

/** Un punto de una hoja: `u` va de una comisura a la otra; `t`, del anillo al borde libre; `abre`, de cerrada a abierta. */
export function hoja(v: Valvula, cual: number, u: number, t: number, abre: number): V3 {
  const total = v.hojas.reduce((s, x) => s + x, 0);
  const antes = v.hojas.slice(0, cual).reduce((s, x) => s + x, 0);
  const G = Math.PI * 2;
  const g0 = ((v.vuelta ?? 0) / 360 + antes / total) * G;
  const g1 = g0 + (v.hojas[cual] / total) * G;
  const g = g0 + (g1 - g0) * (0.012 + 0.976 * u);
  const [R, medio] = [v.r, (g0 + g1) / 2];
  const [c, s] = [Math.cos(g), Math.sin(g)];
  const lado = 1 - Math.abs(2 * u - 1);
  const junta = Math.min(1, lado * 1.1);
  const punta = u < 0.5 ? g0 : g1;
  // El borde de una hoja cerrada va de una comisura al centro y de ahí a la otra, del lado suyo de la junta.
  const suyo = 0.05 * R;
  const borde = (z: number): V3 => [
    Math.cos(punta) * R * 0.97 * (1 - junta) + Math.cos(medio) * suyo * junta,
    Math.sin(punta) * R * 0.97 * (1 - junta) + Math.sin(medio) * suyo * junta,
    z,
  ];
  const curva = (a: V3, m: V3, b: V3) => entre(entre(a, m, t), entre(m, b, t), t);
  if (v.tipo === "entrada") {
    const L = (v.largo ?? 1) * R * (0.42 + 0.58 * Math.sin(Math.PI * u) ** 0.7);
    const a: V3 = [c * R, s * R, 0];
    // Cerradas, cada hoja se abomba y baja pegada a la otra un trecho: por eso se ve la línea donde se tocan.
    const eC = borde(R * 0.2 * junta);
    const baja = Math.max(0, (t - 0.72) / 0.28);
    const s_ = Math.min(1, t / 0.72);
    const lomo: V3 = [(a[0] + eC[0]) / 2, (a[1] + eC[1]) / 2, -0.24 * R * lado ** 0.6];
    const cae = entre(entre(a, lomo, s_), entre(lomo, eC, s_), s_);
    const cerrada: V3 = [cae[0] * (1 + 0.5 * baja * junta), cae[1] * (1 + 0.5 * baja * junta), cae[2] + baja * 0.26 * R * junta];
    const eA: V3 = [c * R * 0.66, s * R * 0.66, L];
    return entre(cerrada, curva(a, [c * R * 0.96, s * R * 0.96, L * 0.5], eA), abre);
  }
  const H = (v.largo ?? 0.95) * R;
  const a: V3 = [c * R, s * R, H * Math.abs(2 * u - 1) ** 2.2];
  const eC = borde(H * (1 - 0.16 * junta));
  const cerrada = curva(a, [(a[0] + eC[0]) / 2 + c * 0.1 * R * lado, (a[1] + eC[1]) / 2 + s * 0.1 * R * lado, a[2] - 0.06 * H * lado], eC);
  const eA: V3 = [c * R * (1 - 0.13 * lado), s * R * (1 - 0.13 * lado), H * 1.02];
  return entre(cerrada, curva(a, [c * R * (1 - 0.05 * lado), s * R * (1 - 0.05 * lado), (a[2] + eA[2]) / 2], eA), abre);
}

const [NU, NV] = [30, 12];
/** Las hojas de una válvula, con su grosor, cerradas (`pos`) y abiertas (`pos2`). */
export function hojas(v: Valvula): Dos {
  const pon = marco(v);
  const dos = [0, 1].map((abre) => {
    const pos: number[] = [];
    for (let h = 0; h < v.hojas.length; h++) {
      const q = (i: number, j: number) => hoja(v, h, i / NU, j / NV, abre);
      for (const cara of [1, -1])
        for (let i = 0; i <= NU; i++)
          for (let j = 0; j <= NV; j++) {
            const p = q(i, j);
            const du = suma(q(Math.min(NU, i + 1), j), q(Math.max(0, i - 1), j), -1);
            const dv = suma(q(i, Math.min(NV, j + 1)), q(i, Math.max(0, j - 1)), -1);
            // Más gruesa donde se prende y en el borde donde una hoja toca a la otra.
            const grueso = v.r * (0.026 + 0.022 * (1 - j / NV) ** 2 + 0.016 * (j / NV) ** 6);
            pos.push(...pon(suma(p, uno(cruz(du, dv)), (cara * grueso) / 2)));
          }
    }
    return pos;
  });
  const idx: number[] = [];
  const fila = NV + 1;
  const una = (NU + 1) * fila;
  for (let h = 0; h < v.hojas.length; h++) {
    const o = h * 2 * una;
    const en = (cara: number, i: number, j: number) => o + cara * una + i * fila + j;
    for (let i = 0; i < NU; i++)
      for (let j = 0; j < NV; j++) {
        const [a, b, c, d] = [en(0, i, j), en(0, i + 1, j), en(0, i + 1, j + 1), en(0, i, j + 1)];
        idx.push(a, b, c, a, c, d);
        const [e, f, g, k] = [a, b, c, d].map((x) => x + una);
        idx.push(e, g, f, e, k, g);
      }
    const canto = (i0: number, j0: number, i1: number, j1: number) => {
      const [a, b] = [en(0, i0, j0), en(0, i1, j1)];
      idx.push(a, a + una, b, b, a + una, b + una);
    };
    for (let i = 0; i < NU; i++) {
      canto(i, 0, i + 1, 0);
      canto(i + 1, NV, i, NV);
    }
    for (let j = 0; j < NV; j++) {
      canto(0, j + 1, 0, j);
      canto(NU, j, NU, j + 1);
    }
  }
  return { pos: dos[0], pos2: dos[1], idx };
}

/** Las cuerdas que van del borde de cada hoja a la punta de su músculo: tensas con la válvula cerrada, flojas abierta. */
export function cuerdas(v: Valvula, porHoja = 7): Dos {
  const pon = marco(v);
  const [pos, pos2, idx]: number[][] = [[], [], []];
  const [L, N] = [6, 9];
  for (let h = 0; h < v.hojas.length; h++)
    for (let k = 0; k < porHoja; k++) {
      const u = 0.1 + (0.8 * k) / (porHoja - 1);
      const borde = [0, 1].map((a) => pon(hoja(v, h, u, 0.985, a)));
      const cerca = (v.puntas ?? []).toSorted((a, b) => Math.hypot(...suma(a, borde[1], -1)) - Math.hypot(...suma(b, borde[1], -1)))[0];
      if (!cerca) continue;
      const base = pos.length / 3;
      for (const [a, sale] of [pos, pos2].entries()) {
        const [de, floja] = [cerca, a ? 0.05 * v.r : 0];
        const rumbo = uno(suma(borde[a], de, -1));
        const x = uno(cruz(rumbo, Math.abs(rumbo[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
        const y = cruz(rumbo, x);
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const c = suma(entre(de, borde[a], t), x, Math.sin(Math.PI * t) * floja * (k % 2 ? 1 : -1));
          const r = v.r * (0.03 - 0.014 * t);
          for (let q = 0; q < L; q++) {
            const g = (2 * Math.PI * q) / L;
            sale.push(...suma(suma(c, x, Math.cos(g) * r), y, Math.sin(g) * r));
          }
        }
        sale.push(...de, ...borde[a]);
      }
      for (let i = 0; i < N; i++)
        for (let q = 0; q < L; q++) {
          const [a, b] = [base + i * L + q, base + i * L + ((q + 1) % L)];
          idx.push(a, b, b + L, a, b + L, a + L);
        }
      const [p, f] = [base + (N + 1) * L, base + (N + 1) * L + 1];
      for (let q = 0; q < L; q++) idx.push(p, base + ((q + 1) % L), base + q, f, base + N * L + q, base + N * L + ((q + 1) % L));
    }
  return { pos, pos2, idx };
}
