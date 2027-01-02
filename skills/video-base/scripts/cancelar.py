"""cancelar.py — qué pasa con Ctrl+C en cualquier script de un estilo: un renglón claro, nada corriendo y nada a medias.

Lo pone `hermit.py` con solo importarlo. El proyecto lo dice `Reloj` (`proyecto(raiz)`) o su candado
(`candado.tomados`); de él se borran los temporales del render. Lo hecho se queda (`out/partes/`, la transcripción, la voz), y
la corrida que sigue continúa desde ahí.

El Ctrl+C de la terminal le llega a todos a la vez. Python no los esperaba: mataba al render mientras cerraba su Chrome, que
se quedaba corriendo. En Windows, además, Chrome suelta su carpeta (unos 8 MB en `out/tmp`) un momento después de cerrarse.

Sin dependencias.
"""
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from contextlib import suppress
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
import candado  # noqa: E402
from arbol_procesos import Descendencia  # noqa: E402

DICE = "✗ Cancelado. Lo que ya estaba hecho se queda: la próxima corrida sigue desde ahí."
# Con lo que sale un programa que cortó Ctrl+C.
SALIDA = 130
# Lo que se espera a que cada uno cierre lo suyo, en segundos: los que recibieron el Ctrl+C, los que no (se les manda) y la
# carpeta que Windows aún no suelta.
CIERRAN, AVISADOS, SUELTA = 2.0, 6.0, 5.0
# Un script que lanzó otro no repite el renglón.
_AVISO = "HERMIT_CANCELA_OTRO"

_proyectos: list[Path] = []
_aparte: set[int] = set()


def proyecto(raiz: Path) -> None:
    """El proyecto en que se trabaja: si se cancela, se queda sin sus temporales."""
    if (raiz := Path(raiz).resolve()) not in _proyectos:
        _proyectos.append(raiz)


def aparte(p: subprocess.Popen) -> None:
    """`p` sigue vivo aunque se cancele (el Whisper que queda cargado para otros videos)."""
    _aparte.add(p.pid)


def _cerrar_hijos() -> None:
    if sys.platform == "win32":
        return  # el Ctrl+C les llegó a todos, y Python solo lo atiende cuando acaba el que espera
    suyos = Descendencia(_aparte)
    for tope, despues in ((CIERRAN, suyos.avisar), (AVISADOS, suyos.matar)):
        hasta = time.monotonic() + tope
        while suyos.vivos():
            if time.monotonic() > hasta:
                despues()
                break
            time.sleep(0.05)


def _ctrl_c(*_) -> None:
    # Otro Ctrl+C no corta la limpieza a la mitad.
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    _cerrar_hijos()
    raise KeyboardInterrupt


def limpiar() -> None:
    """Los temporales del render de cada proyecto, si no es de otro que sigue en él."""
    aqui = Path.cwd()
    for raiz in dict.fromkeys([*_proyectos, *candado.tomados, *([aqui] if (aqui / "remotion.config.ts").exists() else [])]):
        if candado.de_otro(raiz):
            continue
        # `_viejo-…` es el video de antes, apartado mientras entra el nuevo: puede ser el único que hay.
        sobra = [raiz / "out" / "tmp", *(x for x in (raiz / "out").glob("_*") if not x.name.startswith("_viejo-")),
                 *(raiz / "out" / "partes").glob("_render-*"), raiz / "revision" / "mezcla.wav"]
        hasta = time.monotonic() + SUELTA
        while sobra := [x for x in sobra if x.exists() or x.is_symlink()]:
            for x in sobra:
                if x.is_dir() and not x.is_symlink():
                    shutil.rmtree(x, ignore_errors=True)
                else:
                    with suppress(OSError):
                        x.unlink()
            if time.monotonic() > hasta:
                break
            time.sleep(0.1)


def salir() -> None:
    """Lo último de una corrida cancelada, cuando ya pasaron los `finally`."""
    limpiar()
    if not _repite:
        print(DICE, file=sys.stderr, flush=True)
    sys.exit(SALIDA)


_repite = _AVISO in os.environ
os.environ[_AVISO] = "1"
if threading.current_thread() is threading.main_thread() and signal.getsignal(signal.SIGINT) is signal.default_int_handler:
    signal.signal(signal.SIGINT, _ctrl_c)
