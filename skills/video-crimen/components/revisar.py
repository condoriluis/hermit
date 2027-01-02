"""revisar.py — todo lo que se comprueba de un caso antes de gastar voz y render: la forma de `expediente.json`, los hechos con
sus fuentes, lo que se puede decir de cada persona, el ritmo y el cierre. `revisar(proyecto)` devuelve lo leído (con sus
`avisos`, que no paran) y **todos** los errores de una vez; `ritmo_de_la_voz` mide lo mismo con los segundos de la voz de verdad.

Un momento lleva la `palabra` donde entra y uno de `TRATAMIENTOS`:

    {"palabra": "A las 23:42", "hora": "23:42", "dia": "Martes 14 de octubre de 1987", "que": "La última llamada", "hecho": "H1"}
"""
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa caso.py
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import ambiente  # noqa: E402
import aspecto  # noqa: E402
import dibujos  # noqa: E402
import maquetas  # noqa: E402
import hechos as base_hechos  # noqa: E402
import variedad  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from capitulos import VOZ, capitulos_mal, guion_mal, rango, version_de, voz_mal  # noqa: E402
from hechos import ATRIBUYE, dichos  # noqa: E402
from monetizar import mal_escrito  # noqa: E402
from mapas import ZONA_PLANTA, Planta  # noqa: E402
from medidas import mide  # noqa: E402
from momentos import anclar, errores_mojibake, palabras_de, roto  # noqa: E402
from numeros import con_punto  # noqa: E402
from retratos import SILUETAS  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Por versión: cuánto se ve cada cosa, en segundos, y cuántos tratamientos propios distintos lleva como poco. `pide` es la meta;
# pasado `tope` (o por debajo de `minimo`), la revisión no deja seguir.
VERSIONES = {
    "corta": {"pide": (3, 6), "tope": 7.5, "minimo": 1.6, "tratamientos": 5},
    "larga": {"pide": (4, 9), "tope": 11.0, "minimo": 2.0, "tratamientos": 7},
}
# El caso, en orden, como títulos de guion.md. No se dicen ni se leen en pantalla.
PARTES = ("lo último que se supo", "la investigación", "las teorías", "lo que sigue abierto")
PERSONAS = {
    "víctima": "víctima", "desaparecida": "desaparecida", "testigo": "testigo", "persona de interés": "persona de interés",
    "sospechoso": "sospechoso", "acusado": "acusado", "condenado": "condenado", "absuelto": "absuelto", "investigador": "investigador",
}
IDIOMAS = ("es", "en")
ARRIBA = {"formato", "version", "dura", "idioma", "titulo", "portada_titulo", "aspecto", "aspecto_fijo", "corrige", "monetizar", "musica",
          "ambiente", "personas", "tablero", "momentos"}

# Cada tratamiento: sus textos con lo más que caben, los que no pueden faltar, qué más lleva y cuántas fuentes pide su hecho (0:
# solo si lleva un número, una fecha o una cita). `propio`: los que hacen de esto un caso que se investiga; son los que se cuentan.
TRATAMIENTOS = {
    "hora": {"textos": {"que": 80, "dia": 40}, "pide": ("que",), "fuentes": 2, "propio": True},
    "mapa": {"textos": {"titulo": 44}, "pide": (), "otros": {"paradas", "calles", "agua", "ruta"}, "fuentes": 1, "propio": True},
    "recorte": {"textos": {"medio": 34, "fecha": 26, "titular": 100, "texto": 220, "marca": 80}, "pide": ("medio", "fecha", "marca"), "fuentes": 1, "propio": True},
    "cronologia": {"textos": {"titulo": 44}, "pide": (), "otros": {"hitos", "hueco", "camino"}, "fuentes": 1, "propio": True},
    "tablero": {"textos": {}, "pide": (), "otros": {"tablero"}, "fuentes": 0, "propio": True},
    "documento": {"textos": {"titulo": 50, "organo": 40, "fecha": 26, "marca": 90}, "pide": ("titulo", "organo", "marca"), "otros": {"paginas"}, "fuentes": 1, "propio": True},
    "plano": {"textos": {"lugar": 40}, "pide": ("lugar",), "otros": {"salas", "puertas", "marcas", "muebles", "recorrido"}, "fuentes": 1, "propio": True},
    "testimonios": {"textos": {}, "pide": (), "otros": {"testimonios"}, "fuentes": 1, "propio": True},
    "teoria": {"textos": {"que": 70}, "pide": ("que",), "otros": {"favor", "contra", "dibujo"}, "fuentes": 1, "propio": True},
    "ficha": {"textos": {"que": 80}, "pide": (), "otros": {"ficha"}, "fuentes": 1, "propio": True},
    "prueba": {"textos": {"nombre": 34, "que": 90}, "pide": ("nombre", "que"), "otros": {"dibujo", "foto"}, "fuentes": 1, "propio": True},
    "foto": {"textos": {"fecha": 26, "lugar": 40}, "pide": (), "otros": {"foto", "forma", "foco", "ilustra", "muestra", "persona"}, "fuentes": 0},
    "clip": {"textos": {"fecha": 26, "lugar": 40}, "pide": (), "otros": {"clip", "desde", "velocidad", "ilustra", "muestra", "persona"}, "fuentes": 0},
    "capitulo": {"textos": {"capitulo": 30, "pregunta": 80}, "pide": ("capitulo", "pregunta"), "otros": {"dibujo"}, "fuentes": 0},
    "mesa": {"textos": {}, "pide": (), "otros": {"mesa"}, "fuentes": 0},
    "preguntas": {"textos": {}, "pide": (), "otros": {"preguntas"}, "fuentes": 0},
}
# Los que solo son letras (un capítulo, si no lleva su `dibujo`): dos seguidos dejan al video sin nada que mirar.
DE_LETRAS = ("recorte", "documento", "testimonios", "preguntas", "capitulo")
# Los que llenan el cuadro, con la mesa apenas a los lados (una foto, salvo la que va sobre la `mesa`). En la larga, uno de cada tres.
LLENAN = ("mapa", "plano", "cronologia", "documento", "clip", "capitulo")
PROPIOS = [t for t, r in TRATAMIENTOS.items() if r.get("propio")]
# Los que escriben sus datos dentro de un objeto; los demás llevan su valor suelto y lo demás a su lado.
OBJETOS = ("mapa", "recorte", "cronologia", "documento", "plano", "teoria", "prueba")
FORMAS = ("plena", "mesa", "lupa")
MUESTRA = ("lugar", "objeto", "persona")
RESERVADO = "[reservado]"
_HORA = re.compile(r"(\d{1,2})[:.](\d{2})\s*(?:([ap])\.?\s?m\.?)?$", re.I)

# Lo que declara culpable a alguien. En la misma oración que una persona que no tiene condena, no pasa.
# Quien lo dice, además de los verbos de la acusación (`hechos.ATRIBUYE`): una cita o un cargo con su autor sí van.
LO_DICE = set("dijo dice dicen dijeron declaró declara declararon afirmó afirma afirman juró llamó llama llaman said says told testified claimed called".split())
CULPA = set("""asesino asesina asesinos asesinas asesinó homicida culpable culpables criminal mató secuestró violó estranguló degolló
    apuñaló envenenó descuartizó killer killers murderer murderers murdered guilty culprit killed kidnapped strangled stabbed poisoned raped""".split())
NIEGA = set("nadie nunca jamás ningún ninguna no sin nobody never not without no".split())
# Lo que se cuenta sin enseñarlo. La violencia se nombra; no se describe.
GORE = set("""sangre ensangrentado ensangrentada ensangrentados ensangrentadas sangriento sangrienta degollada degollado decapitado decapitada
    descuartizado descuartizada mutilado mutilada mutilación vísceras tripas putrefacto putrefacción agonizó agonizaba gore blood bloody
    bloodied beheaded decapitated dismembered mutilated guts gruesome""".split())
_GORE, _CULPA, _NIEGA, _DICE = ({p for w in s for p in palabras_de(w)} for s in (GORE, CULPA, NIEGA, LO_DICE))
# En qué quedó quien no tiene condena: lo que se dice, o se lee, en el mismo momento en que sale su nombre.
DESENLACE = re.compile(r"sin cargos|absuel|absolv|sobrese|exoner|archiv|nunca (?:fue |hubo )?(?:acus|imput|cargos|proces|conden)|no (?:fue|hubo|tiene|se le)\b.{0,24}(?:acus|cargo|conden|imput)"
                       r"|retiraron los cargos|acquit|cleared|no charges|never (?:been )?(?:charged|accused|convicted)|charges (?:were )?(?:dropped|dismissed)|dismissed", re.I)
SIN_CONDENA = ("persona de interés", "sospechoso", "acusado", "absuelto")


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def reloj_de(hora) -> tuple[int, int] | None:
    """`23:42`, `11:42 p. m.` → (23, 42)."""
    m = _HORA.match(str(hora or "").strip())
    if not m:
        return None
    h, mi, tarde = int(m[1]), int(m[2]), (m[3] or "").lower()
    if tarde and not 1 <= h <= 12:
        return None
    h = h % 12 + 12 * (tarde == "p") if tarde else h
    return (h, mi) if h < 24 and mi < 60 else None


def leer_guion(texto: str) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]`, y los títulos que no son una parte."""
    partes: list[dict] = []
    raros = []
    for linea in texto.splitlines():
        s = linea.strip()
        if not s or s.startswith("**"):
            continue
        if s.startswith("#"):
            titulo = " ".join(palabras_de(s))
            if parte := next((p for p in PARTES if titulo.startswith(" ".join(palabras_de(p)))), None):
                partes.append({"parte": parte, "texto": ""})
            elif partes or not s.startswith("# "):
                raros.append(s.lstrip("# "))
        elif partes:
            partes[-1]["texto"] += (" " if partes[-1]["texto"] else "") + s
        else:
            partes.append({"parte": "", "texto": s})
    return partes, raros


def tratamiento_de(m: dict) -> str | None:
    """Qué se ve en un momento. `foto` y `clip` sueltos; dentro de una `prueba` la foto va en su objeto."""
    suyos = [t for t in TRATAMIENTOS if t in m]
    return suyos[0] if len(suyos) == 1 else None


def huella(datos: dict) -> dict:
    """Cómo es un caso, para no repetir el de al lado (`variedad.avisos`)."""
    return {"aspecto": datos["aspecto"], "orden": [tratamiento_de(m) for m in datos["momentos"]]}


def partes_de(m: dict) -> dict:
    """Los datos del tratamiento, siempre como un objeto."""
    t = tratamiento_de(m)
    return m[t] if t in OBJETOS else {k: x for k, x in m.items() if k not in ("palabra", "vez", "hecho", "parte", "t0", "t1", "entra")}


def archivos_de(m: dict, personas: dict | None = None) -> list[dict]:
    """Los `{"foto"}` y `{"clip"}` de un momento, en el orden en que los dibuja el director."""
    t, d = tratamiento_de(m), partes_de(m)
    if t in ("foto", "clip"):
        return [{k: d[k] for k in (t, "desde", "velocidad") if k in d}]
    if t == "prueba" and d.get("foto"):
        return [{"foto": d["foto"]}]
    if t == "ficha" and (foto := ((personas or {}).get(d["ficha"]) or {}).get("foto")):
        return [{"foto": foto}]
    return []


def llena(m: dict, fotos: int, epoca: str) -> bool:
    """Si el momento ocupa el cuadro entero. `fotos`: cuántas van antes, que la época les da forma por turno."""
    if "foto" in m and "prueba" not in m:
        return (m.get("forma") or aspecto.EPOCAS[epoca]["fotos"][fotos % 3]) != "mesa"
    return tratamiento_de(m) in LLENAN


def textos_de(m: dict, datos: dict) -> list[str]:
    """Todo lo que un momento pone en letras."""
    t, d = tratamiento_de(m), partes_de(m)
    lista = lambda k: [x for x in d.get(k) or [] if isinstance(x, dict)]
    fuera = [str(d[k]) for k in TRATAMIENTOS[t]["textos"] if d.get(k)]
    if t == "hora":
        fuera.append(str(d["hora"]))
    elif t == "mapa":
        fuera += [str(p.get(k) or "") for p in lista("paradas") for k in ("nombre", "hora")] + [str(c.get("nombre") or "") for c in lista("calles")]
    elif t == "cronologia":
        fuera += [str(h.get(k) or "") for h in lista("hitos") for k in ("cuando", "que")] + [str((d.get("hueco") or {}).get("texto") or "")]
    elif t == "documento":
        fuera += [str(p) for p in d.get("paginas") or []]
    elif t == "plano":
        fuera += [str(s.get("nombre") or "") for s in lista("salas")] + [str(x.get("que") or "") for x in lista("marcas")]
    elif t == "testimonios":
        fuera += [str(x.get(k) or "") for x in lista("testimonios") for k in ("cuando", "dice")]
    elif t == "teoria":
        fuera += [str(x.get("que") or "") for k in ("favor", "contra") for x in lista(k)]
    elif t == "ficha":
        p = (datos.get("personas") or {}).get(d["ficha"]) or {}
        fuera += [str(p.get("papel") or ""), str(p.get("desenlace") or "")]
    elif t == "tablero":
        piezas = {p.get("id"): p for p in (datos.get("tablero") or {}).get("piezas") or [] if isinstance(p, dict)}
        fuera += [str((piezas.get(i) or {}).get(k) or "") for i in d["tablero"] for k in ("nombre", "nota")]
        suyas = [(datos.get("personas") or {}).get((piezas.get(i) or {}).get("persona")) or {} for i in d["tablero"]]
        fuera += [str(p.get("desenlace") or "") for p in suyas]
    elif t == "preguntas":
        fuera += [str(x) for x in d.get("preguntas") or []]
    return [x for x in fuera if x]


# ---------------------------------------------------------------------------------------------------------- la forma


def _texto(que: str, k: str, v, tope: int, errores: list[str], hace_falta: bool = True) -> None:
    if v is None and not hace_falta:
        return
    if not isinstance(v, str) or not v.strip():
        errores.append(f"{que}: falta `{k}`" if v is None else f"{que}: `{k}` es un texto")
    elif len(v) > tope:
        errores.append(f"{que}: `{k}` tiene {len(v)} caracteres y caben {tope}")


def _punto(v, desde: float, hasta: float, n: int = 2) -> bool:
    return isinstance(v, list) and len(v) == n and all(es_numero(x) and desde <= x <= hasta for x in v)


def _lista(que: str, k: str, v, menos: int, mas: int, errores: list[str], de=dict) -> list:
    if not isinstance(v, list) or not menos <= len(v) <= mas or not all(isinstance(x, de) for x in v):
        errores.append(f"{que}: `{k}` es una lista de {menos} a {mas}")
        return []
    return v


def _claves(que: str, k: str, d: dict, hay: set, errores: list[str]) -> None:
    if sobran := set(d) - hay:
        errores.append(f"{que}: `{k}` no lleva {', '.join(sorted(sobran))} (lleva {', '.join(sorted(hay))})")


def _mapa(que: str, d: dict, errores: list[str]) -> None:
    paradas = _lista(que, "paradas", d.get("paradas"), 1, 6, errores)
    calle = any("x" in p for p in paradas)
    for n, p in enumerate(paradas):
        aqui = f"{que}: parada {n + 1}"
        _claves(que, "paradas", p, {"nombre", "hora", "lon", "lat", "x", "y", "seguro"}, errores)
        _texto(aqui, "nombre", p.get("nombre"), 28, errores)
        if "hora" in p and not reloj_de(p["hora"]):
            errores.append(f"{aqui}: `hora` es «23:42» o «11:42 p. m.»")
        if calle and not (_punto([p.get("x"), p.get("y")], 0, 100)):
            errores.append(f"{aqui}: en un mapa de calles va `x` e `y`, de 0 a 100")
        if not calle and not (es_numero(p.get("lon")) and es_numero(p.get("lat")) and abs(p["lon"]) <= 180 and abs(p["lat"]) <= 84):
            errores.append(f"{aqui}: lleva `lon` y `lat`, en grados (o `x` e `y` en un mapa de calles)")
        if "seguro" in p and not isinstance(p["seguro"], bool):
            errores.append(f"{aqui}: `seguro` es false si nadie confirmó que llegó ahí")
    if "ruta" in d and not isinstance(d["ruta"], bool):
        errores.append(f"{que}: `ruta` es false para no unir las paradas")
    if calle:
        for n, c in enumerate(_lista(que, "calles", d.get("calles"), 1, 24, errores)):
            _claves(que, "calles", c, {"nombre", "puntos", "ancha"}, errores)
            _texto(f"{que}: calle {n + 1}", "nombre", c.get("nombre"), 26, errores, False)
            if not (isinstance(c.get("puntos"), list) and len(c["puntos"]) >= 2 and all(_punto(x, -80, 180) for x in c["puntos"])):
                errores.append(f"{que}: calle {n + 1}: `puntos` son dos [x, y] o más, de -80 a 180 (el centro del cuadro es de 0 a 100)")
        for n, a in enumerate(d.get("agua") or []):
            if not (isinstance(a, list) and len(a) >= 3 and all(_punto(x, -80, 180) for x in a)):
                errores.append(f"{que}: agua {n + 1}: es un contorno de tres [x, y] o más")
    elif d.get("calles") or d.get("agua"):
        errores.append(f"{que}: `calles` y `agua` son de un mapa de calles: sus paradas van con `x` e `y`")


def _cabe_en_su_sala(que: str, d: dict, letra: str, errores: list[str]) -> None:
    """El nombre de una sala se lee: entra en ella a 40 px, en un renglón, en los dos formatos."""
    for zona in ZONA_PLANTA.values():
        k = Planta(d["salas"], zona).k
        for s in d["salas"]:
            if mide(s["nombre"], 40, letra) > s["ancho"] * k - 58 or s["alto"] * k < 60:
                errores.append(f"{que}: la sala «{s['nombre']}» es pequeña para su nombre: acórtalo o júntala con la de al lado")
                return


def _de_objeto(que: str, x: dict, errores: list[str]) -> None:
    if x.get("dibujo") not in (None, *dibujos.OBJETOS):
        errores.append(f"{que}: `dibujo` es {', '.join(dibujos.OBJETOS)}")


def _plano(que: str, d: dict, errores: list[str]) -> None:
    for n, s in enumerate(_lista(que, "salas", d.get("salas"), 1, 10, errores)):
        _claves(que, "salas", s, {"nombre", "x", "y", "ancho", "alto", "suelo"}, errores)
        if s.get("suelo") not in (None, *maquetas.SUELOS):
            errores.append(f"{que}: sala {n + 1}: `suelo` es {', '.join(maquetas.SUELOS)}")
        _texto(f"{que}: sala {n + 1}", "nombre", s.get("nombre"), 18, errores)
        if not (all(es_numero(s.get(k)) for k in ("x", "y", "ancho", "alto")) and s["ancho"] > 0 and s["alto"] > 0):
            errores.append(f"{que}: sala {n + 1}: `x`, `y`, `ancho` y `alto`, en metros")
    for n, p in enumerate(d.get("puertas") or []):
        if not (isinstance(p, dict) and es_numero(p.get("x")) and es_numero(p.get("y")) and p.get("pared") in ("horizontal", "vertical")):
            errores.append(f'{que}: puerta {n + 1}: {{"x", "y", "pared": "horizontal"}} o "vertical", el centro de la puerta')
    for n, p in enumerate(_lista(que, "marcas", d.get("marcas"), 1, 5, errores)):
        _claves(que, "marcas", p, {"x", "y", "que", "dibujo"}, errores)
        _de_objeto(f"{que}: marca {n + 1}", p, errores)
        _texto(f"{que}: marca {n + 1}", "que", p.get("que"), 44, errores)
        if not (es_numero(p.get("x")) and es_numero(p.get("y"))):
            errores.append(f"{que}: marca {n + 1}: `x` e `y`, en metros")
    for n, p in enumerate(_lista(que, "muebles", d.get("muebles"), 0, 14, errores) if d.get("muebles") is not None else ()):
        _claves(que, "muebles", p, {"mueble", "x", "y", "gira"}, errores)
        if p.get("mueble") not in maquetas.MUEBLES or not (es_numero(p.get("x")) and es_numero(p.get("y")) and es_numero(p.get("gira", 0))):
            errores.append(f'{que}: mueble {n + 1}: {{"mueble", "x", "y", "gira"}}, su centro en metros; `mueble` es {", ".join(maquetas.MUEBLES)}')
    r = d.get("recorrido")
    if r is not None and not (isinstance(r, list) and len(r) >= 2 and all(isinstance(p, list) and len(p) == 2 and all(map(es_numero, p)) for p in r)):
        errores.append(f"{que}: `recorrido` son dos [x, y] o más, en metros")


def _forma(proyecto: Path, que: str, t: str, m: dict, datos: dict, errores: list[str]) -> bool:
    """La forma de un momento: sus claves, sus textos y sus archivos. Devuelve si se puede seguir mirando."""
    if t in OBJETOS:
        if not isinstance(m[t], dict):
            errores.append(f"{que}: `{t}` es un objeto")
            return False
        if fuera := set(m) - {"palabra", "vez", "hecho", t}:
            errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(fuera))}")
    d, regla, antes = partes_de(m), TRATAMIENTOS[t], len(errores)
    _claves(que, t, d, set(regla["textos"]) | regla.get("otros", set()) | ({t} if t not in OBJETOS else set()), errores)
    for k, tope in regla["textos"].items():
        _texto(que, k, d.get(k), tope, errores, k in regla["pide"])
    personas, piezas = datos.get("personas") or {}, (datos.get("tablero") or {}).get("piezas") or []
    if t == "hora" and not reloj_de(d["hora"]):
        errores.append(f"{que}: `hora` es «23:42» o «11:42 p. m.»")
    elif t == "mapa":
        _mapa(que, d, errores)
    elif t == "plano":
        antes_ = len(errores)
        _plano(que, d, errores)
        epoca = aspecto.EPOCAS.get((datos.get("aspecto") or {}).get("epoca") if isinstance(datos.get("aspecto"), dict) else None)
        if len(errores) == antes_ and epoca:
            _cabe_en_su_sala(que, d, aspecto.FUENTES[epoca["texto"]][2], errores)
    elif t == "recorte":
        if not (d.get("titular") or d.get("texto")):
            errores.append(f"{que}: el recorte lleva su `titular`, su `texto` o los dos")
        elif isinstance(d.get("marca"), str) and not any(d["marca"] in str(d.get(k) or "") for k in ("titular", "texto")):
            errores.append(f"{que}: `marca` tiene que estar, tal cual, en el `titular` o en el `texto`")
    elif t == "documento":
        paginas = _lista(que, "paginas", d.get("paginas"), 1, 3, errores, str)
        for n, p in enumerate(paginas):
            _texto(f"{que}: página {n + 1}", "texto", p, 260, errores)
        if paginas and isinstance(d.get("marca"), str) and not any(d["marca"] in p for p in paginas):
            errores.append(f"{que}: `marca` tiene que estar, tal cual, en una de las `paginas`")
    elif t == "cronologia":
        if d.get("camino") not in (None, *maquetas.CAMINOS):
            errores.append(f"{que}: `camino` es {', '.join(maquetas.CAMINOS)}")
        hitos = _lista(que, "hitos", d.get("hitos"), 2, 5, errores)
        for n, h in enumerate(hitos):
            _claves(que, "hitos", h, {"cuando", "que", "dibujo"}, errores)
            _de_objeto(f"{que}: hito {n + 1}", h, errores)
            _texto(f"{que}: hito {n + 1}", "cuando", h.get("cuando"), 18, errores)
            _texto(f"{que}: hito {n + 1}", "que", h.get("que"), 44, errores)
        if (hueco := d.get("hueco")) is not None:
            if not isinstance(hueco, dict) or not isinstance(hueco.get("tras"), int) or not 1 <= hueco["tras"] < max(2, len(hitos)):
                errores.append(f'{que}: `hueco` es {{"tras": 2, "texto": "50 minutos sin explicar"}}: tras qué hito (contando desde 1) nadie sabe qué pasó')
            else:
                _texto(que, "hueco.texto", hueco.get("texto"), 34, errores)
    elif t == "testimonios":
        for n, x in enumerate(_lista(que, "testimonios", d["testimonios"], 1, 2, errores)):
            _claves(que, "testimonios", x, {"persona", "cuando", "dice", "marca"}, errores)
            if x.get("persona") not in personas:
                errores.append(f"{que}: testimonio {n + 1}: `persona` es una de `personas` ({', '.join(personas) or 'no hay ninguna'})")
            _texto(f"{que}: testimonio {n + 1}", "cuando", x.get("cuando"), 34, errores, False)
            _texto(f"{que}: testimonio {n + 1}", "dice", x.get("dice"), 130, errores)
            if x.get("marca") and x["marca"] not in str(x.get("dice")):
                errores.append(f"{que}: testimonio {n + 1}: `marca` tiene que estar, tal cual, en `dice`")
    elif t == "teoria":
        for k in ("favor", "contra"):
            for x in _lista(que, k, d.get(k), 1, 2, errores):
                _texto(que, k, x.get("que"), 64, errores)
                if x.get("dibujo") not in dibujos.OBJETOS:
                    errores.append(f"{que}: `{k}`: «{x.get('que')}» lleva el `dibujo` de lo que se halló ({{\"que\", \"dibujo\"}}): {', '.join(dibujos.OBJETOS)}")
        if d.get("dibujo") not in dibujos.OBJETOS:
            errores.append(f"{que}: cada teoría lleva su `dibujo`, lo que la hace distinta de las otras: {', '.join(dibujos.OBJETOS)}")
    elif t == "mesa" and d["mesa"] is not True:
        errores.append(f"{que}: `mesa` se escribe `\"mesa\": true`: la cámara se aleja y se ve todo lo que hay")
    elif t == "ficha" and d["ficha"] not in personas:
        errores.append(f"{que}: `ficha` es una de `personas` ({', '.join(personas) or 'no hay ninguna'})")
    elif t == "tablero":
        ids = _lista(que, "tablero", d["tablero"], 1, 4, errores, str)
        hay = [p.get("id") for p in piezas if isinstance(p, dict)]
        errores += [f"{que}: `tablero` «{i}» no está en las piezas de `tablero` ({', '.join(map(str, hay)) or 'no hay ninguna'})" for i in ids if i not in hay]
    elif t == "prueba":
        if not d.get("foto") and d.get("dibujo") not in dibujos.OBJETOS:
            errores.append(f"{que}: la prueba lleva su `foto` o un `dibujo`: {', '.join(dibujos.OBJETOS)}")
    elif t == "preguntas":
        for x in _lista(que, "preguntas", d["preguntas"], 1, 3, errores, str):
            _texto(que, "preguntas", x, 90, errores)
            if not x.strip().endswith("?"):
                errores.append(f"{que}: «{x[:40]}» no es una pregunta")
    elif t == "capitulo":
        if d.get("dibujo") not in (None, *dibujos.OBJETOS):
            errores.append(f"{que}: `dibujo` es {', '.join(dibujos.OBJETOS)}")
        if isinstance(d.get("pregunta"), str) and not d["pregunta"].strip().endswith("?"):
            errores.append(f"{que}: la `pregunta` del capítulo es lo que se investiga en él, y acaba en «?»")
    elif t in ("foto", "clip"):
        if d.get("ilustra") is True:
            if d.get("fecha") or d.get("lugar"):
                errores.append(f"{que}: `ilustra` es para una imagen que no es del caso: no lleva `fecha` ni `lugar`")
        elif not (d.get("fecha") and d.get("lugar")):
            errores.append(f"{que}: una imagen del caso lleva `fecha` y `lugar`; si no la hay, dibújalo; una genérica, solo para algo genérico, lleva `\"ilustra\": true`")
        if d.get("muestra") not in MUESTRA:
            errores.append(f"{que}: `muestra` dice qué se ve: {', '.join(MUESTRA)}")
        elif d["muestra"] == "persona" and d.get("ilustra"):
            errores.append(f"{que}: una imagen genérica (`ilustra`) no hace de nadie: quita `ilustra` si es esa persona, con su `fecha` y su `lugar`, o cuenta quién es con su `ficha`")
        elif d["muestra"] == "persona" and d.get("persona") not in personas:
            errores.append(f"{que}: con `\"muestra\": \"persona\"` va `persona`, una de `personas`: de ella depende si se puede enseñar")
        if d.get("forma") not in (None, *FORMAS):
            errores.append(f"{que}: `forma` es {', '.join(FORMAS)}")
        if "foco" in d and not _punto(d["foco"], 0, 1):
            errores.append(f"{que}: `foco` son 2 números de 0 a 1")
    if len(errores) > antes:
        return False
    for item in archivos_de(m, personas):
        revisar_item(proyecto, que, item, errores)
    return len(errores) == antes


# ---------------------------------------------------------------------------------------------------------- las personas


def _personas(datos: dict, errores: list[str]) -> dict:
    """`personas` con su forma. El estado es el de la justicia, no el de la sospecha de nadie."""
    personas = datos.get("personas", {})
    if not isinstance(personas, dict) or not all(isinstance(p, dict) for p in personas.values()):
        errores.append('`personas` es {"nora": {"nombre", "papel", "estado", "hecho", "viva"}}')
        return {}
    for i, p in personas.items():
        que = f"personas.{i}"
        _claves("personas", i, p, {"nombre", "papel", "estado", "hecho", "viva", "menor", "foto", "licencia", "desenlace", "silueta"}, errores)
        _texto(que, "nombre", p.get("nombre"), 30, errores)
        _texto(que, "papel", p.get("papel"), 50, errores)
        _texto(que, "desenlace", p.get("desenlace"), 34, errores, False)
        if isinstance(p.get("desenlace"), str) and not DESENLACE.search(p["desenlace"]):
            errores.append(f"{que}: `desenlace` dice en qué quedó ante la justicia: «Nunca fue acusado», «Absuelto en 1934», «El caso se archivó»")
        if p.get("silueta") not in (None, *SILUETAS):
            errores.append(f"{que}: `silueta` es {', '.join(SILUETAS)}")
        if p.get("estado") not in PERSONAS:
            errores.append(f"{que}: `estado` es {', '.join(PERSONAS)}")
        if not isinstance(p.get("viva"), bool):
            errores.append(f"{que}: `viva` es true o false; de una desaparecida, false solo si la declararon muerta")
        if not isinstance(p.get("menor", False), bool):
            errores.append(f"{que}: `menor` es true si era menor de edad")
    return personas


# Lo que tiene que nombrar el hecho de quien lleva cada estado.
DICE = {
    "condenado": "conden sentenci convicted sentenced guilty", "absuelto": "absuel absolv acquitted exonerad exonerated sobresei",
    "acusado": "acus imput proces charged indicted accused", "sospechoso": "sospech suspect", "persona de interés": "interés interrog interest question investig declar",
}


def _justicia(personas: dict, hechos: dict, errores: list[str], avisos: list[str]) -> None:
    """Sospechoso, acusado y condenado no son lo mismo: cada uno pide lo suyo en su hecho."""
    for i, p in personas.items():
        que, estado = f"personas.{i}", p.get("estado")
        ids = [p["hecho"]] if isinstance(p.get("hecho"), str) else p.get("hecho") if isinstance(p.get("hecho"), list) else []
        suyos = [hechos[x] for x in ids if x in hechos]
        errores += [f"{que}: `hecho` «{x}» no está en fuentes/investigacion.md" for x in ids if x not in hechos]
        if not ids:
            errores.append(f"{que}: falta `hecho`, de dónde sale quién es y en qué quedó")
        if not suyos:
            continue
        texto = palabras_de(" · ".join(h.texto for h in suyos))
        dice = lambda e: any(w.startswith(r) for w in texto for x in DICE[e].split() for r in palabras_de(x))
        if estado in DICE and not dice(estado):
            errores.append(f"{que}: `estado` {estado}, y su hecho no lo dice: escribe en su `- Dato:` quién lo {'condenó' if estado == 'condenado' else 'dijo'} y cuándo, o cambia el estado")
        if estado == "condenado" and all(h.acusacion for h in suyos):
            errores.append(f"{que}: condenado pide un hecho probado (la sentencia), y el suyo es una acusación")
        if estado in ("sospechoso", "acusado", "persona de interés") and not any(h.acusacion for h in suyos):
            errores.append(f"{que}: {estado}: nadie lo ha probado, así que su hecho lleva `- Estado: acusación`")
        if estado in ("sospechoso", "acusado") and dice("absuelto"):
            errores.append(f"{que}: su hecho dice que quedó absuelto: su `estado` es absuelto, no {estado}")
        if p.get("viva") is True and estado not in ("testigo", "investigador"):
            if not all(h.viva for h in suyos):
                errores.append(f"{que}: es una persona viva: su hecho lleva `- Viva: sí` y su `- Estado:`")
        if p.get("viva") is True and not any(h.distintas() >= 2 for h in suyos):
            errores.append(f"{que}: de una persona viva solo va lo publicado en dos fuentes distintas, y su hecho tiene una")
        if p.get("menor") and not _sin_nombre(str(p.get("nombre"))):
            errores.append(f"{que}: era menor: su `nombre` es una inicial o su papel («N.», «la niña», «el estudiante»), nunca su nombre")
        if p.get("foto"):
            if p.get("menor"):
                errores.append(f"{que}: era menor: no lleva `foto`")
            if not isinstance(p.get("licencia"), str) or len(palabras_de(p["licencia"])) < 2:
                errores.append(f"{que}: una foto suya pide su `licencia`: quién la publicó y con qué permiso")
        if p.get("viva") is True and estado in SIN_CONDENA:
            if not p.get("desenlace"):
                errores.append(f"{que}: vive y no tiene condena: falta `desenlace`, en qué quedó («Nunca fue acusado»); sale junto a su nombre")
            avisos.append(f"{p.get('nombre')} vive y no tiene condena: su nombre y su foto, solo si sin ellos no se entiende el caso; si se entiende, di su papel")
        if estado == "condenado":
            avisos.append(f"{p.get('nombre')} tiene una condena: si el caso está resuelto, el estilo es «Historia real»; aquí, di qué queda sin explicar")


def _sin_nombre(nombre: str) -> bool:
    """Si no dice quién es: iniciales, o palabras en minúscula («la hija mayor»)."""
    return all(re.fullmatch(r"(?:[A-ZÁÉÍÓÚÑ]\.)+", w) or w[0].islower() or (k == 0 and w.lower() in ("la", "el", "un", "una", "the", "a", "an"))
               for k, w in enumerate(nombre.split()))


def _en_que_quedo(que: str, m: dict, dicho: str, guion: str, datos: dict) -> list[str]:
    """De quien vive y no tiene condena, el desenlace va donde sale su nombre o su cara: dicho ahí, o puesto por el estilo (la ficha
    y el tablero llevan su `desenlace`)."""
    fuera, t, d = [], tratamiento_de(m), partes_de(m)
    en_letras = " ".join(textos_de(m, datos))
    for i, p in (datos.get("personas") or {}).items():
        if p.get("viva") is not True or p.get("estado") not in SIN_CONDENA or not isinstance(p.get("nombre"), str):
            continue
        apellido = [w for w in palabras_de(p["nombre"]) if len(w) > 3][-1:]
        nombra = lambda x: bool(apellido) and apellido[0] in palabras_de(x)
        sale = nombra(en_letras) or nombra(dicho) or d.get("persona") == i or i == d.get("ficha") or any(x.get("persona") == i for x in d.get("testimonios") or [])
        if sale and t not in ("ficha", "tablero") and not DESENLACE.search(f"{dicho} {en_letras}"):
            fuera.append(f"{que}: sale {p['nombre']}, que vive y no tiene condena, sin decir ahí mismo en qué quedó («nunca hubo cargos contra él»); o di su papel y no su nombre")
    return fuera


def _solo_letras(momentos: list[dict], orden: list[str | None], ques: list[str]) -> list[str]:
    solas = [t in DE_LETRAS and not (t == "capitulo" and m.get("dibujo")) for t, m in zip(orden, momentos)]
    return [f"{ques[k]}: `{orden[k - 1]}` y `{orden[k]}` seguidos son dos pantallas de letras: pon en medio algo que mirar (foto, mapa, plano, prueba, ficha, tablero)"
            for k in range(1, len(solas)) if solas[k] and solas[k - 1]]


def _llenos(momentos: list[dict], epoca: str | None) -> list[str]:
    if epoca not in aspecto.EPOCAS:
        return []
    fotos = [sum("foto" in m for m in momentos[:k]) for k in range(len(momentos))]
    n = sum(llena(m, f, epoca) for m, f in zip(momentos, fotos))
    return [] if n * 3 >= len(momentos) else [
        f"solo {n} de {len(momentos)} momentos llenan el cuadro: en la larga es uno de cada tres ({', '.join(LLENAN)}, foto `plena` o con `lupa`); con los demás, todo pasa en la misma mesa"]


def _oraciones(texto: str) -> list[str]:
    return [o for o in re.split(r"(?<=[.!?…])\s+", texto) if o.strip()]


def _lo_niega(oracion: str) -> bool:
    """«Nunca se halló al asesino», «no lo mató»: la negación va antes, y cerca, de cada palabra que culpa."""
    ps = palabras_de(oracion)
    if set(ps) & _NIEGA and any(w.startswith(("prob", "demost", "prov", "proof")) for w in ps):  # «nadie ha probado que…»
        return True
    return all(set(ps[max(0, k - 3):k]) & _NIEGA for k, w in enumerate(ps) if w in _CULPA)


def _respeto(donde: str, texto: str, personas: dict, citado: bool = False) -> list[str]:
    """Lo que no se dice ni se pone en pantalla: culpar por su nombre a quien no tiene condena, y lo morboso. «Nunca se halló al
    asesino» no culpa a nadie. `citado`: son las palabras de otro, con quién las dijo a la vista."""
    fuera = []
    for o in _oraciones(texto):
        ps = set(palabras_de(o))
        if malas := ps & _GORE:
            fuera.append(f"{donde}: «{'», «'.join(sorted(malas))}» describe la violencia: di qué pasó, sin enseñarlo («{o[:60]}»)")
        if citado or not (ps & _CULPA) or o.rstrip().endswith("?") or ps & set(ATRIBUYE) or ps & _DICE or _lo_niega(o):
            continue
        for p in personas.values():
            suyas = [w for w in palabras_de(str(p.get("nombre"))) if len(w) > 3]
            if p.get("estado") not in ("condenado", "víctima", "desaparecida") and ps & set(suyas):
                fuera.append(f"{donde}: da por culpable a {p['nombre']}, que es {p.get('estado')}: «{o[:80]}». Di quién lo acusa y de qué")
    return fuera


# ---------------------------------------------------------------------------------------------------------- lo demás


def _tablero(datos: dict, momentos: list[dict], errores: list[str]) -> None:
    tab = datos.get("tablero")
    usan = [i for m in momentos if isinstance(m.get("tablero"), list) for i in m["tablero"]]
    if tab is None:
        return
    if not isinstance(tab, dict) or not isinstance(tab.get("piezas"), list) or not all(isinstance(p, dict) for p in tab["piezas"]):
        errores.append('`tablero` es {"piezas": [{"id", "tipo", "nombre"}], "hilos": [["a", "b"]]}')
        return
    _claves("expediente.json", "tablero", tab, {"piezas", "hilos"}, errores)
    if len(tab["piezas"]) > 12:
        errores.append(f"tablero: hay {len(tab['piezas'])} piezas y caben 12")
    ids = [p.get("id") for p in tab["piezas"]]
    for p in tab["piezas"]:
        que = f"tablero.{p.get('id')}"
        _claves("tablero", str(p.get("id")), p, {"id", "tipo", "persona", "nombre", "nota", "dibujo"}, errores)
        if not isinstance(p.get("id"), str) or ids.count(p.get("id")) > 1:
            errores.append(f"{que}: cada pieza lleva su `id`, distinto de los demás")
        if "persona" in p:
            if p["persona"] not in (datos.get("personas") or {}):
                errores.append(f"{que}: `persona` es una de `personas`")
        else:
            _texto(que, "nombre", p.get("nombre"), 24, errores)
            if p.get("tipo") not in ("lugar", "prueba", "hora"):
                errores.append(f"{que}: `tipo` es lugar, prueba u hora; una persona va con `\"persona\": \"<id>\"`")
            if p.get("dibujo") not in (None, *dibujos.OBJETOS):
                errores.append(f"{que}: `dibujo` es {', '.join(dibujos.OBJETOS)}")
        _texto(que, "nota", p.get("nota"), 34, errores, False)
        if p.get("id") not in usan:
            errores.append(f"{que}: ningún momento `tablero` la pone: súmala a uno o quítala")
    for i in {i for i in usan if usan.count(i) > 1}:
        errores.append(f"tablero: «{i}» entra dos veces; una vez puesta, se queda")
    for h in tab.get("hilos") or []:
        if not (isinstance(h, list) and len(h) in (2, 3) and all(x in ids for x in h[:2]) and h[0] != h[1] and (len(h) == 2 or h[2] == "?")):
            errores.append(f'tablero: el hilo {json.dumps(h, ensure_ascii=False)} une dos `id` distintos (con "?" al final si es solo una sospecha)')


def leer_abiertas(texto: str) -> dict[str, str]:
    """`- Pregunta: ¿…? — quién la deja abierta, https://…` de la investigación."""
    fuera = {}
    for linea in texto.splitlines():
        if m := re.match(r"\s*[-*]\s*(?:Pregunta|Question)\s*:\s*(.+?\?)\s*[—–-]\s*(.+)$", linea, re.I):
            fuera[" ".join(palabras_de(m[1]))] = m[2].strip()
    return fuera


def _cierre(momentos: list[dict], abiertas: dict[str, str], ques: list[str]) -> list[str]:
    fuera, suyos = [], [k for k, m in enumerate(momentos) if "preguntas" in m]
    if not momentos or suyos != [len(momentos) - 1]:
        fuera.append("el caso acaba con lo que sigue abierto: el último momento, y solo él, es `preguntas`")
    for k in suyos:
        for x in momentos[k]["preguntas"] if isinstance(momentos[k]["preguntas"], list) else []:
            fuente = abiertas.get(" ".join(palabras_de(str(x))))
            if fuente is None:
                fuera.append(f"{ques[k]}: «{x}» no está en `## Preguntas abiertas` de fuentes/investigacion.md: `- Pregunta: {x} — <quién la deja abierta>, https://…`")
            elif "http" not in fuente:
                fuera.append(f"{ques[k]}: la pregunta «{x}» no dice en qué página sigue abierta (su https://…)")
    return fuera


def _en_pantalla(que: str, t: str, m: dict, dicho: str, datos: dict) -> dict:
    """Lo que un momento pone en pantalla, como lo comprueba `hechos.errores_de`."""
    d, personas = partes_de(m), datos.get("personas") or {}
    hecho = m.get("hecho")
    item = {"que": que, "textos": textos_de(m, datos), "hecho": hecho, "dicho": dicho, "citas": {}, "nombres": {},
            "pide": TRATAMIENTOS[t]["fuentes"], "fechas": {str(d.get("fecha") or "")}}
    if t == "ficha" and not hecho:
        item["hecho"] = personas[d["ficha"]].get("hecho")
    if t == "tablero" and not hecho:
        piezas = {p["id"]: p for p in datos["tablero"]["piezas"]}
        suyos = [personas[piezas[i]["persona"]].get("hecho") for i in d["tablero"] if "persona" in piezas[i]]
        item["hecho"] = [x for h in suyos for x in ([h] if isinstance(h, str) else h or [])] or None
    if t == "recorte":
        item["citas"] = {f"el `{k}`": d.get(k) for k in ("titular", "texto")}
        item["nombres"] = {f"el medio «{d['medio']}»": d["medio"]}
    if t == "documento":
        # Lo tachado en el original es un corte de la cita.
        item["textos"] = [x.replace(RESERVADO, " ") for x in item["textos"]]
        item["citas"] = {f"la página {n + 1}": p.replace(RESERVADO, "…") for n, p in enumerate(d["paginas"])}
        item["nombres"] = {f"de quién es («{d['organo']}»)": d["organo"]}
    if t == "testimonios":
        item["citas"] = {f"lo que dice {personas[x['persona']]['nombre']}": x["dice"] for x in d["testimonios"]}
        item["fechas"] = {str(x.get("cuando") or "") for x in d["testimonios"]}
    imagenes = [x["foto"] if "foto" in x else x["clip"] for x in archivos_de(m, personas)]
    if imagenes:
        item["imagen"] = imagenes
    return item


def _imagen_de_persona(que: str, m: dict, personas: dict, imagenes: dict) -> list[str]:
    """La foto de una persona: ninguna de un menor, y la de una víctima solo con su licencia escrita."""
    p = personas.get(m.get("persona")) if m.get("muestra") == "persona" else None
    if not p:
        return []
    if p.get("menor"):
        return [f"{que}: {p['nombre']} era menor: ninguna imagen suya"]
    ruta = str(m.get("foto", m.get("clip")))
    if es_local(ruta) and not re.search(r"licen|dominio p|public domain|permiso|autoriz|permission|\bcc\b", imagenes.get(ruta, ""), re.I):
        return [f"{que}: en {ruta} se ve a {p['nombre']}: su línea `- Imagen:` dice con qué licencia o permiso se publica"]
    return []


def _ritmo(duran: list[tuple[int, str, float]], version: dict, de: str) -> list[str]:
    fuera = []
    for k, palabra, s in duran:
        if s > version["tope"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de} con lo mismo en pantalla: pon otro momento en medio "
                         f"(cada uno dura de {version['pide'][0]} a {version['pide'][1]} s)")
        elif s < version["minimo"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de}, no da tiempo a verlo: quítalo o dale más texto")
    return fuera


def _guion(partes: list[dict], raros: list[str]) -> list[str]:
    nombres = [p["parte"] for p in partes]
    errores = [f"guion.md: el título «{r}» no es una parte del caso" for r in raros]
    if nombres != list(PARTES):
        errores.append("guion.md: el caso va en cuatro partes, en este orden y con su título: "
                       + ", ".join(f"`## {p.capitalize()}`" for p in PARTES)
                       + (f". Hay: {', '.join(n or '(texto antes del primer título)' for n in nombres)}" if nombres else ""))
    return errores + [f"guion.md: «{p['parte']}» no dice nada" for p in partes if not p["texto"]]


def _capitulos(momentos: list[dict], inicios: list[int], total: int, version: str) -> list[str]:
    suyos = [k for k, m in enumerate(momentos) if "capitulo" in m]
    if version == "corta":
        return [f"momento {k + 1}: la corta no lleva capítulos" for k in suyos]
    if not suyos:
        return ["la larga va en capítulos: un momento `capitulo` cada 1 o 2 minutos"]
    fuera = [] if momentos[suyos[0]].get("parte") == PARTES[1] else ["el primer `capitulo` abre la investigación: antes va lo último que se supo, sin título"]
    return fuera + capitulos_mal([inicios[k] / VOZ for k in suyos], total / VOZ)


def leer(proyecto: Path) -> tuple[dict, list[str]]:
    archivo = proyecto / "expediente.json"
    if not archivo.exists():
        return {}, ["falta expediente.json en la raíz del proyecto"]
    try:
        datos = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except ValueError as e:
        return {}, [f"expediente.json no es JSON: {e}"]
    return (datos, []) if isinstance(datos, dict) else ({}, ["expediente.json es un objeto con `aspecto`, `titulo` y `momentos`"])


def _arriba(datos: dict, formato: str | None) -> tuple[str, str, list[str]]:
    errores = errores_mojibake(datos)
    if sobran := set(datos) - ARRIBA:
        errores.append(f"clave(s) que no van: {', '.join(sorted(sobran))}")
    formato = formato or datos.get("formato", "vertical")
    if formato not in FORMATOS:
        errores.append(f'`formato` «{formato}»: va "vertical" u "horizontal"')
        formato = "vertical"
    if datos.get("version") not in (None, *VERSIONES):
        errores.append('`version` es "corta" o "larga"')
    if datos.get("dura") is not None and not (es_numero(datos["dura"]) and 20 <= datos["dura"] <= 1200):
        errores.append("`dura` son los segundos que pidió el usuario, de 20 a 1200")
    if datos.get("idioma", "es") not in IDIOMAS:
        errores.append('`idioma` es "es" o "en": el de los letreros que pone el estilo')
    corrige = datos.get("corrige", {})
    if not isinstance(corrige, dict) or not all(isinstance(v, str) and k.strip() and v.strip() for k, v in corrige.items()):
        errores.append('`corrige` es {"lo que se oyó": "como se escribe"}')
    for k, hay in (("musica", ambiente.MUSICAS), ("ambiente", ambiente.AMBIENTES)):
        if datos.get(k) not in (None, "ninguno", *hay):
            errores.append(f"`{k}` es {', '.join(hay)} o ninguno")
    for k in ("titulo", "portada_titulo"):
        if not isinstance(datos.get(k), str) or not datos[k].strip():
            errores.append(f"falta `{k}`" + (" (de 2 a 5 palabras)" if k == "portada_titulo" else ""))
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    version = version_de(datos, formato)
    if malos := mal_escrito(datos):
        errores += malos
    elif datos.get("monetizar") and version == "larga":
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    return formato, version, errores


def revisar(proyecto: Path, formato: str | None = None) -> tuple[dict, list[str]]:
    """Todo lo que falla, de una vez, y lo leído: `{"formato", "version", "datos", "momentos", "partes", "imagenes", "avisos"}`."""
    datos, errores = leer(proyecto)
    if errores:
        return {}, errores
    for f in ("guion.md", base_hechos.ARCHIVO):
        if not (proyecto / f).exists():
            errores.append(f"falta {f}")
        elif malo := roto((proyecto / f).read_text(encoding="utf-8-sig")):
            errores.append(f"{f} tiene la codificación rota («{malo}»): UTF-8 leído como latin-1; reescríbelo en UTF-8")
    if errores:
        return {}, errores
    formato, version, malos = _arriba(datos, formato)
    errores, avisos, regla = errores + malos, [], VERSIONES[version]
    errores += (malos := variedad.aspecto_mal(datos.get("aspecto"), aspecto.CLAVES, "este caso"))
    if not malos:
        avisos += variedad.avisos(proyecto, "expediente.json", huella, aspecto.CLAVES)
    personas = _personas(datos, errores)

    partes, raros = leer_guion((proyecto / "guion.md").read_text(encoding="utf-8-sig"))
    errores += _guion(partes, raros)
    texto = " ".join(p["texto"] for p in partes)
    dichas = palabras_de(texto)
    errores += guion_mal(len(dichas), rango(datos, version), f"el caso en su versión {version}")
    errores += _respeto("guion.md", texto, personas)

    momentos = datos.get("momentos")
    if not isinstance(momentos, list) or not momentos or not all(isinstance(m, dict) for m in momentos):
        return {}, [*errores, "`momentos` es la lista de lo que se ve, cada uno con su `palabra`"]
    _tablero(datos, momentos, errores)
    indices, malos = anclar(momentos, dichas, "el guion")
    errores += malos
    de_parte = [p["parte"] for p in partes for _ in palabras_de(p["texto"])]
    entran = [0, *indices[1:]]
    se_dice = dichos(texto, entran)
    ques = [f"momento {k + 1} («{m.get('palabra', '')}»)" for k, m in enumerate(momentos)]
    orden = [tratamiento_de(m) for m in momentos]
    repite, pantalla, leidos = variedad.seguidos(orden, ques), [], []
    bien_arriba = not errores
    for k, m in enumerate(momentos):
        que, i, t = ques[k], entran[k], orden[k]
        leidos.append({**m, "parte": de_parte[i] if 0 <= i < len(de_parte) else ""})
        if not t:
            errores.append(f"{que}: lleva uno de {', '.join(TRATAMIENTOS)}, y uno solo")
            continue
        if k in repite and t != "teoria":  # las teorías se comparan una detrás de otra
            errores.append(repite[k])
        if t == "teoria" and leidos[-1]["parte"] not in ("", PARTES[2]):
            errores.append(f"{que}: una `teoria` va en la parte de las teorías, después de lo que se investigó")
        if not _forma(proyecto, que, t, m, datos, errores):
            continue
        if t not in ("tablero", "ficha") or bien_arriba:
            pantalla.append(_en_pantalla(que, t, m, se_dice[k], datos))
        errores += _respeto(que, ". ".join(textos_de(m, datos)), personas, t in ("testimonios", "recorte", "documento"))
        if t not in ("tablero", "ficha") or bien_arriba:
            errores += _en_que_quedo(que, m, se_dice[k], texto, datos)
    # Los números del título y de la portada también salen de un hecho.
    todos = re.findall(r"^#{2,4}\s+(H\d+)\b", (proyecto / base_hechos.ARCHIVO).read_text(encoding="utf-8-sig"), re.M)
    pantalla.append({"que": "titulo y portada_titulo", "textos": [str(datos.get("titulo") or ""), str(datos.get("portada_titulo") or "")],
                     "hecho": list(dict.fromkeys(todos)), "dicho": "según"})
    r = base_hechos.revisar(proyecto, texto, pantalla, exige=True)
    errores += r.errores
    _justicia(personas, r.hechos, errores, avisos)
    errores += _respeto("titulo", f"{datos.get('titulo') or ''}. {datos.get('portada_titulo') or ''}", personas)
    for k, m in enumerate(momentos):
        errores += _imagen_de_persona(ques[k], m, personas, r.imagenes)
    errores += _solo_letras(momentos, orden, ques)
    if "preguntas" in orden and orden[orden.index("preguntas") - 1] != "mesa":
        errores.append("antes de las preguntas va un momento `\"mesa\": true`: la cámara se aleja y se ve todo lo que se sabe")
    if version == "larga":
        errores += _llenos(momentos, datos["aspecto"].get("epoca") if isinstance(datos.get("aspecto"), dict) else None)
    errores += variedad.pocos([t for t in orden if t in PROPIOS], regla["tratamientos"], f"un caso en su versión {version}, sin contar foto, clip, capítulo ni preguntas,")
    investigacion = (proyecto / base_hechos.ARCHIVO).read_text(encoding="utf-8-sig")
    errores += _cierre(momentos, leer_abiertas(investigacion), ques)
    if len([t for t in orden if t == "teoria"]) < 2:
        errores.append("un caso abierto tiene más de una explicación: dos momentos `teoria` o más, cada una con lo que va a favor y en contra")
    if all(i >= 0 for i in indices):
        inicios = [0, *indices[1:], len(dichas)]
        errores += _ritmo([(k, str(m.get("palabra", "")), (b - a) / VOZ) for k, (m, a, b) in enumerate(zip(momentos, inicios, inicios[1:]))],
                          regla, "(estimados)")
        errores += _capitulos(leidos, inicios, len(dichas), version)
    return {"formato": formato, "version": version, "datos": datos, "momentos": leidos, "hechos": r.hechos, "partes": partes,
            "imagenes": r.imagenes, "avisos": [*avisos, *r.avisos]}, list(dict.fromkeys(errores))


def ritmo_de_la_voz(momentos_t: list[dict], version: str, total: float, dura: tuple[float, float]) -> list[str]:
    """Lo mismo con la voz de verdad (`t0`, `t1`), antes de renderizar."""
    fuera = _ritmo([(k, str(m.get("palabra", "")), m["t1"] - m["t0"]) for k, m in enumerate(momentos_t)], VERSIONES[version], "de voz")
    fuera += voz_mal(total, dura, "el caso")
    if version == "larga":
        fuera += capitulos_mal([t for t, _ in entradas_de(momentos_t)], total, "de voz")
    return fuera


def entradas_de(momentos_t: list[dict]) -> list[tuple[float, str]]:
    """Los capítulos, con el segundo en que entran, como los pide `capitulos.py`."""
    return [(m["t0"], str(m["capitulo"])) for m in momentos_t if "capitulo" in m]
