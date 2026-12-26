"""montaje.py — un clip con algo propio, de `cortes.json` a su proyecto del Editor: qué trozos del video lleva, cuánto dura
cada uno y qué va encima (`piezas.Mesa`). Y la compilación, que son los mismos clips, uno tras otro, en horizontal.

Un corte sin nada de esto no pasa por aquí: sale como siempre (`hacer.py`).

Todos los segundos de `cortes.json` son del video fuente, los de la transcripción. Lo que se dice va en `texto`; su voz, en
`fuentes/voz/<n>-<nombre>-intro.wav` y `-cierre.wav`. Sin ella, las mismas palabras se leen sobre la imagen.
"""
import array
import json
import math
import os
import random
import shutil
import subprocess
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

# La suya y la de video-base: con `python -I` ninguna está.
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))

import dueno
import piezas
import sellos
from piezas import COLA, CORTE_SUTIL, DEBAJO, LEE, PLANO, QUEDA, RESPIRO, SOLO, Mesa

import encuadre
import monetizar

# Lo que se ve el gancho, y desde cuándo: ya está en el primer cuadro.
GANCHO = 2.6
# Dónde queda la cara en el alto de una toma: los ojos, en el tercio de arriba.
CARA_Y = 0.38
# Lo que mide una cara, en partes del cuadro, cuando nadie la midió: la caja que no se tapa.
CARA = {"vertical": (0.22, 0.13), "horizontal": (0.09, 0.17)}
# Media cara de alguien que también sale, en partes del ancho del video: lo que no puede quedar partido por el borde.
MEDIA_CARA = 0.075
PROPIAS = ("intro", "contexto", "cierre")


# ---------- Cómo está escrito ----------

def _texto(x, tope: int) -> bool:
    return isinstance(x, str) and bool(x.strip()) and len(x) <= tope


def _numero(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def _tomas_mal(lista, que: str, palabra: bool = False) -> list[str]:
    if not isinstance(lista, list) or not lista or not all(isinstance(t, dict) for t in lista):
        return [f"{que}: es una lista de `{{\"desde\": segundo, \"x\": 0.5, \"y\": 0.4, \"zoom\": 1}}`"]
    mal = []
    for n, t in enumerate(lista):
        if not _numero(t.get("desde")) or t["desde"] < 0:
            mal.append(f"{que} {n + 1}: `desde` es un segundo del video fuente")
        for eje in ("x", "y"):
            if eje in t and not (_numero(t[eje]) and 0 <= t[eje] <= 1):
                mal.append(f"{que} {n + 1}: `{eje}` dice dónde está la cara, de 0 a 1")
        if "zoom" in t and not (_numero(t["zoom"]) and 1 <= t["zoom"] <= 2.5):
            mal.append(f"{que} {n + 1}: `zoom` va de 1 (lo más abierto) a 2.5")
        if palabra and "palabra" in t and not _texto(t["palabra"], 60):
            mal.append(f"{que} {n + 1}: `palabra` es una palabra del texto, con la que entra ese plano")
    return mal


def errores(proyecto: Path, datos: dict, cortes: list) -> list[str]:
    """Lo que falla de los campos nuevos de `cortes.json`. Uno de antes no lleva ninguno."""
    mal = [*dueno.mal(datos.get("de_quien")), *monetizar.mal_escrito(datos)]
    if datos.get("gancho_forma", "clasico") not in sellos.FORMAS:
        mal.append(f"`gancho_forma` es {', '.join(sellos.FORMAS)}")
    if datos.get("idioma", "es-419") not in sellos.FIJOS:
        mal.append(f"`idioma` es {', '.join(sellos.FIJOS)}")
    if "firma" in datos and not _texto(datos["firma"], 30):
        mal.append("`firma` es el nombre de quien comenta, hasta 30 caracteres, o se quita")
    if "credito" in datos and not isinstance(datos["credito"], bool):
        mal.append("`credito` es false para no escribir de quién es el video, o se quita")
    if "musica" in datos and not (_texto(datos["musica"], 300) and (proyecto / datos["musica"]).is_file()):
        mal.append(f"`musica`: no está {datos['musica']} (relativa a la raíz del proyecto)")
    for k, c in enumerate(cortes):
        if not isinstance(c, dict):
            continue
        que = f"corte {k + 1}"
        if "monetizar" in c and not isinstance(c["monetizar"], bool):
            mal.append(f"{que}: `monetizar` es true o false")
        if "tomas" in c:
            mal += _tomas_mal(c["tomas"], f"{que}: `tomas`")
        if "gancho_sitio" in c and c["gancho_sitio"] not in ("arriba", "abajo", "medio"):
            mal.append(f"{que}: `gancho_sitio` es arriba, abajo o medio")
        if "gancho_resaltar" in c and not _texto(c["gancho_resaltar"], 40):
            mal.append(f"{que}: `gancho_resaltar` es la palabra del gancho que va en el acento")
        if "titulo" in c and not _texto(c["titulo"], 45):
            mal.append(f"{que}: `titulo` es su nombre en la compilación, hasta 45 caracteres")
        for pieza, tope in (("intro", 420), ("cierre", 420)):
            p = c.get(pieza)
            if p is None:
                continue
            if not isinstance(p, dict):
                mal.append(f"{que}: `{pieza}` es un objeto")
                continue
            if (pieza == "intro" or "texto" in p) and not _texto(p.get("texto"), tope):
                mal.append(f"{que}: `{pieza}.texto` es lo que se dice, hasta {tope} caracteres")
            if "voz" in p and not (_texto(p["voz"], 300) and (proyecto / p["voz"]).is_file()):
                mal.append(f"{que}: no está la voz {p['voz']} (relativa a la raíz del proyecto)")
            if "planos" in p:
                mal += _tomas_mal(p["planos"], f"{que}: `{pieza}.planos`", palabra=True)
        if isinstance(c.get("cierre"), dict):
            if not _texto(c["cierre"].get("frase"), 90):
                mal.append(f"{que}: `cierre.frase` es lo que se lee del comentario, hasta 90 caracteres")
            if "pregunta" in c["cierre"] and not _texto(c["cierre"]["pregunta"], 80):
                mal.append(f"{que}: `cierre.pregunta` lleva hasta 80 caracteres o se quita")
        x = c.get("contexto")
        if x is not None:
            if not isinstance(x, dict) or not _texto(x.get("titulo"), 45):
                mal.append(f"{que}: `contexto` lleva `titulo` (hasta 45 caracteres) y `lineas`")
                continue
            if not isinstance(x.get("lineas"), list) or not 1 <= len(x["lineas"]) <= 3 or not all(_texto(r, 80) for r in x["lineas"]):
                mal.append(f"{que}: `contexto.lineas` son de 1 a 3 datos, de hasta 80 caracteres")
            if "en" in x and not (_numero(x["en"]) and _numero(c.get("desde")) and _numero(c.get("hasta")) and c["desde"] <= x["en"] < c["hasta"]):
                mal.append(f"{que}: `contexto.en` es un segundo del video fuente dentro del corte")
            if "dura" in x and not (_numero(x["dura"]) and 2.5 <= x["dura"] <= 10):
                mal.append(f"{que}: `contexto.dura` va de 2.5 a 10 segundos")
            if "sitio" in x and x["sitio"] not in ("arriba", "abajo", "arriba-derecha", "abajo-derecha"):
                mal.append(f"{que}: `contexto.sitio` es arriba, abajo, arriba-derecha o abajo-derecha")
    comp = datos.get("compilacion")
    if comp is not None:
        if not isinstance(comp, dict) or not _texto(comp.get("titulo"), 60):
            return [*mal, "`compilacion` lleva `titulo` (hasta 60 caracteres), `orden`, `razon` y `cierre`"]
        orden = comp.get("orden")
        if not isinstance(orden, list) or len(orden) < 2 or len(set(map(str, orden))) < len(orden) \
                or not all(isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= len(cortes) for n in orden):
            mal.append(f"`compilacion.orden` son los números de los clips en el orden en que van, sin repetir (del 1 al {len(cortes)})")
        if not _texto(comp.get("razon"), 300):
            mal.append("`compilacion.razon` dice por qué van en ese orden (el más fuerte abre)")
        cierre = comp.get("cierre")
        if not isinstance(cierre, dict) or not _texto(cierre.get("frase"), 90) or ("pregunta" in cierre and not _texto(cierre["pregunta"], 80)) \
                or ("texto" in cierre and not _texto(cierre["texto"], 420)):
            mal.append("`compilacion.cierre` lleva `frase` (hasta 90 caracteres) y, si quieres, `pregunta` y `texto`")
        elif "voz" in cierre and not (_texto(cierre["voz"], 300) and (proyecto / cierre["voz"]).is_file()):
            mal.append(f"`compilacion.cierre`: no está la voz {cierre['voz']}")
    return mal


def forma_de(datos: dict) -> str:
    return datos.get("gancho_forma") or "clasico"


def sello_de(datos: dict) -> str:
    """El sello de los paneles y el comentario: con el gancho de siempre, el de su misma letra."""
    return "placa" if forma_de(datos) == "clasico" else forma_de(datos)


def credito_de(datos: dict) -> str:
    return "" if datos.get("credito") is False else dueno.quien(datos)


def lleva(datos: dict, c: dict) -> bool:
    """¿Este clip se monta aquí? Uno sin nada nuevo, no: sale con lo de siempre."""
    return any(c.get(p) for p in PROPIAS) or bool(c.get("gancho") and forma_de(datos) != "clasico") or bool(credito_de(datos)) \
        or bool(datos.get("musica"))


def vestido(datos: dict, c: dict) -> dict:
    """El corte con los subtítulos y el acento de su sello, si no dice otros."""
    if forma_de(datos) == "clasico":
        return c
    s = sellos.SELLOS[sello_de(datos)]
    return {"subtitulos": s["subtitulos"], "acento": s["acento"], **c}


def voz_de(proyecto: Path, n: int, nombre: str, pieza: str, dicho: dict | None) -> Path | None:
    """La voz de una pieza: la que diga o la de su nombre. None: se lee."""
    if not dicho or not dicho.get("texto"):
        return None
    if dicho.get("voz"):
        return proyecto / dicho["voz"]
    suya = proyecto / "fuentes" / "voz" / (f"{n}-{nombre}-{pieza}.wav" if n else f"{nombre}-{pieza}.wav")
    return suya if suya.is_file() else None


# ---------- El encuadre ----------

def toma_en(tomas: list[dict], t: float) -> dict:
    """La toma que se ve en el segundo `t` del video fuente, con medio cuadro de margen: un corte cae en el cuadro más
    cercano, que puede ir un punto antes que su segundo."""
    van = sorted(tomas, key=lambda x: x["desde"])
    return next((x for x in reversed(van) if x["desde"] <= t + 0.6 / piezas.FPS), van[0])


def _sin_cortar(t: dict, otras: list[float], sw: int, sh: int, ancho: int, alto: int) -> dict:
    """La toma, más cerca si hace falta: nadie más queda con media cara en el borde. O sale entero, o no sale."""
    z = float(t.get("zoom") or 1)
    for k in range(25):
        prueba = {**t, "zoom": round(z + 0.05 * k, 2)}
        x, _, w, _ = ventana_toma(prueba, sw, sh, ancho, alto)
        a, b = x / sw, (x + w) / sw
        if prueba["zoom"] <= 2.1 and all(q + MEDIA_CARA <= a or q - MEDIA_CARA >= b or a <= q - MEDIA_CARA and q + MEDIA_CARA <= b for q in otras):
            return prueba
    return t


def encuadrado(c: dict, medidas: tuple[int, int], ancho: int, alto: int) -> dict:
    """El corte con el `zoom` de sus tomas y planos ya decidido. En horizontal caben todos en el cuadro: si hablan varios, la
    primera toma los enseña y las demás se acercan a quien habla; si no, cortar de una a otra no cambiaría nada."""
    tomas = c.get("tomas") or []
    planos = [t for pieza in ("intro", "cierre") for t in (c.get(pieza) or {}).get("planos") or []]
    gente: list[float] = []
    for t in [*tomas, *planos]:
        if (x := float(t.get("x", 0.5))) and all(abs(x - q) > 0.1 for q in gente):
            gente.append(x)
    sw, sh = medidas
    if len(gente) < 2 or not sw or not sh:
        return c

    def cerca(t: dict) -> dict:
        return _sin_cortar(t, [q for q in gente if abs(q - float(t.get("x", 0.5))) > 0.1], sw, sh, ancho, alto)

    primera = min(tomas, key=lambda t: t["desde"]) if tomas else None
    suyo = {**c}
    if tomas:
        suyo["tomas"] = [cerca(t if alto > ancho or t is primera else {**t, "zoom": 1.45 * float(t.get("zoom") or 1)}) for t in tomas]
    for pieza in ("intro", "cierre"):
        if (c.get(pieza) or {}).get("planos"):
            suyo[pieza] = {**c[pieza], "planos": [cerca(t) for t in c[pieza]["planos"]]}
    return suyo


def ventana_toma(toma: dict, sw: int, sh: int, ancho: int, alto: int) -> tuple[int, int, int, int]:
    """El recorte de una toma en la fuente, (x, y, ancho, alto): la cara al centro y en el tercio de arriba, sin salirse."""
    cw, ch, _ = encuadre.ventana(sw, sh, ancho, alto)
    z = float(toma.get("zoom") or 1)
    cw, ch = int(cw / z) // 2 * 2, int(ch / z) // 2 * 2
    x = min(max(float(toma.get("x", 0.5)) * sw - cw / 2, 0), sw - cw)
    y = min(max(float(toma.get("y", 0.4)) * sh - ch * CARA_Y, 0), sh - ch)
    return int(x) // 2 * 2, int(y) // 2 * 2, cw, ch


def filtro_tomas(tomas: list[dict], desde: float, hasta: float, sw: int, sh: int, ancho: int, alto: int) -> str:
    """El corte con sus tomas: de una a otra, corte seco, y el sonido sigue entero."""
    total = round((hasta - desde) * piezas.FPS)
    cortes = sorted({0, *(round((t["desde"] - desde) * piezas.FPS) for t in tomas if desde < t["desde"] < hasta)})
    tramos = [(a, b) for a, b in zip(cortes, [*cortes[1:], total + 2]) if b > a]
    cad = f"[0:v]fps={piezas.FPS},split={len(tramos)}" + "".join(f"[t{k}]" for k in range(len(tramos)))
    for k, (a, b) in enumerate(tramos):
        x, y, w, h = ventana_toma(toma_en(tomas, desde + a / piezas.FPS), sw, sh, ancho, alto)
        cad += (f";[t{k}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS,crop={w}:{h}:{x}:{y},"
                f"scale={ancho}:{alto}:flags=lanczos,setsar=1[u{k}]")
    return cad + ";" + "".join(f"[u{k}]" for k in range(len(tramos))) + f"concat=n={len(tramos)}:v=1:a=0,format=yuv420p[vout]"


def deriva(tomas: list[dict], desde: float, dura: float, sigue: bool) -> list[dict]:
    """Cada toma se acerca o se aleja muy despacio, por turnos, y salta en su corte: ninguna se queda quieta. Con `sigue`, la
    última acaba a tamaño entero, que es como empieza el comentario que va pegado detrás."""
    total = round(dura * piezas.FPS)
    cortes = [0, *sorted({k for t in tomas if 0 < (k := round((t["desde"] - desde) * piezas.FPS)) < total}), total]
    fuera = []
    for k, (a, b) in enumerate(zip(cortes, cortes[1:])):
        if b - a < 2:
            continue
        cerca = round(1 + min(0.06, 0.014 * (b - a) / piezas.FPS), 3)
        acerca = k % 2 == 0 and not (sigue and b == total)
        fuera += [{"t": round(a / piezas.FPS, 3), "escala": 1 if acerca else cerca},
                  {"t": round((b - (0 if b == total else 1)) / piezas.FPS, 3), "escala": cerca if acerca else 1, "curva": "lineal"}]
    # El Editor guarda 40 por clip. Con más tomas que esas ya hay cortes de sobra.
    return fuera if len(fuera) <= 40 else []


def caras_en(taller: "Taller", c: dict, a: float, b: float) -> list[tuple[float, float, float, float]]:
    """Dónde hay caras en el clip entre los segundos `a` y `b` de la fuente, en partes del cuadro ya reencuadrado."""
    ancho, alto, (sw, sh) = taller.ancho, taller.alto, taller.medidas
    if not sw or not sh:
        return []
    datos = taller.caras()
    if c.get("tomas") and not datos:
        mw, mh = CARA["vertical" if alto > ancho else "horizontal"]
        cajas = []
        for t in [toma_en(c["tomas"], a), *(t for t in c["tomas"] if a < t["desde"] < b)]:
            x, y, w, h = ventana_toma(t, sw, sh, ancho, alto)
            cx, cy = (float(t.get("x", 0.5)) * sw - x) / w, (float(t.get("y", 0.4)) * sh - y) / h
            z = float(t.get("zoom") or 1) ** 0.5
            cajas.append((cx - mw * z, cy - mh * z, cx + mw * z, cy + mh * z))
        return cajas
    if not datos:
        return []
    modo = taller.resolver(taller.fuente, c)
    tray = encuadre.trayectoria(datos, float(c["desde"]), float(c["hasta"]), ancho, alto) if modo == "persona" and not c.get("tomas") else None
    fuera = []
    for m in datos.get("muestras", []):
        if not a - 0.2 <= m["t"] <= b + 0.2:
            continue
        if c.get("tomas"):
            x, y, w, h = ventana_toma(toma_en(c["tomas"], m["t"]), sw, sh, ancho, alto)
        elif modo == "difuminado":
            h = ancho * sh / sw / alto
            x, y, w, h = 0.0, -(1 - h) * 0.42 * sh / h, float(sw), sh / h
        else:
            w, h, _ = encuadre.ventana(sw, sh, ancho, alto)
            k = min(range(len(tray["t"])), key=lambda i: abs(tray["t"][i] - (m["t"] - float(c["desde"])))) if tray else 0
            x = tray["x"][k] if tray and tray["eje"] == "x" else (sw - w) / 2
            y = tray["y"][k] if tray and tray["eje"] == "y" else (sh - h) / 2
        fuera += [((q["x"] - x) / w, (q["y"] - y) / h, (q["x"] + q["w"] - x) / w, (q["y"] + q["h"] - y) / h) for q in m["caras"]]
    return [q for q in fuera if q[2] > 0 and q[0] < 1 and q[3] > 0 and q[1] < 1]


def cara_en(taller: "Taller", c: dict, a: float, b: float) -> tuple[float, float]:
    """El centro de la cara más grande de ese tramo; sin saberla, donde suele estar."""
    cajas = caras_en(taller, c, a, b)
    if c.get("tomas") and cajas:
        # La de la persona a la que mira la toma, y no otra que también salga.
        t, (sw, sh) = toma_en(c["tomas"], a), taller.medidas
        x, y, w, h = ventana_toma(t, sw, sh, taller.ancho, taller.alto)
        cx, cy = (float(t.get("x", 0.5)) * sw - x) / w, (float(t.get("y", 0.4)) * sh - y) / h
        q = min(cajas, key=lambda q: math.hypot((q[0] + q[2]) / 2 - cx, (q[1] + q[3]) / 2 - cy))
    else:
        q = max(cajas, key=lambda q: q[3] - q[1], default=None)
    return ((q[0] + q[2]) / 2, (q[1] + q[3]) / 2) if q else (0.5, 0.42)


# ---------- El sonido ----------

def soplo(archivo: Path, dura: float = 0.6) -> Path:
    """El aire de una transición: ruido que sube y baja, siempre el mismo. No es de ningún banco."""
    if archivo.exists():
        return archivo
    tasa, azar, y, z = 48000, random.Random(28), 0.0, 0.0
    n = round(dura * tasa)
    pcm = array.array("h")
    for k in range(n):
        u = k / n
        fuerza = math.sin(math.pi * u) ** 2 * (0.55 + 0.45 * u)
        corte = 0.02 + 0.16 * math.sin(math.pi * min(u * 1.25, 1))  # se abre hacia la mitad y se cierra
        y += corte * (azar.uniform(-1, 1) - y)
        z += 0.012 * (y - z)  # fuera lo grave, que retumba
        pcm.append(round(max(-1, min(1, (y - z) * 2.4 * fuerza)) * 32000))
    if sys.byteorder == "big":
        pcm.byteswap()
    archivo.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "s16le", "-ar", str(tasa), "-ac", "1", "-i", "-", str(archivo)],
                   input=pcm.tobytes(), check=True)
    return archivo


def golpe(taller: "Taller", mesa: Mesa, en: float) -> None:
    """El golpe con que entra un gancho, el de video-base."""
    suyo = mesa.dentro / "golpe.wav"
    if not suyo.exists():
        shutil.copyfile(taller.golpe, suyo)
    mesa.audio("Golpe", suyo, en, min(0.6, taller.duracion(suyo)), 0.28)


def pausa(fuente: Path, t: float) -> float | None:
    """Si en el segundo `t` se está hablando, la pausa más cercana (a menos de 0,8 s); None si ya cae en una."""
    tasa, paso, ancho = 8000, 160, 0.8
    a = max(t - ancho, 0)
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{a:.3f}", "-i", str(fuente), "-t", f"{ancho * 2:.3f}", "-vn", "-ac", "1",
                        "-ar", str(tasa), "-f", "s16le", "-"], capture_output=True)
    pcm = array.array("h", r.stdout[:len(r.stdout) // 2 * 2])
    if sys.byteorder == "big":
        pcm.byteswap()
    fuerza = [math.sqrt(sum(x * x for x in pcm[i:i + paso]) / paso) for i in range(0, len(pcm) - paso, paso)]
    if not fuerza or max(fuerza) < 200:
        return None
    callado = [f < max(fuerza) * 0.14 for f in fuerza]
    seg = paso / tasa
    if any(callado[max(0, k)] for k in range(round((t - a) / seg) - 3, min(round((t - a) / seg) + 4, len(callado)))):
        return None
    # Una pausa son 80 ms seguidos: menos es el hueco de una consonante.
    quietas = [k + 2 for k in range(len(callado) - 3) if all(callado[k:k + 4])]
    return round(a + min(quietas, key=lambda k: abs(k * seg + a - t)) * seg, 2) if quietas else None


# ---------- El montaje ----------

@dataclass
class Taller:
    """Lo que hace falta para montar: el proyecto, la fuente y lo que ya sabe hacer `hacer.py`."""
    proyecto: Path
    datos: dict
    fuente: Path
    total: float
    medidas: tuple[int, int]
    formato: str
    ancho: int
    alto: int
    cortar: Callable[[dict, Path], Path]  # un corte, reencuadrado, a un archivo
    masterizar: Callable[[Path, Path], None]
    transcribir: Callable[[Path], dict]
    palabras: Callable[[Path], list]
    filas: Callable[..., dict]
    resolver: Callable[[Path, dict], str]
    caras: Callable[[], dict | None]
    duracion: Callable[[Path], float]
    acentos: dict
    golpe: Path


def lee(texto: str) -> float:
    return len(texto.split()) / LEE


def _mudo_a_wav(taller: Taller, origen: Path, destino: Path) -> Path:
    destino.parent.mkdir(parents=True, exist_ok=True)
    taller.masterizar(origen, destino)
    return destino


@dataclass
class Dicho:
    """Lo que dice quien comenta en una pieza: sus palabras con su tiempo, su voz si la tiene y lo que dura."""
    dichas: list
    voz: Path | None
    dura: float


def _dicho(taller: Taller, mesa: Mesa, que: str, pieza: dict, voz: Path | None) -> Dicho:
    texto = str(pieza.get("texto") or "")
    if not texto:
        return Dicho([], None, 0.0)
    if not voz:
        dura = lee(texto)
        return Dicho(piezas.decir(texto, None, dura), None, dura)
    wav = _mudo_a_wav(taller, voz, mesa.dentro / f"{que}-voz.wav")
    dura = taller.duracion(wav)
    return Dicho(piezas.decir(texto, taller.transcribir(wav).get("segmentos"), dura), wav, dura)


def _planos(c: dict, pieza: dict, largo: float, dicho: Dicho, en: float, avisos: list[str], que: str) -> list[tuple[float, dict]]:
    """Los planos de una introducción: en qué segundo entra cada uno y qué se ve. Sin decirlos, trozos del mismo clip."""
    a, b = float(c["desde"]), float(c["hasta"])
    dichos = pieza.get("planos")
    if not dichos:
        n = max(2, math.ceil(largo / 3.4))
        donde = [0.42, 0.74, 0.16, 0.9, 0.58, 0.28]
        dichos = [{"desde": a + (b - a) * donde[k % 6]} for k in range(n)]
    entra = [0.0]
    for k, p in enumerate(dichos[1:], 1):
        t = piezas.cuando(p["palabra"], dicho.dichas) if p.get("palabra") else None
        if p.get("palabra") and t is None:
            avisos.append(f"{que}: «{p['palabra']}» no está en su texto: ese plano entra por tiempo")
        # Un punto antes de la palabra: el ojo llega primero.
        entra.append(max(t + en - 0.08, entra[-1] + 0.8) if t is not None else entra[-1] + (largo - entra[-1]) / (len(dichos) - k + 1))
    van = [(piezas.cuadro(t), p) for t, p in zip(entra, dichos) if t < largo - 0.6]
    for (t, _), sigue in zip(van, [*(t for t, _ in van[1:]), largo]):
        if sigue - t > PLANO:
            avisos.append(f"{que}: un plano dura {sigue - t:.1f} s; con más de {PLANO:g} se hace largo: añade otro en `planos`")
    return van


def _corte_de(c: dict, plano: dict, dura: float, total: float) -> dict:
    """El trozo de la fuente de un plano, con su encuadre o el del clip."""
    a = max(0.0, min(float(plano["desde"]), total - dura - 0.05))
    suyo = {k: plano[k] for k in ("x", "y", "zoom") if k in plano}
    tomas = [{"desde": 0, **suyo}] if suyo else c.get("tomas")
    return {"desde": a, "hasta": a + dura, "reencuadre": c.get("reencuadre"), **({"tomas": tomas} if tomas else {})}


def poner(taller: Taller, mesa: Mesa, c: dict, n: int, nombre: str, clip: str, pre: str, voces: dict, *, suelto: bool = True, capitulo: str = "",
          sigue: tuple | None = None) -> Callable[[], None]:
    """Un corte entero en la `mesa`: su introducción, el clip y su comentario. Devuelve lo que le pone encima, que se llama
    cuando ya se sabe dónde cae cada pieza. `clip` es el id del suyo y `pre`, con el que empiezan los demás. `suelto`: con su gancho; en la compilación va con su `capitulo`."""
    datos, s = taller.datos, mesa.sello
    gancho = str(c.get("gancho") or "").strip() if suelto else ""
    clasico = forma_de(datos) == "clasico"
    dura = float(c["hasta"]) - float(c["desde"])
    intro, cierre = c.get("intro"), c.get("cierre")
    tono = {"filtro": s["tono"]["filtro"], **{k: v for k, v in s["tono"].items() if k != "filtro"}}
    calla = GANCHO if gancho else 0.0
    dentro, dicho_i, dicho_c, planos_i, planos_c = mesa.dentro, None, None, [], []

    if intro:
        dicho_i = _dicho(taller, mesa, f"{pre}-intro", intro, voces.get("intro"))
        # Sin voz, lo escrito espera a que se lea el gancho; con ella, se oye desde el principio.
        en_i = RESPIRO if dicho_i.voz else calla + 0.1
        largo = piezas.cuadro(en_i + dicho_i.dura + COLA + s["lleva"][1])
        planos_i = _planos(c, intro, largo, dicho_i, en_i, mesa.avisos, f"{nombre}: introducción")
        for k, (t, plano) in enumerate(planos_i):
            fin = planos_i[k + 1][0] if k + 1 < len(planos_i) else largo
            d = piezas.cuadro(fin - t + CORTE_SUTIL)
            trozo = _corte_de(c, plano, d + 0.1, taller.total)
            archivo = taller.cortar(trozo, dentro / f"{pre}-intro-{k + 1}.mp4")
            # Se acerca y se aleja por turnos, despacio: ningún plano está quieto.
            z = (1.0, 1.08) if k % 2 == 0 else (1.09, 1.01)
            mesa.comenta.add(f"{pre}-i{k + 1}")
            mesa.video(f"{pre}-i{k + 1}", archivo, d, {
                "volumen": DEBAJO if dicho_i.voz else SOLO, "fadeIn": 0.03, "color": tono,
                "keyframes": [{"t": 0, "escala": z[0]}, {"t": round(d, 3), "escala": z[1], "curva": "lineal"}]},
                s["lleva"] if k == len(planos_i) - 1 else None)
            planos_i[k] = (t, {**plano, "corte": trozo})

    base = taller.cortar(c, dentro / f"{pre}.mp4")
    ve = min(dura, taller.duracion(base))
    mueve = {"keyframes": deriva(c["tomas"], float(c["desde"]), ve, bool(cierre))} if c.get("tomas") else {}
    mesa.video(clip, base, ve, {"fadeIn": 0.02, **({} if cierre else {"fadeOut": 0.2}), **mueve}, None if cierre else sigue)

    if cierre:
        dicho_c = _dicho(taller, mesa, f"{pre}-cierre", cierre, voces.get("cierre"))
        en_c = 0.45
        minimo = 0.6 + lee(cierre["frase"]) + lee(cierre.get("pregunta") or "") + 1.6
        d = piezas.cuadro(max(en_c + dicho_c.dura + (QUEDA if dicho_c.dura else 0), minimo) + (sigue[1] if sigue else 0))
        # El comentario sigue donde acaba el clip, sin corte. Si el video se acaba, se vuelve a uno de sus momentos.
        cabe = float(c["hasta"]) + d + 0.1 <= taller.total
        dichos = [{"desde": float(c["hasta"]) - CORTE_SUTIL if cabe else max(0.0, float(c["desde"]) + dura * 0.4)}, *(cierre.get("planos") or [])]
        planos_c = _planos(c, {"planos": dichos}, d, dicho_c, en_c, [], f"{nombre}: comentario")
        for k, (t, plano) in enumerate(planos_c):
            fin = planos_c[k + 1][0] if k + 1 < len(planos_c) else d
            dk = piezas.cuadro(fin - t + (CORTE_SUTIL if k + 1 < len(planos_c) else 0))
            trozo = _corte_de(c, plano, dk + 0.05, taller.total)
            archivo = taller.cortar(trozo, dentro / f"{pre}-cierre-{k + 1}.mp4")
            mesa.comenta.add(f"{pre}-c{k + 1}")
            mesa.video(f"{pre}-c{k + 1}", archivo, dk, {"volumen": DEBAJO if dicho_c.voz else SOLO * 0.6, "fadeIn": 0.03},
                       sigue if k == len(planos_c) - 1 else None)
            planos_c[k] = (t, {**plano, "corte": trozo, "dura": dk})

    palabras = taller.palabras(base) if str(c.get("subtitulos") or "minimal") != "ninguno" else []

    def encima() -> None:
        en = mesa.S[clip]
        abre = mesa.S[f"{pre}-i1"] if intro else en
        paso = (s["lleva"][1] if intro else 0.0)
        aire = soplo(dentro / "soplo.wav")
        espera = 0.0
        if gancho:
            caras = [q for _, p in planos_i[:1] for q in caras_en(taller, p["corte"], p["corte"]["desde"], p["corte"]["desde"] + GANCHO)] if intro \
                else caras_en(taller, c, float(c["desde"]), float(c["desde"]) + GANCHO)
            if clasico:
                for fila in taller.filas(clip, gancho, [], None, taller.ancho, taller.alto, GANCHO, taller.formato)["textos"]:
                    mesa.textos.append({**fila, "desde": round(abre, 2), "hasta": round(abre + fila["hasta"], 2)})
            else:
                donde = mesa.gancho(gancho, abre, abre + min(GANCHO, dura if not intro else GANCHO), caras, c.get("gancho_sitio"), c.get("gancho_resaltar") or "")
                # Con el gancho abajo, los subtítulos esperan a que se vaya: dos letras juntas no se leen.
                espera = 0.0 if donde == "arriba" else calla
                golpe(taller, mesa, abre)
        if intro:
            if dicho_i.voz:
                mesa.audio("Introducción", dicho_i.voz, abre + en_i, dicho_i.dura, 1.0)
            mesa.quien_habla(abre + calla, en)
            mesa.narrar(dicho_i.dichas, abre + en_i, en, abre + calla)
            mesa.audio("Aire", aire, en - 0.18, 0.6, 0.5)
        estilo = taller.filas(clip, "", palabras, c, taller.ancho, taller.alto, dura, taller.formato)
        mesa.subtitular(estilo, en, clip, paso if intro else espera)
        libre_desde = en + (calla if gancho and not intro else paso) + 0.2
        if capitulo:
            t = en + paso + 0.15
            mesa.tarjeta("Capítulo", capitulo, [], t, t + 3.2, caras_en(taller, c, float(c["desde"]), float(c["desde"]) + 4), numero=str(voces["capitulo"]))
            mesa.audio("Aire", aire, t - 0.1, 0.6, 0.18)
            libre_desde = t + 3.4
        quien = credito_de(datos)
        if quien:
            mesa.credito(quien, libre_desde, min(libre_desde + 3.8, en + dura - 0.1))
        if x := c.get("contexto"):
            t = max(en + (float(x["en"]) - float(c["desde"]) if "en" in x else 0.6), libre_desde)
            tarda = float(x.get("dura") or min(max(1.5 + lee(" ".join([x["titulo"], *x["lineas"]])), 3.8), 7.5))
            if t + tarda > en + dura:
                mesa.avisos.append(f"{nombre}: la tarjeta de contexto no cabe entera antes de que acabe el clip")
                tarda = max(en + dura - t, 1.5)
            desde = float(c["desde"]) + t - en
            mesa.tarjeta("Contexto", x["titulo"], x["lineas"], t, t + tarda, caras_en(taller, c, desde, desde + tarda), sitio=x.get("sitio"))
            mesa.audio("Aire", aire, t - 0.1, 0.6, 0.2)
        if cierre:
            cerrar_con(mesa, taller, [(f"{pre}-c{k + 1}", p) for k, (_, p) in enumerate(planos_c)], cierre, dicho_c, en_c, aire)

    return encima


def _panel_vivo(mesa: Mesa, video: Path) -> Path:
    """El panel del comentario con la luz de su propia imagen: un cuadro del plano, muy desenfocado, bajo el color del sello."""
    archivo, V = mesa.dentro / f"mitad-{video.stem}.png", mesa.vertical
    if archivo.exists():
        return archivo
    ancho, alto = (mesa.ancho, round(mesa.alto * piezas.PARTE)) if V else (round(mesa.ancho * piezas.PARTE), mesa.alto)
    capa = mesa.dentro / "capa.png"
    sellos.panel(capa, ancho, alto, mesa.sello["panel"], mesa.acento, radio=0, opaco=0.8, filo="abajo" if V else "izquierda")
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-ss", "0.5", "-i", str(video), "-i", str(capa), "-filter_complex",
                    f"[0:v]scale={mesa.ancho}:{mesa.alto},crop={ancho}:{alto}:{0 if V else mesa.ancho - ancho}:0,scale=48:-2:flags=area,gblur=sigma=9,scale={ancho}:{alto}:flags=bicubic,eq=saturation=1.4[f];[f][1:v]overlay=format=auto",
                    "-frames:v", "1", str(archivo)], check=True)
    capa.unlink()
    return archivo


def cerrar_con(mesa: Mesa, taller: Taller, van: list[tuple[str, dict]], cierre: dict, dicho: Dicho, en: float, aire: Path) -> None:
    """El comentario encima de sus planos: el panel, la frase, la pregunta y la voz."""
    a = mesa.S[van[0][0]]
    z = mesa.S[van[-1][0]] + van[-1][1]["dura"]
    suyo = next((v for v in mesa.videos if v["id"] == van[-1][0]))
    if suyo["lleva"]:
        z -= suyo["lleva"][1] * 0.5
    pregunta = cierre.get("pregunta") or ""
    t = piezas.cuando(" ".join(pregunta.split()[:3]), dicho.dichas) if pregunta else None
    reparte = lee(cierre["frase"]) / max(lee(cierre["frase"]) + lee(pregunta), 0.1)
    cambia = a + (en + t if t is not None else 0.6 + (z - a - 0.6) * min(max(reparte, 0.4), 0.62))
    caras = [cara_en(taller, p["corte"], p["corte"]["desde"], p["corte"]["hasta"]) for _, p in van]
    mueve = mesa.comentario(cierre["frase"], pregunta, a, z, cambia, caras, [p["dura"] for _, p in van], _panel_vivo(mesa, suyo["archivo"]))
    if pregunta:
        mesa.audio("Aire", aire, cambia - 0.25, 0.6, 0.22)
    for (quien, _), kfs in zip(van, mueve):
        next(v for v in mesa.videos if v["id"] == quien)["ajuste"]["keyframes"] = kfs
    mesa.audio("Aire", aire, a - 0.05, 0.6, 0.35)
    if dicho.voz:
        mesa.audio("Comentario", dicho.voz, a + en, dicho.dura, 1.0)
    if dicho.dichas:
        mesa.narrar(dicho.dichas, a + en, a + en + dicho.dura + 0.4, x=0.5 if mesa.vertical else 0.3, ya=[cierre["frase"], pregunta])


def _acento(taller: Taller, c: dict, sello: str) -> str:
    a = str(c.get("acento") or sellos.SELLOS[sello]["acento"]).strip().lower()
    return taller.acentos.get(a) or a


def _musica(taller: Taller, mesa: Mesa) -> None:
    if m := taller.datos.get("musica"):
        wav = _mudo_a_wav(taller, taller.proyecto / m, mesa.dentro / "musica.wav")
        arriba = [(mesa.S[v["id"]], mesa.S[v["id"]] + v["dur"]) for v in mesa.videos if v["id"] in mesa.comenta]
        mesa.musica(wav, taller.duracion(wav), arriba)


def _apretar(hacer: Callable[[int], Mesa]) -> Mesa:
    """El Editor guarda 40 textos: si no caben, los renglones se juntan y, si aún no, lo que se comenta va de subtítulo."""
    for cuanto in (0, 1, 2):
        mesa = hacer(cuanto)
        if len(mesa.textos) <= piezas.TOPE_TEXTOS:
            return mesa
    mesa.avisos.append(f"lleva {len(mesa.textos)} textos y el Editor guarda {piezas.TOPE_TEXTOS}: quita alguna tarjeta o alguna frase")
    return mesa


def _de_cero(mesa: Mesa, cuanto: int) -> None:
    mesa.apretado = cuanto
    mesa.textos, mesa.imagenes, mesa.audios, mesa.subtitulos = [], [], [], []


def clip(taller: Taller, c: dict, n: int, nombre: str, carpeta: Path, dentro: Path, voces: dict) -> Mesa:
    """Un clip con algo propio, en su `carpeta` del Editor."""
    sello = sello_de(taller.datos)
    mesa = Mesa(carpeta, dentro, taller.ancho, taller.alto, sello, _acento(taller, c, sello), taller.datos.get("idioma", "es-419"),
                " ".join(str(taller.datos.get("firma") or "").split()))
    encima = poner(taller, mesa, c, n, nombre, f"{n}-{nombre}", "clip", voces)
    mesa.maestro = f"{n}-{nombre}"
    mesa.cerrar()

    def hacer(cuanto: int) -> Mesa:
        _de_cero(mesa, cuanto)
        encima()
        _musica(taller, mesa)
        return mesa

    return _apretar(hacer)


def compilacion(taller: Taller, cortes: list[dict], nombres: list[str], carpeta: Path, dentro: Path, voces: dict) -> tuple[Mesa, list[tuple[float, str]]]:
    """Los clips de `compilacion.orden`, uno tras otro, con su apertura, sus capítulos y su final. Devuelve también en qué
    segundo entra cada capítulo."""
    comp, datos = taller.datos["compilacion"], taller.datos
    sello = sello_de(datos)
    s = sellos.SELLOS[sello]
    mesa = Mesa(carpeta, dentro, taller.ancho, taller.alto, sello, _acento(taller, {}, sello), datos.get("idioma", "es-419"),
                " ".join(str(datos.get("firma") or "").split()))
    orden = comp["orden"]
    # La apertura: un golpe de vista a los primeros clips del orden, con el título encima.
    abre = []
    for k, n in enumerate(orden[:3]):
        c = cortes[n - 1]
        d = piezas.cuadro(1.15 + (s["lleva"][1] + 0.35 if k == min(len(orden), 3) - 1 else CORTE_SUTIL))
        trozo = _corte_de(c, {"desde": float(c["desde"]) + (float(c["hasta"]) - float(c["desde"])) * 0.55}, d + 0.1, taller.total)
        mesa.comenta.add(f"abre-{k + 1}")
        mesa.video(f"abre-{k + 1}", taller.cortar(trozo, dentro / f"abre-{k + 1}.mp4"), d, {
            "volumen": SOLO * 0.7, "fadeIn": 0.03, "color": dict(s["tono"]),
            "keyframes": [{"t": 0, "escala": 1.0 if k % 2 == 0 else 1.08}, {"t": round(d, 3), "escala": 1.08 if k % 2 == 0 else 1.0}]},
            s["lleva"] if k == min(len(orden), 3) - 1 else None)
        abre.append(trozo)
    encimas, claves = [], []
    for k, n in enumerate(orden):
        c, pre = cortes[n - 1], f"cap{k + 1}"
        # El primer clip es la copia de la que parte el Editor: lleva el nombre del video.
        clave = pre if k else "compilacion"
        titulo = c.get("titulo") or c.get("gancho") or nombres[n - 1].replace("-", " ")
        ultimo = k == len(orden) - 1
        if ultimo:
            # Su comentario y el del final irían pegados: cierra la compilación.
            c = {**c, "cierre": None}
        encimas.append(poner(taller, mesa, c, n, nombres[n - 1], clave, pre, {**voces.get(n, {}), "capitulo": k + 1}, suelto=False, capitulo=titulo,
                             sigue=None if ultimo else s["lleva"]))
        claves.append((f"{pre}-i1" if c.get("intro") else clave, titulo))
    # El final, sobre el clip que abrió: cierra donde empezó.
    cierre, c = comp["cierre"], cortes[orden[0] - 1]
    dicho = _dicho(taller, mesa, "final", cierre, voces.get("final"))
    en = 0.45
    d = piezas.cuadro(max(en + dicho.dura + QUEDA, 0.8 + lee(cierre["frase"]) + lee(cierre.get("pregunta") or "") + 2.2))
    mesa.videos[-1]["lleva"] = s["lleva"]
    trozo = _corte_de(c, {"desde": float(c["desde"]) + (float(c["hasta"]) - float(c["desde"])) * 0.2}, d + 0.05, taller.total)
    mesa.comenta.add("final-c1")
    mesa.video("final-c1", taller.cortar(trozo, dentro / "final.mp4"), d, {"volumen": DEBAJO if dicho.voz else SOLO * 0.6, "fadeIn": 0.03, "fadeOut": 0.8,
                                                                         "color": dict(s["tono"])})
    mesa.maestro = "compilacion"
    mesa.cerrar()

    def hacer(cuanto: int) -> Mesa:
        _de_cero(mesa, cuanto)
        aire = soplo(dentro / "soplo.wav")
        fin = mesa.S[claves[0][0]] + s["lleva"][1] * 0.4
        caras = [q for t in abre for q in caras_en(taller, t, t["desde"], t["hasta"])]
        mesa.gancho(comp["titulo"], 0, fin, caras, comp.get("sitio"), comp.get("resaltar") or "")
        golpe(taller, mesa, 0)
        for v, sigue in zip(mesa.videos, mesa.videos[1:]):
            if v["lleva"]:
                mesa.audio("Aire", aire, mesa.S[sigue["id"]] - 0.15, 0.6, 0.45)
        for poner_encima in encimas:
            poner_encima()
        cerrar_con(mesa, taller, [("final-c1", {"corte": trozo, "dura": d})], cierre, dicho, en, aire)
        _musica(taller, mesa)
        return mesa

    mesa = _apretar(hacer)
    entradas = [(0.0 if k == 0 else mesa.S[clave], titulo) for k, (clave, titulo) in enumerate(claves)]
    return mesa, entradas


def exportar(unir: Path, mesa: Mesa, nombre: str, formato: str, doc: dict, final: Path) -> None:
    """El MP4, con el mismo programa y las mismas opciones que el «Exportar» del Editor."""
    from momentos import guardar

    guardar(mesa.carpeta / "recortes.json", doc)
    maestro = next(v for v in mesa.videos if v["id"] == mesa.maestro)["archivo"]
    fuentes = mesa.carpeta / "fuentes.json"
    guardar(fuentes, [{"id": mesa.maestro, "ruta": str(maestro)}])
    r = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", str(unir), nombre, "--estilo", "video-clips", "--en", str(mesa.carpeta),
                        "--formato", formato, "--post", "--fuentes", str(fuentes), "--salida", str(final), "--con-subtitulos"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, "HERMIT_RENDER": "editor"})
    if r.returncode or not final.is_file():
        sys.stderr.write(r.stdout[-3000:] + r.stderr[-3000:])
        sys.exit(f"✗ {nombre}: no se pudo exportar")


# ---------- Lo que se avisa ----------

def dura_mas_o_menos(proyecto: Path, datos: dict, c: dict, n: int, nombre: str, duracion: Callable[[Path], float]) -> float:
    """Cuánto durará el clip con sus piezas, sin hacerlo: con su voz medida o, sin ella, por lo que se tarda en leer."""
    total = float(c["hasta"]) - float(c["desde"])
    for pieza in ("intro", "cierre"):
        if p := c.get(pieza):
            voz = voz_de(proyecto, n, nombre, pieza, p)
            habla = duracion(voz) if voz else lee(str(p.get("texto") or ""))
            if pieza == "intro":
                total += habla + (RESPIRO if voz else GANCHO if c.get("gancho") else 0.1) + COLA
            else:
                total += max(0.45 + habla + (QUEDA if habla else 0), 2.2 + lee(p["frase"]) + lee(p.get("pregunta") or ""))
    return total


def avisos(proyecto: Path, datos: dict, cortes: list[dict], nombres: list[str], fuente: Path, duracion: Callable[[Path], float]) -> list[str]:
    """Lo que conviene mirar antes de renderizar. Ninguno para."""
    import variedad

    fuera = dueno.avisos(datos, [k + 1 for k, c in enumerate(cortes) if not any(c.get(p) for p in PROPIAS)]) if "de_quien" in datos else []
    for k, c in enumerate(cortes):
        for lado in ("desde", "hasta"):
            if (t := pausa(fuente, float(c[lado]))) is not None:
                fuera.append(f"corte {k + 1}: en `{lado}` ({c[lado]}) se está hablando; la pausa más cercana está en {t}")
        # El gancho de siempre va en un renglón, a su tamaño: uno largo se sale del cuadro.
        if forma_de(datos) == "clasico" and any(sellos.medir(r, "archivo", 0.055 * 1080) > 0.94 * 1080 for r in str(c.get("gancho") or "").splitlines()):
            fuera.append(f"corte {k + 1}: el gancho no cabe en un renglón y se corta por los lados: hazlo más corto o elige otra `gancho_forma`")
        for pieza in ("intro", "cierre"):
            if c.get(pieza) and c[pieza].get("texto") and not voz_de(proyecto, k + 1, nombres[k], pieza, c[pieza]):
                fuera.append(f"corte {k + 1}: `{pieza}` sin voz: se leerá sobre la imagen (su voz va en fuentes/voz/{k + 1}-{nombres[k]}-{pieza}.wav)")
        # Con el gancho de siempre, los subtítulos de siempre: si lleva algo propio, son una tercera letra.
        usa = str(c.get("subtitulos") or "") or ("minimal" if forma_de(datos) == "clasico" else "")
        if usa not in ("", "ninguno") and (forma_de(datos) != "clasico" or any(c.get(p) for p in PROPIAS)):
            s = sellos.SELLOS[sello_de(datos)]
            letra = {"minimal": "bebas", "centro": "bebas", "top": "anton", "crimen": "courier", "varela": "figtree"}.get(usa, usa)
            if letra not in (s["titulo"], s["texto"]):
                fuera.append(f"corte {k + 1}: los subtítulos «{usa}» son una tercera letra; con «{forma_de(datos)}» van «{s['subtitulos']}»")
    if datos.get("monetizar") or any(c.get("monetizar") for c in cortes):
        fuera.append(de_65(datos, cortes, [dura_mas_o_menos(proyecto, datos, c, k + 1, nombres[k], duracion) for k, c in enumerate(cortes)], "llegarán"))
    if forma_de(datos) != "clasico":
        # Lo del arranque mira cómo abre un guion narrado; el de los clips es un plan, y cada uno abre con lo suyo.
        fuera += [x for x in variedad.avisos(proyecto, "cortes.json", lambda d: {"aspecto": {"gancho_forma": forma_de(d)}, "orden": []},
                                             {"gancho_forma": sellos.FORMAS}) if not x.startswith("arranque")]
    return fuera


def de_65(datos: dict, cortes: list[dict], duran: list[float], verbo: str = "llegan") -> str:
    """Qué clips llegan al minuto y pico que pide `monetizar`. Ninguno se alarga: lo decide el usuario."""
    menos = monetizar.SEGUNDOS[0]
    suyos = [k for k, c in enumerate(cortes) if c.get("monetizar", datos.get("monetizar"))]
    si, no = [k for k in suyos if duran[k] >= menos], [k for k in suyos if duran[k] < menos]
    decir = lambda ks: ", ".join(f"{k + 1} ({duran[k]:.0f} s)" for k in ks) or "ninguno"
    return f"`monetizar`: {verbo} a {menos} s: {decir(si)}. No: {decir(no)}. Ninguno se alarga solo: díselo al usuario"
