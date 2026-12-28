// cuadro.cjs <proyecto> <pedidos.json> — unos cuadros sueltos del banco (`src/Banco.tsx`), con un solo paquete y un solo
// Chrome. Lo llama cuadro.py, que dice qué se pide. Cada pedido: {id, props, segundo, salida, escala}.
const { createRequire } = require("node:module");
const fs = require("node:fs");
const path = require("node:path");

const raiz = path.resolve(process.argv[2]);
const pedidos = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
process.chdir(raiz);
const { empaquetar } = require(path.join(__dirname, "..", "..", "video-base", "scripts", "remotion.cjs"));
const { openBrowser, renderStill, selectComposition } = createRequire(path.join(raiz, "package.json"))("@remotion/renderer");

(async () => {
  const { serveUrl, soltar } = await empaquetar(raiz);
  const chromiumOptions = { gl: "angle" };
  const navegador = await openBrowser("chrome", { chromiumOptions, logLevel: "error" });
  const comun = { serveUrl, chromiumOptions, puppeteerInstance: navegador, logLevel: "error", timeoutInMilliseconds: 120000 };
  try {
    for (const p of pedidos) {
      const t = Date.now();
      const composition = await selectComposition({ ...comun, id: p.id, inputProps: p.props });
      await renderStill({ ...comun, composition, inputProps: p.props, frame: Math.round(p.segundo * composition.fps), output: p.salida, scale: p.escala ?? 1, onBrowserLog: (l) => l.type === "error" && console.log(l.text) });
      console.log(`listo: ${p.salida} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    }
  } finally {
    await navegador.close({ silent: true });
    soltar();
  }
})().catch((e) => {
  console.error(`✗ ${e?.stack || e}`);
  process.exit(1);
});
