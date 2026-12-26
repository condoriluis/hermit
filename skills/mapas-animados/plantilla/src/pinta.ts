// Quien dibuja el mapa, en un lienzo: el mar, la tierra, las fronteras y lo que pasa encima. Las cuentas están en
// `mapa.ts`. Cada aspecto es otra manera de dibujar lo mismo: `atlas` es un grabado sobre papel, `noche` una tierra de
// puntos de luz y `cartel` papel recortado. Los bandos y los territorios se distinguen por el color y también por su trama.
import {
  camaraEn,
  comparacionEn,
  deshace,
  frenteEn,
  largos,
  llega,
  presencia,
  proyecta,
  puntoEn,
  rutaEn,
  territorioEn,
  tope,
  type Camara,
  type Geometria,
  type Mapa,
  type Territorio,
} from "./mapa";
import { ICONOS } from "./viajeros";

export type Aspecto = "atlas" | "noche" | "cartel";
type Ctx = CanvasRenderingContext2D;
type Trazo = { p: Float32Array; c: [number, number, number, number] };
type Paleta = Record<"mar" | "mar2" | "tierra" | "costa" | "raya" | "tinta" | "luz" | "claro" | "c0" | "c1" | "c2" | "n0" | "n1" | "n2" | "disputa", string>;

const caja = (p: Float32Array): [number, number, number, number] => {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    a = Math.min(a, p[i]);
    c = Math.max(c, p[i]);
    b = Math.min(b, p[i + 1]);
    d = Math.max(d, p[i + 1]);
  }
  return [a, b, c, d];
};
const trazo = (p: Float32Array): Trazo => ({ p, c: caja(p) });

function suelta(v: number[], q: number): Trazo {
  const p = new Float32Array(v.length);
  let [x, y] = [0, 0];
  for (let i = 0; i < v.length; i += 2) {
    x += v[i];
    y += v[i + 1];
    p[i] = x / q;
    p[i + 1] = y / q;
  }
  return trazo(p);
}

/** Las tramas de los tres colores: la dirección de sus rayas en el plano. */
const TRAMAS: [number, number][] = [
  [1, 1],
  [1, -1],
  [0, 1],
];

/** Los cuadros que tarda en asomar un territorio, antes de su momento. */
const ASOMA = 8;

export class Pintor {
  private tierra: Trazo[];
  private costas: Trazo[];
  private fronteras: Trazo[];
  private disputas: Trazo[][];
  private formas: Trazo[][][];
  private lienzos = new Map<string, HTMLCanvasElement>();
  private grano: HTMLCanvasElement | null = null;
  private rutas: { ls: number[] }[];
  private p: Paleta;

  constructor(
    private m: Mapa,
    g: Geometria,
    private aspecto: Aspecto,
    private w: number,
    private h: number,
    estilo: CSSStyleDeclaration,
  ) {
    const de = (vs: number[][]) => vs.map((v) => suelta(v, g.q));
    this.tierra = de(g.tierra);
    this.costas = de(g.costas);
    this.fronteras = de(g.fronteras);
    this.disputas = g.disputas.map((z) => z.poligonos.flatMap(de));
    this.formas = g.formas.map((f) => f.map(de));
    this.rutas = m.rutas.map((r) => ({ ls: largos(r.ps) }));
    const v = (n: string) => estilo.getPropertyValue(`--${n}`).trim();
    this.p = Object.fromEntries(["mar", "mar2", "tierra", "costa", "raya", "tinta", "luz", "claro", "c0", "c1", "c2", "n0", "n1", "n2", "disputa"].map((n) => [n, v(n)])) as Paleta;
  }

  private lienzo(nombre: string): Ctx {
    let l = this.lienzos.get(nombre);
    if (!l) {
      l = document.createElement("canvas");
      l.width = this.w;
      l.height = this.h;
      this.lienzos.set(nombre, l);
    }
    const c = l.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.setLineDash([]);
    c.lineJoin = c.lineCap = "round";
    c.shadowBlur = 0;
    c.clearRect(0, 0, this.w, this.h);
    return c;
  }

  /** Lo que se ve del plano, con su margen. */
  private ventana(c: Camara): [number, number, number, number] {
    const q = [
      [-80, -80],
      [this.w + 80, -80],
      [-80, this.h + 80],
      [this.w + 80, this.h + 80],
    ].map(([x, y]) => deshace(c, this.w, this.h, x, y));
    return [Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1])), Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1]))];
  }

  /** Añade unos trazos al camino, por cada vuelta del mundo en que se ven. */
  private camino(x: Ctx, c: Camara, ts: Trazo[], cierra = true) {
    const v = this.ventana(c);
    const [sen, cos] = [Math.sin(c.t), Math.cos(c.t)];
    const [mx, my] = [this.w / 2, this.h / 2];
    for (const t of ts) {
      if (t.c[3] < v[1] || t.c[1] > v[3]) continue;
      for (let k = Math.ceil((v[0] - t.c[2]) / 360); k * 360 + t.c[0] <= v[2]; k++) {
        const ox = k * 360 - c.x;
        let [ax, ay] = [1e9, 1e9];
        for (let i = 0; i < t.p.length; i += 2) {
          const dy = (c.y - t.p[i + 1]) * c.s;
          const w = 1900 / Math.max(380, 1900 - dy * sen);
          const px = mx + (t.p[i] + ox) * c.s * w;
          const py = my + dy * cos * w;
          if (!i) x.moveTo(px, py);
          else if (Math.abs(px - ax) + Math.abs(py - ay) < 0.8 && i < t.p.length - 2) continue;
          else x.lineTo(px, py);
          [ax, ay] = [px, py];
        }
        if (cierra) x.closePath();
      }
    }
  }

  private punto(c: Camara, x: number, y: number): [number, number] {
    return proyecta(c, this.w, this.h, x + 360 * Math.round((c.x - x) / 360), y);
  }

  /** Una línea suelta del plano, por la vuelta del mundo que toca. */
  private linea(x: Ctx, c: Camara, ps: number[], de = 0, a = Infinity, ls?: number[]) {
    const gira = 360 * Math.round((c.x - ps[0]) / 360);
    const v = this.ventana(c);
    const [min, max] = [Math.min(...ps.filter((_, i) => i % 2 === 0)), Math.max(...ps.filter((_, i) => i % 2 === 0))];
    for (const g of [gira - 360, gira, gira + 360]) {
      if (max + g < v[0] || min + g > v[2]) continue;
      let puesto = false;
      const pon = (px: number, py: number) => {
        const [sx, sy] = proyecta(c, this.w, this.h, px + g, py);
        if (puesto) x.lineTo(sx, sy);
        else x.moveTo(sx, sy);
        puesto = true;
      };
      if (!ls) for (let i = 0; i < ps.length; i += 2) pon(ps[i], ps[i + 1]);
      else {
        pon(...puntoEn(ps, ls, de));
        for (let i = 0; i < ls.length; i++) if (ls[i] > de && ls[i] < a) pon(ps[i * 2], ps[i * 2 + 1]);
        pon(...puntoEn(ps, ls, Math.min(a, ls[ls.length - 1])));
      }
    }
  }

  /** El paso de una cuadrícula que en pantalla mide de `min` a su doble, y cuánto se ven las de en medio. */
  private paso(c: Camara, min: number): [number, number] {
    const nivel = Math.ceil(Math.log2(min / c.s));
    const g = 2 ** nivel;
    return [g, tope((g * c.s - min) / (min * 0.6))];
  }

  /** Rayas del plano, que se mueven con él. */
  private rayas(x: Ctx, c: Camara, [a, b]: [number, number], min: number, color: string, grueso: number, alfa: number) {
    const v = this.ventana(c);
    const [g, medias] = this.paso(c, min);
    // Las rectas a·x + b·y = n·g: cada una, de un borde al otro de lo que se ve.
    const [e0, e1, e2, e3] = [a * v[0] + b * v[1], a * v[0] + b * v[3], a * v[2] + b * v[1], a * v[2] + b * v[3]];
    const [desde, hasta] = [Math.ceil(Math.min(e0, e1, e2, e3) / g), Math.floor(Math.max(e0, e1, e2, e3) / g)];
    x.strokeStyle = color;
    for (const par of [true, false]) {
      x.globalAlpha = par ? alfa : alfa * medias;
      x.lineWidth = grueso;
      x.beginPath();
      for (let n = desde; n <= hasta; n++) {
        if ((n % 2 === 0) !== par) continue;
        const d = n * g;
        const [p, q]: [number, number][] = a ? [[(d - b * v[1]) / a, v[1]], [(d - b * v[3]) / a, v[3]]] : [[v[0], d / b], [v[2], d / b]];
        x.moveTo(...proyecta(c, this.w, this.h, p[0], p[1]));
        x.lineTo(...proyecta(c, this.w, this.h, q[0], q[1]));
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  }

  /** Los puntos de luz de `noche`, clavados al mapa. */
  private puntos(x: Ctx, c: Camara, color: string) {
    const v = this.ventana(c);
    const [g, medias] = this.paso(c, 11);
    x.fillStyle = color;
    for (const par of [true, false]) {
      x.beginPath();
      for (let j = Math.ceil(v[1] / g); j * g <= v[3]; j++)
        for (let i = Math.ceil(v[0] / g); i * g <= v[2]; i++) {
          if ((i % 2 === 0 && j % 2 === 0) !== par) continue;
          const [px, py] = proyecta(c, this.w, this.h, i * g, j * g);
          if (px < -9 || py < -9 || px > this.w + 9 || py > this.h + 9) continue;
          const r = 3.6 * (par ? 1 : medias);
          if (r < 0.4) continue;
          x.moveTo(px + r, py);
          x.arc(px, py, r, 0, 7);
        }
      x.fill();
    }
  }

  private copia(nombre: string, de: Ctx, color: string): Ctx {
    const x = this.lienzo(nombre);
    x.drawImage(de.canvas, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = color;
    x.fillRect(0, 0, this.w, this.h);
    x.globalCompositeOperation = "source-atop";
    return x;
  }

  /** El borde de una mancha: ella misma corrida `r` píxeles a cada lado, menos ella. */
  private borde(nombre: string, de: Ctx, r: number, color: string): Ctx {
    const x = this.lienzo(nombre);
    for (let i = 0; i < 12; i++) x.drawImage(de.canvas, Math.cos((i * Math.PI) / 6) * r, Math.sin((i * Math.PI) / 6) * r);
    x.globalCompositeOperation = "destination-out";
    x.drawImage(de.canvas, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = color;
    x.fillRect(0, 0, this.w, this.h);
    return x;
  }

  /** La mancha de una forma. */
  private forma(x: Ctx, c: Camara, n: number) {
    x.beginPath();
    this.camino(x, c, this.formas[n].flat());
  }

  /** Crece o se retira: lo que hay de `desde` ensanchado `r` grados, dentro de `en`. */
  private ensancha(x: Ctx, c: Camara, en: number, desde: number, r: number, semillas: [number, number][]) {
    x.save();
    this.forma(x, c, en);
    x.clip("evenodd");
    x.fillStyle = x.strokeStyle = "#000";
    if (desde >= 0) {
      this.forma(x, c, desde);
      x.fill("evenodd");
      if (r > 0) {
        x.lineWidth = r * c.s * 2;
        x.stroke();
      }
    }
    if (r > 0)
      for (const [a, b] of semillas) {
        x.beginPath();
        const [px, py] = this.punto(c, a, b);
        x.arc(px, py, r * c.s * 1.05, 0, 7);
        x.fill();
      }
    x.restore();
  }

  private franja: Ctx | null = null;

  /** Una mancha, hasta la costa de verdad: las fronteras de otro tiempo van más simples que ella y dejarían mar en medio. */
  private aLaCosta(x: Ctx, c: Camara, tierra: Ctx) {
    const r = Math.min(20, 0.2 * c.s);
    if (r > 0.7) {
      if (!this.franja) {
        this.franja = this.lienzo("franja");
        this.franja.beginPath();
        this.camino(this.franja, c, this.costas, false);
        this.franja.lineWidth = r * 2.4;
        this.franja.stroke();
      }
      const d = this.lienzo("dilata");
      for (let i = 0; i < 8; i++) d.drawImage(x.canvas, Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
      d.globalCompositeOperation = "destination-in";
      d.drawImage(this.franja.canvas, 0, 0);
      x.drawImage(d.canvas, 0, 0);
    }
    x.globalCompositeOperation = "destination-in";
    x.drawImage(tierra.canvas, 0, 0);
    x.globalCompositeOperation = "source-over";
  }

  private vestir(x: Ctx, c: Camara, m: Ctx, color: number, alfa: number, viva_: number) {
    // De apagado (0) a encendido (1).
    const entre = (a: number, b: number) => a + (b - a) * viva_;
    const [tinta, viva] = [[this.p.c0, this.p.c1, this.p.c2][color], [this.p.n0, this.p.n1, this.p.n2][color]];
    if (this.aspecto === "atlas") {
      const s = this.copia("viste", m, tinta);
      this.rayas(s, c, TRAMAS[color], 9, this.p.tinta, 1.5, 0.5);
      x.globalAlpha = alfa * entre(0.3, 0.62);
      x.globalCompositeOperation = "multiply";
      x.drawImage(s.canvas, 0, 0);
      x.globalCompositeOperation = "source-over";
      x.globalAlpha = alfa * entre(0.4, 1);
      x.drawImage(this.borde("borde", m, 3.2, tinta).canvas, 0, 0);
    } else if (this.aspecto === "noche") {
      const s = this.copia("viste", m, tinta);
      x.globalAlpha = alfa * entre(0.12, 0.26);
      x.drawImage(s.canvas, 0, 0);
      const luces = this.lienzo("luces");
      this.puntos(luces, c, viva);
      luces.globalCompositeOperation = "destination-in";
      luces.drawImage(m.canvas, 0, 0);
      if (color) {
        luces.globalCompositeOperation = "source-atop";
        this.rayas(luces, c, TRAMAS[color], 24, tinta, 7, 0.85);
      }
      x.globalAlpha = alfa * entre(0.45, 1);
      x.drawImage(luces.canvas, 0, 0);
      const b = this.borde("borde", m, 2.4, viva);
      if (viva_ > 0) {
        x.save();
        x.globalAlpha *= viva_;
        x.shadowColor = tinta;
        x.shadowBlur = 26;
        x.drawImage(b.canvas, 0, 0);
        x.restore();
      }
      x.drawImage(b.canvas, 0, 0);
    } else {
      x.globalAlpha = alfa * 0.32 * viva_;
      if (viva_ > 0) x.drawImage(this.copia("sombra", m, this.p.tinta).canvas, 5, 9);
      const s = this.copia("viste", m, tinta);
      this.rayas(s, c, TRAMAS[color], 30, this.p.claro, 9, 0.2);
      x.globalAlpha = alfa * entre(0.45, 1);
      x.drawImage(s.canvas, 0, 0);
      x.drawImage(this.borde("borde", m, 2.6, this.p.claro).canvas, 0, 0);
    }
    x.globalAlpha = 1;
  }

  private territorio(x: Ctx, c: Camara, tierra: Ctx, t: Territorio, f: number) {
    const e = territorioEn(t, Math.max(f, t.f0));
    if (!e) return;
    const { antes, etapa, k } = e;
    // La primera forma ya estaba ahí: aparece entera, y asoma antes de que empiece su momento para estar puesta en su primer
    // cuadro. Crecer desde un punto diría que la acaba de ganar.
    const alfa = f < t.f0 ? tope(1 - (t.f0 - f) / ASOMA) : presencia(f, t.f0, t.f1, 10, t.sigue ? 0 : 9, true);
    const [va, venia] = [t.apagado ? 0 : 1, t.venia ? 0 : 1];
    const viva = t.viene ? venia + (va - venia) * tope((f - t.f0) / 14) : va;
    if (alfa <= 0) return;
    const m = this.lienzo("mancha");
    if (k >= 1 || antes < 0) {
      this.forma(m, c, etapa.forma);
      m.fill("evenodd");
    } else {
      this.ensancha(m, c, etapa.forma, antes, etapa.sube.r * k, etapa.sube.semillas);
      if (etapa.baja.r) this.ensancha(m, c, antes, etapa.forma, etapa.baja.r * (1 - k), etapa.baja.semillas);
    }
    this.aLaCosta(m, c, tierra);
    // Lo que se perdió queda un momento marcado, y se va.
    const perdido = etapa.baja.r && antes >= 0 ? tope(1 - (f - etapa.b) / 50) : 0;
    if (perdido > 0 && k > 0) {
      const p = this.lienzo("perdido");
      this.forma(p, c, antes);
      p.fill("evenodd");
      this.aLaCosta(p, c, tierra);
      p.globalCompositeOperation = "destination-out";
      p.drawImage(m.canvas, 0, 0);
      const s = this.lienzo("rayado");
      this.rayas(s, c, TRAMAS[(t.color + 1) % 3], 12, [this.p.c0, this.p.c1, this.p.c2][t.color], 3, 0.8);
      s.globalCompositeOperation = "destination-in";
      s.drawImage(p.canvas, 0, 0);
      x.globalAlpha = perdido * alfa;
      x.drawImage(s.canvas, 0, 0);
      x.globalAlpha = 1;
    }
    this.vestir(x, c, m, t.color, alfa, viva);
    // Lo ganado brilla mientras llega.
    const nuevo = antes >= 0 && etapa.sube.r ? (k < 1 ? 1 : tope(1 - (f - etapa.b) / 18)) : 0;
    if (nuevo > 0) {
      const q = this.lienzo("viejo");
      this.forma(q, c, antes);
      q.fill("evenodd");
      m.globalCompositeOperation = "destination-out";
      m.drawImage(q.canvas, 0, 0);
      m.globalCompositeOperation = "source-over";
      x.globalAlpha = nuevo * alfa * 0.42;
      x.drawImage(this.copia("nuevo", m, this.p.luz).canvas, 0, 0);
      x.globalAlpha = 1;
    }
    this.aro(x, c, etapa.forma, antes < 0 ? alfa : alfa * k, f);
  }

  /** Un territorio que apenas se ve lleva un aro alrededor. */
  private aro(x: Ctx, c: Camara, n: number, alfa: number, f: number) {
    const cajas = this.formas[n].map((p) => p[0].c);
    const b = [Math.min(...cajas.map((q) => q[0])), Math.min(...cajas.map((q) => q[1])), Math.max(...cajas.map((q) => q[2])), Math.max(...cajas.map((q) => q[3]))];
    const lado = Math.max(b[2] - b[0], b[3] - b[1]) * c.s;
    if (lado > 34 || alfa <= 0) return;
    const [px, py] = this.punto(c, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    x.globalAlpha = alfa;
    x.strokeStyle = this.p.tinta;
    x.lineWidth = 5;
    x.beginPath();
    x.arc(px, py, 34 + 3 * Math.sin(f / 9), 0, 7);
    x.stroke();
    x.globalAlpha = 1;
  }

  // ---- El suelo.

  private suelo(x: Ctx, c: Camara, tierra: Ctx, f: number) {
    const { p, aspecto, w, h } = this;
    x.fillStyle = p.mar;
    x.fillRect(0, 0, w, h);
    if (aspecto === "noche") {
      const g = x.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.62);
      g.addColorStop(0, p.mar2);
      g.addColorStop(1, p.mar);
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }
    // La cuadrícula de meridianos y paralelos: en alta mar, es lo que dice que la cámara se mueve.
    for (const eje of [[1, 0], [0, 1]] as [number, number][]) this.rayas(x, c, eje, 150, p.raya, aspecto === "cartel" ? 3 : 1.6, aspecto === "noche" ? 0.4 : 0.55);
    x.beginPath();
    this.camino(x, c, this.costas, false);
    x.lineJoin = x.lineCap = "round";
    if (aspecto === "atlas") {
      // Las aguas, como en un grabado: líneas que siguen la costa y se van apagando.
      for (const [r, a] of [[25, 0.14], [17, 0.22], [10, 0.32]] as [number, number][]) {
        x.globalAlpha = a;
        x.strokeStyle = p.costa;
        x.lineWidth = r * 2 + 2.6;
        x.stroke();
        x.globalAlpha = 1;
        x.strokeStyle = p.mar;
        x.lineWidth = r * 2;
        x.stroke();
      }
    } else if (aspecto === "cartel") {
      x.strokeStyle = p.mar2;
      x.lineWidth = 34;
      x.stroke();
      x.globalAlpha = 0.3;
      x.drawImage(this.copia("sombra", tierra, p.tinta).canvas, 7, 12);
      x.globalAlpha = 1;
    } else {
      x.globalAlpha = 0.5;
      x.strokeStyle = p.mar2;
      x.lineWidth = 16;
      x.stroke();
      x.globalAlpha = 1;
    }
    x.drawImage(this.copia("piso", tierra, p.tierra).canvas, 0, 0);
    if (aspecto === "noche") {
      const d = this.lienzo("luces");
      this.puntos(d, c, p.costa);
      d.globalCompositeOperation = "destination-in";
      d.drawImage(tierra.canvas, 0, 0);
      x.drawImage(d.canvas, 0, 0);
    }
    const hoy = this.m.hoy.reduce((a, t, i) => Math.max(a, presencia(f, t.f0, t.f1, 14, this.m.hoy[i + 1]?.f0 === t.f1 ? 0 : 10, !t.f0 || this.m.hoy[i - 1]?.f1 === t.f0)), 0);
    if (hoy > 0) {
      x.globalAlpha = hoy * (aspecto === "noche" ? 0.8 : 0.6);
      x.strokeStyle = aspecto === "noche" ? p.raya : p.costa;
      x.lineWidth = aspecto === "cartel" ? 3.5 : 2;
      x.beginPath();
      this.camino(x, c, this.fronteras, false);
      x.stroke();
      this.enDisputa(x, c, tierra, hoy);
      x.globalAlpha = 1;
    }
  }

  /** Las zonas en disputa: rayadas y con el borde a trozos, sin el color de nadie. */
  private enDisputa(x: Ctx, c: Camara, tierra: Ctx, alfa: number) {
    const m = this.lienzo("mancha");
    m.beginPath();
    this.camino(m, c, this.disputas.flat());
    m.fill();
    m.globalCompositeOperation = "destination-in";
    m.drawImage(tierra.canvas, 0, 0);
    const s = this.lienzo("rayado");
    this.rayas(s, c, [1, 1], 11, this.p.disputa, 3.4, 1);
    s.globalCompositeOperation = "destination-in";
    s.drawImage(m.canvas, 0, 0);
    x.globalAlpha = alfa * 0.75;
    x.drawImage(s.canvas, 0, 0);
    x.globalAlpha = alfa;
    x.strokeStyle = this.p.disputa;
    x.lineWidth = 3;
    x.setLineDash([12, 9]);
    x.beginPath();
    this.camino(x, c, this.disputas.flat());
    x.stroke();
    x.setLineDash([]);
  }

  private costa(x: Ctx, c: Camara) {
    x.beginPath();
    this.camino(x, c, this.costas, false);
    x.lineJoin = x.lineCap = "round";
    x.strokeStyle = this.p.costa;
    x.globalAlpha = this.aspecto === "noche" ? 0.75 : 1;
    x.lineWidth = this.aspecto === "atlas" ? 2.4 : this.aspecto === "noche" ? 1.6 : 0;
    if (x.lineWidth && this.aspecto !== "cartel") x.stroke();
    x.globalAlpha = 1;
  }

  // ---- Lo que pasa encima.

  private comparaciones(x: Ctx, c: Camara, tierra: Ctx, f: number) {
    for (const q of this.m.comparaciones) {
      const alfa = presencia(f, q.f0, q.f1, 10, 9, !q.f0);
      if (!alfa) continue;
      const m = this.lienzo("mancha");
      this.forma(m, c, q.sobre);
      m.fill("evenodd");
      this.aLaCosta(m, c, tierra);
      this.vestir(x, c, m, 1, alfa * tope((f - q.a) / 20), false);
      const anillos = comparacionEn(q, f).map((r) => trazo(Float32Array.from(r)));
      const s = this.lienzo("mancha");
      s.beginPath();
      this.camino(s, c, anillos);
      s.fill();
      // En el aire lleva sombra, y encima del otro se le ve por debajo.
      const vuela = Math.sin(Math.PI * tope((f - q.a) / Math.max(1, q.b - q.a)));
      if (vuela > 0) {
        x.globalAlpha = 0.28 * vuela * alfa;
        x.drawImage(this.copia("sombra", s, "#000").canvas, 10 + 22 * vuela, 16 + 34 * vuela);
        x.globalAlpha = 1;
      }
      const puesta = tope((f - q.b) / 14 + 1);
      this.vestir(x, c, s, 0, alfa * (1 - 0.24 * puesta), false);
    }
  }

  private frentes(x: Ctx, c: Camara, tierra: Ctx, f: number) {
    for (const r of this.m.frentes) {
      const alfa = presencia(f, r.f0, r.f1, 12, 9, !r.f0);
      if (!alfa) continue;
      const { linea, i } = frenteEn(r, f);
      const px: [number, number][] = [];
      for (let j = 0; j < linea.length; j += 2) px.push(this.punto(c, linea[j], linea[j + 1]));
      const normal = (j: number): [number, number] => {
        const [a, b] = [px[Math.max(0, j - 2)], px[Math.min(px.length - 1, j + 2)]];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // Hacia el primer bando. En pantalla la y va al revés que en el plano.
        return [((b[1] - a[1]) / l) * r.lado, (-(b[0] - a[0]) / l) * r.lado];
      };
      // De lejos, no más ancho que la línea: el color de un bando caería en el país de al lado.
      const largo = px.reduce((l, q, j) => l + (j ? Math.hypot(q[0] - px[j - 1][0], q[1] - px[j - 1][1]) : 0), 0);
      const ancho = Math.min(Math.min(this.w, this.h) * 0.15, largo * 0.9);
      for (const [n, color] of [[1, 0], [-1, 1]] as [number, number][]) {
        const m = this.lienzo("mancha");
        // Se apaga al alejarse de la línea, también por las puntas: un frente no es un cuadrado.
        const fin = px.length - 1;
        const lejos = this.w + this.h;
        const punta = (de: number, a: number): [number, number] => {
          const l = Math.hypot(px[a][0] - px[de][0], px[a][1] - px[de][1]) || 1;
          return [px[a][0] + ((px[a][0] - px[de][0]) / l) * lejos, px[a][1] + ((px[a][1] - px[de][1]) / l) * lejos];
        };
        const [p0, p1] = [punta(Math.min(fin, 6), 0), punta(Math.max(0, fin - 6), fin)];
        const [nx, ny] = normal(fin >> 1);
        m.save();
        m.beginPath();
        m.moveTo(...p0);
        for (const q of px) m.lineTo(...q);
        m.lineTo(...p1);
        m.lineTo(p1[0] + nx * n * lejos, p1[1] + ny * n * lejos);
        m.lineTo(p0[0] + nx * n * lejos, p0[1] + ny * n * lejos);
        m.closePath();
        m.clip();
        m.globalAlpha = 0.16;
        m.beginPath();
        for (const [j, q] of px.entries()) (j ? m.lineTo : m.moveTo).call(m, q[0], q[1]);
        for (let v = 1; v <= 14; v++) {
          m.lineWidth = (ancho * 2.6 * v) / 14;
          m.stroke();
        }
        m.restore();
        m.globalAlpha = 1;
        m.globalCompositeOperation = "destination-in";
        m.drawImage(tierra.canvas, 0, 0);
        const s = this.copia("viste", m, [this.p.c0, this.p.c1][color]);
        this.rayas(s, c, TRAMAS[color], this.aspecto === "cartel" ? 26 : 13, this.aspecto === "atlas" ? this.p.tinta : this.p.claro, this.aspecto === "cartel" ? 7 : 2, 0.35);
        x.globalAlpha = alfa * 0.82;
        x.drawImage(s.canvas, 0, 0);
      }
      // Dónde estuvo antes, a trozos.
      x.globalAlpha = alfa * 0.7;
      x.strokeStyle = this.p.tinta;
      x.lineJoin = x.lineCap = "round";
      x.lineWidth = 3;
      x.setLineDash([4, 12]);
      for (let j = 0; j <= i; j++) {
        if (r.lineas[j] === linea) continue;
        x.beginPath();
        this.linea(x, c, r.lineas[j]);
        x.stroke();
      }
      x.setLineDash([]);
      x.globalAlpha = alfa;
      for (const [color, grueso] of [[this.p.claro, 15], [this.p.tinta, 9]] as [string, number][]) {
        x.beginPath();
        for (const [j, q] of px.entries()) (j ? x.lineTo : x.moveTo).call(x, q[0], q[1]);
        x.strokeStyle = color;
        x.lineWidth = grueso;
        x.stroke();
      }
      // Los dientes de un bando, en pico, y los del otro, redondos: se sabe quién es quién sin ver el color.
      const l = [0];
      for (let j = 1; j < px.length; j++) l.push(l[j - 1] + Math.hypot(px[j][0] - px[j - 1][0], px[j][1] - px[j - 1][1]));
      const cuantos = Math.max(2, Math.floor(l[l.length - 1] / 62));
      for (let n = 0; n < cuantos; n++) {
        const meta = ((n + 0.5) * l[l.length - 1]) / cuantos;
        const j = Math.max(1, l.findIndex((v) => v >= meta));
        const [nx, ny] = normal(j);
        const lado = n % 2 ? 1 : -1;
        const [ax, ay] = px[j];
        const [bx, by] = [nx * lado, ny * lado];
        x.fillStyle = [this.p.c0, this.p.c1][n % 2 ? 0 : 1];
        x.strokeStyle = this.p.claro;
        x.lineWidth = 3;
        x.beginPath();
        if (n % 2) {
          x.moveTo(ax - by * 15, ay + bx * 15);
          x.lineTo(ax + bx * 27, ay + by * 27);
          x.lineTo(ax + by * 15, ay - bx * 15);
          x.closePath();
        } else x.arc(ax + bx * 3, ay + by * 3, 15, Math.atan2(by, bx) - Math.PI / 2, Math.atan2(by, bx) + Math.PI / 2);
        x.fill();
        x.stroke();
      }
      x.globalAlpha = 1;
    }
  }

  private flujos(x: Ctx, c: Camara, f: number) {
    for (const r of this.m.flujos) {
      const alfa = presencia(f, r.f0, r.f1, 10, 9, true);
      if (!alfa) continue;
      for (const t of r.tramos) {
        const k = r.f0 ? llega((f - t.f) / 26) : 1;
        if (k <= 0) continue;
        const ls = largos(t.ps);
        const hasta = ls[ls.length - 1] * k;
        const color = [this.p.c0, this.p.c1, this.p.c2][t.color];
        x.lineCap = "butt";
        x.lineJoin = "round";
        for (const [q, g, a] of [[this.p.claro, t.grosor + 6, 0.85], [color, t.grosor, 1]] as [string, number, number][]) {
          x.beginPath();
          this.linea(x, c, t.ps, 0, hasta, ls);
          x.globalAlpha = alfa * a;
          x.strokeStyle = q;
          x.lineWidth = g;
          x.stroke();
        }
        // Lo que va por dentro: hacia dónde corre.
        const cada = 74 / c.s;
        x.globalAlpha = alfa * 0.95;
        x.strokeStyle = this.p.claro;
        x.lineCap = "round";
        x.lineWidth = Math.max(2.5, Math.min(7, t.grosor * 0.2));
        const ala = Math.max(4, Math.min(12, t.grosor * 0.26));
        for (let u = ((f * 2.6) / c.s) % cada; u < hasta - 6 / c.s; u += cada) {
          const [ax, ay] = this.punto(c, ...puntoEn(t.ps, ls, u));
          const [bx, by] = this.punto(c, ...puntoEn(t.ps, ls, u + 4 / c.s));
          const l = Math.hypot(bx - ax, by - ay) || 1;
          const [dx, dy] = [((bx - ax) / l) * ala, ((by - ay) / l) * ala];
          x.beginPath();
          x.moveTo(ax - dx - dy, ay - dy + dx);
          x.lineTo(ax, ay);
          x.lineTo(ax - dx + dy, ay - dy - dx);
          x.stroke();
        }
        x.globalAlpha = 1;
      }
    }
  }

  private viajes(y: Ctx, c: Camara, f: number, entera: boolean) {
    const x = this.lienzo("viaje");
    for (const [i, r] of this.m.rutas.entries()) {
      const alfa = presencia(f, r.f0, r.f1, 8, 9, !r.f0);
      if (!alfa) continue;
      const { ls } = this.rutas[i];
      const u = rutaEn(r, f);
      const fin = ls[ls.length - 1];
      x.lineCap = x.lineJoin = "round";
      if (r.viaja && u < fin) {
        // Lo que falta, apenas.
        x.globalAlpha = alfa * 0.55;
        x.strokeStyle = this.p.tinta;
        x.lineWidth = 3.5;
        x.setLineDash([2, 15]);
        x.beginPath();
        this.linea(x, c, r.ps, u, fin, ls);
        x.stroke();
        x.setLineDash([]);
      }
      const color = [this.p.c0, this.p.c1, this.p.c2][r.color];
      for (const [q, g] of [[this.p.claro, r.viaja ? 15 : 9], [color, r.viaja ? 9 : 5]] as [string, number][]) {
        x.globalAlpha = alfa * (r.viaja ? 1 : 0.6);
        x.strokeStyle = q;
        x.lineWidth = g;
        x.beginPath();
        this.linea(x, c, r.ps, 0, u, ls);
        x.stroke();
      }
      x.globalAlpha = 1;
    }
    // Lo recorrido no pasa por detrás de la fuente ni de los subtítulos: se apaga al llegar. En la portada no los hay.
    if (entera) {
      y.drawImage(x.canvas, 0, 0);
      return;
    }
    const g = x.createLinearGradient(0, this.m.piso - 70, 0, this.m.piso);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "#000");
    x.globalCompositeOperation = "destination-out";
    x.fillStyle = g;
    x.fillRect(0, this.m.piso - 70, this.w, this.h);
    y.drawImage(x.canvas, 0, 0);
  }

  /** Quien viaja, en su chapa: siempre derecho y mirando hacia donde va. Va encima de los pines. */
  private viajeros(x: Ctx, c: Camara, f: number) {
    for (const [i, r] of this.m.rutas.entries()) {
      const alfa = presencia(f, r.f0, r.f1, 8, 9, !r.f0);
      if (!alfa || !r.viaja) continue;
      const { ls } = this.rutas[i];
      const u = rutaEn(r, f);
      const [px, py] = this.punto(c, ...puntoEn(r.ps, ls, u));
      const d = ls[ls.length - 1] * 0.004 + 6 / c.s;
      const [ax] = this.punto(c, ...puntoEn(r.ps, ls, Math.max(0, u - d)));
      const [bx] = this.punto(c, ...puntoEn(r.ps, ls, u + d));
      x.save();
      x.globalAlpha = alfa;
      x.translate(px, py + Math.sin(f / 7) * 2);
      x.beginPath();
      x.arc(0, 0, 40, 0, 7);
      x.fillStyle = this.p.c0;
      x.shadowColor = "rgba(0,0,0,.35)";
      x.shadowBlur = 16;
      x.shadowOffsetY = 6;
      x.fill();
      x.shadowColor = "transparent";
      x.lineWidth = 5;
      x.strokeStyle = this.p.claro;
      x.stroke();
      x.scale(bx < ax ? -2.2 : 2.2, 2.2);
      x.translate(-12, -12);
      x.strokeStyle = this.p.claro;
      x.lineWidth = 1.9;
      x.lineCap = x.lineJoin = "round";
      for (const q of ICONOS[r.medio] ?? ICONOS.pie) x.stroke(new Path2D(q));
      x.restore();
    }
  }

  private pines(x: Ctx, c: Camara, f: number) {
    for (const p of this.m.pines) {
      const alfa = presencia(f, p.f0, p.f1, 6, 7, !p.f0);
      if (!alfa) continue;
      const [px, py] = this.punto(c, p.x, p.y);
      const d = f - p.f0;
      const nuevo = p.f0 && !p.vuelve;
      const k = nuevo ? llega(d / 10) : 1;
      const n = p.dicho !== undefined && f >= p.dicho ? f - p.dicho : -1;
      const late = nuevo ? Math.sin(Math.PI * tope(d / 12)) : 0;
      const r = (p.fuerte ? 17 : 11) * (k + 0.35 * late + (n >= 0 ? 0.7 * Math.sin(Math.PI * tope(n / 16)) : 0));
      for (const v of [nuevo ? d : 26, n < 0 ? 26 : n]) {
        if (v >= 26) continue;
        // Un aro que se abre al llegar, y otro cuando la voz lo nombra.
        x.globalAlpha = alfa * (1 - v / 26) * 0.9;
        x.strokeStyle = this.p.tinta;
        x.lineWidth = 4;
        x.beginPath();
        x.arc(px, py, 12 + v * 2.2, 0, 7);
        x.stroke();
      }
      x.globalAlpha = alfa;
      x.beginPath();
      if (p.clase === "batalla") for (let i = 0; i < 16; i++) x.lineTo(px + Math.cos((i * Math.PI) / 8) * r * (i % 2 ? 0.95 : 1.9), py + Math.sin((i * Math.PI) / 8) * r * (i % 2 ? 0.95 : 1.9));
      else x.arc(px, py, r, 0, 7);
      x.closePath();
      x.fillStyle = p.clase === "batalla" ? this.p.c0 : this.p.claro;
      x.strokeStyle = this.p.tinta;
      x.lineWidth = p.fuerte ? 7 : 5;
      x.stroke();
      x.fill();
      if (p.fuerte) {
        x.fillStyle = this.p.c0;
        x.beginPath();
        x.arc(px, py, r * 0.55, 0, 7);
        x.fill();
      }
      x.globalAlpha = 1;
    }
  }

  private guias(x: Ctx, c: Camara, f: number) {
    for (const g of this.m.guias) {
      const alfa = presencia(f, g.f0, g.f1, 4, 6, !g.f0);
      if (!alfa) continue;
      const [px, py] = this.punto(c, g.x, g.y);
      const k = llega((f - g.f0) / 12);
      const l = Math.hypot(g.a[0] - px, g.a[1] - py) || 1;
      const [ax, ay] = [px + ((g.a[0] - px) / l) * 24, py + ((g.a[1] - py) / l) * 24];
      x.globalAlpha = alfa;
      x.strokeStyle = this.p.tinta;
      x.lineWidth = 4;
      x.beginPath();
      x.moveTo(ax, ay);
      x.lineTo(ax + (g.a[0] - ax) * k, ay + (g.a[1] - ay) * k);
      x.stroke();
      x.globalAlpha = 1;
    }
  }

  // ---- El acabado.

  private acabado(x: Ctx, c: Camara) {
    const { w, h, p, aspecto } = this;
    if (c.t > 0.02) {
      // Con el mapa inclinado, lo de arriba está más lejos.
      const g = x.createLinearGradient(0, 0, 0, h * 0.34);
      g.addColorStop(0, p.mar);
      g.addColorStop(1, `${p.mar}00`);
      x.globalAlpha = tope(c.t * 1.9);
      x.fillStyle = g;
      x.fillRect(0, 0, w, h * 0.34);
      x.globalAlpha = 1;
    }
    if (aspecto !== "noche") {
      if (!this.grano) {
        // El grano del papel: ruido fijo, siempre el mismo.
        this.grano = document.createElement("canvas");
        this.grano.width = this.grano.height = 320;
        const q = this.grano.getContext("2d")!;
        const im = q.createImageData(320, 320);
        let s = 7;
        for (let i = 0; i < im.data.length; i += 4) {
          s = (s * 16807) % 2147483647;
          const v = 214 + (s % 42);
          im.data.set([v, v, v, 255], i);
        }
        q.putImageData(im, 0, 0);
      }
      x.globalCompositeOperation = "multiply";
      x.globalAlpha = aspecto === "atlas" ? 0.55 : 0.3;
      x.fillStyle = x.createPattern(this.grano, "repeat")!;
      x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = "source-over";
      x.globalAlpha = 1;
    }
  }

  /** El cuadro `f` entero. Con `cam`, desde otra cámara (la portada). */
  pinta(x: Ctx, f: number, cam?: Camara) {
    const c = cam ?? camaraEn(this.m.camara, f);
    this.franja = null;
    const tierra = this.lienzo("tierra");
    tierra.beginPath();
    this.camino(tierra, c, this.tierra);
    tierra.fill();
    // La Antártida, si va (`fondo` de formas.py), no se acaba en el borde del plano: de muy lejos, sigue hacia abajo.
    const polo = proyecta(c, this.w, this.h, c.x, -168)[1];
    if (polo < this.h && this.tierra.some((t) => t.c[1] < -168)) tierra.fillRect(0, polo - 1, this.w, this.h);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "source-over";
    this.suelo(x, c, tierra, f);
    // Lo apagado, debajo.
    for (const t of [...this.m.territorios].sort((a, b) => Number(!!b.apagado) - Number(!!a.apagado))) if (f >= t.f0 - (t.viene ? 0 : ASOMA) && f < t.f1) this.territorio(x, c, tierra, t, f);
    this.frentes(x, c, tierra, f);
    this.costa(x, c);
    this.comparaciones(x, c, tierra, f);
    this.flujos(x, c, f);
    this.viajes(x, c, f, !!cam);
    if (!cam) this.guias(x, c, f);
    this.pines(x, c, f);
    this.viajeros(x, c, f);
    this.acabado(x, c);
  }
}
