"""partitura.py — la música de una novela, escrita para su largo de verdad: no es una vuelta que se repite. La usa `banda.py`.

    componer(tono, dura, semilla, golpes, escenas, final) -> lista de notas (con qué se toca cada una, cuándo y cuánto)
    tocar(notas, dura, tono, semilla) -> el sonido, estéreo a 48 kHz
    golpe(tipo, semilla) -> uno de los tres golpes

Cada pieza tiene forma: empieza con poco, crece con las escenas, se queda casi sola justo antes de cada golpe y vuelve en otro
tono y con otra progresión; el acorde del final cae con la última palabra y se queda sonando. Los compases se ajustan para que los
golpes caigan en el primer tiempo. La semilla decide la tonalidad, el tempo, el motivo y cómo varía: la misma, la misma pieza.
Los tonos de una misma historia comparten tonalidad y motivo.

Todo se sintetiza aquí con NumPy, sin muestras de nadie: cuerdas (varias voces desafinadas), piano, pizzicato, marimba, clarinete,
arpa, contrabajo y percusión, en una sala también sintetizada.
"""
import math

import numpy as np

SR = 48000
MENOR, ARMONICA, MAYOR, LIDIA = (0, 2, 3, 5, 7, 8, 10), (0, 2, 3, 5, 7, 8, 11), (0, 2, 4, 5, 7, 9, 11), (0, 2, 4, 6, 7, 9, 11)
# Cada tono: su tempo, los tiempos del compás, su escala, sus progresiones (grados; las de `vuelve`, tras un golpe), por dónde va el
# motivo, los ritmos que puede tener (dónde entra cada nota en dos compases, en tiempos), la sala y con qué acaba.
TONOS = {
    "tension": {"bpm": (68, 80), "tiempos": 4, "escala": ARMONICA, "final": "abierto", "sala": (2.6, 0.24), "motivo": (48, 62),
                "sigue": [(1, 1, 6, 5), (1, 4, 1, 5), (1, 6, 4, 5)], "vuelve": [(4, 6, 1, 5), (6, 4, 2, 5)],
                "ritmos": [(0, 1.5, 4), (0, 3, 3.5, 4), (0.5, 2, 5)]},
    "pena": {"bpm": (56, 66), "tiempos": 4, "escala": MENOR, "final": "resuelve", "sala": (3.0, 0.3), "motivo": (67, 81),
             "sigue": [(1, 6, 3, 7), (1, 4, 6, 5), (1, 3, 4, 6)], "vuelve": [(6, 3, 4, 1), (4, 1, 6, 7)],
             "ritmos": [(0, 1, 1.5, 3, 4), (0.5, 1, 2, 4), (0, 2, 3, 4, 6)]},
    "enredo": {"bpm": (104, 122), "tiempos": 4, "escala": MAYOR, "final": "resuelve", "sala": (0.9, 0.14), "motivo": (69, 86),
               "sigue": [(1, 6, 2, 5), (1, 4, 1, 5), (1, 2, 4, 5)], "vuelve": [(4, 5, 3, 6), (6, 2, 4, 5)],
               "ritmos": [(0, 0.5, 1, 2.5, 4, 5), (0, 1, 1.5, 2, 3.5, 4), (0.5, 1, 2, 4, 4.5, 5)]},
    "calma": {"bpm": (78, 90), "tiempos": 3, "escala": LIDIA, "final": "resuelve", "sala": (2.2, 0.26), "motivo": (72, 88),
              "sigue": [(1, 3, 4, 1), (1, 5, 4, 5), (1, 6, 2, 5)], "vuelve": [(4, 1, 2, 5), (6, 4, 1, 5)],
              "ritmos": [(0, 2, 3), (0, 1, 2, 3), (1, 2, 3, 5)]},
}
# Lo que se aparta el grupo entero al volver de un golpe, en semitonos.
VUELVE = (3, -4, 5, -3)


# ---------- Lo que se escribe ----------

def tonica_de(semilla: int) -> int:
    """La tonalidad de la historia: de 0 (do) a 11."""
    return int(np.random.default_rng([semilla, 99]).integers(12))


class Compositor:
    def __init__(self, tono: str, semilla: int, vez: int):
        historia = np.random.default_rng(semilla)
        self.tono, self.como, self.rng = tono, TONOS[tono], np.random.default_rng([semilla, vez])
        a, b = self.como["bpm"]
        self.bpm = float(historia.uniform(a, b))
        self.tonica, self.corre, self.hasta = tonica_de(semilla), 0, math.inf
        self.notas: list[tuple] = []
        self.voces: list[int] = []
        ritmo = self.como["ritmos"][int(historia.integers(len(self.como["ritmos"])))]
        pasos = historia.choice([-2, -1, 1, 2, 3], size=6, p=[0.18, 0.3, 0.3, 0.14, 0.08])
        self.motivo = list(zip(ritmo, np.cumsum(pasos).tolist()))
        self.pide = [0, *map(int, self.rng.permutation([1, 2, 3, 4]))]

    def pon(self, que: str, en: float, dura: float, midi: float, fuerza: float, lado: float = 0.0, suelto: float = 0.012) -> None:
        """Una nota, con lo que se adelanta o se atrasa quien toca."""
        if en >= self.hasta - 0.02:
            return
        en = max(0.0, en + float(self.rng.normal(0, suelto)) if suelto and en > 0 else en)
        dura = min(dura, self.hasta - en + 0.3)
        self.notas.append((que, en, dura, float(midi), fuerza * float(self.rng.uniform(0.86, 1.0)), lado))

    def nota(self, grado: int) -> int:
        """El semitono de un grado de la escala (0 es la tónica), también por debajo o por encima de la octava."""
        octava, resto = divmod(grado, 7)
        return self.tonica + self.corre + 12 * octava + self.como["escala"][resto]

    def acorde(self, grado: int, septima: bool) -> list[int]:
        return [self.nota(grado - 1 + k) % 12 for k in ((0, 2, 4, 6) if septima else (0, 2, 4))]

    def abre(self, clases: list[int], bajo: int, alto: int, cuantas: int) -> list[int]:
        """Las notas del acorde en su sitio: las que menos se mueven desde el anterior, con alguna vuelta distinta."""
        todas = [m for m in range(bajo, alto + 1) if m % 12 in clases]
        if not self.voces or self.rng.random() < 0.2:
            parte = int(self.rng.integers(max(1, len(todas) - cuantas)))
            elegidas = todas[parte:parte + cuantas]
        else:
            elegidas = []
            for v in self.voces[:cuantas]:
                libres = [m for m in todas if m not in elegidas]
                elegidas.append(min(libres, key=lambda m: (abs(m - v), m)))
        self.voces = sorted(elegidas)
        return self.voces

    def cerca(self, clases: list[int], midi: float) -> int:
        return min((m for m in range(int(midi) - 7, int(midi) + 8) if m % 12 in clases), key=lambda m: abs(m - midi))

    # Cada compás, por tono. `t`: dónde empieza; `p`: lo que dura un tiempo; `i`: la intensidad, de 0 a 1; `n`: qué compás es.
    def tension(self, t, p, i, n, clases, raiz) -> None:
        r, voces = self.rng, self.abre(clases, 50, 67, 3)
        self.pon("cuerdas", t, 4.3 * p, 36 + (raiz - 36) % 12, 0.5 + 0.2 * i, 0.0, 0)
        for m in voces[:2 if i < 0.45 else 3]:
            self.pon("cuerdas", t + 0.1, 4.2 * p, m, 0.2 + 0.18 * i, float(r.uniform(-0.6, 0.6)))
        # Un latido grave, que se adelanta cuando aprieta.
        for b in ((0, 2) if i < 0.6 else (0, 1.5, 2, 3.5)):
            self.pon("latido", t + b * p, 0.4, 33, 0.45 + 0.3 * i)
        if i > 0.4:
            dibujo = r.permutation([0, 0, 1, 0, 2, 0, 1, 2])
            for k in range(8):
                if r.random() < 0.5 + 0.5 * i:
                    self.pon("grave", t + k * p / 2, 0.3, voces[int(dibujo[k]) % len(voces)] - 12, (0.5 if k % 4 == 0 else 0.3) * i, -0.25)
        if i > 0.5:
            for k in range(4):
                self.pon("reloj", t + (k + 0.5) * p, 0.1, 0, 0.22 + 0.1 * (k % 2), 0.5)
        if r.random() < 0.25 + 0.35 * i:
            self.pon("cuerdas", t + float(r.integers(3)) * p, 2.4 * p, self.cerca(clases, 86) + int(r.integers(2)), 0.1 + 0.07 * i, 0.55)

    def pena(self, t, p, i, n, clases, raiz) -> None:
        r, voces = self.rng, self.abre(clases, 55, 72, 4)
        grave = 36 + (raiz - 36) % 12 + 12 * int(r.random() < 0.3 and raiz < 9)
        self.pon("piano", t, 4 * p, grave, 0.3 + 0.12 * i, -0.2, 0.02)
        if r.random() < 0.55:
            self.pon("piano", t + float(r.choice([2, 3])) * p, 2 * p, self.cerca(clases, grave + int(r.choice([5, 9, 12]))), 0.22 + 0.1 * i, -0.2, 0.02)
        orden = [voces[k] for k in ([0, 1, 2, 3], [0, 2, 1, 3], [1, 0, 2, 3], [3, 2, 1, 0])[int(r.integers(4))]]
        paso = 1 if i < 0.45 else 0.5
        for k in range(int(4 / paso)):
            if k and r.random() < 0.88:
                self.pon("piano", t + k * paso * p, 2.5 * p, orden[k % 4] + (12 if k > 4 and r.random() < 0.3 else 0), 0.24 + 0.1 * i, float(r.uniform(-0.3, 0.3)), 0.02)
        if i > 0.35:
            for m in voces[:2 + (i > 0.6)]:
                self.pon("cuerdas", t, 4.4 * p, m, 0.16 + 0.2 * i, float(r.uniform(-0.6, 0.6)))
            self.pon("cuerdas", t, 4.4 * p, 48 + (raiz - 48) % 12, 0.2 * i + 0.1, 0.3)

    def enredo(self, t, p, i, n, clases, raiz) -> None:
        r, voces = self.rng, self.abre(clases, 60, 76, 3)
        grave = 40 + (raiz - 40) % 12
        bajo = [grave, self.cerca(clases, grave + 6), grave, grave + int(r.choice([-1, 1, 2]))]
        for b in ((0, 2) if i < 0.5 else (0, 1, 2, 3) if r.random() < 0.4 else (0, 2, 3)):
            self.pon("contrabajo", t + b * p, 0.9 * p, bajo[b], 0.6, -0.1)
        for b in (1, 3) if r.random() < 0.7 else (1, 2.5, 3):
            for m in voces:
                self.pon("pizzicato", t + b * p, 0.5, m, 0.26 + 0.12 * i, -0.4, 0.006)
        if i > 0.4:
            for k in range(8):
                self.pon("escobilla", t + (k / 2 + (0.09 if k % 2 else 0)) * p, 0.1, 0, 0.2 + 0.14 * (k % 4 == 2), 0.35, 0.004)
        if i > 0.55 and r.random() < 0.6:
            self.pon("madera", t + float(r.choice([1.5, 2.5, 3.5])) * p, 0.1, 74 + int(r.integers(6)), 0.3, 0.6)
        if i > 0.65:
            self.pon("bombo", t, 0.3, 40, 0.4)
            for m in voces[:2]:
                self.pon("clarinete", t, 3.6 * p, m - 12, 0.13, 0.3)

    def calma(self, t, p, i, n, clases, raiz) -> None:
        r, voces = self.rng, self.abre(clases, 57, 74, 4)
        self.pon("contrabajo", t, 2.6 * p, 41 + (raiz - 41) % 12, 0.4 + 0.1 * i, 0)
        for m in voces[:2 + (i > 0.4) + (i > 0.7)]:
            self.pon("cuerdas", t, 3.5 * p, m, 0.22 + 0.12 * i, float(r.uniform(-0.7, 0.7)))
        dibujo = ([0, 1, 2, 3, 2, 1], [0, 2, 1, 3, 1, 2], [3, 1, 2, 0, 2, 1])[int(r.integers(3))]
        for k in range(6):
            if r.random() < 0.55 + 0.4 * i:
                self.pon("arpa", t + k * p / 2, 1.5, voces[dibujo[k]] + 12 * (k == 3 and i > 0.5), 0.3 + 0.08 * (k == 0), 0.35, 0.015)
        if i > 0.6:
            for b in (1, 2):
                self.pon("escobilla", t + b * p, 0.12, 0, 0.12, -0.4)

    def canta(self, t: float, p: float, i: float, frase: int, clases: list[list[int]]) -> None:
        """El motivo sobre dos compases, dicho cada vez de otra manera."""
        r, tiempos = self.rng, self.como["tiempos"]
        forma, vez = self.pide[frase % 5], list(self.motivo)
        if forma == 1:
            vez = [(b, -s) for b, s in vez]
        elif forma == 2:
            vez = list(zip([b for b, _ in vez], [s for _, s in reversed(vez)]))
        elif forma == 3:
            vez = vez[:max(2, len(vez) // 2)]
        elif forma == 4:
            vez = [(b, s + int(r.integers(-1, 2))) for b, s in vez]
        bajo, alto = self.como["motivo"]
        parte = self.cerca(clases[0], r.uniform(bajo + 3, alto - 5))
        grado = min(range(-7, 63), key=lambda g: abs(self.nota(g) - parte))
        con = {"tension": ("piano", 0.42), "pena": ("cuerdas", 0.3) if i > 0.75 else ("piano", 0.5), "enredo": ("clarinete", 0.34) if frase % 2 else ("marimba", 0.55),
               "calma": ("campana", 0.2) if frase % 3 == 1 else ("piano", 0.4)}[self.tono]
        for k, (b, s) in enumerate(vez):
            if b >= 2 * tiempos:
                continue
            m = self.nota(grado + s)
            while m > alto:
                m -= 12
            while m < bajo:
                m += 12
            if float(b).is_integer() or k == len(vez) - 1:
                m = self.cerca(clases[min(len(clases) - 1, int(b // tiempos))], m)
            sigue = vez[k + 1][0] if k + 1 < len(vez) else b + 2
            self.pon(con[0], t + b * p, max(0.35, (sigue - b) * p * 1.05), m, con[1] * (0.8 + 0.3 * i), 0.15, 0.015)


def intensidad(t: float, fin: float, escenas: list[float], vueltas: int) -> float:
    """Cuánto suena todo, de 0 a 1: sube a cada escena, un poco dentro de ella y con cada vuelta."""
    entra = max((e for e in escenas if e <= t + 0.05), default=0.0)
    return min(1.0, 0.2 + 0.62 * (0.75 * entra + 0.25 * t) / max(fin, 1.0) + 0.16 * min(vueltas, 2))


def componer(tono: str, dura: float, semilla: int, golpes: list[float] = (), escenas: list[float] = (), final: float | None = None,
             cierra: bool = True, vez: int = 0) -> list[tuple]:
    """Las notas de una pieza de `dura` segundos: (con qué, en, dura, midi, fuerza, lado). `golpes` y `escenas`: en qué segundos caen.
    `final`: dónde cae el acorde que la cierra, o, si no `cierra`, dónde entra la música que sigue: ahí queda en suspenso.
    `vez`: cuántos tramos van antes en la historia; el segundo ya no empieza con tan poco."""
    c = Compositor(tono, semilla, vez)
    como, fin = c.como, dura if final is None else final
    tras = not cierra and any(abs(g - fin) < 0.05 for g in golpes)
    tiempos = como["tiempos"]
    cortes = [0.0]
    for g in sorted(golpes):
        if g - cortes[-1] > 1.5 and fin - g > 1.0:
            cortes.append(g)
    cortes.append(fin)
    frase = 0
    for v, (a, b) in enumerate(zip(cortes, cortes[1:])):
        # Los tiempos justos para que el golpe caiga en el primero; el último compás puede ser más corto o llevar uno más.
        todos = max(2, round((b - a) * c.bpm / 60))
        p, empiezan, c.hasta = (b - a) / todos, list(range(0, todos, tiempos)), b
        if todos % tiempos == 1 and len(empiezan) > 1:
            empiezan.pop()
        cuantos = len(empiezan)
        if v:
            c.corre = c.corre + VUELVE[(v - 1 + semilla) % 4]
            c.corre -= 12 * (c.corre > 6) - 12 * (c.corre < -6)
            c.motivo = [(x, -s) for x, s in c.motivo]
            c.voces = []
        progresiones, elegida = como["vuelve" if v % 2 else "sigue"], ()
        plan = []
        while len(plan) < cuantos:
            otras = [x for x in progresiones if x != elegida] or progresiones
            elegida = otras[int(c.rng.integers(len(otras)))]
            plan += elegida
        plan = plan[:cuantos]
        if cuantos > 1:
            plan[-1] = 5
        acordes = [c.acorde(g, bool(c.rng.random() < (0.55 if tono in ("calma", "pena") else 0.25))) for g in plan]
        for n in range(cuantos):
            t, raiz = a + empiezan[n] * p, c.nota(plan[n] - 1) % 12
            i = intensidad(t, fin, list(escenas), v + vez)
            if n == cuantos - 1 and (v < len(cortes) - 2 or tras):
                # Antes del golpe se quedan solos un hilo agudo y uno grave: el hueco es lo que lo hace fuerte.
                largo = b - t
                c.pon("cuerdas", t, largo * 0.97, c.cerca(acordes[n], 81), 0.2, 0.3, 0)
                c.pon("cuerdas", t, largo * 0.9, 36 + (raiz - 36) % 12, 0.22, 0, 0)
                continue
            getattr(c, tono)(t, p, i, n, acordes[n], raiz)
            if n % 2 == 0:
                # Entra cuando ya se sabe dónde se está, y calla una frase de cada cuatro hasta que todo crece.
                if (i > 0.25 or n >= 2) and (frase % 4 != 3 or i > 0.7):
                    c.canta(t, p, i, frase, acordes[n:n + 2])
                frase += 1
    c.hasta = math.inf
    if cierra and dura - fin > 0.2:
        _cierra(c, fin, dura - fin + 0.5)
    elif dura - fin > 0.2:
        # Lo que queda sonando mientras entra la música que sigue.
        for m in c.voces[:3]:
            c.pon("cuerdas", fin - 0.3, dura - fin + 0.3, m, 0.35, 0, 0)
    return sorted(c.notas, key=lambda x: x[1])


def _cierra(c: Compositor, en: float, dura: float) -> None:
    """El último acorde, con la última cara. En la tensión queda abierto: la quinta sin decir si acaba bien."""
    grado = 5 if c.como["final"] == "abierto" else 1
    clases = [c.nota(3 + 1) % 12, c.nota(1) % 12] if grado == 5 else c.acorde(1, False)
    raiz = c.nota(grado - 1) % 12
    for m in c.abre(clases, 52, 72, 3 if grado == 1 else 2):
        c.pon("cuerdas", en, dura, m, 0.85, float(c.rng.uniform(-0.6, 0.6)), 0)
    c.pon("cuerdas", en, dura, 36 + (raiz - 36) % 12, 0.7, 0, 0)
    con = {"tension": ("piano", 40), "pena": ("piano", 60), "enredo": ("marimba", 72), "calma": ("arpa", 72)}[c.tono]
    for k, m in enumerate([x for x in range(con[1], con[1] + 20) if x % 12 in clases][:4]):
        c.pon(con[0], en + (k * 0.07 if c.tono != "enredo" else 0), max(dura, 3), m, 0.6, 0.2 * k - 0.3, 0)
    if c.tono == "enredo":
        c.pon("contrabajo", en, 1.0, 40 + (raiz - 40) % 12, 0.8, 0, 0)
        c.pon("bombo", en, 0.3, 40, 0.5, 0, 0)


# ---------- Con qué se toca ----------

def hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def reloj(dura: float) -> np.ndarray:
    return np.arange(max(1, int(dura * SR)), dtype=np.float32) / SR


def pasa(x: np.ndarray, bajo: float, alto: float) -> np.ndarray:
    """Deja lo que hay entre dos frecuencias, con bordes suaves."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (bajo / np.maximum(f, 1)) ** 4) / np.sqrt(1 + (f / alto) ** 4), len(x)).astype(np.float32)


class Orquesta:
    def __init__(self, semilla: int):
        self.rng, self.hechas, self.ondas = np.random.default_rng(semilla + 1), {}, {}

    def onda(self, f: float, corte: float, impares: bool) -> np.ndarray:
        """Un ciclo con sus armónicos, los que caben sin pasar de lo que se oye."""
        clave = (round(12 * math.log2(f)), corte, impares)
        if clave not in self.ondas:
            k = np.arange(1, max(2, min(40, int(11000 / f)) + 1))
            fuerza = np.exp(-k * f / corte) / k ** (0.9 if not impares else 1.0)
            if impares:
                fuerza[1::2] *= 0.12
            fase = np.linspace(0, 2 * np.pi, 2049)[:, None] * k
            x = (np.sin(fase) * fuerza).sum(1)
            self.ondas[clave] = (x / np.sqrt(np.mean(x ** 2)) * 0.5).astype(np.float32)
        return self.ondas[clave]

    def gira(self, onda: np.ndarray, f: float, t: np.ndarray, tiembla: float) -> np.ndarray:
        """Lee ese ciclo a la frecuencia de la nota, con su vibrato, que entra poco a poco."""
        r = float(self.rng.uniform(4.6, 5.6))
        fase = float(self.rng.random()) + f * t + tiembla * f / (2 * np.pi * r) * np.minimum(1, t / 0.7) * np.sin(2 * np.pi * r * t + float(self.rng.uniform(0, 6)))
        en = (fase % 1.0) * 2048
        k = en.astype(np.int32)
        return onda[k] + (onda[k + 1] - onda[k]) * (en - k)

    def arco(self, midi: float, dura: float, corte: float, voces: tuple, ataque: float, suelta: float, tiembla: float, impares=False) -> np.ndarray:
        """Lo que se sostiene: varias voces un poco desafinadas en cada lado."""
        t, f = reloj(dura + suelta), hz(midi)
        onda, lados = self.onda(f, corte, impares), []
        for lado in (1, -1):
            lados.append(sum(self.gira(onda, f * 2 ** (lado * d / 1200), t, tiembla) for d in voces) / math.sqrt(len(voces)))
        ataque = min(ataque, dura * 0.4)
        sobre = np.sin(np.pi / 2 * np.minimum(1, t / ataque)) ** 2 * np.cos(np.pi / 2 * np.clip((t - dura) / suelta, 0, 1)) ** 2
        return np.stack(lados) * sobre * (0.92 + 0.08 * np.sin(2 * np.pi * t / max(dura, 1) * 0.5))

    def pulsada(self, midi: float, dura: float, parciales, cola: float, cae: float, golpe: float, suave: float = 0.002) -> np.ndarray:
        """Lo que se toca y se apaga: cada parcial a su paso, los agudos antes."""
        f, t = hz(midi), reloj(dura)
        x = np.zeros((2, len(t)), dtype=np.float32)
        for n, (mas, fuerza) in enumerate(parciales):
            if f * mas > 12000:
                continue
            parcial = np.exp(-t * mas ** cae / cola) * fuerza
            for lado in (0, 1):
                x[lado] += parcial * np.sin(2 * np.pi * f * mas * (1 + (0.0004 if lado else -0.0004)) * t + (0.9 * lado * n))
        n = min(len(t), int(0.03 * SR))
        x[:, :n] += golpe * pasa(self.rng.standard_normal(int(0.03 * SR)).astype(np.float32), 300, 3500)[:n] * np.exp(-t[:n] * 220)
        return x * np.minimum(1, t / suave) * np.minimum(1, (t[-1] - t) / 0.04 + 1e-4)

    def ruido(self, dura: float, bajo: float, alto: float, cae: float, entra: float = 0.002) -> np.ndarray:
        t = reloj(dura)
        x = np.stack([pasa(self.rng.standard_normal(len(t)).astype(np.float32), bajo, alto) for _ in range(2)])
        return x * np.exp(-t * cae) * np.minimum(1, t / entra)

    def tambor(self, desde: float, hasta: float, dura: float, cae: float) -> np.ndarray:
        t = reloj(dura)
        x = np.sin(2 * np.pi * np.cumsum(hasta + (desde - hasta) * np.exp(-t * 26)) / SR)
        x = np.tanh(1.8 * x * np.exp(-t * cae)) * np.minimum(1, t / 0.004) * np.minimum(1, (t[-1] - t) / 0.05 + 1e-4)
        return np.stack([x, x]).astype(np.float32)

    def suena(self, que: str, midi: float, dura: float) -> np.ndarray:
        if que == "cuerdas":
            return self.arco(midi, dura, 1600 if midi < 50 else 3200 if midi < 76 else 4200, (-9, -3, 4, 10), 0.45, 0.7, 0.004) * 0.6
        if que == "clarinete":
            return self.arco(midi, dura, 3000, (-1.5,), 0.05, 0.12, 0.003, impares=True) * 0.6
        # Lo que se apaga solo suena siempre igual con la misma nota: se guarda, con dos tomas para que no sea la misma.
        clave = (que, round(midi), min(6, math.ceil(dura * 2)), int(self.rng.integers(2)))
        if clave not in self.hechas:
            f, d = hz(midi), clave[2] / 2
            if que == "piano":
                parciales = [(k * math.sqrt(1 + 0.0004 * k * k), k ** -1.25 * math.exp(-k * f / 5000)) for k in range(1, 11)]
                x = self.pulsada(midi, min(6, d + 1.5), parciales, 1.9 * (220 / f) ** 0.45, 0.6, 0.05, 0.006)
            elif que == "pizzicato":
                x = self.pulsada(midi, 0.8, [(k, k ** -1.1) for k in range(1, 9)], 0.17 * (400 / f) ** 0.3, 0.7, 0.18, 0.003)
            elif que == "grave":
                x = self.pulsada(midi, 0.6, [(k, k ** -0.8) for k in range(1, 14)], 0.16, 0.45, 0.25, 0.008)
            elif que == "contrabajo":
                x = np.tanh(1.5 * self.pulsada(midi, 1.4, [(1, 1), (2, 0.6), (3, 0.35), (4, 0.2), (5, 0.1)], 0.6, 0.6, 0.12, 0.006))
            elif que == "marimba":
                x = self.pulsada(midi, 1.2, [(1, 1), (3.93, 0.28), (9.2, 0.07)], 0.34 * (440 / f) ** 0.4, 0.8, 0.12)
            elif que == "arpa":
                x = self.pulsada(midi, 2.4, [(k, k ** -1.4) for k in range(1, 9)], 0.85 * (330 / f) ** 0.4, 0.7, 0.06, 0.004)
            elif que == "campana":
                x = self.pulsada(midi, 3.0, [(1, 1), (2.76, 0.4), (5.4, 0.15)], 1.1, 0.7, 0.03, 0.004)
            elif que == "latido":
                x = self.tambor(95, 52, 0.45, 9) + 0.25 * self.ruido(0.45, 90, 420, 26, 0.004)
            elif que == "bombo":
                x = self.tambor(120, 58, 0.35, 12) * 0.8
            elif que == "escobilla":
                x = self.ruido(0.16, 3500, 9000, 34, 0.006)
            elif que == "reloj":
                x = self.ruido(0.05, 1800, 5200, 130, 0.001) * 1.4
            elif que == "madera":
                x = self.pulsada(midi, 0.16, [(1, 1), (2.6, 0.4)], 0.03, 0.4, 0.2)
            else:
                raise KeyError(que)
            self.hechas[clave] = x.astype(np.float32)
        return self.hechas[clave]


def sala(x: np.ndarray, cola: float, cuanto: float, semilla: int) -> np.ndarray:
    """La pieza en una sala: su eco, sin graves que lo embarren, y un hueco suave donde está la voz."""
    n, largo, antes = x.shape[1], 1 << 19, SR // 10
    rng, t, f = np.random.default_rng(semilla + 2), reloj(cola), np.fft.rfftfreq(largo, 1 / SR)
    voz = 1 - 0.3 * np.exp(-(np.log2(np.maximum(f, 1) / 1700) / 0.9) ** 2)
    brillo = 1 + 0.9 / (1 + (1100 / np.maximum(f, 1)) ** 2)
    limpio = voz * brillo / np.sqrt(1 + (32 / np.maximum(f, 1)) ** 4)
    for lado in (0, 1):
        eco = np.zeros(int(0.018 * SR) + len(t), dtype=np.float32)
        eco[-len(t):] = pasa((rng.standard_normal(len(t)) * np.exp(-6.9 * t / cola)).astype(np.float32), 180, 4200)
        eco /= np.sqrt(np.sum(eco ** 2))
        # Por trozos: un video de media hora no cabe de una vez.
        nucleo = np.roll(np.fft.irfft(limpio * (1 + cuanto * np.fft.rfft(eco, largo)), largo), antes)[:int((cola + 0.4) * SR)]
        nucleo, paso = np.fft.rfft(nucleo.astype(np.float32), largo), largo - len(nucleo)
        sale = np.zeros(n + largo + antes, dtype=np.float32)
        for a in range(0, n, paso):
            sale[a:a + largo] += np.fft.irfft(np.fft.rfft(x[lado, a:min(n, a + paso)], largo) * nucleo, largo).astype(np.float32)
        x[lado] = sale[antes:antes + n]
    return x


def tocar(notas: list[tuple], dura: float, tono: str, semilla: int) -> np.ndarray:
    """El sonido de esas notas, de `dura` segundos, a −1,5 dB de su tope."""
    n, orquesta = int(round(dura * SR)), Orquesta(semilla)
    mezcla = np.zeros((2, n), dtype=np.float32)
    for que, en, largo, midi, fuerza, lado in notas:
        a = int(en * SR)
        if a >= n:
            continue
        x = orquesta.suena(que, midi, largo)[:, :n - a]
        angulo = (lado + 1) * math.pi / 4
        mezcla[0, a:a + x.shape[1]] += x[0] * (fuerza * math.cos(angulo) * 1.3)
        mezcla[1, a:a + x.shape[1]] += x[1] * (fuerza * math.sin(angulo) * 1.3)
    mezcla = sala(mezcla, *TONOS[tono]["sala"], semilla)
    # Los picos se doblan antes de llegar al tope: nada se corta.
    mezcla *= 0.9 / (np.percentile(np.abs(mezcla), 99.7) + 1e-9)
    mezcla = np.tanh(mezcla * 0.8)
    return mezcla * (0.84 / (np.max(np.abs(mezcla)) + 1e-9))


def golpe(tipo: int, semilla: int) -> np.ndarray:
    """Tres distintos, de 3,2 s con su cola: un impacto grave, unas cuerdas que chocan y dos latidos."""
    o, dura = Orquesta(semilla + 10 * tipo), 3.2
    x = np.zeros((2, int(dura * SR)), dtype=np.float32)

    def suma(y: np.ndarray, en: float, fuerza: float) -> None:
        a = int(en * SR)
        y = y[:, :x.shape[1] - a]
        x[:, a:a + y.shape[1]] += y * fuerza

    raiz = 36 + tonica_de(semilla)
    if tipo % 3 == 0:
        suma(o.tambor(150, 41, 1.9, 2.4), 0, 0.9)
        suma(o.ruido(1.6, 60, 900, 4.5, 0.003), 0, 0.5)
        suma(o.ruido(0.25, 500, 3200, 24), 0, 0.35)
        for m in (raiz, raiz + 1, raiz + 12):
            suma(o.suena("piano", m, 3), 0, 0.3)
    elif tipo % 3 == 1:
        for m in (raiz + 12, raiz + 13, raiz + 18, raiz + 24, raiz + 25):
            suma(o.arco(m, 0.5, 3200, (-14, -5, 6, 15), 0.03, 1.3, 0.006), 0, 0.24)
        suma(o.tambor(120, 46, 1.4, 3.4), 0, 0.7)
        suma(o.ruido(0.5, 200, 2400, 10, 0.004), 0, 0.3)
    else:
        for en, fuerza in ((0, 0.95), (0.34, 0.65)):
            suma(o.tambor(105, 47, 1.0, 5), en, fuerza)
            suma(o.ruido(0.6, 80, 650, 9, 0.004), en, fuerza * 0.55)
        suma(o.arco(raiz, 1.6, 700, (-8, 8), 0.5, 1.0, 0.003), 0.3, 0.3)
    x = sala(x, 2.4, 0.4, semilla + tipo)
    t = reloj(dura)[:x.shape[1]]
    x = np.tanh(x * 1.1) * np.minimum(1, (dura - t) / 0.8)
    return x * (0.84 / (np.max(np.abs(x)) + 1e-9))
