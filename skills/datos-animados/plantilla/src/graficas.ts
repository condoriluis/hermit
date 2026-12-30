// Dónde va cada cosa de una gráfica en un cuadro: funciones puras de los datos y del cuadro, sin React ni navegador. El
// director (`components/director.py`) deja en `src/edicion.json` las filas tal como están en `datos.json` y cuándo pasa
// cada cosa; aquí se vuelve posiciones, largos y áreas, y `Trazos.tsx` solo las pinta. Por eso
// `server/datos-animados-graficas.test.ts` puede comparar cada barra y cada área con su dato sin renderizar.
//
// Lo que no cambia: las barras salen de cero, las áreas guardan la proporción de sus valores, lo que falta se dice
// («sin dato») y no se une con nada, y una cifra que corre acaba tal como la escribió el director.

export type Zona = { x: number; y: number; w: number; h: number };
/** Cómo se escribe una cifra de la tabla: sus decimales, sus separadores y lo que lleva delante y detrás. */
export type Formato = { dec: number; miles: string; coma: string; antes: string; despues: string };
/** El ancho de cada letra, en em, con la fuente de los rótulos (de `anchos.json` de video-base); `otro`, lo demás. */
export type Letra = { otro: number; anchos: Record<string, number> };
export type Fila = { id: string; color: number; valores: (number | null)[]; textos: (string | null)[] };
/** En el cuadro `f`, los datos van por la posición `p` de `periodos` (2.5: a medio camino entre el tercero y el cuarto). */
export type Marca = { f: number; p: number };

type Base = {
  id: string;
  f0: number;
  f1: number;
  zona: Zona;
  vertical: boolean;
  /** La capa con los nombres de esta gráfica, que el Editor cambia: cada uno con su `data-k`. */
  rotulos: string;
  formato: Formato;
  filas: Fila[];
  periodos: string[];
  marcas: Marca[];
  /** El periodo en grande mientras corre, y su pista: de dónde a dónde va el tiempo. */
  reloj?: { x: number; y: number; tam: number; derecha: boolean; pista: { x: number; y: number; w: number } };
};
export type Ranking = Base & {
  forma: "ranking";
  /** Cuántas filas se ven a la vez. */
  visibles: number;
  orden: "mayor" | "menor";
  /** Si las filas no caben, la ventana las recorre de la última a la primera entre estos dos cuadros. */
  desliza?: [number, number];
  claves: { f: number; foco?: string[] }[];
};
export type Linea = Base & {
  forma: "linea";
  /** Dónde cae cada periodo: su año, o su lugar en la lista si no es un número. */
  xs: number[];
  eventos: { p: number }[];
  claves: { f: number; d: [number, number]; foco?: string[] }[];
};
export type Tamanos = Base & {
  forma: "tamanos";
  figura: "circulo" | "cuadro";
  /** Cuántas figuras van a la vista desde cada cuadro, de la más chica a la más grande. */
  claves: { f: number; n: number }[];
};
export type Mapa = Base & {
  forma: "mapa";
  /** La clase de color de cada fila (-1: sin dato) y lo que abarca cada clase, ya escrito. */
  clases: number[];
  leyenda: string[];
  divide: boolean;
  claves: { f: number; caja: [number, number, number, number]; resalta: string[] }[];
  /** Cuándo nombra la voz a cada uno de la lista. */
  nombra?: { f: number; id: string }[];
};
export type Duelo = Base & {
  forma: "duelo";
  /** Las filas son las rondas: `valores` y `textos` llevan los de los dos lados. `gana`: 0, 1 o -1 (empate). */
  gana: number[];
  claves: { f: number; ronda: number }[];
};
export type Partes = Base & {
  forma: "partes";
  total: { valor: number; texto: string };
  porcientos: string[];
  /** Cuándo se parte el total. */
  parte: number;
  claves: { f: number; foco?: string }[];
};
export type Tira = Base & { forma: "tira" };
export type Silueta = Base & { forma: "silueta" };
export type Grafico = Ranking | Linea | Tamanos | Mapa | Duelo | Partes | Tira | Silueta;

// ---- Lo de todas

export const tope = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mezcla = (a: number, b: number, k: number) => a + (b - a) * k;
/** De 0 a 1 con salida y llegada suaves. */
export const suave = (k: number) => {
  const t = tope(k);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** De 0 a 1 llegando despacio. */
export const llega = (k: number) => 1 - (1 - tope(k)) ** 3;

/** Una cifra con el formato de su tabla. */
export function escribe(v: number, f: Formato): string {
  const [e, d] = Math.abs(v).toFixed(f.dec).split(".");
  const cero = Number(Math.abs(v).toFixed(f.dec)) === 0;
  return `${v < 0 && !cero ? "−" : ""}${f.antes}${e.replace(/\B(?=(\d{3})+$)/g, f.miles)}${d ? f.coma + d : ""}${f.despues}`;
}

export const mide = (texto: string, tam: number, l: Letra) =>
  [...texto].reduce((s, c) => s + (l.anchos[c] ?? l.otro), 0) * tam;

/** El texto en renglones de hasta `ancho` px, por palabras; una palabra más ancha que él va sola. */
export function parte(texto: string, ancho: number, tam: number, l: Letra): string[] {
  const fuera: string[] = [];
  for (const linea of texto.split("\n")) {
    let va = "";
    for (const w of linea.split(/\s+/).filter(Boolean)) {
      if (va && mide(`${va} ${w}`, tam, l) > ancho) {
        fuera.push(va);
        va = w;
      } else va = va ? `${va} ${w}` : w;
    }
    fuera.push(va);
  }
  return fuera;
}

/** La letra más chica de cada cosa, en px del video: con menos, en un teléfono no se lee. `nota` es la leyenda, los hechos de la
 *  línea y lo que se mide; `eje`, las marcas de los ejes. Los nombres pueden bajar hasta `NOMBRE`, y luego se cortan. */
export const CHICA = { vertical: { nota: 36, eje: 32, nombre: 32 }, horizontal: { nota: 28, eje: 28, nombre: 28 } };
export const chica = (g: { vertical: boolean }) => CHICA[g.vertical ? "vertical" : "horizontal"];
const NOMBRE = 28;

/** Los renglones de un texto en su hueco con esa letra, o null si no cabe entero. */
const parteEntera = (texto: string, ancho: number, t: number, renglones: number, l: Letra) => {
  const r = parte(texto, ancho, t, l);
  return r.length <= renglones && r.every((x) => mide(x, t, l) <= ancho) ? r : null;
};

/** El texto en su hueco: baja de letra hasta `piso`, la que aún se lee, y solo si ni así cabe se corta con puntos. Nunca pasa
 *  de `ancho`. */
export function encaja(texto: string, ancho: number, tam: number, renglones: number, l: Letra, piso = NOMBRE) {
  const menor = Math.min(tam, piso);
  let t = tam;
  for (; t > menor; t -= 1) {
    const r = parteEntera(texto, ancho, t, renglones, l);
    if (r) return { tam: t, renglones: r };
  }
  t = menor;
  const r = parte(texto, ancho, t, l);
  const quedan = r.slice(0, renglones);
  if (r.length > renglones) quedan[renglones - 1] = r.slice(renglones - 1).join(" ");
  return {
    tam: t,
    renglones: quedan.map((x) => {
      if (mide(x, t, l) <= ancho) return x;
      let c = [...x];
      while (c.length > 1 && mide(`${c.join("")}…`, t, l) > ancho) c = c.slice(0, -1);
      return `${c.join("").trimEnd()}…`;
    }),
  };
}

/** Bloques de alto `h` centrados en su `y`, separados lo justo para no taparse, dentro de `lo`–`hi`. */
export function separa(bloques: { y: number; h: number }[], lo: number, hi: number): number[] {
  const orden = bloques.map((b, i) => ({ ...b, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const arriba = orden.map((b) => b.y - b.h / 2);
  let va = lo;
  for (const [k, b] of orden.entries()) {
    arriba[k] = Math.max(arriba[k], va);
    va = arriba[k] + b.h;
  }
  va = hi;
  for (let k = orden.length - 1; k >= 0; k--) {
    arriba[k] = Math.min(arriba[k], va - orden[k].h);
    va = arriba[k];
  }
  const fuera: number[] = [];
  for (const [k, b] of orden.entries()) fuera[b.i] = arriba[k] + b.h / 2;
  return fuera;
}

/** Por dónde van los datos en el cuadro `f`. */
export function posicion(marcas: Marca[], f: number): number {
  if (!marcas.length) return 0;
  if (f <= marcas[0].f) return marcas[0].p;
  for (let i = 1; i < marcas.length; i++) {
    const [a, b] = [marcas[i - 1], marcas[i]];
    if (f <= b.f) return b.f === a.f ? b.p : mezcla(a.p, b.p, (f - a.f) / (b.f - a.f));
  }
  return marcas[marcas.length - 1].p;
}

/** El periodo que se enseña en la posición `p`: el más cercano. Su nombre, las cifras y los puestos cambian juntos. */
export const cercano = (p: number) => Math.floor(p + 0.5 + 1e-6);

/** Cuánto tardan los datos en ir de un periodo al siguiente, en cuadros, si hay tiempo; lo demás, están quietos en él. */
const ANDA = 12;
/** Como `posicion`, pero parando en cada periodo, en la carrera y en la línea: así quien pausa lee cifras que están en la tabla. */
export function posicionConPausas(marcas: Marca[], f: number): number {
  const p = posicion(marcas, f);
  const i = marcas.findIndex((m, k) => k > 0 && f <= m.f);
  if (i < 0 || p === marcas[i].p || p === marcas[i - 1].p) return p;
  const [a, b] = [marcas[i - 1], marcas[i]];
  const cada = (b.f - a.f) / Math.abs(b.p - a.p);
  if (cada < ANDA) return p; // Van tan seguidos que parar en cada uno sería temblar.
  const anda = Math.min(1, Math.max(0.5, ANDA / cada));
  const k = Math.floor(p + 1e-9);
  return k + suave((p - k - (1 - anda)) / anda);
}

/**
 * El valor de una fila en la posición `p`. En un periodo, el de los datos. Entre dos, `v` (el largo de la barra) va a medio
 * camino, pero `texto` es siempre una cifra de la tabla: la del periodo que se enseña (`cercano`). `hay` va a 0 donde
 * falta el dato: se apaga al salir del último que hay y se enciende al llegar al siguiente.
 */
export function valorEn(fila: Fila, p: number): { v: number | null; texto: string | null; hay: number } {
  const k = Math.min(fila.valores.length - 1, Math.max(0, Math.floor(p + 1e-6)));
  const t = Math.max(0, p - k);
  const a = fila.valores[k];
  if (t < 1e-4 || k + 1 >= fila.valores.length) return { v: a, texto: fila.textos[k], hay: a === null ? 0 : 1 };
  const b = fila.valores[k + 1];
  const texto = fila.textos[cercano(p)];
  if (a !== null && b !== null) return { v: mezcla(a, b, t), texto, hay: 1 };
  if (a !== null && t < 0.5) return { v: a, texto, hay: 1 - t * 2 };
  if (b !== null && t >= 0.5) return { v: b, texto, hay: t * 2 - 1 };
  return { v: null, texto: null, hay: 0 };
}

/** Desde cuándo se cuenta la entrada de una gráfica. La que abre el video ya está puesta en el primer cuadro. */
export const nace = (g: { f0: number }) => (g.f0 > 0 ? g.f0 : -60);

/** Cuánto dura el paso de un encuadre al siguiente, en cuadros. */
export const PASO = 20;
/** La clave que manda en el cuadro `f`, la de antes y cuánto va del paso entre las dos (1: ya llegó). */
export function claveEn<C extends { f: number }>(claves: C[], f: number): { a: C; b: C; k: number } {
  let i = 0;
  while (i + 1 < claves.length && claves[i + 1].f <= f) i++;
  return { a: claves[Math.max(0, i - 1)], b: claves[i], k: i ? suave((f - claves[i].f) / PASO) : 1 };
}

// ---- El ranking: barras desde cero, que se adelantan cuando un valor pasa a otro

export type BarraFila = {
  id: string;
  color: number;
  /** El recuadro de la fila y, dentro, la barra, el nombre y la cifra. */
  y: number;
  h: number;
  barra: Zona;
  nombre: { x: number; y: number; w: number; tam: number; renglones: number; derecha: boolean };
  cifra: { x: number; y: number; w: number; tam: number; texto: string; izquierda: boolean };
  puesto: string;
  valor: number | null;
  hay: number;
  alfa: number;
  /** Cuánto se ve lo que no es la barra: a la que adelantan se le apaga entero, nunca queda cortado. */
  rotulo: number;
  /** La que va delante cuando dos se cruzan. */
  delante: number;
};

const antes = (a: number | null, b: number | null, orden: Ranking["orden"]) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : orden === "menor" ? a - b : b - a;

/**
 * El lugar de cada fila de `quienes` (0, la primera) en el periodo `k`; las iguales, en el orden de la tabla. Si solo se ven
 * `n`, un protagonista que cayó más abajo ocupa el último sitio a la vista, con su puesto de verdad.
 */
export function lugares(g: Ranking, quienes: number[], k: number, n: number): Map<number, number> {
  const orden = [...quienes].sort((x, y) => antes(g.filas[x].valores[k] ?? null, g.filas[y].valores[k] ?? null, g.orden) || x - y);
  if (!g.desliza) {
    const abajo = orden.slice(n).filter((i) => g.filas[i].color >= 0);
    for (const i of abajo) orden.splice(orden.indexOf(i), 1);
    orden.splice(n - abajo.length, 0, ...abajo);
  }
  return new Map(orden.map((i, q) => [i, q]));
}

/** Medio cruce, en cuadros: las filas cambian de puesto en 11 (0,37 s) y el resto del tiempo están quietas. */
const CRUCE = 5;
/** El rótulo de la que adelantan se apaga y vuelve en estos cuadros, antes y después del cruce. */
const APAGA = 5;
/** Quién va delante: primero los protagonistas y, entre iguales, la que sube. */
const pasaDelante = (g: Ranking, i: number, j: number, sube: boolean) => {
  const [a, b] = [g.filas[i].color, g.filas[j].color];
  return a >= 0 && b >= 0 ? sube : a >= 0 || b >= 0 ? a >= 0 : sube;
};

/** Los lugares y los rótulos en el cuadro `f`: cada fila se corre en los cuadros de alrededor del cambio de periodo. */
function carrera(g: Ranking, quienes: number[], f: number, n: number): Map<number, { r: number; rotulo: number; sube: number }> {
  const kEn = (d: number) => cercano(posicionConPausas(g.marcas, f + d));
  const guarda = new Map<number, Map<number, number>>();
  const de = (k: number) => {
    const ya = guarda.get(k) ?? lugares(g, quienes, k, n);
    guarda.set(k, ya);
    return ya;
  };
  const fuera = new Map(quienes.map((i) => [i, { r: 0, rotulo: 1, sube: 0 }]));
  let pesos = 0;
  for (let d = -CRUCE; d <= CRUCE; d++) {
    const w = CRUCE + 1 - Math.abs(d);
    pesos += w;
    for (const [i, r] of de(kEn(d))) (fuera.get(i) as { r: number }).r += r * w;
  }
  for (const q of fuera.values()) q.r /= pesos;
  for (let d = 1 - CRUCE - APAGA; d <= CRUCE + APAGA; d++) {
    const [k0, k1] = [kEn(d - 1), kEn(d)];
    if (k0 === k1) continue;
    const [a, b] = [de(k0), de(k1)];
    const luz = tope((Math.abs(d - 0.5) - CRUCE + 0.5) / APAGA);
    for (const i of quienes) {
      const [ia, ib] = [a.get(i) ?? 0, b.get(i) ?? 0];
      const q = fuera.get(i) as { r: number; rotulo: number; sube: number };
      q.sube += ia - ib;
      if (Math.min(ia, ib) > n) continue;
      const tapada = quienes.some((j) => {
        const [ja, jb] = [a.get(j) ?? 0, b.get(j) ?? 0];
        return ia < ja !== ib < jb && i !== j && !pasaDelante(g, i, j, ib < jb);
      });
      if (tapada) q.rotulo = Math.min(q.rotulo, luz);
    }
  }
  return fuera;
}

/** El tamaño de la cifra y del nombre para una fila de alto `h`. */
const letrasDeFila = (g: Ranking, h: number) =>
  g.vertical
    ? { nombre: tope(h * 0.42, 32, 60), cifra: tope(h * 0.46, 32, 76) }
    : { nombre: tope(h * 0.4, 28, 48), cifra: tope(h * 0.46, 30, 60) };

function planoRanking(g: Ranking, foco: string[] | undefined, f: number, l: Letra) {
  const quienes = g.filas.map((_, i) => i).filter((i) => !foco || foco.includes(g.filas[i].id));
  const n = foco ? quienes.length : Math.min(g.visibles, quienes.length);
  const h = Math.min(g.vertical ? 230 : 190, g.zona.h / n);
  const arriba = g.zona.y + (g.zona.h - n * h) / 2;
  const sobran = quienes.length - n;
  const corre = !foco && g.desliza && sobran > 0 ? sobran * (1 - suave((f - g.desliza[0]) / (g.desliza[1] - g.desliza[0]))) : 0;
  const p = posicionConPausas(g.marcas, f);
  const rs = carrera(g, quienes, f, n);
  const filas = new Map<number, { y: number; alfa: number; rotulo: number; sube: number }>();
  let lo = 0;
  let hi = 0;
  for (const i of quienes) {
    const suyo = rs.get(i) ?? { r: 0, rotulo: 1, sube: 0 };
    const r = suyo.r - corre;
    // Se apaga antes de salir: por arriba está la unidad y por abajo la fuente.
    const alfa = tope(r * 4 + 1) * tope((n - 0.75 - r) * 4);
    filas.set(i, { y: arriba + r * h, alfa, rotulo: suyo.rotulo, sube: suyo.sube });
    const v = valorEn(g.filas[i], p).v;
    // Al recorrer una lista larga la escala es una sola, la de todas: si no, cada barra cambiaría de largo al pasar.
    const pesa = g.desliza && !foco ? 1 : alfa;
    if (v !== null) {
      hi = Math.max(hi, v * pesa);
      lo = Math.min(lo, v * pesa);
    }
  }
  const { cifra } = letrasDeFila(g, h);
  const anchoDe = (neg: boolean) =>
    Math.max(0, ...quienes.flatMap((i) => g.filas[i].textos.filter((t, k) => t && (g.filas[i].valores[k] ?? 0) < 0 === neg).map((t) => mide(t ?? "", cifra, l))));
  // En vertical la cifra va en el renglón del nombre, no tras la barra: la barra usa todo el ancho.
  const v = g.vertical;
  return { h, lo, hi, filas, arriba, alto: n * h, der: v ? 0 : anchoDe(false) + 18, izq: !v && lo < 0 ? anchoDe(true) + 18 : 0, ancha: Math.max(anchoDe(false), anchoDe(true), g.filas.some((q) => q.valores.includes(null)) ? mide("sin dato", cifra * 0.8, l) : 0) };
}

export function ranking(g: Ranking, f: number, l: Letra) {
  const { a, b } = claveEn(g.claves, f);
  // De un encuadre a otro: primero se van las que sobran, luego se mueven las que quedan y al final entran las nuevas.
  const va = a === b ? 1 : (f - b.f) / PASO;
  const k = suave((va - 0.2) / 0.6);
  const A = planoRanking(g, a.foco, f, l);
  const B = a === b ? A : planoRanking(g, b.foco, f, l);
  const h = mezcla(A.h, B.h, k);
  const lo = mezcla(A.lo, B.lo, k);
  const hi = mezcla(A.hi, B.hi, k);
  const columna = g.vertical ? 0 : 400;
  const x = g.zona.x + columna + mezcla(A.izq, B.izq, k);
  const w = g.zona.x + g.zona.w - mezcla(A.der, B.der, k) - x;
  const ancha = mezcla(A.ancha, B.ancha, k);
  const px = (v: number) => (hi === lo ? 0 : ((v - lo) / (hi - lo)) * w);
  const cero = x + px(0);
  const p = posicionConPausas(g.marcas, f);
  const { nombre: tn, cifra: tc } = letrasDeFila(g, h);
  const vs = g.filas.map((q) => valorEn(q, p));
  // Los puestos, con los valores del periodo que se enseña: los mismos que se leen en las cifras.
  const deAhora = g.filas.map((q) => q.valores[Math.min(q.valores.length - 1, cercano(p))]);
  const filas: BarraFila[] = g.filas.map((q, i) => {
    const [ya, yb] = [A.filas.get(i), B.filas.get(i)];
    const y = mezcla(ya?.y ?? yb?.y ?? g.zona.y, yb?.y ?? ya?.y ?? g.zona.y, k);
    const alfa = Math.max((ya?.alfa ?? 0) * (yb?.alfa ? 1 : 1 - tope(va / 0.2)), (yb?.alfa ?? 0) * (ya?.alfa ? 1 : tope((va - 0.8) / 0.2)));
    const cruza = (k < 0.5 ? ya : yb) ?? ya ?? yb;
    const { v, texto, hay } = vs[i];
    const entra = llega((f - nace(g) - 4 - 1.5 * tope((y - g.zona.y) / h, 0, 12)) / 22);
    const largo = Math.abs(px(v ?? 0) - px(0)) * entra;
    const neg = (v ?? 0) < 0;
    // En vertical, arriba el nombre con su cifra y debajo la barra, con aire entre los dos y hasta la fila que sigue.
    const grueso = g.vertical ? h * 0.4 : h * 0.66;
    const by = g.vertical ? y + h * 0.5 : y + (h - grueso) / 2;
    const barra = { x: neg ? cero - largo : cero, y: by, w: largo, h: grueso };
    const cy = by + grueso / 2;
    const yNombre = y + h * 0.26;
    const mio = deAhora[i];
    const mayores = deAhora.filter((o) => o !== null && mio !== null && antes(o, mio, g.orden) < 0).length;
    const wc = mide(texto ?? "", tc, l);
    return {
      id: q.id,
      color: q.color,
      y,
      h,
      barra,
      nombre: g.vertical
        ? { x: g.zona.x + tn * 1.75, y: yNombre, w: g.zona.w - tn * 1.75 - ancha - 28, tam: tn, renglones: 1, derecha: false }
        : { x: g.zona.x, y: cy, w: columna - 74, tam: tn, renglones: h >= 60 ? 2 : 1, derecha: true },
      cifra: g.vertical
        ? { x: g.zona.x + g.zona.w - wc, y: yNombre, w: wc, tam: tc, texto: texto ?? "", izquierda: neg }
        : { x: neg ? barra.x - 14 - wc : barra.x + barra.w + 14, y: cy, w: wc, tam: tc, texto: texto ?? "", izquierda: neg },
      puesto: mio === null ? "–" : String(mayores + 1),
      valor: v,
      hay,
      alfa,
      rotulo: cruza?.rotulo ?? 1,
      delante: (q.color >= 0 ? 1000 : 0) + (cruza?.sube ?? 0),
    };
  });
  // El eje mide siempre lo de sus filas a la vista: no se estira ni encoge mientras la lista pasa o se adelantan.
  const eje = { y: mezcla(A.arriba, B.arriba, k), h: mezcla(A.alto, B.alto, k) };
  return { filas, cero, eje, escala: hi === lo ? 0 : w / (hi - lo), periodo: g.periodos[cercano(p)] ?? "", p };
}

// ---- La línea: el tiempo de izquierda a derecha, con sus eventos y con sus huecos a la vista

/** De `lo` a `hi` en pasos redondos (1, 2, 2.5 o 5 por una potencia de diez). */
export function pasos(lo: number, hi: number, cuantos: number): number[] {
  const bruto = (hi - lo) / cuantos || 1;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((m) => m >= bruto - 1e-12) ?? bruto;
  const fuera: number[] = [];
  for (let i = Math.floor(lo / paso + 1e-9); i * paso < hi + paso * 0.999; i++) fuera.push(Number((i * paso).toPrecision(12)));
  return fuera;
}

/** Lo que abarca el eje de los valores: desde cero, salvo que todo quede tan arriba que la línea se vería plana. */
export function ejeDe(g: Linea, c: Linea["claves"][number]): number[] {
  const vs = g.filas
    .filter((q) => !c.foco || c.foco.includes(q.id))
    .flatMap((q) => q.valores.slice(c.d[0], c.d[1] + 1))
    .filter((v): v is number => v !== null);
  let lo = Math.min(...vs);
  let hi = Math.max(...vs);
  if (lo > 0 && lo < hi * 0.6) lo = 0;
  if (hi < 0 && hi > lo * 0.6) hi = 0;
  if (lo === hi) [lo, hi] = lo === 0 ? [0, 1] : lo > 0 ? [0, hi] : [lo, 0];
  return pasos(lo, hi, 4);
}

export type Punto = [number, number];

export function linea(g: Linea, f: number, l: Letra, rotulo: (k: string) => string) {
  const { a, b, k } = claveEn(g.claves, f);
  const [ea, eb] = [ejeDe(g, a), ejeDe(g, b)];
  const lo = mezcla(ea[0], eb[0], k);
  const hi = mezcla(ea[ea.length - 1], eb[eb.length - 1], k);
  const tEje = chica(g).eje;
  const tRotulo = g.vertical ? 36 : 34;
  const suyas = g.filas.filter((q) => q.color >= 0);
  const eje = (v: number) => escribe(v, { ...g.formato, dec: Number.isInteger(v) ? 0 : Math.max(1, g.formato.dec) });
  const izq = Math.max(...[...ea, ...eb].map((v) => mide(eje(v), tEje, l))) + 16;
  const der = Math.min(
    g.vertical ? 270 : 310,
    Math.max(...suyas.flatMap((q) => [mide(rotulo(`fila:${q.id}`), tRotulo, l), ...q.textos.map((t) => mide(t ?? "", tRotulo * 1.15, l))]), 60) + 30,
  );
  const tEvento = chica(g).nota;
  const wEvento = g.vertical ? 460 : 360;
  const altoEvento = tEvento * 1.2 * 2 + 14;
  // El eje que no empieza en cero lo dice en su propio renglón, bajo los periodos: dentro del plano taparía una línea o su valor.
  const [na, nb] = [ea, eb].map((e) => (e[0] > 0 || e[e.length - 1] < 0 ? eje(e[0]) : null));
  const nota = mezcla(na ? 1 : 0, nb ? 1 : 0, k);
  const p = posicionConPausas(g.marcas, f);
  const x0 = g.zona.x + izq;
  const w = g.zona.w - izq - der;
  const d0 = mezcla(g.xs[a.d[0]], g.xs[b.d[0]], k);
  const d1 = mezcla(g.xs[a.d[1]], g.xs[b.d[1]], k);
  const px = (v: number) => x0 + ((v - d0) / (d1 - d0 || 1)) * w;
  const xEn = (q: number) => {
    const i = Math.min(g.xs.length - 1, Math.max(0, Math.floor(q)));
    return px(mezcla(g.xs[i], g.xs[Math.min(g.xs.length - 1, i + 1)], q - i));
  };
  // Los eventos, cada uno en un renglón donde no tape a otro.
  const finCarril: number[] = [];
  const cajas = g.eventos.map((e, i) => {
    const r = encaja(rotulo(`evento:${i}`), wEvento, tEvento, 2, l, tEvento);
    const ancho = Math.max(...r.renglones.map((t) => mide(t, r.tam, l)));
    const xe = xEn(e.p);
    const x = tope(xe + 12, x0, x0 + w + der - ancho);
    let c = finCarril.findIndex((fin) => fin + 16 <= x);
    if (c < 0) c = finCarril.length;
    finCarril[c] = x + ancho;
    // Entra en el tramo anterior a su fecha, y sale con la cámara que la deja fuera.
    const esta = (d: [number, number]) => (e.p >= d[0] && e.p <= d[1] ? 1 : 0);
    return { ...r, xe, x, ancho, carril: c, p: e.p, queda: mezcla(esta(a.d), esta(b.d), k) };
  });
  // Cada carril se abre justo antes de su primer evento y se cierra al irse el último: hasta entonces, su sitio es de las líneas.
  const abierto = finCarril.map((_, c) => Math.max(...cajas.filter((q) => q.carril === c).map((q) => suave(p - q.p + 1) * q.queda)));
  const hasta = (c: number) => abierto.slice(0, c).reduce((t, q) => t + q, 0) * altoEvento;
  const banda = hasta(abierto.length);
  const y0 = g.zona.y + banda + 10;
  const alto = g.zona.h - banda - 10 - 52 - nota * tEje * 1.3;
  const yTiempos = y0 + alto + 42;
  const py = (v: number) => y0 + alto - ((v - lo) / (hi - lo || 1)) * alto;
  const dentro = (x: number) => x >= x0 - 1 && x <= x0 + w + 1;

  const series = g.filas.map((q) => {
    const trozos: Punto[][] = [];
    const huecos: [number, number][] = [];
    const puntos: Punto[] = [];
    let va: Punto[] = [];
    let ultimo: { i: number; v: number } | null = null;
    for (let i = 0; i <= p + 1e-6 && i < q.valores.length; i++) {
      const v = q.valores[i];
      if (v === null) {
        if (va.length) trozos.push(va);
        va = [];
        continue;
      }
      if (ultimo && ultimo.i < i - 1) huecos.push([ultimo.i, i]);
      va.push([px(g.xs[i]), py(v)]);
      puntos.push([px(g.xs[i]), py(v)]);
      ultimo = { i, v };
    }
    // La punta, a medio camino del siguiente dato si lo hay: la línea se dibuja sola entre dos puntos de verdad.
    const i = Math.floor(p + 1e-6);
    const t = p - i;
    const [v, sig] = [q.valores[i], q.valores[i + 1]];
    if (va.length && t > 1e-4 && v !== null && sig !== null && sig !== undefined) va.push([xEn(p), py(mezcla(v, sig, t))]);
    if (va.length) trozos.push(va);
    if (ultimo && p - ultimo.i > 0.99 && (i > ultimo.i || sig === null)) huecos.push([ultimo.i, p]);
    const punta = va.length ? va[va.length - 1] : ultimo ? ([px(g.xs[ultimo.i]), py(ultimo.v)] as Punto) : null;
    const falta = !(v !== null && (t < 1e-4 || (sig !== null && sig !== undefined)));
    const dim = (c: Linea["claves"][number]) => (!c.foco || c.foco.includes(q.id) ? 1 : 0.25);
    return {
      id: q.id,
      color: q.color,
      trozos,
      puntos,
      huecos: huecos.map(([m, n]) => [xEn(m), xEn(n)] as [number, number]),
      punta,
      falta: falta && !!ultimo && i !== ultimo.i,
      // La cifra de la punta es la del dato más cercano: entre dos no se inventa ninguna.
      cifra: v === null ? null : (q.textos[cercano(p)] ?? null),
      alfa: mezcla(dim(a), dim(b), k),
    };
  });

  // El nombre y la cifra de cada protagonista van en la punta de su línea, sin taparse.
  const conPunta = series.filter((s) => s.color >= 0 && s.punta && dentro(s.punta[0]));
  // Un nombre largo va en dos renglones, entero, antes que cortarse.
  const nombres = conPunta.map((s) => encaja(rotulo(`fila:${s.id}`), der - 22, tRotulo, 2, l));
  const altos = nombres.map((r) => tRotulo * 2.5 + (r.renglones.length - 1) * r.tam * 1.12);
  const ys = separa(conPunta.map((s, i) => ({ y: s.punta?.[1] ?? 0, h: altos[i] })), y0 - 10, y0 + alto + 10);
  // Todos a la derecha de la punta más adelantada: el nombre de una línea que se quedó sin dato no pisa a las otras.
  const xR = Math.min(Math.max(x0, ...conPunta.map((s) => s.punta?.[0] ?? 0)) + 20, x0 + w + 20);
  const rotulos = conPunta.map((s, i) => ({
    id: s.id,
    color: s.color,
    x: xR,
    y: ys[i],
    w: der - 22,
    h: altos[i],
    ...nombres[i],
    tamCifra: tRotulo * (s.cifra ? 1.15 : 1),
    yNombre: ys[i] - altos[i] / 2 + tRotulo * 1.07,
    yCifra: ys[i] + altos[i] / 2 - tRotulo * 0.23,
    alfa: 0.5 + 0.5 * s.alfa, // la línea se apaga más que su nombre, que se sigue leyendo
    cifra: s.cifra,
  }));

  // Los periodos del eje, los que caben sin tocarse: siempre el primero y el último.
  const anchoP = Math.max(...g.periodos.map((t) => mide(t, tEje, l))) + 34;
  const tiempos: { x: number; texto: string }[] = [];
  const [i0, i1] = b.d;
  // De tantos en tantos, si así se llega justo al último y ninguno se toca; si no, los que quepan.
  const parejo = (s: number) => {
    if ((i1 - i0) % s) return false;
    const lugar = (i: number) => ((g.xs[i] - g.xs[i0]) / (g.xs[i1] - g.xs[i0] || 1)) * w;
    for (let i = i0; i < i1; i += s) if (lugar(i + s) - lugar(i) < anchoP * (i === i0 ? 1.45 : 1)) return false;
    return true;
  };
  const cada = Array.from({ length: Math.max(1, i1 - i0) }, (_, i) => i + 1).find(parejo);
  for (let i = i0; i <= i1; i++) {
    if (cada && (i - i0) % cada) continue;
    const x = px(g.xs[i]);
    if (i !== i0 && i !== i1 && (x - px(g.xs[i0]) < anchoP * 1.45 || px(g.xs[i1]) - x < anchoP)) continue;
    const ant = tiempos[tiempos.length - 1];
    if (ant && x - ant.x < anchoP && i !== i1) continue;
    if (dentro(x)) tiempos.push({ x, texto: g.periodos[i] });
  }
  const ticks = [
    ...(a === b || k >= 1 ? [] : ea.map((v) => ({ v, alfa: 1 - k }))),
    ...eb.map((v) => ({ v, alfa: a === b ? 1 : k })),
  ]
    .map(({ v, alfa }) => ({ y: py(v), texto: eje(v), alfa, cero: v === 0 }))
    .filter((t) => t.y >= y0 - 1 && t.y <= y0 + alto + 1);
  return {
    plano: { x: x0, y: y0, w, h: alto },
    series,
    rotulos,
    tiempos,
    ticks,
    tEje,
    yTiempos,
    desde: nota > 0 ? { texto: nb ?? na, y: yTiempos + tEje * 1.3, alfa: nota } : null,
    // Llega encendido a su fecha: en la pausa de ese dato ya se lee.
    eventos: cajas.map((c) => ({
      ...c,
      y: g.zona.y + hasta(c.carril) + tEvento,
      alfa: dentro(c.xe) ? tope(1 + (p - c.p) / 0.15) * tope(c.queda * 4 - 3) : 0,
    })),
    py,
    px,
  };
}

// ---- Los tamaños: figuras con el área de su valor, todas a la misma escala en cada cuadro

/** El lado de un cuadro o el diámetro de un círculo cuya área es `v`. */
export const lado = (v: number, figura: Tamanos["figura"]) => (figura === "cuadro" ? Math.sqrt(v) : 2 * Math.sqrt(v / Math.PI));

export function tamanos(g: Tamanos, f: number, l: Letra, rotulo: (k: string) => string) {
  const valores = g.filas.map((q) => q.valores[0] ?? 0);
  const { a, b, k } = claveEn(g.claves, f);
  const columna = g.vertical ? 270 : 440;
  const D = Math.min(g.zona.w - columna, g.zona.h);
  const fit = (n: number) => {
    const m = lado(Math.max(...valores.slice(0, n)), g.figura);
    return m > 0 ? D / m : 1;
  };
  // La cámara se aleja por igual en cada instante: se mezcla el logaritmo de la escala, no la escala.
  const escala = Math.exp(mezcla(Math.log(fit(a.n)), Math.log(fit(b.n)), k));
  const libre = g.zona.w - columna - D;
  const cx = g.zona.x + libre / 2 + D / 2;
  const base = g.zona.y + (g.zona.h + D) / 2;
  const wR = columna - 40;
  // La letra más grande con que caben los nombres de todas, aunque aún no lleguen: así no cambia de tamaño a mitad.
  const alto = (r: { tam: number; renglones: string[] }, t: number) => r.renglones.length * r.tam * 1.12 + t * 1.35 + 14;
  let tam = g.vertical ? 38 : 42;
  while (tam > chica(g).nombre && g.filas.reduce((s, q) => s + alto(encaja(rotulo(`fila:${q.id}`), wR, tam, 2, l), tam), 0) > g.zona.h) tam -= 1;
  // La que llega aparece cuando ya cabe entera (con lo que sobra alrededor): nunca se ve cortada.
  const aire = Math.min(60, Math.max(8, (g.zona.h - D) / 2));
  const figuras = g.filas.map((q, i) => {
    const d = lado(valores[i], g.figura) * escala;
    const x = g.figura === "cuadro" ? cx - D / 2 : cx - d / 2;
    const alfa = i < a.n ? 1 : i < b.n ? Math.min(tope(k * 2.2), tope((D + aire - d) / aire)) : 0;
    return { id: q.id, color: q.color, d, x, y: base - d, alfa, valor: valores[i], texto: q.textos[0] ?? "" };
  });
  const vivas = figuras.filter((o) => o.alfa > 0);
  const nombres = vivas.map((o) => encaja(rotulo(`fila:${o.id}`), wR, tam, 2, l));
  const altos = nombres.map((r) => alto(r, tam));
  const ys = separa(
    vivas.map((o, i) => ({ y: Math.max(g.zona.y, o.y), h: altos[i] })),
    g.zona.y,
    g.zona.y + g.zona.h,
  );
  const xR = g.zona.x + g.zona.w - wR;
  return {
    escala,
    D,
    base,
    cx,
    figuras,
    rotulos: vivas.map((o, i) => ({
      ...nombres[i],
      id: o.id,
      color: o.color,
      cifra: o.texto,
      tamCifra: tam * 1.2,
      alfa: o.alfa,
      x: xR,
      y: ys[i],
      w: wR,
      h: altos[i],
      // De dónde sale su guía: lo más alto de la figura.
      desde: [g.figura === "cuadro" ? o.x + o.d : cx, Math.max(g.zona.y, o.y)] as Punto,
    })),
  };
}

// ---- El mapa: cada país con el color de su clase, y los que se nombran en una lista con su número

export type Pais = { d?: string; c: Punto; b: [number, number, number, number] };

/** Las filas de la lista que va al lado del mapa: el nombre de cada uno, en sus renglones, y debajo su cifra en grande. Si caben
 *  con su letra de siempre, todas miden lo mismo; si no, cada una lo que piden sus renglones, y las letras bajan juntas hasta
 *  que entran todas. */
function filasAlLado(g: Mapa, resalta: string[], zona: Zona, l: Letra, rotulo: (k: string) => string, sinDato: string) {
  const piso = chica(g).nombre;
  const [tNombre, tCifra] = g.vertical ? [38, 84] : [44, 100];
  const nombrados = Math.max(1, ...g.claves.map((c) => c.resalta.length));
  // `s`: cuánto queda de la letra de siempre, de 1 a 0 (el nombre, lo más chico que se lee; la cifra, aún mayor que él).
  const con = (s: number, renglones: number) =>
    resalta.map((id) => {
      const texto = g.filas.find((q) => q.id === id)?.textos[0] ?? null;
      const nombre = encaja(rotulo(`fila:${id}`), zona.w - 58, mezcla(piso, tNombre, s), renglones, l, piso);
      const tamCifra = encaja(texto ?? sinDato, zona.w, mezcla(piso * 1.25, texto === null ? 48 : tCifra, s), 1, l).tam;
      const alto = nombre.renglones.length * nombre.tam * 1.12;
      return { id, nombre, tamCifra, alto, pide: alto + tamCifra * 1.1, aire: mezcla(3, 10, s) };
    });
  type Filas = ReturnType<typeof con>;
  const pone = (filas: Filas, altos: number[], total: number) => {
    let y = zona.y + Math.max(0, (zona.h - total) / 2);
    return filas.map(({ id, nombre, tamCifra, alto, pide }, i) => {
      const arriba = y + Math.max(0, (altos[i] - pide) / 2);
      const q = { id, nombre, tamCifra, x: zona.x, w: zona.w, y, h: altos[i], yNumero: arriba + nombre.tam * 0.6, yNombre: arriba + nombre.tam * 0.96, yCifra: arriba + alto + tamCifra * 0.92 };
      y += altos[i];
      return q;
    });
  };
  const cortado = (filas: Filas) => filas.some((q) => q.nombre.renglones.some((t) => t.endsWith("…")));
  const deSiempre = con(1, 2);
  const parejo = Math.min(230, zona.h / nombrados);
  if (!cortado(deSiempre) && deSiempre.every((q) => q.pide <= parejo)) return pone(deSiempre, deSiempre.map(() => parejo), parejo * nombrados);
  const suma = (filas: Filas) => filas.reduce((t, q) => t + q.pide + q.aire, 0);
  const cabe = (renglones: number) =>
    Array.from({ length: 21 }, (_, i) => con(1 - i / 20, renglones)).find((filas) => suma(filas) <= zona.h);
  // El nombre que en dos renglones se cortaría lleva tres, si hay alto para él.
  const dos = cabe(2) ?? con(0, 2);
  const filas = cortado(dos) ? (cabe(3) ?? dos) : dos;
  const sobra = tope((zona.h - suma(filas)) / Math.max(1, filas.length), 0, 40);
  const altos = filas.map((q) => q.pide + q.aire + sobra);
  return pone(filas, altos, altos.reduce((t, h) => t + h, 0));
}

export function mapa(g: Mapa, f: number, paises: Record<string, Pais>, l: Letra, sinDato: string, rotulo: (k: string) => string) {
  const { a, b, k } = claveEn(g.claves, f);
  // La leyenda: un tramo por clase y, aparte, lo que no tiene dato. Si las cifras no caben una junto a otra, van en dos alturas.
  const tL = chica(g).nota;
  const wL = Math.min(g.zona.w, g.vertical ? 840 : 940);
  const suyas = g.leyenda.map((t, c) => ({ t, c })).filter((q) => q.t);
  const wSin = mide(sinDato, tL, l) + 8;
  const wClase = (wL - wSin) / suyas.length;
  const dosAlturas = suyas.some((q) => mide(q.t, tL, l) > wClase - 14);
  const altoLeyenda = 18 + tL * 1.3 * (dosAlturas ? 2 : 1);
  const nombrados = Math.max(1, ...g.claves.map((c) => c.resalta.length));
  // La lista va debajo del mapa o a su lado, donde los países con dato queden más grandes: los que van de norte a sur, al lado.
  // El plano no es más ancho de lo que piden: lo que sobra sería mar y tierra de otros.
  const [c0, forma] = [g.claves[0].caja, Math.max(...g.claves.map(({ caja: c }) => (c[2] - c[0]) / (c[3] - c[1])))];
  const LADO = g.vertical ? 270 : 340;
  const altoSolo = g.zona.h - 24 - altoLeyenda;
  const anchoSolo = Math.min(g.zona.w - LADO - 24, altoSolo * forma * 1.1);
  const cabeEn = (w: number, h: number) => Math.min(w / (c0[2] - c0[0]), h / (c0[3] - c0[1]));
  const altoFila = g.vertical ? 50 : 84;
  const altoLista = altoFila * (g.vertical ? nombrados : 1);
  const altoDebajo = Math.min(g.zona.h * 0.76, altoSolo - 18 - altoLista);
  const alLado = nombrados <= 5 && cabeEn(anchoSolo, altoSolo) > cabeEn(g.zona.w, altoDebajo);
  const alto = Math.round(alLado ? altoSolo : altoDebajo);
  const plano = { x: g.zona.x, y: g.zona.y, w: alLado ? anchoSolo : g.zona.w, h: alto };
  const yL = plano.y + alto + 24;
  const leyenda = [...suyas, { t: sinDato, c: -1 }].map((q, i) => ({
    ...q,
    x: g.zona.x + i * wClase,
    y: yL,
    w: (q.c < 0 ? wSin : wClase) - 4,
    yTexto: yL + 18 + tL * 1.05 + (dosAlturas && i % 2 ? tL * 1.25 : 0),
    tam: tL,
  }));
  const ajusta = ([x0, y0, x1, y1]: [number, number, number, number]) => {
    const kx = Math.min(plano.w / (x1 - x0), plano.h / (y1 - y0));
    return { log: Math.log(kx), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  const [ca, cb] = [ajusta(a.caja), ajusta(b.caja)];
  // La cámara no se detiene: en cada encuadre sigue acercándose un poco, sin sacar a nadie del plano.
  const empuja = (c: { f: number }) => {
    const desde = Math.max(c.f, g.f0);
    const hasta = g.claves.find((q) => q.f > c.f)?.f ?? g.f1;
    return 0.055 * tope((f - desde) / Math.max(1, hasta - desde));
  };
  const escala = Math.exp(mezcla(ca.log + empuja(a), cb.log + empuja(b), k));
  const cx = mezcla(ca.cx, cb.cx, k);
  const cy = mezcla(ca.cy, cb.cy, k);
  const px = ([x, y]: Punto): Punto => [plano.x + plano.w / 2 + (x - cx) * escala, plano.y + plano.h / 2 + (y - cy) * escala];
  const orden = g.filas.map((q, i) => ({ i, v: q.valores[0] })).sort((p, q) => (p.v ?? -Infinity) - (q.v ?? -Infinity));
  const paso = Math.min(3, 36 / Math.max(1, g.filas.length));
  const llegada = new Map(orden.map(({ i }, n) => [i, tope((f - nace(g) - 8 - n * paso) / 10)]));
  const llegaLista = (n: number) => tope((f - Math.max(b.f || nace(g), nace(g) + 20) - Math.min(6 * n, 12)) / 12);
  // El que la voz acaba de nombrar, y cuánto destaca; el de antes se va apagando.
  const ya = (g.nombra ?? []).filter((q) => q.f <= f);
  const [suena, sonaba] = [ya[ya.length - 1], ya[ya.length - 2]];
  const sube = suena ? tope((f - suena.f + 1) / 8) : 0;
  const suya = (id: string) => (suena?.id === id ? (sonaba?.id === id ? 1 : sube) : sonaba?.id === id ? 1 - sube : 0);
  const lista = b.resalta.map((id, n) => {
    const i = g.filas.findIndex((q) => q.id === id);
    const q = g.filas[i];
    return { id, n: n + 1, color: q.color, clase: g.clases[i], texto: q.textos[0], pin: px(paises[id].c), alfa: a !== b && a.resalta[n] === id ? Math.max(llegaLista(n), tope((f - nace(g) - 20 - Math.min(6 * n, 12)) / 12)) : llegaLista(n), dice: suya(id) };
  });
  // Dos países vecinos no encajan un número sobre otro: se separan lo justo.
  const r = 22;
  for (let v = 0; v < 24; v++)
    for (const [i, p] of lista.entries())
      for (const q of lista.slice(i + 1)) {
        const [dx, dy] = [q.pin[0] - p.pin[0], q.pin[1] - p.pin[1]];
        const d = Math.hypot(dx, dy);
        if (d >= 2 * r + 3) continue;
        const [ux, uy] = d > 0.01 ? [dx / d, dy / d] : [1, 0];
        const m = (2 * r + 3.5 - d) / 2;
        p.pin = [p.pin[0] - ux * m, p.pin[1] - uy * m];
        q.pin = [q.pin[0] + ux * m, q.pin[1] + uy * m];
      }
  // Al lado, la lista llena el alto del mapa desde su mitad; debajo, va tras la leyenda.
  const xLista = alLado ? plano.x + plano.w + 24 : g.zona.x;
  const wLista = g.zona.x + g.zona.w - xLista;
  return {
    plano,
    escala,
    dx: plano.x + plano.w / 2 - cx * escala,
    dy: plano.y + plano.h / 2 - cy * escala,
    paises: g.filas.map((q, i) => ({ id: q.id, clase: g.clases[i], alfa: llegada.get(i) ?? 1 })),
    lista,
    r,
    leyenda,
    alLado,
    xLista,
    wLista,
    filas: alLado ? filasAlLado(g, b.resalta, { x: xLista, y: plano.y, w: wLista, h: alto }, l, rotulo, sinDato) : [],
    yLista: yL + altoLeyenda + 18,
    altoFila,
  };
}

// ---- El duelo: los dos lados crecen desde el centro, y cada ronda tiene su medida

export function duelo(g: Duelo, f: number, l: Letra, rotulo: (k: string) => string) {
  const { a, b, k } = claveEn(g.claves, f);
  // Los nombres de los dos lados, y el sitio que ocupan: con dos renglones, las rondas empiezan más abajo.
  const nombres = [0, 1].map((n) => encaja(rotulo(`lado:${n}`), g.zona.w / 2 - 50, g.vertical ? 54 : 56, 2, l));
  const cabeza = Math.max(120, 40 + Math.max(...nombres.map((e) => e.renglones.length * e.tam * 1.12)));
  // Entre el texto de una ronda y su barra: lo que bajan sus letras y un poco más, para que el eje no las toque.
  const AIRE = 16;
  const peso = (c: { ronda: number }, i: number) => (i === c.ronda ? 1.5 : 1);
  const suma = (c: { ronda: number }) => g.filas.reduce((s, _, i) => s + peso(c, i), 0);
  const alto = g.zona.h - cabeza;
  const tope1 = 260;
  const medio = g.zona.x + g.zona.w / 2;
  const mitad = g.zona.w / 2 - 3;
  let y = 0;
  const alturas = g.filas.map((_, i) => Math.min(tope1 * mezcla(peso(a, i), peso(b, i), k), (alto * mezcla(peso(a, i), peso(b, i), k)) / mezcla(suma(a), suma(b), k)));
  const sobra = alto - alturas.reduce((s, h) => s + h, 0);
  y = g.zona.y + cabeza + sobra / 2;
  const rondas = g.filas.map((q, i) => {
    const h = alturas[i];
    const c = g.claves.find((x) => x.ronda === i);
    const va = c ? f - c.f : -1;
    const alfa = tope(va / 8);
    const crece = llega((va - 5) / 24);
    const mayor = Math.max(...q.valores.map((v) => v ?? 0));
    // La más grande con que la ronda dice su nombre entero en dos renglones. Sale de su texto y no de su alto: así la letra
    // no salta mientras la ronda crece.
    let entera = 50;
    const dice = rotulo(`fila:${q.id}`);
    const deCifra = (t: number) => Math.max(...q.textos.map((x) => mide(x ?? "", t * 1.25, l)), 70) + t * 1.25 + 24;
    while (entera > chica(g).nota && !parteEntera(dice, g.zona.w - deCifra(entera) * 2, entera, 2, l)) entera -= 1;
    const tam = tope(h * 0.21, chica(g).nota, entera);
    // La cifra, su marca de ganadora y aire: el nombre de la ronda va entre las dos sin tocarlas.
    const anchoCifra = deCifra(tam);
    // En un renglón si cabe achicándola un poco; si no, en dos.
    const hueco = g.zona.w - anchoCifra * 2;
    const uno = encaja(dice, hueco, tam, 1, l, chica(g).nota);
    let nombre = uno;
    if (uno.renglones[0] !== dice) {
      // En dos, parejos: el ancho más angosto con que sigue entrando igual, para no dejar una palabra sola.
      nombre = encaja(dice, hueco, tam, 2, l, chica(g).nota);
      for (let w = hueco - 10; w > hueco * 0.5; w -= 10) {
        const otro = encaja(dice, w, tam, 2, l, chica(g).nota);
        if (otro.tam < nombre.tam || otro.renglones.join(" ") !== dice) break;
        nombre = otro;
      }
    }
    const pie = Math.min(h * 0.14, 24);
    const grueso = tope(Math.min(h * 0.34, h - pie - AIRE - tam * (0.8 + 1.12 * (nombre.renglones.length - 1)) - 4), 16, 110);
    const yBarra = y + h - grueso - pie;
    const lados = [0, 1].map((n) => {
      const v = q.valores[n];
      const largo = v !== null && mayor > 0 ? (v / mayor) * mitad * crece : 0;
      return {
        valor: v,
        texto: q.textos[n],
        gana: g.gana[i] === n || (g.gana[i] === -1 && v !== null),
        barra: { x: n ? medio + 3 : medio - 3 - largo, y: yBarra, w: largo, h: grueso },
      };
    });
    const fila = { id: q.id, y, h, alfa, tam, nombre, yTexto: yBarra - AIRE, lados, actual: mezcla(i === a.ronda ? 1 : 0, i === b.ronda ? 1 : 0, k), va };
    y += h;
    return fila;
  });
  return { medio, mitad, cabeza, nombres, rondas };
}

// ---- Las partes: un total que se abre, cada trozo con el alto de lo suyo

export function partes(g: Partes, f: number, l: Letra, rotulo: (k: string) => string) {
  const abre = suave((f - g.parte) / 22);
  const { a, b, k } = claveEn(g.claves, f);
  const tTotal = g.vertical ? 40 : 46;
  const arriba = g.zona.y + tTotal * 1.6;
  const alto = g.zona.h - tTotal * 1.6;
  const hueco = 6 * abre;
  const util = alto - hueco * (g.filas.length - 1);
  const w = g.vertical ? 220 : 380;
  const x = g.zona.x;
  const xR = x + w + (g.vertical ? 76 : 130);
  const wR = g.zona.x + g.zona.w - xR;
  // Los nombres llegan de uno en uno, todos antes de que la voz se fije en alguno.
  const paso = tope(((g.claves[1]?.f ?? g.f1) - g.parte - 34) / g.filas.length, 3, 14);
  let y = arriba;
  const trozos = g.filas.map((q, i) => {
    const v = q.valores[0] ?? 0;
    const h = (v / g.total.valor) * util;
    const foco = mezcla(a.foco === q.id ? 1 : 0, b.foco === q.id ? 1 : 0, k);
    const hay = mezcla(a.foco ? 1 : 0, b.foco ? 1 : 0, k);
    const t = { id: q.id, color: q.color, valor: v, x: x + foco * 34, y, w, h, foco, alfa: 1 - 0.55 * hay * (1 - foco), lee: 1 - 0.28 * hay * (1 - foco), entra: tope((f - g.parte - 14 - i * paso) / 10) };
    y += h + hueco;
    return t;
  });
  // Con pocas, el nombre y debajo su cifra, grande. Si así no caben, la cifra va en el renglón del nombre, a la derecha:
  // la letra no baja de la que se lee en un teléfono.
  const chico = chica(g).nombre;
  const cada = (alto + 20) / g.filas.length;
  const deCifra = (i: number, t: number) => mide(g.filas[i].textos[0] ?? "", t, l) + (g.porcientos[i] ? mide(`  ${g.porcientos[i]}`, t, l) : 0);
  const arma = (enLinea: boolean) => {
    const tam = enLinea ? tope(cada * 0.5, chico, g.vertical ? 44 : 46) : g.vertical ? 40 : 42;
    const tamCifra = tam * (enLinea ? 1.05 : 1.25);
    const ancha = enLinea ? Math.max(...g.filas.map((_, i) => deCifra(i, tamCifra))) + 28 : 0;
    const cortos = g.filas.map((q) => encaja(rotulo(`fila:${q.id}`), wR - ancha, tam, 1, l, chico));
    // El que no cabe en un renglón va en dos, mientras quepan todos.
    let sobra = enLinea ? alto + 20 - g.filas.length * (tam * 1.12 + 6) : Infinity;
    const nombres = g.filas.map((q, i) => {
      const dice = rotulo(`fila:${q.id}`);
      if (cortos[i].renglones[0] === dice) return cortos[i];
      const r = encaja(dice, wR - ancha, enLinea ? chico : tam, 2, l, chico);
      const mas = r.renglones.length * r.tam * 1.12 - tam * 1.12;
      if (mas > sobra) return cortos[i];
      sobra -= mas;
      return r;
    });
    // En un renglón cada una lleva el aire que le toca: las chicas no se amontonan al final de la columna.
    const letras = nombres.reduce((s, r) => s + r.renglones.length * r.tam * 1.12, 0);
    const aire = tope((alto + 20 - letras) / g.filas.length, 6, tam * 0.55);
    const altos = nombres.map((r) => r.renglones.length * r.tam * 1.12 + (enLinea ? aire : tamCifra * 1.1 + 14));
    return { enLinea, tam, tamCifra, nombres, altos, suma: altos.reduce((s, h) => s + h, 0) };
  };
  const dos = arma(false);
  const { enLinea, tamCifra, nombres, altos } = dos.suma <= alto + 20 ? dos : arma(true);
  const ys = separa(
    trozos.map((t, i) => ({ y: t.y + t.h / 2, h: altos[i] })),
    arriba - 10,
    arriba + alto + 10,
  );
  return {
    abre,
    trozos,
    total: { x, y: g.zona.y + tTotal, tam: tTotal, texto: g.total.texto },
    columna: { x, y: arriba, w, h: alto },
    rotulos: trozos.map((t, i) => ({
      id: t.id,
      color: t.color,
      renglones: nombres[i].renglones,
      tam: nombres[i].tam,
      tamCifra,
      enLinea,
      cifra: g.filas[i].textos[0] ?? "",
      por: g.porcientos[i],
      x: xR,
      y: ys[i],
      w: wR,
      h: altos[i],
      alfa: t.lee * t.entra,
      desde: [t.x + t.w, t.y + t.h / 2] as Punto,
    })),
  };
}

// ---- La tira de una cifra: dónde cae entre las demás de su tabla

export function tira(g: Tira, f: number, l: Letra, rotulo: (k: string) => string) {
  const vs = g.filas.map((q) => q.valores[0]).filter((v): v is number => v !== null);
  const lo = Math.min(0, ...vs);
  const hi = Math.max(0, ...vs);
  const r = 26;
  const px = (v: number) => g.zona.x + r + (hi === lo ? 0 : (v - lo) / (hi - lo)) * (g.zona.w - 2 * r);
  const y = g.zona.y + g.zona.h * 0.5;
  const puestos: { x: number; y: number }[] = [];
  // Primero el protagonista, y los demás van llegando durante la primera mitad de la escena.
  const cada = tope(((g.f1 - g.f0) * 0.45) / Math.max(1, vs.length), 1.5, 8);
  const puntos = g.filas
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => q.valores[0] !== null)
    .sort((p, q) => q.q.color - p.q.color || p.i - q.i)
    .map(({ q }, n) => {
      const x = px(q.valores[0] ?? 0);
      // Los que caen en el mismo sitio se apilan hacia arriba.
      let yy = y;
      while (puestos.some((o) => Math.hypot(o.x - x, o.y - yy) < 2 * r + 2)) yy -= 4;
      puestos.push({ x, y: yy });
      return { id: q.id, color: q.color, valor: q.valores[0] ?? 0, x, y: yy, r, alfa: llega((f - nace(g) - 10 - n * cada) / 14) };
    });
  const tam = g.vertical ? 44 : 40;
  const orden = [...puntos].sort((p, q) => p.valor - q.valor);
  const extremos = orden.length > 1 ? [orden[0], orden[orden.length - 1]] : orden;
  const mitad = g.zona.w / 2 - 20;
  const rotulos = extremos.map((o, i) => {
    const e = encaja(rotulo(`fila:${o.id}`), mitad, tam, 2, l);
    const ancho = Math.max(...e.renglones.map((t) => mide(t, e.tam, l)), mide(g.filas.find((q) => q.id === o.id)?.textos[0] ?? "", tam, l));
    const medio = g.zona.x + g.zona.w / 2;
    // Cada extremo en su mitad: aunque los dos valores caigan juntos, sus nombres no se tocan.
    const x = i ? tope(o.x - ancho / 2, medio + 10, g.zona.x + g.zona.w - ancho) : tope(o.x - ancho / 2, g.zona.x, medio - 10 - ancho);
    return { ...e, id: o.id, color: o.color, x, y: y + r + 22, ancho, cifra: g.filas.find((q) => q.id === o.id)?.textos[0] ?? "", alfa: o.alfa };
  });
  return { puntos, rotulos, eje: { x0: g.zona.x, x1: g.zona.x + g.zona.w, y: y + r + 6, cero: px(0) }, tam };
}

// ---- La silueta de una tabla: sus columnas de fondo en una tarjeta y en la portada, sin nombres

export function silueta(g: Silueta, f: number) {
  const vs = g.filas.map((q) => Math.max(0, q.valores[0] ?? 0));
  const hi = Math.max(...vs, 0);
  const hueco = Math.max(6, g.zona.w * 0.012);
  const w = (g.zona.w - hueco * (vs.length - 1)) / vs.length;
  return g.filas.map((q, i) => {
    // La que abre el video ya se ve en el primer cuadro y termina de crecer; las demás salen de cero.
    const va = g.f0 > 0 ? llega((f - g.f0 - i * 2) / 26) : 0.45 + 0.55 * llega((f - 4 - i * 3) / 24);
    // Y sigue subiendo despacio lo que dura la tarjeta, todas en la misma proporción: ni la apertura ni el cierre se quedan
    // quietos.
    const sigue = 0.88 + 0.12 * tope((f - g.f0) / Math.max(1, g.f1 - g.f0));
    const h = hi > 0 ? (vs[i] / hi) * g.zona.h * va * sigue : 0;
    return { id: q.id, color: q.color, x: g.zona.x + i * (w + hueco), y: g.zona.y + g.zona.h - h, w, h };
  });
}
