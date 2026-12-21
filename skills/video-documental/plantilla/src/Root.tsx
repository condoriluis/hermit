import { Composition } from "remotion";
import { Documental, datos } from "./Documental";

export const Root = () => (
  <Composition
    id="Documental"
    component={Documental}
    durationInFrames={Math.max(1, datos.duracion)}
    fps={datos.fps}
    width={datos.ancho}
    height={datos.alto}
  />
);
