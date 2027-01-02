"""numeros.py — las cifras de un texto, con dígitos («12,500», «3.4 millones», «83 %») o con palabras («ochenta y tres», «tres
punto cuatro millones», «twenty-one»), en español y en inglés.

    for n in numeros_de("casi 3.4 millones", "es-419"):  n["valor"], n["dicho"]…
    iguales(3412000, n)                                  si un dato es esa cifra, con el redondeo con que se dijo
    unidades("son 2 de cada cien".split())               sus palabras, con cada cifra junta y dicha siempre igual
    con_punto("mide 1,3 metros")                         sus decimales, como se ven en la pantalla: «1.3»

`hechos.revisar` no la usa: compara cómo está escrito un número contra su fuente, no cuánto vale. `hechos.revisar_datos`, sí.
"""
import re
import unicodedata

ES = {"cero": 0, "un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8,
      "nueve": 9, "diez": 10, "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15, "dieciseis": 16,
      "diecisiete": 17, "dieciocho": 18, "diecinueve": 19, "veinte": 20, "veintiun": 21, "veintiuno": 21, "veintiuna": 21,
      "veintidos": 22, "veintitres": 23, "veinticuatro": 24, "veinticinco": 25, "veintiseis": 26, "veintisiete": 27,
      "veintiocho": 28, "veintinueve": 29, "treinta": 30, "cuarenta": 40, "cincuenta": 50, "sesenta": 60, "setenta": 70,
      "ochenta": 80, "noventa": 90, "cien": 100, "ciento": 100, "doscientos": 200, "trescientos": 300, "cuatrocientos": 400,
      "quinientos": 500, "seiscientos": 600, "setecientos": 700, "ochocientos": 800, "novecientos": 900}
ES |= {k[:-2] + "as": v for k, v in ES.items() if k.endswith("cientos") or k == "quinientos"}
ES_POR = {"mil": 1000, "millon": 10**6, "millones": 10**6, "billon": 10**12, "billones": 10**12}
EN = {"zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
      "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16, "seventeen": 17,
      "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
      "eighty": 80, "ninety": 90}
EN_POR = {"hundred": 100, "thousand": 1000, "million": 10**6, "billion": 10**9, "trillion": 10**12}
MEDIDA = {"porciento", "%", "veces", "percent", "times", "puntos", "points"}
CERCA = {"casi", "cerca", "unos", "unas", "alrededor", "aproximadamente", "mas", "menos", "sobre", "apenas",
         "almost", "nearly", "about", "around", "roughly", "over", "under", "than", "some"}
TIEMPO = {"ano", "anos", "years", "year", "decadas", "decada", "decades", "decade", "siglos", "siglo", "century", "centuries"}
RESTO = r"|%|[^\W\d_]+(?:-[^\W\d_]+)*|\n|[.,;:!?]"
FICHA_EN = re.compile(r"[−-]?\$?\d+(?:,\d{3})*(?:\.\d+)?" + RESTO)
# En español la coma también separa decimales: «8,4» y «0,125». Con tres cifras detrás, y sin el cero, separa miles: «12,500».
FICHA_ES = re.compile(r"[−-]?\$?(?:0,\d+|\d+(?:,\d{3})*(?:\.\d+|,\d{1,2}(?!\d))?)" + RESTO)
COMA = re.compile(r"(?:(?<=^0)|(?<=^-0)),(?=\d+$)|,(?=\d{1,2}$)")


def llano(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def _fichas(texto: str, idioma: str) -> list[str]:
    fuera = []
    texto = re.sub(r"(?i)\bpor ciento\b", "porciento", re.sub(r"(?i)\bper cent\b", "percent", texto))
    for f in (FICHA_EN if idioma == "en" else FICHA_ES).findall(re.sub(r"(?<=\d)[  ](?=\d{3}\b)", "", texto)):
        # «twenty-one» son dos palabras de un mismo número; «2020-2024», dos años (los separa el patrón).
        fuera += f.split("-") if idioma == "en" and f[0].isalpha() else [f]
    return fuera


def numeros_de(texto: str, idioma: str = "es-419") -> list[dict]:
    """Las cifras de un texto, en orden: `valor`, `dec` (los decimales que se dijeron, en la escala de la que se habla),
    `por` (esa escala: mil, un millón), `dicho` (tal como está), `cerca` («casi 35») y `tiempo` («en 30 años»)."""
    uni, por = (EN, EN_POR) if idioma == "en" else (ES, ES_POR)
    fs = _fichas(texto, idioma)
    ll = [llano(f) for f in fs]
    fuera = []
    i = 0
    while i < len(fs):
        ini = i
        digitos = re.fullmatch(r"[−-]?\$?\d[\d,]*(?:\.\d+)?", fs[i])
        if digitos:
            crudo = fs[i].replace("$", "").replace("−", "-").rstrip(",")
            # El guion entre dos cifras es «de 10-20», no un negativo.
            if crudo.startswith("-") and i and fs[i - 1][-1].isdigit():
                crudo = crudo[1:]
            if idioma != "en":
                crudo = COMA.sub(".", crudo)
            valor = float(crudo.replace(",", ""))
            dec = len(crudo.split(".")[1]) if "." in crudo else 0
            i += 1
            escala = 1
            while i < len(fs) and ll[i] in por and por[ll[i]] >= 1000:
                escala *= por[ll[i]]
                i += 1
            palabras = False
        elif ll[i] in uni or (idioma != "en" and ll[i] == "mil"):
            total = parte = 0
            escala, dec, palabras, sueltas = 1, 0, True, 0
            while i < len(fs):
                w = ll[i]
                if w in uni and idioma == "en" and sueltas == 1 and 11 <= parte <= 20 and uni[w] >= 10 and not total:
                    # «nineteen ninety», «twenty twenty-four»: un año en dos mitades.
                    parte = parte * 100 + uni[w]
                    sueltas += 1
                elif w in uni:
                    # «dos tres» no es un número: cada decena pide unidades, y cada centena, lo que baje de ella.
                    if sueltas and not (parte % 100 == 0 and uni[w] < 100 or parte % 10 == 0 and uni[w] < 10 and parte % 100 >= 20):
                        break
                    parte += uni[w]
                    sueltas += 1
                elif w in por:
                    if por[w] == 100:
                        parte = max(1, parte) * 100
                    elif por[w] == 1000 and i + 1 < len(fs) and por.get(ll[i + 1], 0) == 10**6:
                        parte = max(1, parte) * 1000
                    else:
                        total += max(1, parte) * por[w] if parte or not total else 0
                        parte = 0
                        escala = por[w]
                    sueltas = 0
                elif w in ("y", "and") and i + 1 < len(fs) and ll[i + 1] in uni and (parte % 10 == 0 and parte or w == "and"):
                    pass
                else:
                    break
                i += 1
            valor = float(total + parte)
            if parte or not total:
                escala = 1
            # «tres punto cuatro», «three point four» y luego su escala: «tres punto cuatro millones».
            if i + 1 < len(fs) and ll[i] in ("punto", "coma", "point") and ll[i + 1] in uni:
                i += 1
                deci = ""
                while i < len(fs) and ll[i] in uni and len(deci) < 4:
                    deci += str(uni[ll[i]])
                    i += 1
                valor += float(f"0.{deci}")
                dec = len(deci)
                while i < len(fs) and ll[i] in por:
                    escala *= por[ll[i]]
                    i += 1
                valor *= escala
                valor /= escala
        else:
            i += 1
            continue
        if not palabras or dec:
            valor = round(valor * escala, 6)
        # «cuatro y medio», «four and a half»; su escala puede ir detrás: «cuatro y medio millones».
        for media in (["and", "a", "half"],) if idioma == "en" else (["y", "medio"], ["y", "media"]):
            if not dec and ll[i:i + len(media)] == media:
                i += len(media)
                if escala == 1 and i < len(fs) and por.get(ll[i], 0) >= 1000:
                    escala = por[ll[i]]
                    valor *= escala
                    i += 1
                valor, dec = valor + escala / 2, 1
        medida = i < len(ll) and ll[i] in MEDIDA
        antes = ll[max(0, ini - 2):ini]
        fuera.append({"valor": valor, "dec": dec, "por": escala, "dicho": " ".join(fs[ini:i]).replace("porciento", "por ciento"), "palabras": palabras,
                      "cerca": any(a in CERCA for a in antes), "medida": medida,
                      "tiempo": bool(ll[i:i + 1]) and ll[i] in TIEMPO})
    return fuera


def iguales(v: float, n: dict) -> bool:
    """Si el valor `v` es la cifra dicha: el mismo, redondeado a los decimales y la escala con que se dijo."""
    if abs(round(v / n["por"], n["dec"]) * n["por"] - n["valor"]) <= abs(n["valor"]) * 1e-9 + 1e-9:
        return True
    # «casi 35», «más de mil»: cerca de un dato, no cualquier cosa.
    return n["cerca"] and v != 0 and abs(v - n["valor"]) <= abs(v) * 0.03


# Hasta cuántas palabras lleva una cifra: «novecientos noventa y nueve mil novecientos noventa y nueve» son nueve.
LARGO = 12
SIGNOS = "¿¡«»“”‘’()[]\"'.,;:!?…–—*_"
# «25.000»: en español son decimales (aquí los miles van con coma), pero quien transcribe a veces los separa así.
MILES_CON_PUNTO = re.compile(r"\$?\d{1,3}(?:\.\d{3})+")


def _sola(palabras: list[str], idioma: str) -> dict | None:
    """La cifra que dicen esas palabras entre todas, sin que sobre ninguna, o None."""
    texto = " ".join(palabras)
    hay = numeros_de(texto, idioma)
    junta = lambda t: re.sub(r"[^a-z0-9]", "", llano(t))
    return hay[0] if len(hay) == 1 and junta(hay[0]["dicho"]) == junta(texto) else None


def unidades(palabras: list[str], idioma: str = "es-419", miles: set[float] = frozenset()) -> list[tuple[int, int, tuple | str]]:
    """Las palabras en unidades que se pueden comparar: (desde, hasta, qué). Una cifra es una sola, diga «74», «setenta y
    cuatro» o «74 %»: («#», su valor, si es «%» o «$»). Lo demás es la palabra, sin acentos ni signos; un signo suelto, «».
    `miles`: las cifras con que se van a comparar; si entre ellas está 25000, «25.000» es esa."""
    uni, por = (EN, EN_POR) if idioma == "en" else (ES, ES_POR)
    dolares, *por_ciento = ("dollars", "percent", "per cent") if idioma == "en" else ("dolares", "porciento", "por ciento")
    limpias = [p.strip(SIGNOS) for p in palabras]
    if idioma != "en":
        entera = lambda p: p.replace(".", "") if MILES_CON_PUNTO.fullmatch(p) and (p.count(".") > 1 or float(re.sub(r"[.$]", "", p)) in miles) else p
        limpias = [entera(p) for p in limpias]
    llanas = [llano(p) for p in limpias]
    fuera, i = [], 0
    while i < len(palabras):
        hasta, n = i, None
        empieza = llanas[i].split("-")[0].split(" ")[0]
        if limpias[i][:1].isdigit() or limpias[i][:1] in ("$", "-", "−") or empieza in uni or empieza in por:
            # Un signo entre dos palabras las separa: «en 1915, 22 hombres».
            tope = i + 1
            while tope < min(len(palabras), i + LARGO) and limpias[tope - 1] and not palabras[tope - 1].endswith(tuple(SIGNOS)):
                tope += 1
            for hasta in range(tope, i, -1):
                junto = [*limpias[i:hasta - 1], limpias[hasta - 1].rstrip("%")]
                if junto[-1] and (n := _sola(junto, idioma)):
                    break
        if not n:
            fuera.append((i, i + 1, re.sub(r"[^a-z0-9%$]", "", llanas[i])))
            i += 1
            continue
        que = "%" if limpias[hasta - 1].endswith("%") else "$" if "$" in n["dicho"] else ""
        if not que and not palabras[hasta - 1].endswith(tuple(SIGNOS)):
            for cola, signo in ((["%"], "%"), *((x.split(), "%") for x in por_ciento), ([dolares], "$"), (["de", dolares], "$")):
                if llanas[hasta:hasta + len(cola)] == cola:
                    hasta, que = hasta + len(cola), signo
                    break
        fuera.append((i, hasta, ("#", n["valor"], que)))
        i = hasta
    return fuera


def con_punto(x, idioma: str | None = None):
    """Los decimales de un texto en español, con punto («1,3» → «1.3»), que es como se escriben las cifras en la pantalla
    (12,500.5). Entra también en lo que trae un JSON, que dice su `idioma`. Lo que no es un decimal se queda como está: los miles («12,500»), una
    fecha («3.4.2026»), un modelo («X-2,5»), una ruta."""
    if isinstance(x, dict):
        idioma = idioma or x.get("idioma")
        return {k: con_punto(v, idioma) for k, v in x.items()}
    if isinstance(x, list):
        return [con_punto(v, idioma) for v in x]
    if not isinstance(x, str) or idioma == "en" or "/" in x:
        return x
    return re.sub(r"(?<![\w.,-])(\$?\d+),(\d{1,2})(?!\w|[.,]\w)", r"\1.\2", x)
