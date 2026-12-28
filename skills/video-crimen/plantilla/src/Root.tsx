import { Composition } from "remotion";
import { Crimen, datos } from "./Crimen";
import { Expediente } from "./Expediente";

/** Las capas de un caso nuevo son `exp-layer` (`components/expediente.py`); las de uno de antes, `cri-layer`. */
const nuevo = datos.clips.some((c) => c.cls === "exp-layer");

export const Root = () => (
  <Composition
    id="Crimen"
    component={nuevo ? Expediente : Crimen}
    durationInFrames={Math.max(1, datos.duracion)}
    fps={datos.fps}
    width={datos.ancho}
    height={datos.alto}
  />
);
