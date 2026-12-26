"""sonidos.py — los efectos de cada tema, y el sonido propio de un clip junto a la música.

Un efecto suena donde algo pasa (un paso de una escena a otra, una foto que cae), con variantes para que no sea siempre el mismo.
El sonido de un clip (la risa, el mar, lo que alguien dice) sale nivelado, con sus orillas suaves, y la música le hace sitio: el
hueco va ya dentro de la cama, así que en el Editor cada uno sigue siendo su pista.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa director.py
from tonada import SR, _orillas, _ruido, _t, bombo, caja, campana, filtro, guardar, marimba  # noqa: E402

# A qué nivel queda lo que suena en un clip (RMS de sus partes con sonido, dBFS) y cuánto baja la música mientras: el ambiente
# acompaña; lo que se dice manda.
NIVEL = {"ambiente": -25.0, "habla": -17.5}
CEDE = {"ambiente": -6.5, "habla": -13.0}
# Lo que el sonido de un clip se adelanta y se queda, en segundos: no entra ni sale a la vez que la imagen.
ADELANTA, QUEDA = 0.2, 0.4


def _pasa(dur: float, medio: float, ancho: float, sube: float, s: int) -> np.ndarray:
    """Aire que pasa de un lado al otro."""
    t = _t(dur)
    k = t / dur
    r = filtro(_ruido(dur, 300 + s)[:len(t)], medio / ancho, medio * ancho)
    env = np.where(k < sube, (k / sube) ** 2.2, ((1 - k) / (1 - sube)) ** 1.8)
    x = r * env
    lado = k if s % 2 else 1 - k
    return np.stack([x * np.cos(lado * np.pi / 2), x * np.sin(lado * np.pi / 2)], axis=1)


def _papel(dur: float, s: int) -> np.ndarray:
    """Una hoja que se pasa: roce con granos, y el golpe suave al caer."""
    t = _t(dur)
    k = t / dur
    r = np.random.default_rng(500 + s)
    grano = np.interp(t, np.linspace(0, dur, 60), r.random(60) ** 2.2)
    x = filtro(_ruido(dur, 510 + s)[:len(t)], 900, 6500) * grano * np.sin(np.pi * k ** .8) ** 1.3
    cae = np.maximum(0, t - dur * .8)
    x += filtro(_ruido(dur, 520 + s)[:len(t)], 90, 700) * np.where(t > dur * .8, np.exp(-cae * 45), 0) * .5
    return np.stack([x, np.roll(x, 90)], axis=1)


def efecto(tema: str, que: str, s: int) -> np.ndarray:
    """El sonido de `que` (`paso`, `cae` o `cierre`) en ese tema, en su variante `s`. Pareado a un pico de 0,8."""
    v = s % 3
    if que == "cae":
        x = {"viaje": lambda: _papel(.22, s) + _dos(filtro(bombo("suave")[:int(.2 * SR)], 60, 400) * .5, int(.22 * SR)),
             "familia": lambda: _papel(.3, s + 9),
             "evento": lambda: _dos(campana(84 + (0, 3, 7)[v], 1.1) * .5),
             "producto": lambda: _dos(marimba(76 + (0, 3, 5)[v], .28)),
             "deporte": lambda: _pasa(.2, 1900, 2.6, .3, s) + _dos(bombo("duro")[:int(.2 * SR)] * .6, int(.2 * SR))}[tema]()
    elif que == "cierre":
        x = _dos(campana({"viaje": 74, "familia": 77, "evento": 74, "producto": 81, "deporte": 65}[tema], 2.2))
    else:
        x = {"viaje": lambda: _pasa(.52, (900, 1300, 700)[v], 2.4, .55, s),
             "familia": lambda: _papel((.75, .62, .85)[v], s),
             "evento": lambda: _pasa((1.0, .85, 1.15)[v], (2600, 3400, 2100)[v], 1.8, .7, s) * .8,
             "producto": lambda: _pasa(.34, (2400, 3200, 1800)[v], 2.0, .6, s) + _tarde(caja("aro") * .5, .34, .19),
             "deporte": lambda: _pasa(.36, (1500, 2300, 1100)[v], 3.0, .62, s) + _tarde(bombo("duro") * .55, .36, .2)}[tema]()
    x = np.stack([_orillas(x[:, c].copy(), .004, .03) for c in (0, 1)], axis=1)
    return x * (.8 / np.abs(x).max())


def _dos(x: np.ndarray, n: int | None = None) -> np.ndarray:
    n = n or len(x)
    y = np.zeros(n)
    y[:min(n, len(x))] = x[:n]
    return np.stack([y, y], axis=1)


def _tarde(x: np.ndarray, dur: float, en: float) -> np.ndarray:
    n, i = int(dur * SR), int(en * SR)
    y = np.zeros(n)
    y[i:i + len(x)] = x[:n - i]
    return np.stack([y, y], axis=1)


# ---------- El sonido de un clip ----------

def leer(archivo: Path, desde: float = 0, dura: float | None = None, vueltas: bool = False, filtro_: str = "") -> np.ndarray:
    """El audio de un archivo a 48 kHz estéreo. `vueltas`: si acaba antes, vuelve a empezar (la canción del usuario)."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *(["-stream_loop", "-1"] if vueltas else []), "-ss", f"{desde:.3f}", "-i", str(archivo),
                        *(["-t", f"{dura:.3f}"] if dura else []), "-vn", *(["-af", filtro_] if filtro_ else []), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True)
    return np.frombuffer(r.stdout, dtype="<f4").reshape(-1, 2).astype(np.float64)


def _db(x: np.ndarray) -> float:
    """El nivel de lo que suena de verdad: el de su mitad más fuerte, para que un silencio no lo suba."""
    n = int(.05 * SR)
    if len(x) < n:
        return -120.0
    v = np.sqrt((x[:len(x) // n * n].reshape(-1, n * 2) ** 2).mean(axis=1))
    return float(20 * np.log10(np.sort(v)[len(v) // 2:].mean() + 1e-9))


def del_clip(archivo: Path, desde: float, dura: float, habla: bool) -> np.ndarray | None:
    """Lo que suena en ese tramo del clip, listo para su pista: sin retumbos, a su nivel, sin picos y con sus orillas. None si
    el clip no trae sonido, o casi no se oye."""
    x = leer(archivo, desde, dura)
    if not len(x) or _db(x) < -62:
        return None
    x = filtro(x, 85 if habla else 45, 0)
    meta = NIVEL["habla" if habla else "ambiente"]
    x *= 10 ** (min(24.0, meta - _db(x)) / 20)
    if habla:  # parejo: lo dicho bajito también se oye
        n = int(.18 * SR)
        e = np.sqrt(np.maximum(1e-9, np.convolve((x ** 2).mean(axis=1), np.ones(n) / n, "same")))
        x *= np.clip((e / 10 ** (meta / 20)) ** -.35, .6, 1.8)[:, None]
    x = np.tanh(x / .7) * .7
    a, b = min(len(x) // 3, int(ADELANTA * SR)), min(len(x) // 3, int(QUEDA * SR))
    x[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None]
    x[-b:] *= (np.cos(np.linspace(0, np.pi / 2, b)) ** 2)[:, None]
    return x


def ceder(cama: np.ndarray, tramos: list[tuple[float, float, bool]]) -> np.ndarray:
    """La cama con su hueco bajo cada clip que suena: (desde, hasta, si alguien habla). Baja y vuelve sin escalón."""
    if not tramos:
        return cama
    t = np.arange(len(cama)) / SR
    db = np.zeros(len(cama))
    for a, b, habla in tramos:
        baja, vuelve = .3, .55
        k = np.clip((t - (a - baja * .6)) / baja, 0, 1) * np.clip((b + vuelve * .6 - t) / vuelve, 0, 1)
        k = k * k * (3 - 2 * k)
        db = np.minimum(db, k * CEDE["habla" if habla else "ambiente"])
    return cama * (10 ** (db / 20))[:, None]
