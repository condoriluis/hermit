import { Composition, continueRender, delayRender, registerRoot, staticFile } from 'remotion'
import { FUENTES } from '../datos.mjs'
import { Video } from './Video.jsx'

const espera = delayRender('fuentes')
Promise.all(
  Object.entries(FUENTES).map(async ([familia, archivo]) => {
    const f = await new FontFace(familia, `url(${staticFile(archivo)})`).load()
    document.fonts.add(f)
  })
).then(() => continueRender(espera))

registerRoot(() => (
  <Composition
    id="Video"
    component={Video}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={1}
    defaultProps={{ video: null }}
    calculateMetadata={({ props }) => ({
      width: props.video.ancho,
      height: props.video.alto,
      fps: props.video.fps,
      durationInFrames: props.video.segundos * props.video.fps
    })}
  />
))
