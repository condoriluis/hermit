/**
 * El puente colgante: sus medidas, cómo se mueve y dónde queda cada punto suyo mientras se mueve. Sin dibujar nada: lo usan
 * las piezas, las cámaras y las pruebas. En metros; el camino va a lo largo de z, con el centro del claro en z = 0.
 */
import * as THREE from "three";
import { lerp, lim, suave } from "../mundo/cuentas.ts";
import { mat, type P3 } from "../mundo/motor.ts";

/** Las medidas de un puente. `medio`: lo que va del centro del camino a sus cables. */
export type Medidas = { claro: number; lado: number; y: number; medio: number; cima: number; valle: number; paso: number; tramo: number; /** Lo que sube el camino al centro del claro. */ comba?: number };
export const PUENTE: Medidas = { claro: 640, lado: 208, y: 52, medio: 12.7, cima: 138, valle: 62, paso: 16, tramo: 8 };
/** El de un solo carril por sentido, angosto y sin armadura. */
export const ANGOSTO: Medidas = { claro: 640, lado: 208, y: 52, medio: 6.2, cima: 126, valle: 60, paso: 16, tramo: 8 };

/**
 * Cómo va en un instante. `lado`: lo que se corre de lado el centro del claro. `sube`: la ola de arriba abajo y cuántas medias
 * ondas caben en el claro. `tuerce`: lo que gira el camino, con el centro quieto, como giró el de 1940. `ladea`: lo que se
 * inclina al irse de lado.
 */
export type Mueve = { lado: number; sube?: number; ondas?: number; tuerce?: number; ladea?: number };
export const QUIETO: Mueve = { lado: 0 };

/** La forma del movimiento a lo largo: nada en las torres y lo más en el centro. */
const arco = (q: Medidas, z: number) => {
  const c = q.claro / 2;
  if (Math.abs(z) <= c) return Math.cos((Math.PI * z) / q.claro);
  const u = (Math.abs(z) - c) / q.lado;
  return u < 1 ? -0.16 * Math.sin(Math.PI * u) : 0;
};
const onda = (q: Medidas, z: number, n: number) => (Math.abs(z) < q.claro / 2 ? Math.sin((Math.PI * n * (z + q.claro / 2)) / q.claro) : 0);

/** Lo que está a `x` del eje y `y` sobre el camino en `z`, con el puente movido. */
export class Forma {
  constructor(public q: Medidas, public m: Mueve) {}
  eje(z: number): { x: number; y: number; rueda: number } {
    const { q, m } = this;
    const a = arco(q, z);
    const comba = (q.comba ?? 4.5) * (1 - lim(Math.abs(z) / (q.claro / 2)) ** 2);
    return { x: m.lado * a, y: q.y + comba + (m.sube ?? 0) * onda(q, z, m.ondas ?? 4), rueda: (m.ladea ?? 0) * a + (m.tuerce ?? 0) * onda(q, z, 2) };
  }
  /** El marco del camino en `z`: lo que se ponga en él va con el puente. */
  en(z: number, x = 0, y = 0): THREE.Matrix4 {
    const [a, b, c] = [this.eje(z), this.eje(z - 0.5), this.eje(z + 0.5)];
    return mat(a.x, a.y, z, Math.atan(c.x - b.x), 1, -Math.atan(c.y - b.y), a.rueda).multiply(mat(x, y, 0));
  }
  punto(x: number, y: number, z: number): P3 {
    return new THREE.Vector3(0, 0, 0).applyMatrix4(this.en(z, x, y)).toArray() as P3;
  }
  /** Dónde pasa el cable del lado `s` en `z`: cuelga de las torres y sigue al camino, más cuanto más cerca le queda. */
  cable(s: number, z: number): P3 {
    const { q } = this;
    const c = q.claro / 2;
    const u = Math.abs(z) / c;
    const quieto = u <= 1 ? lerp(q.valle, q.cima, u * u) : lerp(q.cima, q.y - 3, ((Math.abs(z) - c) / q.lado) ** 0.92);
    const e = this.eje(z);
    const k = u <= 1 ? 1 - 0.62 * suave(3, 60, quieto - q.y) : 0.5;
    const firme = this.q.y + (q.comba ?? 4.5) * (1 - Math.min(1, u) ** 2);
    return [s * q.medio + e.x * k, quieto + (e.y - firme) * (u <= 1 ? 0.8 : 0) + s * -Math.sin(e.rueda) * q.medio * 0.8, z];
  }
  /** De dónde se agarra el tirante al camino. */
  agarre(s: number, z: number): P3 {
    return this.punto(s * this.q.medio, 0.1, z);
  }
}
