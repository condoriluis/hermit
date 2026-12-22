// La edición a mano del video (`public/edicion.json`, lo escribe el usuario desde Hermit, V8): cómo se entra a cada
// escena del montaje y lo que cambió de las capas del estilo (`capas`: sus palabras y sus tramos, Spec 15.P). Lo demás
// del estilo no se toca aquí. Si el archivo no está (un video de antes), todo queda por omisión. La composición la lee
// una vez al abrir; en el render la sirve `staticFile` igual. Este archivo no importa nada: sus funciones son puras y
// `server/edicion-capas.test.ts` las prueba tal cual.

/** Cómo se entra a una escena del video; sin entrada, el corte seco de siempre. */
export type Entrada = "desenfoque" | "destello" | "fundido";
export type EscenaEdicion = { entrada?: Entrada };

/** Lo que el Editor cambió de una capa: su texto (o cada texto de una tarjeta) y sus cuadros de entrada y salida. Llega
 *  de un archivo que se puede editar a mano: cada campo se comprueba al usarlo. */
export type CapaEdicion = { texto?: unknown; textos?: unknown; f0?: unknown; f1?: unknown };

export type Edicion = { escenas?: Record<string, EscenaEdicion>; capas?: Record<string, CapaEdicion> };

/** Cuánto dura cada entrada, en cuadros. */
export const DURACION_ENTRADA: Record<Entrada, number> = { desenfoque: 8, destello: 10, fundido: 14 };

/** La entrada que toca en este cuadro para las escenas del montaje (`datos.escenas`): `k` de 0 (recién entra) a 1 (ya
 *  está), o null. Las escenas van por su `nombre`, que es su id en `edicion.json`. El tipo va con su forma: el
 *  desenfoque se pinta como filtro sobre el cuadro y el destello y el fundido como capa encima. */
export type EntradaFx = { tipo: "desenfoque"; k: number } | { tipo: "destello" | "fundido"; k: number };
export const entradaEn = (f: number, escenas: { nombre: string; f0: number }[], ed: Edicion): EntradaFx | null => {
  for (const e of escenas) {
    const tipo = ed.escenas?.[e.nombre]?.entrada;
    // Un edicion.json editado a mano puede traer algo que no está en la lista: se ignora, no rompe el render.
    if (!tipo || !(tipo in DURACION_ENTRADA)) continue;
    const d = f - e.f0;
    if (d < 0 || d >= DURACION_ENTRADA[tipo]) continue;
    const k = d / DURACION_ENTRADA[tipo];
    return tipo === "desenfoque" ? { tipo, k } : { tipo, k };
  }
  return null;
};

/** Lee `public/edicion.json` (su `url`, la de `staticFile`); si no está o no es un objeto, vacío (los videos de antes
 *  no lo traen). */
export const leerEdicion = async (url: string): Promise<Edicion> => {
  try {
    const r = await fetch(url);
    if (!r.ok) return {};
    const d = await r.json();
    return d && typeof d === "object" && !Array.isArray(d) ? (d as Edicion) : {};
  } catch {
    return {};
  }
};

const ENTIDADES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const leer = (t: string) =>
  t
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (e, c: string) =>
      c[0] === "#"
        ? String.fromCodePoint(c[1] === "x" || c[1] === "X" ? Number.parseInt(c.slice(2), 16) : Number(c.slice(1)))
        : (ENTIDADES[c.toLowerCase()] ?? e),
    )
    .replace(/\s+/g, " ")
    .trim();
const escribir = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

/** Los textos visibles de una capa, en orden (los mismos que lee Hermit: `piezasDeTexto` de `shared/recortes.ts`). */
export const piezasDeTexto = (html: string): string[] => html.split(/<[^>]*>/).map(leer).filter(Boolean);

/** El HTML con cada texto visible cambiado por el suyo de `nuevos` (`undefined`: queda el del estilo). */
function conTextos(html: string, nuevos: (string | undefined)[]): string {
  let i = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((t) => {
      if (t.startsWith("<") || !leer(t)) return t;
      const nuevo = nuevos[i++];
      return nuevo === undefined ? t : escribir(nuevo);
    })
    .join("");
}

const cuadro = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

/** Una capa de la composición, en lo que importa para fundirle lo cambiado. */
export type CapaHtml = { id: string; f0: number; f1: number; html: string; editable?: boolean };

/**
 * Las capas con lo que el Editor les cambió (`ed.capas`, por su id): solo las que el estilo declaró `editable`. El
 * texto de un título va entero en su pieza; en una línea de karaoke (una pieza por palabra), una palabra por pieza y la
 * última se lleva las que sobran. `textos` cambia cada texto de una tarjeta por el suyo. El tramo nuevo vale si queda
 * dentro del video y con el fin después del inicio. Lo desconocido o mal formado se ignora: nunca rompe el render.
 * `corridas` dice cuántos cuadros se corrió el inicio de cada capa movida, para correr con ella sus animaciones.
 * Una capa sin cambios es la misma (el mismo objeto): un video de antes da a la plantilla lo mismo que antes.
 */
export function conCapas<C extends CapaHtml>(
  clips: C[],
  ed: Edicion,
  duracion: number,
): { clips: C[]; corridas: Record<string, number> } {
  const corridas: Record<string, number> = {};
  const capas = ed.capas && typeof ed.capas === "object" && !Array.isArray(ed.capas) ? ed.capas : {};
  const fuera = clips.map((c) => {
    const o = Object.hasOwn(capas, c.id) ? capas[c.id] : undefined;
    if (!c.editable || !o || typeof o !== "object" || Array.isArray(o)) return c;
    let html = c.html;
    if (Array.isArray(o.textos)) {
      html = conTextos(html, o.textos.map((t) => (typeof t === "string" ? t.trim() : undefined)));
    } else if (typeof o.texto === "string" && o.texto.trim()) {
      const n = piezasDeTexto(html).length;
      const palabras = o.texto.trim().split(/\s+/);
      html = conTextos(html, n <= 1 ? [palabras.join(" ")] : Array.from({ length: n }, (_, i) => (i < n - 1 ? (palabras[i] ?? "") : palabras.slice(i).join(" "))));
    }
    const f0 = cuadro(o.f0) ?? c.f0;
    const f1 = cuadro(o.f1) ?? c.f1;
    const tramo = f1 > f0 && f1 <= duracion;
    if (tramo && f0 !== c.f0) corridas[c.id] = f0 - c.f0;
    if (html === c.html && (!tramo || (f0 === c.f0 && f1 === c.f1))) return c;
    return { ...c, html, ...(tramo ? { f0, f1 } : {}) };
  });
  return { clips: fuera, corridas };
}
