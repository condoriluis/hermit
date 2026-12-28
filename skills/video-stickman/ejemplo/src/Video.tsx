import React from "react";
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ARCHIVO_BLACK, loadVdltFonts } from "./fonts/vdlt";
import { FPS, H, W, clamp, suave } from "./base";
import { Entorno, Mundo, TT, camara } from "./mundo";
import { Revisor } from "./revisor";
import { crearDibujo } from "./dibujo";
import { PALABRAS } from "./palabras";

/**
 * Short: «El logo de un pintor» — la historia del Chupachups y Dalí (~38,6 s, 1080x1920).
 * Render: npx remotion render src/index.ts Video out/video.mp4 --gl=angle
 */
export const DUR = Math.round(TT.FIN * FPS);
const LIMA = "#C6F94D";

const CamRig: React.FC<{ pos: THREE.Vector3; look: THREE.Vector3; fov: number }> = ({ pos, look, fov }) => {
  const { camera } = useThree();
  const pc = camera as THREE.PerspectiveCamera;
  pc.fov = fov;
  pc.near = pos.y > 25 ? 2 : 0.25;
  pc.far = pos.y > 25 ? 700 : 120;
  pc.position.copy(pos);
  pc.lookAt(look);
  pc.updateProjectionMatrix();
  return null;
};

export const Efectos: React.FC<{ t: number; mira: THREE.Vector3 }> = ({ t, mira }) => {
  const { gl, scene, camera, size } = useThree();
  const { composer, dibujo } = React.useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, target);
    c.addPass(new RenderPass(scene, camera));
    // (sin oclusión ambiental: los personajes son dibujos planos y les haría manchas alrededor)
    // look dibujado (dibujo.ts): trazo de tinta, fondo desenfocado y color de cuento
    const d = crearDibujo(gl, scene, camera, size.width, size.height);
    c.addPass(d.pintura);
    c.addPass(d.trazo);
    c.addPass(d.foco);
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.22, 0.35, 1.25));
    c.addPass(new OutputPass());
    c.addPass(d.color);
    c.setSize(size.width, size.height);
    return { composer: c, dibujo: d };
  }, [gl, scene, camera, size.width, size.height]);
  useFrame(() => {
    dibujo.antes(t, camera.position.distanceTo(mira));
    composer.render();
  }, 1);
  return null;
};

const Escena: React.FC<{ t: number; revisar: boolean; subtitulos: boolean }> = ({ t, revisar, subtitulos }) => {
  const { pos, look, fov, plano, llegando, foco } = camara(t);
  const sujeto = "libre" in plano ? undefined : plano.sujeto;
  return (
    <>
      <Entorno />
      <CamRig pos={pos} look={look} fov={fov} />
      <Mundo t={t} pos={pos} look={look} />
      {/* al revisar también se pintan los efectos: así el revisor ve la imagen de verdad */}
      <Efectos t={t} mira={foco?.p ?? look} />
      {revisar ? <Revisor t={t} sujeto={sujeto} tipo={"libre" in plano ? "mapa" : plano.tipo} subtitulos={subtitulos} llegando={llegando} foco={foco} efectos /> : null}
    </>
  );
};

/* ───────────── subtítulos: grupos cortos, la palabra que suena en lima ───────────── */
type Grupo = { palabras: [string, number, number][]; a: number; b: number };
const GRUPOS: Grupo[] = (() => {
  const out: Grupo[] = [];
  let cur: [string, number, number][] = [];
  PALABRAS.forEach((w, i) => {
    cur.push(w);
    const corta = /[.,:…]$/.test(w[0]) || cur.length >= 3;
    const siguiente = PALABRAS[i + 1];
    if (corta || !siguiente) {
      out.push({ palabras: cur, a: cur[0][1], b: siguiente ? siguiente[1] : cur[cur.length - 1][2] + 0.5 });
      cur = [];
    }
  });
  return out;
})();
const Subtitulos: React.FC<{ t: number }> = ({ t }) => {
  const g = GRUPOS.find((x) => t >= x.a - 0.05 && t < x.b);
  if (!g) return null;
  const k = clamp((t - g.a + 0.05) / 0.12);
  return (
    <div style={{ position: "absolute", top: 1190, left: 70, width: W - 140, display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "0 22px", transform: `scale(${0.9 + 0.1 * k})`, opacity: k }}>
      {g.palabras.map(([p, a], i) => {
        const activa = t >= a - 0.03;
        const idx = g.palabras.findIndex((w) => t >= w[1] - 0.03 && (g.palabras[g.palabras.indexOf(w) + 1]?.[1] ?? 99) > t);
        return (
          <span key={i} style={{
            fontFamily: ARCHIVO_BLACK, fontSize: 84, lineHeight: 1.08, textTransform: "uppercase", color: activa ? (i === idx ? LIMA : "#ffffff") : "rgba(255,255,255,0.55)",
            textShadow: "0 0 3px #000, 0 5px 0 #111, 4px 4px 0 #111, -4px 4px 0 #111, 4px -3px 0 #111, -4px -3px 0 #111, 0 10px 24px rgba(0,0,0,0.55)",
          }}>
            {p.replace(/[.,]$/, "")}
          </span>
        );
      })}
    </div>
  );
};

/* ───────────── capas 2D: destello, viñeta y grano ───────────── */
const Destello: React.FC<{ t: number }> = ({ t }) => {
  const f = (a: number, fuerza: number, d = 0.5) => (t > a && t < a + d ? fuerza * (1 - (t - a) / d) : 0);
  const o = f(TT.chupachups, 0.4) + f(TT.dali - 0.05, 0.55) + f(TT.entera + 0.1, 0.4) + f(TT.igual, 0.2, 0.3);
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: "#fffbe8", opacity: o, mixBlendMode: "screen" }} />;
};

/* ───────────── sonido: uno por movimiento (banco nivelado, CC0) ───────────── */
type Ev = [number, string, number];
const SONIDOS: Ev[] = (() => {
  const e: Ev[] = [
    [0.0, "whoosh2", 0.35], [0.4, "sub", 0.22],
    [TT.logo - 0.05, "pop", 0.3], [TT.anios + 0.1, "pagina", 0.28],
    [TT.chupachups - 0.15, "pop", 0.35], [TT.chupachups + 0.05, "logro", 0.28],
    [TT.palo - 0.1, "click", 0.3], [TT.ninos + 0.1, "mini", 0.25],
    [TT.pero + 0.1, "sub", 0.3], [TT.envoltorio + 0.3, "click", 0.35], [TT.convencera + 0.3, "mini", 0.22],
    [17.3, "whoosh2", 0.35], [TT.otroCafe - 0.1, "click", 0.3], [TT.otroCafe + 0.5, "burbuja", 0.28],
    [TT.dali - 0.05, "campana", 0.32], [TT.dali + 0.1, "sub", 0.3],
    [22.9, "whoosh2", 0.35], [TT.margarita - 0.1, "pop", 0.35], [TT.margarita + 0.3, "papel", 0.3],
    [TT.idea + 0.3, "cristal", 0.3], [TT.ponla - 0.05, "tick", 0.3],
    [26.95, "whoosh", 0.28], [TT.entera - 0.15, "golpe", 0.42], [TT.entera + 0.1, "logro", 0.38], [TT.entera + 0.15, "campana", 0.2],
    [TT.anosDespues + 0.1, "sub", 0.3], [TT.sigue + 0.1, "mini", 0.25],
    [33.5, "whoosh2", 0.35], [TT.nacio + 0.2, "sale", 0.3], [36.9, "tick", 0.3],
  ];
  return e;
})();

export const Video: React.FC<{ limpio?: boolean; revisar?: boolean }> = ({ limpio = false, revisar = false }) => {
  const [handle] = React.useState(() => delayRender("fuentes VDLT + mundo stickman"));
  const [ok, setOk] = React.useState(false);
  React.useEffect(() => {
    loadVdltFonts().then(() => document.fonts.ready).then(() => setOk(true)).catch(() => setOk(true));
  }, []);
  React.useEffect(() => { if (ok) continueRender(handle); }, [ok, handle]);
  const f = useCurrentFrame();
  const t = f / FPS;
  // barrido: desenfoque según la velocidad de la cámara
  const v = camara(t).pos.distanceTo(camara(t - 1 / FPS).pos) * FPS;
  const blur = v > 60 ? 0 : clamp((v - 9) * 0.22, 0, 7);
  return (
    <AbsoluteFill style={{ background: "#111" }}>
      {/* el barrido va en el `filter` del lienzo, con el alfa otra vez a 1: en los bordes baja al mezclarse con lo que hay fuera
          y dejaría ver el fondo oscuro. Una capa con `backdrop-filter` refleja la imagen con el cuadro reducido (la previa) */}
      <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter></svg>
      <AbsoluteFill style={{ filter: `contrast(1.06) saturate(1.1)${blur > 0.2 ? ` blur(${blur.toFixed(1)}px) url(#opaco)` : ""}` }}>
        {/* el lienzo entra ya con su escena: si llega después, el primer cuadro de cada pestaña del render sale negro */}
        {ok ? (
          <ThreeCanvas width={W} height={H} shadows gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.25, far: 120, position: [0, 5, 10] }}>
            <Escena t={t} revisar={revisar} subtitulos={!limpio} />
          </ThreeCanvas>
        ) : null}
      </AbsoluteFill>
      <Destello t={t} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(10,6,2,0.55) 100%)" }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("grano.png")})`, backgroundSize: "256px 256px", backgroundPosition: `${(f * 1.7) % 256}px ${(f * 1.1) % 256}px`, mixBlendMode: "soft-light", opacity: 0.07 }} />
      {limpio ? null : <Subtitulos t={t} />}
      <Audio src={staticFile("voz.wav")} />
      {/* música propia y efectos reales CC0 (tools/sonidos.py): sin reclamaciones de Content ID */}
      <Audio src={staticFile("stickman/sonidos/musica.wav")} volume={0.16} />
      {SONIDOS.map(([a, tipo, vol], i) => (
        <Sequence key={i} from={Math.max(0, Math.round(a * FPS))} durationInFrames={60} layout="none">
          <Audio src={staticFile(`stickman/sonidos/${variante(tipo, i)}.wav`)} volume={vol} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
void suave;

/** los whoosh se turnan entre cuatro grabaciones: nunca suena el mismo en cada cambio de plano */
const WHOOSH = ["whoosh", "whoosh2", "whoosh3", "whoosh4"];
const variante = (tipo: string, i: number) =>
  tipo.startsWith("whoosh") ? WHOOSH[SONIDOS.slice(0, i).filter(([, t]) => t.startsWith("whoosh")).length % WHOOSH.length] : tipo;
