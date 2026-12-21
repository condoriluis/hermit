import React from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { SALAS, Sala, V3, clamp, enSala, hash, lienzo, mix, pop, sale, suave, ROT_SALA } from "./base";
import { Pose, Stickman, alPersonaje, cabezaDe, vivo } from "./personaje";
import { Cartel } from "./objetos";
import { InfoSujeto, PlanoCualquiera, Sujetos, camaraPorPlanos } from "./camara";

/**
 * SHORT: «El logo de un pintor» · la historia del Chupachups y Dalí (voz de 38,6 s).
 * Cada sala en coordenadas locales (se abre hacia +z, el suelo en y = 0). Todo depende solo de `t`.
 * Cada sala tiene su `estado(t)` y la cámara encuadra por NOMBRE con la lista PLANOS.
 */

/* ═════════════ texturas ═════════════ */
let tex: ReturnType<typeof crearTex> | null = null;
const ruido = (c: CanvasRenderingContext2D, w: number, h: number, n: number, a: number, claro = false) => {
  for (let i = 0; i < n; i++) {
    c.fillStyle = claro ? `rgba(255,255,255,${a * hash(i * 1.7)})` : `rgba(0,0,0,${a * hash(i * 1.7)})`;
    c.fillRect(hash(i * 3.3) * w, hash(i * 5.1) * h, 1 + hash(i) * 3, 1 + hash(i * 9.2) * 3);
  }
};
const crearTex = () => ({
  hormigon: lienzo(512, 512, (c) => {
    c.fillStyle = "#8e9091"; c.fillRect(0, 0, 512, 512);
    ruido(c, 512, 512, 9000, 0.18); ruido(c, 512, 512, 4000, 0.12, true);
    for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(40,40,40,${0.05 + 0.06 * hash(i)})`; c.beginPath(); c.ellipse(hash(i * 2) * 512, hash(i * 7) * 512, 30 + hash(i * 3) * 70, 20 + hash(i * 4) * 40, hash(i) * 3, 0, 7); c.fill(); }
    c.strokeStyle = "rgba(30,30,30,0.45)"; c.lineWidth = 3; c.strokeRect(0, 0, 512, 512);
  }, [6, 5]),
  tablas: lienzo(512, 512, (c) => {
    for (let i = 0; i < 8; i++) { const l = 0.75 + hash(i * 2.2) * 0.25; c.fillStyle = `rgb(${Math.round(120 * l)},${Math.round(84 * l)},${Math.round(52 * l)})`; c.fillRect(0, i * 64, 512, 64); }
    for (let i = 0; i < 260; i++) { c.strokeStyle = `rgba(40,25,10,${0.15 * hash(i)})`; c.beginPath(); const y = hash(i * 3) * 512; c.moveTo(0, y); c.bezierCurveTo(170, y + 4, 340, y - 4, 512, y + 2); c.stroke(); }
    c.fillStyle = "rgba(20,12,6,0.7)"; for (let i = 0; i <= 8; i++) c.fillRect(0, i * 64 - 1, 512, 2);
  }, [4, 4]),
  paredCocina: lienzo(512, 256, (c) => {
    c.fillStyle = "#efe3c4"; c.fillRect(0, 0, 512, 256);
    ruido(c, 512, 256, 2500, 0.05);
    c.fillStyle = "#cfe3d9"; c.fillRect(0, 165, 512, 91);
    c.strokeStyle = "#a9c2b6"; c.lineWidth = 2;
    for (let x = 0; x <= 512; x += 32) { c.beginPath(); c.moveTo(x, 165); c.lineTo(x, 256); c.stroke(); }
    for (let y = 165; y <= 256; y += 30) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
    c.fillStyle = "#7da393"; c.fillRect(0, 160, 512, 7);
  }, [3, 1]),
  paredEstudio: lienzo(512, 256, (c) => {
    c.fillStyle = "#4a5148"; c.fillRect(0, 0, 512, 256);
    ruido(c, 512, 256, 3500, 0.14);
    c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(0, 200, 512, 56);
    // manchas de pintura seca en la pared
    for (let i = 0; i < 10; i++) {
      c.fillStyle = `rgba(${120 + hash(i * 3) * 100},${90 + hash(i * 7) * 80},40,${0.05 + hash(i) * 0.07})`;
      c.beginPath(); c.ellipse(hash(i * 11) * 512, hash(i * 13) * 200, 12 + hash(i * 5) * 34, 8 + hash(i * 9) * 22, hash(i) * 3, 0, 7); c.fill();
    }
  }, [3, 1]),
  /** el logo: círculo amarillo con la margarita blanca (el de verdad) */
  marg: lienzo(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    c.fillStyle = "#f7b500";
    c.beginPath(); c.arc(128, 128, 120, 0, 7); c.fill();
    c.strokeStyle = "#d98a00"; c.lineWidth = 8; c.beginPath(); c.arc(128, 128, 116, 0, 7); c.stroke();
    // pétalos blancos alrededor del centro
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      c.save(); c.translate(128 + Math.cos(a) * 52, 128 + Math.sin(a) * 52); c.rotate(a + Math.PI / 2);
      c.fillStyle = "#fffdf4";
      c.beginPath(); c.ellipse(0, 0, 16, 30, 0, 0, 7); c.fill();
      c.restore();
    }
    c.fillStyle = "#f7b500"; c.beginPath(); c.arc(128, 128, 26, 0, 7); c.fill();
    c.strokeStyle = "#d98a00"; c.lineWidth = 4; c.beginPath(); c.arc(128, 128, 26, 0, 7); c.stroke();
  }),
  /** el boceto a carboncillo del caballete */
  boceto: lienzo(256, 200, (c) => {
    c.fillStyle = "#efe6d2"; c.fillRect(0, 0, 256, 200);
    ruido(c, 256, 200, 1200, 0.06);
    c.strokeStyle = "rgba(90,80,60,0.55)"; c.lineWidth = 3;
    c.beginPath(); c.arc(128, 100, 62, 0, 7); c.stroke();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      c.beginPath(); c.moveTo(128 + Math.cos(a) * 30, 100 + Math.sin(a) * 30); c.lineTo(128 + Math.cos(a) * 62, 100 + Math.sin(a) * 62); c.stroke();
    }
    c.beginPath(); c.moveTo(40, 175); c.quadraticCurveTo(128, 150, 216, 175); c.stroke();
  }),
});
const T = () => (tex ??= crearTex());


/** Caja macisa. Por defecto es un MUEBLE: el revisor avisa si alguien la atraviesa. `decor` = solo adorno. */
const Caja: React.FC<{ p: V3; s: V3; color: number | string; rough?: number; metal?: number; mat?: THREE.Material; rot?: number; nombre?: string; decor?: boolean }> = ({ p, s, color, rough = 0.7, metal = 0, mat, rot = 0, nombre = "mueble", decor = false }) => (
  <mesh position={p} rotation={[0, rot, 0]} castShadow receiveShadow material={mat} userData={decor ? undefined : { solido: nombre }}>
    <boxGeometry args={[Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2])]} />
    {mat ? null : <meshStandardMaterial color={color} roughness={rough} metalness={metal} />}
  </mesh>
);
const Suelo: React.FC<{ ancho: number; fondo: number; z?: number; map: THREE.Texture; rough?: number; color?: number }> = ({ ancho, fondo, z = 0, map, rough = 0.8, color = 0xffffff }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, z]} receiveShadow>
    <planeGeometry args={[ancho, fondo]} />
    <meshStandardMaterial map={map} roughness={rough} color={color} />
  </mesh>
);
const Pared: React.FC<{ ancho: number; alto: number; z: number; map?: THREE.Texture; color?: number }> = ({ ancho, alto, z, map, color = 0xffffff }) => (
  <mesh position={[0, alto / 2, z]} receiveShadow userData={{ pared: true }}>
    <planeGeometry args={[ancho, alto]} />
    <meshStandardMaterial map={map} color={color} roughness={0.9} />
  </mesh>
);
const Lampara: React.FC<{ p: V3; color?: number; fuerza?: number; dist?: number }> = ({ p, color = 0xffe2b0, fuerza = 12, dist = 14 }) => (
  <group position={p}>
    <Palo2 a={[0, 0, 0]} b={[0, 3, 0]} />
    <mesh castShadow>
      <coneGeometry args={[0.45, 0.35, 24, 1, true]} />
      <meshStandardMaterial color={0x2d3338} side={THREE.DoubleSide} roughness={0.5} metalness={0.5} />
    </mesh>
    <mesh position={[0, -0.1, 0]}>
      <sphereGeometry args={[0.14, 16, 10]} />
      <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(2.5)} toneMapped={false} />
    </mesh>
    <pointLight color={color} intensity={fuerza} distance={dist} decay={1.6} position={[0, -0.4, 0]} />
  </group>
);
const Palo2: React.FC<{ a: V3; b: V3; r?: number }> = ({ a, b, r = 0.02 }) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  return (
    <mesh position={A.clone().add(B).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())} castShadow>
      <cylinderGeometry args={[r, r, d.length(), 8]} />
      <meshStandardMaterial color={0x2b2b2b} roughness={0.5} metalness={0.6} />
    </mesh>
  );
};
/** destellos que giran alrededor de un punto (algo «nace») */
const Destellos: React.FC<{ c: V3; t: number; a: number; dur?: number; radio?: number }> = ({ c, t, a, dur = 1.4, radio = 0.7 }) => {
  const u = (t - a) / dur;
  if (u < 0 || u > 1) return null;
  return (
    <group position={c}>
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
const pulso = (t: number, a: number) => Math.sin(Math.PI * clamp((t - a) / 0.9));
/** de coordenadas del personaje a coordenadas de la sala */
const deActor = (pose: Pose, p: V3): V3 => {
  const v = new THREE.Vector3(...p).multiplyScalar(pose.escala ?? 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), pose.giro);
  return [v.x + pose.pos[0], v.y + pose.pos[1], v.z + pose.pos[2]];
};
const medio = (a: V3, b: V3, k = 0.5): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/* ═════════════ piezas del cuento ═════════════ */

/** el logo: disco amarillo con la margarita, como textura */
const DiscoLogo: React.FC<{ r?: number; brillo?: number }> = ({ r = 0.42, brillo = 0 }) => {
  const mat = React.useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map: T().marg, roughness: 0.35, emissive: 0xffd23f, emissiveIntensity: 0, emissiveMap: T().marg });
    return m;
  }, []);
  React.useEffect(() => { mat.emissiveIntensity = brillo; }, [brillo, mat]);
  return (
    <mesh material={mat}>
      <circleGeometry args={[r, 48]} />
    </mesh>
  );
};

/** piruleta: palo blanco + disco del logo. `acostada` = tumbada sobre una mesa (palo hacia +x, disco a cámara) */
const Pirulleta: React.FC<{ pos: V3; acostada?: boolean; giro?: number; escala?: number; disco?: boolean }> = ({ pos, acostada = false, giro = 0, escala = 1, disco = true }) => (
  <group position={pos} rotation={acostada ? [0, 0, -Math.PI / 2 + 0.12] : [0, giro, 0]} scale={escala}>
    {/* el palo: de y=0 (la base) hasta y=1.5 */}
    <mesh position={[0, 0.75, 0]} castShadow>
      <cylinderGeometry args={[0.035, 0.035, 1.5, 10]} />
      <meshStandardMaterial color={0xf3ead6} roughness={0.5} />
    </mesh>
    {disco ? (
      <group position={[0, 1.56, 0]}>
        <DiscoLogo r={0.42} />
        <mesh position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.42, 0.42, 0.07, 32]} />
          <meshStandardMaterial color={0xe89b00} roughness={0.4} />
        </mesh>
      </group>
    ) : null}
  </group>
);

/** el envoltorio amarillo que no convence: hoja con dos puntas retorcidas */
const Envoltorio: React.FC<{ pos: V3; rot?: number; tembleque?: number }> = ({ pos, rot = 0.4, tembleque = 0 }) => (
  <group position={pos} rotation={[0, rot, tembleque]}>
    <Caja p={[0, 0.015, 0]} s={[1.25, 0.03, 0.8]} color={0xf5b301} nombre="envoltorio" decor />
    <Caja p={[0, 0.032, 0]} s={[1.05, 0.012, 0.14]} color={0xd98a00} decor />
    {/* puntas retorcidas a los lados */}
    <mesh position={[-0.72, 0.04, 0]} rotation={[0, 0, 0.9]} castShadow>
      <coneGeometry args={[0.09, 0.35, 8]} />
      <meshStandardMaterial color={0xf5b301} roughness={0.6} />
    </mesh>
    <mesh position={[0.72, 0.04, 0]} rotation={[0, 0, -0.9]} castShadow>
      <coneGeometry args={[0.09, 0.35, 8]} />
      <meshStandardMaterial color={0xf5b301} roughness={0.6} />
    </mesh>
  </group>
);

/** caramelo envuelto (para la pila de la fábrica) */
const Caramelo: React.FC<{ pos: V3; giro?: number }> = ({ pos, giro = 0 }) => (
  <group position={pos} rotation={[0, giro, 0]}>
    <mesh castShadow>
      <sphereGeometry args={[0.11, 14, 10]} />
      <meshStandardMaterial color={0xe23b2e} roughness={0.25} />
    </mesh>
    <mesh position={[-0.12, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <coneGeometry args={[0.05, 0.16, 8]} />
      <meshStandardMaterial color={0xf3ead6} roughness={0.7} />
    </mesh>
    <mesh position={[0.12, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
      <coneGeometry args={[0.05, 0.16, 8]} />
      <meshStandardMaterial color={0xf3ead6} roughness={0.7} />
    </mesh>
  </group>
);

/** taza de café con vapor */
const Taza: React.FC<{ pos: V3 }> = ({ pos }) => (
  <group position={pos}>
    <mesh castShadow position={[0, 0.06, 0]}>
      <cylinderGeometry args={[0.09, 0.075, 0.12, 16]} />
      <meshStandardMaterial color={0xf5f1e8} roughness={0.4} />
    </mesh>
    <mesh position={[0, 0.122, 0]}>
      <cylinderGeometry args={[0.078, 0.078, 0.012, 16]} />
      <meshStandardMaterial color={0x3a2418} roughness={0.2} />
    </mesh>
    <mesh position={[0.11, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[0.05, 0.012, 8, 16]} />
      <meshStandardMaterial color={0xf5f1e8} roughness={0.4} />
    </mesh>
  </group>
);
/** vapor que sube de la taza */
const Vapor: React.FC<{ pos: V3; t: number }> = ({ pos, t }) => {
  const puffs = [0, 1, 2].map((i) => {
    const u = ((t * 0.35 + i * 0.33) % 1);
    return { u, x: Math.sin(t * 1.7 + i * 2.1) * 0.02 };
  });
  return (
    <group position={[pos[0], pos[1] + 0.16, pos[2]]}>
      {puffs.map((p, i) => (
        <mesh key={i} position={[p.x, p.u * 0.55, 0]} scale={[1 + p.u * 1.6, 1 + p.u * 1.6, 1]}>
          <sphereGeometry args={[0.035, 8, 6]} />
          <meshBasicMaterial color={0xffffff} transparent opacity={0.16 * (1 - p.u)} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

/** caballete con el boceto del logo */
const Caballete: React.FC<{ pos: V3; rot?: number }> = ({ pos, rot = 0 }) => (
  <group position={pos} rotation={[0, rot, 0]}>
    <Palo2 a={[0, 0, 0.25]} b={[0, 1.9, 0.25]} r={0.03} />
    <Palo2 a={[-0.55, 0, -0.1]} b={[0, 1.85, 0.05]} r={0.03} />
    <Palo2 a={[0.55, 0, -0.1]} b={[0, 1.85, 0.05]} r={0.03} />
    <Palo2 a={[0, 1.0, 0.28]} b={[0, 0.4, -0.75]} r={0.025} />
    {/* el lienzo */}
    <mesh position={[0, 1.45, 0.28]}>
      <planeGeometry args={[1.5, 1.15]} />
      <meshStandardMaterial map={T().boceto} roughness={0.85} />
    </mesh>
    <Caja p={[0, 0.78, 0.3]} s={[1.7, 0.08, 0.06]} color={0x6b4a2e} nombre="bastidor" decor />
    <Caja p={[0, 2.12, 0.28]} s={[1.7, 0.08, 0.06]} color={0x6b4a2e} nombre="bastidor" decor />
  </group>
);

/* ═════════════ tiempos ═════════════ */
export const TT = {
  queja: 0.07,
  logo: 2.25,
  cafe: 3.33,
  anios: 4.53,
  bernat: 6.41,
  inventar: 8.11,
  chupachups: 8.67,
  caramelo: 9.87,
  palo: 10.49,
  pensado: 11.07,
  ninos: 12.09,
  manchara: 12.85,
  mano: 13.39,
  pero: 14.37,
  envoltorio: 14.65,
  amarillo: 15.11,
  convencera: 16.17,
  loDijo: 17.37,
  amigo: 17.95,
  otroCafe: 19.13,
  amigo2: 20.17,
  dali: 21.32,
  dibuja: 23.34,
  margarita: 23.84,
  amarilla: 24.36,
  idea: 25.74,
  mejor: 26.02,
  ponla: 26.84,
  arriba: 27.18,
  vea: 28.3,
  entera: 28.52,
  anosDespues: 29.66,
  sesenta: 29.98,
  sigue: 32.36,
  igual: 32.64,
  famoso: 33.72,
  mundo: 35.1,
  nacio: 35.4,
  queja2: 36.14,
  cafeteria: 36.96,
  FIN: 38.55,
};

/* ═════════════ FÁBRICA: Bernat se queja del envoltorio ═════════════ */
const BERN_POS: V3 = [0.1, 0, -3.0];
const BERN_GIRO = 0;
const MESA_TOP = 0.95;
const ENV_POS: V3 = [0.45, MESA_TOP + 0.08, -2.58];
const PIRU_POS: V3 = [0.15, MESA_TOP + 0.09, -2.5];
const TAZA_POS: V3 = [-0.3, MESA_TOP + 0.08, -2.6];
/** el envoltorio se acerca a Bernat cuando lo empuja: la mano tiene que llegar */
const envPos = (t: number): V3 => {
  const a = suave(t, TT.pero + 0.2, TT.pero + 1.2);
  return [ENV_POS[0] - 0.07 * a, ENV_POS[1], ENV_POS[2] - 0.1 * a];
};

/** donde está la mano según lo que está contando la voz */
export const estadoFabrica = (t: number) => {
  const pose0: Pose = { pos: BERN_POS, giro: BERN_GIRO };
  const aEnv = alPersonaje(pose0, [envPos(t)[0], envPos(t)[1] + 0.06, envPos(t)[2]]);
  const aPiru = alPersonaje(pose0, [PIRU_POS[0], PIRU_POS[1] + 0.35, PIRU_POS[2]]);
  const aTaza = alPersonaje(pose0, [TAZA_POS[0], TAZA_POS[1] + 0.12, TAZA_POS[2]]);
  const aMesa = alPersonaje(pose0, [-0.2, MESA_TOP + 0.1, -2.55]);

  let manoI = aMesa;
  let manoD = aTaza;
  let cara: Pose["cara"] = "normal";
  let inclina = 0.14;
  let cabeza: Pose["cabeza"] = { giro: 0.1, cabeceo: 0.1 };

  if (t < TT.anios) {
    // el gancho: se queja del logo y sorbe café
    manoI = aEnv;
    cara = t > TT.queja && t < TT.cafe + 0.4 ? "guino" : "normal";
    cabeza = { giro: 0, cabeceo: 0.16 };
  } else if (t < TT.pero) {
    // «acababa de inventar el Chupachups… pensado para que a los niños no se les manchara la mano»
    manoI = aPiru;
    manoD = aMesa;
    cara = t > TT.pensado ? "feliz" : "concentrado";
    cabeza = { giro: -0.1, cabeceo: 0.05 };
    inclina = 0.22;
  } else if (t < TT.loDijo) {
    // «pero el envoltorio amarillo no le convencía»
    const aparta = suave(t, TT.pero + 0.2, TT.pero + 1.2);
    const ep = envPos(t);
    manoI = alPersonaje(pose0, [ep[0] + aparta * 0.05, ep[1] + 0.06, ep[2] + aparta * 0.02]);
    manoD = alPersonaje(pose0, [-0.05, MESA_TOP + 0.08, -2.68]);
    cara = "guino";
    cabeza = { giro: 0.3, cabeceo: -0.05, ladeo: 0.12 };
  } else {
    // ya se va a contarlo a un amigo
    manoI = aMesa;
    manoD = aTaza;
    cara = "normal";
    cabeza = { giro: 0.4, cabeceo: 0.1 };
  }
  const bern: Pose = {
    pos: BERN_POS, giro: BERN_GIRO, inclina, manoI, manoD, cabeza, cara,
    piernaI: { a: -0.06, k: 0.08 }, piernaD: { a: 0.08, k: 0.1 },
  };
  const tembleque = 0.05 * Math.sin(t * 16) * suave(t, TT.pero + 0.3, TT.pero + 0.8) * (1 - suave(t, TT.convencera, TT.convencera + 0.8));
  return { bern: vivo(bern, t, 1), tembleque };
};

const Fabrica: React.FC<{ t: number }> = ({ t }) => {
  const tx = T();
  const e = estadoFabrica(t);
  const nacen = pop(t, TT.chupachups - 0.2, 0.5);
  return (
    <group>
      <Suelo ancho={24} fondo={20} z={-2} map={tx.hormigon} rough={0.6} />
      <Pared ancho={24} alto={6} z={-8.6} color={0x6e6257} />
      {/* franja de pared clara arriba */}
      <Caja p={[0, 5.6, -8.55]} s={[24, 0.9, 0.1]} color={0x6e6257} decor />
      <Lampara p={[-5, 5.6, -2]} fuerza={10} dist={11} />
      <Lampara p={[5, 5.6, -2]} fuerza={10} dist={11} />
      {/* cartel de la fábrica */}
      <Cartel pos={[-4.2, 3.4, -8.5]} ancho={2.6} alto={1.1} lineas={["CARAMELOS", "BERNAT · 1969"]} color="#f7f2e6" fondo="#5d2f22" tam={120} />
      {/* estantería con tarros de caramelo */}
      <Caja p={[-6.5, 2.6, -8.0]} s={[3.0, 0.08, 0.5]} color={0x5a4a38} nombre="estante" />
      {[-7.6, -6.6, -5.6].map((x, i) => (
        <group key={i} position={[x, 2.75, -8.0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.22, 0.22, 0.4, 14]} />
            <meshStandardMaterial color={0xdfe8ea} roughness={0.15} metalness={0.1} transparent opacity={0.55} />
          </mesh>
          <mesh position={[0, -0.1, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.14, 14]} />
            <meshStandardMaterial color={[0xe23b2e, 0xf5b301, 0x3f7fbf][i]} roughness={0.3} />
          </mesh>
        </group>
      ))}
      {/* mesa de trabajo (borde trasero a -2,8: Bernat queda a ~0,3 m sin tocarla) */}
      <Caja p={[0, MESA_TOP / 2 - 0.1, -2.2]} s={[4.6, MESA_TOP - 0.3, 1.1]} color={0x7a5c3e} nombre="mesa" />
      <Caja p={[0, MESA_TOP + 0.02, -2.2]} s={[4.7, 0.06, 1.25]} color={0x8a6a48} nombre="encimera" />
      {/* la pila de caramelos */}
      {[[-0.55, -2.5, 0.2], [-0.35, -2.62, -0.4], [-0.7, -2.68, 0.7], [-0.2, -2.52, 1.1], [-0.45, -2.7, -0.1]].map(([x, z, g], i) => (
        <Caramelo key={i} pos={[x, MESA_TOP + 0.13, z]} giro={g} />
      ))}
      {/* el envoltorio que no convence */}
      <Envoltorio pos={envPos(t)} rot={0.5} tembleque={e.tembleque} />
      {/* la piruleta recién inventada (aparece cuando la voz la nombra) */}
      {nacen > 0.01 ? (
        <group scale={nacen}>
          <Pirulleta pos={PIRU_POS} acostada giro={0.35} escala={1.15} />
        </group>
      ) : null}
      <Destellos c={[PIRU_POS[0], PIRU_POS[1] + 0.9, PIRU_POS[2]]} t={t} a={TT.chupachups} dur={1.3} radio={0.7} />
      {/* la taza de café */}
      <Taza pos={TAZA_POS} />
      <Vapor pos={TAZA_POS} t={t} />
      <Stickman id="bern" tipo="ingeniero" pose={e.bern} />
    </group>
  );
};

/* ═════════════ CAFETERÍA: se lo cuenta a su amigo ═════════════ */
const BERN_CAF: V3 = [-0.7, 0, -1.2];
const BERN_CAF_GIRO = 0.45;
const DALI_POS: V3 = [0.7, 0, -1.2];
const DALI_GIRO = -0.45;
const MESA_CAF: V3 = [0, 0.4, -0.35]; // tablero sólido: arriba queda a y = 0.8
const TAZA_B: V3 = [-0.55, 0.87, -0.8];
const TAZA_D: V3 = [0.55, 0.87, -0.8];
/** punto del logo en la pared del café */
const LOGO_PARED: V3 = [3.1, 2.7, -6.9];

export const estadoCafeteria = (t: number) => {
  // Bernat habla con las manos; Dalí escucha y de pronto se enciende
  const poseB0: Pose = { pos: BERN_CAF, giro: BERN_CAF_GIRO, inclina: 0.12 };
  const aTazaB = alPersonaje(poseB0, [TAZA_B[0], TAZA_B[1] + 0.1, TAZA_B[2]]);
  const aMesaC = alPersonaje(poseB0, [-0.45, 0.9, -0.85]);
  const habla = t > TT.loDijo + 0.4 && t < TT.dibuja - 0.4;
  const bern: Pose = {
    pos: BERN_CAF, giro: BERN_CAF_GIRO + (habla ? 0.06 * Math.sin(t * 3) : 0),
    inclina: 0.12 + (habla ? 0.05 : 0),
    manoD: habla ? medio(aTazaB, aMesaC, 0.5 + 0.25 * Math.sin(t * 2.4)) : aTazaB,
    manoI: aMesaC,
    cabeza: { giro: -0.3, cabeceo: 0.06 },
    cara: "normal",
  };
  const poseD0: Pose = { pos: DALI_POS, giro: DALI_GIRO, inclina: 0.1 };
  const aTazaD = alPersonaje(poseD0, [TAZA_D[0], TAZA_D[1] + 0.1, TAZA_D[2]]);
  const aMesaD = alPersonaje(poseD0, [0.45, 0.9, -0.85]);
  const sorpresa = t > TT.otroCafe - 0.3 && t < TT.dali + 0.2;
  const entusiasmado = t > TT.dali;
  const dali: Pose = {
    pos: DALI_POS, giro: DALI_GIRO - (entusiasmado ? 0.15 : 0),
    inclina: entusiasmado ? -0.02 : 0.1,
    manoD: sorpresa ? [0.35, 1.85, 0.3] : aTazaD,
    manoI: aMesaD,
    cabeza: { giro: 0.3, cabeceo: sorpresa ? -0.2 : 0.08 },
    cara: sorpresa ? "sorpresa" : entusiasmado ? "feliz" : "concentrado",
  };
  return { bern: vivo(bern, t, 2), dali: vivo(dali, t, 3) };
};

const Cafeteria: React.FC<{ t: number }> = ({ t }) => {
  const tx = T();
  const e = estadoCafeteria(t);
  return (
    <group>
      <Suelo ancho={24} fondo={18} z={-2} map={tx.tablas} rough={0.6} />
      <Pared ancho={24} alto={6} z={-7.4} map={tx.paredCocina} />
      {/* ventana con luz de tarde */}
      <group position={[-5.5, 2.9, -7.35]}>
        <mesh>
          <planeGeometry args={[2.2, 1.9]} />
          <meshBasicMaterial color={new THREE.Color(0xffe9c4).multiplyScalar(1.7)} toneMapped={false} />
        </mesh>
        {[[0, 0, 2.3, 0.09], [0, 0, 0.09, 2.0], [0, 0.95, 2.35, 0.1], [0, -0.95, 2.35, 0.1], [-1.15, 0, 0.1, 2.05], [1.15, 0, 0.1, 2.05]].map(([x, y, a, b], i) => (
          <mesh key={i} position={[x, y, 0.03]}>
            <boxGeometry args={[a, b, 0.06]} />
            <meshStandardMaterial color={0xf3efe6} roughness={0.6} />
          </mesh>
        ))}
      </group>
      <pointLight position={[-4.5, 2.8, -5]} color={0xffe0b0} intensity={8} distance={10} decay={1.6} />
      {/* cartel del café */}
      <Cartel pos={[0.5, 3.6, -7.3]} ancho={2.4} alto={0.9} lineas={["CAFÉ CENTRAL"]} color="#fff6e6" fondo="#7a3b2c" tam={140} />
      {/* el logo en la pared: el que no convencía */}
      <group position={LOGO_PARED} rotation={[0, 0, 0]}>
        <mesh>
          <circleGeometry args={[0.85, 48]} />
          <meshStandardMaterial map={T().marg} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0, -0.02]}>
          <circleGeometry args={[0.95, 48]} />
          <meshStandardMaterial color={0x4a3423} roughness={0.8} />
        </mesh>
      </group>
      {/* mesas y sillas de fondo */}
      <Caja p={[-5.5, 0.45, -3.4]} s={[1.5, 0.9, 0.9]} color={0x6e4f33} nombre="mesa" />
      <Caja p={[-6.6, 0.25, -3.4]} s={[0.4, 0.5, 0.4]} color={0x5a3f2a} nombre="silla" rot={0.4} />
      <Caja p={[-4.4, 0.25, -3.4]} s={[0.4, 0.5, 0.4]} color={0x5a3f2a} nombre="silla" rot={-0.4} />
      <Caja p={[5.0, 0.45, -4.2]} s={[1.5, 0.9, 0.9]} color={0x6e4f33} nombre="mesa" />
      <Caja p={[4.0, 0.25, -4.2]} s={[0.4, 0.5, 0.4]} color={0x5a3f2a} nombre="silla" rot={0.4} />
      <Caja p={[6.0, 0.25, -4.2]} s={[0.4, 0.5, 0.4]} color={0x5a3f2a} nombre="silla" rot={-0.4} />
      <Lampara p={[-4, 4.6, -1]} fuerza={8} dist={10} />
      <Lampara p={[4, 4.6, -2]} fuerza={8} dist={10} />
      {/* la mesa donde se lo cuenta (tablero a y = 0,8) */}
      <Caja p={[MESA_CAF[0], 0.4, MESA_CAF[2]]} s={[2.0, 0.8, 1.1]} color={0x6e4f33} nombre="mesa" />
      <Caja p={[MESA_CAF[0], 0.83, MESA_CAF[2]]} s={[2.1, 0.07, 1.2]} color={0x7d5a3a} nombre="tablero" />
      <Taza pos={TAZA_B} />
      <Taza pos={TAZA_D} />
      <Vapor pos={TAZA_B} t={t} />
      <Vapor pos={TAZA_D} t={t} />
      <Stickman id="bern" tipo="ingeniero" pose={e.bern} />
      <Stickman id="dali" tipo="vdlt" pose={e.dali} />
    </group>
  );
};

/* ═════════════ ESTUDIO: Dalí dibuja la margarita y la pone arriba ═════════════ */
// Dalí se acerca al caballete para dibujar y luego a la peana para «ponerla arriba»
const DIBUJA_POS: V3 = [-1.05, 0, -0.75];
const PONE_POS: V3 = [0.4, 0, -0.45];
const CABALLETE_POS: V3 = [-1.5, 0, -1.35];
const PEANA_POS: V3 = [1.3, 0, -0.35];
const PEANA_TOP = 1.15;
/** punto del lienzo (donde «dibuja» la margarita) */
const LIENZO_P: V3 = [-1.36, 1.56, -0.95];
/** punto alto del palo, a lo que apunta con la mano */
const PALO_P: V3 = [1.3, 2.0, -0.3];
/** un punto al alcance de la mano (0,62 m desde el hombro, hacia el objetivo) */
const apunta = (pose: Pose, objetivo: V3): V3 => {
  const hombro: V3 = [pose.pos[0], 1.38 + pose.pos[1], pose.pos[2]];
  const d = new THREE.Vector3(objetivo[0] - hombro[0], objetivo[1] - hombro[1], objetivo[2] - hombro[2]).normalize();
  const m: V3 = [hombro[0] + d.x * 0.62, hombro[1] + d.y * 0.62, hombro[2] + d.z * 0.62];
  return alPersonaje(pose, m);
};
/** dónde está el disco de la margarita en cada instante (lo usa el mundo y la cámara) */
export const posMarg = (t: number): V3 => {
  const nace = pop(t, TT.margarita - 0.15, 0.5);
  // flota alto y a la derecha del lienzo: ni el cuerpo de Dalí la tapa al rodar la cámara
  const reposo: V3 = [LIENZO_P[0] + 0.95, LIENZO_P[1] + 0.45, LIENZO_P[2]];
  if (nace <= 0.01) return reposo;
  // vuela del caballete a lo alto del palo
  const u = suave(t, TT.ponla, TT.entera - 0.2);
  const desde: V3 = [reposo[0], reposo[1] + 0.05 + 0.06 * Math.sin(t * 2.2), reposo[2]];
  const hasta: V3 = [PEANA_POS[0], PEANA_TOP + 1.62, PEANA_POS[2] + 0.12];
  const x = mix(desde[0], hasta[0], u);
  const y = mix(desde[1], hasta[1], u) + Math.sin(Math.PI * u) * 0.9;
  const z = mix(desde[2], hasta[2], u);
  return [x, y, z];
};
const ROT_MARG = (t: number) => {
  const u = suave(t, TT.ponla, TT.entera - 0.2);
  return t * (u > 0 && u < 1 ? 7 : 0.4);
};

export const estadoEstudio = (t: number) => {
  // se acerca a la peana mientras «la pone arriba»
  const uPos = suave(t, TT.ponla - 0.4, TT.ponla + 1.0);
  const pos: V3 = [mix(DIBUJA_POS[0], PONE_POS[0], uPos), 0, mix(DIBUJA_POS[2], PONE_POS[2], uPos)];
  const giro = mix(-0.45, 0.85, uPos);
  const pose0: Pose = { pos, giro, inclina: 0.3 };
  const dibuja = t > TT.dibuja - 0.2 && t < TT.idea;
  const idea = t > TT.idea && t < TT.ponla;
  const pone = t > TT.ponla - 0.1 && t < TT.entera + 0.4;
  const guapo = t > TT.entera;
  const manoD = dibuja
    ? alPersonaje(pose0, [LIENZO_P[0] + 0.06 * Math.sin(t * 9), LIENZO_P[1] + 0.05 * Math.cos(t * 7), LIENZO_P[2]])
    : apunta(pose0, PALO_P);
  const aPecho = alPersonaje(pose0, [pos[0] + 0.15, 1.35, pos[2] + 0.2]);
  const dali: Pose = {
    pos, giro,
    inclina: dibuja ? 0.34 : pone ? 0.3 : guapo ? -0.02 : 0.16,
    manoD,
    manoI: idea ? [aPecho[0] - 0.3, aPecho[1] + 0.15, aPecho[2] + 0.2] : aPecho,
    cabeza: { giro: dibuja ? -0.45 : pone ? 0.2 : guapo ? -0.1 : 0.05, cabeceo: pone ? 0.15 : 0.05 },
    cara: idea || guapo ? "feliz" : dibuja ? "concentrado" : "normal",
    piernaI: { a: -0.08, k: 0.1 }, piernaD: { a: 0.1, k: 0.12 },
  };
  return { dali: vivo(dali, t, 4) };
};

const Estudio: React.FC<{ t: number }> = ({ t }) => {
  const tx = T();
  const e = estadoEstudio(t);
  const mp = posMarg(t);
  const rot = ROT_MARG(t);
  const brillo = pulso(t, TT.idea + 0.4) * 0.9 + (t > TT.entera ? 0.35 : 0);
  return (
    <group>
      <Suelo ancho={22} fondo={18} z={-2} map={tx.hormigon} color={0x7d7a72} rough={0.7} />
      <Pared ancho={22} alto={6} z={-7.2} map={tx.paredEstudio} />
      <Lampara p={[-1.5, 5.2, -3.4]} color={0xffd9a0} fuerza={9} dist={10} />
      {/* ventana alta con luz fría de estudio */}
      <group position={[4.6, 3.6, -7.1]}>
        <mesh>
          <planeGeometry args={[1.6, 2.6]} />
          <meshBasicMaterial color={new THREE.Color(0xcfe0ff).multiplyScalar(1.5)} toneMapped={false} />
        </mesh>
        <Caja p={[4.6, 3.6, -7.08]} s={[1.8, 0.1, 0.05]} color={0x3a3f38} decor />
        <Caja p={[4.6, 2.25, -7.08]} s={[1.8, 0.1, 0.05]} color={0x3a3f38} decor />
      </group>
      {/* caballete con el boceto */}
      <Caballete pos={CABALLETE_POS} rot={0.25} />
      {/* tubo de pintura y pinceles en el suelo */}
      {[[2.6, -3.2, 0xe23b2e], [2.9, -2.8, 0xf5b301], [3.2, -3.4, 0x3f7fbf]].map(([x, z, c], i) => (
        <mesh key={i} position={[x, 0.09, z]} rotation={[0.2 * i, 0, 0.3]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.24, 10]} />
          <meshStandardMaterial color={c} roughness={0.5} />
        </mesh>
      ))}
      {/* la peana con el palo de la piruleta */}
      <Caja p={[PEANA_POS[0], PEANA_TOP / 2 - 0.05, PEANA_POS[2]]} s={[0.75, PEANA_TOP - 0.02, 0.75]} color={0x3d4348} nombre="peana" />
      <Caja p={[PEANA_POS[0], PEANA_TOP + 0.03, PEANA_POS[2]]} s={[0.9, 0.08, 0.9]} color={0x4a5257} nombre="peana" />
      <Pirulleta pos={[PEANA_POS[0], PEANA_TOP + 0.07, PEANA_POS[2]]} disco={false} />
      {/* la margarita: nace sobre el caballete y vuela a lo alto del palo */}
      {pop(t, TT.margarita - 0.15, 0.5) > 0.01 ? (
        <group position={mp} rotation={[0, rot, rot * 0.3]} scale={pop(t, TT.margarita - 0.15, 0.5) * (1 + 0.05 * Math.sin(t * 3))}>
          <DiscoLogo r={0.5} brillo={brillo} />
        </group>
      ) : null}
      <Destellos c={[PEANA_POS[0], PEANA_TOP + 2.1, PEANA_POS[2] + 0.15]} t={t} a={TT.entera + 0.05} dur={1.5} radio={0.8} />
      <Stickman id="dali" tipo="vdlt" pose={e.dali} />
    </group>
  );
};

/* ═════════════ A QUIÉN MIRA LA CÁMARA ═════════════ */
const actor = (pose: Pose): InfoSujeto => ({ p: cabezaDe(pose), mira: pose.giro + (pose.cabeza?.giro ?? 0) * 0.6, actor: true });
const cosa = (p: V3, tam: number, mira = 0): InfoSujeto => ({ p, tam, mira });
export const sujetos: Sujetos = (sala, id, t) => {
  if (sala === "cocina") {
    const e = estadoFabrica(t);
    if (id === "bern") return actor(e.bern);
    if (id === "envoltorio") { const ep = envPos(t); return cosa([ep[0], ep[1] + 0.06, ep[2]], 1.3, 0.5); }
    if (id === "piruleta") return cosa([PIRU_POS[0] + 0.85, MESA_TOP + 0.6, PIRU_POS[2]], 1.7, 0.4);
    if (id === "taza") return cosa([TAZA_POS[0], TAZA_POS[1] + 0.1, TAZA_POS[2]], 0.35, 0);
    if (id === "fabrica") return cosa([0, 1.6, -4], 5.5, 0);
  }
  if (sala === "hangar") {
    const e = estadoCafeteria(t);
    if (id === "bern") return actor(e.bern);
    if (id === "dali") return actor(e.dali);
    if (id === "mesa") return cosa([MESA_CAF[0], MESA_CAF[1] + 0.45, MESA_CAF[2]], 1.6, 0);
    if (id === "cafeteria") return cosa([0, 1.8, -3.5], 6, 0);
  }
  if (sala === "taller") {
    const e = estadoEstudio(t);
    if (id === "dali") return actor(e.dali);
    if (id === "estudio") return cosa([-0.5, 1.6, -3], 5, 0.3);
    if (id === "margarita") return cosa(posMarg(t), 0.55, 0);
    if (id === "piruleta") return cosa([PEANA_POS[0], PEANA_TOP + 1.6, PEANA_POS[2]], 1.8, 0);
    if (id === "caballete") return cosa([CABALLETE_POS[0], 1.5, CABALLETE_POS[2] + 0.3], 1.7, 0.3);
  }
  throw new Error(`No conozco el sujeto «${id}» en la sala «${sala}»`);
};

/* ═════════════ EL RODAJE ═════════════ */
export const PLANOS: PlanoCualquiera[] = [
  // «Un fabricante de caramelos se queja de su logo mientras toma un café.»
  { t: 0, sala: "cocina", sujeto: "bern", tipo: "entero", angulo: "izq", mov: "acercar" },
  { t: 2.1, sala: "cocina", sujeto: "envoltorio", tipo: "detalle", angulo: "dcha", mov: "rodearIzq" },
  { t: 3.25, sala: "cocina", sujeto: "taza", tipo: "detalle", angulo: "frente", mov: "quieto" },
  // «En mil novecientos sesenta y nueve, Enric Bernat acababa de inventar el Chupachups…»
  { t: 4.55, sala: "cocina", sujeto: "bern", tipo: "medio", angulo: "dcha", mov: "acercar" },
  { t: 8.5, sala: "cocina", sujeto: "piruleta", tipo: "detalle", angulo: "frente", mov: "subir" },
  { t: 11.0, sala: "cocina", sujeto: "bern", tipo: "medio", angulo: "izq", mov: "rodearDcha" },
  // «pero el envoltorio amarillo no le convencía.»
  { t: 14.35, sala: "cocina", sujeto: "envoltorio", tipo: "detalle", angulo: "dcha", mov: "acercar" },
  { t: 16.15, sala: "cocina", sujeto: "bern", tipo: "primer", angulo: "dcha", mov: "acercar" },
  // «Se lo dijo a un amigo tomando un café.»
  { t: 17.35, sala: "hangar", sujeto: "cafeteria", tipo: "general", mov: "acercar", llegada: 0.7 },
  { t: 19.9, sala: "hangar", sujeto: "dali", tipo: "primer", angulo: "izq", mov: "acercar" },
  { t: 21.3, sala: "hangar", sujeto: "dali", tipo: "medio", angulo: "frente", mov: "rodearDcha" },
  // «Dalí le dibujó la margarita amarilla…»
  { t: 22.95, sala: "taller", sujeto: "estudio", tipo: "general", mov: "acercar", llegada: 0.7 },
  { t: 24.2, sala: "taller", sujeto: "margarita", tipo: "detalle", angulo: "frente", mov: "acercar" },
  { t: 25.6, sala: "taller", sujeto: "dali", tipo: "medio", angulo: "izq", mov: "acercar" },
  // «Ponla arriba, para que se vea entera.»
  { t: 26.8, sala: "taller", sujeto: "margarita", tipo: "detalle", angulo: "dcha", mov: "rodearDcha" },
  { t: 28.55, sala: "taller", sujeto: "piruleta", tipo: "detalle", angulo: "frente", mov: "subir" },
  // «Casi sesenta años después, esa margarita sigue igual.»
  { t: 29.65, sala: "taller", sujeto: "piruleta", tipo: "detalle", angulo: "dcha", mov: "quieto" },
  { t: 32.4, sala: "taller", sujeto: "estudio", tipo: "general", mov: "alejar" },
  // «El caramelo más famoso del mundo nació de una queja en una cafetería.»
  { t: 33.55, sala: "hangar", sujeto: "cafeteria", tipo: "general", mov: "alejar", llegada: 0.8 },
  { t: 36.8, sala: "hangar", sujeto: "bern", tipo: "medio", angulo: "izq", mov: "acercar" },
];
export const camara = (t: number) => camaraPorPlanos(PLANOS, t, sujetos);

/* ═════════════ luz y entorno ═════════════ */
type Ambiente = { fondo: number; sol: number; solColor: number; hemi: number; niebla: [number, number] };
const AMB: Record<Sala, Ambiente> = {
  tuCocina: { fondo: 0x3c3a36, sol: 2.4, solColor: 0xfff1de, hemi: 0.6, niebla: [18, 45] },
  hangar: { fondo: 0x3b2f25, sol: 2.4, solColor: 0xffe2b8, hemi: 0.55, niebla: [20, 48] },
  cocina: { fondo: 0x35322e, sol: 2.0, solColor: 0xfff0dc, hemi: 0.5, niebla: [20, 48] },
  taller: { fondo: 0x22261f, sol: 0.5, solColor: 0xcfe0ff, hemi: 0.28, niebla: [14, 36] },
  calle: { fondo: 0x0b1330, sol: 0.55, solColor: 0x9aaaff, hemi: 0.22, niebla: [26, 60] },
  hospital: { fondo: 0x8ea3a6, sol: 1.4, solColor: 0xf6fbff, hemi: 0.4, niebla: [20, 50] },
};
/** mezcla del ambiente según dónde mira la cámara */
const ambiente = (z: number, alto: boolean) => {
  const orden = (Object.keys(SALAS) as Sala[]);
  let i = 0;
  while (i < orden.length - 1 && z < SALAS[orden[i + 1]]) i++;
  const a = orden[i], b = orden[Math.min(orden.length - 1, i + 1)];
  const k = a === b ? 0 : clamp((SALAS[a] - z) / (SALAS[a] - SALAS[b]));
  const kk = clamp((k - 0.3) / 0.4);
  const A = AMB[a], B = AMB[b];
  const col = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), kk);
  const r = { fondo: col(A.fondo, B.fondo), sol: mix(A.sol, B.sol, kk), solColor: col(A.solColor, B.solColor), hemi: mix(A.hemi, B.hemi, kk), niebla: [mix(A.niebla[0], B.niebla[0], kk), mix(A.niebla[1], B.niebla[1], kk)] as [number, number] };
  if (alto) { r.fondo = new THREE.Color(0x15120f); r.sol = 2.2; r.solColor = new THREE.Color(0xfff0dc); r.hemi = 0.6; r.niebla = [400, 900]; }
  return r;
};

export const Entorno: React.FC = () => {
  const { gl, scene } = useThree();
  React.useMemo(() => {
    const estudio = new THREE.Scene();
    estudio.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: 0x4a4540, side: THREE.BackSide })));
    const ventana = (w: number, h: number, p: [number, number, number], f: number, color: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(f), side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 0, 0); estudio.add(m);
    };
    ventana(9, 6, [-11, 3, 6], 6, 0xfff1dc);
    ventana(14, 3, [0, 6.8, 0], 1.6, 0xf4f8ff);
    ventana(6, 2, [0, -6.5, 8], 0.5, 0xd9b48a);
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(estudio, 0.02).texture;
    scene.environmentIntensity = 0.5;
    scene.fog = new THREE.Fog(0x000000, 20, 50);
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.toneMapping = THREE.AgXToneMapping;
    gl.toneMappingExposure = 1.2;
  }, [gl, scene]);
  return null;
};

const Luces: React.FC<{ look: THREE.Vector3; amb: ReturnType<typeof ambiente>; alto: boolean }> = ({ look, amb, alto }) => {
  const { scene } = useThree();
  const sol = React.useMemo(() => {
    const l = new THREE.DirectionalLight(0xffffff, 2);
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.02;
    l.shadow.radius = 4;
    return l;
  }, []);
  const hemi = React.useMemo(() => new THREE.HemisphereLight(0xfff1dc, 0x3a2c22, 0.5), []);
  const c = sol.shadow.camera as THREE.OrthographicCamera;
  const ext = alto ? 95 : 9;
  if (c.right !== ext) { c.left = -ext; c.right = ext; c.top = ext; c.bottom = -ext; c.near = 0.5; c.far = alto ? 400 : 45; c.updateProjectionMatrix(); }
  // la luz se ancla a una retícula de 8 m: si persigue a la cámara, el mapa de sombras nada y parpadea;
  // una habitación entera cabe en una celda, así que queda quieta todo el plano y solo salta al cambiar
  // de sala — que siempre es un corte de cámara
  const ax = Math.round(look.x / 8) * 8;
  const az = Math.round(look.z / 8) * 8;
  sol.position.set(ax + (alto ? 60 : 7), look.y + (alto ? 120 : 10), az + (alto ? 40 : 4));
  sol.target.position.set(ax, look.y, az);
  sol.target.updateMatrixWorld();
  sol.intensity = amb.sol;
  sol.color.copy(amb.solColor);
  hemi.intensity = amb.hemi;
  scene.background = amb.fondo;
  if (scene.fog instanceof THREE.Fog) { scene.fog.color.copy(amb.fondo); scene.fog.near = amb.niebla[0]; scene.fog.far = amb.niebla[1]; }
  return (
    <>
      <primitive object={sol} />
      <primitive object={sol.target} />
      <primitive object={hemi} />
    </>
  );
};

/* foco cálido sobre la margarita cuando «se ve entera» */
const Foco: React.FC<{ sala: Sala; p: V3; on: number; color?: number }> = ({ sala, p, on, color = 0xfff4d0 }) => {
  const f = React.useMemo(() => new THREE.SpotLight(color, 0, 9, 0.38, 0.6, 1.2), [color]);
  f.position.copy(enSala(sala, [p[0] + 0.4, 4.6, p[2] + 0.8]));
  f.target.position.copy(enSala(sala, [p[0], 1, p[2]]));
  f.target.updateMatrixWorld();
  f.intensity = 60 * on;
  return (
    <>
      <primitive object={f} />
      <primitive object={f.target} />
    </>
  );
};

/* ═════════════ escena completa ═════════════ */
export const Mundo: React.FC<{ t: number; pos: THREE.Vector3; look: THREE.Vector3 }> = ({ t, pos, look }) => {
  const alto = pos.y > 25;
  const amb = ambiente(look.z, alto);
  const cerca = (s: Sala) => alto || Math.abs(SALAS[s] - look.z) < 24 || Math.abs(SALAS[s] - pos.z) < 18;
  const sala = (s: Sala, el: React.ReactNode) => (
    <group key={s} position={[0, 0, SALAS[s]]} rotation={[0, ROT_SALA, 0]} visible={cerca(s)}>
      {el}
    </group>
  );
  return (
    <>
      <Luces look={look} amb={amb} alto={alto} />
      <Foco sala="taller" p={[PEANA_POS[0], PEANA_TOP, PEANA_POS[2]]} on={0.55 * suave(t, TT.ponla + 0.4, TT.entera + 0.3) * (1 - suave(t, TT.anosDespues + 1.5, TT.anosDespues + 2.5))} />
      {/* mesa enorme bajo los decorados */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, -30]} receiveShadow>
        <planeGeometry args={[700, 700]} />
        <meshStandardMaterial color={0x221d19} roughness={0.92} />
      </mesh>
      {sala("cocina", <Fabrica t={t} />)}
      {sala("hangar", <Cafeteria t={t} />)}
      {sala("taller", <Estudio t={t} />)}
    </>
  );
};
