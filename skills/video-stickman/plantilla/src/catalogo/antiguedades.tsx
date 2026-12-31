import React from "react";
import * as THREE from "three";
import { V3, clamp, hash } from "../base";
import { TINTA, linea, pinta, rect, una } from "./piezas";

/**
 * Catálogo · antigüedades de museo (medidas ya depuradas, se reusan en todos los videos).
 * Todas apoyan en y = 0 de su grupo: se colocan con `p` en la superficie donde van.
 *   Vasija: alto 0,5 por defecto · Figurita: 0,22 · Diosa: 1,06 de alto (estatua de ~80 cm a escala del personaje)
 *   Cristal: 0,16 · Saco: 0,66 lleno
 * `ver` (0..1) las hace aparecer o desaparecer con escala (0 = no está): así un decorado se vacía pieza a pieza.
 */

const MARMOL = 0xebe5d8;
const torno = (perfil: [number, number][], seg = 20) => new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/* perfiles de vasija (r, y) para un alto de 1: ánfora, cántaro y cuenco */
const PERFILES: [number, number][][] = [
  [[0, 0], [0.12, 0], [0.16, 0.06], [0.34, 0.3], [0.36, 0.48], [0.28, 0.68], [0.12, 0.8], [0.1, 0.92], [0.15, 0.97], [0.15, 1]],
  [[0, 0], [0.22, 0], [0.3, 0.12], [0.42, 0.38], [0.4, 0.58], [0.26, 0.76], [0.2, 0.86], [0.26, 1]],
  [[0, 0], [0.3, 0], [0.5, 0.25], [0.62, 0.6], [0.66, 1]],
];
const geoVasija = PERFILES.map((p) => torno(p));

/** una vasija de barro (terracota con su franja negra) */
export const Vasija: React.FC<{ p: V3; alto?: number; forma?: 0 | 1 | 2; color?: number; ver?: number; rot?: number }> = ({ p, alto = 0.5, forma = 0, color = 0xb8673e, ver = 1, rot = 0 }) => {
  if (ver <= 0.001) return null;
  return (
    <group position={p} rotation={[0, rot, 0]} scale={alto * ver}>
      <mesh geometry={geoVasija[forma]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      {/* franja pintada (negra, de figuras): un anillo apenas más ancho que el cuerpo */}
      {forma !== 2 && (
        <mesh position={[0, forma === 0 ? 0.42 : 0.47, 0]}>
          <cylinderGeometry args={[forma === 0 ? 0.375 : 0.43, forma === 0 ? 0.37 : 0.43, 0.09, 20, 1, true]} />
          <meshStandardMaterial color={0x1e1612} roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
};

/** figurita cicládica de piedra blanca: cabeza de escudo, brazos cruzados (planita, se lee de lejos) */
export const Figurita: React.FC<{ p: V3; alto?: number; ver?: number; rot?: number }> = ({ p, alto = 0.22, ver = 1, rot = 0 }) => {
  if (ver <= 0.001) return null;
  return (
    <group position={p} rotation={[0, rot, 0]} scale={(alto / 0.22) * ver}>
      <mesh position={[0, 0.07, 0]} castShadow><boxGeometry args={[0.06, 0.14, 0.03]} /><meshStandardMaterial color={0xe2dccb} roughness={0.7} /></mesh>
      <mesh position={[0, 0.15, 0]} castShadow><boxGeometry args={[0.09, 0.03, 0.032]} /><meshStandardMaterial color={0xe2dccb} roughness={0.7} /></mesh>
      <mesh position={[0, 0.195, 0]} castShadow><sphereGeometry args={[0.03, 10, 8]} /><meshStandardMaterial color={0xe8e2d2} roughness={0.7} /></mesh>
    </group>
  );
};

/** la diosa de mármol (tipo Afrodita sin brazos): peana, túnica, torso, cabeza con moño. 1,06 de alto.
 *  `tumbada`: de espaldas a lo largo de +x (la cabeza hacia +x), con la espalda en y = 0 de su grupo */
export const Diosa: React.FC<{ p: V3; ver?: number; rot?: number; tumbada?: boolean }> = ({ p, ver = 1, rot = 0, tumbada = false }) => {
  if (ver <= 0.001) return null;
  const mat = () => <meshStandardMaterial color={MARMOL} roughness={0.42} />;
  return (
    <group position={p} rotation={[0, rot, 0]} scale={ver}>
      <group rotation={tumbada ? [0, 0, -Math.PI / 2] : [0, 0, 0]} position={tumbada ? [-0.5, 0.15, 0] : [0, 0, 0]}>
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow><boxGeometry args={[0.32, 0.08, 0.28]} />{mat()}</mesh>
        {/* túnica: torno ancho abajo */}
        <mesh position={[0, 0.07, 0]} castShadow geometry={torno([[0, 0], [0.15, 0], [0.145, 0.12], [0.13, 0.3], [0.115, 0.45], [0.1, 0.5], [0, 0.5]], 14)}>{mat()}</mesh>
        {/* cadera y torso */}
        <mesh position={[0, 0.555, 0]} castShadow geometry={torno([[0, 0], [0.105, 0], [0.11, 0.06], [0.08, 0.14], [0.085, 0.22], [0.1, 0.27], [0, 0.29]], 16)}>{mat()}</mesh>
        {/* hombros (sin brazos, como la de Milo) */}
        <mesh position={[0, 0.85, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[0.04, 0.16, 4, 10]} />{mat()}</mesh>
        <mesh position={[0, 0.9, 0]} castShadow><cylinderGeometry args={[0.03, 0.036, 0.1, 10]} />{mat()}</mesh>
        <mesh position={[0, 1.0, 0.008]} castShadow><sphereGeometry args={[0.085, 16, 12]} />{mat()}</mesh>
        <mesh position={[0, 1.05, -0.06]} castShadow><sphereGeometry args={[0.05, 12, 10]} />{mat()}</mesh>
        {/* el manto caído en la cadera (el pliegue de la de Milo) y los muñones de los brazos */}
        <mesh position={[0, 0.56, 0.01]} rotation={[Math.PI / 2 - 0.25, 0, 0.18]} castShadow><torusGeometry args={[0.12, 0.035, 8, 20]} />{mat()}</mesh>
        <mesh position={[-0.12, 0.8, 0.01]} rotation={[0, 0, -0.35]} castShadow><capsuleGeometry args={[0.035, 0.1, 4, 8]} />{mat()}</mesh>
        <mesh position={[0.13, 0.78, 0.03]} rotation={[0.3, 0, 0.5]} castShadow><capsuleGeometry args={[0.035, 0.07, 4, 8]} />{mat()}</mesh>
      </group>
    </group>
  );
};

/** el cristal de cuarzo del santuario: prisma translúcido que brilla un poco */
export const Cristal: React.FC<{ p: V3; ver?: number; luz?: boolean }> = ({ p, ver = 1, luz = true }) => {
  if (ver <= 0.001) return null;
  return (
    <group position={p} scale={ver}>
      <mesh position={[0, 0.08, 0]} rotation={[0, 0.4, 0.12]} castShadow>
        <octahedronGeometry args={[0.08, 0]} />
        <meshStandardMaterial color={0xbfe6ff} emissive={0x4aa8e8} emissiveIntensity={0.6} roughness={0.15} transparent opacity={0.85} />
      </mesh>
      {luz && <pointLight color={0x9fd8ff} intensity={3} distance={2.5} decay={1.8} position={[0, 0.25, 0.1]} />}
    </group>
  );
};

/* la tela del saco: una tinaja blanda que se frunce en el cuello y se abre arriba en volantes; los pliegues van dibujados y
 * también en el bulto, así que se lee de tela a contraluz y en gris */
const PLIEGUES = 11;
const geoSaco = una(() => {
  const g = torno([[0, 0], [0.2, 0.004], [0.275, 0.05], [0.305, 0.14], [0.295, 0.25], [0.24, 0.35], [0.15, 0.43], [0.078, 0.485], [0.07, 0.51], [0.1, 0.555], [0.155, 0.62], [0.17, 0.66], [0.1, 0.6], [0, 0.54]], 66);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x), arriba = clamp((y - 0.16) / 0.3);
    const k = 1 + (0.02 + 0.13 * arriba) * Math.cos(a * PLIEGUES) + 0.06 * (1 - arriba) * Math.sin(a * 2 + 0.7);
    p.setXYZ(i, x * k + 0.05 * arriba * arriba, y + (y > 0.58 ? 0.03 * Math.cos(a * PLIEGUES + 1) : 0), z * k);
  }
  g.computeVertexNormals();
  return g;
});
const telaSaco = una(() => pinta(1024, 512, (c) => {
  rect(c, 0, 0, 1024, 512, "#cda56a", 0);
  c.globalAlpha = 0.16;
  for (let x = 0; x < 1024; x += 14) linea(c, [[x, 0], [x, 512]], "#6b4a26", 3);
  for (let y = 0; y < 512; y += 14) linea(c, [[0, y], [1024, y]], "#6b4a26", 3);
  c.globalAlpha = 1;
  // los pliegues bajan del cuello y se pierden en la panza; arriba, los del volante
  for (let i = 0; i < PLIEGUES; i++) {
    const x = ((i + 0.5) / PLIEGUES) * 1024, baja = 285 + 95 * hash(i * 7);
    linea(c, [[x, 170], [x + 6, 235], [x + 16 * (hash(i) - 0.5) * 2, baja]], TINTA, 7);
    linea(c, [[x, 0], [x, 120]], TINTA, 6);
  }
  // dos remiendos cosidos
  for (const x of [150, 640]) {
    rect(c, x, 340, 96, 74, "#b5814a", 6);
    for (let k = 0; k < 4; k++) { linea(c, [[x + 12 + k * 24, 330], [x + 12 + k * 24, 350]], TINTA, 5); linea(c, [[x + 12 + k * 24, 404], [x + 12 + k * 24, 424]], TINTA, 5); }
  }
}));
/** saco de tela atado con su cuerda, que se va llenando (`lleno` 0..1): de bolsa caída a bulto redondo */
export const Saco: React.FC<{ p: V3; lleno?: number; rot?: number }> = ({ p, lleno = 1, rot = 0 }) => {
  const k = clamp(lleno), alto = 0.45 + 0.55 * k, ancho = 0.88 + 0.12 * k;
  return (
    <group position={p} rotation={[0, rot, 0]} scale={[ancho, alto, ancho]}>
      <mesh geometry={geoSaco()} castShadow receiveShadow><meshStandardMaterial map={telaSaco()} roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0.05, 0.495, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow><torusGeometry args={[0.082, 0.02, 8, 20]} /><meshStandardMaterial color={0x7a3f22} roughness={0.9} /></mesh>
      {[-0.5, 0.45].map((r) => <mesh key={r} position={[0.05 + r * 0.1, 0.42, 0.115]} rotation={[-0.35, 0, r]}><cylinderGeometry args={[0.013, 0.017, 0.16, 8]} /><meshStandardMaterial color={0x7a3f22} roughness={0.9} /></mesh>)}
    </group>
  );
};

/** polvo en el aire (motas que flotan bajo una luz): da vida a un almacén cerrado */
export const Polvo: React.FC<{ c: V3; t: number; n?: number; radio?: number }> = ({ c, t, n = 40, radio = 2.2 }) => (
  <group position={c}>
    {Array.from({ length: n }, (_, i) => {
      const a = hash(i * 2.3) * Math.PI * 2;
      const r = Math.sqrt(hash(i * 4.1)) * radio;
      const y = ((hash(i * 7.7) * 3 + t * (0.04 + 0.05 * hash(i))) % 3) - 1.5;
      return (
        <mesh key={i} position={[Math.cos(a + t * 0.05) * r, y, Math.sin(a + t * 0.05) * r]}>
          <sphereGeometry args={[0.012, 5, 4]} />
          <meshBasicMaterial color={0xffe9c0} transparent opacity={0.45} />
        </mesh>
      );
    })}
  </group>
);
