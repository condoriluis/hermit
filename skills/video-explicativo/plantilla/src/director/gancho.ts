// Las palabras del titular del gancho y sus tiempos (las dibuja Titular.tsx). Aparte, sin medir letras: también lo lee
// `escribir.mjs` para declararlo en el Editor.
import { sinSignos } from "../idioma";
import { cuadro, PALABRAS } from "../tiempo";
import { LETRAS_DE } from "../aspecto";
import { GUION } from "./guion";

const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ%$]/g, "");

/** Las palabras del titular, con el cuadro en que se dice cada una, y hasta cuándo se ve. */
export const TITULAR = (() => {
  if (!PALABRAS.length) return null;
  const { titular: texto, titular_dichas: dichas } = GUION;
  let n: number;
  if (texto) n = texto.split(/\s+/).filter((w) => normal(w)).length;
  else {
    // La primera frase de la voz, si es corta: hasta su punto.
    n = PALABRAS.findIndex((p) => /[.!?¿¡]$/.test(p.w)) + 1;
    if (n <= 0 || n > 10) return null;
  }
  const palabras = (texto ? texto.split(/\s+/).filter((w) => normal(w)) : PALABRAS.slice(0, n).map((p) => p.w)).map((w, k) => ({
    t: LETRAS_DE.mayus ? sinSignos(w).toUpperCase() : sinSignos(w),
    // Entero en el primer medio segundo, una palabra cada 3 cuadros, aunque la voz vaya más lenta: el revisor a ciegas
    // leyó «ESE TRONIDO NO / ES» en el cuadro del gancho y no supo de qué iba; el que va pasando no espera a la voz.
    desde: Math.min(cuadro(PALABRAS[Math.min(k, PALABRAS.length - 1)].s) - 1, k * 3),
  }));
  return { palabras, hasta: cuadro(PALABRAS[Math.min(dichas ?? n, PALABRAS.length) - 1].e) + 10 };
})();
