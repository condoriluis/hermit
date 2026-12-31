"""
Las cifras de guion.md, dichas: el guion las lleva con cifras («$12,500», «69 %», «2015»), que es como las lee quien lo
revisa y como las compara `hechos.py`, y la voz las dice con palabras («doce mil quinientos dólares»), que es como las
devuelve el transcriptor. Aquí se pasa de lo uno a lo otro, en español y en inglés:

    fichas("Cuesta $15.")   → [("Cuesta", None), ("$15.", "quince dólares.")]
    hablar("Cuesta $15.")   → "Cuesta quince dólares."

Lo que no se lee de una sola manera («12.500», «$3M», «1/2», «50k») no se adivina: `dudas` dice cuál es y qué escribir, y
`reglas.py` para ahí, antes de la voz.

Lo usan la voz generada (se le manda el texto ya dicho: así dice lo que se espera), los subtítulos (se ve «$15» cuando se
dice «quince») y `hacer.py`, para encontrar en la voz lo que `momentos.json` nombra con cifras.
"""

import re

UNIDADES = ("cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete "
            "dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete "
            "veintiocho veintinueve").split()
DECENAS = " treinta cuarenta cincuenta sesenta setenta ochenta noventa".split(" ")
CENTENAS = " ciento doscientos trescientos cuatrocientos quinientos seiscientos setecientos ochocientos novecientos".split(" ")
UNITS = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen "
         "eighteen nineteen").split()
TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ")
MONEDAS = {"$": ("dólar", "dólares", "dollar", "dollars"), "€": ("euro", "euros", "euro", "euros"),
           "£": ("libra", "libras", "pound", "pounds")}
# Lo que sigue a una cifra y va con ella. En español, un «mil», un «millones» o un «mil millones».
ESCALAS = {"mil", "millón", "millon", "millones", "billón", "billon", "billones"}
SCALES = {"thousand", "million", "billion", "trillion"}
# Sustantivos en -as que son masculinos: «doscientos días», no «doscientas días».
MASCULINOS = {"días", "dias", "problemas", "programas", "sistemas", "planetas", "mapas", "temas", "idiomas", "climas", "poemas",
              "síntomas", "sintomas", "kilogramas", "gramas", "telegramas", "diagramas", "esquemas", "dilemas"}
FEMENINOS = {"veces", "mujeres", "noches", "tardes", "partes", "calles", "naves", "flores", "leyes", "luces", "voces", "redes",
             "ciudades", "canciones", "naciones", "habitaciones", "imágenes", "clases", "llaves", "nubes", "razones", "versiones"}
FEMENINOS_DE_UNO = {"vez", "noche", "mujer", "tarde", "parte", "calle", "nave", "flor", "ley", "luz", "voz", "red", "ciudad", "canción",
                    "nación", "habitación", "imagen", "clase", "llave", "nube", "razón", "versión"}
ORDINALES = "primero segundo tercero cuarto quinto sexto séptimo octavo noveno décimo".split()
ORDINALS = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}
# Las medidas que van tras una cifra, suelta («40 km») o pegada («25°C»): una y varias, y si es femenina.
MEDIDAS = {"km": ("kilómetro", "kilómetros"), "m": ("metro", "metros"), "cm": ("centímetro", "centímetros"), "mm": ("milímetro", "milímetros"),
           "kg": ("kilo", "kilos"), "g": ("gramo", "gramos"), "mg": ("miligramo", "miligramos"), "l": ("litro", "litros"), "ml": ("mililitro", "mililitros"),
           "km/h": ("kilómetro por hora", "kilómetros por hora"), "m²": ("metro cuadrado", "metros cuadrados"), "km²": ("kilómetro cuadrado", "kilómetros cuadrados"),
           "°c": ("grado Celsius", "grados Celsius"), "°f": ("grado Fahrenheit", "grados Fahrenheit"), "°": ("grado", "grados"),
           "h": ("hora", "horas"), "min": ("minuto", "minutos"), "s": ("segundo", "segundos")}
MEASURES = {"km": ("kilometer", "kilometers"), "cm": ("centimeter", "centimeters"), "mm": ("millimeter", "millimeters"), "kg": ("kilogram", "kilograms"),
            "g": ("gram", "grams"), "mg": ("milligram", "milligrams"), "ml": ("milliliter", "milliliters"), "km/h": ("kilometer per hour", "kilometers per hour"),
            "mph": ("mile per hour", "miles per hour"), "ft": ("foot", "feet"), "lb": ("pound", "pounds"), "lbs": ("pound", "pounds"),
            "°c": ("degree Celsius", "degrees Celsius"), "°f": ("degree Fahrenheit", "degrees Fahrenheit"), "°": ("degree", "degrees"),
            "min": ("minute", "minutes"), "s": ("second", "seconds")}
PUNTAS = re.compile(r"^([\"'«“‘(¿¡\[]*)(.*?)([\"'»”’)\],.;:?!…]*)$", re.S)
MILES = re.compile(r"^\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^\d+(?:\.\d+)?$")
COMA = re.compile(r"^\d+,\d{1,2}$")


def _menos_de_mil(n: int, femenino: bool) -> str:
    if n == 100:
        return "cien"
    c, r = divmod(n, 100)
    partes = [CENTENAS[c]] if c else []
    if r:
        if r < 30:
            partes.append(UNIDADES[r])
        else:
            d, u = divmod(r, 10)
            partes.append(DECENAS[d - 2] + (f" y {UNIDADES[u]}" if u else ""))
    dicho = " ".join(partes)
    if femenino:
        dicho = re.sub(r"cientos\b", "cientas", dicho).replace("quinientos", "quinientas")
        dicho = re.sub(r"uno$", "una", dicho)
    return dicho


def _apocopa(dicho: str) -> str:
    """«veintiuno mil» no: «veintiún mil», «treinta y un millones»."""
    return re.sub(r"\buno$", "un", re.sub(r"veintiuno$", "veintiún", dicho))


def entero(n: int, femenino: bool = False) -> str:
    """Un entero en español. Por encima de lo que se dice de corrido (un billón), cifra por cifra."""
    if n == 0:
        return "cero"
    if n >= 10**15:
        return " ".join(UNIDADES[int(x)] for x in str(n))
    partes = []
    for valor, uno, varios in ((10**12, "un billón", "billones"), (10**6, "un millón", "millones")):
        k, n = divmod(n, valor)
        if k:
            partes.append(uno if k == 1 else f"{_apocopa(entero(k))} {varios}")
    k, n = divmod(n, 1000)
    if k:
        partes.append("mil" if k == 1 else f"{_apocopa(_menos_de_mil(k, femenino))} mil")
    if n:
        partes.append(_menos_de_mil(n, femenino))
    return " ".join(partes)


def integer(n: int) -> str:
    """Un entero en inglés, como lo escribe el transcriptor: «twelve thousand five hundred»."""
    if n < 20:
        return UNITS[n]
    if n < 100:
        d, u = divmod(n, 10)
        return TENS[d] + (f"-{UNITS[u]}" if u else "")
    if n < 1000:
        c, r = divmod(n, 100)
        return f"{UNITS[c]} hundred" + (f" {integer(r)}" if r else "")
    for valor, nombre in ((10**12, "trillion"), (10**9, "billion"), (10**6, "million"), (10**3, "thousand")):
        if n >= valor:
            k, r = divmod(n, valor)
            return f"{integer(k)} {nombre}" + (f" {integer(r)}" if r else "")
    return ""


def year(n: int) -> str:
    """Un año en inglés: «nineteen eighty-four», «two thousand five», «twenty twenty-six»."""
    a, b = divmod(n, 100)
    if a in (10, 20) and b < 10:
        return integer(n)
    return f"{integer(a)} hundred" if not b else f"{integer(a)} {'oh ' if b < 10 else ''}{integer(b)}"


def _pegada(cuerpo: str, ingles: bool) -> tuple[str, tuple[str, str]] | None:
    """La medida pegada a su cifra: «25°C», «40km». «5G» no son gramos ni «80s», segundos: con una sola letra, solo la minúscula."""
    o = re.fullmatch(r"([\d.,–-]*\d)([^\d.,–-].*)", cuerpo)
    if not o or o[2] == "s" or o[2].isalpha() and o[2] != o[2].lower():
        return None
    medida = (MEASURES if ingles else MEDIDAS).get(o[2].lower())
    return (o[1], medida) if medida else None


def ordinal(cuerpo: str, ingles: bool) -> str | None:
    """«1.º», «2.ª», «3er» → «primero», «segunda», «tercer»; «21st» → «twenty-first». Los de más de diez, en español, no."""
    if ingles:
        o = re.fullmatch(r"(\d{1,3})(?:st|nd|rd|th)", cuerpo.lower())
        if not o or not int(o[1]):
            return None
        antes, ultimo = re.match(r"(.*?)([a-z]+)$", integer(int(o[1]))).groups()
        return antes + (ORDINALS.get(ultimo) or (ultimo[:-1] + "ieth" if ultimo.endswith("y") else ultimo + "th"))
    o = re.fullmatch(r"(\d{1,2})\.?(º|ª|er|ro|ra|do|da|to|ta|vo|va|mo|ma|no|na)", cuerpo.lower())
    if not o or not 1 <= int(o[1]) <= 10:
        return None
    dicho = ORDINALES[int(o[1]) - 1]
    return dicho[:-1] + "a" if o[2] in ("ª", "ra", "da", "ta", "va", "ma", "na") else dicho[:-1] if o[2] == "er" else dicho


def _de_anio(crudo: str) -> bool:
    return bool(re.fullmatch(r"1[1-9]\d\d|20\d\d", crudo))


def _rango(crudo: str, ingles: bool, femenino: bool = False) -> str | None:
    """«10-12», «1914-1918»: de un número a otro."""
    o = re.fullmatch(r"([\d.,]+)[-–]([\d.,]+)", crudo)
    if not o:
        return None
    anios = ingles and _de_anio(o[1]) and _de_anio(o[2])
    a, b = (year(int(x)) if anios else _numero(x, ingles, femenino) for x in o.groups())
    return f"{a} {'to' if ingles else 'a'} {b}" if a and b else None


def _numero(crudo: str, ingles: bool, femenino: bool = False) -> str | None:
    """Una cifra sola («12,500», «3.5», «3,5»), dicha; None si no se sabe leer."""
    if not ingles and COMA.match(crudo):
        crudo = crudo.replace(",", ".")
    if not MILES.match(crudo):
        return None
    ent, _, dec = crudo.replace(",", "").partition(".")
    dicho = integer(int(ent)) if ingles else entero(int(ent), femenino and not dec)
    if dec:
        if ingles:
            dicho += " point " + " ".join(UNITS[int(x)] for x in dec)
        else:
            ceros = len(dec) - len(dec.lstrip("0"))
            cola = dec if len(dec) > 2 else ""
            dicho += " punto " + (" ".join(UNIDADES[int(x)] for x in cola) if cola else
                                  " ".join(["cero"] * ceros + ([entero(int(dec))] if int(dec) else [])))
    return dicho


def _suelta(cuerpo: str, ingles: bool) -> str:
    """Lo que mezcla letras y cifras («COVID-19», «3D», «10-12»): cada cifra dicha en su sitio."""
    trozos = re.split(r"(\d+(?:[.,]\d+)*)", cuerpo)
    fuera = []
    for k, t in enumerate(trozos):
        if k % 2:
            fuera.append(_numero(t, ingles) or " ".join((UNITS if ingles else UNIDADES)[int(x)] for x in t if x.isdigit()))
        elif t in ("-", "–") and 0 < k < len(trozos) - 1:
            fuera.append("to" if ingles else "a")
        elif t.strip("-–/"):
            fuera.append(t.strip("-–/").replace("/", " "))
    return " ".join(fuera)


def _plana(palabra: str) -> str:
    return PUNTAS.match(palabra)[2].lower()


def _una(palabras: list[str], i: int, ingles: bool) -> tuple[int, str]:
    """La cifra que empieza en `i`: cuántas palabras escritas ocupa y cómo se dice, sin los signos de sus puntas."""
    abre, cuerpo, cierra = PUNTAS.match(palabras[i]).groups()
    cierra_ya = bool(cierra)
    signo = "minus " if ingles else "menos "
    menos = ""
    if re.match(r"^[-−](?=[$€£\d])", cuerpo):
        menos, cuerpo = signo, cuerpo[1:]
    moneda = next((x for x in MONEDAS if x in cuerpo), None)
    limpio = cuerpo.replace(moneda, "") if moneda else cuerpo
    por_ciento = limpio.endswith("%")
    limpio = limpio.rstrip("%")
    usa = 1
    sig = lambda k: _plana(palabras[i + k]) if i + k < len(palabras) else ""  # noqa: E731
    # «8 %» y «15 €»: el signo, en su propia palabra.
    if not cierra_ya and not por_ciento and not moneda and sig(1) in ("%", *MONEDAS):
        por_ciento, moneda = sig(1) == "%", sig(1) if sig(1) != "%" else None
        usa, cierra_ya = 2, bool(PUNTAS.match(palabras[i + 1])[3])
    if hora := re.fullmatch(r"(\d{1,2}):(\d{2})", limpio):
        h, m = int(hora[1]), int(hora[2])
        if ingles:
            return usa, integer(h) + ("" if not m else f" {'oh ' if m < 10 else ''}{integer(m)}")
        return usa, ("una" if h == 1 else entero(h)) + ("" if not m else f" {'cero ' if m < 10 else ''}{entero(m)}")
    if decada := re.fullmatch(r"(\d{2})(\d)0s", limpio):
        if ingles:
            d = {1: "tens", 0: "hundreds"}.get(int(decada[2]), TENS[int(decada[2])][:-1] + "ies")
            return usa, f"{integer(int(decada[1]))} {d}"
    if (como := ordinal(limpio, ingles)) and not moneda and not por_ciento:
        return usa, como
    medida = None
    medidas = MEASURES if ingles else MEDIDAS
    if not moneda and not por_ciento:
        # Pegada («25°C») o en su palabra («40 km»).
        if pegada := _pegada(limpio, ingles):
            limpio, medida = pegada
        elif not cierra_ya and sig(1) in medidas:
            medida, cierra_ya, usa = medidas[sig(1)], True, 2
    escala = []
    if medida:
        cierra_ya = True
    if not cierra_ya and not por_ciento:
        while sig(usa) in (SCALES if ingles else ESCALAS) and len(escala) < 2:
            escala.append(PUNTAS.match(palabras[i + usa])[2])
            cierra_ya = bool(PUNTAS.match(palabras[i + usa])[3])
            usa += 1
            if cierra_ya:
                break
    despues = sig(usa) if not cierra_ya else ""
    femenino = not ingles and not moneda and not por_ciento and not escala and (
        (despues.endswith("as") and despues not in MASCULINOS) or despues in FEMENINOS
        or limpio.endswith("1") and not limpio.endswith("11") and (despues in FEMENINOS_DE_UNO or despues.endswith("a") and f"{despues}s" not in MASCULINOS))
    if medida and not ingles:
        femenino = medida[1] == "horas"
    if ingles and not moneda and not por_ciento and not escala and not medida and _de_anio(limpio):
        dicho = year(int(limpio))
    else:
        dicho = _rango(limpio, ingles, femenino) or _numero(limpio, ingles, femenino)
    if dicho is None:
        return 1, menos + _suelta(PUNTAS.match(palabras[i])[2].lstrip("-−"), ingles)
    if escala:
        # «1 millón» se dice «un millón»; «21 mil», «veintiún mil».
        dicho = f"{dicho if ingles else _apocopa(dicho)} {' '.join(escala)}"
    if por_ciento:
        dicho += " percent" if ingles else " por ciento"
    elif moneda:
        uno = limpio in ("1", "1.0") and not escala
        nombre = MONEDAS[moneda][(2 if ingles else 0) + (0 if uno else 1)]
        # «dos millones de dólares», pero «dos mil dólares».
        de = "de " if not ingles and escala and escala[-1].lower().startswith(("mill", "bill")) else ""
        if not ingles and not escala and re.search(r"(?:millón|millones|billón|billones)$", dicho):
            de = "de "
        dicho = f"{dicho if ingles else _apocopa(dicho)} {de}{nombre}"
    elif medida:
        dicho = f"{dicho if ingles or femenino else _apocopa(dicho)} {medida[0 if limpio == '1' else 1]}"
    elif not ingles and despues and despues not in FEMENINOS and not femenino and re.search(r"uno$", dicho) and re.match(r"[a-záéíóúñ]{3,}", despues):
        dicho = _apocopa(dicho)
    return usa, menos + dicho


# Lo que lleva letras y cifras y se lee igual siempre: «COVID-19», «3D», «5G», «A4», «MP3», «H2O».
CON_LETRAS = re.compile(r"[^\W\d_]{2,}-\d{1,3}|\d[DGK]|[A-Z]{1,3}\d{1,3}[A-Z]?")


def dudas(texto: str, ingles: bool = False) -> list[str]:
    """Las cifras que se podrían decir de más de una manera, cada una con lo que hay que escribir en su lugar."""
    palabras, fuera, i = texto.split(), [], 0
    while i < len(palabras):
        if not re.search(r"\d", palabras[i]):
            i += 1
            continue
        usa, _ = _una(palabras, i, ingles)
        cuerpo = PUNTAS.match(palabras[i])[2]
        solo = re.sub(r"^[-−]|[$€£%]", "", cuerpo)
        sigue = PUNTAS.match(palabras[i + usa]) if i + usa < len(palabras) and not PUNTAS.match(palabras[i + usa - 1])[3] else None
        como = ""
        if re.match(r"0\d", solo):
            como = "empieza por cero: escríbela en palabras"
        elif not ingles and re.search(r"(?<![\d.])[1-9]\d{0,2}(?:\.\d{3})+(?!\d)", solo):
            como = f"¿miles o decimales? Los miles van con coma ({solo.replace('.', ',')}) y los decimales, con una o dos cifras"
        elif sigue and re.fullmatch(r"\d{1,3}", cuerpo) and re.fullmatch(r"\d{3}", sigue[2]):
            como = f"los miles van con coma: {cuerpo},{sigue[2]}"
            usa += 1
        elif sigue and sigue[2].lower() in ("k", "x", "usd", "eur", "mdd", "mm", "b") + (("m",) if ingles else ()):
            como = f"escribe «{sigue[2]}» con su palabra, o la moneda con su signo ($, €, £)"
        elif i and _plana(palabras[i - 1]) in ("usd", "eur"):
            como = "escribe la moneda con su signo ($, €, £)"
        elif not ingles and sigue and re.fullmatch(r"[13]\.?º", solo):
            como = f"«{solo[0]}er» si va con su nombre («{'primer' if solo[0] == '1' else 'tercer'} día»), o en palabras"
        elif solo != cuerpo and _pegada(solo, ingles):
            como = "escríbela entera («$3 millones»)"
        elif not _se_lee(solo, ingles):
            como = "escríbela en palabras, como se dice"
        if como:
            fuera.append(f"«{' '.join(palabras[i:i + usa])}» se puede decir de varias maneras: {como}")
        i += usa
    return fuera


def _se_lee(solo: str, ingles: bool) -> bool:
    """Si la cifra tiene una sola lectura."""
    if pegada := _pegada(solo, ingles):
        solo = pegada[0]
    return bool(_numero(solo, ingles) or _rango(solo, ingles) or ordinal(solo, ingles) or CON_LETRAS.fullmatch(solo)
                or re.fullmatch(r"\d{1,2}:\d{2}", solo) or ingles and re.fullmatch(r"\d{3}0s", solo))


def fichas(texto: str, ingles: bool = False) -> list[tuple[str, str | None]]:
    """El texto en trozos: cada palabra con None, y cada cifra (con su unidad) con lo que dice la voz, sus signos incluidos."""
    palabras, fuera, i = texto.split(), [], 0
    while i < len(palabras):
        if not re.search(r"\d", palabras[i]):
            fuera.append((palabras[i], None))
            i += 1
            continue
        usa, dicho = _una(palabras, i, ingles)
        cola = PUNTAS.match(palabras[i + usa - 1])[3]
        fuera.append((" ".join(palabras[i:i + usa]), f"{PUNTAS.match(palabras[i])[1]}{dicho}{cola}"))
        i += usa
    return fuera


def hablar(texto: str, ingles: bool = False) -> str:
    """El texto como lo dice la voz: con sus cifras en palabras. Los saltos de línea se quedan donde estaban."""
    return "\n".join(" ".join(dicho or visto for visto, dicho in fichas(l, ingles)) for l in texto.split("\n"))
