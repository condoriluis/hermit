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
    "antena": ("antena", "antenna", TIERRA, 60),
}
FORMAS = ("paisaje", "multitud", "grupos", "escala")
CAMPOS = {
    "paisaje": set(),
    "multitud": {"tabla", "fila", "periodo", "objeto", "cada", "por", "de", "con"},
    "grupos": {"tabla", "filas", "periodo", "objeto", "cada"},
    "escala": {"tabla", "filas", "periodo", "objeto", "cada"},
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
               "lleva": "{n} personas en cada lancha"},
    "en": {"cada": "Each {o} {s} {v}", "de": "{n} in {de}", "de_cada": "{n} in every {de}", "corros": "In groups of {n}",
           "lleva": "{n} people in each boat"},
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


def abre(mo: dict, forma: str, tablas: dict, lugar: str, periodo, mal) -> dict | None:
    """Lo de un momento que abre una escena: sus bloques ya contados. None si algo falla."""
    if forma == "paisaje":
        return {"forma": forma}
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


def cifra_de(g: dict, texto: str, idioma: str) -> tuple[str, dict | None]:
    """Lo que dice la cifra de la escena y, si corre al contar, su valor y cómo se escribe."""
    b = (g.get("bloques") or [{}])[0]
    if b.get("de") and g["justa"]:
        return TEXTOS[idioma]["de"].format(n=b["n"], de=b["de"]), None
    if texto:
        return texto, None
    v = T.fila(g["tabla"], g["fila"])["valores"][g["p"]]
    q = T.limpio(v, g["tabla"])
    if v < 0:
        return T.escribe(v, q), None
    return T.escribe(v, q), {"valor": v, "formato": {"dec": q["decimales"], "antes": q["antes"], "despues": q["despues"]}}


def error_de_cifra(texto: str) -> str | None:
    anchos, _ = letras.tabla("archivo")
    if len(texto) > CIFRA_MAX:
        return f"la cifra «{texto}» es larga para la escena: hasta {CIFRA_MAX} letras. Mide la tabla en miles o millones, o acorta `despues`"
    raras = [c for c in texto if c not in anchos and c not in " −"]
    return f"la cifra «{texto}» lleva letras que no se pueden levantar en la escena: {' '.join(raras)}" if raras else None


def dice_escala(g: dict, idioma: str) -> str:
    """La línea que dice cuánto vale cada cosa; vacía si cada una es una."""
    txt = TEXTOS[idioma]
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


PLANO_MAX = 150
CERCA = {"persona": 44}


def planos(g: dict, entradas: list[int], f1: int, semilla: int) -> list[dict]:
    """Los planos de una toma: cambia con cada momento y nunca se queda más de cinco segundos. Lo de cerca es breve, va en
    medio y nunca mientras se cuenta; el último enseña la cifra."""
    r = random.Random(semilla)
    cortes = []
    for a, b in zip(entradas, [*entradas[1:], f1]):
        n = max(1, math.ceil((b - a) / PLANO_MAX))
        cortes += [round(a + (b - a) * i / n) for i in range(n)]
    forma, bloques = g["forma"], g.get("bloques") or []
    una = forma == "multitud"
    tipos = ["general", "bajo", "alto"] if una or forma == "cifra" else ["general", "alto"]
    r.shuffle(tipos)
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
         semilla: int, colores: dict[str, int], rotulos: str = "") -> dict:
    """Una toma de la escena: lo que se ve, desde dónde, y los huecos que le dejan los textos."""
    f0, forma = entradas[0], g["forma"]
    caja = [zona[c] for c in "xywh"]
    t = {"f0": f0, "f1": f1, "forma": forma if forma in EN_ESCENA else "paisaje", "planos": planos(g, entradas, f1, semilla),
         "bloques": [{**b, "color": colores.get(b["id"], i)} for i, b in enumerate(g.get("bloques") or [])],
         "zona": caja, "marco": ancha(caja, vertical), "textos": textos, **({"con": g["con"]} if g.get("con") else {})}
    if forma not in EN_ESCENA:
        return t | {"velo": forma != "tarjeta"}
    if forma in ("cifra", "multitud"):
        dice, valor = cifra_de(g, texto, idioma)
        t["cifra"] = {"texto": dice, "anchos": anchos_de(dice), **(valor or {})}
        if forma == "cifra" and f0 and valor:
            t["cuenta"] = [f0 + 4, min(f1 - 1, f0 + 34)]
    if t["bloques"]:
        t["cuenta"] = list(cuenta(g, f0, t["planos"], f1))
    if forma in ("grupos", "escala"):
        t |= {"rotulo": list(rotulo_de(g, vertical)), "rotulos": rotulos}
    return t


def de_portada(doc: dict, tomas: list[dict], vertical: bool) -> dict:
    """La escena de la portada: lo primero que se cuenta en el video, con todo en su sitio, bajo el título."""
    mejor = next((t for f in ("multitud", "cifra", "escala", "grupos", "paisaje") for t in tomas if t["forma"] == f and not t.get("velo")), tomas[0])
    # Sin subtítulo ni fuente, la escena llega más abajo y a los lados que en el video.
    zona = [100, 880, 860, 620] if vertical else [640, 40, 610, 640]
    marco = [40, 880, 1000, 660] if vertical else [620, 40, 650, 660]
    titulo = [120, 310, 740, 550] if vertical else [60, 60, 560, 600]
    t = {c: v for c, v in mejor.items() if c not in ("cuenta", "velo", "rotulo", "rotulos")}
    return {**doc, "hora": [doc["hora"][0]] * 2, "tomas": [{**t, "f0": 0, "f1": 2, "zona": zona, "marco": marco, "textos": [titulo],
            "planos": [{"f0": 0, "tipo": "general", "lado": 1}]}]}
