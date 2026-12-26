"""
Lo que pide un explicativo nuevo además de su puesta en escena (`comprobar`, en hacer.py): el aspecto, los datos con su
fuente, la versión larga con sus capítulos y las cifras del guion como se dicen. Un proyecto de antes (sin la marca de
`hechos.preparar`) no lo pide: sigue como estaba.

    errores, avisos = todo(RAIZ, m, texto)       # con --revisa y antes de pagar la voz
    a_lo_dicho(m, texto)                         # `palabra`, `subraya`… de «12 días» a «doce días», como lo dirá la voz
"""

import re
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent.parent / "video-base" / "scripts"
sys.path.append(str(BASE))
import aspecto  # noqa: E402
import capitulos  # noqa: E402
import hechos  # noqa: E402
import monetizar  # noqa: E402
import variedad  # noqa: E402
from hablado import dudas, fichas, hablar  # noqa: E402

POR_SEGUNDO = 3.4
# El primer momento de un capítulo empieza después de su letrero (unos 2,6 s): con menos palabras no se ve su escena.
PALABRAS_AL_ABRIR = 14
# Lo que puede durar un momento de la larga, en palabras (~12 s): después, el plano se cansa.
PALABRAS_POR_MOMENTO = 40
LETRAS_DE_CAPITULO = 42


def normales(texto: str) -> list[str]:
    from hacer import palabras_de
    return palabras_de(texto)


def es_larga(m: dict) -> bool:
    return m.get("version") == "larga"


def es_nuevo(raiz: Path) -> bool:
    return hechos.los_pide(raiz)


def por_capitulos(momentos: list[dict]) -> list[list[dict]]:
    """Los momentos de cada capítulo de la larga."""
    fuera: list[list[dict]] = []
    for mo in momentos:
        if mo.get("capitulo") or not fuera:
            fuera.append([])
        fuera[-1].append(mo)
    return fuera


# ---------- Las cifras, como se dicen ----------

def dichas_de(texto: str, ingles: bool) -> tuple[list[str], list[int], list[str]]:
    """Las palabras del guion como se ven, en cuál de las dichas empieza cada una, y las dichas."""
    vistas, empieza, dichas = [], [], []
    for visto, dicho in fichas(texto, ingles):
        en = len(dichas)
        dichas += normales(dicho or visto)
        for w in normales(visto):
            vistas.append(w)
            empieza.append(en)
    empieza.append(len(dichas))
    return vistas, empieza, dichas


def a_lo_dicho(m: dict, texto: str) -> None:
    """Las palabras de momentos.json que se buscan en la voz, de como se escriben a como se dicen («12 días» → «doce dias»)."""
    ingles = m.get("idioma") == "en"
    vistas, empieza, dichas = dichas_de(texto, ingles)

    def cambia(frase: str, vez: int = 1) -> tuple[str, int]:
        b = normales(frase)
        if not b or not any(ch.isdigit() for ch in frase) and vez == 1:
            return frase, vez
        van = [i for i in range(len(vistas) - len(b) + 1) if vistas[i:i + len(b)] == b]
        if len(van) < vez:
            return frase, vez
        i = van[vez - 1]
        a, z = empieza[i], empieza[i + len(b)]
        suyas = dichas[a:z]
        return " ".join(suyas) if any(ch.isdigit() for ch in frase) else frase, sum(1 for k in range(a + 1) if dichas[k:k + len(suyas)] == suyas)

    for mo in m.get("momentos") or []:
        mo["palabra"], vez = cambia(mo["palabra"], int(mo.get("vez", 1)))
        if vez > 1 or "vez" in mo:
            mo["vez"] = vez
        t = mo.get("tarjeta") or {}
        for clave in ("no", "subraya"):
            if t.get(clave):
                t[clave], _ = cambia(t[clave])
    if m.get("cierre"):
        m["cierre"], _ = cambia(m["cierre"])


def palabras_dichas(texto: str, m: dict) -> int:
    return len(normales(hablar(texto, m.get("idioma") == "en")))


# ---------- Los hechos ----------

def _en_pantalla(k: int, mo: dict, primero: bool) -> list[dict]:
    """Lo que un momento pone en pantalla, como lo comprueba `hechos.revisar`."""
    que = f"momento {k + 1} («{mo.get('palabra', '')}»)"
    base = {"palabra": mo.get("palabra", ""), "vez": int(mo.get("vez", 1)), "hecho": mo.get("hecho"), "pide": 0}
    if primero:
        # El primero arranca el video, diga lo que diga su palabra.
        base = {"hecho": mo.get("hecho"), "pide": 0}
    fuera = []
    if mo.get("capitulo"):
        fuera.append({**base, "que": f"{que}, el letrero del capítulo", "textos": [str(mo["capitulo"])]})
    if isinstance(mo.get("cuenta"), (int, float)) and mo["cuenta"]:
        fuera.append({**base, "que": f"{que}, el contador", "textos": [f"{mo['cuenta']:g}"]})
    t = mo.get("tarjeta") or {}
    tipo, fuente = t.get("tipo"), str(t.get("fuente") or "")
    x = {**base, "que": f"{que}, la tarjeta `{tipo}`"}
    if tipo == "cifra":
        fuera.append({**x, "textos": [_cifra(t), str(t.get("nota") or ""), fuente], "fechas": {fuente}, "pide": 1})
    elif tipo == "prueba":
        cita = " ".join(str(t.get(c) or "").strip() for c in ("antes", "frase", "despues")).strip()
        fuera.append({**x, "textos": [cita, fuente], "fechas": {fuente}, "pide": 1, "citas": {"la frase": cita}})
    elif tipo == "post":
        numeros = [f"{t[c]:g}" for c in ("votos", "comentarios") if isinstance(t.get(c), (int, float)) and t[c]]
        titulo_ = str(t.get("titulo") or "")
        fuera.append({**x, "textos": [titulo_, str(t.get("fecha") or ""), *numeros], "fechas": {str(t.get("fecha") or "")}, "pide": 1, "citas": {"el título": titulo_}})
    elif tipo == "imagen":
        fuera.append({**x, "textos": [str(t.get("pie") or ""), fuente], "fechas": {fuente}, "imagen": f"public/{t.get('src', '')}"})
    elif tipo == "versus":
        fuera.append({**x, "textos": [str(t.get("a") or ""), str(t.get("b") or "")]})
    elif tipo == "boton":
        fuera.append({**x, "textos": [str(t.get("texto") or "")]})
    elif tipo == "pieza":
        fuera.append({**x, "textos": _textos(t.get("props"))})
    return [f for f in fuera if any(f["textos"]) or f.get("imagen")]


def _cifra(t: dict) -> str:
    if t.get("valor"):
        return str(t["valor"])
    a = (t.get("cuenta") or [0, 0])[-1]
    return f"{t.get('prefijo') or ''}{a:,}{t.get('sufijo') or ''}" if isinstance(a, (int, float)) else ""


def _textos(v) -> list[str]:
    """Los textos de las props de una pieza o de un modelo, sin los nombres de archivos ni los colores."""
    if isinstance(v, str):
        return [] if re.fullmatch(r"#[0-9a-fA-F]{3,8}|\S+\.\w{2,4}", v.strip()) else [v]
    if isinstance(v, dict):
        return [x for y in v.values() for x in _textos(y)]
    if isinstance(v, list):
        return [x for y in v for x in _textos(y)]
    return []


def en_pantalla(m: dict) -> list[dict]:
    """Todo lo que se lee en el video y en su portada, en orden."""
    fuera = []
    for clave, que in (("titular", "el titular"), ("portada_titulo", "la portada")):
        if (m.get(clave) or "").strip():
            fuera.append({"que": que, "textos": [m[clave]], "hecho": m.get("hecho_portada"), "pide": 0})
    vistos = set()
    for k, mo in enumerate(m.get("momentos") or []):
        cosa = (m.get("cosas") or {}).get(mo.get("cosa", "")) or {}
        if mo.get("cosa") not in vistos and (dice := _textos(cosa.get("props"))):
            fuera.append({"que": f"cosa «{mo['cosa']}», lo que se lee en ella", "palabra": mo.get("palabra", ""), "vez": int(mo.get("vez", 1)),
                          "textos": dice, "hecho": cosa.get("hecho") or mo.get("hecho"), "pide": 0})
        vistos.add(mo.get("cosa"))
        fuera += _en_pantalla(k, mo, k == 0)
    return fuera


# ---------- La larga ----------

def _larga(m: dict, texto: str) -> list[str]:
    momentos = m.get("momentos") or []
    errores = []
    if m.get("monetizar"):
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    if not momentos or not momentos[0].get("capitulo"):
        errores.append('momento 1: en la larga abre el primer capítulo: ponle `"capitulo": "<título>"` (no lleva letrero: ahí va el gancho)')
    vistas, empieza, dichas = dichas_de(texto, m.get("idioma") == "en")
    # Antes de la voz, el guion con cifras; con la voz, `palabra` ya va como se dice.
    donde = []
    for mo in momentos:
        i = _busca(vistas, mo.get("palabra", ""), int(mo.get("vez", 1)))
        donde.append(empieza[i] if i >= 0 else _busca(dichas, mo.get("palabra", ""), int(mo.get("vez", 1))))
    if min(donde, default=-1) < 0:
        return errores  # `comprobar` ya dice cuál no está.
    donde[0] = 0
    titulos = []
    for k, mo in enumerate(momentos):
        que = f"momento {k + 1} («{mo.get('palabra', '')}»)"
        dura = (donde[k + 1] if k + 1 < len(donde) else len(dichas)) - donde[k]
        if (mo.get("camara") or {}).get("corte"):
            errores.append(f"{que}: la larga es un solo mundo recorrido sin cortes: quita `corte`")
        if dura > PALABRAS_POR_MOMENTO:
            errores.append(f"{que}: dura {dura} palabras (~{dura / POR_SEGUNDO:.0f} s) sin que pase nada nuevo: pártelo ({PALABRAS_POR_MOMENTO} como mucho)")
        if not mo.get("capitulo"):
            continue
        t = str(mo["capitulo"]).strip()
        if t.lower() in titulos:
            errores.append(f"{que}: ya hay un capítulo «{t}»")
        titulos.append(t.lower())
        if len(t) > LETRAS_DE_CAPITULO:
            errores.append(f"{que}: el título del capítulo tiene {len(t)} letras y su letrero lleva {LETRAS_DE_CAPITULO} como mucho")
        if not mo.get("escena"):
            errores.append(f"{que}: el que abre un capítulo dice su `escena`: es otra zona del mundo")
        if k and mo.get("tarjeta"):
            errores.append(f"{que}: el que abre un capítulo no lleva tarjeta: primero se ve su letrero y luego su escena; ponla en el siguiente")
        if k and dura < PALABRAS_AL_ABRIR:
            errores.append(f"{que}: el que abre un capítulo dura {dura} palabras y su letrero ya se lleva unos 2,6 s: que dure {PALABRAS_AL_ABRIR} o más")
    inicios = [donde[k] / POR_SEGUNDO for k, mo in enumerate(momentos) if mo.get("capitulo")]
    if len(inicios) < capitulos.YOUTUBE_MINIMO:
        errores.append(f"la larga va en capítulos (`capitulo` en el momento que abre cada uno) y tiene {len(inicios)}: de 5 a 10, de uno a dos minutos")
    else:
        errores += capitulos.capitulos_mal(inicios, len(dichas) / POR_SEGUNDO)
    return errores + capitulos.guion_mal(len(dichas), capitulos.rango(m, "larga"), "la larga", POR_SEGUNDO)


def _busca(lista: list[str], frase: str, vez: int) -> int:
    from hacer import busca
    return busca(lista, frase, vez)


# ---------- Todo ----------

def todo(raiz: Path, m: dict, texto: str) -> tuple[list[str], list[str]]:
    """Lo que falla y lo que solo se avisa. En un proyecto de antes, nada de lo nuevo es obligatorio."""
    errores, avisos = list(monetizar.mal_escrito(m)), []
    nuevo = es_nuevo(raiz)
    if m.get("version") not in (None, "corta", "larga"):
        errores.append(f"`version` es corta o larga, no «{m['version']}»")
    # Una copia vieja de la plantilla no sabe dibujar nada de esto: mejor decirlo que callarlo.
    if (m.get("aspecto") or es_larga(m)) and not (raiz / "src" / "aspecto.ts").exists():
        return errores + ["este proyecto es de antes: su copia de la plantilla no tiene `aspecto` ni la versión larga; haz otro con nuevo.py"], avisos
    if nuevo or m.get("aspecto"):
        malos = variedad.aspecto_mal(m.get("aspecto"), aspecto.EJES)
        errores += malos
        if not malos:
            avisos += variedad.avisos(raiz, "momentos.json", aspecto.huella, aspecto.EJES)
    elif es_larga(m):
        errores += variedad.aspecto_mal(None, aspecto.EJES)
    if es_larga(m):
        errores += _larga(m, texto)
    elif any(mo.get("capitulo") for mo in m.get("momentos") or []):
        errores.append('`capitulo` es de la larga: pon `"version": "larga"` arriba, o quítalo')
    if nuevo:
        errores += [f"guion.md: {d}" for d in dudas(texto, m.get("idioma") == "en")]
        r = hechos.revisar(raiz, texto, en_pantalla(m))
        errores += r.errores
        avisos += r.avisos
    return errores, avisos


def entradas(m: dict, palabras: list[dict]) -> list[tuple[float, str]]:
    """En qué segundo de la voz entra cada capítulo, y su título (`palabras`, las de voz.json)."""
    from hacer import normal
    con = [(n, float(p["s"])) for p in palabras if (n := normal(p["w"]))]
    fuera = []
    for k, mo in enumerate(m["momentos"]):
        if mo.get("capitulo"):
            i = _busca([w for w, _ in con], mo["palabra"], int(mo.get("vez", 1)))
            fuera.append((0.0 if k == 0 else con[i][1], mo["capitulo"].strip()))
    return fuera
