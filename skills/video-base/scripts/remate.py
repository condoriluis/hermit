"""
El video ya hecho, otra vez, con lo que el usuario cambió a mano en el Editor: es lo que corre el «Renderizar» de Hermit
cuando no hay agente, por el `final.py` de cada estilo.

    python -B -X utf8 <skill>/scripts/final.py      (desde la raíz del proyecto)

Vuelve a dibujar la composición del estilo —que lee `public/edicion.json` en vivo (los subtítulos y la entrada de cada
escena)— y le pega el mismo sonido (`public/sonido.wav`, la mezcla que dejó `hacer.py`), lo comprueba y le devuelve la
portada en vertical (PORTADA.md). Lo demás no se toca: la voz, el material y los tiempos son de `hacer.py`; rehacerlos
aquí sería volver a pagar por lo que ya está (un render por una edición no repite trabajo).

El MP4 se escribe aparte y se pone en su sitio al final (`poner`): el estudio de Hermit suele tener abierto el de antes y
Windows no deja reemplazar un archivo abierto. Y si la comprobación encuentra algo, no se pone: queda el video de antes.
"""

import json
import os
import subprocess
import sys
import time
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.append(str(BASE))  # al final: esto lo importan los estilos
import cambiados  # noqa: E402
import candado  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from partes import dibujar  # noqa: E402

# La portada del primer fotograma, donde la deja `hacer.py` (PORTADA.md): la primera que exista.
PORTADAS = ("portada.png", "public/portada.png", "portada/portada.png", "portada/portada.jpg")


def correr(*cmd, **kw) -> None:
    cmd = [str(c) for c in cmd]
    print("›", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True, **kw)


def poner(tmp: Path, salida: Path) -> None:
    """Pone `tmp` en lugar de `salida`; si el estudio tiene abierto el de antes, lo reintenta y, si no, lo aparta."""
    for _ in range(20):
        try:
            return os.replace(tmp, salida)
        except PermissionError:
            time.sleep(0.5)
    apartado = salida.with_name(f"_viejo-{int(time.time())}-{salida.name}")
    os.replace(salida, apartado)
    os.replace(tmp, salida)


def rematar(proyecto: Path, composicion: str, prefijo: str, cuadros: Path | None = None, por_partes: bool = False,
            calidad: tuple[str, ...] = ()) -> Path:
    """
    Deja `out/<prefijo><nombre>.mp4` al día: `<nombre>` es el de la carpeta sin `prefijo`. `composicion` es el `--id` del
    render (el de la plantilla del estilo) y `cuadros`, el `cuadros_render.cjs` del estilo: con él el render saca los
    cuadros de cada clip a imágenes antes de dibujar (varias veces más rápido) y la composición los recibe con
    `{"cuadros":true}`, así que van juntos. `por_partes`: los de un estilo que hace videos largos, minuto a minuto (`partes.py`).
    `calidad`: las opciones de `render.cjs` propias del estilo, las mismas que pide su `hacer.py`; van al final y ganan.
    """
    raiz = Path(proyecto).resolve()
    edicion = raiz / "src" / "edicion.json"
    if not edicion.exists():
        sys.exit(f"remate: {raiz} no tiene src/edicion.json: este video no lo hizo un estilo del motor.")
    datos = json.loads(edicion.read_text(encoding="utf-8"))
    sonido = raiz / "public" / "sonido.wav"
    if not sonido.exists():
        sys.exit("remate: falta public/sonido.wav (lo deja hacer.py): no hay sonido que pegarle al video.")
    # Lo que el usuario puso desde el Editor en lugar de una foto o un clip: si falta un archivo, no hay video nuevo.
    cambiados.al_dia(raiz)
    nombre = raiz.name[len(prefijo):] if raiz.name.startswith(prefijo) else raiz.name
    salida = raiz / "out" / f"{prefijo}{nombre}.mp4"
    candado.tomar(raiz)
    try:
        comprobar_disco(raiz)
        sin_sonido = raiz / "out" / f"_{salida.stem}-video.mp4"
        if por_partes:
            dibujar(raiz, sin_sonido, composicion, cuadros, **({"calidad": calidad} if calidad else {}))
        else:
            correr("node", BASE / "render.cjs", sin_sonido, f"--id={composicion}", "--muted",
                   "--concurrency=66%", "--crf=18", "--x264-preset=veryfast",
                   "--pixel-format=yuv420p", "--color-space=bt709", *calidad,
                   *([f"--antes={cuadros}", '--props={"cuadros":true}'] if cuadros else []), cwd=raiz)
        tmp = raiz / "out" / f"_{salida.name}"
        tmp.unlink(missing_ok=True)
        correr("ffmpeg", "-nostdin", "-y", "-v", "error", "-i", sin_sonido, "-i", sonido,
               "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
               "-ar", "48000", "-movflags", "+faststart", tmp, cwd=raiz)
        sin_sonido.unlink(missing_ok=True)
        # Los tramos negros son a propósito en estos estilos (las tarjetas y el cierre van sobre negro): --negro-ok.
        r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(tmp),
                            "--tamano", f"{datos['ancho']}x{datos['alto']}", "--negro-ok"],
                           capture_output=True, text=True, encoding="utf8")
        print((r.stdout or r.stderr)[-1500:], flush=True)
        if r.returncode or "✘" in r.stdout:
            sys.exit("remate: comprobar.mjs encontró problemas: queda el video de antes.")
        poner(tmp, salida)
        # La portada otra vez: el render sale de la composición y la del primer fotograma la pone `hacer.py`.
        if datos["alto"] > datos["ancho"]:
            portada = next((raiz / p for p in PORTADAS if (raiz / p).exists()), None)
            if portada:
                subprocess.run(["node", str(BASE / "portada.mjs"), str(salida), str(portada)], cwd=raiz, check=False)
            else:
                print("Sin portada.png: el video sale sin ella (hazla según PORTADA.md de video-base).")
        print(f"listo: {salida}")
        return salida
    finally:
        candado.soltar(raiz)
