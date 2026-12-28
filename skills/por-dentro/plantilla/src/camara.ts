/** La cámara: gira alrededor del objeto y se acerca lo justo para que lo que cuenta llene su hueco del cuadro. */
import type { V3 } from "./formas.ts";

/** `az` y `el`, los grados con que se mira (0, 0 es de frente); `fov`, el alto del campo; `hueco`, dónde cae lo encuadrado. */
export type Mira = { az: number; el: number; fov: number };
export type Hueco = { x: number; y: number; w: number; h: number }; // en partes del cuadro, desde arriba a la izquierda
export type Camara = { pos: V3; der: V3; arr: V3; ade: V3; fov: number };

const RAD = Math.PI / 180;
const punto = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function ejes({ az, el }: Mira): { der: V3; arr: V3; ade: V3 } {
  const [ca, sa, ce, se] = [Math.cos(az * RAD), Math.sin(az * RAD), Math.cos(el * RAD), Math.sin(el * RAD)];
  return { der: [ca, 0, -sa], arr: [-sa * se, ce, -ca * se], ade: [-sa * ce, -se, -ca * ce] };
}

/** La cámara que mete esos puntos en el hueco, lo más grande que quepan. */
export function encuadra(ps: V3[], mira: Mira, hueco: Hueco, aspecto: number): Camara {
  const { der, arr, ade } = ejes(mira);
  const ty = Math.tan((mira.fov * RAD) / 2);
  const tx = ty * aspecto;
  // En la cámara, el hueco es un tronco de pirámide inclinado: cada lado da una recta que ningún punto debe cruzar.
  const [u0, u1] = [(hueco.x * 2 - 1) * tx, ((hueco.x + hueco.w) * 2 - 1) * tx];
  const [v0, v1] = [(1 - (hueco.y + hueco.h) * 2) * ty, (1 - hueco.y * 2) * ty];
  const q = ps.map((p): V3 => [punto(p, der), punto(p, arr), punto(p, ade)]);
  // Con la cámara en (cx, cy, cz): u0 <= (x - cx) / (z - cz) <= u1.
  const lado = (e: 0 | 1, a: number, b: number) => ({ min: Math.min(...q.map((p) => p[e] - a * p[2])), max: Math.max(...q.map((p) => p[e] - b * p[2])) });
  const [h, v] = [lado(0, u0, u1), lado(1, v0, v1)];
  // cx <= min(x - u0 z) + u0 cz  y  cx >= max(x - u1 z) + u1 cz: se tocan los dos cuando cz vale esto.
  const czh = (h.min - h.max) / (u1 - u0);
  const czv = (v.min - v.max) / (v1 - v0);
  const cz = Math.min(czh, czv);
  const cx = (h.min + u0 * cz + h.max + u1 * cz) / 2;
  const cy = (v.min + v0 * cz + v.max + v1 * cz) / 2;
  const pos = [0, 1, 2].map((e) => der[e] * cx + arr[e] * cy + ade[e] * cz) as V3;
  return { pos, der, arr, ade, fov: mira.fov };
}

/** Dónde cae un punto, en partes del cuadro, y a qué distancia está. */
export function proyecta(c: Camara, p: V3, aspecto: number): [number, number, number] {
  const d: V3 = [p[0] - c.pos[0], p[1] - c.pos[1], p[2] - c.pos[2]];
  const z = punto(d, c.ade);
  const t = Math.tan((c.fov * RAD) / 2);
  return [0.5 + punto(d, c.der) / (z * t * aspecto) / 2, 0.5 - punto(d, c.arr) / (z * t) / 2, z];
}
