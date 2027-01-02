"""
El Python de Hermit y sus procesos (yt-dlp, WhisperX), para los scripts de Python de cualquier estilo.

    import sys; sys.path.insert(0, "<base>/scripts")
    from hermit import hermit, proceso, wav16k, MODELOS

Siempre con -E -s -B -X utf8, las mismas banderas de la app: sin -B, Python reescribe sus .pyc, la app cree que el
entorno se dañó y vuelve a bajar 4 GB. Ya pasó dos veces.

Con solo importarlo, un paquete de Python que falte (NumPy, Pillow…) sale en una línea que dice cuál es y dónde se instala,
sin traza. Va antes de los `import` de esos paquetes: `import hermit  # noqa: E402,F401`. Y Ctrl+C corta todo lo que corre
y lo dice en otra (`cancelar.py`).
"""

import json
import os
import re
import subprocess
import sys
import tempfile
import time
import unicodedata
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
import cancelar  # noqa: E402

if sys.platform == "win32":
    import msvcrt
else:
    import fcntl

sys.stdout.reconfigure(encoding="utf-8")

# Fuera de Windows, Hermit pone APPDATA (scripts/start.mjs); sin Hermit, la misma carpeta que elige él.
APPDATA = Path(os.environ.get("APPDATA") or (Path.home() / "Library" / "Application Support" if sys.platform == "darwin"
                                             else Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")))
MODELOS = APPDATA / "youtube" / "modelos"
# Los pone Hermit en HERMIT_PROCESOS (también sirve para probar los de otra copia de la app sin tocar la que se usa); sin
# ella, los de la app donde vive esta skill (`<app>/skills/video-base/scripts`, aunque se llame por ~/.claude/skills).
PROCESOS = Path(os.environ.get("HERMIT_PROCESOS") or Path(__file__).resolve().parents[3] / "python" / "procesos")
BANDERAS = ["-E", "-s", "-B", "-X", "utf8"]

# Los paquetes que instala la app, con el nombre que les da (`PAQUETES` de server/requisitos.ts; un test los compara).
PAQUETES = {"PIL": "Pillow", "pptx": "python-pptx", "fpdf": "fpdf2", "numpy": "NumPy", "cv2": "OpenCV", "soundfile": "soundfile",
            "scipy": "SciPy", "playwright": "Playwright", "rembg": "rembg", "edge_tts": "edge-tts", "rapidocr": "RapidOCR"}
# Con lo que sale un script al que le falta uno: el que lo lanzó sale igual, sin repetirlo.
FALTA_PAQUETE = 69


def _sin_paquete(tipo, error, traza) -> None:
    """Lo que nadie atrapó: un Ctrl+C y un paquete que falta, en un renglón; lo demás, con su traza."""
    if issubclass(tipo, KeyboardInterrupt):
        cancelar.salir()
    if isinstance(error, ModuleNotFoundError):
        nombre = PAQUETES.get((error.name or "").split(".")[0])
        if nombre:
            print(f"✗ Falta {nombre}, que este paso necesita: se instala en Hermit, en Opciones → Tu equipo.", file=sys.stderr)
            sys.exit(FALTA_PAQUETE)
    if isinstance(error, subprocess.CalledProcessError) and error.returncode == FALTA_PAQUETE:
        # Si el que lo lanzó se guardó lo que dijo, se dice aquí.
        dicho = error.stderr or b""
        sys.stderr.write(dicho if isinstance(dicho, str) else dicho.decode("utf-8", "replace"))
        sys.exit(FALTA_PAQUETE)
    sys.__excepthook__(tipo, error, traza)


sys.excepthook = _sin_paquete


def python_hermit() -> Path:
    exe = "python/python.exe" if sys.platform == "win32" else "python/bin/python3"
    raiz = APPDATA / "youtube" / "piezas" / "python"
    candidatos = list(raiz.glob(f"*/{exe}"))
    if not candidatos:
        raise SystemExit(f"No encontré el Python de Hermit en {raiz}")
    # Como `elegirPython` de Hermit (server/requisitos.ts): el que instaló Hermit (`*-hermit`) y, entre iguales, el más nuevo.
    # Si cada uno eligiera otro, Hermit revisaría uno y las skills usarían el otro.
    return max(candidatos, key=lambda p: (p.relative_to(raiz).parts[0].endswith("-hermit"), p.stat().st_mtime))


def hermit(*args: str, **kw) -> subprocess.CompletedProcess:
    return subprocess.run([str(python_hermit()), *BANDERAS, *args], **kw)


def _tomar(f) -> bool:
    """El candado del sistema sobre `f`, sin esperar. False si lo tiene otro."""
    try:
        f.seek(0)
        if sys.platform == "win32":
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


def _soltar(f) -> None:
    f.seek(0)
    if sys.platform == "win32":
        msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
    else:
        fcntl.flock(f.fileno(), fcntl.LOCK_UN)


class _Fila:
    """
    Quién sigue en un turno: el de menor `prioridad` y, entre iguales, el que llegó antes. Sin ella ganaba el primero en
    mirar, y una voz que llegó a las 14:55 pasó por delante de otra de las 14:49 (ADR 0011). Cada uno que espera es un
    archivo en %TEMP%/hermit-<nombre>.fila con su candado puesto: si su proceso muere, el siguiente lo ve suelto y lo quita.
    """

    def __init__(self, nombre: str, prioridad: int):
        carpeta = Path(tempfile.gettempdir()) / f"hermit-{nombre}.fila"
        carpeta.mkdir(exist_ok=True)
        self.ruta = carpeta / f"{prioridad}-{time.time_ns()}-{os.getpid()}"
        self.f = open(self.ruta, "a+b")
        while not _tomar(self.f):  # otro lo está mirando en este instante
            time.sleep(0.05)

    def me_toca(self) -> bool:
        for otro in sorted(self.ruta.parent.iterdir(), key=lambda r: r.name):
            if otro.name >= self.ruta.name:
                return True
            try:
                with open(otro, "r+b") as f:
                    if not _tomar(f):
                        return False
                    _soltar(f)
                otro.unlink()
            except OSError:  # se fue mientras se miraba
                continue
        return True

    def salir(self) -> None:
        self.f.close()
        self.ruta.unlink(missing_ok=True)


@contextmanager
def turno(nombre: str, espera: str, prioridad: int | None = None):
    """
    Uno a la vez en toda la máquina: los procesos de un lote, que empiezan juntos, pasan de uno en uno. El candado es
    del sistema (%TEMP%/hermit-<nombre>.lock): si el proceso muere, se suelta solo. Con `prioridad`, se pasa en orden (`_Fila`).
    """
    fila = _Fila(nombre, prioridad) if prioridad is not None else None
    with open(Path(tempfile.gettempdir()) / f"hermit-{nombre}.lock", "a+b") as f:
        avisado = False
        try:
            while not ((fila is None or fila.me_toca()) and _tomar(f)):
                if not avisado:
                    print(espera, flush=True)
                    avisado = True
                time.sleep(3)
        finally:
            if fila:
                fila.salir()
        try:
            yield
        finally:
            _soltar(f)


def turno_gpu(voz: bool = False):
    """
    WhisperX ocupa unos 3 GB de los 6 de la GPU y el escritorio ya usa 1: dos a la vez no caben. Sin NVIDIA, WhisperX
    transcribe en el procesador (`int8`) y usa todos sus núcleos: tampoco gana nada con dos a la vez. Con `voz`, la que
    grabó el usuario, que tiene a su video esperando, pasa antes que el material de cualquier otro.
    """
    return turno("gpu", "Esperando: otro vídeo está transcribiendo.", 0 if voz else 1)


def turno_youtube():
    """
    YouTube, de uno en uno. En el lote del 8 de octubre bajaron 11 episodios a la vez desde la misma IP: YouTube
    respondió 429 y «Sign in to confirm you're not a bot», y 10 de los 11 vídeos del tema quedaron en 360p.
    """
    return turno("youtube", "Esperando a YouTube: hay otra descarga en curso.")


def _segundos(archivos: list[str]) -> float:
    """Lo que duran los WAV, o 0 si alguno no se puede leer."""
    try:
        return sum(duracion(a) for a in archivos)
    except Exception:
        return 0.0


def _tiempo(s: float) -> str:
    return f"unos {max(1, round(s / 5) * 5)} s" if s < 90 else f"unos {round(s / 60)} min"


def _anunciar(voz: float, cargado: bool) -> None:
    """
    Dice cuánto tardará en este equipo transcribir `voz` segundos de voz, de lo que midieron las anteriores en
    `equipo.json` (ver `python/procesos/medidas.py`); con Whisper ya cargado (`cargado`), sin la carga.
    """
    medida = {}
    try:
        medida = json.loads((MODELOS.parent / "equipo.json").read_text(encoding="utf-8")).get("voz") or {}
    except (OSError, ValueError):
        pass
    minutos = f"{int(voz // 60)}:{int(voz % 60):02d}"
    carga = 0 if cargado else medida.get("carga", 0)
    estimado = f"; en este equipo, {_tiempo(carga + medida['veces'] * voz)}" if medida.get("veces") else ""
    print(f"Transcribo {minutos} de voz{estimado}.", flush=True)


def _avance(voz: float):
    """Lo que dice cada 10 % cuánto lleva y cuánto falta: en una computadora lenta, sin eso, parecía colgado."""
    inicio = time.time()
    dicho = 0

    def avisar(parte: float) -> None:
        nonlocal dicho
        if voz and parte >= (dicho + 1) / 10 and parte < 1:
            dicho = int(parte * 10)
            falta = (time.time() - inicio) * (1 - parte) / parte
            print(f"Transcribiendo: {dicho * 10} % (faltan {_tiempo(falta)}).", flush=True)

    return avisar


def _correr(nombre: str, entrada: str, voz: float) -> tuple[int, str, str]:
    """Corre el proceso y, si transcribe `voz` segundos de voz, dice antes cuánto tardará y luego cuánto falta."""
    import threading

    if voz:
        _anunciar(voz, cargado=False)
    p = subprocess.Popen([str(python_hermit()), *BANDERAS, nombre], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         stderr=subprocess.PIPE, text=True, encoding="utf8", cwd=PROCESOS)
    errores: list[str] = []
    avisar = _avance(voz)

    def leer() -> None:
        for linea in p.stderr:
            if linea.startswith("@progreso"):
                avisar(float(linea.split()[1]))
            elif linea.startswith("@aviso "):
                print(linea[len("@aviso "):].strip(), flush=True)
            else:
                errores.append(linea)

    hilo = threading.Thread(target=leer, daemon=True)
    hilo.start()
    # Sin communicate(): la salida de errores ya la lee `leer`. El proceso lee toda la entrada antes de contestar.
    p.stdin.write(entrada)
    p.stdin.close()
    salida = p.stdout.read()
    p.wait()
    hilo.join()
    return p.returncode, salida, "".join(errores)


def _aparte(script: Path, registro: Path | None = None) -> subprocess.Popen | None:
    """
    Arranca `script` con el Python de Hermit, suelto de quien lo lanza (sigue vivo cuando este script acaba), con su
    salida en `registro` si se da. None si no se pudo.
    """
    salida = open(registro, "w", encoding="utf-8") if registro else subprocess.DEVNULL
    aparte = dict(close_fds=True, stdin=subprocess.DEVNULL, stdout=salida, stderr=salida)
    try:
        if sys.platform != "win32":
            p = subprocess.Popen([str(python_hermit()), *BANDERAS, str(script)], start_new_session=True, **aparte)
            cancelar.aparte(p)
            return p
        base = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        for flags in (base | subprocess.CREATE_BREAKAWAY_FROM_JOB, base):
            try:
                return subprocess.Popen([str(python_hermit()), *BANDERAS, str(script)], creationflags=flags, **aparte)
            except OSError:
                continue
        return None
    finally:
        if registro:
            salida.close()


VOZ_VIVA = Path(__file__).resolve().parent / "voz_viva.py"
PUERTO_VOZ = Path(tempfile.gettempdir()) / "hermit-voz.json"
REGISTRO_VOZ = Path(tempfile.gettempdir()) / "hermit-voz.log"
# Los procesos que atiende voz_viva.py.
VOZ_PROCESOS = ("transcribir.py", "transcribir-ajeno.py")
# Lo más que se espera a que cargue: con la máquina muy ocupada, una carga tardó 10 min.
VOZ_ARRANQUE = 15 * 60


def _whisper_en_gpu() -> bool:
    """
    Si aquí transcribe Whisper en una NVIDIA: el Python de Hermit es el de CUDA (`-cu128-`, como `motorDe` de
    server/requisitos.ts). Sin ella, Parakeet carga en 4 s y no hace falta tenerlo cargado.
    """
    if os.environ.get("HERMIT_MOTOR"):
        return False
    try:
        carpeta = python_hermit().relative_to(APPDATA / "youtube" / "piezas" / "python").parts[0]
    except (SystemExit, ValueError):
        return False
    return re.search(r"-cu\d+", carpeta) is not None


def _pedir_voz(pedido: dict, avisar=None) -> dict | None:
    """
    El pedido a Whisper ya cargado (voz_viva.py), pasando a `avisar` cada avance: su respuesta (`{"ok"}` o `{"error"}`),
    o None si no está o se cortó.
    """
    import socket

    try:
        puerto = json.loads(PUERTO_VOZ.read_text(encoding="utf-8"))["puerto"]
        with socket.create_connection(("127.0.0.1", puerto), timeout=10) as c, c.makefile("rwb") as f:
            c.settimeout(None)
            f.write((json.dumps(pedido) + "\n").encode("utf-8"))
            f.flush()
            for linea in f:
                texto = linea.decode("utf-8")
                if texto.startswith("@aviso "):
                    print(texto[len("@aviso "):].strip(), flush=True)
                    continue
                if not texto.startswith("@progreso"):
                    return json.loads(texto)
                if avisar:
                    avisar(float(texto.split()[1]))
    except (OSError, ValueError, KeyError):
        pass
    return None


def _soltar_voz() -> None:
    """Cierra la voz viva, si está: suelta su Whisper de la tarjeta."""
    _pedir_voz({"salir": True})


def _arrancar_voz() -> bool:
    """Arranca voz_viva.py y lo espera hasta que tiene Whisper cargado. False si no llegó."""
    print("Cargo Whisper una vez; las siguientes voces ya no lo esperan.", flush=True)
    PUERTO_VOZ.unlink(missing_ok=True)
    p = _aparte(VOZ_VIVA, REGISTRO_VOZ)
    limite = time.time() + VOZ_ARRANQUE
    while p and p.poll() is None and time.time() < limite:
        if PUERTO_VOZ.exists() and _pedir_voz({"ping": True}) is not None:
            return True
        time.sleep(1)
    if p and p.poll() is None:
        p.kill()
    return False


def _con_voz_viva(nombre: str, archivos: list[str], opciones: dict, voz: float) -> dict | None:
    """
    El proceso con Whisper ya cargado (voz_viva.py), que arranca si no está. None si no se pudo: entonces va el proceso
    de siempre, que también dice por qué falló, y la voz viva se cierra antes para no ocupar la tarjeta con dos Whisper.
    """
    if _pedir_voz({"ping": True}) is None and not _arrancar_voz():
        print("Whisper no quedó cargado: transcribo con el proceso de siempre.", flush=True)
        return None
    if voz:
        _anunciar(voz, cargado=True)
    r = _pedir_voz({"proceso": nombre, "files": archivos, "options": opciones}, _avance(voz))
    if r is None or "error" in r:
        print(f"Whisper ya cargado falló ({(r or {}).get('error', 'se cortó')}): lo repito con el proceso de siempre.",
              flush=True)
        _soltar_voz()
        return None
    return r["ok"]


def calentar_voz() -> None:
    """
    Deja Whisper cargado antes de que haga falta, con el turno de la GPU: lo lanza Hermit cuando un video empieza a
    trabajar (`server/voz-viva.ts`). Sin NVIDIA no hace nada: Parakeet carga en 4 s.
    """
    if _whisper_en_gpu():
        with turno_gpu():
            if _pedir_voz({"ping": True}) is None:
                _arrancar_voz()


def alineador(ingles: bool) -> dict:
    """
    Lo que `transcribir.py` necesita saber del idioma de la pieza: con qué mide cada palabra y, en inglés, que lo es. El
    del inglés lo baja él la primera vez.
    """
    return {"idioma": "en", "alineador": "base-960h-en"} if ingles else {"alineador": "voxpopuli-es"}


def proceso(nombre: str, archivos: list[str], opciones: dict) -> dict:
    """
    Corre un proceso de Hermit (python/procesos/<nombre>.py): JSON por stdin, JSON en la última línea de stdout. Con una
    NVIDIA, las transcripciones van a Whisper ya cargado (voz_viva.py): cargarlo en cada una tardaba de 36 s a 10 min.
    """
    entrada = json.dumps({"files": archivos, "options": opciones})
    voz = _segundos(archivos) if nombre.startswith("transcribir") else 0
    with turno_gpu(voz=nombre == "transcribir.py"):
        if nombre in VOZ_PROCESOS and _whisper_en_gpu():
            r = _con_voz_viva(nombre, archivos, opciones, voz)
            if r is not None:
                return r
        codigo, salida, errores = _correr(nombre, entrada, voz)
    if codigo != 0:
        raise SystemExit(f"{nombre} falló:\n{errores[-3000:]}")
    for marca in ('{"words"', '{"idioma"', '{"n"'):
        i = salida.rfind(marca)
        if i >= 0:
            return json.JSONDecoder().raw_decode(salida[i:])[0]
    raise SystemExit(f"{nombre} no devolvió JSON:\n{salida[-2000:]}")


VECTORES_VIVO = Path(__file__).resolve().parent / "vectores_vivo.py"
PUERTO_VECTORES = Path(tempfile.gettempdir()) / "hermit-vectores.json"


def _pedir_vectores(pedido: dict) -> dict | None:
    """El pedido al modelo ya cargado (vectores_vivo.py), o None si no está."""
    import socket

    try:
        puerto = json.loads(PUERTO_VECTORES.read_text(encoding="utf-8"))["puerto"]
        with socket.create_connection(("127.0.0.1", puerto), timeout=120) as c, c.makefile("rwb") as f:
            f.write((json.dumps(pedido) + "\n").encode("utf-8"))
            f.flush()
            return json.loads(f.readline())
    except (OSError, ValueError, KeyError):
        return None


def calentar_vectores() -> None:
    """Arranca vectores_vivo.py si no está, sin esperarlo (carga el modelo en ~15 s)."""
    if _pedir_vectores({"files": [], "options": {"modo": "ping"}}) is not None:
        return
    with turno("vectores", "Esperando: otro proceso está arrancando el modelo de vectores."):
        if _pedir_vectores({"files": [], "options": {"modo": "ping"}}) is not None:
            return
        PUERTO_VECTORES.unlink(missing_ok=True)
        _aparte(VECTORES_VIVO)


def vectorizar(archivo: str, opciones: dict) -> dict:
    """Como `proceso("vectores.py", [archivo], opciones)`, con el modelo ya cargado si se puede: el primer pedido lo
    arranca y lo espera (hasta 90 s); si no responde, el proceso de siempre."""
    # El Python de Hermit sin torch (Mac con Intel) no tiene vectores: que quien llama compare por palabras sin esperar.
    if "-onnx-" in str(python_hermit()):
        raise SystemExit("este equipo no tiene el modelo de vectores (su Python de Hermit no lleva torch)")
    pedido = {"files": [archivo], "options": opciones}
    r = _pedir_vectores(pedido)
    if r is None:
        calentar_vectores()
        limite = time.time() + 90
        while r is None and time.time() < limite:
            time.sleep(1)
            if PUERTO_VECTORES.exists():
                r = _pedir_vectores(pedido)
    if r is None or "error" in r:
        return proceso("vectores.py", [archivo], opciones)
    return r


def ffmpeg(*args: str) -> None:
    # -nostdin: dentro de un ciclo de la shell, ffmpeg se come la entrada del ciclo.
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", *args], check=True)


# El encoder de video de esta computadora: el de hardware que midió `equipo.cjs` de video-base y dejó en
# `equipo.json` (junto a MODELOS), o libx264 si no hay medida o si el hardware no ganó. Solo cambia quién
# codifica; la calidad va por el mismo camino en todos: un CRF ~18 o, con `bitrate`, la misma tasa, tope y búfer.
# Cada uno es `(calidad, bitrate) -> args`; `bitrate` es None (por calidad) o `(tasa, tope, búfer)`, como ("6M", "8M", "12M").

def _tasa(br: tuple[str, str, str]) -> list[str]:
    return ["-b:v", br[0], "-maxrate", br[1], "-bufsize", br[2]]


_ENCODERS = {
    # NVIDIA (en cualquier sistema): VBR con CQ, como un CRF; con bitrate, VBR a esa tasa. Por calidad lleva `-b:v 0`:
    # NVENC trae una tasa por defecto (2M) que, sin él, topaba a `-cq`. Quick Sync (ICQ), VideoToolbox (`-q:v`) y Media
    # Foundation (`quality`) no usan tasa si no se les da.
    "h264_nvenc": lambda c, br: ["-c:v", "h264_nvenc", "-rc", "vbr", *(_tasa(br) if br else ["-cq", str(min(51, c)), "-b:v", "0"]), "-preset", "p4", "-pix_fmt", "yuv420p"],
    # Intel Quick Sync: calidad por ICQ (`global_quality`, 1-51, menor = mejor); con bitrate, VBR. Toma NV12, no
    # yuv420p (los mismos 4:2:0 de 8 bits, en otro orden): con yuv420p FFmpeg avisaba y elegía NV12 por su cuenta.
    "h264_qsv": lambda c, br: ["-c:v", "h264_qsv", "-preset", "medium", *(_tasa(br) if br else ["-global_quality", str(min(51, c + 4))]), "-pix_fmt", "nv12"],
    # Apple (todo Mac): VideoToolbox, `-q:v` de 1 a 100; con bitrate, su tasa media y su tope.
    "h264_videotoolbox": lambda c, br: ["-c:v", "h264_videotoolbox", *(_tasa(br) if br else ["-q:v", "65"])],
    # Windows sin más: Media Foundation, por calidad o VBR con tope.
    "h264_mf": lambda c, br: ["-c:v", "h264_mf", *(["-rate_control", "pc_vbr", *_tasa(br)] if br else ["-rate_control", "quality", "-quality", "85"])],
}


# HEVC (H.265) por hardware: los mismos encoders con su variante hevc; sin él, libx265 por software.
_ENCODERS_HEVC = {
    "h264_nvenc": lambda c, br: ["-c:v", "hevc_nvenc", "-rc", "vbr", *(_tasa(br) if br else ["-cq", str(min(51, c + 6)), "-b:v", "0"]), "-preset", "p4", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"],
    "h264_qsv": lambda c, br: ["-c:v", "hevc_qsv", "-preset", "medium", *(_tasa(br) if br else ["-global_quality", str(min(51, c + 8))]), "-pix_fmt", "nv12", "-tag:v", "hvc1"],
    "h264_videotoolbox": lambda c, br: ["-c:v", "hevc_videotoolbox", *(_tasa(br) if br else ["-q:v", "55"]), "-tag:v", "hvc1"],
    "h264_mf": lambda c, br: ["-c:v", "hevc_mf", *(["-rate_control", "pc_vbr", *_tasa(br)] if br else ["-rate_control", "quality", "-quality", "75"]), "-tag:v", "hvc1"],
}


def encoder_medido() -> str:
    """El encoder de hardware que `equipo.cjs` midió como el más rápido en esta computadora, o '' si no hay medida."""
    try:
        return json.loads((MODELOS.parent / "equipo.json").read_text(encoding="utf-8")).get("encode", {}).get("nombre", "") or ""
    except Exception:
        return ""


def encoder_software(calidad: int = 18, codec: str = "h264", bitrate: tuple[str, str, str] | None = None) -> list[str]:
    """libx264 o libx265 (`preset medium`), por CRF o, con `bitrate`, a esa tasa: lo que codifica sin GPU."""
    if codec == "hevc":
        return ["-c:v", "libx265", *(_tasa(bitrate) if bitrate else ["-crf", str(calidad + 4)]), "-preset", "medium", "-pix_fmt", "yuv420p", "-tag:v", "hvc1"]
    return ["-c:v", "libx264", *(_tasa(bitrate) if bitrate else ["-crf", str(calidad)]), "-preset", "medium", "-pix_fmt", "yuv420p"]


def encoder_video(calidad: int = 18, codec: str = "h264", bitrate: tuple[str, str, str] | None = None) -> list[str]:
    """Los argumentos de ffmpeg para codificar el video de esta computadora (va tras `-c:v` incluido).
    `codec` es 'h264' (defecto) o 'hevc'. Con el encoder de hardware medido (`equipo.json`), ese; si no, libx264 o
    libx265 (`encoder_software`). `bitrate` (tasa, tope, búfer) pide esa tasa en vez de la calidad `calidad`."""
    hacer = (_ENCODERS_HEVC if codec == "hevc" else _ENCODERS).get(encoder_medido())
    return hacer(calidad, bitrate) if hacer else encoder_software(calidad, codec, bitrate)


def es_hardware(args: list[str]) -> bool:
    """Si estos argumentos (de `encoder_video`) codifican con un encoder de hardware y no con libx264/libx265."""
    return not args[1].startswith("lib")


def encoder_para(ancho: int, alto: int, calidad: int = 18, codec: str = "h264",
                 bitrate: tuple[str, str, str] | None = None) -> list[str]:
    """`encoder_video` para un video de `ancho`×`alto`, si abre aquí hoy (`encoder_abre`); si no, por software. Lo usan
    todos los scripts que codifican video para el usuario (unir.py, subtitulos.py)."""
    args = encoder_video(calidad, codec, bitrate)
    if not es_hardware(args) or encoder_abre(args, ancho, alto):
        return args
    print(f"El encoder {args[1]} no abre en esta computadora: se codifica por software.", flush=True)
    return encoder_software(calidad, codec, bitrate)


def encoder_abre(args: list[str], ancho: int, alto: int) -> bool:
    """Si este encoder abre de verdad aquí: un cuadro negro del tamaño del video, a ningún archivo. Un encoder de
    hardware puede estar en `equipo.json` y no abrir hoy (otro controlador, la GPU ocupada, otra computadora con la misma
    carpeta de datos); así se sabe antes de empezar, en menos de un segundo, y se codifica por software."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i", f"color=c=black:s={ancho}x{alto}:r=30:d=0.1",
                        "-frames:v", "1", *args, "-f", "null", "-"], capture_output=True, text=True)
    return r.returncode == 0


def wav16k(origen: Path, destino: Path) -> None:
    ffmpeg("-i", str(origen), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(destino))


def duracion(archivo) -> float:
    """Los segundos de un audio o vídeo, con ffprobe: lee cualquier WAV (el master sale en 24 bits, que `wave` de
    Python solo entiende desde la 3.12) con cualquier Python que corra los scripts."""
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(archivo)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def transcribir(wav: Path) -> dict:
    """WhisperX sobre un WAV cualquiera: `{"idioma", "segmentos": [{"start", "end", "text"}]}`."""
    v = wav.with_name(wav.stem + ".16k.wav")
    wav16k(wav, v)
    try:
        return proceso("transcribir-ajeno.py", [str(v)], {"modelos": str(MODELOS)})
    finally:
        v.unlink(missing_ok=True)


def norm(t: str) -> str:
    """Lo que se compara: minúsculas, sin acentos ni signos (solo letras, números y ñ)."""
    t = unicodedata.normalize("NFD", t.lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9ñ]+", " ", t).strip()


def cobertura(dicho: str, esperado: str) -> tuple[float, float]:
    """
    Qué tanto dijo el clip lo del guion: `(recuerdo, precision)` de 0 a 1, por palabras. Recuerdo = cuánto del guion
    se oyó; precision = cuánto de lo oído era del guion. Un clip que balbucea el guion falla en recuerdo; uno que lo
    dice y le agrega inventado, en precision.
    """
    d = Counter(norm(dicho).split())
    e = Counter(norm(esperado).split())
    if not e:
        return 1.0, 1.0
    oido = sum(min(d[w], e[w]) for w in e)
    return oido / sum(e.values()), oido / max(sum(d.values()), 1)


if __name__ == "__main__" and sys.argv[1:] == ["calentar-voz"]:
    calentar_voz()
