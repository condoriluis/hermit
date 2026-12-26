import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { V3 } from "./base";
import { Entorno } from "./mundo";
import { Efectos } from "./Video";
import { Cara, Stickman, vivo } from "./personaje";
import { Animal, PANZA_ARRIBA, anda, miraA, posturaDe, vivoAnimal, type PoseAnimal } from "./animal";
import { pelajesDe, type Especie } from "./animales";

/**
 * Láminas del perro y del gato, para mirarlos antes de usarlos. `npm run animales` deja en out/animales/:
 *  0-3 los cuatro lados, junto a un adulto y un niño · 4-7 cuatro momentos del paso · 8 los pelajes · 9 las siluetas,
 *  en negro · 10-11 las posturas · 12-13 las caras · 14-15 las cabezas, de cerca y desde cuatro lados
 */
export const LAMINAS = 16;
const GIROS = [0, 0.75, Math.PI / 2, Math.PI];
const ESPECIES: Especie[] = ["perro", "gato"];

type Puesto = { e: Especie; p: Partial<PoseAnimal> & { pos: V3; giro: number }; pelaje?: string; silueta?: boolean; collar?: false };
/** cámara de cada lámina: a qué altura mira y cuánto alto se ve */
type Lamina = { alto: number; y: number; animales: Puesto[]; gente?: { tipo: "ingeniero" | "alumno"; pos: V3; giro: number; escala?: number }[] };

const quieto = (e: Especie, pose = "parado", cara?: Cara) => ({ postura: posturaDe(e, pose, cara), cara });
const lamina = (f: number): Lamina => {
  if (f < 4) {
    const giro = GIROS[f];
    return {
      alto: 2.75, y: 1.12,
      gente: [{ tipo: "ingeniero", pos: [-1.55, 0, 0], giro }, { tipo: "alumno", pos: [-0.45, 0, 0], giro, escala: 0.7 }],
      animales: [{ e: "perro", p: { pos: [0.62, 0, 0], giro } }, { e: "gato", p: { pos: [1.62, 0, 0], giro } }],
    };
  }
  if (f < 8) {
    // cuatro momentos de un paso entero, a mitad de camino
    const t = (f - 4) / 4;
    const va = (e: Especie, x: number, z: number, m: number, largo: number): Puesto => {
      const n = 6, u0 = 2.5 / n;
      const { andando: _, ...p } = anda(e, { pos: [x - largo / 2, 0, z], giro: Math.PI / 2 }, { pos: [x + largo / 2, 0, z], giro: Math.PI / 2 }, tiempoDe(u0 + t / n, m), 0, m);
      return { e, p: { ...p, alza: e === "gato" ? 0.95 : 0.3, cabeza: { giro: e === "gato" ? -0.45 : 0 } } };
    };
    return { alto: 1.5, y: 0.48, animales: [va("perro", -0.55, 0, 6, 6 * 0.46), va("gato", 0.45, 0.35, 6, 6 * 0.34)] };
  }
  if (f === 8 || f === 9) {
    const silueta = f === 9;
    const x = [-1.5, -0.62, 0.02, 0.66, 1.18, 1.68];
    return {
      alto: 2.25, y: 0.62,
      animales: ESPECIES.flatMap((e, j) => pelajesDe(e).map((pelaje, i): Puesto => ({ e, pelaje, silueta, p: { pos: [x[j * 3 + i], 0, 0], giro: silueta ? [Math.PI / 2, 0.8, 0][i] : 0.95 } }))),
    };
  }
  if (f < 12) {
    const e = ESPECIES[f - 10], m = e === "perro" ? 1 : 0.62, z = 0;
    const animales: Puesto[] = [
      { e, p: { pos: [-1.25 * m, 0, z], giro: 0.7, ...quieto(e, "sentado") } },
      { e, p: { pos: [-0.55 * m, 0, z], giro: 1.35, ...quieto(e, "sentado") } },
      { e, p: { pos: [0.05 * m, 0, z], giro: 1.0, ...quieto(e, "acostado") } },
      { e, p: { pos: [0.95 * m, 0, z], giro: 1.1, ...quieto(e, "acostado", "dormido") } },
    ];
    animales[1].p.cabeza = miraA(e, animales[1].p as PoseAnimal, [animales[1].p.pos[0] + 0.7, 1.9, z + 0.4]);
    return { alto: 1.8 * m, y: 0.5 * m, animales };
  }
  const e = ESPECIES[f % 2], perro = e === "perro";
  if (f < 14) {
    const caras: Cara[] = ["normal", "feliz", "sorpresa", "concentrado", "parpadeo"];
    return { alto: perro ? 1.3 : 0.78, y: perro ? 0.5 : 0.25, animales: caras.map((cara, i): Puesto => ({ e, p: { pos: [(i - 2) * (perro ? 0.46 : 0.27), 0, 0], giro: 0.25, ...quieto(e, "sentado"), cara } })) };
  }
  return {
    alto: perro ? 1.05 : 0.68, y: perro ? 0.68 : 0.35,
    animales: [0, 0.7, Math.PI / 2, 2.6].map((giro, i): Puesto => { const x = (i - 1.5) * (perro ? 0.46 : 0.3), r = perro ? 0.26 : 0.15; return { e, p: { pos: [x - Math.sin(giro) * r, 0, -Math.cos(giro) * r], giro } }; }),
  };
};
/** el segundo en que se lleva andada la parte `k` del camino (la cuenta de `anda`, al revés) */
const tiempoDe = (k: number, m: number) => {
  const f = Math.min(0.3, 0.35 / m), v = 1 / (1 - f);
  return (k / v + f / 2) * m;
};

const Cam: React.FC<{ l: Lamina }> = ({ l }) => {
  const { camera } = useThree();
  const d = l.alto / 2 / Math.tan((20 * Math.PI) / 180);
  camera.position.set(0, l.y + d * 0.13, d);
  camera.lookAt(0, l.y, 0);
  return null;
};
const Escena: React.FC<{ f: number }> = ({ f }) => {
  const l = lamina(f);
  const { scene } = useThree();
  scene.background = new THREE.Color(0xd9cdb8);
  return (
    <>
      <Entorno />
      <Cam l={l} />
      <directionalLight position={[-3, 7, 5]} intensity={2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-4} shadow-camera-right={4} shadow-camera-top={4} shadow-camera-bottom={-4} shadow-normalBias={0.02} />
      <hemisphereLight args={[0xfff1dc, 0x3a2c22, 0.6]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color={0xcbb89a} roughness={0.9} />
      </mesh>
      <mesh position={[0, 3, -3]} receiveShadow>
        <boxGeometry args={[30, 6, 0.2]} />
        <meshStandardMaterial color={0x9fb3a8} roughness={0.9} />
      </mesh>
      {(l.gente ?? []).map((g, i) => <Stickman key={i} id={g.tipo} tipo={g.tipo} pose={vivo({ pos: g.pos, giro: g.giro, escala: g.escala }, 0.5, i)} />)}
      {l.animales.map((a, i) => <Animal key={i} id={`${a.e}${i}`} tipo={a.e} pelaje={a.pelaje} collar={a.silueta ? false : a.collar} silueta={a.silueta} pose={f >= 4 && f < 8 ? a.p : vivoAnimal(a.e, a.p, 0.62, i)} />)}
      <Efectos t={0} mira={new THREE.Vector3(0, l.y, 0)} />
    </>
  );
};

export const Animales: React.FC = () => (
  <AbsoluteFill style={{ background: "#d9cdb8" }}>
    <ThreeCanvas width={1920} height={1080} shadows gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.25, far: 120, position: [0, 1.8, 6] }}>
      <Escena f={useCurrentFrame()} />
    </ThreeCanvas>
  </AbsoluteFill>
);
