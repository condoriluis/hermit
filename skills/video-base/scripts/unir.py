"""
Une los clips de un video de Flow (frutinovela y los estilos con `clips: true` — el proceso común está en NOVELA.md)
en el video final. Se corre desde la raíz del proyecto (o con `--en <carpeta>`, la ruta de `Carpeta:`):

    python <base>/scripts/unir.py <nombre> --estilo <estilo> [--en <carpeta>] [--formato vertical|horizontal]
        [--duracion 30|45|1:30|2 min] [--sin-subtitulos] [--sin-recortar] [--hasta NN=s ...] [--forzar]
        [--sin-cache] [--solo-audio wav|m4a [--audio-id <id>]]

Toma `clips/esc-*.mp4` en orden y transcribe cada uno con el Whisper de Hermit. Corta el final muerto de cada clip, el
segundo o dos en que nadie habla ni se mueve, a 0,35 s de su última palabra, salvo `--sin-recortar`. `--hasta 03=7.6`
acaba el clip `esc-03` en ese segundo, en vez de su corte: para lo que pasa tras la última palabra (los golpes en la
puerta del cliffhanger). Si el proyecto tiene `recortes.json` (lo escribe el editor de la app), cada clip puede llevar
`desde` (segundos de inicio a quitar), `hasta` (fin absoluto, en vez del corte), `quita` (pedazos del medio a eliminar,
como rangos [a, b] en segundos del clip: la tijera del editor), `cortes` (puntos donde el clip se parte en bloques
propios, cada uno con su `transicion`) y `transicion` (una de TRANSICIONES,
para el borde con el siguiente clip: la unión pasa a ser una cadena xfade). Con `--duracion`,
recorta por el final hasta esa duración, sin dejar un clip de menos de 2 s; si los clips no llegan, avisa y no estira. Los lleva al
tamaño del formato (Veo da 720p) a 30 fps, limpia el fondo de cada clip (`sonido.py`), une su audio y
lo masteriza (`masterizar.mjs`, −14 LUFS y −1 dBTP). Deja lo que dicen en `revision/transcripcion.txt`, para compararlo con el guion, y salvo `--sin-subtitulos`
lo pone encima en bloques de hasta tres palabras, con la más larga en amarillo. Las escenas con `voces/esc-NN.json`
suenan con la voz TTS fija de cada personaje (`voces/personajes.json`, voz_tts.py) y sus subtítulos son
el guion mismo. Deja `out/<estilo>-<nombre>.mp4`. Si no cambió nada de lo que define ese MP4 (`clave_exportar`), lo
deja como está y acaba al momento; si cambió, la capa de subtítulos y textos (`revision/overlays.mov`) se reutiliza si no
cambió lo que la dibuja. El video se hace por tramos (`tramos`, uno por pieza: de donde acaba su fundido de entrada a
donde acaba el de salida), cada uno codificado solo y guardado en `revision/cache/` con la clave de lo que decide sus
bytes (`clave_tramo`); el audio, lo que oyó Whisper y el MP4 final se juntan sin recodificar. Un cambio rehace solo los
tramos que toca; tras un export bien hecho, la caché guarda solo lo de ese export (`Cache.limpiar`). `--sin-cache` lo
hace todo de nuevo y da el mismo MP4.

`--solo-audio wav|m4a` deja solo el audio (Spec 15.L), con el mismo grafo del MP4 y sin video, capa ni portada: la mezcla
entera, masterizada como la del MP4, en `out/<estilo>-<nombre>.<ext>`; con `--audio-id`, ese audio de `recortes.json`
solo, con su recorte, su volumen y sus fundidos tal como suenan y sin master, en `out/<estilo>-<nombre>-<id>.<ext>`.
Con `--post` el Editor edita un MP4 terminado, que ya trae sus subtítulos; `--con-subtitulos` dice que no los trae (es la
copia sin textos de un clip de «Clips») y pone los de `recortes.json`.
Si no suena nada, el MP4 lleva su pista de audio en silencio, y `--solo-audio` lo dice y no deja archivo.
"""

import functools
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from collections import deque
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path
from typing import NoReturn

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"

# Id de fuente del registro global (`shared/fuentes.ts`, el mismo que `FUENTES_TEXTO`) → familia con que
# fontconfig registra cada TTF de `assets/fonts`. `inter` no está: cada estilo de subtítulo lleva su peso.
FAMILIA_FUENTE = {
    "anton": "Anton",
    "archivo": "Archivo Black",
    "bebas": "Bebas Neue",
    "varela": "Varela Round",
    "courier": "Courier Prime",
    "figtree": "Figtree",
    "jbmono": "JetBrains Mono",
    "marcador": "Permanent Marker",
    "lilita": "Lilita One",
    "silkscreen": "Silkscreen",
    "newsreader": "Newsreader",
    "playfair": "Playfair Display",
    "arimo": "Arimo",
    "bodoni": "Bodoni Moda",
    "caveat": "Caveat",
    "archivo-var": "Archivo",
}
# El archivo de `assets/fonts` de cada familia que quema el ASS: con él se mide cada palabra (PIL) y se compensa el
# tamaño de libass (`tamano_ass`).
ARCHIVO_FUENTE = {
    "Inter ExtraBold": "Inter-ExtraBold.ttf",
    "Inter Bold": "Inter-Bold.ttf",
    "Inter Black": "Inter-Black.ttf",
    "Anton": "Anton-Regular.ttf",
    "Archivo Black": "ArchivoBlack-Regular.ttf",
    "Bebas Neue": "BebasNeue-Regular.ttf",
    "Varela Round": "VarelaRound-Regular.ttf",
    "Courier Prime": "CourierPrime-Bold.ttf",
    "Figtree": "Figtree-Bold.ttf",
    "JetBrains Mono": "JetBrainsMono-Bold.ttf",
    "Permanent Marker": "PermanentMarker-Regular.ttf",
    "Lilita One": "LilitaOne-Regular.ttf",
    "Silkscreen": "Silkscreen-Regular.ttf",
    "Newsreader": "Newsreader-Bold.ttf",
    "Playfair Display": "PlayfairDisplay-Bold.ttf",
    "Arimo": "Arimo-Bold.ttf",
    "Bodoni Moda": "BodoniModa-Bold.ttf",
    "Caveat": "Caveat-Bold.ttf",
    "Archivo": "Archivo-Bold.ttf",
}

# La tabla de medidas de los subtítulos y textos, en px de video y en `em`: copia de `MEDIDAS_SUB` de
# `shared/subtitulos.ts` (este script corre lejos de `shared/`), la misma que lleva el overlay de Remotion
# (`overlays/src/estado.mjs`). `server/subtitulos-renderers.test.ts` comprueba que las tres sigan iguales.
MEDIDAS_SUB = {
    "letraAncho": 0.075,
    "letraAlto": 0.085,
    "paso": 2.5,
    "letraMinima": 10,
    "textos": 0.9,
    "textosMinima": 15,
    "posicionY": 0.76,
    "margenX": 0.06,
    "interlineado": 1.2,
    "interlineadoTextos": 1.15,
    "subirSlide": 45,
    "animacion": "pop",
    "textosAncho": 0.86,
    "renglones": 2,
    "holguraRenglon": 0.98,
    "franjaBotones": 0.84,
    "color": "#ffffff",
    "trazoColor": "#000000",
    "estilos": {
        "nitido": {
            "fuente": "inter",
            "peso": 800,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0.08,
            "sombra": 0.6,
            "sombraDist": 0.04,
            "fondo": "",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0,
            "fondoRadio": 0,
            "activa": "color",
            "escala": 1,
            "animacion": "ninguna",
        },
        "placa": {
            "fuente": "inter",
            "peso": 800,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0,
            "sombra": 0,
            "sombraDist": 0,
            "fondo": "renglon",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0.92,
            "fondoRadio": 0.18,
            "activa": "color",
            "escala": 1,
            "animacion": "ninguna",
        },
        "susurro": {
            "fuente": "inter",
            "peso": 700,
            "mayusculas": False,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0,
            "sombra": 0.6,
            "sombraDist": 0.03,
            "fondo": "banda",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0.35,
            "fondoRadio": 0.3,
            "activa": "color",
            "escala": 1,
            "animacion": "ninguna",
        },
        "marcador": {
            "fuente": "inter",
            "peso": 900,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0.08,
            "sombra": 0.6,
            "sombraDist": 0.04,
            "fondo": "",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0,
            "fondoRadio": 0,
            "activa": "pildora",
            "escala": 1,
            "animacion": "ninguna",
        },
        "halo": {
            "fuente": "inter",
            "peso": 800,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#2dd4bf",
            "trazo": 0.04,
            "sombra": 0,
            "sombraDist": 0,
            "fondo": "",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0,
            "fondoRadio": 0,
            "activa": "halo",
            "escala": 1,
            "animacion": "ninguna",
        },
        "relieve": {
            "fuente": "lilita",
            "peso": 400,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0.1,
            "sombra": 1,
            "sombraDist": 0.06,
            "fondo": "",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0,
            "fondoRadio": 0,
            "activa": "color",
            "escala": 1,
            "animacion": "ninguna",
        },
        "bloque": {
            "fuente": "figtree",
            "peso": 700,
            "mayusculas": False,
            "espaciado": 0,
            "acento": "#2dd4bf",
            "trazo": 0,
            "sombra": 0,
            "sombraDist": 0,
            "fondo": "bloque",
            "fondoColor": "#12161b",
            "fondoOpacidad": 0.9,
            "fondoRadio": 0.3,
            "activa": "color",
            "escala": 1,
            "animacion": "ninguna",
        },
        "una-a-una": {
            "fuente": "anton",
            "peso": 400,
            "mayusculas": True,
            "espaciado": 0,
            "acento": "#fbbf24",
            "trazo": 0.06,
            "sombra": 0.6,
            "sombraDist": 0.04,
            "fondo": "",
            "fondoColor": "#0b0e11",
            "fondoOpacidad": 0,
            "fondoRadio": 0,
            "activa": "sola",
            "escala": 1.6,
            "animacion": "fade",
        },
    },
    "fondos": {
        "renglon": {"x": 0.35, "y": 0.12},
        "banda": {"x": 0.35, "y": 0.12, "difuso": 0.25},
        "bloque": {"x": 0.4, "y": 0.2},
    },
    "pildora": {"x": 0.15, "radio": 0.2, "letra": "#0b0e11"},
    "halo": {"radio": 0.25, "opacidad": 0.7},
    "plantillasTexto": {
        "titulo": {
            "peso": 800,
            "espaciado": -0.01,
            "sombraY": 5,
            "sombraDifuso": 20,
            "sombraOpacidad": 0.6,
            "rellenoX": 0,
            "rellenoY": 0,
            "radio": 0,
            "fondoColor": "#050910",
            "fondoOpacidad": 0,
            "borde": 0,
            "bordeColor": "#323c49",
        },
        "etiqueta": {
            "peso": 800,
            "espaciado": 0,
            "sombraY": 5,
            "sombraDifuso": 20,
            "sombraOpacidad": 0.6,
            "rellenoX": 22.5,
            "rellenoY": 7.5,
            "radio": 10,
            "fondoColor": "#050910",
            "fondoOpacidad": 0.78,
            "borde": 0,
            "bordeColor": "#323c49",
        },
        "pill": {
            "peso": 800,
            "espaciado": 0,
            "sombraY": 5,
            "sombraDifuso": 20,
            "sombraOpacidad": 0.6,
            "rellenoX": 30,
            "rellenoY": 12.5,
            "radio": 999,
            "fondoColor": "#050910",
            "fondoOpacidad": 0,
            "borde": 2.5,
            "bordeColor": "#323c49",
        },
        "minimal": {
            "peso": 700,
            "espaciado": 0,
            "sombraY": 2.5,
            "sombraDifuso": 10,
            "sombraOpacidad": 0.5,
            "rellenoX": 0,
            "rellenoY": 0,
            "radio": 0,
            "fondoColor": "#050910",
            "fondoOpacidad": 0,
            "borde": 0,
            "bordeColor": "#323c49",
        },
    },
    "animaciones": {
        "fade": {"dur": 0.2, "curva": "suave"},
        "pop": {"dur": 0.18, "curva": "suave", "rebote": 0.06, "desde": 0.8, "pico": 0.6},
        "slide": {"dur": 0.22, "curva": "suave", "direccion": "arriba", "recorrido": 0.5},
        "zoom": {"dur": 0.25, "curva": "suave", "escala": 1.15},
        "palabras": {"dur": 0.2, "curva": "suave", "porPalabra": 0.12, "recorrido": 0.3},
        "maquina": {"dur": 0.2, "curva": "lineal", "letras": 25, "cursor": False},
    },
    "tramosAnim": 6,
    "curvas": ["suave", "lineal", "pausada"],
    "direcciones": ["arriba", "abajo"],
    "rangosAnim": {
        "dur": [0.1, 0.6],
        "rebote": [0, 0.15],
        "recorrido": [0, 1.5],
        "escala": [1.05, 1.3],
        "porPalabra": [0.05, 0.5],
        "letras": [15, 40],
    },
    "rangos": {
        "trazo": [0, 0.15],
        "sombra": [0, 1],
        "sombraDist": [0, 0.15],
        "fondoOpacidad": [0, 1],
        "fondoRadio": [0, 0.5],
        "espaciado": [-0.02, 0.1],
    },
}


def _letra(ancho: int, alto: int, tamano, factor: float, minima: float) -> float:
    """La letra pedida (`tamano` o la de omisión del cuadro) por `factor`, en px de video y redondeada a los pasos de
    la tabla con su mínimo: como `letraSubtitulos` y `letraTextos` de `shared/subtitulos.ts`."""
    m = MEDIDAS_SUB
    pedida = float(tamano) if tamano else (round(ancho * m["letraAncho"]) if alto > ancho else round(alto * m["letraAlto"]))
    paso = m["paso"]
    # math.floor(x + 0,5): el Math.round de la previa y de Remotion (round() de Python redondea los medios al par).
    return max(minima / paso, math.floor(pedida * factor / paso + 0.5)) * paso


def letra_subtitulos(ancho: int, alto: int, tamano=None) -> float:
    return _letra(ancho, alto, tamano, 1, MEDIDAS_SUB["letraMinima"])


def letra_textos(ancho: int, alto: int, tamano=None) -> float:
    return _letra(ancho, alto, tamano, MEDIDAS_SUB["textos"], MEDIDAS_SUB["textosMinima"])


def letra_texto(ancho: int, alto: int, ov: dict, tamano_sub=None) -> float:
    """La letra de un texto: con `tamano` propio (los nuevos) no depende de los subtítulos; sin él, el 90 % de la suya,
    como se exportó siempre. Como `letraTexto` de `shared/subtitulos.ts`."""
    propio = ov.get("tamano")
    if isinstance(propio, (int, float)) and not isinstance(propio, bool) and propio > 0:
        return _letra(ancho, alto, propio, 1, MEDIDAS_SUB["textosMinima"])
    return letra_textos(ancho, alto, tamano_sub)


# --- Los 8 estilos (Spec 22.C1) -------------------------------------------------------------------------------------
# Los ids de las plantillas de antes y el estilo con que abren hoy: copia de `IDS_VIEJOS` de `shared/subtitulos.ts`
# (`server/subtitulos.test.ts` compara las dos). Un proyecto guardado conserva su id y se dibuja con el estilo nuevo.
IDS_VIEJOS = {
    "clasico": "nitido",
    "impacto": "nitido",
    "caja": "placa",
    "minimal": "susurro",
    "karaoke": "marcador",
    "neon": "halo",
    "tiktok": "bloque",
    "contorno": "relieve",
}
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def id_estilo_sub(plantilla) -> str:
    """El estilo de un id: el mismo si es de los 8, el que le toca si es de antes, y Nítido si no se conoce."""
    p = str(plantilla or "")
    return p if p in MEDIDAS_SUB["estilos"] else IDS_VIEJOS.get(p, "nitido")


def estilo_sub(est: dict | None) -> dict:
    """El estilo que se dibuja: el de `plantilla` con lo que el proyecto cambió encima, como `estiloSub` de
    `shared/subtitulos.ts` (un campo que falta o no vale queda el del estilo). Es lo que recibe Remotion."""
    est = est or {}
    ident = id_estilo_sub(est.get("plantilla"))
    base = MEDIDAS_SUB["estilos"][ident]

    def numero(k: str):
        v = est.get(k)
        return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None

    def color(k: str):
        v = est.get(k)
        return v if isinstance(v, str) and _HEX.match(v) else None

    def o(v, defecto):
        return defecto if v is None else v

    fuente = est.get("fuente") if est.get("fuente") == "inter" or est.get("fuente") in FAMILIA_FUENTE else None
    propia = bool(fuente) and fuente != base["fuente"]
    fondo_opacidad = o(numero("fondoOpacidad"), base["fondoOpacidad"])
    mayus = est.get("mayusculas")
    return {
        "id": ident,
        "fuente": fuente or base["fuente"],
        "peso": base["peso"] if not propia else (800 if fuente == "inter" else 400),
        "mayusculas": mayus if isinstance(mayus, bool) else base["mayusculas"],
        "espaciado": o(numero("espaciado"), base["espaciado"]),
        "color": o(color("color"), MEDIDAS_SUB["color"]),
        "acento": o(color("acento"), base["acento"]),
        "trazo": o(numero("trazo"), base["trazo"]),
        "trazoColor": o(color("trazoColor"), MEDIDAS_SUB["trazoColor"]),
        "sombra": o(numero("sombra"), base["sombra"]),
        "sombraDist": o(numero("sombraDist"), base["sombraDist"] or MEDIDAS_SUB["estilos"]["nitido"]["sombraDist"]),
        "fondo": base["fondo"] or ("renglon" if fondo_opacidad > 0 else ""),
        "fondoColor": o(color("fondoColor"), base["fondoColor"]),
        "fondoOpacidad": fondo_opacidad,
        "fondoRadio": o(numero("fondoRadio"), base["fondoRadio"] or MEDIDAS_SUB["estilos"]["placa"]["fondoRadio"]),
        "activa": base["activa"],
        "escala": base["escala"],
    }


def letra_estilo(ancho: int, alto: int, tamano, e: dict) -> float:
    """La letra de los subtítulos de un estilo: la de la tabla por su `escala` (Una a una), como `letraEstilo`."""
    return _letra(ancho, alto, tamano, e["escala"], MEDIDAS_SUB["letraMinima"])


# --- Las animaciones (Spec 22.C2) ----------------------------------------------------------------------------------
# La misma cuenta que `overlays/src/estado.mjs` (la de la previa y Remotion), paso a paso: cada curva en
# `tramosAnim` tramos rectos con los tiempos en centésimas. El ASS anima en línea recta entre esos puntos (`\t`,
# `\move` y la opacidad de cada capa), con un evento por tramo. `server/subtitulos.test.ts` compara las dos cuentas.


def _c2(x: float) -> float:
    """Centésimas de segundo con el Math.round de JS: la medida de los tiempos de un evento del ASS."""
    return math.floor(x * 100 + 0.5) / 100


def curva_anim(curva: str, u: float) -> float:
    """El avance con curva (0-1) a un avance de tiempo `u`, como `curvaAnim`."""
    x = 0.0 if u <= 0 else 1.0 if u >= 1 else u
    if curva == "lineal":
        return x
    if curva == "pausada":
        if x < 0.5:
            return 4 * x * x * x
        y = 2 - 2 * x
        return 1 - (y * y * y) / 2
    y = 1 - x
    return 1 - y * y * y


def _es_numero(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def anim_resuelta(ident, anim=None, texto: bool = False) -> dict | None:
    """La animación `ident` con lo que el proyecto cambió dentro de sus rangos, o None si no anima; un texto de antes
    de 22.C2 (`fade`, `pop` o `slide` sin `anim`) va como entonces (`legado`). Como `animResuelta`."""
    if not isinstance(ident, str) or ident not in MEDIDAS_SUB["animaciones"]:
        return None
    if texto and anim is None and ident in ("fade", "pop", "slide"):
        return {"id": ident, "legado": True}
    pedido = anim if isinstance(anim, dict) else {}
    a = {"id": ident}
    for k, v in MEDIDAS_SUB["animaciones"][ident].items():
        x = pedido.get(k)
        rango = MEDIDAS_SUB["rangosAnim"].get(k)
        if rango:
            a[k] = min(rango[1], max(rango[0], x)) if _es_numero(x) else v
        elif k == "curva":
            a[k] = x if isinstance(x, str) and x in MEDIDAS_SUB["curvas"] else v
        elif k == "direccion":
            a[k] = x if isinstance(x, str) and x in MEDIDAS_SUB["direcciones"] else v
        elif k == "cursor":
            a[k] = x if isinstance(x, bool) else v
        else:
            a[k] = v
    return a


def anim_sub(est: dict | None, e: dict) -> dict | None:
    """La animación de los subtítulos: la que elige el proyecto, o la de su estilo (Una a una, Pop)."""
    est = est or {}
    ident = est.get("animacion") if est.get("animacion") is not None else MEDIDAS_SUB["estilos"][e["id"]]["animacion"]
    return anim_resuelta(ident, est.get("anim"))


def _pose_bloque(a: dict, u: float) -> list[float]:
    """[opacidad, escala, lo que baja en `em`] del bloque a un avance de tiempo `u`, como `poseBloque`."""
    if a["id"] == "pop":
        if u < a["pico"]:
            s = a["desde"] + (1 + a["rebote"] - a["desde"]) * curva_anim(a["curva"], u / a["pico"])
        else:
            s = 1 + a["rebote"] - a["rebote"] * curva_anim(a["curva"], (u - a["pico"]) / (1 - a["pico"]))
        return [curva_anim(a["curva"], min(1, 3 * u)), s, 0.0]
    p = curva_anim(a["curva"], u)
    if a["id"] == "slide":
        return [p, 1.0, (1 - p) * a["recorrido"] * (-1 if a["direccion"] == "abajo" else 1)]
    if a["id"] == "zoom":
        return [p, a["escala"] + (1 - a["escala"]) * p, 0.0]
    return [p, 1.0, 0.0]


def puntos_anim(a: dict, d: float) -> list[float]:
    """Los tiempos de los puntos de un tramo de `d` s, como `puntosAnim`: partes iguales, y el pico de Pop."""
    n = MEDIDAS_SUB["tramosAnim"]
    ts = {_c2((k * d) / n) for k in range(n + 1)}
    if a["id"] == "pop":
        ts.add(_c2(a["pico"] * d))
    return sorted(ts)


def _muestras(a: dict, d: float, pose) -> list[tuple[float, list[float]]]:
    return [(t, pose(t / d if d > 0 else 1)) for t in puntos_anim(a, d)]


def _en_muestras(ms, t: float) -> list[float]:
    if t <= ms[0][0]:
        return ms[0][1]
    for k in range(len(ms) - 1):
        t0, p0 = ms[k]
        t1, p1 = ms[k + 1]
        if t <= t1:
            f = (t - t0) / (t1 - t0) if t1 > t0 else 1
            return [v + (p1[i] - v) * f for i, v in enumerate(p0)]
    return ms[-1][1]


def dur_anim(a: dict, u: dict) -> float:
    """Lo que dura la entrada y la salida de una unidad, como `durAnim`."""
    return _c2(min(a["dur"], (u["fin"] - u["ini"]) / (2 if u["entrada"] and u["salida"] else 1)))


def letra_en(a: dict, t0: float, j: int) -> float:
    """Cuándo se ve la letra `j` de una tanda que empieza en `t0` (Máquina de escribir)."""
    return _c2(t0 + j / a["letras"])


def estado_anim(a: dict, u: dict, t: float) -> dict:
    """El punto de la animación `a` a `t` s en la unidad `u`, como `estadoAnim` (sin redondear)."""
    por_palabra = a["id"] in ("palabras", "maquina")
    d = dur_anim(a, u)
    bloque = _muestras(a, d, (lambda u: [curva_anim(a["curva"], u), 1.0, 0.0]) if por_palabra else (lambda u: _pose_bloque(a, u)))
    pose = [1.0, 1.0, 0.0]
    if u["entrada"] and not por_palabra and t - u["ini"] < d:
        pose = _en_muestras(bloque, t - u["ini"])
    elif u["salida"] and u["fin"] - t < d:
        pose = _en_muestras(bloque, u["fin"] - t)
    out = {"op": pose[0], "s": pose[1], "dy": pose[2]}
    if a["id"] == "palabras":
        dw = _c2(a["porPalabra"])
        ms = _muestras(a, dw, lambda u: [curva_anim(a["curva"], u), 1.0, (1 - curva_anim(a["curva"], u)) * a["recorrido"]])
        pal = []
        for tanda in u["tandas"]:
            lo = t - tanda["t0"]
            p = ms[0][1] if lo < 0 else _en_muestras(ms, lo) if lo < dw else [1.0, 1.0, 0.0]
            pal.append([p[0], p[2]])
        out["pal"] = pal
    if a["id"] == "maquina":
        cursor = None
        letras = []
        for k, tanda in enumerate(u["tandas"]):
            n = tanda["n"]
            if k + 1 < len(u["tandas"]) and t >= u["tandas"][k + 1]["t0"]:
                letras.append(n)
                continue
            vistas = 0
            while vistas < n and t >= letra_en(a, tanda["t0"], vistas):
                vistas += 1
            if t >= tanda["t0"] and vistas < n:
                cursor = [k, vistas]
            letras.append(vistas)
        out["letras"] = letras
        if a["cursor"] and cursor:
            out["cursor"] = cursor
    return out


def cortes_anim(a: dict, u: dict) -> list[float]:
    """Los tiempos dentro de la unidad donde la animación cambia de tramo: entre dos, todo va en línea recta."""
    d = dur_anim(a, u)
    ts = set()
    pasos = puntos_anim(a, d)
    if u["entrada"] and a["id"] not in ("palabras", "maquina"):
        ts |= {_c2(u["ini"] + x) for x in pasos}
    if u["salida"]:
        ts |= {_c2(u["fin"] - x) for x in pasos}
    if a["id"] == "palabras":
        dw = _c2(a["porPalabra"])
        for tanda in u["tandas"]:
            ts |= {_c2(tanda["t0"] + x) for x in puntos_anim(a, dw)}
    if a["id"] == "maquina":
        for tanda in u["tandas"]:
            ts.add(tanda["t0"])
            ts |= {letra_en(a, tanda["t0"], j) for j in range(tanda["n"])}
    return sorted(x for x in ts if u["ini"] < x < u["fin"])


def piezas_texto(texto: str, a: dict | None) -> dict:
    """Las palabras de un texto encima del video con lo que va antes, su tanda (`w`) y las letras que van antes en ella
    (`o`), y lo que queda al final, como `piezasTexto`: en Máquina de escribir la frase entera es una tanda."""
    out = []
    antes = ""
    o = 0
    for t in re.split(r"(\s+)", str(texto or "")):
        if not t:
            continue
        if re.fullmatch(r"\s+", t):
            antes += t
            continue
        maquina = a is not None and a["id"] == "maquina"
        out.append({"t": t, "antes": antes, "w": 0 if maquina else len(out), "o": o if maquina else 0})
        o += len(t)
        antes = ""
    return {"piezas": out, "fin": antes}


def unidad_texto(ov: dict, a: dict, piezas: list[dict]) -> dict:
    """La unidad de un texto, como `unidadTexto`."""
    ini = _c2(float(ov.get("desde", 0) or 0))
    fin = _c2(float(ov.get("hasta", 0) or 0))
    if a["id"] == "maquina":
        tandas = [{"t0": ini, "n": sum(len(p["t"]) for p in piezas)}]
    else:
        paso = _c2(a["porPalabra"]) if a["id"] == "palabras" else 0
        tandas = [{"t0": _c2(ini + k * paso), "n": len(p["t"])} for k, p in enumerate(piezas)]
    return {"ini": ini, "fin": fin, "entrada": True, "salida": True, "tandas": tandas}


def unidad_sub(sb: dict, piezas: list[dict]) -> dict:
    """La unidad de un subtítulo (no `sola`), como `unidadSub`: una tanda por palabra, con su tiempo o repartido por
    sus letras. `piezas` lleva de cada pieza su palabra (`w`) y su texto."""
    pal = sb.get("palabras") or []
    ini = _c2(float(sb.get("inicio", 0) or 0))
    fin = _c2(float(sb.get("fin", 0) or 0))
    n: list[int] = []
    for p in piezas:
        while len(n) <= p["w"]:
            n.append(0)
        n[p["w"]] += len(p["t"])
    total = sum(n) or 1
    antes = 0
    tandas = []
    for w, letras in enumerate(n):
        if pal:
            s = pal[w].get("s", ini) if w < len(pal) else ini
            t0 = _c2(min(fin, max(ini, float(s if s is not None else ini))))
        else:
            t0 = _c2(ini + ((fin - ini) * antes) / total)
        antes += letras
        tandas.append({"t0": t0, "n": letras})
    return {"ini": ini, "fin": fin, "entrada": True, "salida": True, "tandas": tandas}


# --- Páginas y renglones (Spec 22.B2, T7) ---------------------------------------------------------------------------
# La misma cuenta que `paginarSubtitulos` de `shared/subtitulos.ts`, paso a paso y en el mismo orden, con la misma tabla
# de avances de cada fuente (`assets/fonts/anchos.json`, de `anchos_fuentes.py`): los anchos salen iguales hasta el
# último bit, y la previa, Remotion y el ASS dibujan las mismas páginas con los mismos renglones. Ningún renglón pasa
# del ancho de la caja: una palabra más ancha que el renglón se parte. `server/subtitulos.test.ts` compara las dos.

@functools.cache
def _tabla_anchos() -> dict:
    t = json.loads((SKILL / "assets" / "fonts" / "anchos.json").read_text(encoding="utf-8"))
    t["indice"] = {c: i for i, c in enumerate(t["caracteres"])}
    return t


def en_caja(texto: str, e: dict) -> str:
    return texto.upper() if e["mayusculas"] else texto


def fuente_de_anchos(e: dict) -> str:
    """La clave de la tabla de anchos: la fuente, o Inter por la cara estática de su peso (como `fuenteDeAnchos`)."""
    if e["fuente"] != "inter" and e["fuente"] in _tabla_anchos()["fuentes"]:
        return e["fuente"]
    return "inter-700" if e["peso"] <= 700 else ("inter-900" if e["peso"] >= 900 else "inter-800")


@functools.cache
def _tabla_ajustes() -> dict:
    return json.loads((SKILL / "assets" / "fonts" / "ajustes.json").read_text(encoding="utf-8"))["fuentes"]


@functools.cache
def _ajustes(fuente: str) -> dict[str, float]:
    """El ajuste de cada par de letras de `fuente` que lo tiene (`"AV"` → `em`), de `assets/fonts/ajustes.json`."""
    return {a + b: v for a, derechas, v in _tabla_ajustes().get(fuente, []) for b in derechas}


def ancho_em(texto: str, espaciado: float, fuente: str, ajuste: bool = False) -> float:
    """El ancho de `texto` en `em` con los avances de `fuente`, más el espaciado de letras, como `anchoEm`. Con `ajuste`,
    también el ajuste entre pares de letras (kerning), el que suman el navegador y libass: lo que mide el ASS sin Pillow
    (las páginas, como la previa, miden solo con los avances)."""
    t = _tabla_anchos()
    f = t["fuentes"][fuente]
    w = 0.0
    for c in texto:
        i = t["indice"].get(c)
        a = None if i is None else f["anchos"][i]
        w += a if a is not None else f["otro"]
        w += espaciado
    if ajuste:
        pares = _ajustes(fuente)
        w += sum(pares.get(a + b, 0.0) for a, b in zip(texto, texto[1:]))
    return w


@functools.cache
def _alto_win(fuente: str) -> float:
    """El alto `usWinAscent + usWinDescent` en `em` de la fuente `fuente` de la tabla de anchos (el de su TTF)."""
    ttf = SKILL / "assets" / "fonts" / _tabla_anchos()["fuentes"][fuente]["archivo"]
    if not ttf.exists():
        return 1.0
    _, _, win_sube, win_baja = _bases(ttf)
    return win_sube + win_baja


def ancho_libass_em(texto: str, espaciado: float, fuente: str, ajuste: bool = False) -> float:
    """Lo que mide `texto` en `em` dibujado por libass, como `ancho_em`. libass toma el avance de cada letra de FreeType
    con la fuente a 256 px de alto (`usWinAscent + usWinDescent`), en px enteros, y lo escala a la letra; el navegador
    usa el avance exacto. En Anton el renglón del ASS salía ~0,5 % más ancho; en Inter, casi igual. Aquí cada avance se
    redondea al px a ese tamaño: con «N N» a 300 px da lo que mide libass a 0,05 px en Anton, Lilita One, Bebas Neue,
    Archivo Black e Inter (FFmpeg 6.1, libass 0.17). Una letra con instrucciones de hinting propias puede quedar a una
    unidad de esas (en «capítulo», a 120 px, 0,7 px de los 1,7 que suma libass)."""
    t = _tabla_anchos()
    f = t["fuentes"][fuente]
    alto = _alto_win(fuente)
    w = 0.0
    for c in texto:
        i = t["indice"].get(c)
        a = None if i is None else f["anchos"][i]
        w += math.floor((a if a is not None else f["otro"]) * 256 / alto + 0.5) * alto / 256
        w += espaciado
    if ajuste:
        pares = _ajustes(fuente)
        w += sum(pares.get(a + b, 0.0) for a, b in zip(texto, texto[1:]))
    return w


def medidor(fuente: str, archivo: str, letra: float, espaciado: float):
    """Lo que mide en px un texto de la fuente `fuente` (su clave de la tabla de anchos y su TTF de `assets/fonts`) a
    `letra` px, con `espaciado` px tras cada letra: con Pillow, el mismo TTF que quema libass; sin él (no siempre está),
    la tabla de anchos con el ajuste entre pares de letras. Con espaciado, libass no ajusta los pares, y el navegador
    tampoco (`font-kerning: none`)."""
    try:
        from PIL import ImageFont

        ttf = SKILL / "assets" / "fonts" / archivo
        if ttf.exists():
            fm = ImageFont.truetype(str(ttf), letra)
            rasgos = ["-kern"] if espaciado else None
            return lambda t: fm.getlength(t, features=rasgos) + espaciado * len(t)
    except Exception:
        pass
    return lambda t: ancho_em(t, 0, fuente, ajuste=not espaciado) * letra + espaciado * len(t)


def _ancho_renglon(anchos: list[float], seps: list[float], desde: int, hasta: int) -> float:
    w = 0.0
    for i in range(desde, hasta):
        w = w + seps[i] + anchos[i] if i > desde else anchos[i]
    return w


def renglones_voraces(anchos: list[float], seps: list[float], util: float) -> list[int]:
    out: list[int] = []
    n = 0
    w = 0.0
    for i, a in enumerate(anchos):
        if n > 0 and w + seps[i] + a > util:
            out.append(n)
            n, w = 1, a
        else:
            w = w + seps[i] + a if n > 0 else a
            n += 1
    if n > 0:
        out.append(n)
    return out


def renglones_parejos(anchos: list[float], seps: list[float], k: int) -> list[int]:
    n = len(anchos)
    if k <= 1 or n <= 1:
        return [n] if n else []
    mejor = {"w": math.inf, "cortes": [n]}

    def probar(desde: int, quedan: int, cortes: list[int], max_w: float) -> None:
        if max_w >= mejor["w"]:
            return
        if quedan == 1:
            w = max(max_w, _ancho_renglon(anchos, seps, desde, n))
            if w < mejor["w"]:
                mejor["w"] = w
                mejor["cortes"] = [*cortes, n - desde]
            return
        for hasta in range(desde + 1, n - (quedan - 1) + 1):
            probar(hasta, quedan - 1, [*cortes, hasta - desde], max(max_w, _ancho_renglon(anchos, seps, desde, hasta)))

    probar(0, min(k, n), [], 0.0)
    return mejor["cortes"]


def paginas(anchos: list[float], seps: list[float], util: float, maximo: int) -> list[tuple[int, int]]:
    n = len(anchos)
    if not n:
        return []
    total = len(renglones_voraces(anchos, seps, util))
    if total <= maximo:
        return [(0, n)]
    objetivo = math.ceil(total / maximo)
    out: list[tuple[int, int]] = []
    desde = 0
    while desde < n:
        quedan = max(1, objetivo - len(out))
        if quedan == 1 and len(renglones_voraces(anchos[desde:], seps[desde:], util)) <= maximo:
            out.append((desde, n))
            break
        meta = _ancho_renglon(anchos, seps, desde, n) / quedan
        hasta = desde + 1
        w = anchos[desde]
        while hasta < n:
            mas = seps[hasta] + anchos[hasta]
            if w + mas / 2 > meta:
                break
            if len(renglones_voraces(anchos[desde:hasta + 1], seps[desde:hasta + 1], util)) > maximo:
                break
            w += mas
            hasta += 1
        out.append((desde, hasta))
        desde = hasta
    return out


def _fichas_de(palabras: list[str], medir, util: float) -> tuple[list[dict], list[float]]:
    """Cada palabra entera, o en trozos de letras si es más ancha que el renglón (`pegada` al trozo anterior)."""
    fichas: list[dict] = []
    anchos: list[float] = []
    for i, palabra in enumerate(palabras):
        w = medir(palabra)
        if w <= util:
            fichas.append({"t": palabra, "i": i, "pegada": False})
            anchos.append(w)
            continue
        trozo = ""
        for c in palabra:
            if trozo and medir(trozo + c) > util:
                fichas.append({"t": trozo, "i": i, "pegada": bool(fichas) and fichas[-1]["i"] == i})
                anchos.append(medir(trozo))
                trozo = ""
            trozo += c
        fichas.append({"t": trozo, "i": i, "pegada": bool(fichas) and fichas[-1]["i"] == i})
        anchos.append(medir(trozo))
    return fichas, anchos


def _medidas(ancho: int, alto: int, est: dict):
    e = estilo_sub(est)
    letra = letra_estilo(ancho, alto, est.get("tamano"), e)
    # El margen del fondo a los dos lados de cada renglón, y el de la píldora a los dos lados de cada palabra.
    fondo = 2 * MEDIDAS_SUB["fondos"][e["fondo"]]["x"] if e["fondo"] else 0
    palabra = 2 * MEDIDAS_SUB["pildora"]["x"] if e["activa"] == "pildora" else 0
    caja = ancho * (1 - 2 * MEDIDAS_SUB["margenX"]) * MEDIDAS_SUB["holguraRenglon"]
    util = caja / letra - fondo
    fuente = fuente_de_anchos(e)
    return util, ancho_em(" ", e["espaciado"], fuente), lambda t: ancho_em(en_caja(t, e), e["espaciado"], fuente) + palabra


def paginar_subtitulos(subs: list[dict] | None, ancho: int, alto: int, sub_estilo: dict | None) -> list[dict] | None:
    """Los subtítulos partidos en páginas de `renglones` renglones como mucho, cada una con sus `fichas` (las palabras,
    o sus trozos) y `lineas` (cuántas fichas lleva cada renglón). Sin `renglones` (los proyectos de antes) vuelven tal
    cual."""
    est = sub_estilo or {}
    maximo = est.get("renglones")
    if not subs or not isinstance(maximo, int) or isinstance(maximo, bool) or maximo < 1:
        return subs
    util, espacio, medir = _medidas(ancho, alto, est)
    out: list[dict] = []
    for sub in subs:
        pals = sub.get("palabras") or []
        con_palabras = bool(pals)
        palabras = [str(p.get("t") or "") for p in pals] if con_palabras else [p for p in re.split(r"\s+", str(sub.get("texto") or "")) if p]
        if not palabras:
            out.append(sub)
            continue
        fichas, anchos = _fichas_de(palabras, medir, util)
        seps = [0.0 if f["pegada"] else espacio for f in fichas]
        pags = paginas(anchos, seps, util, maximo)
        letras = [len(f["t"]) for f in fichas]
        total_letras = sum(letras) or 1
        ini_sub = float(sub.get("inicio", 0) or 0)
        fin_sub = float(sub.get("fin", 0) or 0)

        def inicio_de(k: int) -> float:
            if con_palabras:
                w = pals[fichas[k]["i"]]
                s0 = float(w.get("s", 0) or 0)
                antes = sum(letras[j] for j in range(k) if fichas[j]["i"] == fichas[k]["i"])
                if not antes:
                    return s0
                total = sum(letras[j] for j in range(len(fichas)) if fichas[j]["i"] == fichas[k]["i"])
                return s0 + ((float(w.get("e", 0) or 0) - s0) * antes) / total
            return ini_sub + ((fin_sub - ini_sub) * sum(letras[:k])) / total_letras

        for k, (desde, hasta) in enumerate(pags):
            ini = ini_sub if k == 0 else min(fin_sub, max(ini_sub, inicio_de(desde)))
            fin = fin_sub if k == len(pags) - 1 else min(fin_sub, max(ini_sub, inicio_de(hasta)))
            trozo = fichas[desde:hasta]
            primera = trozo[0]["i"]
            ws, ss = anchos[desde:hasta], seps[desde:hasta]
            pag = {**sub, "id": sub.get("id") if k == 0 else f"{sub.get('id')}-{k + 1}", "inicio": ini, "fin": fin,
                   "texto": "".join((" " if j > 0 and not f["pegada"] else "") + f["t"] for j, f in enumerate(trozo))}
            if con_palabras:
                pag["palabras"] = pals[primera:trozo[-1]["i"] + 1]
            pag["fichas"] = [{"t": f["t"], **({"p": f["i"] - primera} if con_palabras else {}),
                              **({"pegada": True} if f["pegada"] and j > 0 else {})} for j, f in enumerate(trozo)]
            pag["lineas"] = renglones_parejos(ws, ss, len(renglones_voraces(ws, ss, util)))
            out.append(pag)
    return out


@functools.cache
def _em_libass(ttf: Path) -> float:
    """Cuánto de su `Fontsize` le da libass al em de la fuente. libass (como el renderer de subtítulos de Windows) toma
    el tamaño como el alto de `usWinAscent + usWinDescent` de la tabla OS/2, no como el em del CSS: Inter sale al
    82,6 %, Anton al 66 % (T1 de la auditoría 22.A). Se lee del mismo archivo que se quema; sin OS/2, el alto de hhea."""
    import struct

    datos = ttf.read_bytes()
    tablas = {}
    for k in range(struct.unpack(">H", datos[4:6])[0]):
        tag, _, desde, _ = struct.unpack(">4sIII", datos[12 + 16 * k : 28 + 16 * k])
        tablas[tag] = desde
    em = struct.unpack(">H", datos[tablas[b"head"] + 18 : tablas[b"head"] + 20])[0]
    if b"OS/2" in tablas:
        sube, baja = struct.unpack(">HH", datos[tablas[b"OS/2"] + 74 : tablas[b"OS/2"] + 78])
        if sube + baja:
            return em / (sube + baja)
    sube, baja = struct.unpack(">hh", datos[tablas[b"hhea"] + 4 : tablas[b"hhea"] + 8])
    return em / (sube - baja)


@functools.cache
def _nombre_completo(ttf: Path) -> str | None:
    """El nombre completo de la fuente (`name` 4), el que libass busca primero. Por familia, libass pide peso 400 y,
    si la cara dice otra cosa (Figtree-Bold se llama «Figtree Light»), tomaba otra fuente del sistema."""
    import struct

    datos = ttf.read_bytes()
    tablas = {}
    for k in range(struct.unpack(">H", datos[4:6])[0]):
        tag, _, desde, _ = struct.unpack(">4sIII", datos[12 + 16 * k : 28 + 16 * k])
        tablas[tag] = desde
    if b"name" not in tablas:
        return None
    t = tablas[b"name"]
    cuantos, base = struct.unpack(">HH", datos[t + 2 : t + 6])
    for k in range(cuantos):
        plataforma, _, _, nombre, largo, desde = struct.unpack(">HHHHHH", datos[t + 6 + 12 * k : t + 18 + 12 * k])
        if nombre == 4 and plataforma in (0, 3):
            return datos[t + base + desde : t + base + desde + largo].decode("utf-16-be")
    return None


def nombre_ass(familia: str) -> str:
    """Con qué nombre pide el ASS la cara de `familia` que trae `assets/fonts`."""
    ttf = SKILL / "assets" / "fonts" / ARCHIVO_FUENTE.get(familia, "Inter-ExtraBold.ttf")
    return (_nombre_completo(ttf) if ttf.exists() else None) or familia


@functools.cache
def _metricas_linea(ttf: Path) -> tuple[float, float]:
    """El alto del renglón de texto que pinta el navegador (su `content area`, donde cae el fondo de un `span`) y cuánto
    más abajo que él pone libass la línea de base de un renglón centrado (`\\an5`), los dos en `em`. libass centra el
    alto de `usWinAscent + usWinDescent`; el navegador, el de la fuente (`sTypo*` si la fuente lo pide con
    USE_TYPO_METRICS, si no `hhea`), así que en Anton la letra del ASS caía 0,11 em más abajo. En Inter dan lo mismo."""
    import struct

    datos = ttf.read_bytes()
    tablas = {}
    for k in range(struct.unpack(">H", datos[4:6])[0]):
        tag, _, desde, _ = struct.unpack(">4sIII", datos[12 + 16 * k : 28 + 16 * k])
        tablas[tag] = desde
    em = struct.unpack(">H", datos[tablas[b"head"] + 18 : tablas[b"head"] + 20])[0]
    sube, baja = struct.unpack(">hh", datos[tablas[b"hhea"] + 4 : tablas[b"hhea"] + 8])
    if b"OS/2" not in tablas:
        return (sube - baja) / em, 0.0
    os2 = tablas[b"OS/2"]
    if struct.unpack(">H", datos[os2 + 62 : os2 + 64])[0] & 128:
        sube, baja = struct.unpack(">hh", datos[os2 + 68 : os2 + 72])
    win_sube, win_baja = struct.unpack(">HH", datos[os2 + 74 : os2 + 78])
    return (sube - baja) / em, ((win_sube - win_baja) - (sube + baja)) / 2 / em


def metricas_ass(familia: str, letra: float) -> tuple[float, float]:
    """En px, para `familia` a `letra`: el alto del fondo de un renglón en el CSS y lo que hay que subir el renglón en
    el ASS para que caiga donde lo pone el CSS."""
    ttf = SKILL / "assets" / "fonts" / ARCHIVO_FUENTE.get(familia, "Inter-ExtraBold.ttf")
    if not ttf.exists():
        return 1.2 * letra, 0.0
    alto, bajada = _metricas_linea(ttf)
    return alto * letra, bajada * letra


@functools.cache
def _bases(ttf: Path) -> tuple[float, float, float, float]:
    """En `em`, el ascendente y el descendente del CSS (`sTypo*` con USE_TYPO_METRICS, si no `hhea`) y los de
    `usWin*`, los que centra libass; sin OS/2, los de `hhea` los dos."""
    import struct

    datos = ttf.read_bytes()
    tablas = {}
    for k in range(struct.unpack(">H", datos[4:6])[0]):
        tag, _, desde, _ = struct.unpack(">4sIII", datos[12 + 16 * k : 28 + 16 * k])
        tablas[tag] = desde
    em = struct.unpack(">H", datos[tablas[b"head"] + 18 : tablas[b"head"] + 20])[0]
    sube, baja = struct.unpack(">hh", datos[tablas[b"hhea"] + 4 : tablas[b"hhea"] + 8])
    if b"OS/2" not in tablas:
        return sube / em, -baja / em, sube / em, -baja / em
    os2 = tablas[b"OS/2"]
    if struct.unpack(">H", datos[os2 + 62 : os2 + 64])[0] & 128:
        sube, baja = struct.unpack(">hh", datos[os2 + 68 : os2 + 72])
    win_sube, win_baja = struct.unpack(">HH", datos[os2 + 74 : os2 + 78])
    return sube / em, -baja / em, win_sube / em, win_baja / em


def bases_texto(familia: str, letra: float) -> tuple[float, float]:
    """En px, a `letra`: cuánto baja la línea de base del centro de su renglón en el navegador y en libass (`\\an5`).
    El navegador redondea el ascendente y el descendente a px enteros, y sube el descendente si el redondeo lo
    recortaba (Chrome en Linux, con posición subpíxel); libass centra `usWinAscent + usWinDescent` sin redondear."""
    ttf = SKILL / "assets" / "fonts" / ARCHIVO_FUENTE.get(familia, "Inter-ExtraBold.ttf")
    if not ttf.exists():
        return 0.0, 0.0
    sube, baja, win_sube, win_baja = _bases(ttf)
    a, d = math.floor(sube * letra + 0.5), math.floor(baja * letra + 0.5)
    if d < baja * letra:
        d += 1
    return (a - d) / 2, (win_sube - win_baja) / 2 * letra


# libass difumina `\\blur b` con una gaussiana de desviación 0,84·b (medido con FFmpeg 6.1 y libass 0.17); el CSS
# da la desviación en `blur()` y el doble en el radio de un `text-shadow`.
BLUR_LIBASS = 0.84


def tamano_ass(familia: str, letra: float) -> float:
    """El `Fontsize` (o `\\fs`) con que libass dibuja `familia` a `letra` px de em, la letra del CSS."""
    ttf = SKILL / "assets" / "fonts" / ARCHIVO_FUENTE.get(familia, "Inter-ExtraBold.ttf")
    return round(letra / _em_libass(ttf), 2) if ttf.exists() else round(letra, 2)


sys.path.append(str(BASE))  # al final: esto lo importan los estilos
from arbol_procesos import Arbol  # noqa: E402
from disco import guardar_json  # noqa: E402
from sonido import LIMPIAR  # noqa: E402  la limpieza del audio de los clips de Veo

# `--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit: el proyecto no depende del directorio donde se
# corra; sin ella, el directorio actual.
_en = sys.argv[sys.argv.index("--en") + 1] if "--en" in sys.argv[:-1] else ""
PROYECTO = Path(_en).resolve() if _en else Path.cwd()
# La carpeta de las skills no es un proyecto: los clips y el video no los vería nadie.
if PROYECTO == SKILL.parent or SKILL.parent in PROYECTO.parents:
    sys.exit(f"{PROYECTO} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
FORMATOS = {"vertical": (1080, 1920), "horizontal": (1920, 1080), "cuadrado": (1080, 1080)}
FPS = 30
# Lo que queda del clip tras su última palabra, y lo menos que dura un clip cortado.
MARGEN = 0.35
MINIMO = 2.0
# Lo menos que queda de un tramo del clip tras los cortes de la tijera (los pedacitos más chicos se pierden).
MIN_PEDAZO = 0.2
# Transiciones de `recortes.json` (las de xfade de ffmpeg) y su duración; un borde sin transición elegida pasa con
# un fundido de 20 ms — indistinguible de un corte, pero deja usar xfade en toda la cadena.
TRANSICIONES_XFADE = {"fade", "fadeblack", "fadewhite", "dissolve", "slideleft", "slideright", "slideup", "slidedown", "circleopen", "circleclose", "pixelize", "radial"}
# Las de la Spec 22.D, que xfade no tiene: cada unión con una de ellas se arma aparte, solo en sus cuadros
# (`ventana_transicion`). Sus ajustes (`transicionParams`) y lo que vale cada uno sin ellos: `dir`, hacia dónde se va lo
# que sale (en Giro, el sentido: «derecha» es el de las agujas del reloj); `curva`, una de `CURVAS_ANIM`; `fuerza`, de 0
# a 1. Son `PARAMS_TRANSICION` de shared/recortes.ts; `server/unir-montaje.test.ts` compara los dos.
PARAMS_TRANSICION: dict[str, dict] = {
    "empuje": {"dirs": ["izquierda", "derecha", "arriba", "abajo"], "dir": "izquierda", "curva": "suave"},
    "zoom": {"curva": "suave", "fuerza": 0.5},
    "desenfoque": {"curva": "suave", "fuerza": 0.5},
    "giro": {"dirs": ["derecha", "izquierda"], "dir": "derecha", "curva": "suave", "fuerza": 0.5},
    "latigazo": {"dirs": ["izquierda", "derecha", "arriba", "abajo"], "dir": "izquierda", "curva": "pausada", "fuerza": 0.5},
}
TRANSICIONES = TRANSICIONES_XFADE | set(PARAMS_TRANSICION)
TRANSICION_DUR = 0.4
# Lo que dura cada transición del menú al elegirla (decisión 5 de la Spec 22.D; `DURACION_POR_TRANSICION` de
# shared/recortes.ts). Sin `transicionDur`, solo las 5 nuevas toman la suya; las de antes, TRANSICION_DUR.
DURACION_POR_TRANSICION = {"fadewhite": 0.3, "fade": 0.4, "fadeblack": 0.6, "empuje": 0.35, "zoom": 0.4,
                           "desenfoque": 0.5, "giro": 0.5, "latigazo": 0.25}
CURVAS = ("suave", "lineal", "pausada")
CORTE_SUTIL = 0.02
# Un audio que sigue más allá del final del video se apaga en este rato, y acaba con él (decisión 9 de la Spec 15):
# `amix duration=first` lo cortaría de golpe. Es `FUNDIDO_AL_FINAL` de shared/recortes.ts, la regla de la vista previa.
FUNDIDO_AL_FINAL = 1.5
# Los formatos del export de solo el audio (Spec 15.L).
FORMATOS_AUDIO = ("wav", "m4a")
# La tasa, el tope y el búfer de video de cada preset de exportación («auto» va por calidad, CRF 18).
TASAS = {"alta": ("12M", "15M", "24M"), "media": ("6M", "8M", "12M"), "ligera": ("3M", "4M", "6M")}
RECORTES = PROYECTO / "recortes.json"
# Las imágenes que pueden ir en la pista principal como fuentes declaradas (Spec 15.H; `EXT_IMAGEN` de
# shared/recortes.ts): no tienen fin ni sonido, y duran lo que diga su `hasta`. Ninguna fuente declarada se llama como
# una escena (`esc-NN`): las voces TTS van por el nombre del archivo.
IMAGENES = {".png", ".jpg", ".jpeg", ".webp"}
ID_ESCENA = re.compile(r"^esc-\d+$", re.IGNORECASE)
# Lo que se codifica por software a propósito en el camino de «Exportar MP4», con su razón (Spec 21.E). Todo lo demás que
# sale en video va con `encoder_video`/`encoder_para` de hermit.py: el encoder de hardware si ganó la medida y abre, y si
# no, libx264/libx265. La lista entera, con cada codificación, está en docs/agents/rendimiento.md («Spec 21.E»), y
# `server/unir-cache.test.ts` falla si un script del export codifica a mano con algo que no está aquí.
SOFTWARE_A_PROPOSITO = {
    "unir.py: pgm": "Un solo cuadro sin comprimir de cada imagen encima, por una tubería, para comprobar que se abre y "
                    "saber su tamaño. No es video ni se guarda.",
    "unir.py: utvideo": "La imagen montada de cada tramo pasa sin pérdida por una tubería del FFmpeg que monta al que "
                        "compone y codifica; nunca se guarda. Un encoder de hardware perdería calidad en un paso que no "
                        "se ve, y codificar dos veces es justo lo que 21.C quitó.",
    "overlays/render.mjs: qtrle": "La capa de subtítulos y textos necesita canal alfa y sin pérdida (QuickTime "
                                  "Animation, ARGB) para ponerse encima en cada tramo. Ningún encoder de hardware de "
                                  "FFmpeg da alfa sin pérdida; además la capa solo guarda lo que cambia y pesa poco.",
    "portada.mjs: libx264": "Un solo cuadro, la portada, con los mismos ajustes de x264 que el video (su crf y el preset "
                            "cuyas cabeceras salen idénticas) para pegarlo delante sin recodificar nada. En el export "
                            "solo corre si el video es de libx264 por calidad; con hardware, HEVC o una tasa, unir.py "
                            "hace la portada como un tramo más con su encoder (`hacer_portada`) y no llama a portada.mjs.",
    "portada.mjs: libx265": "Cuando portada.mjs se usa solo sobre un video HEVC que no puede pegar sin recodificar: lo "
                            "recodifica en HEVC, como era, y no en H.264. El export no pasa por aquí (`hacer_portada`).",
    "unir.py: ffv1": "La máscara de un efecto encima: gris, sin pérdida y solo de sus cuadros distintos, que se lee "
                     "para componer. Un encoder de hardware cambiaría cuánto tapa cada píxel.",
}


_SALIDA = threading.RLock()


def _linea(texto: str) -> None:
    """Una línea entera de salida, de una vez: el audio y los tramos se hacen en otros hilos, y `print` escribe el texto
    y el salto por separado; dos hilos a la vez pegaban una línea al principio de otra (y el servidor y los tests leen
    cada una desde su principio)."""
    with _SALIDA:
        sys.stdout.write(texto + "\n")
        sys.stdout.flush()


# El último porcentaje que salió: el avance solo sube (Spec 21.E). Si algo se rehace (el encoder de hardware falla a
# mitad y el video se hace por software), la barra espera ahí en vez de volver atrás.
_AVANCE = [0]


def _emitir_progreso(pct: int, etapa: str) -> None:
    with _SALIDA:
        _AVANCE[0] = max(_AVANCE[0], max(0, min(100, int(pct))))
        _linea(f"HERMIT_PROGRESO: {_AVANCE[0]}|{etapa}")


# Lo que falta del export, en segundos (`HERMIT_RESTA: <s>`, o `-` si ya no se sabe): sale de la velocidad medida
# componiendo y codificando, lo que más tarda. No se dice hasta llevar `ETA_SEGUNDOS` en eso y `ETA_PARTE` de sus cuadros:
# antes, la velocidad del arranque (abrir los FFmpeg, el primer cuadro clave) no dice nada del resto.
ETA_SEGUNDOS = 2.0
ETA_PARTE = 0.05


def resta(hechos: int, falta: int, segundos: float) -> int | None:
    """Los segundos que faltan para hacer `falta` cuadros si en `segundos` se hicieron `hechos`, o None si aún no hay con
    qué medirlo."""
    if segundos < ETA_SEGUNDOS or hechos <= 0 or hechos < ETA_PARTE * falta:
        return None
    return round(max(0, falta - hechos) * segundos / hechos)


def _emitir_resta(segundos: int | None) -> None:
    _linea(f"HERMIT_RESTA: {'-' if segundos is None else segundos}")


def _etapa(nombre: str, desde: float, detalle: str = "") -> float:
    """Apunta lo que tardó una etapa, en segundos de reloj desde `desde` (`time.perf_counter()`), y devuelve el
    instante en que acabó: así la siguiente empieza donde esta terminó. Sale como `HERMIT_ETAPA: <nombre>|<s>[|<detalle>]`
    en `revision/rearmar.log`, y `server/recortes.ts` lo junta en `etapas` de `revision/rearmar.json` (Spec 21: medir
    cada paso antes de acelerarlo). Solo mide: no cambia lo que se hace."""
    ahora = time.perf_counter()
    _linea(f"HERMIT_ETAPA: {nombre}|{ahora - desde:.3f}" + (f"|{detalle}" if detalle else ""))
    return ahora


# Un FFmpeg colgado no gasta procesador ni escribe nada (7.0 y 7.1 lo hacían con el audio, #675), y no se cierra con
# SIGTERM. Uno lento sí gasta: se mira cada segundo y solo se corta tras `QUIETO` miradas seguidas sin que avance. Se
# cuentan miradas y no segundos: mientras la computadora duerme no se mira. Medido colgado: 0,01 s de procesador en 40 s.
QUIETO = 120
MINIMO_CPU = 0.25
# Uno se quedó parado: los demás se cierran también, sin esperar a que acaben.
_PARADO = threading.Event()


@contextmanager
def vigilar(procesos: list[subprocess.Popen], salida: Path) -> Iterator[None]:
    """Mientras corre el bloque, mira que `procesos` avancen: que uno, o lo que lanzó (`Arbol`), gaste procesador o que
    crezca `salida`. Si se quedan parados (`QUIETO`), o se paró otro del export, los cierra a la fuerza con todo lo que
    lanzaron y acaba sin exportar. Uno del que no se sabe lo que gasta cuenta como que avanza."""
    arboles = [Arbol(p) for p in procesos]
    fin = threading.Event()
    cortado = threading.Event()

    def mira() -> None:
        antes = [-1.0] * len(procesos)
        tamano, quietas = -1, 0
        while not fin.wait(1):
            avanza = False
            for i, (p, arbol) in enumerate(zip(procesos, arboles)):
                if p.poll() is None:
                    c = arbol.cpu()
                    if c is None or c - antes[i] >= MINIMO_CPU:
                        avanza = True
                        antes[i] = c or 0.0
            try:
                ahora = salida.stat().st_size
            except OSError:
                ahora = -1
            avanza, tamano = avanza or ahora != tamano, ahora
            quietas = 0 if avanza or all(p.poll() is not None for p in procesos) else quietas + 1
            if quietas >= QUIETO or _PARADO.is_set():
                cortado.set()
                for arbol in arboles:
                    arbol.cerrar()
                return

    hilo = threading.Thread(target=mira, daemon=True)
    hilo.start()
    try:
        yield
    except BaseException:
        fin.set()
        hilo.join()
        for arbol in arboles:
            arbol.cerrar()
        raise
    finally:
        fin.set()
        hilo.join()
        for arbol in arboles:
            arbol.soltar()
    if cortado.is_set():
        with _SALIDA:
            if not _PARADO.is_set():
                _PARADO.set()
                _parar("FFmpeg se quedó parado y el export no pudo acabar. Exporta otra vez; si se repite, actualiza FFmpeg.")
        raise SystemExit("Otro FFmpeg del export se quedó parado: este también se cierra.")


def correr_vigilado(orden: list[str], salida: Path, **opciones) -> subprocess.CompletedProcess:
    """`subprocess.run` de un paso del export, vigilado con lo que lance (`vigilar`). `salida` es el archivo que escribe."""
    p = subprocess.Popen(orden, **opciones)
    try:
        with vigilar([p], salida):
            dicho, errores = p.communicate()
    except BaseException:
        p.kill()
        p.wait()
        raise
    return subprocess.CompletedProcess(orden, p.returncode, dicho, errores)


def ffmpeg_vigilado(*args: str) -> None:
    """Un FFmpeg del export, vigilado (`vigilar`). Lo último de `args` es el archivo que escribe."""
    # -nostdin: dentro de un ciclo de la shell, ffmpeg se come la entrada del ciclo.
    correr_vigilado(["ffmpeg", "-nostdin", "-y", "-v", "error", *args], Path(args[-1])).check_returncode()


def ffmpeg_progreso(*args: str, total_dur: float = 0.0, pct_ini: int = 0, pct_fin: int = 100, etapa: str = "Procesando", cwd: Path | None = None, stdin=None) -> None:
    cmd = ["ffmpeg", "-nostdin", "-y", "-v", "error", "-progress", "pipe:1", "-nostats", *args]
    _emitir_progreso(pct_ini, etapa)
    proc = subprocess.Popen(cmd, stdin=stdin, stdout=subprocess.PIPE, stderr=None, text=True, cwd=str(cwd) if cwd else None)
    last_pct = pct_ini
    assert proc.stdout is not None
    for line in proc.stdout:
        ln = line.strip()
        if total_dur > 0.05 and (ln.startswith("out_time_us=") or ln.startswith("out_time_ms=")):
            try:
                val = int(ln.split("=", 1)[1])
                sec = val / 1_000_000.0
                pct = int(pct_ini + min(1.0, max(0.0, sec / total_dur)) * (pct_fin - pct_ini))
                if pct > last_pct:
                    last_pct = pct
                    _emitir_progreso(pct, etapa)
            except ValueError:
                pass
    rc = proc.wait()
    if rc != 0:
        raise subprocess.CalledProcessError(rc, cmd)


def props_overlays(ancho: int, alto: int, fps, duracion: float, formato: str, subs: list[dict] | None,
                   sub_estilo: dict, textos: list[dict]) -> dict:
    """Lo que recibe el overlay de Remotion: los subtítulos ya en páginas (si el proyecto tiene `renglones`) y los
    textos con la animación de la tabla si no dicen la suya, como los dibujan la previa y el ASS."""
    return {
        "ancho": ancho, "alto": alto, "fps": fps, "duracion": duracion,
        "formato": formato, "subtitulos": paginar_subtitulos(subs, ancho, alto, sub_estilo) or [],
        "subEstilo": sub_estilo,
        "estilo": estilo_sub(sub_estilo),
        "textos": [t if not isinstance(t, dict) or t.get("animacion") else {**t, "animacion": MEDIDAS_SUB["animacion"]}
                   for t in textos],
    }


def _render_overlay(props_p: Path, destino: Path) -> bool:
    """La capa de subtítulos y textos (Remotion, `overlays/render.mjs`) para superponerla al video. El render
    imprime su avance real a stdout como `HERMIT_OVERLAY: <0..1>` y aquí se lleva al tramo 15..30 de la barra:
    así el export muestra qué está haciendo en vez de quedarse clavado en un punto. Si `destino` ya es la capa de
    estas props, el render la reutiliza al momento; `--sin-cache` lo obliga a dibujarla de nuevo. Devuelve si terminó
    bien."""
    _emitir_progreso(15, "Preparando subtítulos y textos")
    sin_cache = ["--sin-cache"] if "--sin-cache" in sys.argv else []
    proc = subprocess.Popen(
        ["node", str(SKILL / "overlays" / "render.mjs"), str(props_p), str(destino), *sin_cache],
        stdout=subprocess.PIPE, stderr=None, text=True, encoding="utf-8", errors="replace",
        cwd=str(SKILL / "overlays"),
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        ln = line.strip()
        m = re.match(r"^HERMIT_OVERLAY:\s*([0-9]*\.?[0-9]+)", ln)
        if m:
            frac = min(1.0, max(0.0, float(m.group(1))))
            _emitir_progreso(int(15 + frac * 15), "Renderizando subtítulos y textos")
        elif ln:
            print(ln, flush=True)
    return proc.wait() == 0


# Cada clip se mide con ffprobe una vez por export: el montaje pregunta su duración y si tiene audio muchas veces, y cada
# pregunta era un ffprobe (unos 50 ms: segundos en un proyecto de 60 clips).
@functools.cache
def es_imagen(ruta: Path) -> bool:
    return ruta.suffix.lower() in IMAGENES


def con_audio(clip: Path) -> bool:
    if es_imagen(clip):
        return False
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(clip)], capture_output=True, text=True)
    return bool(r.stdout.strip())


@functools.cache
def duracion(clip: Path) -> float:
    """La de su imagen: el audio de Flow dura 8,04 s y la imagen 8,0, y cortar en la del archivo adelantaba el audio un
    cuadro por clip (y el video salía con menos fotogramas de los que dice su duración). Una imagen no tiene fin (ffprobe
    no da su duración): su largo es su `hasta`."""
    if es_imagen(clip):
        return math.inf
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=duration:format=duration", "-of", "default=nw=1:nk=1", str(clip)], capture_output=True, text=True, check=True)
    valores = [float(v) for v in r.stdout.split() if v.replace(".", "", 1).isdigit()]
    return valores[0]


@functools.cache
def rejilla(clip: Path, fps: int) -> tuple[int, int]:
    """El primer cuadro de la imagen del clip y el que sigue al último, contados en la rejilla de `fps` por segundo
    desde el tiempo 0 del archivo: los que da `fps` sobre el clip entero (redondea al cuadro más cercano)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=start_time", "-of", "default=nw=1:nk=1", str(clip)], capture_output=True, text=True, check=True)
    try:
        inicio = Fraction(r.stdout.strip())
    except ValueError:  # N/A
        inicio = Fraction(0)
    return _redondo(inicio * fps), _redondo((inicio + Fraction(str(duracion(clip)))) * fps)


def _redondo(x: Fraction) -> int:
    """Al entero más cercano, los medios hacia arriba: como FFmpeg pasa un tiempo a cuadros (`av_rescale_q`)."""
    return math.floor(x + Fraction(1, 2))


def _cuadro(t: float, fps: int) -> int:
    """El primer cuadro de la rejilla de `fps` en o después de `t`: el que un `trim` que empieza o acaba en `t` deja o
    quita. Un `t` que ya es de un cuadro (el corte automático, 68/30 s) es ese: escrito en milésimas (2,267) era el
    siguiente, y el MP4 duraba un cuadro más que la línea por cada clip (Spec 15.F)."""
    return math.ceil(Fraction(f"{t:.6f}") * fps - Fraction(1, 1000))


def segundos(texto: str) -> float:
    """Los segundos de `--duracion`: «30», «30 s», «1:30», «2 min»."""
    t = texto.strip().lower().replace(",", ".")
    m = re.fullmatch(r"(?:(\d+):)?(\d+(?:\.\d+)?)\s*(s|seg|segundos?|m|min|minutos?)?", t)
    if not m:
        sys.exit(f'--duracion no se entiende: "{texto}". Usa segundos o minutos, por ejemplo 30 s o 2 min.')
    n = float(m.group(2)) * (60 if m.group(3) and m.group(3).startswith("m") else 1)
    return n + (int(m.group(1)) * 60 if m.group(1) else 0)


def corte(clip: Path, segmentos: list[dict]) -> float:
    """
    Dónde acaba el clip: poco después de su última palabra. Veo deja de 1 a 2 s al final en que nadie habla ni se mueve,
    y con ruido de fondo, así que el silencio no se puede medir: se corta en lo que oye Whisper. Sin voz, entero. En un
    cuadro exacto, para que los fotogramas cuadren.
    """
    total = duracion(clip)
    if not segmentos:
        return total
    return min(total, round(max(segmentos[-1]["end"] + MARGEN, MINIMO) * FPS) / FPS)


def quita(segs: list[list[float]], a: float, b: float) -> list[list[float]]:
    """Los tramos que quedan al sacar de `segs` el rango [a, b] (segundos de la fuente del clip)."""
    out = []
    for s, e in segs:
        if b <= s or a >= e:
            out.append([s, e])
            continue
        if a > s:
            out.append([s, a])
        if b < e:
            out.append([b, e])
    return out


def archivo_de_audio(src: str, proyecto: Path, originales: dict[Path, Path]) -> Path:
    """El archivo que lee una pista. La que nombra un MP4 terminado (el de `out/`, que este export escribe, o su copia)
    lee su original sin editar: `originales` lo dice, y sale de los `archivos` de cada fuente de `--fuentes` y de los
    `--audios` que ahora están en otro lugar."""
    ruta = (proyecto / src).resolve()
    return originales.get(ruta, ruta)


def cargar_audios(originales: dict[Path, Path]) -> list[dict]:
    """Lee pistas de audio desprendidas/música desde recortes.json v2."""
    crudo = json.loads(RECORTES.read_text(encoding="utf-8")) if RECORTES.exists() else {}
    arr = crudo.get("audios") if isinstance(crudo, dict) else None
    if not isinstance(arr, list):
        return []
    audios: list[dict] = []
    for a in arr:
        if not isinstance(a, dict):
            continue
        src = a.get("src")
        if not isinstance(src, str) or not src.strip():
            continue
        ruta = archivo_de_audio(src, PROYECTO, originales)
        if not ruta.exists():
            print(f"Aviso: audio no encontrado, se omite: {src}")
            continue
        inicio = float(a["inicio"]) if isinstance(a.get("inicio"), (int, float)) and a["inicio"] > 0 else 0.0
        fin = float(a["fin"]) if isinstance(a.get("fin"), (int, float)) and a["fin"] > inicio else 0.0
        en = float(a["en"]) if isinstance(a.get("en"), (int, float)) and a["en"] > 0 else 0.0
        vol = float(a["volumen"]) if isinstance(a.get("volumen"), (int, float)) else 1.0
        vol = max(0.0, min(2.0, vol))
        silencio = bool(a.get("silencio")) or vol <= 0.001
        fade_in = max(0.0, min(10.0, float(a.get("fadeIn", 0) or 0)))
        fade_out = max(0.0, min(10.0, float(a.get("fadeOut", 0) or 0)))
        ducking = max(0.0, min(0.95, float(a.get("ducking", 0) or 0)))
        origen = a.get("origenClip") if isinstance(a.get("origenClip"), str) and a.get("origenClip") else None
        # La velocidad del clip del que se separó (`PistaAudio.velocidad`): dura `(fin - inicio) / velocidad`.
        vel = float(a["velocidad"]) if isinstance(a.get("velocidad"), (int, float)) else 1.0
        item = {
            "src": ruta,
            "inicio": inicio,
            "fin": fin,
            "en": en,
            "volumen": 0.0 if silencio else vol,
            "silencio": silencio,
            "fadeIn": fade_in,
            "fadeOut": fade_out,
            "ducking": ducking,
        }
        if origen:
            item["origenClip"] = origen
        if abs(vel - 1.0) > 0.001:
            item["velocidad"] = max(0.25, min(4.0, vel))
        # Suena de `fin` a `inicio` (`PistaAudio.reversa`), con la regla de `limpiarAudio`.
        if a.get("reversa") is True and origen and fin:
            item["reversa"] = True
        if isinstance(a.get("id"), str):
            item["id"] = a["id"]
        audios.append(item)
    return audios


# Al revés, un clip o el audio separado de él. `areverse` deja marcas de tiempo con las que el `concat` de las piezas pone
# tarde la que sigue: se cuentan de nuevo.
AL_REVES = "areverse,asetpts=N/SR/TB"


def velocidad_de(ex: dict) -> float:
    """La velocidad de un audio extra (0.25..4; sin ella, 1): `velocidadDe` de shared/recortes.ts."""
    return max(0.25, min(4.0, float(ex.get("velocidad", 1.0) or 1.0)))


def factor_ducking(ex: dict, suena: bool) -> float:
    """Lo que multiplica el ducking al volumen de un audio extra mientras suena (`suena`) o no voz: `factorDucking` de
    shared/recortes.ts, la regla de la previa (Spec 15.C), sin su redondeo. `1 - ducking` (tope 0,95) bajo la voz; 1
    fuera de ella, con un ducking de 0,01 o menos (los sonidos entran con 0) y en la voz misma (`origenClip`: un audio
    separado de un clip nunca baja, ni bajo su propio tramo). `server/unir-montaje.test.ts` compara las dos."""
    duck = max(0.0, min(0.95, float(ex.get("ducking", 0) or 0)))
    if ex.get("origenClip") or duck <= 0.01 or not suena:
        return 1.0
    return 1.0 - duck


def fuentes_declaradas() -> list[tuple[str, Path]] | None:
    """Las fuentes que `recortes.json` declara en `fuentes` (Spec 15.H: videos e imágenes del proyecto, además de los
    clips que se descubren), como (id, ruta). None si no tiene la clave: un proyecto de antes, que se arma igual que
    siempre. Una que se llama como una escena o repite un id se descarta, como en shared/recortes.ts."""
    try:
        crudo = json.loads(RECORTES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    lista = crudo.get("fuentes") if isinstance(crudo, dict) and crudo.get("version") == 2 else None
    if not isinstance(lista, list):
        return None
    out: list[tuple[str, Path]] = []
    for f in lista:
        fid, ruta = (f.get("id"), f.get("ruta")) if isinstance(f, dict) else (None, None)
        if not isinstance(fid, str) or not isinstance(ruta, str) or ID_ESCENA.match(fid) or fid in dict(out):
            continue
        abs_ = (PROYECTO / ruta).resolve()
        if not abs_.is_relative_to(PROYECTO):
            sys.exit(f"La fuente «{fid}» está fuera del proyecto: {ruta}")
        if not abs_.is_file():
            sys.exit(f"No existe la fuente de video: {abs_}")
        out.append((fid, abs_))
    return out


def fin_de_lo_demas(audios: list[dict], textos: list[dict], subtitulos: list[dict] | None) -> float:
    """Dónde acaba lo último que no es de la pista principal (audios, textos, imágenes encima y subtítulos): el largo de un proyecto sin
    clips ni imágenes (Spec 15.H). Un audio sin `fin` suena hasta que acaba su archivo."""
    fines = [0.0]
    for a in audios:
        largo = (a["fin"] - a["inicio"]) if a["fin"] > a["inicio"] else max(0.0, duracion(a["src"]) - a["inicio"])
        fines.append(a["en"] + largo)
    for x, campo in [(t, "hasta") for t in textos] + [(t, "fin") for t in subtitulos or []]:
        if isinstance(x, dict) and isinstance(x.get(campo), (int, float)):
            fines.append(float(x[campo]))
    return max(fines)


def dentro(segs: list[list[float]], a: float, t: float) -> float:
    """Lo que el clip lleva en la salida cuando va por el segundo `t` de su fuente, dentro del tramo que empieza en `a`."""
    return sum(bb - aa for aa, bb in segs if bb <= a) + (t - a)


def recorte_txt(segs: list[list[float]], total: float) -> str:
    """La nota del renglón de `transcripcion.txt`: el primer y último segundo que quedan y cuántos pedazos se cortaron
    del medio. Con un decimal, para leerla: el corte exacto está en `transcripcion-clips.json`."""
    a0, b1 = segs[0][0], segs[-1][1]
    if len(segs) == 1 and a0 <= 0.01 and b1 >= total - 0.01:
        return ""
    extra = f", {len(segs) - 1} cortes dentro" if len(segs) > 1 else ""
    return f", recorte {a0:.1f}-{b1:.1f}{extra}"


def _atempo_chain(vel: float) -> list[str]:
    """FFmpeg atempo acepta 0.5..2.0 por instancia; encadena factores para cubrir 0.25..4.0."""
    chain: list[str] = []
    v = vel
    while v > 2.0 + 1e-4:
        chain.append("atempo=2.0")
        v /= 2.0
    while v < 0.5 - 1e-4:
        chain.append("atempo=0.5")
        v /= 0.5
    if abs(v - 1.0) > 1e-3:
        chain.append(f"atempo={v:.4f}")
    return chain


# Las animaciones de clip que acaban en el final del clip (`salida` en `ANIMACIONES_CLIP` de shared/recortes.ts).
GRUPOS_SALIDA = ("desvanecer",)


def keyframes_de_bloque(kfs: list[dict], primero: bool, ultimo: bool) -> list[dict]:
    """Los keyframes que suenan en una pieza de su clip, como `keyframesDeBloque`: las animaciones de inicio, solo en la
    primera; las de salida, solo en la última; los sueltos, en todas."""
    return [k for k in kfs if not k.get("grupo") or (ultimo if k["grupo"] in GRUPOS_SALIDA else primero)]


def anclar_keyframes(kfs: list[dict], largo: float) -> list[dict]:
    """Los keyframes tal como suenan en una pieza de `largo` segundos, como `anclarKeyframes`: cada animación de salida
    corrida para que su último keyframe caiga en el final de la pieza (sigue ahí si el clip se recorta), y la que dura más
    que la pieza, encogida a ella, en milésimas. Los sueltos quedan donde están; si nada se mueve, la misma lista."""
    tramos: dict = {}
    for k in kfs:
        g, t = k.get("grupo"), float(k["t"])
        if g:
            a, b = tramos.get(g, (t, t))
            tramos[g] = (min(a, t), max(b, t))
    tramos = {g: (a, b) for g, (a, b) in tramos.items() if g in GRUPOS_SALIDA or b > largo}
    if not tramos:
        return kfs

    def en(k: dict) -> float:
        a, b = tramos[k["grupo"]]
        t = float(k["t"])
        if k["grupo"] in GRUPOS_SALIDA:
            return largo - (b - t) * min(1.0, largo / max(b - a, 0.001))
        return t * largo / b

    return [{**k, "t": round(en(k), 3)} if k.get("grupo") in tramos else k for k in kfs]


def _kf_expr(kfs: list[dict], key: str, default: float, tiempo: str = "t") -> str:
    """Expresión por tramos de un campo de los keyframes, en función de `tiempo`: la `t` de ffmpeg o lo que la da en un
    filtro que no la tiene (`T` en `blend`, `(in-1)/30` en `perspective`). Con dos o más, lleva comas: va entre comillas
    en el grafo. Cada tramo va con la `curva` del keyframe en que acaba (`_curva_expr`); sin ella, lineal, con la misma
    expresión de antes. Un keyframe de una animación (`grupo`) solo cuenta en los campos que lleva, como en
    `interpolarTransform`; uno suelto sin el campo vale `default`, como siempre."""
    pts = sorted([(float(k["t"]), float(k.get(key, default) if k.get(key) is not None else default), k.get("curva"))
                  for k in kfs if not k.get("grupo") or k.get(key) is not None], key=lambda x: x[0])
    if not pts:
        return f"{default:.4f}"
    if len(pts) == 1:
        return f"{pts[0][1]:.4f}"
    expr = f"{pts[-1][1]:.4f}"
    for i in range(len(pts) - 2, -1, -1):
        t0, v0, _ = pts[i]
        t1, v1, curva = pts[i + 1]
        dt = max(0.001, t1 - t0)
        u = f"min(1,max(0,({tiempo}-{t0:.3f})/{dt:.3f}))"
        lerp = f"({v0:.4f}+({v1 - v0:.4f})*{_curva_expr(curva, u) if curva in ('suave', 'pausada') else u})"
        expr = f"if(lt({tiempo},{t1:.3f}),{lerp},{expr})"
    return f"if(lt({tiempo},{pts[0][0]:.3f}),{pts[0][1]:.4f},{expr})"


def perspectiva_fija(ancho: int, alto: int, escala: str, x: str, y: str, angulo: str) -> str:
    """El cuadro movido a tamaño fijo, el suyo (#262): `translate(x, y) scale(escala) rotate(angulo)` desde su centro,
    sobre negro. `perspective` lleva las cuatro esquinas a su sitio en una pasada, con movimiento de menos de un píxel;
    el borde negro de 2 px de `pad` es lo que repite fuera de la imagen. Las cuatro son expresiones de FFmpeg por cuadro
    (`in` cuenta desde 1): `x` e `y` en partes del cuadro y `angulo` en radianes."""
    mx, my = ancho / 2 + 2, alto / 2 + 2  # la mitad del cuadro con su borde
    esquinas = []
    for n, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        px, py = sx * mx, sy * my
        esquinas.append(f"x{n}='{mx}+({x})*{ancho}+({escala})*({px}*cos({angulo})-({py})*sin({angulo}))'")
        esquinas.append(f"y{n}='{my}+({y})*{alto}+({escala})*({px}*sin({angulo})+({py})*cos({angulo}))'")
    return (f"pad={ancho + 4}:{alto + 4}:2:2:black,perspective={':'.join(esquinas)}"
            f":sense=destination:eval=frame:interpolation=linear,crop={ancho}:{alto}:2:2")


def _filtro_visual(filtro: str, inten: float) -> str:
    """Cadena ffmpeg para presets visuales/color con intensidad configurable (0..1)."""
    k = max(0.0, min(1.0, inten))
    if k <= 0.005 or filtro in ("", "ninguno"):
        return ""
    if filtro == "calido":
        return f"colorbalance=rs={0.18 * k:.3f}:gs={0.04 * k:.3f}:bs={-0.15 * k:.3f}"
    if filtro == "frio":
        return f"colorbalance=rs={-0.14 * k:.3f}:bs={0.20 * k:.3f}"
    if filtro == "vivido":
        return f"eq=saturation={1.0 + 0.55 * k:.3f}:contrast={1.0 + 0.15 * k:.3f}"
    if filtro == "cinematografico":
        return f"eq=contrast={1.0 + 0.18 * k:.3f}:saturation={max(0.1, 1.0 - 0.12 * k):.3f},colorbalance=bs={0.08 * k:.3f}:rh={0.08 * k:.3f}"
    if filtro == "bn":
        return f"hue=s={max(0.0, 1.0 - k):.3f}"
    if filtro == "sepia":
        return (
            f"colorchannelmixer=rr={1.0 - k + 0.393 * k:.3f}:rg={0.769 * k:.3f}:rb={0.189 * k:.3f}"
            f":gr={0.349 * k:.3f}:gg={1.0 - k + 0.686 * k:.3f}:gb={0.168 * k:.3f}"
            f":br={0.272 * k:.3f}:bg={0.534 * k:.3f}:bb={1.0 - k + 0.131 * k:.3f}"
        )
    if filtro == "vigneta":
        return f"vignette=angle='PI/{max(1.8, 5.2 - 2.4 * k):.3f}'"
    return ""


@dataclass
class Montaje:
    """El montaje de un export, por partes (Spec 21.D): la imagen de cada pieza por separado, para hacer el video por
    tramos (`tramos`, `hacer_video`), y el audio entero en un grafo aparte (`hacer_audio`). Lo arma `unir`."""
    # La fuente de cada pieza (un clip, una imagen o el MP4 con su voz TTS). None: el fondo negro de un proyecto sin pista
    # principal, que no lee ningún archivo.
    clips: list[Path | None]
    # Los filtros de la imagen de cada pieza, de `[@E@:v]` (su clip; `@E@` es el número de entrada de FFmpeg) a `[v{i}]`.
    video: list[list[str]]
    # Los filtros de cada pieza cuando solo hacen falta sus primeros cuadros (los del fundido con la anterior): con lo que
    # pide su lugar al final fuera, así el tramo de la anterior no cambia cuando cambia el final de esta.
    cabezas: list[list[str]]
    # Los cuadros que da cada pieza, el de la salida donde empieza y los de su fundido con la siguiente (0: sin fundido).
    cuadros: list[int]
    arranque: list[int]
    funde: list[int]
    # Cada unión: su transición, lo que dura y sus ajustes ya resueltos (`params_transicion`; vacíos en las de xfade).
    bordes: list[tuple[str, float, dict]] | None
    fps: int
    # El audio: las entradas de FFmpeg, el grafo y su salida.
    audio: tuple[list[str], str, str]
    # El tamaño de la salida: el de los cuadros de las transiciones que se arman aparte (`ventana_transicion`) y el de
    # las imágenes encima.
    tamano: tuple[int, int] = (0, 0)
    # Las imágenes encima del video, de atrás hacia delante (`imagenes_encima`).
    imagenes: list[dict] = field(default_factory=list)
    # Los efectos encima de las imágenes, igual, con la receta de su máscara (`efectos_encima`).
    efectos: list[dict] = field(default_factory=list)

    @property
    def total(self) -> int:
        """Los cuadros del video: la última pieza empieza en su arranque y da los suyos."""
        return self.arranque[-1] + self.cuadros[-1]


# Lo que en los filtros de una pieza está en el lugar de su número de entrada: cada tramo le da el suyo.
ENTRADA = "@E@"


def unir(clips: list[Path], partes: list[list[tuple[float, float]]], bordes: list[tuple[str, float, dict]] | None, ancho: int, alto: int, audios: list[dict] | None = None, audios_extra: list[dict] | None = None, voz_rangos: list[tuple[float, float]] | None = None, piezas_meta: list[dict] | None = None, fps_salida: int = FPS, limpiar_audio: bool = True, fondo: float = 0.0) -> Montaje:
    """El montaje: todos al mismo tamaño, fps y audio. `partes[i]` son los tramos del clip i que quedan, en segundos de su
    fuente (los pedazos que dejó el editor tras recortar): se sueldan en orden y luego los clips van uno tras otro.
    Un clip sin audio va con silencio. Con `bordes`, la unión es una cadena xfade/acrossfade; sin ella, concat.
    `audios[i]` ajusta el audio original (volumen/silencio/fade). `audios_extra` son pistas extra (música). Devuelve
    la imagen de cada pieza por separado, dónde va cada una en la salida y el grafo del audio (`Montaje`).

    Hasta la Spec 21.C era un solo grafo con imagen y audio. Ahora la imagen se hace por tramos y el audio aparte, con
    los mismos filtros: donde un `concat` juntaba imagen y audio (los pedazos de una pieza tras la tijera y, sin
    transiciones, las piezas), cada lado mide como si llevara al otro: la imagen deja el hueco de un audio más largo y el
    audio, el silencio que le faltaba para llegar a los cuadros de su imagen (`_hasta`).

    Una pieza de imagen (`imagen` en su meta, Spec 15.H) es su cuadro quieto el tiempo de sus tramos, con silencio. Sin
    piezas, el montaje es un fondo negro y mudo de `fondo` segundos (`ancho`×`alto`), y los audios extra suenan encima."""
    # Las piezas del mismo clip repiten su archivo: una sola entrada de ffmpeg por ruta (en el grafo del audio). Las
    # imágenes no suenan y no entran.
    unicos = []
    for c in clips:
        if c not in unicos and not es_imagen(c):
            unicos.append(c)
    entrada = [unicos.index(c) if c in unicos else -1 for c in clips]
    extras = []
    for ex in (audios_extra or []):
        if ex.get("silencio"):
            continue
        vol_ex = float(ex.get("volumen", 1.0) if ex.get("volumen") is not None else 1.0)
        if vol_ex <= 0.001:
            continue
        ruta = Path(str(ex.get("ruta") or ex.get("src") or ""))
        if not ruta.is_absolute():
            ruta = (PROYECTO / ruta)
        if ruta.exists():
            extras.append({**ex, "ruta": ruta, "volumen": vol_ex})
    audio_de: dict = {}

    def hay_audio(c: Path) -> bool:
        if c not in audio_de:
            audio_de[c] = con_audio(c)
        return audio_de[c]

    n = len(clips)
    duras = []
    for i, segs in enumerate(partes):
        meta = (piezas_meta[i] if piezas_meta and i < len(piezas_meta) else {}) or {}
        vel = max(0.25, min(4.0, float(meta.get("velocidad", 1.0) or 1.0)))
        duras.append(sum(b - a for a, b in segs) / (1.0 if meta.get("congelarEn") is not None else vel))

    def ajustes(i: int) -> tuple[dict, dict, float, bool]:
        cfg = (audios[i] if audios and i < len(audios) else {}) or {}
        meta = (piezas_meta[i] if piezas_meta and i < len(piezas_meta) else {}) or {}
        vel = max(0.25, min(4.0, float(meta.get("velocidad", 1.0) or 1.0)))
        vol = max(0.0, min(2.0, float(cfg.get("volumen", 1))))
        mudo = bool(cfg.get("silencio")) or vol <= 0.001 or meta.get("congelarEn") is not None or bool(meta.get("imagen"))
        return cfg, meta, vel, mudo

    def audio_pedazo(i: int, j: int, a: float, b: float, inp: str, relleno: str = "") -> str:
        """El audio del pedazo j de la pieza i (de `a` a `b` en su fuente), a `[sa{i}_{j}]`, con su `relleno` al final."""
        c = clips[i]
        cfg, _, _, mudo = ajustes(i)
        if hay_audio(c) and not mudo:
            a_off = float(cfg.get("audioOffset", 0) or 0)
            sa = max(0.0, a - a_off)
            sb = min(duracion(c), max(sa + 0.01, b - a_off))
            pad = max(0, int(round((a_off - a) * 1000))) if a_off > a else 0
            pre = f"adelay={pad}|{pad}," if pad > 0 else ""
            return f"[{inp}:a]atrim=start={sa:.3f}:end={sb:.3f},asetpts=PTS-STARTPTS,{pre}apad=whole_dur={max(b - a, 0.01):.3f},atrim=duration={max(b - a, 0.01):.3f}{relleno}[sa{i}_{j}]"
        return f"anullsrc=r=48000:cl=stereo,atrim=duration={max(b - a, 0.01):.3f},asetpts=PTS-STARTPTS{relleno}[sa{i}_{j}]"

    def imagen(i: int, pide: int) -> tuple[list[str], int, list[int]]:
        """Los filtros de la imagen de la pieza i (de `[@E@:v]` a `[v{i}]`) para que dé `pide` cuadros (0: los suyos),
        los cuadros que da y los de cada pedazo de su clip (para el silencio del audio, `_hasta`)."""
        c = clips[i]
        segs = partes[i]
        k = len(segs)
        _, meta, vel, mudo = ajustes(i)
        reversa = bool(meta.get("reversa"))
        # Una imagen es su único cuadro quieto: la misma cadena que congelar un clip, desde el tiempo 0.
        cong = 0.0 if meta.get("imagen") else meta.get("congelarEn")
        crop_cfg = meta.get("crop")
        color_cfg = meta.get("color") or {}
        oculto = bool(meta.get("videoOculto"))
        clip_dur = duracion(c)
        d = duras[i]
        kfs = anclar_keyframes(meta.get("keyframes") or [], d)
        filtros: list[str] = []
        pedazos: list[int] = []
        # Lo que dura la imagen de una pieza que se hace de un cuadro fijo (congelada, oculta): al menos `d`, y al menos
        # `pide` cuadros. Un `color` o un `trim=duration` de `dv` dan al menos ceil(dv × fps) cuadros.
        dv = max(d, math.ceil(pide * 1000 / fps_salida) / 1000)
        fijos = math.ceil(Fraction(f"{max(dv, 0.01):.3f}") * fps_salida)
        if cong is not None:
            cuadros = fijos
            t_f = max(0.0, min(clip_dur - 0.05, float(cong)))
            # `setpts` al final: `tpad` cuenta su duración con la tasa de cuadros, que FFmpeg 7 pierde tras `setpts`.
            filtros.append(f"[{ENTRADA}:v]trim=start={t_f:.3f}:end={t_f + 0.08:.3f},tpad=stop_mode=clone:stop_duration={dv:.3f},trim=duration={dv:.3f},setpts=PTS-STARTPTS[cv{i}]")
        else:
            # Cada tramo se corta en la rejilla de cuadros de la salida (`fps` antes de `trim`): así da justo los cuadros
            # de su rango, sea cual sea la tasa del clip. Cortado antes de llevarlo a `fps`, uno de 24 o de 60 daba uno
            # más o uno menos según dónde cayera el corte. En un clip ya a esa tasa son los mismos cuadros que antes.
            k0, k1 = rejilla(c, fps_salida)
            tramos = [[_cuadro(a, fps_salida), _cuadro(b, fps_salida)] for a, b in segs]
            propios = sum(max(0, min(z, k1) - max(y, k0)) for y, z in tramos)
            v = Fraction(f"{vel:.4f}") if abs(vel - 1.0) > 0.01 else Fraction(1)
            # Los que faltan para `pide`, tras la velocidad: el `fps` de abajo deja la parte entera de cuadros / velocidad.
            falta = max(0, math.ceil(pide * v) - propios)
            if falta and reversa:  # al revés, lo que sigue en el clip es lo que va antes del primer tramo
                tramos[0][0] = max(k0, min(tramos[0][0], k1) - falta)
            elif falta:
                tramos[-1][1] = min(k1, max(tramos[-1][1], k0) + falta)
            pedazos = [max(0, min(z, k1) - max(y, k0)) for y, z in tramos]
            cuadros = math.floor(sum(pedazos) / v)
            for j, (y, z) in enumerate(tramos):
                filtros.append(f"[{ENTRADA}:v]fps={fps_salida},trim=start={y / fps_salida:.6f}:end={z / fps_salida:.6f},setpts=PTS-STARTPTS[sv{i}_{j}]")
            if k == 1:
                filtros.append(f"[sv{i}_0]null[cv_raw{i}]")
            else:
                # Con varios pedazos, si el audio de uno dura más que su imagen, el siguiente empieza después (y el `fps` de
                # abajo repite un cuadro): esos huecos, desde el primer cuadro de cada pedazo. Antes iba aquí el audio,
                # solo para que el `concat` lo midiera; con una pieza muda, FFmpeg 7.0 y 7.1 perdían cuadros (#675).
                huecos, antes = [], 0
                for (a, b), cuenta in zip(segs[:-1], pedazos):
                    antes += cuenta
                    hueco = max(b - a, 0.01) - cuenta / fps_salida
                    if hueco > 1e-6:
                        huecos.append(f"gte(N,{antes})*{hueco:.6f}")
                corre = f",setpts='PTS+({'+'.join(huecos)})/TB'" if huecos else ""
                filtros.append("".join(f"[sv{i}_{j}]" for j in range(k)) + f"concat=n={k}:v=1:a=0{corre}[cv_raw{i}]")
            v_chain = f"[cv_raw{i}]"
            if reversa:
                filtros.append(f"{v_chain}reverse[cv_rev{i}]")
                v_chain = f"[cv_rev{i}]"
            if abs(vel - 1.0) > 0.01:
                filtros.append(f"{v_chain}setpts=PTS/{vel:.4f}[cv{i}]")
            else:
                filtros.append(f"{v_chain}null[cv{i}]")
        if oculto:
            cuadros = fijos
            filtros.append(f"color=c=black:s={ancho}x{alto}:d={max(dv, 0.01):.3f}:r={fps_salida},format=yuv420p[v{i}]")
            return filtros, cuadros, pedazos
        crop_f = ""
        if isinstance(crop_cfg, dict):
            cx = max(0.0, min(0.9, float(crop_cfg.get("x", 0) or 0)))
            cy = max(0.0, min(0.9, float(crop_cfg.get("y", 0) or 0)))
            cw = max(0.1, min(1.0 - cx, float(crop_cfg.get("w", 1) or 1)))
            ch = max(0.1, min(1.0 - cy, float(crop_cfg.get("h", 1) or 1)))
            if cx > 0.005 or cy > 0.005 or cw < 0.995 or ch < 0.995:
                crop_f = f"crop=iw*{cw:.4f}:ih*{ch:.4f}:iw*{cx:.4f}:ih*{cy:.4f},"
        queda = f",tpad=stop_mode=clone:stop={pide - cuadros}" if pide > cuadros else ""
        # Una foto (RGB, o un JPG en BT.601 y rango completo) pasa a YUV con la matriz BT.709 y el rango del video, como la
        # portada: `hacer_tramo` etiqueta BT.709 sin convertir, y con la matriz de por defecto sus colores se corrían.
        a_709, yuv = (":out_color_matrix=bt709:out_range=tv", ",format=yuv420p") if meta.get("imagen") else ("", "")
        filtros.append(f"[cv{i}]{crop_f}scale={ancho}:{alto}:force_original_aspect_ratio=increase{a_709},crop={ancho}:{alto},setsar=1{yuv},fps={fps_salida}{queda}[v_pre{i}]")
        # Color y filtros con soporte de keyframes por fotograma.
        br0 = max(-0.5, min(0.5, float(color_cfg.get("brillo", 0) or 0)))
        ct0 = max(0.5, min(2.0, float(color_cfg.get("contraste", 1) or 1)))
        sa0 = max(0.0, min(2.0, float(color_cfg.get("saturacion", 1) if color_cfg.get("saturacion") is not None else 1)))
        filtro_id = str(color_cfg.get("filtro") or "ninguno")
        inten0 = max(0.0, min(1.0, float(color_cfg.get("intensidad", 0.7 if filtro_id != "ninguno" else 0.0))))
        kf_eq = any(any(k.get(p) is not None for p in ("brillo", "contraste", "saturacion")) for k in kfs)
        kf_int = any(k.get("intensidad") is not None for k in kfs) and filtro_id != "ninguno"
        col_chain: list[str] = []
        if kf_eq:
            br_ex = _kf_expr(kfs, "brillo", br0)
            ct_ex = _kf_expr(kfs, "contraste", ct0)
            sa_ex = _kf_expr(kfs, "saturacion", sa0)
            col_chain.append(f"eq=brightness='{br_ex}':contrast='{ct_ex}':saturation='{sa_ex}':eval=frame")
        elif abs(br0) > 0.005 or abs(ct0 - 1.0) > 0.005 or abs(sa0 - 1.0) > 0.005:
            col_chain.append(f"eq=brightness={br0:.3f}:contrast={ct0:.3f}:saturation={sa0:.3f}")
        cur_v = f"v_pre{i}"
        if col_chain:
            filtros.append(f"[{cur_v}]{','.join(col_chain)}[v_eq{i}]")
            cur_v = f"v_eq{i}"
        if kf_int:
            fx_full = _filtro_visual(filtro_id, 1.0)
            if fx_full:
                int_ex = _kf_expr(kfs, "intensidad", inten0).replace("(t-", "(T-").replace("lt(t,", "lt(T,")
                filtros.append(f"[{cur_v}]split[v_o{i}][v_fi{i}]")
                filtros.append(f"[v_fi{i}]{fx_full}[v_fx{i}]")
                filtros.append(f"[v_o{i}][v_fx{i}]blend=all_expr='A*(1-({int_ex}))+B*({int_ex})'[v_base{i}]")
            else:
                filtros.append(f"[{cur_v}]null[v_base{i}]")
        else:
            fx_s = _filtro_visual(filtro_id, inten0)
            if fx_s:
                filtros.append(f"[{cur_v}]{fx_s}[v_base{i}]")
            else:
                filtros.append(f"[{cur_v}]null[v_base{i}]")

        # La transformación de los keyframes, como la dibuja la vista previa: `translate(x%, y%) scale() rotate()` desde el
        # centro del cuadro, sobre negro, y la opacidad sobre negro (#262). Todo a tamaño fijo, el del cuadro: `scale` con
        # `eval=frame` cambiaba el tamaño a media cadena (FFmpeg 6.1 lo torcía) y `rotate` medía mal su lienzo. Aquí
        # `perspective` lleva las cuatro esquinas a su sitio en una pasada, con movimiento de menos de un píxel; el
        # borde negro de 2 px de `pad` es lo que repite fuera de la imagen. Un clip sin escala, giro, movimiento ni
        # opacidad sale con el mismo grafo que sin keyframes.
        def valores(campo: str, base: float) -> list[float]:
            return [float(k[campo]) if k.get(campo) is not None else base for k in kfs]

        mueve = any(abs(v - b) > 1e-4 for campo, b in (("escala", 1.0), ("x", 0.0), ("y", 0.0), ("rotacion", 0.0))
                    for v in valores(campo, b))
        funde = any(v < 0.9999 for v in valores("opacidad", 1.0))
        cadena = f"[v_base{i}]format=yuv420p"
        if mueve:
            tiempo = f"(in-1)/{fps_salida}"  # `perspective` cuenta los cuadros desde 1
            es_ex = f"max(0.01,{_kf_expr(kfs, 'escala', 1.0, tiempo)})"
            x_ex = _kf_expr(kfs, "x", 0.0, tiempo)
            y_ex = _kf_expr(kfs, "y", 0.0, tiempo)
            a_ex = f"({_kf_expr(kfs, 'rotacion', 0.0, tiempo)})*PI/180"
            cadena += f",{perspectiva_fija(ancho, alto, es_ex, x_ex, y_ex, a_ex)}"
        if funde:
            # La opacidad sobre negro: Y = 16 + op × (Y − 16) y U, V ≈ 128 + op × (U − 128), con `eq` por cuadro. Su luma
            # sale de una tabla de 256 valores, 256 × (c × (Y / 255 − 0,5) + 0,5 + b) truncado, solo si `gamma` no es 1:
            # con 1 usa enteros y el brillo va en pasos de 2,5 niveles. `gamma_weight=0` deja la tabla lineal. Una
            # mezcla con `blend` contra negro da lo mismo, pero evalúa la expresión en cada píxel: 0,4 s por cuadro.
            # Solo en los cuadros donde la opacidad baja de 1, como la mezcla de la intensidad de arriba.
            op = f"clip({_kf_expr(kfs, 'opacidad', 1.0)},0,1)"
            c = f"({op})*255/256"
            cadena += (f",eq=contrast='{c}':saturation='{c}':brightness='(16.5-16*({op}))/256+({op})*255/512-0.5'"
                       f":gamma=1.0001:gamma_weight=0"
                       f":eval=frame:enable='lt({op},0.9999)'")
        filtros.append(f"{cadena}[v{i}]")
        return filtros, cuadros, pedazos

    # Los cuadros de cada pieza con los suyos (sin `pide`): los que medía el `concat` de antes, en el audio.
    propias = [imagen(i, 0) for i in range(n)]
    # Dónde empieza cada pieza en la salida (`arranque`, un cuadro) y cuántos cuadros pide su lugar (`pide`).
    # Con `bordes`, la imagen de cada pieza empieza en el cuadro de la salida donde empieza su audio (el `offset` de su
    # xfade, redondeado como FFmpeg). xfade empieza en el primer cuadro de lo unido que llega a ese punto. Si no hay
    # ninguno, el fundido no empieza nunca y FFmpeg (de 6.1 a 8.0) sigue con la pieza siguiente desde el tiempo 0: lo
    # que viene detrás se pierde y el video se congela (#126). Antes la imagen de cada pieza eran solo los cuadros de su
    # recorte, que pueden ser casi uno menos que su audio, y sin transición elegida el borde solapa 20 ms de audio
    # (`CORTE_SUTIL`) pero al menos un cuadro de imagen: en cada borde la imagen se quedaba más atrás del audio, hasta no
    # llegar al siguiente. Ahora cada pieza da los cuadros que pide su lugar en la salida, hasta el último de su fundido
    # con la siguiente: los de su recorte y, si faltan, los que siguen en su clip. Si el clip ya no tiene más, su último
    # cuadro se queda los que falten (uno o dos) y la imagen no se adelanta al audio.
    # Sin `bordes`, el audio de cada pieza empieza donde acabó el de la anterior o su imagen, lo que dure más (el
    # `concat` lo rellena con silencio), y la imagen de cada pieza empieza en ese punto: el mismo `arranque`.
    arranque = [0]
    funde = [0] * n
    if bordes is not None:
        acc = duras[0]
        for i in range(1, n):
            off = acc - bordes[i - 1][1]
            funde[i - 1] = max(1, _redondo(Fraction(f"{bordes[i - 1][1]:.3f}") * fps_salida))
            arranque.append(_redondo(Fraction(f"{off:.3f}") * fps_salida))
            acc = off + duras[i]
    else:
        inicio = Fraction(0)
        for i in range(1, n):
            inicio += max(Fraction(propias[i - 1][1], fps_salida), Fraction(f"{duras[i - 1]:.6f}"))
            arranque.append(_redondo(inicio * fps_salida))
    video, cuadros, pedazos = [], [], []
    for i in range(n):
        pide = arranque[i + 1] - arranque[i] + funde[i] if i < n - 1 else 0
        filtros, c, cuentas = imagen(i, pide) if pide else propias[i]
        video.append(filtros)
        cuadros.append(c)
        # Los cuadros de cada pedazo que medía el `concat` de la pieza: los de su lugar con transiciones (#126) y los
        # suyos sin ellas, como antes.
        pedazos.append(cuentas if bordes is not None else propias[i][2])
    # Lo que pide el lugar de una pieza solo alarga su final (con los cuadros que siguen en su clip, o el último
    # repetido; al revés, con los de antes, que quedan al final): sus primeros cuadros son los mismos que si pidiera solo
    # los de su fundido de entrada. Con varios pedazos al revés no se puede asegurar, y va la pieza entera.
    cabezas = [video[i] if i == 0 or bordes is None or (len(partes[i]) > 1 and (ajustes(i)[1].get("reversa")))
               else imagen(i, funde[i - 1])[0] for i in range(n)]

    # El audio: cada pieza con sus pedazos, y la cadena acrossfade o el concat de todas; luego las pistas extra.
    # Sin transiciones, cada pieza menos la última llega al menos a los cuadros de su imagen.
    filtros = []
    relleno = [_hasta(propias[i][1], fps_salida) if bordes is None and i < n - 1 else "" for i in range(n)]
    largos = list(duras)  # lo que dura el audio de cada pieza, con el silencio entre sus pedazos
    for i, (c, segs) in enumerate(zip(clips, partes)):
        inp = str(entrada[i])
        cfg, meta, vel, mudo = ajustes(i)
        reversa = bool(meta.get("reversa"))
        d = duras[i]
        fade_in = max(0.0, min(float(cfg.get("fadeIn", 0) or 0), max(d - 0.05, 0.0)))
        fade_out = max(0.0, min(float(cfg.get("fadeOut", 0) or 0), max(d - 0.05, 0.0)))
        vol = max(0.0, min(2.0, float(cfg.get("volumen", 1))))
        # Quieta, o muda (o sin audio, también al separarlo) a otra velocidad: el silencio de su largo.
        if meta.get("congelarEn") is not None or meta.get("imagen") or (abs(vel - 1.0) > 0.01 and (mudo or not hay_audio(c))):
            filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={max(d, 0.01):.3f},asetpts=PTS-STARTPTS[ca{i}]")
        else:
            k = len(segs)
            filtros.extend(audio_pedazo(i, j, a, b, inp, _hasta(pedazos[i][j], fps_salida) if j < k - 1 else "")
                           for j, (a, b) in enumerate(segs))
            filtros.append("".join(f"[sa{i}_{j}]" for j in range(k)) + f"concat=n={k}:v=0:a=1[ca_raw{i}]")
            largos[i] = sum(max(b - a, pedazos[i][j] / fps_salida if j < k - 1 else 0) for j, (a, b) in enumerate(segs)) / vel
            a_chain = f"[ca_raw{i}]"
            if reversa and hay_audio(c) and not mudo:
                filtros.append(f"{a_chain}{AL_REVES}[ca_rev{i}]")
                a_chain = f"[ca_rev{i}]"
            if abs(vel - 1.0) > 0.01:
                at = ",".join(_atempo_chain(vel))
                filtros.append(f"{a_chain}{at}[ca{i}]" if at else f"{a_chain}anull[ca{i}]")
            else:
                filtros.append(f"{a_chain}anull[ca{i}]")
        if hay_audio(c) and not mudo:
            cad = [f"[ca{i}]{LIMPIAR}"] if limpiar_audio else [f"[ca{i}]anull"]
            if abs(vol - 1.0) > 0.001:
                cad.append(f"volume={vol:.3f}")
            if fade_in > 0.01:
                cad.append(f"afade=t=in:st=0:d={fade_in:.3f}")
            fo = fade_out if fade_out > 0.01 else 0.06
            cad.append(f"afade=t=out:st={max(d - fo, 0):.3f}:d={fo:.3f}")
            cad.append("aresample=48000,aformat=channel_layouts=stereo")
            filtros.append(",".join(cad) + f"{relleno[i]}[a{i}]")
        else:
            filtros.append(f"[ca{i}]aresample=48000,aformat=channel_layouts=stereo{relleno[i]}[a{i}]")
    if n == 0:
        # Sin pista principal, el audio de debajo es silencio del largo del proyecto: los extras se mezclan sobre él.
        filtros.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={max(fondo, 0.01):.3f},asetpts=PTS-STARTPTS[a]")
        salida = "[a]"
    elif bordes is None:
        filtros.append("".join(f"[a{i}]" for i in range(n)) + f"concat=n={n}:v=0:a=1[a]")
        salida = "[a]"
    else:
        # `acrossfade`, hasta FFmpeg 7.1, da todo por acabado si el segundo audio llega a su fin antes que el primero (uno
        # al revés, o el mismo clip en otro orden): se perdía lo que faltaba del primero, y 7.0 y 7.1 además se podían
        # quedar colgados (#675). Por eso el segundo sigue en silencio sin fin (`apad`) y lo unido se corta en su largo.
        # A otra velocidad, `atempo` da unas milésimas de más o de menos, y lo siguiente se corría eso respecto a su
        # imagen: con el corte empieza en su sitio.
        ca, acc, sigue = "xa0", duras[0], largos[0]
        filtros.append(f"[a0]apad,atrim=duration={sigue:.6f}[xa0]")
        for i in range(1, n):
            t = bordes[i - 1][1]
            sigue += largos[i] - t
            filtros.append(f"[a{i}]apad[ap{i}]")
            filtros.append(f"[{ca}][ap{i}]acrossfade=d={t:.3f},atrim=duration={sigue:.6f}[xa{i}]")
            ca, acc = f"xa{i}", acc - t + duras[i]
        salida = f"[{ca}]"
    if extras:
        total = fondo if n == 0 else acc if bordes is not None else sum(duras)
        mezcla = [salida]
        rangos_duck = [r for r in (voz_rangos or []) if r[1] > r[0] + 0.05]
        for j, ex in enumerate(extras):
            inp = len(unicos) + j
            ini = max(0.0, float(ex.get("inicio", 0) or 0))
            fin = float(ex.get("fin") or 0)
            # Lo que dura en la salida: su tramo de fuente entre su velocidad (la del clip del que se separó).
            vel_ex = velocidad_de(ex)
            d_ex = max(0.01, (fin - ini) / vel_ex if fin > ini else max(0.01, total - float(ex.get("en", 0) or 0)))
            en = max(0.0, float(ex.get("en", 0) or 0))
            vol = max(0.0, min(2.0, float(ex.get("volumen", 1.0))))
            f_in = max(0.0, min(float(ex.get("fadeIn", 0) or 0), d_ex * 0.9))
            f_out = max(0.0, min(float(ex.get("fadeOut", 0) or 0), d_ex * 0.9))
            factor = factor_ducking(ex, True)
            cad_ex = [f"[{inp}:a]atrim=start={ini:.3f}:end={ini + d_ex * vel_ex:.3f}", "asetpts=PTS-STARTPTS"]
            if ex.get("reversa"):
                # Si el archivo acaba antes que el tramo, su silencio va delante, como en el clip.
                cad_ex.append(f"apad=whole_dur={d_ex * vel_ex:.3f},{AL_REVES}")
            if abs(vel_ex - 1.0) > 0.01:
                cad_ex.extend(_atempo_chain(vel_ex))
            if ex.get("origenClip") and limpiar_audio:
                # El audio separado de un clip se limpia como cuando sonaba enlazado (Spec 15.C); la música, no.
                cad_ex.append(LIMPIAR)
            if f_in > 0.01:
                cad_ex.append(f"afade=t=in:st=0:d={f_in:.3f}")
            if f_out > 0.01:
                cad_ex.append(f"afade=t=out:st={max(d_ex - f_out, 0):.3f}:d={f_out:.3f}")
            if en + d_ex > total + 0.01 and total - en > 0.05:
                # Sigue más allá del final del video: se apaga hasta acabar con él.
                f_fin = min(FUNDIDO_AL_FINAL, (total - en) * 0.9)
                cad_ex.append(f"afade=t=out:st={total - en - f_fin:.3f}:d={f_fin:.3f}")
            delay = int(round(en * 1000))
            if delay > 0:
                cad_ex.append(f"adelay={delay}|{delay}")
            if factor < 1.0 and rangos_duck:
                cond = "+".join(f"between(t,{a0:.3f},{b0:.3f})" for a0, b0 in rangos_duck)
                vol_duck = vol * factor
                cad_ex.append(f"volume='if({cond},{vol_duck:.3f},{vol:.3f})':eval=frame")
            elif abs(vol - 1.0) > 0.001:
                cad_ex.append(f"volume={vol:.3f}")
            cad_ex.append("aresample=48000,aformat=channel_layouts=stereo")
            filtros.append(",".join(cad_ex) + f"[ex{j}]")
            mezcla.append(f"[ex{j}]")
        filtros.append("".join(mezcla) + f"amix=inputs={len(mezcla)}:duration=first:dropout_transition=0:normalize=0,aresample=48000,aformat=channel_layouts=stereo[am]")
        salida = "[am]"
    entradas_audio = [a for c in unicos for a in ("-i", str(c))] + [a for ex in extras for a in ("-i", str(ex["ruta"]))]
    audio = (entradas_audio, ";".join(filtros), salida)
    if n == 0:
        # El fondo negro de un proyecto vacío, como el de un clip oculto: una pieza sin archivo.
        negro = [f"color=c=black:s={ancho}x{alto}:d={max(fondo, 0.01):.3f}:r={fps_salida},format=yuv420p[v0]"]
        cuadros_fondo = math.ceil(Fraction(f"{max(fondo, 0.01):.3f}") * fps_salida)
        return Montaje([None], [negro], [negro], [cuadros_fondo], [0], [0], None, fps_salida, audio, (ancho, alto))
    return Montaje(list(clips), video, cabezas, cuadros, arranque, funde, bordes, fps_salida, audio, (ancho, alto))


def _hasta(cuadros: int, fps: int) -> str:
    """El filtro que alarga un audio con silencio hasta lo que duran `cuadros` cuadros a `fps`, con su coma delante; si ya
    dura más, no lo toca. Es lo que hacía un `concat` con la imagen al lado del audio, que empezaba lo siguiente donde
    acabara el más largo de los dos. Hasta #675 aquí iba una imagen vacía (`color`, `trim`, y lo unido a `nullsink`) solo
    para que el `concat` la midiera, y FFmpeg 7.0 y 7.1 se quedaban colgados o se caían con ella."""
    return f",apad=whole_dur={cuadros / fps:.6f}" if cuadros > 0 else ""


@dataclass
class Tramo:
    """Un pedazo del video: los cuadros [desde, hasta) de la salida, de las piezas `piezas` (y los primeros cuadros de
    `cabeza`, la siguiente, para el fundido con ella). Se hace, se compone y se codifica solo; luego los tramos se juntan
    sin recodificar."""
    desde: int
    hasta: int
    piezas: list[int]
    cabeza: int | None


def tramos(m: Montaje) -> list[Tramo]:
    """El video partido en tramos, uno por pieza: cada uno va desde que acaba el fundido con la anterior hasta que acaba
    el suyo con la siguiente. Así un tramo depende solo de su pieza, de la siguiente (el fundido de salida) y de lo que
    la capa pone en esos cuadros. Si el fundido de salida de una pieza empieza antes de que acabe el de entrada (una pieza
    corta entre dos transiciones largas), esa pieza no puede empezar tramo y va con la anterior."""
    n = len(m.clips)
    out: list[Tramo] = []
    p0 = 0
    while p0 < n:
        desde = m.arranque[p0] + (m.funde[p0 - 1] if p0 else 0)
        p1 = p0
        while p1 < n - 1 and p1 + 1 < n - 1 and m.arranque[p1 + 2] < m.arranque[p1 + 1] + m.funde[p1]:
            p1 += 1
        hasta = m.arranque[p1 + 1] + m.funde[p1] if p1 < n - 1 else m.total
        cabeza = p1 + 1 if p1 < n - 1 and m.funde[p1] else None
        out.append(Tramo(desde, hasta, list(range(p0, p1 + 1)), cabeza))
        p0 = p1 + 1
    return out


# --- Las transiciones nuevas (Spec 22.D1) -------------------------------------------------------------------------
# xfade no tiene Empuje, Zoom, Desenfoque, Giro ni Latigazo, y sus expresiones a mano tardan de 0,5 a 3,5 s por cuadro.
# Una unión con una de ellas se arma aparte (decisión 1 de la Spec 22.D): lo que sale y lo que entra se parten donde
# empieza y acaba la transición, sus cuadros se hacen con filtros de FFmpeg de siempre (`ventana_transicion`) y las tres
# partes se vuelven a juntar (`union_compuesta`). Da los mismos cuadros que xfade en su lugar: la transición va del
# cuadro `arranque` de la que entra y dura `funde` cuadros. En el cuadro k de los F de la transición, el avance es
# u = k / F (el de xfade) y e = curva(u) con la curva elegida (`curva_anim`, las de `CURVAS_ANIM`). Con W × H el cuadro
# y m = min(W, H):
# - Empuje: lo que sale y lo que entra, pegados, se corren round(e × W) píxeles (o × H) hacia `dir`.
# - Latigazo: un Empuje (con curva Pausada si no se elige otra) y desenfoque gaussiano igual en todas direcciones
#   (decisión 9) de σ = 0,04 × fuerza × m × 4e(1 − e): nada al empezar y al acabar, el máximo a la mitad.
# - Zoom: lo que sale crece de 1 a Z = 1 + fuerza, lo que entra baja de Z a 1, y se funden (lo que entra pesa u).
# - Giro: lo que sale gira θ × e y lo que entra viene de −θ × (1 − e), con θ = 180° × fuerza hacia `dir`, cada uno con
#   la escala justa para que no se vean esquinas negras, |cos a| + (lado largo / lado corto) × |sin a|, y se funden.
# - Desenfoque: lo que sale se desenfoca hasta σ = 0,04 × fuerza × m × e, lo que entra viene de σ × (1 − e), y se funden.
# El audio de la unión es el `acrossfade` de siempre.


def dur_transicion(tipo: str, valor) -> float:
    """Lo que dura una transición: su `transicionDur`, o sin él lo de su tipo si es de las 5 nuevas
    (`DURACION_POR_TRANSICION`) y TRANSICION_DUR si es de las de antes: un proyecto viejo exporta igual
    (`duracionTransicion` de shared/recortes.ts)."""
    try:
        v = float(valor or 0)
    except (TypeError, ValueError):
        v = 0.0
    if v > 0:
        return v
    return DURACION_POR_TRANSICION[tipo] if tipo in PARAMS_TRANSICION else TRANSICION_DUR


def params_transicion(tipo: str, crudo) -> dict:
    """Los ajustes de una transición nueva, validados como `normalizarParamsTransicion` y con lo que falte por defecto
    (`PARAMS_TRANSICION`). Las de xfade no llevan ninguno."""
    base = PARAMS_TRANSICION.get(tipo)
    if base is None:
        return {}
    c = crudo if isinstance(crudo, dict) else {}
    out = {k: v for k, v in base.items() if k != "dirs"}
    if c.get("dir") in base.get("dirs", []):
        out["dir"] = c["dir"]
    if c.get("curva") in CURVAS:
        out["curva"] = c["curva"]
    if "fuerza" in base and _es_numero(c.get("fuerza")):
        out["fuerza"] = round(max(0.0, min(1.0, float(c["fuerza"]))), 2)
    return out


def _curva_expr(curva: str, u: str) -> str:
    """`curva_anim` como expresión de FFmpeg de `u`, que va de 0 a menos de 1 en los cuadros de una transición."""
    if curva == "lineal":
        return f"({u})"
    if curva == "pausada":
        return f"if(lt({u},0.5),4*pow({u},3),1-pow(2-2*({u}),3)/2)"
    return f"(1-pow(1-({u}),3))"


def _tiempos(cuales: str, fps: int) -> str:
    """`setpts` para una imagen que ya va a `fps`, sin que pierda su tasa de cuadros: FFmpeg 7.0 y 7.1 la olvidan ahí, y
    un `xfade` detrás no sigue sin ella (#675). El `fps` la repone y deja los mismos cuadros."""
    return f"setpts={cuales},fps={fps}"


def _desenfoque(entra: str, sale: str, nombre: str, sigmas: list[float], fps: int) -> list[str]:
    """`gblur` con su σ de cada cuadro, de `[entra]` a `[sale]`: cada cuadro sale por su lado (`split` y `trim`), con su
    propio `gblur`, y `concat` los vuelve a juntar. Así no depende de en qué orden pase FFmpeg los comandos de `sendcmd` y
    los cuadros, que puede cambiar de una versión a otra. Sin σ, el cuadro pasa tal cual."""
    F = len(sigmas)
    filtros = [f"[{entra}]split={F}{''.join(f'[{nombre}{k}]' for k in range(F))}"]
    for k, s in enumerate(sigmas):
        blur = f",gblur=sigma={s:.4f}:sigmaV={s:.4f}" if s > 0 else ""
        filtros.append(f"[{nombre}{k}]trim=start_frame={k}:end_frame={k + 1},setpts=PTS-STARTPTS{blur}[{nombre}{k}t]")
    filtros.append(f"{''.join(f'[{nombre}{k}t]' for k in range(F))}concat=n={F}:v=1:a=0,settb=1/{fps},{_tiempos('N', fps)}[{sale}]")
    return filtros


def ventana_transicion(tipo: str, p: dict, cuadros: int, ancho: int, alto: int, fps: int, a: str, b: str,
                       sale: str, j: int) -> list[str]:
    """Los cuadros de la transición `tipo` (con sus ajustes `p` ya resueltos), de los `cuadros` de lo que sale (`[a]`) y
    los de lo que entra (`[b]`) a `[sale]`. Las cuentas están arriba; `j` hace únicos los nombres de la unión."""
    F = cuadros
    curva = p["curva"]
    sigma_max = 0.04 * float(p.get("fuerza", 0.0)) * min(ancho, alto)
    filtros = [f"[{a}]format=yuv420p[t{j}a]", f"[{b}]format=yuv420p[t{j}b]"]
    if tipo in ("empuje", "latigazo"):
        d = p["dir"]
        horizontal = d in ("izquierda", "derecha")
        lado = ancho if horizontal else alto
        desp = f"floor({_curva_expr(curva, f'n/{F}')}*{lado}+0.5)"
        # Hacia la izquierda (o arriba) lo que entra va detrás de lo que sale; hacia el otro lado, delante.
        primero, segundo, pos = (f"t{j}a", f"t{j}b", desp) if d in ("izquierda", "arriba") else (f"t{j}b", f"t{j}a", f"{lado}-{desp}")
        lugar = f"x='{pos}':y=0" if horizontal else f"x=0:y='{pos}'"
        pila = f"[{primero}][{segundo}]{'hstack' if horizontal else 'vstack'}=inputs=2,crop={ancho}:{alto}:{lugar}:exact=1"
        if tipo == "empuje":
            filtros.append(f"{pila},format=yuv420p[{sale}]")
            return filtros
        sigmas = [sigma_max * 4 * e * (1 - e) for e in (curva_anim(curva, k / F) for k in range(F))]
        filtros.append(f"{pila}[t{j}p]")
        filtros.extend(_desenfoque(f"t{j}p", f"t{j}d", f"t{j}l", sigmas, fps))
        filtros.append(f"[t{j}d]format=yuv420p[{sale}]")
        return filtros
    if tipo == "desenfoque":
        es = [curva_anim(curva, k / F) for k in range(F)]
        filtros.extend(_desenfoque(f"t{j}a", f"t{j}c", f"t{j}s", [sigma_max * e for e in es], fps))
        filtros.extend(_desenfoque(f"t{j}b", f"t{j}e", f"t{j}r", [sigma_max * (1 - e) for e in es], fps))
    else:
        e = _curva_expr(curva, f"(in-1)/{F}")  # `perspective` cuenta los cuadros desde 1
        if tipo == "zoom":
            z = 1 + float(p["fuerza"])
            lados = [(f"(1+{z - 1:.4f}*{e})", "0"), (f"({z:.4f}-{z - 1:.4f}*{e})", "0")]
        else:  # giro
            theta = math.pi * float(p["fuerza"]) * (1 if p["dir"] == "derecha" else -1)
            largo = max(ancho, alto) / min(ancho, alto)
            angulos = [f"({theta:.6f}*{e})", f"({-theta:.6f}*(1-{e}))"]
            lados = [(f"(abs(cos({g}))+{largo:.6f}*abs(sin({g})))", g) for g in angulos]
        for (escala, angulo), de, a_ in zip(lados, (f"t{j}a", f"t{j}b"), (f"t{j}c", f"t{j}e")):
            filtros.append(f"[{de}]{perspectiva_fija(ancho, alto, escala, '0', '0', angulo)}[{a_}]")
    # Los dos se funden con el `fade` de xfade: lo que entra pesa u en el cuadro k.
    filtros.append(f"[t{j}c][t{j}e]xfade=transition=fade:duration={F / fps:.6f}:offset=0,format=yuv420p[{sale}]")
    return filtros


def union_compuesta(m: Montaje, i: int, acc: str, lado: str, k: int, cabeza: bool, tipo: str, p: dict) -> list[str]:
    """La unión con la pieza i, en el lugar de un xfade y a `[x{i}]`: lo de antes de la transición (`k` cuadros de
    `[acc]`), sus `funde` cuadros (`ventana_transicion`) y lo que sigue de `[lado]`; si `lado` es la cabeza del tramo, ya
    trae solo los cuadros de la transición. El `concat` cuenta el tiempo en microsegundos: vuelve a la base de 1/fps, la
    de un xfade que venga detrás."""
    F = m.funde[i - 1]
    ancho, alto = m.tamano
    filtros, partes = [], []
    if k > 0:
        filtros.append(f"[{acc}]split[x{i}p][x{i}q]")
        filtros.append(f"[x{i}p]trim=end_frame={k}[x{i}a]")
        partes.append(f"[x{i}a]")
        filtros.append(f"[x{i}q]trim=start_frame={k}:end_frame={k + F},{_tiempos('PTS-STARTPTS', m.fps)}[x{i}s]")
    else:
        filtros.append(f"[{acc}]trim=end_frame={F},{_tiempos('PTS-STARTPTS', m.fps)}[x{i}s]")
    entra = lado
    if not cabeza:
        filtros.append(f"[{lado}]split[x{i}r][x{i}t]")
        filtros.append(f"[x{i}r]trim=end_frame={F}[x{i}e]")
        filtros.append(f"[x{i}t]trim=start_frame={F},{_tiempos('PTS-STARTPTS', m.fps)}[x{i}d]")
        entra = f"x{i}e"
    filtros.extend(ventana_transicion(tipo, p, F, ancho, alto, m.fps, f"x{i}s", entra, f"x{i}v", i))
    partes.append(f"[x{i}v]")
    if not cabeza:
        partes.append(f"[x{i}d]")
    filtros.append(f"{''.join(partes)}concat=n={len(partes)}:v=1:a=0,settb=1/{m.fps}[x{i}]")
    return filtros


# La etiqueta de color de lo que sale montado: cambia lo que dicen los cuadros, no sus valores (#283).
BT709 = "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709"


# --- Las imágenes encima del video (Spec 15.J1) -------------------------------------------------------------------
# `imagenes` de `recortes.json`: van sobre el video ya montado de cada tramo (también sobre sus transiciones) y debajo de
# la capa de textos y subtítulos, que se pone después. Los números son los de `cajaDeImagen` de shared/recortes.ts, con la
# que dibuja la vista previa; `server/unir-montaje.test.ts` compara las dos en el MP4.

ANCHO_IMAGEN = 0.5  # `ANCHO_IMAGEN` de shared/recortes.ts
RASTER_MAX = 4096  # el lado más largo al que se escala una imagen antes de moverla


def imagenes_del_doc(lista) -> list[dict]:
    """Las imágenes encima de `recortes.json`, de atrás hacia delante: por `fila` (la de más abajo, delante) y, en la
    misma, como están en la lista (`enOrdenDeDibujo`)."""
    out = [im for im in lista if isinstance(im, dict) and isinstance(im.get("src"), str)
           and _es_numero(im.get("desde")) and _es_numero(im.get("hasta"))] if isinstance(lista, list) else []
    return sorted(out, key=lambda im: im["fila"] if _es_numero(im.get("fila")) else 0)


def medir_imagen(ruta: Path) -> tuple[int, int] | None:
    """El tamaño de una imagen como la ve FFmpeg (una foto girada por su EXIF, ya girada, como en el navegador), o None si
    no se puede abrir. Se decodifica de verdad: un archivo roto se ve aquí y no a mitad del video."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(ruta), "-map", "0:v:0", "-frames:v", "1",
                        "-pix_fmt", "gray", "-c:v", "pgm", "-f", "image2pipe", "pipe:1"], capture_output=True)
    cabecera = re.match(rb"P5\s+(\d+)\s+(\d+)\s", r.stdout)
    return (int(cabecera[1]), int(cabecera[2])) if r.returncode == 0 and cabecera else None


def imagenes_encima(lista: list[dict]) -> list[dict]:
    """`imagenes_del_doc` con la `ruta` y el `tamano` de cada archivo. Uno que falta, que no se abre o que está fuera del
    proyecto para el export, con el nombre de su imagen."""
    out = []
    for im in lista:
        quien = f"La imagen «{im.get('nombre') or im.get('id') or im['src']}»"
        ruta = (PROYECTO / im["src"]).resolve()
        if not ruta.is_relative_to(PROYECTO):
            sys.exit(f"{quien} está fuera del proyecto: {im['src']}")
        if not ruta.is_file():
            sys.exit(f"{quien} no se encuentra: falta {im['src']}. Vuelve a ponerla en el proyecto o quítala del video.")
        tamano = medir_imagen(ruta) if es_imagen(ruta) else None
        if tamano is None:
            sys.exit(f"{quien} no se puede abrir: {im['src']} está dañada o no es una imagen. Cámbiala o quítala del video.")
        out.append({**im, "ruta": ruta, "tamano": tamano})
    return out


def _limites(kfs: list[dict], campo: str, defecto: float) -> tuple[float, float]:
    """Entre qué valores se mueve un campo de los keyframes: cada curva va de un keyframe al otro sin pasarse."""
    vals = [float(k[campo]) if k.get(campo) is not None else defecto
            for k in kfs if not k.get("grupo") or k.get(campo) is not None]
    return (min(vals), max(vals)) if vals else (defecto, defecto)


def filtro_imagen(im: dict, k: int, entrada: int, marco: tuple[int, int], fps: int, desde: int, cuadros: int,
                  local: float) -> tuple[list[str], int, int] | None:
    """Los filtros de una imagen encima, de su archivo (`[{entrada}:v]`) a `[im{k}]`: `cuadros` cuadros con transparencia,
    del `desde` del tramo en adelante, y dónde va su esquina en el cuadro. `local` es el segundo de la imagen en el primero
    de ellos. None si en todos cae fuera del cuadro.

    La imagen se escala una vez y `perspective` lleva sus cuatro esquinas a su sitio, con menos de un píxel de error. Solo
    trabaja en la parte del cuadro por la que pasa la imagen. Va con el color ya multiplicado por la transparencia, con
    un borde transparente: así los bordes salen limpios, como en el navegador."""
    def campo(c: str, defecto: float) -> float:
        return float(im[c]) if _es_numero(im.get(c)) else defecto

    marco_w, marco_h = marco
    dur = float(im["hasta"]) - float(im["desde"])
    kfs = anclar_keyframes([q for q in im.get("keyframes") or [] if isinstance(q, dict) and _es_numero(q.get("t"))], dur)
    ancho = campo("ancho", ANCHO_IMAGEN) * marco_w
    alto = campo("alto", 0) * marco_h or ancho * im["tamano"][1] / im["tamano"][0]
    x, y, giro, opacidad = campo("x", 0.5), campo("y", 0.5), campo("rotacion", 0), campo("opacidad", 1)
    lx, ly, le, lr, lo = (_limites(kfs, c, d) for c, d in (("x", 0), ("y", 0), ("escala", 1), ("rotacion", 0), ("opacidad", 1)))

    # Cuánto ocupa a cada lado de su centro, con su escala mayor: la caja del giro, o su diagonal si gira en el tiempo.
    if lr[0] == lr[1]:
        c, s = abs(math.cos(math.radians(giro + lr[0]))), abs(math.sin(math.radians(giro + lr[0])))
        medio_x, medio_y = (ancho * c + alto * s) / 2 * le[1], (ancho * s + alto * c) / 2 * le[1]
    else:
        medio_x = medio_y = math.hypot(ancho, alto) / 2 * le[1]

    def tramo(centro: float, lim: tuple[float, float], medio: float, lado: int) -> tuple[int, int]:
        """La parte del cuadro por la que pasa, en píxeles pares (`overlay` pone el color de dos en dos)."""
        a = math.floor((centro + lim[0]) * lado - medio) - 2
        b = math.ceil((centro + lim[1]) * lado + medio) + 2
        return max(0, a // 2 * 2), min(lado, (b + 1) // 2 * 2)

    (x0, x1), (y0, y1) = tramo(x, lx, medio_x, marco_w), tramo(y, ly, medio_y, marco_h)
    if x1 <= x0 or y1 <= y0:
        return None
    rw, rh = (max(1, min(RASTER_MAX, round(v * le[1]))) for v in (ancho, alto))
    lienzo_w, lienzo_h = max(x1 - x0, rw + 4), max(y1 - y0, rh + 4)

    quieta = all(a == b for a, b in (lx, ly, le, lr))
    seg = f"((in-1)/{fps}+{local:.6f})"  # `perspective` cuenta los cuadros desde 1
    # Sin comas en las expresiones de un valor fijo: `_kf_expr` da un número si los keyframes no cambian ese campo.
    mx, my, esc, rot = (f"{lim[0]:.6f}" if lim[0] == lim[1] else f"({_kf_expr(kfs, c, d, seg)})"
                        for lim, c, d in ((lx, "x", 0), (ly, "y", 0), (le, "escala", 1), (lr, "rotacion", 0)))
    ang = f"(({giro:.4f}+{rot})*PI/180)"
    esquinas = []
    for n, (u, v) in enumerate(((0, 0), (lienzo_w, 0), (0, lienzo_h), (lienzo_w, lienzo_h))):
        # La esquina del lienzo, desde el centro de la imagen y a su tamaño. `perspective` cuenta en el centro de cada
        # píxel: de ahí los medios.
        px, py = (u + 0.5 - 2 - rw / 2) * ancho / rw, (v + 0.5 - 2 - rh / 2) * alto / rh
        esquinas.append(f"x{n}='({x:.6f}+{mx})*{marco_w}-{x0 + 0.5}+{esc}*({px:.4f}*cos({ang})-({py:.4f})*sin({ang}))'")
        esquinas.append(f"y{n}='({y:.6f}+{my})*{marco_h}-{y0 + 0.5}+{esc}*({px:.4f}*sin({ang})+({py:.4f})*cos({ang}))'")
    repetir = f",loop=loop={cuadros - 1}:size=1:start=0"
    cadena = (f"[{entrada}:v]trim=end_frame=1,format=gbrap,premultiply=inplace=1,scale={rw}:{rh},setsar=1,"
              f"pad={lienzo_w}:{lienzo_h}:2:2:color=black@0{'' if quieta else repetir},"
              f"perspective={':'.join(esquinas)}:sense=destination:eval={'init' if quieta else 'frame'}"
              f":interpolation=linear,crop={x1 - x0}:{y1 - y0}:0:0:exact=1,unpremultiply=inplace=1,"
              f"scale=out_color_matrix=bt709:out_range=tv,format=yuva420p{repetir if quieta else ''}")
    tiempos = f"{BT709},settb=1/{fps},setpts=N+{desde}"

    # La opacidad de cada cuadro: la suya, la de sus keyframes y sus fundidos.
    seg = f"(n/{fps}+{local:.6f})"
    partes = [f"{opacidad:.4f}"] if opacidad != 1 else []
    if lo != (1, 1):
        partes.append(f"({_kf_expr(kfs, 'opacidad', 1.0, seg)})")
    for largo, pasado in ((campo("fadeIn", 0), seg), (campo("fadeOut", 0), f"({dur:.4f}-{seg})")):
        if largo > 0:
            partes.append(f"min(1,max(0,{pasado}/{min(largo, dur):.4f}))")
    if not partes:
        return [f"{cadena},{tiempos}[im{k}]"], x0, y0
    op = "*".join(partes)
    # `eq` con `gamma=1.0001` y `gamma_weight=0`: su tabla exacta, como en la opacidad de un clip (`unir`).
    return [f"{cadena}[im{k}a]", f"[im{k}a]split[im{k}c][im{k}d]",
            f"[im{k}d]alphaextract,format=gray,eq=contrast='{op}':brightness='({op}-1)/2':gamma=1.0001:gamma_weight=0"
            f":eval=frame[im{k}e]",
            f"[im{k}c][im{k}e]alphamerge,{tiempos}[im{k}]"], x0, y0


def poner_imagenes(m: Montaje, t: Tramo, entradas: list[Path]) -> list[str]:
    """Los filtros que ponen sobre `[vt]` las imágenes que se ven en el tramo `t`, y lo dejan otra vez en `[vt]`; añade sus
    archivos a `entradas`. Sin ninguna, ninguno: el tramo queda como estaba. Los tiempos van contados desde el tramo, para
    que uno que solo cambió de lugar junto con sus imágenes siga siendo el mismo."""
    capas = []
    for im in m.imagenes:
        # Los cuadros n con desde <= n / fps < hasta, como `cajaDeImagen`.
        a, b = tramo_encima(im, m.fps)
        a, b = max(t.desde, a), min(t.hasta, b)
        if b <= a:
            continue
        entrada = entradas.index(im["ruta"]) if im["ruta"] in entradas else len(entradas)
        capa = filtro_imagen(im, len(capas), entrada, m.tamano, m.fps, a - t.desde, b - a, a / m.fps - float(im["desde"]))
        if capa is None:
            continue
        if entrada == len(entradas):
            entradas.append(im["ruta"])
        capas.append(capa)
    if not capas:
        return []
    # Las dos entradas de `overlay`, con la misma etiqueta de color: desde FFmpeg 8 convertiría una de las dos (#283).
    filtros = [f"[vt]{BT709},settb=1/{m.fps},setpts=N[imv0]"]
    for k, (cadenas, x, y) in enumerate(capas):
        sale = "vt" if k == len(capas) - 1 else f"imv{k + 1}"
        filtros += [*cadenas, f"[imv{k}][im{k}]overlay=x={x}:y={y}:eof_action=pass[{sale}]"]
    return filtros


# --- Los efectos encima del video (Spec 15.K1) --------------------------------------------------------------------
# `efectos` de `recortes.json`: van sobre las imágenes encima y debajo de la capa de textos y subtítulos. Un efecto es un
# color y, en cada cuadro, cuánto tapa cada píxel. Eso lo dibuja `efectos.mjs` con `mascaraDeEfecto`
# (`fx/src/mascaras.mjs`), la misma cuenta de la vista previa, en un video gris sin pérdida que FFmpeg pone encima: solo
# los cuadros distintos, así una viñeta o unas barras de varios minutos son uno o unos pocos. Aquí no hay ninguna fórmula.

EFECTOS_JS = BASE / "efectos.mjs"
MASCARAS_JS = SKILL / "fx" / "src" / "mascaras.mjs"


def efectos_del_doc(lista) -> list[dict]:
    """Los efectos encima de `recortes.json`, de atrás hacia delante, como `imagenes_del_doc`."""
    out = [ef for ef in lista if isinstance(ef, dict) and isinstance(ef.get("tipo"), str)
           and _es_numero(ef.get("desde")) and _es_numero(ef.get("hasta"))] if isinstance(lista, list) else []
    return sorted(out, key=lambda ef: ef["fila"] if _es_numero(ef.get("fila")) else 0)


def tramo_encima(que: dict, fps: int) -> tuple[int, int]:
    """Los cuadros [a, b) de la salida en que se ve una imagen o un efecto encima: desde <= n / fps < hasta."""
    a, b = (math.ceil(float(que[k]) * fps - 1e-4) for k in ("desde", "hasta"))
    return max(0, a), b


@contextmanager
def carpeta_de_mascaras() -> Iterator[Path]:
    """Dónde van las máscaras de este export: una carpeta temporal, nunca el proyecto, que se borra al acabar, también con
    un error. Se crea con la primera (`pintar_mascaras`). El Editor dice cuál en `HERMIT_EFECTOS` y la borra también él: a
    uno cancelado se le mata y no llega a borrar nada (`server/recortes.ts`)."""
    carpeta = Path(os.environ.get("HERMIT_EFECTOS") or Path(tempfile.gettempdir()) / f"hermit-efectos-{uuid.uuid4()}")
    try:
        yield carpeta
    finally:
        shutil.rmtree(carpeta, ignore_errors=True)


def _efectos_js(paso: str, pedido: dict) -> subprocess.Popen:
    p = subprocess.Popen(["node", str(EFECTOS_JS), paso], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    assert p.stdin is not None
    with p.stdin:
        p.stdin.write(json.dumps(pedido).encode("utf-8"))
    return p


def efectos_encima(lista: list[dict], m: Montaje, carpeta: Path) -> list[dict]:
    """`efectos_del_doc` con la `receta` de su máscara y la `ruta` que tendrá en `carpeta` (la dibuja `pintar_mascaras`);
    los que no caen en el video, fuera. Su nombre es la clave de lo que la decide: entra en la de cada tramo sin dibujarla."""
    vistos = []
    for ef in lista:
        a, b = tramo_encima(ef, m.fps)
        if min(b, m.total) > a:
            vistos.append({**ef, "cuadro": a, "cuadros": min(b, m.total) - a})
    if not vistos:
        return []

    plan = _efectos_js("plan", {"fps": m.fps, "efectos": [
        {"tipo": ef["tipo"], "params": ef.get("params"), "local": ef["cuadro"] / m.fps - float(ef["desde"]),
         "dur": float(ef["hasta"]) - float(ef["desde"]), "cuadros": ef["cuadros"]} for ef in vistos]})
    assert plan.stdout is not None
    with vigilar([plan], carpeta), plan.stdout:
        dicho = plan.stdout.read()
        plan.wait()
    if plan.returncode != 0:
        raise subprocess.CalledProcessError(plan.returncode, "efectos.mjs plan")

    ancho, alto = m.tamano
    codigo = _huella(MASCARAS_JS)
    out = []
    for ef, receta in zip(vistos, json.loads(dicho)):
        if receta is None:
            continue
        # El color no está en la máscara: dos efectos que solo cambian en él la comparten.
        forma = {k: v for k, v in receta.items() if k != "color"}
        forma["params"] = {k: v for k, v in receta["params"].items() if k != "color"}
        out.append({**ef, "receta": receta, "ruta": carpeta / f"{_clave('efecto', forma, ancho, alto, m.fps, codigo)}.mkv"})
    return out


def pintar_mascaras(m: Montaje, entradas: set[Path], hilos: int) -> None:
    """Dibuja las máscaras de `m.efectos` que están en `entradas` (las de los tramos que se van a hacer) y aún no existen,
    de `hilos` en `hilos`, al tamaño y los fps de la salida."""
    faltan = {ef["ruta"]: ef["receta"] for ef in m.efectos if ef["ruta"] in entradas and not ef["ruta"].exists()}
    if not faltan:
        return
    desde = time.perf_counter()
    ancho, alto = m.tamano

    def pintar(ruta: Path) -> None:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        tmp = ruta.with_name(f"_{ruta.name}")
        dibuja = _efectos_js("pintar", {"fps": m.fps, "ancho": ancho, "alto": alto, "receta": faltan[ruta]})
        # Todos sus cuadros son clave: un tramo puede empezar en cualquiera.
        graba = subprocess.Popen(["ffmpeg", "-nostdin", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "gray",
                                  "-s", f"{ancho}x{alto}", "-r", str(m.fps), "-i", "pipe:0", "-c:v", "ffv1", "-g", "1",
                                  "-slices", "4", str(tmp)], stdin=dibuja.stdout)
        assert dibuja.stdout is not None
        dibuja.stdout.close()
        with vigilar([dibuja, graba], tmp):
            graba.wait()
            dibuja.wait()
        if dibuja.returncode != 0 or graba.returncode != 0:
            # No es un fallo del encoder: con otro volvería a pasar.
            raise SystemExit(f"No se pudo dibujar el efecto «{faltan[ruta]['tipo']}».")
        os.replace(tmp, ruta)

    with ThreadPoolExecutor(max_workers=max(1, hilos)) as pool:
        list(pool.map(pintar, faltan))
    _etapa("Efectos", desde)


def poner_efectos(m: Montaje, t: Tramo, entradas: list[Path]) -> list[str]:
    """Los filtros que ponen sobre `[vt]` los efectos que se ven en el tramo `t`, y lo dejan otra vez en `[vt]`; añade sus
    máscaras a `entradas`. Sin ninguno, ninguno, como `poner_imagenes`."""
    capas = []
    for ef in m.efectos:
        a, b = max(t.desde, ef["cuadro"]), min(t.hasta, ef["cuadro"] + ef["cuadros"])
        if b <= a:
            continue
        receta = ef["receta"]
        # Su primer cuadro aquí: en un ciclo, el de su vuelta (`hacer_tramo` lo lee en bucle); si ya no cambia, el último.
        pasados = a - ef["cuadro"]
        primero = pasados % receta["cuadros"] if receta["repite"] else min(pasados, receta["cuadros"] - 1)
        cuantos = b - a if receta["repite"] else min(b - a, receta["cuadros"] - primero)
        if ef["ruta"] not in entradas:
            entradas.append(ef["ruta"])
        capas.append((entradas.index(ef["ruta"]), receta["color"], primero, cuantos, a - t.desde, b - a))
    if not capas:
        return []
    ancho, alto = m.tamano
    tiempos = f"settb=1/{m.fps},setpts=N"
    # Las dos entradas de `overlay`, con la misma etiqueta de color, como en `poner_imagenes`.
    filtros = [f"[vt]{BT709},{tiempos}[efv0]"]
    for k, (entrada, color, primero, cuantos, lugar, dura) in enumerate(capas):
        # El color se hace una vez y se repite; un efecto que ya no cambia repite su último cuadro ya armado.
        repetir = f",loop=loop={cuantos - 1}:size=1:start=0" if cuantos > 1 else ""
        quieto = f",tpad=stop={dura - cuantos}:stop_mode=clone" if dura > cuantos else ""
        sale = "vt" if k == len(capas) - 1 else f"efv{k + 1}"
        filtros += [
            f"color=c=0x{color[1:]}:s={ancho}x{alto}:r={m.fps},trim=end_frame=1,format=gbrp,"
            f"scale=out_color_matrix=bt709:out_range=tv,format=yuv420p{repetir},{tiempos}[efc{k}]",
            f"[{entrada}:v]trim=start_frame={primero}:end_frame={primero + cuantos},format=gray,{tiempos}[efm{k}]",
            f"[efc{k}][efm{k}]alphamerge{quieto},{BT709},{tiempos}+{lugar}[ef{k}]",
            f"[efv{k}][ef{k}]overlay=eof_action=pass[{sale}]",
        ]
    return filtros


def grafo_tramo(m: Montaje, t: Tramo) -> tuple[list[Path], str]:
    """Las entradas de FFmpeg y el grafo que da la imagen del tramo `t` (a `[vt]`, desde su tiempo 0): las mismas cadenas
    de cada pieza y los mismos fundidos que en la cadena entera, con sus tiempos contados desde la primera pieza del
    tramo. Un fundido solo mezcla dos cuadros de sus dos piezas y su avance va desde que empieza: da lo mismo aquí.

    Donde se une una foto o hay una transición nueva, cada pieza entra ya etiquetada BT.709: desde FFmpeg 8, un filtro
    con dos entradas de etiqueta distinta (un clip sin ella y otro con ella, o una foto) convierte una de las dos, y sus
    colores cambiaban solo en ese tramo. Las demás uniones de clips llevan el grafo de siempre."""
    ps = t.piezas + ([t.cabeza] if t.cabeza is not None else [])
    entradas: list[Path] = []
    for i in ps:
        c = m.clips[i]
        if c is not None and c not in entradas:
            entradas.append(c)
    filtros = []
    for i in ps:
        c = m.clips[i]
        filtros.extend(f.replace(ENTRADA, str(entradas.index(c)) if c is not None else ENTRADA)
                       for f in (m.cabezas[i] if i == t.cabeza else m.video[i]))
    p0 = t.piezas[0]
    pieza = "v"
    if m.bordes is not None and len(ps) > 1 and (any(es_imagen(e) for e in entradas)
                                                 or any(m.bordes[i - 1][0] in PARAMS_TRANSICION for i in ps[1:])):
        pieza = "vb"
        filtros.extend(f"[v{i}]{BT709}[vb{i}]" for i in ps)
    acc = f"{pieza}{p0}"
    for i in ps[1:]:
        lado = f"{pieza}{i}"
        if i == t.cabeza:
            # De la siguiente solo hacen falta los cuadros del fundido: FFmpeg deja de leerla al tenerlos.
            filtros.append(f"[{lado}]trim=end_frame={m.funde[i - 1]}[vc{i}]")
            lado = f"vc{i}"
        if m.bordes is not None:
            tipo, dur, ajustes = m.bordes[i - 1]
            if tipo in PARAMS_TRANSICION:
                filtros.extend(union_compuesta(m, i, acc, lado, m.arranque[i] - m.arranque[p0], i == t.cabeza, tipo, ajustes))
            else:
                filtros.append(f"[{acc}][{lado}]xfade=transition={tipo}:duration={dur:.3f}:offset={(m.arranque[i] - m.arranque[p0]) / m.fps:.6f}[x{i}]")
            acc = f"x{i}"
    filtros.append(f"[{acc}]trim=start_frame={t.desde - m.arranque[p0]}:end_frame={t.hasta - m.arranque[p0]},setpts=PTS-STARTPTS[vt]")
    filtros.extend(poner_imagenes(m, t, entradas))
    filtros.extend(poner_efectos(m, t, entradas))
    return entradas, ";".join(filtros)


# La caché del export por tramos (Spec 21.D), en `revision/cache/` del proyecto: el video de cada tramo ya codificado
# (`<clave>.mp4`), el audio ya masterizado y en AAC (`<clave>.m4a`) y lo que oyó Whisper en cada clip (`whisper.json`).
# La clave de cada cosa es un hash de todo lo que la define (`_clave`); `indice.json` guarda el tamaño y el SHA-256 de
# cada archivo, y uno que no está o no cuadra se rehace. Tras un export que acaba bien solo queda lo que ese export usó:
# la caché ocupa lo que el video y el audio que deja, y nunca crece. `--sin-cache` no reutiliza nada y la rehace entera.
CACHE = "cache"
INDICE = "indice.json"


def _clave(*partes) -> str:
    h = hashlib.sha256()
    for p in partes:
        datos = json.dumps(p, ensure_ascii=False, sort_keys=True).encode("utf-8")
        h.update(f"{len(datos)}\0".encode("utf-8"))
        h.update(datos)
    return h.hexdigest()


def _sha256(ruta: Path) -> str:
    h = hashlib.sha256()
    with ruta.open("rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()


@functools.cache
def version_ffmpeg() -> str:
    """Lo que dice `ffmpeg -version` (versión, compilación y bibliotecas): otro FFmpeg puede dar otros cuadros."""
    r = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True)
    return hashlib.sha256(r.stdout.encode("utf-8")).hexdigest()


class Cache:
    """Los archivos de `revision/cache/` que este export ya tiene y los que hace."""

    def __init__(self, carpeta: Path, sin_cache: bool):
        self.carpeta = carpeta
        self.sin_cache = sin_cache
        carpeta.mkdir(parents=True, exist_ok=True)
        try:
            self.indice: dict = json.loads((carpeta / INDICE).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.indice = {}
        # Los tramos se guardan desde varios hilos (y el audio desde otro): el índice se toca de uno en uno.
        self._candado = threading.RLock()

    def ruta(self, nombre: str) -> Path:
        return self.carpeta / nombre

    def anterior(self, tipo: str, lugar: int) -> dict | None:
        """Las huellas de las partes de la clave del `tipo` que el último export guardó en `lugar`, si las apuntó."""
        for dato in self.indice.values():
            if isinstance(dato, dict) and dato.get("tipo") == tipo and dato.get("lugar") == lugar:
                return dato.get("partes")
        return None

    def apuntar(self, nombre: str, tipo: str, lugar: int, partes: dict[str, str]) -> None:
        """Junto a un archivo de la caché, qué es, dónde va y la huella de cada parte de su clave."""
        with self._candado:
            if isinstance(self.indice.get(nombre), dict):
                self.indice[nombre].update({"tipo": tipo, "lugar": lugar, "partes": partes})

    def tiene(self, nombre: str) -> bool:
        """Si `nombre` está y es el que se guardó (mismo tamaño y SHA-256). Uno dañado o a medias se rehace."""
        if self.sin_cache:
            return False
        dato = self.indice.get(nombre)
        f = self.carpeta / nombre
        try:
            ok = isinstance(dato, dict) and f.stat().st_size == dato.get("tamano") and _sha256(f) == dato.get("sha256")
        except OSError:
            ok = False
        return ok

    def guardar(self, tmp: Path, nombre: str, tipo: str, lugar: int, partes: dict[str, str]) -> Path:
        """Pone `tmp` (ya completo) en la caché como `nombre`, lo apunta y escribe el índice al momento: si el export se
        cancela o se corta después, el siguiente reutiliza lo que ya quedó hecho (Spec 21.E). Lo que sigue en el índice
        de antes no se toca hasta `limpiar`."""
        destino = self.carpeta / nombre
        os.replace(tmp, destino)
        dato = {"tamano": destino.stat().st_size, "sha256": _sha256(destino)}
        with self._candado:
            self.indice[nombre] = dato
            self.apuntar(nombre, tipo, lugar, partes)
            self.escribir_indice()
        return destino

    def escribir_indice(self) -> None:
        with self._candado:
            guardar_json(self.carpeta / INDICE, self.indice, indent=None, salto=False)

    def limpiar(self, usados: set[str]) -> None:
        """Tras un export que acabó bien: se borra todo lo que no está en el MP4 que dejó (`usados`: tramos y audios de
        antes, restos de uno cortado, lo que hizo el encoder de hardware antes de fallar) y el índice queda con lo que
        hay."""
        conservar = set(usados) | {INDICE, WHISPER}
        for f in self.carpeta.iterdir():
            if f.name not in conservar:
                if f.is_dir():
                    shutil.rmtree(f, ignore_errors=True)
                else:
                    f.unlink(missing_ok=True)
        self.indice = {k: v for k, v in self.indice.items() if k in usados}
        self.escribir_indice()


WHISPER = "whisper.json"


class Whisper:
    """Lo que oyó Whisper en cada clip, guardado en la caché (`whisper.json`) por la clave del clip y de Whisper: el
    clip (`_huella`), el código de sus procesos, sus modelos (por nombre, tamaño y fecha: pesan gigas) y su Python. Solo
    quedan los clips de este export."""

    def __init__(self, cache: Cache, procesos: Path, modelos: Path, python):
        self.cache = cache
        self.procesos, self.modelos, self.python = procesos, modelos, python
        self.base = ""
        try:
            self.antes = {} if cache.sin_cache else json.loads(cache.ruta(WHISPER).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            self.antes = {}
        self.ahora: dict = {}

    def de(self, clip: Path, transcribir) -> tuple[list[dict], bool]:
        if not self.base:  # la primera vez que hace falta: sin clips que transcribir no se busca el Python de Hermit
            python = self.python()
            modelos = sorted((f.relative_to(self.modelos).as_posix(), f.stat().st_size, f.stat().st_mtime_ns)
                             for f in self.modelos.rglob("*") if f.is_file()) if self.modelos.is_dir() else []
            self.base = _clave("whisper-21D", _huellas(self.procesos), modelos, str(python), _huella(python))
        clave = _clave(self.base, str(clip), _huella(clip))
        guardado = self.antes.get(clave)
        if isinstance(guardado, list):
            self.ahora[clave] = guardado
            return guardado, True
        self.ahora[clave] = transcribir(clip).get("segmentos", [])
        return self.ahora[clave], False

    def guardar(self) -> None:
        guardar_json(self.cache.ruta(WHISPER), self.ahora, indent=None, salto=False)


def capa_paquetes(capa: Path) -> tuple[dict, list[tuple[bool, str]]]:
    """Lo que hace falta para saber qué cuadros de la capa (`overlays.mov`) caen en un tramo sin decodificarla: su formato
    y, de cada paquete, si es clave y su SHA-256. La capa (QuickTime Animation) guarda en cada cuadro lo que cambia del
    anterior, con uno clave cada pocos: los cuadros de un tramo salen de los paquetes desde el clave anterior."""
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=codec_name,width,height,pix_fmt,time_base,r_frame_rate:packet=flags,data_hash",
                        "-show_data_hash", "sha256", "-of", "json", str(capa)], capture_output=True, text=True, check=True)
    datos = json.loads(r.stdout)
    paquetes = [("K" in p.get("flags", ""), p.get("data_hash", "")) for p in datos.get("packets", [])]
    return (datos.get("streams") or [{}])[0], paquetes


def clave_tramo(m: Montaje, t: Tramo, entradas: list[Path], grafo: str, composicion: dict, codificar: list[str],
                capa: tuple[dict, list[tuple[bool, str]]] | None) -> tuple[str, dict[str, str]]:
    """La clave del video de un tramo: todo lo que decide sus bytes. El grafo de su imagen (los filtros de sus piezas, sus
    fundidos y sus cuadros, contados desde el tramo: un tramo igual que solo cambió de lugar es el mismo), cada entrada
    (`_huella`; una máscara, su nombre, que ya es su clave), lo que se le pone encima y cómo se codifica, el FFmpeg y los
    scripts. De la capa entran los paquetes de sus cuadros (desde el clave anterior). Devuelve también la
    huella de cada parte, por nombre: si el tramo de ese lugar se rehace, se dice qué parte cambió (`hacer_video`)."""
    capa_tramo: dict = {}
    if capa is not None:
        formato, paquetes = capa
        ini = max(0, t.desde - 3)
        k0 = max((k for k in range(min(ini, len(paquetes) - 1) + 1) if paquetes[k][0]), default=0)
        fin = min(len(paquetes), t.hasta + 2)
        capa_tramo = {"formato": formato, "paquetes": paquetes[k0:fin], "desde_clave": t.desde - k0}
    mascaras = {ef["ruta"] for ef in m.efectos}
    partes = {
        "version": "tramo-22B", "ffmpeg": version_ffmpeg(), "scripts": _huellas(BASE), "grafo": grafo,
        "entradas": [e.name if e in mascaras else (str(e), _huella(e)) for e in entradas], "cuadros": t.hasta - t.desde, "capa": capa_tramo,
        "composicion": composicion, "codificar": codificar,
    }
    huellas = {k: _clave(v)[:16] for k, v in partes.items()}
    return _clave(*partes.values()), huellas


def _que_cambio(antes: dict | None, ahora: dict[str, str]) -> str:
    """Qué partes de la clave cambiaron desde el tramo que estaba en ese lugar (solo sus nombres, sin rutas)."""
    if not isinstance(antes, dict):
        return "nuevo"
    cambio = [k for k, v in ahora.items() if antes.get(k) != v]
    return f"cambió: {', '.join(cambio)}" if cambio else "el de la caché estaba dañado o faltaba"


# Lo más largo que va un grafo en la línea de comandos: Windows no admite más de 32.767 caracteres en total (Linux, 128 KB
# por argumento), y unas pocas imágenes o clips con keyframes los pasan. Uno más largo va en un archivo.
GRAFO_EN_LINEA = 16_000


def pasar_grafo(grafo: str, archivo: Path) -> list[str]:
    """Los argumentos con los que FFmpeg recibe un grafo: en la línea de comandos, como siempre, o escrito en `archivo` si
    es largo. Desde FFmpeg 7 eso es `-/filter_complex`; antes, `-filter_complex_script`."""
    if len(grafo) <= GRAFO_EN_LINEA:
        return ["-filter_complex", grafo]
    archivo.write_text(grafo, encoding="utf-8", newline="\n")
    dice = subprocess.run(["ffmpeg", "-version"], capture_output=True, text=True).stdout
    version = re.match(r"ffmpeg version n?(\d+)\.", dice)
    return ["-filter_complex_script" if version and int(version[1]) < 7 else "-/filter_complex", str(archivo)]


# Los renglones que se guardan de lo que escribe un FFmpeg, para decirlos si falla.
RENGLONES = 8


def _oir(p: subprocess.Popen) -> tuple[threading.Thread, deque[str]]:
    """Pasa al registro lo que `p` escribe en su salida de errores, según sale, y guarda sus últimos renglones."""
    dicho: deque[str] = deque(maxlen=RENGLONES)

    def lee() -> None:
        assert p.stderr is not None
        with p.stderr:
            for crudo in p.stderr:
                renglon = crudo.decode("utf-8", "replace").rstrip()
                if renglon:
                    dicho.append(renglon)
                    with _SALIDA:
                        sys.stderr.write(renglon + "\n")
                        sys.stderr.flush()

    hilo = threading.Thread(target=lee, daemon=True)
    hilo.start()
    return hilo, dicho


def _como_acabo(quien: str, codigo: int, dicho: deque[str]) -> str:
    """Una línea con el código de un FFmpeg y lo último que escribió, o que no escribió nada: uno que cierran desde fuera
    no escribe, y en Windows acaba con 1. Windows da los códigos negativos de FFmpeg sin signo: se dicen con él."""
    if codigo >= 1 << 31:
        codigo -= 1 << 32
    return f"  {quien}: acabó con {codigo}" + ("".join(f"\n    {x}" for x in dicho) if dicho else " y no escribió nada")


def hacer_tramo(m: Montaje, t: Tramo, entradas: list[Path], grafo: str, capa: Path | None, filtro: list[str],
                codificar: list[str], destino: Path, cwd: Path, al_avanzar=None) -> None:
    """El video de un tramo, codificado solo, en `destino` (sin audio). Un FFmpeg monta su imagen y la pasa sin pérdida
    (Ut Video en Matroska) por una tubería a otro, que pone encima la capa de subtítulos (`capa`, o el `filtro` ASS) y la
    codifica con `codificar`. Los cuadros llevan sus tiempos de la salida entera. Matroska los guarda en milésimas (31/30
    s queda en 1,033), así que antes de superponer, el video y la capa vuelven a la base de `1/fps` (`settb` redondea
    al cuadro más cercano). Sin eso, `overlay` tomaba el cuadro anterior de la capa en 2 de cada 3 cuadros (T2 de la
    auditoría 22.A). El que codifica empieza el tramo en 0 y sus cuadros, ya a `fps`, se juntan
    luego con los de los otros tramos sin recodificar. `al_avanzar(cuadros)` recibe los cuadros ya codificados, unas dos
    veces por segundo (`-progress` de FFmpeg: solo informa, no cambia lo que sale).

    La imagen montada sale etiquetada BT.709 (`setparams`, que solo cambia la etiqueta), como la pide el que codifica.
    Sin etiqueta, Ut Video guarda BT.601, y desde FFmpeg 8 el que codifica negocia el color y convierte de verdad de
    BT.601 a BT.709: los colores se corrían (#283). La etiqueta va en los cuadros y no como opción del encoder: así el
    FFmpeg que monta no tiene nada que negociar, y el que codifica recibe ya lo que pide. La capa (RGB) pasa a YUV con
    esa misma matriz, no con la de por defecto.

    Un JPG trae su croma centrada, y el resto, a la izquierda: un tramo con fotos lo dice como los demás, para que el MP4
    no cambie de parámetros a la mitad (FFmpeg 9 vuelve a armar sus filtros ahí)."""
    base = ["ffmpeg", "-nostdin", "-y", "-v", "error"]
    croma = ["-chroma_sample_location", "left"] if any(es_imagen(e) for e in entradas) else []
    archivo_grafo = destino.with_name(f"{destino.name}.grafo")
    # La máscara de un efecto que se repite es una vuelta: se lee en bucle, sin guardarla en memoria.
    en_bucle = {ef["ruta"] for ef in m.efectos if ef["receta"]["repite"]}
    montar = subprocess.Popen([*base, *[a for e in entradas for a in (*(("-stream_loop", "-1") if e in en_bucle else ()), "-i", str(e))],
                               *pasar_grafo(f"{grafo};[vt]{BT709},settb=1/{m.fps},setpts=N+{t.desde}[vs]", archivo_grafo),
                               "-map", "[vs]", "-pix_fmt", "yuv420p", "-c:v", "utvideo", "-f", "matroska", "pipe:1"], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    assert montar.stdout is not None
    oye_montar, dice_montar = _oir(montar)
    capa_in: list[str] = []
    if capa is not None:
        # La capa desde unos cuadros antes del tramo (FFmpeg decodifica desde el clave anterior): `overlay` toma en cada
        # cuadro el último de la capa que no pasa de su tiempo; con los dos en la base de 1/fps, el de su mismo cuadro.
        ini = max(0, t.desde - 3)
        capa_in = [*(["-ss", f"{ini / m.fps:.6f}"] if ini else []), "-i", str(capa)]
        # La capa (RGB) pasa a YUV con la matriz BT.709 del tramo: con la de por defecto (BT.601), sus colores se corrían.
        cuadro = f"settb=1/{m.fps}"
        rgb = "scale=out_color_matrix=bt709:out_range=tv"
        imagen = ["-filter_complex", f"[0:v]{cuadro}[v];[1:v]{cuadro},{rgb}[c];[v][c]overlay=0:0:shortest=1,setpts=PTS-STARTPTS[vout]",
                  "-map", "[vout]"]
    elif filtro:
        imagen = ["-filter_complex", f"[0:v]{filtro[-1]},setpts=PTS-STARTPTS[vout]", "-map", "[vout]"]
    else:
        imagen = ["-filter_complex", "[0:v]setpts=PTS-STARTPTS[vout]", "-map", "[vout]"]
    codifica = None
    try:
        codifica = subprocess.Popen([*base, "-progress", "pipe:1", "-nostats", "-copyts", "-f", "matroska", "-i",
                                     "pipe:0", *capa_in, *imagen, *codificar, *croma, "-an", str(destino)],
                                    stdin=montar.stdout, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=str(cwd))
        assert codifica.stdout is not None
        oye_codifica, dice_codifica = _oir(codifica)
        with vigilar([montar, codifica], destino):
            for renglon in codifica.stdout:
                if renglon.startswith(b"frame=") and al_avanzar is not None:
                    try:
                        al_avanzar(int(renglon[6:]))
                    except ValueError:
                        pass
            codifica.wait()
    except BaseException:
        montar.kill()
        if codifica is not None:
            codifica.kill()
        raise
    finally:
        montar.stdout.close()
        montar.wait()
        archivo_grafo.unlink(missing_ok=True)
    if montar.returncode != 0 or codifica.returncode != 0:
        # Los dos, aunque falle uno: si el que codifica acaba antes, el que monta también falla, al quedarse sin quien lo lea.
        oye_montar.join()
        oye_codifica.join()
        _linea("\n".join([
            f"FFmpeg falló en el tramo de los cuadros {t.desde}-{t.hasta}:",
            _como_acabo("el que monta la imagen", montar.returncode, dice_montar),
            _como_acabo("el que la codifica", codifica.returncode, dice_codifica),
        ]))
    if montar.returncode != 0:
        raise subprocess.CalledProcessError(montar.returncode, "ffmpeg (montaje del tramo)")
    if codifica.returncode != 0:
        raise subprocess.CalledProcessError(codifica.returncode, "ffmpeg (composición del tramo)")


def _cuadros(video: Path) -> int:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries",
                        "stream=nb_read_packets", "-of", "csv=p=0", str(video)], capture_output=True, text=True)
    try:
        return int(r.stdout.strip())
    except ValueError:
        return -1


def hacer_video(m: Montaje, capa: Path | None, filtro: list[str], codificar: list[str], cache: Cache, cwd: Path,
                hilos: int) -> tuple[list[Path], int, int]:
    """El video por tramos (`tramos`): cada uno se reutiliza de la caché si su clave (`clave_tramo`) está, y si no se
    hace (`hacer_tramo`), de `hilos` en `hilos`. Devuelve los archivos de los tramos en orden, cuántos se hicieron y
    cuántos hay. Un tramo hecho que no tiene los cuadros que debe es un error, no se guarda. Si uno falla, los que aún no
    empezaron no se empiezan.

    El avance (Spec 21.E) cuenta cuadros: los de los tramos de la caché, hechos desde el principio; los demás, según los
    va codificando FFmpeg. Lo que falta (`resta`) sale de la velocidad de los que se hacen."""
    paquetes = capa_paquetes(capa) if capa is not None else None
    composicion: dict = {"capa": True} if capa is not None else {"ass": _huella(cwd / "subtitulos.ass"), "fuentes": _huellas(SKILL / "assets" / "fonts")} if filtro else {}
    lista = tramos(m)
    trabajos = []
    archivos: list[Path] = []
    de_la_cache = 0
    for k, t in enumerate(lista):
        entradas, grafo = grafo_tramo(m, t)
        encima = dict(composicion)
        if filtro:
            # Los subtítulos ASS van por el tiempo de la salida: un tramo que se corre es otro.
            encima["desde"] = t.desde
        clave, partes = clave_tramo(m, t, entradas, grafo, encima, codificar, paquetes)
        nombre = f"{clave}.mp4"
        archivos.append(cache.ruta(nombre))
        if cache.tiene(nombre):
            cache.apuntar(nombre, "tramo", k, partes)
            de_la_cache += t.hasta - t.desde
        else:
            motivo = "nuevo" if cache.sin_cache else _que_cambio(cache.anterior("tramo", k), partes)
            _linea(f"Tramo {k + 1} de {len(lista)} (cuadros {t.desde}-{t.hasta}): se hace; {motivo}")
            trabajos.append((t, entradas, grafo, nombre, k, partes))
    pintar_mascaras(m, {e for _, entradas, *_ in trabajos for e in entradas}, hilos)
    # Los más largos primero: el último que queda no hace esperar a los demás.
    trabajos.sort(key=lambda tr: tr[0].desde - tr[0].hasta)
    todos = max(1, sum(t.hasta - t.desde for t in lista))
    falta = sum(t.hasta - t.desde for t, *_ in trabajos)
    _emitir_progreso(30 + int(62 * de_la_cache / todos), f"Componiendo y codificando {len(trabajos)} de {len(lista)} tramos")
    avance: dict[int, int] = {}
    medida = {"inicio": 0.0, "resta": None, "dicha": 0.0}
    candado = threading.Lock()

    def avanzar(k: int, cuadros: int) -> None:
        with candado:
            avance[k] = cuadros
            hechos = sum(avance.values())
            pct = 30 + int(62 * (de_la_cache + hechos) / todos)
            if pct > _AVANCE[0]:
                _emitir_progreso(pct, "Componiendo y codificando video")
            ahora = time.perf_counter()
            r = resta(hechos, falta, ahora - medida["inicio"])
            # Se dice al cambiar al menos un segundo, y no más de una vez por segundo.
            if r is not None and r != medida["resta"] and ahora - medida["dicha"] >= 1:
                medida["resta"], medida["dicha"] = r, ahora
                _emitir_resta(r)

    def uno(trabajo) -> None:
        t, entradas, grafo, nombre, k, partes = trabajo
        tmp = cache.ruta(f"_{nombre}")
        hacer_tramo(m, t, entradas, grafo, capa, filtro, codificar, tmp, cwd,
                    lambda cuadros: avanzar(k, min(cuadros, t.hasta - t.desde)))
        if _cuadros(tmp) != t.hasta - t.desde:
            tmp.unlink(missing_ok=True)
            raise SystemExit(f"El tramo {t.desde}-{t.hasta} no salió con sus {t.hasta - t.desde} cuadros: no se guarda.")
        cache.guardar(tmp, nombre, "tramo", k, partes)
        avanzar(k, t.hasta - t.desde)

    medida["inicio"] = time.perf_counter()
    pool = ThreadPoolExecutor(max_workers=max(1, hilos))
    try:
        for f in [pool.submit(uno, tr) for tr in trabajos]:
            f.result()
    finally:
        # Si uno falló, los que esperaban no empiezan; los que corren acaban (o fallan) antes de seguir.
        pool.shutdown(wait=True, cancel_futures=True)
    if medida["resta"] is not None:
        _emitir_resta(None)
    # Lo que pudo quedar de un tramo cortado (un `_<clave>.mp4`) lo borra `limpiar` al acabar.
    return archivos, len(trabajos), len(lista)


def un_encoder(cache: Cache, archivos: list[Path]) -> None:
    """Los tramos que se van a juntar sin recodificar salieron todos del mismo encoder con los mismos argumentos (la parte
    `codificar` de su clave, en el índice). Uno de otro encoder no se pega a los demás: H.264 de dos encoders lleva otras
    cabeceras, y el MP4 saldría roto o distinto del de un export limpio (Spec 21.E)."""
    codificar = {(cache.indice.get(a.name) or {}).get("partes", {}).get("codificar") for a in archivos}
    if len(codificar) > 1:
        sys.exit("Hay tramos de dos encoders: no se juntan sin recodificar. Exporta otra vez.")


def hacer_audio(m: Montaje, cache: Cache, audio_bitrate: str) -> tuple[Path, bool]:
    """El audio del video, ya masterizado y en AAC, de la caché si su clave está: el grafo del audio, sus entradas, el
    FFmpeg, los scripts y la tasa. Así cambiar la capa o la imagen no lo rehace, y cambiar la música no
    rehace el video. Devuelve el archivo y si ya estaba."""
    entradas, grafo, salida = m.audio
    archivos = [Path(entradas[k + 1]) for k in range(0, len(entradas), 2)]
    partes = {"version": "audio-21D", "ffmpeg": version_ffmpeg(), "scripts": _huellas(BASE), "grafo": grafo,
              "entradas": [(str(e), _huella(e)) for e in archivos], "tasa": audio_bitrate}
    huellas = {k: _clave(v)[:16] for k, v in partes.items()}
    nombre = f"{_clave(*partes.values())}.m4a"
    if cache.tiene(nombre):
        cache.apuntar(nombre, "audio", 0, huellas)
        return cache.ruta(nombre), True
    motivo = "nuevo" if cache.sin_cache else _que_cambio(cache.anterior("audio", 0), huellas)
    _linea(f"Audio: se hace; {motivo}")
    tmp = cache.ruta(f"_{nombre}")
    mezclar(m.audio, cache.carpeta, True, "m4a", audio_bitrate, tmp)
    return cache.guardar(tmp, nombre, "audio", 0, huellas), False


# Los códigos con que `masterizar.mjs` deja un audio que sirve sin clavar el nivel, y cómo lo dice el registro: el 3, lo
# que no se puede medir (una foto sola, la fila en silencio), con su volumen; el 4, lo muy dinámico, en lo más cercano a
# −14 LUFS sin pasar del pico. El export sigue con él; con cualquier otro código, se para.
AVISOS_MASTER = {3: "Audio sin masterizar", 4: "Audio por debajo del nivel"}
# El pico (dBFS) del que no pasa lo que está en silencio: el piso del medidor de `masterizar.mjs`.
PISO_SILENCIO = -70.0
# El AAC mueve el pico: en una mezcla normal, unas décimas; en una de golpes secos, hasta 4 dB (#352). El techo del
# audio terminado (dBTP) y lo que se le perdona son los de `masterizar.mjs`. Si se pasa, se masteriza más bajo, estas veces.
TECHO_PICO = -1.0
HOLGURA_PICO = 0.05
VUELTAS_PICO = 5


def en_silencio(ruta: Path) -> bool:
    """Si en ese archivo no suena nada, por lo que mide FFmpeg y no por lo que lleva la línea de tiempo."""
    dicho = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", str(ruta), "-map", "0:a:0", "-af",
                            "volumedetect", "-f", "null", "-"], check=True, capture_output=True, text=True,
                           encoding="utf-8", errors="replace").stderr
    m = re.search(r"max_volume:\s*(-?[\d.]+|-inf) dB", dicho)
    return m is not None and float(m[1]) <= PISO_SILENCIO


def pico_de(ruta: Path) -> float | None:
    """El true peak (dBTP) de un audio, medido como en `masterizar.mjs`, o None si no se pudo medir."""
    r = correr_vigilado(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", str(ruta), "-map", "0:a:0", "-vn",
                         "-af", "ebur128=peak=true", "-f", "null", "-"], ruta, stdout=subprocess.DEVNULL,
                        stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", r.stderr[r.stderr.rfind("Summary:"):])
    return float(m[1]) if m and r.returncode == 0 else None


def correr_master(crudo: Path, sonido: Path, *opciones: str) -> tuple[int, list[str], str]:
    """`masterizar.mjs`: su código, lo que va al registro si el audio sirve y lo que escribió de errores."""
    r = correr_vigilado(["node", str(BASE / "masterizar.mjs"), str(crudo), str(sonido), *opciones], sonido,
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    aviso = AVISOS_MASTER.get(r.returncode)
    return r.returncode, [f"{aviso}: {r.stderr.strip()}"] if aviso else r.stdout.splitlines(), r.stderr


def a_aac(sonido: Path, audio_bitrate: str, destino: Path) -> None:
    ffmpeg_vigilado("-i", str(sonido), "-c:a", "aac", "-b:a", audio_bitrate, "-f", "mp4", str(destino))


def bajar_pico(crudo: Path, sonido: Path, audio_bitrate: str, destino: Path) -> list[str]:
    """Si el AAC de `destino` pasa de −1 dBTP, masteriza `crudo` con un techo más bajo y lo comprime otra vez, hasta
    que lo respete o `VUELTAS_PICO` veces, y deja en `destino` el de menos pico. Devuelve lo que va al registro, vacío si no
    hubo que tocarlo. Si una vuelta falla, el export sigue con lo que hay; solo lo para uno que se cuelga (`vigilar`)."""
    primero = menor = pico = pico_de(destino)
    techo, dicho = TECHO_PICO, []
    otro = destino.with_name(f"_otro{destino.name}")
    for _ in range(VUELTAS_PICO):
        if pico is None or pico <= TECHO_PICO + HOLGURA_PICO:
            break
        techo -= pico - TECHO_PICO + 0.1
        sonido.unlink(missing_ok=True)
        codigo, dice, errores = correr_master(crudo, sonido, "--pico", f"{techo:.2f}")
        # También vale un WAV que no llegó a ese techo (sale con el código 1): cuenta el pico de su AAC.
        if codigo == 1:
            dice = [f"{AVISOS_MASTER[4]}: {errores.strip()}"]
        if not sonido.exists():
            break
        try:
            a_aac(sonido, audio_bitrate, otro)
        except subprocess.CalledProcessError:
            break
        pico = pico_de(otro)
        if pico is not None and pico < menor:
            os.replace(otro, destino)
            menor = pico
            dicho = [*dice, f"Al comprimirlo, el pico pasaba a {primero:.1f} dBTP: masterizado más bajo, queda en "
                            f"{menor:.1f}"]
    otro.unlink(missing_ok=True)
    return dicho


def mezclar(audio: tuple[list[str], str, str], carpeta: Path, masterizar: bool, formato: str, audio_bitrate: str,
            destino: Path) -> None:
    """Un grafo de audio (sus entradas, sus filtros y su salida) a `destino`, masterizado (−14 LUFS y −1 dBTP,
    `masterizar.mjs`; lo que no llega sale igual, `AVISOS_MASTER`) o tal cual, en WAV o en M4A
    (AAC a `audio_bitrate`; el masterizado, con su pico, `bajar_pico`). Es el paso del audio del MP4
    (`hacer_audio`) y el del export de solo el audio (Spec 15.L): el mismo camino, sin otro. Sus restos van en `carpeta`."""
    entradas, grafo, salida = audio
    crudo = carpeta / "_crudo.wav"
    # Lo que no se masteriza ni se comprime sale en 24 bits; lo demás, en 16, como siempre.
    pcm = "pcm_s24le" if formato == "wav" and not masterizar else "pcm_s16le"
    ffmpeg_vigilado(*entradas, "-filter_complex", grafo, "-map", salida, "-c:a", pcm, str(crudo))
    sonido, dicho = crudo, []
    if masterizar:
        sonido = carpeta / "_audio.wav"
        codigo, dicho, errores = correr_master(crudo, sonido)
        if codigo and codigo not in AVISOS_MASTER:
            sys.stderr.write(errores)
            raise subprocess.CalledProcessError(codigo, "masterizar.mjs")
    if formato == "wav":
        os.replace(sonido, destino)
    else:
        a_aac(sonido, audio_bitrate, destino)
        # Lo que no se pudo medir (el 3) sale con el volumen que tenía.
        if masterizar and codigo != 3:
            dicho = bajar_pico(crudo, sonido, audio_bitrate, destino) or dicho
    # Lo que dice va por `_linea`: el video se puede estar haciendo a la vez.
    for renglon in dicho:
        _linea(renglon)
    crudo.unlink(missing_ok=True)
    sonido.unlink(missing_ok=True)


def audio_de_uno(extras: list[dict], voz_rangos: list[tuple[float, float]], largo: float,
                 limpiar: bool = True) -> tuple[list[str], str, str]:
    """El grafo de un solo audio de la línea (Spec 15.L): el de la mezcla (`unir`) restringido a sus piezas (una, o las
    de un audio separado de un clip), sin la pista principal ni los otros audios, desde que entra hasta que acaba. Su
    recorte, su velocidad, su limpieza (`limpiar`, la de la mezcla), su volumen, sus fundidos y su ducking salen como se
    oyen: no hay otra cadena que los repita."""
    def fin(ex: dict) -> float:
        en = float(ex.get("en", 0) or 0)
        ini, f = float(ex.get("inicio", 0) or 0), float(ex.get("fin") or 0)
        return en + ((f - ini) / velocidad_de(ex) if f > ini else max(0.01, largo - en))
    desde = min(float(ex.get("en", 0) or 0) for ex in extras)
    m = unir([], [], None, 16, 16, audios_extra=extras, voz_rangos=voz_rangos, limpiar_audio=limpiar,
             fondo=max(fin(ex) for ex in extras))
    entradas, grafo, salida = m.audio
    return entradas, f"{grafo};{salida}atrim=start={desde:.3f},asetpts=PTS-STARTPTS[uno]", "[uno]"


def destino_audio(final: Path, formato: str, audio_id: str | None) -> Path:
    """Dónde deja el export de solo el audio su archivo: junto al MP4, con su nombre (y el id del audio, si es uno) y
    la extensión del formato. Es `salidaDeAudio` de shared/recortes.ts."""
    return final.with_name(f"{final.stem}{f'-{audio_id}' if audio_id else ''}.{formato}")


def reparto(enc_args: list[str], fps: int) -> tuple[int, list[str]]:
    """Cuántos tramos se hacen a la vez y con qué se codifica cada uno. Dos a la vez con 4 núcleos o más: mientras uno
    codifica, el otro monta y pone la capa, que van en un hilo. libx264 da otros bytes con otro número de hilos, así que
    se fija en los núcleos (y entra en la clave de cada tramo, con los demás argumentos); y con su lookahead en otro hilo
    (`sync-lookahead`, lo de siempre) el mismo tramo salía a veces con otros bytes: va en el hilo que codifica. Así un
    tramo se codifica siempre igual, y `--sin-cache` dos veces da el mismo MP4."""
    nucleos = os.cpu_count() or 2
    hilos = 2 if nucleos >= 4 else 1
    propios = ["-threads", str(nucleos), "-x264-params", "sync-lookahead=0"] if enc_args[1] == "libx264" else []
    # Media Foundation (Windows) no escribe en el video los colores que se le piden: se los pone FFmpeg al salir. Sin
    # ellos, un reproductor los supone, y puede suponer otros (#816).
    if enc_args[1] in ("h264_mf", "hevc_mf"):
        propios = ["-bsf:v", f"{enc_args[1].removesuffix('_mf')}_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1"]
    return hilos, [*enc_args, *propios, "-r", str(fps), "-color_primaries", "bt709", "-color_trc", "bt709",
                   "-colorspace", "bt709"]


# La marca que deja `portada.mjs` en el MP4 con portada (su `MARCA`): con ella sabe que ya la tiene y no la duplica.
MARCA_PORTADA = "hermit-portada"


def hacer_portada(imagen: Path, codificar: list[str], ancho: int, alto: int, fps: int, cache: Cache) -> Path:
    """La portada como un tramo de un cuadro, codificado con lo mismo que los demás (`codificar`), en la caché por su
    clave: la imagen, el tamaño, el encoder con sus argumentos y el FFmpeg. La imagen cubre el cuadro (lo que sobra se
    recorta) y pasa a YUV con la matriz BT.709 y el rango limitado del video, como en `portada.mjs`. Las etiquetas van
    en el cuadro: con FFmpeg 7 o más nuevo, las suyas ganan a las del encoder, y el MP4 lleva las de este primer cuadro (#816)."""
    partes = {"version": "portada-816", "ffmpeg": version_ffmpeg(), "imagen": _huella(imagen),
              "tamano": [ancho, alto, fps], "codificar": codificar}
    huellas = {k: _clave(v)[:16] for k, v in partes.items()}
    nombre = f"{_clave(*partes.values())}.mp4"
    if cache.tiene(nombre):
        cache.apuntar(nombre, "portada", 0, huellas)
        return cache.ruta(nombre)
    tmp = cache.ruta(f"_{nombre}")
    escala = (f"scale={ancho}:{alto}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,"
              f"crop={ancho}:{alto},setsar=1,format=yuv420p,"
              "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv")
    # Con un solo cuadro, x265 deja su dts sin iniciar y a veces trae basura (ver `tiempos` en portada.mjs).
    tiempos = ["-bsf:v", "setts=pts=PTS:dts=PTS"] if "libx265" in codificar else []
    ffmpeg_vigilado("-framerate", str(fps), "-i", str(imagen), "-vf", escala, "-frames:v", "1", *codificar, *tiempos, "-an", str(tmp))
    if _cuadros(tmp) != 1:
        tmp.unlink(missing_ok=True)
        raise SystemExit("La portada no salió con su cuadro: no se guarda.")
    return cache.guardar(tmp, nombre, "portada", 0, huellas)


def juntar(tramos_: list[Path], audio: Path, etiqueta: list[str], destino: Path, cwd: Path,
           portada_fps: int | None = None) -> None:
    """El MP4: los tramos uno tras otro y el audio, sin recodificar nada (cada tramo empieza en un cuadro clave). Con
    `portada_fps`, el primero es la portada (`hacer_portada`): el audio se corre ese cuadro y el MP4 lleva la marca de
    `portada.mjs`, como si la hubiera puesto él."""
    lista = cwd / "_tramos.txt"
    lista.write_text("".join(f"file '{t.as_posix()}'\n" for t in tramos_), encoding="utf-8")
    corrido = ["-itsoffset", f"{1 / portada_fps:.6f}"] if portada_fps else []
    marca = ["-metadata", f"comment={MARCA_PORTADA}"] if portada_fps else []
    try:
        ffmpeg_vigilado("-f", "concat", "-safe", "0", "-i", str(lista), *corrido, "-i", str(audio), "-map", "0:v", "-map", "1:a",
               "-c", "copy", *etiqueta, *marca, "-movflags", "+faststart", str(destino))
    finally:
        lista.unlink(missing_ok=True)


def tiempo(s: float) -> str:
    cs = round(s * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _r2(x: float) -> float:
    """Math.round de JS (mitad hacia arriba) a 2 decimales, como repartirPalabras/segmentarSubtitulos."""
    return math.floor(x * 100 + 0.5) / 100


def subs_de_segmentos(segmentos: list[dict]) -> list[dict]:
    """Lo mismo que `segmentarSubtitulos` + `repartirPalabras` de shared/recortes.ts: subtítulos de hasta 3 palabras
    con sus tiempos y palabras proporcionales, en el tiempo de los segmentos (`subtitulos_de_clips`)."""
    out: list[dict] = []
    for s in segmentos:
        texto = str(s.get("text") or "").strip()
        ini = float(s.get("start") or 0)
        fin = float(s.get("end") or 0)
        if fin <= ini or not texto:
            continue
        palabras = texto.split()
        if not palabras:
            continue
        grupos = [palabras[i : i + 3] for i in range(0, len(palabras), 3)]
        total_chars = max(1, sum(len(" ".join(g)) for g in grupos))
        t = max(0.0, ini)
        span = max(0.1, fin - t)
        for idx, g in enumerate(grupos):
            txt = " ".join(g)
            share = max(0.1, fin - t) if idx == len(grupos) - 1 else max(0.1, span * len(txt) / total_chars)
            i2 = _r2(t)
            f2 = _r2(max(i2 + 0.1, t + share))
            t = f2
            parts = txt.split()
            dur = max(0.1, f2 - i2)
            tc = max(1, sum(len(p) for p in parts))
            tt = i2
            ws = []
            for k, p in enumerate(parts):
                sh = (f2 - tt) if k == len(parts) - 1 else dur * len(p) / tc
                s_w = _r2(tt)
                e_w = max(s_w + 0.05, _r2(tt + sh))
                ws.append({"t": p, "s": s_w, "e": e_w})
                tt += sh
            out.append({"id": f"tr-{len(out) + 1}", "inicio": i2, "fin": f2, "texto": txt, "palabras": ws})
            if len(out) >= 200:
                return out[:200]
    return out[:200]


# Lo que se oyó en cada clip (Spec 15.E), por su id: `{"huella", "segmentos", "fin"}`, en segundos del clip y con la
# huella del clip (`_huella`). `fin` es su corte automático (`corte`, Spec 15.F): solo lo escribe este export, y una
# escena TTS lleva solo la huella y su `fin` (nada se transcribió). Lo demás lo escriben este export (de la caché de
# Whisper) y los subtítulos automáticos del Editor (`subtitular.py`), y de aquí saca el servidor la pista de subtítulos
# de un video sin subtítulos guardados.
TRANSCRIPCIONES = "transcripcion-clips.json"
# Lo menos que dura una línea de subtítulos en pantalla: `MIN_LINEA_SUB` de shared/recortes.ts (un test fija las dos).
MIN_LINEA_SUB = 0.1


def leer_transcripciones(revision: Path) -> dict:
    try:
        d = json.loads((revision / TRANSCRIPCIONES).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return d if isinstance(d, dict) else {}


def guardar_transcripciones(revision: Path, nuevas: dict) -> None:
    """Añade o cambia lo de `nuevas` y deja lo demás: un clip que este export no oyó sigue con lo suyo."""
    if not nuevas:
        return
    guardar_json(revision / TRANSCRIPCIONES, {**leer_transcripciones(revision), **nuevas}, indent=None, salto=False)


def _en_salida(bloques_: list[dict], clip, w: dict) -> tuple[float, float, bool] | None:
    """El tramo de salida de la palabra `w` (en segundos de la fuente de `clip`) y si se oye entera, o nada si su mitad
    cae en lo recortado, en un congelado o en reversa. La que cruza un corte se oye entera entre los dos pedazos y se ve
    en el de su mitad (#321). Es `palabraEnSalida` de shared/recortes.ts."""
    medio = (w["s"] + w["e"]) / 2
    tramo, oido = None, 0.0
    for b in bloques_:
        if b["clip"] != clip or not b["normal"]:
            continue
        off = 0.0
        for a, z in b["segs"]:
            oido += max(0.0, min(w["e"], z) - max(w["s"], a))
            if tramo is None and a <= medio < z:
                s = _r2(b["S"] + (off + max(w["s"], a) - a) / b["vel"])
                tramo = s, _r2(max(s + 0.01, b["S"] + (off + min(w["e"], z) - a) / b["vel"]))
            off += z - a
    return (*tramo, oido >= w["e"] - w["s"] - 0.002 - 1e-9) if tramo else None


def _alargar(x: dict, bloques_: list[dict], previa, sig) -> dict | None:
    """La línea corta `x` con el mínimo, si le cabe en su clip entre la de antes y la siguiente: crece hacia delante y,
    si no hay sitio, hacia atrás. Es `alargar` de shared/recortes.ts."""
    propios = [b for b in bloques_ if b["clip"] == x["ancla"]["clip"] and b["normal"]]
    desde = min(_r2(b["S"]) for b in propios)
    hasta = max(_r2(b["S"] + sum(z - a for a, z in b["segs"]) / b["vel"]) for b in propios)
    if isinstance(sig, dict):
        hasta = min(hasta, float(sig.get("inicio") or 0))
    if isinstance(previa, dict):
        desde = max(desde, float(previa.get("fin") or 0))
    ini = x["inicio"]
    fin = min(hasta, _r2(ini + MIN_LINEA_SUB))
    if fin - ini < MIN_LINEA_SUB - 1e-9:
        fin = hasta
        ini = math.floor((hasta - MIN_LINEA_SUB) * 100 + 1e-6) / 100
        if ini < desde - 1e-9:
            return None
    ws = x["ancla"]["palabras"]
    en = [math.floor((ini + ((fin - ini) * k) / len(ws)) * 1000 + 0.5) / 1000 for k in range(len(ws) + 1)]
    return {**x, "inicio": ini, "fin": fin, "palabras": [{**w, "s": en[k], "e": en[k + 1]} for k, w in enumerate(ws)]}


def _juntar(a: dict, b: dict, de: dict) -> dict:
    """Dos líneas seguidas del mismo clip en una, con el id y lo demás de `de` (`juntarLineas` de shared/recortes.ts)."""
    return {**de, "inicio": a["inicio"], "fin": b["fin"], "texto": f"{a['texto']} {b['texto']}",
            "palabras": a["palabras"] + b["palabras"],
            "ancla": {"clip": de["ancla"]["clip"], "palabras": a["ancla"]["palabras"] + b["ancla"]["palabras"]}}


def _clip_de(x) -> str | None:
    """El clip al que está anclada la línea, o nada."""
    return x["ancla"].get("clip") if isinstance(x, dict) and isinstance(x.get("ancla"), dict) else None


def proyectar_subtitulos(subs: list[dict], bloques_: list[dict]) -> list[dict]:
    """Las líneas en el montaje de este export (`proyectarSubtitulos` de shared/recortes.ts): una con `ancla` (su clip y
    sus palabras en segundos de la fuente) va donde caen sus palabras y pierde las recortadas; sin ninguna palabra
    entera se va, y ninguna pasa del inicio de la siguiente. La que así dura menos que `MIN_LINEA_SUB` va con la vecina
    de su clip que tiene al lado; si está suelta se alarga hasta él, y solo se va si tampoco hay sitio. Sin
    ancla, tal cual: sin ninguna anclada, la misma lista, y un proyecto de antes se exporta igual. `bloques_`: los del
    montaje, cada uno con su `clip`, sus `segs`, su segundo de salida `S`, su `vel` y si es `normal` (ni congelado ni
    en reversa)."""
    if not any(isinstance(s, dict) and isinstance(s.get("ancla"), dict) for s in subs):
        return subs
    out = []
    for s in subs:
        ancla = s.get("ancla") if isinstance(s, dict) else None
        if not isinstance(ancla, dict):
            out.append(s)
            continue
        quedan, vistas, enteras = [], [], 0
        for w in ancla.get("palabras") or []:
            try:
                w = {"t": str(w["t"]), "s": float(w["s"]), "e": float(w["e"])}
            except (TypeError, KeyError, ValueError):
                continue
            en = _en_salida(bloques_, ancla.get("clip"), w)
            if en is not None:
                quedan.append(w)
                vistas.append({"t": w["t"], "s": en[0], "e": en[1]})
                enteras += en[2]
        if not enteras:
            continue
        out.append({**s, "inicio": vistas[0]["s"], "fin": vistas[-1]["e"],
                    "texto": " ".join(w["t"] for w in vistas), "palabras": vistas,
                    "ancla": {"clip": ancla.get("clip"), "palabras": quedan}})
    out.sort(key=lambda x: float(x.get("inicio") or 0) if isinstance(x, dict) else 0.0)
    # De atrás adelante: cada línea acaba, como mucho, donde empieza la siguiente que se queda (`out[i + 1]`).
    lineas: list = []
    i = len(out)
    while i > 0:
        i -= 1
        x = out[i]
        sig = lineas[0] if lineas else None
        if isinstance(x, dict) and isinstance(sig, dict) and not x.get("ref") and float(x.get("fin") or 0) > float(sig.get("inicio") or 0):
            fin = sig["inicio"]
            x = {**x, "fin": fin}
            if isinstance(x.get("palabras"), list):
                x["palabras"] = [{**w, "e": fin} if float(w.get("e") or 0) > fin else w
                                 for w in x["palabras"] if isinstance(w, dict) and float(w.get("s") or 0) < fin]
        clip = _clip_de(x)
        if clip is not None and x["fin"] - x["inicio"] < MIN_LINEA_SUB - 1e-9:
            corta, otra = out[i], out[i + 1] if i + 1 < len(out) else None
            # La de antes de su clip: en una transición puede haber en medio una del otro.
            j = next((k for k in range(i - 1, -1, -1) if _clip_de(out[k]) == clip), None)
            al_previo = corta["inicio"] - out[j]["fin"] if j is not None else math.inf
            a_la_otra = otra["inicio"] - corta["fin"] if _clip_de(otra) == clip else math.inf
            x = None if min(al_previo, a_la_otra) < MIN_LINEA_SUB else _alargar(x, bloques_, out[i - 1] if i else None, sig)
            if x is None:
                if al_previo < MIN_LINEA_SUB and al_previo <= a_la_otra:
                    out[j] = _juntar(out[j], corta, out[j])
                    del out[i]
                elif a_la_otra < MIN_LINEA_SUB:
                    # La junta se mira de nuevo, en el lugar de las dos.
                    out[i : i + 2] = [_juntar(corta, otra, otra)]
                    lineas.pop(0)
                    i += 1
                else:
                    del out[i]
                continue
        lineas.insert(0, x)
    return lineas


def subtitulos_de_clips(bloques_: list[dict], transcripciones: dict) -> list[dict]:
    """La pista de un video sin subtítulos guardados (`subtitulosDeClips` de shared/recortes.ts, la misma que ve el
    Editor): lo que se dice en cada clip (`transcripciones`, por el `clip` de cada bloque, en sus segundos) en líneas de
    tres palabras como mucho, ancladas y en su segundo de salida. Uno congelado o en reversa no lleva."""
    lineas, vistos = [], set()
    for b in bloques_:
        clip = b["clip"]
        if clip in vistos or not b["normal"]:
            continue
        vistos.add(clip)
        for k, s in enumerate(subs_de_segmentos(transcripciones.get(clip) or [])):
            lineas.append({"id": f"auto-{clip}-{k + 1}", "inicio": s["inicio"], "fin": s["fin"], "texto": s["texto"],
                           "palabras": s["palabras"], "ancla": {"clip": clip, "palabras": s["palabras"]}})
    return proyectar_subtitulos(lineas, bloques_)


def _hex_to_ass(h: str, default: str = "&H00FFFFFF&") -> str:
    s = (h or "").strip().lstrip("#")
    if len(s) != 6 or not all(c in "0123456789abcdefABCDEF" for c in s):
        return default
    r, g, b = s[0:2], s[2:4], s[4:6]
    return f"&H00{b.upper()}{g.upper()}{r.upper()}&"


def _rect_redondeado(w: float, h: float, r: float) -> str:
    """Comandos de dibujo ASS (`\\p1`) de un rectángulo de w×h con esquina redondeada r, con origen en (0,0).
    libass dibuja el bounding box del dibujo centrado en `\\pos` (con `\\an5`), así que basta `\\pos` al centro."""
    r = min(r, w / 2, h / 2)
    k = 0.5523 * r  # aproximación de la circunferencia con Bézier cúbica
    x0, x1, y0, y1 = 0.0, w, 0.0, h
    return (
        f"m {x0 + r:.1f} {y0:.1f} l {x1 - r:.1f} {y0:.1f} "
        f"b {x1 - r + k:.1f} {y0:.1f} {x1:.1f} {y0 + r - k:.1f} {x1:.1f} {y0 + r:.1f} "
        f"l {x1:.1f} {y1 - r:.1f} "
        f"b {x1:.1f} {y1 - r + k:.1f} {x1 - r + k:.1f} {y1:.1f} {x1 - r:.1f} {y1:.1f} "
        f"l {x0 + r:.1f} {y1:.1f} "
        f"b {x0 + r - k:.1f} {y1:.1f} {x0:.1f} {y1 - r + k:.1f} {x0:.1f} {y1 - r:.1f} "
        f"l {x0:.1f} {y0 + r:.1f} "
        f"b {x0:.1f} {y0 + r - k:.1f} {x0 + r - k:.1f} {y0:.1f} {x0 + r:.1f} {y0:.1f}"
    )


def _color_ass(h: str, opacidad: float = 1.0) -> str:
    """Un color #rrggbb con su opacidad, como lo lee libass (`&HAABBGGRR&`: el alfa es lo transparente)."""
    s = _hex_to_ass(h, "&H00FFFFFF&")
    return f"&H{round(255 * (1 - max(0.0, min(1.0, opacidad)))):02X}{s[4:]}"


# --- Los textos encima del video (#219) -----------------------------------------------------------------------------
# Cada plantilla (`MEDIDAS_SUB["plantillasTexto"]`) se dibuja como la dibujan la previa y Remotion con `cssTexto`
# (`overlays/src/estado.mjs`): la misma cara, la misma caja (fondo, borde y radio), la sombra difusa y los renglones
# donde los parte el navegador.

def plantilla_texto(ov: dict) -> dict:
    """La plantilla de un texto (la de `titulo` si no dice una que se conozca)."""
    tablas = MEDIDAS_SUB["plantillasTexto"]
    return tablas.get(str(ov.get("plantilla") or ""), tablas["titulo"])


def cara_texto(ov: dict) -> tuple[str, int, str]:
    """La familia con que el ASS pide la fuente de un texto, si la engruesa (`\\b`) y su clave de la tabla de anchos:
    Inter, en la cara estática del peso de su plantilla (como `Inter Sub` del CSS); otra fuente, en la suya, sin
    engrosar (el CSS va con `font-synthesis: none`)."""
    peso = plantilla_texto(ov)["peso"]
    fuente = str(ov.get("fuente") or "inter")
    if fuente != "inter" and fuente in FAMILIA_FUENTE:
        return FAMILIA_FUENTE[fuente], 0, fuente_de_anchos({"fuente": fuente, "peso": peso})
    familia = {700: "Inter Bold", 900: "Inter Black"}.get(peso, "Inter ExtraBold")
    return familia, 1, fuente_de_anchos({"fuente": "inter", "peso": peso})


def renglones_texto(piezas: list[dict], medir, util: float) -> list[tuple[list[dict], float]]:
    """Las piezas de un texto (`piezas_texto`) en renglones de `util` px como mucho, como los parte el navegador con
    `white-space: pre-wrap` y `word-break: break-word`: un salto de línea abre renglón; se parte en los espacios, que
    quedan colgando al final del renglón; y una palabra más ancha que el renglón se parte por letras. Cada renglón, con
    lo que mide."""
    filas: list[list[dict]] = [[]]

    def texto_de(fila: list[dict]) -> str:
        return "".join(p["antes"] + p["t"] for p in fila)

    for p in piezas:
        antes = p["antes"]
        if "\n" in antes:
            filas += [[] for _ in range(antes.count("\n"))]
            antes = antes.rsplit("\n", 1)[1]
        q = {**p, "antes": antes}
        if filas[-1] and medir(texto_de([*filas[-1], q])) > util:
            filas.append([])
            q = {**q, "antes": ""}
        if medir(q["antes"] + q["t"]) <= util:
            filas[-1].append(q)
            continue
        # Más ancha que un renglón entero: por letras, cada trozo con las letras que van antes en su tanda.
        trozo, desde = "", 0
        for k, c in enumerate(q["t"]):
            if trozo and medir((q["antes"] if not desde else "") + trozo + c) > util:
                filas[-1].append({**q, "t": trozo, "antes": q["antes"] if not desde else "", "o": q["o"] + desde})
                filas.append([])
                trozo, desde = "", k
            trozo += c
        filas[-1].append({**q, "t": trozo, "antes": q["antes"] if not desde else "", "o": q["o"] + desde})
    return [(fila, medir(texto_de(fila)) if fila else 0.0) for fila in filas]


def caja_texto(ov: dict, ancho: int, alto: int, tamano_sub=None, piezas: list[dict] | None = None) -> dict:
    """La caja de un texto como la maqueta el navegador: su letra, el ancho que tienen sus letras (`util`), sus
    renglones (cada uno con lo que mide) y el ancho y el alto de la caja entera (con su relleno y su borde,
    `box-sizing: border-box`). Un texto con tamaño propio llega al `textosAncho` del cuadro; uno de antes, del sitio
    donde empieza (`left`) al borde derecho, y tampoco pasa del `textosAncho` (el `max-width` de `.monitor-texto`)."""
    t = plantilla_texto(ov)
    letra = letra_texto(ancho, alto, ov, tamano_sub)
    _familia, _negrita, clave = cara_texto(ov)
    medir = medidor(clave, ARCHIVO_FUENTE.get(_familia, "Inter-ExtraBold.ttf"), letra, round(t["espaciado"] * letra, 2))
    limite = ancho * MEDIDAS_SUB["textosAncho"]
    if not ov.get("tamano"):
        limite = min(limite, ancho * (1 - float(ov.get("x", 0.5) or 0.5)))
    marco_x, marco_y = t["rellenoX"] + t["borde"], t["rellenoY"] + t["borde"]
    util = max(0.0, limite - 2 * marco_x)
    if piezas is None:
        piezas = piezas_texto(re.sub(r"[{}\\]", "", str(ov.get("texto") or "")), None)["piezas"]
    renglones = renglones_texto(piezas, medir, util)
    # Se encoge hasta su contenido: lo que mide el renglón más ancho sin partir, o todo el ancho si se partió.
    sueltos = renglones_texto(piezas, medir, float("inf"))
    contenido = min(util, max(w for _, w in sueltos))
    return {
        "letra": letra,
        "util": util,
        "renglones": [["".join(p["antes"] + p["t"] for p in fila), w] for fila, w in renglones],
        "filas": [fila for fila, _ in renglones],
        "ancho": contenido + 2 * marco_x,
        "alto": len(renglones) * MEDIDAS_SUB["interlineadoTextos"] * letra + 2 * marco_y,
    }


def poses_legado(ident: str, dur: float, letra: float) -> list[tuple[float, dict]]:
    """Los puntos de la animación de un texto de antes de 22.C2 (`fade`, `pop` o `slide` sin `anim`), como
    `estadoTexto`: cada uno con su tiempo desde el comienzo y su pose (opacidad, escala y lo que baja, en `em`). Entre
    dos, todo va en línea recta, como en la previa."""
    rampa = 0.22 if ident == "fade" else 0.12

    def pose(x: float) -> dict:
        resto = dur - x
        op = min(1.0, x / rampa, resto / rampa)
        s = 0.75 + (x / 0.16) * 0.25 if ident == "pop" and x < 0.16 else 1.0
        baja = (1 - x / 0.22) * MEDIDAS_SUB["subirSlide"] / letra if ident == "slide" and x < 0.22 else 0.0
        return {"op": max(0.0, op), "s": s, "dy": baja}

    # Donde cambia de recta: al llegar a 1 y al empezar a bajar (o en el medio, si el texto dura menos que las dos), y
    # donde acaba de crecer (Pop) o de subir (Subir).
    puntos = {0.0, dur, min(rampa, dur / 2), max(dur - rampa, dur / 2)}
    puntos.add({"pop": 0.16, "slide": 0.22}.get(ident, 0.0))
    return [(x, pose(x)) for x in sorted(x for x in puntos if 0 <= x <= dur)]


def ass(bloques_: list[tuple[float, float, str]], ancho: int, alto: int, sub_estilo: dict | None = None, textos: list[dict] | None = None, subs_palabras: list[dict] | None = None) -> str:
    """Los subtítulos del estilo del proyecto (`estilo_sub`, el mismo que dibujan la previa y Remotion con `cssSub`),
    más los textos encima del video. Cada renglón es un diálogo en su sitio (`\\an5\\pos`), en dos capas como las del
    CSS: la 0 con el fondo (la placa de cada renglón, la banda, la tarjeta o la píldora de la palabra que suena) y la 1
    con el texto, su trazo y su sombra."""
    est = sub_estilo or {}
    e = estilo_sub(est)
    # La letra, la posición y los márgenes, de la tabla de medidas (la de la previa y Remotion), en px de video. libass
    # lee `Fontsize` a su manera: cada tamaño que se le da pasa por `tamano_ass`, que lo compensa por fuente (T1).
    letra = letra_estilo(ancho, alto, est.get("tamano"), e)
    letra_txt = letra_textos(ancho, alto, est.get("tamano"))
    pos_y = float(est.get("posicionY") or MEDIDAS_SUB["posicionY"])
    margen = max(24, round(alto * (1.0 - pos_y)))
    margen_x = max(24, round(ancho * MEDIDAS_SUB["margenX"]))
    color_pri = _hex_to_ass(e["color"], "&H00FFFFFF&")
    color_acc = _hex_to_ass(e["acento"], "&H0024BFFB&")
    # Inter, en la cara estática de su peso (la misma que dibuja el CSS); otra fuente, en la suya y sin engrosar.
    if e["fuente"] == "inter":
        fuente_sub = {700: "Inter Bold", 900: "Inter Black"}.get(e["peso"], "Inter ExtraBold")
        negrita = 1
    else:
        fuente_sub = FAMILIA_FUENTE.get(e["fuente"], "Inter ExtraBold")
        negrita = 0
    # El `letter-spacing` del estilo, en px: libass lo suma tras cada letra como el navegador, y el medidor también.
    espaciado = round(e["espaciado"] * letra, 2)
    fs = tamano_ass(fuente_sub, letra)
    nombre_sub = nombre_ass(fuente_sub)
    borde = round(e["trazo"] * letra, 2)
    sombra = round(e["sombraDist"] * letra, 2) if e["sombra"] > 0 else 0
    col_sombra = _color_ass("#000000", e["sombra"])
    col_trazo = _color_ass(e["trazoColor"])
    fondo = MEDIDAS_SUB["fondos"].get(e["fondo"]) if e["fondo"] else None
    pild = MEDIDAS_SUB["pildora"]
    halo = MEDIDAS_SUB["halo"]
    estilos = [
        f"Style: Base,{nombre_sub},{fs},{color_pri},{color_acc},{col_trazo},{col_sombra},{negrita},0,0,0,100,100,{espaciado},0,1,{borde},{sombra},5,{margen_x},{margen_x},{margen},1",
    ]
    if fondo:
        # El fondo (placa, banda o tarjeta) es un dibujo (`\\p1`) en este color, con la sombra del estilo. La sombra
        # del CSS (`drop-shadow`) lleva la transparencia de lo que copia: la de libass no, así que se la damos.
        estilos.append(
            f"Style: Tarjeta,{nombre_sub},{fs},{_color_ass(e['fondoColor'], e['fondoOpacidad'])},&HFF000000&,&HFF000000&,{_color_ass('#000000', e['sombra'] * e['fondoOpacidad'])},0,0,0,0,100,100,0,0,1,0,{sombra},7,0,0,0,1"
        )
    if e["activa"] == "pildora":
        estilos.append(
            f"Style: Pildora,{nombre_sub},{fs},{color_acc},&HFF000000&,&HFF000000&,{col_sombra},0,0,0,0,100,100,0,0,1,0,{sombra},7,0,0,0,1"
        )
    cabeza = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {ancho}\nPlayResY: {alto}\nWrapStyle: 0\nKerning: yes\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        + "\n".join(estilos) + "\n"
        # Los textos: cada evento dice su fuente, su letra, su color, su caja y su sombra (`plantillasTexto`).
        f"Style: Overlay,Inter ExtraBold,{tamano_ass('Inter ExtraBold', letra_txt)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1\n"
        "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )

    def limpio(t) -> str:
        return en_caja(re.sub(r"[{}\\]", "", str(t or "")), e)

    cx = ancho // 2
    # El centro de los renglones, subido lo que libass baja la línea de base respecto del navegador en esta fuente.
    centro = pos_y * alto
    alto_fondo, bajada = metricas_ass(fuente_sub, letra)
    cy = centro - bajada
    pos_sub = f"{{\\an5\\pos({cx},{round(cy)})}}"
    lineas = []
    # --- La animación (Spec 22.C2): la de los subtítulos, y cómo se lleva una capa del ASS de una pose a otra.
    an_sub = anim_sub(est, e)
    OCULTO = "\\1a&HFF&\\3a&HFF&\\4a&HFF&"
    # El cursor de Máquina de escribir no ocupa sitio: `\fsp` le quita su avance, como el `width: 0` del CSS.
    adv_cursor = round(ancho_em("|", 0, fuente_de_anchos(e)) * letra, 2)
    cursor_ass = f"{{\\fsp{-adv_cursor}}}|{{\\fsp{espaciado}}}"

    def alfa_de(col: str) -> int:
        """El alfa (0 = opaca) de un color de libass `&HAABBGGRR&`."""
        return int(col[2:4], 16)

    # Lo que separa dos palabras en un renglón animado: el `sep_pal` de los renglones (con el margen de la píldora).
    extra_anim = 2 * pild["x"] * letra if e["activa"] == "pildora" else 0.0
    sep_anim = f"{{\\fsp{round(espaciado + extra_anim, 2)}}} {{\\fsp{espaciado}}}" if extra_anim else " "

    def renglon_animado(fila, st, marcar, ve, alfa_vis, cursor=None) -> str:
        """El texto de un renglón animado: las piezas de las palabras que `ve` muestra, con sus letras escritas
        (Máquina de escribir) y el cursor, y las demás ocultas en su sitio, para que libass maquete la línea entera.
        `alfa_vis` es la opacidad de lo que se ve, para volver a ella tras una parte oculta."""
        out = ""
        oculto = False
        letras, cur = st.get("letras"), st.get("cursor")
        for j, p in enumerate(fila):
            s_k = p["antes"] if "antes" in p else "" if j == 0 or p["pg"] else sep_anim
            # Como en `renglon`: la etiqueta que cierra una pieza va tras el espacio que la sigue.
            cierre = re.search(r"(?:\{[^}]*\})+$", out) if s_k == " " else None
            out = (out[: cierre.start()] + " " + cierre.group(0)) if cierre else out + s_k
            partes = []
            if not ve(p["w"]):
                partes.append((p["t"], False))
            elif letras is not None:
                n = max(0, min(len(p["t"]), letras[p["w"]] - p["o"]))
                if n:
                    partes.append((p["t"][:n], True))
                c = cur[1] - p["o"] if cur and cur[0] == p["w"] else -1
                if c == n and (c > 0 or p["o"] == 0) and c < len(p["t"]):
                    partes.append((cursor or cursor_ass, True))
                if n < len(p["t"]):
                    partes.append((p["t"][n:], False))
            else:
                partes.append((p["t"], True))
            cuerpo = ""
            for t, se_ve in partes:
                if se_ve == oculto:
                    cuerpo += f"{{{alfa_vis}}}" if se_ve else f"{{{OCULTO}}}"
                    oculto = not se_ve
                cuerpo += t
            out += marcar(j, cuerpo)
        return out

    def por_palabra(ws, st0, st1):
        """En Palabra a palabra: las palabras que aparecen en el tramo (cada una va en su evento) y las ocultas."""
        if "pal" not in st0:
            return [], set()
        quieta = lambda w: st0["pal"][w] == [1.0, 0.0] and st1["pal"][w] == [1.0, 0.0]  # noqa: E731
        oculta = lambda w: st0["pal"][w][0] <= 0 and st1["pal"][w][0] <= 0  # noqa: E731
        return sorted(w for w in ws if not quieta(w) and not oculta(w)), {w for w in ws if oculta(w)}

    def pose_ass(st0, st1, ms, x, y, alfas, bord=None, shad=None, blur=None, palabra=None, centro_xy=None, em=None,
                 fsc=100.0, mover=1.0, exacto=False, ancho_k=1.0):
        """Las etiquetas que llevan una capa anclada en (`x`, `y`) de la pose `st0` a la de `st1` en `ms` ms, en
        línea recta: como el CSS, la caja escala desde su centro y baja `dy` `em`, y cada palabra (`palabra`, su
        opacidad y lo que baja) dentro de ella. La opacidad multiplica el alfa de cada color (`\\1a`, `\\3a` y
        `\\4a`); el trazo, la sombra y el difuminado escalan a mano (libass no lo hace)."""
        c0, c1 = centro_xy or (cx, centro)
        em = em or letra
        pal0, pal1 = palabra or ([1.0, 0.0], [1.0, 0.0])

        def lugar(st, pal):
            sc = st["s"]
            return (c0 + sc * mover * (x - c0), c1 + sc * mover * (y - c1 + pal[1] * em) + st["dy"] * em * mover)

        (x0, y0), (x1, y1) = lugar(st0, pal0), lugar(st1, pal1)
        s0, s1 = st0["s"], st1["s"]
        o0, o1 = st0["op"] * pal0[0], st1["op"] * pal1[0]
        # En píxeles enteros, como el `\\pos` de los subtítulos quietos: libass dibuja la letra algo distinta en
        # medio píxel, y el navegador la asienta en el entero. Los textos (`exacto`) ya llevan la línea de base donde
        # el navegador la asienta, y van con sus centésimas.
        def num(v):
            return f"{v:.2f}".rstrip("0").rstrip(".") if exacto else str(round(v))

        p0, p1 = f"{num(x0)},{num(y0)}", f"{num(x1)},{num(y1)}"
        out = {"lugar": f"\\pos({p0})" if p0 == p1 else f"\\move({p0},{p1},0,{ms})"}

        def anima(nombre, v0, v1, fmt="{:.2f}"):
            a, b = fmt.format(v0), fmt.format(v1)
            return f"\\{nombre}{a}" + ("" if a == b else f"\\t(0,{ms},\\{nombre}{b})")

        escala = s0 != 1 or s1 != 1
        # `ancho_k` estrecha o ensancha solo el renglón: lo que libass suma de más o de menos a sus avances.
        fx = fsc * ancho_k
        out["fsc"] = (anima("fscx", fx * s0, fx * s1) + anima("fscy", fsc * s0, fsc * s1)) if escala or fx != 100 or fsc != 100 else ""
        out["bord"] = anima("bord", bord * s0, bord * s1) if bord is not None and escala else (f"\\bord{bord}" if bord is not None else "")
        out["shad"] = anima("shad", shad * s0, shad * s1) if shad is not None and escala else ""
        out["blur"] = anima("blur", blur * s0, blur * s1) if blur is not None else ""
        alfa = ""
        for n, base in zip(("1", "3", "4"), alfas):
            if base is None:
                continue
            a0 = f"&H{255 - math.floor((255 - base) * o0 + 0.5):02X}&"
            a1 = f"&H{255 - math.floor((255 - base) * o1 + 0.5):02X}&"
            alfa += f"\\{n}a{a0}" + ("" if a0 == a1 else f"\\t(0,{ms},\\{n}a{a1})")
        out["alfa"] = alfa
        out["todo"] = out["lugar"] + out["fsc"] + (out["bord"] if escala else "") + out["shad"] + out["blur"] + alfa
        return out

    # Medidor con el MISMO TTF que se quema (assets/fonts de video-base), a la letra de la tabla: con él se parte cada
    # renglón como el navegador de la previa (sin máximo de renglones) y se miden los fondos y la píldora. Sin Pillow
    # (no siempre está), con la tabla de anchos y su ajuste entre pares de letras.
    medir = medidor(fuente_de_anchos(e), ARCHIVO_FUENTE.get(fuente_sub, "Inter-ExtraBold.ttf"), letra, espaciado)
    if subs_palabras is not None and e["activa"] == "sola":
        # Una a una: la palabra que suena, sola en el centro, desde que empieza hasta que empieza la siguiente.
        for sb in subs_palabras:
            ini, fin = float(sb.get("inicio", 0) or 0), float(sb.get("fin", 0) or 0)
            pals = [w for w in (sb.get("palabras") or []) if limpio(w.get("t"))]
            if fin <= ini:
                continue
            if not pals:
                if limpio(sb.get("texto")):
                    lineas.append(f"Dialogue: 1,{tiempo(ini)},{tiempo(fin)},Base,,0,0,0,,{pos_sub}{limpio(sb.get('texto'))}")
                continue
            for k, w in enumerate(pals):
                a = ini if k == 0 else max(ini, float(w.get("s", ini) or 0))
                b = fin if k == len(pals) - 1 else min(fin, float(pals[k + 1].get("s", fin) or 0))
                if b - a < 0.001:
                    continue
                if an_sub is None:
                    lineas.append(f"Dialogue: 1,{tiempo(a)},{tiempo(b)},Base,,0,0,0,,{pos_sub}{limpio(w.get('t'))}")
                    continue
                # Con animación, cada palabra entra con ella, y la última sale (como `unidadSub` en `sola`).
                wt = limpio(w.get("t"))
                ultima = k == len(pals) - 1
                ua, ub = _c2(a), _c2(b)
                u = {"ini": ua, "fin": ub, "entrada": True, "salida": ultima, "tandas": [{"t0": ua, "n": len(wt)}]}
                ts = sorted({ua, ub} | set(cortes_anim(an_sub, u)))
                fila = [{"t": wt, "w": 0, "o": 0, "pg": False}]
                for t0, t1 in zip(ts, ts[1:]):
                    if t1 - t0 < 0.001:
                        continue
                    st0, st1 = estado_anim(an_sub, u, t0), estado_anim(an_sub, u, t1)
                    pal = (st0["pal"][0], st1["pal"][0]) if "pal" in st0 else None
                    g = pose_ass(st0, st1, max(1, round((t1 - t0) * 1000)), cx, cy, (0, 0, alfa_de(col_sombra)),
                                 bord=borde, shad=sombra, palabra=pal)
                    lineas.append(
                        f"Dialogue: 1,{tiempo(t0)},{tiempo(t1)},Base,,0,0,0,,{{\\an5{g['todo']}}}"
                        + renglon_animado(fila, st0, lambda j, t: t, lambda _w: True, g["alfa"])
                    )
    elif subs_palabras is not None:
        esp_w = medir(" ")
        # El margen de la píldora a los dos lados de cada palabra (en todas, para que la línea no se mueva), y el del
        # fondo a los dos lados de cada renglón: los mismos que reserva el CSS.
        extra = 2 * pild["x"] * letra if e["activa"] == "pildora" else 0.0
        caja_w = max(120.0, ancho - 2 * margen_x)
        usable = max(120.0, caja_w - (2 * fondo["x"] * letra if fondo else 0.0))
        line_h = letra * MEDIDAS_SUB["interlineado"]  # el line-height de .monitor-sub
        # Lo que separa dos palabras: un espacio, ensanchado con el margen de la píldora (`\fsp` solo en él).
        sep_pal = f"{{\\fsp{round(espaciado + extra, 2)}}} {{\\fsp{espaciado}}}" if extra else " "
        sigma = round(halo["radio"] * letra / 2 / BLUR_LIBASS, 2)

        def sub_animado(sb, ini, fin, vis, anchos_lin, palabra_de, en_pagina) -> None:
            """Un subtítulo con su animación (Spec 22.C2): un evento por tramo, en el que todo va en línea recta de
            la pose del comienzo a la del final, como la previa y Remotion entre los mismos puntos."""
            n_lin = len(vis)
            # Cada pieza con su palabra y las letras de ella que van antes (`o`), en el orden de los renglones.
            piezas, previas, k = [], {}, 0
            for lw in vis:
                fila = []
                for x in lw:
                    w = palabra_de[k]
                    fila.append({"t": x[0], "w": w, "o": previas.get(w, 0), "s": x[1], "e": x[2], "pg": x[4]})
                    previas[w] = previas.get(w, 0) + len(x[0])
                    k += 1
                piezas.append(fila)
            u = unidad_sub(sb, [p for fila in piezas for p in fila])
            ts = {u["ini"], u["fin"]} | set(cortes_anim(an_sub, u))
            ts |= {t for fila in piezas for p in fila for t in (p["s"], p["e"]) if u["ini"] < t < u["fin"]}
            ts = sorted(ts)
            tarjeta = (alfa_de(_color_ass(e["fondoColor"], e["fondoOpacidad"])), None,
                       alfa_de(_color_ass("#000000", e["sombra"] * e["fondoOpacidad"])))
            texto_a = (0, 0, alfa_de(col_sombra))
            for a, b in zip(ts, ts[1:]):
                if b - a < 0.001:
                    continue
                st0, st1 = estado_anim(an_sub, u, a), estado_anim(an_sub, u, b)
                ms = max(1, round((b - a) * 1000))
                t_ab = f"{tiempo(a)},{tiempo(b)}"
                medio = (a + b) / 2
                if e["fondo"] == "bloque":
                    tw = (max(anchos_lin) + 2 * fondo["x"] * letra) if en_pagina or n_lin == 1 else max(120.0, ancho - 2 * margen_x)
                    th = n_lin * line_h + 2 * fondo["y"] * letra
                    g = pose_ass(st0, st1, ms, cx - tw / 2, centro - th / 2, tarjeta, shad=sombra)
                    lineas.append(f"Dialogue: 0,{t_ab},Tarjeta,,0,0,0,,{{\\an7{g['todo']}\\p1}}{_rect_redondeado(tw, th, e['fondoRadio'] * letra)}{{\\p0}}")
                for li, fila in enumerate(piezas):
                    off = (li - (n_lin - 1) / 2) * line_h
                    ry = centro + off
                    if fondo and e["fondo"] != "bloque":
                        rw = anchos_lin[li] + 2 * fondo["x"] * letra
                        rh = alto_fondo + 2 * fondo["y"] * letra
                        difuso = fondo["difuso"] * letra / BLUR_LIBASS if e["fondo"] == "banda" else None
                        g = pose_ass(st0, st1, ms, cx - rw / 2, ry - rh / 2, tarjeta, shad=sombra, blur=difuso)
                        lineas.append(
                            f"Dialogue: 0,{t_ab},Tarjeta,,0,0,0,,{{\\an7{g['todo']}\\p1}}"
                            f"{_rect_redondeado(rw, rh, min(e['fondoRadio'] * letra, rh / 2))}{{\\p0}}"
                        )
                    act = next((j for j, p in enumerate(fila) if max(p["s"], ini) <= medio <= min(p["e"], fin)), -1)
                    # Las palabras que aparecen en este tramo (Palabra a palabra) van en su propio evento, cada una con
                    # su opacidad y lo que baja; las demás, en el del renglón: las que ya se ven, y las otras ocultas.
                    moviendo, escondidas = por_palabra({p["w"] for p in fila}, st0, st1)
                    for solo in [None, *moviendo]:
                        pal0 = st0["pal"][solo] if solo is not None else [1.0, 0.0]
                        pal1 = st1["pal"][solo] if solo is not None else [1.0, 0.0]
                        g = pose_ass(st0, st1, ms, cx, cy + off, texto_a, bord=borde, shad=sombra, palabra=(pal0, pal1))
                        ve = (lambda w, solo=solo: w == solo) if solo is not None else (lambda w: w not in moviendo and w not in escondidas)
                        if e["activa"] == "pildora" and act >= 0 and ve(fila[act]["w"]):
                            x0 = cx - anchos_lin[li] / 2 + sum(vis[li][j][3] + (0.0 if vis[li][j + 1][4] else esp_w) for j in range(act))
                            pw, ph = vis[li][act][3], alto_fondo
                            gp = pose_ass(st0, st1, ms, x0, ry - ph / 2, (0, None, alfa_de(col_sombra)), shad=sombra, palabra=(pal0, pal1))
                            lineas.append(
                                f"Dialogue: 0,{t_ab},Pildora,,0,0,0,,{{\\an7{gp['todo']}\\p1}}"
                                f"{_rect_redondeado(pw, ph, min(pild['radio'] * letra, ph / 2))}{{\\p0}}"
                            )
                        if e["activa"] == "halo" and act >= 0 and ve(fila[act]["w"]):
                            alfa_h = alfa_de(_color_ass(e["acento"], halo["opacidad"]))
                            gh = pose_ass(st0, st1, ms, cx, cy + off, (alfa_h, None, None), blur=sigma, palabra=(pal0, pal1))
                            lineas.append(
                                f"Dialogue: 0,{t_ab},Base,,0,0,0,,{{\\an5{gh['lugar']}{gh['fsc']}\\bord0\\shad0\\1c{color_acc}{gh['blur']}{gh['alfa']}}}"
                                + renglon_animado(fila, st0, lambda j, t: t, lambda w, aw=fila[act]["w"]: w == aw, gh["alfa"])
                            )
                        if e["activa"] == "pildora":
                            marca = lambda t, g=g: f"{{\\c{_hex_to_ass(pild['letra'])}\\bord0}}{t}{{\\c{color_pri}{g['bord']}}}"  # noqa: E731
                        else:
                            marca = lambda t: f"{{\\c{color_acc}}}{t}{{\\c{color_pri}}}"  # noqa: E731
                        lineas.append(
                            f"Dialogue: 1,{t_ab},Base,,0,0,0,,{{\\an5{g['todo']}}}"
                            + renglon_animado(fila, st0, lambda j, t, act=act, marca=marca: marca(t) if j == act else t, ve, g["alfa"])
                        )

        for sb in subs_palabras:
            ini = float(sb.get("inicio", 0) or 0)
            fin = float(sb.get("fin", 0) or 0)
            if fin <= ini:
                continue
            items = []
            # De qué palabra es cada pieza (su tanda en una animación) y cuántas letras de ella van antes.
            palabra_de: list[int] = []
            # Con máximo de renglones, la página trae sus fichas y sus renglones (`paginar_subtitulos`): se dibujan
            # esos, los mismos de la previa y de Remotion, con una palabra partida `pegada` a su trozo anterior. Sin
            # él, el corte se mide como el del navegador.
            fichas_pag = sb.get("fichas") if isinstance(sb.get("fichas"), list) and isinstance(sb.get("lineas"), list) else None
            cortes_lin: set[int] = set()
            pegadas: set[int] = set()
            pals_sb = sb.get("palabras") or []
            if fichas_pag:
                lineas_pag = sb["lineas"]
                bordes = {sum(lineas_pag[:j]) for j in range(1, len(lineas_pag))}
                for k, f in enumerate(fichas_pag):
                    p = f.get("p")
                    w = pals_sb[p] if isinstance(p, int) and 0 <= p < len(pals_sb) else {}
                    if k in bordes:
                        cortes_lin.add(len(items))
                    if f.get("pegada") and items:
                        pegadas.add(len(items))
                    items.append((limpio(f.get("t")), float(w.get("s", -1)), float(w.get("e", -1))))
                    palabra_de.append(p if isinstance(p, int) else (palabra_de[-1] + (0 if f.get("pegada") else 1) if palabra_de else 0))
            elif pals_sb:
                for k, w in enumerate(pals_sb):
                    if limpio(w.get("t")):
                        items.append((limpio(w.get("t")), float(w.get("s", 0) or 0), float(w.get("e", 0) or 0)))
                        palabra_de.append(k)
            else:
                # Sin tiempos por palabra ninguna suena: el texto, con su fondo.
                items = [(t, -1.0, -1.0) for t in limpio(sb.get("texto")).split()]
                palabra_de = list(range(len(items)))
            if not items:
                continue
            vis: list[list[tuple[str, float, float, float, bool]]] = []
            cur: list[tuple[str, float, float, float, bool]] = []
            cur_w = 0.0
            for k, (wt, s, e2) in enumerate(items):
                wpx = medir(wt) + extra
                pg = k in pegadas
                if cur and (k in cortes_lin if fichas_pag else cur_w + esp_w + wpx > usable):
                    vis.append(cur)
                    cur, cur_w = [(wt, s, e2, wpx, pg)], wpx
                else:
                    cur.append((wt, s, e2, wpx, pg))
                    cur_w = cur_w + (0.0 if pg else esp_w) + wpx if len(cur) > 1 else wpx
            if cur:
                vis.append(cur)
            n_lin = len(vis)
            anchos_lin = [sum(x[3] for x in lw) + esp_w * sum(1 for x in lw[1:] if not x[4]) for lw in vis]
            if an_sub is not None:
                sub_animado(sb, ini, fin, vis, anchos_lin, palabra_de, fichas_pag is not None)
                continue
            if e["fondo"] == "bloque":
                # Una tarjeta para todos los renglones, centrada en la caja: lo que mide el renglón más ancho más su
                # margen. Si el navegador partió la línea (sin máximo de renglones), la tarjeta llena la caja, como un
                # `inline-block` que se parte.
                tw = (max(anchos_lin) + 2 * fondo["x"] * letra) if fichas_pag or n_lin == 1 else caja_w
                th = n_lin * line_h + 2 * fondo["y"] * letra
                lineas.append(
                    f"Dialogue: 0,{tiempo(ini)},{tiempo(fin)},Tarjeta,,0,0,0,,"
                    f"{{\\an7\\pos({round(cx - tw / 2, 1)},{round(centro - th / 2, 1)})\\p1}}"
                    f"{_rect_redondeado(tw, th, e['fondoRadio'] * letra)}{{\\p0}}"
                )
            for li, lw in enumerate(vis):
                ly = round(cy + (li - (n_lin - 1) / 2) * line_h)
                pos = f"{{\\an5\\pos({cx},{ly})}}"
                sep = lambda k: "" if k == 0 or lw[k][4] else sep_pal  # noqa: E731

                def renglon(marcar) -> str:
                    # Un cambio de color corta el ajuste entre letras de libass (el navegador no lo corta): la etiqueta
                    # que cierra una palabra va tras el espacio que la sigue, porque «, » y «. » se ajustan en Inter.
                    out = ""
                    for k, (wt, *_r) in enumerate(lw):
                        s_k = sep(k)
                        cierre = re.search(r"(?:\{[^}]*\})+$", out) if s_k == " " else None
                        out = (out[: cierre.start()] + " " + cierre.group(0)) if cierre else out + s_k
                        out += marcar(k, wt)
                    return out

                if fondo and e["fondo"] != "bloque":
                    # La placa (o la banda, difusa) del renglón, dibujada: el ancho medido del renglón más su margen, y
                    # de alto el del fondo de un `span` en el CSS más el suyo, centrada en el renglón.
                    rw = anchos_lin[li] + 2 * fondo["x"] * letra
                    rh = alto_fondo + 2 * fondo["y"] * letra
                    ry = centro + (li - (n_lin - 1) / 2) * line_h
                    difuso = f"\\blur{round(fondo['difuso'] * letra / BLUR_LIBASS, 2)}" if e["fondo"] == "banda" else ""
                    lineas.append(
                        f"Dialogue: 0,{tiempo(ini)},{tiempo(fin)},Tarjeta,,0,0,0,,"
                        f"{{\\an7\\pos({round(cx - rw / 2, 1)},{round(ry - rh / 2, 1)}){difuso}\\p1}}"
                        f"{_rect_redondeado(rw, rh, min(e['fondoRadio'] * letra, rh / 2))}{{\\p0}}"
                    )
                # La línea se emite por tramos de tiempo, uno por palabra activa, y libass la maqueta entera: la palabra
                # marcada cae justo donde va (T1 de la auditoría 22.A).
                tramos_t = [(max(s, ini), min(e2, fin)) for _, s, e2, _, _ in lw]
                cortes = sorted({ini, fin} | {t for par in tramos_t for t in par if ini < t < fin})
                grupos: list[list] = []
                for a, b in zip(cortes, cortes[1:]):
                    if b - a < 0.001:
                        continue
                    medio = (a + b) / 2
                    act = next((k for k, (s2, e2) in enumerate(tramos_t) if s2 <= medio <= e2), -1)
                    if grupos and grupos[-1][2] == act:
                        grupos[-1][1] = b
                    else:
                        grupos.append([a, b, act])
                for a, b, act in grupos:
                    t_ab = f"{tiempo(a)},{tiempo(b)}"
                    if e["activa"] == "pildora":
                        # La píldora: un dibujo redondeado del acento bajo la palabra que suena, del ancho que la
                        # palabra ocupa con su margen y del alto del fondo de un `span`.
                        if act >= 0:
                            x0 = cx - anchos_lin[li] / 2 + sum(lw[j][3] + (0.0 if lw[j + 1][4] else esp_w) for j in range(act))
                            ry = centro + (li - (n_lin - 1) / 2) * line_h
                            pw, ph = lw[act][3], alto_fondo
                            lineas.append(
                                f"Dialogue: 0,{t_ab},Pildora,,0,0,0,,{{\\an7\\pos({round(x0, 1)},{round(ry - ph / 2, 1)})\\p1}}"
                                f"{_rect_redondeado(pw, ph, min(pild['radio'] * letra, ph / 2))}{{\\p0}}"
                            )
                        marca = lambda wt: f"{{\\c{_hex_to_ass(pild['letra'])}\\bord0}}{wt}{{\\c{color_pri}\\bord{borde}}}"  # noqa: E731
                    elif e["activa"] == "halo":
                        # El halo: la palabra en el acento, difuminada, debajo de la línea.
                        if act >= 0:
                            lineas.append(
                                f"Dialogue: 0,{t_ab},Base,,0,0,0,,{pos}{{\\bord0\\shad0\\1a&HFF&}}"
                                + renglon(lambda k, wt: f"{{\\1c{color_acc}\\1a{_color_ass(e['acento'], halo['opacidad'])[2:4]}&\\blur{sigma}}}{wt}{{\\1a&HFF&\\blur0}}" if k == act else wt)
                            )
                        marca = lambda wt: f"{{\\c{color_acc}}}{wt}{{\\c{color_pri}}}"  # noqa: E731
                    else:
                        marca = lambda wt: f"{{\\c{color_acc}}}{wt}{{\\c{color_pri}}}"  # noqa: E731
                    lineas.append(
                        f"Dialogue: 1,{t_ab},Base,,0,0,0,,{pos}" + renglon(lambda k, wt: marca(wt) if k == act else wt)
                    )
    else:
        for ini, fin, texto in bloques_:
            palabras = limpio(texto).split()
            if not palabras:
                continue
            larga = max(range(len(palabras)), key=lambda i: len(re.sub(r"\W", "", palabras[i])))
            palabras[larga] = f"{{\\c{color_acc}}}" + palabras[larga] + f"{{\\c{color_pri}}}"
            lineas.append(f"Dialogue: 1,{tiempo(ini)},{tiempo(fin)},Base,,0,0,0,,{pos_sub}{' '.join(palabras)}")
    # Los textos encima del video (#219), como los dibujan la previa y Remotion (`cssTexto`): por cada tramo de su
    # animación (uno solo si no anima), la caja (capa 0), la sombra difusa de cada renglón (capa 0, encima) y su letra
    # (capa 1). Van antes que los subtítulos: en su capa, un subtítulo queda encima, como en el CSS.
    textos_ass: list[str] = []
    for ov in (textos or []):
        t0 = max(0.0, float(ov.get("desde", 0) or 0))
        t1 = max(t0 + 0.1, float(ov.get("hasta", t0 + 2) or (t0 + 2)))
        texto_ov = re.sub(r"[{}\\]", "", str(ov.get("texto") or ""))
        if not texto_ov.strip():
            continue
        tpl = plantilla_texto(ov)
        px = round(float(ov.get("x", 0.5) or 0.5) * ancho)
        # El centro de la caja, como el `top` del CSS (sin redondear).
        py = float(ov.get("y", 0.22) or 0.22) * alto
        esc = round(float(ov.get("escala", 1.0) or 1.0) * 100)
        k_esc = esc / 100
        col = _hex_to_ass(str(ov.get("color") or MEDIDAS_SUB["color"]), "&H00FFFFFF&")
        a_ov = anim_resuelta(str(ov.get("animacion") or MEDIDAS_SUB["animacion"]), ov.get("anim"), texto=True)
        trozos = piezas_texto(texto_ov, a_ov if a_ov is not None and not a_ov.get("legado") else None)
        caja_ov = caja_texto(ov, ancho, alto, est.get("tamano"), trozos["piezas"])
        letra_ov = caja_ov["letra"]
        familia, negrita, clave = cara_texto(ov)
        espaciado_ov = round(tpl["espaciado"] * letra_ov, 2)
        alto_lin = MEDIDAS_SUB["interlineadoTextos"] * letra_ov
        base_nav, base_ass = bases_texto(familia, letra_ov)
        # El navegador asienta la letra en px enteros, y un relleno con fracción de px la baja esa fracción (medido
        # con Chrome: el `translate(-50%)` cuenta el relleno sin ella).
        sobra = tpl["rellenoY"] % 1
        filas = caja_ov["filas"]
        # El cursor de Máquina de escribir no ocupa sitio, como el `width: 0` del CSS.
        cursor_ov = f"{{\\fsp{-round(ancho_em('|', 0, clave) * letra_ov, 2)}}}|{{\\fsp{espaciado_ov}}}"
        # Sin espaciado, sin `\\fsp`: con él, libass no ajusta los pares de letras (el navegador sí).
        fsp_ov = f"\\fsp{espaciado_ov}" if espaciado_ov else ""
        fuente_ov = (
            f"\\an5\\q2\\fn{nombre_ass(familia)}\\fs{tamano_ass(familia, letra_ov)}\\b{negrita}"
            f"{fsp_ov}\\shad0"
        )
        sombra_ov = "\\1c&H000000&\\bord0"
        alfa_sombra = round(255 * (1 - tpl["sombraOpacidad"]))
        # La caja: el borde por fuera del relleno, y el fondo del texto (el suyo, opaco) o el de la plantilla.
        con_fondo = bool(ov.get("fondo")) or tpl["fondoOpacidad"] > 0
        if con_fondo or tpl["borde"] > 0:
            ancho_caja = caja_ov["ancho"] - 2 * tpl["borde"]
            alto_caja = caja_ov["alto"] - 2 * tpl["borde"]
            radio = max(0.0, min(tpl["radio"], caja_ov["ancho"] / 2, caja_ov["alto"] / 2) - tpl["borde"])
            fondo_ov = str(ov.get("fondo") or tpl["fondoColor"])
            alfa_fondo = 0 if ov.get("fondo") else round(255 * (1 - tpl["fondoOpacidad"])) if con_fondo else 255
            dibujo = _rect_redondeado(ancho_caja, alto_caja, radio)
        else:
            dibujo = ""
        # Los tramos: los de su animación (22.C2), los de antes (`fade`, `pop` y `slide` sin `anim`) o uno quieto.
        if a_ov is None:
            quieta = {"op": 1.0, "s": 1.0, "dy": 0.0}
            poses, u = [(t0, quieta), (t1, quieta)], None
        elif a_ov.get("legado"):
            poses, u = [(t0 + x, p) for x, p in poses_legado(a_ov["id"], t1 - t0, letra_ov)], None
        else:
            u = unidad_texto({"desde": t0, "hasta": t1}, a_ov, trozos["piezas"])
            ts = sorted({u["ini"], u["fin"]} | set(cortes_anim(a_ov, u)))
            poses = [(x, estado_anim(a_ov, u, x)) for x in ts]
        palabras_ov = {p["w"] for p in trozos["piezas"]}
        for (x0, st0), (x1, st1) in zip(poses, poses[1:]):
            if x1 - x0 < 0.001:
                continue
            ms = max(1, round((x1 - x0) * 1000))
            t_ab = f"{tiempo(x0)},{tiempo(x1)}"
            if dibujo:
                g = pose_ass(st0, st1, ms, px, py, (alfa_fondo, 0, None), bord=round(tpl["borde"] * k_esc, 2),
                             centro_xy=(px, py), em=letra_ov, fsc=esc, mover=k_esc, exacto=True)
                textos_ass.append(
                    f"Dialogue: 0,{t_ab},Overlay,,0,0,0,,{{\\an5\\shad0\\1c{_hex_to_ass(fondo_ov)}"
                    f"\\3c{_hex_to_ass(tpl['bordeColor'])}\\bord{round(tpl['borde'] * k_esc, 2)}{g['todo']}\\p1}}"
                    f"{dibujo}{{\\p0}}"
                )
            moviendo, escondidas = por_palabra(palabras_ov, st0, st1)
            for solo in [None, *moviendo]:
                pal = (st0["pal"][solo], st1["pal"][solo]) if solo is not None else None
                if solo is None:
                    ve = lambda w, m=moviendo, e_=escondidas: w not in m and w not in e_  # noqa: E731
                else:
                    ve = lambda w, solo=solo: w == solo  # noqa: E731
                for li, fila in enumerate(filas):
                    if not fila or (solo is not None and all(p["w"] != solo for p in fila)):
                        continue
                    # El renglón de libass, del ancho del del navegador (`ancho_libass_em`).
                    txt_fila = "".join((p["antes"] if j else "") + p["t"] for j, p in enumerate(fila))
                    en_libass = ancho_libass_em(txt_fila, tpl["espaciado"], clave, ajuste=not tpl["espaciado"])
                    k_ancho = ancho_em(txt_fila, tpl["espaciado"], clave, ajuste=not tpl["espaciado"]) / en_libass if en_libass else 1.0
                    # Donde cae su línea de base en el navegador, y el centro del renglón de libass que la pone ahí.
                    base_y = math.floor(py + sobra + (li - (len(filas) - 1) / 2) * alto_lin + base_nav + 0.5)
                    ly = base_y - base_ass
                    for capa, y_capa, base, propios in (
                        (0, ly + tpl["sombraY"], alfa_sombra, sombra_ov),
                        (1, ly, 0, f"\\1c{col}\\bord0"),
                    ):
                        g = pose_ass(st0, st1, ms, px, y_capa, (base, None, None),
                                     blur=round(tpl["sombraDifuso"] / 2 / BLUR_LIBASS * k_esc, 2) if capa == 0 else None,
                                     palabra=pal, centro_xy=(px, py), em=letra_ov, fsc=esc, mover=k_esc, exacto=True,
                                     ancho_k=k_ancho)
                        cuerpo = renglon_animado(fila, st0, lambda j, t: t, ve, g["alfa"], cursor_ov)
                        textos_ass.append(
                            f"Dialogue: {capa},{t_ab},Overlay,,0,0,0,,{{{fuente_ov}{propios}{g['todo']}}}{cuerpo}"
                        )
    return cabeza + "\n".join(textos_ass + lineas) + "\n"


def _reemplazar_seguro(tmp: Path, destino: Path) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    for i in range(6):
        try:
            os.replace(tmp, destino)
            return
        except PermissionError:
            if i == 5:
                break
            time.sleep(0.25)
    shutil.copy2(tmp, destino)
    tmp.unlink(missing_ok=True)


# El export entero se reutiliza si no cambió nada de lo que define el MP4 (Spec 21.C). La clave es un hash de los
# argumentos (el preset de exportación, el formato, la salida), cada clip, `recortes.json` y los audios que nombra, las
# voces, guiones y portadas del proyecto, el código de los scripts de video-base y de los procesos de Hermit (Whisper),
# las fuentes, el encoder de hardware medido y la clave del código de la capa de subtítulos (`overlays/clave.mjs`, la de
# la Spec 21.B, con props vacías: las props salen de lo demás). Va en `revision/exportar.clave` con el tamaño y la fecha
# del MP4 que dejó: se borra antes de exportar y se escribe solo si el export acabó bien.
REGISTRO = "exportar.clave"
# El del export de solo el audio, aparte: exportar el audio no le quita al MP4 el suyo.
REGISTRO_AUDIO = "exportar-audio.clave"
# Lo que pesa menos que esto entra por su contenido (un guardado que no cambia nada no cuenta); lo más grande (clips,
# audios, imágenes), por tamaño y fecha, sin leerlo.
POR_CONTENIDO = 1 << 20


def _huella(ruta: Path) -> str:
    try:
        st = ruta.stat()
    except OSError:
        return "-"
    if not ruta.is_file():
        return "-"
    if st.st_size < POR_CONTENIDO:
        return hashlib.sha256(ruta.read_bytes()).hexdigest()
    return f"{st.st_size}:{st.st_mtime_ns}"


def _huellas(carpeta: Path) -> list[tuple[str, str]]:
    """Cada archivo de `carpeta` (con subcarpetas, sin cachés de Python ni dependencias), con su huella."""
    if not carpeta.is_dir():
        return []
    return [(f.relative_to(carpeta).as_posix(), _huella(f)) for f in sorted(carpeta.rglob("*"))
            if f.is_file() and not {"__pycache__", "node_modules"} & set(f.relative_to(carpeta).parts)]


def _clave_capa(overlays: Path) -> str:
    """La clave del código de la capa de subtítulos y textos (`claveOverlays` de la Spec 21.B con props vacías): cambia
    con su código, sus fuentes y la versión de Remotion."""
    js = "const [, url, raiz] = process.argv; const { claveOverlays } = await import(url); console.log(claveOverlays({}, raiz))"
    try:
        r = subprocess.run(["node", "--input-type=module", "-e", js, (overlays / "clave.mjs").as_uri(), str(overlays)],
                           capture_output=True, text=True, timeout=60)
        return r.stdout.strip() if r.returncode == 0 else "-"
    except (OSError, subprocess.TimeoutExpired):
        return "-"


def clave_exportar(argv: list[str], proyecto: Path, clips: list[Path], encoder: str, procesos: Path,
                   overlays: Path = SKILL / "overlays", scripts: Path = BASE,
                   originales: dict[Path, Path] | None = None) -> str:
    """La clave de todo lo que define el MP4 de este export (ver REGISTRO). `argv` sin el programa. Cada audio entra por
    el archivo que se lee de verdad (`archivo_de_audio`)."""
    h = hashlib.sha256()

    def parte(nombre: str, valor) -> None:
        datos = json.dumps(valor, ensure_ascii=False).encode("utf-8")
        h.update(f"{nombre}\0{len(datos)}\0".encode("utf-8"))
        h.update(datos)

    parte("args", [a for a in argv if a != "--sin-cache"])
    parte("clips", [(str(c), _huella(c)) for c in clips])
    recortes = proyecto / "recortes.json"
    parte("recortes", _huella(recortes))
    try:
        audios = json.loads(recortes.read_text(encoding="utf-8")).get("audios") or []
    except Exception:
        audios = []
    srcs = [a["src"] for a in audios if isinstance(a, dict) and isinstance(a.get("src"), str)]
    parte("audios", [(s, _huella(archivo_de_audio(s, proyecto, originales or {}))) for s in srcs])
    try:
        imagenes = imagenes_del_doc(json.loads(recortes.read_text(encoding="utf-8")).get("imagenes"))
    except Exception:
        imagenes = []
    if imagenes:  # sin ninguna, la clave de antes
        parte("imagenes", [(im["src"], _huella(proyecto / im["src"])) for im in imagenes])
    try:
        efectos = efectos_del_doc(json.loads(recortes.read_text(encoding="utf-8")).get("efectos"))
    except Exception:
        efectos = []
    if efectos:  # sin ninguno, la clave de antes
        parte("efectos", _huella(MASCARAS_JS))
    for carpeta in ("voces", "dialogos", "portada"):
        parte(carpeta, _huellas(proyecto / carpeta))
    parte("portadas", [(p, _huella(proyecto / p)) for p in ("portada.png", "public/portada.png")])
    parte("scripts", _huellas(scripts))
    parte("fuentes", _huellas(SKILL / "assets" / "fonts"))
    parte("procesos", _huellas(procesos))
    parte("encoder", encoder)
    parte("capa", _clave_capa(overlays))
    return h.hexdigest()


def _sigue(registro: Path, clave: str, final: Path) -> bool:
    """Si el MP4 de la última vez es el de esta clave: el registro lo dice y el archivo no cambió desde entonces."""
    try:
        r = json.loads(registro.read_text(encoding="utf-8"))
        st = final.stat()
    except (OSError, ValueError):
        return False
    return (r.get("clave") == clave and r.get("salida") == str(final)
            and r.get("tamano") == st.st_size and r.get("mtime_ns") == st.st_mtime_ns)


def _escenas(registro: Path) -> list[dict]:
    """Las escenas de ese MP4 que no dicen lo de su guion: solo las tiene uno que exportó el Editor."""
    try:
        return json.loads(registro.read_text(encoding="utf-8")).get("escenas") or []
    except (OSError, ValueError):
        return []


def _emitir_escenas(escenas: list[dict]) -> None:
    """Una línea por escena que no dice lo de su guion, para el aviso del Editor (`leerEscenaDistinta` de
    shared/recortes.ts). Solo ASCII: el servidor lee la salida a trozos, y uno podría partir una tilde."""
    for e in escenas:
        _linea("HERMIT_GUION: " + json.dumps(e))


def _parar(motivo: str) -> NoReturn:
    """Acaba sin exportar por algo que la persona puede arreglar: `motivo` es una frase corta para ella, que el Editor
    enseña (`leerMotivo` de shared/recortes.ts; solo ASCII, como `HERMIT_GUION`). Nunca un error crudo ni una ruta."""
    _linea("HERMIT_MOTIVO: " + json.dumps(motivo))
    sys.exit(motivo)


def _apuntar(registro: Path, clave: str, final: Path, escenas: list[dict]) -> None:
    st = final.stat()
    # `ascii`: la ruta del MP4 puede llevar bytes que no son UTF-8.
    guardar_json(registro, {"clave": clave, "salida": str(final), "tamano": st.st_size, "mtime_ns": st.st_mtime_ns,
                            **({"escenas": escenas} if escenas else {})}, indent=None, salto=False, ascii=True)


def exportar_audio(montaje: Montaje, formato: str, audio_id: str | None, extras: list[dict],
                   voz_rangos: list[tuple[float, float]], largo: float, es_post: bool, audio_bitrate: str, cache: Cache,
                   revision: Path, destino: Path) -> None:
    """El export de solo el audio (Spec 15.L) a `destino`. La mezcla entera es el audio del MP4: el mismo grafo y el
    mismo master; en M4A, el archivo mismo que lleva el MP4, de la caché. Un audio (`audio_id`) es ese grafo restringido
    a él (`audio_de_uno`), sin master: suena como en el Editor. Si no suena nada, lo dice y no deja archivo."""
    tmp = destino.with_name(f"_{destino.name}")
    _emitir_progreso(40, "Mezclando el audio")
    if audio_id:
        propios = [ex for ex in extras if ex.get("id") == audio_id]
        if not propios:
            sys.exit(f"No hay un audio «{audio_id}» que suene en la línea de tiempo.")
        mezclar(audio_de_uno(propios, voz_rangos, largo, not es_post), revision, False, formato, audio_bitrate, tmp)
    elif formato == "m4a":
        hecho, _ = hacer_audio(montaje, cache, audio_bitrate)
        shutil.copyfile(hecho, tmp)
    else:
        mezclar(montaje.audio, revision, True, formato, audio_bitrate, tmp)
    if en_silencio(tmp):
        tmp.unlink()
        _parar("Ese audio no suena: quítale el silencio o súbele el volumen." if audio_id else
               "No suena nada: añade música o una voz, o sube el volumen.")
    _reemplazar_seguro(tmp, destino)


def main() -> None:
    reloj = time.perf_counter()
    # `--hasta NN=s`: dónde acaba ese clip, en vez de su corte (lo que suena o pasa tras la última palabra).
    hasta = {}
    for i, a in enumerate(sys.argv):
        if a == "--hasta" and i + 1 < len(sys.argv):
            n, s = sys.argv[i + 1].split("=")
            hasta[f"esc-{int(n):02d}"] = float(s)
    banderas_con_valor = {"--hasta", "--estilo", "--en", "--formato", "--duracion", "--resolucion", "--fps", "--bitrate", "--codec", "--audiobitrate", "--fuentes", "--salida", "--solo-audio", "--audio-id", "--audios"}
    ignorar_indices: set[int] = set()
    for i, a in enumerate(sys.argv[1:], start=1):
        if a in banderas_con_valor and i + 1 < len(sys.argv):
            ignorar_indices.add(i + 1)
    args = [a for i, a in enumerate(sys.argv[1:], start=1) if not a.startswith("--") and i not in ignorar_indices]
    if not args:
        sys.exit(__doc__)
    if "--estilo" not in sys.argv[:-1]:
        sys.exit("Falta --estilo <nombre>: lo pone la skill que lo llama.")
    estilo = sys.argv[sys.argv.index("--estilo") + 1]
    nombre = args[0]
    es_post = "--post" in sys.argv
    fuentes_arg = sys.argv[sys.argv.index("--fuentes") + 1] if "--fuentes" in sys.argv[:-1] else ""
    salida_arg = sys.argv[sys.argv.index("--salida") + 1] if "--salida" in sys.argv[:-1] else ""
    formato = sys.argv[sys.argv.index("--formato") + 1] if "--formato" in sys.argv else "vertical"
    if formato not in FORMATOS:
        sys.exit('--formato es "vertical", "horizontal" o "cuadrado".')
    solo_audio = sys.argv[sys.argv.index("--solo-audio") + 1] if "--solo-audio" in sys.argv[:-1] else None
    audio_id = sys.argv[sys.argv.index("--audio-id") + 1] if "--audio-id" in sys.argv[:-1] else None
    if solo_audio is not None and solo_audio not in FORMATOS_AUDIO:
        sys.exit('--solo-audio es "wav" o "m4a".')
    if audio_id is not None and solo_audio is None:
        sys.exit("--audio-id va con --solo-audio wav|m4a.")
    exportar_cfg: dict = {}
    _emitir_progreso(5, "Leyendo clips" if es_post else "Leyendo clips y transcripción")
    ancho, alto = FORMATOS[formato]
    clip_ids_inicial: list[str] = []
    originales: dict[Path, Path] = {}
    if fuentes_arg:
        lista_f = json.loads(Path(fuentes_arg).read_text(encoding="utf-8"))
        clips = []
        for item in lista_f:
            ruta_f = Path(str(item["ruta"]))
            if not ruta_f.is_absolute():
                ruta_f = (PROYECTO / ruta_f).resolve()
            if not ruta_f.exists():
                sys.exit(f"No existe la fuente de video: {ruta_f}")
            clips.append(ruta_f)
            clip_ids_inicial.append(str(item["id"]))
            originales.update({Path(a).resolve(): ruta_f for a in item.get("archivos") or []})
        if not clips:
            sys.exit("Lista de fuentes vacía.")
    else:
        clips = sorted((PROYECTO / "clips").glob("esc-*.mp4"))
        clip_ids_inicial = [c.stem for c in clips]
    # Los audios que se guardaron con la ruta de una carpeta donde el proyecto ya no está, y dónde está cada uno ahora: lo
    # dice el servidor (`rutaDeAhora` de server/recortes.ts), y aquí no se repite su regla.
    if "--audios" in sys.argv[:-1]:
        traidos = json.loads(Path(sys.argv[sys.argv.index("--audios") + 1]).read_text(encoding="utf-8"))["audios"]
        for guardada, ahora in traidos.items():
            originales[(PROYECTO / guardada).resolve()] = archivo_de_audio(ahora, PROYECTO, originales)
    # Las fuentes que declara `recortes.json` (Spec 15.H) van tras las descubiertas; su orden lo da `orden`. Un proyecto
    # que las declara puede no tener ninguna: es un proyecto vacío, y su video es un fondo negro.
    declaradas = fuentes_declaradas()
    descubiertos = len(clips)
    for fid, ruta in declaradas or []:
        if fid not in clip_ids_inicial:
            clips.append(ruta)
            clip_ids_inicial.append(fid)
    if not clips and declaradas is None:
        sys.exit("No hay clips en clips/esc-*.mp4.")
    revision = PROYECTO / "revision"
    revision.mkdir(exist_ok=True)
    (PROYECTO / "out").mkdir(exist_ok=True)
    # El Python de Hermit y Whisper, y el encoder de video, de video-base.
    from hermit import (MODELOS, PROCESOS, cobertura, encoder_medido, encoder_para, encoder_software, es_hardware,
                        python_hermit, transcribir)

    final = Path(salida_arg).resolve() if salida_arg else (PROYECTO / "out" / f"{estilo}-{nombre}.mp4")
    final_tmp = final.with_name(f"_{final.name}")
    # Lo que dejó un export cancelado a mitad (el MP4 nuevo sin acabar y el de `portada.mjs`): `_` lo esconde de las
    # galerías, y aquí se borra.
    for resto in (final_tmp, final_tmp.with_name(f"{final_tmp.stem}.portada-tmp.mp4")):
        resto.unlink(missing_ok=True)
    # Lo que deja este export: el MP4 o, con `--solo-audio`, su audio (Spec 15.L), con su propio registro.
    hecho = destino_audio(final, solo_audio, audio_id) if solo_audio else final
    hecho.with_name(f"_{hecho.name}").unlink(missing_ok=True)
    registro = revision / (REGISTRO_AUDIO if solo_audio else REGISTRO)
    clave = clave_exportar(sys.argv[1:], PROYECTO, clips, encoder_medido(), PROCESOS, originales=originales)
    # El «Exportar» del Editor corre con HERMIT_RENDER=editor (`server/recortes.ts`): la persona ve el video y decide, así
    # que la puerta del guion le avisa y no lo para (Spec 15.F). Va en el entorno y no en una bandera para no cambiar la
    # clave. Un MP4 con escenas que no dicen lo suyo solo lo reutiliza el Editor: a mano, la puerta vuelve a mirar.
    del_editor = os.environ.get("HERMIT_RENDER") == "editor"
    distintas = _escenas(registro)
    if "--sin-cache" not in sys.argv and _sigue(registro, clave, hecho) and (del_editor or not distintas):
        _emitir_escenas(distintas)
        _etapa("Sin cambios", reloj)
        _emitir_progreso(100, "Completado")
        print(f"Nada cambió desde el último export: se reutiliza {hecho}")
        print(f"Listo: {hecho}")
        return
    registro.unlink(missing_ok=True)
    cache = Cache(revision / CACHE, "--sin-cache" in sys.argv)
    reloj = _etapa("Leer clips", reloj)
    # `recortes.json` (lo escribe el editor de la app, en la carpeta del proyecto): por clip, `desde` (segundos del
    # inicio a quitar — los ruidos y murmullos de arranque) y `hasta` (fin absoluto, en vez del corte automático),
    # `transicion` para el borde con el siguiente clip, y ajustes de audio (volumen/silencio/audioSeparado).
    # Acepta v1 (mapa plano) y v2 ({version:2, clips:{...}, audios:[...]}).
    recortes = {}
    orden_manual: list[str] = []
    audios_extra = []
    pista_video: dict = {}
    pista_audio: dict = {}
    textos_extra: list[dict] = []
    # None = la clave no está en recortes.json (auto desde la transcripción); lista (aunque vacía) = lo que el
    # editor guardó, y una lista vacía significa «sin subtítulos», no «genéralos».
    subtitulos_edit: list[dict] | None = None
    imagenes: list[dict] = []
    efectos: list[dict] = []
    sub_estilo: dict = {}
    rf = PROYECTO / "recortes.json"
    if rf.exists():
        try:
            leido = json.loads(rf.read_text(encoding="utf-8"))
            if isinstance(leido, dict) and leido.get("version") == 2 and isinstance(leido.get("clips"), dict):
                recortes = leido.get("clips") or {}
                orden_manual = [str(x) for x in (leido.get("orden") or []) if isinstance(x, str)]
                audios_extra = leido.get("audios") if isinstance(leido.get("audios"), list) else []
                textos_extra = leido.get("textos") if isinstance(leido.get("textos"), list) else []
                imagenes = imagenes_del_doc(leido.get("imagenes"))
                efectos = efectos_del_doc(leido.get("efectos"))
                if isinstance(leido.get("subtitulos"), list):
                    subtitulos_edit = leido["subtitulos"]
                sub_estilo = leido.get("subEstilo") if isinstance(leido.get("subEstilo"), dict) else {}
                pista_video = leido.get("pistaVideo") if isinstance(leido.get("pistaVideo"), dict) else {}
                pista_audio = leido.get("pistaAudio") if isinstance(leido.get("pistaAudio"), dict) else {}
                exportar_cfg = leido.get("exportar") if isinstance(leido.get("exportar"), dict) else {}
                fmt_doc = leido.get("formato")
                if fmt_doc in FORMATOS and "--formato" not in sys.argv:
                    formato = fmt_doc
            elif isinstance(leido, dict):
                recortes = leido
        except Exception:
            recortes = {}
    if es_post:
        tts = {}
        voz = [[] for _ in clips]
        cortes = []
        for i, c in enumerate(clips):
            _emitir_progreso(5 + int(i / max(1, len(clips)) * 9), f"Midiendo clips {i + 1}/{len(clips)}")
            cortes.append(duracion(c))
        reloj = _etapa("Medir clips", reloj)
    else:
        # Las escenas con `voces/esc-NN.json` suenan con TTS por personaje (voz_tts.py, de video-base): su audio y sus
        # subtítulos salen del guion, no de lo que oiga Whisper en el clip. Se preparan antes de transcribir para no
        # gastar Whisper en ellas.
        from voz_tts import preparar as preparar_tts
        tts = preparar_tts(PROYECTO, clips[:descubiertos], revision)
        reloj = _etapa("Voces TTS", reloj)
        # Whisper solo donde hace falta (Spec 15.H): para el corte automático de un clip sin `hasta` (o de una copia sin
        # el suyo, que se corta donde su clip), para los subtítulos automáticos y para la puerta del guion. Nunca en una
        # imagen.
        # El export de solo el audio no lleva subtítulos: no hay que oír nada para ellos.
        auto_subs = subtitulos_edit is None and "--sin-subtitulos" not in sys.argv and not solo_audio
        sin_hasta = set() if "--sin-recortar" in sys.argv else {
            cid for cid in clip_ids_inicial if cid not in hasta and not float((recortes.get(cid) or {}).get("hasta") or 0) > 0}
        if "--sin-recortar" not in sys.argv:
            for aj in recortes.values():
                if isinstance(aj, dict) and aj.get("fuente") in clip_ids_inicial and aj["fuente"] not in hasta \
                        and aj.get("congelarEn") is None and not float(aj.get("hasta") or 0) > 0:
                    sin_hasta.add(aj["fuente"])

        def oir(c: Path, cid: str) -> bool:
            if es_imagen(c):
                return False
            return auto_subs or cid in sin_hasta or (PROYECTO / "dialogos" / f"{c.stem}.txt").exists()

        # Clip por clip: de todo junto, Whisper puede dar un solo segmento largo y los subtítulos caerían donde no se habla.
        # Con lo que oye en cada uno se corta su final muerto (`corte`), salvo `--sin-recortar`.
        # Lo que oyó Whisper en cada clip se guarda en la caché (`whisper.json`), por el clip y por Whisper (su código,
        # sus modelos y su Python): un clip que no cambió no se vuelve a transcribir.
        voz: list[list[dict]] = [[] for _ in clips]
        oido = Whisper(cache, PROCESOS, MODELOS, python_hermit)
        oidos: dict = {}
        for i, c in enumerate(clips):
            _emitir_progreso(8 + int(i / max(1, len(clips)) * 6), f"Analizando clip {i + 1}/{len(clips)}")
            if i < descubiertos and c.stem in tts:
                voz[i] = tts[c.stem]["segmentos"]
                oidos[clip_ids_inicial[i]] = {"huella": _huella(c)}
            elif oir(c, clip_ids_inicial[i]) and con_audio(c):
                voz[i], guardado = oido.de(c, transcribir)
                reloj = _etapa("Whisper", reloj, c.stem + (" (de la caché)" if guardado else ""))
                oidos[clip_ids_inicial[i]] = {"huella": _huella(c), "segmentos": [
                    {"start": float(s["start"]), "end": float(s["end"]), "text": str(s["text"])} for s in voz[i]]}
        oido.guardar()
        # Lo que oyó en cada clip, en sus segundos: la pista de subtítulos del Editor sale de lo mismo (Spec 15.E). Y su
        # corte automático tal cual, sin redondear: es el que enseña el Editor (Spec 15.F).
        cortes = [corte(c, p) for c, p in zip(clips, voz)]
        for cid, fin in zip(clip_ids_inicial, cortes):
            if cid in oidos:
                oidos[cid]["fin"] = fin
        guardar_transcripciones(revision, oidos)
        _emitir_progreso(14, "Preparando montaje")
        if "--sin-recortar" in sys.argv:
            cortes = [duracion(c) for c in clips]
    for i, c in enumerate(clips):
        cid = clip_ids_inicial[i]
        if cid in hasta:
            cortes[i] = min(duracion(c), round(hasta[cid] * FPS) / FPS)

    clip_ids = list(clip_ids_inicial)
    clip_por_stem = {cid: (c, v, co) for cid, c, v, co in zip(clip_ids_inicial, clips, voz, cortes)}
    for cid, aj in recortes.items():
        if cid in clip_por_stem or not isinstance(aj, dict):
            continue
        f_orig = aj.get("fuente")
        if isinstance(f_orig, str) and f_orig in clip_por_stem:
            c0, v0, co0 = clip_por_stem[f_orig]
            clips.append(c0)
            voz.append(v0)
            cortes.append(duracion(c0) if aj.get("congelarEn") is not None else co0)
            clip_ids.append(cid)
    if orden_manual:
        por_id = {cid: i for i, cid in enumerate(clip_ids)}
        usados = set()
        orden_idx = []
        for nom in orden_manual:
            if nom in por_id and nom not in usados:
                usados.add(nom)
                orden_idx.append(por_id[nom])
        for i, cid in enumerate(clip_ids):
            if cid not in usados:
                orden_idx.append(i)
        clips = [clips[i] for i in orden_idx]
        voz = [voz[i] for i in orden_idx]
        cortes = [cortes[i] for i in orden_idx]
        clip_ids = [clip_ids[i] for i in orden_idx]
    # El `hasta` del editor manda sobre el corte automático (y sobre `--hasta`: es lo último que decidió la persona).
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        h = float(r.get("hasta") or 0)
        if es_imagen(c) and r.get("congelarEn") is None and not h > 0:
            sys.exit(f"La imagen «{cid}» no dice cuánto dura: falta su `hasta` en recortes.json.")
        if r.get("congelarEn") is not None:
            cortes[i] = max(MIN_PEDAZO, min(30.0, h or 2.0))
        elif h > 0:
            cortes[i] = min(duracion(c), round(h * FPS) / FPS)

    # Lo que queda de cada clip, en segundos de su fuente: de `desde` a su fin (`hasta` o el corte automático),
    # menos los pedazos que la tijera del editor mandó quitar (`quita`: rangos [a, b] del clip).
    partes: list[list[list[float]]] = []
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        if r.get("congelarEn") is not None:
            d_f = max(MIN_PEDAZO, min(30.0, (float(r.get("hasta") or 2.0)) - float(r.get("desde") or 0.0)))
            partes.append([[0.0, d_f]])
            continue
        ini = min(max(0.0, float(r.get("desde") or 0)), max(0.0, cortes[i] - 0.5))
        segs = [[ini, cortes[i]]] if cortes[i] - ini >= MIN_PEDAZO else []
        for q in r.get("quita") or []:
            try:
                qa, qb = float(q[0]), float(q[1])
            except (TypeError, IndexError, ValueError):
                continue
            segs = quita(segs, max(0.0, qa), min(duracion(c), qb))
        partes.append([s for s in segs if s[1] - s[0] >= MIN_PEDAZO])

    # Un clip del que no queda nada (la tijera se lo llevó entero) sale del video: la unión salta de su vecino
    # anterior al siguiente, con la transición que ese anterior llevaba.
    vivos = [i for i, s in enumerate(partes) if sum(b - a for a, b in s) >= MIN_PEDAZO]
    if len(vivos) < len(clips):
        clips = [clips[i] for i in vivos]
        voz = [voz[i] for i in vivos]
        partes = [partes[i] for i in vivos]
        clip_ids = [clip_ids[i] for i in vivos]

    # `cortes` de recortes.json: los puntos donde el clip se parte en bloques propios (el «Cortar» del editor),
    # cada uno con su `transicion` de borde. Cada bloque entra en la cadena como un clip más: el `transicion`
    # del clip manda tras su último bloque, el de cada corte tras el suyo.
    piezas: list[dict] = []
    for i, (c, cid) in enumerate(zip(clips, clip_ids)):
        r = recortes.get(cid) or {}
        if r.get("congelarEn") is not None:
            tr = str(r.get("transicion") or "")
            piezas.append({"clip": i, "cid": cid, "segs": partes[i], "transicion": tr, "transicionDur": dur_transicion(tr, r.get("transicionDur")),
                           "transicionParams": r.get("transicionParams")})
            continue
        puntos = []
        for x in r.get("cortes") or []:
            try:
                t = float((x or {}).get("t"))
            except (TypeError, AttributeError):
                continue
            if 0.001 < t < duracion(c) - 0.001:
                tr = str((x or {}).get("transicion") or "")
                td = dur_transicion(tr, (x or {}).get("transicionDur"))
                puntos.append({"t": t, "transicion": tr if tr in TRANSICIONES else "", "transicionDur": max(0.15, min(2.0, td)),
                               "transicionParams": (x or {}).get("transicionParams")})
        puntos.sort(key=lambda x: x["t"])
        # Los tramos partidos en los cortes que caen dentro: el pedazo que acaba en un corte cierra su bloque.
        atomos = []
        for s, e in partes[i]:
            pts = [p for p in puntos if s + 0.001 < p["t"] < e - 0.001]
            prev = s
            for k, p in enumerate(pts + [None]):
                b = p["t"] if p else e
                if b - prev >= MIN_PEDAZO:
                    atomos.append([prev, b, p])
                prev = b
        bloques_clip = []
        nuevo = True
        for a, b, p in atomos:
            if nuevo:
                bloques_clip.append({"segs": [], "corte": None})
                nuevo = False
            bloques_clip[-1]["segs"].append([a, b])
            if p is not None:
                bloques_clip[-1]["corte"] = p
                nuevo = True
        trans_clip = str(r.get("transicion") or "")
        # El borde tras el último bloque es el del clip; el de cada uno de los otros, el de su corte.
        del_clip = {"transicion": trans_clip, "transicionDur": max(0.15, min(2.0, dur_transicion(trans_clip, r.get("transicionDur")))),
                    "transicionParams": r.get("transicionParams")}
        for k, bq in enumerate(bloques_clip):
            borde = bq["corte"] if k < len(bloques_clip) - 1 and bq["corte"] is not None else del_clip
            piezas.append({
                "clip": i,
                "cid": cid,
                "segs": bq["segs"],
                "transicion": borde["transicion"],
                "transicionDur": borde["transicionDur"],
                "transicionParams": borde["transicionParams"],
            })

    duras = []
    for p in piezas:
        r = recortes.get(p["cid"]) or {}
        vel = 1.0 if r.get("congelarEn") is not None else max(0.25, min(4.0, float(r.get("velocidad") or 1.0)))
        duras.append(sum(b - a for a, b in p["segs"]) / vel)
    total = sum(duras)
    if "--duracion" in sys.argv:
        i = sys.argv.index("--duracion") + 1
        if i >= len(sys.argv):
            sys.exit("--duracion necesita segundos o minutos, por ejemplo 30 s o 2 min.")
        objetivo = segundos(sys.argv[i])
        while piezas and total > objetivo:
            sobra = total - objetivo
            a, b = piezas[-1]["segs"][-1]
            if b - a - sobra >= MIN_PEDAZO:
                piezas[-1]["segs"][-1][1] = b - sobra
                duras[-1] = sum(x[1] - x[0] for x in piezas[-1]["segs"])
                total = objetivo
            else:
                total -= b - a
                piezas[-1]["segs"].pop()
                if piezas[-1]["segs"]:
                    duras[-1] = sum(x[1] - x[0] for x in piezas[-1]["segs"])
                else:
                    piezas.pop()
                    duras.pop()
        if total < objetivo - 0.5:
            print(f"Aviso: los clips duran {total:.1f} s y pediste {objetivo:.1f} s; no se estira: faltan {objetivo - total:.1f} s.")

    # Las listas por clip, compactadas a las que les queda algún bloque (el `clip` de cada pieza se reindexa).
    orden = []
    for p in piezas:
        if p["clip"] not in orden:
            orden.append(p["clip"])
    remap = {ci: k for k, ci in enumerate(orden)}
    clips = [clips[ci] for ci in orden]
    voz = [voz[ci] for ci in orden]
    clip_ids = [clip_ids[ci] for ci in orden]
    for p in piezas:
        p["clip"] = remap[p["clip"]]
    # Los tramos por clip para la nota de `transcripcion.txt`: los pedazos que quedan, ya partidos por los cortes.
    partes = []
    for ci in range(len(clips)):
        segs = []
        for p in piezas:
            if p["clip"] == ci:
                segs.extend(p["segs"])
        partes.append(segs)

    # La transición de cada borde entre bloques (el del bloque i une i con i+1), ya limitada por lo que duran
    # sus dos lados.
    tipos: list[str | None] = [None] * len(piezas)
    trans = [0.0] * len(piezas)
    for i, p in enumerate(piezas[:-1]):
        t = p["transicion"]
        if t in TRANSICIONES:
            tipos[i], trans[i] = t, max(0.15, min(2.0, dur_transicion(t, p.get("transicionDur"))))
    hay_trans = False
    for i in range(len(piezas) - 1):
        tope = min(duras[i], duras[i + 1]) - 0.2
        if trans[i] > tope:
            if trans[i]:
                print(f"Aviso: la transición de {clips[piezas[i]['clip']].stem} no cabe (quedan {tope:.1f} s): se hace más corta o se quita.")
            trans[i] = min(trans[i], max(0.0, tope))
        if trans[i] >= 0.15:
            hay_trans = True
        else:
            trans[i], tipos[i] = 0.0, None
    # Dónde arranca en la línea de salida el contenido de cada bloque: con transiciones, cada borde se come `t`
    # segundos del acumulado. Sin ninguna, cada bloque empieza donde acabó el anterior.
    S: list[float] = [0.0]
    acc = duras[0] if duras else 0.0
    for i in range(1, len(piezas)):
        t = trans[i - 1] if hay_trans else 0.0
        if hay_trans and t == 0.0:
            t = CORTE_SUTIL  # el borde sin transición elegida: fundido mínimo, igual que un corte
        S.append(acc - t)
        acc = acc - t + duras[i]
    # Los bordes para `unir`: solo si alguna transición quedó; los que no la tienen pasan con el fundido mínimo.
    bordes = [(tipos[i] or "fade", trans[i] or CORTE_SUTIL, params_transicion(tipos[i] or "", piezas[i].get("transicionParams")))
              for i in range(len(piezas) - 1)] if hay_trans else None

    segmentos, renglones = [], []
    # Las notas por clip: dónde empieza y cuánto dura en la salida, y sus tramos para `recorte_txt`.
    for ci, (c, propios) in enumerate(zip(clips, voz)):
        ps = [pi for pi, p in enumerate(piezas) if p["clip"] == ci]
        if not ps:
            continue
        ini = S[ps[0]]
        d = sum(duras[pi] for pi in ps)
        marca = " [voz TTS]" if c.stem in tts else ""
        fuente_d = partes[ci][-1][1] if es_imagen(c) else duracion(c)
        rec = recorte_txt(partes[ci], fuente_d)
        renglones.append(f"{c.stem}{marca} ({ini:.1f}-{ini + d:.1f} s, de {fuente_d:.1f}{rec}): {' '.join(s['text'].strip() for s in propios) or '(sin voz)'}")
    # Cada tramo de cada bloque se mapea a su sitio en la salida; lo que cayó en un pedazo quitado no sale.
    for pi, p in enumerate(piezas):
        r = recortes.get(p["cid"]) or {}
        if r.get("congelarEn") is not None or r.get("reversa"):
            continue
        vel = max(0.25, min(4.0, float(r.get("velocidad") or 1.0)))
        segs = p["segs"]
        for s in voz[p["clip"]]:
            for a, b in segs:
                o0, o1 = max(s["start"], a), min(s["end"], b)
                if o1 <= o0:
                    continue
                segmentos.append({**s, "start": S[pi] + dentro(segs, a, o0) / vel, "end": S[pi] + dentro(segs, a, o1) / vel})
    if not es_post:
        (revision / "transcripcion.txt").write_text("\n".join(renglones) + "\n", encoding="utf-8", newline="\n")
    # La pista de subtítulos (Spec 15.E), la misma que ve el Editor: los bloques del montaje con su clip, sus tramos, su
    # segundo de salida y su velocidad. Sin subtítulos guardados, lo que se dice en cada clip (el guion en una escena
    # TTS); guardados, cada línea anclada va con su clip, y sin ancla, donde diga.
    bloques_sub = []
    for pi, p in enumerate(piezas):
        r = recortes.get(p["cid"]) or {}
        normal = r.get("congelarEn") is None and not r.get("reversa")
        bloques_sub.append({"clip": p["cid"], "segs": p["segs"], "S": S[pi], "normal": normal,
                            "vel": max(0.25, min(4.0, float(r.get("velocidad") or 1.0))) if normal else 1.0})
    subs_auto = subtitulos_de_clips(bloques_sub, {p["cid"]: voz[p["clip"]] for p in piezas})
    subs_edit = proyectar_subtitulos(subtitulos_edit, bloques_sub) if subtitulos_edit is not None else None

    # La puerta del guion: cada clip debe decir lo que su `dialogos/esc-NN.txt` dice (solo en clips de Flow/Veo).
    malas, sin_guion = [], 0
    if not es_post:
        for c, propios in zip(clips, voz):
            if c.stem in tts:
                continue  # su audio ya es el guion: no hay nada que transcribir ni comparar
            dicho = " ".join(s["text"].strip() for s in propios)
            f = PROYECTO / "dialogos" / f"{c.stem}.txt"
            if not f.exists() or not f.read_text(encoding="utf-8").strip():
                sin_guion += bool(dicho.strip())
                continue
            esperado = f.read_text(encoding="utf-8").strip()
            rec, prec = cobertura(dicho, esperado)
            if rec < 0.75 or prec < 0.75:
                malas.append((c.stem, esperado, dicho, rec, prec))
    if sin_guion:
        print(f"Ojo: {sin_guion} clip(s) hablaron sin `dialogos/esc-NN.txt`: no se pudieron comparar con el guion.")
    if malas:
        (revision / "sospechosas.txt").write_text(
            "\n\n".join(f"{n}: esperaba «{e}»\n   oyó «{d or '(nada)'}»\n   acuerdo {r:.0%} del guion, {p:.0%} limpio" for n, e, d, r, p in malas) + "\n",
            encoding="utf-8", newline="\n")
        if "--forzar" not in sys.argv and not del_editor:
            print("Escenas que no dicen lo del guion:")
            for n, e, d, r, p in malas:
                print(f"  {n}: «{e}» → se oyó «{d or '(nada)'}»")
            sys.exit("Regenera esos clips y vuelve a unir (o pasa --forzar si están bien de verdad).")
        print("Se sigue: las escenas de revision/sospechosas.txt saldrán con lo que se oyó.")
    elif not es_post and (revision / "sospechosas.txt").exists():
        (revision / "sospechosas.txt").unlink()  # montaje limpio: no queda una lista vieja de un intento anterior
    # Una vez por escena, aunque esté dos veces en la línea (una copia).
    distintas = list({n: {"clip": n, "guion": e, "oido": d} for n, e, d, _, _ in malas}.values()) if del_editor else []
    _emitir_escenas(distintas)

    res_str = sys.argv[sys.argv.index("--resolucion") + 1] if "--resolucion" in sys.argv else str(exportar_cfg.get("resolucion") or "1080p")
    lado = {"720p": 720, "1080p": 1080, "1440p": 1440, "4k": 2160}.get(res_str, 1080)
    if formato == "horizontal":
        ancho, alto = (round(lado * 16 / 9 / 2) * 2, lado)
    elif formato == "cuadrado":
        ancho, alto = (lado, lado)
    else:
        ancho, alto = (lado, round(lado * 16 / 9 / 2) * 2)
    fps_arg = sys.argv[sys.argv.index("--fps") + 1] if "--fps" in sys.argv else exportar_cfg.get("fps")
    fps_salida = int(fps_arg) if str(fps_arg) in ("24", "30", "60") else FPS
    bitrate_modo = sys.argv[sys.argv.index("--bitrate") + 1] if "--bitrate" in sys.argv else str(exportar_cfg.get("bitrate") or "auto")
    codec_modo = sys.argv[sys.argv.index("--codec") + 1] if "--codec" in sys.argv else str(exportar_cfg.get("codec") or "h264")
    if codec_modo not in ("h264", "hevc"):
        codec_modo = "h264"
    audio_bitrate = sys.argv[sys.argv.index("--audiobitrate") + 1] if "--audiobitrate" in sys.argv else str(exportar_cfg.get("audioBitrate") or "192k")
    if audio_bitrate not in ("128k", "192k", "256k", "320k"):
        audio_bitrate = "192k"

    audios_extra = cargar_audios(originales)
    largo = S[-1] + duras[-1] if duras else fin_de_lo_demas(audios_extra, textos_extra + imagenes, subtitulos_edit)
    if not piezas and largo < MIN_PEDAZO:
        sys.exit("El proyecto está vacío: añade un video, una imagen o un audio.")
    print(f"Uniendo {len(clips)} clips a {ancho}x{alto}@{fps_salida}fps ({bitrate_modo}): {largo:.1f} s…")
    # Las escenas TTS entran con su audio cambiado (`revision/esc-NN-voz.mp4`); las demás, el clip de Veo tal cual.
    # Cada bloque (los `cortes` del editor) es una pieza más en la cadena.
    clips_final = []
    audios = []
    piezas_meta = []
    silencio_global = bool(pista_audio.get("silenciada"))
    oculto_global = bool(pista_video.get("oculta"))
    for pi, p in enumerate(piezas):
        c = clips[p["clip"]]
        cid = p["cid"]
        clips_final.append(tts[c.stem]["mp4"] if (cid == c.stem and c.stem in tts) else c)
        r = recortes.get(cid) or {}
        vol_c = float(r.get("volumen", 1) if r.get("volumen") is not None else 1)
        # Con el audio separado, el clip calla: lo que suena son sus pistas separadas, también en una escena TTS (su
        # pista es la voz generada, 15.C), como en la previa.
        mudo_c = silencio_global or bool(r.get("silencio")) or bool(r.get("audioSeparado")) or vol_c <= 0.001 or es_imagen(c)
        audios.append({
            "volumen": 0.0 if mudo_c else vol_c,
            "silencio": mudo_c,
            "fadeIn": float(r.get("fadeIn", 0) or 0),
            "fadeOut": float(r.get("fadeOut", 0) or 0),
            "audioOffset": float(r.get("audioOffset", 0) or 0),
        })
        piezas_meta.append({
            "velocidad": r.get("velocidad", 1.0),
            "reversa": bool(r.get("reversa")),
            "congelarEn": r.get("congelarEn"),
            "crop": r.get("crop"),
            "color": r.get("color"),
            "keyframes": keyframes_de_bloque(r.get("keyframes") or [], pi == 0 or piezas[pi - 1]["cid"] != cid,
                                             pi == len(piezas) - 1 or piezas[pi + 1]["cid"] != cid),
            "videoOculto": oculto_global,
            **({"imagen": True} if es_imagen(c) else {}),
        })
    # Dónde suena voz, para el ducking: `rangosDeVoz` de shared/recortes.ts, la regla de la previa. Cada pieza que suena
    # (un congelado no suena) y cada pista separada de un clip que suena, lo que dura a su velocidad.
    voz_rangos: list[tuple[float, float]] = []
    for pi, pz in enumerate(piezas):
        if not audios[pi]["silencio"] and piezas_meta[pi].get("congelarEn") is None:
            voz_rangos.append((S[pi], S[pi] + duras[pi]))
    # Si la pista separada ya tiene inicio/fin explícitos, se respeta su recorte/posición; si fin==0, sigue los tramos.
    audios_extra_final = []
    for a in ([] if silencio_global else audios_extra):
        oc = a.get("origenClip")
        if oc and not (a.get("fin", 0) > a.get("inicio", 0)):
            indices = [i for i, cid in enumerate(clip_ids) if cid == oc]
            if indices:
                ci = indices[0]
                for pi, pz in enumerate(piezas):
                    if pz["clip"] != ci:
                        continue
                    for seg in pz["segs"]:
                        a0, b0 = float(seg[0]), float(seg[1])
                        if b0 - a0 < 0.05:
                            continue
                        audios_extra_final.append({**a, "ruta": a["src"], "inicio": a0, "fin": b0, "en": S[pi] + dentro(pz["segs"], pz["segs"][0][0], a0)})
                continue
        if not a.get("silencio") and oc:
            dur_a = (a["fin"] - a["inicio"]) / velocidad_de(a) if a["fin"] > a["inicio"] else 0.0
            voz_rangos.append((a["en"], a["en"] + max(0.0, dur_a)))
        audios_extra_final.append({**a, "ruta": a["src"]})
    montaje = unir(clips_final, [list(map(tuple, p["segs"])) for p in piezas], bordes, ancho, alto, audios=audios, audios_extra=audios_extra_final, voz_rangos=voz_rangos, piezas_meta=piezas_meta, fps_salida=fps_salida, limpiar_audio=not es_post, fondo=largo)
    reloj = _etapa("Preparar montaje", reloj)
    if solo_audio:
        exportar_audio(montaje, solo_audio, audio_id, audios_extra_final, voz_rangos, largo, es_post, audio_bitrate,
                       cache, revision, hecho)
        _apuntar(registro, clave, hecho, distintas)
        _etapa("Audio", reloj)
        _emitir_progreso(100, "Completado")
        print(f"Listo: {hecho}")
        return
    montaje.imagenes = imagenes_encima(imagenes)

    # En --post el video fuente ya trae sus subtítulos quemados: volver a quemarlos los duplica, y solo pasan los textos
    # que el usuario agregó encima. Con `--con-subtitulos` la fuente no los trae (los clips de «Clips», issue 371): van los
    # de `recortes.json`.
    con_subs = (not es_post or "--con-subtitulos" in sys.argv) and "--sin-subtitulos" not in sys.argv
    if es_post:
        con_ass = bool(textos_extra) or (con_subs and bool(subs_edit))
    else:
        guardar_json(revision / "transcripcion.json", segmentos, salto=False)
        con_ass = con_subs or bool(textos_extra)

    # `fontsdir` quema las mismas fuentes de la vista previa (Inter y cía., en video-base/assets/fonts) en vez de
    # las del sistema: sin esto el estilo se veía con otra tipografía y no se parecía al editor.
    fuentes_ass = "'" + (SKILL / "assets" / "fonts").as_posix().replace(":", "\\:") + "'"
    # Los subtítulos y textos se dibujan con el MISMO motor de la vista previa: el proyecto Remotion de
    # video-base/overlays renderiza el CSS y las fuentes idénticos a un .mov sin pérdida con alpha y ffmpeg lo
    # superpone — el MP4 lleva los mismos píxeles que el monitor. Si node/Remotion falla, se cae al ASS.
    overlays_mov: Path | None = None
    subs_overlay = None
    if con_subs:
        subs_overlay = subs_edit if subs_edit is not None else (subs_auto or None)
    if subs_overlay or textos_extra:
        props_p = revision / "overlays.json"
        guardar_json(
            props_p,
            props_overlays(ancho, alto, fps_salida, round(largo + 0.2, 2), formato, subs_overlay, sub_estilo, textos_extra),
            indent=None, salto=False)
        candidato = revision / "overlays.mov"
        try:
            if _render_overlay(props_p, candidato) and candidato.exists():
                overlays_mov = candidato
            else:
                print("El render de overlays no terminó bien (Remotion); se queman con ASS.")
                overlays_mov = None
        except Exception as e:
            print(f"Overlays con Remotion no disponibles ({e}); se queman con ASS.")
            overlays_mov = None
    # El filtro `ass` con el maquetado completo de libass (HarfBuzz) y el `Kerning: yes` del archivo: el ajuste entre
    # letras de cada fuente, como lo dibuja el navegador (`subtitles` maqueta simple y sin él: «PASÓ» salía 8 px más
    # ancho). Lee el archivo en UTF-8, como se escribe.
    video = ["-vf", f"ass=subtitulos.ass:fontsdir={fuentes_ass}:shaping=complex"] if (con_ass and overlays_mov is None) else []
    if con_ass and overlays_mov is None:
        subs_p = subs_edit if con_subs else None
        if subs_p is None and con_subs:
            # Sin clave en recortes.json: la pista que ve el Editor (Spec 15.E).
            subs_p = subs_auto or None
        (revision / "subtitulos.ass").write_text(
            ass([], ancho, alto, sub_estilo=sub_estilo, textos=textos_extra,
                subs_palabras=paginar_subtitulos(subs_p, ancho, alto, sub_estilo)),
            encoding="utf-8-sig",
            newline="\n",
        )
    if overlays_mov is not None or con_ass:
        reloj = _etapa("Subtítulos y textos", reloj, "Remotion" if overlays_mov is not None else "ASS")
    # El encoder de la computadora (`encoder_para`: NVENC/QSV/VideoToolbox/Media Foundation si `equipo.json` dice que
    # ganó y abre hoy, H.264 o HEVC), con la misma meta que libx264/libx265: CRF 18 en «auto» o la tasa del preset. Si el
    # de hardware no abre, por software.
    tasa = TASAS.get(bitrate_modo)
    enc_args = encoder_para(ancho, alto, 18, codec_modo, tasa)
    # Spec 21.D: el audio y cada tramo del video salen de la caché del proyecto si no cambió lo que los define, y lo
    # demás se hace; luego se juntan sin recodificar. Desde revision/: la ruta del filtro `subtitles` en Windows (C:\…)
    # rompe su sintaxis.
    for viejo in ("crudo.mkv", "crudo.wav", "video.mp4", "audio.wav"):  # lo que dejaban los exports de antes
        (revision / viejo).unlink(missing_ok=True)
    # El audio, a la vez que el video: no se esperan (sus pasos van en otros procesos). Su etapa sale al acabar, con
    # lo que tardó él; la del video cuenta desde aquí.
    def solo_audio() -> Path:
        desde = time.perf_counter()
        hecho, guardado = hacer_audio(montaje, cache, audio_bitrate)
        _etapa("Audio", desde, "de la caché" if guardado else "")
        return hecho

    hilos, codificar = reparto(enc_args, fps_salida)
    with carpeta_de_mascaras() as mascaras, ThreadPoolExecutor(max_workers=1) as aparte:
        montaje.efectos = efectos_encima(efectos, montaje, mascaras)
        en_curso = aparte.submit(solo_audio)
        try:
            video_tramos, rehechos, cuantos = hacer_video(montaje, overlays_mov, video, codificar, cache, revision, hilos)
        except subprocess.CalledProcessError:
            if not es_hardware(enc_args):
                raise
            # El de hardware abrió pero falló a mitad (la GPU sin sesiones libres, el controlador): lo que hizo no se
            # junta con lo de software (Spec 21.E). Todo el video, otra vez, por software; lo de hardware lo borra
            # `limpiar` al acabar.
            _linea(f"El encoder {enc_args[1]} falló a mitad del video: se hace entero por software, sin mezclar tramos.")
            enc_args = encoder_software(18, codec_modo, tasa)
            hilos, codificar = reparto(enc_args, fps_salida)
            video_tramos, rehechos, cuantos = hacer_video(montaje, overlays_mov, video, codificar, cache, revision, hilos)
        audio = en_curso.result()
    reloj = _etapa("Montaje y codificación", reloj, f"{rehechos} de {cuantos} tramos")
    # La portada como primer fotograma (PORTADA.md de video-base): unir.py rearma el video desde los clips y la
    # perdería; si el proyecto la tiene, se vuelve a poner. En horizontal no entra: ahí `portada.png` es la miniatura de
    # YouTube.
    portada = None
    if alto > ancho:
        portada = next((PROYECTO / p for p in [f"portada/{final.stem}.png", f"portada/{final.stem}.jpg",
                                              "portada.png", "public/portada.png",
                                              "portada/portada.png", "portada/portada.jpg"]
                        if (PROYECTO / p).is_file()), None)
    # La portada es un tramo más, con el mismo encoder y los mismos ajustes, delante de los otros, salvo con libx264 por
    # calidad: ahí `portada.mjs` la pega sin recodificar. Con hardware, HEVC o una tasa, `portada.mjs` volvería a
    # codificar el video entero (Spec 21.E).
    propia = es_hardware(enc_args) or enc_args[1] != "libx264" or tasa is not None
    portada_tramo = hacer_portada(portada, codificar, ancho, alto, fps_salida, cache) if portada and propia else None
    _emitir_progreso(96, "Guardando el MP4")
    etiqueta = ["-tag:v", "hvc1"] if "hvc1" in enc_args else []
    juntos = [portada_tramo, *video_tramos] if portada_tramo else video_tramos
    un_encoder(cache, juntos)
    juntar(juntos, audio, etiqueta, final_tmp, revision, fps_salida if portada_tramo else None)
    reloj = _etapa("Juntar el MP4", reloj)
    # Con libx264 por calidad, `portada.mjs` la marca y no la duplica. Se pone al MP4 nuevo antes de que reemplace al de antes: un
    # export cancelado a mitad nunca deja el de antes a medias ni sin portada.
    if portada and not portada_tramo:
        correr_vigilado(["node", str(BASE / "portada.mjs"), str(final_tmp), str(portada)], final_tmp)
        reloj = _etapa("Portada", reloj)
    _reemplazar_seguro(final_tmp, final)
    # Solo queda en la caché lo que lleva este MP4.
    cache.limpiar({t.name for t in juntos} | {audio.name})
    if overlays_mov is None and (subs_overlay or textos_extra):
        print("Los subtítulos salieron con ASS porque Remotion falló: el próximo export no reutiliza este MP4.")
    else:
        _apuntar(registro, clave, final, distintas)
    _emitir_progreso(100, "Completado")
    print(f"Listo: {final}")
    if not es_post:
        print(f"Transcripción, para compararla con el guion: {revision / 'transcripcion.txt'}")


if __name__ == "__main__":
    main()
