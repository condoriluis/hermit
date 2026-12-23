"""
Auto-subtítulos palabra a palabra, como los de los videos cortos, para cualquier proyecto de vídeo (clips de escena o MP4 de post-edición).
Extrae el audio del montaje en `revision/auto-subs.wav`, lo transcribe con Whisper (`hermit.transcribir`)
y escribe JSON en stdout: `{"segmentos": [{"start", "end", "text"}], "idioma": "..."}`.
No guarda la transcripción: `revision/transcripcion.json` es la caché de otros estilos y la de unos clips
pegados uno tras otro la pisaría.
"""

import json
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))

from hermit import transcribir


def con_audio(clip: Path) -> bool:
    r = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "a",
            "-show_entries",
            "stream=index",
            "-of",
            "csv=p=0",
            str(clip),
        ],
        capture_output=True,
        text=True,
    )
    return bool(r.stdout.strip())


def main() -> None:
    if "--en" not in sys.argv[:-1]:
        sys.exit("Falta --en <carpeta>.")
    proyecto = Path(sys.argv[sys.argv.index("--en") + 1]).resolve()
    revision = proyecto / "revision"
    revision.mkdir(parents=True, exist_ok=True)
    wav = revision / "auto-subs.wav"

    # Fuentes en orden de salida (lista de MP4) o clips/esc-*.mp4 o out/*.mp4.
    fuentes: list[Path] = []
    if "--fuentes" in sys.argv[:-1]:
        raw = json.loads(Path(sys.argv[sys.argv.index("--fuentes") + 1]).read_text(encoding="utf-8"))
        for it in raw:
            p = Path(str(it["ruta"]))
            if not p.is_absolute():
                p = (proyecto / p).resolve()
            if p.exists():
                fuentes.append(p)
    elif (proyecto / "clips").exists():
        fuentes = sorted((proyecto / "clips").glob("esc-*.mp4"))

    if not fuentes:
        out_dir = proyecto / "out"
        if out_dir.exists():
            fuentes = sorted(p for p in out_dir.glob("*.mp4") if not p.name.startswith(("_", "borrador", "render-")))

    if not fuentes:
        sys.exit("No encontré vídeo o clips con audio para transcribir.")

    # Extrae y concatena el audio de todas las fuentes en mono 16 kHz para Whisper.
    entradas: list[str] = []
    filtros: list[str] = []
    for idx, f in enumerate(fuentes):
        entradas.extend(["-i", str(f)])
        if con_audio(f):
            filtros.append(f"[{idx}:a]aresample=16000,aformat=channel_layouts=mono[a{idx}]")
        else:
            r = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                capture_output=True,
                text=True,
            )
            dur = max(0.2, float((r.stdout or "1").strip() or 1))
            filtros.append(f"anullsrc=r=16000:cl=mono,atrim=duration={dur:.3f},asetpts=PTS-STARTPTS[a{idx}]")

    if len(fuentes) == 1:
        cad = ";".join(filtros) + ";[a0]anull[aout]"
    else:
        cad = (
            ";".join(filtros)
            + ";"
            + "".join(f"[a{i}]" for i in range(len(fuentes)))
            + f"concat=n={len(fuentes)}:v=0:a=1[aout]"
        )

    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-y",
            "-v",
            "error",
            *entradas,
            "-filter_complex",
            cad,
            "-map",
            "[aout]",
            "-c:a",
            "pcm_s16le",
            str(wav),
        ],
        check=True,
    )
    try:
        res = transcribir(wav)
    finally:
        wav.unlink(missing_ok=True)

    segs = [
        {"start": float(s["start"]), "end": float(s["end"]), "text": str(s["text"]).strip()}
        for s in (res.get("segmentos") or [])
        if str(s.get("text") or "").strip() and float(s.get("end", 0)) > float(s.get("start", 0))
    ]
    print(json.dumps({"ok": True, "idioma": res.get("idioma"), "segmentos": segs}, ensure_ascii=False))


if __name__ == "__main__":
    main()
