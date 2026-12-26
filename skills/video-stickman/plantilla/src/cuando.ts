import { PALABRAS } from "./palabras";

/**
 * CUÁNDO SE DICE ALGO · el segundo en que la voz empieza a decir unas palabras del guion: `cuando("la caja")`. Con él, un
 * plano entra justo cuando se nombra lo que enseña, y sigue bien si se cambia la voz. `vez` 2 es la segunda vez que se dice.
 * Si esas palabras no están en la voz, para y lo dice. Antes de tener la voz, uno por segundo, en el orden en que se piden.
 */
const limpia = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9%$ ]/g, "").trim();
const DICHAS = PALABRAS.map((w) => limpia(w[0]));
let sinVoz = 0;
export const cuando = (texto: string, vez = 1): number => {
  if (!PALABRAS.length) return sinVoz++;
  const busca = texto.split(/\s+/).map(limpia).filter(Boolean);
  let van = 0;
  for (let i = 0; busca.length && i <= DICHAS.length - busca.length; i++)
    if (busca.every((p, k) => DICHAS[i + k] === p) && ++van === vez) return PALABRAS[i][1];
  throw new Error(`src/ficha.ts: la voz no dice «${texto}»${vez > 1 ? ` ${vez} veces` : ""}: copia las palabras de src/palabras.ts`);
};
