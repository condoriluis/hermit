"""director.py — de los momentos ya cronometrados a `src/edicion.json`: las gráficas, sus capas de texto y cuándo pasa cada cosa.

    componer(doc, tramos, escenas, subs, ancho, alto, total, paises)  →  (edición, golpes)

`tramos` es lo que devuelve `montaje.preparar`; `escenas`, los segundos de cada momento (`tiempos_de_escenas` de
video-base), en el mismo orden; `subs`, las palabras de la voz con sus tiempos. `golpes` son los sonidos del montaje
(segundo, efecto, volumen): los mezcla `hacer.py`.

Dónde va cada barra lo calcula la plantilla (`plantilla/src/graficas.ts`) con las filas tal como están en datos.json; de
aquí salen las zonas del cuadro, los textos y los tiempos. En vertical todo queda entre 220 y 1440 px de alto y entre 80 y
920 de ancho, las zonas seguras de `hoja.mjs` de video-base: lo demás lo tapan los botones y la descripción de las redes. El
título empieza arriba del todo, el subtítulo acaba en 1440 y lo que queda en medio es de la gráfica. Abajo va el pie
(`da-pie`), una franja lisa donde se leen los subtítulos y que nada cruza. Ningún encuadre dura más de `QUIETO` segundos:
lo que la voz nombra se destaca al decirse (`_dichos`) y, si se queda más en una gráfica, el director la acerca y la aleja
(`_reencuadra`).
"""
import math
import re
import sys
import unicodedata
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import declaracion as d  # noqa: E402
import letras  # noqa: E402
import escenario as M  # noqa: E402
import tablas as T  # noqa: E402
from comp import FPS, esc  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_vistas  # noqa: E402

QUIETO = 5.0
FIJOS = {
    "es-419": {"fuente": "Fuente", "inventado": "Datos inventados, solo de muestra", "sinDato": "sin dato", "otros": "Otros",
               "ejeDesde": "el eje empieza en", "total": "Total", "por": " %"},
    "en": {"fuente": "Source", "inventado": "Made-up data, for sample only", "sinDato": "no data", "otros": "Other",
           "ejeDesde": "axis starts at", "total": "Total", "por": "%"},
}


def F(t: float) -> int:
    return round(t * FPS)


def _capa(doc: dict, f0: int, f1: int, html: str, pieza: str, z: int, cls: str = "da-capa") -> str:
    cid = f"c{len(doc['clips']) + 1}"
    doc["clips"].append(d.capa(cid, f0, f1, html, pieza=pieza, z=z, cls=cls, editable=d.tipo_de(pieza) in d.EDITABLES))
    return cid


def _bloque(texto: str, cls: str, x: int, hueco: tuple, fuente: str, entra: str, *, y: int | None = None,
            piso: int | None = None, extra: str = "", sale: int = 0, minima: float = letras.MINIMA, color: int = -1) -> tuple[str, int]:
    """Un texto en su hueco: (html, alto en px). Con `piso` crece hacia arriba desde ahí; con `y`, hacia abajo."""
    ancho, tam, renglones = hueco
    t, r, _ = letras.cabe(texto, ancho, tam, fuente, renglones, minima)
    mueve = (f' data-entra="{entra}"' if entra else "") + (f' data-sale="{sale}"' if sale else "")
    donde = f"bottom:{piso}px" if y is None else f"top:{y}px"
    html = (f'<div class="{cls}"{mueve}{extra} style="left:{x}px;width:{ancho}px;{donde};'
            f'font-size:{t}px{f";color:var(--c{color})" if color >= 0 else ""}"{d.caja(ancho, tam, letras.EM[fuente], renglones)}>{esc(texto)}</div>')
    return html, round(len(r) * t * 1.1)


class Mesa:
    """Las medidas del cuadro: dónde va cada cosa en cada formato."""

    def __init__(self, ancho: int, alto: int):
        self.v = v = alto > ancho
        self.ancho, self.alto = ancho, alto
        self.x = 80 if v else 96
        self.arriba = 220 if v else 92
        # El subtítulo, en un renglón que en vertical acaba donde empieza lo que tapan las redes; y el pie, que lo envuelve.
        self.tam_subtitulo = 68 if v else 60
        self.y_subtitulo = 1440 - math.ceil(68 * 1.2) if v else 946
        self.pie = self.y_subtitulo - 18 if v else 912
        self.y_nota = None if v else 660

    def y_fuente(self, renglones: int) -> int:
        """La fuente: en vertical va al pie de la gráfica, y con un renglón menos la gráfica gana ese alto."""
        return self.pie - 16 - math.ceil(renglones * 43.2) if self.v else 790

    def piso(self, fuente: int) -> int:
        """Lo último que puede ocupar una gráfica o su nota, con una fuente de `fuente` renglones debajo."""
        return (self.y_fuente(fuente) - 20 if fuente else self.pie - 28) if self.v else 886


def _colores(tramos: list) -> dict[str, int]:
    """Un color por protagonista en todo el video: el mismo país es del mismo color en cada gráfica que lo resalta."""
    de: dict[str, int] = {}
    for tr in tramos:
        g = tr[0]["g"]
        if g["forma"] == "duelo":
            de.setdefault(g["lados"][0], 0)
            de.setdefault(g["lados"][1], 1)
    for tr in tramos:
        g = tr[0]["g"]
        suyos = [] if g["forma"] in ("duelo", "mapa") else g.get("resalta") or ([g["fila"]] if g.get("fila") else [f["id"] for f in g["filas"]] if forma_de(g) else [])
        usados = {de[x] for x in suyos if x in de}
        for x in suyos:
            if x not in de:
                de[x] = next((c for c in range(3) if c not in usados), 0)
                usados.add(de[x])
    return de


def _justa(html: str, texto: str, hueco: tuple) -> str:
    """Un texto de `_bloque` tan ancho como lo que dice: su fondo no tapa más escena que la que hace falta (28, sus orillas)."""
    return html.replace(f"width:{hueco[0]}px", f"width:{letras.justo(texto, hueco, 'inter-700') + 28}px", 1)


def _firme(html: str, texto: str, hueco: tuple, fuente: str, minima: float) -> str:
    """Un título de `_bloque` con el ancho que le asegura los renglones medidos: lo de debajo se colocó con ellos."""
    return html.replace(f"width:{hueco[0]}px", f"width:{letras.firme(texto, hueco, fuente, minima)}px", 1)


def _rotula(html: str, clave: str, entra: bool) -> str:
    """Un titular del aspecto mundo: cada renglón con su fondo, y la clave, que se pinta del color del video después de entrar."""
    # Las orillas del fondo también ocupan renglón: sin sumarlas, el navegador partiría donde no se midió.
    tam = float(re.search(r"font-size:([\d.]+)px", html)[1])
    html = re.sub(r"width:(\d+)px", lambda m: f"width:{int(m[1]) + math.ceil(tam * (2 * letras.ORILLA + 0.1))}px", html, count=1)
    abre, cierra = html.index(">") + 1, html.rindex("</div>")
    dentro = html[abre:cierra]
    va, pinta = (' data-entra="corre 0 11"', ' data-entra="pinta 9 9"') if entra else ("", "")
    if clave:
        dentro = dentro.replace(esc(clave), f'<span class="da-clave"{pinta}>{esc(clave)}</span>', 1)
    return f'{html[:abre]}<span class="da-r"{va}>{dentro}</span>{html[cierra:]}'


def forma_de(g: dict) -> bool:
    """Si es una comparación del aspecto mundo: cada grupo lleva su color."""
    return g["forma"] in ("grupos", "escala")


def _pinta(ids: list[str], de: dict[str, int]) -> dict[str, int]:
    """Los colores de una gráfica: los del video, y si dos chocan en ella, uno libre para el segundo."""
    fuera: dict[str, int] = {}
    for x in ids:
        c = de.get(x, 0)
        if c in fuera.values():
            c = next((n for n in range(3) if n not in fuera.values()), c)
        fuera[x] = c
    return fuera


def _enteros(filas: list[dict], t: dict, ps: list[int]) -> list[dict]:
    """Cómo se escriben las cifras de una lista en cada periodo: sin decimales si ninguna de ellas los tiene, y si alguna los
    tiene, todas con los mismos, para que se comparen de un vistazo."""
    enteras = lambda p: all(f["valores"][p] is None or float(f["valores"][p]).is_integer() for f in filas)
    return [{**t, "decimales": 0} if enteras(p) else t for p in ps]


def _fila(f: dict, t: dict, color: int, ps: list[int], juntas: list[dict] | None = None) -> dict:
    """Una fila de la gráfica. `juntas`: el formato de cada periodo si sus cifras se leen en columna; si no, cada una el suyo."""
    vs = [f["valores"][p] for p in ps]
    de = juntas or [T.limpio(v, t) for v in vs]
    return {"id": f["id"], "color": color, "valores": vs, "textos": [None if v is None else T.escribe(v, q) for v, q in zip(vs, de)]}


def _sola(g: dict) -> str:
    v = T.fila(g["tabla"], g["fila"])["valores"][g["p"]]
    return T.escribe(v, T.limpio(v, g["tabla"]))


def _corre(tramo: list, momentos: list, desde: int, ultimo: int, entra: int) -> list[dict]:
    """Las marcas de un tiempo que corre: a qué periodo llega en cada momento. Sin metas, hasta el último de un tirón."""
    f0, f1 = momentos[0][0], momentos[-1][1]
    marcas = [{"f": f0, "p": desde}, {"f": f0 + entra, "p": desde}]
    metas = [mo.get("meta") for mo in tramo]
    if all(m is None for m in metas):
        return [*marcas, {"f": max(f0 + entra + 10, f1 - 36), "p": ultimo}]
    p = desde
    for k, (m, (a, b)) in enumerate(zip(metas, momentos)):
        if m is None or m == p:
            continue
        sale = max(a, marcas[-1]["f"])
        if sale > marcas[-1]["f"]:
            marcas.append({"f": sale, "p": p})
        marcas.append({"f": max(sale + 10, b - (36 if k == len(metas) - 1 else 8)), "p": m})
        p = m
    return marcas


def _avanza(tramo: list, momentos: list, n: int, entra: int) -> list[tuple[int, int]]:
    """Cuándo aparece cada cosa de una lista que se cuenta de una en una (los tamaños, las rondas): (cuadro, cuántas van)."""
    metas = [None if mo.get("meta") is None else mo["meta"] + 1 for mo in tramo]
    if all(m is None for m in metas):
        metas = [n] + [None] * (len(tramo) - 1)
        momentos = [(momentos[0][0], momentos[-1][1])] + momentos[1:]
    elif metas[0] is None:
        metas[0] = 1
    if metas[-1] is None and max(m or 0 for m in metas) < n:
        metas[-1] = n
    fuera, va = [], 0
    for m, (a, b) in zip(metas, momentos):
        if m is None or m <= va:
            continue
        inicio = a + (entra if not fuera else 0)
        paso = (b - 24 - inicio) / (m - va)
        fuera += [(round(inicio + j * paso), va + j + 1) for j in range(m - va)]
        va = m
    return fuera


def _reencuadra(claves: list[dict], f1: int, otra) -> list[dict]:
    """Las claves con encuadres de más donde uno se queda más de `QUIETO` segundos: `otra(clave, f, n)` da el que alterna."""
    fuera = []
    for k, c in enumerate(claves):
        fin = claves[k + 1]["f"] if k + 1 < len(claves) else f1
        fuera.append(c)
        veces = math.ceil((fin - c["f"]) / (QUIETO * FPS)) - 1
        for n in range(1, veces + 1):
            f = round(c["f"] + (fin - c["f"]) * n / (veces + 1))
            nueva = otra(c, f, fin) if n % 2 else {x: v for x, v in c.items() if x != "f"}
            if nueva is not None:
                fuera.append({**nueva, "f": f})
    return fuera


def _dichos(nombres: dict[str, str], subs: list, f0: int, f1: int) -> list[tuple[int, str]]:
    """Cuándo nombra la voz a cada uno, con su nombre entero: (cuadro, id), en orden."""
    llano = lambda t: re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", t.lower()))
    voz = [(F(a), w) for a, _, t in subs if f0 <= F(a) < f1 and (w := llano(t))]
    fuera = []
    for x, nombre in nombres.items():
        suyo = [w for t in nombre.split() if (w := llano(t))]
        fuera += [(voz[i][0], x) for i in range(len(voz) - len(suyo) + 1) if suyo and [w for _, w in voz[i:i + len(suyo)]] == suyo]
    return sorted(fuera)


def _p_en(marcas: list[dict], f: int) -> float:
    if f <= marcas[0]["f"]:
        return marcas[0]["p"]
    for a, b in zip(marcas, marcas[1:]):
        if f <= b["f"]:
            return b["p"] if b["f"] == a["f"] else a["p"] + (b["p"] - a["p"]) * (f - a["f"]) / (b["f"] - a["f"])
    return marcas[-1]["p"]


def _al_decirse(marcas: list[dict], periodos: list[str], subs: list) -> list[dict]:
    """Las marcas, llegando a cada periodo que nombra la voz cuando lo dice, si el tiempo va hacia él y le da para correr."""
    fuera = [marcas[0]]
    dichos = _dichos({str(i): x for i, x in enumerate(periodos)}, subs, marcas[0]["f"], marcas[-1]["f"])
    for b in marcas[1:]:
        for f, i in dichos:
            a, q = fuera[-1], {"f": f + 6, "p": int(i)}
            corre = lambda x, y: y["f"] - x["f"] >= 6 * (y["p"] - x["p"])
            if a["p"] < q["p"] < b["p"] and a["f"] < q["f"] < b["f"] and corre(a, q) and corre(q, b):
                fuera.append(q)
        fuera.append(b)
    return fuera


def _redondo(v: float) -> float:
    """Con dos cifras: los cortes de la leyenda del mapa."""
    return float(f"{v:.2g}")


def _cortes(vs: list[float]) -> tuple[list[float], bool]:
    """Dónde cambia de color el mapa: cinco grupos parecidos en tamaño, o a los dos lados de cero si hay negativos."""
    if min(vs) < 0 < max(vs):
        a = sorted(abs(v) for v in vs)
        x, y = _redondo(a[len(a) // 3]), _redondo(a[2 * len(a) // 3])
        return ([-y, -x, x, y] if 0 < x < y else [-_redondo(a[-1] / 2) or -1, 0, 0, _redondo(a[-1] / 2) or 1]), True
    o = sorted(vs)
    return sorted({_redondo(o[min(len(o) - 1, len(o) * k // 5)]) for k in range(1, 5)} - {o[0]}), False


def _grafica(tramo, momentos, n, m: Mesa, zona: dict, de, fijos, rotulos: dict, paises: dict, golpes: list,
             subs: list) -> dict | None:
    """La gráfica de un tramo, si lleva."""
    g = tramo[0]["g"]
    forma = g["forma"]
    f0, f1 = momentos[0][0], momentos[-1][1]
    t = g.get("tabla")
    formato = {"dec": t["decimales"] if t else 0, "miles": ",", "coma": ".", "antes": t["antes"] if t else "", "despues": t["despues"] if t else ""}
    base = {"id": f"g{n + 1}", "forma": forma, "f0": f0, "f1": f1, "zona": zona, "vertical": m.v, "formato": formato,
            "periodos": [], "marcas": [{"f": f0, "p": 0}], "filas": []}
    if forma == "tarjeta" and not t:
        return None
    p = g.get("p", 0)
    golpe = lambda f, s="click_1", v=0.07: golpes.append((f / FPS, s, v))

    if forma in ("ranking", "linea") and g["corre"]:
        ps = list(range(len(t["periodos"])))
        base["marcas"] = _corre(tramo, momentos, g["desde"], ps[-1], 26 if forma == "ranking" else 14)
        base["periodos"] = t["periodos"]
        if forma == "linea":
            base["marcas"] = _al_decirse(base["marcas"], t["periodos"], subs)
    else:
        ps = [p]
    nombres = {f"fila:{f['id']}": f["nombre"] for f in g.get("filas", [])}

    if forma == "ranking":
        alcance = base["marcas"][-1]["p"] if g["corre"] else 0
        filas = [f for f in g["filas"] if any(f["valores"][q] is not None for q in ps)]
        orden = sorted((f for f in filas if f["valores"][ps[alcance]] is not None), key=lambda f: f["valores"][ps[alcance]], reverse=g["orden"] == "mayor")
        color = _pinta(g["resalta"] or [f["id"] for f in orden[:1]], de)
        base |= {"filas": [_fila(f, t, color.get(f["id"], -1), ps, _enteros(filas, t, ps)) for f in filas], "visibles": min(g["cuantas"], len(filas)), "orden": g["orden"]}
        claves = [{"f": f0}]
        for mo, (a, _) in zip(tramo[1:] if len(tramo) > 1 else [], momentos[1:]):
            claves.append({"f": a, **({"foco": mo["enfoca"]} if mo.get("enfoca") else {})})
        if tramo[0].get("enfoca"):
            claves[0]["foco"] = tramo[0]["enfoca"]
        if not g["corre"] and base["visibles"] < len(filas) and not claves[0].get("foco"):
            # Más filas que huecos: la lista pasa entera, de la última a la primera, antes de fijarse en nadie.
            hasta = claves[1]["f"] if len(claves) > 1 else f1
            # La que abre el video se mueve casi desde el primer cuadro.
            sale = f0 + (30 if f0 else 10)
            base["desliza"] = [sale, max(f0 + 60, min(hasta - 45, sale + 24 * len(filas)))]
            claves = [claves[0], *([{"f": base["desliza"][1] + 45}] if hasta - base["desliza"][1] > 90 else []), *claves[1:]]
        cerca = [f["id"] for f in orden[:max(3, math.ceil(base["visibles"] / 2))]]
        cerca += [x for x in g["resalta"] if x not in cerca]
        if len(cerca) < base["visibles"]:
            pasa = base.get("desliza", [0, 0])[1]
            # Con los datos corriendo no se acerca a nadie: escondería a la que va primera en ese momento.
            corre = lambda f: _p_en(base["marcas"], f - 1) != _p_en(base["marcas"], f + 1)
            claves = _reencuadra(claves, f1, lambda c, f, fin: None if f < pasa or corre(f) else {} if c.get("foco") else {"foco": cerca})
        base["claves"] = claves
        for f in base["filas"]:
            rotulos[f"fila:{f['id']}"] = nombres[f"fila:{f['id']}"]

    elif forma == "linea":
        color = _pinta(g["resalta"], de)
        a = T.anios(t["periodos"])
        base |= {"filas": [_fila(f, t, color.get(f["id"], -1), ps) for f in g["filas"]], "xs": a or ps,
                 "eventos": [{"p": e["p"]} for e in g["eventos"]]}
        todo = [g["desde"], base["marcas"][-1]["p"]]
        claves = []
        for mo, (ini, _) in zip(tramo, momentos):
            claves.append({"f": ini, "d": mo.get("ventana") or todo, **({"foco": mo["enfoca"]} if mo.get("enfoca") else {})})

        def cerca_de_la_punta(c, f, fin):
            i0, i1 = c["d"]
            if i1 - i0 < 6:
                return None
            va, llega = _p_en(base["marcas"], f), min(i1, math.ceil(_p_en(base["marcas"], fin)))
            d0 = max(i0, min(math.floor(va) - 2, llega - max(3, (i1 - i0) // 3)))
            return {**c, "d": [d0, llega]} if d0 > i0 or llega < i1 else None

        base["claves"] = _reencuadra(claves, f1, cerca_de_la_punta)
        for f in g["filas"]:
            if f["id"] in color:
                rotulos[f"fila:{f['id']}"] = f["nombre"]
        for i, e in enumerate(g["eventos"]):
            rotulos[f"evento:{i}"] = e["texto"]
            f = next((q for q in range(f0, f1) if _p_en(base["marcas"], q) >= e["p"]), None)
            if f is not None:
                golpe(f)

    elif forma == "tamanos":
        color = _pinta(g["resalta"] or [g["filas"][-1]["id"]], de)
        base |= {"figura": g["figura"], "filas": [_fila(f, t, color.get(f["id"], -1), ps) for f in g["filas"]]}
        base["claves"] = [{"f": f if k else f0, "n": c} for k, (f, c) in enumerate(_avanza(tramo, momentos, len(g["filas"]), 0))]
        for c in base["claves"][1:]:
            golpe(c["f"] + 6)
        rotulos.update(nombres)

    elif forma == "mapa":
        filas = g["filas"]
        vs = [f["valores"][p] for f in filas]
        cortes, divide = _cortes([v for v in vs if v is not None])
        clase = lambda v: -1 if v is None else sum(v >= c for c in cortes)
        corto = {**t, "decimales": max((T._decimales(c) for c in cortes), default=0)}
        w = lambda c: T.escribe(c, corto)
        base |= {"filas": [_fila(f, t, -1, ps, _enteros(filas, t, ps)) for f in filas], "clases": [clase(v) for v in vs], "divide": divide,
                 "leyenda": [f"< {w(cortes[0])}", *(f"≥ {w(c)}" for c in cortes)] if cortes else [w(vs[0])]}
        if not divide and len(cortes) < 4:
            # Con pocos países hay menos grupos: van a los tonos más fuertes, para que se distingan de la tierra.
            sube = 4 - len(cortes)
            base["leyenda"] = [""] * sube + base["leyenda"]
            base["clases"] = [c if c < 0 else c + sube for c in base["clases"]]
        # Se abre sobre los países con dato, no sobre el mundo entero.
        mundo = _caja([f["id"] for f, v in zip(filas, vs) if v is not None], paises)
        claves, va = [], g["resalta"]
        for mo, (ini, _) in zip(tramo, momentos):
            va = mo.get("enfoca") or va
            claves.append({"f": ini, "caja": _caja(mo["enfoca"], paises) if mo.get("enfoca") else mundo, "resalta": va})
        nombrados = sorted({x for c in claves for x in c["resalta"]})
        base["nombra"] = [{"f": f, "id": x} for f, x in _dichos({x: nombres[f"fila:{x}"] for x in nombrados}, subs, f0, f1)]
        # Mientras nombra a alguno, la cámara solo empuja: alejarse justo entonces lo escondería.
        nombra = lambda c, fin: fin - c["f"] <= 300 and any(c["f"] < q["f"] < fin for q in base["nombra"])
        base["claves"] = _reencuadra(claves, f1, lambda c, f, fin: None if nombra(c, fin) else {**c, "caja": mundo if c["caja"] != mundo else _caja(c["resalta"], paises)} if c["resalta"] else None)
        for x in nombrados:
            rotulos[f"fila:{x}"] = nombres[f"fila:{x}"]

    elif forma == "duelo":
        base["filas"], base["gana"] = [], []
        for k, r in enumerate(g["rondas"]):
            a, b = r["valores"]
            como = r["tabla"] if any(v is not None and not float(v).is_integer() for v in (a, b)) else {**r["tabla"], "decimales": 0}
            base["filas"].append({"id": f"r{k + 1}", "color": -1, "valores": [a, b],
                                  "textos": [None if v is None else T.escribe(v, como) for v in (a, b)]})
            base["gana"].append(-1 if a is None or b is None or a == b else int((b > a) == (r["gana"] == "mayor")))
            ya = f" ({r['tabla']['periodos'][r['p']]})" if r["tabla"]["periodos"] else ""
            rotulos[f"fila:r{k + 1}"] = f"{_medida(r['tabla'])}{ya}"
        for k, x in enumerate(g["lados"]):
            rotulos[f"lado:{k}"] = T.fila(g["rondas"][0]["tabla"], x)["nombre"]
        base["claves"] = [{"f": f, "ronda": c - 1} for f, c in _avanza(tramo, momentos, len(g["rondas"]), 14)]
        for c in base["claves"]:
            golpe(c["f"] + 26)

    elif forma == "partes":
        total, filas = g["total"], sorted(g["filas"], key=lambda f: -f["valores"][p])
        fijas = set(g["resalta"]) | {x for mo in tramo for x in mo.get("enfoca") or []}
        if len(filas) > 8:
            # Más de ocho partes no se leen: las más chicas van juntas, y se dice cuántas son.
            chicas = [f for f in reversed(filas) if f["id"] not in fijas][:len(filas) - 7]
            resto = {"id": "otros", "nombre": f"{fijos['otros']} ({len(chicas)})", "valores": {p: sum(f["valores"][p] for f in chicas)}}
            filas = [f for f in filas if f not in chicas] + [resto]
        color = _pinta(g["resalta"] or [filas[0]["id"]], de)
        partes = [f["valores"][p] / total for f in filas]
        ya_es_parte = "%" in t["unidad"] + t["despues"] or total == 100
        base |= {"filas": [_fila(f, t, color.get(f["id"], -1), ps, _enteros(filas, t, ps)) for f in filas],
                 "total": {"valor": sum(f["valores"][p] for f in filas), "texto": f"{fijos['total']}: {T.escribe(total, t)}"},
                 "porcientos": [""] * len(filas) if ya_es_parte else _porcientos(partes, fijos["por"]), "parte": f0 + 26}
        claves = [{"f": ini, **({"foco": mo["enfoca"][0]} if mo.get("enfoca") else {})} for mo, (ini, _) in zip(tramo, momentos)]
        lider = next(iter(color))
        # Cada parte sale de la columna cuando la voz la nombra, no antes.
        for f, x in _dichos({f["id"]: f["nombre"] for f in filas}, subs, f0 + 60, f1):
            antes = [c for c in claves if c["f"] <= f + 15][-1]
            if antes.get("foco") != x and f - antes["f"] >= 20:
                claves = sorted([*claves, {"f": f, "foco": x}], key=lambda c: c["f"])
        base["claves"] = _reencuadra(claves, f1, lambda c, f, fin: {} if c.get("foco") else {"foco": lider})
        golpe(f0 + 30, "swish_1", 0.04)
        rotulos.update({f"fila:{f['id']}": f["nombre"] for f in filas})

    elif forma == "cifra":
        con = [f for f in t["filas"] if f["valores"][p] is not None]
        if len(con) < 3:
            return None
        base |= {"forma": "tira", "filas": [_fila(f, t, de.get(f["id"], 0) if f["id"] == g["fila"] else -1, ps) for f in con]}
        orden = sorted(con, key=lambda f: f["valores"][p])
        for f in (orden[0], orden[-1]):
            rotulos[f"fila:{f['id']}"] = f["nombre"]

    elif forma == "tarjeta":
        con = sorted((f for f in t["filas"] if f["valores"][p] is not None and f["valores"][p] >= 0), key=lambda f: f["valores"][p])[-14:]
        if len(con) < 2:
            return None
        lider = (g.get("resalta") or [con[-1]["id"]])[0]
        base |= {"forma": "silueta", "filas": [_fila(f, t, de.get(lider, 0) if f["id"] == lider else -1, ps) for f in con]}
        return base
    return base


def _porcientos(partes: list[float], por: str) -> list[str]:
    """Los porcentajes de un total, todos con los mismos decimales: ninguno si son redondos o si no hay chicos."""
    dec = 0 if all(abs(x * 100 - round(x * 100)) < 0.05 or x >= 0.1 for x in partes) else 1
    return [("< 0.1" if 0 < x < 0.0005 else f"{x * 100:.{dec}f}") + por for x in partes]


def _caja(ids: list[str], paises: dict) -> list[float]:
    """El recuadro del mapa que enseña esos países con aire alrededor; nunca más cerca que un país mediano."""
    cs = [paises[x]["b"] for x in ids]
    x0, y0, x1, y1 = min(c[0] for c in cs), min(c[1] for c in cs), max(c[2] for c in cs), max(c[3] for c in cs)
    # El aire, de cada lado según lo suyo: en un mapa alto, el del alto dejaría mar a los dos lados.
    w, h = max(200, (x1 - x0) * 1.12), max(140, (y1 - y0) * 1.12)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    return [round(v, 1) for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)]


# En el mundo, lo que se queda la línea de lo que vale cada cosa y la de la fuente, en cuadros.


def _en_uno(unidad: str, t: dict, hueco: tuple) -> str:
    """Lo que se mide, en un renglón que se lea en el teléfono: completo si cabe grande y, si no, el título de la tabla."""
    return next((x for x in (unidad, t["titulo"], t["unidad"]) if letras.cabe(x, hueco[0], hueco[1], "inter-700", 1, letras.FIJA)[2]), unidad)


def _medida(t: dict) -> str:
    """Qué se mide y en qué: «Precio, pesos por kilo». Si el título ya dice la unidad («Kilómetros de ciclovía»), basta."""
    return t["titulo"] if t["unidad"].lower() in t["titulo"].lower() else f"{t['titulo']}, {t['unidad']}"


def fuentes(ts: list[dict], fijos: dict) -> str:
    vistas = list(dict.fromkeys(f"{t['fuente']} ({t['fecha']})" if t["fecha"] not in t["fuente"] else t["fuente"] for t in ts))
    linea_ = f"{fijos['fuente']}: {'; '.join(vistas)}"
    return f"{fijos['inventado']}. {linea_}" if any(t["inventado"] for t in ts) else linea_


def _renglones(texto: str, hueco: tuple, fuente: str, minima: float) -> int:
    return len(letras.cabe(texto, hueco[0], hueco[1], fuente, hueco[2], minima)[1]) if texto else 0


def _sin_solas(grupos: list, cabe) -> list:
    """Las líneas sin una palabra sola al final de la frase, si la de antes le puede dejar la suya."""
    for k in range(1, len(grupos)):
        ant, va = grupos[k - 1], grupos[k]
        if len(va) == 1 and len(ant) > 2 and not re.search(r"[.!?…:;]$", ant[-1][2]) and cabe([ant[-1], *va]):
            grupos[k - 1], grupos[k] = ant[:-1], [ant[-1], *va]
    return grupos


def _subtitulos(doc: dict, subs: list, m: Mesa, aspecto: str, pie: bool = True) -> None:
    fuente = letras.TITULAR[aspecto]
    # En un proyecto con la plantilla de antes, las líneas se parten como siempre: así casan con lo que cambió el Editor.
    tam, ancho = m.tam_subtitulo if pie else 56 if m.v else 52, 840 if m.v else 1300
    # `grupos_de_lineas` deja 120 px de margen y saca la letra del ancho que se le da: aquí, el de la columna del estilo.
    util = ancho + 120
    estilo = {"palabras": 5 if m.v else 8, "archivo": letras.ARCHIVO[fuente], "tam_v": tam / util, "tam_h": tam / util}
    x = 80 if m.v else (m.ancho - ancho) // 2
    grupos = grupos_de_lineas(subs, estilo, util, util * 2 if m.v else util // 2)
    if pie:
        grupos = _sin_solas(grupos, lambda g: letras.cabe(" ".join(w for *_, w in palabras_vistas(g)), ancho, tam, fuente, 1, 1.0)[2])
    for g in grupos:
        ps = palabras_vistas(g)
        f0, f1 = F(ps[0][0]), F(ps[-1][1])
        if f1 <= f0:
            continue
        tramos = [(F(a) - f0, max(F(b) - f0, F(a) - f0 + 1)) for a, b, _ in ps]
        spans = " ".join(f'<span class="w" id="w{len(doc["clips"])}-{k}" data-t="{a} {b}">{esc(w)}</span>'
                         for k, ((a, b), (_, _, w)) in enumerate(zip(tramos, ps)))
        _capa(doc, f0, min(f1, doc["duracion"]), f'<div class="da-karaoke" style="left:{x}px;width:{ancho}px;'
              f'top:{m.y_subtitulo}px;font-size:{tam}px"{d.caja(ancho, tam, letras.EM[fuente])}>{spans}</div>', "subtitulo", 60)


def componer(doc: dict, tramos: list, escenas: list[dict], subs: list, ancho: int, alto: int, total: float,
             paises: dict | None = None, pie: bool = True) -> tuple[dict, list]:
    """`pie`: si la plantilla del proyecto lo dibuja; las de antes no."""
    m = Mesa(ancho, alto)
    aspecto, idioma = doc.get("aspecto", "noche"), doc.get("idioma", "es-419")
    fijos, titular = FIJOS[idioma], letras.TITULAR[aspecto]
    fin = F(max([total] + [e["t1"] for e in escenas]))
    sale = {"titulo": str(doc.get("portada_titulo") or "Datos"), "fps": FPS, "ancho": ancho, "alto": alto, "duracion": fin,
            "css": (SKILL / "assets" / "tokens.css").read_text(encoding="utf-8"), "clips": [], "videos": [], "escenas": [],
            "audio": None, "aspecto": aspecto, "graficos": [], "letra": letras.de_graficas(), "paises": {},
            "textos": {"sinDato": fijos["sinDato"], "ejeDesde": fijos["ejeDesde"]}, "pie": m.pie, "cortes": []}
    en_mundo = aspecto == "mundo"
    if en_mundo:
        # El lugar llena el cuadro: no hay franja de subtítulos ni barridos, los planos cambian con un corte.
        sale["mundo"] = M.documento(doc)
        del sale["pie"]
    golpes: list = [(0.0, "impact_1", 0.06)]
    de = _colores(tramos)
    k, dicha = 0, ""
    for n, tramo in enumerate(tramos):
        momentos = []
        for mo in tramo:
            e = escenas[k]
            a, b = F(e["t0"]), min(fin, F(e["t1"]))
            momentos.append((a, max(b, a + 1)))
            sale["escenas"].append({"nombre": f"{k + 1}. {(mo['titulo'] or mo.get('texto') or mo['palabra'])[:48]}", "f0": a, "f1": max(b, a + 1)})
            k += 1
        g = tramo[0]["g"]
        forma = g["forma"]
        f0, f1 = momentos[0][0], momentos[-1][1]
        # Lo que abre el video ya está puesto en el primer cuadro: en horizontal no hay portada delante.
        entra = lambda e, desde=f0: e if desde else ""
        if n:
            golpes.append((f0 / FPS, "swish_1", 0.06))
            if not en_mundo:
                sale["cortes"].append(f0)
        ts = [r["tabla"] for r in g["rondas"]] if forma == "duelo" else [g["tabla"]] if g.get("tabla") else []
        corre = forma in ("ranking", "linea") and g["corre"]
        con_reloj = forma == "ranking" and corre
        # El título dura hasta el siguiente de su tramo; la nota, solo su momento.
        titulos = [(mo["titulo"], a) for mo, (a, _) in zip(tramo, momentos) if mo["titulo"]]
        titulo, minima_titulo = letras.hueco_titulo(m.v, con_reloj, en_mundo), letras.minima_titulo(m.v, con_reloj)
        if forma == "paisaje":
            titulo = letras.hueco_paisaje(m.v)
        caben = [letras.cabe(t, titulo[0], titulo[1], titular, titulo[2], minima_titulo) for t, _ in titulos]
        # Los títulos de un tramo comparten hueco, el del más alto: así la gráfica no se mueve al cambiar de uno a otro.
        titulo = (*titulo[:2], max((len(c[1]) for c in caben), default=1))
        fuente = fuentes(ts, fijos) if ts else ""
        hueco_fuente = letras.hueco_fuente_mundo(m.v) if en_mundo else letras.hueco_fuente(m.v)
        en_fuente = _renglones(fuente, hueco_fuente, "inter-700", letras.FIJA)
        # En el mundo, sobre el título va la fuente, en la orilla.
        y_titulo = m.arriba + (11 + 31 * max(1, en_fuente) if en_mundo and m.v and forma != "tarjeta" else 0)
        renglon = letras.RENGLON if en_mundo else 1.06
        bajo_titulo = y_titulo + max((round(len(c[1]) * c[0] * renglon) for c in caben), default=0)
        alto_fuente = round(en_fuente * hueco_fuente[1] * 1.2)
        # En el mundo la fuente va arriba, bajo lo que se mide: el pie queda libre para los subtítulos.
        arriba = en_mundo and m.v and forma != "tarjeta"
        piso = m.piso(0 if arriba else en_fuente)
        unidad = ""
        if ts and forma not in ("duelo", "tarjeta"):
            unidad = _medida(ts[0]) + (f" ({ts[0]['periodos'][g['p']]})" if not corre and ts[0]["periodos"] else "")
            if en_mundo and m.v:
                unidad = _en_uno(unidad, ts[0], letras.hueco_unidad(True, True))
        notas = max(_renglones(mo["nota"], letras.hueco_nota(m.v), "inter-700", letras.FIJA) for mo in tramo)
        reloj = {"x": 96, "y": 610, "tam": 150, "derecha": False, "pista": {"x": 96, "y": 640, "w": 500}}
        y_unidad = bajo_titulo + 20
        escala = M.dice_escala(g, idioma) if en_mundo else ""
        if escala and escala.lower() in tramo[0]["titulo"].lower():
            escala = ""  # ya lo dice el título
        if forma == "tarjeta":
            hueco = letras.hueco_apertura(tramo[0]["texto"], m.v) if en_mundo else letras.hueco_tarjeta(m.v)
            tam, renglones, _ = letras.cabe(tramo[0]["texto"], hueco[0], hueco[1], titular, hueco[2])
            alto_1 = len(renglones) * tam * renglon
            y_1 = m.arriba if m.v else round(max(130, (alto - 200 - alto_1) / 2))
            t_sub, r_sub, _ = letras.cabe(tramo[0]["sub"], *letras.hueco_sub(m.v)[:2], "inter-700", letras.hueco_sub(m.v)[2])
            y_2 = round(y_1 + alto_1 + 34)
            # Bajo el texto, lo que quede hasta la fuente para la silueta de la tabla.
            y_3 = round(y_2 + (len(r_sub) * t_sub * 1.25 + 50 if r_sub else 20))
            zona = {"x": 80, "y": y_3, "w": 840, "h": piso - y_3} if m.v else {"x": 1200, "y": 150, "w": 624, "h": piso - 150}
        elif m.v:
            if con_reloj:
                # El año, a la altura del título, y su pista bajo la unidad.
                bajo_titulo = max(bajo_titulo, m.arriba + 104)
            y_unidad = bajo_titulo + (22 if en_mundo else 14)
            y = y_unidad + round(_renglones(unidad, letras.hueco_unidad(True, en_mundo), "inter-700", letras.FIJA) * (46 if en_mundo else 43.2)) + 22
            if con_reloj:
                reloj = {"x": 920, "y": bajo_titulo - 8, "tam": 130, "derecha": True, "pista": {"x": 80, "y": y - 4, "w": 840}}
                y += 22
            zona = {"x": 80, "y": y, "w": 840, "h": piso - y - (round(notas * 43.2) + 24 if notas else 0)}
        else:
            zona = {"x": 668, "y": 96, "w": 1156, "h": piso - 96}
        y_escala = y_unidad + _renglones(unidad, letras.hueco_unidad(m.v, en_mundo), "inter-700", letras.FIJA) * ((46 if en_mundo else 38) if m.v else 36) + 10
        y_fuente = m.y_fuente(en_fuente)
        if arriba:
            y_fuente = m.arriba
        if en_mundo:
            # Lo que vale cada cosa se dice al principio, en el renglón de lo que se mide, y le deja su sitio.
            y_escala = y_unidad
        if en_mundo and forma in M.EN_ESCENA | {"tarjeta"}:
            # Con aire: nada de la escena toca un texto.
            zona |= {"y": zona["y"] + 14, "h": zona["h"] - 34}
        en_escena = en_mundo and forma in M.EN_ESCENA
        if en_escena and not m.v:
            # La fuente va en la columna de la izquierda: la escena baja hasta el subtítulo.
            zona = {"x": 656, "y": 64, "w": 1200, "h": m.y_subtitulo - 100}
        if forma == "cifra" and not en_escena:
            sola = tramo[0]["texto"] or _sola(g)
            y_cifra = zona["y"] if m.v else 130
            bajo_cifra = y_cifra + letras.cabe(sola, *letras.hueco_cifra(m.v)[:2], titular, 1, letras.CIFRA_MINIMA)[0]
            zona |= {"y": bajo_cifra, "h": piso - bajo_cifra}
        rotulos: dict[str, str] = {}
        graf = None if en_escena or (en_mundo and forma == "tarjeta") else _grafica(tramo, momentos, n, m, zona, de, fijos, rotulos, paises or {}, golpes, subs)
        if graf and con_reloj:
            graf["reloj"] = reloj
        if graf:
            # Los nombres de la gráfica, en una capa que no se ve: el Editor los cambia ahí y la gráfica los dibuja.
            graf["rotulos"] = _capa(sale, f0, f1, "<div>" + "".join(f'<span data-k="{esc(c)}">{esc(v)}</span>' for c, v in rotulos.items())
                                    + "</div>", "tarjeta", 5, "da-capa da-rotulos") if rotulos else ""
            sale["graficos"].append(graf)
            if forma == "mapa":
                sale["paises"] = paises

        if en_mundo:
            capa = ""
            if forma_de(g):
                for f in g["filas"]:
                    rotulos |= {f"fila:{f['id']}": f["nombre"], f"valor:{f['id']}": M.valor_de(f, g)}
                capa = _capa(sale, f0, f1, "<div>" + "".join(f'<span data-k="{esc(c)}">{esc(v)}</span>' for c, v in rotulos.items())
                             + "</div>", "tarjeta", 5, "da-capa da-rotulos")
            cajas = [[m.x, y_titulo, titulo[0], bajo_titulo - y_titulo]] if titulos else []
            if unidad or escala:
                alto_u = _renglones(unidad or escala, letras.hueco_unidad(m.v, en_mundo), "inter-700", letras.FIJA) * (46 if m.v else 36)
                cajas.append([m.x, y_unidad, letras.hueco_unidad(m.v, en_mundo)[0], alto_u])
            if forma == "tarjeta":
                cajas.append([m.x, y_1, hueco[0], y_3 - y_1])
            if fuente:
                cajas.append([m.x, y_fuente, hueco_fuente[0], alto_fuente])
            if notas:
                cajas.append([m.x, m.y_nota or piso - round(notas * 43.2), letras.hueco_nota(m.v)[0], round(notas * 43.2)])
            cajas.append([80 if m.v else 310, m.y_subtitulo, 840 if m.v else 1300, math.ceil(m.tam_subtitulo * 1.2)])
            color = _pinta([f["id"] for f in g["filas"]], de) if forma_de(g) else {}
            dichos = _dichos({f["id"]: f["nombre"] for f in g["filas"]}, subs, f0, f1) if forma in M.PUESTAS else []
            t = M.toma(g, tramo[0].get("texto") or "", idioma, [a for a, _ in momentos], f1, zona, cajas, m.v, sale["mundo"]["semilla"] + n, color, capa, tramo, dichos, n == len(tramos) - 1)
            se_van = {}
            if en_escena or g.get("gigante") and not (n and n == len(tramos) - 1):
                # Al irse el título, arriba queda un solo renglón.
                h_unidad = letras.hueco_unidad(m.v, True)
                renglon_u = [m.x, m.arriba, h_unidad[0], _renglones(unidad, h_unidad, "inter-700", letras.FIJA) * (46 if m.v else 36)] if unidad else None
                van = M.despeja(t, [a for _, a in titulos] or [f0], m.arriba + (70 if unidad else 10), renglon_u, m.v)
                se_van = dict(van)
            sale["mundo"]["tomas"].append(t)
            golpes += [(f / FPS, que, v) for f, que, v in M.golpes(t)]
            if escala:
                html = _bloque(escala, "da-escala", m.x, letras.hueco_unidad(m.v, en_mundo), "inter-700", entra("aparece 0 12"), y=y_escala, minima=letras.FIJA)[0]
                _capa(sale, f0, se_van.get(f0, f1), _justa(html, escala, letras.hueco_unidad(m.v, en_mundo)), "texto", 20)
        if forma == "tarjeta":
            html, _ = _bloque(tramo[0]["texto"], "da-tarjeta-1", m.x, hueco, titular, "" if en_mundo else entra("sube 0 14"), y=y_1)
            if en_mundo:
                html = _firme(html, tramo[0]["texto"], hueco, titular, letras.MINIMA)
                html = _rotula(html, tramo[0].get("destaca", ""), bool(f0))
            else:
                html = html.replace(f"width:{hueco[0]}px", f"width:{letras.holgado(tramo[0]['texto'], hueco, titular, letras.MINIMA)}px", 1)
            if tramo[0]["sub"]:
                # En la que cierra, lo que se le dice a quien mira llega cuando la silueta ya creció.
                tarda = min(60, (f1 - f0) // 3) if f1 >= fin - 1 else 8
                html += _bloque(tramo[0]["sub"], "da-tarjeta-2", m.x, letras.hueco_sub(m.v), "inter-700", entra(f"sube {tarda} 14"), y=y_2)[0]
            # La pregunta que cierra se queda hasta el final.
            _capa(sale, f0, f1 if n == len(tramos) - 1 or not en_mundo else se_van.get(f0, f1), html, "tarjeta", 20)
        for i, (texto, a) in enumerate(titulos):
            html, _ = _bloque(texto, "da-titulo", m.x, titulo, titular, "sube 0 14" if a and not en_mundo else "", y=y_titulo, minima=minima_titulo)
            if en_mundo:
                html = _rotula(_firme(html, texto, titulo, titular, minima_titulo), next(mo["destaca"] for mo in tramo if mo["titulo"] == texto), bool(a))
            else:
                html = html.replace(f"width:{titulo[0]}px", f"width:{letras.holgado(texto, titulo, titular, minima_titulo)}px", 1)
            _capa(sale, a, min(se_van.get(a, f1) if en_mundo else f1, titulos[i + 1][1] if i + 1 < len(titulos) else f1), html, "titular", 20)
        for mo, (a, b) in zip(tramo, momentos):
            if mo["nota"]:
                _capa(sale, a, b, _bloque(mo["nota"], "da-nota", m.x, letras.hueco_nota(m.v), "inter-700", "sube 10 14" if a else "", y=m.y_nota or piso - round(notas * 43.2), minima=letras.FIJA, sale=5 if b < f1 else 0)[0], "texto", 20)
        if unidad:
            # En el mundo, bajo el título mientras está (si ahí no va la escala) y, cuando se va, en su sitio.
            donde = [(f0, f1, y_unidad)]
            if en_mundo and se_van:
                van = sorted(se_van.items())
                libres = [(b, van[i + 1][0] if i + 1 < len(van) else f1, m.arriba) for i, (_, b) in enumerate(van)]
                donde = [q for q in [*([] if escala else [(a, b, y_unidad) for a, b in van]), *libres] if q[1] - q[0] > 6]
            for a, b, y_u in donde:
                html = _bloque(unidad, "da-unidad", m.x, letras.hueco_unidad(m.v, en_mundo), "inter-700", entra("aparece 0 12") if a == f0 else "", y=y_u, minima=letras.FIJA)[0]
                if en_mundo:
                    html = _justa(html, unidad, letras.hueco_unidad(m.v, en_mundo))
                _capa(sale, a, b, html, "texto", 20)
        # En el mundo, la fuente se dice una vez por dato: al entrar cada uno.
        if ts and not (en_mundo and fuente == dicha):
            html = _bloque(fuente, "da-fuente", m.x, hueco_fuente, "inter-700", entra("aparece 0 8"), y=y_fuente, minima=letras.FIJA)[0]
            if en_mundo:
                # Su fondo llega hasta donde llega el texto, y no tapa la escena.
                html, dicha = _justa(html, fuente, hueco_fuente), fuente
            _capa(sale, f0, se_van.get(f0, f1) if en_mundo else f1, html, "texto", 20)
        if forma == "cifra" and not en_escena:
            html, _ = _bloque(sola, "da-cifra", zona["x"], letras.hueco_cifra(m.v), titular, entra("crece 0 12"), y=y_cifra, color=de.get(g["fila"], 0), extra=' data-cuenta="-2 24"' if f0 else "", minima=letras.CIFRA_MINIMA)
            _capa(sale, f0, f1, html, "tarjeta", 20)
            golpes.append(((f0 + 34) / FPS, "click_1", 0.1))
    _subtitulos(sale, subs, m, aspecto, pie)
    if en_mundo:
        M.reparte_primeros(sale["mundo"])
    sale["portada"] = _portada(doc, tramos, titular)
    if en_mundo:
        clave = next((tr[0]["destaca"] for tr in tramos if tr[0].get("destaca")), "")
        if clave and clave in sale["portada"]["titulo"]:
            sale["portada"]["clave"] = clave
        sale["portada"]["mundo"] = M.de_portada(sale["mundo"], sale["mundo"]["tomas"], m.v)
    return sale, sorted(golpes)


def _a_lo_grande(texto: str, ancho: int, alto: int, tope: int, fuente: str) -> tuple[int, list[str]]:
    """La letra más grande que entra en su hueco; con menos renglones si casi no pierde, para no dejar un «La» solo."""
    van = [r for r in (letras.cabe(texto, ancho, min(tope, alto // n), fuente, n, 0.4) for n in (1, 2, 3, 4)) if r[2]]
    mayor = max((r[0] for r in van), default=0)
    if not van:
        return letras.cabe(texto, ancho, alto // 4, fuente, 4)[:2]
    return next(r[:2] for r in van if r[0] >= mayor * 0.82)


def _portada(doc: dict, tramos: list, titular: str) -> dict:
    """La portada: el título a lo grande y las barras de la primera tabla del video, con su protagonista."""
    titulo = " ".join(str(doc["portada_titulo"]).split())
    # En el mundo cada renglón lleva su fondo: pide orillas y más alto.
    (w, h), (w_h, h_h) = ((690, 450), (540, 500)) if doc.get("aspecto") == "mundo" else ((740, 540), (600, 600))
    tam, renglones = _a_lo_grande(titulo, w, h, 230, titular)
    tam_h, renglones_h = _a_lo_grande(titulo, w_h, h_h, 150, titular)
    vs, lider = [0.35, 0.5, 0.62, 0.8, 1.0], 4
    for tr in tramos:
        g = tr[0]["g"]
        t = g.get("tabla")
        if not t or g["forma"] in ("tarjeta", "mapa"):
            continue
        p = tr[-1].get("meta") if g["forma"] in ("ranking", "linea") and tr[-1].get("meta") is not None else g["p"]
        con = sorted(((f["valores"][p], f["id"]) for f in t["filas"] if (f["valores"][p] or 0) > 0), key=lambda v: v[0])[-6:]
        if len(con) >= 3:
            vs = [max(0.02, round(v / con[-1][0], 4)) for v, _ in con]
            ids = [x for _, x in con]
            lider = next((ids.index(x) for x in [*g.get("resalta", []), g.get("fila")] if x in ids), len(ids) - 1)
            break
    return {"titulo": titulo, "tam": tam, "renglones": renglones, "tamH": tam_h, "renglonesH": renglones_h, "valores": vs, "lider": lider}
