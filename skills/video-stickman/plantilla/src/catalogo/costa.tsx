import React from "react";
import * as THREE from "three";
import { V3, hash, lienzo } from "../base";
import { Destellos, Suelo, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Diosa, Vasija } from "./antiguedades";

/**
 * Catálogo · carretera junto al mar a pleno día (un pueblo de costa griego).
 * Piezas con nombre propio para que la ficha las referencie sin calcular nada:
 *   COCHE a lo largo de x, centro [0, 0, -5.5], largo 5 (x -2,5…2,5), ancho 2,2 (z -6,6…-4,4)
 *   MALETERO abierto en x 1,6…2,45, suelo a y 0,7: la diosa tumbada dentro en COSTA.diosa
 *   murete de piedra en z -9,3 · el mar y los montes pintados al fondo (z -14)
 * Para estar junto al maletero: x ≈ 3,4 (detrás del coche) con z entre -6 y -4,6.
 */

export const COSTA = {
  diosa: [2.03, 0.722, -5.47] as V3,
  maletero: [2.05, 0.9, -5.5] as V3,
};

const tx = {
  /** asfalto gastado con la línea discontinua */
  asfalto: lienzo(512, 512, (c) => {
    c.fillStyle = "#55575a"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${hash(i) > 0.5 ? "255,255,255" : "0,0,0"},${0.08 * hash(i * 1.9)})`; c.fillRect(hash(i * 2.7) * 512, hash(i * 4.3) * 512, 2, 2); }
    c.fillStyle = "#e8e0c0";
    for (let x = 0; x < 512; x += 128) c.fillRect(x + 20, 250, 70, 12);
  }, [3, 3]),
  /** el fondo: cielo, el golfo azul y los montes de enfrente, con casitas blancas */
  mar: lienzo(1024, 384, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 200);
    g.addColorStop(0, "#7fb8e6"); g.addColorStop(1, "#cfe6f4");
    c.fillStyle = g; c.fillRect(0, 0, 1024, 200);
    c.fillStyle = "#8a9aa8";
    c.beginPath(); c.moveTo(0, 200);
    for (let x = 0; x <= 1024; x += 32) c.lineTo(x, 150 - 40 * Math.sin(x / 140) - 18 * hash(x));
    c.lineTo(1024, 200); c.fill();
    c.fillStyle = "#6a7e8e";
    c.beginPath(); c.moveTo(0, 200);
    for (let x = 0; x <= 1024; x += 24) c.lineTo(x, 178 - 18 * Math.sin(x / 90 + 1) - 8 * hash(x * 3));
    c.lineTo(1024, 200); c.fill();
    const m = c.createLinearGradient(0, 200, 0, 384);
    m.addColorStop(0, "#2f7fb8"); m.addColorStop(1, "#1c5f94");
    c.fillStyle = m; c.fillRect(0, 200, 1024, 184);
    c.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 70; i++) c.fillRect(hash(i * 3.3) * 1024, 210 + hash(i * 5.1) * 170, 16 + hash(i) * 30, 2);
  }),
  /** piedra del murete */
  piedra: lienzo(256, 64, (c) => {
    c.fillStyle = "#cdbf9f"; c.fillRect(0, 0, 256, 64);
    c.strokeStyle = "rgba(90,70,40,0.5)"; c.lineWidth = 2;
    for (let y = 0; y < 64; y += 21) for (let x = (y / 21) % 2 ? 0 : 20; x < 256; x += 40) c.strokeRect(x, y, 40, 21);
  }, [8, 1]),
};

/** pino mediterráneo sencillo: tronco y copa ancha */
const Pino: React.FC<{ p: V3; alto?: number }> = ({ p, alto = 5 }) => (
  <group position={p}>
    <mesh position={[0, alto * 0.35, 0]} castShadow>
      <cylinderGeometry args={[0.12, 0.18, alto * 0.7, 8]} />
      <meshStandardMaterial color={0x5a4030} roughness={0.9} />
    </mesh>
    <mesh position={[0, alto * 0.78, 0]} scale={[1, 0.45, 1]} castShadow>
      <sphereGeometry args={[alto * 0.32, 14, 10]} />
      <meshStandardMaterial color={0x3f6a3a} roughness={0.9} />
    </mesh>
  </group>
);

const ROJO = 0x9c3a2e;
/** el coche: carrocería, cabina con cristales, ruedas y el maletero abierto (x +) */
const Coche: React.FC = () => {
  const z = -5.5;
  return (
    <group>
      {/* morro y cuerpo central (x -2,5…1,6) */}
      <Caja p={[-0.45, 0.75, z]} s={[4.1, 0.8, 2.2]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      {/* maletero: suelo, laterales y el parachoques trasero */}
      <Caja p={[2.04, 0.52, z]} s={[0.94, 0.36, 2.2]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      <Caja p={[2.04, 0.87, z - 1.05]} s={[0.94, 0.38, 0.1]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      <Caja p={[2.04, 0.87, z + 1.05]} s={[0.94, 0.38, 0.1]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      <Caja p={[2.45, 0.82, z]} s={[0.1, 0.28, 2.1]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      <Caja p={[2.55, 0.42, z]} s={[0.12, 0.2, 2.24]} color={0x2a2a2a} nombre="coche" />
      {/* el interior oscuro del maletero (la base donde va la carga), hundido en el suelo del maletero */}
      <Caja p={[2.03, 0.695, z]} s={[0.78, 0.02, 1.98]} color={0x2a2622} decor />
      {/* cabina */}
      <Caja p={[-0.4, 1.49, z]} s={[2.6, 0.7, 2.0]} color={ROJO} rough={0.35} metal={0.3} nombre="coche" />
      {/* cristales: un poco salidos de la cabina */}
      <Caja p={[-0.4, 1.52, z + 1.015]} s={[2.3, 0.5, 0.02]} color={0x1f2f44} rough={0.1} metal={0.6} decor />
      <Caja p={[-0.4, 1.52, z - 1.015]} s={[2.3, 0.5, 0.02]} color={0x1f2f44} rough={0.1} metal={0.6} decor />
      <Caja p={[0.915, 1.52, z]} s={[0.02, 0.5, 1.8]} color={0x1f2f44} rough={0.1} metal={0.6} decor />
      <Caja p={[-1.715, 1.52, z]} s={[0.02, 0.5, 1.8]} color={0x1f2f44} rough={0.1} metal={0.6} decor />
      {/* faros y pilotos */}
      <Caja p={[-2.51, 0.85, z + 0.75]} s={[0.04, 0.18, 0.35]} color={0xfff4d0} decor />
      <Caja p={[-2.51, 0.85, z - 0.75]} s={[0.04, 0.18, 0.35]} color={0xfff4d0} decor />
      <Caja p={[2.51, 0.88, z + 0.8]} s={[0.04, 0.16, 0.3]} color={0xd83a2a} decor />
      <Caja p={[2.51, 0.88, z - 0.8]} s={[0.04, 0.16, 0.3]} color={0xd83a2a} decor />
      {/* ruedas */}
      {[-1.6, 1.5].flatMap((x) => [-1.0, 1.0].map((dz) => (
        <mesh key={`${x}${dz}`} position={[x, 0.38, z + dz]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.3, 18]} />
          <meshStandardMaterial color={0x1a1a1a} roughness={0.8} />
        </mesh>
      )))}
      {/* el portón del maletero, abierto hacia arriba (bisagra en x 1,6, y 1,06) */}
      <group position={[1.6, 1.08, z]} rotation={[0, 0, 1.2]}>
        <Caja p={[0.45, 0.03, 0]} s={[0.9, 0.06, 2.16]} color={ROJO} rough={0.8} nombre="coche" />
      </group>
    </group>
  );
};

/** la costa entera (los actores los pone el motor) */
export const Costa: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos }) => (
  <group>
    <Suelo ancho={30} fondo={18} z={-1} map={tx.asfalto} rough={0.85} />
    {/* acera clara junto al murete */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -8.4]} receiveShadow>
      <planeGeometry args={[30, 1.8]} />
      <meshStandardMaterial color={0xd8ccb0} roughness={0.9} />
    </mesh>
    <mesh position={[0, 0.4, -9.3]} castShadow receiveShadow userData={{ solido: "murete" }}>
      <boxGeometry args={[30, 0.8, 0.5]} />
      <meshStandardMaterial map={tx.piedra} roughness={0.9} />
    </mesh>
    {/* el golfo pintado al fondo (sin luz: es el paisaje) */}
    <mesh position={[0, 5, -14]}>
      <planeGeometry args={[44, 16.5]} />
      <meshBasicMaterial map={tx.mar} toneMapped={false} fog={false} />
    </mesh>
    <Pino p={[-6.5, 0, -8.6]} alto={5.5} />
    <Pino p={[7.5, 0, -8.7]} alto={4.6} />
    <Coche />
    {/* la carga: la diosa tumbada sobre la base del maletero, y las otras dos piezas */}
    <Diosa p={COSTA.diosa} tumbada rot={Math.PI / 2} />
    <Caja p={[1.85, 0.77, -6.15]} s={[0.17, 0.17, 0.17]} color={0xcfc3a8} rough={0.6} decor />
    <Vasija p={[2.2, 0.69, -6.1]} alto={0.22} forma={2} color={0xd8d0c0} />
    {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
  </group>
);
