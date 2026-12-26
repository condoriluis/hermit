"""
Los sonidos de la plantilla, hechos aquí con numpy: osciladores, ruido y envolventes. Nada es de un banco ni de nadie.

    python -B -X utf8 <skill>/scripts/sonidos.py      rehace plantilla/public/sfx/ (menos los tres de siempre)

Cada uno dice lo que pasa en la escena (`SONIDOS` de plantilla/src/director/sonidos.ts elige cuál va en cada momento); los
que más se repiten van en dos o tres tomas distintas, para que nunca suene la misma dos veces seguidas. `pop`, `clic` y
`barrido` son los de los proyectos de antes y no se tocan: suenan igual que siempre. Los archivos se llaman como los del catálogo
del Editor (`TIPOS`, en server/biblioteca-medios.ts), que así los pone en su grupo. El azar lleva semilla: sale el mismo
archivo cada vez.
"""

import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
import hermit  # noqa: E402,F401 — dice qué paquete falta
import numpy as np  # noqa: E402

SFX = Path(__file__).resolve().parent.parent / "plantilla" / "public" / "sfx"
R = 48000


def t(s: float) -> np.ndarray:
    return np.arange(round(s * R)) / R


def seno(f, s: float) -> np.ndarray:
    """Un seno de frecuencia fija o que cambia (un valor por muestra)."""
    f = np.broadcast_to(np.asarray(f, float), (round(s * R),))
    return np.sin(2 * np.pi * np.cumsum(f) / R)


def cae(s: float, tau: float, sube: float = 0.002) -> np.ndarray:
    """La envolvente de un golpe: sube en `sube` segundos y se apaga con `tau`."""
    x = t(s)
    return np.minimum(1, x / sube) * np.exp(-x / tau)


def ruido(s: float, semilla: int, bajo: float, alto: float) -> np.ndarray:
    """Ruido entre dos frecuencias."""
    n = round(s * R)
    f = np.fft.rfft(np.random.default_rng(semilla).standard_normal(n))
    hz = np.fft.rfftfreq(n, 1 / R)
    f *= 1 / (1 + (bajo / np.maximum(hz, 1)) ** 4) / (1 + (hz / alto) ** 4)
    x = np.fft.irfft(f, n)
    return x / np.abs(x).max()


def pon(*capas: tuple[float, np.ndarray]) -> np.ndarray:
    """Varias capas, cada una desde su segundo."""
    n = max(round(d * R) + len(x) for d, x in capas)
    fuera = np.zeros(n)
    for d, x in capas:
        i = round(d * R)
        fuera[i:i + len(x)] += x
    return fuera


def aire(s: float, semilla: int, de: float, a: float, punta: float = 0.55) -> np.ndarray:
    """Un barrido: ruido cuyo brillo viaja de una frecuencia a otra, más fuerte en `punta` (0 a 1)."""
    x = t(s) / s
    capas = [ruido(s, semilla + k, f * 0.7, f * 1.5) * np.exp(-((x - k / 5) / 0.2) ** 2)
             for k, f in enumerate(np.geomspace(de, a, 6))]
    forma = np.where(x < punta, (x / punta) ** 2, np.maximum(0, (1 - x) / (1 - punta)) ** 1.6)
    return sum(capas) * forma


def asienta(f: float, semilla: int) -> np.ndarray:
    """Algo con peso que se apoya: un golpe grave que baja y el roce del piso."""
    return pon((0, seno(f * (0.6 + 0.9 * np.exp(-t(0.3) / 0.03)), 0.3) * cae(0.3, 0.07)),
               (0, 0.35 * ruido(0.12, semilla, 300, 2400) * cae(0.12, 0.018)))


def brota(f: float) -> np.ndarray:
    """Un ícono que sale: una gota que sube."""
    return seno(f * (1 + 0.9 * t(0.16) / 0.16), 0.16) * cae(0.16, 0.045, 0.004) + 0.25 * seno(2 * f, 0.16) * cae(0.16, 0.02)


def papel(semilla: int) -> np.ndarray:
    """Una hoja que se pone encima de la mesa."""
    return pon((0, 0.7 * ruido(0.16, semilla, 1500, 7000) * cae(0.16, 0.04, 0.03)),
               (0.1, ruido(0.1, semilla + 9, 250, 1500) * cae(0.1, 0.02)))


def tecla(f: float, semilla: int) -> np.ndarray:
    return seno(f, 0.07) * cae(0.07, 0.012, 0.0008) + 0.5 * ruido(0.07, semilla, 1800, 6000) * cae(0.07, 0.006, 0.0005)


def cuenta() -> np.ndarray:
    """Una cifra que corre y llega: tics cada vez más separados y una campanita en el 0,8 (los 24 cuadros de la cifra)."""
    tics = 0.8 * (1 - (1 - np.linspace(0, 1, 15)[:-1]) ** 1.6)
    capas = [(float(d), 0.45 * tecla(1500 + 30 * k, 40 + k)) for k, d in enumerate(tics)]
    return pon(*capas, (0.8, 0.8 * seno(1175, 0.5) * cae(0.5, 0.14) + 0.35 * seno(2350, 0.5) * cae(0.5, 0.08)))


def trazo() -> np.ndarray:
    """El plumón que subraya: un roce que avanza, como los 8 cuadros de su raya."""
    x = t(0.3)
    return ruido(0.3, 21, 1800, 5200) * np.minimum(1, x / 0.02) * np.clip((0.3 - x) / 0.09, 0, 1) * (0.75 + 0.25 * np.sin(2 * np.pi * 38 * x))


def foto() -> np.ndarray:
    """Un obturador: dos chasquidos."""
    return pon((0, ruido(0.05, 31, 900, 6500) * cae(0.05, 0.008, 0.0006)), (0.075, 0.75 * ruido(0.06, 32, 700, 4200) * cae(0.06, 0.011, 0.0006)),
               (0, 0.4 * seno(190, 0.1) * cae(0.1, 0.02)))


def niega() -> np.ndarray:
    """«No se puede»: dos notas bajas y opacas."""
    n = lambda f: (seno(f, 0.15) + 0.35 * seno(3 * f, 0.15) + 0.15 * seno(5 * f, 0.15)) * cae(0.15, 0.06, 0.006)  # noqa: E731
    return pon((0, n(196)), (0.15, n(147)))


def apaga() -> np.ndarray:
    """Lo que se queda gris: una nota que se cae y se ahoga."""
    return seno(np.geomspace(420, 110, round(0.55 * R)), 0.55) * cae(0.55, 0.2, 0.01) + 0.2 * ruido(0.55, 51, 120, 700) * cae(0.55, 0.16, 0.04)


def cambia(f: float) -> np.ndarray:
    """Una cosa que cambia de estado: un giro de mecanismo, dos dientes y un tono que sube."""
    return pon((0, 0.6 * tecla(f * 2, 61)), (0.07, 0.6 * tecla(f * 2.4, 62)),
               (0.05, 0.6 * seno(np.linspace(f, f * 1.5, round(0.26 * R)), 0.26) * cae(0.26, 0.08, 0.02)))


def remate(f: float = 52) -> np.ndarray:
    """El remate: un golpe seco y hondo."""
    return np.tanh(1.8 * pon((0, 1.2 * seno(f + 110 * np.exp(-t(0.6) / 0.035), 0.6) * cae(0.6, 0.16)),
                             (0, 0.5 * ruido(0.16, 71, 500, 4200) * cae(0.16, 0.02, 0.0008))))


def choque() -> np.ndarray:
    """Dos cosas frente a frente: dos golpes, uno por lado."""
    return pon((0, asienta(150, 81)), (0.13, 0.9 * asienta(112, 82)))


def capitulo() -> np.ndarray:
    """La cámara cruza a otra zona del mundo: el aire crece y llega a un acorde abierto."""
    x = 1.05
    nota = lambda f, g: g * seno(f, 1.5) * cae(1.5, 0.5, 0.02)  # noqa: E731
    return pon((0, 0.6 * aire(1.3, 90, 180, 2200, 0.78)), (x, nota(146.8, 0.6) + nota(220, 0.45) + nota(293.7, 0.35) + nota(440, 0.16)),
               (x, 0.6 * asienta(90, 97)))


def cierre() -> np.ndarray:
    """El final: tres notas que suben y se quedan."""
    n = lambda f: (seno(f, 0.9) + 0.25 * seno(2 * f, 0.9)) * cae(0.9, 0.3, 0.006)  # noqa: E731
    return pon((0, 0.6 * n(392)), (0.13, 0.7 * n(493.9)), (0.26, n(587.3)))


TODOS = {
    "golpe-1": lambda: asienta(120, 1), "golpe-2": lambda: asienta(104, 2), "golpe-3": lambda: asienta(138, 3),
    "pop_gota-1": lambda: brota(520), "pop_gota-2": lambda: brota(610),
    "papel-1": lambda: papel(11), "papel-2": lambda: papel(12),
    "click_suave-1": lambda: tecla(1150, 13), "click_suave-2": lambda: tecla(980, 14),
    "interruptor-1": lambda: cambia(330), "interruptor-2": lambda: cambia(392),
    "whoosh_aire-1": lambda: aire(0.6, 101, 350, 2600), "whoosh_aire-2": lambda: aire(0.66, 111, 2200, 320, 0.4), "whoosh_aire-3": lambda: aire(0.54, 121, 500, 1700, 0.5),
    "tick_cuenta": cuenta, "deslize": trazo, "obturador": foto, "bleep": niega, "sweepdown": apaga, "hit-1": remate, "hit-2": lambda: remate(61), "hit-3": lambda: remate(46), "impact": choque,
    "riser": capitulo, "cierre": cierre,
}


def main() -> None:
    for nombre, hace in TODOS.items():
        x = hace()
        # El último 5 % se funde: ningún archivo acaba en un chasquido.
        n = max(1, len(x) // 20)
        x[-n:] *= np.linspace(1, 0, n)
        x = x / np.abs(x).max() * 0.708
        with wave.open(str(SFX / f"{nombre}.wav"), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(R)
            w.writeframes((x * 32767).astype("<i2").tobytes())
        print(f"{nombre}: {len(x) / R:.2f} s")


if __name__ == "__main__":
    main()
