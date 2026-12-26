// Cuadros sueltos del video, sin renderizarlo entero: para mirar un momento, o la misma escena con otro tema.
//
//   node <skill>/scripts/cuadros.cjs <carpeta> --t=0.5,3,7.2 [--escala=0.5]        desde la raíz del proyecto
//
// Deja un PNG por segundo pedido (`0003.20.png`, en el orden del video) con lo que dibujaría el render, lo que cambió el
// usuario en el Editor incluido. La hoja la arma `hoja.mjs <carpeta> <hoja.png>` de video-base.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const raiz = process.cwd();
const [salida, ...resto] = process.argv.slice(2);
const op = Object.fromEntries(resto.map((a) => a.replace(/^--/, "").split("=")));
const tiempos = String(op.t ?? "").split(",").filter(Boolean).map(Number);
if (!salida || salida.startsWith("--") || !tiempos.length || tiempos.some((t) => !(t >= 0)) || !fs.existsSync(path.join(raiz, "remotion.config.ts"))) {
  console.error("Uso: node cuadros.cjs <carpeta> --t=<segundos,…> [--escala=0.5], desde la raíz del proyecto.");
  process.exit(1);
}
const BASE = path.join(__dirname, "..", "..", "video-base", "scripts");
const { empaquetar } = require(path.join(BASE, "remotion.cjs"));
const { openBrowser, renderStill, selectComposition } = createRequire(path.join(raiz, "package.json"))("@remotion/renderer");

(async () => {
  const carpeta = path.resolve(raiz, salida);
  fs.mkdirSync(carpeta, { recursive: true });
  const { serveUrl, soltar } = await empaquetar(raiz);
  const chromiumOptions = { gl: "angle" };
  const navegador = await openBrowser("chrome", { chromiumOptions, logLevel: "error" });
  const base = { serveUrl, chromiumOptions, logLevel: "error", puppeteerInstance: navegador };
  const composition = await selectComposition({ ...base, id: "Montaje" });
  for (const t of tiempos) {
    const frame = Math.min(composition.durationInFrames - 1, Math.round(t * composition.fps));
    const nombre = `${(frame / composition.fps).toFixed(2).padStart(7, "0")}.png`;
    await renderStill({ ...base, composition, frame, output: path.join(carpeta, nombre), scale: Number(op.escala) || 1, imageFormat: "png" });
  }
  await navegador.close({ silent: true });
  soltar();
  console.log(`${tiempos.length} cuadros en ${carpeta}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
