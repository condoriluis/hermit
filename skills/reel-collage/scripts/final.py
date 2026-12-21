"""
Render final en el tamaño de su formato (1080x1920 o 1920x1080, `FORMATO` de src/datos.ts), audio masterizado para
redes (-14 LUFS, true peak <= -1 dBTP) y comprobación.

    python -B final.py [<nombre>]       deja out/reel-<nombre>.mp4 (el panel de etapas de Hermit busca out/reel-*.mp4);
                                       sin nombre, el de la carpeta del proyecto (reel-<tema> → <tema>)

En vertical, si ya está `portada.png`, la vuelve a poner de primer fotograma. En horizontal no: ahí `portada.png` es la
miniatura de YouTube y no entra en el video (PORTADA.md de video-base).

A veces Remotion falla al mezclar el audio ("remotion-audio-mixing ... No such file or directory", una carpeta temporal
que no llegó a crear): se reintenta. El MP4 crudo se borra antes de renderizar, para que un fallo nunca deje pasar uno
viejo al paso del audio (en el primer reel, así salió un final con las siluetas de marcador).

El master y la comprobación son los de video-base (`masterizar.mjs`, `comprobar.mjs`), los mismos de todos los estilos.
"""

import json
import subprocess
import sys

from comun import CONCURRENCIA, PROYECTO, SKILL, base, ffmpeg, formato, tamano
from espacio import comprobar_disco  # de video-base, que comun.py pone en sys.path
import candado  # de video-base: un solo render por episodio a la vez
from momentos import guardar  # de video-base: un JSON entero o nada
from pistas import a_public  # de video-base: el audio de la línea de tiempo, copiado a public/sonido/


def declarar() -> None:
    """
    La línea de tiempo para el Editor (`src/edicion.json`): las escenas y la duración, leídas de `src/datos.ts` con
    `escribir.mjs` (la misma verdad que dibuja el render, sin duplicarla), y la voz. El MP4 de `out/` es la entrega, no
    la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de server/recortes.ts).
    """
    r = subprocess.run(["node", str(SKILL / "scripts" / "escribir.mjs")], cwd=PROYECTO, capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del reel: " + (r.stderr.strip()[-400:] or "sin salida"))
    edicion = json.loads(r.stdout)
    edicion["titulo"] = PROYECTO.name.removeprefix("reel-")
    voz = PROYECTO / "public" / "voz.wav"
    if voz.exists():
        edicion["sonido"] = {"voz": {"src": a_public(voz, "voz", PROYECTO), "desde": 0, "hasta": edicion["duracion"], "volumen": 1.0}}
    guardar(PROYECTO / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} escenas" + (" y su voz" if "sonido" in edicion else ""))


def main() -> None:
    if len(sys.argv) > 2:
        sys.exit(__doc__)
    # Sin nombre (el botón «Renderizar» del estudio lo lanza así), el de la carpeta: reel-<tema> → <tema>.
    nombre = sys.argv[1] if len(sys.argv) == 2 else PROYECTO.name.removeprefix("reel-")
    crudo = PROYECTO / "out" / "crudo.mp4"
    audio = PROYECTO / "out" / "audio.wav"
    final = PROYECTO / "out" / f"reel-{nombre.removeprefix('reel-')}.mp4"
    candado.tomar(PROYECTO)
    try:
        comprobar_disco(PROYECTO)  # barre los temporales de renders cortados y para si no cabe otro
        for intento in (1, 2, 3):
            crudo.unlink(missing_ok=True)
            # Rango limitado a mano: Remotion saca yuvj420p (rango completo) y hay reproductores que lo ven lavado. Con solo
            # --pixel-format=yuv420p sigue saliendo así; hace falta también --color-space=bt709.
            r = subprocess.run("npx remotion render src/index.ts Reel out/crudo.mp4 --crf=16 --pixel-format=yuv420p "
                               f"--color-space=bt709 --concurrency={CONCURRENCIA} --log=error",
                               shell=True, cwd=PROYECTO)
            if r.returncode == 0 and crudo.exists():
                break
            print(f"-- el render falló (intento {intento}), reintento --")
        else:
            sys.exit("El render falló tres veces.")
        base("masterizar.mjs", str(crudo), str(audio))
        ffmpeg("-i", str(crudo), "-i", str(audio), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k",
               "-ar", "48000", "-ac", "2", "-shortest", "-movflags", "+faststart", str(final))
        crudo.unlink()
        audio.unlink()
        base("comprobar.mjs", str(final), "--tamano", tamano())
        declarar()  # la línea de tiempo del Editor, de la declaración del render (no del MP4)
        portada = PROYECTO / "portada.png"
        if formato() == "horizontal":
            # La miniatura de YouTube, aparte: nunca se pega en el video.
            if not portada.exists():
                print("Falta la miniatura: hazla según «En horizontal» de PORTADA.md de video-base (sin portada.mjs).")
        # La portada como primer cuadro (PORTADA.md de video-base): si ya se hizo, un render nuevo no la pierde.
        elif portada.exists():
            base("portada.mjs", str(final), str(portada))
        else:
            print("Falta la portada: hazla según PORTADA.md de video-base y ponla con portada.mjs.")
        # El reel entregado queda limpio: los .huella son la marca de deduplicación de Flow y de la voz junto a cada
        # archivo bajado o generado (las imágenes no gastan créditos; la voz ya está en public/voz.wav), y el
        # portada.jpg crudo de Flow ya está en portada.png. Fuera de node_modules, que es un enlace compartido.
        for archivo_huella in PROYECTO.rglob("*.huella"):
            if "node_modules" not in archivo_huella.parts:
                archivo_huella.unlink(missing_ok=True)
        if (PROYECTO / "portada.png").exists():
            (PROYECTO / "portada.jpg").unlink(missing_ok=True)
    finally:
        candado.soltar(PROYECTO)


main()
