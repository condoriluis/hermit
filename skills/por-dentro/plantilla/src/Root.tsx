import { Composition } from "remotion";
import { Banco, type Props } from "./Banco";
import { datos, Dentro } from "./Dentro";
import { Portada } from "./Portada";

const banco = { estado: "entero", aspecto: "estudio", escenario: "noche" } as Props;
export const Root = () => (
  <>
    <Composition id="Dentro" component={Dentro} durationInFrames={Math.max(1, datos.duracion)} fps={datos.fps} width={datos.ancho} height={datos.alto} />
    {/* La portada, un solo cuadro: la saca `hacer.py` a portada.png. En horizontal es la miniatura (1280×720). */}
    <Composition id="Portada" component={Portada} durationInFrames={1} fps={datos.fps} width={datos.alto > datos.ancho ? 1080 : 1280} height={datos.alto > datos.ancho ? 1920 : 720} />
    <Composition id="BancoVertical" component={Banco} durationInFrames={1800} fps={30} width={1080} height={1920} defaultProps={banco} />
    <Composition id="BancoHorizontal" component={Banco} durationInFrames={1800} fps={30} width={1920} height={1080} defaultProps={banco} />
  </>
);
