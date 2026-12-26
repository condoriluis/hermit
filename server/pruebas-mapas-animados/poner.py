"""
Uno de los videos de mapas de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-mapas-animados/poner.py <vuelta|roma> <proyecto> [--solo-texto]

Los hechos son de verdad, con su fuente. La imagen es una lámina hecha con las piezas de este estilo y la voz es un tono con un corte por palabra:
nada se descarga ni se pide a un servicio. Con `--solo-texto`, ni tono ni lámina. La transcripción es el propio
guion, repartido a 2,7 palabras por segundo.
"""

import json
import math
import shutil
import struct
import sys
import wave
from pathlib import Path

AQUI = Path(__file__).resolve().parent
VOZ = 2.7
RITMO = 48000


def frases(guion: str) -> list[str]:
    """Lo que se dice, por trozos de hasta doce palabras: los segmentos de la transcripción."""
    dicho = " ".join(l.strip() for l in guion.splitlines() if l.strip() and not l.startswith("#"))
    fuera: list[str] = []
    va: list[str] = []
    for w in dicho.split():
        va.append(w)
        if w[-1] in ".?!:" or len(va) == 12:
            fuera.append(" ".join(va))
            va = []
    return [*fuera, " ".join(va)] if va else fuera


def voz(proyecto: Path, guion: str, con_tono: bool) -> None:
    segmentos, t, golpes = [], 0.3, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.12 if f[-1] in ".?" else 0)
    (proyecto / "revision").mkdir(exist_ok=True)
    if con_tono:
        tono(proyecto / "fuentes" / "voz" / "voz.wav", golpes, t + 0.9)
    # Después del tono: `segmentos_de` solo la reusa si es más nueva que la voz.
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def tono(archivo: Path, golpes: list[float], total: float) -> None:
    """Una nota que se abre y se cierra en cada palabra."""
    muestras = [0] * round(total * RITMO)
    largo = round(0.27 * RITMO)
    for k, g in enumerate(golpes):
        nota = 150 + 35 * math.sin(k * 0.9)
        for i in range(largo):
            j = round(g * RITMO) + i
            if j < len(muestras):
                muestras[j] = round(9000 * math.sin(math.pi * i / largo) * math.sin(2 * math.pi * nota * i / RITMO))
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes(struct.pack(f"<{len(muestras)}h", *muestras))


def poner(cual: str, proyecto: Path, solo_texto: bool = False) -> None:
    for f in (*(AQUI / cual).glob("*.json"), AQUI / cual / "guion.md"):
        shutil.copyfile(f, proyecto / f.name)
    (proyecto / "fuentes").mkdir(exist_ok=True)
    shutil.copyfile(AQUI / cual / "investigacion.md", proyecto / "fuentes" / "investigacion.md")
    for f in json.loads((AQUI / cual / "mapa.json").read_text(encoding="utf-8")).get("imagenes", {}):
        if solo_texto:
            # `--revisa` solo mira que el archivo esté.
            (proyecto / f).parent.mkdir(parents=True, exist_ok=True)
            (proyecto / f).write_bytes(b"dibujo")
        else:
            (proyecto / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(AQUI / cual / Path(f).name, proyecto / f)
    voz(proyecto, (AQUI / cual / "guion.md").read_text(encoding="utf-8"), not solo_texto)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--solo-texto"]
    poner(args[0], Path(args[1]).resolve(), "--solo-texto" in sys.argv)
