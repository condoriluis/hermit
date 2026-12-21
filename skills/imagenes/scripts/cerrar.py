"""
Valida y cierra una tanda de la skill `imagenes` (`lista.json`, máximo 10 imágenes por tanda):

    python -I -B -X utf8 <skill>/scripts/cerrar.py [--en <carpeta>]

Comprueba `encargo.md` y `lista.json`, convierte cualquier `_<nombre>.jpg` pendiente a `<nombre>.png`, verifica que cada
PNG declarado exista y sea válido, limpia intermedios (`_*.jpg`, `*.huella`) y confirma que la tanda respeta el límite
de 10 imágenes por hilo.
"""

import json
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))

from momentos import errores_mojibake, roto  # noqa: E402

MAX_IMAGENES = 10
PNG_FIRMA = b"\x89PNG\r\n\x1a\n"

_args = sys.argv[1:]
_en = _args[_args.index("--en") + 1] if "--en" in _args[:-1] else ""
PROYECTO = Path(_en).resolve() if _en else Path.cwd()
if PROYECTO == SKILL.parent or SKILL.parent in PROYECTO.parents:
    sys.exit(f"{PROYECTO} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")


def convertir_pendientes() -> None:
    """Convierte los `_<nombre>.jpg` de Flow a `<nombre>.png` si aún no existe el PNG."""
    for crudo in PROYECTO.glob("_*.jpg"):
        nombre = crudo.stem.lstrip("_")
        if not nombre:
            continue
        destino = PROYECTO / f"{nombre}.png"
        if not destino.exists():
            subprocess.run(
                ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(crudo), str(destino)],
                check=True,
            )


def es_png_valido(ruta: Path) -> bool:
    try:
        with ruta.open("rb") as f:
            return f.read(8) == PNG_FIRMA
    except OSError:
        return False


def main() -> None:
    errores: list[str] = []

    encargo = PROYECTO / "encargo.md"
    if not encargo.exists():
        errores.append("falta encargo.md con el detalle y los prompts de la tanda")
    elif malo := roto(encargo.read_text(encoding="utf-8", errors="replace")):
        errores.append(f"encargo.md tiene codificación rota («{malo}»)")

    lista_path = PROYECTO / "lista.json"
    if not lista_path.exists():
        errores.append("falta lista.json en la raíz del proyecto")
        for e in errores:
            print(f"✗ {e}")
        sys.exit(1)

    try:
        datos = json.loads(lista_path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as e:
        sys.exit(f"✗ lista.json no es JSON válido: {e}")

    if not isinstance(datos, dict):
        sys.exit("✗ lista.json debe ser un objeto con la clave `imagenes`.")

    errores.extend(errores_mojibake(datos, "lista.json"))
    imagenes = datos.get("imagenes")
    if not isinstance(imagenes, list) or not imagenes:
        errores.append("lista.json necesita una lista no vacía en `imagenes`")
        imagenes = []
    elif len(imagenes) > MAX_IMAGENES:
        errores.append(
            f"lista.json trae {len(imagenes)} imágenes: el máximo permitido por tanda es {MAX_IMAGENES}"
        )

    convertir_pendientes()

    vistos: set[str] = set()
    for idx, item in enumerate(imagenes):
        que = f"imagen {idx + 1}"
        if not isinstance(item, dict):
            errores.append(f"{que}: debe ser un objeto con `archivo` y `prompt`")
            continue
        archivo = str(item.get("archivo") or "").strip()
        prompt = str(item.get("prompt") or "").strip()
        if not archivo:
            errores.append(f"{que}: falta `archivo`")
            continue
        if archivo.startswith("_"):
            errores.append(f"{que}: «{archivo}» empieza con `_` (nombre reservado para intermedios)")
        if not archivo.lower().endswith(".png"):
            errores.append(f"{que}: «{archivo}» debe entregarse en .png")
        if "/" in archivo or "\\" in archivo:
            errores.append(f"{que}: «{archivo}» debe quedar en la raíz del proyecto, no en subcarpetas")
        if archivo in vistos:
            errores.append(f"{que}: archivo duplicado «{archivo}»")
        vistos.add(archivo)

        ruta = PROYECTO / archivo
        if not ruta.exists():
            errores.append(f"{que}: no existe {archivo}")
        elif not es_png_valido(ruta):
            errores.append(f"{que}: {archivo} no es un PNG válido")
        if not prompt:
            errores.append(f"{que}: falta `prompt`")

    if errores:
        for e in errores:
            print(f"✗ {e}")
        sys.exit(1)

    # Limpieza estricta de intermedios y huellas tras validar toda la tanda
    for crudo in PROYECTO.glob("_*.jpg"):
        crudo.unlink(missing_ok=True)
    for huella in PROYECTO.rglob("*.huella"):
        if "node_modules" not in huella.parts:
            huella.unlink(missing_ok=True)

    print(f"✓ listo: {len(imagenes)} {'imagen' if len(imagenes) == 1 else 'imágenes'} validadas en {PROYECTO}")


if __name__ == "__main__":
    main()
