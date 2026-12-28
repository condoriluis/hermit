/**
 * El video de datos animados en Remotion. No se edita a mano: el director (`components/director.py`) lo escribe en
 * `src/edicion.json`. Trae las gráficas (`graficos`, que pinta `Graficas.tsx` con las cuentas de `graficas.ts`), las capas
 * de texto (el hallazgo, la unidad, la nota, la fuente, las tarjetas y los subtítulos) y la capa de rótulos de cada
 * gráfica, que no se ve: de ella salen los nombres de las filas y los eventos, para que el Editor los cambie.
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el Editor cambió
 * (`public/edicion.json` → `capas`, `conCapas`); la entrada, el karaoke y la cifra que corre van contados desde el
 * inicio de su capa, así que una capa movida los lleva con ella. Las rutas son de `public/`.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import json from "./edicion.json";
import { conCapas, cuentaEn, entradaDe, entradaEn, leerEdicion, palabraEn, rotulosDe, type Edicion, type EntradaFx } from "./edicion";
import { Grafica, type Textos } from "./Graficas";
import { llega, nace, suave, tope, type Grafico, type Letra, type Pais } from "./graficas";

type Clip = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string; html: string; editable?: boolean };
/** Las pistas del monitor en vivo y de la línea de tiempo. El video final no las usa: su audio es la mezcla de ffmpeg. */
type Sonido = {
  musica?: { src: string; volumen: number; ganancia?: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
export type Aspecto = "noche" | "papel" | "vivo";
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
  portada?: { titulo: string; tam: number; renglones: string[]; tamH: number; renglonesH: string[]; valores: number[]; lider: number };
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

const numeros = (v: string | undefined) => (v ?? "").split(" ").map(Number);

/** Lo que cambia con el cuadro dentro de una capa que lleva `d` cuadros puesta y a la que le quedan `quedan`. */
function mover(el: HTMLElement, d: number, quedan: number) {
  for (const x of el.querySelectorAll<HTMLElement>("[data-entra]")) {
    const [tipo, retraso, dura] = (x.dataset.entra ?? "").split(" ");
    const k = entradaDe(d, Number(retraso) || 0, Number(dura) || 12);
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

/** Los cuadros en que una gráfica descubre a la de antes; en `vivo` el cambio lo tapa el barrido. */
const CAMBIA = { noche: 10, papel: 16, vivo: 0 }[datos.aspecto];

/** Cuánto sigue una gráfica tras su último cuadro. Si detrás viene un texto enorme (una cifra, una tarjeta), nada: ese
 *  texto ya llena el cuadro, y las dos cosas a la vez no se leerían. */
const sigue = new Map(datos.graficos.map((g) => {
  const despues = datos.graficos.find((x) => x.f0 === g.f1);
  return [g.id, despues && despues.forma !== "tira" && despues.forma !== "silueta" ? CAMBIA : 0];
}));

/** Cómo entra y sale una gráfica: un borde pasa por el cuadro y a un lado queda la nueva y al otro la que se va. Así nunca
 *  hay un cuadro vacío ni dos gráficas encimadas. En `noche` baja; en `papel` va hacia la derecha. */
function paso(g: Grafico, f: number): CSSProperties {
  const seVa = f >= g.f1;
  const d = f - (seVa ? g.f1 : nace(g));
  if (d >= CAMBIA) return {};
  const k = suave((d + 1) / (CAMBIA + 1)) * 100;
  const [ido, falta] = [`${k.toFixed(2)}%`, `${(100 - k).toFixed(2)}%`];
  if (datos.aspecto === "noche") return { clipPath: seVa ? `inset(${ido} 0 0 0)` : `inset(0 0 ${falta} 0)` };
  return { clipPath: seVa ? `inset(0 0 0 ${ido})` : `inset(0 ${falta} 0 0)` };
}

/** El barrido de color de `vivo`: cruza el cuadro en el cambio de una gráfica a otra. */
const Barrido: FC<{ f: number }> = ({ f }) => {
  const g = datos.graficos.find((x) => x.f0 > 0 && Math.abs(f - x.f0) < 9);
  if (datos.aspecto !== "vivo" || !g) return null;
  const k = (f - g.f0) / 9;
  const x = Math.sign(k) * Math.abs(k) ** 1.6 * 104;
  return <AbsoluteFill style={{ background: "var(--c0)", transform: `translateX(${x}%)`, zIndex: 40 }} />;
};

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

  useLayoutEffect(() => {
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), Number(el.dataset.f1)];
      const dentro = frame >= f0 && frame < f1;
      el.style.display = dentro ? "" : "none";
      if (dentro) mover(el, frame - f0, f1 - frame);
    }
  }, [frame, vista]);

  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill className="da-marco" data-aspecto={datos.aspecto} style={{ filter: desenfoque(entrada) }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate" }}>
        <div ref={raiz} className="da-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          <div className="da-fondo" />
          {vista
            ? datos.graficos
                .filter((g) => frame >= g.f0 && frame < g.f1 + (sigue.get(g.id) ?? 0))
                .map((g) => (
                  <div key={g.id} className={`da-hoja da-${g.forma}`} style={paso(g, frame)}>
                    <Grafica g={g} f={Math.min(frame, g.f1 - 1)} l={datos.letra} rotulo={deGrafica(g)} textos={datos.textos} paises={datos.paises} recto={datos.aspecto !== "noche"} ancho={datos.ancho} alto={datos.alto} />
                  </div>
                ))
            : null}
          {vista ? <Capas clips={vista.clips} /> : null}
          <Barrido f={frame} />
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
  <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter></svg>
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
