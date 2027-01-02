"""
El disco de los estilos de video: un solo node_modules por plantilla, los temporales que deja Remotion y el espacio
antes de renderizar. Lo usan todos los estilos con plantilla; El Diff, a través de su `comun.py`. Hermit hace lo mismo
desde Opciones → Espacio en disco (`server/espacio.ts`): si cambias dónde vive algo aquí, cámbialo allí.

    from espacio import comprobar_disco, enlazar_modulos, limpiar_temporales
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterable
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from hermit import turno  # noqa: E402

TEMP = Path(tempfile.gettempdir())
# Un render deja varios GB de temporales; con el disco lleno se cae todo (el render, los agentes y Hermit).
DISCO_MINIMO_GB = 8
# Donde viven las carpetas node_modules compartidas, una por plantilla y versión de su package-lock (`casa_de`).
LOCAL = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".cache")
# Las cachés de webpack que se guardan por carpeta de módulos: Remotion hace una nueva (~210 MB) cada vez que cambia su
# configuración y no borra nunca las viejas. En nuevo-12 llegaron a 27 (5.7 GB). Su nombre sale también de la carpeta donde
# empaqueta, que es otra en cada render: sin podarlas antes de cada uno, repetir un mismo video las amontona.
CACHES_QUE_QUEDAN = 2
# La que se tocó hace menos de esto puede ser de un render que va ahora mismo.
CACHE_EN_USO = 15 * 60


def limpiar_temporales(horas: float = 6) -> None:
    """
    Borra de %TEMP% lo que dejan los renders con más de `horas` sin tocar: las carpetas `remotion-*` (el proyecto
    empaquetado, con una copia de todo `public/`, y los videos que baja el render) y `ed-rev-*`. Remotion no las borra
    cuando el proceso se corta, y en Windows a veces tampoco al terminar bien: en un día fueron 16, 22 GB.
    """
    limite = time.time() - horas * 3600
    for d in [*TEMP.glob("remotion-*"), *TEMP.glob("ed-rev-*")]:
        try:
            if d.is_dir() and d.stat().st_mtime < limite:
                shutil.rmtree(d, ignore_errors=True)
        except OSError:
            pass


def comprobar_disco(raiz: Path, minimo_gb: float = DISCO_MINIMO_GB) -> None:
    """Para antes de renderizar si el disco no aguanta un render. Primero barre los temporales y las cachés viejas."""
    limpiar_temporales()
    podar_cache(raiz / "node_modules", en_uso=CACHE_EN_USO)
    libre = shutil.disk_usage(raiz).free / 1e9
    if libre < minimo_gb:
        raise SystemExit(f"Quedan {libre:.1f} GB libres en el disco y un render deja varios GB de temporales. Con el disco "
                         "lleno se cae todo (el render, los agentes y Hermit). Pide al usuario que libere espacio (en Hermit: "
                         "Opciones → Espacio en disco) antes de seguir.")


def _completo(nm: Path) -> bool:
    return (nm / "remotion").is_dir() and (nm / "@remotion" / "cli").is_dir()


def es_union(p: Path) -> bool:
    """Si es una unión (junction) de Windows. `Path.is_junction` llegó con Python 3.12; antes, no se sabe."""
    return hasattr(p, "is_junction") and p.is_junction()


def _es_enlace(p: Path) -> bool:
    return p.is_symlink() or es_union(p)


def podar_cache(nm: Path, quedan: int = CACHES_QUE_QUEDAN, en_uso: float = 0) -> None:
    """De las cachés de webpack de un node_modules, deja las `quedan` más nuevas de cada tipo y borra las demás, menos las
    que se tocaron hace menos de `en_uso` segundos."""
    limite = time.time() - en_uso
    for tipo in (nm / ".cache" / "webpack").glob("remotion-*"):
        # Otro video pudo borrar una entre que se listan y se miran.
        variantes = sorted(((_tocada(d), d) for d in tipo.iterdir() if d.is_dir()), reverse=True)
        for hora, d in variantes[quedan:]:
            if hora <= limite:
                shutil.rmtree(d, ignore_errors=True)


def _tocada(d: Path) -> float:
    try:
        return d.stat().st_mtime
    except OSError:
        return 0


def _copiar(origen: Path, destino: Path) -> None:
    if os.name != "nt":
        shutil.copytree(origen, destino, symlinks=True)
        return
    # robocopy devuelve 1 cuando copió archivos: no es error (solo >= 8 lo es). Sin .cache: es la del otro proyecto.
    r = subprocess.run(["robocopy", str(origen), str(destino), "/E", "/MT:16", "/XD", str(origen / ".cache"),
                        "/NFL", "/NDL", "/NJH", "/NJS", "/NP"])
    if r.returncode >= 8:
        raise SystemExit(f"robocopy falló ({r.returncode})")


def _arbol(lock: bytes) -> dict:
    """Lo que instala un package-lock: sus paquetes sin la raíz (la raíz cambia con package.json, el árbol no siempre)."""
    paquetes = dict(json.loads(lock).get("packages", {}))
    paquetes.pop("", None)
    return paquetes


def casa_de(estilo: str, plantilla: Path) -> Path:
    """
    La carpeta compartida de una plantilla: `hermit-modulos/<estilo>-<huella de su package-lock>`. La de El Diff es la que
    tuvo siempre, `video-el-diff/modulos/<huella>`: con otra, quien ya lo usa bajaría todo de nuevo. Hermit la calcula igual.
    """
    huella = hashlib.sha1((plantilla / "package-lock.json").read_bytes()).hexdigest()[:10]
    if estilo == "video-el-diff":
        return LOCAL / "video-el-diff" / "modulos" / huella
    return LOCAL / "hermit-modulos" / f"{estilo}-{huella}"


def _compartidos(estilo: str, plantilla: Path, copias: Iterable[Path], podar: bool) -> Path:
    """
    El node_modules compartido de la plantilla. La primera vez lo llena: con la primera de `copias` del mismo árbol (copiar
    tarda menos que `npm ci`) o, si no hay, con `npm ci`. Los videos de un lote esperan su turno.
    """
    lock = (plantilla / "package-lock.json").read_bytes()
    casa = casa_de(estilo, plantilla)
    nm = casa / "node_modules"
    casa.mkdir(parents=True, exist_ok=True)
    with turno(f"modulos-{casa.name}", "Esperando: otro video está instalando node_modules."):
        if not _completo(nm):
            shutil.rmtree(nm, ignore_errors=True)
            for archivo in ("package.json", "package-lock.json"):
                shutil.copy2(plantilla / archivo, casa / archivo)
            arbol = _arbol(lock)
            origen = next((c for c in copias if _completo(c) and (c.parent / "package-lock.json").exists()
                           and _arbol((c.parent / "package-lock.json").read_bytes()) == arbol), None)
            if origen:
                print(f"copiando node_modules de {origen.parent.name} a {nm} (una sola vez) ...")
                _copiar(origen, nm)
            else:
                print(f"instalando node_modules en {nm} (una sola vez, tarda unos minutos) ...")
                subprocess.run("npm ci --no-audit --no-fund --loglevel=error", cwd=casa, shell=True, check=True)
        if podar:
            podar_cache(nm)
    return nm


def enlazar_modulos(raiz: Path, estilo: str, plantilla: Path, vecinos: list[Path] = ()) -> None:
    """
    Que el proyecto tenga su `node_modules`: una unión (junction) a la carpeta que comparten todos los videos de la
    plantilla, en %LOCALAPPDATA%/hermit-modulos/<estilo>-<huella>. Antes cada video copiaba el suyo (~1 GB): 14 videos
    explicativos eran 17 GB. Si alguien lo borró para hacer espacio, se vuelve a enlazar. Un video con su propia carpeta
    completa se queda como está (Hermit la cambia por el enlace al liberar espacio, si su package-lock es el mismo).
    `vecinos`: node_modules de otros videos de donde copiarlo la primera vez, en vez de bajarlo; los enlazados no cuentan.
    """
    enlazar_con_copias(raiz, estilo, plantilla, (v for v in vecinos if not _es_enlace(v)), podar=True)


def enlazar_con_copias(raiz: Path, estilo: str, plantilla: Path, copias: Iterable[Path], podar: bool) -> None:
    """
    Lo de `enlazar_modulos` cuando el estilo decide qué `copias` valen (se recorren solo si falta el compartido, ya con el
    turno) y si al enlazar se podan las cachés viejas (`podar_cache`).
    """
    propio = raiz / "node_modules"
    if _completo(propio):
        return
    if propio.is_symlink():
        os.unlink(propio)  # un enlace roto: apunta a una carpeta que ya no está
    elif _es_enlace(propio):
        os.rmdir(propio)
    elif propio.exists():
        shutil.rmtree(propio)  # una copia a medias
    nm = _compartidos(estilo, plantilla, copias, podar)
    if os.name != "nt":
        os.symlink(nm, propio, target_is_directory=True)
    else:
        # cmd responde en la página de códigos de la consola (OEM), no en UTF-8.
        r = subprocess.run(["cmd", "/c", "mklink", "/J", str(propio), str(nm)], capture_output=True)
        if r.returncode != 0:
            raise SystemExit(f"no se pudo enlazar node_modules: {(r.stdout + r.stderr).decode('oem', errors='replace')}")
    print(f"node_modules -> {nm}")
