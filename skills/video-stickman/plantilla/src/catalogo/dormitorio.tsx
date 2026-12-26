import React from "react";
import { V3 } from "../base";
import { Bola } from "./piezas";
import { Destellos, Lampara, Pared, Raton, Suelo, T, Caja } from "./utileria";

/**
 * Catálogo · dormitorio de noche (medidas ya depuradas).
 * Piezas con nombre propio para que la ficha las referencie sin calcular nada:
 *   CAMA.top = 0.56 · superficie de la camita ≈ 0.19 · mesita a z≈-7.9.
 * Los cuerpos de cama/colchón/frazada van con `decor` (el revisor ya no los usa para choques)
 * pero el revisor SÍ revisa sus caras coplanares.
 */

export const CAMA = { x: -0.4, z0: -7.55, z1: -5.25, top: 0.56 };
export const MATT_TOP = CAMA.top;

/** la cama grande: base + colchón + cabecero + almohadas + frazada */
const Cama: React.FC = () => (
  <group>
    <Caja p={[CAMA.x, 0.16, (CAMA.z0 + CAMA.z1) / 2]} s={[3.7, 0.32, CAMA.z1 - CAMA.z0 + 0.3]} color={0x4a3826} decor />
    <Caja p={[CAMA.x, MATT_TOP - 0.16, (CAMA.z0 + CAMA.z1) / 2]} s={[3.6, 0.3, CAMA.z1 - CAMA.z0]} color={0x7a8aa8} decor />
    <Caja p={[CAMA.x, 0.85, CAMA.z0 - 0.05]} s={[3.7, 1.5, 0.14]} color={0x5a4632} decor />
    {[-1.6, -0.4, 0.8].map((x, i) => (
      <mesh key={i} position={[x, MATT_TOP + 0.08, CAMA.z0 + 0.28]} rotation={[-0.5, 0, (i - 1) * 0.12]} castShadow>
        <boxGeometry args={[0.85, 0.14, 0.5]} />
        <meshStandardMaterial color={0xe8e0d0} roughness={0.9} />
      </mesh>
    ))}
    {/* frazada: base enterrada 1 cm en el colchón (sin cara coplanar) */}
    <Caja p={[CAMA.x, MATT_TOP + 0.04, -5.85]} s={[3.75, 0.12, 1.15]} color={0x8a4a5a} decor rot={0.01} />
  </group>
);

/** mesita de noche + lámpara + el informe sobre ella */
const Mesita: React.FC = () => (
  <group>
    <Caja p={[-3.4, 0.32, -7.9]} s={[0.9, 0.06, 0.55]} color={0x5a4632} nombre="mesita" />
    <Caja p={[-3.4, 0.15, -7.9]} s={[0.8, 0.3, 0.45]} color={0x4a3826} nombre="mesita" />
    <Lampara p={[-3.55, 0.35, -8.0]} fuerza={10} dist={11} />
    <mesh position={[-3.38, 0.368, -7.82]} rotation={[-Math.PI / 2, 0, 0.08]}>
      <planeGeometry args={[0.3, 0.4]} />
      <meshStandardMaterial color={0xf0e8d8} roughness={0.9} />
    </mesh>
  </group>
);

/** la camita de la mascota: un rosco mullido con su cojín y un hueso cosido delante, para que se lea de un vistazo */
const Camita: React.FC = () => (
  <group position={[-2.55, 0, -4.35]}>
    <mesh position={[0, 0.115, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.12, 0.92, 1]} castShadow receiveShadow>
      <torusGeometry args={[0.45, 0.125, 12, 40]} />
      <meshStandardMaterial color={0xc9683f} roughness={0.95} />
    </mesh>
    <mesh position={[0, 0.1, 0]} scale={[1.12, 1, 0.92]} castShadow receiveShadow>
      <cylinderGeometry args={[0.42, 0.42, 0.18, 32]} />
      <meshStandardMaterial color={0xf3dfb8} roughness={0.95} />
    </mesh>
    <group position={[0, 0.185, 0.515]} rotation={[-0.6, 0, 0]}>
      <Caja p={[0, 0, 0]} s={[0.17, 0.05, 0.05]} color={0xfbf1da} decor />
      {[-1, 1].flatMap((x) => [-1, 1].map((y) => <Bola key={`${x}${y}`} p={[x * 0.09, y * 0.026, 0]} r={0.034} color={0xfbf1da} />))}
    </group>
  </group>
);

const Ventana: React.FC = () => {
  const tx = T();
  return (
    <group>
      {/* ventana con la noche en la pared izquierda */}
      <group position={[-8.9, 3.1, -4.5]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 0, -0.03]}>
          <planeGeometry args={[2.0, 2.5]} />
          <meshBasicMaterial map={tx.ventanaNoche} toneMapped={false} />
        </mesh>
        <mesh position={[0, 1.28, 0.02]}><boxGeometry args={[2.2, 0.1, 0.08]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
        <mesh position={[0, -1.28, 0.02]}><boxGeometry args={[2.2, 0.1, 0.08]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
        <mesh position={[-1.08, 0, 0.02]}><boxGeometry args={[0.1, 2.6, 0.08]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
        <mesh position={[1.08, 0, 0.02]}><boxGeometry args={[0.1, 2.6, 0.08]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
        <mesh position={[0, 0, 0.02]}><boxGeometry args={[0.08, 2.5, 0.06]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
        <mesh position={[0, 0, 0.02]} rotation={[0, 0, Math.PI / 2]}><boxGeometry args={[0.08, 2.0, 0.06]} /><meshStandardMaterial color={0xe8e0cc} /></mesh>
      </group>
      {/* moldura exterior de la ventana (mueble: el revisor la respeta) */}
      <group position={[-8.85, 3.1, -4.5]} rotation={[0, Math.PI / 2, 0]}>
        <Caja p={[0, 1.33, 0]} s={[2.5, 0.12, 0.14]} color={0xd8cfb8} nombre="ventana" />
        <Caja p={[0, -1.33, 0]} s={[2.5, 0.12, 0.14]} color={0xd8cfb8} nombre="ventana" />
        <Caja p={[-1.33, 0, 0]} s={[0.12, 2.8, 0.14]} color={0xd8cfb8} nombre="ventana" />
        <Caja p={[1.33, 0, 0]} s={[0.12, 2.8, 0.14]} color={0xd8cfb8} nombre="ventana" />
      </group>
    </group>
  );
};

/** un destello ya resuelto en el tiempo: `a` = el instante en que estalla */
export type DestelloResuelto = { c: V3; a: number; dur?: number; radio?: number };

/** el dormitorio entero (los actores los pone el motor, no la sala) */
export const Dormitorio: React.FC<{ t: number; destellos: DestelloResuelto[] }> = ({ t, destellos }) => {
  const tx = T();
  return (
    <group>
      <Suelo ancho={18} fondo={18} z={-1} map={tx.tablas} rough={0.55} />
      {/* papel tapiz: fondo y dos laterales */}
      <Pared ancho={18} alto={6} z={-8.6} map={tx.paredDorm} />
      <mesh position={[-8.95, 3, -1]} rotation={[0, Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.paredDorm} roughness={0.9} />
      </mesh>
      <mesh position={[8.95, 3, -1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.paredDorm} roughness={0.9} />
      </mesh>
      <Ventana />
      {/* reloj de pared: las 4:05 */}
      <mesh position={[-2.6, 3.4, -8.55]}>
        <circleGeometry args={[0.42, 32]} />
        <meshStandardMaterial map={T().reloj} roughness={0.6} />
      </mesh>
      <Mesita />
      <Cama />
      <Camita />
      {/* alfombra */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-4.6, 0.015, -3.4]} receiveShadow>
        <circleGeometry args={[1.5, 32]} />
        <meshStandardMaterial color={0x5a3a4a} roughness={0.95} />
      </mesh>
      {/* el ratón de juguete, junto a la cama */}
      <Raton pos={[-1.15, 0.02, -4.75]} rot={0.6} />
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
