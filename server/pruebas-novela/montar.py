"""montar.py — monta las novelas que dejó `poner.py`: la música de cada parte, las tres juntas y el video largo de cada formato.

    python server/pruebas-novela/montar.py <carpeta>
"""
import subprocess
import sys
from pathlib import Path

SKILLS = Path(__file__).resolve().parents[2] / "skills"


def corre(guion: str, *args: str) -> None:
    r = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", str(SKILLS / guion), *args])
    if r.returncode:
        sys.exit(f"✗ {guion} salió con {r.returncode}")


def main() -> None:
    raiz = Path(sys.argv[1]).resolve() if len(sys.argv) == 2 else sys.exit(__doc__)
    for estilo, formato, titulo in (("devnovela", "vertical", "PRUEBA El servidor heredado"), ("novela-clips", "horizontal", "PRUEBA La panadería")):
        partes, largo = [str(raiz / estilo / f"parte-{n}") for n in (1, 2, 3)], raiz / estilo / "larga"
        for p in partes:
            corre("novela-clips/scripts/banda.py", "--en", p)
        if not (largo / "larga.json").exists():
            corre("novela-clips/scripts/larga.py", "nueva", str(largo), "--titulo", titulo, *partes)
        corre("novela-clips/scripts/larga.py", "armar", str(largo))
        corre("video-base/scripts/unir.py", "larga", "--en", str(largo), "--estilo", estilo, "--formato", formato)
        corre("novela-clips/scripts/larga.py", "capitulos", str(largo))


if __name__ == "__main__":
    main()
