import React from "react";
import { V3, hash } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Cil, Colgante, Cuarto, Fila, Lamina, Letrero, Luz, Mesa, Planta, TINTA, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · oficina de hoy, en un piso alto al atardecer: el ventanal con la ciudad manda en la luz.
 *   VENTANAL en la pared del fondo, x -8,4…2,8 · PIZARRA blanca en x 5,6 (su título es el letrero `pizarra`)
 *   mesa del jefe en [-1.2, 0, -6.4] (tablero a 0,82) con su silla detrás: sentado en [-1.2, 0, -7.25]
 *   mesa larga de equipo en [4.2, 0, -4.9], con dos puestos (pantallas en x 3,4 y 5) · dispensador de agua en [7.7, 0, -7.8]
 */
const tx = una(() => ({
  ciudad: pinta(1536, 768, (c) => {
    rect(c, 0, 0, 1536, 768, degradado(c, 0, 640, "#4a5f9c", "#e07a62", "#ffcf7a"), 0);
    c.fillStyle = "#fff0b8"; c.beginPath(); c.arc(1040, 480, 74, 0, 7); c.fill();
    for (let i = 0; i < 9; i++) { c.fillStyle = "rgba(255,206,150,.5)"; c.beginPath(); c.ellipse(hash(i) * 1536, 120 + hash(i * 3) * 260, 150, 12 + hash(i) * 10, 0, 0, 7); c.fill(); }
    for (const [base, color, paso, s, luz] of [[560, "#a8607a", 70, 1, 0.12], [640, "#6b4a72", 92, 2, 0.3], [760, "#3a3258", 120, 3, 0.5]] as const) for (let x = -20; x < 1536; x += paso) {
      const h = 120 + hash(x * s + 3) * 260, w = paso - 8; rect(c, x, base + 60 - h, w, h + 220, color, s === 1 ? 0 : 4);
      if (hash(x * 3 + s) > 0.6) linea(c, [[x + w / 2, base + 60 - h], [x + w / 2, base + 20 - h]], color, 5);
      for (let i = 0; i < 44; i++) if (hash(x + i * 7 * s) < luz) { c.fillStyle = "#ffdc8a"; c.fillRect(x + 10 + (i % 4) * ((w - 18) / 4), base + 76 - h + Math.floor(i / 4) * 26, 9, 13); }
    }
  }),
  pared: pinta(1024, 512, (c) => { rect(c, 0, 0, 1024, 512, "#6d86a0", 0); manchas(c, 1024, 512, 44, "#2f4560", 2); manchas(c, 1024, 512, 24, "#dfe9ee", 7); rect(c, -8, 480, 1040, 40, "#3a4d66", 4); }),
  suelo: pinta(512, 512, (c) => { rect(c, 0, 0, 512, 512, "#8b7f86", 0); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const k = hash(i * 5 + j * 9); rect(c, i * 128, j * 128, 128, 128, k > 0.6 ? "#7d7280" : k > 0.25 ? "#8b7f86" : "#9a8c8e", 0); for (let q = 0; q < 14; q++) { c.fillStyle = "rgba(40,30,50,.14)"; const v = (i + j) % 2; c.fillRect(i * 128 + (v ? q * 9 : 6), j * 128 + (v ? 6 : q * 9), v ? 3 : 116, v ? 116 : 3); } } }, [4, 4]),
  grafica: pinta(512, 288, (c) => { rect(c, 0, 0, 512, 288, "#143049", 0); for (let y = 40; y < 288; y += 48) linea(c, [[20, y], [492, y]], "rgba(160,210,230,.2)", 3); for (let i = 0; i < 7; i++) { const h = 40 + i * 20 + hash(i) * 40; rect(c, 44 + i * 64, 256 - h, 38, h, i === 6 ? "#ffcf5c" : "#58b0c4", 0); } linea(c, [[60, 190], [130, 170], [190, 178], [256, 128], [320, 118], [384, 76], [452, 40]], "#ff8f6a", 8); }),
  hojas: pinta(512, 288, (c) => { rect(c, 0, 0, 512, 288, "#f3efe2", 0); rect(c, 0, 0, 512, 36, "#4f7fae", 0); for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) { c.fillStyle = hash(i * 3 + j * 7) > 0.75 ? "#e8b45c" : "rgba(60,80,100,.35)"; c.fillRect(18 + i * 82, 52 + j * 29, 60 * (0.5 + 0.5 * hash(i + j * 5)), 11); } }),
  blanca: pinta(640, 448, (c) => {
    rect(c, 0, 0, 640, 448, "#fbfaf2", 0); manchas(c, 640, 448, 12, "#9fb4c0", 3);
    linea(c, [[60, 400], [60, 170]], "#33507a", 6); linea(c, [[60, 400], [330, 400]], "#33507a", 6); linea(c, [[72, 370], [140, 330], [200, 346], [312, 196]], "#d5483a", 8); linea(c, [[290, 200], [314, 192], [318, 218]], "#d5483a", 8);
    for (let i = 0; i < 6; i++) { const x = 384 + (i % 3) * 78, y = 180 + Math.floor(i / 3) * 96; rect(c, x, y, 64, 64, ["#ffd75e", "#ff9d86", "#9fd6b4"][(i * 2) % 3], 4); linea(c, [[x + 12, y + 22], [x + 50, y + 22]], TINTA, 4); linea(c, [[x + 12, y + 40], [x + 38, y + 40]], TINTA, 4); }
  }),
}));
const Pantalla: React.FC<{ p: V3; rot?: number; map: "grafica" | "hojas" }> = ({ p, rot = 0, map }) => (
  <group position={p} rotation={[0, rot, 0]}>
    <Cil p={[0, 0.02, 0]} r={0.16} r2={0.14} h={0.03} color={0x2c3038} /><Caja p={[0, 0.16, -0.03]} s={[0.07, 0.28, 0.05]} color={0x2c3038} decor />
    <Caja p={[0, 0.52, 0]} s={[1.0, 0.6, 0.05]} color={0x23262e} decor /><Lamina p={[0, 0.525, 0.036]} w={0.92} h={0.52} map={tx()[map]} luz={1.35} />
  </group>
);
const SillaRueda: React.FC<{ p: V3; rot?: number; color?: number }> = ({ p, rot = 0, color = 0x2f5a70 }) => (
  <group position={p} rotation={[0, rot, 0]}>
    <Caja p={[0, 0.48, 0]} s={[0.6, 0.1, 0.56]} color={color} decor /><Caja p={[0, 1.0, -0.3]} s={[0.58, 0.8, 0.1]} color={color} decor /><Cil p={[0, 0.26, 0]} r={0.035} h={0.36} color={0x2c3038} />
    {[0, 1, 2, 3, 4].map((i) => <group key={i} rotation={[0, (i * 6.283) / 5, 0]}><Caja p={[0.15, 0.09, 0]} s={[0.3, 0.04, 0.05]} color={0x2c3038} decor /><Bola p={[0.29, 0.045, 0]} r={0.045} color={0x1b1d22} /></group>)}
  </group>
);

export const Despacho: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => {
  const x = tx();
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.4} techo={0x2f3f56} brillo={0.7} />
      {/* el ventanal */}
      <Lamina p={[-2.8, 3.0, -8.56]} w={11.2} h={5.6} map={x.ciudad} luz={1.35} />
      {[-8.4, -5.6, -2.8, 0, 2.8].map((k) => <Caja key={k} p={[k, 3.0, -8.48]} s={[0.12, 5.7, 0.12]} color={0x26303f} decor />)}{[0.2, 1.5, 5.8].map((y) => <Caja key={y} p={[-2.8, y, -8.475]} s={[11.3, 0.12, 0.15]} color={0x26303f} decor />)}
      <Charquito />
      {/* la pizarra blanca */}
      <Caja p={[5.6, 2.8, -8.53]} s={[3.3, 2.34, 0.08]} color={0xb7c0c8} decor /><Lamina p={[5.6, 2.8, -8.475]} w={3.14} h={2.2} map={x.blanca} /><Caja p={[5.6, 1.6, -8.42]} s={[2.4, 0.05, 0.16]} color={0xb7c0c8} decor />
      <Letrero id="pizarra" p={[5.6, 3.58, -8.46]} w={2.9} h={0.52} color="#24406e" fondo={null} tam={110} fuente="Caveat" />
      {/* mesa del jefe */}
      <Mesa p={[-1.2, 0, -6.4]} s={[2.5, 1.0]} alto={0.82} color={0x8a5a40} patas={0x26303f} nombre="mesa" /><Caja p={[-1.2, 0.46, -6.0]} s={[2.1, 0.5, 0.05]} color={0x6e4632} nombre="mesa" />
      <SillaRueda p={[-1.2, 0, -7.35]} color={0x7a2f34} />
      {/* el portátil, bajo: no le tapa la cara a quien se sienta */}
      <group position={[-0.72, 0.842, -6.5]} rotation={[0, 2.75, 0]}><Caja p={[0, 0, 0]} s={[0.6, 0.03, 0.4]} color={0xb7c0c8} decor /><group position={[0, 0.02, -0.19]} rotation={[-0.25, 0, 0]}><Caja p={[0, 0.17, 0]} s={[0.6, 0.36, 0.025]} color={0x8f9aa6} decor /><Lamina p={[0, 0.17, 0.02]} w={0.54} h={0.3} map={x.hojas} luz={1.35} /></group></group>
      <Caja p={[-1.35, 0.84, -6.55]} s={[0.36, 0.025, 0.26]} color={0xf6f0de} rot={0.15} decor /><Cil p={[-2.05, 0.89, -6.3]} r={0.065} r2={0.075} h={0.16} color={0xffd75e} />
      {/* lámpara de brazo */}
      <Cil p={[-2.2, 0.832, -6.7]} r={0.12} h={0.04} color={0x26303f} /><Cil p={[-2.2, 1.12, -6.7]} r={0.016} h={0.56} rot={[0, 0, 0.25]} color={0x26303f} lados={6} /><Cil p={[-2.12, 1.5, -6.7]} r={0.016} h={0.46} rot={[0, 0, -1]} color={0x26303f} lados={6} /><Cil p={[-1.9, 1.58, -6.7]} r={0.15} r2={0.05} h={0.16} color={0xe0604a} abierto />
      {/* mesa de equipo */}
      <Mesa p={[4.2, 0, -4.9]} s={[3.4, 1.2]} alto={0.8} color={0xe2c79a} patas={0x26303f} nombre="mesa" /><Pantalla p={[3.4, 0.8, -5.1]} rot={-0.15} map="grafica" /><Pantalla p={[5.0, 0.8, -5.1]} rot={0.15} map="hojas" />
      {[3.4, 5.0].map((k) => <group key={k}><Caja p={[k, 0.82, -4.6]} s={[0.56, 0.025, 0.2]} color={0xd6dbe0} decor /><SillaRueda p={[k, 0, -3.8]} rot={Math.PI} /></group>)}<Cil p={[4.2, 0.88, -4.7]} r={0.06} r2={0.07} h={0.15} color={0xe0604a} />
      {/* agua, archivador y plantas */}
      <Caja p={[7.7, 0.55, -7.9]} s={[0.55, 1.08, 0.5]} color={0xe8ecee} nombre="dispensador" /><Cil p={[7.7, 1.42, -7.9]} r={0.22} h={0.62} color={0x7fc3e0} rough={0.15} /><Caja p={[7.7, 0.86, -7.63]} s={[0.26, 0.1, 0.05]} color={0x4f7fae} decor />
      <Caja p={[3.35, 0.5, -8.15]} s={[0.9, 0.98, 0.56]} color={0xc7a04e} nombre="archivador" />{[0.3, 0.62].map((y) => <Caja key={y} p={[3.35, y + 0.1, -7.855]} s={[0.3, 0.04, 0.03]} color={0x6e5420} decor />)}<Fila p={[3.35, 1.0, -8.15]} largo={0.8} alto={0.36} paso={0.1} colores={[0xe0604a, 0x4f7fae, 0xf3efe2, 0x5a9a6e]} semilla={9} />
      <Planta p={[-6.9, 0, -7.0]} alto={2.4} maceta={0xf3efe2} hoja={0x3f7d5a} /><Planta p={[1.7, 0, -7.9]} alto={1.4} maceta={0xe0604a} hoja={0x4f9a5e} />
      {[-1.2, 4.2].map((k) => <Colgante key={k} p={[k, 4.1, k < 0 ? -6 : -4.7]} color={0x26303f} r={0.5} />)}
      <Luz p={[-1.4, 3.7, -5.4]} color={0xffd9a8} fuerza={26} dist={13} /><Luz p={[4.2, 3.8, -4.4]} color={0xffe2bc} fuerza={26} dist={13} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
/** la luz del ventanal en el suelo: dos rombos anaranjados, pintados */
const luzVentana = una(() => pinta(512, 256, (c) => { c.clearRect(0, 0, 512, 256); c.fillStyle = "rgba(255,170,96,.55)"; for (const x of [30, 200, 370]) { c.beginPath(); c.moveTo(x + 40, 6); c.lineTo(x + 150, 6); c.lineTo(x + 104, 250); c.lineTo(x - 22, 250); c.fill(); } }));
const Charquito: React.FC = () => <Lamina p={[-3.6, 0.014, -5.4]} w={8.4} h={4.4} map={luzVentana()} rot={[-Math.PI / 2, 0, 0]} luz={0.8} transparente />;
