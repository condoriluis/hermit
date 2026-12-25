"""letras.py — cuánto ocupa un texto, sin navegador ni Pillow: los anchos de cada letra de `anchos.json` de video-base.

De aquí salen las medidas de cada hueco del estilo (el del título, el de la nota…), que usan la comprobación
(`montaje.py`) y el director: lo que `--revisa` deja pasar cabe en pantalla.
"""
import json
from functools import cache
from pathlib import Path

ANCHOS = Path(__file__).resolve().parent.parent.parent / "video-base" / "assets" / "fonts" / "anchos.json"
# La letra de los titulares de cada aspecto, por su nombre en anchos.json; y el de `EM` de declaracion.py para su caja.
TITULAR = {"noche": "archivo-var", "papel": "newsreader", "vivo": "archivo"}
EM = {"archivo-var": "Archivo mixta", "newsreader": "Newsreader mixta", "archivo": "Archivo Black mixta", "inter-700": "Inter mixta"}
ARCHIVO = {"archivo-var": "Archivo-Bold.ttf", "newsreader": "Newsreader-Bold.ttf", "archivo": "ArchivoBlack-Regular.ttf",
           "inter-700": "Inter-SemiBold.ttf"}
# Los titulares van con las letras algo más juntas (`letter-spacing` de tokens.css; aquí, el menor de los suyos).
JUNTAS = {f: -0.01 for f in TITULAR.values()}
MINIMA = 0.7
# Lo más chico de la pantalla (la unidad, la nota, la fuente) no baja de su letra: en un teléfono dejaría de leerse. Lo que no
# cabe así, `--revisa` lo dice. Los mismos mínimos, en las gráficas: `CHICA` de `graficas.ts`.
FIJA = 1.0
CIFRA_MINIMA = 0.4


@cache
def tabla(fuente: str) -> tuple[dict[str, float], float]:
    d = json.loads(ANCHOS.read_text(encoding="utf-8"))
    f = d["fuentes"][fuente]
    return dict(zip(d["caracteres"], f["anchos"])), f["otro"]


def de_graficas() -> dict:
    """Los anchos de los rótulos de las gráficas (Inter), con todas las cifras al ancho de la más ancha: van tabulares."""
    anchos, otro = tabla("inter-700")
    cifra = max(anchos[c] for c in "0123456789")
    return {"otro": otro, "anchos": {**anchos, **{c: cifra for c in "0123456789"}, "−": anchos["+"]}}


def mide(texto: str, tam: float, fuente: str) -> float:
    anchos, otro = tabla(fuente)
    return (sum(anchos.get(c, otro) for c in texto) + JUNTAS.get(fuente, 0) * len(texto)) * tam


def parte(texto: str, ancho: float, tam: float, fuente: str) -> list[str]:
    fuera, va = [], ""
    for w in texto.split():
        if va and mide(f"{va} {w}", tam, fuente) > ancho:
            fuera.append(va)
            va = w
        else:
            va = f"{va} {w}".strip()
    return [*fuera, va] if va else fuera


def cabe(texto: str, ancho: float, tam: int, fuente: str, renglones: int, minima: float = MINIMA) -> tuple[int, list[str], bool]:
    """La letra más grande (hasta `tam`, desde su 70 % o su `minima`) con que el texto entra en el hueco, sus renglones y si entró."""
    t = tam
    while True:
        r = parte(texto, ancho, t, fuente)
        bien = len(r) <= renglones and all(mide(x, t, fuente) <= ancho for x in r)
        if bien or t - 2 < tam * minima:
            return t, r, bien
        t -= 2


# Los huecos: (ancho, letra, renglones). En vertical la columna es de 840 px: a la derecha van los botones de las redes.
def hueco_titulo(vertical: bool, reloj: bool) -> tuple[int, int, int]:
    return ((520, 56, 3) if reloj else (840, 68, 2)) if vertical else (500, 62, 4)


def hueco_nota(vertical: bool) -> tuple[int, int, int]:
    return (840, 36, 2) if vertical else (500, 32, 3)


def hueco_fuente(vertical: bool) -> tuple[int, int, int]:
    return (840, 36, 2) if vertical else (500, 28, 3)


def hueco_unidad(vertical: bool) -> tuple[int, int, int]:
    return (840, 36, 2) if vertical else (500, 30, 3)


def hueco_tarjeta(vertical: bool) -> tuple[int, int, int]:
    return (840, 116, 5) if vertical else (1060, 124, 4)


def hueco_sub(vertical: bool) -> tuple[int, int, int]:
    return (840, 42, 3) if vertical else (1000, 42, 2)


def hueco_cifra(vertical: bool) -> tuple[int, int, int]:
    # La cifra sola baja más que un título: «1,350,000» sigue siendo enorme (`CIFRA_MINIMA`).
    return (840, 330, 1) if vertical else (1130, 340, 1)
