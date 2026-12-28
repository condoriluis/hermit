import React from "react";
import * as THREE from "three";
import { hash, lienzo } from "../base";
import { Destellos, Pared, Suelo, T, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";

/**
 * Catálogo · oficina ministerial de 1925 (medidas ya depuradas).
 * Piezas con nombre propio para que la ficha las referencie sin calcular nada:
 *   ESCRITORIO.top = 0.815 · silla frente al escritorio · cuadro de la torre en la pared.
 * La anécdota vive en el CUADRO: la torre solo existe en el papel.
 */

/* texturas propias de la sala (lienzo del catálogo base) */
const tx = {
  /** papel tapiz verde de oficina antigua: franjas verticales y cenefa oscura */
  paredOficina: lienzo(512, 256, (c) => {
    c.fillStyle = "#33503f"; c.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 32) {
      c.fillStyle = x % 64 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.07)";
      c.fillRect(x, 0, 16, 168);
    }
    c.fillStyle = "#26392e"; c.fillRect(0, 168, 512, 88);
    c.fillStyle = "rgba(255,255,255,0.06)"; c.fillRect(0, 164, 512, 5);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(0,0,0,${0.05 * hash(i * 7 + 1)})`;
      c.fillRect(hash(i * 7 + 2) * 512, hash(i * 7 + 3) * 256, 2, 2);
    }
  }, [3, 1]),
  /** ventanal diurno: cielo pálido, tejados de París y una silueta lejana de la torre */
  ventanaParis: lienzo(256, 320, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, "#bcd4e8"); g.addColorStop(0.75, "#e8e0cc"); g.addColorStop(1, "#d8c8a8");
    c.fillStyle = g; c.fillRect(0, 0, 256, 320);
    c.fillStyle = "#8a94a8";
    for (let x = 0; x < 256; x += 30) { const h = 50 + (x * 7 % 60); c.fillRect(x, 320 - h, 28, h); }
    c.fillStyle = "#6a7488";
    for (let x = 10; x < 256; x += 44) { const h = 30 + (x * 13 % 45); c.fillRect(x, 320 - h, 18, h); }
    // la torre, chiquita y lejana
    c.strokeStyle = "rgba(90,80,90,0.55)"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(120, 300); c.lineTo(128, 150); c.lineTo(134, 150); c.lineTo(136, 300); c.stroke();
    c.beginPath(); c.moveTo(124, 200); c.lineTo(132, 200); c.moveTo(126, 240); c.lineTo(131, 240); c.stroke();
    c.fillStyle = "rgba(90,80,90,0.55)"; c.fillRect(124, 140, 12, 10);
  }),
  /** el cuadro de la torre: papel envejecido con la silueta grabada */
  torreEiffel: lienzo(256, 384, (c) => {
    c.fillStyle = "#e8dcc0"; c.fillRect(0, 0, 256, 384);
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(120,90,50,${0.05 * (i % 7) / 7})`; c.fillRect(hash(i * 7 + 4) * 256, hash(i * 7 + 5) * 384, 2, 2); }
    c.strokeStyle = "#4a3a2a"; c.lineWidth = 5; c.lineCap = "round";
    // silueta de la torre (dos patas que se juntan en la cima)
    c.beginPath();
    c.moveTo(70, 360); c.quadraticCurveTo(95, 220, 122, 60);
    c.moveTo(186, 360); c.quadraticCurveTo(161, 220, 134, 60);
    c.moveTo(122, 60); c.lineTo(134, 60);
    c.stroke();
    // arcos y pisos
    c.lineWidth = 2.5;
    for (const [y, w] of [[300, 116], [250, 92], [200, 70], [150, 50]] as const) {
      c.beginPath(); c.moveTo(128 - w / 2, y); c.lineTo(128 + w / 2, y); c.stroke();
      c.beginPath(); c.moveTo(128 - w / 2, y); c.quadraticCurveTo(128, y - 22, 128 + w / 2, y); c.stroke();
    }
    c.beginPath(); c.moveTo(122, 60); c.lineTo(134, 60); c.lineTo(134, 40); c.lineTo(122, 40); c.closePath(); c.stroke();
  }),
};

/* piezas */
const Escritorio: React.FC = () => (
  <group>
    {/* tablero (todo el escritorio corrido 10 cm hacia la pared: el borde trasero queda
        más lejos del que se sienta y el antebrazo no lo roza) */}
    <Caja p={[1.6, 0.755, -7.25]} s={[2.5, 0.07, 1.0]} color={0x4a3a26} nombre="escritorio" />
    {/* cuerpo: dos cajoneras + panel (llegan hasta dentro del tablero: sin cara coplanar) */}
    <Caja p={[0.55, 0.375, -7.25]} s={[0.9, 0.75, 0.85]} color={0x3a2c1c} nombre="escritorio" />
    <Caja p={[2.65, 0.375, -7.25]} s={[0.9, 0.75, 0.85]} color={0x3a2c1c} nombre="escritorio" />
    {/* panel de modestia, pegado al borde delantero: detrás queda libre para los pies de quien se sienta */}
    <Caja p={[1.6, 0.375, -7.0]} s={[0.7, 0.75, 0.1]} color={0x33271a} nombre="escritorio" />
    {/* tiradores */}
    {[-0.2, 0.2].map((dz, i) => (
      <Caja key={i} p={[0.55, 0.52, -7.25 + dz]} s={[0.5, 0.03, 0.03]} color={0x8a7a5a} nombre="escritorio" />
    ))}
    {/* papeles sobre el tablero, junto al borde donde firma el funcionario (el contrato).
        Separados >8 mm entre sí y del tablero: dos hojas a 2-3 mm es z-fighting */}
    <mesh position={[1.5, 0.8, -7.56]} rotation={[-Math.PI / 2, 0, 0.12]} receiveShadow>
      <planeGeometry args={[0.45, 0.62]} />
      <meshStandardMaterial color={0xf0ead8} roughness={0.9} />
    </mesh>
    <mesh position={[1.85, 0.822, -7.5]} rotation={[-Math.PI / 2, 0, -0.2]} receiveShadow>
      <planeGeometry args={[0.38, 0.52]} />
      <meshStandardMaterial color={0xe4dcc4} roughness={0.9} />
    </mesh>
    {/* (sin pluma: tumbada sobre el papel queda a <1 mm de su cara → z-fighting) */}
    {/* lámpara de banco verde sobre el escritorio */}
    <group position={[2.75, 0.79, -7.62]}>
      <mesh position={[0, 0.02, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.11, 0.05, 12]} />
        <meshStandardMaterial color={0x2c4a3a} roughness={0.5} metalness={0.4} />
      </mesh>
      <mesh position={[0, 0.14, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 0.22, 8]} />
        <meshStandardMaterial color={0x8a7a5a} metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.3, 0]} castShadow>
        <coneGeometry args={[0.2, 0.22, 16, 1, true]} />
        <meshStandardMaterial color={0x1f6a4a} side={THREE.DoubleSide} roughness={0.35} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.26, 0]}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshBasicMaterial color={new THREE.Color(0xffd9a0).multiplyScalar(1.6)} toneMapped={false} />
      </mesh>
      <pointLight color={0xffd9a0} intensity={5} distance={6} decay={1.7} position={[0, 0.24, 0]} />
    </group>
  </group>
);

/** la silla DEL FUNCIONARIO: detrás del escritorio. Va con `decor`: uno se sienta EN ella,
 *  no es un obstáculo (como la cama y la camita del dormitorio) */
const Silla: React.FC = () => (
  <group>
    <Caja p={[1.6, 0.47, -8.15]} s={[0.5, 0.06, 0.5]} color={0x5a3a24} decor />
    <Caja p={[1.6, 0.72, -8.38]} s={[0.5, 0.55, 0.06]} color={0x4a2e1c} decor />
    {[[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([dx, dz], i) => (
      <Caja key={i} p={[1.6 + dx, 0.22, -8.15 + dz]} s={[0.05, 0.46, 0.05]} color={0x3a2416} decor />
    ))}
  </group>
);

const Archivador: React.FC = () => (
  <group>
    <Caja p={[6.3, 0.9, -7.9]} s={[0.95, 1.8, 0.55]} color={0x3d4438} nombre="archivador" />
    {[0.4, 0.8, 1.2].map((y, i) => (
      <Caja key={i} p={[6.3, y, -7.62]} s={[0.8, 0.04, 0.03]} color={0x6a7260} nombre="archivador" />
    ))}
    {[0.4, 0.8, 1.2].map((y, i) => (
      <Caja key={i} p={[6.3, y + 0.1, -7.6]} s={[0.16, 0.03, 0.03]} color={0x9aa28a} nombre="archivador" />
    ))}
  </group>
);

/** el cuadro de la torre en la pared del fondo: la prueba del engaño.
 *  Un solo respaldo + la lámina: cuatro molduras a la misma cota son caras coplanares */
const CuadroTorre: React.FC = () => {
  const t = tx.torreEiffel;
  return (
    <group position={[-4.4, 2.5, -8.56]}>
      {/* respaldo: su cara trasera queda a 1 cm de la pared (a ras sería z-fighting) */}
      <Caja p={[0, 0, -0.005]} s={[1.5, 2.15, 0.05]} color={0x6a4a2a} decor />
      <mesh position={[0, 0, 0.032]}>
        <planeGeometry args={[1.35, 1.95]} />
        <meshStandardMaterial map={t} roughness={0.85} />
      </mesh>
    </group>
  );
};

const Ventana: React.FC = () => (
  <group position={[-8.90, 3.1, -3.5]} rotation={[0, Math.PI / 2, 0]}>
    <mesh>
      <planeGeometry args={[2.1, 2.6]} />
      <meshBasicMaterial map={tx.ventanaParis} toneMapped={false} />
    </mesh>
    {/* marco */}
    <Caja p={[0, 1.35, 0.02]} s={[2.4, 0.12, 0.08]} color={0xe8e0cc} nombre="ventana" />
    <Caja p={[0, -1.35, 0.02]} s={[2.4, 0.12, 0.08]} color={0xe8e0cc} nombre="ventana" />
    <Caja p={[-1.2, 0, 0.02]} s={[0.12, 2.8, 0.08]} color={0xe8e0cc} nombre="ventana" />
    <Caja p={[1.2, 0, 0.02]} s={[0.12, 2.8, 0.08]} color={0xe8e0cc} nombre="ventana" />
    <Caja p={[0, 0, 0.03]} s={[0.07, 2.6, 0.05]} color={0xe8e0cc} nombre="ventana" />
    <Caja p={[0, 0, 0.03]} s={[2.1, 0.07, 0.05]} color={0xe8e0cc} nombre="ventana" />
  </group>
);

/** la oficina entera (los actores los pone el motor) */
export const Oficina: React.FC<{ t: number; destellos: DestelloResuelto[] }> = ({ t, destellos }) => {
  const t2 = T();
  return (
    <group>
      <Suelo ancho={18} fondo={18} z={-1} map={t2.tablas} rough={0.5} />
      <Pared ancho={18} alto={6} z={-8.6} map={tx.paredOficina} />
      <mesh position={[-8.95, 3, -1]} rotation={[0, Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.paredOficina} roughness={0.9} />
      </mesh>
      <mesh position={[8.95, 3, -1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
        <planeGeometry args={[18, 6]} />
        <meshStandardMaterial map={tx.paredOficina} roughness={0.9} />
      </mesh>
      <Ventana />
      <CuadroTorre />
      <Escritorio />
      <Silla />
      <Archivador />
      {/* alfombra bajo el escritorio */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.7, 0.015, -6.6]} receiveShadow>
        <circleGeometry args={[1.7, 32]} />
        <meshStandardMaterial color={0x5a2e35} roughness={0.95} />
      </mesh>
      {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
    </group>
  );
};
