/**
 * El elenco: pone en el lugar lo que dice el plan. Cada cosa tiene sus modelos (de cerca y de lejos), sus colores y sus
 * variantes, repartidos por su número, y la cifra se levanta con la letra de los titulares.
 */
import * as THREE from "three";
import type { Font } from "three/examples/jsm/loaders/FontLoader.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as C from "./cosas.ts";
import { azar } from "./cuentas.ts";
import { proyecta } from "./encuadre.ts";
import { inclina, Mundo, ola } from "./escena.ts";
import { LUGARES, lomas, type Sitio } from "./lugares.ts";
import { montaLetreros, montaTramoya, ponFrente, ponLetrero, ponTramoya, TINTAS } from "./tramoya.ts";
import { montaPrimeros, ponPrimero } from "./primeros.ts";
import * as X from "./modelos.ts";
import { brilla, montaBarrio, montaTaller, ponBarrio, ponInterruptor, ponPlanta, ponTaller } from "./taller.ts";
import { conDetalle, mat, Pieza, type Nivel } from "./motor.ts";
import { montaPersonajes, ponPersonaje } from "./personajes.ts";
import { flotan, GIRA, LETRA, ruedan, TALLA, type Cosa, type Estado, type Objeto, type Plan } from "./plan.ts";

const AUTOS = ["#1b2fd6", "#c9251f", "#f3eedd", "#ffcb3d", "#26324a", "#3b8df2", "#e6e1d5", "#2f8f6b", "#8d9196", "#e8731c", "#f7f4ea", "#1f2430"];
const LANCHAS = ["#1b2fd6", "#c9251f", "#ffcb3d", "#e8731c", "#2f8f6b", "#3b8df2", "#f3eedd", "#8a1f7a"];
const CAMISAS = ["#e8731c", "#1b2fd6", "#f3eedd", "#c9251f", "#ffcb3d", "#3b8df2", "#2f8f6b", "#8a1f7a", "#e6e1d5", "#26324a", "#f08a8a", "#6fb7c9"];
const PANTALONES = ["#26324a", "#3d4a63", "#6b5a45", "#1f2430", "#c9b48c", "#5b6b85"];
const PIELES = ["#f0c3a0", "#d79c72", "#b0744c", "#8a5534", "#5f3a26", "#e3ac84"];
const PELOS = ["#1f1713", "#33211a", "#4f3322", "#7a5230", "#161416", "#9a9490"];
const MUROS = ["#f0c05e", "#e58a5c", "#f7f1e2", "#d9735a", "#8fb9c4", "#f2d3b0"];
const VERDES = ["#4c7a35", "#3f6b30", "#5f8a3a", "#6f9444", "#39602f", "#7f9a48"];
/** Los colores de cada grupo cuando hay varios, en el orden de los rótulos (`--c0`… de tokens.css), y el de lo que no cuenta. */
export const GRUPOS = ["#ffc21f", "#1f8fff", "#ff5a3c"];
/** Dónde van los molinos de las lomas: x, z y su tamaño. */
const LOMAS = [[-96, -196, 1.5], [-52, -214, 1.5], [58, -205, 1.5], [104, -190, 1.5], [150, -214, 1.5], [-148, -206, 1.5], [-200, -170, 1.5], [196, -168, 1.5]];
const GRIS = "#8f949b";

const POSES: X.Pose[] = ["pie", "vestido", "mochila", "cruza", "maleta"];
type Variante = { niveles: () => Nivel[]; sombra?: () => THREE.BufferGeometry };
const dos = (f: () => THREE.BufferGeometry, desde: number): Variante => ({ niveles: () => [{ geo: f(), desde }, { geo: conDetalle(0.6, f), desde: 0 }] });
const pose = (q: X.Pose): Variante => ({ niveles: () => [{ geo: X.persona(q, true), desde: 130 }, { geo: X.persona(q, false), desde: 40 }, { geo: conDetalle(0.6, () => X.persona(q, false, [7, 2])), desde: 0 }], sombra: () => X.persona(q, false) });
const torre = (t: number, alto: number): Variante => ({ niveles: () => [{ geo: conDetalle(0.6, () => C.edificio(t, alto)), desde: 5.5 }, { geo: conDetalle(0.6, () => C.edificio(t, alto, true)), desde: 0 }], sombra: () => conDetalle(0.6, () => C.edificio(t, alto, true, true)) });
const casa = (t: number): Variante => ({ niveles: () => [{ geo: X.casa(t), desde: 22 }, { geo: conDetalle(0.6, () => X.casa(t)), desde: 6.5 }, { geo: conDetalle(0.6, () => X.casa(t, true)), desde: 0 }], sombra: () => X.casa(t, false, true) });
type Modelo = Objeto | "sentada" | "aspas";
const MODELOS: Record<Modelo, Variante[]> = {
  persona: POSES.map(pose),
  sentada: [{ niveles: () => [{ geo: X.persona("sentada", false), desde: 40 }, { geo: conDetalle(0.6, () => X.persona("sentada", false, [7, 2])), desde: 0 }] }],
  auto: [dos(() => C.auto(0), 22), dos(() => C.auto(1), 22)],
  bus: [dos(C.bus, 16)],
  camion: [dos(C.camion, 16)],
  lancha: [dos(X.lancha, 40)],
  ferry: [dos(X.ferry, 14)],
  casa: [casa(0), casa(1)],
  edificio: [torre(0, 44), torre(1, 44), torre(2, 44)],
  arbol: [5, 6].map((s) => ({ niveles: () => [{ geo: X.arbol(s, true), desde: 40 }, { geo: X.arbol(s, true, 2), desde: 14 }, { geo: X.arbol(s, true, 1), desde: 0 }] })),
  moneda: [dos(C.moneda, 30)],
  billete: [dos(C.billete, 24)],
  telefono: [dos(C.telefono, 24)],
  foco: [dos(C.foco, 24)],
  refrigerador: [dos(C.refrigerador, 30)],
  antena: [dos(C.antena, 8)],
  molino: [dos(C.molino, 8)],
  aspas: [dos(C.aspas, 8)],
};
/** Cuántos de más caben de cada cosa, para lo que ambienta. */
const DE_MAS = 60;
/** Lo que se le pide a three para que una letra mida un em: cuenta en puntos, a 72 por pulgada. */
const EM = 0.72;

/** Los colores de una cosa: los suyos, los de su grupo o gris. */
function colores(que: Modelo, i: number, grupo?: string): string[] {
  const e = (l: string[], k: number) => l[Math.floor(azar(i, k) * l.length)];
  const g = (l: string[], k = 21) => grupo ?? e(l, k);
  const gris = grupo === GRIS;
  if (que === "persona" || que === "sentada") return gris ? [GRIS, "#7c8188", "#a5a9ae", "#70757c"] : [g(CAMISAS), e(PANTALONES, 22), e(PIELES, 23), e(PELOS, 24)];
  if (que === "moneda") return [grupo ?? "#ffcb45"];
  if (que === "billete") return [grupo ?? "#a5c795", "#d9472b"];
  if (que === "telefono") return ["#22252b", grupo ?? e(["#1f5fff", "#ff5a3c", "#12a87b", "#8a3ffc", "#ffb000"], 25)];
  if (que === "foco") return [grupo ?? "#2b2f36"];
  if (que === "refrigerador") return [grupo ?? e(["#f4f2ec", "#dfe3e6", "#f4f2ec", "#cfd5d9"], 26)];
  if (que === "arbol") return [gris ? GRIS : e(VERDES, 27)];
  if (que === "casa") return [g(MUROS), gris ? "#7c8188" : e(["#b5552f", "#a8492a", "#c26a3c"], 28), gris ? "#a5a9ae" : e(["#2f6f6a", "#31506b", "#7a3b2c"], 29)];
  if (que === "edificio") return [g(["#efe3cd", "#e9c79a", "#d98f6c", "#c9d3d6", "#e3b6a0"]), "#c9503a"];
  if (que === "lancha") return [g(LANCHAS), grupo ?? "#b98a58"];
  return [g(que === "bus" ? ["#1b2fd6", "#c9251f", "#2f8f6b", "#e8731c", "#ffcb3d"] : AUTOS)];
}

export class Elenco extends Mundo {
  private sitio: Sitio;
  private vestida = -1;
  private hay = new Set<string>();
  color: string;
  /** `escala`: el lienzo, más chico que el video (las pruebas). */
  constructor(lienzo: HTMLCanvasElement, private plan: Plan, letra: Font, escala = 1) {
    super(lienzo, Math.round(plan.ancho * escala), Math.round(plan.alto * escala), LUGARES[plan.doc.lugar].mar);
    this.color = plan.doc.color;
    this.sitio = LUGARES[plan.doc.lugar];
    this.cielo = this.sitio.cielo ?? 1;
    this.sitio.monta(this);
    montaTramoya(this, plan.tarimas(), plan.doc.tomas.some((t) => t.planos.some((p) => p.primer === "maiz")));
    montaPrimeros(this, plan.doc.tomas);
    montaLetreros(this, plan.doc.lugar, plan.letreros());
    montaPersonajes(this);
    montaTaller(this, plan.doc.tomas, this.color);
    montaBarrio(this);
    this.letras(letra, new Set(plan.doc.tomas.flatMap((t) => [...(t.cifra?.texto ?? ""), ...(t.puesta?.filas ?? []).flatMap((f) => [...f.dice, ...f.nombre.toUpperCase()]), ...(t.cambios ?? []).flatMap((c) => [...c.texto]), ...(t.letreros ?? []).flatMap((l) => [...(l.grande ?? ""), ...l.chico])])));
    const raya = (w: number, l: number) => new Pieza().pon(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), { c: "#ffffff", z: 1, r: 0.9 }).junta();
    this.grupo("raya", raya(0.16, 3.2), 1400, { sombra: false, orden: 2 });
    this.grupo("banda", raya(1, 1), 3, { sombra: false, orden: 2 });
  }

  /** La letra de los titulares en bulto: de frente, del color de la cifra; de lado, más oscura. Se apoya en el suelo entera. */
  private letras(letra: Font, cuales: Set<string>) {
    for (const ch of cuales) {
      if (!ch.trim()) continue;
      const formas = letra.generateShapes(ch === "−" ? "-" : ch, EM);
      const g = new THREE.ExtrudeGeometry(formas, { depth: LETRA.hondo, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.014, bevelSegments: 4, curveSegments: 12 });
      g.translate(0, 0, -LETRA.hondo / 2);
      g.computeBoundingBox();
      const baja = g.boundingBox?.min.y ?? 0;
      if (baja < 0) g.translate(0, -baja, 0);
      const s = toCreasedNormals(g, 0.6);
      const [po, no] = [s.attributes.position, s.attributes.normal];
      const caras: [number[], number[]] = [[], []];
      const v = [0, 1, 2].map(() => new THREE.Vector3());
      for (let i = 0; i < po.count; i += 3) {
        v.forEach((q, k) => q.fromBufferAttribute(po, i + k));
        const plana = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
        if (Math.abs(plana.z) > 0.995) for (let k = 0; k < 3; k++) no.setXYZ(i + k, 0, 0, Math.sign(plana.z));
        caras[Math.abs(plana.z) > 0.25 ? 0 : 1].push(i, i + 1, i + 2);
      }
      const p = new Pieza();
      caras.forEach((l, k) => {
        const q = new THREE.BufferGeometry();
        const saca = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => new THREE.Float32BufferAttribute(l.flatMap((i) => [a.getX(i), a.getY(i), a.getZ(i)]), 3);
        q.setAttribute("position", saca(po));
        q.setAttribute("normal", saca(no));
        p.pon(q, k ? { c: "#ffffff", z: 2, r: 0.4, emi: 10.3 } : { c: "#ffffff", z: 1, r: 0.85, emi: 10.85 });
      });
      this.grupo(`letra_${ch}`, p.junta(), 48);
    }
  }

  /** Una cosa más en el cuadro. `i`, su número: de él salen su modelo y sus colores. */
  pon(que: Modelo, i: number, m: THREE.Matrix4, { grupo, pasos, brazos, junta, luz }: { grupo?: string; pasos?: number; brazos?: boolean; junta?: boolean; luz?: boolean } = {}) {
    const vs = MODELOS[que];
    const cual = que === "persona" && pasos !== undefined && brazos !== false ? [0, 1, 0, 1, 2][Math.floor(azar(i, 38) * 5)] : junta ? i % 4 : Math.floor(azar(i, 38) * vs.length);
    const id = `e_${que}${cual}`;
    if (!this.hay.has(id)) {
      const tope = Math.max(0, ...this.plan.doc.tomas.map((t) => t.bloques.reduce((s, b) => s + (b.objeto === (que === "aspas" ? "molino" : que) ? (b.de ?? b.n) : que === "sentada" ? b.n * (b.lleva ?? 0) : 0), 0)));
      this.grupo(id, vs[cual].niveles(), tope + (que === "moneda" || que === "billete" ? 110 : DE_MAS), { sombra: vs[cual].sombra?.() ?? true, clase: que === "persona" ? "gente" : "pieza" });
      this.hay.add(id);
    }
    const g = this.g[id];
    const k = g.cuantos;
    const c = colores(que, i, grupo);
    g.pinta(k, c[0], c[1], c[2], c[3], luz === undefined ? azar(i, 25) : luz ? 2 + azar(i, 25) : -1);
    g.camina(k, pasos ?? 0, pasos === undefined ? 0 : 1, cual < 2 ? 1 : 0);
    g.pon(k, m);
  }

  /** Gira a una vuelta cada cinco segundos, cada uno por su lado. */
  molino(i: number, m: THREE.Matrix4, t: number, grupo?: string) {
    this.pon("molino", i, m, { grupo });
    this.pon("aspas", i, m.clone().multiply(mat(...C.EJE_MOLINO, 0, 1, 0, -t * (1.1 + azar(i, 71) * 0.35) + azar(i, 72) * 6.3)), { grupo });
  }
  private pone(c: Cosa, e: Estado, t: number) {
    const varios = e.toma.bloques.length > 1;
    const grupo = c.gris ? (e.barrio ? "#7f8aa0" : GRIS) : e.barrio ? undefined : varios ? GRUPOS[(e.toma.bloques[c.bloque ?? 0].color ?? c.bloque ?? 0) % GRUPOS.length] : e.toma.bloques[c.bloque ?? 0]?.de ? GRUPOS[0] : undefined;
    const anda = c.anda !== undefined;
    if (flotan(c.que)) {
      const [a, b] = inclina(c.x, c.z, t);
      const [s, k] = [Math.sin(c.ry), Math.cos(c.ry)];
      const v = c.v ?? 0;
      const gorda = c.que === "ferry";
      const mece = gorda ? 0.15 : 1;
      const m = mat(c.x, ola(c.x, c.z, t) * (gorda ? 0.3 : 1) + (gorda ? 0 : 0.05 + v * 0.06), c.z, c.ry, c.s, -(b * k + a * s) * mece - v * 0.05 * mece + Math.sin(t * 1.7 + c.i) * 0.012 * mece, (a * k - b * s) * mece + Math.sin(t * 1.3 + c.i * 2) * 0.03 * mece);
      this.pon(c.que, c.i, m, { grupo });
      this.estelas.push({ x: c.x, z: c.z, ry: c.ry, L: gorda ? X.FERRY.L : 6.6, B: gorda ? X.FERRY.B : 2.35, v: Math.min(1, v), aro: 0.42 });
      const lleva = e.toma.bloques[c.bloque ?? 0]?.lleva ?? 0;
      for (const [q, [x, z, g]] of X.PUESTOS.slice(0, lleva).entries()) this.pon("sentada", c.i * 5 + q + 900, m.clone().multiply(mat(x, q === 4 ? 0.07 : 0.02, z, g + 0.12 * Math.sin(t * 1.4 + c.i + q), 1)));
      return;
    }
    if (c.que === "persona") {
      // Quien espera respira y cambia el peso de un pie al otro.
      const quieta = anda ? 0 : 1;
      const m = mat(c.x, c.y + (anda ? 0.025 * Math.abs(Math.cos((c.anda ?? 0) * Math.PI)) : 0), c.z, c.ry + quieta * Math.sin(t * 0.9 + c.i) * 0.06, [c.s, c.s * (1 + 0.004 * quieta * Math.sin(t * 2.2 + c.i)), c.s], anda ? 0.04 : 0, quieta * Math.sin(t * 0.8 + c.i * 1.7) * 0.014);
      this.pon("persona", c.i, m, { grupo, pasos: c.anda, brazos: false, junta: c.junta });
      return;
    }
    if (c.que === "molino") return this.molino(c.i, mat(c.x, c.y, c.z, c.ry, c.s), t, grupo);
    const salta = ruedan(c.que) && c.v ? Math.sin(t * 9 + c.i) * 0.006 * c.v : 0;
    // Cuando se dice «de tantas», las que cuentan están encendidas y las demás no.
    this.pon(c.que, c.i, mat(c.x, c.y, c.z, c.ry, c.s, -0.02 * (c.v ?? 0) + salta), { grupo, ...(e.toma.bloques[c.bloque ?? 0]?.de ? { luz: !c.gris } : {}) });
  }

  private numera(e: Estado, t: number) {
    const { color } = this.plan.doc;
    const lado = `#${new THREE.Color(color).multiplyScalar(0.2).lerp(new THREE.Color("#1b2fd6"), 0.45).getHexString()}`;
    const q = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 });
    const viva = `#${new THREE.Color().setHSL(q.h, 1, q.l * 0.86).getHexString()}`;
    for (const l of e.letras) {
      const g = this.g[`letra_${l.c}`];
      // En un mapa, la sombra de una cifra caería sobre el nombre de su país.
      g.muda = e.toma.forma === "relieve";
      if (l.tinta) {
        const tintas = TINTAS(this.plan.doc.lugar, color);
        g.pinta(g.cuantos, tintas[l.tinta], tintas[l.tinta]);
        g.pon(g.cuantos, mat(l.x, l.y, l.z, l.ry, [l.k, l.k, l.k * (l.hondo ?? 1)], l.rx));
        continue;
      }
      if (l.color) {
        g.pinta(g.cuantos, l.color, `#${new THREE.Color(l.color).multiplyScalar(0.28).lerp(new THREE.Color("#101a33"), 0.5).getHexString()}`);
        g.pon(g.cuantos, mat(l.x, l.y, l.z, l.ry, [l.k, l.k, l.k * (l.hondo ?? 1)], l.rx));
        continue;
      }
      let m = mat(l.x, l.y, l.z, l.ry, l.k, l.rx);
      if (this.sitio.mar) {
        // Flota como una boya, con el pie en el agua.
        const [ix] = inclina(l.x, l.z, t);
        m = mat(l.x, l.y + ola(l.x, l.z, t) * 0.7 - l.k * 0.05, l.z, l.ry, l.k, l.rx - 0.02, -ix * 0.35 + Math.sin(t * 1.1 + l.x) * 0.005);
        const w = 0.66 * l.k;
        this.estelas.push({ x: l.x + (Math.cos(l.ry) * w) / 2, z: l.z - (Math.sin(l.ry) * w) / 2, ry: l.ry + Math.PI / 2, L: w, B: LETRA.hondo * l.k * 1.4, v: 0, aro: 0.6 });
      }
      // Sobre una tarima el sol no le da de frente: más viva, para que no se lave.
      g.pinta(g.cuantos, e.tarima ? viva : color, lado);
      g.pon(g.cuantos, m);
    }
  }

  /** Ningún auto pasa por delante de quien reacciona a la cifra. */
  private abrePaso(e: Estado) {
    if (!e.toma.gesto || !e.gente.length) return;
    const lejos = Math.max(...e.gente.map((q) => proyecta(e.cam, [q.x, 1, q.z], 1).lejos)) + 3;
    for (const [k, g] of Object.entries(this.g)) if (/^e_(auto|bus|camion)/.test(k)) for (let i = 0; i < g.cuantos; i++) {
      const M = g.matrices.subarray(i * 16, i * 16 + 16);
      if (proyecta(e.cam, [M[12], 1, M[14]], 1).lejos < lejos) M.fill(0);
    }
  }

  private pisa(e: Estado) {
    const { raya, banda } = this.g;
    for (const s of e.suelo) if (s.tipo === "asfalto") {
      const medio = (s.carriles * s.dx) / 2;
      for (let c = 0; c <= s.carriles; c++) {
        const orilla = c === 0 || c === s.carriles;
        for (let z = s.z0; z < s.z1 && raya.cuantos < raya.max; z += orilla ? 9.6 : 9) { raya.pinta(raya.cuantos, orilla ? "#f2c230" : "#f4f2ea"); raya.pon(raya.cuantos, mat(s.x - medio + c * s.dx, 0.1, z, 0, [1, 1, orilla ? 3 : 1])); }
      }
    }
    e.bandas.forEach((b, i) => {
      banda.pinta(i, `#${new THREE.Color(GRUPOS[b.color % GRUPOS.length]).lerp(new THREE.Color("#6f6a60"), 0.55).getHexString()}`);
      banda.pon(i, mat(b.x, 0.2, (b.z0 + b.z1) / 2, 0, [b.w, 1, Math.abs(b.z1 - b.z0)]));
    });
  }

  pinta(f: number, fps: number): Estado {
    const e = this.plan.en(f);
    const t = (e.toma.velo ? e.toma.f0 : f) / fps + 3;
    const cuenta = new Set(e.toma.bloques.map((b) => b.objeto));
    if (e.k !== this.vestida) {
      this.vestida = e.k;
      // El mapa está en medio del mar: sin lomas en el horizonte.
      if (this.g.tierra) { if (e.toma.forma === "relieve") this.g.tierra.vacia(); else this.g.tierra.pon(0, mat(0, 0, 0)); }
      this.sitio.viste?.(this, this.plan.claro(e.k), e, cuenta);
    }
    for (const [k, g] of Object.entries(this.g)) if (/^(e_|letra_|raya|banda)/.test(k)) g.vacia();
    this.estelas = [];
    this.pisa(e);
    for (const c of e.cosas) this.pone(c, e, t);
    const { gigante } = e.toma;
    const luce = !!gigante && f >= gigante.prende && !(f >= (gigante.apaga ?? Infinity));

    if (e.plano.vista === "humo" && gigante) { /* en su sitio va la planta */ }
    else if (gigante?.objeto === "molino") this.molino(7700, mat(0, 0.1, 0, GIRA, TALLA("molino")), t);
    else if (gigante) this.pon(gigante.objeto, 7700, mat(0, 0.1, 0, gigante.objeto === "foco" ? 0 : GIRA, TALLA(gigante.objeto)), gigante.objeto === "foco" ? { luz: luce } : {});
    if (gigante?.objeto === "foco" && luce && e.plano.vista !== "humo") { const k = TALLA("foco"); brilla(this, e, [0, 1.45 * k, 0], 2.1 * k, "#ffb13d", 0.34 * Math.min(1, (f - gigante.prende + 2) / 6)); }
    this.numera(e, t);
    this.sitio.mueve(this, e, t, cuenta);
    ponTramoya(this, e, t);
    this.abrePaso(e);
    ponPrimero(this, e, this.plan.doc.lugar, t);
    ponFrente(this, e, this.plan.doc.lugar, t);
    ponTaller(this, e, t);
    if (gigante && e.plano.vista === "humo") ponPlanta(this, e, t, f - e.plano.f0);
    ponBarrio(this, e, t);
    for (const q of e.gente) { ponPersonaje(this, q, t); if (q.gesto === "prende") ponInterruptor(this, q, t); }
    ponLetrero(this, e, this.plan.doc.lugar);
    // Un video que cuenta molinos los tiene también en sus lomas.
    if (this.plan.doc.lugar === "campo" && !cuenta.has("molino") && this.plan.doc.tomas.some((q) => q.bloques.some((b) => b.objeto === "molino")))
      LOMAS.forEach(([x, z, k], i) => { this.molino(7000 + i, mat(x, lomas(x, z) - 0.4, z, azar(i, 73) * 0.3, k), t); });
    this.dibuja(e, t);
    return e;
  }
}
