"""ranking.py — lo que se comprueba de un top con `puestos` antes de gastar voz y render: la forma de `top.json`, el criterio y
su medida, la estructura, los hechos y el ritmo. `revisar(proyecto)` devuelve lo leído (con sus `avisos`, que no paran) y
**todos** los errores de una vez; `con_la_voz` mide lo mismo con los segundos de la voz de verdad.

`puestos` es la tabla del ranking; `momentos`, lo que se ve, cada uno con la `palabra` del guion donde entra y **uno** de
`TRATAMIENTOS`. Un momento cuenta el puesto que se abrió antes que él (en `duelos`, el que diga su `de`).
"""
import json
import math
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import hechos  # noqa: E402
import variedad  # noqa: E402
from bancos import revisar_item  # noqa: E402
from capitulos import VOZ, capitulos_mal, guion_mal, rango, version_de, voz_mal  # noqa: E402
from fijos import FIJOS, fijos  # noqa: E402
from formas import FORMAS  # noqa: E402
from cuerpo import DEL_TOP as TINTAS, ESTRATOS, MATERIALES  # noqa: E402
from monetizar import mal_escrito  # noqa: E402
from momentos import anclar, busca, errores_mojibake, palabras_de, roto, texto_guion  # noqa: E402
from numeros import con_punto, llano  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Por versión: entre cuántos segundos se ve cada cosa, y cuántos tratamientos distintos lleva. Lo que dice el guion se estima a
# `VOZ` palabras por segundo.
VERSIONES = {"corta": {"minimo": 1.2, "tope": 7.0, "tratamientos": 4}, "larga": {"minimo": 1.8, "tope": 10.0, "tratamientos": 6}}
# Lo que dura el capítulo de un puesto en la larga: uno pesa más que otro.
CAPITULO = (35, 180)
# Cuánto más dura, por lo menos, el puesto más contado que el que menos.
DESIGUAL = 1.15
# La cosa más chica de una escala mide por lo menos esta parte de la más grande: menos, no se ve.
SE_VE = 1 / 70
# Qué parte de una larga lleva una imagen a todo el cuadro, por lo menos.
LLENA = 1 / 3
# Lo que mide la lupa de un `detalle` en el cuadro, en px.
LUPA = 600

# Cómo se cuenta el ranking.
ESTRUCTURAS = {
    "cuenta": "la cuenta regresiva: del último al primero",
    "eliminacion": "todos en el tablero, y cae uno cada vez hasta que queda el primero",
    "duelos": "de dos en dos: el que gana sigue contra el siguiente",
    "categorias": "un ganador por categoría, cada una con su medida",
    "oculto": "el primero está tapado desde el principio y se va descubriendo con pistas",
}
# Las gráficas propias: cada puesto lleva una o más. La foto y el clip acompañan.
PROPIOS = ("escala", "cifra", "mapa", "antes_ahora", "dibujo", "detalle")
# Los de contar un puesto y los que arman el top.
DE_PUESTO = (*PROPIOS, "foto", "clip")
DEL_TOP = ("titulo", "criterio", "tablero", "puesto", "pista", "duelo", "gana", "cierre")
TRATAMIENTOS = (*DEL_TOP, *DE_PUESTO)
# Los textos sueltos, con lo más que caben.
SUELTOS = {"titulo": 60, "pista": 90, "cierre": 80}
# Lo que lleva cada tratamiento de un puesto: sus textos con su tope, los que no pueden faltar y lo demás.
LLEVA = {
    "escala": {"textos": {"que": 80, "unidad": 12}, "pide": ("que",), "otros": {"cosas", "eje"}},
    "cifra": {"textos": {"valor": 18, "que": 90}, "pide": ("valor", "que"), "otros": {"partes", "veces", "cuantas", "serie", "forma"}},
    "mapa": {"textos": {"nombre": 26, "pais": 26, "que": 80}, "pide": ("nombre",), "otros": {"lon", "lat"}},
    "antes_ahora": {"textos": {"que": 80}, "pide": (), "otros": {"antes", "ahora"}},
    "dibujo": {"textos": {"que": 90, "unidad": 12}, "pide": ("que",), "otros": {"escena", "capas", "baja", "partes", "forma", "trazos", "trazo", "caja", "material"}},
    "detalle": {"textos": {"que": 90}, "pide": ("que",), "otros": {"foto", "foco"}},
    "foto": {"textos": {"dato": 90}, "pide": ("dato",), "otros": {"foto", "foco", "ilustra"}},
    "clip": {"textos": {"dato": 90}, "pide": ("dato",), "otros": {"clip", "desde", "velocidad", "ilustra"}},
}
EJES = ("alto", "largo", "area")
# Lo que hace una pieza de una `escena`.
HACEN = ("haz", "va", "gira", "mece", "late")
# Lo que mide en pantalla, por lo menos, la cosa más chica de una escala que no se acerca: en partes de la más grande.
SE_LEE = 1 / 14
CLAVES = {"formato", "version", "idioma", "dura", "titulo", "portada_titulo", "aspecto", "aspecto_fijo", "corrige", "monetizar", "estructura",
          "criterio", "puestos", "momentos"}
DE_MOMENTO = {"palabra", "vez", "hecho", "de", "respiro"}
# Con qué palabras se dice que es una selección y no una medida.
ELEGIDO = {"seleccion", "seleccionamos", "eleccion", "elegi", "elegimos", "elegidos", "elegidas", "escogi", "escogimos", "escogidos",
           "escogidas", "favoritos", "favoritas", "preferidos", "preferidas", "selection", "picked", "chose", "picks", "favorites"}
# Lo que un título solo puede decir con una medida detrás.
# («los que más nos gustaron» es un gusto, y se puede).
SUPERLATIVO = re.compile(r"\b(?:el|la|los|las|lo|the)\b(?:\s+\w+){0,4}?\s+(?:mas|menos|most|least)\s+(?!(?:nos|me|te|les?)\b)\w+"
                         r"|\bthe\s+(?:\w+\s+){0,2}?(?:big|larg|tall|great|fast|old|dead|deadli|long|high|small|short|rich|poor|cheap|strong|heavi|deep|cold|hot|hott)est\b")
# Lo que puede ser un superlativo o no: se avisa.
PARECE = re.compile(r"\b(?:mas|most|mayor|mayores|mejor|mejores|peor|peores|maxim[oa]s?|minim[oa]s?|records?|best|worst|(?!interest|forest|honest|harvest|request|suggest|west|test|rest|guest|quest|nest|chest)\w{3,}est)\b(?!\s+(?:de|que|than|nos|me|te|les?)\b)")
# Entre qué valores va un `respiro`, en segundos.
RESPIRO = (0.6, 2.5)
LETRAS = ("cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez")
_PUESTO = re.compile(r"((?:\b(?:n[uú]mero|puesto|top|los|the|number)|(?<!\ba )\blas)\s+)(\d{1,2})(?![\d%]|[.,:]\d)", re.I)
_TRAZO = re.compile(r"[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+")


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def es_entero(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def lleva_puestos(datos) -> bool:
    """Si un `top.json` es de los de ahora. Uno de antes lleva `escenas` y sigue su camino de siempre."""
    return isinstance(datos, dict) and bool({"puestos", "momentos", "estructura", "criterio"} & set(datos))


def tratamiento_de(m: dict) -> str | None:
    """Qué se ve en un momento, o None si lleva ninguno o más de uno."""
    suyos = [t for t in TRATAMIENTOS if t in m]
    return suyos[0] if len(suyos) == 1 else None


def partes_de(m: dict) -> dict:
    """Los datos de un tratamiento, siempre como un objeto: la foto y el clip los llevan a su lado."""
    t = tratamiento_de(m)
    return {k: v for k, v in m.items() if k not in DE_MOMENTO} if t in ("foto", "clip") else m[t]


def numero(v: float) -> str:
    """Un valor como se lee: 1,234.5."""
    return f"{v:,.0f}" if v == int(v) else f"{v:,.3f}".rstrip("0")


def medida_de(datos: dict, p: dict) -> dict:
    """Con qué se mide un puesto: el criterio de todos o, por categorías, la suya."""
    return p.get("categoria") if datos.get("estructura") == "categorias" and isinstance(p.get("categoria"), dict) else datos.get("criterio") or {}


def valor_de(datos: dict, p: dict) -> str:
    """El valor de un puesto con su unidad, o nada en una selección. `muestra`: escrito de otra manera («1889»)."""
    if not es_numero(p.get("valor")):
        return ""
    if (datos.get("criterio") or {}).get("fecha") is True and not p.get("muestra"):
        return str(p["valor"])
    return p.get("muestra") or f"{numero(p['valor'])} {medida_de(datos, p).get('unidad') or ''}".strip()


def se_mide(datos: dict) -> bool:
    return isinstance(datos.get("criterio"), dict) and datos["criterio"].get("seleccion") is not True


def puestos_de(momentos: list[dict], estructura: str) -> list[list[int]]:
    """De qué puestos es cada momento: ninguno, uno, o los dos de un duelo."""
    fuera, va = [], []
    for m in momentos:
        t = tratamiento_de(m)
        if t == "puesto":
            va = [m["puesto"]] if es_entero(m["puesto"]) else []
        elif t in ("duelo", "gana"):
            va = m["duelo"] if t == "duelo" and isinstance(m["duelo"], list) else va
        elif t in DEL_TOP:
            fuera.append([])
            continue
        fuera.append([m["de"]] if t in DE_PUESTO and es_entero(m.get("de")) else [] if t in DE_PUESTO and estructura == "duelos" else list(va))
    return fuera


def tomas(momentos: list[dict]) -> list[str]:
    """El tamaño de cada plano: `llena` (una imagen a todo el cuadro), `tarjeta` (lo que arma el top) o `media` (una gráfica sobre el
    lugar)."""
    fuera: list[str] = []
    for m in momentos:
        t = tratamiento_de(m)
        llena = t in ("clip", "detalle", "antes_ahora", "duelo", "foto") or (t == "dibujo" and "capas" in m[t])
        fuera.append("llena" if llena else "media" if t in DE_PUESTO else "tarjeta")
    return fuera


def _planos(momentos: list[dict], ques: list[str]) -> list[str]:
    """Que el ojo cambie de tamaño: tres gráficas medianas seguidas son tres láminas."""
    van = tomas(momentos)
    return [f"{ques[k]}: es la tercera gráfica mediana seguida; mete antes una imagen a todo el cuadro (foto, clip, detalle, antes_ahora o un corte por `capas`)"
            for k in range(2, len(van)) if van[k - 2:k + 1] == ["media"] * 3 and van[max(0, k - 3):k] != ["media"] * 3]


# Con qué palabras se nombran las formas que cualquiera conoce, para ver si la frase habla de otra cosa.
CONOCIDAS = {"persona": "persona|person|people", "auto": "autos?|carros?|coches?|cars?", "bus": "autobus|autobuses|bus|buses", "casa": "casas?|houses?", "edificio": "edificios?|pisos|buildings?",
             "arbol": "arbol|arboles|trees?", "elefante": "elefantes?|elephants?", "ballena": "ballenas?|whales?", "avion": "avion|aviones|planes?", "cancha": "canchas?|campos? de futbol|football fields?"}


def _compara(que: str, d: dict) -> list[str]:
    """La frase de una escala dice lo mismo que se ve: si nombra algo conocido, está dibujado al lado; y lo chico se alcanza a ver."""
    fuera, estan = [], " ".join(f"{llano(str(c.get('nombre', '')))} {c.get('forma', '')}" for c in d["cosas"])
    for cual, raices in CONOCIDAS.items():
        dice = re.search(rf"\b(?:{raices})\b", llano(d["que"]))
        if dice and not re.search(rf"\b(?:{raices}|{cual})\b", estan):
            fuera.append(f"{que}: la frase dice «{dice.group(0)}» y no está entre las `cosas`: compara con lo que dices, o dilo de otra manera")
    chica, grande = (f(c["mide"] for c in d["cosas"]) for f in (min, max))
    razon = math.sqrt(chica / grande) if d.get("eje") == "area" else chica / grande
    if razon < SE_LEE and d.get("eje", "alto") != "alto":
        fuera.append(f"{que}: lo de {numero(chica)} casi no se ve junto a lo de {numero(grande)}, y por `{d['eje']}` la cámara no se acerca: usa algo más grande, o `eje` alto")
    return fuera


def nitidez(proyecto: Path, que: str, d: dict, formato: str) -> list[str]:
    """Si la foto da para la lupa: el detalle se saca del original, a toda su resolución."""
    foto = proyecto / str(d.get("foto", ""))
    try:
        from PIL import Image

        with Image.open(foto) as im:
            ancho, alto = im.size
    except (ImportError, OSError, ValueError):
        return []
    tiene = 2 * d["foco"][2] * ancho
    W, H = FORMATOS[formato]
    cubre = max(W, H * ancho / alto)
    if tiene >= LUPA * 0.7 and cubre <= ancho * 1.4:
        return []
    pide = math.ceil(max(LUPA * 0.7 / (2 * d["foco"][2]), cubre / 1.4) / 100) * 100
    return [f"{que}: la foto mide {ancho} px de ancho y el detalle se verá borroso en la lupa: busca una de {pide} px o más, o un `foco` más amplio"]


def huella(datos: dict) -> dict:
    """Cómo es un top, para no repetir el de al lado (`variedad.avisos`)."""
    return {"aspecto": datos["aspecto"], "orden": [datos["estructura"], *(tratamiento_de(m) for m in datos["momentos"])]}


def barajados(total: int) -> list[int]:
    """Los puestos sin orden, siempre los mismos: en orden, el primero se sabría desde el principio."""
    paso = next(q for q in (3, 2, 5, 7) if math.gcd(q, total) == 1)
    return [1 + (j * paso + 1) % total for j in range(total)]


def tiras_de(datos: dict) -> list[int]:
    """Los puestos que se asoman en el título, hasta cinco y siempre con el 1."""
    van = barajados(len(datos["puestos"]))
    return van if len(van) <= 5 else sorted([1, *[n for n in van if n != 1][:4]], key=van.index)


def fotos_de(datos: dict, m: dict) -> list[dict]:
    """Los `{"foto"}` y `{"clip"}` de un momento, en el orden en que los dibuja el director."""
    t, d = tratamiento_de(m), partes_de(m)
    if t in ("foto", "clip"):
        return [{k: d[k] for k in (t, "desde", "velocidad") if k in d}]
    if t == "detalle":
        return [{"foto": d.get("foto", "")}]
    if t == "antes_ahora":
        return [{"foto": (d.get(k) or {}).get("foto", "")} for k in ("antes", "ahora")]
    tabla = {p.get("puesto"): p for p in datos["puestos"]}
    suyos = [m["puesto"]] if t == "puesto" else m["duelo"] if t == "duelo" else [
        n for n in tiras_de(datos) if n != 1 or datos["estructura"] == "categorias"] if t == "titulo" else sorted(tabla) if (
        t == "cierre" and len(tabla) <= 6) else []
    return [{"foto": tabla[n]["foto"]} for n in suyos if tabla.get(n, {}).get("foto")]


# ---------------------------------------------------------------------------------------------------------------- la forma


def _texto(que: str, clave: str, v, tope: int, errores: list[str], falta: bool = True) -> None:
    if v is None:
        if falta:
            errores.append(f"{que}: falta `{clave}`")
    elif not isinstance(v, str) or not v.strip():
        errores.append(f"{que}: `{clave}` es un texto")
    elif len(v) > tope:
        errores.append(f"{que}: `{clave}` tiene {len(v)} caracteres y caben {tope}")


def _dibujada(que: str, d: dict, errores: list[str], falta: bool = True) -> None:
    """La `forma` de una cosa: una de `FORMAS`, o su `trazo` con su `caja`."""
    if "trazo" in d:
        if not (isinstance(d["trazo"], str) and _TRAZO.fullmatch(d["trazo"]) and len(d["trazo"]) <= 4000):
            errores.append(f"{que}: `trazo` es el `d` de un <path>, de hasta 4000 caracteres")
        caja = d.get("caja")
        if not (isinstance(caja, list) and len(caja) == 2 and all(es_numero(x) and x > 0 for x in caja)):
            errores.append(f"{que}: con `trazo` va su `caja`: [ancho, alto], y el dibujo la llena de borde a borde")
    elif "forma" in d or falta:
        if d.get("forma") not in FORMAS:
            errores.append(f"{que}: `forma` es {', '.join(FORMAS)}; o dibújala con `trazo` y `caja`")


def _material(que: str, d: dict, errores: list[str], de: tuple = (*MATERIALES, *TINTAS)) -> None:
    if "material" in d and d["material"] not in de:
        errores.append(f"{que}: `material` es {', '.join(de)}")


def _rango(que: str, clave: str, v, n: int, errores: list[str]) -> None:
    if not (isinstance(v, list) and len(v) == n and all(es_numero(x) and 0 <= x <= 1 for x in v)):
        errores.append(f"{que}: `{clave}` son {n} números de 0 a 1")


def _escala(que: str, d: dict, errores: list[str]) -> None:
    cosas = d.get("cosas")
    if d.get("eje", "alto") not in EJES:
        errores.append(f"{que}: `eje` es {', '.join(EJES)}")
    if not (isinstance(cosas, list) and 2 <= len(cosas) <= 3 and all(isinstance(c, dict) for c in cosas)):
        errores.append(f'{que}: `cosas` son 2 o 3: {{"nombre", "mide", "forma"}}, una de ellas conocida')
        return
    for n, c in enumerate(cosas):
        donde = f"{que}, cosa {n + 1}"
        _texto(donde, "nombre", c.get("nombre"), 20, errores)
        if not es_numero(c.get("mide")) or c["mide"] <= 0:
            errores.append(f"{donde}: `mide` es un número mayor que 0")
        _dibujada(donde, c, errores, falta=d.get("eje") != "area")
        _material(donde, c, errores)
        if sobran := set(c) - {"nombre", "mide", "forma", "trazo", "caja", "conocida", "material"}:
            errores.append(f"{donde}: no lleva {', '.join(sorted(sobran))}")
    if sum(c.get("conocida") is True for c in cosas) != 1:
        errores.append(f'{que}: una de las `cosas`, y solo una, lleva `"conocida": true`: la que cualquiera ha visto')
    medidas = [c["mide"] for c in cosas if es_numero(c.get("mide")) and c["mide"] > 0]
    lado = SE_VE ** 2 if d.get("eje") == "area" else SE_VE
    if len(medidas) == len(cosas) and min(medidas) / max(medidas) < lado:
        errores.append(f"{que}: a escala, lo de {numero(min(medidas))} no se ve al lado de lo de {numero(max(medidas))}: compara con algo más grande")


def _cifra(que: str, d: dict, errores: list[str]) -> None:
    suyas = [k for k in ("partes", "veces", "cuantas", "serie") if k in d]
    if len(suyas) != 1:
        errores.append(f"{que}: la cifra lleva su gráfica, una: `partes` [3, 10], `cuantas` 12, `veces` 12 (contra uno solo) o `serie` [[\"1990\", 124], …]")
        return
    v = d[suyas[0]]
    if suyas[0] == "partes" and not (isinstance(v, list) and len(v) == 2 and all(es_entero(x) for x in v) and 0 < v[0] <= v[1] <= 100):
        errores.append(f"{que}: `partes` son [cuántas, de cuántas], hasta 100")
    if suyas[0] == "veces" and not (es_numero(v) and 1 < v <= 100):
        errores.append(f"{que}: `veces` es un número de más de 1 y hasta 100")
    if suyas[0] == "cuantas" and not (es_entero(v) and 1 < v <= 100):
        errores.append(f"{que}: `cuantas` es un entero de 2 a 100")
    if suyas[0] == "serie":
        if not (isinstance(v, list) and 2 <= len(v) <= 6 and all(isinstance(p, list) and len(p) == 2 and isinstance(p[0], (str, int))
                                                                 and len(str(p[0])) <= 8 and es_numero(p[1]) and p[1] >= 0 for p in v)):
            errores.append(f'{que}: `serie` son de 2 a 6 escalones ["1990", 124], sin negativos')
        elif len({p[1] for p in v}) == 1:
            errores.append(f"{que}: la `serie` no sube ni baja: esta cifra no pide una gráfica")
    if "forma" in d and d["forma"] not in FORMAS:
        errores.append(f"{que}: `forma` es {', '.join(FORMAS)}")


def _escena(que: str, piezas: list[dict], errores: list[str]) -> None:
    """Las piezas de una cosa dibujada: qué es cada una, dónde va y qué hace."""
    for n, p in enumerate(piezas):
        donde = f"{que}, `escena` {n + 1}"
        if "fuerza" in p:
            v = p["fuerza"]
            if not (isinstance(v, list) and 2 <= len(v) <= 12 and all(isinstance(q, list) and len(q) == 2 and all(es_numero(x) and 0 <= x <= 1 for x in q) for q in v)):
                errores.append(f"{donde}: `fuerza` es por dónde va, de 2 a 12 puntos [x, y] de 0 a 1")
            _texto(donde, "nombre", p.get("nombre"), 24, errores)
            if sobran := set(p) - {"nombre", "fuerza"}:
                errores.append(f"{donde}: una `fuerza` no lleva {', '.join(sorted(sobran))}")
            continue
        haz = p.get("hace") == "haz"
        _texto(donde, "nombre", p.get("nombre"), 24, errores, falta=haz)
        _material(donde, p, errores)
        _rango(donde, "en", p.get("en"), 2 if haz else 3, errores)
        if not haz:
            _dibujada(donde, p, errores)
        if p.get("hace") not in (None, *HACEN):
            errores.append(f"{donde}: `hace` es {', '.join(HACEN)}")
        if p.get("hace") in ("haz", "va"):
            _rango(donde, "hacia", p.get("hacia"), 2, errores)
        if p.get("rotulo") not in (None, False):
            errores.append(f"{donde}: `rotulo` es false (su nombre no se escribe) o se quita")
        if sobran := set(p) - {"nombre", "forma", "trazo", "caja", "material", "en", "hace", "hacia", "rotulo"}:
            errores.append(f"{donde}: no lleva {', '.join(sorted(sobran))}")
    if sum(bool(p.get("nombre")) for p in piezas) < 2:
        errores.append(f"{que}: en una `escena`, dos piezas o más llevan el `nombre` con que las dice la voz")


def _dibujo(que: str, d: dict, errores: list[str]) -> None:
    suyas = [k for k in ("escena", "capas", "partes") if k in d]
    if len(suyas) != 1:
        errores.append(f"{que}: el dibujo es uno de `escena` (la cosa, con sus piezas donde van y lo que hacen), `capas` (un corte) o `partes` (lo que tiene por dentro)")
        return
    v = d[suyas[0]]
    de_que = {"escena": (2, 10), "capas": (2, 5), "partes": (2, 4)}[suyas[0]]
    if not (isinstance(v, list) and de_que[0] <= len(v) <= de_que[1] and all(isinstance(x, dict) for x in v)):
        errores.append(f"{que}: `{suyas[0]}` son de {de_que[0]} a {de_que[1]}, cada uno un objeto")
        return
    _material(que, d, errores)
    if suyas[0] == "escena":
        return _escena(que, v, errores)
    for n, x in enumerate(v):
        donde = f"{que}, `{suyas[0]}` {n + 1}"
        _material(donde, x, errores, tuple(ESTRATOS) if suyas[0] == "capas" else (*MATERIALES, *TINTAS))
        _texto(donde, "nombre", x.get("nombre"), 24, errores)
        if suyas[0] == "partes":
            _rango(donde, "punto", x.get("punto"), 2, errores)
        elif not es_numero(x.get("hasta")) or x["hasta"] <= (v[n - 1].get("hasta") if n and es_numero(v[n - 1].get("hasta")) else 0):
            errores.append(f"{donde}: `hasta` es dónde acaba esa capa, cada una más que la de antes")
    if suyas[0] == "capas" and "baja" in d and not (es_numero(d["baja"]) and es_numero(v[-1].get("hasta")) and 0 < d["baja"] <= v[-1]["hasta"]):
        errores.append(f"{que}: `baja` es hasta dónde llega la marca, dentro de las capas")
    if suyas[0] == "partes":
        trazos = d.get("trazos")
        if trazos is None:
            _dibujada(que, d, errores)
        elif not (isinstance(trazos, list) and 1 <= len(trazos) <= 20 and all(isinstance(t, str) and len(t) <= 2000 and _TRAZO.fullmatch(t) for t in trazos)):
            errores.append(f"{que}: `trazos` son de 1 a 20 `d` de <path>, en un cuadro de 100 por 100 o en su `caja`")
        elif "caja" in d and not (isinstance(d["caja"], list) and len(d["caja"]) == 2 and all(es_numero(x) and x > 0 for x in d["caja"])):
            errores.append(f"{que}: `caja` es [ancho, alto] de los `trazos`")


def _forma(proyecto: Path, que: str, t: str, m: dict, datos: dict, errores: list[str]) -> bool:
    """La forma de un momento. Devuelve si se puede seguir mirando."""
    antes, v = len(errores), m[t]
    if "respiro" in m and not (es_numero(m["respiro"]) and RESPIRO[0] <= m["respiro"] <= RESPIRO[1]):
        errores.append(f"{que}: `respiro` es el silencio de antes de decirlo, de {RESPIRO[0]} a {RESPIRO[1]} segundos")
    if t in SUELTOS:
        _texto(que, t, v, SUELTOS[t], errores)
    elif t in ("criterio", "tablero"):
        if v is not True:
            errores.append(f"{que}: `{t}` es true: lo que pone sale de arriba")
    elif t in ("puesto", "gana"):
        if not es_entero(v):
            errores.append(f"{que}: `{t}` es el número de un puesto")
    elif t == "duelo":
        if not (isinstance(v, list) and len(v) == 2 and all(es_entero(x) for x in v) and v[0] != v[1]):
            errores.append(f"{que}: `duelo` son los números de dos puestos: [4, 2]")
    if t in DEL_TOP:
        if sobran := set(m) - DE_MOMENTO - {t}:
            errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(sobran))}")
        return len(errores) == antes
    if t not in ("foto", "clip"):
        if not isinstance(v, dict):
            errores.append(f"{que}: `{t}` es un objeto")
            return False
        if sobran := set(m) - DE_MOMENTO - {t}:
            errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(sobran))}")
    d, regla = partes_de(m), LLEVA[t]
    if sobran := set(d) - set(regla["textos"]) - regla["otros"]:
        errores.append(f"{que}: `{t}` no lleva {', '.join(sorted(sobran))} (lleva {', '.join(sorted({*regla['textos'], *regla['otros']}))})")
    for k, tope in regla["textos"].items():
        _texto(que, k, d.get(k), tope, errores, falta=k in regla["pide"])
    if t == "escala":
        _escala(que, d, errores)
    elif t == "cifra":
        _cifra(que, d, errores)
    elif t == "dibujo":
        _dibujo(que, d, errores)
    elif t == "mapa" and not (es_numero(d.get("lon")) and es_numero(d.get("lat")) and abs(d["lon"]) <= 180 and abs(d["lat"]) <= 85):
        errores.append(f"{que}: el lugar lleva `lon` y `lat`, en grados")
    elif t == "antes_ahora":
        for k in ("antes", "ahora"):
            lado = d.get(k)
            if not isinstance(lado, dict) or not lado.get("foto"):
                errores.append(f'{que}: `{k}` es {{"foto", "rotulo"}}')
            else:
                _texto(f"{que}, `{k}`", "rotulo", lado.get("rotulo"), 24, errores)
    elif t == "detalle":
        foco = d.get("foco")
        if not (isinstance(foco, list) and len(foco) == 3 and all(es_numero(x) and 0 <= x <= 1 for x in foco) and 0.03 <= foco[2] <= 0.3):
            errores.append(f"{que}: `foco` es [x, y, radio] del detalle en la foto, de 0 a 1 (el radio, de 0.03 a 0.3 del ancho)")
    elif t == "foto" and "foco" in d:
        _rango(que, "foco", d["foco"], 2, errores)
    if d.get("ilustra") not in (None, True):
        errores.append(f"{que}: `ilustra` es true (la imagen no es de lo que se cuenta) o se quita")
    if len(errores) == antes:
        for item in fotos_de(datos, m):
            revisar_item(proyecto, que, item, errores)
    return len(errores) == antes


# ------------------------------------------------------------------------------------------------------ el ranking y su criterio


def _puestos(proyecto: Path, datos: dict, errores: list[str]) -> dict[int, dict]:
    lista, por_cat = datos.get("puestos"), datos.get("estructura") == "categorias"
    if not (isinstance(lista, list) and 3 <= len(lista) <= 10 and all(isinstance(p, dict) for p in lista)):
        errores.append('`puestos` es la tabla del ranking, de 3 a 10: {"puesto", "nombre", "valor", "hecho", "foto"}')
        return {}
    tabla = {p.get("puesto"): p for p in lista}
    if sorted((n for n in tabla if es_entero(n))) != list(range(1, len(lista) + 1)):
        errores.append(f"`puestos`: van numerados del 1 al {len(lista)}, cada uno una vez")
        return {}
    for n, p in tabla.items():
        que = f"puesto {n}"
        _texto(que, "nombre", p.get("nombre"), 28, errores)
        if isinstance(p.get("nombre"), str) and (larga := max(p["nombre"].split() or [""], key=len)) and len(larga) > 14:
            errores.append(f"{que}: «{larga}» tiene {len(larga)} letras y en el tablero no se lee: usa un nombre con palabras de hasta 14")
        if sobran := set(p) - {"puesto", "nombre", "valor", "muestra", "hecho", "foto", "forma", "trazo", "caja", "material", "categoria", "foco"}:
            errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(sobran))}")
        if "foto" in p:
            revisar_item(proyecto, que, {"foto": p["foto"]}, errores)
        if "foco" in p:
            if "foto" in p:
                _rango(que, "foco", p["foco"], 2, errores)
            else:
                errores.append(f"{que}: `foco` es de una `foto`; una silueta ya va centrada")
        _dibujada(que if "foto" in p else f"{que} (sin `foto`)", p, errores, falta="foto" not in p)
        _material(que, p, errores)
        if se_mide(datos) and not (es_numero(p.get("valor")) and p["valor"] >= 0):
            errores.append(f"{que}: falta `valor`, el número que lo pone ahí")
        elif not se_mide(datos) and "valor" in p:
            errores.append(f"{que}: una selección no lleva `valor`: si se mide, dilo en `criterio`")
        if "muestra" in p and not (isinstance(p["muestra"], str) and len(p["muestra"]) <= 16 and es_numero(p.get("valor"))
                                   and any(v == hechos.numeros(numero(p["valor"]))[0][1] for _, v, _ in hechos.numeros(p["muestra"]))):
            errores.append(f"{que}: `muestra` es el mismo `valor`, escrito de otra manera")
        if por_cat:
            cat = p.get("categoria")
            if not isinstance(cat, dict):
                errores.append(f'{que}: falta su `categoria`: {{"nombre", "mide", "unidad"}}')
            else:
                _texto(f"{que}, `categoria`", "nombre", cat.get("nombre"), 30, errores)
                if se_mide(datos):
                    _texto(f"{que}, `categoria`", "mide", cat.get("mide"), 40, errores)
                _texto(f"{que}, `categoria`", "unidad", cat.get("unidad"), 12, errores, falta=False)
        elif "categoria" in p:
            errores.append(f"{que}: `categoria` es de la estructura `categorias`")
    if len(errores) == 0 or all(isinstance(p.get("nombre"), str) for p in lista):
        if len({llano(str(p.get("nombre"))) for p in lista}) < len(lista):
            errores.append("`puestos`: dos llevan el mismo `nombre`")
    if por_cat and len({llano(str((p.get("categoria") or {}).get("nombre"))) for p in lista if isinstance(p.get("categoria"), dict)}) < len(lista):
        errores.append("`puestos`: dos llevan la misma categoría")
    return tabla


def _criterio(datos: dict, tabla: dict[int, dict], errores: list[str]) -> None:
    c, por_cat = datos.get("criterio"), datos.get("estructura") == "categorias"
    if not isinstance(c, dict):
        errores.append('falta `criterio`: {"mide", "unidad", "orden", "hecho"}, lo que se mide y su fuente; sin una medida, '
                       '{"seleccion": true, "texto"}')
        return
    if sobran := set(c) - {"mide", "unidad", "orden", "hecho", "texto", "seleccion", "empates", "fecha", "eje"}:
        errores.append(f"criterio: clave(s) que no van: {', '.join(sorted(sobran))}")
    _texto("criterio", "texto", c.get("texto"), 90, errores, falta=por_cat or not se_mide(datos))
    if c.get("seleccion") not in (None, True):
        errores.append("criterio: `seleccion` es true o se quita")
    if not se_mide(datos):
        if "mide" in c or "orden" in c:
            errores.append("criterio: o se mide (`mide`, `orden`, `hecho`) o es una selección, no las dos cosas")
        for k in ("titulo", "portada_titulo"):
            if isinstance(datos.get(k), str) and (m := SUPERLATIVO.search(llano(datos[k]))):
                errores.append(f"`{k}` dice «{m.group(0)}» y no hay una medida detrás: es una selección, dilo así")
        return
    if por_cat:
        return
    _texto("criterio", "mide", c.get("mide"), 40, errores)
    _texto("criterio", "unidad", c.get("unidad"), 12, errores, falta=False)
    if c.get("eje") not in (None, "largo", "alto"):
        errores.append('criterio: `eje` es "largo" o "alto" (sus siluetas a escala, en el criterio y en los duelos) o se quita')
    elif c.get("eje"):
        if malos := [n for n, p in tabla.items() if "forma" not in p and "trazo" not in p]:
            errores.append(f"criterio: con `eje`, cada puesto lleva su `forma` o su `trazo` con `caja` además de su `foto`; le falta al {malos[0]}")
    if c.get("fecha") not in (None, True) or c.get("empates") not in (None, True):
        errores.append("criterio: `fecha` y `empates` son true o se quitan")
    elif c.get("fecha"):
        if c.get("unidad"):
            errores.append("criterio: con `fecha`, los valores son años y no llevan `unidad`")
        if malos := [p["valor"] for p in tabla.values() if es_numero(p.get("valor")) and not (es_entero(p["valor"]) and p["valor"] <= 2200)]:
            errores.append(f"criterio: con `fecha`, `valor` es un año, no {malos[0]}")
    if c.get("orden") not in ("mayor", "menor"):
        errores.append('criterio: `orden` es "mayor" (el 1 es el que más mide) o "menor"')
    elif all(es_numero(p.get("valor")) for p in tabla.values()):
        signo = 1 if c["orden"] == "mayor" else -1
        for a in range(1, len(tabla)):
            x, y = tabla[a], tabla[a + 1]
            if x["valor"] == y["valor"] and (c.get("empates") is not True or datos.get("estructura") == "duelos"):
                errores.append(f"los puestos {a} y {a + 1} miden lo mismo ({valor_de(datos, x)}): no hay uno antes que otro"
                               + ("" if datos.get("estructura") == "duelos" else '; si la fuente los da empatados, `"empates": true` en `criterio`'))
            elif (x["valor"] - y["valor"]) * signo < 0:
                errores.append(f"el puesto {a} («{x.get('nombre')}», {valor_de(datos, x)}) va por delante del {a + 1} («{y.get('nombre')}», "
                               f"{valor_de(datos, y)}) y con ese criterio es al revés")


def _estructura(datos: dict, orden: list[str | None], tabla: dict[int, dict], errores: list[str]) -> None:
    """Que se cuente como dice: en qué orden salen los puestos y qué lleva cada estructura."""
    e, n, momentos = datos["estructura"], len(tabla), datos["momentos"]
    salen = [m["puesto"] for m, t in zip(momentos, orden) if t == "puesto"]
    donde = lambda t: [k for k, x in enumerate(orden) if x == t]
    if not donde("criterio"):
        errores.append("falta el momento `criterio`: antes del primer puesto se dice qué se mide y con qué fuente, o que es una selección")
    elif abren := [*donde("puesto"), *donde("duelo")]:
        if donde("criterio")[0] > min(abren):
            errores.append("el momento `criterio` va antes del primer puesto")
    for t, suya in (("pista", "oculto"), ("duelo", "duelos"), ("gana", "duelos")):
        if donde(t) and e != suya:
            errores.append(f"`{t}` es de la estructura `{suya}`, y esta es `{e}`")
    if e == "duelos":
        if salen:
            errores.append("en `duelos` los puestos salen con `duelo` y `gana`, no con `puesto`")
        return _duelos(momentos, orden, tabla, errores)
    if e == "categorias":
        if sorted(salen) != list(range(1, n + 1)):
            errores.append(f"cada una de las {n} categorías sale una vez, con su `puesto`; salen: {', '.join(map(str, salen)) or 'ninguna'}")
    elif salen != list(range(n, 0, -1)):
        errores.append(f"los puestos salen del {n} al 1, cada uno una vez; salen: {', '.join(map(str, salen)) or 'ninguno'}")
    if e == "eliminacion" and salen and not any(k < orden.index("puesto") for k in donde("tablero")):
        errores.append("en `eliminacion`, antes de que caiga el primero va un `tablero` con todos")
    if e == "oculto" and 1 in salen:
        abre = next(k for k, m in enumerate(momentos) if m.get("puesto") == 1)
        if sum(k < abre for k in donde("pista")) < 2:
            errores.append("en `oculto`, antes de descubrir el 1 van 2 `pista` o más")
        if orden.index("puesto") < (donde("pista") or [len(orden)])[0]:
            errores.append("en `oculto`, la primera `pista` abre el video: va antes del primer puesto")
        suya = tabla[1].get("foto")
        if suya and any(f.get("foto") == suya for m, t in zip(momentos[:abre], orden) if t for f in fotos_de(datos, m)):
            errores.append(f"la foto del 1 ({suya}) sale antes de descubrirlo")


def _duelos(momentos: list[dict], orden: list[str | None], tabla: dict[int, dict], errores: list[str]) -> None:
    sigue, abierto, vistos = None, None, set()
    for k, (m, t) in enumerate(zip(momentos, orden)):
        que = f"momento {k + 1}"
        if t == "duelo":
            par = m["duelo"]
            if abierto:
                errores.append(f"{que}: el duelo de antes no dijo quién `gana`")
            if any(x not in tabla for x in par):
                errores.append(f"{que}: el duelo es entre dos de los {len(tabla)} puestos")
            elif sigue and sigue not in par:
                errores.append(f"{que}: el que ganó sigue: este duelo lleva al {sigue}")
            elif set(par) & (vistos - {sigue}):
                errores.append(f"{que}: el que pierde no vuelve")
            abierto, vistos = par, vistos | set(par)
        elif t == "gana":
            if not abierto:
                errores.append(f"{que}: `gana` va detrás de su `duelo`")
            elif m["gana"] != min(abierto):
                errores.append(f"{que}: entre el {abierto[0]} y el {abierto[1]} gana el {min(abierto)}, que va por delante en `puestos`")
            sigue, abierto = m["gana"], None
        elif t in DE_PUESTO and (not abierto or m.get("de") not in abierto):
            errores.append(f"{que}: en `duelos` cada momento dice de cuál de los dos es, con `de`, y va antes de su `gana`")
    if abierto:
        errores.append("el último duelo no dice quién `gana`")
    if falta := sorted(set(tabla) - vistos):
        errores.append(f"no pelea nadie de: {', '.join(map(str, falta))}")
    elif sigue != 1:
        errores.append(f"el último duelo lo gana el 1, no el {sigue}")


# --------------------------------------------------------------------------------------------------------- los hechos en pantalla


def _en_pantalla(datos: dict, tabla: dict[int, dict], k: int, m: dict, t: str, que: str) -> dict:
    """Lo que un momento pone en letras, como lo comprueba `hechos.errores_de`."""
    c, d = datos["criterio"], partes_de(m)
    item = {"que": que, "palabra": m["palabra"], "vez": m.get("vez"), "hecho": m.get("hecho"), "textos": [], "pide": 0}
    ids = lambda ns: list(dict.fromkeys(i for n in ns for i in hechos._ids(tabla[n].get("hecho"))))
    if t in SUELTOS:
        return {**item, "textos": [m[t]], "pide": int(t == "pista")}
    if t == "criterio":
        return {**item, "textos": [c.get("texto"), c.get("mide"), c.get("unidad")], "hecho": c.get("hecho"),
                "pide": int(se_mide(datos) and datos["estructura"] != "categorias")}
    if t == "tablero":
        return {**item, "hecho": ids(tabla), "textos": [p["nombre"] for p in tabla.values()]}
    if t in ("puesto", "gana", "duelo"):
        # El resultado enseña los dos valores del duelo que cierra.
        ns = [m["puesto"]] if t == "puesto" else m["duelo"] if t == "duelo" else next(
            (x["duelo"] for x in reversed(datos["momentos"][:k]) if "duelo" in x), [m["gana"]])
        ps = [tabla[n] for n in ns if n in tabla]
        return {**item, "hecho": ids([p["puesto"] for p in ps]), "pide": 1,
                "textos": [x for p in ps for x in (p["nombre"], valor_de(datos, p) if t != "duelo" else "", (p.get("categoria") or {}).get("nombre"))],
                "nombres": {f"«{p['nombre']}»": p["nombre"] for p in ps}}
    textos = [d.get(x) for x in LLEVA[t]["textos"]]
    if t == "escala":
        textos += [x for y in d["cosas"] for x in (y["nombre"], f"{numero(y['mide'])} {d.get('unidad') or ''}".strip())]
    if t == "cifra":
        textos += [numero(x) for x in (d["partes"] if "partes" in d else [d[x] for x in ("veces", "cuantas") if x in d])]
        item["serie"] = d.get("serie")
    if t == "antes_ahora":
        textos += [d[x]["rotulo"] for x in ("antes", "ahora")]
    if t == "dibujo":
        for x in d.get("escena") or d.get("capas") or d["partes"]:
            textos += [x.get("nombre"), numero(x["hasta"]) if "hasta" in x else None]
        textos.append(numero(d["baja"]) if "baja" in d else None)
    # Lo que se muestra de un puesto dice algo de él: sale de un hecho, también sin números.
    return {**item, "textos": textos, "pide": 0 if d.get("ilustra") else 1}


def sin_puestos(texto: str, total: int) -> str:
    """Lo mismo con el número de cada puesto en letras: «el número 4», «top 5» y «los 5» los dice la tabla, no un hecho. «A las 5»
    es una hora y se queda."""
    return _PUESTO.sub(lambda m: f"{m.group(1)}{LETRAS[int(m.group(2))]}" if 1 <= int(m.group(2)) <= total else m.group(0), texto)


def _hechos(proyecto: Path, datos: dict, tabla: dict[int, dict], orden: list[str], ques: list[str], guion: str, r: dict, errores: list[str]) -> None:
    guion = sin_puestos(guion, len(tabla))
    pantalla = [_en_pantalla(datos, tabla, k, m, t, ques[k]) for k, (m, t) in enumerate(zip(datos["momentos"], orden))]
    momentos = list(pantalla)
    for x in momentos:
        x["palabra"] = sin_puestos(x["palabra"], len(tabla))
    # Lo que gana es lo que sostiene el video: dos fuentes distintas.
    pantalla += [{"que": f"puesto {n}", "textos": [], "hecho": p.get("hecho"), "pide": 2} for n, p in tabla.items()
                 if se_mide(datos) and (n == 1 or datos["estructura"] == "categorias")]
    # «5 torres…»: cuántos son lo dice la tabla.
    cuantos = re.compile(rf"(?<![\d.,]){len(tabla)}(?![\d.,]*\d)")
    todos = [i for n in tabla for i in hechos._ids(tabla[n].get("hecho"))] + hechos._ids(datos["criterio"].get("hecho"))
    for k in ("titulo", "portada_titulo"):
        pantalla.append({"que": f"`{k}`", "textos": [cuantos.sub("", datos[k])], "hecho": todos})
    for x, t in zip(momentos, orden):
        if t in ("titulo", "cierre"):
            x["textos"] = [cuantos.sub("", x["textos"][0])]
    leido = hechos.revisar(proyecto, guion, pantalla, exige=True)
    errores += leido.errores
    r["hechos"], r["imagenes"] = leido.hechos, leido.imagenes
    if leido.hechos:
        for que, rutas in [*((ques[k], [f.get("foto", f.get("clip")) for f in fotos_de(datos, m)]) for k, m in enumerate(datos["momentos"])
                             if orden[k] not in ("puesto", "duelo", "titulo", "cierre")), *((f"puesto {n}", [p["foto"]]) for n, p in tabla.items() if p.get("foto"))]:
            errores += hechos.sin_dueno(que, rutas, leido.imagenes)


# --------------------------------------------------------------------------------------------------------------------- el tiempo


def _ritmo(ques: list[str], duran: list[float], regla: dict, de: str) -> list[str]:
    fuera = []
    for que, s in zip(ques, duran):
        if s > regla["tope"]:
            fuera.append(f"{que}: {s:.1f} s {de} con lo mismo en pantalla: pon otro momento en medio (tope {regla['tope']:g} s)")
        elif s < regla["minimo"]:
            fuera.append(f"{que}: {s:.1f} s {de}, no da tiempo a verlo: quítalo o dale más texto")
    return fuera


def duran_los_puestos(datos: dict, duran: list[float]) -> dict[int, float]:
    """Cuánto se cuenta cada puesto, en segundos: lo de un duelo es de los dos."""
    fuera: dict[int, float] = {}
    for suyos, s in zip(puestos_de(datos["momentos"], datos["estructura"]), duran):
        for n in suyos:
            fuera[n] = fuera.get(n, 0) + s / len(suyos)
    return fuera


def _reparto(datos: dict, duran: list[float], de: str) -> list[str]:
    """Que cada puesto dure lo que merece, y el primero no sea el que menos. Se avisa: quien lo pide parejo, lo quiere así."""
    d = duran_los_puestos(datos, duran)
    if len(d) < len(datos["puestos"]):
        return []
    fuera = []
    if max(d.values()) < min(d.values()) * DESIGUAL:
        fuera.append(f"todos los puestos duran lo mismo ({min(d.values()):.0f} a {max(d.values()):.0f} s {de}): dale más al que más tiene que contar")
    if datos["estructura"] != "categorias" and d[1] <= min(d.values()):
        fuera.append(f"el puesto 1 es el que menos dura ({d[1]:.0f} s {de}): es al que se quiere llegar")
    return fuera


def entradas_de(momentos_t: list[dict], datos: dict) -> list[tuple[float, str]]:
    """Los capítulos de la larga: uno por puesto o, en `duelos`, uno por duelo, con el segundo en que entran."""
    tabla = {p["puesto"]: p for p in datos["puestos"]}
    fuera = []
    for m in momentos_t:
        t = tratamiento_de(m)
        if t == "duelo":
            fuera.append((m["t0"], fijos(datos)["duelo"].format(*(tabla[n]["nombre"] for n in m["duelo"]))))
        elif t == "puesto":
            p = tabla[m["puesto"]]
            tapado = datos["estructura"] == "oculto" and p["puesto"] == 1
            fuera.append((m["t0"], f"{p['categoria']['nombre']}: {p['nombre']}" if datos["estructura"] == "categorias"
                          else fijos(datos)["numero"].format(1) if tapado else f"{fijos(datos)['numero'].format(p['puesto'])}: {p['nombre']}"))
    return fuera


# -------------------------------------------------------------------------------------------------------------------------- todo


def leer(proyecto: Path) -> tuple[dict, list[str]]:
    archivo = proyecto / "top.json"
    if not archivo.exists():
        return {}, ["falta top.json en la raíz del proyecto"]
    try:
        datos = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except json.JSONDecodeError as e:
        return {}, [f"top.json no es JSON: {e}"]
    return (datos, []) if isinstance(datos, dict) else ({}, ["top.json es un objeto con `criterio`, `puestos` y `momentos`"])


def _arriba(datos: dict, formato: str, version: str, errores: list[str]) -> None:
    """Las claves sueltas de `top.json`."""
    if sobran := set(datos) - CLAVES:
        errores.append(f"clave(s) que no van: {', '.join(sorted(sobran))}")
    if formato not in FORMATOS:
        errores.append(f'`formato` «{formato}»: va "vertical" u "horizontal"')
    if datos.get("version") not in (None, *VERSIONES):
        errores.append('`version` es "corta" o "larga"')
    if datos.get("idioma") not in (None, *FIJOS):
        errores.append(f"`idioma` es {' o '.join(FIJOS)}: en él van las palabras que pone el estilo («Fuente», «Queda»)")
    if datos.get("dura") is not None and not (es_numero(datos["dura"]) and 20 <= datos["dura"] <= 1800):
        errores.append("`dura` son los segundos que pidió el usuario, de 20 a 1800")
    corrige = datos.get("corrige", {})
    if not isinstance(corrige, dict) or not all(isinstance(v, str) and k.strip() and v.strip() for k, v in corrige.items()):
        errores.append('`corrige` es {"lo que se oyó": "como se escribe"}')
    if malos := mal_escrito(datos):
        errores += malos
    elif datos.get("monetizar") and version == "larga":
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    if datos.get("estructura") not in ESTRUCTURAS:
        errores.append("`estructura` es " + "; ".join(f"{k} ({v})" for k, v in ESTRUCTURAS.items()))
    _texto("top.json", "titulo", datos.get("titulo"), 100, errores)
    _texto("top.json", "portada_titulo", datos.get("portada_titulo"), 40, errores)
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    errores += variedad.aspecto_mal(datos.get("aspecto"), aspecto.CLAVES, "este top")


def revisar(proyecto: Path, formato: str | None = None) -> tuple[dict, list[str]]:
    """Todo lo que falla, de una vez, y lo leído: `{"formato", "version", "datos", "hechos", "imagenes", "palabras", "avisos"}`."""
    proyecto = Path(proyecto)
    datos, errores = leer(proyecto)
    if errores:
        return {}, errores
    for f in ("guion.md", hechos.ARCHIVO):
        if not (proyecto / f).exists():
            errores.append(f"falta {f}")
        elif malo := roto((proyecto / f).read_text(encoding="utf-8-sig", errors="replace")):
            errores.append(f"{f} tiene la codificación rota («{malo}»): UTF-8 leído como latin-1; reescríbelo en UTF-8")
    if errores:
        return {}, errores
    errores += errores_mojibake(datos)
    formato = formato or datos.get("formato", "vertical")
    version = version_de(datos, formato)
    regla = VERSIONES[version]
    _arriba(datos, formato, version, errores)
    tabla = _puestos(proyecto, datos, errores)
    _criterio(datos, tabla, errores)
    guion = texto_guion(proyecto)
    dichas = palabras_de(guion)
    r = {"formato": formato, "version": version, "datos": datos, "palabras": len(dichas), "avisos": [], "hechos": {}, "imagenes": {}}
    errores += guion_mal(len(dichas), rango(datos, version), f"el top {'corto' if version == 'corta' else 'largo'}")

    momentos = datos.get("momentos")
    if not isinstance(momentos, list) or not momentos or not all(isinstance(m, dict) for m in momentos):
        errores.append("`momentos` es la lista de lo que se ve, cada uno con su `palabra`")
        return r, errores
    ques = [f"momento {k + 1} («{m.get('palabra', '')}»)" for k, m in enumerate(momentos)]
    orden = [tratamiento_de(m) for m in momentos]
    bien = bool(tabla) and datos.get("estructura") in ESTRUCTURAS and isinstance(datos.get("criterio"), dict)
    for que, t, m in zip(ques, orden, momentos):
        if not t:
            errores.append(f"{que}: lleva uno de {', '.join(TRATAMIENTOS)}, y uno solo")
            bien = False
        elif bien and not _forma(proyecto, que, t, m, datos, errores):
            bien = False
        elif bien and t == "escala":
            r["avisos"] += _compara(que, m[t])
        elif bien and t == "detalle":
            r["avisos"] += nitidez(proyecto, que, m[t], formato)
    indices, malos = anclar(momentos, dichas, "el guion")
    errores += malos
    errores += variedad.seguidos(orden, ques).values()
    errores += variedad.pocos([t for t in orden if t in DE_PUESTO], regla["tratamientos"], f"un top {'corto' if version == 'corta' else 'largo'}")
    if not bien:
        return r, errores
    _estructura(datos, orden, tabla, errores)
    errores += _cada_puesto(datos, orden, tabla)
    r["avisos"] += _planos(momentos, ques)
    if not malos:
        entran = [0, *indices[1:]]
        errores += _se_dice(datos, orden, tabla, guion, entran, dichas)
        inicios = [*entran, len(dichas)]
        duran = [(b - a) / VOZ for a, b in zip(inicios, inicios[1:])]
        errores += _ritmo(ques, duran, regla, "(estimados)")
        r["avisos"] += _reparto(datos, duran, "estimados")
        if version == "larga":
            abren = [a / VOZ for a, t in zip(entran, orden) if t in ("puesto", "duelo")]
            errores += capitulos_mal(abren, len(dichas) / VOZ, cada=CAPITULO)
    if not errores or all(isinstance(datos.get(k), str) for k in ("titulo", "portada_titulo")):
        _hechos(proyecto, datos, tabla, orden, ques, guion, r, errores)
    if not se_mide(datos):
        for donde, texto in (("`titulo`", datos.get("titulo")), ("`portada_titulo`", datos.get("portada_titulo")), ("el guion", guion)):
            vistos = {m.group(0) for p in ((SUPERLATIVO,) if donde == "el guion" else (SUPERLATIVO, PARECE)) for m in p.finditer(llano(str(texto or "")))}
            if vistos:
                r["avisos"].append(f"{donde} dice {', '.join(f'«{v}»' for v in sorted(vistos)[:4])} y esto es una selección, sin una medida: "
                                   "si promete que es el que más, dilo de otra manera")
    if not errores:
        r["avisos"] += variedad.avisos(proyecto, "top.json", huella, aspecto.CLAVES)
    return r, errores


def _cada_puesto(datos: dict, orden: list[str], tabla: dict[int, dict]) -> list[str]:
    """Cada puesto es una historia pequeña: una gráfica propia o más, y no la misma receta que el de antes."""
    suyos: dict[int, list[str]] = {}
    for ns, t in zip(puestos_de(datos["momentos"], datos["estructura"]), orden):
        for n in ns if t in DE_PUESTO else []:
            suyos.setdefault(n, []).append(t)
    fuera = [f"puesto {n} («{p['nombre']}»): no lleva ninguna gráfica propia ({', '.join(PROPIOS)}): una foto sola no lo cuenta"
             for n, p in sorted(tabla.items(), reverse=True) if not set(suyos.get(n, [])) & set(PROPIOS)]
    salen = list(suyos)
    return fuera + [f"los puestos {a} y {b} se cuentan igual ({', '.join(suyos[a])}): cambia uno" for a, b in zip(salen, salen[1:]) if suyos[a] == suyos[b]]


def _se_dice(datos: dict, orden: list[str], tabla: dict[int, dict], guion: str, entran: list[int], dichas: list[str]) -> list[str]:
    """Lo que tiene que decir la voz: el criterio, y nunca el nombre de lo que está tapado."""
    fuera, momentos = [], datos["momentos"]
    if "criterio" in orden:
        dicho = hechos.dichos(guion, entran)[orden.index("criterio")]
        palabras = set(palabras_de(dicho))
        if not se_mide(datos):
            if not palabras & ELEGIDO:
                fuera.append(f"el momento `criterio` no dice que es una selección («elegimos…», «nuestra selección…»): dice «{dicho[:80]}»")
        elif datos["estructura"] == "categorias":
            if not any(p.startswith("categor") for p in palabras):
                fuera.append(f"el momento `criterio` no dice que va por categorías: dice «{dicho[:80]}»")
        elif isinstance(datos["criterio"].get("mide"), str) and not hechos.contiene(dicho, datos["criterio"]["mide"]):
            fuera.append(f"el momento `criterio` no dice qué se mide («{datos['criterio']['mide']}»): dice «{dicho[:80]}»")
    if datos["estructura"] == "oculto" and any(m.get("puesto") == 1 for m in momentos):
        abre, nombre = next(k for k, m in enumerate(momentos) if m.get("puesto") == 1), tabla[1]["nombre"]
        if busca(dichas[:entran[abre]], nombre) >= 0:
            fuera.append(f"el guion nombra «{nombre}» antes de descubrirlo")
        antes = json.dumps([datos["titulo"], datos["portada_titulo"], datos["criterio"], momentos[:abre]], ensure_ascii=False)
        if hechos.contiene(antes, nombre):
            fuera.append(f"«{nombre}» se lee en pantalla antes de descubrirlo (en el título, la portada o un momento)")
    return fuera


def con_la_voz(leido: dict, momentos_t: list[dict], total: float) -> tuple[list[str], list[str]]:
    """Lo mismo con la voz de verdad (`t0`, `t1`), antes de renderizar: lo que está mal y lo que solo se avisa."""
    datos, version = leido["datos"], leido["version"]
    ques = [f"momento {k + 1} («{m['palabra']}»)" for k, m in enumerate(momentos_t)]
    duran = [m["t1"] - m["t0"] for m in momentos_t]
    avisos = _reparto(datos, duran, "de voz")
    fuera = _ritmo(ques, duran, VERSIONES[version], "de voz") + voz_mal(total, rango(datos, version), "el top")
    if version == "larga":
        van = tomas(momentos_t)
        llena = sum(d for d, t in zip(duran, van) if t == "llena")
        if llena < sum(duran) * LLENA:
            avisos.append(f"la imagen llena el cuadro {llena:.0f} de {sum(duran):.0f} s: en una larga, por lo menos un tercio; cambia gráficas por fotos, clips, "
                          "`detalle`, `antes_ahora` o un corte por `capas`")
        if len(momentos_t) > 12 and not any(m.get("respiro") for m in momentos_t):
            avisos.append('una larga necesita aire: pon `"respiro": 1.4` en el momento que dice quién gana')
        fuera += capitulos_mal([t for t, _ in entradas_de(momentos_t, datos)], total, "de voz", CAPITULO)
    return fuera, avisos
