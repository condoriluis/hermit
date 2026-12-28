// La edición a mano del reel (`public/edicion.json`, lo escribe el usuario desde Hermit): lo que cambió de sus
// comentarios y sus letreros (`capas`: los textos y el tramo de cada entrada de `textos.json`, S-REE-2, con la regla de
// Publicidad de la Spec 15.P). Lo demás del reel no se toca aquí. Si el archivo no está (un reel de antes), todo queda
// por omisión. `Textos` (piezas.tsx) la lee una vez al abrir; en el render (también el de `scripts/final.py`, sin
// agente) la sirve `staticFile` igual. Este archivo no importa nada: sus funciones son puras y
// `server/capas-reel.test.ts` las prueba tal cual.

// ---- Lo común de las cinco plantillas con capas editables (Publicidad, Misterio y Crimen, el top, Política y las
// historias narradas): esta parte es la misma, letra por letra, en el `edicion.ts` de las cinco, y
// `server/capas-ajuste.test.ts` lo comprueba. Un cambio aquí va en las cinco.

/** Cómo se entra a una escena del video; sin entrada, el corte seco de siempre. */
export type Entrada = "desenfoque" | "destello" | "fundido";
export type EscenaEdicion = { entrada?: Entrada };

/** Lo que el Editor cambió de una capa: su texto (o cada texto de una tarjeta), sus cuadros de entrada y salida, y la
 *  huella de la versión de la capa sobre la que se hizo (`huellaDeCapa`). Llega de un archivo que se puede editar a
 *  mano: cada campo se comprueba al usarlo. Un texto trae sus saltos de línea como `\n`. */
export type CapaEdicion = { texto?: unknown; textos?: unknown; f0?: unknown; f1?: unknown; huella?: unknown };

export type Edicion = { escenas?: Record<string, EscenaEdicion>; capas?: Record<string, CapaEdicion> };

/** Cuánto dura cada entrada, en cuadros. */
export const DURACION_ENTRADA: Record<Entrada, number> = { desenfoque: 8, destello: 10, fundido: 14 };

/** La entrada que toca en este cuadro para las escenas del montaje (`datos.escenas`): `k` de 0 (recién entra) a 1 (ya
 *  está), o null. Las escenas van por su `nombre`, que es su id en `edicion.json`. El tipo va con su forma. Las
 *  tres se pintan como capa encima del cuadro: un `filter` en él mezclaría sus bordes con lo que hay fuera. */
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
const entidades = (t: string) =>
  t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (e, c: string) =>
    c[0] === "#"
      ? String.fromCodePoint(c[1] === "x" || c[1] === "X" ? Number.parseInt(c.slice(2), 16) : Number(c.slice(1)))
      : (ENTIDADES[c.toLowerCase()] ?? e),
  );
const leer = (t: string) => entidades(t).replace(/\s+/g, " ").trim();
/** Un texto con sus saltos de línea: los espacios juntos son uno, y un salto con sus espacios alrededor, un salto. */
const conSaltos = (t: string) =>
  t
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n")
    .trim();
const escribir = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
/** Un texto nuevo en el HTML: escapado, y cada salto de línea, un renglón (`<br>`, que también parte un `pre-line`). */
const dibujar = (t: string) => escribir(t).replace(/\n/g, "<br>");

/** Los textos visibles de una capa, en orden (los mismos que lee Hermit: `piezasDeTexto` de `shared/recortes.ts`). */
export const piezasDeTexto = (html: string): string[] => html.split(/<[^>]*>/).map(leer).filter(Boolean);

/** La huella de una versión de una capa: su pieza, sus textos visibles y sus cuadros, en 8 cifras hexadecimales
 *  (FNV-1a de 32 bits). Un cambio solo se aplica si se hizo sobre la capa que tiene ahora su id: si el agente rehace el
 *  video en la misma carpeta, lo de una capa vieja no cae en otra. La misma que `huellaDeCapa` de `shared/recortes.ts`
 *  (Hermit la escribe al guardar); los tests de cada estilo comprueban que dan lo mismo. Lee los textos en una línea:
 *  la huella de una capa no cambia por sus saltos ni por su caja. */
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

/** El HTML con cada texto visible cambiado por el suyo de `nuevos` (`undefined`: queda el del estilo). Lo que hay entre
 *  piezas (el espacio entre las palabras de una línea) se queda. Varias palabras para una pieza con `id` (la última de
 *  una línea de karaoke) van cada una en su copia de esa pieza, con su espacio: `id="<id>-2" data-de="<id>"`, que la
 *  composición enciende en su parte del tramo (juntas en una sola, la palabra resaltada crece encima de sus vecinas).
 *  Sin `id`, la pieza se las lleva todas, con su espacio. */
function conTextos(html: string, nuevos: (string | string[] | undefined)[]): string {
  let i = 0;
  const partes = html.split(/(<[^>]*>)/);
  return partes
    .map((t, k) => {
      if (t.startsWith("<") || !leer(t)) return t;
      const nuevo = nuevos[i++];
      if (nuevo === undefined) return t;
      if (typeof nuevo === "string") return dibujar(nuevo);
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

/** La caja de un texto, como la midió el director (`data-caja="<ancho> <tam> <em> <renglones>"`, la escribe `caja()` de
 *  `skills/video-base/scripts/declaracion.py`): el ancho en px donde tiene que caber, la letra del estilo en px (la más
 *  grande que puede tener), lo que ocupa cada carácter en em con la fuente del estilo, y cuántos renglones parte el
 *  estilo por su cuenta (1 si no parte: un `nowrap`, o un texto que va en una línea por diseño). */
export type Caja = { ancho: number; tam: number; em: number; renglones: number };

/** La caja de un `data-caja`, o undefined si no está o está mal (entonces el texto no se vuelve a medir). */
export const leerCaja = (v: unknown): Caja | undefined => {
  if (typeof v !== "string") return undefined;
  const n = v.trim().split(/\s+/).map(Number);
  if (n.length !== 4 || !n.every((x) => Number.isFinite(x) && x > 0)) return undefined;
  return { ancho: n[0], tam: n[1], em: n[2], renglones: Math.max(1, Math.floor(n[3])) };
};

/** La letra más chica que se usa, como parte de la del estilo: un 70 %, redondeado hacia arriba, para que se siga
 *  leyendo en un video vertical. Un texto que no cabe ni así se queda en ella, recortado dentro de su caja. */
const LETRA_MINIMA = 0.7;
const minima = (caja: Caja) => Math.min(Math.floor(caja.tam), Math.ceil(caja.tam * LETRA_MINIMA));

/** Cuántos renglones ocupa `texto` con la letra `tam` en la caja: cada salto escrito abre uno, y donde el estilo parte
 *  renglones, una palabra que no entra en el que va pasa al siguiente. Infinity si algo no cabe en el ancho. */
const renglonesCon = (texto: string, tam: number, caja: Caja): number => {
  const max = caja.ancho / (caja.em * tam);
  let n = 0;
  for (const linea of texto.split("\n")) {
    n++;
    if (caja.renglones <= 1) {
      if ([...linea].length > max) return Number.POSITIVE_INFINITY;
      continue;
    }
    let va = 0;
    for (const palabra of linea.split(" ").filter(Boolean)) {
      const l = [...palabra].length;
      if (l > max) return Number.POSITIVE_INFINITY;
      if (va && va + 1 + l > max) {
        n++;
        va = l;
      } else va += (va ? 1 : 0) + l;
    }
  }
  return n;
};

/**
 * La letra con que `texto` cabe en su caja: la del estilo si cabe, y si no, la más grande (en px enteros) con que cabe,
 * nunca menos de la mínima (`LETRA_MINIMA`). Cabe si cada renglón entra en el ancho y no hay más renglones que los que
 * parte el estilo; un salto que escribió el usuario es un renglón como cualquiera. Se mide por carácter (`em`), como el
 * director cuando no tiene la fuente: sin el navegador, para que la regla sea pura y la misma en todas partes (el
 * servidor tiene la misma en `shared/recortes.ts`, y `server/capas-ajuste.test.ts` comprueba que dicen lo mismo).
 */
export const tamQueCabe = (texto: string, caja: Caja): number => {
  let tam = Math.floor(caja.tam);
  while (tam > minima(caja) && renglonesCon(texto, tam, caja) > caja.renglones) tam--;
  return tam;
};

/** Si `texto` cabe en su caja con la letra de `tamQueCabe`: si no, ni con la mínima. */
export const cabeEnSuCaja = (texto: string, caja: Caja): boolean =>
  renglonesCon(texto, tamQueCabe(texto, caja), caja) <= caja.renglones;

const VACIAS = /^<(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)\b/i;

/**
 * El HTML `nuevo` (el de `antes` con otros textos) con la letra de cada caja cuyo texto cambió vuelta a medir
 * (`tamQueCabe`): cambia su `font-size`. Si no cabe ni con la mínima, va en ella y recortado dentro de su caja (su ancho
 * y sus renglones, centrada), para que nunca salga del cuadro ni tape lo de al lado, y lleva `data-no-cabe` (el Editor
 * avisa lo mismo). Una caja con el mismo texto, o sin `data-caja` (un video declarado antes de la caja), queda como
 * estaba.
 */
function conLetraQueCabe(antes: string, nuevo: string): string {
  const textos = (partes: string[]) => {
    const fuera: { i: number; caja: Caja; texto: string }[] = [];
    for (const [i, t] of partes.entries()) {
      const caja = t.startsWith("<") ? leerCaja(/\sdata-caja="([^"]*)"/.exec(t)?.[1]) : undefined;
      if (!caja) continue;
      let hondo = 1;
      let texto = "";
      for (let k = i + 1; k < partes.length && hondo > 0; k++) {
        const p = partes[k];
        if (!p.startsWith("<")) texto += p;
        else if (p.startsWith("</")) hondo--;
        else if (VACIAS.test(p)) texto += /^<br\b/i.test(p) ? "\n" : "";
        else if (!p.endsWith("/>")) hondo++;
      }
      fuera.push({ i, caja, texto: conSaltos(entidades(texto)) });
    }
    return fuera;
  };
  const partes = nuevo.split(/(<[^>]*>)/);
  const viejas = textos(antes.split(/(<[^>]*>)/));
  for (const [k, { i, caja, texto }] of textos(partes).entries()) {
    if (texto === viejas[k]?.texto) continue;
    const tag = partes[i];
    const cabe = cabeEnSuCaja(texto, caja);
    const recorte = /^<span\b/i.test(tag) ? "display:inline-block" : "margin-inline:auto";
    const letra = `font-size:${tamQueCabe(texto, caja)}px${cabe ? "" : `;overflow:hidden;max-width:${caja.ancho}px;max-height:${caja.renglones}lh;${recorte}`}`;
    partes[i] = /font-size:\s*[\d.]+px/.test(tag)
      ? tag.replace(/font-size:\s*[\d.]+px/, letra)
      : /\sstyle="/.test(tag)
        ? tag.replace(/\sstyle="([^"]*?);?"/, (_, s: string) => ` style="${s ? `${s};` : ""}${letra}"`)
        : tag.replace(/^<([a-z0-9-]+)/i, `<$1 style="${letra}"`);
    if (!cabe) partes[i] = partes[i].replace(/\s*(\/?>)$/, " data-no-cabe$1");
  }
  return partes.join("");
}

const cuadro = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined);

/** Una capa de la composición, en lo que importa para fundirle lo cambiado. */
export type CapaHtml = { id: string; f0: number; f1: number; html: string; pieza?: string; editable?: boolean };

/**
 * Las capas con lo que el Editor les cambió (`ed.capas`, por su id): solo las que el estilo declaró `editable`, y solo
 * si el cambio trae la huella de la capa tal como está (si no, es de otra versión de la capa y se ignora). El texto de
 * un título va entero en su pieza, con sus saltos de línea; en una línea de karaoke (una pieza por palabra), una palabra
 * por pieza, y las que sobran en copias de la última (`conTextos`). Una línea de subtítulos va en un renglón: un salto
 * ahí es un espacio. `textos` cambia cada texto de una tarjeta por el suyo, con sus saltos. Cada texto cambiado vuelve a
 * medir su letra para caber en su caja (`conLetraQueCabe`). El tramo nuevo vale si queda dentro del video y con el fin
 * después del inicio. Lo desconocido o mal formado se ignora: nunca rompe el render.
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
      html = conTextos(html, o.textos.map((t) => (typeof t === "string" ? conSaltos(t) : undefined)));
    } else if (typeof o.texto === "string" && o.texto.trim()) {
      const n = piezasDeTexto(html).length;
      const texto = /^subtitulos?$/.test(c.pieza ?? "") ? o.texto.replace(/\s+/g, " ").trim() : conSaltos(o.texto);
      const palabras = texto.split(/\s+/);
      const resto = palabras.slice(n - 1);
      html = conTextos(
        html,
        n <= 1 ? [texto] : Array.from({ length: n }, (_, i) => (i < n - 1 ? (palabras[i] ?? "") : resto.length > 1 ? resto : (resto[0] ?? ""))),
      );
    }
    if (html !== c.html) html = conLetraQueCabe(c.html, html);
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
 *  tarjeta de las historias narradas). Va pegada al fin de la capa; las demás (la entrada, encender y apagar una
 *  palabra del karaoke), al inicio. Se lee de la animación misma: un estilo sin salidas no tiene nada que correr. */
export const esSalida = (vars: unknown): boolean =>
  !!vars && typeof vars === "object" && (vars as { opacity?: unknown }).opacity === 0;

/** Cuántos cuadros se corre una animación (sus `vars`, como las guarda GSAP) de la capa `id` con lo que el Editor le
 *  cambió (`corridas` y `finales` de `conCapas`): la salida, lo que se corrió el fin; lo demás, lo que se corrió el
 *  inicio. Así una capa alargada o acortada se apaga a la misma distancia de su nuevo fin. Sin cambio, 0. */
export const corrimiento = (
  vars: unknown,
  id: string,
  c: { corridas: Record<string, number>; finales: Record<string, number> },
): number => (esSalida(vars) ? c.finales[id] : c.corridas[id]) ?? 0;

// ---- Fin de lo común.

// ---- Lo propio del reel: sus entradas de `textos.json` como capas del contrato, y de vuelta.

/** Una entrada de la lista ya en fotogramas (`Texto` de datos.ts): un comentario (`tarjeta`) o un letrero (`texto`). */
export type EntradaReel = {
  id: string;
  tipo: string;
  desde: number;
  hasta: number;
  texto: string;
  usuario?: string;
  hace?: string;
  likes?: string;
  y?: number;
};

/** Los textos de una entrada que se editan, en el orden en que los declara `declarar.py`. */
export type CampoReel = "usuario" | "hace" | "texto" | "likes";
const CAMPOS: Record<string, CampoReel[]> = { tarjeta: ["usuario", "hace", "texto", "likes"], texto: ["texto"] };

/** Lo que ocupa cada carácter de la sans del sistema, en em (`"Sistema sans"` de `declaracion.EM`). */
const EM_SISTEMA = 0.54;

/**
 * La caja de cada texto, en px, como la dibujan `Comentario` y `Letrero` (piezas.tsx), con la letra `k` de cada formato
 * (1 en vertical, 1,25 en horizontal). La tarjeta mide 1000 px de ancho en los dos (en vertical, 1080 menos sus
 * márgenes de 40), con el relleno adentro (`border-box`, el de Remotion): su contenido es 1000 menos dos rellenos de
 * 26. En él van el avatar (64), dos huecos de 20 y la columna del corazón, que se
 * guarda 100 para los likes; lo que queda es la columna del texto. En su primer renglón, el usuario, la palomita (24
 * más 16 de margen) y el «hace», que se guarda 120. Lo mismo escribe `declarar.py` en cada `data-caja`, y
 * `server/capas-reel.test.ts` comprueba que dicen lo mismo.
 */
export const cajasDelReel = (horizontal: boolean): Record<CampoReel | "letrero", Caja> => {
  const k = horizontal ? 1.25 : 1;
  const contenido = 1000 - 52 * k;
  const columna = contenido - (64 + 20 + 20 + 100) * k;
  const caja = (ancho: number, tam: number, renglones: number): Caja => ({
    ancho: Math.round(ancho),
    tam: Math.round(tam * k),
    em: EM_SISTEMA,
    renglones,
  });
  return {
    usuario: caja(columna - (40 + 120) * k, 27, 1),
    hace: caja(120 * k, 27, 1),
    texto: caja(columna, 31, 3),
    likes: caja(100 * k, 22, 1),
    letrero: caja(contenido, 44, 2),
  };
};

const atributo = (c: Caja) => ` data-caja="${c.ancho} ${c.tam} ${c.em} ${c.renglones}"`;
/** Como `html.escape(..., quote=False)` de Python: la misma capa, letra por letra, que la de `declarar.py`. */
const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Una entrada como capa del contrato, editable, con el HTML que escribe `declarar.py` (el test lo compara letra por
 * letra): la tarjeta con cada texto en su elemento y su caja (sin los vacíos, como allá), el letrero con la suya, y en
 * el de fuera su lugar (`top`), con el que el Editor avisa de dos que se tapan. Su huella es la de la capa declarada.
 */
export const capaDelReel = (t: EntradaReel, horizontal: boolean): CapaHtml => {
  const cajas = cajasDelReel(horizontal);
  const lugar = ` style="top:${t.y ?? (horizontal ? 80 : 300)}px"`;
  const e = (campo: CampoReel) => escapar(String(t[campo] ?? ""));
  let html: string;
  if (t.tipo === "tarjeta") {
    const parte = (campo: CampoReel, tag: string) => `<${tag} class="${campo}"${atributo(cajas[campo])}>${e(campo)}</${tag}>`;
    html =
      `<div class="comentario"${lugar}>` +
      (t.usuario ? parte("usuario", "span") : "") +
      (t.hace ? parte("hace", "span") : "") +
      parte("texto", "p") +
      (t.likes ? parte("likes", "span") : "") +
      "</div>";
  } else html = `<div class="letrero"${lugar}${atributo(cajas.letrero)}>${e("texto")}</div>`;
  return { id: t.id, f0: t.desde, f1: t.hasta, html, pieza: t.tipo, editable: true };
};

/** Lo que el render le pone a un texto cambiado (`conLetraQueCabe`): su letra y, si no cabe ni con la mínima, el
 *  recorte en su caja. En la forma de React (`fontSize`, `maxWidth`…). El lugar (`top`) no: ese lo pone el componente. */
export type LetraReel = Record<string, string>;
const DE_LA_LETRA = /^(font-size|overflow|max-width|max-height|display|margin-inline)$/;
const letraDe = (tag: string): LetraReel | undefined => {
  const estilo = /\sstyle="([^"]*)"/.exec(tag)?.[1] ?? "";
  if (!/font-size:/.test(estilo)) return undefined;
  const fuera: LetraReel = {};
  for (const d of estilo.split(";")) {
    const [nombre, ...valor] = d.split(":");
    const n = nombre.trim();
    if (DE_LA_LETRA.test(n)) fuera[n.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())] = valor.join(":").trim();
  }
  return fuera;
};
const ENTIDADES_REEL: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
const textoDe = (html: string) =>
  html.replace(/<br>/g, "\n").replace(/&(amp|lt|gt|quot|#x27);/g, (_, c: string) => ENTIDADES_REEL[c]);

/** Una entrada con lo que el Editor le cambió: sus textos, su tramo y, de cada texto cambiado, su letra (`letras`). */
export type EntradaConCapas<T extends EntradaReel> = T & { letras?: Partial<Record<CampoReel, LetraReel>> };

/**
 * Las entradas de la lista con lo que el Editor cambió (`ed.capas`, por su id), con la regla de `conCapas`: cada
 * entrada es su capa del contrato (`capaDelReel`), se le funde lo cambiado si la huella es la de la capa, y se lee de
 * vuelta cada texto (con sus saltos), su letra (`letras`, solo de los que cambiaron) y su tramo. Lo huérfano, lo
 * desconocido o mal formado se ignora. Una entrada sin cambios es la misma (el mismo objeto): sin `capas`, `Textos`
 * dibuja lo mismo que antes.
 */
export function textosConCapas<T extends EntradaReel>(
  textos: T[],
  ed: Edicion,
  duracion: number,
  horizontal: boolean,
): EntradaConCapas<T>[] {
  const capas = textos.map((t) => capaDelReel(t, horizontal));
  const { clips } = conCapas(capas, ed, duracion);
  return textos.map((t, i) => {
    const c = clips[i];
    if (c === capas[i]) return t;
    const fuera: EntradaConCapas<T> = { ...t, desde: c.f0, hasta: c.f1 };
    const letras: Partial<Record<CampoReel, LetraReel>> = {};
    for (const campo of CAMPOS[t.tipo] ?? []) {
      const clase = t.tipo === "tarjeta" ? campo : "letrero";
      const m = new RegExp(`(<[a-z]+\\s[^>]*\\bclass="${clase}"[^>]*>)([^]*?)</(span|p|div)>`).exec(c.html);
      if (!m) continue;
      const letra = letraDe(m[1]);
      if (!letra) continue;
      (fuera as Record<string, unknown>)[campo] = textoDe(m[2]);
      letras[campo] = letra;
    }
    if (Object.keys(letras).length) fuera.letras = letras;
    return fuera;
  });
}
