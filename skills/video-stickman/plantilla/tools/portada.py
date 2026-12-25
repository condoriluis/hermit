# Portada provisional del vídeo (sin cuenta de ChatGPT): cuadro del vídeo + título.
# Uso: python tools/portada.py <video.mp4> <titulo> [--t N]
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

video, titulo = sys.argv[1], sys.argv[2]
t = float(sys.argv[sys.argv.index("--t") + 1]) if "--t" in sys.argv else 11.0

# 1 · cuadro del vídeo a 1080×1920
with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
    out = tmp.name
subprocess.run(
    f'npx remotion ffmpeg -hide_banner -loglevel error -ss {t} -i "{Path(video).resolve()}" -frames:v 1 -vf scale=1080:1920 -y "{out}"',
    shell=True, check=True,
)
bg = Image.open(out).convert("RGB")
Path(out).unlink(missing_ok=True)

# 2 · banda oscura tras el título (zona segura: 300–1350 px de alto)
banda = Image.new("RGBA", bg.size, (0, 0, 0, 0))
db = ImageDraw.Draw(banda)
for y in range(1920):
    # triángulo: 0 en los bordes, ~110 en el centro (y≈700)
    a = int(110 * max(0.0, 1.0 - abs(y - 700) / 620))
    db.line([(0, y), (1080, y)], fill=(0, 0, 0, a))
bg = Image.alpha_composite(bg.convert("RGBA"), banda).convert("RGB")

# 3 · título enorme, lima con contorno negro
# Arimo mide lo mismo que Arial y viene con la plantilla: la portada sale igual en Windows, Mac y Linux.
fuente = ImageFont.truetype(str(Path(__file__).resolve().parent.parent / "public" / "fonts" / "Arimo-Bold.ttf"), 140)
lineas = [titulo.upper()]
if len(titulo) > 26:
    corte = titulo.rfind(" ", 0, len(titulo) // 2 + 8)
    lineas = [titulo[: corte + 1].strip().upper(), titulo[corte + 1 :].strip().upper()]
d = ImageDraw.Draw(bg)
y = 560
for ln in lineas:
    bb = d.textbbox((0, 0), ln, font=fuente, stroke_width=14)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((1080 - w) / 2, y), ln, font=fuente, fill=(190, 255, 60), stroke_width=14, stroke_fill=(0, 0, 0))
    y += h + 16

bg.save("portada.png")
print("portada.png lista")
