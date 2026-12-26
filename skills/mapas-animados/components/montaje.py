"""montaje.py — `momentos.json` y `guion.md`: qué se ve en cada palabra, y todo lo que falla antes de gastar voz y render.

`revisar(raiz, formato)` devuelve lo leído y todos los errores de una vez. SKILL.md dice cómo se escribe cada tratamiento.
"""
import math
import re
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI.parents[1] / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import cifras  # noqa: E402
import datos as D  # noqa: E402
import letras  # noqa: E402
import mundo  # noqa: E402
import pasado  # noqa: E402
import plano  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from momentos import anclar, busca, errores_mojibake, leer, palabras_de, titulo_portada  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
PARTES = {"pregunta": "Pregunta", "cambio": "Cambio", "causa": "Causa", "huella": "Huella"}
# Por versión: cuánto dura, lo más que se queda un momento y cuántos tratamientos distintos lleva. Se estima a `VOZ` palabras por segundo.
VERSIONES = {"corta": {"dura": (65, 90), "tope": 11.0, "minimo": 1.6, "tratamientos": 4}, "larga": {"dura": (240, 720), "tope": 16.0, "minimo": 2.0, "tratamientos": 5}}
VOZ = 2.7
TRATAMIENTOS = ("territorio", "ruta", "flujo", "frente", "lugar", "lugares", "comparacion", "recuento", "foto", "texto", "capitulo")
COMUNES = {"palabra", "vez", "titulo", "nota", "con", "vista", "fronteras", "hecho"}
OTROS = {"territorio": {"desde", "hasta"}, "ruta": {"desde", "hasta"}, "frente": {"desde", "hasta"}, "lugar": {"cuando", "texto", "foto", "escena"}, "recuento": {"escena"},
         "comparacion": set(), "foto": {"en", "pie"}, "texto": {"sub"}, "capitulo": set(), "flujo": set(), "lugares": set()}
TOPE_LUGARES = 15
# Los suelos y las piezas de una escena: los de `plantilla/src/escena.ts` y `piezas.ts` (un test los compara).
SUELOS = ("playa", "mar", "estrecho", "isla", "puerto", "campo", "nieve", "frontera")
HORAS = ("atardecer", "tormenta", "noche")
PIEZAS = ("nao", "galera", "balangay", "bote", "guerrero", "germano", "arquero", "soldado", "marinero", "capitan", "legionario", "enemigo", "estandarte", "palmera", "arbol", "pino", "clavero", "clavo",
          "saco", "barril", "fardo", "choza", "casa", "templo", "muralla", "torre", "tienda", "hoguera", "montana", "cerro", "volcan", "roca", "mata", "hielo", "tempano", "muelle", "elefante", "camello", "caballo", "caravana")
TOPE_PIEZAS = 90
FECHA_SUELTA = re.compile(r"^(?:en|in|hacia|para|ano|el ano|by)\s+(?:el\s+)?(?:ano\s+)?\d{3,4}\b|^\d{3,4}\b")


class Mal(Exception):
    pass


def tipo_de(mo: dict) -> str | None:
    hay = [t for t in TRATAMIENTOS if t in mo and not (t == "texto" and "lugar" in mo) and not (t == "foto" and "lugar" in mo)]
    return hay[0] if len(hay) == 1 else None


def forma_de(mapa: dict, ref: str, idioma: str, ano: int | None = None) -> dict:
    """La forma de `roma`, de `roma@117` o de un país de hoy (`BO`), con su nombre, su año y sus fuentes."""
    id_, _, a = str(ref).partition("@")
    if a:
        if not re.fullmatch(r"-?\d+", a):
            raise Mal(f"«{ref}»: después de la @ va un año")
        ano = int(a)
    if id_ in mapa["territorios"]:
        t = mapa["territorios"][id_]
        fin = D.extremos(t)
        if ano is None and fin:
            ano = fin[1]
        es = D.etapas_de(t, ano, ano) if fin else t["etapas"]
        if not es:
            raise Mal(f"«{id_}» no tiene fronteras en {ano}" + (f": las hay de {fin[0]} a {fin[1]}" if fin else ""))
        return {"id": id_, "nombre": t["nombre"], "ano": ano if fin else None, **{k: es[-1][k] for k in ("forma", "fuente", "clio", "aproximada")}, "area": t["area"]}
    pais = next((p for p in mundo.paises() if p.iso == id_), None)
    if pais:
        return {"id": id_, "nombre": pais.en if idioma == "en" else pais.es, "ano": None, "forma": pais.poligonos, "fuente": [], "clio": False, "aproximada": False, "area": None}
    raise Mal(f"«{ref}» no es un territorio de mapa.json ni el código de un país de hoy")


def _lista(v) -> list:
    return v if isinstance(v, list) else [v]


def escena_de(e) -> dict:
    """Un lugar por dentro: su suelo y cuántas piezas de cada una."""
    if not isinstance(e, dict) or not set(e) <= {"suelo", "piezas", "hora"} or not isinstance(e.get("piezas"), dict):
        raise Mal('`escena` lleva `suelo` y `piezas`: {"suelo": "playa", "piezas": {"palmera": 6, "guerrero": 30}}')
    if e.get("suelo") not in SUELOS:
        raise Mal(f"`escena`: el `suelo` es {', '.join(SUELOS)}")
    if e.get("hora", HORAS[0]) not in HORAS:
        raise Mal(f"`escena`: la `hora` es {', '.join(HORAS)}")
    if malas := [p for p in e["piezas"] if p not in PIEZAS]:
        raise Mal(f"`escena`: no hay pieza «{malas[0]}». Son: {', '.join(PIEZAS)}")
    ns = e["piezas"].values()
    if any(not isinstance(n, int) or isinstance(n, bool) or n < 1 for n in ns) or sum(ns) > TOPE_PIEZAS:
        raise Mal(f"`escena`: cada pieza lleva cuántas van, y entre todas no pasan de {TOPE_PIEZAS}")
    return {"suelo": e["suelo"], "piezas": [[p, n] for p, n in e["piezas"].items()], "hora": e.get("hora", HORAS[0])}


def _uno(mapa: dict, mo: dict, tipo: str, idioma: str, previos: dict) -> dict:
    """Lo que enseña un momento, comprobado. Lanza `Mal` con lo que no va."""
    g: dict = {"tipo": tipo}
    if tipo == "territorio":
        ids = _lista(mo["territorio"])
        if not 1 <= len(ids) <= 3:
            raise Mal("`territorio` lleva de uno a tres")
        g["cuales"] = []
        for i in ids:
            t = mapa["territorios"].get(i)
            if not t:
                raise Mal(f"«{i}» no está en `territorios`")
            fin = D.extremos(t)
            if not fin:
                if "desde" in mo or "hasta" in mo:
                    raise Mal(f"«{i}» no tiene fechas: sin `desde` ni `hasta`")
                g["cuales"].append({"id": i, "etapas": t["etapas"]})
                continue
            desde, hasta = mo.get("desde", previos.get(i, fin[0])), mo.get("hasta", mo.get("desde", fin[1]))
            for v in (desde, hasta):
                if D.fecha(v) is None or not isinstance(v, int):
                    raise Mal(f"«{v}» no es un año")
            if hasta < desde:
                raise Mal(f"va de {desde} a {hasta}: hacia atrás no")
            es = D.etapas_de(t, desde, hasta)
            if not es:
                raise Mal(f"«{i}» no tiene fronteras entre {desde} y {hasta}: las hay de {fin[0]} a {fin[1]}")
            g["cuales"].append({"id": i, "etapas": es, "desde": desde, "hasta": hasta, "fin": fin})
            previos[i] = hasta
        con_fecha = [c for c in g["cuales"] if "desde" in c]
        if con_fecha and len(con_fecha) < len(g["cuales"]):
            raise Mal("mezcla territorios con fecha y sin ella: el año de la pantalla no diría la verdad de todos")
        if con_fecha:
            # Todos a la vez en el mismo reloj.
            g["desde"], g["hasta"] = min(c["desde"] for c in con_fecha), max(c["hasta"] for c in con_fecha)
            # Uno puede aparecer después que otro, pero un año en que no hay fronteras de ninguno no se enseña.
            hay = min(c["fin"][0] for c in con_fecha), max(c["fin"][1] for c in con_fecha)
            if g["desde"] < hay[0] or g["hasta"] > hay[1]:
                raise Mal(f"va de {g['desde']} a {g['hasta']} y solo hay fronteras de {hay[0]} a {hay[1]}")
    elif tipo == "ruta":
        r = mapa["rutas"].get(mo["ruta"])
        if not r:
            raise Mal(f"«{mo['ruta']}» no está en `rutas`")
        ids = [p["lugar"] for p in r["paradas"]]
        a = previos.get(f"ruta:{r['id']}", 0) if "desde" not in mo else ids.index(mo["desde"]) if mo["desde"] in ids else -1
        # La vuelta de un viaje pasa otra vez por el mismo lugar: `hasta` es la primera vez después de `desde`.
        b = len(ids) - 1 if "hasta" not in mo else next((k for k, x in enumerate(ids) if k > max(a, 0) and x == mo["hasta"]), -1)
        if a < 0 or b <= a:
            raise Mal(f"`desde` y `hasta` son dos paradas de «{r['id']}», en orden: {', '.join(ids)}")
        previos[f"ruta:{r['id']}"] = 0 if b == len(ids) - 1 else b
        g |= {"ruta": r, "a": a, "b": b}
    elif tipo == "flujo":
        if mo["flujo"] not in mapa["flujos"]:
            raise Mal(f"«{mo['flujo']}» no está en `flujos`")
        g["flujo"] = mapa["flujos"][mo["flujo"]]
    elif tipo == "frente":
        f = mapa["frentes"].get(mo["frente"])
        if not f:
            raise Mal(f"«{mo['frente']}» no está en `frentes`")
        lim = {}
        for k in ("desde", "hasta"):
            v = D.fecha(mo[k]) if k in mo else None
            if k in mo and not v:
                raise Mal(f"`{k}`: «{mo[k]}» no es una fecha")
            lim[k] = v["t"] if v else None
        ls = [l for l in f["lineas"] if (lim["desde"] is None or l["fecha"]["t"] >= lim["desde"]) and (lim["hasta"] is None or l["fecha"]["t"] <= lim["hasta"])]
        if not ls:
            raise Mal("entre esas fechas el frente no tiene líneas")
        g |= {"frente": f, "lineas": ls}
    elif tipo == "lugar":
        if mo["lugar"] not in mapa["lugares"]:
            raise Mal(f"«{mo['lugar']}» no está en `lugares`")
        g["lugar"] = mapa["lugares"][mo["lugar"]]
        if "escena" in mo:
            g["escena"] = escena_de(mo["escena"])
            if "foto" in mo or "texto" in mo:
                raise Mal("con `escena`, el lugar se ve: lleva su nombre y su `cuando`, sin `texto` ni `foto`")
    elif tipo == "recuento":
        r = mo["recuento"]
        entero = lambda v: isinstance(v, int) and not isinstance(v, bool)
        if not isinstance(r, dict) or set(r) != {"de", "quedan", "que"} or not entero(r["de"]) or not entero(r["quedan"]) or not str(r["que"]).strip():
            raise Mal('`recuento` lleva cuántos había, cuántos quedan y de qué: {"de": 240, "quedan": 18, "que": "hombres"}')
        if not 1 <= r["quedan"] < r["de"]:
            raise Mal("en un `recuento` quedan menos de los que había, y al menos uno")
        hechos = " ".join(mapa["hechos"].get(h, {}).get("dato", "") for h in _lista(mo.get("hecho") or []))
        faltan = [str(r[c]) for c in ("de", "quedan") if str(r[c]) not in re.findall(r"\d+", re.sub(r"(?<=\d)[.,](?=\d{3})", "", hechos))]
        if faltan:
            raise Mal(f"ningún `hecho` del momento dice {' ni '.join(faltan)}: un recuento lleva su fuente")
        g["recuento"] = r
        g["escena"] = escena_de({"suelo": "puerto", "piezas": {}, **mo.get("escena", {})})
    elif tipo == "lugares":
        ids = mo["lugares"] if isinstance(mo["lugares"], list) else []
        faltan = [i for i in ids if i not in mapa["lugares"]]
        if faltan or not 2 <= len(ids) <= TOPE_LUGARES or len(set(ids)) < len(ids):
            raise Mal(f"«{faltan[0]}» no está en `lugares`" if faltan else f"`lugares` lleva de 2 a {TOPE_LUGARES} distintos")
        g["lugares"] = [mapa["lugares"][i] for i in ids]
    elif tipo == "comparacion":
        c = mo["comparacion"]
        if not isinstance(c, dict) or set(c) != {"este", "sobre"}:
            raise Mal('`comparacion` lleva `este` (el que se mueve) y `sobre` (donde se pone encima): {"este": "roma@117", "sobre": "BR"}')
        g["este"], g["sobre"] = forma_de(mapa, c["este"], idioma), forma_de(mapa, c["sobre"], idioma)
    elif tipo == "foto":
        if mo.get("en") not in mapa["lugares"]:
            raise Mal("una `foto` va anclada: `en` es el id de su lugar")
        g["lugar"] = mapa["lugares"][mo["en"]]
    con = []
    for x in _lista(mo.get("con") or []):
        if isinstance(x, str) and x in mapa["rutas"]:
            con.append({"ruta": mapa["rutas"][x]})
        elif isinstance(x, str) and x in mapa["lugares"]:
            con.append({"lugar": mapa["lugares"][x]})
        else:
            con.append({"forma": forma_de(mapa, x, idioma, previos.get(str(x)))})
    g["con"] = con
    vista = []
    for x in _lista(mo.get("vista") or []):
        vista += [mapa["lugares"][x]["p"]] if x in mapa["lugares"] else [q for p in forma_de(mapa, x, idioma)["forma"] for q in p[0]]
    g["vista"] = vista
    return g


def anos_de(mo: dict) -> list[int]:
    return [c[k] for c in mo["g"].get("cuales", []) for k in ("desde", "hasta") if k in c] if "g" in mo else []


def _textos(mo: dict, tipo: str, mesa: letras.Mesa, aspecto: dict) -> list[str]:
    """Los textos del momento que faltan, sobran o no caben en su hueco."""
    malos = []

    def mira(clave: str, hueco: tuple, letra: str, minima: float = letras.MINIMA, mayus: bool = False, pide: bool = False) -> None:
        v = mo.get(clave)
        if v is None:
            if pide:
                malos.append(f"sin `{clave}`")
            return
        if not isinstance(v, str) or not v.strip():
            malos.append(f"`{clave}` es un texto")
            return
        ancho, tam, renglones = hueco[-3:]
        if not letras.cabe(v.upper() if mayus else v, ancho, tam, aspecto[letra], renglones, minima)[2]:
            malos.append(f"`{clave}` no cabe: «{v[:50]}» pide menos letras (hasta {renglones} {'renglón' if renglones == 1 else 'renglones'})")

    mira("titulo", mesa.titulo, "titulo", mayus=aspecto["mayus"])
    mira("nota", mesa.nota, "texto", 1.0)
    if tipo == "lugar" and "escena" not in mo:
        h = mesa.tarjeta("foto" in mo)
        mira("cuando", h["cuando"], "texto", 1.0)
        mira("texto", h["texto"], "texto", 1.0 if mesa.v else 0.85)
    elif tipo == "foto":
        mira("pie", mesa.lamina()["pie"], "texto", 0.95, pide=True)
    elif tipo in ("texto", "capitulo"):
        mira(tipo, mesa.texto, "titulo", 0.6, aspecto["mayus"], pide=True)
        mira("sub", (mesa.texto[1], 44, 2), "texto", 0.85)
    return malos


def leer_guion(raiz: Path) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]`, y lo que falla de su forma."""
    archivo = raiz / "guion.md"
    if not archivo.exists():
        return [], ["falta guion.md en la raíz del proyecto"]
    partes: list[dict] = []
    errores = []
    for linea in archivo.read_text(encoding="utf-8-sig").splitlines():
        s = linea.strip()
        if m := re.match(r"##\s+(.+)$", s):
            n = " ".join(palabras_de(m[1]))
            if n not in PARTES:
                errores.append(f"guion.md: «{m[1]}» no es una parte de la historia: van ## Pregunta, ## Cambio, ## Causa y ## Huella")
            partes.append({"parte": n, "texto": ""})
        elif s and not s.startswith("#") and not s.startswith("**") and partes:
            partes[-1]["texto"] = f"{partes[-1]['texto']} {s}".strip()
        elif s and not s.startswith("#") and not s.startswith("**"):
            errores.append("guion.md: hay texto antes de `## Pregunta`")
    if not errores:
        orden = [p["parte"] for p in partes]
        if faltan := [PARTES[k] for k in PARTES if k not in orden]:
            errores.append(f"guion.md: le falta {', '.join(f'## {f}' for f in faltan)}")
        elif orden[0] != "pregunta" or orden[-1] != "huella":
            errores.append("guion.md: empieza por ## Pregunta y acaba en ## Huella")
    return partes, errores


def historia(partes: list[dict], version: str) -> list[str]:
    """Que haya una historia y no una lista de fechas."""
    errores = []
    frases = [f.strip() for p in partes for f in re.split(r"(?<=[.?!…])\s+", p["texto"]) if palabras_de(f)]
    if not frases:
        return ["guion.md: vacío"]
    if "?" not in frases[0]:
        errores.append(f"guion.md: la primera frase es la pregunta del video, y «{frases[0][:60]}» no pregunta nada")
    elif (n := len(palabras_de(frases[0]))) > 12:
        errores.append(f"guion.md: la pregunta tiene {n} palabras: en tres segundos se dicen 9 (hasta 12)")
    sueltas = [f for f in frases if FECHA_SUELTA.match(" ".join(palabras_de(f)))]
    if len(sueltas) >= 3 and len(sueltas) * 3 > len(frases):
        errores.append(f"guion.md: {len(sueltas)} de {len(frases)} frases empiezan por una fecha: es una lista, no una historia. Cuenta qué causó cada cambio")
    n = sum(len(palabras_de(p["texto"])) for p in partes)
    menos, mas = VERSIONES[version]["dura"]
    if not menos * 0.85 <= n / VOZ <= mas * 1.12:
        errores.append(f"guion.md: {n} palabras son unos {n / VOZ:.0f} s, y la {version} dura de {menos} a {mas}: van de {round(menos * VOZ)} a {round(mas * VOZ)} palabras")
    return errores


def nombre_dicho(nombre: str) -> list[str]:
    """Las palabras con que la voz dice un lugar: sin su artículo («Los Alpes», «de los Alpes»)."""
    ps = palabras_de(nombre)
    return ps[1:] if len(ps) > 1 and ps[0] in ("el", "la", "los", "las", "the") else ps


def donde_entra(momentos: list[dict], guion: list[str]) -> list[int]:
    """En qué palabra del guion entra cada momento; vacía si alguna no está."""
    fuera, va = [], 0
    for mo in momentos:
        i = busca(guion, mo["palabra"], int(mo.get("vez") or 1), 0 if mo.get("vez") else va)
        if i < 0:
            return []
        fuera.append(i)
        va = i + 1
    return [0, *fuera[1:]]


def se_ven(mo: dict) -> set[str]:
    """Los lugares que un momento enseña con su nombre."""
    g = mo["g"]
    fuera = {l["id"] for l in g.get("lugares", [])} | {x["lugar"]["id"] for x in g["con"] if "lugar" in x}
    if "ruta" in g:
        fuera |= {p["lugar"] for p in g["ruta"]["paradas"][g["a"]:g["b"] + 1]}
    if "lugar" in g:
        fuera.add(g["lugar"]["id"])
    if "flujo" in g:
        fuera |= {t[x] for t in g["flujo"]["tramos"] for x in ("de", "a")}
    if "frente" in g:
        fuera |= set(g["frente"]["batallas"])
    return fuera


def a_destiempo(mapa: dict, momentos: list[dict], guion: list[str]) -> list[str]:
    """Lo que la voz nombra en un momento y el mapa enseña en el de al lado."""
    fuera, entra = [], donde_entra(momentos, guion)
    if not entra:
        return []
    ven = [se_ven(m) for m in momentos]
    # Un lugar que se llama como un territorio («Roma») se nombra por los dos.
    suyos = {tuple(nombre_dicho(t["nombre"])) for t in mapa["territorios"].values()}
    for id_, l in mapa["lugares"].items():
        dice = nombre_dicho(l["nombre"])
        if not dice or tuple(dice) in suyos:
            continue
        for i in range(len(guion) - len(dice) + 1):
            if guion[i:i + len(dice)] != dice:
                continue
            k = max(n for n, x in enumerate(entra) if x <= i)
            if id_ in ven[k]:
                continue
            if otro := next((n for n in (k + 1, k - 1) if 0 <= n < len(momentos) and id_ in ven[n]), None):
                fuera.append(f"la voz dice «{l['nombre']}» en el momento {k + 1} («{momentos[k]['palabra']}») y el mapa lo enseña en el {otro + 1}: "
                             + ("adelanta la `palabra` de ese" if otro > k else "alarga ese hasta ahí") + ", o inclúyelo en este")
    return list(dict.fromkeys(fuera))


def solo_texto(momentos: list[dict], version: str) -> list[str]:
    """Las pantallas de texto seguidas, y las que sobran: este estilo cuenta con el mapa."""
    fuera = []
    letrero = lambda m: m["tipo"] in ("texto", "capitulo")
    tarjeta = lambda m: letrero(m) or m["tipo"] == "lugar" and not m.get("foto") and not m.get("escena")
    for k, (a, b) in enumerate(zip(momentos, momentos[1:])):
        if letrero(a) and letrero(b) or "texto" in (a["tipo"], b["tipo"]) and tarjeta(a) and tarjeta(b):
            fuera.append(f"los momentos {k + 1} y {k + 2} son dos tarjetas de texto seguidas: lo que pasa en un lugar cuéntalo en el mapa (una `ruta`, un `territorio`)")
    n = sum(m["tipo"] == "texto" for m in momentos)
    tope = 1 if version == "corta" else 1 + sum(m["tipo"] == "capitulo" for m in momentos) // 2
    if n > tope:
        fuera.append(f"{n} momentos de `texto` y caben {tope}: pásalos al mapa o quítalos")
    return fuera


def ritmo(momentos: list[dict], guion: list[str], version: str) -> list[str]:
    """Lo que, con lo que dice el guion encima, se quedaría demasiado en pantalla o pasaría sin dar tiempo a verlo."""
    lugar = donde_entra(momentos, guion)
    return lugar and de_ritmo(momentos, [((b - a) / VOZ) for a, b in zip(lugar, [*lugar[1:], len(guion)])], version)


def de_ritmo(momentos: list[dict], dura: list[float], version: str) -> list[str]:
    v = VERSIONES[version]
    fuera = []
    for k, (mo, s) in enumerate(zip(momentos, dura)):
        q = f"momento {k + 1} («{mo['palabra']}»)"
        tope = v["tope"] * (0.5 if mo["tipo"] in ("texto", "capitulo", "foto") else 1)
        if s > tope:
            fuera.append(f"{q}: se quedaría unos {s:.1f} s, y su tope es {tope:g}: pártelo en dos con otra cosa que ver")
        elif s < v["minimo"] and k < len(momentos) - 1:
            fuera.append(f"{q}: dura unos {s:.1f} s y no da tiempo a verlo: júntalo con el siguiente")
        elif mo["tipo"] == "ruta" and (n := mo["g"]["b"] - mo["g"]["a"]) and s / n < 0.7:
            fuera.append(f"{q}: {n} tramos en unos {s:.0f} s no se siguen: dale más guion o menos paradas")
    return fuera


def por_tierra(mapa: dict, tramos: list[tuple[str, list]]) -> list[str]:
    """Los tramos en barco que cruzan tierra, para que el agente les ponga por dónde rodean."""
    fuera = []
    for que, ps in tramos:
        dentro = 0
        # Junto al puerto no cuenta: una ría o un estrecho son tierra a esta escala.
        for x, y in [p for p in ps[2:-2:2] if min(math.dist(p, ps[0]), math.dist(p, ps[-1])) > 3]:
            lon = (x + 180) % 360 - 180
            dentro += mundo.pais_de(lon, plano.latitud(y)) is not None
        if dentro > max(1, len(ps[2:-2:2]) * 0.12):
            fuera.append(que)
    return fuera


def revisar(raiz: Path, formato: str | None = None) -> tuple[dict, dict]:
    """(lo leído, los errores por archivo). Todo lo que se puede saber sin voz ni red."""
    malos: dict[str, list[str]] = {"mapa.json": [], "momentos.json": [], "guion.md": []}
    mapa, malos["mapa.json"] = D.leer(raiz)
    if malos["mapa.json"]:
        return {}, malos
    doc = leer(raiz)
    e = malos["momentos.json"]
    if not isinstance(doc, dict) or not isinstance(doc.get("momentos"), list) or not doc["momentos"]:
        e.append("es un objeto con `aspecto`, `portada_titulo` y `momentos`")
        return {}, malos
    e += errores_mojibake(doc)
    formato = formato or doc.get("formato", "vertical")
    if formato not in FORMATOS:
        e.append(f"formato «{formato}»: va \"vertical\" u \"horizontal\"")
        formato = "vertical"
    version = doc.get("version", "corta" if formato == "vertical" else "larga")
    if version not in VERSIONES:
        e.append(f"version «{version}»: va \"corta\" o \"larga\"")
        version = "corta"
    if doc.get("aspecto") not in letras.ASPECTOS:
        e.append(f"`aspecto` es {', '.join(letras.ASPECTOS)}: elígelo por el tema")
    aspecto = letras.ASPECTOS.get(doc.get("aspecto"), letras.ASPECTOS["atlas"])
    idioma = doc.get("idioma", "es-419")
    if idioma not in D.MESES:
        e.append(f"idioma «{idioma}»: va \"es-419\" o \"en\"")
        idioma = "es-419"
    if not isinstance(doc.get("monetizar", False), bool):
        e.append("`monetizar` es true (el video dura de 65 a 90 s) o se quita")
    if not str(doc.get("portada_titulo") or "").strip():
        e.append("sin `portada_titulo`: de dos a cinco palabras")
    elif len(titulo_portada(doc["portada_titulo"]).split()) > 6:
        e.append("`portada_titulo` es de dos a cinco palabras")
    mesa = letras.Mesa(formato == "vertical")
    momentos, previos, barcos = [], {}, []
    for k, mo in enumerate(doc["momentos"]):
        q = f"momento {k + 1}" + (f" («{mo['palabra']}»)" if isinstance(mo, dict) and mo.get("palabra") else "")
        if not isinstance(mo, dict) or not str(mo.get("palabra") or "").strip():
            e.append(f"{q}: sin `palabra`, la del guion en que entra")
            continue
        tipo = tipo_de(mo)
        if not tipo:
            e.append(f"{q}: lleva uno de: {', '.join(TRATAMIENTOS)}")
            continue
        if sobran := set(mo) - COMUNES - OTROS[tipo] - {tipo}:
            e.append(f"{q}: «{', '.join(sorted(sobran))}» no va en un momento de `{tipo}`")
        e += [f"{q}: {x}" for x in _textos(mo, tipo, mesa, aspecto)]
        if mo.get("fronteras") not in (None, "hoy", "ninguna"):
            e.append(f"{q}: `fronteras` es \"hoy\" o \"ninguna\"")
        if tipo == "capitulo" and version == "corta":
            e.append(f"{q}: los capítulos son de la versión larga")
        try:
            g = _uno(mapa, mo, tipo, idioma, previos)
        except Mal as x:
            e.append(f"{q}: {x}")
            continue
        if mo.get("foto") is not None:
            # Una de los bancos trae su licencia sola; una del proyecto la dice mapa.json.
            revisar_item(raiz, f"{q}, `foto`", {"foto": mo["foto"]}, e)
            if es_local(str(mo["foto"])) and str(mo["foto"]).replace("\\", "/") not in mapa["imagenes"]:
                e.append(f"{q}: `imagenes` de mapa.json no dice de quién es {mo['foto']} ni con qué licencia")
        if tipo == "comparacion" and mo.get("fronteras") == "hoy" and (g["este"]["ano"] or 0) < 1900 and g["este"]["ano"] is not None:
            e.append(f"{q}: con `fronteras: \"hoy\"` parecería que las de hoy son de {g['este']['ano']}")
        if tipo == "ruta" and g["ruta"]["medio"] == "barco":
            barcos.append((q, g))
        momentos.append({**mo, "tipo": tipo, "g": g})
    partes, malos["guion.md"] = leer_guion(raiz)
    guion = palabras_de(" ".join(p["texto"] for p in partes))
    avisos: list[str] = []
    if not malos["guion.md"]:
        malos["guion.md"] = [x.removeprefix("guion.md: ") for x in historia(partes, version)]
        if len(momentos) == len(doc["momentos"]):
            e += anclar(momentos, guion, "el guion")[1]
            e += ritmo(momentos, guion, version)
            avisos += a_destiempo(mapa, momentos, guion) + solo_texto(momentos, version)
            if momentos[0]["tipo"] in ("texto", "capitulo"):
                e.append("momento 1: el video abre con el mapa, no con un texto: la pregunta va en su `titulo`")
            elif not momentos[0].get("titulo"):
                e.append("momento 1: sin `titulo`: la pregunta se lee desde el primer cuadro")
            distintos = {m["tipo"] for m in momentos} - {"capitulo"}
            if len(distintos) < VERSIONES[version]["tratamientos"]:
                e.append(f"solo usa {len(distintos)} tratamientos ({', '.join(sorted(distintos))}): la {version} lleva {VERSIONES[version]['tratamientos']} o más")
            if version == "larga" and (n := sum(m["tipo"] == "capitulo" for m in momentos)) < 3:
                e.append(f"la larga va por capítulos y tiene {n}: pon un `capitulo` donde empieza cada parte (tres o más)")
        sosten = D.respaldo(mapa)
        anos = [a for m in momentos for a in anos_de(m)]
        sosten["anos"] |= set(anos)
        sosten["lapsos"] |= {b - a - (1 if a < 0 < b else 0) for m in momentos if (ys := anos_de(m)) for a in ys for b in ys if b > a}
        textos = [("guion.md", p["texto"]) for p in partes] + [("`portada_titulo`", str(doc.get("portada_titulo") or ""))]
        for k, mo in enumerate(momentos):
            textos += [(f"momento {k + 1}, `{c}`", mo[c]) for c in ("titulo", "nota", "cuando", "texto", "pie", "sub", "capitulo") if isinstance(mo.get(c), str)]
        for x in cifras.errores_de(textos, sosten, idioma):
            (malos["guion.md"] if x.startswith("guion.md: ") else e).append(x.removeprefix("guion.md: "))
    for q, g in barcos:
        tramos = [(f"{q}: de {a['lugar']} a {b['lugar']}", t) for a, b, t in tramos_de(mapa, g["ruta"])[g["a"]:g["b"]]]
        avisos += [f"{x} el barco cruza tierra: pon por dónde rodea en `por`" for x in por_tierra(mapa, tramos)]
    return {"mapa": mapa, "doc": doc, "momentos": momentos, "partes": partes, "formato": formato, "version": version, "idioma": idioma,
            "aspecto": doc.get("aspecto"), "avisos": avisos}, malos


def tramos_de(mapa: dict, r: dict) -> list[tuple[dict, dict, list]]:
    """Los tramos de una ruta en el plano, seguidos aunque crucen los 180 grados: (parada, parada, puntos)."""
    fuera = []
    x = plano.punto(*mapa["lugares"][r["paradas"][0]["lugar"]]["p"])
    for a, b in zip(r["paradas"], r["paradas"][1:]):
        ps = [x]
        for p in [*b["por"], mapa["lugares"][b["lugar"]]["p"]]:
            ps.append(plano.punto(*p, cerca=ps[-1][0]))
        linea = plano.suave(ps, 12) if len(ps) > 2 else plano.arco(ps[0], ps[-1], D.MEDIOS[r["medio"]])
        fuera.append((a, b, linea))
        x = linea[-1]
    return fuera


def capitulos(momentos: list[dict], titulo: str) -> str:
    """La lista para la descripción de YouTube: el primero, en 0:00."""
    lineas = []
    for mo in momentos:
        if mo["tipo"] == "capitulo":
            t = int(mo["t0"])
            lineas.append((t, mo["capitulo"]))
    if not lineas or lineas[0][0] > 0:
        lineas.insert(0, (0, titulo))
    return "\n".join(f"{t // 60}:{t % 60:02d} {x}" for t, x in lineas) + "\n"
