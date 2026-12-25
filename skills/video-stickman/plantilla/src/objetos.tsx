import React from "react";
import * as THREE from "three";
import { V3, hash, lienzo, v3 } from "./base";
import { Palo } from "./personaje";
import { ARCHIVO_BLACK } from "./fonts/vdlt";
import { FIJAS } from "./idioma";

/**
 * Estudio Stickman · objetos del mundo (un objeto por sustantivo).
 * Materiales realistas (metal, madera, cristal) para que el contraste con el personaje de dibujo se vea.
 */

/* ───────────── materiales ───────────── */
let mats: ReturnType<typeof crear> | null = null;
const crear = () => ({
  madera: new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.6 }),
  maderaOscura: new THREE.MeshStandardMaterial({ color: 0x6e4a2c, roughness: 0.7 }),
  algodon: new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.95 }),
  algodonMojado: new THREE.MeshStandardMaterial({ color: 0xcfc8ba, roughness: 0.5 }),
  zinc: new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.85, roughness: 0.32 }),
  plata: new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 1, roughness: 0.22 }),
  plataOscura: new THREE.MeshStandardMaterial({ color: 0x8c939b, metalness: 1, roughness: 0.35 }),
  amarillo: new THREE.MeshStandardMaterial({ color: 0xf2b521, roughness: 0.45 }),
  goma: new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.8 }),
  agua: new THREE.MeshPhysicalMaterial({ color: 0x5aa7c9, roughness: 0.05, metalness: 0, transmission: 0.4, thickness: 0.2, clearcoat: 1 }),
  cristal: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transmission: 1, thickness: 0.08, ior: 1.45, transparent: true, clearcoat: 1 }),
  liquido: new THREE.MeshStandardMaterial({ color: 0x2fc7b5, roughness: 0.2, emissive: 0x0c5a52, emissiveIntensity: 0.4 }),
  blanco: new THREE.MeshStandardMaterial({ color: 0xf4f6f6, roughness: 0.4 }),
  marmol: new THREE.MeshStandardMaterial({ color: 0xeeeae4, roughness: 0.25 }),
  negro: new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 }),
  cristalAvion: new THREE.MeshStandardMaterial({ color: 0x1a2733, metalness: 0.6, roughness: 0.1 }),
  luzCalida: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(2.2) }),
  luzFria: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8f4ff).multiplyScalar(2) }),
});
export const MO = () => (mats ??= crear());

/* ───────────── fregona ───────────── */
const TIRAS = Array.from({ length: 34 }, (_, i) => ({ ang: (i / 34) * Math.PI * 2 + hash(i) * 0.3, abre: 0.55 + hash(i * 3.1) * 0.5, largo: 0.3 + hash(i * 7.7) * 0.08 }));
const GEO_TIRA = new THREE.CylinderGeometry(0.014, 0.011, 1, 6);

/**
 * Fregona: `cabeza` = punto donde se atan las tiras; `mango` = punta del palo.
 * Las tiras salen de la cabeza en la dirección contraria al palo, se abren y se aplastan contra el suelo.
 * `tiras` (0-1) y `palo` (0-1) dejan montarla pieza a pieza. `meneo` = cuánto se agitan.
 */
export const Fregona: React.FC<{ cabeza: V3; mango: V3; tiras?: number; palo?: number; meneo?: number; t?: number; mojada?: boolean; brilloPalo?: number; brilloTiras?: number; suelo?: number }> = ({
  cabeza, mango, tiras = 1, palo = 1, meneo = 0, t = 0, mojada = false, brilloPalo = 0, brilloTiras = 0, suelo = 0,
}) => {
  const m = MO();
  const c = v3(cabeza);
  const g = v3(mango);
  const eje = c.clone().sub(g).normalize(); // del palo hacia las tiras
  const perp1 = new THREE.Vector3().crossVectors(eje, Math.abs(eje.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const perp2 = new THREE.Vector3().crossVectors(eje, perp1).normalize();
  const matTira = brilloTiras > 0 ? new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.9, emissive: 0xc6f94d, emissiveIntensity: brilloTiras * 0.6 }) : mojada ? m.algodonMojado : m.algodon;
  const glowP = brilloPalo > 0 ? new THREE.MeshStandardMaterial({ color: 0xb98a55, roughness: 0.6, emissive: 0xc6f94d, emissiveIntensity: brilloPalo * 0.9 }) : m.madera;
  return (
    <group userData={{ objeto: "fregona" }}>
      {palo > 0 ? (
        <>
          <Palo a={c.clone().add(g.clone().sub(c).multiplyScalar(0.03))} b={c.clone().lerp(g, palo)} r={0.85} mat={glowP} />
          <mesh position={c.clone().add(g.clone().sub(c).normalize().multiplyScalar(0.04))} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), eje)} material={m.plataOscura} castShadow>
            <cylinderGeometry args={[0.045, 0.055, 0.09, 16]} />
          </mesh>
        </>
      ) : null}
      {tiras > 0
        ? TIRAS.map((ti, i) => {
            const w = meneo * Math.sin(t * 9 + i) * 0.08;
            const dir = eje.clone().add(perp1.clone().multiplyScalar(Math.cos(ti.ang) * (ti.abre + w))).add(perp2.clone().multiplyScalar(Math.sin(ti.ang) * (ti.abre + w))).normalize();
            const fin = c.clone().add(dir.multiplyScalar(ti.largo * tiras));
            if (fin.y < suelo + 0.012) {
              // se aplasta contra el suelo y se abre
              fin.y = suelo + 0.012;
              const horiz = fin.clone().sub(c).setY(0);
              if (horiz.lengthSq() > 1e-6) fin.add(horiz.normalize().multiplyScalar(0.06));
            }
            return <TiraFina key={i} a={c} b={fin} mat={matTira} />;
          })
        : null}
    </group>
  );
};
/** tira de algodón fina entre dos puntos */
export const TiraFina: React.FC<{ a: THREE.Vector3; b: THREE.Vector3; mat: THREE.Material }> = ({ a, b, mat }) => {
  const d = b.clone().sub(a);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return <mesh geometry={GEO_TIRA} material={mat} position={a.clone().add(b).multiplyScalar(0.5)} quaternion={q} scale={[1, d.length(), 1]} castShadow />;
};

/* ───────────── cubo ───────────── */
/** Cubo de fregar. `tipo`: rodillos (el de la base americana), escurridor (el de Jalón), simple (el de zinc de la cocina). */
export const Cubo: React.FC<{ pos: V3; tipo: "rodillos" | "escurridor" | "simple"; giro?: number; rot?: number; escala?: number; agua?: number }> = ({ pos, tipo, giro = 0, rot = 0, escala = 1, agua = 0.75 }) => {
  const m = MO();
  const cuerpo = tipo === "rodillos" ? m.amarillo : m.zinc;
  const H = 0.46;
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={escala} userData={{ solido: "cubo" }}>
      <mesh position={[0, H / 2 + 0.04, 0]} material={cuerpo} castShadow receiveShadow>
        <cylinderGeometry args={[0.34, 0.27, H, 40, 1, true]} />
      </mesh>
      <mesh position={[0, H / 2 + 0.04, 0]} material={cuerpo}>
        <cylinderGeometry args={[0.335, 0.265, H, 40, 1, true]} />
        <meshStandardMaterial color={tipo === "rodillos" ? 0xc99312 : 0x8f959b} side={THREE.BackSide} roughness={0.5} metalness={tipo === "rodillos" ? 0 : 0.7} />
      </mesh>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} material={cuerpo}>
        <circleGeometry args={[0.27, 32]} />
      </mesh>
      <mesh position={[0, H + 0.04, 0]} rotation={[Math.PI / 2, 0, 0]} material={tipo === "rodillos" ? m.amarillo : m.plata}>
        <torusGeometry args={[0.34, 0.018, 8, 40]} />
      </mesh>
      {/* agua */}
      <mesh position={[0, 0.04 + H * agua, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.agua}>
        <circleGeometry args={[0.27 + 0.07 * agua, 36]} />
      </mesh>
      {/* asa */}
      <mesh position={[0, H + 0.04, 0]} rotation={[0, 0, 0]} material={m.plataOscura}>
        <torusGeometry args={[0.34, 0.01, 6, 30, Math.PI]} />
      </mesh>
      {/* ruedas */}
      {tipo === "rodillos"
        ? [0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[Math.cos(i * 1.57 + 0.78) * 0.27, 0.035, Math.sin(i * 1.57 + 0.78) * 0.27]} rotation={[0, 0, Math.PI / 2]} material={m.goma} castShadow>
              <cylinderGeometry args={[0.035, 0.035, 0.03, 12]} />
            </mesh>
          ))
        : null}
      {tipo === "rodillos" ? (
        <group position={[0, H + 0.16, 0]}>
          {/* marco del escurridor de rodillos */}
          {[-1, 1].map((l) => (
            <mesh key={l} position={[l * 0.3, -0.05, 0]} material={m.plataOscura} castShadow>
              <boxGeometry args={[0.03, 0.26, 0.26]} />
            </mesh>
          ))}
          {[-1, 1].map((l) => (
            <group key={l} position={[0, 0, l * 0.065]} rotation={[giro * l, 0, 0]}>
              <mesh rotation={[0, 0, Math.PI / 2]} material={m.goma} castShadow>
                <cylinderGeometry args={[0.06, 0.06, 0.56, 20]} />
              </mesh>
              {/* rayas para que se vea girar */}
              {[0, 1, 2, 3].map((k) => (
                <mesh key={k} position={[0, Math.cos(k * 1.57) * 0.061, Math.sin(k * 1.57) * 0.061]} rotation={[k * 1.57, 0, 0]} material={m.amarillo}>
                  <boxGeometry args={[0.56, 0.008, 0.02]} />
                </mesh>
              ))}
            </group>
          ))}
          <Palo a={new THREE.Vector3(0.3, 0.02, 0.1)} b={new THREE.Vector3(0.42, 0.55, 0.28)} r={0.8} mat={m.plataOscura} />
        </group>
      ) : null}
      {tipo === "escurridor" ? (
        <mesh position={[0.12, H + 0.0, 0]} rotation={[0, 0, 0]} material={m.plata} castShadow>
          <cylinderGeometry args={[0.2, 0.08, 0.22, 24, 1, true]} />
        </mesh>
      ) : null}
    </group>
  );
};

/* ───────────── avión ───────────── */
export const Avion: React.FC<{ pos: V3; t: number }> = ({ pos, t }) => {
  const m = MO();
  const helice = (p: V3) => (
    <group position={p} rotation={[0, 0, 0]}>
      <mesh rotation={[0, 0, Math.PI / 2]} material={m.plataOscura} castShadow>
        <cylinderGeometry args={[0.32, 0.42, 1.1, 20]} />
      </mesh>
      <group position={[0.6, 0, 0]} rotation={[t * 2.2, 0, 0]}>
        {[0, 1, 2].map((k) => (
          <mesh key={k} rotation={[(k * Math.PI * 2) / 3, 0, 0]} position={[0, 0, 0]} material={m.negro} castShadow>
            <boxGeometry args={[0.05, 1.5, 0.14]} />
          </mesh>
        ))}
        <mesh rotation={[0, 0, -Math.PI / 2]} material={m.plata}>
          <coneGeometry args={[0.16, 0.3, 16]} />
        </mesh>
      </group>
    </group>
  );
  return (
    <group position={pos} userData={{ solido: "avión" }}>
      {/* fuselaje, morro hacia +x */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 2.1, 0]} material={m.plata} castShadow receiveShadow>
        <capsuleGeometry args={[0.85, 8.5, 12, 32]} />
      </mesh>
      {/* cabina */}
      <mesh position={[4.55, 2.45, 0]} rotation={[0, 0, -0.35]} material={m.cristalAvion}>
        <boxGeometry args={[0.7, 0.32, 1.3]} />
      </mesh>
      {/* ventanillas */}
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[-3 + i * 0.75, 2.35, 0.84]} material={m.cristalAvion}>
          <boxGeometry args={[0.32, 0.26, 0.04]} />
        </mesh>
      ))}
      {/* alas (hacia la cámara y hacia el fondo) */}
      <mesh position={[0.6, 1.75, 0]} material={m.plata} castShadow receiveShadow>
        <boxGeometry args={[2.1, 0.14, 9]} />
      </mesh>
      {helice([1.2, 1.75, 2.3])}
      {helice([1.2, 1.75, -2.3])}
      {/* cola */}
      <mesh position={[-5.1, 3.2, 0]} rotation={[0, 0, 0.35]} material={m.plata} castShadow>
        <boxGeometry args={[1.6, 2.2, 0.12]} />
      </mesh>
      <mesh position={[-5.0, 2.3, 0]} material={m.plata} castShadow>
        <boxGeometry args={[1.3, 0.1, 4.2]} />
      </mesh>
      {/* número pintado */}
      <Cartel pos={[-1.2, 2.25, 0.87]} ancho={1.6} alto={0.6} lineas={["52"]} color="#20262c" fondo={null} tam={180} />
      {/* tren de aterrizaje */}
      {[[1.2, 2.3], [1.2, -2.3], [-4.6, 0]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <Palo a={new THREE.Vector3(0, 0.35, 0)} b={new THREE.Vector3(0, 1.5, 0)} r={1.6} mat={m.plataOscura} />
          <mesh position={[0, 0.33, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.goma} castShadow>
            <torusGeometry args={[0.22, 0.11, 10, 24]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/* ───────────── carteles (siempre DENTRO del mundo) ───────────── */
const texturas = new Map<string, THREE.Texture>();
/** Cartel con texto pintado. `fondo` null = pintado directo sobre la pared. */
export const Cartel: React.FC<{
  pos: V3; rot?: V3; ancho: number; alto: number; lineas: string[]; color?: string; fondo?: string | null; borde?: string; tam?: number; brillo?: number; luz?: boolean; fuente?: string;
}> = ({ pos, rot = [0, 0, 0], ancho, alto, lineas, color = "#f4f1e8", fondo = "#2a2622", borde, tam = 120, brillo = 0, luz = false, fuente }) => {
  const key = JSON.stringify([ancho, alto, lineas, color, fondo, borde, tam, fuente]);
  let tx = texturas.get(key);
  if (!tx) {
    const px = 256;
    tx = lienzo(Math.round(ancho * px), Math.round(alto * px), (c) => {
      const w = c.canvas.width, h = c.canvas.height;
      c.clearRect(0, 0, w, h);
      if (fondo) {
        c.fillStyle = fondo;
        c.beginPath();
        c.roundRect(0, 0, w, h, h * 0.08);
        c.fill();
      }
      if (borde) {
        c.strokeStyle = borde;
        c.lineWidth = h * 0.05;
        c.beginPath();
        c.roundRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12, h * 0.05);
        c.stroke();
      }
      c.fillStyle = color;
      c.textAlign = "center";
      c.textBaseline = "middle";
      const n = lineas.length;
      lineas.forEach((l, i) => {
        const size = i === 0 ? tam : tam * 0.5;
        c.font = `${size}px ${fuente ?? ARCHIVO_BLACK}`;
        // que nunca se salga
        const max = w * 0.88;
        const mw = c.measureText(l).width;
        if (mw > max) c.font = `${(size * max) / mw}px ${fuente ?? ARCHIVO_BLACK}`;
        const y = n === 1 ? h / 2 : h * (0.38 + (i * 0.36) / Math.max(1, n - 1));
        c.fillText(l, w / 2, y);
      });
      // desgaste de pintura
      if (!fondo) {
        c.globalCompositeOperation = "destination-out";
        for (let i = 0; i < 260; i++) {
          c.globalAlpha = 0.25 * hash(i * 1.3);
          c.beginPath();
          c.arc(hash(i * 2.1) * w, hash(i * 4.7) * h, 2 + hash(i) * 9, 0, Math.PI * 2);
          c.fill();
        }
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
      }
    });
    texturas.set(key, tx);
  }
  return (
    <mesh position={pos} rotation={rot} receiveShadow={!luz}>
      <planeGeometry args={[ancho, alto]} />
      {luz ? (
        <meshBasicMaterial map={tx} transparent color={new THREE.Color(1, 1, 1).multiplyScalar(1 + brillo)} toneMapped={false} />
      ) : (
        <meshStandardMaterial map={tx} transparent roughness={0.85} emissive={0xffffff} emissiveMap={tx} emissiveIntensity={0.08 + brillo * 0.9} polygonOffset polygonOffsetFactor={-1} />
      )}
    </mesh>
  );
};

/* ───────────── jeringuilla ───────────── */
export const Jeringuilla: React.FC<{ pos: V3; escala?: number; rot?: V3 }> = ({ pos, escala = 1, rot = [0, 0, 0] }) => {
  const m = MO();
  return (
    <group position={pos} scale={escala} rotation={rot} userData={{ objeto: "jeringuilla" }}>
      <mesh material={m.cristal} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 0.9, 32, 1, true]} />
      </mesh>
      <mesh position={[0, -0.12, 0]} material={m.liquido}>
        <cylinderGeometry args={[0.115, 0.115, 0.62, 28]} />
      </mesh>
      {/* marcas */}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} position={[0, -0.35 + i * 0.1, 0.131]} material={m.negro}>
          <boxGeometry args={[i % 2 ? 0.05 : 0.09, 0.008, 0.002]} />
        </mesh>
      ))}
      {/* émbolo */}
      <mesh position={[0, 0.5, 0]} material={m.blanco} castShadow>
        <cylinderGeometry args={[0.03, 0.03, 0.5, 12]} />
      </mesh>
      <mesh position={[0, 0.76, 0]} material={m.blanco} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 0.03, 28]} />
      </mesh>
      <mesh position={[0, 0.2, 0]} material={m.goma}>
        <cylinderGeometry args={[0.118, 0.118, 0.05, 28]} />
      </mesh>
      {/* aletas */}
      <mesh position={[0, 0.45, 0]} material={m.blanco} castShadow>
        <boxGeometry args={[0.5, 0.025, 0.14]} />
      </mesh>
      {/* aguja */}
      <mesh position={[0, -0.5, 0]} material={m.blanco}>
        <cylinderGeometry args={[0.04, 0.06, 0.1, 16]} />
      </mesh>
      <mesh position={[0, -0.75, 0]} material={m.plata}>
        <cylinderGeometry args={[0.006, 0.006, 0.42, 8]} />
      </mesh>
    </group>
  );
};

/* ───────────── peana ───────────── */
export const Peana: React.FC<{ pos: V3; alto?: number; sube?: number }> = ({ pos, alto = 0.9, sube = 1 }) => {
  const m = MO();
  const h = alto * sube;
  if (h < 0.01) return null;
  return (
    <group position={pos} userData={{ solido: "peana" }}>
      <mesh position={[0, h / 2, 0]} material={m.marmol} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.48, h, 40]} />
      </mesh>
      <mesh position={[0, h + 0.02, 0]} material={m.marmol} castShadow receiveShadow>
        <cylinderGeometry args={[0.5, 0.46, 0.05, 40]} />
      </mesh>
      <mesh position={[0, h + 0.046, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.44, 0.47, 48]} />
        <meshBasicMaterial color={new THREE.Color(0xc6f94d).multiplyScalar(2)} toneMapped={false} />
      </mesh>
    </group>
  );
};

/* ───────────── flexo ───────────── */
export const Flexo: React.FC<{ pos: V3; encendido: number }> = ({ pos, encendido }) => {
  const m = MO();
  const base = new THREE.Vector3(0, 0.03, 0);
  const codo = new THREE.Vector3(0.05, 0.55, -0.12);
  const cab = new THREE.Vector3(0.38, 0.72, 0.05);
  const luz = React.useMemo(() => {
    const l = new THREE.SpotLight(0xffc98a, 0, 6, 0.75, 0.55, 1.4);
    l.castShadow = true;
    l.shadow.mapSize.set(1024, 1024);
    l.shadow.bias = -0.0005;
    return l;
  }, []);
  luz.intensity = 40 * encendido;
  luz.position.copy(cab);
  luz.target.position.set(0.55, -0.1, 0.25);
  return (
    <group position={pos}>
      <mesh position={[0, 0.015, 0]} material={m.negro} castShadow>
        <cylinderGeometry args={[0.16, 0.18, 0.03, 24]} />
      </mesh>
      <Palo a={base} b={codo} r={0.8} mat={m.negro} />
      <Palo a={codo} b={cab} r={0.8} mat={m.negro} />
      <group position={cab} rotation={[0, 0, -2.4]}>
        <mesh material={m.negro} castShadow>
          <coneGeometry args={[0.16, 0.22, 24, 1, true]} />
        </mesh>
        <mesh position={[0, -0.06, 0]} material={encendido > 0.5 ? m.luzCalida : m.blanco}>
          <sphereGeometry args={[0.06, 16, 10]} />
        </mesh>
      </group>
      <primitive object={luz} />
      <primitive object={luz.target} />
    </group>
  );
};

/* ───────────── papel (patente) ───────────── */
export const Patente: React.FC<{ pos: V3; rot?: V3; escala?: number; sello?: number }> = ({ pos, rot = [0, 0, 0], escala = 1, sello = 0 }) => (
  <group position={pos} rotation={rot} scale={escala}>
    <Cartel pos={[0, 0, 0]} ancho={0.42} alto={0.56} lineas={FIJAS.patente} color="#2b2b2b" fondo="#f7f2e4" tam={70} />
    {sello > 0 ? (
      <mesh position={[0.08, -0.14, 0.003]} rotation={[0, 0, -0.3]} scale={0.6 + 0.4 * sello}>
        <ringGeometry args={[0.05, 0.07, 32]} />
        <meshBasicMaterial color={0xc0392b} transparent opacity={0.85 * sello} />
      </mesh>
    ) : null}
  </group>
);
