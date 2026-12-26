import React from "react";
import { hash } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Cil, Cuarto, Lamina, Letrero, Luz, Planta, Silla, TINTA, Ventana, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · habitación de hospital, de día: limpia, clara y fría.
 *   CAMA a lo largo de z, centro [-1.6, 0, -6.6], colchón a y 0,78 (cabecera en la pared): quien está
 *     acostado, pos [-1.6, 0.82, -6.6] · quien visita, a su lado: [0.6, 0, -5.8] o sentado en [1.0, 0, -6.6]
 *   monitor en [0.05, 1.75, -8.1] · gotero en [-3.2, 0, -7.4] · puerta con su letrero en x 5,2 (pared del fondo)
 */
const tx = una(() => ({
  pared: pinta(1024, 512, (c) => {
    rect(c, 0, 0, 1024, 512, "#cfe6e0", 0); manchas(c, 1024, 512, 40, "#7fb0ab", 2); manchas(c, 1024, 512, 26, "#ffffff", 6);
    rect(c, -8, 318, 1040, 194, "#7dbab4", 0); manchas(c, 1024, 640, 24, "#3f7f7e", 9);
    rect(c, -8, 306, 1040, 16, "#f4f1e2", 4); rect(c, -8, 490, 1040, 30, "#4f8f8c", 4);
  }, [1, 1]),
  suelo: pinta(512, 512, (c) => {
    rect(c, 0, 0, 512, 512, "#dfe5dc", 0); manchas(c, 512, 512, 40, "#8ea9a4", 3);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if ((i * 3 + j * 5) % 7 === 0) rect(c, i * 128, j * 128, 128, 128, "#b9d5cd", 0);
    for (let i = 0; i <= 4; i++) { linea(c, [[i * 128, 0], [i * 128, 512]], "rgba(70,100,96,.35)", 3); linea(c, [[0, i * 128], [512, i * 128]], "rgba(70,100,96,.35)", 3); }
  }, [3, 3]),
  vista: pinta(512, 384, (c) => {
    rect(c, 0, 0, 512, 384, degradado(c, 0, 330, "#6fb6de", "#dff2f1"), 0);
    for (let i = 0; i < 4; i++) { c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.ellipse(60 + i * 130, 70 + hash(i) * 80, 56, 20, 0, 0, 7); c.fill(); }
    for (let i = 0; i < 7; i++) circulo(c, i * 86, 372, 62 + hash(i) * 22, i % 2 ? "#6fa766" : "#558f58", 4);
  }),
  puerta: pinta(256, 512, (c) => { rect(c, 0, 0, 256, 512, "#e9b566", 0); manchas(c, 256, 512, 14, "#9c6a2a", 3); rect(c, 6, 6, 244, 506, "rgba(0,0,0,0)", 9); rect(c, 142, 70, 66, 170, "#cfeaf0", 6); circulo(c, 40, 280, 13, "#e8eef0", 5); rect(c, 14, 400, 228, 92, "#c9d2d2", 5); }),
  pantalla: pinta(512, 256, (c) => {
    rect(c, 0, 0, 512, 256, "#0e2a33", 0); for (let x = 0; x < 512; x += 32) linea(c, [[x, 0], [x, 256]], "rgba(90,190,190,.16)", 2); for (let y = 0; y < 256; y += 32) linea(c, [[0, y], [512, y]], "rgba(90,190,190,.16)", 2);
    const pulso: [number, number][] = []; for (let k = 0; k < 4; k++) { const b = k * 128; pulso.push([b, 96], [b + 34, 96], [b + 42, 82], [b + 50, 96], [b + 58, 104], [b + 66, 26], [b + 76, 132], [b + 84, 96], [b + 104, 86], [b + 112, 96]); }
    pulso.push([512, 96]); linea(c, pulso, "#7dffa0", 7); const o: [number, number][] = []; for (let x = 0; x <= 512; x += 8) o.push([x, 196 + Math.sin((x / 512) * Math.PI * 8) * 20]); linea(c, o, "#ffd45c", 6);
  }, [1, 1]),
  cartel: pinta(256, 320, (c) => { rect(c, 0, 0, 256, 320, "#fff7e4", 8); circulo(c, 128, 112, 60, "#f08d78", 6); rect(c, 114, 72, 28, 80, "#fff7e4", 0); rect(c, 88, 98, 80, 28, "#fff7e4", 0); for (let i = 0; i < 4; i++) linea(c, [[46, 206 + i * 26], [210 - (i % 2) * 40, 206 + i * 26]], "#6a8f92", 8); }),
}));

export const Hospital: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => {
  const x = tx();
  // el pulso corre por la pantalla, a pasos (no gasta una textura nueva)
  x.pantalla.offset.x = (Math.floor(t * 15) / 15) * 0.25;
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.pared} alto={6.4} techo={0xf4f1e2} brillo={0.35} />
      <Ventana p={[-5.6, 3.1, -8.56]} w={3} h={2.4} vista={x.vista} luz={1.45} cruz={[1, 1]} />
      {/* persiana recogida */}
      {[0, 1, 2, 3].map((i) => <Caja key={i} p={[-5.6, 4.2 - i * 0.12, -8.38]} s={[3.1, 0.035, 0.12]} color={0xf6f3e8} decor />)}
      <Lamina p={[5.2, 1.55, -8.54]} w={1.6} h={3.1} map={x.puerta} />
      <Caja p={[5.2, 3.2, -8.5]} s={[1.9, 0.16, 0.16]} color={0xf4f1e2} decor />{[-1, 1].map((l) => <Caja key={l} p={[5.2 + l * 0.88, 1.56, -8.5]} s={[0.14, 3.1, 0.15]} color={0xf4f1e2} decor />)}
      <Letrero id="puerta" p={[5.2, 3.72, -8.5]} w={2.5} h={0.56} color="#ffffff" fondo="#d5483a" tam={92} />
      <Lamina p={[2.75, 2.75, -8.55]} w={1.2} h={1.5} map={x.cartel} />
      {/* panel de la cabecera, con sus tomas y su luz */}
      <Caja p={[-1.6, 2.2, -8.5]} s={[3.1, 0.34, 0.14]} color={0xf3efe0} decor />
      <Caja p={[-1.6, 2.44, -8.44]} s={[2.4, 0.08, 0.2]} color={0xffffff} decor />
      {[-0.9, -0.3, 0.3].map((d, i) => <Cil key={i} p={[-1.6 + d, 2.2, -8.41]} r={0.07} h={0.05} rot={[Math.PI / 2, 0, 0]} color={[0xe0b13c, 0x4f8fae, 0x5aa36b][i]} />)}
      {/* la cama: ruedas, bastidor, colchón, sábana doblada, almohada y barandillas */}
      {[-1, 1].flatMap((a) => [-7.9, -5.4].map((z) => <Cil key={`${a}${z}`} p={[-1.6 + a * 0.62, 0.11, z]} r={0.1} h={0.07} rot={[0, 0, Math.PI / 2]} color={0x33383c} />))}
      <Caja p={[-1.6, 0.42, -6.65]} s={[1.5, 0.12, 3.06]} color={0xb9c4c6} metal={0.3} decor />
      {[-7.6, -5.7].map((z) => <Caja key={z} p={[-1.6, 0.28, z]} s={[1.1, 0.2, 0.12]} color={0x8b979a} decor />)}
      <Caja p={[-1.6, 0.63, -6.65]} s={[1.52, 0.28, 2.95]} color={0xfaf6ea} decor />
      <Caja p={[-1.6, 0.665, -5.95]} s={[1.6, 0.31, 1.75]} color={0x63a9b5} decor />
      <Caja p={[-1.6, 0.69, -6.9]} s={[1.6, 0.31, 0.26]} color={0xffffff} decor />
      <mesh position={[-1.6, 0.87, -7.75]} rotation={[0.25, 0, 0]} castShadow><boxGeometry args={[1.05, 0.2, 0.5]} /><meshStandardMaterial color={0xffffff} roughness={0.9} /></mesh>
      <Caja p={[-1.6, 0.92, -8.2]} s={[1.62, 1.1, 0.1]} color={0xd8b07a} decor /><Caja p={[-1.6, 0.72, -5.06]} s={[1.62, 0.72, 0.1]} color={0xd8b07a} decor />
      {[-1, 1].map((l) => <group key={l}>{[0.86, 1.04].map((y) => <Caja key={y} p={[-1.6 + l * 0.85, y, -6.9]} s={[0.05, 0.05, 1.3]} color={0xdde5e6} metal={0.3} decor />)}{[-7.5, -6.9, -6.3].map((z) => <Caja key={z} p={[-1.6 + l * 0.85, 0.8, z]} s={[0.04, 0.56, 0.04]} color={0xdde5e6} decor />)}</group>)}
      {/* monitor sobre su soporte */}
      <Cil p={[0.05, 0.85, -8.15]} r={0.035} h={1.6} color={0xaab5b8} lados={8} /><Cil p={[0.05, 0.05, -8.1]} r={0.3} r2={0.24} h={0.08} color={0x6f7b7f} />
      <Caja p={[0.05, 1.86, -8.1]} s={[1.0, 0.66, 0.2]} color={0xe8ebe4} nombre="monitor" />
      <Lamina p={[0.05, 1.9, -7.985]} w={0.86} h={0.46} map={x.pantalla} luz={1.5} />
      {[0, 1, 2].map((i) => <Cil key={i} p={[-0.2 + i * 0.12, 1.6, -7.99]} r={0.025} h={0.03} rot={[Math.PI / 2, 0, 0]} color={[0xd5483a, 0xe0b13c, 0x5aa36b][i]} />)}
      {/* gotero */}
      <Cil p={[-3.2, 1.25, -7.4]} r={0.022} h={2.4} color={0xb9c4c6} lados={8} /><Cil p={[-3.2, 0.05, -7.4]} r={0.27} r2={0.2} h={0.06} color={0x6f7b7f} />
      <Caja p={[-3.2, 2.44, -7.4]} s={[0.5, 0.03, 0.03]} color={0xb9c4c6} decor /><Caja p={[-3.03, 2.1, -7.4]} s={[0.24, 0.46, 0.08]} color={0xbfe3ea} rough={0.2} decor /><Caja p={[-3.03, 2.0, -7.352]} s={[0.17, 0.18, 0.04]} color={0xffffff} decor />
      {/* mesilla con flores */}
      <Caja p={[1.3, 0.42, -8.0]} s={[0.78, 0.8, 0.58]} color={0xd8b07a} nombre="mesilla" /><Caja p={[1.3, 0.56, -7.695]} s={[0.6, 0.03, 0.03]} color={0x7a5a34} decor />
      <Cil p={[1.3, 0.95, -8.0]} r={0.08} r2={0.11} h={0.24} color={0x4f8fae} />
      {[0, 1, 2, 3, 4].map((i) => <group key={i}><Cil p={[1.3 + (i - 2) * 0.06, 1.18, -8.0]} r={0.01} h={0.34} color={0x4d8a4a} rot={[0, 0, (2 - i) * 0.2]} lados={6} /><Cil p={[1.3 + (i - 2) * 0.12, 1.38 - Math.abs(i - 2) * 0.05, -7.98]} r={0.085} r2={0.03} h={0.07} color={[0xf0c04a, 0xe0604a, 0xf4e9d0, 0xe0604a, 0xf0c04a][i]} rot={[1.2, 0, 0]} /></group>)}
      <Silla p={[2.6, 0, -6.9]} rot={-0.5} color={0x3f8f8c} patas={0x8b979a} />
      <Planta p={[7.3, 0, -7.6]} alto={1.9} maceta={0xf3efe0} hoja={0x4f9a5e} />
      <Letrero id="cama" p={[-1.6, 2.86, -8.52]} w={0.9} h={0.5} color={TINTA} fondo="#fff7e4" borde="#4f8f8c" tam={96} />
      <Luz p={[-1, 4.8, -4.8]} color={0xeaf6ff} fuerza={26} dist={14} /><Luz p={[4.4, 4.4, -5.2]} color={0xf4fbff} fuerza={16} dist={12} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
