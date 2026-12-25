"""
Las cifras dichas en letra de un guion en inglés, como se ven en los subtítulos: lo que `cifras` de subtitulos.py hace en
español. «sixty-nine percent» → `69%=sixty-nine_percent`, «one point five million dollars» →
`$1.5_million=one_point_five_million_dollars`, «nineteen eighty-four» → `1984=nineteen_eighty-four`, «at seven forty» →
`7:40=seven_forty`. Del 0 al 9 sin unidad se quedan en letra.
"""

import re

UNIDADES = {p: n for n, p in enumerate("zero one two three four five six seven eight nine".split())}
DIEZ_A_19 = {p: n + 10 for n, p in enumerate(
    "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split())}
DECENAS = {p: n * 10 for n, p in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)}
ESCALAS = {"thousand": 10**3, "million": 10**6, "billion": 10**9, "trillion": 10**12}
MONEDAS = {"dollar": "$", "dollars": "$", "euro": "€", "euros": "€"}
# Delante de una hora («at seven forty») y delante de un año («in two thousand fifteen»).
ANTES_DE_HORA = {"at", "by", "until", "before", "after", "around", "past"}
ANTES_DE_ANIO = {"in", "since", "from", "until", "before", "after", "by", "of", "year", "early", "late"}
PUNTAS = re.compile(r"^([\"“(]*)(.*?)([,.;:?!\"”)…]*)$")


def _partes(palabra: str) -> list[str]:
    """«Sixty-nine,» → ["sixty", "nine"]."""
    return PUNTAS.match(palabra)[2].lower().split("-")


def _dos_cifras(p: list[str]) -> int | None:
    """Del 10 al 99, o «oh five» (5): la segunda mitad de un año o de una hora."""
    if len(p) == 2 and p[0] == "oh" and UNIDADES.get(p[1]):
        return UNIDADES[p[1]]
    if len(p) == 1:
        return DIEZ_A_19.get(p[0], DECENAS.get(p[0]))
    if len(p) == 2 and p[0] in DECENAS and UNIDADES.get(p[1]):
        return DECENAS[p[0]] + UNIDADES[p[1]]
    return None


def _pareja(p: list[str], antes: str) -> str | None:
    """Un año o una hora dichos en dos mitades; "" si son dos números que no se sabe qué son."""
    primera, segunda = DIEZ_A_19.get(p[0], UNIDADES.get(p[0], DECENAS.get(p[0]))), _dos_cifras(p[1:])
    if not primera or segunda is None:
        return None
    if antes in ANTES_DE_HORA and primera <= 12:
        return f"{primera}:{segunda:02d}"
    if 16 <= primera <= 20:
        return f"{primera}{segunda:02d}"
    return "" if primera < 20 else None


def _numero(p: list[str]) -> tuple[int, str, str, int]:
    """Lo que vale el número con que empieza `p`: (entero, decimales, «million»…, cuántas palabras ocupa)."""
    total = actual = i = 0
    ultimo, escala, tope = "", "", 10**15
    while i < len(p):
        w, sig = p[i], p[i + 1] if i + 1 < len(p) else ""
        if w in ("a", "an") and i == 0 and (sig == "hundred" or sig in ESCALAS):
            actual, ultimo = 1, "u"
        elif w == "and" and ultimo in ("hundred", "escala") and (sig in UNIDADES or sig in DIEZ_A_19 or sig in DECENAS):
            pass
        elif w in UNIDADES and ultimo in ("", "d", "hundred", "escala"):
            actual, ultimo = actual + UNIDADES[w], "u"
        elif w in DIEZ_A_19 and ultimo in ("", "hundred", "escala"):
            actual, ultimo = actual + DIEZ_A_19[w], "u"
        elif w in DECENAS and ultimo in ("", "hundred", "escala"):
            actual, ultimo = actual + DECENAS[w], "d"
        elif w == "hundred" and ultimo in ("u", "d") and 0 < actual < 100:
            actual, ultimo = actual * 100, "hundred"
        elif w in ESCALAS and ultimo and ultimo != "escala" and ESCALAS[w] < tope:
            tope = ESCALAS[w]
            escala = w if total == 0 and tope >= 10**6 else ""
            total, actual, ultimo = total + actual * tope, 0, "escala"
        elif w == "point" and ultimo in ("u", "d", "hundred") and total == 0 and sig in UNIDADES:
            decimales, i = "", i + 1
            while i < len(p) and p[i] in UNIDADES:
                decimales, i = decimales + str(UNIDADES[p[i]]), i + 1
            con = p[i] if i < len(p) and p[i] in ESCALAS else ""
            return actual, decimales, con, i + bool(con)
        else:
            break
        i += 1
    return (total // tope, "", escala, i) if escala and actual == 0 else (total + actual, "", "", i)


def cifras(palabras: list[str]) -> list[str]:
    """Junta las cifras dichas en letra en una ficha `visto=dicho_con_guiones`."""
    salida, i = [], 0
    while i < len(palabras):
        # Hasta el primer signo: «ten, twenty» son dos números.
        j = i
        while j < len(palabras) and (j == i or not PUNTAS.match(palabras[j - 1])[3]):
            j += 1
        # De qué palabra es cada parte, para no cortar una por la mitad («twenty-first»).
        partes = [(w, k) for k in range(i, j) for w in _partes(palabras[k])]
        p = [w for w, _ in partes]
        entero, decimales, escala, usa = _numero(p)
        antes = _partes(palabras[i - 1])[-1] if i else ""
        # Un año o una hora se dicen en dos números seguidos: «nineteen eighty-four», «seven forty».
        for largo in (3, 2):
            pareja = _pareja(p[:largo], antes) if len(p) >= largo and usa < largo else None
            if pareja is not None:
                break
        if pareja is not None:
            usa = largo
        if not usa or (usa < len(partes) and partes[usa][1] == partes[usa - 1][1]):
            salida.append(palabras[i])
            i += 1
            continue
        fin = partes[usa - 1][1] + 1
        unidad = p[usa] if usa < len(p) else ""
        if pareja:
            visto = pareja
        elif pareja == "" or (entero < 10 and not decimales and not escala and unidad not in ("percent", "cents", *MONEDAS)):
            visto = ""
        else:
            anio = 1900 <= entero <= 2099 and antes in ANTES_DE_ANIO and not (decimales or escala or unidad in MONEDAS)
            visto = (str(entero) if anio else f"{entero:,}") + (f".{decimales}" if decimales else "")
            if unidad in MONEDAS:
                visto, fin = MONEDAS[unidad] + visto, fin + 1
            elif unidad in ("percent", "cents"):
                visto, fin = visto + ("%" if unidad == "percent" else "¢"), fin + 1
            visto += f"_{escala}" if escala else ""
        if not visto:
            salida += palabras[i:fin]
        else:
            abre, cierra = PUNTAS.match(palabras[i])[1], PUNTAS.match(palabras[fin - 1])[3]
            salida.append(f"{abre}{visto}={'_'.join(PUNTAS.match(w)[2] for w in palabras[i:fin])}{cierra}")
        i = fin
    return salida
