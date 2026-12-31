// El encuadre de cada toma, sin adivinar: la cámara más cercana que deja todo lo que la toma tiene que enseñar (objetos
// 3D con su radio y tarjetas 2D con su tamaño en px) dentro de la zona útil: en vertical, entre el texto de arriba (o
// el índice) y el perro; en horizontal, arriba a la izquierda del texto y del personaje (`ZONA.escena` en tema.ts).
// El director (src/director/guion.ts) arma las TOMAS y saca de ellas los PLANOS con `planosDe`: la cámara no se copia a
// mano, y al cambiar una toma su plano cambia solo.
import * as THREE from "three";
import { ANCHO, ALTO, ZONA } from "../tema";
import { centrar, FOV, Plano, proyectar, V3 } from "./camara";

/** Algo que la toma tiene que enseñar: un objeto 3D (`r`, su radio) o una tarjeta 2D clavada en el mundo (`caja`, su
 * tamaño en px como en EnMundo, qué punto de la caja va en `p` y cuánto se corre; con `junto`, va al lado de algo de ese
 * radio, en metros). Con `medio`, el objeto se mide por su silueta (la mitad de su ancho y de su alto, en metros) y no por
 * una esfera. */
export type Cosa = { n: string; p: V3; r?: number; medio?: [number, number]; caja?: { w: number; h: number; origen?: [number, number]; desplaza?: [number, number]; junto?: number } };

/** Lo que separa una tarjeta de la cosa que tiene al lado (px). */
const AIRE = 44;
/** Cuánto se corre a la derecha una tarjeta que va al lado de algo de `junto` metros de radio, a `prof` metros de la cámara. */
export const alLado = (junto: number, prof: number, fov = FOV) => junto * k(prof, fov) + AIRE;

/**
 * Una toma por idea: desde `en` la cámara va (en `dura` cuadros, 30 por omisión) a ver sus `cosas` desde el azimut `az`
 * (0 es de frente desde +z, positivo desde la derecha) y la elevación `el` (cuánto desde arriba). `arriba`, dónde
 * empieza la zona útil (575 si hay un índice fijo arriba); `lejos`, cuánto más lejos que la distancia justa (1.3 deja
 * aire); `derecha`, hasta dónde llega la zona si no es hasta el personaje. `deriva`, `arco` y `fov`, como en `Plano`.
 */
export type Toma = { n: string; en: number; dura?: number; az: number; el: number; arriba?: number; abajo?: number; derecha?: number; cosas: Cosa[]; lejos?: number; deriva?: number; arco?: V3; fov?: number; empuja?: number; grua?: number };

/** Si hay un índice fijo arriba (1 · 2 · 3), lo de arriba empieza debajo de él: `arriba: INDICE`. */
export const INDICE = ZONA.indice;

const k = (d: number, fov = FOV) => ALTO / 2 / Math.tan((fov * Math.PI) / 360) / d;

export const camaraFija = (pos: THREE.Vector3, mira: THREE.Vector3, fov = FOV) => {
  const cam = new THREE.PerspectiveCamera(fov, ANCHO / ALTO, 0.05, 400);
  cam.position.copy(pos);
  cam.lookAt(mira);
  centrar(cam);
  cam.updateMatrixWorld();
  return cam;
};

/** La caja en pantalla de una cosa: [x0, y0, x1, y1]. */
export const cajaDe = (cam: THREE.PerspectiveCamera, c: Cosa) => {
  const p = proyectar(cam, c.p);
  if (c.caja) {
    const { w, h, origen = [0.5, 0.5], desplaza = [0, 0], junto } = c.caja;
    const x0 = p.x + desplaza[0] + (junto ? alLado(junto, p.prof, cam.fov) : 0) - origen[0] * w;
    const y0 = p.y + desplaza[1] - origen[1] * h;
    return [x0, y0, x0 + w, y0 + h];
  }
  if (c.medio) {
    // Mirado desde arriba, a lo alto se le suma lo que se ve de su fondo.
    const de = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).y;
    const m = k(p.prof, cam.fov);
    const [w, h] = [c.medio[0] * m, (c.medio[1] * de + c.medio[0] * Math.sqrt(Math.max(0, 1 - de * de))) * m];
    return [p.x - w, p.y - h, p.x + w, p.y + h];
  }
  const rpx = (c.r ?? 0) * k(p.prof, cam.fov);
  return [p.x - rpx, p.y - rpx, p.x + rpx, p.y + rpx];
};

const todo = (cam: THREE.PerspectiveCamera, cosas: Cosa[]) =>
  cosas.map((c) => cajaDe(cam, c)).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);

/** La zona útil de una toma (en vertical, x de 90 a 990 e y de 500 a 1320). */
export const zona = (t: Toma) => ({ x0: ZONA.escena.izquierda, x1: t.derecha ?? ZONA.escena.derecha, y0: t.arriba ?? ZONA.escena.arriba + 30, y1: (t.abajo ?? ZONA.escena.abajo) - 70 });

const r2 = (v: THREE.Vector3) => v.toArray().map((x) => Math.round(x * 100) / 100) as V3;

/** La cámara de una toma: `pos`, `mira` y a qué distancia quedó. */
export const encuadra = (t: Toma): { pos: V3; mira: V3; d: number } => {
  // Un margen de 20 px: la cámara respira unos centímetros y, de cerca, eso mueve el cuadro (nuevo-9).
  const z0 = zona(t);
  const z = { x0: z0.x0 + 20, x1: z0.x1 - 20, y0: z0.y0 + 20, y1: z0.y1 - 20 };
  const fov = t.fov ?? FOV;
  const a = (t.az * Math.PI) / 180;
  const e = (t.el * Math.PI) / 180;
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const mira = t.cosas.reduce((s, c) => s.add(new THREE.Vector3(...c.p)), new THREE.Vector3()).divideScalar(t.cosas.length);
  let d = 10;
  for (let vuelta = 0; vuelta < 6; vuelta++) {
    let [lo, hi] = [1.2, 80];
    for (let i = 0; i < 40; i++) {
      d = (lo + hi) / 2;
      const [x0, y0, x1, y1] = todo(camaraFija(mira.clone().add(dir.clone().multiplyScalar(d)), mira, fov), t.cosas);
      if (x1 - x0 <= z.x1 - z.x0 && y1 - y0 <= z.y1 - z.y0) hi = d;
      else lo = d;
    }
    d = hi * (t.lejos ?? 1);
    const cam = camaraFija(mira.clone().add(dir.clone().multiplyScalar(d)), mira, fov);
    const [x0, y0, x1, y1] = todo(cam, t.cosas);
    const dx = (x0 + x1) / 2 - (z.x0 + z.x1) / 2;
    const dy = (y0 + y1) / 2 - (z.y0 + z.y1) / 2;
    const derecha = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const arriba = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    mira.add(derecha.multiplyScalar(dx / k(d, fov))).add(arriba.multiplyScalar(-dy / k(d, fov)));
  }
  const pos = mira.clone().add(dir.multiplyScalar(d));
  return { pos: r2(pos), mira: r2(mira), d };
};

/** Los planos de la cámara, uno por toma. */
export const planosDe = (tomas: Toma[]): Plano[] =>
  tomas.map((t) => {
    const { pos, mira } = encuadra(t);
    return { en: t.en, pos, mira, dura: t.dura, deriva: t.deriva, arco: t.arco, fov: t.fov, empuja: t.empuja, grua: t.grua };
  });
