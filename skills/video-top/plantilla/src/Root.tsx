import { Composition } from "remotion";
import { Portada, Puestos, datosPortada } from "./Puestos";
import { Top, datos } from "./Top";

export const Root = () => (
  <>
    {/* Un top con `puestos` dice su `mundo`; uno de antes, con `escenas`, se dibuja como siempre. */}
    <Composition
      id="Top"
      component={"mundo" in datos ? Puestos : Top}
      durationInFrames={Math.max(1, datos.duracion)}
      fps={datos.fps}
      width={datos.ancho}
      height={datos.alto}
    />
    {/* La portada, un solo cuadro: `hacer.py` la saca a portada.png. En horizontal es la miniatura (1280×720). */}
    <Composition id="Portada" component={Portada} durationInFrames={1} fps={30} width={datosPortada.ancho} height={datosPortada.alto} />
  </>
);
