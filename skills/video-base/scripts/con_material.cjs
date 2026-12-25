// Lo que comparten los que sacan los cuadros de los clips antes del render (`cuadros_render.cjs` de cada estilo): qué clips
// son, con lo que el usuario cambió en su sitio, y con qué color sale cada uno. La regla de lo cambiado es la de la
// plantilla del proyecto (`src/material.ts`), la misma que dibuja: aquí solo se lee. Sin cambios devuelve los clips de
// siempre, sin tocarlos.
//
//   const { clipsDe, filtroDe, esAlfa } = require("…/video-base/scripts/con_material.cjs");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { promisify } = require("node:util");

const execFileP = promisify(execFile);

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

/** Lo que el archivo dice de su color; lo que no dice viene `unknown` o no viene. */
async function color(archivo) {
  const { stdout } = await execFileP("ffprobe", ["-v", "error", "-select_streams", "v:0", "-of", "json", "-show_entries",
    "stream=codec_name,height,pix_fmt,color_range,color_space", archivo], { windowsHide: true });
  return JSON.parse(stdout).streams[0];
}

/** Lo que se añade al `-vf` de un clip para que su JPG se vea como el clip en el monitor. Un JPG se lee siempre en BT.601
 *  y de borde a borde; un clip HD viene en BT.709 y se pasa a eso. Si el clip no dice su matriz, vale la que supone el
 *  navegador: BT.709 desde 720 de alto, y BT.601 en lo demás (con menos alto, de rango completo, VP9 y AV1). Lo que ya
 *  está en BT.601 y lo que va en PNG no lleva nada: sale igual que siempre. */
async function filtroDe(v, archivo) {
  if (esAlfa(v)) return "";
  const c = await color(archivo);
  let de = c.color_space;
  if (!de || de === "unknown") {
    const completo = c.color_range === "pc" || /^yuvj/.test(c.pix_fmt);
    de = c.height >= 720 && !completo && !["vp9", "av1"].includes(c.codec_name) ? "bt709" : "bt470bg";
  }
  if (de === "smpte170m" || de === "bt470bg") return "";
  // FFmpeg lee solo la matriz que el clip sí dice; la supuesta hay que decírsela.
  return `,scale=${de === "bt709" ? "in_color_matrix=bt709:" : ""}out_color_matrix=bt601:out_range=pc`;
}

module.exports = { clipsDe, filtroDe, esAlfa };
