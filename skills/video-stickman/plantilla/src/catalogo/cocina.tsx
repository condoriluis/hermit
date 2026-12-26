import React from "react";
import * as THREE from "three";
import { hash } from "../base";
import { Destellos, Caja } from "./utileria";
import { Fruta, Limon } from "./comida";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Cil, Colgante, Cuarto, Fila, Lamina, Letrero, Luz, Mesa, Silla, TINTA, Ventana, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · cocina de una casa, por la mañana.
 *   ENCIMERA a lo largo del fondo (z -8,5…-7,5, tablero a y 0,95): fregadero en x -1,6 bajo la ventana, fogón en x 1,5
 *   nevera en x 4,3 · MESA en [-2.6, 0, -4.6] (tablero a 0,8), con sillas en x -4,1 (mira a +x) y x -1,1 (mira a -x)
 *   delante de la encimera se está de pie en z -6,6
 */
const tx = una(() => ({
  pared: pinta(1024, 512, (c) => {
    rect(c, 0, 0, 1024, 512, "#f0cf8a", 0); manchas(c, 1024, 512, 40, "#c98a3c", 2); manchas(c, 1024, 512, 24, "#fff4d2", 7);
    // azulejos detrás de la encimera
    for (let y = 262; y < 512; y += 42) for (let x = 0; x < 1024; x += 42) { const k = x * 3 + y; rect(c, x, y, 42, 42, hash(k) > 0.82 ? "#7fb7b0" : hash(k) > 0.7 ? "#e88f63" : "#fbf0d8", 0); }
    for (let y = 262; y < 512; y += 42) linea(c, [[0, y], [1024, y]], "rgba(120,86,52,.4)", 3);
    for (let x = 0; x < 1024; x += 42) linea(c, [[x, 262], [x, 512]], "rgba(120,86,52,.4)", 3);
    rect(c, -8, 252, 1040, 14, "#c9683f", 4);
  }, [2, 1]),
  suelo: pinta(512, 512, (c) => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) rect(c, i * 128, j * 128, 128, 128, (i + j) % 2 ? "#f1e3c4" : "#b7573b", 0);
    manchas(c, 512, 512, 44, "#5a2c1c", 3); for (let i = 0; i <= 4; i++) { linea(c, [[i * 128, 0], [i * 128, 512]], "rgba(70,34,22,.5)", 3); linea(c, [[0, i * 128], [512, i * 128]], "rgba(70,34,22,.5)", 3); }
  }, [5, 5]),
  vista: pinta(512, 384, (c) => {
    rect(c, 0, 0, 512, 384, degradado(c, 0, 320, "#8fd0ea", "#fff0c0"), 0); circulo(c, 400, 86, 40, "#fff3b0", 0);
    for (let i = 0; i < 5; i++) circulo(c, i * 120, 360, 90 + hash(i) * 26, i % 2 ? "#8dbd63" : "#6fa757", 4);
    rect(c, 190, 214, 110, 88, "#f2dfba", 5); c.fillStyle = "#c9573b"; c.beginPath(); c.moveTo(174, 216); c.lineTo(245, 158); c.lineTo(316, 216); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 5; c.stroke(); rect(c, 230, 250, 30, 52, "#7a4a2c", 4);
  }),
  puerta: pinta(192, 256, (c) => { rect(c, 0, 0, 192, 256, "#4f8f86", 0); manchas(c, 192, 256, 12, "#1f4b48", 3); rect(c, 8, 8, 176, 240, "rgba(0,0,0,0)", 5); rect(c, 28, 30, 136, 196, "#5fa197", 5); linea(c, [[36, 38], [36, 218]], "rgba(230,255,240,.4)", 5); }),
  iman: pinta(256, 384, (c) => { c.clearRect(0, 0, 256, 384); rect(c, 30, 30, 90, 110, "#fff7dc", 4); circulo(c, 75, 76, 22, "#f0b23c", 4); for (const a of [0, 1, 2, 3, 4, 5]) linea(c, [[75 + Math.cos(a) * 28, 76 + Math.sin(a) * 28], [75 + Math.cos(a) * 38, 76 + Math.sin(a) * 38]], "#e08a2c", 5); rect(c, 140, 70, 80, 60, "#a9d3dc", 4); linea(c, [[150, 116], [174, 90], [190, 108], [212, 84]], "#3f7d4a", 6); circulo(c, 75, 30, 8, "#d5483a", 3); circulo(c, 180, 70, 8, "#4f8fae", 3); }),
}));
const NARANJA = 0xf08a3c;

export const Cocina: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => {
  const x = tx();
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.2} techo={0xfff1d0} brillo={0.4} />
      <Ventana p={[-1.6, 2.95, -8.56]} w={2.6} h={1.9} vista={x.vista} luz={1.5} />
      {/* cortinas cortas de cuadros */}
      {Array.from({ length: 9 }, (_, i) => <Caja key={i} p={[-2.96 + i * 0.34, 3.86 - (i % 2) * 0.05, -8.3]} s={[0.33, 0.5, 0.05 + (i % 2) * 0.05]} color={i % 2 ? 0xd9523c : 0xfbeed2} decor />)}
      <Cil p={[-1.6, 4.12, -8.31]} r={0.03} h={3.4} rot={[0, 0, Math.PI / 2]} color={0x7a4a2c} lados={8} />
      {/* muebles de abajo y encimera */}
      {[-4.75, -3.7, -2.65, -1.6, -0.55, 2.55].map((k, i) => (
        <group key={i}><Caja p={[k, 0.47, -8.0]} s={[1.03, 0.84, 0.9]} color={0x3f7a73} nombre="encimera" /><Lamina p={[k, 0.49, -7.535]} w={0.95} h={0.78} map={x.puerta} /><Cil p={[k + (i % 2 ? -0.36 : 0.36), 0.62, -7.5]} r={0.035} h={0.05} rot={[Math.PI / 2, 0, 0]} color={0xe9c46a} /></group>
      ))}
      <Caja p={[-2.4, 0.93, -7.98]} s={[5.8, 0.09, 1.02]} color={0xf4e6c8} rough={0.4} nombre="encimera" /><Caja p={[2.56, 0.93, -7.98]} s={[1.08, 0.09, 1.02]} color={0xf4e6c8} rough={0.4} nombre="encimera" />
      {/* fregadero y grifo */}
      <Caja p={[-1.6, 0.985, -7.9]} s={[1.0, 0.03, 0.6]} color={0x9fb2b8} metal={0.4} decor />
      <Cil p={[-1.6, 1.2, -8.3]} r={0.035} h={0.44} color={0xc9d3d6} metal={0.5} /><Cil p={[-1.6, 1.42, -8.16]} r={0.03} h={0.34} rot={[Math.PI / 2, 0, 0]} color={0xc9d3d6} metal={0.5} />
      {/* fogón con horno, olla y vapor */}
      <Caja p={[1.5, 0.48, -7.98]} s={[1.06, 0.94, 0.98]} color={0xf6efe0} nombre="fogón" /><Caja p={[1.5, 0.42, -7.475]} s={[0.8, 0.46, 0.02]} color={0x2e2a2c} decor /><Caja p={[1.5, 0.72, -7.45]} s={[0.8, 0.04, 0.05]} color={0xb9c4c6} decor />
      {[-0.34, -0.12, 0.12, 0.34].map((d) => <Cil key={d} p={[1.5 + d, 0.85, -7.47]} r={0.04} h={0.05} rot={[Math.PI / 2, 0, 0]} color={0x2e2a2c} />)}
      <Caja p={[1.5, 0.965, -7.98]} s={[0.98, 0.04, 0.86]} color={0x35323a} decor />
      <Cil p={[1.27, 1.17, -8.05]} r={0.25} h={0.36} color={0xd9523c} rough={0.4} /><Cil p={[1.27, 1.37, -8.05]} r={0.26} h={0.05} color={0xb23c2a} rough={0.4} /><Bola p={[1.27, 1.43, -8.05]} r={0.045} color={0x2e2a2c} />
      <Cil p={[1.8, 1.01, -7.8]} r={0.2} r2={0.23} h={0.07} color={0x2e2a2c} /><Cil p={[1.95, 1.04, -7.45]} r={0.025} h={0.5} rot={[Math.PI / 2, 0, -0.4]} color={0x7a4a2c} lados={8} />
      {Array.from({ length: 4 }, (_, i) => { const u = (Math.floor(t * 12) / 12 * 0.4 + i / 4) % 1; return <mesh key={i} position={[1.27 + Math.sin(u * 6 + i) * 0.09, 1.52 + u * 0.95, -8.0]} scale={0.07 + u * 0.13} layers={1}><sphereGeometry args={[1, 10, 8]} /><meshBasicMaterial color={0xffffff} transparent opacity={0.32 * (1 - u) * Math.min(1, u * 6)} depthWrite={false} /></mesh>; })}
      {/* campana */}
      <Caja p={[1.5, 3.0, -8.2]} s={[1.2, 0.2, 0.72]} color={0xc9683f} decor /><Caja p={[1.5, 4.0, -8.3]} s={[0.6, 1.86, 0.46]} color={0xd97a4c} decor />
      {/* alacenas y baldas con tarros */}
      {[-4.9, -3.95].map((k) => <group key={k}><Caja p={[k, 3.0, -8.28]} s={[0.92, 1.5, 0.58]} color={0x3f7a73} decor /><Lamina p={[k, 3.0, -7.975]} w={0.86} h={1.42} map={x.puerta} /></group>)}
      {[2.35, 3.0].map((y, i) => <group key={y}><Caja p={[2.75, y, -8.36]} s={[1.1, 0.06, 0.4]} color={0x8a5530} decor /><Fila p={[2.75, y + 0.035, -8.36]} largo={0.98} alto={0.36} paso={0.2} fondo={0.32} redonda colores={[0xe9c46a, 0xd9523c, 0xf4e6c8, 0x7fb7b0]} semilla={i + 2} /></group>)}
      {/* nevera, con dibujos pegados */}
      <Caja p={[4.3, 1.42, -8.0]} s={[1.35, 2.76, 1.0]} color={0x8fc4bd} rough={0.35} nombre="nevera" /><Caja p={[4.3, 1.86, -7.488]} s={[1.3, 0.03, 0.02]} color={0x2f5a56} decor />
      {[2.25, 1.3].map((y) => <Caja key={y} p={[3.78, y, -7.44]} s={[0.06, 0.5, 0.08]} color={0xe7eceb} metal={0.4} decor />)}
      <Lamina p={[4.5, 1.12, -7.47]} w={0.78} h={1.17} map={x.iman} transparente />
      {/* la mesa del desayuno */}
      <Mesa p={[-2.6, 0, -4.6]} s={[2.1, 1.15]} color={0xc98a4c} patas={0x8a5530} />
      <Silla p={[-4.1, 0, -4.6]} rot={Math.PI / 2} color={0xd9523c} patas={0x8a5530} /><Silla p={[-1.1, 0, -4.6]} rot={-Math.PI / 2} color={0xd9523c} patas={0x8a5530} />
      <Cil p={[-2.6, 0.86, -4.65]} r={0.2} r2={0.34} h={0.13} color={0x4f8fae} rough={0.35} />
      <Fruta cual="pera" p={[-2.74, 0.98, -4.64]} r={0.1} rot={[0.2, 0, 0.35]} /><Fruta cual="naranja" p={[-2.48, 0.97, -4.6]} r={0.105} rot={[0.6, 0, -0.3]} /><Fruta cual="manzana" p={[-2.6, 0.97, -4.79]} r={0.1} rot={[0.1, 0, 0.1]} /><Limon p={[-2.58, 0.97, -4.54]} r={0.08} rot={[0.2, 0.3, 1.3]} />
      {[-3.3, -1.95].map((k, i) => <group key={k}><Cil p={[k, 0.825, -4.45]} r={0.2} r2={0.22} h={0.035} color={0xfffaf0} /><Cil p={[k + 0.3, 0.88, -4.75]} r={0.06} r2={0.075} h={0.15} color={i ? 0xf0c04a : 0xd9523c} /></group>)}
      {/* la hilera de sartenes y la hora */}
      <Letrero id="pizarra" p={[6.6, 2.7, -8.54]} w={2} h={1.5} color="#fbf3dc" fondo="#2f4038" borde="#a86a3a" tam={120} fuente="Caveat" />
      <Colgante p={[-2.6, 3.5, -4.6]} color={0xd9523c} r={0.5} cable={2.6} />
      <Luz p={[-2.6, 3.2, -4.4]} color={0xffd9a0} fuerza={16} dist={11} /><Luz p={[1.8, 4.6, -4.6]} color={0xfff0d6} fuerza={26} dist={14} />
      {/* jarrón en el alféizar */}
      <Cil p={[-0.7, 1.12, -8.2]} r={0.08} r2={0.1} h={0.26} color={0xf0c04a} />
      {[0, 1, 2].map((i) => <Bola key={i} p={[-0.78 + i * 0.08, 1.38 + (i % 2) * 0.08, -8.2]} r={0.09} color={i % 2 ? 0x8dbd63 : 0x5c9a4e} />)}
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
