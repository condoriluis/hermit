// Las maquetas del mapa: cuerpos de caras planas, con luz, contorno y sombra, dibujados en un lienzo 2D. Todo es una función
// de la pose. Las medidas van en unidades de maqueta: x hacia la derecha, y hacia el fondo, z hacia arriba. Una pieza mira
// hacia +x. Las piezas están en `piezas.ts`. Este archivo no importa nada.

export type V3 = [number, number, number];
/** Una cara: sus puntos, su material y si se ve por los dos lados (una vela, una hoja). */
export type Cara = { i: number[]; m: string; doble?: boolean };
export type Malla = { v: V3[]; caras: Cara[] };
type Ctx = CanvasRenderingContext2D;

// ---- Las formas de las que sale todo.

export const junta = (...ms: Malla[]): Malla => {
  const f: Malla = { v: [], caras: [] };
  for (const m of ms) {
    const n = f.v.length;
    f.v.push(...m.v);
    f.caras.push(...m.caras.map((c) => ({ ...c, i: c.i.map((k) => k + n) })));
  }
  return f;
};
export const cambia = (m: Malla, f: (v: V3) => V3): Malla => ({ v: m.v.map(f), caras: m.caras });
export const mueve = (m: Malla, x: number, y: number, z = 0) => cambia(m, (v) => [v[0] + x, v[1] + y, v[2] + z]);
export const escala = (m: Malla, x: number, y = x, z = x) => cambia(m, (v) => [v[0] * x, v[1] * y, v[2] * z]);
/** Gira alrededor de un eje, en radianes. */
export const gira = (m: Malla, a: number, eje: "x" | "y" | "z" = "z") => {
  const [s, c] = [Math.sin(a), Math.cos(a)];
  return cambia(m, ([x, y, z]) => (eje === "z" ? [x * c - y * s, x * s + y * c, z] : eje === "y" ? [x * c + z * s, y, z * c - x * s] : [x, y * c - z * s, y * s + z * c]));
};

/** Una caja centrada en x, y y apoyada en z = 0; arriba puede ser más chica (`k`). */
export const caja = (a: number, b: number, h: number, m: string, k = 1): Malla => {
  const [x, y] = [a / 2, b / 2];
  const v: V3[] = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x * k, -y * k, h], [x * k, -y * k, h], [x * k, y * k, h], [-x * k, y * k, h]];
  return { v, caras: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((i) => ({ i, m })) };
};

/** Un cuerpo torneado: el radio y el alto de cada anillo. `baila` mueve cada punto un poco, siempre igual. */
export const torno = (perfil: [number, number][], m: string | ((j: number, i: number) => string), n = 8, baila = 0): Malla => {
  const v: V3[] = [];
  const caras: Cara[] = [];
  for (const [j, [r, z]] of perfil.entries())
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (baila ? 0.2 : 0);
      const q = 1 + baila * (azar(j * 31 + i * 7) - 0.5) * 2;
      v.push([Math.cos(a) * r * q, Math.sin(a) * r * q, z + (r > 0 ? baila * r * (azar(j * 13 + i * 5) - 0.5) : 0)]);
    }
  const de = (j: number, i: number) => (typeof m === "string" ? m : m(j, i));
  for (let j = 0; j < perfil.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [j * n + i, j * n + ((i + 1) % n)];
      caras.push({ i: [a, b, b + n, a + n], m: de(j, i) });
    }
  const u = perfil.length - 1;
  if (perfil[u][0] > 0) caras.push({ i: Array.from({ length: n }, (_, i) => u * n + i), m: de(u - 1, 0) });
  if (perfil[0][0] > 0) caras.push({ i: Array.from({ length: n }, (_, i) => n - 1 - i), m: de(0, 0) });
  return { v, caras };
};

/** Un palo de un punto a otro. */
export const palo = (a: V3, b: V3, r: number, m: string, r2 = r, n = 5): Malla => {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d) || 1;
  const w = d.map((q) => q / l) as V3;
  const u = norma(Math.abs(w[2]) > 0.9 ? [1, 0, 0] : cruz(w, [0, 0, 1]));
  const t = cruz(w, u);
  const v: V3[] = [];
  for (const [p, q] of [[a, r], [b, r2]] as [V3, number][])
    for (let i = 0; i < n; i++) {
      const g = (i / n) * Math.PI * 2;
      v.push([0, 1, 2].map((k) => p[k] + (u[k] * Math.cos(g) + t[k] * Math.sin(g)) * q) as V3);
    }
  const caras: Cara[] = Array.from({ length: n }, (_, i) => ({ i: [i, (i + 1) % n, n + ((i + 1) % n), n + i], m }));
  return { v, caras: [...caras, { i: Array.from({ length: n }, (_, i) => n + i), m }, { i: Array.from({ length: n }, (_, i) => n - 1 - i), m }] };
};

/** Una tela de `n` por `k` trozos: `f(u, v)` da cada punto y `m(i, j)` el color de cada trozo. */
export const tela = (f: (u: number, v: number) => V3, m: string | ((i: number, j: number) => string), n = 4, k = 4, doble = true): Malla => {
  const v: V3[] = [];
  for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) v.push(f(i / n, j / k));
  const caras: Cara[] = [];
  for (let j = 0; j < k; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      caras.push({ i: [a, a + 1, a + n + 2, a + n + 1], m: typeof m === "string" ? m : m(i, j), doble });
    }
  return { v, caras };
};

/** Un número de 0 a 1 que siempre es el mismo para la misma semilla. */
export const azar = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ---- El color.

type Rgb = [number, number, number];
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)) as Rgb;
const mezcla = (a: Rgb, b: Rgb, k: number) => a.map((v, i) => Math.round(v + (b[i] - v) * k)) as Rgb;
const css = (c: Rgb) => `rgb(${c[0]},${c[1]},${c[2]})`;

/** Con qué se dibujan las piezas de un aspecto: sus materiales, el color de su sombra y de su luz, y su contorno. */
export type Taller = { colores: Record<string, string>; sombra: string; luz: string; tinta: string; linea: number; rayado: number; /** De dónde viene la luz. */ sol: V3; ambiente: number };

/** Una pieza puesta: dónde está, cuánto mide, hacia dónde mira y cómo se inclina. */
export type Puesta = {
  malla: Malla;
  x: number;
  y: number;
  z?: number;
  s?: number;
  /** Hacia dónde mira, en radianes: 0 es la derecha y crece hacia el fondo. */
  a?: number;
  /** Cuánto se ladea y cuánto cabecea. */
  ladeo?: number;
  cabeceo?: number;
  /** Lo que se ve de ella (0 a 1) y lo apagada que está, hacia el color de la bruma. */
  alfa?: number;
  bruma?: number;
  /** Sin sombra en el suelo: lo que flota o está lejos. */
  sinSombra?: boolean;
};

/** Cómo se mira: `proyecta` da el píxel y lo lejos que está de un punto. */
export type Mirada = { proyecta: (p: V3) => [number, number, number]; /** Los píxeles por unidad cerca de un punto. */ mide: (p: V3) => number };

/** Una mirada sin perspectiva, para lo que está de pie sobre el mapa: `alto` es cuánto se ve desde arriba, en radianes. */
export const deMapa = (px: number, py: number, s: number, alto: number): Mirada => {
  const [sen, cos] = [Math.sin(alto), Math.cos(alto)];
  return { proyecta: ([x, y, z]) => [px + x * s, py - (y * sen + z * cos) * s, y * cos - z * sen], mide: () => s };
};

/** La mirada de una escena: un ojo a `ojo`, que mira hacia el fondo con el horizonte en el píxel `horizonte`. */
export const deEscena = (ojo: V3, ancho: number, horizonte: number, foco: number): Mirada => ({
  proyecta: ([x, y, z]) => {
    const d = Math.max(0.05, y - ojo[1]);
    return [ancho / 2 + ((x - ojo[0]) / d) * foco, horizonte + ((ojo[2] - z) / d) * foco, d];
  },
  mide: (p) => foco / Math.max(0.05, p[1] - ojo[1]),
});

const rampas = new WeakMap<Taller, Map<string, string[]>>();
const PASOS = 14;
function rampa(t: Taller, m: string, bruma: string, k: number): string[] {
  let r = rampas.get(t);
  if (!r) rampas.set(t, (r = new Map()));
  const q = Math.round(k * 10);
  const clave = `${m}|${q ? bruma : ""}|${q}`;
  let l = r.get(clave);
  if (!l) {
    const c = rgb(t.colores[m] ?? (m.startsWith("#") ? m : "#ff00ff"));
    const [o, u, b] = [rgb(t.sombra), rgb(t.luz), rgb(bruma)];
    l = Array.from({ length: PASOS }, (_, i) => {
      const v = i / (PASOS - 1);
      return css(mezcla(v < 0.62 ? mezcla(mezcla(c, o, 0.66), c, v / 0.62) : mezcla(c, u, ((v - 0.62) / 0.38) * 0.42), b, q / 10));
    });
    r.set(clave, l);
  }
  return l;
}

const tramas = new WeakMap<Taller, HTMLCanvasElement>();
function trama(t: Taller): HTMLCanvasElement {
  let c = tramas.get(t);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = 6;
    const x = c.getContext("2d")!;
    x.strokeStyle = t.tinta;
    x.lineWidth = 1.5;
    x.beginPath();
    for (const d of [-6, 0, 6]) {
      x.moveTo(d - 1, 7);
      x.lineTo(d + 7, -1);
    }
    x.stroke();
    tramas.set(t, c);
  }
  return c;
}

/** Dibuja una pieza. `borde` multiplica su contorno. */
export function dibuja(x: Ctx, p: Puesta, mirada: Mirada, t: Taller, bruma = "#ffffff", borde = 1): void {
  const alfa = p.alfa ?? 1;
  if (alfa <= 0) return;
  const [s, a, l, c] = [p.s ?? 1, p.a ?? 0, p.ladeo ?? 0, p.cabeceo ?? 0];
  const [sa, ca, sl, cl, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(l), Math.cos(l), Math.sin(c), Math.cos(c)];
  // Ladea sobre su largo, cabecea y gira.
  const lleva = ([vx, vy, vz]: V3): V3 => {
    const [y1, z1] = [vy * cl - vz * sl, vy * sl + vz * cl];
    const [x2, z2] = [vx * cc + z1 * sc, z1 * cc - vx * sc];
    return [p.x + (x2 * ca - y1 * sa) * s, p.y + (x2 * sa + y1 * ca) * s, (p.z ?? 0) + z2 * s];
  };
  const w = p.malla.v.map(lleva);
  const q = w.map(mirada.proyecta);
  const van: { z: number; c: Cara; k: number }[] = [];
  for (const c of p.malla.caras) {
    let area = 0;
    let z = 0;
    for (let i = 0; i < c.i.length; i++) {
      const [e, g] = [q[c.i[i]], q[c.i[(i + 1) % c.i.length]]];
      area += e[0] * g[1] - g[0] * e[1];
      z += e[2];
    }
    // De espaldas: en pantalla la y va hacia abajo, y una cara de frente se recorre al revés.
    if (area >= 0 && !c.doble) continue;
    const [o, u, v] = [w[c.i[0]], w[c.i[1]], w[c.i[2]]];
    let n = norma(cruz([u[0] - o[0], u[1] - o[1], u[2] - o[2]], [v[0] - o[0], v[1] - o[1], v[2] - o[2]]));
    if (area >= 0) n = [-n[0], -n[1], -n[2]];
    const luz = Math.max(0, n[0] * t.sol[0] + n[1] * t.sol[1] + n[2] * t.sol[2]);
    van.push({ z: z / c.i.length, c, k: Math.min(1, t.ambiente + luz * (1 - t.ambiente) + (c.doble && area >= 0 ? -0.12 : 0)) });
  }
  van.sort((m, n) => n.z - m.z);
  const grande = mirada.mide([p.x, p.y, p.z ?? 0]) * s;
  const via = (i: number[]) => {
    x.moveTo(q[i[0]][0], q[i[0]][1]);
    for (let k = 1; k < i.length; k++) x.lineTo(q[i[k]][0], q[i[k]][1]);
    x.closePath();
  };
  x.save();
  x.globalAlpha *= alfa;
  x.lineJoin = "round";
  const linea = t.linea * borde * Math.min(1.25, Math.max(0.35, grande / 46));
  if (linea > 0.2) {
    // El contorno: todas las caras, más gruesas, por debajo.
    x.beginPath();
    for (const { c } of van) via(c.i);
    x.strokeStyle = x.fillStyle = (p.bruma ?? 0) > 0.05 ? css(mezcla(rgb(t.tinta), rgb(bruma), p.bruma ?? 0)) : t.tinta;
    x.lineWidth = linea * 2;
    x.stroke();
  }
  const raya = t.rayado > 0 && grande > 15 && (p.bruma ?? 0) < 0.5 ? x.createPattern(trama(t), "repeat") : null;
  const [ox, oy] = mirada.proyecta([p.x, p.y, p.z ?? 0]);
  raya?.setTransform(new DOMMatrix().translateSelf(ox, oy).scaleSelf(Math.min(1.5, Math.max(0.8, grande / 60))));
  for (const { c, k } of van) {
    const r = rampa(t, c.m, bruma, p.bruma ?? 0);
    x.beginPath();
    via(c.i);
    x.fillStyle = x.strokeStyle = r[Math.min(PASOS - 1, Math.max(0, Math.round(k * (PASOS - 1))))];
    x.lineWidth = 0.9;
    x.fill();
    x.stroke();
    if (raya && k < 0.5) {
      const antes = x.globalAlpha;
      x.globalAlpha = antes * t.rayado * Math.min(1, (0.5 - k) * 4);
      x.fillStyle = raya;
      x.fill();
      x.globalAlpha = antes;
    }
  }
  x.restore();
}

/** La sombra de una pieza en el suelo: su silueta tumbada hacia donde no da la luz. */
export function sombra(x: Ctx, p: Puesta, mirada: Mirada, t: Taller, alfa = 0.32): void {
  if (p.sinSombra || (p.alfa ?? 1) <= 0) return;
  const [s, a] = [p.s ?? 1, p.a ?? 0];
  const [sa, ca] = [Math.sin(a), Math.cos(a)];
  const [kx, ky] = [-t.sol[0] / Math.max(0.35, t.sol[2]), -t.sol[1] / Math.max(0.35, t.sol[2])];
  const q = p.malla.v.map(([vx, vy, vz]) => {
    const z = Math.max(0, vz);
    return mirada.proyecta([p.x + (vx * ca - vy * sa + z * kx * 0.75) * s, p.y + (vx * sa + vy * ca + z * ky * 0.75) * s, 0]);
  });
  x.save();
  x.globalAlpha *= alfa * (p.alfa ?? 1);
  x.fillStyle = t.sombra;
  x.beginPath();
  for (const c of p.malla.caras) {
    // Todas en el mismo sentido, para que se sumen y no se quiten.
    let area = 0;
    for (let i = 0; i < c.i.length; i++) area += q[c.i[i]][0] * q[c.i[(i + 1) % c.i.length]][1] - q[c.i[(i + 1) % c.i.length]][0] * q[c.i[i]][1];
    const i = area < 0 ? [...c.i].reverse() : c.i;
    x.moveTo(q[i[0]][0], q[i[0]][1]);
    for (let k = 1; k < i.length; k++) x.lineTo(q[i[k]][0], q[i[k]][1]);
    x.closePath();
  }
  x.fill("nonzero");
  x.restore();
}
