"""director.py — un video con tema, del plan a la composición: revisa lo que pide `plan.json`, prepara el material, corta sobre la
música, compone cada escena y deja `src/montaje.json` y la declaración del Editor.

Lo llama `hacer.py` cuando el plan trae `tema`; sin él, el video es el de siempre y nada de esto se usa. `h` es `hacer.py`: sus
rutas, su ffmpeg y su material con huecos son los mismos.
"""
import functools
import json
import math
import random
import re
import subprocess
import sys
from html import escape
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importa hacer.py
import temas  # noqa: E402
from componer import CERCA, DICHO, Compositor, en_pantalla, escribe, lo_que_importa, tapa  # noqa: E402
from plantas import plantas, sin_texto  # noqa: E402
import contado  # noqa: E402
import declaracion  # noqa: E402  (temas.py puso video-base en la ruta)
import monetizar  # noqa: E402
import variedad  # noqa: E402
from momentos import anclar, normal, palabras_de  # noqa: E402
from pistas import a_public, duracion_wav, firma, ganancia_musica  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo, palabras_vistas  # noqa: E402

FPS = 30
# Los cuadros de más que lleva un clip a cada lado: se ven mientras una escena pasa a otra. Los mismos que en `Tema.tsx`.
ASOMA = 15
CIERRE = 3.6  # lo que se queda la última imagen, si el plan no dice otra cosa
PARTES = ("gancho", "desarrollo", "cierre")
# La historia, si nadie dice cuánto: hacia el centro de lo que pide «Para monetizar».
HISTORIA = 74
DEL_PLAN = {"tema", "luz", "acento", "version", "idioma", "titulo", "subtitulo", "escenas", "cierre", "musica", "musica_volumen", "voz", "voz_desde",
            "voz_volumen", "subtitulos", "sfx", "monetizar", "aspecto_fijo", "nota"}
DE_ESCENA = {"tipo", "archivo", "fotos", "foco", "cuida", "planos", "planta", "titulo", "subtitulo", "pie", "segundos", "parte", "palabra", "vez", "desde", "hasta",
             "sonido", "paso", "nota"}


def huella(plan: dict) -> dict:
    """Cómo es este video, para compararlo con los de al lado."""
    escenas = [e for e in plan.get("escenas") or [] if isinstance(e, dict)]
    return {"aspecto": {"tema": plan.get("tema"), "luz": plan.get("luz")},
            "orden": [f"{e.get('tipo')}-{len(e.get('fotos') or [1])}{'-t' if e.get('titulo') else ''}" for e in escenas],
            "abre": str(plan.get("titulo") or "")}


# ---------- Revisar ----------

def _numero(v, a, b) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and a <= v <= b


def _punto(v) -> bool:
    return isinstance(v, list) and len(v) == 2 and all(_numero(x, 0, 1) for x in v)


def _cosas(e: dict) -> list[dict]:
    return [f for f in e.get("fotos") or [] if isinstance(f, dict)] if e.get("tipo") == "collage" else [e]


def errores_de(plan: dict, h) -> list[str]:
    """Todo lo que falla del plan, de una vez."""
    fuera = []
    if sobran := set(plan) - DEL_PLAN:
        fuera.append(f"clave(s) que no van: {', '.join(sorted(sobran))}" + (" (con `tema`, la apertura es `titulo` y `subtitulo` del plan)" if "intro" in sobran else ""))
    fuera += [m.replace("aspecto: ", "") for m in variedad.aspecto_mal({k: plan.get(k) for k in temas.ASPECTOS}, temas.ASPECTOS)]
    if plan.get("acento") is not None and not re.fullmatch(r"#[0-9a-fA-F]{6}", str(plan["acento"])):
        fuera.append("`acento` es un color como #d9482b, o se quita")
    if plan.get("idioma", "es-419") not in temas.FIJOS:
        fuera.append(f"`idioma` es {' o '.join(temas.FIJOS)}")
    historia = plan.get("version") == "historia"
    if plan.get("version") not in (None, "recap", "historia"):
        fuera.append("`version` es recap o historia")
    escenas = plan.get("escenas")
    if not isinstance(escenas, list) or not escenas:
        return [*fuera, "`escenas` debe ser una lista con al menos un momento"]
    duran: dict = {}
    for i, e in enumerate(escenas):
        k = f"escena {i + 1}"
        if not isinstance(e, dict) or e.get("tipo") not in ("foto", "video", "collage"):
            fuera.append(f"{k}: `tipo` debe ser foto, video o collage")
            continue
        if sobran := set(e) - DE_ESCENA:
            fuera.append(f"{k}: clave(s) que no van: {', '.join(sorted(sobran))}")
        if e["tipo"] == "collage" and not 2 <= len(_cosas(e)) <= 4:
            fuera.append(f"{k}: un collage lleva de 2 a 4 fotos en `fotos`")
        if e["tipo"] == "collage" and i == 0:
            fuera.append(f"{k}: se abre con una sola foto o un clip, la mejor imagen: el collage va después")
        for j, x in enumerate(_cosas(e)):
            q = k + (f", foto {j + 1}" if e["tipo"] == "collage" else "")
            fuera += _errores_de_archivo(q, x, e["tipo"] == "video", duran, h)
        if e["tipo"] == "video":
            a, b = e.get("desde"), e.get("hasta")
            total = duran.get(str(e.get("archivo")), 0)
            if not (_numero(a, 0, 1e6) and _numero(b, 0, 1e6) and a < b):
                fuera.append(f"{k}: faltan `desde` y `hasta`, en segundos del video")
            elif total and b > total + 0.05:
                fuera.append(f"{k}: `hasta` pasa del final del video ({total:.1f} s)")
            elif b - a < 1.2:
                fuera.append(f"{k}: el tramo dura {b - a:.1f} s; menos de 1,2 no se alcanza a ver")
            so = e.get("sonido")
            if not (so is None or isinstance(so, bool) or (isinstance(so, dict) and set(so) <= {"volumen", "habla"} and _numero(so.get("volumen", 1), 0, 2))):
                fuera.append(f"{k}: `sonido` es true, false, o {{\"volumen\": 0 a 2, \"habla\": true}}")
        elif e.get("sonido") is not None:
            fuera.append(f"{k}: `sonido` es de un video")
        if e.get("segundos") is not None and not _numero(e["segundos"], 0.9, 15):
            fuera.append(f"{k}: `segundos` va de 0,9 a 15, o se quita y lo pone el tema")
        if e.get("planos") is not None and not (e["tipo"] == "foto" and isinstance(e["planos"], list) and 1 <= len(e["planos"]) <= 4 and set(e["planos"]) <= set(CERCA)):
            fuera.append(f"{k}: `planos` es de una foto: de uno a cuatro entre {', '.join(CERCA)}")
        if e.get("parte") is not None and e["parte"] not in PARTES:
            fuera.append(f"{k}: `parte` es {', '.join(PARTES)}")
        if plan.get("voz") and not str(e.get("palabra") or "").strip() and i:
            fuera.append(f"{k}: con `voz`, cada escena dice en qué `palabra` de lo narrado entra (de una a tres seguidas)")
    for clave in ("musica", "voz"):
        r = plan.get(clave)
        if isinstance(r, str) and not (h.resolver(r).exists() or (clave == "musica" and (h.RAIZ / "public" / "assets" / "music" / Path(r).name).exists())):
            fuera.append(f"`{clave}` no existe: {r}")
        elif r not in (None, False) and not isinstance(r, str):
            fuera.append(f"`{clave}` es la ruta de un audio" + (", o false" if clave == "musica" else ""))
    for clave in ("musica_volumen", "voz_volumen"):
        if plan.get(clave) is not None and not _numero(plan[clave], 0, 1):
            fuera.append(f"`{clave}` debe ser un número entre 0 y 1")
    c = plan.get("cierre")
    if c not in (None, False) and not (isinstance(c, dict) and set(c) <= {"titulo", "subtitulo", "segundos", "fotos"} and _numero(c.get("segundos", 4), 3, 8)):
        fuera.append("`cierre` es {\"titulo\", \"subtitulo\", \"fotos\": [archivos del plan], \"segundos\": 3 a 8}, o false")
    elif isinstance(c, dict) and not (isinstance(c.get("fotos", []), list) and len(c.get("fotos", [])) in (0, 1, 2, 3)
                                      and set(map(str, c.get("fotos", []))) <= {str(x.get("archivo")) for e in escenas if isinstance(e, dict) and e.get("tipo") != "video" for x in _cosas(e)}):
        fuera.append("`cierre.fotos` son una o tres fotos que ya salen en el video")
    if fuera:
        return fuera
    if historia:
        fuera += _errores_de_historia(plan)
    # Lo escrito, contra lo que el usuario contó.
    return fuera + contado.errores(h.RAIZ, [(q, t) for q, t in textos_de(plan)], exige=historia)


def _errores_de_archivo(q: str, x: dict, video: bool, duran: dict, h) -> list[str]:
    arc = str(x.get("archivo") or "")
    if not arc:
        return [f"{q}: falta `archivo`"]
    p = h.resolver(arc)
    if not p.exists():
        return [f"{q}: no existe {arc}"]
    fuera = []
    if video:
        if arc not in duran:
            duran[arc] = h.duracion_video(p)
        if not duran[arc]:
            fuera.append(f"{q}: ffprobe no pudo leer {arc}")
    elif p.suffix.lower() not in h.TIPOS_FOTO:
        fuera.append(f"{q}: {arc} no parece una foto ({p.suffix})")
    if not (_punto(x.get("foco")) or (video and x.get("foco") is None)):
        fuera.append(f"{q}: falta `foco`: [x, y] de 0 a 1, lo que hay que mirar en {Path(arc).name} (mírala antes)")
    c = x.get("cuida")
    if c is not None and not (isinstance(c, list) and len(c) == 4 and all(_numero(v, 0, 1) for v in c) and c[2] > 0 and c[3] > 0 and c[0] + c[2] <= 1.001 and c[1] + c[3] <= 1.001):
        fuera.append(f"{q}: `cuida` es [x, y, ancho, alto] de 0 a 1: la caja de la cara o del objeto que no se corta ni se tapa")
    return fuera


def _errores_de_historia(plan: dict) -> list[str]:
    escenas = plan["escenas"]
    partes = [e.get("parte") for e in escenas]
    fuera = []
    if None in partes:
        return ["historia: cada escena dice su `parte` (gancho, desarrollo o cierre): " + ", ".join(f"falta en la {i + 1}" for i, p in enumerate(partes) if not p)]
    orden = [PARTES.index(p) for p in partes]
    if orden != sorted(orden) or set(orden) != {0, 1, 2}:
        fuera.append("historia: va un gancho, un desarrollo y un cierre, en ese orden")
    if not plan.get("voz"):
        cuentan = sum(1 for e in escenas if e.get("titulo") or e.get("subtitulo"))
        if cuentan < math.ceil(len(escenas) * 0.6):
            fuera.append(f"historia sin voz: la cuentan sus títulos, y solo {cuentan} de {len(escenas)} escenas dicen algo: al menos {math.ceil(len(escenas) * 0.6)}")
    return fuera


def textos_de(plan: dict) -> list[tuple[str, str]]:
    """Todo lo que el video escribe por el plan, con dónde está."""
    fuera = [("el título del video", plan.get("titulo")), ("el subtítulo del video", plan.get("subtitulo"))]
    for i, e in enumerate(plan["escenas"]):
        fuera += [(f"escena {i + 1}, {c}", e.get(c)) for c in ("titulo", "subtitulo")]
        fuera += [(f"escena {i + 1}, pie", x.get("pie")) for x in _cosas(e)]
    if isinstance(plan.get("cierre"), dict):
        fuera += [(f"cierre, {c}", plan["cierre"].get(c)) for c in ("titulo", "subtitulo")]
    return [(q, str(t)) for q, t in fuera if t]


def fuera_del_video(plan: dict, h) -> list[str]:
    """Las fotos y los videos de `fuentes/` que no salen: el usuario tiene que saberlo."""
    usados = {h.resolver(str(x.get("archivo"))).resolve() for e in plan["escenas"] for x in _cosas(e)}
    d = h.RAIZ / "fuentes"
    return sorted(f.relative_to(d).as_posix() for f in d.rglob("*") if f.is_file() and (f.suffix.lower() in h.TIPOS_FOTO or h.es_video(f)) and f.resolve() not in usados) if d.exists() else []


# ---------- El material ----------

def _ver(p: Path, en: float = 0):
    """La imagen en chico, para medir su luz."""
    import numpy as np
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", *(["-ss", f"{en:.2f}"] if en else []), "-i", str(p), "-frames:v", "1", "-vf", "scale=64:64,format=rgb24", "-f", "rawvideo", "-"], capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.uint8)
    return x[:64 * 64 * 3].reshape(-1, 3) / 255 if len(x) >= 64 * 64 * 3 else None


def luz(p: Path, en: float = 0) -> str:
    """El ajuste que acerca esta imagen a las demás del video, en un filtro de ffmpeg: un poco de luz, de contraste y de blanco.
    Poco a propósito: una noche sigue siendo de noche."""
    x = _ver(p, en)
    if x is None:
        return "null"
    y = x @ [0.2126, 0.7152, 0.0722]
    media = float(y.mean())
    q = sorted(y)
    rango = float(q[int(len(q) * .96)] - q[int(len(q) * .04)])
    gama = min(1.05 if media < 0.16 else 1.2, max(0.86, (0.44 / max(0.05, media)) ** 0.32))
    contraste = min(1.12, max(0.96, 1 + (0.72 - rango) * 0.22))
    medios = x[(y > 0.2) & (y < 0.85)]
    r, g, b = medios.mean(axis=0) if len(medios) > 200 else (1, 1, 1)
    gris = (r + g + b) / 3
    kr, kg, kb = (min(1.05, max(0.95, (gris / max(0.05, float(v))) ** 0.22)) for v in (r, g, b))
    return f"eq=gamma={gama:.3f}:contrast={contraste:.3f},colorchannelmixer=rr={kr:.3f}:gg={kg:.3f}:bb={kb:.3f}"


def _ficha(p: Path) -> dict:
    """El tamaño de una imagen o un video ya derecho, y si es HDR."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,color_transfer:stream_side_data=rotation", "-of", "json", str(p)], capture_output=True, text=True)
    try:
        s = json.loads(r.stdout)["streams"][0]
        w, h = int(s["width"]), int(s["height"])
    except (ValueError, KeyError, IndexError):
        sys.exit(f"✗ No se pudo leer {p.name}")
    giro = next((int(d["rotation"]) for d in s.get("side_data_list", []) if "rotation" in d), 0)
    return {"ancho": h if giro % 180 else w, "alto": w if giro % 180 else h, "hdr": s.get("color_transfer") in ("smpte2084", "arib-std-b67")}


@functools.lru_cache(maxsize=1)
def a_sdr() -> str:
    """El filtro que lleva un clip HDR de teléfono a los colores del video; vacío si este FFmpeg no trae `zscale`."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-filters"], capture_output=True, text=True)
    return "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p," if " zscale " in r.stdout else ""


def foto_lista(p: Path, h) -> tuple[str, int, int]:
    """La foto derecha, a tamaño y con su luz, en `public/media/`: su ruta y sus medidas. Lo ya hecho no se rehace."""
    media = h.RAIZ / "public" / "media"
    media.mkdir(parents=True, exist_ok=True)
    salida = media / f"{firma(p.resolve(), p.stat().st_mtime_ns, 'tema')}.jpg"
    if not salida.exists():
        tmp = salida.with_name(f"_{salida.name}")
        h.correr(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(p), "-frames:v", "1", "-vf",
                  f"scale='min(iw,2880)':'min(ih,2880)':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,{luz(p)}", "-q:v", "2", str(tmp)], f"la foto {p.name}")
        tmp.replace(salida)
    f = _ficha(salida)
    return f"media/{salida.name}", f["ancho"], f["alto"]


def clip_listo(p: Path, desde: float, cuadros: int, h) -> str:
    """El tramo del clip con lo que asoma a cada lado: derecho, a 30 fps, en SDR y sin sonido. Donde el archivo no llega, se queda
    en su primer o su último cuadro."""
    media = h.RAIZ / "public" / "media"
    media.mkdir(parents=True, exist_ok=True)
    salida = media / f"{firma(p.resolve(), p.stat().st_mtime_ns, round(desde, 3), cuadros, 'tema')}.mp4"
    if not salida.exists():
        asoma = ASOMA / FPS
        ini = max(0.0, desde - asoma)
        falta = asoma - (desde - ini)
        largo = cuadros / FPS + asoma + (desde - ini)
        f = _ficha(p)
        vf = (f"fps={FPS},tpad=start_mode=clone:start_duration={falta:.3f}:stop_mode=clone:stop_duration=2," + (a_sdr() if f["hdr"] else "")
              + f"scale='min(iw,1920)':'min(ih,1920)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,{luz(p, desde + cuadros / FPS / 2)}")
        tmp = salida.with_name(f"_{salida.name}")
        h.correr(["ffmpeg", "-nostdin", "-v", "error", "-y", "-ss", f"{ini:.3f}", "-t", f"{largo:.3f}", "-i", str(p), "-vf", vf, "-frames:v", str(cuadros + 2 * ASOMA),
                  "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709",
                  "-color_trc", "bt709", "-g", "15", "-an", "-movflags", "+faststart", str(tmp)], f"el video {p.name}")
        tmp.replace(salida)
    return f"media/{salida.name}"


# ---------- El tiempo ----------

def lectura(*textos) -> float:
    """Lo que hace falta para leerlos sin prisa, en segundos."""
    n = sum(len(palabras_de(str(t or ""))) for t in textos)
    return 1.3 + 0.34 * n if n else 0


def pide(plan: dict, azar: random.Random) -> list[float]:
    """Lo que dura cada escena si nadie lo dice: lo que se tarda en verla y leerla, y no todas igual."""
    paso = temas.PASO[plan["tema"]]
    menos, mas = paso["entre"]
    fuera = []
    for i, e in enumerate(plan["escenas"]):
        if e.get("segundos"):
            fuera.append(float(e["segundos"]))
            continue
        va = {"foto": 1.0, "video": 1.25, "collage": 1.3 + 0.14 * len(e.get("fotos") or [])}[e["tipo"]]
        if e["tipo"] == "foto" and not e.get("titulo"):
            va = 0.72 if i % 2 else 0.86
        s = paso["plano"] * va * azar.uniform(0.9, 1.14)
        s = max(s, lectura(plan.get("titulo") if i == 0 else e.get("titulo"), e.get("subtitulo"), *(x.get("pie") for x in _cosas(e))))
        s = min(max(s, menos), max(mas, 3.0))
        if e["tipo"] == "video":
            tope = float(e["hasta"]) - float(e["desde"])
            s = tope if e.get("sonido") else min(s, tope)
        fuera.append(s)
    return fuera


def cuadros(plan: dict, quiere: list[float], cierre: float, golpes: list[float] | float) -> list[int]:
    """Los cuadros de cada escena (y del cierre, al final), con cada corte sobre un golpe. `golpes`: cada cuánto cae uno, o sus
    segundos si la canción es del usuario. Un clip nunca pasa de lo que trae."""
    menos = temas.PASO[plan["tema"]]["entre"][0]
    cortes, va = [], 0.0
    for e, s in zip([*plan["escenas"], None], [*quiere, cierre]):
        tope = float(e["hasta"]) - float(e["desde"]) if e and e["tipo"] == "video" else 1e9
        fin = va + min(s, tope)
        if isinstance(golpes, float) and golpes:
            a = round(fin / golpes) * golpes
            if a - va > tope + 1e-6:
                a = math.floor((va + tope) / golpes + 1e-6) * golpes
            if a - va >= min(menos, s) * 0.8:
                fin = a
        elif golpes and e:
            a = min(golpes, key=lambda g: abs(g - fin))
            if abs(a - fin) <= 0.3 and menos * 0.8 <= a - va <= tope:
                fin = a
        cortes.append(fin)
        va = fin
    marcas = [0, *(round(c * FPS) for c in cortes)]
    return [b - a for a, b in zip(marcas, marcas[1:])]


def pulso_de(plan: dict, total: float, azar: random.Random) -> float:
    """El tiempo de su música: dentro de lo de su tema, el que deja el largo en golpes enteros."""
    a, b = temas.PASO[plan["tema"]]["pulso"]
    suyo = azar.uniform(a, b)
    return max(a, min(b, 60 * round(total * suyo / 60) / total))


# ---------- Armar ----------

def _pasos(plan: dict, h) -> list[dict]:
    """Cómo entra cada escena: el paso del tema donde el video cambia de cosa, y un corte seco donde sigue en lo mismo."""
    a, b = temas.TRANSICIONES[plan["tema"]]
    # Entre dos pasos con su efecto, uno callado: si todas las uniones se lucen, ninguna se nota.
    suave = {"familia": ("disuelve", 16)}.get(plan["tema"])
    callado = {"familia": ("disuelve", 22), "evento": ("disuelve", 22)}.get(plan["tema"], ("corte", 0))
    fuera, grandes, antes = [], 0, None
    for i, e in enumerate(plan["escenas"]):
        cambia = i > 0 and (e.get("paso") if isinstance(e.get("paso"), bool) else bool(e.get("titulo") or (e.get("parte") and e["parte"] != antes)))
        antes = e.get("parte")
        if cambia:
            tipo, n = (a, callado, b)[grandes % 3]
            grandes += 1
        else:
            tipo, n = suave if suave and i else ("corte", 0)
        fuera.append({"tipo": tipo, "n": n})
    fuera.append(dict(zip(("tipo", "n"), a)))
    return fuera


def _fotos(e: dict, ns: int, h) -> list[dict]:
    fuera = []
    for x in _cosas(e):
        p = h.resolver(str(x["archivo"]))
        if e["tipo"] == "video":
            f = _ficha(p)
            fuera.append({"src": clip_listo(p, float(e["desde"]), ns, h) if ns else "", "video": True, "ancho": f["ancho"], "alto": f["alto"]})
        else:
            src, w, al = foto_lista(p, h)
            fuera.append({"src": src, "video": False, "ancho": w, "alto": al})
        fuera[-1].update(foco=x.get("foco") or [0.5, 0.46], cuida=x.get("cuida"), pie=x.get("pie"), origen=str(x["archivo"]))
    return fuera


def _cierre(plan: dict) -> dict | None:
    """Con qué se cierra: lo que diga el plan o, sin él, la palabra neutra del tema sobre una foto del video."""
    if plan.get("cierre") is False:
        return None
    c = dict(plan.get("cierre") or {})
    c.setdefault("titulo", temas.FIJOS[plan.get("idioma", "es-419")][plan["tema"]][1])
    por_archivo = {str(x["archivo"]): x for e in plan["escenas"] if e["tipo"] != "video" for x in _cosas(e)}
    if not c.get("fotos"):
        todas = list(por_archivo)
        # Vuelve a la imagen con que abrió; con muchas, tres del camino.
        c["fotos"] = [todas[0], todas[len(todas) // 2], todas[-1]] if len(todas) >= 7 else todas[:1]
    c["cosas"] = [por_archivo[str(f)] for f in c["fotos"]]
    return c if c["cosas"] else None


def _del_cierre(cosas: list[dict], h) -> list[dict]:
    fotos = _fotos({"tipo": "collage", "fotos": cosas} if len(cosas) > 1 else {**cosas[0], "tipo": "foto"}, 0, h)
    return [{**f, "pie": None} for f in fotos]


def tiempos_de_la_voz(plan: dict, h) -> tuple[list[float], list, Path] | None:
    """Cuándo entra cada escena, por la palabra que se dice; los segmentos de la voz, y su archivo."""
    if not plan.get("voz"):
        return None
    voz = h.resolver(str(plan["voz"]))
    segmentos = h.oir(voz)
    dichas = palabras_tiempo(segmentos, float(plan.get("voz_desde", 0)))
    lista = [normal(re.sub(r"[^\w]", "", p)) for _, _, p in dichas]
    indices, errores = anclar(plan["escenas"][1:], lista, "la voz")
    if errores:
        sys.exit("✗ plan.json:\n  " + "\n  ".join(errores))
    return [0.0, *(max(0.0, dichas[i][0] - 0.12) for i in indices)], segmentos, voz


def montar(plan: dict, h, borrador: bool = False) -> dict:
    """El montaje entero, medido. Con `borrador` no escribe los clips ni el sonido: es lo que corre `--revisa`."""
    ancho, alto = h.tamano(h.RAIZ)
    vertical = alto > ancho
    tema, luz_ = plan["tema"], plan["luz"]
    semilla = h.RAIZ.name
    azar = random.Random(f"{semilla}/{tema}")
    historia = plan.get("version") == "historia"
    cierre = _cierre(plan)
    dura_cierre = float((cierre or {}).get("segundos", CIERRE)) if cierre else 0.0
    quiere = pide(plan, azar)
    voz = tiempos_de_la_voz(plan, h)
    cancion = h.musica_del_usuario(plan) if plan.get("musica") is not False else None
    pulso = 0.0
    if voz:
        entra, _, archivo = voz
        fin = float(plan.get("voz_desde", 0)) + monetizar.medir(archivo) + 0.5
        ns = [round(b * FPS) - round(a * FPS) for a, b in zip(entra, [*entra[1:], fin])]
        for i, (e, n) in enumerate(zip(plan["escenas"], ns)):
            if n < 24:
                sys.exit(f"✗ escena {i + 1}: entre su `palabra` y la siguiente hay {n / FPS:.1f} s: júntalas o ánclala antes")
            if e["tipo"] == "video" and n / FPS > float(e["hasta"]) - float(e["desde"]) + 0.05:
                sys.exit(f"✗ escena {i + 1}: la voz la tiene {n / FPS:.1f} s en pantalla y el tramo del clip dura menos: alarga `hasta` o ancla antes la siguiente")
        if cierre:
            ns.append(round(dura_cierre * FPS))
        total = sum(ns) / FPS
        pulso = pulso_de(plan, total, azar)
    else:
        if historia:
            # La historia dura lo que pide «Para monetizar»: lo que el plan no fijó se reparte hasta ahí, sin pasar de lo que
            # aguanta un plano de este tema. Si aun así no llega, falta historia: no se rellena.
            libres = [i for i, e in enumerate(plan["escenas"]) if not e.get("segundos") and e["tipo"] != "video"]
            falta = HISTORIA - dura_cierre - sum(quiere)
            mas = temas.PASO[tema]["entre"][1]
            if libres and not monetizar.SEGUNDOS[0] + 2 <= sum(quiere) + dura_cierre <= monetizar.SEGUNDOS[1] - 2:
                k = max(0.7, min(1.45, 1 + falta / sum(quiere[i] for i in libres)))
                for i in libres:
                    quiere[i] = max(lectura(plan["escenas"][i].get("titulo"), plan["escenas"][i].get("subtitulo")), min(mas + 1, quiere[i] * k))
        total = sum(quiere) + dura_cierre
        if cancion or plan.get("musica") is False:
            golpes = h.batidos_de(cancion, total + 1) if cancion else []
            ns = cuadros(plan, quiere, dura_cierre, golpes)
        else:
            pulso = pulso_de(plan, total, azar)
            ns = cuadros(plan, quiere, dura_cierre, 60 / pulso)
        if not cierre:
            ns = ns[:-1]
    if historia or plan.get("monetizar"):
        if mal := monetizar.falla(sum(ns) / FPS + (1 / FPS if vertical else 0), "La historia" if historia else "El video"):
            sys.exit(f"✗ {mal}" + ("" if voz else " Sin voz, se cuenta con más momentos (otra foto, otro plano, otro título) o con menos."))

    sube = round(alto * (0.105 if vertical else 0.13))
    con_voz = bool(voz) and plan.get("subtitulos") is not False
    comp = Compositor(tema, vertical, semilla, 60 / pulso if pulso else 0)
    pasos = _pasos(plan, h)
    escenas, usos, desde = [], [], 0
    fijos = temas.FIJOS[plan.get("idioma", "es-419")][tema]
    lista = [*plan["escenas"], *([{"tipo": "cierre", **cierre}] if cierre else [])]
    for i, (e, n) in enumerate(zip(lista, ns)):
        es_cierre = e["tipo"] == "cierre"
        habla = isinstance(e.get("sonido"), dict) and e["sonido"].get("habla") and plan.get("subtitulos") is not False
        comp.sube = sube if (con_voz and not es_cierre) or habla else 0
        fotos = _del_cierre(e["cosas"], h) if es_cierre else _fotos(e, 0 if borrador else n, h)
        titulo, subtitulo = e.get("titulo") or "", e.get("subtitulo") or ""
        if i == 0:
            titulo, subtitulo = plan.get("titulo") or titulo or fijos[0], plan.get("subtitulo") or subtitulo
        papel = "cierre" if es_cierre else "apertura" if i == 0 else "medio"
        # Las tres del cierre, si las eligió esto y no caben enteras, se quedan en la primera.
        elige = es_cierre and len(fotos) > 1 and "fotos" not in (plan.get("cierre") or {})
        for intento in ([fotos, fotos[:1]] if elige else [fotos]):
            try:
                fotos, falla = intento, ""
                c = comp.escena(fotos, n / FPS, titulo, subtitulo, papel, e.get("planta"), e.get("planos"))
                break
            except ValueError as err:
                falla = str(err)
        if falla:
            sys.exit(f"✗ plan.json:\n  {'el cierre' if es_cierre else f'escena {i + 1}'}: {falla}")
        ide = "cierre" if es_cierre else f"e{i + 1}"
        piezas = []
        if comp.sube and any(tapa(DICHO[vertical], en_pantalla(fotos[p["foto"]]["cuida"], q["a"], p["caja"])) for p in c["piezas"] if fotos[p["foto"]].get("cuida") for q in p["planos"]):
            print(f"· Aviso: escena {i + 1}: los subtítulos pasan sobre lo que se cuida: prueba otra `planta`, u otra foto")
        for p in c["piezas"]:
            f = fotos[p["foto"]]
            pie = f["pie"] and escribe(f["pie"], p["caja"][2] * 0.86, temas.TAMANOS[tema]["pie"][0 if vertical else 1],
                                       temas.LETRAS[tema]["titulo" if p["forma"] == "foto" else "rotulo"], 1, 999, 0.7)
            if pie and p["forma"] == "foto" and lugar_del_pie(p, pie, vertical, f, c.get("bloque")):  # no cabe en su papel: va sobre la foto, en letra de rótulo
                pie = escribe(f["pie"], p["caja"][2] * 0.8, 38 if vertical else 36, temas.LETRAS[tema]["rotulo"], 1, 999, 0.7)
            if f["pie"] and not pie:
                sys.exit(f"✗ plan.json:\n  escena {i + 1}: el pie «{f['pie']}» no entra bajo su foto: acórtalo")
            if pie:
                pie["lugar"] = lugar_del_pie(p, pie, vertical, f, c.get("bloque"))
            planos = [{"f0": round(x["en"] * FPS), "f1": round(x["hasta"] * FPS) if x is not p["planos"][-1] else n, "de": x["de"], "a": x["a"]} for x in p["planos"]]
            piezas.append({"material": f"{ide}-foto-{p['turno'] + 1}", "src": f["src"], **({"video": True} if f["video"] else {}), "nat": [f["ancho"], f["alto"]],
                           "caja": p["caja"], "giro": p["giro"], "forma": p["forma"], **({"poli": p["poli"]} if p.get("poli") else {}), "turno": p["turno"], "planos": planos,
                           **({"pie": pie} if pie and (p["foto"] not in {q["foto"] for q in piezas_puestas(piezas)}) else {}), "foto": p["foto"], "origen": f["origen"]})
        piezas.sort(key=lambda q: q["turno"])
        nombre = str(titulo or subtitulo).strip() or f"{ {'collage': 'Collage', 'video': 'Video'}.get(e['tipo'], 'Foto')} {i + 1}"
        escenas.append({"id": ide, "tipo": "tema", "nombre": nombre, "desde": desde, "hasta": desde + n, "planta": c["planta"], "plano": c["plano"],
                        "entra": pasos[i] if not es_cierre else pasos[-1], "piezas": piezas, **({"barrido": c["barrido"]} if c.get("barrido") else {}),
                        **({"bloque": c["bloque"]} if c.get("bloque") else {})})
        desde += n
    escenas[0]["entra"] = {"tipo": "corte", "n": 0}
    # Un paso no dura más de lo que aguanta la escena más corta de las dos.
    for a, b in zip(escenas, escenas[1:]):
        tope = min(a["hasta"] - a["desde"], b["hasta"] - b["desde"]) - 8
        if b["entra"]["n"] > tope:
            b["entra"]["n"] = max(0, tope)
    letras = {k: {x: v[x] for x in ("familia", "archivo", "alto", "juntas", "mayus")} for k, v in temas.LETRAS[tema].items()}
    fuertes = [round(k * 60 / pulso * FPS) for k in range(0, int(desde / FPS * pulso / 60) + 1, 4)] if pulso else []
    colores = temas.colores(tema, luz_, plan.get("acento"))
    return {"ancho": ancho, "alto": alto, "fps": FPS, "duracion": desde, "acento": colores["acento"], "tema": tema, "luz": luz_, "colores": colores, "letras": letras,
            "semilla": azar.randrange(1000), "golpes": fuertes, "pulso": round(pulso, 4), "escenas": escenas}


def lugar_del_pie(p: dict, pie: dict, vertical: bool, foto: dict, bloque: dict | None) -> list[int] | None:
    """Dónde va lo escrito al pie: en el papel de la foto (None) o, si ahí lo tapan los botones de la red, pisa el título o no hay
    papel, sobre la foto, a esos px de su izquierda y de su borde de abajo: donde no tape lo que se cuida."""
    x, y, w, h = p["caja"]
    fin, arriba, izq = (1440, 220, 80) if vertical else (1026, 54, 96)
    titulo = bloque and bloque["caja"]
    papel = (x, y + h, w, pie["tam"] * 1.5 + 20)
    if p["forma"] == "foto" and papel[1] + papel[3] <= fin and not (titulo and tapa(titulo, papel)):
        return None
    alto, a_la = pie["tam"] * 1.8, max(20, izq - x)
    cuidado = [en_pantalla(lo_que_importa(foto), v, p["caja"]) for q in p["planos"] for v in (q["de"], q["a"])]
    abajo = max(20, y + h - fin)
    lugares = [abajo, *range(round(abajo), round(min(h, y + h - arriba) - alto), 40)]
    for b in lugares:
        suyo = (x + a_la, y + h - b - alto, pie["ancho"] + 40, alto)
        if not any(tapa(suyo, c, 10) for c in cuidado) and not (titulo and tapa(suyo, titulo, 10)):
            return [a_la, b]
    return [a_la, abajo]


def piezas_puestas(piezas: list[dict]) -> list[dict]:
    return [p for p in piezas if p.get("pie")]


# ---------- El sonido y los subtítulos ----------

def _guarda(x, partes: tuple, nombre: str, h) -> str:
    """El audio en `work/` por lo que lleva dentro, y de ahí a `public/sonido/`. `x` se hace solo si no estaba."""
    import tonada
    f = h.RAIZ / "work" / "sonido" / f"{nombre}-{firma(*partes)}.wav"
    if not f.exists():
        x = x()
        if x is None:
            return ""
        tonada.guardar(x, f)
    # `a_public` deja un solo archivo por nombre: de la música hay una; de los efectos y los clips, varios a la vez.
    return a_public(f, nombre if nombre == "musica" else f.stem, h.RAIZ)


def sonar(plan: dict, datos: dict, voz, h) -> tuple[dict | None, list]:
    """Las pistas del video (música, voz, y el sonido de los clips con los efectos), y lo que se oyó en los clips donde alguien
    habla: (segundo en que empieza, sus segmentos, segundo en que su escena acaba)."""
    import numpy as np
    import sonidos
    import tonada
    tema, dur = plan["tema"], datos["duracion"] / FPS
    sfx, tramos, dicho = [], [], []

    def pista(rel: str, t: float, volumen: float) -> None:
        a = max(0, round(t * FPS))
        n = max(1, round(duracion_wav(h.RAIZ / "public" / rel) * FPS))
        sfx.append({"src": rel, "desde": a, "hasta": min(datos["duracion"], a + n), "volumen": round(volumen, 3)})

    for e, s in zip(plan["escenas"], datos["escenas"]):
        so = e.get("sonido")
        if not so:
            continue
        so = so if isinstance(so, dict) else {}
        p = h.resolver(str(e["archivo"]))
        t0, t1 = s["desde"] / FPS, s["hasta"] / FPS
        # Entra un poco antes que su imagen y se queda un poco después, si el clip y el video lo dan.
        antes = min(sonidos.ADELANTA, float(e["desde"]), t0)
        despues = min(sonidos.QUEDA, dur - t1)
        habla = bool(so.get("habla"))
        largo = antes + (t1 - t0) + despues
        rel = _guarda(lambda: sonidos.del_clip(p, float(e["desde"]) - antes, largo, habla), (p.resolve(), p.stat().st_mtime_ns, e["desde"], round(largo, 3), habla, 2), "clip", h)
        if not rel:
            print(f"  ⚠ {p.name} no trae sonido que se oiga: su escena va con la música", flush=True)
            continue
        pista(rel, t0 - antes, float(so.get("volumen", 1)))
        tramos.append((t0 - antes, t1 + despues, habla))
        if habla and plan.get("subtitulos") is not False:
            dicho.append((t0 - antes, h.oir(h.RAIZ / "public" / rel), t1))
    if plan.get("sfx") is not False:
        grandes = 0
        for i, s in enumerate(datos["escenas"]):
            t = s["desde"] / FPS
            if any(a - .3 < t < b + .1 and habla for a, b, habla in tramos):
                continue
            if s["entra"]["tipo"] not in ("corte", "disuelve"):
                # El golpe del paso cae en el corte. Cada cuatro, uno va solo con la música: si todo suena, nada pasa.
                if grandes % 4 != 3:
                    rel = _guarda(lambda: sonidos.efecto(tema, "paso", grandes % 6), (tema, "paso", grandes % 6, 1), "paso", h)
                    pista(rel, t - {"viaje": .28, "familia": .4, "evento": .7, "producto": .2, "deporte": .2}[tema], {"viaje": .2, "familia": .26, "evento": .13, "producto": .2, "deporte": .26}[tema])
                grandes += 1
            if len(s["piezas"]) > 1 and s["planta"] not in ("lupa",):
                rel = _guarda(lambda: sonidos.efecto(tema, "cae", i % 3), (tema, "cae", i % 3, 1), "cae", h)
                pista(rel, t + {"viaje": .3, "familia": .45, "evento": .35, "producto": .28, "deporte": .17}[tema], {"viaje": .22, "familia": .2, "evento": .1, "producto": .16, "deporte": .2}[tema])
    sonido: dict = {}
    cancion = h.musica_del_usuario(plan) if plan.get("musica") is not False else None
    if plan.get("musica") is not False:
        archivo = voz[2] if voz else None
        cortes = [s["desde"] / FPS * datos["pulso"] / 60 for s in datos["escenas"] if s["entra"]["n"]] if datos["pulso"] else []

        def cama():
            if cancion:
                x = sonidos.leer(cancion, 0, dur, vueltas=True)
            else:
                x = tonada.componer(tema, h.RAIZ.name, datos["pulso"], dur * datos["pulso"] / 60, cortes)
            n = int(dur * tonada.SR)
            return sonidos.ceder(np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n], tramos)
        rel = _guarda(cama, (tema, h.RAIZ.name, dur, datos["pulso"], cortes, tramos, sonidos.CEDE, cancion and (cancion.resolve(), cancion.stat().st_mtime_ns), 3), "musica", h)
        sonido["musica"] = {"src": rel, "volumen": float(plan.get("musica_volumen", 0.5 if voz else 0.9)),
                            "ganancia": ganancia_musica(archivo, float(plan.get("voz_desde", 0)), dur, 0.05 if not cancion else 0.25, 1.6 if cancion else 0.1)}
    if voz:
        rel = a_public(voz[2], "voz", h.RAIZ)
        a = round(float(plan.get("voz_desde", 0)) * FPS)
        sonido["voz"] = {"src": rel, "desde": a, "hasta": min(datos["duracion"], a + round(duracion_wav(h.RAIZ / "public" / rel) * FPS)), "volumen": float(plan.get("voz_volumen", 1.0))}
    if sfx:
        sonido["sfx"] = sfx
    usados = {Path(x["src"]).name for x in sfx}
    for viejo in (h.RAIZ / "public" / "sonido").glob("*.wav"):
        if re.match(r"(paso|cae|clip)-", viejo.name) and viejo.name not in usados:
            viejo.unlink(missing_ok=True)
    return sonido or None, dicho


def subtitular(plan: dict, datos: dict, voz, dicho: list) -> dict | None:
    """Lo que se dice, en líneas medidas con la letra del tema: la voz, y los clips donde alguien habla."""
    if plan.get("subtitulos") is False or not (voz or dicho):
        return {"letra": 0, "margen": 0, "lineas": []} if voz else None
    ancho, alto = datos["ancho"], datos["alto"]
    vertical = alto > ancho
    letra = temas.LETRAS[plan["tema"]]["rotulo"]
    tam = 60 if vertical else 52
    # `grupos_de_lineas` deja 60 px a cada lado; aquí la línea vive en la zona segura, dentro de su banda (`Dicho`, en Tema.tsx).
    cabe = (960 if vertical else 1520) - round(tam * 0.84)
    estilo = {"palabras": 5, "archivo": letra["archivo"], "tam_v": tam / cabe, "tam_h": tam / cabe, "juntas": letra["juntas"]}
    tope = next((e["desde"] / FPS for e in datos["escenas"] if e["id"] == "cierre"), datos["duracion"] / FPS)
    dichas = []
    if voz:
        dichas += [(a, min(b, tope), t) for a, b, t in palabras_tiempo(voz[1], float(plan.get("voz_desde", 0))) if a < tope]
    for t0, segmentos, fin in dicho:
        dichas += [(a, min(b, fin), t) for a, b, t in palabras_tiempo(segmentos, t0) if a < fin]
    lineas = []
    for grupo in grupos_de_lineas(sorted(dichas), estilo, cabe, 1e9 if vertical else 1):
        sub = declaracion.subtitulo_medido(f"sub-{len(lineas) + 1}", [(t, a, b) for a, b, t in palabras_vistas(grupo)])
        if lineas:
            sub["inicio"] = max(sub["inicio"], lineas[-1]["fin"])
        if sub["fin"] > sub["inicio"]:
            lineas.append(sub)
    return {"letra": tam, "margen": 500 if vertical else 84, "lineas": lineas}


# ---------- Lo editable ----------

def _caja(ancho: float, tam: float, em: float, renglones: int) -> str:
    """Como `declaracion.caja`, con la letra de un tema: `EM` es de los estilos de siempre."""
    return f' data-caja="{round(ancho)} {round(tam)} {em:g} {max(1, renglones)}"'


def capas(datos: dict) -> list[dict]:
    """Cada texto y cada línea, como capa que el Editor deja cambiar: la misma en `montaje.json` y en la declaración."""
    letras = temas.LETRAS[datos["tema"]]
    fuera = []

    def texto(ide: str, clase: str, t: dict, ancho: float, renglones: int, e: dict, letra: dict, lugar: str) -> None:
        html = f'<div class="{clase}" style="{lugar}"{_caja(ancho, t["tam"], letra["em"], renglones)}>{escape(t["texto"], quote=False)}</div>'
        fuera.append(declaracion.texto(ide, e["desde"], e["hasta"], html, z=10, cls=clase, editable=True))

    for e in datos["escenas"]:
        b = e.get("bloque")
        if b:
            lugar = f"left:{b['x']}px;top:{b['caja'][1]}px;width:{b['w']}px"
            if t := b.get("titulo"):
                texto(f"{e['id']}-titulo", "titulo", t, b["w"], len(t["renglones"]), e, letras["titulo"], lugar)
            if t := b.get("subtitulo"):
                texto(f"{e['id']}-subtitulo", "subtitulo", t, b["w"] - 40, max(2, len(t["renglones"])) if not b.get("titulo") else len(t["renglones"]), e, letras["rotulo"], lugar)
        for p in e["piezas"]:
            if t := p.get("pie"):
                texto(f"{e['id']}-pie-{p['turno'] + 1}", "pie", t, p["caja"][2] * 0.86, 1, e, letras["rotulo" if t["lugar"] else "titulo"],
                      f"left:{p['caja'][0]}px;top:{p['caja'][1] + p['caja'][3]}px")
    subs = datos.get("subtitulos") or {}
    vertical = datos["alto"] > datos["ancho"]
    for li in subs.get("lineas", []):
        f0, f1 = (math.ceil(round(li[k] * FPS, 6)) for k in ("inicio", "fin"))
        if f1 > f0:
            palabras = " ".join(f'<span id="{li["id"]}-{n}">{escape(p["t"], quote=False)}</span>' for n, p in enumerate(li["palabras"], 1))
            fuera.append(declaracion.subtitulo(li["id"], f0, f1, f'<div style="bottom:{subs["margen"]}px"{_caja(840 if vertical else 1400, subs["letra"], letras["rotulo"]["em"], 1)}>{palabras}</div>',
                                               z=20, cls="linea", editable=True))
    return fuera


def con_huecos(plan: dict, datos: dict, h) -> dict:
    """Dónde puede el usuario poner otra foto u otro clip: en cada escena, uno por archivo. Dos cajas con la misma foto llevan el
    mismo hueco: cambiarla las cambia a las dos."""
    usos, archivos = [], []
    for k, e in enumerate(datos["escenas"]):
        origenes = list(dict.fromkeys((p["origen"], bool(p.get("video"))) for p in e["piezas"]))
        usos.append({"n": e["id"], "titulo": e["nombre"], "material": [{"clip" if v else "foto": o} for o, v in origenes]})
        archivos.append([h.resolver(o).resolve() for o, _ in origenes])
    suyos, huecos = declaracion.con_huecos(h.RAIZ, usos, lambda e: e["titulo"], lambda _: True, archivos)
    for x in huecos.values():
        x["ref"] = x["fuente"] = x["nombre"] = x["ref"].replace("\\", "/").rsplit("/", 1)[-1]
    filas = []
    for k, e in enumerate(datos["escenas"]):
        de = {next(iter(i.values())): i.get("hueco") for i in suyos[k]}
        for p in e["piezas"]:
            filas.append({"id": p["material"], "f0": e["desde"], "f1": e["hasta"], "src": p["src"], "desde": ASOMA if p.get("video") else 0, "hueco": de.get(p["origen"])})
            del p["origen"], p["foto"]
    datos["material"], datos["huecos"] = filas, {i: {"tipo": x["tipo"]} for i, x in huecos.items()}
    return huecos


# ---------- Lo que se cuenta al usuario ----------

def resumen(plan: dict, datos: dict, h) -> None:
    """plan.md, con el video ya medido: qué va, cuánto y cómo entra."""
    s = lambda n: f"{n / FPS:.1f}".replace(".", ",")  # noqa: E731
    fila = [f"# {plan.get('titulo') or 'Plan del video'}", "",
            f"**Tema:** {plan['tema']}, {plan['luz']} · **Versión:** {plan.get('version', 'recap')} · **{len(datos['escenas'])} escenas** · {s(datos['duracion'])} s · formato {h.formato(h.RAIZ)}",
            f"**Música:** " + ("sin música" if plan.get("musica") is False else f"`{plan['musica']}`" if plan.get("musica") else f"la del tema, a {datos['pulso']:.0f} golpes por minuto"),
            *([f"**Voz:** `{plan['voz']}`"] if plan.get("voz") else []), "", "## Escenas", ""]
    paso = {"corte": "corte"}
    for i, e in enumerate(datos["escenas"]):
        suyo = plan["escenas"][i] if i < len(plan["escenas"]) else {}
        fotos = ", ".join(dict.fromkeys(f"`{Path(p['origen']).name}`" for p in e["piezas"] if p.get("origen")))
        parte = f"{suyo['parte']} · " if suyo.get("parte") else ""
        fila.append(f"{i + 1}. **{e['nombre']}** · {parte}{s(e['hasta'] - e['desde'])} s · {fotos} · {e['planta']}, entra con {paso.get(e['entra']['tipo'], e['entra']['tipo'])}" + (" · con su sonido" if suyo.get("sonido") else ""))
    if fuera := fuera_del_video(plan, h):
        fila += ["", "## Se quedaron fuera", "", *(f"- `{f}`" for f in fuera)]
    (h.RAIZ / "plan.md").write_text("\n".join(fila) + "\n", encoding="utf-8")


def avisos(plan: dict, datos: dict, h) -> list[str]:
    """Lo que no para pero se nota: con el video ya medido."""
    fuera = [a for a in variedad.avisos(h.RAIZ, "plan.json", huella, temas.ASPECTOS)]
    ns = [e["hasta"] - e["desde"] for e in datos["escenas"][:-1]]
    if len(ns) >= 5 and max(ns) - min(ns) <= 0.12 * max(ns):
        fuera.append("todas las escenas duran casi lo mismo y se siente un metrónomo: quita `segundos` o varíalos")
    for i, e in enumerate(datos["escenas"][:-1]):
        planos = [p for p in e["piezas"][0]["planos"]] if len(e["piezas"]) == 1 else []
        if len(planos) == 1 and not e["piezas"][0].get("video") and (e["hasta"] - e["desde"]) / FPS > 5.5:
            fuera.append(f"escena {i + 1}: {(e['hasta'] - e['desde']) / FPS:.1f} s sobre un solo plano: esa foto no da para acercarse más; acórtala o suma otra")
    vertical = datos["alto"] > datos["ancho"]
    planas = {p["nombre"] for p in plantas(plan["tema"], vertical) if (sin_texto(p, vertical) or {}).get("mudo")}
    fuera += [f"escena {i + 1}: sin título, esta composición deja lugar vacío: ponle uno" for i, e in enumerate(datos["escenas"]) if not e.get("bloque") and e["planta"] not in planas]
    if n := len(fuera_del_video(plan, h)):
        fuera.append(f"{n} archivo(s) de fuentes/ se quedan fuera: están en plan.md; dilo en la respuesta")
    return fuera


# ---------- De principio a fin ----------

def armar(plan: dict, h) -> dict:
    """Todo lo de antes del render. Devuelve el montaje, ya escrito con su declaración."""
    voz = tiempos_de_la_voz(plan, h)
    datos = montar(plan, h)
    h.plantilla_con_tema(plan["tema"])
    resumen(plan, datos, h)
    huecos = con_huecos(plan, datos, h)
    sonido, dicho = sonar(plan, datos, voz, h)
    if sonido:
        datos["sonido"] = sonido
    if (subs := subtitular(plan, datos, voz, dicho)) is not None:
        datos["subtitulos"] = subs
    datos["capas"] = capas(datos)
    h.guardar_json(h.RAIZ / "src" / "montaje.json", datos, indent=None, salto=False)
    h.declarar(datos, huecos)
    h.cambiados.al_dia(h.RAIZ)
    return datos
