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
import { FAMILIA_FUENTE, loadFuentes } from "./fuentes";
import { EdicionContexto, entradaEn, leerEdicion, useEdicion, vigilarEdicion, type Edicion, type FraseEdicion } from "./edicion";
import { ASPECTO } from "./aspectos";
import { FPS, H, HORIZONTAL, W, clamp } from "./base";
import { APAISADO, RENGLON, VERTICAL } from "./cuadro";
import { letrerosEn } from "./letreros";
import { CAPAS, Entorno, ESCENAS, Mundo, PLANOS, TT, camara } from "./mundo";
import { FICHA } from "./ficha";
import { LANG, cierraGrupo, sinSignos, vanJuntas } from "./idioma";
import { VOLUMEN_MUSICA, gananciaMusica } from "./musica";
import { Revisor } from "./revisor";
import { nombrados } from "./cortadas";
import { crearDibujo } from "./dibujo";
import { PALABRAS } from "./palabras";

/**
 * Short de stickman dibujado en mundo 3D. La historia se escribe en src/mundo.tsx (salas, estados,
 * PLANOS, TT) y los tiempos de la voz llegan solos a src/palabras.ts (scripts/escribir_palabras.py).
 * Render: npm run render → out/video.mp4
 * La referencia completa de un short terminado está en `ejemplo/src/` de esta skill.
 */
export const DUR = Math.round(TT.FIN * FPS);
// subtítulos: la ficha puede declarar sus colores (estilo.subtitulos); sin ella, los de su aspecto (aspectos.ts)
const SUB = FICHA.estilo?.subtitulos ?? {};
const C_ACTIVA = SUB.activa ?? ASPECTO.subtitulos.activa;
const C_RESTO = SUB.resto ?? ASPECTO.subtitulos.resto;
const C_INACTIVA = SUB.inactiva ?? ASPECTO.subtitulos.inactiva;

// Las escenas (los planos) para el monitor en vivo: el motor las publica y Hermit las pone en el carril de escenas
// de la línea de tiempo. `escena` es su id (`plano-N`): permite elegirlos para editar su entrada (V8). Mismo
// `desde`/`hasta` que la declaración del Editor (`src/edicion.json`), en segundos.
if (typeof window !== "undefined") {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = ESCENAS.map((e) => ({
    escena: e.escena,
    nombre: e.nombre,
    desde: Math.round((e.f0 / FPS) * 1000) / 1000,
    hasta: Math.round((e.f1 / FPS) * 1000) / 1000,
  }));
}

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

const Escena: React.FC<{ t: number; revisar: boolean; subtitulos: boolean; letreros: Record<string, string | null> }> = ({ t, revisar, subtitulos, letreros }) => {
  const { pos, look, fov, plano, llegando, foco, indice } = camara(t);
  const sujeto = "libre" in plano ? undefined : plano.sujeto;
  // de un lugar a otro la cámara gira en uno y acaba en el otro: solo se dibuja aquel en que está
  const ant = indice > 0 ? PLANOS[indice - 1] : undefined;
  const barrido = llegando && !!ant && !("libre" in plano) && !("libre" in ant) && ant.sala !== plano.sala;
  return (
    <>
      <Entorno />
      <CamRig pos={pos} look={look} fov={fov} />
      <Mundo t={t} pos={pos} look={look} todos={"libre" in plano || (!!ant && llegando && "libre" in ant)} letreros={letreros} />
      {/* al revisar también se pintan los efectos: así el revisor ve la imagen de verdad */}
      <Efectos t={t} mira={foco?.p ?? look} />
      {revisar ? <Revisor t={t} nombrados={nombrados(FICHA.actores, PALABRAS, "libre" in plano ? t : plano.t, PLANOS[indice + 1]?.t ?? DUR / FPS)} sostiene={FICHA.objetos?.find((o) => o.id === sujeto)?.lleva} sujeto={sujeto} tipo={"libre" in plano ? "mapa" : plano.tipo} subtitulos={subtitulos} llegando={llegando} barrido={barrido} foco={foco} efectos /> : null}
    </>
  );
};

/* ───────────── subtítulos: grupos cortos, la palabra que suena resaltada ───────────── */
type Grupo = { palabras: [string, number, number][]; a: number; b: number };
// Lo que la declaración del Editor (`src/edicion.json`) publica como estilo propio de los subtítulos: tamaño y los
// colores del karaoke resueltos (ficha o por omisión). `escribir.mjs` los vuelca tal cual.
// apaisado, el alto es la mitad: la letra, algo menor
export const SUB_TAM = Math.round(ASPECTO.subtitulos.tam * (HORIZONTAL ? 0.88 : 1));
export const SUB_COLORES = { activa: C_ACTIVA, resto: C_RESTO, inactiva: C_INACTIVA };
/** Dónde va el texto (`cuadro.ts`): un renglón apoyado en `pie`. Caben las letras que entran en él con la fuente y el tamaño
 *  de su aspecto; apaisado, no más de 24, que es lo que se lee de un vistazo. */
const CUADRO = HORIZONTAL ? APAISADO : VERTICAL;
const LETRAS = Math.min(HORIZONTAL ? 24 : 99, Math.floor((W - CUADRO.lado * 2) / (SUB_TAM * ASPECTO.subtitulos.ancho)));
export const SUB_Y = Math.round(((CUADRO.pie - (SUB_TAM * RENGLON) / 2) / H) * 100) / 100;
type Palabra = Grupo["palabras"][number];
/** lo que mide un renglón: cuentan las letras que se ven, así que sin el punto ni la coma del final */
const letras = (ps: Palabra[]) => ps.map((p) => sinSignos(p[0])).join(" ").length;
/** una palabra de hasta tantas letras, sola al final de una frase, pasa sin leerse */
const CORTA = 5;
/** Una frase en renglones: los llena de izquierda a derecha, sin separar lo que va junto («Dr. Smith», «EE. UU.»), y si al
 *  final queda sola una palabra corta, le baja una compañera del renglón de antes. */
const renglones = (frase: Palabra[]): Palabra[][] => {
  const junto = (ps: Palabra[], k: number) => vanJuntas(ps[k - 1][0], ps[k][0]);
  const cabe = (ps: Palabra[]) => ps.length <= CUADRO.palabras && letras(ps) <= LETRAS;
  const out: Palabra[][] = [];
  for (let resto = frase; resto.length; ) {
    let n = 1;
    while (n < resto.length && cabe(resto.slice(0, n + 1))) n++;
    let k = n;
    while (k > 0 && k < resto.length && junto(resto, k)) k--;
    out.push(resto.slice(0, k || n));
    resto = resto.slice(k || n);
  }
  const [antes, final] = [out[out.length - 2], out[out.length - 1]];
  if (antes && final.length === 1 && letras(final) <= CORTA)
    for (let k = antes.length - 1; k > 0; k--) {
      const [queda, baja] = [antes.slice(0, k), antes.slice(k).concat(final)];
      if (junto(antes, k) || !cabe(baja) || (queda.length === 1 && letras(queda) <= CORTA)) continue;
      out.splice(-2, 2, queda, baja);
      break;
    }
  return out;
};
export const GRUPOS: Grupo[] = (() => {
  const frases: Palabra[][] = [[]];
  PALABRAS.forEach((w, i) => {
    frases[frases.length - 1].push(w);
    if (cierraGrupo(w[0]) && i < PALABRAS.length - 1) frases.push([]);
  });
  const grupos = frases.flatMap(renglones);
  return grupos.map((g, i) => ({ palabras: g, a: g[0][1], b: grupos[i + 1]?.[0][1] ?? g[g.length - 1][2] + 0.5 }));
})();
/** Los grupos que dejó el Editor en `edicion.json` (`subtitulos.frases`, V8): cada frase es un grupo en pantalla,
 *  con sus palabras y segundos; el `b` de cada uno llega hasta la primera palabra del siguiente (o +0,5 s del final),
 *  igual que en los grupos medidos de la voz. */
const gruposDeFrases = (frases: FraseEdicion[]): Grupo[] =>
  frases
    .map((fr, i) => {
      const palabras = fr.palabras.map((p): [string, number, number] => [p.t, p.s, p.e]);
      if (!palabras.length) return null;
      const siguiente = frases[i + 1]?.palabras[0];
      return {
        palabras,
        a: palabras[0][1],
        b: siguiente ? siguiente.s : palabras[palabras.length - 1][2] + 0.5,
      };
    })
    .filter((g): g is Grupo => !!g);
const Subtitulos: React.FC<{ t: number }> = ({ t }) => {
  // La edición a mano (`public/edicion.json`, V8): colores del karaoke, tamaño, fuente, corrimiento y, si el Editor
  // las guardó, las frases con su texto y tiempos por palabra; sin ellas, los grupos medidos de la voz.
  const ed = useEdicion().subtitulos;
  const grupos = ed?.frases?.length ? gruposDeFrases(ed.frases) : GRUPOS;
  const g = grupos.find((x) => t >= x.a - 0.05 && t < x.b);
  if (!g) return null;
  // entra creciendo, sin transparentarse: a medio aparecer no se lee sobre un fondo claro
  const k = clamp((t - g.a + 0.05) / 0.12);
  const tam = ed?.tamano && ed.tamano > 0 ? ed.tamano : SUB_TAM;
  const suya = ASPECTO.subtitulos.fuente;
  const deAspecto = suya === "archivo" ? ARCHIVO_BLACK : (FAMILIA_FUENTE[suya] ?? ARCHIVO_BLACK);
  const fuente = ed?.fuente ? (FAMILIA_FUENTE[ed.fuente] ?? ARCHIVO_BLACK) : deAspecto;
  const cActiva = ed?.colores?.activa ?? C_ACTIVA;
  const cResto = ed?.colores?.resto ?? C_RESTO;
  const cInactiva = ed?.colores?.inactiva ?? C_INACTIVA;
  return (
    <div style={{ position: "absolute", bottom: H - CUADRO.pie - (ed?.desplazaY ?? 0), left: CUADRO.lado + (ed?.desplazaX ?? 0), width: W - CUADRO.lado * 2, display: "flex", justifyContent: "center", flexWrap: "wrap", gap: `0 ${tam * 0.26}px`, transform: `scale(${0.9 + 0.1 * k})` }}>
      {g.palabras.map(([p, a], i) => {
        const hablada = t >= a - 0.03;
        const idx = g.palabras.findIndex((w) => t >= w[1] - 0.03 && (g.palabras[g.palabras.indexOf(w) + 1]?.[1] ?? 99) > t);
        return (
          <span key={i} style={{
            fontFamily: fuente, fontSize: tam, lineHeight: RENGLON, textTransform: ASPECTO.subtitulos.mayusculas ? "uppercase" : "none", color: !hablada ? cInactiva : i === idx ? cActiva : cResto,
            textShadow: ASPECTO.subtitulos.sombra, WebkitTextStroke: ASPECTO.subtitulos.gordo && !ed?.fuente ? `${(ASPECTO.subtitulos.gordo * tam) / ASPECTO.subtitulos.tam}px currentColor` : undefined,
          }}>
            {sinSignos(p)}
          </span>
        );
      })}
    </div>
  );
};

/** La entrada de un plano elegida a mano (`edicion.json`, V8): un destello que se apaga o un fundido desde el
 *  fondo del video. El desenfoque no va aquí: se suma al blur de la cámara. */
const Entrada: React.FC<{ tipo: "destello" | "fundido"; k: number }> = ({ tipo, k }) => {
  const opacidad = tipo === "destello" ? (k < 0.2 ? (k / 0.2) * 0.85 : ((1 - k) / 0.8) * 0.85) : 1 - k;
  return <AbsoluteFill style={{ backgroundColor: tipo === "destello" ? "#ffffff" : "#111", opacity: opacidad }} />;
};

/* ───────────── sonido: uno por movimiento (banco nivelado, CC0) ───────────── */
type Ev = [number, string, number];
// Cada efecto en su segundo: [segundo, tipo, volumen]. Tipos del banco: whoosh (barridos, como
// mucho uno cada 3 s), whoosh2-4, pop (aparece algo), golpe (cae), logro (momento clave), sub (giro),
// click, pagina, mini, campana, cristal, burbuja, tick, sale, enchufe, entra, bleep.
// Van en `efectos` de la ficha.
const SONIDOS: Ev[] = [...(FICHA.efectos ?? [])];
/** los whoosh se turnan entre cuatro grabaciones: nunca suena el mismo en cada cambio de plano */
const WHOOSH = ["whoosh", "whoosh2", "whoosh3", "whoosh4"];
const variante = (tipo: string, i: number) =>
  tipo.startsWith("whoosh") ? WHOOSH[SONIDOS.slice(0, i).filter(([, t]) => t.startsWith("whoosh")).length % WHOOSH.length] : tipo;
/** Los efectos ya resueltos —el `whoosh` con su variante y el fotograma de cada uno—: los oye el render y los declara
 *  el Editor (`sonido.sfx` de `src/edicion.json`, que arma `scripts/declarar.py`). Una sola cuenta para los dos. */
export const EFECTOS = SONIDOS.map(([a, tipo, vol], i) => ({
  archivo: variante(tipo, i),
  desde: Math.max(0, Math.round(a * FPS)),
  volumen: vol,
}));

export const Video: React.FC<{ limpio?: boolean; revisar?: boolean }> = ({ limpio = false, revisar = false }) => {
  const [handle] = React.useState(() => delayRender("fuentes VDLT + fuentes de subtítulos + edición"));
  const [ok, setOk] = React.useState(false);
  const [edicion, setEdicion] = React.useState<Edicion>({});
  React.useEffect(() => {
    // Las fuentes del estilo y de los subtítulos editables, y la edición a mano (`public/edicion.json`, V8): si no
    // está, todo queda por omisión.
    Promise.all([loadVdltFonts(), loadFuentes()])
      .then(() => document.fonts.ready)
      .then(() => leerEdicion())
      .then((ed) => {
        setEdicion(ed);
        setOk(true);
      })
      .catch(() => setOk(true));
  }, []);
  // Lo que el Editor guarde en `public/edicion.json` se refleja al momento en la previa en vivo.
  React.useEffect(() => vigilarEdicion(setEdicion), []);
  React.useEffect(() => { if (ok) continueRender(handle); }, [ok, handle]);
  const f = useCurrentFrame();
  const t = f / FPS;
  // barrido: desenfoque según la velocidad de la cámara, más el de la entrada elegida a mano del plano que toca
  const ahora = camara(t);
  const antes = camara(t - 1 / FPS);
  // un corte seco no es velocidad: sin esto, el primer cuadro de cada corte corto salía borroso
  const v = antes.indice !== ahora.indice && !ahora.llegando ? 0 : ahora.pos.distanceTo(antes.pos) * FPS;
  const entrada = entradaEn(f, Math.round(ahora.plano.t * FPS), ahora.indice, edicion);
  const letreros = React.useMemo(() => letrerosEn(CAPAS, edicion, f), [edicion, f]);
  const blur = Math.max(v > 60 ? 0 : clamp((v - 9) * 0.22, 0, 7), ahora.giro * 7, entrada?.tipo === "desenfoque" ? (1 - entrada.k) * 8 : 0);
  return (
    <EdicionContexto.Provider value={edicion}>
    <AbsoluteFill lang={LANG} style={{ background: "#111" }}>
      {/* el barrido va en el `filter` del lienzo, con el alfa otra vez a 1: en los bordes baja al mezclarse con lo que hay fuera
          y dejaría ver el fondo oscuro. Una capa con `backdrop-filter` refleja la imagen con el cuadro reducido (la previa) */}
      <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1" /></filter></svg>
      <AbsoluteFill style={{ filter: blur > 0.2 ? `${ASPECTO.filtro === "none" ? "" : ASPECTO.filtro} blur(${blur.toFixed(1)}px) url(#opaco)` : ASPECTO.filtro }}>
        {/* El lienzo entra ya con su escena: <ThreeCanvas> dibuja una vez por fotograma, así que si la escena llega después
            (al cargar las fuentes) el primer cuadro de cada pestaña del render sale negro. */}
        {ok ? (
          <ThreeCanvas width={W} height={H} shadows gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }} camera={{ fov: 40, near: 0.25, far: 120, position: [0, 5, 10] }}>
            <Escena t={t} revisar={revisar} subtitulos={!limpio} letreros={letreros} />
          </ThreeCanvas>
        ) : null}
      </AbsoluteFill>
      <AbsoluteFill style={{ background: ASPECTO.borde }} />
      <AbsoluteFill style={{ backgroundImage: `url(${staticFile("grano.png")})`, backgroundSize: "256px 256px", backgroundPosition: `${(f * 1.7) % 256}px ${(f * 1.1) % 256}px`, mixBlendMode: "soft-light", opacity: 0.07 }} />
      {limpio ? null : <Subtitulos t={t} />}
      {entrada?.tipo === "destello" || entrada?.tipo === "fundido" ? <Entrada tipo={entrada.tipo} k={entrada.k} /> : null}
      <Audio src={staticFile("voz.wav")} />
      {/* música propia y efectos reales CC0 (tools/sonidos.py): sin reclamaciones de Content ID */}
      {FICHA.musica === false ? null : <Audio src={staticFile("stickman/sonidos/musica.wav")} volume={(c) => VOLUMEN_MUSICA * gananciaMusica(c / FPS, DUR / FPS)} />}
      {EFECTOS.map((e, i) => (
        <Sequence key={i} from={e.desde} durationInFrames={60} layout="none">
          <Audio src={staticFile(`stickman/sonidos/${e.archivo}.wav`)} volume={e.volumen} />
        </Sequence>
      ))}
    </AbsoluteFill>
    </EdicionContexto.Provider>
  );
};
