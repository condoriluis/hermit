import React from "react";
import * as THREE from "three";
import { V3, hash, lienzo } from "../base";
import { Cartel } from "../objetos";
import { Caja } from "./utileria";

/**
 * Catálogo · piezas comunes de los lugares (avenida, juzgado, hospital, cocina, escuela, despacho, tienda, carretera,
 * casa del vigilante). Un lugar nuevo se arma con ellas: el cuarto, los muebles, las luces y los letreros.
 *
 * Reglas que cumplen todas, y que conviene seguir en un lugar nuevo:
 *  - el suelo está en y = 0 y el cuarto mide 18 × 18 (x ±9, z de -8,6 a 8), abierto hacia +z, que es de donde mira la cámara;
 *  - nada a ras de nada: 1 cm de aire entre dos caras (el revisor avisa a menos de 4 mm: parpadearía);
 *  - como mucho dos `Luz` por lugar, sin sombra: la sombra la da el sol del ambiente. Así un lugar cuesta lo mismo que otro;
 *  - las texturas se pintan con `una()` la primera vez que se dibuja el lugar, no al abrir el proyecto;
 *  - todo texto va en un `Letrero`: así sale en el idioma de la ficha y se cambia en el Editor.
 */

/* ═════════════ pintar en un lienzo, con la tinta del estilo ═════════════ */
export const TINTA = "#231915";
export type C2 = CanvasRenderingContext2D;
/** Lo que devuelve `hacer`, hecho una sola vez y la primera vez que hace falta. */
export const una = <T,>(hacer: () => T) => {
  let v: T | undefined;
  return () => (v ??= hacer());
};
export const pinta = (w: number, h: number, dibuja: (c: C2) => void, repetir?: [number, number]) =>
  lienzo(w, h, (c) => { c.lineJoin = "round"; c.lineCap = "round"; dibuja(c); }, repetir);
/** rectángulo pintado con su contorno de tinta (`g` 0 = sin contorno) */
export const rect = (c: C2, x: number, y: number, w: number, h: number, color: string | CanvasGradient, g = 4, tinta = TINTA) => {
  c.fillStyle = color; c.fillRect(x, y, w, h);
  if (g) { c.strokeStyle = tinta; c.lineWidth = g; c.strokeRect(x, y, w, h); }
};
export const circulo = (c: C2, x: number, y: number, r: number, color: string, g = 4) => {
  c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  if (g) { c.strokeStyle = TINTA; c.lineWidth = g; c.stroke(); }
};
export const linea = (c: C2, pts: [number, number][], color = TINTA, g = 4) => {
  c.strokeStyle = color; c.lineWidth = g; c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
};
export const degradado = (c: C2, y0: number, y1: number, ...colores: string[]) => {
  const g = c.createLinearGradient(0, y0, 0, y1);
  colores.forEach((k, i) => g.addColorStop(i / Math.max(1, colores.length - 1), k));
  return g;
};
/** manchas de pincel: rompen un color plano sin que se note un patrón */
export const manchas = (c: C2, w: number, h: number, n: number, color: string, semilla = 1) => {
  for (let i = 0; i < n; i++) {
    const k = i + semilla * 97;
    c.globalAlpha = 0.04 + 0.08 * hash(k);
    c.fillStyle = color; c.beginPath();
    c.ellipse(hash(k * 2.3) * w, hash(k * 5.7) * h, 14 + hash(k * 3.1) * w * 0.1, 8 + hash(k * 4.3) * h * 0.07, hash(k) * 3, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
};

/* ═════════════ el cuarto y sus láminas ═════════════ */
/** una lámina pintada (un paisaje, un cuadro, una fachada). `luz` = se ve igual con cualquier luz (un cielo, una pantalla) */
export const Lamina: React.FC<{ p: V3; w: number; h: number; map: THREE.Texture; rot?: V3; luz?: number; niebla?: boolean; pared?: boolean; transparente?: boolean; rough?: number }> = ({ p, w, h, map, rot = [0, 0, 0], luz, niebla = false, pared = false, transparente = false, rough = 0.85 }) => (
  <mesh position={p} rotation={rot} receiveShadow={luz === undefined} userData={pared ? { pared: true } : undefined}>
    <planeGeometry args={[w, h]} />
    {luz === undefined ? (
      <meshStandardMaterial map={map} roughness={rough} transparent={transparente} />
    ) : (
      <meshBasicMaterial map={map} color={new THREE.Color(luz, luz, luz)} toneMapped={false} fog={niebla} transparent={transparente} />
    )}
  </mesh>
);
/** el cielo de un lugar al aire libre: media vuelta pintada alrededor, para que ningún ángulo vea dónde acaba */
export const Cielo: React.FC<{ r: number; h: number; y: number; map: THREE.Texture; luz?: number }> = ({ r, h, y, map, luz = 1.3 }) => (
  <mesh position={[0, y, 0]}>
    <cylinderGeometry args={[r, r, h, 48, 1, true, Math.PI / 2 - 0.35, Math.PI + 0.7]} />
    <meshBasicMaterial map={map} side={THREE.BackSide} color={new THREE.Color(luz, luz, luz)} toneMapped={false} fog={false} />
  </mesh>
);
/** suelo, pared del fondo, dos laterales y su zócalo */
export const Cuarto: React.FC<{ suelo: THREE.Texture; pared: THREE.Texture; lateral?: THREE.Texture; alto?: number; zocalo?: number; brillo?: number; techo?: number }> = ({ suelo, pared, lateral, alto = 6.6, zocalo, brillo = 0.55, techo }) => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -1]} receiveShadow>
      <planeGeometry args={[18, 18]} />
      <meshStandardMaterial map={suelo} roughness={brillo} />
    </mesh>
    <Lamina p={[0, alto / 2, -8.6]} w={18} h={alto} map={pared} pared rough={0.92} />
    <Lamina p={[-8.95, alto / 2, -1]} w={18} h={alto} map={lateral ?? pared} rot={[0, Math.PI / 2, 0]} pared rough={0.92} />
    <Lamina p={[8.95, alto / 2, -1]} w={18} h={alto} map={lateral ?? pared} rot={[0, -Math.PI / 2, 0]} pared rough={0.92} />
    {zocalo !== undefined ? <Caja p={[0, 0.13, -8.53]} s={[17.8, 0.24, 0.1]} color={zocalo} decor /> : null}
    {/* la moldura de arriba cierra la pared: en vertical se ve entera */}
    {techo !== undefined ? <Caja p={[0, alto + 0.12, -8.4]} s={[18.2, 0.26, 0.5]} color={techo} decor /> : null}
  </group>
);

/* ═════════════ piezas sueltas ═════════════ */
export const Cil: React.FC<{ p: V3; r: number; r2?: number; h: number; color: number; rot?: V3; metal?: number; rough?: number; lados?: number; solido?: string; abierto?: boolean; brilla?: number }> = ({ p, r, r2, h, color, rot = [0, 0, 0], metal = 0, rough = 0.6, lados = 18, solido, abierto = false, brilla }) => (
  <mesh position={p} rotation={rot} castShadow={brilla === undefined} receiveShadow userData={solido ? { solido } : undefined}>
    <cylinderGeometry args={[r2 ?? r, r, h, lados, 1, abierto]} />
    {brilla === undefined ? (
      <meshStandardMaterial color={color} metalness={metal} roughness={rough} side={abierto ? THREE.DoubleSide : THREE.FrontSide} />
    ) : (
      <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(brilla)} toneMapped={false} />
    )}
  </mesh>
);
export const Bola: React.FC<{ p: V3; r: number; color: number; s?: V3; brilla?: number; rough?: number }> = ({ p, r, color, s = [1, 1, 1], brilla, rough = 0.85 }) => (
  <mesh position={p} scale={s} castShadow={brilla === undefined} receiveShadow>
    <sphereGeometry args={[r, 18, 12]} />
    {brilla === undefined ? <meshStandardMaterial color={color} roughness={rough} /> : <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(brilla)} toneMapped={false} />}
  </mesh>
);
/** una luz sin sombra (dos por lugar como mucho) */
export const Luz: React.FC<{ p: V3; color?: number; fuerza?: number; dist?: number }> = ({ p, color = 0xffe2b8, fuerza = 14, dist = 14 }) => (
  <pointLight color={color} intensity={fuerza} distance={dist} decay={1.5} position={p} />
);
/** lámpara que cuelga del techo: cable, pantalla y bombilla (la luz, aparte, con `Luz`) */
export const Colgante: React.FC<{ p: V3; color?: number; r?: number; cable?: number; bombilla?: number }> = ({ p, color = 0x2f4a4a, r = 0.42, cable = 2.6, bombilla = 0xffe0a8 }) => (
  <group position={p}>
    <Cil p={[0, 0.3 + cable / 2, 0]} r={0.014} h={cable} color={0x1c1a1a} lados={6} />
    <Cil p={[0, 0.16, 0]} r={r} r2={r * 0.24} h={0.32} color={color} abierto lados={26} />
    <Bola p={[0, 0.03, 0]} r={0.1} color={bombilla} brilla={1.7} />
  </group>
);
/** mesa: tablero y cuatro patas. `p` = centro en el suelo; el tablero queda a `alto` */
export const Mesa: React.FC<{ p: V3; s: [number, number]; alto?: number; color?: number; patas?: number; nombre?: string }> = ({ p, s, alto = 0.8, color = 0xa8703f, patas = 0x7a4d2a, nombre = "mesa" }) => (
  <group position={p}>
    <Caja p={[0, alto - 0.04, 0]} s={[s[0], 0.08, s[1]]} color={color} nombre={nombre} />
    {[-1, 1].flatMap((a) => [-1, 1].map((b) => (
      <Caja key={`${a}${b}`} p={[a * (s[0] / 2 - 0.1), (alto - 0.06) / 2, b * (s[1] / 2 - 0.1)]} s={[0.09, alto - 0.06, 0.09]} color={patas} nombre={nombre} />
    )))}
  </group>
);
/** silla: `p` = centro en el suelo, mira hacia `rot` (0 = hacia +z). Uno se sienta EN ella: no es un obstáculo */
export const Silla: React.FC<{ p: V3; rot?: number; color?: number; patas?: number; alto?: number }> = ({ p, rot = 0, color = 0xb5532f, patas = 0x4c3423, alto = 0.48 }) => (
  <group position={p} rotation={[0, rot, 0]}>
    <Caja p={[0, alto, 0]} s={[0.52, 0.07, 0.5]} color={color} decor />
    <Caja p={[0, alto + 0.42, -0.24]} s={[0.5, 0.42, 0.06]} color={color} decor />
    {[-0.2, 0.2].flatMap((x) => [-0.19, 0.19].map((z) => <Caja key={`${x}${z}`} p={[x, (alto - 0.05) / 2, z]} s={[0.05, alto - 0.05, 0.05]} color={patas} decor />))}
    {[-0.2, 0.2].map((x) => <Caja key={x} p={[x, alto + 0.12, -0.245]} s={[0.05, 0.24, 0.045]} color={patas} decor />)}
  </group>
);
/** maceta con hojas grandes, dibujada con conos */
export const Planta: React.FC<{ p: V3; alto?: number; maceta?: number; hoja?: number }> = ({ p, alto = 1.5, maceta = 0xc8693f, hoja = 0x3f7d4a }) => (
  <group position={p}>
    <Cil p={[0, 0.2, 0]} r={0.2} r2={0.28} h={0.4} color={maceta} solido="maceta" />
    <Cil p={[0, 0.405, 0]} r={0.25} h={0.02} color={0x3a2a20} />
    {Array.from({ length: 11 }, (_, i) => {
      // hojas largas y finas en abanico: las de dentro, tiesas; las de fuera, caídas
      const a = i * 2.4, incl = 0.12 + (i / 11) * 0.95, h = (alto - 0.4) * (1.05 - (i / 11) * 0.3);
      return (
        <group key={i} position={[0, 0.4, 0]} rotation={[0, a, 0]}>
          <group rotation={[incl, 0, 0]}>
            <mesh position={[0, h / 2, 0]} scale={[0.3, 1, 0.09]} castShadow>
              <sphereGeometry args={[h / 2, 10, 8]} />
              <meshStandardMaterial color={new THREE.Color(hoja).offsetHSL(0, 0, (hash(i) - 0.5) * 0.12)} roughness={0.8} />
            </mesh>
          </group>
        </group>
      );
    })}
  </group>
);
/** una fila de cosas de colores sobre una balda (libros, latas, cajas): una sola malla con instancias */
export const Fila: React.FC<{ p: V3; largo: number; alto: number; fondo?: number; paso?: number; colores: number[]; semilla?: number; redonda?: boolean }> = ({ p, largo, alto, fondo = 0.22, paso = 0.11, colores, semilla = 1, redonda = false }) => {
  const n = Math.floor(largo / paso);
  const malla = React.useMemo(() => {
    const g = redonda ? new THREE.CylinderGeometry(0.5, 0.5, 1, 12) : new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75 }), n);
    const o = new THREE.Object3D(), color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const k = i + semilla * 31, h = alto * (0.78 + 0.22 * hash(k));
      o.position.set(-largo / 2 + paso * (i + 0.5), h / 2, 0);
      o.scale.set(paso * (0.76 + 0.14 * hash(k * 3)), h, fondo * (redonda ? 0.5 : 0.8 + 0.2 * hash(k * 7)));
      o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, color.set(colores[Math.floor(hash(k * 5) * colores.length)]));
    }
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }, [n, largo, alto, fondo, paso, semilla, redonda, colores.join()]);
  return <primitive object={malla} position={p} />;
};
/** ventana en la pared: el paisaje pintado, el marco y sus travesaños */
export const Ventana: React.FC<{ p: V3; w: number; h: number; vista: THREE.Texture; rot?: V3; marco?: number; luz?: number; cruz?: [number, number] }> = ({ p, w, h, vista, rot = [0, 0, 0], marco = 0xf0e8d6, luz = 1.35, cruz = [1, 1] }) => (
  <group position={p} rotation={rot}>
    <Lamina p={[0, 0, 0.02]} w={w} h={h} map={vista} luz={luz} />
    {[-1, 1].map((l) => <Caja key={l} p={[0, l * (h / 2 + 0.04), 0.07]} s={[w + 0.3, 0.13, 0.13]} color={marco} decor />)}
    {[-1, 1].map((l) => <Caja key={l} p={[l * (w / 2 + 0.06), 0, 0.075]} s={[0.12, h + 0.02, 0.1]} color={marco} decor />)}
    {Array.from({ length: cruz[0] }, (_, i) => <Caja key={i} p={[-w / 2 + (w * (i + 1)) / (cruz[0] + 1), 0, 0.055]} s={[0.07, h, 0.05]} color={marco} decor />)}
    {Array.from({ length: cruz[1] }, (_, i) => <Caja key={i} p={[0, -h / 2 + (h * (i + 1)) / (cruz[1] + 1), 0.06]} s={[w + 0.05, 0.07, 0.05]} color={marco} decor />)}
  </group>
);
/** la mancha de luz que deja una lámpara o un faro en el suelo (pintada: no cuesta una luz con sombra) */
const mancha = una(() => pinta(256, 256, (c) => {
  const g = c.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(0.45, "rgba(255,255,255,0.4)"); g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g; c.fillRect(0, 0, 256, 256);
}));
export const Charco: React.FC<{ p: V3; w: number; h: number; color: number; fuerza?: number; rot?: number }> = ({ p, w, h, color, fuerza = 0.8, rot = 0 }) => (
  <mesh position={p} rotation={[-Math.PI / 2, 0, rot]} layers={1}>
    <planeGeometry args={[w, h]} />
    <meshBasicMaterial map={mancha()} color={new THREE.Color(color).multiplyScalar(fuerza)} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} fog={false} />
  </mesh>
);

/* ═════════════ letreros: en el idioma de la ficha y editables en el Editor ═════════════ */
/** el lugar que se está dibujando (lo pone el motor alrededor de cada uno) */
export const LUGAR_DE = React.createContext("");
/** los textos de los letreros, ya resueltos por lugar (los pone el motor): `null` = ahora no se ve */
export const LetrerosContexto = React.createContext<Record<string, string | null>>({});
/** El letrero `id` del lugar (`DATOS` de lugares.ts dice cuáles hay y su texto de siempre). */
export const Letrero: React.FC<{ id: string; p: V3; rot?: V3; w: number; h: number; color?: string; fondo?: string | null; borde?: string; tam?: number; luz?: boolean; brillo?: number; fuente?: string }> = ({ id, p, rot, w, h, color, fondo, borde, tam, luz, brillo, fuente }) => {
  const lugar = React.useContext(LUGAR_DE);
  const texto = React.useContext(LetrerosContexto)[`${lugar}.${id}`];
  if (texto === null || texto === undefined || !texto.trim()) return null;
  return <Cartel pos={p} rot={rot} ancho={w} alto={h} lineas={texto.split("\n").map((l) => l.trim()).filter(Boolean)} color={color} fondo={fondo} borde={borde} tam={tam} luz={luz} brillo={brillo} fuente={fuente} />;
};
