"""escenario.py — el aspecto `mundo`: los datos contados con cosas en un lugar en 3D (`plantilla/src/mundo/`).

Aquí se comprueba lo que pide cada momento y se cuenta cuántas cosas son; el director escribe con ello `mundo` en
edicion.json y la plantilla pone exactamente esas. Una cifra que no cabe cosa por cosa lleva su escala (`cada`), que se lee
en pantalla; si no sale justa, la escala dice «≈» y lo que falta o sobra nunca pasa de `HOLGURA`.
"""
import math
import random
import re
import sys
import zlib
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
import letras  # noqa: E402
import tablas as T  # noqa: E402
from numeros import llano  # noqa: E402

LUGARES = ("puerto", "ciudad", "campo")
HORAS = {"dia": 0, "tarde": 1, "ocaso": 2, "noche": 3}
# El color de la cifra y de la palabra que se dice. Se lee sobre cualquier lugar a cualquier hora.
COLORES = {"amarillo": "#ffc21f", "coral": "#ff6a45", "celeste": "#5fd0ff", "lima": "#c3e83a"}
# Donde un color se confunde con el fondo.
CONFUNDE = {"puerto": {"celeste"}, "campo": {"lima"}, "ciudad": set()}
TIERRA = ("ciudad", "campo")
# Cada cosa: en español, en inglés, dónde va y cuántas caben sin que dejen de distinguirse.
OBJETOS = {
    "persona": ("persona", "person", LUGARES, 500), "auto": ("auto", "car", TIERRA, 300),
    "bus": ("bus", "bus", TIERRA, 120), "camion": ("camión", "truck", TIERRA, 120),
    "lancha": ("lancha", "boat", ("puerto",), 150), "ferry": ("ferry", "ferry", ("puerto",), 12),
    "casa": ("casa", "house", TIERRA, 150), "edificio": ("edificio", "building", ("ciudad",), 40),
    "arbol": ("árbol", "tree", TIERRA, 400), "moneda": ("moneda", "coin", TIERRA, 1000),
    "billete": ("billete", "bill", TIERRA, 1000), "telefono": ("teléfono", "phone", TIERRA, 300),
    "foco": ("foco", "light bulb", TIERRA, 300), "refrigerador": ("refrigerador", "fridge", TIERRA, 300),
    "antena": ("antena", "antenna", TIERRA, 60), "molino": ("molino", "wind turbine", ("campo",), 60),
}
# Las escenas armadas: cada una explica sus filas con un objeto en proporción desde cero (`plantilla/src/mundo/puestas.ts`).
PUESTAS = {  # forma: (las filas que lleva, de cuántas a cuántas; lo que puede ser su `objeto`)
    "desfile": ((2, 8), ("tanque", "foco")), "causa": ((1, 3), ("foco", "casa")), "mesa": ((2, 3), ("monedas", "luz")),
    "interior": ((2, 4), ()), "relieve": ((2, 12), ()),
}
ORIGENES = ("termica", "rio", "viento", "sol")
CUARTOS = ("sala", "cocina", "recamara", "lavado")
GESTOS = ("senala", "sorpresa", "abanica", "piensa", "celebra", "preocupa")
FORMAS = ("paisaje", "multitud", "grupos", "escala", *PUESTAS)
CAMPOS = {
    "paisaje": set(),
    "multitud": {"tabla", "fila", "periodo", "objeto", "cada", "por", "de", "con", "letrero"},
    "grupos": {"tabla", "filas", "periodo", "objeto", "cada", "de", "enfoca"},
    "escala": {"tabla", "filas", "periodo", "objeto", "cada"},
    "desfile": {"tabla", "filas", "periodo", "objeto", "enfoca"},
    "causa": {"tabla", "filas", "periodo", "objeto", "origenes", "enfoca"},
    "mesa": {"tabla", "filas", "periodo", "objeto", "enfoca"},
    "interior": {"tabla", "filas", "periodo", "cuartos", "vista", "enfoca"},
    "relieve": {"tabla", "filas", "periodo", "enfoca"},
}
# Lo que dibuja el lugar por sí mismo: las demás formas van sobre él, quieto y oscuro.
EN_ESCENA = {*FORMAS, "cifra"}
# Lo que sostiene una cifra sola y lo que pasa a su alrededor. En el puerto flota en la bahía.
CON = {"ciudad": ("gasolinera", "estacion", "mercado", "dinero", "hogar"), "campo": ("cosecha", "hogar", "mercado", "dinero", "gasolinera"), "puerto": ()}
# Hasta esta gente se ve de cuerpo entero, con la cifra detrás.
FOTO = 12
HOLGURA = 0.025
CIFRA_MAX = 12
POR_LANCHA = 5
TEXTOS = {
    "es-419": {"cada": "Cada {o} {s} {v}", "de": "{n} de {de}", "de_cada": "{n} de cada {de}", "corros": "En grupos de {n}",
               "lleva": "{n} personas en cada lancha", "tanque": "Tanque lleno = {v}", "foco": "Foco lleno = {v}",
               "monedas": "Frasco lleno = {v}", "luz": "Frasco lleno = {v}", "causa": "Cable más grueso, más aporta",
               "interior": "Más claro, más gasta", "relieve": "Más alto = cifra mayor"},
    "en": {"cada": "Each {o} {s} {v}", "de": "{n} in {de}", "de_cada": "{n} in every {de}", "corros": "In groups of {n}",
           "lleva": "{n} people in each boat", "tanque": "Full tank = {v}", "foco": "Full bulb = {v}",
           "monedas": "Full jar = {v}", "luz": "Full jar = {v}", "causa": "Thicker cable, bigger share",
           "interior": "Brighter means more", "relieve": "Taller = higher figure"},
}


def errores_doc(doc: dict) -> list[str]:
    """Lo del video entero: el lugar, la hora y el color; y que no se pidan en otro aspecto."""
    if doc.get("aspecto") != "mundo":
        return [f"`{c}` es del aspecto mundo" for c in ("lugar", "hora", "color") if c in doc]
    fuera = []
    if doc.get("lugar") not in LUGARES:
        fuera.append(f"el aspecto mundo pasa en un `lugar`: {', '.join(LUGARES)}")
    h = doc.get("hora", "dia")
    if not (isinstance(h, str) and h in HORAS) and not (isinstance(h, list) and len(h) == 2 and all(isinstance(x, str) and x in HORAS for x in h)):
        fuera.append(f"`hora` es {', '.join(HORAS)}, o dos para que avance en el video ([\"tarde\", \"noche\"])")
    c = doc.get("color")
    if c is not None and (not isinstance(c, str) or c not in COLORES):
        fuera.append(f"`color`, el de la cifra, es {', '.join(COLORES)}")
    elif c is not None and c in CONFUNDE.get(str(doc.get("lugar")), ()):
        fuera.append(f"`color` {c} se confunde con el fondo de {doc['lugar']}: elige otro")
    return fuera


def _justa(ideal: float, n: int) -> bool:
    return abs(ideal - n) < 1e-6


def _numero(v, minimo: int = 1) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and v >= minimo


def _propone(vs: list[float], tope: int) -> float | None:
    """La escala redonda que mejor cuenta esos valores: con unas cien cosas, y si no, con las que quepan."""
    mayor = max(vs, default=0)
    if mayor <= 0:
        return None
    e = math.floor(math.log10(mayor / tope))
    cadas = [float(f"{k}e{x}") for x in range(e, e + 6) for k in (1, 2, 5)]
    bien = [c for c in cadas if sum(round(v / c) for v in vs) <= tope
            and all(round(v / c) >= 1 and abs(round(v / c) * c - v) <= HOLGURA * v for v in vs)]
    return next((c for c in bien if sum(round(v / c) for v in vs) <= 150), bien[0] if bien else None)


def _n(v: float) -> str:
    return f"{v:,.10g}"


def _cuenta(vs: list[float], cada: float, tope: int, que: str, mal) -> tuple[list[int], bool] | None:
    """Cuántas cosas son esos valores a esa escala, y si sale justa. Lo que no cuadra se dice con la escala que sí."""
    ns = [round(v / cada) for v in vs]
    pista = _propone(vs, tope)
    di = f": pon `\"cada\": {pista:.10g}`" if pista else ": con estos valores no hay escala que los cuente; usa `cifra` o una gráfica"
    if sum(ns) > tope:
        mal(f"serían {_n(sum(ns))} {que} y caben hasta {tope}{di}, y en pantalla se lee la escala")
        return None
    for v, n in zip(vs, ns):
        if n < 1:
            mal(f"{_n(v)} no llega a una cosa con `cada` {_n(cada)}{di}")
            return None
        if abs(n * cada - v) > HOLGURA * v:
            mal(f"{_n(v)} no se puede contar con cosas enteras de {_n(cada)}{di}")
            return None
    return ns, all(_justa(v / cada, n) for v, n in zip(vs, ns))


def _objeto(o, lugar: str, mal, campo: str = "`objeto`") -> str | None:
    if o not in OBJETOS:
        mal(f"{campo} dice con qué se cuenta: {', '.join(OBJETOS)}")
        return None
    donde = OBJETOS[o][2]
    if lugar in LUGARES and lugar not in donde:
        mal(f"{campo} {o} no va en {lugar}: va en {' o '.join(donde)}. Ahí van {', '.join(k for k, q in OBJETOS.items() if lugar in q[2])}")
        return None
    return o


def con_de(mo: dict, g: dict, lugar: str, mal) -> str | None:
    """Lo que rodea la cifra de un momento: lo que pide `con` o, si no lo dice, lo que va con su tabla."""
    caben = CON.get(lugar, ())
    pide = mo.get("con")
    if pide is not None:
        if g["forma"] != "cifra":
            mal("`con`, lo que rodea la cifra, va en `cifra`")
        elif pide not in caben:
            mal(f"`con` es {', '.join(caben)}" if caben else "en el puerto la cifra flota en la bahía: no lleva `con`")
        return pide if pide in caben else None
    if not caben:
        return None
    if g["forma"] == "multitud":
        b = g["bloques"][0]
        return ("parada" if lugar == "ciudad" else "cosecha") if b["objeto"] == "persona" and not b.get("por") and (b.get("de") or b["n"]) <= FOTO else None
    if lugar == "campo":
        return "cosecha"
    t = g["tabla"]
    dice = llano(f"{t['titulo']} {t['unidad']} {mo.get('titulo') or ''}")
    for con, suyas in (("gasolinera", ("gasolina", "combustible", "diesel", "litro", "gasoline", "fuel")), ("mercado", ("canasta", "comida", "mercado", "alimento", "despensa", "food", "grocer")),
                       ("hogar", ("alquiler", "renta", "vivienda", "casa", "hogar", "rent", "house", "home"))):
        if any(re.search(rf"\b{x}", dice) for x in suyas):
            return con
    return "dinero" if t["antes"] or any(x in dice for x in ("peso", "dolar", "sol ", "soles", "euro", "dollar", "real", "quetzal", "boliviano")) else "estacion"


# Lo más ancho que puede ser un renglón de una puesta por cada metro de alto de su letra (`letrasDe` de puestas.ts).
ANCHO_NOMBRE = {"desfile": 6.6, "causa": 8.8, "mesa": 5.5, "interior": 11, "relieve": 9.7}


def tope_de(g: dict) -> float:
    """Con cuánto se llena un tanque o un frasco: con 100 si son porcentajes y, si no, con el total o la fila mayor."""
    t = g["tabla"]
    if "%" in t["unidad"] + t["despues"]:
        return 100.0
    return t["total"] or max(f["valores"][g["p"]] for f in g["filas"])


def _puesta(mo: dict, forma: str, tablas: dict, lugar: str, periodo, paises: dict, mal) -> dict | None:
    """Una escena armada: sus filas, cada una con su parte del tope, y lo que es cada cosa."""
    if lugar == "puerto":
        mal(f"`{forma}` va en la ciudad o en el campo")
        return None
    t = tablas.get(str(mo.get("tabla") or ""))
    if not t:
        mal(f"no hay tabla «{mo['tabla']}» en datos.json" if mo.get("tabla") else "falta `tabla`, la de datos.json que se cuenta")
        return None
    (menos, mas), objetos = PUESTAS[forma]
    ids = [str(x) for x in mo.get("filas") or [f["id"] for f in t["filas"]]]
    filas = [T.fila(t, x) for x in ids]
    if None in filas:
        mal(f"la tabla «{t['id']}» no tiene la fila «{ids[filas.index(None)]}»")
        return None
    if not menos <= len(ids) <= mas or len(set(ids)) != len(ids):
        mal(f"`{forma}` lleva de {menos} a {mas} `filas` distintas y hay {len(ids)}")
        return None
    g = {"forma": forma, "tabla": t, "p": periodo(mo, t), "filas": filas, "bloques": []}
    vs = [f["valores"][g["p"]] for f in filas]
    if any(v is None or v < 0 for v in vs) or max(vs) <= 0:
        mal("cada fila lleva un dato de cero o más en ese periodo")
        return None
    tope = tope_de(g)
    if max(vs) > tope * 1.0001:
        mal(f"{_n(max(vs))} pasa del total ({_n(tope)}): no cabe en lo que se llena")
        return None
    o = mo.get("objeto", objetos[0] if objetos else None)
    if objetos and o not in objetos:
        mal(f"en {forma}, `objeto` es {' o '.join(objetos)}")
        return None
    suyas = [{"id": x, "nombre": f["nombre"], "dice": valor_de(f, g), "u": round(v / tope, 5)} for x, f, v in zip(ids, filas, vs)]
    for f in suyas:
        for c, campo, lista in (("origen", "origenes", ORIGENES), ("cuarto", "cuartos", CUARTOS)):
            if campo in CAMPOS[forma]:
                f[c] = (mo.get(campo) or {}).get(f["id"]) if isinstance(mo.get(campo) or {}, dict) else None
                if f[c] not in lista:
                    mal(f"`{campo}` dice de cada fila cuál es, entre {', '.join(lista)}: falta «{f['id']}» ({{\"{f['id']}\": \"{lista[0]}\"}})")
                    return None
        em = letras.medidas.mide(f["nombre"].upper(), 100, "archivo") / 100
        if em * 1.5 > ANCHO_NOMBRE[forma] * 1.55:
            mal(f"el nombre «{f['nombre']}» queda chico en {forma}: acórtalo en datos.json")
        if raras := [c for c in f["nombre"].upper() + f["dice"] if c not in letras.tabla("archivo")[0] and c not in " −"]:
            mal(f"«{f['nombre']}», {f['dice']}, lleva letras que no se pueden levantar en la escena: {' '.join(raras)}")
            return None
    if "cuarto" in suyas[0] and len({f["cuarto"] for f in suyas}) != len(suyas):
        mal("cada fila va en su propio cuarto")
        return None
    q = {"tipo": forma, "filas": suyas, **({"cuerpo": o} if o else {})}
    if forma == "interior":
        if mo.get("vista", "calor") not in ("calor", "normal"):
            mal('`vista` es "calor" (cada cuarto del color de lo que gasta) o "normal"')
        q["calor"] = mo.get("vista", "calor") == "calor"
    if forma == "relieve":
        malos = [x for x in ids if "d" not in paises.get(x, {})]
        if malos:
            mal(f"en relieve, el `id` de cada fila es el código de dos letras de un país que se vea en el mapa: no lo son {', '.join(malos[:6])}")
            return None
        bs = [paises[x]["b"] for x in ids]
        x0, y0, x1, y1 = min(b[0] for b in bs), min(b[1] for b in bs), max(b[2] for b in bs), max(b[3] for b in bs)
        aire = 0.04 * max(x1 - x0, y1 - y0)
        x0, y0, x1, y1 = x0 - aire, y0 - aire, x1 + aire, y1 + aire
        # Los vecinos que caben enteros en el recuadro, sin dato: que se vea qué lugar es.
        cerca = [k for k, p in paises.items() if "d" in p and k not in ids and p["b"][0] >= x0 and p["b"][2] <= x1 and p["b"][1] >= y0 and p["b"][3] <= y1]
        q |= {"caja": [round(v, 1) for v in (x0, y0, x1, y1)], "paises": [{"id": k, **{c: paises[k][c] for c in "dcb"}} for k in [*ids, *cerca]]}
    return g | {"puesta": q}


def abre(mo: dict, forma: str, tablas: dict, lugar: str, periodo, mal, paises: dict | None = None) -> dict | None:
    """Lo de un momento que abre una escena: sus bloques ya contados. None si algo falla."""
    if forma == "paisaje":
        return {"forma": forma}
    if forma in PUESTAS:
        return _puesta(mo, forma, tablas, lugar, periodo, paises or {}, mal)
    t = tablas.get(str(mo.get("tabla") or ""))
    if not t:
        mal(f"no hay tabla «{mo['tabla']}» en datos.json" if mo.get("tabla") else "falta `tabla`, la de datos.json que se cuenta")
        return None
    g = {"forma": forma, "tabla": t, "p": periodo(mo, t)}
    una = forma == "multitud"
    ids = [str(mo.get("fila") or "")] if una else [str(x) for x in mo.get("filas") or [f["id"] for f in t["filas"]]]
    filas = [T.fila(t, x) for x in ids]
    for x, f in zip(ids, filas):
        if not f:
            mal(f"la tabla «{t['id']}» no tiene la fila «{x}»: dila en `{'fila' if una else 'filas'}`")
    if None in filas:
        return None
    if not una and (not 2 <= len(ids) <= 3 or len(set(ids)) != len(ids)):
        mal("se comparan dos o tres `filas` distintas: con más no se ven juntas")
        return None
    vs = [f["valores"][g["p"]] for f in filas]
    if any(v is None or v <= 0 for v in vs):
        mal("cada fila que se cuenta lleva un dato mayor que cero en ese periodo")
        return None
    o = mo.get("objeto")
    if forma == "escala":
        if not isinstance(o, dict) or set(o) != set(ids) or len(set(map(str, o.values()))) < 2:
            mal("en escala, `objeto` dice qué es cada fila, con cosas distintas a su tamaño de verdad: {\"ferry\": \"ferry\", \"lanchas\": \"lancha\"}. "
                "Con la misma cosa en todas, usa grupos")
            return None
        objetos = [_objeto(o[x], lugar, mal, f"el `objeto` de «{x}»") for x in ids]
    else:
        objetos = [_objeto(o, lugar, mal)] * len(ids)
    if None in objetos:
        return None
    if lugar == "puerto" and "persona" in objetos and (not una or mo.get("por")):
        mal("en el puerto la gente va en el muelle y solo en `multitud`, sin `por`: compárala en la ciudad o en el campo")
        return None
    cada = mo.get("cada")
    if cada is not None and (not T.numero(cada) or cada <= 0):
        mal("`cada` es cuánto vale cada cosa, en la unidad de la tabla (1000)")
        return None
    por, de = mo.get("por"), mo.get("de")
    if sum(x is not None for x in (cada, por, de)) > 1:
        mal("lleva `cada`, `por` o `de`, no varios")
        return None
    tope = min(OBJETOS[x][3] for x in objetos)
    que = " y ".join(dict.fromkeys(f"«{x}»" for x in objetos))
    if forma == "escala":
        # Cada cosa tiene su tope: un ferry y cuarenta lanchas caben juntos.
        for x, v in zip(objetos, vs):
            if v / (cada or 1) > OBJETOS[x][3]:
                mal(f"serían {_n(round(v / (cada or 1)))} «{x}» y caben hasta {OBJETOS[x][3]}: pon o sube `cada`")
                return None
        tope = max(OBJETOS[x][3] for x in objetos)
    bloques = [{"id": x, "objeto": k} for x, k in zip(ids, objetos)]
    b, v = bloques[0], vs[0]
    if de is not None:
        if not _numero(de, 2) or de > min(100, tope):
            mal(f"`de` es de cuántas se habla (10 en «3 de cada 10»): hasta {min(100, tope)}")
            return None
        ideal = v / 100 * de if "%" in t["unidad"] + t["despues"] else v
        n = round(ideal)
        if not 1 <= n <= de or abs(ideal - n) > 0.01 * de:
            otro = next((d for d in (10, 20, 25, 50, 100) if "%" in t["unidad"] + t["despues"] and abs(v / 100 * d - round(v / 100 * d)) <= 0.01 * d and round(v / 100 * d) >= 1), None)
            mal(f"{_n(v)} no son cosas enteras de {de}" + (f": pon `\"de\": {otro}`" if otro else ""))
            return None
        b |= {"n": n, "de": de}
        g |= {"justa": _justa(ideal, n)}
        if not una:
            if de * len(vs) > tope:
                mal(f"serían {de * len(vs)} {que} y caben hasta {tope}: baja `de`")
                return None
            for q, x in zip(bloques, vs):
                suyas = x / 100 * de if "%" in t["unidad"] + t["despues"] else x
                if not _justa(suyas, round(suyas)) or not 1 <= suyas <= de:
                    mal(f"{_n(x)} no son cosas enteras de {de}: al comparar, cada fila sale justa. Cambia `de` o usa `cada`")
                    return None
                q |= {"n": round(suyas), "de": de}
    elif por is not None:
        if not _numero(por, 2) or por > (POR_LANCHA if objetos[0] == "lancha" else 12):
            mal(f"`por` es cuántas van juntas: de 2 a {POR_LANCHA if objetos[0] == 'lancha' else 12}")
            return None
        if not _justa(v, round(v)):
            mal(f"con `por` se cuentan grupos enteros y el dato es {_n(v)}")
            return None
        n = round(v) * (1 if objetos[0] == "lancha" else por)
        if n > tope:
            mal(f"serían {_n(n)} {que} y caben hasta {tope}: cuenta los grupos con `cada` y sin `por`")
            return None
        b |= {"n": n, **({"lleva": por} if objetos[0] == "lancha" else {"por": por})}
    else:
        r = _cuenta(vs, cada or 1, tope, que, mal)
        if not r:
            return None
        for q, n in zip(bloques, r[0]):
            q["n"] = n
        g |= {"cada": cada or 1, "justa": r[1]}
    g |= {"filas": filas, "bloques": bloques, "objetos": objetos, **({"fila": ids[0]} if una else {})}
    return g | ({"con": con_de(mo, g, lugar, mal)} if una else {})


def cambio(crudo: dict, g: dict, lugar: str, mal) -> dict | None:
    """Lo que trae un momento que sigue en una `multitud`: otra fila, contada con las mismas cosas, o lo que dice el letrero."""
    if crudo.get("fila") is None:
        return None
    b, t = g["bloques"][0], g["tabla"]
    if not b.get("de"):
        mal("cambiar de `fila` sin otra `forma` va en una multitud con `de`: las mismas cosas, y cambian las que cuentan")
        return None
    otra = abre({"tabla": t["id"], "fila": crudo["fila"], "objeto": b["objeto"], "de": b["de"], "periodo": t["periodos"][g["p"]] if t["periodos"] else None},
                "multitud", {t["id"]: t}, lugar, lambda _mo, _t: g["p"], mal)
    return otra and {"g": otra, "n": otra["bloques"][0]["n"], "fila": otra["filas"][0]}


LETRERO_MAX = 12


def error_de_letrero(texto: str) -> str | None:
    anchos, _ = letras.tabla("archivo")
    if len(texto) > LETRERO_MAX:
        return f"`letrero` se lee en medio segundo: hasta {LETRERO_MAX} letras («{texto}» tiene {len(texto)})"
    raras = [c for c in texto.upper() if c not in anchos and c not in " −"]
    return f"`letrero` lleva letras que no se pueden levantar en la escena: {' '.join(raras)}" if raras else None


def cifra_de(g: dict, texto: str, idioma: str) -> str:
    """Lo que dice la cifra de la escena. Sale entera: a medio contar diría un dato que no es."""
    b = (g.get("bloques") or [{}])[0]
    if b.get("de") and g["justa"]:
        return TEXTOS[idioma]["de"].format(n=b["n"], de=b["de"])
    v = T.fila(g["tabla"], g["fila"])["valores"][g["p"]]
    return texto or T.escribe(v, T.limpio(v, g["tabla"]))


def error_de_cifra(texto: str) -> str | None:
    anchos, _ = letras.tabla("archivo")
    if len(texto) > CIFRA_MAX:
        return f"la cifra «{texto}» es larga para la escena: hasta {CIFRA_MAX} letras. Mide la tabla en miles o millones, o acorta `despues`"
    raras = [c for c in texto if c not in anchos and c not in " −"]
    return f"la cifra «{texto}» lleva letras que no se pueden levantar en la escena: {' '.join(raras)}" if raras else None


# «Cada persona = 1 millón de personas», no «1 millones».
UNO = ((r"^miles de millones", "mil millones"), (r"^millones", "1 millón"), (r"^miles( de)?", "mil"),
       (r"^billions( of)?", "1 billion"), (r"^millions( of)?", "1 million"), (r"^thousands( of)?", "1 thousand"))


def dice_escala(g: dict, idioma: str) -> str:
    """La línea que dice cuánto vale cada cosa; vacía si cada una es una."""
    txt = TEXTOS[idioma]
    if q := g.get("puesta"):
        clave = q["cuerpo"] if g["forma"] in ("desfile", "mesa") else g["forma"]
        return txt[clave].format(v=T.escribe(tope_de(g), {**g["tabla"], "decimales": T._decimales(tope_de(g))}))
    bs = g.get("bloques")
    if not bs:
        return ""
    b, t = bs[0], g["tabla"]
    if b.get("de"):
        return "" if g["justa"] else txt["de_cada"].format(n=b["n"], de=b["de"])
    if b.get("lleva"):
        return txt["lleva"].format(n=b["lleva"])
    if b.get("por"):
        return txt["corros"].format(n=b["por"])
    en_millones = any(x in llano(t["unidad"]) for x in ("mill", "miles", "thousand", "billion"))
    if g["cada"] == 1 and g["justa"] and not en_millones:
        return ""
    cada = T.escribe(g["cada"], {**t, "decimales": T._decimales(g["cada"])})
    nombre = OBJETOS[b["objeto"]][1 if idioma == "en" else 0] if len(set(g["objetos"])) == 1 else ("thing" if idioma == "en" else "cosa")
    solo = t["antes"] or t["despues"] or (llano(nombre) in llano(t["unidad"]) and not en_millones)
    if g["cada"] == 1 and (uno := next((re.sub(x, v, t["unidad"], flags=re.I) for x, v in UNO if re.match(x, t["unidad"], re.I)), "")):
        cada, solo = uno, True
    return txt["cada"].format(o=nombre, s="=" if g["justa"] else "≈", v=cada if solo else f"{cada} {t['unidad']}")


# ---------- lo que escribe el director ----------

def documento(doc: dict) -> dict:
    """`mundo` de edicion.json, sin sus tomas. De la semilla salen los planos, lo que ambienta y, si no se dice, el color."""
    semilla = zlib.crc32(f"{doc.get('portada_titulo')}|{doc['lugar']}".encode()) % 9973
    h = doc.get("hora", "dia")
    a, b = h if isinstance(h, list) else (h, h)
    libres = [c for c in COLORES if c not in CONFUNDE[doc["lugar"]]]
    return {"lugar": doc["lugar"], "hora": [HORAS[a], HORAS[b]], "semilla": semilla,
            "color": COLORES[doc.get("color") or libres[semilla % len(libres)]], "tomas": []}


# El rótulo de cada grupo: su nombre y su cifra, en píxeles.
ROTULO = {"nombre": 36, "cifra": 44, "aire": 22, "alto": 122}


def hueco_rotulo(vertical: bool, cuantos: int) -> int:
    """Lo más que mide de ancho un rótulo sin montarse en el de al lado."""
    return min(400, ((840 if vertical else 1156) - 12 * (cuantos - 1)) // cuantos)


def cabe_rotulo(nombre: str, ancho: int) -> bool:
    return letras.cabe(nombre, ancho - 2 * ROTULO["aire"], ROTULO["nombre"], "inter-700", 1, letras.FIJA)[2]


def rotulo_de(g: dict, vertical: bool) -> tuple[int, int]:
    """Lo que mide el rótulo más ancho: los de una toma van iguales."""
    tope = hueco_rotulo(vertical, len(g["filas"]))
    mide = lambda txt, tam, f: letras.medidas.mide(txt, tam, f)
    w = max(max(mide(f["nombre"], ROTULO["nombre"], "inter-700"), mide(valor_de(f, g), ROTULO["cifra"], "archivo")) for f in g["filas"])
    return min(tope, math.ceil(w) + 2 * ROTULO["aire"] + 4), ROTULO["alto"]


def valor_de(f: dict, g: dict) -> str:
    v = f["valores"][g["p"]]
    return T.escribe(v, T.limpio(v, g["tabla"]))


# Lo más y lo menos que dura un plano, en cuadros: nada se queda quieto más de tres segundos, y una escena armada, ni eso.
PLANO_MAX = 90
PLANO_CORTO = 78
PLANO_MIN = 42
# Lo que se queda el título de una escena antes de dejarle el cuadro a lo que se cuenta; y lo menos que dura lo que la voz nombra.
TITULAR = 58
NOMBRADO = 30
CERCA = {"persona": 44}


def _cortes(entradas: list[int], f1: int, tope: int = PLANO_MAX) -> list[int]:
    """Dónde cambia el plano: en los momentos, si el de antes ya se vio, y en medio de lo que dura de más."""
    sale = [entradas[0]]
    for x in entradas[1:]:
        if x - sale[-1] >= PLANO_MIN and f1 - x >= PLANO_MIN:
            sale.append(x)
    return [round(a + (b - a) * i / n) for a, b in zip(sale, [*sale[1:], f1]) for n in [math.ceil((b - a) / tope)] for i in range(n)]


def planos(g: dict, entradas: list[int], f1: int, semilla: int, focos: list[str | None] | None = None,
           dichos: list[tuple[int, str]] = (), cierra: bool = False) -> list[dict]:
    """Los planos de una toma: cada dos o tres segundos, otra idea. Casi todo se ve desde en medio, a la altura de quien pasa
    (`calle`), y desde arriba solo cuando la cuenta ya está completa. Lo de cerca es breve y nunca mientras se cuenta."""
    r = random.Random(semilla)
    if g.get("puesta"):
        return _planos_puesta(g, entradas, f1, r.choice((1, -1)), focos or [None] * len(entradas), dichos)
    corto = g.get("gesto") or g.get("gigante") or es_barrio(g)
    cortes = _cortes(entradas, f1, PLANO_CORTO if corto else PLANO_MAX)
    if corto and len(cortes) > 1 and len(entradas) == 1:
        # El primero dura lo que su título; el resto se lo reparten los demás.
        a = entradas[0] + TITULAR
        cortes = [entradas[0], *_cortes([a], f1, PLANO_CORTO)]
    if g.get("gesto"):
        # Quien reacciona va pegado a la cámara: desde arriba no se le vería la cara. Y luego, su cara llena el cuadro.
        lado = r.choice((1, -1))
        return [{"f0": x, "tipo": ("bajo", "general")[i % 2], "lado": lado * (-1) ** ((i + 1) // 2), "gente": ("cerca", "cara")[i % 2]} for i, x in enumerate(cortes)]
    if es_barrio(g):
        # Entre las casas y a su altura: de lejos serían unas cajitas en un prado.
        lado = r.choice((1, -1))
        return [{"f0": x, "tipo": (["bajo", "cerca", "calle"] if len(cortes) > 2 else ["bajo", "calle"])[i % 3], "lado": lado * (-1) ** i} for i, x in enumerate(cortes)]
    forma, bloques = g["forma"], g.get("bloques") or []
    una = forma == "multitud"
    if cabe_calle(g) and any(focos or []):
        # Quien cuenta dice de quién habla: se camina entre las suyas en ese momento, y lo demás se ve desde arriba.
        ids, lado = [b["id"] for b in bloques], r.choice((1, -1))
        fuera = []
        for foco, a, b in zip(focos or [], entradas, [*entradas[1:], f1]):
            n = math.ceil((b - a) / PLANO_MAX)
            for i in range(n):
                calle = {"tipo": "calle", "grupo": ids.index(foco)} if foco and (not i or i == n - 1 > 1) else {"tipo": "general" if len(fuera) % 2 == 0 else "alto"}
                fuera.append({"f0": round(a + (b - a) * i / n), "lado": lado, **calle})
                lado = -lado
        return fuera
    if cabe_calle(g):
        lado = r.choice((1, -1))
        # Con un solo plano, el que cuenta. Con más, se entra por la calle y se sube a contar.
        giros = [["calle", "alto", "calle", "bajo"], ["calle", "general", "calle", "alto"]][r.randrange(2)] if una else [*["calle"] * min(len(bloques), len(cortes) - 1), "general", "alto"]
        if len(cortes) < 2:
            giros = ["alto", "general"]
        fuera = []
        for i, (a, b) in enumerate(zip(cortes, [*cortes[1:], f1])):
            breve = CERCA.get(bloques[0]["objeto"], 48)
            if una and i >= 2 and a not in entradas and bloques[0]["n"] >= 8 and b - a >= breve + 50 and not any(p["tipo"] == "cerca" for p in fuera):
                fuera.append({"f0": a, "tipo": "cerca", "lado": lado})
                a += breve
            tipo = giros[i % len(giros)] if una or i < len(giros) else giros[-2 + i % 2]
            # Una lista que se dice de corrido se ve en el letrero, sin cortar a otra cosa a la mitad.
            if una and any(a < x < b for x in entradas):
                tipo = "calle"
            fuera.append({"f0": a, "tipo": tipo, "lado": lado, **({"grupo": i} if tipo == "calle" and not una else {})})
            lado = -lado
        return fuera
    tipos = ["general", "bajo", "alto"] if una or forma == "cifra" else ["general", "alto"]
    r.shuffle(tipos)
    if g.get("gigante"):
        lado = r.choice((1, -1))
        tipos = ["bajo", "alto", "general"]
        if g["gigante"] != "foco":
            vistas = [""] * 3
        elif cierra:
            # Lo último del video es lo primero al revés: alguien lo apaga.
            vistas, tipos = [*[("abajo", "filamento")[i % 2] for i in range(len(cortes) - 1)], "interruptor"], ["bajo", "general"]
        else:
            vistas = ["interruptor", "humo", "abajo", "filamento"] if g.get("viene") else ["interruptor", "abajo", "filamento"]
        return [{"f0": x, "tipo": tipos[i % len(tipos)], "lado": lado * (-1) ** i, **({"vista": v} if (v := vistas[i % len(vistas)]) else {})} for i, x in enumerate(cortes)]
    lado = r.choice((1, -1))
    fuera = []
    for i, (a, b) in enumerate(zip(cortes, [*cortes[1:], f1])):
        o = bloques[0]["objeto"] if una else ""
        breve = CERCA.get(o, 60)
        if una and i and bloques[0]["n"] >= 8 and b - a >= breve + 60 and not any(p["tipo"] == "cerca" for p in fuera):
            fuera.append({"f0": a, "tipo": "cerca", "lado": lado})
            a += breve
        fuera.append({"f0": a, "tipo": tipos[i % len(tipos)], "lado": lado})
        lado = -lado
    return fuera


# Cómo se mira cada escena armada cuando se habla de una fila, y cuando no se nombra ninguna: cada vez, lo que sigue.
VISTAS = {"desfile": ("baja", "nivel", "cara"), "causa": ("placa", "cable"), "mesa": ("uno", "cara"), "interior": ("",), "relieve": ("uno", "ras")}


def _planos_puesta(g: dict, entradas: list[int], f1: int, lado: int, focos: list[str | None], dichos: list[tuple[int, str]]) -> list[dict]:
    """Los planos de una escena armada: `grupo` es la fila de la que se habla, −1 todas y, en una causa, la cuenta de filas es a
    dónde llega. Abre con todas, lo que dura el título; después corta a cada fila cuando la voz la nombra."""
    filas = g["puesta"]["filas"]
    ids, n, forma = [f["id"] for f in filas], len(filas), g["forma"]
    mayor, *otras = sorted(range(n), key=lambda i: -filas[i]["u"])
    menor = otras[-1] if otras else mayor
    marcas = [(a, ids.index(x) if x else None) for a, x in zip(entradas, focos)]
    for f, x in dichos:
        if x in ids and all(abs(f - a) >= NOMBRADO for a, i in marcas if i is not None) and f1 - f >= NOMBRADO and f - entradas[0] >= NOMBRADO:
            marcas.append((max(entradas[0], f - 4), ids.index(x)))
    marcas.sort(key=lambda q: q[0])
    f0 = entradas[0]
    abre = min(f0 + TITULAR, next((a for a, i in marcas if a > f0 + NOMBRADO), f1))
    if f1 - abre < NOMBRADO:
        abre = f1
    # Lo que se ve mientras no se nombra a nadie.
    suelto = {"causa": [(mayor, "humo") if filas[mayor].get("origen") == "termica" else (mayor, "cable"), (mayor, "placa")],
              "mesa": [(mayor, "corcho"), (menor, "uno")], "relieve": [(menor, "uno"), (otras[0] if otras else mayor, "ras")]}.get(forma, [(i, "") for i in (mayor, *otras)])
    fuera = [{"f0": f0, "grupo": -1, "vista": ""}]
    veces: dict[int, int] = {}
    tramos = [(max(a, abre), i) for a, i in marcas if i is not None or a == f0]
    tramos = [q for k, q in enumerate(tramos) if k + 1 == len(tramos) or tramos[k + 1][0] - q[0] >= NOMBRADO // 2]
    if forma == "desfile" and not any(i is not None for _, i in tramos):
        # Sin nadie nombrado, se recorre entero a paso parejo.
        tramos = [(round(abre + (f1 - abre) * i / n), i) for i in range(n)]
    for k, (a, i) in enumerate(tramos):
        b = tramos[k + 1][0] if k + 1 < len(tramos) else f1
        partes = math.ceil((b - a) / PLANO_CORTO)
        for p in range(partes):
            grupo, vista = suelto[p % len(suelto)] if i is None else (i, "")
            if forma == "causa" and k + 1 == len(tramos) and p and p == partes - 1:
                grupo, vista = n, ""  # acaba donde acaban los cables
            elif i is not None or not vista:
                van = VISTAS[forma]
                v = veces.get(grupo, 0)
                veces[grupo] = v + 1
                # Cada fila empieza por otro lado que la de antes.
                vista = van[(v + len({q["grupo"] for q in fuera if q["grupo"] not in (-1, grupo)})) % len(van)]
                # Ni como se acaba de mirar, ni como ya se miró esa fila.
                vistas = {q["vista"] for q in fuera if q["grupo"] == grupo}
                orden = van[van.index(vista):] + van[:van.index(vista)]
                antes = fuera[-1]["vista"]
                vista = next((x for x in orden if x != antes and x not in vistas), None) or next((x for x in orden if x not in vistas and grupo != fuera[-1]["grupo"]), None) or next((x for x in orden if x != antes), vista)
                if forma == "desfile" and filas[grupo]["u"] < 0.15 and p == partes - 1 and k + 1 == len(tramos):
                    vista = "dentro"  # el casi vacío se mira desde dentro
                if forma == "mesa" and v == 0:
                    vista = van[0]
            if (fuera[-1]["grupo"], fuera[-1]["vista"]) == (grupo, vista):
                if len(VISTAS[forma]) < 2:
                    grupo = -1
                else:
                    vista = next(x for x in VISTAS[forma] if x != vista)
            fuera.append({"f0": round(a + (b - a) * p / partes), "grupo": grupo, "vista": vista})
    fuera = [q for k, q in enumerate(fuera) if k + 1 == len(fuera) or fuera[k + 1]["f0"] > q["f0"]]
    return [{"f0": q["f0"], "tipo": "general" if q["grupo"] < 0 else "cerca", "lado": lado * (-1) ** k, "grupo": q["grupo"], **({"vista": q["vista"]} if q["vista"] else {})}
            for k, q in enumerate(fuera) if q["f0"] < f1]


def cabe_calle(g: dict) -> bool:
    """Si se puede estar en medio de lo que se cuenta: varias filas de lo mismo. A escala, cada cosa se ve mejor entera."""
    if g["forma"] not in ("multitud", "grupos") or g.get("con") or es_barrio(g):
        return False
    return min(b.get("de") or b["n"] for b in g["bloques"]) >= (30 if "persona" in g["objetos"] else 6)


def es_barrio(g: dict) -> bool:
    """Pocas casas: van a los dos lados de su calle (`BARRIO` de plan.ts)."""
    b = (g.get("bloques") or [{}])[0]
    return g["forma"] == "multitud" and b.get("objeto") == "casa" and not b.get("por") and 4 <= (b.get("de") or b["n"]) <= 24


def _letreros(g: dict, tramo: list[dict], entradas: list[int], ps: list[dict]) -> list[dict]:
    """Lo que dice el letrero de los planos de calle: la cifra o la palabra del momento y, encima, de quién es."""
    if g["forma"] == "grupos":
        return [{"f": p["f0"], "grande": valor_de(g["filas"][p["grupo"]], g), "chico": g["filas"][p["grupo"]]["nombre"].upper(), "grupo": p["grupo"]}
                for p in ps if p["tipo"] == "calle"]
    fuera, fila = [], g["filas"][0]
    for mo, a in zip(tramo, entradas):
        fila = (mo.get("cambio") or {}).get("fila") or fila
        dice = mo.get("letrero") or (valor_de(fila, g) if g["bloques"][0].get("de") else None)
        este = {"f": a, "chico": "" if mo.get("letrero") else fila["nombre"].upper(), **({"grande": dice.upper()} if dice else {})}
        if not fuera or {**este, "f": 0} != {**fuera[-1], "f": 0}:
            fuera.append(este)
    return fuera


def cuenta(g: dict, f0: int, ps: list[dict], f1: int) -> tuple[int, int]:
    """Cuándo llega la primera y la última: todas están en su sitio antes de que acabe el primer plano."""
    fin = ps[1]["f0"] if len(ps) > 1 else f1
    n = sum(b.get("de") or b["n"] for b in g["bloques"])
    # Lo que tarda la más lenta en llegar a su sitio.
    tarda = 68 if "persona" in g["objetos"] else 46
    a = f0 + (4 if f0 else 0)
    return a, max(a + 6, min(a + max(20, min(110, n * 2)), fin - tarda - 12))


def anchos_de(texto: str) -> dict[str, float]:
    anchos, otro = letras.tabla("archivo")
    return {c: round(anchos.get("+" if c == "−" else c, otro), 4) for c in {*texto, *"0123456789,."}}


def ancha(caja: list[int], vertical: bool) -> list[int]:
    """El hueco de las cosas: el de la cifra y, en vertical, casi todo el ancho; a la derecha no hay nada que leer."""
    return [36, caja[1], 1008, caja[3]] if vertical else caja


def toma(g: dict, texto: str, idioma: str, entradas: list[int], f1: int, zona: dict, textos: list[list[int]], vertical: bool,
         semilla: int, colores: dict[str, int], rotulos: str = "", tramo: list[dict] | None = None, dichos: list[tuple[int, str]] = (), cierra: bool = False) -> dict:
    """Una toma de la escena: lo que se ve, desde dónde, y los huecos que le dejan los textos."""
    f0, forma = entradas[0], g["forma"]
    caja = [zona[c] for c in "xywh"]
    t = {"f0": f0, "f1": f1, "forma": forma if forma in EN_ESCENA else "paisaje", "planos": planos(g, entradas, f1, semilla, [(mo.get("enfoca") or [None])[0] for mo in tramo or []], dichos, cierra),
         "bloques": [{**b, "color": colores.get(b["id"], i)} for i, b in enumerate(g.get("bloques") or [])],
         "zona": caja, "marco": ancha(caja, vertical), "textos": textos, **({"con": g["con"]} if g.get("con") else {}), **({"hora": g["hora"]} if "hora" in g else {})}
    if g.get("gigante"):
        # Lo que abre el video lo enciende alguien al empezar; lo que lo cierra, lo apaga.
        t["zona"] = [caja[0], caja[1] - 44, caja[2], caja[3] + 64] if vertical else caja
        return t | {"gigante": {"objeto": g["gigante"], "prende": 15 if f0 == 0 else f0, **({"apaga": f1 - 20} if cierra and f0 and g["gigante"] == "foco" else {})}}
    if forma not in EN_ESCENA:
        return t | {"velo": forma != "tarjeta"}
    if g.get("puesta"):
        if vertical:
            t["zona"] = [36, caja[1], 1008, caja[3]]
        return t | {"puesta": g["puesta"], "anchos": anchos_de("".join(f["nombre"].upper() + f["dice"] for f in g["puesta"]["filas"]))}
    if forma in ("cifra", "multitud"):
        dice = cifra_de(g, texto, idioma)
        t["cifra"] = {"texto": dice, "anchos": anchos_de(dice)}
        if g.get("gesto"):
            t["gesto"] = g["gesto"]
    if t["bloques"]:
        t["cuenta"] = list(cuenta(g, f0, t["planos"], f1))
    if any(p["tipo"] == "calle" for p in t["planos"]):
        t["letreros"] = _letreros(g, tramo or [{}], entradas, t["planos"])
        t["anchos"] = anchos_de("".join(x["chico"] + x.get("grande", "") for x in t["letreros"]))
    cambios = [{"f": a, "n": mo["cambio"]["n"], "texto": cifra_de(mo["cambio"]["g"], "", idioma)} for mo, a in zip(tramo or [], entradas) if mo.get("cambio")]
    if cambios:
        t["cambios"] = cambios
        t["cifra"]["anchos"] |= anchos_de("".join(c["texto"] for c in cambios))
    if forma in ("grupos", "escala"):
        t |= {"rotulo": list(rotulo_de(g, vertical)), "rotulos": rotulos}
    return t


# Lo que llena el tercio de abajo del cuadro, entre quien mira y lo que se cuenta: la banda donde van los subtítulos.
SIEMBRAS = ("trigo", "maiz", "col", "flores")
# Tan cerca, o tan dentro, el cuadro ya está lleno.
SIN_PRIMERO = ("nivel", "dentro", "humo", "filamento")
DE_PIE = {"campo": ("muro", "agua", "trigo", "cerca", "camino", "puesto", "maiz", "flores"), "ciudad": ("jardinera", "camino", "puesto", "muro")}
FLORES = 2


def despeja(t: dict, titulos: list[int], arriba: int, unidad: list[int] | None, vertical: bool) -> list[tuple[int, int]]:
    """El título de una escena se va a los dos segundos y lo que se cuenta crece hasta arriba, donde solo queda un renglón (lo
    que se mide). Apunta en cada plano lo suyo y devuelve de cuándo a cuándo está cada título (`titulos`, cuándo entran)."""
    van, ps = [], t["planos"]
    for k, a in enumerate(titulos):
        tope = titulos[k + 1] if k + 1 < len(titulos) else t["f1"]
        van.append((a, next((p["f0"] for p in ps if p["f0"] >= a + PLANO_MIN and p["f0"] <= tope), tope)))
    for p in ps:
        con = any(a <= p["f0"] < b for a, b in van)
        x, y, w, h = t["zona"]
        if not con:
            p["textos"] = [*([unidad] if unidad else []), t["textos"][-1]]
            if vertical:
                y, h = arriba, y + h - arriba
        # Con alguien de cerca, la cifra va sobre su cabeza o, en horizontal, a su lado: hasta donde le llegan las manos.
        cara = t.get("gesto") and p.get("gente") == "cara"
        if cara or t.get("gesto") and p.get("gente") == "cerca" or t["forma"] == "desfile" and p.get("vista") == "cara":
            if vertical:
                h = round(h * (0.26 if cara else 0.36 if con else 0.44))
            else:
                fin = 1090 if cara else 1320
                if not con:
                    x, y, h = 180, arriba + 40, y + h - arriba - 40
                w = fin - x
        if [x, y, w, h] != t["zona"]:
            p["zona"] = [x, y, w, h]
    return van


def reparte_primeros(doc: dict) -> None:
    """A cada plano, su primer plano: nunca el mismo dos veces seguidas, y flores en dos del video a lo más."""
    if doc["lugar"] == "puerto":
        return
    r = random.Random(doc["semilla"])
    usos: dict[str, int] = {}
    antes = ""
    for t in doc["tomas"]:
        if t.get("velo") or t["forma"] in ("mesa", "relieve"):
            continue
        corrida = t["forma"] == "desfile"
        for i, p in enumerate(t["planos"]):
            if p.get("vista") in SIN_PRIMERO or p.get("gente") == "cara":
                continue
            if corrida and p.get("vista") != "cara":
                # Las filas son un solo lugar: el mismo camino corre a su lado.
                cual = "camino"
            elif t["forma"] == "multitud" and es_barrio(t):
                # Una calle se mira desde una azotea de enfrente.
                cual = _menos(("jardinera", "muro"), usos, antes, r)
            elif t["forma"] in ("multitud", "grupos", "escala"):
                van = ("camino",) if doc["lugar"] == "ciudad" or p["tipo"] == "calle" and i % 2 else SIEMBRAS if doc["lugar"] == "campo" else ("camino",)
                cual = _menos(van, usos, antes, r)
            else:
                van = DE_PIE[doc["lugar"]]
                # Lo que sostiene la cifra ya trae su suelo: los surcos, la parada, los puestos; y de cerca, el de la casa.
                if t.get("con") or t["forma"] == "interior":
                    van = [x for x in van if x in ("muro", "cerca", "puesto", "jardinera")]
                # Quien reacciona de cerca lo hace detrás de algo; una cosa enorme no se tapa con nada de pie.
                if p.get("gente") == "cerca" or p.get("vista") == "cara":
                    van = [x for x in van if x in ("muro", "cerca", "puesto", "jardinera")]
                elif p.get("gente") or t.get("gigante") or t["forma"] == "causa":
                    van = [x for x in van if x not in ("puesto", "jardinera")]
                if t.get("gigante"):
                    # Las matas altas, mirando desde el suelo, le ganarían.
                    van = [x for x in van if x not in ("flores", "maiz", "trigo")]
                cual = _menos(van, usos, antes, r)
            if not (corrida and i):
                usos[cual] = usos.get(cual, 0) + 1
            p["primer"] = antes = cual


def _menos(van, usos: dict[str, int], antes: str, r: random.Random) -> str:
    """El que menos ha salido, que no sea el de antes."""
    libres = [x for x in van if x != antes and not (x == "flores" and usos.get(x, 0) >= FLORES)] or list(van)
    pocos = min(usos.get(x, 0) for x in libres)
    return r.choice([x for x in libres if usos.get(x, 0) == pocos])


def golpes(t: dict) -> list[tuple[int, str, float]]:
    """Lo que suena en una toma: cada tanda que llega, la cuenta completa, el letrero que cae y el que se voltea."""
    fuera = []
    if t.get("cuenta"):
        a, b = t["cuenta"]
        n = min(12, max(1, (b - a) // 6), sum(q.get("de") or q["n"] for q in t["bloques"]) or 12)
        fuera += [(round(a + (b - a) * (i / n) ** 1.15), "tick_1", 0.05) for i in range(n)] + [(b, "click_1", 0.1)]
    fuera += [(p["f0"] + 4, "tick_1", 0.07) for p in t["planos"] if t.get("puesta")]
    if t["forma"] == "cifra" and t["f0"] and not t.get("cuenta"):
        fuera.append((t["f0"] + 9, "impact_1", 0.05))  # la cifra cae en su sitio
    if t.get("gigante") and not t["f0"]:
        fuera.append((t["gigante"]["prende"], "click_1", 0.14))
    if t.get("gigante", {}).get("apaga"):
        fuera.append((t["gigante"]["apaga"], "click_1", 0.14))
    # La tapa que cierra su frasco, y la casa que se prende.
    for k, p in enumerate(t["planos"]):
        nuevo = p.get("grupo") not in [q.get("grupo") for q in t["planos"][:k]]
        if t["forma"] == "mesa" and (p.get("vista") == "corcho" or nuevo and p["grupo"] >= 0):
            fuera.append((p["f0"] + (19 if p.get("vista") == "corcho" else 27), "click_1", 0.09))
        if t["forma"] == "multitud" and es_barrio(t) and p["tipo"] == "cerca":
            fuera.append((p["f0"] + 12, "click_1", 0.12))
    vistos = set()
    for p in t["planos"]:
        if p["tipo"] == "calle" and p.get("grupo") not in vistos:
            vistos.add(p.get("grupo"))
            if t["f0"]:
                fuera.append((p["f0"] + 6, "impact_1", 0.05))
    return fuera + [(c["f"] + 4, "click_1", 0.09) for c in t.get("cambios", [])]


def de_portada(doc: dict, tomas: list[dict], vertical: bool) -> dict:
    """La escena de la portada: lo primero que se cuenta en el video, con todo en su sitio, bajo el título."""
    mejor = next((t for t in tomas if t.get("gigante")), None) or next((t for f in ("multitud", "cifra", "escala", "grupos", "paisaje") for t in tomas if t["forma"] == f and not t.get("velo")), tomas[0])
    # Sin subtítulo ni fuente, la escena llega más abajo y a los lados que en el video.
    zona = [100, 880, 860, 620] if vertical else [640, 40, 610, 640]
    marco = [40, 880, 1000, 660] if vertical else [620, 40, 650, 660]
    titulo = [120, 310, 740, 550] if vertical else [60, 60, 560, 600]
    if mejor.get("gigante"):
        mejor = {**mejor, "gigante": {**mejor["gigante"], "prende": 0}}
        zona = marco = [60, 780, 960, 900] if vertical else zona
    t = {c: v for c, v in mejor.items() if c not in ("cuenta", "letreros", "cambios", "velo", "rotulo", "rotulos")}
    return {**doc, "hora": [doc["hora"][0]] * 2, "tomas": [{**t, "f0": 0, "f1": 2, "zona": zona, "marco": marco, "textos": [titulo],
            "planos": [{"f0": 0, "tipo": "bajo" if mejor.get("gigante") else "general", "lado": 1, **({"primer": "flores" if doc["lugar"] == "campo" else "jardinera"} if doc["lugar"] != "puerto" else {})}]}]}
