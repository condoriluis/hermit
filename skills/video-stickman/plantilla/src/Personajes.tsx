import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Entorno } from "./mundo";
import { Efectos } from "./Video";
import type { V3 } from "./base";
import { ASPECTO, Cara, Pose, Stickman, Tipo, acostado, andar, sentado, vivo } from "./personaje";
import type { Aspecto } from "./dibujoPersonaje";

/**
 * Las láminas de la gente (npm run ficha las deja en out/ficha/): el reparto entero, de siete en siete, por los cuatro lados
 * (de frente, tres cuartos, perfil y espaldas);
 * luego las diez caras de cerca y las posturas con sus manos.
 */
const GIROS = [0, 0.75, 1.5708, Math.PI];
const GESTOS: Cara[] = ["normal", "feliz", "sorpresa", "guino", "parpadeo", "concentrado", "triste", "enojado", "asustado", "dormido"];
const GENTE = (Object.keys(ASPECTO) as Tipo[]).filter((t) => !(ASPECTO[t] as Aspecto).animal);
const POR_LAMINA = 7;
const HOJAS = Math.ceil(GENTE.length / POR_LAMINA);
const POSTURAS: [Tipo, Partial<Pose>][] = [
  ["maestra", { brazoD: { a: 1.45, r: 0.18, c: 0.35 }, dedosD: "senala", giro: 0.5, cara: "enojado" }],
  ["vigilante", { brazoD: { a: 2.75, r: 0.45, c: 0.35 }, brazoI: { a: 2.75, r: 0.45, c: 0.35 }, dedosD: "abiertos", dedosI: "abiertos", cara: "asustado" }],
  ["joven", { ...andar(0.2), giro: 1.2, cara: "feliz" }],
  ["doctora", { manoD: [0.14, 1.15, 0.42], manoI: [-0.14, 1.15, 0.42], giro: 0.3 }],
  ["nino", { ...sentado(), giro: 0.6, cara: "triste" }],
  ["abuelo", { ...acostado(), giro: 1.4, cara: "dormido" }],
];
/** lados × hojas, dos de caras y una de posturas */
export const LAMINAS_GENTE = GIROS.length * HOJAS + 3;

type Puesto = { tipo: Tipo; pose: Pose };
const lamina = (f: number): { gente: Puesto[]; y: number; z: number } => {
  const caras = f - GIROS.length * HOJAS;
  const fila = (n: number, i: number, paso: number): V3 => [(i - (n - 1) / 2) * paso, 0, 0];
  if (caras < 0) {
    const hoja = GENTE.slice(Math.floor(f / GIROS.length) * POR_LAMINA, (Math.floor(f / GIROS.length) + 1) * POR_LAMINA);
    return { gente: hoja.map((tipo, i) => ({ tipo, pose: { pos: fila(hoja.length, i, 0.94), giro: GIROS[f % GIROS.length], cara: "normal" } })), y: 1.22, z: 6.6 };
  }
  if (caras < 2) {
    const quien: Tipo[] = caras ? ["joven", "abuela", "alumno", "lustil", "campesino"] : ["maestra", "nino", "obrero", "doctora", "artesano"];
    return { gente: quien.map((tipo, i) => ({ tipo, pose: { pos: fila(5, i, 0.98), giro: i % 2 ? 0.4 : 0, cara: GESTOS[i + caras * 5] } })), y: 1.62, z: 4.6 };
  }
  return { gente: POSTURAS.map(([tipo, pose], i) => ({ tipo, pose: { pos: fila(POSTURAS.length, i, 1.15), giro: 0, ...pose } })), y: 1.15, z: 6.4 };
};

const Cam: React.FC<{ y: number; z: number }> = ({ y, z }) => {
  const { camera } = useThree();
  camera.position.set(0, y + 0.15, z);
  camera.lookAt(0, y, 0);
  return null;
};

const Escena: React.FC<{ f: number }> = ({ f }) => {
  const { gente, y, z } = lamina(f);
  const { scene } = useThree();
  scene.background = new THREE.Color(0xd9cdb8);
  return (
    <>
      <Entorno />
      <Cam y={y} z={z} />
      <directionalLight position={[3, 8, 5]} intensity={2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
      <hemisphereLight args={[0xfff1dc, 0x3a2c22, 0.6]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color={0xcbb89a} roughness={0.9} />
      </mesh>
      <mesh position={[0, 3, -3]} receiveShadow>
        <boxGeometry args={[30, 6, 0.2]} />
        <meshStandardMaterial color={0x9fb3a8} roughness={0.9} />
      </mesh>
      {gente.map(({ tipo, pose }, i) => <Stickman key={`${tipo}${i}`} id={tipo} tipo={tipo} pose={vivo(pose, 0.5, i)} />)}
      <Efectos t={0} mira={new THREE.Vector3(0, 1.05, 0)} />
    </>
  );
};

export const Personajes: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "#d9cdb8" }}>
      <ThreeCanvas width={1920} height={1080} shadows gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }} camera={{ fov: 32, near: 0.25, far: 120, position: [0, 1.4, 6] }}>
        <Escena f={f} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
