import { staticFile } from "remotion";

/**
 * Las fuentes de los subtítulos editables a mano (`fuente` de `public/edicion.json`, V8): el registro global de los
 * 13 estilos (`shared/fuentes.ts`). Cada una se registra como FontFace con el nombre CSS del registro y el .ttf de
 * `public/fonts/` —los mismos archivos que `unir.py` quema con libass— así no hay red de por medio y todos los
 * fotogramas salen con la fuente de verdad (la razón por la que el estilo sirve sus fuentes desde `public/`).
 * El peso va declarado 400 en todas: cada familia tiene un solo corte y el estilo no pide negritas.
 */

// id del registro global → familia CSS registrada aquí
export const FAMILIA_FUENTE: Record<string, string> = {
  inter: "Inter",
  anton: "Anton",
  archivo: "Archivo Black",
  bebas: "Bebas Neue",
  varela: "Varela Round",
  courier: "Courier Prime",
  figtree: "Figtree",
  jbmono: "JetBrains Mono",
  marcador: "Permanent Marker",
  lilita: "Lilita One",
  silkscreen: "Silkscreen",
  newsreader: "Newsreader",
  playfair: "Playfair Display",
  arimo: "Arimo",
  bodoni: "Bodoni Moda",
  caveat: "Caveat",
  "archivo-var": "Archivo",
};

// familia CSS → archivo de public/fonts (el mismo que declara `ass` en shared/fuentes.ts)
const FACES: [string, string][] = [
  ["Inter", "Inter-ExtraBold.ttf"],
  ["Anton", "Anton-Regular.ttf"],
  ["Archivo Black", "ArchivoBlack-Regular.ttf"],
  ["Bebas Neue", "BebasNeue-Regular.ttf"],
  ["Varela Round", "VarelaRound-Regular.ttf"],
  ["Courier Prime", "CourierPrime-Bold.ttf"],
  ["Figtree", "Figtree-Bold.ttf"],
  ["JetBrains Mono", "JetBrainsMono-Bold.ttf"],
  ["Permanent Marker", "PermanentMarker-Regular.ttf"],
  ["Lilita One", "LilitaOne-Regular.ttf"],
  ["Silkscreen", "Silkscreen-Regular.ttf"],
  ["Newsreader", "Newsreader-Bold.ttf"],
  ["Playfair Display", "PlayfairDisplay-Bold.ttf"],
  ["Arimo", "Arimo-Bold.ttf"],
  ["Bodoni Moda", "BodoniModa-Bold.ttf"],
  ["Caveat", "Caveat-Bold.ttf"],
  ["Archivo", "Archivo-Bold.ttf"],
];

let loaded: Promise<unknown> | null = null;

/** Carga las 17 fuentes de los subtítulos; se llama una vez junto a las VDLT antes de dibujar el primer cuadro. */
export const loadFuentes = () => {
  if (loaded) return loaded;
  loaded = Promise.all(
    FACES.map(async ([family, file]) => {
      const face = new FontFace(family, `url(${staticFile(`fonts/${file}`)}) format("truetype")`, {
        weight: "400",
        style: "normal",
        display: "block",
      });
      const done = await face.load();
      document.fonts.add(done);
      return done;
    }),
  );
  return loaded;
};
