// El 3D se dibuja con la tarjeta de video (ANGLE): por software va varias veces más lento y se ve igual.
import { Config } from "@remotion/cli/config";

Config.setChromiumOpenGlRenderer("angle");
