/**
 * Qué se ve en cada cuadro. El director (`components/director.py`) deja un plan: el valor de cada variable y de cada canal en
 * sus cuadros clave, los planos de la cámara y los cortes. De ahí sale el estado entero del objeto en el cuadro `f`, y con las
 * mismas cuentas `scripts/rotular.mjs` busca el sitio de cada rótulo. Son funciones puras: lo que se revisa es lo que se dibuja.
 */
import { encuadra, ejes, proyecta, type Camara, type Hueco } from "./camara.ts";
import type { V3 } from "./formas.ts";
import { apartada, conVariante, esquinas, latido, postura, punto, todas, type M4, type Objeto } from "./mecanismo.ts";
import { CELDA, type Mapa } from "./vista.ts";

export type Cajas = Record<string, { min: V3; max: V3; cerco?: V3[] }>;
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
  if (f <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) {
    const [f1, v1, pareja] = ks[i];
    if (f > f1) continue;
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
      ps.push(...esquinas(b.objeto, this.cajas, b.posturas, b.abre, this.ancho, ids.length ? ids : suyas));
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
    const ps = esquinas(e.objeto, this.cajas, e.posturas, e.abre, this.ancho, this.seVen(e));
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

type P2 = [number, number];
export type Caja = [number, number, number, number]; // x, y, ancho, alto
/** `punto`: un sitio de una pieza con su radio (el ventrículo, la línea de corte), en vez de la pieza entera. */
export type Rotulo = { id: string; f0: number; f1: number; w: number; h: number; pieza: string; punto?: [number, number, number, number] };
export type Puesto = { id: string; x: number; y: number; ancla: V3 };
export type Ve = (f: number) => { e: Estado; m: Mapa };

const juntas = (a: Caja, b: Caja, aire: number) => a[0] < b[0] + b[2] + aire && b[0] < a[0] + a[2] + aire && a[1] < b[1] + b[3] + aire && b[1] < a[1] + a[3] + aire;
/** De la caja sale el hilo por su borde más cercano. */
export const orilla = ([x, y, w, h]: Caja, [px, py]: P2): P2 => [Math.min(x + w, Math.max(x, px)), Math.min(y + h, Math.max(y, py))];
function cruza(a: P2, b: P2, c: P2, d: P2): boolean {
  const g = (o: P2, p: P2, q: P2) => Math.sign((p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]));
  return g(a, b, c) * g(a, b, d) < 0 && g(c, d, a) * g(c, d, b) < 0;
}
const AIRE = 18;
/** Lo que un rótulo deja entre él y su pieza, y lo más que puede tapar de otra que también se nombra. */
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
 * pieza que nombra en ningún cuadro de los que dura; y, si se puede, fuera del objeto. Su hilo cuelga de un punto de la pieza
 * que se ve de verdad. Lo que no encuentra sitio vuelve en `mal`.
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
    const dentro = ({ en }: { en: P2[] }) => en.every(([x, y]) => x > 24 && y > 24 && x < plan.ancho - 24 && y < plan.alto - 24);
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
  let menuda = (_: number) => false;
  const menudas = vistas.map(({ m }, k) => {
    const cuantas = new Map<number, number>();
    for (const q of m.quien) cuantas.set(q, (cuantas.get(q) ?? 0) + 1);
    if (k === 1) menuda = (c) => (cuantas.get(m.quien[c]) ?? Infinity) < w * h * 0.09 && m.quien[c] >= 0;
    return sumas(w, h, (c) => m.quien[c] >= 0 && (cuantas.get(m.quien[c]) ?? 0) < w * h * 0.09);
  });

  type Sitio = { caja: Caja; ancla: number; coste: number };
  const puestos: (Sitio | null)[] = tanda.map(() => null);
  const busca = (i: number): Sitio | null => {
    const r = tanda[i];
    let mejor: Sitio | null = null;
    const otros = puestos.flatMap((p, k) => (p && k !== i ? [{ p, k }] : []));
    for (let y = libre[1]; y + r.h <= libre[1] + libre[3]; y += 16)
      for (let x = libre[0]; x + r.w <= libre[0] + libre[2]; x += 16) {
        const caja: Caja = [x, y, r.w, r.h];
        let ancla = 0;
        let cerca = Infinity;
        for (const [k, { en }] of anclas[i].entries()) {
          const [ox, oy] = orilla(caja, en[1]);
          const d = Math.hypot(en[1][0] - ox, en[1][1] - oy);
          if (d < cerca) [cerca, ancla] = [d, k];
        }
        let coste = cerca + Math.max(0, 70 - cerca) * 4;
        if (mejor && coste >= mejor.coste) continue;
        if (ocupado.some((o) => juntas(caja, o, AIRE)) || otros.some((o) => juntas(caja, o.p.caja, AIRE))) continue;
        if (propio[i].some((s) => s(caja, MARGEN) > 0)) continue;
        let tapa = 0;
        for (const o of otros) for (const s of propio[o.k]) tapa = Math.max(tapa, s(caja, 4));
        if (tapa > 0.1) continue;
        coste += tapa * 3000;
        for (const [k] of vistas.entries()) coste += (algo[k](caja) * 700 + menudas[k](caja) * 1500) / vistas.length;
        if (mejor && coste >= mejor.coste) continue;
        const b = anclas[i][ancla].en[1];
        const a = orilla(caja, b);
        // El hilo tampoco pasa por encima de las piezas pequeñas de los demás.
        const largo = Math.hypot(a[0] - b[0], a[1] - b[1]);
        for (let s = CELDA; s < largo; s += CELDA) {
          const c = Math.floor((b[1] + ((a[1] - b[1]) * s) / largo) / CELDA) * w + Math.floor((b[0] + ((a[0] - b[0]) * s) / largo) / CELDA);
          if (menuda(c) && !manchas[i][1](c)) coste += 45;
        }
        for (const o of otros) {
          const suyo = anclas[o.k][o.p.ancla].en[1];
          const sale = orilla(o.p.caja, suyo);
          if (cruza(a, b, sale, suyo)) coste += 900;
          const [ox, oy, ow, oh] = o.p.caja;
          if (cruza(a, b, [ox, oy], [ox + ow, oy + oh]) || cruza(a, b, [ox + ow, oy], [ox, oy + oh])) coste += 1500;
          if (cruza(sale, suyo, [x, y], [x + r.w, y + r.h]) || cruza(sale, suyo, [x + r.w, y], [x, y + r.h])) coste += 1500;
        }
        if (!mejor || coste < mejor.coste) mejor = { caja, ancla, coste };
      }
    return mejor;
  };
  // Primero los más anchos, que tienen menos sitio; luego se recolocan sabiendo dónde quedó cada otro.
  const orden = tanda.map((_, i) => i).filter((i) => !motivo[i]).sort((a, b) => tanda[b].w - tanda[a].w);
  for (let vuelta = 0; vuelta < 3; vuelta++)
    for (const i of orden) {
      puestos[i] = null;
      puestos[i] = busca(i);
    }
  const fuera: Puesto[] = [];
  for (const [i, p] of puestos.entries()) {
    if (p) fuera.push({ id: tanda[i].id, x: p.caja[0], y: p.caja[1], ancla: anclas[i][p.ancla].p });
    else mal.push(`${tanda[i].id}|${motivo[i] || "sin sitio"}`);
  }
  return { puestos: fuera, mal };
}
