// El color y la viñeta del documental para la foto o el clip que puso el usuario (issue 667). Los del estilo ya los traen
// quemados en su archivo (`scripts/ev1_treat.py` y `scripts/ev1_clip.py`); el del usuario se guarda como es y los recibe
// aquí, al dibujarse, igual en el monitor en vivo y en el render: el mismo look que llevaba el que reemplaza (`look` de su
// hueco). Las fórmulas son las de esos dos archivos. No se copian el grano de `archive`, la trama de puntos ni `recolor`.
import { cambiosDe, conMaterial, type ConEncuadre } from "./material";

const PUNTOS = 33;
const entre01 = (v: number) => Math.min(1, Math.max(0, v));
const tabla = (f: (x: number) => number) => Array.from({ length: PUNTOS }, (_, i) => entre01(f(i / (PUNTOS - 1))).toFixed(4)).join(" ");
/** `scurve` de ev1_treat.py: el contraste en S alrededor de 0,5. */
const ese = (x: number, k: number) => entre01(0.5 + (x - 0.5) * (1 + k) - k * 4 * (x - 0.5) ** 3);

/** Una curva por canal (rojo, verde y azul), como `feComponentTransfer`. */
const curvas = (f: ((x: number, c: number) => number), de = "", a = "") =>
  `<feComponentTransfer${de && ` in="${de}"`}${a && ` result="${a}"`}>` +
  ["R", "G", "B"].map((n, c) => `<feFunc${n} type="table" tableValues="${tabla((x) => f(x, c))}"/>`).join("") +
  "</feComponentTransfer>";
const matriz = (filas: number[][], de = "", a = "") =>
  `<feColorMatrix${de && ` in="${de}"`}${a && ` result="${a}"`} values="${filas.map((f) => f.map((n) => n.toFixed(4)).join(" ")).join(" ")} 0 0 0 1 0"/>`;
const aritmetica = (uno: string, dos: string, k: [number, number, number, number], a = "") =>
  `<feComposite in="${uno}" in2="${dos}" operator="arithmetic" ${k.map((n, i) => `k${i + 1}="${n}"`).join(" ")}${a && ` result="${a}"`}/>`;

// ---- Las fotos (`look` de ev1_treat.py). El brillo es el de OpenCV (BT.601).
const LUZ_FOTO = [0.299, 0.587, 0.114, 0, 0];
const TEAL = [0.08, 0.4, 0.5];
const CREMA = [1.04, 0.95, 0.84];
const AMBAR = [
  [0.14, 0.08, 0.05],
  [0.78, 0.45, 0.18],
  [1, 0.93, 0.8],
];
const deLuz = (f: (g: number, c: number) => number) => matriz([LUZ_FOTO, LUZ_FOTO, LUZ_FOTO]) + curvas(f);
/** Lo que pesa la sombra teal según el brillo, y lo que aclara la luz crema. */
const sombra = (g: number) => (1 - g) ** 1.4 * 0.55;
const crema = (g: number, c: number) => 1 + (CREMA[c] - 1) * g ** 1.5;
const FOTOS: Record<string, string> = {
  natural: curvas((x) => ese(x, 0.12)),
  mono: deLuz((l) => ese(l, 0.45)),
  // `base·(1 − ws) + teal·ws·(0,4 + g)`, por la crema: lo propio de cada color por una curva del brillo, más otra.
  teal:
    curvas((x) => ese(x, 0.2), "SourceGraphic", "color") +
    matriz([LUZ_FOTO, LUZ_FOTO, LUZ_FOTO], "SourceGraphic", "luz") +
    curvas((l, c) => 0.6 * (1 - sombra(ese(l, 0.25))) * crema(ese(l, 0.25), c), "luz", "por") +
    curvas(
      (l, c) => {
        const g = ese(l, 0.25);
        return (0.4 * g * (1 - sombra(g)) + TEAL[c] * sombra(g) * (0.4 + g)) * crema(g, c);
      },
      "luz",
      "mas",
    ) +
    aritmetica("color", "por", [1, 0, 0, 0], "tenido") +
    aritmetica("tenido", "mas", [0, 1, 1, 0]),
  warm: deLuz((l, c) => {
    const t = ese(l, 0.3) * 2;
    const [a, b] = t < 1 ? [AMBAR[0][c], AMBAR[1][c]] : [AMBAR[1][c], AMBAR[2][c]];
    return a + (b - a) * (t < 1 ? t : t - 1);
  }),
  invert: curvas((x) => 1 - ese(x, 0.1)),
  deep: curvas((x) => ese(x, 0.3) * 0.72),
};

// ---- Los clips (`LOOKS` de ev1_clip.py). El brillo es el de un video HD (BT.709), y las curvas, las de FFmpeg.
const LUZ_CLIP = [0.2126, 0.7152, 0.0722];
/** `eq` de FFmpeg: el contraste y el brillo van en la luz, y la saturación en el color. */
const eq = (contraste: number, color: number, brillo = 0, a = "") =>
  matriz(
    [0, 1, 2].map((c) => [...LUZ_CLIP.map((l, k) => (contraste - color) * l + (k === c ? color : 0)), 0, 0.5 - contraste / 2 + brillo]),
    "",
    a,
  );
/** `colorbalance` de FFmpeg: lo que suma a cada canal según lo claro que es. `s`, `m` y `h`: sombras, medios y luces. */
const balance = (s: number[], m: number[], h: number[]) =>
  matriz([0, 1, 2].map(() => [...LUZ_CLIP, 0, 0]), "eq", "luz") +
  curvas(
    (x, c) => {
      const l = 2 * x;
      const suma =
        s[c] * entre01((0.333 - l) * 4 + 0.5) +
        m[c] * entre01((l - 0.333) * 4 + 0.5) * entre01((1 - l - 0.333) * 4 + 0.5) +
        h[c] * entre01((l + 0.333 - 1) * 4 + 0.5);
      return 0.5 + 0.7 * suma;
    },
    "luz",
    "suma",
  ) +
  aritmetica("eq", "suma", [0, 1, 1, -0.5]);
const CLIPS: Record<string, string> = {
  natural: eq(1.08, 1.02),
  mono: eq(1.38, 0, -0.02),
  teal: eq(1.14, 0.78, 0, "eq") + balance([-0.14, -0.02, 0.12], [-0.04, 0, 0.04], [0.06, 0.02, -0.07]),
  warm:
    eq(1.12, 0.6) +
    matriz([
      [0.45, 0.7, 0.18, 0, 0],
      [0.35, 0.62, 0.14, 0, 0],
      [0.22, 0.42, 0.1, 0, 0],
    ]),
  cold: eq(1.15, 0.7, -0.03, "eq") + balance([-0.1, 0, 0.14], [-0.06, 0, 0.08], [0, 0, 0]),
  archive: eq(1.1, 0.9),
};

/** La viñeta, como máscara: lo que falta de opaco deja ver el negro del cuadro. Va pegada a la imagen y crece con ella. */
const mascara = (forma: string, f: (d: number) => number) =>
  `radial-gradient(${forma} farthest-corner at center, ${Array.from({ length: 17 }, (_, i) => `rgba(0,0,0,${entre01(f(i / 16)).toFixed(4)}) ${(i * 6.25).toFixed(2)}%`).join(", ")})`;
const VINETA = {
  // `vignette` de ev1_treat.py con el borde a 0,74, y el `vignette=angle=PI/4.5` de FFmpeg, que multiplica la luz contada
  // desde el 16 del negro de video: oscurece algo más que su curva, y aquí se ajusta para un tono medio.
  foto: mascara("ellipse", (d) => 1 - 0.26 * entre01((d - 0.25) / 0.75) ** 1.6 * 1.25),
  clip: mascara("circle", (d) => 1.13 * Math.cos((Math.PI / 4.5) * d) ** 4 - 0.13),
};

type Clase = "foto" | "clip";
/** Un `look` que no se conoce (una edición a mano) va al natural. */
const lookDe = (clase: Clase, look: unknown) =>
  typeof look === "string" && Object.hasOwn(clase === "foto" ? FOTOS : CLIPS, look) ? look : "natural";
export type Tratado = { filter: string; maskImage: string };
export const tratado = (clase: Clase, look: unknown): Tratado => ({
  filter: `url(#ev1-${clase}-${lookDe(clase, look)})`,
  maskImage: VINETA[clase],
});
/** Los filtros, para dejarlos una vez en la página. Se calculan en sRGB, como FFmpeg y OpenCV. */
export const FILTROS =
  '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' +
  ([["foto", FOTOS], ["clip", CLIPS]] as const)
    .flatMap(([clase, looks]) =>
      Object.entries(looks).map(
        ([look, dentro]) =>
          `<filter id="ev1-${clase}-${look}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">${dentro}</filter>`,
      ),
    )
    .join("") +
  "</defs></svg>";

/** `entrada`: la capa dibuja la entrada (el mosaico, el glitch) de la foto o el clip de ese hueco. */
type Capa = { html: string; hueco?: string; entrada?: string };
type Video = { f0: number; src: string; desde: number; hueco?: string };
export type ConTratado = ConEncuadre & { tratado?: Tratado };

/**
 * `conMaterial` con el tratamiento del estilo sobre lo que cambió, y sin rastro de lo que había. La foto del usuario va
 * dentro de una caja con el id y el movimiento de la del estilo: el destello en negativo anima el `filter` de ese id y se
 * llevaría el color. El mosaico enseña la foto nueva; lo que lleva dibujada la vieja (los cuadros del glitch) o es de un
 * clip que ya no está se quita, y ahí se entra en corte seco. Sin cambios, las mismas capas.
 */
export function conTratamiento<F extends Capa, C extends Video>(
  datos: { fps: number; clips: F[]; videos: C[]; huecos?: unknown },
  ed: unknown,
): { clips: F[]; videos: (C & ConTratado)[] } {
  const cambios = cambiosDe(datos.huecos, ed);
  if (!Object.keys(cambios).length) return { clips: datos.clips, videos: datos.videos };
  const cambio = (id?: string) => (id && Object.hasOwn(cambios, id) ? cambios[id] : undefined);
  const look = (id: string) => (datos.huecos as Record<string, { look?: unknown }>)[id].look;
  const esClip = (id: string) => (datos.huecos as Record<string, { tipo?: unknown }>)[id].tipo === "clip";
  const quedan = datos.clips.filter((c) => {
    const o = cambio(c.entrada);
    return !o || (o.tipo === "foto" && (!/<img\b/.test(c.html) || c.html.includes(` data-hueco="${c.entrada}"`)));
  });
  const nuevo = conMaterial({ ...datos, clips: quedan.map((c) => (cambio(c.entrada) ? { ...c, hueco: c.entrada } : c)) }, ed);
  const clips = nuevo.clips.map((c) => {
    if (!cambio(c.hueco) || !c.hueco) return c;
    const t = tratado(esClip(c.hueco) ? "clip" : "foto", look(c.hueco));
    const pinta = `filter:${t.filter};mask-image:${t.maskImage}`;
    const html = c.html.replace(/<img\b[^>]*>/g, (img) => {
      if (!img.includes(` data-hueco="${c.hueco}"`)) return img;
      const id = /\sid="[^"]*"/.exec(img)?.[0] ?? "";
      const reglas = (/\sstyle="([^"]*)"/.exec(img)?.[1] ?? "").split(";").filter(Boolean);
      const suyas = reglas.filter((r) => r.startsWith("object-"));
      const caja = reglas.filter((r) => !r.startsWith("object-"));
      const dentro = img
        .replace(id, "")
        .replace(/\sstyle="[^"]*"/, ` style="display:block;width:100%;height:100%;${suyas.join(";")};${pinta}"`);
      return `<div${id} style="${caja.join(";")}">${dentro}</div>`;
    });
    return { ...c, html };
  });
  const videos = nuevo.videos.map((v) => (v.encuadre && v.hueco ? { ...v, tratado: tratado("clip", look(v.hueco)) } : v));
  return { clips, videos };
}
