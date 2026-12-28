/**
 * El montaje de «Video con tu material». No se edita a mano: `hacer.py` escribe `montaje.json` con las escenas ya
 * medidas en cuadros (cada foto o video del usuario, sus títulos y el orden). Aquí cada escena se dibuja en su tramo,
 * con fundido con la vecina, paneo lento en las fotos, tarjetas de apertura y cierre, y títulos que entran palabra a
 * palabra en Archivo Black. Con voz narrada, sus subtítulos van encima de todo. Antes de dibujar se lee lo que el Editor
 * cambió (`public/edicion.json`: las palabras y el tramo de cada texto y de cada línea, y la entrada de cada escena,
 * `edicion.ts`; y la foto o el clip que puso en lugar de otro, `material.ts`); sin cambios, todo se dibuja igual. El sonido va dentro de la composición como pistas propias — la música en
 * loop con sus fundidos y el ducking bajo la voz (ventana a ventana, la calcula `hacer.py`), la voz en
 * su `voz_desde` y los efectos del kit en los cortes — así el motor en vivo lo oye y la línea de tiempo
 * las muestra por separado. `terminar.py` solo masteriza el audio del render.
 */
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, Easing, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, continueRender, delayRender, getRemotionEnvironment } from "remotion";
import { Fragment, createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties, type FC } from "react";
import { cambiosDeCapas, entradaEn, leerEdicion, lineasConCapas, lugaresDelCollage, momentoDe, vigilarEdicion, type CambioDeTexto, type CapaHtml, type Edicion, type EntradaFx, type LineaPropia } from "./edicion";
import { conMaterial, sinPerdidos, type ConEncuadre } from "./material";
import datos from "./montaje.json";

type Foto = { src: string; pie?: string; material?: string };
type Escena =
  | { id?: string; tipo: "plano"; nombre: string; src: string; video: boolean; material?: string; mov: string; titulo?: string; subtitulo?: string; desde: number; hasta: number }
  | { id?: string; tipo: "collage"; nombre: string; fotos: Foto[]; titulo?: string; subtitulo?: string; desde: number; hasta: number }
  | { id?: string; tipo: "tarjeta"; nombre: string; variante: "intro" | "cierre"; titulo: string; subtitulo?: string; kicker?: string; desde: number; hasta: number };

/** Los subtítulos de la voz, medidos palabra a palabra por `hacer.py` (segundos del video), y las medidas de su letra en
 *  px. Un montaje de antes, o uno sin voz, no los trae. */
type Subs = {
  letra: number; margen: number; espaciado: number; contorno: number; sombra: number;
  lineas: LineaPropia[];
};

/** Cada foto y cada video que el Editor deja cambiar por otro, con su `hueco`: la fila que lee `conMaterial`. */
type Material = { id: string; f0: number; src: string; desde: number; hueco: string };

/** `capas`: los textos y las líneas que el Editor deja cambiar, las mismas de la declaración. Un montaje de antes no las
 *  trae, y nada cambia en él; tampoco el `material` ni los `huecos`. */
const D = datos as { ancho: number; alto: number; fps: number; duracion: number; acento: string; escenas: Escena[]; subtitulos?: Subs; capas?: CapaHtml[]; material?: Material[]; huecos?: unknown };
type Sonido = {
  musica?: { src: string; volumen: number; ganancia: number[] };
  voz?: { src: string; desde: number; hasta: number; volumen: number };
  sfx?: { src: string; desde: number; hasta: number; volumen: number }[];
};
const S = (datos as { sonido?: Sonido }).sonido;
const { W, H, FPS } = { W: D.ancho, H: D.alto, FPS: D.fps };
const VERTICAL = H > W;
/** La ganancia de la música en el cuadro `f`: `hacer.py` la mide por ventanas de 50 ms (fundidos y
 *  ducking bajo la voz). Con `loopVolumeCurveBehavior="extend"` el frame que recibe el callback es el
 *  del video, no el de la vuelta de la canción. */
const gananciaMusica = (f: number) => {
  const g = S?.musica?.ganancia;
  if (!g?.length) return 1;
  return g[Math.min(g.length - 1, Math.max(0, Math.floor((f / FPS) * 20)))];
};
/** El fundido entre escenas, en cuadros (~0,33 s): la que sale se apaga en su último tramo y la que entra se
 *  enciende en el primero, con las dos a la vez. */
const F = 10;

/** Las escenas del montaje para el monitor en vivo: el motor las publica y Hermit las pone en el carril Escenas de la
 *  línea de tiempo, donde se pueden elegir. El nombre lo puso `hacer.py` al medir el montaje (montaje.json). */
if (typeof window !== "undefined") {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = D.escenas.map((e) => ({
    escena: e.nombre,
    nombre: e.nombre,
    desde: Math.round((e.desde / FPS) * 1000) / 1000,
    hasta: Math.round((e.hasta / FPS) * 1000) / 1000,
  }));
}

const css = `
@font-face { font-family: "Archivo Black"; src: url("${staticFile("assets/fonts/ArchivoBlack-Regular.ttf")}") format("truetype"); }
@font-face { font-family: "Varela Round"; src: url("${staticFile("assets/fonts/VarelaRound-Regular.ttf")}") format("truetype"); }
.grano {
  position: absolute; inset: -120px; pointer-events: none; opacity: .05;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>");
  animation: grano .8s steps(4) infinite;
}
@keyframes grano {
  0% { transform: translate(0, 0); } 25% { transform: translate(-38px, 24px); }
  50% { transform: translate(26px, -30px); } 75% { transform: translate(-18px, -14px); }
  100% { transform: translate(0, 0); }
}
`;

/** Lo que el Editor cambió de cada texto, por el id de su capa. */
const Cambios = createContext<Record<string, CambioDeTexto>>({});

/** Lo que el usuario puso en lugar de una foto o un video, por el id de su fila de `material`. */
const Suyos = createContext<Record<string, Material & ConEncuadre>>({});

/** Una foto o un video, el del plan o el que puso el usuario: el suyo va con su encuadre, sin sonido y desde su segundo.
 *  `estilo` es el del sitio, con su movimiento. */
const Medio: FC<{ material?: string; src: string; video?: boolean; estilo: CSSProperties }> = ({ material, src, video = false, estilo }) => {
  const suyo = useContext(Suyos)[material ?? ""];
  if (!suyo) return video ? <OffthreadVideo src={staticFile(src)} muted style={estilo} /> : <Img src={staticFile(src)} style={estilo} />;
  const con = { ...estilo, ...suyo.encuadre };
  if (suyo.foto) return <Img src={staticFile(suyo.src)} style={con} />;
  return <OffthreadVideo src={staticFile(suyo.src)} trimBefore={suyo.desde > 0 ? suyo.desde : undefined} muted style={con} />;
};

/** Lo cambiado del texto `campo` de una escena y cuándo se dibuja en el cuadro `f` del video. */
const useTexto = (e: Escena, campo: string, f: number) => {
  const cambio = useContext(Cambios)[`${e.id}-${campo}`];
  return { cambio, ...momentoDe(cambio, e, f, F) };
};

/** Los renglones de un texto: los que escribió el usuario, si lo cambió. El del estilo va `seguido`. */
const seguido = (t?: string) => (t ?? "").replace(/\s+/g, " ").trim();
const renglones = (t: string) => t.split("\n");
const ConSaltos: FC<{ texto: string }> = ({ texto }) => (
  <>
    {renglones(texto).map((l, i) => (
      <Fragment key={i}>
        {i > 0 && <br />}
        {l}
      </Fragment>
    ))}
  </>
);

/** Un título que entra palabra a palabra: cada una sube y aparece con su resorte, escalonada. `encima`: si se dibuja la
 *  copia que va sobre las escenas, con el título o el subtítulo cuyo tramo sale del de la suya; el que no toca guarda su
 *  sitio sin verse, para que el otro no se mueva. */
const Titulo: FC<{ e: Extract<Escena, { tipo: "plano" | "collage" }>; f: number; encima?: boolean }> = ({ e, f, encima = false }) => {
  const t = useTexto(e, "titulo", f);
  const st = useTexto(e, "subtitulo", f);
  const nuevo = t.cambio?.textos.titulo;
  const nuevoSub = st.cambio?.textos.subtitulo;
  const texto = nuevo?.texto ?? seguido(e.titulo);
  const subtitulo = nuevoSub?.texto ?? seguido(e.subtitulo);
  if (!texto && !subtitulo) return null;
  if (encima && ![t, st].some((m) => m.encima && m.visible)) return null;
  const lineas = renglones(texto).map((l) => l.split(/\s+/).filter(Boolean));
  const total = lineas.flat().length;
  // El marcador es de la última palabra del título: si no cupo, no se dibuja ni en ella ni en otra.
  const conMarcador = total > 1 && !nuevo?.cortado;
  const salidaDe = ({ local, dur }: { local: number; dur: number }) =>
    interpolate(Math.max(0, local - (dur - 14)), [0, 14], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  // Los dos a la vez se apagan juntos; si el Editor movió uno, cada uno con su fin.
  const juntos = t.local === st.local && t.dur === st.dur;
  const verse = (m: typeof t): CSSProperties => ({
    ...(m.visible && m.encima === encima ? {} : { visibility: "hidden" }),
    ...(juntos ? {} : { opacity: salidaDe(m) }),
  });
  let i = -1;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: VERTICAL ? "17%" : "9%", textAlign: "center", opacity: juntos ? salidaDe(t) : 1, padding: "0 6%" }}>
      {total > 0 && (
        <div style={{ fontFamily: '"Archivo Black", sans-serif', fontSize: VERTICAL ? 78 : 84, lineHeight: 1.04, color: "#fff", letterSpacing: "0.5px", ...nuevo?.letra, ...verse(t) }}>
          {lineas.map((palabras, r) => (
            <Fragment key={r}>
              {r > 0 && <br />}
              {palabras.map((p) => {
                i++;
                const s = spring({ frame: t.local - 6 - i * 3, fps: FPS, config: { damping: 200, stiffness: 120 } });
                const entra = { display: "inline-block", margin: "0 0.28em", opacity: Math.min(1, s * 1.4), transform: `translateY(${(1 - s) * 46}px) rotate(${(1 - s) * -2}deg)`, textShadow: "0 3px 0 rgba(0,0,0,.5), 0 10px 34px rgba(0,0,0,.65), -2px -2px 0 rgba(0,0,0,.6), 2px -2px 0 rgba(0,0,0,.6), -2px 2px 0 rgba(0,0,0,.6), 2px 2px 0 rgba(0,0,0,.6)" } as CSSProperties;
                // La última palabra lleva el golpe: marcador de acento que barre detrás, como en los recaps.
                if (conMarcador && i === total - 1) {
                  const m = spring({ frame: t.local - 6 - i * 3 - 2, fps: FPS, config: { damping: 16, stiffness: 160 } });
                  return (
                    <span key={i} style={entra}>
                      <span style={{ position: "relative", display: "inline-block", padding: "0 .14em" }}>
                        <span style={{ position: "absolute", left: "-4%", right: "-4%", top: "-12%", bottom: "-24%", background: D.acento, borderRadius: 14, transform: `scaleX(${m})`, transformOrigin: "0% 50%", rotate: "-1deg" }} />
                        <span style={{ position: "relative", color: "#0b0f14" }}>{p}</span>
                      </span>
                    </span>
                  );
                }
                return <span key={i} style={entra}>{p}</span>;
              })}
            </Fragment>
          ))}
        </div>
      )}
      {subtitulo && (
        <div style={{ marginTop: 14, fontFamily: '"Varela Round", sans-serif', fontSize: 34, fontWeight: 700, color: "rgba(255,255,255,.92)", textShadow: "0 2px 12px rgba(0,0,0,.7)", ...nuevoSub?.letra, ...verse(st) }}>
          <ConSaltos texto={subtitulo} />
        </div>
      )}
    </div>
  );
};

/** La foto o el video a pantalla completa, con su paneo lento (Ken Burns) según `mov`, con ease y una
 *  micro-rotación que lo despega del movimiento mecánico lineal. `i` da variedad de giro por escena. */
const Plano: FC<{ e: Extract<Escena, { tipo: "plano" }>; f: number; local: number; dur: number; i: number }> = ({ e, f, local, dur, i }) => {
  const p = Easing.inOut(Easing.cubic)(Math.min(1, local / Math.max(1, dur)));
  const zoom = e.mov === "alejar" ? interpolate(p, [0, 1], [1.15, 1.0]) : interpolate(p, [0, 1], [1.0, 1.18]);
  const cx = e.mov === "izquierda" ? interpolate(p, [0, 1], [2.5, -2.5]) : e.mov === "derecha" ? interpolate(p, [0, 1], [-2.5, 2.5]) : 0;
  const cy = e.mov === "arriba" ? interpolate(p, [0, 1], [2, -2]) : e.mov === "abajo" ? interpolate(p, [0, 1], [-2, 2]) : 0;
  const giro = interpolate(p, [0, 1], [0, (i % 2 === 0 ? 1 : -1) * (e.mov === "alejar" ? -1.3 : 1.3)]);
  const estilo: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", transform: `translate(${cx}%, ${cy}%) scale(${zoom}) rotate(${giro}deg)` };
  return (
    <AbsoluteFill style={{ background: "#000", overflow: "hidden" }}>
      <Medio material={e.material} src={e.src} video={e.video} estilo={estilo} />
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(0,0,0,.6), rgba(0,0,0,0) 42%)" }} />
      <Titulo e={e} f={f} />
    </AbsoluteFill>
  );
};

const LUGARES = lugaresDelCollage(VERTICAL);

/** La caja donde cae la pila de fotos, y el lugar de la foto `i` en ella; `s`, de 0 (arriba, sin caer) a 1. */
const PILA: CSSProperties = { position: "absolute", left: "4%", right: "4%", top: VERTICAL ? "14%" : "8%", bottom: VERTICAL ? "36%" : "24%" };
const enLaPila = (i: number, n: number, local: number, s: number): CSSProperties => {
  const lugares = LUGARES[Math.min(4, n)] ?? LUGARES[4];
  const [x, y, giro] = lugares[i % lugares.length];
  const flot = Math.sin((local + i * 17) / 34) * 1.4;
  return {
    position: "absolute",
    left: `${x}%`,
    top: `${y}%`,
    width: VERTICAL ? "38%" : "27%",
    aspectRatio: VERTICAL ? "4/5" : "16/10",
    transform: `translateY(${(1 - s) * -160}px) rotate(${giro + flot + (1 - s) * giro * 2.2}deg) scale(${0.9 + s * 0.1})`,
  };
};
const PAPEL = "#f4f1ea";

/** El pie de la foto `n`, escrito en el borde de abajo de su marco. Si su tramo sale del de su escena (`encima`), va sobre
 *  las escenas en su tira de papel, sin la foto. */
const Pie: FC<{ e: Extract<Escena, { tipo: "collage" }>; n: number; f: number; encima?: boolean }> = ({ e, n, f, encima = false }) => {
  const p = useTexto(e, `pie-${n + 1}`, f);
  const nuevo = p.cambio?.textos.pie;
  const texto = nuevo?.texto ?? e.fotos[n].pie;
  if (!texto || !p.visible || p.encima !== encima) return null;
  const pie = (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 7, textAlign: "center", fontFamily: '"Varela Round", sans-serif', fontSize: VERTICAL ? 19 : 21, fontWeight: 700, color: "#3a3f45" }}>
      {nuevo ? <div style={nuevo.letra}><ConSaltos texto={texto} /></div> : texto}
    </div>
  );
  if (!encima) return pie;
  return (
    <div style={PILA}>
      <div style={enLaPila(n, e.fotos.length, f - Math.max(0, e.desde - F), 1)}>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: VERTICAL ? 30 : 34, background: PAPEL, boxShadow: "0 4px 14px rgba(0,0,0,.4)" }} />
        {pie}
      </div>
    </div>
  );
};

/** Las fotos en marcos, como un collage que cae escalonado y flota despacio. */
const Collage: FC<{ e: Extract<Escena, { tipo: "collage" }>; f: number; local: number }> = ({ e, f, local }) => (
  <AbsoluteFill style={{ background: "radial-gradient(120% 90% at 50% 30%, #1a222b 0%, #0b0f14 70%)", overflow: "hidden" }}>
    <div style={PILA}>
      {e.fotos.map((foto, i) => {
        const s = spring({ frame: local - 4 - i * 5, fps: FPS, config: { damping: 14, stiffness: 90, mass: 0.9 } });
        return (
          <div key={i} style={{
            ...enLaPila(i, e.fotos.length, local, s),
            background: PAPEL,
            padding: VERTICAL ? "10px 10px 30px" : "12px 12px 34px",
            boxShadow: "0 24px 60px rgba(0,0,0,.55), 0 4px 14px rgba(0,0,0,.4)",
            opacity: Math.min(1, s * 1.6),
          }}>
            <Medio material={foto.material} src={foto.src} estilo={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            <Pie e={e} n={i} f={f} />
          </div>
        );
      })}
    </div>
    <Titulo e={e} f={f} />
  </AbsoluteFill>
);

/** La tarjeta de apertura o de cierre: fondo sobrio, filete de acento y el título grande, un renglón por palabra (los
 *  que escriba el usuario, si lo cambió). Si su tramo sale del de su escena, la tarjeta entera va `encima` de las demás,
 *  con el mismo fundido, y en su escena queda solo el fondo. */
const Tarjeta: FC<{ e: Extract<Escena, { tipo: "tarjeta" }>; f: number; encima?: boolean }> = ({ e, f, encima = false }) => {
  const t = useTexto(e, "tarjeta", f);
  const { kicker, titulo, subtitulo } = t.cambio?.textos ?? {};
  const cierre = e.variante === "cierre";
  const s = spring({ frame: t.local - 2, fps: FPS, config: { damping: 18, stiffness: 80 } });
  const palabras = titulo ? renglones(titulo.texto) : e.titulo.split(/\s+/);
  const antetitulo = kicker?.texto ?? seguido(e.kicker);
  const debajo = subtitulo?.texto ?? seguido(e.subtitulo);
  if (encima && !(t.encima && t.visible)) return null;
  // Sobre las escenas entra y sale con el fundido de las tarjetas; dentro de la suya, el fundido es de la escena, y si el
  // Editor le cambió el fin, lo que dice se va con él.
  const sale = Math.min(1, (t.dur - t.local) / F);
  const op = encima ? Math.max(0, Math.min(1, t.local / F, sale)) : undefined;
  const dice = !encima && t.cambio?.finMovido ? Math.max(0, sale) : 1;
  return (
    <AbsoluteFill style={{ background: cierre ? "#0b0f14" : "radial-gradient(100% 80% at 50% 38%, #16202a 0%, #0b0f14 75%)", alignItems: "center", justifyContent: "center", opacity: op }}>
      {t.visible && t.encima === encima && (
        <>
          <div style={{ width: "34%", height: 5, borderRadius: 3, background: D.acento, transform: `scaleX(${s})`, transformOrigin: "50% 50%", marginBottom: VERTICAL ? 44 : 36, opacity: s * dice }} />
          {antetitulo && (
            <div style={{ fontFamily: '"Varela Round", sans-serif', fontSize: 30, fontWeight: 700, letterSpacing: "0.42em", color: D.acento, textTransform: "uppercase", marginBottom: 22, ...(kicker && { textAlign: "center", ...kicker.letra }), opacity: Math.min(1, s * 1.5) * dice }}>
              <ConSaltos texto={antetitulo} />
            </div>
          )}
          <div style={{ textAlign: "center", padding: "0 8%", opacity: Math.min(1, s * 1.5) * dice, transform: `translateY(${(1 - s) * 26}px)` }}>
            <div style={{ fontFamily: '"Archivo Black", sans-serif', fontSize: VERTICAL ? 96 : 88, lineHeight: 1.05, color: "#fff", textShadow: "0 4px 0 rgba(0,0,0,.4), 0 18px 50px rgba(0,0,0,.6)", ...titulo?.letra }}>
              {palabras.filter(Boolean).map((p, i) => (
                <span key={i} style={{ display: "block" }}>{p}</span>
              ))}
            </div>
            {debajo && (
              <div style={{ marginTop: 26, fontFamily: '"Varela Round", sans-serif', fontSize: 36, fontWeight: 700, color: "rgba(255,255,255,.85)", ...subtitulo?.letra }}>
                <ConSaltos texto={debajo} />
              </div>
            )}
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

/** La letra de los subtítulos se ve como la quemaba `subtitulos.py` (ASS, con libass). `letra` es el alto entero de la
 *  fuente, que en Varela Round son 1,311 em: 1,025 sobre la línea base y 0,286 debajo. El navegador cuenta 0,918 y 0,286,
 *  y reparte lo que le sobra al renglón a los dos lados: la línea baja esa mitad para quedar a la misma altura. */
const ALTO_VARELA = 1.311;
const BAJA_VARELA = (ALTO_VARELA - (0.918 + 0.286)) / 2;

/** Las líneas de subtítulos que suenan, por encima de la zona de los títulos: cada una entra en el `acento` del plan y
 *  cada palabra pasa a blanco cuando la voz llega a ella. Es una, salvo que el Editor alargue una sobre otra: entonces se
 *  ven las dos, y él lo avisa. No se llama «Subtitulos»: con ese nombre el estudio abre los controles de estilo de los
 *  subtítulos (V8), que esta plantilla no lee. */
const LineasDeLaVoz: FC<{ subs: Subs; lineas: LineaPropia[] }> = ({ subs, lineas }) => {
  const t = useCurrentFrame() / FPS;
  // El contorno, redondo: la letra repetida alrededor. El trazo de CSS termina en picos en las esquinas (la A, la N).
  const contorno = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI;
    return `${(Math.cos(a) * subs.contorno).toFixed(2)}px ${(Math.sin(a) * subs.contorno).toFixed(2)}px 0 #000`;
  }).join(", ");
  return lineas.filter((l) => t >= l.inicio && t < l.fin).map((linea) => {
    const em = linea.letra ?? subs.letra / ALTO_VARELA;
    const palabras = linea.palabras.map((p, i) => (
      <Fragment key={i}>
        {i > 0 && " "}
        <span style={{ color: t >= p.s ? "#fff" : D.acento }}>{p.t}</span>
      </Fragment>
    ));
    return (
      <div key={linea.id} style={{
        position: "absolute", left: 60, right: 60, bottom: subs.margen - BAJA_VARELA * em, textAlign: "center", textWrap: "balance",
        fontFamily: '"Varela Round", sans-serif', fontSize: em, lineHeight: `${linea.letra ? em * ALTO_VARELA : subs.letra}px`, letterSpacing: subs.espaciado, fontKerning: "none",
        // La negrita de libass engorda la letra 1/64 de em; la del navegador, bastante más.
        WebkitTextStroke: `${em / 64}px`,
        textShadow: contorno, filter: `drop-shadow(${subs.sombra}px ${subs.sombra}px 0 rgba(0,0,0,.41))`,
      }}>
        {/* La que no cabe ni con la letra mínima va en un renglón, recortada en su caja. */}
        {linea.ancho ? <div style={{ overflow: "hidden", whiteSpace: "nowrap", maxWidth: linea.ancho, marginInline: "auto" }}>{palabras}</div> : palabras}
      </div>
    );
  });
};

/** Lo que el Editor sacó del tramo de su escena: va sobre todas, en su sitio de siempre. */
const Encima: FC = () => {
  const f = useCurrentFrame();
  return D.escenas.map((e, i) => {
    if (e.tipo === "tarjeta") return <Tarjeta key={i} e={e} f={f} encima />;
    return (
      <Fragment key={i}>
        {e.tipo === "collage" && e.fotos.map((_, n) => <Pie key={n} e={e} n={n} f={f} encima />)}
        <Titulo e={e} f={f} encima />
      </Fragment>
    );
  });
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
const Entrada: FC<EntradaFx> = ({ tipo, k }) => {
  if (tipo === "desenfoque") return <Opaco />;
  const opacidad =
    tipo === "destello"
      ? interpolate(k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: tipo === "destello" ? "#ffffff" : "#000000", opacity: opacidad }} />;
};
const ESCENAS = D.escenas.map((e) => ({ nombre: e.nombre, f0: e.desde }));

/** Una escena en su tramo: `local`, los cuadros desde que asoma (`entra`), y `f`, el cuadro del video. */
const Escena: FC<{ e: Escena; i: number; entra: number }> = ({ e, i, entra }) => {
  const local = useCurrentFrame();
  const f = local + entra;
  if (e.tipo === "plano") return <Plano e={e} f={f} local={local} dur={e.hasta - e.desde + F} i={i} />;
  if (e.tipo === "collage") return <Collage e={e} f={f} local={local} />;
  return <Tarjeta e={e} f={f} />;
};

/** En el monitor, un archivo del usuario que ya no está deja ver el del plan. En el render no: ahí falta de verdad. */
const enVivo = async (ed: Edicion) =>
  getRemotionEnvironment().isRendering
    ? ed
    : sinPerdidos(ed, async (src) => {
        const r = await fetch(staticFile(src));
        void r.body?.cancel();
        return r.ok;
      });

export const Montaje: FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const [espera] = useState(() => delayRender("Las fuentes del video y la edición a mano"));
  // La edición a mano (`public/edicion.json`), leída con las fuentes antes de soltar el primer cuadro.
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  useEffect(() => {
    const url = staticFile("edicion.json");
    const fuentes = Promise.all([document.fonts.load('90px "Archivo Black"'), document.fonts.load('40px "Varela Round"')]).catch(() => {});
    void Promise.all([leerEdicion(url).then(enVivo), fuentes]).then(([ed]) => setEdicion(ed));
    // En vivo se sigue si cambia. En el render no: todos sus cuadros llevan la misma.
    if (!getRemotionEnvironment().isRendering) return vigilarEdicion(url, (ed) => void enVivo(ed).then(setEdicion));
  }, []);
  useLayoutEffect(() => {
    if (edicion) continueRender(espera);
  }, [edicion, espera]);
  const { cambios, lineas, suyos } = useMemo(() => {
    const capas = D.capas ?? [];
    const { videos } = conMaterial({ fps: FPS, clips: [], videos: D.material ?? [], huecos: D.huecos }, edicion);
    return {
      suyos: Object.fromEntries(videos.filter((v) => v.encuadre).map((v) => [v.id, v])),
      cambios: cambiosDeCapas(capas, edicion ?? {}, D.duracion),
      lineas: lineasConCapas(D.subtitulos?.lineas ?? [], capas, edicion ?? {}, D.duracion, FPS),
    };
  }, [edicion]);
  const entrada = entradaEn(f, ESCENAS, edicion ?? {});
  return (
    <Cambios.Provider value={cambios}>
    <Suyos.Provider value={suyos}>
    <AbsoluteFill style={{ background: "#000", filter: desenfoque(entrada) }}>
      <style>{css}</style>
      {D.escenas.map((e, i) => {
        const L = Math.max(0, e.desde - F);
        const R = Math.min(durationInFrames, e.hasta);
        if (R <= L) return null;
        // Entre dos escenas de material, la nueva entra deslizándose y empuja a la anterior (dirección
        // alterna); con una tarjeta (intro/cierre) de por medio, fundido como antes.
        const vx = i % 2 === 0 ? 1 : -1;
        const empujaEntra = e.tipo !== "tarjeta" && D.escenas[i - 1]?.tipo !== "tarjeta" && i > 0;
        const empujaSale = e.tipo !== "tarjeta" && D.escenas[i + 1]?.tipo !== "tarjeta";
        const vxSale = (i + 1) % 2 === 0 ? 1 : -1;
        const tx = empujaEntra
          ? interpolate(f, [L, L + F], [110 * vx, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) })
          : empujaSale
            ? interpolate(f, [Math.max(L, R - F), R], [0, -110 * vxSale], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) })
            : 0;
        const op = Math.min(empujaEntra ? 1 : Math.max(0, (f - L) / F), empujaSale ? 1 : Math.max(0, (R - f) / F));
        return (
          <Sequence key={i} from={L} durationInFrames={R - L} name={e.titulo?.trim() || `${e.tipo}-${i}`}>
            <AbsoluteFill style={{ opacity: op, overflow: "hidden", transform: `translateX(${tx}%)` }}>
              <Escena e={e} i={i} entra={L} />
            </AbsoluteFill>
          </Sequence>
        );
      })}
      <Encima />
      {/* El sonido: cada fuente en su pista. Las secuencias van con showInTimeline=false para que no
          se lean como escenas en la línea de tiempo; los audios sí salen en sus carriles. */}
      {S?.musica && (
        <Sequence from={0} durationInFrames={D.duracion} name="Música" showInTimeline={false}>
          <Audio src={staticFile(S.musica.src)} name="Música" loop loopVolumeCurveBehavior="extend"
            volume={(f) => S.musica!.volumen * gananciaMusica(f)} />
        </Sequence>
      )}
      {S?.voz && (
        <Sequence from={S.voz.desde} durationInFrames={Math.max(1, S.voz.hasta - S.voz.desde)} name="Voz" showInTimeline={false}>
          <Audio src={staticFile(S.voz.src)} name="Voz" volume={S.voz.volumen} />
        </Sequence>
      )}
      {S?.sfx?.map((s, i) => (
        <Sequence key={`sfx-${i}`} from={s.desde} durationInFrames={Math.max(1, s.hasta - s.desde)} showInTimeline={false}>
          <Audio src={staticFile(s.src)} volume={s.volumen} />
        </Sequence>
      ))}
      {/* La barra de avance, fina, arriba: se lee el ritmo sin tapar nada. */}
      <AbsoluteFill style={{ top: 0, height: 4, background: "rgba(255,255,255,.14)" }}>
        <div style={{ height: "100%", width: `${(f / durationInFrames) * 100}%`, background: D.acento }} />
      </AbsoluteFill>
      {/* Grano de película: la textura que hace que un recap se vea rodado y no plano. */}
      <div className="grano" />
      {/* Viñeta suave: cinemático y ayuda a que el texto se lea sobre cualquier foto. */}
      <AbsoluteFill style={{ background: "radial-gradient(115% 100% at 50% 45%, transparent 55%, rgba(0,0,0,.42) 100%)", pointerEvents: "none" }} />
      {D.subtitulos && <LineasDeLaVoz subs={D.subtitulos} lineas={lineas} />}
      {entrada && <Entrada tipo={entrada.tipo} k={entrada.k} />}
    </AbsoluteFill>
    </Suyos.Provider>
    </Cambios.Provider>
  );
};
