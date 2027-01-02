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
/** Desde dónde se mira una fila. En un desfile: `baja`, a sus pies; `nivel`, donde llega lo que se llena; `cara`, con quien
 *  reacciona delante; `dentro`, el casi vacío con alguien parado en el fondo. En una causa: `placa`, con su letrero; `humo`, sus chimeneas;
 *  `cable`, a ras de él. En una mesa: `corcho`, la tapa que cae; `uno`, ese frasco; `cara`, quien lo mira. En un mapa: `uno`,
 *  encima del país; `ras`, desde el mar. */
export type Mirada = "baja" | "nivel" | "cara" | "dentro" | "placa" | "humo" | "cable" | "corcho" | "uno" | "ras";
/** La tabla oscura detrás de unas letras: su centro. `pata`: hasta dónde bajan sus postes. */
export type Tabla = { x: number; y: number; z: number; ry: number; w: number; h: number; pata?: number };

const BLANCO = "#ffffff";
/** Lo que mide cada puesta, en metros. */
export const DESFILE = { paso: 12.6, r: 2.3, h: 5, pie: 0.5 };
export const CAUSA = { paso: 5.4, z: -9, destino: 3.2, alto: 5.4, w: 4.4, h: 4.6 };
export const MESA = { y: 14, paso: 1.9, r: 0.76, h: 2.15, grueso: 0.045 };
export const CASA = { w: 9.4, l: 4.4, piso: 0.35, alto: 3.05 };
export const CUARTOS: Record<Cuarto, [number, number]> = { sala: [-1, 0], cocina: [1, 0], recamara: [-1, 1], lavado: [1, 1] };
export const RELIEVE = { lado: 36, base: 0.45, sube: 4.6 };

/** El centro del piso de un cuarto. */
export const centroDe = (c: Cuarto): V3 => [(CUARTOS[c][0] * CASA.w) / 4, CASA.piso + CUARTOS[c][1] * CASA.alto, 0];
/** Dos frascos se separan más: entre ellos se asoma quien los mira. */
export const pasoMesa = (q: Puesta) => (q.filas.length < 3 ? 3.1 : MESA.paso);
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
export function letrasDe(q: Puesta, foco: number, vista?: string): { renglones: Renglon[]; tablas: Tabla[] } {
  const renglones: Renglon[] = [];
  const tablas: Tabla[] = [];
  q.filas.forEach((f, i) => {
    if (q.tipo === "desfile") {
      // De paso no se lee nada: cada cifra espera a su tanque.
      if (foco !== i) return;
      if (vista === "dentro") {
        // Junto al vidrio, sobre quien está parado dentro.
        const [x, y] = [i * DESFILE.paso, DESFILE.pie + 2.95];
        renglones.push({ texto: f.nombre.toUpperCase(), x, y, z: DESFILE.r + 0.3, ry: 0, alto: 0.46, ancho: 3, color: BLANCO, fila: i }, { texto: f.dice, x, y: y + 0.6, z: DESFILE.r + 0.3, ry: 0, alto: 1.25, ancho: 3, fila: i });
        return;
      }
      if (vista === "nivel") {
        // Junto al vidrio, donde llega lo que se llena.
        const [x, y, z] = [i * DESFILE.paso, DESFILE.pie + f.u * DESFILE.h + 0.45, DESFILE.r + 0.5];
        renglones.push({ texto: f.nombre.toUpperCase(), x, y, z, ry: 0, alto: 0.6, ancho: 3.8, color: BLANCO, fila: i }, { texto: f.dice, x, y: y + 0.76, z, ry: 0, alto: 1.5, ancho: 3.8, fila: i });
        return;
      }
      // En la orilla de enfrente de la tapa: desde abajo, más atrás las taparía.
      const ry = -0.42;
      const [x, y, z] = [i * DESFILE.paso + Math.sin(ry) * DESFILE.r, DESFILE.pie + DESFILE.h + 0.34, Math.cos(ry) * DESFILE.r];
      renglones.push({ texto: f.nombre.toUpperCase(), x, y, z, ry, alto: 0.84, ancho: 5.6, color: BLANCO, fila: i }, { texto: f.dice, x, y: y + 1.04, z, ry, alto: 1.9, ancho: 5.6, fila: i });
    } else if (q.tipo === "causa") {
      // Con el plano en el destino no hay letreros: quedarían a medias detrás de él.
      if (foco === q.filas.length || vista === "humo") return;
      if (foco >= 0 && foco !== i) return;
      // Delante de las chimeneas, que el humo les pase por detrás.
      const [x, z, y] = [enFila(q, i, CAUSA.paso), CAUSA.z + 0.3, CAUSA.h + 0.9];
      tablas.push({ x, y: y + 1, z: z - 0.18, ry: 0, w: CAUSA.paso - 0.5, h: 2.5, pata: 0 });
      renglones.push({ texto: f.dice, x, y: y + 0.75, z, ry: 0, alto: 1.25, ancho: CAUSA.paso - 1.1, fila: i }, { texto: f.nombre.toUpperCase(), x, y: y - 0.02, z, ry: 0, alto: 0.5, ancho: CAUSA.paso - 1, color: BLANCO, fila: i });
    } else if (q.tipo === "mesa") {
      if (vista === "corcho" || (foco >= 0 && foco !== i)) return;
      const x = enFila(q, i, pasoMesa(q));
      renglones.push({ texto: f.dice, x, y: MESA.y + MESA.h + 0.32, z: 0.05, ry: 0, alto: 0.6, ancho: 1.66, fila: i }, { texto: f.nombre.toUpperCase(), x, y: MESA.y + 0.02, z: MESA.r + 0.42, ry: 0, alto: 0.3, ancho: 1.68, color: BLANCO, fila: i });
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
      // Desde lejos no se leería: cada cifra espera a que se hable de su país.
      if (foco !== i) return;
      const [cx, cz] = alSuelo(q).pon(paisDe(q, f.id).c);
      const ry = (despeja(q, i) * 0.8 * Math.PI) / 180;
      const k = talla(q, i);
      const y = cima(f) + 0.06;
      // Hacia la orilla de quien mira: al fondo, un vecino más alto las cortaría.
      const alto = q.filas.map((o) => ({ u: o.u, c: alSuelo(q).pon(paisDe(q, o.id).c) })).filter((o) => o.u > f.u + 0.15 && Math.hypot(o.c[0] - cx, o.c[1] - cz) < 10)[0];
      const huye = alto ? Math.sign(cx - alto.c[0]) * k * 0.35 : 0;
      const [x, z] = [cx + Math.sin(ry) * k * 1.6 + Math.cos(ry) * huye, cz + Math.cos(ry) * k * 1.6 - Math.sin(ry) * huye];
      renglones.push({ texto: f.nombre.toUpperCase(), x, y, z: z + 0.1, ry, alto: 0.36 * k, ancho: 3.4 * k, color: BLANCO, fila: i }, { texto: f.dice, x, y: y + 0.47 * k, z, ry, alto: 0.95 * k, ancho: 3.4 * k, fila: i });
    }
  });
  return { renglones, tablas };
}
/** De qué tamaño van las letras de un país: del suyo, para que de cerca se vean los dos. */
const talla = (q: Puesta, i: number) => { const b = paisDe(q, q.filas[i].id).b; return lim((b[2] - b[0]) * alSuelo(q).k * 0.27, 0.42, 2); };

/** Dónde se asoma quien mira los frascos: entre dos de ellos. */
export const asomado = (q: Puesta): V3 => [q.filas.length % 2 ? pasoMesa(q) / 2 : 0, MESA.y - 1.86, -2.1];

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
  return [-12 * lado, 12 * lado, -34 * lado, 34 * lado, -52 * lado, 52 * lado].reduce((m, az) => (tapa(az) < tapa(m) - 0.05 ? az : m));
}
type Mira = { fijos: V3[]; libres: V3[]; az: [number, number]; el?: [number, number]; h?: [number, number]; fov: number; abre?: number; d?: (c: Camara) => number; /** Lo que avanza la cámara de lado, en metros. */ corre?: [number, number] };
/** Qué se encuadra y desde dónde. Con `h`, la cámara va a esa altura; con `el`, mira desde ese ángulo. */
function mira(q: Puesta, foco: number, vertical: boolean, lado: 1 | -1, vista?: string): Mira {
  const { renglones } = letrasDe(q, foco, vista);
  const n = q.filas.length;
  const uno = foco >= 0 && foco < n;
  const fov = vertical ? 46 : 32;
  const suyas = deLetras(renglones);
  if (q.tipo === "desfile") {
    const x = foco * DESFILE.paso;
    const { r, h, pie } = DESFILE;
    // La fila entera se ve de costado, y la cámara pasa junto a ella hasta el primero.
    if (!uno) return { fijos: rincones([0, 0.3, 0], r * 2, pie + h, 1, -0.42), libres: [], az: [-54, -46], h: [1.6, 2.2], fov: vertical ? 62 : 46, corre: [DESFILE.paso * Math.min(1.15, n - 1), 0] };
    const nivel = pie + q.filas[foco].u * h;
    if (vista === "nivel") return { fijos: [...suyas, ...rincones([x, nivel - 1.5, 0], r * 1.9, 1.5, 1)], libres: [], az: [16 * lado, 6 * lado], el: [13, 7], fov: vertical ? 50 : 36 };
    if (vista === "cara") return { fijos: suyas, libres: [], az: [-38, -30], h: [3, 3.4], fov: vertical ? 50 : 36 };
    if (vista === "dentro") return { fijos: [...suyas, ...rincones([x, pie - 0.1, 0], r * 1.9, h + 0.1, 1)], libres: [], az: [12 * lado, -2 * lado], h: [2.1, 2.5], fov: vertical ? 50 : 38 };
    return { fijos: [...suyas, ...rincones([x, 0.2, 0], r * 2.1, pie + h, 1, -0.42)], libres: [], az: [-31, -25], h: [0.7, 1.1], fov: vertical ? 60 : 42 };
  }
  if (q.tipo === "causa") {
    const destino = rincones([0, 0.4, CAUSA.destino], 3.3, CAUSA.alto - 0.4, 3);
    if (foco === n) return { fijos: destino, libres: [], az: [-20, -12], h: [1.3, 1.7], fov };
    const x = enFila(q, foco, CAUSA.paso);
    const s = x ? -Math.sign(x) : lado;
    if (vista === "humo") return { fijos: rincones([x - 0.7, 2.2, CAUSA.z - 0.9], 2.6, 3.6, 1), libres: [], az: [26 * s, 12 * s], h: [1.6, 2.6], fov: vertical ? 54 : 40 };
    // A ras del cable, con lo que corre por él viniendo a la cámara.
    if (vista === "cable") return { fijos: [...suyas, ...rincones([x * 1.1, 0.2, CAUSA.z + 4.6], 1.2, 0.5, 1)], libres: [], az: [10 * s, 20 * s], h: [1, 0.8], fov: vertical ? 60 : 44 };
    if (uno) return { fijos: [...suyas, ...rincones([x, 1.4, CAUSA.z], CAUSA.w * 0.9, 1, 2)], libres: [], az: [36 * s, 26 * s], h: [1.5, 2.1], fov };
    return { fijos: [...suyas, ...rincones([0, 0, CAUSA.destino], 2.4, 1, 1)], libres: [], az: [13 * lado, 5 * lado], h: [7.6, 8.8], fov: vertical ? 54 : 36 };
  }
  if (q.tipo === "mesa") {
    const frasco = (i: number, abajo = 0) => rincones([enFila(q, i, pasoMesa(q)), MESA.y + abajo, 0], MESA.r * 2, MESA.h - abajo, MESA.r);
    const d = (c: Camara) => Math.hypot(...[0, 1, 2].map((i) => c.pos[i] - [uno ? enFila(q, foco, pasoMesa(q)) : 0, MESA.y + 1, 0.7][i]));
    const s = uno && foco * 2 < n - 1 ? 1 : -1;
    // La tapa cae y cierra: se mira la boca desde arriba.
    if (vista === "corcho") return { fijos: [...frasco(foco, 1), ...rincones([enFila(q, foco, pasoMesa(q)), MESA.y + MESA.h, 0], 1, 1.1, 0.6)], libres: [], az: [24 * s, 12 * s], el: [30, 24], fov, abre: 9, d };
    if (vista === "cara") return { fijos: [...suyas.slice(8), ...frasco(foco, 1), ...rincones([asomado(q)[0], MESA.y + 2.3, asomado(q)[2]], 1.3, 1.9, 0.6)], libres: [], az: [8 * s, 16 * s], el: [5, 2], fov, abre: 16, d };
    if (uno) return { fijos: [...suyas, ...frasco(foco)], libres: [], az: [25 * s, 15 * s], el: [7, 10], fov, abre: 9, d };
    return { fijos: [...suyas, ...q.filas.flatMap((_, i) => frasco(i))], libres: [], az: [-13 * lado, -3 * lado], el: [10, 13], fov: vertical ? 40 : 30, abre: 9, d };
  }
  if (q.tipo === "interior") {
    if (uno) { const c = centroDe(q.filas[foco].cuarto ?? "sala"); return { fijos: rincones([c[0], c[1], 0.4], CASA.w / 2 - 0.3, CASA.alto - 0.2, 2.6), libres: [], az: [-12 * lado, -5 * lado], el: [3, 4], fov }; }
    return { fijos: rincones([0, 0, 1.6], CASA.w, CASA.piso + CASA.alto * 2 + 0.2, 1), libres: [], az: [17 * lado, 7 * lado], el: [3, 5], fov };
  }
  const { k, pon } = alSuelo(q);
  if (uno) {
    const f = q.filas[foco];
    const [x, z] = pon(paisDe(q, f.id).c);
    const w = 3.4 * talla(q, foco);
    const az = despeja(q, foco);
    const [a, el]: [[number, number], [number, number]] = vista === "ras" ? [[az * 1.9, az * 1.3], [9, 13]] : [[az * 1.15, az * 0.7], [27, 34]];
    return { fijos: [...suyas, ...rincones([x, Math.max(0, cima(f) - w * 0.5), z], w, w * 0.5, w * 0.4)], libres: [], az: a, el, fov };
  }
  const [x0, y0, x1, y1] = q.caja as [number, number, number, number];
  // Entero, y acercándose.
  return { fijos: rincones([0, 0, 0], (x1 - x0) * k * 0.5, 0.4, (y1 - y0) * k * 0.5), libres: [], az: [16 * lado, 3 * lado], el: [34, 46], fov: vertical ? 42 : 34 };
}

/** La cámara de una puesta, `e` (0 a 1) dentro de su plano. */
export function camaraDe(q: Puesta, foco: number, zona: Recuadro, aspecto: number, vertical: boolean, lado: 1 | -1, u: number, vista?: string): { cam: Camara; foco?: { d: number; abre: number } } {
  const m = mira(q, foco, vertical, lado, vista);
  const e = suave(0, 1, u);
  // Lo que va suelto puede seguir por debajo de los subtítulos: el mar y la punta de un continente no dicen nada.
  const marco = { x0: 0.02, x1: 0.98, y0: zona.y0, y1: 0.9 };
  const pide = (el: number) => encuadra({ fijos: m.fijos, zona, libres: m.libres, marco, az: lerp(...m.az, e), el, fov: m.fov, aspecto, holgura: lerp(1.09, 1.005, sale(u)) });
  let cam = pide(m.el ? lerp(...m.el, e) : 0);
  if (m.h) for (let k = 0; k < 3; k++) cam = pide((Math.asin(lim((lerp(...m.h, e) - cam.mira[1]) / Math.hypot(...[0, 1, 2].map((i) => cam.pos[i] - cam.mira[i])), -0.5, 0.5)) * 180) / Math.PI);
  if (m.corre) { const x = lerp(...m.corre, u); cam = { ...cam, pos: [cam.pos[0] + x, cam.pos[1], cam.pos[2]], mira: [cam.mira[0] + x, cam.mira[1], cam.mira[2]] }; }
  return { cam, ...(m.abre && m.d ? { foco: { d: m.d(cam), abre: m.abre } } : {}) };
}
