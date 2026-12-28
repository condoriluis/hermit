// Unos cuadros sueltos de la composición del proyecto (el directorio actual), con un solo Chrome:
//   node cuadro.cjs '[{"cuadro": 180, "salida": "/ruta/cuadro.png"}]'
const path = require("node:path");
const { createRequire } = require("node:module");
const raiz = process.cwd();
const desde = createRequire(path.join(raiz, "package.json"));
const base = path.join(__dirname, "..", "..", "video-base", "scripts");
const { empaquetar } = require(path.join(base, "remotion.cjs"));
const { openBrowser, renderStill, selectComposition } = desde("@remotion/renderer");

(async () => {
  const { serveUrl, soltar } = await empaquetar(raiz);
  const chromiumOptions = { gl: "angle" };
  // `CHROME`: el de una máquina que no puede bajar el de Remotion.
  const nav = await openBrowser("chrome", { browserExecutable: process.env.CHROME || undefined, chromiumOptions, logLevel: "error" });
  try {
    const composition = await selectComposition({ serveUrl, id: "Collage", puppeteerInstance: nav, chromiumOptions });
    for (const { cuadro, salida } of JSON.parse(process.argv[2])) {
      await renderStill({ composition, serveUrl, chromiumOptions, frame: cuadro, output: salida, puppeteerInstance: nav });
      console.log(salida);
    }
  } finally {
    await nav.close({ silent: true });
    soltar();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
