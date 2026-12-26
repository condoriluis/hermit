/**
 * Qué se ve en cada cuadro. El director (`components/director.py`) deja un plan: el valor de cada variable y de cada canal en
 * sus cuadros clave, los planos de la cámara y los cortes. De ahí sale el estado entero del objeto en el cuadro `f`, y con las
 * mismas cuentas `scripts/rotular.mjs` busca el sitio de cada rótulo. Son funciones puras: lo que se revisa es lo que se dibuja.
 */
import { encuadra, ejes, proyecta, type Camara, type Hueco } from "./camara.ts";
import type { V3 } from "./formas.ts";
import { apartada, conVariante, esquinas, latido, postura, punto, todas, type M4, type Objeto } from "./mecanismo.ts";
import { CELDA, type Mapa } from "./vista.ts";

export type Cajas = Record<string, { min: V3; max: V3; cerco?: V3[]; cortes?: Record<string, { atras?: { cerco?: V3[] } }> }>;
/** Un cuadro clave: `[cuadro, valor]`, y se llega suave; con `1` detrás, a paso parejo. */
export type Clave = [number, number, 1?];
export type Plano = { f0: number; f1: number; corta: boolean; llega: number; ids: string[]; az: number; el: number; fov: number; hueco: Hueco; gira: number; acerca: number };
export type Corte = { f0: number; f1: number; planos?: { n: V3; d: number }[]; tajo?: string };
export type Plan = {
  ancho: number;
  alto: number;
  fps: number;
  vars: Record<string, Clave[]>;
  canales: Record<string, Clave[]>;
  cortes: Corte[];
  variantes: { f0: number; f1: number; id: string }[];
  planos: Plano[];
};
export type Estado = {
  objeto: Objeto;
  vars: Record<string, number>;
  posturas: Record<string, M4>;
  abre: number;
  aparta: Record<string, V3>;
  corte: { n: V3; d: number }[];
  tajo?: { id: string; sale: number };
  ve: Record<string, number>;
  fantasma: Record<string, number>;
  brilla: Record<string, number>;
  caminos: Record<string, number>;
  camara: Camara;
  piso: number;
};

const tope = (v: number) => Math.min(1, Math.max(0, v));
const suave = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

export function claveEn(ks: Clave[] | undefined, f: number, nada = 0): number {
  if (!ks?.length) return nada;
  if (f < ks[0][0] || ks.length === 1) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [f1, v1, pareja] = ks[i];
    // Dos claves en el mismo cuadro son un cambio seco: desde ese cuadro vale la segunda.
    if (f > f1 || (f === f1 && ks[i + 1]?.[0] === f1)) continue;
    const [f0, v0] = ks[i - 1];
    const t = f1 > f0 ? (f - f0) / (f1 - f0) : 1;
    return v0 + (v1 - v0) * (pareja ? t : suave(t));
  }
  return ks[ks.length - 1][1];
}

type Base = Omit<Estado, "camara" | "piso">;
export class Guion {
  private o: Objeto;
  private cajas: Cajas;
  private plan: Plan;
  private ancho: boolean;
  private tiros = new Map<number, { l: V3; d: number }>();
  private variantes = new Map<string, Objeto>();

  constructor(o: Objeto, cajas: Cajas, plan: Plan) {
    [this.o, this.cajas, this.plan, this.ancho] = [o, cajas, plan, plan.ancho > plan.alto];
  }

  private canal(tipo: string, f: number): Record<string, number> {
    const fuera: Record<string, number> = {};
    for (const [k, ks] of Object.entries(this.plan.canales)) if (k.startsWith(`${tipo}:`)) fuera[k.slice(tipo.length + 1)] = claveEn(ks, f);
    return fuera;
  }

  base(f: number): Base {
    const { plan } = this;
    const cual = plan.variantes.find((x) => f >= x.f0 && f < x.f1)?.id;
    let objeto = this.o;
    if (cual) {
      objeto = this.variantes.get(cual) ?? conVariante(this.o, cual);
      this.variantes.set(cual, objeto);
    }
    const vars = todas(objeto, Object.fromEntries(Object.entries(plan.vars).map(([k, ks]) => [k, claveEn(ks, f)])));
    const abre = claveEn(plan.canales.abre, f);
    const posturas = postura(objeto, vars);
    const aparta = Object.fromEntries(Object.entries(objeto.piezas).map(([id, p]) => [id, apartada(p, abre, this.ancho)]));
    const c = plan.cortes.find((x) => f >= x.f0 && f < x.f1);
    const k = claveEn(plan.canales.corte, f);
    let corte: Base["corte"] = [];
    if (c?.planos && k > 0.001) {
      // El corte entra desde fuera: el plano avanza hasta su sitio.
      const ps = esquinas(objeto, this.cajas, posturas, abre, this.ancho);
      corte = c.planos.map(({ n, d }) => {
        const lejos = Math.max(...ps.map((p) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2])) + 0.05;
        return { n, d: lejos + (d - lejos) * k };
      });
    }
    const ve = this.canal("ve", f);
    // De una pieza cambiada se ve la que toca, y no la otra.
    for (const id of Object.keys(this.o.piezas)) {
      const [suya, otra] = id.split("@");
      if (otra) ve[id] = otra === cual ? (ve[suya] ?? 1) : 0;
    }
    if (cual) for (const id of Object.keys(this.o.piezas)) if (id.endsWith(`@${cual}`)) ve[id.split("@")[0]] = 0;
    return {
      objeto,
      vars,
      posturas,
      abre,
      aparta,
      corte,
      tajo: c?.tajo && k > 0.001 ? { id: c.tajo, sale: k } : undefined,
      ve,
      fantasma: this.canal("fantasma", f),
      brilla: this.canal("brilla", f),
      caminos: this.canal("camino", f),
    };
  }

  private seVen(b: Base): string[] {
    return Object.keys(b.posturas).filter((id) => (b.ve[id.split("#")[0]] ?? 1) > 0.5);
  }

  /** A dónde mira un plano: el punto y la distancia con que lo suyo llena su hueco cuando todo ha llegado a su sitio. */
  private tiro(k: number): { l: V3; d: number } {
    const ya = this.tiros.get(k);
    if (ya) return ya;
    const p = this.plan.planos[k];
    // Un plano largo se encuadra para todo lo que pasa en él.
    const ps: V3[] = [];
    for (const f of [Math.min(p.f1 - 1, p.f0 + p.llega), p.f1 - 1]) {
      const b = this.base(f);
      const suyas = this.seVen(b);
      const ids = p.ids.length ? suyas.filter((id) => p.ids.includes(id.split("#")[0].split("@")[0])) : suyas;
      ps.push(...esquinas(b.objeto, this.cajas, b.posturas, b.abre, this.ancho, ids.length ? ids : suyas, b.tajo && b.tajo.sale > 0.5 ? b.tajo.id : undefined));
    }
    const c = encuadra(ps, p, p.hueco, this.plan.ancho / this.plan.alto);
    const medio = ps.reduce((s, q) => s + q[0] * c.ade[0] + q[1] * c.ade[1] + q[2] * c.ade[2], 0) / ps.length;
    const d = medio - (c.pos[0] * c.ade[0] + c.pos[1] * c.ade[1] + c.pos[2] * c.ade[2]);
    const t = { l: [0, 1, 2].map((e) => c.pos[e] + c.ade[e] * d) as V3, d };
    this.tiros.set(k, t);
    return t;
  }

  private mirada(k: number, f: number) {
    const p = this.plan.planos[k];
    const { l, d } = this.tiro(k);
    const s = (f - p.f0) / this.plan.fps;
    const dura = (p.f1 - p.f0) / this.plan.fps;
    // La mesa sigue girando y la cámara sigue llegando: nada se queda quieto.
    return { l, d: Math.log(d * (1 + p.acerca * (dura / 2 - Math.min(s, dura + 1)))), az: p.az + p.gira * (s - dura / 2), el: p.el, fov: p.fov };
  }

  camara(f: number): Camara {
    const { planos } = this.plan;
    let k = planos.findIndex((p) => f < p.f1);
    if (k < 0) k = planos.length - 1;
    let m = this.mirada(k, f);
    const p = planos[k];
    if (k && !p.corta && f < p.f0 + p.llega) {
      const t = suave(tope((f - p.f0) / p.llega));
      const a = this.mirada(k - 1, f);
      const va = (x: number, y: number) => x + (y - x) * t;
      m = { l: [0, 1, 2].map((e) => va(a.l[e], m.l[e])) as V3, d: va(a.d, m.d), az: va(a.az, m.az), el: va(a.el, m.el), fov: va(a.fov, m.fov) };
    }
    const e = ejes(m);
    const d = Math.exp(m.d);
    return { ...e, fov: m.fov, pos: [0, 1, 2].map((i) => m.l[i] - e.ade[i] * d) as V3 };
  }

  /** El cuadro `f` encuadrado en otro hueco: la portada. */
  posa(f: number, hueco: Hueco): Estado {
    const e = this.en(f);
    const p = this.plan.planos.find((x) => f < x.f1) ?? this.plan.planos[0];
    const ps = esquinas(e.objeto, this.cajas, e.posturas, e.abre, this.ancho, this.seVen(e), e.tajo?.id);
    return { ...e, camara: encuadra(ps, p, hueco, this.plan.ancho / this.plan.alto) };
  }

  en(f: number): Estado {
    const b = this.base(f);
    const ps = esquinas(b.objeto, this.cajas, b.posturas, b.abre, this.ancho, this.seVen(b));
    return { ...b, camara: this.camara(f), piso: Math.min(...ps.map((p) => p[1])) - 0.02 - 0.25 * b.abre };
  }
}

/** Un punto de una pieza, donde está ahora: apartado, girado y con el latido. */
export function donde(e: Base, id: string, p: V3): V3 {
  const q = latido(e.objeto, e.vars, punto(e.posturas[id], p));
  const a = e.aparta[id.split("#")[0]] ?? [0, 0, 0];
  return [q[0] + a[0], q[1] + a[1], q[2] + a[2]];
}

// ---- Los rótulos.

export type P2 = [number, number];
export type Caja = [number, number, number, number]; // x, y, ancho, alto
/** `punto`: un sitio de una pieza con su radio (el ventrículo, la línea de corte), en vez de la pieza entera. */
export type Rotulo = { id: string; f0: number; f1: number; w: number; h: number; pieza: string; punto?: [number, number, number, number]; otra?: [number, number] };
/** `otra`: va con su otra medida, en más renglones. */
export type Puesto = { id: string; x: number; y: number; ancla: V3; otra?: boolean };
export type Ve = (f: number) => { e: Estado; m: Mapa };

const juntas = (a: Caja, b: Caja, aire: number) => a[0] < b[0] + b[2] + aire && b[0] < a[0] + a[2] + aire && a[1] < b[1] + b[3] + aire && b[1] < a[1] + a[3] + aire;
/** De la caja sale el hilo por su borde más cercano. */
export const orilla = ([x, y, w, h]: Caja, [px, py]: P2): P2 => [Math.min(x + w, Math.max(x, px)), Math.min(y + h, Math.max(y, py))];
function cruza(a: P2, b: P2, c: P2, d: P2): boolean {
  const g = (o: P2, p: P2, q: P2) => Math.sign((p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]));
  return g(a, b, c) * g(a, b, d) < 0 && g(c, d, a) * g(c, d, b) < 0;
}
/** Si el segmento pasa por la caja, con `aire` alrededor. */
export function atraviesa(a: P2, b: P2, [x, y, w, h]: Caja, aire = 0): boolean {
  let [t0, t1] = [0, 1];
  for (const e of [0, 1] as const) {
    const [de, hasta] = e ? [y - aire, y + h + aire] : [x - aire, x + w + aire];
    const d = b[e] - a[e];
    if (Math.abs(d) < 1e-9) {
      if (a[e] < de || a[e] > hasta) return false;
      continue;
    }
    const [p, q] = [(de - a[e]) / d, (hasta - a[e]) / d];
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t0 < t1;
}
const AIRE = 18;
/** Una pieza que llena esta parte del cuadro, o que se sale de él y llena un trozo, es un fondo: un nombre puede ir encima. En
 *  las demás, parecería el suyo. */
const FONDO = [0.25, 0.05];
/** Un nombre con el hilo más largo que `LEJOS` no se queda a menos de `VECINA` de otra pieza, ni la tiene más a mano que la suya. En píxeles. */
const LEJOS = 150;
const VECINA = 56;
/** Lo que un rótulo deja entre él y su pieza. */
const MARGEN = 10;

/** La pieza que está de verdad en su sitio: ella, o la que la cambia en un «¿y si…?». */
export const real = (e: Estado, id: string) => ((e.ve[id] ?? 1) < 0.5 ? (Object.keys(e.objeto.piezas).find((x) => x.startsWith(`${id}@`) && (e.ve[x] ?? 1) > 0.5) ?? id) : id);

/** Cuántas celdas de `si` hay en cada rectángulo, de un vistazo. */
function sumas(w: number, h: number, si: (celda: number) => boolean) {
  const s = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, fila = 0; x < w; x++) s[(y + 1) * (w + 1) + x + 1] = s[y * (w + 1) + x + 1] + (fila += si(y * w + x) ? 1 : 0);
  return ([x, y, an, al]: Caja, aire = 0) => {
    const c = (v: number, n: number) => Math.min(n, Math.max(0, v));
    const [x0, y0] = [c(Math.floor((x - aire) / CELDA), w), c(Math.floor((y - aire) / CELDA), h)];
    const [x1, y1] = [c(Math.ceil((x + an + aire) / CELDA), w), c(Math.ceil((y + al + aire) / CELDA), h)];
    return (s[y1 * (w + 1) + x1] - s[y0 * (w + 1) + x1] - s[y1 * (w + 1) + x0] + s[y0 * (w + 1) + x0]) / Math.max(1, (x1 - x0) * (y1 - y0));
  };
}

/** Lo lejos que está cada celda de `si` del borde de su mancha. */
function adentro(w: number, h: number, si: (celda: number) => boolean): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = si(i) ? 1e4 : 0;
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Math.min(v(x, y), v(x - 1, y) + 1, v(x, y - 1) + 1, v(x - 1, y - 1) + 1.4, v(x + 1, y - 1) + 1.4);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) d[y * w + x] = Math.min(v(x, y), v(x + 1, y) + 1, v(x, y + 1) + 1, v(x + 1, y + 1) + 1.4, v(x - 1, y + 1) + 1.4);
  return d;
}

/**
 * Un sitio para cada rótulo de una tanda (los que se ven a la vez): dentro de `libre`, sin tocar a otro, ni lo ocupado, ni la
 * pieza que nombra en ningún cuadro de los que dura, ni encima de otra (parecería su nombre); y, si se puede, fuera del objeto.
 * Su hilo no cruza otro nombre ni otro hilo, y cuelga de un punto de la pieza que se ve de verdad. Lo que no encuentra sitio vuelve en `mal`.
 */
export function rotular(ve: Ve, plan: Plan, tanda: Rotulo[], libre: Caja, ocupado: Caja[]): { puestos: Puesto[]; mal: string[] } {
  const [f0, f1] = [Math.min(...tanda.map((r) => r.f0)), Math.max(...tanda.map((r) => r.f1))];
  const cuadros = [f0, Math.round((f0 + f1) / 2), f1 - 1];
  const vistas = cuadros.map(ve);
  const { w, h } = vistas[0].m;
  const pantalla = (e: Estado, id: string, p: V3): P2 => {
    const [x, y] = proyecta(e.camara, donde(e, real(e, id), p), plan.ancho / plan.alto);
    return [x * plan.ancho, y * plan.alto];
  };
  const esDe = (k: number, pieza: string) => {
    const { e, m } = vistas[k];
    const id = real(e, pieza);
    const suyas = new Set(m.ids.flatMap((x, n) => (x.split("#")[0] === id ? [n] : [])));
    return (c: number) => suyas.has(m.quien[c]);
  };
  const algo = vistas.map(({ m }) => sumas(w, h, (c) => m.quien[c] >= 0));
  const manchas = tanda.map((r) => vistas.map((_, k) => esDe(k, r.pieza)));
  const mal: string[] = [];
  const motivo = tanda.map(() => "");
  // De dónde puede colgar cada uno: los sitios de su pieza que se ven en todos los cuadros, lejos de sus bordes.
  const anclas = tanda.map((r, i): { p: V3; en: P2[] }[] => {
    const todas = (p: V3) => ({ p, en: vistas.map(({ e }) => pantalla(e, r.pieza, p)) });
    const dentro = ({ en }: { en: P2[] }) => en.every(([x, y]) => x > 24 && y > 24 && x < plan.ancho - 24 && y < plan.alto - 24 && !ocupado.some((o) => x > o[0] && x < o[0] + o[2] && y > o[1] && y < o[1] + o[3]));
    if (r.punto) {
      const q = todas(r.punto.slice(0, 3) as V3);
      if (!dentro(q)) motivo[i] = "se sale del cuadro";
      return motivo[i] ? [] : [q];
    }
    const medio = vistas[1];
    const d = adentro(w, h, manchas[i][1]);
    const tope = Math.max(...d);
    if (tope < 1) {
      motivo[i] = "no se ve";
      return [];
    }
    const fuera: { p: V3; en: P2[] }[] = [];
    // Las hojas de una válvula se mueven solas: el punto se queda, y ellas pasan cerca.
    const cerca = medio.e.objeto.piezas[r.pieza].morfa ? 7 : 1;
    const pide = Math.min(5, tope * 0.7);
    const salto = Math.max(1, Math.floor(Math.sqrt(d.reduce((s, x) => s + (x >= pide ? 1 : 0), 0) / 120)));
    for (let y = 0; y < h; y += salto)
      for (let x = 0; x < w; x += salto) {
        const c = y * w + x;
        if (d[c] < pide) continue;
        const q = todas(medio.m.suyo(c));
        const sigue = q.en.every(([px, py], k) => {
          const [cx, cy] = [Math.floor(px / CELDA), Math.floor(py / CELDA)];
          for (let j = -cerca; j <= cerca; j++) for (let l = -cerca; l <= cerca; l++) if (cx + l >= 0 && cx + l < w && cy + j >= 0 && cy + j < h && manchas[i][k]((cy + j) * w + cx + l)) return true;
          return false;
        });
        if (sigue && dentro(q)) fuera.push(q);
      }
    const suya = (vistas[1].e.objeto.piezas[real(vistas[1].e, r.pieza)] as { ancla?: V3 } | undefined)?.ancla;
    if (suya) return [todas(suya)];
    if (!fuera.length) motivo[i] = "se sale del cuadro";
    return fuera;
  });
  // Lo que no se puede tapar: la pieza que nombra. Y lo que cuesta: las otras nombradas y, si se puede, todo el objeto.
  const propio = tanda.map((r, i) =>
    vistas.map(({ e }, k) => {
      if (!r.punto) return sumas(w, h, manchas[i][k]);
      const [cx, cy] = pantalla(e, r.pieza, r.punto.slice(0, 3) as V3);
      const [bx, by] = pantalla(e, r.pieza, [0, 1, 2].map((x) => (r.punto as number[])[x] + e.camara.der[x] * (r.punto as number[])[3]) as V3);
      const radio = Math.max(14, Math.hypot(bx - cx, by - cy));
      return (caja: Caja, aire = 0) => {
        const [ox, oy] = orilla(caja, [cx, cy]);
        return Math.hypot(ox - cx, oy - cy) < radio + aire ? 1 : 0;
      };
    }),
  );
  let fondos = new Set<number>();
  // Con el objeto junto, lo de dentro solo sale cruzando su cáscara. Abierto, cruzar otra pieza es señalarla.
  const { e: medio, m: suyo } = vistas[1];
  const envuelve = new Set(suyo.ids.flatMap((x, n) => (medio.abre < 0.5 && medio.objeto.piezas[x.split("#")[0]]?.cascara ? [n] : [])));
  const ajenas = vistas.map(({ m }, k) => {
    const cuantas = new Map<number, number>();
    const sale = new Set<number>();
    m.quien.forEach((q, c) => {
      cuantas.set(q, (cuantas.get(q) ?? 0) + 1);
      if (c < w || c >= w * (h - 1) || c % w === 0 || c % w === w - 1) sale.add(q);
    });
    const llena = new Set([...cuantas].filter(([q, n]) => q >= 0 && n >= w * h * FONDO[sale.has(q) ? 1 : 0]).map(([q]) => q));
    if (k === 1) fondos = llena;
    return (c: number) => m.quien[c] >= 0 && !llena.has(m.quien[c]);
  });
  // Ni siquiera el nombre de un punto va encima de su pieza, si no llena el cuadro: caería sobre la sala de al lado.
  const menudas = ajenas.map((si) => sumas(w, h, si));

  // El sitio de cada punto nombrado, en cada cuadro: el nombre y el hilo de otro no pasan por ahí.
  const salas = tanda.map((r) =>
    vistas.map(({ e }): Caja | null => {
      if (!r.punto) return null;
      const p = r.punto;
      const [cx, cy] = pantalla(e, r.pieza, p.slice(0, 3) as V3);
      const [bx, by] = pantalla(e, r.pieza, [0, 1, 2].map((x) => p[x] + e.camara.der[x] * (p[3] ?? 0)) as V3);
      const radio = Math.max(14, Math.hypot(bx - cx, by - cy));
      return [cx - radio, cy - radio, radio * 2, radio * 2];
    }),
  );
  const suelo = tanda.map((r, i) => (r.punto ? manchas[i].map((si) => sumas(w, h, si)) : []));

  // Las otras piezas que tiene al lado: de lejos y pegado a una de ellas, un nombre parece el suyo.
  const vecinas = tanda.map((_, i) => sumas(w, h, (c) => ajenas[1](c) && !manchas[i][1](c) && !envuelve.has(vistas[1].m.quien[c])));

  type Sitio = { caja: Caja; ancla: number; coste: number };
  const puestos: (Sitio | null)[] = tanda.map(() => null);
  const busca = (i: number): Sitio | null => {
    const r = tanda[i];
    let mejor: Sitio | null = null;
    const otros = puestos.flatMap((p, k) => (p && k !== i ? [{ p, k }] : []));
    for (const [n, [rw, rh]] of [[r.w, r.h], ...(r.otra ? [r.otra] : [])].entries())
    for (let y = libre[1]; y + rh <= libre[1] + libre[3]; y += 16)
      for (let x = libre[0]; x + rw <= libre[0] + libre[2]; x += 16) {
        const caja: Caja = [x, y, rw, rh];
        if (ocupado.some((o) => juntas(caja, o, AIRE)) || otros.some((o) => juntas(caja, o.p.caja, AIRE))) continue;
        if (propio[i].some((s) => s(caja, MARGEN) > 0) || menudas.some((s) => s(caja, 2) > 0)) continue;
        let base = n * 60;
        for (const s of algo) base += (s(caja) * 900) / vistas.length;
        // El nombre de una sala, encima de la pieza, puede caer sobre la sala de al lado: mejor fuera.
        if (r.punto) for (const s of suelo[i]) base += (s(caja) * 1500) / vistas.length;
        // Los puntos de su pieza que quedan más a mano: el más cercano puede tener algo en medio.
        const lejos = anclas[i].map(({ en }, k) => ({ k, d: Math.hypot(en[1][0] - orilla(caja, en[1])[0], en[1][1] - orilla(caja, en[1])[1]) })).sort((a, b) => a.d - b.d);
        for (const { k: ancla, d } of lejos.slice(0, 6)) {
          let coste = base + d + Math.max(0, 46 - d) * 6;
          if (mejor && coste >= mejor.coste) break;
          if (!r.punto && d > LEJOS && vecinas[i](caja, Math.max(VECINA, d * 0.7)) > 0) break;
          const { en } = anclas[i][ancla];
          const choca = en.some((b, v) => {
            const a = orilla(caja, b);
            if (salas.some((s, k) => k !== i && s[v] && (juntas(caja, s[v] as Caja, 0) || atraviesa(a, b, s[v] as Caja)))) return true;
            return (
              ocupado.some((o) => atraviesa(a, b, o)) ||
              otros.some(({ p, k }) => {
                const suyo = anclas[k][p.ancla].en[v];
                const sale = orilla(p.caja, suyo);
                return atraviesa(a, b, p.caja, 8) || atraviesa(sale, suyo, caja, 8) || cruza(a, b, sale, suyo);
              })
            );
          });
          if (choca) continue;
          // El hilo pasa por encima de otra pieza solo de refilón: si la cruza, parece que la señala.
          let cruzadas = 0;
          const b = en[1];
          const a = orilla(caja, b);
          for (let s = CELDA; s < d; s += CELDA) {
            const c = Math.floor((b[1] + ((a[1] - b[1]) * s) / d) / CELDA) * w + Math.floor((b[0] + ((a[0] - b[0]) * s) / d) / CELDA);
            if (vistas[1].m.quien[c] >= 0 && (r.punto || !manchas[i][1](c))) {
              coste += 40;
              if (!manchas[i][1](c) && !fondos.has(vistas[1].m.quien[c]) && (r.punto || !envuelve.has(vistas[1].m.quien[c]))) cruzadas++;
            }
          }
          if (cruzadas > 5) continue;
          if (!mejor || coste < mejor.coste) mejor = { caja, ancla, coste };
        }
      }
    return mejor;
  };
  // Primero los más anchos, que tienen menos sitio; luego se recolocan sabiendo dónde quedó cada otro.
  const orden = tanda.map((_, i) => i).filter((i) => !motivo[i]).sort((a, b) => tanda[b].w - tanda[a].w);
  // Si uno se queda sin sitio, se empieza otra vez por él.
  let buenos: (Sitio | null)[] = [];
  for (let intento = 0; intento <= orden.length; intento++) {
    puestos.fill(null);
    for (let vuelta = 0; vuelta < 3; vuelta++)
      for (const i of orden) {
        puestos[i] = null;
        puestos[i] = busca(i);
      }
    const cuantos = (q: (Sitio | null)[]) => q.filter(Boolean).length;
    if (!buenos.length || cuantos(puestos) > cuantos(buenos)) buenos = [...puestos];
    const sin = orden.find((i) => !puestos[i]);
    if (sin === undefined) break;
    orden.splice(orden.indexOf(sin), 1);
    orden.unshift(sin);
  }
  const fuera: Puesto[] = [];
  for (const [i, p] of buenos.entries()) {
    if (p) fuera.push({ id: tanda[i].id, x: p.caja[0], y: p.caja[1], ancla: anclas[i][p.ancla].p, ...(tanda[i].otra && p.caja[2] === tanda[i].otra[0] && p.caja[3] === tanda[i].otra[1] ? { otra: true } : {}) });
    else mal.push(`${tanda[i].id}|${motivo[i] || "sin sitio"}`);
  }
  return { puestos: fuera, mal };
}
