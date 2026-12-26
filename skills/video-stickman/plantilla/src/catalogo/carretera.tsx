import React from "react";
import * as THREE from "three";
import { V3, hash } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Charco, Cielo, Cil, Letrero, Luz, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · carretera de noche entre pinos, con la luna llena y un coche parado con los faros encendidos.
 *   La CARRETERA va hacia el fondo (de z 8 a z -52), de x -3,4 a 3,4 · arcén de tierra a cada lado
 *   COCHE de cara a la cámara, centro [1.75, 0, -7.4] (x 0,75…2,75, z -9,4…-5,4). Delante de sus faros se está en [1.2, 0, -3.6]
 *   señal con su letrero en [-4.3, 0, -5.6] · quitamiedos en x ±4,9 · hito en [4.3, 0, -4]
 *   Momentos: `faros` = los faros se encienden ahí (sin él, están encendidos)
 */
const tx = una(() => ({
  cielo: pinta(2048, 640, (c) => {
    rect(c, 0, 0, 2048, 640, degradado(c, 0, 600, "#0c1740", "#27407c", "#6a7fae"), 0);
    for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(255,248,220,${0.35 + 0.6 * hash(i)})`; const r = 1 + hash(i * 3) * 2.2; c.beginPath(); c.arc(hash(i * 7) * 2048, hash(i * 11) * 420, r, 0, 7); c.fill(); }
    const g = c.createRadialGradient(920, 376, 30, 920, 376, 190); g.addColorStop(0, "rgba(255,240,190,.55)"); g.addColorStop(1, "rgba(255,240,190,0)"); c.fillStyle = g; c.fillRect(0, 0, 2048, 640);
    circulo(c, 920, 376, 54, "#fff3cd", 0); c.fillStyle = "rgba(206,186,140,.55)"; for (const [x, y, r] of [[904, 360, 12], [940, 390, 16], [922, 412, 8], [944, 350, 7]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
    for (let i = 0; i < 9; i++) { c.fillStyle = "rgba(150,170,214,.28)"; c.beginPath(); c.ellipse(hash(i * 5) * 2048, 120 + i * 38, 190, 13, 0, 0, 7); c.fill(); }
    // los montes y la línea de pinos
    for (const [base, color, paso, alto] of [[470, "#33497c", 90, 120], [540, "#1f3059", 60, 90]] as const) { c.fillStyle = color; c.beginPath(); c.moveTo(0, 640); for (let x = 0; x <= 2048; x += paso) c.lineTo(x, base - alto * hash(x + paso)); c.lineTo(2048, 640); c.fill(); }
    c.fillStyle = "#111d3a"; for (let x = -10; x < 2048; x += 22) { const h = 60 + hash(x * 3) * 80; c.beginPath(); c.moveTo(x, 640); c.lineTo(x + 15, 610 - h); c.lineTo(x + 30, 640); c.fill(); }
  }),
  asfalto: pinta(512, 1024, (c) => {
    rect(c, 0, 0, 512, 1024, "#4c5568", 0); manchas(c, 512, 1024, 70, "#161c2c", 5); manchas(c, 512, 1024, 34, "#93a0ba", 9);
    c.fillStyle = "#f2e6bc"; for (const y of [60, 572]) c.fillRect(244, y, 24, 300); c.fillRect(28, 0, 14, 1024); c.fillRect(470, 0, 14, 1024);
    linea(c, [[130, 200], [150, 260], [120, 330], [146, 400]], "rgba(15,20,34,.5)", 4); linea(c, [[380, 700], [356, 770], [390, 850]], "rgba(15,20,34,.5)", 4);
  }, [1, 6]),
  hierba: pinta(512, 512, (c) => { rect(c, 0, 0, 512, 512, "#2c4a44", 0); manchas(c, 512, 512, 60, "#0f2226", 3); for (let i = 0; i < 420; i++) { const a = hash(i) * 512, b = hash(i * 3) * 512; linea(c, [[a, b], [a + (hash(i * 5) - 0.5) * 10, b - 14]], hash(i * 7) > 0.5 ? "rgba(98,146,116,.55)" : "rgba(14,30,32,.6)", 3); } }, [10, 14]),
}));
/** un pino de tres faldas; los de lejos, oscuros */
const Pino: React.FC<{ p: V3; h: number; k: number }> = ({ p, h, k }) => (
  <group position={p}>
    <Cil p={[0, h * 0.1, 0]} r={h * 0.035} h={h * 0.2} color={0x3a2a2c} lados={8} />
    {[0, 1, 2].map((i) => <Cil key={i} p={[0, h * (0.34 + i * 0.22), 0]} r={h * (0.21 - i * 0.05)} r2={0.01} h={h * 0.36} color={new THREE.Color(0x2f5a54).offsetHSL(0, 0, (hash(k + i) - 0.6) * 0.07).getHex()} lados={9} rough={0.95} />)}
  </group>
);
const AZUL = 0xb23c2e;
const Coche: React.FC<{ on: boolean }> = ({ on }) => (
  <group position={[1.75, 0, -7.4]}>
    <Caja p={[0, 0.68, 0]} s={[1.96, 0.62, 4]} color={AZUL} rough={0.35} metal={0.15} nombre="coche" />
    <Caja p={[0, 1.28, -0.35]} s={[1.6, 0.62, 2.1]} color={AZUL} rough={0.35} metal={0.15} nombre="coche" />
    <Caja p={[0, 1.3, 0.72]} s={[1.42, 0.46, 0.05]} color={0x7fa4c8} rough={0.12} decor />{[-1, 1].map((l) => <Caja key={l} p={[l * 0.815, 1.3, -0.35]} s={[0.04, 0.42, 1.8]} color={0x33486c} rough={0.12} decor />)}
    {/* parrilla, matrícula, parachoques */}
    <Caja p={[0, 0.72, 2.02]} s={[0.9, 0.26, 0.05]} color={0x1d222c} decor />{[-0.06, 0.06].map((y) => <Caja key={y} p={[0, 0.72 + y, 2.055]} s={[0.84, 0.03, 0.02]} color={0xc9d3d6} decor />)}<Caja p={[0, 0.42, 2.05]} s={[2.02, 0.16, 0.16]} color={0xc9d3d6} metal={0.3} nombre="coche" /><Caja p={[0, 0.43, 2.15]} s={[0.5, 0.13, 0.02]} color={0xfff7e4} decor />
    {[-1, 1].map((l) => <group key={l}><Cil p={[l * 0.7, 0.76, 2.03]} r={0.19} h={0.07} rot={[Math.PI / 2, 0, 0]} color={0xc9d3d6} /><Cil p={[l * 0.7, 0.76, 2.075]} r={0.15} h={0.05} rot={[Math.PI / 2, 0, 0]} color={0xfff0b8} brilla={on ? 2.3 : 0.35} /><Caja p={[l * 1.06, 1.12, 0.62]} s={[0.16, 0.13, 0.1]} color={AZUL} decor /></group>)}
    {[-1, 1].flatMap((l) => [-1.25, 1.3].map((z) => <group key={`${l}${z}`}><Cil p={[l * 0.92, 0.36, z]} r={0.36} h={0.24} rot={[0, 0, Math.PI / 2]} color={0x181b22} solido="coche" /><Cil p={[l * 1.05, 0.36, z]} r={0.18} h={0.03} rot={[0, 0, Math.PI / 2]} color={0xb9c4c6} /></group>))}
  </group>
);

export const Carretera: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const x = tx();
  const on = momentos.faros === undefined || t >= momentos.faros;
  return (
    <group>
      <Cielo r={58} h={52} y={13} map={x.cielo} luz={1.35} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -22]} receiveShadow><planeGeometry args={[80, 66]} /><meshStandardMaterial map={x.hierba} roughness={0.98} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, -22]} receiveShadow><planeGeometry args={[6.8, 60]} /><meshStandardMaterial map={x.asfalto} roughness={0.85} /></mesh>
      {/* quitamiedos: el poste, la banda y sus reflectantes */}
      {[-1, 1].map((l) => (
        <group key={l}>
          <Caja p={[l * 4.9, 0.6, -18]} s={[0.08, 0.26, 42]} color={0xaeb9cc} metal={0.2} decor />
          {Array.from({ length: 12 }, (_, i) => <group key={i}><Caja p={[l * 4.98, 0.34, 1 - i * 3.2]} s={[0.1, 0.72, 0.12]} color={0x7d889c} nombre="quitamiedos" /><Caja p={[l * 4.84, 0.6, 1 - i * 3.2]} s={[0.02, 0.1, 0.14]} color={0xffb04a} decor /></group>)}
        </group>
      ))}
      {/* los pinos, en dos filas a cada lado */}
      {Array.from({ length: 22 }, (_, i) => { const l = i % 2 ? 1 : -1, f = Math.floor(i / 2); return <Pino key={i} p={[l * (6.8 + hash(i * 3) * 4.6), -0.05, -1.5 - f * 3.1 - hash(i) * 1.4]} h={5 + hash(i * 7) * 3.6} k={i} />; })}
      <Coche on={on} />
      {/* la luz de los faros en el asfalto */}
      {on ? <>{[1.05, 2.45].map((k) => <Charco key={k} p={[k, 0.012, -2.9]} w={2.2} h={5.6} color={0xffdf9a} fuerza={0.6} />)}<Luz p={[1.75, 1.0, -4.4]} color={0xffe0a0} fuerza={11} dist={9} /></> : null}
      {/* la señal del pueblo */}
      <Cil p={[-4.3, 1.1, -5.6]} r={0.05} h={2.2} color={0x7d889c} lados={8} solido="señal" /><Caja p={[-4.3, 2.3, -5.56]} s={[2.2, 0.86, 0.06]} color={0xe9eef2} decor /><Letrero id="senal" p={[-4.3, 2.3, -5.515]} w={2.1} h={0.76} color="#ffffff" fondo="#2f6f5c" borde="#ffffff" tam={96} />
      {/* hito kilométrico y piedras */}
      <Caja p={[4.3, 0.3, -4]} s={[0.3, 0.6, 0.18]} color={0xf0ead6} nombre="hito" /><Caja p={[4.3, 0.52, -3.893]} s={[0.31, 0.13, 0.02]} color={0xd5483a} decor />
      {[[-3.9, -2.6, 0.2], [-5.7, -4, 0.34], [5.8, -6.2, 0.4], [4.2, -8, 0.22]].map(([a, b, r], i) => <Bola key={i} p={[a, r * 0.4, b]} r={r} s={[1.3, 0.8, 1]} color={0x6b7688} />)}
      <Luz p={[-3, 5, -2.4]} color={0x9fb8ff} fuerza={26} dist={16} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
