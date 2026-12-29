"""
Prepara la voz y escribe src/datos/voz.json, lo que lee el video para saber cuándo pasa cada cosa.

    python -I -B scripts/alinear.py <voz.wav>

1. La nivela y la masteriza (masterizar.mjs de video-base) a public/voz.wav.
2. La pasa a 16 kHz y la transcribe (WhisperX con el alineador, como el explicativo): cada palabra
   con su segundo de entrada y de salida, en el idioma de la ficha.
3. Mide el nivel por cuadro (`boca`, la usa el director si la quiere).

Deja src/datos/voz.json y una copia en fuentes/voz/voz-lenta.json, de la que parte acelerar.py.
Si un término del guion no se reconoce, ponlo en terminos.txt (uno por renglón).
"""

import os
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent


def _base() -> Path:
    """video-base/scripts: por HERMIT_SKILLS, por la skills de la app instalada o subiendo desde el proyecto."""
    candidatos = [os.environ.get("HERMIT_SKILLS"), Path.home() / ".claude" / "skills"]
    for c in candidatos:
        if c and (Path(c) / "video-base" / "scripts").is_dir():
            return Path(c) / "video-base" / "scripts"
    for padre in [RAIZ, *RAIZ.parents]:
        if (padre / "skills" / "video-base" / "scripts").is_dir():
            return padre / "skills" / "video-base" / "scripts"
    sys.exit("no encuentro video-base: define HERMIT_SKILLS con la carpeta de las skills")


BASE = _base()
sys.path.append(str(BASE))  # al final: acelerar.py importa este
from disco import guardar_json  # noqa: E402
from hermit import MODELOS, alineador, duracion, proceso, wav16k  # noqa: E402  antes de numpy: dice qué paquete falta

import numpy as np  # noqa: E402

sys.path.append(str(RAIZ / "scripts"))  # con -I, Python no busca al lado
from idioma import en_ingles  # noqa: E402  el video va en el idioma de src/ficha.ts

FPS = 30


def terminos() -> list[str]:
    """Los nombres que el transcriptor tiene que reconocer (terminos.txt, uno por renglón)."""
    ruta = RAIZ / "terminos.txt"
    lineas = ruta.read_text(encoding="utf8").splitlines() if ruta.exists() else []
    return [l.strip() for l in lineas if l.strip() and not l.startswith("#")]


def transcribir(v16: Path) -> list[dict]:
    """Las palabras del WAV de 16 kHz, con Whisper y el alineador cargados una vez."""
    d = proceso("transcribir.py", [str(v16)], {"modelos": str(MODELOS), **alineador(en_ingles(RAIZ)),
                                              "terminos": terminos(), "cifras_en_letra": True})
    trozos = d.get("trozos") or [d["words"]]
    return [{"w": p["text"], "s": round(p["start"], 3), "e": round(p["end"], 3)} for ws in trozos for p in ws]


def nivel_por_cuadro(wav: Path) -> list[float]:
    """El nivel de la voz cada cuadro (0 a 1), normalizado por su percentil 95."""
    sr = 48000
    pcm = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(wav), "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    datos = np.frombuffer(pcm, dtype=np.int16).astype(np.float32)
    paso = sr // FPS
    cuadros = len(datos) // paso
    rms = np.sqrt((datos[: cuadros * paso].reshape(cuadros, paso) ** 2).mean(axis=1))
    rms /= np.percentile(rms[rms > 0], 95) + 1e-9
    return [round(float(v), 3) for v in np.clip(rms, 0, 1)]


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    original = Path(sys.argv[1])
    voz = RAIZ / "public" / "voz.wav"
    voz.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(original), str(voz)], check=True)
    v16 = RAIZ / "fuentes" / "voz16k.wav"
    v16.parent.mkdir(parents=True, exist_ok=True)
    wav16k(voz, v16)
    try:
        palabras = transcribir(v16)
    finally:
        v16.unlink(missing_ok=True)
    guardar_json(RAIZ / "fuentes" / "palabras.json", palabras, salto=False)
    duracion_voz = duracion(voz)
    salida = {
        "duracion": round(duracion_voz, 3),
        "palabras": palabras,
        "boca": nivel_por_cuadro(voz),
    }
    guardar_json(RAIZ / "src" / "datos" / "voz.json", salida, indent=None, salto=False)
    (RAIZ / "fuentes" / "voz" / "voz-lenta.json").parent.mkdir(parents=True, exist_ok=True)
    guardar_json(RAIZ / "fuentes" / "voz" / "voz-lenta.json", salida, indent=None, salto=False)
    print(f"{len(palabras)} palabras, {duracion_voz:.1f} s")
    print(" ".join(p["w"] for p in palabras))


if __name__ == "__main__":
    main()
