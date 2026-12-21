// El estilo publicidad se dibuja con HTML y CSS (los textos con su contorno, el paneo de las fotos, la
// tarjeta de marca): con la tarjeta de video (ANGLE) va más rápido que por software y se ve igual.
import { Config } from "@remotion/cli/config";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

Config.setChromiumOpenGlRenderer("angle");

// El temporal de Remotion va dentro del proyecto: el %TEMP% de Windows lo limpia el sistema a mitad de un
// render largo y el video moría en el último paso (la carpeta de assets desaparecía). render.cjs hace lo mismo.
const tmp = join(process.cwd(), "out", "tmp");
mkdirSync(tmp, { recursive: true });
process.env.TEMP = process.env.TMP = tmp;
