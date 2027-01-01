/**
 * Las puestas: escenas armadas que explican un dato con un objeto. Un desfile de tanques que la cámara recorre, una causa (de
 * dónde sale y a dónde llega), una mesa con frascos, una casa abierta y un mapa en relieve. Aquí está lo que mide cada una,
 * sus letras y desde dónde se mira; lo dibuja `taller.ts`. Como en `plan.ts`, nada de esto sabe pintar: lo miden las pruebas.
 *
 * Todo se ve en proporción desde cero: `u` es el valor de la fila entre el tope de la tabla (100, si son porcentajes).
 */
import { lerp, lim, sale, suave } from "./cuentas.ts";
import { encuadra, rincones, type Camara, type Recuadro, type V3 } from "./encuadre.ts";

export type Origen = "termica" | "rio" | "viento" | "sol";
export type Cuarto = "sala" | "cocina" | "recamara" | "lavado";
export type Fila = { id: string; nombre: string; dice: string; u: number; origen?: Origen; cuarto?: Cuarto };
export type Pais = { id: string; d: string; c: [number, number]; b: [number, number, number, number] };
export type Puesta = {
  tipo: "desfile" | "causa" | "mesa" | "interior" | "relieve";
  filas: Fila[];
  /** En un desfile, lo que se llena; en una causa, a dónde llega; en la mesa, lo que hay en los frascos. */
  cuerpo?: "tanque" | "foco" | "casa" | "monedas" | "luz";
  /** La casa vista con sus temperaturas. */
  calor?: boolean;
  /** El mapa: sus países, también los que no tienen dato, y el recuadro de los que sí. */
  paises?: Pais[];
  caja?: [number, number, number, number];
};
/** Un renglón levantado en la escena: el centro de su pie, lo más alto y lo más ancho que puede ser. `color` vacío: el de la cifra. */
export type Renglon = { texto: string; x: number; y: number; z: number; ry: number; alto: number; ancho: number; color?: string; fila: number; rx?: number };
/** Cuánto se ve la cifra de la fila `i` con el plano en `foco`, `v` cuadros después de llegar a él: en lo que se recorre, la que
 *  ya quedó atrás se guarda, que si no cruzaría por detrás del titular. */
export const seVe = (q: Puesta, i: number, foco: number, v: number) => (foco >= 0 && (q.tipo === "desfile" ? i < foco : q.tipo === "relieve" && i !== foco) ? 1 - suave(0, 9, v) : 1);
/** La tabla oscura detrás de unas letras: su centro. `pata`: hasta dónde bajan sus postes. */
export type Tabla = { x: number; y: number; z: number; ry: number; w: number; h: number; pata?: number };

const BLANCO = "#ffffff";
/** Sobre un país claro o sobre el mar, lo que se lee es lo oscuro. */
const TINTA = "#14161f";
/** Lo que mide cada puesta, en metros. */
export const DESFILE = { paso: 12.6, r: 2.3, h: 5, pie: 0.5 };
export const CAUSA = { paso: 5.4, z: -9, destino: 3.2, alto: 5.4, w: 4.4, h: 4.6 };
export const MESA = { y: 14, paso: 1.86, r: 0.76, h: 2.15, grueso: 0.045 };
export const CASA = { w: 9.4, l: 4.4, piso: 0.35, alto: 3.05 };
export const CUARTOS: Record<Cuarto, [number, number]> = { sala: [-1, 0], cocina: [1, 0], recamara: [-1, 1], lavado: [1, 1] };
export const RELIEVE = { lado: 36, base: 0.45, sube: 4.6 };

/** El centro del piso de un cuarto. */
export const centroDe = (c: Cuarto): V3 => [(CUARTOS[c][0] * CASA.w) / 4, CASA.piso + CUARTOS[c][1] * CASA.alto, 0];
const enFila = (q: Puesta, i: number, paso: number) => (i - (q.filas.length - 1) / 2) * paso;
/** Del plano del mapa al suelo: el recuadro de los que tienen dato, centrado. */
export function alSuelo(q: Puesta) {
  const [x0, y0, x1, y1] = q.caja as [number, number, number, number];
  const k = RELIEVE.lado / Math.max(x1 - x0, (y1 - y0) * 1.0, 1);
  return { k, pon: ([x, y]: [number, number]): [number, number] => [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k] };
}
const paisDe = (q: Puesta, id: string) => (q.paises ?? []).find((p) => p.id === id) as Pais;
const cima = (f: Fila) => 0.3 + RELIEVE.base + f.u * RELIEVE.sube;

/** Las letras de una puesta con el plano puesto en la fila `foco` (−1, en todas), y las tablas que llevan detrás. */
export function letrasDe(q: Puesta, foco: number): { renglones: Renglon[]; tablas: Tabla[] } {
  const renglones: Renglon[] = [];
  const tablas: Tabla[] = [];
  q.filas.forEach((f, i) => {
    if (q.tipo === "desfile") {
      // En la orilla de enfrente de la tapa: desde abajo, más atrás las taparía.
      const ry = -0.42;
      const [x, y, z] = [i * DESFILE.paso + Math.sin(ry) * DESFILE.r, DESFILE.pie + DESFILE.h + 0.34, Math.cos(ry) * DESFILE.r];
      renglones.push({ texto: f.nombre.toUpperCase(), x, y, z, ry, alto: 0.84, ancho: 5.6, color: BLANCO, fila: i }, { texto: f.dice, x, y: y + 1.04, z, ry, alto: 1.9, ancho: 5.6, fila: i });
    } else if (q.tipo === "causa") {
      // Con el plano en el destino no hay letreros: quedarían a medias detrás de él.
      if (foco === q.filas.length) return;
      // Delante de las chimeneas, que el humo les pase por detrás.
      const [x, z, y] = [enFila(q, i, CAUSA.paso), CAUSA.z + 0.3, CAUSA.h + 0.9];
      tablas.push({ x, y: y + 1, z: z - 0.18, ry: 0, w: CAUSA.paso - 0.5, h: 2.5, pata: 0 });
      renglones.push({ texto: f.dice, x, y: y + 0.75, z, ry: 0, alto: 1.25, ancho: CAUSA.paso - 1.1, fila: i }, { texto: f.nombre.toUpperCase(), x, y: y - 0.02, z, ry: 0, alto: 0.5, ancho: CAUSA.paso - 1, color: BLANCO, fila: i });
    } else if (q.tipo === "mesa") {
      const x = enFila(q, i, MESA.paso);
      renglones.push({ texto: f.dice, x, y: MESA.y + MESA.h + 0.32, z: 0.05, ry: 0, alto: 0.6, ancho: MESA.paso - 0.24, fila: i }, { texto: f.nombre.toUpperCase(), x, y: MESA.y + 0.02, z: MESA.r + 0.42, ry: 0, alto: 0.3, ancho: MESA.paso - 0.22, color: BLANCO, fila: i });
    } else if (q.tipo === "interior") {
      // De cerca, solo el letrero de ese cuarto: los de al lado saldrían cortados.
      if (foco >= 0 && foco !== i) return;
      const [centro, y] = centroDe(f.cuarto ?? "sala");
      // A un lado, que quien vive ahí quede a la vista.
      const x = centro - 0.62;
      const z = CASA.l / 2 - 0.35;
      tablas.push({ x, y: y + 2.38, z: z - 0.16, ry: 0, w: 3, h: 1.04 });
      renglones.push({ texto: f.dice, x, y: y + 2.26, z, ry: 0, alto: 0.54, ancho: 2.8, fila: i }, { texto: f.nombre.toUpperCase(), x, y: y + 1.94, z, ry: 0, alto: 0.25, ancho: 2.75, color: BLANCO, fila: i });
    } else {
      const [x, z] = alSuelo(q).pon(paisDe(q, f.id).c);
      const k = anchoLibre(q, i);
      const suyo = foco === i;
      const ry = suyo ? (despeja(q, i) * 0.8 * Math.PI) / 180 : 0;
      // De un país bajito, el letrero va en un mástil por encima de los vecinos que lo taparían.
      const cerca = q.filas.filter((o) => { const [ox, oz] = alSuelo(q).pon(paisDe(q, o.id).c); return Math.hypot(ox - x, oz - z) < 9; });
      const arriba = Math.max(...cerca.map(cima));
      const y = (suyo ? arriba : cima(f)) + 0.08;
      if (y > cima(f) + 0.6) tablas.push({ x, y: (y + cima(f)) / 2, z: z + 0.1, ry: 0, w: 0.1, h: y - cima(f) });
      if (suyo) renglones.push({ texto: f.nombre.toUpperCase(), x, y, z: z + 0.2, ry, alto: 0.72, ancho: 7, color: BLANCO, fila: i });
      // Una cifra que no se leería, o que taparía un vecino más alto, espera a que se hable de su país.
      const b = paisDe(q, f.id).b;
      const tapada = (b[2] - b[0]) * alSuelo(q).k < 4 && arriba > cima(f) + 0.6;
      if (suyo || (k * 0.5 > 0.9 && !tapada)) renglones.push({ texto: f.dice, x, y: y + (suyo ? 0.95 : 0), z, ry, alto: suyo ? 1.9 : Math.min(2.3, k * 0.5), ancho: suyo ? 7 : k, color: suyo ? undefined : TINTA, fila: i, rx: suyo ? 0 : -0.72 });
    }
  });
  return { renglones, tablas };
}
/** Lo que puede medir de ancho la cifra de un país sin llegar a la del de al lado. */
function anchoLibre(q: Puesta, i: number): number {
  const { pon } = alSuelo(q);
  const cs = q.filas.map((f) => pon(paisDe(q, f.id).c));
  return Math.min(6.4, ...cs.flatMap(([x, z], j) => (j === i || Math.abs(z - cs[i][1]) > 2.6 ? [] : [Math.abs(x - cs[i][0]) * 0.92])));
}

/** Lo que ocupan unas letras, midan lo que midan: su hueco entero. */
const deLetras = (rs: Renglon[]): V3[] => rs.flatMap((r) => rincones([r.x, r.y, r.z], r.ancho, r.alto, 0.3, r.ry));
/** El bulto de una puesta, para despejar el lugar y echar la sombra. */
export function bulto(q: Puesta): V3[] {
  const n = q.filas.length;
  if (q.tipo === "desfile") return rincones([((n - 1) * DESFILE.paso) / 2, 0, 1], (n - 1) * DESFILE.paso + 7, 9, 9);
  if (q.tipo === "causa") return [...rincones([0, 0, CAUSA.z - 1], n * CAUSA.paso, CAUSA.h + 3, 5), ...rincones([0, 0, CAUSA.destino], 4, CAUSA.alto, 4)];
  if (q.tipo === "mesa") return rincones([0, MESA.y - 0.5, 0], 9, 4, 6);
  if (q.tipo === "interior") return rincones([0, 0, 0], CASA.w + 1, 9, CASA.l + 1);
  const { k } = alSuelo(q);
  const [x0, y0, x1, y1] = q.caja as [number, number, number, number];
  return rincones([0, 0, 0], (x1 - x0) * k + 6, RELIEVE.base + 1, (y1 - y0) * k + 6);
}

/** Desde qué lado se ve un país sin que otro más alto se ponga delante. */
function despeja(q: Puesta, i: number): number {
  const lado = i % 2 ? 1 : -1;
  const { k, pon } = alSuelo(q);
  const de = (f: Fila) => { const p = paisDe(q, f.id); return { c: pon(p.c), w: (p.b[2] - p.b[0]) * k }; };
  const yo = de(q.filas[i]);
  const tapa = (az: number) => {
    const [sx, cz] = [Math.sin((az * Math.PI) / 180), Math.cos((az * Math.PI) / 180)];
    return q.filas.reduce((n, f, j) => {
      if (j === i) return n;
      const o = de(f);
      const [dx, dz] = [o.c[0] - yo.c[0], o.c[1] - yo.c[1]];
      const t = dx * sx + dz * cz;
      const l = Math.abs(dx * cz - dz * sx);
      return n + (t > 0 ? Math.max(0, (yo.w + o.w) * 0.45 - l) * Math.max(0, cima(f) - cima(q.filas[i]) - Math.max(0, t - o.w / 2) * 0.5) : 0);
    }, 0);
  };
  return [-12 * lado, 12 * lado, -34 * lado, 34 * lado, -52 * lado, 52 * lado].reduce((m, az) => (tapa(az) < tapa(m) - 0.5 ? az : m));
}
type Mira = { fijos: V3[]; libres: V3[]; az: [number, number]; el?: [number, number]; h?: [number, number]; fov: number; abre?: number; d?: (c: Camara) => number };
/** Qué se encuadra y desde dónde. Con `h`, la cámara va a esa altura; con `el`, mira desde ese ángulo. */
function mira(q: Puesta, foco: number, vertical: boolean, lado: 1 | -1): Mira {
  const { renglones } = letrasDe(q, foco);
  const n = q.filas.length;
  const uno = foco >= 0 && foco < n;
  const fov = vertical ? 46 : 32;
  const de = (k: number) => deLetras(renglones.slice(k * 2, k * 2 + 2));
  if (q.tipo === "desfile") {
    // La fila entera se ve de costado, con los tanques alejándose.
    if (!uno) return { fijos: [...de(0), ...rincones([0, 0, 0], DESFILE.r * 2, DESFILE.pie + DESFILE.h, 1, -0.42), [DESFILE.paso * Math.min(2, n - 1), 4, 0]], libres: [], az: [-50, -44], h: [1.5, 2], fov: vertical ? 56 : 42 };
    const k = foco;
    return { fijos: [...de(k), ...rincones([k * DESFILE.paso, 0, 0], DESFILE.r * 2.1, DESFILE.pie + DESFILE.h, 1, -0.42)], libres: [], az: [-29, -25], h: [1.5, 1.7], fov: vertical ? 50 : 36 };
  }
  if (q.tipo === "causa") {
    const destino = rincones([0, 0.4, CAUSA.destino], 3.3, CAUSA.alto - 0.4, 3);
    if (foco === n) return { fijos: destino, libres: [], az: [-20, -12], h: [1.7, 2], fov };
    if (uno) return { fijos: [...de(foco), ...rincones([enFila(q, foco, CAUSA.paso), 0.6, CAUSA.z], CAUSA.w, 1, 2)], libres: [], az: foco * 2 < n - 1 ? [-44, -38] : [44, 38], h: [1.5, 2.1], fov };
    return { fijos: [...deLetras(renglones), ...rincones([0, 0, CAUSA.destino], 2.4, 1, 1)], libres: [], az: [13 * lado, 5 * lado], h: [7.6, 8.8], fov: vertical ? 54 : 36 };
  }
  if (q.tipo === "mesa") {
    // De una se habla girando hacia su lado: de más cerca no cabría con su nombre y su cifra.
    const giro = foco * 2 < n - 1 ? -1 : 1;
    const cs = q.filas.map((_, i) => i).flatMap((i) => [...de(i), ...rincones([enFila(q, i, MESA.paso), MESA.y, 0], uno ? 1 : MESA.r * 2, MESA.h, MESA.r)]);
    return { fijos: cs, libres: [], az: uno ? [27 * giro, 20 * giro] : [-13 * lado, -3 * lado], el: uno ? [17, 20] : [12, 15], fov: vertical ? 40 : 30, abre: 9, d: (c) => Math.hypot(...[0, 1, 2].map((i) => c.pos[i] - [0, MESA.y + 1, 0.7][i])) };
  }
  if (q.tipo === "interior") {
    if (uno) { const c = centroDe(q.filas[foco].cuarto ?? "sala"); return { fijos: rincones([c[0], c[1], 0.4], CASA.w / 2 - 0.3, CASA.alto - 0.2, 2.6), libres: [], az: [-12 * lado, -5 * lado], el: [3, 4], fov }; }
    return { fijos: rincones([0, 0, 1.6], CASA.w, CASA.piso + CASA.alto * 2 + 0.2, 1), libres: [], az: [17 * lado, 7 * lado], el: [3, 5], fov };
  }
  const { k, pon } = alSuelo(q);
  if (uno) {
    const f = q.filas[foco];
    const p = paisDe(q, f.id);
    const [x, z] = pon(p.c);
    const w = lim((p.b[2] - p.b[0]) * k, 6, 13);
    const suyas = deLetras(renglones.filter((r) => Math.abs(r.x - x) < 0.01 && Math.abs(r.z - z) < 0.3));
    return { fijos: [...suyas, ...rincones([x, 0, z], w, cima(f), w * 0.5)], libres: [], az: [despeja(q, foco) * 1.15, despeja(q, foco) * 0.8], el: [24, 29], fov };
  }
  const [x0, y0, x1, y1] = q.caja as [number, number, number, number];
  return { fijos: deLetras(renglones), libres: rincones([0, 0, 0], (x1 - x0) * k, 0.4, (y1 - y0) * k), az: [9 * lado, 3 * lado], el: [40, 46], fov: vertical ? 42 : 34 };
}

/** La cámara de una puesta, `e` (0 a 1) dentro de su plano. */
export function camaraDe(q: Puesta, foco: number, zona: Recuadro, aspecto: number, vertical: boolean, lado: 1 | -1, u: number): { cam: Camara; foco?: { d: number; abre: number } } {
  const m = mira(q, foco, vertical, lado);
  const e = suave(0, 1, u);
  // Lo que va suelto puede seguir por debajo de los subtítulos: el mar y la punta de un continente no dicen nada.
  const marco = { x0: 0.02, x1: 0.98, y0: zona.y0, y1: 0.9 };
  const pide = (el: number) => encuadra({ fijos: m.fijos, zona, libres: m.libres, marco, az: lerp(...m.az, e), el, fov: m.fov, aspecto, holgura: lerp(1.09, 1.005, sale(u)) });
  let cam = pide(m.el ? lerp(...m.el, e) : 0);
  if (m.h) for (let k = 0; k < 3; k++) cam = pide((Math.asin(lim((lerp(...m.h, e) - cam.mira[1]) / Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])), -0.5, 0.5)) * 180) / Math.PI);
  return { cam, ...(m.abre && m.d ? { foco: { d: m.d(cam), abre: m.abre } } : {}) };
}
/** Lo que tarda, en cuadros, y cómo: arranca y frena sin tirón. */
export const VUELO = 32;
export const planea = (x: number) => { const t = lim(x); return t * t * t * (t * (t * 6 - 15) + 10); };
/** Las que se recorren de corrido: la cámara vuela de una fila a la otra en vez de cortar. */
export const vuela = (q: Puesta) => q.tipo === "desfile" || q.tipo === "relieve";
