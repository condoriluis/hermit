// La edición a mano del video (`public/edicion.json`, lo escribe el usuario desde Hermit, V8): cómo se entra a cada
// escena del montaje y lo que cambió de las capas del estilo (`capas`: sus palabras y sus tramos, Spec 15.P). Si el
// archivo no está (un video de antes), todo queda por omisión. Las capas son las que escribe `hacer.py` en
// `montaje.json`, las mismas de la declaración del Editor. Este archivo no importa nada: sus funciones son puras y
// `server/capas-propio.test.ts` las prueba tal cual.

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

// ---- Lo propio de «Video con tu material»: sus capas, de vuelta a los textos que dibuja `Montaje.tsx`.

/**
 * La edición a mano puede cambiar con la previa ya abierta. En el motor en vivo de Hermit, la página la entrega en cuanto
 * cambia (`__hermitEdicion`), sin recargar ni preguntar; fuera de él (el Studio de Remotion) se relee cada ~1,5 s y se
 * avisa solo si cambió. Devuelve la función que lo para.
 */
export const vigilarEdicion = (url: string, poner: (ed: Edicion) => void, cada = 1500): (() => void) => {
  const oyentes = (globalThis as { __hermitEdicion?: Set<(ed: unknown) => void> }).__hermitEdicion;
  if (oyentes) {
    const oir = (ed: unknown) => poner(ed && typeof ed === "object" && !Array.isArray(ed) ? (ed as Edicion) : {});
    oyentes.add(oir);
    return () => void oyentes.delete(oir);
  }
  let ultimo = "";
  const id = setInterval(() => {
    void leerEdicion(url).then((ed) => {
      const firma = JSON.stringify(ed);
      if (firma === ultimo) return;
      ultimo = firma;
      poner(ed);
    });
  }, cada);
  return () => clearInterval(id);
};

/** Dónde cae cada foto del collage, por cuántas son: [left %, top %, giro] dentro de su caja, una pila suelta que se
 *  encimbra. `hacer.py` declara el pie de cada foto en este mismo lugar (`server/capas-propio.test.ts` lo comprueba). */
export const lugaresDelCollage = (vertical: boolean): Record<number, [number, number, number][]> =>
  vertical
    ? {
        2: [[30, 50, -6], [54, 48, 5]],
        3: [[28, 44, -8], [52, 42, 4], [38, 60, 7]],
        4: [[26, 42, -9], [56, 40, 6], [32, 62, 3], [60, 60, -5]],
      }
    : {
        2: [[30, 52, -5], [56, 50, 4]],
        3: [[26, 50, -7], [52, 48, 3], [38, 64, 8]],
        4: [[22, 46, -8], [48, 44, 6], [30, 66, 3], [60, 64, -5]],
      };

/** La letra que el render le midió a un texto cambiado (`conLetraQueCabe`), en px, o undefined si no cambió. */
const letraDe = (tag: string): number | undefined => {
  const n = /\sstyle="(?:[^"]*;)?\s*font-size:\s*([\d.]+)px/.exec(tag)?.[1];
  return n === undefined ? undefined : Number(n);
};
const noCabe = (tag: string) => /\sdata-no-cabe/.test(tag);
const textoDe = (html: string) => conSaltos(entidades(html.replace(/<br>/g, "\n")));

/**
 * Los renglones que se dibujan de un texto que no cabe en su caja ni con la letra mínima (`tam`): los primeros que
 * entran, con las palabras repartidas como las cuenta `tamQueCabe`. Lo demás no se dibuja, ni su sombra ni su marcador:
 * un recorte por alto dejaría asomar lo que sobresale del renglón de abajo. Una palabra más ancha que la caja va sola en
 * su renglón.
 */
export function renglonesQueCaben(texto: string, tam: number, caja: Caja): string[] {
  const max = caja.ancho / (caja.em * tam);
  const fuera: string[] = [];
  for (const linea of texto.split("\n")) {
    let va = "";
    for (const palabra of linea.split(" ").filter(Boolean)) {
      const junto = va ? `${va} ${palabra}` : palabra;
      if (va && [...junto].length > max) {
        fuera.push(va);
        va = palabra;
      } else va = junto;
    }
    fuera.push(va);
  }
  return fuera.slice(0, caja.renglones);
}

/** Un texto cambiado, en la forma en que lo dibuja su componente: sus renglones (`\n`) y su letra, en la forma de React.
 *  Si no cabe ni con la mínima, solo los renglones que caben, cada uno en una línea que se corta en el ancho de la caja, y
 *  `cortado` si quedaron palabras fuera. */
export type TextoPropio = { texto: string; letra: Record<string, string>; cortado?: true };
const textoPropio = (tag: string, html: string): TextoPropio | undefined => {
  const tam = letraDe(tag);
  if (tam === undefined) return undefined;
  const texto = textoDe(html);
  const caja = noCabe(tag) ? leerCaja(/\sdata-caja="([^"]*)"/.exec(tag)?.[1]) : undefined;
  if (!caja) return { texto, letra: { fontSize: `${tam}px` } };
  const caben = renglonesQueCaben(texto, tam, caja).join("\n");
  return {
    texto: caben,
    letra: { fontSize: `${tam}px`, whiteSpace: "nowrap", overflowX: "clip", maxWidth: `${caja.ancho}px`, marginInline: "auto" },
    ...(caben.split(/\s+/).length < texto.split(/\s+/).length ? { cortado: true } : {}),
  };
};

/** Lo que cambió de una capa: cada texto cambiado por su clase (`titulo`, `subtitulo`, `kicker`, `pie`), con sus saltos
 *  y su letra; su tramo de ahora en cuadros, y si su inicio y su fin ya no son los del estilo. */
export type CambioDeTexto = {
  textos: Record<string, TextoPropio>;
  f0: number;
  f1: number;
  inicioMovido: boolean;
  finMovido: boolean;
};

/** Los cambios que valen de las capas del montaje, por su id, con la regla de `conCapas` (la huella, el tramo, la letra
 *  que cabe). Una capa sin cambios no está: `Montaje.tsx` la dibuja como siempre. */
export function cambiosDeCapas(capas: CapaHtml[], ed: Edicion, duracion: number): Record<string, CambioDeTexto> {
  const { clips, corridas, finales } = conCapas(capas, ed, duracion);
  const fuera: Record<string, CambioDeTexto> = {};
  for (const [i, c] of clips.entries()) {
    if (c === capas[i]) continue;
    const textos: CambioDeTexto["textos"] = {};
    for (const [, tag, html] of c.html.matchAll(/(<div\s[^>]*data-caja="[^>]*>)([^]*?)<\/div>/g)) {
      const clase = /\sclass="([^"]+)"/.exec(tag)?.[1];
      const texto = textoPropio(tag, html);
      if (clase && texto) textos[clase] = texto;
    }
    fuera[c.id] = { textos, f0: c.f0, f1: c.f1, inicioMovido: c.id in corridas, finMovido: c.id in finales };
  }
  return fuera;
}

/**
 * Cuándo se dibuja un texto (o una tarjeta) en el cuadro `f`: `local`, los cuadros desde que entra; `dur`, los que dura;
 * `visible`, si se ve, y `encima`, si su tramo sale del de su escena: entonces va sobre las escenas, no dentro de la suya.
 * Con el tramo del estilo entra y sale con su escena, que asoma `fundido` cuadros antes de su corte. Con el inicio movido
 * entra en su cuadro, ni uno antes; con el fin movido se va en el suyo.
 */
export function momentoDe(
  cambio: CambioDeTexto | undefined,
  escena: { desde: number; hasta: number },
  f: number,
  fundido: number,
): { local: number; dur: number; visible: boolean; encima: boolean } {
  const entra = Math.max(0, escena.desde - fundido);
  if (!cambio?.inicioMovido && !cambio?.finMovido)
    return { local: f - entra, dur: escena.hasta - escena.desde + fundido, visible: true, encima: false };
  const ini = cambio.inicioMovido ? cambio.f0 : entra;
  return {
    local: f - ini,
    dur: cambio.f1 - ini,
    visible: f >= ini && f < cambio.f1,
    encima: cambio.f0 < escena.desde || cambio.f1 > escena.hasta,
  };
}

/** Una línea de subtítulos, en segundos del video, con sus palabras. `letra`: la suya en px si al cambiarla no cabía con
 *  la del estilo; `ancho`: el de su caja si no cabe ni con la mínima (va recortada ahí). */
export type LineaPropia = {
  id: string;
  inicio: number;
  fin: number;
  palabras: { t: string; s: number; e: number }[];
  letra?: number;
  ancho?: number;
};

/**
 * Las líneas de la voz con lo que el Editor cambió en sus capas (el mismo id), con la regla de `conCapas`: una palabra
 * por pieza, cada una con el tiempo medido de la suya; las de más, en las copias de la última (`data-de`), se reparten
 * su tramo a partes iguales. Una línea movida corre con ella el encendido de sus palabras; recortar o alargar el final
 * no lo corre. Una línea sin cambios es la misma (el mismo objeto).
 */
export function lineasConCapas(lineas: LineaPropia[], capas: CapaHtml[], ed: Edicion, duracion: number, fps: number): LineaPropia[] {
  const { clips, corridas } = conCapas(capas, ed, duracion);
  return lineas.map((l) => {
    const i = capas.findIndex((c) => c.id === l.id);
    const c = clips[i];
    if (!c || c === capas[i]) return l;
    const corre = (corridas[l.id] ?? 0) / fps;
    const piezas = [...c.html.matchAll(/<span id="([^"]+)"(?: data-de="([^"]+)")?>([^<]*)<\/span>/g)];
    const palabras: LineaPropia["palabras"] = [];
    let medida = -1;
    let copia = 0;
    for (const [, id, de, html] of piezas) {
      if (de) copia++;
      else {
        medida++;
        copia = 0;
      }
      const p = l.palabras[medida];
      const t = textoDe(html);
      if (!p || !t) continue;
      const parte = (p.e - p.s) / piezas.filter((x) => (x[2] ?? x[1]) === (de ?? id)).length;
      const s = p.s + corre + copia * parte;
      palabras.push({ t, s, e: s + parte });
    }
    const tag = /^<div[^>]*>/.exec(c.html)?.[0] ?? "";
    const caja = leerCaja(/\sdata-caja="([^"]*)"/.exec(tag)?.[1]);
    const letra = letraDe(tag);
    return {
      ...l,
      inicio: c.f0 / fps,
      fin: c.f1 / fps,
      palabras,
      ...(caja && letra !== undefined && letra < caja.tam ? { letra } : {}),
      ...(caja && noCabe(tag) ? { ancho: caja.ancho } : {}),
    };
  });
}
