"""
De quién es cada imagen de un episodio, cuánto puede salir lo que es de otros y los créditos de todo. No baja nada ni usa
la red: lo llaman director.py (al revisar) y hacer.py (con los tiempos de la voz y al escribir los créditos).

Cada `clips.<id>`, `imagenes.<id>` y, si hace falta, `memes.<nombre>` de momentos.json dice su `origen`:

    "noticia"   lo que se está comentando: el video, la página o el post, con su `autor` y su página (`fuente`, un id de
                `fuentes`, o su `url`), y de esa página el episodio trae una cita o un dato. "tema@62" lo es solo: su autor
                sale de fuentes/tema
    "licencia"  la `url` es una referencia de los bancos (mixkit:, commons:, nasa:, archive:), o trae su `licencia`, su
                `autor` y su `url`; lo hecho por el usuario o para el episodio, `"licencia": "propia"`. En Commons y en
                archive.org hay de todo: vale la licencia de esa obra, leída en su ficha (`preguntar`), no la que se diga
    "ajeno"     lo de otros sin licencia: una película, una serie, un meme, el video de alguien que no es la noticia

Lo que no dice su origen, o dice uno que no se sostiene, cuenta como ajeno. Lo ajeno tiene límite (`fallos`). En un episodio
hecho antes de estos límites (sin la marca que deja nuevo.py en src/formato.json) son avisos, y sale igual que siempre.
Nada de esto mira qué hay dentro de un clip: que lo declarado sea verdad es cosa de quien lo declara.
"""

import functools
import json
import re
import sys
import threading
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit

# Al final de la ruta, como en comun.py: los scripts de esta skill ganan a los de igual nombre de la base.
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))
from disco import guardar_json  # noqa: E402

# Lo que puede llenar la escena de un momento, uno solo por momento.
BASES = ("fuente", "clip", "titular", "imagen", "meme", "diagrama", "v")

CLASES = ("noticia", "licencia", "ajeno")
BANCOS = ("mixkit:", "commons:", "nasa:", "archive:")
DE_CADA_OBRA = ("commons:", "archive:")  # los bancos sin una licencia para todo: vale la de la ficha de cada obra
AJENO_SEGUNDOS = 3.0  # lo que dura en pantalla cada cosa ajena
AJENO_CADA = 120.0  # de cuándo entra una a cuándo entra la siguiente; por debajo de cuatro minutos, una sola
APERTURA = 5.0  # los segundos del arranque, sin nada ajeno
TROZO = 10.0  # lo que se queda en pantalla de una vez el video de la noticia
CASI_TODO = 0.5  # la parte del episodio que puede ir sobre videos de la noticia sin que se avise
APUNTE = Path("fuentes") / "material" / "origen.json"  # lo que se supo de cada cosa: su autor, su licencia, su ficha
DEL_PLAN = Path("fuentes") / "plan-origen.json"  # en un short, lo que declaró el episodio del que sale (short.py)
PROPIO = "un `sello`, un rótulo con `tacha`, un `diagrama` que cambia, un duelo o unas tarjetas (ESCENAS.md)"
EN_SU_LUGAR = f"En su lugar: {PROPIO}, la captura de la noticia con su cita, o un clip con licencia (`metraje.py buscar`)"
_TURNO = threading.Lock()


def nuevo(raiz: Path) -> bool:
    """Si el episodio nació con estos límites: nuevo.py lo apunta en `material` de src/formato.json."""
    return int(leer_json(raiz / "src" / "formato.json").get("material") or 0) >= 1


def leer_json(archivo: Path) -> dict:
    """Un JSON de un objeto, o vacío si no está o no se puede leer."""
    try:
        datos = json.loads(archivo.read_text(encoding="utf8"))
    except (OSError, ValueError):
        return {}
    return datos if isinstance(datos, dict) else {}


# --- de quién es cada cosa ---------------------------------------------------------------------------------------------


def licencia_abierta(texto) -> bool:
    """
    Si ese texto nombra una licencia con la que se puede publicar un video editado: Creative Commons (menos NC y ND, que no
    dejan ganar dinero ni cambiarlo), dominio público, la de un banco libre, un permiso o lo propio.
    """
    t = str(texto or "").lower()
    if re.search(r"\b(nc|nd)\b|non-?\s?commercial|no\s?comercial|no-?\s?deriv|sin (obra )?deriv|sin (permiso|licencia)|fair use|"
                 r"uso (justo|legítimo)|(est[áa]ndar|standard).*youtube|licencia de youtube|todos los derechos|all rights", t):
        return False
    return bool(re.search(r"creative ?commons|\bcc[ -]?(by|0)|dominio p[úu]blico|public ?domain|mixkit|pexels|pixabay|unsplash|"
                          r"\bmit\b|\bofl\b|permiso|\bpropi[oa]\b|del usuario", t))


def licencia_de_banco(ref: str, licencia) -> bool:
    """La que dio el banco: en Commons todo es libre, así que solo falla la que no se sabe o la que no deja publicarlo."""
    t = str(licencia or "").lower()
    if ref.startswith("commons:"):
        return bool(t) and not t.startswith("ver ficha") and not re.search(r"\b(nc|nd)\b", t)
    return licencia_abierta(t) or ref.startswith("nasa:")


def _clave(url: str) -> str:
    """Una página, para comparar. En YouTube manda el id del video, que `verificar.clave` quita con la consulta."""
    from verificar import clave
    m = re.search(r"(?:youtube\.com/(?:watch\?(?:.*&)?v=|shorts/|live/|embed/)|youtu\.be/)([\w-]{11})", url)
    return "yt:" + m.group(1) if m else clave(url)


def comentadas(m: dict, raiz: Path) -> set[str]:
    """
    Las páginas de las que el episodio dice algo: con una cita en un momento o con la ficha de un dato suyo. Las fichas del
    plan de un short no cuentan, porque pueden ser de otro short.
    """
    fuentes = m.get("fuentes") or {}
    urls = [str((fuentes.get(mo.get("fuente")) or {}).get("url") or "") for mo in m.get("momentos") or [] if mo.get("cita")]
    for archivo in sorted((raiz / "fuentes" / "fichas").glob("*.json")):
        try:
            urls += [str(f.get("url") or "") for f in json.loads(archivo.read_text(encoding="utf8")) if f.get("cita")]
        except (OSError, ValueError, AttributeError, TypeError):
            continue  # verificar.py ya dice que no se puede leer
    return {_clave(u) for u in urls if u}


# --- la licencia de lo que sale de un banco ---


def de_banco(ref: str, raiz: Path) -> dict:
    """Lo que el banco contestó de esa obra (su licencia y su ficha): en este episodio, en el del short o en el que la bajó."""
    for archivo in (raiz / APUNTE, raiz / "fuentes" / "plan" / "material" / "origen.json"):
        if de := (leer_json(archivo).get("bancos") or {}).get(ref):
            return de
    guardados = leer_json(raiz.parent / "metraje" / "indice.json").values()
    return next(({k: d[k] for k in ("licencia", "pagina") if d.get(k)} for d in guardados
                 if isinstance(d, dict) and d.get("url") == ref and d.get("licencia")), {})


def preguntar(m: dict, raiz: Path) -> None:
    """
    La licencia de cada obra de Commons y archive.org que nombra momentos.json, leída en su ficha y apuntada. La que no se
    pueda leer se queda sin apuntar, y su clip cuenta como ajeno.
    """
    for grupo, tipo in (("clips", "clip"), ("imagenes", "foto")):
        for id_ in m.get(grupo) or {}:
            ref = str(datos_de(m, grupo, id_, raiz).get("url") or "")
            if not ref.startswith(DE_CADA_OBRA) or de_banco(ref, raiz):
                continue
            import bancos
            try:
                de = bancos.resolver(tipo, ref)
            except (bancos.Falla, OSError, ValueError, KeyError):
                continue
            apuntar(raiz / APUNTE, ref, {k: de[k] for k in ("licencia", "pagina") if de.get(k)}, "bancos")


@functools.lru_cache(maxsize=4)
def _info_tema(raiz: Path) -> dict:
    info = leer_json(raiz / "fuentes" / "tema" / "video.info.json")
    return {k: v for k, v in {"autor": info.get("channel") or info.get("uploader"), "titulo": info.get("title"),
                              "url": info.get("webpage_url")}.items() if v}


def tema(m: dict, raiz: Path) -> dict:
    """El video del tema: lo que dejó fuente.py y, encima, lo que diga `tema` de momentos.json."""
    return {"origen": "noticia", **_info_tema(raiz), **(leer_json(raiz / DEL_PLAN).get("tema") or {}), **(m.get("tema") or {})}


def datos_de(m: dict, clave: str, id_: str, raiz: Path) -> dict:
    """
    Lo que se sabe de un clip: lo de la carpeta del noticiero (de otro episodio), encima lo del episodio del que sale un
    short, si es la misma cosa, y encima lo de momentos.json.
    """
    suyo = (m.get(clave) or {}).get(id_)
    suyo = suyo if isinstance(suyo, dict) else {}
    guardado = leer_json(raiz.parent / "metraje" / "indice.json").get(id_) if clave == "clips" else None
    del_plan = (leer_json(raiz / DEL_PLAN).get(clave) or {}).get(id_) or {}
    if suyo.get("url") and del_plan.get("url") != suyo["url"]:
        del_plan = {}
    return {**(guardado or {}), **del_plan, **suyo}


def clase_de(datos: dict, m: dict, raiz: Path) -> tuple[str, str]:
    """La clase de un material y, si cuenta como ajeno sin haberlo dicho, por qué."""
    dicho, url = str(datos.get("origen") or "").strip().lower(), str(datos.get("url") or "")
    if dicho == "ajeno":
        return "ajeno", ""
    if dicho and dicho not in CLASES:
        return "ajeno", f"su `origen` es «{dicho}» y tiene que ser uno de {', '.join(CLASES)}"
    if url.startswith(DE_CADA_OBRA) and dicho != "noticia":
        licencia = de_banco(url, raiz).get("licencia")
        if not licencia:
            return "ajeno", "no se pudo leer su licencia en su ficha, y en ese banco hay de todo"
        return ("licencia", "") if licencia_de_banco(url, licencia) else ("ajeno", f"la licencia de su ficha es «{licencia}»")
    if url.startswith(BANCOS) and dicho != "noticia":
        licencia = datos.get("licencia")
        return ("ajeno", f"su licencia es «{licencia}»") if licencia and not licencia_de_banco(url, licencia) else ("licencia", "")
    if dicho == "licencia":
        if not licencia_abierta(datos.get("licencia")):
            return "ajeno", f"su `licencia` («{datos.get('licencia') or 'ninguna'}») no deja publicarlo editado"
        propia = re.search(r"\bpropia\b|del usuario", str(datos["licencia"]).lower())
        falta = [] if propia else [k for k in ("autor", "url") if not datos.get(k)]
        return ("ajeno", f"dice su licencia y le falta {' y '.join(f'`{k}`' for k in falta)}") if falta else ("licencia", "")
    if dicho == "noticia":
        fuentes = {**(leer_json(raiz / DEL_PLAN).get("fuentes") or {}), **(m.get("fuentes") or {})}
        pagina = str((fuentes.get(datos.get("fuente")) or {}).get("url") or "")
        dichas = comentadas(m, raiz) | {_clave(str(tema(m, raiz).get("url") or ""))} - {""}
        if any(u and _clave(u) in dichas for u in (pagina, url)):
            return "noticia", ""
        if not pagina:
            return "ajeno", "dice ser la noticia y no dice de cuál: ponle `fuente` (un id de `fuentes`, la página que lo trae)"
        return "ajeno", (f"dice ser la noticia y de su página (`{datos['fuente']}`) no hay ni una cita ni un dato en el episodio: es "
                         "noticia lo que la voz comenta")
    return "ajeno", "no dice su `origen`"


def _pieza(donde: str, datos: dict, m: dict, raiz: Path, que: str = "") -> dict:
    clase, motivo = clase_de(datos, m, raiz)
    return {"donde": donde, "clase": clase, "motivo": motivo, "datos": datos, "que": que or str(datos.get("que") or datos.get("titulo") or "")}


def _del_tema(m: dict, raiz: Path) -> dict:
    """El video del tema es la noticia aunque aún no se sepa de quién es: eso lo pide `fallos`."""
    datos = tema(m, raiz)
    return {"donde": "tema", "clase": "noticia", "motivo": "", "datos": datos, "que": str(datos.get("titulo") or "")}


def _del_archivo(ruta: str, m: dict, raiz: Path, video: bool) -> dict | None:
    """Un archivo de public/ nombrado tal cual (en `v`, en `encima`, en `imagen`): de qué entrada es, o ninguna."""
    ruta = ruta.split("@")[0].replace("\\", "/")
    if ruta.startswith(("recortes/", "logos/", "emoji/", "img/")):
        return None  # los recortes, los logos y lo que trae la plantilla no son material de un chiste ajeno
    if ruta == "clips/tema.mp4":
        return _del_tema(m, raiz)
    for clave in ("clips", "imagenes"):
        for id_, d in (m.get(clave) or {}).items():
            if isinstance(d, dict) and d.get("archivo") == ruta:
                return _pieza(f"{clave}.{id_}", datos_de(m, clave, id_, raiz), m, raiz)
    nombre = ruta.rsplit("/", 1)[-1].rsplit(".", 1)[0]
    if ruta.startswith("videos/"):
        return _pieza(f"clips.{nombre}", datos_de(m, "clips", nombre, raiz), m, raiz)
    if ruta.startswith("web/img-"):
        return _pieza(f"imagenes.{nombre[4:]}", datos_de(m, "imagenes", nombre[4:], raiz), m, raiz)
    if ruta.startswith("web/meme-"):
        return _del_meme(nombre[5:], m, raiz)
    if not video and re.sub(r"-[0-9a-f]{8}$", "", nombre) in (m.get("fuentes") or {}):
        return None  # la captura de una fuente
    return _pieza(ruta, {}, m, raiz)


def _del_meme(nombre: str, m: dict, raiz: Path) -> dict:
    from memes import slug
    dichos = {**(leer_json(raiz / DEL_PLAN).get("memes") or {}), **(m.get("memes") or {})}
    datos = next((d for n, d in dichos.items() if slug(n) == slug(nombre)), {"origen": "ajeno"})
    return _pieza(f"memes.{slug(nombre)}", datos, m, raiz, f"la plantilla «{nombre}»")


def _archivos(x, clave: str = "") -> list[tuple[str, bool]]:
    """Las imágenes y los videos que nombra una escena escrita a mano, estén donde estén: (ruta, es un video)."""
    if isinstance(x, dict):
        return [a for k, v in x.items() for a in _archivos(v, k)]
    if isinstance(x, list):
        return [a for v in x for a in _archivos(v, clave)]
    es = isinstance(x, str) and re.search(r"\.(png|jpe?g|webp|gif|svg|mp4|webm|mov|m4v)$", x, re.I)
    return [(x, es.group(1).lower() in ("mp4", "webm", "mov", "m4v"))] if es else []


def piezas(mo: dict, m: dict, raiz: Path) -> tuple[list[dict], list[dict]]:
    """El material de un momento que no es una captura: lo que llena la escena y lo que `encima` pega a mano."""
    base: list[dict | None] = []
    c, img = mo.get("clip"), mo.get("imagen")
    if isinstance(c, str):
        p = (_del_tema(m, raiz) if c.startswith("tema@")
             else _pieza(f"clips.{c}", datos_de(m, "clips", c, raiz), m, raiz))
        base.append({**p, "video": True, "captura": True})
    elif isinstance(c, dict):
        base.append({**_pieza(str(c.get("src") or "clip"), c, m, raiz), "video": True, "captura": True})
    if isinstance(img, str):
        p = (_pieza(f"imagenes.{img}", datos_de(m, "imagenes", img, raiz), m, raiz) if img in (m.get("imagenes") or {})
             else _del_archivo(img, m, raiz, False))
        base.append({**p, "captura": True} if p else None)
    if mo.get("meme") is not None:
        base.append(_del_meme(str(mo["meme"]), m, raiz))
    de = lambda x: [{**p, "video": v} for a, v in _archivos(x) if (p := _del_archivo(a, m, raiz, v))]
    return [p for p in base if p] + de(mo.get("v")), de(mo.get("encima"))


def es_ajeno(mo: dict, m: dict, raiz: Path) -> bool:
    return any(p["clase"] == "ajeno" for grupo in piezas(mo, m, raiz) for p in grupo)


def firma(datos: dict) -> str:
    """Cómo se nombra en pantalla al autor de lo que se comenta: «Canal · YouTube»."""
    autor = str(datos.get("autor") or "").strip()
    sitio = urlsplit(str(datos.get("url") or "")).netloc.lower().removeprefix("www.").removeprefix("m.")
    sitio = {"youtube.com": "YouTube", "youtu.be": "YouTube", "x.com": "X", "twitter.com": "X", "tiktok.com": "TikTok"}.get(sitio, sitio)
    return f"{autor} · {sitio}" if autor and sitio else autor


# --- los límites -------------------------------------------------------------------------------------------------------


def _lista(x) -> list:
    return x if isinstance(x, list) else [x] if x else []


def algo_nuestro(mo: dict) -> bool:
    """Si un momento trae algo del episodio sobre lo que se ve: un rótulo (también el que se tacha), un sello o etiquetas."""
    v = mo.get("v") or {}
    return bool(mo.get("rotulo") or mo.get("sello") or mo.get("etiquetas") or mo.get("etiqueta")
                or any(e.get("tipo") == "rotulo" for x in (mo, v) for e in _lista(x.get("encima")) if isinstance(e, dict))
                or any(v.get(k) for k in ("titulo", "texto", "sello", "etiqueta", "etiquetas"))
                or any(i.get("texto") for i in _lista(v.get("items")) if isinstance(i, dict)))


def base_de(mo: dict) -> str | None:
    """Lo que llena la escena de un momento, o nada si solo pone algo encima de la anterior."""
    return next((b for b in BASES if mo.get(b) is not None), None)


def _toma(b: dict, p: dict) -> dict:
    return {**p, "video": bool(p.get("video")), "que_momento": b["que"], "k": b["k"], "ini": b["ini"], "fin": b["fin"], "mos": [b["mo"]]}


def tomas(beats: list[dict], m: dict, raiz: Path) -> list[dict]:
    """
    Cada material que no es una captura, con lo que se queda en pantalla: desde su momento hasta el que trae otra base (los
    de en medio le ponen algo encima). `beats`: `{"ini", "fin"}` en segundos y, si no es una tarjeta de la marca, `mo`, `k`
    y `que` (cómo se nombra).
    """
    fuera, viendo = [], []
    for b in beats:
        if "mo" not in b:
            viendo = []
            continue
        base, encima = piezas(b["mo"], m, raiz)
        if base_de(b["mo"]):
            viendo = [_toma(b, p) for p in base]
            fuera += viendo
        else:
            for t in viendo:
                t["fin"] = b["fin"]
                t["mos"].append(b["mo"])
        fuera += [_toma(b, p) for p in encima]
    return fuera


def beats_ajenos(m: dict, beats: list[dict], raiz: Path) -> set[str]:
    """De los beats de guion.json, los que enseñan algo ajeno: el que lo trae y los que siguen su toma."""
    fuera, viendo = set(), False
    for b in beats:
        mo = m["momentos"][b["momento"] - 1] if b.get("momento") else None
        if mo is None or not b["v"].get("sigue"):
            viendo = False
        if mo is not None and (viendo or es_ajeno(mo, m, raiz)):
            fuera.add(b["id"])
            viendo = viendo or any(p["clase"] == "ajeno" for p in piezas(mo, m, raiz)[0])
    return fuera


def _nombre(t: dict) -> str:
    return f"{t['que_momento']}: {t['donde']}" + (f" ({t['que']})" if t["que"] else "")


def fallos(vistas: list[dict], total: float) -> tuple[list[str], list[str]]:
    """Lo que se pasa de los límites en un episodio de `total` segundos, cada cosa con su momento y qué poner; y los avisos."""
    errores, avisos = [], []
    ajenas = sorted((t for t in vistas if t["clase"] == "ajeno"), key=lambda t: t["ini"])
    caben = max(1, int(total // AJENO_CADA))
    antes = None
    for n, t in enumerate(ajenas):
        que = _nombre(t) + " es material de otros sin licencia" + (f" ({t['motivo']})" if t["motivo"] else "")
        if t["k"] == 0 or t["ini"] < APERTURA:
            errores.append(f"{que} y sale en el arranque: abre con la prueba, la captura de la noticia con su cita, o con su video")
        if (dura := t["fin"] - t["ini"]) > AJENO_SEGUNDOS + 0.05:
            errores.append(f"{que} y se queda {dura:.1f} s: son {AJENO_SEGUNDOS:g} como mucho (unas 8 palabras). Pon después un momento con "
                           "su base: la captura de la noticia con su cita, un `titular` o un `diagrama`")
        # Un rótulo sobre un clip o una foto acaba con su momento: los que siguen la toma llevan el suyo.
        if not all(algo_nuestro(mo) for mo in (t["mos"] if t.get("captura") else t["mos"][:1])):
            errores.append(f"{que} y va sin nada tuyo encima todo lo que se ve: ponle un `rotulo` (mejor con `tacha`) o un `sello` que lo "
                           "vuelva de la noticia")
        if n >= caben or antes is not None and t["ini"] - antes < AJENO_CADA:
            errores.append(f"{que} y ya hay {'otro' if n == 1 else f'otros {n}'}: va uno cada dos minutos como mucho, y uno solo en un "
                           f"short o por debajo de cuatro minutos. {EN_SU_LUGAR}")
        else:
            antes = t["ini"]
    # El video de la noticia: a trozos y con su autor, que se ve encima. Un rótulo en cada trozo llenaría la pantalla: el
    # comentario es la voz. Dos trozos pegados del mismo video son uno.
    trozos: list[dict] = []
    for t in sorted((t for t in vistas if t["clase"] == "noticia" and t["video"]), key=lambda t: t["ini"]):
        if trozos and trozos[-1]["donde"] == t["donde"] and t["ini"] - trozos[-1]["fin"] < 0.05:
            trozos[-1] = {**trozos[-1], "fin": max(t["fin"], trozos[-1]["fin"]), "mos": trozos[-1]["mos"] + t["mos"]}
        else:
            trozos.append(t)
    for t in trozos:
        if not str(t["datos"].get("autor") or "").strip():
            errores.append(f"{_nombre(t)}: es el video de la noticia y no dice de quién es: ponle `autor` "
                           + ("en `tema` (`\"tema\": {\"autor\": …, \"url\": …}`)" if t["donde"] == "tema" else "(el canal o la cuenta), que se ve en pantalla"))
        if (dura := t["fin"] - t["ini"]) > TROZO + 0.05:
            avisos.append(f"{_nombre(t)}: el video de la noticia se queda {dura:.0f} s seguidos: mejor hasta {TROZO:g}. Pártelo con la captura "
                          "de lo que se dice, un `titular` o un `diagrama`, salvo que la voz lo esté comentando todo ese rato")
    sobre = sum(t["fin"] - t["ini"] for t in trozos)
    if total and sobre / total > CASI_TODO:
        avisos.append(f"el video de la noticia ocupa el {sobre / total:.0%} del episodio: que lo que se vea sea sobre todo tuyo (capturas de otras "
                      "fuentes, un diagrama, un duelo, titulares)")
    return errores, avisos


def otro_con_ese_nombre(m: dict, raiz: Path) -> list[str]:
    """Un id de `clips` que en la carpeta del noticiero ya es otro video: saldría aquel con los créditos de este."""
    guardados = leer_json(raiz.parent / "metraje" / "indice.json")
    mal = []
    for id_, d in (m.get("clips") or {}).items():
        vieja, url = str((guardados.get(id_) or {}).get("url") or ""), str(d.get("url") or "") if isinstance(d, dict) else ""
        if vieja and url and vieja != url:
            mal.append(f"clips.{id_}: ese nombre ya es de otro video de la carpeta del noticiero ({vieja}): ponle otro")
    return mal


# --- lo que se sabe de cada cosa y sus créditos --------------------------------------------------------------------------


def limpio(t) -> str:
    """Sin el HTML con que Commons escribe a sus autores, en un renglón."""
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", str(t or "")))).strip()


def apuntar(archivo: Path, id_: str, datos: dict, grupo: str = "") -> None:
    """Añade una entrada a un JSON que escriben varios trabajos a la vez."""
    with _TURNO:
        todo = leer_json(archivo)
        (todo.setdefault(grupo, {}) if grupo else todo)[id_] = datos
        archivo.parent.mkdir(parents=True, exist_ok=True)
        guardar_json(archivo, todo)


def apuntado(raiz: Path, grupo: str, id_: str) -> dict:
    """Lo que se supo al bajarlo, aquí o en el episodio del que sale el short."""
    return next((d for a in (raiz / APUNTE, raiz / "fuentes" / "plan" / "material" / "origen.json")
                 if (d := (leer_json(a).get(grupo) or {}).get(id_))), {})


def _quien_lo_dice(d: dict) -> str:
    """De dónde salió la licencia de una cosa: no es lo mismo leerla en su ficha que creérsela a momentos.json."""
    url = str(d.get("url") or "")
    if url.startswith(DE_CADA_OBRA):
        return f"leída en su ficha: {d.get('pagina') or url}"
    if url.startswith(BANCOS):
        return f"la que ese banco da a todo lo suyo: {d.get('pagina') or url}"
    if re.search(r"\bpropia\b|del usuario", str(d.get("licencia") or "").lower()):
        return "lo hizo el usuario o se hizo para el episodio, según momentos.json"
    return f"la dice momentos.json y el código no la comprobó: mírala en {url or 'su página'}"


def _renglon(*partes) -> str:
    return " · ".join(p for p in (limpio(x) for x in partes) if p)


def creditos(m: dict, raiz: Path) -> tuple[str, list[str], list[str]]:
    """Los créditos de todo lo que sale, listos para la descripción, lo que falta por saber y de dónde sale cada licencia."""
    momentos = m.get("momentos") or []
    vistas: dict[str, dict] = {}
    for mo in momentos:
        for p in [x for grupo in piezas(mo, m, raiz) for x in grupo]:
            vistas.setdefault(p["donde"], p)
    noticia, licencia, ajeno, falta, segun = [], [], [], [], []
    for donde, p in vistas.items():
        grupo, _, id_ = donde.partition(".")
        d = {**p["datos"], **{k: v for k, v in apuntado(raiz, grupo, id_).items() if v}}
        if str(d.get("url") or "").startswith(DE_CADA_OBRA):
            d |= de_banco(d["url"], raiz)
        # En Commons el nombre del archivo es el título de la obra.
        del_archivo = str(d.get("url") or "").partition("commons:File:")[2]
        titulo, pagina = d.get("titulo") or del_archivo or d.get("que"), d.get("pagina") or d.get("url")
        if p["clase"] == "noticia":
            de = d.get("autor") or ((m.get("fuentes") or {}).get(d.get("fuente")) or {}).get("pie")
            noticia.append(_renglon(titulo, de, pagina))
            falta += [] if de else [f"{donde}: de quién es (`autor`)"]
        elif p["clase"] == "licencia":
            licencia.append(_renglon(titulo or id_, d.get("autor"), d.get("licencia"), pagina))
            falta += [] if d.get("licencia") else [f"{donde}: su licencia (se sabe al bajarlo)"]
            segun += [f"{donde}: «{limpio(d['licencia'])}», {_quien_lo_dice(d)}"] if d.get("licencia") else []
        else:
            ajeno.append(_renglon(titulo or p["que"] or id_ or donde, d.get("autor"), pagina))
            falta += [] if d.get("autor") or pagina or grupo == "memes" else [f"{donde}: de quién es y de dónde salió (`autor`, `url`)"]
    usadas = {mo.get("fuente") for mo in momentos} - {None}
    paginas = [_renglon(f.get("pie"), f.get("url")) for id_, f in (m.get("fuentes") or {}).items() if id_ in usadas]
    for id_ in dict.fromkeys(mo["persona"] for mo in momentos if mo.get("persona")):
        d = {**((m.get("personas") or {}).get(id_) or {}), **{k: v for k, v in apuntado(raiz, "personas", id_).items() if v}}
        if d.get("licencia"):
            licencia.append(_renglon(f"Foto de {d.get('nombre') or id_}", d.get("autor"), d["licencia"], d.get("pagina") or d.get("url")))
            segun.append(f"personas.{id_}: «{limpio(d['licencia'])}», " + (f"leída en su ficha: {d['pagina']}" if d.get("pagina") else _quien_lo_dice(d)))
        else:
            falta.append(f"personas.{id_}: de quién es su foto (`autor`, `licencia` y `url`)")
    if any(mo.get("emoji") or mo.get("emoji2") or mo.get("mano") for mo in momentos):
        licencia.append("Emojis: Fluent Emoji · Microsoft · MIT")
    grupos = (("Video y material de la noticia", noticia), ("Fuentes", paginas), ("Material con licencia", licencia), ("De otros autores", ajeno))
    texto = "\n\n".join(f"{titulo}:\n" + "\n".join(f"- {x}" for x in dict.fromkeys(xs) if x) for titulo, xs in grupos if any(xs))
    return texto, falta, segun


def escribir_creditos(m: dict, raiz: Path) -> list[str]:
    """creditos.md: el bloque para la descripción y, aparte, de dónde sale cada licencia y lo que falta (que también devuelve)."""
    texto, falta, segun = creditos(m, raiz)
    pide = "\n\n## De dónde sale cada licencia\n\n" + "\n".join(f"- {x}" for x in segun) if segun else ""
    pide += "\n\n## Falta\n\n" + "\n".join(f"- {x}" for x in falta) if falta else ""
    (raiz / "creditos.md").write_text(f"# Créditos\n\nPara la descripción de la publicación, tal cual:\n\n```text\n{texto}\n```{pide}\n",
                                      encoding="utf8", newline="\n")
    return falta
