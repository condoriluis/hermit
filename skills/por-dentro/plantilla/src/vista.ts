/**
 * Qué pieza se ve en cada sitio del cuadro, sin dibujarlo: un plano pequeño (1/8) con la pieza que queda delante en cada
 * celda, con su corte, su tapa y su latido. Con él, un rótulo cuelga de algo que se ve de verdad y no tapa lo que explica.
 */
import { proyecta } from "./camara.ts";
import type { Malla, V3 } from "./formas.ts";
import { conLatido, punto, vale, type M4 } from "./mecanismo.ts";
import type { Cajas, Estado } from "./plan.ts";
import type { Partida } from "./objeto.ts";

export const CELDA = 8;
export type Mapa = {
  w: number;
  h: number;
  ids: string[];
  /** El número de su pieza en `ids`, o -1. */
  quien: Int16Array;
  /** El punto de esa celda, en el sistema de su pieza: de ahí puede colgar un hilo. */
  suyo: (celda: number) => V3;
};
type Mallas = Record<string, Malla & { cortes?: Record<string, Partida> }>;

/** Sin mallas (en los tests), cada pieza es su caja. */
export function deCajas(cajas: Cajas): Mallas {
  return Object.fromEntries(
    Object.entries(cajas).map(([id, { min, max }]) => {
      const pos = new Float32Array(24);
      for (let k = 0; k < 8; k++) for (let e = 0; e < 3; e++) pos[k * 3 + e] = (k >> e) & 1 ? max[e] : min[e];
      return [id, { pos, nor: pos, idx: new Uint32Array([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]), min, max } as Malla];
    }),
  );
}

const inversa = (m: M4, [x, y, z]: V3): V3 => {
  const d = [x - m[12], y - m[13], z - m[14]];
  return [0, 1, 2].map((e) => m[e * 4] * d[0] + m[e * 4 + 1] * d[1] + m[e * 4 + 2] * d[2]) as V3;
};

export function mapa(e: Estado, mallas: Mallas, ancho: number, alto: number): Mapa {
  const [w, h] = [Math.ceil(ancho / CELDA), Math.ceil(alto / CELDA)];
  const quien = new Int16Array(w * h).fill(-1);
  const hondo = new Float32Array(w * h).fill(Infinity);
  const cual = new Int32Array(w * h).fill(-1);
  const ids: string[] = [];
  const lienzos: { id: string; local: Float32Array; idx: Uint32Array }[] = [];
  const c = e.camara;
  const aspecto = ancho / alto;
  const vivo = !!e.objeto.late?.length;
  const mueve = conLatido(e.objeto, e.vars);
  const quitado = (p: V3) => e.corte.length > 0 && e.corte.every(({ n, d }) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] > d);
  const t = Math.tan((c.fov * Math.PI) / 360);
  /** El punto del mundo de una celda a esa distancia. */
  const mundo = (celda: number, z: number): V3 => {
    const u = (((celda % w) + 0.5) / w) * 2 - 1;
    const v = 1 - ((Math.floor(celda / w) + 0.5) / h) * 2;
    return [0, 1, 2].map((i) => c.pos[i] + (c.ade[i] + c.der[i] * u * t * aspecto + c.arr[i] * v * t) * z) as V3;
  };

  for (const [postura, m4] of Object.entries(e.posturas)) {
    const id = postura.split("#")[0];
    const pieza = e.objeto.piezas[id];
    const malla = mallas[id];
    if (!pieza || !malla || (pieza.cadena && postura === id) || (e.ve[id] ?? 1) < 0.5 || (e.fantasma[id] ?? 0) > 0.5) continue;
    const tajo = e.tajo && e.tajo.sale > 0.9 ? e.objeto.cortes?.[e.tajo.id] : undefined;
    if (tajo?.lleva?.includes(id)) continue;
    const partida = tajo && e.tajo ? malla.cortes?.[e.tajo.id] : undefined;
    const g = partida?.atras ?? (partida?.frente ? null : malla);
    if (!g) continue;
    const n = ids.push(postura) - 1;
    const a = e.aparta[id] ?? [0, 0, 0];
    const morfa = pieza.morfa ? Math.min(1, Math.max(0, vale(pieza.morfa, e.vars))) : 0;
    // De un órgano de un millón de caras basta una de cada tantas, agrandada: a este tamaño no se distingue.
    const caras = g.idx.length / 3;
    const salta = Math.max(1, Math.floor(caras / 14000));
    const crece = Math.sqrt(salta) * (salta > 1 ? 1.35 : 1);
    const local = new Float32Array(Math.ceil(caras / salta) * 3);
    const corta = pieza.corta !== false && e.corte.length > 0;
    const pares = corta ? new Uint8Array(w * h) : null;
    const v: [number, number, number][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let q = 0, k = 0; q < caras; q += salta, k++) {
      let [mx, my, mz] = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        const i = g.idx[q * 3 + j] * 3;
        const s = [0, 1, 2].map((x) => (morfa && g.pos2 ? g.pos[i + x] + (g.pos2[i + x] - g.pos[i + x]) * morfa : g.pos[i + x])) as V3;
        mx += s[0] / 3;
        my += s[1] / 3;
        mz += s[2] / 3;
        let r = punto(m4, s);
        if (vivo) r = mueve(r);
        const [x, y, z] = proyecta(c, [r[0] + a[0], r[1] + a[1], r[2] + a[2]], aspecto);
        v[j] = [x * w, y * h, z];
      }
      local[k * 3] = mx;
      local[k * 3 + 1] = my;
      local[k * 3 + 2] = mz;
      if (v.some((p) => p[2] <= 0.01)) continue;
      if (crece > 1) {
        const [cx, cy] = [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3];
        for (const p of v) [p[0], p[1]] = [cx + (p[0] - cx) * crece, cy + (p[1] - cy) * crece];
      }
      const [A, B, C] = v;
      const area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (Math.abs(area) < 1e-9) continue;
      const [x0, x1] = [Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.5)), Math.min(w - 1, Math.floor(Math.max(A[0], B[0], C[0]) - 0.5))];
      const [y0, y1] = [Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - 0.5)), Math.min(h - 1, Math.floor(Math.max(A[1], B[1], C[1]) - 0.5))];
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const b = ((px - A[0]) * (C[1] - A[1]) - (py - A[1]) * (C[0] - A[0])) / area;
          const d = ((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0])) / area;
          if (b < 0 || d < 0 || b + d > 1) continue;
          const z = 1 / ((1 - b - d) / A[2] + b / B[2] + d / C[2]);
          const celda = y * w + x;
          if (corta && pares) {
            const p = mundo(celda, z);
            if (e.corte.length === 1) {
              const { n: nn, d: dd } = e.corte[0];
              if (nn[0] * p[0] + nn[1] * p[1] + nn[2] * p[2] <= dd) pares[celda] ^= 1;
            }
            if (quitado(p)) continue;
          }
          if (z < hondo[celda]) {
            hondo[celda] = z;
            quien[celda] = n;
            cual[celda] = k;
          }
        }
    }
    // La tapa del corte: donde detrás del plano hay un número impar de caras, el plano está dentro de la pieza.
    if (pares && e.corte.length === 1) {
      const { n: nn, d: dd } = e.corte[0];
      const [cerca, por] = [dd - (nn[0] * c.pos[0] + nn[1] * c.pos[1] + nn[2] * c.pos[2]), nn];
      if (cerca < 0)
        for (let celda = 0; celda < pares.length; celda++) {
          if (!pares[celda]) continue;
          const r = mundo(celda, 1);
          const z = cerca / (por[0] * (r[0] - c.pos[0]) + por[1] * (r[1] - c.pos[1]) + por[2] * (r[2] - c.pos[2]));
          if (z > 0 && z < hondo[celda]) {
            hondo[celda] = z;
            quien[celda] = n;
            cual[celda] = -1;
          }
        }
    }
    lienzos.push({ id: postura, local, idx: g.idx });
  }
  return {
    w,
    h,
    ids,
    quien,
    suyo: (celda) => {
      const q = lienzos[quien[celda]];
      const k = cual[celda];
      if (vivo && k >= 0) return [q.local[k * 3], q.local[k * 3 + 1], q.local[k * 3 + 2]];
      const p = mundo(celda, hondo[celda]);
      const a = e.aparta[q.id.split("#")[0]] ?? [0, 0, 0];
      return inversa(e.posturas[q.id], [p[0] - a[0], p[1] - a[1], p[2] - a[2]]);
    },
  };
}
