import React from "react";
import * as THREE from "three";
import { V3 } from "./base";
import { ASPECTO, Cara, M, Tipo } from "./personaje";
import { semillaDe, type Aspecto } from "./dibujoPersonaje";
import { materialAnimal, orientaAnimal, vestir } from "./dibujoAnimal";
import { MEDIDAS, PATAS, descanso, esqueleto, mezclaPostura, pelajeDe, pisadas, postura, type Especie, type Estado, type Pata, type Postura, type V, type Gesto } from "./animales";

/**
 * Estudio Stickman · EL PERRO Y EL GATO en escena.
 *
 * Solo salen cuando la historia va de una mascota o la necesita: nunca de adorno (`plan.py` lo dice). El esqueleto, los
 * pelajes y el paso están en `animales.ts`; el dibujo, en `dibujoAnimal.ts`. Aquí van sus movimientos y el cuerpo
 * invisible que da la sombra y que mira el revisor.
 */
export type PoseAnimal = Omit<Estado, "gesto" | "postura"> & {
  pos: V3;
  /** hacia dónde mira el cuerpo (radianes, 0 = hacia la cámara) */
  giro: number;
  cara?: Cara;
  escala?: number;
  postura?: Postura;
};

const animalDe = (tipo: Tipo) => {
  const a = (ASPECTO[tipo] as Aspecto).animal;
  if (!a) throw new Error(`«${tipo}» no es un animal: con \`animal: true\` va \`perro\` o \`gato\``);
  return a;
};
export const especieDe = (tipo: Tipo): Especie => animalDe(tipo).especie;
/** las caras que un animal no tiene dibujadas las dice con la más parecida y con las orejas */
const GESTO: Partial<Record<NonNullable<PoseAnimal["cara"]>, [Gesto, number]>> = { triste: ["normal", -0.7], enojado: ["concentrado", -0.5], asustado: ["sorpresa", -1] };
const huesosDe = (tipo: Tipo, p: PoseAnimal) => {
  const e = especieDe(tipo);
  const [gesto, orejas] = (p.cara && GESTO[p.cara]) || [p.cara as Gesto | undefined, 0];
  return esqueleto(e, { ...p, postura: p.postura ?? postura(e, "parado"), gesto, orejas: p.orejas || orejas });
};
/** el centro de la cabeza en coordenadas de la sala (para que la cámara encuadre sola) */
export const cabezaAnimalDe = (tipo: Tipo, pose: PoseAnimal): V3 => {
  const [x, y, z] = huesosDe(tipo, pose).cabeza, e = pose.escala ?? 1, c = Math.cos(pose.giro), s = Math.sin(pose.giro);
  return [pose.pos[0] + (x * c + z * s) * e, pose.pos[1] + y * e, pose.pos[2] + (-x * s + z * c) * e];
};
/** lo que ocupa al lado de una persona: la cámara se acerca en esa medida */
export const tallaDe = (tipo: Tipo, pose: PoseAnimal) => MEDIDAS[especieDe(tipo)].talla * (pose.escala ?? 1);

const GEO = { palo: new THREE.CylinderGeometry(1, 1, 1, 10), bola: new THREE.SphereGeometry(1, 12, 8), papel: new THREE.PlaneGeometry(1, 1), cabeza: new THREE.SphereGeometry(0.36, 20, 14) };
const ARRIBA = new THREE.Vector3(0, 1, 0);
const parteDe = (pieza: string) => (pieza === "cuerpo" ? "cuerpo" : pieza === "cola" ? "cola" : pieza.startsWith("del") || pieza.startsWith("tras") ? "pata" : "");

export const Animal: React.FC<{ tipo: Tipo; pose: PoseAnimal; id?: string; pelaje?: string; collar?: string | false; silueta?: boolean }> = ({ tipo, pose, id, pelaje, collar, silueta = false }) => {
  const m = M();
  const an = animalDe(tipo);
  const pelo = pelajeDe(an.especie, pelaje ?? an.pelaje);
  const cinta = collar === false ? undefined : (collar ?? an.collar);
  const e = huesosDe(tipo, pose);
  const ahora = React.useRef(e);
  ahora.current = e;
  const papel = React.useMemo(() => {
    const mat = materialAnimal();
    vestir(mat.uniforms, an.especie, pelo, cinta, (semillaDe(id ?? tipo) % 97) / 7);
    return {
      mat,
      orienta: function (this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) {
        orientaAnimal(this, cam, mat.uniforms, ahora.current, pelo, !!cinta);
        mat.uniformsNeedUpdate = true;
      },
    };
  }, [an.especie, pelo, cinta, id, tipo]);
  papel.mat.uniforms.silueta.value = silueta ? 1 : 0;
  const enElAire = Math.cos(pose.rodar ?? 0) < 0.5;
  return (
    <group position={pose.pos} rotation={[0, pose.giro, 0]} scale={pose.escala ?? 1} userData={{ actor: id ?? tipo }}>
      {/* el cuerpo invisible: da la sombra y es lo que mira el revisor */}
      {e.huesos.map((h, i) => {
        const parte = parteDe(h.pieza);
        if (!parte) return null;
        const a = new THREE.Vector3(...h.a), b = new THREE.Vector3(...h.b), d = b.clone().sub(a), l = d.length(), r = (h.ra + h.rb) / 2;
        return (
          <React.Fragment key={i}>
            <mesh geometry={GEO.palo} material={m.fantasma} position={a.clone().add(b).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(ARRIBA, d.divideScalar(l || 1))} scale={[r, l, r]} castShadow />
            <mesh geometry={GEO.bola} material={m.fantasma} position={b} scale={h.rb * 0.92} castShadow userData={{ parte }} />
          </React.Fragment>
        );
      })}
      <mesh geometry={GEO.cabeza} material={m.fantasma} position={e.cabeza} rotation={[pose.cabeza?.cabeceo ?? 0, pose.cabeza?.giro ?? 0, 0, "YXZ"]} scale={e.rCabeza / 0.36} castShadow userData={{ parte: "cabeza" }} />
      {/* las plantas: el revisor mira que las que no se levantan pisen algo */}
      {PATAS.map((p) => {
        const q = e.patas[p];
        return <group key={p} position={[q.p[0], q.p[1] - MEDIDAS[an.especie].rPata, q.p[2]]} userData={{ planta: !enElAire && q.alto < 0.02, falta: q.falta }} />;
      })}
      <mesh geometry={GEO.papel} material={papel.mat} frustumCulled={false} onBeforeRender={papel.orienta} />
    </group>
  );
};

/* ───────────── movimientos ───────────── */

const entre = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const suave = (x: number, a: number, b: number) => { const u = entre((x - a) / (b - a || 1e-6), 0, 1); return u * u * (3 - 2 * u); };

/** cómo están puestas las poses de la ficha */
export const posturaDe = (e: Especie, pose: string, cara?: Cara): Postura =>
  postura(e, pose === "sentado" ? "sentado" : pose === "acostado" ? (cara === "dormido" ? "dormido" : "echado") : "parado");

/** un punto del camino: dónde está el cuerpo y hacia dónde mira */
export type Sitio = { pos: V3; giro: number };
const lerpSitio = (a: Sitio, b: Sitio, k: number): Sitio => ({ pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, giro: a.giro + (b.giro - a.giro) * k });

/**
 * El camino de `a` a `b` entre los segundos `t0` y `t1`, con sus pasos: las patas pisan donde pisan y el cuerpo pasa por
 * encima. Girar en el sitio también se anda. Si va deprisa, trota.
 */
export const anda = (e: Especie, a: Sitio, b: Sitio, t: number, t0: number, t1: number, esc = 1, sale = postura(e, "parado"), llega = postura(e, "parado")): Pick<PoseAnimal, "pos" | "giro" | "pies" | "bote"> & { postura: Postura; andando: number } => {
  const d = MEDIDAS[e], parado = postura(e, "parado");
  const recto = Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]) / esc;
  const total = recto + Math.abs(b.giro - a.giro) * d.pieDel[2] * 0.9;
  // si sale echado o llega para sentarse, primero se levanta y al final se sienta: nunca anda agachado
  const cambia = Math.min(0.45, (t1 - t0) * 0.25);
  const m0 = t0 + (sale === parado ? 0 : cambia * 0.8), m1 = t1 - (llega === parado ? 0 : cambia);
  const u = entre((t - m0) / Math.max(0.01, m1 - m0), 0, 1);
  // arranca y frena en poco trecho, y entre medias lleva el paso
  const f = Math.min(0.3, 0.35 / Math.max(0.35, m1 - m0)), v = 1 / (1 - f);
  const k = u < f ? (v * u * u) / (2 * f) : u > 1 - f ? 1 - (v * (1 - u) ** 2) / (2 * f) : v * (u - f / 2);
  const aqui = lerpSitio(a, b, k);
  const post = t < (m0 + m1) / 2 ? mezclaPostura(sale, parado, suave(t, t0, t0 + cambia)) : mezclaPostura(parado, llega, suave(t, t1 - cambia, t1));
  if (total < 0.04) return { ...aqui, postura: mezclaPostura(sale, llega, suave(t, t0, t1)), andando: 0 };
  const trota = total / Math.max(0.01, m1 - m0) > (e === "perro" ? 1.35 : 1.0);
  const paso = pisadas(k * total, total, trota ? d.trote : d.paso, trota ? "trote" : "paso");
  const andando = Math.min(1, u * 8, (1 - u) * 8);
  const pies = Object.fromEntries(
    PATAS.map((p) => {
      const suyo = lerpSitio(a, b, paso[p].en / total), r = descanso(e, post, p);
      // de coordenadas del cuerpo cuando pisó, a la sala, y a las del cuerpo de ahora
      const c = Math.cos(suyo.giro), s = Math.sin(suyo.giro);
      const x = suyo.pos[0] + (r[0] * c + r[2] * s) * esc - aqui.pos[0], z = suyo.pos[2] + (-r[0] * s + r[2] * c) * esc - aqui.pos[2];
      const c2 = Math.cos(aqui.giro), s2 = Math.sin(aqui.giro);
      return [p, { p: [(x * c2 - z * s2) / esc, 0, (x * s2 + z * c2) / esc] as V, alto: paso[p].alto }];
    }),
  ) as Record<Pata, { p: V; alto: number }>;
  const n = Math.max(1, Math.round(total / (trota ? d.trote : d.paso)));
  const bote = andando * d.cruz * (trota ? 0.03 : 0.012) * Math.cos(((k * n) % 1) * Math.PI * 4) - andando * d.cruz * (trota ? 0.035 : 0.02);
  return { ...aqui, pies, bote, postura: post, andando };
};

/** el cambio de postura en el sitio (sentarse, echarse, levantarse) */
export const cambiaPostura = (a: Postura, b: Postura, k: number) => mezclaPostura(a, b, k);
/** panza arriba, jugando */
export const PANZA_ARRIBA = Math.PI;

/** hacia dónde gira la cabeza para mirar un punto de la sala: hasta donde le da el cuello */
export const miraA = (tipo: Tipo, pose: PoseAnimal, p: V3): { giro: number; cabeceo: number } => {
  const c = cabezaAnimalDe(tipo, { ...pose, cabeza: undefined });
  const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2];
  let g = Math.atan2(x, z) - pose.giro;
  g = Math.atan2(Math.sin(g), Math.cos(g));
  return { giro: entre(g, -1.25, 1.25), cabeceo: entre(-Math.atan2(y, Math.hypot(x, z)), -0.72, 0.6) };
};

/** lo que hace un animal vivo aunque esté quieto: respira, parpadea, mueve una oreja y la cola. `animo` sale de su cara y
 *  de si anda: el perro contento la menea; el gato la levanta al andar, y quieto solo mueve la punta */
export const vivoAnimal = (tipo: Tipo, pose: PoseAnimal, t: number, semilla = 0, andando = 0): PoseAnimal => {
  const s = semilla * 1.7, perro = especieDe(tipo) === "perro", cab = pose.cabeza ?? {};
  const cara = pose.cara ?? "normal", duerme = cara === "dormido", quieto = duerme ? 0.25 : 1;
  const parpa = (t * 0.31 + semilla * 0.21) % 1 < 0.036;
  // una oreja se sacude de vez en cuando
  const ciclo = (t * 0.23 + semilla * 0.37) % 1, tic = ciclo < 0.05 ? Math.sin((ciclo / 0.05) * Math.PI * 3) * 0.35 : 0;
  const menea = perro ? (cara === "feliz" ? 0.62 : 0.07 + 0.09 * andando) * Math.sin(t * (cara === "feliz" ? 15 : 3.4) + s) : 0.16 * Math.sin(t * 1.5 + s) + 0.05 * Math.sin(t * 3.7 + s);
  return {
    ...pose,
    aire: Math.sin(t * (duerme ? 1.5 : 2.4) + s),
    cabeza: {
      giro: (cab.giro ?? 0) + 0.05 * quieto * Math.sin(t * 0.6 + s * 2),
      cabeceo: (cab.cabeceo ?? 0) + 0.018 * quieto * Math.sin(t * 2.1 + s) + 0.03 * andando * Math.sin(t * 9),
      ladeo: (cab.ladeo ?? 0) + 0.03 * quieto * Math.sin(t * 0.8 + s),
    },
    meneo: (pose.meneo ?? 0) + menea * quieto,
    alza: pose.alza ?? (perro ? (cara === "feliz" ? 0.7 : cara === "sorpresa" ? 0.8 : 0.25 * andando) : Math.max(0.92 * andando, cara === "feliz" ? 0.85 : cara === "sorpresa" ? 0.7 : 0)),
    orejas: entre((pose.orejas ?? 0) + tic * quieto, -1, 1),
    cara: parpa && cara === "normal" ? "parpadeo" : pose.cara,
  };
};
