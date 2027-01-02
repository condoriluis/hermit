"""escenas.py — lo que se comprueba de un collage antes de gastar voz y render, y los segundos de cada escena.

`revisar(proyecto)` lee `guion.md`, `escenas.json` y `fuentes/investigacion.md` y devuelve lo leído (con sus `avisos`, que no
paran) y **todos** los errores de una vez. Una escena:

    {"palabra": "le aventé", "lugar": "cocina", "accion": "lanza", "quien": "yo", "a": "rival", "que": "sarten",
     "golpe": "sartén", "resultado": "esquiva", "letrero": "Plan B", "marca": true}
"""
import json
import re
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))
import aspecto  # noqa: E402
import variedad  # noqa: E402
from actos import ACCIONES, FUERZA, RESULTADOS  # noqa: E402
from bancos import es_local, revisar_item  # noqa: E402
from catalogo import ASSETS, ESTRUCTURAS, FORMATOS, LUGARES, PERSONAS, de_quien, poses_del_usuario  # noqa: E402
from hechos import errores_del_guion, leer_hechos, leer_imagenes, sin_dueno  # noqa: E402
from monetizar import mal_escrito  # noqa: E402
from momentos import anclar, busca, errores_mojibake, palabras_de, roto, texto_guion  # noqa: E402
from numeros import con_punto  # noqa: E402

VOZ = 2.8  # palabras por segundo
TOPE, MINIMO = 6.5, 1.2  # lo que dura una escena, en segundos
GANCHO = 4.5
COMUNES = {"palabra", "vez", "lugar", "accion", "golpe", "letrero", "marca", "situacion", "punto", "foto"}
RAIZ = {"formato", "idioma", "titulo", "portada_titulo", "estructura", "estructura_fija", "aspecto", "aspecto_fijo", "elenco", "corrige", "monetizar", "escenas"}
OBJETOS = sorted(p.stem for p in (ASSETS / "objetos").glob("*.webp") if p.stem not in ("mano", "palma"))
ATAQUES = ("golpea", "lanza", "patea", "dispara", "aplasta", "vuela")
# El gancho es una escena: se entiende sin sonido, así que algo le pasa a alguien.
GANCHOS = ("entra", "persigue", "golpea", "lanza", "patea", "dispara", "aplasta", "vuela", "cae", "discute", "crece")
# Cuántas marcas (peldaños, asaltos, pruebas, pasos) pide cada estructura, y la acción que no puede faltarle.
PIDE = {"escalada": (3, None), "duelo": (2, None), "juicio": (2, "sella"), "instructivo": (3, "arma")}


def oraciones(texto: str) -> list[tuple[str, int, int]]:
    """Cada frase del guion con las palabras (`palabras_de`) que ocupa: `(frase, desde, hasta)`."""
    fuera, n = [], 0
    for f in re.split(r"(?<=[.!?…])\s+", texto.strip()):
        cuantas = len(palabras_de(f))
        if cuantas in (1, 2) and fuera:  # «Todas.» remata la frase de antes: se ve con ella
            antes = fuera.pop()
            fuera.append((f"{antes[0]} {f.strip()}", antes[1], n + cuantas))
            n += cuantas
        elif cuantas:
            fuera.append((f.strip(), n, n + cuantas))
            n += cuantas
    return fuera


def huella(datos: dict) -> dict:
    """Cómo es un collage, para no repetir el de al lado (`variedad.avisos`)."""
    return {"aspecto": {**datos["aspecto"], "estructura": datos["estructura"]}, "orden": [e.get("accion") for e in datos["escenas"]]}


EJES = {**aspecto.DISTINGUEN, "estructura": ESTRUCTURAS}


def _vecinos(proyecto: Path, datos: dict) -> list[str]:
    """Lo que se repite de los últimos: el aspecto entero, el orden y, con el de al lado, la estructura o el papel."""
    fuera = variedad.avisos(proyecto, "escenas.json", huella, EJES)
    cerca = variedad.vecinos(proyecto, "escenas.json", huella, EJES, 3)
    if not cerca:
        return fuera
    ejes = list(EJES)
    for eje, fijo in (("estructura", "estructura_fija"), ("papel", "aspecto_fijo")):
        n = ejes.index(eje)
        usadas = [o["aspecto"][n] for o in cerca if o["aspecto"]]
        mia = datos["estructura"] if eje == "estructura" else datos["aspecto"][eje]
        if usadas and usadas[0] == mia and not datos.get(fijo):
            libres = [x for x in EJES[eje] if x not in usadas]
            fuera.append(f"{eje}: «{cerca[0]['nombre']}», el último, también es {mia}: prueba {', '.join(libres)}. Si lo pidió el usuario, pon `\"{fijo}\": true`")
    return fuera


def _escena(proyecto: Path, que: str, e: dict, datos: dict, errores: list[str]) -> None:
    accion = e.get("accion")
    if accion not in ACCIONES:
        errores.append(f"{que}: `accion` es una de {', '.join(ACCIONES)}")
        return
    regla = ACCIONES[accion]
    if faltan := [k for k in regla["pide"] if not e.get(k)]:
        errores.append(f"{que}: `{accion}` pide {', '.join(f'`{k}`' for k in faltan)}")
    if sobran := set(e) - COMUNES - set(regla["pide"]) - set(regla["otros"]):
        errores.append(f"{que}: `{accion}` no lleva {', '.join(sorted(sobran))}")
    if e.get("lugar") not in LUGARES:
        errores.append(f"{que}: `lugar` es uno de {', '.join(LUGARES)}")
    for k in ("quien", "a"):
        if e.get(k) and (q := de_quien(datos, str(e[k]))) not in (*PERSONAS, "mio", *OBJETOS):
            errores.append(f"{que}: `{k}` «{e[k]}» no está en el elenco ni en la biblioteca")
    cosas = [e["que"]] if e.get("que") else []
    if accion == "arma":
        partes = e.get("partes")
        if not isinstance(partes, list) or not 2 <= len(partes) <= 5:
            errores.append(f"{que}: `partes` son de 2 a 5 cosas de la biblioteca, de abajo arriba")
        else:
            cosas += partes
    for c in cosas:
        if c not in OBJETOS:
            errores.append(f"{que}: no hay «{c}» en la biblioteca: {', '.join(OBJETOS)}")
    if e.get("resultado") not in (None, *RESULTADOS):
        errores.append(f"{que}: `resultado` es {', '.join(RESULTADOS)}")
    if e.get("punto") not in (None, "yo", "rival"):
        errores.append(f'{que}: `punto` es "yo" o "rival": quién gana este')
    if e.get("letrero") is not None and not (isinstance(e["letrero"], str) and 0 < len(e["letrero"].strip()) <= 26):
        errores.append(f"{que}: `letrero` es un texto de hasta 26 letras: en el teléfono no se lee más")
    if accion == "cuenta" and not 1 <= len(str(e.get("valor", ""))) <= 7:
        errores.append(f"{que}: `valor` es la cifra, de hasta 7 signos")
    if e.get("foto") and accion != "muestra":
        errores.append(f"{que}: una `foto` del usuario la enseña la acción `muestra`")


def _estructura(datos: dict, escenas: list[dict]) -> list[str]:
    """Que la historia tenga la forma que dice: sus marcas, su final y, en la escalada, cada vez algo más grande."""
    est, fuera = datos["estructura"], []
    pide, final = PIDE[est]
    tramos: list[list[tuple[int, dict]]] = [[]]
    for k, e in enumerate(escenas):
        if e.get("situacion") and k:
            tramos.append([])
        tramos[-1].append((k, e))
    for n, tramo in enumerate(tramos):
        de = f"la situación {n + 1}: " if len(tramos) > 1 else ""
        marcas = [(k, e) for k, e in tramo if e.get("marca")]
        minimo = pide if len(tramos) == 1 else 2
        if len(marcas) < minimo:
            fuera.append(f"{de}{est} pide al menos {minimo} escenas con `marca` (cada {ESTRUCTURAS[est]['cuenta']} abre con una) y hay {len(marcas)}")
        if est == "escalada":
            antes = None
            for k, e in tramo:
                if e.get("accion") in ATAQUES and e.get("que") in FUERZA:
                    f = FUERZA[e["que"]]
                    if antes and f < antes[0] or (antes and e.get("marca") and f == antes[0] and e["que"] != antes[1]):
                        fuera.append(f"escena {k + 1}: la escalada no sube: «{e['que']}» (fuerza {f}) va después de «{antes[1]}» ({antes[0]})")
                    antes = (max(f, antes[0]) if antes else f, e["que"])
        if est == "duelo" and len([1 for _, e in tramo if e.get("punto")]) < 2:
            fuera.append(f"{de}un duelo se cuenta con `punto` en al menos 2 escenas")
    if final and not any(e.get("accion") == final for e in escenas):
        fuera.append(f"{est} pide una escena `{final}`" + (": el veredicto" if final == "sella" else ": cómo se junta"))
    if est == "duelo" and "rival" not in (datos.get("elenco") or {}):
        fuera.append("un duelo pide `rival` en el `elenco`")
    return fuera


def revisar(proyecto: Path, formato: str | None = None) -> tuple[dict, list[str]]:
    proyecto = Path(proyecto)
    archivo = proyecto / "escenas.json"
    if not archivo.exists():
        return {}, ["falta escenas.json en la raíz del proyecto"]
    try:
        datos = con_punto(json.loads(archivo.read_text(encoding="utf-8-sig")))
    except json.JSONDecodeError as x:
        return {}, [f"escenas.json no es JSON: {x}"]
    if not isinstance(datos, dict):
        return {}, ["escenas.json es un objeto con `estructura`, `aspecto`, `elenco` y `escenas`"]
    errores = [f"falta {f}" for f in ("guion.md", "fuentes/investigacion.md") if not (proyecto / f).exists()]
    if errores:
        return {}, errores
    for f in ("guion.md", "fuentes/investigacion.md"):
        if malo := roto((proyecto / f).read_text(encoding="utf-8-sig")):
            errores.append(f"{f} tiene la codificación rota («{malo}»): reescríbelo en UTF-8")
    errores += errores_mojibake(datos, "escenas.json")
    if sobran := set(datos) - RAIZ:
        errores.append(f"clave(s) que no van: {', '.join(sorted(sobran))}")
    formato = formato or datos.get("formato", "vertical")
    if formato not in FORMATOS:
        errores.append(f'`formato` «{formato}»: va "vertical" u "horizontal"')
        formato = "vertical"
    if datos.get("idioma", "es") not in ("es", "en"):
        errores.append('`idioma` es "es" o "en": el de las palabras fijas en pantalla')
    errores += mal_escrito(datos)
    for k in ("titulo", "portada_titulo"):
        if not isinstance(datos.get(k), str) or not datos[k].strip():
            errores.append(f"falta `{k}`" + (" (de 2 a 5 palabras)" if k == "portada_titulo" else ""))
    if isinstance(datos.get("portada_titulo"), str) and len(datos["portada_titulo"].split()) > 5:
        errores.append("`portada_titulo` pasa de 5 palabras: en la cuadrícula no se lee")
    est_mal = datos.get("estructura") not in ESTRUCTURAS
    if est_mal:
        errores.append(f"`estructura` es una de {', '.join(ESTRUCTURAS)}")
    malos = variedad.aspecto_mal(datos.get("aspecto"), aspecto.CLAVES)
    errores += malos
    elenco = datos.get("elenco")
    if not isinstance(elenco, dict) or "yo" not in elenco:
        errores.append(f'falta `elenco`: {{"yo": quien cuenta ({", ".join(PERSONAS)} o "mio"), "rival": una persona o una cosa}}')
        datos["elenco"] = elenco = {"yo": PERSONAS[0]}
    if elenco["yo"] not in (*PERSONAS, "mio"):
        errores.append(f'elenco: `yo` es {", ".join(PERSONAS)} o "mio" (los recortes del usuario, en personaje/)')
    for q in elenco.values():
        if q not in (*PERSONAS, "mio", *OBJETOS):
            errores.append(f"elenco: «{q}» no está en la biblioteca")

    investigacion = (proyecto / "fuentes" / "investigacion.md").read_text(encoding="utf-8-sig")
    # Una comedia no afirma nada; si cuenta algo de verdad, sus cifras y sus citas salen de un hecho (hechos.py).
    hechos, m = leer_hechos(investigacion) if re.search(r"^##\s*H\d", investigacion, re.M) else ({}, [])
    errores += [f"fuentes/investigacion.md: {x}" for x in m]
    imagenes = leer_imagenes(investigacion)
    if "mio" in elenco.values():
        suyas = poses_del_usuario(proyecto)
        if not suyas:
            errores.append('elenco: "mio" son los recortes del usuario, y no hay ninguno en personaje/ (PNG con transparencia, uno por pose)')
        elif not {"personaje", "personaje/"} & set(imagenes):
            errores += sin_dueno("elenco", "personaje/", imagenes)

    texto = texto_guion(proyecto)
    dichas = palabras_de(texto)
    errores += errores_del_guion(texto, hechos)
    escenas = datos.get("escenas")
    if not isinstance(escenas, list) or not escenas or not all(isinstance(e, dict) for e in escenas):
        return {}, [*errores, "`escenas` es la lista de lo que pasa, cada una con su `palabra` y su `accion`"]
    ques = [f"escena {k + 1} («{e.get('palabra', '')}»)" for k, e in enumerate(escenas)]
    for q, e in zip(ques, escenas):
        antes = len(errores)
        _escena(proyecto, q, e, datos, errores)
        if e.get("foto") and len(errores) == antes:
            revisar_item(proyecto, q, {"foto": e["foto"]}, errores)
            if es_local(e["foto"]):
                errores += sin_dueno(q, e["foto"], imagenes)
    indices, m = anclar(escenas, dichas, "el guion")
    errores += m
    avisos: list[str] = []
    orden = [e.get("accion") for e in escenas]
    errores += variedad.tratamientos(orden, 5 if len(escenas) >= 7 else 3, ques)
    if not est_mal:
        errores += _estructura(datos, escenas)
        if not malos:
            avisos += _vecinos(proyecto, datos)
    primera = escenas[0]
    if primera.get("accion") not in GANCHOS:
        errores.append(f"el gancho es una escena donde algo pasa, que se entienda sin sonido: abre con {', '.join(GANCHOS)}")
    if not primera.get("letrero"):
        errores.append("el gancho lleva `letrero`: de qué va el video, en 2 a 5 palabras")
    if primera.get("marca"):
        errores.append("el gancho va antes del primer paso: quítale `marca`")
    if datos.get("monetizar") and not any(e.get("situacion") for e in escenas[1:]):
        errores.append("de 65 a 90 s son dos situaciones: pon `\"situacion\": true` en la escena que abre la segunda")
    if all(i >= 0 for i in indices):
        inicios = [0, *indices[1:], len(dichas)]
        for k, (e, a, b) in enumerate(zip(escenas, inicios, inicios[1:])):
            s = (b - a) / VOZ
            if s > TOPE or s < MINIMO:
                errores.append(f"{ques[k]}: dura {s:.1f} s (estimados) y va de {MINIMO:g} a {TOPE:g}: " + ("pon otra escena en medio" if s > TOPE else "júntala con otra"))
            if k == 0 and s > GANCHO:
                errores.append(f"el gancho dura {s:.1f} s (estimados): que no pase de {GANCHO:g}")
            if e.get("golpe") and busca(dichas[a:b], str(e["golpe"])) < 0:
                errores.append(f"{ques[k]}: su `golpe` «{e['golpe']}» no se dice mientras se ve")
        # Cada frase con su acción: si toda ella cae dentro de una escena que ya venía, mientras se dice no pasa nada nuevo.
        golpes = [a + busca(dichas[a:b], str(e["golpe"])) for e, a, b in zip(escenas, inicios, inicios[1:]) if e.get("golpe") and busca(dichas[a:b], str(e["golpe"])) >= 0]
        for frase, a, b in oraciones(texto):
            if not any(a <= i < b for i in (*inicios[:-1], *golpes)):
                errores.append(f"guion.md: «{frase[:60]}» no tiene acción propia: ancla en ella una escena o el `golpe` de la que se ve")
    return {"formato": formato, "datos": datos, "escenas": escenas, "avisos": avisos, "imagenes": imagenes, "guion": texto}, errores


def segmentos_estimados(texto: str) -> list[dict]:
    """Sin voz todavía: cada frase a `VOZ` palabras por segundo, con su respiro. Solo para mirar cuadros."""
    fuera, t = [], 0.15
    for frase, a, b in oraciones(texto):
        d = (b - a) / VOZ
        fuera.append({"start": round(t, 3), "end": round(t + d, 3), "text": frase})
        t += d + 0.16
    return fuera


def con_golpes(escenas_t: list[dict], segmentos: list[dict]) -> list[dict]:
    """A cada escena, `tg`: el segundo en que se dice su `golpe`, con las palabras repartidas en su segmento."""
    ws = [(s["start"] + (s["end"] - s["start"]) * j / len(p), w) for s in segmentos if (p := palabras_de(s.get("text", ""))) for j, w in enumerate(p)]
    for e in escenas_t:
        if e.get("golpe"):
            suyas = [(t, w) for t, w in ws if e["t0"] - 0.02 <= t < e["t1"]]
            i = busca([w for _, w in suyas], str(e["golpe"]))
            if i >= 0:
                e["tg"] = suyas[i][0]
    return escenas_t
