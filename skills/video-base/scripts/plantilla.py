"""plantilla.py — la plantilla de un proyecto hecho antes, al día al volver a hacerlo.

    from plantilla import al_dia
    al_dia(PROYECTO, SKILL, "Publicidad.tsx")
    comunes(PROYECTO)

Un proyecto lleva su copia de `plantilla/src/`. Una de antes no dibuja el material que el usuario cambia en el Editor
(`src/material.ts`), así que se cambia por la de ahora, que con la misma edición dibuja lo mismo. Lo suyo queda en `work/`:
alguien pudo tocarla a mano. Una que ya lo lee no se toca.

`comunes` pone en `src/` lo que comparten los estilos que no llevan su propia copia (`video-base/capas/`: la edición a mano,
el material cambiado y el dibujo de las capas). Va al crear el proyecto; lo que ya esté no se toca. `al_dia` también lo trae.
"""
import shutil
from pathlib import Path

CAPAS = Path(__file__).resolve().parents[1] / "capas"


def al_dia(proyecto: Path, skill: Path, principal: str) -> bool:
    """Si la cambió. `principal` es el archivo de la composición, dentro de `src/`."""
    src = Path(proyecto) / "src"
    suya = src / principal
    if not suya.exists() or ((src / "material.ts").exists() and "conMaterial(" in suya.read_text(encoding="utf-8")):
        return False
    poner(proyecto, skill)
    return True


def poner(proyecto: Path, skill: Path) -> None:
    """La plantilla de ahora en `src/`, con lo común si el estilo no lleva su copia, y el JSON que importa y el proyecto no
    tiene; el que ya está es del proyecto."""
    src, nueva = Path(proyecto) / "src", Path(skill) / "plantilla" / "src"
    antes, n = Path(proyecto) / "work" / "plantilla-antes", 1
    while antes.exists():
        n += 1
        antes = antes.with_name(f"plantilla-antes-{n}")
    antes.mkdir(parents=True)
    comun = [] if (nueva / "edicion.ts").exists() else CAPAS.glob("*.ts*")
    for f in sorted([*comun, *nueva.glob("*.ts*")]):
        if (src / f.name).exists():
            shutil.copy2(src / f.name, antes / f.name)
        shutil.copy2(f, src / f.name)
    for f in nueva.glob("*.json"):
        if not (src / f.name).exists():
            shutil.copy2(f, src / f.name)
    print(f"  la plantilla del proyecto era de antes: ya es la de ahora (la suya quedó en work/{antes.name}/)", flush=True)


def comunes(proyecto: Path, otra_vez: bool = False) -> None:
    """Los archivos de `video-base/capas/` en el `src/` del proyecto. Con `otra_vez`, aunque ya estén."""
    for f in sorted(CAPAS.glob("*.ts*")):
        if otra_vez or not (Path(proyecto) / "src" / f.name).exists():
            shutil.copy2(f, Path(proyecto) / "src" / f.name)
