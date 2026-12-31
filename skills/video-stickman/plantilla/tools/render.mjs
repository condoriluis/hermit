// Estudio Stickman · RENDER FINAL
// Corre `scripts/final.py` de la skill, el mismo del «Renderizar» del Editor: un solo camino para el render, el volumen
// y la comprobación. Si algo falla, queda el video de antes.
// Uso: npm run render  (desde la raíz del proyecto; deja out/video.mp4)
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** `final.py`: por HERMIT_SKILLS, por las skills de la app instalada o subiendo desde el proyecto (como volumen.mjs). */
function final() {
  const carpetas = [process.env.HERMIT_SKILLS, join(homedir(), ".claude", "skills")].filter(Boolean);
  for (let d = process.cwd(); ; d = dirname(d)) {
    carpetas.push(join(d, "skills"));
    if (dirname(d) === d) break;
  }
  const hallado = carpetas.map((c) => join(c, "video-stickman", "scripts", "final.py")).find((f) => existsSync(f));
  if (hallado) return hallado;
  console.error("No encuentro la skill video-stickman: define HERMIT_SKILLS con la carpeta de las skills.");
  process.exit(1);
}

const args = ["-B", "-X", "utf8", final()];
let r = spawnSync("python", args, { stdio: "inherit" });
if (r.error) r = spawnSync("python3", args, { stdio: "inherit" });
if (r.error) console.error(`No pude lanzar Python: ${r.error.message}`);
process.exit(r.status ?? 1);
