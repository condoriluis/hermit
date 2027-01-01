import { Composition } from "remotion";
import { Historia, datos } from "./Historia";

const medidas = { fps: datos.fps, width: datos.ancho, height: datos.alto };
const horizontal = datos.ancho > datos.alto;
/** El aspecto cómic (three.js) solo se carga en un video que lo lleva. */
const Comic = () => import("./Comic").then((m) => ({ default: m.Comic }));
const PortadaComic = () => import("./Comic").then((m) => ({ default: m.PortadaComic }));

export const Root = () =>
  "comic" in datos ? (
    <>
      <Composition id="Comic" lazyComponent={Comic} durationInFrames={Math.max(1, datos.duracion)} {...medidas} />
      <Composition id="Portada" lazyComponent={PortadaComic} durationInFrames={1} fps={datos.fps} width={horizontal ? 1280 : 1080} height={horizontal ? 720 : 1920} />
    </>
  ) : (
    <Composition id="Historia" component={Historia} durationInFrames={Math.max(1, datos.duracion)} {...medidas} />
  );
