import React from "react";
import * as THREE from "three";
import { V3, hash, pop } from "../base";
import type { ObjetoFicha } from "../ficha";
import { Saco } from "./antiguedades";
import { Barra, Cebolla, Limon } from "./comida";
import { Bola, C2, Cil, TINTA, linea, pinta, rect, una } from "./piezas";
import { Caja } from "./utileria";

/**
 * Catálogo · COSAS sueltas: lo que la historia nombra y alguien lleva o deja en un sitio (`objetos` de la ficha). Van algo
 * más grandes que de verdad, como la cabeza de los personajes, para que se lean en un teléfono. Cada una se apoya en
 * y = 0: `pos` es donde descansa (el tablero de una mesa está a 0,8; `LUGARES.md` da los demás). La cámara las mira por su `id`.
 */
const renglones = (c: C2, x: number, y: number, w: number, n: number, paso: number) => {
  for (let i = 0; i < n; i++) linea(c, [[x, y + i * paso], [x + w * (i === n - 1 ? 0.55 : 0.92 + 0.08 * hash(i)), y + i * paso]], "#7a7264", 6);
};
const tx = una(() => ({
  lata: pinta(512, 160, (c) => { rect(c, 0, 0, 512, 160, "#b8412f", 0); for (let x = 32; x < 512; x += 64) { c.fillStyle = "#f0d9a4"; c.beginPath(); c.arc(x, 80, 21, 0, 7); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 4; c.stroke(); for (let i = 0; i < 4; i++) { c.fillStyle = "#6b3a22"; c.beginPath(); c.arc(x - 9 + (i % 2) * 17, 72 + (i > 1 ? 15 : 0), 4, 0, 7); c.fill(); } } rect(c, -5, 0, 522, 16, "#f0d9a4", 4); rect(c, -5, 144, 522, 16, "#f0d9a4", 4); }),
  // la cara de una moneda: su canto rayado, un aro y un ramo; sin él, vista de lejos es una tapa
  moneda: pinta(128, 128, (c) => { rect(c, 0, 0, 128, 128, "#e3b23c", 0); for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; linea(c, [[64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56], [64 + Math.cos(a) * 64, 64 + Math.sin(a) * 64]], TINTA, 3); } c.strokeStyle = TINTA; c.lineWidth = 6; c.beginPath(); c.arc(64, 64, 48, 0, 7); c.stroke(); linea(c, [[52, 46], [66, 36], [66, 92]], TINTA, 12); linea(c, [[50, 92], [82, 92]], TINTA, 10); }),
  papel: pinta(256, 340, (c) => { rect(c, 0, 0, 256, 340, "#f6efdc", 6); rect(c, 34, 34, 120, 16, "#3a332a", 0); renglones(c, 34, 84, 188, 8, 27); }),
  sobre: pinta(340, 230, (c) => { rect(c, 0, 0, 340, 230, "#ead9b4", 6); linea(c, [[4, 6], [170, 128], [336, 6]], TINTA, 6); c.fillStyle = "#b8362c"; c.beginPath(); c.arc(170, 126, 24, 0, 7); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 5; c.stroke(); }),
}));

const ORO = 0xe3b23c;
const Hoja: React.FC<{ map: THREE.Texture; w: number; h: number }> = ({ map, w, h }) => (
  <mesh position={[0, h / 2, 0]} rotation={[-0.16, 0, 0]} castShadow><boxGeometry args={[w, h, 0.012]} /><meshStandardMaterial map={map} roughness={0.9} /></mesh>
);
const Moneda: React.FC<{ p: V3; r?: number; k?: number; rot?: V3 }> = ({ p, r = 0.062, k = 0, rot = [0, hash(k) * 6, 0] }) => (
  <group position={p} rotation={rot}>
    <Cil p={[0, 0, 0]} r={r} h={0.022} color={k % 3 ? ORO : 0xf2cd62} metal={0.35} rough={0.4} lados={28} />
    <mesh position={[0, 0.0125, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[r * 0.94, 28]} /><meshStandardMaterial map={tx().moneda} roughness={0.5} /></mesh>
  </group>
);
/** el montón de `panes`: x, y, z, largo, grueso, giro y lo que se inclina. De abajo arriba; las últimas, apoyadas en la caja */
const MONTON: [number, number, number, number, number, number, number][] = [
  [-0.36, 0.1, 0.2, 0.36, 0.11, 0.2, 0], [0, 0.1, 0.22, 0.38, 0.11, -0.15, 0], [0.36, 0.1, 0.2, 0.36, 0.11, 0.25, 0], [-0.26, 0.1, -0.1, 0.56, 0.11, 0.1, 0], [0.28, 0.1, -0.12, 0.56, 0.11, -0.12, 0],
  [-0.3, 0.24, 0.14, 0.4, 0.11, 0.5, 0.1], [0.06, 0.25, 0.17, 0.38, 0.115, -0.35, 0], [0.34, 0.24, 0.1, 0.38, 0.11, 0.45, -0.14], [-0.12, 0.25, -0.14, 0.58, 0.105, -0.1, 0.05], [0.3, 0.25, -0.18, 0.44, 0.11, 0.2, 0],
  [-0.17, 0.38, 0.08, 0.4, 0.115, 0.25, 0.12], [0.18, 0.38, 0.08, 0.4, 0.115, -0.4, -0.1], [0.04, 0.39, -0.16, 0.56, 0.105, 0.12, 0],
  [0, 0.52, 0.02, 0.42, 0.12, 0.3, 0.05],
  [-0.52, 0.24, 0.02, 0.62, 0.09, 0.35, 0.95], [0.53, 0.22, 0.06, 0.6, 0.09, -0.3, -0.9],
];
const PIEZAS = {
  /** una lata de galletas, cerrada */
  lata: { tam: 0.9, alto: 0.3, dibuja: () => (
    <group>
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow><cylinderGeometry args={[0.27, 0.27, 0.28, 36]} /><meshStandardMaterial map={tx().lata} roughness={0.5} /></mesh>
      <Cil p={[0, 0.3, 0]} r={0.285} h={0.05} color={0xe8cf98} lados={36} />
    </group>) },
  /** la misma lata, destapada y llena de monedas, con la tapa apoyada al lado */
  lataMonedas: { tam: 1.15, alto: 0.34, dibuja: () => (
    <group>
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow><cylinderGeometry args={[0.27, 0.27, 0.28, 36]} /><meshStandardMaterial map={tx().lata} roughness={0.5} /></mesh>
      {Array.from({ length: 26 }, (_, i) => { const a = i * 2.4, r = 0.045 * Math.sqrt(i); return <Moneda key={i} k={i} p={[Math.cos(a) * r, 0.32 - r * 0.22 + 0.012 * hash(i), Math.sin(a) * r]} rot={[hash(i) * 0.7 - 0.35, 0, hash(i + 9) * 0.7 - 0.35]} />; })}
      <Cil p={[0.43, 0.27, 0.02]} r={0.285} h={0.05} color={0xe8cf98} lados={36} rot={[0, 0, 1.15]} />
      {[[-0.4, 0.2], [-0.33, 0.31], [0.16, 0.38]].map(([x, z], i) => <Moneda key={`m${i}`} k={i} p={[x, 0.013, z]} />)}
    </group>) },
  /** doce monedas contadas, en 3 filas de 4: se pueden contar en pantalla */
  monedas: { tam: 0.8, alto: 0.04, dibuja: () => (
    <group>{Array.from({ length: 12 }, (_, i) => <Moneda key={i} k={i} r={0.082} p={[-0.285 + (i % 4) * 0.19 + 0.014 * hash(i), 0.012, -0.19 + Math.floor(i / 4) * 0.19 + 0.014 * hash(i + 5)]} rot={[0, hash(i) * 0.5 - 0.25, 0]} />)}</group>) },
  /** el cajón de la caja de `tienda`, abierto y casi vacío: va donde está la caja, con su mismo giro (LUGARES.md) */
  cajon: { tam: 1.05, alto: 0.3, dibuja: () => (
    <group position={[0, 0.02, 0.44]}>
      <Caja p={[0, 0.012, 0]} s={[0.56, 0.024, 0.42]} color={0x8a5a34} decor />
      {[-0.27, 0.27].map((x) => <Caja key={x} p={[x, 0.07, 0]} s={[0.024, 0.14, 0.42]} color={0x33545a} decor />)}<Caja p={[0, 0.075, 0.215]} s={[0.6, 0.17, 0.03]} color={0x33545a} decor />
      {[-0.09, 0.09].map((x) => <Caja key={x} p={[x, 0.05, 0]} s={[0.014, 0.07, 0.4]} color={0xd9a066} decor />)}
      {[[-0.18, -0.1], [-0.19, 0.06], [0.01, -0.03]].map(([x, z], i) => <Moneda key={i} k={i} r={0.056} p={[x, 0.036, z]} />)}
    </group>) },
  /** un saco de tela atado */
  saco: { tam: 1.15, alto: 0.68, dibuja: () => <Saco p={[0, 0, 0]} /> },
  /** un pan en su servilleta: uno para cada quien */
  pan: { tam: 0.6, alto: 0.18, dibuja: () => (
    <group>
      <Caja p={[0, 0.008, 0]} s={[0.46, 0.012, 0.32]} color={0xf6efdc} decor rot={0.12} />
      <Barra p={[0, 0.014, 0]} l={0.42} r={0.115} rot={[0, 0.35, 0]} />
    </group>) },
  /** una montaña de pan en su caja: barras y bollos en montón, unos apoyados en otros */
  panes: { tam: 1.35, alto: 0.72, dibuja: () => (
    <group>
      {[-1, 1].flatMap((l) => [0.07, 0.19].map((y) => <Caja key={`${l}${y}`} p={[0, y, l * 0.34]} s={[1.12, 0.09, 0.03]} color={0x8a5a34} decor />))}
      {[-1, 1].flatMap((l) => [0.07, 0.19].map((y) => <Caja key={`${l}${y}`} p={[l * 0.55, y, 0]} s={[0.03, 0.09, 0.66]} color={0x8a5a34} decor />))}
      <Caja p={[0, 0.02, 0]} s={[1.08, 0.03, 0.66]} color={0x6d4527} decor />
      {MONTON.map(([x, y, z, l, r, a, b], i) => <Barra key={i} p={[x, y, z]} l={l} r={r} rot={[0, a, b]} />)}
    </group>) },
  /** una olla con su sopa */
  olla: { tam: 0.95, alto: 0.36, dibuja: () => (
    <group>
      <Cil p={[0, 0.17, 0]} r={0.27} h={0.34} color={0x4f6f8a} metal={0.2} rough={0.45} lados={32} />
      <Cil p={[0, 0.335, 0]} r={0.285} h={0.03} color={0x6f93ad} metal={0.2} lados={32} />
      <Cil p={[0, 0.347, 0]} r={0.245} h={0.014} color={0xe07a35} lados={32} />
      {[[0.08, 0.06, 0x6d9a45], [-0.1, 0.03, 0xf1c04f], [0.02, -0.11, 0xc9452f], [-0.05, 0.13, 0x6d9a45]].map(([x, z, k], i) => <Bola key={i} p={[x, 0.357, z]} r={0.035} s={[1, 0.5, 1]} color={k} />)}
      {[-1, 1].map((s) => <Caja key={s} p={[s * 0.32, 0.25, 0]} s={[0.12, 0.045, 0.14]} color={0x2c3c4a} decor />)}
    </group>) },
  /** una bolsa de papel con la compra asomando */
  bolsa: { tam: 1, alto: 0.62, dibuja: () => (
    <group>
      <Caja p={[0, 0.24, 0]} s={[0.42, 0.48, 0.28]} color={0xc9a06a} decor />
      <Barra p={[-0.1, 0.55, -0.04]} l={0.56} r={0.062} rot={[0, 0.5, Math.PI / 2 + 0.2]} />
      <Limon p={[0.09, 0.53, 0.02]} r={0.078} rot={[0.3, 0, 1.1]} />{[[-0.05, 0.52, 0.09], [0.03, 0.6, -0.04], [0.15, 0.51, 0.1]].map(([x, y, z], i) => <Cebolla key={i} p={[x, y, z]} r={0.075} rot={[0.35, i, 0.25 - i * 0.2]} />)}
      {[0, 1, 2].map((i) => <Cil key={i} p={[0.14 + i * 0.02, 0.6, -0.07 + i * 0.03]} r={0.012} h={0.26} color={0x5f9148} rot={[0, 0, -0.25 - i * 0.12]} lados={6} />)}
    </group>) },
  /** una hoja escrita, de pie o en la mano */
  papel: { tam: 0.7, alto: 0.46, dibuja: () => <Hoja map={tx().papel} w={0.35} h={0.46} /> },
  /** un sobre cerrado con lacre */
  carta: { tam: 0.62, alto: 0.3, dibuja: () => <Hoja map={tx().sobre} w={0.44} h={0.3} /> },
  /** una llave grande, tumbada */
  llave: { tam: 0.6, alto: 0.06, dibuja: () => (
    <group position={[0, 0.03, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[-0.17, 0, 0]} castShadow><torusGeometry args={[0.08, 0.024, 10, 24]} /><meshStandardMaterial color={ORO} metalness={0.4} roughness={0.4} /></mesh>
      <Cil p={[0.06, 0, 0]} r={0.022} h={0.32} color={ORO} metal={0.4} rough={0.4} rot={[0, 0, Math.PI / 2]} lados={10} />
      {[0.13, 0.2].map((x) => <Caja key={x} p={[x, 0, 0.05]} s={[0.035, 0.03, 0.09]} color={ORO} metal={0.4} decor />)}
    </group>) },
  /** una cuchara sopera, tumbada */
  cuchara: { tam: 0.7, alto: 0.06, dibuja: () => (
    <group position={[0, 0.03, 0]}>
      <Bola p={[-0.17, 0, 0]} r={0.085} s={[1.25, 0.3, 0.85]} color={0x9fb0ba} />
      <Cil p={[0.09, 0.006, 0]} r={0.02} h={0.36} color={0x9fb0ba} metal={0.4} rough={0.4} rot={[0, 0, Math.PI / 2]} lados={10} />
    </group>) },
  /** un libro cerrado */
  libro: { tam: 0.75, alto: 0.12, dibuja: () => (
    <group><Caja p={[0, 0.055, 0]} s={[0.36, 0.08, 0.48]} color={0xf3e9d2} decor /><Caja p={[0, 0.103, 0]} s={[0.4, 0.022, 0.52]} color={0x2f5f7c} decor /><Caja p={[0, 0.011, 0]} s={[0.4, 0.022, 0.52]} color={0x2f5f7c} decor /><Caja p={[-0.193, 0.057, 0]} s={[0.026, 0.09, 0.516]} color={0x274f68} decor /></group>) },
  /** una taza con algo caliente */
  taza: { tam: 0.5, alto: 0.2, dibuja: () => (
    <group><Cil p={[0, 0.1, 0]} r={0.085} r2={0.105} h={0.2} color={0xe9e2d2} lados={24} /><Cil p={[0, 0.198, 0]} r={0.09} h={0.012} color={0x5a3420} lados={24} /><mesh position={[0.12, 0.1, 0]} castShadow><torusGeometry args={[0.05, 0.016, 8, 18]} /><meshStandardMaterial color={0xe9e2d2} roughness={0.6} /></mesh></group>) },
} satisfies Record<string, { tam: number; alto: number; dibuja: () => React.ReactElement }>;
export type NombreCosa = keyof typeof PIEZAS;

/** a qué altura y a qué distancia del pecho se lleva algo en las manos, y dónde agarran */
const LLEVA = { y: 0.86, z: 0.44 };
export const manosDe = (o: ObjetoFicha): { manoI: V3; manoD: V3 } => {
  const e = o.escala ?? 1, y = LLEVA.y + Math.min(0.16, PIEZAS[o.cosa].alto * e * 0.45);
  return { manoI: [-0.25 * Math.min(1, e), y, LLEVA.z], manoD: [0.25 * Math.min(1, e), y, LLEVA.z] };
};
export const seVe = (o: ObjetoFicha, t: number) => t >= (o.desde ?? -1) && t < (o.hasta ?? Infinity);

/** dónde está en el instante t: en las manos de quien lo lleva o en su sitio */
export const sitioDe = (o: ObjetoFicha, quien?: { pos: V3; giro: number }): { p: V3; giro: number } => {
  if (!quien) return { p: o.pos ?? [0, 0, 0], giro: o.giro ?? 0 };
  const s = Math.sin(quien.giro), c = Math.cos(quien.giro);
  return { p: [quien.pos[0] + s * LLEVA.z, quien.pos[1] + LLEVA.y, quien.pos[2] + c * LLEVA.z], giro: quien.giro + (o.giro ?? 0) };
};
export const miraDe = (o: ObjetoFicha, sitio: { p: V3; giro: number }) => {
  const e = o.escala ?? 1, x = PIEZAS[o.cosa];
  return { p: [sitio.p[0], sitio.p[1] + (x.alto * e) / 2, sitio.p[2]] as V3, tam: x.tam * e, mira: sitio.giro };
};

export const Cosa: React.FC<{ o: ObjetoFicha; t: number; sitio: { p: V3; giro: number } }> = ({ o, t, sitio }) => {
  if (!PIEZAS[o.cosa]) throw new Error(`src/ficha.ts: no hay ningún objeto «${o.cosa}». Los que hay: ${Object.keys(PIEZAS).join(", ")}`);
  if (!seVe(o, t)) return null;
  // lo que aparece a la vista crece con un rebote; lo que ya estaba, está
  const k = (o.escala ?? 1) * (o.desde === undefined || o.lleva ? 1 : Math.max(0.001, pop(t, o.desde, 0.4)));
  return <group position={sitio.p} rotation={[0, sitio.giro, 0]} scale={k} userData={{ vfx: true }}>{PIEZAS[o.cosa].dibuja()}</group>;
};
