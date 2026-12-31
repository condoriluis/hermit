"""
Las cifras escritas con dígitos, dichas con letra en español: «2025» → «dos mil veinticinco», «214.000» → «doscientos
catorce mil», «1,5» → «uno coma cinco», «15%» → «quince por ciento», «$15» → «quince dólares».

Parakeet escribe las cifras con dígitos y el alineador no las sabe situar (corre a sus vecinas): `parakeet.py` las pasa
a letra cuando le piden `cifras_en_letra`, como hace Whisper. Un punto o una coma seguidos de tres dígitos separan miles
(«214.000», «1,500»); con otra cantidad, son decimales («99.2», «1,5»).

En inglés (`in_words`) las dice como `hablado.py` del explicativo, que es con quien se comparan: «1984» → «nineteen
eighty-four», «$12,500» → «twelve thousand five hundred dollars», «21st» → «twenty-first». Ahí la coma separa miles y el
punto, decimales.
"""

import re

UNIDADES = (
    "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete "
    "dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete "
    "veintiocho veintinueve"
).split()
DECENAS = {3: "treinta", 4: "cuarenta", 5: "cincuenta", 6: "sesenta", 7: "setenta", 8: "ochenta", 9: "noventa"}
CENTENAS = {1: "ciento", 2: "doscientos", 3: "trescientos", 4: "cuatrocientos", 5: "quinientos", 6: "seiscientos",
            7: "setecientos", 8: "ochocientos", 9: "novecientos"}
MONEDAS = {"$": ("dólar", "dólares"), "€": ("euro", "euros"), "£": ("libra", "libras")}

CIFRA = re.compile(
    r"(?P<moneda>[$€£])?(?P<entero>\d{1,3}(?:[.,]\d{3})+(?!\d)|\d+)(?:(?P<sep>[.,])(?P<frac>\d+))?(?P<pct>%)?"
)


def _menor_de_mil(n: int) -> str:
    if n < 30:
        return UNIDADES[n]
    if n < 100:
        d, u = divmod(n, 10)
        return DECENAS[d] + (f" y {UNIDADES[u]}" if u else "")
    if n == 100:
        return "cien"
    c, r = divmod(n, 100)
    return CENTENAS[c] + (f" {_menor_de_mil(r)}" if r else "")


def _apocope(t: str) -> str:
    """Delante de «mil» o «millones», «uno» pierde la o: «veintiún mil», «treinta y un millones»."""
    if t.endswith("veintiuno"):
        return t[:-len("veintiuno")] + "veintiún"
    return t[:-3] + "un" if t.endswith("uno") else t


def entero(n: int) -> str:
    if n < 1000:
        return _menor_de_mil(n)
    if n < 10**6:
        m, r = divmod(n, 1000)
        cabeza = "mil" if m == 1 else f"{_apocope(_menor_de_mil(m))} mil"
        return cabeza + (f" {_menor_de_mil(r)}" if r else "")
    if n < 10**12:
        m, r = divmod(n, 10**6)
        cabeza = "un millón" if m == 1 else f"{_apocope(entero(m))} millones"
        return cabeza + (f" {entero(r)}" if r else "")
    return " ".join(UNIDADES[int(d)] for d in str(n))


def _cifra(m: re.Match) -> str:
    digitos = re.sub(r"[.,]", "", m["entero"])
    # Un cero delante («007») se dice dígito a dígito.
    dichas = [entero(int(digitos))] if not (len(digitos) > 1 and digitos[0] == "0") else [UNIDADES[int(d)] for d in digitos]
    if m["frac"]:
        frac = m["frac"]
        dichas.append("punto" if m["sep"] == "." else "coma")
        dichas += [UNIDADES[int(d)] for d in frac] if frac[0] == "0" or len(frac) > 2 else [entero(int(frac))]
    if m["pct"]:
        dichas.append("por ciento")
    if m["moneda"]:
        una, varias = MONEDAS[m["moneda"]]
        if not m["frac"]:
            dichas[0] = _apocope(dichas[0])  # «un dólar», «veintiún dólares»
        dichas.append(una if digitos.lstrip("0") == "1" and not m["frac"] else varias)
    return " ".join(dichas)


def en_letra(texto: str) -> str:
    """El texto con cada cifra dicha con letra; lo demás, igual. Un «%» suelto es «por ciento»."""
    texto = CIFRA.sub(_cifra, texto)
    return re.sub(r"(?<!\w)%", "por ciento", texto)


UNITS = (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen "
    "eighteen nineteen"
).split()
TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ")
ORDINALS = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth",
            "twelve": "twelfth"}
CURRENCIES = {"$": ("dollar", "dollars"), "€": ("euro", "euros"), "£": ("pound", "pounds")}
# Lo que sigue a una cifra y va antes de su moneda: «$1.5 million» es «one point five million dollars».
SCALES = ("hundred", "thousand", "million", "billion", "trillion")

FIGURE = re.compile(
    r"(?P<currency>[$€£])?(?:(?P<hour>\d{1,2}):(?P<minute>\d{2})(?!\d)"
    r"|(?P<whole>\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.(?P<fraction>\d+))?)(?P<end>%|(?:st|nd|rd|th|s)\b)?"
)


def integer(n: int) -> str:
    if n < 20:
        return UNITS[n]
    if n < 100:
        tens, unit = divmod(n, 10)
        return TENS[tens] + (f"-{UNITS[unit]}" if unit else "")
    for value, name in ((10**12, "trillion"), (10**9, "billion"), (10**6, "million"), (1000, "thousand"), (100, "hundred")):
        if n >= value:
            head, rest = divmod(n, value)
            return f"{integer(head)} {name}" + (f" {integer(rest)}" if rest else "")
    raise ValueError(n)


def year(n: int) -> str:
    """«nineteen eighty-four», «nineteen oh five», «two thousand five», «twenty twenty-six»."""
    century, rest = divmod(n, 100)
    if century in (10, 20) and rest < 10:
        return integer(n)
    return f"{integer(century)} " + ("hundred" if not rest else f"oh {integer(rest)}" if rest < 10 else integer(rest))


def _last(said: str, change) -> str:
    """Lo dicho con su última palabra cambiada: «twenty-one» → «twenty-first»."""
    before, last = re.fullmatch(r"(.*?)([a-z]+)", said).groups()
    return before + change(last)


def _ordinal(word: str) -> str:
    return ORDINALS.get(word) or (f"{word[:-1]}ieth" if word.endswith("y") else f"{word}th")


def _plural(word: str) -> str:
    return f"{word[:-1]}ies" if word.endswith("y") else f"{word}es" if word.endswith("x") else f"{word}s"


def _figure(m: re.Match) -> str:
    if m["hour"]:
        minute = int(m["minute"])
        return integer(int(m["hour"])) + (f" {'oh ' if minute < 10 else ''}{integer(minute)}" if minute else "") + (m["end"] or "")
    digits, end = m["whole"].replace(",", ""), m["end"]
    n = int(digits)
    if len(digits) > 1 and digits[0] == "0" or n >= 10**15:
        said = " ".join(UNITS[int(d)] for d in digits)
    elif not m["currency"] and not m["fraction"] and end != "%" and re.fullmatch(r"1[1-9]\d\d|20\d\d", m["whole"]):
        said = year(n)
    else:
        said = integer(n)
    if m["fraction"]:
        said += " point " + " ".join(UNITS[int(d)] for d in m["fraction"])
    if end == "%":
        said += " percent"
    elif end:
        said = _last(said, _plural if end == "s" else _ordinal)
    if m["currency"]:
        said += " " + CURRENCIES[m["currency"]][0 if digits == "1" and not m["fraction"] else 1]
    return said


def in_words(text: str) -> str:
    """El texto en inglés con cada cifra dicha con letra; lo demás, igual."""
    text = re.sub(rf"([$€£])(\d[\d,.]*) ({'|'.join(SCALES)})\b", lambda m: f"{FIGURE.sub(_figure, m[2])} {m[3]} {CURRENCIES[m[1]][1]}", text)
    return re.sub(r"(?<!\w)%", "percent", FIGURE.sub(_figure, text))
