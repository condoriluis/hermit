/**
 * De la receta de una pieza (`objeto.json`) a un sólido de verdad: cerrado, con volumen, que se puede cortar.
 *
 * Todo sólido nace alrededor de su origen y con su eje en z; `eje` lo acuesta, `gira` (grados) y `en` lo ponen en su sitio.
 * Lo que se le funde (`mas`) y se le quita (`menos`) va en las medidas de la pieza, no en las suyas; `copias` repite el resultado. Las cuentas exactas son de Manifold,
 * que llega de fuera (`crear`): así este archivo se prueba también sin navegador.
 */
// @ts-ignore: los tests del repo leen este archivo sin las dependencias del estilo.
import type { Manifold, ManifoldToplevel, Mesh } from "manifold-3d";
import { campo, type Organo } from "./organo.ts";
import { cuerdas, hojas, type Valvula } from "./valvulas.ts";

export type V2 = [number, number];
export type V3 = [number, number, number];

/** Un dibujo plano, cerrado. `radio` redondea las esquinas. */
export type Contorno =
  | { circulo: number; en?: V2 }
  | { rect: V2; radio?: number; en?: V2 }
  | { puntos: V2[]; radio?: number | number[]; en?: V2 }
  | { engranaje: { dientes: number; modulo: number; presion?: number; holgura?: number }; en?: V2 }
  | { cadena: { dientes: number; paso: number; rodillo: number }; en?: V2 }
  | { escape: { dientes: number; fuera: number; dentro: number; inclina?: number }; en?: V2 }
  | { leva: { base: number; alza: number; abre: number }; en?: V2 }
  | { sector: { dentro: number; fuera: number; de: number; a: number }; en?: V2 };

type Puesto = {
  en?: V3;
  gira?: V3;
  eje?: "x" | "y" | "z";
  escala?: number | V3;
  /** `n` veces en círculo alrededor de `eje`, o cada `paso`. */
  copias?: { n: number; eje?: "x" | "y" | "z"; paso?: V3; arco?: number };
  espejo?: "x" | "y" | "z";
  mas?: Forma[];
  menos?: Forma[];
  comun?: Forma[];
};
export type Forma = Puesto &
  (
    | { forma: "prisma"; contorno: Contorno; huecos?: Contorno[]; alto: number; bisel?: number; gira_arriba?: number }
    | { forma: "cilindro"; r: number; r2?: number; alto: number; bisel?: number }
    | { forma: "torno"; perfil: V2[]; radio?: number | number[]; arco?: number }
    | { forma: "esfera"; r: number }
    | { forma: "tubo"; por: V3[]; r: number; r2?: number; hueco?: number; codo?: number; cerrado?: boolean; suave?: boolean; plano?: number }
    | { forma: "muelle"; r: number; hilo: number; alto: number; vueltas: number; r2?: number; planas?: boolean }
    | { forma: "rosca"; r: number; paso: number; alto: number; hondo?: number }
    | { forma: "tornillo"; r: number; alto: number; cabeza?: number; ranura?: "recta" | "hexagonal" | "cruz" }
    | ({ forma: "organo" } & Organo)
    /** Vasos que corren pegados a la piel de un `organo`: cada rama son puntos `[x, y, z, radio]`. */
    | { forma: "vasos"; sobre: string; ramas: [number, number, number, number][][]; asoma?: number }
    /** Las hojas de una válvula, o sus cuerdas (`cuerdas`, con la receta de su válvula). */
    | ({ forma: "valvula" } & Valvula)
    | ({ forma: "cuerdas" } & Valvula)
    /** Todo lo que queda delante de una superficie que pasa por esos puntos: con él se corta por donde interesa. */
    | { forma: "pantalla"; puntos: V3[]; lado: number }
    | { forma: "grupo" }
  );

/** Lo que la tarjeta de video dibuja: posiciones, normales y triángulos, y la caja. */
export type Malla = {
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
  min: V3;
  max: V3;
  /** La otra postura de lo que cambia de forma (una válvula abierta), con los mismos triángulos. */
  pos2?: Float32Array;
  nor2?: Float32Array;
  /** Desde qué índice los triángulos son la cara que dejó un corte. */
  capa?: number;
};

const RAD = Math.PI / 180;

/** Los puntos de una curva cerrada con sus esquinas redondeadas. */
export function redondea(ps: V2[], radio: number | number[]): V2[] {
  const fuera: V2[] = [];
  const n = ps.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ps[(i + n - 1) % n], ps[i], ps[(i + 1) % n]];
    const quiere = Array.isArray(radio) ? (radio[i] ?? 0) : radio;
    const u: V2 = [a[0] - b[0], a[1] - b[1]];
    const v: V2 = [c[0] - b[0], c[1] - b[1]];
    const [lu, lv] = [Math.hypot(...u), Math.hypot(...v)];
    const cos = Math.min(1, Math.max(-1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1)));
    const medio = Math.acos(cos) / 2;
    if (quiere <= 0 || medio > 1.55 || medio < 0.02) {
      fuera.push(b);
      continue;
    }
    const largo = Math.min(quiere / Math.tan(medio), lu * 0.49, lv * 0.49);
    const r = largo * Math.tan(medio);
    const p: V2 = [b[0] + (u[0] / lu) * largo, b[1] + (u[1] / lu) * largo];
    const q: V2 = [b[0] + (v[0] / lv) * largo, b[1] + (v[1] / lv) * largo];
    const d = r / Math.sin(medio);
    const m: V2 = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv];
    const lm = Math.hypot(...m) || 1;
    const o: V2 = [b[0] + (m[0] / lm) * d, b[1] + (m[1] / lm) * d];
    const a0 = Math.atan2(p[1] - o[1], p[0] - o[0]);
    let da = Math.atan2(q[1] - o[1], q[0] - o[0]) - a0;
    if (da > Math.PI) da -= 2 * Math.PI;
    if (da < -Math.PI) da += 2 * Math.PI;
    const pasos = Math.max(2, Math.ceil(Math.abs(da) / 0.2));
    for (let k = 0; k <= pasos; k++) fuera.push([o[0] + r * Math.cos(a0 + (da * k) / pasos), o[1] + r * Math.sin(a0 + (da * k) / pasos)]);
  }
  return fuera;
}

const polar = (r: number, a: number): V2 => [r * Math.cos(a), r * Math.sin(a)];
const vueltas = (r: number) => Math.min(128, Math.max(28, Math.ceil(26 * Math.sqrt(Math.max(r, 0.05)) + 24)));

/** Un engranaje de evolvente: el perfil con que dos ruedas del mismo módulo se empujan sin resbalar ni trabarse. */
export function engranaje({ dientes: z, modulo: m, presion = 20, holgura = 0.04 }: { dientes: number; modulo: number; presion?: number; holgura?: number }): V2[] {
  const paso = (m * z) / 2;
  const base = paso * Math.cos(presion * RAD);
  const cabeza = paso + m;
  const pie = Math.max(paso - 1.25 * m, m * 0.4);
  const inv = (r: number) => {
    const t = Math.sqrt(Math.max(0, (r / base) ** 2 - 1));
    return t - Math.atan(t);
  };
  // Medio diente en el círculo de paso, con un poco de juego.
  const medio = Math.PI / (2 * z) - (holgura * m) / paso + inv(paso);
  const ps: V2[] = [];
  const desde = Math.max(base, pie);
  for (let k = 0; k < z; k++) {
    const c = (2 * Math.PI * k) / z;
    const flanco: V2[] = [];
    for (let i = 0; i <= 5; i++) {
      const r = desde + ((cabeza - desde) * i) / 5;
      flanco.push([r, Math.max(0.12 * (m / cabeza), medio - inv(r))]);
    }
    if (pie < base) ps.push(polar(pie, c - flanco[0][1] * 1.08));
    for (const [r, a] of flanco) ps.push(polar(r, c - a));
    for (const [r, a] of flanco.toReversed()) ps.push(polar(r, c + a));
    if (pie < base) ps.push(polar(pie, c + flanco[0][1] * 1.08));
    ps.push(polar(pie, c + Math.PI / z));
  }
  return ps;
}

/**
 * Cuánto sube una leva a tantos grados de su punta: la misma cuenta le da la forma y mueve lo que empuja. Es la de una leva
 * de verdad, un círculo base y otro en la punta con el flanco recto, y con el arranque suavizado.
 */
export function alzada(grados: number, { alza, abre }: { alza: number; abre: number }): number {
  const x = Math.abs(((((grados + 180) % 360) + 360) % 360) - 180) * RAD;
  const fin = Math.cos((abre / 2) * RAD);
  const s = (alza / (1 - fin)) * (Math.cos(x) - fin);
  const k = alza * 0.3;
  const h = Math.max(k - Math.abs(s), 0) / k;
  return Math.max(0, s) + (h * h * k) / 4;
}

/** El contorno de una leva para un taqué plano: la envolvente de sus posiciones. La punta mira a +y. */
function leva({ base, alza, abre }: { base: number; alza: number; abre: number }): V2[] {
  const ps: V2[] = [];
  for (let g = 0; g < 360; g += 3) {
    const s = base + alzada(g, { alza, abre });
    const ds = (alzada(g + 0.5, { alza, abre }) - alzada(g - 0.5, { alza, abre })) / RAD;
    const a = (90 + g) * RAD;
    ps.push([s * Math.cos(a) - ds * Math.sin(a), s * Math.sin(a) + ds * Math.cos(a)]);
  }
  return ps;
}

export function dibujo(c: Contorno): V2[] {
  let ps: V2[];
  if ("circulo" in c) {
    const n = vueltas(c.circulo);
    ps = Array.from({ length: n }, (_, k) => polar(c.circulo, (2 * Math.PI * k) / n));
  } else if ("rect" in c) {
    const [w, h] = [c.rect[0] / 2, c.rect[1] / 2];
    const cuatro: V2[] = [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ];
    ps = c.radio ? redondea(cuatro, c.radio) : cuatro;
  } else if ("puntos" in c) ps = c.radio ? redondea(c.puntos, c.radio) : c.puntos;
  else if ("engranaje" in c) ps = engranaje(c.engranaje);
  else if ("cadena" in c) {
    const { dientes: z, paso, rodillo } = c.cadena;
    const r = paso / (2 * Math.sin(Math.PI / z));
    const uno: V2[] = [];
    for (let k = 0; k < z; k++) {
      const a = (2 * Math.PI * k) / z;
      // El asiento del rodillo y la punta entre dos.
      for (const g of [-70, -35, 0, 35, 70]) {
        const o = polar(r, a);
        const q = polar(rodillo * 1.05, a + Math.PI + g * RAD);
        uno.push([o[0] + q[0], o[1] + q[1]]);
      }
      uno.push(polar(r + rodillo * 0.85, a + (Math.PI / z) * 0.86), polar(r + rodillo * 0.85, a + (Math.PI / z) * 1.14));
    }
    ps = uno;
  } else if ("escape" in c) {
    const { dientes: z, fuera, dentro, inclina = 14 } = c.escape;
    ps = [];
    for (let k = 0; k < z; k++) {
      const a = (2 * Math.PI * k) / z;
      const p = (2 * Math.PI) / z;
      ps.push(polar(dentro, a - p * 0.34), polar(fuera * 0.985, a - p * 0.03 + inclina * RAD * 0.3), polar(fuera, a + p * 0.12 + inclina * RAD * 0.3), polar(dentro, a + p * 0.16));
    }
  } else if ("leva" in c) ps = leva(c.leva);
  else {
    const { dentro, fuera, de, a } = c.sector;
    const n = Math.max(6, Math.ceil(Math.abs(a - de) / 4));
    const arco = (r: number) => Array.from({ length: n + 1 }, (_, k) => polar(r, (de + ((a - de) * k) / n) * RAD));
    ps = [...arco(fuera), ...(dentro > 0 ? arco(dentro).toReversed() : [[0, 0] as V2])];
  }
  const [x, y] = c.en ?? [0, 0];
  ps = ps.map((p): V2 => [p[0] + x, p[1] + y]);
  return area(ps) < 0 ? ps.toReversed() : ps;
}

export const area = (ps: V2[]) => ps.reduce((s, p, i) => s + p[0] * ps[(i + 1) % ps.length][1] - ps[(i + 1) % ps.length][0] * p[1], 0) / 2;

/** Mete el contorno `d` hacia dentro, punto a punto: así el bisel tiene los mismos puntos que la cara. */
function mete(ps: V2[], d: number): V2[] {
  const n = ps.length;
  return ps.map((b, i) => {
    const [a, c] = [ps[(i + n - 1) % n], ps[(i + 1) % n]];
    const u = [b[0] - a[0], b[1] - a[1]];
    const v = [c[0] - b[0], c[1] - b[1]];
    const [lu, lv] = [Math.hypot(u[0], u[1]) || 1, Math.hypot(v[0], v[1]) || 1];
    const n1 = [-u[1] / lu, u[0] / lu];
    const n2 = [-v[1] / lv, v[0] / lv];
    const s = [n1[0] + n2[0], n1[1] + n2[1]];
    const k = Math.max(0.35, (s[0] * s[0] + s[1] * s[1]) / 2);
    return [b[0] + (s[0] / k) * d, b[1] + (s[1] / k) * d];
  });
}

/** Una curva suave por esos puntos (Catmull-Rom), o con los codos redondeados. */
export function recorrido(por: V3[], codo = 0, cerrado = false, suave = false): V3[] {
  const n = por.length;
  const en = (i: number) => (cerrado ? por[((i % n) + n) % n] : por[Math.min(n - 1, Math.max(0, i))]);
  const fuera: V3[] = [];
  if (suave) {
    const tramos = cerrado ? n : n - 1;
    for (let i = 0; i < tramos; i++) {
      const [p0, p1, p2, p3] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
      const largo = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
      const pasos = Math.min(28, Math.max(6, Math.ceil(largo * 14)));
      for (let k = 0; k < pasos; k++) {
        const t = k / pasos;
        fuera.push([0, 1, 2].map((e) => 0.5 * (2 * p1[e] + (p2[e] - p0[e]) * t + (2 * p0[e] - 5 * p1[e] + 4 * p2[e] - p3[e]) * t * t + (3 * p1[e] - p0[e] - 3 * p2[e] + p3[e]) * t ** 3)) as V3);
      }
    }
    if (!cerrado) fuera.push(por[n - 1]);
    return fuera;
  }
  for (let i = 0; i < n; i++) {
    const b = por[i];
    if ((!cerrado && (i === 0 || i === n - 1)) || codo <= 0) {
      fuera.push(b);
      continue;
    }
    const [a, c] = [en(i - 1), en(i + 1)];
    const hacia = (q: V3): [V3, number] => {
      const d: V3 = [q[0] - b[0], q[1] - b[1], q[2] - b[2]];
      const l = Math.hypot(...d);
      return [[d[0] / l, d[1] / l, d[2] / l], l];
    };
    const [[u, lu], [v, lv]] = [hacia(a), hacia(c)];
    const d = Math.min(codo, lu * 0.49, lv * 0.49);
    // Un arco de verdad: con la curva de Bézier de peso racional.
    const medio = Math.acos(Math.min(1, Math.max(-1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) / 2;
    const w = Math.sin(medio);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const [q0, q1, q2] = [(1 - t) ** 2, 2 * t * (1 - t) * w, t * t];
      const s = q0 + q1 + q2;
      fuera.push([0, 1, 2].map((e) => (q0 * (b[e] + u[e] * d) + q1 * b[e] + q2 * (b[e] + v[e] * d)) / s) as V3);
    }
  }
  return fuera;
}

/** La piel de un tubo por un camino, con su radio en cada punto: marcos que no se retuercen. */
function piel(camino: V3[], radio: (t: number) => number, cerrado: boolean, lados: number, plano = 1): { pos: number[]; tri: number[] } {
  const n = camino.length;
  const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const punto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const uno = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const tangente = (i: number) => uno(resta(camino[cerrado ? (i + 1) % n : Math.min(n - 1, i + 1)], camino[cerrado ? (i + n - 1) % n : Math.max(0, i - 1)]));
  const t0 = tangente(0);
  let nor = uno(cruz(t0, Math.abs(t0[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const marcos: [V3, V3][] = [];
  for (let i = 0; i < n; i++) {
    const t = tangente(i);
    const d = punto(nor, t);
    nor = uno([nor[0] - t[0] * d, nor[1] - t[1] * d, nor[2] - t[2] * d]);
    marcos.push([nor, cruz(t, nor)]);
  }
  // En un camino cerrado, el giro que sobra se reparte entre todos.
  let sobra = 0;
  if (cerrado) {
    const t = tangente(0);
    const d = punto(nor, t);
    const ult = uno([nor[0] - t[0] * d, nor[1] - t[1] * d, nor[2] - t[2] * d]);
    sobra = Math.atan2(punto(ult, marcos[0][1]), punto(ult, marcos[0][0]));
  }
  const pos: number[] = [];
  const tri: number[] = [];
  for (let i = 0; i < n; i++) {
    const [u, v] = marcos[i];
    const r = radio(n > 1 ? i / (n - 1) : 0);
    for (let k = 0; k < lados; k++) {
      const a = (2 * Math.PI * k) / lados - (sobra * i) / n;
      const [c, s] = [Math.cos(a) * r, Math.sin(a) * r * plano];
      pos.push(camino[i][0] + u[0] * c + v[0] * s, camino[i][1] + u[1] * c + v[1] * s, camino[i][2] + u[2] * c + v[2] * s);
    }
  }
  const tramos = cerrado ? n : n - 1;
  for (let i = 0; i < tramos; i++)
    for (let k = 0; k < lados; k++) {
      const [a, b] = [i * lados + k, i * lados + ((k + 1) % lados)];
      const [c, d] = [((i + 1) % n) * lados + k, ((i + 1) % n) * lados + ((k + 1) % lados)];
      tri.push(a, b, d, a, d, c);
    }
  if (!cerrado) {
    const [p, q] = [pos.length / 3, pos.length / 3 + 1];
    pos.push(...camino[0], ...camino[n - 1]);
    for (let k = 0; k < lados; k++) tri.push(p, (k + 1) % lados, k, q, (n - 1) * lados + k, (n - 1) * lados + ((k + 1) % lados));
  }
  return { pos, tri };
}

export class Taller {
  private w: ManifoldToplevel;
  private organos: Record<string, Organo>;
  /** `organos`: las demás piezas vivas del objeto, para lo que va pegado a ellas. */
  constructor(w: ManifoldToplevel, organos: Record<string, Organo> = {}) {
    this.w = w;
    this.organos = organos;
  }

  private solido(pos: number[], tri: number[]): Manifold {
    const { Manifold: M, Mesh: Me } = this.w;
    const malla = new Me({ numProp: 3, vertProperties: new Float32Array(pos), triVerts: new Uint32Array(tri) });
    malla.merge();
    return new M(malla);
  }

  private prisma(contorno: V2[], huecos: V2[][], alto: number, bisel: number, gira = 0): Manifold {
    const { CrossSection: C } = this.w;
    const lisa = () => new C([contorno, ...huecos.map((h) => h.toReversed())], "Positive").extrude(alto, 0, gira, [1, 1], true);
    if (bisel <= 0) return lisa();
    const b = Math.min(bisel, alto * 0.45);
    // El hueco va al revés: meterlo es agrandarlo.
    const anillos = [contorno, ...huecos.map((h) => h.toReversed())];
    const capas: { z: number; ps: V2[][] }[] = [];
    // Cada capa: cuánto entra y a qué altura, por un cuarto de círculo.
    const cuartos = [0, 30, 60, 90].map((g) => g * RAD);
    for (const g of cuartos) capas.push({ z: -alto / 2 + b * (1 - Math.cos(g)), ps: anillos.map((r) => mete(r, b * (1 - Math.sin(g)))) });
    for (const g of cuartos.toReversed()) capas.push({ z: alto / 2 - b * (1 - Math.cos(g)), ps: anillos.map((r) => mete(r, b * (1 - Math.sin(g)))) });
    const n = anillos.reduce((s, r) => s + r.length, 0);
    const pos: number[] = [];
    for (const { z, ps } of capas) for (const r of ps) for (const p of r) pos.push(p[0], p[1], z);
    const tri: number[] = [];
    try {
      const tapa = this.w.triangulate(capas[0].ps);
      for (const [a, b_, c] of tapa) tri.push(a, c, b_, (capas.length - 1) * n + a, (capas.length - 1) * n + b_, (capas.length - 1) * n + c);
      for (let k = 0; k < capas.length - 1; k++) {
        let o = 0;
        for (const r of anillos) {
          for (let i = 0; i < r.length; i++) {
            const [a, b_] = [k * n + o + i, k * n + o + ((i + 1) % r.length)];
            tri.push(a, b_, b_ + n, a, b_ + n, a + n);
          }
          o += r.length;
        }
      }
      const m = this.solido(pos, tri);
      if (m.status() === "NoError" && m.volume() > 0) return m;
    } catch {
      // Un bisel más grande que el detalle se cruza consigo mismo: la pieza sale sin él.
    }
    return lisa();
  }

  private torno(perfil: V2[], arco = 360): Manifold {
    // El perfil es [radio, altura]; `revolve` gira alrededor de y y deja la altura en z.
    const ps = area(perfil) < 0 ? perfil.toReversed() : perfil;
    const r = Math.max(...ps.map((p) => p[0]));
    return this.w.Manifold.revolve(new this.w.CrossSection([ps], "Positive"), Math.round(vueltas(r) * 1.25), arco);
  }

  private cruda(f: Forma): Manifold {
    const { Manifold: M } = this.w;
    switch (f.forma) {
      case "prisma":
        return this.prisma(dibujo(f.contorno), (f.huecos ?? []).map(dibujo), f.alto, f.bisel ?? 0, f.gira_arriba ?? 0);
      case "cilindro": {
        const [h, r, s] = [f.alto / 2, f.r, f.r2 ?? f.r];
        const b = Math.min(f.bisel ?? 0, f.alto * 0.45, Math.min(r, s) * 0.9 || 0);
        const ps: V2[] = [
          [0, -h],
          [r, -h],
          [s, h],
          [0, h],
        ];
        return this.torno(b > 0 ? redondea(ps, [0, b, b, 0]) : ps);
      }
      case "torno":
        return this.torno(f.radio ? redondea(f.perfil, f.radio) : f.perfil, f.arco);
      case "esfera":
        return M.sphere(f.r, vueltas(f.r));
      case "tubo": {
        const camino = recorrido(f.por, f.codo ?? 0, f.cerrado ?? false, f.suave ?? false);
        const lados = Math.min(72, Math.max(14, Math.round(vueltas(Math.max(f.r, f.r2 ?? 0)) * 1.4 - 14)));
        const de = (a: number, b: number) => (t: number) => a + (b - a) * t;
        const hacer = (a: number, b: number, c: V3[]) => {
          const { pos, tri } = piel(c, de(a, b), f.cerrado ?? false, lados, f.plano ?? 1);
          return this.solido(pos, tri);
        };
        const lleno = hacer(f.r, f.r2 ?? f.r, camino);
        if (!f.hueco) return lleno;
        // El hueco sobresale por las puntas, para que queden abiertas.
        const sale = (p: V3, q: V3): V3 => {
          const l = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) || 1;
          return [0, 1, 2].map((e) => p[e] + ((p[e] - q[e]) / l) * 0.02) as V3;
        };
        const largo = f.cerrado ? camino : [sale(camino[0], camino[1]), ...camino, sale(camino[camino.length - 1], camino[camino.length - 2])];
        return lleno.subtract(hacer(f.hueco, f.hueco * ((f.r2 ?? f.r) / f.r), largo));
      }
      case "muelle": {
        const pasos = Math.max(24, Math.ceil(f.vueltas * 22));
        const planas = f.planas === false ? 0 : 0.9;
        const camino: V3[] = [];
        for (let i = 0; i <= pasos; i++) {
          const v = (f.vueltas * i) / pasos;
          // Las vueltas de las puntas se apoyan planas, como en un muelle de compresión.
          const sube = (x: number) => Math.min(1, Math.max(0, (x - planas) / Math.max(0.01, f.vueltas - 2 * planas)));
          const h = f.hilo * Math.min(v, planas) * 2.05 + f.hilo * Math.max(0, v - (f.vueltas - planas)) * 2.05;
          const libre = f.alto - f.hilo * 2 - f.hilo * planas * 4.1;
          const r = f.r + ((f.r2 ?? f.r) - f.r) * (i / pasos);
          camino.push([(r - f.hilo) * Math.cos(v * 2 * Math.PI), (r - f.hilo) * Math.sin(v * 2 * Math.PI), -f.alto / 2 + f.hilo + h + libre * sube(v)]);
        }
        const { pos, tri } = piel(camino, () => f.hilo, false, 10);
        return this.solido(pos, tri);
      }
      case "rosca": {
        const hondo = f.hondo ?? f.paso * 0.55;
        const pasos = Math.max(16, Math.ceil((f.alto / f.paso) * 24));
        const camino: V3[] = [];
        for (let i = 0; i <= pasos; i++) {
          const z = -f.alto / 2 + (f.alto * i) / pasos;
          const a = (z / f.paso) * 2 * Math.PI;
          camino.push([(f.r - hondo * 0.35) * Math.cos(a), (f.r - hondo * 0.35) * Math.sin(a), z]);
        }
        const { pos, tri } = piel(camino, (t) => f.paso * 0.4 * Math.min(1, t * 14 + 0.1, (1 - t) * 14 + 0.1), false, 6);
        return this.torno([[0, -f.alto / 2], [f.r - hondo * 0.6, -f.alto / 2], [f.r - hondo * 0.6, f.alto / 2], [0, f.alto / 2]]).add(this.solido(pos, tri));
      }
      case "tornillo": {
        const c = f.cabeza ?? f.r * 1.9;
        const h = f.r * 1.15;
        const cabeza = this.torno(redondea([[0, 0], [c, 0], [c, h], [0, h]], [0, c * 0.08, c * 0.22, 0]));
        const cana = this.torno([[0, -f.alto], [f.r * 0.85, -f.alto], [f.r, -f.alto + f.r * 0.2], [f.r, 0.01], [0, 0.01]]);
        const que = f.ranura ?? "hexagonal";
        const corte =
          que === "hexagonal"
            ? M.cylinder(h, c * 0.52, c * 0.52, 6, false).translate([0, 0, h * 0.42])
            : que === "recta"
              ? M.cube([c * 3, c * 0.24, h], true).translate([0, 0, h * 1.02])
              : M.cube([c * 1.3, c * 0.24, h], true).add(M.cube([c * 0.24, c * 1.3, h], true)).translate([0, 0, h * 0.98]);
        return cabeza.add(cana).subtract(corte);
      }
      case "organo": {
        const { valor, caja, fino } = campo(f);
        return M.levelSet((p: V3) => -valor(p[0], p[1], p[2]), { min: caja[0], max: caja[1] }, fino, 0);
      }
      case "vasos": {
        const { valor } = campo({ ...this.organos[f.sobre], relieve: undefined });
        const pega = ([x, y, z]: V3, sale: number): V3 => {
          for (let i = 0; i < 12; i++) {
            const d = valor(x, y, z) - sale;
            const e = 0.01;
            const g = [valor(x + e, y, z) - valor(x - e, y, z), valor(x, y + e, z) - valor(x, y - e, z), valor(x, y, z + e) - valor(x, y, z - e)];
            const l = Math.hypot(...g) || 1;
            const paso = Math.max(-0.25, Math.min(0.25, d));
            [x, y, z] = [x - (g[0] / l) * paso, y - (g[1] / l) * paso, z - (g[2] / l) * paso];
          }
          return [x, y, z];
        };
        const ramas = f.ramas.map((r) => {
          const fino = recorrido(r.map((p): V3 => [p[0], p[1], p[2]]), 0, false, true);
          const radio = (t: number) => {
            const x = Math.min(0.9999, Math.max(0, t)) * (r.length - 1);
            const i = Math.floor(x);
            return r[i][3] + (r[i + 1][3] - r[i][3]) * (x - i);
          };
          let puntos = fino.map((p, i) => pega(p, radio(i / (fino.length - 1)) * (f.asoma ?? 0.35)));
          // Un vaso no hace esquinas: lo que la piel le quiebra, se suaviza.
          for (let v = 0; v < 6; v++) puntos = puntos.map((p, i) => (i && i < puntos.length - 1 ? ([0, 1, 2].map((e) => (puntos[i - 1][e] + 2 * p[e] + puntos[i + 1][e]) / 4) as V3) : p));
          const { pos, tri } = piel(puntos, radio, false, 14);
          return this.solido(pos, tri);
        });
        return M.union(ramas);
      }
      case "pantalla": {
        // La superficie más lisa que pasa por sus puntos (la de una lámina fina doblada), sobre una rejilla.
        const z = lamina(f.puntos);
        const [n, L] = [56, f.lado];
        const pos: number[] = [];
        const tri: number[] = [];
        for (const fondo of [false, true]) for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
          const [x, y] = [-L + (2 * L * i) / n, -L + (2 * L * j) / n];
          pos.push(x, y, fondo ? L * 2 : Math.max(-L, Math.min(L, z(x, y))));
        }
        const m = (n + 1) ** 2;
        const en = (i: number, j: number) => i * (n + 1) + j;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            const [a, b, c, d] = [en(i, j), en(i + 1, j), en(i + 1, j + 1), en(i, j + 1)];
            tri.push(a, c, b, a, d, c, a + m, b + m, c + m, a + m, c + m, d + m);
          }
        const canto = (a: number, b: number) => tri.push(a, b, b + m, a, b + m, a + m);
        for (let k = 0; k < n; k++) {
          canto(en(k, 0), en(k + 1, 0));
          canto(en(n, k), en(n, k + 1));
          canto(en(n - k, n), en(n - k - 1, n));
          canto(en(0, n - k), en(0, n - k - 1));
        }
        return this.solido(pos, tri);
      }
      case "valvula":
      case "cuerdas":
        throw new Error("una válvula va sola en su pieza: no se funde ni se resta con otras formas");
      case "grupo":
        return M.union([]);
    }
  }

  hacer(f: Forma): Manifold {
    const { Manifold: M } = this.w;
    const pon = (m: Manifold) => {
      if (f.escala !== undefined) m = m.scale(f.escala);
      if (f.eje === "x") m = m.rotate([0, 90, 0]);
      if (f.eje === "y") m = m.rotate([-90, 0, 0]);
      if (f.gira) m = m.rotate(f.gira);
      return f.en ? m.translate(f.en) : m;
    };
    // Primero se pone la forma en su sitio; lo que se le suma y se le quita va ya en las medidas de la pieza.
    const grupo = f.forma === "grupo";
    let m = grupo ? this.cruda(f) : pon(this.cruda(f));
    if (f.mas) m = M.union([m, ...f.mas.map((x) => this.hacer(x))]);
    if (f.comun) for (const x of f.comun) m = m.intersect(this.hacer(x));
    if (f.menos) m = M.difference([m, ...f.menos.map((x) => this.hacer(x))]);
    if (grupo) m = pon(m);
    if (f.espejo) m = m.add(m.mirror(f.espejo === "x" ? [1, 0, 0] : f.espejo === "y" ? [0, 1, 0] : [0, 0, 1]));
    if (f.copias) {
      const { n, eje = "z", paso, arco = 360 } = f.copias;
      m = M.union(
        Array.from({ length: n }, (_, k) => {
          if (paso) return m.translate([paso[0] * k, paso[1] * k, paso[2] * k]);
          const g = (arco * k) / n;
          return m.rotate([eje === "x" ? g : 0, eje === "y" ? g : 0, eje === "z" ? g : 0]);
        }),
      );
    }
    return m;
  }

  /** La pieza lista para dibujar. Una arista de más de `duro` grados se ve viva; las demás, lisas. */
  malla(f: Forma): Malla {
    if (f.forma === "valvula" || f.forma === "cuerdas") {
      const d = f.forma === "valvula" ? hojas(f) : cuerdas(f);
      const [pos, pos2, idx] = [new Float32Array(d.pos), new Float32Array(d.pos2), new Uint32Array(d.idx)];
      return { pos, nor: lisas(pos, idx), pos2, nor2: lisas(pos2, idx), idx, ...caja([pos, pos2]) };
    }
    return this.deSolido(this.hacer(f), durezaDe(f));
  }

  private deSolido(m: Manifold, duro: number, tajo = -1): Malla {
    const malla = m.getMesh();
    // Los triángulos que puso la pantalla del corte van al final: se pintan como la cara cortada.
    const [suyos, capa]: number[][] = [[], []];
    for (let r = 0; r < malla.runOriginalID.length; r++)
      for (let k = malla.runIndex[r]; k < malla.runIndex[r + 1]; k++) (malla.runOriginalID[r] === tajo ? capa : suyos).push(malla.triVerts[k]);
    const n = normales({ vertProperties: malla.vertProperties, numProp: malla.numProp, triVerts: new Uint32Array([...suyos, ...capa]) }, duro);
    return { ...n, ...caja([n.pos]), ...(capa.length ? { capa: suyos.length } : {}) };
  }

  /** La pieza partida por una pantalla: lo que queda detrás y lo que sale por delante. Nada si no la toca. */
  parte(f: Forma, pantalla: Forma): { atras?: Malla; frente?: Malla } | null {
    if (f.forma === "valvula" || f.forma === "cuerdas") return null;
    const corta = this.hacer(pantalla).asOriginal();
    const [frente, atras] = this.hacer(f).asOriginal().split(corta);
    if (frente.isEmpty()) return null;
    const de = (m: Manifold) => (m.isEmpty() ? undefined : this.deSolido(m, durezaDe(f), corta.originalID()));
    return { atras: de(atras), frente: de(frente) };
  }
}

const durezaDe = (f: Forma) => (f.forma === "organo" || f.forma === "vasos" ? 60 : 32);
function caja(ps: Float32Array[]): { min: V3; max: V3 } {
  const [min, max]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const p of ps)
    for (let i = 0; i < p.length; i++) {
      min[i % 3] = Math.min(min[i % 3], p[i]);
      max[i % 3] = Math.max(max[i % 3], p[i]);
    }
  return { min, max };
}
function lisas(pos: Float32Array, idx: Uint32Array): Float32Array {
  const nor = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const u = [0, 1, 2].map((e) => pos[b + e] - pos[a + e]);
    const v = [0, 1, 2].map((e) => pos[c + e] - pos[a + e]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const p of [a, b, c]) for (let e = 0; e < 3; e++) nor[p + e] += n[e];
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1;
    for (let e = 0; e < 3; e++) nor[i + e] /= l;
  }
  return nor;
}

/** La lámina fina que pasa por esos puntos (`z` según `x`, `y`): la forma que toma una placa que se dobla lo menos posible. */
export function lamina(ps: V3[]): (x: number, y: number) => number {
  const n = ps.length;
  const U = (d2: number) => (d2 > 1e-12 ? d2 * Math.log(d2) : 0);
  const a: number[][] = ps.map((p, i) => [...ps.map((q, j) => U((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) + (i === j ? 0.02 : 0)), 1, p[0], p[1], p[2]]);
  for (const f of [() => 1, (p: V3) => p[0], (p: V3) => p[1]]) a.push([...ps.map((p) => f(p)), 0, 0, 0, 0]);
  const m = n + 3;
  for (let c = 0; c < m; c++) {
    let mejor = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(a[r][c]) > Math.abs(a[mejor][c])) mejor = r;
    [a[c], a[mejor]] = [a[mejor], a[c]];
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const k = a[r][c] / a[c][c];
      if (k) for (let q = c; q <= m; q++) a[r][q] -= k * a[c][q];
    }
  }
  const w = a.map((f, i) => f[m] / f[i]);
  return (x, y) => ps.reduce((s, p, i) => s + w[i] * U((x - p[0]) ** 2 + (y - p[1]) ** 2), 0) + w[n] + w[n + 1] * x + w[n + 2] * y;
}

/** Las normales de cada esquina, pesadas por el área de sus caras: una cara grande junto a un bisel se queda plana. */
export function normales(malla: Pick<Mesh, "vertProperties" | "triVerts" | "numProp">, duro: number): { pos: Float32Array; nor: Float32Array; idx: Uint32Array } {
  const { vertProperties: v, triVerts: t, numProp: q } = malla;
  const nt = t.length / 3;
  const nv = v.length / q;
  const cara = new Float64Array(nt * 4);
  const cuantas = new Uint32Array(nv + 1);
  for (let i = 0; i < nt; i++) {
    const [a, b, c] = [t[i * 3] * q, t[i * 3 + 1] * q, t[i * 3 + 2] * q];
    const [ux, uy, uz] = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]];
    const [wx, wy, wz] = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
    const [x, y, z] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const l = Math.hypot(x, y, z);
    cara.set(l > 0 ? [x / l, y / l, z / l, l] : [0, 0, 0, 0], i * 4);
    for (let k = 0; k < 3; k++) cuantas[t[i * 3 + k] + 1]++;
  }
  for (let i = 0; i < nv; i++) cuantas[i + 1] += cuantas[i];
  const de = new Uint32Array(nt * 3);
  const va = cuantas.slice(0, nv);
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) de[va[t[i * 3 + k]]++] = i;
  const cos = Math.cos(duro * RAD);
  const pos: number[] = [];
  const nor: number[] = [];
  const idx = new Uint32Array(nt * 3);
  const vistas = new Map<number, [number, number, number, number][]>();
  for (let i = 0; i < nt; i++) {
    const [fx, fy, fz] = [cara[i * 4], cara[i * 4 + 1], cara[i * 4 + 2]];
    for (let k = 0; k < 3; k++) {
      const p = t[i * 3 + k];
      let [x, y, z] = [0, 0, 0];
      for (let e = cuantas[p]; e < cuantas[p + 1]; e++) {
        const o = de[e] * 4;
        if (cara[o] * fx + cara[o + 1] * fy + cara[o + 2] * fz >= cos) {
          x += cara[o] * cara[o + 3];
          y += cara[o + 1] * cara[o + 3];
          z += cara[o + 2] * cara[o + 3];
        }
      }
      const l = Math.hypot(x, y, z) || 1;
      [x, y, z] = [x / l, y / l, z / l];
      let suyas = vistas.get(p);
      if (!suyas) vistas.set(p, (suyas = []));
      let ya = suyas.find((s) => s[0] * x + s[1] * y + s[2] * z > 0.9995);
      if (!ya) {
        ya = [x, y, z, pos.length / 3];
        suyas.push(ya);
        pos.push(v[p * q], v[p * q + 1], v[p * q + 2]);
        nor.push(x, y, z);
      }
      idx[i * 3 + k] = ya[3];
    }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx };
}
