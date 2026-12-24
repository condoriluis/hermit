"""
La línea de tiempo del reel para el Editor (`src/edicion.json`). La escribe `final.py` después de cada render, y se
puede correr sola desde la raíz del proyecto (no dibuja nada):

    python -B declarar.py

El MP4 de `out/` es la entrega, no la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de
server/recortes.ts; el contrato, en docs/agents/editor-declaracion.md). Se declaran las escenas y la duración, la voz y
los textos en pantalla de la lista `src/textos.json` (cada comentario, una `tarjeta`; cada letrero, un `texto`),
editables: la plantilla lee lo que el Editor les cambia (`textosConCapas` de `plantilla/src/edicion.ts`), y cada texto
lleva su caja (`data-caja`) para que el Editor avise si no cabe. Un reel de antes de la lista se declara como siempre,
sin textos.
"""

import json
import subprocess
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from comun import PROYECTO, SKILL  # noqa: E402
import declaracion  # noqa: E402  de video-base, que comun.py pone en sys.path: las capas en la forma del contrato
from momentos import guardar  # noqa: E402  de video-base: un JSON entero o nada, en el mismo formato de siempre
from pistas import a_public  # noqa: E402  de video-base: el audio de la línea de tiempo, copiado a public/sonido/


def cajas(horizontal: bool) -> dict:
    """La caja (`declaracion.caja`) de cada texto, como la dibujan `Comentario` y `Letrero` (plantilla/src/piezas.tsx),
    con la letra `k` de cada formato: el contenido de la tarjeta (1000 px menos dos rellenos de 26) menos el avatar
    (64), dos huecos de 20 y los likes (100) es la columna del texto; su primer renglón lleva el usuario, la palomita
    (40) y el «hace» (120). Las mismas de `cajasDelReel` (plantilla/src/edicion.ts): un test lo comprueba."""
    k = 1.25 if horizontal else 1
    contenido = 1000 - 52 * k
    columna = contenido - (64 + 20 + 20 + 100) * k
    return {
        "usuario": declaracion.caja(columna - (40 + 120) * k, 27 * k, "Sistema sans"),
        "hace": declaracion.caja(120 * k, 27 * k, "Sistema sans"),
        "texto": declaracion.caja(columna, 31 * k, "Sistema sans", 3),
        "likes": declaracion.caja(100 * k, 22 * k, "Sistema sans"),
        "letrero": declaracion.caja(contenido, 44 * k, "Sistema sans", 2),
    }


def capa(t: dict, horizontal: bool) -> dict:
    """Una capa editable del contrato desde una entrada de la lista, ya en fotogramas: un comentario es una tarjeta con
    sus textos (quién, hace cuánto, el comentario y sus likes), cada uno en su caja, y un letrero, un texto. El de fuera
    lleva su lugar (`top`), para el aviso de dos que se tapan. El id es el de la lista. Es la misma capa, letra por
    letra, que arma la plantilla (`capaDelReel`), así que la huella de un cambio cae en ella."""
    e = lambda campo: escape(str(t[campo]), quote=False)  # noqa: E731
    c = cajas(horizontal)
    lugar = f' style="top:{t.get("y", 80 if horizontal else 300)}px"'
    if t["tipo"] == "tarjeta":
        parte = lambda campo, tag: f'<{tag} class="{campo}"{c[campo]}>{e(campo)}</{tag}>'  # noqa: E731
        partes = [parte("usuario", "span") if t.get("usuario") else ""]
        partes.append(parte("hace", "span") if t.get("hace") else "")
        partes.append(parte("texto", "p"))
        partes.append(parte("likes", "span") if t.get("likes") else "")
        html = f'<div class="comentario"{lugar}>{"".join(partes)}</div>'
        return declaracion.tarjeta(t["id"], t["desde"], t["hasta"], html, editable=True)
    html = f'<div class="letrero"{lugar}{c["letrero"]}>{e("texto")}</div>'
    return declaracion.texto(t["id"], t["desde"], t["hasta"], html, editable=True)


def declarar() -> None:
    """
    Las escenas, la duración y los textos en pantalla, leídos de `src/datos.ts` con `escribir.mjs` (la misma verdad que
    dibuja el render, sin duplicarla), y la voz.
    """
    r = subprocess.run(["node", str(SKILL / "scripts" / "escribir.mjs")], cwd=PROYECTO, capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del reel: " + (r.stderr.strip()[-400:] or "sin salida"))
    edicion = json.loads(r.stdout)
    textos = edicion.pop("textos", [])
    edicion["titulo"] = PROYECTO.name.removeprefix("reel-")
    if textos:
        horizontal = edicion["ancho"] > edicion["alto"]
        edicion["clips"] = [capa(t, horizontal) for t in textos]
    voz = PROYECTO / "public" / "voz.wav"
    if voz.exists():
        edicion["sonido"] = {"voz": {"src": a_public(voz, "voz", PROYECTO), "desde": 0, "hasta": edicion["duracion"], "volumen": 1.0}}
    guardar(PROYECTO / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} escenas"
          + (f", {len(textos)} textos en pantalla" if textos else "") + (" y su voz" if "sonido" in edicion else ""))


if __name__ == "__main__":
    declarar()
