import { Composition } from "remotion";
import { Banco, type Props } from "./Banco";

export const Root = () => (
  <>
    <Composition id="BancoVertical" component={Banco} durationInFrames={1800} fps={30} width={1080} height={1920} defaultProps={{ estado: "entero", aspecto: "estudio", escenario: "noche" } as Props} />
    <Composition id="BancoHorizontal" component={Banco} durationInFrames={1800} fps={30} width={1920} height={1080} defaultProps={{ estado: "entero", aspecto: "estudio", escenario: "noche" } as Props} />
  </>
);
