import React from "react";
import { V3, hash } from "../base";
import { Destellos, Caja } from "./utileria";
import { Barra, Fruta } from "./comida";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Cil, Colgante, Cuarto, Fila, Lamina, Letrero, Luz, circulo, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · tienda de barrio (ultramarinos).
 *   ESTANTERÍAS llenas en la pared del fondo, x -7,6…1,8 · nevera de bebidas encendida en x 4,2…6,4
 *   MOSTRADOR en [2.6, 0, -5.2], de x 1,2 a 4 (tablero a y 1,0): quien atiende, detrás, en [2.6, 0, -6.4]; quien compra, en [1.6, 0, -3.9]
 *   caja registradora en [3.4, 1.02, -5.2] · cajones de fruta en x -5,6…-2,6, z -5,4 (frente a y 0,75)
 */
const tx = una(() => ({
  pared: pinta(1024, 512, (c) => { rect(c, 0, 0, 1024, 512, "#5fa39a", 0); manchas(c, 1024, 512, 44, "#225650", 2); manchas(c, 1024, 512, 24, "#d6f0e2", 7); for (let x = 0; x < 1024; x += 64) { c.fillStyle = "rgba(255,250,230,.13)"; c.fillRect(x, 0, 30, 512); } rect(c, -8, 470, 1040, 50, "#8a4a2c", 4); }),
  suelo: pinta(512, 512, (c) => { rect(c, 0, 0, 512, 512, "#e9d9b4", 0); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { c.fillStyle = "#c9573b"; c.beginPath(); const X = i * 128 + 64, Y = j * 128 + 64; c.moveTo(X, Y - 30); c.lineTo(X + 30, Y); c.lineTo(X, Y + 30); c.lineTo(X - 30, Y); c.fill(); } manchas(c, 512, 512, 36, "#7a4a2c", 3); for (let i = 0; i <= 4; i++) { linea(c, [[i * 128, 0], [i * 128, 512]], "rgba(90,56,34,.4)", 3); linea(c, [[0, i * 128], [512, i * 128]], "rgba(90,56,34,.4)", 3); } }, [4, 4]),
  frente: pinta(768, 256, (c) => { rect(c, 0, 0, 768, 256, "#c9573b", 0); manchas(c, 768, 256, 26, "#6e2416", 2); for (let x = 16; x < 768; x += 124) { rect(c, x, 24, 106, 208, "#d96a48", 5); linea(c, [[x + 12, 36], [x + 12, 220]], "rgba(255,226,180,.5)", 5); } }),
  bebidas: pinta(512, 640, (c) => {
    rect(c, 0, 0, 512, 640, "#dff4f6", 0);
    for (let f = 0; f < 5; f++) { const y = 118 + f * 122; for (let i = 0; i < 12; i++) { const k = ["#d9523c", "#f0b23c", "#5a9a6e", "#4f7fae", "#e88f63", "#8c5a8c"][Math.floor(hash(f * 5 + Math.floor(i / 2)) * 6)], x = 14 + i * 41; rect(c, x + 9, y - 96, 12, 24, k, 3); c.fillStyle = k; c.beginPath(); c.roundRect(x, y - 76, 30, 74, 8); c.fill(); c.strokeStyle = "#231915"; c.lineWidth = 3; c.stroke(); rect(c, x + 3, y - 52, 24, 22, "#fff7e4", 0); } rect(c, 0, y, 512, 12, "#9fb8bd", 3); }
    c.fillStyle = "rgba(255,255,255,.28)"; c.beginPath(); c.moveTo(150, 0); c.lineTo(250, 0); c.lineTo(110, 640); c.lineTo(10, 640); c.fill(); linea(c, [[256, 0], [256, 640]], "#33484e", 14);
  }),
  cajon: pinta(256, 128, (c) => { for (let i = 0; i < 3; i++) rect(c, 0, i * 43, 256, 40, i % 2 ? "#c98a4c" : "#d79a5a", 4); circulo(c, 16, 20, 4, "#4a2c18", 0); circulo(c, 240, 20, 4, "#4a2c18", 0); circulo(c, 16, 108, 4, "#4a2c18", 0); circulo(c, 240, 108, 4, "#4a2c18", 0); }),
}));
const COLORES = [[0xd9523c, 0xf0b23c, 0xfbeed2, 0x4f8fae], [0x5a9a6e, 0xf4e6c8, 0xe88f63, 0x8c5a8c], [0xf0b23c, 0xd9523c, 0x3f7a73, 0xfbeed2]];
/** cajón inclinado con fruta */
const Cajon: React.FC<{ p: V3; cual: "manzana" | "naranja" | "pera"; k: number }> = ({ p, cual, k }) => (
  <group position={p} rotation={[0.32, 0, 0]}>
    <Caja p={[0, 0, 0]} s={[1.02, 0.1, 0.8]} color={0xa8703f} decor /><Lamina p={[0, 0.06, 0.445]} w={1.04} h={0.34} map={tx().cajon} /><Caja p={[0, 0.06, 0.42]} s={[1.04, 0.33, 0.035]} color={0xc98a4c} decor /><Caja p={[0, 0.1, -0.4]} s={[1.04, 0.3, 0.04]} color={0xc98a4c} decor />{[-1, 1].map((l) => <Caja key={l} p={[l * 0.52, 0.07, 0]} s={[0.04, 0.27, 0.77]} color={0xc98a4c} decor />)}
    {Array.from({ length: 20 }, (_, i) => <Fruta key={i} cual={cual} p={[-0.4 + (i % 5) * 0.2 + (hash(i + k) - 0.5) * 0.05, 0.17 + hash(i * 3 + k) * 0.05, -0.28 + Math.floor(i / 5) * 0.19]} r={0.1} rot={[0.35 + hash(i * 5 + k) * 0.5, i, hash(i * 7 + k) * 0.7 - 0.35]} />)}
  </group>
);

export const Tienda: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => {
  const x = tx();
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.2} techo={0xfbeed2} brillo={0.4} />
      {/* estanterías: tres cuerpos de cuatro baldas */}
      {[-6.1, -2.9, 0.3].map((k, c) => (
        <group key={k}>
          <Caja p={[k, 1.85, -8.52]} s={[3.1, 3.6, 0.07]} color={0x6e3f20} decor />{[-1, 1].map((l) => <Caja key={l} p={[k + l * 1.53, 1.86, -8.2]} s={[0.09, 3.72, 0.56]} color={0x9c5f33} nombre="estantería" />)}
          {[0.12, 0.98, 1.84, 2.7, 3.62].map((y, f) => (
            <group key={y}><Caja p={[k, y, -8.2]} s={[2.95, 0.08, 0.6]} color={0xb0743c} nombre="estantería" />{f < 4 ? <Fila p={[k, y + 0.045, -8.14]} largo={2.8} alto={[0.46, 0.34, 0.4, 0.5][f]} paso={[0.35, 0.28, 0.466, 0.4][(c + f) % 4]} fondo={0.44} redonda={(c + f) % 3 !== 2} colores={COLORES[(c + f) % 3]} semilla={c * 5 + f} /> : null}</group>
          ))}
        </group>
      ))}
      <Letrero id="oferta" p={[-2.9, 4.35, -8.4]} w={3.6} h={0.9} color="#efe0bd" fondo="#d5483a" borde="#e8c052" tam={150} />
      {/* nevera de bebidas */}
      <Caja p={[5.3, 1.6, -8.15]} s={[2.5, 3.16, 0.76]} color={0x33545a} nombre="nevera" /><Lamina p={[5.3, 1.55, -7.755]} w={2.24} h={2.8} map={x.bebidas} luz={1.3} />{[-0.1, 0.1].map((d) => <Caja key={d} p={[5.3 + d, 1.5, -7.7]} s={[0.05, 0.8, 0.06]} color={0xe8ecee} decor />)}
      <Letrero id="bebidas" p={[5.3, 3.48, -7.9]} w={2.4} h={0.5} color="#fff7dc" fondo="#2f6f8c" tam={92} />
      {/* mostrador con la caja, golosinas y la balanza */}
      <Caja p={[2.6, 0.48, -5.2]} s={[2.7, 0.94, 0.72]} color={0xb04a30} nombre="mostrador" /><Lamina p={[2.6, 0.48, -4.828]} w={2.66} h={0.88} map={x.frente} /><Caja p={[2.6, 1.0, -5.2]} s={[2.94, 0.09, 0.94]} color={0xd9a066} nombre="mostrador" />
      <group position={[3.4, 1.05, -5.2]} rotation={[0, 0.25, 0]}><Caja p={[0, 0.13, 0]} s={[0.62, 0.24, 0.5]} color={0x33545a} nombre="caja" /><Caja p={[0, 0.34, -0.12]} s={[0.56, 0.2, 0.24]} color={0x3f6d74} nombre="caja" /><Caja p={[0, 0.52, -0.16]} s={[0.4, 0.17, 0.08]} color={0xcfe9c8} decor />{Array.from({ length: 9 }, (_, i) => <Caja key={i} p={[-0.16 + (i % 3) * 0.13, 0.27, 0.05 + Math.floor(i / 3) * 0.08]} s={[0.09, 0.05, 0.05]} color={i === 8 ? 0xd5483a : 0xfbeed2} decor />)}</group>
      {[0, 1, 2].map((i) => <group key={i} position={[1.5 + i * 0.32, 1.05, -5.3]}><Cil p={[0, 0.15, 0]} r={0.125} h={0.29} color={[0xf0a79a, 0xf7dc8a, 0x9fd6b4][i]} rough={0.25} /><Cil p={[0, 0.325, 0]} r={0.13} h={0.05} color={0xd5483a} /></group>)}
      {/* cajones de fruta, sobre un caballete */}
      <Caja p={[-4.1, 0.28, -5.75]} s={[3.4, 0.5, 0.5]} color={0x8a5530} nombre="cajones" />
      <Cajon p={[-5.2, 0.68, -5.45]} cual="manzana" k={1} /><Cajon p={[-4.1, 0.68, -5.45]} cual="naranja" k={2} /><Cajon p={[-3.0, 0.68, -5.45]} cual="pera" k={3} />
      <Letrero id="fruta" p={[-4.1, 1.42, -5.82]} w={1.7} h={0.46} color="#fdf8e6" fondo="#2f4038" borde="#a8703f" tam={88} />{[-0.7, 0.7].map((d) => <Caja key={d} p={[-4.1 + d, 0.98, -5.87]} s={[0.05, 0.9, 0.04]} color={0x6e3f20} decor />)}
      {/* cesta de pan junto a la entrada */}
      <Cil p={[6.3, 0.28, -4.6]} r={0.36} r2={0.44} h={0.56} color={0xc98a4c} solido="cesta" />{[0, 1, 2, 3, 4].map((i) => <Barra key={i} p={[6.3 + (i - 2) * 0.12, 0.78 + (i % 2) * 0.06, -4.6 + (hash(i) - 0.5) * 0.3]} l={0.92} r={0.085} rot={[0, 0.5, Math.PI / 2 + (2 - i) * 0.12]} />)}
      {[-3.4, 2.6].map((k) => <Colgante key={k} p={[k, 3.9, -5]} color={0xfbeed2} r={0.46} />)}
      <Luz p={[-3.2, 3.6, -4.6]} color={0xffe6bc} fuerza={28} dist={14} /><Luz p={[3.2, 3.7, -4.4]} color={0xffe9c6} fuerza={28} dist={13} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
