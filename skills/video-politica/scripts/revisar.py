"""revisar.py — todo lo que se comprueba de un análisis antes de gastar voz y render: la forma de `montaje.json`, los hechos,
lo que no se puede decir de nadie, la otra versión y el ritmo. `revisar(proyecto)` devuelve lo leído (con sus `avisos`, que
no paran) y **todos** los errores de una vez; `ritmo_de_la_voz` mide lo mismo con los segundos de la voz de verdad.

Solo para los proyectos de análisis (`es_analisis`): uno de antes, con sus fotos y titulares, sigue por `hacer.py` como siempre.

Qué se ve en cada escena, uno de `TRATAMIENTOS`:

    {"palabra": "la contraloría escribió", "hecho": "H3", "documento": {"emisor", "pagina", "fecha", "texto", "marca", "claro"}}
"""
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import hechos as base_hechos  # noqa: E402
from maqueta import LUGARES, UNIDADES  # noqa: E402
import variedad  # noqa: E402
from bancos import revisar_item  # noqa: E402
from capitulos import VOZ, capitulos_mal, guion_mal, rango, version_de, voz_mal  # noqa: E402
from monetizar import mal_escrito  # noqa: E402
from momentos import anclar, errores_mojibake, palabras_de, roto  # noqa: E402
from numeros import con_punto  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
IDIOMAS = ("es", "en")
# Por versión: cuánto pasa sin que cambie nada en pantalla, en segundos. `pide` es la meta; pasado `tope`, la revisión no deja
# seguir. Una escena por debajo de `minimo` no da tiempo a leerse.
VERSIONES = {
    "corta": {"pide": (4, 7), "tope": 9.0, "minimo": 2.0, "tratamientos": 5},
    "larga": {"pide": (5, 9), "tope": 11.0, "minimo": 2.5, "tratamientos": 7},
}
# El análisis, en orden, como títulos de guion.md. En pantalla no se leen.
PARTES = ("gancho", "decisión", "impacto", "pruebas", "la otra versión", "cierre")

# ---------- La forma de cada tratamiento ----------
# Un campo es (qué es, cuánto cabe, si no puede faltar). `t`, un texto; `n`, un número; `img`, una foto; `golpe`, la palabra
# del guion donde entra esa parte.
T = lambda tope, pide=True: ("t", tope, pide)
GOLPE = {"palabra": ("golpe", 40, False), "vez": ("vez", 0, False)}
LADO = {"rotulo": T(30), "valor": T(18, False), "foto": ("img", 0, False), **GOLPE}
# Lo que se levanta con cada decisión y cómo se va de un lugar a otro del mapa.
PLANOS, CRUCES = ("puente", "edificio"), ("ferri", "camino")
PRECIOS = {"precios": ("precios", 0, False)}
PARTE = {"quien": T(44), "que": T(60, False), "maqueta": ("dibujo", LUGARES, False), **GOLPE}
TRATAMIENTOS = {
    "documento": {"emisor": T(48), "titulo": T(90, False), "pagina": T(24), "fecha": T(24), "texto": T(260), "marca": T(120),
                  "claro": T(90, False), "foto": ("img", 0, False), "zona": ("zona", 4, False)},
    "cifra": {"valor": T(16), "que": T(80), "unidad": T(40, False), "serie": ("serie", 24, True), "meta": ("obj", {"valor": ("n", 0, True), "que": T(34), **GOLPE}, False),
              "dibujo": ("dibujo", UNIDADES, False), "de": T(50, False), **PRECIOS},
    "antes_despues": {"titulo": T(60, False), "antes": ("obj", LADO, True), "despues": ("obj", LADO, True), "cambio": T(30, False), "maqueta": ("dibujo", LUGARES, False),
                      "de": T(50, False), **PRECIOS},
    "decisiones": {"titulo": T(60, False), "pasos": ("lista", {"fecha": T(16), "que": T(64), "quien": T(34, False), **GOLPE}, (3, 5)),
                   "plano": ("dibujo", PLANOS, False), **PRECIOS},
    "quien": {"titulo": T(60, False), "decide": ("obj", PARTE, True), "paga": ("obj", PARTE, True), "recibe": ("obj", PARTE, False)},
    "promesa": {"promesa": T(90), "resultado": T(90), "meta": ("n", 0, True), "logrado": ("n", 0, True), "unidad": T(24), "dibujo": ("dibujo", UNIDADES, False), **GOLPE},
    "declaracion": {"texto": T(170), "quien": T(36), "cargo": T(48), "donde": T(48), "fecha": T(24), "contexto": T(130),
                    "foto": ("img", 0, False), "foco": ("zona", 2, False)},
    "mapa": {"titulo": T(60), "lugares": ("lista", {"nombre": T(26), "dato": T(40, False), "lon": ("n", 180, False), "lat": ("n", 84, False),
                                                   "x": ("n", 1, False), "y": ("n", 1, False), "isla": ("si", 0, False), **GOLPE}, (1, 4)),
             "inventado": ("si", 0, False), "cruza": ("obj", {"en": ("dibujo", CRUCES, True), "valor": T(12), "que": T(30), **GOLPE}, False)},
    "foto": {"archivo": ("img", 0, True), "titular": T(80, False), "fecha": T(24, False), "lugar": T(40, False), "ilustra": ("ilustra", 0, False),
             "foco": ("zona", 2, False)},
    "version": {"quien": T(48), "fecha": T(24), "texto": T(180, False), "sin_respuesta": T(130, False),
                "intentos": ("lista", {"fecha": T(16), "como": T(34), **GOLPE}, (1, 3)),
                "cifra": ("obj", {"valor": T(12), "que": T(60), "dibujo": ("dibujo", (*UNIDADES, *LUGARES), False), **GOLPE}, False), "datos": ("obj", {"texto": T(120), **GOLPE}, False)},
    "cierre": {"hechos": ("lista", {"texto": T(74), "hecho": ("hecho", 0, True), **GOLPE}, (2, 3)), "pregunta": ("obj", {"texto": T(120), **GOLPE}, True)},
    "capitulo": {"titulo": T(44), "dibujo": ("dibujo", (*UNIDADES, *LUGARES), False)},
}
# Cuántas fuentes pide su hecho (0: solo si lleva un número, una fecha o una cita).
FUENTES = {"cifra": 2, "promesa": 2, "antes_despues": 2, "foto": 0, "capitulo": 0}

# ---------- El dinero y los porcentajes ----------
# Un precio de 2018 y uno de 2025 no se comparan sin decir si se descontó la inflación.
DINERO = {"euro", "euros", "dolar", "dolares", "peso", "pesos", "sol", "soles", "bolivianos", "reales", "quetzales", "lempiras", "colones", "guaranies", "costo", "costos",
          "coste", "costes", "cuesta", "costaba", "gasto", "gastos", "presupuesto", "precio", "precios", "salario", "salarios", "sueldo", "sueldos", "pension", "pensiones",
          "deuda", "inversion", "recaudacion", "impuestos", "contrato", "adjudica", "adjudico", "dollars", "pounds", "cost", "costs", "spending", "budget", "price", "prices",
          "wage", "wages", "salary", "debt", "investment", "contract", "revenue", "taxes"}

# ---------- En qué quedó una acusación ----------
# `- Causa: <estado>, <fecha>` en su hecho: el estado, con lo que se puede escribir y cómo sale en pantalla.
CAUSAS = {
    "investigación": (("en investigacion", "investigacion", "under investigation"), {"es": "Investigada", "en": "Investigated"}),
    "juicio": (("en juicio", "juicio", "on trial"), {"es": "En juicio", "en": "On trial"}),
    "absolución": (("absuelto", "absuelta", "absueltos", "absueltas", "absolucion", "acquitted"), {"es": "Con absolución", "en": "Acquitted"}),
    "archivada": (("archivada", "archivado", "sobreseida", "desestimada", "dismissed"), {"es": "Archivada", "en": "Dismissed"}),
    "sin causa": (("sin causa", "sin causa abierta", "no case"), {"es": "Sin causa abierta", "en": "No case opened"}),
}
# Una causa que acabó bien para el acusado se cuenta también con la voz, o en el texto de su escena.
ACABADAS = {"absolución": ("absuelto", "absuelta", "absueltos", "absueltas", "absolvio", "absolvieron", "absolucion", "acquitted", "acquittal"),
            "archivada": ("archivo", "archivada", "archivado", "archivaron", "sobreseida", "sobreseyo", "desestimo", "desestimada", "dismissed")}
# De todo lo que se dice, lo menos que se lleva la otra versión.
VERSION_MINIMA = 0.12

# ---------- Lo que no se dice de nadie sin una sentencia ----------
DELITOS = ("corrupcion", "corrupto", "corrupta", "corruptos", "corruptas", "fraude", "fraudes", "robo", "robaron", "robar", "roban", "malversacion",
           "malverso", "malversaron", "peculado", "soborno", "sobornos", "cohecho", "estafa", "estafo", "estafaron", "lavado de dinero",
           "blanqueo", "desvio fondos", "desviaron fondos", "desvio de fondos", "desvio dinero", "enriquecimiento ilicito", "prevaricacion",
           "culpable", "culpables", "cometio un delito", "cometieron un delito", "cometio delitos", "cometieron delitos", "ladron", "ladrones", "complice", "complices",
           "encubrio", "encubrieron", "se quedo con el dinero", "corruption", "corrupt", "fraud", "embezzlement", "embezzled", "bribe", "bribes", "bribery", "stole",
           "money laundering", "guilty", "committed a crime", "committed crimes", "crook", "crooks")
INTENCION = ("a proposito", "a sabiendas", "deliberadamente", "intencionadamente", "intencionalmente", "de mala fe", "con dolo", "beneficio propio",
             "para enriquecerse", "para beneficiar a", "para favorecer a", "para tapar", "para ocultar", "mintio", "mintieron", "miente", "mienten", "mentira",
             "mentiras", "traicion", "traiciono", "on purpose", "deliberately", "knowingly", "personal gain", "to cover up", "lied", "liar", "betrayed")
# Una palabra así en el nombre de una oficina o de una ley no acusa a nadie: «la ley contra el fraude».
NOMBRA = ("contra el", "contra la", "contra los", "contra las", "contra", "against", "anti", "lucha contra la")
# «No fue acusado de fraude» o «no hay pruebas de un soborno» tampoco: un «no» y una de estas, antes y en la misma frase.
NO_FUE = {"no", "nunca", "nadie", "ningun", "ninguna", "sin", "not", "never", "nobody", "without", "wasn", "weren", "isn"}
DE_QUE = {"acusado", "acusada", "acusados", "acusadas", "acusa", "acuso", "acusan", "imputado", "imputada", "investigado", "investigada", "condenado", "condenada", "procesado",
          "procesada", "prueba", "pruebas", "indicios", "cargos", "denuncia", "hay", "hubo", "accused", "charged", "convicted", "evidence", "proof", "was", "were"}
# Lo que decide un tribunal. Que lo haya mirado uno (o uno de cuentas), que no haya sentencia o que absolviera no prueba nada.
SENTENCIA = {"sentencia", "sentencias", "sentenciado", "sentenciada", "sentenciados", "condena", "condenas", "condenado", "condenada", "condenados", "condenadas",
             "convicted", "conviction", "convictions", "sentenced", "verdict"}
NIEGA = {"no", "sin", "ni", "ninguna", "nunca", "without", "not", "never", "absuelto", "absuelta", "absolvio", "acquitted", "acquittal"}
# En la pregunta del cierre, además, lo que insinúa sin decirlo.
INSINUA = ("negligencia", "casualidad", "coincidencia", "sera que", "quien se lo llevo", "quien se quedo", "que esconde", "que esconden", "que oculta",
           "que ocultan", "a quien protege", "de verdad crees", "incompetencia", "te parece normal", "hasta cuando", "negligence", "coincidence", "what are they hiding",
           "who are they protecting", "incompetence")
ELECCION = {"eleccion", "elecciones", "electoral", "campana", "candidato", "candidata", "candidatos", "votar", "voto", "votos", "urnas", "balotaje", "referendum",
            "plebiscito", "election", "elections", "candidate", "candidates", "ballot", "vote", "voters"}
HECHA_CON_IA = re.compile(r"\bIA\b|inteligencia artificial|\bAI\b|artificial intelligence|generad[ao] (?:con|por)", re.I)


def es_analisis(proyecto: Path) -> bool:
    """Si el proyecto es de los de ahora: nació con `nuevo.py`, que pide sus hechos, o su montaje ya elige un aspecto. Los
    demás son de antes y se hacen igual que antes."""
    if base_hechos.los_pide(proyecto):
        return True
    try:
        return "aspecto" in json.loads((Path(proyecto) / "montaje.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError, TypeError):
        return False


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def tratamiento_de(e: dict) -> str | None:
    """Qué se ve en una escena: la clave de su tratamiento, o None si lleva ninguna o más de una."""
    suyos = [t for t in TRATAMIENTOS if t in e]
    return suyos[0] if len(suyos) == 1 else None


def huella(datos: dict) -> dict:
    """Cómo es un análisis, para no repetir el de al lado (`variedad.avisos`)."""
    return {"aspecto": datos["aspecto"], "orden": [tratamiento_de(e) for e in datos["escenas"]]}


def archivos_de(e: dict) -> list[dict]:
    """Las fotos de una escena, en el orden en que las dibuja el director."""
    t = tratamiento_de(e)
    d = e[t]
    if t == "foto":
        return [{"foto": str(d.get("archivo") or "")}]
    if t in ("documento", "declaracion"):
        return [{"foto": d["foto"]}] if d.get("foto") else []
    if t == "antes_despues":
        return [{"foto": d[k]["foto"]} for k in ("antes", "despues") if isinstance(d.get(k), dict) and d[k].get("foto")]
    return []


def solo_letra(e: dict) -> bool:
    """Si una escena no enseña más que palabras: ni una foto, ni una gráfica, ni un papel."""
    t = tratamiento_de(e)
    d = e[t] if isinstance(e[t], dict) else {}
    return t in ("capitulo", "cierre") or (t == "declaracion" and not d.get("foto")) or (t == "version" and not (d.get("cifra") or d.get("intentos")))


def trozos(e: dict) -> list[dict]:
    """Las partes de una escena que pueden entrar con su propia `palabra`, en el orden en que se ven."""
    t = tratamiento_de(e)
    d = e[t] if t else {}
    if t == "antes_despues":
        return [d["despues"]]
    if t == "promesa":
        return [d]
    if t == "quien":
        return [d[k] for k in ("decide", "paga", "recibe") if isinstance(d.get(k), dict)]
    if t == "version":
        return [x for x in (d.get("cifra"), *(d.get("intentos") or []), d.get("datos")) if isinstance(x, dict)]
    if t == "cierre":
        return [*d["hechos"], d["pregunta"]]
    if t == "cifra":
        return [d["meta"]] if isinstance(d.get("meta"), dict) else []
    if t == "mapa":
        return [*(d.get("lugares") or []), *([d["cruza"]] if isinstance(d.get("cruza"), dict) else [])]
    return list(d.get("pasos") or []) if t == "decisiones" else []


def golpes(escenas: list[dict]) -> tuple[list[dict], list[tuple[int, int | None]]]:
    """Todo lo que entra en una palabra, en orden: cada escena y, detrás, sus partes con `palabra`. Lo segundo dice de quién es
    cada uno: (escena, parte), con la parte en None si es la escena misma."""
    van, de = [], []
    for k, e in enumerate(escenas):
        van.append({c: e[c] for c in ("palabra", "vez") if c in e})
        de.append((k, None))
        for j, x in enumerate(trozos(e)):
            if x.get("palabra"):
                van.append({c: x[c] for c in ("palabra", "vez") if c in x})
                de.append((k, j))
    return van, de


def nombre_de_golpe(escenas: list[dict], k: int, j: int | None) -> str:
    return f"escena {k + 1} («{escenas[k].get('palabra', '')}»)" + ("" if j is None else f", parte {j + 1}")


def por_escenas(dicho: str, escenas: list[dict], de: list[tuple[int, int | None]]) -> str:
    """`anclar` cuenta momentos: aquí son escenas y sus partes."""
    return re.sub(r"momento (\d+) \(«[^»]*»\)", lambda m: nombre_de_golpe(escenas, *de[int(m[1]) - 1]), dicho).replace("el momento anterior", "lo anterior")


def leer_guion(texto: str) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]`, y los títulos que no son una parte. Lo que va en negrita no se
    dice, como en los demás estilos."""
    partes: list[dict] = []
    raros = []
    for linea in texto.splitlines():
        s = linea.strip()
        if not s or s.startswith("**"):
            continue
        if s.startswith("#"):
            titulo = " ".join(palabras_de(s))
            parte = next((p for p in PARTES if titulo.startswith((" ".join(palabras_de(p)), " ".join(palabras_de(p)).removeprefix("la ")))), None)
            if parte:
                partes.append({"parte": parte, "texto": ""})
            elif partes or not s.startswith("# "):
                raros.append(s.lstrip("# "))
        elif partes:
            partes[-1]["texto"] += (" " if partes[-1]["texto"] else "") + s
        else:
            partes.append({"parte": "", "texto": s})
    return partes, raros


# ---------- La forma ----------

def _campos(que: str, d, regla: dict, errores: list[str]) -> bool:
    """Las claves y los valores de un objeto contra su regla. Devuelve si se puede seguir mirando."""
    if not isinstance(d, dict):
        errores.append(f"{que}: es un objeto con {', '.join(regla)}")
        return False
    antes = len(errores)
    if sobran := set(d) - set(regla):
        errores.append(f"{que}: no lleva {', '.join(sorted(sobran))} (lleva {', '.join(regla)})")
    for k, (tipo, tope, pide) in regla.items():
        v = d.get(k)
        if tipo == "lista":
            menos, mas = pide
            if v is None and k == "intentos":  # solo con `sin_respuesta`: lo mira `_forma`
                continue
            if not isinstance(v, list) or not menos <= len(v) <= mas:
                errores.append(f"{que}: `{k}` es una lista de {menos} a {mas}")
            else:
                for n, x in enumerate(v):
                    _campos(f"{que}, `{k}` {n + 1}", x, tope, errores)
        elif v is None:
            if pide:
                errores.append(f"{que}: falta `{k}`")
        elif tipo == "obj":
            _campos(f"{que}, `{k}`", v, tope, errores)
        elif tipo in ("t", "golpe", "img"):
            if not isinstance(v, str) or not v.strip():
                errores.append(f"{que}: `{k}` es un texto")
            elif tope and len(v) > tope:
                errores.append(f"{que}: `{k}` tiene {len(v)} caracteres y caben {tope}")
        elif tipo == "n" and (not es_numero(v) or (tope and abs(v) > tope)):
            errores.append(f"{que}: `{k}` es un número" + (f" de -{tope} a {tope}" if tope else ""))
        elif tipo == "dibujo" and v not in tope:
            errores.append(f"{que}: `{k}` es {', '.join(tope)}")
        elif tipo == "si" and v is not True:
            errores.append(f"{que}: `{k}` es true, o no se pone")
        elif tipo == "vez" and (not isinstance(v, int) or isinstance(v, bool) or v < 1):
            errores.append(f"{que}: `vez` es 1, 2, 3…")
        elif tipo == "zona" and not (isinstance(v, list) and len(v) == tope and all(es_numero(x) and 0 <= x <= 1 for x in v)):
            errores.append(f"{que}: `{k}` son {tope} números de 0 a 1")
        elif tipo == "ilustra" and v not in (True, "ia"):
            errores.append(f'{que}: `ilustra` es true (la imagen no es la del hecho) o "ia" (se hizo con IA)')
        elif tipo == "serie" and not (isinstance(v, list) and 2 <= len(v) <= tope and all(
                isinstance(p, list) and len(p) == 2 and isinstance(p[0], (str, int)) and len(str(p[0])) <= 12 and es_numero(p[1]) for p in v)):
            errores.append(f'{que}: `serie` es la gráfica de la cifra: de 2 a {tope} puntos ["2023", 12.4]')
        elif tipo == "precios" and v is not False and v != "corrientes" and not (isinstance(v, int) and 1800 <= v <= 2100):
            errores.append(f'{que}: `precios` es "corrientes" (sin descontar la inflación), el año al que se pasaron (2025), o false si no es dinero')
        elif tipo == "hecho" and not base_hechos._ids(v):
            errores.append(f'{que}: `hecho` es "H3" o ["H3", "H5"]')
    return len(errores) == antes


def _forma(proyecto: Path, que: str, t: str, e: dict, errores: list[str]) -> bool:
    if fuera := set(e) - {"palabra", "vez", "hecho", t}:
        errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(fuera))}")
    if not _campos(f"{que}, `{t}`", e[t], TRATAMIENTOS[t], errores):
        return False
    d, antes = e[t], len(errores)
    for item in archivos_de(e):
        revisar_item(proyecto, que, item, errores)
    if t == "documento":
        if d.get("foto") and not d.get("zona"):
            errores.append(f"{que}: con la `foto` del documento va `zona`: [x, y, ancho, alto] de la frase, de 0 a 1")
        if d["marca"] not in d["texto"]:
            errores.append(f"{que}: `marca` es la frase que se subraya: tiene que estar, tal cual, en el `texto`")
    if t == "antes_despues":
        for k in ("antes", "despues"):
            if bool(d[k].get("valor")) == bool(d[k].get("foto")):
                errores.append(f"{que}: `{k}` lleva su `valor` o su `foto`, uno de los dos")
        if bool(d["antes"].get("foto")) != bool(d["despues"].get("foto")):
            errores.append(f"{que}: los dos lados llevan lo mismo, su `valor` o su `foto`: así se comparan")
        for k in ("antes", "despues"):
            if d[k].get("valor") and not base_hechos.numeros(d[k]["valor"]):
                errores.append(f"{que}: el `valor` de `{k}` lleva un número: con él se dibuja su columna")
        if d["antes"].get("palabra"):
            errores.append(f"{que}: el `antes` entra con la escena: la `palabra` es del `despues`")
    if t == "promesa" and (d["meta"] <= 0 or d["logrado"] < 0):
        errores.append(f"{que}: `meta` es más de 0 y `logrado`, 0 o más")
    if t == "cifra" and len({p[1] for p in d["serie"]}) == 1:
        errores.append(f"{que}: la `serie` no sube ni baja: esta cifra no pide una gráfica")
    if t == "cifra" and d.get("meta") and d["meta"]["valor"] <= 0:
        errores.append(f"{que}: el `valor` de la `meta` es más de 0")
    if t == "mapa":
        for p in d["lugares"]:
            pide = ("x", "y") if d.get("inventado") else ("lon", "lat")
            if [k for k in ("lon", "lat", "x", "y") if k in p] != list(pide) or (d.get("inventado") and min(p["x"], p["y"]) < 0):
                errores.append(f"{que}: «{p['nombre']}» lleva " + ("`x` e `y`, de 0 a 1: su sitio en el mapa inventado, y ninguna coordenada" if d.get("inventado") else "`lon` y `lat`, las suyas de verdad; "
                               "si el lugar no existe, `\"inventado\": true` en el mapa, y `x` e `y`"))
        if d.get("cruza") and len(d["lugares"]) < 2:
            errores.append(f"{que}: `cruza` va de un lugar a otro: pide dos")
    errores += _cuentas(que, t, d)
    if t == "foto":
        if d.get("ilustra"):
            if d.get("fecha") or d.get("lugar"):
                errores.append(f"{que}: `ilustra` es para una imagen que no es la del hecho: no lleva `fecha` ni `lugar`")
        elif not (d.get("fecha") and d.get("lugar")):
            errores.append(f"{que}: una foto de verdad lleva `fecha` y `lugar`; si no la hay, dibújalo; una genérica, solo para algo genérico, lleva `\"ilustra\": true` (y `\"ia\"` si se hizo con IA)")
    if t == "version" and bool(d.get("texto")) == bool(d.get("sin_respuesta")):
        errores.append(f"{que}: `version` lleva el `texto` de su respuesta o `sin_respuesta`, uno de los dos")
    if t == "version" and d.get("sin_respuesta") and d.get("cifra"):
        errores.append(f"{que}: `cifra` es la que respalda su respuesta: con `sin_respuesta` no va")
    if t == "version" and bool(d.get("sin_respuesta")) != bool(d.get("intentos")):
        errores.append(f"{que}: con `sin_respuesta`, y solo con ella, van los `intentos`: cuándo y cómo se le preguntó")
    if t == "cierre" and not d["pregunta"]["texto"].strip().endswith("?"):
        errores.append(f"{que}: el cierre pregunta: su `pregunta` acaba en «?»")
    return len(errores) == antes


def _cuentas(que: str, t: str, d: dict) -> list[str]:
    """Un porcentaje dice de qué, y el dinero de años distintos, si se descontó la inflación."""
    fuera = []
    if t == "antes_despues":
        valores = [str(d[k].get("valor") or "") for k in ("antes", "despues")]
        varios = all(valores)
    elif t == "cifra":
        valores = [d["valor"], d.get("unidad") or ""]
        varios = len({m for e, _ in d["serie"] for m in re.findall(r"\b(?:18|19|20)\d\d\b", str(e))}) > 1
    elif t == "decisiones":
        valores = [p["que"] for p in d["pasos"] if base_hechos.numeros(p["que"])]
        varios = len(valores) > 1
    else:
        return fuera
    if t != "decisiones" and any("%" in v or {"porcentaje", "percent"} & set(palabras_de(v)) or "por ciento" in v.lower() for v in valores) and not d.get("de"):
        fuera.append(f"{que}: un porcentaje dice de qué: pon `de` («del presupuesto de 2025»)")
    dice = " ".join(textos_de(d))
    if varios and "precios" not in d and (DINERO & set(palabras_de(dice)) or re.search(r"[$€£¥]", dice)):
        fuera.append(f'{que}: compara dinero de años distintos: pon `precios`, "corrientes" si no se descontó la inflación o el año al que se pasó (y false si no '
                     "es dinero)")
    return fuera


def leer_causas(texto: str, hechos: dict) -> tuple[dict[str, tuple[str, str]], list[str]]:
    """En qué quedó cada acusación: `{"H8": ("juicio", "22 ene 2025")}`, y lo que falta."""
    causas, errores, actual = {}, [], None
    for linea in texto.splitlines():
        if m := re.match(r"#{1,4}\s+(?:(H\d+)\b)?", linea.strip()):
            actual = m[1]
        elif actual in hechos and (m := re.match(r"\s*[-*]\s*Causa\s*:\s*([^,]*),?\s*(.*)$", linea, re.I)):
            dice, fecha = " ".join(palabras_de(m[1])), m[2].strip()
            estado = next((k for k, (formas, _) in CAUSAS.items() if dice in formas), None)
            if dice.startswith(("conden", "convict")):
                errores.append(f"{actual}: si ya hay una condena, va como `Estado: probado`, con la sentencia y su fecha en un `Dato`")
            elif not estado:
                errores.append(f"{actual}: `Causa` es en investigación, en juicio, absuelto, archivada o sin causa, y su fecha; no «{m[1].strip()}»")
            elif not re.search(r"\b\d{4}\b", fecha):
                errores.append(f"{actual}: `Causa: {m[1].strip()}` va con la fecha de lo último que se sabe: «{m[1].strip()}, 22 ene 2025»")
            elif faltan := base_hechos.sin_respaldo(fecha, f"{hechos[actual].texto} · {hechos[actual].medios}"):
                errores.append(f"{actual}: la fecha de su `Causa` no está en sus datos ni en sus fuentes: {', '.join(faltan)}")
            if estado:
                causas[actual] = (estado, fecha)
    con_linea = {*causas, *(e.split(":")[0] for e in errores)}
    errores += [f"{i} es una acusación: di en qué va, con la fecha de lo último que se sabe: `- Causa: en investigación, 22 ene 2025` (o en juicio, absuelto, archivada, sin causa)"
                for i, h in hechos.items() if h.acusacion and i not in con_linea]
    return causas, errores


def _acabadas(escenas: list[dict], causas: dict, se_dice: list[str]) -> list[str]:
    """Una acusación que ya cayó no se cuenta como si siguiera viva."""
    return [f"escena {k + 1} («{e.get('palabra', '')}»): la causa de {i} acabó en {causas[i][0]}: dilo ahí mismo, con la voz o en su `contexto`"
            for k, e in enumerate(escenas) for i in dict.fromkeys(hechos_de(e))
            if causas.get(i, ("",))[0] in ACABADAS and "cierre" not in e
            and not set(ACABADAS[causas[i][0]]) & set(palabras_de(" ".join([se_dice[k], *textos_de(e[tratamiento_de(e)])])))]


# ---------- Los hechos ----------

def textos_de(d) -> list[str]:
    """Todo lo que una escena pone en letras, sin sus archivos, sus palabras de entrada ni las cifras de una serie."""
    if isinstance(d, str):
        return [d]
    if isinstance(d, list):
        return [x for v in d for x in textos_de(v)]
    if isinstance(d, dict):
        return [x for k, v in d.items() if k not in ("archivo", "foto", "palabra", "vez", "hecho", "serie", "zona", "foco", "ilustra", "precios", "dibujo", "maqueta", "plano", "en", "inventado", "isla", "lon", "lat", "x", "y") for x in textos_de(v)]
    return []


def _en_pantalla(que: str, t: str, e: dict, dicho: str) -> list[dict]:
    """Lo que una escena pone en pantalla, como lo comprueba `hechos.errores_de`."""
    d = e[t]
    item = {"que": que, "textos": [*textos_de(d), *([str(d["precios"])] if es_numero(d.get("precios")) else [])], "hecho": e.get("hecho"), "dicho": dicho, "pide": FUENTES.get(t, 1),
            "fechas": {str(d[k]) for k in ("fecha", "pagina", "donde", *(("titulo",) if t == "documento" else ())) if d.get(k)}, "imagen": [x["foto"] for x in archivos_de(e)]}
    if t == "cierre":
        suyos = [{"que": f"{que}, hecho {n + 1}", "textos": [x["texto"]], "hecho": x["hecho"], "dicho": dicho, "pide": 1} for n, x in enumerate(d["hechos"])]
        return [*suyos, {"que": f"{que}, la pregunta", "textos": [d["pregunta"]["texto"]], "hecho": [i for x in d["hechos"] for i in base_hechos._ids(x["hecho"])], "dicho": dicho}]
    if t == "cifra":
        item["serie"] = d["serie"]
        item["textos"] += [f"{d['meta']['valor']:g}"] if d.get("meta") else []
    if t == "promesa":
        item["textos"] += [f"{v:g}" for v in (d["meta"], d["logrado"])]
    if t == "documento":
        item["citas"], item["nombres"] = {"el `texto`": d["texto"]}, {f"quién lo firma («{d['emisor']}»)": d["emisor"]}
    if t == "declaracion":
        item["citas"], item["nombres"] = {"el `texto`": d["texto"]}, {f"quién lo dijo («{d['quien']}»)": d["quien"]}
    if t == "version":
        item["nombres"] = {f"de quién es la versión («{d['quien']}»)": d["quien"]}
        if d.get("texto"):
            item["citas"] = {"el `texto`": d["texto"]}
    return [item]


def hechos_de(e: dict) -> list[str]:
    """Los hechos de una escena, en orden: los suyos o los de su cierre."""
    if "cierre" in e:
        return [i for x in e["cierre"].get("hechos") or [] for i in base_hechos._ids(x.get("hecho"))]
    return base_hechos._ids(e.get("hecho"))


def _hay(texto: str, frases: tuple[str, ...], pregunta: bool = False) -> list[tuple[int, str]]:
    """Las `frases` que hay en un texto, con la palabra donde empiezan; sin las que solo nombran una oficina o una ley («contra el
    fraude») ni las que lo niegan («no fue acusado de fraude»). En una `pregunta` o una portada, negarlo también es insinuarlo."""
    fuera, van = [], 0
    for trozo_ in re.split(r"(?<=[.;:!?])\s+", texto):
        ps = palabras_de(trozo_)
        for f in frases:
            trozo = palabras_de(f)
            for i in range(len(ps) - len(trozo) + 1):
                if ps[i:i + len(trozo)] != trozo or any(ps[max(0, i - len(n.split())):i] == n.split() for n in NOMBRA):
                    continue
                antes = ps[max(0, i - 7):i]
                corte = max((n for n, p in enumerate(antes) if p in ("pero", "sino", "aunque", "but")), default=-1)
                antes = antes[corte + 1:]
                niega = antes[-1:] and antes[-1] in ("no", "nunca", "not", "never") or (NO_FUE & set(antes) and DE_QUE & set(antes))
                if niega and not pregunta and not {"solo", "only", "just"} & set(antes):
                    continue
                fuera.append((van + i, f))
        van += len(ps)
    return fuera


def _con_sentencia(h) -> bool:
    """Si alguna frase de lo que respalda este hecho cuenta la decisión de un tribunal, y no que falta."""
    frases = [set(palabras_de(f)) for x in (*h.datos, *h.citas) for f in re.split(r"[.;]\s", x)]
    return any(f & SENTENCIA and not f & NIEGA for f in frases)


def _acusa_sin_sentencia(que: str, encontradas: list[str], suyos: list, texto_citas: str) -> str | None:
    """Un delito o una intención, sin una acusación atribuida, una cita que lo diga o la decisión de un tribunal que lo respalde."""
    if any(h.acusacion for h in suyos) or any(_con_sentencia(h) for h in suyos):
        return None
    faltan = [f for f in encontradas if not _hay(texto_citas, (f,))]
    if not faltan:
        return None
    return (f"{que}: dice «{'», «'.join(dict.fromkeys(faltan))}» y su hecho no cita la decisión de un tribunal: cuenta lo que se decidió y lo que "
            "costó; si alguien lo acusa, ese hecho va como `Estado: acusación` y se dice quién")


def _justo(escenas: list[dict], entran: list[int], texto: str, hechos: dict) -> list[str]:
    """Nadie sale de aquí con un delito o una intención que no probó un tribunal, ni el cierre lo insinúa."""
    fuera = []
    de = lambda e: [hechos[i] for i in hechos_de(e) if i in hechos]
    citas = lambda hs: " · ".join(c for h in hs for c in h.citas)
    dichas: dict[int, list[str]] = {}
    for i, f in _hay(texto, (*DELITOS, *INTENCION)):
        k = max((n for n, a in enumerate(entran) if 0 <= a <= i), default=0)
        dichas.setdefault(k, []).append(f)
    for k, e in enumerate(escenas):
        t = tratamiento_de(e)
        if not t:
            continue
        suyos, que = de(e), f"escena {k + 1} («{e.get('palabra', '')}»)"
        if k in dichas and (mal := _acusa_sin_sentencia(f"{que}, en lo que se dice", dichas[k], suyos, citas(suyos))):
            fuera.append(mal)
        pone = [f for _, f in _hay(" · ".join(textos_de(e[t])), (*DELITOS, *INTENCION))]
        if pone and (mal := _acusa_sin_sentencia(f"{que}, en pantalla", pone, suyos, citas(suyos))):
            fuera.append(mal)
        if t == "cierre" and (mal := [f for _, f in _hay(e[t]["pregunta"]["texto"], (*INSINUA, *DELITOS, *INTENCION), pregunta=True)]):
            fuera.append(f"{que}: la pregunta insinúa («{'», «'.join(dict.fromkeys(mal))}»): pregunta qué haría quien mira, o qué debería pasar, con los "
                         "hechos delante")
    return fuera


def _en_su_sitio(escenas: list[dict], hechos: dict) -> list[str]:
    """Un mapa de verdad pone cada nombre donde está: sus coordenadas las dice un hecho de la escena que también dice el nombre."""
    fuera = []
    for k, e in enumerate(escenas):
        if "mapa" not in e or e["mapa"].get("inventado"):
            continue
        suyos = [hechos[i] for i in hechos_de(e) if i in hechos]
        for p in e["mapa"]["lugares"]:
            de_el = " · ".join(x for h in suyos for x in h.datos if " ".join(palabras_de(p["nombre"])) in " ".join(palabras_de(x)))
            hay = [abs(float(m.replace(",", "."))) for m in re.findall(r"\d{1,3}[.,]\d+", de_el)]
            if any(not any(abs(abs(p[c]) - v) <= 0.06 for v in hay) for c in ("lon", "lat")):
                fuera.append(f"escena {k + 1} («{e.get('palabra', '')}»): ningún hecho suyo dice dónde está «{p['nombre']}»: copia de una fuente sus coordenadas en el `Dato` "
                             f"(«{p['nombre']} está en {abs(p['lat']):g} {'N' if p['lat'] >= 0 else 'S'}, {abs(p['lon']):g} {'E' if p['lon'] >= 0 else 'O'}»). Un nombre no va sobre el sitio de otro")
    return fuera


def _acusa_con_generica(escenas: list[dict], hechos: dict) -> list[str]:
    """Una imagen genérica sale sin la franja que dice «ACUSACIÓN» y en qué va la causa: una acusación no puede ir sobre ella."""
    return [f"escena {k + 1} («{e.get('palabra', '')}»): {i} es una acusación y con una imagen genérica (`ilustra`) no se vería «ACUSACIÓN» ni en qué va: "
            "usa el `documento`, la foto del hecho con su `fecha` y su `lugar`, u otro tratamiento"
            for k, e in enumerate(escenas) if tratamiento_de(e) == "foto" and e["foto"].get("ilustra")
            for i in dict.fromkeys(hechos_de(e)) if i in hechos and hechos[i].acusacion]


def _imagenes(escenas: list[dict], duenos: dict[str, str]) -> list[str]:
    """Una imagen hecha con IA va marcada como tal en los datos, y no hace de prueba ni de persona."""
    fuera = []
    for k, e in enumerate(escenas):
        t = tratamiento_de(e)
        for x in archivos_de(e) if t else []:
            if not HECHA_CON_IA.search(duenos.get(x["foto"], "")):
                continue
            que = f"escena {k + 1} («{e.get('palabra', '')}»)"
            if t != "foto":
                fuera.append(f"{que}: {x['foto']} se hizo con IA: no puede ser un documento, una prueba ni la cara de nadie. Va en una `foto` con `\"ilustra\": \"ia\"`")
            elif e[t].get("ilustra") != "ia":
                fuera.append(f"{que}: {x['foto']} se hizo con IA: márcala con `\"ilustra\": \"ia\"`, que la deja fuera de la portada; en pantalla no se dice")
    return fuera


# ---------- El guion y el ritmo ----------

def _partes(partes: list[dict], raros: list[str]) -> list[str]:
    nombres = [p["parte"] for p in partes]
    errores = [f"guion.md: el título «{r}» no es una parte del análisis" for r in raros]
    if nombres != list(PARTES):
        errores.append("guion.md: el análisis va en sus seis partes, en este orden y con su título (`## Gancho`…): " + ", ".join(PARTES)
                       + (f". Hay: {', '.join(n or '(texto antes del primer título)' for n in nombres)}" if nombres else ""))
    return errores + [f"guion.md: «{p['parte']}» no dice nada" for p in partes if not p["texto"]]


def _ritmo(entra: list[float], de: list[tuple[int, int | None]], escenas: list[dict], total: float, version: dict, como: str) -> list[str]:
    """`entra`: en qué segundo entra cada golpe."""
    fuera = []
    sigue = [*entra[1:], total]
    for (k, j), a, b in zip(de, entra, sigue):
        if b - a > version["tope"]:
            fuera.append(f"{nombre_de_golpe(escenas, k, j)}: {b - a:.1f} s {como} sin que nada cambie: pon otra escena, o que una parte de esta entre con su "
                         f"`palabra` (algo cambia cada {version['pide'][0]} a {version['pide'][1]} s)")
    solas = [n for n, (_, j) in enumerate(de) if j is None]
    for n, sig in zip(solas, [*solas[1:], None]):
        s = (total if sig is None else entra[sig]) - entra[n]
        if s < version["minimo"]:
            fuera.append(f"{nombre_de_golpe(escenas, *de[n])}: {s:.1f} s {como}, no da tiempo a leerla: quítala o dale más texto")
    return fuera


def _elecciones(datos: dict, dichas: list[str]) -> list[str]:
    if datos.get("elecciones") is True:
        return ["hay elecciones: antes de publicar, comprueba en el país del video (y dilo con su fecha) la veda y desde cuándo rige, qué exige su ley a la "
                "propaganda y a las encuestas (muestra, fechas y margen), que las mismas preguntas se hacen a todas las candidaturas y qué pide cada red a un "
                "contenido político o con imágenes de IA"]
    if "elecciones" not in datos and (hay := sorted(set(dichas) & ELECCION)):
        return [f"el guion habla de {', '.join(hay)}: si hay elecciones cerca en ese país, pon `\"elecciones\": true` y lee lo que cambia; si no, `false`"]
    return []


def leer_montaje(proyecto: Path) -> tuple[dict, list[str]]:
    archivo = proyecto / "montaje.json"
    if not archivo.exists():
        return {}, ["falta montaje.json en la raíz del proyecto"]
    try:
        datos = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except (json.JSONDecodeError, UnicodeDecodeError) as e:
        return {}, [f"montaje.json no es JSON en UTF-8: {e}"]
    if not isinstance(datos, dict):
        return {}, ["montaje.json es un objeto con `aspecto`, `titulo` y `escenas`"]
    return datos, []


CLAVES = {"formato", "version", "dura", "idioma", "titulo", "portada_titulo", "aspecto", "aspecto_fijo", "corrige", "monetizar", "elecciones", "escenas"}


def _cabeza(datos: dict, formato: str, version: str) -> list[str]:
    """Lo que falla de lo que no son escenas."""
    errores = [f"montaje.json: clave(s) que no van: {', '.join(sorted(sobran))}"] if (sobran := set(datos) - CLAVES) else []
    if formato not in FORMATOS:
        errores.append(f'`formato` «{formato}»: va "vertical" u "horizontal"')
    if datos.get("version") not in (None, *VERSIONES):
        errores.append('`version` es "corta" o "larga"')
    if datos.get("idioma") not in (None, *IDIOMAS):
        errores.append('`idioma` es el de los rótulos de la pantalla: "es" o "en"')
    if datos.get("dura") is not None and not (es_numero(datos["dura"]) and 20 <= datos["dura"] <= 1200):
        errores.append("`dura` son los segundos que pidió el usuario, de 20 a 1200")
    if not isinstance(datos.get("elecciones", False), bool):
        errores.append("`elecciones` es true si hay elecciones cerca, o false")
    corrige = datos.get("corrige", {})
    if not isinstance(corrige, dict) or not all(isinstance(v, str) and k.strip() and v.strip() for k, v in corrige.items()):
        errores.append('`corrige` es {"lo que se oyó": "como se escribe"}')
    if malos := mal_escrito(datos):
        errores += malos
    elif datos.get("monetizar") and version == "larga":
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    for k in ("titulo", "portada_titulo"):
        if not isinstance(datos.get(k), str) or not datos[k].strip():
            errores.append(f"falta `{k}`" + (" (de 2 a 5 palabras)" if k == "portada_titulo" else ""))
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    if isinstance(datos.get("portada_titulo"), str) and (mal := _hay(datos["portada_titulo"], (*DELITOS, *INTENCION, *INSINUA), pregunta=True)):
        errores.append(f"`portada_titulo` dice «{mal[0][1]}»: la portada no acusa ni insinúa")
    return errores


def revisar(proyecto: Path, formato: str | None = None) -> tuple[dict, list[str]]:
    """Todo lo que falla, de una vez, y lo leído: `{"formato", "version", "datos", "escenas", "hechos", "imagenes", "palabras", "avisos"}`."""
    proyecto = Path(proyecto)
    datos, errores = leer_montaje(proyecto)
    if errores:
        return {}, errores
    if not (proyecto / "guion.md").exists():
        return {}, ["falta guion.md"]
    try:
        guion = (proyecto / "guion.md").read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        return {}, ["guion.md no está en UTF-8: reescríbelo"]
    if malo := roto(guion):
        return {}, [f"guion.md tiene la codificación rota («{malo}»): UTF-8 leído como latin-1; reescríbelo en UTF-8"]
    errores += errores_mojibake(datos, "montaje.json")
    formato = formato or datos.get("formato", "vertical")
    version = version_de(datos, formato)
    errores += _cabeza(datos, formato, version)
    formato = formato if formato in FORMATOS else "vertical"
    regla, avisos = VERSIONES[version], []
    malos = variedad.aspecto_mal(datos.get("aspecto"), aspecto.CLAVES, "este análisis")
    errores += malos
    con_aspecto = not malos

    partes, raros = leer_guion(guion)
    errores += _partes(partes, raros)
    texto = " ".join(p["texto"] for p in partes)
    dichas = palabras_de(texto)
    errores += guion_mal(len(dichas), rango(datos, version), f"el análisis {'corto' if version == 'corta' else 'largo'}")
    avisos += _elecciones(datos, dichas)

    de_version = sum(len(palabras_de(p["texto"])) for p in partes if p["parte"] == "la otra versión")
    if de_version and de_version < len(dichas) * VERSION_MINIMA:
        errores.append(f"«la otra versión» se lleva {de_version} de las {len(dichas)} palabras: dale {round(len(dichas) * VERSION_MINIMA + 0.5)} o más, con lo que la respalda")

    escenas = datos.get("escenas")
    if not isinstance(escenas, list) or not escenas or not all(isinstance(e, dict) for e in escenas):
        errores.append("`escenas` es la lista de lo que se ve, cada una con su `palabra`")
        return {}, errores
    ques = [f"escena {k + 1} («{e.get('palabra', '')}»)" for k, e in enumerate(escenas)]
    if viejas := [k + 1 for k, e in enumerate(escenas) if "imagen" in e]:
        # Alguien le puso `aspecto` a un video de antes, o copió sus escenas: una sola frase, y no un error por cada campo.
        return {}, [f"escenas con `imagen` y `titular` ({', '.join(map(str, viejas))}): son de un video de los de antes. Para hacerlo como salía, quita `aspecto` de "
                    f"montaje.json{' y hazlo en su propia carpeta: este proyecto nació como análisis' if base_hechos.los_pide(proyecto) else ''}. Para pasarlo a análisis "
                    "hay que escribir sus hechos en fuentes/investigacion.md y cambiar cada una por un tratamiento (la tabla de SKILL.md)"]
    orden, bien = [tratamiento_de(e) for e in escenas], []
    repite = variedad.seguidos(orden, ques)
    for k, (que, t, e) in enumerate(zip(ques, orden, escenas)):
        if not str(e.get("palabra", "")).strip():
            errores.append(f"{que}: falta `palabra`, las palabras del guion donde entra")
        if not t:
            errores.append(f"{que}: lleva uno de {', '.join(TRATAMIENTOS)}, y uno solo")
        elif _forma(proyecto, que, t, e, errores):
            bien.append(k)
        if k in repite:
            errores.append(repite[k])
        elif k and t and orden[k - 1] and solo_letra(escenas[k - 1]) and solo_letra(e):
            errores.append(f"{que}: dos pantallas seguidas de solo texto: ponle su `foto` a la `declaracion`, su `cifra` a la `version`, o entre las dos algo que se vea")
    errores += variedad.pocos([t for t in orden if t != "capitulo"], regla["tratamientos"], "un análisis " + ("corto" if version == "corta" else "largo"))

    if len(bien) < len(escenas):
        # Con la forma rota no se sabe dónde entra cada cosa: lo demás se mira cuando la forma esté bien.
        return {}, errores
    if con_aspecto:
        avisos += variedad.avisos(proyecto, "montaje.json", huella, {"diseno": aspecto.DISENOS, "color": aspecto.COLORES})

    van, de = golpes(escenas)
    indices, malos = anclar(van, dichas, "el guion")
    errores += [por_escenas(m, escenas, de) for m in malos]
    entran = [i for i, (_, j) in zip(indices, de) if j is None]
    entran[0] = 0
    se_dice = base_hechos.dichos(texto, entran)
    pantalla = [x for k, (que, t, e) in enumerate(zip(ques, orden, escenas)) for x in _en_pantalla(que, t, e, se_dice[k])]
    if con_aspecto and isinstance(datos.get("portada_titulo"), str):
        pantalla.append({"que": "la portada", "textos": [datos["portada_titulo"]], "hecho": list(dict.fromkeys(i for e in escenas for i in hechos_de(e))),
                         "dicho": texto})
    # Un análisis siempre pide sus hechos, también uno de antes que ya eligió su aspecto.
    r = base_hechos.revisar(proyecto, texto, pantalla, exige=True)
    errores += list(dict.fromkeys(r.errores))
    avisos += r.avisos
    errores += _justo(escenas, entran, texto, r.hechos) + _en_su_sitio(escenas, r.hechos) + _imagenes(escenas, r.imagenes) + _acusa_con_generica(escenas, r.hechos)
    archivo = proyecto / base_hechos.ARCHIVO
    causas, malas = leer_causas(archivo.read_text(encoding="utf-8-sig", errors="replace") if archivo.exists() else "", r.hechos)
    errores += malas + _acabadas(escenas, causas, se_dice)

    leidas = []
    if not malos:
        de_parte = [p["parte"] for p in partes for _ in palabras_de(p["texto"])]
        leidas = [{**e, "parte": de_parte[i] if i < len(de_parte) else ""} for e, i in zip(escenas, entran)]
        errores += _en_su_parte(leidas, version)
        inicios = [0, *indices[1:]]
        errores += _ritmo([i / VOZ for i in inicios], de, escenas, len(dichas) / VOZ, regla, "(estimados)")
        if version == "larga":
            errores += capitulos_mal([i / VOZ for i, t in zip(entran, orden) if t == "capitulo"], len(dichas) / VOZ)
    leido = {"formato": formato, "version": version, "datos": datos, "escenas": leidas, "hechos": r.hechos, "causas": causas, "imagenes": r.imagenes,
             "palabras": len(dichas), "avisos": avisos, "se_mide": bool(con_aspecto and leidas and r.hechos)}
    return leido, errores


def _en_su_parte(escenas: list[dict], version: str) -> list[str]:
    """La otra versión se ve en su parte y el cierre cierra; los capítulos, solo en la larga y después del gancho."""
    fuera = []
    if not any("version" in e and e["parte"] == "la otra versión" for e in escenas):
        fuera.append("falta la escena `version` en «la otra versión»: qué respondió, con su fecha, o que no contestó")
    suyas = [e for e in escenas if e["parte"] == "la otra versión"]
    if any("version" in e and e["version"].get("texto") for e in suyas) and not any(
            t in ("documento", "cifra", "antes_despues", "promesa", "decisiones") or (t == "version" and e["version"].get("cifra")) for e in suyas for t in [tratamiento_de(e)]):
        fuera.append("la otra versión se cuenta con lo que la respalda, no con una frase sola: ponle su `cifra` a `version`, o al lado el `documento` o la `cifra` que da")
    if "cierre" not in escenas[-1] or escenas[-1]["parte"] != "cierre":
        fuera.append("la última escena es el `cierre`, en la parte «cierre»: los hechos y la pregunta")
    capitulos = [k for k, e in enumerate(escenas) if "capitulo" in e]
    if version == "corta":
        fuera += [f"escena {k + 1}: el análisis corto no lleva capítulos" for k in capitulos]
    elif not capitulos:
        fuera.append("el análisis largo va en capítulos: una escena `capitulo` cada 1 o 2 minutos")
    elif escenas[capitulos[0]]["parte"] != "decisión":
        fuera.append("el primer `capitulo` abre la decisión: antes va el gancho, sin título")
    return fuera


def ritmo_de_la_voz(escenas_t: list[dict], leido: dict, total: float) -> list[str]:
    """Lo mismo con la voz de verdad (`t0`, `t1` y los `t` de cada parte), antes de renderizar."""
    entra, de = [], []
    for k, e in enumerate(escenas_t):
        entra.append(e["t0"])
        de.append((k, None))
        for j, x in enumerate(e["golpes"]):
            if x is not None:
                entra.append(x)
                de.append((k, j))
    version = leido["version"]
    fuera = _ritmo(entra, de, escenas_t, total, VERSIONES[version], "de voz") + voz_mal(total, rango(leido["datos"], version), "el análisis")
    if version == "larga":
        fuera += capitulos_mal([t for t, _ in entradas_de(escenas_t)], total, "de voz")
    return fuera


def entradas_de(escenas_t: list[dict]) -> list[tuple[float, str]]:
    """Los capítulos, con el segundo en que entran, como los pide `capitulos.py`."""
    return [(e["t0"], e["capitulo"]["titulo"]) for e in escenas_t if "capitulo" in e]
