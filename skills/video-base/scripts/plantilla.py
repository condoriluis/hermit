"""plantilla.py — la plantilla de un proyecto hecho antes, al día al volver a hacerlo.

    from plantilla import al_dia
    al_dia(PROYECTO, SKILL, "Publicidad.tsx")
    comunes(PROYECTO)
    mundo(PROYECTO)
    renombrar(PROYECTO)

Un proyecto lleva su copia de `plantilla/src/`. Una de antes no dibuja el material que el usuario cambia en el Editor
(`src/material.ts`), así que se cambia por la de ahora, que con la misma edición dibuja lo mismo. Lo suyo queda en `work/`:
alguien pudo tocarla a mano. Una que ya lo lee no se toca.

`comunes` pone en `src/` lo que comparten los estilos que no llevan su propia copia (`video-base/capas/`: la edición a mano,
el material cambiado y el dibujo de las capas). Va al crear el proyecto; lo que ya esté no se toca. `al_dia` también lo trae.

`mundo` pone el motor de los mundos en 3D (la cámara de cine, la luz, los personajes, los autos, las casas) en el `src/mundo/`
de un estilo que lo usa sin ser suyo. Hay uno solo en el repo y se afina ahí: el de «Datos animados», donde lo prueban sus
tests (`MUNDO`).

`renombrar` arregla los proyectos con dos archivos que solo se distinguían en las mayúsculas (`RENOMBRADOS`, issue 784):
la previa del Editor no se armaba y, en Windows y en Mac, el render tampoco. El archivo pasa a su nombre de ahora tal como
está, con lo que alguien le cambió, y se corrige quien lo importa. Va antes de leer o dibujar el proyecto.
"""
import os
import re
import shutil
from pathlib import Path

CAPAS = Path(__file__).resolve().parents[1] / "capas"
# El motor en 3D que comparten los estilos: quien lo cambie mira también los videos de los demás.
MUNDO = Path(__file__).resolve().parents[2] / "datos-animados" / "plantilla" / "src" / "mundo"
# El archivo de antes, el que se confundía con él y su nombre de ahora: «Datos animados» y «Stickman».
RENOMBRADOS = [("Graficas.tsx", "graficas.ts", "Trazos.tsx"), ("Animales.tsx", "animales.ts", "Laminas.tsx")]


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
    renombrar(proyecto)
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


def mundo(proyecto: Path, otra_vez: bool = False) -> None:
    """El motor en 3D en el `src/mundo/` del proyecto. Con `otra_vez`, aunque ya esté."""
    casa = Path(proyecto) / "src" / "mundo"
    casa.mkdir(parents=True, exist_ok=True)
    for f in sorted(MUNDO.glob("*.ts*")):
        if otra_vez or not (casa / f.name).exists():
            shutil.copy2(f, casa / f.name)


def renombrar(proyecto: Path) -> None:
    """Cada archivo de `RENOMBRADOS` que el proyecto aún tenga, con su nombre de ahora. Si se corta a medias, sigue donde
    quedó: el de antes se borra al final."""
    src = Path(proyecto) / "src"
    for antes, gemelo, ahora in RENOMBRADOS:
        # Los nombres tal como están escritos: en Windows y en Mac, `exists()` no mira las mayúsculas.
        nombres = {f.name for f in src.iterdir()} if src.is_dir() else set()
        if antes not in nombres or gemelo not in nombres:
            continue
        suyo = (src / antes).read_bytes()
        if (src / ahora).exists() and (src / ahora).read_bytes() != suyo:
            print(f"  aviso: src/{antes} se confunde con src/{gemelo} y ya hay otro src/{ahora}: cámbiale el nombre a mano", flush=True)
            continue
        _escribir(src / ahora, suyo)
        for f in [*src.rglob("*.ts"), *src.rglob("*.tsx")]:
            sube = "../" * (len(f.relative_to(src).parts) - 1) or "./"
            importa = re.compile(rb"""(["']%s)%s(?=(?:\.tsx)?["'])""" % (re.escape(sube).encode(), Path(antes).stem.encode()))
            codigo = f.read_bytes()
            nuevo = importa.sub(rb"\g<1>" + Path(ahora).stem.encode(), codigo)
            if nuevo != codigo:
                _escribir(f, nuevo)
        (src / antes).unlink()
        print(f"  src/{antes} se confundía con src/{gemelo}: ahora es src/{ahora}, con lo mismo dentro", flush=True)


def _escribir(archivo: Path, codigo: bytes) -> None:
    """Entero o nada, como `guardar_json` de disco.py: un corte a medias no deja el código del proyecto roto."""
    tmp = archivo.with_name(archivo.name + ".tmp")
    tmp.write_bytes(codigo)
    os.replace(tmp, archivo)
