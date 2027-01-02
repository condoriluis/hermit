"""
Los efectos propios del estilo, hechos con cuentas: un corte de metal, una moneda, los dos ruidos de un latido y los de los gigantes
(el viento, el acero que cruje, un freno, la tierra que tiembla…). Sin muestras de nadie.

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


# ---- Los de los gigantes: ruido filtrado, voces de metal y golpes graves.

def pasa(xs: list[float], de: float, a: float, veces: int = 1) -> list[float]:
    """Lo que de `xs` cae entre `de` y `a` hercios."""
    for _ in range(veces):
        ka, kb, bajo, lento, fuera = 1 - math.exp(-2 * math.pi * a / SR), 1 - math.exp(-2 * math.pi * de / SR), 0.0, 0.0, []
        for x in xs:
            bajo += ka * (x - bajo)
            lento += kb * (bajo - lento)
            fuera.append(bajo - lento)
        xs = fuera
    return xs


def ruido(azar: random.Random, d: float) -> list[float]:
    return [azar.uniform(-1, 1) for _ in range(round(d * SR))]


def con(xs: list[float], forma) -> list[float]:
    return [x * forma(i / SR) for i, x in enumerate(xs)]


def suma(*capas: tuple[float, list[float]]) -> list[float]:
    fuera = [0.0] * max(len(c) for _, c in capas)
    for g, c in capas:
        m = max(abs(x) for x in c) or 1
        for i, x in enumerate(c):
            fuera[i] += g * x / m
    return fuera


def sosten(d: float, entra: float = 0.12, sale: float = 0.3):
    """De principio a fin, sin golpe al entrar ni al salir."""
    return lambda t: max(0.0, min(1.0, t / entra, (d - t) / sale))


def aire(de: float, a: float, late: float = 1.3, d: float = 3.3):
    """Un soplo que va y viene."""
    def hace(azar: random.Random) -> list[float]:
        va = sosten(d)
        return con(pasa(ruido(azar, d), de, a, 2), lambda t: va(t) * (0.68 + 0.32 * math.sin(t * late * 2.1 + 1) * math.cos(t * late)))
    return hace


def tormenta(azar: random.Random) -> list[float]:
    d = 3.3
    return suma((1, aire(140, 900)(azar)), (0.35, con(pasa(ruido(azar, d), 2600, 9000), sosten(d))))


def cruje(azar: random.Random, d: float = 1.3, f0: float = 34, f1: float = 15) -> list[float]:
    """Acero que se queja: pegues y resbalones que pasan por las voces de una viga."""
    pulsos, va = [], 0.0
    for i in range(round(d * SR)):
        antes = int(va)
        va += (f0 + (f1 - f0) * i / SR / d) * (1 + 0.5 * azar.uniform(-1, 1)) / SR
        pulsos.append(1.0 if int(va) > antes else 0.0)
    voces = [(g, pasa(pulsos, c * 0.9, c * 1.1, 2)) for c, g in ((190, 1), (430, 0.9), (760, 0.7), (1330, 0.5), (2150, 0.3))]
    return con(suma(*voces), lambda t: math.sin(math.pi * min(1, t / d)) ** 0.7)


def grave(f: float, d: float, c: float, tierra: float = 0.4):
    """Un golpe hondo: el tono que baja y el polvo que levanta."""
    return lambda azar: suma((1, [math.sin(2 * math.pi * (f * i / SR + 2.4 * (1 - math.exp(-14 * i / SR)))) * math.exp(-c * i / SR) for i in range(round(d * SR))]),
                             (tierra, con(pasa(ruido(azar, d), 60, 1100), lambda t: math.exp(-t * c * 2.6))))


def campana(f: float, d: float, c: float = 3.2):
    return lambda azar: [sum(g * math.sin(2 * math.pi * f * k * i / SR) * math.exp(-(c + k) * i / SR) for k, g in ((1, 1), (2.76, 0.6), (5.4, 0.4), (8.93, 0.25))) * min(1, i / 60) for i in range(round(d * SR))]


def trueno(azar: random.Random) -> list[float]:
    return con(pasa(ruido(azar, 3), 35, 420, 2), lambda t: min(1, t / 0.02) * math.exp(-t * 1.35) * (0.55 + 0.45 * abs(math.sin(t * 5 + math.sin(t * 11)))))


def crac(azar: random.Random) -> list[float]:
    """Algo seco que se parte: varios chasquidos casi juntos."""
    fuera = [0.0] * round(0.7 * SR)
    for ini, g in ((0, 1), (0.018, 0.7), (0.05, 0.85), (0.11, 0.4), (0.19, 0.25)):
        for i, x in enumerate(pasa(ruido(azar, 0.2), 500, 6500)):
            fuera[round(ini * SR) + i] += g * x * math.exp(-i / SR * 60)
    return suma((1, fuera), (0.35, grave(70, 0.5, 11)(azar)))


def latigazo(azar: random.Random) -> list[float]:
    """Un cable que revienta: el chasquido y su cola que silba hacia abajo."""
    d = 0.9
    cola = [math.sin(2 * math.pi * (1700 * t - 900 * t * t)) * math.exp(-t * 7) for t in (i / SR for i in range(round(d * SR)))]
    return suma((1, con(ruido(azar, d), lambda t: math.exp(-t * 85))), (0.5, con(pasa(ruido(azar, d), 900, 5200), lambda t: math.exp(-t * 9))), (0.28, cola), (0.4, campana(310, d)(azar)))


def freno(azar: random.Random) -> list[float]:
    """Metal que muerde metal: el chirrido que se ahoga y el golpe en que para."""
    d, corta = 1.4, 0.34
    chirria = [sum(math.sin(2 * math.pi * f * (1 - 0.12 * t) * t + 3 * math.sin(t * 61)) for f in (1180, 1790, 2630)) * min(1, t / 0.012) * (1 if t < corta else math.exp(-(t - corta) * 26)) for t in (i / SR for i in range(round(d * SR)))]
    roza = con(pasa(ruido(azar, d), 1400, 7000), lambda t: 1 if t < corta else math.exp(-(t - corta) * 22))
    para = [0.0] * round(corta * SR) + suma((1, grave(54, 1, 7)(azar)), (0.5, campana(210, 1)(azar)))
    return suma((0.5, chirria), (0.55, roza), (1, para))


def silba(azar: random.Random) -> list[float]:
    """Algo grande que cae y empuja el aire."""
    d = 1.5
    return con(pasa(ruido(azar, d), 300, 2400, 2), lambda t: (t / d) ** 1.4 * min(1, (d - t) / 0.08))


def derrumbe(azar: random.Random) -> list[float]:
    d = 2.8
    trozos = [0.0] * round(d * SR)
    for k in range(34):
        ini = azar.random() ** 1.5 * 1.9
        g, c = azar.uniform(0.3, 1), azar.uniform(18, 46)
        for i, x in enumerate(pasa(ruido(azar, 0.24), azar.uniform(120, 500), azar.uniform(1200, 4200))):
            trozos[round(ini * SR) + i] += g * x * math.exp(-i / SR * c)
    return suma((1, trozos), (0.9, con(pasa(ruido(azar, d), 40, 320, 2), lambda t: min(1, t / 0.05) * math.exp(-t * 1.5))), (0.7, grave(44, 1.6, 3.6)(azar)))


def temblor(azar: random.Random) -> list[float]:
    """La tierra que tiembla: un rumor hondo, con las ventanas y los trastes que suenan encima para que se oiga en un teléfono."""
    d = 3.3
    va = sosten(d, 0.08)
    return suma((1, con(pasa(ruido(azar, d), 38, 240, 2), lambda t: va(t) * (0.6 + 0.4 * abs(math.sin(t * 9 + math.sin(t * 4)))))),
                (0.34, con(pasa(ruido(azar, d), 1100, 4200), lambda t: va(t) * max(0, math.sin(t * 62 + 2 * math.sin(t * 7))) ** 6)))


def motor(azar: random.Random) -> list[float]:
    d = 3.3
    va = sosten(d, 0.15)
    return suma((1, [va(i / SR) * sum(math.sin(2 * math.pi * 60 * k * i / SR + k) / k for k in (1, 2, 3, 5, 8)) for i in range(round(d * SR))]), (0.2, con(pasa(ruido(azar, d), 500, 2000), va)))


def ciudad(azar: random.Random) -> list[float]:
    return suma((1, aire(90, 700, 0.5)(azar)), (0.16, aire(700, 2600, 0.9)(azar)))


def zumba(azar: random.Random) -> list[float]:
    """La fuerza que corre: un tono que sube y late."""
    d = 1.6
    va = sosten(d, 0.1, 0.5)
    return [va(t) * (0.7 + 0.3 * math.sin(t * 50)) * sum(math.sin(2 * math.pi * k * (150 * t + 60 * t * t)) / k for k in (1, 2, 3, 4)) for t in (i / SR for i in range(round(d * SR)))]


def gira(azar: random.Random) -> list[float]:
    """Unas ruedas que corren."""
    d = 1.1
    va = sosten(d, 0.1, 0.25)
    return con(pasa(ruido(azar, d), 400, 2600), lambda t: va(t) * (0.5 + 0.5 * math.sin(2 * math.pi * (18 * t + 14 * t * t))))


def desliza(azar: random.Random) -> list[float]:
    d = 1.0
    return con(pasa(ruido(azar, d), 500, 3200), lambda t: math.sin(math.pi * min(1, t / d)) ** 1.5)


def estira(azar: random.Random) -> list[float]:
    """Goma que se estira."""
    return [math.sin(math.pi * t / 0.9) * sum(math.sin(2 * math.pi * k * (95 * t + 70 * t * t) + 2 * math.sin(t * 38)) / k for k in (1, 2, 3, 5)) for t in (i / SR for i in range(round(0.9 * SR)))]


def traqueteo(azar: random.Random) -> list[float]:
    """Trastes que chocan."""
    fuera = [0.0] * round(1.5 * SR)
    for k in range(15):
        suena = campana(azar.uniform(700, 2300), 0.25, 22)(azar)
        ini, g = round(azar.uniform(0, 1.2) * SR), azar.uniform(0.3, 1)
        for i, x in enumerate(suena):
            fuera[ini + i] += g * x
    return fuera


def timbre(azar: random.Random) -> list[float]:
    nota = lambda f: [math.sin(2 * math.pi * f * i / SR) * math.exp(-4.2 * i / SR) * min(1, i / 200) for i in range(round(0.9 * SR))]
    return suma((1, nota(988)), (0.85, [0.0] * round(0.16 * SR) + nota(784)))


GIGANTES = {"viento": aire(170, 1500), "tormenta": tormenta, "hueco": aire(110, 620, 0.7), "ciudad": ciudad, "motor": motor, "temblor": temblor, "cruje": cruje, "metal": campana(420, 1.1), "golpe": grave(58, 0.7, 8),
            "retumba": grave(42, 1.7, 2.6), "tac": grave(150, 0.25, 26, 0.9), "trueno": trueno, "crac": crac, "latigazo": latigazo, "freno": freno, "silba": silba, "derrumbe": derrumbe, "zumba": zumba,
            "gira": gira, "desliza": desliza, "estira": estira, "traqueteo": traqueteo, "timbre": timbre}


if __name__ == "__main__":
    for nombre, hace in (("corte_1", corte), ("moneda_1", moneda), ("latido_1", golpe(56, 20)), ("latido_2", golpe(76, 32))):
        guardar(nombre, hace(random.Random(7)))
    for nombre, hace in GIGANTES.items():
        guardar(nombre, hace(random.Random(7)))
    print(f"listo: {SFX}")
