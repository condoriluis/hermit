import React from "react";
import * as THREE from "three";
import { hash } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, C2, Cielo, Cil, Lamina, Letrero, TINTA, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · calle de ciudad a media mañana: la acera con sus tiendas, la calzada, un semáforo y la parada.
 *   ACERA de z -8,3 a -3,2 (y = 0: ahí se está de pie) · CALZADA de z -3 en adelante, 12 cm más baja
 *   café con toldo x -5,6…-0,6 · portal x 0…2 · quiosco de la esquina x 2,4…6,6 (sus fachadas, en z -8,3)
 *   farola [-2.9, 0, -3.7] · semáforo [3.4, 0, -3.6] · banco [-5.2, 0, -5.2] · árbol [5.6, 0, -4.9]
 */
const ventana = (c: C2, x: number, y: number, w: number, h: number, k: number) => {
  rect(c, x - 7, y - 7, w + 14, h + 14, "#f3e6cd", 4);
  rect(c, x, y, w, h, hash(k) > 0.72 ? "#ffd98c" : "#6f97b0", 4);
  if (hash(k * 3) > 0.45) { c.fillStyle = "rgba(255,247,228,.75)"; c.beginPath(); c.moveTo(x + 2, y + 2); c.lineTo(x + w * 0.42, y + 2); c.lineTo(x + 6, y + h * 0.8); c.lineTo(x + 2, y + h * 0.8); c.fill(); }
  linea(c, [[x + w / 2, y], [x + w / 2, y + h]], TINTA, 3); linea(c, [[x, y + h * 0.42], [x + w, y + h * 0.42]], TINTA, 3);
  rect(c, x - 12, y + h + 7, w + 24, 11, "#d9c7a4", 3);
};
const fachada = (color: string, oscuro: string, cols: number, filas: number, s: number, ladrillo = false) => pinta(512, 768, (c) => {
  rect(c, 0, 0, 512, 768, color, 0); manchas(c, 512, 768, 30, oscuro, s); manchas(c, 512, 768, 16, "#fff6e0", s + 3);
  if (ladrillo) for (let i = 0; i < 130; i++) { c.fillStyle = `rgba(70,20,10,${0.1 + 0.14 * hash(i + s)})`; c.fillRect(Math.round(hash(i * 3 + s) * 20) * 26, Math.round(hash(i * 7 + s) * 46) * 16, 24, 7); }
  rect(c, -6, 0, 524, 40, oscuro, 5); for (let x = 12; x < 512; x += 38) rect(c, x, 40, 20, 15, oscuro, 3);
  const w = 512 / cols, h = 660 / filas;
  for (let f = 0; f < filas; f++) for (let k = 0; k < cols; k++) ventana(c, k * w + w * 0.26, 88 + f * h, w * 0.48, h * 0.62, s * 50 + f * 7 + k * 3);
  linea(c, [[2, 0], [2, 768]], TINTA, 6); linea(c, [[510, 0], [510, 768]], TINTA, 6);
});
const tx = una(() => ({
  cielo: pinta(2048, 768, (c) => {
    rect(c, 0, 0, 2048, 768, degradado(c, 0, 640, "#4f9fd8", "#a9dbee", "#fbe9c4"), 0);
    for (let i = 0; i < 14; i++) {
      const x = hash(i * 3) * 2048, y = 60 + hash(i * 7) * 300;
      c.fillStyle = "rgba(255,252,240,.92)"; c.beginPath();
      for (let k = 0; k < 5; k++) c.ellipse(x + k * 34 - 60, y - (k % 2) * 16, 40, 22, 0, 0, 7);
      c.fill();
    }
    for (const [base, color, s] of [[470, "#a7c2cf", 1], [540, "#86a5b6", 2]] as const) for (let x = 0; x < 2048; x += 58) {
      const h = 90 + hash(x * s) * 210; rect(c, x, base + 260 - h, 54, h + 100, color, 0);
      c.fillStyle = "rgba(255,240,200,.35)"; for (let i = 0; i < 10; i++) c.fillRect(x + 8 + (i % 3) * 15, base + 275 - h + Math.floor(i / 3) * 24, 7, 11);
    }
  }),
  ocre: fachada("#e2a458", "#a9632f", 3, 3, 1), teja: fachada("#c25a3f", "#7d2f24", 2, 3, 2, true), verde: fachada("#7fae9b", "#3e6b60", 3, 3, 3), rosa: fachada("#e6b3a0", "#a8604f", 2, 4, 4),
  acera: pinta(512, 512, (c) => {
    rect(c, 0, 0, 512, 512, "#d6c8ae", 0); manchas(c, 512, 512, 40, "#8a7760", 5); manchas(c, 512, 512, 24, "#fff4da", 8);
    for (let i = 0; i <= 4; i++) { linea(c, [[i * 128, 0], [i * 128, 512]], "rgba(84,66,48,.5)", 3); linea(c, [[0, i * 128], [512, i * 128]], "rgba(84,66,48,.5)", 3); }
    linea(c, [[210, 128], [190, 170], [214, 206], [200, 256]], "rgba(70,54,40,.5)", 2);
  }, [10, 2]),
  calzada: pinta(1024, 1024, (c) => {
    rect(c, 0, 0, 1024, 1024, "#5b5f68", 0); manchas(c, 1024, 1024, 60, "#25272d", 6); manchas(c, 1024, 1024, 30, "#9aa0a8", 9);
    c.fillStyle = "#efe7d2"; for (let y = 60; y < 330; y += 62) c.fillRect(560, y, 170, 36);
    for (let x = 0; x < 1024; x += 170) c.fillRect(x + 20, 420, 96, 14);
    c.fillStyle = "rgba(60,60,66,.5)"; for (let i = 0; i < 90; i++) c.fillRect(550 + hash(i) * 190, 50 + hash(i * 3) * 290, 10, 4);
  }),
  escaparate: pinta(768, 384, (c) => {
    rect(c, 0, 0, 768, 384, "#2f5148", 0); rect(c, 26, 34, 500, 300, degradado(c, 34, 334, "#5b4a3a", "#e6b066"), 7);
    // dentro: la barra, las lámparas y las mesas
    for (const x of [110, 260, 410]) { linea(c, [[x, 34], [x, 86]], TINTA, 4); circulo(c, x, 100, 18, "#ffe7a6", 4); }
    rect(c, 60, 236, 420, 20, "#6b3f25", 4); for (let i = 0; i < 9; i++) rect(c, 76 + i * 44, 200 + (i % 3) * 6, 20, 36 - (i % 3) * 6, ["#c8503a", "#efe2c2", "#4e8b7a"][i % 3], 3);
    c.fillStyle = "rgba(255,255,255,.2)"; c.beginPath(); c.moveTo(330, 38); c.lineTo(430, 38); c.lineTo(270, 330); c.lineTo(170, 330); c.fill();
    rect(c, 566, 34, 170, 350, "#8a4a2c", 7); rect(c, 590, 60, 122, 170, "#f1d494", 5); circulo(c, 716, 250, 9, "#f0c050", 3);
  }),
  portal: pinta(256, 384, (c) => {
    rect(c, 0, 0, 256, 384, "#d9c39a", 0); c.fillStyle = "#3c5a72"; c.beginPath(); c.moveTo(38, 384); c.lineTo(38, 130); c.arc(128, 130, 90, Math.PI, 0); c.lineTo(218, 384); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 7; c.stroke();
    linea(c, [[128, 44], [128, 384]], TINTA, 5); for (const x of [58, 146]) { rect(c, x, 150, 52, 74, "#a9c9d3", 4); rect(c, x, 250, 52, 96, "#31495d", 4); } circulo(c, 116, 262, 6, "#f0c050", 3);
  }),
  quiosco: pinta(640, 384, (c) => {
    rect(c, 0, 0, 640, 384, "#274a78", 0); rect(c, 30, 40, 580, 210, "#f0dcae", 6);
    for (let f = 0; f < 3; f++) for (let i = 0; i < 9; i++) { const x = 46 + i * 62, y = 52 + f * 64; rect(c, x, y, 50, 56, ["#d95b43", "#f3c24f", "#4f8fae", "#efe6d2", "#72a26b"][Math.floor(hash(f * 11 + i) * 5)], 3); linea(c, [[x + 8, y + 14], [x + 42, y + 14]], TINTA, 4); linea(c, [[x + 8, y + 28], [x + 34, y + 28]], "rgba(35,25,21,.5)", 3); }
    rect(c, 14, 256, 612, 26, "#c94f38", 5); for (let x = 30; x < 620; x += 74) rect(c, x, 298, 58, 70, "#1f3a60", 4);
  }),
}));

const Toldo: React.FC<{ x: number; w: number; a: number; b: number; y: number }> = ({ x, w, a, b, y }) => (
  <group position={[x, y, -7.62]} rotation={[0.42, 0, 0]}>
    {Array.from({ length: 10 }, (_, i) => <Caja key={i} p={[-w / 2 + (w / 10) * (i + 0.5), 0, 0]} s={[w / 10 - 0.006, 0.06, 1.5]} color={i % 2 ? a : b} decor />)}
  </group>
);

export const Avenida: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const x = tx();
  // el semáforo pasa a verde en `verde` (sin ese momento, está en rojo)
  const verde = momentos.verde !== undefined && t >= momentos.verde;
  return (
    <group>
      <Cielo r={34} h={34} y={9} map={x.cielo} luz={1.25} />
      {/* las casas: cada una con su relieve, para que la tinta las separe */}
      {([["ocre", -6.7, 5.4, 9.6, -8.4], ["teja", -1.6, 4.6, 8.4, -8.45], ["verde", 2.9, 4.3, 10.4, -8.4], ["rosa", 7.4, 4.6, 9, -8.46], ["teja", -11.9, 4.8, 9, -8.46], ["ocre", 12.12, 4.8, 8.2, -8.42], ["verde", -16.8, 4.8, 10, -8.42], ["verde", 17, 4.8, 9.4, -8.46]] as const).map(([k, cx, w, h, z], i) => (
        <group key={i}>
          <Caja p={[cx, h / 2, z - 1.52]} s={[w, h, 3]} color={0x9a7050} nombre="fachada" />
          <Lamina p={[cx, h / 2 + 1.2, z + 0.01]} w={w - 0.04} h={h - 2.4} map={x[k]} />
        </group>
      ))}
      {/* los bajos */}
      <Lamina p={[-3.1, 1.32, -8.3]} w={5} h={2.62} map={x.escaparate} />
      <Toldo x={-3.1} w={5.2} a={0xd9523c} b={0xf6ead0} y={2.98} />
      <Letrero id="cafe" p={[-3.1, 3.52, -8.2]} w={3.4} h={0.62} color="#fff3d6" fondo="#234038" borde="#e9b85a" tam={104} />
      <Lamina p={[1.0, 1.42, -8.3]} w={1.9} h={2.84} map={x.portal} />
      {[-7.5, 8.2].map((k) => <Lamina key={k} p={[k, 1.42, -8.3]} w={1.9} h={2.84} map={x.portal} />)}
      {[-12, -16.8, 12.2, 17].map((k) => <Lamina key={k} p={[k, 1.32, -8.3]} w={4.6} h={2.62} map={x.escaparate} />)}
      <Lamina p={[4.5, 1.32, -8.3]} w={4.1} h={2.62} map={x.quiosco} />
      <Toldo x={4.5} w={4.3} a={0x2c5f8e} b={0xf6ead0} y={2.98} />
      <Letrero id="quiosco" p={[4.5, 3.52, -8.2]} w={3} h={0.62} color="#fff3d6" fondo="#1f3a60" borde="#f3c24f" tam={104} />
      {/* suelo: la acera, su bordillo y la calzada */}
      <Caja p={[0, -0.1, -5.75]} s={[42, 0.2, 5.1]} color={0xd6c8ae} mat={undefined} decor />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, -5.85]} receiveShadow><planeGeometry args={[44, 4.8]} /><meshStandardMaterial map={x.acera} roughness={0.9} /></mesh>
      <Caja p={[0, -0.09, -3.12]} s={[44, 0.22, 0.24]} color={0xf0e4c8} decor />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.12, 6]} receiveShadow><planeGeometry args={[60, 20]} /><meshStandardMaterial map={x.calzada} roughness={0.95} /></mesh>
      {/* farola */}
      <Cil p={[-2.9, 0.15, -3.7]} r={0.17} r2={0.11} h={0.3} color={0x24443c} solido="farola" />
      <Cil p={[-2.9, 2.2, -3.7]} r={0.055} h={4} color={0x24443c} lados={10} solido="farola" />
      <Bola p={[-2.9, 4.4, -3.7]} r={0.25} color={0xfff2cf} brilla={1.1} />
      <Cil p={[-2.9, 4.68, -3.7]} r={0.24} r2={0.05} h={0.2} color={0x24443c} />
      {/* semáforo */}
      <Cil p={[3.4, 1.6, -3.6]} r={0.05} h={3.2} color={0x33363b} lados={10} solido="semáforo" />
      <Caja p={[3.4, 3.1, -3.52]} s={[0.36, 0.98, 0.26]} color={0x2a2c30} nombre="semáforo" />
      {[0xff4a36, 0xffc23d, 0x59d86a].map((color, i) => <Cil key={i} p={[3.4, 3.4 - i * 0.3, -3.38]} r={0.11} h={0.05} rot={[Math.PI / 2, 0, 0]} color={(verde ? i === 2 : i === 0) ? color : 0x4a4a44} brilla={(verde ? i === 2 : i === 0) ? 1.7 : 0.35} />)}
      {/* banco */}
      {[0.44, 0.7, 0.88].map((y, i) => <Caja key={i} p={[-5.2, y, i ? -5.52 : -5.2]} s={[1.9, 0.08, i ? 0.07 : 0.5]} color={0xb06a35} decor />)}
      {[-0.75, 0.75].map((d) => <Caja key={d} p={[-5.2 + d, 0.21, -5.28]} s={[0.08, 0.42, 0.42]} color={0x2c2c2e} decor />)}
      {/* árbol en su alcorque */}
      <Caja p={[5.6, 0.05, -4.9]} s={[1.1, 0.12, 1.1]} color={0x6d4a31} decor />
      <Cil p={[5.6, 1.3, -4.9]} r={0.15} r2={0.1} h={2.4} color={0x6b4429} solido="árbol" />
      {[[0, 3.2, 0, 1.05], [-0.7, 2.9, 0.2, 0.7], [0.7, 3.0, -0.1, 0.75], [0.1, 3.95, 0, 0.7]].map(([a, b, d, r], i) => <Bola key={i} p={[5.6 + a, b, -4.9 + d]} r={r} color={i % 2 ? 0x5c9a4e : 0x4a8646} />)}
      {/* papelera y buzón */}
      <Cil p={[1.9, 0.4, -7.7]} r={0.2} r2={0.25} h={0.8} color={0x3e6b60} solido="papelera" />
      <Caja p={[-0.75, 0.62, -7.8]} s={[0.46, 1.0, 0.42]} color={0xe0b13c} nombre="buzón" />
      <Caja p={[-0.75, 0.9, -7.58]} s={[0.3, 0.05, 0.03]} color={0x2a1e18} decor />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
