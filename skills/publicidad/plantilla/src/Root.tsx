import { Composition } from "remotion";
import { Portada, Publicidad, datos, datosPortada } from "./Publicidad";

export const Root = () => (
  <>
    <Composition
      id="Publicidad"
      component={Publicidad}
      durationInFrames={Math.max(1, datos.duracion)}
      fps={datos.fps}
      width={datos.ancho}
      height={datos.alto}
    />
    {/* La portada, un solo cuadro: `hacer.py` la saca a portada.png. */}
    <Composition id="Portada" component={Portada} durationInFrames={1} fps={30} width={datosPortada.ancho} height={datosPortada.alto} />
  </>
);
