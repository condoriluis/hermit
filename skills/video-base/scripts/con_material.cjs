// Lo que el usuario cambió en el material de un video, para quien saca los cuadros de sus clips antes del render
// (`cuadros_render.cjs` de cada estilo). La regla es la de la plantilla del proyecto (`src/material.ts`), la misma que
// dibuja: aquí solo se lee. Sin cambios devuelve los clips de siempre, sin tocarlos.
//
//   const { clipsDe, filtroDe, esAlfa } = require("…/video-base/scripts/con_material.cjs");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function leer(ruta) {
  try {
    return JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch {
    return {};
  }
}

/** Los clips que hay que sacar a cuadros. Una foto en el hueco de un clip no es uno: la dibuja la plantilla. */
function clipsDe(raiz, datos) {
  const ed = leer(path.join(raiz, "public", "edicion.json"));
  const regla = path.join(raiz, "src", "material.ts");
  if (!datos.huecos || !ed.material || !fs.existsSync(regla)) return datos.videos;
  // esbuild viene con el empaquetador de Remotion del proyecto.
  const desde = createRequire(path.join(raiz, "package.json"));
  const { transformSync } = createRequire(desde.resolve("@remotion/bundler"))("esbuild");
  const { code } = transformSync(fs.readFileSync(regla, "utf8"), { loader: "ts", format: "cjs" });
  const modulo = { exports: {} };
  new Function("module", "exports", code)(modulo, modulo.exports);
  return modulo.exports.conMaterial(datos, ed).videos.filter((v) => !v.foto);
}

/** Un clip del usuario va opaco aunque sea .webm: el decodificador del alfa no abre todos. */
const esAlfa = (v) => /\.webm$/i.test(v.src.split("?")[0]) && !v.encuadre;

/** Un JPG se lee siempre con los colores de la televisión de antes (BT.601) y de borde a borde: un clip HD se pasa a eso,
 *  o saldría de otro tono que en el monitor. Solo los del usuario: los del estilo salen como siempre. */
const filtroDe = (v) => (v.encuadre ? ",scale=out_color_matrix=bt601:out_range=pc" : "");

module.exports = { clipsDe, filtroDe, esAlfa };
