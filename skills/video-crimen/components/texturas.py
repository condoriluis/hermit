"""texturas.py — de qué es la mesa de cada caso y el grano de sus papeles, hechos aquí con numpy como PNG: así cada cuadro solo pega una
imagen. Lo mismo de entrada da siempre el mismo archivo, y no se descarga nada.

    poner(public/assets/expediente, "madera", "#1e1811", "#f6ead2")   →  texturas/mesa.png y texturas/papel.png
"""
import random
import struct
import zlib
from pathlib import Path

LADO = 1024
SUPERFICIES = ("madera", "corcho", "metal", "vidrio", "lona", "fieltro")


def hay_numpy() -> bool:
    try:
        import numpy  # noqa: F401
    except ImportError:
        return False
    return True


def _png(salida: Path, x) -> None:
    alto, ancho, canales = x.shape
    _escribe(salida, ancho, alto, canales, b"".join(b"\0" + f.tobytes() for f in x))


def _escribe(salida: Path, ancho: int, alto: int, canales: int, filas: bytes) -> None:
    """Un PNG de 8 bits: RGB, o gris con transparencia si trae dos canales."""
    trozo = lambda que, datos: struct.pack(">I", len(datos)) + que + datos + struct.pack(">I", zlib.crc32(que + datos))
    salida.write_bytes(b"\x89PNG\r\n\x1a\n" + trozo(b"IHDR", struct.pack(">IIBBBBB", ancho, alto, 8, 2 if canales == 3 else 4, 0, 0, 0))
                       + trozo(b"IDAT", zlib.compress(filas, 6)) + trozo(b"IEND", b""))


def _ruido(azar, ex: float, ey: float):
    """Ruido que empalma consigo mismo, con manchas de `ex` por `ey` píxeles; de media 0 y desviación 1."""
    import numpy as np

    fx, fy = np.meshgrid(np.fft.fftfreq(LADO), np.fft.fftfreq(LADO))
    x = np.fft.ifft2(np.fft.fft2(azar.standard_normal((LADO, LADO))) * np.exp(-((fx * ex) ** 2 + (fy * ey) ** 2) * 9)).real
    return (x - x.mean()) / x.std()


def _superficie(cual: str, azar):
    """Cuánto se aclara o se oscurece cada punto, de -1 a 1 más o menos."""
    import numpy as np

    r = lambda ex, ey: _ruido(azar, ex, ey)
    if cual == "madera":  # vetas largas que ondean, y las juntas de las tablas
        y = np.arange(LADO)[:, None] / LADO
        vetas = np.sin(2 * np.pi * (y * 26 + 0.42 * r(420, 60)))
        g = 0.2 * vetas * (0.6 + 0.4 * r(300, 80)) + 0.13 * r(200, 2.2) + 0.07 * r(40, 1.4)
        for junta in (0, 341, 683):
            g[junta:junta + 3] -= 0.95
            g[junta + 3:junta + 5] += 0.25
            g[junta:junta + 341] += azar.uniform(-0.12, 0.12)
        return g
    if cual == "corcho":  # granos chicos, unos más oscuros
        grano = r(7, 7)
        return 0.17 * r(3, 3) + 0.2 * np.tanh(1.6 * grano) - 0.42 * (r(9, 6) > 2.05) + 0.08 * r(60, 60)
    if cual == "metal":  # cepillado, con algún rayón
        g = 0.2 * r(240, 1) + 0.08 * r(2, 1) + 0.12 * r(380, 120)
        return g + 0.5 * (r(190, 0.8) > 3.5)
    if cual == "vidrio":  # casi liso: polvo y un velo
        return 0.1 * r(260, 260) + 0.03 * r(1, 1) + 0.55 * (r(2.4, 2.4) > 4.0)
    if cual == "lona":  # hilos en los dos sentidos, ninguno igual
        return 0.17 * r(26, 1.5) + 0.17 * r(1.5, 26) + 0.12 * r(160, 160)
    return 0.15 * r(1.6, 1.6) + 0.13 * r(9, 3) + 0.13 * r(3, 9) + 0.1 * r(200, 200)  # fieltro


def _lisas(casa: Path, mesa: str) -> None:
    """Sin numpy: la mesa de su color, con una pelusa pareja, y los papeles sin grano."""
    azar, base, n = random.Random(712), [int(mesa[k:k + 2], 16) for k in (1, 3, 5)], 256
    punto = [bytes(max(0, min(255, round(c * (1 + d / 100)))) for c in base) for d in range(-9, 10, 3)]
    _escribe(casa / "mesa.png", n, n, 3, b"".join(b"\0" + b"".join(azar.choices(punto, k=n)) for _ in range(n)))
    _escribe(casa / "papel.png", 1, 1, 2, bytes(3))


def poner(casa: Path, cual: str, mesa: str, letra: str) -> None:
    casa = Path(casa) / "texturas"
    casa.mkdir(parents=True, exist_ok=True)
    if not hay_numpy():
        return _lisas(casa, mesa)
    import numpy as np

    rgb = lambda c: np.array([int(c[k:k + 2], 16) for k in (1, 3, 5)], float)
    g = np.clip(_superficie(cual, np.random.default_rng(712)), -1, 1)[..., None]
    base, luz = rgb(mesa), rgb(letra)
    clara = base.mean() > 128
    # Lo claro tira a la letra y lo oscuro, a la sombra: nunca sale un color que no sea de la paleta del caso.
    x = base + np.where(g > 0, g * ((255 - base) * 0.5 if clara else (luz - base) * 0.3), g * base * (0.34 if clara else 0.72))
    _png(casa / "mesa.png", (np.clip(x, 0, 255).astype(np.uint8) >> 1) << 1)
    azar = np.random.default_rng(28)
    p = 0.55 * _ruido(azar, 2, 2) + 0.5 * _ruido(azar, 14, 3) + 0.8 * _ruido(azar, 170, 170)
    alfa = np.clip(np.abs(p) * 7.5, 0, 30).astype(np.uint8)
    _png(casa / "papel.png", np.stack([np.where(p > 0, 255, 0).astype(np.uint8), alfa], 2))
