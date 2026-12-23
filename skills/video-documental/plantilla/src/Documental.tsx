/**
 * La edición documental en Remotion. No se edita a mano: el director (`components/director.py`) la escribe en
 * `edicion.json` con los dispositivos de la skill (`ev1_devices.py`, `ev1_more.py`), que dejan cada capa como HTML con su
 * tramo de cuadros y toda la animación como una línea de tiempo de GSAP. Aquí cada capa se enseña solo en su tramo, la
 * línea se lleva al cuadro que toca y los clips de video van con `OffthreadVideo`, para que el render los tenga cuadro a
 * cuadro; en el render final van como imágenes ya sacadas (`Cuadros`), que es varias veces más rápido.
 *
 * El mismo archivo es la declaración del Editor (docs/agents/editor-declaracion.md): cada capa lleva su `pieza` del
 * contrato, y lo que solo lee el Editor (`subtitulos`, las pistas de `sonido`) no cambia el cuadro.
 *
 * Así lo que se midió en las referencias (la skill venía para HyperFrames) se ve igual en el monitor de Hermit, en vivo,
 * y en el render. Las rutas son de `public/`.
 */
import gsap from "gsap";
import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type FC, type HTMLAttributes } from "react";
import { AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import json from "./edicion.json";
import { entradaEn, leerEdicion, type Edicion } from "./edicion";

/** El cuadro que toca de un clip, como imagen: su tramo empieza en el cuadro 0 de su `Sequence`. */
const Cuadros: FC<{ id: string; n: number; alfa: boolean }> = ({ id, n, alfa }) => {
  const f = Math.min(n - 1, Math.max(0, useCurrentFrame()));
  return <Img src={staticFile(`_cuadros/${id}/${String(f).padStart(5, "0")}.${alfa ? "png" : "jpg"}`)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />;
};

type Capa = { id: string; f0: number; f1: number; z: number; cls: string; style: string; pieza: string };
type Clip = Capa & { html: string };
type Video = Capa & { src: string; desde: number };
/** Las pistas del monitor en vivo y de la línea de tiempo (`sonido` de edicion.json, lo escribe el director):
 *  la voz, la cama (si hay canción) y cada efecto en su golpe. El video final no las usa —se renderiza mudo y su
 *  audio es la mezcla `sonido.wav` de `sonido.py`—: los `<Audio>` solo viven en el Player del monitor. Una edición
 *  de antes trae en `voz` la voz y la cama juntas, y ninguna `musica`. */
type Sonido = {
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  musica?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
type Escena = { nombre: string; f0: number; f1: number };
type Datos = {
  titulo: string;
  fps: number;
  ancho: number;
  alto: number;
  duracion: number;
  css: string;
  clips: Clip[];
  videos: Video[];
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

/** Una ruta de public/ (con su `?v=` si lo trae) como la sirve Remotion; las de fuera, tal cual. */
function ruta(s: string) {
  if (/^(https?:|data:|blob:|\/)/.test(s)) return s;
  const [archivo, version] = s.split("?");
  return staticFile(archivo) + (version ? `?${version}` : "");
}

const conRutas = (html: string) => html.replace(/(\ssrc=")([^"]+)"/g, (_, a: string, s: string) => `${a}${ruta(s)}"`);

/** Las fuentes del estilo viven en public/assets/ev1/fonts. */
const css = datos.css.replace(/url\("fonts\/([^"]+)"\)/g, (_, f: string) => `url("${staticFile(`assets/ev1/fonts/${f}`)}")`);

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
 * Cada capa se dibuja con un componente que se llama como su pieza, la del contrato del Editor (`texto`, `subtitulo`,
 * `material` o `adorno`, docs/agents/editor-declaracion.md): es lo que el estudio de Hermit dice de lo que se elige en
 * el cuadro. Una edición de antes trae el nombre de su dispositivo (`tile_reveal`, `broll`…). El nombre no cambia el
 * cuadro: el componente es un `div`.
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

/**
 * Todas las capas, montadas siempre (GSAP las busca por su id al armar la línea) y sin volver a dibujarse: lo que cambia
 * con el cuadro lo pone `Documental` directamente en el DOM.
 */
const Capas = memo(({ cuadros }: { cuadros?: boolean }) => (
  <>
    {datos.clips.map((c) => {
      const P = pieza(c.pieza);
      return <P key={c.id} id={c.id} className={c.cls} style={estilo(c.style, c.z)} data-f0={c.f0} data-f1={c.f1} dangerouslySetInnerHTML={{ __html: conRutas(c.html) }} />;
    })}
    {datos.videos.map((v) => {
      const P = pieza(v.pieza);
      return (
        <P key={v.id} id={v.id} className={v.cls} style={estilo(v.style, v.z)} data-f0={v.f0} data-f1={v.f1}>
          <Sequence from={v.f0} durationInFrames={Math.max(1, v.f1 - v.f0)} premountFor={30} showInTimeline={false} name={v.pieza}>
            {/* En el render final (`terminar.py`, `--props={"cuadros":true}`) los cuadros de cada clip ya están sacados en
                `_cuadros/<id>/` (`cuadros_render.cjs`); en el monitor en vivo llegan como props de React, sin inputProps. */}
            {cuadros === true ? (
              <Cuadros id={v.id} n={Math.max(1, v.f1 - v.f0)} alfa={/\.webm$/i.test(v.src)} />
            ) : (
              <OffthreadVideo
                src={ruta(v.src)}
                trimBefore={v.desde > 0 ? v.desde : undefined}
                muted
                transparent={/\.webm$/i.test(v.src)}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}
          </Sequence>
        </P>
      );
    })}
  </>
));

export const Documental: FC<{ cuadros?: boolean }> = ({ cuadros }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const raiz = useRef<HTMLDivElement>(null);
  const linea = useRef<gsap.core.Timeline | null>(null);
  const [fuentes] = useState(() => delayRender("Las fuentes del estilo"));
  const [edicion, setEdicion] = useState<Edicion>({});

  // La línea de tiempo, una vez. Con `gsap.context`, los `#id` se buscan solo dentro de este video: el estudio de Hermit
  // monta otro reproductor del mismo video, escondido, para recorrerlo.
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      new Function("gsap", datos.pre)(gsap);
      const tl = gsap.timeline({ paused: true });
      new Function("gsap", "tl", datos.js)(gsap, tl);
      linea.current = tl;
    }, raiz.current!);
    const caras = [...document.fonts].filter((f) => f.family.replace(/["']/g, "").startsWith("EV1"));
    // Las fuentes y la edición a mano (`public/edicion.json`, V8) se leen antes de soltar el cuadro: la entrada de
    // escena elegida ya está puesta en el primer fotograma. Si el archivo no está, todo queda por omisión.
    Promise.all([Promise.all(caras.map((f) => f.load())).catch(() => {}), leerEdicion()])
      .then(([, ed]) => {
        setEdicion(ed);
        continueRender(fuentes);
      });
    return () => {
      ctx.revert();
      linea.current = null;
    };
  }, [fuentes]);

  // Cada cuadro: la línea en su tiempo (un pelo después: los tiempos de los dispositivos van redondeados a 4 decimales y
  // 2/30 queda en 0.0667, que si no caería en el cuadro siguiente), cada capa visible solo en su tramo y, en el render,
  // esperar a las imágenes que entran.
  useLayoutEffect(() => {
    linea.current?.seek(frame / fps + 1e-4, true);
    const pendientes: HTMLImageElement[] = [];
    for (const el of raiz.current!.querySelectorAll<HTMLElement>(":scope > [data-f0]")) {
      const dentro = frame >= Number(el.dataset.f0) && frame < Number(el.dataset.f1);
      el.style.display = dentro ? "" : "none";
      if (dentro) for (const img of el.querySelectorAll("img")) if (!img.complete) pendientes.push(img);
    }
    if (!pendientes.length) return;
    const espera = delayRender("Las imágenes del cuadro");
    const cargada = (img: HTMLImageElement) =>
      new Promise((listo) => {
        img.addEventListener("load", listo, { once: true });
        img.addEventListener("error", listo, { once: true });
      });
    void Promise.all(pendientes.map(cargada)).then(() => continueRender(espera));
  }, [frame, fps]);

  // La entrada elegida a mano para la escena que toca (`public/edicion.json`): el desenfoque, el destello o el
  // fundido se suman al corte de siempre, sin tocar la línea GSAP de los dispositivos.
  const entrada = entradaEn(frame, datos.escenas, edicion);
  const borroso = entrada?.tipo === "desenfoque" ? 1 - entrada.k : 0;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <style>{css}</style>
      {/* En vertical (1080×1920), .ev1-vertical cambia el tamaño del cuadro y los subtítulos de tokens.css. */}
      <AbsoluteFill style={{ filter: borroso ? `blur(${borroso * 14}px)` : undefined }}>
        <div ref={raiz} className={datos.alto > datos.ancho ? "ev1-frame ev1-vertical" : "ev1-frame"} style={{ width: datos.ancho, height: datos.alto }}>
          <Capas cuadros={cuadros} />
        </div>
      </AbsoluteFill>
      {entrada && entrada.tipo !== "desenfoque" ? <Entrada entrada={entrada} /> : null}
      {/* Las pistas del sonido, cada una en su carril de la línea de tiempo; showInTimeline=false para que
          no se lean como escenas (las escenas son las secuencias con nombre de abajo). Si la edición no trae
          `sonido` (una vieja), queda la mezcla única de `audio`. */}
      {S ? (
        <>
          {S.voz && (
            <Sequence from={S.voz.desde} durationInFrames={Math.max(1, S.voz.hasta - S.voz.desde)} name="Voz" showInTimeline={false}>
              <Audio src={ruta(S.voz.src)} name="Voz" volume={S.voz.volumen} />
            </Sequence>
          )}
          {S.musica && (
            <Sequence from={S.musica.desde} durationInFrames={Math.max(1, S.musica.hasta - S.musica.desde)} name="Música" showInTimeline={false}>
              <Audio src={ruta(S.musica.src)} name="Música" volume={S.musica.volumen} />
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

/** La entrada de una escena elegida a mano: un destello que se apaga o un fundido desde el negro. */
const Entrada: FC<{ entrada: { tipo: "destello" | "fundido"; k: number } }> = ({ entrada }) => {
  const opacidad =
    entrada.tipo === "destello"
      ? interpolate(entrada.k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(entrada.k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: entrada.tipo === "destello" ? "#ffffff" : "#000000", opacity: opacidad }} />;
};
