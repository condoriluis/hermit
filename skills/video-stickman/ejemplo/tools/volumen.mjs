// Estudio Stickman · VOLUMEN FINAL (v3, 22 dic 2026)
// Deja el sonido del short a −14 LUFS con el pico real ≤ −1 dBTP, como la base y los demás estilos, sin volver a
// renderizar la imagen. El master es el de todos: `masterizar.mjs` de video-base (con sobremuestreo, porque
// `loudnorm` solo no limita el pico real). Necesita FFmpeg en el PATH, como los demás scripts de la base.
// Uso: node tools/volumen.mjs entrada.mp4 salida.mp4
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error("Uso: node tools/volumen.mjs entrada.mp4 salida.mp4");
  process.exit(1);
}

/** video-base/scripts: por HERMIT_SKILLS, por las skills de la app instalada o subiendo desde el proyecto. */
function base() {
  for (const c of [process.env.HERMIT_SKILLS, join(homedir(), ".claude", "skills")]) {
    if (c && existsSync(join(c, "video-base", "scripts", "masterizar.mjs"))) return join(c, "video-base", "scripts");
  }
  for (let d = process.cwd(); ; d = dirname(d)) {
    const s = join(d, "skills", "video-base", "scripts");
    if (existsSync(join(s, "masterizar.mjs"))) return s;
    if (dirname(d) === d) break;
  }
  console.error("No encuentro video-base: define HERMIT_SKILLS con la carpeta de las skills.");
  process.exit(1);
}

/** Corre un programa y dice si terminó bien. */
const correr = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.error) console.error(`No pude lanzar ${cmd}: ${r.error.message}`);
  return r.status === 0;
};

const audio = join(dirname(resolve(salida)), `_volumen-${process.pid}.wav`);
const ok =
  correr(process.execPath, [join(base(), "masterizar.mjs"), entrada, audio]) &&
  correr("ffmpeg", ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", entrada, "-i", audio,
    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart", salida]);
rmSync(audio, { force: true });
if (!ok) process.exit(1);
rmSync(entrada, { force: true });
console.log(`Listo: ${salida} (sonido a −14 LUFS)`);
