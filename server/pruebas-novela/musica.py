"""musica.py — los cuatro tonos de la música de las novelas a su largo de verdad, con sus medidas y sus espectrogramas.

    python server/pruebas-novela/musica.py <carpeta> [segundos] [semilla]

Deja en la carpeta un WAV por tono y `espectrogramas.png`. La historia es inventada: una escena cada 7,5 s, un golpe a mitad y
otro a tres cuartos. Mide lo que tarda, el pico, el volumen de cada octava parte y lo que se repite: cuánto se parece cada trozo
de 8 s al que más se le parece de los siguientes (1 es el mismo).
"""
import sys
import time
import wave
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).resolve().parents[2] / "skills" / "novela-clips" / "scripts"))
import partitura  # noqa: E402

SR = partitura.SR


def baja(x: np.ndarray, por: int = 8) -> np.ndarray:
    """En mono y a una octava parte de la frecuencia: de sobra para comparar."""
    m = x.mean(0)[:x.shape[1] // por * por]
    return m.reshape(-1, por).mean(1).astype(np.float64)


def parecido(a: np.ndarray, b: np.ndarray, trozo: int) -> float:
    """El trozo de `a` que más se parece a alguno de `b`, en cualquier momento. Con `b` igual a `a`, solo mira lo que va después."""
    n, mayor = 1 << (len(a) + len(b)).bit_length(), 0.0
    fb, suma = np.fft.rfft(b, n), np.concatenate([[0], np.cumsum(b * b)])
    for i in range(0, len(a) - trozo + 1, trozo):
        w = a[i:i + trozo]
        c = np.fft.irfft(fb * np.conj(np.fft.rfft(w, n)), n)[:len(b) - trozo + 1]
        c = np.abs(c) / np.sqrt(np.maximum((suma[trozo:] - suma[:-trozo]) * (w @ w), 1e-9))
        desde = i + trozo if a is b else 0
        if desde < len(c):
            mayor = max(mayor, float(c[desde:].max()))
    return mayor


def pieza(tono: str, dura: float, semilla: int) -> np.ndarray:
    golpes, escenas = [round(dura * 5 / 12, 2), round(dura * 9 / 12, 2)], [k * 7.5 for k in range(int(dura / 7.5))]
    return partitura.tocar(partitura.componer(tono, dura, semilla, golpes, escenas, dura - 1.4), dura, tono, semilla)


def dibuja(x: np.ndarray, ancho: int = 1500, alto: int = 330) -> np.ndarray:
    """El espectrograma, de 40 Hz abajo a 12 kHz arriba, en gris."""
    m, ventana = x.mean(0), 8192
    entra = np.linspace(0, len(m) - ventana, ancho).astype(int)
    db = 20 * np.log10(np.abs(np.fft.rfft(np.stack([m[k:k + ventana] for k in entra]) * np.hanning(ventana), axis=1)) + 1e-6)
    f = np.geomspace(12000, 40, alto) / (SR / ventana)
    k = f.astype(int)
    tabla = db[:, k] + (db[:, k + 1] - db[:, k]) * (f - k)
    return (np.clip((tabla.T - tabla.max() + 75) / 75, 0, 1) * 255).astype(np.uint8)


def main() -> None:
    if not 2 <= len(sys.argv) <= 4:
        sys.exit(__doc__)
    from PIL import Image, ImageDraw
    sys.stdout.reconfigure(encoding="utf-8")
    carpeta = Path(sys.argv[1])
    dura, semilla = float(sys.argv[2]) if len(sys.argv) > 2 else 90.0, int(sys.argv[3]) if len(sys.argv) > 3 else 1
    carpeta.mkdir(parents=True, exist_ok=True)
    filas = []
    for tono in partitura.TONOS:
        antes = time.perf_counter()
        x = pieza(tono, dura, semilla)
        tarda = time.perf_counter() - antes
        partes = [20 * np.log10(np.sqrt((p ** 2).mean()) + 1e-9) for p in np.array_split(x, 8, axis=1)]
        chico = baja(x)
        otra = baja(pieza(tono, dura, semilla + 1))
        trozo = 8 * SR // 8
        print(f"{tono}: {tarda:.1f} s, pico {np.abs(x).max():.2f}, se repite {parecido(chico, chico, trozo):.2f}, "
              f"otra historia {parecido(chico, otra, trozo):.2f}, dB por octavos {' '.join(f'{p:.0f}' for p in partes)}")
        with wave.open(str(carpeta / f"{tono}.wav"), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((x.T * 32767).astype("<i2").tobytes())
        imagen = Image.fromarray(dibuja(x))
        ImageDraw.Draw(imagen).text((8, 6), tono, fill=255)
        filas.append(np.asarray(imagen))
    Image.fromarray(np.concatenate(filas)).save(carpeta / "espectrogramas.png")
    print(f"✓ {carpeta / 'espectrogramas.png'}")


if __name__ == "__main__":
    main()
