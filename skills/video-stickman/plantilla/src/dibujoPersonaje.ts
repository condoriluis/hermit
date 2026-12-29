import * as THREE from "three";
import type { Especie, NombrePelaje } from "./animales";

/**
 * Estudio Stickman · LA GENTE, DIBUJADA A MANO (v4, 29 dic 2026).
 *
 * La cabeza, la cara y la ropa se DIBUJAN y se pegan en el mundo 3D como un recorte de cartulina que siempre mira a la
 * cámara. Todo sale de formas con sus puntos (`curva`), relleno en dos tonos (`pintado`: la sombra es el mismo color más
 * hondo, con su borde, nunca un gris) y un contorno de tinta más gordo abajo a la derecha: la misma mano que el perro y
 * el gato (dibujoAnimal.ts). La cabeza tiene tres vistas: de frente (vale para tres cuartos), de perfil y de espaldas.
 *
 * Unidades: la cabeza se mide en «radios de cabeza» (R; la dibujada mide 2R de ancho) y el cuerpo en metros del mundo,
 * desde la cadera. Los brazos, las piernas, las manos y los zapatos son de tres dimensiones (personaje.tsx).
 */

export type Aspecto = {
  /** color de la ropa */
  ropa: string;
  prenda: "camisa" | "camiseta" | "bata" | "vestido" | "jersey" | "chaqueta" | "sudadera";
  /** `corta`: media manga, el antebrazo al aire. Sin declarar, larga */
  manga?: "corta";
  /** el pantalón (con vestido, las medias: sin declarar, la pierna va al aire) y los zapatos */
  pantalon?: string;
  zapatos?: string;
  /** el tono de la piel: uno de PIEL o un "#rrggbb" */
  piel?: NombrePiel | (string & {});
  /** la forma de la cabeza. Sin declarar, sale de su nombre */
  cabeza?: "redonda" | "ovalada" | "cuadrada";
  pelo?: { color: string; forma: "corto" | "mono" | "melena" | "flequillo" | "coleta" | "rizado" | "punta" | "calvo" };
  gorro?: { color: string; forma: "gorra" | "militar" | "boina" | "casco" | "sombrero" | "corona" };
  gafas?: string;
  barba?: string;
  /** solo bigote, de ese color */
  bigote?: string;
  /** pestañas largas y los labios de ese color */
  labios?: string;
  /** `mayor`: las líneas de la edad */
  edad?: "mayor";
  corbata?: string;
  /** cuello redondo de otro color (blanco en un vestido, por ejemplo) */
  cuello?: string;
  delantal?: string;
  /** complexión del cuerpo: «gordo» ensancha el torso con panza, «flaco» lo afina */
  complexion?: "gordo" | "flaco";
  /** un perro o un gato: se dibuja aparte (dibujoAnimal.ts), y de lo de arriba no usa nada. `pelaje`, uno de PELAJES
   *  (animales.ts); `collar`, su color */
  animal?: { especie: Especie; pelaje?: NombrePelaje; collar?: string };
};
export type GestoCara = "normal" | "sorpresa" | "guino" | "parpadeo" | "concentrado" | "feliz" | "dormido" | "triste" | "enojado" | "asustado";

/** los tonos de piel, de más claro a más oscuro */
export const PIEL = { rosada: "#ffc9a8", clara: "#fcc08c", dorada: "#eba968", trigo: "#d79560", canela: "#b87443", morena: "#8f5531", oscura: "#6b3f28" };
export type NombrePiel = keyof typeof PIEL;
export const pielDe = (a: Aspecto) => (a.piel && Object.hasOwn(PIEL, a.piel) ? PIEL[a.piel as NombrePiel] : (a.piel ?? PIEL.clara));

const TINTA = "#1e1410";

/* ───────────── utilidades de dibujo ───────────── */

type P = [number, number];
type C = CanvasRenderingContext2D;
const azar = (semilla: number) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
export const semillaDe = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** ruido suave a lo largo de un recorrido (0..1 → -1..1) */
const ondas = (r: () => number, n = 4) => {
  const f = Array.from({ length: n }, (_, k) => ({ k: k + 2, a: ((r() - 0.5) * 2) / (k + 1.5), p: r() * 6.283 }));
  return (u: number) => f.reduce((s, o) => s + o.a * Math.sin(o.k * u * 6.283 + o.p), 0);
};
const lienzo = (w: number, h: number, dibuja: (c: C) => void) => {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  c.lineJoin = "round";
  c.lineCap = "round";
  dibuja(c);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  return tx;
};
const camino = (c: C, pts: P[], cerrar = true) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (cerrar) c.closePath();
};
/** curva de Bézier cuadrática muestreada */
const bez = (a: P, b: P, d: P, n = 24): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * b[0] + t * t * d[0], u * u * a[1] + 2 * u * t * b[1] + t * t * d[1]];
  });
/** una línea redonda que pasa por todos sus puntos (Catmull-Rom centrípeta: no hace bucles). Un punto repetido es una esquina */
const curva = (p: P[], cerrada = true, n = 14): P[] => {
  const N = p.length, out: P[] = [];
  const en = (i: number): P => (cerrada ? p[(i + N) % N] : p[Math.min(N - 1, Math.max(0, i))]);
  const paso = (a: P, b: P) => Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
  for (let i = 0; i < (cerrada ? N : N - 1); i++) {
    const [a, b, c, d] = [en(i - 1), en(i), en(i + 1), en(i + 2)];
    if (Math.hypot(c[0] - b[0], c[1] - b[1]) < 1e-3) continue;
    const t1 = paso(a, b), t2 = t1 + paso(b, c), t3 = t2 + paso(c, d);
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const q = (j: 0 | 1) => {
        const A1 = (a[j] * (t1 - t) + b[j] * t) / t1, A2 = (b[j] * (t2 - t) + c[j] * (t - t1)) / (t2 - t1), A3 = (c[j] * (t3 - t) + d[j] * (t - t2)) / (t3 - t2);
        const B1 = (A1 * (t2 - t) + A2 * t) / t2, B2 = (A2 * (t3 - t) + A3 * (t - t1)) / (t3 - t1);
        return (B1 * (t2 - t) + B2 * (t - t1)) / (t2 - t1);
      };
      out.push([q(0), q(1)]);
    }
  }
  if (!cerrada) out.push(p[N - 1]);
  return out;
};
/** los mismos puntos, siempre en el sentido del reloj en pantalla */
const horario = (p: P[]): P[] => {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s >= 0 ? p : [...p].reverse();
};
/** trazo de pincel: más fino en las puntas */
const pincel = (c: C, pts: P[], w: number, color = TINTA, puntas = 0.3) => {
  if (pts.length < 2) return;
  const izq: P[] = [], der: P[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    const g = (w / 2) * (puntas + (1 - puntas) * Math.sin((Math.PI * i) / (pts.length - 1)) ** 0.6);
    izq.push([p[0] - (ty / l) * g, p[1] + (tx / l) * g]);
    der.push([p[0] + (ty / l) * g, p[1] - (tx / l) * g]);
  });
  c.fillStyle = color;
  camino(c, [...izq, ...der.reverse()]);
  c.fill();
  for (const p of [pts[0], pts[pts.length - 1]]) { c.beginPath(); c.arc(p[0], p[1], (w / 2) * puntas, 0, 7); c.fill(); }
};
/** contorno cerrado de tinta: el pulso de la mano, y más gordo abajo a la derecha */
const contorno = (c: C, forma: P[], w: number, r: () => number) => {
  const pts = horario(forma), n = pts.length, ruido = ondas(r, 4);
  const fuera: P[] = [], dentro: P[] = [];
  pts.forEach((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    const nx = ty / l, ny = -tx / l;
    const g = w * (0.86 + 0.1 * ruido(i / n) + 0.4 * Math.max(0, ny * 0.8 + nx * 0.4));
    fuera.push([p[0] + nx * g * 0.6, p[1] + ny * g * 0.6]);
    dentro.push([p[0] - nx * g * 0.4, p[1] - ny * g * 0.4]);
  });
  // como trazo y no como anillo: en una esquina, un anillo se cruza consigo mismo y deja un hueco
  c.fillStyle = TINTA;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    c.beginPath();
    c.moveTo(...fuera[i]); c.lineTo(...fuera[j]); c.lineTo(...dentro[j]); c.lineTo(...dentro[i]);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc((fuera[i][0] + dentro[i][0]) / 2, (fuera[i][1] + dentro[i][1]) / 2, Math.hypot(fuera[i][0] - dentro[i][0], fuera[i][1] - dentro[i][1]) / 2, 0, 7);
    c.fill();
  }
};
/** óvalo (o casi cuadrado, con `cuadrada` > 2) */
const ovalo = (cx: number, cy: number, rx: number, ry: number, cuadrada = 2): P[] =>
  Array.from({ length: 120 }, (_, i) => {
    const a = (i / 120) * Math.PI * 2, co = Math.cos(a), si = Math.sin(a);
    return [cx + rx * Math.sign(co) * Math.abs(co) ** (2 / cuadrada), cy + ry * Math.sign(si) * Math.abs(si) ** (2 / cuadrada)];
  });

const canal = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mezclaColor = (a: string, b: string, k: number) => {
  const x = canal(a), y = canal(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("")}`;
};
const luzDe = (hex: string) => { const [r, g, b] = canal(hex); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
/** el color en sombra: el mismo, más hondo y un poco más frío. Lo muy oscuro casi no baja: se comería la línea */
export const enSombra = (color: string, k = 1) => mezclaColor(color, "#2c1a3a", (luzDe(color) < 0.2 ? 0.2 : 0.3) * k);
export const enLuz = (color: string, k = 1) => mezclaColor(color, "#fff4dc", (luzDe(color) < 0.2 ? 0.16 : 0.3) * k);

const recorta = (c: C, pts: P[], dentro: () => void) => {
  c.save();
  camino(c, pts);
  c.clip();
  dentro();
  c.restore();
};
/** relleno en dos tonos: la luz viene de arriba a la izquierda, y la sombra es lo que tapa la misma forma corrida (dx, dy) */
const pintado = (c: C, pts: P[], color: string, dx: number, dy: number, brillo = true) =>
  recorta(c, pts, () => {
    c.fillStyle = color;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    const menos = (x: number, y: number, tinte: string) => {
      c.fillStyle = tinte;
      c.beginPath();
      c.rect(-50, -50, c.canvas.width + 100, c.canvas.height + 100);
      pts.forEach((p, i) => (i ? c.lineTo(p[0] + x, p[1] + y) : c.moveTo(p[0] + x, p[1] + y)));
      c.closePath();
      c.fill("evenodd");
    };
    menos(-dx, -dy, enSombra(color));
    if (brillo) menos(dx * 0.42, dy * 0.42, enLuz(color, 0.6));
  });

/* ───────────── cabeza: se dibuja en capas ─────────────
 * fondo (melena o coleta, detrás) · oreja · piel (con su contorno; la barba va aquí) · encima (pelo, gorro) · visera (va con
 * la cara: se desliza cuando gira). La cara y la nariz se pintan entre «piel» y «encima». El perfil mira a la derecha y el
 * sombreador lo voltea para el otro lado. */

/** tamaño del lienzo de la cabeza y cuántos píxeles mide un radio de cabeza */
export const CAB = { lado: 1024, R: 300, cx: 512, cy: 560 };
const H = (x: number, y: number): P => [CAB.cx + x * CAB.R, CAB.cy - y * CAB.R];
const Hs = (p: P[]): P[] => p.map(([x, y]) => H(x, y));
const espejo = (p: P[]): P[] => p.map(([x, y]) => [-x, y]);
type Vista = "frente" | "perfil" | "espalda";

const FORMAS = {
  // [x, y] del lado derecho, de la coronilla a la barbilla
  redonda: [[0, 0.98], [0.55, 0.88], [0.92, 0.5], [1.0, 0.02], [0.9, -0.46], [0.56, -0.83], [0, -0.96]],
  ovalada: [[0, 1.0], [0.53, 0.9], [0.88, 0.52], [0.95, 0.05], [0.84, -0.44], [0.47, -0.88], [0, -1.02]],
  cuadrada: [[0, 0.96], [0.6, 0.88], [0.93, 0.54], [0.97, 0.02], [0.93, -0.5], [0.62, -0.86], [0, -0.95]],
} satisfies Record<string, P[]>;
const NOMBRES_FORMA = ["redonda", "ovalada", "cuadrada"] as const;
const formaDe = (nombre: string, a: Aspecto) => a.cabeza ?? NOMBRES_FORMA[semillaDe(nombre) % 3];
/** tres narices, por el nombre: cuánto sale, cuánto se levanta la punta y cuánto baja, en radios de cabeza */
const NARICES: [number, number, number][] = [[0.17, 0.01, 0.0], [0.2, 0.035, -0.015], [0.18, -0.03, 0.025]];
const narizDe = (nombre: string) => (semillaDe(nombre) >>> 5) % 3;
export const perfilDe = (nombre: string, a: Aspecto, vista: Vista): P[] => {
  const d = FORMAS[formaDe(nombre, a)] as P[];
  if (vista !== "perfil") return Hs(curva([...d, ...espejo(d.slice(1, -1)).reverse()]));
  // de perfil: la frente, el entrecejo, la nariz, los labios y la barbilla salen de un solo trazo; la nuca es redonda
  const ancho = d[3][0], [largo, alza, bajo] = NARICES[narizDe(nombre)];
  return Hs(curva([[0, d[0][1]], [0.52, 0.89], [0.86 * ancho, 0.56], [0.95 * ancho, 0.24], [0.905 * ancho, 0.06], [(0.93 + largo * 0.5) * ancho, -0.04 + alza * 0.5], [(0.95 + largo) * ancho, -0.13 + alza], [(0.94 + largo * 0.85) * ancho, -0.2 + alza * 0.5 - bajo], [0.95 * ancho, -0.235 - bajo], [0.935 * ancho, -0.3], [0.9 * ancho, -0.46], [0.82 * ancho, -0.72], [0.52, d[5][1] - 0.06], [0.1, d[6][1] + 0.04], [-0.42, d[5][1] + 0.08], [-0.85 * ancho, -0.42], [-1.0 * ancho, 0.05], [-0.92 * ancho, 0.5], [-0.55, 0.88]]));
};

/** un mechón que se repite por un borde: puntas o rizos entre dos puntos */
const orillaDe = (a: P, b: P, n: number, alto: number): P[] =>
  Array.from({ length: n * 2 + 1 }, (_, i) => {
    const u = i / (n * 2);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - (i % 2 ? alto : 0)] as P;
  });

type Pelo = NonNullable<Aspecto["pelo"]>["forma"];
/** el pelo de cada forma y vista: `atras` va detrás de la cabeza, `encima` delante, y `mechones` son sus líneas */
const PELO: Record<Exclude<Pelo, "rizado">, Record<Vista, { atras?: P[][]; encima: P[][]; mechones: P[][] }>> = {
  corto: {
    frente: {
      encima: [[[-0.98, -0.04], [-1.07, 0.32], [-1.0, 0.76], [-0.66, 1.1], [-0.1, 1.24], [0.5, 1.2], [0.93, 0.88], [1.08, 0.42], [0.99, -0.04], [0.9, 0.08], [0.88, 0.4], [0.7, 0.6], [0.32, 0.6], [-0.1, 0.66], [-0.46, 0.82], [-0.6, 0.62], [-0.84, 0.46], [-0.9, 0.08]]],
      mechones: [[[-0.46, 0.84], [-0.2, 1.02], [0.24, 1.1]], [[-0.1, 0.74], [0.24, 0.88], [0.62, 0.92]], [[0.4, 0.68], [0.68, 0.76], [0.9, 0.62]], [[-0.62, 0.72], [-0.74, 0.86], [-0.7, 0.98]]],
    },
    perfil: {
      encima: [[[0.9, 0.52], [0.98, 0.82], [0.72, 1.14], [0.1, 1.24], [-0.56, 1.1], [-1.0, 0.66], [-1.09, 0.08], [-0.98, -0.42], [-0.74, -0.66], [-0.6, -0.5], [-0.42, -0.16], [-0.3, 0.16], [-0.12, 0.2], [0.02, -0.04], [0.12, 0.02], [0.16, 0.36], [0.44, 0.6]]],
      mechones: [[[0.74, 0.66], [0.4, 0.94], [-0.06, 1.04]], [[0.3, 0.62], [-0.1, 0.8], [-0.5, 0.78]], [[-0.3, 0.42], [-0.66, 0.4], [-0.86, 0.14]], [[-0.56, -0.1], [-0.76, -0.2], [-0.86, -0.36]]],
    },
    espalda: {
      encima: [[[-0.98, 0.0], [-1.08, 0.36], [-1.0, 0.78], [-0.6, 1.14], [0, 1.24], [0.6, 1.14], [1.0, 0.78], [1.08, 0.36], [0.98, 0.0], [0.9, -0.36], [0.66, -0.62], [0.3, -0.54], [0, -0.66], [-0.3, -0.54], [-0.66, -0.62], [-0.9, -0.36]]],
      mechones: [[[0.08, 0.86], [-0.34, 0.6], [-0.56, 0.12]], [[0.08, 0.86], [0.44, 0.56], [0.6, 0.06]], [[0.06, 0.82], [0.02, 0.4], [-0.1, -0.1]], [[-0.3, -0.12], [-0.4, -0.3], [-0.4, -0.44]], [[0.34, -0.1], [0.42, -0.28], [0.4, -0.44]]],
    },
  },
  flequillo: {
    frente: {
      encima: [[[-1.0, -0.2], [-1.12, 0.2], [-1.06, 0.68], [-0.7, 1.08], [0, 1.22], [0.7, 1.08], [1.06, 0.68], [1.12, 0.2], [1.0, -0.2], [0.88, -0.02], [0.84, 0.3], ...orillaDe([0.74, 0.34], [-0.74, 0.34], 5, -0.13), [-0.84, 0.3], [-0.88, -0.02]]],
      mechones: [[[0.0, 1.06], [-0.34, 0.86], [-0.46, 0.56]], [[0.0, 1.06], [-0.04, 0.84], [-0.12, 0.58]], [[0.02, 1.06], [0.34, 0.86], [0.46, 0.56]], [[0.06, 1.08], [0.66, 0.92], [0.9, 0.5]], [[-0.06, 1.08], [-0.66, 0.92], [-0.9, 0.5]]],
    },
    perfil: {
      encima: [[[0.92, 0.36], [1.04, 0.7], [0.72, 1.1], [0.06, 1.22], [-0.6, 1.08], [-1.04, 0.66], [-1.13, 0.06], [-1.02, -0.46], [-0.7, -0.6], [-0.44, -0.42], [-0.3, -0.16], [-0.06, -0.26], [0.14, -0.18], [0.24, 0.12], [0.36, 0.38], [0.52, 0.28], [0.64, 0.42], [0.8, 0.3]]],
      mechones: [[[0.02, 1.04], [0.44, 0.86], [0.7, 0.54]], [[0.0, 1.04], [0.12, 0.7], [0.14, 0.2]], [[-0.04, 1.04], [-0.4, 0.6], [-0.44, 0.0]], [[-0.08, 1.04], [-0.72, 0.66], [-0.84, 0.0]]],
    },
    espalda: {
      encima: [[[-1.04, -0.1], [-1.12, 0.3], [-1.04, 0.72], [-0.64, 1.1], [0, 1.22], [0.64, 1.1], [1.04, 0.72], [1.12, 0.3], [1.04, -0.1], [0.92, -0.5], [0.6, -0.62], [0.3, -0.56], [0, -0.64], [-0.3, -0.56], [-0.6, -0.62], [-0.92, -0.5]]],
      mechones: [[[0.02, 1.0], [-0.46, 0.6], [-0.6, -0.1]], [[0.02, 1.0], [-0.12, 0.5], [-0.18, -0.2]], [[0.02, 1.0], [0.16, 0.5], [0.22, -0.2]], [[0.02, 1.0], [0.5, 0.6], [0.62, -0.1]]],
    },
  },
  melena: {
    frente: {
      atras: [[[-0.6, 1.1], [0, 1.2], [0.6, 1.1], [1.06, 0.68], [1.2, 0.1], [1.2, -0.5], [1.28, -0.98], [1.0, -1.2], [0.66, -1.12], [0.52, -0.7], [0, -0.6], [-0.52, -0.7], [-0.66, -1.12], [-1.0, -1.2], [-1.28, -0.98], [-1.2, -0.5], [-1.2, 0.1], [-1.06, 0.68]]],
      encima: [
        [[-0.28, 0.98], [-0.2, 1.2], [0.3, 1.21], [0.86, 0.96], [1.14, 0.46], [1.2, -0.12], [1.17, -0.62], [1.0, -0.72], [0.93, -0.34], [0.9, 0.14], [0.68, 0.48], [0.22, 0.72]],
        [[-0.28, 0.98], [-0.2, 1.2], [-0.62, 1.12], [-1.02, 0.74], [-1.18, 0.2], [-1.19, -0.3], [-1.16, -0.64], [-1.0, -0.72], [-0.93, -0.32], [-0.9, 0.18], [-0.74, 0.52]],
      ],
      mechones: [[[-0.18, 1.06], [0.4, 0.94], [0.82, 0.56]], [[0.2, 1.1], [0.84, 0.8], [1.04, 0.2]], [[1.04, 0.1], [1.08, -0.2], [1.06, -0.48]], [[-0.3, 1.08], [-0.76, 0.84], [-0.96, 0.36]], [[-1.04, 0.2], [-1.08, -0.16], [-1.06, -0.48]]],
    },
    perfil: {
      atras: [[[0.2, 1.0], [-0.6, 0.9], [-1.1, 0.4], [-1.24, -0.3], [-1.32, -0.96], [-1.06, -1.24], [-0.5, -1.2], [-0.24, -0.8], [0, 0]]],
      encima: [[[0.8, 0.62], [0.86, 0.96], [0.5, 1.18], [-0.1, 1.22], [-0.7, 1.04], [-1.1, 0.56], [-1.22, -0.1], [-1.24, -0.6], [-1.3, -1.0], [-1.04, -1.22], [-0.56, -1.16], [-0.24, -0.86], [-0.06, -0.4], [0.1, 0.1], [0.36, 0.5]]],
      mechones: [[[0.6, 0.86], [0.0, 0.7], [-0.24, 0.0]], [[0.3, 1.06], [-0.4, 0.74], [-0.56, -0.1]], [[-0.56, -0.2], [-0.6, -0.6], [-0.66, -0.96]], [[0.0, 1.1], [-0.76, 0.76], [-0.9, 0.0]], [[-0.94, -0.1], [-0.98, -0.6], [-1.04, -1.0]]],
    },
    espalda: {
      encima: [[[-0.62, 1.1], [0, 1.22], [0.62, 1.1], [1.06, 0.7], [1.2, 0.1], [1.2, -0.5], [1.26, -1.0], [0.96, -1.2], [0.6, -1.16], [0.3, -1.24], [0, -1.18], [-0.3, -1.24], [-0.6, -1.16], [-0.96, -1.2], [-1.26, -1.0], [-1.2, -0.5], [-1.2, 0.1], [-1.06, 0.7]]],
      mechones: [[[0.02, 1.04], [-0.6, 0.6], [-0.76, -0.4]], [[0.02, 1.04], [-0.22, 0.4], [-0.3, -0.8]], [[0.04, 1.04], [0.24, 0.4], [0.26, -0.86]], [[0.04, 1.04], [0.62, 0.6], [0.78, -0.4]], [[-0.82, -0.56], [-0.86, -0.8], [-0.9, -1.0]], [[0.82, -0.56], [0.88, -0.8], [0.9, -1.0]]],
    },
  },
  mono: {
    frente: {
      atras: [[[0, 1.62], [0.32, 1.52], [0.4, 1.26], [0.26, 1.02], [-0.26, 1.02], [-0.4, 1.26], [-0.32, 1.52]]],
      encima: [[[-0.98, 0.0], [-1.05, 0.38], [-0.96, 0.78], [-0.56, 1.09], [0, 1.16], [0.56, 1.09], [0.96, 0.78], [1.05, 0.38], [0.98, 0.0], [0.89, 0.24], [0.74, 0.54], [0.34, 0.74], [0, 0.68], [-0.34, 0.74], [-0.74, 0.54], [-0.89, 0.24]]],
      mechones: [[[-0.36, 0.78], [-0.24, 0.94], [-0.08, 1.06]], [[-0.8, 0.6], [-0.62, 0.86], [-0.3, 1.04]], [[0.36, 0.78], [0.24, 0.94], [0.08, 1.06]], [[0.8, 0.6], [0.62, 0.86], [0.3, 1.04]], [[-0.16, 1.44], [0.04, 1.5], [0.2, 1.38]], [[-0.2, 1.22], [0.02, 1.32], [0.22, 1.2]]],
    },
    perfil: {
      atras: [[[-0.56, 1.44], [-0.28, 1.36], [-0.2, 1.1], [-0.42, 0.86], [-0.82, 0.88], [-0.98, 1.12], [-0.86, 1.38]]],
      encima: [[[0.72, 0.66], [0.66, 0.96], [0.2, 1.14], [-0.4, 1.08], [-0.88, 0.76], [-1.05, 0.26], [-1.02, -0.2], [-0.8, -0.44], [-0.52, -0.3], [-0.3, 0.12], [-0.12, 0.2], [0.02, -0.02], [0.12, 0.1], [0.24, 0.42]]],
      mechones: [[[0.56, 0.78], [0.06, 0.86], [-0.42, 0.94]], [[0.2, 0.5], [-0.2, 0.66], [-0.56, 0.84]], [[-0.36, 0.2], [-0.62, 0.36], [-0.7, 0.72]], [[-0.72, -0.24], [-0.9, 0.1], [-0.82, 0.56]], [[-0.78, 1.24], [-0.58, 1.3], [-0.38, 1.2]]],
    },
    espalda: {
      encima: [[[-0.98, 0.0], [-1.06, 0.38], [-0.96, 0.8], [-0.56, 1.1], [0, 1.17], [0.56, 1.1], [0.96, 0.8], [1.06, 0.38], [0.98, 0.0], [0.84, -0.32], [0.46, -0.5], [0, -0.42], [-0.46, -0.5], [-0.84, -0.32]], [[0, 1.6], [0.32, 1.5], [0.42, 1.22], [0.28, 0.94], [0, 0.86], [-0.28, 0.94], [-0.42, 1.22], [-0.32, 1.5]]],
      mechones: [[[-0.7, -0.16], [-0.6, 0.4], [-0.24, 0.86]], [[-0.2, -0.28], [-0.18, 0.3], [-0.08, 0.8]], [[0.26, -0.28], [0.22, 0.3], [0.1, 0.8]], [[0.72, -0.16], [0.6, 0.4], [0.24, 0.86]], [[-0.18, 1.36], [0.04, 1.44], [0.22, 1.3]], [[-0.2, 1.12], [0.02, 1.22], [0.22, 1.1]]],
    },
  },
  coleta: {
    frente: {
      atras: [[[0.5, 0.9], [0.9, 1.06], [1.28, 0.86], [1.44, 0.4], [1.36, -0.1], [1.44, -0.5], [1.16, -0.36], [1.02, 0.0], [0.94, 0.4]]],
      encima: [[[-0.98, -0.02], [-1.06, 0.36], [-0.97, 0.78], [-0.58, 1.1], [0, 1.18], [0.58, 1.1], [0.97, 0.78], [1.06, 0.36], [0.98, -0.02], [0.9, 0.22], [0.76, 0.5], [0.4, 0.62], [-0.06, 0.66], [-0.5, 0.86], [-0.66, 0.66], [-0.86, 0.36]]],
      mechones: [[[-0.46, 0.9], [-0.1, 1.0], [0.36, 1.02]], [[-0.2, 0.74], [0.24, 0.84], [0.72, 0.82]], [[0.4, 0.68], [0.68, 0.7], [0.92, 0.58]], [[1.2, 0.72], [1.28, 0.4], [1.2, 0.02]]],
    },
    perfil: {
      atras: [[[-0.7, 0.96], [-1.1, 1.08], [-1.5, 0.78], [-1.62, 0.2], [-1.5, -0.34], [-1.6, -0.78], [-1.24, -0.6], [-1.08, -0.1], [-1.06, 0.36], [-0.9, 0.6]]],
      encima: [[[0.76, 0.62], [0.72, 0.96], [0.24, 1.17], [-0.42, 1.1], [-0.9, 0.78], [-1.06, 0.28], [-1.02, -0.18], [-0.8, -0.42], [-0.52, -0.28], [-0.3, 0.12], [-0.12, 0.2], [0.02, -0.04], [0.14, 0.06], [0.26, 0.4]]],
      mechones: [[[0.6, 0.78], [0.0, 0.84], [-0.7, 0.8]], [[0.2, 0.5], [-0.3, 0.62], [-0.78, 0.66]], [[-0.4, 0.14], [-0.66, 0.28], [-0.86, 0.54]], [[-1.2, 0.8], [-1.4, 0.4], [-1.32, -0.1]]],
    },
    espalda: {
      encima: [[[-0.98, 0.0], [-1.06, 0.38], [-0.96, 0.8], [-0.56, 1.1], [0, 1.18], [0.56, 1.1], [0.96, 0.8], [1.06, 0.38], [0.98, 0.0], [0.84, -0.32], [0.46, -0.5], [0, -0.42], [-0.46, -0.5], [-0.84, -0.32]], [[-0.16, 0.78], [0.16, 0.78], [0.38, 0.46], [0.42, -0.1], [0.3, -0.6], [0.06, -1.04], [-0.22, -0.66], [-0.38, -0.1], [-0.36, 0.46]]],
      mechones: [[[-0.76, -0.1], [-0.7, 0.4], [-0.24, 0.74]], [[0.76, -0.1], [0.7, 0.4], [0.24, 0.74]], [[-0.1, 0.6], [-0.16, 0.0], [-0.04, -0.6]], [[0.14, 0.6], [0.2, 0.0], [0.1, -0.5]]],
    },
  },
  punta: {
    frente: {
      encima: [[[-0.98, 0.0], [-1.08, 0.36], [-1.12, 0.8], [-1.12, 0.8], [-0.82, 0.92], [-0.78, 1.26], [-0.78, 1.26], [-0.42, 1.12], [-0.22, 1.44], [-0.22, 1.44], [0.1, 1.17], [0.42, 1.42], [0.42, 1.42], [0.56, 1.08], [0.96, 1.16], [0.96, 1.16], [0.94, 0.82], [1.16, 0.62], [1.16, 0.62], [1.04, 0.32], [0.98, 0.0], [0.89, 0.18], [0.84, 0.48], ...orillaDe([0.7, 0.72], [-0.7, 0.72], 4, -0.1), [-0.84, 0.48], [-0.89, 0.18]]],
      mechones: [[[-0.6, 1.0], [-0.5, 0.86], [-0.52, 0.76]], [[-0.14, 1.14], [-0.1, 0.94], [-0.16, 0.8]], [[0.34, 1.12], [0.3, 0.94], [0.2, 0.8]], [[0.76, 0.94], [0.68, 0.82], [0.56, 0.76]]],
    },
    perfil: {
      encima: [[[0.86, 0.56], [1.08, 0.86], [1.08, 0.86], [0.74, 0.98], [0.72, 1.3], [0.72, 1.3], [0.34, 1.14], [0.1, 1.42], [0.1, 1.42], [-0.16, 1.14], [-0.52, 1.32], [-0.52, 1.32], [-0.62, 0.98], [-1.04, 1.0], [-1.04, 1.0], [-0.98, 0.62], [-1.28, 0.42], [-1.28, 0.42], [-1.06, 0.1], [-1.2, -0.22], [-1.2, -0.22], [-0.92, -0.42], [-0.66, -0.54], [-0.42, -0.12], [-0.3, 0.16], [-0.12, 0.2], [0.02, -0.02], [0.14, 0.12], [0.3, 0.48], [0.56, 0.6]]],
      mechones: [[[0.5, 0.98], [0.36, 0.84], [0.34, 0.7]], [[0.0, 1.1], [-0.1, 0.86], [-0.06, 0.66]], [[-0.5, 0.96], [-0.54, 0.7], [-0.44, 0.48]], [[-0.86, 0.44], [-0.7, 0.3], [-0.52, 0.28]]],
    },
    espalda: {
      encima: [[[-0.98, -0.05], [-1.16, 0.3], [-1.16, 0.3], [-1.0, 0.56], [-1.12, 0.9], [-1.12, 0.9], [-0.78, 0.96], [-0.7, 1.28], [-0.7, 1.28], [-0.36, 1.12], [-0.1, 1.44], [-0.1, 1.44], [0.18, 1.14], [0.52, 1.38], [0.52, 1.38], [0.62, 1.04], [1.02, 1.08], [1.02, 1.08], [0.98, 0.68], [1.18, 0.4], [1.18, 0.4], [0.98, -0.05], ...orillaDe([0.8, -0.42], [-0.8, -0.42], 5, 0.16)]],
      mechones: [[[-0.6, 0.7], [-0.5, 0.4], [-0.52, 0.1]], [[0.0, 0.9], [0.06, 0.6], [0.0, 0.3]], [[0.6, 0.7], [0.54, 0.4], [0.58, 0.1]], [[-0.24, 0.2], [-0.2, 0.0], [-0.26, -0.2]], [[0.3, 0.2], [0.34, 0.0], [0.28, -0.2]]],
    },
  },
  calvo: {
    frente: {
      // asoma por detrás de las orejas
      atras: [[[-0.8, -0.36], [-1.02, -0.26], [-1.12, 0.02], [-1.08, 0.3], [-0.92, 0.48], [-0.6, 0.1]], [[0.8, -0.36], [1.02, -0.26], [1.12, 0.02], [1.08, 0.3], [0.92, 0.48], [0.6, 0.1]]],
      encima: [],
      mechones: [],
    },
    perfil: {
      encima: [[[0.1, 0.0], [0.12, 0.3], [-0.2, 0.44], [-0.62, 0.44], [-1.0, 0.36], [-1.1, 0.0], [-1.0, -0.42], [-0.74, -0.6], [-0.54, -0.42], [-0.34, 0.04], [-0.16, 0.2], [0.02, -0.04]]],
      mechones: [[[-0.3, 0.32], [-0.6, 0.26], [-0.86, 0.06]], [[-0.56, 0.0], [-0.76, -0.1], [-0.88, -0.28]]],
    },
    espalda: {
      encima: [[[-0.96, -0.1], [-1.1, 0.1], [-1.06, 0.42], [-0.7, 0.36], [0, 0.26], [0.7, 0.36], [1.06, 0.42], [1.1, 0.1], [0.96, -0.1], [0.84, -0.44], [0.44, -0.62], [0, -0.54], [-0.44, -0.62], [-0.84, -0.44]]],
      mechones: [[[-0.56, 0.2], [-0.6, -0.1], [-0.52, -0.36]], [[0, 0.12], [0.02, -0.12], [0, -0.36]], [[0.56, 0.2], [0.6, -0.1], [0.52, -0.36]]],
    },
  },
};
/** los rizos: bolas que se funden en una sola mata (centro y radio). `delante` son las que caen sobre la frente */
const RIZOS: Record<Vista, { atras: [number, number, number][]; delante: [number, number, number][] }> = {
  frente: {
    atras: [[-0.98, 0.2, 0.32], [-1.04, 0.62, 0.34], [-0.72, 1.02, 0.38], [-0.24, 1.22, 0.38], [0.28, 1.22, 0.38], [0.74, 1.0, 0.38], [1.04, 0.6, 0.34], [0.98, 0.18, 0.32], [0, 0.8, 0.6]],
    delante: [[-0.9, 0.34, 0.24], [-0.74, 0.7, 0.27], [-0.4, 0.88, 0.27], [0.0, 0.94, 0.27], [0.4, 0.88, 0.27], [0.74, 0.7, 0.27], [0.9, 0.34, 0.24]],
  },
  perfil: {
    atras: [[-1.02, -0.2, 0.32], [-1.12, 0.26, 0.36], [-0.98, 0.72, 0.38], [-0.56, 1.08, 0.4], [0.0, 1.22, 0.38], [0.5, 1.08, 0.34]],
    delante: [[0.72, 0.84, 0.26], [0.36, 0.92, 0.3], [-0.06, 0.78, 0.36], [-0.06, 0.44, 0.24], [-0.46, 0.56, 0.4], [-0.6, 0.16, 0.36], [-0.72, -0.24, 0.32]],
  },
  espalda: {
    atras: [],
    delante: [[-0.86, -0.2, 0.3], [-1.02, 0.24, 0.34], [-0.96, 0.7, 0.36], [-0.6, 1.06, 0.38], [0, 1.2, 0.4], [0.6, 1.06, 0.38], [0.96, 0.7, 0.36], [1.02, 0.24, 0.34], [0.86, -0.2, 0.3], [0.4, -0.34, 0.32], [-0.4, -0.34, 0.32], [0, -0.3, 0.32], [0, 0.4, 0.75]],
  },
};

type VistaCabeza = { fondo: THREE.Texture; piel: THREE.Texture; encima: THREE.Texture };
export type CapasCabeza = Record<Vista, VistaCabeza> & { visera: THREE.Texture; barba: THREE.Texture; oreja: THREE.Texture; nariz: THREE.Texture; conOreja: boolean };
const cabezas = new Map<string, CapasCabeza>();
/** grosor de la tinta de la cabeza */
const W = CAB.R * 0.075;
const R = CAB.R;
const linea = (c: C, p: P[], w: number, color = TINTA) => pincel(c, curva(Hs(p), false, 10), w, color, 0.15);

export const capasCabeza = (nombre: string, a: Aspecto): CapasCabeza => {
  const ya = cabezas.get(nombre);
  if (ya) return ya;
  const L = CAB.lado, sem = semillaDe(nombre), piel = pielDe(a), pelo = a.pelo, g = a.gorro;
  const lineaPelo = pelo ? mezclaColor(enSombra(pelo.color), TINTA, 0.35) : TINTA;
  const mata = (c: C, formas: P[][], r: () => number) => {
    for (const f of formas) {
      const pts = curva(Hs(f));
      pintado(c, pts, pelo!.color, R * 0.1, R * 0.1);
      contorno(c, pts, W, r);
    }
  };
  const rizos = (c: C, bolas: [number, number, number][]) => {
    const bola = (e: number, color: string, dx = 0, dy = 0) => {
      c.fillStyle = color;
      for (const [x, y, k] of bolas) { c.beginPath(); c.arc(H(x, y)[0] + dx, H(x, y)[1] + dy, k * R + e, 0, 7); c.fill(); }
    };
    bola(W * 0.6, TINTA);
    bola(-W * 0.4, enSombra(pelo!.color));
    c.save();
    c.beginPath();
    for (const [x, y, k] of bolas) { c.moveTo(H(x, y)[0] + k * R, H(x, y)[1]); c.arc(...H(x, y), k * R - W * 0.4, 0, 7); }
    c.clip();
    bola(-R * 0.045, pelo!.color, -R * 0.045, -R * 0.045);
    c.restore();
    // el rizo de cada bola
    for (const [x, y, k] of bolas) if (k < 0.45) linea(c, [[x - k * 0.45, y + k * 0.1], [x - k * 0.1, y + k * 0.48], [x + k * 0.38, y + k * 0.3], [x + k * 0.36, y - k * 0.1]], W * 0.42, lineaPelo);
  };
  const vista = (v: Vista): VistaCabeza => {
    const base = perfilDe(nombre, a, v);
    const tr = pelo && pelo.forma !== "rizado" ? PELO[pelo.forma][v] : undefined;
    // con gorro, el pelo solo asoma por debajo
    const bajoGorro = (c: C, dibuja: () => void) => {
      if (!g || g.forma === "corona") return dibuja();
      c.save();
      c.beginPath();
      c.rect(0, H(0, v === "frente" ? 0.62 : 0.5)[1], L, L);
      c.clip();
      dibuja();
      c.restore();
    };
    return {
      fondo: lienzo(L, L, (c) => {
        const r = azar(sem ^ 0x4e1);
        if (pelo?.forma === "rizado") bajoGorro(c, () => rizos(c, RIZOS[v].atras));
        else if (tr?.atras) bajoGorro(c, () => mata(c, tr.atras!, r));
      }),
      piel: lienzo(L, L, (c) => {
        const r = azar(sem);
        pintado(c, base, piel, R * 0.13, R * 0.11, false);
        // la sombra que echa el pelo o el gorro en la frente
        if ((pelo && pelo.forma !== "calvo") || g) recorta(c, base, () => {
          c.globalAlpha = 0.55;
          c.fillStyle = enSombra(piel);
          const baja = R * 0.09;
          if (g && g.forma !== "corona") c.fillRect(0, 0, L, H(0, v === "espalda" ? 0.24 : 0.4)[1]);
          else if (pelo?.forma === "rizado") for (const [x, y, k] of RIZOS[v].delante) { c.beginPath(); c.arc(H(x, y)[0] + baja * 0.4, H(x, y)[1] + baja, k * R, 0, 7); c.fill(); }
          else for (const f of tr!.encima) { camino(c, curva(Hs(f)).map(([x, y]): P => [x + baja * 0.4, y + baja])); c.fill(); }
        });
        contorno(c, base, W, r);
        // la aleta de la nariz
        if (v === "perfil") { const x = FORMAS[formaDe(nombre, a)][3][0]; linea(c, [[x * 0.93, -0.1], [x * 0.885, -0.16], [x * 0.93, -0.215]], W * 0.5, enSombra(piel, 2.4)); }
        if (v === "espalda" && !(pelo && pelo.forma !== "calvo") && !g) linea(c, [[-0.3, -0.62], [0, -0.55], [0.3, -0.62]], W * 0.5, enSombra(piel, 1.6));
      }),
      encima: lienzo(L, L, (c) => {
        const r = azar(sem ^ 0x33);
        if (pelo) bajoGorro(c, () => {
          if (pelo.forma === "rizado") return rizos(c, RIZOS[v].delante);
          mata(c, tr!.encima, r);
          for (const m of tr!.mechones) linea(c, m, W * 0.42, lineaPelo);
        });
        if (g) gorro(c, g, v, r);
        // la calva y la cabeza sin pelo brillan
        if ((!pelo || pelo.forma === "calvo") && !g && v !== "espalda") linea(c, v === "perfil" ? [[0.0, 0.84], [0.34, 0.78], [0.6, 0.58]].map(([x, y]) => [-x, y] as P) : [[-0.66, 0.5], [-0.5, 0.72], [-0.24, 0.84]], W * 0.7, enLuz(piel, 1.7));
      }),
    };
  };
  const capas: CapasCabeza = {
    frente: vista("frente"), perfil: vista("perfil"), espalda: vista("espalda"),
    visera: lienzo(L, L, (c) => {
      if (!g) return;
      const v = VISERAS[g.forma];
      if (!v) return;
      const pts = curva(Hs(v));
      pintado(c, pts, g.forma === "militar" ? mezclaColor(g.color, "#0c0c10", 0.55) : g.color, R * 0.02, R * 0.07);
      contorno(c, pts, W * 0.9, azar(sem ^ 0x77));
    }),
    barba: lienzo(L, L, (c) => barbaDe(c, a, azar(sem ^ 0xbea7))),
    oreja: lienzo(256, 256, (c) => {
      const pts = curva([[128 - 34, 128 - 62], [128 + 20, 128 - 72], [128 + 52, 128 - 30], [128 + 38, 128 + 26], [128 + 4, 128 + 66], [128 - 34, 128 + 50], [128 - 46, 128 - 6]] as P[]);
      pintado(c, pts, piel, 14, 12, false);
      pincel(c, curva([[128 - 14, 128 - 30], [128 + 16, 128 - 34], [128 + 24, 128 - 6], [128 + 2, 128 + 14], [128 + 4, 128 + 32]] as P[], false), W * 0.5, enSombra(piel, 2.1), 0.2);
      contorno(c, pts, W * 0.85, azar(sem ^ 0x0e));
    }),
    nariz: lienzo(256, 256, (c) => {
      // tres formas de nariz, por su nombre: mira a la derecha (el sombreador la voltea)
      const [w, h] = [[30, 30], [34, 24], [26, 38]][narizDe(nombre)];
      const pts = curva([[128 - w, 128 - h * 0.3], [128 - w * 0.1, 128 - h * 1.25], [128 + w * 0.75, 128 - h * 0.2], [128 + w, 128 + h * 0.45], [128 + w * 0.3, 128 + h * 0.95], [128 - w * 0.7, 128 + h * 0.75]] as P[]);
      c.fillStyle = mezclaColor(piel, "#d8604a", 0.2);
      camino(c, pts);
      c.fill();
      pincel(c, curva([[128 + w * 0.34, 128 - h * 0.85], [128 + w * 0.95, 128 + h * 0.1], [128 + w * 0.9, 128 + h * 0.65], [128 + w * 0.2, 128 + h * 1.0], [128 - w * 0.75, 128 + h * 0.8]] as P[], false), W * 0.72, TINTA, 0.25);
    }),
    conOreja: !(pelo && ["melena", "rizado", "flequillo"].includes(pelo.forma)),
  };
  cabezas.set(nombre, capas);
  return capas;
};

/* ───────────── gorros ───────────── */

/** lo que va con la cara: la visera de una gorra o el ala de delante de un sombrero */
const VISERAS: Partial<Record<NonNullable<Aspecto["gorro"]>["forma"], P[]>> = {
  gorra: [[-0.78, 0.5], [-0.4, 0.58], [0.4, 0.58], [0.78, 0.5], [0.86, 0.36], [0.5, 0.3], [0, 0.27], [-0.5, 0.3], [-0.86, 0.36]],
  militar: [[-0.7, 0.48], [0, 0.55], [0.7, 0.48], [0.66, 0.36], [0.34, 0.28], [0, 0.26], [-0.34, 0.28], [-0.66, 0.36]],
  casco: [[-0.98, 0.52], [-0.5, 0.56], [0.5, 0.56], [0.98, 0.52], [1.06, 0.42], [0.6, 0.34], [0, 0.31], [-0.6, 0.34], [-1.06, 0.42]],
};
const gorro = (c: C, g: NonNullable<Aspecto["gorro"]>, v: Vista, r: () => number) => {
  const forma = (p: P[], color = g.color, luz = true) => {
    const pts = curva(Hs(p));
    pintado(c, pts, color, R * 0.1, R * 0.08, luz);
    contorno(c, pts, W, r);
    return pts;
  };
  const hondo = enSombra(g.color, 1.7);
  const baja = v === "espalda" ? 0.3 : v === "perfil" ? 0.4 : 0.46;
  const copa = (alto: number): P[] => [[-1.05, baja], [-1.07, baja + 0.2], [-0.86, 0.9], [-0.42, alto - 0.05], [0, alto], [0.42, alto - 0.05], [0.86, 0.9], [1.07, baja + 0.2], [1.05, baja], [0.5, baja - 0.06], [0, baja - 0.08], [-0.5, baja - 0.06]];
  if (g.forma === "gorra") {
    forma(copa(1.18));
    linea(c, [[0, 1.16], [0.03, 0.8], [0, baja]], W * 0.4, hondo);
    linea(c, [[-0.34, 1.1], [-0.56, 0.84], [-0.6, baja]], W * 0.4, hondo);
    linea(c, [[0.34, 1.1], [0.56, 0.84], [0.6, baja]], W * 0.4, hondo);
    const b = ovalo(...H(0, 1.18), R * 0.09, R * 0.055);
    c.fillStyle = g.color; camino(c, b); c.fill(); contorno(c, b, W * 0.6, r);
    if (v === "espalda") { const h = curva(Hs([[-0.24, baja - 0.04], [-0.2, baja + 0.16], [0, baja + 0.22], [0.2, baja + 0.16], [0.24, baja - 0.04]])); c.fillStyle = hondo; camino(c, h); c.fill(); contorno(c, h, W * 0.6, r); }
  } else if (g.forma === "militar") {
    forma([[-1.0, baja + 0.12], [-1.2, 0.86], [-1.0, 1.08], [-0.4, 1.24], [0, 1.28], [0.4, 1.24], [1.0, 1.08], [1.2, 0.86], [1.0, baja + 0.12], [0, baja + 0.1]]);
    forma([[-1.03, baja], [-1.03, baja], [-1.02, baja + 0.24], [-1.02, baja + 0.24], [0, baja + 0.2], [1.02, baja + 0.24], [1.02, baja + 0.24], [1.03, baja], [1.03, baja], [0, baja - 0.06]], mezclaColor(g.color, "#0c0c10", 0.5), false);
    if (v !== "espalda") {
      const p = curva(Hs([[0, 1.08], [0.15, 1.0], [0.13, 0.82], [0, 0.72], [-0.13, 0.82], [-0.15, 1.0]].map(([x, y]) => [v === "perfil" ? x * 0.6 + 0.72 : x, y] as P)));
      pintado(c, p, "#e6b93f", R * 0.03, R * 0.03);
      contorno(c, p, W * 0.55, r);
    }
  } else if (g.forma === "boina") {
    forma([[-1.12, 0.5], [-1.3, 0.78], [-1.0, 1.1], [-0.3, 1.26], [0.5, 1.16], [1.02, 0.84], [1.04, 0.54], [0.5, 0.52], [0, 0.56], [-0.5, 0.5]]);
    linea(c, [[-1.0, 0.62], [-0.3, 0.72], [0.6, 0.64]], W * 0.4, hondo);
    linea(c, [[-0.16, 1.24], [-0.13, 1.32], [-0.06, 1.38]], W * 0.9);
  } else if (g.forma === "casco") {
    forma(copa(1.24));
    forma([[-0.17, baja + 0.06], [-0.2, 0.9], [-0.15, 1.3], [0, 1.34], [0.15, 1.3], [0.2, 0.9], [0.17, baja + 0.06]], enLuz(g.color, 0.5), false);
    linea(c, [[-0.94, baja + 0.2], [-0.6, baja + 0.12], [-0.3, baja + 0.1]], W * 0.4, hondo);
    linea(c, [[0.94, baja + 0.2], [0.6, baja + 0.12], [0.3, baja + 0.1]], W * 0.4, hondo);
    if (v !== "frente") forma([[-1.1, baja], [-1.08, baja + 0.1], [0, baja + 0.05], [1.08, baja + 0.1], [1.1, baja], [0, baja - 0.08]], g.color, false);
  } else if (g.forma === "sombrero") {
    // el ala, la copa y la cinta: el ala no gira con la cara, da la vuelta entera
    forma([[-1.62, 0.5], [-1.5, 0.66], [-0.8, 0.74], [0.8, 0.74], [1.5, 0.66], [1.62, 0.5], [1.2, 0.36], [0.5, 0.29], [-0.5, 0.29], [-1.2, 0.36]]);
    forma([[-0.86, 0.6], [-0.82, 1.0], [-0.62, 1.32], [-0.2, 1.3], [0, 1.24], [0.2, 1.3], [0.62, 1.32], [0.82, 1.0], [0.86, 0.6], [0.4, 0.53], [-0.4, 0.53]]);
    const cinta = curva(Hs([[-0.87, 0.6], [-0.87, 0.6], [-0.85, 0.8], [-0.85, 0.8], [0, 0.73], [0.85, 0.8], [0.85, 0.8], [0.87, 0.6], [0.87, 0.6], [0.4, 0.53], [-0.4, 0.53]]));
    c.fillStyle = mezclaColor(hondo, "#5a2418", 0.6);
    camino(c, cinta); c.fill(); contorno(c, cinta, W * 0.5, r);
  } else {
    const picos: P[] = [[-0.8, 0.58], [-0.8, 0.58], [-0.94, 1.28], [-0.94, 1.28], [-0.5, 0.98], [-0.5, 0.98], [0, 1.44], [0, 1.44], [0.5, 0.98], [0.5, 0.98], [0.94, 1.28], [0.94, 1.28], [0.8, 0.58], [0.8, 0.58], [0.4, 0.52], [-0.4, 0.52]];
    forma(picos);
    linea(c, [[-0.8, 0.76], [0, 0.7], [0.8, 0.76]], W * 0.45, hondo);
    for (const [x, y, k] of [[-0.5, 0.66, "#c9364a"], [0, 0.62, "#2f7fc4"], [0.5, 0.66, "#c9364a"]] as const) {
      const p = ovalo(...H(x, y - 0.0), R * 0.075, R * 0.06);
      c.fillStyle = k; camino(c, p); c.fill(); contorno(c, p, W * 0.45, r);
    }
  }
};

/** la barba y el bigote giran con la cara */
const BIGOTE: P[] = [[0, -0.23], [0.2, -0.2], [0.38, -0.3], [0.46, -0.42], [0.26, -0.4], [0, -0.33], [-0.26, -0.4], [-0.46, -0.42], [-0.38, -0.3], [-0.2, -0.2]];
const barbaDe = (c: C, a: Aspecto, r: () => number) => {
  if (a.barba) {
    // la mandíbula entera, con el hueco de la boca
    const fuera = curva(Hs([[-1.06, 0.12], [-0.86, 0.04], [-0.76, -0.22], [-0.5, -0.26], [-0.22, -0.2], [0, -0.23], [0.22, -0.2], [0.5, -0.26], [0.76, -0.22], [0.86, 0.04], [1.06, 0.12], [1.12, -0.5], [0.8, -1.02], [0.3, -1.2], [-0.3, -1.2], [-0.8, -1.02], [-1.12, -0.5]]));
    pintado(c, fuera, a.barba, R * 0.12, R * 0.14, false);
    const hebra = mezclaColor(enSombra(a.barba), TINTA, 0.3);
    for (const [x, y] of [[-0.74, -0.44], [-0.5, -0.74], [-0.2, -0.88], [0.16, -0.86], [0.48, -0.72], [0.74, -0.42]] as P[]) linea(c, [[x, y], [x * 0.96, y - 0.07], [x * 0.88, y - 0.13]], W * 0.42, hebra);
    pincel(c, curva(Hs([[-0.98, 0.1], [-0.86, 0.04], [-0.76, -0.22], [-0.5, -0.26], [-0.22, -0.2], [0, -0.23], [0.22, -0.2], [0.5, -0.26], [0.76, -0.22], [0.86, 0.04], [0.98, 0.1]]), false), W * 0.5, TINTA, 0.3);
    // la boca respira: un óvalo de piel
    const h = ovalo(...H(0, -0.46), R * 0.3, R * 0.155, 2.2);
    c.fillStyle = pielDe(a); camino(c, h); c.fill();
    pincel(c, h.slice(4, 57), W * 0.4, hebra, 0.2);
  }
  const b = a.bigote ?? a.barba;
  if (b) {
    const p = curva(Hs(BIGOTE));
    pintado(c, p, b, R * 0.03, R * 0.05, false);
    contorno(c, p, W * 0.5, r);
  }
};

/* ───────────── cara (va en una capa aparte: se desliza cuando el personaje gira) ───────────── */

export const CARA = { w: 1024, h: 768 };
const F = (x: number, y: number): P => [CARA.w / 2 + x * CAB.R, CARA.h / 2 - y * CAB.R];
const Fs = (p: P[]): P[] => p.map(([x, y]) => F(x, y));
/** la boca queda aquí: también de ella nace la barba (el hueco de `barbaDe`) */
const BOCA_Y = -0.46;
/** cada gesto: cuánto se abre el ojo (y su párpado, inclinado hacia fuera), la ceja (dentro, medio, fuera) y la pupila */
const GESTOS: Record<GestoCara, { abre: number; parpado: number; cejas: [number, number, number]; pupila: number }> = {
  normal: { abre: 0.94, parpado: 0, cejas: [0.43, 0.49, 0.42], pupila: 1 },
  feliz: { abre: 0, parpado: 0, cejas: [0.47, 0.56, 0.47], pupila: 1 },
  sorpresa: { abre: 1.2, parpado: 0, cejas: [0.6, 0.68, 0.58], pupila: 0.82 },
  guino: { abre: 1, parpado: 0, cejas: [0.46, 0.54, 0.46], pupila: 1 },
  parpadeo: { abre: 0, parpado: 0, cejas: [0.42, 0.48, 0.41], pupila: 1 },
  concentrado: { abre: 0.76, parpado: 0.1, cejas: [0.29, 0.39, 0.42], pupila: 0.95 },
  dormido: { abre: 0, parpado: 0, cejas: [0.42, 0.47, 0.38], pupila: 1 },
  triste: { abre: 0.88, parpado: -0.3, cejas: [0.54, 0.47, 0.33], pupila: 1.04 },
  enojado: { abre: 0.8, parpado: 0.42, cejas: [0.22, 0.38, 0.5], pupila: 0.92 },
  asustado: { abre: 1.24, parpado: 0, cejas: [0.68, 0.64, 0.5], pupila: 0.6 },
};
const caras = new Map<string, THREE.Texture>();
export const texCara = (nombre: string, a: Aspecto, gesto: GestoCara) => {
  const k = `${nombre}|${gesto}`;
  const ya = caras.get(k);
  if (ya) return ya;
  const tx = lienzo(CARA.w, CARA.h, (c) => {
    const v = azar(semillaDe(nombre) ^ 0x3c3c), r = azar(semillaDe(nombre) ^ 0x9e37);
    const ojoY = 0.06 + v() * 0.04, sep = 0.31 + v() * 0.04, tam = 0.95 + v() * 0.14, gorda = 0.9 + v() * 0.35;
    const piel = pielDe(a), hondo = enSombra(piel, 1.9), G = GESTOS[gesto];
    const pelo = a.pelo?.color ?? a.barba ?? a.bigote ?? "#3a2a22";
    // sobre piel oscura, una ceja oscura se pierde; una cana, se aclara
    const ceja = luzDe(pelo) > 0.6 ? mezclaColor(pelo, "#6d6358", 0.35) : mezclaColor(pelo, TINTA, 0.55);
    const l1 = (p: P[], w: number, color = TINTA, puntas = 0.25) => pincel(c, curva(Fs(p), false, 12), w, color, puntas);
    // mofletes
    c.globalAlpha = a.barba ? 0 : gesto === "feliz" || gesto === "guino" ? 0.34 : 0.2;
    c.fillStyle = mezclaColor(piel, "#e2483c", 0.62);
    for (const l of [-1, 1]) { c.beginPath(); c.ellipse(...F(l * 0.6, -0.22), R * 0.14, R * 0.085, 0, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    if (a.edad === "mayor" && !a.bigote && !a.barba) for (const l of [-1, 1]) {
      l1([[l * 0.2, -0.24], [l * 0.36, -0.34], [l * 0.42, -0.48]], W * 0.4, hondo);
      l1([[l * (sep - 0.12), ojoY - 0.2], [l * sep, ojoY - 0.24], [l * (sep + 0.13), ojoY - 0.19]], W * 0.36, hondo);
      l1([[l * (sep + 0.22), ojoY + 0.02], [l * (sep + 0.31), ojoY + 0.05]], W * 0.36, hondo);
      l1([[l * (sep + 0.21), ojoY - 0.04], [l * (sep + 0.3), ojoY - 0.07]], W * 0.36, hondo);
    }
    // ojos
    for (const l of [-1, 1]) {
      const x = l * sep, rx = 0.122 * tam, ry = 0.148 * tam * (G.abre || 1);
      const cerrado = !G.abre || (gesto === "guino" && l > 0);
      if (cerrado) {
        if (gesto === "feliz" || gesto === "guino") l1([[x - 0.14, ojoY - 0.05], [x - 0.07, ojoY + 0.05], [x, ojoY + 0.085], [x + 0.07, ojoY + 0.05], [x + 0.14, ojoY - 0.05]], W * 1.05);
        else l1([[x - 0.14, ojoY + 0.0], [x - 0.07, ojoY - 0.07], [x, ojoY - 0.09], [x + 0.07, ojoY - 0.07], [x + 0.14, ojoY + 0.0]], W * 0.95);
        if (a.labios && gesto !== "feliz") l1([[x + l * 0.12, ojoY - 0.03], [x + l * 0.2, ojoY - 0.08]], W * 0.6);
        continue;
      }
      const ojo = ovalo(...F(x, ojoY), rx * R, ry * R, 2.15);
      // el párpado corta el ojo por arriba: caído hacia fuera entristece, hacia dentro enfada
      const alto = (u: number) => (G.parpado ? ry * (G.parpado > 0 ? 0.52 + G.parpado * u * l * 1.5 : 0.5 + G.parpado * u * l * 1.5) : 9);
      recorta(c, ojo, () => {
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, CARA.w, CARA.h);
        c.fillStyle = "#cfc6d6";
        camino(c, ovalo(...F(x, ojoY + ry * 1.5), rx * R * 1.3, ry * R * 0.86)); c.fill();
        const px = x - l * 0.016, py = ojoY - (gesto === "asustado" ? 0 : 0.006), pr = 0.084 * tam * G.pupila;
        c.fillStyle = "#241511";
        camino(c, ovalo(...F(px, py), pr * R, pr * R * 1.18)); c.fill();
        c.fillStyle = "#5a3a2a";
        camino(c, curva(Fs([[px - pr * 0.62, py - pr * 0.45], [px, py - pr * 0.98], [px + pr * 0.62, py - pr * 0.45], [px, py - pr * 0.66]]))); c.fill();
        c.fillStyle = "#ffffff";
        camino(c, ovalo(...F(px - 0.026, py + 0.04), R * 0.026, R * 0.03)); c.fill();
        if (G.parpado) {
          c.fillStyle = enSombra(piel, 0.7);
          camino(c, Fs([[x - 0.2, ojoY + alto(-1)], [x + 0.2, ojoY + alto(1)], [x + 0.2, ojoY + 0.4], [x - 0.2, ojoY + 0.4]])); c.fill();
        }
      });
      contorno(c, ojo, W * 0.42, r);
      if (G.parpado) l1([[x - rx * 1.05, ojoY + alto(-1)], [x, ojoY + alto(0)], [x + rx * 1.05, ojoY + alto(1)]], W * 0.95, TINTA, 0.6);
      else l1([[x - rx * 1.04, ojoY + ry * 0.36], [x - rx * 0.6, ojoY + ry * 0.86], [x, ojoY + ry * 1.04], [x + rx * 0.6, ojoY + ry * 0.86], [x + rx * 1.04, ojoY + ry * 0.36]], W * 0.92);
      if (a.labios) { l1([[x + l * rx * 0.86, ojoY + ry * 0.62], [x + l * (rx + 0.075), ojoY + ry * 0.95]], W * 0.62); l1([[x + l * rx, ojoY + ry * 0.3], [x + l * (rx + 0.085), ojoY + ry * 0.44]], W * 0.56); }
    }
    // cejas: gruesas por dentro y finas por fuera
    for (const l of [-1, 1]) {
      const [d, m, f] = G.cejas, dy = ojoY - 0.08;
      const p = curva(Fs([[l * (sep - 0.15), d + dy], [l * (sep + 0.03), m + dy], [l * (sep + 0.19), f + dy]]), false, 12);
      const [x, y] = p[0];
      pincel(c, p, W * 1.15 * gorda * (a.labios ? 0.72 : 1), ceja, 0.3);
      c.beginPath(); c.arc(x, y, W * 0.36 * gorda * (a.labios ? 0.7 : 1), 0, 7); c.fill();
    }
    if (gesto === "enojado" || gesto === "concentrado") for (const l of [-1, 1]) l1([[l * 0.055, ojoY + 0.2], [l * 0.05, ojoY + 0.3]], W * 0.4, hondo);
    // gafas: el cristal apenas aclara
    if (a.gafas) {
      for (const l of [-1, 1]) {
        const o = ovalo(...F(l * (sep + 0.005), ojoY), R * 0.235, R * 0.225, 2.5);
        c.fillStyle = "rgba(255,255,255,0.16)"; camino(c, o); c.fill();
        c.strokeStyle = a.gafas; c.lineWidth = W * 0.68; camino(c, o); c.stroke();
        l1([[l * (sep + 0.24), ojoY + 0.05], [l * 1.0, ojoY + 0.09]], W * 0.6, a.gafas, 1);
      }
      l1([[-(sep - 0.23), ojoY + 0.05], [0, ojoY + 0.09], [sep - 0.23, ojoY + 0.05]], W * 0.6, a.gafas, 1);
    }
    boca(c, a, gesto, (v() - 0.5) * 0.05, r);
  });
  caras.set(k, tx);
  return tx;
};
const boca = (c: C, a: Aspecto, gesto: GestoCara, dx: number, r: () => number) => {
  const y = BOCA_Y, B1 = (p: P[]) => Fs(p.map(([px, py]) => [px * (a.barba ? 0.86 : 1) + dx, y + py] as P));
  const l1 = (p: P[], w = W * 0.95, color = TINTA) => pincel(c, curva(B1(p), false, 12), w, color, 0.35);
  const abierta = (p: P[], dientes: number, lengua: number) => {
    const pts = curva(B1(p));
    recorta(c, pts, () => {
      c.fillStyle = "#4a1420"; c.fillRect(0, 0, CARA.w, CARA.h);
      const ys = pts.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (lengua) { c.fillStyle = "#e0626c"; camino(c, ovalo(F(dx, 0)[0], y1 + (y1 - y0) * 0.08, R * 0.17, (y1 - y0) * lengua)); c.fill(); }
      if (dientes) { c.fillStyle = "#ffffff"; c.fillRect(0, y0, CARA.w, (y1 - y0) * dientes); }
    });
    contorno(c, pts, W * (a.labios ? 0.8 : 0.58), r);
  };
  if (a.labios) {
    // los labios van debajo de la línea de la boca
    c.fillStyle = a.labios;
    const ancho = gesto === "feliz" ? 0 : gesto === "sorpresa" || gesto === "asustado" ? 0.15 : 0.17;
    if (ancho) {
      const alto = gesto === "sorpresa" ? 0.17 : gesto === "asustado" ? 0 : 0.062;
      const cy = gesto === "normal" || gesto === "parpadeo" || gesto === "guino" ? -0.035 : gesto === "triste" || gesto === "enojado" ? 0.02 : 0;
      if (alto) { camino(c, ovalo(...F(dx, y + cy), R * ancho, R * alto)); c.fill(); }
    }
  }
  if (gesto === "feliz") abierta([[-0.33, 0.1], [-0.33, 0.1], [0, 0.055], [0.33, 0.1], [0.33, 0.1], [0.25, -0.1], [0, -0.2], [-0.25, -0.1]], 0.3, 0.42);
  else if (gesto === "sorpresa") abierta([[0, 0.12], [0.1, 0.04], [0.1, -0.09], [0, -0.16], [-0.1, -0.09], [-0.1, 0.04]], 0, 0.34);
  else if (gesto === "asustado") abierta([[-0.24, 0.02], [-0.12, 0.09], [0.12, 0.09], [0.24, 0.02], [0.2, -0.1], [0.06, -0.07], [-0.06, -0.12], [-0.2, -0.1]], 0.44, 0);
  else if (gesto === "guino") l1([[-0.17, 0.02], [0.02, -0.075], [0.2, 0.0], [0.27, 0.09]]);
  else if (gesto === "concentrado") l1([[-0.13, -0.01], [0.02, 0.01], [0.15, -0.015]]);
  else if (gesto === "dormido") l1([[-0.09, 0.0], [0, -0.03], [0.09, 0.0]], W * 0.8);
  else if (gesto === "triste") { l1([[-0.17, -0.075], [-0.08, 0.0], [0, 0.02], [0.08, 0.0], [0.17, -0.075]]); if (!a.barba) l1([[-0.05, -0.12], [0, -0.105], [0.05, -0.12]], W * 0.4, enSombra(pielDe(a), 1.9)); }
  else if (gesto === "enojado") abierta([[-0.2, -0.07], [-0.12, 0.05], [0, 0.075], [0.12, 0.05], [0.2, -0.07], [0.1, -0.055], [-0.1, -0.055]], 0.95, 0);
  else l1([[-0.19, 0.035], [-0.1, -0.035], [0, -0.055], [0.1, -0.035], [0.19, 0.035]]);
};

/* ───────────── cuerpo (la ropa, vista de frente) ───────────── */

/** el lienzo del cuerpo: px por unidad del mundo y qué parte del torso cubre (y desde la cadera) */
export const CUE = { w: 900, h: 1000, P: 1150, yArriba: 0.66 };
const B = (x: number, y: number): P => [CUE.w / 2 + x * CUE.P, (CUE.yArriba - y) * CUE.P];
/** la cadera y lo ancho del pantalón (personaje.tsx pone ahí las piernas, y la ropa las junta) */
export const ANCHO_CADERA = 0.085, CADERA_GORDO = 1.4, CADERA_FLACO = 0.9, R_PANTALON = 0.055;
/** el color del pantalón, de las medias o de la pierna al aire */
export const pantalonDe = (a: Aspecto) => a.pantalon ?? (a.prenda === "vestido" ? pielDe(a) : a.prenda === "bata" ? "#4b5568" : "#38435c");
export const zapatosDe = (a: Aspecto) => a.zapatos ?? (a.prenda === "vestido" ? enSombra(a.ropa, 1.4) : "#4a3226");
const cuerpos = new Map<string, THREE.Texture>();
export const texCuerpo = (nombre: string, a: Aspecto, vista: Vista = "frente") => {
  const espalda = vista === "espalda", perfil = vista === "perfil";
  const k = `${nombre}|${vista}`;
  const ya = cuerpos.get(k);
  if (ya) return ya;
  const tx = lienzo(CUE.w, CUE.h, (c) => {
    const r = azar(semillaDe(nombre) ^ 0x51ed), Wc = CUE.P * 0.024;
    // cuánto se ensanchan los hombros y la cintura
    const [eh, ec] = a.complexion === "gordo" ? [1.16, 1.5] : a.complexion === "flaco" ? [0.86, 0.82] : [1, 1];
    /** un punto del cuerpo: arriba manda el hombro y abajo la cintura */
    const Q = (x: number, y: number): P => { const u = Math.min(1, Math.max(0, (y - 0.1) / 0.36)); return B(x * (ec + (eh - ec) * u), y); };
    const Qs = (p: P[]) => p.map(([x, y]) => Q(x, y));
    const dos = (p: P[]): P[] => [...p, ...espejo(p).reverse()];
    const forma = (p: P[], color: string, gr = 1, corre = 0.032, brillo = true) => {
      const pts = curva(Qs(p));
      pintado(c, pts, color, CUE.P * corre, CUE.P * corre * 0.7, brillo);
      contorno(c, pts, Wc * gr, r);
      return pts;
    };
    const costura = mezclaColor(enSombra(a.ropa, 1.9), TINTA, luzDe(a.ropa) < 0.2 ? 0 : 0.35);
    const raya = (p: P[], w = 0.5, color = costura) => pincel(c, curva(Qs(p), false, 10), Wc * w, color, 0.3);
    const boton = (x: number, y: number, color: string) => { const p = ovalo(...Q(x, y), CUE.P * 0.0125, CUE.P * 0.0125); c.fillStyle = color; camino(c, p); c.fill(); contorno(c, p, Wc * 0.26, r); };
    const bolsillo = (x: number, y: number, w: number, h: number) => raya([[x - w, y], [x - w, y], [x - w * 0.95, y - h * 0.8], [x, y - h], [x + w * 0.95, y - h * 0.8], [x + w, y], [x + w, y], [x - w, y]], 0.42);
    const vestido = a.prenda === "vestido";
    /** de perfil mira a la derecha: el pecho a un lado, la espalda recta al otro, y lo de delante junto al borde */
    function dePerfil() {
      const panza = a.complexion === "gordo" ? 0.05 : 0, bajo = a.prenda === "bata" ? -0.14 : -0.025;
      if (vestido) forma([[-0.09, 0.26], [0.1, 0.26], [0.15, 0.1], [0.205, -0.17], [0.205, -0.17], [0, -0.2], [-0.215, -0.17], [-0.215, -0.17], [-0.15, 0.08]], a.ropa, 1, 0.045);
      const pecho: P[] = [[0.06, 0.567], [0.105, 0.5], [0.13, 0.4], [0.122 + panza * 0.6, 0.28]];
      const torso = forma(
        vestido
          ? [[-0.055, 0.567], ...pecho, [0.105, 0.22], [-0.1, 0.22], [-0.118, 0.36], [-0.105, 0.5]]
          : [[-0.055, 0.567], ...pecho, [0.118 + panza, 0.14], [0.122 + panza * 0.7, bajo], [0.122 + panza * 0.7, bajo], [0, bajo - 0.012], [-0.122, bajo], [-0.122, bajo], [-0.112, 0.2], [-0.122, 0.38], [-0.105, 0.5]],
        a.ropa,
        0.9,
      );
      recorta(c, torso, () => {
        const borde = (d: number, y0: number, y1: number): P[] => [[0.112 + panza * 0.5 - d, y0], [0.126 + panza * 0.8 - d, (y0 + y1) / 2], [0.124 + panza * 0.7 - d, y1]];
        if (a.prenda === "jersey") { raya([[-0.2, 0.3], [0, 0.29], [0.2, 0.3]], 2.6, enLuz(a.ropa, 1.1)); raya([[-0.2, 0.245], [0, 0.235], [0.2, 0.245]], 1, enLuz(a.ropa, 1.1)); }
        if (a.prenda === "jersey" || a.prenda === "sudadera") raya([[-0.2, 0.05], [0, 0.04], [0.2, 0.05]], 0.5);
        if (a.prenda === "chaqueta" && !a.corbata) raya([[-0.2, 0.15], [0, 0.14], [0.2, 0.15]], 1.9, enSombra(a.ropa, 1.5));
        if (a.corbata) raya(borde(0.008, 0.52, 0.27), 1.5, a.corbata);
        if (["camisa", "bata", "chaqueta"].includes(a.prenda)) { raya(borde(0.034, 0.5, bajo), 0.5); for (const y of [0.4, 0.28, 0.16, 0.05]) boton(0.104 + panza * 0.75, y, a.prenda === "chaqueta" ? "#e0b64a" : enLuz(a.ropa, 1.6)); }
        if (a.delantal) { const p = Qs([[0.045, 0.4], [0.3, 0.42], [0.3, -0.3], [-0.03, -0.3], [-0.01, 0.2]]); c.fillStyle = a.delantal; camino(c, p); c.fill(); raya([[0.045, 0.4], [-0.01, 0.2], [-0.03, -0.1]], 0.6); }
      });
      if (a.delantal) { raya([[-0.115, 0.215], [0, 0.205], [0.0, 0.205]], 1.6, a.delantal); raya([[0.05, 0.4], [0.03, 0.5], [0.0, 0.56]], 1.4, a.delantal); }
      if (a.delantal && vestido) forma([[0.0, 0.2], [0.112, 0.21], [0.165, 0.06], [0.2, -0.1], [0.12, -0.13], [0.0, -0.12], [-0.02, 0.04]], a.delantal, 0.7, 0.022, false);
      if (vestido) raya([[-0.105, 0.24], [0, 0.23], [0.11, 0.24]], 1.8, enSombra(a.ropa, 1.5));
      if (a.prenda === "sudadera") forma([[-0.11, 0.59], [0.05, 0.585], [0.075, 0.51], [0.0, 0.47], [-0.1, 0.44], [-0.155, 0.5]], a.ropa, 0.7, 0.012);
      else if (["camisa", "bata", "chaqueta"].includes(a.prenda) || a.cuello) forma([[-0.06, 0.6], [0.06, 0.6], [0.1, 0.535], [0.045, 0.505], [-0.01, 0.545], [-0.075, 0.545]], a.cuello ?? (a.corbata && a.prenda === "camisa" ? "#f4f1e8" : a.ropa), 0.6, 0.012, false);
      else raya([[-0.06, 0.55], [0, 0.535], [0.075, 0.545]], 1.4, enSombra(a.ropa, 0.9));
    }
    // la cadera del pantalón asoma por debajo de la prenda
    // (sin línea abajo: sigue en las piernas; solo la entrepierna lleva la suya)
    if (!vestido) {
      const tela = pantalonDe(a), cadera = ANCHO_CADERA * (a.complexion === "gordo" ? CADERA_GORDO : a.complexion === "flaco" ? CADERA_FLACO : 1);
      const x = perfil ? 0.075 : cadera + R_PANTALON, e = Math.max(0.02, cadera - R_PANTALON), y = -0.078;
      const Bs = (p: P[]) => p.map(([px, py]) => B(px, py));
      pintado(c, Bs(dos([[0, 0.1], [x, 0.1], [x, y], [e, y], [e * 0.5, y + 0.02], [0, y + 0.025]])), tela, CUE.P * 0.03, 0, false);
      if (!perfil) pincel(c, curva(Bs([[-e, y - 0.004], [-e * 0.5, y + 0.018], [0, y + 0.024], [e * 0.5, y + 0.018], [e, y - 0.004]]), false), Wc * 0.8, TINTA, 0.8);
      for (const l of [-1, 1]) pincel(c, Bs([[l * x, 0.06], [l * x, 0], [l * x, y]]), Wc * 0.9, TINTA, 1);
    }

    const hombro: P[] = [[0.0, 0.567], [0.085, 0.567], [0.158, 0.547], [0.203, 0.505], [0.196, 0.43], [0.18, 0.34]];
    if (perfil) return dePerfil();
    const talle: P[] = vestido
      ? [...hombro, [0.158, 0.27], [0.155, 0.22]]
      : a.prenda === "bata"
        ? [...hombro, [0.178, 0.22], [0.192, 0.04], [0.212, -0.13], [0.212, -0.13], [0.1, -0.15]]
        : a.prenda === "jersey" || a.prenda === "sudadera"
          ? [...hombro, [0.185, 0.2], [0.196, 0.08], [0.17, 0.0], [0.09, -0.012]]
          : [...hombro, [0.17, 0.2], [0.174, 0.06], [0.174, -0.02], [0.174, -0.02], [0.09, -0.032]];
    if (vestido) {
      const falda = forma(dos([[0, 0.27], [0.15, 0.25], [0.2, 0.12], [0.255, -0.04], [0.29, -0.17], [0.29, -0.17], [0.15, -0.2], [0.0, -0.205]]), a.ropa, 1, 0.045);
      recorta(c, falda, () => { for (const x of [-0.6, -0.2, 0.22, 0.62]) raya([[x * 0.2, 0.16], [x * 0.3, 0.0], [x * 0.4, -0.15]], 0.42); });
    }
    const torso = forma(dos(talle), a.ropa, 0.82);
    const dentro = (f: () => void) => recorta(c, torso, f);
    // la arruga de la axila, en toda prenda
    for (const l of [-1, 1]) raya([[l * 0.17, 0.42], [l * 0.14, 0.385], [l * 0.1, 0.375]], 0.42);

    if (espalda) {
      if (vestido) raya([[-0.165, 0.245], [0, 0.23], [0.165, 0.245]], 0.55);
      else if (a.prenda === "bata") raya([[0, 0.12], [0.004, 0.0], [0, -0.14]], 0.5);
      else if (a.prenda === "jersey" || a.prenda === "sudadera") raya([[-0.2, 0.06], [0, 0.045], [0.2, 0.06]], 0.5);
      if (a.prenda === "sudadera") forma(dos([[0, 0.59], [0.12, 0.575], [0.13, 0.47], [0.07, 0.38], [0, 0.36]]), a.ropa, 0.7);
      else forma(dos([[0, 0.6], [0.095, 0.592], [0.1, 0.545], [0, 0.52]]), a.cuello ?? (a.corbata && a.prenda !== "chaqueta" ? "#f4f1e8" : a.ropa), 0.62, 0.012, false);
      if (a.delantal) { raya([[-0.175, 0.22], [0, 0.205], [0.175, 0.22]], 1.6, a.delantal); forma([[0, 0.215], [-0.07, 0.27], [-0.09, 0.2], [0, 0.205], [0.09, 0.2], [0.07, 0.27]], a.delantal, 0.5, 0.01, false); }
      return;
    }

    /** lo que se ve en el escote de una prenda abierta: la camisa y su corbata */
    const escote = (hasta: number, camisa: string) => {
      const p = curva(Qs([[-0.085, 0.6], [-0.085, 0.6], [0.085, 0.6], [0.085, 0.6], [0.05, 0.44], [0, hasta], [0, hasta], [-0.05, 0.44]]));
      c.fillStyle = camisa; camino(c, p); c.fill();
      if (a.corbata) recorta(c, p, () => corbata());
      contorno(c, p, Wc * 0.4, r);
    };
    const corbata = () => {
      forma(dos([[0, 0.53], [0.03, 0.52], [0.022, 0.475], [0.046, 0.25], [0.046, 0.25], [0, 0.19], [0, 0.19]]), a.corbata!, 0.5, 0.012);
      forma([[-0.032, 0.56], [0.032, 0.56], [0.02, 0.495], [-0.02, 0.495]], a.corbata!, 0.45, 0.008, false);
    };
    const solapas = (hasta: number, ancho: number) => {
      for (const l of [-1, 1]) forma([[l * 0.06, 0.6], [l * 0.06, 0.6], [l * (ancho + 0.01), 0.56], [l * ancho, 0.44], [l * ancho, 0.44], [l * (ancho - 0.035), 0.425], [l * (ancho - 0.03), 0.38], [l * 0.004, hasta], [l * 0.004, hasta], [l * 0.045, 0.45]], a.ropa, 0.55, 0.012, false);
    };
    const picosCuello = (color: string) => { for (const l of [-1, 1]) forma([[l * 0.004, 0.565], [l * 0.004, 0.565], [l * 0.075, 0.61], [l * 0.12, 0.575], [l * 0.075, 0.475], [l * 0.075, 0.475]], color, 0.55, 0.01, false); };

    if (a.prenda === "bata") {
      escote(0.26, "#dfe8f2");
      solapas(0.25, 0.125);
      raya([[0, 0.25], [0.006, 0.08], [0, -0.14]], 0.6);
      bolsillo(-0.115, 0.09, 0.05, 0.12); bolsillo(0.115, 0.09, 0.05, 0.12); bolsillo(0.115, 0.37, 0.036, 0.08);
      c.fillStyle = "#2f6fd6"; c.fillRect(...Q(0.108, 0.41), 0.013 * CUE.P, 0.045 * CUE.P);
      boton(0.02, 0.18, "#cfd6de"); boton(0.02, 0.07, "#cfd6de");
    }
    if (a.prenda === "chaqueta") {
      if (a.corbata) {
        escote(0.24, "#f4f1e8");
        solapas(0.23, 0.13);
        raya([[0, 0.23], [0.006, 0.1], [0.0, -0.03]], 0.6);
        boton(0.022, 0.17, enSombra(a.ropa, 1.6)); boton(0.022, 0.08, enSombra(a.ropa, 1.6));
        bolsillo(0.12, 0.09, 0.042, 0.035); bolsillo(-0.12, 0.09, 0.042, 0.035);
        raya([[0.085, 0.36], [0.15, 0.37]], 0.5);
      } else {
        raya([[0, 0.56], [0.006, 0.28], [0, -0.03]], 0.6);
        for (const y of [0.44, 0.34, 0.24, 0.14, 0.04]) boton(0.024, y, "#e0b64a");
        bolsillo(-0.105, 0.38, 0.045, 0.09); bolsillo(0.115, 0.38, 0.045, 0.09);
        dentro(() => raya([[-0.22, 0.155], [0, 0.14], [0.22, 0.155]], 1.9, enSombra(a.ropa, 1.5)));
        picosCuello(a.ropa);
      }
    }
    if (a.prenda === "camisa") {
      if (a.corbata) corbata();
      else { raya([[0, 0.5], [0.006, 0.25], [0, -0.025]], 0.5); for (const y of [0.4, 0.29, 0.18, 0.07]) boton(0.02, y, enLuz(a.ropa, 1.6)); }
      bolsillo(0.11, 0.38, 0.042, 0.09);
      if (!a.corbata) { const p = curva(Qs([[-0.05, 0.6], [-0.05, 0.6], [0.05, 0.6], [0.05, 0.6], [0, 0.49], [0, 0.49]])); c.fillStyle = enSombra(pielDe(a), 0.8); camino(c, p); c.fill(); }
      picosCuello(a.corbata ? "#f4f1e8" : enLuz(a.ropa, 0.35));
      dentro(() => raya([[-0.19, -0.018], [0, -0.03], [0.19, -0.018]], 0.4));
    }
    if (a.prenda === "camiseta" || a.prenda === "jersey") {
      const p = curva(Qs([[-0.085, 0.6], [-0.085, 0.6], [0.085, 0.6], [0.085, 0.6], [0.06, 0.52], [0, 0.495], [-0.06, 0.52]]));
      c.fillStyle = enSombra(pielDe(a), 0.8); camino(c, p); c.fill();
      raya([[-0.095, 0.585], [-0.066, 0.515], [0, 0.484], [0.066, 0.515], [0.095, 0.585]], 1.5, a.cuello ?? enSombra(a.ropa, 0.9));
      raya([[-0.105, 0.58], [-0.075, 0.502], [0, 0.467], [0.075, 0.502], [0.105, 0.58]], 0.45);
      if (a.prenda === "jersey") dentro(() => {
        raya([[-0.24, 0.31], [0, 0.29], [0.24, 0.31]], 2.6, enLuz(a.ropa, 1.1));
        raya([[-0.24, 0.255], [0, 0.235], [0.24, 0.255]], 1.0, enLuz(a.ropa, 1.1));
        raya([[-0.22, 0.055], [0, 0.04], [0.22, 0.055]], 0.5);
        for (let x = -0.18; x < 0.19; x += 0.036) raya([[x, 0.04], [x * 0.98, 0.0]], 0.34);
      });
    }
    if (a.prenda === "sudadera") {
      forma(dos([[0, 0.5], [0.075, 0.535], [0.135, 0.585], [0.125, 0.51], [0.06, 0.445], [0, 0.42]]), a.ropa, 0.65, 0.012);
      for (const l of [-1, 1]) { raya([[l * 0.035, 0.45], [l * 0.04, 0.38], [l * 0.036, 0.33]], 0.7, "#f4f1e8"); }
      raya([[-0.13, 0.06], [-0.12, 0.14], [-0.075, 0.2], [0.075, 0.2], [0.12, 0.14], [0.13, 0.06]], 0.5);
      dentro(() => raya([[-0.22, 0.052], [0, 0.038], [0.22, 0.052]], 0.5));
    }
    if (vestido) {
      const cinta = mezclaColor(enSombra(a.ropa, 1.5), a.cuello ?? "#2c1a3a", 0.1);
      raya([[-0.168, 0.245], [0, 0.228], [0.168, 0.245]], 1.8, cinta);
      if (a.cuello) for (const l of [-1, 1]) forma([[l * 0.002, 0.55], [l * 0.06, 0.6], [l * 0.13, 0.57], [l * 0.125, 0.5], [l * 0.06, 0.475], [l * 0.01, 0.51]], a.cuello, 0.55, 0.01, false);
      else {
        const p = curva(Qs([[-0.09, 0.6], [-0.09, 0.6], [0.09, 0.6], [0.09, 0.6], [0.06, 0.51], [0, 0.48], [-0.06, 0.51]]));
        c.fillStyle = enSombra(pielDe(a), 0.8); camino(c, p); c.fill(); contorno(c, p, Wc * 0.45, r);
      }
    }
    if (a.delantal) {
      const bajo = vestido ? -0.13 : -0.07;
      for (const l of [-1, 1]) raya([[l * 0.09, 0.4], [l * 0.1, 0.5], [l * 0.085, 0.565]], 1.5, a.delantal);
      raya([[-0.175, 0.215], [0, 0.2], [0.175, 0.215]], 1.6, a.delantal);
      forma(dos([[0, 0.41], [0.095, 0.415], [0.095, 0.415], [0.11, 0.26], [0.15, 0.2], [0.185, bajo + 0.05], [0.12, bajo - 0.02], [0, bajo - 0.035]]), a.delantal, 0.7, 0.022, false);
      raya([[-0.075, 0.08], [-0.075, 0.08], [-0.07, 0.0], [0, -0.025], [0.07, 0.0], [0.075, 0.08], [0.075, 0.08], [-0.075, 0.08]], 0.42, enSombra(a.delantal, 1.8));
    }
  });
  cuerpos.set(k, tx);
  return tx;
};

/* ───────────── materiales «de cartulina» ─────────────
 * Pintan las capas sin luz (el dibujo ya trae su sombra). En la pasada de líneas de dibujo.ts escriben
 * la normal con alfa 0: así el trazo del 3D no pinta encima del dibujo (ya tiene su propio contorno). */

/** todos los materiales de cartulina (dibujo.ts los pone en «modo pasada de líneas» un momento) */
export const CARTONES = new Set<THREE.ShaderMaterial>();

const VERT_CARTON = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const SOBRE = /* glsl */ `vec4 sobre(vec4 a, vec4 b){ float o = b.a + a.a * (1. - b.a); return vec4(o > 0. ? (b.rgb * b.a + a.rgb * a.a * (1. - b.a)) / o : vec3(0.), o); }`;
const FIN = /* glsl */ `
  if (prepaso > .5) { if (c.a < .5) discard; gl_FragColor = vec4(.5, .5, 1., 0.); return; }
  if (c.a < .02) discard;
  gl_FragColor = vec4(pow(c.rgb, vec3(1.25)) * brillo, c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const comun = () => ({ prepaso: { value: 0 }, brillo: { value: 1.12 } });
const crear = (uniforms: Record<string, THREE.IUniform>, frag: string, transparente = true, vert = VERT_CARTON) => {
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: vert, fragmentShader: frag, transparent: transparente, depthWrite: true, side: transparente ? THREE.DoubleSide : THREE.FrontSide, forceSinglePass: true });
  m.allowOverride = false;
  CARTONES.add(m);
  return m;
};

/** una cartulina con su propio dibujo (dibujoAnimal.ts) */
export const crearCarton = (uniforms: Record<string, THREE.IUniform>, frag: string, vert: string) => crear({ ...comun(), ...uniforms }, frag, true, vert);

/** la cabeza: fondo + oreja de allá + piel + barba + cara + nariz + oreja de acá + pelo o gorro + visera. La cara se desliza y se
 *  estrecha al girar; de perfil (`perfil`: hacia qué lado mira, o 0) entra su propio dibujo y se esconde el ojo de allá */
export const materialCabeza = () =>
  crear(
    {
      ...comun(), tFondo: { value: null }, tPiel: { value: null }, tBarba: { value: null }, tEncima: { value: null }, tVisera: { value: null }, tCara: { value: null }, tOreja: { value: null }, tNariz: { value: null },
      off: { value: new THREE.Vector2() }, sx: { value: 1 }, frente: { value: 1 }, perfil: { value: 0 }, gira: { value: new THREE.Vector2(0, 1) }, conOreja: { value: 1 },
    },
    /* glsl */ `
    uniform sampler2D tFondo; uniform sampler2D tPiel; uniform sampler2D tBarba; uniform sampler2D tEncima; uniform sampler2D tVisera; uniform sampler2D tCara; uniform sampler2D tOreja; uniform sampler2D tNariz;
    uniform vec2 off; uniform vec2 gira; uniform float sx; uniform float frente; uniform float perfil; uniform float conOreja; uniform float prepaso; uniform float brillo;
    varying vec2 vUv;
    ${SOBRE}
    vec4 dentro(sampler2D t, vec2 uv){ return (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) ? vec4(0.) : texture2D(t, uv); }
    vec4 deCabeza(sampler2D t, vec2 q){ return dentro(t, vec2((${CAB.cx}. + q.x * ${CAB.R}.) / ${CAB.lado}., 1. - (${CAB.cy}. - q.y * ${CAB.R}.) / ${CAB.lado}.)); }
    // la oreja de un lado: x según lo que gira (de perfil, casi quieta: que no llegue al ojo), y más estrecha de frente
    vec4 oreja(vec2 q, float lado){
      float x = lado * gira.y * mix(.97, .3, step(.5, abs(perfil))) - gira.x * .06, ancha = .55 + .45 * abs(gira.x);
      vec2 o = (q - vec2(x, -.03 + off.y * .5)) * vec2(-sign(abs(gira.x) > .25 ? gira.x : -lado) / ancha, 1.);
      return dentro(tOreja, o * ${CAB.R}. / 256. + .5) * conOreja;
    }
    void main(){
      vec2 P = vec2(vUv.x, 1. - vUv.y) * ${CAB.lado}.;
      vec2 q = vec2(P.x - ${CAB.cx}., ${CAB.cy}. - P.y) / ${CAB.R}.;
      vec2 qv = perfil < -.5 ? vec2(-q.x, q.y) : q;
      vec4 c = deCabeza(tFondo, qv);
      vec4 piel = deCabeza(tPiel, qv);
      float deLado = step(.5, abs(perfil));
      // la de detrás asoma por el borde; la de delante va sobre la cabeza
      if (deLado < .5) { if (gira.x <= .02) c = sobre(c, oreja(q, -1.)); if (gira.x >= -.02) c = sobre(c, oreja(q, 1.)); }
      c = sobre(c, piel);
      if (frente > .5) {
        // sobre la piel, y sin pisar su línea de tinta
        float dentroPiel = smoothstep(.6, .95, piel.a) * smoothstep(.012, .035, max(piel.r, max(piel.g, piel.b)));
        vec2 bq = vec2((q.x - off.x * mix(.7, .92, deLado)) / mix(1., sx, .8), q.y - off.y * .7);
        vec4 barba = deCabeza(tBarba, bq); barba.a *= dentroPiel; c = sobre(c, barba);
        vec2 f = (q - off) / vec2(sx, 1.);
        vec4 cara = dentro(tCara, vec2((${CARA.w / 2}. + f.x * ${CAB.R}.) / ${CARA.w}., 1. - (${CARA.h / 2}. - f.y * ${CAB.R}.) / ${CARA.h}.));
        // de perfil no se ve lo de allá: la cara se corta por su mitad
        cara.a *= dentroPiel * mix(1., smoothstep(.05, .02, f.x * perfil), deLado); c = sobre(c, cara);
        // la nariz sobresale: gira más que la cara. De perfil ya va en el contorno de la piel
        float s = off.x < 0. ? -1. : 1.;
        vec2 n = (q - vec2(off.x + s * pow(abs(gira.x), 3.) * .2, -.14 + off.y * 1.15)) * vec2(s, 1.);
        if (deLado < .5) c = sobre(c, dentro(tNariz, n * ${CAB.R}. / 256. + .5));
      }
      // la oreja de acá, por delante de la barba y del moflete
      if (gira.x > .02) c = sobre(c, oreja(q, -1.));
      if (gira.x < -.02) c = sobre(c, oreja(q, 1.));
      c = sobre(c, deCabeza(tEncima, qv));
      if (frente > .5) c = sobre(c, deCabeza(tVisera, (q - off * .9) / vec2(sx, 1.)));
      ${FIN}
    }`,
  );

/** la tela, la piel o el cuero de lo que tiene bulto (brazos, piernas, manos, zapatos): dos tonos, con la luz del dibujo */
export const materialTono = (color: string) =>
  crear(
    { ...comun(), color: { value: new THREE.Color(color) }, sombra: { value: new THREE.Color(enSombra(color)) } },
    /* glsl */ `
    uniform vec3 color; uniform vec3 sombra; uniform float prepaso; uniform float brillo;
    varying vec3 vN;
    void main(){
      float luz = dot(normalize(vN), vec3(-.46, .5, .66));
      vec4 c = vec4(mix(sombra, color, smoothstep(.2, .26, luz)), 1.);
      ${FIN}
    }`,
    false,
    /* glsl */ `varying vec3 vN; void main(){ vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  );
/** la línea de tinta de esos bultos: la misma malla, hinchada y vista por dentro. Así dos que se tocan se funden en una */
export const materialLinea = (grosor = 0.017) => {
  const m = crear(
    { ...comun(), brillo: { value: 1 }, color: { value: new THREE.Color(0x17110d) }, grosor: { value: grosor } },
    /* glsl */ `
    uniform vec3 color; uniform float prepaso; uniform float brillo;
    void main(){
      vec4 c = vec4(color, 1.);
      ${FIN}
    }`,
    false,
    /* glsl */ `uniform float grosor;
    void main(){
      vec3 n = normalize(mat3(modelMatrix) * (normal / vec3(dot(modelMatrix[0].xyz, modelMatrix[0].xyz), dot(modelMatrix[1].xyz, modelMatrix[1].xyz), dot(modelMatrix[2].xyz, modelMatrix[2].xyz))));
      vec4 w = modelMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * viewMatrix * vec4(w.xyz + n * grosor, 1.);
    }`,
  );
  m.side = THREE.BackSide;
  return m;
};

/** el cuerpo (la ropa): una sola imagen, de frente o de espaldas */
export const materialCuerpo = () =>
  crear(
    { ...comun(), mapa: { value: null } },
    /* glsl */ `
    uniform sampler2D mapa; uniform float prepaso; uniform float brillo;
    varying vec2 vUv;
    void main(){
      vec4 c = texture2D(mapa, vUv);
      ${FIN}
    }`,
  );
