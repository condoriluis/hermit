"""
Pone una de las historias inventadas de esta carpeta en un proyecto recién creado de «Stickman»:

    python -B -X utf8 server/pruebas-stickman/poner.py <maestra|sopa|mascotas> <proyecto>

La voz es un tono con el ritmo del guion; sus tiempos los sabe quien lo escribe, así que no hace falta transcribir. El
formato (vertical u horizontal) es el que le puso `nuevo.py`. Solo la biblioteca estándar: sin red y sin servicios.
"""

import json
import math
import re
import shutil
import subprocess
import sys
import wave
from array import array
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent.parent / "skills" / "video-stickman"
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
from momentos import texto_guion  # noqa: E402

SR = 48000


def tiempos(guion: str) -> list[dict]:
    """Cada palabra con su segundo: las largas duran más, y se respira en las comas y los puntos."""
    t, fuera = 0.15, []
    for w in guion.split():
        dura = 0.14 + 0.031 * len(re.sub(r"\W", "", w)) + (0.22 if re.search(r"\d", w) else 0)
        fuera.append({"w": w, "s": round(t, 3), "e": round(t + dura, 3)})
        t += dura + (0.42 if re.search(r"[.!?…]»?\.?$", w) else 0.2 if re.search(r"[,:;]$", w) else 0.035)
    return fuera


def tono(ruta: Path, palabras: list[dict]) -> None:
    onda = [0.3 * sum(math.sin(2 * math.pi * n * i / 1024) / n for n in (1, 2, 3, 5)) for i in range(1024)]
    muestras = array("h", bytes(2 * int((palabras[-1]["e"] + 0.2) * SR)))
    for k, p in enumerate(palabras):
        a, n = int(p["s"] * SR), int((p["e"] - p["s"]) * SR)
        paso, sube = 1024 * (150 + 24 * math.sin(k * 1.7)) / SR, SR // 25
        for i in range(n):
            g = min(1.0, i / sube, (n - i) / sube)
            muestras[a + i] = int(max(-1.0, min(1.0, g * onda[int(i * paso) & 1023])) * 32000)
    if sys.byteorder == "big":
        muestras.byteswap()
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(ruta), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(muestras.tobytes())


def main() -> None:
    if len(sys.argv) != 3 or not (AQUI / sys.argv[1] / "ficha.txt").exists():
        sys.exit(__doc__)
    origen, destino = AQUI / sys.argv[1], Path(sys.argv[2]).resolve()
    ficha = destino / "src" / "ficha.ts"
    antes = ficha.read_text(encoding="utf-8")
    horizontal = '  formato: "horizontal",\n' if 'formato: "horizontal",' in antes else ""
    # la ficha del video (en .txt: suelta no compila), tras los tipos de la plantilla, que se quedan
    suya = (origen / "ficha.txt").read_text(encoding="utf-8").replace("\r\n", "\n")
    suya = suya.replace("FICHA: Ficha = {\n", "FICHA: Ficha = {\n" + horizontal, 1)
    # lo que se encuadra distinto en cada cuadro: `angulo: "dcha" /* en horizontal: "frente" */`
    if horizontal:
        suya = re.sub(r'"\w+" /\* en horizontal: ("\w+") \*/', r"\1", suya)
    importa, resto = re.match(r"((?:import [^\n]*\n)+)(.*)", suya, re.S).groups()
    tipos = re.sub(r"(/\* ═+ ejemplo mínimo|/\*\* PRUEBA ·).*", "", antes, flags=re.S)
    ficha.write_text(importa + tipos + resto.lstrip("\n"), encoding="utf-8", newline="\n")
    for a in ("guion.md", "descripcion.md"):
        if (origen / a).exists():
            shutil.copyfile(origen / a, destino / a)
    if (origen / "investigacion.md").exists():
        (destino / "fuentes").mkdir(exist_ok=True)
        shutil.copyfile(origen / "investigacion.md", destino / "fuentes" / "investigacion.md")
    palabras = tiempos(texto_guion(destino))
    tono(destino / "public" / "voz.wav", palabras)
    (destino / "fuentes" / "voz").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(destino / "public" / "voz.wav", destino / "fuentes" / "voz" / "original.wav")
    (destino / "src" / "datos").mkdir(exist_ok=True)
    (destino / "src" / "datos" / "voz.json").write_text(
        json.dumps({"duracion": round(palabras[-1]["e"] + 0.2, 3), "palabras": palabras}, ensure_ascii=False), encoding="utf-8")
    subprocess.run([sys.executable, "-B", "-X", "utf8", str(SKILL / "scripts" / "escribir_palabras.py")], cwd=destino, check=True)


main()
