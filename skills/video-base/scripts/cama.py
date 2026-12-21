"""
Cama musical para clips cortos (los videos que salen de una imagen para redes): sintetizada aquí mismo, senos,
ruido y filtros, sin muestras de nadie ni licencias que anotar. No es la cama de `musica.py` —esa va debajo de una
voz— sino una pieza que SUENA: bombo con bombeo sidechain, bajo, pads desafinados, arpegio con eco y una batería
marcada, en uno de diez humores que elige la semilla.

    python -B -X utf8 cama.py <segundos> <salida.wav> [--semilla N] [--humor epic|chill|dark|pop]

Escribe un WAV estéreo de 48 kHz y 16 bits, del largo pedido, con entrada y salida suaves. Con la misma semilla y el
mismo largo sale igual. Necesita numpy y scipy.
"""

import sys
import wave
from pathlib import Path

SR = 48000


def sintetizar(duracion: float, salida: Path, semilla: int = 11, humor: str | None = None) -> None:
    """Escribe en `salida` la cama de `duracion` segundos (ver el encabezado)."""
    import numpy as np
    from scipy.io import wavfile
    from scipy.signal import butter, sosfilt

    n = int(round(duracion * SR))
    rng = np.random.default_rng(semilla)
    t_total = np.arange(n) / SR

    def t_(dur: float):
        return np.arange(int(dur * SR)) / SR

    def filtro(x, tipo, f, orden=2):
        return sosfilt(butter(orden, f, btype=tipo, fs=SR, output="sos"), x)

    def nota(midi: float) -> float:
        return 440.0 * 2 ** ((midi - 69) / 12)

    def poner(pista, x, inicio, gan=1.0):
        i = int(inicio * SR)
        if i >= len(pista):
            return
        m = min(len(x), len(pista) - i)
        pista[i:i + m] += x[:m] * gan

    def saw(f, t):
        # Diente de sierra por suma de armónicos (más suave que un `sign`): hasta el armónico 8.
        return sum(np.sin(2 * np.pi * f * k * t) / k for k in range(1, 9)) * 0.55

    def pad(f, dur, brillo=1400):
        """Una nota de pad estéreo: dos sierras desafinadas por canal, con filtro paso-bajo."""
        t = t_(dur)
        env = np.minimum(1, t / 0.5) * np.minimum(1, np.maximum(0, (dur - t) / 0.7))
        izq = filtro(saw(f * 0.997, t) + saw(f * 1.004, t) + 0.4 * np.sin(2 * np.pi * f * t), "low", brillo)
        der = filtro(saw(f * 1.003, t) + saw(f * 0.996, t) + 0.4 * np.sin(2 * np.pi * f * t), "low", brillo)
        return np.stack([izq, der], axis=1) * env[:, None] / 6

    def bajo(f, dur):
        t = t_(dur)
        env = np.minimum(1, t * 80) * np.exp(-t * 2.2)
        x = np.tanh(1.6 * (np.sin(2 * np.pi * f * t) + 0.3 * saw(f, t))) * env
        return np.stack([x, x], axis=1)

    def bombo():
        """Bombo sintetizado: seno que baja de ~130 a ~45 Hz en 90 ms."""
        t = t_(0.4)
        fase = 2 * np.pi * np.cumsum(45 + 85 * np.exp(-t * 28)) / SR
        x = np.sin(fase) * np.exp(-t * 7.5)
        return np.stack([x, x], axis=1)

    def caja(nivel=1.0):
        t = t_(0.18)
        cuerpo = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30)
        ruido = filtro(rng.standard_normal(len(t)), "band", [1200, 6000]) * np.exp(-t * 22)
        x = (cuerpo * 0.6 + ruido * 0.5) * nivel
        return np.stack([x, x], axis=1)

    def plato(abierto=False):
        t = t_(0.3 if abierto else 0.05)
        x = filtro(rng.standard_normal(len(t)), "high", 7500) * np.exp(-t * (9 if abierto else 55))
        return np.stack([x, x], axis=1)

    def pluck(f, dur):
        """Nota con armónico y decaimiento rápido; el eco lo pone el delay de la mezcla."""
        t = t_(dur)
        env = np.exp(-t * 5.5) * (1 - np.exp(-t * 500))
        x = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 9)
             + 0.12 * np.sin(2 * np.pi * f * 3 * t) * np.exp(-t * 14)) * env
        return np.stack([x, x * 0.9], axis=1)

    def delay_eco(x, tiempo, gan, repeticiones=2):
        """Eco simple: repeticiones cada `tiempo` segundos, cada una más baja."""
        d = int(tiempo * SR)
        for k in range(1, repeticiones + 1):
            ini = d * k
            if ini >= len(x):
                break
            x[ini:ini + len(x) - ini] += x[:len(x) - ini] * (gan ** k)
        return x

    # Los diez humores: bpm, swing, la progresión (raíz midi y calidad por compás) y la densidad de cada capa.
    # `prog` es (raíz, calidad): las notas del acorde salen de INTER, una octava arriba de la raíz del bajo.
    INTER = {"m": [0, 3, 7, 10], "M": [0, 4, 7, 11], "m7": [0, 3, 7, 10], "M7": [0, 4, 7, 11], "dim": [0, 3, 6, 9]}
    HUMORES = {
        "epic": dict(bpm=104, swing=0.0, prog=[(45, "m"), (41, "M"), (48, "M"), (43, "M")],
                     bombo=1.0, caja=0.0, hat=0.5, arpe=0.5, arp_div=4, brillo=1600),
        "dark": dict(bpm=140, swing=0.0, prog=[(40, "m"), (36, "M"), (43, "m"), (38, "M")],
                     bombo=0.8, caja=1.0, hat=0.0, arpe=0.7, arp_div=4, brillo=900),
        "chill": dict(bpm=82, swing=0.58, prog=[(41, "M7"), (45, "m7"), (48, "M7"), (43, "m7")],
                      bombo=0.0, caja=0.0, hat=0.9, arpe=0.35, arp_div=4, brillo=2200),
        "pop": dict(bpm=112, swing=0.0, prog=[(48, "M"), (43, "M"), (45, "m"), (41, "M")],
                    bombo=1.0, caja=1.0, hat=0.6, arpe=0.55, arp_div=4, brillo=2400),
        "corporativo": dict(bpm=118, swing=0.0, prog=[(50, "M7"), (47, "M7"), (45, "m7"), (43, "M7")],
                            bombo=1.0, caja=0.7, hat=0.5, arpe=0.6, arp_div=4, brillo=2600),
        "tropical": dict(bpm=118, swing=0.12, prog=[(48, "M"), (50, "M"), (53, "M"), (55, "M")],
                         bombo=1.0, caja=0.0, hat=0.9, arpe=0.7, arp_div=4, brillo=3000),
        "cinematic": dict(bpm=72, swing=0.0, prog=[(43, "m"), (46, "m"), (48, "M"), (45, "m")],
                          bombo=0.0, caja=0.0, hat=0.0, arpe=0.3, arp_div=2, brillo=1100),
        "suspenso": dict(bpm=92, swing=0.0, prog=[(45, "m"), (44, "dim"), (48, "M"), (47, "M")],
                         bombo=0.6, caja=0.0, hat=0.2, arpe=0.45, arp_div=4, brillo=700),
        "edm": dict(bpm=128, swing=0.0, prog=[(48, "M"), (45, "m"), (43, "M"), (41, "M")],
                    bombo=1.0, caja=0.8, hat=0.7, arpe=0.8, arp_div=4, brillo=3200),
        "ambient": dict(bpm=60, swing=0.0, prog=[(45, "m"), (41, "M"), (48, "M"), (43, "M")],
                        bombo=0.0, caja=0.0, hat=0.0, arpe=0.25, arp_div=2, brillo=1300),
    }
    if humor is None:
        humor = list(HUMORES)[semilla % len(HUMORES)]
    h = HUMORES[humor]

    bpm = h["bpm"]
    pulso = 60 / bpm          # negra
    paso = pulso / h.get("arp_div", 4)
    compas = 4 * pulso
    swing = h["swing"]

    total = n + SR  # un segundo de cola para los ecos
    pads = np.zeros((total, 2))
    graves = np.zeros((total, 2))
    bateria = np.zeros((total, 2))
    arpegios = []

    k, c, ht, cp = bombo(), caja(), plato(), plato(True)
    for cb in range(int(duracion / compas) + 2):
        t0 = cb * compas
        raiz, calidad = h["prog"][cb % 4]
        ac = [raiz + 12 + iv for iv in INTER[calidad]]
        # El pad suena el compás entero con todas las notas del acorde, una octava abajo.
        dur_pad = compas * 1.02
        i0 = int(t0 * SR)
        m0 = min(len(pads) - i0, int(dur_pad * SR))
        if m0 > 0:
            for tono in ac:
                pads[i0:i0 + m0] += pad(nota(tono - 12), dur_pad, h["brillo"])[:m0] * 0.4
        # Bombo en cada negra (en dark, sí por sí solo: medio tiempo se siente con el bajo).
        for b in range(4):
            if h["bombo"]:
                poner_est = min(len(bateria) - int((t0 + b * pulso) * SR), len(k))
                if poner_est > 0:
                    bateria[int((t0 + b * pulso) * SR):int((t0 + b * pulso) * SR) + poner_est] += k[:poner_est] * h["bombo"]
        # Caja en 2 y 4 (o solo en 4 en dark), plato en los contratiempos.
        for b, en in [(1, h["caja"]), (3, h["caja"])]:
            if en:
                i = int((t0 + b * pulso + (pulso * swing if b == 3 and swing else 0)) * SR)
                m = min(len(bateria) - i, len(c))
                if m > 0:
                    bateria[i:i + m] += c[:m] * en
        for b in range(4):
            if h["hat"]:
                ret = pulso * swing if b % 2 else 0
                i = int((t0 + b * pulso + pulso / 2 + ret) * SR)
                m = min(len(bateria) - i, len(ht))
                if m > 0:
                    bateria[i:i + m] += ht[:m] * h["hat"] * (1.0 if b % 2 else 0.6)
        if cb % 2 == 1 and h["hat"]:
            i = int((t0 + 4 * pulso - 0.02) * SR)
            m = min(len(bateria) - i, len(cp))
            if m > 0:
                bateria[i:i + m] += cp[:m] * h["hat"] * 0.5
        # Bajo: raíz en 1 y el quinto grado en 3 (o la tónica dos veces en chill).
        notas_bajo = [raiz, raiz + (7 if humor != "chill" else 0)]
        for b in range(2):
            f = nota(notas_bajo[b] - 12)
            x = bajo(f, pulso * 1.7)
            i = int((t0 + b * 2 * pulso) * SR)
            m = min(len(graves) - i, len(x))
            if m > 0:
                graves[i:i + m] += x[:m]
        # Arpegio: las notas del acorde en el paso del humor (semi-corcheas o corcheas), subiendo y bajando.
        if h["arpe"]:
            orden = ac + ac[-2:0:-1]
            pasos = 16 if h["arp_div"] == 4 else 8
            for j in range(pasos):
                f = nota(orden[j % len(orden)] + 12)
                x = pluck(f, paso * 3)
                ret = paso * swing if j % 4 == 2 and swing else 0
                arpegios.append((x, t0 + j * paso + ret, 0.5 if j % 2 else 0.75))

    # Sidechain: todo lo armónico y melódico se hunde un poco con cada bombo — el "bombeo" de la música moderna.
    bombeo = np.ones(total)
    for cb in range(int(duracion / compas) + 2):
        for b in range(4):
            i = int((cb * compas + b * pulso) * SR)
            m = min(len(bombeo) - i, int(0.28 * SR))
            if m > 0:
                bombeo[i:i + m] = np.minimum(bombeo[i:i + m], 1 - 0.45 * h["bombo"] * np.exp(-np.arange(m) / SR * 9))
    for pista in (pads, graves):
        pista *= bombeo[:, None]

    # El arpegio con su eco a negra con punto.
    arpe = np.zeros((total, 2))
    eco = pulso * 0.75
    for x, ini, gan in arpegios:
        base = delay_eco(x.copy(), eco, 0.35, 2)
        i = int(ini * SR)
        m = min(len(arpe) - i, len(base))
        if m > 0:
            arpe[i:i + m] += base[:m] * gan * h["arpe"]

    mezcla = pads * 0.34 + graves * 0.5 + arpe * 0.3 + bateria * 0.5
    # Un poco de aire para que no sea una suma de senos pura.
    mezcla += filtro(rng.standard_normal((total, 2)), "band", [500, 8000]) * 0.006
    mezcla = mezcla[:n]
    # Entrada de 0.6 s y salida de 1.2 s: el clip ya lleva sus fundidos en el mux, pero la cama ayuda.
    mezcla *= np.minimum(1, t_total / 0.6)[:, None] * np.minimum(1, np.maximum(0, (duracion - t_total) / 1.2))[:, None]
    mezcla = np.tanh(mezcla * 1.3)
    mezcla = mezcla / (np.max(np.abs(mezcla)) + 1e-9) * 0.85
    salida.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(str(salida), SR, (mezcla * 32767).astype(np.int16))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:]

    def valor(k: str) -> str | None:
        if k not in a:
            return None
        i = a.index(k)
        if i + 1 >= len(a):
            sys.exit(__doc__)
        v = a[i + 1]
        del a[i:i + 2]
        return v

    semilla, humor = valor("--semilla"), valor("--humor")
    if humor and humor not in ("epic", "chill", "dark", "pop", "corporativo", "tropical", "cinematic", "suspenso", "edm", "ambient"):
        sys.exit(f"✗ humor desconocido: {humor}")
    if len(a) != 2:
        sys.exit(__doc__)
    sintetizar(float(a[0]), Path(a[1]), int(semilla or 11), humor)
    print(f"listo: {a[1]} ({float(a[0]):.1f} s, {humor or 'semilla'})")


if __name__ == "__main__":
    main()
