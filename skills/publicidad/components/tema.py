"""tema.py — la música de un anuncio, compuesta para él: dura lo que dura, sus compases caen en los cortes, crece hasta la firma y
acaba en un acorde que se apaga solo. La toca este archivo, nota a nota: no es una pista de nadie ni un trozo que se repite.

    componer("premium", total, (tempo, fase), cortes, firma, ultima, semilla) → (n, 2) a 48 kHz

Cada dirección tiene sus instrumentos. El tono, la vuelta de acordes y el dibujo de las notas salen de `semilla` (el nombre del
anuncio): dos anuncios de la misma dirección no llevan la misma música.
"""
import zlib

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 48000
# Las vueltas de acordes de cada dirección: grados en semitonos desde la tónica, con su clase.
CLASES = {"M": (0, 4, 7), "m": (0, 3, 7), "M7": (0, 4, 7, 11), "m7": (0, 3, 7, 10), "9": (0, 4, 7, 14), "m9": (0, 3, 7, 14), "s2": (0, 2, 7), "s4": (0, 5, 7), "6": (0, 4, 7, 9)}
VUELTAS = {
    "premium": [[(0, "m9"), (8, "M7"), (3, "9"), (10, "s4")], [(0, "m9"), (5, "m7"), (8, "M7"), (10, "s2")], [(0, "m7"), (3, "M7"), (8, "9"), (7, "s4")]],
    "tienda": [[(0, "M"), (5, "6"), (9, "m7"), (7, "M")], [(0, "6"), (9, "m7"), (5, "M"), (7, "s4")], [(0, "M"), (2, "m7"), (5, "M"), (7, "M")]],
    "app": [[(0, "9"), (7, "s2"), (9, "m7"), (5, "M7")], [(5, "M7"), (0, "9"), (7, "s4"), (9, "m7")], [(0, "M7"), (4, "m7"), (5, "9"), (7, "s4")]],
    "testimonio": [[(0, "9"), (9, "m7"), (5, "M7"), (7, "s4")], [(0, "M"), (4, "m7"), (5, "9"), (0, "s2")], [(5, "M7"), (7, "s4"), (9, "m7"), (0, "9")]],
    "lanzamiento": [[(0, "m"), (0, "m"), (8, "M"), (10, "M")], [(0, "m"), (3, "M"), (8, "M"), (5, "m")], [(0, "m"), (8, "M"), (5, "m"), (7, "s4")]],
}
# La tónica más baja de cada una: el anuncio sube de cero a seis semitonos desde ahí.
TONOS = {"premium": 43, "tienda": 46, "app": 46, "testimonio": 43, "lanzamiento": 38}


def _hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def _t(dura: float) -> np.ndarray:
    return np.arange(max(1, int(dura * SR))) / SR


def _pasa(x, tipo, f, orden=2):
    return sosfilt(butter(orden, f, btype=tipo, fs=SR, output="sos"), x, axis=0)


def _cola(x, n=.012):
    """Sin chasquido al cortar: los últimos milisegundos se van a cero."""
    k = min(len(x), int(n * SR))
    x[-k:] *= np.linspace(1, 0, k) if x.ndim == 1 else np.linspace(1, 0, k)[:, None]
    return x


# ---------- Los instrumentos: cada uno devuelve una nota ----------

def piano(m: float, dura: float, fuerza: float) -> np.ndarray:
    """Un piano de fieltro: parciales algo estirados, los agudos se apagan antes y se oye el martillo."""
    t, f = _t(min(dura, 7)), _hz(m)
    x = np.zeros_like(t)
    for k in range(1, 9):
        fk = f * k * np.sqrt(1 + .00042 * k * k)
        if fk < 9000:
            x += np.sin(2 * np.pi * fk * t + k) * np.exp(-t * (.55 + .42 * k) * (f / 220) ** .45) * (.34 + .5 * fuerza) ** (k - 1)
    martillo = np.random.default_rng(int(m)).standard_normal(len(t)) * np.exp(-t * 160) * .05
    return _cola((x + _pasa(martillo, "low", 1800)) * (1 - np.exp(-t * 420)) * fuerza * .42, .12)


def cuerda(m: float, dura: float, fuerza: float, brillo: float = .5) -> np.ndarray:
    """Una cuerda pulsada: un golpe de ruido que da vueltas y se va suavizando."""
    n, f = int(min(dura, 4) * SR), _hz(m)
    vuelta = SR / f - .5
    p = int(vuelta)
    r = np.random.default_rng(int(m * 7)).uniform(-1, 1, p)
    r = _pasa(np.tile(r, 3), "low", 1500 + 6500 * brillo)[p:2 * p]
    x = np.zeros(n)
    x[:p] = (r - r.mean())[:n]
    c, g = vuelta - p, .9965 if m < 55 else .993
    b, a = [1.0], np.zeros(p + 3)
    a[0] = 1
    a[p], a[p + 1], a[p + 2] = -g * .5 * (1 - c), -g * .5, -g * .5 * c
    return _cola(lfilter(b, a, x) * fuerza * .8, .08)


def lamina(m: float, dura: float, fuerza: float) -> np.ndarray:
    """Marimba: la nota, su cuarta parcial y el golpe de la baqueta."""
    t, f = _t(min(dura, 1.6)), _hz(m)
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 4.6) + .28 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 15) + .1 * np.sin(2 * np.pi * f * 9.2 * t) * np.exp(-t * 38)
    return _cola(x * (1 - np.exp(-t * 900)) * fuerza * .55, .05)


def electrico(m: float, dura: float, fuerza: float) -> np.ndarray:
    """Un piano eléctrico: una onda que modula a otra, menos cuanto más se apaga."""
    t, f = _t(dura + .35), _hz(m)
    i = (1.1 * fuerza + .25) * np.exp(-t * 2.6)
    x = np.sin(2 * np.pi * f * t + i * np.sin(2 * np.pi * f * t)) + .12 * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 22)
    suelta = np.clip((dura + .3 - t) / .3, 0, 1)
    return _cola(x * np.exp(-t * .9) * (1 - np.exp(-t * 500)) * suelta * fuerza * .4)


def arco(m: float, dura: float, fuerza: float, brillo: float = 1400, ataque: float = .5) -> np.ndarray:
    """Una sección de cuerdas en estéreo: seis sierras que no afinan igual, con su vibrato."""
    t, f = _t(dura + .6), _hz(m)
    lados = []
    for lado in (0, 1):
        x = np.zeros_like(t)
        for v in range(3):
            q = f * 2 ** ((v - 1 + lado * .5 - .25) * 7 / 1200)
            fase = 2 * np.pi * q * t + .35 * np.sin(2 * np.pi * (4.7 + v * .4) * t + v + lado) * np.clip(t - .3, 0, 1)
            for k in range(1, 12):
                if q * k < 7000:
                    x += np.sin(fase * k + v * 2.1 * k + lado) / k
        lados.append(x)
    x = _pasa(np.stack(lados, 1), "low", brillo)
    env = np.clip(t / ataque, 0, 1) ** 1.4 * np.clip((dura + .55 - t) / .55, 0, 1)
    return x * env[:, None] * fuerza * .11


def bajo(m: float, dura: float, fuerza: float, sierra: float = .2) -> np.ndarray:
    t, f = _t(dura + .06), _hz(m)
    x = np.sin(2 * np.pi * f * t) + .25 * np.sin(4 * np.pi * f * t)
    if sierra:
        x += sierra * _pasa(sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 14)), "low", 420 + 700 * sierra)
    env = (1 - np.exp(-t * 260)) * np.exp(-t * .7) * np.clip((dura + .05 - t) / .05, 0, 1)
    return np.tanh(x * 1.25) * env * fuerza * .55


def bombo(fuerza: float, hondo: float = 47, largo: float = 8.0) -> np.ndarray:
    t = _t(.55 if largo > 5 else 1.4)
    fase = 2 * np.pi * np.cumsum(hondo + 105 * np.exp(-t * 34)) / SR
    return _cola((np.sin(fase) * np.exp(-t * largo) + .12 * np.exp(-t * 300)) * fuerza * .8, .03)


def _soplo(dura: float, banda, tipo: str, cae: float, semilla: int) -> np.ndarray:
    t = _t(dura)
    return _cola(_pasa(np.random.default_rng(abs(semilla)).standard_normal(len(t)), tipo, banda) * np.exp(-t * cae), .01)


def palmas(fuerza: float, n: int) -> np.ndarray:
    x = np.zeros(int(.26 * SR))
    for k, (s, g) in enumerate(((0, .5), (.011, .6), (.023, 1))):
        y = _soplo(.2, [900, 5200], "band", 26 if k == 2 else 130, n * 5 + k)
        a = int(s * SR)
        x[a:a + len(y)] += y[: len(x) - a] * g
    return x * fuerza * .5


def chasquido(fuerza: float, n: int) -> np.ndarray:
    return _soplo(.12, [1500, 4200], "band", 55, n) * fuerza * .9


def platillo(fuerza: float, n: int, abierto: bool = False) -> np.ndarray:
    return _soplo(.30 if abierto else .06, 7800, "high", 11 if abierto else 62, n) * fuerza * .26


def maraca(fuerza: float, n: int) -> np.ndarray:
    x = _soplo(.09, [4200, 11000], "band", 38, n)
    return x * np.clip(_t(.09) / .018, 0, 1)[: len(x)] * fuerza * .34


def tambor(fuerza: float, n: int) -> np.ndarray:
    """Un tambor grande, de sala: piel honda y mucho aire."""
    t = _t(1.3)
    x = np.sin(2 * np.pi * np.cumsum(58 + 46 * np.exp(-t * 18)) / SR) * np.exp(-t * 4.2) + .3 * _pasa(np.random.default_rng(n).standard_normal(len(t)), "low", 900) * np.exp(-t * 16)
    return _cola(np.tanh(x * 1.5) * fuerza * .62, .05)


# ---------- La pieza ----------

class _Mesa:
    """Dos buses: lo que suena seco y lo que va a la sala."""

    def __init__(self, total: float):
        self.n = int(round(total * SR))
        self.seco, self.sala = np.zeros((self.n, 2)), np.zeros((self.n, 2))

    def toca(self, x: np.ndarray, en: float, sala: float = .25, lado: float = 0.0) -> None:
        a = int(round(en * SR))
        if a < 0 or a >= self.n:
            return
        x = x[: self.n - a]
        if x.ndim == 1:
            x = np.stack([x * np.sqrt((1 - lado) / 2), x * np.sqrt((1 + lado) / 2)], 1) * 1.2
        self.seco[a:a + len(x)] += x
        self.sala[a:a + len(x)] += x * sala

    def suma(self, largo: float, brillo: float) -> np.ndarray:
        rng, t = np.random.default_rng(3), _t(largo)
        ir = rng.standard_normal((len(t), 2)) * (np.exp(-t * 6.9 / largo) * np.clip(t / .012, 0, 1))[:, None]
        ir = _pasa(_pasa(ir, "low", brillo), "high", 180)
        ir /= np.sqrt((ir ** 2).sum(0)).max()
        return self.seco + np.stack([fftconvolve(self.sala[:, c], ir[:, c])[: self.n] for c in (0, 1)], 1)


def _voces(tono: int, acorde: tuple[int, str], cerca: float) -> list[int]:
    """Las notas de un acorde, en la inversión que queda más cerca de `cerca`: las voces no saltan."""
    grado, clase = acorde
    fuera = []
    for s in CLASES[clase]:
        m = tono + (grado + s)
        while m < cerca - 6:
            m += 12
        while m > cerca + 6:
            m -= 12
        fuera.append(m)
    return sorted(set(fuera))


def componer(direccion: str, total: float, compas: tuple[float, float], cortes: list[float], firma: float, ultima: float, semilla: str = "") -> np.ndarray:
    """`cortes`: los segundos en que cambia el plano. `firma`: donde entra la marca, que cae en el primer tiempo de un compás.
    `ultima`: el final de la última palabra; ahí llega el acorde final."""
    tempo, fase = compas
    s, h = zlib.crc32(semilla.encode("utf-8")), 60 / tempo
    vuelta, tono = VUELTAS[direccion][s % 3], TONOS[direccion] + (s >> 4) % 7
    dibujo = (s >> 8) % 3
    medio = h / 2
    uno = fase + round((firma - fase) / medio) * medio  # el «uno» del compás de la firma: lo demás se cuenta desde él
    primero = -int(np.ceil(uno / (4 * h)))
    final = uno + max(1, round((min(ultima + .1, total - 1.4) - uno) / h)) * h
    if final > total - 1.0:
        final = max(uno + h, final - h)
    mesa = _Mesa(total)

    def nivel(t: float) -> float:
        """Cuánto hay sonando: crece con cada plano y en la firma está todo."""
        if t >= uno - .02:
            return 1.0
        return .42 + .5 * sum(c <= t + .02 for c in cortes) / max(1, len(cortes))

    toca = {"premium": _premium, "tienda": _tienda, "app": _app, "testimonio": _testimonio, "lanzamiento": _lanzamiento}[direccion]
    cerca = {"premium": 62, "tienda": 64, "app": 66, "testimonio": 60, "lanzamiento": 57}[direccion]
    for b in range(primero, int((final - uno) / (4 * h)) + 1):
        acorde = vuelta[b % 4]
        toca(mesa, uno + b * 4 * h, h, _voces(tono, acorde, cerca), tono + acorde[0], b, nivel, dibujo, final, uno)
    # El final: la tónica, tocada una vez y sin cortar.
    voces = _voces(tono, (0, {"premium": "m9", "lanzamiento": "m"}.get(direccion, "9")), cerca)
    queda = total - final
    grave = tono - 12 if tono - 12 >= 28 else tono
    if direccion == "lanzamiento":
        mesa.toca(tambor(1.15, 1), final, .5)
        mesa.toca(bombo(1, 41, 2.6), final, .1)
        for m in voces:
            mesa.toca(arco(m, queda, 1.2, 2200, .02), final, .5)
    else:
        for j, m in enumerate([*voces, voces[0] + 12]):
            una = {"premium": piano, "testimonio": cuerda, "tienda": lamina, "app": electrico}[direccion]
            mesa.toca(una(m, queda, .85), final + j * (.045 if direccion in ("premium", "testimonio") else .012), .5, (j - 1.5) * .2)
            mesa.toca(arco(m, queda, .5, 1500, .05), final, .4)
        if direccion in ("tienda", "app"):
            mesa.toca(bombo(.9), final, .1)
    mesa.toca(bajo(grave, queda, .8, 0), final, .05)
    x = mesa.suma({"premium": 3.4, "tienda": .9, "app": 1.5, "testimonio": 1.8, "lanzamiento": 2.6}[direccion], {"premium": 4200, "lanzamiento": 5200}.get(direccion, 6500))
    x = _pasa(x, "high", 32)
    cola = int(min(.7, queda * .5) * SR)
    x[-cola:] *= (np.cos(np.linspace(0, np.pi, cola)) * .5 + .5)[:, None]
    x[: int(.004 * SR)] *= np.linspace(0, 1, int(.004 * SR))[:, None]
    # El pico se dobla en vez de recortarse, y todo queda a la misma altura: la mezcla decide cuánto se oye.
    x /= np.sqrt((x ** 2).mean()) + 1e-9
    return np.tanh(x * .13 / .9) * .9


def _entre(t: float, h: float, ini: float, fin: float, uno: float, firma_calla: float = 0.0) -> bool:
    """Si una nota en `t` cabe: dentro del video, antes del acorde final y fuera del silencio que precede a la firma."""
    return t >= ini - .01 and t < fin - .02 and not (uno - firma_calla - .01 <= t < uno - .01)


def _premium(m, t0, h, voces, raiz, b, nivel, dibujo, fin, uno):
    ok = lambda t, calla=0.0: _entre(t, h, 0, fin, uno, calla)
    v = nivel(max(0, t0))
    if t0 + 4 * h > 0 and t0 < fin:
        a = max(0, t0)
        for n in voces:
            m.toca(arco(n - (12 if n > 64 else 0), min(4 * h, fin - a), .35 + .5 * v, 700 + 1100 * v, .9), a, .5)
        m.toca(bajo(raiz - 12 if raiz >= 42 else raiz, min(4 * h, fin - a) * .96, .35 + .3 * v, 0), a, .05)
    orden = [(0, 0), (1, 2), (1.5, 1), (2.5, 3), (3, 2)] if dibujo == 0 else [(0, 2), (.5, 1), (1.5, 0), (2, 3), (3.5, 1)] if dibujo == 1 else [(0, 0), (.75, 1), (1.5, 2), (2.25, 3), (3, 1)]
    for k, (cuando, cual) in enumerate(orden[: 3 if v < .55 else 5]):
        t = t0 + cuando * h
        if ok(t):
            m.toca(piano(voces[cual % len(voces)] + (12 if cual >= len(voces) or (v > .7 and k == 3) else 0), 3.5 * h, .45 + .4 * v - .05 * k), t, .45, (cual - 1.5) * .28)
    if v > .6:
        for q in (0, 2):
            if ok(t0 + q * h, h):
                m.toca(bombo(.42 * v, 44, 5.5), t0 + q * h, .15)
    if v >= 1:
        for q in range(8):
            if ok(t0 + q * h / 2):
                m.toca(maraca(.18 + .1 * (q % 2), q), t0 + q * h / 2, .3, .3)


def _tienda(m, t0, h, voces, raiz, b, nivel, dibujo, fin, uno):
    ok = lambda t, calla=.0: _entre(t, h, 0, fin, uno, calla)
    v = nivel(max(0, t0 + h))
    linea = [(0, 0, .7), (.75, 0, .3), (1.5, 12, .4), (2, 0, .5), (2.75, 7, .3), (3.5, 10 if dibujo else 12, .35)]
    for cuando, sube, largo in linea:
        t = t0 + cuando * h
        if ok(t, h * .9):
            m.toca(bajo((raiz - 12 if raiz >= 46 else raiz) + sube, largo * h, .8, .5), t, .03)
    for q in range(4):
        t = t0 + q * h
        if ok(t, h * .9):
            m.toca(bombo(.85 if q in (0, 2) or v > .7 else .0, 50, 9), t, .04)
            if q in (1, 3):
                m.toca(palmas(.55 + .3 * v, b * 4 + q), t, .22)
        for o in (0, .5) if v < .7 else (0, .25, .5, .75):
            if ok(t + o * h, h * .5):
                m.toca(platillo(.9 if o == .5 else .5, int(q * 4 + o * 4), o == .5 and q == 3), t + o * h, .06, .25)
    golpes = ([0, .75, 1.5, 2.5, 3.25], [0, .5, 1.5, 2.25, 3], [.5, 1, 1.75, 2.5, 3.5])[dibujo]
    for k, cuando in enumerate(golpes):
        t = t0 + cuando * h
        if ok(t):
            m.toca(lamina(voces[(k * 2 + b) % len(voces)] + 12, h, .75), t, .22, -.35)
            if k % 2 == 0:
                for n in voces:
                    m.toca(cuerda(n, .22, .34, .9), t, .1, .4)
    if v > .75:  # la sección responde arriba
        for cuando in (1.5, 2):
            if ok(t0 + cuando * h):
                for n in voces:
                    m.toca(arco(n + 12, .14, .9, 3400, .02), t0 + cuando * h, .25)


def _app(m, t0, h, voces, raiz, b, nivel, dibujo, fin, uno):
    ok = lambda t, calla=.0: _entre(t, h, 0, fin, uno, calla)
    v = nivel(max(0, t0 + h))
    a = max(0, t0)
    if a < min(fin, t0 + 4 * h):
        for n in voces:
            m.toca(arco(n - 12, min(t0 + 4 * h, fin) - a, .4 + .25 * v, 900 + 700 * v, .25), a, .35)
    paso = ([0, 2, 1, 3, 2, 1, 3, 2], [0, 1, 2, 3, 0, 2, 1, 3], [3, 1, 2, 0, 3, 2, 1, 2])[dibujo]
    for k, cual in enumerate(paso):
        t = t0 + k * h / 2
        if ok(t):
            m.toca(electrico(voces[cual % len(voces)] + (12 if cual >= len(voces) else 0), h * .45, .5 + (.18 if k % 4 == 0 else 0)), t, .3, .3 * (-1) ** k)
            if v > .6 and k % 2:
                m.toca(lamina(voces[(cual + 1) % len(voces)] + 12, h, .34 * v), t + h * .25, .35, -.4)
    for cuando, largo in ((0, .9), (1.5, .4), (2.5, .9)):
        t = t0 + cuando * h
        if ok(t, h * .9):
            m.toca(bajo(raiz - 12 if raiz >= 46 else raiz, largo * h, .65, .15), t, .03)
            if v > .5:
                m.toca(bombo(.62, 49, 9), t, .05)
    for q in range(8):
        t = t0 + q * h / 2
        if ok(t, h * .9):
            if q in (2, 6):
                m.toca(chasquido(.5, q), t, .3, .1)
            if v > .7:
                m.toca(maraca(.45 if q % 2 else .25, q), t, .1, .35)


def _testimonio(m, t0, h, voces, raiz, b, nivel, dibujo, fin, uno):
    ok = lambda t, calla=.0: _entre(t, h, 0, fin, uno, calla)
    v = nivel(max(0, t0 + h))
    graves = raiz - 12 if raiz >= 52 else raiz
    dedos = ([0, None, 2, 1, 3, None, 2, 1], [0, 2, None, 1, 3, 2, None, 1], [0, None, 1, 2, None, 3, 1, 2])[dibujo]
    for k, cual in enumerate(dedos):
        t = t0 + k * h / 2 + (.012 if k % 2 else 0)
        if cual is not None and ok(t) and (v > .5 or k % 2 == 0):
            m.toca(cuerda(voces[cual % len(voces)] + (12 if cual >= len(voces) else 0), 2.2 * h, .5 + .12 * (k == 0) + .08 * v, .42), t, .25, .25)
    for q in (0, 2):
        if ok(t0 + q * h):
            m.toca(cuerda(graves + (7 if q and dibujo else 0), 2.4 * h, .75, .25), t0 + q * h, .15, -.2)
    a = max(0, t0)
    if v > .55 and a < min(fin, t0 + 4 * h):
        for n in voces:
            m.toca(arco(n, min(t0 + 4 * h, fin) - a, .22 + .3 * v, 1300, .8), a, .45)
    if v > .75:
        for q in range(8):
            if ok(t0 + q * h / 2, h):
                m.toca(maraca(.34 if q % 2 else .18, q), t0 + q * h / 2, .15, .35)
        for q in (0, 2):
            if ok(t0 + q * h, h):
                m.toca(bombo(.4, 52, 9), t0 + q * h, .1)
    if v >= 1:
        for k, cual in enumerate((3, 2, 1)):
            if ok(t0 + (1 + k) * h):
                m.toca(piano(voces[cual % len(voces)] + 12, 2 * h, .5), t0 + (1 + k) * h, .4, -.3)


def _lanzamiento(m, t0, h, voces, raiz, b, nivel, dibujo, fin, uno):
    calla = h  # el silencio de antes de la firma
    ok = lambda t, c=calla: _entre(t, h, 0, fin, uno, c)
    v = nivel(max(0, t0 + h))
    hondo = raiz - 12 if raiz >= 44 else raiz
    for q in range(16):
        t = t0 + q * h / 4
        if ok(t) and (q % 4 or v > .5 or q % 8 == 0):
            m.toca(bajo(hondo + (12 if q % (8, 6, 7)[dibujo] == 5 else 0), h * .2, (.72 if q % 4 == 0 else .46), .35 + .6 * v), t, .06)
    for cuando in ([0, 1.5, 2.5], [0, .75, 1.5, 3], [0, 2, 2.75, 3.5])[dibujo]:
        if ok(t0 + cuando * h):
            m.toca(tambor(.65 + .35 * v, int(cuando * 4)), t0 + cuando * h, .4, -.15)
    if v > .6:
        for q in range(4):
            if ok(t0 + q * h):
                m.toca(bombo(.75, 45, 7), t0 + q * h, .06)
                m.toca(platillo(.8, q, True), t0 + (q + .5) * h, .12, .3)
    a, z = max(0, t0), min(t0 + 4 * h, fin, uno - calla if t0 < uno else fin)
    if z > a + .1:
        for n in voces:
            m.toca(arco(n, z - a - .05, .45 + .5 * v, 700 + 1900 * v, .12 if b % 2 else .5), a, .45)
        if v > .55:
            for q in range(8):
                if ok(t0 + q * h / 2):
                    m.toca(arco(voces[q % len(voces)] + 12, .09, .8 * v, 3200, .01), t0 + q * h / 2, .3, 0)
    if t0 < uno <= t0 + 4 * h + .02:  # sube hacia la firma y se corta en seco
        t = _t(min(4 * h, uno - max(0, t0)) - .05)
        x = _pasa(np.random.default_rng(9).standard_normal((len(t), 2)), "band", [500, 6000]) * ((t / t[-1]) ** 2.6)[:, None] * .16
        m.toca(_cola(x, .02), max(0, t0), .3)
