"""banda.py — lo que suena en cada lugar de miradas.py: su música, escrita para lo que dura el video, y sus golpes.

La música no es un bucle: tiene un motivo que vuelve cambiado, crece con lo que se cuenta, se calla donde el video se
calla (un `negro`), llega arriba en la palabra roja y termina en su último acorde cuando la lámpara se apaga. Los golpes son
de cosas del lugar (la película que corre, la diapositiva que cae, el cristal en la mesa) y ninguno se repite igual.
Todo sale de aquí con numpy: nada se baja ni se pide a un servicio.

    x = musica("microfilm", dur=74.2, fin=70.7, semilla="El pueblo…", silencios=[(43.0, 44.3)], altos=[6.1, 68.1])
    y = golpe("llega", "microfilm", 3)          # (muestras, 2) a 48 kHz
"""
import random
from functools import lru_cache

import numpy as np

SR = 48000
MIRADAS = {
    # pulso: entre qué golpes por minuto; compas: golpes; tono: nota MIDI; escala; ruedas de acordes (grados)
    'microfilm': {'pulso': (84, 94), 'compas': 4, 'tonos': (38, 40, 41), 'escala': (0, 2, 3, 5, 7, 8, 10), 'ruedas': ((0, 0, 5, 3), (0, 6, 5, 4), (3, 5, 0, 4))},
    'proyector': {'pulso': (88, 100), 'compas': 3, 'tonos': (41, 43, 46), 'escala': (0, 2, 4, 5, 7, 9, 11), 'ruedas': ((0, 5, 1, 4), (3, 4, 2, 5), (0, 3, 5, 4))},
    'luz': {'pulso': (100, 112), 'compas': 4, 'tonos': (45, 47, 50), 'escala': (0, 2, 4, 6, 7, 9, 11), 'ruedas': ((0, 1, 5, 4), (0, 4, 1, 1), (5, 1, 0, 4))},
    'pantalla': {'pulso': (102, 114), 'compas': 4, 'tonos': (40, 42, 45), 'escala': (0, 2, 3, 5, 7, 8, 10), 'ruedas': ((0, 0, 5, 6), (0, 3, 5, 4), (5, 6, 0, 0))},
}
nota_hz = lambda n: 440.0 * 2 ** ((n - 69) / 12)
eje = lambda s: np.arange(max(1, int(s * SR))) / SR


def _borde(x, entra=.003, sale=.03):
    """Ninguna nota empieza ni acaba de golpe."""
    a, b = max(1, min(len(x) // 2, int(entra * SR))), max(1, min(len(x) // 2, int(sale * SR)))
    x[:a] *= np.linspace(0, 1, a) ** 1.5
    x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def _colar(x, bajo=0.0, alto=0.0, orden=2):
    f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1e-3)
    g = np.ones_like(f)
    if bajo:
        g /= np.sqrt(1 + (bajo / f) ** (2 * orden))
    if alto:
        g /= np.sqrt(1 + (f / alto) ** (2 * orden))
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (g if x.ndim == 1 else g[:, None]), len(x), axis=0)


_azar = lambda s: np.random.default_rng(s)
_aire = lambda s, semilla: _azar(semilla).standard_normal(max(1, int(s * SR)))


def _parciales(f, t, lista):
    return sum(a * np.exp(-t * k) * np.sin(2 * np.pi * f * r * t + r) for r, a, k in lista if f * r < 9000)


# ---------- Los instrumentos ----------
@lru_cache(None)
def fieltro(n, d):
    f, t = nota_hz(n), eje(d)
    x = _parciales(f, t, [(h * (1 + .0003 * h * h), .55 ** (h - 1), .8 + .5 * h) for h in range(1, 10)])
    x += _parciales(f * 1.0008, t, [(h, .5 * .5 ** (h - 1), .9 + .5 * h) for h in range(1, 6)])
    return _borde(.5 * x + .06 * _colar(_aire(d, int(n)), 150, 900) * np.exp(-t * 60), .005, .12)


@lru_cache(None)
def chelo(n, d):
    """Un arco grave: su ataque tarda y su timbre se abre y se cierra."""
    f, t = nota_hz(n), eje(d)
    fase = 2 * np.pi * f * t + .09 * np.sin(2 * np.pi * 5.1 * t) * np.minimum(1, t / .8)
    x = sum(np.sin(h * fase + h * h) / h ** 1.35 for h in range(1, 16) if f * h < 4200)
    x += .05 * _colar(_aire(d, int(n) + 9), 700, 3200)
    return x * np.minimum(1, t / .22) ** 1.5 * np.clip((d - t) / min(.5, d * .3), 0, 1) * .42


@lru_cache(None)
def electrico(n, d):
    """Piano eléctrico: una nota que modula a otra, con su temblor."""
    f, t = nota_hz(n), eje(d)
    x = np.sin(2 * np.pi * f * t + 1.5 * np.exp(-t * 3.4) * np.sin(2 * np.pi * f * t)) + .22 * np.sin(2 * np.pi * f * 7 * t) * np.exp(-t * 26)
    return _borde(x * np.exp(-t * 1.5) * (1 + .13 * np.sin(2 * np.pi * 4.4 * t)) * .6, .003, .1)


@lru_cache(None)
def contrabajo(n, d):
    f, t = nota_hz(n), eje(d)
    x = _parciales(f, t, [(1, 1, 2.2), (2, .55, 3.4), (3, .26, 5), (4, .12, 8), (5, .06, 11)]) + .10 * _colar(_aire(d, 4), 300, 1500) * np.exp(-t * 70)
    return _borde(x * .8, .004, .08)


@lru_cache(None)
def cristal(n, d):
    f, t = nota_hz(n), eje(d)
    return _borde(_parciales(f, t, [(1, 1, 4.2), (3.98, .22, 12), (2, .18, 6), (9.1, .05, 34)]) * .75, .0015, .05)


@lru_cache(None)
def velo(n, d):
    """Un colchón que respira: voces apenas desafinadas, a los dos lados."""
    t = eje(d)
    lados = []
    for lado in (0, 1):
        x = sum(np.sin(2 * np.pi * nota_hz(n) * h * (1 + e * .0022 * (1 if lado else -1)) * t + e * 2 + h) / h ** 1.9 for e in (1, 2, 3) for h in (1, 2, 3, 4, 5))
        lados.append(x)
    return np.stack(lados, 1) * (np.minimum(1, t / min(.9, d * .4)) * np.clip((d - t) / min(1.1, d * .4), 0, 1))[:, None] * .22


@lru_cache(None)
def pulso(n, d):
    f, t = nota_hz(n), eje(d)
    x = sum(np.sin(2 * np.pi * f * h * t) / h * np.exp(-t * (1.6 + h * 1.5)) for h in range(1, 14) if f * h < 5000)
    return _borde(np.tanh(x * 1.1) * .6, .003, .04)


@lru_cache(None)
def reloj(k):
    """El segundero: madera seca, un tic y un tac."""
    t = eje(.09)
    f = (1720, 1290, 1840, 1210)[k % 4]
    return _borde(np.sin(2 * np.pi * f * t) * np.exp(-t * 130) + .5 * np.sin(2 * np.pi * f * 2.7 * t) * np.exp(-t * 210) + .25 * _colar(_aire(.09, k), 2500) * np.exp(-t * 300), .0006, .01)


@lru_cache(None)
def hondo(k):
    t = eje(1.1)
    return _borde(np.sin(2 * np.pi * np.cumsum(43 + 48 * np.exp(-t * 20)) / SR) * np.exp(-t * 4.6) + .12 * _colar(_aire(1.1, 30 + k), 60, 420) * np.exp(-t * 22), .002, .1)


@lru_cache(None)
def escobilla(k):
    t = eje(.26)
    return _borde(_colar(_aire(.26, 60 + k), 2400, 9000) * np.minimum(1, t / .03) * np.exp(-t * 17), .006, .05)


def _sube(s, k=0):
    t = eje(s) / s
    x = _aire(s, 80 + k)
    return _borde((_colar(x, 300, 1500) * (1 - t) + _colar(x, 2200, 8000) * t) * t ** 2.8, .02, .01)


class _Mesa:
    def __init__(self, dur):
        self.x, self.seco = np.zeros((int(dur * SR), 2)), np.zeros((int(dur * SR), 2))

    def pon(self, y, t, g=1.0, lado=0.0, sala=.35):
        i = int(max(0, t) * SR)
        y = y[:len(self.x) - i]
        if not len(y):
            return
        if y.ndim == 1:
            a = (lado + 1) * np.pi / 4
            y = y[:, None] * np.array([np.cos(a), np.sin(a)]) * 1.3
        self.seco[i:i + len(y)] += y * g
        self.x[i:i + len(y)] += y * g * sala

    def suma(self, cola):
        n = int(cola * SR * 1.3)
        t = np.arange(n) / SR
        eco = _colar(_azar(77).standard_normal((n, 2)) * (10 ** (-3 * t / cola))[:, None], 240, 4600)
        eco[:int(.015 * SR)] *= np.linspace(0, 1, int(.015 * SR))[:, None]
        eco /= np.sqrt((eco ** 2).sum(0))
        m = 1 << (len(self.x) + n).bit_length()
        return self.seco + np.fft.irfft(np.fft.rfft(self.x, m, axis=0) * np.fft.rfft(eco, m, axis=0), m, axis=0)[:len(self.x)]


def musica(mirada, dur, fin, semilla='', silencios=(), altos=()):
    """`dur`, lo que dura el video; `fin`, cuándo cae el último acorde. `silencios`: donde la música se calla. `altos`: donde
    llega arriba (la palabra roja)."""
    q = MIRADAS[mirada]
    azar = random.Random(f'{mirada}/{semilla}')
    medio = azar.uniform(*q['pulso'])
    compases = max(2, round(fin * medio / 60 / q['compas']))
    seg = fin / compases / q['compas']          # el pulso se ajusta para que el último acorde caiga en `fin`
    largo = seg * q['compas']
    tono, ruedas, motivo = azar.choice(q['tonos']), azar.sample(q['ruedas'], 2), [azar.choice((0, 2, 4, 1, 5)) for _ in range(6)]
    if len(set(motivo)) < 3:
        motivo = [0, 2, 4, 1, 5, 2]
    grado = lambda g: tono + 12 * (g // 7) + q['escala'][g % 7]
    m = _Mesa(dur)
    sube = [round(a / largo) for a in altos]
    for c in range(compases):
        t0, u = c * largo, c / compases
        # La energía: entra con el motivo, crece por oleadas de ocho compases, y arriba en el último tercio.
        fu = .55 + .25 * min(1, u * 3) + .10 * ((c % 8) / 7) + (.18 if u > .66 else 0)
        if any(abs(c - s) <= 0 for s in sube):
            fu += .15
        nuevo = (c // 8) % 2
        g = ruedas[nuevo][c % 4]
        lleno, llega = u > .3, c % 8 == 7
        _TOCA[mirada](m, t0, seg, c, g, fu, grado, motivo, lleno, llega, azar, u)
        if c in sube and c:
            m.pon(hondo(c), t0, .55)
    _FINAL[mirada](m, fin, grado, dur - fin)
    x = m.suma({'microfilm': 1.9, 'proyector': 1.1, 'luz': 2.4, 'pantalla': .9}[mirada])
    # Donde el video calla, la música también: se va en medio compás y vuelve con aire.
    t = np.arange(len(x)) / SR
    env = np.ones(len(x))
    for a, b in silencios:
        env *= 1 - np.clip(np.minimum((t - a + .12) / .12, (b - t) / .05 + 1), 0, 1) * .985
    x *= (env * np.clip(t / .02, 0, 1) * np.clip((dur - t) / .5, 0, 1))[:, None]
    return x / max(1e-6, np.abs(x).max()) * .8


def _frase(m, voz, t0, seg, g, grado, motivo, c, golpes, fu, octava, d, azar):
    """El motivo, que vuelve cambiado: del derecho, contestado o con su final movido."""
    van = motivo if (c // 2) % 3 != 1 else [p + 1 for p in motivo[::-1]]
    for j, k in enumerate(golpes):
        paso = van[j % len(van)] + (2 if (c // 2) % 4 == 3 and j == len(golpes) - 1 else 0)
        m.pon(voz(grado(g + paso) + octava, d), t0 + k * seg + azar.uniform(-.008, .008), fu * (.9 if j else 1.0), .22, .5)


def _microfilm(m, t0, seg, c, g, fu, grado, motivo, lleno, llega, azar, u):
    for k in range(8):
        m.pon(reloj(k + c), t0 + k * seg / 2, (.20 if k % 2 == 0 else .10) * (.6 + fu * .5), -.35 if k % 2 else .35, .25)
    m.pon(chelo(grado(g), 4.1 * seg), t0, .50 * fu, -.2)
    if lleno:
        m.pon(chelo(grado(g + 4), 4.1 * seg), t0, .28 * fu, .3)
        for k in (0, .75, 1.5, 2.5, 3.25):
            m.pon(pulso(grado(g) + 12, seg * .7), t0 + k * seg, .16 * fu, .1, .3)
    if c % 2 == 0:
        _frase(m, fieltro, t0, seg, g, grado, motivo, c, (0, 1.5, 2, 3, 4.5, 6), .42 * fu, 24, 2.6, azar)
    if u > .62:
        m.pon(hondo(c), t0, .42 * fu)
        m.pon(hondo(c + 1), t0 + 2.5 * seg, .26 * fu)
    if llega:
        m.pon(_sube(2 * seg, c), t0 + 2 * seg, .10)


def _proyector(m, t0, seg, c, g, fu, grado, motivo, lleno, llega, azar, u):
    m.pon(contrabajo(grado(g), 2.2 * seg), t0, .62 * fu, -.1, .15)
    for k in (1, 2):
        for j, p in enumerate((2, 4, 6)):
            m.pon(electrico(grado(g + p) + 12, 1.1 * seg), t0 + k * seg + j * .012, .15 * fu, -.3 + .2 * j)
    if lleno:
        m.pon(contrabajo(grado(g + 4), .9 * seg), t0 + 2 * seg, .34 * fu, -.1, .15)
        for k in range(3):
            m.pon(escobilla(k + c), t0 + k * seg, (.10, .20, .16)[k] * fu, .3, .2)
    if c % 2 == 0:
        _frase(m, electrico, t0, seg, g, grado, motivo, c, (0, 1, 2, 3, 4.5), .40 * fu, 24, 1.9, azar)
    if u > .6:
        m.pon(velo(grado(g) + 24, 3.2 * seg), t0, .20 * fu)


def _luz(m, t0, seg, c, g, fu, grado, motivo, lleno, llega, azar, u):
    dib = (0, 4, 2, 7, 4, 9, 7, 4) if (c // 4) % 2 == 0 else (0, 2, 4, 9, 7, 2, 4, 7)
    for k in range(8):
        if not lleno and k % 2 and c < 4:
            continue
        m.pon(cristal(grado(g + dib[k]) + 12, 1.0), t0 + k * seg / 2, (.34 if k % 4 == 0 else .22) * fu, -.5 + k / 7, .55)
    m.pon(velo(grado(g) + 12, 4.4 * seg), t0, .34 * fu)
    m.pon(velo(grado(g + 4) + 12, 4.4 * seg), t0, .22 * fu)
    if lleno:
        m.pon(contrabajo(grado(g) - 12, 3 * seg), t0, .55 * fu, 0, .1)
        for k in (1, 3):
            m.pon(escobilla(k + c), t0 + k * seg, .13 * fu, -.2, .3)
    if c % 4 in (0, 1) and c > 3:
        _frase(m, fieltro, t0, seg, g, grado, motivo, c, (0, 1.5, 3), .36 * fu, 24, 3.0, azar)
    if llega:
        m.pon(_sube(2 * seg, c), t0 + 2 * seg, .07)


def _pantalla(m, t0, seg, c, g, fu, grado, motivo, lleno, llega, azar, u):
    for k in range(8):
        m.pon(pulso(grado(g) + (12 if k in (3, 6) else 0), seg * .48), t0 + k * seg / 2, (.40 if k % 4 == 0 else .27) * fu, 0, .1)
    if c % 2 == 0:
        m.pon(velo(grado(g + 2) + 24, 8 * seg), t0, .20 * fu)
        _frase(m, cristal, t0, seg, g, grado, motivo, c, (0, .75, 1.5, 3, 4.5, 5.25), .24 * fu, 24, .9, azar)
    if lleno:
        for k in (0, 2):
            m.pon(hondo(k), t0 + k * seg, .46 * fu, 0, .05)
        for k in (1, 3):
            m.pon(escobilla(k + c), t0 + k * seg, .30 * fu, .1, .2)
    if llega:
        m.pon(_sube(2 * seg, c), t0 + 2 * seg, .09)


def _acorde_final(voces, extra=()):
    def f(m, t, grado, resto):
        d = max(1.2, resto)
        for j, (voz, g, octava, fu) in enumerate(voces):
            m.pon(voz(grado(g) + octava, d), t + j * .018, fu, -.4 + .8 * j / max(1, len(voces) - 1), .7)
        for y, fu in extra:
            m.pon(y(0), t, fu)
    return f


_TOCA = {'microfilm': _microfilm, 'proyector': _proyector, 'luz': _luz, 'pantalla': _pantalla}
_FINAL = {
    'microfilm': _acorde_final([(chelo, 0, 0, .55), (chelo, 4, 0, .34), (fieltro, 0, 24, .5), (fieltro, 2, 24, .4), (fieltro, 4, 24, .36)], [(hondo, .5)]),
    'proyector': _acorde_final([(contrabajo, 0, 0, .62), (electrico, 2, 12, .3), (electrico, 4, 12, .3), (electrico, 6, 12, .24), (electrico, 8, 24, .3)]),
    'luz': _acorde_final([(contrabajo, 0, -12, .55), (velo, 0, 12, .4), (velo, 4, 12, .3), (cristal, 0, 24, .4), (cristal, 4, 24, .34), (cristal, 9, 24, .3)]),
    'pantalla': _acorde_final([(pulso, 0, 0, .6), (velo, 0, 24, .3), (velo, 4, 24, .24), (cristal, 7, 24, .3)], [(hondo, .6)]),
}


# ---------- Los golpes del lugar ----------
def _toque(semilla, f, k, aire=.6, d=.12):
    """Un golpe corto de algo sólido: su nota, y el roce."""
    t = eje(d)
    return _borde(np.sin(2 * np.pi * f * t) * np.exp(-t * k) + .4 * np.sin(2 * np.pi * f * 2.31 * t) * np.exp(-t * k * 1.6)
                  + aire * _colar(_aire(d, semilla), 1200, 7500) * np.exp(-t * k * 1.8), .0008, .02)


def _junta(d, cosas):
    x = np.zeros(int(d * SR))
    for t, y, g in cosas:
        i = int(t * SR)
        y = y[:len(x) - i]
        x[i:i + len(y)] += y * g
    return x


def golpe(que, mirada, n):
    """El sonido de lo que pasa (`que`) en un lugar, la vez `n`: cada vez, un poco distinto. None: ahí no suena nada."""
    r = random.Random(f'{que}/{mirada}/{n % 6}')
    s = r.randrange(1000)
    if que in ('letra', 'mega'):
        if que == 'mega':
            t = eje(1.0)
            x = _junta(1.0, [(0, hondo(n)[:SR], .9), (0, _toque(s, 210, 26, .5, .3), .45)]) * np.exp(-t * 1.2)
        else:
            x = _toque(s, r.uniform(300, 380), 38, .5, .2) * .6
    elif que == 'apaga':
        # El interruptor, y el zumbido que se apaga.
        t = eje(.5)
        x = _junta(.5, [(0, _toque(s, 900, 120, .9, .06), .7), (.03, _toque(s + 1, 540, 90, .5, .08), .5), (0, np.sin(2 * np.pi * 100 * t * (1 - .25 * t)) * np.exp(-t * 9) * .25, 1)])
    elif que == 'cara':
        x = _toque(s, r.uniform(150, 190), 30, .25, .2) * .5
    elif mirada == 'microfilm':
        # La película corre: sus perforaciones, cada vez más juntas y luego más sueltas, y el encaje al parar.
        cosas, t, paso = [], 0.0, r.uniform(.038, .046)
        while t < .27:
            cosas.append((t, _toque(s + len(cosas), r.uniform(1900, 2600), 260, 1.0, .03), .16 + .10 * np.sin(np.pi * t / .3)))
            t += paso * (1.35 - .8 * np.sin(np.pi * t / .3))
        cosas.append((.30, _toque(s + 50, r.uniform(420, 520), 60, .7, .14), .55))
        x = _junta(.46, cosas)
    elif mirada == 'proyector':
        # El carro del proyector: saca una, cae la otra.
        x = _junta(.42, [(0, _toque(s, r.uniform(640, 760), 80, .8, .08), .42), (r.uniform(.085, .11), _toque(s + 1, r.uniform(300, 350), 48, .7, .16), .65), (.17, _toque(s + 2, 1500, 150, .8, .04), .16)])
    elif mirada == 'luz':
        # El acetato que resbala y se posa en el cristal.
        t = eje(.34)
        roce = _colar(_aire(.34, s), 1800, 6500) * np.sin(np.pi * np.minimum(1, t / .30)) ** 2 * .09
        x = _junta(.5, [(0, roce, 1), (.30, _toque(s + 1, r.uniform(1150, 1400), 70, .35, .16), .28), (.30, _toque(s + 2, r.uniform(190, 230), 40, .2, .16), .38)])
    else:
        x = _toque(s, r.uniform(1100, 1500), 120, .8, .07) * .5
    return np.repeat(x[:, None], 2, 1)


# Cuánto antes del golpe empieza su archivo: el encaje cae en el cuadro en que llega la imagen.
ANTES = {('llega', 'microfilm'): .30, ('llega', 'proyector'): .09, ('llega', 'luz'): .30}
NIVEL = {'llega': .55, 'letra': .5, 'mega': .75, 'apaga': .7, 'cara': .5, 'final': .7}
