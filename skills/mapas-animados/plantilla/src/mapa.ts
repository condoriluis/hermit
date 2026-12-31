// Las cuentas del mapa: dónde cae cada punto y qué se ve en cada cuadro. Todo es una función del cuadro; quien dibuja es
// `pinta.ts`. Los tiempos, la cámara y las formas los trae `edicion.json` (`mapa`) y `geometria.json`, que escribe el
// director. Este archivo no importa nada: `server/mapas-animados.test.ts` lo prueba tal cual.

/** La cámara: el punto del plano del centro del cuadro, los píxeles por grado y lo que se inclina, en radianes. */
export type Camara = { x: number; y: number; s: number; t: number };
export type Camaras = { paso: number; x: number[]; y: number[]; s: number[]; t: number[] };
type Lado = { semillas: [number, number][]; r: number };
export type Etapa = { a: number; b: number; forma: number; sube: Lado; baja: Lado };
export type Territorio = {
  id: string;
  f0: number;
  f1: number;
  color: number;
  aproximada: boolean;
  clio: boolean;
  etapas: Etapa[];
  /** De un momento de antes, para dar contexto. */
  apagado?: boolean;
  /** Sigue en el momento que viene, o viene del de antes: ni se apaga ni se enciende en medio. */
  sigue?: boolean;
  viene?: boolean;
  /** Si el de antes estaba apagado: pasa de una luz a otra sin saltar. */
  venia?: boolean;
};
export type Ruta = { f0: number; f1: number; ps: number[]; marcas: { f: number; u: number }[]; medio: string; color: number; viaja: boolean; /** Cuántos van juntos, y el cuadro en que se pierde cada uno. */ van?: number; pierde?: number[]; /** Cómo: se hunde, se da la vuelta, arde o se queda allí. */ como?: ("naufraga" | "deserta" | "arde" | "queda")[]; /** Y dónde, en grados desde el principio del camino: en su parada. */ donde?: number[]; /** Hacia qué lado del rumbo se aparta, donde hay agua: 1, a la derecha; -1, a la izquierda. */ aparta?: number[]; /** Desde qué cuadro espera donde llegó, junto a una foto. */ posa?: number };
export type Flujo = { f0: number; f1: number; tramos: { ps: number[]; grosor: number; f: number; color: number }[] };
export type Frente = { f0: number; f1: number; lineas: number[][]; marcas: { f: number; i: number }[]; lado: number; /** La línea es un muro: se levanta sobre el mapa. */ muro?: boolean };
export type Comparacion = { f0: number; f1: number; sobre: number; a: number; b: number; pasos: number[][][] };
export type Pin = { f0: number; f1: number; x: number; y: number; clase: string; fuerte: boolean; /** Ya se vio antes: sin el aro de llegada. */ vuelve?: boolean; /** Cuándo lo nombra la voz, ya puesto. */ dicho?: number };
export type Guia = { f0: number; f1: number; x: number; y: number; a: [number, number] };
export type Reloj = { f0: number; f1: number; tipo: "ano" | "fecha"; /** La letra de las fechas, que son más largas que un año. */ tam?: number; marcas: { f: number; v: number; texto?: string }[]; limites: [number, number]; /** Las marcas de la línea: de cuándo a cuándo; las muy juntas van en una. */ cortes: [number, number][] };
/** Un lugar por dentro, o un recuento de personas: lo dibuja `escena.ts`. */
export type Suelos = "playa" | "mar" | "estrecho" | "isla" | "puerto" | "campo" | "nieve" | "frontera" | "recuento";
export type Escena = {
  f0: number;
  f1: number;
  suelo: Suelos;
  piezas: [string, number][];
  /** Con qué luz: una batalla de día no se cuenta con luna. Cambia el cielo de `noche`; la tormenta llueve en los tres. */
  hora?: "atardecer" | "tormenta" | "noche";
  /** De un recuento: cuántos había, cuántos quedan, entre qué cuadros se van y dónde va la cifra. */
  cuenta?: { de: number; a: number; f0: number; f1: number };
  /** Hasta dónde baja lo escrito arriba, en píxeles: hasta ahí se oscurece el cielo. Un proyecto de antes no lo trae. */
  letras?: number;
  que?: string;
};
type Tramo = { f0: number; f1: number };
export type Mapa = {
  camara: Camaras;
  territorios: Territorio[];
  rutas: Ruta[];
  flujos: Flujo[];
  frentes: Frente[];
  comparaciones: Comparacion[];
  pines: Pin[];
  guias: Guia[];
  escenas: Escena[];
  relojes: Reloj[];
  velos: Tramo[];
  hoy: Tramo[];
  reloj: { x: number; y: number; tam: number; derecha: boolean; pista: [number, number, number] };
  /** Dónde va la cifra de un recuento; sin esto, en el sitio del reloj. */
  cuenta?: { x: number; y: number; tam: number; derecha: boolean };
  /** Lo que lleva un año de antes de Cristo y uno de los primeros siglos después. */
  era: [string, string];
};
/** `geometria.json`: cada trazo es su primer punto y cuánto se mueve cada uno de los siguientes, en enteros de 1/q grados. */
export type Geometria = { q: number; tierra: number[][]; costas: number[][]; fronteras: number[][]; disputas: { id: string; poligonos: number[][][] }[]; formas: number[][][][]; /** Las formas de otro tiempo, por su número: `frontera.ts` suaviza sus cortes. */ antiguas?: number[] };

/** A cuántos píxeles está el ojo del mapa: el mismo `OJO` de `components/plano.py`. */
export const OJO = 1900;

export const tope = (k: number) => Math.min(1, Math.max(0, k));
/** Sale y llega despacio: la misma `calma` de `components/camara.py`. */
export const calma = (v: number) => {
  const k = tope(v);
  return k * k * k * (k * (6 * k - 15) + 10);
};
export const llega = (v: number) => 1 - (1 - tope(v)) ** 3;

/** El píxel de un punto del plano. La misma cuenta que `proyecta` de `components/plano.py`. */
export function proyecta(c: Camara, ancho: number, alto: number, x: number, y: number): [number, number] {
  const dx = (x - c.x) * c.s;
  const dy = (c.y - y) * c.s;
  const w = OJO / Math.max(OJO * 0.2, OJO - dy * Math.sin(c.t));
  return [ancho / 2 + dx * w, alto / 2 + dy * Math.cos(c.t) * w];
}

/** El punto del plano que cae en un píxel. */
export function deshace(c: Camara, ancho: number, alto: number, px: number, py: number): [number, number] {
  const b = py - alto / 2;
  const dy = (b * OJO) / Math.max(OJO * 0.05, OJO * Math.cos(c.t) + b * Math.sin(c.t));
  const w = OJO / Math.max(OJO * 0.2, OJO - dy * Math.sin(c.t));
  return [c.x + (px - ancho / 2) / w / c.s, c.y - dy / c.s];
}

/** La cámara de un cuadro: una curva por las que dejó el director, una cada `paso` cuadros. */
export function camaraEn(cs: Camaras, f: number): Camara {
  const q = Math.max(0, f / cs.paso);
  const i = Math.min(cs.x.length - 1, Math.floor(q));
  const k = q - i;
  const de = (v: number[]) => {
    const en = (j: number) => v[Math.min(v.length - 1, Math.max(0, j))];
    const [a, b, c, d] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
    return 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k ** 3);
  };
  return { x: de(cs.x), y: de(cs.y), s: Math.exp(de(cs.s)), t: Math.max(0, de(cs.t)) };
}

/** En qué va un territorio: la forma que deja (`antes`, -1 si no estaba), la que toma y cuánto lleva del cambio. */
export function territorioEn(t: Territorio, f: number): { antes: number; etapa: Etapa; k: number } | null {
  let i = -1;
  for (const [j, e] of t.etapas.entries()) if (f >= e.a) i = j;
  if (i < 0) return null;
  const e = t.etapas[i];
  return { antes: i ? t.etapas[i - 1].forma : -1, etapa: e, k: e.b > e.a ? calma((f - e.a) / (e.b - e.a)) : 1 };
}

const entre = (ms: { f: number }[], f: number): [number, number] => {
  if (f <= ms[0].f) return [0, 0];
  for (let i = 1; i < ms.length; i++) if (f <= ms[i].f) return [i - 1, (f - ms[i - 1].f) / Math.max(1, ms[i].f - ms[i - 1].f)];
  return [ms.length - 1, 0];
};

/** El año del reloj: entre dos fechas corre parejo, y a la vuelta de cada marca es el de la forma que se ve. */
export function anoEn(r: Reloj, f: number): number {
  const [i, k] = entre(r.marcas, f);
  const a = r.marcas[i].v;
  return a + ((r.marcas[i + 1]?.v ?? a) - a) * k;
}

/** El año entero que marca: el último al que se llegó. No hubo año cero. */
export const anoEntero = (v: number) => Math.floor(v + 1e-6) || 1;

/** Lo que dice el reloj: un año; o la fecha en la que se está, y de camino a otra, de cuándo a cuándo. `era`: 0 si el año es de antes de Cristo, 1 si es de los
 *  primeros mil, que solos no se entienden, y -1 si no hace falta decirlo. */
export function relojEn(r: Reloj, f: number): { texto: string; era: number } {
  if (r.tipo === "fecha") return { texto: r.marcas.filter((m) => m.f <= f).at(-1)?.texto ?? r.marcas[0].texto ?? "", era: -1 };
  const a = anoEntero(anoEn(r, f));
  return { texto: String(Math.abs(a)), era: a < 0 ? 0 : a < 1000 ? 1 : -1 };
}

/** Lo que lleva recorrido quien viaja. */
export function rutaEn(r: Ruta, f: number): number {
  const [i, k] = entre(r.marcas, f);
  const a = r.marcas[i].u;
  return a + ((r.marcas[i + 1]?.u ?? a) - a) * calma(k);
}

/** Lo recorrido hasta cada punto de una línea `[x, y, x, y, …]`. */
export function largos(ps: number[]): number[] {
  const l = [0];
  for (let i = 2; i < ps.length; i += 2) l.push(l[l.length - 1] + Math.hypot(ps[i] - ps[i - 2], ps[i + 1] - ps[i - 1]));
  return l;
}

/** El punto de una línea a `u` de su comienzo. */
export function puntoEn(ps: number[], ls: number[], u: number): [number, number] {
  let lo = 0;
  let hi = ls.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (ls[m] <= u) lo = m;
    else hi = m;
  }
  const k = tope((u - ls[lo]) / Math.max(1e-12, ls[hi] - ls[lo]));
  return [ps[lo * 2] + (ps[hi * 2] - ps[lo * 2]) * k, ps[lo * 2 + 1] + (ps[hi * 2 + 1] - ps[lo * 2 + 1]) * k];
}

/** La línea de un frente en un cuadro, entre las dos fechas que toca. */
export function frenteEn(r: Frente, f: number): { linea: number[]; i: number; k: number } {
  const [j, q] = entre(r.marcas, f);
  const a = r.marcas[j].i;
  const b = r.marcas[j + 1]?.i ?? a;
  const k = calma(q);
  if (a === b) return { linea: r.lineas[a], i: a, k: 0 };
  return { linea: r.lineas[a].map((v, n) => v + (r.lineas[b][n] - v) * k), i: a, k };
}

/** La forma que se compara, de camino a donde se pone encima: entre dos de sus pasos, punto a punto. */
export function comparacionEn(c: Comparacion, f: number): number[][] {
  const q = calma((f - c.a) / Math.max(1, c.b - c.a)) * (c.pasos.length - 1);
  const i = Math.min(c.pasos.length - 2, Math.floor(q));
  return c.pasos[i].map((r, n) => r.map((v, j) => v + (c.pasos[i + 1][n][j] - v) * (q - i)));
}

/** Lo que se ve de algo que va de `f0` a `f1`: entra en `entra` cuadros y se apaga en los últimos. */
export const presencia = (f: number, f0: number, f1: number, entra = 10, sale = 8, puesto = false) =>
  f < f0 || f >= f1 ? 0 : Math.min(puesto ? 1 : tope((f - f0 + 1) / entra), sale ? tope((f1 - f) / sale) : 1);
