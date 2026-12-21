import React from "react";
import * as THREE from "three";
import { V3, hash, lienzo, sale } from "../base";

/**
 * Catálogo · utilería del estilo (medidas ya depuradas, se reusan en todos los videos).
 * Nada de cotas a mano: cada pieza trae sus medidas probadas por el revisor.
 */

/* ═════════════ texturas ═════════════ */
let tex: ReturnType<typeof crearTex> | null = null;
const ruido = (c: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, claro = false) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = claro ? `rgba(255,255,255,${a * hash(i * 1.7)})` : `rgba(0,0,0,${a * hash(i * 1.7)})`;
    c.fillRect(hash(i * 3.3) * w, hash(i * 5.1) * h, 1 + hash(i) * 3, 1 + hash(i * 9.2) * 3);
  }
};
export const crearTex = () => ({
  tablas: lienzo(512, 512, (c) => {
    for (let i = 0; i < 8; i++) { const l = 0.7 + hash(i * 2.2) * 0.3; c.fillStyle = `rgb(${Math.round(96 * l)},${Math.round(66 * l)},${Math.round(42 * l)})`; c.fillRect(0, i * 64, 512, 64); }
    for (let i = 0; i < 260; i++) { c.strokeStyle = `rgba(30,18,8,${0.15 * hash(i)})`; c.beginPath(); const y = hash(i * 3) * 512; c.moveTo(0, y); c.bezierCurveTo(170, y + 4, 340, y - 4, 512, y + 2); c.stroke(); }
    c.fillStyle = "rgba(20,12,6,0.7)"; for (let i = 0; i <= 8; i++) c.fillRect(0, i * 64 - 1, 512, 2);
  }, [4, 4]),
  /** papel tapiz de dormitorio al anochecer: azul grisáceo con franjas y cenefa */
  paredDorm: lienzo(512, 256, (c) => {
    c.fillStyle = "#46536e"; c.fillRect(0, 0, 512, 256);
    ruido(c, 512, 256, 2500, 0.06);
    c.fillStyle = "rgba(255,255,255,0.045)";
    for (let x = 0; x < 512; x += 42) c.fillRect(x, 0, 14, 165);
    c.fillStyle = "#33405a"; c.fillRect(0, 165, 512, 91);
    c.strokeStyle = "rgba(255,255,255,0.08)"; c.lineWidth = 2;
    for (let y = 178; y < 256; y += 26) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
    c.fillStyle = "#5a6a8e"; c.fillRect(0, 160, 512, 6);
  }, [3, 1]),
  /** ventana de noche: cielo, luna, estrellas y tejados */
  ventanaNoche: lienzo(256, 320, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 320);
    g.addColorStop(0, "#0a1026"); g.addColorStop(0.7, "#16224a"); g.addColorStop(1, "#25335e");
    c.fillStyle = g; c.fillRect(0, 0, 256, 320);
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(255,255,255,${0.25 + 0.6 * hash(i)})`; c.fillRect(hash(i * 3.1) * 256, hash(i * 7.7) * 210, 1.6, 1.6); }
    c.fillStyle = "#f4ecd4"; c.beginPath(); c.arc(190, 70, 26, 0, 7); c.fill();
    c.fillStyle = "rgba(220,210,180,0.35)"; c.beginPath(); c.arc(182, 62, 8, 0, 7); c.arc(198, 80, 5, 0, 7); c.fill();
    c.fillStyle = "#0d1530";
    for (let x = 0; x < 256; x += 28) { const h = 60 + hash(x) * 90; c.fillRect(x, 320 - h, 26, h); }
    c.fillStyle = "rgba(255,220,140,0.5)";
    for (let i = 0; i < 24; i++) c.fillRect(6 + hash(i * 13) * 240, 250 + hash(i * 5) * 60, 4, 6);
  }),
  /** suelo de cemento/hormigón: galpones, talleres, exteriores cubiertos */
  hormigon: lienzo(512, 512, (c) => {
    c.fillStyle = "#8e9091"; c.fillRect(0, 0, 512, 512);
    ruido(c, 512, 512, 9000, 0.18); ruido(c, 512, 512, 4000, 0.12, true);
    for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(40,40,40,${0.05 + 0.06 * hash(i)})`; c.beginPath(); c.ellipse(hash(i * 2) * 512, hash(i * 7) * 512, 30 + hash(i * 3) * 70, 20 + hash(i * 4) * 40, hash(i) * 3, 0, 7); c.fill(); }
    c.strokeStyle = "rgba(30,30,30,0.45)"; c.lineWidth = 3; c.strokeRect(0, 0, 512, 512);
  }, [6, 5]),
  /** papel tapiz de cocina: crema con azulejos verdes */
  paredCocina: lienzo(512, 256, (c) => {
    c.fillStyle = "#efe3c4"; c.fillRect(0, 0, 512, 256);
    ruido(c, 512, 256, 2500, 0.05);
    c.fillStyle = "#cfe3d9"; c.fillRect(0, 165, 512, 91);
    c.strokeStyle = "#a9c2b6"; c.lineWidth = 2;
    for (let x = 0; x <= 512; x += 32) { c.beginPath(); c.moveTo(x, 165); c.lineTo(x, 256); c.stroke(); }
    for (let y = 165; y <= 256; y += 30) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
    c.fillStyle = "#7da393"; c.fillRect(0, 160, 512, 7);
  }, [3, 1]),
  /** pared de taller/estudio: verde grisáceo con manchas de pintura */
  paredEstudio: lienzo(512, 256, (c) => {
    c.fillStyle = "#4a5148"; c.fillRect(0, 0, 512, 256);
    ruido(c, 512, 256, 3500, 0.14);
    c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(0, 200, 512, 56);
    for (let i = 0; i < 10; i++) {
      c.fillStyle = `rgba(${120 + hash(i * 3) * 100},${90 + hash(i * 7) * 80},40,${0.05 + hash(i) * 0.07})`;
      c.beginPath(); c.ellipse(hash(i * 11) * 512, hash(i * 13) * 200, 12 + hash(i * 5) * 34, 8 + hash(i * 9) * 22, hash(i) * 3, 0, 7); c.fill();
    }
  }, [3, 1]),
  /** cara del reloj de pared */
  reloj: lienzo(128, 128, (c) => {
    c.fillStyle = "#f2ead8"; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill();
    c.strokeStyle = "#2c2c30"; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 58, 0, 7); c.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.strokeStyle = "#2c2c30"; c.lineWidth = i % 3 === 0 ? 5 : 3;
      c.beginPath(); c.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); c.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); c.stroke();
    }
    c.fillStyle = "#2c2c30";
    // las 4:05 de la madrugada
    const manecilla = (ang: number, largo: number, w: number) => { c.save(); c.translate(64, 64); c.rotate(ang); c.fillRect(-w / 2, -largo, w, largo + 8); c.restore(); };
    manecilla((4 + 5 / 60) * Math.PI / 6, 34, 6);
    manecilla(5 * Math.PI / 30, 48, 4);
  }),
});
export const T = () => (tex ??= crearTex());

/* ═════════════ piezas de utilería ═════════════ */
export const Caja: React.FC<{ p: V3; s: V3; color: number | string; rough?: number; metal?: number; mat?: THREE.Material; rot?: number; nombre?: string; decor?: boolean }> = ({ p, s, color, rough = 0.7, metal = 0, mat, rot = 0, nombre = "mueble", decor = false }) => (
  <mesh position={p} rotation={[0, rot, 0]} castShadow receiveShadow material={mat} userData={decor ? undefined : { solido: nombre }}>
    <boxGeometry args={[Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2])]} />
    {mat ? null : <meshStandardMaterial color={color} roughness={rough} metalness={metal} />}
  </mesh>
);
export const Suelo: React.FC<{ ancho: number; fondo: number; z?: number; map: THREE.Texture; rough?: number; color?: number }> = ({ ancho, fondo, z = 0, map, rough = 0.8, color = 0xffffff }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, z]} receiveShadow>
    <planeGeometry args={[ancho, fondo]} />
    <meshStandardMaterial map={map} roughness={rough} color={color} />
  </mesh>
);
export const Pared: React.FC<{ ancho: number; alto: number; z: number; map?: THREE.Texture; color?: number }> = ({ ancho, alto, z, map, color = 0xffffff }) => (
  <mesh position={[0, alto / 2, z]} receiveShadow userData={{ pared: true }}>
    <planeGeometry args={[ancho, alto]} />
    <meshStandardMaterial map={map} color={color} roughness={0.9} />
  </mesh>
);
export const Lampara: React.FC<{ p: V3; color?: number; fuerza?: number; dist?: number }> = ({ p, color = 0xffd9a0, fuerza = 12, dist = 12 }) => (
  <group position={p}>
    <Palo2 a={[0, 0, 0]} b={[0, 0.5, 0]} />
    <mesh position={[0, 0.62, 0]} castShadow>
      <coneGeometry args={[0.42, 0.4, 20, 1, true]} />
      <meshStandardMaterial color={0x7a4a2a} side={THREE.DoubleSide} roughness={0.6} />
    </mesh>
    <mesh position={[0, 0.5, 0]}>
      <sphereGeometry args={[0.13, 14, 10]} />
      <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(1.7)} toneMapped={false} />
    </mesh>
    <pointLight color={color} intensity={fuerza} distance={dist} decay={1.7} position={[0, 0.35, 0]} />
  </group>
);
export const Palo2: React.FC<{ a: V3; b: V3; r?: number }> = ({ a, b, r = 0.02 }) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  return (
    <mesh position={A.clone().add(B).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())} castShadow>
      <cylinderGeometry args={[r, r, d.length(), 8]} />
      <meshStandardMaterial color={0x2b2b2b} roughness={0.5} metalness={0.6} />
    </mesh>
  );
};
export type Destello = { c: V3; t: number; a: number; dur?: number; radio?: number };
export const Destellos: React.FC<{ d: Destello }> = ({ d }) => {
  const { c, t, a, dur = 1.4, radio = 0.7 } = d;
  const u = (t - a) / dur;
  if (u < 0 || u > 1) return null;
  return (
    <group position={c} userData={{ vfx: true }}>
      {Array.from({ length: 16 }, (_, i) => {
        const ang = i * 2.4 + u * 3;
        const r = radio * (0.4 + 0.8 * sale(u, 0, 0.5)) * (0.7 + 0.4 * hash(i));
        const y = (hash(i * 3) - 0.3) * 1.4 + u * 0.8;
        const s = 0.045 * Math.sin(Math.PI * u) * (0.6 + hash(i * 5));
        return (
          <mesh key={i} position={[Math.cos(ang) * r, y, Math.sin(ang) * r]} rotation={[u * 6 + i, u * 4, 0]} scale={s}>
            <octahedronGeometry args={[1, 0]} />
            <meshBasicMaterial color={new THREE.Color(i % 3 ? 0xc6f94d : 0xffffff).multiplyScalar(2.5)} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
};
/** ratón de juguete: cuerpo, cabeza, orejas y cola */
export const Raton: React.FC<{ pos: V3; rot?: number; escala?: number }> = ({ pos, rot = 0.4, escala = 1 }) => (
  <group position={pos} rotation={[0, rot, 0]} scale={escala}>
    <mesh position={[0, 0.035, 0.02]} castShadow>
      <sphereGeometry args={[0.05, 12, 9]} />
      <meshStandardMaterial color={0x8a8f96} roughness={0.9} />
    </mesh>
    <mesh position={[0, 0.05, 0.085]} castShadow>
      <sphereGeometry args={[0.036, 12, 9]} />
      <meshStandardMaterial color={0x9aa0a8} roughness={0.9} />
    </mesh>
    <mesh position={[-0.026, 0.095, 0.08]} castShadow>
      <coneGeometry args={[0.018, 0.03, 8]} />
      <meshStandardMaterial color={0x9aa0a8} roughness={0.9} />
    </mesh>
    <mesh position={[0.026, 0.095, 0.08]} castShadow>
      <coneGeometry args={[0.018, 0.03, 8]} />
      <meshStandardMaterial color={0x9aa0a8} roughness={0.9} />
    </mesh>
    <mesh position={[0, 0.032, -0.1]} rotation={[Math.PI / 2.4, 0, 0]}>
      <cylinderGeometry args={[0.006, 0.003, 0.12, 6]} />
      <meshStandardMaterial color={0xc98d8d} roughness={0.9} />
    </mesh>
  </group>
);
