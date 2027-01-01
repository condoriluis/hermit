/**
 * El edificio que aguanta un terremoto: la ciudad, la torre sobre sus aisladores y sus vistas. La torre se pone piso por piso, cada
 * uno corrido lo suyo (`torre`). Cuando el suelo es el que se mueve, la cámara se queda con la torre y es la calle la que va y viene.
 */
import * as THREE from "three";
import { azar, lerp, lim, sale, suave } from "../mundo/cuentas.ts";
import type { Elenco } from "../mundo/elenco.ts";
import { conDetalle, mat, Pieza, type P3 } from "../mundo/motor.ts";
import { suma, VERDES } from "../mundo/lugares.ts";
import { arbol } from "../mundo/modelos.ts";
import { AVISO, en, FUERZA, Gigante, mas, mezcla, mira, pulso, tiende, viaje, type Ctx, type Luz, type Mirada, type Vistas } from "./base.ts";
import { corre } from "./mide.ts";
import * as B from "./piezas-edificio.ts";
import { PASO } from "./plan.ts";

const { E } = B;
const ALTO = E.pisos * E.piso;
/** Cómo sacude la tierra, de −1 a 1: varios vaivenes que no caen juntos, cada uno a compás con el video. */
export const sismo = (T: number) => { const w = (2 * Math.PI * T) / PASO; return (Math.sin(w * 3) * 0.62 + Math.sin(w * 5 + 1) * 0.3 + Math.sin(w * 8 + 2) * 0.16) / 1.08; };
/** El vaivén de la torre, más lento que el suelo. */
const mece = (T: number) => Math.sin((2 * Math.PI * T) / PASO + 0.4);

/** Un piso corrido `dx` en lo alto de su metro: lo que está sobre él se va de lado sin girar. */
const sesga = (x: number, y: number, z: number, dx: number, e: P3 = [1, 1, 1]) => new THREE.Matrix4().set(e[0], dx, 0, x, 0, e[1], 0, y, 0, 0, e[2], z, 0, 0, 0, 1);

type Torre = { base?: number; curva?: number; /** De qué piso a qué piso. */ de?: number; a?: number; /** Desde qué piso hacia abajo se le ve el esqueleto. */ hueso?: [number, number]; y?: number; z?: number; sinEntrada?: boolean };

export class Edificio extends Gigante {
  protected monta(m: Elenco) {
    this.ciudad(m, (x, z) => Math.hypot(x, z) > 30 && !(z > 0 && Math.abs(x) < 46 && z < 150));
    for (const par of [0, 1, 2]) this.grupo(`nivel${par}`, [{ geo: B.nivel(true, par), desde: 9 }, { geo: conDetalle(0.6, () => B.nivel(false, par)), desde: 0 }], par > 1 ? 2 : 16);
    this.grupo("vidrios", B.vidrios(), 30, { clase: "fachada", sombra: false });
    this.grupo("acera", B.acera(), 2);
    this.grupo("zapato", B.zapato(), 6);
    this.grupo("tubo", B.tuberia(), 60);
    this.grupo("raices", B.raices(), 16);
    this.grupo("terreno", new Pieza().pon(new THREE.BoxGeometry(1, 1, 1), { c: "#ffffff", z: 1, r: 0.97 }).junta(), 220, { clase: "estrato", sombra: false });
    this.grupo("copa", [{ geo: arbol(5, true), desde: 40 }, { geo: arbol(5, true, 2), desde: 0 }], 24);
    // los árboles de la banqueta; enfrente de la puerta no hay, que taparían la torre
    for (let i = -4; i <= 4; i++) { const x = i * 5.2 + 1.3; if (x > 8) suma(m.g[`arbol${(i + 4) % 2}`], mat(x, 0.25, 23.4, i * 2, 0.62 + (i % 3) * 0.05), VERDES[(i + 4) % 5]); }
    this.grupo("cuadra_plaza", B.plaza(), 1);
    suma(m.g.cuadra_plaza, mat(0, 0, 0));
    for (const q of [-1, 1]) for (const [k, z] of [-20, -14, -8, 0, 7].entries()) if (q > 0 || z < 0) suma(m.g[`arbol${k % 2}`], mat(q * (17 + (k % 2) * 3.4), 0.4, z, k * 2, 0.7 + (k % 3) * 0.08), VERDES[(k + (q > 0 ? 2 : 0)) % 5]);
    this.grupo("hueso", B.hueso(), 30);
    this.grupo("cristal", B.cristal(), 30, { clase: "vidrio", sombra: false, orden: 8 });
    this.grupo("azotea", B.azotea(), 1);
    this.grupo("entrada", B.entrada(), 1);
    this.grupo("aislador", B.aislador(), 30);
    this.grupo("aislador_c", B.aislador(true), 1);
    this.grupo("oficina", B.oficina(), 1);
    this.grupo("escritorio", B.escritorio(), 6);
    this.grupo("silla", B.silla(), 6);
    this.grupo("lampara", B.lampara(), 8);
    this.grupo("masa", B.masa(), 1);
    this.grupo("balcon", B.balcon(13), 2);
    this.grupo("patineta", B.patineta(), 1);
    this.grupo("ruedita", B.ruedita(), 4);
    this.grupo("muro0", B.muro(false), 160);
    this.grupo("muro1", B.muro(true), 120);
    this.grupo("semaforo", B.semaforo(), 4);
  }
  /** Lo que corta el suelo va sin la ciudad de alrededor. */
  vacia(corta = false) {
    super.vacia();
    for (const [k, g] of Object.entries(this.g)) if (/^(tierra|cuadra|calle|bosque|arbol)/.test(k)) g.raiz.visible = !corta;
  }

  /** Lo que se corre la torre a la altura `h`. */
  corrido(h: number, q: Torre) { return (q.base ?? 0) + (q.curva ?? 0) * lim(h / ALTO) ** 1.5; }
  torre(q: Torre = {}) {
    const [a, b] = [q.de ?? 0, q.a ?? E.pisos];
    for (let i = a; i < b; i++) {
      const [x0, x1] = [this.corrido(i * E.piso, q), this.corrido((i + 1) * E.piso, q)];
      const M = sesga(x0, (q.y ?? 0) + i * E.piso + 0.25, q.z ?? 0, (x1 - x0) / E.piso);
      const ve = q.hueso && i >= q.hueso[0] && i < q.hueso[1];
      this.mas(ve ? "hueso" : i ? `nivel${i % 2}` : "nivel2", M, i % 6 === 5 ? "#ffc53a" : this.color);
      if (ve) this.mas("cristal", M); else this.mas("vidrios", M, undefined, i / 99);
    }
    if (b === E.pisos) this.mas("azotea", mat(this.corrido(ALTO, q), (q.y ?? 0) + ALTO + 0.25, q.z ?? 0), this.color);
    if (a === 0 && !q.sinEntrada) this.mas("entrada", mat(q.base ?? 0, (q.y ?? 0) + 0.1, q.z ?? 0), this.color);
  }
  /** La calle de enfrente: semáforos, faroles y autos parados. Con la cámara en la calle, sin los semáforos ni el carril de este lado (`lejos`). */
  calle(T: number, para = true, lejos = true) {
    this.mas("acera", mat(0, 0.1, 25));
    if (lejos) for (const s of [-1, 1]) this.mas("semaforo", mat(s * 20, 0.1, 27 * (s > 0 ? 1 : 0.95), s > 0 ? 0 : Math.PI));
    for (let i = -6; i <= 6; i++) this.mas("luminaria", mat(i * 15 + 6, 0.1, 24.4, Math.PI));
    for (let i = -18; i < 18; i++) this.mas("guia", mat(i * 6, 0.05, 33, 0, [3, 0.02, 0.16]), "#f5f1e6");
    for (let i = 0; i < 9; i++) this.mas("guia", mat(-27.5 + i * 0.01, 0.05, 27 + i * 1.5, 0, [3.4, 0.02, 0.7]), "#f5f1e6");
    this.transito(para ? 0 : T, 30, 1, 9, 14); if (lejos) this.transito(para ? 0.6 : T, 36.5, -1, 8, 17);
  }
  /** Un trozo de tierra de `w` de ancho, con su cara de arriba en `y`, subido `sube`. `e`, la escala de sus capas. */
  tierra(x: number, y: number, z: number, w: number, hondo: number, l: number, sube = 0, e = 1, k = 0) {
    const g = this.g.terreno;
    const i = g.cuantos;
    if (i >= g.max) return;
    // `k`: lo que sube de un lado al otro
    const M = new THREE.Matrix4().set(w, 0, 0, x, k * w, hondo, 0, y - hondo / 2, 0, 0, l, z, 0, 0, 0, 1);
    g.camina(i, e, 0, 0);
    this.mas("terreno", M, "#ffffff", sube);
  }
  /** El suelo cortado bajo la torre: sus capas, los tubos, las raíces, el cajón de concreto y los aisladores. `s`: lo que se ha corrido el suelo. */
  cimiento(s: number, base: number, ancho = 46, hondo = 15, fondo = true) {
    const [w, l] = [E.w, E.l];
    const cara = l / 2 + 2;
    for (const q of [-1, 1]) {
      const x = s + q * (w / 2 + 2 + (ancho - 4) / 2);
      if (fondo) this.tierra(x, 0.06, -2, ancho - 4, hondo, l + 8);
      // el muro del cajón y la banqueta, con su guarnición
      this.mas("bloque", mat(s + q * (w / 2 + 1.75), -2.35, 0, 0, [0.5, 5.1, l + 4]), "#d2c8b6");
      if (!fondo) continue;
      this.mas("losa", mat(x, 0.16, -2, 0, [ancho - 4, 0.24, l + 8.1]), "#d9c9ab");
      for (let i = 0; i < 13; i++) this.mas("losa", mat(s + q * (w / 2 + 3 + i * 1.9), 0.29, cara - 1.5, 0, [1.82, 0.04, 2.9]), i % 2 ? "#e9d9b8" : "#c9b48e");
      // lo que va enterrado: el agua, el drenaje y los cables
      for (let i = 0; i * 8 < ancho - 4; i++) { const X = s + q * (w / 2 + 6 + i * 8); this.mas("tubo", mat(X, -2.5, cara - 0.1, 0, [1.01, 0.42, 0.42]), "#3a7fb0"); this.mas("tubo", mat(X, -4.15, cara + 0.05, 0, [1.01, 0.62, 0.62]), "#b5643a"); this.mas("tubo", mat(X, -1.55, cara, 0, [1.01, 0.16, 0.16]), "#ffc53a"); }
      for (let i = 0; i < 3; i++) { const X = s + q * (w / 2 + 6.4 + i * 7.5); this.mas("raices", mat(X, -0.05, cara - 0.15, i, [1.1, 0.95, 1.1])); this.mas("copa", mat(X, 0.2, cara - 2.6, i * 2, 0.72), VERDES[i + (q > 0 ? 1 : 0)]); }
    }
    this.mas("bloque", mat(s, -4.95, 0, 0, [w + 4, 0.9, l + 4]), "#d2c8b6");
    if (fondo) this.tierra(s, -5.38, -2, w + 4, hondo - 5.4, l + 8);
    // entre el cajón y la torre, los aisladores: abajo van con el suelo; arriba, con ella
    for (let i = 0; i < 5; i++) for (const z of [l / 2 - 1.2, -1, -l / 2 + 1]) {
      const x = -w / 2 + 1.4 + (i * (w - 2.8)) / 4;
      this.mas("bloque", mat(s + x, -4, z, 0, [2.1, 1, 2.1]), "#c9bda8");
      this.mas("aislador", sesga(s + x, -3.5, z, base - s, [1.25, 1.75, 1.25]), "#ffc53a");
      this.mas("losa", mat(base + x, -1.45, z, 0, [1.7, 0.6, 1.7]), this.color);
    }
    // las luces del sótano y la franja de la orilla que se mueve
    for (let i = 0; i < 4; i++) this.mas("guia", mat(base - 7.2 + i * 4.8, -1.2, l / 2 - 0.3, 0, [1.5, 0.08, 0.16]), "#ffe7b8");
    this.mas("losa", mat(base, -0.55, 0, 0, [w + 0.9, 1.1, l + 0.9]), "#eee0c4");
    for (let i = 0; i < 38; i++) this.mas("losa", mat(base - w / 2 - 0.15 + i * 0.6, -0.97, l / 2 + 0.46, 0, [0.6, 0.26, 0.04]), i % 2 ? "#ffc024" : "#1b1d22");
  }
  /** Un edificio de ladrillo sin nadie. `cae`: los segundos que lleva cayéndose; antes, `raja` de 0 a 1. */
  ladrillo(X: number, Z: number, raja: number, cae: number, T: number) {
    const [n, pisos] = [7, 8];
    for (let j = 0; j < pisos; j++) for (let i = 0; i < n; i++) for (const cara of [0, 1]) {
      // de frente, y el costado que se alcanza a ver
      if (cara && i > 4) continue;
      const id = j * 20 + i + cara * 300;
      const toca = 0.1 + (1 - j / pisos) * 0.5 + azar(id, 2) * 0.35 - (i / n) * 0.2;
      const d = Math.max(0, cae - toca);
      const t = raja * (0.02 + 0.05 * azar(id, 3)) * Math.sin(T * 30 + id);
      const y0 = 0.95 + j * 1.75;
      const cayo = 4.9 * d * d;
      const suelo = Math.min(y0, 0.25 + azar(id, 4) * 1.3);
      const y = Math.max(suelo, y0 - cayo);
      const k = (y0 - y) / Math.max(0.5, y0 - suelo);
      const [dx, dz] = [(azar(id, 5) - 0.5) * 3.4 * k, azar(id, 6) * 4.2 * k];
      const M = cara ? mat(X + n + dx * 0.6 + dz * 0.5, y, Z - 1 - i * 2, Math.PI / 2 + t) : mat(X - n + 1 + i * 2 + dx + t, y, Z + dz, t * 2);
      M.multiply(mat(0, 0, 0, 0, 1, -1.35 * k * (0.5 + azar(id, 7)), (azar(id, 8) - 0.5) * 2.2 * k));
      this.mas(j % 2 === (cara ? 1 : 0) && (i + cara) % 2 === 0 ? "muro1" : "muro0", M);
    }
    if (cae < 0.35) { this.mas("losa", mat(X, 7, Z - 5.2, 0, [n * 2 - 0.4, 14, 9.6]), "#5d4a3e"); this.mas("losa", mat(X, 14.2, Z - 4.9, 0, [n * 2 + 0.7, 0.5, 11]), "#f5f1e6"); }
    else this.mas("losa", mat(X + cae, Math.max(1, 14.2 - 4.9 * (cae - 0.35) ** 2), Z - 4.9, 0, [n * 2 + 0.7, 0.5, 11], 0, -0.16 * Math.min(1, cae)), "#f5f1e6");
  }
}

/* ---------- las vistas ---------- */

const DIA: Luz = { hora: 0.88, sol: [-140, 26] };
const A0 = 20 * E.piso;

function calleQueMira({ m, t, T }: Ctx<Edificio>, calma: boolean): Mirada {
  const s = calma ? 0 : sismo(T) * 0.22;
  m.torre({ curva: calma ? 0.5 * mece(T) : 5.5 * mece(T), base: 0 });
  m.calle(T, !calma);
  const g = calma ? (["celebra", "senala", "celebra", "sorpresa"] as const) : (["equilibra", "sorpresa", "preocupa", "equilibra"] as const);
  [[6, -1.5, 20.4, 0.35], [16, 0.25, 19.2, -0.1], [9, 1.75, 20.8, -0.45], [4, 3.6, 17.6, -0.4]].forEach(([i, x, z, ry], k) => m.gente({ i, x, y: 0.2, z, ry, gesto: g[k], cara: calma ? "feliz" : undefined, hacia: [0.1, 0.9] }, T + i));
  for (let k = 0; k < 7; k++) m.gente({ i: k + 12, x: -15 + k * 5 + azar(k, 1) * 2, y: 0.2, z: 13 + azar(k, 2) * 3, ry: (azar(k, 3) - 0.5) * 2, gesto: calma ? "pie" : (["sorpresa", "equilibra"] as const)[k % 2] }, T + k);
  if (calma) m.aves(T, [-8, 44, -6], 22, 2);
  const u = viaje(t / 2.5);
  return mira(mas([lerp(-2.6, -1.4, u) - s, lerp(1.15, 1.35, u), lerp(25.8, 24.8, u)], pulso(T, calma ? 0.02 : 0.07)), [lerp(0.6, 0.2, u) - s * 0.6, lerp(11.1, 10, u), 4], 82, { ...DIA, corre: [0, 0.24], gira: { eje: [0.3, 1, 20], da: [0.66, -0.38] }, ancha: { corre: [0.16, 0.2] }, hora: calma ? 1.05 : 0.88, sol: calma ? [-148, 20] : [-136, 26], r: 46, centro: [0, 12, 10], cerca: 0.3 });
}

/** La orilla de la torre, su junta abierta y la regla: se corre lo que dice el hecho. `zapatos`: ese mismo hueco, medido a zapatos. */
function junta({ m, t, T, valor }: Ctx<Edificio>, zapatos: boolean): Mirada {
  const x = zapatos ? 0 : corre(t, valor);
  const hueco = zapatos ? valor : valor * 1.5 + 0.1;
  const FRENTE = 2.05;
  // la torre de verdad, metida un paso de la orilla de su base
  m.torre({ base: x - E.w / 2 - 0.75, y: 0.16, z: FRENTE - E.l / 2 - 1.3, a: 4, sinEntrada: true });
  m.mas("bloque", mat(x - 6, -0.14, FRENTE - 7, 0, [12, 0.62, 14]), "#f0dfbd");
  m.mas("losa", mat(x - 6, -0.3, FRENTE - 6.99, 0, [12.02, 0.3, 14.02]), m.color);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) m.mas("losa", mat(x - 0.48 - i * 0.9, 0.18, FRENTE - 0.5 - j * 0.9, 0, [0.88, 0.02, 0.88]), (i + j) % 2 ? "#c98a52" : "#dba56a");
  m.mas("guia", mat(x - 0.025, 0.195, FRENTE - 6, 0, [0.05, 0.02, 12]), FUERZA);
  // el hueco: sus muros, el piso de abajo, los aisladores y sus luces
  m.mas("bloque", mat(hueco + 0.3, -1.95, FRENTE - 7, 0, [0.6, 3.9, 14]), "#d9ccb4"); m.mas("bloque", mat(hueco / 2, -3.9, FRENTE - 7, 0, [20, 0.3, 14]), "#c9bda8"); m.mas("bloque", mat(0, -1.95, FRENTE + 0.3, 0, [24, 3.9, 0.6]), "#cdbfa6");
  for (let j = 0; j < 4; j++) { m.mas("aislador", sesga(-0.75, -3.72, 0.7 - j * 3, x, [1.1, 2.4, 1.1]), "#ffc53a"); m.mas("losa", mat(x - 0.75, -0.95, 0.7 - j * 3, 0, [1.5, 0.8, 1.5]), m.color); m.mas("guia", mat(hueco - 0.03, -1.1, 0.9 - j * 2, 0, [0.06, 0.08, 1.1]), "#ffe2a8"); }
  // la plaza, que se queda quieta: sus baldosas y la orilla de acero
  const baldosa = (X: number, Z: number, k: number) => m.mas("losa", mat(X, 0.06, Z, 0, [0.585, 0.12, 0.585]), ["#e2cfa8", "#d3b98c", "#dcc59b", "#e8d8b6"][(k * 7) % 4]);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 16; j++) baldosa(hueco + 0.36 + i * 0.6, FRENTE - 0.3 - j * 0.6, i * 3 + j);
  for (let i = -9; i < 9; i++) for (let j = 0; j < 5; j++) baldosa(i * 0.6 + 0.3, FRENTE + 0.36 + j * 0.6, i * 3 + j + 60);
  m.mas("losa", mat(hueco + 0.03, 0.065, FRENTE - 6.5, 0, [0.06, 0.13, 13]), "#56606c"); m.mas("losa", mat(hueco / 2 - 3, 0.065, FRENTE + 0.03, 0, [14, 0.13, 0.06]), "#56606c");
  for (let j = 0; j < 3; j++) { m.mas("losa", mat(hueco + 2.1, 0.3, -2.4 - j * 3.2, 0, [1.2, 0.5, 1.2]), "#b9a482"); m.mas("copa", mat(hueco + 2.1, 0.4, -2.4 - j * 3.2, j, 0.5), VERDES[j]); }
  const g = Math.max(0.12, valor * (zapatos ? 0.24 : 0.32));
  m.regla(mat(0, 0.15, FRENTE + 0.09 + g / 2, 0, 1, -1.15), valor, g);
  for (const [X, c] of [[0, FUERZA], [zapatos ? valor : x, AVISO]] as const) m.mas("guia", mat(X, 0.2, FRENTE - 0.02, 0, [0.014, 0.03, 0.2]), c);
  const k = viaje(t / 3);
  const c = valor / 2;
  if (zapatos) {
    // una tabla cruza el hueco, y los zapatos van uno tras otro, de orilla a orilla
    const Z = FRENTE - 0.27;
    m.mas("losa", mat(c, 0.215, Z, 0, [valor + 0.5, 0.03, 0.27]), "#a8683a");
    const n = Math.max(1, Math.floor(valor / 0.3 + 1e-6));
    for (let i = 0; i < n; i++) { const d = t - 0.12 - i * 0.45; if (d < 0) continue; const alto = d < 0.2 ? 0.45 * (1 - (d / 0.2) ** 2) : 0.03 * Math.max(0, Math.sin((d - 0.2) * 22)) * Math.exp(-9 * (d - 0.2)); m.mas("zapato", mat(i * 0.3, 0.23 + alto, Z, 0, [1, 1, 1.1], 0, d < 0.2 ? 0.25 : 0), i % 2 ? "#1f8f9a" : "#e2401f"); m.polvo(d - 0.2, [i * 0.3 + 0.15, 0.24, Z + 0.1], 7, 0.08, "#e0cfae", i * 9, 0.5); }
    return mira(mas([c + lerp(0.34, 0.16, k), lerp(1.3, 1.16, k), FRENTE + lerp(1.62, 1.44, k)], pulso(T, 0.004)), [c - 0.01, 0.17, FRENTE - 0.16], 44, { ancha: { fov: 31, corre: [0.24, 0.14] }, hora: 0.85, sol: [142, 34], r: 4, centro: [c, 0, FRENTE], cerca: 0.05, foco: [1.75, 4], gira: { da: [-0.24, 0.2] } });
  }
  m.gente({ i: 4, x: hueco + 0.3, y: 0.12, z: FRENTE - 1.15, ry: -0.3, gesto: "sorpresa" }, T);
  const l = 0.55 + valor * 1.1;
  return mira(mas([c + lerp(0.95, 0.6, k) * l, 0.4 + l * lerp(1.85, 1.66, k), FRENTE + l * lerp(2.8, 2.25, k)], pulso(T, 0.006)), [c + lerp(0.3, 0.22, k), lerp(0.37, 0.31, k), FRENTE - 0.7], 53, { ancha: { fov: 42, corre: [0.22, -0.02] }, hora: 0.85, sol: [142, 32], r: 9, centro: [0.5, 0, 0], cerca: 0.1, gira: { da: [-0.3, -0.16] } });
}

export const VISTAS: Vistas<Edificio> = {
  // en un piso alto: todo se va de lado
  oficina: ({ m, t, T }) => {
    const w = mece(T * 2);
    const x = 1.1 * w;
    const M = mat(x, A0, 0, 0, 1, 0, -0.03 * w);
    m.mas("oficina", M, m.color);
    for (const [k, dx, dz, g] of [[0, -2.5, -2.4, 0.25], [1, 2.9, -2.5, -0.2], [2, 0.3, -3, 0]] as const) {
      const rueda = 0.5 * Math.sin((T * 4 * Math.PI) / PASO + 0.2 - k * 0.4);
      m.mas("escritorio", M.clone().multiply(mat(dx, 0, dz, g)));
      m.mas("silla", M.clone().multiply(mat(dx + 0.4 - rueda * 1.3, 0, dz + 1, 2.4 + k + rueda)), ["#e8633a", "#1f9a8a", "#7a4fd0"][k]);
    }
    for (const [k, dx] of [-3.6, 0, 3.6].entries()) m.mas("lampara", M.clone().multiply(mat(dx, 3.1, -1.6, 0, 1, 0, 0.5 * Math.sin((T * 4 * Math.PI) / PASO + 1.4 + k * 0.25))), ["#ffc53a", "#e8633a", "#ffc53a"][k]);
    m.gente({ i: 6, x: -0.75, y: 0, z: 0.1, ry: 0.35, gesto: "equilibra", en: M }, T);
    m.gente({ i: 9, x: 0.75, y: 0, z: -0.2, ry: -0.3, gesto: "sorpresa", en: M }, T);
    m.gente({ i: 16, x: 2.1, y: 0, z: -0.9, ry: -0.5, gesto: "equilibra", en: M }, T + 1);
    for (let i = 0; i < 16; i++) { const q = (azar(i, 31) + t * 0.5) % 1; m.mas("losa", M.clone().multiply(mat((azar(i, 32) - 0.5) * 9 + w, 2.6 * (1 - q), (azar(i, 33) - 0.6) * 4, i + q * 5, [0.21, 0.004, 0.29], q * 7 + i, Math.sin(q * 9 + i))), "#fffdf5"); }
    const k = viaje(t / 2.5);
    return mira(mas([x * 0.35 + lerp(-0.9, -0.3, k), A0 + lerp(1.75, 1.55, k), lerp(5.3, 4.6, k)], pulso(T, 0.05)), [x * 0.6 + 0.35, A0 + 1.22, -1], 64, { hora: 0.8, expo: 1.3, sol: [-150, 30], r: 12, centro: [0, A0, -1], cerca: 0.15 });
  },
  calle: (c) => calleQueMira(c, false),
  // entero, desde el aire
  avenida: ({ m, t, T }) => {
    m.torre({ curva: 6.5 * mece(T) });
    m.calle(T);
    const s = sismo(T) * 0.5;
    for (let i = 0; i < 9; i++) m.polvo((t + azar(i, 1)) % 1.6, [(azar(i, 2) - 0.5) * 120, 0.5, -20 - azar(i, 3) * 90], 9, 7, "#d9cdb6", i * 5);
    m.aves(T, [18, 66, 16], 26, 2.4);
    const k = viaje(t / 2.5);
    return mira(mas([lerp(46, 34, k) - s, lerp(70, 54, k), lerp(112, 98, k)], pulso(T, 0.2)), [0, lerp(46, 48, k), 0], 54, { ...DIA, r: 110, centro: [0, 20, 0], cerca: 2 });
  },
  // la regla en la junta: el edificio se corre lo que dice el hecho, ni un palmo más
  foso: (c) => junta(c, false),
  // lo mismo, con algo que todos conocen: cuántos zapatos en fila caben ahí
  zapatos: (c) => junta(c, true),
  // la sacudida sube por la tierra hasta el edificio
  ondas: ({ m, t, T }) => {
    const ola = (x: number) => 0.9 * Math.sin(x * 0.2 - t * 9) * suave(0, 0.35, t) * (0.55 + 0.45 * suave(11, 20, Math.abs(x)));
    const s = 0.55 * Math.sin(-t * 9);
    const cara = 9;
    const PASO_X = 0.9;
    for (let i = -52; i <= 52; i++) {
      const x = i * PASO_X;
      const k = (ola(x + PASO_X / 2) - ola(x - PASO_X / 2)) / PASO_X;
      const fuera = Math.abs(x) > 13.3;
      m.tierra(x, fuera ? ola(x) : -5.3, -3 + 0.012 * (i & 1), PASO_X * 1.03, fuera ? 44 : 38.7, cara * 2 + 6, ola(x), 2.3, k);
      if (!fuera) continue;
      const gira = Math.atan(k);
      m.mas("losa", mat(x, ola(x) + 0.12, -3, 0, [PASO_X * 1.03, 0.26, 24.2], 0, gira), Math.abs(x) < 20 ? "#dccba9" : "#6b6d72");
      if (Math.abs(x) >= 20 && i % 3 === 0) m.mas("guia", mat(x, ola(x) + 0.27, 5.6, 0, [1.3, 0.03, 0.2], 0, gira), "#f5f1e6");
      if (Math.abs(x) > 21 && i % 7 === 0) m.mas(i % 2 ? "auto0" : "auto1", mat(x, 0.26 + ola(x), 7.2, Math.PI / 2, 1, 0, 0).premultiply(mat(0, 0, 0)), ["#2f6fe0", "#f3eedd", "#1f9a8a", "#ffc53a"][Math.abs(i) % 4]);
    }
    for (const x of [-18.6, -15.6, 15.6, 18.6]) { m.mas("raices", mat(x, ola(x) - 0.05, cara - 0.1, x, [1.5, 1.2, 1.3])); m.mas("copa", mat(x, ola(x) + 0.2, 4.6, x, 0.85, 0, 0.05 * Math.cos(x * 0.2 - t * 9)), VERDES[Math.abs(Math.round(x)) % 5]); }
    for (let i = -6; i <= 6; i++) { const x = i * 4; if (Math.abs(x) < 15) continue; for (const [y, g, c] of [[-4.2, 0.6, "#3a7fb0"], [-7.4, 0.85, "#b5643a"]] as const) m.mas("tubo", mat(x, y + ola(x), cara + 0.05, 0, [1.02, g, g], 0, Math.atan((ola(x + 2) - ola(x - 2)) / 4)), c); }
    m.cimiento(s, 0, 4, 15, false);
    m.torre({ hueso: [0, 24], a: 9, curva: 0 });
    const k = viaje(t / 2.4);
    const v = mira(mas([lerp(12, 5, k), lerp(4, 9, k), lerp(84, 78, k)], pulso(T, 0.1)), [0, 2.5, 0], 52, { ...DIA, sol: [-168, 36], r: 52, centro: [0, 2, 0], cerca: 1 });
    // las ondas, desde lo hondo
    for (let n = 0; n < 4; n++) { const r = 8 + ((n * 9 + t * 22) % 36); const f = Math.sin((Math.PI * (r - 8)) / 36); for (let a = 0; a < 26; a++) { const g = Math.PI * (0.06 + (a / 26) * 0.88); const q = (h: number): P3 => [Math.cos(h) * r, -40 + Math.sin(h) * r, 9.6]; const [p, w] = [q(g), q(g + 0.085)]; if (p[1] > -6.4 || f < 0.1) continue; m.mas("brasa", tiende(p, w, 0.3 * f), FUERZA); if (a % 3 === 0) m.resplandor(v, p, 6, "#ff9a1e", 0.35 * f); } }
    return v;
  },
  // el esqueleto: el empujón sube de piso en piso y las columnas lo reparten
  pisos: ({ m, t, T }) => {
    const q: Torre = { curva: 5 * mece(T * 1.5), hueso: [0, E.pisos] };
    m.torre(q);
    m.calle(T);
    const k = viaje(t / 2.2);
    const h = lerp(16, 46, suave(0, 1, t / 2.2));
    const v = mira(mas([lerp(-25, -31, k), h - 6, lerp(34, 32, k)], pulso(T, 0.1)), [0, h + 3, 0], 56, { ...DIA, sol: [-120, 36], r: 60, centro: [0, h, 0], cerca: 1 });
    const va = t * 11;
    for (let i = 0; i < Math.min(E.pisos, va); i++) {
      const [a, b] = [m.corrido(i * E.piso, q), m.corrido((i + 1) * E.piso, q)];
      const f = lim(va - i);
      for (let c = 0; c <= 4; c++) { const x = -E.w / 2 + 0.4 + (c * (E.w - 0.8)) / 4; const p: P3 = [a + x, i * E.piso + 0.3, E.l / 2 - 0.05]; m.mas("brasa", tiende(p, mezcla(p, [b + x, (i + 1) * E.piso + 0.3, E.l / 2 - 0.05], f), 0.2), FUERZA); if (c % 2 === 0) m.resplandor(v, p, 5, "#ff9a1e", 0.25); }
      if (i % 3 === 0) m.mas("brasa", tiende([b - E.w / 2, (i + 1) * E.piso - 0.1, E.l / 2], [b - E.w / 2 + E.w * f, (i + 1) * E.piso - 0.1, E.l / 2], 0.16), FUERZA);
    }
    return v;
  },
  // cortado por abajo: el suelo va y viene, y el edificio se queda
  aisladores: ({ m, t, T }) => {
    const s = 0.95 * sismo(T);
    m.cimiento(s, 0);
    m.torre({ a: 3, hueso: [0, 1], sinEntrada: true });
    // abajo nadie se cae; en la calle, sí
    for (const [i, x, g, r] of [[6, -6, "pie", 0.3], [16, -2.6, "piensa", -0.2], [9, 3.2, "celebra", -0.3]] as const) m.gente({ i, x, y: 0.4, z: 7.2, ry: r, gesto: g }, T);
    for (const [i, x] of [[4, -14.8], [11, 15.3], [10, 17.4]] as const) m.gente({ i, x: x + s, y: 0.32, z: 7, ry: x < 0 ? 0.5 : -0.5, gesto: "equilibra" }, T + i);
    m.mas("auto1", mat(-19 + s, 0.32, 4.4, Math.PI / 2), "#2f6fe0"); m.mas("auto0", mat(22 + s, 0.32, 4.4, -Math.PI / 2), "#f3eedd");
    const k = viaje(t / 2.5);
    const v = mira(mas([lerp(-11.5, -9.5, k), lerp(1.4, 0.6, k), lerp(32, 29, k)], pulso(T, 0.04)), [lerp(-7.6, -6.6, k), -0.8, 0], 50, { ...DIA, sol: [-164, 32], expo: 1.1, r: 30, centro: [0, -1, 4], cerca: 0.5, gira: { da: [0.42, -0.2] } });
    const d = Math.sign(sismo(T + 0.05) - sismo(T - 0.05)) || 1;
    for (const x of [-16.5, -5.5, 5.5, 16.5]) { m.mas("flecha", mat(x + s + d * 0.6, -6.6, 10.5, 0, [1, 1.3, 1], 0, d > 0 ? Math.PI / 2 : -Math.PI / 2), FUERZA); m.resplandor(v, [x + s, -6.6, 11], 5, "#ff9a1e", 0.3); }
    return v;
  },
  // un aislador por dentro: goma, acero y un corazón de plomo
  capas: ({ m, t, T }) => {
    const s = 0.34 * Math.sin((t * 2 * Math.PI) / 1.7);
    m.mas("bloque", mat(s, -0.31, 0, 0, [2.3, 0.62, 2.3]), "#d6c9b2"); m.mas("bloque", mat(s, -0.9, -6, 0, [40, 0.56, 34]), "#bdb19c");
    for (const q of [-1, 1]) m.mas("losa", mat(s, -0.12, q * 1.155, 0, [2.3, 0.1, 0.01]), "#ffc024");
    m.mas("bloque", mat(0, 1.3, 0, 0, [1.9, 0.6, 1.9]), "#e6d8bd"); m.mas("losa", mat(0, 1.12, 0, 0, [1.92, 0.12, 1.92]), m.color);
    m.mas("bloque", mat(0, 2, -6, 0, [30, 0.8, 34]), "#dccdb0");
    // las vigas de la torre, un tubo y las lámparas del sótano
    for (const a of [-1, 1]) m.mas("losa", mat(a * 1.9, 1.5, -6, 0, [0.3, 0.3, 34]), m.color); m.mas("losa", mat(0, 1.5, -1.9, 0, [30, 0.3, 0.3]), m.color);
    for (let i = 0; i < 4; i++) m.mas("guia", mat(1.1 - i * 0.1, 1.575, -1 - i * 3.2, 0, [0.9, 0.05, 0.14]), "#ffe7b8");
    m.mas("aislador_c", sesga(s, 0, 0, -s), "#ffc53a");
    for (let i = 1; i < 6; i++) for (const q of [-1, 1]) { const [x, z] = [q * (2.6 + (i % 2) * 1.6), -i * 3.4]; m.mas("bloque", mat(s + x, -0.31, z, 0, [2, 0.62, 2]), "#cfc2ab"); m.mas("aislador", sesga(s + x, 0, z, -s), "#ffc53a"); m.mas("bloque", mat(x, 1.3, z, 0, [1.6, 0.6, 1.6]), "#e6d8bd"); }
    for (const y of [1.6, 1.25]) m.mas("tubo", mat(0, y, -18.6, 0, [5, 0.13, 0.13]), y > 1.5 ? "#c9502c" : "#3a7fb0");
    m.mas("bloque", mat(0, 0.6, -21, 0, [40, 4, 0.4]), "#b3a78f");
    // en cada extremo se sacude el polvo que traía encima
    for (let n = 0; n < 3; n++) { const d = t - 0.42 - n * 0.85; m.polvo(d, [0, 0.12, 0.62], 10, 0.3, "#d9c7a6", n * 17, 0.8); for (let i = 0; i < 9; i++) { const y = 0.95 - 4.9 * d * d * 0.7; if (d > 0 && y > 0.05) m.mas("cascote", mat((azar(i, n) - 0.5) * 1.3, y - azar(i, n + 3) * 0.1, 0.62 + azar(i, n + 7) * 0.25, i + d * 6, 0.006 + 0.012 * azar(i, n + 9)), "#c9b48c"); } }
    m.gente({ i: 21, x: -1.35 + s, y: -0.62, z: -2.1, ry: 0.7, gesto: "sorpresa", hacia: [0.5, -0.4] }, T);
    const k = viaje(t / 2.5);
    const v = mira(mas([lerp(1.9, 1.35, k), lerp(1.25, 0.98, k), lerp(3.7, 3.15, k)], pulso(T, 0.006)), [-0.1, 0.5, 0], 46, { hora: 0.8, expo: 1.55, sol: [150, 24], r: 5, centro: [0, 0.4, 0], cerca: 0.05, foco: [3.3, 5] });
    m.resplandor(v, [s * 0.5 + 0.06, 0.5, 0.2], 0.9, "#ffb04a", 0.25 + 0.2 * Math.abs(Math.sin((t * 2 * Math.PI) / 1.7)));
    return v;
  },
  // la bola de lo alto se va al lado contrario y frena el vaivén
  pendulo: ({ m, t, T }) => {
    const w = mece(T * 1.5);
    const M = mat(0.9 * w, 0, 0, 0, 1, 0, -0.025 * w).premultiply(mat(0, A0, 0));
    const P = (x: number, y: number, z: number) => en(M, [x, y, z]);
    const pon = (id: string, q: THREE.Matrix4, c?: string) => m.mas(id, M.clone().multiply(q), c);
    // los cuatro pisos de arriba, cortados
    for (const y of [-4.2, 9.6]) pon("losa", mat(0, y, -2, 0, [17, 0.5, 14]), "#eee4d0");
    // el techo, con sus vigas y sus luces
    for (const z of [-7, -4.6, -0.2, 2.2, 4.6]) pon("losa", mat(0, 9.15, z, 0, [16, 0.45, 0.34]), m.color); for (const x0 of [-5.4, 5.4]) pon("losa", mat(x0, 9.1, -2, 0, [0.34, 0.5, 13.8]), m.color);
    for (const x0 of [-3.2, 3.2]) for (const z of [-5.8, 1, 3.4]) pon("guia", mat(x0, 9.25, z, 0, [2.6, 0.08, 0.3]), "#ffe7b8");
    for (const s of [-1, 1]) { pon("losa", mat(s * 7.9, 2.7, -2, 0, [0.9, 13.4, 0.9]), m.color); pon("losa", mat(s * 7.9, 2.7, -8, 0, [0.9, 13.4, 0.9]), m.color); pon("losa", mat(s * 2.7, 2.7, -8.4, 0, [0.5, 13.4, 0.5]), m.color); viga2(m, P(s * 7.9, 9.2, -8.2), P(s * 2.7, -3.9, -8.2)); }
    for (const y of [0.4, 5]) pon("losa", mat(0, y, -8.4, 0, [16, 0.4, 0.4]), m.color);
    const x = -1.5 * w;
    const c: P3 = [x, 1.3, -2.4];
    pon("masa", mat(...c, 0, 2.5, 0, 0.1 * w), "#ffc53a");
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-0.12, 0, 0.12]) m.barra(P(a * 1.5 + d + x * 0.05, 9.4, -2.4 + b * 1.5), P(c[0] + a * 1.35 + d, c[1] + 1.5, c[2] + b * 1.35), 0.045, "#e9edf0");
    // los amortiguadores que le quitan fuerza
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const [p, q] = [P(a * 5, -3.9, -2.4 + b * 2.6), P(c[0] + a * 1.3, c[1] - 1.9, c[2] + b * 0.9)]; m.barra(p, mezcla(p, q, 0.62), 0.2, "#e2401f"); m.barra(mezcla(p, q, 0.5), q, 0.1, "#dfe5ea"); }
    // los que suben a verla
    pon("balcon", mat(0, -3.5, 3.4), undefined);
    for (const [i, px, g, r] of [[6, -2.5, "senala", 2.6], [16, -0.6, "sorpresa", 3.3], [10, 1.5, "celebra", 2.9], [4, 3, "sorpresa", 3.6]] as const) m.gente({ i, x: px, y: -3.5, z: 3.3, ry: r, gesto: g, hacia: [0.3, 0.6], en: M }, T);
    const k = viaje(t / 2.5);
    const v = mira(mas([lerp(-2.6, -1.2, k), A0 + lerp(-0.4, 0.4, k), lerp(18.5, 16.5, k)], pulso(T, 0.03)), [0.45 * w, A0 + 0.9, -2], 56, { hora: 0.95, expo: 1.1, sol: [-150, 24], r: 20, centro: [0, A0, 0], cerca: 0.3, gira: { da: [-0.26, -0.13] } });
    m.resplandor(v, P(c[0], c[1], c[2] + 2.6), 7, "#ffb04a", 0.22);
    return v;
  },
  // quien va sobre ruedas se queda en su sitio; quien pisa el suelo se va con él
  patineta: ({ m, t, T }) => {
    const s = 0.55 * Math.sin((T * 2 * Math.PI * 2) / PASO + 0.3);
    m.mas("losa", mat(s, 0.32, 18, 0, [5.4, 0.3, 2.7]), "#eee4d0");
    for (let i = 0; i < 9; i++) m.mas("losa", mat(s - 2.4 + i * 0.6, 0.475, 18, 0, [0.3, 0.02, 2.68]), i % 2 ? m.color : "#ffc53a");
    for (const q of [-1, 1]) m.mas("losa", mat(s, 0.32, 18 + q * 1.37, 0, [5.44, 0.34, 0.05]), "#141c30");
    for (let i = 0; i < 4; i++) m.mas("barra", tiende([-2 + i * 1.33, 0.22, 17], [-2 + i * 1.33, 0.22, 19.2], 0.1), "#dfe5ea");
    m.calle(T, false);
    const P = mat(-0.95 + s * 0.06, 0.485, 18.25);
    m.mas("patineta", P, "#1f9a8a");
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.mas("ruedita", P.clone().multiply(mat(a * 0.28, 0.055, b * 0.11, 0, 1, 0, (s * 0.94) / 0.055)));
    m.gente({ i: 9, x: -0.95 + s * 0.06, y: 0.63, z: 18.25, ry: 0.25, gesto: "celebra" }, T);
    m.gente({ i: 16, x: 0.95 + s, y: 0.485, z: 18.1, ry: -0.2, gesto: "equilibra", en: mat(0, 0, 0) }, T);
    for (let k = 0; k < 5; k++) m.gente({ i: k + 12, x: -7 + k * 3.4, y: 0.2, z: 12 + azar(k, 2) * 2, ry: (azar(k, 3) - 0.5), gesto: (["pie", "sorpresa", "celebra"] as const)[k % 3] }, T + k);
    m.torre({});
    const k = viaje(t / 2.4);
    const v = mira(mas([lerp(-0.6, -0.1, k), lerp(1.95, 1.75, k), lerp(25.6, 24.6, k)], pulso(T, 0.012)), [0, 1.32, 18], 46, { ...DIA, sol: [-152, 36], r: 14, centro: [0, 0, 17], cerca: 0.1, foco: [5, 3] });
    const d = Math.cos((T * 2 * Math.PI * 2) / PASO + 0.3) > 0 ? 1 : -1;
    for (const x of [-1.9, 1.9]) m.mas("flecha", mat(x + s, 0.32, 19.46, 0, [0.14, 0.2, 0.3], 0, d > 0 ? Math.PI / 2 : -Math.PI / 2), FUERZA);
    return v;
  },
  // el de ladrillo no cede: se raja
  grietas: ({ m, t, T }) => {
    const s = sismo(T * 1.4);
    m.ladrillo(-24, 18, 0.6 + 0.4 * Math.abs(s), 0, T);
    m.calle(T, true, false);
    // la grieta corre en zigzag por las juntas
    for (const [r, x0, y0] of [[0, -21.5, 3.2], [1, -25.2, 5.4], [2, -22.6, 8]] as const) {
      let p: P3 = [x0, y0, 18.16];
      const n = Math.floor(lim((t - 0.1 - r * 0.28) / 1) * 20);
      for (let i = 0; i < n; i++) { const q: P3 = [p[0] + (i % 2 ? 0.16 : 0.3) * (r === 1 ? -1 : 1) * (azar(i, r) > 0.25 ? 1 : -0.5), p[1] + 0.17 + 0.16 * azar(i, r + 5), 18.16]; m.mas("losa", tiende(p, q, 0.07 * (1 - i / 26)), "#1c1410"); if (i % 5 === 2) m.barra(p, [p[0] + 0.35, p[1] + 0.3, 18.16], 0.014, "#1c1410"); p = q; }
      if (n > 0 && n < 20) m.polvo(0.5, [p[0], p[1], 18.4], 6, 0.5, "#d9c6ae", r * 9);
    }
    for (let i = 0; i < 40; i++) { const d = (t + azar(i, 4)) % 1.1; m.mas("cascote", mat(-29 + azar(i, 5) * 10, Math.max(0.2, 3 + azar(i, 6) * 7 - 4.9 * d * d * 1.6), 18.4 + azar(i, 7) * 0.7, i + d * 5, 0.05 + 0.09 * azar(i, 8)), i % 3 ? "#b85a3c" : "#d9c6ae"); }
    const k = viaje(t / 1.8);
    return mira(mas([lerp(-12.5, -14, k), lerp(2.2, 2.6, k), lerp(37, 34.5, k)], pulso(T, 0.06)), [-21.6, lerp(7.4, 7.2, k), 17], 56, { ...DIA, sol: [-128, 40], r: 30, centro: [-23, 5, 18], cerca: 0.2, gira: { da: [0.38, -0.2] } });
  },
  derrumbe: ({ m, t, T }) => {
    m.ladrillo(-24, 18, 1, t + 0.1, T);
    m.calle(T, true, false);
    for (let i = 0; i < 5; i++) m.polvo(t - 0.35 - i * 0.14, [-30 + i * 3, 1, 21], 46, 5.4, "#d9c9b2", i * 31, 2.4);
    m.torre({ curva: 2 * mece(T) });
    const k = viaje(t / 2);
    return mira(mas([lerp(-38, -36, k), lerp(5.6, 5, k), lerp(50, 47.5, k)], pulso(T, 0.05 + 0.14 * Math.exp(-2 * Math.abs(t - 0.9)))), [-20, 7.4, 14], 56, { ...DIA, sol: [-130, 36], r: 46, centro: [-20, 5, 16], cerca: 0.6, gira: { da: [-0.38, 0.16] } });
  },
  calma: (c) => calleQueMira(c, true),
};

/** Una diagonal de la armadura de lo alto. */
function viga2(m: Edificio, a: P3, b: P3) { m.barra(a, b, 0.2, m.color); }
