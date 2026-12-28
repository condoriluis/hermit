/**
 * Dibujar en Remotion lo que declara el director: las capas de texto y de foto encima de la escena, sus entradas, el
 * karaoke, la entrada de cada escena y las pistas del monitor. Lo comparten los estilos que pintan su mundo en un lienzo
 * (`mapas-animados`, `por-dentro`): `comunes()` de `scripts/plantilla.py` deja este archivo, `edicion.ts` y `material.ts`
 * en el `src/` de cada proyecto, y la plantilla del estilo solo pone lo suyo.
 */
import { memo, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Sequence, getRemotionEnvironment, interpolate, staticFile } from "remotion";
import { entradaDe, palabraEn, type Edicion, type EntradaFx } from "./edicion";
import { sinPerdidos } from "./material";

export type Clip = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string; html: string; editable?: boolean; hueco?: string };
/** Las pistas del monitor en vivo y de la línea de tiempo. El video final no las usa: su audio es la mezcla de ffmpeg. */
export type Sonido = {
  musica?: { src: string; volumen: number; ganancia?: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
export type EscenaDeclarada = { nombre: string; f0: number; f1: number };

const tope = (v: number) => Math.min(1, Math.max(0, v));

/** Las escenas para el monitor en vivo: Hermit las pone en el carril Escenas, donde se elige su entrada. */
export function anunciaEscenas(escenas: EscenaDeclarada[], fps: number): void {
  if (typeof window === "undefined") return;
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = escenas.map((e) => ({
    escena: e.nombre,
    nombre: e.nombre,
    desde: Math.round((e.f0 / fps) * 1000) / 1000,
    hasta: Math.round((e.f1 / fps) * 1000) / 1000,
  }));
}

export function ruta(s: string) {
  if (/^(https?:|data:|blob:|\/)/.test(s)) return s;
  const [archivo, version] = s.split("?");
  return staticFile(archivo) + (version ? `?${version}` : "");
}

/** En el monitor, un archivo del usuario que ya no está deja ver el del estilo. En el render no: ahí falta de verdad. */
export const enVivo = async (ed: Edicion) =>
  getRemotionEnvironment().isRendering
    ? ed
    : sinPerdidos(ed, async (src) => {
        const r = await fetch(staticFile(src));
        void r.body?.cancel();
        return r.ok;
      });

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

const conRutas = (html: string) => html.replace(/(<img\b[^>]*\ssrc=")([^"]+)"/g, (_, a: string, s: string) => `${a}${ruta(s.replaceAll("&amp;", "&"))}"`);

export const Capas = memo(({ clips }: { clips: Clip[] }) => (
  <>
    {clips.map((c) => {
      const P = pieza(c.pieza);
      return <P key={c.id} id={c.id} className={c.cls} style={estilo(c.style, c.z)} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: conRutas(c.html) }} />;
    })}
  </>
));

export const numeros = (v: string | undefined) => (v ?? "").split(" ").map(Number);

/** Lo común que cambia con el cuadro dentro de una capa que lleva `d` cuadros puesta y a la que le quedan `quedan`: sus
 *  entradas y salidas (`data-entra`, `data-sale`), el acercamiento de una foto (`data-acerca`) y el karaoke (`.w`). */
export function mueveCapa(el: HTMLElement, d: number, quedan: number, dura: number) {
  for (const x of el.querySelectorAll<HTMLElement>("[data-entra]")) {
    const [tipo, retraso, tarda] = (x.dataset.entra ?? "").split(" ");
    // Sin entrada (el primer cuadro del video), ya está puesto.
    const k = tipo ? entradaDe(d, Number(retraso) || 0, Number(tarda) || 12) : 1;
    x.style.opacity = String(Math.min(d < (Number(retraso) || 0) ? 0 : 0.3 + 0.7 * k, x.dataset.sale ? tope(quedan / Number(x.dataset.sale)) : 1));
    x.style.transform = k >= 1 || tipo === "aparece" ? "" : `translateY(${(1 - k) * 16}px)`;
  }
  for (const x of el.querySelectorAll<HTMLElement>("[data-acerca]")) {
    const [a, b] = numeros(x.dataset.acerca);
    x.style.transform = `scale(${a + (b - a) * tope(d / dura)})`;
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

/** La voz, la música y los efectos del monitor en vivo. */
export const Pistas: FC<{ sonido?: Sonido; duracion: number; fps: number }> = ({ sonido: S, duracion, fps }) => {
  const g = S?.musica?.ganancia;
  const ganancia = (f: number) => (g?.length ? g[Math.min(g.length - 1, Math.max(0, Math.floor((f / fps) * 20)))] : 1);
  return (
    <>
      {S?.musica && (
        <Sequence from={0} durationInFrames={duracion} name="Música" showInTimeline={false}>
          <Audio src={ruta(S.musica.src)} name="Música" loop loopVolumeCurveBehavior="extend" volume={(f) => (S.musica?.volumen ?? 0) * ganancia(f)} />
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
    </>
  );
};

/** Las escenas en la línea de tiempo del estudio: nombres, sin nada que dibujar. */
export const Escenas: FC<{ escenas: EscenaDeclarada[] }> = ({ escenas }) => (
  <>
    {escenas.map((e, i) => (
      <Sequence key={i} from={e.f0} durationInFrames={Math.max(1, e.f1 - e.f0)} name={e.nombre} layout="none">
        {null}
      </Sequence>
    ))}
  </>
);

/** El `filter` de «Desenfoque», para el cuadro entero: borroso y con el alfa otra vez a 1 (`#opaco`, que pone `Opaco`), que en
 *  los bordes baja al mezclarse con lo que hay fuera y dejaría una línea gris. No es una capa con `backdrop-filter`: con el
 *  cuadro reducido, como en la previa del Editor, Chromium refleja la imagen. */
export const desenfoque = (entrada: EntradaFx | null) => (entrada?.tipo === "desenfoque" ? `blur(${(1 - entrada.k) * 14}px) url(#opaco)` : undefined);
const Opaco: FC = () => (
  <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter></svg>
);

/** La entrada de una escena elegida a mano: un destello que se apaga, un fundido desde el negro o un desenfoque, que pinta
 *  el estilo poniendo `desenfoque(entrada)` de `filter` en su cuadro. Va encima de él, y el estilo lo aísla con `isolation`
 *  para que ninguna de sus capas la tape. */
export const Entrada: FC<{ entrada: EntradaFx | null }> = ({ entrada }) => {
  if (!entrada) return null;
  if (entrada.tipo === "desenfoque") return <Opaco />;
  const opacidad =
    entrada.tipo === "destello"
      ? interpolate(entrada.k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(entrada.k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: entrada.tipo === "destello" ? "#ffffff" : "#000000", opacity: opacidad }} />;
};
