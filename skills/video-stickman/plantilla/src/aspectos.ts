import { FICHA } from "./ficha";

/**
 * ASPECTOS · con qué mano está dibujado el video: la tinta, los colores, el papel y la letra de los subtítulos.
 * La ficha elige uno por el tema (`aspecto: "tinta"`); sin él, `cuento`, el de siempre. Aquí van solo los datos: los
 * dibujan `dibujo.ts` (los pases de la imagen) y `Video.tsx` (los subtítulos y los bordes).
 *
 * El personaje no cambia de dibujo en ninguno: ni la trama ni el rayado lo pisan, para que se le reconozca siempre.
 */
export type NombreAspecto = "cuento" | "tinta" | "acuarela" | "comic" | "cuaderno" | "grabado";
export type Aspecto = {
  /** el número con que lo conocen los pases de `dibujo.ts` */
  id: number;
  /** grosor de la línea (píxeles a 1080), su color (0-1) y cuánto toma del color que pisa */
  grosor: number;
  tinta: [number, number, number];
  toma: number;
  /** tamaño de la pincelada y desenfoque del fondo */
  pincel: number;
  desenfoque: number;
  /** el filtro del cuadro y el borde que lo cierra (CSS) */
  filtro: string;
  borde: string;
  /** `tam`: píxeles; `ancho`: lo que ocupa una letra de media, en veces `tam` (dice cuántas caben en el renglón); `borde`: el color que rodea la letra. Los tres colores van a 4,5:1 o más contra él, también el de lo
   *  que aún no se dice (un test lo mide) */
  subtitulos: { fuente: string; ancho: number; tam: number; borde: string; activa: string; resto: string; inactiva: string; sombra: string; mayusculas: boolean };
};
/** el borde de la letra: la rodea entera, así que cada color se lee contra él, sea claro u oscuro lo que haya detrás */
const sombra = (k: string, g = 9) =>
  [...Array.from({ length: 16 }, (_, i) => `${(Math.cos((i * Math.PI) / 8) * g).toFixed(1)}px ${(Math.sin((i * Math.PI) / 8) * g).toFixed(1)}px 0 ${k}`), `0 0 14px ${k}`, `0 ${g + 3}px 0 ${k}`, "0 10px 24px rgba(0,0,0,0.5)"].join(", ");

export const ASPECTOS: Record<NombreAspecto, Aspecto> = {
  // el de siempre: pintura cálida con línea marrón
  cuento: {
    id: 0, grosor: 3.5, tinta: [0.055, 0.035, 0.028], toma: 0.3, pincel: 4, desenfoque: 1,
    filtro: "contrast(1.06) saturate(1.1)", borde: "radial-gradient(ellipse at 50% 45%, transparent 55%, rgba(10,6,2,0.55) 100%)",
    subtitulos: {
      fuente: "archivo", ancho: 0.72, tam: 88, borde: "#111111", activa: "#C6F94D", resto: "#ffffff", inactiva: "#b8b8b8", mayusculas: true, sombra: sombra("#111111"),
    },
  },
  // misterio y crimen: tinta china en cuatro grises, y solo el rojo y el personaje con color (lo dorado, apenas)
  tinta: {
    id: 1, grosor: 5, tinta: [0.012, 0.014, 0.022], toma: 0, pincel: 6, desenfoque: 0.6,
    filtro: "contrast(1.05)", borde: "radial-gradient(ellipse at 50% 45%, transparent 48%, rgba(4,5,10,0.72) 100%)",
    subtitulos: { fuente: "bebas", ancho: 0.37, tam: 112, borde: "#0b0c12", activa: "#ff5a48", resto: "#f6f2e8", inactiva: "#b9b4a8", mayusculas: true, sombra: sombra("#0b0c12") },
  },
  // lo tierno: aguada clara que se deshace en el papel, con línea de lápiz
  acuarela: {
    id: 2, grosor: 2.4, tinta: [0.2, 0.14, 0.15], toma: 0.35, pincel: 7, desenfoque: 1.1,
    filtro: "saturate(1.08)", borde: "radial-gradient(ellipse at 50% 48%, transparent 62%, rgba(252,246,232,0.6) 100%)",
    subtitulos: { fuente: "varela", ancho: 0.55, tam: 92, borde: "#4a3340", activa: "#ffd45c", resto: "#fffdf6", inactiva: "#d9cbd0", mayusculas: false, sombra: sombra("#4a3340") },
  },
  // el humor y la acción: colores planos, puntos de imprenta en la sombra y línea gorda
  comic: {
    id: 3, grosor: 5.6, tinta: [0.01, 0.008, 0.016], toma: 0, pincel: 5, desenfoque: 0.35,
    filtro: "contrast(1.04) saturate(1.12)", borde: "none",
    subtitulos: { fuente: "lilita", ancho: 0.56, tam: 98, borde: "#15101c", activa: "#ffe14a", resto: "#ffffff", inactiva: "#bdb7c9", mayusculas: true, sombra: sombra("#15101c") },
  },
  // explicar algo: lápices de colores sobre un cuaderno de cuadros, con bolígrafo azul
  cuaderno: {
    id: 4, grosor: 3.8, tinta: [0.004, 0.005, 0.012], toma: 0, pincel: 5, desenfoque: 0.45,
    filtro: "none", borde: "none",
    subtitulos: { fuente: "marcador", ancho: 0.55, tam: 92, borde: "#1c2f6b", activa: "#ffe066", resto: "#ffffff", inactiva: "#c3cdec", mayusculas: false, sombra: sombra("#1c2f6b") },
  },
  // lo antiguo: lámina de libro viejo, con el sombreado a buril
  grabado: {
    id: 5, grosor: 3.8, tinta: [0.006, 0.004, 0.003], toma: 0, pincel: 5, desenfoque: 0.4,
    filtro: "none", borde: "radial-gradient(ellipse at 50% 48%, transparent 55%, rgba(74,40,14,0.5) 100%)",
    subtitulos: { fuente: "playfair", ancho: 0.52, tam: 96, borde: "#2a160b", activa: "#ffcf6b", resto: "#fff6e2", inactiva: "#cdb896", mayusculas: false, sombra: sombra("#2a160b") },
  },
};

const pedido = FICHA.aspecto ?? "cuento";
if (!Object.hasOwn(ASPECTOS, pedido)) throw new Error(`src/ficha.ts: \`aspecto\` es «${pedido}». Los que hay: ${Object.keys(ASPECTOS).join(", ")}.`);
export const ASPECTO = ASPECTOS[pedido];
