"""gente.py — los personajes de una Historia narrada: un muñeco articulado que anda, se sienta, mira y actúa.

Se dibuja de perfil, mirando a la derecha, con los pies en (0, 0) y unos 640 de alto; `mover` lo pone en su sitio y lo gira.
Cada articulación es un grupo con su `id` (`<id>-<junta>`), y una postura (`POSES`) es el ángulo de cada una: pasar de una a
otra es mover sus ángulos, y andar (`paso`), repetir un ciclo de ellos. También se dibuja de espaldas (`espalda`), quieto.
"""
import math
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
from paleta import mezcla, tintar  # noqa: E402
from trazos import circ, elip, forma, grupo, linea, n, rect  # noqa: E402

PELOS = ("corto", "largo", "recogido", "rizado", "melena", "calvo", "gorra")
COLOR_PELO = {"negro": "#231d22", "castano": "#5b3a28", "rubio": "#c8964e", "canoso": "#cfcbc6", "rojo": "#a2482a"}
PRENDAS = ("camisa", "abrigo", "vestido", "sudadera", "uniforme", "chaqueta")
PIELES = {"clara": "#edc4a3", "media": "#c68e66", "oscura": "#7c5136"}
TALLAS = {"adulto": 1.0, "alta": 1.07, "mayor": 0.95, "joven": 0.93, "nino": 0.68}
# Los colores de la ropa, propios de cada personaje: por ellos se le reconoce de una escena a otra.
COLORES = {"rojo": "#c8472f", "azul": "#34568f", "verde": "#4c7a5b", "mostaza": "#d79a34", "gris": "#76808f", "crema": "#e8dcc4",
           "negro": "#2b2d38", "morado": "#6f5286", "turquesa": "#358a8c", "rosa": "#cf7d86", "marron": "#7d5238"}

# Largos: muslo, pantorrilla, brazo, antebrazo, torso. La cadera, en reposo, a CADERA del suelo.
MUSLO, PIERNA, BRAZO, ANTEBRAZO, TORSO, CADERA = 142, 138, 112, 100, 206, 300

# Grados de cada junta. Hacia delante es negativo en brazos y piernas; el torso y la cabeza se inclinan hacia delante en
# positivo. `y` es lo que baja la cadera. bh/bc: hombro y codo del brazo cercano; lh/lc: los del lejano; mh/mr, nh/nr: cadera y
# rodilla de la pierna cercana y la lejana; fa: el faldón de un abrigo o de un vestido.
REPOSO = dict(y=0, to=1, ca=0, bh=5, bc=-12, lh=-6, lc=-14, mh=3, mr=2, nh=-5, nr=3, fa=0)
SENTADO = dict(y=132, to=2, ca=3, bh=-34, bc=-44, lh=-26, lc=-52, mh=-86, mr=88, nh=-80, nr=80, fa=-76)
POSES = {
    "pie": REPOSO,
    "sentado": SENTADO,
    "abatido": {**SENTADO, "to": 26, "ca": 30, "bh": -50, "bc": -104, "lh": -44, "lc": -108},
    "telefono": {**REPOSO, "to": 0, "ca": 5, "bh": -66, "bc": -164},
    "telefono_sentado": {**SENTADO, "bh": -66, "bc": -164, "ca": 6},
    "mira_abajo": {**REPOSO, "to": 5, "ca": 26, "bh": -22, "bc": -74, "lh": -26, "lc": -66},
    "mira_arriba": {**REPOSO, "to": -4, "ca": -18},
    "lleva": {**REPOSO, "to": -3, "bh": -24, "bc": -68, "lh": -30, "lc": -62},
    "tiende": {**REPOSO, "to": 6, "ca": 4, "bh": -72, "bc": -12},
    "toca": {**REPOSO, "to": 3, "ca": 2, "bh": -88, "bc": -34},
    "abraza": {**REPOSO, "to": 9, "ca": 16, "bh": -28, "bc": -72, "lh": -40, "lc": -62},
    "saluda": {**REPOSO, "to": -2, "ca": -4, "bh": -142, "bc": -26},
    "piensa": {**REPOSO, "to": 3, "ca": 12, "bh": -30, "bc": -128, "lh": -26, "lc": -82},
    "cruzado": {**REPOSO, "to": -2, "bh": -26, "bc": -98, "lh": -20, "lc": -104},
    "agachado": {**REPOSO, "y": 118, "to": 24, "ca": 10, "bh": -56, "bc": -34, "lh": -48, "lc": -40, "mh": -96, "mr": 110, "nh": -20, "nr": 100, "fa": -30},
    "escribe": {**SENTADO, "to": 9, "ca": 16, "bh": -40, "bc": -58, "lh": -34, "lc": -60},
    "come": {**SENTADO, "to": 8, "ca": 14, "bh": -40, "bc": -96, "lh": -34, "lc": -56},
    "lee": {**SENTADO, "to": 0, "ca": 20, "bh": -30, "bc": -84, "lh": -28, "lc": -80},
}
# La cara de cada postura: hacia dónde mira el ojo (x, y), cuánto lo abre, y la ceja (giro y altura): subida por delante es pena;
# bajada, esfuerzo. Lo demás mira al frente.
CARAS = {"pie": (0, 0, 1, 0, 0), "abatido": (0, 4, .5, -16, 1), "mira_abajo": (1, 5, .6, -5, 1), "mira_arriba": (1, -4, 1.1, 0, -5), "piensa": (2, -3, .85, 9, 1),
         "telefono": (1, 0, 1, -8, -2), "telefono_sentado": (1, 0, 1, -8, -2), "abraza": (0, 2, .14, -8, -1), "saluda": (1, 0, 1.1, 0, -5), "come": (1, 4, .7, 0, 0),
         "escribe": (2, 5, .6, 7, 1), "lee": (1, 5, .6, 0, -1), "cruzado": (1, 0, .75, 11, 2), "agachado": (2, 4, .8, 0, 0), "tiende": (1, 0, 1, -8, -3), "toca": (1, 0, 1, -6, -2)}
# Lo que alguien siente, si la historia lo pide (`cara`): manda sobre la de su postura. El último número es la boca: 1 sonríe, -1 le pesa.
GESTOS = {"sereno": (0, 0, 1, 0, 0, .3), "alegria": (1, 0, .72, 0, -4, 2.2), "pena": (0, 3, .7, -20, -1, -1.5), "sorpresa": (1, -1, 1.4, -4, -10, -.8),
          "miedo": (1, 0, 1.25, -16, -6, -1.2), "enfado": (1, 0, .72, 20, 4, -1.3), "duda": (3, -2, .85, 10, -3, -.5), "ternura": (1, 2, .6, -8, -3, 1.2)}
# Cuánto calienta a la gente la lámpara de cada hora.
CALIDA = {"noche": .95, "alba": .45}
SENTADAS = tuple(p for p, a in POSES.items() if a["mh"] == SENTADO["mh"])
ESPALDAS = "espaldas"
JUNTAS = tuple(k for k in REPOSO if k != "y")


def _miembro(largo, a, b, color, punta="") -> str:
    """Un brazo o una pierna que cuelga de (0, 0): ancho `a` arriba y `b` abajo."""
    return forma(f"M{n(-a / 2)} 0 C{n(-a / 2)} {n(largo * .4)} {n(-b / 2)} {n(largo * .6)} {n(-b / 2)} {n(largo)} "
                 f"A{n(b / 2)} {n(b / 2)} 0 0 0 {n(b / 2)} {n(largo)} C{n(b / 2)} {n(largo * .6)} {n(a / 2)} {n(largo * .4)} {n(a / 2)} 0 "
                 f"A{n(a / 2)} {n(a / 2)} 0 0 0 {n(-a / 2)} 0Z", color) + punta


def _junta(id, junta, dentro, x=0.0, y=0.0) -> str:
    return grupo(grupo(dentro, f"{id}-{junta}"), mover=f"translate({n(x)} {n(y)})")


def colores(quien: dict, p: dict) -> dict:
    """Los de un personaje con la luz de donde está."""
    luz = p["_luz"]
    t = lambda c: mezcla(tintar(c, luz, 0.5 if luz == "noche" else 1.0), p["pared2"], 0.06)  # noqa: E731 — un poco del aire del lugar
    ropa = COLORES[quien.get("color") or "azul"]
    pelo = COLOR_PELO[quien.get("color_pelo") or "castano"]
    abajo = COLORES[quien["pantalon"]] if quien.get("pantalon") else "#39405a"
    # A papel, los colores se apagan: es tinta sobre crema y solo el acento es vivo.
    if p["_tono"] == "papel":
        ropa, abajo = mezcla(ropa, "#8b8374", 0.5), mezcla(abajo, "#4d463a", 0.5)
    ropa, pelo, abajo, piel = t(ropa), t(pelo), t(abajo), t(PIELES[quien.get("piel") or "media"])
    calida = CALIDA.get(luz, 0) * p.get("_lumbre", 1)
    if calida:
        # La noche es fría, pero a la gente la alumbra una lámpara: la piel no se vuelve gris y el borde se enciende.
        piel = mezcla(piel, mezcla(tintar(PIELES[quien.get("piel") or "media"], luz, .12), p["luz"], .2), calida)
        ropa = mezcla(ropa, mezcla(tintar(ropa, "tarde", .5), p["luz"], .1), calida * .6)
    s = p["sombra"]
    return {"ropa": ropa, "ropa2": mezcla(ropa, s, 0.3), "brillo": mezcla(ropa, p["luz"], 0.6 if luz == "noche" else 0.35), "pelo": pelo, "pelo2": mezcla(pelo, p["luz"], 0.22 + .4 * calida),
            "abajo": abajo, "abajo2": mezcla(abajo, s, 0.35), "piel": piel, "piel2": mezcla(piel, s, 0.24), "zapato": mezcla(abajo, s, 0.7), "ojo": mezcla("#1d1820", s, 0.4), "ceja": mezcla(pelo, s, 0.35), "piel3": mezcla(piel, s, 0.5), "rubor": mezcla(piel, "#d9503c", 0.45),
            "camisa": t("#f1ebdf")}


def cabeza_de(a: dict, talla: str) -> tuple[float, float]:
    """Dónde queda la cara en una postura, desde los pies y mirando a la derecha: por ahí la busca un primer plano."""
    to, ca = math.radians(a["to"]), math.radians(a["to"] + a["ca"])
    k = 1.22 if talla == "nino" else 1.0
    x, y = 4 * math.cos(to) + (TORSO - 2) * math.sin(to), 4 * math.sin(to) - (TORSO - 2) * math.cos(to)
    x, y = x + (12 * math.cos(ca) + 50 * math.sin(ca)) * k, y + (12 * math.sin(ca) - 50 * math.cos(ca)) * k
    return x * TALLAS[talla], (y - CADERA + a["y"]) * TALLAS[talla]


def _cabeza(id: str, quien: dict, c: dict) -> str:
    """De perfil, con el cuello en (0, 0). El ojo y la ceja van en sus grupos: miran, parpadean y cambian con lo que hace."""
    pelo = quien.get("pelo") or "corto"
    cara = forma("M-30 -14 C-46 -34 -46 -78 -18 -94 C6 -106 36 -94 41 -70 C42 -62 41 -57 42 -53 L53 -37 C54 -33 50 -31 45 -31 "
                 "C46 -21 42 -7 30 -3 C20 -1 10 -4 2 -8Z", c["piel"])
    cuello = forma("M-22 -34 L16 -26 L17 18 L-21 18Z", c["piel2"])
    oreja = elip(-7, -45, 8, 12, c["piel2"])
    tras = ""
    if pelo == "calvo":
        alto = forma("M-33 -24 C-46 -36 -47 -60 -38 -72 C-26 -66 -22 -52 -19 -34 C-22 -22 -28 -20 -33 -24Z", c["pelo"])
    elif pelo == "gorra":
        alto = (forma("M-34 -22 C-48 -42 -46 -66 -38 -74 L-14 -62 C-14 -48 -18 -32 -22 -20Z", c["pelo"])
                + forma("M-44 -62 C-46 -112 34 -122 42 -68Z", c["ropa2"]) + forma("M30 -74 L82 -66 C84 -60 80 -58 74 -58 L-40 -60Z", c["ropa"]))
    else:
        flequillo = ("M-34 -14 C-60 -34 -58 -92 -24 -108 C8 -122 46 -108 46 -72 C36 -78 24 -84 8 -80 C4 -66 -2 -60 -8 -58 "
                     "C-16 -56 -16 -40 -18 -30 C-22 -20 -28 -12 -34 -14Z")
        alto = forma(flequillo, c["pelo"]) + linea("M-40 -70 C-34 -92 -10 -102 14 -99", c["pelo2"], 5, 0.7)
        if pelo in ("largo", "melena"):
            baja = 74 if pelo == "largo" else 18
            tras = forma(f"M-30 -98 C-74 -84 -72 -20 -68 {baja * .4:.0f} C-68 {baja:.0f} -46 {baja + 16} -22 {baja + 6} C-8 {baja - 10} -10 -20 -4 -44Z", c["pelo"])
            tras += linea(f"M-46 -66 C-56 -34 -54 0 -46 {baja}", c["pelo2"], 4, 0.5)
        elif pelo == "recogido":
            tras = circ(-54, -92, 25, c["pelo"]) + linea("M-66 -100 C-60 -112 -48 -112 -42 -104", c["pelo2"], 4, 0.6)
        elif pelo == "rizado":
            alto = "".join(circ(x, y, r, c["pelo"]) for x, y, r in ((-40, -34, 20), (-48, -60, 23), (-38, -88, 25), (-12, -104, 26), (18, -104, 23), (38, -88, 16), (-24, -62, 22))) \
                + linea("M-44 -84 C-34 -104 -10 -116 14 -114", c["pelo2"], 5, 0.5)
    lentes = ""
    if quien.get("lentes"):
        lentes = linea("M-6 -52 L22 -53", c["zapato"], 4) + f'<circle cx="33" cy="-52" r="12" fill="#fff" fill-opacity=".25" stroke="{c["zapato"]}" stroke-width="4"/>'
    ojo = grupo(grupo(grupo(elip(0, 0, 4.6, 7.4, c["ojo"]) + circ(1.6, -3, 1.5, "#ffffff"), f"{id}-parpa"), f"{id}-ojo"), mover="translate(28 -52)")
    ceja = grupo(grupo(linea("M-9 1 C-3 -3 5 -3 10 0", c["ceja"], 4.6), f"{id}-ceja"), mover="translate(28 -67)")
    boca = grupo(grupo(linea("M-8 0 C-3 3.4 3 3 7 -1", c["piel3"], 3.6), f"{id}-boca"), mover="translate(36 -21)")
    boca += elip(20, -33, 10, 6.5, c["rubor"], .38)  # la mejilla
    barba = forma("M-14 -26 C-6 -20 20 -28 44 -26 C46 -12 42 2 28 6 C8 8 -10 -4 -14 -26Z", c["pelo"]) if quien.get("barba") else ""
    return tras + cuello + cara + boca + ojo + ceja + barba + oreja + alto + lentes


def _pierna(id, h, r, c, lejos=False) -> str:
    falda = c["_prenda"] == "vestido"
    tela, piel = (c["abajo2"], c["piel2"]) if lejos else (c["abajo"], c["piel"])
    arriba, abajo = (tela, piel) if falda else (tela, tela)
    pie = forma("M-19 -20 L17 -20 C20 -8 32 -4 47 2 C56 6 57 18 52 19 L-19 19 C-23 8 -22 -6 -19 -20Z", c["zapato"])
    pie = _junta(id, r[0] + "t", pie, 0, PIERNA)
    baja = _junta(id, r, _miembro(PIERNA, 45, 30 if falda else 37, abajo) + pie, 0, MUSLO)
    return _junta(id, h, _miembro(MUSLO, 62, 45, arriba) + baja, -8 if lejos else 6, 0)


def _brazo(id, h, k, c, lejos=False, mano="") -> str:
    tela, piel = (c["ropa2"], c["piel2"]) if lejos else (c["ropa"], c["piel"])
    dedos = forma("M-13 -6 C-17 10 -15 28 -6 34 C4 38 14 32 15 20 L15 -4Z", piel) + forma("M8 4 C18 6 22 14 20 22 L12 22Z", piel)
    puno = rect(-17, -9, 34, 13, c["camisa"], 5) if c["_prenda"] in ("abrigo", "chaqueta", "uniforme") else ""
    ante = _miembro(ANTEBRAZO, 38, 30, tela) + ("" if lejos else grupo(grupo(mano, f"{id}-mano"), mover=f"translate(4 {ANTEBRAZO + 18})")) + grupo(dedos, mover=f"translate(0 {ANTEBRAZO})")
    ante += grupo(puno, mover=f"translate(0 {ANTEBRAZO})") if puno else ""
    luz = "" if lejos else linea(f"M17 12 C16 {BRAZO * .5:.0f} 14 {BRAZO * .7:.0f} 13 {BRAZO - 6}", c["brillo"], 4, 0.5)
    return _junta(id, h, _miembro(BRAZO, 50, 38, tela) + luz + _junta(id, k, ante, 0, BRAZO), 6 if lejos else -4, -TORSO + 28)


def _torso(quien: dict, c: dict) -> str:
    prenda = c["_prenda"]
    cuerpo = ("M-38 6 C-46 -40 -54 -96 -52 -148 C-50 -186 -34 -206 -8 -210 L14 -208 C34 -200 46 -180 48 -146 C50 -96 42 -44 40 6 C20 16 -20 16 -38 6Z")
    d = forma(cuerpo, c["ropa"])
    d += forma("M-38 6 C-46 -40 -54 -96 -52 -148 C-50 -186 -34 -206 -8 -210 C-24 -180 -30 -120 -20 8Z", c["ropa2"], 0.55)
    d += linea("M40 -172 C47 -140 45 -92 39 -44", c["brillo"], 5, 0.6)
    if prenda in ("abrigo", "chaqueta"):
        d += forma("M8 -209 L22 -204 L40 -150 L30 -130Z", c["camisa"]) + forma("M2 -210 L14 -209 L36 -132 L30 -116 C18 -140 6 -176 2 -210Z", c["ropa2"])
        d += "".join(circ(37 - k, -96 + 38 * k, 4.5, c["ropa2"]) for k in range(3))
    elif prenda == "uniforme":
        d += forma("M4 -210 L20 -206 L38 -166 L28 -150Z", c["camisa"]) + rect(8, -150, 26, 18, c["brillo"], 3) + linea("M-34 -4 H40", c["zapato"], 12)
    elif prenda == "sudadera":
        d += forma("M-48 -196 C-70 -214 -44 -238 -14 -224 L20 -212 C12 -192 -20 -178 -48 -196Z", c["ropa2"]) + linea("M24 -200 L27 -160", c["camisa"], 4)
    elif prenda == "camisa":
        d += forma("M2 -212 L20 -208 L28 -188 L8 -194Z", c["brillo"]) + linea("M34 -186 C44 -140 42 -70 36 0", c["ropa2"], 3, 0.6)
    elif prenda == "vestido":
        d += forma("M-4 -211 L22 -206 L30 -186 C16 -184 4 -192 -4 -211Z", c["brillo"]) + linea("M-40 -10 C-14 2 18 2 41 -10", c["ropa2"], 6)
    return d


def _faldon(id, c) -> str:
    """Lo que cuelga de la cintura: el largo de un abrigo o la falda. Va en su junta: al sentarse, sigue al muslo a medias."""
    if c["_prenda"] == "abrigo":
        d = "M-44 -26 C-50 40 -54 110 -58 168 C-20 182 30 180 60 166 C54 110 46 40 43 -26Z"
    elif c["_prenda"] == "vestido":
        d = "M-42 -20 C-54 40 -72 110 -80 178 C-30 198 40 196 84 174 C70 110 50 40 43 -20Z"
    else:
        return grupo("", f"{id}-fa")
    return _junta(id, "fa", forma(d, c["ropa"]) + linea("M-26 0 C-34 60 -40 120 -42 166", c["ropa2"], 5, 0.6) + linea("M36 0 C42 60 48 110 52 156", c["brillo"], 4, 0.4))


def rig(id: str, quien: dict, p: dict, lleva: str = "") -> str:
    """El personaje entero, en su postura de pie. `lleva`: el SVG de lo que tiene en la mano cercana."""
    c = {**colores(quien, p), "_prenda": quien.get("prenda") or "camisa"}
    e = TALLAS[quien.get("talla") or "adulto"]
    cabeza = 1.22 if quien.get("talla") == "nino" else 1.0
    cab = _junta(id, "ca", grupo(_cabeza(id, quien, c), mover=f"scale({cabeza})"), 4, -TORSO + 2)
    arriba = _junta(id, "to", _brazo(id, "lh", "lc", c, True) + cab + _torso(quien, c))
    # El brazo cercano gira con el torso, pero va delante del faldón: su propio grupo de torso.
    brazo = grupo(grupo(_brazo(id, "bh", "bc", c, mano=lleva), f"{id}-to2"))
    dentro = _pierna(id, "nh", "nr", c, True) + _pierna(id, "mh", "mr", c) + arriba + _faldon(id, c) + brazo
    cadera = grupo(grupo(dentro, f"{id}-y"), mover=f"translate(0 {-CADERA})")
    sombra = elip(4, 14, 118, 15, p["sombra"], 0.34)
    return grupo(sombra + cadera, mover=f"scale({e})")


def angulos(pose: str, quien: dict, cara: str | None = None) -> dict:
    """Los de una postura, con lo propio de quien la hace: a una persona mayor le pesa la espalda."""
    a = {**POSES[pose], "cara": GESTOS.get(cara) or CARAS.get(pose, CARAS["pie"])}
    if quien.get("talla") == "mayor":
        a["to"], a["ca"] = a["to"] + 7, a["ca"] + 5
    return a


def _js(d: dict) -> str:
    return "{" + ",".join(f"{k}:{v}" for k, v in d.items()) + "}"


def _cara(id: str, cara: tuple) -> list[tuple[str, dict]]:
    x, y, abre, gira, sube, *boca = cara
    return [(f"{id}-boca", {"scaleY": boca[0] if boca else -1 if gira <= -14 else .5, "svgOrigin": '"0 0"'}), (f"{id}-ojo", {"x": n(x), "y": n(y), "scaleY": abre, "svgOrigin": '"0 0"'}), (f"{id}-ceja", {"y": n(sube), "rotation": n(gira), "svgOrigin": '"0 0"'})]


def parpadea(id: str, t0: float, t1: float, semilla: int) -> list[str]:
    """Cada tres o cuatro segundos, y nunca todos a la vez."""
    fuera, t = [], t0 + .7 + semilla % 17 / 10
    while t < t1 - .3:
        fuera.append(f'tl.to("#{id}-parpa",{{scaleY:.08,svgOrigin:"0 0",duration:.07,ease:"sine.in",yoyo:true,repeat:1}},{t:.4f});')
        t += 2.7 + (semilla * 7 + int(t * 10)) % 16 / 10
    return fuera


def poner(id: str, a: dict, t: float, dura: float = 0.0, ease: str = "power2.inOut") -> list[str]:
    """Las líneas de GSAP que llevan al muñeco a unos ángulos en `t`, de golpe o en `dura` segundos."""
    fuera = []
    for j in (*JUNTAS, "to2", "mt", "nt"):
        # Los tobillos dejan la suela plana; el brazo cercano va con el torso.
        v = {"to2": a["to"], "mt": -(a["mh"] + a["mr"]), "nt": -(a["nh"] + a["nr"])}.get(j, a.get(j))
        fuera.append((f"{id}-{j}", {"rotation": n(v), "svgOrigin": '"0 0"'}))
    # Lo que lleva en la mano cuelga derecho, haga lo que haga el brazo.
    fuera.append((f"{id}-mano", {"rotation": n(-(a["to"] + a["bh"] + a["bc"])), "svgOrigin": '"0 0"'}))
    fuera.append((f"{id}-y", {"y": n(a["y"])}))
    fuera += _cara(id, a.get("cara") or CARAS["pie"])
    if dura <= 0:
        return [f'tl.set("#{s}",{_js(v)},{t:.4f});' for s, v in fuera]
    return [f'tl.to("#{s}",{_js({**v, "duration": f"{dura:.3f}", "ease": chr(34) + ease + chr(34)})},{t:.4f});' for s, v in fuera]


def quieto(id: str, a: dict) -> list[tuple[str, str]]:
    """La misma postura para una imagen sin animación: el `transform` de CSS de cada junta."""
    fuera = [(f"{id}-{j}", f"rotate({n({'to2': a['to'], 'mt': -(a['mh'] + a['mr']), 'nt': -(a['nh'] + a['nr'])}.get(j, a.get(j)))}deg)") for j in (*JUNTAS, "to2", "mt", "nt")]
    return [*fuera, (f"{id}-mano", f"rotate({n(-(a['to'] + a['bh'] + a['bc']))}deg)"), (f"{id}-y", f"translateY({n(a['y'])}px)"),
            *((s, f"translate({v.get('x', 0)}px,{v.get('y', 0)}px) rotate({v.get('rotation', 0)}deg) scaleY({v.get('scaleY', 1)})") for s, v in _cara(id, a.get("cara") or CARAS["pie"]))]


ZANCADA = 4 * (MUSLO + PIERNA) * math.sin(math.radians(23))  # lo que avanza un ciclo entero, a escala 1
CICLO = 1.04  # segundos de un ciclo a paso normal


def ciclo(k: int, de: int = 16) -> dict:
    """Los ángulos del paso en el punto `k` de `de`: el muslo oscila y la rodilla se dobla solo en la pierna que adelanta."""
    fase = 2 * math.pi * k / de

    def pierna(f):
        f %= 2 * math.pi
        muslo = -23 * math.cos(f) - 2
        vuelve = f > math.pi
        rodilla = 5 + (50 * math.sin(f - math.pi) ** 1.5 if vuelve else 7 * math.sin(f) ** 2)
        pisa = -(muslo + rodilla) * (0.35 if vuelve else 1.0) - (14 * (1 - abs(math.cos(f))) if vuelve else 0)
        return muslo, rodilla, pisa

    mh, mr, mt = pierna(fase)
    nh, nr, nt = pierna(fase + math.pi)
    vaiven = math.cos(fase)
    return dict(y=13 * abs(math.cos(fase)) ** 1.4, to=4 + 1.2 * math.sin(2 * fase), ca=1.5 * math.sin(2 * fase + 1), bh=22 * vaiven, bc=-22 + 8 * vaiven,
                lh=-22 * vaiven, lc=-22 - 8 * vaiven, mh=mh, mr=mr, nh=nh, nr=nr, fa=5 * math.sin(2 * fase), mt=mt, nt=nt)


def anda(id: str, t: float, dura: float, ciclos: float, lleva: bool = False) -> list[str]:
    """Andar en el sitio desde `t`: `ciclos` vueltas en `dura` segundos. Lo que avanza lo mueve quien lo pone."""
    puntos = 16
    pasos = [ciclo(k, puntos) for k in range(puntos + 1)]
    fuera = [f'tl.to("#{s}",{_js({**v, "duration": .3})},{t:.4f});' for s, v in _cara(id, CARAS["pie"])]
    claves = [*JUNTAS, "mt", "nt"] if not lleva else [j for j in (*JUNTAS, "mt", "nt") if j not in ("bh", "bc")]
    enteros = max(1, round(ciclos))
    for j in (*claves, "to2", "y", *(() if lleva else ("mano",))):
        serie = [a["to"] if j == "to2" else -(a["to"] + a["bh"] + a["bc"]) if j == "mano" else a[j] for a in pasos]
        que = "y" if j == "y" else "rotation"
        valores = "[" + ",".join(n(v) for v in serie) + "]"
        origen = "" if j == "y" else 'svgOrigin:"0 0",'
        fuera.append(f'tl.to("#{id}-{j}",{{{origen}keyframes:{{{que}:{valores},easeEach:"none"}},ease:"none",duration:{dura / enteros:.4f},repeat:{enteros - 1}}},{t:.4f});')
    return fuera


def respira(id: str, t: float, dura: float, desfase: float = 0.0) -> list[str]:
    """Nadie está quieto del todo: los hombros suben y bajan mientras está en escena."""
    vueltas = max(1, math.ceil(dura / 1.9))
    return [f'tl.fromTo("#{id}-to,#{id}-to2,#{id}-alma",{{y:0}},{{y:5,duration:1.9,ease:"sine.inOut",yoyo:true,repeat:{vueltas},immediateRender:false}},{max(0, t - desfase):.4f});']


def espalda(id: str, quien: dict, p: dict) -> str:
    """De espaldas y de pie, con los pies en (0, 0): quien mira lo mismo que mira la historia."""
    c = {**colores(quien, p), "_prenda": quien.get("prenda") or "camisa"}
    pelo, largo = quien.get("pelo") or "corto", c["_prenda"] in ("abrigo", "vestido")
    d = elip(0, 12, 120, 15, p["sombra"], 0.34)
    for s in (-1, 1):
        x = 34 * s
        tela = c["piel2"] if c["_prenda"] == "vestido" else c["abajo2" if s < 0 else "abajo"]
        d += forma(f"M{x - 30} -300 L{x + 30} -300 C{x + 28} -190 {x + 22} -90 {x + 19} -14 L{x - 19} -14 C{x - 22} -90 {x - 28} -190 {x - 30} -300Z", tela)
        d += forma(f"M{x - 22} 12 C{x - 24} -18 {x - 14} -26 {x} -26 C{x + 14} -26 {x + 24} -18 {x + 22} 12Z", c["zapato"])
    brazos = "".join(forma(f"M{60 * s} -492 C{94 * s} -486 {103 * s} -440 {105 * s} -392 C{107 * s} -340 {105 * s} -300 {101 * s} -262 L{76 * s} -262 "
                           f"C{80 * s} -330 {76 * s} -380 {62 * s} -430Z", c["ropa2"] if s < 0 else c["ropa"])
                     + forma(f"M{77 * s} -266 L{100 * s} -266 C{104 * s} -240 {99 * s} -222 {88 * s} -220 C{77 * s} -224 {75 * s} -244 {77 * s} -266Z", c["piel"]) for s in (-1, 1))
    bajo, ancho = (-140, 96) if largo else (-270, 74)
    torso = (f"M-26 -512 C-50 -502 -74 -498 -88 -478 C-82 -420 -74 -360 -76 -310 L{-ancho} {bajo} Q0 {bajo + 16} {ancho} {bajo} L76 -310 "
             "C74 -360 82 -420 88 -478 C74 -498 50 -502 26 -512Z")
    cuerpo = forma(torso, c["ropa"]) + forma(f"M-26 -512 C-50 -502 -74 -498 -88 -478 C-82 -420 -74 -360 -76 -310 L{-ancho} {bajo} L-36 {bajo + 10} C-44 -330 -50 -430 -26 -512Z", c["ropa2"], 0.6)
    cuerpo += linea(f"M0 -480 C3 -400 3 -330 0 {bajo + 4}", c["ropa2"], 4, 0.5) + linea("M84 -470 C80 -420 73 -370 75 -316", c["brillo"], 5, 0.6)
    cab = rect(-20, -546, 40, 48, c["piel2"], 10) + "".join(elip(s * 45, -572, 9, 13, c["piel2"]) for s in (-1, 1))
    cab += forma("M-46 -566 C-52 -616 -28 -636 0 -636 S52 -616 46 -566 C40 -534 24 -526 0 -526 S-40 -534 -46 -566Z", c["pelo"] if pelo != "calvo" else c["piel"])
    if pelo in ("largo", "melena"):
        b = -430 if pelo == "largo" else -490
        cab += forma(f"M-48 -590 C-64 -540 -60 {b - 30} -44 {b} Q0 {b + 14} 44 {b} C60 {b - 30} 64 -540 48 -590Z", c["pelo"])
    elif pelo == "recogido":
        cab += circ(0, -630, 24, c["pelo"])
    elif pelo == "rizado":
        cab += "".join(circ(x, y, 24, c["pelo"]) for x, y in ((-40, -580), (-30, -612), (0, -626), (30, -612), (40, -580), (0, -560), (-24, -548), (24, -548)))
    elif pelo == "calvo":
        cab += forma("M-46 -574 C-46 -540 -28 -528 0 -528 S46 -540 46 -574 C30 -556 -30 -556 -46 -574Z", c["pelo"])
    elif pelo == "gorra":
        cab += forma("M-50 -566 C-54 -644 54 -644 50 -566 C24 -556 -24 -556 -50 -566Z", c["ropa2"]) + linea("M-50 -568 C-24 -558 24 -558 50 -568", c["ropa"], 7)
    cab += linea("M-30 -606 C-20 -624 10 -628 28 -614", c["pelo2"], 5, 0.5)
    e = TALLAS[quien.get("talla") or "adulto"]
    return grupo(d + grupo(brazos + cuerpo + cab, f"{id}-alma"), mover=f"scale({e})")
