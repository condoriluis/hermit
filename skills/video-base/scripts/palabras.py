"""
Las palabras de un video, cada una con su tiempo, para sus subtítulos en la Entrega (`server/subtitulos.ts`): sin
agente ni IA de pago, con el transcriptor local de Hermit (Whisper con NVIDIA, Parakeet sin ella) y el mismo alineador
que las voces de los videos. Lo demás (los renglones, el .srt y grabarlos en el video) lo hace el servidor.

    python palabras.py <video> <palabras.json> [--idioma en]

`--idioma en`: el video está en inglés (`idioma` de su hilo); sin él, en español.

Escribe `[{"text", "start", "end"}, ...]`, en segundos. Lo que va diciendo («Transcribiendo: 40 % (faltan 12 s).») sale
por la salida, y el servidor lo enseña tal cual.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from disco import guardar_json  # noqa: E402
from hermit import MODELOS, alineador, proceso, wav16k  # noqa: E402


def main(video: Path, salida: Path, ingles: bool = False) -> None:
    # Junto a la salida y no en %TEMP%: en la carpeta de los subtítulos del video.
    voz = salida.with_name("voz.16k.wav")
    try:
        try:
            wav16k(video, voz)
        except Exception:
            raise SystemExit("No pude sacar el sonido del video: ¿tiene audio?")
        palabras = proceso("transcribir.py", [str(voz)], {"modelos": str(MODELOS), **alineador(ingles)})["words"]
    finally:
        voz.unlink(missing_ok=True)
    guardar_json(salida, palabras, indent=None, salto=False)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:] == ["--idioma", "en"])
