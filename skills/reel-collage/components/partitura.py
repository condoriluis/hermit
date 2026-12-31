"""partitura.py — la música de un collage, compuesta para él: dura lo que el video y cambia donde cambia su historia.

    componer(PROYECTO / "public/musica.wav", escenas_t, datos, total)

No es un bucle: cada escena es una sección con su intensidad, la armonía avanza de principio a fin, el instrumento de la
melodía cambia con la estructura y el golpe de cada escena marcada cae con un acento. En el gancho entra ya tocando, antes de
un golpe grande calla, y acaba en la tónica. Cuerdas pellizcadas, contrabajo, clarinete, marimba y escobillas, sintetizados
aquí con numpy: no se baja ni se genera nada. La misma historia da siempre la misma música.

    python -B partitura.py efectos      # los de `assets/efectos/`: papel, cinta, tijera, sello… (ya están en el repo)
"""
import hashlib
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
# Cada estructura con su pulso, su tonalidad, su modo y su manera de acompañar.
AIRES = {
    "escalada": {"bpm": 112, "tono": 45, "acordes": ("i", "iv", "V", "i", "VI", "iv", "V", "V"), "melodia": "pizzicato", "sube": True},
    "duelo": {"bpm": 126, "tono": 50, "acordes": ("i", "VII", "VI", "V", "i", "iv", "VII", "V"), "melodia": "clarinete", "sube": False},
    "juicio": {"bpm": 92, "tono": 48, "acordes": ("i", "V", "i", "iv", "VI", "ii", "V", "i"), "melodia": "clarinete", "sube": False},
    "instructivo": {"bpm": 118, "tono": 48, "acordes": ("I", "vi", "IV", "V", "I", "iii", "IV", "V"), "melodia": "marimba", "sube": False},
}
ACORDES = {"i": (0, 3, 7), "iv": (5, 8, 12), "V": (7, 11, 14), "VI": (8, 12, 15), "VII": (10, 14, 17), "ii": (2, 5, 8), "I": (0, 4, 7), "vi": (9, 12, 16), "IV": (5, 9, 12), "iii": (4, 7, 11)}

hz = lambda n: 440 * 2 ** ((n - 69) / 12)


def _t(d: float) -> np.ndarray:
    return np.arange(round(d * SR)) / SR


def pizzicato(n: int, d: float, r) -> np.ndarray:
    """Una cuerda pellizcada: armónicos que se apagan antes cuanto más agudos."""
    t, f = _t(min(d, 0.9)), hz(n)
    y = sum(np.sin(2 * np.pi * f * k * (1 + 0.0004 * k * k) * t + k) * np.exp(-t * (5 + 3.4 * k)) / k ** 1.15 for k in range(1, 9) if f * k < 12000)
    y += r.normal(0, 0.5, len(t)) * np.exp(-t * 260)
    return y * np.minimum(1, t * 900) * 0.5


def contrabajo(n: int, d: float, r) -> np.ndarray:
    t, f = _t(min(d, 1.1)), hz(n)
    y = sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (2.6 + 2.0 * k)) / k ** 1.3 for k in range(1, 7))
    return (y + r.normal(0, 0.25, len(t)) * np.exp(-t * 180)) * np.minimum(1, t * 500) * 0.8


def marimba(n: int, d: float, r) -> np.ndarray:
    t, f = _t(0.7), hz(n)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 7) + 0.35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 24) + r.normal(0, 0.3, len(t)) * np.exp(-t * 400)) * np.minimum(1, t * 900) * 0.7


def clarinete(n: int, d: float, r) -> np.ndarray:
    t, f = _t(d * 0.92), hz(n)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t * 3)
    fase = 2 * np.pi * np.cumsum(f * vib) / SR
    y = sum(np.sin(fase * k) / k ** 1.25 * (1 if k % 2 else 0.12) for k in range(1, 10) if f * k < 11000)
    env = np.minimum(1, t * 28) * np.minimum(1, np.maximum(0, (len(t) / SR - t)) * 22)
    return (y + r.normal(0, 0.03, len(t))) * env * 0.36


def _ruido(d: float, bajo: float, alto: float, r) -> np.ndarray:
    """Ruido entre dos frecuencias, con los bordes suaves."""
    n = round(d * SR)
    e = np.fft.rfft(r.normal(0, 1, n))
    f = np.fft.rfftfreq(n, 1 / SR)
    e *= 1 / (1 + (bajo / np.maximum(f, 1)) ** 4) / (1 + (f / alto) ** 4)
    y = np.fft.irfft(e, n)
    return y / max(1e-9, np.abs(y).max())


def escobilla(r, fuerte: bool) -> np.ndarray:
    y = _ruido(0.16, 2500, 9000, r)
    t = np.arange(len(y)) / SR
    return y * np.minimum(1, t * 120) * np.exp(-t * (18 if fuerte else 38)) * (0.5 if fuerte else 0.24)


def bombo(r) -> np.ndarray:
    t = _t(0.32)
    return np.sin(2 * np.pi * (46 * t + 3.2 * (1 - np.exp(-t * 34)))) * np.exp(-t * 13) * np.minimum(1, t * 700) * 0.9


TOCA = {"pizzicato": pizzicato, "clarinete": clarinete, "marimba": marimba}


def guardar(ruta: Path, y: np.ndarray, pico: float = 0.8) -> None:
    """Un WAV de 48 kHz; estéreo si `y` trae dos canales."""
    y = y / max(1e-9, np.abs(y).max()) * pico
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_name(ruta.name + ".tmp")
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(2 if y.ndim == 2 else 1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((y * 32767).astype("<i2").tobytes())
    tmp.replace(ruta)


FINAL = 1.0  # lo que suena el acorde del final


def componer(ruta: Path, escenas_t: list[dict], datos: dict, total: float) -> None:
    a = AIRES[datos["estructura"]]
    r = np.random.default_rng(int(hashlib.sha1(datos["titulo"].encode()).hexdigest()[:8], 16))
    # El pulso se ajusta un poco para que el último compás acabe con el video.
    compas = 4 * 60 / a["bpm"]
    n = max(4, round(total / compas))
    compas = total / n
    negra, corchea = compas / 4, compas / 8
    y = np.zeros((round((total + 1.5) * SR), 2), np.float64)

    def pon(s, t, g, lado=0.0):
        i = round(max(0, t) * SR)
        s = s[:max(0, len(y) - i)]
        y[i:i + len(s), 0] += s * g * min(1, 1 - lado)
        y[i:i + len(s), 1] += s * g * min(1, 1 + lado)

    golpes = [e.get("tg") or (e["t0"] + e["t1"]) / 2 for e in escenas_t if e.get("marca") or e["accion"] == "sella"]
    marcas = [e["t0"] for e in escenas_t if e.get("marca")]
    motivo = [int(q) for q in r.integers(0, 3, 6)]
    for b in range(n):
        t0 = b * compas
        k = max((i for i, e in enumerate(escenas_t) if e["t0"] <= t0 + 0.05), default=0)
        e = escenas_t[k]
        paso = sum(m <= t0 + 0.05 for m in marcas)
        ultimo, nudo = b == n - 1, b >= n - 3
        tono = a["tono"] + ((paso // 2) if a["sube"] else 0) + (2 if any(x.get("situacion") and x["t0"] <= t0 for x in escenas_t) else 0)
        ac = ACORDES[a["acordes"][0] if ultimo else a["acordes"][b % len(a["acordes"])]]
        fuerza = 0.55 + 0.09 * min(5, paso) + (0.12 if b == 0 else 0)
        calma = e["accion"] in ("habla", "discute", "cuenta") or nudo
        calla = lambda t: any(g - 0.42 < t < g - 0.02 for g in golpes)
        if ultimo:
            # La dominante mientras acaba la voz, y el acorde de casa en lo que se queda la última imagen.
            for i, q in enumerate(ACORDES["V"]):
                pon(pizzicato(tono + q + 12, 2, r), t0 + 0.02 * i, 0.6, (-0.3, 0, 0.3)[i])
            fin = max(t0 + negra, total - FINAL)
            for i, q in enumerate((0, 12, *(12 + x for x in ac))):
                pon(contrabajo(tono + q - 12, 2, r) if i < 1 else pizzicato(tono + q + 12, 2, r), fin + 0.02 * i, 1.0, (-0.3, 0, 0.3)[i % 3])
            for q, g in ((12, 0.5), (12 + ac[1], 0.4), (24, 0.35)):
                pon(clarinete(tono + q, FINAL * 0.95, r), fin, g, 0.2)
            pon(bombo(r), fin, 0.9)
            continue
        for q in range(4):
            t = t0 + q * negra
            if calla(t):
                continue
            if q % 2 == 0:
                pon(contrabajo(tono + ac[0 if q == 0 else 2] - 12, negra * 1.6, r), t, 0.75 * fuerza + 0.2)
            if not calma or q == 0:
                pon(bombo(r) if q % 2 == 0 else escobilla(r, True), t, 0.55 * fuerza, 0.1)
            for h in range(2):  # el acompañamiento a contratiempo
                if h == 1 or (paso >= 3 and not calma):
                    for i, x in enumerate(ac):
                        pon(pizzicato(tono + 12 + x, negra, r), t + h * corchea + 0.006 * i, 0.24 * fuerza, -0.35)
                pon(escobilla(r, False), t + h * corchea, 0.5 if not calma else 0.25, 0.4)
        # La melodía: el motivo del video, dicho de otra manera en cada compás, y que calla de vez en cuando.
        if b % 4 != 3 and not (calma and b % 2):
            escala = (0, 2, 3, 5, 7, 8, 11) if a["acordes"][0] == "i" else (0, 2, 4, 5, 7, 9, 11)
            grado = {"i": 0, "I": 0, "ii": 1, "iii": 2, "iv": 3, "IV": 3, "V": 4, "VI": 5, "vi": 5, "VII": 6}[a["acordes"][b % len(a["acordes"])]]
            ritmo = ((0, 1), (1.5, 0.5), (2, 1), (3, 0.5), (3.5, 0.5)) if b % 2 == 0 else ((0, 0.5), (0.5, 0.5), (1, 1), (2.5, 0.5), (3, 1))
            for i, (p, d) in enumerate(ritmo):
                t = t0 + p * negra
                if calla(t):
                    continue
                g = grado + motivo[(i + b // 4) % 6] * (2 if i % 2 == 0 else 1) - (i == 4)
                nota = tono + 24 + escala[g % 7] + 12 * (g // 7)
                quien = a["melodia"] if (b // 8) % 2 == 0 else {"clarinete": "pizzicato", "pizzicato": "clarinete", "marimba": "clarinete"}[a["melodia"]]
                pon(TOCA[quien](nota, d * negra, r), t, (0.44 if not calma else 0.24) * (0.7 + 0.4 * fuerza), 0.3)
    for g in golpes:  # el acento, justo con lo que se ve
        pon(bombo(r), g, 0.8)
        pon(contrabajo(a["tono"] - 12, 1, r), g, 0.6)
    for d, g in ((0.031, 0.16), (0.047, 0.12), (0.079, 0.08)):  # un cuarto chico alrededor
        s = round(d * SR)
        y[s:] += y[:-s][:, ::-1] * g
    y = y[:round(total * SR)]
    y[-round(0.35 * SR):] *= np.linspace(1, 0, round(0.35 * SR))[:, None]
    guardar(ruta, np.tanh(y * 0.9), 0.72)


# ----------------------------------------------------------------------------------------------------------------- los efectos


def efectos(casa: Path) -> None:
    r = np.random.default_rng(26)

    def env(y, ataque, cae):
        t = np.arange(len(y)) / SR
        return y * np.minimum(1, t / ataque) * np.exp(-t * cae) * np.minimum(1, (len(y) / SR - t) * 60)

    def suma(d, *partes):
        y = np.zeros(round(d * SR))
        for t, s in partes:
            i = round(t * SR)
            y[i:i + len(s)] += s[:len(y) - i]
        return y

    def cruje(d, cuantos, bajo=1500, alto=9000):
        return suma(d, *((q, env(_ruido(0.03, bajo, alto, r), 0.0008, 150) * r.uniform(0.3, 1)) for q in np.sort(r.beta(1.4, 2, cuantos) * (d - 0.04))))

    def soplo(d, bajo, alto):
        y = _ruido(d, bajo, alto, r)
        return y * np.sin(np.pi * np.linspace(0, 1, len(y))) ** 2

    t = _t(0.5)
    grave = lambda f, c, k: np.sin(2 * np.pi * (f * _t(0.5) + k * (1 - np.exp(-_t(0.5) * 30)))) * np.exp(-_t(0.5) * c)
    E = {
        "golpe": suma(0.6, (0, grave(52, 9, 5)), (0, env(_ruido(0.12, 300, 5000, r), 0.0008, 42) * 0.8), (0.01, env(_ruido(0.3, 150, 900, r), 0.002, 16) * 0.5)),
        "golpecito": suma(0.22, (0, grave(120, 30, 1.5)[:round(0.2 * SR)] * 0.8), (0, env(_ruido(0.06, 900, 6000, r), 0.0006, 80) * 0.7)),
        "papel": suma(0.34, (0, soplo(0.3, 1800, 9000) * 0.6), (0.01, cruje(0.3, 22) * 0.8)),
        "cinta": suma(0.36, (0, cruje(0.26, 90, 2500, 11000)), (0.27, env(_ruido(0.06, 500, 5000, r), 0.0006, 70))),
        "rasga": suma(0.5, (0, _ruido(0.42, 900, 9000, r) * np.linspace(0.2, 1, round(0.42 * SR)) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 95 * _t(0.42)))) * np.minimum(1, (0.42 - _t(0.42)) * 40)), (0.05, cruje(0.4, 50) * 0.7)),
        "sello": suma(0.5, (0, grave(70, 14, 4)), (0, env(_ruido(0.09, 400, 3500, r), 0.0008, 55)), (0.2, env(_ruido(0.12, 1500, 6000, r), 0.02, 30) * 0.25)),
        "soplo": soplo(0.44, 350, 3800),
        "confeti": suma(1.0, (0, env(_ruido(0.08, 500, 7000, r), 0.0006, 50)), (0.05, cruje(0.9, 70, 3000, 12000) * 0.6)),
        "tic": env(_ruido(0.05, 2000, 9000, r), 0.0005, 130),
        "campana": sum(np.sin(2 * np.pi * f * _t(1.0)) * np.exp(-_t(1.0) * c) * g for f, c, g in ((1318, 5, 1), (2637, 8, 0.5), (3560, 11, 0.3), (5274, 16, 0.2))) * np.minimum(1, _t(1.0) * 900),
    }
    # Dos que discuten sin palabras: una voz de juguete, con su boca abriendo y cerrando.
    y = np.zeros(round(0.5 * SR))
    for i in range(4):
        d = 0.105
        tt = _t(d)
        f = r.uniform(170, 290) * (1 + 0.25 * np.sin(np.pi * tt / d))
        s = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.4
        e = np.fft.rfft(s)
        q = np.fft.rfftfreq(len(s), 1 / SR)
        e *= np.exp(-((q - r.uniform(500, 900)) / 330) ** 2) + 0.4 * np.exp(-((q - r.uniform(1300, 2100)) / 420) ** 2)
        s = np.fft.irfft(e, len(s)) * np.sin(np.pi * tt / d) ** 1.2
        i0 = round(i * 0.118 * SR)
        y[i0:i0 + len(s)] += s
    E["murmullo"] = y
    for nombre, s in E.items():
        guardar(casa / f"{nombre}.wav", s, 0.85)


if __name__ == "__main__":
    if sys.argv[1:] != ["efectos"]:
        sys.exit(__doc__)
    efectos(Path(__file__).resolve().parent.parent / "assets" / "efectos")
