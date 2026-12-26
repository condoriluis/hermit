"""ambiente.py — lo que suena debajo de un caso, hecho aquí con numpy: la música y el ambiente del sitio donde pasó. Cambian con
cada caso (la época pone los suyos, `expediente.json` puede decir otros) y con su título, que decide el tono y las notas. Lo mismo de entrada da
siempre el mismo sonido; no se descarga nada y no lleva licencia.

    musica(salida, "pulso", "El caso", 78.0, [(0, 0.5), (12, 0.8)])     del largo del video, y crece o se retira con sus partes
    lugar(salida, "lluvia", "El caso")          `LUGAR_S` segundos, con entrada y salida: caso.py los encadena
"""
import hashlib
import wave
from pathlib import Path

RITMO = 48000
MUSICA_S, LUGAR_S, CRUZA_S = 64, 40, 4
MUSICAS = ("cuerdas", "pulso", "sintetizador", "latido", "campanas", "piano")
AMBIENTES = ("sala", "lluvia", "cinta", "ciudad", "viento", "mar")
# Menor natural, en semitonos.
ESCALA = (0, 2, 3, 5, 7, 8, 10)


def _azar(*que):
    import numpy as np

    return np.random.default_rng(int(hashlib.sha1("|".join(que).encode()).hexdigest()[:12], 16))


def _ruido(azar, n: int, baja: float, alta: float):
    """Ruido entre dos frecuencias, que además empalma consigo mismo."""
    import numpy as np

    f = np.fft.rfftfreq(n, 1 / RITMO)
    fuerza = 1 / (1 + (baja / np.maximum(f, 1e-3)) ** 4) / (1 + (f / alta) ** 4)
    x = np.fft.irfft(fuerza * np.exp(2j * np.pi * azar.random(len(f))), n)
    return x / np.abs(x).max()


def _escribe(salida: Path, izq, der, pico: float) -> Path:
    import numpy as np

    x = np.stack([izq, der], 1)
    x = np.tanh(1.3 * x / np.abs(x).max()) / np.tanh(1.3) * pico
    salida.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    return salida


def _nota(x, t0: float, dura: float, hz: float, fuerza: float, ataque: float, cae: float, armonicos) -> None:
    """Una nota sumada a `x`, que da la vuelta al final: así la pista empalma."""
    import numpy as np

    n = round(dura * RITMO)
    t = np.arange(n) / RITMO
    env = np.minimum(1, t / ataque) * np.exp(-t / cae) * np.minimum(1, (dura - t) / min(0.4, dura / 3))
    s = sum(g * np.sin(2 * np.pi * hz * k * t) * np.exp(-t * (k - 1) / (cae * 2)) for k, g in armonicos)
    np.add.at(x, (round(t0 * RITMO) + np.arange(n)) % len(x), s * env * fuerza)


def musica(salida: Path, cual: str, titulo: str, total: float = MUSICA_S, tramos: list[tuple[float, float]] | None = None) -> Path:
    """`tramos`: (segundo, cuánto suena la melodía desde ahí, de 0 a 1). La cama va siempre debajo; al final la melodía se calla, la
    cama se queda sola y se apaga: el video acaba, no se corta."""
    import numpy as np

    azar = _azar("musica", cual, titulo)
    n = MUSICA_S * RITMO
    t = np.arange(n) / RITMO
    raiz = 55 * 2 ** (int(azar.integers(-3, 5)) / 12)
    hz = lambda grado, octava=0: raiz * 2 ** ((ESCALA[grado % 7] + 12 * (grado // 7 + octava)) / 12)
    # Una frecuencia que cabe entera en la pista no hace clic al repetirse.
    justa = lambda f: round(f * MUSICA_S) / MUSICA_S
    izq, der = np.zeros(n), np.zeros(n)
    # La cama: la raíz, su quinta y la sexta menor que inquieta, cada una respirando a su paso.
    for grado, fuerza, vueltas in ((0, 0.5, 5), (4, 0.24, 3), (5, 0.1, 2)):
        for lado, roce in ((izq, 0.15), (der, -0.15)):
            f = justa(hz(grado, 1) + roce)
            lado += 0.5 * fuerza * (0.65 + 0.35 * np.sin(2 * np.pi * vueltas * t / MUSICA_S + grado)) * np.sin(2 * np.pi * f * t)
    cama, izq, der = (izq, der), np.zeros(n), np.zeros(n)
    frase = [int(g) for g in azar.choice([0, 2, 4, 5, 7, 9], 8)]
    suave, vidrio, tecla = ((1, 1), (2, 0.4), (3, 0.2)), ((1, 1), (2.76, 0.5), (5.4, 0.22)), ((1, 1), (2, 0.55), (3, 0.3), (4, 0.16), (5, 0.08))
    if cual == "cuerdas":
        for k in range(8):
            for x, d in ((izq, 0), (der, 0.06)):
                for g in (frase[k], frase[k] + 2):
                    _nota(x, k * 8 + d, 10, hz(g, 1), 0.13, 3.2, 9, ((1, 1), (2, 0.6), (3, 0.42), (4, 0.25), (5, 0.16)))
    elif cual == "pulso":
        for k in range(MUSICA_S * 2):
            _nota(izq if k % 2 else der, k / 2, 0.4, hz(0, 1), 0.2 if k % 8 == 0 else 0.1, 0.006, 0.1, suave)
        for k in range(8):
            _nota(izq if k % 2 else der, k * 8 + 4, 5, hz(frase[k], 2), 0.09, 0.02, 1.4, tecla)
    elif cual == "sintetizador":
        for k in range(MUSICA_S * 4):
            g = (frase[k // 32 % 8], 7, frase[k // 32 % 8] + 4, 7)[k % 4]
            _nota(izq if k % 2 else der, k / 4, 0.5, hz(g, 1), 0.085 * (1 + 0.5 * np.sin(2 * np.pi * k / 64)), 0.008, 0.16, tuple((j, 1 / j) for j in range(1, 7)))
    elif cual == "latido":
        for k in range(MUSICA_S):
            for d, g in ((0, 0.6), (0.27, 0.38)):
                for x in (izq, der):
                    _nota(x, k + d, 0.5, 52, g, 0.012, 0.09, ((1, 1), (1.5, 0.3)))
        for k in range(8):
            _nota(der if k % 2 else izq, k * 8 + 2, 6, hz(frase[k], 3), 0.05, 1.2, 2.5, suave)
    elif cual == "campanas":
        for k in range(16):
            _nota(izq if k % 3 else der, k * 4 + float(azar.random()) * 1.2, 7, hz(frase[k % 8], 2), 0.13, 0.004, 1.9, vidrio)
    else:  # piano
        for k in range(16):
            for x, g in ((izq, 1.0), (der, 0.75)):
                _nota(x, k * 4 + (0.5 if k % 4 == 3 else 0), 6, hz(frase[k % 8], 2 if k % 2 else 1), 0.17 * g, 0.005, 1.5, tecla)
    # Del minuto que empalma consigo mismo, al largo del video.
    fin = max(1, round(total * RITMO))
    cuando = np.arange(fin) / RITMO
    puntos = tramos or [(0.0, 1.0)]
    sube = np.interp(cuando, [x for t, _ in puntos for x in (t, t + 2.5)], [x for k, (_, g) in enumerate(puntos) for x in (puntos[max(0, k - 1)][1], g)])
    sube *= np.clip((total - 2.6 - cuando) / 2.0, 0, 1) if total > 10 else 1
    apaga = np.clip((total - cuando) / 2.4, 0, 1) ** 1.5
    lados = [(np.resize(c, fin) * (0.8 + 0.2 * sube) + np.resize(x, fin) * sube) * apaga for c, x in zip(cama, (izq, der))]
    return _escribe(salida, *lados, 0.7)


def lugar(salida: Path, cual: str, titulo: str) -> Path:
    import numpy as np

    azar = _azar("ambiente", cual, titulo)
    n = LUGAR_S * RITMO
    t = np.arange(n) / RITMO
    onda = lambda vueltas, fase=0.0: 0.5 + 0.5 * np.sin(2 * np.pi * vueltas * t / LUGAR_S + fase)
    lados = []
    for lado in range(2):
        x = np.zeros(n)
        if cual == "sala":  # el aire de un cuarto cerrado y su reloj
            x += 0.4 * _ruido(azar, n, 40, 260)
            for k in range(LUGAR_S):
                i = k * RITMO + 2400
                m = min(2400, n - i)
                x[i:i + m] += (0.5 if k % 2 else 0.36) * np.sin(2 * np.pi * (1900 if k % 2 else 1500) * t[:m]) * np.exp(-t[:m] * 170)
        elif cual == "lluvia":
            x += 0.42 * _ruido(azar, n, 900, 7000) + 0.3 * _ruido(azar, n, 60, 400)
            for i in azar.integers(0, n - 1200, 520):
                x[i:i + 1200] += azar.random() * 0.5 * np.sin(2 * np.pi * azar.uniform(900, 3200) * t[:1200]) * np.exp(-t[:1200] * 190)
        elif cual == "cinta":  # el soplido y el zumbido de una grabadora
            x += 0.26 * _ruido(azar, n, 2500, 9000) + 0.3 * np.sin(2 * np.pi * 60 * t) + 0.14 * np.sin(2 * np.pi * 180 * t) + 0.12 * _ruido(azar, n, 6, 40)
        elif cual == "ciudad":
            x += 0.6 * _ruido(azar, n, 40, 300) + 0.24 * _ruido(azar, n, 300, 1400) * onda(3, lado) ** 2 + 0.24 * _ruido(azar, n, 80, 700) * onda(2, 2 + lado) ** 4
        elif cual == "viento":
            x += _ruido(azar, n, 160, 700) * (0.25 + 0.75 * onda(4, lado * 0.7) * onda(7, 1)) + 0.12 * _ruido(azar, n, 700, 1500) * onda(5, 2) ** 3
        else:  # mar
            x += _ruido(azar, n, 90, 1900) * (0.12 + onda(5, lado * 0.5) ** 3) + 0.3 * _ruido(azar, n, 30, 160)
        x /= np.abs(x).max()
        lados.append(x * np.sqrt(np.minimum(1, np.minimum(t, LUGAR_S - t) / CRUZA_S)))
    return _escribe(salida, *lados, 0.5)
