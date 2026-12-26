/**
 * Estudio Stickman · EL PERRO Y EL GATO: su esqueleto, sus medidas, sus pelajes y su paso.
 *
 * Son cuentas, sin nada que dibujar: de una pose sale una lista de huesos con grosor (`Hueso`), y `dibujoAnimal.ts` los
 * proyecta a la cámara y los pinta como un solo dibujo con su línea de tinta. Por eso se ven bien desde cualquier lado:
 * el frente, los tres cuartos, el perfil y la espalda son el mismo animal, no cuatro dibujos.
 *
 * Unidades: metros del mundo (un adulto mide 2,2 y su rodilla está a 0,5). Patas en y = 0, mira hacia +z, y su izquierda
 * es −x, como en las personas.
 */
export type V = [number, number, number];
export type Especie = "perro" | "gato";
/** las cuatro patas: trasera o delantera, izquierda o derecha */
export type Pata = "TI" | "DI" | "TD" | "DD";
export const PATAS: Pata[] = ["TI", "DI", "TD", "DD"];

/* ───────────── pelajes ───────────── */

export type Pelaje = {
  especie: Especie;
  /** el color del lomo y el de la panza, el pecho y el hocico */
  lomo: string;
  claro: string;
  /** por dónde empieza lo claro: 1 = solo la línea de la panza, 0 = media altura */
  panza: number;
  hocico: string;
  oreja: string;
  /** la punta de las patas y la de la cola, si son de otro color, y hasta dónde sube en la pata (0-1) */
  calcetin?: [string, number];
  punta?: string;
  /** rayas: su color. Van en el lomo, las patas, la cola y la frente */
  rayas?: string;
  /** manchas: el hueso, a qué altura de él, hacia dónde (lado, lomo), el radio y el color */
  manchas?: [parte: string, t: number, lado: number, lomo: number, radio: number, color: string][];
  iris: string;
  nariz: string;
};

/** Un pelaje nuevo es una entrada más. Ninguno es negro del todo: la línea de tinta tiene que verse encima. */
export const PELAJES = {
  canela: { especie: "perro", lomo: "#c98a4e", claro: "#f1dcb8", panza: 0.45, hocico: "#ead0a4", oreja: "#9a6234", iris: "#3a2114", nariz: "#231815" },
  manchas: {
    especie: "perro", lomo: "#f4ecdd", claro: "#fbf6ec", panza: 0.5, hocico: "#fbf6ec", oreja: "#7a4a2e", iris: "#3a2114", nariz: "#231815",
    manchas: [["lomo", 0.55, 0.35, 0.8, 0.15, "#8a5535"], ["cadera", 0.9, -0.5, 0.75, 0.13, "#8a5535"], ["craneo", 0.5, 0.75, 0.5, 0.082, "#8a5535"], ["cola", 0.0, 0, 0.5, 0.1, "#8a5535"]],
  },
  manto: {
    especie: "perro", lomo: "#5b4a45", claro: "#d99a55", panza: 0.12, hocico: "#d99a55", oreja: "#473a37", iris: "#3a2114", nariz: "#1d1513", calcetin: ["#d99a55", 0.75],
  },
  gris: { especie: "gato", lomo: "#8d95a3", claro: "#c3c8d0", panza: 0.6, hocico: "#d3d7dd", oreja: "#8d95a3", iris: "#b9c65a", nariz: "#c97f86" },
  atigrado: {
    especie: "gato", lomo: "#df9446", claro: "#fbecd2", panza: 0.35, hocico: "#fbecd2", oreja: "#df9446", rayas: "#a85a22", punta: "#a85a22", calcetin: ["#fbecd2", 0.3], iris: "#8fae5a", nariz: "#cf7d78",
  },
  bicolor: {
    especie: "gato", lomo: "#565564", claro: "#f8f4ea", panza: 0.05, hocico: "#f8f4ea", oreja: "#565564", calcetin: ["#f8f4ea", 0.5], punta: "#f8f4ea", iris: "#d8b84e", nariz: "#d58f92",
  },
} satisfies Record<string, Pelaje>;
export type NombrePelaje = keyof typeof PELAJES;
export const pelajesDe = (e: Especie) => (Object.keys(PELAJES) as NombrePelaje[]).filter((n) => PELAJES[n].especie === e);
/** el pelaje pedido, o el primero de su especie. Uno de la otra especie, o que no existe, se dice */
export const pelajeDe = (e: Especie, pide?: string): Pelaje => {
  const n = pide ?? pelajesDe(e)[0];
  const p = (PELAJES as Record<string, Pelaje>)[n];
  if (p?.especie !== e) throw new Error(`El ${e} no tiene el pelaje «${n}». Los que hay: ${pelajesDe(e).join(", ")}.`);
  return p;
};

/* ───────────── medidas ───────────── */

/** Lo que mide cada uno de pie. `cruz` es la altura del lomo sobre las patas de delante. */
export const MEDIDAS = {
  perro: {
    cruz: 0.58, linea: 0.0185,
    pecho: [0, 0.44, 0.145] as V, rPecho: 0.14, lomo: [0, 0.482, -0.035] as V, rLomo: 0.112, cadera: [0, 0.474, -0.18] as V, rCadera: 0.114,
    // el cuello sale del pecho; la cabeza cuelga de su punta. `cab` es lo grande que es la cabeza
    cuello: [0, 0.09, 0.03] as V, rCuello: [0.106, 0.084], nuca: [0, 0.295, 0.13] as V, craneo: [0, 0.035, 0.04] as V, rCraneo: 0.09, ancho: 0.014, cab: 1.16,
    morro: [0, -0.024, 0.066] as V, punta: [0, -0.036, 0.15] as V, rMorro: [0.063, 0.045], rCabeza: 0.135,
    ojo: [0.044, 0.024, 0.074] as V, rOjo: [0.0165, 0.0205],
    hombro: [0.07, -0.03, 0.015] as V, delantera: [0.13, 0.18, 0.085], rDelantera: [0.062, 0.045, 0.035], pieDel: [0.074, 0, 0.165] as V,
    anca: [0.066, -0.03, 0.0] as V, trasera: [0.17, 0.165, 0.13], rTrasera: [0.098, 0.058, 0.033], pieTras: [0.08, 0, -0.235] as V,
    rPata: 0.036, dedos: 0.042,
    cola: 0.35, rCola: [0.038, 0.0215], paso: 0.44, trote: 0.7, talla: 0.52,
  },
  gato: {
    cruz: 0.33, linea: 0.0145,
    pecho: [0, 0.24, 0.085] as V, rPecho: 0.088, lomo: [0, 0.25, -0.03] as V, rLomo: 0.084, cadera: [0, 0.25, -0.125] as V, rCadera: 0.09,
    cuello: [0, 0.04, 0.03] as V, rCuello: [0.066, 0.058], nuca: [0, 0.115, 0.075] as V, craneo: [0, 0.03, 0.028] as V, rCraneo: 0.067, ancho: 0.025, cab: 1.28,
    morro: [0, -0.026, 0.034] as V, punta: [0, -0.029, 0.063] as V, rMorro: [0.034, 0.028], rCabeza: 0.1,
    ojo: [0.041, 0.008, 0.056] as V, rOjo: [0.0185, 0.0185],
    hombro: [0.04, -0.015, 0.01] as V, delantera: [0.08, 0.092, 0.045], rDelantera: [0.038, 0.03, 0.0265], pieDel: [0.042, 0, 0.1] as V,
    anca: [0.038, -0.012, 0.0] as V, trasera: [0.1, 0.092, 0.068], rTrasera: [0.066, 0.041, 0.0255], pieTras: [0.048, 0, -0.155] as V,
    rPata: 0.0275, dedos: 0.022,
    cola: 0.36, rCola: [0.027, 0.0205], paso: 0.3, trote: 0.5, talla: 0.36,
  },
} as const;
type Medida = (typeof MEDIDAS)[Especie];

/* ───────────── vectores ───────────── */

export const mas = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const menos = (a: V, b: V): V => mas(a, b, -1);
const por = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const punto = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const largo = (a: V) => Math.hypot(a[0], a[1], a[2]);
const uno = (a: V): V => por(a, 1 / (largo(a) || 1));
const cruz = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mezcla = (a: number, b: number, k: number) => a + (b - a) * k;
const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** gira como THREE con el orden "YXZ": primero ladeo, luego cabeceo, luego giro */
const gira = (p: V, giro: number, cabeceo = 0, ladeo = 0): V => {
  let [x, y, z] = p;
  [x, y] = [x * Math.cos(ladeo) - y * Math.sin(ladeo), x * Math.sin(ladeo) + y * Math.cos(ladeo)];
  [y, z] = [y * Math.cos(cabeceo) - z * Math.sin(cabeceo), y * Math.sin(cabeceo) + z * Math.cos(cabeceo)];
  return [x * Math.cos(giro) + z * Math.sin(giro), y, -x * Math.sin(giro) + z * Math.cos(giro)];
};

/* ───────────── posturas ───────────── */

/** Una postura en números: se funden una con otra sin saltos. Todo va respecto a estar de pie. */
export type Postura = {
  cadera: [number, number]; // lo que se mueve la cadera (y, z)
  pecho: [number, number];
  lomo: number; // el lomo se arquea (+) o se hunde (−)
  nuca: [number, number]; // la punta del cuello, respecto a su sitio
  del: [number, number]; // las patas de delante (z, abiertas hacia fuera)
  tras: [number, number];
  /** 1 = la caña trasera (o la mano) apoyada entera en el suelo, como sentado o echado */
  posada: number;
  mano: number;
  /** la cola: cuánto sube en su base, cuánto se curva y cuánto se enrosca a un lado */
  cola: [number, number, number];
  cabeceo: number;
  /** dormido, la cabeza se vuelve a un lado */
  vuelta: number;
};
const POSTURAS: Record<Especie, Record<"parado" | "sentado" | "echado" | "dormido", Postura>> = {
  perro: {
    parado: { cadera: [0, 0], pecho: [0, 0], lomo: 0, nuca: [0, 0], del: [0, 0], tras: [0, 0], posada: 0, mano: 0, cola: [0.25, 1.35, 0], cabeceo: 0, vuelta: 0 },
    sentado: { cadera: [-0.345, 0.005], pecho: [-0.012, -0.095], lomo: 0.035, nuca: [-0.03, -0.07], del: [-0.055, 0.004], tras: [0.225, 0.03], posada: 1, mano: 0, cola: [-0.35, 0.9, 0.35], cabeceo: 0, vuelta: 0 },
    echado: { cadera: [-0.358, 0.0], pecho: [-0.292, 0.02], lomo: 0.0, nuca: [0.0, -0.03], del: [0.165, 0.008], tras: [0.2, 0.06], posada: 1, mano: 1, cola: [-0.4, 0.45, 0.7], cabeceo: 0, vuelta: 0 },
    dormido: { cadera: [-0.36, 0.0], pecho: [-0.3, 0.02], lomo: 0.0, nuca: [-0.232, 0.095], del: [0.165, 0.03], tras: [0.2, 0.06], posada: 1, mano: 1, cola: [-0.4, 0.05, 1.5], cabeceo: 0.02, vuelta: -0.35 },
  },
  gato: {
    parado: { cadera: [0, 0], pecho: [0, 0], lomo: 0, nuca: [0, 0], del: [0, 0], tras: [0, 0], posada: 0, mano: 0, cola: [-0.7, 1.9, 0], cabeceo: 0, vuelta: 0 },
    sentado: { cadera: [-0.168, 0.05], pecho: [0.016, -0.058], lomo: 0.03, nuca: [0.02, -0.055], del: [-0.03, -0.006], tras: [0.175, 0.016], posada: 1, mano: 0, cola: [-0.3, 0.2, 2.6], cabeceo: 0, vuelta: 0 },
    echado: { cadera: [-0.168, 0.02], pecho: [-0.152, 0.0], lomo: 0.012, nuca: [0.0, -0.02], del: [0.075, 0.0], tras: [0.13, 0.035], posada: 1, mano: 1, cola: [-0.3, 0.03, 2.3], cabeceo: 0, vuelta: 0 },
    dormido: { cadera: [-0.168, 0.03], pecho: [-0.157, 0.0], lomo: 0.014, nuca: [-0.1, 0.035], del: [0.075, 0.012], tras: [0.13, 0.035], posada: 1, mano: 1, cola: [-0.3, 0.02, 2.5], cabeceo: 0.12, vuelta: -0.75 },
  },
};
export const postura = (e: Especie, cual: "parado" | "sentado" | "echado" | "dormido") => POSTURAS[e][cual];
export const mezclaPostura = (a: Postura, b: Postura, k: number): Postura => {
  const n = <T extends readonly number[]>(x: T, y: T) => x.map((v, i) => mezcla(v, y[i], k)) as unknown as T;
  return {
    cadera: n(a.cadera, b.cadera), pecho: n(a.pecho, b.pecho), lomo: mezcla(a.lomo, b.lomo, k), nuca: n(a.nuca, b.nuca), del: n(a.del, b.del), tras: n(a.tras, b.tras),
    posada: mezcla(a.posada, b.posada, k), mano: mezcla(a.mano, b.mano, k), cola: n(a.cola, b.cola), cabeceo: mezcla(a.cabeceo, b.cabeceo, k), vuelta: mezcla(a.vuelta, b.vuelta, k),
  };
};
/** dónde descansa cada pata en una postura, en coordenadas del animal */
export const descanso = (e: Especie, p: Postura, pata: Pata): V => {
  const d = MEDIDAS[e], lado = pata[1] === "I" ? -1 : 1;
  const [pie, [z, fuera]] = pata[0] === "D" ? [d.pieDel, p.del] : [d.pieTras, p.tras];
  return [lado * (pie[0] + fuera), 0, pie[2] + z];
};

/* ───────────── el paso ───────────── */

/**
 * En qué orden y cuánto se levanta cada pata. `aire` es la parte del ciclo que pasa en el aire, y `sale`, cuándo despega.
 * Al paso van de una en una: trasera izquierda, delantera izquierda, trasera derecha, delantera derecha; siempre hay tres
 * en el suelo. Al trote, por diagonales.
 */
export const MARCHAS: Record<"paso" | "trote", { aire: number; sale: Record<Pata, number> }> = {
  paso: { aire: 0.25, sale: { TI: 0, DI: 0.25, TD: 0.5, DD: 0.75 } },
  trote: { aire: 0.5, sale: { TI: 0, DD: 0, DI: 0.5, TD: 0.5 } },
};
export type Pisada = { en: number; alto: number };
/**
 * Dónde está cada pata cuando el cuerpo lleva andados `s` metros de un camino de `total`: `en` es el punto del camino
 * donde pisa (mientras no se levanta, no cambia: por eso no patina) y `alto`, de 0 a 1, cuánto la levanta. Sale y llega de
 * pie: el primer ciclo y el último son medios.
 */
export const pisadas = (s: number, total: number, zancada: number, marcha: "paso" | "trote" = "paso"): Record<Pata, Pisada> => {
  const { aire, sale } = MARCHAS[marcha];
  const n = Math.max(1, Math.round(total / zancada));
  const L = total / n;
  const ciclos = Array.from({ length: n + 1 }, (_, k) => (k === 0 || k === n ? L / 2 : L));
  const salida = (p: Pata, k: number) => ciclos.slice(0, k).reduce((a, b) => a + b, 0) + sale[p] * ciclos[k];
  const llegada = (p: Pata, k: number) => salida(p, k) + aire * ciclos[k];
  return Object.fromEntries(
    PATAS.map((p) => {
      let en = 0;
      for (let k = 0; k <= n; k++) {
        const a = salida(p, k), b = llegada(p, k);
        if (s <= a) return [p, { en, alto: 0 }];
        const luego = k === n ? total : (b + salida(p, k + 1)) / 2;
        if (s < b) { const u = (s - a) / (b - a); return [p, { en: mezcla(en, luego, u * u * (3 - 2 * u)), alto: Math.sin(Math.PI * u) }]; }
        en = luego;
      }
      return [p, { en: total, alto: 0 }];
    }),
  ) as Record<Pata, Pisada>;
};

/* ───────────── el esqueleto ───────────── */

export type Gesto = "normal" | "sorpresa" | "guino" | "parpadeo" | "concentrado" | "feliz" | "dormido";
/** lo que hace falta para poner al animal: la postura y lo que se mueve encima de ella */
export type Estado = {
  postura: Postura;
  /** las patas, si andan: su sitio en coordenadas del animal, con lo que se levantan */
  pies?: Record<Pata, { p: V; alto: number }>;
  cabeza?: { giro?: number; cabeceo?: number; ladeo?: number };
  gesto?: Gesto;
  /** la cola: cuánto se mece a un lado (radianes), y 0-1 cuánto la levanta */
  meneo?: number;
  alza?: number;
  /** las orejas: 1 atentas, −1 echadas atrás */
  orejas?: number;
  /** el aire que entra (−1 a 1): hincha el pecho */
  aire?: number;
  /** cuánto rebota el cuerpo al andar (m) */
  bote?: number;
  /** panza arriba: gira sobre su eje largo y recoge las patas */
  rodar?: number;
};
/** Un hueso con grosor. `lomo` es hacia dónde queda su parte de arriba (para el pelaje) y `pieza`, a qué parte del dibujo va */
export type Hueso = { parte: string; pieza: string; a: V; b: V; ra: number; rb: number; lomo: V };
/** Un ojo o una marca de la cara: un óvalo pegado a la piel (`u` y `v` son sus semiejes) */
export type Ovalo = { pieza: string; que: "ojo" | "iris" | "pupila" | "brillo" | "medalla" | "nariz"; c: V; u: V; v: V; n: V; ojo?: boolean };
/** Una línea de tinta de la cara: de `a` a `b`, con su grosor en cada punta */
export type Linea = { pieza: string; a: V; b: V; ra: number; rb: number; n: V; suelta?: boolean; ojo?: boolean };
export type Esqueleto = { huesos: Hueso[]; ovalos: Ovalo[]; lineas: Linea[]; /** hacia dónde mira la cara */ frente: V; cabeza: V; rCabeza: number; patas: Record<Pata, { p: V; alto: number; falta: number }> };

/** dos huesos de `la` y `lb` de `de` a `a`: dónde queda la articulación, doblada hacia `polo` */
const dobla = (de: V, a: V, la: number, lb: number, polo: V): { medio: V; fin: V; falta: number } => {
  let d = menos(a, de);
  const pide = largo(d), max = (la + lb) * 0.998, min = Math.abs(la - lb) * 1.02;
  const l = entre(pide, min, max);
  d = por(uno(d), l);
  const u = uno(d);
  const x = (la * la - lb * lb + l * l) / (2 * l);
  const h = Math.sqrt(Math.max(0, la * la - x * x));
  const perp = uno(menos(polo, por(u, punto(polo, u))));
  return { medio: mas(mas(de, u, x), perp, h), fin: mas(de, d), falta: Math.max(0, pide - max) };
};

export const esqueleto = (e: Especie, s: Estado): Esqueleto => {
  const d: Medida = MEDIDAS[e], q = s.postura;
  const huesos: Hueso[] = [], ovalos: Ovalo[] = [], lineas: Linea[] = [];
  const bote = s.bote ?? 0, aire = s.aire ?? 0;
  const suelo = (p: V, r: number): V => [p[0], Math.max(p[1], r), p[2]];
  const cadera = suelo(mas(d.cadera, [0, q.cadera[0] + bote * 0.7, q.cadera[1]]), d.rCadera * 0.96);
  const pecho = suelo(mas(d.pecho, [0, q.pecho[0] + bote, q.pecho[1]]), d.rPecho * 0.96);
  // el lomo va entre los dos, con su arco: hacia arriba y hacia atrás, perpendicular a la línea que los une
  const eje = uno(menos(pecho, cadera));
  const arriba: V = uno(cruz(eje, [1, 0, 0]));
  const k = (d.lomo[2] - d.cadera[2]) / (d.pecho[2] - d.cadera[2]);
  const comba = d.lomo[1] - mezcla(d.cadera[1], d.pecho[1], k) + q.lomo;
  const lomo = mas(mas(cadera, menos(pecho, cadera), k), arriba, comba);
  const hueso = (parte: string, pieza: string, a: V, b: V, ra: number, rb: number, up: V = arriba) => huesos.push({ parte, pieza, a, b, ra, rb, lomo: up });
  const rP = d.rPecho * (1 + 0.022 * aire);
  hueso("cadera", "cuerpo", cadera, lomo, d.rCadera, d.rLomo * (1 + 0.012 * aire));
  hueso("lomo", "cuerpo", lomo, pecho, d.rLomo * (1 + 0.012 * aire), rP);

  // el cuello y la cabeza
  const cab = s.cabeza ?? {};
  const giro = entre((cab.giro ?? 0) + q.vuelta, -1.5, 1.5), cabeceo = (cab.cabeceo ?? 0) + q.cabeceo, ladeo = cab.ladeo ?? 0;
  // al mirar arriba o a un lado, el cuello acompaña: la cabeza no gira sobre un alfiler
  const base = mas(pecho, gira(d.cuello, 0, Math.asin(entre(-eje[1], -1, 1)) * 0.55));
  const nuca = mas(mas(pecho, d.nuca), [Math.sin(giro) * d.rCraneo * 0.35, q.nuca[0] - cabeceo * d.rCraneo * 0.35, q.nuca[1] + Math.min(0, cabeceo) * d.rCraneo * 0.7 - Math.abs(Math.sin(giro)) * d.rCraneo * 0.3]);
  const C = (p: V): V => mas(nuca, gira(p, giro, cabeceo, ladeo));
  const G = (v: V): V => gira(v, giro, cabeceo, ladeo);
  const deCuello = uno(menos(nuca, base));
  hueso("cuello", "cuerpo", base, nuca, d.rCuello[0], d.rCuello[1], uno(cruz(deCuello, [1, 0, 0])));
  const deCraneo = (p: V): V => mas(d.craneo, p);
  hueso("craneo", "cabeza", C(deCraneo([-d.ancho, 0, 0])), C(deCraneo([d.ancho, 0, 0])), d.rCraneo, d.rCraneo, G([0, 1, 0]));
  const gesto = s.gesto ?? "normal";
  const atentas = entre((s.orejas ?? 0) + (gesto === "sorpresa" ? 0.8 : gesto === "dormido" ? -0.35 : 0), -1, 1);

  if (e === "perro") {
    const [rm, rp] = d.rMorro;
    hueso("hocico", "cabeza", C(deCraneo(d.morro)), C(deCraneo(d.punta)), rm, rp, G([0, 1, 0]));
    // la mandíbula: cerrada, asoma apenas y hace la línea de la boca; contento, la abre y saca la lengua
    const abre = gesto === "feliz" ? 0.36 : 0;
    const bisagra = deCraneo([0, -0.052, 0.045]);
    const J = (p: V): V => C(mas(bisagra, gira(p, 0, abre)));
    hueso("quijada", "quijada", J([0, 0, 0]), J([0, -0.018, 0.108]), 0.036, 0.021, G([0, 1, 0]));
    if (abre > 0.3) hueso("lengua", "lengua", J([0, 0.018, 0.05]), J([0, 0.006, 0.116]), 0.015, 0.019, G([0, 1, 0]));
    const trufa = deCraneo(mas(d.punta, [0, 0.019, 0.032]));
    hueso("nariz", "nariz", C(mas(trufa, [-0.008, 0, 0])), C(mas(trufa, [0.008, 0, 0])), 0.0185, 0.0185, G([0, 1, 0]));
    // el surco bajo la nariz y la comisura
    const y = d.punta[1];
    lineas.push({ pieza: "cabeza", a: C(deCraneo([0, y - 0.004, d.punta[2] + 0.037])), b: C(deCraneo([0, y - 0.028, d.punta[2] + 0.026])), ra: 0.003, rb: 0.0025, n: G([0, -0.1, 1]) });
    for (const l of [-1, 1]) {
      // orejas dobladas: nacen arriba del cráneo, salen y caen. Atentas, la base sube y se abren; atrás, se pegan
      const alza = atentas > 0 ? atentas * 0.024 : atentas * 0.016, atras = atentas < 0 ? atentas * 0.034 : 0;
      const o1 = deCraneo([l * 0.062, 0.052 + alza * 0.4, -0.014 + atras * 0.4]);
      const o2 = deCraneo([l * (0.112 + Math.max(0, atentas) * 0.012), 0.034 + alza * 1.5, -0.008 + atras]);
      const o3 = deCraneo([l * (0.118 + Math.max(0, atentas) * 0.02), -0.062 + alza * 1.1, 0.012 + atras * 1.2]);
      const p = l < 0 ? "orejaI" : "orejaD";
      hueso("oreja", p, C(o1), C(o2), 0.026, 0.034, G([l, 0.4, 0]));
      hueso("oreja", p, C(o2), C(o3), 0.034, 0.026, G([l, 0, 0]));
    }
  } else {
    const [rm, rp] = d.rMorro;
    // dos mofletes y un morrito corto
    hueso("hocico", "cabeza", C(deCraneo(mas(d.morro, [-0.014, 0, 0]))), C(deCraneo(mas(d.morro, [0.014, 0, 0]))), rm, rm, G([0, 1, 0]));
    hueso("hocico", "cabeza", C(deCraneo(d.morro)), C(deCraneo(d.punta)), rm * 0.9, rp, G([0, 1, 0]));
    const y = -0.014, z = 0.0945;
    ovalos.push({ pieza: "cabeza", que: "nariz", c: C(deCraneo([0, y, z])), u: G([0.0095, 0, 0]), v: G([0, 0.0068, 0]), n: G([0, 0.25, 0.97]) });
    const boca = deCraneo([0, y - 0.017, z + 0.001]);
    lineas.push({ pieza: "cabeza", a: C(deCraneo([0, y - 0.005, z])), b: C(boca), ra: 0.0024, rb: 0.0024, n: G([0, 0, 1]) });
    const ancha = gesto === "feliz" ? 0.021 : 0.016, cae = gesto === "feliz" ? 0.007 : 0.002;
    for (const l of [-1, 1]) {
      const media = C(mas(boca, [l * ancha * 0.5, -0.0045, -0.002])), n = G([l * 0.3, -0.1, 0.95]);
      lineas.push({ pieza: "cabeza", a: C(boca), b: media, ra: 0.0024, rb: 0.0026, n }, { pieza: "cabeza", a: media, b: C(mas(boca, [l * ancha, cae, -0.006])), ra: 0.0026, rb: 0.0016, n });
    }
    for (const l of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const desde = deCraneo([l * 0.03, -0.022 - i * 0.008, 0.068]);
        lineas.push({ pieza: "cabeza", a: C(desde), b: C(mas(desde, [l * 0.078, 0.014 - i * 0.017, -0.012])), ra: 0.0019, rb: 0.0008, n: G([l * 0.45, 0, 0.9]), suelta: true });
      }
      // orejas de punta: anchas en la base; atrás, se aplanan hacia los lados
      const cae2 = Math.max(0, -atentas);
      const o1 = deCraneo([l * 0.05, 0.04, -0.004 - cae2 * 0.01]);
      const o2 = deCraneo([l * (0.064 + cae2 * 0.045 + Math.max(0, atentas) * -0.004), 0.112 - cae2 * 0.05 + Math.max(0, atentas) * 0.008, -0.004 - cae2 * 0.03]);
      const p = l < 0 ? "orejaI" : "orejaD";
      hueso("oreja", p, C(o1), C(o2), 0.031, 0.005, G([l * 0.3, 0, 1]));
    }
  }

  // los ojos: puntos de tinta, como los de la gente; el gato lleva su iris
  for (const l of [-1, 1]) {
    const c = deCraneo([l * d.ojo[0], d.ojo[1], d.ojo[2]]);
    const n = uno([l * 0.52, 0.16, 0.84]);
    const u = uno(cruz([0, 1, 0], n)), v = cruz(n, u);
    const cerrado = gesto === "parpadeo" || gesto === "dormido" || (gesto === "guino" && l < 0) || (gesto === "feliz" && e === "gato");
    const [ru, rv] = d.rOjo;
    if (cerrado) {
      const arco = gesto === "feliz" ? 0.55 : -0.5;
      const P = (x: number, y: number) => C(mas(mas(c, u, x * ru * 1.35), v, y * rv));
      const pts = [P(-1, 0), P(-0.4, arco), P(0.4, arco), P(1, 0)];
      for (let i = 0; i < 3; i++) lineas.push({ pieza: "cabeza", a: pts[i], b: pts[i + 1], ra: i ? 0.0042 : 0.0026, rb: i < 2 ? 0.0042 : 0.0026, n: G(n), ojo: true });
      continue;
    }
    const g = gesto === "sorpresa" ? 1.22 : 1, alto = gesto === "concentrado" ? 0.68 : 1;
    const ov = (que: Ovalo["que"], a: number, b: number, dx = 0, dy = 0) =>
      ovalos.push({ pieza: "cabeza", que, c: C(mas(mas(c, u, dx * ru * g), v, dy * rv * g)), u: G(por(u, ru * a * g)), v: G(por(v, rv * b * g * (que === "brillo" ? 1 : alto))), n: G(n), ojo: true });
    ov("ojo", 1, 1);
    if (e === "gato") { ov("iris", 0.76, 0.76); ov("pupila", gesto === "sorpresa" ? 0.52 : 0.34, 0.66); }
    ov("brillo", 0.3, 0.27, -0.28, 0.36);
    // el párpado: una ceja corta en el perro, la comisura en el gato
    if (e === "perro") {
      const alza = gesto === "sorpresa" ? 0.012 : gesto === "concentrado" ? -0.004 : 0;
      // en reposo es un arco que cae hacia fuera: una cara buena desde cualquier lado. Concentrado, recta y hacia dentro
      const P = (x: number, y: number) => C(mas(mas(c, u, x), v, y + alza));
      if (gesto === "concentrado") lineas.push({ pieza: "cabeza", a: P(-0.012, 0.034 - 0.006 * l), b: P(0.012, 0.034 + 0.006 * l), ra: 0.0032, rb: 0.0032, n: G(n), ojo: true });
      else for (const m of [-1, 1]) lineas.push({ pieza: "cabeza", a: P(0, 0.039), b: P(m * 0.013, m * l < 0 ? 0.0365 : 0.031), ra: 0.0034, rb: 0.0024, n: G(n), ojo: true });
    } else lineas.push({ pieza: "cabeza", a: C(mas(mas(c, u, l * ru * 0.8), v, rv * 0.2)), b: C(mas(mas(c, u, l * ru * 1.45), v, rv * 0.62)), ra: 0.0032, rb: 0.0012, n: G(n), ojo: true });
  }

  // las patas
  const patas = {} as Esqueleto["patas"];
  const boca = Math.max(0, Math.cos(s.rodar ?? 0) * -1); // panza arriba: 1
  for (const p of PATAS) {
    const lado = p[1] === "I" ? -1 : 1, del = p[0] === "D";
    const pone = descanso(e, q, p);
    const { p: pie0, alto } = s.pies?.[p] ?? { p: pone, alto: 0 };
    let pie: V = mas(pie0, [0, alto * d.cruz * (del ? 0.13 : 0.11), 0]);
    const pieza = del ? (lado < 0 ? "delI" : "delD") : lado < 0 ? "trasI" : "trasD";
    const [l1, l2, l3] = del ? d.delantera : d.trasera;
    const [r1, r2, r3] = del ? d.rDelantera : d.rTrasera;
    const de = del ? pecho : cadera;
    const [ox, oy, oz] = del ? d.hombro : d.anca;
    // el hombro acompaña al paso: la paletilla resbala sobre las costillas
    const adelanto = entre(pie[2] - pone[2], -0.3, 0.3) * (del ? 0.38 : 0.12);
    const hombro = mas(de, [lado * (ox + (del ? q.del[1] * 0.4 : q.tras[1] * 0.7)), oy, oz + adelanto]);
    if (boca) pie = mezclaV(pie, mas(hombro, [0, -(l1 + l2) * 0.62, del ? l2 * 0.3 : -l2 * 0.1]), boca);
    const posa = del ? q.mano : q.posada;
    // la caña: de pie sube derecha (un poco hacia atrás la trasera); la pata que se queda atrás la echa hacia delante, y
    // el talón se despega; posada, va tumbada hacia atrás
    const queda = (pie[2] - pone[2]) / d.cruz;
    const dobl = alto * (del ? 1.15 : 0.55) + (queda < 0 ? queda * (del ? 0.9 : 1.7) : queda * 0.5) * (1 - posa);
    const inclina = mezcla((del ? 0.12 : 0.18) + dobl, del ? 1.42 : 1.4, posa) + boca * 0.6;
    const cana: V = mas(pie, [0, Math.cos(inclina) * l3 + d.rPata * (1 - boca), -Math.sin(inclina) * l3]);
    const polo: V = del ? [lado * 0.12, 0.05, -1] : [lado * 0.1 * posa, 0.25 + posa * 0.7, 1];
    const { medio: articula, fin, falta } = dobla(hombro, cana, l1, l2, polo);
    const medio = boca ? articula : suelo(articula, r2 * 0.8); // echado, el codo descansa en el suelo
    const pisa = mas(pie, [0, d.rPata * (1 - boca), 0]);
    const lejos = menos(fin, cana); // si no llega, la pata entera cuelga del hueso: nunca se parte
    const pisaR = mas(pisa, lejos);
    const nombre = del ? "del" : "tras";
    hueso(`${nombre}1`, pieza, hombro, medio, r1, r2, [0, 0, 1]);
    hueso(`${nombre}2`, pieza, medio, fin, r2, r3, [0, 0, 1]);
    hueso(`${nombre}3`, pieza, fin, pisaR, r3, d.rPata * 0.96, [0, 0, 1]);
    const caeDedo = -Math.sin(entre(alto * 0.7, 0, 1)) * d.dedos;
    hueso("mano", pieza, pisaR, mas(pisaR, [0, caeDedo * (1 - boca), d.dedos]), d.rPata, d.rPata * 0.94, [0, 1, 0]);
    patas[p] = { p: pisaR, alto, falta };
  }

  // la cola: una cadena que sube, se curva y se enrosca
  const alza = s.alza ?? 0, meneo = s.meneo ?? 0;
  const [sube, curva, lado] = q.cola;
  // `curva` es lo que gira en total: hacia arriba en el perro; el gato la lleva derecha y solo dobla la punta
  const e0 = mezcla(sube, e === "perro" ? 0.8 : 1.5, alza), c0 = mezcla(curva, e === "perro" ? 1.25 : 0, alza);
  const tramos = 12, lt = d.cola / tramos;
  let en = mas(mas(cadera, arriba, d.rCadera * 0.42), eje, -d.rCadera * 0.6);
  const enSuelo = q.posada * (1 - alza), caida = Math.asin(entre(eje[1], -1, 1)) * (1 - enSuelo) * 0.4;
  for (let i = 0; i < tramos; i++) {
    const u = i / (tramos - 1);
    const dobla = e === "gato" ? alza * (0.22 * Math.sin(u * Math.PI) - 1.5 * Math.max(0, (u - 0.4) / 0.6) ** 2) : 0;
    const el = e0 + c0 * u + dobla - caida;
    const tuerce = lado * (1 - alza) * ((i + 0.6) / tramos) + meneo * (0.45 + 0.75 * u);
    const a = mas(en, [Math.sin(tuerce) * Math.cos(el) * lt + (alza > 0.5 ? Math.sin(meneo * (0.3 + u)) * lt * 0.6 : 0), Math.sin(el) * lt, -Math.cos(tuerce) * Math.cos(el) * lt]);
    const ra = mezcla(d.rCola[0], d.rCola[1], i / tramos), rb = mezcla(d.rCola[0], d.rCola[1], (i + 1) / tramos);
    const b = suelo(a, rb);
    hueso(`cola${i}`, "cola", en, b, ra, rb, [0, 1, 0]);
    en = b;
  }

  // el tamaño de la cabeza, desde la nuca
  const crece = (p: V): V => mas(nuca, menos(p, nuca), d.cab);
  const deCabeza = (pieza: string) => pieza === "cabeza" || pieza === "quijada" || pieza === "lengua" || pieza === "nariz" || pieza.startsWith("oreja");
  for (const h of huesos) if (deCabeza(h.pieza)) { h.a = crece(h.a); h.b = crece(h.b); h.ra *= d.cab; h.rb *= d.cab; }
  for (const o of ovalos) { o.c = crece(o.c); o.u = por(o.u, d.cab); o.v = por(o.v, d.cab); }
  for (const l of lineas) { l.a = crece(l.a); l.b = crece(l.b); l.ra *= d.cab; l.rb *= d.cab; }

  let frente = G([0, 0, 1]);
  let cabeza = crece(C(deCraneo(e === "perro" ? [0, -0.012, 0.045] : [0, 0.008, 0.012])));
  if (s.rodar) {
    // panza arriba: todo gira sobre el eje largo, y el lomo queda en el suelo
    const eje0 = pecho[1], R = s.rodar;
    const apoya = mezcla(0, d.rPecho * 0.98 - eje0, boca);
    const rueda = (p: V): V => { const [x, y, z] = [p[0], p[1] - eje0, p[2]]; return [x * Math.cos(R) - y * Math.sin(R), x * Math.sin(R) + y * Math.cos(R) + eje0 + apoya, z]; };
    const vuelta = (p: V): V => [p[0] * Math.cos(R) - p[1] * Math.sin(R), p[0] * Math.sin(R) + p[1] * Math.cos(R), p[2]];
    for (const h of huesos) { h.a = rueda(h.a); h.b = rueda(h.b); h.lomo = vuelta(h.lomo); }
    for (const o of ovalos) { o.c = rueda(o.c); o.u = vuelta(o.u); o.v = vuelta(o.v); o.n = vuelta(o.n); }
    for (const l of lineas) { l.a = rueda(l.a); l.b = rueda(l.b); l.n = vuelta(l.n); }
    for (const p of PATAS) patas[p] = { ...patas[p], p: rueda(patas[p].p) };
    cabeza = rueda(cabeza);
    frente = vuelta(frente);
  }
  return { huesos, ovalos, lineas, frente, cabeza, rCabeza: d.rCabeza * d.cab, patas };
};
const mezclaV = (a: V, b: V, k: number): V => [mezcla(a[0], b[0], k), mezcla(a[1], b[1], k), mezcla(a[2], b[2], k)];

/** la espalda (sin cabeza) y la cabeza, a qué altura llegan: lo que se compara con una persona */
export const alturas = (e: Especie) => {
  const { huesos } = esqueleto(e, { postura: postura(e, "parado") });
  const alto = (partes: string[]) => Math.max(...huesos.filter((h) => partes.includes(h.parte)).flatMap((h) => [h.a[1] + h.ra, h.b[1] + h.rb]));
  const z = huesos.filter((h) => !h.parte.startsWith("cola")).flatMap((h) => [h.a[2] + h.ra, h.b[2] + h.rb, h.a[2] - h.ra, h.b[2] - h.rb]);
  return { lomo: alto(["cadera", "lomo"]), cabeza: alto(["craneo"]), largo: Math.max(...z) - Math.min(...z) };
};

