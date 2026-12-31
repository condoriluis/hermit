"""Lo que un short dice de sí mismo, leído de su TypeScript con `escribir.mjs`: lo usan `declarar.py` y `plan.py`."""

import json
import subprocess
import sys
from pathlib import Path


def leer(raiz: Path, camara: bool = False) -> dict:
    """`camara`: además, recorre el video con su cámara y dice dónde no hay a quién mirar (`plan.mirada`)."""
    r = subprocess.run(["node", str(Path(__file__).resolve().parent / "escribir.mjs"), *(["--camara"] if camara else [])], cwd=raiz,
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del short: " + (r.stderr.strip()[-600:] or "sin salida"))
    return json.loads(r.stdout)
