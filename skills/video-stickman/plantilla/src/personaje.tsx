import React from "react";
import * as THREE from "three";
import { V3 } from "./base";
import { Aspecto, CAB, CUE, EspecieAnimal, GestoCara, MEDIDAS_ANIMAL, capasCabeza, materialCabeza, materialCuerpo, materialTinta, texCara, texCuerpo, texCuerpoAnimal } from "./dibujoPersonaje";

/**
 * Estudio Stickman · el personaje (v3, 2 dic 2026, YT 36).
 * Un DIBUJO metido en un mundo 3D: la cabeza, la cara y la ropa están dibujadas a mano (dibujoPersonaje.ts) y se
 * pegan como un recorte de cartulina que siempre mira a la cámara. Los brazos y las piernas son palos de tinta.
 * Por dentro lleva un cuerpo 3D invisible: da la sombra en el suelo y es lo que mira el revisor para los choques.
 * Al girar, la cara se desliza hacia el lado al que mira y, de espaldas, se ve la nuca.
 *
 * Coordenadas del personaje: pies en y = 0, mira hacia +z. Las manos se pueden dirigir a un punto (IK de dos huesos)
 * para que agarren de verdad la fregona, el trapo o lo que sea.
 */

export type Cara = GestoCara;

/** Cómo es cada personaje. Para uno nuevo, añade una línea (colores en "#rrggbb"):
 *  prenda: camisa | bata | vestido | jersey | chaqueta · pelo.forma: corto | mono | melena | flequillo
 *  gorro.forma: gorra | militar | boina · gafas, barba, corbata, cuello y delantal: el color.
 *  complexion: gordo (torso ancho con panza) | flaco · animal: { especie: perro | gato | conejo, pelaje?, claro? }
 *  → ese `tipo` se usa con <Animal> (cuerpo de cuatro patas), no con <Stickman>. */
export const ASPECTO = {
  soldado: { ropa: "#6b7a45", prenda: "chaqueta", gorro: { color: "#55623a", forma: "militar" } },
  ingeniero: { ropa: "#f1f3f5", prenda: "bata", pelo: { color: "#5a4a3f", forma: "corto" }, gafas: "#151515", corbata: "#2b4b7a" },
  mujer: { ropa: "#c4473b", prenda: "vestido", pelo: { color: "#3a2a22", forma: "mono" }, delantal: "#fbf6ea" },
  vdlt: { ropa: "#1d1d1f", prenda: "camisa", gorro: { color: "#161616", forma: "gorra" }, gafas: "#ff8a1f", barba: "#2b211c" },
  maestra: { ropa: "#284b6e", prenda: "vestido", cuello: "#ffffff", pelo: { color: "#3a2a22", forma: "melena" }, gafas: "#151515" },
  alumno: { ropa: "#d16c3b", prenda: "jersey", pelo: { color: "#5a3a22", forma: "flequillo" } },
  artesano: { ropa: "#705138", prenda: "bata", gorro: { color: "#2c3035", forma: "gorra" }, barba: "#4a3a2e" },
  gordo: { ropa: "#c94f43", prenda: "jersey", complexion: "gordo" },
  flaco: { ropa: "#4a7fb5", prenda: "camisa", complexion: "flaco" },
  abuela: { ropa: "#8a5a8e", prenda: "vestido", piel: "#f3e0c8", pelo: { color: "#cfc8bd", forma: "melena" }, gafas: "#5a4a3a", complexion: "flaco" },
  abuelo: { ropa: "#5a6e46", prenda: "bata", piel: "#e8c9a0", pelo: { color: "#d8d4cc", forma: "corto" }, barba: "#d8d4cc", gafas: "#3a3a3a" },
  nino: { ropa: "#e0a33c", prenda: "jersey", complexion: "flaco" },
  lustil: { ropa: "#2e3a55", prenda: "chaqueta", corbata: "#8a2f2f", pelo: { color: "#2b211c", forma: "corto" }, complexion: "flaco" },
  chatarrero: { ropa: "#6e5638", prenda: "camisa", corbata: "#3a3428", barba: "#4a3a2e", complexion: "gordo" },
  perro: { ropa: "#b04a3a", prenda: "camisa", animal: { especie: "perro", pelaje: "#c98d5a" } },
  gato: { ropa: "#4a6a8a", prenda: "camisa", animal: { especie: "gato", pelaje: "#8a8f98" } },
  conejo: { ropa: "#7a8a5a", prenda: "camisa", animal: { especie: "conejo", pelaje: "#e8dcc8" } },
  vigilante: { ropa: "#26324d", prenda: "chaqueta", gorro: { color: "#1b2336", forma: "militar" }, barba: "#3a2a20", corbata: "#1b2336" },
  policia: { ropa: "#5a7bb0", prenda: "camisa", gorro: { color: "#1d2a48", forma: "gorra" }, corbata: "#1d2a48", pelo: { color: "#2b211c", forma: "corto" } },
  vendedor: { ropa: "#e2cfa2", prenda: "camisa", gafas: "#121212", pelo: { color: "#2b211c", forma: "corto" }, barba: "#2b211c", complexion: "gordo" },
} satisfies Record<string, Aspecto>;
export type Tipo = keyof typeof ASPECTO;
export type Brazo = { a: number; r?: number; c?: number }; // a = adelante, r = abierto, c = codo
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
const R_PALO = 0.032;
const HOMBRO_Y = 0.46;
const CUELLO_Y = 0.6;
const CABEZA_Y = CUELLO_Y + R_CABEZA * 0.92;
const ANCHO_HOMBRO = 0.2;
const ANCHO_CADERA = 0.085;

/** medidas que cambian con la complexión: separación de hombros y caderas, y la huella del cuerpo invisible
 *  (el revisor la usa para los choques: debe cubrir lo que el dibujo muestra) */
const complexDe = (a: Aspecto) =>
  a.complexion === "gordo"
    ? { hombro: 1.35, cadera: 1.6, fantasma: [2.0, 1, 1.45] as [number, number, number] }
    : a.complexion === "flaco"
      ? { hombro: 0.85, cadera: 0.9, fantasma: [0.75, 1, 0.8] as [number, number, number] }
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
  return { tinta: materialTinta(), fantasma };
};
const M = () => (mats ??= crearMats());

const GEO = {
  palo: new THREE.CylinderGeometry(R_PALO, R_PALO, 1, 10),
  junta: new THREE.SphereGeometry(R_PALO, 10, 8),
  mano: new THREE.SphereGeometry(0.042, 14, 10),
  pie: new THREE.CapsuleGeometry(0.05, 0.09, 4, 10),
  cabeza: new THREE.SphereGeometry(R_CABEZA, 24, 16),
  cuerpo: new THREE.CapsuleGeometry(0.16, 0.26, 6, 14),
  falda: new THREE.CylinderGeometry(0.15, 0.31, 0.6, 16),
  // los recortes de cartulina (en metros; el dibujo mide lo mismo que el cuerpo invisible)
  cartonCabeza: new THREE.PlaneGeometry((CAB.lado / CAB.R) * R_CABEZA, (CAB.lado / CAB.R) * R_CABEZA).translate(0, ((CAB.cy - CAB.lado / 2) / CAB.R) * R_CABEZA, 0),
  cartonCuerpo: new THREE.PlaneGeometry(CUE.w / CUE.P, CUE.h / CUE.P).translate(0, CUE.yArriba - CUE.h / CUE.P / 2, 0),
  pata: new THREE.SphereGeometry(0.05, 12, 10),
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
const _bp = new THREE.Vector3(), _bf = new THREE.Vector3(), _bm = new THREE.Matrix4(), _bs = new THREE.Matrix4();
const suave = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
function adelantaBrazo(this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) {
  const brazo = this.parent!; // el grupo del brazo: mismo espacio que el torso
  this.matrixWorld.multiplyMatrices(brazo.matrixWorld, this.matrix); // siempre desde cero (se llama varias veces por fotograma)
  const mano = this.userData.mano as THREE.Vector3 | undefined;
  if (!mano) return;
  const s = _bf.setFromMatrixColumn(brazo.matrixWorld, 0).length();
  // cuánto mira el torso a la cámara (1 de frente, 0 de perfil, <0 de espaldas)
  _bp.set(0, 0.26, 0).applyMatrix4(brazo.matrixWorld);
  _cam.setFromMatrixPosition(cam.matrixWorld);
  const haciaCam = _cam.clone().sub(_bp);
  const dist = haciaCam.length();
  const mira = _bf.setFromMatrixColumn(brazo.matrixWorld, 2).normalize().dot(haciaCam.normalize());
  // mano por delante del pecho (en metros del personaje) y torso de cara a la cámara
  const w = suave(0.08, 0.18, mano.z) * suave(0.05, 0.35, mira);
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
  // espalda del cuerpo → nuca), igual que de pie
  const frente = tumbado ? caraOV : fz > -0.3;
  u.off.value.set(tumbado ? 0 : fx * 0.55, tumbado ? 0 : fy * 0.42);
  u.sx.value = tumbado ? 0.9 : 0.5 + 0.5 * Math.max(0, fz);
  u.frente.value = frente ? 1 : 0;
  u.tPiel.value = frente ? capas.pielF : capas.pielB;
  u.tEncima.value = frente ? capas.encimaF : capas.encimaB;
  // ORDEN DEL DIBUJO: palos detrás, ropa encima y cabeza encima de todo. Por eso la cabeza se adelanta
  // (más que la ropa) y se encoge lo mismo para que no parezca más grande.
  const dist = _cam.distanceTo(pos), adelante = ADELANTE_CABEZA * s, k = s * Math.max(0.5, (dist - adelante) / dist);
  // el adelanto es solo para el orden de capas: siempre hacia la cámara, no hacia la normal de la cara
  // (tumbado la cara puede mirar arriba o de lado y el dibujo quedaría flotando separado del cuello)
  _d2.copy(_cam).sub(pos).normalize();
  o.matrixWorld.makeBasis(_x, _y, _z).scale(_b.set(k, k, k)).setPosition(pos.addScaledVector(_d2, adelante));
};
/** cuerpo: gira solo alrededor de su eje (como un cartón de pie) y se estrecha de perfil */
const orientaCuerpo = (o: THREE.Object3D, cam: THREE.Camera, u: Record<string, THREE.IUniform>, frente: THREE.Texture, espalda: THREE.Texture) => {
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
  u.mapa.value = c < -0.15 ? espalda : frente;
  const ancho = 0.62 + 0.38 * Math.abs(c);
  // la ropa va por delante de los palos del cuerpo (cuello, hombros, el brazo del lado de la cámara):
  // así brazos y piernas salen de las mangas y de la falda. Solo una mano que se adelanta mucho pasa por delante.
  const adelante = ADELANTE_ROPA * s;
  // se adelanta por la línea que va a la cámara: así no se mueve en la imagen, solo queda por delante
  _cam.setFromMatrixPosition(cam.matrixWorld).sub(pos);
  const dist = _cam.length(), k = s * Math.max(0.5, (dist - adelante) / dist);
  o.matrixWorld.makeBasis(_x.multiplyScalar(ancho), arriba, _z).scale(_b.set(k, k, k)).setPosition(pos.addScaledVector(_cam.normalize(), adelante));
};

/** cuerpo del animal (perfil simétrico): ancho entero de lado, se angosta cuando el animal mira a cámara */
const orientaCuerpoAnimal = (o: THREE.Object3D, cam: THREE.Camera) => {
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
  const ancho = 0.5 + 0.5 * (1 - Math.abs(c));
  const adelante = ADELANTE_ROPA * s;
  _cam.setFromMatrixPosition(cam.matrixWorld).sub(pos);
  const dist = _cam.length(), k = s * Math.max(0.5, (dist - adelante) / dist);
  o.matrixWorld.makeBasis(_x.multiplyScalar(ancho), arriba, _z).scale(_b.set(k, k, k)).setPosition(pos.addScaledVector(_cam.normalize(), adelante));
};

/** el plano del cuerpo del animal (una geometría por especie, se reutiliza) */
const geosCuerpoAnimal = new Map<string, THREE.PlaneGeometry>();
const geoCuerpoAnimal = (w: number, h: number) => {
  const k = `${w}|${h}`;
  let g = geosCuerpoAnimal.get(k);
  if (!g) geosCuerpoAnimal.set(k, (g = new THREE.PlaneGeometry(w, h)));
  return g;
};
/** escala del cuerpo invisible del animal (la cápsula se pone horizontal) */
const escalaFantasmaAnimal = (d: (typeof MEDIDAS_ANIMAL)[EspecieAnimal]) => {
  const len = d.largo * 0.82;
  return [0.9, Math.max(0.4, (len - 0.34) / 0.26), 1.5] as [number, number, number];
};

/* ───────────── piezas ───────────── */

const ARRIBA = new THREE.Vector3(0, 1, 0);
/** palo negro entre dos puntos */
export const Palo: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; r?: number; mat?: THREE.Material; sombra?: boolean; parte?: string; mano?: THREE.Vector3 }> = ({ a, b, r = 1, mat, sombra = true, parte, mano }) => {
  const d = b.clone().sub(a);
  const largo = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(ARRIBA, d.clone().normalize());
  const mid = a.clone().add(b).multiplyScalar(0.5);
  return (
    <mesh geometry={GEO.palo} material={mat ?? M().tinta} position={mid} quaternion={q} scale={[r, largo, r]} castShadow={sombra} userData={parte ? { parte, mano } : undefined} onBeforeRender={mano ? adelantaBrazo : undefined} />
  );
};
const Junta: React.FC<{ p: THREE.Vector3; r?: number; parte?: string; mano?: THREE.Vector3 }> = ({ p, r = 1, parte, mano }) => <mesh geometry={GEO.junta} material={M().tinta} position={p} scale={r} castShadow userData={parte ? { parte, mano } : undefined} onBeforeRender={mano ? adelantaBrazo : undefined} />;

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

/** la cabeza dibujada (la comparten el stickman y el animal): siempre mira a la cámara.
 *  `pos` es el centro de la cabeza en coordenadas del padre; `escala` la hace más grande o chica. */
export const CabezaDibujo: React.FC<{ tipo: string; asp: Aspecto; cara: Cara; pos: V3; cabeza?: Pose["cabeza"]; escala?: number }> = ({ tipo, asp, cara, pos, cabeza, escala }) => {
  const m = M();
  const carton = React.useMemo(() => {
    const capas = capasCabeza(tipo, asp);
    const mc = materialCabeza();
    mc.uniforms.tFondo.value = capas.fondo;
    mc.uniforms.tVisera.value = capas.visera;
    mc.uniforms.tBarba.value = capas.barba;
    return {
      mc,
      cabeza: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) { orientaCabeza(this, cam, mc.uniforms, capas); },
    };
  }, [tipo, asp]);
  carton.mc.uniforms.tCara.value = texCara(tipo, asp, cara);
  carton.mc.uniforms.animal.value = asp.animal ? 1 : 0;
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
        <meshStandardMaterial color={asp.animal ? (asp.animal.pelaje ?? asp.piel ?? "#d9b48a") : (asp.pelo?.color ?? asp.piel ?? "#f6f0e4")} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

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
    return (
      <group key={lado}>
        <Palo a={cadera} b={rodilla} parte="pierna" />
        <Junta p={rodilla} parte="pierna" />
        <Palo a={rodilla} b={tobillo} parte="pierna" />
        <mesh geometry={GEO.pie} material={m.tinta} position={pieP} quaternion={pieQ} castShadow userData={{ parte: "pie" }} />
      </group>
    );
  };

  // del espacio del personaje al del torso (que está en la cadera e inclinado)
  const aTorso = (p: V3) => new THREE.Vector3(p[0], p[1] - caderaY, p[2]).applyAxisAngle(new THREE.Vector3(1, 0, 0), -inclina);
  const brazo = (lado: number, obj: V3 | null | undefined, fk: Brazo | undefined) => {
    const hombro = new THREE.Vector3(lado * ANCHO_HOMBRO * cx.hombro, HOMBRO_Y, 0);
    let codo: THREE.Vector3, mano: THREE.Vector3;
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
    return (
      <group key={lado}>
        <Palo a={hombro} b={codo} parte="brazo" mano={mano} />
        <Junta p={codo} parte="brazo" mano={mano} />
        <Palo a={codo} b={mano} parte="brazo" mano={mano} />
        <mesh geometry={GEO.mano} material={m.tinta} position={mano} castShadow userData={{ parte: "mano", mano, falta }} onBeforeRender={adelantaBrazo} />
      </group>
    );
  };

  const carton = React.useMemo(() => {
    const mb = materialCuerpo();
    const fr = texCuerpo(tipo, asp), es = texCuerpo(tipo, asp, true);
    return {
      mb,
      cuerpo: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) { orientaCuerpo(this, cam, mb.uniforms, fr, es); },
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
            {brazo(-1, pose.manoI, pose.brazoI)}
            {brazo(1, pose.manoD, pose.brazoD)}
            <Palo a={new THREE.Vector3(0, HOMBRO_Y - 0.04, 0)} b={new THREE.Vector3(0, CUELLO_Y + 0.05, 0)} r={1.2} />
            {/* cabeza: invisible por dentro, dibujada por fuera */}
            <CabezaDibujo tipo={tipo} asp={asp} cara={pose.cara ?? "normal"} pos={[0, CABEZA_Y, 0]} cabeza={pose.cabeza} />
          </group>
          {children}
        </group>
      </group>
    </group>
  );
};

/* ───────────── animal de cuatro patas ───────────── */

export type Pata = { a: number; k?: number }; // a = balanceo adelante/atrás, k = dobladura de la articulación
export type PoseAnimal = {
  pos: V3;
  giro: number;
  inclina?: number;
  /** subida/bajada vertical del animal entero (negativo lo acerca al suelo: sirve para sentado/acostado) */
  altura?: number;
  /** giro del cuerpo sobre su eje largo (z): π lo pone panza arriba (echa), ±π/2 de lado */
  rodar?: number;
  cabeza?: { giro?: number; cabeceo?: number; ladeo?: number };
  cara?: Cara;
  /** balanceo lateral de la cola (radianes; + la mece hacia un lado) */
  cola?: number;
  pataDelI?: Pata; // delanteras
  pataDelD?: Pata;
  pataTrasI?: Pata; // traseras
  pataTrasD?: Pata;
  escala?: number;
};

/** centro de la cabeza del animal en coordenadas de sala (para que la cámara encuadre sola) */
export const cabezaAnimalDe = (tipo: Tipo, pose: PoseAnimal): V3 => {
  const asp: Aspecto | undefined = ASPECTO[tipo];
  const d = MEDIDAS_ANIMAL[asp?.animal?.especie ?? "perro"];
  const e = pose.escala ?? 1;
  const inc = pose.inclina ?? 0;
  const hy = d.cadera + d.alto * 0.55, hz = d.largo * 0.36;
  const local = new THREE.Vector3(0, hy * Math.cos(inc) - hz * Math.sin(inc), hy * Math.sin(inc) + hz * Math.cos(inc));
  local.y += pose.altura ?? 0;
  local.multiplyScalar(e).applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.giro);
  return [pose.pos[0] + local.x, pose.pos[1] + local.y, pose.pos[2] + local.z];
};

/** Animal de cuatro patas (perro, gato, conejo): cuerpo de perfil con 4 patas de palo,
 *  cola y la misma cabeza dibujada del stickman. Solo para `tipo` con `animal` en ASPECTO. */
export const Animal: React.FC<{ tipo: Tipo; pose: PoseAnimal; id?: string }> = ({ tipo, pose, id }) => {
  const m = M();
  const entrada: Aspecto = ASPECTO[tipo] ?? ASPECTO.perro;
  const asp: Aspecto = entrada.animal ? entrada : ASPECTO.perro;
  const an = asp.animal!;
  const d = MEDIDAS_ANIMAL[an.especie];
  const inclina = pose.inclina ?? 0;
  const planW = d.largo + 0.26;
  const planH = d.alto + 0.3;
  const carton = React.useMemo(() => {
    const mb = materialCuerpo();
    mb.uniforms.mapa.value = texCuerpoAnimal(tipo, asp);
    return {
      mb,
      cuerpo: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) { orientaCuerpoAnimal(this, cam); },
    };
  }, [tipo, asp]);
  const matClaro = React.useMemo(() => materialTinta(new THREE.Color(an.claro ?? "#f2e8d8").getHex()), [an.claro]);

  const pata = (x: number, z: number, p: Pata | undefined, key: string) => {
    const q = p ?? { a: 0, k: 0.12 };
    const cadera = new THREE.Vector3(x, d.cadera, z);
    const rodilla = cadera.clone().add(new THREE.Vector3(0, -Math.cos(q.a), Math.sin(q.a)).multiplyScalar(d.seg));
    const s = q.a - (q.k ?? 0.12);
    const pie = rodilla.clone().add(new THREE.Vector3(0, -Math.cos(s), Math.sin(s)).multiplyScalar(d.seg));
    return (
      <group key={key}>
        <Palo a={cadera} b={rodilla} parte="pata" />
        <Junta p={rodilla} parte="pata" />
        <Palo a={rodilla} b={pie} parte="pata" />
        <mesh geometry={GEO.pata} material={m.tinta} position={pie.clone().add(new THREE.Vector3(0, -0.015, 0.05))} scale={[1, 0.7, 1.6]} castShadow userData={{ parte: "pata" }} />
      </group>
    );
  };

  // cola: dos segmentos que ondean con pose.cola (balanceo lateral)
  const wag = pose.cola ?? 0;
  const base = new THREE.Vector3(0, d.cadera + d.alto * 0.22, -d.largo * 0.44);
  const dir1 = new THREE.Vector3(Math.sin(wag) * 0.5, Math.sin(d.colaSube) * 0.75 - 0.12, -Math.cos(d.colaSube) * 0.85).normalize();
  const mid = base.clone().add(dir1.clone().multiplyScalar(d.cola * 0.58));
  const dir2 = dir1.clone().add(new THREE.Vector3(Math.sin(wag) * 0.45, 0.3, 0)).normalize();
  const tip = mid.clone().add(dir2.multiplyScalar(d.cola * 0.42));

  return (
    <group position={[pose.pos[0], pose.pos[1] + (pose.altura ?? 0), pose.pos[2]]} rotation={[0, pose.giro, 0]} scale={pose.escala ?? 1} userData={{ actor: id ?? tipo }}>
      <group rotation={[0, 0, pose.rodar ?? 0]}>
      <group rotation={[inclina, 0, 0]}>
        {/* cuerpo invisible horizontal (sombra y choques del revisor) */}
        <mesh geometry={GEO.cuerpo} material={m.fantasma} position={[0, d.cadera * 0.85, 0]} rotation={[Math.PI / 2, 0, 0]} scale={escalaFantasmaAnimal(d)} castShadow userData={{ parte: "cuerpo" }} />
        {/* el cuerpo dibujado (perfil) */}
        <group position={[0, planH / 2, 0]}>
          <mesh geometry={geoCuerpoAnimal(planW, planH)} material={carton.mb} frustumCulled={false} onBeforeRender={carton.cuerpo} />
        </group>
        {pata(-0.1, d.largo * 0.34, pose.pataDelI, "pDelI")}
        {pata(0.1, d.largo * 0.34, pose.pataDelD, "pDelD")}
        {pata(-0.1, -d.largo * 0.34, pose.pataTrasI, "pTrasI")}
        {pata(0.1, -d.largo * 0.34, pose.pataTrasD, "pTrasD")}
        <Palo a={base} b={mid} parte="cola" r={d.colaGrosor} />
        <Palo a={mid} b={tip} parte="cola" r={d.colaGrosor * 0.75} />
        {an.especie === "conejo" && <mesh geometry={GEO.pata} material={matClaro} position={tip} scale={[1.5, 1.5, 1.5]} castShadow />}
        <CabezaDibujo tipo={tipo} asp={asp} cara={pose.cara ?? "normal"} pos={[0, d.cadera + d.alto * 0.55, d.largo * 0.36]} cabeza={pose.cabeza} escala={d.cabeza} />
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

/** respiración del animal: balanceo suave, cabeza y cola según la semilla (como vivo() pero para PoseAnimal) */
export const vivoAnimal = (pose: PoseAnimal, t: number, semilla = 0): PoseAnimal => {
  const s = semilla * 1.7;
  const cab = pose.cabeza ?? {};
  const parpa = (t * 0.37 + semilla * 0.21) % 1 < 0.035;
  return {
    ...pose,
    inclina: (pose.inclina ?? 0) + 0.015 * Math.sin(t * 1.7 + s),
    cabeza: { ...cab, ladeo: (cab.ladeo ?? 0) + 0.04 * Math.sin(t * 0.8 + s), giro: (cab.giro ?? 0) + 0.05 * Math.sin(t * 0.6 + s * 2), cabeceo: (cab.cabeceo ?? 0) + 0.02 * Math.sin(t * 2.1 + s) },
    cola: (pose.cola ?? 0) + 0.14 * Math.sin(t * 2.6 + s),
    cara: parpa && (pose.cara ?? "normal") === "normal" ? "parpadeo" : pose.cara,
  };
};

/** animal sentado (perro/gato en nalgas, frente erguido): el cuerpo se echa atrás con pose.inclina
 *  (pivota en el suelo), las delanteras quedan verticales y las traseras dobladas bajo el cuerpo */
export const sentadoAnimal = (): Partial<PoseAnimal> => ({
  inclina: -0.5,
  altura: -0.1,
  // las delanteras compensan el pitch (a = inclina) para quedar verticales y llegar al suelo
  pataDelI: { a: -0.5, k: 0.1 },
  pataDelD: { a: -0.5, k: 0.1 },
  pataTrasI: { a: 1.25, k: 2.2 },
  pataTrasD: { a: 1.2, k: 2.15 },
  cabeza: { cabeceo: 0.25 },
});
/** animal acostado de lado (durmiendo): el cuerpo baja al suelo con pose.altura, las patas se
 *  estiran a lo largo del piso (delanteras adelante, traseras atrás) y la cabeza descansa */
export const acostadoAnimal = (): Partial<PoseAnimal> => ({
  altura: -0.36,
  inclina: 0.08,
  pataDelI: { a: 1.35, k: 0.1 },
  pataDelD: { a: 1.35, k: 0.1 },
  pataTrasI: { a: -1.3, k: 0.15 },
  pataTrasD: { a: -1.3, k: 0.15 },
  cabeza: { cabeceo: 0.35, ladeo: 0.15 },
  cola: 0.3,
});
/** animal echado panza arriba (jugando, tumbado de espaldas): pose.rodar lo gira sobre su eje largo
 *  hasta poner la panza al cielo; altura lo sube para que el lomo quede en el suelo y la cabeza
 *  y las patas queden en el aire */
export const echaAnimal = (): Partial<PoseAnimal> => ({
  rodar: Math.PI,
  altura: 0.78,
  inclina: 0.06,
  pataDelI: { a: 0.5, k: 0.4 },
  pataDelD: { a: 0.35, k: 0.3 },
  pataTrasI: { a: -0.45, k: 0.45 },
  pataTrasD: { a: -0.3, k: 0.35 },
  cabeza: { cabeceo: -0.3 },
  cola: 0.5,
});
/** ciclo de trote del animal: las diagonales se mueven juntas (delantera izq + trasera der, y viceversa) */
export const andarAnimal = (fase: number, fuerza = 1): Partial<PoseAnimal> => {
  const s = Math.sin(fase * Math.PI * 2) * fuerza;
  const c = Math.cos(fase * Math.PI * 2);
  const rodilla = (cc: number) => Math.max(0, -cc) * 0.55 * fuerza + 0.1;
  return {
    pataDelI: { a: 0.45 * s, k: rodilla(c) },
    pataTrasD: { a: 0.45 * s, k: rodilla(-c) },
    pataDelD: { a: -0.45 * s, k: rodilla(-c) },
    pataTrasI: { a: -0.45 * s, k: rodilla(c) },
    inclina: 0.025 * fuerza,
  };
};
