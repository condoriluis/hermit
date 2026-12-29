"""letras.py — las letras de este estilo y cuánto ocupa un texto en ellas (`medidas.py` de video-base).

De aquí salen las medidas de cada hueco del estilo (el del título, el de la nota…), que usan la comprobación
(`montaje.py`) y el director: lo que `--revisa` deja pasar cabe en pantalla.
"""
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
import medidas  # noqa: E402
from medidas import MINIMA, tabla  # noqa: E402

# La letra de los titulares de cada aspecto, por su nombre en anchos.json; y el de `EM` de declaracion.py para su caja.
TITULAR = {"noche": "archivo-var", "papel": "newsreader", "vivo": "archivo"}
EM = {"archivo-var": "Archivo mixta", "newsreader": "Newsreader mixta", "archivo": "Archivo Black mixta", "inter-700": "Inter mixta"}
ARCHIVO = {"archivo-var": "Archivo-Bold.ttf", "newsreader": "Newsreader-Bold.ttf", "archivo": "ArchivoBlack-Regular.ttf",
           "inter-700": "Inter-SemiBold.ttf"}
# Los titulares van con las letras algo más juntas (`letter-spacing` de tokens.css; aquí, el menor de los suyos).
JUNTAS = {f: -0.01 for f in TITULAR.values()}
# Lo más chico de la pantalla (la unidad, la nota, la fuente) no baja de su letra: en un teléfono dejaría de leerse. Lo que no
# cabe así, `--revisa` lo dice. Los mismos mínimos, en las gráficas: `CHICA` de `graficas.ts`.
FIJA = 1.0
CIFRA_MINIMA = 0.4


def de_graficas() -> dict:
    """Los anchos de los rótulos de las gráficas (Inter), con todas las cifras al ancho de la más ancha: van tabulares."""
    anchos, otro = tabla("inter-700")
    cifra = max(anchos[c] for c in "0123456789")
    return {"otro": otro, "anchos": {**anchos, **{c: cifra for c in "0123456789"}, "−": anchos["+"]}}


def cabe(texto: str, ancho: float, tam: int, fuente: str, renglones: int, minima: float = MINIMA) -> tuple[int, list[str], bool]:
    """`medidas.cabe`, con los titulares como los dibuja este estilo."""
    return medidas.cabe(texto, ancho, tam, fuente, renglones, minima, JUNTAS.get(fuente, 0))


# Los huecos: (ancho, letra, renglones). En vertical la columna es de 840 px: a la derecha van los botones de las redes.
def hueco_titulo(vertical: bool, reloj: bool) -> tuple[int, int, int]:
    return ((520, 56, 3) if reloj else (840, 80, 2)) if vertical else (500, 76, 4)


def minima_titulo(vertical: bool, reloj: bool) -> float:
    """Hasta dónde baja la letra de un título: a unos 44–48 px, para que quepan los mismos títulos largos de siempre."""
    return (MINIMA if reloj else 0.6) if vertical else 0.57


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
