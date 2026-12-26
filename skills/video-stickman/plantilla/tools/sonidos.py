# Estudio Stickman · SONIDOS Y MÚSICA (v3, 2 dic 2026)
# Efectos: grabaciones REALES y suaves del banco de Vive de lo Tuyo (carpeta tools/banco), todas CC0
# (dominio público: se pueden publicar sin pedir permiso). Los whoosh se turnan solos entre cuatro grabaciones.
# Música: una base suave de marimba hecha aquí con matemáticas (nuestra: YouTube no puede reclamarla por Content ID).
# La ficha puede pedir otra melodía propia según el tono de la historia (`musica: "intriga"`…): están en melodias.py.
# Solo usa Python 3, sin instalar nada.
# Uso: npm run sonidos   (o: python tools/sonidos.py [carpeta_salida] [segundos_de_musica])
# Sin segundos, la música dura lo que la voz (src/datos/voz.json) + 2 s de cola.
import json, math, os, random, re, shutil, struct, sys, wave
from pathlib import Path

SR = 44100
RAIZ = Path(__file__).resolve().parent.parent
OUT = sys.argv[1] if len(sys.argv) > 1 else "public/stickman/sonidos"
if len(sys.argv) > 2:
    DUR_MUSICA = float(sys.argv[2])
else:
    try:
        DUR_MUSICA = float(json.loads((RAIZ / "src" / "datos" / "voz.json").read_text(encoding="utf-8"))["duracion"]) + 2.0
    except Exception:
        DUR_MUSICA = 44.0
FIN_VOZ = None  # dónde acaba la última palabra: ahí cierran las melodías
if len(sys.argv) <= 2:
    try:
        FIN_VOZ = float(json.loads((RAIZ / "src" / "datos" / "voz.json").read_text(encoding="utf-8"))["palabras"][-1]["e"])
    except Exception:
        pass
os.makedirs(OUT, exist_ok=True)


def melodia_de(ficha):
    """la `musica` de src/ficha.ts: el nombre de una melodía, o «marimba» si no dice ninguna"""
    try:
        t = Path(ficha).read_text(encoding="utf-8")
    except OSError:
        return "marimba"
    t = re.sub(r"/\*.*?\*/|(?<![:\"'])//[^\n]*", "", t[max(0, t.find("export const FICHA")):], flags=re.S)
    m = re.search(r"""\bmusica["']?\s*:\s*["'`](\w+)["'`]""", t)
    return m.group(1) if m else "marimba"


rnd = random.Random(7)


def guarda(nombre, x, pico=0.9):
    m = max(1e-9, max(abs(v) for v in x))
    g = pico / m
    with wave.open(os.path.join(OUT, nombre + ".wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v * g)) * 32767)) for v in x))


def n(seg):
    return int(seg * SR)


def ruido(seg):
    return [rnd.uniform(-1, 1) for _ in range(n(seg))]


def paso_bajo(x, corte):
    """filtro sencillo; `corte` puede ser un número (Hz) o una función del tiempo"""
    y, s = [], 0.0
    for i, v in enumerate(x):
        f = corte(i / SR) if callable(corte) else corte
        a = 1 - math.exp(-2 * math.pi * f / SR)
        s += a * (v - s)
        y.append(s)
    return y


def paso_alto(x, corte):
    b = paso_bajo(x, corte)
    return [v - w for v, w in zip(x, b)]


def env(i, total, ataque=0.005, caida=None):
    t = i / SR
    a = min(1.0, t / ataque) if ataque > 0 else 1.0
    if caida is None:
        return a * max(0.0, 1 - i / total)
    return a * math.exp(-t / caida)


def tono(seg, f0, f1=None, caida=0.1, forma="seno", ataque=0.003):
    """nota con barrido de f0 a f1"""
    f1 = f0 if f1 is None else f1
    out, fase, N = [], 0.0, n(seg)
    for i in range(N):
        k = i / N
        f = f0 * (f1 / f0) ** k
        fase += 2 * math.pi * f / SR
        v = math.sin(fase)
        if forma == "cuadrada":
            v = math.tanh(3 * v)
        out.append(v * env(i, N, ataque, caida))
    return out


def mezcla(*partes):
    L = max(len(p[1]) + n(p[0]) for p in partes)
    y = [0.0] * L
    for desde, x, g in partes:
        o = n(desde)
        for i, v in enumerate(x):
            y[o + i] += v * g
    return y


def campanita(f, seg=1.2, caida=0.5, parciales=((1, 1), (2.76, 0.5), (5.4, 0.25), (8.93, 0.12))):
    N = n(seg)
    return [sum(a * math.sin(2 * math.pi * f * r * i / SR) * math.exp(-i / SR / (caida / r ** 0.5)) for r, a in parciales) * min(1, i / 60) for i in range(N)]


def marimba(f, seg=0.45):
    return campanita(f, seg, 0.16, ((1, 1), (3.9, 0.3), (10.0, 0.06)))


# ───────────── efectos ─────────────
def whoosh(seg, f0, f1):
    x = ruido(seg)
    y = paso_bajo(x, lambda t: f0 + (f1 - f0) * math.sin(math.pi * min(1, t / seg)))
    y = paso_alto(y, 150)
    N = len(y)
    return [v * math.sin(math.pi * i / N) ** 1.6 for i, v in enumerate(y)]


# ───────────── efectos: grabaciones reales del banco (tools/banco), todas CC0 ─────────────
# Cada efecto del short tiene un nombre corto; aquí se dice qué grabación suena. Para cambiar uno, cambia
# su grabación por otra de tools/banco (mira LICENCIAS.md). NUNCA fabriques efectos con matemáticas ni bajes
# efectos de internet: los whoosh sintetizados suenan estridentes y feos.
BANCO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "banco")
EFECTOS = {
    "whoosh": "whoosh_aire_01",
    "whoosh2": "whoosh_aire_02",
    "whoosh3": "whoosh_corto_01",
    "whoosh4": "whoosh_rapido_01",
    "sub": "boom_profundo_01",
    "cristal": "brillo_cristal_01",
    "pop": "pop_01",
    "pop2": "pop_entrada_01",
    "campana": "remate_gong_01",
    "bleep": "ui_activar_01",
    "tick": "tick_01",
    "click": "click_suave_01",
    "papel": "papel_01",
    "pagina": "pagina_pasar_01",
    "entra": "ui_abrir_01",
    "sale": "ui_cerrar_01",
    "enchufe": "interruptor_01",
    "golpe": "impacto_madera_01",
    "logro": "remate_exito_01",
    "mini": "pop_gota_01",
    "ok": "ui_confirmar_01",
    "obturador": "obturador_01",
    "reloj": "tick_cuenta_01",
    "burbuja": "burbuja_02",
}
for nombre, grabacion in EFECTOS.items():
    shutil.copyfile(os.path.join(BANCO, grabacion + ".wav"), os.path.join(OUT, nombre + ".wav"))
    print("·", nombre, "<-", grabacion)

MELODIA = melodia_de(RAIZ / "src" / "ficha.ts")


def anota():
    """qué melodía hay en musica.wav y cuánto dura: `plan.py` avisa si la ficha o la voz cambiaron después"""
    tmp = os.path.join(OUT, "musica.json.tmp")
    Path(tmp).write_text(json.dumps({"melodia": MELODIA, "segundos": round(DUR_MUSICA, 2)}), encoding="utf-8")
    os.replace(tmp, os.path.join(OUT, "musica.json"))


if MELODIA != "marimba":
    from melodias import MELODIAS, componer

    if MELODIA not in MELODIAS:
        sys.exit(f"src/ficha.ts pide la melodía «{MELODIA}». Las que hay: marimba, {', '.join(MELODIAS)}; o `false`, sin música.")
    mus = componer(MELODIA, DUR_MUSICA, FIN_VOZ)
    guarda("musica", mus, max(abs(v) for v in mus))
    anota()
    print(f"· musica «{MELODIA}» ({DUR_MUSICA:.0f} s)\nListo en {OUT}")
    sys.exit()

# ───────────── música: marimba alegre + bajo + shaker (100 BPM) ─────────────
BPM = 100
negra = 60 / BPM
acordes = [  # Do · La m · Fa · Sol (cuatro tiempos cada uno)
    (130.81, [261.63, 329.63, 392.0]),
    (110.0, [220.0, 261.63, 329.63]),
    (87.31, [174.61, 220.0, 261.63]),
    (98.0, [196.0, 246.94, 293.66]),
]
patron = [0, 2, 1, 2, 0, 2, 1, 2]  # qué nota del acorde suena en cada corchea
N = n(DUR_MUSICA)
mus = [0.0] * N


def suma(desde, x, g):
    o = n(desde)
    for i, v in enumerate(x):
        if o + i < N:
            mus[o + i] += v * g


compas = 0
t = 0.0
notas = {}
while t < DUR_MUSICA:
    bajo, acorde = acordes[compas % 4]
    for c in range(8):
        tc = t + c * negra / 2
        if tc >= DUR_MUSICA:
            break
        f = acorde[patron[c]] * (2 if c in (3, 7) else 1)
        clave = round(f, 2)
        if clave not in notas:
            notas[clave] = marimba(f, 0.5)
        suma(tc, notas[clave], 0.32 if c % 2 == 0 else 0.22)
        # shaker en las corcheas
        suma(tc, [v * math.exp(-i / 700) for i, v in enumerate(ruido(0.06))], 0.05 if c % 2 else 0.03)
    for k in (0, 2):  # bajo redondo en el 1 y el 3
        suma(t + k * negra, tono(negra * 1.6, bajo, caida=0.4, ataque=0.01), 0.45)
    suma(t, tono(0.25, 110, 45, caida=0.06), 0.35)  # bombo suave
    suma(t + 2 * negra, tono(0.25, 110, 45, caida=0.06), 0.3)
    t += 4 * negra
    compas += 1
# fundido de entrada y salida muy corto (el short hace bucle)
for i in range(n(0.15)):
    mus[i] *= i / n(0.15)
    mus[N - 1 - i] *= i / n(0.15)
guarda("musica", mus, 0.7)
anota()
print(f"· musica ({DUR_MUSICA:.0f} s)\nListo en {OUT}")
