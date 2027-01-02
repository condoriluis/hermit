/**
 * El video de datos animados en Remotion. No se edita a mano: el director (`components/director.py`) lo escribe en
 * `src/edicion.json`. Trae las gráficas (`graficos`, que pinta `Trazos.tsx` con las cuentas de `graficas.ts`), las capas
 * de texto (el hallazgo, la unidad, la nota, la fuente, las tarjetas y los subtítulos) y la capa de rótulos de cada
 * gráfica, que no se ve: de ella salen los nombres de las filas y los eventos, para que el Editor los cambie.
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el Editor cambió
 * (`public/edicion.json` → `capas`, `conCapas`); la entrada, el karaoke y la cifra que corre van contados desde el
 * inicio de su capa, así que una capa movida los lleva con ella. Las rutas son de `public/`.
 */
import { Suspense, lazy, memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import json from "./edicion.json";
import { conCapas, cuentaEn, entradaDe, entradaEn, leerEdicion, palabraEn, rotulosDe, type Edicion, type EntradaFx } from "./edicion";
import { Grafica, type Textos } from "./Trazos";
import { llega, suave, tope, type Grafico, type Letra, type Pais } from "./graficas";
import type { Doc as Mundo } from "./mundo/plan.ts";

type Clip = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string; html: string; editable?: boolean };
/** Las pistas del monitor en vivo y de la línea de tiempo. El video final no las usa: su audio es la mezcla de ffmpeg. */
type Sonido = {
  musica?: { src: string; volumen: number; ganancia?: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
export type Aspecto = "noche" | "papel" | "vivo" | "mundo";
type Doc = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  escenas: { nombre: string; f0: number; f1: number }[];
  sonido?: Sonido;
  aspecto: Aspecto;
  graficos: Grafico[];
  letra: Letra;
  paises: Record<string, Pais>;
  textos: Textos;
  /** Desde qué altura empieza el pie, la franja lisa de los subtítulos, y los cuadros en que cambia la gráfica. */
  pie?: number;
  cortes?: number[];
  portada?: { titulo: string; tam: number; renglones: string[]; tamH: number; renglonesH: string[]; clave?: string; valores: number[]; lider: number; mundo?: Mundo };
  /** El lugar en 3D del aspecto `mundo`: lo demás no lo lleva, ni carga lo que lo dibuja. */
  mundo?: Mundo;
};

export const datos = json as unknown as Doc;
const S = datos.sonido;

// Las escenas para el monitor en vivo: Hermit las pone en el carril Escenas, donde se elige su entrada.
if (typeof window !== "undefined") {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = datos.escenas.map((e) => ({
    escena: e.nombre,
    nombre: e.nombre,
    desde: Math.round((e.f0 / datos.fps) * 1000) / 1000,
    hasta: Math.round((e.f1 / datos.fps) * 1000) / 1000,
  }));
}

const gananciaMusica = (f: number) => {
  const g = S?.musica?.ganancia;
  if (!g?.length) return 1;
  return g[Math.min(g.length - 1, Math.max(0, Math.floor((f / datos.fps) * 20)))];
};

function ruta(s: string) {
  if (/^(https?:|data:|blob:|\/)/.test(s)) return s;
  const [archivo, version] = s.split("?");
  return staticFile(archivo) + (version ? `?${version}` : "");
}

/** Las fuentes del estilo viven en public/assets/datos/fonts. */
export const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/datos/fonts/${f}`)}")`);
export const cargarFuentes = () =>
  Promise.all([...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("Datos")).map((f) => f.load())).catch(() => []);

function estilo(texto: string, z: number): CSSProperties {
  const o: Record<string, string | number> = { zIndex: z };
  for (const d of texto.split(";")) {
    const i = d.indexOf(":");
    const k = d.slice(0, i).trim();
    if (i < 0 || !k) continue;
    o[k.startsWith("--") ? k : k.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())] = d.slice(i + 1).trim();
  }
  return o as CSSProperties;
}

/** Cada capa se dibuja con un componente que se llama como su pieza: es lo que el estudio dice de lo que se elige. */
type Props = HTMLAttributes<HTMLDivElement> & { "data-f0": number; "data-f1": number };
const piezas = new Map<string, FC<Props>>();
function pieza(nombre: string) {
  let P = piezas.get(nombre);
  if (!P) {
    P = (p) => <div {...p} />;
    P.displayName = nombre;
    piezas.set(nombre, P);
  }
  return P;
}

const Capas = memo(({ clips }: { clips: Clip[] }) => (
  <>
    {clips.map((c) => {
      const P = pieza(c.pieza);
      return <P key={c.id} id={c.id} className={c.cls} style={estilo(c.style, c.z)} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: c.html }} />;
    })}
  </>
));

/** El lugar en 3D. Su código solo se carga si el video lo lleva. */
export const Escena = datos.mundo ? lazy(() => import("./mundo/Lienzo").then((m) => ({ default: m.Escena }))) : null;
/** El cuadro espera a que el código de la escena haya llegado. */
export const Espera: FC = () => {
  // Ya montado, como la de la escena: la de un intento que React deja a medias no la soltaría nadie.
  useLayoutEffect(() => {
    const espera = delayRender("El código de la escena en 3D");
    return () => continueRender(espera);
  }, []);
  return null;
};

const numeros = (v: string | undefined) => (v ?? "").split(" ").map(Number);

/** Lo que cambia con el cuadro dentro de una capa que lleva `d` cuadros puesta y a la que le quedan `quedan`. `conBorde`: la
 *  descubre el borde de un cambio, y lo que no espera ya está puesto. */
function mover(el: HTMLElement, d: number, quedan: number, conBorde: boolean) {
  for (const x of el.querySelectorAll<HTMLElement>("[data-entra]")) {
    const [tipo, retraso, dura] = (x.dataset.entra ?? "").split(" ");
    const k = conBorde && !Number(retraso) ? 1 : entradaDe(d, Number(retraso) || 0, Number(dura) || 12);
    if (tipo === "corre" || tipo === "pinta") {
      // Los renglones de un titular se destapan de izquierda a derecha; su clave se pinta después.
      if (tipo === "corre") x.style.clipPath = k >= 1 ? "" : `inset(-10% ${((1 - (0.12 + 0.88 * k)) * 100).toFixed(1)}% -10% -10%)`;
      else { x.style.setProperty("--k", String(k)); x.classList.toggle("falta", k < 0.55); }
      continue;
    }
    // Lo que entra ya se ve en su primer cuadro: el de antes acaba de irse y la pantalla no se queda vacía.
    x.style.opacity = String(Math.min(d < (Number(retraso) || 0) ? 0 : 0.5 + 0.5 * k, x.dataset.sale ? tope(quedan / Number(x.dataset.sale)) : 1));
    x.style.transform = k >= 1 || tipo === "aparece" ? "" : tipo === "crece" ? `scale(${0.86 + 0.14 * k})` : `translateY(${(1 - k) * 12}px)`;
  }
  for (const x of el.querySelectorAll<HTMLElement>("[data-cuenta]")) {
    x.dataset.fin ??= x.textContent ?? "";
    const [retraso, dura] = numeros(x.dataset.cuenta);
    x.textContent = cuentaEn(x.dataset.fin, llega((d - retraso) / dura));
  }
  const palabras = [...el.querySelectorAll<HTMLElement>(".w")];
  if (palabras.length) {
    const copias = palabras.filter((w) => w.dataset.de).length;
    const dicha = palabraEn(
      d,
      palabras.filter((w) => !w.dataset.de).map((w) => numeros(w.dataset.t) as [number, number]),
      copias,
    );
    for (const [i, w] of palabras.entries()) w.classList.toggle("on", i === dicha);
  }
}

/** Los cuadros en que una escena descubre a la de antes, y el grueso de la banda que va en el borde, en px. */
const CAMBIA = { noche: 12, papel: 16, vivo: 14, mundo: 0 }[datos.aspecto];
const BANDA = { noche: 8, papel: 14, vivo: 72, mundo: 0 }[datos.aspecto];
const CORTES = datos.cortes ?? [];
/** En el mundo, la palabra que se dice lleva el color de la cifra. */
export const tinte = datos.mundo ? ({ "--dicha": datos.mundo.color } as CSSProperties) : {};

/** El cambio que pasa en el cuadro `f`: en cuál empezó y por dónde va su borde, de 0 a 1. */
const cambioEn = (f: number) => {
  const f0 = CORTES.find((c) => f >= c && f < c + CAMBIA);
  return f0 === undefined ? null : { f0, k: suave((f - f0 + 1) / (CAMBIA + 1)) };
};

/** Lo que se ve de una escena en su cambio: el borde pasa por el cuadro y a un lado queda la nueva y al otro la que se va,
 *  cada una con sus textos. Así nunca hay un cuadro vacío ni dos escenas encimadas. En `noche` baja; en los otros dos va
 *  hacia la derecha. */
function recorte(k: number, seVa: boolean): string {
  const [ido, falta] = [`${(k * 100).toFixed(2)}%`, `${((1 - k) * 100).toFixed(2)}%`];
  if (datos.aspecto === "noche") return seVa ? `inset(${ido} 0 0 0)` : `inset(0 0 ${falta} 0)`;
  return seVa ? `inset(0 0 0 ${ido})` : `inset(0 ${falta} 0 0)`;
}

/** La banda de color en el borde del cambio. Va por debajo del pie: nunca pasa sobre un subtítulo. */
const Banda: FC<{ f: number }> = ({ f }) => {
  const c = cambioEn(f);
  if (!c) return null;
  const donde = datos.aspecto === "noche" ? { left: 0, right: 0, height: BANDA, top: c.k * datos.alto - BANDA / 2 } : { top: 0, bottom: 0, width: BANDA, left: c.k * datos.ancho - BANDA / 2 };
  return <div className="da-banda" style={donde} />;
};

/** El pie: la franja lisa de los subtítulos, con lo que va del video en su borde. En vertical sigue hasta abajo, tras la
 *  descripción y los botones de la red. */
const Pie: FC<{ f: number }> = ({ f }) => {
  if (!datos.pie) return null;
  return (
    <div className="da-pie" style={{ top: datos.pie, height: datos.alto - datos.pie }}>
      <div className="da-avance" style={{ width: `${((f + 1) / datos.duracion) * 100}%` }} />
    </div>
  );
};

/** Cuánto espera un subtítulo al siguiente, en cuadros: en una pausa corta no parpadea. El que se movió en el Editor acaba
 *  donde lo dejaron. */
const ESPERA_SUB = 15;
function finales(clips: Clip[]): Map<string, number> {
  const subs = clips.filter((c) => c.pieza === "subtitulo").sort((a, b) => a.f0 - b.f0);
  const suyos = new Map(datos.clips.map((c) => [c.id, c.f1]));
  return new Map(subs.map((c, i) => [c.id, suyos.get(c.id) === c.f1 ? Math.max(c.f1, Math.min(c.f1 + ESPERA_SUB, subs[i + 1]?.f0 ?? datos.duracion)) : c.f1]));
}

export const Datos: FC = () => {
  const frame = useCurrentFrame();
  const raiz = useRef<HTMLDivElement>(null);
  const [fuentes] = useState(() => delayRender("Las fuentes del estilo y la edición a mano"));
  const [vista, setVista] = useState<{ edicion: Edicion; clips: Clip[] } | null>(null);

  useLayoutEffect(() => {
    void Promise.all([cargarFuentes(), leerEdicion(staticFile("edicion.json"))]).then(([, ed]) => setVista({ edicion: ed, clips: conCapas(datos.clips, ed, datos.duracion).clips }));
  }, []);
  useLayoutEffect(() => {
    if (vista) continueRender(fuentes);
  }, [vista, fuentes]);

  // Los nombres de cada gráfica, de su capa de rótulos: con lo que el Editor cambió, y solo en el tramo de esa capa.
  const rotulos = useMemo(() => new Map((vista?.clips ?? []).filter((c) => c.cls.includes("da-rotulos")).map((c) => [c.id, { ...c, t: rotulosDe(c.html) }])), [vista]);
  const deGrafica = (g: Grafico) => (k: string) => {
    const c = rotulos.get(g.rotulos);
    return c && frame >= c.f0 && (frame < c.f1 || c.f1 >= g.f1) ? (c.t[k] ?? "") : "";
  };
  const deEscena = (capa: string, k: string) => {
    const c = rotulos.get(capa);
    return c && frame >= c.f0 && frame < c.f1 ? (c.t[k] ?? "") : "";
  };

  const hastaSub = useMemo(() => finales(vista?.clips ?? []), [vista]);
  const cambio = cambioEn(frame);

  useLayoutEffect(() => {
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), hastaSub.get(el.id) ?? Number(el.dataset.f1)];
      const entra = cambio?.f0 === f0 && !hastaSub.has(el.id);
      const seVa = cambio?.f0 === f1 && !hastaSub.has(el.id);
      const dentro = (frame >= f0 && frame < f1) || seVa;
      el.style.display = dentro ? "" : "none";
      el.style.clipPath = cambio && (entra || seVa) ? recorte(cambio.k, seVa) : "";
      if (dentro) mover(el, Math.min(frame, f1 - 1) - f0, Math.max(1, f1 - frame), CORTES.includes(f0));
    }
  }, [frame, vista, hastaSub, cambio]);

  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill className="da-marco" data-aspecto={datos.aspecto} style={{ filter: desenfoque(entrada), ...tinte }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate" }}>
        <div ref={raiz} className="da-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          <div className="da-fondo" />
          {Escena && datos.mundo && vista ? (
            <Suspense fallback={<Espera />}>
              <Escena doc={datos.mundo} ancho={datos.ancho} alto={datos.alto} duracion={datos.duracion} fps={datos.fps} f={frame} rotulo={deEscena} />
            </Suspense>
          ) : null}
          {vista
            ? datos.graficos
                .filter((g) => (frame >= g.f0 && frame < g.f1) || cambio?.f0 === g.f1)
                .map((g) => (
                  <div key={g.id} className={`da-hoja da-${g.forma}`} style={cambio && (cambio.f0 === g.f0 || cambio.f0 === g.f1) ? { clipPath: recorte(cambio.k, cambio.f0 === g.f1) } : {}}>
                    <Grafica g={g} f={Math.min(frame, g.f1 - 1)} l={datos.letra} rotulo={deGrafica(g)} textos={datos.textos} paises={datos.paises} recto={datos.aspecto === "papel" || datos.aspecto === "vivo"} ancho={datos.ancho} alto={datos.alto} />
                  </div>
                ))
            : null}
          {vista ? <Capas clips={vista.clips} /> : null}
          <Banda f={frame} />
          <Pie f={frame} />
        </div>
      </AbsoluteFill>
      {entrada ? <Entrada entrada={entrada} /> : null}
      {S?.musica && (
        <Sequence from={0} durationInFrames={datos.duracion} name="Música" showInTimeline={false}>
          <Audio src={ruta(S.musica.src)} name="Música" loop loopVolumeCurveBehavior="extend" volume={(f) => (S.musica?.volumen ?? 0) * gananciaMusica(f)} />
        </Sequence>
      )}
      {S?.voz && (
        <Sequence from={S.voz.desde} durationInFrames={Math.max(1, S.voz.hasta - S.voz.desde)} name="Voz" showInTimeline={false}>
          <Audio src={ruta(S.voz.src)} name="Voz" volume={S.voz.volumen} />
        </Sequence>
      )}
      {S?.sfx?.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={s.desde} durationInFrames={Math.max(1, s.hasta - s.desde)} showInTimeline={false}>
          <Audio src={ruta(s.src)} volume={s.volumen} />
        </Sequence>
      ))}
      {datos.escenas.map((e, i) => (
        <Sequence key={i} from={e.f0} durationInFrames={Math.max(1, e.f1 - e.f0)} name={e.nombre} layout="none">
          {null}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** El `filter` de «Desenfoque», para el cuadro entero: borroso y con el alfa otra vez a 1 (`#opaco`, que pone `Opaco`), que en
 *  los bordes baja al mezclarse con lo que hay fuera y dejaría una línea gris. No es una capa con `backdrop-filter`: con el
 *  cuadro reducido, como en la previa del Editor, Chromium refleja la imagen. */
const desenfoque = (entrada: EntradaFx | null) => (entrada?.tipo === "desenfoque" ? `blur(${(1 - entrada.k) * 14}px) url(#opaco)` : undefined);
const Opaco: FC = () => (
  <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1" /></filter></svg>
);

/** La entrada de una escena elegida a mano: un desenfoque que se aclara, un destello que se apaga o un
 *  fundido desde el negro. */
const Entrada: FC<{ entrada: EntradaFx }> = ({ entrada }) => {
  if (entrada.tipo === "desenfoque") return <Opaco />;
  const opacidad =
    entrada.tipo === "destello"
      ? interpolate(entrada.k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(entrada.k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: entrada.tipo === "destello" ? "#ffffff" : "#000000", opacity: opacidad }} />;
};
