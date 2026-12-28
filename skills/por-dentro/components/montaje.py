"""montaje.py — `momentos.json` y `guion.md`: qué se ve en cada palabra, y todo lo que falla antes de gastar voz y render.

`revisar(raiz, formato)` devuelve lo leído y todos los errores de una vez. SKILL.md dice cómo se escribe cada tratamiento.
"""
import re
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import capitulos  # noqa: E402
import datos as D  # noqa: E402
import hechos as H  # noqa: E402
import letras  # noqa: E402
import variedad  # noqa: E402
from momentos import anclar, busca, errores_mojibake, leer, palabras_de, titulo_portada  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
PARTES = {"pregunta": "Pregunta", "abrir": "Abrir", "funciona": "Funciona", "respuesta": "Respuesta"}
# Por versión: cuánto dura y cuántos tratamientos distintos lleva. Se estima a `VOZ` palabras por segundo.
VERSIONES = {"corta": {"dura": (65, 90), "tratamientos": 5}, "larga": {"dura": (210, 600), "tratamientos": 6}}
VOZ = 2.7
# El orden manda: un `mecanismo` que además lleva `corte` es un mecanismo, visto por el corte.
TRATAMIENTOS = ("texto", "capitulo", "escala", "cambio", "flujo", "mecanismo", "detalle", "abierto", "corte", "entero")
VISTA = {"mira", "az", "el", "fov", "entra", "gira", "acerca"}
ESTADO = VISTA | {"nombres", "vars", "fuera", "solo", "brilla", "fantasma", "corte", "abre", "caminos", "tarda"}
COMUNES = {"palabra", "vez", "titulo", "nota", "hecho", "pasos"} | ESTADO
PIDEN_HECHO = ("escala", "cambio", "flujo", "mecanismo")
# Lo más que se queda un cuadro sin que pase algo, y sin que cambie el plano aunque algo se mueva.
QUIETO, MISMO = 4.2, 7.0
MINIMO = 1.0
ESCENARIOS = ("noche", "taller", "garaje", "clinica", "vino", "arena", "mar")  # los de escenarios.ts (un test los compara)


class Mal(Exception):
    pass


def tipo_de(mo: dict) -> str | None:
    return next((t for t in TRATAMIENTOS if t in mo), None)


def huella(doc: dict) -> dict:
    """Cómo es un video de este estilo, para no repetir el de al lado (`variedad.avisos`)."""
    return {"aspecto": {k: doc.get(k) for k in ("aspecto", "escenario")}, "orden": [tipo_de(mo) for mo in doc["momentos"]]}


def _ids(v, que: str, hay) -> list[str]:
    xs = v if isinstance(v, list) else [v]
    if faltan := [x for x in xs if not isinstance(x, str) or x not in hay]:
        raise Mal(f"`{que}`: «{faltan[0]}» no está en objeto.json")
    return xs


def _nombres(o: dict, v) -> list[dict]:
    """Los rótulos: ids de pieza o de punto, o `{"id": "otro texto"}`."""
    fuera = []
    for x in v if isinstance(v, list) else [v]:
        id_, texto = next(iter(x.items())) if isinstance(x, dict) and len(x) == 1 else (x, None)
        puntos = o.get("puntos") or {}
        if not isinstance(id_, str) or id_ not in o["piezas"] and id_ not in puntos:
            raise Mal(f"`nombres`: «{id_}» no es una pieza ni un punto de objeto.json")
        s = puntos.get(id_)
        r = {"id": id_, "texto": texto or (s or o["piezas"][id_])["nombre"], "pieza": s["de"] if s else id_}
        if s:
            r["punto"] = [*s["en"], s.get("r", 0.15)]
            if "cota" in s:
                r["cota"] = s["cota"]
        fuera.append(r)
    return fuera


def _vars(o: dict, v) -> dict:
    """`{"giro": 0.25}` va hasta ahí; `[0, 1]`, de uno a otro a paso parejo; `"+1.2/s"`, sin parar a esa velocidad."""
    if not isinstance(v, dict):
        raise Mal('`vars` es {"giro": 0.25}, {"giro": [0, 1]} o {"giro": "+1.2/s"}')
    fuera = {}
    for k, x in v.items():
        if k not in o["variables"]:
            raise Mal(f"`vars`: «{k}» no está en `variables` de objeto.json")
        if D.es_numero(x):
            fuera[k] = {"a": float(x)}
        elif isinstance(x, list) and len(x) == 2 and all(map(D.es_numero, x)):
            fuera[k] = {"de": float(x[0]), "a": float(x[1])}
        elif isinstance(x, str) and (m := re.fullmatch(r"([+-]\d+(?:\.\d+)?)/s", x)):
            fuera[k] = {"por_s": float(m[1])}
        else:
            raise Mal(f"`vars`: «{k}» lleva un número, dos ([de, a]) o una velocidad (\"+1.2/s\")")
    return fuera


def _corte(o: dict, v) -> dict:
    if isinstance(v, str) and v in (o.get("cortes") or {}):
        return {"tajo": v}
    if isinstance(v, str) and v in D.LADOS:
        return {"planos": [{"n": D.LADOS[v], "d": 0}]}
    if isinstance(v, dict) and v.get("plano") in D.LADOS and D.es_numero(v.get("d", 0)):
        return {"planos": [{"n": D.LADOS[v["plano"]], "d": v.get("d", 0)}]}
    raise Mal(f"`corte` es uno de `cortes` de objeto.json ({', '.join(o.get('cortes') or {}) or 'no hay'}), o un plano: {', '.join(D.LADOS)}")


def paso_de(o: dict, p: dict) -> dict:
    """Lo que cambia en un paso, comprobado y con sus formas normales. Lanza `Mal` con lo que no va."""
    g: dict = {}
    for k in ("az", "el", "fov", "gira", "acerca", "tarda"):
        if k in p:
            if not D.es_numero(p[k]):
                raise Mal(f"`{k}` es un número")
            g[k] = p[k]
    if not -20 <= g.get("el", 0) <= 75 or not 10 <= g.get("fov", 24) <= 50 or g.get("tarda", 1) <= 0:
        raise Mal("`el` va de -20 a 75 grados, `fov` de 10 a 50 y `tarda` es más de cero")
    if "mira" in p:
        g["mira"] = [] if p["mira"] == "todo" else _ids(p["mira"], "mira", o["piezas"])
    for k in ("fuera", "brilla"):
        if k in p:
            g[k] = _ids(p[k], k, o["piezas"]) if p[k] else []
    if "solo" in p:
        solas = _ids(p["solo"], "solo", o["piezas"])
        g["fuera"] = [i for i in o["piezas"] if i not in solas]
        g.setdefault("mira", solas)
    if "fantasma" in p:
        cascaras = [i for i, x in o["piezas"].items() if x.get("cascara")]
        g["fantasma"] = cascaras if p["fantasma"] is True else _ids(p["fantasma"], "fantasma", o["piezas"]) if p["fantasma"] else []
    if "caminos" in p:
        g["caminos"] = _ids(p["caminos"], "caminos", o.get("caminos") or {}) if p["caminos"] else []
    if "nombres" in p:
        g["nombres"] = _nombres(o, p["nombres"]) if p["nombres"] else []
    if "vars" in p:
        g["vars"] = _vars(o, p["vars"])
    if "corte" in p:
        g["corte"] = _corte(o, p["corte"]) if p["corte"] else None
    if "abre" in p:
        if not D.es_numero(p["abre"]) or not 0 <= p["abre"] <= 1:
            raise Mal("`abre` va de 0 (cerrado) a 1 (abierto del todo)")
        g["abre"] = p["abre"]
    if p.get("entra", "vuela") not in ("vuela", "corta"):
        raise Mal("`entra` es \"vuela\" (la cámara va hasta ahí) o \"corta\" (corte seco)")
    if "entra" in p:
        g["entra"] = p["entra"]
    return g


def _uno(o: dict, mo: dict, tipo: str) -> list[dict]:
    """Los pasos de un momento: el primero lleva lo suyo y lo que manda su tratamiento."""
    v = mo[tipo]
    base = {k: mo[k] for k in ESTADO if k in mo}
    pone: dict = {"abre": 0, "corte": None, "fantasma": [], "caminos": [], "fuera": [], "brilla": [], "nombres": [], "variante": None, "escala": None}
    if tipo == "abierto":
        pone["abre"] = 1
        if v is not True:
            base.setdefault("mira", v)
    elif tipo in ("detalle", "mecanismo"):
        _ids(v, tipo, o["piezas"])
        base.setdefault("mira", v)
    elif tipo == "flujo":
        pone["caminos"] = _ids(v, "flujo", o.get("caminos") or {})
        if "corte" not in mo:
            base.setdefault("fantasma", True)
    elif tipo == "escala":
        if v not in D.COSAS:
            raise Mal(f"`escala` es una de: {', '.join(D.COSAS)}")
        if not D.es_numero((o.get("medida") or {}).get("uno_mm")):
            raise Mal("`escala` pide `medida` en objeto.json: {\"uno_mm\": 10}, los milímetros de una unidad del modelo")
        pone["escala"] = v
    elif tipo == "cambio":
        if v not in (o.get("variantes") or {}) and not (v is True and mo.get("vars")):
            raise Mal(f"`cambio` es una de `variantes` de objeto.json ({', '.join(o.get('variantes') or {}) or 'no hay'}), o true con las `vars` que serían otras")
        pone["variante"] = v if v is not True else None
    elif tipo not in ("texto", "capitulo", "corte") and v is not True:
        raise Mal(f"`{tipo}` va con true")
    pasos = [pone | paso_de(o, base)]
    for k, p in enumerate(mo.get("pasos") or []):
        if not isinstance(p, dict) or not str(p.get("palabra") or "").strip():
            raise Mal(f"paso {k + 1}: sin `palabra`")
        if sobran := set(p) - ESTADO - {"palabra", "vez"}:
            raise Mal(f"paso {k + 1}: «{', '.join(sorted(sobran))}» no va en un paso")
        try:
            pasos.append(paso_de(o, p))
        except Mal as x:
            raise Mal(f"paso {k + 1}: {x}") from None
        if len(pasos[-1]) == 0:
            raise Mal(f"paso {k + 1}: no cambia nada")
    return pasos


def leer_guion(raiz: Path) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]`, y lo que falla de su forma."""
    archivo = raiz / "guion.md"
    if not archivo.exists():
        return [], ["falta en la raíz del proyecto"]
    partes: list[dict] = []
    errores = []
    for linea in archivo.read_text(encoding="utf-8-sig").splitlines():
        s = linea.strip()
        if m := re.match(r"##\s+(.+)$", s):
            n = " ".join(palabras_de(m[1]))
            if n not in PARTES:
                errores.append(f"«{m[1]}» no es una parte: van {', '.join(f'## {x}' for x in PARTES.values())}")
            partes.append({"parte": n, "texto": ""})
        elif s and not s.startswith(("#", "**")):
            if partes:
                partes[-1]["texto"] = f"{partes[-1]['texto']} {s}".strip()
            else:
                errores.append("hay texto antes de `## Pregunta`")
    if not errores:
        orden = [p["parte"] for p in partes]
        if faltan := [PARTES[k] for k in PARTES if k not in orden]:
            errores.append(f"le falta {', '.join(f'## {f}' for f in faltan)}")
        elif orden[0] != "pregunta" or orden[-1] != "respuesta":
            errores.append("empieza por ## Pregunta y acaba en ## Respuesta")
    return partes, errores


def historia(partes: list[dict], version: str, dura: tuple[float, float]) -> list[str]:
    frases = [f.strip() for p in partes for f in re.split(r"(?<=[.?!…])\s+", p["texto"]) if palabras_de(f)]
    if not frases:
        return ["vacío"]
    errores = []
    if "?" not in frases[0]:
        errores.append(f"la primera frase es la pregunta del video, y «{frases[0][:60]}» no pregunta nada")
    elif (n := len(palabras_de(frases[0]))) > 12:
        errores.append(f"la pregunta tiene {n} palabras: en tres segundos se dicen 9 (hasta 12)")
    n = sum(len(palabras_de(p["texto"])) for p in partes)
    menos, mas = dura
    if not menos * 0.85 <= n / VOZ <= mas * 1.12:
        errores.append(f"{n} palabras son unos {n / VOZ:.0f} s, y la {version} dura de {menos:.0f} a {mas:.0f}: van de {round(menos * VOZ)} a {round(mas * VOZ)} palabras")
    return errores


def planas(momentos: list[dict]) -> list[dict]:
    """Los momentos y sus pasos en una sola lista, como los ancla la voz."""
    fuera = []
    for k, mo in enumerate(momentos):
        fuera.append({"palabra": mo["palabra"], **({"vez": mo["vez"]} if "vez" in mo else {}), "momento": k, "paso": 0})
        fuera += [{"palabra": p["palabra"], **({"vez": p["vez"]} if "vez" in p else {}), "momento": k, "paso": i + 1} for i, p in enumerate(mo.get("pasos") or [])]
    return fuera


def donde_entra(planos: list[dict], guion: list[str]) -> list[int]:
    fuera, va = [], 0
    for p in planos:
        i = busca(guion, p["palabra"], int(p.get("vez") or 1), 0 if p.get("vez") else va)
        if i < 0:
            return []
        fuera.append(i)
        va = i + 1
    return [0, *fuera[1:]]


def donde(p: dict) -> str:
    return f"momento {p['momento'] + 1}" + (f", paso {p['paso']}" if p["paso"] else "")


def ritmo(momentos: list[dict], planos: list[dict], dura: list[float]) -> list[str]:
    """Que nada se quede quieto, que el plano cambie y que todo dé tiempo a verse."""
    fuera = []
    mismo, desde = 0.0, None
    corre: set[str] = set()
    for k, (p, s) in enumerate(zip(planos, dura)):
        g = momentos[p["momento"]]["g"][p["paso"]]
        q = f"{donde(p)} («{p['palabra']}»)"
        for v, x in (g.get("vars") or {}).items():
            (corre.add if "por_s" in x and x["por_s"] else corre.discard)(v)
        largo = any("de" in x and x["de"] != x["a"] for x in (g.get("vars") or {}).values())
        if s < MINIMO and k < len(planos) - 1:
            fuera.append(f"{q}: dura unos {s:.1f} s y no da tiempo a verlo: júntalo con el siguiente")
        elif s > QUIETO and not corre and not largo:
            fuera.append(f"{q}: {s:.1f} s sin que pase nada nuevo (el tope es {QUIETO:g}): pártelo con un paso")
        # El tamaño del plano cambia con la mira, el giro, la apertura, el corte o el momento.
        if p["paso"] == 0 or any(x in g for x in ("mira", "az", "el", "abre", "corte", "fov")):
            mismo, desde = 0.0, q
        mismo += s
        if mismo > MISMO and mismo - s <= MISMO:
            fuera.append(f"{desde}: el mismo plano unos {mismo:.0f} s (el tope es {MISMO:g}): cambia la `mira`, el `az` o el `corte` en un paso")
    return fuera


def _textos(mo: dict, tipo: str, mesa: letras.Mesa, aspecto: dict) -> list[str]:
    malos = []

    def mira(clave: str, hueco: tuple, letra: str, minima: float = letras.MINIMA, pide: bool = False) -> None:
        v = mo.get(clave)
        if v is None and not pide:
            return
        if not isinstance(v, str) or not v.strip():
            malos.append(f"`{clave}` es un texto")
            return
        ancho, tam, renglones = hueco[-3:]
        if not letras.cabe(v, ancho, tam, aspecto[letra], renglones, minima)[2]:
            malos.append(f"`{clave}` no cabe: «{v[:50]}» pide menos letras (hasta {renglones} {'renglón' if renglones == 1 else 'renglones'})")

    mira("titulo", mesa.titulo, "titulo")
    mira("nota", mesa.nota, "texto", 0.9)
    if tipo in ("texto", "capitulo"):
        mira(tipo, mesa.texto, "titulo", 0.6, pide=True)
        if "titulo" in mo:
            malos.append(f"un `{tipo}` ya es el título: sin `titulo`")
    ancho, tam, renglones = mesa.rotulo
    for n in [n for g in mo["g"] for n in g.get("nombres") or []]:
        if not letras.cabe(n["texto"], ancho, tam, aspecto["texto"], renglones, 0.9)[2]:
            malos.append(f"el rótulo «{n['texto']}» no cabe: acórtalo con {{\"{n['id']}\": \"…\"}}")
    return malos


def revisar(raiz: Path, formato: str | None = None) -> tuple[dict, dict]:
    """(lo leído, los errores por archivo). Todo lo que se puede saber sin voz, red ni mallas."""
    malos: dict[str, list[str]] = {"objeto.json": [], "hechos.json": [], "momentos.json": [], "guion.md": []}
    objeto, malos["objeto.json"] = D.leer_objeto(raiz)
    hechos, malos["hechos.json"] = D.leer_hechos(raiz)
    if malos["objeto.json"] or not hechos:
        return {}, malos
    doc = leer(raiz)
    e = malos["momentos.json"]
    if not isinstance(doc, dict) or not isinstance(doc.get("momentos"), list) or not doc["momentos"]:
        e.append("es un objeto con `aspecto`, `escenario`, `portada_titulo` y `momentos`")
        return {}, malos
    e += errores_mojibake(doc)
    formato = formato or doc.get("formato", "vertical")
    if formato not in FORMATOS:
        e.append(f"formato «{formato}»: va \"vertical\" u \"horizontal\"")
        formato = "vertical"
    if doc.get("version") not in (None, *VERSIONES):
        e.append(f"version «{doc['version']}»: va \"corta\" o \"larga\"")
    version = capitulos.version_de(doc, formato)
    dura = capitulos.rango(doc, version, {k: v["dura"] for k, v in VERSIONES.items()})
    if doc.get("aspecto") not in letras.ASPECTOS:
        e.append(f"`aspecto` es {', '.join(letras.ASPECTOS)}: elígelo por el tema")
    if doc.get("escenario") not in ESCENARIOS:
        e.append(f"`escenario` es {', '.join(ESCENARIOS)}: el del tema, que no se repita de un video a otro")
    aspecto = letras.ASPECTOS.get(doc.get("aspecto"), letras.ASPECTOS["estudio"])
    idioma = doc.get("idioma", "es-419")
    if idioma not in D.IDIOMAS:
        e.append(f"idioma «{idioma}»: va \"es-419\" o \"en\"")
        idioma = "es-419"
    if not isinstance(doc.get("monetizar", False), bool):
        e.append("`monetizar` es true (el video dura de 65 a 90 s) o se quita")
    if not str(doc.get("portada_titulo") or "").strip() or len(titulo_portada(doc["portada_titulo"]).split()) > 6:
        e.append("`portada_titulo` es de dos a cinco palabras")
    mesa = letras.Mesa(formato == "vertical")
    momentos, avisos = [], []
    for k, mo in enumerate(doc["momentos"]):
        q = f"momento {k + 1}" + (f" («{mo['palabra']}»)" if isinstance(mo, dict) and mo.get("palabra") else "")
        if not isinstance(mo, dict) or not str(mo.get("palabra") or "").strip():
            e.append(f"{q}: sin `palabra`, la del guion en que entra")
            continue
        tipo = tipo_de(mo)
        if not tipo:
            e.append(f"{q}: lleva uno de: {', '.join(TRATAMIENTOS)}")
            continue
        if sobran := set(mo) - COMUNES - {tipo}:
            e.append(f"{q}: «{', '.join(sorted(sobran))}» no va en un momento de `{tipo}`")
        try:
            g = _uno(objeto, mo, tipo)
        except Mal as x:
            e.append(f"{q}: {x}")
            continue
        suyos = mo.get("hecho") if isinstance(mo.get("hecho"), list) else [mo["hecho"]] if mo.get("hecho") else []
        if faltan := [h for h in suyos if h not in hechos["hechos"]]:
            e.append(f"{q}: el hecho «{faltan[0]}» no está en hechos.json")
        if not suyos and tipo in PIDEN_HECHO:
            e.append(f"{q}: un `{tipo}` dice cómo funciona algo: pon en `hecho` el de hechos.json que lo sostiene")
        if tipo == "capitulo" and version == "corta":
            e.append(f"{q}: los capítulos son de la versión larga")
        momentos.append({**mo, "tipo": tipo, "g": g, "hechos": [h for h in suyos if h in hechos["hechos"]]})
        e += [f"{q}: {x}" for x in _textos(momentos[-1], tipo, mesa, aspecto)]
    partes, malos["guion.md"] = leer_guion(raiz)
    guion = palabras_de(" ".join(p["texto"] for p in partes))
    planos = planas(momentos)
    if not malos["guion.md"]:
        malos["guion.md"] = historia(partes, version, dura)
        if len(momentos) == len(doc["momentos"]):
            e += [re.sub(r"^momento (\d+)", lambda m: donde(planos[int(m[1]) - 1]), x) for x in anclar(planos, guion, "el guion")[1]]
            if en := donde_entra(planos, guion):
                e += ritmo(momentos, planos, [(b - a) / VOZ for a, b in zip(en, [*en[1:], len(guion)])])
            if momentos[0]["tipo"] in ("texto", "capitulo"):
                e.append("momento 1: el video abre con el objeto, no con un texto: la pregunta va en su `titulo`")
            elif not momentos[0].get("titulo"):
                e.append("momento 1: sin `titulo`: la pregunta se lee desde el primer cuadro")
            for a, b in zip(range(1, 99), range(2, len(momentos) + 1)):
                if {momentos[a - 1]["tipo"], momentos[b - 1]["tipo"]} <= {"texto", "capitulo"}:
                    e.append(f"los momentos {a} y {b} son dos letreros seguidos: entre ellos va el objeto")
            e += variedad.pocos([m["tipo"] for m in momentos if m["tipo"] not in ("capitulo", "texto")], VERSIONES[version]["tratamientos"], f"la {version}")
            if version == "larga" and (n := sum(m["tipo"] == "capitulo" for m in momentos)) < 3:
                e.append(f"la larga va por capítulos y tiene {n}: pon un `capitulo` donde empieza cada parte (tres o más)")
        vistos = [("guion.md", p["texto"]) for p in partes] + [("`portada_titulo`", str(doc.get("portada_titulo") or ""))]
        for k, mo in enumerate(momentos):
            vistos += [(f"momento {k + 1}, `{c}`", mo[c]) for c in ("titulo", "nota", "texto", "capitulo") if isinstance(mo.get(c), str)]
            vistos += [(f"momento {k + 1}, `nombres`", n["texto"]) for g in mo["g"] for n in g.get("nombres") or []]
        r = H.revisar_datos(raiz, vistos, D.respaldo(objeto, hechos, idioma), "hechos.json", idioma)
        for x in r.errores:
            (malos["guion.md"] if x.startswith("guion.md: ") else e).append(x.removeprefix("guion.md: "))
        avisos += r.avisos + variedad.avisos(raiz, "momentos.json", huella, {"aspecto": letras.ASPECTOS, "escenario": ESCENARIOS})
        dicho = " ".join(guion) + " | " + " | ".join(" ".join(palabras_de(t)) for _, t in vistos)
        for s in hechos["simplificado"]:
            if " ".join(palabras_de(s["se_dice"])) not in dicho:
                malos["hechos.json"].append(f"se simplificó «{s['que']}» y el video no lo dice: «{s['se_dice']}» no está en el guion ni en una `nota`")
        if hechos["tema"] == "salud":
            for sitio, t in vistos:
                if c := D.consejos(t):
                    (malos["guion.md"] if sitio == "guion.md" else e).append(f"{sitio}: «{c}» suena a consejo o a diagnóstico: un video de salud explica cómo funciona, y nada más")
    return {"objeto": objeto, "hechos": hechos, "doc": doc, "momentos": momentos, "planos": planos, "partes": partes, "formato": formato, "version": version, "dura": dura,
            "idioma": idioma, "aspecto": doc.get("aspecto"), "escenario": doc.get("escenario"), "avisos": avisos}, malos
