"""gigante.py — el aspecto `gigante`: algo enorme (un puente, un ascensor, un edificio) explicado de cerca, con gente. Aquí no hay
`objeto.json`: cada gigante ya está hecho (`plantilla/src/gigante/`) y `momentos.json` dice qué se cuenta en cada palabra.

    revisar(raiz, formato)  →  (lo leído, los errores por archivo), como el de montaje.py
    componer(leido, escenas, subs, total)  →  Hecho(edicion, golpes, fallos), como el de director.py

`gigantes.json` tiene las formas de contar, las vistas de cada gigante, lo que dura cada una, lo que suena y cuáles exageran lo que
se mueve. `zonas.json`, dónde quedan las caras y las cifras de cada vista (`scripts/zonas.mjs`). GIGANTE.md dice cómo se escribe.
"""
import json
import re
import sys
import wave
from array import array
from collections import Counter
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import capitulos  # noqa: E402
import datos as D  # noqa: E402
import declaracion as d  # noqa: E402
import director  # noqa: E402
import hechos as H  # noqa: E402
import letras  # noqa: E402
import montaje  # noqa: E402
import variedad  # noqa: E402
from comp import FPS, esc  # noqa: E402
from guion import abre_con_pregunta, donde_entra, largo_mal, leer_partes, palabras, parejo  # noqa: E402
from medidas import mide  # noqa: E402
from momentos import anclar, errores_mojibake, leer, palabras_de, titulo_portada  # noqa: E402
from numeros import iguales, numeros_de  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_vistas  # noqa: E402

ASPECTO = montaje.GIGANTE
CATALOGO = json.loads((AQUI / "gigantes.json").read_text(encoding="utf-8"))
ZONAS = json.loads((AQUI / "zonas.json").read_text(encoding="utf-8"))
FORMAS = CATALOGO["formas"]
GIGANTES = CATALOGO["gigantes"]
DURA = (40, 90)
# Lo más que se queda un encuadre, lo menos, y cuántas veces se usa una vista en un video.
QUIETO, MINIMO, VECES = 3.0, 1.0, 3
# Lo que una vista se queda de más, en segundos, para no cortar a media palabra.
AGUANTA = 0.3
# Lo que se queda a la vista un estado que entra con su palabra («con frío»), al menos; y hasta cuándo se busca el que se quedó fuera.
SE_VE, CERCA = 1.0, 2.5
# Lo que el video sigue tras la última palabra.
RESPIRO = 1.8
DISTINTAS = 6
# Lo que dice algo del mundo lleva su hecho; un gancho, una comparación o una pregunta, no.
PIDEN_HECHO = ("regla", "carga", "corte", "falla", "detalle")
CLAVES = {"palabra", "vez", "forma", "vista", "letrero", "nota", "hecho", "hora", "clima", "acerca", "pasos"}
DE_PASO = {"palabra", "vez", "vista", "letrero", "nota", "hora", "clima", "acerca"}
# Cuánto se cierra el lente la segunda y la tercera vez que se usa una vista; además la mira desde otro lado (`otra`, en `plan.ts`).
OTRA_VEZ = (1.0, 1.14, 1.26)
RANGO = {"hora": (0, 3), "clima": (0, 1), "acerca": (1, 1.35)}
# Un letrero no avisa: lo que hace falta aclarar va en FUENTES.md, para la descripción.
AVISO = re.compile(r"\b(?:ilustrativ|recreacion|recreation|dramatiz|exagera|simulacion|simulation|illustrat|inteligencia artificial|ia\b|ai\b|no es a escala|not.to.scale)")
LETRA = "archivo"
NEGRITA = "Archivo Black"


class Mesa:
    """Dónde va cada cosa, en píxeles: los letreros cuelgan de arriba y lo que se dice va abajo."""

    def __init__(self, vertical: bool):
        self.v = v = vertical
        self.ancho, self.alto = (1080, 1920) if v else (1920, 1080)
        # el centro, el ancho, de dónde a dónde pueden bajar y la letra más grande
        self.centro, self.cabe, self.arriba, self.abajo = (540, 880, 210, 880) if v else (430, 680, 96, 700)
        self.grande, self.chica, self.sola = (148, 100, 164) if v else (124, 84, 138)
        self.menor = 76 if v else 60
        self.nota = 36 if v else 32
        self.dicho = (62, 860, 1432) if v else (54, 1240, 936)
        # lo que queda entre una barbilla, o una cifra, y la caja de lo que se dice
        self.aire = 26 if v else 15


MESAS = {"vertical": Mesa(True), "horizontal": Mesa(False)}
SEPARA, ALTO = 20, 1.24


# ---- Los letreros.

def lineas(v) -> list[str] | None:
    xs = [v] if isinstance(v, str) else v
    if not isinstance(xs, list) or not 1 <= len(xs) <= 3 or not all(isinstance(x, str) and x.strip() for x in xs):
        return None
    return [" ".join(x.split()).upper() for x in xs]


def ancho_de(texto: str, tam: float) -> float:
    return mide(texto, tam, LETRA, -0.015) + 2 * (0.34 * tam + 22)


# Las palabras que van con la que sigue: no cierran un renglón.
CUELGAN = set("a al con de del el en la las lo los no o para por que se si su sus un una y e the an and of to in on is it or if your".split())


def partidos(texto: str, hasta: int = 3) -> list[list[str]]:
    """Todas las maneras de poner un texto en hasta `hasta` renglones."""
    ws = texto.split()
    fuera = [[texto]]
    for a in range(1, len(ws)):
        fuera.append([" ".join(ws[:a]), " ".join(ws[a:])])
        fuera += [[" ".join(ws[:a]), " ".join(ws[a:b]), " ".join(ws[b:])] for b in range(a + 1, len(ws)) if hasta > 2]
    # Una placa para una «y» suelta se ve rota.
    return [p for p in fuera if len(p) == 1 or min(len(r) for r in p) > 2]


def se_lee(partido: list[str], tam: float) -> float:
    """Lo bien que se lee un letrero partido así: su letra más chica, y menos si un renglón acaba en «y» o en «de»."""
    return tam * 0.75 ** sum(r.split()[-1].lower() in CUELGAN for r in partido[:-1])


def colgar(renglones: list[str], nota: str | None, mesa: Mesa, piso: float) -> tuple[list[dict], float] | None:
    """Las placas de un letrero, cada una con su letra, su tono y su alto, y dónde acaban; nada si no caben encima de `piso`.
    Si es un solo renglón y va mejor en dos, se parte."""
    if len(renglones) == 1:
        van = [x for r in partidos(renglones[0], 2) if (x := _placas_de(r, nota, mesa, piso))]
        return max(van, key=lambda x: (se_lee([p["t"] for p in x[0]], min(p["tam"] for p in x[0])), -len(x[0])), default=None)
    return _placas_de(renglones, nota, mesa, piso)


def _placas_de(renglones: list[str], nota: str | None, mesa: Mesa, piso: float) -> tuple[list[dict], float] | None:
    n = len(renglones)
    tams = []
    for k, x in enumerate(renglones):
        tope = mesa.sola if n == 1 else mesa.grande if k == n - 1 or re.search(r"\d", x) else mesa.chica
        t = tope
        while ancho_de(x, t) > mesa.cabe and t > tope * 0.4:
            t -= 2
        tams.append((t, tope))
    extra = SEPARA * (n - 1) + (mesa.nota * 1.1 + 20 + SEPARA if nota else 0)
    k = min(1.0, (min(piso, mesa.abajo) - mesa.arriba - extra) / sum(t * ALTO for t, _ in tams))
    if any(ancho_de(x, t) > mesa.cabe or t * k < mesa.menor for x, (t, _) in zip(renglones, tams)):
        return None
    fuera, y = [], float(mesa.arriba)
    for i, (x, (t, tope)) in enumerate(zip(renglones, tams)):
        t = int(t * k)
        fuera.append({"t": x, "tam": t, "tope": tope, "tono": _tono(x, i == n - 1), "y": round(y), "salto": round(t * ALTO + SEPARA)})
        y += t * ALTO + SEPARA
    return fuera, y


def _tono(texto: str, ultima: bool) -> str:
    """Una cifra va en ámbar; lo último que se lee, en rojo."""
    return "ambar" if re.search(r"\d", texto) else "fuerte" if ultima else ""


def techo(cual: str, vista: str, formato: str, acerca: float, mesa: Mesa, otra: int = 0) -> float:
    """Hasta dónde puede bajar un letrero sin tapar una cara ni una cifra, con el lente así de cerrado."""
    z = ZONAS[formato][cual][vista][otra]["techo"]
    return mesa.alto if z >= 1 else (0.5 + (z - 0.5) * (acerca if z < 0.5 else 1)) * mesa.alto - 16


def piso(cual: str, vista: str, formato: str, acerca: float, mesa: Mesa, otra: int = 0) -> float:
    """Hasta dónde bajan las caras y las cifras de una vista que ya salió `otra` veces."""
    z = ZONAS[formato][cual][vista][otra]["piso"]
    return (0.5 + (z - 0.5) * (acerca if z > 0.5 else 1)) * mesa.alto


def de_medida(valor: float, idioma: str) -> str:
    """Lo que mide, como se lee en su regla."""
    n = f"{valor:g}" if valor >= 1 else f"{valor * 100:g}"
    en = idioma == "en"
    return f"{n if en else n.replace('.', ',')} {('METERS' if en else 'METROS') if valor >= 1 else ('CENTIMETERS' if en else 'CENTÍMETROS')}"


# ---- Qué se ve en cada palabra.

def _como(cual: str, v: str) -> str:
    return GIGANTES[cual]["vistas"][v].get("como", v)


def _opciones(cual: str, forma: str, vista: str | None) -> list[str]:
    """Las vistas de una forma, desde la que se pide. Una película de entonces solo sale si se pide, y sigue con las suyas."""
    vistas, hay = GIGANTES[cual]["vistas"], GIGANTES[cual]["formas"][forma]
    vieja = bool(vista and vistas[vista].get("pelicula"))
    hay = [v for v in hay if bool(vistas[v].get("pelicula")) == vieja]
    if vista in hay:
        k = hay.index(vista)
        return [*hay[k:], *hay[:k]]
    return [vista, *hay] if vista else hay


def estados(cual: str, v: str, subs: list, a: float, b: float) -> dict[str, float]:
    """Cuándo entra, entre `a` y `b`, cada estado de una vista que cambia con lo que se dice: al empezar la palabra que lo nombra."""
    fuera = {}
    for id_, x in GIGANTES[cual]["vistas"][v].get("estados", {}).items():
        if (t := next((t for t, _, w in subs if a - 0.02 <= t < b - 0.02 and set(palabras_de(w)) & set(x["dice"])), None)) is not None:
            fuera[id_] = t
    return dict(sorted(fuera.items(), key=lambda q: q[1]))


def mal_dichos(cual: str, tomas: list[dict], subs: list) -> list[str]:
    """Lo que se nombra se ve: ningún estado se corta antes de que dé tiempo a mirarlo, ni se dice ya con otra vista delante."""
    fuera = []
    for t in tomas:
        suyos = estados(cual, t["vista"], subs, t["t0"], t["t1"])
        nombre = GIGANTES[cual]["vistas"][t["vista"]]["nombre"]["es"]
        for id_, en in suyos.items():
            sigue = min([x for x in suyos.values() if x > en], default=t["t1"])
            if sigue - en < SE_VE - 0.02:
                fuera.append(f"{t['q']}: «{id_}» se ve {sigue - en:.1f} s en «{nombre}» (pide {SE_VE:g}): alarga lo que se dice ahí o quita el paso que corta")
        tarde = estados(cual, t["vista"], subs, t["t1"], t["t1"] + CERCA) if suyos else {}
        fuera += [f"{t['q']}: «{id_}» se dice cuando ya no se ve «{nombre}», que cambia con esa palabra: quita el paso que corta la frase" for id_ in tarde if id_ not in suyos]
    return fuera


def tomar(leido: dict, escenas: list[dict], subs: list, con_voz: bool = False) -> tuple[list[dict], list[str]]:
    """Las tomas del video, cada una de hasta tres segundos: las vistas de la forma de cada momento, cortadas donde empieza una palabra.
    Si no alcanzan, siguen las del gigante entero. `con_voz`: los tiempos ya son los de verdad, y una vista aguanta un poco más
    antes que poner otra que no toca."""
    cual, formato = leido["gigante"], leido["formato"]
    vistas, mesa = GIGANTES[cual]["vistas"], MESAS[formato]
    empiezan = [a for a, _, _ in subs]
    usadas: Counter = Counter()
    fuera: list[dict] = []
    malos: list[str] = []
    pedidas = [leido["momentos"][p["momento"]]["g"][p["paso"]].get("vista") for p in leido["planos"]]
    enteras = [v for f in ("entero", "pregunta", "gancho") for v in GIGANTES[cual]["formas"][f] if not vistas[v].get("pelicula")]
    veces = VECES + (1 if con_voz else 0)
    distinta = lambda v, otra: not otra or _como(cual, v) != _como(cual, otra)

    def otra(v: str) -> int:
        """Desde qué lado se mira: el menos visto, contando las que son el mismo encuadre con otra gente, y nunca el de la última vez."""
        suyos = [t["otra"] for t in fuera if _como(cual, t["vista"]) == _como(cual, v)]
        ultimo = next((t["otra"] for t in reversed(fuera) if t["vista"] == v), None)
        return min(range(len(OTRA_VEZ)), key=lambda k: (k == ultimo, suyos.count(k), k))

    def aguanta(v: str, e: dict) -> float:
        """Lo que se alarga una vista que cambia con lo que se dice: cada cambio es algo nuevo que mirar, y los tres segundos cuentan
        desde el último."""
        cambia = [e["t0"], *estados(cual, v, subs, e["t0"], e["t1"]).values()]
        return cambia[-1] - cambia[0] if all(b - a <= QUIETO for a, b in zip(cambia, cambia[1:])) else 0

    for n, (p, e) in enumerate(zip(leido["planos"], escenas)):
        mo = leido["momentos"][p["momento"]]
        g = mo["g"][p["paso"]]
        dura, q = e["t1"] - e["t0"], f"{montaje.donde(p)} («{p['palabra']}»)"
        suyas = _opciones(cual, mo["tipo"], g.get("vista"))
        orden = [*suyas, *(v for v in dict.fromkeys(enteras) if v not in suyas)]
        sigue, luego = pedidas[n + 1] if n + 1 < len(pedidas) else None, Counter(pedidas[n + 1:])
        mias = {x.get("vista") for x in mo["g"][p["paso"] + 1:]}
        pide = g.get("acerca")
        cerca = lambda v: pide or (1.0 if _medida(cual, v) else _cerca(cual, v, formato, otra(v), mesa))
        cabe = lambda v: colgar(g["letrero"], g.get("nota"), mesa, techo(cual, v, formato, cerca(v), mesa, otra(v)))
        elegidas: list[str] = []
        falta = dura
        while falta > 0.02:
            antes = elegidas[-1] if elegidas else fuera[-1]["vista"] if fuera else None
            if not elegidas and g.get("vista"):
                v = g["vista"]
                if not distinta(v, antes) or usadas[v] >= veces:
                    malos.append(f"{q}: la vista «{v}» " + (f"ya salió {VECES} veces" if usadas[v] >= veces else "es el mismo encuadre que se acaba de ver") + ": pon otra")
            else:
                # se puede volver a una vista con otra en medio; las que piden los momentos que siguen se les dejan
                libres = [v for v in orden if usadas[v] + elegidas.count(v) + luego[v] < veces and distinta(v, antes) and distinta(v, sigue)]
                if not elegidas and g["letrero"]:
                    libres = [v for v in libres if cabe(v)] or libres
                # antes que salirse de su forma, lo que ya se ve aguanta hasta su tope
                if elegidas and not any(v in suyas and v not in mias for v in libres) and dura <= QUIETO * len(elegidas) + (0.4 if con_voz else 0):
                    break
                if not libres:
                    otras = [v for v in vistas if not usadas[v] and not luego[v] and not _medida(cual, v)]
                    malos.append(f"{q}: {dura:.1f} s son más de lo que da «{mo['tipo']}» (ningún encuadre pasa de {QUIETO:g} s ni se repite seguido): "
                                 f"parte esa frase con un paso que lleve otra `vista`{' (' + ', '.join(otras[:8]) + ')' if otras else ''} o con un momento de otra forma")
                    libres = sorted((v for v in orden if distinta(v, antes) and not _medida(cual, v)), key=lambda v: usadas[v])[:1] or orden[:1]
                # la de su forma y la menos usada; para seguir, una que su momento no pida luego. Entre iguales, la que va primero
                v = min(libres, key=lambda v: (bool(elegidas) and v in mias, v not in suyas, bool(elegidas) and v in pedidas, usadas[v] + elegidas.count(v)))
            elegidas.append(v)
            # aguanta un poco más que lo suyo antes que partirse en un plano que no da tiempo a ver
            tope = vistas[v]["dura"] + (aguanta(v, e) if len(elegidas) == 1 else 0)
            va = sum(vistas[x].get("minimo", MINIMO) for x in elegidas)
            falta = 0 if falta <= tope + AGUANTA or (falta <= QUIETO and dura - va < MINIMO + 0.5) else falta - tope
        cortes = _cortes(e["t0"], e["t1"], [{**vistas[v], "mas": 0 if k else aguanta(v, e)} for k, v in enumerate(elegidas)], empiezan)
        for k, (v, a, b) in enumerate(zip(elegidas, cortes, cortes[1:])):
            minimo = vistas[v].get("minimo", MINIMO)
            if b - a < minimo - 0.05:
                malos.append(f"{q}: {b - a:.1f} s no alcanzan para ver «{vistas[v]['nombre']['es']}» (pide {minimo:g}): alarga esa frase o júntala con la de al lado")
            fuera.append({"t0": a, "t1": b, "vista": v, "forma": mo["tipo"], "momento": p["momento"], "paso": p["paso"], "q": q, "acerca": cerca(v), "otra": otra(v),
                          "letrero": g["letrero"] if not k else None, "nota": g.get("nota") if not k else None, **{c: g[c] for c in ("hora", "clima") if c in g}})
            usadas[v] += 1
    return fuera, malos + mal_dichos(cual, fuera, subs)


def _cerca(cual: str, v: str, formato: str, otra: int, mesa: Mesa) -> float:
    """Cuánto se cierra el lente al volver a una vista, sin que una cara quede bajo el subtítulo."""
    for k in range(otra, 0, -1):
        if piso(cual, v, formato, OTRA_VEZ[k], mesa, otra) <= mesa.dicho[2] - mesa.aire:
            return OTRA_VEZ[k]
    return 1.0


def _cortes(t0: float, t1: float, vistas: list[dict], empiezan: list[float]) -> list[float]:
    """Dónde se corta entre vistas: cada una, lo suyo, y al empezar una palabra si hay una cerca."""
    bajo = [max(v.get("minimo", MINIMO), v["mas"] + SE_VE if v["mas"] else 0) for v in vistas]
    alto = [min(QUIETO, v["dura"] + AGUANTA) + v["mas"] for v in vistas]
    if sum(alto) < t1 - t0:
        alto = [QUIETO + v["mas"] for v in vistas]
    sobra = (t1 - t0 - sum(bajo)) / max(1e-6, sum(alto) - sum(bajo))
    duran = [a + (b - a) * sobra for a, b in zip(bajo, alto)] if sobra >= 0 else [(t1 - t0) * a / sum(bajo) for a in bajo]
    cortes = [t0]
    for k in range(len(vistas) - 1):
        ideal = cortes[-1] + duran[k]
        quedan = t1 - sum(alto[k + 1:]), t1 - sum(bajo[k + 1:])
        vale = [x for x in empiezan if abs(x - ideal) <= 0.45 and bajo[k] <= x - cortes[-1] <= alto[k] and quedan[0] <= x <= quedan[1]]
        cortes.append(min(vale, key=lambda x: abs(x - ideal)) if vale else ideal)
    return [*cortes, t1]


def _medida(cual: str, v: str) -> bool:
    """Si esa vista lleva la regla."""
    return v in GIGANTES[cual]["formas"]["regla"]


def mide_en(texto: str, medidas: list[float], idioma: str) -> bool:
    """Si un texto empieza a decir una de esas medidas, en metros o en centímetros: «8,4 metros», «sesenta centímetros»."""
    unidad = re.search(r"\b(?:(cent[ií]metros?|cm|centimeters?)|metros?|meters?|m)\b", texto, re.I)
    n = numeros_de(texto[: unidad.start()], idioma) if unidad else []
    return bool(n) and any(iguales(v * 100 if unidad[1] else v, n[-1]) for v in medidas)


def chocan(leido: dict, tomas: list[dict], subs: list) -> list[str]:
    """Con la cifra de lo que se mueve en pantalla o en la voz, lo que se ve no se mueve más que eso. Y nada tapa una cara."""
    cual, formato, mesa = leido["gigante"], leido["formato"], MESAS[leido["formato"]]
    dice = lambda texto: mide_en(texto, leido["medidas"], leido["idioma"])
    # en la voz, la cifra es de la vista en que empieza a decirse, aunque su unidad caiga en la que sigue
    dichas = [a for i, (a, _, _) in enumerate(subs) if dice(" ".join(w for _, _, w in subs[i : i + 5]))]
    fuera = []
    for t in tomas:
        x = GIGANTES[cual]["vistas"][t["vista"]]
        suena = any(t["t0"] - 0.05 <= a < t["t1"] - 0.05 for a in dichas)
        if x.get("exagera") and (suena or dice(" ".join([*(t["letrero"] or []), t["nota"] or ""]))):
            fuera.append(f"{t['q']}: ahí se dice cuánto se mueve y la vista lo enseña más grande: esa frase va entera en un momento de forma `regla`")
        if piso(cual, t["vista"], formato, t["acerca"], mesa, t["otra"]) > mesa.dicho[2] - mesa.aire:
            fuera.append(f"{t['q']}: con `acerca` {t['acerca']:g}, el subtítulo pasa por una cara o una cifra: quítalo o bájalo")
        if t["letrero"] and not colgar(t["letrero"], t["nota"], mesa, techo(cual, t["vista"], formato, t["acerca"], mesa, t["otra"])):
            fuera.append(f"{t['q']}: el letrero taparía una cara o una cifra, o no cabe: dilo con menos palabras, en menos renglones o con otra `vista`")
    return list(dict.fromkeys(fuera))


# ---- La revisión.

def sin_dueno(texto: str, sabe: set[str]) -> list[str]:
    """Los nombres propios de un texto que no están en los hechos: una mayúscula a mitad de frase."""
    fuera = []
    for frase in re.split(r"(?<=[.?!…:])\s+|[¿¡«“\"]", texto):
        for w in frase.split()[1:]:
            limpia = w.strip(".,;:!?…»”\"'()")
            if re.match(r"[A-ZÁÉÍÓÚÑ][\wáéíóúñü]+", limpia) and not set(palabras_de(limpia)) <= sabe:
                fuera.append(limpia)
    return fuera


def _campos(mo: dict, q: str, e: list[str], claves: set[str]) -> dict:
    g = {"letrero": None}
    if sobran := set(mo) - claves:
        e.append(f"{q}: «{', '.join(sorted(sobran))}» no va aquí: lleva {', '.join(sorted(claves))}")
    if "letrero" in mo:
        g["letrero"] = lineas(mo["letrero"])
        if g["letrero"] is None:
            e.append(f"{q}: `letrero` es de uno a tres renglones cortos: [\"Hecho para\", \"moverse\"]")
    if "nota" in mo:
        if not isinstance(mo["nota"], str) or not g["letrero"]:
            e.append(f"{q}: `nota` es un texto corto y va debajo de un `letrero`")
        else:
            g["nota"] = " ".join(mo["nota"].split())
    for c, (a, b) in RANGO.items():
        if c in mo:
            if D.es_numero(mo[c]) and a <= mo[c] <= b:
                g[c] = mo[c]
            else:
                e.append(f"{q}: `{c}` va de {a} a {b}")
    return g


def revisar(raiz: Path, formato: str | None = None) -> tuple[dict, dict]:
    """(lo leído, los errores por archivo). Todo lo que se puede saber sin voz ni red, con los tiempos de una voz pareja."""
    malos: dict[str, list[str]] = {"hechos.json": [], "momentos.json": [], "guion.md": []}
    hechos, malos["hechos.json"] = D.leer_hechos(raiz, simplificado=False)
    if not hechos:
        return {}, malos
    doc, e = leer(raiz), malos["momentos.json"]
    cual = doc.get("gigante")
    if cual not in GIGANTES:
        e.append(f"`gigante` es {', '.join(GIGANTES)}")
        return {}, malos
    if not isinstance(doc.get("momentos"), list) or not doc["momentos"]:
        e.append("sin `momentos`")
        return {}, malos
    e += errores_mojibake(doc)
    formato = formato or doc.get("formato", "vertical")
    if formato not in montaje.FORMATOS:
        e.append(f"formato «{formato}»: va \"vertical\" u \"horizontal\"")
        formato = "vertical"
    if doc.get("version") not in (None, "corta"):
        e.append("el aspecto `gigante` es corto en los dos formatos, de 40 a 90 s: quita `version`")
    if "escenario" in doc:
        e.append("sin `escenario`: el lugar es el de su gigante; la luz y el tiempo van en cada momento, con `hora` y `clima`")
    idioma = doc.get("idioma", "es-419")
    if idioma not in D.IDIOMAS:
        e.append(f"idioma «{idioma}»: va \"es-419\" o \"en\"")
        idioma = "es-419"
    if not isinstance(doc.get("monetizar", False), bool):
        e.append("`monetizar` es true (el video dura de 65 a 90 s) o se quita")
    color = doc.get("color", GIGANTES[cual]["color"])
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(color)):
        e.append("`color` es el del gigante, como \"#dd4327\"")
    if not str(doc.get("portada_titulo") or "").strip() or len(titulo_portada(doc["portada_titulo"]).split()) > 6:
        e.append("`portada_titulo` es de dos a cinco palabras")
    elif not portada_de(titulo_portada(doc["portada_titulo"]), cual, True) or not portada_de(titulo_portada(doc["portada_titulo"]), cual, False):
        e.append("`portada_titulo` no cabe en tres placas: dilo con palabras más cortas")
    medidas = {h["id"]: h["medida"] for h in hechos["hechos"].values() if "medida" in h}
    for id_, m in list(medidas.items()):
        if not isinstance(m, dict) or not D.es_numero(m.get("valor")) or m["valor"] <= 0 or m.get("unidad") != "m":
            malos["hechos.json"].append(f"hecho «{id_}»: `medida` es {{\"valor\": 8.4, \"unidad\": \"m\"}}, en metros")
            del medidas[id_]
    momentos: list[dict] = []
    for k, mo in enumerate(doc["momentos"]):
        q = f"momento {k + 1}" + (f" («{mo['palabra']}»)" if isinstance(mo, dict) and mo.get("palabra") else "")
        if not isinstance(mo, dict) or not str(mo.get("palabra") or "").strip():
            e.append(f"{q}: sin `palabra`, la del guion en que entra")
            continue
        forma = mo.get("forma")
        if forma not in FORMAS:
            e.append(f"{q}: `forma` es {', '.join(FORMAS)}")
            continue
        g = [_campos(mo, q, e, CLAVES)]
        for i, p in enumerate(mo.get("pasos") or []):
            if not isinstance(p, dict) or not str(p.get("palabra") or "").strip():
                e.append(f"{q}, paso {i + 1}: sin `palabra`")
                continue
            g.append(_campos(p, f"{q}, paso {i + 1}", e, DE_PASO))
        for x, y in zip(g, [mo, *(mo.get("pasos") or [])]):
            if "vista" in y:
                if y["vista"] in GIGANTES[cual]["vistas"]:
                    x["vista"] = y["vista"]
                else:
                    e.append(f"{q}: la `vista` «{y['vista']}» no es de este gigante: van {', '.join(GIGANTES[cual]['vistas'])}, o ninguna y se elige sola")
        if forma == "regla" and not _medida(cual, g[0].get("vista") or GIGANTES[cual]["formas"]["regla"][0]):
            e.append(f"{q}: una `regla` empieza con su regla: {', '.join(GIGANTES[cual]['formas']['regla'])}")
        if forma != "regla" and any(_medida(cual, x["vista"]) for x in g if "vista" in x):
            e.append(f"{q}: la regla solo sale en un momento de forma `regla`, con la medida de su hecho")
        suyos = mo.get("hecho") if isinstance(mo.get("hecho"), list) else [mo["hecho"]] if mo.get("hecho") else []
        if faltan := [h for h in suyos if h not in hechos["hechos"]]:
            e.append(f"{q}: el hecho «{faltan[0]}» no está en hechos.json")
        suyos = [h for h in suyos if h in hechos["hechos"]]
        if not mo.get("hecho") and forma in PIDEN_HECHO:
            e.append(f"{q}: `{forma}` dice cómo es algo de verdad: pon en `hecho` el de hechos.json que lo sostiene")
        m = {**mo, "tipo": forma, "g": g, "hechos": suyos}
        if forma == "regla":
            a, b = GIGANTES[cual]["mide"]
            valor = next((medidas[h]["valor"] for h in suyos if h in medidas), None)
            if valor is None:
                e.append(f"{q}: la regla enseña una medida de verdad: el `hecho` lleva `\"medida\": {{\"valor\": …, \"unidad\": \"m\"}}`")
            elif not a <= valor <= b:
                e.append(f"{q}: {valor:g} m no se ven en su regla, que va de {a:g} a {b:g} m: usa otra medida del mismo gigante")
            else:
                m["valor"] = valor
                g[0]["letrero"] = g[0]["letrero"] or [de_medida(valor, idioma)]
        momentos.append(m)
    partes, malos["guion.md"] = leer_partes(raiz, montaje.PARTES)
    dura = capitulos.rango(doc, "corta", {"corta": (65, 90) if doc.get("monetizar") else DURA})
    guion, planos = palabras(partes), montaje.planas(momentos)
    avisos: list[str] = []
    valor = next((m["valor"] for m in momentos if "valor" in m), GIGANTES[cual]["valor"])
    leido = {"objeto": {"nombre": GIGANTES[cual]["nombre"]["en"]}, "hechos": hechos, "doc": doc, "momentos": momentos, "planos": planos, "partes": partes, "formato": formato,
             "version": "corta", "dura": dura, "idioma": idioma, "aspecto": ASPECTO, "escenario": cual, "gigante": cual, "color": color, "valor": valor,
             "medidas": sorted({m["valor"] for m in medidas.values()}), "avisos": avisos}
    if not malos["guion.md"]:
        malos["guion.md"] = abre_con_pregunta(partes) + largo_mal(partes, "corta", dura)
        if len(momentos) == len(doc["momentos"]):
            e += [re.sub(r"^momento (\d+)", lambda m: montaje.donde(planos[int(m[1]) - 1]), x) for x in anclar(planos, guion, "el guion")[1]]
            if en := donde_entra(planos, guion):
                escenas, subs, _ = parejo(en, guion)
                subs = [(a, b, w) for (a, b, _), w in zip(subs, _dichas(partes, guion))]
                escenas[-1]["t1"] += RESPIRO
                tomas, mal = tomar(leido, escenas, subs)
                e += mal + [x for x in chocan(leido, tomas, subs) if x not in mal]
            if momentos[0]["tipo"] != "gancho":
                e.append("momento 1: abre con un `gancho`: la gente, asustada, en el primer cuadro")
            elif not momentos[0]["g"][0]["letrero"]:
                e.append("momento 1: sin `letrero`: lo que asusta se lee desde el primer cuadro")
            if momentos[-1]["tipo"] != "pregunta":
                e.append("el último momento es `pregunta`: el gigante en calma y algo que contestar")
            if not any(m["tipo"] == "regla" for m in momentos):
                e.append("sin `regla`: en algún momento se ve cuánto se mueve de verdad, con su medida")
            e += variedad.pocos([m["tipo"] for m in momentos], DISTINTAS, "un gigante")
            for a, b in zip(range(1, 99), momentos[1:]):
                if momentos[a - 1]["tipo"] == b["tipo"] == "regla":
                    e.append(f"los momentos {a} y {a + 1} son dos reglas seguidas: junta su frase en una")
        vistos = [("guion.md", p["texto"]) for p in partes] + [("`portada_titulo`", str(doc.get("portada_titulo") or ""))]
        for k, mo in enumerate(momentos):
            for g in mo["g"]:
                vistos += [(f"momento {k + 1}, `letrero`", " ".join(g["letrero"]))] if g["letrero"] else []
                vistos += [(f"momento {k + 1}, `nota`", g["nota"])] if g.get("nota") else []
        sosten = respaldo(hechos)
        r = H.revisar_datos(raiz, vistos, sosten, "hechos.json", idioma)
        sabe = {w for h in hechos["hechos"].values() for w in palabras_de(h["dato"])}
        for p in partes:
            r.errores += [f"guion.md: «{w}» es un nombre y no está en hechos.json: añade su hecho, con su fuente" for w in sin_dueno(p["texto"], sabe)]
        r.errores += [f"{q}: «{t}» suena a aviso: en pantalla no va ninguno; lo que se exagera ya sale en FUENTES.md" for q, t in vistos[len(partes):] if AVISO.search(" ".join(palabras_de(t)))]
        for x in dict.fromkeys(r.errores):
            (malos["guion.md"] if x.startswith("guion.md: ") else e).append(x.removeprefix("guion.md: "))
        avisos += r.avisos + variedad.avisos(raiz, "momentos.json", montaje.huella, montaje.EJES)
    return leido, malos


def _dichas(partes: list[dict], guion: list[str]) -> list[str]:
    """Cada palabra como está escrita, con sus cifras; si no cuadran una a una, las del guion."""
    ws = " ".join(p["texto"] for p in partes).split()
    return ws if len(ws) == len(guion) else guion


def respaldo(hechos: dict) -> dict:
    textos = [h["dato"] for h in hechos["hechos"].values()]
    medidas = [h["medida"]["valor"] for h in hechos["hechos"].values() if isinstance(h.get("medida"), dict) and D.es_numero(h["medida"].get("valor"))]
    return {"textos": textos, "valores": [x for v in medidas for x in (v, v * 100)], "anos": {int(a) for t in textos for a in re.findall(r"\b1\d{3}\b|\b20\d{2}\b", t)}}


def exagerado(leido: dict) -> list[str]:
    """Lo que el dibujo aumenta, para FUENTES.md: en pantalla no se avisa, y con la cifra a la vista no pasa."""
    x = next((m["valor"] for m in leido["momentos"] if "valor" in m), None)
    suelto = f", salvo donde se dice la cifra: ahí se mueve hasta {de_medida(x, 'es-419').lower()} y ni uno más" if x else ""
    return [f"El movimiento se ve más grande y más rápido que el de verdad{suelto}.",
            f"{GIGANTES[leido['gigante']]['nombre']['es']}, su ciudad y su gente son un diseño propio: no son ninguno de verdad ni van a su escala exacta."]


# ---- La edición.

def _placas(placas: list[dict], centro: float, *, desde: int = 0, puesta: bool = False, arriba: float = 0) -> list[str]:
    """El HTML de cada placa. `data-placa`: su lugar, lo que esperó a la de arriba, de dónde se descuelga y si ya estaba puesta."""
    fuera = []
    for i, p in enumerate(placas):
        cls = " ".join(x for x in ("pd-placa", p["tono"], "primera" if not i else "") if x)
        cae = -placas[i - 1]["salto"] if i else -620
        fuera.append(f'<div class="pd-cuelga" data-placa="{i} {0.1 * i:g} {cae} {1 if puesta else 0}" style="left:{centro:g}px;top:{p["y"]}px;transform-origin:0 {-(p["y"] - arriba + 900):g}px">'
                     f'<div class="{cls}" style="font-size:{p["tam"]}px"{d.caja(p["ancho"], p["tope"], NEGRITA)}>{esc(p["t"])}</div></div>')
    return fuera


def _con_ancho(placas: list[dict], mesa_cabe: float) -> list[dict]:
    return [{**p, "ancho": mesa_cabe - 2 * (0.34 * p["tam"] + 22)} for p in placas]


def portada_de(titulo: str, cual: str, vertical: bool) -> dict | None:
    """El título de la portada en una a tres placas, en la zona que se ve también en la cuadrícula del perfil."""
    ancho, x, y, alto, tope = (920, 540, 290, 400, 190) if vertical else (560, 320, 70, 420, 140)
    texto = titulo.upper()
    mejor = None
    for partido in partidos(texto):
        tams = []
        for r in partido:
            t = tope
            while ancho_de(r, t) > ancho and t > 40:
                t -= 2
            tams.append(t)
        k = min(1.0, (alto - SEPARA * (len(partido) - 1)) / sum(t * ALTO for t in tams))
        tams = [int(t * k) for t in tams]
        if all(ancho_de(r, t) <= ancho for r, t in zip(partido, tams)) and min(tams) >= (74 if vertical else 56) and (not mejor or se_lee(partido, min(tams)) > mejor[0]):
            mejor = (se_lee(partido, min(tams)), partido, tams)
    if not mejor:
        return None
    placas, va = [], float(y)
    for i, (r, t) in enumerate(zip(mejor[1], mejor[2])):
        placas.append({"t": r, "tam": t, "tope": t, "tono": _tono(r, i == len(mejor[1]) - 1), "y": round(va), "salto": round(t * ALTO + SEPARA)})
        va += t * ALTO + SEPARA
    return {"tam": max(mejor[2]), "renglones": mejor[1], "placas": "".join(reversed(_placas(_con_ancho(placas, ancho), x)))}


F = director.F


def componer(leido: dict, escenas: list[dict], subs: list, total: float) -> director.Hecho:
    cual, formato, idioma = leido["gigante"], leido["formato"], leido["idioma"]
    mesa, vistas = MESAS[formato], GIGANTES[cual]["vistas"]
    fin = F(max([total] + [e["t1"] for e in escenas]))
    tomas, fallos = tomar(leido, escenas, subs, con_voz=True)
    fallos = fallos + [x for x in chocan(leido, tomas, subs) if x not in fallos]
    clips: list[dict] = []
    golpes: list[tuple] = []

    def capa(f0: int, f1: int, html: str, pieza: str, z: int) -> None:
        clips.append(d.capa(f"c{len(clips) + 1}", f0, f1, html, pieza=pieza, z=z, cls="pd-capa", editable=d.tipo_de(pieza) in d.EDITABLES))

    planos = []
    for n, t in enumerate(tomas):
        x, a = vistas[t["vista"]], F(t["t0"])
        cambia = estados(cual, t["vista"], subs, t["t0"], t["t1"])
        b = fin if n == len(tomas) - 1 else F(t["t1"])
        if b <= a:
            continue
        planos.append({"f0": a, "f1": b, "forma": t["forma"], "vista": t["vista"], "valor": leido["valor"], **({"letrero": True} if t["letrero"] else {}),
                       **({"acerca": t["acerca"]} if t["acerca"] != 1 else {}), **({"otra": t["otra"]} if t["otra"] else {}), **({"estados": {k: round(s - t["t0"], 3) for k, s in cambia.items()}} if cambia else {}), **{c: t[c] for c in ("hora", "clima") if c in t}, **({"pelicula": True} if x.get("pelicula") else {})})
        suenan = [(t["t0"], x.get("golpes") or []), *((s, x["estados"][k].get("golpes") or []) for k, s in cambia.items())]
        golpes += [(en + s, suena, v) for en, suyos in suenan for s, suena, v in suyos if en + s < t["t1"] - 0.1]
        if n:
            golpes.append((t["t0"], "swish_1", 0.06 if t["paso"] == 0 and tomas[n - 1]["momento"] != t["momento"] else 0.035))
        if t["letrero"] and (c := colgar(t["letrero"], t["nota"], mesa, techo(cual, t["vista"], formato, t["acerca"], mesa, t["otra"])) or colgar(t["letrero"], None, mesa, mesa.alto)):
            placas, baja = c
            # la cifra llega cuando la regla ya la enseñó
            espera = F(0.9) if _medida(cual, t["vista"]) and t["t1"] - t["t0"] >= 2.3 else 0
            for i, html in enumerate(_placas(_con_ancho(placas, mesa.cabe), mesa.centro, puesta=a == 0, arriba=mesa.arriba)):
                f = a + (0 if a == 0 else espera + 3 * i)
                if f < b - 6:
                    capa(f, b, html, "titular" if i == len(placas) - 1 else "texto", 30 - i)
                    if a:
                        golpes.append((f / FPS + 0.2, "metal", 0.07))
            if t["nota"] and b - a > 24:
                capa(a + espera, b, f'<div class="pd-sub" style="left:{mesa.centro}px;top:{baja:.0f}px;font-size:{mesa.nota}px" data-entra="aparece 13 7"{d.caja(mesa.cabe - 40, mesa.nota, "Archivo mixta")}>{esc(t["nota"])}</div>', "texto", 24)
    subtitular(capa, subs, mesa, fin)
    # Un tramo por momento, con el nombre que se lee en el Editor.
    en = "en" if idioma == "en" else "es"
    empieza = [min(F(t["t0"]) for t in tomas if t["momento"] == k) for k in range(len(leido["momentos"]))] + [fin]
    titulo = titulo_portada(leido["doc"]["portada_titulo"])
    p = GIGANTES[cual]["portada"]
    edicion = {"titulo": titulo, "fps": FPS, "ancho": mesa.ancho, "alto": mesa.alto, "duracion": fin, "css": (SKILL / "assets" / "tokens.css").read_text(encoding="utf-8"),
               "clips": clips, "videos": [], "escenas": [{"nombre": f"{k + 1:02d} {FORMAS[mo['tipo']][en]}", "f0": a, "f1": b} for k, (mo, a, b) in enumerate(zip(leido["momentos"], empieza, empieza[1:]))],
               "audio": None, "aspecto": ASPECTO, "escenario": cual, "idioma": idioma,
               "gigante": {"cual": cual, "color": leido["color"], "decimal": "." if idioma == "en" else ",", "planos": planos, "portada": {**p, "valor": leido["valor"]}},
               "portada": {"f": 0, "v": portada_de(titulo, cual, True), "h": portada_de(titulo, cual, False)}}
    return director.Hecho(edicion, sorted(golpes), fallos)


def subtitular(capa, subs: list, mesa: Mesa, fin: int) -> None:
    """Lo que se dice, de tres a cuatro palabras, en su caja. Cada línea aguanta hasta la siguiente si no hay pausa."""
    tam, ancho, y = mesa.dicho
    util = ancho + 120
    estilo = {"palabras": 4 if mesa.v else 7, "archivo": letras.NEGRA, "tam_v": tam / util, "tam_h": tam / util}
    lineas_ = [palabras_vistas(g) for f in director.frases(subs) for g in grupos_de_lineas(f, estilo, util, util * 2 if mesa.v else util // 2)]
    for k, ps in enumerate(lineas_):
        f0, f1 = F(ps[0][0]), F(ps[-1][1])
        sigue = F(lineas_[k + 1][0][0]) if k + 1 < len(lineas_) else fin
        f1 = sigue if sigue - f1 < 15 else f1 + 6
        if f1 <= f0:
            continue
        trozos = [(F(a) - f0, max(F(b) - f0, F(a) - f0 + 1)) for a, b, _ in ps]
        spans = " ".join(f'<span class="w" data-t="{a} {b}">{esc(w)}</span>' for (a, b), (_, _, w) in zip(trozos, ps))
        capa(f0, min(f1, fin), f'<div class="pd-karaoke" style="left:{mesa.ancho // 2}px;top:{y}px;font-size:{tam}px"{d.caja(ancho, tam, "Archivo Black mixta")}>{spans}</div>', "subtitulo", 60)


# ---- Lo que se oye todo el rato: el viento, la ciudad, la tierra que tiembla.

SR = 48000
CRUZA = 0.16


def _onda(nombre: str) -> array:
    with wave.open(str(SKILL / "sfx" / f"{nombre}.wav"), "rb") as w:
        xs = array("h", w.readframes(w.getnframes()))
    if sys.byteorder == "big":
        xs.byteswap()
    return xs


def ambiente(leido: dict, edicion: dict, salida: Path) -> Path:
    """El fondo de cada toma en una sola pista, a su volumen: se cruza en los cortes y se calla donde la vista no lo lleva."""
    vistas = GIGANTES[leido["gigante"]]["vistas"]
    tramos: list[list] = []
    for p in edicion["gigante"]["planos"]:
        nombre, vol = vistas[p["vista"]].get("ambiente") or (None, 0)
        if tramos and tramos[-1][0] == nombre:
            tramos[-1][3].append((p["f0"] / FPS, vol))
            tramos[-1][2] = p["f1"] / FPS
        else:
            tramos.append([nombre, p["f0"] / FPS, p["f1"] / FPS, [(p["f0"] / FPS, vol)]])
    total = edicion["duracion"] / FPS
    pista = [0.0] * (round((total + 0.5) * SR))
    for nombre, t0, t1, vols in tramos:
        if not nombre:
            continue
        # el archivo empieza y acaba suave: uno entra mientras el otro sale
        onda = _onda(nombre)
        n, paso, c = len(onda), len(onda) - round(0.3 * SR), round(CRUZA * SR)
        i0, i1 = round(max(0.0, t0 - CRUZA / 2) * SR), round(min(total, t1 + CRUZA / 2) * SR)
        # el volumen cambia con la toma, de una a otra sin salto
        marcas = [round(t * SR) for t, _ in vols[1:]] + [i1 + 1]
        k, v = 0, vols[0][1]
        for i in range(i0, i1):
            if i >= marcas[k]:
                k += 1
            v += (vols[k][1] - v) * 0.0003
            j = (i - i0 + paso // 3) % paso
            x = onda[j] + (onda[j + paso] if j + paso < n else 0)
            pista[i] += x * v * min(1.0, (i - i0) / c, (i1 - i) / c)
    xs = array("h", (max(-32767, min(32767, round(x))) for x in pista))
    if sys.byteorder == "big":
        xs.byteswap()
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(xs.tobytes())
    return salida
