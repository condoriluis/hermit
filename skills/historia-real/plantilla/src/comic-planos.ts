/**
 * La dirección del aspecto cómic: qué hace cada lámina, la cámara y la página en cada cuadro. No sabe de ninguna historia:
 * todo viene de `edicion.json` → `comic`, que escribe `components/comic.py` con las medidas ya en px del cuadro y los
 * tiempos ya en cuadros del video. Los puntos de un dibujo van en px del dibujo original, y un dibujo puesto en `x, y` deja
 * ahí su punto de apoyo (`ax, ay`), a `e` px de pantalla por px suyo.
 */
import { type Cam, type Capa, type Escena, H, type Hueso, type Pagina, pleno, type Post, proyecta, type V2, type Vineta, W } from "./comic-motor";
import { azar, CURVAS, type Curva, entra, golpe, lim, mezcla, pose, rebota, sale, suave } from "./comic-tiempos";

/** Lo que de una lámina puede ir de un valor a otro. `g`, el giro; `d`, la distancia; `k`, el tamaño respecto de la que la lleva. */
type Estado = { x: number; y: number; e: number; g: number; d: number; ax: number; ay: number; dobla: number; alfa: number; sy: number; k: number };
export type Tramo<E> = { f0: number; f1: number; como: Curva; a: Partial<E> };
type Gesto = { tipo: string; k: number; ritmo: number; fase: number; crece?: V2 };
type Salto = { f: number; f1?: number; como: string; k: number; dura: number };
type Junta = { p: V2; dir: V2; r: number; lat: number; largo: number; a: number; ritmo: number; fase: number; fijo: number; ve?: V2 };
type Vuelta = { x: number; y: number; rx: number; ry: number; de: number; a: number; f0: number; f1: number; viene?: number; fin: number };
export type CapaDoc = {
  id: string; tex: string; base: Estado; va: Tramo<Estado>[]; ve?: V2; voltea?: boolean; vive: Gesto[]; reacciona: Salto[]; articula: Junta[];
  sobre?: { capa: string; p: V2; sigue: number }; corre?: [number, number, number]; rodea?: Vuelta; suma?: number; tinta?: [string, number]; es: string;
};
type Punto = { capa: string; p: V2 } | V2;
type CamEstado = { x: number; y: number; z: number; g: number; yaw: number };
type CamDoc = { de: CamEstado; a: CamEstado; va: (Tramo<CamEstado> & { mira?: Punto })[] };
type Efecto = { tipo: string; f0: number; f1: number; en: Punto; que: [string, number][]; n: number; k: number; cada: number; dura: number; va: V2; tam: V2; d: number; abre: number; color: string; sem: number; tope?: number };
type Golpe = { f: number; dura: number; k: number; flash?: string; lineas?: string; en: Punto };
type Animo = { tipo: string; f0: number; f1: number; k: number; sube: number };
type Cuadro = { q: V2[]; entra: V2; mira?: Punto; z: number; sin: string[]; abre?: boolean };
export type PlanoDoc = {
  f0: number; f1: number; camara: CamDoc; capas: CapaDoc[]; efectos: Efecto[]; golpes: Golpe[]; animos: Animo[];
  vinetas?: { f: number; abre: number; cuadros: Cuadro[] }; entra: { tipo: string; f: number; va: V2; que: string; antes: number; luego: number };
};
export type ComicDoc = { planos: PlanoDoc[]; medidas: Record<string, [number, number, number, number]>; papel: string; orilla: number };

const TINTA = "#17121f";
/** Los dos tonos de cada ánimo: la sombra y la luz. */
const ANIMOS: Record<string, [string, string]> = { silueta: [TINTA, "#5fa0d8"], frio: [TINTA, "#5fa0d8"], noche: ["#0d1026", "#4f6fb0"], recuerdo: ["#2a1a14", "#e9c692"], alarma: ["#240d12", "#f0694a"], calor: ["#2a1410", "#ffc871"], veneno: ["#10201a", "#a9c65a"] };
const FLASH: Record<string, [string, string]> = { rojo: [TINTA, "#d8382a"], ambar: [TINTA, "#f8b62d"], crema: [TINTA, "#fff0d0"], azul: [TINTA, "#5fa0d8"] };
const COLOR: Record<string, string> = { tinta: TINTA, crema: "#fff0d0", rojo: "#d8382a" };

/** Los tramos uno tras otro: cada uno lleva lo que nombra desde donde estaba. Los tamaños se mezclan por su proporción. */
function sigue<E extends Record<string, number>>(base: E, va: Tramo<E>[], f: number): E {
  const o = { ...base };
  for (const t of va) {
    if (f < t.f0) continue;
    const k = CURVAS[t.como]((f - t.f0 + (t.como === "corte" ? 1 : 0)) / Math.max(1, t.f1 - t.f0));
    for (const c of Object.keys(t.a) as (keyof E)[]) {
      const [de, a] = [o[c], t.a[c] as number];
      o[c] = (c === "e" || c === "k" ? Math.exp(mezcla(Math.log(de), Math.log(a), k)) : mezcla(de, a, k)) as E[keyof E];
    }
  }
  return o;
}

export function direccion(doc: ComicDoc) {
  const med = doc.medidas;
  const caja = (t: string) => med[t] ?? [0, 0, 1, 1];
  /** El punto `a` del dibujo queda en `b` de la pantalla, a `e` px por px del dibujo; gira sobre ese punto. */
  const pon = (tex: string, a: V2, b: V2, e: number, d: number, mas: Partial<Capa> = {}): Capa => {
    const [x0, y0, x1, y1] = caja(tex);
    const [an, al] = [(x1 - x0) * e, (y1 - y0) * e];
    const [u, v] = [(a[0] - x0) / (x1 - x0), (a[1] - y0) / (y1 - y0)];
    return { tex, x: b[0] + (0.5 - u) * an, y: b[1] + (0.5 - v) * al, ancho: an, d, piv: [u, v], ...mas };
  };
  /** Dónde queda en la pantalla un punto del dibujo de una lámina ya puesta. */
  const en = (c: Capa, [x, y]: V2): V2 => {
    const [x0, y0, x1, y1] = caja(c.tex);
    const e = c.ancho! / (x1 - x0), [u, v] = c.piv!, g = c.giro ?? 0, sx = (c.sx ?? 1) * (c.voltea ? -1 : 1);
    const a = (x - x0 - u * (x1 - x0)) * e * sx, b = (y - y0 - v * (y1 - y0)) * e * (c.sy ?? 1);
    return [c.x + (u - 0.5) * c.ancho! + a * Math.cos(g) - b * Math.sin(g), c.y + (v - 0.5) * (y1 - y0) * e + a * Math.sin(g) + b * Math.cos(g)];
  };
  const s = (n: string, x: number, y: number, ancho: number, d: number, mas: Partial<Capa> = {}): Capa => ({ tex: n in med ? n : `s:${n}`, x, y, ancho, d, ...mas });

  /* ---------- las láminas ---------- */
  function lamina(c: CapaDoc, f: number, p: PlanoDoc, puestas: Map<string, Capa>): Capa[] {
    if (c.ve && (f < c.ve[0] || f >= c.ve[1])) return [];
    const t = pose(f), g = f - p.f0;
    const o = sigue(c.base, c.va, f);
    const m: Partial<Capa> = { voltea: c.voltea, alfa: o.alfa, suma: c.suma, tinta: c.tinta, t: f / 30 };
    let sx = 1, mece = 0, onda = 0, cae = o.dobla, helice = false, ola: Capa["ola"];
    for (const v of c.vive) {
      const q = t * v.ritmo + v.fase, k = v.k;
      if (v.tipo === "respira") { o.g += 0.008 * k * Math.sin(q * 1.8); o.sy *= 1 + 0.005 * k * Math.sin(q * 2.6); }
      else if (v.tipo === "flota") { o.y += 10 * k * Math.sin(q * 2.3); o.g += 0.014 * k * Math.sin(q * 1.9); onda += 0.006 * k; }
      else if (v.tipo === "cuelga") { o.g += 0.075 * k * (0.35 + 0.65 * Math.exp(-g / 150)) * Math.cos(q * 2.4); mece += 0.035 * k * Math.sin(q * 2.4 - 0.9); }
      else if (v.tipo === "camina") { const a = (f / 30) * 6 * v.ritmo + v.fase; o.x += 7 * k * Math.sin(a); o.y -= 11 * k * Math.abs(Math.sin(a)); o.g += 0.016 * k * Math.sin(a); }
      else if (v.tipo === "cabalga") { const a = (f / 30) * 13 * v.ritmo + v.fase; o.y -= 24 * k * Math.max(0, Math.sin(a)); o.g += 0.045 * k * Math.cos(a); }
      else if (v.tipo === "vibra") { o.x += 2 * k * Math.sin(f * 2.4 * v.ritmo); o.y += 3 * k * Math.sin(f * 2.1 * v.ritmo); }
      else if (v.tipo === "tiembla") { const a = 9 * k * (v.crece ? 0.3 + entra((f - v.crece[0]) / (v.crece[1] - v.crece[0]), 1.6) : 1); o.x += a * Math.sin(f * 1.9); o.y += a * Math.cos(f * 2.3); o.g += 0.02 * k * Math.sin(t * 7); }
      else if (v.tipo === "mece") { mece += 0.3 * k * Math.sin(q * 3.1); o.g += 0.008 * k * Math.sin(q * 2.2); }
      else if (v.tipo === "ondea") onda += 0.013 * k;
      else if (v.tipo === "multitud") ola = [0.022 * k, 13, 7 * v.ritmo];
      else if (v.tipo === "helice") helice = true;
    }
    for (const r of c.reacciona) {
      const q = golpe(f, r.f, r.dura), b = lim((f - r.f) / 3);
      if (r.como === "tiron") { const a = Math.exp(-Math.max(0, f - r.f) / 9) * Math.sin((f - r.f) * 0.62) * (f >= r.f ? 1 : 0); o.y += 46 * r.k * a; o.g += 0.05 * r.k * q * b; }
      else if (r.como === "salto") { o.y -= 130 * r.k * Math.sin(Math.PI * lim((f - r.f) / r.dura)); }
      else if (r.como === "encoge") { o.sy *= 1 - 0.12 * r.k * q * b; }
      else if (r.como === "sacude") { o.x += 16 * r.k * q * Math.sin(f * 2.3); o.g += 0.03 * r.k * q * Math.sin(f * 1.7); }
      else if (r.como === "tose" && f > r.f && f < (r.f1 ?? r.f)) { const a = Math.max(0, Math.sin((f - r.f) * 0.72)) ** 5; o.x += 8 * r.k * a; o.y += 12 * r.k * a; }
      else if (r.como === "asiente") { o.g += 0.06 * r.k * Math.sin(Math.PI * 2 * lim((f - r.f) / r.dura)); }
    }
    if (c.corre) { const [vx, vy, vuelta] = c.corre; o.x += vx * g; o.y += vy * g; if (vuelta) o.x = ((((o.x + vuelta / 2) % (W + vuelta)) + W + vuelta) % (W + vuelta)) - vuelta / 2; }
    if (c.rodea) {
      // La vuelta alrededor de algo: por detrás va lejos y de espaldas; al final puede venir hacia el lente.
      const r = c.rodea, u = lim((f - r.f0) / (r.f1 - r.f0)), w = r.viene === undefined ? 0 : lim((f - r.viene) / (r.fin - r.viene));
      const a = Math.PI * (mezcla(r.de, r.a, suave(u) * 0.35 + u * 0.65) + 0.12 * w), detras = Math.sin(a) > 0;
      o.d = o.d + 3.2 * Math.sin(a) - 2.75 * entra(w, 1.9);
      const k = c.base.d / o.d;
      const [X, Y] = [r.x - r.rx * Math.cos(a) - 60 * w, r.y + r.ry * Math.sin(a) + o.y - c.base.y + 250 * entra(w, 2)];
      o.x = W / 2 + (X - W / 2) * k; o.y = H / 2 + (Y - H / 2) * k; o.e *= k;
      sx = Math.max(0.3, Math.abs(Math.sin(a)) ** 0.7);
      if (!detras) m.voltea = !m.voltea;
      o.g += (detras ? 1 : -1) * -0.04;
    }
    let [x, y, e, giro, d] = [o.x, o.y, o.e, o.g, o.d];
    if (c.sobre) {
      const q = puestas.get(c.sobre.capa);
      if (!q) return [];
      const [x0, , x1] = caja(q.tex);
      const de = en(q, c.sobre.p);
      [x, y] = [de[0] + o.x, de[1] + o.y];
      e = (q.ancho! / (x1 - x0)) * o.k;
      giro = (q.giro ?? 0) * c.sobre.sigue + o.g * (q.voltea ? -1 : 1);
      d = o.d || q.d - 0.02;
      m.voltea = q.voltea; sx = q.sx ?? 1;
    }
    const huesos: Hueso[] = c.articula.map((j) => {
      const [x0, y0, x1, y1] = caja(c.tex), al = y1 - y0;
      const k = j.ve ? lim((f - j.ve[0]) / 5) * (1 - lim((f - j.ve[1]) / 5)) : 1;
      return { p: [(j.p[0] - x0) / (x1 - x0), (j.p[1] - y0) / al], dir: j.dir, a: k * (j.fijo + j.a * Math.sin(t * j.ritmo + j.fase)), r: j.r / al, lat: j.lat / al, largo: j.largo / al };
    });
    const hecha = pon(c.tex, [o.ax, o.ay], [x, y], e, d, { ...m, giro, sx, sy: o.sy, mece, onda, cae, ola, huesos });
    puestas.set(c.id, hecha);
    if (!helice) return [hecha];
    return [{ ...hecha, alfa: 0.3 }, { ...hecha, sy: 0.3 + 0.7 * Math.abs(Math.sin(f * 2.1)), alfa: f % 2 ? 1 : 0.8 }];
  }

  /* ---------- lo que salta, sale, cae y brilla ---------- */
  const donde = (q: Punto, puestas: Map<string, Capa>): V2 => { if (Array.isArray(q)) return q; const c = puestas.get(q.capa); return c ? en(c, q.p) : [W / 2, H / 2]; };
  const u = () => Math.min(W, H) / 1080;
  /** Lo que vuela se viene al lente, pero ninguna pieza mide en pantalla más que `tope`: taparía lo que pasa. `z` es la cámara. */
  const salta = (f: number, e: Efecto, [x, y]: V2, z: number): Capa[] => {
    const t = (f - e.f0) / 30;
    if (t <= 0) return [];
    return Array.from({ length: e.n }, (_, i) => {
      const a = -Math.PI / 2 + (azar(i, 11 + e.sem) - 0.5) * e.abre * 2, v = 1600 * e.k * (0.45 + azar(i, 12 + e.sem));
      const [tex, an] = e.que[i % e.que.length];
      const d = Math.max(0.9, 5 - t * (azar(i, 13 + e.sem) * 5 - 0.6), z + 0.8), [x0, y0, x1, y1] = caja(tex);
      const tope = (((e.tope ?? 0.3 * Math.min(W, H)) * (d - z)) / d) * Math.min(1, (x1 - x0) / (y1 - y0));
      return s(tex, x + Math.cos(a) * v * t, y + Math.sin(a) * v * t + 1500 * t * t, Math.min(tope, (an * e.tam[0] * 5) / d), d, { giro: azar(i, 14 + e.sem) * 6 + t * (azar(i, 15 + e.sem) - 0.5) * 20 });
    }).filter((c) => c.y < H * 1.4);
  };
  /** Bocanadas que salen de un punto: cada una nace, crece, se va y se deshace. */
  const bocanadas = (f: number, e: Efecto, p: V2): Capa[] => {
    const l: Capa[] = [];
    for (let n = 0, q = e.f0; q < e.f1; n++, q += e.cada) {
      const a = (f - q) / e.dura;
      if (a <= 0 || a >= 1) continue;
      // Se apartan según lo que miden: con un desvío fijo, un humo pequeño salía en bolas sueltas.
      const k = 1 - entra(a, 4), an = mezcla(e.tam[0], e.tam[1], sale(a)), sep = Math.min(1, an / 220);
      l.push(s(e.que[n % e.que.length][0], p[0] + e.va[0] * sale(a, 2) + (azar(n, e.sem) - 0.5) * 70 * sep, p[1] + e.va[1] * sale(a, 2) + (azar(n, e.sem + 1) - 0.5) * 50 * sep, an, e.d, { giro: n * 1.7 + a * 1.2, sx: k, sy: k }));
    }
    return l;
  };
  /** Lo que cae (o sube, con la velocidad al revés) por todo el cuadro, a distintas distancias. */
  const llueve = (f: number, e: Efecto): Capa[] => Array.from({ length: e.n }, (_, i) => {
    const d = 2.2 + azar(i, 21 + e.sem) * 6, vel = (0.7 + azar(i, 22 + e.sem) * 0.6) * (5 / d) ** 0.6, alto = H + 520;
    const gota = e.que[0][0] === "gota", [tex, an] = e.que[i % e.que.length];
    const de = azar(i, 23 + e.sem) * alto;
    const y = ((((de + e.va[1] * vel * (f - e.f0 + 400)) % alto) + alto) % alto) - 260;
    const x = ((((azar(i, 24 + e.sem) * (W + 200) + e.va[0] * vel * (f - e.f0)) % (W + 200)) + W + 200) % (W + 200)) - 100 + (gota ? 0 : Math.sin(f / 13 + i) * 34);
    const plana = gota || tex === "copo" || tex === "brasa" || tex === "mota";
    return s(tex, x, y, (an * e.tam[0] * 4.4) / d, d, plana
      ? { giro: gota ? Math.atan2(-e.va[0], e.va[1]) : 0, suma: tex === "brasa" || tex === "mota" ? 0.8 : 0, alfa: (tex === "mota" ? 0.5 + 0.4 * Math.sin(f / 7 + i * 2) : 1) * lim((f - e.f0) / 4 + 0.01) * (1 - lim((f - e.f1) / 8)) }
      : { giro: f * 0.07 * (azar(i, 25 + e.sem) - 0.5) * 3 + i, sx: Math.cos(f * (0.12 + azar(i, 26 + e.sem) * 0.12) + i), alfa: lim((f - e.f0) / 4 + 0.01) * (1 - lim((f - e.f1) / 8)) });
  });
  function efecto(e: Efecto, f: number, p: PlanoDoc, puestas: Map<string, Capa>, z: number): Capa[] {
    if (f < e.f0 || (f >= e.f1 + 40 && e.tipo !== "polvareda")) return [];
    const g = f - p.f0, [x, y] = donde(e.en, puestas), tex = e.que[0]?.[0];
    if (e.tipo === "salta") return salta(f, e, [x, y], z);
    if (e.tipo === "bocanadas") return bocanadas(f, e, [x, y]);
    if (e.tipo === "llueve") return llueve(f, e);
    if (e.tipo === "polvareda") return Array.from({ length: 11 }, (_, i) => {
      const b = lim((f - e.f0) / 24);
      return s(i % 3 ? tex : "vapor", x + (i - 5) * (40 + 78 * sale(b)) * e.k, y - azar(i, 6) * 150 * sale(b) * e.k + Math.abs(i - 5) * 12, (170 + azar(i, 7) * 190) * e.k * rebota(lim((f - e.f0 + 1) / 8)) * (1 - 0.35 * entra(b, 2)), e.d, { giro: i + b * 0.8 });
    });
    if (e.tipo === "chispazo") return [
      ...(f < e.f0 + 8 ? [s("halo", x, y, 1300 * e.k * u() * (1 - (f - e.f0) / 9), e.d, { suma: 1, alfa: 0.9 }), s("chispa", x, y, 480 * e.k * u() * rebota((f - e.f0 + 2) / 6) * (1 - entra((f - e.f0) / 8, 3)), e.d - 0.1, { giro: f * 0.4 })] : []),
      ...salta(f, { ...e, n: 16, k: 0.7 * e.k, que: [["chispa", 34]], abre: 1.5, tam: [1, 1] }, [x, y], z)];
    if (e.tipo === "aves") return Array.from({ length: e.n }, (_, i) => s(Math.floor(f / 4 + i) % 2 ? "ave0" : "ave1", x + e.va[0] * g + azar(i, 3 + e.sem) * 300, y + e.va[1] * g + azar(i, 4 + e.sem) * 200 + Math.sin(f / 9 + i) * 8, (26 + azar(i, 5 + e.sem) * 20) * e.k, e.d, { alfa: 0.85 }));
    if (e.tipo === "haces") return Array.from({ length: e.n }, (_, i) => s("haz", x + i * e.va[0], y, 200 * e.k, e.d, { giro: e.abre - i * 0.06, alfa: 0.15 + 0.08 * Math.sin(f / 10 + i * 2), suma: 1 }));
    if (e.tipo === "halo") return [s("halo", x, y, (900 + 50 * Math.sin(f / 9)) * e.k, e.d, { alfa: 0.36, suma: 1 })];
    if (e.tipo === "niebla") return Array.from({ length: e.n }, (_, i) => s("niebla", ((((azar(i, 31) * (W + 900) + g * (1.2 + azar(i, 32))) % (W + 900)) + W + 900) % (W + 900)) - 450, y + (azar(i, 33) - 0.5) * 120, (1150 + azar(i, 34) * 700) * e.k, e.d - azar(i, 35) * 2, { alfa: 0.62 }));
    return [];
  }

  /* ---------- lo que tapa el cuadro para pasar de un plano a otro ---------- */
  function tapa(p: PlanoDoc, f: number): Capa[] {
    const { tipo, f: corte, que, antes, luego } = p.entra, q = f - corte;
    if ((tipo !== "nube" && tipo !== "tapa") || q < -antes || q > luego) return [];
    const mayor = Math.max(W, H);
    if (tipo === "nube") {
      const k = q < 0 ? sale((q + antes) / antes, 2) : 1 - entra((q + 1) / luego, 1.6);
      // Cuatro en las esquinas: el corte no se ve por ningún lado.
      const orillas = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y], i) => s(que, W * x + (q > 0 ? q * 30 * (x * 2 - 1) : (1 - k) * 400 * (x * 2 - 1)), H * y + (q > 0 ? q * 34 * (y * 2 - 1) : 0), mayor * 0.5 * k, 1.55, { giro: i * 1.9 }));
      return orillas.concat(Array.from({ length: 18 }, (_, i) => {
        const a = azar(i, 91) * 6.28, b = i * 2.4, r = Math.sqrt((i + 0.5) / 18);
        return s(que, W / 2 + Math.cos(H > W ? a : b) * r * W * 0.52 + (q > 0 ? q * 26 * Math.cos(a) : (1 - k) * 500 * Math.cos(a)), H / 2 + Math.sin(H > W ? b : a) * r * H * 0.5 + (q > 0 ? q * 30 * Math.sin(b) : 0), mayor * 0.52 * k * (0.85 + 0.4 * azar(i, 92)), 1.5, { giro: i + q * 0.02 });
      }));
    }
    const k = q < 0 ? entra((q + antes) / antes, 2.6) : 1, w = lim((q + antes) / antes);
    return [s(que, q < 0 ? mezcla(W * 0.23, W / 2, w) : W / 2 + q * 30, q < 0 ? mezcla(H * 0.91, H * 0.47, sale(w, 2)) : H * 0.47 - entra(q / luego, 1.5) * H * 1.35, mezcla(W * 0.11, mayor * 2.03, k), 1.2, { giro: -1.6 + (q + antes) * 0.13 })];
  }

  /* ---------- la cámara ---------- */
  /** La cámara puesta frente a un punto de una lámina a la distancia `d`. */
  const frente = ([x, y]: V2, d: number): V2 => [((x - W / 2) * d) / 5, ((y - H / 2) * d) / 5];
  function camara(p: PlanoDoc, f: number, puestas: Map<string, Capa>): Cam {
    const k = suave((f - p.f0) / (p.f1 - p.f0)), { de, a } = p.camara;
    const o = { x: mezcla(de.x, a.x, k), y: mezcla(de.y, a.y, k), z: mezcla(de.z, a.z, k), g: mezcla(de.g, a.g, k), yaw: mezcla(de.yaw, a.yaw, k) };
    for (const t of p.camara.va) {
      if (f < t.f0) continue;
      const r = (f - t.f0 + (t.como === "corte" ? 1 : 0)) / Math.max(1, t.f1 - t.f0), q = CURVAS[t.como](r), lleva: Partial<CamEstado> = { ...t.a };
      if (t.mira) { const d = Array.isArray(t.mira) ? 5 : (puestas.get(t.mira.capa)?.d ?? 5); [lleva.x, lleva.y] = frente(donde(t.mira, puestas), d); lleva.yaw = 0; }
      for (const c of Object.keys(lleva) as (keyof CamEstado)[]) o[c] = mezcla(o[c], lleva[c]!, t.mira && c !== "z" && t.como !== "corte" ? suave(r * 1.3) : q);
    }
    for (const g of p.golpes) { const q = golpe(f, g.f, g.dura) * g.k; o.z += 0.25 * q; o.g += 0.03 * q * (g.f % 2 ? 1 : -1); }
    return { x: o.x, y: o.y, z: o.z, giro: o.g, yaw: o.yaw };
  }

  function escena(i: number, f: number, cam?: (puestas: Map<string, Capa>) => Cam, sin: string[] = []): { escena: Escena; puestas: Map<string, Capa> } {
    const p = doc.planos[i], puestas = new Map<string, Capa>();
    const capas = p.capas.flatMap((c) => { const l = lamina(c, f, p, puestas); return sin.includes(c.id) ? [] : l; });
    const nivel = camara(p, f, puestas);
    capas.push(...p.efectos.flatMap((e) => efecto(e, f, p, puestas, nivel.z ?? 0)));
    capas.push(...tapa(p, f), ...(doc.planos[i + 1] ? tapa(doc.planos[i + 1], f) : []));
    return { escena: { cam: cam ? cam(puestas) : nivel, capas: capas.map((c, n) => ({ c, n })).sort((a, b) => b.c.d - a.c.d || a.n - b.n).map((q) => q.c) }, puestas };
  }

  /* ---------- la página ---------- */
  const mueve = (q: V2[], x: number, y: number): V2[] => q.map(([a, b]) => [a + x, b + y]);
  const medio = (q: V2[]): V2 => [q.reduce((n, p) => n + p[0], 0) / 4 - W / 2, q.reduce((n, p) => n + p[1], 0) / 4 - H / 2];
  const cual = (f: number) => { let i = doc.planos.length - 1; while (i && f < doc.planos[i].f0) i--; return i; };
  const silueta = (p: PlanoDoc, f: number) => p.animos.some((a) => a.tipo === "silueta" && f >= a.f0 && f < a.f1);
  /** Un plano como se ve en `f`: entero, en silueta o repartido en sus viñetas. */
  function vinetas(i: number, f: number): Vineta[] {
    const p = doc.planos[i], v = p.vinetas;
    const entera: Vineta = { escena: escena(i, f).escena, tinta: silueta(p, f) ? [...ANIMOS.silueta, 1] : undefined };
    if (!v || f < v.f || f >= v.abre + 11) return [entera];
    const ab = suave((f - v.abre + 1) / 10), g = f - v.f;
    const orden = v.cuadros.map((c, n) => ({ c, n })).sort((a, b) => Number(!!a.c.abre) - Number(!!b.c.abre));
    return [{ ...entera, tinta: [...ANIMOS.silueta, 1] }, ...orden.map(({ c, n }): Vineta => {
      const falta = 1 - sale((g + 3 - n * 4) / 8), cx: V2 = [c.entra[0] * falta, c.entra[1] * falta], m = medio(c.q), k = c.abre ? ab : 0;
      const vista = escena(i, f, (puestas) => {
        const d = c.mira && !Array.isArray(c.mira) ? (puestas.get(c.mira.capa)?.d ?? 5) : 5, [x, y] = c.mira ? frente(donde(c.mira, puestas), d) : [0, 0];
        const de: Cam = { x: x + (n % 2 ? g : -g) * 0.8, y, z: c.z + g * 0.006, yaw: 0, giro: 0 };
        if (!k) return de;
        const a = camara(p, f, puestas);
        return { x: mezcla(de.x!, a.x!, k), y: mezcla(de.y!, a.y!, k), z: mezcla(de.z!, a.z!, k), yaw: a.yaw! * k, giro: a.giro! * k };
      }, c.sin).escena;
      const q = c.q.map((z, j): V2 => [mezcla(z[0], pleno()[j][0], k), mezcla(z[1], pleno()[j][1], k)]);
      return { escena: vista, q: mueve(q, ...cx), borde: 9, corre: [cx[0] + m[0] * (1 - k), cx[1] + m[1] * (1 - k)] };
    })];
  }

  function pagina(f: number): Pagina {
    const i = cual(f), p = doc.planos[i], post: Post = { t: f / 30, orilla: doc.orilla };
    let v = vinetas(i, f);
    // De un plano a otro: el que entra manda, aunque todavía se vea el de antes.
    for (const n of [i, i + 1]) {
      const q = doc.planos[n]?.entra;
      if (!n || !q || f < q.f - q.antes || f >= q.f + q.luego) continue;
      const k = (f - q.f + q.antes) / (q.antes + q.luego);
      if (q.tipo === "rompe") {
        const e = entra(k, 2), P = pleno(), a: V2[] = [[P[0][0], H * 0.656], [P[1][0], H * 0.458]], lejos = H * 0.78, vieja = vinetas(n - 1, f)[0], lado = Math.sign(q.va[0]) || 1;
        v = [vinetas(n, f)[0], { ...vieja, q: mueve([[P[0][0], -400], [P[1][0], -400], a[1], a[0]], -260 * e * lado, -lejos * e - 14), borde: 9, roto: 70, corre: [-260 * e * lado, -lejos * e] },
          { ...vieja, q: mueve([a[0], a[1], [P[2][0], H + 480], [P[3][0], H + 480]], 260 * e * lado, lejos * e + 14), borde: 9, roto: 70, corre: [260 * e * lado, lejos * e] }];
      }
      if (q.tipo === "puntos") v = [vinetas(n - 1, Math.min(f, q.f))[0], { ...vinetas(n, f)[0], puntos: lim(k, 0.001, 0.999) }];
      if (q.tipo === "barrido") { const b = f < q.f ? entra((f - q.f + 7) / 7, 2) : 1 - sale((f - q.f + 1) / 7, 2); post.barre = [q.va[0] * b, q.va[1] * b]; }
      if (q.tipo === "pagina") {
        // La viñeta vieja sale y la nueva la empuja, con su borde de tinta entre las dos.
        const e = suave(k), P = pleno(), [x, y] = [q.va[0] * (W + 180), q.va[1] * (H + 180)];
        v = [{ ...vinetas(n - 1, f)[0], q: mueve(P, x * e, y * e), borde: 14, corre: [x * e, y * e] }, { ...vinetas(n, f)[0], q: mueve(P, x * (e - 1), y * (e - 1)), borde: 14, corre: [x * (e - 1), y * (e - 1)] }];
      }
    }
    let G = 0;
    const puestas = () => escena(i, f).puestas;
    for (const g of p.golpes) {
      G += golpe(f, g.f, g.dura) * g.k;
      if (g.flash && f >= g.f && f < g.f + (g.k > 1.2 ? 3 : 1)) post.flash = [...(f < g.f + 2 ? FLASH[g.flash] : FLASH.crema), 1];
      if (g.lineas && f >= g.f && f < g.f + 20) { const [x, y] = donde(g.en, puestas()); post.lineas = [x, y, 0.8 * (1 - lim((f - g.f) / 20)), COLOR[g.lineas]]; }
    }
    if (G > 0.01) { post.tiembla = [Math.sin(f * 2.7) * 0.014 * G, Math.cos(f * 3.3) * 0.01 * G]; post.zafa = 9 * G; }
    for (const e of p.efectos) if (e.tipo === "velocidad" && f >= e.f0 && f < e.f1 && !post.lineas) { const [x, y] = donde(e.en, puestas()); post.lineas = [x, y, 0.5 * e.k * lim((f - e.f0) / 8), COLOR[e.color]]; }
    // Un empujón de la cámara corre la imagen un instante.
    for (const t of p.camara.va) if (t.mira && t.f1 - t.f0 <= 12 && f > t.f0 && f < t.f1) { const a = suave((f - t.f0) / (t.f1 - t.f0)), z = 4 * a * (1 - a); post.barre = [0.07 * z, 0.05 * z]; }
    // Y una lámina que se viene de golpe al lente, también.
    for (const c of p.capas) for (const t of c.va) if (t.a.e && t.a.e > 1.8 * c.base.e && t.f1 - t.f0 <= 12 && f > t.f0 && f < t.f1) { const a = suave((f - t.f0) / (t.f1 - t.f0)), z = 4 * a * (1 - a); post.barre = [0.07 * z, 0.05 * z]; }
    for (const a of p.animos) if (a.tipo !== "silueta" && f >= a.f0 && f < a.f1) post.duo = [...ANIMOS[a.tipo], a.k * (a.sube ? Math.min(1, Math.floor((f - a.f0) / (a.sube / 4) + 1) / 4) : 1)];
    return { vinetas: v, post, papel: doc.papel };
  }
  /** Dónde cae en la pantalla un punto de una lámina, con la cámara de ese cuadro: lo siguen los rótulos que cuelgan de algo. */
  function punto(f: number, capa: string, p: V2): V2 | null {
    const i = cual(f), { escena: e, puestas } = escena(i, f), c = puestas.get(capa);
    return c ? proyecta(e.cam, ...en(c, p), c.d) : null;
  }
  return { pagina, punto };
}
