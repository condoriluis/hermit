import React from "react";
import * as THREE from "three";
import { V3, clamp, hash, lienzo } from "../base";
import { Destellos, Pared, Suelo, T, Caja, Palo2 } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { Diosa, Figurita, Polvo, Saco, Vasija } from "./antiguedades";

/**
 * Catálogo · almacén de un museo arqueológico, de noche (medidas ya depuradas).
 * Piezas con nombre propio para que la ficha las referencie sin calcular nada:
 *   PUERTA en el centro de la pared del fondo (x 0, z -8,5) con la CERRADURA a [0.52, 1.25, -8.42]
 *   ESTANTE_A (vasijas) a x -4,2 · ESTANTE_B (figuritas) a x 4,2 · frente de los estantes en z -7,55
 *   baldas a y 0,1 · 0,8 · 1,5 · 2,2 (ALMACEN.balda(i) = donde se apoya) · PEANA de la diosa a [1.75, 0.69, -7.5]
 *   SACO junto al estante A en [-2.75, 0, -6.55]
 * Momentos (ficha.momentos): `saqueo` = las 4 vasijas de la balda 1,5 del estante A desaparecen una a una
 * (cada 0,55 s) y el saco se llena · `diosaSale` = la diosa deja la peana vacía.
 */

export const ALMACEN = {
  cerradura: [0.52, 1.25, -8.42] as V3,
  estanteA: -4.2,
  estanteB: 4.2,
  frente: -7.55,
  balda: (i: number) => [0.1, 0.8, 1.5, 2.2][i] + 0.017, // superficie de la balda menos 8 mm: lo que apoya queda hundido, sin cara coplanar
  peana: [1.75, 0.69, -7.5] as V3,
  saco: [-2.75, 0, -6.55] as V3,
};

const tx = {
  /** pared de almacén encalada y sucia: estuco ocre grisáceo con zócalo gastado */
  pared: lienzo(512, 256, (c) => {
    c.fillStyle = "#a89a80"; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(60,48,30,${0.08 * hash(i * 1.3)})`; c.fillRect(hash(i * 2.1) * 512, hash(i * 3.7) * 256, 2 + hash(i) * 4, 2); }
    for (let i = 0; i < 14; i++) { c.fillStyle = `rgba(80,70,50,${0.06 + 0.05 * hash(i)})`; c.beginPath(); c.ellipse(hash(i * 5) * 512, hash(i * 9) * 180, 30 + hash(i * 3) * 60, 18 + hash(i * 4) * 30, 0, 0, 7); c.fill(); }
    c.fillStyle = "#6e6250"; c.fillRect(0, 200, 512, 56);
    c.fillStyle = "rgba(0,0,0,0.15)"; c.fillRect(0, 198, 512, 4);
    c.strokeStyle = "rgba(40,30,20,0.35)"; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(90, 40); c.lineTo(110, 80); c.lineTo(98, 120); c.moveTo(380, 20); c.lineTo(370, 60); c.stroke();
  }, [3, 1]),
  /** el cartel sobre la puerta: «ΑΠΟΘΗΚΗ» (almacén) */
  cartel: lienzo(1024, 256, (c) => {
    c.fillStyle = "#e8e0cc"; c.fillRect(0, 0, 1024, 256);
    c.strokeStyle = "#2a2a2a"; c.lineWidth = 14; c.strokeRect(10, 10, 1004, 236);
    c.fillStyle = "#1e1e1e"; c.font = "bold 170px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("ΑΠΟΘΗΚΗ", 512, 136, 900);
  }),
};

/** estantería metálica de cuatro baldas (ancho 3,4, fondo 0,7) */
const Estanteria: React.FC<{ x: number; nombre: string }> = ({ x, nombre }) => (
  <group>
    {[0.1, 0.8, 1.5, 2.2].map((y, i) => (
      <Caja key={i} p={[x, y, -7.9]} s={[3.4, 0.05, 0.7]} color={0x5a6066} metal={0.4} rough={0.5} nombre={nombre} />
    ))}
    {[-1.65, 1.65].flatMap((dx) => [-0.3, 0.3].map((dz) => (
      <Caja key={`${dx}${dz}`} p={[x + dx, 1.2, -7.9 + dz]} s={[0.06, 2.4, 0.06]} color={0x41464c} metal={0.5} rough={0.45} nombre={nombre} />
    )))}
  </group>
);

/** la puerta del almacén con su cerradura de latón y el cartel */
const Puerta: React.FC = () => (
  <group>
    {/* marco (sobresale de la pared: sin cara coplanar) */}
    <Caja p={[-0.86, 1.4, -8.5]} s={[0.14, 2.8, 0.18]} color={0x3a3530} nombre="puerta" />
    <Caja p={[0.86, 1.4, -8.5]} s={[0.14, 2.8, 0.18]} color={0x3a3530} nombre="puerta" />
    <Caja p={[0, 2.86, -8.5]} s={[1.86, 0.14, 0.18]} color={0x3a3530} nombre="puerta" />
    {/* hoja metálica verde */}
    <Caja p={[0, 1.39, -8.53]} s={[1.62, 2.78, 0.08]} color={0x3f5a4e} metal={0.3} rough={0.55} nombre="puerta" />
    {[0.7, 1.4, 2.1].map((y, i) => (
      <Caja key={i} p={[0, y, -8.48]} s={[1.4, 0.05, 0.03]} color={0x35493f} nombre="puerta" />
    ))}
    {/* la cerradura: placa de latón, bocallave negra y la manija */}
    <Caja p={[0.52, 1.25, -8.47]} s={[0.2, 0.3, 0.06]} color={0xc09a48} metal={0.8} rough={0.3} nombre="cerradura" />
    <mesh position={[0.52, 1.2, -8.427]}>
      <circleGeometry args={[0.03, 12]} />
      <meshBasicMaterial color={0x080808} />
    </mesh>
    <mesh position={[0.52, 1.17, -8.426]}>
      <planeGeometry args={[0.025, 0.06]} />
      <meshBasicMaterial color={0x080808} />
    </mesh>
    <Caja p={[0.45, 1.36, -8.42]} s={[0.16, 0.035, 0.05]} color={0xb08a40} metal={0.8} rough={0.3} nombre="cerradura" />
    {/* el cartel ΑΠΟΘΗΚΗ sobre el marco */}
    <group position={[0, 3.35, -8.54]}>
      <Caja p={[0, 0, -0.01]} s={[1.75, 0.46, 0.04]} color={0x2a2a2a} decor />
      <mesh position={[0, 0, 0.016]}>
        <planeGeometry args={[1.65, 0.4]} />
        <meshStandardMaterial map={tx.cartel} roughness={0.8} />
      </mesh>
    </group>
  </group>
);

/** lámpara colgante industrial: cable, pantalla y bombilla (la única luz de la noche) */
const Colgante: React.FC<{ p: V3 }> = ({ p }) => (
  <group position={p}>
    <Palo2 a={[0, 0, 0]} b={[0, 1.8, 0]} r={0.012} />
    <mesh position={[0, -0.12, 0]} castShadow>
      <coneGeometry args={[0.45, 0.32, 20, 1, true]} />
      <meshStandardMaterial color={0x2f3a34} side={THREE.DoubleSide} roughness={0.5} metalness={0.4} />
    </mesh>
    <mesh position={[0, -0.24, 0]}>
      <sphereGeometry args={[0.1, 12, 10]} />
      <meshBasicMaterial color={new THREE.Color(0xffd9a0).multiplyScalar(1.6)} toneMapped={false} />
    </mesh>
    <pointLight color={0xffd9a0} intensity={12} distance={14} decay={1.6} position={[0, -0.4, 0]} castShadow={false} />
  </group>
);

/** cajas de madera de embalaje (apiladas): el almacén de un museo vive de ellas */
const CajaMadera: React.FC<{ p: V3; s: V3; rot?: number }> = ({ p, s, rot = 0 }) => (
  <group>
    <Caja p={p} s={s} rot={rot} color={0x8a6a44} rough={0.9} nombre="caja de madera" />
  </group>
);

/** el almacén entero (los actores los pone el motor) */
export const Almacen: React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }> = ({ t, destellos, momentos = {} }) => {
  const t2 = T();
  const saqueo = momentos.saqueo ?? 1e9;
  const diosaSale = momentos.diosaSale ?? 1e9;
  const se = (i: number) => 1 - clamp((t - (saqueo + i * 0.55)) / 0.22);
  const A = ALMACEN.estanteA, B = ALMACEN.estanteB;
  return (
    <group>
      <Suelo ancho={18} fondo={18} z={-1} map={t2.hormigon} rough={0.75} color={0xc8c0b0} />
      <Pared ancho={18} alto={6} z={-8.6} map={tx.pared} />
      <mesh position={[-8.95, 3, -1]} rotation={[0, Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.pared} roughness={0.9} />
      </mesh>
      <mesh position={[8.95, 3, -1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.pared} roughness={0.9} />
      </mesh>
      <Puerta />
      <Estanteria x={A} nombre="estantería" />
      <Estanteria x={B} nombre="estantería" />
      {/* estante A: vasijas. La balda de 1,5 es la del saqueo (se vacía una a una) */}
      {[-1.2, -0.4, 0.4, 1.2].map((dx, i) => (
        <Vasija key={`s${i}`} p={[A + dx, ALMACEN.balda(2), -7.85]} alto={0.55} forma={(i % 2) as 0 | 1} ver={se(i)} rot={i} color={i % 2 ? 0xa85a34 : 0xc0703f} />
      ))}
      {[-1.25, -0.45, 0.4, 1.25].map((dx, i) => (
        <Vasija key={`b${i}`} p={[A + dx, ALMACEN.balda(1), -7.85]} alto={0.5} forma={(i % 3) as 0 | 1 | 2} rot={i * 2} color={0xb0663c} />
      ))}
      {[-1.1, 0, 1.1].map((dx, i) => (
        <Vasija key={`c${i}`} p={[A + dx, ALMACEN.balda(3), -7.85]} alto={0.45} forma={((i + 1) % 2) as 0 | 1} rot={i} color={0xa86038} />
      ))}
      {[-1.0, 0.2, 1.1].map((dx, i) => (
        <Vasija key={`d${i}`} p={[A + dx, ALMACEN.balda(0), -7.85]} alto={0.6} forma={1} rot={i * 3} color={0x9a5530} />
      ))}
      {/* estante B: figuritas de piedra y vasijas pequeñas */}
      {[-1.3, -0.8, -0.3, 0.2, 0.7, 1.2].map((dx, i) => (
        <Figurita key={`f${i}`} p={[B + dx, ALMACEN.balda(2), -7.8]} alto={0.3} rot={0.1 * i} />
      ))}
      {[-1.2, -0.3, 0.6, 1.3].map((dx, i) => (
        <Vasija key={`e${i}`} p={[B + dx, ALMACEN.balda(1), -7.85]} alto={0.42} forma={(i % 3) as 0 | 1 | 2} rot={i} color={0xb8703f} />
      ))}
      {[-1.0, 0.0, 1.0].map((dx, i) => (
        <Caja key={`k${i}`} p={[B + dx, ALMACEN.balda(0) + 0.2, -7.9]} s={[0.7, 0.4, 0.5]} color={0x8a6a44} rough={0.9} decor />
      ))}
      {[-0.9, 0.3, 1.2].map((dx, i) => (
        <Vasija key={`g${i}`} p={[B + dx, ALMACEN.balda(3), -7.85]} alto={0.4} forma={(i % 2) as 0 | 1} rot={i} color={0xa86038} />
      ))}
      {/* la diosa en su peana (desaparece en `diosaSale`) */}
      <Caja p={[ALMACEN.peana[0], 0.35, ALMACEN.peana[2]]} s={[0.62, 0.7, 0.62]} color={0x8a6a44} rough={0.85} nombre="peana" />
      <Diosa p={ALMACEN.peana} ver={1 - clamp((t - diosaSale) / 0.25)} rot={0.2} />
      {/* la huella del polvo donde estaba */}
      {t > diosaSale && (
        <mesh position={[ALMACEN.peana[0], 0.706, ALMACEN.peana[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.32, 0.28]} />
          <meshBasicMaterial color={0xb59a74} />
        </mesh>
      )}
      <Saco p={ALMACEN.saco} lleno={clamp((t - saqueo) / 2.4)} rot={0.3} />
      {/* cajas de embalaje delante */}
      <CajaMadera p={[-6.9, 0.4, -5.2]} s={[1.1, 0.8, 0.9]} rot={0.2} />
      <CajaMadera p={[-6.85, 1.09, -5.25]} s={[0.8, 0.6, 0.7]} rot={0.35} />
      <CajaMadera p={[6.8, 0.45, -4.6]} s={[1.2, 0.9, 1.0]} rot={-0.25} />
      <Colgante p={[0, 4.3, -5.8]} />
      <Polvo c={[0, 2.3, -5.9]} t={t} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
