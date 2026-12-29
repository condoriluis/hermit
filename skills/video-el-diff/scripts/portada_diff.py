"""
El fondo de la portada de El Diff cuando no se genera con IA (PORTADA.md de video-base): una imagen limpia del episodio,
nunca un cuadro suyo. Un cuadro ya trae el gancho, el sello, la cita y el subtítulo, y el título de la portada caía encima:
cuatro textos a la vez.

De mejor a peor: la persona recortada de la noticia, un clip o una foto a cuadro completo, un logo o el dibujo de una
tarjeta. Sin nada de eso, el fondo del noticiero solo. Lo recortado va abajo, grande, sobre el casi negro del estilo con
su acento naranja, y el título arriba.
"""

import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ANCHO, ALTO = 1080, 1920
# El fondo y el rojo de plantilla/src/estilo.ts, y el naranja del relleno «sol», más claro: la página de la portada
# oscurece las orillas, y el otro salía marrón.
FONDO, NARANJA, ROJO = (13, 13, 16), (255, 154, 36), (255, 59, 48)
CREMA = (244, 234, 210)
# Lo recortado empieza donde acaba el título más alto que cabe (portada_html.mjs: poco más de media zona desde los 300 px).
TECHO = 900


def _archivos(v) -> list[str]:
    """Las imágenes que nombra una escena, por hondo que estén (los lados de un duelo, los nodos de un diagrama)."""
    if isinstance(v, dict):
        return ([v["img"]] if isinstance(v.get("img"), str) else []) + [x for c in v.values() for x in _archivos(c)]
    return [x for c in v for x in _archivos(c)] if isinstance(v, list) else []


def elegir(beats: list[dict], public: Path) -> tuple[str, str, float]:
    """(qué es, su archivo en public/, el segundo si es un clip) del fondo: "recorte", "lleno" o "nada"."""
    escenas = [b["v"] for b in beats]
    hay = lambda f: isinstance(f, str) and (public / f).is_file()  # noqa: E731
    imagenes = [f for v in escenas for f in _archivos(v) if hay(f)]
    if persona := next((f for f in imagenes if f.startswith("recortes/")), None):
        return "recorte", persona, 0
    for v in escenas:
        if hay(v.get("clip")):
            return "lleno", v["clip"], float(v.get("desde") or 0) + 0.5
        if v.get("encuadre") == "cubre" and hay(v.get("img")):
            return "lleno", v["img"], 0
    for carpeta in ("logos/", "emoji/"):
        if suya := next((f for f in imagenes if f.startswith(carpeta)), None):
            return "recorte", suya, 0
    return "nada", "", 0


def _base() -> Image.Image:
    """El casi negro del estilo con una franja en diagonal, naranja a rojo, y su resplandor."""
    franja = Image.new("L", (ANCHO, ALTO), 0)
    ImageDraw.Draw(franja).polygon([(0, 1370), (ANCHO, 1110), (ANCHO, 1640), (0, 1900)], fill=255)
    tinte = Image.new("RGB", (2, 1))
    tinte.putpixel((0, 0), ROJO)
    tinte.putpixel((1, 0), NARANJA)
    tinte = tinte.resize((ANCHO, ALTO), Image.Resampling.BILINEAR)
    lienzo = Image.new("RGB", (ANCHO, ALTO), FONDO)
    lienzo.paste(tinte, (0, 0), franja.filter(ImageFilter.GaussianBlur(160)).point(lambda x: x * 0.45))
    lienzo.paste(tinte, (0, 0), franja)
    return lienzo


def _pegar(lienzo: Image.Image, archivo: Path) -> None:
    """Lo recortado, tan grande como cabe bajo el título: una persona, desde el borde de abajo; un logo, en la franja."""
    im = Image.open(archivo).convert("RGBA")
    im = im.crop(im.getchannel("A").point(lambda x: 255 * (x > 12)).getbbox() or (0, 0, *im.size))
    persona = archivo.parent.name == "recortes"
    ancho, alto = (ANCHO * 0.94, ALTO - TECHO) if persona else (ANCHO * 0.62, 640)
    k = min(ancho / im.width, alto / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.Resampling.LANCZOS)
    x, y = (ANCHO - im.width) // 2, ALTO - im.height if persona else 1505 - im.height // 2
    # El filo claro de los recortes del estilo y su sombra, para que se despegue de la franja.
    alfa = Image.new("L", (ANCHO, ALTO), 0)
    alfa.paste(im.getchannel("A"), (x, y))
    lienzo.paste((0, 0, 0), (0, 18), alfa.filter(ImageFilter.GaussianBlur(28)).point(lambda a: a * 0.75))
    lienzo.paste(CREMA, (0, 0), alfa.filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.GaussianBlur(1)))
    lienzo.paste(im, (x, y), im)


def fondo(beats: list[dict], public: Path, salida: Path) -> bool:
    """Deja en `salida` el fondo de la portada. Devuelve si el título va arriba (hay algo recortado debajo)."""
    que, archivo, t = elegir(beats, public)
    if que == "lleno":
        r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *(["-ss", f"{t:.2f}"] if t else []), "-i", str(public / archivo),
                            "-frames:v", "1", "-vf", f"scale={ANCHO}:{ALTO}:force_original_aspect_ratio=increase,crop={ANCHO}:{ALTO}",
                            "-update", "1", str(salida)], capture_output=True)
        if not r.returncode and salida.exists():
            return False
    lienzo = _base()
    if que == "recorte":
        _pegar(lienzo, public / archivo)
    lienzo.save(salida)
    return que == "recorte"
