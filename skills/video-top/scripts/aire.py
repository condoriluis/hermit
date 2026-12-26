"""aire.py — un respiro en la voz: el segundo de silencio de antes de decir quién gana.

Un momento con `"respiro": 1.4` espera ese rato antes de su primera palabra, con la imagen de antes quieta y la música, que sube
sola cuando la voz calla. La voz del usuario no se toca: se hace una copia con el hueco, y la transcripción se corre igual.

    segmentos, cortes = respirar(momentos, segmentos)     los segmentos corridos, y (segundo de la voz de antes, cuánto) de cada hueco
    voz = con_aire(voz, cortes, revision / "voz-con-aire.wav")
"""
import array
import math
import sys
import wave
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[2] / "video-base" / "scripts"))  # al final: esto lo importa contar.py
from hermit import ffmpeg  # noqa: E402
from momentos import tiempos_de_escenas  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

RITMO = 48000


def respirar(momentos: list[dict], segmentos: list[dict]) -> tuple[list[dict], list[tuple[float, float]]]:
    """La transcripción con sus huecos, y dónde van en la voz que se grabó."""
    if not any(m.get("respiro") for m in momentos) or not segmentos:
        return segmentos, []
    van = tiempos_de_escenas(momentos, segmentos, segmentos[-1]["end"] + 1, de="top.json")
    cortes = [(m["t0"], float(m["respiro"])) for m in van if m.get("respiro")]
    fuera, corre = [], 0.0
    faltan = list(cortes)
    for s in segmentos:
        # Un respiro a mitad de una frase la parte en dos.
        while faltan and faltan[0][0] < s["end"] - 0.02:
            t, cuanto = faltan.pop(0)
            antes = [(a, b, w) for a, b, w in palabras_tiempo([s], 0.0) if a < t - 0.05]
            todas = palabras_tiempo([s], 0.0)
            if antes and len(antes) < len(todas):
                sigue = todas[len(antes)][0]
                fuera.append({"start": round(s["start"] + corre, 3), "end": round(antes[-1][1] + corre, 3), "text": " ".join(w for _, _, w in antes)})
                s = {**s, "start": sigue, "text": " ".join(w for _, _, w in todas[len(antes):])}
            corre += cuanto
        fuera.append({**s, "start": round(s["start"] + corre, 3), "end": round(s["end"] + corre, 3)})
    return fuera, cortes


def _callado(muestras: array.array, t: float, margen: float = 0.22) -> int:
    """La muestra más callada cerca de `t`: el corte cae entre dos palabras, no dentro de una."""
    lado = RITMO // 50
    ini, fin = max(0, round((t - margen) * RITMO)), min(len(muestras) - lado, round((t + 0.06) * RITMO))
    if fin <= ini:
        return max(0, min(len(muestras), round(t * RITMO)))
    fuerza = lambda i: math.fsum(abs(v) for v in muestras[i:i + lado:4])
    # A igual silencio, lo más cerca de la palabra.
    return min(range(ini, fin, lado // 2), key=lambda i: (round(fuerza(i) / 200), abs(i / RITMO - t))) + lado // 2


def con_aire(voz: Path, cortes: list[tuple[float, float]], salida: Path) -> Path:
    """Una copia de la voz con sus huecos, sin chasquidos: cada lado del corte se apaga en unas milésimas."""
    if not cortes:
        return voz
    ffmpeg("-i", str(voz), "-ac", "1", "-ar", str(RITMO), "-c:a", "pcm_s16le", str(salida))
    with wave.open(str(salida), "rb") as w:
        m = array.array("h", w.readframes(w.getnframes()))
    if sys.byteorder == "big":
        m.byteswap()
    fuera, antes, lima = array.array("h"), 0, RITMO // 100
    for t, cuanto in cortes:
        i = _callado(m, t)
        trozo = m[antes:i]
        for j in range(min(lima, len(trozo))):
            trozo[-1 - j] = round(trozo[-1 - j] * j / lima)
        fuera += trozo + array.array("h", bytes(2 * round(cuanto * RITMO)))
        for j in range(min(lima, len(m) - i)):
            m[i + j] = round(m[i + j] * j / lima)
        antes = i
    fuera += m[antes:]
    if sys.byteorder == "big":
        fuera.byteswap()
    with wave.open(str(salida), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes(fuera.tobytes())
    return salida
