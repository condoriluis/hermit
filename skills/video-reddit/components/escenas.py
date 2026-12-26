"""escenas.py — el director de la Historia narrada: de `escenas.json` ya cronometrado a `src/edicion.json`.

El agente dice qué se ve en cada parte de la historia y con cuál de los seis tratamientos (`TRATOS`); aquí se pone lo que
no se decide en cada video: el encuadre de cada formato, los cortes (nunca pasan `TOPE` segundos sin un cambio a la
vista), la entrada de cada escena, los rótulos, los efectos de sonido y los subtítulos.

- `lugar`: una foto, un clip o un lugar dibujado, a todo el cuadro.
- `persona`: material a contraluz, o una o dos personas dibujadas de espaldas. Nunca una cara.
- `mensaje`: un chat propio, sin marca; cada globo aparece en su palabra.
- `objeto`: lo que importa, enmarcado: una foto, un clip o un objeto dibujado.
- `cifra`: una fecha, una hora, una suma o un número, en su forma (calendario, reloj, recibo, número).
- `giro`: la frase que cambia la historia; el color se da vuelta.

El `tono` (`TONOS`) viste la historia entera: paleta, letra, rótulos, chat, entradas y color de las fotos. Los dibujos
salen de `dibujos.py`. `revisar` dice todo lo que falla en `escenas.json`; `hacer.py` lo llama con `--revisa`.

Los videos de antes, con un solo fondo, los sigue armando `director.py`, que no cambia.
"""
import math
import os
import re
import shutil
import sys
import zlib
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(AQUI))  # los dos al final: hacer.py importa este
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import dibujos  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from comp import Comp, esc, fr  # noqa: E402
from declaracion import EM, caja, con_huecos, marca_de  # noqa: E402
from director import tarjeta_reddit  # noqa: E402
from subtitulos import linea  # noqa: E402
from momentos import anclar  # noqa: E402
from tramos import desde_de, es_clip, velocidad_de  # noqa: E402

TRATOS = {"lugar": "Lugar", "persona": "Persona", "mensaje": "Mensaje", "objeto": "Objeto", "cifra": "Cifra", "giro": "Giro"}
FORMAS = ("calendario", "reloj", "recibo", "numero")
TOPE = 3.8  # segundos que aguanta un encuadre: la regla es un cambio cada 4 como mucho
RITMO = 3.0  # palabras por segundo, para estimar sin voz (DURACION.md)
MATERIAL_TOPE = 8.0  # lo que aguanta una sola foto o clip, ya con sus otros encuadres
ENTRA = 0.3  # lo que tarda una escena en tapar a la anterior; hasta entonces no sale nada encima de su fondo
T_POST = 3.0  # lo que dura la tarjeta de un hilo real, sobre la primera escena

# Lo que cambia con el tono además de la paleta (dibujos.TONOS): la letra de los textos (familia, archivo de
# video-base/assets/fonts y su nombre en `EM`), la de los subtítulos (su estilo en subtitulos.py), cómo entra cada
# escena y los colores del chat (fondo, cabecera, globo del otro, tinta, globo propio, su tinta).
VESTIDO = {
    "noche": dict(letra=("Reddit HN Playfair", "PlayfairDisplay-Bold.ttf", "Playfair Display negrita"), voz="varela", entra="fundido", sobre="#1d1505",
                  chat=("#10162b", "#1b2444", "#2a3560", "#eef1fb", "#ffc45c", "#1d1505")),
    "hogar": dict(letra=("Reddit HN Varela", "VarelaRound-Regular.ttf", "Varela Round mixta"), voz="varela", entra="iris", sobre="#fff8ea",
                  chat=("#fff8ea", "#f3dfc1", "#f0dcc0", "#3c1d16", "#cf4b27", "#ffffff")),
    "frio": dict(letra=("Reddit HN Archivo", "ArchivoBlack-Regular.ttf", "Archivo Black"), voz="archivo", entra="barrido", sobre="#ffffff",
                 chat=("#ffffff", "#edf2f6", "#e3ebf2", "#13202c", "#1c62d6", "#ffffff")),
    "papel": dict(letra=("Reddit HN Courier", "CourierPrime-Bold.ttf", "Courier Prime"), voz="minimal", entra="pagina", sobre="#fffdf7",
                  chat=("#fffdf7", "#ece4d4", "#ece4d4", "#1f1c17", "#1f1c17", "#fffdf7")),
    "calle": dict(letra=("Reddit HN Anton", "Anton-Regular.ttf", "Anton"), voz="top", entra="diagonal", sobre="#06201f",
                  chat=("#082324", "#0e3a3b", "#17605b", "#f3fff8", "#f4e04d", "#06201f")),
}
# Los subtítulos por estilo de subtitulos.py: su familia aquí, su archivo, su nombre en `EM` y su letra (del lado menor).
VOCES = {
    "varela": ("Reddit HN Varela", "VarelaRound-Regular.ttf", "Varela Round", 0.074),
    "archivo": ("Reddit HN Archivo", "ArchivoBlack-Regular.ttf", "Archivo Black", 0.062),
    "minimal": ("Reddit HN Bebas", "BebasNeue-Regular.ttf", "Bebas Neue", 0.1),
    "top": ("Reddit HN Anton", "Anton-Regular.ttf", "Anton", 0.086),
}
# Lo que ocupa cada cifra, en em: en estas letras un número es más ancho que el promedio de una frase.
CIFRA = {"noche": 0.63, "hogar": 0.68, "frio": 0.70, "papel": 0.6, "calle": 0.5}
# Siempre: la de la interfaz (el chat) y la de las cifras de reloj y recibo.
FIJAS = (("Reddit HN Inter", "Inter-SemiBold.ttf"), ("Reddit HN Mono", "JetBrainsMono-Bold.ttf"))


def fuentes_de(tono: str) -> dict[str, str]:
    """Las letras que usa un tono: familia → archivo de `video-base/assets/fonts` (hacer.py las copia al proyecto)."""
    v = VESTIDO[tono]
    return {v["letra"][0]: v["letra"][1], VOCES[v["voz"]][0]: VOCES[v["voz"]][1], **dict(FIJAS)}


# ------------------------------------------------------------------ medir un texto

def renglones_de(texto: str, tam: float, ancho: float, em: float) -> float:
    """Cuántos renglones ocupa, partiendo en palabras, con la medida por carácter de la plantilla (`tamQueCabe`)."""
    maximo, n = ancho / (em * tam), 0
    for parte in texto.split("\n"):
        n, va = n + 1, 0
        for palabra in parte.split():
            if len(palabra) > maximo:
                return math.inf
            if va and va + 1 + len(palabra) > maximo:
                n, va = n + 1, len(palabra)
            else:
                va += (1 if va else 0) + len(palabra)
    return n


def letra_de(texto: str, tam: float, ancho: float, em: float, renglones: int) -> int | None:
    """La letra más grande con que cabe, de `tam` a su 70 %; None si no cabe ni así."""
    minimo = math.ceil(tam * 0.7)
    for t in range(round(tam), minimo - 1, -1):
        if renglones_de(texto, t, ancho, em) <= renglones:
            return t
    return None


class Medidas:
    """Las cajas de cada texto en un formato: las mismas para revisar que cabe y para dibujarlo."""

    def __init__(self, ancho: int, alto: int, tono: str):
        self.w, self.h, self.v = ancho, alto, alto > ancho
        self.u = min(ancho, alto) / 1080
        self.fuente = VESTIDO[tono]["letra"][2]
        self.em_cifra = CIFRA[tono]
        self.em = EM[self.fuente]
        u, v = self.u, self.v
        # En vertical, 760 px centrados: lo que dejan libre los botones de la derecha.
        # Lo que se ve sin que lo tapen la interfaz de las aplicaciones ni los subtítulos.
        self.arriba, self.abajo = (230 * u, 1330 * u) if v else (64 * u, 850 * u)
        self.rotulo = (760 * u, 64 * u, 2)
        self.pie = ((760 if v else 1300) * u, 54 * u, 3 if v else 2)
        self.chat_ancho = (760 if v else 1060) * u
        self.globo = (self.chat_ancho - 60 * u) * 0.88 - 60 * u, (52 if v else 48) * u, 4

    def cifra(self, texto: str, forma: str) -> tuple[float, float, str]:
        """El ancho de la caja de la cifra (en la medida de su fuente en `EM`), su letra, la más grande que entra, y su fuente."""
        u = self.u
        ancho, tope = {"calendario": (520, 330), "reloj": (640, 240), "recibo": (630, 170),
                       "numero": (760 if self.v else 1500, 360)}[forma]
        fuente = "JetBrains Mono" if forma == "reloj" else self.fuente
        em = EM[fuente] if forma == "reloj" else self.em_cifra
        return ancho * u * EM[fuente] / em, min(tope * u, ancho * u / (em * max(1, len(texto)))), fuente

    def giro(self, frase: str) -> tuple[float, float, int]:
        """La caja del giro: tan grande como deje su palabra más larga."""
        an = (760 if self.v else 1560) * self.u
        larga = max([len(p) for p in frase.split()] or [1])
        return an, min((150 if self.v else 190) * self.u, max(110 * self.u, an / (self.em * max(4, larga)))), 4 if self.v else 3

    def alto_chat(self, mensajes: list[dict]) -> float:
        an, tam, _ = self.globo
        alto = 126 * self.u + 70 * self.u
        for m in mensajes:
            alto += min(renglones_de(m["texto"], tam, an, EM["Inter mixta"]), 9) * tam * 1.26 + 63 * self.u
        return alto


# ------------------------------------------------------------------ revisar escenas.json

def forma_de(e: dict) -> str:
    """La forma de una cifra: la que pide la escena o la que dice su texto (una hora, dinero, un día)."""
    if e.get("forma") in FORMAS:
        return e["forma"]
    texto = str(e.get("cifra") or "")
    if re.fullmatch(r"\d{1,2}:\d{2}(\s?[ap]\.?m\.?)?", texto.strip(), re.I):
        return "reloj"
    if re.search(r"[$€£¥]|\b(USD|EUR|MXN|S/)", texto):
        return "recibo"
    return "calendario" if re.fullmatch(r"\d{1,2}", texto.strip()) and e.get("arriba") else "numero"


CLAVES = {
    "lugar": {"material", "dibujo", "rotulo"},
    "persona": {"material", "dibujo", "rotulo", "personas", "pose"},
    "mensaje": {"material", "dibujo", "con", "mensajes"},
    "objeto": {"material", "dibujo", "rotulo"},
    "cifra": {"material", "dibujo", "cifra", "arriba", "pie", "forma"},
    "giro": {"material", "frase"},
}


def _texto(e: dict, clave: str, que: str, tope: int, errores: list[str], falta: str = "") -> str:
    v = e.get(clave)
    if v is None and not falta:
        return ""
    if not isinstance(v, str) or not v.strip():
        errores.append(f"{que}: {falta or f'`{clave}` va con un texto'}")
        return ""
    if len(v) > tope:
        errores.append(f"{que}: `{clave}` tiene {len(v)} letras y caben {tope}: acórtalo")
    return v.strip()


def revisar(datos: dict, proyecto: Path, ancho: int, alto: int, con_post: bool = False) -> list[str]:
    """Todo lo que falla en la forma de `escenas.json`, para decirlo de una vez. Los tiempos los mira `revisar_ritmo`."""
    errores: list[str] = []
    if datos.get("origen") not in ("usuario", "hilo", "ficcion"):
        errores.append('`origen` dice de dónde sale la historia: "usuario" (te la contó), "hilo" (un hilo real que te pasó) o "ficcion"')
    tono = datos.get("tono")
    if not isinstance(tono, str) or tono not in VESTIDO:
        errores.append(f"`tono` es uno de {', '.join(VESTIDO)}: el que le va a esta historia")
        tono = "noche"
    m = Medidas(ancho, alto, tono)
    titulo = datos.get("portada_titulo")
    if not isinstance(titulo, str) or not 1 < len(titulo.split()) <= 5:
        errores.append("`portada_titulo` lleva de 2 a 5 palabras: la promesa de la historia (PORTADA.md)")
    escenas = datos.get("escenas")
    if not isinstance(escenas, list) or not escenas:
        return [*errores, "no tiene escenas: una lista `escenas`, cada una con `palabra`, `trato` y lo suyo"]

    def cabe(que: str, clave: str, texto: str, medida: tuple, fuente: str = "") -> None:
        if texto and letra_de(texto, medida[1], medida[0], EM[fuente or m.fuente], medida[2]) is None:
            errores.append(f"{que}: `{clave}` no cabe («{texto[:40]}»): acórtalo o usa palabras más cortas")

    for k, e in enumerate(escenas):
        que = f"escena {k + 1}"
        if not isinstance(e, dict):
            errores.append(f"{que}: no es un objeto")
            continue
        if not str(e.get("palabra") or "").strip():
            errores.append(f"{que}: falta `palabra`, las palabras del guion donde entra")
        trato = e.get("trato")
        if not isinstance(trato, str) or trato not in TRATOS:
            errores.append(f"{que}: `trato` «{trato}» no existe: va {', '.join(TRATOS)}")
            continue
        que = f"escena {k + 1} ({trato})"
        if sobran := set(e) - CLAVES[trato] - {"palabra", "vez", "trato"}:
            errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(sobran))} (lleva {', '.join(sorted(CLAVES[trato]))})")
        material, dibujo = e.get("material"), e.get("dibujo")
        if material is not None and dibujo is not None:
            errores.append(f"{que}: `material` o `dibujo`, no los dos")
        if material is not None:
            tope = 4 if trato in ("lugar", "persona", "objeto") else 1
            if not isinstance(material, list) or not 1 <= len(material) <= tope:
                errores.append(f"{que}: `material` es una lista de 1{f' a {tope}' if tope > 1 else ''} (fotos o clips)")
                material = []
            for j, item in enumerate(material):
                cual = f"{que} material {j + 1}"
                if not isinstance(item, dict):
                    errores.append(f"{cual}: no es un objeto")
                    continue
                revisar_item(proyecto, cual, item, errores, extra={"foco", "origen"})
                if trato in ("mensaje", "cifra", "giro") and "clip" in item:
                    errores.append(f"{cual}: aquí va una `foto` (es el fondo del texto)")
                ref = str(item.get("foto") or item.get("clip") or "")
                if ref and not ref.startswith(("mixkit:", "archive:", "commons:", "nasa:", "yt:", "http")) \
                        and item.get("origen") not in ("usuario", "ia"):
                    errores.append(f'{cual}: un archivo del proyecto dice su `origen`: "usuario" (es suyo) o "ia" (ilustración que generaste)')
                if (foco := item.get("foco")) is not None and not (
                        isinstance(foco, list) and len(foco) == 2 and all(isinstance(x, (int, float)) and 0 <= x <= 1 for x in foco)):
                    errores.append(f"{cual}: `foco` es [x, y] de 0 a 1: dónde está lo que importa")
        elif trato == "objeto" and dibujo not in dibujos.OBJETOS:
            errores.append(f"{que}: lleva `material` o un `dibujo` de {', '.join(dibujos.OBJETOS)}")
        elif trato in ("lugar", "persona") and dibujo not in dibujos.LUGARES:
            errores.append(f"{que}: lleva `material` o un `dibujo` de {', '.join(dibujos.LUGARES)}")
        elif trato in ("mensaje", "cifra") and dibujo is not None and dibujo not in dibujos.LUGARES:
            errores.append(f"{que}: su `dibujo` de fondo es uno de {', '.join(dibujos.LUGARES)}")
        if trato in ("lugar", "persona", "objeto"):
            rotulo = _texto(e, "rotulo", que, 44, errores)
            cabe(que, "rotulo", rotulo, m.rotulo)
            if rotulo and k == 0 and con_post:
                errores.append(f"{que}: con la tarjeta del hilo encima, la primera escena va sin `rotulo`")
        if trato == "persona":
            quienes = e.get("personas")
            if dibujo is None and (quienes is not None or e.get("pose") is not None):
                errores.append(f"{que}: `personas` y `pose` son de las dibujadas: con `material` ya hay quien se vea")
            if e.get("pose") not in (None, *dibujos.POSES):
                errores.append(f"{que}: `pose` es {' o '.join(dibujos.POSES)}")
            if quienes is not None:
                if not isinstance(quienes, list) or not 1 <= len(quienes) <= 2 or not all(isinstance(q, dict) for q in quienes):
                    errores.append(f"{que}: `personas` es una lista de una o dos, cada una con `pelo`, `ropa` y `piel`")
                else:
                    for q in quienes:
                        for clave, hay in (("pelo", dibujos.PELOS), ("ropa", dibujos.ROPAS), ("piel", tuple(dibujos.PIELES))):
                            if q.get(clave) not in (None, *hay):
                                errores.append(f"{que}: `{clave}` es {', '.join(hay)}")
                    if len(quienes) == 2 and quienes[0].get("ropa") and quienes[0].get("ropa") == quienes[1].get("ropa"):
                        errores.append(f"{que}: las dos personas llevan la misma `ropa` y se confunden: cámbiale una")
        elif trato == "mensaje":
            cabe(que, "con", _texto(e, "con", que, 26, errores, "falta `con`, el nombre de quien escribe en el chat"),
                 (m.chat_ancho - 190 * m.u, 46 * m.u, 1), "Inter mixta")
            globos = e.get("mensajes")
            if not isinstance(globos, list) or not 1 <= len(globos) <= 6 or not all(isinstance(g, dict) for g in globos):
                errores.append(f"{que}: `mensajes` es una lista de 1 a 6, cada uno con `de` (\"yo\" u \"otro\") y `texto`")
            else:
                antes = len(errores)
                for j, g in enumerate(globos):
                    if g.get("de") not in ("yo", "otro"):
                        errores.append(f"{que} mensaje {j + 1}: `de` es \"yo\" (quien narra) u \"otro\"")
                    cabe(f"{que} mensaje {j + 1}", "texto", _texto(g, "texto", f"{que} mensaje {j + 1}", 90, errores, "falta `texto`"),
                         m.globo, "Inter mixta")
                if len(errores) == antes and m.alto_chat(globos) > m.abajo - m.arriba:
                    errores.append(f"{que}: los mensajes no caben en la pantalla: quita uno, acórtalos o parte el chat en dos escenas")
        elif trato == "cifra":
            forma = forma_de(e)
            if e.get("forma") is not None and e["forma"] not in FORMAS:
                errores.append(f"{que}: `forma` es {', '.join(FORMAS)}")
            texto = _texto(e, "cifra", que, 12, errores, "falta `cifra`: la fecha, la hora, la suma o el número")
            if texto and m.cifra(texto, forma)[1] < 72 * m.u:
                errores.append(f"{que}: `cifra` es muy larga para verse grande («{texto}»): deja el número y pasa lo demás a `pie`")
            cabe(que, "arriba", _texto(e, "arriba", que, 24, errores), (560 * m.u, 62 * m.u, 1))
            cabe(que, "pie", _texto(e, "pie", que, 70, errores), m.pie)
            if forma == "calendario" and not e.get("arriba"):
                errores.append(f"{que}: el calendario lleva `arriba`: el mes o el día de la semana")
        elif trato == "giro":
            frase = _texto(e, "frase", que, 60, errores, "falta `frase`: lo que cambia la historia, en pocas palabras")
            cabe(que, "frase", frase, m.giro(frase))
    if errores:
        return errores

    # La variedad: ni un solo fondo, ni un solo tratamiento.
    vistos = {firma(e) for e in escenas}
    if len(vistos) < 2:
        errores.append("toda la historia va sobre un solo fondo: cada parte lleva su propia escena, con lo que se cuenta ahí "
                       "(un lugar, una persona, un mensaje, un objeto, una cifra o el giro)")
    elif len({e["trato"] for e in escenas}) < 3:
        errores.append(f"solo usa {' y '.join(sorted({e['trato'] for e in escenas}))}: una historia pide al menos 3 tratamientos distintos "
                       f"(hay {', '.join(TRATOS)})")
    for k in range(len(escenas) - 1):
        if firma(escenas[k]) == firma(escenas[k + 1]):
            errores.append(f"escenas {k + 1} y {k + 2}: se ve lo mismo en las dos: cambia una")
        elif (sigue := refs(escenas[k])[-1:]) and sigue == refs(escenas[k + 1])[:1]:
            errores.append(f"escenas {k + 1} y {k + 2}: «{sigue[0]}» sigue de una a la otra: pon otra cosa en medio")
    for k in range(len(escenas) - 2):
        if escenas[k]["trato"] == escenas[k + 1]["trato"] == escenas[k + 2]["trato"]:
            errores.append(f"escenas {k + 1} a {k + 3}: tres seguidas de «{escenas[k]['trato']}»: cambia el tratamiento de una")
    giros = [k for k, e in enumerate(escenas) if e["trato"] == "giro"]
    if not giros:
        errores.append("falta el giro: una escena con `trato` «giro» y su `frase`, donde la historia cambia")
    elif giros[0] == 0:
        errores.append("escena 1: el giro no abre la historia: empieza por su escena más fuerte y déjalo para cuando cambie todo")
    elif len(giros) > 2:
        errores.append(f"tiene {len(giros)} giros: con más de dos, ninguno pesa")
    return errores


def refs(e: dict) -> list[str]:
    """Las fotos y los clips de una escena, en su orden."""
    return [str(i.get("foto") or i.get("clip")) for i in e.get("material") or []]


def firma(e: dict) -> str:
    """Lo que se ve en una escena, para saber si otra enseña lo mismo."""
    material = "|".join(str(i.get("foto") or i.get("clip")) + f"@{i.get('desde') or 0}" for i in e.get("material") or [])
    if e["trato"] in ("mensaje", "cifra", "giro"):
        propio = str(e.get("mensajes") or e.get("cifra") or e.get("frase"))
        return f"{e['trato']}:{propio}"
    if material:
        return material
    return f"{e.get('dibujo')}:{e.get('personas')}:{e.get('pose')}" if e["trato"] == "persona" else str(e.get("dibujo"))


def anclas(escenas: list[dict]) -> list[dict]:
    """Las escenas y, detrás de cada una, los mensajes que traen su `palabra`, en el orden en que se dicen."""
    fuera = []
    for k, e in enumerate(escenas):
        fuera.append({**{x: e[x] for x in ("palabra", "vez") if x in e}, "_k": k})
        for j, g in enumerate(e.get("mensajes") or []):
            if g.get("palabra"):
                fuera.append({**{x: g[x] for x in ("palabra", "vez") if x in g}, "_k": k, "_j": j})
    return fuera


def anclar_escenas(escenas: list[dict], dichas: list[str], donde: str) -> list[str]:
    """Lo que falla al buscar cada `palabra` en lo dicho, con el nombre de su escena o de su mensaje."""
    lista = anclas(escenas)

    def nombre(m) -> str:
        a = lista[int(m.group(1)) - 1]
        return f"escena {a['_k'] + 1}" + (f" mensaje {a['_j'] + 1}" if "_j" in a else "")

    return [re.sub(r"^momento (\d+)", nombre, x).replace("el momento anterior", "la anterior") for x in anclar(lista, dichas, donde)[1]]


def estimar(escenas: list[dict], dichas: list[str]) -> tuple[list[dict], float]:
    """Los tiempos sin voz: cada palabra del guion a `RITMO` por segundo."""
    total = max(len(dichas) / RITMO, 1.0)
    lista = anclas(escenas)
    indices, _ = anclar(lista, dichas, "el guion")
    return con_tiempos(escenas, [{**a, "t0": i / RITMO} for a, i in zip(lista, indices)], total), total


def entrada(e: dict) -> float:
    """Lo que tarda en entrar una escena, en cuadros enteros: `ENTRA`, o menos si la escena es muy corta."""
    return max(1, round(min(ENTRA, (e["t1"] - e["t0"]) * 0.35) * 30)) / 30


def repartir(e: dict, abre: bool = False) -> None:
    """El `t` de cada mensaje de un chat: el de su palabra o, sin ella, repartido entre los que sí la dicen."""
    globos = e.get("mensajes") or []
    if not globos:
        return
    fin = e["t0"] + (e["t1"] - e["t0"]) * 0.75
    t = {j: g["t"] for j, g in enumerate(globos) if "t" in g}
    # El primero, ya en pantalla si el chat abre el video; si no, cuando su tarjeta ha entrado.
    pronto = e["t0"] if abre else min(e["t0"] + entrada(e) + 0.15, fin)
    t.setdefault(0, min([pronto, *t.values()]))
    t.setdefault(len(globos) - 1, max(fin, *t.values()))
    for j, g in enumerate(globos):
        a, b = max(i for i in t if i <= j), min(i for i in t if i >= j)
        g["t"] = max(pronto, t[a] if a == b else t[a] + (t[b] - t[a]) * (j - a) / (b - a))


def con_tiempos(escenas: list[dict], anclados: list[dict], total: float) -> list[dict]:
    """Cada escena con su `t0` y su `t1`, y cada mensaje con su `t`, desde el `t0` de cada ancla."""
    fuera = [{**e, **({"mensajes": [dict(g) for g in e["mensajes"]]} if e.get("mensajes") else {})} for e in escenas]
    for a in anclados:
        if "_j" in a:
            fuera[a["_k"]]["mensajes"][a["_j"]]["t"] = a["t0"]
        else:
            fuera[a["_k"]]["t0"] = a["t0"]
    for k, e in enumerate(fuera):
        e["t0"] = 0.0 if k == 0 else e["t0"]
    for k, e in enumerate(fuera):
        e["t1"] = max(fuera[k + 1]["t0"] if k + 1 < len(fuera) else total, e["t0"] + 1 / 30)
        repartir(e, abre=k == 0)
    return fuera


# ------------------------------------------------------------------ el plan: qué cambia y cuándo

def cortar(a: float, b: float) -> list[tuple[float, float]]:
    """Un tramo partido en encuadres iguales, ninguno de más de `TOPE`."""
    n = max(1, math.ceil((b - a) / TOPE - 1e-6))
    puntos = [fr(a + (b - a) * i / n) for i in range(n + 1)]
    return list(zip(puntos, puntos[1:]))


def tomas(e: dict) -> list[dict]:
    """
    Los encuadres de una escena, en orden: `t0`, `t1`, `n` (el número de encuadre de esa cosa) y `j` (cuál de su
    `material`; 0 en lo dibujado). En un chat, cada globo ya es un cambio: solo se corta donde pasa mucho entre dos.
    """
    if e["trato"] == "mensaje":
        marcas = [e["t0"], *(g["t"] for g in e["mensajes"]), e["t1"]]
        fuera, inicio = [], e["t0"]
        for a, b in zip(marcas, marcas[1:]):
            for x, _ in cortar(a, b)[1:]:
                fuera.append((inicio, x))
                inicio = x
        fuera.append((inicio, e["t1"]))
        return [{"t0": a, "t1": b, "n": n, "j": 0} for n, (a, b) in enumerate(fuera)]
    cosas = max(1, len(e.get("material") or [])) if e["trato"] in ("lugar", "persona", "objeto") else 1
    paso = (e["t1"] - e["t0"]) / cosas
    return [{"t0": a, "t1": b, "n": n, "j": j} for j in range(cosas)
            for n, (a, b) in enumerate(cortar(e["t0"] + j * paso, e["t0"] + (j + 1) * paso))]


def cambios(escenas: list[dict]) -> list[float]:
    """Los segundos en que cambia lo que se ve: cada encuadre y cada globo del chat."""
    return sorted({fr(t) for e in escenas for t in [*(x["t0"] for x in tomas(e)), *(g["t"] for g in e.get("mensajes") or [])]})


def revisar_ritmo(escenas: list[dict], total: float, estimado: bool = True) -> list[str]:
    """
    Lo que dura cada cosa, con los tiempos ya puestos (estimados del guion, o los de la voz): una sola foto o un solo
    dibujo no aguanta más de `MATERIAL_TOPE`, ni un mismo material más del 40 % del video.
    """
    errores, por_ref, aprox = [], {}, "unos " if estimado else ""
    # Lo que `--revisa` dio por bueno no se rechaza después por lo que la voz tarde de más.
    tope, parte = (MATERIAL_TOPE, 0.4) if estimado else (MATERIAL_TOPE * 1.35, 0.5)
    for k, e in enumerate(escenas):
        cosas = e.get("material") if e["trato"] in ("lugar", "persona", "objeto") else None
        dura = e["t1"] - e["t0"]
        cada = dura / max(1, len(cosas or []))
        if e["trato"] == "mensaje":
            marcas = [e["t0"], *(g["t"] for g in e["mensajes"]), e["t1"]]
            cada = max(b - a for a, b in zip(marcas, marcas[1:]))
        if cada > tope:
            remedio = "súmale `material` o parte la escena en dos" if cosas else "pártela: otra escena con lo que se cuenta después"
            errores.append(f"escena {k + 1} ({e['trato']}): lo mismo en pantalla {aprox}{cada:.0f} s; el tope es {MATERIAL_TOPE:.0f}: {remedio}")
        # También lo que va de fondo de un chat, una cifra o el giro, si la escena lo dice: la misma foto detrás de todo es un solo fondo.
        for item in e.get("material") or ([{"dibujo": e["dibujo"]}] if e.get("dibujo") else []):
            ref = str(item.get("foto") or item.get("clip") or item.get("dibujo"))
            por_ref[ref] = por_ref.get(ref, 0) + dura / max(1, len(e.get("material") or []))
    for ref, s in por_ref.items():
        if s > total * parte:
            errores.append(f"«{ref}» se ve {aprox}{s:.0f} de {total:.0f} s: es casi un solo fondo; dale su propio material a otras partes")
    giro = next((e for e in escenas if e["trato"] == "giro"), None)
    if giro and not 0.25 <= giro["t0"] / total <= 0.95:
        errores.append(f"el giro cae en el {giro['t0'] / total:.0%} de la historia: va cuando ya se sabe qué está en juego y antes del final")
    return errores


def cues(escenas: list[dict], total: float, con_post: bool = False) -> list[tuple[float, str, float]]:
    """Los efectos, en (segundo, sonido, volumen): los mismos para la mezcla y para las pistas del Editor."""
    fuera: list[tuple[float, str, float]] = []
    if con_post:
        fuera += [(0.05, "pop", 0.35), (T_POST - 0.4, "whoosh", 0.22)]
    for k, e in enumerate(escenas):
        t = e["t0"]
        if e["trato"] == "giro":
            fuera.append((t, "golpe", 0.55))
        elif e["trato"] == "mensaje":
            fuera += [(g["t"], "pop", 0.32) for g in e["mensajes"]]
        elif e["trato"] == "cifra":
            fuera.append((t + 0.1, "upvote", 0.3))
        elif k and not (con_post and t < T_POST):
            # Se oye el cambio de sitio, no cada corte: si todos suenan, ninguno se nota.
            if e["trato"] == "lugar" or k % 3 == 0:
                fuera.append((max(0.0, t - 0.12), "whoosh", 0.16))
    if total > 5:
        fuera.append((max(0.0, total - 0.6), "outro", 0.22))
    return sorted(fuera)


# ------------------------------------------------------------------ dibujar cada escena

# Los encuadres de una misma cosa: escala al entrar, escala al salir y hacia dónde mira (en % del cuadro).
ENCUADRES = ((1.02, 1.1, 50, 46), (1.42, 1.5, 50, 40), (1.32, 1.22, 66, 48), (1.6, 1.52, 38, 42))


def vestidas(e: dict) -> list[dict]:
    """Las personas dibujadas de una escena, cada una con su ropa."""
    return [{**q, "ropa": q.get("ropa") or ("acento", "clara")[i]} for i, q in enumerate(e.get("personas") or [{}])]


def semilla_de(datos: dict) -> int:
    """Lo que varía de una historia a otra en sus dibujos: sale de su título."""
    return zlib.crc32(str(datos["portada_titulo"]).encode("utf-8")) % 997


class Escenas:
    def __init__(self, c: Comp, tono: str, semilla: int):
        self.c, self.tono, self.semilla = c, tono, semilla
        self.m = Medidas(c.ancho, c.alto, tono)
        self.t = dibujos.TONOS[tono]
        self.lisos = 0  # los fondos que puso el director: van variando

    # ---- piezas comunes
    def sale(self, k: int, e: dict) -> float:
        """Desde cuándo se ve lo que va sobre el fondo de una escena: cuando el fondo ya tapó a la anterior."""
        return fr(e["t0"]) + entrada(e) if k and e["trato"] != "giro" else e["t0"]

    def entra(self, id: str, k: int, e: dict) -> None:
        """Cómo tapa una escena a la anterior: solo recorte u opacidad, que no chocan con el encuadre."""
        if not k:
            return
        lado = k % 2
        de, a = {
            "fundido": ({"opacity": 0}, {"opacity": 1}),
            "iris": ({"clipPath": "circle(0% at 50% 42%)"}, {"clipPath": "circle(120% at 50% 42%)"}),
            "barrido": ({"clipPath": f"inset(0% {'0% 0% 100%' if lado else '100% 0% 0%'})"}, {"clipPath": "inset(0% 0% 0% 0%)"}),
            "pagina": ({"clipPath": "inset(100% 0% 0% 0%)"}, {"clipPath": "inset(0% 0% 0% 0%)"}),
            "diagonal": ({"clipPath": "polygon(0% 0%, 0% 0%, -40% 100%, -40% 100%)"}, {"clipPath": "polygon(0% 0%, 140% 0%, 100% 100%, -40% 100%)"}),
        }[VESTIDO[self.tono]["entra"]]
        js = lambda d: "{" + ",".join(f"{x}:{y!r}" for x, y in d.items())  # noqa: E731
        self.c.at(f'tl.fromTo("#{id}",{js(de)}}},{js(a)},duration:{entrada(e):.4f},ease:"power2.inOut",immediateRender:false}},{fr(e["t0"]):.4f});')

    def camara(self, sel: str, pasos: list[dict], k: int, foco=None, var: bool = False, suave: float = 1.0) -> None:
        """Cada encuadre de una cosa, con su acercamiento lento. `var`: por la variable `--hn-zoom` (los clips)."""
        for p in pasos:
            a, b, x, y = ENCUADRES[p["n"] % len(ENCUADRES)]
            if k % 2 and p["n"] == 0:
                a, b = b, a
            a, b = 1 + (a - 1) * suave, 1 + (b - 1) * suave
            if foco and p["n"]:
                x, y = foco[0] * 100, foco[1] * 100
            de = f'{{"--hn-zoom":{a:.3f}}}' if var else f'{{scale:{a:.3f},transformOrigin:"{x:.0f}% {y:.0f}%"}}'
            al = f'"--hn-zoom":{b:.3f}' if var else f"scale:{b:.3f}"
            self.c.at(f'tl.fromTo("{sel}",{de},{{{al},duration:{max(p["t1"] - p["t0"], 1 / 30):.4f},ease:"none",immediateRender:false}},{fr(p["t0"]):.4f});')

    def cola(self, e: dict) -> float:
        """Hasta dónde sigue el fondo de una escena: un poco más, debajo de la entrada de la siguiente."""
        return min(self.c.dur, e["t1"] + 0.34)

    def dibujo(self, k: int, e: dict, z: int, svg: str, encima: str = "", borroso: bool = False, foco=None) -> None:
        cam = self.c.uid("cam")
        estilo = ' style="filter:blur(14px) brightness(.5)"' if borroso else ""
        id = self.c.clip(e["t0"], self.cola(e), f'<div class="hn-cam" id="{cam}"{estilo}>{svg}</div>', z, pieza="adorno")
        self.camara(f"#{cam}", tomas(e), k, foco)
        self.entra(id, k, e)
        if encima:
            # La persona va en su propia capa: se acerca un poco más que el lugar y da profundidad.
            cam2 = self.c.uid("cam")
            id2 = self.c.clip(e["t0"], self.cola(e), f'<div class="hn-cam" id="{cam2}">{encima}</div>', z + 1, pieza="adorno")
            self.camara(f"#{cam2}", tomas(e), k, foco, suave=1.16)
            self.entra(id2, k, e)

    def fondo(self, k: int, e: dict, z: int, fotos: list[tuple[str, dict]]) -> bool:
        """
        El fondo de un chat, un objeto o una cifra: su foto o su lugar, desenfocado. Si la escena no dice ninguno, se
        turnan el del tono, un lugar dibujado desenfocado y el del tono en oscuro: dos seguidas nunca van sobre lo mismo.
        Devuelve si es oscuro, para la tinta de lo que va encima.
        """
        if fotos and e["trato"] != "objeto":
            self.foto(k, e, z, fotos[0][0], fotos[0][1], tomas(e), True)
            return True
        turno, dibujo = 0, e.get("dibujo") if e.get("dibujo") in dibujos.LUGARES else None
        if not dibujo:
            turno, self.lisos = self.lisos % 3, self.lisos + 1
        if dibujo or turno == 1:
            dibujo = dibujo or dibujos.LUGARES[(self.semilla + k) % len(dibujos.LUGARES)]
            self.dibujo(k, e, z, dibujos.lugar(dibujo, self.c.ancho, self.c.alto, self.tono, self.semilla + k, f"l{k}"), borroso=True)
            return True
        id = self.c.clip(e["t0"], self.cola(e), f'<div class="hn-fondo t-{self.tono}{" oscuro" if turno else ""}"></div>', z, pieza="adorno")
        self.entra(id, k, e)
        return bool(turno)

    def foto(self, k: int, e: dict, z: int, src: str, item: dict, pasos: list[dict], borroso: bool = False, luz: str = "",
             entra: bool = True) -> None:
        cam, foco = self.c.uid("cam"), item.get("foco")
        estilo = f"--hn-foco:{foco[0] * 100:.0f}% {foco[1] * 100:.0f}%;" if foco else ""
        if borroso:
            estilo += "filter:blur(16px) brightness(.45);"
        fin = self.cola(e) if pasos[-1]["t1"] >= e["t1"] - 1 / 60 else pasos[-1]["t1"]
        id = self.c.clip(pasos[0]["t0"], fin, f'<div class="hn-cam" id="{cam}" style="{estilo}"><img{marca_de(item.get("hueco"))} src="{esc(src)}"></div>{luz}', z,
                         pieza="material", hueco=item.get("hueco"))
        self.camara(f"#{cam}", pasos, k + pasos[0]["j"], foco)
        if entra:
            self.entra(id, k, e)

    def clip(self, k: int, e: dict, z: int, src: str, item: dict, pasos: list[dict], dura: float, caja_css: str = "", entra: bool = True) -> None:
        """Un clip, una capa por encuadre: sigue donde iba, vuelve a su `desde` si se acaba y va más lento si es corto."""
        foco, desde, vel = item.get("foco"), desde_de(item), velocidad_de(item)
        va = desde
        for p in pasos:
            largo = p["t1"] - p["t0"]
            util = max(dura - desde, 0.2)
            v = vel if largo * vel <= util else max(0.4, util / largo)
            if va + largo * v > dura + 0.02:
                va = desde
            fin = self.cola(e) if p["t1"] >= e["t1"] - 1 / 60 else p["t1"]
            x, y = (foco[0] * 100, foco[1] * 100) if foco else ENCUADRES[p["n"] % len(ENCUADRES)][2:]
            id = self.c.video(p["t0"], fin, src, va, z, velocidad=v, pieza="material", hueco=item.get("hueco"),
                              style=f"--hn-zoom:1;--hn-foco:{x:.0f}% {y:.0f}%;{caja_css}")
            self.camara(f"#{id}", [p], k + p["j"], foco, var=True)
            if entra and p["t0"] <= e["t0"] + 1 / 60:
                self.entra(id, k, e)
            va += largo * v

    def material(self, k: int, e: dict, z: int, suyos: list, luz: str = "") -> None:
        for j, (src, item, dura) in enumerate(suyos):
            pasos = [p for p in tomas(e) if p["j"] == j]
            if es_clip(item):
                self.clip(k, e, z + j, src, item, pasos, dura, entra=j == 0)
                if luz:
                    self.c.clip(max(pasos[0]["t0"], self.sale(k, e)), self.cola(e) if j == len(suyos) - 1 else pasos[-1]["t1"], luz, z + 5, pieza="velo")
            else:
                self.foto(k, e, z + j, src, item, pasos, luz=luz, entra=j == 0)

    def rotulo(self, k: int, e: dict, z: int, lugar: str) -> None:
        texto = str(e.get("rotulo") or "").strip()
        if not texto:
            return
        an, tam, n = self.m.rotulo
        letra = letra_de(texto, tam, an, self.m.em, n) or math.ceil(tam * 0.7)
        rid = self.c.uid("r")
        t0 = self.sale(k, e)
        id = self.c.clip(t0, self.cola(e), f'<div class="hn-rotulo t-{self.tono}" style="{lugar}">'
                         f'<div id="{rid}" style="font-size:{letra}px;max-width:{an + 80 * self.m.u:.0f}px;box-sizing:border-box"'
                         f'{caja(an, tam, self.m.fuente, n)}>{esc(texto)}</div></div>', z, pieza="texto")
        if k:
            self.c.at(f'tl.fromTo("#{id} .hn-rotulo",{{x:-46,opacity:0}},{{x:0,opacity:1,duration:0.35,ease:"power3.out",immediateRender:false}},{t0:.4f});')

    def esquina(self, k: int, derecha: bool = False) -> str:
        """Dónde va el rótulo: arriba o abajo, según la historia y la escena; siempre donde nada lo tapa."""
        u, alto = self.m.u, (self.semilla + k) % 2
        x = f"left:{self.c.ancho * 0.54:.0f}px" if derecha else f"left:{90 * u:.0f}px"
        if alto:
            return f"{x};top:{(262 if self.m.v else 92) * u:.0f}px"
        return f"{x};bottom:{(self.c.alto - (1200 if self.m.v else 800) * u):.0f}px"

    # ---- los seis tratamientos
    def lugar(self, k, e, z, suyos):
        if suyos:
            self.material(k, e, z, suyos)
        else:
            self.dibujo(k, e, z, dibujos.lugar(e["dibujo"], self.c.ancho, self.c.alto, self.tono, self.semilla + k, f"l{k}"),
                        foco=None if self.m.v else (0.64, 0.42))
        self.rotulo(k, e, z + 8, self.esquina(k))

    def persona(self, k, e, z, suyos):
        if suyos:
            self.material(k, e, z, suyos, '<div class="hn-contraluz"></div>')
        else:
            quienes = vestidas(e)
            pose = e.get("pose") or "espaldas"
            foco = ((0.5, 0.42) if pose == "espaldas" else (0.5, 0.5)) if self.m.v else (0.3, 0.42)
            self.dibujo(k, e, z, dibujos.lugar(e["dibujo"], self.c.ancho, self.c.alto, self.tono, self.semilla + k, f"l{k}"),
                        dibujos.personas(quienes, pose, self.c.ancho, self.c.alto, self.tono), foco=foco)
        # La persona ocupa el centro o la izquierda: el rótulo va arriba en vertical y a la derecha en horizontal.
        u = self.m.u
        self.rotulo(k, e, z + 8, f"left:{90 * u:.0f}px;top:{262 * u:.0f}px" if self.m.v else self.esquina(k, derecha=not suyos))

    def mensaje(self, k, e, z, suyos):
        c, m, u = self.c, self.m, self.m.u
        self.fondo(k, e, z, suyos)
        an, tam, n = m.globo
        t0, antes = self.sale(k, e), None
        globos, ids = [], []
        for g in e["mensajes"]:
            # Antes de cada respuesta, «escribiendo»: la tarjeta crece con lo que llega y nunca espera medio vacía.
            desde = fr(t0 + 0.1 if antes is None else antes + 0.5)
            if g["de"] == "otro" and g["t"] - desde >= 0.5:
                pid = c.uid("p")
                globos.append(f'<div class="hn-b otro hn-escribe" id="{pid}" style="display:none"><i></i><i></i><i></i></div>')
                c.at(f'tl.set("#{pid}",{{display:"flex"}},{desde:.4f});')
                c.at(f'tl.set("#{pid}",{{display:"none"}},{fr(g["t"]):.4f});')
                for n in range(int((g["t"] - desde) / 0.3)):
                    for i in range(3):
                        c.at(f'tl.set("#{pid} i:nth-child({i + 1})",{{opacity:{1 if n % 3 == i else 0.35}}},{fr(desde + n * 0.3):.4f});')
            antes = g["t"]
            bid = c.uid("b")
            ids.append((bid, g))
            letra = letra_de(g["texto"], tam, an, EM["Inter mixta"], n) or math.ceil(tam * 0.7)
            globos.append(f'<div class="hn-b {g["de"]}" id="{bid}" style="font-size:{letra}px;display:none"{caja(an, tam, "Inter mixta", n)}>{esc(g["texto"])}</div>')
        t = self.t
        cara = (f'<svg viewBox="0 0 74 74"><circle cx="37" cy="37" r="37" fill="{t["media"]}"/><path d="M8 60Q10 45 37 45T66 60A37 37 0 0 1 8 60Z" fill="{t["clara"]}"/>'
                f'<circle cx="37" cy="30" r="14" fill="{t["sombra"]}"/></svg>')
        alto = m.alto_chat(e["mensajes"])
        arriba = m.arriba + max(0.0, (m.abajo - m.arriba - alto) / 2)
        cam = c.uid("chat")
        nombre = letra_de(e["con"], 46 * u, m.chat_ancho - 190 * u, EM["Inter mixta"], 1) or round(33 * u)
        c.clip(t0, self.cola(e), f'<div class="hn-chat" id="{cam}" style="left:{(c.ancho - m.chat_ancho) / 2:.0f}px;top:{arriba:.0f}px;width:{m.chat_ancho:.0f}px">'
               f'<div class="hn-chat-cab">{cara}<div style="font-size:{nombre}px"{caja(m.chat_ancho - 190 * u, 46 * u, "Inter mixta")}>{esc(e["con"])}</div></div>'
               f'<div class="hn-chat-lista">{"".join(globos)}</div></div>', z + 8, pieza="tarjeta")
        if k:
            c.at(f'tl.fromTo("#{cam}",{{y:70,opacity:0}},{{y:0,opacity:1,duration:0.3,ease:"power3.out",immediateRender:false}},{t0:.4f});')
        for p in tomas(e)[1:]:
            c.at(f'tl.set("#{cam}",{{scale:{1 + 0.04 * (1 + p["n"] % 2):.2f},transformOrigin:"50% 0%"}},{fr(p["t0"]):.4f});')
        for bid, g in ids:
            c.at(f'tl.set("#{bid}",{{display:"block"}},{fr(g["t"]):.4f});')
            if not k and g["t"] <= e["t0"]:
                continue  # el que abre el video ya está en el primer cuadro
            c.at(f'tl.fromTo("#{bid}",{{scale:0.6,opacity:0}},{{scale:1,opacity:1,duration:0.26,ease:"back.out(1.5)",immediateRender:false}},{fr(g["t"]):.4f});')

    def objeto(self, k, e, z, suyos):
        c, u, v = self.c, self.m.u, self.m.v
        self.fondo(k, e, z, suyos)
        t0 = self.sale(k, e)
        con_texto = bool(str(e.get("rotulo") or "").strip())
        if suyos:
            an, al = (720 * u, 820 * u) if v else (860 * u, 660 * u)
            x = (c.ancho - an) / 2 if v or not con_texto else 100 * u
            y = (270 if con_texto else 340) * u if v else 118 * u
            lugar = f"left:{x:.0f}px;top:{y:.0f}px;width:{an:.0f}px;height:{al:.0f}px"
            for j, (src, item, dura) in enumerate(suyos):
                pasos = [{**p, "t0": max(p["t0"], t0)} for p in tomas(e) if p["j"] == j and p["t1"] > t0]
                if not pasos:
                    continue
                fin = self.cola(e) if j == len(suyos) - 1 else pasos[-1]["t1"]
                if es_clip(item):
                    # El marco va debajo (su sombra y su borde) y el clip, recortado, en su mismo sitio.
                    c.clip(pasos[0]["t0"], fin, f'<div class="hn-marco t-{self.tono}" style="{lugar}"></div>', z + 1, pieza="adorno")
                    self.clip(k, e, z + 2 + j, src, item, pasos, dura, entra=False,
                              caja_css=f"inset:auto;{lugar};border-radius:{44 if self.tono == 'frio' else 0}px")
                else:
                    cam = c.uid("cam")
                    foco = item.get("foco")
                    c.clip(pasos[0]["t0"], fin, f'<div class="hn-marco t-{self.tono}" style="{lugar}"><div class="hn-cam" id="{cam}"'
                           + (f' style="--hn-foco:{foco[0] * 100:.0f}% {foco[1] * 100:.0f}%"' if foco else "")
                           + f'><img{marca_de(item.get("hueco"))} src="{esc(src)}"></div></div>', z + 2 + j, pieza="material", hueco=item.get("hueco"))
                    self.camara(f"#{cam}", pasos, k + j, foco)
            pie = y + al + 70 * u
        else:
            lado = (720 if v else 640) * u
            x = (c.ancho - lado) / 2 if v or not con_texto else 230 * u
            y = (300 if con_texto else 390) * u if v else 130 * u
            oid, cam = c.uid("o"), c.uid("cam")
            c.clip(t0, self.cola(e), f'<div class="hn-cam" id="{cam}"><div class="hn-objeto" id="{oid}" style="left:{x:.0f}px;top:{y:.0f}px;width:{lado:.0f}px;'
                   f'height:{lado:.0f}px">{dibujos.objeto(e["dibujo"], self.tono)}</div></div>', z + 2, pieza="adorno")
            self.camara(f"#{cam}", tomas(e), 0, ((x + lado / 2) / c.ancho, (y + lado / 2) / c.alto), suave=0.62)
            if k:  # el que abre el video ya está en el primer cuadro
                c.at(f'tl.fromTo("#{oid}",{{y:90,rotation:{-9 if k % 2 else 9},opacity:0}},{{y:0,rotation:0,opacity:1,duration:0.5,ease:"back.out(1.4)",'
                     f'immediateRender:false}},{t0:.4f});')
            pie = y + lado + 90 * u
        if v:
            self.rotulo(k, e, z + 8, f"left:0;right:0;justify-content:center;top:{min(pie, 1150 * u):.0f}px")
        else:
            self.rotulo(k, e, z + 8, f"left:{1040 * u:.0f}px;top:0;height:{880 * u:.0f}px;align-items:center;width:{780 * u:.0f}px")

    def cifra(self, k, e, z, suyos):
        c, m, u = self.c, self.m, self.m.u
        oscuro = self.fondo(k, e, z, suyos)
        forma, texto = forma_de(e), str(e["cifra"]).strip()
        an, tam, fuente = m.cifra(texto, forma)
        numero = f'<div class="n" style="font-size:{int(tam)}px"{caja(an, int(tam), fuente)}>{esc(texto)}</div>'
        arriba = str(e.get("arriba") or "").strip()
        fuente_a = "JetBrains Mono" if forma in ("reloj", "recibo") else m.fuente
        tam_a = {"calendario": 62, "reloj": 44, "recibo": 44, "numero": 62}[forma] * u
        letra_a = letra_de(arriba, tam_a, 560 * u, EM[fuente_a], 1) or math.ceil(tam_a * 0.7)
        rotulo = (f'<div class="arriba" style="font-size:{letra_a}px"{caja(560 * u, tam_a, fuente_a)}>{esc(arriba)}</div>' if arriba else "")
        pie = str(e.get("pie") or "").strip()
        an_p, tam_p, n_p = m.pie
        letra_p = letra_de(pie, tam_p, an_p, m.em, n_p) or math.ceil(tam_p * 0.7)
        claro = "color:#fff;text-shadow:0 4px 20px rgba(0,0,0,.6);" if oscuro else ""
        abajo = (f'<div class="pie" style="{claro}font-size:{letra_p}px;max-width:{an_p:.0f}px"{caja(an_p, tam_p, m.fuente, n_p)}>{esc(pie)}</div>' if pie else "")
        fid = c.uid("f")
        if forma == "calendario":
            cuerpo = f'<div class="hn-hoja" id="{fid}" style="width:{620 * u:.0f}px;height:{(640 if m.v else 540) * u:.0f}px">{rotulo}{numero}</div>'
        elif forma == "reloj":
            cuerpo = f'<div class="hn-reloj" id="{fid}">{rotulo}{numero}</div>'
        elif forma == "recibo":
            cuerpo = (f'<div class="hn-recibo" id="{fid}" style="width:{746 * u:.0f}px">{rotulo}<div class="raya"></div>{numero}<div class="raya"></div>'
                      f'<div class="barras"></div></div>')
        else:
            cuerpo = f'<div class="hn-numero" id="{fid}" style="display:flex;flex-direction:column;align-items:center">{rotulo}{numero}<div class="regla"></div></div>'
        cam, t0 = c.uid("cam"), self.sale(k, e)
        fuera = f"color:#fff;--hn-fuerte:{self.t['voz']};--hn-tinta:#fff;" if oscuro and forma == "numero" else ""
        c.clip(t0, self.cola(e), f'<div class="hn-cam" id="{cam}"><div class="hn-cifra" style="{fuera}top:{m.arriba:.0f}px;height:{m.abajo - m.arriba:.0f}px;justify-content:center">'
               f'{cuerpo}{abajo}</div></div>', z + 8, pieza="tarjeta")
        self.camara(f"#{cam}", tomas(e), 0, (0.5, 0.42), suave=0.3)
        giro = {"calendario": "rotationX:-70,y:-60", "reloj": "scale:0.9", "recibo": "y:-420", "numero": "scale:1.5"}[forma]
        reposo = {"calendario": "rotationX:0,y:0", "reloj": "scale:1", "recibo": "y:0", "numero": "scale:1"}[forma]
        if k:
            c.at(f'tl.fromTo("#{fid}",{{{giro},opacity:0}},{{{reposo},opacity:1,duration:0.45,ease:"power3.out",immediateRender:false}},{t0:.4f});')
        if abajo and k:
            c.at(f'tl.fromTo("#{cam} .pie",{{y:40,opacity:0}},{{y:0,opacity:1,duration:0.4,ease:"power2.out",immediateRender:false}},'
                 f'{fr(min(t0 + 0.2, max(t0, e["t1"] - 0.1))):.4f});')

    def giro(self, k, e, z, suyos):
        c, m = self.c, self.m
        cam = c.uid("cam")
        hueco = suyos[0][1].get("hueco") if suyos else None
        foto = f'<img{marca_de(hueco)} src="{esc(suyos[0][0])}">' if suyos else ""
        id = c.clip(e["t0"], self.cola(e), f'<div class="hn-cam" id="{cam}"><div class="hn-giro-fondo t-{self.tono}">{foto}</div></div>', z,
                    pieza="material" if foto else "adorno", hueco=hueco)
        self.camara(f"#{cam}", tomas(e), 0)
        # Entra de golpe, con un destello: es el único corte sin transición de la historia.
        c.at(f'tl.fromTo("#{id}",{{filter:"brightness(2.6)"}},{{filter:"brightness(1)",duration:0.35,ease:"power2.out",immediateRender:false}},{fr(e["t0"]):.4f});')
        an, tam, n = m.giro(e["frase"])
        letra = letra_de(e["frase"].strip(), tam, an, m.em, n) or math.ceil(tam * 0.7)
        gid = c.uid("g")
        c.clip(e["t0"], self.cola(e), f'<div class="hn-giro t-{self.tono}" style="top:{m.arriba:.0f}px;height:{m.abajo - m.arriba:.0f}px"><div id="{gid}" '
               f'style="font-size:{letra}px;max-width:{an + 6:.0f}px"{caja(an, tam, m.fuente, n)}>{esc(e["frase"].strip())}</div></div>', z + 8, pieza="texto")
        c.at(f'tl.fromTo("#{gid}",{{scale:1.5,opacity:0}},{{scale:1,opacity:1,duration:0.32,ease:"expo.out",immediateRender:false}},{fr(e["t0"]):.4f});')
        for p in tomas(e):
            a = 1.09 if p["n"] % 2 else 1.0
            c.at(f'tl.fromTo("#{gid}",{{scale:{a}}},{{scale:{a + 0.04:.2f},duration:{max(p["t1"] - p["t0"] - (0 if p["n"] else 0.34), 0.05):.4f},ease:"none",'
                 f'immediateRender:false}},{fr(p["t0"] + (0 if p["n"] else 0.34)):.4f});')


def estilo_de_voz(tono: str, ancho: int, alto: int) -> tuple[dict, int]:
    """
    El estilo con que `grupos_de_lineas` parte los subtítulos y el ancho con que medir: los de la letra del tono, de tres
    palabras en vertical (los botones de las aplicaciones tapan la derecha) y de cinco en horizontal.
    """
    from subtitulos import ESTILOS
    _, _, _, parte = VOCES[VESTIDO[tono]["voz"]]
    v = alto > ancho
    medir = ancho - (200 if v else 420)
    letra = min(ancho, alto) * parte
    return {**ESTILOS[VESTIDO[tono]["voz"]], "palabras": 3 if v else 5, "tam_v": letra / medir, "tam_h": letra / medir}, medir


def subtitulos(c: Comp, lineas: list, tono: str, z: int = 2000) -> None:
    """La voz, palabra a palabra, siempre abajo: el centro es de la escena. La que suena va del color de la historia."""
    _, _, fuente, parte = VOCES[VESTIDO[tono]["voz"]]
    _, medir = estilo_de_voz(tono, c.ancho, c.alto)
    letra = round(min(c.ancho, c.alto) * parte)
    abajo = round(c.alto * (0.255 if c.alto > c.ancho else 0.07))
    for g in lineas:
        palabras = [(a, b, linea(t)) for a, b, t in g if linea(t)]
        if not palabras or palabras[-1][1] - palabras[0][0] < 1 / c.fps:
            continue
        partes = []
        for a, b, t in palabras:
            wid = c.uid("w")
            partes.append(f'<span class="w" id="{wid}">{esc(t.upper())}</span>')
            c.at(f'tl.set("#{wid}",{{className:"w on"}},{fr(a):.4f});')
            c.at(f'tl.set("#{wid}",{{className:"w"}},{fr(b):.4f});')
        c.clip(palabras[0][0], palabras[-1][1], f'<div class="hn-voz" style="bottom:{abajo}px;font-size:{letra}px;--hn-contorno:{max(round(letra * .15), 2)}px"'
               f'{caja(medir - 120, letra, fuente)}>{" ".join(partes)}</div>', z, pieza="subtitulo")


def css_del_tono(tono: str) -> str:
    """Las letras y las variables del tono, delante de `assets/escenas.css`."""
    t, v = dibujos.TONOS[tono], VESTIDO[tono]
    caras = "".join(f'@font-face{{font-family:"{f}";src:url("fonts/{a}") format("truetype");font-display:block}}\n' for f, a in fuentes_de(tono).items())
    chat = dict(zip(("chat", "chat-cab", "chat-otro", "chat-tinta", "chat-yo", "chat-yo-tinta"), v["chat"]))
    variables = {**{x: t[x] for x in ("fondo", "fondo2", "tinta", "papel", "acento", "luz", "media", "oscura", "voz", "grado", "velo")}, **chat,
                 "sobre": v["sobre"], "fuerte": t["acento"], "letra": f'"{v["letra"][0]}"', "letra-voz": f'"{VOCES[v["voz"]][0]}"'}
    return caras + ":root{" + ";".join(f"--hn-{x}:{y}" for x, y in variables.items()) + "}\n"


def a_public(proyecto: Path, archivo: Path, k: int, j: int) -> str:
    """El material de una escena, donde Remotion lo sirve: lo de `public/` tal cual, lo demás enlazado en `public/material/`."""
    p = archivo if archivo.is_absolute() else proyecto / archivo
    pub = (proyecto / "public").resolve()
    if p.resolve().is_relative_to(pub):
        return p.resolve().relative_to(pub).as_posix()
    destino = pub / "material" / f"e{k + 1}-{j + 1}{p.suffix.lower()}"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.unlink(missing_ok=True)  # otra corrida pudo dejar ahí el material de antes
    try:
        os.link(p, destino)
    except OSError:
        shutil.copy2(p, destino)
    return f"material/{destino.name}"


def escala_del_post(titulo: str, ancho: int, alto: int) -> tuple[float, int]:
    """
    La escala de la tarjeta del hilo en horizontal y los renglones que admite su título. La de siempre (alto/1920) deja
    ilegibles el autor y los votos: aquí, la más grande con que cabe entera por encima de los subtítulos.
    """
    u = alto / 1080
    for paso in range(155, 74, -5):
        escala = paso / 100 * u
        renglones = int((alto * 0.79 - alto * 0.14 - 200 * escala) // (34 * escala * 1.35))
        if 960 * escala <= ancho * 0.86 and renglones_de(titulo, 34 * escala, 884 * escala, EM["Inter mixta"]) <= renglones:
            break
    return escala, max(2, renglones)


def armar(datos: dict, escenas: list[dict], archivos: list[list[Path]], proyecto: Path, ancho: int, alto: int, total: float,
          duracion=lambda _: 10.0, post: dict | None = None, subs: list | None = None, sonido: dict | None = None,
          audio: str | None = "sonido.wav") -> None:
    """
    `src/edicion.json` entero. `escenas` son las de `con_tiempos`; `archivos[k]`, los de su material, en su orden;
    `duracion`, la función que mide un clip; `post`, los datos de un hilo real (sin él no hay tarjeta).
    """
    proyecto, tono = Path(proyecto), datos["tono"]
    c = Comp(total, ancho, alto, editables=True, cid="reddit")
    d = Escenas(c, tono, semilla_de(datos))
    # Cada foto y cada clip con su hueco: el Editor puede poner otro en su lugar.
    material, c.huecos = con_huecos(proyecto, escenas, lambda e: e.get("palabra") or "", es_local, archivos)
    for k, e in enumerate(escenas):
        c.escena(f"{k + 1}. {TRATOS[e['trato']]}", e["t0"], e["t1"])
        suyos = [(a_public(proyecto, Path(a), k, j), item, duracion(a) if es_clip(item) else 0.0)
                 for j, (a, item) in enumerate(zip(archivos[k], material[k]))]
        getattr(d, e["trato"])(k, e, 10 + k * 20, suyos)
    c.clip(0, total, '<div class="hn-velo"></div>', 1500, pieza="velo")
    if post:
        medida, renglones = (ancho, alto), None
        if ancho > alto:
            escala, renglones = escala_del_post(str(post.get("titulo") or ""), ancho, alto)
            medida = (round(1920 * escala) + 1, round(1920 * escala))
        tarjeta_reddit(c, post, *medida, t_salida=T_POST, z=1600, renglones=renglones)
    subtitulos(c, subs or [], tono)
    c.css += [css_del_tono(tono), (SKILL / "assets" / "escenas.css").read_text(encoding="utf-8")]
    antes = Path.cwd()
    os.chdir(proyecto)  # Comp.write busca el sonido en public/, desde la raíz del proyecto
    try:
        c.write("src/edicion.json", tokens=SKILL / "assets" / "tokens.css", audio=audio, title=datos["portada_titulo"], sonido=sonido)
    finally:
        os.chdir(antes)
