"""formas.py — las siluetas del top: lo conocido contra lo que se mide una cosa, y los dibujos de cada paso de un esquema.

    f = forma("persona")       f.ancho, f.alto     su caja, en las unidades de su dibujo
    f.lleno, f.linea           los `d` de su silueta y de lo que se recorta encima (ventanas, juntas)

Cada una llena su caja de borde a borde: una altura dibujada es la altura de la cosa, sin aire arriba ni abajo. Son dibujos
propios, hechos para este estilo.
"""
from typing import NamedTuple


class Forma(NamedTuple):
    ancho: float
    alto: float
    lleno: str
    linea: str = ""
    # Dónde empieza su caja, si no es en 0, 0.
    x: float = 0
    y: float = 0


def _circulo(x: float, y: float, r: float) -> str:
    return f"M{x - r:g} {y:g}a{r:g} {r:g} 0 1 0 {2 * r:g} 0a{r:g} {r:g} 0 1 0 {-2 * r:g} 0Z"


def _caja(x: float, y: float, w: float, h: float) -> str:
    return f"M{x:g} {y:g}h{w:g}v{h:g}h{-w:g}Z"


def _ventanas(x: float, y: float, w: float, h: float, columnas: int, filas: int, dx: float, dy: float) -> str:
    return "".join(_caja(x + dx * c, y + dy * f, w, h) for f in range(filas) for c in range(columnas))


def _engrane() -> str:
    import math

    puntos = []
    for k in range(32):
        r = 50 if k % 4 in (0, 1) else 38
        a = 2 * math.pi * k / 32
        puntos.append(f"{50 + r * math.cos(a):.1f} {50 + r * math.sin(a):.1f}")
    return "M" + "L".join(puntos) + "Z"


def _sol() -> str:
    import math

    rayos = "".join(
        "M" + "L".join(f"{50 + r * math.cos(a):.1f} {50 + r * math.sin(a):.1f}" for r, a in ((33, g - 0.16), (50, g), (33, g + 0.16))) + "Z"
        for g in (2 * math.pi * k / 12 for k in range(12)))
    return rayos + _circulo(50, 50, 28)


FORMAS = {
    # ---- lo conocido
    # De pie como se para cualquiera: el peso en una pierna, una mano en la cintura.
    "persona": Forma(40, 100, "M23 0a5.9 7.4 0 1 0 0 14.8a5.9 7.4 0 1 0 0 -14.8Z"
                     "M23 13Q20 13 20 15.2Q20 17.5 16.2 18.2Q12.5 19 10.9 21Q9.3 23 7.2 27Q5 31 2.3 34.5Q-0.4 38 0.6 39.5Q1.5 41 4.8 43.2Q8 45.5 10.6 46"
                     ".8Q13.2 48 13.1 51Q13 54 12.6 60.5Q12.2 67 10.8 73.5Q9.5 80 8.8 87Q8.2 94 5.6 95.8Q3 97.5 2.8 98.8L2.6 100L7.6 100L12.6 100L13.6 9"
                     "7Q14.6 94 16.3 87Q18 80 19.1 73.5Q20.2 67 21.3 61L22.4 55L23 61Q23.6 67 23.9 74.5Q24.2 82 24.2 88Q24.2 94 23.9 97L23.6 100L29.3 10"
                     "0L35 100L34.8 98.7Q34.6 97.4 32.6 95.7Q30.6 94 31.2 87.5Q31.8 81 32.1 74Q32.4 67 33 60.5Q33.6 54 33.1 50Q32.6 46 32 42Q31.4 38 32 "
                     "33.5Q32.6 29 33.3 33.5Q34 38 34.3 42Q34.6 46 34.8 49.5Q35 53 36.3 55.2Q37.6 57.5 39.1 55.2Q40.6 53 40.5 47.5Q40.4 42 39.5 36Q38.6 "
                     "30 37.9 26Q37.2 22 35.4 20.4Q33.5 18.8 29.8 18.1Q26 17.5 26 15.2Q26 13 23 13ZM8.6 32.9Q12.6 27.5 13.4 32.2Q14.2 37 13.8 40.8Q13.4 "
                     "44.5 9 41.4Q4.6 38.3 8.6 32.9Z",
                     "M13.6 49.5q10 3.4 19.2 0M20 17.8q3 4 6 0M23 50.5v4"),
    "auto": Forma(156, 54, "M4 32q0 -8 9 -10l24 -4q14 -17 32 -18h26q17 0 30 17l22 5q13 3 13 14v7q0 4 -5 4h-8a16 16 0 0 0 -31 0h-65a16 16 0 0 0 -31 0h-11"
                  "q-5 0 -5 -4Z" + _circulo(36, 42, 12) + _circulo(131, 42, 12), "M46 18q10 -11 22 -12h8v12ZM82 6h13q11 1 20 12h-33Z" + _circulo(36, 42, 5) + _circulo(131, 42, 5), x=4),
    "bus": Forma(240, 66, "M6 0h224q8 0 9 8l1 44q0 5 -5 5h-17a13 13 0 0 0 -26 0h-122a13 13 0 0 0 -26 0h-39q-5 0 -5 -5v-46q0 -6 6 -6Z" + _circulo(57, 54, 12) + _circulo(205, 54, 12),
                 _ventanas(10, 10, 27, 19, 7, 1, 32, 0) + _circulo(57, 54, 5) + _circulo(205, 54, 5)),
    "tren": Forma(420, 70, "M0 8q0 -5 5 -5h122v52h-127ZM127 40h10v7h-10ZM137 3h124v52h-124ZM261 40h10v7h-10ZM271 3h84q36 4 62 38q6 14 -6 14h-140Z"
                  + "".join(_circulo(x, 60, 10) for x in (24, 48, 80, 104, 161, 185, 214, 238, 295, 319, 360, 384)),
                  _ventanas(12, 13, 18, 18, 5, 1, 23, 0) + _ventanas(149, 13, 18, 18, 5, 1, 23, 0) + _ventanas(283, 13, 18, 18, 3, 1, 23, 0) + "M356 13h8q18 5 28 18h-36Z"
                  + "M0 40h127M137 40h124M271 40h140", y=3),
    "casa": Forma(110, 90, "M55 0l55 42h-13v48h-84v-48h-13Z", _caja(45, 58, 20, 32) + _caja(22, 52, 15, 15) + _caja(73, 52, 15, 15)),
    "edificio": Forma(38, 130, "M4 8h14v-8h10v8h14v122h-38Z", _ventanas(9, 16, 6, 7, 3, 9, 11, 12), x=4),
    "torre": Forma(64, 160, "M30 0h4l2 22h4v6h-3q2 36 8 58h6v7h-4q7 32 17 67h-15q-6 -24 -17 -24t-17 24h-15q10 -35 17 -67h-4v-7h6q6 -22 8 -58h-3v-6h4Z",
                    "M26 88l12 -22M38 88l-12 -22M27 62l9 -18M37 62l-9 -18M21 124l22 -28M43 124l-22 -28"),
    "arbol": Forma(73.1, 119.1, "M32 120l2 -34q-16 6 -27 -3q-12 -11 -3 -26q-6 -17 9 -25q3 -20 22 -20q3 -12 13 -11q14 2 12 17q14 7 9 22q9 14 -2 27q-10 14 -25 10l2 43Z"
                    , "M37 88l-1 -34M37 72l12 -13M36 64l-11 -11", y=0.9),
    "conifera": Forma(56, 150, "M28 0l12 32h-6l13 34h-8l17 42h-22v42h-12v-42h-22l17 -42h-8l13 -34h-6Z"),
    "montana": Forma(200, 100, "M0 100l52 -66l14 14l34 -48l28 40l13 -11l59 71Z", "M100 0l-20 29l12 7l9 -9l12 11l8 -8Z"),
    "volcan": Forma(200, 90, "M0 104q56 -20 78 -86l9 5l12 -9l12 8l10 -4q24 66 79 86Z", "M90 24q2 24 -8 44q-4 10 5 9t7 -17q3 -16 6 2q3 28 11 22t-2 -26q-5 -16 -5 -33Z", y=14),
    "piramide": Forma(158, 100, "M79 0l79 100h-158Z", "M79 0l27 100M20 75h111M40 50h78M59 25h40"),
    "ballena": Forma(228, 86, "M228 6q-16 0 -26 13q-6 -15 -23 -17q3 14 14 23q-6 14 -27 16q-26 -30 -86 -31q-72 0 -80 34q0 26 44 29q14 14 38 15q-3 -9 -13 -16"
                      "q74 -2 109 -30q22 -8 26 -20q19 -2 24 -16Z", _circulo(33, 40, 2.6) + "M1 47q26 7 48 0M12 58q30 6 60 -4", y=2),
    "pez": Forma(130, 58, "M0 29q26 -29 60 -29q27 0 44 20q12 -14 26 -16q-7 13 -7 25t7 25q-14 -2 -26 -16q-17 20 -44 20q-34 0 -60 -29Z", _circulo(24, 24, 3.4) + "M42 12q9 17 0 34"),
    "elefante": Forma(139.9, 102.2, "M52 10q28 -14 60 -4q26 8 30 38q2 14 8 24q-8 0 -11 -9v41q0 4 -4 4h-16q-4 0 -4 -4v-24q-18 6 -36 2v22q0 4 -4 4h-16q-4 0 -4 -4v-26"
                       "q-9 -4 -13 -12q-10 5 -14 0q-8 14 -6 30q4 4 8 1q3 5 -3 8q-13 4 -16 -10q-3 -20 4 -44q4 -30 26 -36q8 -3 11 -1Z", _circulo(29, 34, 2.6) + "M52 14q18 14 8 36q-12 6 -18 -6", x=10.1, y=1.8),
    "avion": Forma(220, 74, "M2 46q0 -8 16 -11l46 -5l66 -30h15l-32 28l62 -3l26 -23h12l-9 26q10 2 14 6q2 5 -10 7l-66 5l-42 28h-15l22 -27l-72 5q-33 0 -33 -6Z", "M16 40l10 -3M70 38h70"),
    "barco": Forma(240, 84, "M0 48h34v-14h26v-16h20v16h22v-34h18v34h18v-12h22v12h26v14h54q-6 26 -22 36h-196q-18 -8 -22 -36Z", _ventanas(40, 38, 7, 6, 9, 1, 16, 0) + "M8 64h222"),
    "cohete": Forma(52, 140, "M26 0q19 21 19 54v40l7 14v20h-15l-3 12h-16l-3 -12h-15v-20l7 -14v-40q0 -33 19 -54Z", _circulo(26, 48, 8) + "M8 94h36"),
    "puente": Forma(260, 70, "M0 46h46v-46h8v46h152v-46h8v46h46v8h-46v16h-8v-16h-152v16h-8v-16h-46Z"
                    "M0 44Q34 38 50 0l3 3Q36 42 0 48ZM51 1Q130 78 209 1l0 5Q130 84 51 6ZM260 48Q224 42 207 3L210 0Q226 38 260 44Z"
                    + "".join(_caja(x, y, 2.4, 46 - y) for x, y in ((76, 22), (102, 34), (129, 38), (156, 34), (182, 22), (24, 33), (234, 33)))),
    "cancha": Forma(168, 109, _caja(0, 0, 168, 109), "M84 0v109M84 36a18 18 0 1 0 0 37a18 18 0 1 0 0 -37M0 24h26v61h-26M168 24h-26v61h26"),
    "moneda": Forma(100, 100, _circulo(50, 50, 50), "M50 10a40 40 0 1 0 0 80a40 40 0 1 0 0 -80M50 28v44M40 36h20M40 64h20"),
    "pelota": Forma(100, 100, _circulo(50, 50, 50), "M50 30l20 14l-8 23h-24l-8 -23ZM50 30v-28M70 44l26 -9M62 67l16 24M38 67l-16 24M30 44l-26 -9"),
    "huevo": Forma(74, 100, "M37 0q36 26 37 62q-2 37 -37 38q-35 -1 -37 -38q1 -36 37 -62Z", "M18 50q3 -14 10 -22"),
    "botella": Forma(34, 110, "M11 0h12v26q11 10 11 26v52q0 6 -6 6h-22q-6 0 -6 -6v-52q0 -16 11 -26Z", "M0 58h34M0 86h34"),
    "disco": Forma(100, 100, _circulo(50, 50, 50)),
    # ---- los de un esquema
    "lampara": Forma(46, 100, "M23 0q22 2 23 27q-1 17 -12 27v10h-22v-10q-11 -10 -12 -27q1 -25 23 -27ZM10 66h26v8h-26ZM13 76h20v8h-20ZM6 87h34v13h-34Z", "M16 52l-3 -22l10 9l10 -9l-3 22"),
    "lente": Forma(76, 120, "M22 0h32v8h10q12 24 12 52t-12 52h-10v8h-32v-8h-10q-12 -24 -12 -52t12 -52h10Z",
                   "M13 8h50M8 20h60M4 32h68M2 43h72M2 77h72M4 88h68M8 100h60M13 112h50M38 38a17 22 0 1 0 0 44a17 22 0 1 0 0 -44M38 48a9 12 0 1 0 0 24a9 12 0 1 0 0 -24"),
    "acantilado": Forma(60, 100, "M0 0h38l5 9l-4 12l7 11l-5 14l8 12l-3 15l9 13l5 14h-60Z", "M12 0l6 22l-7 20l9 24l-5 34M26 9l4 16M24 44l8 12M34 70l6 14"),
    "gota": Forma(70, 100, "M35 0q35 44 35 66q-1 33 -35 34q-34 -1 -35 -34q0 -22 35 -66Z", "M16 64q1 17 16 21"),
    "llama": Forma(76, 100, "M40 0q6 22 22 36q14 14 14 32q-2 31 -38 32q-36 -1 -38 -32q0 -16 13 -30q3 12 11 15q-3 -32 16 -53Z", "M38 92q-14 -2 -14 -16t15 -26q14 14 14 26t-15 16Z"),
    "rayo": Forma(64, 100, "M40 0l-40 58h24l-8 42l48 -62h-26Z"),
    "sol": Forma(100, 100, _sol()),
    "nube": Forma(130, 78, "M30 78q-29 -1 -30 -27q1 -23 25 -25q8 -26 37 -26q28 1 36 26q31 1 32 27q-1 25 -30 25Z"),
    "ola": Forma(130, 80, "M0 80v-32q18 -46 58 -48q34 0 45 24q-26 -9 -37 6q-8 18 14 24q28 5 50 -10v36Z", "M8 62q24 12 50 2t56 6"),
    "hoja": Forma(90, 90, "M4 90l-4 -5l16 -17q-14 -32 12 -54q24 -18 62 -14q2 38 -16 61q-22 26 -53 12Z", "M16 70l48 -46M36 51v-24M36 51h25"),
    "engrane": Forma(100, 100, _engrane(), _circulo(50, 50, 15)),
    "planeta": Forma(137.1, 82.3, _circulo(70, 50, 38) + "M22 62q-26 18 -20 26q12 12 74 -20t62 -54q-6 -10 -34 0q40 -8 26 8q-16 22 -58 44t-68 22q-10 -4 18 -26Z", "M40 40q26 6 58 -10", x=0.9, y=9),
    "iman": Forma(90, 100, "M0 0h28v52q1 17 17 18q16 -1 17 -18v-52h28v54q-2 44 -45 46q-43 -2 -45 -46Z", "M0 22h28M62 22h28"),
    "lupa": Forma(100, 100, "M40 0a40 40 0 0 1 32 64l28 28l-8 8l-28 -28a40 40 0 1 1 -24 -72ZM40 12a28 28 0 1 0 0 56a28 28 0 1 0 0 -56Z"),
    "reloj": Forma(100, 100, _circulo(50, 50, 50), "M50 10a40 40 0 1 0 0 80a40 40 0 1 0 0 -80M50 22v28l18 12"),
    "ojo": Forma(140, 76, "M0 38q34 -38 70 -38t70 38q-34 38 -70 38t-70 -38Z", _circulo(70, 38, 24) + _circulo(70, 38, 9)),
    "corazon": Forma(100, 90, "M50 90q-50 -34 -50 -62q2 -27 27 -28q15 0 23 15q8 -15 23 -15q25 1 27 28q0 28 -50 62Z"),
    "roca": Forma(110, 74, "M0 74l8 -34l24 -28l36 -12l28 22l14 52Z", "M32 12l12 26l-20 36M44 38l34 6l18 -22M78 44l6 30"),
    "caja": Forma(100, 100, "M50 0l50 24v52l-50 24l-50 -24v-52Z", "M0 24l50 24l50 -24M50 48v52"),
}


def forma(nombre: str) -> Forma:
    return FORMAS[nombre]


def dibujada(d: dict) -> Forma:
    """La silueta de una cosa: la de `FORMAS` o la que trae."""
    return Forma(d["caja"][0], d["caja"][1], d["trazo"]) if "trazo" in d else forma(d.get("forma", "moneda"))
