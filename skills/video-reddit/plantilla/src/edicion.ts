// La edición a mano del video (`public/edicion.json`, lo escribe el usuario desde Hermit, V8): cómo se entra a cada
// escena del montaje y lo que cambió de las capas del estilo (`capas`: sus palabras y sus tramos, Spec 15.P). Lo demás
// del estilo no se toca aquí. Si el archivo no está (un video de antes), todo queda por omisión. La composición la lee
// una vez al abrir; en el render la sirve `staticFile` igual. Este archivo no importa nada: sus funciones son puras y
// `server/capas-relato.test.ts` las prueba tal cual (la regla es la de Publicidad, 15.P).

/** Cómo se entra a una escena del video; sin entrada, el corte seco de siempre. */
export type Entrada = "desenfoque" | "destello" | "fundido";
export type EscenaEdicion = { entrada?: Entrada };

/** Lo que el Editor cambió de una capa: su texto (o cada texto de una tarjeta), sus cuadros de entrada y salida, y la
 *  huella de la versión de la capa sobre la que se hizo (`huellaDeCapa`). Llega de un archivo que se puede editar a
 *  mano: cada campo se comprueba al usarlo. */
export type CapaEdicion = { texto?: unknown; textos?: unknown; f0?: unknown; f1?: unknown; huella?: unknown };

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

/** La huella de una versión de una capa: su pieza, sus textos visibles y sus cuadros, en 8 cifras hexadecimales
 *  (FNV-1a de 32 bits). Un cambio solo se aplica si se hizo sobre la capa que tiene ahora su id: si el agente rehace el
 *  video en la misma carpeta, lo de una capa vieja no cae en otra. La misma que `huellaDeCapa` de `shared/recortes.ts`
 *  (Hermit la escribe al guardar); `server/capas-relato.test.ts` comprueba que dan lo mismo. */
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

/** El HTML con cada texto visible cambiado por el suyo de `nuevos` (`undefined`: queda el del estilo). Varias palabras
 *  para una pieza con `id` (la última de una línea de karaoke) van cada una en su copia de esa pieza, con su espacio:
 *  `id="<id>-2" data-de="<id>"`, que la composición enciende en su parte del tramo. Juntas en una sola, la palabra
 *  resaltada crece encima de sus vecinas. */
function conTextos(html: string, nuevos: (string | string[] | undefined)[]): string {
  let i = 0;
  const partes = html.split(/(<[^>]*>)/);
  return partes
    .map((t, k) => {
      if (t.startsWith("<") || !leer(t)) return t;
      const nuevo = nuevos[i++];
      if (nuevo === undefined) return t;
      if (typeof nuevo === "string") return escribir(nuevo);
      const abre = partes[k - 1] ?? "";
      const cierra = partes[k + 1] ?? "";
      const id = /\sid="([^"]+)"/.exec(abre)?.[1];
      if (!id || !cierra.startsWith("</")) return escribir(nuevo.join(" "));
      return nuevo
        .map((p, j) => (j ? `${cierra} ${abre.replace(/\sid="[^"]+"/, ` id="${id}-${j + 1}" data-de="${id}"`)}` : "") + escribir(p))
        .join("");
    })
    .join("");
}

const cuadro = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

/** Una capa de la composición, en lo que importa para fundirle lo cambiado. */
export type CapaHtml = { id: string; f0: number; f1: number; html: string; pieza?: string; editable?: boolean };

/**
 * Las capas con lo que el Editor les cambió (`ed.capas`, por su id): solo las que el estilo declaró `editable`, y solo
 * si el cambio trae la huella de la capa tal como está (si no, es de otra versión de la capa y se ignora). El texto de
 * un título va entero en su pieza; en una línea de karaoke (una pieza por palabra), una palabra por pieza, y las que
 * sobran en copias de la última (`conTextos`). `textos` cambia cada texto de una tarjeta por el suyo. El tramo nuevo vale si queda
 * dentro del video y con el fin después del inicio. Lo desconocido o mal formado se ignora: nunca rompe el render.
 * `corridas` dice cuántos cuadros se corrió el inicio de cada capa movida, para correr con ella sus animaciones, y
 * `finales` cuántos se corrió su fin, para correr con él su salida (`corrimiento`).
 * Una capa sin cambios es la misma (el mismo objeto): un video de antes da a la plantilla lo mismo que antes.
 */
export function conCapas<C extends CapaHtml>(
  clips: C[],
  ed: Edicion,
  duracion: number,
): { clips: C[]; corridas: Record<string, number>; finales: Record<string, number> } {
  const corridas: Record<string, number> = {};
  const finales: Record<string, number> = {};
  const capas = ed.capas && typeof ed.capas === "object" && !Array.isArray(ed.capas) ? ed.capas : {};
  const fuera = clips.map((c) => {
    const o = Object.hasOwn(capas, c.id) ? capas[c.id] : undefined;
    if (!c.editable || !o || typeof o !== "object" || Array.isArray(o)) return c;
    if (o.huella !== huellaDeCapa(c.pieza, c.html, c.f0, c.f1)) return c;
    let html = c.html;
    if (Array.isArray(o.textos)) {
      html = conTextos(html, o.textos.map((t) => (typeof t === "string" ? t.trim() : undefined)));
    } else if (typeof o.texto === "string" && o.texto.trim()) {
      const n = piezasDeTexto(html).length;
      const palabras = o.texto.trim().split(/\s+/);
      const resto = palabras.slice(n - 1);
      html = conTextos(
        html,
        n <= 1 ? [palabras.join(" ")] : Array.from({ length: n }, (_, i) => (i < n - 1 ? (palabras[i] ?? "") : resto.length > 1 ? resto : (resto[0] ?? ""))),
      );
    }
    const f0 = cuadro(o.f0) ?? c.f0;
    const f1 = cuadro(o.f1) ?? c.f1;
    const tramo = f1 > f0 && f1 <= duracion;
    if (tramo && f0 !== c.f0) corridas[c.id] = f0 - c.f0;
    if (tramo && f1 !== c.f1) finales[c.id] = f1 - c.f1;
    if (html === c.html && (!tramo || (f0 === c.f0 && f1 === c.f1))) return c;
    return { ...c, html, ...(tramo ? { f0, f1 } : {}) };
  });
  return { clips: fuera, corridas, finales };
}

/** Si una animación es la salida de su capa: la que la apaga (lleva su opacidad a 0, como el `tl.to` con que se va la
 *  tarjeta). Va pegada al fin de la capa; las demás (la entrada, encender y apagar una palabra del karaoke), al inicio. */
export const esSalida = (vars: unknown): boolean =>
  !!vars && typeof vars === "object" && (vars as { opacity?: unknown }).opacity === 0;

/** Cuántos cuadros se corre una animación (sus `vars`, como las guarda GSAP) de la capa `id` con lo que el Editor le
 *  cambió (`corridas` y `finales` de `conCapas`): la salida, lo que se corrió el fin; lo demás, lo que se corrió el
 *  inicio. Así una tarjeta alargada o acortada se apaga a la misma distancia de su nuevo fin. Sin cambio, 0. */
export const corrimiento = (
  vars: unknown,
  id: string,
  c: { corridas: Record<string, number>; finales: Record<string, number> },
): number => (esSalida(vars) ? c.finales[id] : c.corridas[id]) ?? 0;
