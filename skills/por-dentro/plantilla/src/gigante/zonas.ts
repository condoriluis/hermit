/**
 * Dónde quedan las caras y las cifras de cada vista, en partes del cuadro: la vista se corre en un mundo que solo apunta lo que se
 * pone, sin dibujarlo. `scripts/zonas.mjs` lo guarda en `components/zonas.json` y con eso `--revisa` mide los letreros y los subtítulos.
 */
import * as THREE from "three";
import { proyecta } from "../mundo/encuadre.ts";
import type { Gigante } from "./base.ts";
import { claseDe, pon } from "./mundos.ts";
import type { Cual, V3 } from "./plan.ts";

/** Con `otra`, cuando esa vista vuelve. De lo más alto a lo más bajo de lo que no se tapa, en la franja de los letreros (`techo`) y en la de los subtítulos (`piso`). */
export type Zona = { techo: number; piso: number };
/** Un mundo sin lienzo: cada grupo guarda sus matrices, y nada más. */
class Apunta {
  cuantos = 0;
  max = 1e6;
  raiz = { visible: true, userData: { ancho: 0.5 } };
  puestas: THREE.Matrix4[] = [];
  pinta() {}
  camina() {}
  vacia() { this.cuantos = 0; this.puestas = []; }
  pon(i: number, m: THREE.Matrix4) { this.puestas[i] = m.clone(); this.cuantos = Math.max(this.cuantos, i + 1); }
}
type Mudo = { g: Record<string, Apunta> };
export function mudo(cual: Cual): Gigante & Mudo {
  const m = Object.create(claseDe(cual).prototype) as Gigante & Mudo;
  const g: Record<string, Apunta> = {};
  m.g = new Proxy(g, { get: (q, k: string) => (q[k] ??= new Apunta()) }) as never;
  m.estelas = [];
  m.color = "#dd4327";
  // solo cuentan las cifras de una regla: el número de un piso es parte del edificio
  let mide = false;
  const [regla, escribe] = [m.regla, m.escribe];
  m.regla = (...a) => { mide = true; regla.apply(m, a); mide = false; };
  m.escribe = (...a) => { if (mide) escribe.apply(m, a); };
  return m;
}
/** De debajo de la barba a las cejas, y de mejilla a mejilla; y lo que ocupa una cifra, en su propia medida. */
const CARA: V3[] = [[-0.17, 0, 0.14], [0.17, 0, 0.14], [-0.17, 0.4, 0.14], [0.17, 0.4, 0.14]];
const CIFRA: V3[] = [[-0.25, 0, 0], [0.25, 0, 0], [-0.25, 0.52, 0], [0.25, 0.52, 0]];
/** Más chica que esto, en partes del alto del cuadro, o que esta parte de la cara más grande de la vista, es gente del fondo. */
const LEJOS = 0.022;
/** Una cifra de la regla se lee desde bastante menos. */
const CHICA = 0.008;
const FONDO = 0.45;
const FRANJA = { vertical: { letrero: [0.08, 0.92], dicho: [0.1, 0.9] }, horizontal: { letrero: [0.05, 0.4], dicho: [0.25, 0.75] } } as const;

export function zona(cual: Cual, vista: string, dura: number, valor: number, ancho: number, alto: number, otra = 0): Zona {
  const m = mudo(cual);
  const vistas: { cara: boolean; h: number; x0: number; x1: number; y0: number; y1: number }[] = [];
  const f = FRANJA[alto > ancho ? "vertical" : "horizontal"];
  for (let t = 0; t <= dura + 1e-6; t += 0.1) for (const T of [t, t + 0.8, t + 1.6, t + 2.4]) {
    const { cam } = pon(m, cual, { f0: 0, f1: 90, forma: "", vista, letrero: true, valor, otra }, t, T, ancho, alto);
    for (const [id, puntos] of [["p_cabeza", CARA], ...[..."0123456789"].map((c) => [`letra_${c}`, CIFRA])] as [string, V3[]][]) {
      for (const M of m.g[id].puestas) {
        const ps = puntos.map((p) => proyecta(cam, new THREE.Vector3(...p).applyMatrix4(M).toArray() as V3, ancho / alto));
        if (ps.some((p) => p.lejos < 0.05)) continue;
        const [x0, x1, y0, y1] = [Math.min(...ps.map((p) => p.x)), Math.max(...ps.map((p) => p.x)), Math.min(...ps.map((p) => p.y)), Math.max(...ps.map((p) => p.y))];
        if (y1 - y0 < (id === "p_cabeza" ? LEJOS : CHICA) || x1 < 0.03 || x0 > 0.97 || y1 < 0 || y0 > 1) continue;
        vistas.push({ cara: id === "p_cabeza", h: y1 - y0, x0, x1, y0, y1 });
      }
    }
  }
  const mayor = Math.max(0, ...vistas.filter((c) => c.cara).map((c) => c.h));
  const q = { techo: 1, piso: 0 };
  for (const { cara, h, x0, x1, y0, y1 } of vistas) {
    if (cara && h < mayor * FONDO) continue;
    if (x1 > f.letrero[0] && x0 < f.letrero[1]) q.techo = Math.min(q.techo, y0);
    if (x1 > f.dicho[0] && x0 < f.dicho[1]) q.piso = Math.max(q.piso, y1);
  }
  return { techo: Math.round(q.techo * 1000) / 1000, piso: Math.round(q.piso * 1000) / 1000 };
}
