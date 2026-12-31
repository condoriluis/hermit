"""Los subtítulos que escribe un estilo, sin render: los dibuja su propio director con una voz inventada.

    python estilos.py <estilo> <vertical|horizontal> <segmentos en JSON>

Imprime cada línea con sus palabras (texto, inicio, fin), lo que mide y lo que puede medir, en px.
"""
import json
import re
import sys
from html import unescape
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[2] / "skills"
sys.path.insert(0, str(SKILLS / "video-base" / "scripts"))
from anchos_fuentes import ARCHIVOS  # noqa: E402
from comp import Comp  # noqa: E402
from medidas import mide  # noqa: E402
from subtitulos import ESTILOS, FUENTES, ass, grupos_de_lineas, palabras_tiempo  # noqa: E402

CAPAS = {"mapas-animados": ("atlas", "noche", "cartel"), "por-dentro": ("estudio", "lamina", "cristal")}
estilo, formato, segmentos = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
W, H = (1080, 1920) if formato == "vertical" else (1920, 1080)
v = formato == "vertical"
total = segmentos[-1]["end"] + 1
c = Comp(total, W, H, cid="x", editables=True)
dichas = palabras_tiempo(segmentos, 0.0)
mayusculas = [(a, b, t.upper()) for a, b, t in dichas]


def de(skill: str, modulo: str, carpeta: str = "components"):
    sys.path.insert(0, str(SKILLS / skill / carpeta))
    return __import__(modulo)


def de_capas(capas: list[dict], archivo: str) -> list[dict]:
    """Las líneas de unas capas de subtítulo, medidas con la letra y la caja que declaran."""
    fuera = []
    for x in capas:
        ancho, tam = map(float, re.search(r'data-caja="([\d.]+) ([\d.]+)', x["html"]).groups())
        palabras = [unescape(t) for t in re.findall(r"<span(?: class=\"\w*\")?(?: id=\"[\w-]+\")?(?: data-t=\"[^\"]*\")?>([^<]*)</span>", x["html"])]
        fuera.append(linea(palabras, archivo, tam, ancho))
    return fuera


def linea(palabras: list[str], archivo: str, tam: float, cabe: float) -> dict:
    letra = next(k for k, f in ARCHIVOS.items() if f == archivo)
    return {"palabras": palabras, "mide": round(mide(" ".join(palabras), tam, letra), 1), "cabe": cabe}


def editor(subs: list[dict], archivo: str, tam: float, cabe: float, mayus: bool = False) -> list[dict]:
    """Las líneas medidas palabra a palabra (`subtitulos[]`), que son también las que cambia el Editor."""
    fuera = []
    for s in subs:
        assert s["texto"] == " ".join(p["t"] for p in s["palabras"]), s
        fuera.append(linea([p["t"].upper() if mayus else p["t"] for p in s["palabras"]], archivo, tam, cabe))
    return fuera


def base(nombre: str) -> list[dict]:
    from unir import _em_libass  # libass mide la letra por su alto de Windows

    e = ESTILOS[nombre]
    tam = round(W * e["tam_v" if v else "tam_h"]) * _em_libass(FUENTES / e["archivo"])
    dichos = [x for x in ass(dichas, e, W, H).splitlines() if x.startswith("Dialogue:")]
    return [linea(re.sub(r"\{[^}]*\}", "", x.split(",,", 1)[1].split(",", 4)[-1]).split(" "), e["archivo"], tam, W - 120) for x in dichos]


def propio() -> list[dict]:
    d = de("video-propio", "director")
    tema = "cartel" if "cartel" in d.temas.LETRAS else next(iter(d.temas.LETRAS))
    datos = {"ancho": W, "alto": H, "escenas": [], "duracion": total * 30}
    r = d.subtitular({"tema": tema}, datos, (None, segmentos), [])
    return editor(r["lineas"], d.temas.LETRAS[tema]["rotulo"]["archivo"], r["letra"], 840 if v else 1400)


def propio_de_antes() -> list[dict]:
    h = de("video-propio", "hacer", "scripts")
    from unir import _em_libass

    h.oir, h.resolver = lambda _voz: segmentos, lambda _r: Path(__file__)
    r = h.preparar_subtitulos({"voz": "voz.wav"}, {"ancho": W, "alto": H, "fps": 30, "escenas": [], "duracion": total * 30})
    e = ESTILOS["propio"]
    return editor(r["lineas"], e["archivo"], r["letra"] * _em_libass(FUENTES / e["archivo"]), W - 120)


def clips() -> list[dict]:
    h, e = de("video-clips", "hacer", "scripts"), ESTILOS["archivo"]
    doc = h.filas("uno", "", dichas, e, W, H, total, formato)
    return editor(doc["subtitulos"], e["archivo"], doc["subEstilo"]["tamano"], W - 120, mayus=True)


def crimen() -> list[dict]:
    e = ESTILOS["crimen"]
    de("video-crimen", "director").subtitulos(c, grupos_de_lineas(mayusculas, e, W, H), W, H)
    return de_capas(c.els, e["archivo"])


def expediente() -> list[dict]:
    d = de("video-crimen", "expediente")
    a = {"epoca": "carpeta" if "carpeta" in d.aspecto.EPOCAS else next(iter(d.aspecto.EPOCAS))}
    e = d.estilo_de_subtitulos(a)
    d.subtitulos(c, a, grupos_de_lineas(dichas, e, W, H), formato, [])
    return de_capas(c.els, e["archivo"])


def top() -> list[dict]:
    e = {**ESTILOS["top"], "mayusculas": True}
    de("video-top", "director").subtitulos(c, grupos_de_lineas(dichas, e, W, H), W, H)
    return de_capas(c.els, e["archivo"])


def puestos(mundo: str) -> list[dict]:
    d = de("video-top", "puestos")
    e = d.estilo_de_subtitulos({"mundo": mundo})
    d.subtitulos(c, {"mundo": mundo}, grupos_de_lineas(dichas, e, W, H), formato, [])
    return de_capas(c.els, e["archivo"])


def publicidad() -> list[dict]:
    e = {**ESTILOS["top"], "mayusculas": True}
    de("publicidad", "director").subtitulos(c, grupos_de_lineas(dichas, e, W, H), W, H)
    return de_capas(c.els, e["archivo"])


def anuncio() -> list[dict]:
    d = de("publicidad", "anuncio")
    r = d.Rodaje(Path.cwd(), formato, "tienda", {"nombre": "Marca", "color": "#c8102e"}, {}, total)
    d._subtitulos(r, segmentos, [{"t0": 0.0, "corte": total, "ve": "producto"}])
    return de_capas(r.c.els, d.aspecto.FUENTES[r.d["texto"]][0])


def collage() -> list[dict]:
    from types import SimpleNamespace

    d = de("reel-collage", "director")
    a = {"letra": "taller", "papel": "kraft"}
    e = d.estilo_de_subtitulos(a)
    arte = SimpleNamespace(p=d.aspecto.PAPELES["kraft"], dibujo=lambda *_: {"src": "x", "sombra": "x"})
    d.subtitulos(SimpleNamespace(c=c, arte=arte, formato=formato, a=a), grupos_de_lineas(dichas, e, W, H), W)
    return de_capas(c.els, e["archivo"])


def datos() -> list[dict]:
    d, doc = de("datos-animados", "director"), {"clips": [], "duracion": round(total * 30)}
    d._subtitulos(doc, dichas, d.Mesa(W, H), "noche")
    return de_capas(doc["clips"], d.letras.ARCHIVO[d.letras.TITULAR["noche"]])


def relato() -> list[dict]:
    d = de("video-reddit", "relato")
    e, medir = d.estilo_de_voz("frio", W, H)
    d.subtitulos(c, grupos_de_lineas(dichas, e, medir, H), "frio")
    return de_capas(c.els, e["archivo"])


def narrada() -> list[dict]:
    d = de("video-reddit", "escenas")
    e, medir = d.estilo_de_voz("frio", W, H)
    d.subtitulos(c, grupos_de_lineas(mayusculas, e, medir, H), "frio")
    return de_capas(c.els, e["archivo"])


def reddit() -> list[dict]:
    letra = round(min(W, H) * 0.072) * 1.08
    e = {**ESTILOS["varela"], "tam_v": letra / W, "tam_h": letra / W}
    de("video-reddit", "director").subtitulos(c, grupos_de_lineas(mayusculas, e, W, H), W, H)
    return de_capas(c.els, e["archivo"])


def historia() -> list[dict]:
    d = de("historia-real", "director")
    a = {"letra": "prensa"}
    e = d.estilo_de_subtitulos(a)
    d.subtitulos(c, a, grupos_de_lineas(dichas, e, W, H), formato)
    return de_capas(c.els, e["archivo"])


def politica() -> list[dict]:
    de("video-politica", "director").subtitulos(c, segmentos, W, H)
    return de_capas(c.els, "ArchivoBlack-Regular.ttf")


def analisis() -> list[dict]:
    d = de("video-politica", "analisis")
    letra = d.aspecto.DISENOS["presupuesto"]["subs"]
    d.subtitulos(c, d.lineas_de(dichas, formato, {"diseno": "presupuesto"}), formato, letra)
    return de_capas(c.els, d.aspecto.FUENTES[letra][0])


def en_capas(skill: str, aspecto: str) -> list[dict]:
    """Los estilos que pintan su mundo en un lienzo: su director, sin nada que contar."""
    d = de(skill, "director")
    leido = {"mapa": {}, "objeto": {"variables": {}}, "momentos": [], "planos": [], "formato": formato, "idioma": "es-419", "aspecto": aspecto}
    x = d._Director(leido, [{"t0": 0.0, "t1": total}], total) if skill == "mapas-animados" else d._Director(leido, {}, [], total, None)
    x.subtitulos(dichas)
    clips = x.doc["clips"] if skill == "mapas-animados" else x.clips
    letra = re.search(r'data-caja="[\d.]+ [\d.]+ ([\d.]+)', clips[0]["html"])[1]
    fuente = next(f for f, em in d.letras.EM.items() if str(d.d.EM[em]) == letra and f in d.letras.ASPECTOS[aspecto].values())
    return de_capas(clips, d.letras.ARCHIVO[fuente])


HACE = {
    **{f"base-{n}": lambda n=n: base(n) for n in ESTILOS},
    **{f"{s}-{a}": lambda s=s, a=a: en_capas(s, a) for s, aspectos in CAPAS.items() for a in aspectos},
    **{f"puestos-{m}": lambda m=m: puestos(m) for m in ("cartel", "lamina")},
    **{f.__name__: f for f in (propio, propio_de_antes, clips, crimen, expediente, top, publicidad, anuncio, collage, datos, relato, narrada,
                               reddit, historia, politica, analisis)},
}

if __name__ == "__main__":
    print(json.dumps(HACE[estilo]()))
