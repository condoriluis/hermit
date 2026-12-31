/**
 * Dónde está el objeto y cómo se mira. El escenario lo pide el tema (un candado en un banco de taller, un corazón en una sala
 * clara) y el aspecto es la manera de contarlo: la foto de estudio, la lámina dibujada o el cristal que deja ver lo de dentro.
 */
export type Escenario = {
  fondo: [string, string]; // el centro y el borde del ciclorama
  piso: string;
  suelo: "liso" | "madera" | "piedra";
  llave: string;
  relleno: string;
  contra: string;
  luz: number;
  refleja: number;
  sombra: number;
  /** De qué lado viene la luz principal: -1 izquierda, 1 derecha; y lo alta que está. */
  lado: number;
  alta: number;
  /** Los textos van en tinta oscura. */
  claro: boolean;
};
export const ESCENARIOS: Record<string, Escenario> = {
  noche: { fondo: ["#4b5059", "#15171b"], piso: "#2b2e34", suelo: "liso", llave: "#fff1de", relleno: "#b9cdea", contra: "#ffffff", luz: 1, refleja: 0.22, sombra: 0.6, lado: -1, alta: 0.95, claro: false },
  taller: { fondo: ["#2f5a5c", "#0a1719"], piso: "#6e4a30", suelo: "madera", llave: "#ffe2b8", relleno: "#8fb0c9", contra: "#ffd9a8", luz: 1, refleja: 0.1, sombra: 0.72, lado: 1, alta: 0.8, claro: false },
  garaje: { fondo: ["#5d6a66", "#141a1a"], piso: "#59605d", suelo: "piedra", llave: "#fff6e6", relleno: "#9fd0c4", contra: "#fff0d0", luz: 1, refleja: 0.12, sombra: 0.7, lado: -1, alta: 1.1, claro: false },
  clinica: { fondo: ["#e9eeee", "#a9bcc0"], piso: "#dfe6e6", suelo: "liso", llave: "#fffaf2", relleno: "#d5e6f2", contra: "#ffffff", luz: 1.02, refleja: 0.12, sombra: 0.42, lado: -1, alta: 1.25, claro: true },
  vino: { fondo: ["#6a2b33", "#16080c"], piso: "#4a1d25", suelo: "liso", llave: "#ffe9d6", relleno: "#a9b8ee", contra: "#ffd0c0", luz: 1, refleja: 0.2, sombra: 0.62, lado: 1, alta: 0.9, claro: false },
  arena: { fondo: ["#ead9bd", "#b8956a"], piso: "#dcc6a2", suelo: "piedra", llave: "#fff0d2", relleno: "#cfe0ea", contra: "#ffffff", luz: 1, refleja: 0.04, sombra: 0.55, lado: 1, alta: 0.85, claro: true },
  mar: { fondo: ["#23606b", "#06171d"], piso: "#1b4650", suelo: "liso", llave: "#f2fbff", relleno: "#7fd0d8", contra: "#ffe6c8", luz: 1, refleja: 0.26, sombra: 0.6, lado: -1, alta: 1, claro: false },
};
export type Aspecto = "estudio" | "lamina" | "cristal";
/** El papel de una lámina, según el escenario: claro siempre, con el tono del tema. */
export const PAPEL: Record<string, string> = { noche: "#e8e6df", taller: "#efe2c8", garaje: "#e2e6dc", clinica: "#edf0ec", vino: "#f1e4d8", arena: "#efdfc0", mar: "#dfeae8" };
