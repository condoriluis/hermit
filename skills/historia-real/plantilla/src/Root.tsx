import { Composition } from "remotion";
import { Historia, datos } from "./Historia";

export const Root = () => (
  <Composition
    id="Historia"
    component={Historia}
    durationInFrames={Math.max(1, datos.duracion)}
    fps={datos.fps}
    width={datos.ancho}
    height={datos.alto}
  />
);
