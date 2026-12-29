import React from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { V3 } from "./base";
import { ANCHO_CADERA, Aspecto, CAB, CADERA_FLACO, CADERA_GORDO, CUE, GestoCara, R_PANTALON, capasCabeza, enLuz, enSombra, materialCabeza, materialCuerpo, materialLinea, materialTono, pantalonDe, pielDe, texCara, texCuerpo, zapatosDe } from "./dibujoPersonaje";

/**
 * Estudio Stickman · el personaje (v4, 29 dic 2026).
 * Un DIBUJO metido en un mundo 3D: la cabeza, la cara y la ropa están dibujadas a mano (dibujoPersonaje.ts) y se
 * pegan como un recorte de cartulina que siempre mira a la cámara. Los brazos, las piernas, las manos y los zapatos
 * son delgados pero con bulto: la manga, el pantalón y la piel en dos tonos, con la misma línea de tinta alrededor.
 * Por dentro lleva un cuerpo 3D invisible: da la sombra en el suelo y es lo que mira el revisor para los choques.
 * Al girar, la cara se desliza hacia el lado al que mira; de perfil y de espaldas la cabeza tiene su propio dibujo.
 *
 * Coordenadas del personaje: pies en y = 0, mira hacia +z. Las manos se pueden dirigir a un punto (IK de dos huesos)
 * para que agarren de verdad la fregona, el trapo o lo que sea: entonces se cierran.
 */

export type Cara = GestoCara;

/** Cómo es cada personaje. Para uno nuevo, añade una línea (colores en "#rrggbb"); todo lo que se puede elegir está en
 *  `Aspecto` (dibujoPersonaje.ts): prenda, manga, pantalon, zapatos, piel, cabeza, pelo, gorro, gafas, barba, bigote,
 *  labios, edad, corbata, cuello, delantal y complexion.
 *  `animal: { especie: perro | gato, pelaje?, collar? }` → ese `tipo` se usa con <Animal> (animal.tsx), no con <Stickman>. */
export const ASPECTO = {
  soldado: { ropa: "#6b7a45", prenda: "chaqueta", pantalon: "#55623a", zapatos: "#2a211b", piel: "dorada", cabeza: "cuadrada", gorro: { color: "#55623a", forma: "militar" }, pelo: { color: "#3a2a20", forma: "corto" } },
  ingeniero: { ropa: "#eef1f4", prenda: "bata", pantalon: "#46536b", piel: "clara", cabeza: "ovalada", pelo: { color: "#6b4a32", forma: "corto" }, gafas: "#23262e", corbata: "#2f5f9e" },
  mujer: { ropa: "#cf4a3c", prenda: "vestido", zapatos: "#7a2a26", piel: "clara", cabeza: "redonda", pelo: { color: "#4a2c1e", forma: "mono" }, labios: "#c4534f", delantal: "#fbf3df" },
  vdlt: { ropa: "#2b2b30", prenda: "camiseta", manga: "corta", pantalon: "#3a4660", piel: "clara", gorro: { color: "#26262b", forma: "gorra" }, gafas: "#ff8a1f", pelo: { color: "#3a2a20", forma: "corto" }, barba: "#3a2a20" },
  maestra: { ropa: "#2f6296", prenda: "vestido", cuello: "#fbf6ea", zapatos: "#23405f", piel: "trigo", cabeza: "ovalada", pelo: { color: "#4a2a1c", forma: "melena" }, labios: "#b34f48", gafas: "#2a2326" },
  alumno: { ropa: "#dd7236", prenda: "jersey", pantalon: "#3f5a86", zapatos: "#e9e4d8", piel: "dorada", cabeza: "redonda", pelo: { color: "#4a2f1e", forma: "flequillo" } },
  artesano: { ropa: "#b5673a", prenda: "camisa", delantal: "#5d6b52", pantalon: "#4a4238", piel: "trigo", gorro: { color: "#39424d", forma: "boina" }, pelo: { color: "#4a3a2e", forma: "corto" }, barba: "#4a3a2e" },
  gordo: { ropa: "#cf4f3f", prenda: "jersey", pantalon: "#3d4a63", piel: "rosada", cabeza: "cuadrada", pelo: { color: "#8a5a34", forma: "corto" }, complexion: "gordo" },
  flaco: { ropa: "#4a86c2", prenda: "camisa", pantalon: "#5a4a3a", piel: "clara", cabeza: "ovalada", pelo: { color: "#2e2320", forma: "punta" }, complexion: "flaco" },
  abuela: { ropa: "#8a5a94", prenda: "vestido", cuello: "#f1e6d2", piel: "rosada", cabeza: "redonda", edad: "mayor", pelo: { color: "#d6d0c6", forma: "mono" }, labios: "#b5605e", gafas: "#6a5348", complexion: "flaco" },
  abuelo: { ropa: "#5f7a52", prenda: "jersey", pantalon: "#6b5a48", piel: "clara", cabeza: "ovalada", edad: "mayor", pelo: { color: "#dcd8d0", forma: "calvo" }, bigote: "#dcd8d0", gafas: "#4a4038" },
  nino: { ropa: "#eaa92f", prenda: "camiseta", manga: "corta", pantalon: "#3f6fa3", zapatos: "#c9423a", piel: "trigo", cabeza: "redonda", pelo: { color: "#33241c", forma: "punta" }, complexion: "flaco" },
  nina: { ropa: "#e0607a", prenda: "vestido", cuello: "#fff3e0", zapatos: "#7a3550", piel: "dorada", cabeza: "redonda", pelo: { color: "#5a3322", forma: "coleta" }, complexion: "flaco" },
  lustil: { ropa: "#34466e", prenda: "chaqueta", pantalon: "#2b3856", zapatos: "#2a1f1a", corbata: "#a23a34", piel: "rosada", cabeza: "ovalada", pelo: { color: "#3a2820", forma: "corto" }, bigote: "#3a2820", complexion: "flaco" },
  chatarrero: { ropa: "#8a6a3e", prenda: "camisa", pantalon: "#4a4a44", piel: "trigo", cabeza: "cuadrada", pelo: { color: "#4a3a2e", forma: "calvo" }, barba: "#4a3a2e", complexion: "gordo" },
  perro: { ropa: "#b8432f", prenda: "camisa", animal: { especie: "perro", pelaje: "canela", collar: "#b8432f" } },
  gato: { ropa: "#4a6a8a", prenda: "camisa", animal: { especie: "gato", pelaje: "gris" } },
  vigilante: { ropa: "#2f4066", prenda: "chaqueta", pantalon: "#263350", zapatos: "#221c1a", piel: "canela", cabeza: "cuadrada", gorro: { color: "#26365a", forma: "militar" }, pelo: { color: "#2a1d17", forma: "corto" }, bigote: "#2a1d17" },
  policia: { ropa: "#5f86bd", prenda: "camisa", pantalon: "#26365a", zapatos: "#221c1a", piel: "dorada", gorro: { color: "#26365a", forma: "militar" }, corbata: "#26365a", pelo: { color: "#3a2820", forma: "corto" } },
  vendedor: { ropa: "#e3c98e", prenda: "camisa", delantal: "#3f7a5a", pantalon: "#5a4634", piel: "trigo", cabeza: "redonda", gafas: "#2a2326", pelo: { color: "#33241c", forma: "corto" }, barba: "#33241c", complexion: "gordo" },
  doctora: { ropa: "#eef1f4", prenda: "bata", pantalon: "#3f7d86", zapatos: "#e6e2da", piel: "canela", cabeza: "ovalada", pelo: { color: "#241814", forma: "coleta" }, labios: "#a8443f" },
  empresaria: { ropa: "#8a3350", prenda: "chaqueta", pantalon: "#5e2338", zapatos: "#2a1c22", corbata: "#d9b04a", piel: "clara", cabeza: "ovalada", pelo: { color: "#c98a3c", forma: "melena" }, labios: "#c23f45" },
  joven: { ropa: "#3f8f7f", prenda: "sudadera", pantalon: "#3a4356", zapatos: "#ece7db", piel: "morena", cabeza: "ovalada", pelo: { color: "#211612", forma: "rizado" } },
  obrero: { ropa: "#d98a2b", prenda: "chaqueta", pantalon: "#46536b", zapatos: "#5a3f28", piel: "canela", cabeza: "cuadrada", gorro: { color: "#f0b92d", forma: "casco" }, pelo: { color: "#2a1d17", forma: "corto" }, barba: "#2a1d17" },
  campesino: { ropa: "#c25a3c", prenda: "camisa", pantalon: "#46628c", zapatos: "#5a3f28", piel: "canela", gorro: { color: "#dcb668", forma: "sombrero" }, pelo: { color: "#3a2a20", forma: "corto" }, bigote: "#3a2a20" },
  rey: { ropa: "#a8323f", prenda: "bata", corbata: "#e0b64a", pantalon: "#5a2a4a", zapatos: "#4a2a1e", piel: "rosada", cabeza: "redonda", gorro: { color: "#edbd3e", forma: "corona" }, pelo: { color: "#9a5a2c", forma: "flequillo" }, barba: "#9a5a2c", complexion: "gordo" },
} satisfies Record<string, Aspecto>;
export type Tipo = keyof typeof ASPECTO;
export type Brazo = { a: number; r?: number; c?: number }; // a = adelante, r = abierto, c = codo
export type Dedos = "sueltos" | "cerrados" | "senala" | "abiertos";
export type Pierna = { a: number; k?: number }; // a = cadera hacia delante, k = rodilla
export type Pose = {
  pos: V3;
  giro: number;
  inclina?: number;
  tumba?: number; // pitch del cuerpo ENTERO sobre la cadera (acostarse, nadar, plancha); inclina solo mueve el torso
  rodar?: number; // giro del cuerpo sobre su propio eje (pies→cabeza): de pie es un twist extra; con tumba, echa de lado
  altura?: number; // altura de cadera forzada (si no, apoya los pies en el suelo)
  cabeza?: { giro?: number; cabeceo?: number; ladeo?: number };
  manoI?: V3 | null; // objetivo de la mano izquierda, en coordenadas del personaje
  manoD?: V3 | null;
  /** cómo están los dedos; sin declarar, cerrados si la mano va a un punto y sueltos si no */
  dedosI?: Dedos;
  dedosD?: Dedos;
  brazoI?: Brazo;
  brazoD?: Brazo;
  piernaI?: Pierna;
  piernaD?: Pierna;
  cara?: Cara;
  escala?: number;
};

// medidas (unidades del mundo; el personaje mide unos 2,2)
const L_PIERNA = 0.44;
const L_BRAZO = 0.34;
const R_CABEZA = 0.36;
const R_PALO = 0.032; // el hueso: lo que mira el revisor. Por fuera, la tela lo engorda (R_MANGA, R_PANTALON)
const R_MANGA = 0.046;
const R_BRAZO = 0.034;
const R_PIERNA = 0.036;
const HOMBRO_Y = 0.46;
const CUELLO_Y = 0.6;
const CABEZA_Y = CUELLO_Y + R_CABEZA * 0.92;
const ANCHO_HOMBRO = 0.2;

/** medidas que cambian con la complexión: separación de hombros y caderas, y la huella del cuerpo invisible
 *  (el revisor la usa para los choques: debe cubrir lo que el dibujo muestra) */
const complexDe = (a: Aspecto) =>
  a.complexion === "gordo"
    ? { hombro: 1.35, cadera: CADERA_GORDO, fantasma: [2.0, 1, 1.45] as [number, number, number] }
    : a.complexion === "flaco"
      ? { hombro: 0.85, cadera: CADERA_FLACO, fantasma: [0.75, 1, 0.8] as [number, number, number] }
      : { hombro: 1, cadera: 1, fantasma: [1, 1, 1] as [number, number, number] };

/** altura de la cadera: apoya el pie (o la rodilla) más bajo en el suelo */
export const caderaDe = (pose: Pose) => {
  const pI = pose.piernaI ?? { a: 0, k: 0 };
  const pD = pose.piernaD ?? { a: 0, k: 0 };
  const baja = (p: Pierna) => Math.max(L_PIERNA * Math.cos(p.a), L_PIERNA * Math.cos(p.a) + L_PIERNA * Math.cos(p.a - (p.k ?? 0)));
  return pose.altura ?? Math.max(baja(pI), baja(pD)) + 0.06;
};
/** centro de la cabeza en coordenadas de la sala (para que la cámara encuadre sola) */
export const cabezaDe = (pose: Pose): V3 => {
  const e = pose.escala ?? 1;
  const cY = caderaDe(pose);
  // cabeza en coordenadas del personaje (pies y = 0), con el torso inclinado; luego rodar (eje largo)
  // y tumba (pitch sobre la cadera), en el mismo orden que los grupos del componente
  const h = new THREE.Vector3(0, cY + CABEZA_Y * Math.cos(pose.inclina ?? 0), CABEZA_Y * Math.sin(pose.inclina ?? 0));
  if (pose.rodar) h.applyAxisAngle(ARRIBA, pose.rodar);
  if (pose.tumba) {
    const piv = new THREE.Vector3(0, cY, 0);
    h.sub(piv).applyAxisAngle(new THREE.Vector3(1, 0, 0), pose.tumba).add(piv);
  }
  const local = h.multiplyScalar(e).applyAxisAngle(ARRIBA, pose.giro);
  return [pose.pos[0] + local.x, pose.pos[1] + local.y, pose.pos[2] + local.z];
};
export const RADIO_CABEZA = R_CABEZA;
/** respiración: nadie se queda congelado (balanceo, cabeza y parpadeo según la semilla) */
export const vivo = (pose: Pose, t: number, semilla = 0): Pose => {
  const s = semilla * 1.7;
  const cab = pose.cabeza ?? {};
  const parpa = (t * 0.37 + semilla * 0.21) % 1 < 0.035;
  return {
    ...pose,
    inclina: (pose.inclina ?? 0) + 0.018 * Math.sin(t * 1.9 + s),
    cabeza: { ...cab, ladeo: (cab.ladeo ?? 0) + 0.05 * Math.sin(t * 0.8 + s), giro: (cab.giro ?? 0) + 0.04 * Math.sin(t * 0.6 + s * 2), cabeceo: (cab.cabeceo ?? 0) + 0.025 * Math.sin(t * 2.3 + s) },
    cara: parpa && (pose.cara ?? "normal") === "normal" ? "parpadeo" : pose.cara,
  };
};

/* ───────────── materiales y formas (una vez) ───────────── */

let mats: ReturnType<typeof crearMats> | null = null;
const crearMats = () => {
  // el cuerpo 3D invisible: no se ve ni tapa nada, pero da sombra y el revisor lo usa para los choques
  const fantasma = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  fantasma.allowOverride = false;
  return { linea: materialLinea(), tinta: materialTono("#1e1410"), fantasma, tonos: new Map<string, THREE.ShaderMaterial>() };
};
export const M = () => (mats ??= crearMats());
/** el material de un color: uno para todos los que lo llevan */
const tono = (color: string) => {
  const { tonos } = M();
  if (!tonos.has(color)) tonos.set(color, materialTono(color));
  return tonos.get(color)!;
};

/** junta piezas ya colocadas en una sola malla */
const junta = (...g: THREE.BufferGeometry[]) => mergeGeometries(g.map((x) => x.toNonIndexed()));
const capsula = (r: number, largo: number, [x, y, z]: V3, [rx, ry, rz]: V3 = [0, 0, 0], [sx, sy, sz]: V3 = [1, 1, 1]) =>
  new THREE.CapsuleGeometry(r, largo, 5, 12).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
/** la mano derecha, colgando: los dedos hacia +y (siguen al antebrazo), el pulgar hacia +x y la palma hacia −z */
const PALMA = () => capsula(0.03, 0.022, [0, 0.026, 0], [0, 0, 0], [1.22, 1, 0.82]);
const MANOS: Record<Dedos, () => THREE.BufferGeometry> = {
  sueltos: () => junta(PALMA(), capsula(0.0135, 0.04, [-0.025, 0.078, -0.004], [-0.25, 0, 0.1]), capsula(0.0145, 0.05, [0.001, 0.086, -0.004], [-0.2, 0, 0]), capsula(0.0135, 0.042, [0.026, 0.079, -0.003], [-0.12, 0, -0.12]), capsula(0.0135, 0.028, [0.048, 0.036, -0.012], [-0.2, 0, -0.55])),
  cerrados: () => junta(capsula(0.035, 0.02, [0, 0.034, 0], [0, 0, 0], [1.25, 1, 1.05]), capsula(0.0165, 0.05, [0, 0.062, -0.02], [0, 0, 1.5708]), capsula(0.0145, 0.03, [0.036, 0.036, -0.026], [0, 0, 0.75])),
  senala: () => junta(capsula(0.034, 0.018, [0, 0.032, 0], [0, 0, 0], [1.2, 1, 1]), capsula(0.0145, 0.075, [0.022, 0.092, 0]), capsula(0.0155, 0.022, [-0.014, 0.06, -0.014], [0, 0, 1.5708]), capsula(0.0135, 0.026, [0.046, 0.034, -0.014], [0, 0, -0.35])),
  abiertos: () => junta(PALMA(), capsula(0.0135, 0.042, [-0.034, 0.078, 0], [0, 0, 0.38]), capsula(0.0145, 0.052, [-0.006, 0.09, 0], [0, 0, 0.06]), capsula(0.0135, 0.046, [0.024, 0.084, 0], [0, 0, -0.26]), capsula(0.0135, 0.034, [0.056, 0.038, 0], [0, 0, -0.95])),
};
const geoMano = new Map<string, THREE.BufferGeometry>();
const manoDe = (d: Dedos, lado: number) => {
  const k = `${d}${lado}`;
  if (!geoMano.has(k)) {
    const g = MANOS[d]();
    // la izquierda es la misma en el espejo: se dan la vuelta sus triángulos para que sigan mirando hacia fuera
    if (lado > 0) {
      g.scale(-1, 1, 1);
      for (const a of Object.values(g.attributes)) { const v = (a as THREE.BufferAttribute).array, n = a.itemSize; for (let i = 0; i < v.length; i += 3 * n) for (let j = 0; j < n; j++) { const t = v[i + n + j]; v[i + n + j] = v[i + 2 * n + j]; v[i + 2 * n + j] = t; } }
    }
    geoMano.set(k, g);
  }
  return geoMano.get(k)!;
};

const GEO = {
  palo: new THREE.CylinderGeometry(R_PALO, R_PALO, 1, 10),
  /** un tramo de brazo o de pierna de radio 1 y alto 1, sin tapas: las cierran las puntas redondas */
  tramo: new THREE.CylinderGeometry(1, 1, 1, 16, 1, true),
  /** el borde de una manga o de un bajo: un aro de tinta */
  aro: new THREE.TorusGeometry(1, 0.16, 8, 20).rotateX(Math.PI / 2),
  bola: new THREE.SphereGeometry(1, 16, 12),
  mano: new THREE.SphereGeometry(0.042, 14, 10),
  pie: new THREE.CapsuleGeometry(0.05, 0.09, 4, 10),
  // el zapato mira hacia +y y pisa hacia +z: el cuero (la punta redonda y el talón) y la suela
  zapato: junta(capsula(0.045, 0.075, [0, 0.045, 0.004], [0, 0, 0], [1.08, 1, 0.86]), capsula(0.043, 0.03, [0, -0.02, -0.016], [1.5708, 0, 0], [1, 1, 1])),
  suela: capsula(0.05, 0.115, [0, 0.026, 0.028], [0, 0, 0], [1.02, 1, 0.26]),
  cabeza: new THREE.SphereGeometry(R_CABEZA, 24, 16),
  cuerpo: new THREE.CapsuleGeometry(0.16, 0.26, 6, 14),
  falda: new THREE.CylinderGeometry(0.15, 0.31, 0.6, 16),
  // los recortes de cartulina (en metros; el dibujo mide lo mismo que el cuerpo invisible)
  cartonCabeza: new THREE.PlaneGeometry((CAB.lado / CAB.R) * R_CABEZA, (CAB.lado / CAB.R) * R_CABEZA).translate(0, ((CAB.cy - CAB.lado / 2) / CAB.R) * R_CABEZA, 0),
  cartonCuerpo: new THREE.PlaneGeometry(CUE.w / CUE.P, CUE.h / CUE.P).translate(0, CUE.yArriba - CUE.h / CUE.P / 2, 0),
};

/* ───────────── el recorte de cartulina mira a la cámara ───────────── */

/** cuánto se adelantan (hacia la cámara) la ropa y la cabeza dibujadas: fija el orden de las capas */
const ADELANTE_ROPA = 0.32;
const ADELANTE_CABEZA = 0.36;

/* ───────────── brazos que se adelantan ───────────── */
/** Un brazo con la mano POR DELANTE del cuerpo (fregar, escribir, coger algo) se dibuja por delante de la ropa,
 *  si el personaje mira hacia la cámara. Se acerca a la cámara por la línea de mirada (escala centrada en la
 *  cámara), así que en la imagen no se mueve: solo cambia qué tapa a qué. Va entre la ropa y la cabeza. */
const ADELANTE_BRAZO = 0.34;
/** la mano de un brazo, y de qué lado es (−1, +1) */
type Mano = THREE.Vector3 & { lado?: number };
const _bp = new THREE.Vector3(), _bf = new THREE.Vector3(), _bm = new THREE.Matrix4(), _bs = new THREE.Matrix4();
const suave = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
function adelantaBrazo(this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) {
  const brazo = this.parent!; // el grupo del brazo: mismo espacio que el torso
  this.matrixWorld.multiplyMatrices(brazo.matrixWorld, this.matrix); // siempre desde cero (se llama varias veces por fotograma)
  const mano = this.userData.mano as Mano | undefined;
  if (!mano) return;
  const s = _bf.setFromMatrixColumn(brazo.matrixWorld, 0).length();
  // cuánto mira el torso a la cámara (1 de frente, 0 de perfil, <0 de espaldas)
  _bp.set(0, 0.26, 0).applyMatrix4(brazo.matrixWorld);
  _cam.setFromMatrixPosition(cam.matrixWorld);
  const haciaCam = _cam.clone().sub(_bp);
  const dist = haciaCam.length();
  const mira = _bf.setFromMatrixColumn(brazo.matrixWorld, 2).normalize().dot(haciaCam.normalize());
  // mano por delante del pecho (en metros del personaje) y torso de cara a la cámara
  // …o de lado: el brazo de acá va entero por delante
  const costado = _bf.setFromMatrixColumn(brazo.matrixWorld, 0).normalize().dot(haciaCam) * Math.sign(this.userData.lado ?? 0);
  const w = Math.max(suave(0.08, 0.18, mano.z) * suave(0.05, 0.35, mira), suave(0.35, 0.6, costado));
  if (w <= 0) return;
  const f = Math.max(0.5, (dist - w * ADELANTE_BRAZO * s) / dist);
  _bm.makeTranslation(-_cam.x, -_cam.y, -_cam.z);
  _bs.makeScale(f, f, f).multiply(_bm);
  _bm.makeTranslation(_cam.x, _cam.y, _cam.z).multiply(_bs);
  this.matrixWorld.premultiply(_bm);
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _cam = new THREE.Vector3();
const _w = new THREE.Vector3(), _d2 = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _m4b = new THREE.Matrix4(), _e = new THREE.Euler();

/** el coseno desde el que alguien se ve de perfil: más de 62° de giro respecto a la cámara */
const PERFIL = 0.47;
/** cabeza: mira de frente a la cámara y se ladea con la cabeza; la cara se va hacia donde mira */
const orientaCabeza = (o: THREE.Object3D, cam: THREE.Camera, u: Record<string, THREE.IUniform>, capas: ReturnType<typeof capasCabeza>) => {
  const m = o.parent!.matrixWorld;
  const pos = _a.setFromMatrixPosition(m);
  const s = _b.setFromMatrixColumn(m, 0).length();
  const arriba = _c.setFromMatrixColumn(m, 1).normalize();
  const delante = _d.setFromMatrixColumn(m, 2).normalize();
  // tumbado (pose.tumba): la cabeza se tumba CON el cuerpo — su normal es la del cuerpo (delante)
  // mezclada con la cámara para que la cara se lea, y su "arriba" es el del cuerpo, no el de la cámara
  const tumbado = Math.abs(arriba.y) < 0.4;
  // el cráneo 3D (hermano del plano, detrás del dibujo) solo se ve tumbado: de pie el plano ya
  // mira a cámara y no hace falta; tumbado, sin él la cabeza es una hoja vista de canto
  const craneo = o.parent!.children.find((c) => c.userData.craneo) as THREE.Mesh | undefined;
  if (craneo) craneo.visible = tumbado;
  _cam.setFromMatrixPosition(cam.matrixWorld);
  _z.copy(_cam).sub(pos).normalize();
  let caraOV = true;
  if (tumbado) {
    // marco del CUERPO (el del torso, sin la rotación propia de la cabeza): dice si el frente es
    // vertical (espaldas/vientre) o horizontal (de lado), y si el pecho mira a cámara (cara o nuca)
    const cuerpo = o.parent!.parent;
    const bm = cuerpo ? cuerpo.matrixWorld : m;
    _d2.setFromMatrixColumn(bm, 2).normalize();
    _w.setFromMatrixColumn(bm, 1).normalize();
    caraOV = _d2.dot(_z) > 0.02;
    const vertical = Math.abs(_d2.y) >= 0.5;
    if (!vertical) {
      // de lado: la cara mira justo al frente horizontal del cuerpo (±x según el costado)
      _z.copy(_d2);
      _z.y = 0;
      _z.normalize();
    } else {
      // espaldas/vientre: la cara mira arriba/abajo CON el cuerpo (su frente es vertical);
      // un poco de cámara para que la expresión se lea sin que quede de canto
      _z.multiplyScalar(0.3).addScaledVector(_d2, 0.7).normalize();
    }
    // el "arriba" de la cara es el del cuerpo (su eje largo): la coronilla queda del lado de la cabeza
    _y.copy(_w).addScaledVector(_z, -_w.dot(_z));
    if (_y.lengthSq() < 1e-4) _y.set(0, 0, -1).addScaledVector(_z, -_z.z);
    _y.normalize();
    _x.crossVectors(_y, _z).normalize();
    if (vertical) {
      // la cabeza puede girarse un poco (pose.cabeza) sin despegarse del cuerpo: su rotación propia
      // se aplica encima de la base del cuerpo (B·R), como en la almohada
      const pr = o.parent!.rotation;
      if (Math.abs(pr.x) + Math.abs(pr.y) + Math.abs(pr.z) > 1e-4) {
        _m4.makeBasis(_x, _y, _z).multiply(_m4b.makeRotationFromEuler(_e.set(pr.x, pr.y, pr.z, "YXZ")));
        _x.setFromMatrixColumn(_m4, 0);
        _y.setFromMatrixColumn(_m4, 1);
        _z.setFromMatrixColumn(_m4, 2);
      }
    }
  } else {
    _y.setFromMatrixColumn(cam.matrixWorld, 1);
    _x.crossVectors(_y, _z).normalize();
    _y.crossVectors(_z, _x);
    const ux = arriba.dot(_x), uy = arriba.dot(_y);
    if (ux * ux + uy * uy > 0.05) {
      _y.multiplyScalar(uy).addScaledVector(_x, ux).normalize();
      _x.crossVectors(_y, _z).normalize();
    }
  }
  const fx = delante.dot(_x), fy = delante.dot(_y), fz = delante.dot(_z);
  // tumbado: cara solo si el pecho del cuerpo mira hacia la cámara (espaldas → cara, vientre o la
  // espalda del cuerpo → nuca). De pie, cambia de dibujo en el mismo ángulo que el cuerpo (orientaCuerpo)
  const largo = Math.hypot(fx, fz) || 1, frente = tumbado ? caraOV : fz / largo > -PERFIL;
  // de perfil (más de 62°), su propio dibujo: la cara va al borde y solo se ve su mitad de acá
  const lado = tumbado || !frente || Math.abs(fz) / largo >= PERFIL ? 0 : Math.sign(fx);
  u.off.value.set(tumbado ? 0 : lado ? lado * 0.86 : fx * 0.52, tumbado ? 0 : fy * 0.42);
  u.sx.value = tumbado ? 0.95 : lado ? 0.8 : 0.72 + 0.28 * Math.max(0, fz);
  u.frente.value = frente ? 1 : 0;
  u.perfil.value = lado;
  if (tumbado) u.gira.value.set(0, frente ? 1 : -1);
  else u.gira.value.set(fx / largo, fz / largo);
  const v = capas[lado ? "perfil" : frente ? "frente" : "espalda"];
  u.tFondo.value = v.fondo;
  u.tPiel.value = v.piel;
  u.tEncima.value = v.encima;
  // ORDEN DEL DIBUJO: palos detrás, ropa encima y cabeza encima de todo. Por eso la cabeza se adelanta
  // (más que la ropa) y se encoge lo mismo para que no parezca más grande.
  const dist = _cam.distanceTo(pos), adelante = ADELANTE_CABEZA * s, k = s * Math.max(0.5, (dist - adelante) / dist);
  // el adelanto es solo para el orden de capas: siempre hacia la cámara, no hacia la normal de la cara
  // (tumbado la cara puede mirar arriba o de lado y el dibujo quedaría flotando separado del cuello)
  _d2.copy(_cam).sub(pos).normalize();
  o.matrixWorld.makeBasis(_x, _y, _z).scale(_b.set(k, k, k)).setPosition(pos.addScaledVector(_d2, adelante));
};
/** cuerpo: gira solo alrededor de su eje (como un cartón de pie) y se estrecha de perfil */
const orientaCuerpo = (o: THREE.Object3D, cam: THREE.Camera, u: Record<string, THREE.IUniform>, vistas: Record<"frente" | "perfil" | "espalda", THREE.Texture>) => {
  const m = o.parent!.matrixWorld;
  const pos = _a.setFromMatrixPosition(m);
  const s = _b.setFromMatrixColumn(m, 0).length();
  const arriba = _y.setFromMatrixColumn(m, 1).normalize();
  const delante = _d.setFromMatrixColumn(m, 2).normalize();
  _z.setFromMatrixPosition(cam.matrixWorld).sub(pos);
  _z.addScaledVector(arriba, -_z.dot(arriba));
  if (_z.lengthSq() < 1e-6) _z.copy(delante);
  _z.normalize();
  _x.crossVectors(arriba, _z).normalize();
  const c = delante.dot(_z);
  // de perfil (más de 62°), su propio dibujo, volteado hacia donde mira
  const perfil = Math.abs(c) < PERFIL;
  u.mapa.value = vistas[perfil ? "perfil" : c < 0 ? "espalda" : "frente"];
  const ancho = perfil ? Math.sign(delante.dot(_x)) || 1 : 0.7 + 0.3 * Math.abs(c);
  // la ropa va por delante de los palos del cuerpo (cuello, hombros, el brazo del lado de la cámara):
  // así brazos y piernas salen de las mangas y de la falda. Solo una mano que se adelanta mucho pasa por delante.
  const adelante = ADELANTE_ROPA * s;
  // se adelanta por la línea que va a la cámara: así no se mueve en la imagen, solo queda por delante
  _cam.setFromMatrixPosition(cam.matrixWorld).sub(pos);
  const dist = _cam.length(), k = s * Math.max(0.5, (dist - adelante) / dist);
  o.matrixWorld.makeBasis(_x.multiplyScalar(ancho), arriba, _z).scale(_b.set(k, k, k)).setPosition(pos.addScaledVector(_cam.normalize(), adelante));
};

/* ───────────── piezas ───────────── */

const ARRIBA = new THREE.Vector3(0, 1, 0);
/** un palo liso entre dos puntos (el mango de una fregona, la pata de un flexo) */
export const Palo: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; r?: number; mat: THREE.Material }> = ({ a, b, r = 1, mat }) => (
  <mesh geometry={GEO.palo} material={mat} position={a.clone().add(b).multiplyScalar(0.5)} quaternion={haciaDe(a, b)} scale={[r, a.distanceTo(b), r]} castShadow />
);
/** una malla con su color y su línea de tinta (la misma, hinchada y por dentro). `mano`: la del brazo que se adelanta */
const Bulto: React.FC<{ geo: THREE.BufferGeometry; color: string; pos: THREE.Vector3; q?: THREE.Quaternion; escala?: V3; mano?: Mano }> = ({ geo, color, pos, q, escala, mano }) => {
  const comun = { geometry: geo, position: pos, quaternion: q ?? RECTO, scale: escala ?? UNO, userData: { mano, lado: mano?.lado }, onBeforeRender: mano ? adelantaBrazo : NADA };
  return (
    <>
      <mesh {...comun} material={M().linea} />
      <mesh {...comun} material={tono(color)} castShadow />
    </>
  );
};
const RECTO = new THREE.Quaternion();
const UNO: V3 = [1, 1, 1];
const NADA = () => {};
const haciaDe = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Quaternion().setFromUnitVectors(ARRIBA, b.clone().sub(a).normalize());
/** un tramo de brazo o de pierna, con su punta de abajo redonda */
const Tramo: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; r: number; color: string; mano?: THREE.Vector3; punta?: boolean }> = ({ a, b, r, color, mano, punta = true }) => (
  <>
    <Bulto geo={GEO.tramo} color={color} pos={a.clone().add(b).multiplyScalar(0.5)} q={haciaDe(a, b)} escala={[r, a.distanceTo(b), r]} mano={mano} />
    {punta ? <Bulto geo={GEO.bola} color={color} pos={b} escala={[r, r, r]} mano={mano} /> : null}
  </>
);
/** donde acaba la tela: su línea (un aro alrededor de `p`, de través al tramo a → b) y, con `tapa`, el fondo de la manga, para
 *  que al apuntar a la cámara no se vea el tubo por dentro */
const Borde: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; p: THREE.Vector3; r: number; tapa?: string; mano?: Mano }> = ({ a, b, p, r, tapa, mano }) => {
  const q = haciaDe(a, b), datos = { mano, lado: mano?.lado }, antes = mano ? adelantaBrazo : NADA;
  return (
    <>
      <mesh geometry={GEO.aro} material={M().tinta} position={p} quaternion={q} scale={[r, r * 0.7, r]} userData={datos} onBeforeRender={antes} />
      {tapa ? <mesh geometry={GEO.bola} material={tono(enSombra(tapa, 1.6))} position={p} quaternion={q} scale={[r, r * 0.3, r]} userData={datos} onBeforeRender={antes} /> : null}
    </>
  );
};
/** el hueso, que no se ve: por él mira el revisor si un brazo o una pierna atraviesa algo */
const Hueso: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; parte: string }> = ({ a, b, parte }) => (
  <mesh geometry={GEO.palo} material={M().fantasma} position={a.clone().add(b).multiplyScalar(0.5)} quaternion={haciaDe(a, b)} scale={[1, a.distanceTo(b), 1]} userData={{ parte }} />
);

/** IK de dos huesos iguales: devuelve el codo/rodilla. `polo` indica hacia dónde se dobla. */
const ik = (s: THREE.Vector3, t: THREE.Vector3, L: number, polo: THREE.Vector3) => {
  const d = t.clone().sub(s);
  let dist = d.length();
  const max = 2 * L * 0.995;
  const falta = Math.max(0, dist - max); // lo que le falta a la mano para llegar (el revisor lo avisa)
  if (dist > max) { d.setLength(max); dist = max; }
  const dir = d.clone().normalize();
  const a = Math.acos(Math.min(1, dist / (2 * L)));
  const perp = polo.clone().sub(dir.clone().multiplyScalar(polo.dot(dir)));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
  perp.normalize();
  const codo = s.clone().add(dir.clone().multiplyScalar(L * Math.cos(a))).add(perp.multiplyScalar(L * Math.sin(a)));
  return { codo, mano: s.clone().add(d), falta };
};

const dirBrazo = (lado: number, a: number, r: number) => new THREE.Vector3(lado * Math.sin(r), -Math.cos(a) * Math.cos(r), Math.sin(a) * Math.cos(r));

/** la cabeza dibujada: siempre mira a la cámara.
 *  `pos` es el centro de la cabeza en coordenadas del padre; `escala` la hace más grande o chica. */
export const CabezaDibujo: React.FC<{ tipo: string; asp: Aspecto; cara: Cara; pos: V3; cabeza?: Pose["cabeza"]; escala?: number }> = ({ tipo, asp, cara, pos, cabeza, escala }) => {
  const m = M();
  const carton = React.useMemo(() => {
    const capas = capasCabeza(tipo, asp);
    const mc = materialCabeza();
    mc.uniforms.tVisera.value = capas.visera;
    mc.uniforms.tBarba.value = capas.barba;
    mc.uniforms.tOreja.value = capas.oreja;
    mc.uniforms.tNariz.value = capas.nariz;
    mc.uniforms.conOreja.value = capas.conOreja ? 1 : 0;
    return {
      mc,
      cabeza: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) { orientaCabeza(this, cam, mc.uniforms, capas); },
    };
  }, [tipo, asp]);
  carton.mc.uniforms.tCara.value = texCara(tipo, asp, cara);
  const cab = cabeza ?? {};
  return (
    <group position={pos} rotation={[cab.cabeceo ?? 0, cab.giro ?? 0, cab.ladeo ?? 0, "YXZ"]} scale={escala ?? 1}>
      <mesh geometry={GEO.cabeza} material={m.fantasma} castShadow userData={{ parte: "cabeza" }} />
      <mesh geometry={GEO.cartonCabeza} material={carton.mc} frustumCulled={false} onBeforeRender={carton.cabeza} />
      {/* cráneo: hemisterio de volumen real DETRÁS del plano del dibujo, solo visible tumbado
          (ver orientaCabeza). De pie el plano ya mira a cámara; tumbado, sin él la cabeza es una
          hoja vista de canto. El domo abre hacia +z (la cara) y su panza hacia la nuca/cama */}
      <mesh position={[0, 0, -0.03]} rotation={[-Math.PI / 2, 0, 0]} visible={false} userData={{ craneo: true }}>
        <sphereGeometry args={[0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={asp.pelo?.color ?? pielDe(asp)} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

const CALCETIN = "#e9e2d2";
const SUELA = "#ddd2bf";
/** el puño de la manga: el de la camisa que va debajo, o el de la propia prenda */
const PUNO = (a: Aspecto) => (a.prenda === "bata" || (a.prenda === "chaqueta" && a.corbata) ? "#f4f1e8" : (a.cuello ?? enLuz(a.ropa, 0.7)));

/** Personaje completo. Los hijos (`children`) se dibujan en coordenadas del personaje: así un objeto que lleva en la mano va con él. */
export const Stickman: React.FC<{ tipo: Tipo; pose: Pose; id?: string; children?: React.ReactNode }> = ({ tipo, pose, id, children }) => {
  const m = M();
  const inclina = pose.inclina ?? 0;
  const pI = pose.piernaI ?? { a: 0, k: 0 };
  const pD = pose.piernaD ?? { a: 0, k: 0 };
  // altura de cadera: apoya el pie (o la rodilla) más bajo en el suelo
  const caderaY = caderaDe(pose);
  const asp: Aspecto = ASPECTO[tipo] ?? ASPECTO.ingeniero;
  const cx = complexDe(asp);

  // piernas (coordenadas del personaje)
  const pierna = (lado: number, p: Pierna) => {
    const cadera = new THREE.Vector3(lado * ANCHO_CADERA * cx.cadera, caderaY, 0);
    const rodilla = cadera.clone().add(new THREE.Vector3(0, -Math.cos(p.a), Math.sin(p.a)).multiplyScalar(L_PIERNA));
    const s = p.a - (p.k ?? 0);
    const tobillo = rodilla.clone().add(new THREE.Vector3(0, -Math.cos(s), Math.sin(s)).multiplyScalar(L_PIERNA));
    const fp = s < -0.9 ? s : s + Math.PI / 2;
    const pieDir = new THREE.Vector3(0, -Math.cos(fp), Math.sin(fp));
    const pieQ = new THREE.Quaternion().setFromUnitVectors(ARRIBA, pieDir);
    const pieP = tobillo.clone().add(pieDir.clone().multiplyScalar(0.06));
    const alAire = asp.prenda === "vestido" && !asp.pantalon;
    const tela = pantalonDe(asp), rp = alAire ? R_PIERNA : R_PANTALON;
    // el bajo del pantalón queda un poco antes del tobillo, y se ve el calcetín
    const bajo = rodilla.clone().lerp(tobillo, 0.86);
    return (
      <group key={lado}>
        <Hueso a={cadera} b={rodilla} parte="pierna" />
        <Hueso a={rodilla} b={tobillo} parte="pierna" />
        <mesh geometry={GEO.pie} material={m.fantasma} position={pieP} quaternion={pieQ} userData={{ parte: "pie" }} />
        <Tramo a={cadera} b={rodilla} r={rp} color={tela} />
        <Tramo a={rodilla} b={alAire ? tobillo : bajo} r={rp * (alAire ? 1 : 0.94)} color={tela} punta={alAire} />
        {alAire ? null : (
          <>
            <Borde a={rodilla} b={tobillo} p={bajo} r={rp * 0.97} tapa={tela} />
            <Tramo a={bajo} b={tobillo} r={R_PIERNA * 0.95} color={CALCETIN} />
          </>
        )}
        <Bulto geo={GEO.zapato} color={zapatosDe(asp)} pos={pieP} q={pieQ} />
        <Bulto geo={GEO.suela} color={SUELA} pos={pieP} q={pieQ} />
      </group>
    );
  };

  // del espacio del personaje al del torso (que está en la cadera e inclinado)
  const aTorso = (p: V3) => new THREE.Vector3(p[0], p[1] - caderaY, p[2]).applyAxisAngle(new THREE.Vector3(1, 0, 0), -inclina);
  const brazo = (lado: number, obj: V3 | null | undefined, fk: Brazo | undefined, dedos: Dedos | undefined) => {
    const hombro = new THREE.Vector3(lado * ANCHO_HOMBRO * cx.hombro, HOMBRO_Y, 0);
    let codo: THREE.Vector3, mano: Mano;
    let falta = 0;
    if (obj) {
      const r = ik(hombro, aTorso(obj), L_BRAZO, new THREE.Vector3(lado * 0.7, -0.5, -0.5));
      codo = r.codo;
      mano = r.mano;
      falta = r.falta;
    } else {
      const f = fk ?? { a: 0.08, r: 0.12, c: 0.15 };
      codo = hombro.clone().add(dirBrazo(lado, f.a, f.r ?? 0.12).multiplyScalar(L_BRAZO));
      mano = codo.clone().add(dirBrazo(lado, f.a + (f.c ?? 0.15), f.r ?? 0.12).multiplyScalar(L_BRAZO));
    }
    mano.lado = lado;
    const piel = pielDe(asp), corta = asp.manga === "corta", manga = asp.ropa;
    const muneca = codo.clone().lerp(mano, 0.88), puno = codo.clone().lerp(mano, 0.79), media = hombro.clone().lerp(codo, 0.72);
    // la mano sigue al antebrazo; la palma mira al cuerpo, y el pulgar, hacia delante
    const eje = mano.clone().sub(codo).normalize();
    const delante = new THREE.Vector3(0, 0, 1).addScaledVector(eje, -eje.z);
    if (delante.lengthSq() < 0.02) delante.set(0, 1, 0).addScaledVector(eje, -eje.y);
    delante.normalize();
    const pulgar = delante.clone().multiplyScalar(-lado), qMano = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(pulgar, eje, pulgar.clone().cross(eje)));
    return (
      <group key={lado}>
        <Hueso a={hombro} b={codo} parte="brazo" />
        <Hueso a={codo} b={mano} parte="brazo" />
        <mesh geometry={GEO.mano} material={m.fantasma} position={mano} userData={{ parte: "mano", falta }} />
        <Bulto geo={GEO.bola} color={manga} pos={hombro} escala={[R_MANGA * 1.12, R_MANGA * 1.12, R_MANGA * 1.12]} mano={mano} />
        {corta ? (
          <>
            <Tramo a={hombro} b={codo} r={R_BRAZO} color={piel} mano={mano} />
            <Tramo a={hombro} b={media} r={R_MANGA * 1.12} color={manga} mano={mano} punta={false} />
            <Borde a={hombro} b={codo} p={media} r={R_MANGA * 1.12} tapa={manga} mano={mano} />
            <Tramo a={codo} b={mano} r={R_BRAZO * 0.94} color={piel} mano={mano} />
          </>
        ) : (
          <>
            <Tramo a={hombro} b={codo} r={R_MANGA} color={manga} mano={mano} />
            <Tramo a={codo} b={muneca} r={R_MANGA * 0.94} color={manga} mano={mano} punta={false} />
            <Tramo a={puno} b={muneca} r={R_MANGA * 1.1} color={PUNO(asp)} mano={mano} punta={false} />
            <Borde a={codo} b={mano} p={puno} r={R_MANGA} mano={mano} />
            <Borde a={codo} b={mano} p={muneca} r={R_MANGA * 1.1} tapa={PUNO(asp)} mano={mano} />
            <Tramo a={muneca} b={mano} r={R_BRAZO * 0.8} color={piel} mano={mano} />
          </>
        )}
        <Bulto geo={manoDe(dedos ?? (obj ? "cerrados" : "sueltos"), lado)} color={piel} pos={mano} q={qMano} mano={mano} />
      </group>
    );
  };

  const carton = React.useMemo(() => {
    const mb = materialCuerpo();
    const vistas = { frente: texCuerpo(tipo, asp), perfil: texCuerpo(tipo, asp, "perfil"), espalda: texCuerpo(tipo, asp, "espalda") };
    return {
      mb,
      cuerpo: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) { orientaCuerpo(this, cam, mb.uniforms, vistas); },
    };
  }, [tipo, asp]);
  const falda = asp.prenda === "vestido";

  return (
    <group position={pose.pos} rotation={[0, pose.giro, 0]} scale={pose.escala ?? 1} userData={{ actor: id ?? tipo }}>
      {/* tumba: todo el cuerpo (piernas incluidas) gira sobre la cadera; el grupo interior conserva el sistema
          de coordenadas del personaje (pies en y = 0), así que nada más cambia cuando tumba es 0 */}
      <group position={[0, caderaY, 0]} rotation={[pose.tumba ?? 0, 0, 0]}>
        {/* rodar: gira todo el cuerpo sobre su eje largo (el de los pies a la cabeza). Tumbado es echado de lado */}
        <group position={[0, -caderaY, 0]} rotation={[0, pose.rodar ?? 0, 0]}>
          {pierna(-1, pI)}
          {pierna(1, pD)}
          <group position={[0, caderaY, 0]} rotation={[inclina, 0, 0]}>
            {/* cuerpo invisible (sombra y choques) */}
            {falda ? (
              <>
                <mesh geometry={GEO.falda} material={m.fantasma} position={[0, 0.16, 0]} scale={[cx.fantasma[0], 1, cx.fantasma[2]]} castShadow userData={{ parte: "cuerpo" }} />
                <mesh geometry={GEO.cuerpo} material={m.fantasma} position={[0, 0.36, 0]} scale={[0.85 * cx.fantasma[0], 0.7, 0.8 * cx.fantasma[2]]} castShadow userData={{ parte: "cuerpo" }} />
              </>
            ) : (
              <mesh geometry={GEO.cuerpo} material={m.fantasma} position={[0, 0.26, 0]} scale={cx.fantasma} castShadow userData={{ parte: "cuerpo" }} />
            )}
            {/* la ropa dibujada */}
            <mesh geometry={GEO.cartonCuerpo} material={carton.mb} frustumCulled={false} onBeforeRender={carton.cuerpo} />
            {brazo(-1, pose.manoI, pose.brazoI, pose.dedosI)}
            {brazo(1, pose.manoD, pose.brazoD, pose.dedosD)}
            <Tramo a={new THREE.Vector3(0, HOMBRO_Y - 0.04, 0)} b={new THREE.Vector3(0, CUELLO_Y + 0.05, 0)} r={0.055} color={pielDe(asp)} punta={false} />
            {/* cabeza: invisible por dentro, dibujada por fuera */}
            <CabezaDibujo tipo={tipo} asp={asp} cara={pose.cara ?? "normal"} pos={[0, CABEZA_Y, 0]} cabeza={pose.cabeza} />
          </group>
          {children}
        </group>
      </group>
    </group>
  );
};

/* ───────────── movimientos listos ───────────── */

/** ciclo de andar: fase en ciclos (1 = un paso de cada pie) */
export const andar = (fase: number, fuerza = 1): Partial<Pose> => {
  const s = Math.sin(fase * Math.PI * 2);
  const c = Math.cos(fase * Math.PI * 2);
  return {
    piernaI: { a: 0.42 * s * fuerza, k: Math.max(0, -c) * 0.7 * fuerza + 0.05 },
    piernaD: { a: -0.42 * s * fuerza, k: Math.max(0, c) * 0.7 * fuerza + 0.05 },
    brazoI: { a: -0.38 * s * fuerza, r: 0.12, c: 0.25 },
    brazoD: { a: 0.38 * s * fuerza, r: 0.12, c: 0.25 },
    inclina: 0.06 * fuerza,
  };
};
/** de rodillas (fregando el suelo a mano) */
export const deRodillas = (): Partial<Pose> => ({
  piernaI: { a: 0.35, k: 1.95 },
  piernaD: { a: 0.35, k: 1.95 },
});
/** tumbado de espaldas (durmiendo, descansando, desmayado): el cuerpo entero gira sobre la cadera
 *  con pose.tumba; los brazos quedan rectos a los lados y las piernas apenas dobladas.
 *  Para boca abajo usa tumba: Math.PI / 2; para el lado, combina tumba con un giro de 90° en mundo. */
export const acostado = (): Partial<Pose> => ({
  tumba: -Math.PI / 2,
  altura: 0.13,
  piernaI: { a: 0.14, k: 0.3 },
  piernaD: { a: 0.1, k: 0.26 },
  brazoI: { a: 0.02, r: 0.06, c: 0 },
  brazoD: { a: 0.02, r: 0.06, c: 0 },
  cabeza: { giro: 0.3, cabeceo: 0.12 },
});
/** de lado (la postura más común al dormir): cuerpo horizontal de lado (tumba + rodar), piernas suaves,
 *  brazos apoyados delante del cuerpo */
export const acostadoLado = (): Partial<Pose> => ({
  tumba: -Math.PI / 2,
  rodar: Math.PI / 2,
  altura: 0.17,
  piernaI: { a: 0.22, k: 0.4 },
  piernaD: { a: 0.16, k: 0.32 },
  brazoI: { a: 0.3, r: 0.35, c: 0.5 },
  brazoD: { a: 0.18, r: 0.22, c: 0.35 },
  cabeza: { cabeceo: 0.45, giro: 0.2 },
});
// Para el otro costado usa rodar: -Math.PI / 2 (o gira el personaje con pose.giro).
/** en fetal: de lado con las rodillas recogidas al pecho y los brazos abrazando las piernas */
export const acostadoFetal = (): Partial<Pose> => ({
  tumba: -Math.PI / 2,
  rodar: Math.PI / 2,
  altura: 0.22,
  piernaI: { a: 1.15, k: 1.9 },
  piernaD: { a: 0.95, k: 1.75 },
  brazoI: { a: 0.35, r: 0.3, c: 0.8 },
  brazoD: { a: 0.3, r: 0.25, c: 0.7 },
  cabeza: { cabeceo: 0.55, giro: -0.2 },
});
/** sentado (en el suelo o en una silla): muslos horizontales adelante, espinillas derechas al suelo,
 *  torso erguido y los brazos apoyados en los muslos */
export const sentado = (): Partial<Pose> => ({
  altura: 0.5,
  piernaI: { a: 1.45, k: 1.45 },
  piernaD: { a: 1.35, k: 1.35 },
  brazoI: { a: 0.55, r: 0.15, c: 0.7 },
  brazoD: { a: 0.5, r: 0.15, c: 0.65 },
});
/** agachado (recogiendo algo del suelo, esperando): rodillas muy dobladas, trasero bajo, torso inclinado */
export const agachado = (): Partial<Pose> => ({
  altura: 0.48,
  inclina: 0.45,
  piernaI: { a: 1.05, k: 1.85 },
  piernaD: { a: 1.0, k: 1.8 },
  brazoI: { a: 0.9, r: 0.1, c: 0.4 },
  brazoD: { a: 0.85, r: 0.1, c: 0.4 },
});
/** de un punto del mundo (local de sala) al espacio del personaje (el de las manos y los hijos:
 *  pies en y = 0, ya tumbado si pose.tumba está puesto) */
export const alPersonaje = (pose: Pose, p: V3): V3 => {
  const v = new THREE.Vector3(p[0] - pose.pos[0], p[1] - pose.pos[1], p[2] - pose.pos[2]).applyAxisAngle(ARRIBA, -pose.giro).divideScalar(pose.escala ?? 1);
  const tum = pose.tumba ?? 0;
  if (tum) {
    const piv = new THREE.Vector3(0, caderaDe(pose), 0);
    v.sub(piv).applyAxisAngle(new THREE.Vector3(1, 0, 0), -tum).add(piv);
  }
  if (pose.rodar) v.applyAxisAngle(ARRIBA, -pose.rodar);
  return [v.x, v.y, v.z];
};
