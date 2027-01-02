// Renderiza la composición de un proyecto de Remotion (el directorio actual) con un solo Chrome, diciendo cuánto falta, y
// pone el resultado en su sitio aunque el estudio de Hermit tenga abierto el de antes. Es el render de los estilos del
// motor (MOTOR.md): lo que cambia de uno a otro es el nombre de su composición.
//
//   node <base>/scripts/render.cjs <salida.mp4> --id=Documental [--muted] [--crf=18] [--x264-preset=veryfast]
//        [--concurrency=8] [--scale=0.5] [--pixel-format=yuv420p] [--color-space=bt709] [--frames=0-299] [--3d]
//        [--antes=<módulo.cjs>] [--props=<json>] [--navegadores=auto|N] [--tope-kbps=9000]
//
// `--antes`: un módulo que exporta `async ({ serveUrl, raiz, op }) => {}` y corre con el paquete ya hecho, antes de
// dibujar. `--props`: las `inputProps` de la composición.
// `--3d`: antes de dibujar mira con qué dibuja el 3D Chrome y avisa si es por software (`tarjeta3D` de equipo.cjs), y de
// las pestañas de `--concurrency` abre solo las que caben en la memoria libre (`cuantasPestanas`).
// `--concurrency`: cuántas pestañas dibujan a la vez; sin él, la mitad de los núcleos (lo de Remotion). Con la máquina
// libre, dos tercios rinden más; con otro video renderizando, no.
// `--navegadores`: para una escena en 3D. El video va en pedazos, repartidos entre varios Chrome de una pestaña, y se une sin
// volver a comprimir: por software, cada Chrome dibuja con un solo núcleo. `auto` los cuenta con los núcleos y la memoria
// libre (`cuantosNavegadores` de equipo.cjs) y todo va con prioridad baja: se puede seguir usando la computadora.
// Empaqueta en una carpeta de %TEMP% que se borra al terminar (remotion.cjs). Renderiza a un nombre nuevo y luego lo
// pone en su sitio: Windows no deja reemplazar un archivo que otro tiene abierto.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");

const raiz = process.cwd();
const [salida, ...resto] = process.argv.slice(2);
if (!salida || salida.startsWith("--") || !fs.existsSync(path.join(raiz, "remotion.config.ts"))) {
  console.error("Uso: node render.cjs <salida.mp4> --id=<composición> [opciones], desde la raíz del proyecto.");
  process.exit(1);
}
const op = Object.fromEntries(resto.map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? "1"]; }));
// El temporal de Remotion (el paquete y, sobre todo, la mezcla de audio del final) va dentro del proyecto:
// el %TEMP% de Windows lo limpia el sistema a mitad de un render largo y el video moría en el último paso
// con la carpeta de assets ya borrada. `out/tmp` se borra con el proyecto; los temporales de Remotion se
// limpian solos al terminar.
const tmp = path.join(raiz, "out", "tmp");
fs.mkdirSync(tmp, { recursive: true });
process.env.TEMP = process.env.TMP = tmp;

const desde = createRequire(path.join(raiz, "package.json"));
const { empaquetar } = require(path.join(__dirname, "remotion.cjs"));
const equipo = require(path.join(__dirname, "equipo.cjs"));
const { openBrowser, renderMedia, selectComposition } = desde("@remotion/renderer");

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Pone `nuevo` en lugar de `destino`. Si el destino está abierto, lo aparta (`_viejo-…`, que Hermit no enseña). */
async function reemplaza(nuevo, destino) {
  const carpeta = path.dirname(destino);
  for (let vuelta = 0; ; vuelta++) {
    try {
      fs.renameSync(nuevo, destino);
      break;
    } catch (e) {
      if (!["EPERM", "EBUSY", "EACCES"].includes(e.code) || vuelta === 20) {
        throw new Error(`No pude poner el render en ${destino} (${e.code}): quedó en ${nuevo}. ¿Lo tiene abierto otro programa?`);
      }
    }
    try {
      if (fs.existsSync(destino)) fs.renameSync(destino, path.join(carpeta, `_viejo-${Date.now()}-${path.basename(destino)}`));
    } catch {}
    await espera(500);
  }
  for (const f of fs.readdirSync(carpeta)) {
    if (!f.startsWith("_viejo-")) continue;
    try {
      fs.unlinkSync(path.join(carpeta, f));
    } catch {}
  }
}

/** Lo que dura cada pedazo de un render repartido: corto, para que ninguno se quede esperando al que tocó lo pesado. */
const PEDAZO = 150;

/** El video en pedazos, entre varios Chrome. Devuelve cuántos dibujaron. */
async function repartido({ serveUrl, temporal, inputProps, comun, t }) {
  try {
    // Los Chrome y FFmpeg la heredan, también en Windows.
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {}
  const abre = (gl) => openBrowser("chrome", { chromiumOptions: { gl }, logLevel: "error" });
  let gl = "angle";
  const abiertos = [await abre(gl)];
  const tarjeta = await equipo.tarjeta3D(abiertos[0], desde, { callado: true });
  const software = !tarjeta || tarjeta.software;
  if (software && process.platform === "linux") {
    // Sin tarjeta, lo que Chrome elige solo en Linux puede no traer WebGL 2: se pide el dibujo por software.
    await abiertos.pop().close({ silent: true });
    gl = "swangle";
    abiertos.push(await abre(gl));
  }
  const composition = await selectComposition({ serveUrl, chromiumOptions: { gl }, logLevel: "error", puppeteerInstance: abiertos[0], id: op.id || "Video", inputProps, timeoutInMilliseconds: 120000 });
  const [a, b] = op.frames ? op.frames.split("-").map(Number) : [0, composition.durationInFrames - 1];
  const total = b - a + 1;
  const n = Math.max(1, Math.round(total / PEDAZO));
  const pedazos = Array.from({ length: n }, (_, i) => ({ i, rango: [a + Math.round((total * i) / n), a + Math.round((total * (i + 1)) / n) - 1], va: 0, archivo: `${temporal}.${i}.mp4` }));
  const caben = op.navegadores === "auto" ? equipo.cuantosNavegadores({ software }) : Math.max(1, Number(op.navegadores) || 1);
  while (abiertos.length < Math.min(caben, n)) abiertos.push(await abre(gl));
  console.log(`Render: ${total} cuadros, ${software ? "sin tarjeta de video" : "con la tarjeta de video"}, ${abiertos.length === 1 ? "un navegador" : `${abiertos.length} navegadores`}.`);
  const inicio = Date.now();
  let aviso = 0;
  const avance = () => {
    const p = pedazos.reduce((s, q) => s + q.va * (q.rango[1] - q.rango[0] + 1), 0) / total;
    if (p * 10 < aviso + 1 || p >= 1) return;
    aviso = Math.floor(p * 10);
    console.log(`${aviso * 10} % (faltan ${equipo.falta(p, inicio)})`);
  };
  const lista = `${temporal}.txt`;
  const cola = [...pedazos];
  try {
    await Promise.all(abiertos.map(async (puppeteerInstance) => {
      for (let q = cola.shift(); q; q = cola.shift()) {
        const suyo = q;
        await renderMedia({
          ...comun, serveUrl, composition, inputProps, puppeteerInstance, chromiumOptions: { gl }, logLevel: "error",
          outputLocation: q.archivo, concurrency: 1, frameRange: q.rango, timeoutInMilliseconds: 120000,
          onProgress: ({ progress }) => { suyo.va = progress; avance(); },
        });
      }
    }));
    // Nombres sin carpeta: el concat de FFmpeg los busca junto a la lista.
    fs.writeFileSync(lista, pedazos.map((q) => `file '${path.basename(q.archivo)}'`).join("\n"));
    execFileSync("ffmpeg", ["-nostdin", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lista, "-c", "copy", temporal], { stdio: ["ignore", "inherit", "inherit"], windowsHide: true });
  } finally {
    cola.length = 0;
    await Promise.all(abiertos.map((x) => x.close({ silent: true }).catch(() => {})));
    for (const f of [lista, ...pedazos.map((q) => q.archivo)]) fs.rmSync(f, { force: true });
  }
  const s = (Date.now() - inicio) / 1000;
  console.log(`100 %\nRender: ${total} cuadros en ${s.toFixed(0)} s (${(total / s).toFixed(1)} por segundo; ${((Date.now() - t) / 1000).toFixed(0)} s con lo demás).`);
}

(async () => {
  const t0 = Date.now();
  const { serveUrl, soltar } = await empaquetar(raiz);
  // `--antes`: lo que el estilo prepara en el paquete ya hecho, antes de dibujar (el documental saca ahí los cuadros de
  // sus clips). Se borra con el paquete.
  if (op.antes) await require(path.resolve(op.antes))({ serveUrl, raiz, op });
  const inputProps = op.props ? JSON.parse(op.props) : undefined;
  const empaquetado = (Date.now() - t0) / 1000;
  const destino = path.resolve(raiz, salida);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const temporal = path.join(path.dirname(destino), `_render-${process.pid}.mp4`);
  const comun = {
    codec: "h264",
    muted: Boolean(op.muted),
    scale: op.scale ? Number(op.scale) : 1,
    crf: op.crf ? Number(op.crf) : undefined,
    x264Preset: op["x264-preset"],
    // Con el `crf`, un tope en kbit/s: lo tranquilo sale con su calidad y lo que se mueve mucho no dispara el archivo.
    ...(op["tope-kbps"] ? { encodingMaxRate: `${Number(op["tope-kbps"])}k`, encodingBufferSize: `${Number(op["tope-kbps"])}k` } : {}),
    pixelFormat: op["pixel-format"],
    colorSpace: op["color-space"],
    offthreadVideoThreads: op["video-threads"] ? Number(op["video-threads"]) : undefined,
    jpegQuality: op["jpeg-quality"] ? Number(op["jpeg-quality"]) : undefined,
  };
  if (op.navegadores) {
    // Si lo cortan a la mitad, los pedazos se van con él; los de uno que murió de golpe, ahora.
    const vive = (pid) => { try { return process.kill(pid, 0); } catch (e) { return e.code === "EPERM"; } };
    const barre = (suyo) => {
      for (const f of fs.readdirSync(path.dirname(temporal))) {
        const pid = Number(/^_render-(\d+)\.mp4\.(?:\d+\.mp4|txt)$/.exec(f)?.[1]);
        if (pid && suyo(pid)) fs.rmSync(path.join(path.dirname(temporal), f), { force: true });
      }
    };
    barre((pid) => pid !== process.pid && !vive(pid));
    process.on("exit", () => barre((pid) => pid === process.pid));
    for (const [aviso, codigo] of [["SIGINT", 130], ["SIGTERM", 143]]) process.on(aviso, () => process.exit(codigo));
    await repartido({ serveUrl, temporal, inputProps, comun, t: t0 });
    soltar();
    await reemplaza(temporal, destino);
    return process.exit(0);
  }
  const chromiumOptions = { gl: "angle" };
  const navegador = await openBrowser("chrome", { chromiumOptions, logLevel: "error" });
  const base = { serveUrl, chromiumOptions, logLevel: "error", puppeteerInstance: navegador };
  if (op["3d"]) await equipo.tarjeta3D(navegador, desde);
  const composition = await selectComposition({ ...base, id: op.id || "Video", inputProps });
  const frames = op.frames ? op.frames.split("-").map(Number) : null;
  const cuadros = frames ? frames[1] - frames[0] + 1 : composition.durationInFrames;
  console.log(`Render: ${cuadros} cuadros (empaquetado en ${empaquetado.toFixed(0)} s).`);
  const pestanas = op["3d"] ? equipo.cuantasPestanas(op.concurrency) : op.concurrency && (/%$/.test(op.concurrency) ? op.concurrency : Number(op.concurrency));
  if (op["3d"]) console.log(`Dibujan ${pestanas === 1 ? "una pestaña" : `${pestanas} pestañas a la vez`}, según la memoria libre.`);
  const inicio = Date.now();
  let aviso = 0;
  await renderMedia({
    ...base,
    ...comun,
    composition,
    inputProps,
    outputLocation: temporal,
    concurrency: pestanas || undefined,
    frameRange: frames,
    onProgress: ({ progress }) => {
      if (progress * 10 >= aviso + 1) {
        aviso = Math.floor(progress * 10);
        console.log(aviso < 10 ? `${aviso * 10} % (faltan ${equipo.falta(progress, inicio)})` : "100 %");
      }
    },
  });
  const segundos = (Date.now() - inicio) / 1000;
  console.log(`Render: ${cuadros} cuadros en ${segundos.toFixed(0)} s (${(cuadros / segundos).toFixed(1)} por segundo).`);
  await navegador.close({ silent: true });
  soltar();
  await reemplaza(temporal, destino);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
