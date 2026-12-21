"""
Comprueba que cada línea de un clip la diga el personaje que toca, por su voz: transcribe el clip (Whisper, con los
tiempos de cada segmento), corta el audio de cada línea del guion y mide su tono (F0 mediano). La ficha de voz del
personaje dice si suena agudo o grave; si una línea «de voz aguda» salió grave (o al revés), Veo le dio la frase a
otro — el error que la transcripción no ve porque solo devuelve palabras, no quién habla.

Uso:  python comprobar_voz.py clips/esc-NN.mp4 dialogos/esc-NN.json

`dialogos/esc-NN.json` lo escribe el agente junto al .txt del paso 6 de NOVELA.md:
    [{"quien": "Python", "ficha": "adult female voice, ...", "texto": "..."}, ...]

Sale 0 si todo cuadra (o no se pudo medir); sale 1 si alguna línea sonó con el tono contrario al de su ficha.
"""

import json
import re
import sys
import tempfile
import wave
from difflib import SequenceMatcher
from pathlib import Path

import numpy as np

from hermit import norm, transcribir, wav16k

# Tonos medidos en Hz de voz cantada/hablada: grave ~85-160, agudo ~165-255, niño más arriba. Se falla solo con
# margen claro: en la zona compartida (~160-190) el veredicto es «dudoso» y no obliga a repetir el clip.
AGUDO_DESDE = 175
GRAVE_HASTA = 165
NIÑO_DESDE = 230


def _ficha(ficha: str) -> str:
    f = ficha.lower()
    if re.search(r"\b(female|woman|girl|femenina|mujer)\b", f):
        return "aguda"
    if re.search(r"\b(male|man|boy|masculina|hombre)\b", f):
        return "grave"
    return "?"


def _f0_mediana(muestras: np.ndarray, sr: int = 16000) -> float:
    """F0 mediano del tramo con autocorrelación por cuadros de 64 ms. 0 si no hubo voz suficiente."""
    x = muestras.astype(np.float64)
    if not len(x) or np.abs(x).max() < 1e-4:
        return 0.0
    x = x / np.abs(x).max()
    fl, hop = int(0.064 * sr), int(0.016 * sr)
    lo, hi = int(sr / 500), int(sr / 60)  # 500 Hz a 60 Hz
    f0s = []
    for i in range(0, len(x) - fl, hop):
        fr = x[i : i + fl] - x[i : i + fl].mean()
        if np.sqrt(np.mean(fr**2)) < 0.015:
            continue
        ac = np.correlate(fr, fr, "full")[fl - 1 :]
        if len(ac) <= hi:
            continue
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] / max(ac[0], 1e-9) < 0.3:
            continue
        # La autocorrelación también pic.a en múltiplos del período: si el doble de lag correlaciona casi igual, el
        # período real es el doble (el argmax se queda en el armónico agudo y dobla el tono).
        while 2 * lag < hi and ac[2 * lag] > 0.6 * ac[lag]:
            lag *= 2
        f0s.append(sr / lag)
    return float(np.median(f0s)) if f0s else 0.0


def _segmento_de(linea: str, segmentos: list[dict]) -> dict | None:
    """El segmento de Whisper que mejor dice la línea, por parecido de palabras; solo si se parece de verdad."""
    l = norm(linea)
    mejor, puntaje = None, 0.0
    for s in segmentos:
        p = SequenceMatcher(None, l, norm(s.get("text", ""))).ratio()
        if p > puntaje:
            mejor, puntaje = s, p
    return mejor if puntaje >= 0.55 else None


def _leer_wav16k(archivo: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(archivo), "rb") as w:
        sr, n, sw = w.getframerate(), w.getnframes(), w.getsampwidth()
        datos = w.readframes(n)
    if sw != 2:
        raise SystemExit(f"{archivo} no es PCM de 16 bits; pasa un wav16k.")
    return np.frombuffer(datos, dtype="<i2"), sr


def main() -> int:
    if len(sys.argv) != 3:
        sys.exit("Uso: python comprobar_voz.py <clip.mp4> <dialogos.json>")
    clip, json_lineas = Path(sys.argv[1]), Path(sys.argv[2])
    lineas = json.loads(json_lineas.read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory(prefix="hermit-voz-") as tmp:
        wav = Path(tmp) / "audio.wav"
        wav16k(clip, wav)
        dicho = transcribir(wav)
        pcm, sr = _leer_wav16k(wav)
    segmentos = dicho.get("segmentos", [])
    fallos = 0
    for linea in lineas:
        quien, texto, ficha = linea.get("quien", "?"), linea.get("texto", ""), linea.get("ficha", "")
        espera = _ficha(ficha)
        seg = _segmento_de(texto, segmentos)
        if not seg:
            print(f"  {clip.stem} · {quien}: sin medir (la transcripción no encontró su línea)")
            continue
        ini, fin = max(0.0, seg["start"] - 0.1), min(len(pcm) / sr, seg["end"] + 0.15)
        f0 = _f0_mediana(pcm[int(ini * sr) : int(fin * sr)], sr)
        if not f0:
            print(f"  {clip.stem} · {quien}: sin medir (no se oyó voz en su tramo)")
            continue
        if espera == "aguda" and f0 < GRAVE_HASTA:
            veredicto = "FALLA: sonó grave y su ficha es de voz aguda"
            fallos += 1
        elif espera == "grave" and f0 > AGUDO_DESDE + 20:
            veredicto = "FALLA: sonó agudo y su ficha es de voz grave"
            fallos += 1
        elif espera == "aguda" and f0 >= AGUDO_DESDE:
            veredicto = "OK"
        elif espera == "grave" and f0 <= AGUDO_DESDE:
            veredicto = "OK"
        else:
            veredicto = "dudoso (tono en la zona compartida)"
        print(f"  {clip.stem} · {quien}: {f0:.0f} Hz · esperaba {'aguda' if espera == 'aguda' else 'grave' if espera == 'grave' else '?'} · {veredicto}")
    if fallos:
        print(f"{clip.stem}: {fallos} línea(s) con la voz de otro personaje — regenera el clip.")
        return 1
    print(f"{clip.stem}: voces cuadran.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
