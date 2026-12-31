"""medidas.py — cuánto ocupa un texto y qué forma tiene una imagen (`proporcion`), sin navegador ni Pillow. Los anchos de cada letra
salen de `../assets/fonts/anchos.json` (los escribe `anchos_fuentes.py`; ahí están los nombres de las letras).

    tam, renglones, entra = cabe("La ciudad que dejó la bici", 840, 68, "archivo", 2)

`juntas`: el `letter-spacing` con que se dibuja, en em (`-0.01`).
"""
import json
import subprocess
from functools import cache
from pathlib import Path

ANCHOS = Path(__file__).resolve().parent.parent / "assets" / "fonts" / "anchos.json"
# Hasta cuánto baja la letra para que el texto entre, si no se dice otra cosa.
MINIMA = 0.7


@cache
def tabla(fuente: str) -> tuple[dict[str, float], float]:
    d = json.loads(ANCHOS.read_text(encoding="utf-8"))
    f = d["fuentes"][fuente]
    return dict(zip(d["caracteres"], f["anchos"])), f["otro"]


def mide(texto: str, tam: float, fuente: str, juntas: float = 0) -> float:
    anchos, otro = tabla(fuente)
    return (sum(anchos.get(c, otro) for c in texto) + juntas * len(texto)) * tam


def parte(texto: str, ancho: float, tam: float, fuente: str, juntas: float = 0) -> list[str]:
    fuera, va = [], ""
    for w in texto.split():
        if va and mide(f"{va} {w}", tam, fuente, juntas) > ancho:
            fuera.append(va)
            va = w
        else:
            va = f"{va} {w}".strip()
    return [*fuera, va] if va else fuera


def cabe(texto: str, ancho: float, tam: int, fuente: str, renglones: int, minima: float = MINIMA,
         juntas: float = 0) -> tuple[int, list[str], bool]:
    """La letra más grande (hasta `tam`, desde su 70 % o su `minima`) con que el texto entra en el hueco, sus renglones y si entró."""
    t = tam
    while True:
        r = parte(texto, ancho, t, fuente, juntas)
        bien = len(r) <= renglones and all(mide(x, t, fuente, juntas) <= ancho for x in r)
        if bien or t - 2 < tam * minima:
            return t, r, bien
        t -= 2


def llena(texto: str, ancho: float, alto: int, tope: int, fuente: str, renglones: int) -> tuple[int, list[str]]:
    """La letra más grande (hasta `tope`) con que un título llena una caja, en los renglones que mejor le vengan."""
    van = [x for n in range(1, renglones + 1) if (x := cabe(texto, ancho, min(tope, alto // n), fuente, n, 0.35))[2]]
    return (max(van, key=lambda x: x[0]) if van else cabe(texto, ancho, alto // 5, fuente, 5, 0.4))[:2]


def proporcion(imagen: Path) -> float | None:
    """Ancho entre alto de una imagen, con FFprobe; `None` si no está o no se puede leer."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", str(imagen)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    pistas = json.loads(r.stdout or "{}").get("streams")
    return pistas[0]["width"] / pistas[0]["height"] if pistas and pistas[0].get("height") else None
