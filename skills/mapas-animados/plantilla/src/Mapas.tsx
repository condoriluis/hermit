/**
 * El video de mapas en Remotion. No se edita a mano: el director (`components/director.py`) lo escribe en
 * `src/edicion.json` y `src/geometria.json`. Un solo mapa de principio a fin: lo pinta `pinta.ts` en un lienzo, con las
 * cuentas de `mapa.ts`, y encima van las capas de texto y las fotos. Las capas que van pegadas a un lugar llevan
 * `data-ancla` y se mueven con él; el reloj del año sale de las mismas marcas que mueven las fronteras.
 *
 * Todo es una función del cuadro. Antes de dibujar, a las capas se les funde lo que el usuario cambió en el Editor
 * (`public/edicion.json`: `capas` y `material`). Las rutas son de `public/`.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Sequence, continueRender, delayRender, getRemotionEnvironment, interpolate, staticFile, useCurrentFrame } from "remotion";
import json from "./edicion.json";
import { conCapas, entradaDe, entradaEn, leerEdicion, palabraEn, type Edicion } from "./edicion";
import geometria from "./geometria.json";
import { camaraEn, proyecta, relojEn, tope, anoEn, type Camara, type Geometria, type Mapa } from "./mapa";
import { conMaterial, sinPerdidos } from "./material";
import { Escenario } from "./escena";
import { Pintor, type Aspecto } from "./pinta";
import { cargarRelieve, type Relieve } from "./suelo";

type Clip = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string; html: string; editable?: boolean; hueco?: string };
/** Las pistas del monitor en vivo y de la línea de tiempo. El video final no las usa: su audio es la mezcla de ffmpeg. */
type Sonido = {
  musica?: { src: string; volumen: number; ganancia?: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
type Letras = { tam: number; renglones: string[] };
type Doc = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  videos: [];
  huecos?: Record<string, unknown>;
  escenas: { nombre: string; f0: number; f1: number }[];
  sonido?: Sonido;
  aspecto: Aspecto;
  mapa: Mapa;
  portada?: { f: number; cam: [number, number, number, number]; v: Letras; h: Letras };
};

export const datos = json as unknown as Doc;
export const forma = geometria as unknown as Geometria;
const S = datos.sonido;
const M = datos.mapa;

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

/** Las fuentes del estilo viven en public/assets/mapas/fonts. */
export const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/mapas/fonts/${f}`)}")`);
export const cargarFuentes = () =>
  Promise.all([...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("Mapas")).map((f) => f.load())).catch(() => []);
export const formato = datos.alto > datos.ancho ? "vertical" : "horizontal";

/** En el monitor, un archivo del usuario que ya no está deja ver el del estilo. En el render no: ahí falta de verdad. */
const enVivo = async (ed: Edicion) =>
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

const Capas = memo(({ clips }: { clips: Clip[] }) => (
  <>
    {clips.map((c) => {
      const P = pieza(c.pieza);
      return <P key={c.id} id={c.id} className={c.cls} style={estilo(c.style, c.z)} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: conRutas(c.html) }} />;
    })}
  </>
));

const numeros = (v: string | undefined) => (v ?? "").split(" ").map(Number);

/** Lo que cambia con el cuadro dentro de una capa que lleva `d` cuadros puesta y a la que le quedan `quedan`. */
function mover(el: HTMLElement, d: number, quedan: number, dura: number, c: Camara) {
  // Con una placa detrás, la caja mide lo que su renglón más largo: CSS la dejaría del ancho entero.
  if (datos.aspecto === "cartel")
    for (const x of el.querySelectorAll<HTMLElement>(".ma-titulo:not([data-justo]), .ma-nota:not([data-justo])")) {
      const r = document.createRange();
      r.selectNodeContents(x);
      x.style.width = `${Math.ceil(r.getBoundingClientRect().width / (el.getBoundingClientRect().width / datos.ancho)) + 1}px`;
      x.dataset.justo = "1";
    }
  for (const x of el.querySelectorAll<HTMLElement>("[data-ancla]")) {
    const [ax, ay] = numeros(x.dataset.ancla);
    const [dx, dy, w, h] = numeros(x.dataset.corre);
    const [px, py] = proyecta(c, datos.ancho, datos.alto, ax + 360 * Math.round((c.x - ax) / 360), ay);
    x.style.transform = `translate(${px}px,${py}px)`;
    for (const y of x.children) if (!y.classList.contains("ma-hilo")) (y as HTMLElement).style.translate = `${dx}px ${dy}px`;
    // El que se va del cuadro con la cámara se apaga antes de quedar cortado.
    const dentro = Math.min(px + dx - 20, datos.ancho - (px + dx + w) - 20, py + dy - 20, datos.alto - (py + dy + h) - 20);
    x.style.opacity = String(tope(dentro / 40));
  }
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

/** El mapa: un lienzo del tamaño del cuadro, pintado entero en cada uno. */
let relieve: Relieve | null = null;
/** El relieve, una sola vez: sin él no se pinta nada. */
export const cargarMapa = async () => {
  relieve ??= await cargarRelieve(staticFile);
};
export const Lienzo: FC<{ f: number; ancho: number; alto: number; cam?: Camara }> = ({ f, ancho, alto, cam }) => {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const pintor = useRef<Pintor | null>(null);
  useLayoutEffect(() => {
    const c = lienzo.current;
    if (!c || !relieve) return;
    pintor.current ??= new Pintor(M, forma, datos.aspecto, ancho, alto, getComputedStyle(c), relieve, getRemotionEnvironment().isRendering ? 1 : 2);
    pintor.current.pinta(c.getContext("2d")!, f, cam);
  }, [f, ancho, alto, cam]);
  return <canvas ref={lienzo} width={ancho} height={alto} />;
};

/** El año y su línea del tiempo: del principio al fin de lo que se cuenta, con una marca en cada fecha con dato. */
const RelojDelMapa: FC<{ f: number }> = ({ f }) => {
  const r = M.relojes.find((x) => f >= x.f0 && f < x.f1);
  if (!r) return null;
  const { x, y, tam, derecha, pista } = M.reloj;
  const { texto, era } = relojEn(r, f);
  const [a, b] = r.limites;
  const en = (v: number) => (b > a ? tope((v - a) / (b - a)) * 100 : 100);
  return (
    <>
      <div className="ma-reloj" style={{ top: y - tam, fontSize: r.tam ?? tam, height: tam, display: "flex", alignItems: "flex-end", ...(derecha ? { right: datos.ancho - x } : { left: x }) }}>
        <span>
          {texto}
          {era >= 0 ? <small>{M.era[era]}</small> : null}
        </span>
      </div>
      {b > a ? (
        <div className="ma-pista" style={{ left: pista[0], top: pista[1], width: pista[2] }}>
          {r.cortes.map(([v, w]) => (
            <b key={v} style={{ left: `${en(v)}%`, width: `calc(${en(w) - en(v)}% + 4px)` }} />
          ))}
          <i style={{ width: `${en(anoEn(r, f))}%` }} />
        </div>
      ) : null}
    </>
  );
};

/** Cuántos quedan en un recuento: la cifra baja con las figuras que se van. */
const Cuenta: FC<{ f: number }> = ({ f }) => {
  const e = M.escenas.find((q) => q.cuenta && f >= q.f0 && f < q.f1);
  if (!e) return null;
  const { x, y, tam, derecha } = M.reloj;
  return (
    <div className="ma-reloj ma-cuenta" style={{ top: y - tam * 1.15, fontSize: tam * 1.5, ...(derecha ? { right: datos.ancho - x } : { left: x }) }}>
      {Escenario.quedan(e, f)}
      <small>{e.que}</small>
    </div>
  );
};

export const Mapas: FC = () => {
  const frame = useCurrentFrame();
  const raiz = useRef<HTMLDivElement>(null);
  const [listo] = useState(() => delayRender("Las fuentes del estilo, la edición a mano y las fotos"));
  const [vista, setVista] = useState<{ edicion: Edicion; clips: Clip[] } | null>(null);

  useLayoutEffect(() => {
    void Promise.all([cargarFuentes(), leerEdicion(staticFile("edicion.json")).then(enVivo), cargarMapa()]).then(([, ed]) => {
      const suyo = conMaterial({ fps: datos.fps, huecos: datos.huecos, clips: datos.clips, videos: datos.videos }, ed);
      setVista({ edicion: ed, clips: conCapas(suyo.clips, ed, datos.duracion).clips });
    });
  }, []);
  useLayoutEffect(() => {
    if (!vista) return;
    // Una foto sin cargar saldría en blanco en su primer cuadro.
    const fotos = [...(raiz.current?.querySelectorAll("img") ?? [])].map((i) => i.decode().catch(() => undefined));
    void Promise.all(fotos).then(() => continueRender(listo));
  }, [vista, listo]);

  const cam = useMemo(() => camaraEn(M.camara, frame), [frame]);
  useLayoutEffect(() => {
    for (const el of raiz.current?.querySelectorAll<HTMLElement>(":scope > [data-f0]") ?? []) {
      const [f0, f1] = [Number(el.dataset.f0), Number(el.dataset.f1)];
      const dentro = frame >= f0 && frame < f1;
      el.style.display = dentro ? "" : "none";
      if (dentro) mover(el, frame - f0, f1 >= datos.duracion ? Infinity : f1 - frame, f1 - f0, cam);
    }
  }, [frame, vista, cam]);

  const apaga = Math.max(0, ...M.velos.map((v) => (frame >= v.f0 - 6 && frame < v.f1 + 8 ? Math.min(tope((frame - v.f0 + 7) / 12), tope((v.f1 + 8 - frame) / 12)) : 0)));
  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  const borroso = entrada?.tipo === "desenfoque" ? 1 - entrada.k : 0;
  return (
    <AbsoluteFill className="ma-marco" data-aspecto={datos.aspecto} data-formato={formato}>
      <style>{css}</style>
      <AbsoluteFill style={{ filter: borroso ? `blur(${borroso * 14}px)` : undefined }}>
        <div ref={raiz} className="ma-cuadro" style={{ width: datos.ancho, height: datos.alto }}>
          {vista ? <Lienzo f={frame} ancho={datos.ancho} alto={datos.alto} /> : null}
          {apaga ? <div className="ma-apaga" style={{ opacity: apaga }} /> : null}
          {vista ? <RelojDelMapa f={frame} /> : null}
          {vista ? <Cuenta f={frame} /> : null}
          {vista ? <Capas clips={vista.clips} /> : null}
        </div>
      </AbsoluteFill>
      {entrada && entrada.tipo !== "desenfoque" ? <Entrada entrada={entrada} /> : null}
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

/** La entrada de una escena elegida a mano: un destello que se apaga o un fundido desde el negro. */
const Entrada: FC<{ entrada: { tipo: "destello" | "fundido"; k: number } }> = ({ entrada }) => {
  const opacidad =
    entrada.tipo === "destello"
      ? interpolate(entrada.k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(entrada.k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: entrada.tipo === "destello" ? "#ffffff" : "#000000", opacity: opacidad }} />;
};
