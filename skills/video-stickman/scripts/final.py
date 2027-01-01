"""
El render del short, con lo que el usuario cambió a mano en el Editor (`public/edicion.json`, V8): colores, tamaño,
fuente, corrimiento y palabras de los subtítulos. Lo corren, desde la raíz del proyecto, el «Renderizar» de Hermit y
`npm run render` (`plantilla/tools/render.mjs`).

    python -B -X utf8 <skill>/scripts/final.py

La composición «Video» lee la edición en vivo (`vigilarEdicion` de `plantilla/src/edicion.ts`) y lleva el audio
dentro (voz, música y efectos: este estilo no mezcla por ffmpeg como los declarativos), así que es un solo render
—`render.cjs` de video-base, que ya dibuja con ANGLE y avisa el avance— más el volumen de
`tools/volumen.mjs`: −14 LUFS y pico ≤ −1 dBTP con `masterizar.mjs` de video-base, el master de todos.

Antes de dibujar, `plan.py` mira el plan (planos, lugares, melodía, hechos); al final, con `monetizar: true` en la
ficha, se mide el MP4 ya con su portada. Un proyecto de antes no lleva la marca y no pasa por ninguno de los dos. El
MP4 se escribe aparte y se pone en `out/video.mp4` al final: el estudio puede tenerlo abierto.
"""

import json
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "scripts"))
import candado  # noqa: E402
import monetizar  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hechos import los_pide  # noqa: E402
from leer_video import leer  # noqa: E402
from pico_audio import revisar  # noqa: E402
from plantilla import renombrar  # noqa: E402
from remate import PORTADAS, poner  # noqa: E402


def correr(*cmd, **kw) -> None:
    print("›", " ".join(str(c) for c in cmd), flush=True)
    subprocess.run([str(c) for c in cmd], check=True, **kw)


def main() -> None:
    raiz = Path.cwd()
    if not (raiz / "package.json").exists() or not (raiz / "src" / "index.ts").exists():
        sys.exit("Córrelo desde la raíz del proyecto (donde están package.json y src/index.ts).")
    candado.tomar(raiz)
    try:
        renombrar(raiz)
        comprobar_disco(raiz)
        de_ahora = los_pide(raiz)
        if de_ahora:
            r = subprocess.run([sys.executable, "-B", "-X", "utf8", str(SKILL / "scripts" / "plan.py"), "--render"], cwd=raiz)
            if r.returncode:
                sys.exit("El plan no pasa: no se dibuja nada y queda el video de antes.")
        edicion = raiz / "src" / "edicion.json"
        datos = json.loads(edicion.read_text(encoding="utf-8")) if edicion.exists() else {}
        # Sin declarar todavía (`declarar.py`), el tamaño lo dice el propio short: uno horizontal mide 1920x1080.
        if not (datos.get("ancho") and datos.get("alto")):
            try:
                datos = leer(raiz)
            except SystemExit:  # uno muy viejo que ya no se lee: se comprueba como siempre, en vertical
                datos = {}
        salida = raiz / "out" / "video.mp4"
        sin_volumen = raiz / "out" / "_sin_volumen.mp4"
        listo = raiz / "out" / "_video-listo.mp4"
        try:
            # El render con su audio (no --muted: la voz, la música y los efectos van dentro de la composición).
            # Los dos de color van juntos: sin ellos sale `yuvj420p`, que se ve lavado (LEEME.md de video-base).
            correr("node", BASE / "render.cjs", sin_volumen, "--id=Video", "--pixel-format=yuv420p",
                   "--color-space=bt709", f"--antes={SKILL / 'scripts' / 'lienzo.cjs'}", cwd=raiz)
            correr("node", raiz / "tools" / "volumen.mjs", sin_volumen, listo, cwd=raiz)
            # Los golpes secos suben el pico al comprimirse: aquí y no en `volumen.mjs`, que vale también para los shorts de antes.
            revisar(listo)
            # La comprobación de siempre: tamaño de la declaración y sonoridad (ya va a −14 LUFS).
            tamano = f"{datos.get('ancho', 1080)}x{datos.get('alto', 1920)}"
            r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(listo), "--tamano", tamano],
                               capture_output=True, text=True, encoding="utf8")
            print(r.stdout or r.stderr, flush=True)
            if r.returncode or "✘" in r.stdout:
                fallos = "\n".join(x for x in r.stdout.splitlines() if "✘" in x)
                sys.exit(f"comprobar.mjs encontró problemas: queda el video de antes.\n{fallos}".rstrip())
            poner(listo, salida)
            # La portada del primer fotograma, si el video ya la tiene (PORTADA.md de video-base).
            if datos.get("alto", 1920) > datos.get("ancho", 1080):
                portada = next((raiz / p for p in PORTADAS if (raiz / p).exists()), None)
                if portada:
                    subprocess.run(["node", str(BASE / "portada.mjs"), str(salida), str(portada)], cwd=raiz, check=False)
                else:
                    print("Sin portada.png: el video sale sin ella (hazla según PORTADA.md de video-base).")
            elif not any((raiz / p).exists() for p in PORTADAS):
                print("Sin portada.png: en horizontal es la miniatura, de 1280x720, y va aparte (PORTADA.md de video-base).")
            if de_ahora:
                monetizar.comprobar(raiz, json.loads((raiz / "plan.json").read_text(encoding="utf-8")), True, video=salida)
            print(f"listo: {salida}")
        finally:
            for f in (sin_volumen, listo):
                f.unlink(missing_ok=True)
    finally:
        candado.soltar(raiz)


main()
