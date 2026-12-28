/**
 * Las formas vivas: un músculo, un vaso, un hueso. No salen de un torno: se modelan sumando y quitando volúmenes blandos que
 * se funden entre sí, como quien pone barro. Cada volumen es una distancia (negativa por dentro), y la piel, donde da cero.
 */
type V3 = [number, number, number];

/** Un volumen: por una línea de puntos con su radio (`[x, y, z, r]`), o un elipsoide (`en`, `radios`, `gira`). */
export type Volumen = {
  por?: [number, number, number, number][];
  en?: V3;
  radios?: V3;
  gira?: V3;
  /** Cuánto se funde con lo que ya había. */
  funde?: number;
  /** Lo quita en vez de ponerlo. */
  quita?: boolean;
  /** Solo donde también hay esto otro. */
  dentro?: boolean;
  suave?: boolean;
};
export type Organo = {
  volumenes: Volumen[];
  /** El tamaño del detalle: más chico, más fino y más lento. */
  fino?: number;
  /** Relieve de la superficie: cuánto y de qué tamaño. */
  relieve?: [number, number];
};

const RAD = Math.PI / 180;

function giro([a, b, c]: V3): number[] {
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(a * RAD), Math.cos(a * RAD), Math.sin(b * RAD), Math.cos(b * RAD), Math.sin(c * RAD), Math.cos(c * RAD)];
  // Rz · Ry · Rx, como `rotate` de Manifold.
  return [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx, sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx, -sy, cy * sx, cy * cx];
}

type Uno = { d: (x: number, y: number, z: number) => number; min: V3; max: V3; v: Volumen };

function uno(v: Volumen): Uno {
  if (v.por) {
    let ps = v.por;
    if (v.suave !== false && ps.length > 2) {
      const q: typeof ps = [];
      const en = (i: number) => ps[Math.min(ps.length - 1, Math.max(0, i))];
      for (let i = 0; i < ps.length - 1; i++)
        for (let k = 0; k < 12; k++) {
          const t = k / 12;
          const [a, b, c, d] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
          q.push([0, 1, 2, 3].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3)) as (typeof ps)[number]);
        }
      q.push(ps[ps.length - 1]);
      ps = q;
    }
    const n = ps.length;
    const min = [0, 1, 2].map((e) => Math.min(...ps.map((p) => p[e] - p[3]))) as V3;
    const max = [0, 1, 2].map((e) => Math.max(...ps.map((p) => p[e] + p[3]))) as V3;
    const d = (x: number, y: number, z: number) => {
      let m = Infinity;
      if (n === 1) return Math.hypot(x - ps[0][0], y - ps[0][1], z - ps[0][2]) - ps[0][3];
      for (let i = 0; i < n - 1; i++) {
        const [a, b] = [ps[i], ps[i + 1]];
        const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
        const t = Math.min(1, Math.max(0, (px * ux + py * uy + pz * uz) / (ux * ux + uy * uy + uz * uz || 1)));
        const dd = Math.hypot(px - ux * t, py - uy * t, pz - uz * t) - (a[3] + (b[3] - a[3]) * t);
        if (dd < m) m = dd;
      }
      return m;
    };
    return { d, min, max, v };
  }
  const [cx, cy, cz] = v.en ?? [0, 0, 0];
  const [rx, ry, rz] = v.radios ?? [1, 1, 1];
  const r = Math.max(rx, ry, rz);
  const m = giro(v.gira ?? [0, 0, 0]);
  const d = (x: number, y: number, z: number) => {
    const [px, py, pz] = [x - cx, y - cy, z - cz];
    const [a, b, c] = [m[0] * px + m[3] * py + m[6] * pz, m[1] * px + m[4] * py + m[7] * pz, m[2] * px + m[5] * py + m[8] * pz];
    const k0 = Math.hypot(a / rx, b / ry, c / rz);
    const k1 = Math.hypot(a / (rx * rx), b / (ry * ry), c / (rz * rz));
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
  };
  return { d, min: [cx - r, cy - r, cz - r], max: [cx + r, cy + r, cz + r], v };
}

const azar = (x: number, y: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
export function ruido(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) r += azar(i + a, j + b, k + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return r * 2 - 1;
}

/** La distancia de un órgano entero, y la caja donde vive. */
export function campo(o: Organo): { valor: (x: number, y: number, z: number) => number; caja: [V3, V3]; fino: number } {
  const us = o.volumenes.map(uno);
  const fino = o.fino ?? 0.05;
  const puestos = us.filter((u) => !u.v.quita && !u.v.dentro);
  const aire = fino * 3 + Math.max(0, ...puestos.map((u) => u.v.funde ?? 0)) * 0.3 + (o.relieve?.[0] ?? 0);
  const caja: [V3, V3] = [
    [0, 1, 2].map((e) => Math.min(...puestos.map((u) => u.min[e])) - aire) as V3,
    [0, 1, 2].map((e) => Math.max(...puestos.map((u) => u.max[e])) + aire) as V3,
  ];
  const lejos = (u: Uno, x: number, y: number, z: number) =>
    Math.hypot(Math.max(u.min[0] - x, 0, x - u.max[0]), Math.max(u.min[1] - y, 0, y - u.max[1]), Math.max(u.min[2] - z, 0, z - u.max[2]));
  const valor = (x: number, y: number, z: number) => {
    let d = 1e3;
    for (const u of us) {
      const k = Math.max(1e-4, u.v.funde ?? 0.0001);
      const caja_ = lejos(u, x, y, z);
      if (u.v.dentro) {
        d = Math.max(d, u.d(x, y, z));
        continue;
      }
      if (u.v.quita) {
        if (caja_ > k + Math.max(0, -d)) continue;
        const e = -u.d(x, y, z);
        const h = Math.max(k - Math.abs(d - e), 0) / k;
        d = Math.max(d, e) + (h * h * k) / 4;
        continue;
      }
      if (caja_ > d + k) continue;
      const e = u.d(x, y, z);
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - (h * h * k) / 4;
    }
    if (o.relieve && Math.abs(d) < o.relieve[0] * 3) d += o.relieve[0] * ruido(x / o.relieve[1], y / o.relieve[1], z / o.relieve[1]);
    return d;
  };
  return { valor, caja, fino };
}
