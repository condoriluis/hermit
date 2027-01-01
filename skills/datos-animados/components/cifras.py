"""cifras.py — que cada cifra del guion y de la pantalla esté en los datos.

`numeros_de` (`numeros.py` de video-base) encuentra las cifras de un texto, con dígitos o con palabras. `errores_de` las busca
en las tablas: tiene que ser un valor (con el redondeo que se escribió), un periodo, el total o cuántas filas hay. Una cifra que sale de hacer cuentas (una
diferencia, cuántas veces más) se declara en `cuentas` de momentos.json con su operación, y aquí se hace la cuenta:

    "cuentas": [{"cifra": 3.5, "cuenta": "agua.mx.2020 / agua.mx.1990"}]

Los números sueltos de hasta diez dichos con palabras («dos países», «los tres primeros») no son datos y no se miran,
salvo que lleven su medida detrás («cinco por ciento», «tres veces»).
"""
import ast
import re
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
from numeros import iguales, llano, numeros_de  # noqa: E402


def escala_de(unidad: str) -> int:
    """Lo que vale uno en la unidad de una tabla: «millones de personas» es un millón."""
    u = llano(unidad)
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


def errores_de(textos: list[tuple[str, str]], tablas: dict, cuentas: list, idioma: str = "es-419",
               contadas: set[float] | frozenset[float] = frozenset()) -> list[str]:
    """Las cifras de cada texto (`(dónde, texto)`) que no salen de los datos ni de una cuenta declarada. `contadas`: las cosas
    que se ven en la escena, que ya se comprobaron al contarlas."""
    errores: list[str] = []
    valores: list[float] = [float(n) for n in contadas]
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
            if any(iguales(v, n) for v in valores):
                continue
            cerca = min(valores, key=lambda v: abs(v - n["valor"]), default=None)
            pista = f" (el más cercano es {cerca:,.10g})" if cerca is not None else ""
            errores.append(f"{donde}: «{n['dicho']}» no está en los datos{pista}. Corrígela, o declara de dónde sale en `cuentas`")
    return errores
