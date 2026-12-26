"""camara.py — por dónde pasa la cámara: un solo recorrido, sin cortes, de principio a fin del video.

Cada momento da su `meta(f)`: dónde tiene que estar la cámara en cada cuadro. Al empezar un momento vuela desde donde quedó
(`plano.vuelo`), inclinándose un poco, y al llegar sigue la meta. `hornea` deja una cámara cada `PASO` cuadros, ya sin
tirones; la plantilla solo pasa de una a otra (`camaraEn` de `plantilla/src/mapa.ts`).
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa el director
import plano  # noqa: E402
from plano import Camara  # noqa: E402

PASO = 3
FPS = 30
# Cuánto se acerca una cámara que no va a ninguna parte, por segundo: un mapa quieto del todo parece una foto.
DERIVA = 0.018
MAS_LEJOS = 1.35  # segundos de vuelo por unidad de camino


def suaviza(vs: list[float], sigma: float) -> list[float]:
    n = int(sigma * 3)
    pesos = [math.exp(-0.5 * (i / sigma) ** 2) for i in range(-n, n + 1)]
    total = sum(pesos)
    ult = len(vs) - 1
    return [sum(p * vs[min(ult, max(0, i + j - n))] for j, p in enumerate(pesos)) / total for i in range(len(vs))]


def calma(k: float) -> float:
    """Sale y llega despacio."""
    k = min(1.0, max(0.0, k))
    return k * k * k * (k * (6 * k - 15) + 10)


def deriva(f0: float, f1: float):
    """Cuánto se acerca una cámara quieta, de `f0` a `f1`: acaba justo en su encuadre, así que nada se sale por el borde."""
    return lambda f: (1 + DERIVA * min(12.0, max(0.0, f - f0) / FPS)) / (1 + DERIVA * min(12.0, max(0.0, f1 - f0) / FPS))


def quieta(cam: Camara, f0: int, f1: int):
    """Una meta que no va a ninguna parte: se acerca despacio, para que ninguna imagen se quede parada."""
    k = deriva(f0, f1)
    return lambda f: (cam[0], cam[1], cam[2] * k(f), cam[3])


def por_claves(claves: list[tuple[int, Camara]], f1: int):
    """Una meta que pasa por varias cámaras, cada una en su cuadro, hasta `f1`."""
    ult, c = claves[-1]
    k_ = deriva(ult, f1)
    claves = [*claves[:-1], (ult, (c[0], c[1], c[2] * k_(ult), c[3]))]

    def en(f: float) -> Camara:
        if f <= claves[0][0]:
            return claves[0][1]
        for (fa, a), (fb, b) in zip(claves, claves[1:]):
            if f <= fb:
                k = calma((f - fa) / max(1, fb - fa))
                return a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] * (b[2] / a[2]) ** k, a[3] + (b[3] - a[3]) * k
        c = claves[-1][1]
        return c[0], c[1], c[2] * k_(f), c[3]
    return en


def cuanto_vuela(a: Camara, b: Camara, ancho: int, dura: int) -> int:
    """Los cuadros de un vuelo: más cuanto más lejos, y nunca más de la mitad del momento."""
    largo, _ = plano.vuelo(a, b, ancho)
    if largo < 0.02:
        return 0
    return min(round(dura * 0.5), max(18, min(78, round(largo * MAS_LEJOS * FPS))))


def cerca(cam: Camara, x: float) -> Camara:
    """La misma cámara, contada por la vuelta del mundo que quede junto a `x`."""
    return (cam[0] + 360 * round((x - cam[0]) / 360), *cam[1:])


def recorre(momentos: list[dict], fin: int, ancho: int) -> tuple[list[Camara], list[int]]:
    """La cámara de cada cuadro y en cuál llega a cada momento. Cada momento: `{f0, f1, meta}`."""
    cams: list[Camara] = []
    llega = []
    for k, m in enumerate(momentos):
        meta = m["meta"]
        n = 0
        if k:
            de = cams[-1]
            n = cuanto_vuela(de, cerca(meta(m["f0"]), de[0]), ancho, m["f1"] - m["f0"])
            hasta = cerca(meta(m["f0"] + n), de[0])
            # La vuelta del mundo por la que se llegó vale para el resto del momento.
            gira = hasta[0] - meta(m["f0"] + n)[0]
            largo, en = plano.vuelo(de, hasta, ancho)
            alza = 0.24 * min(1.0, largo / 1.6)
            for i in range(n):
                c = en(calma((i + 1) / n))
                # Lejos del todo no se inclina: por arriba se vería dos veces el mundo.
                cams.append((c[0], c[1], c[2], c[3] + alza * math.sin(math.pi * (i + 1) / n) ** 2 * min(1.0, max(0.0, c[2] / (ancho / 360) - 1.6))))
        else:
            gira = 0.0
        for f in range(m["f0"] + n, m["f1"]):
            c = meta(f)
            cams.append((c[0] + gira, *c[1:]))
        llega.append(m["f0"] + n)
    cams += [cams[-1]] * (fin - len(cams) + 1)
    x, y, s, t = (suaviza([(math.log(c[2]) if i == 2 else c[i]) for c in cams], 5.0) for i in range(4))
    return [(a, b, math.exp(c), max(0.0, d)) for a, b, c, d in zip(x, y, s, t)], llega


def hornea(cams: list[Camara]) -> dict:
    """Una cámara cada `PASO` cuadros, como va en edicion.json. La escala, en logaritmo: así se interpola sin tirones."""
    unas = cams[::PASO] + [cams[-1]] * 2
    return {"paso": PASO, "x": [round(c[0], 5) for c in unas], "y": [round(c[1], 5) for c in unas], "s": [round(math.log(c[2]), 6) for c in unas], "t": [round(c[3], 5) for c in unas]}
