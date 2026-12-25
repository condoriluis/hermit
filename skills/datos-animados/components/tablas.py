"""tablas.py — los datos del video: `datos.json`, leído, comprobado y con sus cifras ya escritas.

    {"tablas": {"agua": {
        "titulo": "Agua por persona", "unidad": "litros al día",
        "fuente": "Instituto X", "url": "https://…", "fecha": "2024",
        "periodos": ["2000", "2010", "2020"],
        "filas": [{"id": "mx", "nombre": "México", "valores": [120, null, 131.5]}]}}}

Una tabla es una sola cosa medida en una sola unidad y de una sola fuente. Sin `periodos`, cada fila lleva `valor`. Un
dato que falta va en `null` y en pantalla se dice que falta: nunca se rellena. `inventado: true` marca los datos de
muestra, y entonces la línea de la fuente lo dice en todo el video.

Lo que está mal sale todo junto, en una frase que dice cómo arreglarlo (`leer` devuelve las tablas y los errores).
"""
import json
import math
import re
from pathlib import Path

ID = re.compile(r"[A-Za-z][A-Za-z0-9_]*\Z")
FILAS_MAX = 240
DECIMALES_MAX = 4


def escribe(v: float, t: dict) -> str:
    """Una cifra de la tabla como se ve en pantalla: 12,500.5, con el menos tipográfico. Igual que `escribe` de
    `plantilla/src/graficas.ts`, que escribe las de en medio."""
    n = f"{abs(v):,.{t['decimales']}f}"
    menos = "−" if v < 0 and float(n.replace(",", "")) != 0 else ""
    return f"{menos}{t['antes']}{n}{t['despues']}"


def decimales_de(t: dict, dichos: list) -> int:
    """Con cuántos decimales se escribe una tabla: los que traen sus cifras. El dinero, con dos o ninguno: 42.50, nunca 42.5."""
    dec = max(_decimales(v) for v in dichos)
    dinero = any(DINERO.search(str(t.get(k) or "")) for k in ("antes", "despues", "unidad"))
    return 2 if dec == 1 and dinero and not GRANDE.search(str(t["unidad"])) else dec


def limpio(v: float | None, t: dict) -> dict:
    """El formato para una cifra que va sola: un valor entero se escribe entero (97, no 97.0)."""
    return {**t, "decimales": 0} if v is not None and float(v).is_integer() else t


# Los millones de pesos sí van con un decimal: 1.2 millones.
GRANDE = re.compile(r"mill|miles|billo|billion|thousand", re.I)
# Una cantidad de dinero: por el signo que lleva o por su unidad.
DINERO = re.compile(r"[$€£¥₡₲₱₹]|\b(S/|Bs|USD|EUR|MXN|COP|ARS|CLP|PEN|BOB)|\b(pesos|d[oó]lares|euros|soles|bolivianos|bol[ií]vares|quetzales|"
                    r"lempiras|colones|guaran[ií]es|c[oó]rdobas|reales|yenes|dollars|pounds)\b", re.I)


def _decimales(v) -> int:
    s = repr(float(v))
    if "e" in s or "E" in s:
        s = f"{float(v):.12f}".rstrip("0")
    return len(s.split(".")[1].rstrip("0")) if "." in s else 0


def numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def anios(periodos: list[str]) -> list[int] | None:
    """Los periodos como años, si todos lo son; None si no (meses, jornadas, temporadas)."""
    return [int(p) for p in periodos] if periodos and all(re.fullmatch(r"\d{4}", p) for p in periodos) else None


def con_huecos(periodos: list[str]) -> list[str]:
    """Los periodos con los años que faltan en su sitio: si casi todos van de a uno (o de a cinco) y uno se salta, el que
    falta entra vacío, y en pantalla se ve que falta. Una serie de pasos distintos se queda como está."""
    a = anios(periodos)
    if not a or len(a) < 3:
        return periodos
    pasos = [y - x for x, y in zip(a, a[1:])]
    paso = min(pasos)
    regular = pasos.count(paso) * 2 >= len(pasos) and all(p % paso == 0 for p in pasos)
    return [str(y) for y in range(a[0], a[-1] + 1, paso)] if regular else periodos


def _tabla(tid: str, t: dict, errores: list[str]) -> dict | None:
    que = f"tabla «{tid}»"
    antes = len(errores)
    mal = lambda s: errores.append(f"{que}: {s}")
    if not ID.match(tid):
        mal("su nombre va con letras, números y guion bajo, y empieza por letra")
    if not isinstance(t, dict):
        mal("no es un objeto")
        return None
    inventado = t.get("inventado") is True
    pide = {"titulo": "qué mide", "unidad": "en qué se mide (litros, % de hogares, millones de personas)",
            "fecha": "de cuándo son los datos"}
    for campo, para in pide.items():
        if not str(t.get(campo) or "").strip():
            mal(f"falta `{campo}`: {para}")
    if not str(t.get("fuente") or "").strip():
        mal("falta `fuente`: de quién son los datos. Sin fuente no hay gráfica")
    if not inventado and not re.match(r"https?://\S+\.\S+", str(t.get("url") or "")):
        mal("falta `url`: la página donde se comprueban (https://…)")
    periodos = t.get("periodos")
    if periodos is not None:
        if not isinstance(periodos, list) or not periodos:
            mal("`periodos` es una lista (por ejemplo los años), o se quita")
            periodos = None
        else:
            periodos = [str(p).strip() for p in periodos]
            if len(set(periodos)) != len(periodos):
                mal("hay un periodo repetido")
            a = anios(periodos)
            if a and a != sorted(a):
                mal("los años van en orden, del más viejo al más nuevo")
    filas = t.get("filas")
    if not isinstance(filas, list) or len(filas) < 1:
        mal("falta `filas`: una lista, cada una con `id`, `nombre` y su valor")
        return None
    if len(filas) > FILAS_MAX:
        mal(f"tiene {len(filas)} filas; hasta {FILAS_MAX}")
    completos = con_huecos(periodos) if periodos and len(errores) == antes else periodos
    fuera, ids, nombres = [], set(), set()
    for i, f in enumerate(filas):
        cual = f"fila {i + 1}"
        if not isinstance(f, dict):
            mal(f"{cual}: no es un objeto")
            continue
        fid, nombre = str(f.get("id") or ""), " ".join(str(f.get("nombre") or "").split())
        if nombre:
            cual = f"fila «{nombre}»"
        if not ID.match(fid):
            mal(f"{cual}: su `id` va con letras, números y guion bajo, y empieza por letra")
        elif fid in ids:
            mal(f"{cual}: el id «{fid}» ya está")
        if not nombre:
            mal(f"{cual}: falta `nombre`")
        elif nombre in nombres:
            mal(f"{cual}: ese nombre ya está en otra fila")
        ids.add(fid)
        nombres.add(nombre)
        u = str(f.get("unidad") or "").strip()
        if u and u != str(t.get("unidad") or "").strip():
            mal(f"{cual}: está en «{u}» y la tabla en «{t.get('unidad')}». No se mezclan unidades: conviértela o hazle su tabla")
        vs = f.get("valores") if periodos else [f.get("valor")]
        if periodos and not isinstance(vs, list):
            mal(f"{cual}: con `periodos` lleva `valores`, uno por periodo (null si falta)")
            continue
        if periodos and len(vs) != len(periodos):
            mal(f"{cual}: tiene {len(vs)} valores y los periodos son {len(periodos)}: el que falta va en null")
            continue
        for k, v in enumerate(vs):
            if v is not None and not numero(v):
                donde = f" en {periodos[k]}" if periodos else ""
                mal(f"{cual}{donde}: {json.dumps(v, ensure_ascii=False)} no es un número. Va sin comas ni unidad (12500.5), y lo que falta, null")
        # Sin periodos, un null a propósito vale: el país sin dato del mapa se dibuja como tal.
        if all(v is None for v in vs) and (periodos or "valor" not in f):
            mal(f"{cual}: no tiene ningún dato")
        if completos != periodos:
            por = dict(zip(periodos, vs))
            vs = [por.get(p) for p in completos]
        fuera.append({"id": fid, "nombre": nombre, "valores": vs})
    if len(errores) > antes:
        return None
    dichos = [v for f in fuera for v in f["valores"] if v is not None]
    if not dichos:
        mal("no tiene ningún dato")
        return None
    dec = t.get("decimales")
    if dec is None:
        dec = decimales_de(t, dichos)
        if dec > DECIMALES_MAX:
            mal(f"hay cifras con {dec} decimales: redondéalas o pon `decimales`")
            return None
    elif not isinstance(dec, int) or isinstance(dec, bool) or not 0 <= dec <= DECIMALES_MAX:
        mal(f"`decimales` es un entero de 0 a {DECIMALES_MAX}")
        return None
    total = t.get("total")
    if total is not None and not (numero(total) and total > 0):
        mal("`total` es un número mayor que cero, o se quita")
        return None
    return {"id": tid, "titulo": str(t["titulo"]).strip(), "unidad": str(t["unidad"]).strip(),
            "fuente": str(t["fuente"]).strip(), "url": str(t.get("url") or "").strip(), "fecha": str(t["fecha"]).strip(),
            "periodos": completos or [], "filas": fuera, "decimales": dec, "antes": str(t.get("antes") or ""),
            "despues": str(t.get("despues") or ""), "total": total, "inventado": inventado}


def leer(proyecto: Path) -> tuple[dict[str, dict], list[str]]:
    """Las tablas de `datos.json` (por su id) y lo que está mal, sin parar en lo primero."""
    archivo = Path(proyecto) / "datos.json"
    if not archivo.exists():
        return {}, ["falta en la raíz del proyecto: los datos van antes que el guion"]
    try:
        doc = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        return {}, [f"no es JSON: {e}"]
    tablas = doc.get("tablas") if isinstance(doc, dict) else None
    if not isinstance(tablas, dict) or not tablas:
        return {}, ["lleva `tablas`: cada una con su título, su unidad, su fuente y sus filas"]
    errores: list[str] = []
    buenas = {tid: _tabla(tid, t, errores) for tid, t in tablas.items()}
    return {k: v for k, v in buenas.items() if v}, errores


def fila(t: dict, fid: str) -> dict | None:
    return next((f for f in t["filas"] if f["id"] == fid), None)


def lugar(t: dict, periodo) -> int:
    """El lugar de un periodo en la tabla (0 si no tiene periodos), o -1 si no está."""
    if not t["periodos"]:
        return 0
    p = str(periodo)
    return t["periodos"].index(p) if p in t["periodos"] else -1
