"""
Lo que se oye en cada fuente de un proyecto de vídeo, para los subtítulos automáticos del Editor (Spec 15.E).

    python subtitular.py --en <carpeta> [--fuentes <json: [{"id", "ruta"}]>]

Transcribe cada fuente por su lado, en sus propios segundos, con el Whisper de Hermit (`hermit.transcribir`), y lo
guarda en `revision/transcripcion-clips.json` (`guardar_transcripciones` de unir.py, la misma que deja el export) con la
huella del clip: una fuente que ya está ahí con su huella no se vuelve a transcribir. El servidor pone esas líneas en el
montaje del Editor. Sin `--fuentes`, los `clips/esc-*.mp4` o, sin ellos, los `out/*.mp4`. Escribe en stdout
`{"ok", "idioma", "segmentos"}`: lo que se oyó, fuente tras fuente, cada una en sus segundos. No toca
`revision/transcripcion.json`, que es la caché de otros estilos.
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
    # unir.py lee `--en` al importarse: aquí ya está en sys.argv.
    from unir import _huella, guardar_transcripciones, leer_transcripciones

    # Las fuentes, cada una con su id en la línea de tiempo.
    fuentes: list[tuple[str, Path]] = []
    if "--fuentes" in sys.argv[:-1]:
        raw = json.loads(Path(sys.argv[sys.argv.index("--fuentes") + 1]).read_text(encoding="utf-8"))
        for it in raw:
            p = Path(str(it["ruta"]))
            if not p.is_absolute():
                p = (proyecto / p).resolve()
            if p.exists():
                fuentes.append((str(it.get("id") or p.stem), p))
    elif (proyecto / "clips").exists():
        fuentes = [(p.stem, p) for p in sorted((proyecto / "clips").glob("esc-*.mp4"))]

    if not fuentes:
        out_dir = proyecto / "out"
        if out_dir.exists():
            fuentes = [
                (p.stem, p)
                for p in sorted(out_dir.glob("*.mp4"))
                if not p.name.startswith(("_", "borrador", "render-"))
            ]

    if not fuentes:
        sys.exit("No encontré vídeo o clips con audio para transcribir.")

    antes = leer_transcripciones(revision)
    nuevas: dict = {}
    idioma = None
    todo: list[dict] = []
    for fid, f in fuentes:
        huella = _huella(f)
        guardado = antes.get(fid)
        if (
            isinstance(guardado, dict)
            and guardado.get("huella") == huella
            and isinstance(guardado.get("segmentos"), list)
        ):
            segs = guardado["segmentos"]
        else:
            res = transcribir(f) if con_audio(f) else {}
            idioma = idioma or res.get("idioma")
            segs = [
                {"start": float(s["start"]), "end": float(s["end"]), "text": str(s["text"]).strip()}
                for s in (res.get("segmentos") or [])
                if str(s.get("text") or "").strip() and float(s.get("end", 0)) > float(s.get("start", 0))
            ]
            nuevas[fid] = {"huella": huella, "segmentos": segs}
        todo.extend(segs)
    guardar_transcripciones(revision, nuevas)
    print(json.dumps({"ok": True, "idioma": idioma, "segmentos": todo}, ensure_ascii=False))


if __name__ == "__main__":
    main()
