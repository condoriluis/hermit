import React from "react";
import { V3, hash } from "../base";
import { Destellos, Caja, T } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Cil, Cuarto, Fila, Lamina, Letrero, Luz, Mesa, Silla, TINTA, Ventana, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · aula de una escuela.
 *   PIZARRA en la pared del fondo, x -3,2…3,2, y 1,5…3,9 (su texto es el letrero `pizarra`): se da clase de pie en [0.9, 0, -7.1]
 *   mesa del maestro en [-3.4, 0, -6.6] (tablero a 0,8), se sienta detrás en z -7,4
 *   PUPITRES (tablero a 0,72): fila de delante en z -4,2 y la de atrás en z -2,2, en x -2,6, 0 y 2,6.
 *     Quien está en su pupitre se sienta detrás, a z + 0,75, y mira a la pizarra (giro 3.14)
 */
const tx = una(() => ({
  pared: pinta(1024, 512, (c) => {
    rect(c, 0, 0, 1024, 512, "#f3d9a2", 0); manchas(c, 1024, 512, 40, "#c08a44", 2); manchas(c, 1024, 512, 24, "#fffaeb", 7);
    rect(c, -8, 340, 1040, 180, "#5b93a8", 0); manchas(c, 1024, 700, 26, "#22495a", 9); for (let x = 0; x < 1024; x += 64) linea(c, [[x, 350], [x, 512]], "rgba(20,50,64,.28)", 3);
    rect(c, -8, 330, 1040, 14, "#fbf1d8", 4);
  }),
  suelo: pinta(512, 512, (c) => {
    for (let j = 0; j < 8; j++) for (let i = -1; i < 3; i++) { const k = 0.82 + 0.22 * hash(i * 7 + j * 3); rect(c, i * 220 + (j % 2) * 110, j * 64, 220, 64, `rgb(${Math.round(206 * k)},${Math.round(146 * k)},${Math.round(84 * k)})`, 2, "rgba(80,44,20,.6)"); }
    manchas(c, 512, 512, 24, "#7a4a22", 3);
  }, [4, 4]),
  pizarra: pinta(1024, 384, (c) => {
    rect(c, 0, 0, 1024, 384, "#2f5a48", 0); manchas(c, 1024, 384, 40, "#d9efe0", 4); manchas(c, 1024, 384, 26, "#12301f", 8);
    // los restos de la clase de antes, en una esquina
    c.globalAlpha = 0.55; linea(c, [[800, 300], [870, 220], [940, 300], [800, 300]], "#f4f1e0", 5); circulo(c, 730, 290, 28, "rgba(0,0,0,0)", 0); c.strokeStyle = "#f4f1e0"; c.lineWidth = 5; c.stroke();
    for (let i = 0; i < 3; i++) linea(c, [[60, 296 + i * 24], [150 + hash(i) * 80, 296 + i * 24]], "#f7dc8a", 5); c.globalAlpha = 1;
  }),
  vista: pinta(384, 512, (c) => { rect(c, 0, 0, 384, 512, degradado(c, 0, 430, "#79c0e6", "#eaf6ea"), 0); for (let i = 0; i < 4; i++) { c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.ellipse(hash(i) * 384, 60 + i * 60, 60, 18, 0, 0, 7); c.fill(); } for (let i = 0; i < 5; i++) circulo(c, i * 96, 490, 74 + hash(i * 3) * 30, i % 2 ? "#7bb35e" : "#5b9850", 4); }),
  mapa: pinta(512, 340, (c) => {
    rect(c, 0, 0, 512, 340, "#8fc6d8", 7);
    for (const [x, y, a, b, k] of [[120, 110, 70, 50, "#e8b45c"], [160, 230, 40, 66, "#7fb26a"], [280, 100, 46, 34, "#d97a5a"], [290, 200, 50, 64, "#e8b45c"], [390, 110, 86, 54, "#7fb26a"], [430, 240, 44, 28, "#d97a5a"]] as const) { c.fillStyle = k; c.beginPath(); for (let i = 0; i <= 16; i++) { const r = 0.8 + 0.35 * hash(i * 3 + x); c.lineTo(x + Math.cos((i / 16) * 6.283) * a * r, y + Math.sin((i / 16) * 6.283) * b * r); } c.closePath(); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 4; c.stroke(); }
    for (let x = 64; x < 512; x += 64) linea(c, [[x, 0], [x, 340]], "rgba(35,25,21,.18)", 2);
  }),
  dibujos: pinta(512, 384, (c) => {
    rect(c, 0, 0, 512, 384, "#c98a4c", 8); manchas(c, 512, 384, 16, "#7a4a22", 3);
    for (let i = 0; i < 6; i++) { const x = 34 + (i % 3) * 156, y = 30 + Math.floor(i / 3) * 172; c.save(); c.translate(x + 62, y + 72); c.rotate((hash(i) - 0.5) * 0.2); rect(c, -62, -72, 124, 144, ["#fff7e4", "#fbe3e0", "#e3f1f3"][i % 3], 4); if (i % 2) { circulo(c, 0, -14, 30, "#f0b23c", 4); } else { rect(c, -30, -18, 60, 50, "#d9634a", 4); linea(c, [[-40, -16], [0, -54], [40, -16]], TINTA, 6); } linea(c, [[-44, 52], [44, 52]], "#5c9a4e", 7); c.restore(); circulo(c, x + 62, y + 4, 7, "#d5483a", 3); }
  }),
}));
const Pupitre: React.FC<{ p: V3; k: number }> = ({ p, k }) => (
  <group>
    <Mesa p={p} s={[1.5, 0.72]} alto={0.72} color={0xdba565} patas={0x5b6d74} nombre="pupitre" />
    <Silla p={[p[0], 0, p[2] + 0.85]} rot={Math.PI} color={k % 2 ? 0x4f8fae : 0xd9634a} patas={0x5b6d74} alto={0.46} />
    <Caja p={[p[0] - 0.36, 0.755, p[2] + 0.06]} s={[0.4, 0.05, 0.3]} color={[0xd9523c, 0x5a9a6e, 0xe9b949, 0x4f7fae, 0xb06a9c, 0xf0ead6][k % 6]} rot={0.2 - hash(k) * 0.4} decor />
    <Cil p={[p[0] + 0.4, 0.75, p[2]]} r={0.014} h={0.3} rot={[Math.PI / 2, 0, 0.6 + hash(k)]} color={0xf0b23c} lados={6} />
  </group>
);

export const Escuela: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => {
  const x = tx();
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.4} techo={0xfbf1d8} brillo={0.45} />
      <Lamina p={[0, 2.7, -8.52]} w={6.4} h={2.4} map={x.pizarra} />
      {[-1, 1].map((l) => <Caja key={l} p={[0, 2.7 + l * 1.27, -8.47]} s={[6.8, 0.15, 0.13]} color={0xb0743c} decor />)}{[-1, 1].map((l) => <Caja key={l} p={[l * 3.28, 2.7, -8.475]} s={[0.15, 2.44, 0.11]} color={0xb0743c} decor />)}
      <Caja p={[0, 1.33, -8.32]} s={[6.3, 0.05, 0.2]} color={0x8a5530} decor />{[-1.4, -1.1, 0.6].map((k, i) => <Cil key={i} p={[k, 1.374, -8.3]} r={0.025} h={0.2} rot={[0, 0, Math.PI / 2]} color={[0xffffff, 0xf7dc8a, 0xf0a79a][i]} lados={8} />)}
      <Letrero id="pizarra" p={[-0.35, 2.85, -8.49]} w={5} h={1.7} color="#fdf8e6" fondo={null} tam={190} fuente="Caveat" />
      <mesh position={[0, 4.95, -8.53]}><circleGeometry args={[0.46, 30]} /><meshStandardMaterial map={T().reloj} roughness={0.6} /></mesh>
      {[-5.6, -7.6].map((z) => <Ventana key={z} p={[-8.92, 3.2, z + 1.1]} w={1.6} h={2.6} vista={x.vista} rot={[0, Math.PI / 2, 0]} luz={1.5} cruz={[1, 2]} />)}
      <Lamina p={[-5.9, 3.0, -8.54]} w={2.9} h={1.93} map={x.mapa} /><Caja p={[-5.9, 4.02, -8.5]} s={[3.1, 0.08, 0.1]} color={0x8a5530} decor /><Caja p={[-5.9, 1.98, -8.5]} s={[3.1, 0.08, 0.1]} color={0x8a5530} decor />
      <Lamina p={[5.8, 3.0, -8.54]} w={2.8} h={2.1} map={x.dibujos} />
      {/* la mesa del maestro: manzana, globo y libros */}
      <Mesa p={[-3.4, 0, -6.6]} s={[2.0, 0.9]} color={0x9c5f33} patas={0x6e3f20} nombre="mesa" /><Caja p={[-3.4, 0.45, -6.24]} s={[1.7, 0.56, 0.05]} color={0x86502a} nombre="mesa" /><Silla p={[-3.4, 0, -7.5]} color={0x8c2f28} />
      <Cil p={[-4.0, 0.84, -6.6]} r={0.13} r2={0.1} h={0.05} color={0x8a5530} /><Cil p={[-4.0, 0.92, -6.6]} r={0.02} h={0.14} color={0xc9a050} /><Bola p={[-4.0, 1.18, -6.6]} r={0.22} color={0x5aa0bd} rough={0.5} />
      {[[-0.1, 0.1, 0.12], [0.1, -0.05, 0.15], [0.02, -0.14, 0.08]].map(([a, b, r], i) => <Bola key={i} p={[-4.0 + a, 1.18 + b, -6.47]} r={r} s={[1, 1, 0.75]} color={0x86b26a} rough={0.6} />)}
      {[0, 1, 2].map((i) => <Caja key={i} p={[-2.9, 0.835 + i * 0.075, -6.6]} s={[0.44, 0.06, 0.32]} color={[0x4f7fae, 0xe9b949, 0xd9523c][i]} rot={0.12 * i - 0.1} decor />)}<Bola p={[-3.4, 0.88, -6.5]} r={0.075} color={0xd5382c} rough={0.4} />
      {/* estantería baja con libros */}
      <Caja p={[5.8, 0.05, -8.2]} s={[2.9, 0.1, 0.56]} color={0xb0743c} nombre="estantería" />{[0.62, 1.2].map((y) => <Caja key={y} p={[5.8, y, -8.2]} s={[2.9, 0.07, 0.56]} color={0xb0743c} nombre="estantería" />)}{[-1, 1].map((l) => <Caja key={l} p={[5.8 + l * 1.42, 0.62, -8.205]} s={[0.08, 1.05, 0.5]} color={0x8a5530} nombre="estantería" />)}
      {[0.105, 0.66].map((y, i) => <Fila key={y} p={[5.8, y, -8.18]} largo={2.6} alto={0.45} fondo={0.34} colores={[0xd9523c, 0x4f8fae, 0xe9b949, 0x5a9a6e, 0xf4e6c8, 0x8c5a8c]} semilla={i + 5} />)}
      {/* pupitres */}
      {[-2.6, 0, 2.6].flatMap((k, i) => [-4.2, -2.2].map((z, j) => <Pupitre key={`${i}${j}`} p={[k, 0, z]} k={i * 2 + j} />))}
      <Luz p={[-3.5, 4.6, -4.6]} color={0xfff2da} fuerza={24} dist={14} /><Luz p={[3.2, 4.6, -5.2]} color={0xffeecb} fuerza={24} dist={14} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
