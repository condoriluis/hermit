"""
Los efectos propios del estilo, hechos con cuentas: un corte de metal, una moneda y los dos ruidos de un latido. Sin muestras de nadie.

    python -I -B -X utf8 <skill>/scripts/sonidos.py      (los deja en sfx/; con lo mismo sale siempre lo mismo)
"""
import math
import random
import struct
import wave
from pathlib import Path

SR = 48000
SFX = Path(__file__).resolve().parent.parent / "sfx"


def guardar(nombre: str, xs: list[float]) -> None:
    m = max(abs(x) for x in xs)
    with wave.open(str(SFX / f"{nombre}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(struct.pack(f"<{len(xs)}h", *(round(x / m * 23000) for x in xs)))


def corte(azar: random.Random) -> list[float]:
    """Una hoja que pasa: ruido que sube de tono, y el metal que queda sonando."""
    fuera, bajo, banda, n = [], 0.0, 0.0, round(0.7 * SR)
    for i in range(n):
        t = i / SR
        f = 900 + 5200 * min(1, t / 0.32) ** 2
        k = 2 * math.sin(math.pi * f / SR)
        bajo += k * banda
        banda += k * (azar.uniform(-1, 1) - bajo - 0.35 * banda)
        aire = banda * math.sin(math.pi * min(1, t / 0.4)) ** 2 if t < 0.4 else 0
        suena = sum(math.sin(2 * math.pi * q * t) * a for q, a in ((2430, 1), (3890, 0.6), (5610, 0.35))) * math.exp(-max(0, t - 0.3) * 13) * (t > 0.3) * min(1, (t - 0.3) * 400)
        fuera.append(aire * 0.8 + suena * 0.22)
    return fuera


def moneda(azar: random.Random) -> list[float]:
    """Una moneda que se apoya: tres toques cada vez más juntos."""
    fuera = [0.0] * round(0.8 * SR)
    for ini, g in ((0.0, 1.0), (0.13, 0.55), (0.21, 0.3), (0.26, 0.18)):
        for i in range(len(fuera) - round(ini * SR)):
            t = i / SR
            fuera[round(ini * SR) + i] += g * sum(a * math.sin(2 * math.pi * q * t) * math.exp(-t * c) for q, a, c in ((3170, 1, 16), (5230, 0.7, 22), (8010, 0.45, 32)))
    return fuera


def golpe(f: float, c: float):
    """Un ruido del corazón: una válvula que se cierra. El segundo es más corto y más agudo que el primero."""
    onda = lambda t: math.sin(2 * math.pi * (f + 40 * math.exp(-t * 40)) * t) * math.exp(-t * c) * min(1, t * 200)
    return lambda azar: [onda(i / SR) + 0.35 * math.sin(4 * math.pi * f * i / SR) * math.exp(-i / SR * c * 1.6) * min(1, i / SR * 200) for i in range(round(0.32 * SR))]


if __name__ == "__main__":
    for nombre, hace in (("corte_1", corte), ("moneda_1", moneda), ("latido_1", golpe(56, 20)), ("latido_2", golpe(76, 32))):
        guardar(nombre, hace(random.Random(7)))
    print(f"listo: {SFX}")
