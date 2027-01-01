"""montaje.py — `momentos.json` leído, comprobado y listo para el director.

Cada momento entra en una palabra del guion. El que trae `forma` abre una gráfica (o una tarjeta) con su `tabla` y su
`titulo`, que dice el hallazgo; el que no la trae sigue en la misma y le cambia algo: hasta dónde llegan los datos
(`hasta`), en quién se fija (`enfoca`), el título o la nota. Así la gráfica no se corta mientras la voz la explica.

`preparar(doc, tablas, paises)` devuelve los momentos completos y todo lo que falla, en frases que dicen qué cambiar.
"""
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
BASE = AQUI.parent.parent / "video-base"
sys.path.append(str(BASE / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import cifras  # noqa: E402
import director  # noqa: E402
import letras  # noqa: E402
import escenario as M  # noqa: E402
import tablas as T  # noqa: E402

ASPECTOS = ("noche", "papel", "vivo", "mundo")
FORMAS = ("ranking", "linea", "tamanos", "mapa", "duelo", "partes", "cifra", "tarjeta")
SIEMPRE = {"palabra", "vez", "titulo", "nota", "destaca"}
CAMPOS = {
    "ranking": {"tabla", "filas", "desde", "hasta", "periodo", "resalta", "enfoca", "cuantas", "orden"},
    "linea": {"tabla", "filas", "desde", "hasta", "resalta", "enfoca", "eventos", "ventana"},
    "tamanos": {"tabla", "filas", "periodo", "figura", "resalta", "hasta"},
    "mapa": {"tabla", "periodo", "resalta", "enfoca"},
    "duelo": {"lados", "rondas", "ronda"},
    "partes": {"tabla", "periodo", "resalta", "enfoca"},
    "cifra": {"tabla", "fila", "periodo", "texto", "con", "gesto"},
    "tarjeta": {"texto", "sub", "tabla", "periodo", "resalta", "objeto", "viene"},
    **M.CAMPOS,
}
# Lo que un momento sin `forma` puede cambiar de la gráfica que sigue en pantalla.
SIGUE = {"ranking": {"hasta", "enfoca"}, "linea": {"hasta", "enfoca", "ventana"}, "tamanos": {"hasta"},
         "mapa": {"enfoca"}, "duelo": {"ronda"}, "partes": {"enfoca"}, "cifra": set(), "tarjeta": set(), **{f: set() for f in M.FORMAS}, "multitud": {"fila", "letrero"}, "grupos": {"enfoca"}, **{f: {"enfoca"} for f in M.PUESTAS}}
VISIBLES = 10
SIN_NEGATIVOS = {"tamanos": "un área", "duelo": "una barra de duelo", "partes": "una parte de un total"}


def _lista(v) -> list:
    return v if isinstance(v, list) else [] if v is None else [v]


def _ids(mo: dict, campo: str, tabla: dict, mal, tope: int, minimo: int = 1) -> list[str]:
    ids = [str(x) for x in _lista(mo.get(campo))]
    if not ids:
        return []
    for x in ids:
        if not T.fila(tabla, x):
            mal(f"`{campo}`: la tabla «{tabla['id']}» no tiene la fila «{x}»")
    if len(set(ids)) != len(ids):
        mal(f"`{campo}` repite una fila")
    if not minimo <= len(ids) <= tope:
        mal(f"`{campo}` lleva de {minimo} a {tope} filas")
    return ids


def _periodo(mo: dict, campo: str, tabla: dict, mal, si_no: int) -> int:
    if mo.get(campo) is None:
        return si_no
    if not tabla["periodos"]:
        mal(f"`{campo}`: la tabla «{tabla['id']}» no tiene periodos")
        return si_no
    i = T.lugar(tabla, mo[campo])
    if i < 0:
        mal(f"`{campo}`: la tabla «{tabla['id']}» no tiene el periodo «{mo[campo]}» "
            f"(va de {tabla['periodos'][0]} a {tabla['periodos'][-1]})")
        return si_no
    return i


def _abre(mo: dict, forma: str, tablas: dict, paises: dict, mal) -> dict | None:
    """Lo de un momento que abre: sus datos ya buscados en la tabla. None si algo de lo suyo falta."""
    g: dict = {"forma": forma}
    if forma == "duelo":
        lados = [str(x) for x in _lista(mo.get("lados"))]
        rondas = _lista(mo.get("rondas"))
        if len(lados) != 2 or lados[0] == lados[1]:
            mal("`lados` son los dos que se enfrentan: dos ids de fila")
            return None
        if not 1 <= len(rondas) <= 6:
            mal("`rondas` lleva de 1 a 6: cada una con su `tabla`")
            return None
        g |= {"lados": lados, "rondas": []}
        for n, r in enumerate(rondas):
            r = {"tabla": r} if isinstance(r, str) else r if isinstance(r, dict) else {}
            t = tablas.get(str(r.get("tabla") or ""))
            if not t:
                mal(f"ronda {n + 1}: no hay tabla «{r.get('tabla')}» en datos.json")
                continue
            if r.get("gana", "mayor") not in ("mayor", "menor"):
                mal(f"ronda {n + 1}: `gana` es \"mayor\" o \"menor\"")
            p = _periodo(r, "periodo", t, mal, len(t["periodos"]) - 1 if t["periodos"] else 0)
            filas = [T.fila(t, x) for x in lados]
            for x, f in zip(lados, filas):
                if not f:
                    mal(f"ronda {n + 1}: la tabla «{t['id']}» no tiene la fila «{x}»")
            if None in filas:
                continue
            vs = [f["valores"][p] for f in filas]
            if any(v is not None and v < 0 for v in vs):
                mal(f"ronda {n + 1}: hay un valor negativo y una barra de duelo no puede tenerlo: usa ranking o linea")
            g["rondas"].append({"tabla": t, "p": p, "valores": vs, "gana": r.get("gana", "mayor")})
        return g if len(g["rondas"]) == len(rondas) else None

    tid = mo.get("tabla")
    if forma == "tarjeta" and tid is None:
        return g
    t = tablas.get(str(tid or ""))
    if not t:
        mal(f"no hay tabla «{tid}» en datos.json" if tid else "falta `tabla`, la de datos.json que se dibuja")
        return None
    n = len(t["periodos"])
    ultimo = max(0, n - 1)
    g |= {"tabla": t, "p": _periodo(mo, "periodo", t, mal, ultimo)}
    if forma in ("ranking", "linea", "tamanos") and mo.get("filas") is not None:
        ids = _ids(mo, "filas", t, mal, 60, 2 if forma != "linea" else 1)
        g["filas"] = [f for f in t["filas"] if f["id"] in ids]
    else:
        g["filas"] = t["filas"]
    g["resalta"] = _ids(mo, "resalta", t, mal, 5 if forma == "mapa" else 3)
    for x in g["resalta"]:
        if T.fila(t, x) and not any(f["id"] == x for f in g["filas"]):
            mal(f"`resalta`: «{x}» no está entre las `filas` que se dibujan")

    if forma in ("ranking", "linea"):
        g["desde"] = _periodo(mo, "desde", t, mal, 0)
        if forma == "ranking" and (mo.get("periodo") is not None or n < 2):
            if mo.get("desde") is not None or mo.get("hasta") is not None:
                mal("lleva `periodo` (una foto fija) o `desde` y `hasta` (una carrera), no los dos")
            g["corre"] = False
        else:
            g["corre"] = True
    if forma == "ranking":
        if len(g["filas"]) < 2:
            mal("un ranking compara: lleva al menos dos filas. Un dato solo va en `cifra`")
        g["orden"] = mo.get("orden", "mayor")
        if g["orden"] not in ("mayor", "menor"):
            mal('`orden` es "mayor" (el más grande arriba) o "menor"')
        g["cuantas"] = mo.get("cuantas", min(8, len(g["filas"])))
        if not isinstance(g["cuantas"], int) or not 2 <= g["cuantas"] <= VISIBLES:
            mal(f"`cuantas` va de 2 a {VISIBLES}: con más no se leen")
            g["cuantas"] = VISIBLES
    elif forma == "linea":
        if n < 2:
            mal("una línea necesita `periodos` en su tabla: el tiempo va de izquierda a derecha")
            return None
        if not g["resalta"]:
            if len(g["filas"]) > 3:
                mal("hay más de tres líneas: di en `resalta` las que cuentan la historia (hasta 3); las demás quedan de fondo")
            g["resalta"] = [f["id"] for f in g["filas"]][:3]
        eventos = []
        for e in _lista(mo.get("eventos")):
            if not isinstance(e, dict) or not str(e.get("texto") or "").strip():
                mal("cada evento lleva `periodo` y `texto`")
                continue
            p = _periodo(e, "periodo", t, mal, -1)
            if p < 0:
                mal(f"el evento «{e['texto']}» no dice en qué `periodo` pasó")
            if len(str(e["texto"])) > 44:
                mal(f"el evento «{e['texto']}» es largo: hasta 44 letras")
            eventos.append({"p": max(0, p), "texto": " ".join(str(e["texto"]).split())})
        if len(eventos) > 4:
            mal("lleva hasta 4 eventos: con más se tapan")
        g["eventos"] = sorted(eventos, key=lambda e: e["p"])
    elif forma == "tamanos":
        g["figura"] = mo.get("figura", "circulo")
        if g["figura"] not in ("circulo", "cuadro"):
            mal('`figura` es "circulo" o "cuadro"')
        con = [f for f in g["filas"] if f["valores"][g["p"]] is not None]
        if not 2 <= len(con) <= 8:
            mal(f"compara de 2 a 8 tamaños y hay {len(con)}: elige cuáles en `filas`")
        g["filas"] = sorted(con, key=lambda f: f["valores"][g["p"]])
        if con and g["filas"][-1]["valores"][g["p"]] == 0:
            mal("todos los valores son cero: no hay tamaño que dibujar")
    elif forma == "partes":
        g["filas"] = [f for f in g["filas"] if f["valores"][g["p"]] is not None]
        if len(g["filas"]) < 2:
            mal("un total se parte en al menos dos filas con dato")
        suma = sum(f["valores"][g["p"]] for f in g["filas"])
        g["total"] = t["total"] if t["total"] is not None else suma
        if suma <= 0:
            mal("las filas suman cero: no hay partes que dibujar")
        elif abs(suma - g["total"]) > 0.005 * g["total"] + len(g["filas"]) * 0.5 * 10 ** -t["decimales"]:
            mal(f"las filas suman {suma:,.10g} y el total de la tabla es {g['total']:,.10g}: agrega la fila que falta o corrige el total")
        if len(_lista(mo.get("enfoca"))) > 1:
            mal("en partes, `enfoca` es una sola fila")
    elif forma == "mapa":
        malos = [f["id"] for f in g["filas"] if f["id"] not in paises]
        if malos:
            mal(f"el `id` de cada fila es el código de dos letras del país (MX, BR): no conozco {', '.join(malos[:6])}")
            return None
    elif forma == "cifra":
        f = T.fila(t, str(mo.get("fila") or ""))
        if not f:
            mal(f"`fila` dice de quién es la cifra: la tabla «{t['id']}» no tiene «{mo.get('fila')}»")
            return None
        if f["valores"][g["p"]] is None and not mo.get("texto"):
            mal(f"«{f['nombre']}» no tiene dato en ese periodo")
            return None
        g["fila"] = f["id"]
    if forma in SIN_NEGATIVOS and any((f["valores"][g["p"]] or 0) < 0 for f in g["filas"]):
        mal(f"hay valores negativos y {SIN_NEGATIVOS[forma]} no puede tenerlos: usa ranking o linea")
    return g


def _metas(grupo: list[dict], campo: str, mal_de) -> None:
    """Las metas de un tramo (`hasta`, `ronda`): suben de un momento al siguiente."""
    antes = grupo[0]["g"].get("desde", -1) if campo == "hasta" else -1
    for mo in grupo:
        m = mo.get("meta")
        if m is None:
            continue
        if m < antes or (m == antes and campo == "ronda"):
            mal_de(mo)(f"`{campo}` va hacia adelante: este momento queda antes que lo que ya se vio")
        antes = max(antes, m)


def preparar(doc: dict, tablas: dict, paises: dict, vertical: bool) -> tuple[list[list[dict]], list[str]]:
    """Los tramos (cada uno, el momento que abre y los que siguen en su gráfica) y lo que falla."""
    errores: list[str] = []
    aspecto = doc.get("aspecto", "noche")
    if aspecto not in ASPECTOS:
        errores.append(f"aspecto «{aspecto}»: va {', '.join(ASPECTOS)}")
        aspecto = "noche"
    if doc.get("idioma", "es-419") not in ("es-419", "en"):
        errores.append(f"idioma «{doc.get('idioma')}»: va \"es-419\" o \"en\"")
    errores += M.errores_doc(doc)
    formas = (*FORMAS, *M.FORMAS) if aspecto == "mundo" else FORMAS
    corrige = doc.get("corrige", {})
    if not isinstance(corrige, dict) or not all(isinstance(v, str) and k.strip() and v.strip() for k, v in corrige.items()):
        errores.append('`corrige` es {"lo que se oyó": "como se escribe"}')
    portada = " ".join(str(doc.get("portada_titulo") or "").split())
    if not 1 <= len(portada.split()) <= 6:
        errores.append("falta `portada_titulo`: de dos a cinco palabras con la promesa del video")
    elif not letras.cabe(portada, 740, 230, letras.TITULAR[aspecto], 4)[2]:
        errores.append(f"portada_titulo «{portada}» no cabe en la portada: palabras más cortas o menos")
    momentos = doc.get("momentos")
    if not isinstance(momentos, list) or not momentos:
        return [], [*errores, "no tiene `momentos`: cada uno con la `palabra` del guion donde entra y su `forma`"]
    tramos: list[list[dict]] = []
    for k, crudo in enumerate(momentos):
        que = f"momento {k + 1}"
        if not isinstance(crudo, dict):
            errores.append(f"{que}: no es un objeto")
            continue
        que += f" («{crudo.get('palabra', '')}»)"
        mal = lambda s, que=que: errores.append(f"{que}: {s}")
        if not str(crudo.get("palabra") or "").strip():
            mal("falta `palabra`, las palabras del guion donde entra")
        mo = {"palabra": str(crudo.get("palabra") or ""), "mal": mal, "k": k,
              "titulo": " ".join(str(crudo.get("titulo") or "").split()), "nota": " ".join(str(crudo.get("nota") or "").split())}
        if crudo.get("vez"):
            mo["vez"] = crudo["vez"]
        forma = crudo.get("forma")
        if forma is None and not tramos:
            mal(f"el primero lleva `forma`: {', '.join(formas)}")
            continue
        if forma is not None and forma not in formas:
            mal(f"forma «{forma}»: " + ("es del aspecto mundo" if forma in M.FORMAS else f"va {', '.join(formas)}"))
            continue
        la = forma or tramos[-1][0]["g"]["forma"]
        permite = CAMPOS[la] | {"forma"} | ({"hora"} if aspecto == "mundo" else set()) if forma else SIGUE[la]
        for campo in crudo:
            if campo not in SIEMPRE | permite:
                mal(f"`{campo}` no es de {'la forma ' + la if forma else 'un momento que sigue en ' + la}: "
                    f"lleva {', '.join(sorted(SIEMPRE | permite))}")
        if forma:
            if forma in M.FORMAS:
                ultimo = lambda crudo, t, mal=mal: _periodo(crudo, "periodo", t, mal, max(0, len(t["periodos"]) - 1))
                abierto = M.abre(crudo, forma, tablas, str(doc.get("lugar")), ultimo, mal, paises)
            else:
                abierto = _abre(crudo, forma, tablas, paises, mal)
            mo["g"] = abierto or {"forma": forma, "malo": True}
            if aspecto == "mundo" and "hora" in crudo:
                if isinstance(crudo["hora"], str) and crudo["hora"] in M.HORAS:
                    mo["g"]["hora"] = M.HORAS[crudo["hora"]]
                else:
                    mal(f"la `hora` de un momento es {', '.join(M.HORAS)}")
            if forma == "tarjeta" and crudo.get("objeto") is not None:
                if aspecto != "mundo" or doc.get("lugar") == "puerto":
                    mal("el `objeto` enorme de una tarjeta es del aspecto mundo, en la ciudad o en el campo")
                elif M._objeto(crudo["objeto"], str(doc.get("lugar")), mal):
                    mo["g"]["gigante"] = crudo["objeto"]
            if forma == "tarjeta" and crudo.get("viene") is not None:
                if crudo["viene"] != "termica" or crudo.get("objeto") != "foco":
                    mal('`viene`, de dónde le llega la luz al `foco` de una tarjeta, es "termica"')
                mo["g"]["viene"] = crudo["viene"]
            if forma == "tarjeta":
                mo["texto"], mo["sub"] = (" ".join(str(crudo.get(c) or "").split()) for c in ("texto", "sub"))
                if not mo["texto"]:
                    mal("la tarjeta lleva `texto`")
            elif not mo["titulo"]:
                mal("falta `titulo`: el hallazgo en una frase corta («México bebe el doble»), no el nombre de la tabla")
            if forma == "cifra":
                mo["texto"] = " ".join(str(crudo.get("texto") or "").split())
            if antes := tramos[-1][0] if tramos and forma in M.EN_ESCENA and forma != "paisaje" else None:
                if antes["compone"] == (forma, str(crudo.get("objeto")), crudo.get("con")):
                    mal(f"se vería igual que la escena de antes (`{forma}` con lo mismo): cambia la forma, el `objeto` o el `con`")
            mo["compone"] = (forma, str(crudo.get("objeto")), crudo.get("con"))
            tramos.append([mo])
        else:
            mo["g"] = tramos[-1][0]["g"]
            tramos[-1].append(mo)
        mo["destaca"] = str(crudo.get("destaca") or "").strip()
        if mo["destaca"] and (aspecto != "mundo" or mo["destaca"] not in (mo.get("texto") if forma == "tarjeta" else mo["titulo"])):
            mal("`destaca` son las palabras del `texto` o del `titulo` que van en color, escritas igual, y es del aspecto mundo")
        g = mo["g"]
        if g.get("malo"):
            continue
        if la == "multitud":
            mo["letrero"] = " ".join(str(crudo.get("letrero") or "").split())
            if mo["letrero"] and (larga := M.error_de_letrero(mo["letrero"])):
                mal(larga)
            if not forma:
                mo["cambio"] = M.cambio(crudo, g, str(doc.get("lugar")), mal)
                if len(tramos[-1]) == 4:
                    mal("tres cambios de letrero seguidos son la misma toma: cuenta esas filas con `desfile`, que recorre una por una")
        # Lo que un momento mueve: hasta dónde, en quién.
        if la in ("ranking", "linea", "tamanos") and crudo.get("hasta") is not None:
            if la == "tamanos":
                ids = [f["id"] for f in g["filas"]]
                mo["meta"] = ids.index(str(crudo["hasta"])) if str(crudo["hasta"]) in ids else None
                if mo["meta"] is None:
                    mal(f"`hasta` es una de las filas que se comparan: {', '.join(ids)}")
            else:
                mo["meta"] = _periodo(crudo, "hasta", g["tabla"], mal, len(g["tabla"]["periodos"]) - 1)
                if not g["corre"]:
                    mal("esta gráfica es de un solo `periodo`: `hasta` va con una carrera")
        if la == "duelo" and crudo.get("ronda") is not None:
            r = crudo["ronda"]
            if isinstance(r, int) and not isinstance(r, bool) and 1 <= r <= len(g["rondas"]):
                mo["meta"] = r - 1
            else:
                mal(f"`ronda` va de 1 a {len(g['rondas'])}")
        if crudo.get("enfoca") is not None and la in ("ranking", "linea", "mapa", "partes", "grupos", *M.PUESTAS):
            mo["enfoca"] = _ids(crudo, "enfoca", g["tabla"], mal, {"partes": 1, "grupos": 1, "mapa": 5, **{f: 1 for f in M.PUESTAS}}.get(la, VISIBLES), 2 if la == "ranking" else 1)
            if la in M.PUESTAS and not set(mo["enfoca"]) <= {f["id"] for f in g["filas"]}:
                mal(f"`enfoca` nombra una de las `filas` de la escena: {', '.join(f['id'] for f in g['filas'])}")
            if any(x not in [f["id"] for f in g["filas"]] for x in mo["enfoca"]):
                mal("`enfoca` una fila que no se dibuja")
            if la == "linea" and not set(mo["enfoca"]) & set(g["resalta"]):
                mal("`enfoca` al menos una de las líneas de `resalta`")
        if crudo.get("ventana") is not None and la == "linea":
            v = _lista(crudo["ventana"])
            ps = [T.lugar(g["tabla"], x) for x in v]
            if len(ps) != 2 or -1 in ps or ps[0] >= ps[1]:
                mal("`ventana` son dos periodos de la tabla, del primero al último que se quieren ver")
            else:
                mo["ventana"] = ps
        _textos(mo, la, aspecto, vertical, mal)
        if forma == "cifra" and g.get("fila"):
            if aspecto == "mundo":
                g["con"] = M.con_de(crudo, g, str(doc.get("lugar")), mal)
                if crudo.get("gesto") is not None:
                    g["gesto"] = crudo["gesto"]
                    if g["gesto"] not in M.GESTOS:
                        mal(f"`gesto`, lo que hace quien ve la cifra, es {', '.join(M.GESTOS)}")
            elif {"con", "gesto"} & set(crudo):
                mal("`con` y `gesto` son del aspecto mundo")
        if aspecto == "mundo" and forma in ("cifra", "multitud"):
            larga = M.error_de_cifra(M.cifra_de(g, mo.get("texto") or "", "en" if doc.get("idioma") == "en" else "es-419"))
            if larga:
                mal(larga)
    for tramo in tramos:
        g = tramo[0]["g"]
        if g.get("malo"):
            continue
        ts = [r["tabla"] for r in g["rondas"]] if g["forma"] == "duelo" else [g["tabla"]] if g.get("tabla") else []
        linea = director.fuentes(ts, director.FIJOS.get(doc.get("idioma", "es-419"), director.FIJOS["es-419"]))
        ancho, tam, renglones = (letras.hueco_fuente_mundo if aspecto == "mundo" else letras.hueco_fuente)(vertical)
        if ts and not letras.cabe(linea, ancho, tam, "inter-700", renglones, letras.FIJA)[2]:
            tramo[0]["mal"](f"la línea de la fuente no cabe («{linea[:60]}…»): acorta `fuente` en datos.json (las siglas, el nombre corto)")
        for t in ts if g["forma"] not in ("duelo", "tarjeta") else []:
            dice = director._medida(t) + (f" ({max(t['periodos'], key=len)})" if t["periodos"] and not g.get("corre") else "")
            ancho, tam, renglones = letras.hueco_unidad(vertical, aspecto == "mundo")
            if aspecto == "mundo" and vertical:
                dice = director._en_uno(dice, t, (ancho, tam, renglones))
            if not letras.cabe(dice, ancho, tam, "inter-700", renglones, letras.FIJA)[2]:
                tramo[0]["mal"](f"no cabe lo que se mide («{dice[:60]}…»): acorta `titulo` o `unidad` en datos.json")
        escala = M.dice_escala(g, "en" if doc.get("idioma") == "en" else "es-419") if aspecto == "mundo" else ""
        if escala and not letras.cabe(escala, *letras.hueco_unidad(vertical, aspecto == "mundo")[:2], "inter-700", 1 if vertical else 3, letras.FIJA)[2]:
            tramo[0]["mal"](f"la escala no cabe en pantalla («{escala[:60]}…»): acorta la `unidad` en datos.json")
        if g["forma"] in ("grupos", "escala"):
            ancho = M.hueco_rotulo(vertical, len(g["filas"]))
            for f in g["filas"]:
                if not M.cabe_rotulo(f["nombre"], ancho):
                    tramo[0]["mal"](f"el nombre «{f['nombre']}» no cabe sobre su grupo: acórtalo en datos.json")
        # En vertical la letra es más grande y hay menos sitio.
        if vertical and len(g.get("rondas") or []) > 4:
            tramo[0]["mal"]("en vertical el duelo lleva hasta 4 rondas: con más no se leen")
        if vertical and len(g.get("eventos") or []) > 3:
            tramo[0]["mal"]("en vertical la línea lleva hasta 3 eventos: con más se comen la gráfica")
        _metas(tramo, "ronda" if g["forma"] == "duelo" else "hasta", lambda mo: mo["mal"])
        if g["forma"] == "ranking":
            _se_ven(tramo, g)
    return tramos, errores


def _textos(mo: dict, forma: str, aspecto: str, vertical: bool, mal) -> None:
    """Que cada texto quepa en su hueco: aquí, antes de gastar voz y render."""
    fuente = letras.TITULAR[aspecto]
    corre = forma == "ranking" and mo["g"].get("corre")
    abre = letras.hueco_paisaje(vertical) if forma == "paisaje" else letras.hueco_titulo(vertical, corre, aspecto == "mundo")
    for campo, (ancho, tam, renglones), f in (
            ("titulo", abre, fuente), ("nota", letras.hueco_nota(vertical), "inter-700"),
            ("texto", letras.hueco_tarjeta(vertical) if forma == "tarjeta" else letras.hueco_cifra(vertical), fuente),
            ("sub", letras.hueco_sub(vertical), "inter-700")):
        t = mo.get(campo) or ""
        minima = (letras.CIFRA_MINIMA if campo == "texto" and forma == "cifra" else letras.FIJA if campo == "nota" else
                  letras.minima_titulo(vertical, corre) if campo == "titulo" else letras.MINIMA)
        if t and not letras.cabe(t, ancho, tam, f, renglones, minima)[2]:
            mal(f"`{campo}` no cabe («{t[:40]}…», {len(t)} letras): acórtalo")


def _se_ven(tramo: list[dict], g: dict) -> None:
    """Una fila resaltada que nunca entra entre las que se ven no resalta nada."""
    if not g["corre"] or len(g["filas"]) <= g["cuantas"]:
        return
    for x in g["resalta"]:
        visto = False
        for p in range(g["desde"], len(g["tabla"]["periodos"])):
            vs = [(f["valores"][p], f["id"]) for f in g["filas"] if f["valores"][p] is not None]
            vs.sort(key=lambda v: v[0], reverse=g["orden"] == "mayor")
            visto = visto or x in [i for _, i in vs[:g["cuantas"]]]
        if not visto:
            tramo[0]["mal"](f"«{x}» nunca entra entre las {g['cuantas']} que se ven: quítala de `resalta` o elige las `filas`")


def contadas(tramos: list[list[dict]]) -> set[float]:
    """Las cifras de lo que se cuenta en la escena: cuánto vale cada cosa y, cuando se dice «de tantas», las que cuentan, las
    demás y todas."""
    valen = {g["cada"] * cifras.escala_de(g["tabla"]["unidad"]) for tr in tramos if (g := tr[0]["g"]).get("cada")}
    return valen | {n for tr in tramos for mo in tr for g in (mo["g"], (mo.get("cambio") or {}).get("g")) if g
            for b in g.get("bloques") or [] if b.get("de") for n in (b["n"], b["de"] - b["n"], b["de"])}


def textos_de(doc: dict, tramos: list[list[dict]]) -> list[tuple[str, str]]:
    """Lo que se lee en pantalla y no sale directo de una tabla, con dónde está: lo mira `cifras.errores_de`."""
    fuera = [("portada_titulo", str(doc.get("portada_titulo") or ""))]
    for tramo in tramos:
        for mo in tramo:
            fuera += [(f"momento {mo['k'] + 1}, `{c}`", mo[c]) for c in ("titulo", "nota", "texto", "sub", "letrero") if mo.get(c)]
        fuera += [(f"momento {tramo[0]['k'] + 1}, evento", e["texto"]) for e in tramo[0]["g"].get("eventos", [])]
    return fuera
