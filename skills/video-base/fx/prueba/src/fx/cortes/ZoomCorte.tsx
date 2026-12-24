import React from "react";
import { Mascara } from "../Mascara";

/**
 * ZoomCorte: estelas radiales que explotan desde el centro en el corte — el
 * «zoom blur» de los edits de acción. Convergen y se apagan en `dur` cuadros.
 * `color` para las estelas (blanco por omisión).
 *
 *   <Sequence from={corte - 4} durationInFrames={9}><ZoomCorte color="#ffd23f" /></Sequence>
 */
export const ZoomCorte: React.FC<{ dur?: number; color?: string; intensidad?: number }> = ({
  dur = 9,
  color = "#ffffff",
  intensidad = 1,
}) => <Mascara tipo="estelas" dur={dur} color={color} params={{ intensidad }} />;
