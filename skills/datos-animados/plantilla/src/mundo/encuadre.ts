/**
 * Dónde va la cámara para que se vea lo que tiene que verse, en cualquier formato. Se le dice desde qué lado mira y qué
 * tiene que caber dónde (la cifra, en el hueco que dejan los textos; lo que se cuenta, en el cuadro), y se acerca todo lo
 * que puede. El encuadre se mueve corriendo el lente, como en una cámara de arquitectura: las cifras no se tuercen.
 *
 * El eje y va hacia arriba y la cámara mira hacia −z cuando su `az` es 0. Los recuadros, en partes del cuadro (0 a 1) y con
 * la y hacia abajo, como en pantalla.
 */
export type V3 = [number, number, number];
export type Recuadro = { x0: number; y0: number; x1: number; y1: number };
export type Camara = { pos: V3; mira: V3; fov: number; corre: [number, number] };

const RAD = Math.PI / 180;
const punto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Los ejes de una cámara que mira a su centro desde `az` y `el` grados: hacia ella, a su derecha y hacia arriba. */
export function ejes(az: number, el: number): { hacia: V3; derecha: V3; arriba: V3 } {
  const [sa, ca, se, ce] = [Math.sin(az * RAD), Math.cos(az * RAD), Math.sin(el * RAD), Math.cos(el * RAD)];
  return { hacia: [sa * ce, se, ca * ce], derecha: [ca, 0, -sa], arriba: [-sa * se, ce, -ca * se] };
}

const ejesDe = (c: Camara) => {
  const d = resta(c.pos, c.mira);
  const l = Math.hypot(...d);
  return ejes(Math.atan2(d[0], d[2]) / RAD, Math.asin(d[1] / l) / RAD);
};

/** Dónde cae un punto en el cuadro (0 a 1, la y hacia abajo), y a qué distancia; detrás de la cámara, la distancia es negativa. */
export function proyecta(c: Camara, p: V3, aspecto: number): { x: number; y: number; lejos: number } {
  const { hacia, derecha, arriba } = ejesDe(c);
  const d = resta(p, c.pos);
  const lejos = -punto(d, hacia);
  const t = Math.tan((c.fov * RAD) / 2);
  const [x, y] = [punto(d, derecha) / (lejos * t * aspecto) + c.corre[0], punto(d, arriba) / (lejos * t) + c.corre[1]];
  return { x: (x + 1) / 2, y: (1 - y) / 2, lejos };
}

/** Lo que ocupan unos puntos en el cuadro. */
export function ocupa(c: Camara, ps: V3[], aspecto: number): Recuadro {
  const q = ps.map((p) => proyecta(c, p, aspecto));
  return { x0: Math.min(...q.map((p) => p.x)), x1: Math.max(...q.map((p) => p.x)), y0: Math.min(...q.map((p) => p.y)), y1: Math.max(...q.map((p) => p.y)) };
}

/** Los ocho rincones de una caja de `w` × `h` × `l`, con el centro de su base en `c` y girada `ry`. */
export function rincones(c: V3, w: number, h: number, l: number, ry = 0): V3[] {
  const [s, k] = [Math.sin(ry), Math.cos(ry)];
  const fuera: V3[] = [];
  for (const x of [-w / 2, w / 2]) for (const z of [-l / 2, l / 2]) for (const y of [0, h]) fuera.push([c[0] + x * k + z * s, c[1] + y, c[2] - x * s + z * k]);
  return fuera;
}

export type Pide = {
  /** Lo que va dentro de `zona`: la cifra y los sitios de los rótulos. */
  fijos: V3[];
  zona: Recuadro;
  /** Lo que va dentro de `marco`: lo que se cuenta. */
  libres: V3[];
  marco: Recuadro;
  az: number;
  el: number;
  fov: number;
  aspecto: number;
  /** Cuánto más lejos que lo justo. */
  holgura?: number;
};

/** La cámara más cercana que cumple. Si algo no cabe a ninguna distancia, la más lejana que se probó. */
export function encuadra({ fijos, zona, libres, marco, az, el, fov, aspecto, holgura = 1 }: Pide): Camara {
  const todos = [...fijos, ...libres];
  const lados = [0, 1, 2].map((i) => [Math.min(...todos.map((p) => p[i])), Math.max(...todos.map((p) => p[i]))]);
  const centro = lados.map(([a, b]) => (a + b) / 2) as V3;
  const { hacia, derecha, arriba } = ejes(az, el);
  const t = Math.tan((fov * RAD) / 2);
  const de = (ps: V3[]) => ps.map((p) => { const d = resta(p, centro); return [punto(d, derecha) / (t * aspecto), punto(d, arriba) / t, punto(d, hacia)] as V3; });
  const grupos = ([[de(fijos), zona], [de(libres), marco]] as [V3[], Recuadro][]).filter(([ps]) => ps.length);
  const cerca = Math.max(...grupos.flatMap(([ps]) => ps.map((p) => p[2]))) + 1;
  /** Cuánto se puede correr el lente a esa distancia, en cada eje: [de, a]. Si `de` pasa de `a`, no cabe. */
  const corre = (D: number) =>
    [0, 1].map((e) => {
      let [a, b] = [-Infinity, Infinity];
      for (const [ps, r] of grupos) {
        const v = ps.map((p) => p[e] / (D - p[2]));
        const [m, n] = e ? [1 - 2 * r.y1, 1 - 2 * r.y0] : [2 * r.x0 - 1, 2 * r.x1 - 1];
        a = Math.max(a, m - Math.min(...v));
        b = Math.min(b, n - Math.max(...v));
      }
      return [a, b];
    });
  const cabe = (D: number) => corre(D).every(([a, b]) => a <= b);
  let [no, si] = [cerca, cerca * 2 + 10];
  while (!cabe(si) && si < 20000) [no, si] = [si, si * 1.6];
  for (let i = 0; i < 40; i++) {
    const m = (no + si) / 2;
    if (cabe(m)) si = m;
    else no = m;
  }
  const D = si * holgura;
  return { pos: centro.map((v, i) => v + hacia[i] * D) as V3, mira: centro, fov, corre: corre(D).map(([a, b]) => (a + b) / 2) as [number, number] };
}

/** La dirección de la que viene el sol, con su azimut (0, al fondo de la escena) y su altura en grados. */
export const haciaElSol = (az: number, el: number): V3 => [Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD)];

/** Dónde se ve el sol, o null si queda detrás de la cámara. */
export function solEn(c: Camara, az: number, el: number, aspecto: number): { x: number; y: number } | null {
  const s = haciaElSol(az, el);
  const p = proyecta(c, [c.pos[0] + s[0] * 1000, c.pos[1] + s[1] * 1000, c.pos[2] + s[2] * 1000], aspecto);
  return p.lejos > 0 ? { x: p.x, y: p.y } : null;
}

/** Lo que alumbra el sol a su alrededor, en partes del alto del cuadro: ahí no va ninguna letra. */
export const DESLUMBRA = 0.085;
/** Si el sol cae sobre uno de los recuadros, o tan cerca que los deslumbra. */
export const tapaElSol = (s: { x: number; y: number } | null, rs: Recuadro[], aspecto: number) =>
  !!s && rs.some((r) => s.x > r.x0 - DESLUMBRA / aspecto && s.x < r.x1 + DESLUMBRA / aspecto && s.y > r.y0 - DESLUMBRA && s.y < r.y1 + DESLUMBRA);

/** El azimut del sol más cercano al que se quiere con el que, en todas esas cámaras, no queda detrás de ninguna letra. */
export function evitaElSol(az: number, el: number, vistas: { cam: Camara; letras: Recuadro[] }[], aspecto: number): number {
  for (let d = 0; d <= 180; d += 3)
    for (const q of d ? [az + d, az - d] : [az]) if (!vistas.some((v) => tapaElSol(solEn(v.cam, q, el, aspecto), v.letras, aspecto))) return q;
  return az + 180;
}

/** Hacia dónde va el rayo que sale por ese punto del cuadro. */
export function rayo(c: Camara, x: number, y: number, aspecto: number): V3 {
  const { hacia, derecha, arriba } = ejesDe(c);
  const t = Math.tan((c.fov * RAD) / 2);
  const [u, v] = [(x * 2 - 1 - c.corre[0]) * t * aspecto, (1 - 2 * y - c.corre[1]) * t];
  return [0, 1, 2].map((i) => derecha[i] * u + arriba[i] * v - hacia[i]) as V3;
}
/** Dónde toca ese rayo una altura, o null si no baja hasta ella. */
export function toca(c: Camara, x: number, y: number, aspecto: number, alto: number): V3 | null {
  const r = rayo(c, x, y, aspecto);
  const k = (alto - c.pos[1]) / r[1];
  return k > 0 ? (c.pos.map((v, i) => v + r[i] * k) as V3) : null;
}
/** Lo que se ve bajo una línea del cuadro, medido desde los pies de quien mira: el suelo va de `d0` (la orilla de abajo) a `d1`
 *  (la línea). A una distancia: `alto`, lo más alto que no la pasa; `cae`, lo que baja de los ojos a ella; `medio` y `centro`, de lado. */
export function bajoLinea(c: Camara, linea: number, aspecto: number, suelo: number) {
  const d = resta(c.pos, c.mira);
  const az = Math.atan2(d[0], d[2]);
  const sobre = (r: V3) => -(r[0] * Math.sin(az) + r[2] * Math.cos(az));
  const lado = (r: V3) => r[0] * Math.cos(az) - r[2] * Math.sin(az);
  const l = rayo(c, 0.5, linea, aspecto);
  const baja = Math.min(-0.01, l[1] / sobre(l));
  const b = rayo(c, 0.5, 1, aspecto);
  const bajo = sobre(b) > 0.05 ? Math.min(baja * 1.05, b[1] / sobre(b)) : -20;
  const [iz, de] = [0, 1].map((x) => { const r = rayo(c, x, (1 + linea) / 2, aspecto); return lado(r) / Math.max(0.2, sobre(r)); });
  const h = c.pos[1] - suelo;
  return { x: c.pos[0], y: c.pos[1], z: c.pos[2], az, d0: -h / bajo, d1: Math.min(160, -h / baja), cae: (q: number) => baja * q, alto: (q: number) => Math.max(0, h + baja * q), medio: (q: number) => ((de - iz) / 2) * q, centro: (q: number) => ((de + iz) / 2) * q };
}
