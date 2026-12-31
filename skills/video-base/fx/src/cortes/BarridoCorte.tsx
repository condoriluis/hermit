import React from "react";
import { Mascara } from "../Mascara";

/**
 * BarridoCorte: una banda de luz diagonal cruza la pantalla en el corte —
 * la «light sweep» que acompaña al whoosh de audio. `color` para la banda.
 *
 *   <Sequence from={corte - 4} durationInFrames={10}><BarridoCorte color="#8ef0c8" /></Sequence>
 */
export const BarridoCorte: React.FC<{ dur?: number; color?: string }> = ({
  dur = 10,
  color = "#ffffff",
}) => <Mascara tipo="barrido" dur={dur} color={color} />;
