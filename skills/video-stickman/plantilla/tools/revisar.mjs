// Estudio Stickman · REVISIÓN AUTOMÁTICA (v2, 2 dic 2026)
// Renderiza el short en pequeño, con el revisor encendido, y escribe:
//   revision/informe.txt  → qué falla y en qué segundo (personajes que atraviesan cosas, cámara mal puesta, caras cortadas o tapadas)
//   revision/hoja.html    → un fotograma de cada plano, con su nombre, para mirarlo de un vistazo
// Uso: npm run revisar  (o: node tools/revisar.mjs [carpeta] [cada_n_fotogramas])
import { bundle } from "@remotion/bundler";
import { renderFrames, selectComposition } from "@remotion/renderer";
import { spawnSync } from "child_process";
import path from "path";
import fs from "fs";
import os from "os";

// Un JSON entero o nada: temporal y reemplazo. Es `guardar` de video-base/scripts/disco.mjs, escrito aquí porque este
// archivo se copia a cada proyecto, donde video-base no está al lado.
function guardar(archivo, texto) {
  const tmp = `${archivo}.tmp`;
  try {
    fs.writeFileSync(tmp, texto);
    try {
      fs.renameSync(tmp, archivo);
    } catch {
      fs.writeFileSync(archivo, texto); // Windows no deja reemplazar un archivo que otro programa tiene abierto: va directo.
    }
  } finally {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {} // Lo tiene abierto otro programa: lo pisa el próximo guardado.
  }
}

// En un short en inglés, antes de renderizar: que no lleve palabras fijas en español. Sin `idioma` en la ficha no corre nada.
if (fs.existsSync("src/ficha.ts") && /\bidioma["'`]?\]?\s*[:=,}]/.test(fs.readFileSync("src/ficha.ts", "utf8"))) {
  const correr = (python) => spawnSync(python, ["-B", "-X", "utf8", "scripts/idioma.py"], { stdio: "inherit" });
  let r = correr("python");
  if (r.error) r = correr("python3");
  if (r.error) console.error(`No pude revisar el idioma con Python: ${r.error.message}`);
  if (r.status !== 0) process.exit(1);
}

// El plan (planos repetidos, lugares, melodía, hechos), antes de dibujar: `plan.py` de la skill, que se busca como en render.mjs.
// Solo en un proyecto que nació pidiéndolo (la marca de `nuevo.py` en package.json).
if (fs.existsSync("package.json") && JSON.parse(fs.readFileSync("package.json", "utf8")).hermit?.hechos) {
  const carpetas = [process.env.HERMIT_SKILLS, path.join(os.homedir(), ".claude", "skills")].filter(Boolean);
  for (let d = process.cwd(); ; d = path.dirname(d)) {
    carpetas.push(path.join(d, "skills"));
    if (path.dirname(d) === d) break;
  }
  const plan = carpetas.map((c) => path.join(c, "video-stickman", "scripts", "plan.py")).find((f) => fs.existsSync(f));
  if (!plan) {
    console.error("No encuentro la skill video-stickman: define HERMIT_SKILLS con la carpeta de las skills.");
    process.exit(1);
  }
  const args = ["-B", "-X", "utf8", plan];
  let r = spawnSync("python", args, { stdio: "inherit" });
  if (r.error) r = spawnSync("python3", args, { stdio: "inherit" });
  if (r.error) console.error(`No pude revisar el plan con Python: ${r.error.message}`);
  if (r.status !== 0) process.exit(1);
}

const ENTRADA = process.env.STICKMAN_ENTRADA ?? "src/index.ts";
const PUBLICO = process.env.STICKMAN_PUBLICO ?? "public";
const outDir = path.resolve(process.argv[2] ?? "revision");
const cada = Number(process.argv[3] ?? 3);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "fotos"), { recursive: true });

console.log("Preparando el proyecto…");
const serveUrl = await bundle({ entryPoint: path.resolve(ENTRADA), publicDir: path.resolve(PUBLICO) });
// Sin cambios del Editor no hay `edicion.json`: una vacía en el paquete dice lo mismo y no llena el registro de 404.
const edicion = path.join(serveUrl, "public", "edicion.json");
if (fs.existsSync(path.dirname(edicion)) && !fs.existsSync(edicion)) fs.writeFileSync(edicion, "{}");
const comp = await selectComposition({ serveUrl, id: "Video", inputProps: { revisar: true }, chromiumOptions: { gl: "angle" } });
const fps = comp.fps;
const filas = [];
console.log(`Revisando ${comp.durationInFrames} fotogramas (1 de cada ${cada})…`);
await renderFrames({
  composition: comp,
  serveUrl,
  inputProps: { revisar: true },
  outputDir: path.join(outDir, "fotos"),
  imageFormat: "jpeg",
  jpegQuality: 70,
  scale: 0.3,
  everyNthFrame: cada,
  chromiumOptions: { gl: "angle" },
  onBrowserLog: (l) => {
    if (l.text.startsWith("REVISION ")) filas.push(JSON.parse(l.text.slice(9)));
  },
  onFrameUpdate: (n) => process.stdout.write(`\r${n} hechos`),
});
fs.rmSync(serveUrl, { recursive: true, force: true });
filas.sort((a, b) => a.t - b.t);

// juntar avisos seguidos en tramos: «12,4-13,1 s · el ingeniero (brazo) se mete en «banco» (hasta 6 cm)»
const abiertos = new Map();
const tramos = [];
const paso = cada / fps + 0.001;
for (const f of filas) {
  const vistos = new Set();
  for (const a of f.avisos) {
    const k = `${a.tipo}|${a.que}`;
    vistos.add(k);
    const ab = abiertos.get(k);
    if (ab && f.t - ab.b <= (a.tipo === "luz" ? 1 : paso * 1.5)) { ab.b = f.t; ab.cm = Math.max(ab.cm ?? 0, a.cm ?? 0); ab.pct = Math.max(ab.pct ?? 0, a.pct ?? 0); }
    else { const n = { ...a, a: f.t, b: f.t }; abiertos.set(k, n); tramos.push(n); }
  }
}
const consejo = {
  atraviesa: "Separa el personaje del mueble (muévelo en su `pos`) o baja/acerca la mano con `manoD`/`manoI` para que quede ENCIMA de la superficie.",
  mano: "Lo que toca está demasiado lejos (el brazo mide 0,68 m desde el hombro): acerca el objeto al personaje, o acerca el personaje (su `pos`), o inclínalo más (`inclina`). Si friega, frota o escribe, la mano tiene que tocar el objeto.",
  pata: "Un perro o un gato pisa justo en su `pos.y`: dale la altura de lo que tiene debajo (suelo 0; en el dormitorio, camita 0,19 y cama 0,56). Si no llega, anda demasiado deprisa: dale más `mezcla`.",
  camara: "Cambia el `angulo` del plano (por ejemplo de «espalda» a «izq») o usa un plano más cerrado: la cámara se va demasiado lejos.",
  encuadre: "Prueba otro `angulo` o un plano más abierto («medio» en vez de «primer»). Si el borde corta a quien nombra la frase, hazlo `sujeto` del plano, o sácalo del cuadro hasta que le toque. Si algo tapa la cara, mueve ese objeto o rodea con «rodearIzq».",
  luz: "Baja la `intensity` de las luces que se encienden en ese momento (máximo 2) y aléjalas al menos 0,5 m de lo que iluminan. Si brilla un material, baja su `emissiveIntensity` (máximo 0,6).",
};
const s = (x) => x.toFixed(1).replace(".", ",");
let txt = `REVISIÓN · ${new Date().toLocaleString("es-ES")}\n${filas.length} fotogramas mirados.\n\n`;
if (!tramos.length) txt += "✅ Todo bien: nadie atraviesa nada, la cámara no se mete en ningún sitio, ninguna cara se corta y la imagen no se quema.\n";
else {
  txt += `⚠️ ${tramos.length} problemas:\n\n`;
  for (const tr of tramos) txt += `· ${s(tr.a)}-${s(tr.b)} s · ${tr.que}${tr.cm ? ` (hasta ${tr.cm} cm)` : ""}${tr.pct ? ` (sale en blanco hasta un ${tr.pct} % de la pantalla)` : ""}\n  → ${consejo[tr.tipo]}\n`;
}
fs.writeFileSync(path.join(outDir, "informe.txt"), txt);
guardar(path.join(outDir, "fotogramas.json"), JSON.stringify(filas));

// hoja de contacto en HTML
const fotos = fs.readdirSync(path.join(outDir, "fotos")).filter((f) => f.endsWith(".jpeg") || f.endsWith(".jpg")).sort();
const tDe = (f) => (Number(f.match(/(\d+)\./)[1]) * cada) / fps; // las fotos van numeradas 0, 1, 2… (una de cada `cada`)
const malos = new Set(filas.filter((f) => f.avisos.length).map((f) => f.t));
let html = `<!doctype html><meta charset="utf-8"><title>Revisión del short</title><style>body{background:#111;color:#eee;font:14px system-ui;margin:20px}pre{background:#1d1d1d;padding:12px;white-space:pre-wrap}div.g{display:flex;flex-wrap:wrap;gap:8px}figure{margin:0;width:162px}img{width:162px;border:3px solid #333}figure.mal img{border-color:#e5484d}figcaption{font-size:11px;color:#aaa}</style><h1>Revisión del short</h1><pre>${txt.replace(/</g, "&lt;")}</pre><div class="g">`;
const elegidas = fotos.filter((_, i) => i % Math.max(1, Math.round(fps / cada / 2)) === 0);
for (const f of elegidas) {
  const t = Math.round(tDe(f) * 100) / 100;
  const fila = filas.find((x) => Math.abs(x.t - t) < 0.02);
  html += `<figure class="${malos.has(t) ? "mal" : ""}"><img src="fotos/${f}"><figcaption>${s(t)} s · ${fila?.sujeto ?? "mapa"} (${fila?.tipo ?? ""})${fila?.avisos.length ? " · ⚠️" : ""}</figcaption></figure>`;
}
fs.writeFileSync(path.join(outDir, "hoja.html"), html + "</div>");
console.log("\n\n" + txt + `\nHoja de fotogramas: ${path.join(outDir, "hoja.html")}`);
