// De qué color va cada palabra de los subtítulos en cada cuadro. Aparte de `Subtitulos.tsx`, que las mide y las dibuja,
// para poder comprobar sin navegador que todas se leen (`server/explicativo-subtitulos.test.ts`).
//
// La frase se ve entera desde su primera palabra: palabra por palabra, en la pantalla quedaba un «lo», un «que» o un «En»
// solo. La voz se sigue por la palabra que se dice, del color de la luz del video; las demás van enteras, sin
// transparencia: con lo dicho a media opacidad, en los fondos claros era un gris que no se leía.
import { contraste, legible, mezcla } from "../aspecto";

/** Lo que toda palabra tiene que contrastar con el fondo, y lo que además conservan las que no se están diciendo. */
export const MINIMO = 4.5;
const HOLGURA = 7;
/** La frase entra en estos cuadros, y uno antes de oírse. */
export const ENTRA = 5;
export const ANTES = 1;
/** Lo que tarda en pasar la marca de una palabra a la siguiente. */
const PASA = 3;

const HEX = /^#[0-9a-f]{6}$/i;
/** `rgb(…)`, como lo da `interpolateColors`, a #rrggbb: las cuentas del contraste son con ese. */
export const aHex = (c: string) => {
  if (HEX.test(c)) return c;
  const n = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  return n ? `#${n.slice(1, 4).map((v) => Math.round(Number(v)).toString(16).padStart(2, "0")).join("")}` : null;
};

/** Los colores de una frase sobre `fondo`: el de lo que se dice y el de lo demás. `luz`, la del video. */
export const coloresDe = (texto: string, fondo: string, luz: string): { viva: string; resto: string } => {
  const [t, f] = [aHex(texto), aHex(fondo)];
  // Un color puesto a mano en el Editor que no sea #rrggbb se respeta tal cual.
  if (!t || !f) return { viva: texto, resto: texto };
  // Lo que no se está diciendo cede un poco, mientras le sobre contraste.
  const suave = mezcla(t, f, 0.16);
  return { viva: legible(luz, f, MINIMO), resto: contraste(suave, f) >= HOLGURA ? suave : t };
};

/** Cuánto es «la que se dice» la palabra que empieza en `desde`, si la siguiente empieza en `sigue`: de 0 a 1. */
export const viveEn = (f: number, desde: number, sigue: number) =>
  Math.min(1, Math.max(0, (f - desde + 1) / PASA)) * Math.min(1, Math.max(0, (sigue - f) / PASA));
/** Cuánto se ha puesto ya su marca (la caja, la placa, la raya): se pone al decirse y se queda. */
export const marcaEn = (f: number, desde: number) => Math.min(1, Math.max(0, (f - desde + 1) / ENTRA));
/** El color de una palabra: del de las demás al de la luz mientras se dice. */
export const colorEn = (c: { viva: string; resto: string }, vive: number) => {
  if (!vive || c.viva === c.resto) return c.resto;
  return HEX.test(c.viva) && HEX.test(c.resto) ? mezcla(c.resto, c.viva, vive) : c.viva;
};
/** La raya de tinta que va detrás de media palabra: del color de la marca, tan cargada como deje leer la palabra encima. */
export const tintaDe = (color: string, fondo: string, letra: string) => {
  const [c, f, l] = [aHex(color), aHex(fondo), aHex(letra)];
  if (!c || !f || !l) return color;
  for (let k = 0.55; k > 0.05; k -= 0.05) if (contraste(l, mezcla(f, c, k)) >= MINIMO) return mezcla(f, c, k);
  return f;
};
