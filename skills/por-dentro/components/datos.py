"""datos.py — `objeto.json` y `hechos.json`: el objeto que se abre y lo que se dice de él, cada cosa con su fuente.

`leer(raiz)` devuelve los dos normalizados y todos los errores de una vez. Nada sale en pantalla ni en la voz que no esté en
`hechos.json` (`respaldo` junta lo que sostiene, para `hechos.py` de video-base). SKILL.md y OBJETO.md dicen cómo se escriben.
"""
import json
import re
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "video-base" / "scripts"))  # al final: hacer.py importa este
from momentos import errores_mojibake, palabras_de  # noqa: E402
from numeros import con_punto  # noqa: E402

IDIOMAS = ("es-419", "en")
FORMAS = ("prisma", "torno", "tubo", "cilindro", "esfera", "muelle", "rosca", "tornillo", "organo", "vasos", "valvula", "cuerdas", "grupo")
LADOS = {"frente": [0, 0, 1], "lado": [1, 0, 0], "techo": [0, 1, 0]}


def _moneda(k: float) -> dict:
    """La de dos euros: el aro claro, el centro dorado y su cifra en relieve, a su medida."""
    trazo = lambda *ps: {"forma": "tubo", "por": [[x * k, y * k, 0.95 * k] for x, y in ps], "r": 0.5 * k}
    aro = {"nombre": "Moneda", "material": "acero-cepillado", "color": "#cfd0cc", "corta": False,
           "solido": {"forma": "torno", "perfil": [[9.35 * k, -1.0 * k], [12.6 * k, -1.1 * k], [12.875 * k, -0.85 * k], [12.875 * k, 0.85 * k], [12.6 * k, 1.1 * k], [11.9 * k, 1.1 * k], [11.6 * k, 0.85 * k], [9.35 * k, 0.85 * k]]}}
    centro = {"nombre": "Moneda", "material": "laton", "corta": False, "padre": "escala",
              "solido": {"forma": "cilindro", "r": 9.4 * k, "alto": 1.8 * k, "bisel": 0.12 * k, "mas": [
                  trazo((-6.4, 2.6), (-5.4, 4.6), (-3.4, 5.2), (-1.5, 4.4), (-0.9, 2.6), (-1.7, 0.6), (-6.6, -4.8)), trazo((-6.6, -4.8), (-0.6, -4.8)),
                  trazo((7.0, 3.4), (5.4, 4.3), (3.6, 3.9), (2.4, 2.2), (2.1, 0), (2.4, -2.2), (3.6, -3.9), (5.4, -4.3), (7.0, -3.4)), trazo((1.0, 0.9), (5.6, 0.9)), trazo((1.0, -0.9), (5.6, -0.9))]}}
    return {"escala": aro, "escala-centro": centro}


def _tarjeta(k: float) -> dict:
    """Una tarjeta de banco sin banco: su chip y sus números en relieve, sin decir ninguno."""
    liso = lambda x, y, w, h: {"forma": "prisma", "contorno": {"rect": [w * k, h * k], "radio": min(w, h) * 0.3 * k}, "alto": 0.9 * k, "en": [x * k, y * k, 0.3 * k]}
    return {"escala": {"nombre": "Tarjeta", "material": "plastico", "color": "#2f5d8a", "corta": False,
                       "solido": {"forma": "prisma", "contorno": {"rect": [85.6 * k, 53.98 * k], "radio": 3.18 * k}, "alto": 0.76 * k,
                                  "mas": [liso(-26 + 17.4 * i, -6, 14, 3.4) for i in range(4)] + [liso(-19, -18, 28, 2.4), liso(24, -18, 14, 2.4)]}},
            "escala-chip": {"nombre": "Chip", "material": "oro", "corta": False, "padre": "escala",
                            "solido": {"forma": "prisma", "contorno": {"rect": [12.5 * k, 9.6 * k], "radio": 1.6 * k}, "alto": 0.9 * k, "en": [-26 * k, 7 * k, 0.35 * k],
                                       "menos": [{"forma": "prisma", "contorno": {"rect": [0.5 * k, 9.6 * k]}, "alto": 0.5 * k, "en": [(-26 + x) * k, 7 * k, 0.8 * k]} for x in (-2.2, 2.2)]}}}


# Lo conocido que se pone al lado para ver el tamaño: su medida de verdad (mm), sus piezas y de dónde sale.
COSAS = {
    "moneda-2-euros": {"es-419": "Moneda de 2 euros", "en": "2-euro coin", "mm": 25.75, "fuente": "Banco Central Europeo", "url": "https://www.ecb.europa.eu/euro/coins/common/html/index.en.html", "piezas": _moneda},
    "tarjeta": {"es-419": "Tarjeta de banco", "en": "Bank card", "mm": 85.6, "fuente": "ISO/IEC 7810", "url": "https://www.iso.org/standard/31432.html",
                "piezas": _tarjeta},
}


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf")


def _json(raiz: Path, nombre: str, errores: list[str]) -> dict:
    try:
        d = con_punto(json.loads((raiz / nombre).read_text(encoding="utf-8-sig")))
    except OSError:
        errores.append("falta en la raíz del proyecto")
        return {}
    except ValueError as x:
        errores.append(f"no es JSON: {x}")
        return {}
    if not isinstance(d, dict):
        errores.append("es un objeto")
        return {}
    errores += errores_mojibake(d, nombre)
    return d


def leer_objeto(raiz: Path) -> tuple[dict, list[str]]:
    e: list[str] = []
    o = _json(raiz, "objeto.json", e)
    if not o:
        return {}, e
    ps = o.get("piezas")
    if not isinstance(ps, dict) or not ps:
        return {}, [*e, "sin `piezas`"]
    o.setdefault("variables", {})
    if not str(o.get("nombre") or "").strip():
        e.append("sin `nombre`")
    materiales = set(re.findall(r"^  \"?([\w-]+)\"?: \{ color:", (AQUI.parent / "plantilla" / "src" / "materiales.ts").read_text(encoding="utf-8"), re.M))
    for id_, p in ps.items():
        q = f"pieza «{id_}»"
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", id_):
            e.append(f"{q}: el id va en minúsculas, con guiones")
        if not isinstance(p, dict) or not str(p.get("nombre") or "").strip():
            e.append(f"{q}: sin `nombre`")
            continue
        if p.get("material") not in materiales:
            e.append(f"{q}: no hay material «{p.get('material')}». Son: {', '.join(sorted(materiales))}")
        if not isinstance(p.get("solido"), dict) or p["solido"].get("forma") not in FORMAS:
            e.append(f"{q}: su `solido` lleva una `forma`: {', '.join(FORMAS)}")
        if p.get("padre") and p["padre"] not in ps:
            e.append(f"{q}: su `padre` «{p['padre']}» no es una pieza")
        for m in p.get("mueve") or []:
            otra = m.get("engrana") or (m.get("apoya") or {}).get("sobre")
            if otra and otra not in ps:
                e.append(f"{q}: se mueve con «{otra}», que no es una pieza")
            if (con := m.get("con")) and con not in o["variables"] and con not in (o.get("deriva") or {}):
                e.append(f"{q}: se mueve con la variable «{con}», que no está en `variables`")
    for id_, s in (o.get("puntos") or {}).items():
        if id_ in ps:
            e.append(f"punto «{id_}»: ya hay una pieza con ese id")
        if s.get("de") not in ps or len(s.get("en") or []) != 3:
            e.append(f"punto «{id_}»: lleva `de` (su pieza) y `en` ([x, y, z])")
        if "cota" in s and [len(q) if isinstance(q, list) else 0 for q in s["cota"]] != [3, 3]:
            e.append(f"punto «{id_}»: su `cota` son los dos extremos de lo que se mide, [[x, y, z], [x, y, z]]")
    for id_, x in (o.get("variantes") or {}).items():
        if not str(x.get("nombre") or "").strip() or not (x.get("piezas") or x.get("deriva")) or set(x.get("piezas") or {}) - set(ps) or set(x.get("deriva") or {}) - set(o.get("deriva") or {}):
            e.append(f"variante «{id_}»: lleva `nombre` y lo que cambia (`piezas`, `deriva`), que ya existe en el objeto")
    return o, e


def leer_hechos(raiz: Path, simplificado: bool = True) -> tuple[dict, list[str]]:
    """`simplificado`: si hay que decir qué se le quitó al objeto. Un gigante no lo pide: lo que exagera se anota solo."""
    e: list[str] = []
    d = _json(raiz, "hechos.json", e)
    if not d:
        return {}, e
    fuentes, hechos = {}, {}
    for id_, f in (d.get("fuentes") or {}).items():
        if not isinstance(f, dict) or not str(f.get("nombre") or "").strip() or not re.match(r"https?://\S+$", str(f.get("url") or "")):
            e.append(f"fuente «{id_}»: lleva `nombre` y `url`")
        else:
            fuentes[id_] = f
    for k, h in enumerate(d.get("hechos") or []):
        q = f"hecho «{h.get('id') if isinstance(h, dict) else k + 1}»"
        if not isinstance(h, dict) or not h.get("id") or not str(h.get("dato") or "").strip():
            e.append(f"{q}: lleva `id`, `dato` y `fuente`")
            continue
        suyas = h.get("fuente") if isinstance(h.get("fuente"), list) else [h.get("fuente")]
        if not all(suyas) or set(suyas) - set(d.get("fuentes") or {}):
            e.append(f"{q}: sin fuente. Nada se dice sin decir de dónde sale: pon el id de una de `fuentes`")
        if h["id"] in hechos:
            e.append(f"{q}: está dos veces")
        hechos[h["id"]] = {**h, "fuente": [x for x in suyas if x in fuentes]}
    simple = d.get("simplificado")
    if simple is None and not simplificado:
        simple = []
    elif not isinstance(simple, list) or not simple or not all(isinstance(s, dict) and str(s.get("que") or "").strip() for s in simple):
        e.append("`simplificado` dice qué se simplificó, para FUENTES.md: [{\"que\": \"…\"}]")
        simple = []
    if not hechos:
        e.append("sin `hechos`")
    return {"fuentes": fuentes, "hechos": hechos, "simplificado": simple, "tema": d.get("tema")}, e


def respaldo(objeto: dict, hechos: dict, idioma: str) -> dict:
    """Todo lo que un texto puede decir con números: ver `hechos.revisar_datos`."""
    textos = [h["dato"] for h in hechos["hechos"].values()] + [p["nombre"] for p in objeto["piezas"].values()]
    anos = {int(a) for t in textos for a in re.findall(r"\b1\d{3}\b|\b20\d{2}\b", t)}
    return {"textos": textos, "valores": [c["mm"] for c in COSAS.values()], "anos": anos}


# Lo que un video de salud no hace: decirle a alguien qué tiene o qué hacer.
CONSEJO = re.compile(r"\b(?:debes|deberias|tienes que|evita|toma|tomate|consulta|acude|si sientes|sintoma\w*|diagnostic\w*|tratamiento\w*|cura|you should|you must|avoid|symptom\w*|diagnos\w*|treatment\w*|see a doctor)\b")


def consejos(texto: str) -> str | None:
    m = CONSEJO.search(" ".join(palabras_de(texto)))
    return m[0] if m else None


def escala_de(objeto: dict, cual: str) -> dict:
    """La cosa conocida, como piezas del objeto y a su mismo tamaño: `escala` y las que cuelgan de ella."""
    return COSAS[cual]["piezas"](1 / objeto["medida"]["uno_mm"])
