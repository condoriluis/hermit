import React from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { SALAS, V3, ROT_SALA, suave } from "./base";
import { Pose, Stickman, Tipo, cabezaDe, caderaDe, vivo, acostado, acostadoLado, acostadoFetal, sentado, agachado, deRodillas, andar } from "./personaje";
import { PANZA_ARRIBA, PoseAnimal, Animal, anda, cabezaAnimalDe, especieDe, miraA, posturaDe, tallaDe, vivoAnimal } from "./animal";
import { MEDIDAS } from "./animales";
import { InfoSujeto, Sujetos } from "./camara";
import { ActorFicha, Clave, Ficha, ObjetoFicha, PoseHumano } from "./ficha";
import { Dormitorio, DestelloResuelto } from "./catalogo/dormitorio";
import { Oficina } from "./catalogo/oficina";
import { Barraca } from "./catalogo/barraca";
import { Almacen } from "./catalogo/almacen";
import { CasaVigilante } from "./catalogo/casaVigilante";
import { Costa } from "./catalogo/costa";
import { Avenida } from "./catalogo/avenida";
import { Juzgado } from "./catalogo/juzgado";
import { Hospital } from "./catalogo/hospital";
import { Cocina } from "./catalogo/cocina";
import { Escuela } from "./catalogo/escuela";
import { Despacho } from "./catalogo/despacho";
import { Tienda } from "./catalogo/tienda";
import { Carretera } from "./catalogo/carretera";
import { DATOS } from "./catalogo/lugares";
import { Cosa, manosDe, miraDe, seVe, sitioDe } from "./catalogo/cosas";
import { LUGAR_DE, LetrerosContexto } from "./catalogo/piezas";

/**
 * MOTOR · convierte la ficha en escena.
 * La ficha declara QUÉ pasa y CUÁNDO; aquí se traduce a las piezas del catálogo y a las poses
 * probadas del rig. Nada de medidas nuevas: posiciones, poses y tiempos salen de la ficha.
 *
 * LUGARES = el catálogo de lugares. Un lugar nuevo se crea UNA vez como componente en
 * src/catalogo/ (con sus medidas verificadas por `npm run revisar`), se registra aquí con su
 * ambiente y en catalogo/lugares.ts con su sala de SALAS y sus puntos de cámara, y ya sirve para todos los videos que lo usen.
 */

/* ═════════════ catálogo de movimientos ═════════════ */
type Num = Record<string, number | undefined>;
const mezNum = <T extends Num>(a?: T, b?: T, k = 0): T | undefined => {
  if (!a && !b) return undefined;
  const out: Num = {};
  for (const key of new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])) {
    const va = a?.[key], vb = b?.[key];
    if (va !== undefined || vb !== undefined) out[key] = (va ?? 0) + ((vb ?? 0) - (va ?? 0)) * k;
  }
  return out as T;
};

/** mezcla número a número de un Partial<Pose> humano */
const mezclaPoseH = (a: Partial<Pose>, b: Partial<Pose>, k: number): Partial<Pose> => ({
  inclina: mezNum({ x: a.inclina }, { x: b.inclina }, k)?.x,
  tumba: mezNum({ x: a.tumba }, { x: b.tumba }, k)?.x,
  rodar: mezNum({ x: a.rodar }, { x: b.rodar }, k)?.x,
  // quien está de pie no trae altura (se apoya solo): al fundirse con quien se sienta, cuenta la suya
  altura: a.altura === undefined && b.altura === undefined ? undefined : lerp(caderaDe(a as Pose), caderaDe(b as Pose), k),
  piernaI: mezNum(a.piernaI, b.piernaI, k) as Pose["piernaI"],
  piernaD: mezNum(a.piernaD, b.piernaD, k) as Pose["piernaD"],
  brazoI: mezNum(a.brazoI, b.brazoI, k) as Pose["brazoI"],
  brazoD: mezNum(a.brazoD, b.brazoD, k) as Pose["brazoD"],
  cabeza: mezNum(a.cabeza, b.cabeza, k) as Pose["cabeza"],
  // manos con objetivo (firma, escribir): si un lado no lo trae, funde desde/hacia la pose
  // neutra del regazo — la mano sube o baja con la mezcla, nunca aparece ni se hunde en un mueble
  manoI: manoLerp(a.manoI, b.manoI, k, -1),
  manoD: manoLerp(a.manoD, b.manoD, k, 1),
  dedosI: k < 0.5 ? a.dedosI : b.dedosI,
  dedosD: k < 0.5 ? a.dedosD : b.dedosD,
});

/** objetivo de mano en el fundido: sin objetivo en un extremo se usa la pose neutra del regazo
 *  (mano caída junto al cuerpo: siempre alcanzable y nunca dentro de un mueble) */
const REGAZO = (lado: number): V3 => [lado * 0.22, 0.5, 0.12];
const manoLerp = (a: V3 | null | undefined, b: V3 | null | undefined, k: number, lado: number): V3 | null | undefined => {
  if (!a && !b) return undefined;
  if (!a) return lerpV3(REGAZO(lado), b!, k);
  if (!b) return lerpV3(a, REGAZO(lado), k);
  return lerpV3(a, b, k);
};

const POSES_H: Record<PoseHumano, (fase: number) => Partial<Pose>> = {
  parado: () => ({}),
  camina: (fase) => andar(fase),
  acostado: () => acostado(),
  acostadoLado: () => acostadoLado(),
  acostadoFetal: () => acostadoFetal(),
  sentado: () => sentado(),
  agachado: () => agachado(),
  deRodillas: () => deRodillas(),
  // firma en un escritorio (tablero a ~0,8 de alto, a ~0,5 delante): sentado, torso inclinado,
  // las dos manos sobre el papel. El objetivo va en coordenadas del personaje (pies y = 0, +z delante)
  firma: () => ({
    ...sentado(),
    inclina: 0.58,
    altura: 0.5,
    piernaI: { a: 1.45, k: 1.45 },
    piernaD: { a: 1.35, k: 1.35 },
    manoI: [-0.14, 0.94, 0.58],
    manoD: [0.16, 0.96, 0.62],
    cabeza: { cabeceo: 0.4 },
  }),
  // señalando algo (la torre, un papel): brazo derecho al frente, el otro suelto
  senala: () => ({
    brazoD: { a: 1.45, r: 0.18, c: 0.35 },
    brazoI: { a: 0.25, r: 0.3, c: 0.2 },
    dedosD: "senala",
    cabeza: { giro: 0.2 },
  }),
  // pillado: las dos manos arriba, abiertas a los lados
  manosArriba: () => ({
    brazoD: { a: 2.75, r: 0.45, c: 0.35 },
    brazoI: { a: 2.75, r: 0.45, c: 0.35 },
    dedosD: "abiertos",
    dedosI: "abiertos",
    cabeza: { cabeceo: -0.08 },
  }),
};

/* ═════════════ evaluación de la pista de un actor ═════════════ */
type DeAnimal = "mira" | "cola" | "orejas";
type Resuelta = Required<Omit<Clave, "mezcla" | DeAnimal>> & Pick<Clave, DeAnimal> & { mezcla: number };

/** claves con herencia: cada una lleva todos los campos de la anterior (ordenadas por t) */
const resolver = (claves: Clave[]): Resuelta[] => {
  const acc: Resuelta[] = [];
  for (const k of [...claves].sort((a, b) => a.t - b.t)) {
    const prev = acc[acc.length - 1];
    acc.push({
      t: k.t,
      mezcla: k.mezcla ?? 0.5,
      pose: k.pose ?? prev?.pose ?? "parado",
      pos: k.pos ?? prev?.pos ?? [0, 0, 0],
      giro: k.giro ?? prev?.giro ?? 0,
      cara: k.cara ?? prev?.cara ?? "normal",
      escala: k.escala ?? prev?.escala ?? 1,
      cabeza: k.cabeza ?? prev?.cabeza,
      mira: k.mira ?? prev?.mira,
      cola: k.cola ?? prev?.cola,
      orejas: k.orejas ?? prev?.orejas,
    });
  }
  return acc;
};

const lerpV3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** la cabeza de la ficha MANDA sobre la de la pose (como en las escenas escritas a mano) */
const cabezaEfectiva = (a: Resuelta, b: Resuelta, u: number, dePose: { giro?: number; cabeceo?: number; ladeo?: number } | undefined) => {
  if (!a.cabeza && !b.cabeza) return dePose;
  const g = (x?: number, y?: number) => (x ?? 0) + ((y ?? 0) - (x ?? 0)) * u;
  return { giro: g(a.cabeza?.giro, b.cabeza?.giro), cabeceo: g(a.cabeza?.cabeceo, b.cabeza?.cabeceo), ladeo: g(a.cabeza?.ladeo, b.cabeza?.ladeo) };
};

/** estado del actor en el instante t: funde la clave sostenida con la que llega en `t` */
const estadoEn = (res: Resuelta[], t: number) => {
  const j = res.findIndex((k) => t < k.t);
  if (j === -1) return { a: res[res.length - 1], b: res[res.length - 1], u: 0 };
  if (j === 0) return { a: res[0], b: res[0], u: 0 };
  const b = res[j];
  const a = res[j - 1];
  return { a, b, u: suave(t, b.t - b.mezcla, b.t) };
};

/** fase del ciclo de marcha: arranca cuando empieza el fundido hacia la clave de «camina» */
const faseCamina = (k: Resuelta, t: number) => Math.max(0, t - (k.t - k.mezcla)) * 1.7;

/** dónde está la cabeza de alguien, para que un animal la mire */
type Mirar = (id: string, t: number, lugar?: string) => V3;
const bestiaEn = (actor: ActorFicha, a: Resuelta, b: Resuelta, u: number, t: number, mirar?: Mirar): PoseAnimal => {
  const e = especieDe(actor.tipo);
  const { andando, ...cuerpo } = anda(e, a, b, t, b.t - b.mezcla, b.t, lerp(a.escala, b.escala, u), posturaDe(e, a.pose, a.cara), posturaDe(e, b.pose, b.cara));
  const de = (k: Resuelta) => ({ rodar: k.pose === "echa" ? PANZA_ARRIBA : 0, alza: k.cola === "alta" ? 1 : k.cola === "baja" ? 0 : undefined, orejas: k.orejas === "atentas" ? 1 : k.orejas === "atras" ? -1 : 0 });
  const da = de(a), db = de(b);
  const pose: PoseAnimal = {
    ...cuerpo,
    escala: lerp(a.escala, b.escala, u),
    cara: u < 0.5 ? a.cara : b.cara,
    cabeza: cabezaEfectiva(a, b, u, undefined),
    rodar: lerp(da.rodar, db.rodar, u),
    orejas: lerp(da.orejas, db.orejas, u),
    ...(da.alza === undefined && db.alza === undefined ? {} : { alza: lerp(da.alza ?? 0.2, db.alza ?? 0.2, u) }),
  };
  if (mirar && (a.mira || b.mira)) {
    const hacia = (k: Resuelta) => (k.mira ? miraA(actor.tipo, pose, mirar(k.mira, t, actor.lugar)) : { giro: k.cabeza?.giro ?? 0, cabeceo: k.cabeza?.cabeceo ?? 0 });
    const ha = hacia(a), hb = hacia(b), v = a === b ? 1 : suave(t, b.t - Math.min(0.35, b.mezcla), b.t); // con `mezcla: 0`, el rato mide cero justo en su clave
    pose.cabeza = { ...pose.cabeza, giro: lerp(ha.giro, hb.giro, v), cabeceo: lerp(ha.cabeceo, hb.cabeceo, v) };
  }
  return vivoAnimal(actor.tipo, pose, t, actor.semilla ?? 0, andando);
};

export const poseDe = (actor: ActorFicha, t: number, mirar?: Mirar): Pose | PoseAnimal => {
  const res = resolver(actor.claves);
  if (!res.length) throw new Error(`El actor «${actor.id}» no tiene claves en la ficha`);
  const { a, b, u } = estadoEn(res, t);
  if (actor.animal) return bestiaEn(actor, a, b, u, t, mirar);
  const pa = (k: Resuelta) => POSES_H[k.pose as PoseHumano](faseCamina(k, t));
  const partes = mezclaPoseH(pa(a), pa(b), u);
  return vivo(
    {
      pos: lerpV3(a.pos, b.pos, u),
      giro: lerp(a.giro, b.giro, u),
      escala: lerp(a.escala, b.escala, u),
      cara: u < 0.5 ? a.cara : b.cara,
      ...partes,
      cabeza: cabezaEfectiva(a, b, u, partes.cabeza),
    },
    t,
    actor.semilla ?? 0,
  );
};

/* ═════════════ lugares del catálogo ═════════════ */
type Ambiente = {
  fondo: number; sol: number; solColor: number; hemi: number; niebla: [number, number];
  /** de dónde viene la luz, en coordenadas de la sala. Sin decirlo, de atrás a la izquierda, como en los seis de siempre */
  desde?: V3;
  /** `false`: el lugar trae su propio suelo y no se ve la mesa que hay bajo los decorados */
  mesa?: false;
};
type PiezaSala = React.FC<{ t: number; destellos: DestelloResuelto[]; momentos?: Record<string, number> }>;
const LUGARES: Record<string, { pieza: PiezaSala; amb: Ambiente }> = {
  dormitorio: {
    pieza: Dormitorio,
    amb: { fondo: 0x0d1424, sol: 0.75, solColor: 0x8fa8d8, hemi: 0.42, niebla: [16, 42] },
  },
  oficina: {
    pieza: Oficina,
    amb: { fondo: 0x3a342c, sol: 2.0, solColor: 0xfff0dd, hemi: 0.55, niebla: [16, 42] },
  },
  barraca: {
    pieza: Barraca,
    amb: { fondo: 0x0e1420, sol: 1.0, solColor: 0x9fb8e0, hemi: 0.55, niebla: [14, 40] },
  },
  // almacén de un museo arqueológico de noche: estanterías con vasijas, una diosa de mármol, la puerta con su cerradura
  almacen: {
    pieza: Almacen,
    amb: { fondo: 0x10141c, sol: 0.8, solColor: 0x9fb0d8, hemi: 0.5, niebla: [16, 42] },
  },
  // el piso pequeño de un vigilante, de noche, con el botín escondido entre cajas
  casaVigilante: {
    pieza: CasaVigilante,
    amb: { fondo: 0x1a1814, sol: 0.7, solColor: 0xa9b8d8, hemi: 0.6, niebla: [22, 60], desde: [-4, 8, 6] },
  },
  // carretera junto al mar a pleno día: un coche con el maletero abierto
  costa: {
    pieza: Costa,
    amb: { fondo: 0x8fc4e8, sol: 2.0, solColor: 0xfff2dc, hemi: 0.7, niebla: [30, 90] },
  },
  // calle de ciudad a media mañana: tiendas, semáforo y parada
  avenida: {
    pieza: Avenida,
    amb: { fondo: 0xa9dbee, sol: 2.6, solColor: 0xfff1d2, hemi: 1.0, niebla: [40, 120], desde: [-6, 9, 6], mesa: false },
  },
  // sala de un juzgado: madera oscura, estrado y mazo
  juzgado: {
    pieza: Juzgado,
    amb: { fondo: 0x2a160c, sol: 1.5, solColor: 0xffe2b0, hemi: 0.75, niebla: [24, 60], desde: [-6, 9, 5] },
  },
  // habitación de hospital, de día
  hospital: {
    pieza: Hospital,
    amb: { fondo: 0xb9d8d4, sol: 1.7, solColor: 0xf4fbff, hemi: 1.0, niebla: [26, 70], desde: [-6, 8, 6] },
  },
  // cocina de casa, por la mañana
  cocina: {
    pieza: Cocina,
    amb: { fondo: 0xe6c98c, sol: 2.0, solColor: 0xfff0cc, hemi: 0.85, niebla: [26, 70], desde: [5, 8, 6] },
  },
  // aula de una escuela
  escuela: {
    pieza: Escuela,
    amb: { fondo: 0xe8d5a4, sol: 2.0, solColor: 0xfff4dc, hemi: 0.9, niebla: [26, 70], desde: [-7, 8, 5] },
  },
  // oficina de hoy en un piso alto, al atardecer
  despacho: {
    pieza: Despacho,
    amb: { fondo: 0x2c3a52, sol: 1.3, solColor: 0xffc48a, hemi: 0.7, niebla: [26, 70], desde: [-5, 8, 6] },
  },
  // tienda de barrio
  tienda: {
    pieza: Tienda,
    amb: { fondo: 0x3d6b66, sol: 1.6, solColor: 0xfff0d4, hemi: 0.85, niebla: [26, 70], desde: [5, 8, 6] },
  },
  // carretera de noche entre pinos
  carretera: {
    pieza: Carretera,
    amb: { fondo: 0x141f42, sol: 1.1, solColor: 0xaec4ff, hemi: 0.75, niebla: [26, 90], desde: [-6, 9, 5], mesa: false },
  },
};
/** la sala de un lugar */
const salaDe = (n: string) => SALAS[DATOS[n].sala];

/* ═════════════ luz y entorno ═════════════ */
const ambiente = (lugar: string, alto: boolean): Ambiente => {
  const amb = LUGARES[lugar].amb;
  if (!alto) return { ...amb, niebla: [...amb.niebla] as [number, number] };
  return { fondo: 0x15120f, sol: 2.2, solColor: 0xfff0dc, hemi: 0.6, niebla: [400, 900] };
};

export const Entorno: React.FC = () => {
  const { gl, scene } = useThree();
  React.useMemo(() => {
    const estudio = new THREE.Scene();
    estudio.add(new THREE.Mesh(new THREE.BoxGeometry(24, 14, 24), new THREE.MeshBasicMaterial({ color: 0x2c3550, side: THREE.BackSide })));
    const ventana = (w: number, h: number, p: [number, number, number], f: number, color: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(f), side: THREE.DoubleSide }));
      m.position.set(...p); m.lookAt(0, 0, 0); estudio.add(m);
    };
    ventana(8, 6, [-11, 3, 4], 5, 0x9fb8ff);
    ventana(12, 3, [0, 6.8, 0], 1.2, 0x4a5a8a);
    ventana(5, 2, [4, -6.5, 6], 0.4, 0xd9a86a);
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(estudio, 0.02).texture;
    scene.environmentIntensity = 0.5;
    scene.fog = new THREE.Fog(0x000000, 16, 42);
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.toneMapping = THREE.AgXToneMapping;
    gl.toneMappingExposure = 1.15;
  }, [gl, scene]);
  return null;
};

const Luces: React.FC<{ look: THREE.Vector3; amb: Ambiente; alto: boolean; sala: number }> = ({ look, amb, alto, sala }) => {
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
  const hemi = React.useMemo(() => new THREE.HemisphereLight(0x8fa8d8, 0x1c2030, 0.4), []);
  const c = sol.shadow.camera as THREE.OrthographicCamera;
  const ext = alto ? 95 : 9;
  if (c.right !== ext) { c.left = -ext; c.right = ext; c.top = ext; c.bottom = -ext; c.near = 0.5; c.far = alto ? 400 : 45; c.updateProjectionMatrix(); }
  // la "luz del sol" está anclada a una retícula de 8 m: dentro de un plano el mapa de sombras
  // queda quieto (si persigue a la cámara, las sombras nadan y parpadean); una habitación entera
  // cabe en una celda, así que solo salta al cambiar de sala — que siempre es un corte de cámara
  const ax = Math.round(look.x / 8) * 8;
  const az = Math.round(look.z / 8) * 8;
  if (amb.desde && !alto) {
    // el lugar dice de dónde le viene la luz: anclada a su centro, no se mueve en todo el lugar
    const [x, y, z] = amb.desde;
    sol.position.set(-5 + z * 1.4, 1.5 + y * 1.4, sala - x * 1.4);
    sol.target.position.set(-5, 1.5, sala);
  } else {
    sol.position.set(ax - 9, look.y + 7, az + 3);
    sol.target.position.set(ax, look.y, az);
  }
  sol.target.updateMatrixWorld();
  sol.intensity = amb.sol;
  sol.color.set(amb.solColor);
  hemi.intensity = amb.hemi;
  scene.background = new THREE.Color(amb.fondo);
  if (scene.fog instanceof THREE.Fog) { scene.fog.color.set(amb.fondo); scene.fog.near = amb.niebla[0]; scene.fog.far = amb.niebla[1]; }
  return (
    <>
      <primitive object={sol} />
      <primitive object={sol.target} />
      <primitive object={hemi} />
    </>
  );
};

/* ═════════════ armado de la escena desde la ficha ═════════════ */
export const montar = (ficha: Ficha, tt: Record<string, number>) => {
  const nombres = [ficha.lugar, ...(ficha.otros ?? [])];
  for (const n of nombres) if (!LUGARES[n]) throw new Error(`Lugar «${n}» sin registrar en LUGARES (motor.tsx)`);
  /** el lugar de cada sala (la llave de los planos es la sala) */
  const deSala = new Map(nombres.map((n) => [DATOS[n].sala as string, n]));
  /** los momentos que anima el decorado (algo que desaparece, se llena…), ya en segundos */
  const momentos: Record<string, number> = Object.fromEntries(Object.entries(ficha.momentos ?? {}).map(([k, v]) => [k, typeof v === "number" ? v : tt[v] ?? 0]));
  const destellosDe = (n: string): DestelloResuelto[] =>
    (ficha.destellos ?? []).filter((d) => (d.lugar ?? ficha.lugar) === n).map((d) => ({ c: d.c, a: (tt[d.en] ?? 0) - (d.antes ?? 0), dur: d.dur, radio: d.radio }));

  const poses = new Map<string, (t: number) => Pose | PoseAnimal>();
  const mirar: Mirar = (id, t, lugar = ficha.lugar) => {
    const x = ficha.actores.find((a) => a.id === id);
    if (x) return x.animal ? cabezaAnimalDe(x.tipo, poseDe(x, t) as PoseAnimal) : cabezaDe(poseDe(x, t) as Pose);
    const o = (ficha.objetos ?? []).find((y) => y.id === id && y.pos);
    if (o) return o.pos!;
    const pt = ficha.puntos[id] ?? DATOS[lugar].puntos[id];
    if (pt) return pt.p;
    throw new Error(`\`mira: "${id}"\`: no está en \`actores\`, en \`objetos\` con su sitio, en \`puntos\` ni en los de «${lugar}»`);
  };
  const objetos = ficha.objetos ?? [];
  // quien lleva algo lo agarra con las dos manos
  for (const a of ficha.actores) {
    const suyos = objetos.filter((o) => o.lleva === a.id);
    poses.set(a.id, (t) => {
      const lleva = suyos.find((o) => seVe(o, t));
      return lleva ? { ...poseDe(a, t, mirar), ...manosDe(lleva) } : poseDe(a, t, mirar);
    });
  }
  const lugarDeObjeto = (o: ObjetoFicha) => {
    const quien = o.lleva === undefined ? undefined : ficha.actores.find((a) => a.id === o.lleva);
    if (o.lleva !== undefined && !quien) throw new Error(`El objeto «${o.id}» lo lleva «${o.lleva}», que no está en \`actores\``);
    return quien ? (quien.lugar ?? ficha.lugar) : (o.lugar ?? ficha.lugar);
  };
  const sitio = (o: ObjetoFicha, t: number) => sitioDe(o, o.lleva === undefined ? undefined : (poses.get(o.lleva)!(t) as Pose));

  const actor = (pose: Pose): InfoSujeto => ({ p: cabezaDe(pose), mira: pose.giro + (pose.cabeza?.giro ?? 0) * 0.6, actor: true, cuerpo: { pisa: pose.pos, radio: 0.4 * (pose.escala ?? 1), cara: 0.4 * (pose.escala ?? 1) } });
  const bestia = (tipo: Tipo, pose: PoseAnimal): InfoSujeto => ({ p: cabezaAnimalDe(tipo, pose), mira: pose.giro + (pose.cabeza?.giro ?? 0) * 0.5, actor: true, talla: tallaDe(tipo, pose), cuerpo: { pisa: pose.pos, radio: 0.62 * tallaDe(tipo, pose), cara: MEDIDAS[especieDe(tipo)].rCabeza * 1.25 * (pose.escala ?? 1) } });
  const cosa = (pt: { p: V3; tam?: number; mira?: number }): InfoSujeto => ({ p: pt.p, tam: pt.tam, mira: pt.mira ?? 0 });

  const porId = new Map(ficha.actores.map((a) => [a.id, a]));
  const sujetos: Sujetos = (sala, id, t) => {
    const n = deSala.get(sala);
    if (!n) throw new Error(`La ficha no tiene la sala «${sala}»`);
    const act = porId.get(id);
    if (act && (act.lugar ?? ficha.lugar) !== n) throw new Error(`El actor «${id}» no está en la sala «${sala}»`);
    if (act) {
      const pose = poses.get(id)!(t);
      return act.animal ? bestia(act.tipo, pose as PoseAnimal) : actor(pose as Pose);
    }
    const ob = objetos.find((o) => o.id === id);
    if (ob) {
      if (lugarDeObjeto(ob) !== n) throw new Error(`El objeto «${id}» no está en la sala «${sala}»`);
      return cosa(miraDe(ob, sitio(ob, t)));
    }
    const pt = ficha.puntos[id];
    if (pt && (pt.lugar ?? ficha.lugar) !== n) throw new Error(`El punto «${id}» no está en la sala «${sala}»`);
    if (pt) return cosa(pt);
    // los puntos que ya trae el lugar (catalogo/lugares.ts)
    if (Object.hasOwn(DATOS[n].puntos, id)) return cosa(DATOS[n].puntos[id]);
    throw new Error(`No conozco el sujeto «${id}» en la sala «${sala}» (ficha). Los puntos que trae ese lugar: ${Object.keys(DATOS[n].puntos).join(", ")}`);
  };

  const Mundo: React.FC<{ t: number; pos: THREE.Vector3; look: THREE.Vector3; todos?: boolean; letreros?: Record<string, string | null> }> = ({ t, pos, look, todos = false, letreros = {} }) => {
    const alto = pos.y > 25;
    // la luz y el fondo son los del lugar al que mira la cámara (el de la sala más cercana)
    const cerca = nombres.reduce((m, n) => (Math.abs(salaDe(n) - look.z) < Math.abs(salaDe(m) - look.z) ? n : m), nombres[0]);
    const amb = ambiente(cerca, alto);
    return (
      <LetrerosContexto.Provider value={letreros}>
        <Luces look={look} amb={amb} alto={alto} sala={salaDe(cerca)} />
        {/* mesa enorme bajo los decorados */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, -230]} receiveShadow visible={amb.mesa !== false || alto}>
          <planeGeometry args={[700, 1100]} />
          <meshStandardMaterial color={0x221d19} roughness={0.92} />
        </mesh>
        {nombres.map((n) => {
          const L = LUGARES[n];
          const SalaComponente = L.pieza;
          return (
            // solo se dibuja el lugar donde está la cámara (los demás, mientras viaja de uno a otro): pasar por varios no cuesta más
            <group key={n} position={[0, 0, salaDe(n)]} rotation={[0, ROT_SALA, 0]} visible={todos || alto || n === cerca}>
              <LUGAR_DE.Provider value={n}><SalaComponente t={t} destellos={destellosDe(n)} momentos={momentos} /></LUGAR_DE.Provider>
              {ficha.actores.filter((a) => (a.lugar ?? ficha.lugar) === n).map((a) =>
                a.animal ? (
                  <Animal key={a.id} id={a.id} tipo={a.tipo} pelaje={a.pelaje} collar={a.collar} pose={poses.get(a.id)!(t) as PoseAnimal} />
                ) : (
                  <Stickman key={a.id} id={a.id} tipo={a.tipo} pose={poses.get(a.id)!(t) as Pose} />
                ),
              )}
              {objetos.filter((o) => lugarDeObjeto(o) === n).map((o) => <Cosa key={o.id} o={o} t={t} sitio={sitio(o, t)} />)}
            </group>
          );
        })}
      </LetrerosContexto.Provider>
    );
  };

  return { sujetos, Mundo };
};
