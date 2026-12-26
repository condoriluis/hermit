import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Entorno } from "./mundo";
import { Efectos } from "./Video";
import type { V3 } from "./base";
import { ASPECTO, Cara, Stickman, Tipo, vivo } from "./personaje";
import { Animal, vivoAnimal } from "./animal";
import type { Aspecto } from "./dibujoPersonaje";

/**
 * Ficha de personajes: todos los tipos de ASPECTO en fila. Cada fotograma los gira:
 * 0 = de frente · 1 = tres cuartos · 2 = de perfil · 3 = de espaldas · 4 = caras (un gesto cada uno).
 * npm run ficha  (deja 5 fotos en out/ficha/)
 */
const GIROS = [0, 0.75, 1.5708, Math.PI, 0.35];
const GESTOS: Cara[] = ["normal", "feliz", "sorpresa", "guino", "concentrado", "parpadeo", "feliz"];

const Cam: React.FC = () => {
  const { camera } = useThree();
  camera.position.set(0, 1.8, 17.5);
  camera.lookAt(0, 1.0, 0);
  return null;
};

const Escena: React.FC<{ f: number }> = ({ f }) => {
  const tipos = Object.keys(ASPECTO) as Tipo[];
  const giro = GIROS[Math.min(f, GIROS.length - 1)];
  const { scene } = useThree();
  scene.background = new THREE.Color(0xd9cdb8);
  return (
    <>
      <Entorno />
      <Cam />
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
      {tipos.map((tipo, i) => {
        const p = { pos: [(i - (tipos.length - 1) / 2) * 0.85, 0, 0] as V3, giro, cara: f === 4 ? GESTOS[i % GESTOS.length] : ("normal" as Cara) };
        return (ASPECTO[tipo] as Aspecto).animal
          ? <Animal key={tipo} id={tipo} tipo={tipo} pose={vivoAnimal(tipo, p, 0.5, i)} />
          : <Stickman key={tipo} id={tipo} tipo={tipo} pose={vivo(p, 0.5, i)} />;
      })}
      <Efectos t={0} mira={new THREE.Vector3(0, 1.05, 0)} />
    </>
  );
};

export const Personajes: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "#d9cdb8" }}>
      <ThreeCanvas width={1920} height={1080} shadows gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.25, far: 120, position: [0, 1.8, 17.5] }}>
        <Escena f={f} />
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
