import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { mascaraDeEfecto, type ParamsEfecto, type TipoEfecto } from "./mascaras.mjs";

/**
 * Una pieza del kit que también es un efecto del Editor de Hermit: pinta con `color` lo que tapa `mascaraDeEfecto`
 * en este cuadro, la misma cuenta del MP4 de un proyecto del Editor. `dur` y `entrada`, en cuadros.
 */
export const Mascara: React.FC<{
  tipo: TipoEfecto;
  color: string;
  params?: ParamsEfecto;
  dur?: number;
  entrada?: number;
}> = ({ tipo, color, params, dur = 0, entrada }) => {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const lienzo = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = lienzo.current?.getContext("2d");
    if (!ctx) return;
    const todo = { ...params, ...(entrada === undefined ? {} : { entrada: entrada / fps }) };
    const tapa = mascaraDeEfecto(tipo, todo, f / fps, dur / fps, width, height);
    const cuadro = ctx.createImageData(width, height);
    for (let i = 0; i < tapa.length; i++) cuadro.data[i * 4 + 3] = tapa[i];
    ctx.putImageData(cuadro, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
  });
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas ref={lienzo} width={width} height={height} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
