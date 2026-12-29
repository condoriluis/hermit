"""
La portada del documental cuando no se genera con IA (PORTADA.md de video-base): el título del video, en la letra de su
lugar, sobre un cuadro de la grabación en la frase estrella. El cuadro sale de la cámara y no del video terminado: ahí
llevaba encima la palabra roja, a medias detrás de la cabeza, y el subtítulo de ese momento.

En vertical el título va arriba y quien habla, recortado, debajo de él: donde estaba, el título le caía en la boca. Sin
recorte, la grabación sube y el título va sobre el pecho. En horizontal el título va a la izquierda (`zonaDe` de
portada_html.mjs), así que la grabación se acerca y se corre hasta dejar a quien habla a la derecha.
"""

import re
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parents[2] / "video-base"
sys.path.append(str(BASE / "scripts"))
from momentos import titulo_portada  # noqa: E402

ROJO = "#F2030A"
CREMA = "#fff7e6"
# Dónde queda la cabeza en la miniatura horizontal (de 0 a 1), y cuánto se acerca la grabación, como mucho.
DERECHA, TOPE = 0.73, 1.7
# En vertical, dónde empieza la cabeza (de 0 a 1 del alto): debajo del título más alto que cabe.
BAJO_EL_TITULO = 0.47


def _texto(v) -> str:
    return str(v.get("texto") or "") if isinstance(v, dict) else str(v or "")


def titulo_de(m: dict) -> str:
    """`portada_titulo` (de 2 a 5 palabras) o el `titulo` del video. Sin ninguno, la palabra roja o la primera grande."""
    estrella = next((_texto(x[k]) for k in ("mega", "grande") for x in m["momentos"] if x.get(k)), "")
    return titulo_portada(m.get("portada_titulo")) or titulo_portada(m.get("titulo")) or titulo_portada(estrella)


def resalta(m: dict, titulo: str) -> str:
    """La palabra del título que va en rojo: la que el video ya enseña enorme o, si no está, la última que diga algo."""
    llana = lambda w: re.sub(r"\W", "", w).lower()  # noqa: E731
    palabras = titulo.split()
    if len(palabras) < 2:
        return ""
    enormes = {llana(w) for x in m["momentos"] for k in ("mega", "grande") for w in _texto(x.get(k)).split() if len(llana(w)) > 3}
    suya = next((w for w in palabras if llana(w) in enormes), None) or next((w for w in reversed(palabras) if len(llana(w)) > 3), "")
    # Se busca por su primera aparición (portada_html.mjs): si está dentro de otra palabra de antes, mejor ninguna.
    return suya if suya and titulo.index(suya) == sum(len(w) + 1 for w in palabras[:palabras.index(suya)]) else ""


def encuadre(cabeza: float, vertical: bool) -> tuple[float, float]:
    """(cuánto se acerca la grabación, desde qué parte de su ancho se ve) con la cabeza en `cabeza` (de 0 a 1 del ancho)."""
    if vertical:
        return 1.0, 0.0
    # Lo justo para que, con la cabeza en su sitio, la grabación siga llenando el cuadro por los dos lados.
    z = min(TOPE, max(1.0, DERECHA / max(cabeza, 0.05), (1 - DERECHA) / max(1 - cabeza, 0.05)))
    return z, min(1 - 1 / z, max(0.0, cabeza - DERECHA / z))


def cabeza_en(recorte: Path) -> tuple[float, float]:
    """Dónde está la cabeza en el recorte de quien habla: en qué parte del ancho y a qué altura empieza."""
    import numpy as np

    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-c:v", "libvpx-vp9", "-i", str(recorte), "-frames:v", "1", "-vf",
                        "alphaextract,scale=96:96", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True)
    if len(r.stdout) != 96 * 96:
        return 0.5, 0.0
    hay = np.frombuffer(r.stdout, np.uint8).reshape(96, 96) > 128
    filas = np.flatnonzero(hay.sum(1) >= 4)
    if not len(filas):
        return 0.5, 0.0
    # La cabeza es lo de arriba: un sexto del alto de lo que se ve de la persona.
    arriba = hay[filas[0]:filas[0] + max(6, (96 - filas[0]) // 5)]
    return float(np.flatnonzero(arriba.any(0)).mean() / 96), float(filas[0] / 96)


def color(filtro: str) -> str:
    """El tono de la cámara de su lugar (`camara` de miradas.py, CSS) como filtro de FFmpeg."""
    v = {k: float(x) for k, x in re.findall(r"(\w+)\(([\d.]+)\)", filtro)}
    contraste, brillo, viveza = v.get("contrast", 1.0), v.get("brightness", 1.0), 0.0 if "grayscale" in v else v.get("saturate", 1.0)
    return f"eq=contrast={contraste}:brightness={(brillo - 1) / 2:.3f}:saturation={viveza}"


def _ffmpeg(*args: str, salida: Path) -> bool:
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *args, "-frames:v", "1", "-update", "1", str(salida)], capture_output=True)
    return not r.returncode and salida.exists()


def cuadro(camara: Path, t: float, salida: Path, vertical: bool, recorte: Path | None = None, filtro: str = "") -> bool:
    """El fondo de la portada: la grabación en `t`, encuadrada para el título y con el tono del video."""
    w, h = (1080, 1920) if vertical else (1280, 720)
    tono = "," + color(filtro) if filtro else ""
    llena = f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}"
    desde = ("-ss", f"{max(0.0, t):.3f}", "-i", str(camara))
    x, y = cabeza_en(recorte) if recorte else (0.5, 0.0)
    if vertical and recorte:
        baja = max(0, round((BAJO_EL_TITULO - y) * h))
        # Detrás, la misma grabación muy desenfocada: el lugar se reconoce y no se ve a la persona dos veces.
        return _ffmpeg(*desde, "-c:v", "libvpx-vp9", "-i", str(recorte), "-filter_complex",
                       f"[0:v]{llena},gblur=sigma=70:steps=3,eq=brightness=-0.06{tono}[f];[1:v]{llena}{tono.replace('eq=', 'format=yuva444p,eq=')}[p];"
                       f"[f][p]overlay=0:{baja}", salida=salida)
    if vertical:  # la cara, por encima del título; lo que falta abajo se funde a negro
        k = f"clip(({h - 200}-Y)/440,0,1)"
        funde = f"format=yuv444p,geq=lum='16+(lum(X,Y)-16)*{k}':cb='128+(cb(X,Y)-128)*{k}':cr='128+(cr(X,Y)-128)*{k}'"
        return _ffmpeg(*desde, "-vf", f"{llena}{tono},crop={w}:{h - 200}:0:200,pad={w}:{h}:0:0:black,{funde}", salida=salida)
    z, desde_x = encuadre(x, vertical)
    # Al acercarse, lo que sobra se quita de abajo: la cabeza no se corta.
    return _ffmpeg(*desde, "-vf", f"scale={round(w * z / 2) * 2}:{round(h * z / 2) * 2}:force_original_aspect_ratio=increase:flags=lanczos,"
                   f"crop={w}:{h}:{round(desde_x * w * z)}:0{tono}", salida=salida)


def hacer(raiz: Path, m: dict, p: dict, lugar: dict | None, vertical: bool) -> bool:
    """`portada.png` y su `portada.json`. `p`, el plan del director; `lugar`, lo de su mirada (`miradas.DE`), si tiene."""
    titulo, camara = titulo_de(m), raiz / "public" / "assets" / "media" / "cam_raw.mp4"
    if not titulo or not camara.exists():
        return False
    x = next((x for x in p["momentos"] if x.get("mega")), None) or next((x for x in p["momentos"] if x.get("ve") == "cara"), None)
    t = (x["t0"] + x["t1"]) / 2 if x else min(1.0, p["fin"] / 2)
    recorte = next((raiz / "public" / x["recorte_archivo"] for x in p["momentos"] if x.get("recorte_archivo")), None)
    fondo, salida = raiz / "portada" / "fondo.jpg", raiz / "portada.png"
    fondo.parent.mkdir(exist_ok=True)
    try:
        if not cuadro(camara, t, fondo, vertical, recorte, lugar["camara"] if lugar else ""):
            return False
        rojas, fuente = resalta(m, titulo), (lugar["grande"][1] or "BodoniModa-Bold.ttf") if lugar else "Inter-Black.ttf"
        r = subprocess.run(["node", str(BASE / "scripts" / "portada_sin_ia.mjs"), str(fondo), str(salida), f"--titulo={titulo}",
                            "--fuente", str(BASE / "assets" / "fonts" / fuente), f"--color={ROJO if rojas else CREMA}",
                            *([f"--resaltar={rojas}"] if rojas else []), *([f"--posicion={0 if recorte else 1}"] if vertical else ["--horizontal"])],
                           cwd=raiz, capture_output=True)
        return not r.returncode and salida.exists()
    finally:
        fondo.unlink(missing_ok=True)
