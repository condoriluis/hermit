"""tonada.py — la música propia de cada tema, escrita para lo que dura el video y no repetida en bucle.

Se compone cada vez, con la semilla del video: su tono, sus acordes, su motivo y sus variaciones. Va por partes (abre, crece, toma
aire, llega arriba y cierra con su último acorde sonando) y las partes cambian donde cambia lo que se cuenta: `cortes` son los
golpes en que el video pasa a otra cosa. Solo numpy: nada se descarga ni se pide a un servicio.

    audio = componer("viaje", semilla="lago", pulso=104, golpes=72, cortes=[8, 20, 36, 60])     # (muestras, 2), 48 kHz
"""
import random
import wave
from functools import cache
from pathlib import Path

import numpy as np

SR = 48000
MAYOR, MENOR = (0, 2, 4, 5, 7, 9, 11), (0, 2, 3, 5, 7, 8, 10)
# Cuántos golpes lleva el compás, en qué tonos va, con qué acordes (grados de su escala, del 0 al 6) y con qué ritmos de melodía
# (golpe en que entra cada nota de dos compases, y cuánto dura).
PARTITURA = {
    "viaje": {"compas": 4, "tonos": (50, 52, 55, 57), "escala": MAYOR,
              "acordes": ((0, 4, 5, 3), (0, 2, 3, 4), (3, 0, 4, 5), (0, 5, 3, 4)),
              "motivos": (((0, 1), (1, .5), (1.5, 1), (2.5, 1.5), (5, .5), (5.5, .5), (6, 2)), ((0, 1.5), (1.5, .5), (2, 1), (3, 1), (4, 3)), ((.5, .5), (1, 1), (2, .5), (2.5, 1.5), (4.5, .5), (5, 1), (6, 1.5)))},
    "familia": {"compas": 3, "tonos": (53, 55, 58, 48), "escala": MAYOR,
                "acordes": ((0, 5, 3, 4), (0, 2, 3, 0), (3, 4, 2, 5), (0, 3, 1, 4)),
                "motivos": (((0, 2), (2, 1), (3, 3)), ((0, 1), (1, 1), (2, 1), (3, 2), (5, 1)), ((0, 1.5), (1.5, .5), (2, 1), (3, 2.5)))},
    "evento": {"compas": 4, "tonos": (50, 48, 52, 45), "escala": MENOR,
               "acordes": ((0, 5, 2, 6), (0, 3, 5, 4), (5, 6, 0, 0), (0, 2, 5, 6)),
               "motivos": (((0, 3), (3, 1), (4, 4)), ((0, 2), (2, 2), (4, 3), (7, 1)), ((0, 1.5), (1.5, .5), (2, 2), (4, 1.5), (5.5, .5), (6, 2)))},
    "producto": {"compas": 4, "tonos": (45, 47, 52, 50), "escala": MENOR,
                 "acordes": ((0, 0, 5, 3), (5, 6, 0, 2), (0, 3, 5, 6)),
                 "motivos": (((0, .5), (.75, .5), (1.5, .5), (4, .5), (4.75, .5), (5.5, .5), (7, .5)), ((.5, .5), (1.25, .5), (2, .5), (3.5, .5), (4.5, .5), (6, .5)))},
    "deporte": {"compas": 4, "tonos": (41, 43, 45, 40), "escala": MENOR,
                "acordes": ((0, 0, 5, 6), (0, 5, 3, 4), (0, 2, 5, 4)),
                "motivos": (((0, .5), (.75, .5), (1.5, .75), (3, .5), (4, .5), (4.75, .5), (5.5, 1.5)), ((0, 1), (1.5, .5), (2, .5), (2.5, .5), (4, 1), (5.5, .5), (6, 1)))},
}


def hz(nota: float) -> float:
    return 440.0 * 2 ** ((nota - 69) / 12)


def _t(dur: float) -> np.ndarray:
    return np.arange(int(dur * SR)) / SR


def _orillas(x: np.ndarray, entra: float = .003, sale: float = .02) -> np.ndarray:
    """Sin clics: cada nota nace y muere en cero."""
    a, b = min(len(x) // 2, max(1, int(entra * SR))), min(len(x) // 2, max(1, int(sale * SR)))
    x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def filtro(x: np.ndarray, bajo: float = 0, alto: float = 0, pendiente: float = 2) -> np.ndarray:
    """Quita lo que está bajo `bajo` y sobre `alto` (Hz), con una caída suave."""
    F = np.fft.rfft(x, axis=0)
    f = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1e-3)
    g = np.ones_like(f)
    if bajo:
        g /= np.sqrt(1 + (bajo / f) ** (2 * pendiente))
    if alto:
        g /= np.sqrt(1 + (f / alto) ** (2 * pendiente))
    return np.fft.irfft(F * (g[:, None] if x.ndim == 2 else g), len(x), axis=0)


# ---------- Los instrumentos: cada uno, una suma de parciales que se apagan a su manera ----------

@cache
def cuerda(nota: float, dur: float, brillo: float = 1.0) -> np.ndarray:
    """Cuerda pulsada, de guitarra: los agudos se apagan antes, y el golpe del dedo."""
    f, t = hz(nota), _t(dur)
    x = np.zeros_like(t)
    for n in range(1, 22):
        fn = f * n * np.sqrt(1 + 0.00012 * n * n)
        if fn > 9000:
            break
        a = np.sin(np.pi * n * 0.19) / n ** (1.25 / brillo)
        x += a * np.exp(-t * (1.5 + 0.55 * n) * (f / 200) ** 0.45) * np.sin(2 * np.pi * fn * t + n)
    r = np.random.default_rng(int(nota * 10)).standard_normal(len(t)) * np.exp(-t * 320) * 0.12
    return _orillas(x + filtro(r, 900, 5200), .0015, min(.08, dur / 4))


@cache
def piano(nota: float, dur: float, suave: float = 1.0) -> np.ndarray:
    """Piano de fieltro: tres cuerdas apenas desafinadas, sin el filo del martillo."""
    f, t = hz(nota), _t(dur)
    x = np.zeros_like(t)
    for n in range(1, 13):
        fn = f * n * np.sqrt(1 + 0.0004 * n * n)
        if fn > 7000:
            break
        a = np.exp(-0.62 * suave * (n - 1)) * (1 if n % 7 else .3)
        for d, g in ((0, 1), (.0006, .6), (-.0005, .6)):
            x += a * g * np.exp(-t * (0.75 + 0.42 * n) * (f / 260) ** 0.55) * np.sin(2 * np.pi * fn * (1 + d) * t + n * 1.3)
    r = np.random.default_rng(int(nota)).standard_normal(len(t)) * np.exp(-t * 90) * 0.05
    return _orillas(x * 0.5 + filtro(r, 120, 900), .004, min(.16, dur / 3))


@cache
def campana(nota: float, dur: float) -> np.ndarray:
    f, t = hz(nota), _t(dur)
    x = sum(a * np.exp(-t * k) * np.sin(2 * np.pi * f * r * t) for r, a, k in ((1, 1, 3.2), (2.76, .3, 6), (4.0, .22, 7), (5.4, .1, 12)))
    return _orillas(x, .001, min(.1, dur / 3))


@cache
def marimba(nota: float, dur: float) -> np.ndarray:
    f, t = hz(nota), _t(dur)
    x = np.exp(-t * 9) * np.sin(2 * np.pi * f * t) + .34 * np.exp(-t * 22) * np.sin(2 * np.pi * f * 3.93 * t) + .1 * np.exp(-t * 60) * np.sin(2 * np.pi * f * 9.2 * t)
    return _orillas(x, .0012, .02)


@cache
def arcos(nota: float, dur: float, brillo: float = 1.0, entra: float = .5) -> np.ndarray:
    """Un grupo de cuerdas (estéreo): seis voces con su vibrato y su desafinado, a los lados."""
    t = _t(dur)
    r = np.random.default_rng(int(nota * 7))
    fuera = np.zeros((len(t), 2))
    for v in range(6):
        f = hz(nota) * (1 + (r.random() - .5) * .007)
        fase = 2 * np.pi * f * (t + .0035 / (2 * np.pi * 5) * np.sin(2 * np.pi * (4.6 + r.random()) * t + r.random() * 6) * np.minimum(1, t / .7))
        x = np.zeros_like(t)
        for n in range(1, 15):
            if f * n > 7500:
                break
            x += np.sin(n * fase + r.random() * 6) / n ** (1.0 + .75 / brillo)
        p = v / 5
        fuera += x[:, None] * np.array([np.cos(p * np.pi / 2), np.sin(p * np.pi / 2)])
    env = np.minimum(1, t / max(.01, entra)) ** 1.4
    cola = min(.6, dur * .35)
    env *= np.clip((dur - t) / cola, 0, 1) ** 1.2
    return fuera * env[:, None] / 5


@cache
def bajo(nota: float, dur: float, tipo: str = "redondo") -> np.ndarray:
    f, t = hz(nota), _t(dur)
    if tipo == "ocho":  # el grave largo que resbala al entrar
        fase = 2 * np.pi * np.cumsum(f * (1 + 1.1 * np.exp(-t * 42))) / SR
        x = np.tanh(2.1 * np.sin(fase) * np.exp(-t * 1.5)) + .16 * np.sin(2 * fase) * np.exp(-t * 6)
        return _orillas(x, .002, min(.08, dur / 3))
    x = sum(np.sin(2 * np.pi * f * n * t) / n ** 2.1 * np.exp(-t * (.9 + n * .9)) for n in range(1, 8))
    return _orillas(x, .005, min(.06, dur / 3))


@cache
def metal(nota: float, dur: float) -> np.ndarray:
    """El golpe de metales y sintetizador de `deporte`."""
    t = _t(dur)
    x = np.zeros_like(t)
    for d in (-.006, 0, .007):
        f = hz(nota) * (1 + d)
        for n in range(1, 18):
            if f * n > 8000:
                break
            x += np.sin(2 * np.pi * f * n * t + n * d * 90) / n * np.exp(-t * (.5 + n * .55))
    return _orillas(np.tanh(x * .7), .004, min(.07, dur / 3))


def _ruido(dur: float, s: int) -> np.ndarray:
    return np.random.default_rng(s).standard_normal(int(dur * SR))


@cache
def bombo(tipo: str) -> np.ndarray:
    t = _t(.42 if tipo != "hondo" else .9)
    alto, base, cae, dura = {"suave": (70, 52, 30, 11), "seco": (150, 50, 42, 11), "duro": (230, 47, 46, 8.5), "hondo": (60, 44, 14, 4.6)}[tipo]
    x = np.sin(2 * np.pi * np.cumsum(base + alto * np.exp(-t * cae)) / SR) * np.exp(-t * dura)
    if tipo in ("duro", "seco"):
        x = np.tanh(x * 1.6) + filtro(_ruido(len(t) / SR, 3)[:len(t)] * np.exp(-t * 400), 1500) * .25
    return _orillas(x, .001, .03)


@cache
def caja(tipo: str) -> np.ndarray:
    t = _t(.34)
    r = _ruido(.34, 11)[:len(t)]
    if tipo == "palmas":
        env = sum(np.where(t > d, np.exp(-(t - d) * k), 0) for d, k in ((0, 170), (.011, 170), (.023, 26)))
        return _orillas(filtro(r * env, 850, 6500) * .9, .001, .03)
    if tipo == "chasquido":
        return _orillas(filtro(r * np.exp(-t * 75), 1700, 7200) + .25 * np.sin(2 * np.pi * 1850 * t) * np.exp(-t * 130), .0008, .02)
    if tipo == "aro":
        return _orillas(np.sin(2 * np.pi * 820 * t) * np.exp(-t * 70) + .5 * np.sin(2 * np.pi * 1730 * t) * np.exp(-t * 95) + filtro(r, 2000) * np.exp(-t * 160) * .3, .0008, .02)
    cuerpo = np.sin(2 * np.pi * np.cumsum(185 + 110 * np.exp(-t * 60)) / SR) * np.exp(-t * 19)
    return _orillas(np.tanh(1.5 * (cuerpo * .8 + filtro(r, 1400, 9500) * np.exp(-t * 17) * .75)), .0008, .03)


@cache
def platillo(tipo: str, s: int = 0) -> np.ndarray:
    dur, k, bajo_ = {"cerrado": (.07, 75, 7000), "abierto": (.32, 13, 6000), "sacude": (.1, 34, 4200), "choca": (2.6, 1.7, 3000)}[tipo]
    t = _t(dur)
    x = filtro(_ruido(dur, 20 + s)[:len(t)], bajo_, 15000) * np.exp(-t * k)
    if tipo == "sacude":  # va y vuelve: no empieza de golpe
        x *= np.minimum(1, t / .022)
    return _orillas(x, .001 if tipo != "sacude" else .006, .02)


@cache
def timbal(nota: float) -> np.ndarray:
    t = _t(1.6)
    f = hz(nota)
    return _orillas(sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * k) for r, a, k in ((1, 1, 3), (1.5, .5, 4), (1.99, .3, 5.5))) + filtro(_ruido(1.6, 5)[:len(t)], 80, 500) * np.exp(-t * 40) * .6, .002, .1)


def sube(dur: float, s: int = 0) -> np.ndarray:
    """Aire que crece hasta el golpe que sigue."""
    t = _t(dur)
    r = _ruido(dur, 70 + s)[:len(t)]
    k = t / dur
    return _orillas((filtro(r, 400, 1800) * (1 - k) + filtro(r, 2500, 9000) * k) * k ** 2.6, .02, .012)


# ---------- La mesa ----------

class Mesa:
    def __init__(self, dur: float, azar: random.Random):
        self.n = int(dur * SR)
        self.azar = azar
        self.pistas: dict[str, np.ndarray] = {}

    def pon(self, pista: str, x: np.ndarray, t: float, fuerza: float = 1.0, lado: float = 0.0, suelto: float = 0.0) -> None:
        """Una nota en su pista, en el segundo `t`. `suelto`: cuánto se adelanta o atrasa, como una mano."""
        t = max(0.0, t + self.azar.uniform(-suelto, suelto))
        i = int(t * SR)
        if i >= self.n:
            return
        b = self.pistas.setdefault(pista, np.zeros((self.n, 2)))
        x = x[:self.n - i]
        if x.ndim == 1:
            a = (lado + 1) * np.pi / 4
            x = x[:, None] * np.array([np.cos(a), np.sin(a)]) * 1.2
        b[i:i + len(x)] += x * fuerza


def sala(x: np.ndarray, cola: float, s: int = 0) -> np.ndarray:
    """La reverberación: una sala inventada, distinta a cada lado."""
    n = int(cola * 1.4 * SR)
    t = np.arange(n) / SR
    r = np.random.default_rng(900 + s).standard_normal((n, 2)) * (10 ** (-3 * t / cola))[:, None]
    r[:int(.012 * SR)] *= np.linspace(0, 1, int(.012 * SR))[:, None]
    r = filtro(r, 260, 5200)
    r /= np.sqrt((r ** 2).sum(axis=0))
    m = 1 << (len(x) + n - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * np.fft.rfft(r, m, axis=0), m, axis=0)[:len(x)]


def partes(compases: int, cortes: list[float], compas: int) -> list[tuple[int, int, str]]:
    """Las partes de la música en compases, con sus cambios donde cambia el video: (desde, hasta, cuál)."""
    fin = max(1, compases - 2)  # los dos últimos: el acorde final y lo que tarda en irse
    if compases <= 6:
        return [(0, max(1, fin - 1), "crece"), (max(1, fin - 1), fin, "arriba"), (fin, compases, "cierra")] if fin > 1 else [(0, fin, "crece"), (fin, compases, "cierra")]
    en = sorted({round(c / compas) for c in cortes if 0 < round(c / compas) < fin})

    def cerca(parte: float, desde: int, hasta: int) -> int:
        ideal = round(parte * fin)
        libres = [c for c in en if desde <= c <= hasta]
        return min([*(c for c in libres if abs(c - ideal) <= max(1, fin * .12)), ideal], key=lambda c: (c not in libres, abs(c - ideal)))
    a = min(max(1, cerca(.16, 1, fin - 4)), fin - 4)
    c = min(max(a + 2, cerca(.66, a + 2, fin - 1)), fin - 1)
    b = min(max(a + 1, c - (2 if fin >= 14 else 1)), c - 1)
    return [(0, a, "abre"), (a, b, "crece"), (b, c, "aire"), (c, fin, "arriba"), (fin, compases, "cierra")]


def componer(tema: str, semilla: str, pulso: float, golpes: float, cortes: list[float] = (), partes_=None) -> np.ndarray:
    """La música de un video de `golpes` golpes a `pulso` por minuto, en muestras estéreo a 48 kHz, pareja y sin pasar de 0,9."""
    p = PARTITURA[tema]
    azar = random.Random(f"{tema}/{semilla}")
    seg = 60 / pulso
    compas = p["compas"]
    dur = golpes * seg
    compases = max(3, int(np.ceil(golpes / compas - 1e-6)))
    tono = azar.choice(p["tonos"])
    ruedas = azar.sample(p["acordes"], 2)
    motivo = azar.choice(p["motivos"])
    otro = azar.choice([m for m in p["motivos"] if m is not motivo])
    m = Mesa(dur, azar)
    forma = partes_ or partes(compases, list(cortes), compas)
    grado = lambda g: tono + 12 * (g // 7) + p["escala"][g % 7]  # noqa: E731
    acorde = lambda g, mas=(): [grado(g), grado(g + 2), grado(g + 4), *(grado(g + x) for x in mas)]  # noqa: E731
    # El dibujo del motivo, en pasos de la escala desde la nota del acorde: es el mismo en todo el video, y se contesta.
    pasos = [azar.choice((0, 2, 4)) if k in (0, len(motivo) - 1) else azar.choice((0, 1, 2, 3, 4, 5)) for k in range(len(motivo))]
    pasos_otro = [azar.choice((0, 2, 4, 5)) for _ in otro]

    de = lambda c: next((x for x in forma if x[0] <= c < x[1]), forma[-1])  # noqa: E731
    for c in range(compases):
        desde, hasta, cual = de(c)
        t0 = c * compas * seg
        k = c - desde
        ultimo = c == hasta - 1
        g = ruedas[1 if cual in ("aire", "arriba") and tema != "producto" else 0][k % len(ruedas[0])]
        if cual == "cierra":
            if c == desde:
                _final(tema, m, tono, p, t0, dur, azar)
            continue
        fuerza = {"abre": .62, "crece": .78 + .14 * k / max(1, hasta - desde), "aire": .5, "arriba": 1.0}[cual]
        _compas(tema, m, dict(t0=t0, seg=seg, compas=compas, c=c, k=k, cual=cual, ultimo=ultimo, g=g, fuerza=fuerza, tono=tono), acorde, grado, azar)
        # La melodía va de dos en dos compases: el motivo, y su respuesta con otro final.
        if cual in ("crece", "arriba", "abre") and not (cual == "abre" and tema in ("evento", "familia") and k == 0) and k % 2 == 0:
            tema_, pasos_ = (otro, pasos_otro) if (k // 2) % 4 == 2 else (motivo, pasos)
            gs = [g, ruedas[1 if cual == "arriba" and tema != "producto" else 0][(k + 1) % len(ruedas[0])]]
            for j, (cuando, dura) in enumerate(tema_):
                if cuando >= compas * (1 if ultimo else 2):
                    continue
                base = gs[int(cuando // compas)]
                paso = pasos_[j] + (1 if (k // 2) % 2 and j == len(tema_) - 1 else 0)
                _melodia(tema, m, grado(base + paso), t0 + cuando * seg, dura * seg, fuerza, cual, azar)
        if ultimo and cual in ("aire", "crece") and tema in ("deporte", "producto", "evento"):
            m.pon("aire", sube(compas * seg * .98, c), t0, .34 if tema != "deporte" else .5)
    return _mezcla(tema, m, seg, dur)


def _compas(tema, m, q, acorde, grado, azar):
    """El acompañamiento de un compás."""
    t0, seg, k, cual, ultimo, g, fu, tono = (q[x] for x in ("t0", "seg", "k", "cual", "ultimo", "g", "fuerza", "tono"))
    c = q["c"]
    lleno, aire = cual == "arriba", cual == "aire"
    if tema == "viaje":
        notas = [*acorde(g), grado(g + 7), grado(g + 9)]
        dibujo = ((0, 3, 1, 4, 2, 3, 1, 4), (0, 2, 3, 1, 4, 3, 2, 1))[(k // 4) % 2]
        for j in range(8):
            if aire and j % 2:
                continue
            m.pon("cuerdas", cuerda(notas[dibujo[j]] + (0 if j else 0), 1.5, 1.05 if lleno else .9), t0 + j * seg / 2, (.5 if j % 4 else .68) * fu, -.28, .006)
        if cual in ("crece", "arriba"):
            for j, d in ((0, 1.6), (1.5, .8), (2.5, .9), (3.5, .4)):  # rasgueo: las cuerdas no suenan a la vez
                for n, nota in enumerate(acorde(g)):
                    m.pon("cuerdas", cuerda(nota + 12, d, 1.15), t0 + j * seg + n * .012, .3 * fu, .34, .004)
        if not aire:
            for j, nota in ((0, g), (1.5, g), (2, g + 4), (3, g)) if lleno else ((0, g), (2, g)):
                m.pon("bajo", bajo(grado(nota) - 12, seg * .95), t0 + j * seg, .62 * fu)
        for n in acorde(g, (8,)):
            m.pon("fondo", arcos(n + 12, seg * 4 + .5, .7, .5), t0, .075 * (1.3 if lleno or aire else .8))
        for j in range(4):
            if cual != "aire" and (lleno or j in (0, 2)):
                m.pon("golpes", bombo("suave"), t0 + j * seg, .85 * fu)
            if (cual == "arriba" or (cual == "crece" and k >= 2)) and j in (1, 3):
                m.pon("golpes", caja("palmas"), t0 + j * seg, .36 * fu, .1, .004)
        for j in range(8):
            if cual != "abre" or k:
                m.pon("golpes", platillo("sacude", j % 3), t0 + j * seg / 2 - .018, (.2 if j % 2 else .11) * fu, .4, .004)
        if ultimo and cual == "crece":
            for j in range(4):
                m.pon("golpes", timbal(tono - 5 + j), t0 + (3 + j / 4) * seg, .2 + .06 * j)
    elif tema == "familia":
        a = acorde(g, (8,))
        m.pon("piano", piano(a[0] - 12 if a[0] > 52 else a[0], seg * 3.4), t0, .62 * fu, -.2, .008)
        for j, ns in ((1, a[1:3]), (2, a[1:4] if lleno else a[1:3])):
            for n in ns:
                m.pon("piano", piano(n, seg * 1.7, 1.15), t0 + j * seg, .3 * fu, -.06, .01)
        if lleno or (cual == "crece" and k >= 2):
            for n in a:
                m.pon("fondo", arcos(n + 12, seg * 3 + .7, .6, .8), t0, .1 * fu)
        if lleno:
            for j in range(6):
                m.pon("campanas", campana([a[0], a[1], a[2], a[0] + 12, a[2], a[1]][j] + 24, 1.4), t0 + j * seg / 2, .055, .45, .006)
            m.pon("golpes", platillo("sacude", 1), t0 + seg, .08, .3)
            m.pon("golpes", platillo("sacude", 2), t0 + 2 * seg, .08, .3)
        if cual in ("crece", "arriba"):
            m.pon("bajo", bajo(grado(g) - 12, seg * 2.8), t0, .36 * fu)
    elif tema == "evento":
        a = acorde(g)
        for n in (*a, a[0] + 12):
            m.pon("fondo", arcos(n, seg * 4 + .8, 1.0 if lleno else .7, .7), t0, (.2 if lleno else .13) * (1 if cual != "abre" else .8))
        arpegio = [a[0], a[2], a[0] + 12, a[1] + 12, a[2] + 12, a[1] + 12, a[0] + 12, a[2]]
        for j in range(8):
            m.pon("piano", piano(arpegio[j] + (12 if lleno else 0), seg * 1.6, .95), t0 + j * seg / 2, (.42 if j == 0 else .25) * fu, .16, .007)
        m.pon("bajo", bajo(grado(g) - (12 if grado(g) > 42 else 0), seg * 3.8), t0, .5 * fu)
        if cual == "crece" and k >= 2 or lleno:
            m.pon("golpes", bombo("hondo"), t0, .8 * fu)
            m.pon("golpes", bombo("hondo"), t0 + 2.5 * seg, .42 * fu)
        if lleno:
            for j in (1, 3):
                m.pon("golpes", caja("palmas"), t0 + j * seg, .16)
            for j in range(8):
                m.pon("golpes", platillo("cerrado", j % 4), t0 + j * seg / 2, .06 if j % 2 else .035, .3)
            if k == 0:
                m.pon("golpes", platillo("choca"), t0, .22)
        if ultimo and cual in ("crece", "aire"):
            for j in range(8):
                m.pon("golpes", timbal(tono - 12), t0 + (2 + j / 4) * seg, .1 + .045 * j)
    elif tema == "producto":
        a = acorde(g, (6,))
        for j, n in ((0, 0), (.75, 2), (1.5, 1), (2.25, 3), (3, 2), (3.5, 1)):
            if not (aire and j in (.75, 2.25)):
                m.pon("marimba", marimba(a[n] + 12 + (12 if lleno and n == 3 else 0), .5), t0 + j * seg, (.5 if j == 0 else .36) * fu, -.35 if n % 2 else .35, .002)
        for n in a:
            m.pon("fondo", arcos(n + 12, seg * 4 + .3, .55, .25), t0, .06 if not aire else .1)
        if not aire:
            for j in (0, 1, 2, 3) if cual != "abre" else (0, 2):
                m.pon("golpes", bombo("seco"), t0 + j * seg, .8 * fu)
            for j, d in ((0, .7), (1.5, .4), (2.75, .5)):
                m.pon("bajo", bajo(grado(g) - 12 if grado(g) > 40 else grado(g), seg * d + .1), t0 + j * seg, .62 * fu)
        for j in (1, 3):
            m.pon("golpes", caja("chasquido"), t0 + j * seg, .3 * fu, .12)
        if cual in ("crece", "arriba"):
            for j in range(16 if lleno else 8):
                paso = seg / 4 if lleno else seg / 2
                m.pon("golpes", platillo("cerrado", j % 5), t0 + j * paso, (.13 if j % 2 == (0 if lleno else 1) else .06) * fu * azar.uniform(.8, 1.1), .3)
        if lleno:
            m.pon("golpes", caja("aro"), t0 + 2.75 * seg, .16, -.4)
    else:
        a = acorde(g)
        raiz = grado(g) - (12 if grado(g) > 46 else 0)
        m.pon("bajo", bajo(raiz, seg * 1.6, "ocho"), t0, .85 * fu)
        if not aire:
            m.pon("bajo", bajo(raiz, seg * .7, "ocho"), t0 + 2.5 * seg, .7 * fu)
            for j in (0, 1.5, 2.5) if k % 2 else (0, .75, 2.5):
                m.pon("golpes", bombo("duro"), t0 + j * seg, .95 * fu)
        m.pon("golpes", caja("redoble"), t0 + 2 * seg, (.75 if not aire else .45) * fu)
        if lleno:
            m.pon("golpes", caja("palmas"), t0 + 2 * seg, .4)
        fino = 3 if (k % 4 == 3) else 2
        for j in range(8):
            n = fino if j in (3, 7) and cual in ("crece", "arriba") else 1
            for r in range(n):
                m.pon("golpes", platillo("cerrado", (j + r) % 5), t0 + (j / 2 + r / (2 * n)) * seg, (.2 if j % 2 == 0 else .12) * fu * (1 - .15 * r), .25)
        if cual in ("arriba", "abre") or k >= 2:
            for n in a:
                m.pon("fondo", arcos(n + 12, seg * 4 + .2, 1.5, .08), t0, .085 * fu)
        if (lleno and k % 4 == 0) or (cual == "abre" and k == 0):
            m.pon("golpes", platillo("choca", 1), t0, .3)
        if ultimo and cual != "aire":
            for j in range(4):
                m.pon("golpes", caja("redoble"), t0 + (3 + j / 4) * seg, .3 + .14 * j)


def _melodia(tema, m, nota, t, dura, fu, cual, azar):
    if tema == "viaje":
        m.pon("canta", cuerda(nota + 24, max(.7, dura * 1.7), 1.3), t, .46 * fu, .12, .005)
        if cual == "arriba":
            m.pon("canta", campana(nota + 24, max(.6, dura * 1.4)), t, .1, .3)
    elif tema == "familia":
        m.pon("canta", piano(nota + 24 if nota < 60 else nota + 12, max(.9, dura * 1.8), .85), t, .62 * fu, .18, .01)
    elif tema == "evento":
        m.pon("canta", piano(nota + 24, max(1.0, dura * 1.5), .8), t, .5 * fu, -.12, .008)
        if cual == "arriba":
            m.pon("canta", arcos(nota + 24, dura + .4, 1.1, .16), t, .3)
    elif tema == "producto":
        m.pon("canta", marimba(nota + 24, .6), t, .34 * fu, .3, .002)
        if cual == "arriba":
            m.pon("canta", campana(nota + 36, .7), t + .003, .07, -.3)
    else:
        while nota > 60:
            nota -= 12
        m.pon("canta", metal(nota + 12, max(.18, dura * .8)), t, .3 * fu, -.1)
        if cual == "arriba":
            m.pon("canta", metal(nota + 24, max(.18, dura * .7)), t, .15, .3)


def _final(tema, m, tono, p, t0, dur, azar):
    """El último acorde: llega a casa y se queda sonando hasta que acaba el video."""
    largo = max(1.2, dur - t0)
    mayor = tema != "deporte"  # también el de tono menor cierra abierto, salvo el de la cancha
    acorde = [tono, tono + 7, tono + 12, tono + 16 if mayor else tono + 15, tono + 19, tono + (26 if tema != "deporte" else 24)]
    if tema in ("viaje", "familia", "evento"):
        toca = cuerda if tema == "viaje" else piano
        for j, n in enumerate(acorde):
            m.pon("canta", toca(n + (0 if tema == "viaje" else 0), largo), t0 + j * (.05 if tema == "viaje" else .09), .5 - .03 * j, -.3 + .12 * j)
        for n in acorde[1:5]:
            m.pon("fondo", arcos(n, largo, .8, .3), t0, .12)
        m.pon("bajo", bajo(tono - (12 if tono > 45 else 0), largo), t0, .6)
        m.pon("golpes", bombo("suave" if tema != "evento" else "hondo"), t0, .8)
        if tema != "viaje":
            m.pon("campanas", campana(acorde[-1] + 12, min(3.0, largo)), t0 + .55, .1, .2)
    elif tema == "producto":
        for j, n in enumerate(acorde):
            m.pon("marimba", marimba(n + 12, .8), t0 + j * .07, .5, -.4 + .16 * j)
        for n in acorde[1:5]:
            m.pon("fondo", arcos(n + 12, largo, .6, .2), t0, .09)
        m.pon("bajo", bajo(tono - (12 if tono > 45 else 0), largo), t0, .7)
        m.pon("golpes", bombo("seco"), t0, .9)
        m.pon("golpes", caja("chasquido"), t0 + .07 * 6, .3)
    else:
        for n in acorde[:5]:
            m.pon("canta", metal(n + 12, largo), t0, .22)
        m.pon("bajo", bajo(tono - (12 if tono > 45 else 0), largo, "ocho"), t0, 1.0)
        m.pon("golpes", bombo("duro"), t0, 1.0)
        m.pon("golpes", caja("palmas"), t0, .6)
        m.pon("golpes", platillo("choca", 2), t0, .5)


# De cada pista, su volumen y cuánto va a la sala; y de la sala, cuánto dura.
MEZCLA = {
    "viaje": ({"cuerdas": (.9, .16), "canta": (1.0, .3), "bajo": (.8, 0), "fondo": (1, .4), "golpes": (.75, .1)}, 1.5),
    "familia": ({"piano": (1, .3), "canta": (1, .36), "campanas": (1, .6), "fondo": (1, .5), "bajo": (.8, 0), "golpes": (.8, .2)}, 2.2),
    "evento": ({"piano": (.9, .34), "canta": (1, .42), "fondo": (1, .5), "bajo": (.85, .02), "golpes": (.85, .22), "campanas": (1, .6), "aire": (.6, .4)}, 2.9),
    "producto": ({"marimba": (1, .16), "canta": (1, .3), "fondo": (1, .3), "bajo": (.95, 0), "golpes": (.85, .05), "aire": (.5, .2)}, 1.1),
    "deporte": ({"canta": (.9, .12), "fondo": (.9, .2), "bajo": (.9, 0), "golpes": (.95, .07), "aire": (.7, .2)}, 1.2),
}


def _mezcla(tema: str, m: Mesa, seg: float, dur: float) -> np.ndarray:
    niveles, cola = MEZCLA[tema]
    seco, sala_ = np.zeros((m.n, 2)), np.zeros((m.n, 2))
    for nombre, x in m.pistas.items():
        nivel, manda = niveles.get(nombre, (1, .1))
        if nombre not in ("bajo", "golpes"):
            x = filtro(x, 150)  # el grave es del bajo y del bombo
        if nombre == "bajo":
            x = filtro(x.mean(axis=1, keepdims=True).repeat(2, axis=1), 34)
        seco += x * nivel
        if manda:
            sala_ += x * nivel * manda
    x = seco + sala(sala_, cola, len(tema)) * 1.5
    x = filtro(x, 32, 15500)
    # Pareja: un compresor lento que junta las partes sin aplanarlas, y el techo blando.
    e = np.sqrt(np.maximum(1e-9, _corrido((x ** 2).mean(axis=1), .35)))
    x *= (np.maximum(e, 1e-4) / np.median(e[e > 1e-3]))[:, None] ** -.28
    x *= .17 / np.sqrt((x ** 2).mean())
    x = np.tanh(x * 1.05) / 1.05
    sale = min(len(x), int(.9 * SR))
    x[-sale:] *= (np.cos(np.linspace(0, np.pi / 2, sale)) ** 1.3)[:, None]
    n = int(.004 * SR)
    x[:n] *= np.linspace(0, 1, n)[:, None]
    return x * min(1.0, .9 / np.abs(x).max())


def _corrido(x: np.ndarray, s: float) -> np.ndarray:
    n = int(s * SR)
    c = np.concatenate([[0], np.cumsum(np.pad(x, (n // 2, n - n // 2), mode="edge"))])
    return (c[n:] - c[:-n])[:len(x)] / n


def guardar(x: np.ndarray, salida: Path) -> None:
    salida.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).round().astype("<i2").tobytes())
