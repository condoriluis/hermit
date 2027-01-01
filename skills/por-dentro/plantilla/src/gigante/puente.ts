/**
 * El puente colgante que se mueve: su costa, sus cables y sus vistas. Una vista es otra composición: ninguna mira lo mismo desde el
 * mismo lado que la de antes. `forma.ts` dice dónde queda cada punto mientras se mueve. Las fuerzas van encendidas.
 */
import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import * as C from "../mundo/cosas.ts";
import { azar, fbm, lerp, lim, ruido, suave } from "../mundo/cuentas.ts";
import type { Elenco } from "../mundo/elenco.ts";
import { ola } from "../mundo/escena.ts";
import { arboles, casas, de, FACHADAS, MUROS, pasto, POSTIGOS, suma, TEJAS, tierra, VERDES } from "../mundo/lugares.ts";
import * as X from "../mundo/modelos.ts";
import { bola, conDetalle, mat, Pieza, type P3 } from "../mundo/motor.ts";
import type { Quien } from "../mundo/plan.ts";
import { AUTOS, AVISO, en, FUERZA, Gigante, mas, mezcla, mira, pulso, tiende, viaje, type Ctx, type Luz, type Mirada, type Vistas } from "./base.ts";
import { ANGOSTO, Forma, PUENTE, type Medidas, type Mueve } from "./forma.ts";
import { ladea } from "./mide.ts";
import { soga } from "./piezas.ts";
import * as G from "./piezas-puente.ts";
import { PASO } from "./plan.ts";

/** Los dos claros de la playa donde pasa algo: el de la hamaca y el de los árboles. */
export const PLAYAS: [number, number][] = [[84, 447], [150, 448]];

/** La costa: un cabo alto por donde entra el puente, tierra baja a los lados y los cerros al fondo. */
export function costa(x: number, z: number): number {
  const d = Math.abs(z) - 432 + 26 * (fbm(x / 70 + 5, z > 0 ? 2 : 7) - 0.5) * suave(30, 90, Math.abs(x));
  if (d < -40) return -9;
  const cabo = suave(105, 34, Math.abs(x));
  const baja = d < 0 ? lerp(-0.6, -9, lim(-d / 40)) : 2.2 * suave(-1, 6, d);
  const lomas = 34 * suave(20, 260, d) * (0.4 + 0.9 * fbm(x / 150 + 3, z / 150, 3));
  const cresta = 1 - Math.abs(fbm(x / 420 + 7, z / 420 + 2, 5) * 2 - 1);
  const monte = 260 * suave(260, 1100, d) * cresta ** 1.5 * (0.75 + 0.5 * ruido(x / 300 + 1, 4));
  const alto = 48.3 * suave(6, 84, d + 9 * (fbm(x / 16, z / 16, 3) - 0.5));
  return Math.max(baja, d < 0 ? baja : lerp(baja + lomas, alto, cabo)) + monte * (1 - 0.6 * suave(60, 10, Math.abs(x)) * suave(900, 300, d));
}

export type Viste = {
  /** Qué tramos del camino no van, por su z. */
  sinCamino?: (z: number) => boolean;
  sinArmadura?: boolean;
  /** Los tirantes que no van. */
  sinTirante?: (z: number, s: number) => boolean;
  color?: string;
  /** De vidrio, para ver lo de dentro. */
  vidrio?: (z: number) => boolean;
  /** De qué z a qué z los cables se ven con sus hilos. */
  fino?: [number, number];
  /** Hasta dónde llega el cable de la orilla del corte. */
  finCable?: number;
};

export class Puente extends Gigante {
  constructor(lienzo: HTMLCanvasElement, w: number, h: number, letra: Font) { super(lienzo, w, h, letra, () => -9); }

  protected monta(m: Elenco) {
    tierra(m, [150, 260], (u, v) => [Math.sign(u) * (260 * Math.abs(u) + 1700 * Math.abs(u) ** 3), (v * 2 - 1 < 0 ? -1 : 1) * (392 + 300 * Math.abs(v * 2 - 1) + 1500 * Math.abs(v * 2 - 1) ** 3)], costa, (c, x, z, hh, p) => {
      pasto(c, x, z, hh, p);
      c.lerp(new THREE.Color("#8d7b66"), suave(0.7, 1.15, p)).lerp(new THREE.Color("#e3cc9a"), suave(3, 1.4, hh)).lerp(new THREE.Color("#a58f68"), suave(0.7, 0, hh));
    });
    this.montaPuente();
    this.montaCosas();
    this.montaCosta(m);
  }

  /** En el corte del suelo, la costa se va y quedan sus capas. */
  vacia(corta = false) {
    super.vacia();
    const q = new THREE.Matrix4();
    if (corta) { this.g.tierra.vacia(); this.g.capas.pon(0, q); this.g.capas_b.pon(0, mat(12.66, 0, 0)); } else { this.g.tierra.pon(0, q); this.g.capas.vacia(); this.g.capas_b.vacia(); }
    for (const k of ["bosque0", "bosque1", "bosque2", "faro"]) this.g[k].raiz.visible = !corta;
  }

  private montaPuente() {
    for (const [k, q] of [["", PUENTE], ["_v", ANGOSTO]] as [string, Medidas][]) {
      this.grupo(`camino${k}`, [{ geo: G.camino(q.medio, q.tramo, true), desde: 12 }, { geo: G.camino(q.medio, q.tramo, false), desde: 0 }], 150);
      this.grupo(`bajo${k}`, k ? G.placas(q.medio, q.tramo) : G.armadura(q.medio, q.tramo), 150);
      this.grupo(`torre${k}`, G.torre(q.medio, q.cima, q.y), 2);
    }
    this.grupo("camino_x", G.camino(PUENTE.medio, PUENTE.tramo, true), 40, { clase: "vidrio", sombra: false, orden: 8 });
    this.grupo("cablefino", soga(19), 120);
    this.grupo("abrazadera", G.abrazadera(0.5), 24);
    this.grupo("agarre", G.agarre(), 24);
    this.grupo("corte", G.corte(PUENTE.medio), 1);
    this.grupo("anclaje", G.anclaje(), 1);
    this.grupo("detalles", G.detalles(), 1);
    this.grupo("perno", G.perno(), 12);
  }

  private montaCosas() {
    this.grupo("descapotable", G.descapotable(C.auto(0)), 2);
    this.grupo("roca", new Pieza().pon(new THREE.DodecahedronGeometry(1, 1), { c: "#8f877b", r: 0.95, ao: (_, y) => lerp(0.55, 1.05, suave(-0.8, 0.7, y)) }).junta(), 40);
    this.grupo("mata", new Pieza().pon(new THREE.ConeGeometry(0.05, 1, 4).translate(0, 0.5, 0), { c: "#ffffff", z: 1, r: 0.9, ao: (_, y) => lerp(0.5, 1.1, y) }).junta(), 3600);
    this.grupo("grava", new Pieza().pon(new THREE.DodecahedronGeometry(1, 0), { c: "#ffffff", z: 1, r: 0.95 }).junta(), 5200, { sombra: false });
    this.grupo("rueda", G.rueda(), 4);
    this.grupo("peine", G.peine(), 6);
    this.grupo("hamaca", G.hamaca(4.4, 0.95), 1);
    this.grupo("tronco", G.tronco(), 80);
    this.grupo("hoja", G.hoja(), 110);
    this.grupo("coco", new Pieza().pon(bola(0.17, 14, 10), { c: "#6b4a22", r: 0.8 }).junta(), 24);
    this.grupo("seco0", G.seco(false), 2);
    this.grupo("seco1", G.seco(true), 8);
    this.grupo("astilla", new Pieza().pon(new THREE.ConeGeometry(0.05, 0.5, 5), { c: "#e9c996", r: 0.9 }).junta(), 60);
    this.dos("lancha", X.lancha, 8, 30);
    this.grupo("ferry", [{ geo: X.ferry(), desde: 14 }, { geo: conDetalle(0.6, X.ferry), desde: 0 }], 2);
  }

  /** El pueblo, los árboles y el faro de las dos orillas. No cambian. */
  private montaCosta(m: Elenco) {
    const pueblo = casas(m, 150);
    const torres = [[0, 24], [2, 36], [1, 52]].map(([t, alto], k) => m.grupo(`torreon${k}`, [{ geo: conDetalle(0.6, () => C.edificio(t, alto)), desde: 5.5 }, { geo: conDetalle(0.6, () => C.edificio(t, alto, true)), desde: 0 }], 60, { orden: 2 }));
    const ocupa: P3[] = [];
    for (const s of [-1, 1]) for (let k = 0; k < 330; k++) {
      const [x, z] = [(azar(k, 31 + s) - 0.5) * 760, s * (446 + azar(k, 32 + s) ** 1.5 * 260)];
      // libre, alrededor del cabo y de donde se planta la cámara en la playa
      if (Math.abs(x) < 62 || PLAYAS.some(([a, b]) => Math.hypot(a - x, b - z) < 44)) continue;
      const h = costa(x, z);
      const alto = azar(k, 33) > 0.72 && Math.abs(x) > 130;
      if (h < 2 || h > 60 || ocupa.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + (alto ? 12 : 7))) continue;
      ocupa.push([x, z, alto ? 12 : 7]);
      if (alto) suma(torres[Math.floor(azar(k, 34) * 3)], mat(x, h - 0.5, z, s > 0 ? Math.PI : 0), de(FACHADAS, azar(k, 35)), "#c9503a");
      else suma(pueblo[Math.floor(azar(k, 36) * 3)], mat(x, h - 0.3, z, (s > 0 ? Math.PI : 0) + (azar(k, 37) - 0.5) * 0.5), de(MUROS, azar(k, 38)), de(TEJAS, azar(k, 39)), de(POSTIGOS, azar(k, 40)));
    }
    const { lejos } = arboles(m, 1, 900);
    for (let k = 0; k < 7000; k++) {
      const s = k % 2 ? 1 : -1;
      const [x, z] = [(azar(k, 11) - 0.5) * 1000, s * (440 + azar(k, 12) ** 1.4 * 560)];
      if (Math.abs(x) < 19 || PLAYAS.some(([a, b]) => Math.hypot(a - x, b - z) < 26) || fbm(x / 55 + 9, z / 55 + 4, 3) < 0.46) continue;
      const h = costa(x, z);
      if (h < 2.6 || ocupa.some(([a, b, r]) => Math.hypot(a - x, b - z) < r)) continue;
      const e = 0.9 + azar(k, 14) * 0.9;
      suma(lejos[k % 3], mat(x, h - 0.6, z, azar(k, 16) * 6.3, e), de(VERDES, azar(k, 15)));
    }
    m.grupo("faro", X.faro(), 1, { orden: 2 }).pon(0, mat(-64, 0, -424, 0, 1.25));
    // el corte del suelo: la cara del puente, y más adentro la que rodea al bloque
    const alto = (z: number) => costa(12, z);
    m.grupo("capas", G.estratos(425, 521, alto), 1);
    m.grupo("capas_b", G.estratos(519, 640, alto, 133), 1);
  }

  /** El puente entero, movido como diga `F`. */
  puente(F: Forma, v: Viste = {}) {
    const { q } = F;
    const k = q === ANGOSTO ? "_v" : "";
    const color = v.color ?? this.color;
    const fin = q.claro / 2 + q.lado;
    for (let z = -fin + q.tramo / 2; z < fin; z += q.tramo) {
      if (v.sinCamino?.(z)) continue;
      const M = F.en(z);
      this.mas(v.vidrio?.(z) ? "camino_x" : `camino${k}`, M, color);
      if (!v.sinArmadura) this.mas(`bajo${k}`, M, color);
    }
    for (const s of [-1, 1]) this.mas(`torre${k}`, mat(0, 0, (s * q.claro) / 2), color);
    for (const s of [-1, 1]) {
      for (let z = -fin; z < fin; z += 8) {
        if (v.finCable && z < -v.finCable) continue;
        const [a, b] = [F.cable(s, z), F.cable(s, z + 8)];
        if (v.fino && z >= v.fino[0] && z < v.fino[1]) {
          const n = 4;
          for (let i = 0; i < n; i++) { const c = (u: number): P3 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; this.mas("cablefino", tiende(c(i / n), c((i + 1) / n), 0.5), color); }
        } else this.barra(a, b, 0.5, color);
      }
      for (let z = -fin + q.paso; z < fin; z += q.paso) {
        if (Math.abs(Math.abs(z) - q.claro / 2) < 3 || v.sinTirante?.(z, s)) continue;
        const [a, b] = [F.agarre(s, z), F.cable(s, z)];
        if (b[1] - a[1] < 1.2) continue;
        const fino = v.fino && z >= v.fino[0] && z < v.fino[1];
        for (const d of fino ? [-0.3, 0.3] : [0]) {
          const [A, B]: P3[] = [[a[0], a[1] + (fino ? 1.6 : 0), a[2] + d], [b[0], b[1], b[2] + d]];
          if (!fino) { this.barra(A, B, 0.13, color); continue; }
          const n = Math.ceil(B[1] - A[1]);
          for (let i = 0; i < n; i++) { const c = (u: number): P3 => [lerp(A[0], B[0], u), lerp(A[1], B[1], u), lerp(A[2], B[2], u)]; this.mas("soga", tiende(c(i / n), c((i + 1) / n), 0.1), "#e9e4da"); }
          this.mas("agarre", F.en(z, s * q.medio, 0.1).multiply(mat(0, 0, d)), color);
        }
        if (fino) { const e = F.cable(s, z + 1); const M = tiende(b, [b[0] + (e[0] - b[0]), e[1], e[2]], 1); M.setPosition(...b); this.mas("abrazadera", M, color); }
      }
    }
    // las luces del camino
    if (!k) for (let z = -fin + 20; z < fin; z += 40) for (const s of [-1, 1]) if (!v.sinCamino?.(z) && Math.abs(Math.abs(z) - q.claro / 2) > 6) this.mas("luminaria", F.en(z, s * (q.medio - 0.7), 0.1).multiply(mat(0, 0, 0, s > 0 ? Math.PI : 0)));
    for (const s of [-1, 1]) for (const l of [-1, 1]) this.estelas.push({ x: l * (q.medio + 4.4), z: (s * q.claro) / 2, ry: 0, L: 21, B: 15, v: 0, aro: 0.9 });
  }

  /** Los autos del puente: parados o a `v` metros por segundo. `libre`, dónde no va ninguno. */
  trafico(F: Forma, t: number, v: number, libre: (x: number, z: number) => boolean = () => true, cada = 15) {
    const fin = F.q.claro / 2 + F.q.lado - 6;
    [-6.7, -2.3, 2.3, 6.7].forEach((x, c) => {
      const s = x < 0 ? 1 : -1;
      const L = fin * 2;
      const n = Math.floor(L / cada);
      for (let i = 0; i < n; i++) {
        const a = azar(i, c + 40);
        const z = ((((i * cada + a * cada * 0.55 + c * 5 + s * v * (1 + c * 0.06) * t) % L) + L) % L) - fin;
        if (a < 0.16 || !libre(x, z)) continue;
        const que = a > 0.95 ? "camion" : a > 0.9 ? "bus" : a > 0.55 ? "auto1" : "auto0";
        this.mas(que, F.en(z, x, 0.02).multiply(mat(0, 0, 0, s > 0 ? 0 : Math.PI)), AUTOS[Math.floor(azar(i, c + 50) * AUTOS.length)]);
      }
    });
  }
  /** El auto sin techo con sus dos pasajeros: los que viven el video. */
  protagonistas(M: THREE.Matrix4, t: number, { pov = false, caras, voltea = 0 }: { pov?: boolean; /** Cuánto gira el cuerpo quien va al lado. */ voltea?: number; caras?: [Quien["gesto"], Quien["gesto"]] } = {}) {
    this.mas("descapotable", M, "#18a7a0");
    const [a, b] = caras ?? ["maneja", "preocupa"];
    this.gente({ i: 33, x: 0.4, y: 0.13, z: -0.14, gesto: a, en: M, sin: pov ? ["piernas", "cabeza"] : ["piernas"], hacia: [-0.3, 0.1] }, t);
    this.gente({ i: 6, x: -0.4, y: 0.13, z: -0.16, ry: voltea, gesto: b, en: M, sin: ["piernas"], hacia: [0.5, 0.1] }, t);
  }

  palma(x: number, y: number, z: number, t: number, dobla: number, alto = 8, i = 0) {
    // cada tramo sigue al de abajo y gira un poco más: se dobla entera, sin quiebres
    let M = mat(x, y, z, 0, 1, 0, 0);
    for (let k = 0; k < alto; k++) {
      const u = k / alto;
      M = M.multiply(mat(0, k ? 1 : 0, 0, 0, 1, 0, -(dobla / alto) * (0.5 + 1.1 * u)));
      const e = lerp(1.25, 0.72, u);
      this.mas("tronco", M.clone().multiply(mat(0, 0.5, 0, 0, [e, 1, e])));
    }
    const P = new THREE.Vector3(0, 1, 0).applyMatrix4(M);
    for (let k = 0; k < 17; k++) {
      // las hojas se peinan hacia donde sopla
      let a = k * 2.4 + i;
      const viento = lim(dobla * 1.1);
      const hacia = Math.PI / 2;
      let d = ((a - hacia + Math.PI) % (2 * Math.PI)) - Math.PI;
      d *= 1 - 0.72 * viento;
      a = hacia + d + 0.06 * Math.sin(t * 11 + k * 2) * (0.3 + viento);
      const cae = (k < 6 ? -0.45 : k < 12 ? 0.1 : 0.55) * (1 - 0.55 * viento) + 0.09 * Math.sin(t * 9 + k) * (0.2 + viento);
      this.mas("hoja", mat(P.x, P.y, P.z, a, [1, 1, 1.02 - (k % 3) * 0.08], cae), k > 11 ? "#7c9a3c" : ["#4f9a3f", "#5faa45", "#458a3a"][k % 3]);
    }
    for (let k = 0; k < 4; k++) this.mas("coco", mat(P.x + Math.cos(k * 1.6) * 0.24, P.y - 0.14, P.z + Math.sin(k * 1.6) * 0.24));
  }
  barco(id: "lancha" | "ferry", x: number, z: number, ry: number, t: number, color = "#ffffff", v = 0.9) {
    this.mas(id, mat(x, ola(x, z, t) * (id === "ferry" ? 0.3 : 1), z, ry, 1, Math.sin(t * 1.3) * 0.01, Math.sin(t * 1.1) * 0.015), color, undefined, "#b98a58");
    this.estelas.push({ x, z, ry, L: id === "ferry" ? X.FERRY.L : 6.6, B: id === "ferry" ? X.FERRY.B : 2.35, v, aro: 0.5 });
  }
}

/* ---------- las vistas ---------- */

/** El vaivén, en el mismo compás todo el video: así un corte no le cambia el paso al puente. */
const vaiven = (T: number, lado: number, sube = 0, ondas = 4): Mueve => ({ lado: lado * Math.sin((T * 2 * Math.PI) / PASO + 0.5), sube: sube * Math.sin((T * 2 * Math.PI) / (PASO * 0.7) + 0.3), ondas, ladea: 0.045 * Math.sin((T * 2 * Math.PI) / PASO + 0.5) * Math.min(1, lado / 8) });
/** El giro del puente de 1940, a su paso de verdad: un vaivén cada cinco segundos. */
const TACOMA = (2 * Math.PI) / 5;

const TARDE: Luz = { hora: 0.95, sol: [52, 20] };
const HEROE = -214;

function gancho({ m, t, T }: Ctx<Puente>, quieto = false): Mirada {
  // al final arranca casi en calma y acaba justo como empieza el video
  const q = quieto ? suave(1.45, 0.5, t) : 0;
  const F = new Forma(PUENTE, vaiven(T, lerp(22, 9, q), lerp(2.3, 0.9, q), 6));
  m.puente(F);
  const A = F.en(HEROE, -2.3, 0.02);
  m.trafico(F, 0, 0, (x, z) => !(Math.abs(z - HEROE) < 10 && x < 0) && !(z > HEROE - 6 && x > -4 && x < 4.5) && !(z > HEROE - 2));
  m.protagonistas(A, T, quieto ? { caras: ["sorpresa", "celebra"] } : {});
  // otros dos bajaron a agarrarse de lo que pueden
  m.gente({ i: 4, x: 0, ry: 0.5, gesto: quieto ? "celebra" : "equilibra", en: F.en(HEROE - 7.5, 1.2, 0), hacia: [-0.4, 0] }, T);
  m.gente({ i: 9, x: 0, ry: -0.4, gesto: "equilibra", en: F.en(HEROE - 13, -0.1, 0) }, T + 1);
  m.gente({ i: 11, x: 0, ry: 0.3, gesto: "sorpresa", en: F.en(HEROE - 9, 9.9, 0.2) }, T);
  m.viento(T, en(A, [0, 4, -14]), [44, 9, 26], 16, 0.8, 22);
  const k = viaje((quieto ? 1.5 - t : t) / 2.5);
  // la cámara no va clavada al camino: lo sigue tarde, y así se ve pasar el puente bajo el auto
  const R = new Forma(PUENTE, { lado: 0 });
  const sigue = (M: (G: Forma) => THREE.Matrix4, a: P3): P3 => mezcla(en(M(R), a), en(M(F), a), 0.93);
  const p = sigue((G) => G.en(HEROE + 6.6, -2.3, 0), mas([lerp(2.3, 1.2, k), lerp(2.9, 2.7, k), lerp(1.3, 0.5, k)], pulso(T, 0.05)));
  return mira(p, sigue((G) => G.en(HEROE), [-1.55, 0.75, 0]), 60, { ...TARDE, r: 60, centro: en(A, [0, 0, -25]), cerca: 0.3, foco: [6.4, 4] });
}

export const VISTAS: Vistas<Puente> = {
  autos: (c) => gancho(c),
  // la cara de quien va al lado, con el barandal y el agua detrás
  cara: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 19, 2.7));
    m.puente(F);
    const A = F.en(HEROE, -2.3, 0.02);
    m.trafico(F, 0, 0, (x, z) => x > 0 && z < HEROE - 9);
    m.protagonistas(A, T, { caras: ["maneja", "sorpresa"], voltea: -0.75 });
    m.viento(T, en(A, [4, 2, -3]), [30, 6, 8], 9, 0.45, 24);
    m.aves(T, en(A, [34, 2, -30]), 16);
    const k = viaje(t / 1.5);
    const p = en(A, mas([lerp(-2.2, -1.95, k), lerp(1.95, 1.86, k), lerp(1.95, 1.7, k)], pulso(T, 0.02)));
    return mira(p, en(A, [-0.16, 1.5, -0.2]), 42, { ...TARDE, sol: [-118, 30], r: 30, cerca: 0.12, foco: [2.6, 7] });
  },
  // desde los ojos de quien maneja: el camino culebrea
  volante: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 26, 2.6, 7));
    m.puente(F);
    const z0 = -40;
    const A = F.en(z0, -2.3, 0.02);
    m.trafico(F, 0, 0, (x, z) => z > z0 + 15 || (x > 0 && z > z0 + 5));
    m.protagonistas(A, T, { pov: true });
    m.viento(T, en(A, [0, 3, 22]), [50, 8, 26], 14, 0.8, 26);
    const p = en(A, mas([0.36, 1.74, -0.47], pulso(T, 0.02)));
    return mira(p, en(F.en(z0 + 30), [-1.9 + 0.5 * t, -0.6, 0]), 76, { ...TARDE, sol: [150, 20], r: 60, centro: en(A, [0, 0, 30]), cerca: 0.06, gira: { eje: p, da: [0.24, -0.2] } });
  },
  // entero, de lado y desde arriba
  entero: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 30, 3.2, 3));
    m.puente(F);
    m.trafico(F, T, 9);
    m.barco("ferry", 40 - t * 4, 120, -0.5, T);
    for (let i = 0; i < 5; i++) m.barco("lancha", 120 + i * 24 - t * 7, -40 + i * 46 + (i % 2) * 30, -1.3, T, ["#2f6fe0", "#ffc53a", "#e8452b", "#f5f1e6", "#1f9a8a"][i]);
    m.viento(T, [0, 74, 30], [420, 60, 420], 14, 9, 130);
    m.aves(T, [150, 118, 330], 26, 3);
    const k = viaje(t / 2.5);
    return mira(mas([lerp(206, 172, k), lerp(150, 132, k), lerp(440, 400, k)], pulso(T, 0.7)), [lerp(-20, -8, k), 46, lerp(10, 20, k)], 50, { ...TARDE, sol: [-64, 22], r: 360, centro: [0, 40, 60], cerca: 4 });
  },
  // desde arriba, con la regla: los metros son los de la escena
  regla: ({ m, t, T, valor }) => {
    // a escala de verdad: el centro del camino se corre lo que dice su hecho, ni un metro más
    const lado = ladea(t, valor);
    const F = new Forma(PUENTE, { lado });
    m.puente(F);
    m.trafico(F, T, 8, (x) => x > -6, 21);
    const y = F.eje(0).y + 0.25;
    const a = -PUENTE.medio;
    // dónde estaba la orilla, y la regla que el camino descubre al irse
    for (let z = -48; z < 48; z += 3.2) m.mas("guia", mat(a, y + 0.06, z, 0, [0.34, 0.03, 2.1]), "#ffcb3d");
    m.regla(mat(a, y + 0.12, 1, 0, 1, -Math.PI / 2), valor, 4.1);
    m.mas("guia", mat(a + lado, y + 1.5, 0, 0, [0.26, 0.1, 90]), AVISO);
    m.barco("lancha", -19 + t * 0.6, 12 - t * 5, Math.PI + 0.1, T, "#2f6fe0");
    const k = viaje(t / 3);
    const p: P3 = mas([lerp(-11.5, -10.8, k), y + lerp(50, 39, k), lerp(13, 10, k)], pulso(T, 0.1));
    return mira(p, [lerp(-9.3, -8.7, k), y, lerp(0.2, 0.4, k)], 42, { hora: 0.6, sol: [-60, 38], r: 60, centro: [-4, 50, 0], cerca: 8, gira: { da: [0.24, -0.24] } });
  },
  // los dos autos en fila, de lado, sobre la misma medida
  medida: ({ m, t, T, valor }) => {
    const F = new Forma(PUENTE, { lado: 0.9 * Math.sin(T * 1.9), ladea: 0.012 * Math.sin(T * 1.9) });
    m.puente(F);
    m.trafico(F, 0, 0, (_, z) => z < -26);
    const medio = valor / 2;
    const A = F.en(0);
    const cae = (d: number) => { const k = lim((t - d) / 0.28); return (1 - k * k) * 5 + 0.28 * Math.abs(Math.sin(lim((t - d - 0.28) / 0.3) * Math.PI)); };
    // los que quepan en la medida, de largo; un auto mide 4,3
    const n = Math.max(1, Math.min(4, Math.floor(valor / 4.15)));
    for (let i = 0; i < n; i++) m.mas(`auto${i % 2}`, A.clone().multiply(mat((i - (n - 1) / 2) * 4.3, 0.02 + cae(i * 0.26), -1.3, Math.PI / 2)), ["#ffc53a", "#2f6fe0", "#f3eedd", "#1f9a8a"][i]);
    // la misma regla, parada de cara a quien mira
    m.regla(A.clone().multiply(mat(-medio, 0.42, 2.7, 0, 1, -0.85)), valor, 1.5);
    for (const s of [-1, 1]) m.mas("guia", A.clone().multiply(mat(s * (medio + 0.05), 0.95, 2.1, 0, [0.09, 1.9, 0.09])), AVISO);
    m.gente({ i: 4, ry: 0.5, gesto: "sorpresa", en: A.clone().multiply(mat(-medio - 0.7, 0, 0.6)), hacia: [0.6, 0] }, T);
    m.gente({ i: 9, ry: -0.35, gesto: "senala", en: A.clone().multiply(mat(medio + 0.8, 0, 0.6)), hacia: [-0.9, 0.05], desde: T - t + 0.35 }, T);
    const k = viaje(t / 2);
    return mira(en(A, mas([lerp(-4.5, 0.6, k), lerp(7.2, 6.3, k), lerp(21, 19, k)], pulso(T, 0.05))), en(A, [0, 1.2, -1]), 54, { ...TARDE, sol: [64, 26], r: 46, cerca: 0.5, foco: [18, 4] });
  },
  // desde abajo: entre la torre y el camino hay aire
  hueco: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 0.5));
    m.puente(F);
    m.trafico(F, T, 9);
    m.aves(T, [-4, 44, -300], 14, 1.2);
    for (let i = 0; i < 2; i++) m.barco("lancha", -24 + i * 44, -296 + i * 20 + t * 6, 0.2, T, ["#ffc53a", "#2f6fe0"][i]);
    const k = viaje(t / 2);
    return mira(mas([lerp(-34, -25, k), lerp(7, 11, k), lerp(-246, -254, k)], pulso(T, 0.15)), [lerp(0, 2, k), 53, -326], 54, { ...TARDE, sol: [-122, 26], r: 110, centro: [0, 45, -300], cerca: 1 });
  },
  // el tirante, tan cerca que se le ven los hilos
  tirante: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 0.5));
    const z = -224;
    m.puente(F, { fino: [z - 20, z + 20] });
    m.trafico(F, T, 9);
    // el peso sube por él
    const [a, b] = [F.agarre(-1, z), F.cable(-1, z)];
    for (const zz of [z - 16, z, z + 16]) { const [p, q] = [F.agarre(-1, zz), F.cable(-1, zz)]; for (const d of [-0.3, 0.3]) for (let i = 0; i < 9; i++) { const h = ((i / 9 + t * 0.42) % 1) * (q[1] - p[1]); const c = mezcla([p[0], p[1] + 1.6, p[2] + d], [q[0], q[1], q[2] + d], h / (q[1] - p[1])); m.mas("brasa", tiende(c, mezcla([p[0], p[1] + 1.6, p[2] + d], [q[0], q[1], q[2] + d], (h + 0.9) / (q[1] - p[1])), 0.125), FUERZA); } }
    const k = viaje(t / 2);
    const v = mira(mas([a[0] - lerp(3.6, 3.1, k), a[1] + lerp(0.9, 2.2, k), z + lerp(3.4, 3.9, k)], pulso(T, 0.02)), mezcla(a, b, lerp(0.02, 0.14, k)), 52, { ...TARDE, sol: [-112, 24], r: 26, cerca: 0.15, foco: [4.8, 7] });
    return v;
  },
  // por el cable, hacia la torre: cada tirante le suma su peso
  cable: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 0.5));
    m.puente(F, { fino: [-240, -120] });
    m.trafico(F, T, 9);
    const v0 = F.cable(-1, -150);
    const k = viaje(t / 2);
    const v = mira(mas([v0[0] - lerp(3.6, 2.6, k), v0[1] + lerp(3.6, 5.2, k), lerp(-142, -164, k)], pulso(T, 0.05)), mezcla(F.cable(-1, -215), F.cable(-1, -260), k), 54, { ...TARDE, sol: [-150, 24], r: 90, centro: [0, 70, -210], cerca: 0.4 });
    for (let z = -136; z > -312; z -= 16) { const [a, b] = [F.agarre(-1, z), F.cable(-1, z)]; for (let i = 0; i < 2; i++) { const h = (i / 2 + T * 0.7 + azar(z, 2)) % 1; m.mas("brasa", tiende(mezcla(a, b, h), mezcla(a, b, Math.min(1, h + 0.14)), 0.17), FUERZA); } }
    for (let i = 0; i < 24; i++) { const z = -130 - (((i * 8 + t * 46) % 192)); const [a, b] = [F.cable(-1, z), F.cable(-1, z - 4)]; if (z > -316) { m.mas("brasa", tiende(a, b, 0.53), FUERZA); m.resplandor(v, a, 4.4, "#ff9a1e", 0.34); } }
    return v;
  },
  // la torre, de arriba abajo
  torre: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 0.5));
    m.puente(F);
    m.trafico(F, T, 9);
    const k = suave(0.05, 1, t / 2);
    const y = lerp(139, 62, k);
    const v = mira(mas([lerp(-44, -52, k), y + lerp(13, 1, k), lerp(-284, -262, k)], pulso(T, 0.15)), [lerp(-7, -4, k), y - lerp(9, 22, k), -320], 50, { ...TARDE, sol: [-118, 22], r: 120, centro: [0, 80, -310], cerca: 2 });
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const h = 136 - ((i * 14.6 + t * 58) % 131); const w = (h - 6) / 132; const x = s * lerp(PUENTE.medio + 4.4, PUENTE.medio, 0.5 * suave(0, 1, w) + 0.5 * w); m.mas("flecha", mat(x - lerp(2.72, 1.8, w), h, -320, -Math.PI / 2, [2.9, 3.6, 1]), FUERZA); m.mas("flecha", mat(x, h, -320 + lerp(4.15, 2.55, w), 0, [lerp(2.1, 1.5, w), 3.6, 1]), FUERZA); m.resplandor(v, [x, h, -316], 11, "#ff9a1e", 0.22); }
    for (const s of [-1, 1]) for (const d of [-1, 1]) for (let i = 0; i < 5; i++) { const q = ((i * 9 + t * 40) % 45); const z = -320 + d * (46 - q); m.mas("brasa", tiende(F.cable(s, z), F.cable(s, z - d * 4), 0.62), FUERZA); }
    return v;
  },
  // el suelo, cortado: el bloque que sujeta el cable
  roca: ({ m, t, T }) => {
    const F = new Forma(PUENTE, { lado: 0 });
    m.puente(F, { sinCamino: (z) => z < -519, finCable: 520 });
    m.trafico(F, T, 9, (_, z) => z > -512);
    const [x, y0, z0] = [16.9, 46, -519];
    m.mas("anclaje", mat(x, y0, z0));
    m.mas("detalles", mat(x, y0, z0));
    const k = viaje(t / 2.5);
    const v = mira(mas([lerp(84, 73, k), lerp(56, 50, k), lerp(-506, -519, k)], pulso(T, 0.12)), [10, lerp(47.5, 47, k), lerp(-526, -531, k)], 45, { ...TARDE, hora: 0.75, sol: [112, 26], r: 60, centro: [8, 44, -530], cerca: 2 });
    // el cable se abre en hilos dentro del concreto
    const c = F.cable(1, -520);
    const boca: P3 = [x - 0.9, c[1] - 0.2, -521.5];
    m.barra(c, boca, 0.5);
    m.mas("losa", mat(...boca, 0, [1.5, 2, 1.7], 0.38), "#dfe5ea");
    for (let i = 0; i < 9; i++) {
      const fin: P3 = [x - 1, 50.4 - i * 1.42, -538.4];
      m.barra(boca, fin, 0.15, "#f1ece2");
      m.mas("losa", mat(fin[0], fin[1], fin[2] - 0.5, 0, [1.1, 1, 1.1]), m.color);
      for (let j = 0; j < 2; j++) { const q = (j / 2 + t * 0.9 + i * 0.03) % 1; m.mas("brasa", tiende(mezcla(boca, fin, q), mezcla(boca, fin, Math.min(1, q + 0.16)), 0.2), FUERZA); }
    }
    // los pernos: el bloque va cosido a la peña, y por ellos se va la fuerza
    ([[8.2, 25.2, 0.3], [2.4, 25.2, 0.42], [-3.6, 25.2, 0.55], [-9.6, 22.8, 0.95], [-11.2, 16.4, 1.25], [-11.2, 9.6, 1.4]] as P3[]).forEach(([y, z, g], i) => {
      const M = mat(x - 3.15, y0 + y, z0 - z, Math.PI, 1, g);
      m.mas("perno", M);
      for (let j = 0; j < 2; j++) { const q = (j / 2 + t * 0.8 + i * 0.07) % 1; const [a, b] = [en(M, [-0.1, 0, q * 9]), en(M, [-0.1, 0, Math.min(9, q * 9 + 1.5)])]; m.mas("brasa", tiende(a, b, 0.26), FUERZA); m.resplandor(v, a, 3, "#ff9a1e", 0.3); }
    });
    // quienes lo cuidan, para ver de qué tamaño es
    for (const [i, z, g, ry] of [[16, 13, "senala", 0.5], [7, 15.4, "sorpresa", 1.2], [10, 18.3, "celebra", 1.6]] as [number, number, "senala" | "sorpresa" | "celebra", number][]) m.gente({ i, x: x + 1.2, y: y0 - 8.2, z: z0 - z, ry, gesto: g, hacia: [0.3, 0.6] }, T);
    m.mas("camion", mat(6, costa(12, -556) + 0.1, -556, Math.PI), "#ffc53a");
    m.gente({ i: 4, x: 11, y: costa(12, -549.5), z: -549.5, ry: 1.5, gesto: "sorpresa" }, T);
    for (let i = 0; i < 14; i++) { const q = (i / 14 + t * 0.24) % 1; const z = lerp(-322, -515, q); m.mas("brasa", tiende(F.cable(1, z), F.cable(1, z - 4), 0.62), FUERZA); m.resplandor(v, F.cable(1, z), 5, "#ff9a1e", 0.34); }
    m.resplandor(v, boca, 6, "#ffb02e", 0.4 + 0.2 * Math.sin(t * 9));
    return v;
  },
  // la hamaca y el puente, en el mismo compás
  hamaca: ({ m, t, T }) => {
    const mv = vaiven(T, 34, 0);
    const F = new Forma(PUENTE, mv);
    m.puente(F);
    m.trafico(F, T, 9);
    const c: P3 = [84, costa(84, 447), 447];
    const g = -Math.atan2(mv.lado, 42);
    for (const s of [-1, 1]) m.palma(c[0] + s * 2.55, c[1] - 0.3, c[2] - 0.2, T, 0.1 + s * 0.16, 7, s + 2);
    // cuelga de lado a lado del cuadro: su eje va en x
    const H = mat(c[0], c[1] + 2.15, c[2], Math.PI / 2).multiply(mat(0, 0, 0, 0, 1, 0, -g * 0.85));
    m.mas("hamaca", H);
    m.gente({ i: 0, gesto: "descansa", en: H.clone().multiply(mat(0, -0.5, -0.78, 0, 1, Math.PI / 2 - 0.16)) }, T);
    for (let i = 0; i < 5; i++) m.barco("lancha", 20 + i * 30 - t * 5, 330 - i * 34, -1.4, T, ["#ffc53a", "#2f6fe0", "#e8452b", "#f5f1e6", "#1f9a8a"][i]);
    m.viento(T, [c[0] - 4, c[1] + 4, c[2] - 8], [34, 6, 8], 6, 0.5, 12);
    const k = viaje(t / 2);
    for (let i = 0; i < 420; i++) { const g = Math.floor(i / 9); const [a, b] = [c[0] + (azar(g, 54) - 0.5) * 13 + (azar(i, 55) - 0.5) * 0.6, c[2] + 5 - azar(g, 56) * 8 + (azar(i, 57) - 0.5) * 0.6]; m.mas("mata", mat(a, costa(a, b) - 0.05, b, i, [1, 0.3 + azar(i, 58) * 0.45, 1], 0, -0.25 - 0.12 * Math.sin(T * 3 + a)), ["#6f9a48", "#8aa550", "#c9b25e"][i % 3]); }
    return mira(mas([c[0] + lerp(1.2, 0.3, k), c[1] + 2.9, c[2] + lerp(12.4, 11.2, k)], pulso(T, 0.03)), [c[0] - 0.1, c[1] + 2.35, c[2]], 50, { hora: 1.0, sol: [64, 22], r: 40, cerca: 0.3, foco: [11.6, 3] });
  },
  // de frente y cortado: el viento empuja y el peso lo regresa
  corte: ({ m, t, T }) => {
    const z = -196;
    const w = (t * 2 * Math.PI) / 2.9 - 0.25;
    const k0 = Math.sin(w);
    const lado = 15.5 * k0;
    const F = new Forma(PUENTE, { lado, ladea: 0.1 * k0 });
    m.puente(F, { sinCamino: (q) => q > z, sinTirante: (q) => q > z + 2, color: m.color });
    m.mas("corte", F.en(z + 0.15));
    m.trafico(F, 0, 0, (x, q) => q < z - 3 && !(x > 4.5 && q > z - 16) && !(Math.abs(x) < 4 && q > z - 22), 15);
    m.mas("bus", F.en(z - 9, 2.9, 0.02), "#ffc53a");
    m.protagonistas(F.en(z - 5.5, -3.4, 0.02), T, { caras: ["maneja", "preocupa"] });
    const R = new Forma(PUENTE, { lado: 0 });
    for (const s of [-1, 1]) m.mas("guia", mat(0, 0, 0).multiply(R.en(z + 0.5, s * PUENTE.medio, -3.2)).multiply(mat(0, 0, 0, 0, [0.16, 7.4, 0.16])), "#dff3ff");
    const v = mira(mas([lerp(-7, 5, suave(0, 1, t / 3)), 57, z + 62], pulso(T, 0.12)), [0, 61, z], 53, { hora: 0.6, clima: 1, sol: [150, 40], r: 70, centro: [0, 55, z], cerca: 1 });
    for (const s of [-1, 1]) { const [a, b] = [F.agarre(s, z - 4), F.cable(s, z - 4)]; m.mas("brasa", tiende(a, b, 0.22), FUERZA); m.resplandor(v, mezcla(a, b, 0.5), 6, "#ff9a1e", 0.2); }
    m.viento(T, [-2, 56, z + 8], [90, 30, 20], 22, 2.4, 60, 0, "#eaf6ff");
    m.lluvia(T, [0, 60, z + 32], 44, 480, 0.02, v.cam.pos as P3);
    return v;
  },
  // el palo seco y la palma, en la misma tormenta
  palma: (c) => arboles2(c, false),
  quiebra: (c) => arboles2(c, true),
  // 1940: el camino se torció sin control
  torsion: ({ m, t, T }) => {
    const F = new Forma(ANGOSTO, { lado: 0, tuerce: 0.74 * Math.cos(TACOMA * t), sube: 0.8 * Math.sin(TACOMA * t) });
    m.puente(F, { color: "#8fa09a" });
    m.mas("auto0", F.en(-128, 0.5, 0.05).multiply(mat(0, 0, 0, 0.35)), "#3a3f48");
    m.viento(T, [0, 66, -185], [150, 30, 90], 14, 3, 70);
    const k = viaje(t / 2.5);
    return mira(mas([lerp(-2.2, -0.6, k), lerp(64.8, 63.4, k), lerp(-66, -86, k)], pulso(T, 0.18)), [0.3, 57.4, -160], 54, { hora: 0.4, clima: 0.9, sol: [110, 34], r: 130, centro: [0, 55, -110], cerca: 1 });
  },
  caida: ({ m, t, T }) => {
    const F = new Forma(ANGOSTO, { lado: 0, tuerce: 0.74 * Math.cos(TACOMA * (t + 2.5)) * (1 - suave(0, 0.9, t)) });
    const roto = (z: number) => z > -72 && z < 40;
    m.puente(F, { color: "#8fa09a", sinCamino: roto, sinTirante: roto });
    for (let z = -68; z < 40; z += 8) {
      const d = Math.max(0, t + 0.42 - Math.abs(z + 16) * 0.007);
      const h = Math.min(66, 4.9 * d * d * 3.3);
      const g = d * (azar(z, 3) - 0.5) * 1.5;
      const M = F.en(z).premultiply(mat(0, -h, 0)).multiply(mat(0, 0, 0, g * 0.3, 1, g, (azar(z, 4) - 0.35) * d * 1.7));
      if (h < 62) { m.mas("camino_v", M, "#8fa09a"); m.mas("bajo_v", M, "#8fa09a"); }
      for (const s of [-1, 1]) { const b = F.cable(s, z); const L = 9 + azar(z, s + 3) * 8; m.barra(b, [b[0] + Math.sin(T * 5 + z) * 1.6 * s, b[1] - L, b[2] + Math.cos(T * 4 + z) * 1.2], 0.09, "#6f7c78"); }
      if (h >= 50) for (let j = 0; j < 9; j++) { const q = lim((h - 50) / 16); m.mas("cuenta", mat((azar(z + j, 5) - 0.5) * 18, 1 + q * 11 * azar(j, 6), z + (azar(j, 7) - 0.5) * 9, 0, 0.5 + azar(j, 8) * 0.9), "#dfe8ec"); }
    }
    m.viento(T, [0, 62, -30], [150, 30, 90], 8, 3, 70);
    const k = viaje(t / 1.5);
    return mira(mas([lerp(-104, -96, k), lerp(20, 17, k), lerp(58, 52, k)], pulso(T, 0.3)), [0, lerp(47, 42, k), -18], 54, { hora: 0.4, clima: 0.9, sol: [-110, 34], r: 130, centro: [0, 45, -20], cerca: 2 });
  },
  // por debajo del camino: la armadura, que se enciende
  armadura: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 0.5));
    m.puente(F);
    m.trafico(F, T, 9);
    const z0 = -60 - t * 15;
    const v = mira(mas(F.punto(lerp(-6.5, -4.5, t / 2.5), -5.1, z0), pulso(T, 0.06)), F.punto(3.2, -3.5, z0 - 24), 66, { expo: 1.55, hora: 0.5, clima: lerp(0.35, 0, t / 2.5), sol: [-96, 16], r: 60, centro: [0, 48, z0 - 30], cerca: 0.3, gira: { da: [0.3, -0.12] } });
    // los triángulos se prenden en fila, por los dos lados
    const x = PUENTE.medio - 0.55;
    const va = t * 60;
    for (const s of [-1, 1]) for (let k = 0; k < 12; k++) {
      const z = Math.round(z0 / 8) * 8 + 4 - k * 8;
      const k0 = lim((va - k * 8) / 14);
      if (k0 <= 0) continue;
      const q = (y: number, d: number) => F.punto(s * (x - 0.27), y, z + d);
      for (const [a, b] of [[q(-6.8, -4), q(-0.75, 0)], [q(-0.75, 0), q(-6.8, 4)]]) m.mas("brasa", tiende(a, mezcla(a, b, k0), 0.17), FUERZA);
      if (s > 0) for (const [a, b] of [[F.punto(-x, -6.9, z - 4), F.punto(x, -6.9, z + 4)], [F.punto(x, -6.9, z - 4), F.punto(-x, -6.9, z + 4)]]) m.mas("brasa", tiende(a, mezcla(a, b, k0), 0.13), FUERZA);
    }
    return v;
  },
  // tac-tac: la rueda pasa sobre los dientes
  junta: ({ m, t, T }) => {
    const F = new Forma(LLANO, { lado: 0 });
    m.puente(F);
    m.trafico(F, T, 7, (x) => Math.abs(x) > 3);
    junta(m, 0.2);
    // la de adelante pasa a los 0,3 s y la de atrás a los 1,05: tac… tac
    const z = ((t - 0.3) * 2.68) / 0.75;
    const bota = (q: number) => 0.03 * Math.exp(-(((q - 0.02) / 0.1) ** 2)) + 0.03 * Math.exp(-(((q - 0.4) / 0.1) ** 2));
    const [h0, h1] = [bota(z), bota(z - 2.68)];
    m.mas("auto1", mat(-2.3, Y0 + 0.03 + (h0 + h1) / 2, Z0 + z - 1.34, 0, 1, (h1 - h0) / 2.68), "#ffc53a");
    m.mas("rueda", mat(-1.45, Y0 + 0.37 - h0, Z0 + z, 0, 1, z / 0.36));
    m.mas("rueda", mat(-1.45, Y0 + 0.37 - h1, Z0 + z - 2.68, 0, 1, z / 0.36));
    const k = viaje(t / 1.5);
    return mira(mas([lerp(1.75, 1.5, k), Y0 + lerp(1.05, 1.2, k), Z0 + lerp(3.9, 3.7, k)], pulso(T, 0.012)), [-1.5, Y0 + 0.72, Z0 - 0.2], 50, { hora: 0.9, sol: [74, 24], r: 12, cerca: 0.05, centro: [-1, Y0, Z0], foco: [5, 5], gira: { da: [0.42, -0.2] } });
  },
  dientes: ({ m, t, T }) => {
    // se cierran cuando la voz ya dijo qué son, y el frío entra al acabar: no la contradice
    const frio = suave(2.05, 2.4, t);
    const abre = lerp(0.045, 0.4, t < 2.05 ? 1 - suave(0.7, 1.85, t) : suave(2.1, 2.8, t));
    junta(m, abre, frio);
    const k = viaje(t / 3);
    const v = mira(mas([lerp(0.75, 0.35, k), Y0 + lerp(2.9, 2.55, k), Z0 + lerp(2.6, 2.25, k)], pulso(T, 0.006)), [0, Y0, Z0 + abre / 2 + 0.3], 44, { hora: lerp(0.9, 0.1, frio), clima: frio * 0.55, sol: [60, 40], r: 7, cerca: 0.05, centro: [0, Y0, Z0] });
    if (frio > 0) for (let i = 0; i < 90; i++) { const c = (azar(i, 21) + t * (0.35 + azar(i, 22) * 0.2)) % 1; m.mas("cuenta", mat((azar(i, 23) - 0.5) * 3.4 + 0.15 * Math.sin(t * 3 + i), Y0 + 3 * (1 - c), Z0 + (azar(i, 24) - 0.5) * 4 + 0.6, 0, 0.018 * frio * (0.6 + azar(i, 25)))); }
    return v;
  },
  // el que no se mueve: nada se mece, ni el agua lo mira
  calma: ({ m, t, T }) => {
    const F = new Forma(PUENTE, vaiven(T, 16, 0));
    m.puente(F);
    m.trafico(F, T, 9);
    m.barco("ferry", 12 + t * 2, 66 - t * 11, Math.PI - 0.15, T);
    m.aves(T, [-20, 30, 80], 30, 2.2);
    for (let i = 0; i < 4; i++) m.barco("lancha", -50 + i * 32, 110 - i * 30 + t * 6, 0.3, T, ["#ffc53a", "#2f6fe0", "#f5f1e6", "#e8452b"][i]);
    const k = viaje(t / 2);
    return mira(mas([lerp(-70, -58, k), lerp(9, 14, k), lerp(168, 156, k)], pulso(T, 0.2)), [lerp(4, 0, k), 62, -60], 56, { hora: 0.95, sol: [26, 15], r: 300, centro: [0, 40, -60], cerca: 1 });
  },
  despedida: (c) => gancho(c, true),
};

/** El puente sin su comba, para poner la junta a ras, al pie de la torre: ahí van de verdad. */
const LLANO = { ...PUENTE, comba: 0 };
const [Y0, Z0] = [PUENTE.y + 0.08, -292];
function junta(m: Puente, abre: number, frio = 0): void {
  const acero = `#${new THREE.Color("#ffb08a").lerp(new THREE.Color("#a9c8e6"), frio).lerp(new THREE.Color("#b9c0c8"), 0.25).getHexString()}`;
  const oscuro = `#${new THREE.Color(acero).lerp(new THREE.Color("#d8432b"), 0.82).getHexString()}`;
  // dos peines, uno por lado y de otro color, que se meten uno en el otro; `abre`, lo que les falta para tocarse
  for (const s of [0, 1]) for (const x of [-4.8, 0, 4.8]) m.mas("peine", mat(x, Y0, Z0 + (s ? 0.56 + abre : 0), s ? Math.PI : 0), s ? oscuro : acero);
  const d = 0.56 + abre;
  for (const z of [-0.5 - 6, d + 0.5 + 6]) m.mas("asfalto", mat(0, Y0 + 0.01, Z0 + z, 0, [14.4, 1, 12]), "#70757d");
  m.mas("losa", mat(0, Y0 - 0.9, Z0 + 0.3, 0, [14.4, 0.1, 3]), "#101319");
  for (const z of [-0.5 - 6, 6.5 + d]) { for (const x of [-4.5, 4.5]) m.mas("losa", mat(x, Y0 + 0.014, Z0 + z, 0, [0.15, 0.012, 11.9]), "#e9e3d4"); for (const x of [-0.16, 0.16]) m.mas("losa", mat(x, Y0 + 0.014, Z0 + z, 0, [0.12, 0.012, 11.9]), "#f0ab1d"); }
  // el asfalto de cerca es piedra: granos de varios tonos, más apretados donde mira la cámara
  for (let i = 0; i < 5000; i++) {
    const l = i % 2 ? 1 : -1;
    const u = azar(i, 81) ** 2.1 * 5.2;
    const e = 0.006 + 0.013 * azar(i, 82) ** 2;
    m.mas("grava", mat((azar(i, 83) - 0.5) * 7.4, Y0 + 0.012, Z0 + (l < 0 ? -0.52 - u : d + 0.52 + u), i, [e * 1.3, e * 0.5, e]), ["#9aa0a8", "#4d5159", "#c2c1ba", "#62666e", "#83776a"][i % 5]);
  }
  // la grieta sellada con chapopote y las huellas de las llantas
  for (let i = 0; i < 22; i++) { const q = (j: number): P3 => [-3.4 + j * 0.3, Y0 + 0.016, Z0 + d + 1.25 + 0.32 * Math.sin(j * 1.1) + 0.2 * azar(j, 88)]; const [a, b] = [q(i), q(i + 1)]; m.mas("losa", mat((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2, -Math.atan2(b[2] - a[2], b[0] - a[0]), [0.34, 0.008, 0.022]), "#3a3e45"); }
}

/** Un rayo lejos: quiebres hacia abajo y una rama. */
function rayo(m: Puente, v: Mirada, [x, y, z]: P3, alto: number, k: number, s: number) {
  let a: P3 = [x, y + alto, z];
  for (let i = 0; i < 13; i++) {
    const b: P3 = [x + (azar(i, s) - 0.5) * alto * 0.2 + (i / 13) * alto * 0.12, y + alto * (1 - (i + 1) / 13), z];
    m.barra(a, b, 1.5 * k * (1 - i / 22), "#f3f7ff", "brasa");
    if (i === 4 || i === 7) { let c = b; for (let j = 0; j < 5; j++) { const d: P3 = [c[0] + alto * (0.05 + 0.03 * azar(j, s + i)), c[1] - alto * 0.05, z]; m.barra(c, d, 0.75 * k * (1 - j / 6), "#f3f7ff", "brasa"); c = d; } }
    if (i % 2 === 0) m.resplandor(v, b, alto * 0.5, "#9fc4ff", 0.34 * k);
    a = b;
  }
}

function arboles2({ m, t, T }: Ctx<Puente>, rompe: boolean): Mirada {
  const s = rompe ? t : 0;
  const fuerza = rompe ? 1 : suave(-0.3, 1.5, t);
  const [x, z] = [150, 448];
  const y = costa(x, z);
  const F = new Forma(PUENTE, vaiven(T, 26, 0));
  m.puente(F);
  const P = rompe ? x + 2.6 : x - 0.5;
  m.palma(P, costa(P, z) - 0.3, rompe ? z - 3 : z, T, 0.55 + 0.75 * fuerza + 0.07 * Math.sin(T * 5), 8, 1);
  m.palma(x + 13, costa(x + 13, z - 7) - 0.3, z - 7, T + 1, 0.5 + 0.7 * fuerza + 0.07 * Math.sin(T * 4.4), 9, 4);
  m.palma(x - 15, costa(x - 15, z - 10) - 0.3, z - 10, T + 2, 0.5 + 0.7 * fuerza + 0.07 * Math.sin(T * 4.8), 9, 2);
  const X = x - 3.7;
  const k = viaje(t / 1.5);
  const ojo: P3 = mas(rompe ? [x - lerp(6.4, 5.7, k), y + 1.25, z + lerp(7.6, 6.9, k)] : [x + lerp(1.2, 0.2, k), y + 1.7, z + lerp(20.5, 18.8, k)], pulso(T, 0.05));
  // las piedras y lo que el viento ya tiró
  for (let i = 0; i < 30; i++) { const [a, b] = [x + (azar(i, 41) - 0.5) * 22, z + 9 - azar(i, 42) * 22]; const e = 0.16 + azar(i, 43) ** 2 * 0.6; if (Math.hypot(a - X, b - z) > 1.7 && Math.hypot(a - ojo[0], b - ojo[2]) > 4.5) m.mas("roca", mat(a, costa(a, b) + e * 0.1, b, i, [e * 1.4, e * 0.8, e])); }
  for (let i = 0; i < 5; i++) { const [a, b] = [x - 1 + (azar(i, 91) - 0.4) * 11, z + 4.5 - azar(i, 92) * 9]; m.mas("seco1", mat(a, costa(a, b) + 0.1, b, i * 1.3, 0.22 + 0.16 * azar(i, 93), 0, 1.45)); }
  // el pasto se acuesta con las rachas; el de junto a la cámara, más alto y a contraluz
  for (let i = 0; i < 3300; i++) {
    const g = Math.floor(i / 9);
    const cerca = i % 3 === 0;
    const u = azar(g, 46);
    const [a, b] = cerca ? [ojo[0] + (azar(g, 44) - 0.5) * (rompe ? 5 : 9) + (azar(i, 45) - 0.5) * 0.6, ojo[2] - (rompe ? 1.5 : 3.2) - u * (rompe ? 3 : 7) + (azar(i, 47) - 0.5) * 0.5] : [x + (azar(g, 44) - 0.5) * 26 + (azar(i, 45) - 0.5) * 0.8, z + 12 - u * 24 + (azar(i, 47) - 0.5) * 0.8];
    const racha = 0.75 + 0.35 * Math.sin(T * 7 - a * 0.9 + b * 0.3) + 0.12 * Math.sin(T * 23 + i);
    m.mas("mata", mat(a, costa(a, b) - 0.05, b, 0.5 * (azar(i, 49) - 0.5), [0.75, (cerca ? 0.5 : 0.35) + azar(i, 48) * 0.5, 0.75], 0, -racha), ["#6f9a48", "#8aa550", "#d1b45c", "#577d3c"][i % 4]);
  }
  m.mas("seco0", mat(X, y - 0.1, z + 0.6, 0.4));
  // se quiebra a los 0,25 s: se va hacia donde sopla, sobre su propia orilla
  const d = Math.max(0, s - 0.22);
  const q = lim(d / 0.95);
  const cae = 1.98 * q * q;
  const tiembla = (rompe && s < 0.22 ? 0.03 : 0.008) * Math.sin(T * 40);
  m.mas("seco1", mat(X + 0.1 + 0.3 * q, y + 2.85 - 0.75 * q * q, z + 0.6, 0, 1, 0, -cae - tiembla).multiply(mat(0, 0, 0, 0.4)));
  if (d > 0) for (let i = 0; i < 58; i++) {
    const [vx, vy, vz] = [1 + azar(i, 3) * 9, 0.5 + azar(i, 4) * 6, (azar(i, 5) - 0.35) * 5];
    const suelo = y + 0.05;
    const h = Math.max(suelo, y + 3 + vy * d - 6 * d * d);
    const g = h > suelo ? d * 14 : 3;
    const e = 0.25 + azar(i, 6) ** 2 * 1.15;
    m.mas("astilla", mat(X + vx * d, h, z + 0.6 + vz * d, i, [e, e * 1.5, e * 0.6], i + g, g * 0.8));
  }
  // polvo de madera en el quiebre y de tierra donde pega
  for (const [d0, c, n, col, R] of [[0.22, [X, y + 3, z + 0.7], 9, "#e2c79c", 1], [1.12, [X + 3.2, y + 0.3, z + 0.7], 12, "#b9a98a", 1.5]] as [number, P3, number, string, number][]) { const e = s - d0; if (rompe && e > 0 && e < 0.7) for (let i = 0; i < n; i++) m.mas("cuenta", mat(c[0] + (azar(i, 31) * 2.4 + 0.2) * e * 3, c[1] + (azar(i, 32) - 0.2) * e * 2.2, c[2] + (azar(i, 33) - 0.5) * e * 3, i, 0.05 * R * (1 - e / 0.7) * (0.5 + azar(i, 34))), col); }
  // hojas arrancadas que cruzan
  for (let i = 0; i < 26; i++) { const u = (azar(i, 95) + T * (0.55 + 0.3 * azar(i, 96))) % 1; const c: P3 = [x - 13 + 26 * u, y + 0.6 + 6 * azar(i, 97) + 0.5 * Math.sin(T * 6 + i), z + 4 - 9 * azar(i, 98)]; if (Math.hypot(c[0] - ojo[0], c[2] - ojo[2]) > 4) m.mas("hoja", mat(...c, T * 5 + i, 0.07, T * 9 + i, i), ["#8aa550", "#c98f3a", "#a5682f"][i % 3]); }
  m.viento(T, [x, y + 4.5, z - 7], [34, 9, 9], 11, 0.8, 30, 0, "#eaf6ff");
  m.lluvia(T, [x, y + 5, z + 1], 19, 520, 0.009, ojo);
  // el sol bajo se cuela por detrás y el rayo cae justo antes del quiebre
  const cuando = rompe ? 0.1 : 0.62;
  const e = t - cuando;
  const luz = e < 0 ? 0 : Math.exp(-e * 7) * (0.72 + 0.28 * Math.cos(e * 75));
  const l: Luz = { hora: 1.5, clima: 0.9, sol: [rompe ? 62 : 58, 15], r: 22, cerca: 0.3, expo: 1.02 + 0.8 * luz, centro: [x, y + 1, z] };
  const v = rompe ? mira(ojo, [x - 2.3, y + lerp(3.55, 3.1, k), z], 58, l) : mira(ojo, [x + 0.7, y + 4.1, z], 54, l);
  if (luz > 0.06) rayo(m, v, rompe ? [x + 62, 0, z - 330] : [x - 40, 0, z - 380], rompe ? 190 : 210, lim(luz * 1.5), rompe ? 5 : 9);
  return v;
}
