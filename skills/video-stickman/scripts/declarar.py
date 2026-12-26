"""
La línea de tiempo editable del short para el Editor: `src/edicion.json`.

    python -B -X utf8 <skill>/scripts/declarar.py      (desde la raíz del proyecto)

Sus escenas (los planos), su duración y sus efectos viven en TypeScript (`src/mundo.tsx`, `src/Video.tsx`,
`src/base.ts`), así que se leen con `escribir.mjs` (el esbuild del propio proyecto: la misma verdad que dibuja el
render, sin duplicarla). La voz, la música y cada efecto se referencian donde ya están en `public/`: a diferencia de
los estilos que mezclan por ffmpeg, el audio de este estilo va dentro de la composición, no en un `public/sonido.wav`.
El MP4 de `out/` es la entrega, no la fuente: el Editor arma sus carriles con esto (`leerDeclaracion` de
server/recortes.ts).

Va con la ficha y los sonidos ya cerrados (`npm run sonidos` deja `public/stickman/sonidos/musica.wav`), antes del
render; no depende del MP4. Con `musica: false` en la ficha no hay pista de música, como en el render. Con `idioma: "en"`,
para si queda una palabra fija en español (idioma.py).
"""

import json
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
sys.path.insert(0, str(SKILL / "plantilla" / "scripts"))
from idioma import revisar  # noqa: E402
from momentos import guardar  # noqa: E402

RAIZ = Path.cwd()
# Cada efecto suena dentro de una `Sequence` de 60 cuadros en la composición: la pista del Editor dura lo mismo.
CUADROS_EFECTO = 60


def main() -> None:
    revisar(RAIZ)
    r = subprocess.run(["node", str(SKILL / "scripts" / "escribir.mjs")], cwd=RAIZ,
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode or not r.stdout.strip():
        sys.exit("✗ no pude leer la línea de tiempo del short: " + (r.stderr.strip()[-400:] or "sin salida"))
    d = json.loads(r.stdout)

    sonido: dict = {}
    if (RAIZ / "public" / "voz.wav").exists():
        sonido["voz"] = {"src": "voz.wav", "desde": 0, "hasta": d["duracion"], "volumen": 1.0}
    if d["musica"] and (RAIZ / "public" / "stickman" / "sonidos" / "musica.wav").exists():
        sonido["musica"] = {"src": "stickman/sonidos/musica.wav", "desde": 0, "hasta": d["duracion"], "volumen": 0.16}
    sonido["sfx"] = [
        {"src": f"stickman/sonidos/{e['archivo']}.wav", "desde": e["desde"],
         "hasta": e["desde"] + CUADROS_EFECTO, "volumen": e["volumen"]}
        for e in d["efectos"]
    ]

    edicion = {
        "titulo": RAIZ.name,
        "fps": d["fps"],
        "ancho": d["ancho"],
        "alto": d["alto"],
        "duracion": d["duracion"],
        "escenas": d["escenas"],
        "sonido": sonido,
        "subtitulos": d.get("subtitulos") or [],
        "estiloSubtitulos": d.get("estiloSubtitulos"),
    }
    guardar(RAIZ / "src" / "edicion.json", edicion)
    print(f"· la línea de tiempo del Editor: {len(edicion['escenas'])} planos, {len(sonido['sfx'])} efectos"
          + "".join(f", {n}" for n, k in (("voz", "voz"), ("música", "musica")) if k in sonido))


main()
