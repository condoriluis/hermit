// El 3D se dibuja con la tarjeta de video (ANGLE). Sin esto, Chrome sin ventana lo hace por software: 3.5 veces más
// lento y se ve igual (medido con 60 cuadros: 38 s contra 11 s). Es el mismo de las demás plantillas del motor.
import { Config } from "@remotion/cli/config";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

Config.setChromiumOpenGlRenderer("angle");

// El temporal de Remotion va dentro del proyecto: el %TEMP% de Windows lo limpia el sistema a mitad de un
// render largo y el video moría en el último paso (la carpeta de assets desaparecía). render.cjs hace lo mismo.
const tmp = join(process.cwd(), "out", "tmp");
mkdirSync(tmp, { recursive: true });
process.env.TEMP = process.env.TMP = tmp;
