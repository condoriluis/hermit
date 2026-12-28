"""narracion.py — la voz de un video narrado, lo que se oyó mal en ella y la mezcla con sus efectos y su música.

    voz = la_voz(PROYECTO)                                              # la última de fuentes/voz/
    segmentos = corregir(segmentos, {"alvor": "Albor"})                 # como se escribe, para los subtítulos
    pistas = sonar(PROYECTO, voz, [(1.2, SFX / "golpe.wav", 0.4)], total)     # public/sonido.wav, y el `sonido` de edicion.json
    pistas = sonar(PROYECTO, voz, efectos([(1.2, "click_1", 0.4)], total, SKILL / "sfx"), total)       # por su nombre
"""
import os
import re
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))  # al final: esto lo importan los estilos
from comp import FPS  # noqa: E402
from mezcla import ganancia, mezclar, volumen_de_musica  # noqa: E402
from pistas import a_public, duracion_wav  # noqa: E402

# Los efectos que comparten los estilos.
SFX = AQUI.parent / "assets" / "sfx"
MUSICA = ("public/musica.mp3", "musica.mp3", "public/musica.wav", "musica.wav")


def la_voz(proyecto: Path) -> Path:
    """La de `fuentes/voz/`; si hay varias, la última. Las rutas viejas (`public/voz.wav`, `voz.wav`) se mudan ahí."""
    carpeta = proyecto / "fuentes" / "voz"
    carpeta.mkdir(parents=True, exist_ok=True)
    for vieja in (proyecto / "public" / "voz.wav", proyecto / "voz.wav"):
        if vieja.exists():
            os.replace(vieja, carpeta / "voz.wav")
    hay = sorted(carpeta.glob("*.wav"), key=lambda p: p.stat().st_mtime)
    if not hay:
        sys.exit("✗ Falta la voz en fuentes/voz/ (VOZ.md de video-base).")
    return hay[-1]


def corregir(segmentos: list[dict], corrige: dict | None) -> list[dict]:
    """Lo que la transcripción oyó mal (un apellido, una marca), como se escribe: lo leen los subtítulos."""
    fuera = []
    for s in segmentos:
        texto = s.get("text", "")
        for oido, escrito in (corrige or {}).items():
            texto = re.sub(rf"(?<!\w){re.escape(oido)}(?!\w)", lambda _, e=escrito: e, texto, flags=re.I)
        fuera.append({**s, "text": texto})
    return fuera


def efectos(golpes: list[tuple[float, str, float]], total: float, suyos: Path | None = None) -> list[tuple[float, Path, float]]:
    """Los `cues` de `sonar` de unos golpes dichos por su nombre: el archivo de la carpeta del estilo (`suyos`) o el de la base. Los que
    caen después del final no suenan."""
    donde = lambda n: suyos / f"{n}.wav" if suyos and (suyos / f"{n}.wav").exists() else SFX / f"{n}.wav"
    return [(t, donde(n), g) for t, n, g in golpes if t < total]


def sonar(proyecto: Path, voz: Path, cues: list[tuple[float, Path, float]], total: float) -> dict:
    """La mezcla masterizada en `public/sonido.wav`, y las pistas por separado del monitor y de la línea de tiempo: los
    mismos efectos, en los mismos segundos y al mismo volumen. `cues`: el segundo, el archivo y el volumen de cada efecto.
    La música es la primera de `MUSICA` que haya en el proyecto."""
    musica = next((proyecto / p for p in MUSICA if (proyecto / p).exists()), None)
    volumen, ganancias = (volumen_de_musica(voz, musica), ganancia(voz, total)) if musica else (0.0, None)
    cruda, lista = proyecto / "revision" / "mezcla.wav", proyecto / "public" / "sonido.wav"
    mezclar(voz, total, cruda, cues, musica, volumen, ganancias)
    # --pico -1.4: el AAC del final sube el pico unas décimas.
    subprocess.run(["node", str(AQUI / "masterizar.mjs"), str(cruda), str(lista), "--pico", "-1.4"], check=True)
    cruda.unlink()

    final = round(total * FPS)
    rel = a_public(voz, "voz", proyecto)
    pistas: dict = {"voz": {"src": rel, "desde": 0, "hasta": min(final, round(duracion_wav(proyecto / "public" / rel) * FPS)), "volumen": 1.0}}
    if musica:
        pistas["musica"] = {"src": a_public(musica, "musica", proyecto), "desde": 0, "hasta": final, "volumen": volumen, "ganancia": ganancias}
    pistas["sfx"] = []
    for t, archivo, g in cues:
        rel, desde = a_public(archivo, archivo.stem, proyecto), max(0, round(t * FPS))
        if desde < final:
            n = max(1, round(duracion_wav(proyecto / "public" / rel) * FPS))
            pistas["sfx"].append({"src": rel, "desde": desde, "hasta": min(final, desde + n), "volumen": g})
    return pistas
