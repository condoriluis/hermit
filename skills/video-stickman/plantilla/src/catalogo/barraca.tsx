import React from "react";
import { hash, lienzo } from "../base";
import { Destellos, Lampara, Pared, Suelo, T, Caja } from "./utileria";
import type { DestelloResuelto } from "./dormitorio";
import { CAMA, MATT_TOP } from "./dormitorio";

/**
 * Catálogo · barraca de aviadores de la WWII (medidas ya depuradas).
 * Misma geometría de cama/mesita que el dormitorio (los helpers de pose ya la conocen),
 * pero con el atrezzo de la historia: el PARACAÍDAS junto a la cama, el CASCO en la
 * mesita, el poster del caza en la pared y la litera vacía de al lado.
 *   CAMA.top = 0.56 · paracaídas sobre el colchón junto al cabecero · casco sobre la mesita.
 */

/* texturas propias de la sala */
const ruido2 = (c: CanvasRenderingContext2D, w: number, h: number, n: number, a: number) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = `rgba(0,0,0,${a * hash(i * 7 + 1)})`;
    c.fillRect(hash(i * 7 + 2) * w, hash(i * 7 + 3) * h, 2, 2);
  }
};
const tx = {
  /** papel tapiz de barraca: verde oliva apagado con franjas y cenefa caqui */
  paredBarraca: lienzo(512, 256, (c) => {
    c.fillStyle = "#4a5238"; c.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 36) {
      c.fillStyle = x % 72 === 0 ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.08)";
      c.fillRect(x, 0, 14, 168);
    }
    c.fillStyle = "#3a412c"; c.fillRect(0, 168, 512, 88);
    c.fillStyle = "rgba(0,0,0,0.12)";
    for (let y = 178; y < 256; y += 26) c.fillRect(0, y, 512, 3);
    ruido2(c, 512, 256, 2000, 0.05);
  }, [3, 1]),
  /** el poster del caza: papel envejecido, silueta de avión y rombo de la RAF */
  caza: lienzo(256, 340, (c) => {
    c.fillStyle = "#d8cdb2"; c.fillRect(0, 0, 256, 340);
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(120,100,60,${0.05 * (i % 6) / 6})`; c.fillRect(hash(i * 7 + 4) * 256, hash(i * 7 + 5) * 340, 2, 2); }
    c.fillStyle = "#8a2f2f"; c.fillRect(0, 0, 256, 46);
    c.fillStyle = "#d8cdb2"; c.font = "bold 30px sans-serif"; c.textAlign = "center";
    c.fillText("FLY BY NIGHT", 128, 34);
    // silueta del caza (Spitfire visto de frente-cenital)
    c.fillStyle = "#2e3a4a";
    c.beginPath();
    c.ellipse(128, 170, 26, 90, 0, 0, 7); c.fill();               // fuselaje
    c.beginPath(); c.ellipse(128, 168, 95, 20, 0, 0, 7); c.fill();  // alas
    c.beginPath(); c.ellipse(128, 120, 16, 34, 0, 0, 7); c.fill();  // cola vertical
    c.beginPath(); c.ellipse(128, 96, 60, 10, 0, 0, 7); c.fill();   // estabilizador
    c.fillStyle = "#3a4a5e"; c.beginPath(); c.arc(128, 92, 12, 0, 7); c.fill(); // cabina
    // rombo de la RAF
    c.fillStyle = "#b03a3a"; c.beginPath(); c.arc(52, 52, 18, 0, 7); c.fill();
    c.fillStyle = "#d8cdb2"; c.beginPath(); c.arc(52, 52, 12, 0, 7); c.fill();
    c.fillStyle = "#2e3a4a"; c.beginPath(); c.arc(52, 52, 6, 0, 7); c.fill();
  }),
};

/** la cama de campaña: misma geometría verificada del dormitorio, manta verde milicia */
const Cama: React.FC = () => (
  <group>
    <Caja p={[CAMA.x, 0.16, (CAMA.z0 + CAMA.z1) / 2]} s={[3.7, 0.32, CAMA.z1 - CAMA.z0 + 0.3]} color={0x4a3a28} decor />
    <Caja p={[CAMA.x, MATT_TOP - 0.16, (CAMA.z0 + CAMA.z1) / 2]} s={[3.6, 0.3, CAMA.z1 - CAMA.z0]} color={0x6a7a58} decor />
    <Caja p={[CAMA.x, 0.85, CAMA.z0 - 0.05]} s={[3.7, 1.5, 0.14]} color={0x4e4030} decor />
    {[-1.6, -0.4, 0.8].map((x, i) => (
      <mesh key={i} position={[x, MATT_TOP + 0.08, CAMA.z0 + 0.28]} rotation={[-0.5, 0, (i - 1) * 0.12]} castShadow>
        <boxGeometry args={[0.85, 0.14, 0.5]} />
        <meshStandardMaterial color={0xcfc4a8} roughness={0.9} />
      </mesh>
    ))}
    {/* manta de lana verde, base enterrada 1 cm en el colchón (sin cara coplanar) */}
    <Caja p={[CAMA.x, MATT_TOP + 0.04, -5.85]} s={[3.75, 0.12, 1.15]} color={0x5a6440} decor rot={0.01} />
  </group>
);

/** el PARACAÍDAS: el bulto de lona oliva junto al cabecero, a un brazo de la almohada.
 *  Es LA pieza de la historia: se ve en el primer plano y en el detalle. */
const Paracaidas: React.FC = () => (
  <group position={[-2.05, 0, -7.05]} rotation={[0, 0.18, 0]}>
    {/* bulto principal: fondo enterrado 2 cm en el colchón (sin cara coplanar) */}
    <Caja p={[0, 0.64, 0]} s={[0.52, 0.2, 0.44]} color={0x4e5a38} decor />
    {/* solapa: enterrada 2,5 cm en el bulto (solape profundo, nunca a <4 mm) */}
    <Caja p={[0, 0.755, -0.05]} s={[0.5, 0.08, 0.3]} color={0x5c6a42} decor rot={0.06} />
    {/* correas que sobresalen del bulto; sus fondos van DENTRO del bulto y sus techos
        quedan a >1 cm de cualquier otra cara: ni coplanares ni flotando */}
    <Caja p={[0, 0.725, 0]} s={[0.54, 0.05, 0.06]} color={0x3a3226} decor />
    <Caja p={[0, 0.74, 0]} s={[0.06, 0.05, 0.46]} color={0x3a3226} decor />
  </group>
);

/** el CASCO de vuelo sobre la mesita, junto a la lámpara */
const Casco: React.FC = () => (
  <group position={[-3.15, 0, -7.85]}>
    <mesh position={[0, 0.435, 0]} scale={[1, 0.78, 1.05]} castShadow>
      <sphereGeometry args={[0.115, 14, 10]} />
      <meshStandardMaterial color={0x6a4a30} roughness={0.55} />
    </mesh>
    {/* ala delantera */}
    <Caja p={[0, 0.435, 0.1]} s={[0.2, 0.02, 0.07]} color={0x54391f} decor />
    {/* auriculares laterales */}
    <mesh position={[-0.1, 0.44, 0]} scale={[0.4, 0.9, 0.9]} castShadow>
      <sphereGeometry args={[0.05, 8, 8]} />
      <meshStandardMaterial color={0x3a2c1c} roughness={0.8} />
    </mesh>
    <mesh position={[0.1, 0.44, 0]} scale={[0.4, 0.9, 0.9]} castShadow>
      <sphereGeometry args={[0.05, 8, 8]} />
      <meshStandardMaterial color={0x3a2c1c} roughness={0.8} />
    </mesh>
  </group>
);

/** la litera vacía del compañero: solo el colchón y la almohada, junto a la pared derecha */
const Litera: React.FC = () => (
  <group>
    {[5.3, 6.9].map((x) =>
      [-7.45, -6.85].map((z) => (
        // patas que muerden el colchón (fondo a 0,44): si su tope queda a ras del fondo
        // del colchón son dos caras en el mismo plano → parpadeo
        <Caja key={`${x}-${z}`} p={[x, 0.25, z]} s={[0.07, 0.5, 0.07]} color={0x3a3226} decor />
      )),
    )}
    <Caja p={[6.1, 0.5, -7.15]} s={[1.9, 0.12, 0.85]} color={0x5c5648} decor />
    <Caja p={[6.1, 0.57, -7.15]} s={[1.85, 0.07, 0.8]} color={0x6a7a58} decor />
    <mesh position={[5.7, 0.66, -7.4]} rotation={[-0.4, 0, 0]} castShadow>
      <boxGeometry args={[0.6, 0.1, 0.35]} />
      <meshStandardMaterial color={0xcfc4a8} roughness={0.9} />
    </mesh>
  </group>
);

const Mesita: React.FC = () => (
  <group>
    <Caja p={[-3.4, 0.32, -7.9]} s={[0.9, 0.06, 0.55]} color={0x4e4030} nombre="mesita" />
    <Caja p={[-3.4, 0.15, -7.9]} s={[0.8, 0.3, 0.45]} color={0x3e3226} nombre="mesita" />
    <Lampara p={[-3.55, 0.35, -8.0]} fuerza={10} dist={11} />
    {/* la bitácora/mapa de papel sobre la mesita */}
    <mesh position={[-3.62, 0.368, -7.8]} rotation={[-Math.PI / 2, 0, -0.1]}>
      <planeGeometry args={[0.32, 0.42]} />
      <meshStandardMaterial color={0xd8cdb2} roughness={0.9} />
    </mesh>
  </group>
);

const Ventana: React.FC = () => (
  <group>
    {/* ventana con la noche en la pared izquierda (misma textura verificada) */}
    <group position={[-8.9, 3.1, -4.5]} rotation={[0, Math.PI / 2, 0]}>
      <mesh position={[0, 0, -0.03]}>
        <planeGeometry args={[2.0, 2.5]} />
        <meshBasicMaterial map={T().ventanaNoche} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.28, 0.02]}><boxGeometry args={[2.2, 0.1, 0.08]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
      <mesh position={[0, -1.28, 0.02]}><boxGeometry args={[2.2, 0.1, 0.08]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
      <mesh position={[-1.08, 0, 0.02]}><boxGeometry args={[0.1, 2.6, 0.08]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
      <mesh position={[1.08, 0, 0.02]}><boxGeometry args={[0.1, 2.6, 0.08]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
      <mesh position={[0, 0, 0.02]}><boxGeometry args={[0.08, 2.5, 0.06]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
      <mesh position={[0, 0, 0.02]} rotation={[0, 0, Math.PI / 2]}><boxGeometry args={[0.08, 2.0, 0.06]} /><meshStandardMaterial color={0xd8cfb8} /></mesh>
    </group>
    <group position={[-8.85, 3.1, -4.5]} rotation={[0, Math.PI / 2, 0]}>
      <Caja p={[0, 1.33, 0]} s={[2.5, 0.12, 0.14]} color={0xcfc4a8} nombre="ventana" />
      <Caja p={[0, -1.33, 0]} s={[2.5, 0.12, 0.14]} color={0xcfc4a8} nombre="ventana" />
      <Caja p={[-1.33, 0, 0]} s={[0.12, 2.8, 0.14]} color={0xcfc4a8} nombre="ventana" />
      <Caja p={[1.33, 0, 0]} s={[0.12, 2.8, 0.14]} color={0xcfc4a8} nombre="ventana" />
    </group>
  </group>
);

/** el poster del caza en la pared del fondo: respaldo a 1 cm de la pared + lámina */
const PosterCaza: React.FC = () => (
  <group position={[2.9, 2.5, -8.56]}>
    <Caja p={[0, 0, -0.01]} s={[1.05, 1.45, 0.03]} color={0x5a4a34} decor />
    <mesh position={[0, 0, 0.022]}>
      <planeGeometry args={[0.95, 1.35]} />
      <meshStandardMaterial map={tx.caza} roughness={0.85} />
    </mesh>
  </group>
);

/** la barraca entera (los actores los pone el motor) */
export const Barraca: React.FC<{ t: number; destellos: DestelloResuelto[] }> = ({ t, destellos }) => (
  <group>
    <Suelo ancho={18} fondo={18} z={-1} map={T().tablas} rough={0.55} />
    <Pared ancho={18} alto={6} z={-8.6} map={tx.paredBarraca} />
    <mesh position={[-8.95, 3, -1]} rotation={[0, Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
      <planeGeometry args={[18, 6]} />
      <meshStandardMaterial map={tx.paredBarraca} roughness={0.9} />
    </mesh>
    <mesh position={[8.95, 3, -1]} rotation={[0, -Math.PI / 2, 0]} receiveShadow userData={{ pared: true }}>
      <planeGeometry args={[18, 6]} />
      <meshStandardMaterial map={tx.paredBarraca} roughness={0.9} />
    </mesh>
    <Ventana />
    {/* reloj de pared: las 4:05, la hora de la alarma */}
    <mesh position={[-2.6, 3.4, -8.55]}>
      <circleGeometry args={[0.42, 32]} />
      <meshStandardMaterial map={T().reloj} roughness={0.6} />
    </mesh>
    <Mesita />
    <Cama />
    <Paracaidas />
    <Casco />
    <Litera />
    <PosterCaza />
    {/* alfombra junto a la cama */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-4.6, 0.015, -3.4]} receiveShadow>
      <circleGeometry args={[1.5, 32]} />
      <meshStandardMaterial color={0x4a4238} roughness={0.95} />
    </mesh>
    {destellos.map((d, i) => <Destellos key={i} d={{ c: d.c, t, a: d.a, dur: d.dur, radio: d.radio }} />)}
  </group>
);
