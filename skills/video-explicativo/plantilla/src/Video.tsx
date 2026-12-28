// El video entero, en su formato (vertical u horizontal: `ZONA` en tema.ts): el mundo 3D (uno solo, que la cámara
// recorre de principio a fin), lo 2D del capítulo clavado en ese mundo, el texto, el personaje y la voz. Los capítulos (oscuro o claro) repintan el mismo mundo; el cambio
// desenfoca todo el cuadro y pasa por gris en ~6 cuadros (capitulos.ts). Al moverse rápido la cámara, el mundo se
// desenfoca un poco (el barrido).
import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, continueRender, delayRender, Easing, interpolate, staticFile, useCurrentFrame } from "remotion";
import { temaEn } from "./capitulos";
import { CAPITULOS, PERSONAJE } from "./escenas";
import { LANG } from "./idioma";
import { CON_PERSONAJE } from "./marca";
import { Sonidos } from "./director/Escena";
import { CAPITULOS_V, TRAMOS_ESCENA } from "./director/guion";
import { Titular, TITULAR, useHastaTitular } from "./director/Titular";
import { ContadorVivo } from "./director/Contador";
import { ASPECTO } from "./aspecto";
import { CamaraContexto, camaraDe, rapidezDe } from "./mundo/camara";
import { Escena3D } from "./mundo/Escena3D";
import { PLANOS } from "./mundo/guion";
import { Mundo } from "./mundo/Mundo";
import { Personaje } from "./piezas/Personaje";
import { Subtitulos } from "./piezas/Subtitulos";
import { TemaContexto } from "./piezas/ui";
import { FPS, FUENTES, HORIZONTAL, PALETA } from "./tema";
import { DURACION } from "./tiempo";
import { entradaEn, leerEdicion, vigilarEdicion, type EdicionVideo } from "./edicion";
import { EdicionContexto, useEdicion } from "./edicion-viva";

/** Las escenas como las busca la edición a mano: por su nombre, con el cuadro en que empiezan. */
const ESCENAS_ED = TRAMOS_ESCENA.map((t) => ({ nombre: t.escena, f0: t.desde }));

// Las escenas del video (los lugares de momentos.json) para el monitor en vivo: el motor las lee de aquí y las pone en
// el carril Escenas de la línea de tiempo, donde se pueden elegir para pedir un cambio o editar su entrada (V8).
// En segundos, como las secuencias de Remotion.
if (typeof window !== "undefined") {
  (window as unknown as { __hermitEscenas?: unknown }).__hermitEscenas = TRAMOS_ESCENA.map((t) => ({
    escena: t.escena,
    nombre: t.escena,
    desde: Math.round((t.desde / FPS) * 1000) / 1000,
    hasta: Math.round((t.hasta / FPS) * 1000) / 1000,
  }));
}

export const Video: React.FC = () => {
  const [espera] = useState(() => delayRender("Cargando las fuentes"));
  const [listo, setListo] = useState(false);
  const [edicion, setEdicion] = useState<EdicionVideo>({});
  useEffect(() => {
    // Las fuentes y la edición a mano (`public/edicion.json`, V8): si no está, todo queda por omisión.
    Promise.all([FUENTES, leerEdicion(staticFile("edicion.json"))]).then(([, ed]) => {
      setEdicion(ed);
      setListo(true);
      continueRender(espera);
    });
  }, [espera]);
  // Lo que el Editor guarde en `public/edicion.json` se refleja al momento en la previa en vivo.
  useEffect(() => vigilarEdicion(staticFile("edicion.json"), setEdicion), []);
  return listo ? (
    <EdicionContexto.Provider value={edicion}>
      <Cuadro />
    </EdicionContexto.Provider>
  ) : null;
};

const Cuadro: React.FC = () => {
  const f = useCurrentFrame();
  const ed = useEdicion();
  const hastaTitular = useHastaTitular();
  const t = temaEn(f);
  const Escena = CAPITULOS[t.n].Escena;
  const camara = camaraDe(PLANOS, f);
  const rapidez = rapidezDe(PLANOS, f);
  const barrido = rapidez > 7 ? Math.min(6, (rapidez - 7) * 0.12) : 0;
  const fondo = t.color("fondo");
  const conPerro = CON_PERSONAJE && f >= PERSONAJE.entra;
  // La entrada elegida a mano para esta escena (edicion.json): el desenfoque se suma al del cambio de capítulo.
  const entrada = entradaEn(f, ESCENAS_ED, ed);
  const borroso = Math.max(t.borroso, entrada?.tipo === "desenfoque" ? 1 - entrada.k : 0);
  return (
    <AbsoluteFill lang={LANG} style={{ backgroundColor: fondo }}>
      <Opaco />
      <AbsoluteFill style={{ backgroundColor: fondo, filter: desenfoque(borroso * 14) }}>
        <CamaraContexto.Provider value={camara}>
          <AbsoluteFill style={{ backgroundColor: fondo, filter: desenfoque(barrido) }}>
            <Mundo planos={PLANOS}>
              <Escena3D />
            </Mundo>
            {/* El mundo se funde con el fondo donde va el texto y el personaje: arriba y abajo en vertical; en
                horizontal, en el tercio de abajo (el personaje, a la derecha, va encima del mundo). */}
            <AbsoluteFill
              style={{
                background: HORIZONTAL
                  ? `linear-gradient(transparent 0%, transparent 66%, ${fondo} 80%, ${fondo} 100%)`
                  : `linear-gradient(${fondo} 0%, ${fondo} ${ASPECTO ? 21 : 11}%, transparent ${ASPECTO ? 28 : 25}%, transparent ${conPerro ? 74 : 88}%, ${fondo} ${conPerro ? 96 : 100}%)`,
              }}
            />
            <TemaContexto.Provider value={t.tema}>
              <Escena />
            </TemaContexto.Provider>
          </AbsoluteFill>
        </CamaraContexto.Provider>
        {/* El gancho va en el titular, enorme; los subtítulos siguen desde la frase de después. */}
        {TITULAR && f <= hastaTitular ? <Titular /> : <Subtitulos texto={t.color("texto")} tenue={t.color("tenue")} />}
        <ContadorVivo />
        {CON_PERSONAJE ? <Personaje {...PERSONAJE} /> : null}
        {borroso ? <AbsoluteFill style={{ backgroundColor: `rgba(122, 122, 122, ${borroso * 0.25})` }} /> : null}
        {entrada && entrada.tipo !== "desenfoque" ? <Entrada entrada={entrada} fondo={fondo} /> : null}
      </AbsoluteFill>
      <Audio src={staticFile("voz.wav")} />
      <Sonidos />
      <Progreso />
    </AbsoluteFill>
  );
};

/** El `filter` de un desenfoque: borroso y con el alfa otra vez a 1 (`#opaco`, que pone `Opaco`), que en los bordes baja al
 *  mezclarse con lo que hay fuera y dejaría una línea. No es una capa con `backdrop-filter`: con el cuadro reducido, como en
 *  la previa del Editor, Chromium refleja la imagen. */
const desenfoque = (px: number) => (px ? `blur(${px}px) url(#opaco)` : undefined);
const Opaco: React.FC = () => (
  <svg width="0" height="0" style={{ position: "absolute" }}><filter id="opaco" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncA type="linear" slope="0" intercept="1" /></feComponentTransfer></filter></svg>
);

/** La entrada de una escena elegida a mano: un destello que se apaga o un fundido desde el fondo del video. */
const Entrada: React.FC<{ entrada: { tipo: "destello" | "fundido"; k: number }; fondo: string }> = ({ entrada, fondo }) => {
  const opacidad =
    entrada.tipo === "destello"
      ? interpolate(entrada.k, [0, 0.2, 1], [0, 0.85, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
      : interpolate(entrada.k, [0, 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.4, 0, 0.2, 1) });
  return <AbsoluteFill style={{ backgroundColor: entrada.tipo === "destello" ? "#ffffff" : fondo, opacity: opacidad }} />;
};

/** La barra de progreso de los videos virales: fina, arriba del cuadro entero y fuera del desenfoque de los capítulos,
 *  del color de luz del video (`luz` de la paleta). Gris neutro de fondo: se lee sobre el oscuro y sobre el claro. */
const Progreso: React.FC = () => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, DURACION], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 5, background: "rgba(128,128,128,0.28)" }}>
      <div style={{ width: `${p * 100}%`, height: "100%", background: PALETA.luz }} />
      {/* En la larga, una muesca donde empieza cada capítulo. */}
      {ASPECTO ? CAPITULOS_V.map((c) => (c.p ? <div key={c.n} style={{ position: "absolute", top: 0, left: `${(c.desde / DURACION) * 100}%`, width: 6, height: "100%", background: "#111111" }} /> : null)) : null}
    </div>
  );
};
