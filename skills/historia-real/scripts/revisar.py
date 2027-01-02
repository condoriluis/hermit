"""revisar.py — todo lo que se comprueba de una historia antes de gastar voz y render: la forma de `momentos.json`, los
hechos, la historia y el ritmo. `revisar(proyecto)` devuelve lo leído (con sus `avisos`, que no paran) y **todos** los errores de una vez; `ritmo_de_la_voz` y
`capitulos` miden lo mismo con los segundos de la voz de verdad.

Qué se ve en cada momento, uno de `TRATAMIENTOS`:

    {"palabra": "se declaró", "documento": {"medio", "fecha", "titular", "texto", "marca", "clase"}, "hecho": "H3"}
"""
import json
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(Path(__file__).resolve().parent))
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import variedad  # noqa: E402
from bancos import revisar_item  # noqa: E402
from capitulos import VOZ, capitulos_mal, guion_mal, lista, rango, version_de, voz_mal  # noqa: E402
from hechos import dichos, errores_de, errores_del_guion, leer_hechos, leer_imagenes, sin_dueno  # noqa: E402
from monetizar import mal_escrito  # noqa: E402
from momentos import anclar, busca, errores_mojibake, palabras_de, roto  # noqa: E402
from numeros import con_punto  # noqa: E402

FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080)}
# Por versión: cuánto se ve cada cosa, en segundos (lo que dura la historia lo dice `capitulos.py`). `pide` es la meta; pasado
# `tope` (o por debajo de `minimo`), la revisión no deja seguir. Lo que dice el guion se estima a `VOZ` palabras por segundo.
VERSIONES = {
    "corta": {"pide": (3, 5), "tope": 6.0, "minimo": 1.5, "tratamientos": 5},
    "larga": {"pide": (4, 8), "tope": 9.0, "minimo": 2.0, "tratamientos": 7},
}
# La historia, en orden, como títulos de guion.md. En pantalla no se leen.
PARTES = ("caída", "origen", "ascenso", "error", "consecuencia", "idea")
# Con el aspecto cómic, que también cuenta hazañas: el gancho, lo que quería, lo que se le cruzó, cómo siguió y cómo acabó.
PARTES_COMIC = ("gancho", "reto", "choque", "vuelta", "final")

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


def es_comic(datos: dict) -> bool:
    return datos.get("aspecto") == "comic"


def leer_guion(texto: str, suyas: tuple[str, ...] = PARTES) -> tuple[list[dict], list[str]]:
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
            parte = next((p for p in suyas if titulo.startswith(" ".join(palabras_de(p)))), None)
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


def huella(datos: dict) -> dict:
    """Cómo es una historia, para no repetir la de al lado (`variedad.avisos`)."""
    return {"aspecto": datos["aspecto"], "orden": [tratamiento_de(m) for m in datos["momentos"]]}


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
            errores.append(f"{que}: una imagen de archivo lleva `fecha` y `lugar`; si no la hay, dibújalo; una genérica, solo para algo genérico, lleva `\"ilustra\": true`")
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


def _en_pantalla(que: str, t: str, m: dict, dicho: str) -> dict:
    """Lo que un momento pone en pantalla, como lo comprueba `hechos.errores_de`: cada número, cada fecha, cada cita y quién
    la dijo salen de su hecho."""
    d = partes_de(m)
    con_cita = bool(t == "frase" and d.get("de"))
    # La fecha de un documento o de una foto puede venir de la ficha de su fuente.
    item = {"que": que, "textos": textos_de(m), "hecho": m.get("hecho"), "dicho": dicho, "citas": {}, "nombres": {},
            "pide": 2 if con_cita else TRATAMIENTOS[t]["fuentes"], "fechas": {str(d.get("fecha") or ""), str(d.get("de") or "")}}
    if t == "cifra" and isinstance(d.get("serie"), list):
        item["serie"] = d["serie"]
    if t == "documento":
        item["citas"] = {f"el `{k}`": d.get(k) for k in ("titular", "texto")}
        if d.get("foto"):
            item["citas"]["la `marca`"] = d.get("marca")
        if d.get("medio"):
            item["nombres"] = {f"el medio «{d['medio']}»": d["medio"]}
    if con_cita:
        item["citas"] = {"la frase": d["texto"]}
        # «Elena Albor, Revista Onda, 1934»: cada trozo, donde esté.
        item["nombres"] = {f"quién la dijo («{d['de']}»)": d["de"].split(",")}
    return item


def _ritmo(duran: list[tuple[int, str, float]], version: dict, de: str) -> list[str]:
    fuera = []
    for k, palabra, s in duran:
        if s > version["tope"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de} con lo mismo en pantalla: pon otro momento en medio "
                         f"(la imagen cambia cada {version['pide'][0]} a {version['pide'][1]} s)")
        elif s < version["minimo"]:
            fuera.append(f"momento {k + 1} («{palabra}»): {s:.1f} s {de}, no da tiempo a verlo: quítalo o dale más texto")
    return fuera


def _historia(partes: list[dict], raros: list[str], suyas: tuple[str, ...] = PARTES) -> list[str]:
    nombres = [p["parte"] for p in partes]
    errores = [f"guion.md: el título «{r}» no es una parte de la historia" for r in raros]
    if nombres != list(suyas):
        errores.append(f"guion.md: la historia va en sus {'cinco' if suyas is PARTES_COMIC else 'seis'} partes, en este orden y con su título (`## {suyas[0].capitalize()}`…): "
                       + ", ".join(suyas) + (f". Hay: {', '.join(n or '(texto antes del primer título)' for n in nombres)}" if nombres else ""))
    for p in partes:
        if not p["texto"]:
            errores.append(f"guion.md: «{p['parte']}» no dice nada")
    return errores


def leer_momentos(proyecto: Path) -> tuple[dict, list[str]]:
    archivo = proyecto / "momentos.json"
    if not archivo.exists():
        return {}, ["falta momentos.json en la raíz del proyecto"]
    try:
        datos = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except json.JSONDecodeError as e:
        return {}, [f"momentos.json no es JSON: {e}"]
    if not isinstance(datos, dict):
        return {}, ["momentos.json es un objeto con `aspecto`, `titulo` y `momentos`"]
    return datos, []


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
    if sobran := set(datos) - {"formato", "version", "dura", "titulo", "portada_titulo", "aspecto", "aspecto_fijo", "corrige", "monetizar", "momentos",
                               *(COMIC if es_comic(datos) else ())}:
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
    comic = es_comic(datos)
    version = "corta" if comic else version_de(datos, formato)
    if comic and datos.get("version") == "larga":
        errores.append("el aspecto cómic es para una historia corta (hasta 90 s): cada plano son dos o tres dibujos; quita `version`")
    regla, avisos = VERSIONES[version], []
    if malos := mal_escrito(datos):
        errores += malos
    elif datos.get("monetizar") and version == "larga":
        errores.append("`monetizar` es para la corta: la larga dura lo suyo, quítalo")
    for k in ("titulo", "portada_titulo"):
        if not isinstance(datos.get(k), str) or not datos[k].strip():
            errores.append(f"falta `{k}`" + (" (de 2 a 5 palabras)" if k == "portada_titulo" else ""))
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    malos = [] if comic else variedad.aspecto_mal(datos.get("aspecto"), aspecto.CLAVES, "esta historia")
    errores += malos
    if not malos and not comic:
        avisos += variedad.avisos(proyecto, "momentos.json", huella, aspecto.DISTINGUEN)

    partes, raros = leer_guion((proyecto / "guion.md").read_text(encoding="utf-8-sig"), PARTES_COMIC if comic else PARTES)
    errores += _historia(partes, raros, PARTES_COMIC if comic else PARTES)
    texto = " ".join(p["texto"] for p in partes)
    dichas = palabras_de(texto)
    investigacion = (proyecto / "fuentes" / "investigacion.md").read_text(encoding="utf-8-sig")
    hechos, malos = leer_hechos(investigacion)
    imagenes = leer_imagenes(investigacion)
    errores += [f"fuentes/investigacion.md: {m}" for m in malos]

    errores += errores_del_guion(texto, hechos)
    errores += guion_mal(len(dichas), rango(datos, version), f"la historia {version}")

    momentos = datos.get("momentos")
    if not isinstance(momentos, list) or not momentos or not all(isinstance(m, dict) for m in momentos):
        errores.append("`momentos` es la lista de lo que se ve, cada uno con su `palabra`")
        return {}, errores
    indices, malos = anclar(momentos, dichas, "el guion")
    errores += malos
    if comic:
        if all(i >= 0 for i in indices):
            errores += _comic(proyecto, datos, texto, [0, *indices[1:]], formato, hechos, avisos)
        return {"formato": formato, "version": version, "datos": datos, "momentos": momentos, "hechos": hechos, "partes": partes, "imagenes": imagenes, "avisos": avisos}, errores
    # De qué parte es cada palabra dicha.
    de_parte = [p["parte"] for p in partes for _ in palabras_de(p["texto"])]
    entran = [0, *indices[1:]]
    se_dice = dichos(texto, entran)
    ques = [f"momento {k + 1} («{m.get('palabra', '')}»)" for k, m in enumerate(momentos)]
    orden = [tratamiento_de(m) for m in momentos]
    repite = variedad.seguidos(orden, ques)
    leidos = []
    for k, m in enumerate(momentos):
        que, i, t = ques[k], entran[k], orden[k]
        leidos.append({**m, "parte": de_parte[i] if 0 <= i < len(de_parte) else ""})
        if not t:
            errores.append(f"{que}: lleva uno de {', '.join(TRATAMIENTOS)}, y uno solo")
            continue
        if k in repite:
            errores.append(repite[k])
        if not _forma(proyecto, que, t, m, errores):
            continue
        errores += sin_dueno(que, [str(x.get("foto", x.get("clip"))) for x in archivos_de(m)], imagenes)
        errores += errores_de(_en_pantalla(que, t, m, se_dice[k]), hechos)
    errores += variedad.pocos(orden, regla["tratamientos"], f"una historia {version}")
    if all(i >= 0 for i in indices):
        inicios = [0, *indices[1:], len(dichas)]
        errores += _ritmo([(k, str(m.get("palabra", "")), (b - a) / VOZ) for k, (m, a, b) in enumerate(zip(momentos, inicios, inicios[1:]))],
                          regla, "(estimados)")
        errores += _capitulos(leidos, inicios, dichas, version)
    return {"formato": formato, "version": version, "datos": datos, "momentos": leidos, "hechos": hechos, "partes": partes, "imagenes": imagenes, "avisos": avisos}, errores


# Lo que `momentos.json` lleva de más en el aspecto cómic: la banda (o `false`), y el plano de la portada de respaldo.
COMIC = ("musica", "portada_plano", "total")


def _comic(proyecto: Path, datos: dict, texto: str, entran: list[int], formato: str, hechos: dict, avisos: list[str]) -> list[str]:
    """El aspecto cómic: los dibujos y los planos (`comic.py`), lo que va en letras y quién sale dibujado."""
    import comic_video  # aquí: solo lo lleva una historia dibujada
    if datos.get("musica", "alegre") is not False and datos.get("musica", "alegre") not in comic_video.HUMORES:
        return [f"`musica` es {', '.join(comic_video.HUMORES)}, o false"]
    d = comic_video.leer(proyecto, datos, texto, entran, formato)
    errores = list(d.errores)
    se_dice = dichos(texto, entran)
    for x in d.pantalla:
        errores += errores_de({**x, "dicho": se_dice[x["k"]], "citas": {}, "nombres": {}, "pide": 0}, hechos)
    for n, p in d.dib.personajes.items():
        # Una persona real se dibuja solo si ya murió, y la fuente lo dice.
        if not p.get("inventado") and p.get("hecho"):
            suyo = hechos.get(p["hecho"])
            if not suyo or str(p.get("murio")) not in suyo.texto:
                errores.append(f"dibujos.json: «{n}»: el hecho {p['hecho']} no dice que murió en {p.get('murio')}: anótalo en fuentes/investigacion.md con su fuente")
            elif suyo.viva:
                errores.append(f"dibujos.json: «{n}»: {p['hecho']} dice que está viva, y a una persona viva no se la dibuja")
    avisos += d.avisos
    if faltan := d.dib.sin_nombre():
        avisos.append(f"dibujos.json: sin `nombre`, lo que el usuario lee en Hermit («Luis Pardo», «Barco Yelcho»): {', '.join(faltan)}")
    if not errores and (falta := d.dib.faltan(d.usados)):
        avisos.append(f"faltan {len(falta)} de {len(d.dib.dibujos)} dibujos en fuentes/dibujos/: {', '.join(falta)} (scripts/dibujos.py, COMIC.md)")
    return errores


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
        antes = inicios[k]
    return fuera + capitulos_mal([inicios[k] / VOZ for k in suyos], len(dichas) / VOZ)


def ritmo_de_la_voz(momentos_t: list[dict], version: str, total: float, dura: tuple[float, float]) -> list[str]:
    """Lo mismo con la voz de verdad (`t0`, `t1`), antes de renderizar."""
    fuera = _ritmo([(k, str(m.get("palabra", "")), m["t1"] - m["t0"]) for k, m in enumerate(momentos_t)], VERSIONES[version], "de voz")
    fuera += voz_mal(total, dura, "la historia")
    if version == "larga":
        fuera += capitulos_mal([t for t, _ in entradas_de(momentos_t)], total, "de voz")
    return fuera


def entradas_de(momentos_t: list[dict]) -> list[tuple[float, str]]:
    """Los capítulos, con el segundo en que entran, como los pide `capitulos.py`."""
    return [(m["t0"], str(partes_de(m)["titulo"])) for m in momentos_t if "capitulo" in m]


def capitulos(momentos_t: list[dict], titulo: str) -> str:
    """Los capítulos para la descripción de YouTube, uno por línea: el primero es siempre 0:00, el arranque sin título."""
    return lista(entradas_de(momentos_t), titulo)
