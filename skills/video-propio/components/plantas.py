"""plantas.py — cómo se reparte la pantalla en cada tema: dónde va cada foto y dónde el texto, en vertical (1080×1920) y en
horizontal (1920×1080), compuestos por separado.

Una planta: su nombre, sus `cajas` (x, y, ancho, alto, giro, forma y, si va cortada en diagonal, sus cuatro esquinas en partes
de la caja), sus `textos` (dónde puede ir el bloque del título: x, y, ancho, a qué lado, si `y` es su borde de arriba o de
abajo, si va sobre la foto, y el alto que tiene) y su `plano`: lo grande que se ve, para que no salgan tres iguales seguidas.

`misma`: las cajas son la misma foto, entera y de cerca. `barrido`: cuánto se corre la escena mientras dura, en px.
`sirve`: si es de la apertura o del cierre; sin él, de lo de en medio. `abre`: la apertura propia de su tema, la que se prefiere. `mudo`: si aguanta sin título.

En vertical, lo que tapan los botones de la red (de 1440 px hacia abajo) lleva foto y nunca texto.
"""

IZQ, CEN, DER = "izquierda", "centro", "derecha"


def P(nombre, cajas, textos=(), plano="marco", **mas):
    return {"nombre": nombre, "cajas": [tuple(c) for c in cajas], "textos": list(textos), "plano": plano, **mas}


def T(x, y, w, alto, lado=IZQ, pega="arriba", sobre=False):
    return {"x": x, "y": y, "w": w, "alto": alto, "lado": lado, "pega": pega, "sobre": sobre}


# Los cortes en diagonal de `deporte`, en partes de su caja.
BAJA = ((0, 0), (1, 0), (1, .84), (0, 1))      # el borde de abajo sube hacia la derecha
SUBE = ((0, .16), (1, 0), (1, 1), (0, 1))      # el de arriba
MEDIA = ((0, .13), (1, 0), (1, .87), (0, 1))   # los dos
IZQUIERDA = ((0, 0), (1, 0), (.84, 1), (0, 1))
DERECHA = ((.16, 0), (1, 0), (1, 1), (0, 1))
ENMEDIO = ((.2, 0), (1, 0), (.8, 1), (0, 1))



def tajadas(partes, vertical: bool, inclina: int = 95, raya: int = 14) -> list[tuple]:
    """La pantalla entera cortada en diagonal, con la misma inclinación y la misma raya entre una y otra. `partes`: lo que toma
    cada una, en partes de 1."""
    ancho, alto = (1080, 1920) if vertical else (1920, 1080)
    largo, n, va, bordes = alto if vertical else ancho, len(partes), 0.0, []
    for p in partes[:-1]:
        va += p / sum(partes)
        bordes.append(largo * va)
    fuera = []
    for i in range(n):
        a = bordes[i - 1] + raya / 2 if i else None
        b = bordes[i] - raya / 2 if i < n - 1 else None
        ini = 0 if a is None else a - inclina / 2
        fin = largo if b is None else b + inclina / 2
        t = lambda v: round((v - ini) / (fin - ini), 4)  # noqa: E731
        # En vertical el corte sube hacia la derecha; en horizontal, se recuesta como la letra.
        a1, a2 = (0, 0) if a is None else (t(a + inclina / 2), t(a - inclina / 2))
        b1, b2 = (1, 1) if b is None else (t(b + inclina / 2), t(b - inclina / 2))
        poli = ((0, a1), (1, a2), (1, b2), (0, b1)) if vertical else ((a1, 0), (b1, 0), (b2, 1), (a2, 1))
        caja = (0, round(ini), 1080, round(fin - ini)) if vertical else (round(ini), 0, round(fin - ini), 1080)
        fuera.append((*caja, 0, "tajada", poli))
    return fuera


V = {
    "viaje": [
        P("llegada", [(50, 770, 980, 1110, -1.8, "postal")], [T(80, 235, 840, 490)], "marco", sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1080, 1920, 0, "sangre")], [T(80, 1400, 790, 560, pega="abajo", sobre=True), T(80, 270, 840, 520, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("orilla", [(0, 0, 1080, 1010, 0, "sangre"), (150, 1390, 1000, 700, 3, "postal")], [T(80, 1050, 800, 250)], "detalle", misma=True),
        P("orilla-alta", [(-60, -40, 900, 1200, -2, "postal"), (170, 1010, 1010, 1010, 2.5, "postal")], [T(80, 250, 700, 420, sobre=True)], "grupo", misma=True, mudo=True),
        P("postal", [(60, 560, 960, 1210, -1.6, "postal")], [T(80, 235, 840, 290)], "marco"),
        P("postal-ancha", [(-70, 700, 1220, 1140, -2, "postal")], [T(80, 250, 840, 400)], "marco"),
        P("dos", [(-60, 40, 1010, 750, -3, "postal"), (130, 1170, 1010, 800, 2.4, "postal")], [T(80, 890, 800, 230)], "grupo"),
        P("dos-altas", [(-50, 470, 600, 1130, -2.4, "postal"), (500, 620, 640, 1230, 2, "postal")], [T(80, 225, 840, 235)], "grupo", mudo=True),
        P("tira", [(40, 560, 830, 1130, -1.5, "postal"), (900, 660, 830, 1130, 1.6, "postal"), (1760, 560, 830, 1130, -1.2, "postal")], [T(80, 230, 840, 300)], "grupo", barrido=(-1480, 0), mudo=True),
        P("tira-larga", [(40, 580, 760, 1040, -1.5, "postal"), (830, 680, 760, 1040, 1.6, "postal"), (1620, 580, 760, 1040, -1.2, "postal"), (2410, 670, 760, 1040, 1.4, "postal")], [T(80, 230, 840, 320)], "grupo", barrido=(-2070, 0), mudo=True),
        P("adios", [(0, 0, 1080, 1920, 0, "sangre")], [T(80, 1380, 800, 700, pega="abajo", sobre=True), T(80, 280, 840, 600, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-tres", [(-40, 30, 760, 600, -4, "postal"), (420, 420, 740, 590, 4, "postal"), (-60, 1230, 1200, 860, -2, "postal")], [T(80, 1020, 820, 240)], "grupo", sirve=("cierre",)),
    ],
    "familia": [
        P("portada", [(70, 516, 940, 1260, -1.2, "foto")], [T(90, 225, 830, 240, CEN)], "marco", sirve=("apertura", "medio")),
        P("hoja", [(64, 90, 952, 1740, .5, "foto")], [T(110, 1400, 770, 420, pega="abajo", sobre=True), T(110, 250, 800, 420, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("ventana", [(80, 110, 920, 670, -1.8, "foto"), (330, 1160, 700, 720, 3, "foto")], [T(90, 860, 740, 240)], "detalle", misma=True),
        P("recuerdo", [(90, 580, 900, 700, 1.6, "foto"), (-50, 1310, 560, 640, -4, "foto")], [T(90, 235, 830, 300)], "detalle", misma=True),
        P("apaisada", [(40, 600, 1000, 1230, -1.4, "foto")], [T(90, 260, 820, 320)], "marco"),
        P("dos", [(60, 100, 820, 670, -3, "foto"), (220, 1120, 810, 750, 2.6, "foto")], [T(90, 860, 800, 220)], "grupo"),
        P("dos-juntas", [(36, 526, 540, 920, -2.6, "foto"), (516, 790, 530, 990, 3, "foto")], [T(90, 225, 820, 245, CEN)], "grupo", mudo=True),
        P("tres", [(50, 90, 600, 720, -4, "foto"), (470, 560, 580, 660, 4.5, "foto"), (70, 1220, 780, 640, -2, "foto")], [T(90, 860, 370, 340)], "grupo", mudo=True),
        P("cuatro", [(40, 450, 520, 620, -4, "foto"), (530, 430, 510, 580, 3.4, "foto"), (30, 1080, 520, 700, 2.6, "foto"), (500, 1040, 540, 760, -3, "foto")], [T(90, 225, 820, 170, CEN)], "grupo", mudo=True),
        P("adios", [(90, 760, 900, 1060, -1.6, "foto")], [T(90, 260, 820, 460, CEN)], "marco", sirve=("cierre",)),
        P("adios-tres", [(40, 90, 560, 620, -5, "foto"), (480, 160, 560, 640, 4, "foto"), (120, 1190, 860, 700, -2, "foto")], [T(90, 840, 800, 330, CEN)], "grupo", sirve=("cierre",)),
    ],
    "evento": [
        P("portal", [(130, 740, 820, 1220, 0, "arco")], [T(110, 230, 860, 450, CEN)], "marco", sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1080, 1920, 0, "sangre")], [T(120, 1390, 780, 520, CEN, "abajo", True), T(120, 280, 840, 480, CEN, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("arco", [(110, 510, 860, 1330, 0, "arco")], [T(110, 230, 860, 235, CEN)], "marco"),
        P("balcon", [(0, 0, 1080, 760, 0, "panel"), (0, 1120, 1080, 800, 0, "panel")], [T(120, 940, 820, 320, CEN, "medio")], "detalle", misma=True),
        P("cine", [(0, 560, 1080, 1360, 0, "panel")], [T(120, 250, 820, 280, CEN)], "marco"),
        P("puertas", [(40, 470, 490, 1330, 0, "panel"), (550, 470, 490, 1330, 0, "panel")], [T(120, 235, 820, 220, CEN)], "grupo", mudo=True),
        P("dos", [(60, 110, 960, 690, 0, "panel"), (60, 1100, 960, 760, 0, "panel")], [T(120, 950, 820, 270, CEN, "medio")], "grupo"),
        P("biombo", [(30, 480, 330, 1290, 0, "panel"), (375, 420, 330, 1410, 0, "panel"), (720, 480, 330, 1290, 0, "panel")], [T(120, 225, 820, 185, CEN)], "grupo", mudo=True),
        P("tres", [(40, 440, 1000, 450, 0, "panel"), (40, 910, 1000, 450, 0, "panel"), (40, 1380, 1000, 450, 0, "panel")], [T(120, 230, 820, 185, CEN)], "grupo"),
        P("cuatro", [(40, 440, 490, 640, 0, "panel"), (550, 440, 490, 640, 0, "panel"), (40, 1100, 490, 720, 0, "panel"), (550, 1100, 490, 720, 0, "panel")], [T(120, 230, 820, 195, CEN)], "grupo", mudo=True),
        P("adios", [(0, 0, 1080, 1920, 0, "sangre")], [T(120, 880, 820, 640, CEN, "medio", True), T(120, 1390, 780, 560, CEN, "abajo", True), T(120, 280, 840, 520, CEN, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-arco", [(150, 700, 780, 1300, 0, "arco")], [T(110, 250, 860, 390, CEN)], "marco", sirve=("cierre",)),
    ],
    "producto": [
        P("losa", [(0, 640, 1080, 1280, 0, "loseta")], [T(80, 235, 840, 370)], "marco", sirve=("apertura", "medio")),
        P("plena", [(0, 0, 1080, 1920, 0, "loseta")], [T(80, 1400, 790, 480, pega="abajo", sobre=True), T(80, 250, 840, 420, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("lupa", [(0, 0, 1080, 1920, 0, "loseta"), (400, 1110, 620, 620, 0, "lupa")], [T(80, 250, 840, 300, sobre=True)], "detalle", misma=True, mudo=True),
        P("cuadros", [(0, 820, 710, 1100, 0, "loseta"), (722, 820, 358, 540, 0, "loseta"), (722, 1372, 358, 548, 0, "loseta")], [T(80, 240, 840, 530)], "detalle", misma=True),
        P("repisa", [(0, 0, 1080, 900, 0, "loseta"), (0, 1300, 1080, 620, 0, "loseta")], [T(80, 950, 820, 320)], "detalle", misma=True),
        P("dos", [(0, 0, 1080, 790, 0, "loseta"), (0, 1130, 1080, 790, 0, "loseta")], [T(80, 840, 820, 260)], "grupo"),
        P("dos-altas", [(0, 520, 534, 1400, 0, "loseta"), (546, 720, 534, 1200, 0, "loseta")], [T(80, 235, 840, 260)], "grupo", mudo=True),
        P("tres", [(0, 560, 1080, 700, 0, "loseta"), (0, 1272, 534, 648, 0, "loseta"), (546, 1272, 534, 648, 0, "loseta")], [T(80, 235, 840, 290)], "grupo", mudo=True),
        P("cuatro", [(0, 560, 700, 670, 0, "loseta"), (712, 560, 368, 670, 0, "loseta"), (0, 1242, 368, 678, 0, "loseta"), (380, 1242, 700, 678, 0, "loseta")], [T(80, 235, 840, 290)], "grupo", mudo=True),
        P("adios", [(0, 760, 1080, 1160, 0, "loseta")], [T(80, 260, 840, 460)], "marco", sirve=("cierre",)),
        P("adios-tres", [(0, 0, 534, 560, 0, "loseta"), (546, 0, 534, 560, 0, "loseta"), (0, 1080, 1080, 840, 0, "loseta")], [T(80, 620, 820, 420)], "grupo", sirve=("cierre",)),
    ],
    "deporte": [
        P("arranque", [(0, 0, 1080, 800, 0, "tajada", BAJA), (0, 1250, 1080, 670, 0, "tajada", SUBE)], [T(80, 790, 860, 470)], "detalle", misma=True, sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1080, 1920, 0, "sangre")], [T(80, 1410, 800, 640, pega="abajo", sobre=True), T(80, 250, 840, 560, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("tajo", [(0, 0, 1080, 1010, 0, "tajada", BAJA), (0, 1150, 1080, 770, 0, "tajada", SUBE)], [T(80, 905, 820, 330)], "detalle", misma=True),
        P("rafaga", tajadas((1, 1.05, .95), True), [T(80, 1430, 800, 330, pega="abajo", sobre=True)], "detalle", misma=True, mudo=True),
        P("ancha", [(0, 560, 1080, 1360, 0, "tajada", SUBE)], [T(80, 240, 840, 400)], "marco"),
        P("dos", tajadas((1, 1.05), True, 130), [T(80, 250, 840, 330, sobre=True), T(80, 1430, 800, 330, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("tres", tajadas((1, 1.05, .95), True), [T(80, 1430, 800, 300, pega="abajo", sobre=True), T(80, 240, 840, 300, sobre=True)], "grupo", mudo=True),
        P("cuatro", tajadas((1, 1, 1, 1), True), [T(80, 1430, 800, 300, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("adios", [(0, 0, 1080, 1920, 0, "sangre")], [T(80, 1410, 800, 760, pega="abajo", sobre=True), T(80, 260, 840, 700, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-dos", [(0, 0, 1080, 830, 0, "tajada", BAJA), (0, 1230, 1080, 690, 0, "tajada", SUBE)], [T(80, 860, 820, 400)], "grupo", sirve=("cierre",)),
    ],
}

H = {
    "viaje": [
        P("llegada", [(1010, -40, 830, 1160, 1.8, "postal")], [T(96, 960, 830, 760, pega="abajo")], "marco", sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1920, 1080, 0, "sangre")], [T(96, 1000, 1000, 520, pega="abajo", sobre=True), T(96, 130, 1000, 480, sobre=True), T(1000, 1000, 824, 520, DER, "abajo", True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("mesa", [(720, -50, 1260, 1000, 1.6, "postal"), (90, 520, 640, 640, -4, "postal")], [T(96, 130, 590, 370)], "detalle", misma=True),
        P("vertical", [(1130, -60, 820, 1200, 2, "postal"), (640, 150, 600, 800, -3, "postal")], [T(96, 1000, 470, 520, pega="abajo")], "detalle", misma=True),
        P("postal", [(690, 60, 1170, 910, -1.4, "postal")], [T(96, 980, 505, 720, pega="abajo")], "marco"),
        P("postal-alta", [(1040, -70, 830, 1220, 1.8, "postal")], [T(96, 960, 860, 700, pega="abajo")], "marco"),
        P("dos", [(-50, 60, 1000, 760, -2.4, "postal"), (900, 210, 1070, 800, 2, "postal")], [T(96, 1020, 700, 170, pega="abajo")], "grupo", mudo=True),
        P("dos-altas", [(690, 50, 620, 900, -2, "postal"), (1270, 130, 640, 960, 2.4, "postal")], [T(96, 980, 505, 700, pega="abajo")], "grupo"),
        P("tira", [(80, 50, 980, 650, -1.4, "postal"), (1110, 150, 980, 650, 1.5, "postal"), (2140, 50, 980, 650, -1.2, "postal")], [T(96, 1020, 1000, 175, pega="abajo")], "grupo", barrido=(-1260, 0), mudo=True),
        P("tira-larga", [(80, 50, 860, 650, -1.4, "postal"), (980, 150, 860, 650, 1.5, "postal"), (1880, 50, 860, 650, -1.2, "postal"), (2780, 140, 860, 650, 1.3, "postal")], [T(96, 1020, 1000, 175, pega="abajo")], "grupo", barrido=(-1780, 0), mudo=True),
        P("adios", [(0, 0, 1920, 1080, 0, "sangre")], [T(96, 990, 1100, 640, pega="abajo", sobre=True), T(96, 140, 1100, 600, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-tres", [(980, -60, 700, 560, 3, "postal"), (1340, 330, 720, 570, -3, "postal"), (760, 520, 780, 620, 2, "postal")], [T(96, 880, 640, 680, pega="abajo")], "grupo", sirve=("cierre",)),
    ],
    "familia": [
        P("portada", [(700, 80, 1130, 910, 1.2, "foto")], [T(100, 540, 500, 640, CEN, "medio")], "marco", sirve=("apertura", "medio")),
        P("hoja", [(70, 54, 1780, 972, -.4, "foto")], [T(130, 960, 1000, 440, pega="abajo", sobre=True), T(130, 120, 1000, 420, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("ventana", [(80, 90, 1080, 860, -1.4, "foto"), (1210, 420, 600, 600, 3.4, "foto")], [T(1210, 110, 600, 290, CEN)], "detalle", misma=True),
        P("alta", [(1160, 60, 680, 950, 1.8, "foto"), (700, 420, 520, 600, -4, "foto")], [T(110, 130, 620, 300), T(110, 930, 560, 700, pega="abajo")], "detalle", misma=True),
        P("sola", [(1050, 60, 720, 960, 1.6, "foto")], [T(130, 540, 820, 700, CEN, "medio")], "marco"),
        P("dos", [(60, 70, 900, 720, -2.4, "foto"), (940, 260, 920, 740, 2.4, "foto")], [T(110, 1015, 720, 180, pega="abajo")], "grupo", mudo=True),
        P("dos-altas", [(720, 70, 540, 760, -3, "foto"), (1290, 200, 560, 800, 2.6, "foto")], [T(110, 540, 560, 640, CEN, "medio")], "grupo"),
        P("tres", [(60, 80, 640, 780, -3.4, "foto"), (650, 200, 620, 760, 2.4, "foto"), (1230, 70, 640, 780, -2, "foto")], [T(1220, 1010, 600, 140, CEN, "abajo"), T(90, 1015, 560, 140, CEN, "abajo")], "grupo", mudo=True),
        P("cuatro", [(50, 60, 640, 500, -3, "foto"), (90, 530, 640, 500, 2, "foto"), (1230, 50, 640, 500, 3, "foto"), (1190, 530, 640, 500, -2.4, "foto")], [T(760, 540, 400, 700, CEN, "medio")], "grupo"),
        P("adios", [(110, 80, 980, 910, -1.4, "foto")], [T(1150, 540, 660, 700, CEN, "medio")], "marco", sirve=("cierre",)),
        P("adios-tres", [(50, 60, 620, 520, -4, "foto"), (120, 540, 620, 500, 3, "foto"), (1230, 150, 620, 780, 2.4, "foto")], [T(770, 540, 440, 760, CEN, "medio")], "grupo", sirve=("cierre",)),
    ],
    "evento": [
        P("portal", [(1080, 90, 720, 1030, 0, "arco")], [T(110, 540, 880, 760, CEN, "medio")], "marco", sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1920, 1080, 0, "sangre")], [T(460, 960, 1000, 440, CEN, "abajo", True), T(460, 130, 1000, 420, CEN, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("arco", [(1060, 70, 720, 940, 0, "arco")], [T(130, 540, 800, 700, CEN, "medio")], "marco"),
        P("balcon", [(0, 0, 1290, 1080, 0, "panel"), (1310, 0, 610, 620, 0, "panel")], [T(1330, 830, 560, 360, CEN, "medio")], "detalle", misma=True),
        P("alas", [(660, 0, 600, 1080, 0, "panel"), (0, 0, 640, 1080, 0, "panel"), (1280, 0, 640, 1080, 0, "panel")], [T(120, 960, 460, 420, CEN, "abajo", True)], "detalle", misma=True, mudo=True),
        P("cine", [(0, 0, 1920, 800, 0, "panel")], [T(360, 920, 1200, 210, CEN, "medio")], "marco"),
        P("puertas", [(0, 0, 950, 1080, 0, "panel"), (970, 0, 950, 1080, 0, "panel")], [T(520, 960, 880, 300, CEN, "abajo", True)], "grupo", mudo=True),
        P("puertas-altas", [(760, 60, 540, 960, 0, "panel"), (1320, 60, 540, 960, 0, "panel")], [T(96, 540, 600, 640, CEN, "medio")], "grupo"),
        P("biombo", [(40, 60, 600, 960, 0, "panel"), (660, 60, 600, 960, 0, "panel"), (1280, 60, 600, 960, 0, "panel")], [T(690, 950, 540, 300, CEN, "abajo", True)], "grupo", mudo=True),
        P("friso", [(40, 50, 600, 760, 0, "panel"), (660, 50, 600, 760, 0, "panel"), (1280, 50, 600, 760, 0, "panel")], [T(260, 930, 1400, 170, CEN, "medio")], "grupo"),
        P("friso-largo", [(40, 50, 445, 760, 0, "panel"), (505, 50, 445, 760, 0, "panel"), (970, 50, 445, 760, 0, "panel"), (1435, 50, 445, 760, 0, "panel")], [T(260, 930, 1400, 170, CEN, "medio")], "grupo"),
        P("cuatro", [(40, 60, 445, 960, 0, "panel"), (505, 60, 445, 960, 0, "panel"), (970, 60, 445, 960, 0, "panel"), (1435, 60, 445, 960, 0, "panel")], [T(460, 950, 1000, 260, CEN, "abajo", True)], "grupo", mudo=True),
        P("adios", [(0, 0, 1920, 1080, 0, "sangre")], [T(360, 540, 1200, 600, CEN, "medio", True), T(360, 960, 1200, 520, CEN, "abajo", True), T(360, 130, 1200, 480, CEN, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-arco", [(140, 90, 700, 900, 0, "arco")], [T(960, 540, 830, 640, CEN, "medio")], "marco", sirve=("cierre",)),
    ],
    "producto": [
        P("losa", [(760, 0, 1160, 1080, 0, "loseta")], [T(96, 960, 610, 760, pega="abajo")], "marco", sirve=("apertura", "medio")),
        P("plena", [(0, 0, 1920, 1080, 0, "loseta")], [T(96, 980, 900, 460, pega="abajo", sobre=True), T(96, 110, 900, 420, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("lupa", [(0, 0, 1920, 1080, 0, "loseta"), (1250, 390, 600, 600, 0, "lupa")], [T(96, 980, 760, 330, pega="abajo", sobre=True), T(96, 110, 900, 300, sobre=True)], "detalle", misma=True, mudo=True),
        P("cuadros", [(620, 0, 780, 1080, 0, "loseta"), (1412, 0, 508, 534, 0, "loseta"), (1412, 546, 508, 534, 0, "loseta")], [T(96, 960, 480, 760, pega="abajo")], "detalle", misma=True),
        P("dos", [(0, 0, 954, 780, 0, "loseta"), (966, 0, 954, 780, 0, "loseta")], [T(96, 1005, 1400, 200, pega="abajo")], "grupo"),
        P("dos-altas", [(690, 0, 609, 1080, 0, "loseta"), (1311, 0, 609, 1080, 0, "loseta")], [T(96, 960, 540, 760, pega="abajo")], "grupo"),
        P("dos-llenas", [(0, 0, 1130, 1080, 0, "loseta"), (1142, 0, 778, 1080, 0, "loseta")], [T(96, 980, 700, 300, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("tres", [(0, 0, 1130, 1080, 0, "loseta"), (1142, 0, 778, 534, 0, "loseta"), (1142, 546, 778, 534, 0, "loseta")], [T(96, 980, 760, 300, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("cuatro", [(0, 0, 780, 534, 0, "loseta"), (792, 0, 1128, 534, 0, "loseta"), (0, 546, 1128, 534, 0, "loseta"), (1140, 546, 780, 534, 0, "loseta")], [T(96, 980, 760, 260, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("adios", [(960, 0, 960, 1080, 0, "loseta")], [T(96, 960, 800, 800, pega="abajo")], "marco", sirve=("cierre",)),
        P("adios-tres", [(900, 0, 504, 534, 0, "loseta"), (1416, 0, 504, 534, 0, "loseta"), (900, 546, 1020, 534, 0, "loseta")], [T(96, 960, 740, 800, pega="abajo")], "grupo", sirve=("cierre",)),
    ],
    "deporte": [
        P("arranque", [(700, 0, 1220, 560, 0, "tajada", ((.1, 0), (1, 0), (1, .84), (.05, 1))), (640, 500, 1280, 580, 0, "tajada", ((.05, .16), (1, 0), (1, 1), (0, 1)))], [T(96, 970, 600, 800, pega="abajo")], "detalle", misma=True, sirve=("apertura",), abre=True),
        P("plena", [(0, 0, 1920, 1080, 0, "sangre")], [T(96, 990, 1150, 620, pega="abajo", sobre=True), T(96, 100, 1150, 560, sobre=True)], "lleno", mudo=True, sirve=("apertura", "medio")),
        P("tajo", tajadas((1.6, 1), False, 180), [T(96, 990, 800, 420, pega="abajo", sobre=True)], "detalle", misma=True, mudo=True),
        P("rafaga", tajadas((1.1, 1, .95), False, 150), [T(96, 990, 900, 330, pega="abajo", sobre=True)], "detalle", misma=True, mudo=True),
        P("ancha", [(620, 0, 1300, 1080, 0, "tajada", DERECHA)], [T(96, 960, 550, 760, pega="abajo")], "marco"),
        P("dos", tajadas((1.05, 1), False, 180), [T(96, 990, 760, 380, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("tres", tajadas((1.1, 1, .95), False, 150), [T(96, 990, 900, 300, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("cuatro", tajadas((1.1, 1, 1, .9), False, 130), [T(96, 990, 1000, 300, pega="abajo", sobre=True)], "grupo", mudo=True),
        P("adios", [(0, 0, 1920, 1080, 0, "sangre")], [T(96, 990, 1200, 760, pega="abajo", sobre=True), T(96, 100, 1200, 700, sobre=True)], "lleno", sirve=("cierre",)),
        P("adios-dos", [(860, 0, 560, 1080, 0, "tajada", ENMEDIO), (1320, 0, 600, 1080, 0, "tajada", DERECHA)], [T(96, 960, 740, 800, pega="abajo")], "grupo", sirve=("cierre",)),
    ],
}


def plantas(tema: str, vertical: bool) -> list[dict]:
    return (V if vertical else H)[tema]


def sin_texto(planta: dict, vertical: bool) -> dict | None:
    """La misma planta para una escena sin título: las fotos toman el lugar que dejaba, y no queda un hueco. None si el lugar
    estaba entre las fotos: esa planta es para escribir en ella."""
    if any(t["sobre"] for t in planta["textos"]) or not planta["textos"]:
        return planta if planta.get("mudo") else None
    cajas = planta["cajas"]
    eje, largo = (1, 3) if vertical else (0, 2)
    alto = 1920 if vertical else 1080
    a, b = min(c[eje] for c in cajas), max(c[eje] + c[largo] for c in cajas)
    borde = 0 if any(c[5] in ("panel", "loseta", "tajada") for c in cajas) else 90
    if a <= borde + 160:  # el lugar no está arriba (o a la izquierda): está en medio, o debajo
        if vertical or planta.get("barrido") is None and max(c[1] + c[3] for c in cajas) > alto - 200:
            return planta if planta.get("mudo") else None
        eje, largo, a, b = 1, 3, min(c[1] for c in cajas), max(c[1] + c[3] for c in cajas)
        borde, nuevo = a, alto - 90
    else:
        nuevo = b
    k = (nuevo - borde) / (b - a)
    fuera = []
    for c in cajas:
        c = list(c)
        c[eje], c[largo] = round(borde + (c[eje] - a) * k), round(c[largo] * k)
        fuera.append(tuple(c))
    return {**planta, "cajas": fuera, "mudo": True}
