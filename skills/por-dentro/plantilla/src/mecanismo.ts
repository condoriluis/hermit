/**
 * Dónde está cada pieza en cada momento. Unas pocas variables mueven el objeto entero (`giro`, `llave`…, en vueltas o de 0 a
 * 1), y cada pieza las sigue por la relación que tiene de verdad: los dientes de su engranaje, el radio de su manivela, la
 * forma de su leva, el perfil de la llave que la empuja. Son funciones puras: lo mismo de entrada da la misma postura.
 */
import { alzada, dibujo, type Contorno, type Forma, type V2, type V3 } from "./formas";

/** `con`: la variable que la mueve; `por`, cuánto; `mas`, desde dónde. `tabla` son pares [variable, valor]. */
type Segun = { con: string; por?: number; mas?: number; tabla?: [number, number][]; vuelve?: boolean };
export type Mueve =
  | ({ gira: "x" | "y" | "z"; en?: V3 } & Segun)
  | ({ desliza: V3 } & Segun)
  /** Gira en contra de otra rueda, según los dientes de las dos. */
  | { engrana: string }
  /** El pistón de una manivela: `manivela` es su radio, `biela` su largo; corre por y. */
  | ({ piston: { manivela: number; biela: number } } & Segun)
  /** La biela: su pie va con el pistón y su cabeza con la muñequilla. El origen de la pieza es el pie. */
  | ({ biela: { manivela: number; biela: number } } & Segun)
  /** Lo que empuja una leva, a lo largo de `hacia`. `punta`: a qué vuelta del árbol le toca. */
  | ({ leva: { alza: number; abre: number; punta: number }; hacia: V3 } & Segun)
  /** Lo que apoya su punta en el borde de otra pieza que se mueve: el perno sobre la llave. */
  | { apoya: { sobre: string; tope: number; punta?: number }; hacia: V3 };

export type Pieza = {
  nombre: string;
  material: string;
  color?: string;
  solido: Forma;
  en?: V3;
  gira?: V3;
  padre?: string;
  mueve?: Mueve[];
  /** Cuánto se aparta al abrir el objeto, y en qué turno (de 0 a 1). */
  estalla?: V3;
  turno?: number;
  /** Un muelle: va de su sitio hasta el final de otra pieza (`largo` es lo que mide esa), y se comprime con ella. */
  estira?: { hasta: string; largo: number; eje: "x" | "y" | "z"; mide: number } | ({ leva: { alza: number; abre: number; punta: number }; mide: number } & Segun);
  /** Una cadena: `n` eslabones que dan la vuelta a esas ruedas, con la velocidad de la primera. */
  cadena?: { ruedas: string[]; paso: number; n: number };
  /** Con `false`, el corte la deja entera: ejes, pernos, muelles y tornillos no se cortan en un plano. */
  corta?: boolean;
  /** La cáscara: lo que se ve de fantasma cuando se mira dentro. */
  cascara?: boolean;
  fuente?: string;
};
export type Objeto = {
  nombre: string;
  variables: Record<string, number>;
  piezas: Record<string, Pieza>;
  [otro: string]: unknown;
};

export type M4 = number[]; // por columnas, como three
export const UNO: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function por(a: M4, b: M4): M4 {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) r[c * 4 + f] += a[k * 4 + f] * b[c * 4 + k];
  return r;
}
export const lleva = ([x, y, z]: V3): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export function gira(eje: "x" | "y" | "z", g: number): M4 {
  const [c, s] = [Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)];
  if (eje === "x") return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  if (eje === "y") return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}
export const punto = (m: M4, [x, y, z]: V3): V3 => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

const suave = (t: number) => t * t * (3 - 2 * t);

/** Lo que vale una relación con las variables de ahora. */
export function vale(s: Segun, v: Record<string, number>): number {
  let x = v[s.con] ?? 0;
  if (s.tabla) {
    const t = s.tabla;
    if (s.vuelve) x = ((x % 1) + 1) % 1;
    if (x <= t[0][0]) x = t[0][1];
    else if (x >= t[t.length - 1][0]) x = t[t.length - 1][1];
    else {
      const i = t.findIndex((p) => p[0] > x);
      const [a, b] = [t[i - 1], t[i]];
      x = a[1] + (b[1] - a[1]) * suave((x - a[0]) / (b[0] - a[0]));
    }
  }
  return x * (s.por ?? 1) + (s.mas ?? 0);
}

const contornoDe = (f: Forma): Contorno | null => (f.forma === "prisma" ? f.contorno : null);
/** Los dientes de una rueda, estén en su contorno o en una parte suya. */
export function dientes(f: Forma): number | null {
  const c = contornoDe(f);
  if (c && "engranaje" in c) return c.engranaje.dientes;
  if (c && "cadena" in c) return c.cadena.dientes;
  if (c && "escape" in c) return c.escape.dientes;
  for (const x of f.mas ?? []) {
    const d = dientes(x);
    if (d) return d;
  }
  return null;
}

/** El ángulo de la manivela, la altura del pistón y lo que se inclina la biela: el triángulo de verdad. */
export function manivela(vueltas: number, r: number, l: number) {
  const a = vueltas * 2 * Math.PI;
  const [x, y] = [r * Math.sin(a), r * Math.cos(a)];
  return { x, y, piston: y + Math.sqrt(l * l - x * x), inclina: (Math.asin(x / l) * 180) / Math.PI };
}

/** Lo alto que llega un contorno en `y` por su lado de +x, con una punta de 45 grados de ancho `punta`. */
export function borde(ps: V2[], y: number, punta: number): number {
  let m = -Infinity;
  for (let k = -4; k <= 4; k++) {
    const dy = (punta * k) / 4;
    for (let i = 0; i < ps.length; i++) {
      const [a, b] = [ps[i], ps[(i + 1) % ps.length]];
      if (a[1] === b[1] || (y + dy - a[1]) * (y + dy - b[1]) > 0) continue;
      const x = a[0] + ((b[0] - a[0]) * (y + dy - a[1])) / (b[1] - a[1]);
      m = Math.max(m, x - Math.abs(dy));
    }
  }
  return m;
}

const bordes = new WeakMap<Pieza, V2[]>();

/** El camino de una cadena tensa por fuera de sus ruedas: arcos y rectas. Las ruedas van en el sentido del reloj. */
export function vuelta(ruedas: { x: number; y: number; r: number }[]) {
  const n = ruedas.length;
  // De una rueda a la siguiente, la recta que toca a las dos por fuera.
  const rectas = ruedas.map((a, i) => {
    const b = ruedas[(i + 1) % n];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const d = Math.hypot(dx, dy);
    const g = Math.atan2(dy, dx) + Math.PI / 2 - Math.asin((b.r - a.r) / d) * -1;
    return { g, p: [a.x + a.r * Math.cos(g), a.y + a.r * Math.sin(g)], q: [b.x + b.r * Math.cos(g), b.y + b.r * Math.sin(g)] };
  });
  const tramos: { largo: number; en: (s: number) => [number, number, number] }[] = [];
  for (let i = 0; i < n; i++) {
    const t = rectas[i];
    const largo = Math.hypot(t.q[0] - t.p[0], t.q[1] - t.p[1]);
    const rumbo = Math.atan2(t.q[1] - t.p[1], t.q[0] - t.p[0]);
    tramos.push({ largo, en: (s) => [t.p[0] + Math.cos(rumbo) * s, t.p[1] + Math.sin(rumbo) * s, rumbo] });
    const c = ruedas[(i + 1) % n];
    const sig = rectas[(i + 1) % n].g;
    const abarca = (((t.g - sig) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    tramos.push({ largo: abarca * c.r, en: (s) => [c.x + c.r * Math.cos(t.g - s / c.r), c.y + c.r * Math.sin(t.g - s / c.r), t.g - s / c.r - Math.PI / 2] });
  }
  const largo = tramos.reduce((s, t) => s + t.largo, 0);
  const en = (s: number): [number, number, number] => {
    let x = ((s % largo) + largo) % largo;
    for (const t of tramos) {
      if (x <= t.largo) return t.en(x);
      x -= t.largo;
    }
    return tramos[0].en(0);
  };
  return { largo, en };
}

/** El radio en que asienta el rodillo de una cadena en esa rueda. */
const radioDe = (f: Forma): number => {
  const c = contornoDe(f);
  if (c && "cadena" in c) return c.cadena.paso / (2 * Math.sin(Math.PI / c.cadena.dientes));
  return Math.max(0, ...(f.mas ?? []).map(radioDe));
};

/** La postura de todas las piezas, sin abrir el objeto. */
export function postura(o: Objeto, variables: Record<string, number>): Record<string, M4> {
  const v = { ...o.variables, ...variables };
  const hechas: Record<string, M4> = {};
  const giros: Record<string, number> = {};
  const angulo = (id: string): number => {
    if (id in giros) return giros[id];
    const p = o.piezas[id];
    const m = p.mueve?.find((x) => "engrana" in x || "gira" in x);
    if (!m) return (giros[id] = 0);
    if ("engrana" in m) {
      const otra = o.piezas[m.engrana];
      const [z1, z2] = [dientes(p.solido) ?? 1, dientes(otra.solido) ?? 1];
      // Un diente de una entra en el hueco de la otra, estén donde estén.
      const [a, b] = [p.en ?? [0, 0, 0], otra.en ?? [0, 0, 0]];
      const hacia = (Math.atan2(a[1] - b[1], a[0] - b[0]) * 180) / Math.PI;
      const g2 = angulo(m.engrana);
      return (giros[id] = hacia + 180 + 180 / z1 - ((g2 - hacia) * z2) / z1);
    }
    return (giros[id] = "gira" in m ? vale({ ...m, por: (m.por ?? 1) * 360 }, v) : 0);
  };
  const quieta = (id: string, movida: boolean): V3 => {
    const p = o.piezas[id];
    const m = movida ? local(id) : lleva(p.en ?? [0, 0, 0]);
    const [x, y, z] = p.padre ? quieta(p.padre, true) : [0, 0, 0];
    return [m[12] + x, m[13] + y, m[14] + z];
  };
  const local = (id: string): M4 => {
    const p = o.piezas[id];
    let m = lleva(p.en ?? [0, 0, 0]);
    for (const x of p.mueve ?? []) {
      if ("engrana" in x) m = por(m, gira("z", angulo(id)));
      else if ("gira" in x) {
        const g = gira(x.gira, vale({ ...x, por: (x.por ?? 1) * 360 }, v));
        m = por(m, x.en ? por(por(lleva(x.en), g), lleva([-x.en[0], -x.en[1], -x.en[2]])) : g);
      } else if ("desliza" in x) {
        const k = vale(x, v);
        m = por(m, lleva([x.desliza[0] * k, x.desliza[1] * k, x.desliza[2] * k]));
      } else if ("piston" in x) m = por(m, lleva([0, manivela(vale(x, v), x.piston.manivela, x.piston.biela).piston, 0]));
      else if ("biela" in x) {
        const q = manivela(vale(x, v), x.biela.manivela, x.biela.biela);
        m = por(m, por(lleva([0, q.piston, 0]), gira("z", q.inclina)));
      } else if ("leva" in x) {
        const k = alzada((vale(x, v) - x.leva.punta) * 360, x.leva);
        m = por(m, lleva([x.hacia[0] * k, x.hacia[1] * k, x.hacia[2] * k]));
      } else if ("apoya" in x) {
        const otra = o.piezas[x.apoya.sobre];
        const c = contornoDe(otra.solido);
        if (!c) continue;
        let ps = bordes.get(otra);
        if (!ps) bordes.set(otra, (ps = dibujo(c)));
        // En las medidas del objeto y sin lo que giran las dos juntas: cada una, donde la ponen ella y sus padres.
        const sitio = quieta(x.apoya.sobre, true);
        const yo = quieta(id, false);
        const k = Math.max(x.apoya.tope, borde(ps, yo[1] - sitio[1], x.apoya.punta ?? 0.1) + sitio[0]);
        m = por(m, lleva([x.hacia[0] * k, x.hacia[1] * k, x.hacia[2] * k]));
      }
    }
    if (p.gira) m = por(m, por(por(gira("z", p.gira[2]), gira("y", p.gira[1])), gira("x", p.gira[0])));
    if (p.estira && "leva" in p.estira) {
      const k: M4 = [...UNO];
      k[5] = 1 - alzada((vale(p.estira, v) - p.estira.leva.punta) * 360, p.estira.leva) / p.estira.mide;
      m = por(m, k);
    } else if (p.estira) {
      const { hasta, largo, eje, mide } = p.estira;
      const e = "xyz".indexOf(eje);
      const otra = local(hasta)[12 + e];
      const hacia = Math.sign(otra - m[12 + e]);
      const s = (Math.abs(otra - m[12 + e]) - (hacia < 0 ? largo : 0)) / mide;
      const k: M4 = [...UNO];
      k[e * 5] = s;
      m = por(m, k);
    }
    return m;
  };
  const mundo = (id: string): M4 => {
    if (hechas[id]) return hechas[id];
    const p = o.piezas[id];
    return (hechas[id] = p.padre ? por(mundo(p.padre), local(id)) : local(id));
  };
  for (const [id, p] of Object.entries(o.piezas)) {
    mundo(id);
    if (!p.cadena) continue;
    const ruedas = p.cadena.ruedas.map((q) => ({ x: o.piezas[q].en?.[0] ?? 0, y: o.piezas[q].en?.[1] ?? 0, r: radioDe(o.piezas[q].solido) }));
    const { largo, en } = vuelta(ruedas);
    const primera = p.cadena.ruedas[0];
    const corre = (-angulo(primera) * Math.PI * ruedas[0].r) / 180;
    for (let k = 0; k < p.cadena.n; k++) {
      const [x, y, g] = en(corre + (largo * k) / p.cadena.n);
      hechas[`${id}#${k}`] = por(lleva([x, y, 0]), gira("z", (g * 180) / Math.PI));
    }
  }
  return hechas;
}

/** Cuánto se ha apartado cada pieza con el objeto abierto a `k` (0 a 1): salen por turnos, no todas a la vez. */
export function apartada(p: Pieza, k: number): V3 {
  const t = p.turno ?? 0;
  const largo = 0.55;
  const x = Math.min(1, Math.max(0, (k - t * (1 - largo)) / largo));
  const s = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
  const [a, b, c] = p.estalla ?? [0, 0, 0];
  return [a * s, b * s, c * s];
}
