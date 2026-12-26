import React from "react";
import { V3, hash } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Cristal, Figurita, Vasija } from "./antiguedades";
import { Bola, Cil, Cuarto, Lamina, Letrero, Luz, Mesa, Silla, TINTA, Ventana, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · el piso pequeño de un vigilante, de noche: un solo cuarto con su catre, la tele encendida, el uniforme
 * colgado y las llaves en la pared. Entre las cajas, sobre una manta, el botín escondido.
 *   BOTIN.centro = [3.2, 0, -5.3] (la manta, radio 1,2) · BOTIN.cristal = [3.0, 0.018, -4.55]
 *   CATRE en x -4,1…-1,1, z -8,3…-7,1 (colchón a y 0,6): sentado en su borde, pos [-2.4, 0.12, -6.75]
 *   mesa con la tele en [-6.2, 0, -5.4] · uniforme en x 0,6 (pared) · llavero en x 5 (pared)
 * Momentos (ficha.momentos): `registro` = el cristal brilla desde ahí (antes, apagado).
 */
export const BOTIN = {
  centro: [3.2, 0, -5.3] as V3,
  cristal: [3.0, 0.018, -4.55] as V3,
};
const tx = una(() => ({
  pared: pinta(1024, 512, (c) => {
    rect(c, 0, 0, 1024, 512, "#6f7a63", 0); manchas(c, 1024, 512, 50, "#2a3328", 2); manchas(c, 1024, 512, 20, "#c8c79a", 7);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 13; i++) { const x = i * 82 + (j % 2) * 41, y = 24 + j * 58; c.fillStyle = "rgba(190,186,132,.32)"; c.beginPath(); c.ellipse(x, y, 9, 15, 0.5, 0, 7); c.ellipse(x + 14, y + 4, 8, 13, -0.6, 0, 7); c.fill(); }
    // el papel levantado y las grietas
    for (const [x, y, w, h] of [[150, 0, 90, 70], [700, 260, 120, 60], [900, 60, 60, 96]]) { c.fillStyle = "#b3a98c"; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y + 8); c.lineTo(x + w * 0.7, y + h); c.lineTo(x + w * 0.2, y + h * 0.7); c.closePath(); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 4; c.stroke(); }
    rect(c, -8, 420, 1040, 100, "#4b3d33", 0); rect(c, -8, 412, 1040, 13, "#2f2620", 4); for (let x = 30; x < 1024; x += 90) linea(c, [[x, 424], [x, 512]], "rgba(20,14,10,.5)", 4);
  }),
  suelo: pinta(512, 512, (c) => { for (let i = 0; i < 6; i++) { const k = 0.75 + 0.3 * hash(i * 5); rect(c, 0, i * 86, 512, 86, `rgb(${Math.round(120 * k)},${Math.round(84 * k)},${Math.round(62 * k)})`, 3, "rgba(24,14,10,.8)"); linea(c, [[hash(i) * 460, i * 86], [hash(i) * 460, i * 86 + 86]], "rgba(24,14,10,.7)", 3); } manchas(c, 512, 512, 34, "#1c100c", 3); }, [4, 4]),
  vista: pinta(384, 384, (c) => { rect(c, 0, 0, 384, 384, degradado(c, 0, 380, "#101a3c", "#35406e"), 0); for (let x = -10; x < 384; x += 74) { const h = 110 + hash(x) * 150; rect(c, x, 384 - h, 68, h, "#141a33", 0); for (let i = 0; i < 9; i++) if (hash(x + i * 3) > 0.62) { c.fillStyle = "#ffcf72"; c.fillRect(x + 9 + (i % 3) * 19, 398 - h + Math.floor(i / 3) * 28, 11, 15); } } const g = c.createRadialGradient(300, 240, 4, 300, 240, 120); g.addColorStop(0, "rgba(255,190,96,.95)"); g.addColorStop(1, "rgba(255,170,80,0)"); c.fillStyle = g; c.fillRect(0, 0, 384, 384); }),
  tele: pinta(256, 192, (c) => { rect(c, 0, 0, 256, 192, degradado(c, 0, 192, "#bfe6ff", "#5c93d8"), 0); rect(c, 20, 110, 216, 82, "#2f5a86", 0); circulo(c, 128, 84, 34, "#f0ead6", 5); rect(c, 92, 120, 72, 72, "#2c3a5a", 5); rect(c, 20, 20, 60, 20, "#e0604a", 3); for (let y = 0; y < 192; y += 8) { c.fillStyle = "rgba(10,20,40,.12)"; c.fillRect(0, y, 256, 3); } }),
  llaves: pinta(384, 256, (c) => { rect(c, 0, 0, 384, 256, "#7a4d2a", 8); for (let j = 0; j < 2; j++) for (let i = 0; i < 5; i++) { const x = 50 + i * 70, y = 46 + j * 106; circulo(c, x, y - 12, 6, "#231915", 0); if (j === 1 && i === 2) continue; const k = hash(i + j * 5) > 0.5 ? "#e9c46a" : "#c9d3d6"; circulo(c, x, y + 8, 14, k, 4); circulo(c, x, y + 8, 5, "#7a4d2a", 2); rect(c, x - 4, y + 22, 9, 36, k, 3); rect(c, x + 5, y + 44, 9, 7, k, 3); } }),
}));

export const CasaVigilante: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const x = tx();
  const registro = momentos.registro ?? -1;
  const y = 0.018; // lo que apoya en la manta va hundido 4 mm en ella
  // la tele cambia de brillo cuatro veces por segundo, siempre igual en el mismo cuadro
  const tele = 0.85 + 0.3 * hash(Math.floor(t * 4));
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.2} techo={0x4b3d33} brillo={0.6} />
      <Ventana p={[-2.6, 3.3, -8.56]} w={2.2} h={2} vista={x.vista} marco={0x8a7a5c} luz={1.4} />
      {/* el catre, con la manta revuelta */}
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <Cil key={`${a}${b}`} p={[-2.6 + a * 1.45, 0.42, -7.7 + b * 0.52]} r={0.035} h={0.84} color={0x33383c} lados={8} />))}
      <Caja p={[-2.6, 0.36, -7.7]} s={[3, 0.07, 1.14]} color={0x454b50} decor /><Caja p={[-2.6, 0.5, -7.7]} s={[2.94, 0.22, 1.08]} color={0xd8cfb4} decor /><Caja p={[-1.95, 0.545, -7.68]} s={[1.7, 0.21, 1.17]} color={0x8a4a3a} decor />
      <mesh position={[-3.72, 0.7, -7.7]} rotation={[0, 0, 0.22]} castShadow><boxGeometry args={[0.5, 0.17, 0.84]} /><meshStandardMaterial color={0xf0e8d2} roughness={0.9} /></mesh>
      {[-1, 1].map((l) => <Caja key={l} p={[-2.6 + l * 1.45, 0.78, -7.7]} s={[0.05, 0.05, 1.1]} color={0x33383c} decor />)}
      {/* el uniforme en su percha, con la gorra encima */}
      <Caja p={[0.6, 3.02, -8.5]} s={[0.9, 0.12, 0.1]} color={0x5a3a24} decor />
      <group position={[0.6, 2.2, -8.4]}><Caja p={[0, 0, 0]} s={[0.82, 1.2, 0.16]} color={0x33507a} decor />{[-1, 1].map((l) => <group key={l} position={[l * 0.5, 0.02, 0]} rotation={[0, 0, l * 0.14]}><Caja p={[0, 0, 0.01]} s={[0.22, 1.14, 0.15]} color={0x2c466c} decor /></group>)}<Caja p={[0, 0.02, 0.085]} s={[0.05, 1.16, 0.03]} color={0x22365a} decor />{[-0.36, -0.08, 0.2].map((h) => <Bola key={h} p={[0.07, h, 0.1]} r={0.03} color={0xe9c46a} />)}<Caja p={[-0.22, 0.26, 0.09]} s={[0.17, 0.2, 0.03]} color={0xe9c46a} decor /></group>
      <Cil p={[0.6, 3.24, -8.34]} r={0.25} r2={0.3} h={0.2} color={0x33507a} /><Cil p={[0.6, 3.12, -8.27]} r={0.29} h={0.05} color={0x1a2236} />
      <Letrero id="placa" p={[0.6, 1.36, -8.5]} w={1.5} h={0.4} color="#fdf3d2" fondo="#22365a" tam={76} />
      {/* las llaves: falta una */}
      <Lamina p={[5, 2.5, -8.53]} w={1.8} h={1.2} map={x.llaves} />
      {/* la mesa con la tele, la lata y el plato */}
      <Mesa p={[-6.2, 0, -5.4]} s={[1.5, 1.0]} alto={0.72} color={0x7a5234} patas={0x4a3020} nombre="mesa" />
      <group position={[-6.3, 0.72, -5.5]} rotation={[0, 0.75, 0]}><Caja p={[0, 0.44, 0]} s={[1.05, 0.84, 0.6]} color={0x4a3a30} nombre="tele" /><Caja p={[-0.08, 0.46, 0.305]} s={[0.84, 0.7, 0.03]} color={0x221b18} decor /><Lamina p={[-0.08, 0.46, 0.335]} w={0.76} h={0.6} map={x.tele} luz={1.5 * tele} />{[0.62, 0.48].map((h) => <Cil key={h} p={[0.43, h, 0.31]} r={0.04} h={0.04} rot={[Math.PI / 2, 0, 0]} color={0xc9b88a} />)}{[-1, 1].map((l) => <Cil key={l} p={[l * 0.13, 1.1, 0]} r={0.012} h={0.6} rot={[0, 0, -l * 0.42]} color={0xb9c4c6} lados={6} />)}</group>
      <Silla p={[-4.4, 0, -4.5]} rot={-2.2} color={0x6e5a3a} patas={0x4a3020} />
      {/* cajas apiladas que tapan el botín desde la puerta */}
      {([[5.4, 0.36, -7.4, 0.9, 0.7, 0.2], [5.2, 0.98, -7.45, 0.7, 0.5, -0.15], [6.4, 0.42, -6.5, 0.95, 0.82, -0.2], [6.3, 0.3, -5.1, 0.7, 0.58, 0.35]] as const).map(([a, b, c, w, h, r], i) => <group key={i} position={[a, b, c]} rotation={[0, r, 0]}><Caja p={[0, 0, 0]} s={[w, h, w * 0.9]} color={[0xb98a55, 0xc79a62, 0xa87a48, 0xb98a55][i]} nombre="caja" /><Caja p={[0, 0, w * 0.45 + 0.006]} s={[0.12, h - 0.02, 0.012]} color={0xe3cfa0} decor /></group>)}
      {/* la bombilla del techo, sin pantalla */}
      <Cil p={[0.9, 5, -5.2]} r={0.012} h={2.2} color={0x1c1a1a} lados={6} /><Bola p={[0.9, 3.84, -5.2]} r={0.1} color={0xffdf9a} brilla={2} />
      <Luz p={[0.9, 3.6, -5.0]} color={0xffc888} fuerza={30} dist={12} /><Luz p={[-5.3, 1.4, -4.6]} color={0x86b8ff} fuerza={9 * tele} dist={8} />
      {/* la manta del botín, separada 2 cm del suelo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BOTIN.centro[0], 0.022, BOTIN.centro[2]]} receiveShadow><circleGeometry args={[1.2, 28]} /><meshStandardMaterial color={0x5a2f4a} roughness={0.95} /></mesh>
      <Vasija p={[2.55, y, -5.75]} alto={0.6} forma={0} rot={0.4} color={0xb8673e} />
      <Vasija p={[3.3, y, -5.95]} alto={0.5} forma={1} rot={1.2} color={0xa85a34} />
      <Vasija p={[3.95, y, -5.4]} alto={0.42} forma={0} rot={2.1} color={0xc0703f} />
      <Vasija p={[2.75, y, -4.95]} alto={0.3} forma={2} rot={0.3} color={0x9a5530} />
      <Figurita p={[3.55, y, -4.75]} alto={0.3} rot={-0.3} />
      <Figurita p={[3.85, y, -4.9]} alto={0.26} rot={0.2} />
      <Figurita p={[3.35, y, -4.55]} alto={0.22} rot={0.5} />
      <Cristal p={BOTIN.cristal} ver={1.3} luz={t >= registro} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
