"""pico_audio.py — que el sonido de un video quede por debajo de −1 dBTP ya comprimido, sin recodificar la imagen.

El AAC mueve el pico: en una mezcla normal, unas décimas; en una de golpes secos, hasta 4 dB (#352). Aquí se mide el AAC y,
solo si pasa de −1,1, se masteriza más bajo y se comprime otra vez. Lo que ya cumple sale como siempre, byte a byte.

    pegar(mudo, sonido, final)     el sonido de un estilo a su video dibujado (`entrega.con_sonido`, `remate.py`…)
    revisar(video)                 uno que ya salió con su sonido (el render de Remotion)

`unir.py` usa lo mismo (`bajar_pico`) con sus procesos vigilados.
"""
import os
import re
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.append(str(BASE))  # al final: esto lo importan los estilos
from hermit import ffmpeg  # noqa: E402

# Los códigos con que `masterizar.mjs` deja un audio que sirve sin clavar el nivel, y cómo lo dice el registro: el 3, lo
# que no se puede medir (una foto sola, la fila en silencio), con su volumen; el 4, lo muy dinámico, en lo más cercano a
# −14 LUFS sin pasar del pico. El export sigue con él; con cualquier otro código, se para.
AVISOS_MASTER = {3: "Audio sin masterizar", 4: "Audio por debajo del nivel"}
# El techo del audio terminado (dBTP), el de `masterizar.mjs`, y lo que queda siempre por debajo: cada red mide con lo suyo,
# y uno en −1,0 justo puede pasarse en otro medidor (#847). Si no lo respeta, se masteriza más bajo, estas veces.
TECHO_PICO = -1.0
MARGEN_PICO = 0.1
VUELTAS_PICO = 5


def alto(pico: float | None) -> bool:
    """Si ese pico no deja el margen. FFmpeg lo dice con un decimal: vale de −1,1 para abajo."""
    return pico is not None and round(pico, 1) > round(TECHO_PICO - MARGEN_PICO, 1)


def _correr(orden: list[str], _salida: Path, **opciones) -> subprocess.CompletedProcess:
    return subprocess.run(orden, **opciones)


def pico_de(ruta: Path, correr: Callable[..., subprocess.CompletedProcess] = _correr) -> float | None:
    """El true peak (dBTP) de un audio, medido como en `masterizar.mjs`, o None si no se pudo medir."""
    r = correr(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-i", str(ruta), "-map", "0:a:0", "-vn",
                "-af", "ebur128=peak=true", "-f", "null", "-"], ruta, stdout=subprocess.DEVNULL,
               stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"Peak:\s+(-?[\d.]+|-inf) dBFS", r.stderr[r.stderr.rfind("Summary:"):])
    return float(m[1]) if m and r.returncode == 0 else None


def correr_master(crudo: Path, sonido: Path, *opciones: str,
                  correr: Callable[..., subprocess.CompletedProcess] = _correr) -> tuple[int, list[str], str]:
    """`masterizar.mjs`: su código, lo que va al registro si el audio sirve y lo que escribió de errores."""
    r = correr(["node", str(BASE / "masterizar.mjs"), str(crudo), str(sonido), *opciones], sonido,
               stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    aviso = AVISOS_MASTER.get(r.returncode)
    return r.returncode, [f"{aviso}: {r.stderr.strip()}"] if aviso else r.stdout.splitlines(), r.stderr


def bajar_pico(crudo: Path, sonido: Path, destino: Path, comprimir: Callable[[Path, Path], None], techo: float = TECHO_PICO,
               medir: Callable[[Path], float | None] = pico_de,
               master: Callable[..., tuple[int, list[str], str]] = correr_master) -> list[str]:
    """Si el AAC de `destino` no queda bajo −1 dBTP con su margen, masteriza `crudo` en `sonido` con un techo más bajo (`techo` es el que
    tuvo) y lo comprime otra vez (`comprimir(sonido, otro)`), hasta que lo respete o `VUELTAS_PICO` veces, y deja en
    `destino` el de menos pico. Devuelve lo que va al registro, vacío si no hubo que tocarlo. Si una vuelta falla, queda lo
    que había."""
    primero = menor = pico = medir(destino)
    dicho: list[str] = []
    otro = destino.with_name(f"_otro{destino.name}")
    for _ in range(VUELTAS_PICO):
        if not alto(pico):
            break
        techo -= pico - (TECHO_PICO - MARGEN_PICO) + 0.1
        sonido.unlink(missing_ok=True)
        codigo, dice, errores = master(crudo, sonido, "--pico", f"{techo:.2f}")
        # También vale un WAV que no llegó a ese techo (sale con el código 1): cuenta el pico de su AAC.
        if codigo == 1:
            dice = [f"{AVISOS_MASTER[4]}: {errores.strip()}"]
        if not sonido.exists():
            break
        try:
            comprimir(sonido, otro)
        except subprocess.CalledProcessError:
            break
        pico = medir(otro)
        if pico is not None and pico < menor:
            os.replace(otro, destino)
            menor = pico
            dicho = [*dice, f"Al comprimirlo, el pico pasaba a {primero:.1f} dBTP: masterizado más bajo, queda en "
                            f"{menor:.1f}"]
    otro.unlink(missing_ok=True)
    return dicho


def _arreglar(mudo: Path, crudo: Path, salida: Path, tasa: str, mas: tuple[str, ...], techo: float) -> None:
    otro_master = salida.with_name(f"_pico-{salida.stem}.wav")
    try:
        for renglon in bajar_pico(crudo, otro_master, salida, lambda s, d: _juntar(mudo, s, d, tasa, mas), techo):
            if renglon != str(otro_master):
                print(renglon, flush=True)
    finally:
        otro_master.unlink(missing_ok=True)


def _juntar(mudo: Path, sonido: Path, salida: Path, tasa: str, mas: tuple[str, ...]) -> None:
    ffmpeg("-i", str(mudo), "-i", str(sonido), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", tasa,
           "-ar", "48000", *mas, "-movflags", "+faststart", str(salida))


def pegar(mudo: Path, sonido: Path, salida: Path, tasa: str = "192k", *mas: str, crudo: Path | None = None) -> None:
    """La imagen de `mudo`, copiada, con `sonido` (ya masterizado) en AAC a `tasa` y por debajo de −1 dBTP. `crudo`: la mezcla
    de antes del master, si se tiene; si no, lo que haya que bajar sale del propio `sonido`, que no se toca. `mas`: otras
    opciones de FFmpeg para la salida."""
    _juntar(mudo, sonido, salida, tasa, mas)
    pico = pico_de(salida)
    if alto(pico):
        _arreglar(mudo, crudo or sonido, salida, tasa, mas, min(TECHO_PICO, pico_de(sonido) or TECHO_PICO))


def revisar(video: Path, tasa: str = "192k") -> None:
    """Un video terminado que ya lleva su sonido: si no queda bajo −1 dBTP, se baja en su sitio."""
    _arreglar(video, video, video, tasa, (), TECHO_PICO)
