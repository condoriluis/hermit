import React from "react";
import { Mascara } from "../Mascara";

/**
 * Letterbox: las barras de cine que entran en `dur` cuadros y se quedan —
 * para el momento épico o el cierre. `alto` es la fracción del cuadro que
 * tapa cada barra (0,11 ≈ cinemascope). Se monta en una <Sequence> que cubre
 * el tramo cinematográfico.
 */
export const Letterbox: React.FC<{ dur?: number; alto?: number; color?: string }> = ({
  dur = 15,
  alto = 0.11,
  color = "#000",
}) => <Mascara tipo="cine" entrada={dur} color={color} params={{ alto }} />;
