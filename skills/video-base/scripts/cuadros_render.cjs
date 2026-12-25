// Los cuadros de cada clip de la edición, sacados a imágenes antes de dibujar: es lo que hace rápido el render.
//
// Lo llama `render.cjs` (`--antes`), con el paquete de Remotion ya hecho. Con `OffthreadVideo`, cada cuadro de video viaja
// de FFmpeg a Chrome como un mapa de bits de varios MB. Aquí cada clip de `src/edicion.json` deja sus cuadros en
// `<paquete>/public/_cuadros/<id>/00000.jpg` y la plantilla los enseña como imágenes cuando recibe `cuadros: true`. Van
// dentro del paquete: se borran con él y no pasan por `public/` del video.
//
// Con `--frames=a-b` (un video largo se dibuja por partes, `partes.py`) solo saca los de ese tramo, con su número de
// siempre: los de doce minutos de clips a la vez son decenas de GB.
//
// `velocidad` se aplica en la extracción: el cuadro i sale del segundo i·velocidad/fps del clip, igual que `playbackRate`
// en el monitor en vivo.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { clipsDe, esAlfa, filtroDe } = require("./con_material.cjs");

function ffmpeg(args) {
  return new Promise((listo, falla) => {
    const p = spawn("ffmpeg", ["-nostdin", "-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let error = "";
    p.stderr.on("data", (d) => (error += d));
    p.on("error", falla);
    p.on("close", (c) => (c ? falla(new Error(`ffmpeg: ${error.slice(-400)}`)) : listo()));
  });
}

// Lo que la plantilla monta de un clip antes de que entre (`premountFor`), con su redondeo.
const ANTES = 32;

/** Los cuadros [de, a) de un clip que hacen falta para dibujar del `desde` al `hasta` del video; null si ninguno. */
function tramo(v, desde, hasta) {
  const n = Math.max(1, v.f1 - v.f0);
  if (v.f1 <= desde || v.f0 > hasta + ANTES) return null;
  return [Math.min(n - 1, Math.max(0, desde - v.f0)), Math.min(n, Math.max(1, hasta + 1 - v.f0))];
}

module.exports = async ({ serveUrl, raiz, op = {} }) => {
  const datos = JSON.parse(fs.readFileSync(path.join(raiz, "src", "edicion.json"), "utf8"));
  const destino = path.join(serveUrl, "public", "_cuadros");
  const [desde, hasta] = op.frames ? op.frames.split("-").map(Number) : [0, datos.duracion - 1];
  // Los del estilo o, donde el usuario puso el suyo, ese.
  const suyos = clipsDe(raiz, datos).map((v) => ({ v, t: tramo(v, desde, hasta) })).filter((x) => x.t);
  const cola = suyos.map(({ v, t: [de, a] }) => async () => {
    const origen = path.join(raiz, "public", v.src.split("?")[0]);
    const carpeta = path.join(destino, v.id);
    fs.mkdirSync(carpeta, { recursive: true });
    const alfa = esAlfa(v);
    const ext = alfa ? "png" : "jpg";
    const vel = v.velocidad && v.velocidad !== 1 ? Number(v.velocidad) : 1;
    const color = await filtroDe(v, origen);
    await ffmpeg([
      // El alfa de un VP9 solo sale con libvpx; el decodificador de FFmpeg lo tira.
      ...(alfa ? ["-c:v", "libvpx-vp9"] : []),
      "-ss", ((v.desde + de * vel) / datos.fps).toFixed(4), "-i", origen,
      "-vf", `setpts=(PTS-STARTPTS)/${vel},fps=${datos.fps}${color}`,
      "-frames:v", String(a - de), "-threads", "2",
      ...(alfa ? [] : ["-q:v", "3"]), "-start_number", String(de), path.join(carpeta, `%05d.${ext}`),
    ]);
    // Si el clip se acaba antes que su tramo, su último cuadro se queda (como hacía el video).
    // Uno del usuario que ya se había acabado al empezar este tramo (o esta parte): su último cuadro.
    if (v.encuadre && !fs.readdirSync(carpeta).length)
      await ffmpeg(["-sseof", "-3", "-i", origen, "-vf", `null${color}`, "-q:v", "3", "-update", "1", path.join(carpeta, `${String(de).padStart(5, "0")}.jpg`)]);
    const hechos = de + fs.readdirSync(carpeta).length;
    if (hechos === de) throw new Error(`no salieron cuadros de ${v.src}`);
    const ultimo = path.join(carpeta, `${String(hechos - 1).padStart(5, "0")}.${ext}`);
    for (let k = hechos; k < a; k++) fs.copyFileSync(ultimo, path.join(carpeta, `${String(k).padStart(5, "0")}.${ext}`));
  });
  const inicio = Date.now();
  const hilos = Math.max(2, Math.min(6, Math.floor(os.cpus().length / 2)));
  await Promise.all(Array.from({ length: hilos }, async () => {
    for (let tarea = cola.shift(); tarea; tarea = cola.shift()) await tarea();
  }));
  console.log(`Cuadros de ${suyos.length} clips en ${((Date.now() - inicio) / 1000).toFixed(0)} s.`);
};
module.exports.tramo = tramo;
