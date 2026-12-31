// El aspecto del video (`aspecto` de momentos.json): con qué letra se ve lo que se lee grande, de qué están hechas las
// tarjetas y cómo es el cierre. Lo elige el agente según el tema (SKILL.md, «El aspecto») y `hacer.py` avisa si un video de
// al lado ya lleva el mismo. Un video de antes no lo trae: `ASPECTO` es null y todo se dibuja como siempre.
//
// Los nombres de los tres ejes son los de `EJES` en scripts/aspecto.py (`server/explicativo-aspecto.test.ts` los compara).
import momentos from "./datos/momentos.json";
import { FAMILIA_FUENTE, LETRA, MONO, PALETA } from "./tema";

/** La letra de lo grande (el titular, los letreros de capítulo, las cifras) y de los subtítulos. */
export type Letras = {
  /** Del titular y los letreros: su familia, su peso, si va en mayúsculas y lo que ocupa cada carácter (em). */
  titulo: string;
  peso: number;
  mayus: boolean;
  em: number;
  /** El contorno del titular, como parte de su tamaño (0, sin contorno). */
  trazo: number;
  /** La letra más grande del titular, en px. */
  tam: number;
  /** De los subtítulos y del texto de las tarjetas, con el peso de lo normal y de lo que carga sentido. */
  texto: string;
  emTexto: number;
  pesos: [number, number];
  /** De las cifras. */
  cifra: string;
  emCifra: number;
  pesoCifra: number;
  /** Cómo se marca la palabra que remata (del titular) y la de la caja (de los subtítulos). */
  marca: "color" | "placa" | "raya" | "tinta" | "brocha";
};

const F = FAMILIA_FUENTE;
const LETRAS: Record<string, Letras> = {
  redonda: { titulo: LETRA, peso: 800, mayus: true, em: 0.68, trazo: 0.076, tam: 132, texto: LETRA, emTexto: 0.56, pesos: [600, 800], cifra: MONO, emCifra: 0.6, pesoCifra: 700, marca: "color" },
  cartel: { titulo: F.anton, peso: 400, mayus: true, em: 0.48, trazo: 0.05, tam: 168, texto: F.inter, emTexto: 0.58, pesos: [600, 800], cifra: F.anton, emCifra: 0.48, pesoCifra: 400, marca: "placa" },
  prensa: { titulo: F.newsreader, peso: 700, mayus: false, em: 0.5, trazo: 0, tam: 140, texto: F.newsreader, emTexto: 0.48, pesos: [600, 700], cifra: F.newsreader, emCifra: 0.55, pesoCifra: 700, marca: "raya" },
  maquina: { titulo: F.courier, peso: 700, mayus: false, em: 0.6, trazo: 0, tam: 112, texto: F.courier, emTexto: 0.6, pesos: [700, 700], cifra: F.courier, emCifra: 0.6, pesoCifra: 700, marca: "tinta" },
  pincel: { titulo: F.marcador, peso: 400, mayus: true, em: 0.7, trazo: 0.05, tam: 124, texto: LETRA, emTexto: 0.56, pesos: [600, 800], cifra: F.marcador, emCifra: 0.7, pesoCifra: 400, marca: "brocha" },
};
export type NombreTarjetas = "limpia" | "papel" | "tecnica" | "bloque";
export type NombreCierre = "tarjeta" | "placa" | "boleto" | "pantalla";

type Aspecto = { letras: Letras; nombre: { letras: string; tarjetas: NombreTarjetas; cierre: NombreCierre } };
/** El aspecto elegido, o null en un video de antes (o si trae algo que no hay: `hacer.py` ya lo dijo). */
export const ASPECTO: Aspecto | null = (() => {
  const a = (momentos as { aspecto?: { letras?: string; tarjetas?: string; cierre?: string } }).aspecto;
  const letras = a?.letras ? LETRAS[a.letras] : undefined;
  if (!a || !letras) return null;
  return { letras, nombre: { letras: a.letras!, tarjetas: (a.tarjetas ?? "limpia") as NombreTarjetas, cierre: (a.cierre ?? "tarjeta") as NombreCierre } };
})();
/** La letra de siempre es `redonda`: así lo que sirve a los dos casos no pregunta si hay aspecto. */
export const LETRAS_DE: Letras = ASPECTO?.letras ?? LETRAS.redonda;

// ——— Los colores ———

const canal = (h: string, i: number) => Number.parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
const lineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** La luminancia relativa de un #rrggbb (WCAG), de 0 a 1. */
export const luminancia = (h: string) => 0.2126 * lineal(canal(h, 0)) + 0.7152 * lineal(canal(h, 1)) + 0.0722 * lineal(canal(h, 2));
export const contraste = (a: string, b: string) => (Math.max(luminancia(a), luminancia(b)) + 0.05) / (Math.min(luminancia(a), luminancia(b)) + 0.05);
export const mezcla = (a: string, b: string, t: number) =>
  `#${[0, 1, 2]
    .map((i) =>
      Math.round((canal(a, i) + (canal(b, i) - canal(a, i)) * t) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
const TINTA = "#17140f";
/** El color de lo que se escribe encima de `fondo`: claro u oscuro, el que más se lee. */
export const encima = (fondo: string) => (contraste("#ffffff", fondo) >= contraste(TINTA, fondo) ? "#ffffff" : TINTA);
/** `color`, llevado hacia lo claro o lo oscuro hasta que se lea sobre `fondo` (3:1 lo grande, 4.5:1 lo demás). */
export const legible = (color: string, fondo: string, meta = 3) => {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  let c = color;
  for (let k = 0; k < 14 && contraste(c, fondo) < meta; k++) c = mezcla(c, encima(fondo), 0.18);
  return c;
};

/** De qué está hecha una tarjeta: su fondo, su letra, su borde, sus esquinas y su sombra. */
export type Piel = { fondo: string; texto: string; tenue: string; borde: string; radio: number; sombra: string; relleno: [number, number]; viva: string };
/** La piel de las tarjetas del video. `claro`, si van sobre un fondo claro: la `limpia` cambia con él. */
export const pielDe = (nombre: NombreTarjetas, claro: boolean): Piel => {
  const luz = PALETA.luz;
  switch (nombre) {
    case "papel":
      return { fondo: "#f7f0df", texto: "#2b241c", tenue: "#6d6252", borde: "none", radio: 5, sombra: "0 2px 3px rgba(40,25,5,.35), 0 26px 46px rgba(20,12,0,.38)", relleno: [40, 46], viva: legible(luz, "#f7f0df", 3) };
    case "tecnica":
      return { fondo: "#0d1b2a", texto: "#eef6ff", tenue: "#a9c0d8", borde: `3px solid ${legible(luz, "#0d1b2a", 3)}`, radio: 0, sombra: "0 20px 50px rgba(0,8,20,.5)", relleno: [40, 48], viva: legible(luz, "#0d1b2a", 3) };
    case "bloque": {
      const letra = encima(luz);
      const filo = letra === "#ffffff" ? "#ffffff" : TINTA;
      return { fondo: luz, texto: letra, tenue: contraste(mezcla(letra, luz, 0.18), luz) >= 4.5 ? mezcla(letra, luz, 0.18) : letra, borde: `6px solid ${filo}`, radio: 20, sombra: `14px 14px 0 ${filo}`, relleno: [34, 44], viva: letra };
    }
    default:
      return claro
        ? { fondo: "#ffffff", texto: "#111111", tenue: "#5c5f66", borde: "2px solid #dcdde1", radio: 30, sombra: "0 18px 50px rgba(0,0,0,.16)", relleno: [34, 46], viva: legible(luz, "#ffffff", 3) }
        : { fondo: "#1b1c20", texto: "#ffffff", tenue: "#a6a9b2", borde: "2px solid #34363d", radio: 30, sombra: "0 22px 60px rgba(0,0,0,.5)", relleno: [34, 46], viva: legible(luz, "#1b1c20", 3) };
  }
};
