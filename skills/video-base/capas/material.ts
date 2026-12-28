// El material que el usuario cambió desde el Editor (issue 662): en `public/edicion.json` → `material`, por el hueco que
// declara el director (`huecos` de `src/edicion.json`), el archivo suyo que va en lugar del que puso el estilo. El de
// siempre no se toca: quitar la entrada lo devuelve. Este archivo es el mismo, letra por letra, en cada estilo cuyo
// material se cambia (`server/material-cambiado.test.ts` lo comprueba), y no importa nada: también lo lee, fuera de
// Remotion, quien saca los cuadros de los clips antes del render (`con_material.cjs` de video-base).

/** El sitio de una foto o un clip. Su id es `<archivo>-<momento>`: de qué archivo es y en qué momento del video va. */
export type Hueco = { tipo?: unknown };
type Cambio = { src: string; tipo: "foto" | "clip"; x: number; y: number; zoom: number; desde: number; dura: number };
export type Encuadre = { objectFit: "cover"; objectPosition: string; objectViewBox: string };

/** Solo valen las copias que hace Hermit, dentro de `public/tuyo/`. */
const FOTO = /^tuyo\/medio-[0-9a-f]{16}\.(png|jpe?g|webp)$/;
const CLIP = /^tuyo\/medio-[0-9a-f]{16}\.(mp4|mov|webm)$/;
const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const entre = (v: unknown, min: number, max: number, si: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : si;

/** Un cambio leído del archivo, que se puede editar a mano: lo que no vale para su hueco se ignora. */
function leer(v: unknown, hueco: Hueco): Cambio | undefined {
  const o = objeto(v);
  if (typeof o.src !== "string") return undefined;
  const tipo = o.tipo === "foto" && FOTO.test(o.src) ? "foto" : o.tipo === "clip" && CLIP.test(o.src) ? "clip" : undefined;
  if (!tipo || (tipo === "clip" && hueco.tipo === "foto")) return undefined;
  return {
    src: o.src,
    tipo,
    x: entre(o.x, 0, 1, 0.5),
    y: entre(o.y, 0, 1, 0.5),
    zoom: entre(o.zoom, 1, 3, 1),
    desde: entre(o.desde, 0, 86400, 0),
    dura: entre(o.dura, 0, 86400, 0),
  };
}

const archivoDe = (id: string) => id.split("-")[0];

/**
 * El cambio de cada hueco de ahora. Uno hecho cuando su archivo salía una sola vez (`unico`) lo sigue si el agente mueve
 * esa escena. Si el archivo sale varias veces, solo vale en su momento: nunca pasa a otro. El del agente que puso otro
 * archivo en ese sitio manda, y el del usuario se queda guardado.
 */
export function cambiosDe(huecos: unknown, ed: unknown): Record<string, Cambio> {
  const [hs, material] = [objeto(huecos), objeto(objeto(ed).material)];
  const ids = Object.keys(hs);
  const fuera: Record<string, Cambio> = {};
  for (const id of ids) {
    let v = Object.hasOwn(material, id) ? material[id] : undefined;
    if (v === undefined && ids.filter((x) => archivoDe(x) === archivoDe(id)).length === 1) {
      const suyos = Object.keys(material).filter((x) => archivoDe(x) === archivoDe(id) && objeto(material[x]).unico === true);
      if (suyos.length === 1) v = material[suyos[0]];
    }
    const c = leer(v, objeto(hs[id]));
    if (c) fuera[id] = c;
  }
  return fuera;
}

const cifra = (n: number) => `${Math.round(n * 1e4) / 1e4}%`;

/** El encuadre: siempre llena su sitio. `x` e `y` van de un borde al otro de lo que sobra, y `zoom` acerca. Se recorta el
 *  archivo y no la caja, así que la cámara y el movimiento del estilo siguen iguales encima. */
export function encuadre(x: number, y: number, zoom: number): Encuadre {
  const [h, v, z] = [entre(x, 0, 1, 0.5), entre(y, 0, 1, 0.5), entre(zoom, 1, 3, 1)];
  const sobra = 100 - 100 / z;
  const lados = [sobra * v, sobra * (1 - h), sobra * (1 - v), sobra * h].map(cifra).join(" ");
  return { objectFit: "cover", objectPosition: `${cifra(h * 100)} ${cifra(v * 100)}`, objectViewBox: `inset(${lados})` };
}

type CapaFoto = { html: string; hueco?: string };
type CapaClip = { f0: number; src: string; desde: number; velocidad?: number | null; hueco?: string };
/** Un clip ya con lo suyo: `foto` dice que ahora es una imagen quieta, y `encuadre`, cómo llena su sitio. */
export type ConEncuadre = { foto?: boolean; encuadre?: Encuadre };

/**
 * Las capas con el material que cambió el usuario. Una foto cambia en su `<img data-hueco>`; un clip, en su capa: va a su
 * velocidad normal, sin sonido, desde el segundo elegido y de corrido de una toma a la siguiente. Lo demás de la capa (su
 * tramo, su filtro, su cámara) es del estilo. Sin cambios devuelve las mismas listas: el video sale como siempre.
 */
export function conMaterial<F extends CapaFoto, C extends CapaClip>(
  datos: { fps: number; clips: F[]; videos: C[]; huecos?: unknown },
  ed: unknown,
): { clips: F[]; videos: (C & ConEncuadre)[] } {
  const cambios = cambiosDe(datos.huecos, ed);
  const de = (id: string | undefined) => (id && Object.hasOwn(cambios, id) ? cambios[id] : undefined);
  const clips = datos.clips.map((c) => {
    const o = de(c.hueco);
    if (!o || o.tipo !== "foto") return c;
    const e = encuadre(o.x, o.y, o.zoom);
    const suyo = `object-fit:${e.objectFit};object-position:${e.objectPosition};object-view-box:${e.objectViewBox}`;
    const html = c.html.replace(/<img\b[^>]*>/g, (img) => {
      if (!img.includes(` data-hueco="${c.hueco}"`)) return img;
      const nueva = img.replace(/\ssrc="[^"]*"/, ` src="${o.src}"`);
      return /\sstyle="/.test(nueva)
        ? nueva.replace(/\sstyle="([^"]*?);?"/, (_, s: string) => ` style="${s ? `${s};` : ""}${suyo}"`)
        : nueva.replace(/>$/, ` style="${suyo}">`);
    });
    return html === c.html ? c : { ...c, html };
  });
  const inicios = new Map<string, number>();
  for (const v of datos.videos) if (v.hueco) inicios.set(v.hueco, Math.min(inicios.get(v.hueco) ?? v.f0, v.f0));
  const videos = datos.videos.map((v): C & ConEncuadre => {
    const o = de(v.hueco);
    if (!o || !v.hueco) return v;
    const suyo = { ...v, src: o.src, velocidad: 1, encuadre: encuadre(o.x, o.y, o.zoom) };
    if (o.tipo === "foto") return { ...suyo, desde: 0, foto: true };
    const va = Math.round(o.desde * datos.fps) + v.f0 - (inicios.get(v.hueco) ?? v.f0);
    // Pasado el final, su último cuadro: un clip corto se queda quieto en él.
    return { ...suyo, desde: o.dura > 0 ? Math.min(va, Math.max(0, Math.floor(o.dura * datos.fps) - 1)) : va };
  });
  return {
    clips: clips.some((c, i) => c !== datos.clips[i]) ? clips : datos.clips,
    videos: videos.some((v, i) => v !== datos.videos[i]) ? videos : datos.videos,
  };
}

/** La edición sin el material cuyo archivo ya no está, para el monitor en vivo: se ve el del estilo y el Editor avisa. El
 *  render no la usa: allí un archivo que falta para antes de empezar (`cambiados.py` de video-base). */
export async function sinPerdidos<E>(ed: E, esta: (src: string) => Promise<boolean>): Promise<E> {
  const material = objeto(objeto(ed).material);
  const ids = Object.keys(material);
  if (!ids.length) return ed;
  const quedan = await Promise.all(ids.map((id) => esta(String(objeto(material[id]).src)).catch(() => true)));
  return { ...ed, material: Object.fromEntries(ids.filter((_, i) => quedan[i]).map((id) => [id, material[id]])) };
}
