"""Una voz de mentira para los proyectos de prueba: un tono que sube y baja con cada palabra, y su transcripción inventada.

    python -B voz_de_prueba.py <proyecto>        # deja fuentes/voz/voz.wav y revision/transcripcion.json

No usa ningún servicio: sirve para ver el video entero, con su música y sus efectos, sin pedir una voz.
"""

import json
import os
import re
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
proyecto = Path(sys.argv[1]).resolve()
texto = re.sub(r"^#.*$", "", (proyecto / "guion.md").read_text(encoding="utf-8"), flags=re.M)
frases = [f.strip() for f in re.findall(r"[^.!?…]+[.!?…]+", " ".join(texto.split()))]
t, segmentos, audio = 0.12, [], []
for i, f in enumerate(frases):
    ini = t
    for j, p in enumerate(f.split()):
        d = 0.10 + 0.048 * len(re.sub(r"\W", "", p))
        x = np.arange(int(d * 0.86 * SR)) / SR
        hz = 175 + 22 * np.sin(j * 1.7 + i) - 14 * j / max(1, len(f.split()))
        s = sum(np.sin(2 * np.pi * hz * k * x) / k**1.4 for k in range(1, 12)) * np.sin(np.pi * x / x[-1]) ** 0.5
        audio.append((t, s * 0.25))
        t += d + (0.16 if p[-1] in ",;:" else 0.0)
    segmentos.append({"start": round(ini, 3), "end": round(t, 3), "text": f})
    t += 0.30
y = np.zeros(int((t + 0.1) * SR))
for t0, s in audio:
    k = int(t0 * SR)
    y[k : k + len(s)] += s
for d in ("fuentes/voz", "revision"):
    (proyecto / d).mkdir(parents=True, exist_ok=True)
with wave.open(str(proyecto / "fuentes/voz/voz.wav"), "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((y / np.abs(y).max() * 0.7 * 32767).astype("<i2").tobytes())
cache = proyecto / "revision" / "transcripcion.json"
cache.write_text(json.dumps(segmentos, ensure_ascii=False), encoding="utf-8", newline="\n")
os.utime(cache)
print(f"{t:.1f} s, {len(' '.join(frases).split())} palabras")
