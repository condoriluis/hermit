"""
Estampa una marca de agua en las imágenes de una tanda de la skill `imagenes`:

    python -I -B -X utf8 <skill>/scripts/marca.py --en <carpeta> --nombre "LUCHO BOLIVIANO"

La marca no se le pide al generador: se añade aquí, después de convertir la tanda, una sola vez. Es un wordmark en
mayúsculas, con tipografía limpia, letras espaciadas, blanco al 62 %, sombra suave y abajo al centro. Si la carpeta
tiene `lista.json`, marca solo las imágenes declaradas; si no, todas las `*.png` de la raíz.
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import hermit  # noqa: E402,F401 — dice qué paquete falta
from PIL import Image, ImageDraw, ImageFilter, ImageFont  # noqa: E402

FUENTES = [
    r"C:\Windows\Fonts\seguisb.ttf",
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Avenir Next.ttc",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]


def fuente(tamano: int) -> ImageFont.ImageFont:
    for ruta in FUENTES:
        if Path(ruta).exists():
            try:
                return ImageFont.truetype(ruta, tamano)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=tamano)
    except TypeError:
        return ImageFont.load_default()


def medidas(texto: str, tamano: int, tracking: int, medidor: ImageDraw.ImageDraw) -> tuple[list[float], float]:
    font = fuente(tamano)
    anchos = [medidor.textlength(c, font=font) for c in texto]
    return anchos, sum(anchos) + tracking * (len(texto) - 1)


def marcar(im: Image.Image, nombre: str) -> Image.Image:
    w, h = im.size
    texto = " ".join(nombre.split()).upper()
    if not texto:
        raise ValueError("El nombre de la marca no puede estar vacío.")

    medidor = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    tamano = max(14, round(w * 0.027))
    tracking = round(tamano * 0.30)
    anchos, total = medidas(texto, tamano, tracking, medidor)

    while total > w * 0.82 and tamano > 12:
        tamano -= 1
        tracking = round(tamano * 0.30)
        anchos, total = medidas(texto, tamano, tracking, medidor)

    font = fuente(tamano)
    x0 = (w - total) / 2
    base = h - round(h * 0.020)

    sombra = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sombra)
    x = x0
    for c, ancho in zip(texto, anchos):
        sd.text((x, base + 1), c, font=font, fill=(0, 0, 0, 95), anchor="ls")
        x += ancho + tracking
    sombra = sombra.filter(ImageFilter.GaussianBlur(max(2, round(tamano * 0.20))))

    letras = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ld = ImageDraw.Draw(letras)
    x = x0
    for c, ancho in zip(texto, anchos):
        ld.text((x, base), c, font=font, fill=(255, 255, 255, 158), anchor="ls")
        x += ancho + tracking

    out = Image.alpha_composite(im.convert("RGBA"), sombra)
    out = Image.alpha_composite(out, letras)
    print(f"  {texto}: {total:.0f}px de ancho, {tamano}px, tracking {tracking}px")
    return out.convert("RGB")


def archivos_de(carpeta: Path) -> list[Path]:
    lista = carpeta / "lista.json"
    if lista.exists():
        datos = json.loads(lista.read_text(encoding="utf-8-sig"))
        return [carpeta / str(i["archivo"]) for i in datos.get("imagenes", []) if i.get("archivo")]
    return sorted(p for p in carpeta.glob("*.png") if not p.name.startswith("_"))


def main() -> None:
    ap = argparse.ArgumentParser(description="Estampa el wordmark de la marca de agua en una tanda.")
    ap.add_argument("--en", default="", help="carpeta de la tanda (por defecto, la actual)")
    ap.add_argument("--nombre", required=True, help="nombre de la marca, p. ej. «Lucho Boliviano»")
    args = ap.parse_args()

    carpeta = Path(args.en).resolve() if args.en else Path.cwd()
    if not carpeta.is_dir():
        sys.exit(f"✗ no existe la carpeta {carpeta}")

    rutas = archivos_de(carpeta)
    if not rutas:
        sys.exit("✗ no hay imágenes PNG que marcar en la carpeta")

    for ruta in rutas:
        if not ruta.exists():
            print(f"✗ falta {ruta.name}")
            continue
        print(ruta.name)
        marcar(Image.open(ruta), args.nombre).save(ruta, format="PNG", optimize=True)

    print(f"✓ marca estampada en {len(rutas)} {'imagen' if len(rutas) == 1 else 'imágenes'}")


if __name__ == "__main__":
    main()
