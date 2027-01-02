"""
El árbol de un proceso: él, los que lanzó y los que lanzaron esos. `Arbol(p)` dice cuánto procesador llevan entre todos
(`cpu`) y los cierra a todos a la fuerza, y a nadie más (`cerrar`). Lo usa `vigilar` de `unir.py`: Node no gasta nada
mientras trabaja el FFmpeg que lanzaron `masterizar.mjs` o `portada.mjs`, así que mirarlo solo a él no dice si avanza.

- **Windows:** un objeto de trabajo. Lo que lance un proceso del trabajo entra en él, el sistema suma lo que gastan, y se
  cierran juntos. Guarda procesos y no números. Lo que `p` lanzara antes de `Arbol(p)` queda fuera: se crea en cuanto se
  lanza `p`, y Node tarda más que eso en arrancar.
- **Linux y Mac:** los padres de `/proc/*/stat` o de `ps`. El número de uno que acabó se lo puede quedar otro, así que
  cada proceso es su número y cuándo nació. Uno que se quedó sin padre sigue siendo del árbol.

Sin dependencias.
"""

import os
import signal
import subprocess
import sys
from contextlib import suppress
from pathlib import Path
from typing import NamedTuple


class _Proceso(NamedTuple):
    padre: int
    nacio: str
    cpu: float  # segundos de procesador, sumados sus hilos
    acabo: bool = False  # solo espera a que su padre lo recoja


def _segundos(dice: str) -> float:
    """El `time` de `ps`: «1:02.50» son 62,5 segundos."""
    total = 0.0
    for x in dice.split(":"):
        total = total * 60 + float(x)
    return total


def _de_ps() -> dict[int, _Proceso]:
    # Un -o por columna: lo que sigue a `pid=` puede leerse como su título. En inglés: `ps` escribe la hora y los decimales
    # en el idioma del sistema, y en español son «0:01,50».
    columnas = [x for c in ("pid", "ppid", "stat", "lstart", "time") for x in ("-o", f"{c}=")]
    ps = subprocess.Popen(["ps", "-A", *columnas], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                          errors="replace", env={**os.environ, "LC_ALL": "C"})
    try:
        dice = ps.communicate(timeout=30)[0]
    except subprocess.TimeoutExpired:
        ps.kill()
        raise
    tabla = {}
    for renglon in dice.splitlines():
        campos = renglon.split()  # lstart son varias palabras: «Mon Dec 28 18:30:02 2026»
        with suppress(ValueError, IndexError):
            tabla[int(campos[0])] = _Proceso(int(campos[1]), " ".join(campos[3:-1]), _segundos(campos[-1]),
                                             campos[2].startswith("Z"))
    tabla.pop(ps.pid, None)  # se ve a sí mismo
    return tabla


def _de_proc() -> dict[int, _Proceso]:
    tics = os.sysconf("SC_CLK_TCK")
    tabla = {}
    for carpeta in os.listdir("/proc"):
        if carpeta.isdigit():
            with suppress(OSError, ValueError, IndexError):  # acabó mientras se miraba
                # Tras el nombre, que va entre paréntesis y puede llevar de todo.
                campos = Path(f"/proc/{carpeta}/stat").read_text(errors="replace").rsplit(")", 1)[1].split()
                tabla[int(carpeta)] = _Proceso(int(campos[1]), campos[19], (int(campos[11]) + int(campos[12])) / tics, campos[0] == "Z")
    return tabla


def _tabla() -> dict[int, _Proceso]:
    """Todos los procesos que hay ahora, por su número; vacía si no se pueden saber."""
    try:
        return _de_ps() if sys.platform == "darwin" else _de_proc()
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


class _ArbolPosix:
    aparte: set[int] = set()  # los que no cuentan, ni lo que lancen

    def __init__(self, p: subprocess.Popen):
        self.p = p
        self.suyos: dict[int, str] = {}  # los que viven: su número y cuándo nació
        self.gasto: dict[tuple[int, str], float] = {}  # también lo de los que acabaron: la suma nunca baja
        self._mirar()

    def _mirar(self) -> dict[int, _Proceso]:
        """Pone `suyos` al día y devuelve la tabla con que lo hizo."""
        tabla = _tabla()
        if not tabla:
            return tabla
        # Mientras `p` no haya acabado para Python, su número no puede ser de otro.
        if not self.gasto and self.p.pid in tabla and self.p.poll() is None:
            self.suyos[self.p.pid] = tabla[self.p.pid].nacio
        self._crecer(tabla)
        for pid, nacio in self.suyos.items():
            self.gasto[pid, nacio] = max(self.gasto.get((pid, nacio), 0.0), tabla[pid].cpu)
        return tabla

    def _crecer(self, tabla: dict[int, _Proceso]) -> None:
        """Quita de `suyos` los que acabaron y pone los que lanzaron los demás."""
        self.suyos = {pid: nacio for pid, nacio in self.suyos.items() if pid in tabla and tabla[pid].nacio == nacio}
        hijos: dict[int, list[int]] = {}
        for pid, uno in tabla.items():
            hijos.setdefault(uno.padre, []).append(pid)
        por_ver = [*self.suyos]
        for pid in por_ver:
            for hijo in hijos.get(pid, ()):
                if hijo not in self.suyos and hijo not in self.aparte:
                    self.suyos[hijo] = tabla[hijo].nacio
                    por_ver.append(hijo)

    def cpu(self) -> float | None:
        tabla = self._mirar()
        return sum(self.gasto.values()) if tabla and self.suyos else None

    def cerrar(self) -> None:
        # Primero se paran, cada uno después que su padre. Uno parado no lanza otro ni recoge a sus hijos, y el número de un
        # hijo sin recoger no se lo queda nadie: cada señal llega a quien es, aunque acabe entre que se mira y se manda.
        parados: list[int] = []
        while True:
            tabla = self._mirar()
            nuevos = [pid for pid in self.suyos if pid not in parados
                      and (tabla[pid].padre in parados or tabla[pid].padre not in self.suyos)] if tabla else []
            if not nuevos:
                break
            for pid in nuevos:
                _mandar(pid, signal.SIGSTOP)
            parados += nuevos
        # Y se cierran al revés, con sus padres aún parados.
        for pid in reversed(parados):
            _mandar(pid, signal.SIGKILL)
        self.p.kill()  # si no se pudo mirar; si ya acabó, no hace nada

    def soltar(self) -> None:
        pass


class Descendencia(_ArbolPosix):
    """Los que lanzó este mismo proceso, y los que lanzaron esos, menos los `aparte` y los suyos. Solo en Linux y Mac."""

    def __init__(self, aparte: set[int]):
        self.aparte, self.yo = aparte, os.getpid()
        self.suyos = {}

    def vivos(self, solo_hijos: bool = False) -> list[int]:
        tabla = _tabla()
        if not self.suyos and self.yo in tabla:
            self.suyos[self.yo] = tabla[self.yo].nacio
        self._crecer(tabla)
        return [pid for pid in self.suyos if pid != self.yo and not tabla[pid].acabo and (not solo_hijos or tabla[pid].padre == self.yo)]

    def avisar(self) -> None:
        """Un Ctrl+C a los que lanzó él: cada uno cierra a los suyos."""
        for pid in self.vivos(solo_hijos=True):
            _mandar(pid, signal.SIGINT)

    def matar(self) -> None:
        for pid in self.vivos():
            _mandar(pid, signal.SIGKILL)


def _mandar(pid: int, senal: int) -> None:
    with suppress(OSError):
        os.kill(pid, senal)


class _ArbolWindows:
    def __init__(self, p: subprocess.Popen):
        import ctypes
        from ctypes import wintypes
        self.p = p
        self.k = ctypes.WinDLL("kernel32", use_last_error=True)
        self.k.CreateJobObjectW.restype = wintypes.HANDLE
        self.k.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        self.k.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
        self.k.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p]
        self.k.TerminateJobObject.argtypes = [wintypes.HANDLE, wintypes.UINT]
        self.k.CloseHandle.argtypes = [wintypes.HANDLE]
        self.trabajo = self.k.CreateJobObjectW(None, None)
        if self.trabajo and not self.k.AssignProcessToJobObject(self.trabajo, int(p._handle)):
            self.soltar()  # ya había acabado, o el sistema no deja

    def cpu(self) -> float | None:
        import ctypes
        # JOBOBJECT_BASIC_ACCOUNTING_INFORMATION empieza por lo de usuario y lo del núcleo, en décimas de microsegundo, de
        # los que corren y de los que acabaron.
        cuenta = (ctypes.c_longlong * 6)()
        if not self.trabajo or not self.k.QueryInformationJobObject(self.trabajo, 1, cuenta, ctypes.sizeof(cuenta), None):
            return None
        return (cuenta[0] + cuenta[1]) / 1e7

    def cerrar(self) -> None:
        if not self.trabajo or not self.k.TerminateJobObject(self.trabajo, 1):
            self.p.kill()

    def soltar(self) -> None:
        """Cierra el objeto de trabajo, no los procesos."""
        if self.trabajo:
            self.k.CloseHandle(self.trabajo)
        self.trabajo = None


class Arbol(_ArbolWindows if sys.platform == "win32" else _ArbolPosix):
    """El árbol de `p`, que se acaba de lanzar. `cpu()`: los segundos de procesador que llevan todos, también los que ya
    acabaron, o None si no se pueden saber. `cerrar()`: los cierra a la fuerza. `soltar()`: al acabar de mirarlos."""
