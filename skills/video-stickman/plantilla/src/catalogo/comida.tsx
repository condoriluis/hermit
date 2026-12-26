import React from "react";
import * as THREE from "three";
import { V3 } from "../base";
import { TINTA, linea, pinta, rect, una } from "./piezas";

/**
 * Catálogo · la comida que hay que reconocer a la primera, también en un aspecto de pocos colores: cada una se lee por su
 * silueta y por la tinta de su dibujo, no por su color. Un pan redondo con un remate arriba es un tomate.
 *   Barra: tumbada a lo largo de x, sobre y = 0 · Cebolla, Limon y Fruta: por su centro
 */
const perfil = (pts: [number, number][], seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

// el pan: un huso de puntas romas, tumbado, con la base plana
const geoBarra = una(() => {
  const g = perfil(Array.from({ length: 17 }, (_, i) => { const u = -1 + i / 8; return [Math.max(0.0001, Math.pow(1 - Math.pow(Math.abs(u), 3.2), 0.62)), u * 0.5]; }), 32);
  g.rotateZ(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-0.62, p.getY(i)));
  g.computeVertexNormals();
  return g;
});
/** la corteza, más oscura que la miga, y los cortes al sesgo por los que asoma: van arriba, en u = 0,75 */
const corteza = (cortes: number) => pinta(1024, 512, (c) => {
  rect(c, 0, 0, 1024, 512, "#735817", 0);
  c.fillStyle = "#8f6d1f"; c.fillRect(520, 40, 496, 432);
  const paso = 400 / cortes, g = paso * 0.62;
  for (let i = 0; i < cortes; i++) {
    const y = 256 + (i - (cortes - 1) / 2) * paso;
    c.beginPath(); c.moveTo(590, y + paso * 0.45); c.bezierCurveTo(640, y + paso * 0.45 - g, 800, y - paso * 0.1 - g, 946, y - paso * 0.45); c.bezierCurveTo(896, y - paso * 0.45 + g, 736, y + paso * 0.1 + g, 590, y + paso * 0.45);
    c.fillStyle = "#fff4d6"; c.fill(); c.strokeStyle = TINTA; c.lineWidth = 16; c.stroke();
  }
});
const tx = una(() => ({
  barra: corteza(4),
  bollo: corteza(3),
  cebolla: pinta(512, 256, (c) => { rect(c, 0, 0, 512, 256, "#b0688c", 0); for (let x = 0; x < 512; x += 64) linea(c, [[x + 32, 0], [x + 18, 128], [x + 32, 256]], TINTA, 7); }),
}));
/** un pan alargado: `l` de largo y `r` de medio grueso. Corto y gordo es un bollo; largo, una barra */
export const Barra: React.FC<{ p: V3; l?: number; r?: number; rot?: V3 }> = ({ p, l = 0.6, r = 0.105, rot = [0, 0, 0] }) => (
  <group position={p} rotation={rot}>
    <mesh userData={{ curva: true }} geometry={geoBarra()} position={[0, r * 0.62, 0]} scale={[l, r, r * 1.12]} castShadow receiveShadow><meshStandardMaterial map={l / r > 4.5 ? tx().barra : tx().bollo} roughness={0.9} /></mesh>
  </group>
);

const geoCebolla = una(() => perfil([[0.0001, -0.92], [0.5, -0.8], [0.95, -0.35], [1, 0.05], [0.72, 0.55], [0.26, 0.85], [0.12, 1.25], [0.17, 1.6], [0.0001, 1.5]]));
/** una cebolla: panza baja, cuello seco y las rayas de su piel */
export const Cebolla: React.FC<{ p: V3; r: number; rot?: V3 }> = ({ p, r, rot }) => (
  <mesh userData={{ curva: true }} geometry={geoCebolla()} position={p} rotation={rot} scale={r} castShadow receiveShadow><meshStandardMaterial map={tx().cebolla} roughness={0.7} /></mesh>
);
const geoLimon = una(() => perfil([[0.0001, -1.42], [0.16, -1.34], [0.26, -1.08], [0.72, -0.74], [0.98, -0.2], [0.98, 0.2], [0.72, 0.74], [0.26, 1.08], [0.16, 1.34], [0.0001, 1.42]]));
/** un limón: sus dos puntas lo separan de una pelota */
export const Limon: React.FC<{ p: V3; r: number; rot?: V3 }> = ({ p, r, rot }) => (
  <mesh userData={{ curva: true }} geometry={geoLimon()} position={p} rotation={rot} scale={r} castShadow receiveShadow><meshStandardMaterial color={0xf0d24a} roughness={0.6} /></mesh>
);

/* la fruta: la manzana y la pera, por su silueta y su rabo; la naranja, por el ombligo y los poros */
const RABO: [number, number][] = [[0.055, 0], [0.055, 0.42], [0.0001, 0.44]];
const rabo = (y: number) => RABO.map(([r, a]): [number, number] => [r, y + a]);
const geoFruta = una(() => ({
  manzana: perfil([[0.0001, -0.8], [0.3, -0.92], [0.78, -0.66], [1.02, -0.05], [0.96, 0.45], [0.62, 0.8], [0.3, 0.78], ...rabo(0.62)], 24),
  pera: perfil([[0.0001, -0.92], [0.45, -0.88], [0.92, -0.45], [0.94, -0.05], [0.66, 0.4], [0.44, 0.8], [0.34, 1.1], [0.16, 1.24], ...rabo(1.18)], 24),
  naranja: new THREE.SphereGeometry(1, 20, 14),
}));
const pielFruta = una(() => {
  const conRabo = (color: string, desde: number) => pinta(128, 256, (c) => { rect(c, 0, 0, 128, 256, color, 0); rect(c, 0, 0, 128, 256 * (1 - desde), TINTA, 0); });
  return {
    manzana: conRabo("#d5382c", 0.78),
    pera: conRabo("#a9c04a", 0.82),
    naranja: pinta(256, 128, (c) => { rect(c, 0, 0, 256, 128, "#ee8428", 0); rect(c, 0, 0, 256, 7, TINTA, 0); for (let i = 0; i < 22; i++) { c.fillStyle = TINTA; c.beginPath(); c.arc((i * 61) % 256, 26 + ((i * 37) % 84), 2.2, 0, 7); c.fill(); } }),
  };
});
export const Fruta: React.FC<{ cual: "manzana" | "pera" | "naranja"; p: V3; r: number; rot?: V3 }> = ({ cual, p, r, rot }) => (
  <mesh userData={{ curva: true }} geometry={geoFruta()[cual]} position={p} rotation={rot} scale={r} castShadow receiveShadow><meshStandardMaterial map={pielFruta()[cual]} roughness={0.55} /></mesh>
);
