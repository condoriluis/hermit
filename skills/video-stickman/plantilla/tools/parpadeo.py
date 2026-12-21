# Estudio Stickman · DETECTOR DE PARPADEO (11 dic 2026)
# Compara cada fotograma con el anterior y avisa de los saltos de imagen:
# un corte de plano es UN pico aislado; el parpadeo/z-fighting son picos repetidos.
# El ffmpeg de Remotion es mínimo (sin tblend): baja el vídeo a PNG 270×480 y mide con PIL.
# Uso: python tools/parpadeo.py out/video.mp4
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

video = Path(sys.argv[1] if len(sys.argv) > 1 else "out/video.mp4")
if not video.exists():
    sys.exit(f"No existe {video}. Uso: python tools/parpadeo.py out/video.mp4")

with tempfile.TemporaryDirectory(prefix="parpadeo-") as tmp:
    r = subprocess.run(
        'npx remotion ffmpeg -hide_banner -loglevel error -i "{}" -vf scale=270:480 -f image2 "{}"'.format(
            video.resolve(), (Path(tmp) / "f%05d.png").resolve()
        ),
        shell=True, capture_output=True, text=True,
    )
    frames = sorted(Path(tmp).glob("f*.png"))
    if r.returncode != 0 or len(frames) < 10:
        sys.exit(f"ffmpeg falló ({r.returncode}): {r.stderr[:300]}")

    prev = None
    diffs = []  # (segundo, diferencia media 0-255 aprox)
    for i, f in enumerate(frames):
        im = Image.open(f).convert("L").resize((135, 240))
        px = im.tobytes()
        if prev is not None:
            d = sum(abs(a - b) for a, b in zip(px, prev)) / len(px)
            diffs.append((i / 30.0, d))  # el vídeo es siempre 30 fps
        prev = px

mediana = sorted(d for _, d in diffs)[len(diffs) // 2]
umbral = max(mediana * 6, 8)
picos = sorted((x for x in diffs if x[1] > umbral), key=lambda x: -x[0])[:15]
print(f"fotogramas medidos: {len(frames)} · diferencia mediana: {mediana:.2f}")
if not picos:
    print("Sin saltos raros: el movimiento es suave y no hay parpadeo.")
else:
    print(f"PICOS (umbral {umbral:.1f}; varios seguidos en el mismo segundo = parpadeo):")
    for t, d in picos:
        rep = sum(1 for tt, dd in diffs if abs(tt - t) <= 0.5 and dd > umbral * 0.7)
        marca = "  << parpadeo probable" if rep > 2 else "  (corte de plano)"
        print(f"  {t:6.2f} s · {d:6.1f} · {rep}x{marca}")
