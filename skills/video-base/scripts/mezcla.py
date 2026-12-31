"""mezcla.py — la voz, la música y los efectos de un video en un solo WAV, por trozos: doce minutos con cientos de efectos
piden la misma memoria que uno.

    from mezcla import ganancia, mezclar, volumen_de_musica
    vol = volumen_de_musica(voz, musica)
    g = ganancia(voz, total)
    mezclar(voz, total, salida, cues=[(12.4, "tick_1.wav", 0.1)], musica=musica, volumen=vol, ganancias=g)

En un grafo de FFmpeg cada efecto guarda en memoria el silencio que lleva delante, y con muchos en un video largo se la
come. La salida va en coma flotante, sin recortar nada: la remata `masterizar.mjs`.
"""

import math
import subprocess
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from musica import sonoridad  # noqa: E402
from pistas import ganancia_musica  # noqa: E402

RITMO = 48000
TROZO_S = 10
# La música, en las pausas, a tantos LU por debajo de la voz; mientras se habla baja otro tanto (`ganancia`).
BAJO_LA_VOZ = 10.0
ENTRA, SALE = 2.5, 3.0


def volumen_de_musica(voz: Path, musica: Path, bajo: float = BAJO_LA_VOZ) -> float:
    """El volumen que deja cualquier pista, venga fuerte o floja, `bajo` LU por debajo de la voz."""
    (lv, _), (lm, _) = sonoridad(voz), sonoridad(musica)
    if not all(map(math.isfinite, (lv, lm))) or lm < -60:
        return 0.08
    return round(min(1.0, 10 ** ((lv - bajo - lm) / 20)), 4)


def ganancia(voz: Path, total: float, cede: float = 0.35) -> list[float]:
    """Cuánto suena la música cada 50 ms: los fundidos y lo que cede a la voz. `cede` ablanda el compresor de `pistas.py`,
    que la apaga casi del todo: con 0,35 baja unos 8 dB, y se sigue oyendo debajo."""
    duck = ganancia_musica(voz, 0.0, total, fundido_in=0.001, fundido_out=0.001)
    fuera = []
    for k, d in enumerate(duck):
        t = k * 0.05
        fuera.append(round(max(0.0, min(1.0, t / ENTRA, (total - t) / SALE)) * max(d, 1e-4) ** cede, 4))
    return fuera


def _tubo(archivo: Path, vueltas: bool = False) -> subprocess.Popen:
    return subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", *(["-stream_loop", "-1"] if vueltas else []), "-i", str(archivo),
                             "-ac", "2", "-ar", str(RITMO), "-f", "f32le", "-"], stdout=subprocess.PIPE)


def mezclar(voz: Path, total: float, salida: Path, cues: list[tuple[float, Path, float]] = (), musica: Path | None = None,
            volumen: float = 0.0, ganancias: list[float] | None = None) -> Path:
    """`cues`: (segundo, archivo, volumen). `ganancias`: la de la música cada 50 ms (`ganancia`)."""
    import numpy as np

    def leer(tubo, n):
        crudo = tubo.stdout.read(n * 8)
        x = np.frombuffer(crudo, dtype=np.float32).reshape(-1, 2)
        return x if len(x) == n else np.concatenate([x, np.zeros((n - len(x), 2), np.float32)])

    efectos = {}
    for _, archivo, _ in cues:
        if archivo not in efectos:
            crudo = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(archivo), "-ac", "2", "-ar", str(RITMO), "-f", "f32le", "-"],
                                   capture_output=True, check=True).stdout
            efectos[archivo] = np.frombuffer(crudo, dtype=np.float32).reshape(-1, 2)
    pendientes = sorted((round(max(0.0, t) * RITMO), archivo, g) for t, archivo, g in cues)
    todo = round(total * RITMO)
    tv, tm = _tubo(voz), _tubo(musica, True) if musica else None
    sale = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(RITMO), "-i", "-",
                             "-c:a", "pcm_f32le", str(salida)], stdin=subprocess.PIPE)
    try:
        for ini in range(0, todo, TROZO_S * RITMO):
            n = min(TROZO_S * RITMO, todo - ini)
            x = leer(tv, n).copy()
            if tm:
                cual = np.arange(ini, ini + n) / RITMO / 0.05
                g = np.interp(cual, np.arange(len(ganancias)), ganancias) if ganancias else np.ones(n)
                x += leer(tm, n) * (g * volumen).astype(np.float32)[:, None]
            for en, archivo, g in pendientes:
                e = efectos[archivo]
                a, b = max(en, ini), min(en + len(e), ini + n)
                if a < b:
                    x[a - ini:b - ini] += e[a - en:b - en] * g
            sale.stdin.write(x.astype(np.float32).tobytes())
        sale.stdin.close()
        if sale.wait():
            raise SystemExit("✗ FFmpeg no pudo escribir la mezcla del sonido.")
    finally:
        for tubo in filter(None, (tv, tm)):
            tubo.stdout.close()
            tubo.kill()
            tubo.wait()
        if sale.poll() is None:
            sale.kill()
    return salida
