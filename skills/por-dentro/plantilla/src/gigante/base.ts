/**
 * El mundo de un gigante: lo que tienen todos. La gente, los autos, la ciudad, el viento y la lluvia, la fuerza que se enciende, la
 * regla a su medida y las letras. Cada vista lo vacía y pone lo suyo, así que un cuadro no depende del anterior. Se apoya en la
 * cámara de cine, los personajes y las cosas de `mundo`, que son las de «Datos animados» (`plantilla.py` de video-base las trae).
 */
import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import * as C from "../mundo/cosas.ts";
import { azar, fbm, lerp, lim, sale, suave } from "../mundo/cuentas.ts";
import type { Elenco } from "../mundo/elenco.ts";
import { Mundo, type Vistazo } from "../mundo/escena.ts";
import { arboles, bandada, de, FACHADAS, pasto, suma, tierra, VERDES } from "../mundo/lugares.ts";
import { bola, cilindro, conDetalle, mat, Pieza, type Grupo, type P3 } from "../mundo/motor.ts";
import { montaPersonajes } from "../mundo/personajes.ts";
import type { Quien } from "../mundo/plan.ts";
import { brilla } from "../mundo/taller.ts";
import * as G from "./piezas.ts";
import type { V3 } from "./plan.ts";
import { montaReparto, ponGente } from "./reparto.ts";

export const FUERZA = "#ffab1f";
export const AVISO = "#ff5a2c";
export const AUTOS = ["#2f6fe0", "#f3eedd", "#ffc53a", "#26324a", "#1f9a8a", "#e6e1d5", "#8d9196", "#7a4fd0", "#f7f4ea", "#39b7d9"];

/* ---------- la cámara ---------- */

/** Lo que una vista sabe: los segundos que lleva (`t`), los del video (`T`) y lo que mide de verdad lo que enseña. */
export type Ctx<M = Gigante> = { m: M; t: number; T: number; valor: number };
/** Lo que una vista pinta y desde dónde; `ancha`, lo que cambia de la cámara a lo ancho. */
export type Mirada = Vistazo & { ancha?: Partial<Vistazo["cam"]> };
export type Vistas<M> = Record<string, (c: Ctx<M>) => Mirada>;
export type Luz = { expo?: number; hora?: number; dentro?: number; clima?: number; sol?: [number, number]; r?: number; cerca?: number; foco?: [number, number]; corre?: [number, number]; centro?: P3; ancha?: Mirada["ancha"] };
export const mira = (pos: P3, a: P3, fov: number, l: Luz = {}): Mirada => ({
  cam: { pos, mira: a, fov, corre: l.corre ?? [0, 0] },
  dentro: l.dentro, hora: l.hora ?? 1, clima: l.clima ?? 0, sol: l.sol ?? [60, 24], sombra: { c: l.centro ?? a, r: l.r ?? 60 }, cerca: l.cerca ?? 0.3, expo: l.expo,
  foco: l.foco ? { d: l.foco[0], abre: l.foco[1] } : undefined, ancha: l.ancha,
});
/** La cámara al hombro: se mece un poco, nunca igual. */
export const pulso = (T: number, k: number): P3 => [k * (Math.sin(T * 1.7) + 0.5 * Math.sin(T * 3.9 + 1)), k * (Math.sin(T * 2.1 + 2) + 0.4 * Math.sin(T * 4.7)), k * Math.sin(T * 1.3 + 4)];
/** Un viaje con peso: arranca lanzada, frena y se queda derivando. */
export const viaje = (u: number) => 0.8 * sale(u * 1.5) + 0.2 * u;
export const mas = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mezcla = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const en = (M: THREE.Matrix4, p: P3): P3 => new THREE.Vector3(...p).applyMatrix4(M).toArray() as P3;

/** Una barra del eje y unitario, puesta de `a` a `b`. */
const _y = new THREE.Vector3(0, 1, 0);
export function tiende(a: P3, b: P3, r: number): THREE.Matrix4 {
  const [A, B] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = B.clone().sub(A);
  const l = d.length();
  return new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(_y, d.normalize()), new THREE.Vector3(r, l, r));
}

/* ---------- la regla ---------- */

/** Cada cuánto lleva número una regla de `valor` metros, y cómo se dice: en metros o, si mide menos de uno, en centímetros. */
export function marcas(valor: number, decimal = ","): { cada: number; dice: string[] } {
  const cada = [0.005, 0.01, 0.1, 0.2, 0.5, 1, 2, 5, 10].find((c) => valor / c <= 4.3) ?? 20;
  const n = Math.floor(valor / cada + 1e-6);
  return { cada, dice: [...Array(n + 1).keys()].map((i) => (valor < 1 ? String(Math.round(i * cada * 1000) / 10).replace(".", decimal) : String(Math.round(i * cada * 10) / 10).replace(".", decimal))) };
}

/* ---------- el mundo ---------- */

/** Lo que se pone una vez y no cambia de una vista a otra. */
const FIJO = /^(tierra|casa\d|torreon|bosque|arbol\d|faro|capas|cuadra|calle)/;

export class Gigante extends Mundo {
  /** El color del gigante, el que dice `momentos.json`. */
  color = "#dd4327";
  /** Lo que separa los decimales en la regla: el punto, si el video va en inglés. */
  decimal = ",";
  constructor(lienzo: HTMLCanvasElement, w: number, h: number, letra: Font, mar?: (x: number, z: number) => number) {
    super(lienzo, w, h, mar);
    this.montaComun();
    montaPersonajes(this.elenco);
    montaReparto(this.elenco);
    bandada(this.elenco);
    this.montaLetras(letra, "0123456789,.");
    this.monta(this.elenco);
  }
  /** Lo que ponen los módulos de `mundo`, que piden un `Elenco` y solo usan sus grupos. */
  protected get elenco() { return this as unknown as Elenco; }
  /** Lo de cada gigante. */
  protected monta(_m: Elenco): void {}

  protected dos(id: string, hace: () => THREE.BufferGeometry, max: number, desde: number, orden = 0) { this.grupo(id, [{ geo: hace(), desde }, { geo: conDetalle(0.6, hace), desde: 0 }], max, { orden }); }

  private montaComun() {
    const liso = { c: "#ffffff", z: 1 };
    this.grupo("barra", new Pieza().pon(cilindro(1, 1, 1, 14), { ...liso, r: 0.45, m: 0.15 }).junta(), 1100);
    this.grupo("soga", G.soga(), 320);
    this.grupo("losa", new Pieza().pon(new THREE.BoxGeometry(1, 1, 1), { ...liso, r: 0.9 }).junta(), 700);
    this.grupo("asfalto", new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { ...liso, r: 0.95 }).junta(), 8, { clase: "asfalto", sombra: false });
    // lo que se enciende: la fuerza que corre, hacia dónde va y su resplandor
    this.grupo("brasa", new Pieza().pon(cilindro(1, 1, 1, 16), { ...liso, r: 0.4, emi: 11.15 }).junta(), 420, { sombra: false });
    this.grupo("flecha", G.flecha(), 60, { sombra: false });
    this.grupo("cuenta", new Pieza().pon(bola(1, 18, 12), { ...liso, r: 0.4, emi: 13.5 }).junta(), 260, { sombra: false });
    this.grupo("chispa", new Pieza().pon(new THREE.BoxGeometry(1, 1, 1), { ...liso, r: 0.4, emi: 15 }).junta(), 260, { sombra: false });
    this.grupo("t_halo", new Pieza().pon(new THREE.PlaneGeometry(1, 1), liso).junta(), 260, { sombra: false, orden: 9, clase: "halo" });
    this.grupo("guia", new Pieza().pon(new THREE.BoxGeometry(1, 1, 1), { ...liso, r: 0.6, emi: 10.8 }).junta(), 320, { sombra: false });
    // lo que lo rodea
    this.grupo("racha", G.racha(), 90, { sombra: false });
    this.grupo("gota", new Pieza().pon(cilindro(0.5, 0.5, 1, 5), { c: "#e6f1fa", r: 0.4, emi: 10.5 }).junta(), 700, { sombra: false });
    this.grupo("polvo", new Pieza().pon(bola(1, 14, 10), { ...liso, r: 1 }).junta(), 420, { sombra: false, clase: "humo", orden: 8 });
    this.grupo("cascote", new Pieza().pon(new THREE.DodecahedronGeometry(1, 0), { ...liso, r: 0.95 }).junta(), 320);
    // un piso pulido, sin sombra suya: debajo va lo que refleja
    this.grupo("espejo", new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { ...liso, r: 0.16, m: 0.34 }).junta(), 2, { clase: "espejo", sombra: false, orden: 7 });
    this.grupo("bloque", new Pieza().pon(new THREE.BoxGeometry(1, 1, 1), { ...liso, r: 0.94 }).junta(), 260, { clase: "concreto" });
    for (const t of [0, 1]) this.dos(`auto${t}`, () => C.auto(t), 90, 22);
    this.dos("bus", C.bus, 8, 16);
    this.dos("camion", C.camion, 8, 16);
    this.grupo("luminaria", [{ geo: C.luminaria(), desde: 20 }, { geo: conDetalle(0.6, C.luminaria), desde: 0 }], 90);
  }

  private montaLetras(letra: Font, cuales: string) {
    for (const ch of cuales) {
      const g = new THREE.ExtrudeGeometry(letra.generateShapes(ch, 0.72), { depth: 0.12, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.01, bevelSegments: 2, curveSegments: 10 });
      g.computeBoundingBox();
      const b = g.boundingBox!;
      g.translate(-(b.min.x + b.max.x) / 2, 0, 0);
      this.grupo(`letra_${ch}`, new Pieza().pon(g, { c: "#ffffff", z: 1, r: 0.9 }).junta(), 16).raiz.userData.ancho = b.max.x - b.min.x;
    }
  }

  /** La ciudad que rodea a un edificio: calles, cuadras, torres, árboles y faroles. `libre`, dónde no va nada alto. */
  protected ciudad(m: Elenco, libre: (x: number, z: number) => boolean) {
    const cerros = (x: number, z: number) => -0.6 + 420 * suave(620, 1900, Math.hypot(x, z + 60)) * (1 - Math.abs(fbm(x / 620 + 11, z / 620 + 2, 3) * 2 - 1)) ** 1.3;
    tierra(m, [120, 120], (u, v) => [Math.sign(u) * (500 * Math.abs(u) + 2200 * Math.abs(u) ** 3), 500 - 1100 * v - 1900 * v ** 3], cerros, pasto);
    const ALTOS: [number, number][] = [[0, 20], [2, 30], [0, 41], [1, 46], [2, 58], [1, 70]];
    ALTOS.forEach(([t, alto], k) => m.grupo(`torreon${k}`, [{ geo: conDetalle(0.6, () => C.edificio(t, alto)), desde: 5.5 }, { geo: conDetalle(0.6, () => C.edificio(t, alto, true)), desde: 0 }], 120, { sombra: conDetalle(0.6, () => C.edificio(t, alto, true, true)), orden: 2 }));
    m.grupo("calle", new Pieza().pon(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.95 }).junta(), 2, { sombra: false, orden: 4, clase: "asfalto" });
    suma(m.g.calle, mat(0, 0, -150, 0, [1300, 1, 1300]), "#74767a");
    m.grupo("cuadra", new Pieza().pon(new THREE.BoxGeometry(1, 0.18, 1), { c: "#ffffff", z: 1, r: 0.9 }, [0, 0.09, 0]).junta(), 260, { sombra: false, orden: 3, clase: "losa" });
    arboles(m, 160, 1);
    const [LADO, CRUZA] = [50, 16];
    const paso = LADO + CRUZA;
    for (let i = -7; i <= 7; i++) for (let j = -9; j <= 4; j++) {
      const [cx, cz] = [i * paso, j * paso];
      suma(m.g.cuadra, mat(cx, 0, cz, 0, [LADO, 1, LADO]), "#d9cfbf");
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const [x, z] = [cx + a * 13, cz + b * 13];
        if (!libre(x, z)) continue;
        const r = azar(i * 31 + a, j * 17 + b);
        const k = Math.min(5, Math.floor((r * 0.8 + 0.45 * lim((Math.hypot(x, z) - 60) / 380)) * 6));
        suma(m.g[`torreon${k}`], mat(x, 0.1, z, b > 0 ? 0 : Math.PI), de(FACHADAS, azar(i + a * 7, j + b * 5)), de(["#c9503a", "#2f6f6a", "#31506b", "#d99a2b", "#7a3b2c"], r));
      }
      if (Math.hypot(cx, cz) < 190) for (let q = -20; q <= 20; q += 10) for (const s of [-1, 1]) {
        const [x, z] = [cx + s * 23, cz + q];
        if (!libre(x, z) && Math.hypot(x, z) < 34) continue;
        const k = Math.floor(azar(Math.round(x * 7), Math.round(z * 3)) * 97);
        if (m.g[`arbol${k % 2}`].cuantos < 78) suma(m.g[`arbol${k % 2}`], mat(x, 0.1, z, k, 0.8 + (k % 7) * 0.05), VERDES[k % 5]);
      }
    }
  }

  /** Lo que cambia de un cuadro a otro se vacía; lo que está siempre se queda. `corta`: si la vista corta el suelo. */
  vacia(_corta = false) {
    for (const [k, g] of Object.entries(this.g)) if (!FIJO.test(k)) g.vacia();
    this.estelas = [];
  }
  /** Lo ya puesto, otra vez y de cabeza bajo el suelo: lo que se ve en un piso pulido (`espejo`). Va al final de la vista. */
  espeja() {
    const vuelta = new THREE.Matrix4().makeScale(1, -1, 1);
    const M = new THREE.Matrix4();
    for (const [k, g] of Object.entries(this.g)) {
      if (FIJO.test(k) || /^(espejo|t_halo|brasa|flecha|guia)$/.test(k) || !g.matrices) continue;
      const n = g.cuantos;
      for (let i = 0; i < n && n + i < g.max; i++) {
        for (const t of Object.values(g.tintes)) { const w = t.length / g.max; t.copyWithin((n + i) * w, i * w, (i + 1) * w); }
        g.pon(n + i, M.fromArray(g.matrices, i * 16).premultiply(vuelta));
      }
    }
  }
  /** Uno más en un grupo, si le cabe. */
  mas(id: string, q: THREE.Matrix4, a?: string, s?: number, b?: string) {
    const g: Grupo = this.g[id];
    const i = g.cuantos;
    if (i >= g.max) return;
    g.pinta(i, a ?? "#ffffff", b, undefined, "#ffffff", s);
    g.pon(i, q);
  }
  barra(a: P3, b: P3, r: number, color = this.color, id = "barra") { this.mas(id, tiende(a, b, r), color); }
  gente(q: Omit<Quien, "x" | "y" | "z" | "ry" | "s"> & Partial<Quien>, t: number) { ponGente(this.elenco, { x: 0, y: 0, z: 0, ry: 0, s: 1, ...q }, t); }
  resplandor(v: Vistazo, p: P3, mide: number, color: string, k: number) { brilla(this.elenco, v as never, p, mide, color, k); }

  /** La fuerza que corre de `a` a `b`: `n` trazos encendidos que van uno tras otro, a `v` vueltas por segundo. */
  corre(t: number, a: P3, b: P3, r: number, n = 3, v = 0.8, largo = 0.14, color = FUERZA, vista?: Vistazo) {
    for (let i = 0; i < n; i++) {
      const q = (i / n + t * v) % 1;
      const p = mezcla(a, b, q);
      this.mas("brasa", tiende(p, mezcla(a, b, Math.min(1, q + largo)), r), color);
      if (vista) this.resplandor(vista, p, r * 9, "#ff9a1e", 0.3);
    }
  }

  /** Una regla amarilla de `valor` metros, a lo largo de x, con su cara hacia +z. Sus números van derechos; `gira`, lo que giran. */
  regla(M: THREE.Matrix4, valor: number, alto: number, gira = 0) {
    const pon = (id: string, q: THREE.Matrix4, c: string) => this.mas(id, M.clone().multiply(q), c);
    const { cada, dice } = marcas(valor, this.decimal);
    pon("losa", mat(valor / 2, 0, -0.03 * alto, 0, [valor, alto, 0.06 * alto]), "#ffcb3d");
    const fina = cada / 10;
    for (let i = 0; i * fina <= valor + 1e-6; i++) {
      const g = alto * (i % 10 === 0 ? 0.33 : i % 5 === 0 ? 0.24 : 0.13);
      const w = valor * (i % 10 === 0 ? 0.013 : 0.006);
      pon("losa", mat(lim(i * fina, w / 2, valor - w / 2), alto / 2 - g / 2, 0.004 * alto, 0, [w, g, 0.012 * alto]), "#1a2030");
    }
    // entre una cifra y otra queda aire
    const k = Math.min(alto * 0.62, (cada * 0.54) / Math.max(...dice.map((x) => this.ancho(x))));
    dice.forEach((x, i) => {
      const ancho = this.ancho(x) * k;
      this.escribe(x, M.clone().multiply(mat(gira ? i * cada : lim(i * cada, ancho / 2 + 0.01 * valor, valor - ancho / 2 - 0.01 * valor), -alto * 0.43 + (gira ? k * 0.36 : 0), 0.01 * alto)).multiply(mat(0, 0, 0, 0, 1, 0, gira)), k, "#1a2030");
    });
  }

  /** Autos que pasan por una calle a lo largo de x, en `z`, hacia `s`. */
  transito(t: number, z: number, s: 1 | -1, v = 9, cada = 17, fin = 150, libre: (x: number) => boolean = () => true) {
    const n = Math.floor((fin * 2) / cada);
    for (let i = 0; i < n; i++) {
      const a = azar(i, Math.round(z) + 40);
      const x = ((((i * cada + a * 8 + s * v * t) % (fin * 2)) + fin * 2) % (fin * 2)) - fin;
      if (a < 0.2 || !libre(x)) continue;
      this.mas(a > 0.93 ? "camion" : a > 0.87 ? "bus" : a > 0.55 ? "auto1" : "auto0", mat(x, 0.02, z, (s * Math.PI) / 2), AUTOS[Math.floor(azar(i, 50) * AUTOS.length)]);
    }
  }

  /** Rachas de viento que cruzan una caja, hacia `ry`. */
  viento(t: number, c: P3, mide: P3, n: number, s: number, v: number, ry = 0, color = "#ffffff") {
    for (let i = 0; i < n; i++) {
      const u = (azar(i, 61) + (t * v) / mide[0]) % 1;
      const k = Math.sin(Math.PI * u) ** 0.5;
      const [x, y, z] = [(u - 0.5) * mide[0], (azar(i, 62 + Math.floor(azar(i, 61) + (t * v) / mide[0])) - 0.5) * mide[1], (azar(i, 64) - 0.5) * mide[2]];
      const e = s * (0.7 + azar(i, 65) * 0.7);
      this.mas("racha", mat(c[0] + x * Math.cos(ry) + z * Math.sin(ry), c[1] + y + Math.sin(t * 2 + i) * 0.3 * s, c[2] - x * Math.sin(ry) + z * Math.cos(ry), ry, [e * 1.5, e * k * (azar(i, 66) > 0.5 ? 1 : -1), e * k]), color);
    }
  }
  /** La lluvia en la caja que rodea a `c`, empujada por el viento. */
  lluvia(t: number, c: P3, mide: number, n = 420, grueso = 0.012, ojo?: P3) {
    for (let i = 0; i < n; i++) {
      const u = (azar(i, 71) + t * (2.1 + azar(i, 72) * 0.5)) % 1;
      const [x, y, z] = [(azar(i, 73) - 0.5) * mide + (u - 0.5) * mide * 0.35, (0.5 - u) * mide, (azar(i, 74) - 0.5) * mide];
      // una gota pegada a la cámara cruza el cuadro como un palo
      if (ojo && Math.hypot(c[0] + x - ojo[0], c[1] + y - ojo[1], c[2] + z - ojo[2]) < mide * 0.29) continue;
      this.mas("gota", mat(c[0] + x, c[1] + y, c[2] + z, 0, [grueso, mide * 0.045, grueso], 0, 0.34));
    }
  }
  /** Chispas que saltan de `c` desde hace `d` segundos y caen. */
  chispas(d: number, c: P3, n: number, fuerza: number, mide: number, semilla = 0, hacia: P3 = [0, 0.4, 0]) {
    if (d < 0) return;
    for (let i = 0; i < n; i++) {
      const vida = 0.25 + 0.5 * azar(i, semilla + 1);
      const s = d - azar(i, semilla + 2) * 0.35;
      if (s < 0 || s > vida) continue;
      const v: P3 = [(azar(i, semilla + 3) - 0.5 + hacia[0]) * fuerza, (azar(i, semilla + 4) - 0.3 + hacia[1]) * fuerza, (azar(i, semilla + 5) - 0.5 + hacia[2]) * fuerza];
      const p = (q: number): P3 => [c[0] + v[0] * q, c[1] + v[1] * q - 4.9 * q * q, c[2] + v[2] * q];
      const k = 1 - s / vida;
      this.mas("chispa", tiende(p(s), p(s + 0.03), mide * k), ["#ffe7a8", "#ffc04a", "#ff8a2a"][i % 3]);
    }
  }
  /** Una nube de polvo que lleva `d` segundos abriéndose desde `c`. */
  polvo(d: number, c: P3, n: number, mide: number, color: string, semilla = 0, dura = 1.6) {
    if (d <= 0 || d > dura) return;
    const k = sale(d / dura);
    for (let i = 0; i < n; i++) {
      const a = azar(i, semilla + 11) * 6.283;
      const r = mide * (0.25 + k * (0.5 + 0.9 * azar(i, semilla + 12)));
      const e = mide * 0.26 * (0.4 + azar(i, semilla + 13) * 1.1) * (0.4 + k);
      this.mas("polvo", mat(c[0] + Math.cos(a) * r, c[1] + mide * 0.5 * k * azar(i, semilla + 14) + e * 0.3, c[2] + Math.sin(a) * r * 0.7, a, e), color, 0.85 * (1 - (d / dura) ** 2));
    }
  }

  private ancho(texto: string) { return [...texto].reduce((a, c) => a + (this.g[`letra_${c}`].raiz.userData.ancho as number) + 0.07, 0); }
  escribe(texto: string, M: THREE.Matrix4, k: number, color: string) {
    const anchos = [...texto].map((c) => this.ancho(c));
    let x = -anchos.reduce((a, b) => a + b, 0) / 2;
    [...texto].forEach((c, i) => { this.mas(`letra_${c}`, M.clone().multiply(mat((x + anchos[i] / 2) * k, 0, 0, 0, k)), color); x += anchos[i]; });
  }
  aves(t: number, [x, y, z]: P3, r: number, s = 1.5) {
    for (let i = 0; i < 8; i++) { const a = t * (0.35 + azar(i, 71) * 0.15) + i * 1.7; const R = r * (0.5 + azar(i, 72)); this.mas("aves", mat(x + Math.cos(a) * R, y + azar(i, 73) * 8 + Math.sin(t + i), z + Math.sin(a) * R * 0.6, -a, [s, s * 1.2 * Math.sin(t * 7 + i * 2), s], 0, 0.25)); }
  }
}
