import React from "react";
import { Mascara } from "../Mascara";

/**
 * Viñeta: oscurece los bordes para cine y para que el texto se lea sobre
 * cualquier material. `intensidad` 0-1, `respira` la hace latir muy despacio
 * (determinista). Se monta como overlay fijo encima de todo el video.
 */
export const Viñeta: React.FC<{ intensidad?: number; respira?: boolean }> = ({
  intensidad = 0.42,
  respira = false,
}) => <Mascara tipo="vineta" color="#000" params={{ intensidad, respira }} />;
