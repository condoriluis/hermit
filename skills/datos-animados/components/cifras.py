"""cifras.py — que cada cifra del guion y de la pantalla esté en los datos.

`numeros_de` encuentra las cifras de un texto, con dígitos («12,500», «3.4 millones», «83 %») o con palabras («ochenta y
tres», «tres punto cuatro millones», «twenty-one»). `errores_de` las busca en las tablas: tiene que ser un valor (con el
redondeo que se escribió), un periodo, el total o cuántas filas hay. Una cifra que sale de hacer cuentas (una
diferencia, cuántas veces más) se declara en `cuentas` de momentos.json con su operación, y aquí se hace la cuenta:

    "cuentas": [{"cifra": 3.5, "cuenta": "agua.mx.2020 / agua.mx.1990"}]

Los números sueltos de hasta diez dichos con palabras («dos países», «los tres primeros») no son datos y no se miran,
salvo que lleven su medida detrás («cinco por ciento», «tres veces»).
"""
import ast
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
FICHA = re.compile(r"[−-]?\$?\d+(?:,\d{3})*(?:\.\d+)?|%|[^\W\d_]+(?:-[^\W\d_]+)*|\n|[.,;:!?]")


def _llano(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")


def _fichas(texto: str, idioma: str) -> list[str]:
    fuera = []
    texto = re.sub(r"(?i)\bpor ciento\b", "porciento", re.sub(r"(?i)\bper cent\b", "percent", texto))
    for f in FICHA.findall(re.sub(r"(?<=\d)[  ](?=\d{3}\b)", "", texto)):
        # «twenty-one» son dos palabras de un mismo número; «2020-2024», dos años (los separa el patrón).
        fuera += f.split("-") if idioma == "en" and f[0].isalpha() else [f]
    return fuera


def numeros_de(texto: str, idioma: str = "es-419") -> list[dict]:
    """Las cifras de un texto, en orden: `valor`, `dec` (los decimales que se dijeron, en la escala de la que se habla),
    `por` (esa escala: mil, un millón), `dicho` (tal como está), `cerca` («casi 35») y `tiempo` («en 30 años»)."""
    uni, por = (EN, EN_POR) if idioma == "en" else (ES, ES_POR)
    fs = _fichas(texto, idioma)
    ll = [_llano(f) for f in fs]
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
        medida = i < len(ll) and ll[i] in MEDIDA
        antes = ll[max(0, ini - 2):ini]
        fuera.append({"valor": valor, "dec": dec, "por": escala, "dicho": " ".join(fs[ini:i]).replace("porciento", "por ciento"), "palabras": palabras,
                      "cerca": any(a in CERCA for a in antes), "medida": medida,
                      "tiempo": bool(ll[i:i + 1]) and ll[i] in TIEMPO})
    return fuera


def _iguales(v: float, n: dict) -> bool:
    """Si el valor `v` es la cifra dicha: el mismo, redondeado a los decimales y la escala con que se dijo."""
    if abs(round(v / n["por"], n["dec"]) * n["por"] - n["valor"]) <= abs(n["valor"]) * 1e-9 + 1e-9:
        return True
    # «casi 35», «más de mil»: cerca de un dato, no cualquier cosa.
    return n["cerca"] and v != 0 and abs(v - n["valor"]) <= abs(v) * 0.03


def escala_de(unidad: str) -> int:
    """Lo que vale uno en la unidad de una tabla: «millones de personas» es un millón."""
    u = _llano(unidad)
    if "miles de millones" in u or "billions" in u:
        return 10**9
    if "millones" in u or "millions" in u:
        return 10**6
    return 1000 if re.search(r"\bmiles\b|\bthousands\b", u) else 1


def valor_de(ref: str, tablas: dict) -> float:
    """El dato de `tabla.fila.periodo` (sin periodo, el último), `tabla.total` o `tabla.filas`. ValueError si no está."""
    t, *resto = ref.split(".")
    if t not in tablas or not resto:
        raise ValueError(f"«{ref}» no es un dato: va como tabla.fila.periodo")
    tabla = tablas[t]
    if resto == ["filas"]:
        return len(tabla["filas"])
    if resto == ["total"]:
        ultimos = [f["valores"][-1] for f in tabla["filas"]]
        return tabla["total"] if tabla["total"] is not None else sum(v for v in ultimos if v is not None)
    f = next((f for f in tabla["filas"] if f["id"] == resto[0]), None)
    if f is None:
        raise ValueError(f"la tabla «{t}» no tiene la fila «{resto[0]}»")
    periodos = [re.sub(r"\W", "_", p) for p in tabla["periodos"]]
    if len(resto) > 1 and resto[1] not in periodos:
        raise ValueError(f"la tabla «{t}» no tiene el periodo «{resto[1]}»")
    v = f["valores"][periodos.index(resto[1]) if len(resto) > 1 else -1]
    if v is None:
        raise ValueError(f"«{ref}» no tiene dato")
    return v


def calcula(cuenta: str, tablas: dict) -> float:
    """El resultado de una cuenta con datos: + - * / y paréntesis, con referencias `tabla.fila.periodo`. ValueError si no."""
    nombres: dict[str, float] = {}

    def pon(m):
        n = f"d{len(nombres)}"
        nombres[n] = float(valor_de(m.group(0), tablas))
        return n

    def va(n):
        if isinstance(n, ast.Expression):
            return va(n.body)
        if isinstance(n, ast.BinOp):
            a, b = va(n.left), va(n.right)
            if isinstance(n.op, ast.Add):
                return a + b
            if isinstance(n.op, ast.Sub):
                return a - b
            if isinstance(n.op, ast.Mult):
                return a * b
            if isinstance(n.op, ast.Div) and b:
                return a / b
        elif isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.USub):
            return -va(n.operand)
        elif isinstance(n, ast.Name) and n.id in nombres:
            return nombres[n.id]
        elif isinstance(n, ast.Constant) and isinstance(n.value, (int, float)) and not isinstance(n.value, bool):
            return float(n.value)
        raise ValueError(f"no sé hacer la cuenta «{cuenta}»: solo + - * / y datos como tabla.fila.periodo")

    try:
        return va(ast.parse(re.sub(r"[A-Za-z]\w*(?:\.\w+)+", pon, cuenta), mode="eval"))
    except SyntaxError:
        raise ValueError(f"no sé leer la cuenta «{cuenta}»") from None


def errores_de(textos: list[tuple[str, str]], tablas: dict, cuentas: list, idioma: str = "es-419") -> list[str]:
    """Las cifras de cada texto (`(dónde, texto)`) que no salen de los datos ni de una cuenta declarada."""
    errores: list[str] = []
    valores: list[float] = []
    fechas: set[float] = set()
    for t in tablas.values():
        k = escala_de(t["unidad"])
        vs = [v for f in t["filas"] for v in f["valores"] if v is not None] + ([t["total"]] if t["total"] is not None else [])
        # Un negativo se dice «cayó tres por ciento»: vale también sin su signo.
        valores += [w for v in vs for w in {v, v * k, abs(v), abs(v) * k}]
        fechas |= {float(x) for p in [*t["periodos"], t["fecha"]] for x in re.findall(r"\d+", p)}
        for i, a in enumerate(t["periodos"]):
            if re.fullmatch(r"\d{4}", a):
                valores_tiempo = {abs(int(b) - int(a)) for b in t["periodos"][i:] if re.fullmatch(r"\d{4}", b)}
                fechas |= {-float(d) for d in valores_tiempo if d}
    filas = {float(len(t["filas"])) for t in tablas.values()}
    for c in cuentas if isinstance(cuentas, list) else []:
        if not isinstance(c, dict) or not isinstance(c.get("cifra"), (int, float)) or not str(c.get("cuenta") or "").strip():
            errores.append('cuentas: cada una lleva `cifra` (el número que se dice) y `cuenta` (de qué datos sale: "agua.mx.2020 / agua.mx.1990")')
            continue
        try:
            v = calcula(str(c["cuenta"]), tablas)
        except ValueError as e:
            errores.append(f"cuentas, {c['cifra']}: {e}")
            continue
        dec = len(repr(c["cifra"]).split(".")[1]) if isinstance(c["cifra"], float) and not c["cifra"].is_integer() else 0
        if abs(round(v, dec) - c["cifra"]) > abs(v) * 0.03 + 1e-9:
            errores.append(f"cuentas, {c['cifra']}: la cuenta «{c['cuenta']}» da {v:.6g}")
            continue
        valores += [v, float(c["cifra"]), abs(v)]
    for donde, texto in textos:
        for n in numeros_de(texto, idioma):
            if n["palabras"] and n["valor"] <= 10 and not n["dec"] and not n["medida"]:
                continue
            if n["valor"] in fechas or n["valor"] in filas or (n["tiempo"] and (-n["valor"] in fechas or -n["valor"] * 10 in fechas or -n["valor"] * 100 in fechas)):
                continue
            if any(_iguales(v, n) for v in valores):
                continue
            cerca = min(valores, key=lambda v: abs(v - n["valor"]), default=None)
            pista = f" (el más cercano es {cerca:,.10g})" if cerca is not None else ""
            errores.append(f"{donde}: «{n['dicho']}» no está en los datos{pista}. Corrígela, o declara de dónde sale en `cuentas`")
    return errores
