/** Las piezas que usan todos los gigantes: vigas, sogas, flechas, rachas y lo que se pinta con ellas. En metros. */
import * as THREE from "three";
import { piel, Pieza, tubo, type P3, type Pinta } from "../mundo/motor.ts";

export const ACERO: Pinta = { c: "#ffffff", z: 1, r: 0.48, m: 0.12 };
export const ASFALTO: Pinta = { c: "#565b63", r: 0.93 };
export const CONCRETO: Pinta = { c: "#c9c2b4", r: 0.95 };
export const CLARO: Pinta = { c: "#f5f1e6", r: 0.7 };
export const METAL: Pinta = { c: "#b4bcc4", r: 0.3, m: 0.85 };

/** Una viga entre dos puntos. */
export function viga(p: Pieza, a: P3, b: P3, w: number, h: number, c: Pinta = ACERO) {
  const [A, B] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
  const d = B.clone().sub(A);
  const g = new THREE.BoxGeometry(w, h, d.length());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.clone().normalize()));
  p.pon(g, c, A.add(B).multiplyScalar(0.5).toArray() as P3);
}

/** Un metro de soga de acero de radio 1: se le ven los cordones, que giran media vuelta. */
export function soga(hilos = 7): THREE.BufferGeometry {
  const an: P3[][] = [];
  const n = hilos * 6;
  for (let i = 0; i <= 12; i++) an.push([...Array(n).keys()].map((k) => { const a = (k / n) * Math.PI * 2; const r = 0.86 + 0.14 * Math.sqrt(Math.abs(Math.sin((a * hilos) / 2))); const g = a + ((i / 12) * Math.PI * 2 * 3) / hilos; return [Math.cos(g) * r, i / 12 - 0.5, Math.sin(g) * r] as P3; }));
  return new Pieza().pon(piel(an, true, false), { ...METAL, c: "#ffffff", z: 1 }).junta();
}
/** Una racha de viento: un trazo de cuatro metros que se afina en las puntas y se riza. Va hacia +x. */
export function racha(): THREE.BufferGeometry {
  const ps: P3[] = [[-3, 0, 0], [-1.2, 0.1, 0], [0.6, -0.04, 0], [1.8, 0.16, 0], [2.4, 0.62, 0.05], [2.05, 0.95, 0.1], [1.66, 0.7, 0.1]];
  return new Pieza().pon(tubo(ps, [[0.004, 0.004], [0.04, 0.02], [0.052, 0.026], [0.052, 0.026], [0.045, 0.024], [0.034, 0.02], [0.006, 0.006]], 8, 6), { c: "#ffffff", r: 0.6, emi: 10.9 }).junta();
}
/** Una flecha gruesa que mira a −y, plana de frente a +z: para decir hacia dónde va una fuerza. */
export function flecha(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (const [i, [x, y]] of ([[0, -1], [0.95, 0], [0.42, 0], [0.42, 0.9], [-0.42, 0.9], [-0.42, 0], [-0.95, 0]] as [number, number][]).entries()) if (i) s.lineTo(x, y); else s.moveTo(x, y);
  return new Pieza().pon(new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), { c: "#ffffff", z: 1, r: 0.4, emi: 11.3 }).junta();
}
