"""sonidos.py — cómo suena una Historia narrada: los efectos de lo que pasa en ella, el ambiente de cada lugar y su música.

Todo se hace aquí, con números: ni archivos de otros ni servicios. Lo que pasa (unos pasos, una puerta, una hoja) suena a lo que
es; lo que subraya (el giro, un capítulo, un mensaje, una cifra) suena distinto en cada tono (`KIT`). La música es de cada
historia: su tono da el compás, los acordes y el timbre, y su título, la tonalidad y el dibujo. Sube con la historia, calla antes
del giro y acaba con ella.

    cues, musica = de(plan, carpeta)       # [(segundo, archivo, volumen)] y el WAV de la música, o None
"""
from __future__ import annotations

import math
import sys
import wave
from pathlib import Path

try:
    import numpy as np
except ImportError:  # `--revisa` no lo necesita; al montar, `de` lo dice
    np = None

sys.path.append(str(Path(__file__).resolve().parent))
import escenas as antes  # noqa: E402
import gente  # noqa: E402

R = 48000
R_MUSICA = 24000


def _t(dura: float, r: int = R) -> np.ndarray:
    return np.arange(int(dura * r)) / r


def _ruido(n: int, azar) -> np.ndarray:
    return azar.standard_normal(n)


def _banda(x: np.ndarray, abajo: float, arriba: float, r: int = R, caida: float = 2.0) -> np.ndarray:
    """Deja pasar de `abajo` a `arriba` Hz, con los bordes suaves."""
    f = np.fft.rfftfreq(len(x), 1 / r)
    g = 1 / (1 + (np.maximum(abajo, 1) / np.maximum(f, 1e-3)) ** (2 * caida)) / (1 + (f / arriba) ** (2 * caida))
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def _env(n: int, ataque: float, caida: float, r: int = R) -> np.ndarray:
    t = np.arange(n) / r
    return np.minimum(t / max(ataque, 1e-4), 1) * np.exp(-np.maximum(t - ataque, 0) / caida)


def _tono(f, dura, r=R, forma=((1, 1.0),)) -> np.ndarray:
    t = _t(dura, r)
    return sum(a * np.sin(2 * np.pi * f * k * t) for k, a in forma)


def _barre(f0: float, f1: float, dura: float) -> np.ndarray:
    t = _t(dura)
    return np.sin(2 * np.pi * (f0 * t + (f1 - f0) * t ** 2 / (2 * dura)))


def _suma(*partes: tuple[float, np.ndarray]) -> np.ndarray:
    n = max(int(en * R) + len(x) for en, x in partes)
    y = np.zeros(n)
    for en, x in partes:
        y[int(en * R):int(en * R) + len(x)] += x
    return y


def _golpe(azar, f=90, dura=.18, seco=.5, abajo=60, arriba=900) -> np.ndarray:
    n = int(dura * R)
    return _banda(_ruido(n, azar), abajo, arriba) * _env(n, .001, dura / 5) * seco + _barre(f * 1.5, f, dura) * _env(n, .002, dura / 4)


def _campana(f, dura, parciales=((1, 1), (2.76, .5), (5.4, .25), (8.9, .12))) -> np.ndarray:
    t = _t(dura)
    return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1.6 + k * .7) / dura * 2.2) for k, a in parciales) * np.minimum(t / .002, 1)


def _sala(x: np.ndarray, dura=.9, cuanto=.25, azar=None) -> np.ndarray:
    """La reverberación de un cuarto: lo mismo, repetido por el ruido que se apaga."""
    azar = azar or np.random.default_rng(5)
    n = int(dura * R)
    cola = _banda(_ruido(n, azar), 180, 3800) * np.exp(-_t(dura) / (dura / 4.5))[:n]
    m = 1 << (len(x) + n - 1).bit_length()
    moja = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(cola, m), m)[:len(x) + n]
    return np.concatenate([x, np.zeros(n)]) + moja / (np.abs(moja).max() + 1e-9) * np.abs(x).max() * cuanto


# ------------------------------------------------------------------ lo que pasa

def _pasos(a, suelo):
    if suelo == "arena":
        n = int(.22 * R)
        return _banda(_ruido(n, a), 500, 5200) * _env(n, .03, .06) * .7
    f, arriba = {"madera": (92, 1100), "baldosa": (130, 2600), "calle": (110, 1900)}[suelo]
    return _suma((0, _golpe(a, f * a.uniform(.92, 1.08), .13, .7, 80, arriba)), (.055, _golpe(a, f * 1.4, .07, .5, 300, arriba * 1.3) * .4))


def _puerta(a):
    chirrido = np.sin(2 * np.pi * np.cumsum(210 + 60 * np.sin(np.linspace(0, 7, int(.55 * R))) + a.standard_normal(int(.55 * R)) * 30) / R)
    chirrido = _banda(np.sign(chirrido) * .3, 400, 2600) * np.hanning(len(chirrido)) * .35
    return _sala(_suma((0, _golpe(a, 320, .06, 1, 900, 5200) * .5), (.09, chirrido), (.62, _golpe(a, 74, .25, .6, 50, 700))), .7, .2)


def _portazo(a):
    return _sala(_suma((0, _golpe(a, 62, .32, .9, 40, 900)), (.03, _golpe(a, 420, .06, 1, 900, 5000) * .4)), .9, .35)


def _papel(a):
    partes = []
    for k in range(4):
        n = int(a.uniform(.07, .16) * R)
        partes.append((k * .1 + a.uniform(0, .04), _banda(_ruido(n, a), 1800, 9500) * np.hanning(n) ** 1.5 * a.uniform(.4, 1)))
    return _suma(*partes)


def _llaves(a):
    return _suma(*((k * .07 + a.uniform(0, .03), _campana(a.uniform(2400, 4200), .22) * a.uniform(.3, .8)) for k in range(6)))


def _loza(a):
    return _suma((0, _campana(a.uniform(1500, 1900), .5, ((1, 1), (2.32, .6), (4.25, .35), (6.6, .2)))), (0, _golpe(a, 180, .09, .5, 100, 1500) * .7))


def _caja(a):
    return _suma((0, _golpe(a, 78, .22, .8, 60, 800)), (.14, _papel(a) * .5))


def _pestillo(a):
    return _suma((0, _golpe(a, 700, .05, 1, 1500, 7000)), (.13, _golpe(a, 640, .05, 1, 1500, 7000)), (.3, _golpe(a, 96, .2, .7, 60, 900)))


def _interruptor(a):
    return _suma((0, _golpe(a, 900, .03, 1, 1800, 8000)), (.035, _golpe(a, 240, .06, .8, 300, 3000)))


def _disparo(a):
    return _suma((0, _golpe(a, 820, .04, 1, 1500, 8000)), (.07, _banda(_ruido(int(.05 * R), a), 2500, 9000) * .5), (.13, _golpe(a, 600, .05, 1, 1200, 7000)))


def _cerilla(a):
    n = int(.8 * R)
    return _banda(_ruido(n, a), 1600, 9000) * (_env(n, .04, .16) + .08 * np.exp(-_t(.8) / .4))


def _radio(a):
    n = int(1.1 * R)
    silba = _barre(900, 2300, .55) * np.hanning(int(.55 * R)) * .16
    return _suma((0, _banda(_ruido(n, a), 700, 4200) * np.hanning(n) * .5), (.3, silba))


def _mandos(a):
    return _suma((0, _golpe(a, 420, .05, 1, 800, 4500)), (.16, _golpe(a, 300, .08, 1, 500, 3000) * .8))


def _telefono(a):
    partes = []
    for r in range(2):
        t = _t(.9)
        x = (np.sin(2 * np.pi * 1320 * t) + .8 * np.sin(2 * np.pi * 1660 * t) + .4 * np.sin(2 * np.pi * 3300 * t)) * (.55 + .45 * np.sign(np.sin(2 * np.pi * 21 * t)))
        partes.append((r * 1.35, x * np.minimum(1, np.minimum(t / .01, (.9 - t) / .12))))
    return _sala(_suma(*partes), .8, .25)


def _vibra(a):
    return _suma(*((k * .34, _banda(np.sign(_tono(165, .22)), 120, 900) * np.hanning(int(.22 * R)) ** .4 * .6) for k in range(2)))


def _timbre(a):
    return _sala(_suma((0, _campana(988, .9)), (.42, _campana(784, 1.1))), .8, .3)


def _trueno(a):
    n = int(3.4 * R)
    lento = np.interp(np.arange(n), np.linspace(0, n, 40), a.uniform(.3, 1, 40))
    return _banda(_ruido(n, a), 28, 240, caida=1.4) * lento * _env(n, .12, .9)


def _tren(a):
    n = int(5 * R)
    t = _t(5)
    rueda = _banda(_ruido(n, a), 60, 900) * (.55 + .45 * np.sin(2 * np.pi * (5 * t - .42 * t ** 2)) ** 6)
    freno = _banda(_ruido(n, a), 2600, 5200) * np.clip((t - 1.6) / 1.4, 0, 1) * np.clip((4.4 - t) / 1, 0, 1) * .1
    return (rueda * np.minimum(t / 1.2, 1) + freno) * np.clip((5 - t) / 1.2, 0, 1)


def _tic(a):
    return _suma(*((k * .5, _golpe(a, 1500 if k % 2 else 1200, .035, 1, 1500, 7000) * .7) for k in range(6)))


def _moneda(a):
    return _suma((0, _papel(a) * .6), (.2, _llaves(a) * .5))


def _tela(a):
    n = int(.3 * R)
    return _banda(_ruido(n, a), 500, 3600) * np.hanning(n) ** 1.4


def _aire(a):
    """Un movimiento de cámara grande: casi nada, un soplo."""
    n = int(.9 * R)
    return _banda(_ruido(n, a), 160, 1100) * np.hanning(n) ** 2


HECHOS = {"pasos_madera": lambda a: _pasos(a, "madera"), "pasos_baldosa": lambda a: _pasos(a, "baldosa"), "pasos_calle": lambda a: _pasos(a, "calle"), "pasos_arena": lambda a: _pasos(a, "arena"),
          "puerta": _puerta, "portazo": _portazo, "papel": _papel, "llaves": _llaves, "loza": _loza, "caja": _caja, "pestillo": _pestillo, "interruptor": _interruptor, "disparo": _disparo,
          "cerilla": _cerilla, "radio": _radio, "mandos": _mandos, "telefono": _telefono, "vibra": _vibra, "timbre": _timbre, "trueno": _trueno, "tren": _tren, "tic": _tic, "moneda": _moneda, "tela": _tela, "aire": _aire}
# A qué suena cada objeto cuando se enseña, y a qué volumen.
DE_COSA = {"carta": "papel", "llave": "llaves", "anillo": "llaves", "maleta": "pestillo", "telefono": "vibra", "caja": "caja", "foto": "papel", "reloj": "tic", "taza": "loza", "plato": "loza",
           "cuaderno": "papel", "dinero": "moneda", "flor": "tela", "radio": "radio", "casete": "mandos", "boleto": "papel", "camara": "disparo", "telefono_fijo": "mandos", "vela": "cerilla", "zapatos": "caja"}
SUELOS = {"calle": "calle", "camino": "calle", "estacion": "baldosa", "hospital": "baldosa", "cocina": "baldosa", "cafe": "madera", "playa": "arena", "azotea": "calle", "deposito": "baldosa"}


# ------------------------------------------------------------------ lo que subraya: cada tono, su juego

def _kit_noche(que, a):
    if que == "giro":
        return _sala(_suma((0, _golpe(a, 44, 1.2, .3, 30, 260) * 1.2), (0, _campana(146.8, 2.6, ((1, .5), (1.06, .5), (2.41, .3))) * .5)), 1.8, .5)
    if que == "capitulo":
        return _sala(_campana(110, 2.8, ((1, 1), (2, .4), (3.01, .3), (4.2, .15))) * .7, 1.8, .4)
    return _sala(_campana(587 if que == "mensaje" else 392, .7, ((1, 1), (2.01, .25))) * .6, 1, .4)


def _kit_hogar(que, a):
    madera = ((1, 1), (3.9, .22), (9.2, .06))
    if que == "giro":
        return _sala(_suma(*((k * .012, _campana(f, 2.2, madera) * .5) for k, f in enumerate((130.8, 196, 311.1)))), 1.2, .35)
    if que == "capitulo":
        return _sala(_suma(*((k * .11, _campana(f, 1.4, madera) * .5) for k, f in enumerate((261.6, 329.6, 392, 523.2)))), 1.1, .3)
    return _campana(784 if que == "mensaje" else 523.2, .5, madera) * .7


def _kit_frio(que, a):
    vidrio = ((1, 1), (2.0, .5), (4.07, .4), (7.1, .2))
    if que == "giro":
        return _sala(_suma((0, _barre(1400, 90, .5) * np.hanning(int(.5 * R)) * .3), (.35, _golpe(a, 52, .9, .2, 30, 300)), (.35, _campana(1244.5, 2, vidrio) * .28)), 2, .5)
    if que == "capitulo":
        return _sala(_suma((0, _campana(880, 1.8, vidrio) * .35), (.16, _campana(1318.5, 1.8, vidrio) * .3)), 1.8, .5)
    return _suma((0, _tono(1174 if que == "mensaje" else 880, .07) * np.hanning(int(.07 * R))), (.09, _tono(1568 if que == "mensaje" else 880, .09) * np.hanning(int(.09 * R)))) * .5


def _kit_papel(que, a):
    tecla = lambda: _suma((0, _golpe(a, a.uniform(420, 560), .05, 1, 700, 5200)), (.018, _golpe(a, 130, .07, .5, 80, 900) * .6))  # noqa: E731
    if que == "giro":
        return _sala(_suma((0, _golpe(a, 58, .5, .8, 40, 700)), (0, tecla()), (.02, _campana(233, 1.6, ((1, .5), (1.5, .4), (2.38, .3))) * .35)), 1, .3)
    if que == "capitulo":
        return _suma(*((k * .085 + a.uniform(0, .02), tecla() * .7) for k in range(6)), (.62, _campana(2093, .8) * .22))
    return _suma((0, tecla()), (.1, tecla() * .8)) if que == "mensaje" else tecla()


def _kit_calle(que, a):
    if que == "giro":
        return _suma((0, _barre(150, 38, .9) * _env(int(.9 * R), .002, .3) * 1.2), (0, _banda(_ruido(int(.3 * R), a), 1200, 8000) * _env(int(.3 * R), .001, .05) * .6))
    if que == "capitulo":
        return _suma((0, _golpe(a, 52, .3, .3, 40, 300)), (.24, _banda(_ruido(int(.2 * R), a), 900, 7000) * _env(int(.2 * R), .001, .05) * .6), (.36, _golpe(a, 52, .4, .3, 40, 300)))
    return _suma((0, (_barre(420, 760, .09) if que == "mensaje" else _barre(620, 300, .09)) * np.hanning(int(.09 * R))), (0, _golpe(a, 200, .06, .4, 300, 4000) * .5)) * .7


KIT = {"noche": _kit_noche, "hogar": _kit_hogar, "frio": _kit_frio, "papel": _kit_papel, "calle": _kit_calle}
SUBRAYA = ("giro", "capitulo", "mensaje", "cifra")


# ------------------------------------------------------------------ el ambiente de cada lugar

def _ambiente(en: str, noche: bool, lluvia: bool, dura: float, azar) -> np.ndarray:
    n = int(dura * R)
    t = np.arange(n) / R
    lento = lambda f, a=.4: 1 - a + a * np.sin(2 * np.pi * f * t + azar.uniform(0, 6))  # noqa: E731
    fuera = en in ("calle", "camino", "azotea", "playa", "estacion")
    x = _banda(_ruido(n, azar), 40, 260 if not fuera else 420, caida=1) * .5
    if en == "playa":
        ola = np.clip(np.sin(2 * np.pi * t / 6.5 + 1), 0, 1) ** 1.6 + .25
        x += _banda(_ruido(n, azar), 250, 4200, caida=1) * ola * .8
    elif en in ("calle", "azotea", "coche"):
        x += _banda(_ruido(n, azar), 90, 700, caida=1) * lento(.11) * .7
    elif en == "tren":
        x += _banda(_ruido(n, azar), 60, 500) * (.45 + .55 * (np.sin(2 * np.pi * 1.6 * t) ** 8 + np.sin(2 * np.pi * 1.6 * t + .7) ** 8))
    elif en == "cafe":
        for k in range(4):
            x += _banda(_ruido(n, azar), 220 + 90 * k, 900 + 200 * k) * np.abs(np.interp(t, np.arange(0, dura + .3, .22), azar.uniform(0, 1, len(np.arange(0, dura + .3, .22))))) * .2
        for _ in range(int(dura / 3.2)):
            c = _loza(azar) * .16
            i = azar.integers(0, max(1, n - len(c)))
            x[i:i + len(c)] += c[:n - i]
    elif en in ("cocina", "oficina", "hospital", "deposito", "estacion"):
        x += (np.sin(2 * np.pi * 100 * t) + .4 * np.sin(2 * np.pi * 200 * t)) * .07
        if en == "hospital":
            for s in np.arange(.4, dura - .2, 1.15):
                i = int(s * R)
                p = _tono(880, .1) * np.hanning(int(.1 * R)) * .16
                x[i:i + len(p)] += p[:n - i]
    if noche and en in ("camino", "playa", "calle", "azotea"):
        x += np.sin(2 * np.pi * 4300 * t) * (np.sin(2 * np.pi * 17 * t) > .2) * (np.sin(2 * np.pi * 1.1 * t) > .1) * .05
    elif en in ("camino", "azotea", "playa") and not noche:
        for _ in range(int(dura / 2.6)):
            f = azar.uniform(2600, 3900)
            p = _barre(f, f * azar.uniform(.8, 1.25), .13) * np.hanning(int(.13 * R)) * .12
            i = azar.integers(0, max(1, n - len(p)))
            x[i:i + len(p)] += p[:n - i]
    if lluvia:
        x += _banda(_ruido(n, azar), 700 if fuera else 300, 7500 if fuera else 2200, caida=1) * .9
    x /= np.sqrt(np.mean(x ** 2)) + 1e-9
    funde = np.minimum(1, np.minimum(t / .5, (dura - t) / .5))
    return x * np.sqrt(np.clip(funde, 0, 1)) * .1


# ------------------------------------------------------------------ la música

# Los acordes, en semitonos sobre la nota del tono; el compás en segundos por acorde; y con qué suena.
MUSICA = {
    "noche": {"acordes": ((0, 7, 15), (-4, 8, 15), (-7, 5, 12), (-5, 7, 14)), "compas": 6.4, "nota": 110.0, "arpa": "piano", "pasos": 8},
    "hogar": {"acordes": ((0, 7, 16), (-3, 9, 16), (5, 9, 17), (-5, 11, 14)), "compas": 5.2, "nota": 130.8, "arpa": "madera", "pasos": 8},
    "frio": {"acordes": ((0, 7, 14), (-2, 5, 14), (3, 10, 15), (-4, 8, 15)), "compas": 6.0, "nota": 98.0, "arpa": "vidrio", "pasos": 12},
    "papel": {"acordes": ((0, 7, 15), (5, 8, 12), (-2, 10, 14), (-5, 7, 11)), "compas": 4.8, "nota": 116.5, "arpa": "cuerda", "pasos": 6},
    "calle": {"acordes": ((0, 7, 15), (3, 10, 15), (-2, 10, 14), (-4, 8, 15)), "compas": 4.4, "nota": 103.8, "arpa": "bajo", "pasos": 8},
}
CLARO = {"noche": (0, 7, 16), "hogar": (0, 7, 16), "frio": (0, 7, 16), "papel": (0, 7, 16), "calle": (0, 7, 14)}  # el último acorde: la historia se resuelve


def _nota(f: float, dura: float, que: str) -> np.ndarray:
    t = _t(dura, R_MUSICA)
    ataque = np.minimum(t / .006, 1)
    if que == "piano":
        return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1.1 + .55 * k)) for k, a in ((1, 1), (2, .42), (3, .2), (4, .09))) * ataque
    if que == "madera":
        return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in ((1, 1, 2.6), (3.93, .2, 7), (9.2, .05, 14))) * ataque
    if que == "vidrio":
        return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * 1.3) for k, a in ((1, .8), (2.003, .4), (4.02, .15))) * np.minimum(t / .03, 1)
    if que == "cuerda":
        return sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1.4 + .8 * k)) / k * (1 if k % 2 else .5) for k in range(1, 8)) * ataque * .8
    return np.tanh(1.5 * np.sin(2 * np.pi * f / 2 * t) * np.exp(-t * 2.4)) * ataque


def _fondo(f: float, dura: float, fase: float) -> np.ndarray:
    """Una nota sostenida, con dos voces que se separan un poco: el colchón."""
    t = _t(dura, R_MUSICA)
    x = sum(a * (np.sin(2 * np.pi * f * k * 1.0016 * t + fase) + np.sin(2 * np.pi * f * k * .9984 * t)) for k, a in ((1, .5), (2, .16), (3, .06)))
    sube = min(1.4, dura / 3)
    return x * np.minimum(1, np.minimum(t / sube, (dura - t) / sube))


def musica(tono: str, semilla: int, dura: float, hasta: float, giros: list[tuple[float, float]], capitulos: list[float]) -> np.ndarray:
    """La pieza entera. `hasta`: donde calla la voz; `giros`: cuándo empieza y acaba cada uno; `capitulos`: donde la música cambia de vestido."""
    m, azar = MUSICA[tono], np.random.default_rng(semilla + 11)
    n = int(dura * R_MUSICA)
    y = np.zeros((n + R_MUSICA * 8, 2), np.float32)
    raiz = m["nota"] * 2 ** (azar.integers(-3, 4) / 12)
    dibujos = [azar.permutation([0, 1, 2, 1, 2, 0, 2, 1, 0, 2, 1, 2])[:m["pasos"]] for _ in range(4)]

    def pon(en: float, x: np.ndarray, vol: float, lado: float = 0.0) -> None:
        i = int(en * R_MUSICA)
        if 0 <= i < len(y):
            x = x[:len(y) - i]
            y[i:i + len(x), 0] += x * vol * math.sqrt((1 - lado) / 2)
            y[i:i + len(x), 1] += x * vol * math.sqrt((1 + lado) / 2)

    primer_giro = giros[0][0] if giros else dura * .6
    t, k = 0.0, 0
    while t < hasta:
        compas = min(m["compas"], hasta - t) if hasta - t < m["compas"] * 1.5 else m["compas"]
        parte = sum(c <= t for c in capitulos)
        acorde = m["acordes"][(k + parte) % 4]
        corre = (0, 0, 3, -2, 5, 0, 2, -3)[parte % 8]  # cada capítulo, en otra altura
        sube = min(1.0, t / max(primer_giro, 1)) if t < primer_giro else .55 + .45 * min(1, (t - primer_giro) / max(hasta - primer_giro, 1))
        f = lambda s, octava=0: raiz * 2 ** ((s + corre) / 12 + octava)  # noqa: E731, B023
        for j, s in enumerate(acorde):
            pon(t, _fondo(f(s, j > 0), compas + 1.2, azar.uniform(0, 6)), .16 + .05 * sube, (-.4, .4, 0)[j])
        pon(t, _fondo(f(acorde[0], -1), compas + .8, 0), .16 * sube)
        dibujo = dibujos[(parte + k // 8) % 4]
        cuantas = m["pasos"] if sube > .45 else m["pasos"] // 2
        if k or sube > .2:
            for j in range(cuantas):
                paso = compas / cuantas
                if (j + k) % 5 == 4 and sube < .8:
                    continue
                s = acorde[dibujo[j % len(dibujo)]]
                pon(t + j * paso + azar.uniform(0, .012), _nota(f(s, 1 + (j % 4 == 3 and sube > .7)), min(2.4, paso * 4), m["arpa"]), (.10 + .11 * sube) * (1 if j % 2 == 0 else .7), .5 if j % 2 else -.5)
        t += compas
        k += 1
    # El final: el acorde claro, que se apaga solo.
    for j, s in enumerate(CLARO[tono]):
        pon(hasta, _fondo(raiz * 2 ** (s / 12 + (j > 0)), dura - hasta + 1.5, j), .2, (-.4, .4, 0)[j])
        pon(hasta + .08 * j, _nota(raiz * 2 ** (s / 12 + 1), 2.6, m["arpa"]), .24)
    y = y[:n]
    # Antes de cada giro, silencio: se oye la frase. Después vuelve poco a poco.
    x = np.arange(n) / R_MUSICA
    g = np.ones(n, np.float32)
    for a, b in giros:
        g *= np.clip(np.interp(x, [a - .9, a - .15, max(b - .4, a + .6), b + 2.2], [1, 0, 0, 1]), 0, 1).astype(np.float32)
    g *= np.interp(x, [0, 1.2, dura - 1.6, dura - .05], [.35, 1, 1, 0]).astype(np.float32)
    y *= g[:, None]
    return y / (np.abs(y).max() + 1e-9) * .7


# ------------------------------------------------------------------ guardarlos y ponerlos

def escribir(archivo: Path, x: np.ndarray, r: int = R, pico: float | None = .8) -> Path:
    if pico:
        x = x / (np.abs(x).max() + 1e-9) * pico
    if x.ndim == 1 and r == R:
        n = min(len(x) // 2, int(.004 * R))  # sin chasquido al empezar ni al acabar
        x = x.copy()
        x[:n] *= np.linspace(0, 1, n)
        x[-n:] *= np.linspace(1, 0, n)
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1 if x.ndim == 1 else 2)
        w.setsampwidth(2)
        w.setframerate(r)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    return archivo


def eventos(plan) -> list[tuple[float, str, float]]:
    """Qué suena y cuándo: solo lo que pasa en la imagen. (segundo, nombre, volumen)."""
    fuera: list[tuple[float, str, float]] = []
    for t in plan.tramos:
        suelo = SUELOS.get(t.en, "madera")
        for nombre, g in t.gente.items():
            e = gente.TALLAS[plan.datos["mundo"]["personajes"][nombre].get("talla") or "adulto"]
            for a in g["actos"]:
                if a["que"] == "anda":
                    ciclos = max(1, round(math.hypot(a["x"] - a["x0"], a["y"] - a["y0"]) / (gente.ZANCADA * e)))
                    pisa = a["dura"] / (ciclos * 2)
                    fuera += [(a["t"] + pisa * (j + .5), f"pasos_{suelo}", .15 * (.7 if e < .8 else 1) * (.8 if j % 2 else 1)) for j in range(ciclos * 2)]
                elif a["que"] == "postura" and a.get("hace") in gente.SENTADAS and a["dura"] < .45:
                    fuera.append((a["t"] + .1, "tela", .1))
        for cuando, que, dato in t.sucesos:
            if que == "puerta":
                fuera.append((cuando, "puerta" if dato == "abre" else "portazo", .3))
            elif que == "tren":
                fuera.append((cuando, "tren", .3))
            elif que == "luces":
                fuera.append((cuando, "interruptor", .4))
        if t.entra == "pasa":
            fuera.append((t.t0, "aire", .14))
        for c in t.tomas[1:]:
            if c["como"] == "viaje" and c["plano"] == "detalle":
                fuera.append((c["t"], "aire", .1))
    for k, e in enumerate(plan.escenas):
        trato, t0 = e["trato"], e["t0"]
        if trato == "giro":
            fuera.append((t0, "giro", .55))
        elif trato == "capitulo":
            fuera.append((t0 + .2, "capitulo", .34))
        elif trato == "objeto" and e.get("dibujo"):
            fuera.append((t0 + .16, DE_COSA[e["dibujo"]], .26))
        elif trato == "mensaje":
            fuera += [(t0 + .05, "papel", .3)] if e.get("papel") else [(g["t"], "mensaje", .24) for g in e["mensajes"]]
        elif trato == "cifra":
            fuera.append((t0 + .1, {"calendario": "papel", "reloj": "tic", "recibo": "papel", "numero": "cifra"}[antes.forma_de(e)], .3))
        if e.get("suena"):
            fuera.append((t0, "pasos_" + SUELOS.get(plan.de[k].en, "madera") if e["suena"] == "pasos" else {"golpe": "portazo"}.get(e["suena"], e["suena"]), .34 if e["suena"] != "telefono" else .22))
        elif trato == "llamada":
            fuera.append((t0, "vibra", .2))
        if e.get("sobre") and k:
            fuera.append((t0 + .1, DE_COSA[e["sobre"][-1]], .16))
    return sorted(x for x in fuera if 0 <= x[0] < plan.dur - .2)


def de(plan, carpeta: Path, con_musica: bool = True) -> tuple[list[tuple[float, Path, float]], Path | None]:
    """Los WAV de esta historia en `carpeta`, y cuándo suena cada uno. Un mismo hecho tiene tres tomas: dos seguidas no son la misma."""
    if np is None:
        sys.exit("falta NumPy, con el que se hacen los sonidos y la música: python -m pip install numpy")
    carpeta.mkdir(parents=True, exist_ok=True)
    tono, hechos, veces, cues = plan.datos["tono"], {}, {}, []
    for t, nombre, vol in eventos(plan):
        j = veces.get(nombre, 0)
        veces[nombre] = j + 1
        clave = f"{nombre}_{j % 3 + 1}" if nombre not in SUBRAYA else f"{tono}_{nombre}"
        if clave not in hechos:
            azar = np.random.default_rng(plan.semilla * 31 + sum(map(ord, clave)))
            hechos[clave] = escribir(carpeta / f"{clave}.wav", KIT[tono](nombre, azar) if nombre in SUBRAYA else HECHOS[nombre](azar))
        cues.append((t, hechos[clave], round(vol, 3)))
    for t in plan.tramos:
        dura = t.hasta - t.t0
        if t.tipo == "material" or dura < 1.2:
            continue
        noche, trozos = t.luz == "noche", max(1, math.ceil(dura / 14))
        cada = math.floor((dura - .5) / trozos * 2) / 2 + .5
        clave = f"lugar_{t.en}{'_noche' if noche else ''}{'_lluvia' if t.lluvia else ''}_{cada:g}".replace(".", "_")  # sin guion: `a_public` borra `<nombre>-*.wav` al copiar, y «…12» se llevaría «…12-5»
        if clave not in hechos:
            hechos[clave] = escribir(carpeta / f"{clave}.wav", _ambiente(t.en, noche, t.lluvia, cada, np.random.default_rng(sum(map(ord, clave)))), pico=None)
        cues += [(t.t0 + j * (cada - .5), hechos[clave], .34) for j in range(trozos)]
    if not con_musica:
        return sorted(cues, key=lambda c: c[0]), None
    giros = [(e["t0"], e["t1"]) for e in plan.escenas if e["trato"] == "giro"]
    caps = [e["t0"] for e in plan.escenas if e["trato"] == "capitulo"]
    y = musica(tono, plan.semilla, plan.dur, plan.total, giros, caps)
    return sorted(cues, key=lambda c: c[0]), escribir(carpeta / "musica_de_la_historia.wav", y, R_MUSICA, None)
