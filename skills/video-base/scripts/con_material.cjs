// Lo que el usuario cambió en el material de un video, para quien saca los cuadros de sus clips antes del render
// (`cuadros_render.cjs` de cada estilo). La regla es la de la plantilla del proyecto (`src/material.ts`), la misma que
// dibuja: aquí solo se lee. Sin cambios devuelve los clips de siempre, sin tocarlos.
//
//   const { clipsDe, filtroDe, esAlfa, conUltimo } = require("…/video-base/scripts/con_material.cjs");
const { execFile } = require("node:child_process");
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

/** Lo que dura la imagen de un clip, en segundos (su sonido puede durar más); 0 si no se puede leer. */
const duraDe = (origen) =>
  new Promise((listo) => {
    const args = ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "json", origen];
    execFile("ffprobe", args, { windowsHide: true }, (_, salida) => {
      try {
        const d = JSON.parse(salida);
        listo(Number(d.streams[0].duration) || Number(d.format.duration) || 0);
      } catch {
        listo(0);
      }
    });
  });

/**
 * Saca los cuadros de un clip (`sacar`) y, de uno del usuario que ya se había acabado en el segundo `t`, su último cuadro
 * en `<carpeta>/<nombre>`. Si no queda nada que sacar, FFmpeg 6 termina bien y FFmpeg 8 da error: aquí no se mira eso,
 * sino si hay cuadros y si `t` cae en el final del clip (el último segundo, por los de pocos cuadros por segundo).
 * Cualquier otro fallo lo es, con su error de siempre. `empezado`: el clip ya venía de una parte anterior del video
 * (`partes.py`), y entonces vale también para uno del estilo.
 */
async function conUltimo(v, { ffmpeg, origen, carpeta, nombre, t, empezado = false }, sacar) {
  let fallo;
  try {
    await sacar();
  } catch (e) {
    fallo = e;
  }
  if ((v.encuadre || empezado) && !fs.readdirSync(carpeta).length) {
    const dura = await duraDe(origen);
    if (dura > 0 && t >= dura - 1) {
      const alfa = esAlfa(v) ? ["-c:v", "libvpx-vp9"] : [];
      const args = [...alfa, "-ss", Math.max(0, dura - 3).toFixed(4), "-i", origen, "-vf", `null${filtroDe(v)}`, "-q:v", "3", "-update", "1"];
      try {
        return await ffmpeg([...args, path.join(carpeta, nombre)]);
      } catch (e) {
        throw fallo ?? e;
      }
    }
  }
  if (fallo) throw fallo;
}

module.exports = { clipsDe, filtroDe, esAlfa, conUltimo };
