/**
 * Dónde está cada pieza en cada momento. Unas pocas variables mueven el objeto entero (`giro`, `llave`…, en vueltas o de 0 a
 * 1), y cada pieza las sigue por la relación que tiene de verdad: los dientes de su engranaje, el radio de su manivela, la
 * forma de su leva, el perfil de la llave que la empuja. Son funciones puras: lo mismo de entrada da la misma postura.
 */
import { alzada, dibujo, type Contorno, type Forma, type V2, type V3 } from "./formas.ts";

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
  /** Otro sitio donde ponerla al abrir en horizontal, que tiene más ancho que alto. */
  estalla_h?: V3;
  turno?: number;
  /** Un muelle: va de su sitio hasta el final de otra pieza (`largo` es lo que mide esa), y se comprime con ella. */
  estira?: { hasta: string; largo: number; eje: "x" | "y" | "z"; mide: number } | ({ leva: { alza: number; abre: number; punta: number }; mide: number } & Segun);
  /** Una cadena: `n` eslabones que dan la vuelta a esas ruedas, con la velocidad de la primera. */
  cadena?: { ruedas: string[]; paso: number; n: number };
  /** Con `false`, el corte la deja entera: ejes, pernos, muelles y tornillos no se cortan en un plano. */
  corta?: boolean;
  /** Lo abierta que está una pieza que cambia de forma (las hojas de una válvula), de 0 a 1. */
  morfa?: Segun;
  /** La cáscara: lo que se ve de fantasma cuando se mira dentro. */
  cascara?: boolean;
  /** De dónde cuelga su nombre, si no es de su borde. */
  ancla?: V3;
  fuente?: string;
};
export type Objeto = {
  nombre: string;
  variables: Record<string, number>;
  piezas: Record<string, Pieza>;
  /** Por dónde se abre: lo que hay delante de `pantalla` se va hacia `sale`. `deja`, las piezas que no se cortan; `lleva`, las que se van
   *  enteras con lo de delante. */
  cortes?: Record<string, { pantalla: Forma; sale?: V3; deja?: string[]; lleva?: string[] }>;
  /** Lo que se encoge vivo: un volumen que se cierra hacia su eje con esa variable. */
  late?: Latido[];
  /** Variables que salen de otras: la presión, las válvulas y la fuerza siguen todas al latido. */
  deriva?: Record<string, Segun>;
  /** Por dónde corre lo que se mueve dentro. */
  caminos?: Record<string, Camino>;
  /** «¿Qué pasaría si…?»: las piezas que cambian, con lo que cambia de cada una. */
  variantes?: Record<string, { nombre: string; piezas?: Record<string, Partial<Pieza>>; deriva?: Record<string, Segun> }>;
  /** Sitios con nombre que no son una pieza: un hueco, una pared, una línea. `en` es del sistema de su pieza; `r`, lo que ocupa. */
  puntos?: Record<string, { nombre: string; de: string; en: V3; r?: number }>;
  [otro: string]: unknown;
};

export type Latido = { en: V3; radios: V3; gira?: V3; encoge: V3 } & Segun;
/** `en_corte`: con ese corte, qué tramo (0 a 1) queda dentro de algo; lo demás se fue con lo de delante. `por`, sus puntos con el radio que tiene ahí; `tabla`, por dónde va (0 a 1) lo que entró hace tantas vueltas de su variable. */
export type Camino = { por: [number, number, number, number][]; tabla: [number, number][]; con: string; cuantas?: number; color: string; que: "celula" | "gota"; tam?: number; en_corte?: Record<string, [number, number]> };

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

/** El objeto con las piezas de cada variante puestas aparte (`llave@otra`), para que cada una tenga su malla. */
export function conTodas(o: Objeto): Objeto {
  const mas: Record<string, Pieza> = {};
  for (const [v, x] of Object.entries(o.variantes ?? {})) for (const [id, cambia] of Object.entries(x.piezas ?? {})) mas[`${id}@${v}`] = { ...o.piezas[id], ...cambia };
  return { ...o, piezas: { ...o.piezas, ...mas } };
}
/** El objeto como sería con una variante: lo que se apoya en la pieza cambiada sigue a la nueva. */
export function conVariante(o: Objeto, cual: string): Objeto {
  const quien = (id: string) => (o.piezas[`${id}@${cual}`] ? `${id}@${cual}` : id);
  const piezas = Object.fromEntries(
    Object.entries(o.piezas).map(([id, p]) => [id, { ...p, padre: p.padre && quien(p.padre), mueve: p.mueve?.map((m) => ("apoya" in m ? { ...m, apoya: { ...m.apoya, sobre: quien(m.apoya.sobre) } } : m)) }]),
  );
  return { ...o, piezas, deriva: { ...o.deriva, ...o.variantes?.[cual]?.deriva } };
}

/** Todas las variables: las de reposo, las de ahora y las que salen de ellas. */
export function todas(o: Objeto, ahora: Record<string, number>): Record<string, number> {
  const v = { ...o.variables, ...ahora };
  for (const [k, s] of Object.entries(o.deriva ?? {})) if (!(k in ahora)) v[k] = vale(s, v);
  return v;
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

/** Un punto del objeto, con lo que el latido lo mueve. El sombreador del estudio hace esta misma cuenta. */
export const latido = (o: Objeto, v: Record<string, number>, p: V3): V3 => conLatido(o, v)(p);
/** El latido de ahora, para muchos puntos: lo que no cambia de uno a otro se calcula una vez. */
export function conLatido(o: Objeto, v: Record<string, number>): (p: V3) => V3 {
  const ls = (o.late ?? []).map((l) => ({ l, k: vale(l, v), m: por(por(gira("z", l.gira?.[2] ?? 0), gira("y", l.gira?.[1] ?? 0)), gira("x", l.gira?.[0] ?? 0)) }));
  return ([x, y, z]) => {
    for (const { l, k, m } of ls) {
      const [dx, dy, dz] = [x - l.en[0], y - l.en[1], z - l.en[2]];
      const a = m[0] * dx + m[1] * dy + m[2] * dz;
      const b = m[4] * dx + m[5] * dy + m[6] * dz;
      const c = m[8] * dx + m[9] * dy + m[10] * dz;
      const lejos = Math.hypot(a / l.radios[0], b / l.radios[1], c / l.radios[2]);
      const w = -Math.exp(-(lejos ** 2.4)) * k;
      const [r, s, t] = [a * l.encoge[0] * w, b * l.encoge[1] * w, c * l.encoge[2] * w];
      x += m[0] * r + m[4] * s + m[8] * t;
      y += m[1] * r + m[5] * s + m[9] * t;
      z += m[2] * r + m[6] * s + m[10] * t;
    }
    return [x, y, z];
  };
}

/** Dónde va cada cosa que corre por un camino: su sitio, hacia dónde mira y si se ve (al entrar y al salir se apaga). */
export function corriente(c: Camino, v: Record<string, number>, corte?: string): { p: V3; rumbo: V3; ve: number; azar: number }[] {
  const n = c.cuantas ?? 60;
  const pasos = suaves(c.por);
  const fin = c.tabla[c.tabla.length - 1][0];
  const t = v[c.con] ?? 0;
  const [de, a_] = (corte && c.en_corte?.[corte]) || [0, 1];
  const az = (k: number, s: number) => {
    const x = Math.sin(k * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return Array.from({ length: n }, (_, k) => {
    // Cada una entró en una vuelta distinta, y vuelve a entrar al acabar: siempre hay las mismas.
    const vuelta = Math.floor(az(k, 1) * fin);
    const lleva_ = (((t + vuelta) % fin) + fin) % fin;
    const u = Math.min(1, Math.max(0, vale({ con: "u", tabla: c.tabla }, { u: lleva_ }) + (az(k, 2) - 0.5) * 0.13));
    const x = u * (pasos.length - 1);
    const i = Math.min(pasos.length - 2, Math.floor(x));
    const [a, b] = [pasos[i], pasos[i + 1]];
    const f = x - i;
    const rumbo = [0, 1, 2].map((e) => b[e] - a[e]) as V3;
    const l = Math.hypot(...rumbo) || 1;
    const r = (a[3] + (b[3] - a[3]) * f) * 0.86;
    // Repartidas en una bola del radio del camino.
    const [g, s] = [az(k, 3) * 2 * Math.PI + t * 0.6, az(k, 4) * 2 - 1];
    const rr = r * Math.cbrt(az(k, 5));
    const q = Math.sqrt(1 - s * s);
    return {
      p: [a[0] + rumbo[0] * f + Math.cos(g) * q * rr, a[1] + rumbo[1] * f + Math.sin(g) * q * rr, a[2] + rumbo[2] * f + s * rr],
      rumbo: [rumbo[0] / l, rumbo[1] / l, rumbo[2] / l],
      ve: Math.max(0, Math.min(1, (u - de) / 0.05, (a_ - u) / 0.05)),
      azar: az(k, 6),
    };
  });
}
function suaves(ps: [number, number, number, number][]): [number, number, number, number][] {
  const en = (i: number) => ps[Math.min(ps.length - 1, Math.max(0, i))];
  const fuera: [number, number, number, number][] = [];
  for (let i = 0; i < ps.length - 1; i++)
    for (let k = 0; k < 10; k++) {
      const [t, a, b, c, d] = [k / 10, en(i - 1), en(i), en(i + 1), en(i + 2)];
      fuera.push([0, 1, 2, 3].map((e) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3)) as [number, number, number, number]);
    }
  fuera.push(ps[ps.length - 1]);
  return fuera;
}

/** Los puntos más salidos de lo que se ve, ya en su sitio: lo que la cámara tiene que encuadrar. */
export function esquinas(o: Objeto, cajas: Record<string, { min: V3; max: V3; cerco?: V3[]; cortes?: Record<string, { atras?: { cerco?: V3[] } }> }>, posturas: Record<string, M4>, abre: number, ancho: boolean, ids = Object.keys(posturas), tajo?: string): V3[] {
  const ps: V3[] = [];
  for (const id of ids) {
    const suya = id.split("#")[0];
    if (o.piezas[id]?.cadena || !cajas[suya]) continue;
    // De una pieza cortada cuenta lo que queda.
    const queda = tajo ? cajas[suya].cortes?.[tajo] : undefined;
    if (tajo && (o.cortes?.[tajo]?.lleva?.includes(suya) || (queda && !queda.atras))) continue;
    const { min, max } = cajas[suya];
    const [dx, dy, dz] = apartada(o.piezas[suya], abre, ancho);
    const suyos = queda?.atras?.cerco ?? cajas[suya].cerco ?? Array.from({ length: 8 }, (_, k): V3 => [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]]);
    for (const s of suyos) {
      const q = punto(posturas[id], s);
      ps.push([q[0] + dx, q[1] + dy, q[2] + dz]);
    }
  }
  return ps;
}

/** Cuánto se ha apartado cada pieza con el objeto abierto a `k` (0 a 1): salen por turnos, no todas a la vez. */
export function apartada(p: Pick<Pieza, "turno" | "estalla" | "estalla_h">, k: number, ancho = false): V3 {
  const t = p.turno ?? 0;
  const largo = 0.55;
  const x = Math.min(1, Math.max(0, (k - t * (1 - largo)) / largo));
  const s = x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
  const [a, b, c] = (ancho ? p.estalla_h : undefined) ?? p.estalla ?? [0, 0, 0];
  return [a * s, b * s, c * s];
}
