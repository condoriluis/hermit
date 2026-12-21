import { staticFile, continueRender, delayRender } from "remotion";

/**
 * Fuentes VDLT servidas desde public/fonts, no desde Google Fonts.
 *
 * Con @remotion/google-fonts los archivos se piden por red durante el render; en piezas
 * largas hay fotogramas sueltos en los que la fuente no está lista y el texto se dibuja
 * con la de reserva: cambia de ancho y el gráfico parece temblar (visto en L46 y L50).
 * Con los .woff2 en el proyecto y una espera explícita, todos los fotogramas son iguales.
 */

export const ANTON = "AntonVDLT";
export const ARCHIVO = "ArchivoVDLT";
export const ARCHIVO_BLACK = "ArchivoBlackVDLT";
export const MONO = "JetBrainsMonoVDLT";
export const CAVEAT = "CaveatVDLT";

const FACES: [string, string, number][] = [
  [ANTON, "anton-400", 400],
  [ARCHIVO, "archivo-400", 400],
  [ARCHIVO, "archivo-600", 600],
  [ARCHIVO_BLACK, "archivoblack-400", 400],
  [MONO, "jbmono-400", 400],
  [MONO, "jbmono-700", 700],
  [CAVEAT, "caveat-700", 700],
];

let loaded: Promise<unknown> | null = null;

export const loadVdltFonts = () => {
  if (loaded) return loaded;
  loaded = Promise.all(
    FACES.map(async ([family, file, weight]) => {
      const face = new FontFace(family, `url(${staticFile(`fonts/${file}.woff2`)}) format("woff2")`, {
        weight: String(weight),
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

/** Bloquea el render hasta que las fuentes están realmente listas. */
export const useVdltFonts = (React: typeof import("react")) => {
  const [handle] = React.useState(() => delayRender("fuentes VDLT"));
  React.useEffect(() => {
    loadVdltFonts()
      .then(() => document.fonts.ready)
      .then(() => continueRender(handle))
      .catch(() => continueRender(handle));
  }, [handle]);
};
