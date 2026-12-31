"""
Voces TTS por personaje para las escenas que la llevan (`voces/esc-NN.json` en el proyecto): la voz de cada línea la
pone un motor fijo (AI Studio, Fish Audio o ElevenLabs, vía `/api/voz/generar` de Hermit), no Veo — así un personaje
suena igual en todas las escenas. El clip se genera normal (con su audio, para que las bocas se muevan) y aquí se le
cambia la pista de audio por las líneas TTS, que además marcan los subtítulos con los tiempos reales de cada WAV.

Archivos del proyecto (los escribe el agente según el elenco de ESE proyecto — no hay personajes fijos):
    voces/personajes.json   {"<nombre del personaje>": "<voz>"} — la voz fija de cada uno (AI Studio, Fish, ElevenLabs)
    voces/esc-NN.json        [{"quien": "<quien habla>", "texto": "<su línea>"}, ...] en el orden en que se dicen

`preparar()` devuelve, por escena con archivo, su mp4 con el audio TTS y los segmentos sintéticos (mismo formato que
`transcribir`) para subtítulos y transcripcion.txt. Las escenas sin `voces/esc-NN.json` no se tocan: siguen con el
audio de Veo.

Cada WAV queda en `revision/voz/` con la huella de lo que suena (la voz y el texto, `_wav_para`) en el nombre: una línea
que no cambió no se vuelve a pedir, aunque cambie de lugar, y una a la que le cambiaron el texto o la voz se pide de
nuevo. Los WAV de antes, nombrados por su posición (`esc-NN-<i>.wav`), ya no se leen. Cuando todas las líneas
salieron, `_limpiar` borra los WAV de esas escenas que ya no suenan (y su `.huella` de la API), para que la carpeta no
crezca con audio muerto.

Junto a `revision/<stem>-voz.mp4` queda `revision/<stem>-voz.json`, lo que suena en él línea por línea (la voz, el texto,
su WAV y lo que dura): el Editor de Hermit lo lee para poner cada línea en la línea de tiempo y marcar las que se
cambiaron y aún no suenan. `python voz_tts.py linea <proyecto> <stem> <indice>` regenera una sola línea (su WAV, con la
misma huella y la misma API) y vuelve a armar el MP4 de la escena; las demás suenan como estaban.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))  # al final: esto lo importan los estilos
from disco import guardar_json  # noqa: E402

URL = __import__("os").environ.get("HERMIT_URL", "http://127.0.0.1:4848")
INICIO = 0.3      # lo que tarda en empezar a hablar tras empezar el clip
ENTRE_LINEAS = 0.35


def _pedir(ruta: str, datos: dict | None = None) -> dict:
    pedido = urllib.request.Request(URL + ruta, data=json.dumps(datos).encode() if datos else None,
                                    headers={"content-type": "application/json"})
    try:
        with urllib.request.urlopen(pedido, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            sys.exit(f"Voz TTS: {json.load(e).get('error', e)}")
        except Exception:
            sys.exit(f"Voz TTS: {e}")


def _wav_para(carpeta: Path, stem: str, voz: str, texto: str) -> Path:
    """Dónde va el WAV de una línea. Su sonido lo deciden solo la voz (como la nombra su motor) y el texto: es todo
    lo que se le pide a `/api/voz/generar`, y el modelo de cada motor lo fija Hermit. Van en el nombre como huella."""
    huella = hashlib.sha1(json.dumps([voz, texto], ensure_ascii=False).encode()).hexdigest()[:12]
    return carpeta / f"{stem}-{huella}.wav"


def _wav_de(texto: str, voz: str, destino: Path) -> None:
    """La línea en WAV con la voz fija del personaje, por la API de voz de Hermit. AI Studio falla a rachas (403 y
    429 sueltos): se reintenta hasta tres veces antes de parar el montaje."""
    if destino.exists():
        return
    error = ""
    for espera in (0, 45, 90, 150):
        if espera:
            time.sleep(espera)
        t = _pedir("/api/voz/generar", {"texto": texto, "voz": voz, "salida": str(destino.resolve())})
        while t.get("estado") in ("en-fila", "generando"):
            time.sleep(3)
            t = _pedir(f"/api/voz/trabajos/{t['id']}?esperar=40")
        if t.get("estado") == "lista" or destino.exists():
            return
        error = t.get("error", "no se generó la línea")
    sys.exit(f"Voz TTS: {error} (4 intentos; si es la cuota del día de AI Studio, mañana sale)")


def _limpiar(carpeta: Path, usados: dict[str, set[Path]]) -> None:
    """Borra de `carpeta` los WAV de este script que ya no suena ninguna línea: por escena procesada, los nombrados
    por su posición (`<stem>-<i>.wav`) o por su huella (`<stem>-<hash12>.wav`) que no están en `usados[stem]`, con el
    `<wav>.huella` que les deja `/api/voz/generar`. Lo demás (otras escenas, otros archivos) no se toca."""
    for stem, wavs in usados.items():
        propio = re.compile(re.escape(stem) + r"-(\d+|[0-9a-f]{12})\.wav")
        for f in carpeta.iterdir():
            if f.is_file() and propio.fullmatch(f.name) and f not in wavs:
                f.unlink()
                f.with_name(f.name + ".huella").unlink(missing_ok=True)


def _duracion(wav: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def tiempos(duraciones: list[float], total: float) -> list[tuple[float, float]]:
    """Dónde suena cada línea en el clip: la primera en `INICIO`, cada una tras la anterior y `ENTRE_LINEAS`, y ninguna
    pasa de `total` (lo que dura el clip). La misma regla pone las líneas en el Editor (`tiemposDeVoz`)."""
    salida, t = [], INICIO
    for dur in duraciones:
        salida.append((t, min(t + dur, total)))
        t += dur + ENTRE_LINEAS
    return salida


def _montar(clip: Path, revision: Path, total: float, lineas: list[dict]) -> None:
    """El audio de la escena con cada línea en su sitio (silencio alrededor, a la duración del clip), en
    `revision/<stem>-voz.mp4` con la misma imagen, y `revision/<stem>-voz.json` con lo que suena en él. Cada línea es
    `{quien, voz, texto, wav, dur}`; sin `wav`, en su lugar no suena nada."""
    mezcla = revision / f"{clip.stem}-voz.wav"
    entradas, filtros = [], []
    for desde, linea in zip((d for d, _ in tiempos([l["dur"] for l in lineas], total)), lineas):
        if not linea["wav"]:
            continue
        j = len(entradas) // 2
        entradas += ["-i", str(revision / "voz" / linea["wav"])]
        filtros.append(f"[{j}:a]aresample=48000,aformat=channel_layouts=stereo,adelay={int(desde * 1000)}|{int(desde * 1000)}[l{j}]")
    n = len(entradas) // 2
    if n:
        filtros.append("".join(f"[l{j}]" for j in range(n)) + f"amix=inputs={n}:normalize=0,apad,atrim=0:{total:.3f},asetpts=PTS-STARTPTS[a]")
    else:
        entradas += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        filtros.append(f"[0:a]atrim=0:{total:.3f}[a]")
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", *entradas, "-filter_complex", ";".join(filtros),
                    "-map", "[a]", "-c:a", "pcm_s16le", str(mezcla)], check=True)
    mp4 = revision / f"{clip.stem}-voz.mp4"
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-i", str(clip), "-i", str(mezcla),
                    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "pcm_s16le", "-t", f"{total:.3f}", str(mp4)],
                   check=True)
    manifiesto = revision / f"{clip.stem}-voz.json"
    guardar_json(manifiesto, {"lineas": lineas}, salto=False)


def _manifiesto(revision: Path, stem: str) -> list[dict]:
    """Lo que suena en `revision/<stem>-voz.mp4`, si se armó con este script (si no, nada)."""
    try:
        lineas = json.loads((revision / f"{stem}-voz.json").read_text(encoding="utf-8")).get("lineas")
        return lineas if isinstance(lineas, list) else []
    except (OSError, ValueError, AttributeError):
        return []


def preparar(proyecto: Path, clips: list[Path], revision: Path) -> dict:
    """
    Por cada clip con `voces/<stem>.json`: genera las líneas TTS, las mezcla en un audio para la duración del clip,
    deja `revision/<stem>-voz.mp4` (video igual, audio TTS) y devuelve `{stem: {"mp4": Path, "segmentos": [...]}}`.
    """
    mapa_path = proyecto / "voces" / "personajes.json"
    if not mapa_path.exists():
        return {}
    mapa = json.loads(mapa_path.read_text(encoding="utf-8"))
    salida = {}
    carpeta_wav = revision / "voz"
    pendientes = []
    for clip in clips:
        vf = proyecto / "voces" / f"{clip.stem}.json"
        if not vf.exists():
            continue
        lineas = json.loads(vf.read_text(encoding="utf-8"))
        if lineas:
            pendientes.append((clip, lineas))
    # Cada línea TTS tarda segundos (la API de voz): el % sube por línea para que el progreso no se quede clavado.
    total_lineas = sum(len(lineas) for _, lineas in pendientes)
    hechas = 0
    usados: dict[str, set[Path]] = {}
    for clip, lineas in pendientes:
        carpeta_wav.mkdir(exist_ok=True)
        total = _duracion(clip)
        hechas_escena = []
        for linea in lineas:
            quien, texto = linea["quien"], linea["texto"].strip()
            voz = mapa.get(quien)
            if not voz:
                sys.exit(f"{clip.stem}: «{quien}» no tiene voz en voces/personajes.json (hay: {', '.join(mapa)}).")
            wav = _wav_para(carpeta_wav, clip.stem, voz, texto)
            _wav_de(texto, voz, wav)
            hechas += 1
            if total_lineas:
                print(f"HERMIT_PROGRESO: {5 + min(3, hechas * 3 // total_lineas)}|Generando voces {hechas}/{total_lineas}", flush=True)
            usados.setdefault(clip.stem, set()).add(wav)
            hechas_escena.append({"quien": quien, "voz": voz, "texto": texto, "wav": wav.name, "dur": _duracion(wav)})
        segmentos = [{"start": a, "end": b, "text": l["texto"]}
                     for (a, b), l in zip(tiempos([l["dur"] for l in hechas_escena], total), hechas_escena)]
        _montar(clip, revision, total, hechas_escena)
        salida[clip.stem] = {"mp4": revision / f"{clip.stem}-voz.mp4", "segmentos": segmentos}
        print(f"  {clip.stem}: {len(lineas)} línea(s) con voz TTS")
    # Solo aquí, con todas las líneas hechas: si una falló, `sys.exit` ya paró y no se borra nada.
    if usados:
        _limpiar(carpeta_wav, usados)
    return salida


def regenerar_linea(proyecto: Path, stem: str, indice: int) -> None:
    """
    Regenera solo la línea `indice` de `voces/<stem>.json` (su WAV, con la misma huella y la misma API que `preparar`)
    y vuelve a armar `revision/<stem>-voz.mp4`. Las demás no se piden: suenan lo que ya sonaba en el MP4 (su WAV de
    antes), aunque hayan cambiado; si su WAV ya no está, su lugar queda en silencio. Así una línea que se cambió y no se
    regeneró sigue marcada como tal. Al final, como `preparar`, `_limpiar` borra los WAV de la escena que ya no suenan
    en el MP4 nuevo (y su `.huella`): deshacer un cambio y regenerar vuelve a pedir esa línea.
    """
    revision = proyecto / "revision"
    clip = proyecto / "clips" / f"{stem}.mp4"
    mapa = json.loads((proyecto / "voces" / "personajes.json").read_text(encoding="utf-8"))
    lineas = json.loads((proyecto / "voces" / f"{stem}.json").read_text(encoding="utf-8"))
    if not 0 <= indice < len(lineas):
        sys.exit(f"{stem}: no tiene la línea {indice} (tiene {len(lineas)}).")
    if not clip.exists():
        sys.exit(f"{stem}: no está {clip.relative_to(proyecto)}.")
    quien, texto = lineas[indice]["quien"], lineas[indice]["texto"].strip()
    voz = mapa.get(quien)
    if not voz:
        sys.exit(f"{stem}: «{quien}» no tiene voz en voces/personajes.json (hay: {', '.join(mapa)}).")
    carpeta_wav = revision / "voz"
    carpeta_wav.mkdir(parents=True, exist_ok=True)
    print("HERMIT_PROGRESO: 10|Generando la línea", flush=True)
    wav = _wav_para(carpeta_wav, stem, voz, texto)
    _wav_de(texto, voz, wav)
    print("HERMIT_PROGRESO: 70|Armando la voz de la escena", flush=True)
    previo = _manifiesto(revision, stem)
    nuevas = []
    for j, linea in enumerate(lineas):
        if j == indice:
            nuevas.append({"quien": quien, "voz": voz, "texto": texto, "wav": wav.name, "dur": _duracion(wav)})
            continue
        viejo = previo[j] if j < len(previo) else None
        if viejo is None:
            # Un MP4 de antes de este archivo: lo que sonaba es el WAV de la línea tal como está, si existe.
            v = mapa.get(linea["quien"])
            propio = _wav_para(carpeta_wav, stem, v, linea["texto"].strip()) if v else None
            if propio and propio.exists():
                viejo = {"quien": linea["quien"], "voz": v, "texto": linea["texto"].strip(), "wav": propio.name,
                         "dur": _duracion(propio)}
        if viejo and viejo.get("wav") and (carpeta_wav / viejo["wav"]).exists():
            nuevas.append(viejo)
        else:
            dur = float(viejo.get("dur", 0)) if viejo else 0.0
            nuevas.append({"quien": linea["quien"], "voz": None, "texto": None, "wav": None, "dur": dur})
    _montar(clip, revision, _duracion(clip), nuevas)
    # Ya escritos el MP4 y su manifiesto: los WAV de esta escena que no suenan en él se van, con su huella.
    _limpiar(carpeta_wav, {stem: {carpeta_wav / l["wav"] for l in nuevas if l.get("wav")}})
    print("HERMIT_PROGRESO: 100|Listo", flush=True)


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "linea" and sys.argv[4].lstrip("-").isdigit():
        regenerar_linea(Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]))
    else:
        sys.exit("Uso: python voz_tts.py linea <proyecto> <escena> <indice>")
