"""
truco_sonido.py — la música y los efectos del aspecto «truco», hechos con cuentas: no hay archivos de nadie.

    from truco_sonido import efectos_en, musica
    efectos_en(carpeta, {"golpe_tierra", "riego"})      # un .wav por nombre
    musica(salida, dura, hondos=[(13.7, 21.1)], huerto=True)

Los nombres de los efectos son los que pide `truco/src/escenario/plan.ts`. La música dura justo lo del video y su final empalma con su
principio: los compases son enteros y el pulso se ajusta (entre 92 y 108). Bajo tierra (`hondos`) se oye apagada.
"""
from __future__ import annotations

import wave
from pathlib import Path

R = 48000
# Los pone `_afina` cuando va a sonar algo: leer qué efectos hay, o revisar un video, no pide NumPy.
np = azar = None


def _afina(semilla: int) -> None:
    global np, azar
    import numpy
    np, azar = numpy, numpy.random.default_rng(semilla)


def _t(d: float) -> np.ndarray:
    return np.arange(int(d * R)) / R


def _filtra(x: np.ndarray, a: float, b: float) -> np.ndarray:
    F, f = np.fft.rfft(x), np.fft.rfftfreq(len(x), 1 / R)
    g = 1 / (1 + (f / b) ** 6)
    return np.fft.irfft(F * (g * (1 - 1 / (1 + (f / a) ** 4)) if a else g), len(x))


def _ruido(d: float, a: float, b: float) -> np.ndarray:
    return _filtra(azar.normal(size=int(d * R)), a, b)


def _hz(nota: float) -> float:
    return 440 * 2 ** ((nota - 69) / 12)


def _pon(pista: np.ndarray, t: float, x: np.ndarray, v: float = 1.0, pan: float = 0.0, rizo: bool = False) -> None:
    """`x` en el segundo `t`. Con `rizo`, lo que pasa del final sigue en el principio."""
    k = np.arange(len(x)) + int(t * R)
    if rizo:
        k %= len(pista)
    else:
        bien = (k >= 0) & (k < len(pista))
        k, x = k[bien], x[bien]
    np.add.at(pista[:, 0], k, x * v * np.cos((pan + 1) * np.pi / 4))
    np.add.at(pista[:, 1], k, x * v * np.sin((pan + 1) * np.pi / 4))


def _guarda(salida: Path, x: np.ndarray, pico: float) -> None:
    w = (np.clip(x / max(1e-9, np.abs(x).max()) * pico, -1, 1) * 32767).astype("<i2")
    with wave.open(str(salida), "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(R)
        f.writeframes(w.tobytes())


# ── Instrumentos ──
def _kalimba(m: float, d: float = 1.5) -> np.ndarray:
    t, f = _t(d), _hz(m)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 3.2) + 0.28 * np.sin(4 * np.pi * f * t) * np.exp(-t * 6) + 0.16 * np.sin(2 * np.pi * f * 5.42 * t) * np.exp(-t * 19)
    x += 0.1 * _filtra(azar.normal(size=len(t)), 900, 5000) * np.exp(-t * 160)
    return x * np.minimum(1, t * 900) * np.minimum(1, (d - t) * 20)


def _cuerda(m: float, d: float, brillo: float) -> np.ndarray:
    n = int(R / _hz(m))
    y = np.zeros(int(d * R))
    y[:n] = _filtra(azar.uniform(-1, 1, n * 2), 0, 1500 + 4200 * brillo)[:n]
    for k in range(n, len(y), n):
        w = y[k - n:k]
        e = min(n, len(y) - k)
        y[k:k + e] = (0.4965 * (w + np.concatenate([[w[-1]], w[:-1]])))[:e]
    return y * np.minimum(1, (d - _t(d)[:len(y)]) * 12)


def _bajo(m: float, d: float = 1.1) -> np.ndarray:
    t, f = _t(d), _hz(m)
    return (np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 3) * np.minimum(1, t * 150) * np.minimum(1, (d - t) * 20)


def _tambor(f: float, d: float = 0.35) -> np.ndarray:
    t = _t(d)
    return np.sin(2 * np.pi * (f * t + f * 0.35 * (1 - np.exp(-t * 28)) / 28)) * np.exp(-t * 12) + 0.12 * _filtra(azar.normal(size=len(t)), 300, 2500) * np.exp(-t * 70)


def _maraca(a: float) -> np.ndarray:
    t = _t(0.09)
    return _filtra(azar.normal(size=len(t)), 4500, 11000) * np.minimum(1, t * 120) * np.exp(-t * 38) * a


def _colchon(notas: list[int], d: float) -> np.ndarray:
    t = _t(d)
    x = sum(np.sin(2 * np.pi * _hz(n) * k * t + azar.uniform(0, 6)) * (1 + 0.3 * np.sin(2 * np.pi * (0.2 + 0.07 * i) * t + i)) for i, n in enumerate(notas) for k in (1, 1.003, 0.997))
    return x * np.minimum(1, t) * np.minimum(1, d - t) / len(notas)


def _cuarto(x: np.ndarray, cuanto: float, d: float) -> np.ndarray:
    """El eco corto de un cuarto; el del final cae en el principio."""
    t, n, eco = _t(d), len(x), np.zeros_like(x)
    for k in (0, 1):
        ir = _filtra(azar.normal(size=len(t)), 250, 5200) * np.exp(-t * 5.2)
        ir /= np.sqrt((ir ** 2).sum())
        eco[:, k] = np.fft.irfft(np.fft.rfft(x[:, k]) * np.fft.rfft(ir, n), n)
    return x + eco * cuanto


# ── La música ──
# Re mayor con sexta: un acorde por compás.
ACORDES = [[50, 57, 62, 66], [47, 54, 62, 66], [43, 55, 59, 62], [45, 57, 61, 64]]
ORDEN = [0, 2, 0, 3, 1, 2, 1, 2, 3, 0, 2, 0, 2, 3]
MELODIA = [[(0, 74), (1, 78), (1.5, 76), (2.5, 71)], [(0, 74), (1.5, 71), (2, 69)], [(0, 78), (0.5, 76), (1, 74), (2.5, 69)], [(0, 73), (1, 76), (2, 81)],
           [(0, 78), (1, 81), (1.5, 83), (2.5, 78)], [(0, 79), (1, 78), (1.5, 74), (3, 71)]]


def musica(salida: Path, dura: float, hondos: list[tuple[float, float]] = (), huerto: bool = True) -> Path:
    _afina(7)
    compases = max(1, round(dura / 2.4))
    pulso = dura / (compases * 4)
    n = round(R * dura)
    mus, lugar = np.zeros((n, 2)), np.zeros((n, 2))
    pon = lambda t, x, v, pan=0.0: _pon(mus, t, x, v, pan, rizo=True)
    for c in range(compases):
        ultimo = c == compases - 1
        acorde = ACORDES[3 if ultimo and compases > 1 else ORDEN[c % len(ORDEN)]]
        t0 = c * 4 * pulso
        medio = t0 + 2 * pulso
        hondo = any(a - 0.5 < medio < z for a, z in hondos)
        lleno = not hondo and c / compases > 0.3 and not ultimo
        v = 0.55 if hondo else 1.0
        pon(t0, _colchon(acorde[1:], 4 * pulso + 1), 0.1 if hondo else 0.055)
        for b in (0, 2.5) if c else (0,):
            pon(t0 + b * pulso, _bajo(acorde[0] - 12 if acorde[0] > 45 else acorde[0]), 0.34 * v)
        for i, q in enumerate((0, 1, 2, 3, 2, 1, 2, 3)):
            if not (hondo and i % 2):
                pon(t0 + i * pulso / 2 + azar.uniform(0, 0.008), _cuerda(acorde[q] + 12, 1.3, 0.15 if hondo else 0.55), (0.2 + 0.05 * (i % 4 == 0)) * v, -0.35)
        if hondo:
            for i, m in enumerate((acorde[2], acorde[3] + 12)):
                pon(t0 + (1 + i * 2) * pulso, _kalimba(m, 2), 0.13, 0.4 * (-1) ** i)
            continue
        if c < 4 or lleno:
            for b, m in MELODIA[c % len(MELODIA)]:
                pon(t0 + b * pulso, _kalimba(m), 0.26, 0.3)
        for i in range(8):
            pon(t0 + i * pulso / 2, _maraca(0.5 + 0.5 * (i % 2)), 0.085, 0.45)
        if c:
            for b, f, g, p in ((0, 78, 0.34, 0), (1.5, 118, 0.17, 0.15), (2, 78, 0.26, 0), (3.5, 140, 0.14, -0.2)):
                pon(t0 + b * pulso, _tambor(f), g, p)
        if lleno:
            for b in (1, 3):
                pon(t0 + b * pulso, _tambor(165, 0.2), 0.17, 0.25)
    t = np.arange(n) / R
    hondo = np.clip(sum((np.clip((t - a) / 0.7, 0, 1) * np.clip((z - t) / 0.7, 0, 1) for a, z in hondos), np.zeros(n)), 0, 1)
    for k in (0, 1):
        mus[:, k] = mus[:, k] * (1 - 0.72 * hondo) + _filtra(mus[:, k], 0, 900) * 0.72 * hondo
    mus = _cuarto(mus, 0.2, 1.1)
    mus /= np.sqrt((mus ** 2).mean())
    if huerto:
        # El lugar: aire y pájaros arriba; bajo tierra, casi nada.
        viento = _filtra(azar.normal(size=n), 200, 1400) * (1 + 0.4 * np.sin(2 * np.pi * t / dura * round(dura / 6.7)))
        lugar[:, 0], lugar[:, 1] = viento * 0.014, np.roll(viento, R // 3) * 0.014
        for k in range(int(dura / 3.6)):
            f, a = azar.uniform(2800, 3600), (k + azar.uniform(0.1, 0.8)) * 3.6
            for i in range(azar.integers(2, 5)):
                q = _t(0.085)
                _pon(lugar, a + i * 0.13, np.sin(2 * np.pi * (f * q + 900 * q * q * (1 if i % 2 else -3) + 12 * np.sin(2 * np.pi * 38 * q) / 38)) * np.hanning(len(q)), 0.03, 0.7 * (-1) ** k, rizo=True)
        lugar *= (1 - 0.92 * hondo)[:, None]
        lugar /= np.sqrt((lugar ** 2).mean())
    _guarda(salida, np.tanh((mus + 0.12 * lugar) * 0.17) / 0.17, 0.8)
    return salida


# ── Los efectos ──
def _golpe(x, f, v=0.8, tierra=True):
    t = _t(0.5)
    _pon(x, 0, np.sin(2 * np.pi * (f * t + f * 0.9 * (1 - np.exp(-t * 30)) / 30)) * np.exp(-t * 11) + 0.7 * _ruido(0.5, 120, 1500 if tierra else 3800) * np.exp(-t * (22 if tierra else 46)), v)
    for _ in range(22 if tierra else 0):
        d = 0.02 + 0.02 * azar.random()
        _pon(x, 0.06 + 0.75 * azar.random() ** 1.3, _ruido(d, 700, 5200) * np.exp(-_t(d) * 220), 0.35 * azar.random() * v, azar.uniform(-0.6, 0.6))


def _aire(x, d, a, b, sube=0.55, t0=0.0, v=1.0):
    t = _t(d)
    e = np.where(t < d * sube, (t / (d * sube)) ** 2, ((d - t) / (d * (1 - sube))) ** 1.6)
    s, q = _ruido(d, a, b) * e, np.linspace(-0.5, 0.5, len(t))
    _pon(x, t0, s * (1 - q) / 2, v * 1.4, -1)
    _pon(x, t0, s * (1 + q) / 2, v * 1.4, 1)


def _crece(x, d, f0, f1):
    """Fibras que se estiran: rechinidos cortos que suben."""
    n = int(d * 17)
    for i in range(n):
        q = (i + azar.random()) / n
        t = _t(0.05 + 0.06 * azar.random())
        f = f0 + (f1 - f0) * q + azar.uniform(-40, 40)
        s = np.sign(np.sin(2 * np.pi * (f * t + f * 1.6 * t * t))) * 0.3 + np.sin(2 * np.pi * (f * 2.01 * t + f * 2 * t * t))
        _pon(x, q * d, _filtra(s, 200, 3200) * np.sin(np.pi * np.linspace(0, 1, len(t))) ** 2, 0.5, azar.uniform(-0.3, 0.3))
    t = _t(d)
    _pon(x, 0, _ruido(d, 1800, 7000) * np.sin(np.pi * t / d) * (0.6 + 0.4 * np.sin(t * 31)), 0.18)


def _gota(x, t0, f, v=1.0, pan=0.0, d=0.11):
    t = _t(d)
    _pon(x, t0, np.sin(2 * np.pi * (f * t + f * 3.2 * t * t)) * np.exp(-t * 34) * np.minimum(1, t * 900), v, pan)


def _gotas(x, n, d, f0, f1, v=0.6):
    for _ in range(n):
        _gota(x, d * azar.random(), azar.uniform(f0, f1), v * azar.random(), azar.uniform(-0.8, 0.8))


def _notas(x, notas, salto=0.07, v=0.7):
    for i, m in enumerate(notas):
        _pon(x, i * salto, _kalimba(m, 1.5), v, 0.2 * (-1) ** i)


def _agua(x, d, a, b, v=1.0):
    t = _t(d)
    s = _ruido(d, a, b) * np.minimum(1, t / 0.2) * np.minimum(1, (d - t) / 0.35) * (1 + 0.35 * np.sin(t * 23 + 3 * np.sin(t * 5)))
    _pon(x, 0, s, v * 0.7, -0.4)
    _pon(x, 0.004, np.roll(s, 911), v * 0.7, 0.4)


def _roce(x, d, a, b, veces, v=1.0):
    t = _t(d)
    _pon(x, 0, _ruido(d, a, b) * np.sin(np.pi * t / d) * (0.5 + 0.5 * np.abs(np.sin(np.pi * t * veces / d))) ** 2, v)


def _zumba(x, d, f):
    t = _t(d)
    fase = 2 * np.pi * np.cumsum(f * (1 + 0.05 * np.sin(5.6 * t) + 0.02 * np.sin(31 * t))) / R
    s = _filtra(sum(np.sin(k * fase) / k ** 0.8 for k in range(1, 6)), 150, 2600)
    _pon(x, 0, s * np.sin(np.pi * t / d), 1, 0)


def _vidrio(x, f):
    t = _t(0.7)
    for k, (m, v) in enumerate(((1, 1), (2.76, 0.5), (5.4, 0.25))):
        _pon(x, 0, np.sin(2 * np.pi * f * m * t) * np.exp(-t * (9 + 6 * k)), v)


def _corta(x):
    _pon(x, 0, _ruido(0.09, 1800, 9000) * np.exp(-_t(0.09) * 50), 1)
    _pon(x, 0.05, _tambor(190, 0.2), 1.2)


def _tapa(x):
    _golpe(x, 150, 0.6, False)
    _vidrio(x, 620)


def _burbujas(x):
    for i in range(26):
        _gota(x, 1.5 * i / 26, azar.uniform(300, 900), 0.5 * azar.random(), azar.uniform(-0.6, 0.6), 0.1)


def _tic(x):
    _pon(x, 0, _ruido(0.02, 2200, 7000) * np.exp(-_t(0.02) * 200), 1)
    _pon(x, 0.01, _tambor(420, 0.08), 0.5)


def _sube(x):
    for i in range(12):
        _gota(x, i * 0.1, 380 * 2 ** (i / 9), 0.6, 0.3 * (-1) ** i)


def _nace(x, f):
    t = _t(0.14)
    _pon(x, 0, np.sin(2 * np.pi * (f * t + f * 2.6 * t * t)) * np.exp(-t * 26) + 0.3 * _ruido(0.14, 900, 4000) * np.exp(-t * 120), 1)


EFECTOS = {
    "golpe_tierra": (1.3, lambda x: _golpe(x, 68)), "golpe_mesa": (0.6, lambda x: _golpe(x, 105, tierra=False)), "golpe_hondo": (0.9, lambda x: _golpe(x, 50, tierra=False)),
    "chapuzon": (1.2, lambda x: (_golpe(x, 84, 0.6, False), _pon(x, 0.01, _ruido(0.55, 500, 6500) * np.exp(-_t(0.55) * 8), 0.9), _gotas(x, 24, 0.9, 500, 1900, 0.8))),
    "aire": (0.6, lambda x: _aire(x, 0.58, 500, 3600, 0.75)), "salto": (0.4, lambda x: _nace(x, 260)), "campanita": (1.8, lambda x: _notas(x, (74, 78, 81))),
    "crece": (1.1, lambda x: _crece(x, 1.0, 180, 420)), "crece_largo": (2.9, lambda x: _crece(x, 2.7, 170, 620)),
    **{f"hoja_{k + 1}": (0.25, lambda x, f=f: _nace(x, f)) for k, f in enumerate((294, 330, 370, 440, 494))},
    "riego": (1.6, lambda x: (_agua(x, 1.5, 1600, 9000, 0.7), _gotas(x, 50, 1.4, 900, 2600, 0.5))), "lluvia": (2.4, lambda x: (_agua(x, 2.3, 1400, 9000, 0.7), _gotas(x, 70, 2.1, 900, 2600, 0.5))),
    "gotas": (1.3, lambda x: _gotas(x, 16, 1.1, 420, 1500)), "baja": (1.4, lambda x: (_aire(x, 1.3, 110, 1700, 0.72), _pon(x, 0.9, _tambor(52, 0.45), 0.9))), "tierra": (1.7, lambda x: _roce(x, 1.6, 60, 420, 1)),
    "nace": (0.3, lambda x: _nace(x, 300)), "burbujas": (1.7, _burbujas), "sube": (1.5, _sube), "mustia": (1.2, lambda x: _crece(x, 1.1, 420, 130)),
    "zumba": (2.2, lambda x: _zumba(x, 2.1, 200)), "paja": (0.9, lambda x: _roce(x, 0.85, 1900, 9000, 5)), "puerta": (0.8, lambda x: (_roce(x, 0.4, 120, 1400, 1, 0.5), _pon(x, 0.32, _tambor(95, 0.4), 1))),
    "vierte": (1.6, lambda x: (_agua(x, 1.5, 350, 3800), _gotas(x, 40, 1.3, 400, 1300, 0.7))), "bolsa": (0.7, lambda x: _roce(x, 0.65, 2600, 11000, 7)), "tapa": (0.8, _tapa), "corta": (0.35, _corta),
    "talla": (1.5, lambda x: _roce(x, 1.45, 700, 5000, 6)), "hierve": (2.0, lambda x: (_agua(x, 1.9, 150, 1300, 0.5), _gotas(x, 70, 1.8, 180, 620, 0.8))), "tic": (0.12, _tic), "brota": (0.3, lambda x: _nace(x, 440)),
    "vuelve": (1.3, lambda x: _aire(x, 1.2, 300, 3200, 0.7)), "rotulo": (0.25, lambda x: _nace(x, 620)),
}


def efectos_en(carpeta: Path, nombres: set[str]) -> Path:
    """Los efectos pedidos en `carpeta`, uno por archivo. Cada uno sale siempre igual, se pidan los que se pidan."""
    carpeta.mkdir(parents=True, exist_ok=True)
    for k, (nombre, (d, hace)) in enumerate(EFECTOS.items()):
        if nombre not in nombres or (carpeta / f"{nombre}.wav").exists():
            continue
        _afina(100 + k)
        x = np.zeros((int(d * R), 2))
        hace(x)
        x *= np.minimum(1, (d - _t(d)) * 40)[:, None]
        _guarda(carpeta / f"{nombre}.wav", x, 0.7)
    return carpeta
