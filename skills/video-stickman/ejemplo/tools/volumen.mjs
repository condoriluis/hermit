// Estudio Stickman · VOLUMEN FINAL (v2, 2 dic 2026)
// Deja el sonido del short a -16 LUFS (el volumen al que suenan bien los shorts en el móvil)
// sin volver a renderizar la imagen. Usa el ffmpeg que ya trae Remotion: no hay que instalar nada.
// Uso: node tools/volumen.mjs entrada.mp4 salida.mp4
import { spawnSync } from "child_process";
import fs from "fs";

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error("Uso: node tools/volumen.mjs entrada.mp4 salida.mp4");
  process.exit(1);
}
const q = (s) => `"${s}"`;
const r = spawnSync(
  `npx remotion ffmpeg -hide_banner -loglevel error -y -i ${q(entrada)} -c:v copy -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 192k ${q(salida)}`,
  { shell: true, stdio: "inherit" },
);
if (r.status !== 0) process.exit(r.status ?? 1);
fs.rmSync(entrada, { force: true });
console.log(`Listo: ${salida} (sonido a -16 LUFS)`);
