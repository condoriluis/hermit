// La edición a mano del video (`public/edicion.json`, lo escribe el usuario desde Hermit, V8): lo que cambia del estilo
// sin tocar la ficha ni la voz. Si el archivo no está (un video de antes), todo queda por omisión. La página del motor
// la lee una vez al abrir (`Video.tsx`) y la sirve `staticFile` igual en el render.
import { createContext, useContext } from "react";
import { getRemotionEnvironment, staticFile } from "remotion";

/** Una palabra de subtítulo editada a mano en el Editor: texto y sus segundos en la voz (los mismos que trae la
 *  declaración); `clave`, `caja` e `icono` son las marcas del karaoke (este estilo no las usa: las palabras se
 *  reparten en grupos y la que suena se pinta con `colores.activa`). Con `frases` presente, esto reemplaza a los
 *  grupos medidos (`palabras.ts`) solo para los subtítulos. */
export type PalabraEdicion = { t: string; s: number; e: number; clave?: boolean; caja?: boolean; icono?: string | null };
export type FraseEdicion = { palabras: PalabraEdicion[] };

/** Los tres estados del karaoke palabra a palabra: la que suena (`activa`), las del grupo ya dichas (`resto`) y las
 *  que faltan (`inactiva`). Cada color es #rrggbb; el que no se dice queda como la ficha lo declaró. */
export type ColoresEdicion = { activa?: string; resto?: string; inactiva?: string };

/** Lo que se puede retocar de los subtítulos; lo que no se dice, va como el estilo lo trae. */
export type SubtitulosEdicion = {
  /** El tamaño de la letra en px (84 por omisión). */
  tamano?: number;
  /** Los colores del karaoke (activa / resto / inactiva); sin ellos, los de `estilo.subtitulos` de la ficha. */
  colores?: ColoresEdicion;
  /** La fuente: el id del registro global (`shared/fuentes.ts`: archivo, anton, inter…); sin ella, Archivo Black. */
  fuente?: string;
  /** Cuánto se corre el texto en horizontal y en vertical, en px. */
  desplazaX?: number;
  desplazaY?: number;
  /** Las frases de los subtítulos tal como las dejó el Editor (texto y tiempos por palabra, una frase = un grupo en
   *  pantalla); sin ellas, los grupos medidos de la voz. */
  frases?: FraseEdicion[];
};

/** Cómo se entra a un plano del video (V8); sin entrada, el corte o el desliz de siempre. */
export type Entrada = "desenfoque" | "destello" | "fundido";
export type EscenaEdicion = { entrada?: Entrada };

/** Lo cambiado en una capa editable (los letreros de un lugar): sus textos, su tramo en cuadros y la huella de la capa
 *  sobre la que se hizo. La escribe Hermit; todo puede faltar o venir mal. */
export type CapaEdicion = { texto?: unknown; textos?: unknown; f0?: unknown; f1?: unknown; huella?: unknown };

export type Edicion = { subtitulos?: SubtitulosEdicion; escenas?: Record<string, EscenaEdicion>; capas?: Record<string, CapaEdicion> };

const ENTIDADES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const entidades = (t: string) =>
  t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (e, c: string) =>
    c[0] === "#" ? String.fromCodePoint(/^#x/i.test(c) ? Number.parseInt(c.slice(2), 16) : Number(c.slice(1))) : (ENTIDADES[c.toLowerCase()] ?? e),
  );
/** Los textos visibles de una capa, en orden (los mismos que lee Hermit: `piezasDeTexto` de `shared/recortes.ts`). */
export const piezasDeTexto = (html: string): string[] => html.split(/<[^>]*>/).map((t) => entidades(t).replace(/\s+/g, " ").trim()).filter(Boolean);

/** La huella de una versión de una capa: la misma que `huellaDeCapa` de `shared/recortes.ts`, con la que Hermit guarda
 *  cada cambio (`server/stickman-unicos.test.ts` comprueba que dan lo mismo). */
export const huellaDeCapa = (pieza: unknown, html: unknown, f0: unknown, f1: unknown): string => {
  const s = JSON.stringify([
    typeof pieza === "string" ? pieza : "",
    typeof html === "string" ? piezasDeTexto(html) : [],
    Math.round(Number(f0)) || 0,
    Math.round(Number(f1)) || 0,
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
};

/** Cuánto dura cada entrada, en cuadros. */
export const DURACION_ENTRADA: Record<Entrada, number> = { desenfoque: 8, destello: 10, fundido: 14 };

/** La entrada elegida a mano para el plano `indice` (su id es `plano-N`, el mismo de `ESCENAS`) en el cuadro `f`,
 *  que arrancó en el cuadro `f0`; `k` va de 0 (recién entra) a 1 (ya está), o null si no hay entrada. */
export const entradaEn = (f: number, f0: number, indice: number, ed: Edicion): { tipo: Entrada; k: number } | null => {
  const tipo = ed.escenas?.[`plano-${indice + 1}`]?.entrada;
  if (!tipo || !(tipo in DURACION_ENTRADA)) return null;
  const d = f - f0;
  if (d < 0 || d >= DURACION_ENTRADA[tipo]) return null;
  return { tipo, k: d / DURACION_ENTRADA[tipo] };
};

export const EdicionContexto = createContext<Edicion>({});
export const useEdicion = () => useContext(EdicionContexto);

/** Lee `public/edicion.json`; si no está o no es un objeto, vacío (los videos de antes no lo traen). */
export const leerEdicion = async (): Promise<Edicion> => {
  try {
    const r = await fetch(staticFile("edicion.json"));
    if (!r.ok) return {};
    const d = await r.json();
    return d && typeof d === "object" && !Array.isArray(d) ? (d as Edicion) : {};
  } catch {
    return {};
  }
};

/**
 * La edición a mano puede cambiar con la previa ya abierta (el Editor la guarda en `public/edicion.json`). En el motor
 * en vivo de Hermit, la página la entrega en cuanto el Inspector la cambia (`__hermitEdicion`), sin recargar ni
 * preguntar; fuera de él (el Studio de Remotion) se relee cada ~1,5 s y se avisa solo si cambió. En el
 * render no se vigila: ya se leyó al abrir, y un video no cambia a mitad de dibujarse. Devuelve la función que lo para.
 */
export const vigilarEdicion = (poner: (ed: Edicion) => void, cada = 1500): (() => void) => {
  const oyentes = (globalThis as { __hermitEdicion?: Set<(ed: unknown) => void> }).__hermitEdicion;
  if (oyentes) {
    const oir = (ed: unknown) => poner(ed && typeof ed === "object" && !Array.isArray(ed) ? (ed as Edicion) : {});
    oyentes.add(oir);
    return () => void oyentes.delete(oir);
  }
  if (getRemotionEnvironment().isRendering) return () => {};
  let ultimo = "";
  const id = setInterval(() => {
    void leerEdicion().then((ed) => {
      const firma = JSON.stringify(ed);
      if (firma === ultimo) return;
      ultimo = firma;
      poner(ed);
    });
  }, cada);
  return () => clearInterval(id);
};
