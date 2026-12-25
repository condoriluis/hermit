"""revisar.py — todo lo que se comprueba de una historia antes de gastar voz y render: la forma de `momentos.json`, los
hechos, la historia y el ritmo. `revisar(proyecto)` devuelve lo leído (con sus `avisos`, que no paran) y **todos** los errores de una vez; `ritmo_de_la_voz` y
`capitulos` miden lo mismo con los segundos de la voz de verdad.

Qué se ve en cada momento, uno de `TRATAMIENTOS`:

    {"palabra": "se declaró", "documento": {"medio", "fecha", "titular", "texto", "marca", "clase"}, "hecho": "H3"}
"""
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from hechos import ATRIBUYE, contiene, leer_hechos, leer_imagenes, numeros, sin_respaldo  # noqa: E402
from momentos import anclar, busca, errores_mojibake, palabras_de, roto  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Por versión: cuánto dura la historia y cuánto se ve cada cosa, en segundos. `pide` es la meta; pasado `tope` (o por debajo
# de `minimo`), la revisión no deja seguir. Lo que dice el guion se estima a `VOZ` palabras por segundo.
VERSIONES = {
    "corta": {"dura": (65, 90), "pide": (3, 5), "tope": 6.0, "minimo": 1.5, "tratamientos": 5},
    "larga": {"dura": (480, 720), "pide": (4, 8), "tope": 9.0, "minimo": 2.0, "tratamientos": 7},
}
VOZ = 2.7
CAPITULO = (60, 120)
# La historia, en orden, como títulos de guion.md. En pantalla no se leen.
PARTES = ("caída", "origen", "ascenso", "error", "consecuencia", "idea")

# Cada tratamiento: sus textos con lo más que caben, los que no pueden faltar y cuántas fuentes pide su hecho (0: solo si
# lleva un número, una fecha o una cita).
TRATAMIENTOS = {
    "capitulo": {"textos": {"titulo": 34, "pregunta": 90}, "pide": ("titulo", "pregunta"), "fuentes": 0},
    "mapa": {"textos": {"titulo": 50}, "pide": (), "otros": {"lugares", "ruta"}, "fuentes": 0},
    "ano": {"textos": {"que": 90, "dia": 20}, "pide": ("que",), "otros": {"ano"}, "fuentes": 2},
    "documento": {"textos": {"medio": 34, "fecha": 24, "titular": 110, "texto": 260, "marca": 90}, "pide": ("medio", "fecha", "marca"),
                  "otros": {"clase", "foto", "zona"}, "fuentes": 2},
    "foto": {"textos": {"fecha": 24, "lugar": 40}, "pide": (), "otros": {"foto", "forma", "foco", "ilustra", "natural"}, "fuentes": 0},
    "clip": {"textos": {"fecha": 24, "lugar": 40}, "pide": (), "otros": {"clip", "desde", "velocidad", "ilustra", "natural"}, "fuentes": 0},
    "cifra": {"textos": {"valor": 20, "que": 80}, "pide": ("valor", "que"), "otros": {"serie"}, "fuentes": 2},
    "comparacion": {"textos": {}, "pide": (), "otros": {"antes", "ahora"}, "fuentes": 0},
    "frase": {"textos": {"texto": 120, "de": 50}, "pide": ("texto",), "fuentes": 0},
}
FORMAS = ("plena", "copia", "partida")
CLASES = ("periodico", "informe")


def es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def leer_guion(texto: str) -> tuple[list[dict], list[str]]:
    """Lo que se dice, por partes: `[{"parte", "texto"}]` con las líneas de cada título, y los títulos que no son una
    parte. Las líneas en negrita no se dicen, como en los demás estilos."""
    partes: list[dict] = []
    raros = []
    for linea in texto.splitlines():
        s = linea.strip()
        if not s or s.startswith("**"):
            continue
        if s.startswith("#"):
            titulo = " ".join(palabras_de(s))
            parte = next((p for p in PARTES if titulo.startswith(" ".join(palabras_de(p)))), None)
            if parte:
                partes.append({"parte": parte, "texto": ""})
            elif partes or not s.startswith("# "):
                raros.append(s.lstrip("# "))
        elif partes:
            partes[-1]["texto"] += (" " if partes[-1]["texto"] else "") + s
        else:
            partes.append({"parte": "", "texto": s})
    return partes, raros


def tratamiento_de(m: dict) -> str | None:
    """Qué se ve en un momento: la clave de su tratamiento, o None si lleva ninguna o más de una."""
    suyos = [t for t in TRATAMIENTOS if t in m]
    return suyos[0] if len(suyos) == 1 else None


def partes_de(m: dict) -> dict:
    """Los datos del tratamiento, siempre como un objeto: la foto, el clip, el capítulo, el año y la frase escriben su
    valor suelto y lo demás a su lado."""
    t = tratamiento_de(m)
    v = m[t]
    if isinstance(v, dict):
        return v
    resto = {k: x for k, x in m.items() if k not in ("palabra", "vez", "hecho", t)}
    return {{"capitulo": "titulo", "frase": "texto"}.get(t, t): v, **resto}


def archivos_de(m: dict) -> list[dict]:
    """Los `{"foto"}` y `{"clip"}` de un momento, en el orden en que los dibuja el director."""
    t = tratamiento_de(m)
    d = partes_de(m)
    if t in ("foto", "clip"):
        return [{k: d[k] for k in (t, "desde", "velocidad") if k in d}]
    if t == "documento" and "foto" in d:
        return [{"foto": d["foto"]}]
    if t == "comparacion":
        return [{"foto": (d.get(k) or {}).get("foto", "")} for k in ("antes", "ahora")]
    return []


def hechos_de(m: dict, hechos: dict) -> tuple[list, list[str]]:
    pedidos = m.get("hecho")
    ids = [pedidos] if isinstance(pedidos, str) else pedidos if isinstance(pedidos, list) else []
    return [hechos[i] for i in ids if i in hechos], [str(i) for i in ids if i not in hechos]


def textos_de(m: dict) -> list[str]:
    """Todo lo que un momento pone en letras (las cifras de una serie van aparte, en `revisar_cifra`)."""
    t = tratamiento_de(m)
    d = partes_de(m)
    fuera = [str(d[k]) for k in TRATAMIENTOS[t]["textos"] if d.get(k)]
    if t == "ano":
        fuera.append(str(d.get("ano", "")))
    if t == "mapa":
        fuera += [str(p.get("nombre", "")) for p in d.get("lugares") or [] if isinstance(p, dict)]
    if t == "comparacion":
        fuera += [str((d.get(k) or {}).get("rotulo", "")) for k in ("antes", "ahora") if isinstance(d.get(k), dict)]
    return fuera


def _forma(proyecto: Path, que: str, t: str, m: dict, errores: list[str]) -> bool:
    """La forma de un momento: sus claves, sus textos y sus archivos. Devuelve si se puede seguir mirando."""
    d = partes_de(m)
    regla = TRATAMIENTOS[t]
    if not isinstance(m[t], dict) and t in ("mapa", "documento", "cifra", "comparacion"):
        errores.append(f"{que}: `{t}` es un objeto")
        return False
    permitidas = set(regla["textos"]) | regla.get("otros", set())
    if isinstance(m[t], dict) and (fuera := set(m) - {"palabra", "vez", "hecho", t}):
        errores.append(f"{que}: clave(s) que no van: {', '.join(sorted(fuera))}")
    if sobran := set(d) - permitidas:
        errores.append(f"{que}: `{t}` no lleva {', '.join(sorted(sobran))} (lleva {', '.join(sorted(permitidas))})")
    antes = len(errores)
    for k, tope in regla["textos"].items():
        v = d.get(k)
        if v is None:
            if k in regla["pide"]:
                errores.append(f"{que}: falta `{k}`")
        elif not isinstance(v, str) or not v.strip():
            errores.append(f"{que}: `{k}` es un texto")
        elif len(v) > tope:
            errores.append(f"{que}: `{k}` tiene {len(v)} caracteres y caben {tope}")
    for item in archivos_de(m):
        revisar_item(proyecto, que, item, errores)
    if t in ("foto", "clip"):
        if d.get("ilustra") is True:
            if d.get("fecha") or d.get("lugar"):
                errores.append(f"{que}: `ilustra` es para una imagen que no es del hecho: no lleva `fecha` ni `lugar`")
        elif not (d.get("fecha") and d.get("lugar")):
            errores.append(f"{que}: una imagen de archivo lleva `fecha` y `lugar`; si no es la del hecho, `\"ilustra\": true`")
        if d.get("ilustra") is True and d.get("forma") == "partida":
            errores.append(f"{que}: `partida` pone la fecha en grande al lado, y una imagen que solo ilustra no la lleva: `plena` o `copia`")
        if d.get("forma") not in (None, *FORMAS):
            errores.append(f"{que}: `forma` es {', '.join(FORMAS)}")
        _punto(que, "foco", d.get("foco"), 2, errores)
    if t == "documento":
        if d.get("clase") not in (None, *CLASES):
            errores.append(f"{que}: `clase` es {', '.join(CLASES)}")
        if d.get("foto"):
            if d.get("zona") is None:
                errores.append(f"{que}: con la `foto` del documento va `zona`: [x, y, ancho, alto] de la frase, de 0 a 1")
            _punto(que, "zona", d.get("zona"), 4, errores)
        elif not (d.get("titular") or d.get("texto")):
            errores.append(f"{que}: el documento lleva su `titular`, su `texto` o la `foto` del original")
        elif isinstance(d.get("marca"), str) and not any(d["marca"] in str(d.get(k) or "") for k in ("titular", "texto")):
            errores.append(f"{que}: `marca` tiene que estar, tal cual, en el `titular` o en el `texto`")
    if t == "ano" and not (isinstance(d.get("ano"), int) and not isinstance(d["ano"], bool) and 0 < d["ano"] < 2200):
        errores.append(f"{que}: `ano` es un año, en número")
    if t == "mapa":
        lugares = d.get("lugares")
        if not isinstance(lugares, list) or not 1 <= len(lugares) <= 6:
            errores.append(f"{que}: `lugares` es una lista de 1 a 6 sitios")
        else:
            for p in lugares:
                if not (isinstance(p, dict) and isinstance(p.get("nombre"), str) and 0 < len(p["nombre"]) <= 26
                        and isinstance(p.get("pais", ""), (str, bool)) and len(str(p.get("pais", ""))) <= 26
                        and es_numero(p.get("lon")) and es_numero(p.get("lat")) and abs(p["lon"]) <= 180 and abs(p["lat"]) <= 84):
                    errores.append(f'{que}: cada lugar es {{"nombre" (hasta 26 letras), "lon", "lat"}}, en grados')
                    break
    if t == "comparacion":
        for k in ("antes", "ahora"):
            lado = d.get(k)
            if not isinstance(lado, dict) or not lado.get("foto") or not isinstance(lado.get("rotulo"), str) or not 0 < len(lado["rotulo"]) <= 28:
                errores.append(f'{que}: `{k}` es {{"foto", "rotulo"}}, con el rótulo de hasta 28 letras («Rochester, 1910»)')
    if t == "cifra":
        serie = d.get("serie")
        if not (isinstance(serie, list) and 2 <= len(serie) <= 24
                and all(isinstance(p, list) and len(p) == 2 and isinstance(p[0], (str, int)) and es_numero(p[1]) and p[1] >= 0 for p in serie)):
            errores.append(f'{que}: `serie` es la gráfica de la cifra: de 2 a 24 puntos ["1990", 124], sin negativos')
        elif len({p[1] for p in serie}) == 1:
            errores.append(f"{que}: la `serie` no sube ni baja: esta cifra no pide una gráfica")
    return len(errores) == antes


def _punto(que: str, clave: str, v, n: int, errores: list[str]) -> None:
    if v is not None and not (isinstance(v, list) and len(v) == n and all(es_numero(x) and 0 <= x <= 1 for x in v)):
        errores.append(f"{que}: `{clave}` son {n} números de 0 a 1")


def _fuentes(que: str, t: str, m: dict, hechos: dict, dicho: str, errores: list[str]) -> None:
    """Lo que sale en pantalla está en su hecho: cada número, cada fecha, cada cita y quién la dijo."""
    d = partes_de(m)
    textos = textos_de(m)
    suyos, raros = hechos_de(m, hechos)
    for i in raros:
        errores.append(f"{que}: `hecho` «{i}» no está en fuentes/investigacion.md")
    necesita = TRATAMIENTOS[t]["fuentes"]
    con_cita = bool(t == "frase" and d.get("de"))
    respaldo = " · ".join(h.texto for h in suyos)
    citado = " · ".join(c for h in suyos for c in h.citas)
    # La fecha de un documento o de una foto puede venir de la ficha de su fuente.
    con_medios = respaldo + " · " + " · ".join(h.medios for h in suyos)
    fechados = {str(d.get("fecha") or ""), str(d.get("de") or "")}
    faltan = []
    for x in textos:
        faltan += sin_respaldo(x, con_medios if x in fechados else respaldo, citado)
    if t == "cifra" and isinstance(d.get("serie"), list):
        hay = {v for _, v, _ in numeros(respaldo)}
        for etiqueta, valor in d["serie"]:
            for crudo, v, _ in [*numeros(str(etiqueta)), *numeros(f"{valor:g}" if valor < 1e6 else str(round(valor)))]:
                if v not in hay:
                    faltan.append(f"«{crudo}» (de la serie)")
    if t == "documento":
        for k in ("titular", "texto"):
            if d.get(k) and not contiene(citado, d[k]):
                faltan.append(f"el `{k}`, que es una cita: va tal cual en una `- Cita:`")
        if d.get("foto") and d.get("marca") and not contiene(citado, d["marca"]):
            faltan.append("la `marca`, que es una cita: va tal cual en una `- Cita:`")
        if d.get("medio") and not contiene(con_medios, d["medio"]):
            faltan.append(f"el medio «{d['medio']}»")
    if con_cita:
        if not contiene(citado, d["texto"]):
            faltan.append("la frase, que es una cita: va tal cual en una `- Cita:`")
        # «Elena Albor, Revista Onda, 1934»: cada trozo, donde esté.
        if not all(contiene(con_medios, x) for x in d["de"].split(",") if palabras_de(x)):
            faltan.append(f"quién la dijo («{d['de']}»)")
    if faltan:
        faltan = list(dict.fromkeys(faltan))
        donde = f"no está en {', '.join(h.id for h in suyos)}" if suyos else "no dice de qué `hecho` sale"
        errores.append(f"{que}: {donde}: {'; '.join(faltan)}")
    elif not suyos and (necesita or con_cita) and not raros:
        errores.append(f"{que}: falta `hecho`, de dónde sale lo que se ve")
    for h in suyos:
        if (necesita == 2 or con_cita or h.viva) and h.distintas() < 2:
            errores.append(f"{que}: {h.id} tiene una sola fuente y lo que sostiene la historia pide dos distintas")
        if h.acusacion and not set(palabras_de(dicho)) & set(ATRIBUYE):
            errores.append(f"{que}: {h.id} es una acusación: lo que se dice ahí tiene que decir quién acusa o que está por "
                           f"probarse («según la fiscalía…»), y dice «{dicho[:70]}»")


def _oracion(crudas: list[str], a: int, b: int) -> str:
    """Lo que se dice de la palabra `a` a la `b`, con su oración entera por los dos lados."""
    while a > 0 and not re.search(r"[.!?…]$", crudas[a - 1]):
        a -= 1
    while b < len(crudas) and not re.search(r"[.!?…]$", crudas[b - 1]):
        b += 1
    return " ".join(crudas[a:b])


def _ritmo(duran: list[tuple[int, str, float]], version: dict, de: str) -> list[str]:
    fuera = []
    for k, palabra, s in duran:
        if s > version["tope"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de} con lo mismo en pantalla: pon otro momento en medio "
                         f"(la imagen cambia cada {version['pide'][0]} a {version['pide'][1]} s)")
        elif s < version["minimo"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de}, no da tiempo a verlo: quítalo o dale más texto")
    return fuera


def _historia(partes: list[dict], raros: list[str]) -> list[str]:
    nombres = [p["parte"] for p in partes]
    errores = [f"guion.md: el título «{r}» no es una parte de la historia" for r in raros]
    if nombres != list(PARTES):
        errores.append("guion.md: la historia va en sus seis partes, en este orden y con su título (`## Caída`…): "
                       + ", ".join(PARTES) + (f". Hay: {', '.join(n or '(texto antes del primer título)' for n in nombres)}" if nombres else ""))
    for p in partes:
        if not p["texto"]:
            errores.append(f"guion.md: «{p['parte']}» no dice nada")
    return errores


def leer_momentos(proyecto: Path) -> tuple[dict, list[str]]:
    archivo = proyecto / "momentos.json"
    if not archivo.exists():
        return {}, ["falta momentos.json en la raíz del proyecto"]
    try:
        datos = json.loads(archivo.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        return {}, [f"momentos.json no es JSON: {e}"]
    if not isinstance(datos, dict):
        return {}, ["momentos.json es un objeto con `aspecto`, `titulo` y `momentos`"]
    return datos, []


def version_de(datos: dict, formato: str) -> str:
    """La corta o la larga: la que diga `version` y, sin ella, larga en horizontal y corta en vertical."""
    v = datos.get("version")
    return v if v in VERSIONES else "larga" if formato == "horizontal" else "corta"


def rango(datos: dict, version: str) -> tuple[float, float]:
    """Cuánto tiene que durar: lo de su versión o, si el usuario pidió otra cosa (`dura`, en segundos), eso ±15 %."""
    d = datos.get("dura")
    return (d * 0.85, d * 1.15) if es_numero(d) and d > 0 else VERSIONES[version]["dura"]


def revisar(proyecto: Path, formato: str | None = None) -> tuple[dict, list[str]]:
    """Todo lo que falla, de una vez, y lo leído: `{"formato", "version", "datos", "momentos", "hechos", "partes", "imagenes"}`; cada
    momento lleva además su `parte`."""
    datos, errores = leer_momentos(proyecto)
    if errores:
        return {}, errores
    for f in ("guion.md", "fuentes/investigacion.md"):
        if not (proyecto / f).exists():
            errores.append(f"falta {f}")
        elif malo := roto((proyecto / f).read_text(encoding="utf-8-sig")):
            errores.append(f"{f} tiene la codificación rota («{malo}»): UTF-8 leído como latin-1; reescríbelo en UTF-8")
    if errores:
        return {}, errores
    errores += errores_mojibake(datos)
    if sobran := set(datos) - {"formato", "version", "dura", "titulo", "portada_titulo", "aspecto", "corrige", "monetizar", "momentos"}:
        errores.append(f"clave(s) que no van: {', '.join(sorted(sobran))}")
    formato = formato or datos.get("formato", "vertical")
    if formato not in FORMATOS:
        errores.append(f'`formato` «{formato}»: va "vertical" u "horizontal"')
        formato = "vertical"
    if datos.get("version") not in (None, *VERSIONES):
        errores.append('`version` es "corta" o "larga"')
    if datos.get("dura") is not None and not (es_numero(datos["dura"]) and 20 <= datos["dura"] <= 1200):
        errores.append("`dura` son los segundos que pidió el usuario, de 20 a 1200")
    if not isinstance(datos.get("corrige", {}), dict) or not all(isinstance(v, str) and k.strip() and v.strip() for k, v in datos.get("corrige", {}).items()):
        errores.append('`corrige` es {"lo que se oyó": "como se escribe"}')
    version = version_de(datos, formato)
    regla, avisos = VERSIONES[version], []
    if not isinstance(datos.get("monetizar", False), bool):
        errores.append("`monetizar` es true (el video dura de 65 a 90 s) o se quita")
    elif datos.get("monetizar") and version == "larga":
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    for k in ("titulo", "portada_titulo"):
        if not isinstance(datos.get(k), str) or not datos[k].strip():
            errores.append(f"falta `{k}`" + (" (de 2 a 5 palabras)" if k == "portada_titulo" else ""))
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    malos = aspecto.errores(datos.get("aspecto"))
    errores += malos
    if not malos and (otra := aspecto.repetido(proyecto, datos["aspecto"])):
        avisos.append(f"aspecto: «{otra}» ya usa esa letra con ese color: si no es una serie, cambia una de las dos")

    partes, raros = leer_guion((proyecto / "guion.md").read_text(encoding="utf-8-sig"))
    errores += _historia(partes, raros)
    texto = " ".join(p["texto"] for p in partes)
    crudas = [w for w in texto.split() if palabras_de(w)]
    dichas = palabras_de(texto)
    investigacion = (proyecto / "fuentes" / "investigacion.md").read_text(encoding="utf-8-sig")
    hechos, malos = leer_hechos(investigacion)
    imagenes = leer_imagenes(investigacion)
    errores += [f"fuentes/investigacion.md: {m}" for m in malos]

    # Los subtítulos ponen en pantalla todo lo que se dice: también esos números y esas citas salen de un hecho.
    respaldo = " · ".join(h.texto for h in hechos.values())
    citado = " · ".join(c for h in hechos.values() for c in h.citas)
    if hechos and (faltan := sin_respaldo(texto, respaldo, citado)):
        errores.append("guion.md dice, y los subtítulos ponen en pantalla, lo que no está en ningún hecho: " + "; ".join(dict.fromkeys(faltan)))
    dura = len(dichas) / VOZ
    lo, hi = rango(datos, version)
    if dichas and not lo * 0.9 <= dura <= hi * 1.1:
        errores.append(f"guion.md: {len(dichas)} palabras son unos {dura:.0f} s y la historia {version} va de {lo:.0f} a {hi:.0f} s "
                       f"(de {lo * VOZ:.0f} a {hi * VOZ:.0f} palabras)")

    momentos = datos.get("momentos")
    if not isinstance(momentos, list) or not momentos or not all(isinstance(m, dict) for m in momentos):
        errores.append("`momentos` es la lista de lo que se ve, cada uno con su `palabra`")
        return {}, errores
    indices, malos = anclar(momentos, dichas, "el guion")
    errores += malos
    # De qué parte es cada palabra dicha.
    de_parte = [p["parte"] for p in partes for _ in palabras_de(p["texto"])]
    antes = None
    vistos = set()
    leidos = []
    for k, m in enumerate(momentos):
        que = f"momento {k + 1} («{m.get('palabra', '')}»)"
        i = 0 if k == 0 else indices[k]
        leidos.append({**m, "parte": de_parte[i] if 0 <= i < len(de_parte) else ""})
        t = tratamiento_de(m)
        if not t:
            errores.append(f"{que}: lleva uno de {', '.join(TRATAMIENTOS)}, y uno solo")
            antes = None
            continue
        if t == antes:
            errores.append(f"{que}: `{t}` otra vez: dos momentos seguidos no llevan el mismo tratamiento")
        antes = t
        vistos.add(t)
        if not _forma(proyecto, que, t, m, errores):
            continue
        for item in archivos_de(m):
            ruta = str(item.get("foto", item.get("clip")))
            if es_local(ruta) and ruta not in imagenes:
                errores.append(f"{que}: fuentes/investigacion.md no dice de quién es {ruta}: `- Imagen: {ruta} — <archivo, licencia y página>`")
        fin = next((x for x in indices[k + 1:] if x > i), len(crudas))
        dicho = _oracion(crudas, i, fin) if i >= 0 else texto
        _fuentes(que, t, m, hechos, dicho, errores)
    if len(vistos) < regla["tratamientos"]:
        errores.append(f"solo hay {len(vistos)} tratamientos distintos ({', '.join(sorted(vistos))}): una historia {version} lleva "
                       f"{regla['tratamientos']} o más")
    if all(i >= 0 for i in indices):
        inicios = [0, *indices[1:], len(dichas)]
        errores += _ritmo([(k, str(m.get("palabra", "")), (b - a) / VOZ) for k, (m, a, b) in enumerate(zip(momentos, inicios, inicios[1:]))],
                          regla, "(estimados)")
        errores += _capitulos(leidos, inicios, dichas, version)
    return {"formato": formato, "version": version, "datos": datos, "momentos": leidos, "hechos": hechos, "partes": partes, "imagenes": imagenes, "avisos": avisos}, errores


def _capitulos(momentos: list[dict], inicios: list[int], dichas: list[str], version: str) -> list[str]:
    """En la larga: el primer capítulo abre después de la caída, cada uno dura de uno a dos minutos y su pregunta se dice
    justo antes de él, que es lo que lleva de uno al siguiente."""
    suyos = [k for k, m in enumerate(momentos) if "capitulo" in m]
    if version == "corta":
        return [f"momento {k + 1}: la historia corta no lleva capítulos" for k in suyos]
    if not suyos:
        return ["la historia larga va en capítulos: un momento `capitulo` cada 1 o 2 minutos"]
    fuera = []
    if momentos[suyos[0]].get("parte") != "origen":
        fuera.append("el primer `capitulo` abre el origen: antes va la caída, sin título")
    antes = 0
    for n, k in enumerate(suyos):
        d = partes_de(momentos[k])
        if d.get("pregunta"):
            if not str(d["pregunta"]).strip().endswith("?"):
                fuera.append(f"capítulo {n + 1}: su `pregunta` es la que deja abierta lo de antes, y acaba en «?»")
            elif busca(dichas[antes:inicios[k] + len(palabras_de(d["pregunta"]))], d["pregunta"]) < 0:
                fuera.append(f"capítulo {n + 1}: su `pregunta` se dice antes de él, al cerrar lo anterior, y el guion no la dice ahí: «{d['pregunta']}»")
        fin = inicios[suyos[n + 1]] if n + 1 < len(suyos) else len(dichas)
        fuera += _dura_capitulo(n, (fin - inicios[k]) / VOZ, "estimados")
        antes = inicios[k]
    return fuera


def _dura_capitulo(n: int, s: float, de: str) -> list[str]:
    if CAPITULO[0] * 0.9 <= s <= CAPITULO[1] * 1.1:
        return []
    return [f"capítulo {n + 1}: {s:.0f} s ({de}); cada uno va de {CAPITULO[0]} a {CAPITULO[1]} s"]


def ritmo_de_la_voz(momentos_t: list[dict], version: str, total: float, dura: tuple[float, float]) -> list[str]:
    """Lo mismo con la voz de verdad (`t0`, `t1`), antes de renderizar."""
    fuera = _ritmo([(k, str(m.get("palabra", "")), m["t1"] - m["t0"]) for k, m in enumerate(momentos_t)], VERSIONES[version], "de voz")
    if not dura[0] * 0.9 <= total <= dura[1] * 1.1:
        fuera.append(f"la voz dura {total:.0f} s y la historia va de {dura[0]:.0f} a {dura[1]:.0f} s: ajusta el guion y pide la voz otra vez")
    suyos = [m["t0"] for m in momentos_t if "capitulo" in m] + [total]
    if version == "larga":
        for n, (a, b) in enumerate(zip(suyos, suyos[1:])):
            fuera += _dura_capitulo(n, b - a, "de voz")
    return fuera


def capitulos(momentos_t: list[dict], titulo: str) -> str:
    """Los capítulos para la descripción de YouTube, uno por línea: el primero es siempre 0:00, el arranque sin título."""
    def reloj(s: float) -> str:
        s = int(s)
        return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"

    lineas = [f"0:00 {titulo}"]
    lineas += [f"{reloj(m['t0'])} {' '.join(partes_de(m)['titulo'].split())}" for m in momentos_t if "capitulo" in m]
    return "\n".join(lineas) + "\n"
