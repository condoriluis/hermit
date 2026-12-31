"""
Una de las historias inventadas de esta carpeta, puesta en un proyecto recién creado:

    python -B -X utf8 server/pruebas-narrada/poner.py <corta|larga> <proyecto> [--solo-texto]

La voz es un tono con un corte por palabra y la transcripción, el propio guion repartido a 2,7 palabras por segundo: nada se
descarga ni se pide a un servicio. Los personajes, los lugares, los efectos y la música los hace el estilo. Con
`--solo-texto`, sin el tono.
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
    """La transcripción y, si va, un tono que se abre y se cierra en cada palabra, un poco más viejo que ella."""
    segmentos, t, golpes = [], 0.1, []
    for f in frases(guion):
        n = len(f.split())
        segmentos.append({"start": round(t, 3), "end": round(t + n / VOZ, 3), "text": f})
        golpes += [t + k / VOZ for k in range(n)]
        t += n / VOZ + (0.12 if f[-1] in ".?" else 0)
    (proyecto / "revision").mkdir(exist_ok=True)
    if con_tono:
        tono(proyecto / "fuentes" / "voz" / "voz.wav", golpes, t + 0.3)
    (proyecto / "revision" / "transcripcion.json").write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8")


def tono(archivo: Path, golpes: list[float], total: float) -> None:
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


def poner(cual: str, proyecto: Path, entera: bool = True) -> None:
    origen = AQUI / cual
    (proyecto / "fuentes").mkdir(parents=True, exist_ok=True)
    for archivo in ("guion.md", "escenas.json", "fuentes/historia.md"):
        shutil.copy2(origen / archivo, proyecto / archivo)
    voz(proyecto, (origen / "guion.md").read_text(encoding="utf-8"), entera)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("corta", "larga"):
        sys.exit(__doc__)
    poner(sys.argv[1], Path(sys.argv[2]).resolve(), "--solo-texto" not in sys.argv)
