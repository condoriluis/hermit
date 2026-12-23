"""
La línea de tiempo del reel para el Editor (`src/edicion.json`). La escribe `final.py` después de cada render, y se
puede correr sola desde la raíz del proyecto (no dibuja nada):

    python -B declarar.py

El MP4 de `out/` es la entrega, no la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de
server/recortes.ts; el contrato, en docs/agents/editor-declaracion.md). Se declaran las escenas y la duración, la voz y
los textos en pantalla de la lista `src/textos.json` (cada comentario, una `tarjeta`; cada letrero, un `texto`), de
solo lectura. Un reel de antes de la lista se declara como siempre, sin textos.
"""

import json
import subprocess
import sys
from html import escape

from comun import PROYECTO, SKILL
import declaracion  # de video-base, que comun.py pone en sys.path: las capas en la forma del contrato
from momentos import guardar  # de video-base: un JSON entero o nada, en el mismo formato de siempre
from pistas import a_public  # de video-base: el audio de la línea de tiempo, copiado a public/sonido/


def capa(t: dict) -> dict:
    """Una capa del contrato desde una entrada de la lista, ya en fotogramas: un comentario es una tarjeta con sus textos
    (quién, hace cuánto, el comentario y sus likes), y un letrero, un texto. El id es el de la lista."""
    e = lambda campo: escape(str(t[campo]), quote=False)  # noqa: E731
    if t["tipo"] == "tarjeta":
        partes = [f'<b class="usuario">{e("usuario")}</b>' if t.get("usuario") else ""]
        partes.append(f'<span class="hace">{e("hace")}</span>' if t.get("hace") else "")
        partes.append(f'<p class="texto">{e("texto")}</p>')
        partes.append(f'<span class="likes">{e("likes")}</span>' if t.get("likes") else "")
        return declaracion.tarjeta(t["id"], t["desde"], t["hasta"], f'<div class="comentario">{"".join(partes)}</div>')
    return declaracion.texto(t["id"], t["desde"], t["hasta"], f'<div class="letrero">{e("texto")}</div>')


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
        edicion["clips"] = [capa(t) for t in textos]
    voz = PROYECTO / "public" / "voz.wav"
    if voz.exists():
        edicion["sonido"] = {"voz": {"src": a_public(voz, "voz", PROYECTO), "desde": 0, "hasta": edicion["duracion"], "volumen": 1.0}}
    guardar(PROYECTO / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} escenas"
          + (f", {len(textos)} textos en pantalla" if textos else "") + (" y su voz" if "sonido" in edicion else ""))


if __name__ == "__main__":
    declarar()
