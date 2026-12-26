import React from "react";
import { hash, suave } from "../base";
import { Destellos, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Bola, Cil, Colgante, Cuarto, Lamina, Letrero, Luz, Mesa, Silla, TINTA, Ventana, circulo, degradado, linea, manchas, pinta, rect, una } from "./piezas";

/**
 * Catálogo · sala de un juzgado, con madera oscura y luz de ventana alta.
 *   ESTRADO del juez: tarima a y 0,45 (z -8,4…-6,4) y su banco delante, con el tablero a y 1,62.
 *     El juez, de pie detrás: pos [0, 0.45, -7.6] · el mazo, en [0.75, 1.68, -6.85]
 *   Momentos: `golpe` = el mazo golpea ahí
 *   mesa de la acusada parte [-2.9, 0, -4] y mesa de la otra [2.9, 0, -4] (tablero a 0,8): quien se sienta, en z -4,75
 *   testigo: su tribuna en [4.6, 0, -6.6], de pie dentro en y 0,2 · barandilla del público en z -1,2
 */
/** una bandera caída de su asta: el paño recoge abajo y hace pliegues */
const bandera = (a: string, b: string) => pinta(192, 512, (c) => {
  c.clearRect(0, 0, 192, 512);
  c.beginPath(); c.moveTo(6, 8); c.quadraticCurveTo(120, 40, 184, 150); c.lineTo(150, 440); c.quadraticCurveTo(120, 470, 96, 440); c.quadraticCurveTo(60, 500, 10, 470); c.closePath();
  c.fillStyle = a; c.fill(); c.save(); c.clip(); c.fillStyle = b; c.beginPath(); c.moveTo(60, 0); c.lineTo(120, 0); c.lineTo(104, 512); c.lineTo(62, 512); c.fill();
  for (const x of [34, 82, 128]) linea(c, [[x, 40], [x + 6, 250], [x - 6, 500]], "rgba(20,10,8,.28)", 9); c.restore();
  c.strokeStyle = TINTA; c.lineWidth = 6; c.stroke();
});
const tx = una(() => ({
  madera: pinta(1024, 512, (c) => {
    rect(c, 0, 0, 1024, 512, "#8a4f2a", 0); manchas(c, 1024, 512, 50, "#4a2411", 1); manchas(c, 1024, 512, 24, "#e2a05c", 4);
    for (let i = 0; i < 240; i++) linea(c, [[hash(i) * 1024, hash(i * 3) * 512], [hash(i) * 1024 + 60 + hash(i * 5) * 120, hash(i * 3) * 512 + 2]], "rgba(60,28,12,.16)", 2);
    rect(c, 0, 0, 1024, 30, "#6b3a1d", 5); rect(c, 0, 318, 1024, 22, "#6b3a1d", 5); rect(c, 0, 480, 1024, 32, "#54290f", 5);
    for (let x = 18; x < 1024; x += 170) { rect(c, x, 52, 136, 246, "#96592f", 5); rect(c, x + 16, 68, 104, 214, "#a4663a", 4); rect(c, x, 358, 136, 104, "#7d4524", 5); linea(c, [[x + 22, 74], [x + 22, 276]], "rgba(255,214,150,.4)", 4); }
  }, [2, 1]),
  suelo: pinta(512, 512, (c) => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { rect(c, i * 128, j * 128, 128, 128, (i + j) % 2 ? "#cdb492" : "#9c7152", 0); }
    manchas(c, 512, 512, 40, "#4a2c18", 3); for (let i = 0; i <= 4; i++) { linea(c, [[i * 128, 0], [i * 128, 512]], "rgba(50,30,18,.45)", 3); linea(c, [[0, i * 128], [512, i * 128]], "rgba(50,30,18,.45)", 3); }
  }, [4, 4]),
  emblema: pinta(512, 512, (c) => {
    c.clearRect(0, 0, 512, 512); circulo(c, 256, 256, 240, "#c99a3f", 10); circulo(c, 256, 256, 204, "#6b2f22", 8);
    // la balanza
    rect(c, 246, 130, 20, 230, "#f2cf77", 5); rect(c, 190, 356, 132, 24, "#f2cf77", 5); circulo(c, 256, 122, 20, "#f2cf77", 5);
    linea(c, [[112, 178], [400, 158]], "#f2cf77", 16);
    for (const [x, y] of [[120, 178], [392, 160]]) { linea(c, [[x, y], [x - 46, y + 110]], "#f2cf77", 5); linea(c, [[x, y], [x + 46, y + 110]], "#f2cf77", 5); c.fillStyle = "#f2cf77"; c.beginPath(); c.arc(x, y + 110, 54, 0, Math.PI); c.fill(); c.strokeStyle = TINTA; c.lineWidth = 5; c.stroke(); }
  }),
  banderaA: bandera("#a83c31", "#e9c46a"), banderaB: bandera("#2c5f86", "#f3ead2"),
  vista: pinta(256, 512, (c) => { rect(c, 0, 0, 256, 512, degradado(c, 0, 512, "#8cc2dd", "#fbeec6"), 0); for (let i = 0; i < 5; i++) { c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.ellipse(hash(i) * 256, 80 + hash(i * 3) * 300, 60, 18, 0, 0, 7); c.fill(); } }),
  panel: pinta(256, 256, (c) => { rect(c, 0, 0, 256, 256, "#7a4323", 0); manchas(c, 256, 256, 16, "#3c1c0c", 2); rect(c, 22, 26, 212, 204, "#935730", 6); rect(c, 46, 50, 164, 156, "#a3663a", 5); linea(c, [[54, 58], [54, 198]], "rgba(255,214,150,.45)", 5); }),
}));
/** frente de un mueble con sus cuarterones: `n` paneles pintados sobre la caja, a 1 cm de su cara */
const Frente: React.FC<{ x: number; y: number; z: number; w: number; h: number; n: number }> = ({ x, y, z, w, h, n }) => (
  <>{Array.from({ length: n }, (_, i) => <Lamina key={i} p={[x - w / 2 + (w / n) * (i + 0.5), y, z]} w={w / n - 0.03} h={h} map={tx().panel} rough={0.6} />)}</>
);

export const Juzgado: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const x = tx();
  // el mazo se levanta, golpea justo en `golpe` y se queda quieto
  const falta = (momentos.golpe ?? -9) - t;
  const sube = suave(falta, 0, 0.1) * (1 - suave(falta, 0.2, 0.5));
  return (
    <group>
      <Cuarto suelo={x.suelo} pared={x.madera} alto={7} techo={0x5a2f17} brillo={0.4} />
      <Lamina p={[0, 5.0, -8.54]} w={1.9} h={1.9} map={x.emblema} transparente />
      <Letrero id="sala" p={[0, 3.72, -8.52]} w={3.3} h={0.56} color="#f6d98c" fondo="#4a2010" borde="#c99a3f" tam={92} />
      {[-5.6, 5.6].map((k) => <Ventana key={k} p={[k, 4.7, -8.56]} w={1.5} h={3} vista={x.vista} marco={0x5a2f17} luz={1.5} cruz={[1, 3]} />)}
      {/* tarima, banco del juez y su silla */}
      <Caja p={[0, 0.22, -7.42]} s={[5.8, 0.44, 2.0]} color={0x6e3c20} nombre="tarima" />
      <Caja p={[0, 0.2, -6.2]} s={[3.2, 0.2, 0.42]} color={0x7d4524} nombre="tarima" />
      <Caja p={[0, 1.0, -6.85]} s={[4.4, 1.14, 0.6]} color={0x7a4323} nombre="estrado" />
      <Caja p={[0, 1.6, -6.85]} s={[4.7, 0.09, 0.84]} color={0x4f2812} nombre="estrado" />
      <Frente x={0} y={1.0} z={-6.535} w={4.3} h={1.02} n={4} />
      <Caja p={[0, 1.55, -8.12]} s={[0.95, 1.9, 0.14]} color={0x7a2a22} decor />
      <Bola p={[0, 2.56, -8.12]} r={0.12} color={0xd9ab4c} />
      {/* mazo, su base y los expedientes */}
      <Cil p={[0.75, 1.675, -6.85]} r={0.13} h={0.05} color={0x5a2c14} />
      <group position={[1.24, 1.665, -6.85]} rotation={[0, 0.3, -0.22 - 0.95 * sube]}>
        <Cil p={[-0.48, 0, 0]} r={0.085} h={0.24} color={0x9c5a2c} /><Cil p={[-0.48, 0, 0]} r={0.09} h={0.05} color={0xe5bc58} />
        <Cil p={[-0.2, 0, 0]} r={0.022} h={0.5} color={0xc98a4c} rot={[0, 0, Math.PI / 2]} lados={8} />
      </group>
      {[0, 1, 2].map((i) => <Caja key={i} p={[-1.35 + i * 0.03, 1.69 + i * 0.075, -6.86]} s={[0.5, 0.06, 0.36]} color={[0xb8402f, 0xe9d8ae, 0x3f6b7a][i]} rot={0.1 * i} decor />)}
      {/* banderas a los lados del emblema */}
      {[-2.5, 2.5].map((k, i) => (
        <group key={k} position={[k, 0, -8.05]}>
          <Cil p={[0, 1.8, 0]} r={0.03} h={3.5} color={0xc99a3f} lados={8} /><Bola p={[0, 3.6, 0]} r={0.08} color={0xe5bc58} />
          <Lamina p={[(i ? -1 : 1) * 0.34, 2.55, 0.03]} w={0.72} h={1.9} map={i ? x.banderaB : x.banderaA} transparente />
        </group>
      ))}
      {/* tribuna del testigo */}
      <Caja p={[4.6, 0.1, -6.7]} s={[1.7, 0.2, 1.5]} color={0x6e3c20} nombre="tribuna" />
      <Caja p={[4.6, 0.72, -5.98]} s={[1.7, 1.02, 0.12]} color={0x7a4323} nombre="tribuna" /><Caja p={[4.6, 1.26, -5.98]} s={[1.84, 0.08, 0.26]} color={0x4f2812} nombre="tribuna" />
      <Frente x={4.6} y={0.72} z={-5.91} w={1.62} h={0.96} n={2} />
      {/* mesas de las partes, con papeles y su silla */}
      {[-2.9, 2.9].map((k, i) => (
        <group key={k}>
          <Mesa p={[k, 0, -4]} s={[2.2, 0.85]} color={0x8f5430} patas={0x55290f} nombre="mesa" />
          <Silla p={[k, 0, -4.9]} color={0x7a2a22} patas={0x4a2411} />
          <Caja p={[k - 0.5, 0.825, -3.95]} s={[0.42, 0.03, 0.3]} color={0xf3ead2} rot={0.15} decor />
          <Caja p={[k + 0.45, 0.85, -3.98]} s={[0.5, 0.08, 0.36]} color={i ? 0x3f6b7a : 0xb8402f} rot={-0.12} decor />
          <Cil p={[k + 0.92, 0.89, -4.1]} r={0.05} h={0.17} color={0xbfe0e6} />
        </group>
      ))}
      {/* barandilla del público (con el paso libre en medio) */}
      {[-1, 1].map((l) => (
        <group key={l}>
          <Caja p={[l * 5, 0.92, -1.2]} s={[7, 0.1, 0.16]} color={0x5a2f17} nombre="barandilla" />
          {Array.from({ length: 11 }, (_, i) => <Cil key={i} p={[l * (1.7 + i * 0.66), 0.44, -1.2]} r={0.045} r2={0.06} h={0.84} color={0x8a4f2a} lados={8} />)}
        </group>
      ))}
      <Colgante p={[-2.9, 4.5, -4.6]} color={0x9c7430} r={0.36} /><Colgante p={[2.9, 4.5, -4.6]} color={0x9c7430} r={0.36} />
      <Luz p={[-2, 4.2, -4.4]} color={0xffd9a0} fuerza={30} dist={15} /><Luz p={[3, 4.4, -5]} color={0xffdcaa} fuerza={22} dist={13} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
