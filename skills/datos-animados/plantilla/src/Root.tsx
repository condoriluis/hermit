import { Composition } from "remotion";
import { Datos, datos } from "./Datos";
import { Portada } from "./Portada";

export const Root = () => (
  <>
    <Composition id="Datos" component={Datos} durationInFrames={Math.max(1, datos.duracion)} fps={datos.fps} width={datos.ancho} height={datos.alto} />
    {/* La portada, un solo cuadro: la saca `hacer.py` a portada.png. En horizontal es la miniatura (1280×720). */}
    <Composition id="Portada" component={Portada} durationInFrames={1} fps={datos.fps} width={datos.alto > datos.ancho ? 1080 : 1280} height={datos.alto > datos.ancho ? 1920 : 720} />
  </>
);
