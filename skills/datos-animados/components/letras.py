"""letras.py — las letras de este estilo y cuánto ocupa un texto en ellas (`medidas.py` de video-base).

De aquí salen las medidas de cada hueco del estilo (el del título, el de la nota…), que usan la comprobación
(`montaje.py`) y el director: lo que `--revisa` deja pasar cabe en pantalla.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
import medidas  # noqa: E402
from medidas import MINIMA, tabla  # noqa: E402

# La letra de los titulares de cada aspecto, por su nombre en anchos.json; y el de `EM` de declaracion.py para su caja.
TITULAR = {"noche": "archivo-var", "papel": "newsreader", "vivo": "archivo", "mundo": "archivo"}
EM = {"archivo-var": "Archivo mixta", "newsreader": "Newsreader mixta", "archivo": "Archivo Black mixta", "inter-700": "Inter mixta"}
ARCHIVO = {"archivo-var": "Archivo-Bold.ttf", "newsreader": "Newsreader-Bold.ttf", "archivo": "ArchivoBlack-Regular.ttf",
           "inter-700": "Inter-SemiBold.ttf"}
# Los titulares van con las letras algo más juntas (`letter-spacing` de tokens.css; aquí, el menor de los suyos).
JUNTAS = {f: -0.01 for f in TITULAR.values()}
# Las parejas que Archivo Black separa (su `kern`, en em): `anchos.json` mide letra por letra y no las ve.
ABRE = {"archivo": {**{f"r{c}": x for x, cs in ((0.017, "aceo"), (0.025, "dgqs"), (0.034, "kluü"), (0.042, "jpr:"), (0.05, "mnt"), (0.059, "vy"))
                       for c in cs}, "eg": 0.025, "ff": 0.025, "f?": 0.083, "f!": 0.083, "gr": 0.018, "gy": 0.017, "ly": 0.017, "ky": 0.017, "oz": 0.017,
                    "ag": 0.016, **dict.fromkeys(("ab", "ap", "bb", "dd", "dw", "gg", "gl", "fk"), 0.01), "Th": 0.027, "Tl": 0.019, "Vi": 0.016,
                    "Ap": 0.017, "AW": 0.008, "Fl": 0.008, "QA": 0.017}}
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


def justo(texto: str, hueco: tuple[int, int, int], fuente: str) -> int:
    """Lo más angosto que puede ser un texto con los mismos renglones que en su hueco, con algo de aire."""
    ancho, tam, _ = hueco
    parte = lambda w: medidas.parte(texto, w, tam, fuente, JUNTAS.get(fuente, 0))
    n = len(parte(ancho))
    w = next((w for w in range(ancho, 0, -10) if len(parte(w - 10)) > n or any(medidas.mide(r, tam, fuente) > w - 10 for r in parte(w - 10))), ancho)
    return min(ancho, w + 10)


def firme(texto: str, hueco: tuple[int, int, int], fuente: str, minima: float) -> int:
    """El ancho con el que el navegador parte un título en los renglones que aquí se midieron, aunque mida unos píxeles más o
    menos: lejos de donde entraría uno de menos, y con aire para que no le salga uno de más."""
    tam, lineas, _ = cabe(texto, hueco[0], hueco[1], fuente, hueco[2], minima)
    ancho = hueco[0]
    junta = JUNTAS.get(fuente, 0)
    menor = next((w for w in range(ancho, 0, -2) if len(medidas.parte(texto, w - 2, tam, fuente, junta)) > len(lineas)), ancho)
    return max(menor + 12, (menor + ancho) // 2)


def holgado(texto: str, hueco: tuple[int, int, int], fuente: str, minima: float) -> int:
    """El ancho del hueco, con los píxeles de más que pide un renglón que lo llena si la letra abre alguna de sus parejas: sin
    ellos, el navegador baja una palabra y el título pisa lo de debajo. Si todo cabe, el hueco de siempre."""
    tam, lineas, _ = cabe(texto, hueco[0], hueco[1], fuente, hueco[2], minima)
    abre = lambda r: sum(ABRE.get(fuente, {}).get(r[i:i + 2], 0) for i in range(len(r)))
    return max(hueco[0], *(math.ceil(medidas.mide(r, tam, fuente, JUNTAS.get(fuente, 0)) + abre(r) * tam) + 1 for r in lineas if abre(r)), 0)


# Los huecos: (ancho, letra, renglones). En vertical la columna es de 840 px: a la derecha van los botones de las redes.
def hueco_titulo(vertical: bool, reloj: bool, mundo: bool = False) -> tuple[int, int, int]:
    """En el mundo va en renglones con fondo, más grande; el ancho deja sitio a las orillas de ese fondo."""
    if mundo and not reloj:
        return (790, 104, 3) if vertical else (470, 78, 4)
    return ((520, 60, 3) if reloj else (840, 80, 2)) if vertical else (500, 76, 4)


def hueco_paisaje(vertical: bool) -> tuple[int, int, int]:
    """El título sobre un paisaje (aspecto mundo): no hay nada más que leer."""
    return (780, 132, 3) if vertical else (840, 120, 3)


def minima_titulo(vertical: bool, reloj: bool) -> float:
    """Hasta dónde baja la letra de un título: a unos 44–48 px, para que quepan los mismos títulos largos de siempre."""
    return (0.65 if reloj else 0.6) if vertical else 0.57


def hueco_nota(vertical: bool) -> tuple[int, int, int]:
    return (840, 36, 2) if vertical else (500, 32, 3)


def hueco_fuente(vertical: bool) -> tuple[int, int, int]:
    return (840, 36, 2) if vertical else (500, 28, 3)


def hueco_unidad(vertical: bool, mundo: bool = False) -> tuple[int, int, int]:
    if mundo and vertical:
        return 840, 38, 1
    return (840, 36, 2) if vertical else (500, 30, 3)


# En el mundo, lo que mide un renglón con su fondo, y lo que asoma ese fondo a cada lado (`.da-r` de tokens.css), en em.
RENGLON = 1.17
ORILLA = 0.16


def hueco_fuente_mundo(vertical: bool) -> tuple[int, int, int]:
    """La fuente, chica y en la orilla de arriba: abajo se encimaba con los subtítulos."""
    return (840, 26, 2) if vertical else (500, 24, 3)


def hueco_tarjeta(vertical: bool) -> tuple[int, int, int]:
    return (840, 116, 5) if vertical else (1060, 124, 4)


def hueco_apertura(texto: str, vertical: bool) -> tuple[int, int, int]:
    """Una tarjeta sobre el lugar: hasta tres renglones enormes; lo más largo, como en los demás aspectos."""
    # En dos renglones, si queda grande: lo que enseña la tarjeta va entero debajo y más crecido.
    if vertical and cabe(texto, 800, 150, "archivo", 2, 0.72)[2]:
        return 800, 150, 2
    grande = (770, 150, 3) if vertical else (990, 168, 3)
    return grande if cabe(texto, *grande[:2], "archivo", 3)[2] else hueco_tarjeta(vertical)


def hueco_sub(vertical: bool) -> tuple[int, int, int]:
    return (840, 42, 3) if vertical else (1000, 42, 2)


def hueco_cifra(vertical: bool) -> tuple[int, int, int]:
    # La cifra sola baja más que un título: «1,350,000» sigue siendo enorme (`CIFRA_MINIMA`).
    return (840, 330, 1) if vertical else (1130, 340, 1)
