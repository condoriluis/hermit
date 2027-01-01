/**
 * El plan del mundo: qué hay en la escena, dónde y desde dónde se mira en cada cuadro. Sale de `mundo` en edicion.json, que
 * escribe el director: cuántas cosas son, la cifra que las cuenta, los planos y los huecos que dejan los textos. Aquí no hay
 * nada de dibujo ni de three, ni en los tipos (eso es `escena.ts`): con esto las pruebas cuentan lo que se ve y miden que nada se tape.
 *
 * Las cosas que se cuentan (`contada`) son exactamente las que dice la cifra. Lo que solo ambienta nunca es de la misma
 * clase que lo que se está contando.
 */
import { azar, lerp, lim, rebota, sale, suave } from "./cuentas.ts";
import { bajoLinea, ejes, encuadra, evitaElSol, ocupa, proyecta, rincones, toca, type Camara, type Recuadro, type V3 } from "./encuadre.ts";
import { bulto, camaraDe, DESFILE, letrasDe, MESA, type Mirada, type Puesta } from "./puestas.ts";

/** Lo que hace una persona, y dónde está. La dibuja `personajes.ts`. */
export type Gesto = "pie" | "senala" | "sorpresa" | "abanica" | "piensa" | "celebra" | "preocupa" | "anda" | "prende" | "maneja" | "equilibra" | "descansa";
export type Cara = "normal" | "feliz" | "sorpresa" | "preocupa" | "calor" | "cierra";
export type Quien = { x: number; y: number; z: number; ry: number; s: number; gesto: Gesto; i: number; /** Hacia dónde señala o mira, a su izquierda o derecha y hacia arriba. */ hacia?: [number, number]; /** Cuándo empieza el gesto, en segundos. */ desde?: number; /** Sobre qué va parado (la matriz, por columnas): su sitio se cuenta desde ahí. */ en?: { elements: number[] }; /** Lo que no se le pone: va sentado, o se mira desde sus ojos. */ sin?: ("piernas" | "cabeza")[]; /** La cara, si no es la del gesto. */ cara?: Cara; /** Cómo va vestido, si no sale de su número. */ viste?: Viste };
/** La ropa, el pantalón, la piel y el pelo; cuál de los peinados montados (`pelo…`) y lo ancho del cuerpo. */
export type Viste = { tintes: [string, string, string, string]; pelo: number; ancho?: number };
export type Lugar = "puerto" | "ciudad" | "campo";
export type Objeto = "persona" | "auto" | "bus" | "camion" | "lancha" | "ferry" | "casa" | "edificio" | "arbol" | "moneda" | "billete" | "telefono" | "foco" | "refrigerador" | "antena" | "molino";
/** Un grupo de cosas iguales: las de una fila de la tabla. `de`: cuántas se dibujan en total si solo `n` van en color.
 *  `por`: van en corros de tantas. `lleva`: la gente que va en cada lancha. `color`: cuál de `GRUPOS`. */
export type Bloque = { id: string; objeto: Objeto; n: number; de?: number; por?: number; lleva?: number; color?: number };
/** Lo que sostiene la cifra cuando va sola, o detrás de poca gente, y lo que hay a su alrededor (`tramoya.ts`). */
export type Con = "gasolinera" | "estacion" | "parada" | "mercado" | "dinero" | "cosecha" | "hogar";
/** `calle`: entre lo que se cuenta, a la altura de quien pasa, con lo que dice la cifra en un letrero. `grupo`: cuál, en una
 *  comparación. */
export type Plano = {
  f0: number;
  tipo: "general" | "alto" | "cerca" | "bajo" | "calle";
  lado: 1 | -1;
  grupo?: number;
  /** El hueco de la cifra en este plano, si no es el de la toma. */
  zona?: number[];
  /** Cómo se ve a quien reacciona: de la cintura para arriba, o solo su cara. */
  gente?: "cerca" | "cara";
  primer?: Primer;
  /** Desde dónde se mira una escena armada (`puestas.ts`) o una cosa enorme. */
  vista?: Vista3D;
  /** Lo que se lee en este plano, si ya se fue el título. */
  textos?: number[][];
};
export type Vista3D = Mirada | "interruptor" | "humo" | "abajo" | "filamento";
/** Lo que llena el tercio de abajo, entre quien mira y lo que se cuenta (`primeros.ts`). */
export type Primer = "muro" | "cerca" | "puesto" | "jardinera" | "agua" | "camino" | "trigo" | "maiz" | "col" | "flores";
export type Toma = {
  f0: number;
  f1: number;
  forma: "paisaje" | "cifra" | "multitud" | "grupos" | "escala" | Puesta["tipo"];
  /** Una escena armada (`puestas.ts`): la fila de la que habla cada plano va en su `grupo`; sin él, todas. */
  puesta?: Puesta;
  /** Alguien, de cerca, que reacciona a la cifra. */
  gesto?: Gesto;
  planos: Plano[];
  bloques: Bloque[];
  con?: Con;
  /** La hora de esta toma, si no es la del video. */
  hora?: number;
  /** Una sola cosa, del alto de un edificio, bajo el texto de una tarjeta; un foco se enciende en `prende`. */
  gigante?: { objeto: Objeto; prende: number; apaga?: number };
  /** Lo que dice el letrero de un plano de calle desde cada cuadro, y lo que mide cada letra. Sin `grande`, la cifra. */
  letreros?: { f: number; grande?: string; chico: string; grupo?: number }[];
  anchos?: Record<string, number>;
  /** Con `de`: cuántas cuentan desde cada cuadro. */
  cambios?: { f: number; n: number; texto: string }[];
  /** La cifra que está en la escena, entera desde que sale: a medio contar diría un dato que no es. Y lo ancho de cada letra (em). */
  cifra?: { texto: string; anchos: Record<string, number> };
  /** Los cuadros en que llega la primera y la última cosa. */
  cuenta?: [number, number];
  /** En píxeles: el hueco de la cifra y los rótulos, el de las cosas, y lo que ocupa cada texto. */
  zona: number[];
  marco: number[];
  textos: number[][];
  /** Lo que mide el rótulo de cada bloque, en píxeles. */
  rotulo?: [number, number];
  /** La capa de la que salen los nombres de los rótulos. */
  rotulos?: string;
  /** Detrás de una gráfica: quieto, borroso y oscuro. */
  velo?: boolean;
};
export type Doc = { lugar: Lugar; hora: [number, number]; semilla: number; color: string; tomas: Toma[] };

/** Lo que mide cada cosa (ancho, alto, largo) y lo que ocupa su sitio. `pila`: cuántas van una sobre otra. Lo que cabe en una
 *  mano se dibuja grande, todo igual de grande. */
export const MEDIDAS: Record<Objeto, { w: number; h: number; l: number; dx: number; dz: number; pila?: number; llega: "anda" | "rueda" | "crece" | "cae" }> = {
  persona: { w: 0.6, h: 1.8, l: 0.5, dx: 1, dz: 1.15, llega: "anda" },
  auto: { w: 1.8, h: 1.5, l: 4.3, dx: 3.3, dz: 6, llega: "rueda" },
  bus: { w: 2.5, h: 3.2, l: 11.5, dx: 3.9, dz: 14, llega: "rueda" },
  camion: { w: 2.5, h: 3.8, l: 13, dx: 4.1, dz: 15.5, llega: "rueda" },
  lancha: { w: 2.4, h: 1.7, l: 6.8, dx: 5, dz: 9.6, llega: "rueda" },
  ferry: { w: 14, h: 19, l: 64, dx: 30, dz: 78, llega: "rueda" },
  casa: { w: 9, h: 9, l: 8, dx: 13.5, dz: 14, llega: "crece" },
  edificio: { w: 15, h: 44, l: 15, dx: 25, dz: 26, llega: "crece" },
  arbol: { w: 4.6, h: 6.4, l: 4.6, dx: 6.2, dz: 6.4, llega: "crece" },
  moneda: { w: 2.3, h: 0.36, l: 2.3, dx: 3, dz: 3, pila: 10, llega: "cae" },
  billete: { w: 2.7, h: 0.5, l: 1.3, dx: 3.4, dz: 2.1, pila: 8, llega: "cae" },
  telefono: { w: 1.7, h: 3.5, l: 1, dx: 2.9, dz: 3.4, llega: "crece" },
  foco: { w: 1.3, h: 2.2, l: 1.3, dx: 2.5, dz: 2.6, llega: "crece" },
  refrigerador: { w: 0.85, h: 1.9, l: 0.8, dx: 1.9, dz: 2.2, llega: "crece" },
  antena: { w: 4, h: 30, l: 4, dx: 13, dz: 13, llega: "crece" },
  molino: { w: 19, h: 33, l: 4, dx: 21, dz: 25, llega: "crece" },
};
export const ruedan = (o: Objeto) => o === "auto" || o === "bus" || o === "camion";
export const flotan = (o: Objeto) => o === "lancha" || o === "ferry";
/** El muelle del puerto, donde va su gente. */
export const MUELLE = { x: 12, w: 14, z0: -134, z1: -54, y: 2.2 };

/** Cada tarima: a qué altura deja la cifra, cuánto mide de fondo y cómo de ancha es la cifra que lleva. */
export const TARIMAS: Record<Con, { alto: number; l: number; ancho: number }> = {
  gasolinera: { alto: 5.4, l: 9, ancho: 17 },
  estacion: { alto: 4.1, l: 4.6, ancho: 19 },
  parada: { alto: 2.62, l: 1.7, ancho: 16 },
  mercado: { alto: 3.1, l: 3.4, ancho: 14 },
  dinero: { alto: 2, l: 3.2, ancho: 12.5 },
  cosecha: { alto: 2.3, l: 1.9, ancho: 12 },
  hogar: { alto: 1.25, l: 0.9, ancho: 13 },
};
export type Tarima = { con: Con; x: number; z: number; w: number; l: number; alto: number; poca: boolean };
/** Una cosa en su sitio. `i`: su número, del que salen sus colores. `anda`: lo que lleva caminado, en pasos. */
export type Cosa = { que: Objeto; i: number; x: number; y: number; z: number; ry: number; s: number; anda?: number; v?: number; bloque?: number; contada?: boolean; gris?: boolean; junta?: boolean };
export type Letra = { c: string; x: number; y: number; z: number; ry: number; rx: number; k: number; hondo?: number; tinta?: "grande" | "chico"; color?: string };
/** El letrero de un plano de calle: su centro, lo que mide y cómo está girado. */
export type Letrero = { x: number; y: number; z: number; w: number; h: number; rx: number; suelo: number; fijo: number };
export type Suelo = { tipo: "asfalto" | "plaza" | "campo"; x: number; z0: number; z1: number; carriles: number; dx: number };
export type Estado = {
  toma: Toma;
  /** Cuál es, para vestir el lugar. */
  k: number;
  plano: Plano;
  cosas: Cosa[];
  letras: Letra[];
  /** Cuántas contadas llegaron, y lo que dice la cifra con ellas. */
  llegadas: number;
  dice: string;
  cam: Camara;
  foco?: { d: number; abre: number };
  hora: number;
  sol: [number, number];
  sombra: { c: V3; r: number };
  suelo: Suelo[];
  tarima?: Tarima;
  /** Delante de la primera fila: ahí empieza lo que adorna el suelo cuando se mira desde arriba. */
  delante?: { x: number; z: number; w: number };
  letrero?: Letrero;
  /** Lo que hay entre quien mira y lo que se cuenta, cuando queda suelo de sobra: su centro y de dónde a dónde va. */
  frente?: { x: number; z0: number; z1: number };
  /** El primer plano: desde dónde se pone, la línea que no pasa y, si va de pie, a qué distancia. `corre`: junto a un desfile. */
  primer?: { tipo: Primer; cam: Camara; linea: number; d?: number; corre?: boolean; atras?: number; cams?: Camara[] };
  bandas: { x: number; z0: number; z1: number; w: number; color: number }[];
  rotulos: { id: string; color: number; x: number; y: number }[];
  /** La puesta, la fila de la que se habla (−1, todas; una más que la última, a dónde llega) y el cuadro. */
  puesta?: { foco: number; vista?: Vista3D; f: number; abre: Camara; antes?: number; /** Si es la primera vez que se habla de esa fila. */ primera: boolean };
  gente: Quien[];
  /** La calle de un barrio: su centro, lo largo y la mitad de lo que hay entre las casas. */
  barrio?: { x: number; z0: number; z1: number; medio: number; cruce?: number; puente?: { y: number; z: number; w: number } };
};

/** Lo que el lugar deja libre, y si una caja (el centro de su base y sus medidas) taparía algo de la toma. */
export type Claro = { x0: number; x1: number; z0: number; z1: number; vacia: boolean; sombrea: (x: number, z: number, medio: number, alto: number) => boolean; estorba: (c: V3, w: number, h: number, l: number) => boolean };

/** Lo alto de una cifra de la escena por cada unidad de letra, y lo que se separan. */
export const LETRA = { alto: 0.72, junta: 0.05, hondo: 0.24 };
/** De dónde viene la luz a cada hora: día, hora dorada, ocaso y noche (la luna). */
const SOLES: [number, number][] = [[132, 40], [64, 16], [-9, 11], [-118, 42]];

type Sitio = { x: number; y: number; fondo: number; ry: number };
/** Dónde se ponen las cosas de cada lugar: el centro y la línea del fondo; de ahí crecen hacia quien mira. */
function sitio(lugar: Lugar, o: Objeto): Sitio {
  if (lugar === "puerto") return o === "persona" ? { x: MUELLE.x, y: MUELLE.y, fondo: MUELLE.z1 - 1.8, ry: 0 } : { x: 6, y: 0, fondo: -6, ry: 0 };
  return { x: 0, y: ruedan(o) ? 0.04 : lugar === "ciudad" ? 0.18 : 0.06, fondo: -14, ry: 0 };
}

/** Un grupo en su sitio. Cada puesto es un corro de `por` montones (uno, si no va por corros) de `pila` cosas; `dentro`: las
 *  columnas del corro. `x`, el centro; `z`, la primera fila, y las demás van hacia `sube`. */
type Formacion = { o: Objeto; n: number; cols: number; filas: number; pila: number; por: number; dentro: number; ux: number; uz: number; x: number; y: number; z: number; sube: 1 | -1; w: number; l: number; h: number; foto?: boolean; barrio?: boolean };
const COLS_MUELLE = 11;

function corro(o: Objeto, por: number) {
  const { dx, dz } = MEDIDAS[o];
  const dentro = Math.min(por, Math.max(1, Math.round(Math.sqrt((por * dz) / dx))));
  const hondo = Math.ceil(por / dentro);
  const aire = por > 1 ? 0.9 : 0;
  return { dentro, hondo, ux: (dentro + aire) * dx, uz: (hondo + aire) * dz };
}

/** Un grupo con esas columnas, o con las que lo dejan `hondo` veces más largo que ancho. */
function forma(b: Bloque, s: { x: number; y: number; z: number; sube: 1 | -1 }, pide: { cols?: number; hondo?: number; pila?: number }): Formacion {
  const q = MEDIDAS[b.objeto];
  const n = b.de ?? b.n;
  const pila = pide.pila ?? (n > (q.pila ?? 1) * 4 ? (q.pila ?? 1) : 1);
  const por = b.por ?? 1;
  const { dentro, hondo, ux, uz } = corro(b.objeto, por);
  const corros = Math.ceil(Math.ceil(n / pila) / por);
  const cols = Math.max(1, Math.min(corros, pide.cols ?? Math.round(Math.sqrt((corros * uz) / ux / (pide.hondo ?? 1)))));
  const filas = Math.ceil(corros / cols);
  return { o: b.objeto, n, cols, filas, pila, por, dentro, ux, uz, ...s, w: (cols - 1) * ux + (dentro - 1) * q.dx + q.w, l: (filas - 1) * uz + (hondo - 1) * q.dz + q.l, h: q.h * pila };
}

/** Poca gente, en una o dos filas intercaladas: los que cuentan, delante. */
function foto(b: Bloque, s: { x: number; y: number; z: number }): Formacion {
  const n = b.de ?? b.n;
  const cols = n > 4 ? Math.ceil(n / 2) : n;
  const [ux, uz, q] = [0.72, 0.9, MEDIDAS.persona];
  const filas = Math.ceil(n / cols);
  return { o: "persona", n, cols, filas, pila: 1, por: 1, dentro: 1, ux, uz, ...s, sube: -1, w: (cols - 1) * ux + (filas > 1 ? ux / 2 : 0) + q.w, l: (filas - 1) * uz + q.l, h: q.h, foto: true };
}

/** Pocas casas van a los dos lados de su calle, de frente a ella: lo que separa a las de enfrente y a las vecinas. */
export const BARRIO = { ancho: 19, paso: 12.4, hasta: 24 };
const esBarrio = (b: Bloque, lugar: Lugar) => b.objeto === "casa" && lugar !== "puerto" && !b.por && (b.de ?? b.n) >= 4 && (b.de ?? b.n) <= BARRIO.hasta;

/** Cómo se reparte una toma: cuántas veces más larga que ancha es la formación, cuánto se separan los grupos y cuánto más ancha
 *  que ella va la cifra. */
type Reparto = { hondo: number; holgado: number; cifra: number };
function formaciones(t: Toma, lugar: Lugar, { hondo, holgado }: Reparto): Formacion[] {
  if (!t.bloques.length) return [];
  const s = sitio(lugar, t.bloques[0].objeto);
  if (t.bloques.length === 1) {
    const b = t.bloques[0];
    const n = b.de ?? b.n;
    if (t.con && t.bloques.length) return [foto(b, { x: s.x, y: s.y, z: s.fondo })];
    if (esBarrio(b, lugar)) { const f = forma(b, { x: s.x, y: s.y, z: s.fondo, sube: 1 }, { cols: 2 }); return [{ ...f, ux: BARRIO.ancho, uz: BARRIO.paso, w: BARRIO.ancho + 9, l: (f.filas - 1) * BARRIO.paso + 9, barrio: true }]; }
    if (lugar === "puerto" && b.objeto === "persona" && !b.por) return [forma(b, { x: s.x, y: s.y, z: s.fondo, sube: -1 }, { cols: Math.min(COLS_MUELLE, Math.max(3, Math.round(Math.sqrt(n / 1.6)))) })];
    return [forma(b, { x: s.x, y: s.y, z: s.fondo, sube: lugar === "puerto" && b.objeto === "persona" ? -1 : 1 }, { hondo })];
  }
  // Varias, una junto a otra, desde la misma raya y todas igual de anchas: lo largo dice cuál es más.
  const quita = MEDIDAS[t.bloques[0].objeto].pila ?? 1;
  const pila = Math.max(...t.bloques.map((b) => b.n)) > quita * 4 ? quita : 1;
  const areas = t.bloques.map((b) => { const q = MEDIDAS[b.objeto]; return Math.ceil((b.de ?? b.n) / pila) * q.dx * q.dz; });
  const ancho = Math.sqrt(Math.max(...areas) / (hondo * t.bloques.length));
  const hechas = t.bloques.map((b) => forma(b, { x: 0, y: s.y, z: 0, sube: -1 }, { cols: Math.round(ancho / MEDIDAS[b.objeto].dx) || 1, pila }));
  const anchos = hechas.map((h) => Math.max(h.w, h.cols * h.ux, ancho));
  const aire = Math.max(...anchos) * 0.28 * holgado;
  const largo = Math.max(...hechas.map((h) => h.l));
  let x = s.x - (anchos.reduce((a, b) => a + b, 0) + aire * (anchos.length - 1)) / 2;
  return hechas.map((h, i) => {
    // La raya es donde acaba la primera fila: un ferry y una lancha, parejos por delante.
    const y = { ...h, x: x + anchos[i] / 2, z: s.fondo + largo - MEDIDAS[h.o].l / 2 };
    x += anchos[i] + aire;
    return y;
  });
}

/** El puesto de la cosa `i` de un grupo. */
function puesto(f: Formacion, i: number): { x: number; y: number; z: number; ry: number; fila: number } {
  const q = MEDIDAS[f.o];
  const m = Math.floor(i / f.pila);
  const [c, j] = [Math.floor(m / f.por), m % f.por];
  const [fila, col] = [Math.floor(c / f.cols), c % f.cols];
  if (f.foto) {
    // La fila de atrás se asoma entre los de delante; la que no está llena, centrada.
    const van = Math.min(f.cols, f.n - fila * f.cols);
    return { x: f.x + (col - (van - 1) / 2 + (f.filas > 1 && van === f.cols ? (fila % 2 ? 0.25 : -0.25) : 0)) * f.ux, y: f.y, z: f.z - fila * f.uz + (azar(i, 32) - 0.5) * 0.12, ry: (azar(i, 34) - 0.5) * 0.7, fila };
  }
  if (f.barrio) {
    // Las primeras, las más cercanas.
    const van = f.filas - 1 - fila;
    return { x: f.x + (col - 0.5) * f.ux, y: f.y, z: f.z + van * f.uz, ry: col ? -Math.PI / 2 : Math.PI / 2, fila };
  }
  const suelta = f.o === "persona" ? 0.34 : f.o === "arbol" ? 0.5 : f.pila > 1 ? 0.05 : 0;
  const mueve = (k: number) => (azar(f.pila > 1 ? i : m, k) - 0.5) * suelta;
  const x = (col - (f.cols - 1) / 2) * f.ux + ((j % f.dentro) - (f.dentro - 1) / 2) * q.dx;
  return { x: f.x + x + mueve(31), y: f.y + (i % f.pila) * q.h, z: f.z + f.sube * (fila * f.uz + Math.floor(j / f.dentro) * q.dz) + mueve(32), ry: giro(f.o, i), fila: fila + Math.floor(j / f.dentro) / (Math.ceil(f.por / f.dentro) + 1) };
}
/** Hacia dónde mira cada una: los autos y los barcos, adelante; la gente, casi toda a quien mira. */
function giro(o: Objeto, i: number): number {
  const a = azar(i, 34);
  if (flotan(o) || ruedan(o)) return Math.PI;
  if (o === "persona") return azar(i, 33) > 0.35 ? (a - 0.5) * 1.6 : a * 6.28;
  return o === "arbol" || o === "moneda" ? a * 6.28 : (a - 0.5) * (o === "casa" ? 0.12 : 0.05);
}

const SIN: V3[] = [];
const RAD = Math.PI / 180;
const px = ([x, y, w, h]: number[], W: number, H: number): Recuadro => ({ x0: x / W, y0: y / H, x1: (x + w) / W, y1: (y + h) / H });
type Armada = { t: Toma; grupos: Formacion[]; cifra?: { x: number; y: number; z: number; ry: number; alto: number; w: number }; puntos: V3[]; cosas: V3[]; llega: number[][]; anclas: V3[]; sol: [number, number][]; tarima?: Tarima };
type Vista = { az: [number, number]; el: [number, number]; fov: number };

export class Plan {
  private hechas: Armada[];
  readonly aspecto: number;
  readonly vertical: boolean;
  constructor(public doc: Doc, public ancho: number, public alto: number, private duracion: number) {
    this.aspecto = ancho / alto;
    this.vertical = alto > ancho;
    this.hechas = doc.tomas.map((t) => this.arma(t));
    for (const a of this.hechas) a.sol = a.t.planos.map((_, k) => this.solDe(a, k));
  }

  /** Lo que una toma tiene fijo: dónde está cada grupo, la cifra y cuándo llega cada cosa. De todos los repartos, el que deja
   *  ver más grande lo que se cuenta con la cifra todavía legible y cada rótulo bajo su grupo. */
  private arma(t: Toma): Armada {
    if (!t.bloques.length || t.con || t.puesta) return this.armaCon(t, { hondo: 1, holgado: 1, cifra: 1 });
    let mejor: [number, Armada] | undefined;
    for (const hondo of [0.14, 0.22, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8]) for (const cifra of t.cifra ? [0.62, 0.8, 1, 1.25, 1.5] : [1]) {
      let a = this.armaCon(t, { hondo, holgado: 1, cifra });
      for (let k = 1; k < 12 && t.rotulo && !this.cabenRotulos(a); k++) a = this.armaCon(t, { hondo, holgado: 1.35 ** k, cifra });
      const nota = this.nota(a);
      if (!mejor || nota > mejor[0] * 1.001) mejor = [nota, a];
    }
    return (mejor as [number, Armada])[1];
  }
  /** Lo grande que se ve lo que se cuenta en sus planos. Una cifra de menos de la doceava parte del cuadro la baja. */
  private nota(a: Armada): number {
    const vistos = a.t.planos.filter(deLejos);
    return (vistos.length ? vistos : [{ f0: 0, tipo: "alto", lado: 1 } as Plano]).reduce((s, p) => {
      const { cam, el } = this.camara(a, p, 0.5);
      const mide = 1 / (Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])) * Math.tan((cam.fov * RAD) / 2));
      const r = a.cifra ? ocupa(cam, this.puntosCifra(a, el), this.aspecto) : { y0: 0, y1: 1 };
      return s + mide * Math.min(1, (r.y1 - r.y0) / (this.vertical ? 0.07 : 0.12));
    }, 0);
  }
  private cabenRotulos(a: Armada): boolean {
    const w = (a.t.rotulo?.[0] ?? 0) + 12;
    return a.t.planos.filter(deLejos).every((p) => [0, 1].every((u) => {
      const xs = a.anclas.map((q) => proyecta(this.camara(a, p, u).cam, q, this.aspecto).x * this.ancho);
      return xs.every((x, i) => !i || x - xs[i - 1] >= w);
    }));
  }
  private armaCon(t: Toma, reparto: Reparto): Armada {
    if (t.puesta) return { t, grupos: [], puntos: SIN, cosas: bulto(t.puesta), llega: [], anclas: SIN, sol: [] };
    const grupos = formaciones(t, this.doc.lugar, reparto);
    const muelle = this.doc.lugar === "puerto" && grupos[0]?.o === "persona";
    const s = sitio(this.doc.lugar, grupos[0]?.o ?? (this.doc.lugar === "puerto" ? "lancha" : "auto"));
    const em = (txt: string) => [...txt].reduce((a, c) => a + (t.cifra?.anchos[c] ?? 0.66) + LETRA.junta, -LETRA.junta);
    let cifra: Armada["cifra"];
    if (t.con && t.cifra) return this.armaTarima(t, t.con, grupos, em(t.cifra.texto), s);
    // Detrás de lo que cuenta, y tan atrás que lo más alto no le tape el pie.
    const baja = Math.min(...t.planos.filter((p) => p.tipo !== "cerca").map((p) => this.vista(p, grupos)[1].el[0]), 60);
    if (t.cifra) {
      const e = em(t.cifra.texto);
      const g = grupos[0];
      // Sola, del tamaño de un edificio; con lo que cuenta, tan ancha como ello, y nunca más baja que lo que tiene delante.
      const quiere = g ? (muelle ? 34 : Math.max(g.w * reparto.cifra, (g.h * e) / LETRA.alto)) : 30;
      const alto = lim((quiere / e) * LETRA.alto, g ? Math.max(1.2, g.h * 0.8) : 7, g ? Math.max(26, g.h) : 22);
      const w = (e * alto) / LETRA.alto;
      // En un barrio va sobre un puente, por encima de los tejados.
      const sobre = g?.barrio ? g.h * 1.02 : 0;
      cifra = muelle
        ? { x: MUELLE.x - 9 - w * 0.44, y: 0, z: MUELLE.z1 - Math.min(46, grupos[0].l * 0.62 + 6), ry: 0.62, alto, w }
        : { x: s.x, y: sobre, z: (g ? g.z - MEDIDAS[g.o].l / 2 - Math.max(1, (g.h * 0.92) / Math.tan(baja * RAD)) : s.fondo) - alto * LETRA.hondo, ry: 0, alto, w };
    }
    if (t.gigante) return { t, grupos, puntos: SIN, cosas: rincones([0, 0, 0], ...porte(t.gigante.objeto), GIRA), llega: [], anclas: SIN, sol: [] };
    const cosas = grupos.flatMap((g) => {
      const q = MEDIDAS[g.o];
      const z = g.z + (g.sube * (g.l - q.l)) / 2;
      return rincones([g.x, g.y, z], g.barrio ? g.w * 0.78 : g.w, g.h, g.l);
    });
    const puntos = cifra ? rincones([cifra.x, 0, cifra.z], cifra.w, cifra.y + cifra.alto, cifra.alto * LETRA.hondo, cifra.ry) : SIN;
    const anclas = grupos.length > 1 ? grupos.map((g): V3 => { const q = MEDIDAS[g.o]; return [g.x, g.y, g.z + q.l / 2 + Math.min(1.4, q.dz * 0.15)]; }) : SIN;
    return { t, grupos, cifra, puntos, cosas, anclas, llega: grupos.map((g) => this.turnos(t, g)), sol: [] };
  }

  /** La cifra sobre su tarima; con gente, detrás de ella. */
  private armaTarima(t: Toma, con: Con, grupos: Formacion[], e: number, s: Sitio): Armada {
    const q = TARIMAS[con];
    const g = grupos[0];
    const ancho = g ? g.w * 0.9 : q.ancho;
    const alto = Math.min((ancho / e) * LETRA.alto, ancho * 0.34);
    const w = (e * alto) / LETRA.alto;
    const l = g ? 1.5 : q.l;
    const z = g ? g.z - g.l - 1.3 - l / 2 : s.fondo;
    const tarima: Tarima = { con, x: s.x, z, w: Math.max(w * 1.06, ancho * 0.8) + (g ? 0.3 : 1), l, alto: q.alto, poca: !!g };
    const cifra = { x: s.x, y: q.alto + (s.y || 0), z: z + Math.max(0, l * (con === "mercado" ? 0.2 : 0.5) - alto * LETRA.hondo - 0.12), ry: 0, alto, w };
    const cosas = g ? rincones([g.x, g.y, g.z - (g.l - MEDIDAS.persona.l) / 2], g.w, g.h * 1.03, g.l) : rincones([s.x, 0, z], tarima.w, q.alto, l);
    return { t, grupos, cifra, puntos: rincones([cifra.x, cifra.y, cifra.z], w, alto, alto * LETRA.hondo), cosas, anclas: SIN, llega: grupos.map((x) => this.turnos(t, x)), sol: [], tarima };
  }

  /** En qué cuadro llega cada cosa: por filas, con algo de azar, y todas entre los dos cuadros de `cuenta`. */
  private turnos(t: Toma, g: Formacion): number[] {
    if (!t.cuenta) return Array(g.n).fill(-Infinity);
    const [a, b] = t.cuenta;
    const filas = Array.from({ length: g.n }, (_, i) => puesto(g, i).fila + azar(i, 37) * (g.pila > 1 ? 0.9 : ruedan(g.o) || flotan(g.o) ? 0.75 : 2.2) + (i % g.pila) * 0.04);
    const orden = [...filas.keys()].sort((x, y) => filas[x] - filas[y]);
    const turno = Array<number>(g.n);
    // Si se abre de cerca, los de delante ya están.
    const ya = t.planos[0].tipo === "cerca" && t.planos.length > 1 ? Math.min(Math.floor(g.n * 0.5), 46) : Math.min(1, g.n - 1);
    orden.forEach((q, k) => (turno[q] = k < ya ? -Infinity : Math.round(lerp(a, b, ((k - ya) / Math.max(1, g.n - 1 - ya)) ** 0.85))));
    return turno;
  }

  private rectos(t: Toma, p?: Plano) {
    const z = p?.zona;
    const [mx, my, mw, mh] = t.marco;
    const [x, y] = [Math.min(mx, z?.[0] ?? mx), Math.min(my, z?.[1] ?? my)];
    return { zona: px(z ?? t.zona, this.ancho, this.alto), marco: px([x, y, mx + mw - x, my + mh - y], this.ancho, this.alto) };
  }
  /** Dónde empieza lo que es de los subtítulos, en partes del alto; en una portada, que no lleva, bajo lo que enseña. */
  linea(t: Toma): number {
    // El de los subtítulos es el último.
    const [, y] = t.textos[t.textos.length - 1] ?? [0, 0];
    return (y > this.alto * 0.6 ? y - 14 : t.zona[1] + t.zona[3] + 10) / this.alto;
  }
  private primero(a: Armada, p: Plano, u: number): Estado["primer"] {
    if (!p.primer) return undefined;
    const de = { tipo: p.primer, linea: this.linea(a.t) };
    if (a.t.forma === "desfile" && p.vista !== "cara") return { ...de, corre: true, cam: this.camara(a, p, u).cam };
    const pie = p.primer === "muro" || p.primer === "cerca" || p.primer === "puesto" || p.primer === "jardinera";
    const cam = this.camara(a, p, pie ? lerp(0.5, u, 0.94) : 0.5).cam;
    // La cámara se mueve: el suelo llega hasta lo que se ve en todo el plano.
    if (!pie) { const cams = [0, 0.25, 0.5, 0.75, 1].map((v) => this.camara(a, p, v).cam); return { ...de, cam: a.t.f1 - a.t.f0 < 6 ? cams[0] : cam, cams, atras: Math.max(...cams.map((c) => Math.hypot(c.pos[0] - cam.pos[0], c.pos[2] - cam.pos[2]))) }; }
    // Delante de quien reacciona, que se asoma por encima.
    const [quien] = p.gente === "cerca" || p.vista === "cara" ? this.gente(a, p, u, 0) : [];
    const d = quien ? Math.hypot(quien.x - cam.pos[0], quien.z - cam.pos[2]) * 0.74 : 3.2;
    return { ...de, cam, d };
  }

  /** Desde dónde se mira en cada plano, y si es el muelle. Lo alto no se mira a ras: taparía la cifra. */
  private vista(p: Plano, grupos: Formacion[]): [boolean, Vista] {
    const muelle = this.doc.lugar === "puerto" && grupos[0]?.o === "persona";
    if (grupos.length > 1) return [muelle, { az: [9, -6], el: Math.max(...grupos.map((g) => g.h)) > 5 && !grupos.some((g) => flotan(g.o)) ? [44, 50] : grupos[0].o === "persona" ? [22, 27] : [34, 41], fov: this.vertical ? 42 : 34 }];
    if (grupos[0]?.barrio) return [false, { az: p.tipo === "alto" ? [-9, -2] : [8, 1], el: p.tipo === "alto" ? [22, 26] : p.tipo === "bajo" ? [9, 11] : [13, 16], fov: this.vertical ? 50 : 36 }];
    const V: Record<Plano["tipo"], Vista> = {
      general: { az: [15, 8], el: grupos[0]?.o === "persona" ? [14, 18] : [21, 26], fov: this.vertical ? 42 : 36 },
      alto: { az: [7, -5], el: (grupos[0]?.h ?? 0) > 14 ? [27, 32] : (grupos[0]?.h ?? 0) > 5 ? [42, 48] : [33, 39], fov: this.vertical ? 42 : 34 },
      bajo: { az: [30, 20], el: (grupos[0]?.h ?? 0) > 2.5 ? [15, 18] : [8, 11], fov: this.vertical ? 50 : 44 },
      cerca: { az: [30, 22], el: [8, 10], fov: 44 },
      calle: { az: [15, 8], el: [21, 26], fov: 42 },
    };
    return [muelle, V[p.tipo]];
  }

  /** La cámara de un plano en su parte `u` (0 a 1). */
  private camara(a: Armada, p: Plano, u: number): { cam: Camara; foco?: { d: number; abre: number }; el: number } {
    const { t } = a;
    const e = suave(0, 1, u);
    const { zona, marco } = this.rectos(t, p);
    if (t.gigante) return this.deGigante(a, p, e, u);
    if (t.puesta) return { ...this.dePuesta(t.puesta, t, p, u), el: 0 };
    if (t.forma === "paisaje") return { ...PAISAJES[this.doc.lugar][(this.doc.semilla + this.doc.tomas.indexOf(t) + t.planos.indexOf(p)) % PAISAJES[this.doc.lugar].length](u, zona, this.aspecto, p.lado), el: 8 };
    if (p.tipo === "cerca" && a.grupos[0]) return { ...this.deCerca(a, p, e), el: 10 };
    if (p.tipo === "calle" && a.grupos[0]) return { ...this.deCalle(a, p, e), el: 0 };
    if (a.cifra && (a.tarima || !a.grupos.length)) return this.aPie(a, p, e, u);
    const [muelle, v] = this.vista(p, a.grupos);
    // En el muelle se mira de costado, desde el agua: su gente va en una fila larga.
    const az = muelle ? lerp(...(p.tipo === "alto" ? [52, 44] : [48, 38]) as [number, number], e) : lerp(...v.az, e) * p.lado;
    // Desde más alto, para que el muelle no tape el pie de la cifra.
    const el = lerp(...v.el, e) + (muelle && p.tipo !== "alto" ? (p.tipo === "bajo" ? 20 : 11) : 0);
    const [alto, W] = [t.rotulo?.[1] ?? 0, t.rotulo?.[0] ?? 0];
    // Un rótulo cuelga de su ancla hacia abajo y hacia los dos lados.
    const conRotulo = a.anclas.length ? { ...zona, y1: zona.y1 - alto / this.alto, x0: zona.x0 + W / 2 / this.ancho, x1: zona.x1 - W / 2 / this.ancho } : zona;
    return { cam: encuadra({ fijos: a.cifra ? this.puntosCifra(a, el) : a.anclas, zona: conRotulo, libres: a.cosas, marco, az, el, fov: v.fov, aspecto: this.aspecto, holgura: lerp(1.13, 1.02, sale(u)) }), el };
  }

  /** Una puesta, desde donde dice su plano. */
  private dePuesta(q: Puesta, t: Toma, p: Plano, u: number): { cam: Camara; foco?: { d: number; abre: number } } {
    return camaraDe(q, p.grupo ?? -1, this.rectos(t, p).zona, this.aspecto, this.vertical, p.lado, u, p.vista);
  }

  /** Alrededor de una cosa enorme: desde el suelo, o desde la altura de su mitad. De un foco, también la mano que lo prende, de
   *  dónde le llega la luz y, tan cerca que llena el cuadro, su vidrio. */
  private deGigante(a: Armada, p: Plano, e: number, u: number): { cam: Camara; el: number } {
    const { zona } = this.rectos(a.t, p);
    const V: Record<string, [[number, number], [number, number], number]> = { interruptor: [[13, 7], [1.7, 2.1], 50], humo: [[-26, -14], [1.4, 3.2], 58], abajo: [[30, 14], [0.9, 1.3], 66], filamento: [[-16, 2], [10, 12], 40], bajo: [[24, 10], [1.7, 2.3], 50], alto: [[32, 12], [15, 11], 50], general: [[14, -6], [3.5, 5], 50] };
    const [az, h, fov] = V[p.vista ?? p.tipo] ?? V.general;
    const fijos = p.vista === "humo" ? rincones([-0.5 * PLANTA, 1.4 * PLANTA, 0], 3.2 * PLANTA, 5.2 * PLANTA, PLANTA) : p.vista === "filamento" ? rincones([0, 8.6, 0], 9.5, 7.4, 4) : a.cosas;
    const pide = (el: number) => encuadra({ fijos, zona, libres: [], marco: zona, az: lerp(...az, e) * p.lado, el, fov: this.vertical ? fov : fov * 0.72, aspecto: this.aspecto, holgura: lerp(1.1, 1, sale(u)) });
    let cam = pide(0);
    for (let k = 0; k < 3; k++) cam = pide(Math.asin(lim((lerp(...h, e) - cam.mira[1]) / Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])), -0.5, 0.5)) / RAD);
    return { cam, el: 0 };
  }

  /** En medio de lo que se cuenta, a la altura de quien pasa, avanzando entre sus filas, con el letrero cruzado encima. Lo más
   *  alto que una persona y media no cabe debajo de él: ahí el letrero es la entrada, y las filas empiezan detrás. */
  private deCalle(a: Armada, p: Plano, e: number): { cam: Camara; letrero: Letrero; frente?: Estado["frente"] } {
    const g = a.grupos[p.grupo ?? 0];
    const q = MEDIDAS[g.o];
    const { zona } = this.rectos(a.t, p);
    const frente = g.sube < 0 ? g.z : g.z + (g.filas - 1) * g.uz;
    const entrada = g.h > 4;
    const y = g.y + (g.h > 8 ? 2.3 : g.h * 1.35 + (flotan(g.o) ? 0.9 : 0.35));
    // Por una calle o por la de al lado.
    const x = g.x + (g.cols % 2 ? (g.cols > 1 ? 0.5 : 0.9) * g.ux * p.lado : g.cols >= 6 && p.lado < 0 ? g.ux : 0);
    const fov = this.vertical ? 58 : 38;
    const alto = 2 * Math.tan((fov * RAD) / 2);
    const [fw, fh] = this.vertical ? [0.845, p.zona ? 0.2 : 0.165] : [0.56, 0.3];
    // Lo altísimo se levanta detrás del letrero, que queda a la altura de quien mira.
    const alta = g.h > 14;
    const piso = Math.min(zona.y1, this.vertical ? 0.68 : 0.74);
    const horizonte = alta ? piso + 0.012 : this.vertical ? Math.max(0.6, zona.y0 + fh + 0.05) : 0.58;
    const techo = zona.y0 + 0.004;
    const centro = alta ? piso - fh / 2 : techo + fh / 2;
    const abajo = horizonte - techo - fh;
    const libre = g.y + (entrada ? Math.min(9.6, g.h + 0.6) : g.h + 0.5);
    const avanza = entrada ? 7 : Math.min(9, Math.max(4.5, g.uz * 1.3));
    const llega = frente + (entrada ? 0 : q.l / 2 - Math.min(g.l * 0.25, avanza * 0.55));
    let d = alta ? 24 : Math.max(entrada ? 24 : 13, (libre - y) / Math.max(0.02, abajo * alto));
    if (!entrada) {
      // Entre dos filas; si no hay tantas, detrás de la última.
      const fila = Math.min(g.filas - 0.5, Math.ceil((d - (llega - frente)) / g.uz - 0.5) + 0.5);
      d = Math.max(d, llega - (frente - fila * g.uz));
    }
    const fin = alta ? frente + Math.max(d + 6, (g.h - y) / ((horizonte - techo) * alto)) : entrada ? frente + q.l / 2 + 2.5 + d : llega;
    const z = fin - d;
    const cam: Camara = { pos: [x, y, fin + avanza * (1 - e)], mira: [x, y, fin + avanza * (1 - e) - 30], fov, corre: [zona.x0 + zona.x1 - 1, 1 - 2 * horizonte] };
    const H = alto * d;
    return { cam, letrero: { x, y: y + (horizonte - centro) * H, z, w: fw * H * this.aspecto, h: fh * H, rx: 0, suelo: this.doc.lugar === "puerto" ? -1 : g.y, fijo: y + (horizonte - centro) * H }, ...(entrada ? { frente: { x, z0: frente + q.l / 2 + 1, z1: fin + avanza } } : {}) };
  }
  /** Cómo está el letrero en un cuadro, lo que dice y sus letras. Se voltea al entrar y al cambiar. */
  private rotula(a: Armada, plano: Plano, f: number, dice: string): { letrero: Letrero; letras: Letra[]; frente?: Estado["frente"] } {
    const { letrero: q, frente } = this.deCalle(a, plano, 0);
    const van = (a.t.letreros ?? []).filter((l) => plano.grupo === undefined || l.grupo === plano.grupo);
    const k = van.reduce((m, l, i) => (f >= l.f ? i : m), 0);
    const d = f - (van[k]?.f ?? 0);
    const voltea = k && van[k].f > plano.f0 ? lim(d / 9) : 1;
    const cual = voltea < 0.5 ? van[k - 1] : van[k];
    const primero = a.t.planos.find((p) => p.tipo === "calle" && p.grupo === plano.grupo) === plano;
    // Entra volteándose sobre sus postes, sin cruzar por encima del título.
    const abre = a.t.f0 && primero ? rebota((f - plano.f0 + 1) / 14) : 1;
    const rx = voltea >= 1 ? (abre - 1) * (Math.PI / 2) : voltea < 0.5 ? -voltea * Math.PI : (1 - voltea) * Math.PI;
    const mece = this.doc.lugar === "puerto" ? Math.sin(f / 23) * 0.12 : 0;
    const letrero = { ...q, x: q.x + mece, rx };
    const [c, s] = [Math.cos(rx), Math.sin(rx)];
    const letras: Letra[] = [];
    const linea = (texto: string, y: number, cabe: number, cap: number, tinta: "grande" | "chico") => {
      const anchos = [...texto].map((x) => (a.t.anchos?.[x] ?? a.t.cifra?.anchos[x] ?? 0.66) + LETRA.junta);
      const em = anchos.reduce((m, v) => m + v, -LETRA.junta);
      const t = Math.min(cabe / em, cap / LETRA.alto);
      let x = letrero.x - (em * t) / 2;
      const sube = y - (t * LETRA.alto) / 2;
      const sale = 0.21 + t * LETRA.hondo * 0.15;
      [...texto].forEach((ch, i) => {
        if (ch.trim()) letras.push({ c: ch, x, y: letrero.y + sube * c - sale * s, z: letrero.z + sube * s + sale * c, ry: 0, rx, k: t, hondo: 0.3, tinta });
        x += anchos[i] * t;
      });
    };
    const chico = cual?.chico ?? "";
    linea(cual?.grande ?? dice, chico ? -q.h * 0.1 : 0, q.w * 0.88, q.h * (chico ? 0.54 : 0.66), "grande");
    if (chico) linea(chico, q.h * 0.335, q.w * 0.84, q.h * 0.15, "chico");
    return { letrero, letras, frente };
  }

  /** Como la vería alguien desde la calle: a esa altura del suelo, y el lugar detrás. `alto`, desde una azotea baja. */
  private aPie(a: Armada, p: Plano, e: number, u: number) {
    const { zona, marco } = this.rectos(a.t, p);
    const poca = !!a.grupos.length;
    const V: Record<Plano["tipo"], { az: [number, number]; h: [number, number]; fov: number }> = {
      general: { az: [17, 8], h: poca ? [1.9, 2.2] : [3, 4.4], fov: 42 },
      bajo: { az: poca ? [15, 9] : [33, 24], h: poca ? [1.15, 1.35] : [1.5, 2.1], fov: 46 },
      alto: { az: [-9, 4], h: poca ? [2.9, 3.3] : [7.5, 9], fov: 38 },
      cerca: { az: [20, 12], h: [1.5, 1.6], fov: 42 },
      calle: { az: [17, 8], h: [3, 4.4], fov: 42 },
    };
    const v = V[p.tipo];
    const fov = this.vertical ? v.fov : v.fov * 0.72;
    const pide = (el: number) => encuadra({ fijos: this.puntosCifra(a, 0), zona, libres: a.cosas, marco, az: lerp(...v.az, e) * p.lado, el, fov, aspecto: this.aspecto, holgura: lerp(poca ? 1.05 : 1.1, 1.01, sale(u)) });
    let cam = pide(0);
    // Dos pasadas bastan: la altura de la cámara casi no cambia lo lejos que tiene que estar.
    for (let k = 0; k < 2; k++) cam = pide(Math.asin(lim((lerp(...v.h, e) - cam.mira[1]) / Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])), -0.5, 0.5)) / RAD);
    const d = Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i]));
    return { cam, el: 0, ...(poca ? { foco: { d: d + 1.5, abre: 4 } } : {}) };
  }

  /** La cifra se echa hacia atrás para quien la mira desde arriba. */
  private inclina = (el: number) => -lim((el - 20) / 62) * 1.2;
  private puntosCifra(a: Armada, el: number): V3[] {
    const c = a.cifra;
    if (!c) return SIN;
    const rx = this.inclina(el);
    const [s, k] = [Math.sin(rx), Math.cos(rx)];
    const [S, K] = [Math.sin(c.ry), Math.cos(c.ry)];
    return rincones([0, 0, 0], c.w, c.alto, c.alto * LETRA.hondo).map(([x, y, z]) => { const [Y, Z] = [y * k - z * s, y * s + z * k]; return [c.x + x * K + Z * S, c.y + Y, c.z - x * S + Z * K]; });
  }

  /** A ras de las primeras, con el fondo borroso. Dura poco y no cuenta nada. La cámara va siempre por delante de todas. */
  private deCerca(a: Armada, p: Plano, e: number): { cam: Camara; foco?: { d: number; abre: number } } {
    const g = a.grupos[0];
    const q = MEDIDAS[g.o];
    if (g.barrio) {
      // La fachada de la primera que cuenta, desde la banqueta de enfrente: ahí se prende la luz.
      const c = puesto(g, 0);
      const s = Math.sign(c.x - g.x);
      const mira: V3 = [c.x - s * 3, 4.4, c.z];
      return { cam: { pos: [g.x - s * lerp(4.6, 3.4, e), lerp(2, 2.3, e), c.z + lerp(4, 2.4, e)], mira, fov: this.vertical ? 62 : 44, corre: [0, 0.04] } };
    }
    const alto = q.h * (g.pila > 1 ? g.pila * 0.6 : 1);
    const grande = Math.max(alto, q.l * 0.42, q.w * 0.9);
    const frente = (g.sube > 0 ? g.z + g.l - q.l : g.z) + q.l / 2;
    // La primera fila puede no estar llena: se mira al de su orilla, el último que hay de ese lado.
    const corros = Math.ceil(Math.ceil(g.n / g.pila) / g.por);
    const hay = g.sube > 0 ? corros - (g.filas - 1) * g.cols : g.cols;
    const x = g.x + ((p.lado > 0 ? hay - 1 : 0) - (g.cols - 1) / 2) * g.ux + p.lado * ((g.dentro - 1) / 2) * q.dx;
    const mira: V3 = [x - p.lado * q.dx * 0.35, g.y + alto * (g.o === "persona" ? 0.74 : 0.55), frente - q.l * 0.4];
    const pos: V3 = [x + p.lado * (q.w / 2 + grande * lerp(1.15, 0.75, e)), g.y + alto * (g.o === "persona" ? 0.86 : 0.8) + 0.25, frente + grande * lerp(1.75, 1.6, e) + 0.4];
    const d = Math.hypot(pos[0] - mira[0], pos[1] - mira[1], pos[2] - mira[2]);
    return { cam: { pos, mira, fov: this.vertical ? 46 : 32, corre: [0, this.vertical ? -0.06 : 0] }, foco: { d, abre: 22 } };
  }

  private solDe(a: Armada, k: number): [number, number] {
    const { t } = a;
    const [f0, f1] = [t.planos[k].f0, t.planos[k + 1]?.f0 ?? t.f1];
    const [az, el] = this.soles(this.horaEn((f0 + f1) / 2));
    const vistas = [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const { cam, el: alza } = this.camara(a, t.planos[k], u);
      const letras = (t.planos[k].textos ?? t.textos).map((r) => px(r, this.ancho, this.alto));
      if (t.puesta) for (const q of letrasDe(t.puesta, t.planos[k].grupo ?? -1, t.planos[k].vista).renglones) letras.push(ocupa(cam, rincones([q.x, q.y, q.z], q.ancho, q.alto, 0.3, q.ry), this.aspecto));
      if (t.planos[k].tipo === "calle" && a.grupos[0]) letras.push(ocupa(cam, tabla(this.deCalle(a, t.planos[k], u).letrero), this.aspecto));
      else if (a.cifra && t.planos[k].tipo !== "cerca") letras.push(ocupa(cam, this.puntosCifra(a, alza), this.aspecto));
      return { cam, letras };
    });
    return [evitaElSol(az, el, vistas, this.aspecto), el];
  }
  private horaEn = (f: number) => this.armadaEn(f).t.hora ?? lerp(...this.doc.hora, lim(f / Math.max(1, this.duracion)));
  private soles(h: number): [number, number] {
    const i = Math.min(SOLES.length - 2, Math.floor(h));
    return [0, 1].map((k) => lerp(SOLES[i][k], SOLES[i + 1][k], h - i)) as [number, number];
  }

  private armadaEn = (f: number) => this.hechas.find((x) => f >= x.t.f0 && f < x.t.f1) ?? this.hechas[this.hechas.length - 1];
  /** El plano de un cuadro y qué parte de él lleva, de 0 a 1. */
  private planoEn(t: Toma, f: number): { k: number; plano: Plano; u: number } {
    const k = t.planos.reduce((m, p, i) => (f >= p.f0 ? i : m), 0);
    const plano = t.planos[k];
    return { k, plano, u: lim((f - plano.f0) / Math.max(1, (t.planos[k + 1]?.f0 ?? t.f1) - plano.f0)) };
  }
  /** Lo que mide el letrero de cada plano de calle, para hacerlo una vez. */
  letreros = (): { id: string; q: Letrero }[] => this.hechas.flatMap((a, k) => a.t.planos.flatMap((p, i) => (p.tipo === "calle" && a.grupos[0] ? [{ id: `${k}_${i}`, q: this.deCalle(a, p, 0).letrero }] : [])));
  tarimas = (): (Tarima | undefined)[] => this.hechas.map((a) => a.tarima);
  tomaEn = (f: number): Toma => this.armadaEn(f).t;
  rotulosEn(f: number): Estado["rotulos"] {
    const a = this.armadaEn(f);
    const { plano, u } = this.planoEn(a.t, f);
    if (plano.tipo === "calle") return [];
    return this.rotulos(a, this.camara(a, plano, u).cam);
  }

  /** Cuántas cuentan para la cosa `i`: al cambiar de fila, cada una se entera un poco antes o después. */
  private cuentan(t: Toma, b: Bloque, i: number, f: number): number {
    return (t.cambios ?? []).reduce((n, c) => (f >= c.f + 3 + Math.floor(azar(i, 75) * 9) ? c.n : n), b.n);
  }

  en(f: number): Estado {
    const a = this.armadaEn(f);
    const cual = this.hechas.indexOf(a);
    const { t } = a;
    if (t.velo) f = Math.floor((t.f0 + t.f1) / 2);
    const { k, plano, u } = this.planoEn(t, f);
    const { cam, foco, el } = this.camara(a, plano, u);
    const cosas: Cosa[] = [];
    let llegadas = 0;
    a.grupos.forEach((g, b) => {
      const bloque = t.bloques[b];
      for (let i = 0; i < g.n; i++) {
        const d = f - a.llega[b][i];
        // En un barrio las casas ya están: lo que llega es la luz.
        if (g.barrio && bloque.de) { const c = llega(g, i, 999, this.doc.lugar); const si = (d >= 0 && !(plano.tipo === "cerca" && !i && f < plano.f0 + 12)) && i < this.cuentan(t, bloque, i, f); if (si) llegadas++; cosas.push({ ...c, bloque: b, contada: si, gris: !si }); continue; }
        if (d < 0) continue;
        // En una comparación, si cuentan menos de la mitad son las del fondo: delante se ve lo que falta.
        const van = this.cuentan(t, bloque, i, f);
        const cuenta = !bloque.de || (a.grupos.length > 1 && van * 2 < g.n ? i >= g.n - van : i < van);
        if (cuenta) llegadas++;
        const c = llega(g, i, d, this.doc.lugar);
        cosas.push({ ...c, bloque: b, contada: cuenta, gris: !cuenta, ...(g.foto ? { junta: true } : {}) });
      }
    });
    const dice = (t.cambios ?? []).reduce((x, c) => (f >= c.f + 5 ? c.texto : x), t.cifra?.texto ?? "");
    const calle = plano.tipo === "calle" && a.grupos[0] ? this.rotula(a, plano, f, dice) : undefined;
    const letras = t.puesta ? this.levanta(t, plano, f) : calle ? calle.letras : a.cifra && !(plano.tipo === "cerca" && a.grupos[0]) ? this.letras(a, dice, el, f) : [];
    const suelto = !a.grupos[0]?.barrio && plano.tipo !== "calle" && plano.tipo !== "cerca" && a.grupos.length && !a.tarima;
    const frentes = a.grupos.map((g) => (g.sube < 0 ? g.z : g.z + (g.filas - 1) * g.uz) + MEDIDAS[g.o].l / 2);
    const delante = suelto ? { x: (Math.min(...a.grupos.map((g) => g.x - g.w / 2)) + Math.max(...a.grupos.map((g) => g.x + g.w / 2))) / 2, z: Math.max(...frentes), w: Math.max(...a.grupos.map((g) => g.x + g.w / 2)) - Math.min(...a.grupos.map((g) => g.x - g.w / 2)) } : undefined;
    const puntos = [...a.cosas, ...a.puntos];
    const [x0, x1, z0, z1] = [0, 2].flatMap((i) => [Math.min(...puntos.map((p) => p[i])), Math.max(...puntos.map((p) => p[i]))]);
    const todo = puntos.length ? { c: [(x0 + x1) / 2, t.puesta?.tipo === "mesa" ? MESA.y : 0, (z0 + z1) / 2] as V3, r: Math.min(150, Math.hypot(x1 - x0, z1 - z0) / 2 + 12) } : { c: SOMBRA[this.doc.lugar], r: 95 };
    const sombra = plano.tipo === "cerca" && a.grupos[0] ? { c: cam.mira, r: Math.max(16, Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])) * 2.6) } : calle ? { c: [cam.pos[0], 0, cam.pos[2] - 32] as V3, r: 44 } : todo;
    return { toma: t, k: cual, plano, cosas, letras, llegadas, dice, cam, foco, hora: this.horaEn(f), sol: a.sol[k], sombra, suelo: this.suelo(a), tarima: a.tarima, delante, letrero: calle?.letrero, frente: calle?.frente, bandas: this.bandas(a), rotulos: calle ? [] : this.rotulos(a, cam), gente: this.gente(a, plano, u, f), primer: calle || (plano.tipo === "cerca" && a.grupos[0]) ? undefined : this.primero(a, plano, u), ...(t.puesta ? { puesta: { foco: plano.grupo ?? -1, vista: plano.vista, f, abre: this.camara(a, plano, 0.5).cam, antes: k ? (t.planos[k - 1].grupo ?? -1) : undefined, primera: t.planos.findIndex((x) => x.grupo === plano.grupo) === k } } : {}), ...(a.grupos[0]?.barrio ? { barrio: { ...calleDe(a.grupos[0]), ...(calle ? { z1: this.deCalle(a, plano, 0).cam.pos[2] + 8, cruce: this.deCalle(a, plano, 1).cam.pos[2] - 5.8 } : a.cifra ? { puente: { y: a.cifra.y, z: a.cifra.z, w: a.cifra.w } } : {}) } } : {}) };
  }

  /** Las letras de una puesta, cada renglón tan grande como le quepa. */
  private levanta(t: Toma, plano: Plano, f: number): Letra[] {
    const nace = t.f0 ? rebota((f - t.f0 + 1) / 14) : 1;
    return letrasDe(t.puesta as Puesta, plano.grupo ?? -1, plano.vista).renglones.flatMap((r) => {
      const anchos = [...r.texto].map((c) => (t.anchos?.[c] ?? 0.66) + LETRA.junta);
      const em = anchos.reduce((m, v) => m + v, -LETRA.junta);
      const k = Math.min(r.ancho / em, r.alto / LETRA.alto) * Math.max(0.01, nace);
      let x = (-em * k) / 2;
      return [...r.texto].flatMap((c, i) => {
        const mia = { c, x: r.x + x * Math.cos(r.ry), y: r.y, z: r.z - x * Math.sin(r.ry), ry: r.ry, rx: r.rx ?? 0, k, color: r.color ?? this.doc.color, hondo: 0.8 };
        x += anchos[i] * k;
        return c.trim() ? [mia] : [];
      });
    });
  }
  /** Los que miran lo que se cuenta, puestos por dónde se ven: la cara y las manos, siempre por encima de los subtítulos. */
  private gente(a: Armada, p: Plano, u: number, f: number): Quien[] {
    const { t } = a;
    const n = this.hechas.indexOf(a) + this.doc.semilla;
    const q = t.puesta;
    if (t.gesto && a.cifra) return p.gente ? [this.cerca(a, t.gesto, p, u, n, p.gente === "cara")] : [];
    if (t.gigante?.objeto === "foco" && p.vista === "interruptor") return [this.prende(a, p, n)];
    if (q && p.vista === "cara") { const r = q.filas[p.grupo ?? 0]; return q.tipo === "mesa" ? [] : [this.cerca(a, r.u > 0.5 || r.u < 0.2 ? "sorpresa" : "preocupa", p, u, n + (p.grupo ?? 0) + 2)]; }
    if (q?.tipo === "desfile") {
      if (p.vista === "nivel") return [];
      // De paso, nadie se atraviesa.
      if (p.grupo === undefined || p.grupo < 0) return [];
      // En el casi vacío cabe alguien de pie, con lo que hay a los tobillos.
      if (p.vista === "dentro") return [{ x: p.grupo * DESFILE.paso, y: DESFILE.pie + 0.1, z: 0, ry: 0, s: 1.5, gesto: "sorpresa", i: n + 4 }];
      const { zona } = this.rectos(t);
      return q.filas.flatMap((r, i) => {
        if (p.grupo !== i) return [];
        const gesto: Gesto = r.u > 0.5 ? (["sorpresa", "abanica", "preocupa"] as const)[i % 3] : r.u > 0.2 ? (["piensa", "senala", "piensa"] as const)[i % 3] : "senala";
        const { cam } = camaraDe(q, i, zona, this.aspecto, this.vertical, 1, 1, "baja");
        return this.dePie(cam, this.vertical ? 0.87 : 0.8, this.linea(t) - 0.014, this.vertical ? 0.2 : 0.34, 1, gesto, i);
      });
    }
    if (q?.tipo === "causa") {
      const cam = this.camara(a, p, 0.5).cam;
      const k = p.grupo ?? -1;
      if (p.vista === "humo" || p.vista === "cable") return [];
      const pie = this.linea(t) - 0.012;
      const alto = this.vertical ? 0.19 : 0.34;
      const [x0, x1] = this.vertical ? [0.13, 0.87] : [0.42, 0.93];
      if (k >= 0 && k < q.filas.length) return [this.dePie(cam, k * 2 < q.filas.length - 1 ? x1 : x0, pie, alto, k * 2 < q.filas.length - 1 ? 1 : -1, q.filas[k].origen === "termica" ? "abanica" : "celebra", n + k + 8)];
      return [this.dePie(cam, x0, pie, alto * (k < 0 ? 0.8 : 1), -1, "senala", n + 5), this.dePie(cam, x1, pie, alto * (k < 0 ? 0.8 : 1), 1, f ? "sorpresa" : "pie", n + 3)];
    }
    return [];
  }
  /** Alguien de cuerpo entero con los pies en ese punto del cuadro; `s`, a qué lado de lo que mira (−1, a su izquierda). */
  private dePie(cam: Camara, sx: number, sy: number, alto: number, s: 1 | -1, gesto: Gesto, i: number): Quien {
    const [x, y, z] = toca(cam, sx, sy, this.aspecto, 0.12) ?? [0, 0.12, 0];
    const d = proyecta(cam, [x, y, z], this.aspecto).lejos;
    const az = Math.atan2(cam.pos[0] - cam.mira[0], cam.pos[2] - cam.mira[2]);
    return { x, y, z, ry: az - 0.5 * s, s: (alto * 2 * Math.tan((cam.fov * RAD) / 2) * d) / 1.76, gesto, i, hacia: [-0.75 * s, 0.75] };
  }
  /** Quien prende el foco: junto a su interruptor, con la mano en la palanca. */
  private prende(a: Armada, p: Plano, n: number): Quien {
    const cam = this.camara(a, p, 0.5).cam;
    const { prende, apaga } = a.t.gigante as NonNullable<Toma["gigante"]>;
    const q = this.dePie(cam, this.vertical ? 0.5 + 0.27 * p.lado : 0.5 + 0.2 * p.lado, this.linea(a.t) - 0.012, this.vertical ? 0.24 : 0.36, p.lado, "prende", n + 1);
    return { ...q, ry: q.ry + 0.25 * p.lado, desde: (apaga ?? prende) / 30 + 3, hacia: [p.lado, apaga ? 1 : 0] };
  }
  /** Quien reacciona a la cifra: de la cintura para arriba, bajo ella en vertical y a su lado en horizontal, o con la cara
   *  llenando el cuadro. Va casi con la cámara: tan cerca, quieto cruzaría el cuadro entero. */
  private cerca(a: Armada, gesto: Gesto, p: Plano, u0: number, n: number, cara = false): Quien {
    const { cam } = this.camara(a, p, lerp(0.5, u0, 0.94));
    const d = cam.pos.map((v, i) => v - cam.mira[i]);
    const [az, el] = [Math.atan2(d[0], d[2]), Math.asin(d[1] / Math.hypot(...d))];
    const { hacia, derecha, arriba } = ejes(az / RAD, el / RAD);
    const t = Math.tan((cam.fov * RAD) / 2);
    const [sx, sy, alto] = this.vertical ? (cara ? [0.5 + 0.04 * p.lado, 0.53, 0.3] : [0.5 + 0.17 * p.lado, 0.56, 0.2]) : cara ? [0.8, 0.5, 0.38] : [0.87, 0.5, 0.3];
    // Se ve igual de grande a cualquier distancia: se pone a la que le deja los pies en el suelo.
    const k = alto * 4 * t;
    const [u1, v1] = [(sx * 2 - 1 - cam.corre[0]) * t * this.aspecto, (1 - 2 * sy - cam.corre[1]) * t];
    const baja = 1.47 * k + hacia[1] - derecha[1] * u1 - arriba[1] * v1;
    const D = lim(baja > 0 ? (cam.pos[1] - 0.12) / baja : 9, 1.2, 9);
    const s = k * D;
    const [u, v] = [u1 * D, v1 * D];
    const [x, y, z] = [0, 1, 2].map((i) => cam.pos[i] - hacia[i] * D + derecha[i] * u + arriba[i] * v);
    return { x, y: y - 1.47 * s, z, ry: az - 0.3 * (this.vertical ? p.lado : 1), s, gesto, i: n, hacia: [-0.75 * (this.vertical ? p.lado : 1), 0.95] };
  }

  /** Lo que el lugar tiene que dejar libre en la toma `k`: el suelo donde pasa algo y lo que taparía lo que se cuenta. */
  claro(k: number): Claro {
    const a = this.hechas[k];
    const ruedas = a.grupos.some((g) => ruedan(g.o) || flotan(g.o));
    const puntos = [...a.cosas, ...a.puntos];
    const paso = ruedas ? 130 : 8;
    const suelo = puntos.length ? { x0: Math.min(...puntos.map((p) => p[0])) - 4, x1: Math.max(...puntos.map((p) => p[0])) + 4, z0: Math.min(...puntos.map((p) => p[2])) - 4, z1: Math.max(...puntos.map((p) => p[2])) + paso } : { x0: -11, x1: 11, z0: 0, z1: 0 };
    const vistas = a.t.planos.flatMap((p) => [0, 0.5, 1].map((u) => {
      const { cam, el } = this.camara(a, p, u);
      const lejos = (ps: V3[]) => Math.max(...ps.map((q) => proyecta(cam, q, this.aspecto).lejos));
      // Un paisaje solo pide que no haya nada encima de la cámara.
      if (!puntos.length) return { cam, mira: [{ r: { x0: 0.25, x1: 0.75, y0: 0.15, y1: 0.85 }, lejos: 70 }] };
      if (p.tipo === "calle" && a.grupos[0]) { const q = tabla(this.deCalle(a, p, u).letrero); return { cam, mira: [{ r: ocupa(cam, q, this.aspecto), lejos: lejos(q) }, { r: { x0: 0.2, x1: 0.8, y0: 0.5, y1: 0.7 }, lejos: 60 }] }; }
      const mira = [a.cosas, this.puntosCifra(a, el)].filter((ps) => ps.length).map((ps) => ({ r: ocupa(cam, ps, this.aspecto), lejos: lejos(ps) }));
      return { cam, mira };
    }));
    // Dónde no debe dar la sombra de un edificio: el centro y los lados de lo que se cuenta.
    const caja = puntos;
    const [cx0, cx1, cz0, cz1] = [0, 2].flatMap((i) => [Math.min(...caja.map((p) => p[i])), Math.max(...caja.map((p) => p[i]))]);
    const pisos = caja.length ? [0, 0.25, 0.5, 0.75, 1].flatMap((u) => [0, 0.25, 0.5, 0.75, 1].map((v) => [lerp(cx0, cx1, u), lerp(cz0, cz1, v)])) : [];
    const soles = a.sol;
    const bajos = a.t.planos.filter((p) => p.primer && p.tipo !== "calle" && !(p.tipo === "cerca" && a.grupos[0])).flatMap((p) => [0, 0.5, 1].map((u) => this.camara(a, p, u).cam)).map((q) => { return { q, b: bajoLinea(q, this.linea(a.t), this.aspecto, 0.06) }; });
    return {
      ...suelo,
      vacia: !puntos.length,
      sombrea: (x, z, medio, alto) => soles.some(([az, el]) => {
        const [sx, sz, sube] = [Math.sin(az * RAD), -Math.cos(az * RAD), Math.tan(el * RAD)];
        return pisos.some(([px, pz]) => { const [dx, dz] = [x - px, z - pz]; const s = dx * sx + dz * sz; return s > 0 && Math.abs(dx * sz - dz * sx) < medio && (s - medio) * sube < alto; });
      }),
      estorba: (c, w, h, l) => {
        // Un mapa es una maqueta sobre el mar: a su alrededor no hay nada.
        if (a.t.forma === "relieve") return true;
        // Ni en el primer plano, que tiene lo suyo.
        if (bajos.some(({ b, q }) => { const [dx, dz] = [c[0] - q.pos[0], c[2] - q.pos[2]]; const d = -(dx * Math.sin(b.az) + dz * Math.cos(b.az)); return d > -3 && d - l / 2 < Math.min(b.d1, 110) && Math.abs(dx * Math.cos(b.az) - dz * Math.sin(b.az)) - w / 2 < b.medio(Math.max(1, d)) + 2; })) return true;
        if (puntos.length && c[0] + w / 2 > suelo.x0 && c[0] - w / 2 < suelo.x1 && c[2] + l / 2 > suelo.z0 && c[2] - l / 2 < suelo.z1) return true;
        const caja = rincones(c, w, h, l);
        return vistas.some(({ cam, mira }) => {
          const m = 2.5;
          if (Math.abs(cam.pos[0] - c[0]) < w / 2 + m && Math.abs(cam.pos[2] - c[2]) < l / 2 + m && cam.pos[1] < c[1] + h + m) return true;
          const q = caja.map((p) => proyecta(cam, p, this.aspecto));
          const delante = q.filter((p) => p.lejos > 0.3);
          if (!delante.length) return false;
          const cerca = Math.min(...delante.map((p) => p.lejos));
          // Parte detrás de la cámara: demasiado cerca para saber qué tapa.
          if (delante.length < q.length) return cerca < 40 && mira.length > 0;
          const [x0, x1, y0, y1] = [Math.min(...q.map((p) => p.x)), Math.max(...q.map((p) => p.x)), Math.min(...q.map((p) => p.y)), Math.max(...q.map((p) => p.y))];
          return mira.some(({ r, lejos }) => cerca < lejos && x1 > r.x0 - 0.02 && x0 < r.x1 + 0.02 && y1 > r.y0 - 0.02 && y0 < r.y1 + 0.02);
        });
      },
    };
  }

  private letras(a: Armada, dice: string, el: number, f: number): Letra[] {
    const c = a.cifra;
    if (!c || !a.t.cifra) return [];
    const k = c.alto / LETRA.alto;
    const anchos = [...dice].map((x) => (a.t.cifra?.anchos[x] ?? 0.66) + LETRA.junta);
    const w = anchos.reduce((s, v) => s + v, -LETRA.junta) * k;
    // Al abrir el video ya está puesta; después sube del suelo, o cae en su tarima.
    const sube = a.t.f0 ? rebota((f - a.t.f0 + 1) / 16) : 1;
    const [S, K, rx] = [Math.sin(c.ry), Math.cos(c.ry), this.inclina(el)];
    let x = -w / 2;
    return [...dice].flatMap((ch, i) => {
      const mio = { c: ch, x: c.x + x * K, y: c.y - (1 - sube) * c.alto * (a.tarima ? -1.4 : 1.2), z: c.z - x * S, ry: c.ry, rx, k };
      x += anchos[i] * k;
      return ch.trim() ? [mio] : [];
    });
  }

  private suelo(a: Armada): Suelo[] {
    if (this.doc.lugar === "puerto") return [];
    const g = a.grupos;
    if (!g.length) return [{ tipo: a.t.forma === "paisaje" && !a.t.gigante ? "asfalto" : this.doc.lugar === "campo" ? "campo" : "plaza", x: 0, z0: -60, z1: 200, carriles: 4, dx: 3.4 }];
    if (g[0].barrio) return [{ tipo: "asfalto", x: g[0].x, z0: -280, z1: 260, carriles: 2, dx: 3.3 }];
    if (!g.some((x) => ruedan(x.o))) return [{ tipo: this.doc.lugar === "ciudad" ? "plaza" : "campo", x: 0, z0: -60, z1: 200, carriles: 0, dx: 0 }];
    return g.map((x) => ({ tipo: "asfalto", x: x.x, z0: -280, z1: 260, carriles: x.cols, dx: MEDIDAS[x.o].dx }));
  }
  private bandas(a: Armada) {
    if (a.grupos.length < 2 || this.doc.lugar === "puerto") return [];
    return a.grupos.flatMap((g, i) => { const q = MEDIDAS[g.o]; return ruedan(g.o) ? [] : { x: g.x, z0: g.z + q.l / 2 + 0.35 * (q.dz - q.l) + 0.3, z1: g.z - (g.l - q.l) - q.l / 2 - 0.35 * (q.dz - q.l) - 0.3, w: g.w + q.dx - q.w + 1, color: a.t.bloques[i].color ?? i }; });
  }

  /** Dónde va el nombre de cada grupo: delante de su primera fila, a la misma altura todos, sin montarse uno en otro ni salirse de su hueco. */
  private rotulos(a: Armada, cam: Camara): Estado["rotulos"] {
    if (!a.anclas.length || !a.t.rotulo) return [];
    const [w, h] = a.t.rotulo;
    const [zx, zy, zw, zh] = a.t.zona;
    const van = a.anclas.map((p, i) => { const q = proyecta(cam, p, this.aspecto); return { id: a.t.bloques[i].id, color: a.t.bloques[i].color ?? i, x: lim(q.x * this.ancho, zx + w / 2, zx + zw - w / 2), y: lim(q.y * this.alto, zy, zy + zh - h) }; }).sort((p, q) => p.x - q.x);
    const y = Math.max(...van.map((r) => r.y));
    for (const r of van) r.y = y;
    for (let i = 1; i < van.length; i++) van[i].x = Math.max(van[i].x, van[i - 1].x + w + 12);
    for (let i = van.length - 1, tope = zx + zw - w / 2; i >= 0; i--, tope = van[i + 1].x - w - 12) van[i].x = Math.min(van[i].x, tope);
    return van;
  }
}

const calleDe = (g: Formacion) => ({ x: g.x, z0: g.z - 8, z1: g.z + (g.filas - 1) * g.uz + 34, medio: g.ux / 2 - 4.6 });
/** Lo que mide una cosa enorme: su mayor lado, el de un edificio de seis pisos. */
export const TALLA = (o: Objeto) => { const { w, h, l } = MEDIDAS[o]; return 17 / Math.max(h, w, l * 0.7); };
const porte = (o: Objeto): [number, number, number] => { const { w, h, l } = MEDIDAS[o]; const k = TALLA(o); return [w * k, h * k, l * k]; };
/** Lo que se gira una cosa enorme, para verla de tres cuartos. */
export const GIRA = 0.45;
/** Lo que crece la planta de una causa cuando es lo que llena el cuadro. */
export const PLANTA = 3.6;
/** Los planos donde se ve todo lo que se cuenta. */
const deLejos = (p: Plano) => p.tipo !== "cerca" && p.tipo !== "calle";
const tabla = (q: Letrero): V3[] => rincones([q.x, q.y - q.h / 2, q.z], q.w, q.h, 0.4);

/** Una cosa `d` cuadros después de empezar a llegar. */
function llega(g: Formacion, i: number, d: number, lugar: Lugar): Cosa {
  const p = puesto(g, i);
  const c: Cosa = { que: g.o, i, x: p.x, y: p.y, z: p.z, ry: p.ry, s: g.o === "persona" ? (azar(i, 35) > 0.9 ? 0.68 : 0.94 + azar(i, 36) * 0.13) : g.o === "arbol" ? 0.9 + azar(i, 36) * 0.25 : 1 };
  const como = MEDIDAS[g.o].llega;
  if (como === "anda") {
    const dura = 52 + azar(i, 38) * 16;
    if (d >= dura) return c;
    const e = d / dura;
    const falta = (1 - e) * (1 + e * 0.35);
    // Camina hasta su sitio desde donde haya paso, y allí se vuelve a mirar.
    const rumbo = lugar === "puerto" ? (azar(i, 39) - 0.5) * 0.3 : (p.x < g.x ? 1 : -1) * (Math.PI / 2) + (azar(i, 39) - 0.5) * 0.4;
    const L = 3.6 + azar(i, 40) * 1.4;
    const gira = suave(0.86, 1, e);
    return { ...c, x: p.x - Math.sin(rumbo) * L * falta, z: p.z - Math.cos(rumbo) * L * falta, ry: lerp(rumbo, p.ry, gira), s: c.s * sale(d / 7), anda: e < 0.93 ? (L * (1 - falta)) / 1.45 : undefined };
  }
  if (como === "rueda") {
    const dura = flotan(g.o) ? 42 : 46;
    if (d >= dura) return { ...c, v: 0 };
    const e = d / dura;
    const falta = (1 - e) ** 2.6;
    const L = flotan(g.o) ? 130 : 110;
    return { ...c, z: p.z + L * falta, v: lim(2 * (1 - e) ** 1.6) };
  }
  if (como === "cae") return d >= 11 ? c : { ...c, y: p.y + 7 * (1 - Math.min(1, (d / 8) ** 2)) + (d > 8 ? 0.12 * (11 - d) : 0) };
  return { ...c, s: c.s * rebota(d / 13) };
}

/** Dónde cae la sombra de un paisaje sin nada que contar. */
const SOMBRA: Record<Lugar, V3> = { puerto: [0, 6, -20], ciudad: [0, 0, 0], campo: [0, 0, 20] };
type Paisaje = (u: number, zona: Recuadro, aspecto: number, lado: number) => { cam: Camara; foco?: { d: number; abre: number } };
const mirando = (pos: V3, mira: V3, fov: number, corre: [number, number] = [0, 0]) => ({ cam: { pos, mira, fov, corre } });
/** El ferry del paisaje del puerto: por dónde va. */
export const TRAVESIA = { x: 4, z: -22, ry: 0.86, v: 9 };
/** Cómo se enseña cada lugar. El sujeto queda bajo el título: por eso miran alto y corren el lente. */
const PAISAJES: Record<Lugar, Paisaje[]> = {
  puerto: [
    (u, _z, a) => mirando([lerp(22, 17, u), lerp(3.2, 5.6, u), lerp(66, 57, u)], [lerp(0, 3, u), lerp(11.5, 12.5, u), -30], a < 1 ? 53 : 38),
    (u, _z, a) => mirando([lerp(-62, -50, u), lerp(20, 26, u), lerp(40, 30, u)], [8, 8, -70], a < 1 ? 56 : 42),
  ],
  ciudad: [
    (u, _z, a) => mirando([lerp(13, 9, u), lerp(3.4, 6.5, u), lerp(62, 52, u)], [0, 15, -60], a < 1 ? 58 : 42),
    (u, _z, a) => mirando([lerp(-40, -30, u), lerp(34, 28, u), lerp(96, 84, u)], [4, 8, -50], a < 1 ? 54 : 38),
  ],
  campo: [
    (u, _z, a) => mirando([lerp(15, 12, u), lerp(4.5, 7.5, u), lerp(70, 58, u)], [0, 10, -40], a < 1 ? 56 : 40),
    (u, _z, a) => mirando([lerp(-46, -36, u), lerp(30, 24, u), lerp(70, 62, u)], [10, 4, -60], a < 1 ? 54 : 38),
  ],
};
