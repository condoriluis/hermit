// Medidas y colores del estilo: en vertical, texto arriba, diagrama al centro y el personaje abajo; en horizontal, el
// personaje a la derecha y el texto abajo (`ZONA`). Lo único de collage es el personaje, una foto recortada como
// sticker. Los colores de fondo son de cada video (`PALETA`).
import { loadFont as anton } from "@remotion/google-fonts/Anton";
import { loadFont as archivo } from "@remotion/google-fonts/Archivo";
import { loadFont as archivoBlack } from "@remotion/google-fonts/ArchivoBlack";
import { loadFont as arimo } from "@remotion/google-fonts/Arimo";
import { loadFont as bebas } from "@remotion/google-fonts/BebasNeue";
import { loadFont as bodoni } from "@remotion/google-fonts/BodoniModa";
import { loadFont as caveat } from "@remotion/google-fonts/Caveat";
import { loadFont as courier } from "@remotion/google-fonts/CourierPrime";
import { loadFont as figtree } from "@remotion/google-fonts/Figtree";
import { loadFont as inter } from "@remotion/google-fonts/Inter";
import { loadFont as jbmono } from "@remotion/google-fonts/JetBrainsMono";
import { loadFont as lilita } from "@remotion/google-fonts/LilitaOne";
import { loadFont as marcador } from "@remotion/google-fonts/PermanentMarker";
import { loadFont as newsreader } from "@remotion/google-fonts/Newsreader";
import { loadFont as playfair } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as silkscreen } from "@remotion/google-fonts/Silkscreen";
import { loadFont as varela } from "@remotion/google-fonts/VarelaRound";
import formato from "./datos/formato.json";
import momentos from "./datos/momentos.json";
import { CON_PERSONAJE } from "./marca";

/**
 * El formato del video, el que eligió el usuario en Hermit (la línea `Formato:`; `nuevo.py --formato` lo deja en
 * datos/formato.json): vertical, 1080×1920 (TikTok, Reels, Shorts), u horizontal, 1920×1080 (YouTube). Se compone en
 * ese desde el principio: nada se recorta ni se rellena al otro (FORMATO.md de video-base).
 */
export const HORIZONTAL = formato.formato === "horizontal";
export const ANCHO = HORIZONTAL ? 1920 : 1080;
export const ALTO = HORIZONTAL ? 1080 : 1920;
export const FPS = 30;
/** El tamaño de los subtítulos en px del video (74 por omisión; `edicion.json` puede cambiarlo). */
export const SUBTAM = 74;

const FIGMA = { weights: ["400", "500", "600", "700", "800"] as ("400" | "500" | "600" | "700" | "800")[], subsets: ["latin", "latin-ext"] as ("latin" | "latin-ext")[] };
const DE_PANTALLA = { weights: ["400"] as "400"[], subsets: ["latin"] as "latin"[] };
const letra = figtree("normal", FIGMA);
const mono_ = jbmono("normal", { weights: ["400", "500", "700"], subsets: ["latin"] });
const marcador_ = marcador("normal", DE_PANTALLA);
export const LETRA = letra.fontFamily;
export const MONO = mono_.fontFamily;
// Lo que el personaje escribe a mano en su cartel.
export const MARCADOR = marcador_.fontFamily;

/**
 * Todas las fuentes del registro global (`shared/fuentes.ts`), por su id: el Editor las ofrece en el selector de
 * subtítulos y `edicion.json` guarda el id; aquí se resuelve a la familia CSS que Remotion cargó. Las de pantalla
 * (Anton, Bebas…) solo tienen el peso 400: el negrita del karaoke la sintetiza el navegador, como en sus estilos.
 */
const cargadas: Record<string, ReturnType<typeof figtree>> = {
  inter: inter("normal", FIGMA),
  anton: anton("normal", DE_PANTALLA),
  archivo: archivoBlack("normal", DE_PANTALLA),
  bebas: bebas("normal", DE_PANTALLA),
  varela: varela("normal", DE_PANTALLA),
  courier: courier("normal", { weights: ["400", "700"], subsets: ["latin"] }),
  figtree: letra,
  jbmono: mono_,
  marcador: marcador_,
  lilita: lilita("normal", DE_PANTALLA),
  silkscreen: silkscreen("normal", { weights: ["400", "700"], subsets: ["latin"] }),
  newsreader: newsreader("normal", { weights: ["400", "600", "700"], subsets: ["latin", "latin-ext"] }),
  playfair: playfair("italic", { weights: ["400", "700"], subsets: ["latin", "latin-ext"] }),
  arimo: arimo("normal", { weights: ["400", "700"], subsets: ["latin"] }),
  bodoni: bodoni("normal", { weights: ["400", "700"], subsets: ["latin", "latin-ext"] }),
  caveat: caveat("normal", { weights: ["400", "700"], subsets: ["latin"] }),
  "archivo-var": archivo("normal", { weights: ["400", "600", "700"], subsets: ["latin"] }),
};
export const FAMILIA_FUENTE: Record<string, string> = {
  // «mono» era el id viejo de la monoespaciada antes del registro global: las ediciones guardadas siguen valiendo.
  ...Object.fromEntries(Object.entries(cargadas).map(([id, f]) => [id, f.fontFamily])),
  mono: MONO,
};
/** Cuando ya cargaron todas: los subtítulos miden cada palabra, y medir con la fuente de reserva las encima. */
export const FUENTES = Promise.all(Object.values(cargadas).map((f) => f.waitUntilDone()));

export type Tema = "oscuro" | "claro";

/**
 * Los colores de este video (la `paleta` de momentos.json): el fondo de los capítulos oscuros, con texto blanco encima
 * (oscuro de verdad: un azul noche, un verde bosque, un café de madera vieja), el de los claros, con texto negro (un
 * papel, un hielo, un arena), y la luz de contra que tiñe los bordes. Sin paleta, un negro y un blanco.
 */
export const PALETA = { oscuro: "#0f0f0f", claro: "#f9f9f9", luz: "#f5a524", ...(momentos as { paleta?: object }).paleta };
/** La cuadrícula del piso (`rejilla` de momentos.json, sí por omisión). */
export const REJILLA = (momentos as { rejilla?: boolean }).rejilla ?? true;

/** Mezcla dos colores #rrggbb: `t` = 0 es `a`, 1 es `b`. */
const mezcla = (a: string, b: string, t: number) => {
  const c = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t).toString(16).padStart(2, "0")).join("");
};

// Lo demás sale del fondo, en las mismas proporciones que el negro y el blanco de los primeros videos.
const oscuro = PALETA.oscuro;
const claro = PALETA.claro;
export const COLORES = {
  oscuro: {
    fondo: oscuro,
    linea: mezcla(oscuro, "#ffffff", 0.03),
    texto: "#ffffff",
    tenue: "#8a8a8a",
    tarjeta: mezcla(oscuro, "#ffffff", 0.03),
    tarjeta2: mezcla(oscuro, "#ffffff", 0.058),
    borde: mezcla(oscuro, "#ffffff", 0.11),
    sombra: "0 18px 50px rgba(0,0,0,0.55)",
    solido: mezcla(oscuro, "#ffffff", 0.12), // lo que tiene que verse de lejos: los bloques de la cadena
    rejilla: mezcla(oscuro, "#ffffff", 0.067),
  },
  claro: {
    fondo: claro,
    linea: mezcla(claro, "#000000", 0.036),
    texto: "#111111",
    tenue: "#8f8f8f",
    tarjeta: "#ffffff",
    tarjeta2: mezcla(claro, "#000000", 0.02),
    borde: mezcla(claro, "#000000", 0.08),
    sombra: "0 14px 40px rgba(0,0,0,0.10)",
    solido: "#1b1b1b",
    rejilla: mezcla(claro, "#000000", 0.084),
  },
};

// Colores con significado, iguales en los dos temas.
export const AZUL = "#2f80ed"; // la caja de selección
export const VERDE = "#22c55e";
export const ROJO = "#ef4444";
export const NARANJA = "#f7931a";
export const MIEL = "#f5a524"; // el oro: el protagonista y la luz de estudio

/**
 * Un color, un significado, igual en todo el video (y en el 3D). Lo que no significa nada (los bloques de la cadena)
 * usa DECORATIVOS, que no se cruzan con estos. Cada video dice en su guion qué es cada uno y, si necesita otro
 * significado, lo suma aquí. En Berachain: protagonista = BERA, segundo = BGT, ajeno = las monedas de otras cadenas,
 * regla = Proof of Liquidity y el canje 1:1.
 */
export const SIGNIFICA = {
  protagonista: MIEL, // el protagonista del video y lo que vale
  segundo: "#ff6f1a", // lo segundo en importancia de la historia
  ajeno: "#c3c9d2", // lo de otros: lo que no es del protagonista
  dinero: VERDE, // dinero
  pierde: ROJO, // lo que se pierde, se rompe, se vende o no se puede
  regla: AZUL, // las reglas del sistema: quién manda, cómo funciona
  apagado: "#7a7a7a", // lo jubilado, lo detenido
};
export const DECORATIVOS = ["#a855f7", "#ec4899", "#14b8a6", "#6366f1", "#d946ef", "#8b5cf6"];

/**
 * Dónde va cada cosa en el cuadro. Lo fijo en la pantalla (un índice, el cierre) se coloca con esto, no con números de
 * un formato.
 * - Vertical: el texto arriba, el mundo al centro y el personaje abajo. TikTok tapa ~140 px a la derecha (botones) y
 *   ~360 abajo (usuario y texto): lo importante va al centro.
 * - Horizontal: el personaje en el tercio de la derecha, el texto en el tercio de abajo, a su izquierda, y lo que se
 *   explica arriba a la izquierda; el mundo ocupa todo el ancho. Un margen del 5 % por lado. La letra no se encoge
 *   (un horizontal se ve más chico): la misma que en vertical. Sin personaje, el texto y la escena van centrados a lo
 *   ancho.
 *
 * `texto`: el centro (x) y la altura del primer renglón, y su ancho máximo. `escena`: donde va lo 2D fijo y lo que
 * enseña cada toma (encuadra.ts deja 30 px arriba y 70 abajo); `mira`, dónde cae en la pantalla lo que mira la cámara;
 * `indice`, dónde empieza lo de la toma si hay un índice fijo arriba (1 · 2 · 3). `personaje`: su lado, su centro (x)
 * y cuánto sube cuando enseña algo (en vertical, sobre el texto de TikTok).
 */
const ESCENA_H = { arriba: 40, abajo: 790, izquierda: 96, derecha: CON_PERSONAJE ? 1290 : 1824 };
export const ZONA = HORIZONTAL
  ? {
      texto: { x: CON_PERSONAJE ? 693 : 960, centro: 862, ancho: CON_PERSONAJE ? 1180 : 1600 },
      escena: ESCENA_H,
      mira: [(ESCENA_H.izquierda + ESCENA_H.derecha) / 2, 395] as [number, number],
      indice: 150,
      personaje: { alto: 600, x: 1580, sube: 40 },
    }
  : {
      texto: { x: 540, centro: 330, ancho: 940 },
      escena: { arriba: 470, abajo: 1390, izquierda: 90, derecha: 990 },
      mira: [540, 880] as [number, number],
      indice: 575,
      personaje: { alto: 600, x: 540, sube: 140 },
    };
