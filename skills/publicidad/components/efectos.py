"""efectos.py — los sonidos de lo que se mueve en el anuncio, hechos aquí mismo (ruido, senos y filtros): no son de nadie.

    archivo("latigo", 2, carpeta) → un .wav, el de la vuelta 2

El mismo efecto no suena dos veces igual: cada uno tiene tres vueltas, con otro tono y otro soplo. Los de `sfx/` de la skill se
piden igual, por su nombre.
"""
import sys
import wave
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa rodar.py
from filtros import SR, pasa  # noqa: E402

SFX = Path(__file__).resolve().parent.parent / "sfx"
VUELTAS = 3


def _t(dura):
    return np.arange(int(dura * SR)) / SR


def _ruido(t, s):
    return np.random.default_rng(s).standard_normal((len(t), 2))


def _banda(x, a, b):
    return pasa(x, "band", [a, b])


def _barrido(t, s, de, a, ancho=1.6):
    """Ruido cuyo tono viaja de `de` a `a` hercios: se cruzan ocho bandas quietas."""
    x, f = _ruido(t, s), np.geomspace(de, a, len(t))
    centros = np.geomspace(min(de, a), max(de, a), 8)
    fuera = np.zeros((len(t), 2))
    for c in centros:
        fuera += _banda(x, c / ancho ** .5, min(c * ancho ** .5, 20000)) * np.exp(-(np.log(f / c) / np.log(ancho)) ** 2 * 2)[:, None]
    return fuera


def _lleva(x, t, dura, de=-.7, a=.7):
    """De un lado al otro."""
    p = np.interp(t, [0, dura], [de, a])
    return x * np.stack([np.sqrt((1 - p) / 2), np.sqrt((1 + p) / 2)], 1) * 1.3


def _campana(t, centro, ancho):
    return np.exp(-((t - centro) / ancho) ** 2)[:, None]


def aire(k):
    """El foco que cruza."""
    t = _t(.95)
    return _lleva(_barrido(t, 10 + k, 500 + 90 * k, 3200, 2) * _campana(t, .40, .22), t, .9) * .5


def latigo(k):
    t = _t(.42)
    lado = (-1) ** k
    return _lleva(_barrido(t, 20 + k, 900 + 160 * k, 5200) * _campana(t, .17, .075), t, .34, -lado * .8, lado * .8) * .8


def vuelo(k):
    t = _t(.7)
    return (_barrido(t, 30 + k, 260 + 40 * k, 2100, 2.2) * _campana(t, .26, .15) + .5 * _banda(_ruido(t, 33 + k), 90, 260) * _campana(t, .3, .14)) * .7


def golpe_seco(k):
    t = _t(.5)
    x = np.sin(2 * np.pi * np.cumsum(62 + 9 * k + 120 * np.exp(-t * 45)) / SR) * np.exp(-t * 13)
    return np.stack([x, x], 1) * .8 + _banda(_ruido(t, 40 + k), 1200, 5200) * np.exp(-t * 60)[:, None] * .35


def destello(k):
    """Cristal: unos parciales altos que se apagan cada uno a su paso."""
    t = _t(1.6)
    raiz = 1318.5 * 2 ** ((0, 3, 5)[k % 3] / 12)
    fuera = np.zeros((len(t), 2))
    for j, (m, g) in enumerate(((1, .5), (1.5, .35), (2, .4), (2.76, .2), (3.4, .16))):
        y = np.sin(2 * np.pi * raiz * m * t + j) * np.exp(-t * (3 + j * 1.3)) * g * np.clip((t - j * .02) / .006, 0, 1)
        lado = (-.5, .4, -.2, .6, 0)[j]
        fuera += np.stack([y * (1 - lado), y * (1 + lado)], 1) * .5
    return fuera * .5


def pop(k):
    t = _t(.16)
    x = np.sin(2 * np.pi * np.cumsum((420 + 70 * k) * (1 + 1.1 * np.clip(t / .05, 0, 1))) / SR) * np.exp(-t * 34) * np.clip(t / .002, 0, 1)
    return np.stack([x, x], 1) * .7


def sello(k):
    """Una etiqueta que se pega: papel y mesa."""
    t = _t(.3)
    x = np.sin(2 * np.pi * np.cumsum(118 + 14 * k + 90 * np.exp(-t * 60)) / SR) * np.exp(-t * 24)
    return np.stack([x, x], 1) * .7 + _banda(_ruido(t, 60 + k), 700, 3400) * np.exp(-t * 70)[:, None] * .6


def toque(k):
    """Un dedo en la pantalla."""
    t = _t(.09)
    x = np.sin(2 * np.pi * (1050 + 130 * k) * t) * np.exp(-t * 85) + .4 * np.sin(2 * np.pi * 240 * t) * np.exp(-t * 60)
    return np.stack([x, x], 1) * np.clip(t / .001, 0, 1)[:, None] * .6


def hielo(k):
    """Un cubo que da en el acero: agudo, corto y con un rebote."""
    t = _t(.42)
    fuera = np.zeros((len(t), 2))
    for en, g in ((0, 1), (.075 + .012 * k, .45), (.13 + .01 * k, .2)):
        s = np.maximum(t - en, 0)
        x = sum(a * np.sin(2 * np.pi * f * (1 + .05 * k) * s) * np.exp(-s * c) for f, a, c in ((2310, .5, 26), (3870, .35, 38), (6120, .25, 60), (980, .3, 50))) * (t >= en) * g
        fuera += np.stack([x, x * (.8 + .1 * k)], 1)
    return (fuera + _banda(_ruido(t, 70 + k), 2500, 9000) * np.exp(-t * 95)[:, None] * .5) * .5


HECHOS = {f.__name__: f for f in (aire, latigo, vuelo, golpe_seco, destello, pop, sello, toque, hielo)}


def escribir(x: np.ndarray, destino: Path) -> Path:
    """Un WAV de 16 bits, que empieza y acaba en cero."""
    x = np.clip(x, -1, 1).copy()
    k = min(len(x) // 4, int(.008 * SR))
    x[-k:] *= np.linspace(1, 0, k)[:, None]
    x[:24] *= np.linspace(0, 1, 24)[:, None]
    destino.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(destino), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    return destino


def archivo(nombre: str, vuelta: int, carpeta: Path) -> Path:
    if nombre not in HECHOS:
        return SFX / f"{nombre}.wav"
    k = vuelta % VUELTAS
    destino = Path(carpeta) / f"{nombre}-{k + 1}.wav"
    return destino if destino.exists() else escribir(HECHOS[nombre](k), destino)


def en_orden(cues: list[tuple[float, str, float]], carpeta: Path) -> list[tuple[float, Path, float]]:
    """Los efectos del rodaje con su archivo, dando las vueltas; dos en el mismo golpe se quedan en el más fuerte."""
    van: dict[str, int] = {}
    fuera: list[tuple[float, str, float]] = []
    for t, cual, g in sorted(cues):
        if fuera and t - fuera[-1][0] < .06:
            if g > fuera[-1][2]:
                fuera[-1] = (t, cual, g)
            continue
        fuera.append((t, cual, g))
    con = []
    for t, cual, g in fuera:
        con.append((t, archivo(cual, van.get(cual, 0), carpeta), g))
        van[cual] = van.get(cual, 0) + 1
    return con
