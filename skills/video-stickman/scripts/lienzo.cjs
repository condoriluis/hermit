// Los shorts hechos antes del 26 dic 2026 llevan su copia de `Video.tsx` con el lienzo 3D montado antes que su escena, y
// el primer cuadro de cada pestaña del render sale negro. Es del usuario y no se toca: aquí se vuelve a empaquetar con
// ese bloque ya corregido, solo dentro del paquete del render. Lo pasa `final.py` como `--antes` de `render.cjs`.
// Si `Video.tsx` ya está bien, o su bloque no es el de la plantilla, no hace nada.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const VIEJO = /(<ThreeCanvas [^\n]*>)\s*\{ok \? (<Escena [^\n]*\/>) : null\}\s*(<\/ThreeCanvas>)/;
const corregir = (codigo) => codigo.replace(VIEJO, "{ok ? ($1$2$3) : null}");

async function antes({ serveUrl, raiz }) {
  const video = path.join(raiz, "src", "Video.tsx");
  if (!fs.existsSync(video) || !VIEJO.test(fs.readFileSync(video, "utf8"))) return;
  console.log("Este short es de antes: su primer cuadro saldría negro. Lo corrijo en el paquete, sin tocar sus archivos.");
  const { bundle } = createRequire(path.join(raiz, "package.json"))("@remotion/bundler");
  await bundle({
    entryPoint: path.join(raiz, "src", "index.ts"),
    rootDir: raiz,
    publicDir: path.join(raiz, "public"),
    outDir: serveUrl,
    webpackOverride: (c) => ({
      ...c,
      module: { ...c.module, rules: [...c.module.rules, { test: /[\\/]src[\\/]Video\.tsx$/, enforce: "pre", use: [__filename] }] },
    }),
  });
}

// Webpack llama a este mismo archivo con el código de `Video.tsx`; `render.cjs`, con los datos del paquete.
module.exports = (que) => (typeof que === "string" ? corregir(que) : antes(que));
