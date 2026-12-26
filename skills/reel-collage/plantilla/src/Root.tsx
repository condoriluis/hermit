import { Composition } from "remotion";
import { Collage, datos } from "./Collage";

export const Root = () => (
  <Composition
    id="Collage"
    component={Collage}
    durationInFrames={Math.max(1, datos.duracion)}
    fps={datos.fps}
    width={datos.ancho}
    height={datos.alto}
  />
);
