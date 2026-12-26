# Estudio Stickman · MELODÍAS PROPIAS, una por tono de historia. Las toca sonidos.py según la `musica` de src/ficha.ts.
#
#   intriga    misterio, un robo, algo que no cuadra      84 pulsos, re menor: contrabajo pellizcado, caña y celesta
#   aventura   un viaje, una carrera, una hazaña         126 pulsos, sol mayor: cuerda a golpes, trompa y tambores
#   ternura    una amistad, una pérdida, algo pequeño     76 pulsos, fa mayor a tres: caja de música, flauta y cuerda
#   travesura  un enredo, una torpeza, humor             112 pulsos, do mayor: fagot, xilófono y pellizcos a contratiempo
#
# Todo es nuestro: las notas están escritas aquí y los instrumentos son sumas de senos; no hay ni una grabación.
# No suenan a bucle porque no lo son: cada melodía son cuatro frases distintas de ocho compases (tema, respuesta, puente y
# final) y, al volver, el tema llega adornado, con otro instrumento y otro acompañamiento. Si el video es más largo que la
# forma entera, sigue un tono más arriba. `compases()` dice qué suena en cada compás: así se comprueba que no se repite.
import math

SR = 44100
_NOTA = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(nombre):
    """«Bb4» → 70"""
    s = _NOTA[nombre[0]] + nombre.count("#") - nombre[1:].count("b")
    return 12 * (int(nombre[-1]) + 1) + s


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def frase(texto):
    """«A4:1 r:.5 | …» → un compás por barra, cada uno con sus (nota o None, tiempos)"""
    return [[(None if x.split(":")[0] == "r" else midi(x.split(":")[0]), float(x.split(":")[1])) for x in c.split()] for c in texto.split("|")]


def acordes(texto):
    """«Dm Bb A7» → (bajo, [notas])"""
    fuera = []
    for x in texto.split():
        raiz = x[:2] if x[1:2] in ("b", "#") else x[:1]
        tipo = x[len(raiz):]
        r = (_NOTA[raiz[0]] + raiz.count("#") - raiz[1:].count("b")) % 12
        tercera, quinta = (3 if tipo.startswith(("m", "o")) else 4), (6 if tipo.startswith("o") else 7)
        fuera.append((r, [0, tercera, quinta] + ([10] if tipo.endswith("7") else [])))
    return fuera


MELODIAS = {
    "intriga": {
        "bpm": 84, "tiempos": 4, "voces": ("cana", "celesta", "cana", "cuerda", "celesta", "cana"), "nivel": 1.0,
        "frases": {
            "A": ("Dm Dm Bb A7 Dm Gm A7 Dm",
                  "r:1 A4:.5 Bb4:.5 A4:1 F4:1 | G4:1.5 F4:.5 E4:1 D4:1 | r:.5 F4:.5 Bb4:1 A4:.5 G4:.5 F4:1 | E4:2 C#4:1 r:1"
                  "| r:1 D4:.5 E4:.5 F4:1 A4:1 | Bb4:1.5 A4:.5 G4:1 D4:1 | C#4:.5 E4:.5 G4:1 F4:.5 E4:.5 C#4:1 | D4:3 r:1"),
            "B": ("Bb F Gm Dm Eb Bb Eo A7",
                  "D5:2 C5:.5 Bb4:.5 F4:1 | A4:1.5 C5:.5 F4:2 | r:.5 G4:.5 Bb4:.5 D5:.5 C5:1 Bb4:1 | A4:3 r:1"
                  "| G4:1 Bb4:1 Eb5:1.5 D5:.5 | D5:1 Bb4:.5 F4:.5 Bb4:2 | E4:.5 G4:.5 Bb4:1 A4:.5 G4:.5 E4:1 | C#4:1 E4:1 A4:1 r:1"),
            "C": ("Gm A7 Dm Bb Gm Eo A7 A7",
                  "r:2 D5:.5 r:.5 D5:.5 r:.5 | C#5:.5 r:1.5 E5:.5 r:1.5 | F5:1 r:1 D5:.5 A4:.5 r:1 | r:1 Bb4:.5 r:.5 F4:.5 r:1.5"
                  "| G4:.5 A4:.5 Bb4:.5 C5:.5 D5:2 | r:1 Bb4:1 G4:.5 r:.5 E4:1 | A4:.5 r:.5 A4:.5 r:.5 G4:.5 r:.5 E4:1 | C#4:4"),
            "D": ("Dm C Bb F Gm Dm A7 Dm",
                  "D5:1.5 E5:.5 F5:1 A4:1 | G4:1 C5:1 E5:.5 D5:.5 C5:1 | Bb4:2 D5:1 F4:1 | A4:1 G4:.5 F4:.5 C4:2"
                  "| Bb3:1 D4:1 G4:1.5 F4:.5 | F4:1 E4:.5 D4:.5 A3:2 | r:1 C#4:1 E4:.5 G4:.5 A4:1 | D4:4"),
        },
        "forma": ("A", "B", "C", "A+", "D", "B+"),
    },
    "aventura": {
        "bpm": 126, "tiempos": 4, "voces": ("trompa", "cuerda", "flauta", "trompa", "flauta", "trompa"), "nivel": 1.0,
        "frases": {
            "A": ("G G C G Em C D D",
                  "D4:1 G4:1.5 A4:.5 B4:1 | D5:2 B4:1 G4:1 | E4:1 G4:1 C5:1.5 B4:.5 | B4:3 r:1"
                  "| G4:.5 A4:.5 B4:1 E5:1.5 D5:.5 | C5:1 B4:.5 A4:.5 G4:1 E4:1 | F#4:1 A4:1 D5:1.5 C5:.5 | A4:3 r:1"),
            "B": ("Em Bm C G Am Em F D",
                  "E5:1.5 D5:.5 B4:2 | D5:1 C#5:.5 B4:.5 F#4:2 | G4:.5 A4:.5 C5:1 E5:1 D5:.5 C5:.5 | D5:2 B4:1 r:1"
                  "| C5:1 B4:.5 A4:.5 E4:1 A4:1 | B4:1.5 A4:.5 G4:1 E4:1 | F4:1 A4:1 C5:1 F5:1 | E5:.5 D5:.5 C5:.5 A4:.5 D5:2"),
            "C": ("C D Bm Em C Am D D",
                  "r:1 G4:.5 G4:.5 E5:2 | r:1 A4:.5 A4:.5 F#5:2 | F#5:.5 E5:.5 D5:1 B4:2 | r:.5 B4:.5 E5:.5 F#5:.5 G5:2"
                  "| E5:1 C5:1 G4:1 C5:1 | A4:.5 B4:.5 C5:.5 D5:.5 E5:2 | D5:1 r:.5 D5:.5 F#5:1 E5:1 | D5:4"),
            "D": ("G Bm Em C G D C G",
                  "G5:1.5 F#5:.5 D5:2 | F#5:1 E5:1 D5:1 B4:1 | E5:.5 D5:.5 B4:1 G4:1 B4:1 | C5:1.5 D5:.5 E5:2"
                  "| D5:1 B4:1 G4:1 B4:1 | A4:1 D5:1 F#4:1 A4:1 | G4:.5 C5:.5 E5:1 D5:.5 C5:.5 A4:1 | G4:4"),
        },
        "forma": ("A", "B", "A+", "C", "D", "B+", "C+", "A*"),
    },
    "ternura": {
        "bpm": 76, "tiempos": 3, "voces": ("caja", "flauta", "caja", "flauta", "cuerda", "caja"), "nivel": 1.0,
        "frases": {
            "A": ("F Dm Bb C F Am Bb F",
                  "A4:1 C5:1 F5:1 | E5:1.5 D5:.5 A4:1 | Bb4:1 D5:1 F5:1 | E5:2 C5:1"
                  "| C5:1 A4:1 F4:1 | E4:.5 A4:.5 C5:1 E5:1 | D5:1.5 C5:.5 Bb4:1 | A4:3"),
            "B": ("Dm Am Bb F Gm Dm C C",
                  "D5:2 F5:1 | E5:1 C5:2 | D5:1 Bb4:.5 C5:.5 D5:1 | C5:2 A4:1"
                  "| Bb4:1 G4:1 D5:1 | F5:1.5 E5:.5 D5:1 | E5:1 C5:1 G4:1 | C5:3"),
            "C": ("Bb C Am Dm Gm C F F",
                  "r:1 F5:1 D5:1 | G5:1.5 F5:.5 E5:1 | C5:1 E5:1 A5:1 | F5:3"
                  "| r:1 D5:.5 E5:.5 F5:1 | E5:1 D5:.5 C5:.5 Bb4:1 | A4:1 C5:1 A5:1 | G5:2 F5:1"),
            "D": ("F Gm Am Bb F Dm C F",
                  "F5:1 G5:.5 A5:.5 C5:1 | Bb4:1 D5:1 G5:1 | A5:1.5 G5:.5 E5:1 | D5:1 F5:2"
                  "| C5:1 F5:1 A4:1 | D5:1 E5:.5 F5:.5 A5:1 | G5:1 E5:1 C5:1 | F5:3"),
        },
        "forma": ("A", "B", "C", "A+", "D", "B+", "C+"),
    },
    "travesura": {
        "bpm": 112, "tiempos": 4, "voces": ("fagot", "xilofono", "fagot", "cana", "xilofono", "fagot"), "nivel": 1.0,
        "frases": {
            "A": ("C C F C Am D7 G7 G7",
                  "G3:.5 r:.5 C4:.5 r:.5 E4:.5 D#4:.5 E4:1 | G4:.5 r:.5 E4:.5 r:.5 C4:1 r:1 | A3:.5 r:.5 C4:.5 F4:.5 A4:.5 G#4:.5 A4:1 | G4:1.5 E4:.5 C4:1 r:1"
                  "| C4:.5 B3:.5 C4:.5 E4:.5 A4:1 E4:1 | F#4:.5 r:.5 A4:.5 r:.5 D4:.5 E4:.5 F#4:1 | G4:.5 F4:.5 D4:.5 B3:.5 G3:1 r:1 | r:1 G3:.5 A3:.5 B3:.5 r:1.5"),
            "B": ("F G Em Am Dm G7 C C",
                  "A4:.5 C5:.5 F5:.5 r:.5 C5:.5 A4:.5 r:1 | B4:.5 D5:.5 G5:.5 r:.5 D5:.5 B4:.5 r:1 | G5:.5 F#5:.5 G5:.5 E5:.5 B4:1 r:1 | C5:.5 r:.5 E5:.5 r:.5 A4:1 r:1"
                  "| D5:.5 C#5:.5 D5:.5 F5:.5 A5:1 r:1 | G5:.5 r:.5 F5:.5 r:.5 D5:.5 B4:.5 r:1 | C5:.5 D5:.5 E5:.5 G5:.5 C5:1 r:1 | r:2 G4:.5 G#4:.5 A4:.5 B4:.5"),
            "C": ("Am E7 Am C7 F C D7 G7",
                  "E4:1 A4:.5 r:.5 C5:1 B4:.5 A4:.5 | G#4:1 r:.5 B4:.5 E4:1 r:1 | A4:.5 r:.5 C5:.5 r:.5 E5:.5 D#5:.5 E5:1 | Bb4:.5 r:.5 G4:.5 r:.5 E4:1 r:1"
                  "| F4:.5 A4:.5 C5:.5 r:.5 A4:.5 C5:.5 r:1 | E4:.5 G4:.5 C5:.5 r:.5 G4:1 r:1 | F#4:.5 G4:.5 A4:.5 C5:.5 D5:1 r:1 | B4:.5 A#4:.5 B4:.5 r:.5 G4:.5 r:1.5"),
            "D": ("C Eb F G C Ab Dm G7",
                  "C5:.5 r:1 G4:.5 E4:.5 r:.5 C4:1 | D#5:.5 r:1 Bb4:.5 G4:.5 r:.5 Eb4:1 | F5:.5 E5:.5 F5:.5 r:.5 A4:.5 C5:.5 r:1 | D5:.5 r:.5 G5:.5 r:.5 B4:.5 r:1.5"
                  "| E5:.5 D#5:.5 E5:.5 G5:.5 E5:.5 C5:.5 r:1 | C5:.5 Eb5:.5 Ab4:.5 r:.5 C5:1 r:1 | A4:.5 r:.5 D5:.5 r:.5 F5:.5 E5:.5 D5:1 | B4:.5 r:.5 G4:.5 r:.5 G4:.5 r:1.5"),
        },
        "forma": ("A", "B", "C", "A+", "D", "B+", "C+", "A*"),
    },
}


def _varia(compas, i, como):
    """el tema al volver: `+` lo adorna (la nota larga saluda a su vecina), `*` lo pasa a otra octava y lo parte"""
    if not como:
        return compas
    fuera = []
    for j, (m, d) in enumerate(compas):
        if m is None:
            fuera.append((m, d))
        elif como == "+" and d >= 1 and (i + j) % 2 == 0:
            fuera += [(m, d - 0.5), (m + (2 if (i + j) % 4 else -1), 0.25), (m, 0.25)]
        elif como == "*" and d >= 1:
            fuera += [(m + 12, d / 2), (m, d / 2)]
        else:
            fuera.append((m + (12 if como == "*" and i % 2 else 0), d))
    return fuera


def compases(nombre, segundos):
    """lo que suena en cada compás hasta llenar `segundos`: melodía, acorde, voz y acompañamiento"""
    M = MELODIAS[nombre]
    dura = M["tiempos"] * 60 / M["bpm"]
    fuera, s = [], 0
    while len(fuera) * dura < segundos:
        f = M["forma"][s % len(M["forma"])]
        sube = 2 * (s // len(M["forma"]))  # la forma entera otra vez: un tono más arriba
        armonia, texto = M["frases"][f[0]]
        for i, (c, a) in enumerate(zip(frase(texto), acordes(armonia))):
            c = [(None if m is None else m + sube, d) for m, d in _varia(c, i, f[1:])]
            fuera.append({"melodia": c, "acorde": ((a[0] + sube) % 12, a[1]), "voz": M["voces"][s % len(M["voces"])],
                          "base": s % 4, "i": i, "seccion": f, "cierra": i == 7})
        s += 1
    return fuera


# ───────────── instrumentos: sumas de senos, sin grabaciones ─────────────
def _suma(f, seg, parciales, env, vibra=0.0):
    N = int(seg * SR)
    y = [0.0] * N
    for r, a, caida in parciales:
        if f * r > 9000:
            continue
        w = 2 * math.pi * f * r / SR
        # oscilador por recurrencia: mucho más rápido que un seno por muestra
        if vibra:
            fase = 0.0
            for i in range(N):
                fase += w * (1 + vibra * math.sin(i * 0.00074) * min(1.0, i / 12000))
                y[i] += a * math.sin(fase) * math.exp(-i / SR * caida)
        else:
            k, s1, s2 = 2 * math.cos(w), 0.0, -math.sin(w)
            baja, g = math.exp(-caida / SR), a
            for i in range(N):
                y[i] += s1 * g
                s1, s2 = k * s1 - s2, s1
                g *= baja
    ataque, suelta = env
    na, ns = max(1, int(ataque * SR)), max(1, int(suelta * SR))
    for i in range(min(na, N)):
        y[i] *= i / na
    for i in range(min(ns, N)):
        y[N - 1 - i] *= i / ns
    return y


INSTRUMENTOS = {
    # nombre: (parciales (armónico, fuerza, caída por segundo), (ataque, suelta), cola en segundos, vibrato, fuerza)
    "cana": (((1, 1, 0.4), (3, 0.34, 0.8), (5, 0.12, 1.4), (2, 0.05, 1)), (0.03, 0.07), 0.05, 0.004, 0.3),
    "celesta": (((1, 1, 2.6), (4, 0.24, 6), (2, 0.1, 4), (8.1, 0.05, 12)), (0.002, 0.1), 1.1, 0, 0.34),
    "caja": (((1, 1, 2.2), (3.01, 0.3, 5), (5.9, 0.14, 9), (2, 0.12, 3)), (0.002, 0.12), 1.5, 0, 0.36),
    "flauta": (((1, 1, 0.2), (2, 0.2, 0.6), (3, 0.06, 1)), (0.06, 0.1), 0.08, 0.005, 0.32),
    "cuerda": (((1, 1, 0.2), (2, 0.5, 0.3), (3, 0.3, 0.4), (4, 0.16, 0.6), (5, 0.08, 0.8)), (0.09, 0.14), 0.14, 0.004, 0.2),
    "trompa": (((1, 1, 0.5), (2, 0.6, 0.9), (3, 0.34, 1.5), (4, 0.14, 2.4), (5, 0.06, 3)), (0.035, 0.09), 0.07, 0, 0.24),
    "fagot": (((1, 0.8, 1.5), (2, 0.8, 2), (3, 0.5, 3), (4, 0.26, 4), (6, 0.1, 6)), (0.012, 0.05), 0.0, 0, 0.26),
    "xilofono": (((1, 1, 9), (3, 0.3, 16), (6.2, 0.1, 30)), (0.002, 0.06), 0.35, 0, 0.42),
    "pellizco": (((1, 1, 6), (2, 0.5, 9), (3, 0.26, 13), (4, 0.12, 18)), (0.003, 0.05), 0.3, 0, 0.3),
    "bajo": (((1, 1, 3), (2, 0.4, 5), (3, 0.12, 8)), (0.006, 0.08), 0.3, 0, 0.5),
    "arpa": (((1, 1, 3.2), (2, 0.34, 6), (3, 0.12, 9)), (0.004, 0.1), 0.7, 0, 0.26),
    "colchon": (((1, 1, 0), (2, 0.28, 0), (3, 0.1, 0)), (0.5, 0.6), 0.45, 0.003, 0.09),
}


def _golpes():
    """tambor, escobilla y tic, sin azar: siempre el mismo archivo"""
    r, ruido = 12345, []
    for _ in range(int(0.12 * SR)):
        r = (r * 1103515245 + 12345) & 0x7FFFFFFF
        ruido.append(r / 0x3FFFFFFF - 1)
    tambor, fase = [], 0.0
    for i in range(int(0.3 * SR)):
        t = i / SR
        fase += 2 * math.pi * (62 + 60 * math.exp(-t * 26)) / SR
        tambor.append(math.sin(fase) * math.exp(-t * 11) * min(1, i / 60))
    escobilla, s = [], 0.0
    for i, v in enumerate(ruido):
        s += 0.35 * (v - s)
        escobilla.append((v - s) * math.exp(-i / 900) * min(1, i / 90))
    tic = [math.sin(2 * math.pi * 1850 * i / SR) * math.exp(-i / 170) for i in range(int(0.03 * SR))]
    return {"tambor": tambor, "escobilla": escobilla, "tic": tic}


def _acompana(nombre, c, tiempos):
    """las notas del acompañamiento de un compás: (tiempo, instrumento, nota midi o golpe, dura, fuerza)"""
    r, notas = c["acorde"]
    bajo = 36 + r if r >= 2 else 48 + r  # entre re2 y do#3: por debajo de la voz
    tono = [48 + r + x if r >= 5 else 60 + r + x for x in notas]  # el acorde, en el centro
    b, i, y = c["base"], c["i"], []
    if nombre == "intriga":
        pasos = {0: ((0, 0), (1.5, 7), (2.5, 0)), 1: ((0, 0), (2, 7), (3, 12)), 2: ((0, 0), (3.5, 0)), 3: ((0, 0), (1, 7), (2, 12), (3, 7))}[b]
        y += [(t, "bajo", bajo + x, 0.5, 1) for t, x in pasos]
        if b != 2:
            y += [(t, "pellizco", tono[(k + i) % len(tono)], 0.25, 0.7) for k, t in enumerate((1, 2.5, 3.5) if b == 1 else (0.5, 1.5, 3))]
        y += [(t, "tic", None, 0, 0.12 if t % 2 else 0.2) for t in range(4)]
        y += [(0, "colchon", m, 4, 1) for m in tono[:3]] if b in (1, 2, 3) else []
        if c["cierra"]:
            y += [(2 + k * 0.5, "celesta", tono[k % 3] + 12, 0.5, 0.6) for k in range(4)]
    elif nombre == "aventura":
        ritmo = ((0, 1, 1.5, 2, 3, 3.5), (0, 0.5, 1, 2, 2.5, 3), (0, 1.5, 3), (0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5))[b]
        y += [(t, "pellizco", tono[(k * 2 + i) % len(tono)] - (12 if t in (0, 2) else 0), 0.25, 1) for k, t in enumerate(ritmo)]
        y += [(0, "bajo", bajo, 1, 0.9), (2, "bajo", bajo + (7 if i % 2 else 0), 1, 0.75)]
        y += [(t, "tambor", None, 0, g) for t, g in (((0, 0.5), (2, 0.4), (3.5, 0.25)), ((0, 0.5), (1.5, 0.3), (2.5, 0.35)), ((0, 0.45),), ((0, 0.5), (1, 0.25), (2, 0.45), (3, 0.3)))[b]]
        y += [(t / 2, "escobilla", None, 0, 0.09 if t % 2 else 0.05) for t in range(8)] if b != 2 else []
        y += [(0, "colchon", m, 4, 1.2) for m in tono[:3]]
        if c["cierra"]:
            y += [(2.5 + k * 0.5, "tambor", None, 0, 0.3 + k * 0.08) for k in range(3)]
    elif nombre == "ternura":
        orden = ((0, 1, 2, 1, 2, 1), (0, 2, 1), (0, 1, 2, 3, 2, 1), (0, 2, 1, 2))[b]
        alto = tono[:3] + [tono[0] + 12]
        y += [(k * 3 / len(orden), "arpa", alto[(x + i) % 4 if b == 2 else x], 0.7, 0.9) for k, x in enumerate(orden)]
        y += [(0, "bajo", bajo, 1.6, 0.6)] + ([(2, "bajo", bajo + 7, 0.8, 0.35)] if i % 2 else [])
        y += [(0, "colchon", m, 3, 1.4) for m in tono[:3]] if b else []
        if c["cierra"]:
            y += [(1 + k * 0.5, "caja", tono[k % 3] + 24, 0.5, 0.4) for k in range(3)]
    else:
        contra = ((1, 3), (0.5, 1.5, 2.5, 3.5), (1, 2.5, 3), (1.5, 3.5))[b]
        y += [(t, "pellizco", m, 0.2, 0.65) for t in contra for m in tono[1:3]]
        y += [(0, "bajo", bajo, 0.45, 0.9), (2, "bajo", bajo + (7 if i % 2 == 0 else notas[1]), 0.45, 0.8)]
        y += [(t, "escobilla", None, 0, 0.1) for t in ((1, 3), (0.5, 1, 2.5, 3), (1, 3, 3.5), (1, 2, 3))[b]]
        y += [(0, "tambor", None, 0, 0.28)] + ([(2.5, "tambor", None, 0, 0.18)] if b % 2 else [])
        if c["cierra"]:
            y += [(3, "xilofono", tono[0] + 24, 0.3, 0.5), (3.5, "xilofono", tono[2] + 12, 0.3, 0.5)]
    return y


def componer(nombre, segundos, remate=None):
    """las muestras de la melodía `nombre`, de `segundos`. En `remate` (el segundo en que se calla la voz) deja de avanzar y
    cierra con el acorde de la casa, en el tiempo del compás más cercano; sin él, 1,5 s antes de acabar"""
    M = MELODIAS[nombre]
    negra, N = 60 / M["bpm"], int(segundos * SR)
    mus, hechas, golpes = [0.0] * N, {}, _golpes()

    def toca(t, instrumento, m, dura, fuerza):
        if instrumento in golpes:
            x, g = golpes[instrumento], fuerza
        else:
            parciales, env, cola, vibra, g = INSTRUMENTOS[instrumento]
            clave = (instrumento, m, round(dura, 3))
            if clave not in hechas:
                hechas[clave] = _suma(hz(m), dura * negra + cola, parciales, env, vibra)
            x, g = hechas[clave], g * fuerza
        o = int(t * SR)
        x = x[: max(0, N - o)]
        mus[o:o + len(x)] = [a + v * g for a, v in zip(mus[o:o + len(x)], x)]

    todos = compases(nombre, segundos)
    fin = max(1, round((remate if remate is not None else segundos - 1.5) / negra + 0.2)) * negra
    for k, c in enumerate(todos):
        t0 = k * M["tiempos"] * negra
        for t, ins, m, dura, fuerza in _acompana(nombre, c, M["tiempos"]):
            if t0 + t * negra < fin - 0.01:
                toca(t0 + t * negra, ins, m, dura, fuerza)
        t = 0.0
        for j, (m, entera) in enumerate(c["melodia"]):
            d = entera
            if m is not None and t0 + t * negra < fin - 0.01:
                d = min(d, (fin - t0) / negra - t)
                # la voz del que habla manda entre 1 y 4 kHz: la melodía se queda por debajo
                corta = d * (0.55 if c["voz"] in ("fagot",) else 0.94)
                toca(t0 + t * negra, c["voz"], m, corta, 1.0 if j == 0 else 0.86)
                if c["seccion"].endswith("+") and d >= 1.5:  # al volver, un eco del tema a la tercera
                    toca(t0 + (t + 0.75) * negra, "celesta" if nombre != "travesura" else "xilofono", m + 12, 0.5, 0.3)
            t += entera
    # el acorde de la casa, abierto, y la nota de arriba en la voz que canta
    casa, notas = acordes(M["frases"]["A"][0])[0]
    suena = next((c for k, c in enumerate(todos) if (k + 1) * M["tiempos"] * negra >= fin - 0.01), todos[-1])
    sube = 2 * (todos.index(suena) // (8 * len(M["forma"])))
    raiz = (casa + sube) % 12
    toca(fin, "bajo", 36 + raiz, 2.5, 1.1)
    for i, x in enumerate([0, 7, 12, 12 + notas[1], 19]):
        toca(fin + i * 0.03, "arpa" if nombre != "travesura" else "pellizco", 48 + raiz + x, 3, 0.9)
        toca(fin, "colchon", 48 + raiz + x, 3, 0.6)
    toca(fin + 0.12, "celesta" if nombre in ("intriga", "ternura") else "xilofono", 72 + raiz, 2, 0.8)
    entra, sale = int(0.15 * SR), min(N, int(1.6 * SR))
    for i in range(min(entra, N)):
        mus[i] *= i / entra
    for i in range(sale):
        mus[N - 1 - i] *= i / sale
    # todas suenan igual de fuertes bajo la voz: el mismo nivel medio (medido con la marimba de siempre), sin saturar
    medio = math.sqrt(sum(v * v for v in mus) / max(1, N)) or 1.0
    g = 0.105 * M["nivel"] / medio
    pico = max(1e-9, max(abs(v) for v in mus)) * g
    return [math.tanh(v * g) if pico > 0.9 else v * g for v in mus]
