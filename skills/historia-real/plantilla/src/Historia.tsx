/**
 * Una historia real en Remotion. No se edita a mano: el director (`components/director.py`) la escribe en
 * `src/edicion.json` — cada momento con su suelo, sus dibujos, su material y sus letras, y encima los subtítulos.
 *
 * Un video largo son miles de capas, así que solo se montan las de cerca (`BLOQUE`): las de este tramo y las que entran o
 * salen justo a su lado. Al pasar de tramo la línea de GSAP se arma otra vez con las que quedan. Cada capa se enseña solo
 * en sus cuadros. Antes de montarlas se les funde lo que el Editor cambió (`public/edicion.json` → `capas`: las palabras
 * y el tramo de una letra o de un subtítulo, `conCapas`); una capa movida corre con ella sus animaciones. Los clips van
 * con `OffthreadVideo` en vivo y como imágenes ya sacadas (`_cuadros/`) en el render final, que es varias veces más
 * rápido. Las rutas son de `public/`.
 */
import gsap from "gsap";
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, continueRender, delayRender, getRemotionEnvironment, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import json from "./edicion.json";
import { cambiosDe, conMaterial, sinPerdidos, type ConEncuadre } from "./material";
import { conCapas, corrimiento, entradaEn, leerEdicion, type Edicion, type EntradaFx } from "./edicion";

/** El cuadro que toca de un clip, como imagen: su tramo empieza en el cuadro 0 de su `Sequence`. */
const Cuadros: FC<{ id: string; n: number; alfa: boolean; suyo?: CSSProperties }> = ({ id, n, alfa, suyo }) => {
  const f = Math.min(n - 1, Math.max(0, useCurrentFrame()));
  return <Img src={staticFile(`_cuadros/${id}/${String(f).padStart(5, "0")}.${alfa ? "png" : "jpg"}`)} style={{ width: "100%", height: "100%", objectFit: "cover", ...suyo }} />;
};

type Capa = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string };
type Clip = Capa & { html: string; editable?: boolean; hueco?: string };
type Video = Capa & { src: string; desde: number; velocidad?: number; filtro?: string | null; hueco?: string } & ConEncuadre;
type Escena = { nombre: string; f0: number; f1: number };
/** Las pistas del monitor en vivo y de la línea de tiempo (`sonido` de edicion.json, lo escribe hacer.py):
 *  la voz, la música en loop con su ducking bajo la voz y cada efecto en su golpe. El video final no las
 *  usa —su audio es la mezcla ffmpeg de `audio()`—: los `<Audio>` solo viven en el Player del monitor. */
type Sonido = {
  musica?: { src: string; desde: number; hasta: number; volumen: number; ganancia?: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
type Datos = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  videos: Video[];
  huecos?: unknown;
  pre: string;
  js: string;
  escenas: Escena[];
  audio: string | null;
  sonido?: Sonido;
};

export const datos = json as unknown as Datos;
const S = datos.sonido;

// Las escenas del montaje (datos.escenas) para el monitor en vivo: el motor las publica y Hermit las pone en el carril
// Escenas de la línea de tiempo, donde se pueden elegir para editar su entrada (V8). El `escena` es su id en edicion.json.
if (typeof window !== "undefined") {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = datos.escenas.map((e) => ({
    escena: e.nombre,
    nombre: e.nombre,
    desde: Math.round((e.f0 / datos.fps) * 1000) / 1000,
    hasta: Math.round((e.f1 / datos.fps) * 1000) / 1000,
  }));
}
/** La ganancia de la música en el cuadro `f` (ventanas de 50 ms si `hacer.py` la midió; si no, 1). */
const gananciaMusica = (f: number) => {
  const g = S?.musica?.ganancia;
  if (!g?.length) return 1;
  return g[Math.min(g.length - 1, Math.max(0, Math.floor((f / datos.fps) * 20)))];
};

/** Una ruta de public/ (con su `?v=` si lo trae) como la sirve Remotion; las de fuera, tal cual. */
function ruta(s: string) {
  if (/^(https?:|data:|blob:|\/)/.test(s)) return s;
  const [archivo, version] = s.split("?");
  return staticFile(archivo) + (version ? `?${version}` : "");
}

const conRutas = (html: string) => html.replace(/(\ssrc=")([^"]+)"/g, (_, a: string, s: string) => `${a}${ruta(s)}"`);

/** Las fuentes del estilo viven en public/assets/historia/fonts. */
const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/historia/fonts/${f}`)}")`);

/** En el monitor, un archivo del usuario que ya no está deja ver el del estilo. En el render no: ahí falta de verdad. */
const enVivo = async (ed: Edicion) =>
  getRemotionEnvironment().isRendering
    ? ed
    : sinPerdidos(ed, async (src) => {
        const r = await fetch(staticFile(src));
        void r.body?.cancel();
        return r.ok;
      });

/** Una foto del usuario desenfocada, a un octavo del cuadro, como hace `borrosa` del director con las del estilo. */
async function borrosa(src: string) {
  const img = new Image();
  img.src = ruta(src);
  await img.decode();
  const lienzo = document.createElement("canvas");
  const [w, h] = [Math.round(datos.ancho / 8), Math.round(datos.alto / 8)];
  [lienzo.width, lienzo.height] = [w, h];
  const c = lienzo.getContext("2d")!;
  // Con margen: el desenfoque aclara los bordes de lo que dibuja.
  const k = Math.max((w + 24) / img.naturalWidth, (h + 24) / img.naturalHeight);
  const [a, b] = [img.naturalWidth * k, img.naturalHeight * k];
  c.filter = "blur(4px) saturate(0.4)";
  c.drawImage(img, (w - a) / 2, (h - b) / 2, a, b);
  return lienzo.toDataURL("image/jpeg", 0.9);
}

/** Detrás de un dibujo va la foto más cercana, borrosa (`data-fondo`, su hueco); detrás de una frase, nítida (`data-nitida`).
 *  Si el usuario la cambió, la suya. */
async function conFondos(clips: Clip[], ed: Edicion): Promise<Clip[]> {
  const suyas = new Map<string, string>();
  for (const [id, o] of Object.entries(cambiosDe(datos.huecos, ed))) {
    if (o.tipo !== "foto") continue;
    suyas.set(`nitida="${id}"`, o.src);
    if (clips.some((c) => c.html.includes(`data-fondo="${id}"`))) suyas.set(`fondo="${id}"`, await borrosa(o.src));
  }
  if (!suyas.size) return clips;
  return clips.map((c) => {
    const cual = /data-((?:fondo|nitida)="[^"]+")/.exec(c.html)?.[1];
    const src = cual && suyas.get(cual);
    return src ? { ...c, html: c.html.replace(/(data-(?:fondo|nitida)="[^"]+" src=")[^"]+/, (_, a: string) => a + src) } : c;
  });
}

/** El `style` de una capa, de texto CSS al objeto de React, con su z-index. */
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

/**
 * Cada capa se dibuja con un componente que se llama como su pieza (`material`, `tarjeta`, `subtitulo`…): es lo
 * que el estudio de Hermit dice de lo que se elige en el cuadro.
 */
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

/** Los cuadros que se montan juntos, y los que se adelantan y se quedan a cada lado (lo que tarda en cargar una foto). */
const BLOQUE = 300;
const MARGEN = 45;
/** Lo que se le deja a Chrome para pintar una capa nueva antes de la captura. */
const PINTA_MS = 100;

/** Las capas que se ven en el tramo `bloque`, con su margen. */
const deCerca = <C extends { f0: number; f1: number }>(capas: C[], bloque: number) =>
  capas.filter((c) => c.f0 < (bloque + 1) * BLOQUE + MARGEN && c.f1 > bloque * BLOQUE - MARGEN);

/** Lo de la línea de tiempo que toca a las capas montadas: cada renglón de `js` anima una cosa, por su id. */
const deLaLinea = (js: string, raiz: HTMLElement) =>
  js
    .split("\n")
    .filter((r) => {
      const id = /"#([\w-]+)/.exec(r);
      return !id || raiz.querySelector(`#${CSS.escape(id[1])}`);
    })
    .join("\n");

/**
 * Las capas de un tramo, sin volver a dibujarse: lo que cambia con el cuadro lo pone `Historia` directamente en el DOM.
 * `clips` son las de la edición con lo que el Editor les cambió.
 */
const Capas = memo(({ clips, videos, cuadros }: { clips: Clip[]; videos: Video[]; cuadros?: boolean }) => (
  <>
    {clips.map((c) => {
      const P = pieza(c.pieza);
      return <P key={c.id} id={c.id} className={c.cls} style={estilo(c.style, c.z)} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: conRutas(c.html) }} />;
    })}
    {videos.map((v) => {
      const P = pieza(v.pieza);
      // Un .webm del estilo puede llevar transparencia; uno del usuario va opaco (`con_material.cjs`).
      const alfa = /\.webm$/i.test(v.src) && !v.encuadre;
      const suyo = { filter: v.filtro || undefined, ...v.encuadre };
      return (
        <P key={v.id} id={v.id} className={v.cls} style={estilo(v.style, v.z)} data-f0={v.f0} data-f1={v.f1}>
          {/* Fuera del `Sequence`, que monta lo suyo al llegar: la cámara la busca al armar la línea, mucho antes. */}
          <div className="his-clip">
            <Sequence from={v.f0} durationInFrames={Math.max(1, v.f1 - v.f0)} premountFor={30} showInTimeline={false} name={v.pieza}>
              {/* En el render final los cuadros de cada clip ya están sacados en `_cuadros/<id>/` (`cuadros_render.cjs`). */}
              {v.foto ? (
                <Img src={ruta(v.src)} style={{ width: "100%", height: "100%", ...suyo }} />
              ) : cuadros === true ? (
                <Cuadros id={v.id} n={Math.max(1, v.f1 - v.f0)} alfa={alfa} suyo={suyo} />
              ) : (
                <OffthreadVideo
                  src={ruta(v.src)}
                  trimBefore={v.desde > 0 ? v.desde : undefined}
                  playbackRate={v.velocidad && v.velocidad !== 1 ? v.velocidad : undefined}
                  muted
                  transparent={alfa}
                  style={{ width: "100%", height: "100%", objectFit: "cover", ...suyo }}
                />
              )}
            </Sequence>
          </div>
        </P>
      );
    })}
  </>
));

export const Historia: FC<{ cuadros?: boolean }> = ({ cuadros }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const raiz = useRef<HTMLDivElement>(null);
  const linea = useRef<gsap.core.Timeline | null>(null);
  const montado = useRef<Clip[]>([]);
  const [fuentes] = useState(() => delayRender("Las fuentes del estilo y la edición a mano"));
  // La edición a mano (`public/edicion.json`, V8) con las capas que salen de ella; hasta leerla, nada se monta.
  const [vista, setVista] = useState<{
    edicion: Edicion;
    clips: Clip[];
    videos: Video[];
    corridas: Record<string, number>;
    finales: Record<string, number>;
  } | null>(null);
  const bloque = Math.floor(frame / BLOQUE);
  const clips = useMemo(() => (vista ? deCerca(vista.clips, bloque) : []), [vista, bloque]);
  const videos = useMemo(() => (vista ? deCerca(vista.videos, bloque) : []), [vista, bloque]);

  // Las fuentes y la edición a mano se leen antes de soltar el cuadro: la entrada de escena elegida y las capas
  // cambiadas ya están en el primer fotograma. Si el archivo no está, todo queda por omisión.
  useLayoutEffect(() => {
    const caras = [...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("His"));
    void Promise.all([Promise.all(caras.map((f) => f.load())).catch(() => {}), leerEdicion(staticFile("edicion.json")).then(enVivo)]).then(
      async ([, ed]) => {
        const { clips, videos } = conMaterial(datos, ed);
        setVista({ edicion: ed, ...conCapas(await conFondos(clips, ed), ed, datos.duracion), videos });
      },
    );
  }, []);

  // La línea de tiempo de las capas montadas; se arma otra vez al pasar de tramo. Con `gsap.context`, los `#id` se buscan
  // solo dentro de este video. Lo que anima una capa movida se corre con su inicio y una salida, con su fin
  // (`corrimiento`).
  useLayoutEffect(() => {
    if (!vista) return;
    const ctx = gsap.context(() => {
      new Function("gsap", datos.pre)(gsap);
      const tl = gsap.timeline({ paused: true });
      new Function("gsap", "tl", deLaLinea(datos.js, raiz.current!))(gsap, tl);
      correr(tl, raiz.current!, vista, datos.fps);
      repartir(tl, raiz.current!);
      linea.current = tl;
    }, raiz.current!);
    continueRender(fuentes);
    return () => {
      ctx.revert();
      linea.current = null;
    };
  }, [vista, fuentes, clips, videos]);

  // Cada cuadro: la línea en su tiempo (un pelo después: los tiempos van redondeados a 4 decimales), cada capa visible
  // solo en su tramo y, en el render, esperar a las imágenes que entran.
  useLayoutEffect(() => {
    linea.current?.seek(frame / fps + 1e-4, true);
    // El grano salta a otro sitio cada tres cuadros, siempre los mismos: el video sale igual en cada render.
    const paso = Math.floor(frame / 3);
    raiz.current!.style.setProperty("--his-gx", `${((paso * 37) % 110) - 55}px`);
    raiz.current!.style.setProperty("--his-gy", `${((paso * 53) % 110) - 55}px`);
    const pendientes: HTMLImageElement[] = [];
    // Todo lo recién montado cuenta como nuevo, también lo que ya se veía.
    let nuevas = montado.current !== clips;
    montado.current = clips;
    for (const el of raiz.current!.querySelectorAll<HTMLElement>(":scope > [data-f0]")) {
      const dentro = frame >= Number(el.dataset.f0) && frame < Number(el.dataset.f1);
      if (dentro && el.style.display === "none") nuevas = true;
      el.style.display = dentro ? "" : "none";
      if (dentro) for (const img of el.querySelectorAll("img")) if (!img.complete) pendientes.push(img);
    }
    if (!nuevas && !pendientes.length) return;
    const espera = delayRender("Las imágenes del cuadro");
    const cargada = (img: HTMLImageElement) =>
      new Promise((listo) => {
        img.addEventListener("load", listo, { once: true });
        img.addEventListener("error", listo, { once: true });
      });
    // Con una capa recién puesta, Chrome puede dar la captura con parte del cuadro aún sin pintar: con la máquina ocupada
    // salía en blanco 1 de cada 5. Se cuenta desde que empieza a dibujarla; si una pestaña no dibuja, no se queda esperando.
    const pintado = () =>
      new Promise((listo) => {
        requestAnimationFrame(() => setTimeout(listo, PINTA_MS));
        setTimeout(listo, 1000);
      });
    void Promise.all(pendientes.map(cargada))
      .then(pintado)
      .then(() => continueRender(espera));
  }, [frame, fps, vista, clips, videos]);

  // La entrada elegida a mano para la escena que toca (`public/edicion.json`): el desenfoque, el destello o el
  // fundido se suman al corte de siempre, sin tocar la línea GSAP de los textos.
  const entrada = vista ? entradaEn(frame, datos.escenas, vista.edicion) : null;
  return (
    <AbsoluteFill style={{ background: "#000", filter: desenfoque(entrada) }}>
      <style>{css}</style>
      <AbsoluteFill style={{ isolation: "isolate" }}>
        <div ref={raiz} className="his-frame" style={{ width: datos.ancho, height: datos.alto }}>
          {vista ? <Capas clips={clips} videos={videos} cuadros={cuadros} /> : null}
        </div>
      </AbsoluteFill>
      {entrada ? <Entrada entrada={entrada} /> : null}
      {/* Las pistas del sonido, cada una en su carril de la línea de tiempo; showInTimeline=false para que
          no se lean como escenas. Si la edición no trae `sonido` (una vieja), queda la mezcla única de `audio`. */}
      {S ? (
        <>
          {S.voz && (
            <Sequence from={S.voz.desde} durationInFrames={Math.max(1, S.voz.hasta - S.voz.desde)} name="Voz" showInTimeline={false}>
              <Audio src={ruta(S.voz.src)} name="Voz" volume={S.voz.volumen} />
            </Sequence>
          )}
          {S.musica && (
            <Sequence from={S.musica.desde} durationInFrames={Math.max(1, S.musica.hasta - S.musica.desde)} name="Música" showInTimeline={false}>
              <Audio src={ruta(S.musica.src)} name="Música" loop loopVolumeCurveBehavior="extend"
                volume={(f) => S.musica!.volumen * gananciaMusica(f)} />
            </Sequence>
          )}
          {S.sfx?.map((s, i) => (
            <Sequence key={`sfx-${i}`} from={s.desde} durationInFrames={Math.max(1, s.hasta - s.desde)} showInTimeline={false}>
              <Audio src={ruta(s.src)} volume={s.volumen} />
            </Sequence>
          ))}
        </>
      ) : (
        datos.audio && <Audio src={ruta(datos.audio)} />
      )}
      {datos.escenas.map((e, i) => (
        <Sequence key={i} from={e.f0} durationInFrames={Math.max(1, e.f1 - e.f0)} name={e.nombre} layout="none">
          {null}
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** Corre cada animación de la línea cuyo objetivo está dentro de una capa que el Editor movió o recortó, lo que diga
 *  `corrimiento` (`edicion.ts`, igual en los cinco estilos con capas editables): la entrada, el karaoke y lo demás van
 *  con su inicio; una salida (la que apaga la capa), con su fin. Así no se apaga antes de tiempo si se alarga, ni se
 *  corta sin apagarse si se acorta. */
function correr(
  tl: gsap.core.Timeline,
  raiz: HTMLElement,
  cambios: { corridas: Record<string, number>; finales: Record<string, number> },
  fps: number,
) {
  for (const id of new Set([...Object.keys(cambios.corridas), ...Object.keys(cambios.finales)])) {
    const capa = raiz.querySelector(`#${CSS.escape(id)}`);
    if (!capa) continue;
    for (const tw of tl.getChildren(false, true, false)) {
      const df = corrimiento(tw.vars, id, cambios);
      if (df && tw.targets().some((t: unknown) => t instanceof Element && capa.contains(t)))
        tw.startTime(Math.max(0, tw.startTime() + df / fps));
    }
  }
}

/** Las palabras de más de una línea del karaoke cambiada (las copias `data-de` de `conCapas`): la pieza copiada se
 *  enciende y se apaga una vez, y su tramo se reparte a partes iguales entre ella y sus copias, en orden. Si no es así
 *  (otra animación), las copias hacen lo mismo que ella a la vez. */
function repartir(tl: gsap.core.Timeline, raiz: HTMLElement) {
  const grupos = new Map<Element, Element[]>();
  for (const copia of raiz.querySelectorAll("[data-de]")) {
    const de = copia.getAttribute("data-de") ?? "";
    const fuente = copia.parentElement?.querySelector(`#${CSS.escape(de)}`);
    if (fuente) grupos.set(fuente, [...(grupos.get(fuente) ?? []), copia]);
  }
  for (const [fuente, copias] of grupos) {
    const tws = tl
      .getChildren(false, true, false)
      .filter((tw) => tw.targets().includes(fuente))
      .sort((a, b) => a.startTime() - b.startTime());
    if (tws.length === 2) {
      const [enciende, apaga] = tws;
      const ini = enciende.startTime();
      const d = (apaga.startTime() - ini) / (copias.length + 1);
      apaga.startTime(ini + d);
      copias.forEach((c, j) => {
        tl.set(c, { ...enciende.vars }, ini + (j + 1) * d);
        tl.set(c, { ...apaga.vars }, ini + (j + 2) * d);
      });
    } else for (const tw of tws) for (const c of copias) tl.set(c, { ...tw.vars }, tw.startTime());
  }
}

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
