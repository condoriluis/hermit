"""
Comprueba que cada línea de un clip la diga el personaje que toca, por su voz: transcribe el clip (Whisper, con los
tiempos de cada segmento), corta el audio de cada línea del guion y mide su tono (F0 mediano). La ficha de voz del
personaje dice si suena agudo o grave; si una línea «de voz aguda» salió grave (o al revés), Veo le dio la frase a
otro — el error que la transcripción no ve porque solo devuelve palabras, no quién habla.

Uso:  python comprobar_voz.py clips/esc-NN.mp4 dialogos/esc-NN.json

`dialogos/esc-NN.json` lo escribe el agente junto al .txt del paso 6 de NOVELA.md:
    [{"quien": "Rosaura", "aspecto": "the pineapple woman in the green dress, on the right",
      "ficha": "adult female voice, high, ...", "texto": "..."}, ...]
`aspecto` es como el prompt nombra a quien habla (Veo no sabe nombres); si falta, la línea sale solo con `quien`.

Sale 0 si todo cuadra (o no se pudo medir); sale 1 si alguna línea sonó con el tono contrario al de su ficha.
"""

import json
import re
import sys
import tempfile
import wave
from difflib import SequenceMatcher
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from hermit import norm, transcribir, wav16k  # noqa: E402 — antes que NumPy: dice qué paquete falta

import numpy as np  # noqa: E402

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


def etiqueta(linea: dict) -> str:
    """Quién debía decir la línea, con su aspecto del prompt si lo trae: es lo que hay que buscar en el clip."""
    quien, aspecto = linea.get("quien", "?"), (linea.get("aspecto") or "").strip()
    return f"{quien} («{aspecto}»)" if aspecto else quien


def veredicto(espera: str, f0: float) -> tuple[str, bool]:
    """El veredicto de una línea por su tono y lo que pide la ficha; el booleano dice si es un fallo."""
    if espera == "?":
        return "sin medir (la ficha no dice si es voz de hombre o de mujer: empiézala por «adult male/female voice»)", False
    if espera == "aguda" and f0 < GRAVE_HASTA:
        return "FALLA: sonó grave y su ficha es de voz aguda", True
    if espera == "grave" and f0 > AGUDO_DESDE + 20:
        return "FALLA: sonó agudo y su ficha es de voz grave", True
    if (espera == "aguda" and f0 >= AGUDO_DESDE) or (espera == "grave" and f0 <= AGUDO_DESDE):
        return "OK", False
    return "dudoso (tono en la zona compartida)", False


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
        quien, texto, ficha = etiqueta(linea), linea.get("texto", ""), linea.get("ficha", "")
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
        texto_veredicto, falla = veredicto(espera, f0)
        fallos += falla
        print(f"  {clip.stem} · {quien}: {f0:.0f} Hz · esperaba {espera} · {texto_veredicto}")
    if fallos:
        print(
            f"{clip.stem}: {fallos} línea(s) con la voz de otro personaje — mira quién movió la boca, revisa el cuadro"
            " (quien habla, delante y de frente) y regenera el clip (NOVELA.md, «Quién habla en el clip»)."
        )
        return 1
    print(f"{clip.stem}: voces cuadran.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
