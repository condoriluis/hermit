"""cuidado.py — lo que se avisa antes de renderizar: nada de aquí cambia ni corta lo que dice el usuario.

    largo(words)            una grabación contra los 65 a 90 s: cuánto le sobra o le falta y qué frases podrían irse
    cifras(p, hecho)        lo que se dice con números contra lo que enseña la página que se ve, con su segundo
    ajeno(p)                el material de otros sin licencia, con los límites de `video-el-diff` (origen.py): corto, poco,
                            comentado por la voz y nunca al abrir
    capitulos(p, titulo)    los capítulos de un video largo, para `capitulos.txt`
"""
import importlib.util
import re
import sys
from functools import lru_cache
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[2]
sys.path.append(str(SKILLS / "video-base" / "scripts"))  # al final: esto lo importan los demás
sys.path.append(str(Path(__file__).resolve().parents[1] / "components"))
from capitulos import CAPITULO, YOUTUBE_MINIMO, capitulos_mal  # noqa: E402
from momentos import normal  # noqa: E402
from monetizar import SEGUNDOS  # noqa: E402
from numeros import iguales, numeros_de  # noqa: E402
from variedad import avisos  # noqa: E402

LARGO = 240.0  # desde aquí es un video largo: con capítulos, y se renderiza por partes
FRASES = 8  # cuántas frases se le proponen de una vez
RELLENO = {"bueno", "osea", "sea", "digamos", "basicamente", "literalmente", "obviamente", "entonces", "pues", "verdad", "realmente", "simplemente", "creo", "like",
           "basically", "actually", "literally", "honestly", "really"}
SOBRAN = {"el", "la", "los", "las", "un", "una", "de", "del", "que", "y", "o", "a", "en", "con", "por", "para", "se", "lo", "su", "es", "no", "me", "te", "mi", "tu", "al", "como", "mas",
          "pero", "si", "ya", "muy", "the", "a", "an", "of", "to", "and", "in", "is", "it", "that", "you", "i", "for", "on"}


# ---------- Cuánto dura ----------
def frases(words: list[dict]) -> list[dict]:
    """La grabación, frase por frase: {texto, a, b}."""
    fuera, van = [], []
    for w in words:
        van.append(w)
        if w["w"].rstrip().endswith((".", "?", "!", "…")):
            fuera.append(van)
            van = []
    if van:
        fuera.append(van)
    return [{"texto": " ".join(w["w"] for w in f), "a": f[0]["s"], "b": f[-1]["e"]} for f in fuera]


def podrian_irse(words: list[dict], sobran: float) -> list[dict]:
    """Las frases que menos se echarían de menos: las que repiten lo que ya se dice en otra o van llenas de muletillas. Nunca
    la primera, la última ni una con una cifra."""
    fs = frases(words)
    cosas = [{normal(w) for w in f["texto"].split()} - SOBRAN - {""} for f in fs]
    puntos = []
    for k, f in enumerate(fs):
        if k in (0, len(fs) - 1) or re.search(r"\d", f["texto"]) or numeros_de(f["texto"]) or not cosas[k]:
            continue
        otras = set().union(*(c for j, c in enumerate(cosas) if j != k))
        repite = len(cosas[k] & otras) / len(cosas[k])
        puntos.append((repite + 1.5 * len(cosas[k] & RELLENO) / len(cosas[k]), k))
    elegidas, van = [], 0.0
    for _, k in sorted(puntos, reverse=True):
        if van >= sobran:
            break
        elegidas.append(k)
        van += fs[k]["b"] - fs[k]["a"]
    return [fs[k] for k in sorted(elegidas)]


def largo(words: list[dict], vertical: bool = True) -> list[str]:
    """Lo que se le dice al usuario de cuánto dura su grabación. Vacío, si va de 65 a 90 s."""
    menos, mas = SEGUNDOS
    dura = words[-1]["e"] if words else 0
    if menos <= dura <= mas:
        return []
    if dura < menos:
        return [f"La grabación dura {dura:.0f} s: para 65 a 90 s faltan {menos - dura:.0f} (unas {round((menos - dura) * 2.8)} palabras más). Con lo que hay se hace igual; dilo antes de empezar"]
    sobra = dura - mas
    if dura >= LARGO:
        fuera = [f"La grabación dura {dura / 60:.1f} min: es un video largo. Va entero, con `capitulo` en el momento en que empieza cada parte (cada uno de "
                 f"{CAPITULO[0]:g} a {CAPITULO[1]:g} s) y deja `capitulos.txt` para YouTube"]
        return fuera + ([f"En vertical, uno de {menos:g} a {mas:g} s se ve entero más veces: pregunta si quiere también una parte sola"] if vertical else [])
    fuera = [f"La grabación dura {dura:.0f} s: para 65 a 90 s sobran {sobra:.0f}. No se corta nada solo: dile al usuario qué podría irse y que decida"]
    van = podrian_irse(words, sobra)
    for f in van[:FRASES]:
        fuera.append(f"  podría irse [{f['a']:.1f}–{f['b']:.1f} s] «{f['texto']}»")
    if len(van) > FRASES:
        fuera.append(f"  y {len(van) - FRASES} frases más que repiten lo mismo: ofrécele también elegir una sola parte")
    return fuera


# ---------- Lo que se dice contra lo que se ve ----------
def cifras(p: dict, hecho: dict, idioma: str = "es") -> list[str]:
    """Cada número que se dice mientras se ve una página, contra los números de esa página. Un aviso por cifra que no está."""
    from dibujos import llano
    suyo, idioma = idioma, "en" if str(idioma or "es").startswith("en") else "es-419"
    fuera = []
    for x in p["momentos"]:
        ve = x.get("ve")
        for id_ in [ve] if isinstance(ve, str) else ve or []:
            h = hecho.get(id_) or {}
            texto = h.get("texto")
            if h.get("tipo") not in ("pagina", "post") or not texto:
                continue
            hay = numeros_de(re.sub(r"[%°]", " ", llano(texto, suyo)), idioma)
            for n in numeros_de(" ".join(w for w, _, _ in x["palabras"]), idioma):
                if n["valor"] < 10 and not n["medida"] or any(iguales(v["valor"], n) for v in hay):
                    continue
                t = next((t for w, t, _ in x["palabras"] if normal(w) == normal(n["dicho"].split()[0])), x["t0"])
                enseña = ", ".join(dict.fromkeys(v["dicho"] for v in hay)) or "ninguna cifra"
                fuera.append(f"segundo {t:.1f}: se dice «{n['dicho']}» y la página que se ve («{id_}») enseña {enseña}. Lo dicho no se toca: busca la página que lo prueba o avisa al usuario")
    return fuera


# ---------- El material de otros ----------
@lru_cache(None)
def _origen():
    """Los límites de `video-el-diff`, los mismos y en un solo sitio. Su módulo pone su carpeta delante al importarse: se deja
    la ruta como estaba."""
    antes = list(sys.path)
    spec = importlib.util.spec_from_file_location("origen_de_el_diff", SKILLS / "video-el-diff" / "scripts" / "origen.py")
    mod = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(mod)
    finally:
        sys.path[:] = antes
    return mod


def es_ajeno(c: dict) -> str:
    """Por qué una cosa de `material` es de otros sin licencia, o nada. Las páginas y los posts son la prueba de lo que se dice; lo
    del disco es del usuario, si no dice otra cosa (`origen`)."""
    o = _origen()
    if c.get("licencia") and o.licencia_abierta(c["licencia"]):
        return ""
    if c.get("origen") == "ajeno":
        return "lo dice su `origen`"
    ref = str(c.get("clip") or c.get("foto") or "")
    if ref.startswith("yt:"):
        return "es un video de YouTube sin `licencia`"
    if ref.startswith("http"):
        return "viene de una web y no dice su `licencia`"
    return ""


def ajeno(p: dict) -> list[str]:
    o = _origen()
    salen = []
    for x in p["momentos"]:
        ve = x.get("ve")
        for id_ in [ve] if isinstance(ve, str) else ve or []:
            if por := es_ajeno(p["material"].get(id_) or {}):
                if salen and salen[-1]["id"] == id_ and x["t0"] - salen[-1]["b"] < 0.05:
                    salen[-1]["b"] = x["t1"]
                else:
                    salen.append({"id": id_, "por": por, "a": x["t0"], "b": x["t1"], "n": x["k"]})
    caben, fuera, antes = max(1, int(p["fin"] // o.AJENO_CADA)), [], None
    for n, s in enumerate(salen):
        que = f"«{s['id']}» ({s['a']:.1f} s) es material de otros sin licencia ({s['por']})"
        en_su_lugar = "pon en su lugar su `pagina` con la `marca`, algo de `buscar.py` o un `dibujo`"
        if s["n"] == 0 or s["a"] < o.APERTURA:
            fuera.append(f"{que} y sale al abrir: {en_su_lugar}")
        if s["b"] - s["a"] > o.AJENO_SEGUNDOS + 0.05:
            fuera.append(f"{que} y se queda {s['b'] - s['a']:.1f} s: son {o.AJENO_SEGUNDOS:g} como mucho, con tu voz comentándolo")
        if n >= caben or antes is not None and s["a"] - antes < o.AJENO_CADA:
            fuera.append(f"{que} y ya hay otro: uno cada dos minutos como mucho; {en_su_lugar}")
        else:
            antes = s["a"]
    return fuera


# ---------- Un video largo ----------
def entradas(p: dict) -> list[tuple[float, str]]:
    return [(x["t0"], str(x["capitulo"])) for x in p["momentos"] if x.get("capitulo")]


def capitulos(p: dict) -> tuple[list[str], list[str]]:
    """(errores, avisos) de los capítulos de lo que dura."""
    van = entradas(p)
    if p["fin"] < LARGO:
        return ([] if not van or p["fin"] >= 120 else ["`capitulo` es para un video largo (desde dos minutos): quítalo"]), []
    if len(van) < YOUTUBE_MINIMO:
        return [f"dura {p['fin'] / 60:.1f} min y lleva {len(van)} `capitulo`: pon uno en el momento en que empieza cada parte ({YOUTUBE_MINIMO} o más)"], []
    return [], capitulos_mal([t for t, _ in van], p["fin"], "medidos")


# ---------- Los videos de al lado ----------
def huella(m: dict) -> dict:
    """Cómo es un documental: su mirada y el orden de lo que se ve."""
    orden = []
    for x in m.get("momentos") or []:
        ve = x.get("ve")
        orden.append(x.get("forma") or ("lista" if isinstance(ve, list) else ve if ve in ("cara", "negro", "maquina", "dibujo") else "archivo") + ("+" if x.get("grande") or x.get("mega") else ""))
    return {"aspecto": m.get("aspecto"), "orden": orden}


def parecido(raiz: Path) -> list[str]:
    from miradas import ASPECTOS
    return avisos(raiz, "momentos.json", huella, ASPECTOS)
