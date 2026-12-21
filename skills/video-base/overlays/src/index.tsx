import React from 'react'
import { Composition, registerRoot } from 'remotion'
import { Video, type OverlaysProps } from './Video'

const defecto: OverlaysProps = {
  ancho: 1080,
  alto: 1920,
  fps: 30,
  duracion: 1,
  formato: 'vertical',
  subtitulos: [],
  subEstilo: {},
  textos: [],
}

export const Root: React.FC = () => (
  <Composition
    id="Overlays"
    component={Video}
    durationInFrames={30}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={defecto}
    calculateMetadata={({ props }) => {
      const p = props as OverlaysProps
      const fps = p.fps === 24 || p.fps === 60 ? p.fps : 30
      const dur = Math.max(1, Math.round((p.duracion || 1) * fps))
      return {
        durationInFrames: dur,
        fps,
        width: p.ancho || 1080,
        height: p.alto || 1920,
        props: p,
      }
    }}
  />
)

registerRoot(Root)
