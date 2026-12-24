"""
Escribir en disco sin dejar nada a medias, para los scripts de Python de cualquier estilo. El par de `server/disco.ts`.

    import sys; sys.path.insert(0, "<base>/scripts")
    from disco import entera, guardar_json

Solo la biblioteca estándar: corre con el `python` del sistema y con el de Hermit.
"""

import json
import os
import stat
from pathlib import Path


def guardar_json(archivo: str | Path, datos, indent: int | None = 1, *, salto: bool = True, ascii: bool = False) -> None:
    """
    Un JSON entero o nada: primero en un temporal y después lo cambia por el bueno. Si falla o se corta a la mitad, queda
    el archivo de antes. La carpeta tiene que existir: la crea quien llama si puede faltar. `salto=False` lo deja sin el
    salto de línea del final, para los archivos que nunca lo llevaron. `ascii=True` escapa lo que no es ASCII: para una ruta
    con bytes que no son UTF-8 (en Linux) o un archivo que alguien lee sin decir su codificación.
    """
    archivo = Path(archivo)
    texto = json.dumps(datos, ensure_ascii=ascii, indent=indent) + ("\n" if salto else "")
    tmp = archivo.with_name(archivo.name + ".tmp")
    try:
        tmp.write_text(texto, encoding="utf-8", newline="\n")
    except BaseException:
        _quitar(tmp)
        raise
    _mismos_permisos(archivo, tmp)
    try:
        os.replace(tmp, archivo)
    except OSError:
        # Windows no deja reemplazar un archivo que otro programa tiene abierto (el antivirus, el estudio): va directo.
        # El temporal se quita después: si el corte llega justo ahí, queda él con todo.
        try:
            archivo.write_text(texto, encoding="utf-8", newline="\n")
        finally:
            _quitar(tmp)


def entera(archivo: Path) -> bool:
    """Si el JSON está y se puede leer: una escritura cortada pudo dejarlo a medias."""
    if not archivo.exists():
        return False
    try:
        json.loads(archivo.read_text(encoding="utf8"))
    except ValueError:
        return False
    return True


def _mismos_permisos(archivo: Path, tmp: Path) -> None:
    """El temporal toma los permisos del archivo que va a reemplazar, como si se hubiera escrito encima de él. En Windows
    no hace falta: ahí van con la carpeta."""
    if os.name != "posix":
        return
    try:
        os.chmod(tmp, stat.S_IMODE(archivo.stat().st_mode))
    except OSError:
        pass  # el archivo es nuevo, o el disco no guarda permisos


def _quitar(tmp: Path) -> None:
    try:
        tmp.unlink(missing_ok=True)
    except OSError:
        pass  # lo tiene abierto otro programa: lo pisa el próximo guardado
