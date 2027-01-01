import { Composition } from 'remotion'
import { Portada } from './Portada'
import { datos, Truco } from './Truco'

const vertical = datos.alto > datos.ancho
export const Root = () => (
  <>
    <Composition
      id="Truco"
      component={Truco}
      durationInFrames={Math.max(1, datos.duracion)}
      fps={datos.fps}
      width={datos.ancho}
      height={datos.alto}
    />
    {/* La portada, un solo cuadro: la saca `hacer.py` a portada.png. En horizontal es la miniatura (1280×720). */}
    <Composition
      id="Portada"
      component={Portada}
      durationInFrames={1}
      fps={datos.fps}
      width={vertical ? 1080 : 1280}
      height={vertical ? 1920 : 720}
    />
  </>
)
