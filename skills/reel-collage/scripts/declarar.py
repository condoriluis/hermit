"""
La línea de tiempo del reel para el Editor (`src/edicion.json`). La escribe `final.py` después de cada render, y se
puede correr sola desde la raíz del proyecto (no dibuja nada):

    python -B declarar.py

El MP4 de `out/` es la entrega, no la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de
server/recortes.ts; el contrato, en docs/agents/editor-declaracion.md). Se declaran las escenas y la duración, la voz y
lo que el reel dibuja en pantalla: cada comentario (`tarjeta`) y cada letrero (`texto`), de solo lectura.
"""

import json
import subprocess
import sys
from html import escape

from comun import PROYECTO, SKILL
import declaracion  # de video-base, que comun.py pone en sys.path: las capas en la forma del contrato
from pistas import a_public  # de video-base: el audio de la línea de tiempo, copiado a public/sonido/


def capa(n: int, c: dict) -> dict:
    """Una capa del contrato desde un texto en pantalla de `escribir.mjs`: el comentario es una tarjeta con sus textos
    (quién, hace cuánto, el comentario y sus likes), y un letrero, un texto."""
    if c["tipo"] == "tarjeta":
        partes = [f'<b class="usuario">{escape(c["usuario"], quote=False)}</b>']
        if "hace" in c:
            partes.append(f'<span class="hace">{escape(c["hace"], quote=False)}</span>')
        partes.append(f'<p class="texto">{escape(c["texto"], quote=False)}</p>')
        if "likes" in c:
            partes.append(f'<span class="likes">{escape(c["likes"], quote=False)}</span>')
        return declaracion.tarjeta(f"c{n}", c["f0"], c["f1"], f'<div class="comentario">{"".join(partes)}</div>', z=10)
    return declaracion.texto(f"c{n}", c["f0"], c["f1"], f'<div class="letrero">{escape(c["texto"], quote=False)}</div>', z=10)


def declarar() -> None:
    """
    Las escenas, la duración y los textos en pantalla, leídos de `src/datos.ts` y `src/Reel.tsx` con `escribir.mjs` (la
    misma verdad que dibuja el render, sin duplicarla), y la voz.
    """
    r = subprocess.run(["node", str(SKILL / "scripts" / "escribir.mjs")], cwd=PROYECTO, capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del reel: " + (r.stderr.strip()[-400:] or "sin salida"))
    edicion = json.loads(r.stdout)
    textos = edicion.pop("capas", [])
    aviso = edicion.pop("avisoCapas", None)
    edicion["titulo"] = PROYECTO.name.removeprefix("reel-")
    if textos:
        edicion["clips"] = [capa(n, c) for n, c in enumerate(textos, 1)]
    voz = PROYECTO / "public" / "voz.wav"
    if voz.exists():
        edicion["sonido"] = {"voz": {"src": a_public(voz, "voz", PROYECTO), "desde": 0, "hasta": edicion["duracion"], "volumen": 1.0}}
    declaracion.escribir(PROYECTO / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} escenas, {len(textos)} textos en pantalla"
          + (" y su voz" if "sonido" in edicion else ""))
    if aviso:
        print(f"· sin los textos en pantalla (el Editor no los mostrará): {aviso[-400:]}")


if __name__ == "__main__":
    declarar()
