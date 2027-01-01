"""comic_sonido.py — la música y los efectos del aspecto cómic, sintetizados aquí: nada es de nadie.

    cues = efectos(d.sonidos, TMP, total)                  # [(segundo, wav, volumen)] para `narracion.sonar`
    banda(PROYECTO / "public/musica.wav", total, "alegre", [(7.2, 11.0)])     # se calla en esos tramos

Cada efecto sale de lo que pasa en el dibujo: lo anota el director (`Direccion.sonidos`). Con la misma entrada suena igual.
"""
import sys
import wave
import zlib
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa hacer.py

R = 48000
# Cada humor: su paso en pulsos por minuto, sus cuatro acordes y el bajo de cada uno, en semitonos desde do.
HUMORES = {
    "alegre": (116, ((0, 4, 7), (-3, 0, 4), (2, 5, 9), (-1, 2, 7)), (0, -3, 2, -5)),
    "tension": (104, ((0, 3, 7), (0, 3, 8), (-2, 3, 7), (-1, 2, 7)), (0, -4, -2, -5)),
    "nostalgia": (84, ((0, 4, 7), (-1, 4, 7), (-3, 0, 4), (-3, 0, 5)), (0, -1, -3, -7)),
    "aventura": (128, ((0, 3, 7), (-4, 0, 3), (-2, 2, 5), (-2, 3, 7)), (0, -4, -2, -5)),
}


def _np():
    import numpy as np
    return np


def _u(d):
    return _np().arange(int(R * d)) / R


def _pasa(x, a, b):
    """Deja lo que hay entre `a` y `b` hercios."""
    np = _np()
    f = np.fft.rfftfreq(len(x), 1 / R)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (a / np.maximum(f, 1)) ** 4) / (1 + (f / b) ** 4), len(x))


def _bombo(d=.8, f=48, k=90):
    np, q = _np(), _u(d)
    return np.sin(2 * np.pi * (f * q + k / 24 * (1 - np.exp(-q * 24)))) * np.exp(-q * 6)


def _cuerda(f, d=.45, br=5):
    np, q = _np(), _u(d)
    return sum(np.sin(2 * np.pi * f * k * q * (1 + 2e-4 * k * k)) / k ** 1.25 * np.exp(-q * (br + 2.2 * k)) for k in range(1, 9))


def _campana(f, d=.8):
    np, q = _np(), _u(d)
    return sum(a * np.sin(2 * np.pi * f * k * q) * np.exp(-q * b) for k, a, b in ((1, 1, 6), (2.76, .5, 10), (5.4, .3, 16)))


def _suma(d, partes):
    """Varios sonidos, cada uno en su segundo."""
    np = _np()
    x = np.zeros(int(R * d))
    for t, y, v in partes:
        i = int(t * R)
        n = min(len(y), len(x) - i)
        if n > 0:
            x[i:i + n] += y[:n] * v
    return x


def sintetiza(nombre: str):
    """La onda de un efecto, entre -1 y 1."""
    np = _np()
    g = np.random.default_rng(zlib.crc32(nombre.encode()))
    ru = lambda d: g.standard_normal(int(R * d))
    if nombre == "golpe":
        q = _u(1.1)
        x = _bombo(1.1, 42, 130) + .5 * _pasa(ru(1.1), 90, 2600) * np.exp(-q * 11) + .35 * _pasa(ru(1.1), 1800, 9000) * np.exp(-q * 30)
    elif nombre == "soplo":
        x = _pasa(ru(.42), 500, 5000) * np.sin(np.pi * np.linspace(0, 1, int(R * .42)) ** 1.6) ** 2
    elif nombre == "rasga":
        q = _u(.5)
        x = _pasa(ru(.5), 900, 7000) * np.exp(-q * 5) * (g.random(len(q)) > .55) * (.5 + .5 * np.sign(np.sin(2 * np.pi * 46 * q)))
    elif nombre == "escombro":
        q = _u(.6)
        x = _suma(1.1, [(0, _pasa(ru(.6), 700, 5000) * np.exp(-q * 8) * (g.random(len(q)) > .4), 1), *[(.1 + g.random() * .75, _campana(700 + g.random() * 900, .12), .12) for _ in range(11)]])
    elif nombre == "chispa":
        q = _u(.7)
        x = _pasa(np.sign(np.sin(2 * np.pi * np.cumsum(24 + 60 * np.minimum(1, q * 2.4)) / R)), 60, 1400) * np.exp(-q * 2.2) + .5 * _pasa(ru(.7), 2500, 12000) * np.exp(-q * 14)
    elif nombre == "chorro":
        q = _u(.9)
        x = _pasa(ru(.9), 2500, 9000) * np.minimum(1, q * 12) * np.exp(-q * 2.4)
    elif nombre == "redoble":
        x = _suma(1.5, [(1.2 * (1 - (1 - i / 22) ** 1.5), np.sin(2 * np.pi * (1800 + 40 * i) * _u(.05)) * np.exp(-_u(.05) * 160), .7) for i in range(22)])
    elif nombre == "campana":
        x = _suma(1.6, [(j * .05, _campana(f, 1.4), .5) for j, f in enumerate((523.3, 659.3, 784, 1046.5))])
    elif nombre == "monedas":
        x = _suma(3.2, [(g.random() ** 1.3 * 2.8, _campana(1700 + g.random() * 1500, .35), .3) for _ in range(34)])
    elif nombre == "lluvia":
        q = _u(4)
        x = _pasa(ru(4), 900, 9000) * np.minimum(1, q * 3) * np.minimum(1, (4 - q) / 1.2) * .6
    else:
        raise KeyError(nombre)
    return x / max(1e-6, float(np.abs(x).max())) * .9


def escribe(archivo: Path, x) -> Path:
    np = _np()
    x = np.atleast_2d(x)
    x = np.vstack([x, x]) if len(x) == 1 else x
    archivo.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(R)
        w.writeframes((np.clip(x.T, -1, 1) * 32767).astype("<i2").tobytes())
    return archivo


def efectos(sonidos: list[tuple[float, str, float]], carpeta: Path, total: float, volumen: float = 1) -> list[tuple[float, Path, float]]:
    """Los efectos en su segundo. Dos iguales casi a la vez son uno: el más fuerte."""
    fuera: list[tuple[float, str, float]] = []
    for t, n, g in sorted(sonidos, key=lambda s: s[0]):
        antes = next((i for i, (a, m, _) in enumerate(fuera) if m == n and t - a < .1), None)
        if antes is not None:
            fuera[antes] = (fuera[antes][0], n, max(g, fuera[antes][2]))
        elif 0 <= t < total - .1:
            fuera.append((t, n, g))
    hechos = {n: escribe(carpeta / f"comic_{n}.wav", sintetiza(n)) for n in {n for _, n, _ in fuera}}
    return [(round(t, 3), hechos[n], round(g * volumen, 3)) for t, n, g in fuera]


def banda(archivo: Path, total: float, humor: str = "alegre", callada: list[tuple[float, float]] = ()) -> Path:
    """Una banda pequeña, a dos tiempos y con síncopa; se calla en los tramos de `callada` y vuelve con el golpe."""
    np = _np()
    ppm, acordes, bajos = HUMORES[humor]
    n = int(R * total)
    x, g = np.zeros((2, n)), np.random.default_rng(5)
    nota = lambda s, octava: 261.63 * octava * 2 ** (s / 12)

    def pon(s, y, v, p=0.0):
        i = max(0, int(s * R))
        m = min(len(y), n - i)
        if m > 0:
            x[0, i:i + m] += y[:m] * v * (1 - max(p, 0))
            x[1, i:i + m] += y[:m] * v * (1 + min(p, 0))

    paso, orden = 60 / ppm / 4, (0, 2, 1, 2, 0, 1, 2, 1)
    for i in range(int(total / paso) + 1):
        s, a, k = i * paso, i // 16 % 4, i % 16
        if any(ini <= s < fin for ini, fin in callada):
            continue
        if k % 8 in (0, 3, 6):
            pon(s, _cuerda(nota(bajos[a], .5) * (1.5 if k % 8 == 6 else 1), .5, 3), .20)
        if k % 8 in (1, 3, 4, 6):
            for j, c in enumerate(acordes[a]):
                pon(s + j * .006, _cuerda(nota(c, 1), .22, 12), .055, .35)
        if k % 4 != 3 or i % 32 > 24:
            pon(s, _cuerda(nota(acordes[a][orden[(i // 2 + a) % 8]], 4 if i // 8 % 2 else 2), .3, 8), .06 if k % 2 == 0 else .035, -.35)
        if k % 8 == 0:
            pon(s, _bombo(.35, 55, 60), .22)
        pon(s, _pasa(g.standard_normal(int(R * .05)), 5000, 14000) * np.exp(-_u(.05) * 90), .05 if k % 4 == 2 else .022, .2)
    x *= np.minimum(1, (total - np.arange(n) / R) / .35)
    return escribe(archivo, x * .8 / max(1e-6, float(np.abs(x).max())))
