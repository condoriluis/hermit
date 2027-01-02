/**
 * El ascensor al que se le corta el cable: el edificio cortado, su hueco y sus vistas. Sin sogas, la cabina cae libre un instante;
 * el freno la agarra de los rieles y la detiene en lo que diga su hecho (`cae`). Las fuerzas van encendidas.
 */
import * as THREE from "three";
import { azar, lerp, lim, sale, suave } from "../mundo/cuentas.ts";
import type { Elenco } from "../mundo/elenco.ts";
import { conDetalle, mat, type P3 } from "../mundo/motor.ts";
import type { Quien } from "../mundo/plan.ts";
import { AVISO, en, FUERZA, Gigante, mas, mezcla, mira, pulso, tiende, viaje, type Ctx, type Luz, type Mirada, type Vistas } from "./base.ts";
import { cae } from "./mide.ts";
import * as A from "./piezas-ascensor.ts";

const { H } = A;
const PAREDES = ["#f0c9a0", "#a9cbd0", "#f3e2bd", "#e3a98f", "#bcd0a6", "#d9c3e0"];
const TAPICES = ["#e8633a", "#2f6fe0", "#1f9a8a", "#d0417a", "#7a4fd0", "#ffb02e"];
const ARRIBA = H.pisos * H.piso;

type Cabe = { gente?: [number, number, number, number, Quien["gesto"], Quien["cara"]?][]; /** Cuánta luz da el plafón. */ luz?: number; sogas?: false; /** Hasta dónde ha subido la cuña, de 0 a 1. */ muerde?: number; brota?: number; /** La pared del frente. */ tapa?: boolean };
const PASAJE: NonNullable<Cabe["gente"]> = [[6, -0.52, -0.1, 0.25, "pie"], [33, 0.1, -0.42, 0, "pie"], [16, 0.6, 0.05, -0.3, "piensa"]];
const SUSTO: NonNullable<Cabe["gente"]> = [[6, -0.5, -0.05, 0.3, "equilibra", "sorpresa"], [33, 0.06, -0.45, 0, "sorpresa"], [16, 0.56, 0.1, -0.35, "equilibra", "sorpresa"]];
const ALIVIO: NonNullable<Cabe["gente"]> = [[6, -0.52, -0.1, 0.25, "celebra"], [33, 0.1, -0.42, 0, "sorpresa", "feliz"], [16, 0.6, 0.05, -0.3, "celebra"]];

export class Ascensor extends Gigante {
  protected monta(m: Elenco) {
    this.ciudad(m, (x, z) => Math.hypot(x, z - 4) > 24 && !(z > 0 && Math.abs(x) < 44));
    this.grupo("planta", [{ geo: A.planta(), desde: 9 }, { geo: conDetalle(0.6, A.planta), desde: 0 }], 24);
    this.grupo("hueco", A.hueco(), 26, { clase: "concreto" });
    this.grupo("avios", [{ geo: A.avios(), desde: 30 }, { geo: conDetalle(0.6, A.avios), desde: 0 }], 26);
    for (const t of [0, 1, 2]) this.dos(`mueble${t}`, () => A.muebles(t), 40, 30);
    this.grupo("cabina", A.cabina(), 2);
    this.grupo("plafon", A.plafon(), 2);
    this.grupo("respaldo", A.respaldo(), 2);
    this.grupo("marco", A.marco(), 2);
    this.grupo("riel", A.riel(), 280);
    this.grupo("freno", A.freno(), 4);
    this.grupo("cuna", A.cuna(), 8);
    this.grupo("contrapeso", A.contrapeso(), 2);
    this.grupo("polea", A.polea(), 2);
    this.grupo("motor", A.motor(), 1);
    this.grupo("vigila", A.vigila(), 2);
    this.grupo("pesa", A.pesa(), 4);
    this.grupo("aro", A.aro(), 1);
    this.grupo("quijada", A.quijada(), 2);
    this.grupo("resorte", A.resorte(), 6);
    this.grupo("vestibulo", A.vestibulo(), 2);
    this.grupo("techo", A.techo(), 2, { sombra: false });
    this.grupo("trenza", A.trenza(), 60);
    this.grupo("dedo", A.dedo(), 1);
    this.grupo("maquinas", A.maquinas(), 1);
    this.grupo("bajos", A.bajos(), 2);
    this.grupo("cielo", A.cielo(), 1, { sombra: false });
    this.grupo("hoja", A.hojaMetal(), 4);
    this.grupo("puerta", A.puerta(), 1);
    this.grupo("tope", A.tope(), 1);
    this.grupo("cuarto", A.cuarto(), 1);
  }
  /** Lo que se mira bajo tierra o entre cuatro paredes va sin ciudad. */
  vacia(corta = false) {
    super.vacia();
    for (const [k, g] of Object.entries(this.g)) if (/^(tierra|torreon|cuadra|calle|bosque|arbol)/.test(k)) g.raiz.visible = !corta;
  }

  /** El edificio cortado, del piso `a` al `b`. */
  casa(a: number, b: number, solo = false) {
    for (let k = Math.max(0, a); k <= Math.min(H.pisos - 1, b); k++) {
      const M = mat(0, k * H.piso, 0);
      this.mas("hueco", M);
      this.mas("avios", M);
      // el número del piso, pintado en el concreto
      if (k) this.escribe(String(k), M.clone().multiply(mat(-0.02, 2.55, H.fondo + 0.02)), 0.8, "#f0b429");
      if (solo) continue;
      this.mas("planta", M, PAREDES[k % PAREDES.length], undefined, "#c8643c");
      for (const s of [0, 1]) this.mas(`mueble${(k * 2 + s * 2 + (k % 3)) % 3}`, mat(s ? 6.7 : -6.2, k * H.piso, 0), TAPICES[(k * 5 + s * 3) % TAPICES.length]);
    }
    // el techo, con el cuarto de la máquina
    if (b >= H.pisos - 1 && !solo) { this.mas("losa", mat(0, ARRIBA + 0.02, -2.95, 0, [22.4, 0.3, 8.5]), "#d8cdb8"); this.mas("losa", mat(0.5, ARRIBA + 4.1, -1.3, 0, [7.4, 0.3, 5.4]), "#d8cdb8"); for (const x of [-3.1, 4.1]) this.mas("losa", mat(x, ARRIBA + 2.1, -1.3, 0, [0.24, 3.9, 5.2]), "#c8643c"); this.mas("bloque", mat(0.5, ARRIBA + 2.1, -3.9, 0, [7, 3.9, 0.24]), "#d3bf9c"); this.mas("maquinas", mat(0.3, ARRIBA + 0.17, -3.78)); }
  }
  /** Gente que vive en los pisos, entre `a` y `b`. */
  vecinos(a: number, b: number, T: number) {
    for (let k = a; k <= b; k++) for (const s of [0, 1]) if (azar(k, s + 3) > 0.25) this.gente({ i: k * 3 + s + 2, x: s ? 4 + azar(k, 5) * 4.5 : -3 - azar(k, 6) * 5, y: k * H.piso, z: -0.3 - azar(k, 7) * 0.6, ry: (s ? -0.7 : 0.7) * (0.4 + azar(k, 8)), gesto: (["pie", "piensa", "senala", "abanica"] as const)[(k + s) % 4] }, T);
  }
  rieles(y0: number, y1: number) {
    for (let y = y0; y < y1; y++) { this.mas("riel", mat(H.riel, y + 0.5, 0, 0, 1)); this.mas("riel", mat(-H.riel, y + 0.5, 0, Math.PI, 1)); this.mas("riel", mat(H.contra, y + 0.5, -0.98, Math.PI / 2, [1, 1, 0.8])); }
  }
  /** La cabina con su marco, sus sogas y quien va dentro. Devuelve su sitio. */
  cabina(y: number, T: number, q: Cabe = {}, tiembla: P3 = [0, 0, 0]): THREE.Matrix4 {
    const M = mat(tiembla[0], y + tiembla[1], tiembla[2]);
    this.mas("cabina", M);
    this.mas("bajos", M);
    this.mas("plafon", M.clone().multiply(mat(0, 2.31, 0)), new THREE.Color("#fff0cf").multiplyScalar(q.luz ?? 1).getStyle());
    this.mas("marco", M, this.color);
    if (q.tapa) this.mas("respaldo", M);
    for (const s of [-1, 1]) this.freno(M.clone().multiply(mat(s * (H.riel - 0.002), -0.56, 0)), q.muerde ?? 0);
    if (q.sogas !== false) for (let i = 0; i < 6; i++) this.barra(en(M, [-0.4 + i * 0.16, 3.3, 0]), [-0.4 + i * 0.16, ARRIBA + 1.5, 0], 0.014, "#e6ebef");
    for (const [i, x, z, ry, gesto, cara] of q.gente ?? []) this.gente({ i, x, y: 0.02 + (q.brota ?? 0), z, ry, gesto, cara, en: M, hacia: [0.2, 0.3] }, T + i);
    return M;
  }
  /** Un freno: sus quijadas y las dos cuñas, que suben `k` de 0 a 1 hasta morder el filo del riel. */
  freno(M: THREE.Matrix4, k: number) {
    this.mas("freno", M, this.color);
    for (const s of [-1, 1]) this.mas("cuna", M.clone().multiply(mat(s * lerp(0.047, 0.019, k), lerp(-0.17, 0.0, k), 0, s > 0 ? Math.PI : 0)), "#ffc53a");
  }
  contra(y: number, sogas = true) {
    this.mas("contrapeso", mat(H.contra, y, -0.05), this.color);
    if (sogas) for (let i = 0; i < 6; i++) this.barra([H.contra, y + 3.1, -0.45 + i * 0.16], [H.contra, ARRIBA + 1.5, -0.45 + i * 0.16], 0.014, "#e6ebef");
  }
  /** Una soga gruesa, con sus cordones, metro a metro. */
  soga(a: P3, b: P3, r: number, color = "#e9edf0", paso = r * 10) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / paso));
    for (let i = 0; i < n; i++) this.mas("soga", tiende(mezcla(a, b, i / n), mezcla(a, b, (i + 1) / n), r), color);
  }
}

/* ---------- las vistas ---------- */

const DIA: Luz = { hora: 0.9, sol: [-132, 28] };
const DENTRO: Luz = { hora: 0.85, sol: [152, 34], expo: 1.1 };

/** La cabina se queda sin sogas: salta, cae y el freno la agarra. `vacia`, sin nadie y sin freno. */
/** Lo que se dibuja que baja la cabina hasta que el freno la para, en metros: no es una cifra de ningún hecho, y el video no la dice. */
const FRENA = 1.2;
function corte({ m, t, T }: Ctx<Ascensor>): Mirada {
  const y0 = 9 * H.piso;
  const q = cae(t - 0.42, FRENA);
  const baja = Math.min(t, 0.42) * 0.9;
  const y = y0 - baja - q.y;
  m.casa(6, 12);
  m.vecinos(7, 11, T);
  m.rieles(20, 46);
  const corto = t > 0.42;
  const s = q.frena > 0 && !q.quieta ? 1 : 0.5 * Math.exp(-6 * Math.max(0, t - 1.05));
  const golpe: P3 = corto ? [0.03 * s * Math.sin(t * 90), 0.02 * s * Math.sin(t * 71), 0] : [0, 0, 0];
  const flota = corto && !q.frena ? Math.min(0.1, q.y * 0.25) : 0;
  const M = m.cabina(y, T, { gente: corto ? SUSTO : PASAJE, sogas: corto ? false : undefined, muerde: q.frena ? 1 : 0, brota: flota, luz: corto && t < 1.2 ? 0.45 + 0.55 * azar(Math.floor(t * 22), 3) : 1 }, golpe);
  // las sogas, rotas, se sueltan hacia arriba y hacia abajo
  if (corto) {
    const d = t - 0.42;
    for (let i = 0; i < 6; i++) {
      const x = -0.4 + i * 0.16;
      let a = en(M, [x, 3.3, 0]);
      for (let k = 0; k < 9; k++) { const u = k / 8; const b: P3 = [a[0] + 0.16 * Math.sin(k * 1.3 + i * 2 + d * 16) * (0.3 + u), a[1] + 0.17 * (1 - u * 0.5) - Math.min(0.24, d * 0.5) * u, a[2] + 0.14 * Math.cos(k * 1.1 + i + d * 13) * u]; m.barra(a, b, 0.018, "#e6ebef"); a = b; }
      const sube = y0 + 4.6 + i * 0.13 + d * 5;
      if (sube < y0 + 14) m.barra([x + 0.1 * Math.sin(d * 20 + i), sube, 0], [x, sube + 9, 0], 0.016, "#e6ebef");
    }
    m.chispas(d, [0, y0 + 4, 0.1], 34, 5, 0.02, 7, [0, 0.2, 0.3]);
  }
  const k = viaje(t / 2.5);
  // la cámara la sigue tarde: se ve pasar el hueco
  const Y = y0 - baja - q.y * 0.72;
  const v = mira(mas([lerp(-0.9, 0.5, k), Y + lerp(1.3, 1.0, k), lerp(7.2, 6.1, k)], pulso(T, 0.03 + 0.04 * s)), [0.1, Y + 1.15, 0], 52, { ...DENTRO, r: 14, centro: [0, Y, -2], cerca: 0.2 });
  if (q.frena > 0) for (const s2 of [-1, 1]) { const p = en(M, [s2 * H.riel, -0.5, 0.12]); m.chispas(t - 0.75, p, 46, 4.4, 0.022, 20 + s2, [-s2 * 0.25, 0.75, 0.5]); m.resplandor(v, p, 1.5, "#ffb04a", 0.9 * (q.quieta ? Math.exp(-3 * (t - 1)) : 1)); }
  return v;
}

/** Baja por el hueco sin nadie y sin freno, y llega al fondo. */
function sinFreno({ m, t, T }: Ctx<Ascensor>, fondo: boolean): Mirada {
  if (!fondo) {
    m.casa(3, 14);
    m.rieles(10, 54);
    const y = 40 - 4.9 * (t + 0.5) ** 2 - 3 * t;
    m.cabina(y, T, { sogas: false, luz: 0.5 + 0.5 * azar(Math.floor(t * 20), 4) });
    for (let i = 0; i < 6; i++) { const x = -0.4 + i * 0.16; m.barra([x, y + 3.3, 0], [x + 0.3 * Math.sin(t * 9 + i), y + 6.5 + i * 0.3, 0.2 * Math.cos(t * 8 + i)], 0.016, "#e6ebef"); }
    for (let i = 0; i < 26; i++) { const x = (azar(i, 1) - 0.5) * 2.6; const h = y + 3 + azar(i, 2) * 8; m.mas("gota", mat(x, h, 1.1 - azar(i, 3), 0, [0.01, 0.9, 0.01]), "#ffffff"); }
    return mira(mas([lerp(2.9, 2.1, t), y + 6.5 - t * 1.6, 6.2], pulso(T, 0.06)), [0.2, y + 0.9 - t * 1.4, 0], 58, { ...DENTRO, r: 18, centro: [0, y, -2], cerca: 0.2 });
  }
  const d = t - 0.26;
  const y = d < 0 ? -1.15 - d * 24 : lerp(-1.15, -1.72, sale(d / 0.07)) + 0.34 * Math.sin(Math.min(Math.PI, (d - 0.07) * 9)) * (d > 0.07 ? 1 : 0);
  fosa(m, lim((-1.15 - y) / 1.1, 0, 0.62));
  const e = d > 0 ? Math.exp(-3.4 * d) : 0;
  const M = m.cabina(y, T, { sogas: false, luz: d > 0 ? 0.12 + 0.7 * azar(Math.floor(t * 18), 9) * e : 1 }, [0.02 * e * Math.sin(t * 80), 0, 0]);
  if (d > 0) {
    m.polvo(d, [0.3, -2.5, 0.6], 130, 2.5, "#cfc0a8", 3, 2.2);
    m.chispas(d, en(M, [0, -0.4, 0.9]), 60, 8, 0.03, 5, [0, 0.35, 0.3]);
    for (let i = 0; i < 26; i++) { const v: P3 = [(azar(i, 1) - 0.5) * 5, 2 + azar(i, 2) * 4, azar(i, 3) * 2.6]; const q = Math.min(d, 0.9); m.mas("cascote", mat(0.2 + v[0] * q, Math.max(-2.52, -1.6 + v[1] * q - 4.9 * q * q), 0.7 + v[2] * q, i, 0.03 + 0.05 * azar(i, 4), i * q * 3), ["#8b949c", "#a9673a", "#d5dbe0"][i % 3]); }
  }
  return mira(mas([lerp(-1.5, -1.1, t), -0.5, 6.3], pulso(T, 0.02 + 0.16 * e)), [0.25, -0.35, 0], 54, { ...DENTRO, r: 12, centro: [0, 0, 0], cerca: 0.2 });
}
/** El fondo del hueco: sus resortes, aplastados `k`, y el suelo cortado alrededor. */
function fosa(m: Ascensor, k = 0) {
  m.casa(0, 3);
  m.rieles(-3, 14);
  const [a, b] = [H.izq - 0.22, H.der + 0.22];
  m.mas("losa", mat((a + b) / 2, -2.72, 0, 0, [b - a, 0.36, 2.6]), "#8d9399");
  m.mas("losa", mat((a + b) / 2, -1.3, H.fondo - 0.1, 0, [b - a, 2.6, 0.18]), "#9aa0a6");
  for (const s of [a + 0.11, b - 0.11]) m.mas("losa", mat(s, -1.3, 0, 0, [0.22, 2.6, 2.5]), "#a8adb2");
  // la tierra de los lados, por capas
  const C = ["#8a6a45", "#7a5b3c", "#9a7a52", "#6d5136", "#83664a"];
  for (const s of [-1, 1]) { const x = s < 0 ? a - 8 : b + 8; for (let i = 0; i < 5; i++) m.mas("losa", mat(x, -0.75 - i * 0.95, -3, 0, [16, 0.96, 8.6]), C[i]); for (let i = 0; i < 60; i++) m.mas("cascote", mat(x + (azar(i, s + 5) - 0.5) * 15, -0.6 - azar(i, s + 6) * 4, 1.3, i, 0.06 + azar(i, s + 7) * 0.16), ["#b59a72", "#5d4630", "#c9b48c"][i % 3]); }
  m.mas("losa", mat(0, -4, -2.9, 0, [34, 2.2, 8.6]), "#6d5136");
  for (const x of [-0.55, 0.55]) { m.mas("resorte", mat(x, -2.54, 0, 0, [1.15, 1.05 * (1 - k), 1.15]), FUERZA); m.mas("losa", mat(x, -2.5, 0, 0, [0.7, 0.08, 0.7]), "#39404e"); m.mas("losa", mat(x, -2.5 + 1.08 * (1 - k), 0, 0, [0.62, 0.07, 0.62]), "#39404e"); }
  m.mas("losa", mat(H.contra, -2.3, 0, 0, [0.3, 0.5, 0.8]), "#39404e");
}

/** El vestíbulo: la cabina llega y se abre; a un lado, la escalera. `duda`: alguien se queda entre las dos. */
function llegada({ m, t, T }: Ctx<Ascensor>, duda: boolean): Mirada {
  m.mas("vestibulo", mat(0, 0, 0)); m.mas("techo", mat(0, 0, 0));
  const abre = suave(0.1, 0.9, t);
  for (const s of [0, 1]) m.mas("hoja", mat(0, 0, -0.1, s ? Math.PI : 0).multiply(mat(0.82 * abre, 0, s ? 0.03 : -0.03)));
  // la cabina, vuelta hacia quien espera
  const M = mat(0, 0, -1.35, Math.PI);
  m.mas("respaldo", M);
  for (const s of [-1, 1]) { m.mas("losa", M.clone().multiply(mat(s * 1, 1.2, 0, 0, [0.05, 2.4, 2])), "#a9673a"); m.barra(en(M, [s * 0.9, 0.95, -0.85]), en(M, [s * 0.9, 0.95, 0.85]), 0.026, "#dfe5ea"); }
  m.mas("losa", M.clone().multiply(mat(0, -0.03, 0, 0, [2, 0.06, 2.1])), "#d8c3a0");
  m.mas("losa", M.clone().multiply(mat(0, 2.42, 0, 0, [2, 0.06, 2.1])), "#dfe3e6");
  m.mas("plafon", M.clone().multiply(mat(0, 2.36, 0)), "#fff0cf");
  m.escribe("0", mat(-0.1, 2.545, 0.115), 0.21, "#ff8a2a");
  m.gente({ i: 9, x: -0.46, z: -1.35, ry: 0.15, gesto: "celebra" }, T);
  m.gente({ i: 6, x: 0.32, z: -1.55, ry: -0.1, gesto: "pie", cara: "feliz" }, T + 0.4);
  m.gente({ i: 24, x: 0.0, z: -0.95, ry: 0.05, gesto: "celebra" }, T + 0.9);
  // quien espera afuera, de lado, sin tapar la puerta
  m.gente({ i: 33, x: 1.5, z: 0.95, ry: duda ? lerp(-1.5, 0.5, suave(0.7, 1.5, t)) : -2.1, gesto: duda ? "piensa" : "pie", hacia: [-0.6, 0.2] }, T);
  if (!duda) m.gente({ i: 16, x: -1.5, z: 1.1, ry: 2.3, gesto: "sorpresa" }, T);
  const k = viaje(t / 2.5);
  const v = mira(mas([lerp(1.25, 1.0, k), 1.55, lerp(7.3, 6.6, k)], pulso(T, 0.015)), [lerp(0.95, 0.85, k), 1.02, 0], 51, { dentro: 1.05, hora: 0.9, expo: 1.02, sol: [162, 52], r: 7, centro: [0.8, 1, 1.5], cerca: 0.2, foco: [6.4, 2.5], gira: { da: [0.42, -0.22] } });
  m.resplandor(v, [0, 2.1, -0.9], 2.4, "#ffc98a", 0.28 * abre);
  m.espeja();
  m.mas("espejo", mat((A.V.izq + A.V.der) / 2, 0, A.V.hondo / 2, 0, [A.V.der - A.V.izq, 1, A.V.hondo]), "#d9c4a0");
  return v;
}

export const VISTAS: Vistas<Ascensor> = {
  caida: (c) => corte(c),
  // arriba de la cabina: una soga se deshilacha y revienta
  revienta: ({ m, t, T }) => {
    const y = 9 * H.piso;
    m.casa(7, 13, true);
    m.rieles(24, 52);
    const roto = t > 0.55;
    const d = t - 0.55;
    m.cabina(y, T, { sogas: false, luz: 1 }, roto ? [0, -0.03 * Math.exp(-5 * d) * Math.cos(d * 30), 0] : [0, 0, 0]);
    const Y = y + 3.35;
    for (let i = 0; i < 6; i++) {
      const x = -0.4 + i * 0.16;
      if (i !== 3) { m.soga([x, Y, 0], [x, Y + 11, 0], 0.03, "#dfe5ea", 0.34); continue; }
      // los cordones, que se abren desde el corte
      const h = Y + 1.05;
      m.soga([x, Y, 0], [x, h - 0.28, 0], 0.03, "#dfe5ea", 0.3);
      const abre = roto ? 1 : suave(0, 0.55, t) * 0.35;
      for (const s of [-1, 1]) {
        const sube = roto && s > 0 ? Math.min(7, d * 9) : 0;
        if (s > 0) m.soga([x, h + 0.28 + sube, 0], [x, Y + 11, 0], 0.03, "#dfe5ea", 0.34);
        for (let j = 0; j < 9; j++) {
          const a = j * 0.698;
          let p: P3 = [x + Math.cos(a) * 0.02, h + s * 0.28 + sube, Math.sin(a) * 0.02];
          for (let k = 1; k <= 7; k++) { const u = k / 7; const r = 0.02 + abre * 0.24 * u * u; const g = a + abre * u * 2.4; const q: P3 = [x + Math.cos(g) * r, h + s * (0.28 - 0.28 * u * (1 - 0.5 * abre)) + sube - (s < 0 ? 0 : 0), Math.sin(g) * r]; m.barra(p, q, 0.0085, j % 3 ? "#eef2f4" : "#ffcf8a"); p = q; }
        }
      }
      if (roto) m.chispas(d, [x, h, 0.05], 60, 3.2, 0.009, 3, [0, 0.1, 0.35]);
    }
    const k = viaje(t / 1.8);
    const v = mira(mas([lerp(0.95, 0.7, k), Y + lerp(0.5, 0.75, k), lerp(2.1, 1.75, k)], pulso(T, 0.008 + (roto ? 0.05 * Math.exp(-5 * d) : 0))), [0.06, Y + 0.95, 0], 46, { ...DENTRO, expo: 1.25, r: 6, centro: [0, Y, 0], cerca: 0.05, foco: [2.1, 6] });
    if (roto) m.resplandor(v, [0.08, Y + 1.05, 0.1], 1.1, "#ffb04a", 1.3 * Math.exp(-4 * d));
    return v;
  },
  // desde el fondo: la cabina viene hacia quien mira y se detiene
  fondo: ({ m, t, T }) => {
    fosa(m);
    const q = cae(t - 0.25, FRENA);
    const y = 4.1 - q.y;
    m.cabina(y, T, { sogas: false, gente: SUSTO, muerde: q.frena ? 1 : 0 }, q.frena && !q.quieta ? [0.02 * Math.sin(t * 90), 0, 0] : [0, 0, 0]);
    const v = mira(mas([lerp(-0.4, -0.2, t / 2), -2, 3.5], pulso(T, 0.03)), [0.1, 1.4, -0.2], 66, { ...DENTRO, expo: 1.35, r: 12, centro: [0, 2, 0], cerca: 0.1 });
    if (q.frena) for (const s of [-1, 1]) { const p: P3 = [s * H.riel, y - 0.5, 0.15]; m.chispas(t - 0.6, p, 60, 4.5, 0.02, 40 + s, [0, 0.1, 0.5]); m.resplandor(v, p, 1.4, "#ffb04a", q.quieta ? Math.exp(-3 * (t - 0.9)) : 1); }
    return v;
  },
  // el edificio entero, cortado: una cabina sube y su contrapeso baja
  edificio: ({ m, t, T }) => {
    m.casa(0, H.pisos - 1);
    m.vecinos(1, 12, T);
    m.rieles(0, 62);
    const y = 18 + t * 5;
    m.cabina(y, T, { gente: PASAJE });
    m.contra(ARRIBA - 4 - y);
    m.mas("motor", mat(0.93, ARRIBA + 1.5, -0.2));
    m.mas("polea", mat(0.93, ARRIBA + 1.5, 0, 0, [0.93, 0.93, 0.93], 0, -T * 2), m.color);
    m.transito(T, 13, 1, 9, 19); m.transito(T, 17, -1, 8, 16);
    const k = viaje(t / 2.5);
    return mira(mas([lerp(30, 20, k), lerp(22, 36, k), lerp(66, 58, k)], pulso(T, 0.1)), [0, lerp(27, 32, k), -2], 50, { ...DIA, r: 60, centro: [0, 30, 0], cerca: 1 });
  },
  // lo que mide de grueso uno solo de sus cables, junto a un dedo: el cable y el dedo van a su tamaño
  regla: ({ m, t, T, valor }) => {
    const Y = 9 * H.piso + 1.75;
    const r = valor / 2;
    const k = viaje(t / 3);
    const cuelga = (x: number, z: number, g: number) => { for (let i = -4; i <= 4; i++) m.mas("trenza", mat(x, Y + i * 8 * g, z, 0.3 + x * 90, g), "#dde3e8"); };
    // con sus hebras, la trenza se ve algo más delgada que su radio: así llena del cero a su marca
    cuelga(r, 0, r * 1.065);
    for (const [i, x] of [-0.075, 0.072, -0.14, 0.15].entries()) cuelga(r + x, -0.11 - (i % 2) * 0.05, r);
    m.casa(8, 10, true);
    // la regla va pegada por delante, y por eso siempre se mira de frente; el cero, en una orilla del cable, y la marca, en la otra
    const largo = Math.max(0.03, Math.ceil(valor * 100 + 1) / 100);
    const entra = lerp(0.05, 0, sale(t / 0.5));
    m.regla(mat(entra, Y - 0.008, 0.0085), largo, largo * 0.36);
    for (const x of [0, valor]) m.mas("guia", mat(x, Y + 0.007, 0.002, 0, [valor * 0.045, 0.034 * suave(0.45, 0.75, t), valor * 0.03]), AVISO);
    if (t > 0.45) for (const s of t < 1 ? [-1, 1] : [-1]) m.mas("flecha", mat(valor / 2 + s * valor * lerp(1.2, 0.84, suave(0.45, 0.75, t)), Y + 0.0195, 0.0092, 0, [valor * 0.2, valor * 0.26, valor * 0.2], 0, s > 0 ? -Math.PI / 2 : Math.PI / 2), FUERZA);
    // el dedo llega y se pone al lado
    const llega = sale((t - 0.9) / 0.6);
    m.mas("dedo", mat(valor + 0.0115, Y + lerp(0.07, 0.0035, llega) + 0.0004 * Math.sin(T * 5), 0.004, -0.12, 1, 0, -0.03));
    return mira(mas([lerp(0.014, 0.008, k), Y + lerp(0.022, 0.014, k), lerp(0.44, 0.36, k)], pulso(T, 0.0008)), [0.0135, Y + 0.001, 0], 13.5, { ...DENTRO, dentro: 1.15, sol: [132, 42], r: 0.5, centro: [0, Y, 0], cerca: 0.01, foco: [0.38, 12], expo: 0.95, ancha: { corre: [0.04, 0] }, gira: { da: [0, 0] } });
  },
  // cinco se sueltan, uno por uno, y el que queda puede con todos
  una: ({ m, t, T }) => {
    const y = 9 * H.piso;
    m.casa(6, 13);
    m.vecinos(8, 9, T);
    m.rieles(20, 50);
    const cae1 = (i: number) => 0.25 + [0, 3, 1, 4, 2].indexOf(i > 2 ? i - 1 : i) * 0.17;
    const baja = [0, 1, 3, 4, 5].reduce((q, i) => q + (t > cae1(i) ? Math.exp(-7 * (t - cae1(i))) * Math.sin((t - cae1(i)) * 34) : 0), 0) * 0.025;
    const G: NonNullable<Cabe["gente"]> = [[9, -0.68, -0.5, 0.2, "sorpresa"], [21, 0.68, -0.52, -0.2, "sorpresa"], [33, 0.0, -0.62, 0, "sorpresa"], [6, -0.36, 0.0, 0.15, "pie"], [16, 0.4, -0.05, -0.15, "pie"], [24, -0.7, 0.45, 0.3, "celebra"], [4, 0.72, 0.45, -0.3, "celebra"], [10, 0.04, 0.42, 0, "pie"]];
    const calma = t > 1.45;
    const M = m.cabina(y + baja, T, { sogas: false, gente: G.map(([i, a, b, c, g, f]) => [i, a, b, c, calma && g === "sorpresa" ? "pie" : g, calma ? "feliz" : f] as never) });
    const k = viaje(t / 2.6);
    const v = mira(mas([lerp(-1.9, -0.9, k), y + lerp(0.7, 1.5, k), lerp(8.6, 7.3, k)], pulso(T, 0.02)), [0.04, y + 2.15, 0], 56, { ...DENTRO, r: 14, centro: [0, y, -2], cerca: 0.2 });
    for (let i = 0; i < 6; i++) {
      const x = -0.4 + i * 0.16;
      const d = t - cae1(i);
      if (i === 2) { const a = en(M, [x, 3.3, 0]); m.soga(a, [x, y + 14, 0], 0.036, calma ? "#ffd98a" : "#e6ebef", 0.4); if (calma) { m.corre(t, a, [x, a[1] + 8, 0], 0.042, 4, 0.7, 0.12, FUERZA, v); } continue; }
      if (d < 0) { m.barra(en(M, [x, 3.3, 0]), [x, y + 14, 0], 0.016, "#e6ebef"); continue; }
      // se suelta: sube un latigazo y abajo queda el cabo, doblado
      let p = en(M, [x, 3.3, 0]);
      for (let j = 1; j < 8; j++) { const u = j / 7; const q: P3 = [x + (i - 2) * 0.09 * u * u + 0.06 * Math.sin(d * 20 + i + j) * Math.exp(-2.5 * d) * u, y + 3.3 + 0.62 * Math.sin(u * 2.2), 0.22 * u * u + 0.02 * i]; m.barra(p, q, 0.016, "#e6ebef"); p = q; }
      const sube = y + 4 + d * 9;
      if (sube < y + 11) for (let j = 0; j < 8; j++) m.barra([x + 0.2 * Math.sin(j + d * 22 + i) * (1 - j / 8), sube + j * 0.35, 0.1], [x + 0.2 * Math.sin(j + 1 + d * 22 + i) * (1 - (j + 1) / 8), sube + (j + 1) * 0.35, 0.1], 0.016, "#e6ebef");
      m.chispas(d, [x, y + 3.9, 0.1], 12, 2.6, 0.014, i * 3, [0, 0.2, 0.3]);
    }
    return v;
  },
  // desde el techo de la cabina: cada soga, ella sola, podría con todo
  sogas: ({ m, t, T }) => {
    const y = 20 + T * 1.6 % 6;
    m.casa(4, H.pisos - 1, true);
    m.rieles(18, 62);
    m.cabina(y, T, { sogas: false });
    const Y = y + 3.35;
    const cual = Math.min(5, Math.floor(t * 3.4));
    m.mas("bloque", mat(0.5, ARRIBA + 0.1, 0, 0, [6, 0.3, 4]), "#8d8a82");
    const v = mira(mas([0.66, Y - 0.05, 1.02], pulso(T, 0.012)), [0.02, Y + 2.9, -0.1], 64, { ...DENTRO, expo: 1.5, r: 10, centro: [0, Y + 2, 0], cerca: 0.05 });
    for (let i = 0; i < 6; i++) {
      const x = -0.4 + i * 0.16;
      m.soga([x, Y, 0], [x, Y + 12, 0], 0.026, i <= cual ? "#ffe0a0" : "#dfe5ea", 0.36);
      m.barra([x, Y + 12, 0], [x, ARRIBA + 1.5, 0], 0.03, "#dfe5ea");
      if (i <= cual) m.corre(t, [x, Y, 0], [x, Y + 9, 0], 0.03, 3, 0.9, 0.16, FUERZA, v);
    }
    return v;
  },
  // la polea de arriba: el peso pasa de un lado al otro
  polea: ({ m, t, T }) => {
    m.casa(15, H.pisos - 1);
    m.rieles(50, 63);
    const c: P3 = [0.93, ARRIBA + 1.5, 0];
    const r = 0.93;
    m.mas("motor", mat(...c));
    m.mas("polea", mat(...c, 0, [r, r, 0.9], 0, -T * 1.3), m.color);
    const v = mira(mas([lerp(-3.2, -2.6, viaje(t / 2)), ARRIBA + lerp(3.9, 3.6, viaje(t / 2)), lerp(4.4, 4, viaje(t / 2))], pulso(T, 0.015)), [0.75, ARRIBA + 1.15, -0.1], 50, { ...DIA, sol: [-160, 40], expo: 1.1, r: 12, centro: [0, ARRIBA, 0], cerca: 0.2 });
    for (let i = 0; i < 6; i++) {
      const z = -0.36 + i * 0.144;
      const gira = (q: number): P3 => [c[0] - Math.cos(q * Math.PI) * r, c[1] + Math.sin(q * Math.PI) * r, z];
      m.soga([0, ARRIBA - 7, z], [0, c[1], z], 0.032, "#dfe5ea", 0.34); m.soga([c[0] + r, ARRIBA - 7, z], [c[0] + r, c[1], z], 0.032, "#dfe5ea", 0.34);
      for (let k = 0; k < 14; k++) m.mas("soga", tiende(gira(k / 14), gira((k + 1.1) / 14), 0.032), "#dfe5ea");
      // lo que pesa la cabina, hacia un lado, y el contrapeso, hacia el otro
      if (i % 2 === 0) for (let k = 0; k < 3; k++) { const q = (k / 3 + t * 0.55 + i * 0.05) % 1; for (const s of [0, 1]) { const a: P3 = [s ? c[0] + r : 0, lerp(ARRIBA - 5, c[1], q), z]; m.mas("brasa", tiende(a, [a[0], a[1] + 0.5, z], 0.038), FUERZA); } }
    }
    m.gente({ i: 21, x: -0.95, y: ARRIBA + 0.18, z: -1.1, ry: 0.15, gesto: "senala", hacia: [0.7, 0.15] }, T);
    return v;
  },
  // la balanza: uno sube y el otro baja
  contrapeso: ({ m, t, T }) => {
    m.casa(4, 13);
    m.vecinos(5, 12, T);
    m.rieles(14, 50);
    const y = 25.6 + t * 1.6;
    m.cabina(y, T, { gente: PASAJE });
    const yc = 31.5 - t * 1.6;
    m.contra(yc);
    const v = mira(mas([lerp(-3, -1.8, viaje(t / 2.2)), 30.2, 11.4], pulso(T, 0.04)), [0.45, 28.5, 0], 48, { ...DENTRO, r: 22, centro: [0, 30, 0], cerca: 0.4, gira: { da: [0.34, 0.18] } });
    for (const [x, s] of [[-0.72, 1], [H.contra, -1]] as const) for (let i = 0; i < 2; i++) { const q = (i / 2 + t * 0.9) % 1; const base = s > 0 ? y + 3.6 : yc - 0.5; const h = base + s * q * 1.6; m.mas("flecha", mat(x, h, 0.9, 0, [0.24, 0.3, 0.3], 0, s > 0 ? Math.PI : 0), FUERZA); m.resplandor(v, [x, h, 1], 1, "#ff9a1e", 0.3 * Math.sin(Math.PI * q)); }
    return v;
  },
  // el freno, cortado: las cuñas suben y muerden el riel
  cunas: ({ m, t, T }) => {
    const q = cae(t - 0.12, 1.3);
    const y = 30 - q.y;
    const d = t - 0.48;
    const k = suave(0.42, 0.62, t);
    m.casa(7, 9, true);
    const Y = y - 0.56;
    // el riel va quieto: la que baja es la cabina, y la cámara con ella
    m.rieles(26, 33);
    for (let i = 0; i < 40; i++) m.mas("losa", mat(H.riel + 0.07, 27 + i * 0.16, 0.074, 0, [0.07, i % 5 ? 0.008 : 0.02, 0.004]), i % 5 ? "#39404e" : AVISO);
    m.cabina(y, T, { sogas: false, muerde: k }, q.frena && !q.quieta ? [0.004 * Math.sin(t * 95), 0, 0] : [0, 0, 0]);
    // la varilla que las jala
    for (const s of [-1, 1]) m.barra([H.riel + s * lerp(0.085, 0.06, k), Y - 0.17 + 0.17 * k - 0.17, 0.05], [H.riel + s * 0.2, Y - 0.5 + 0.17 * k, 0.05], 0.012, "#d5dbe0");
    m.barra([H.riel - 0.3, Y - 0.5 + 0.17 * k, 0.05], [H.riel + 0.3, Y - 0.5 + 0.17 * k, 0.05], 0.016, "#d5dbe0");
    const v = mira(mas([H.riel - lerp(0.34, 0.12, viaje(t / 2.6)), Y + lerp(0.34, 0.16, viaje(t / 2.6)), lerp(1.5, 1.28, viaje(t / 2.6))], pulso(T, 0.003 + (q.frena && !q.quieta ? 0.014 : 0))), [H.riel, Y - 0.02, 0], 44, { ...DENTRO, sol: [166, 30], r: 3, centro: [H.riel, Y, 0], cerca: 0.03 });
    if (q.frena) {
      const p: P3 = [H.riel, Y + 0.12, 0.1];
      m.chispas(d, p, 120, 2.6, 0.007, 11, [0, 0.9, 0.3]);
      m.resplandor(v, p, 0.5, "#ffb04a", q.quieta ? 0.25 + Math.exp(-3 * (t - 0.8)) : 1.2);
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const u = (i / 2 + t * 1.1) % 1; m.mas("flecha", mat(H.riel + s * lerp(0.44, 0.31, u), Y + 0.02, 0.15, 0, [0.055, 0.065, 0.06], 0, s > 0 ? -Math.PI / 2 : Math.PI / 2), FUERZA); }
    }
    return v;
  },
  // el que vigila la velocidad: gira de más, sus pesas se abren y se atoran
  vigilante: ({ m, t, T }) => {
    m.casa(16, H.pisos - 1);
    const c: P3 = [0.4, ARRIBA + 1.5, 0.3];
    const para = 1.15;
    const a = t < para ? 3 * t + 5.5 * t * t : 3 * para + 5.5 * para * para;
    const abre = suave(0.5, para, t);
    m.mas("aro", mat(...c));
    m.mas("vigila", mat(...c, 0, 1, 0, -a), m.color);
    for (const s of [0, 1]) m.mas("pesa", mat(...c, 0, 1, 0, -a + s * Math.PI).multiply(mat(0.27, 0, 0, 0, 1, 0, -0.14 - 0.36 * abre)), "#ffc53a");
    // su soga, y la quijada que la muerde
    const cierra = suave(para, para + 0.14, t);
    for (const s of [-1, 1]) { m.soga([c[0] + s * 0.51, ARRIBA - 6, c[2]], [c[0] + s * 0.51, c[1], c[2]], 0.024, "#dfe5ea", 0.26); }
    for (let k = 0; k < 12; k++) { const g = (q: number): P3 => [c[0] - Math.cos(q * Math.PI) * 0.51, c[1] + Math.sin(q * Math.PI) * 0.51, c[2]]; m.mas("soga", tiende(g(k / 12), g((k + 1.1) / 12), 0.024), "#dfe5ea"); }
    for (const s of [-1, 1]) m.mas("quijada", mat(c[0] + 0.51 + s * lerp(0.15, 0.024, cierra), c[1] - 0.62, c[2], s > 0 ? Math.PI : 0), "#ffc53a");
    const e = t > para ? Math.exp(-5 * (t - para)) : 0;
    const v = mira(mas([c[0] - lerp(0.9, 0.35, viaje(t / 2.4)), c[1] + lerp(0.35, 0.1, viaje(t / 2.4)), c[2] + lerp(2.9, 2.4, viaje(t / 2.4))], pulso(T, 0.004 + 0.03 * e)), [c[0] + 0.04, c[1] - 0.12, c[2]], 44, { ...DIA, sol: [-166, 36], r: 5, centro: c, cerca: 0.05 });
    if (t > para) { const p: P3 = [c[0] + 0.51, c[1] - 0.62, c[2] + 0.1]; m.chispas(t - para, p, 50, 2, 0.01, 8, [0, 0.3, 0.4]); m.chispas(t - para, mas(c, [0.5, 0.3, 0.1]), 30, 2, 0.01, 9, [0.2, 0.3, 0.4]); m.resplandor(v, p, 0.8, "#ffb04a", 0.3 + e); }
    return v;
  },
  // lo mismo que una puerta con su cuña: entre más empujas, más aprieta. De canto, se ve a los dos lados
  puerta: ({ m, t, T }) => {
    m.mas("cuarto", mat(0, 0, 0)); m.mas("cielo", mat(0, 0, 0));
    const abre = lerp(1.25, 1.02, sale(t / 0.45)) + 0.014 * Math.exp(-5 * Math.max(0, t - 0.45)) * Math.sin(t * 40) + 0.004 * Math.sin(t * 9);
    const P = mat(0.02, 0, 0.1, -abre);
    m.mas("puerta", P, "#e2502e", undefined, "#ef7350");
    const K = P.clone().multiply(mat(0.72, 0.001, 0.03 + lerp(0.26, 0.0, sale(t / 0.45)), 0));
    m.mas("tope", K.clone().multiply(mat(0, 0, 0, 0, 1.35)), "#ffc53a");
    // empuja con todo: se echa sobre la puerta y no pasa nada
    const hace = suave(0.45, 0.9, t);
    m.gente({ i: 26, ry: -0.12, gesto: "maneja", cara: t > 0.5 ? "preocupa" : "normal", en: P.clone().multiply(mat(0.5, 0, -0.6 - 0.04 * hace, 0, 1, 0.1 + 0.14 * hace)) }, T);
    const k = viaje(t / 2.4);
    const v = mira(mas(en(P, [lerp(4.5, 3.9, k), lerp(1.25, 1.05, k), lerp(0.28, 0.16, k)]), pulso(T, 0.006)), en(P, [0.55, 0.62, 0.02]), 48, { dentro: 1, hora: 0.85, expo: 1.05, sol: [58, 52], r: 6, centro: [0.5, 0.5, 0.5], cerca: 0.05, foco: [4.1, 3], gira: { da: [0.42, 0.2] } });
    for (let i = 0; i < 2; i++) { const q = (i / 2 + t * 0.9) % 1; m.mas("flecha", P.clone().multiply(mat(1.02, 0.42, lerp(-0.62, -0.16, q), -Math.PI / 2, [0.1, 0.13, 0.1], 0, Math.PI / 2)), FUERZA); }
    if (t > 0.45) m.resplandor(v, en(K, [0, 0.07, 0.04]), 0.8, "#ffb04a", 0.5 + 0.15 * Math.sin(t * 8));
    return v;
  },
  vacio: (c) => sinFreno(c, false),
  choque: (c) => sinFreno(c, true),
  llegada: (c) => llegada(c, false),
  duda: (c) => llegada(c, true),
  // de noche y entero: todo sigue en su sitio
  noche: ({ m, t, T }) => {
    m.casa(0, H.pisos - 1);
    m.vecinos(2, 14, T);
    m.rieles(0, 62);
    const y = 34 - t * 4;
    m.cabina(y, T, { gente: ALIVIO });
    m.contra(ARRIBA - 4 - y);
    m.mas("motor", mat(0.93, ARRIBA + 1.5, -0.2)); m.mas("polea", mat(0.93, ARRIBA + 1.5, 0, 0, 0.93, 0, T * 2), m.color);
    m.transito(T, 13, 1, 9, 19); m.transito(T, 17, -1, 8, 16);
    const k = viaje(t / 2.4);
    const v = mira(mas([lerp(-17, -23, k), lerp(16, 12, k), lerp(44, 52, k)], pulso(T, 0.1)), [0, lerp(29, 31, k), -2], 54, { hora: 2.1, sol: [-40, 8], r: 60, centro: [0, 30, 0], cerca: 1 });
    // un cuarto encendido aquí y otro allá
    for (let p = 0; p < H.pisos; p++) for (const s of [0, 1]) if (azar(p, s + 21) > 0.2) m.resplandor(v, [s ? 6.6 : -6.2, p * H.piso + 1.8, -1], 8.5, "#ffb45c", 0.5);
    return v;
  },
};
