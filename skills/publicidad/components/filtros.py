"""filtros.py — lo que la música y los efectos necesitan para filtrar un sonido, solo con numpy.

    pasa(x, "low", 1800)          # también "high" y "band" ([desde, hasta]); `x`, de (n,) o de (n, 2)
"""
import numpy as np

SR = 48000


def _rapido(n: int) -> int:
    """El primer largo desde `n` que una transformada hace deprisa."""
    k = 1
    while k < n:
        k *= 2
    return min(m for m in (k, k * 3 // 4, k * 5 // 8, k * 9 // 16) if m >= n)


def pasa(x: np.ndarray, tipo: str, f, orden: int = 2) -> np.ndarray:
    """Un Butterworth de los de siempre: su respuesta, puesta en las frecuencias del sonido entero."""
    corte = np.atleast_1d(np.asarray(f, float))
    m = _rapido(len(x) + int(SR * min(.5, 6 / corte.min())) + 64)  # con sitio para lo que el filtro sigue sonando
    s = 1j * np.tan(np.pi * np.minimum(np.fft.rfftfreq(m), .49999))
    w = np.tan(np.pi * corte / SR)
    s[0] = 1e-9j
    p = s / w[0] if tipo == "low" else w[0] / s if tipo == "high" else (s * s + w[0] * w[1]) / (s * (w[1] - w[0]))
    h = np.ones_like(p)
    for k in range(orden):
        h /= p - np.exp(1j * np.pi * (2 * k + orden + 1) / (2 * orden))
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * (h if x.ndim == 1 else h[:, None]), m, axis=0)[:len(x)]


def en_sala(x: np.ndarray, sala: np.ndarray) -> np.ndarray:
    """`x` oído en la sala cuya respuesta es `sala`: los dos de (n, canales)."""
    m = _rapido(len(x) + len(sala))
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * np.fft.rfft(sala, m, axis=0), m, axis=0)[:len(x)]


def resuena(x: np.ndarray, p: int, vuelve: tuple[float, float, float]) -> np.ndarray:
    """Una cuerda: lo que sonó hace `p`, `p` + 1 y `p` + 2 muestras vuelve, cada una con su parte."""
    y = np.concatenate([np.zeros(p + 2), x])
    for a in range(p + 2, len(y), p):
        b = min(a + p, len(y))
        y[a:b] += sum(v * y[a - p - k:b - p - k] for k, v in enumerate(vuelve))
    return y[p + 2:]
