"""
Uno de los anuncios inventados de esta carpeta, puesto en un proyecto recién creado:

    python -B -X utf8 server/pruebas-publicidad/poner.py <nevalta|surquito|rebaja|opinion|estreno> <proyecto> [--solo-texto]

Los productos y el logo se dibujan aquí (`productos.py`) y se guardan en la carpeta temporal para la próxima vez; la voz es un
tono con un corte por palabra. Nada se descarga ni se pide a un servicio. Con `--solo-texto`, las imágenes van en miniatura y no
hay tono: es lo que usan los tests.
"""
import json
import shutil
import sys
import tempfile
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.append(str(AQUI))
try:
    import productos  # noqa: E402
except ModuleNotFoundError as e:  # sin NumPy ni Pillow no hay fotos, pero lo escrito se comprueba igual
    if e.name not in ("numpy", "PIL"):
        raise
    productos = None

CUALES = ("nevalta", "surquito", "rebaja", "opinion", "estreno")


def _la_voz():
    """`voz` de los proyectos de prueba de «Historia real»: el tono y la transcripción del guion."""
    suyo = spec_from_file_location("poner_historia", AQUI.parent / "pruebas-historia-real" / "poner.py")
    m = module_from_spec(suyo)
    suyo.loader.exec_module(m)
    return m.voz


def _dibujo(rel: str, chica: bool):
    if rel.startswith("marca/"):
        return (productos.logo_surquito if "surquito" in rel else productos.logo)(300 if chica else 1500)
    cual, color = Path(rel).stem.split("-")
    return productos.PIEZAS[cual](color, 90 if chica else {"caja": 1500, "app": 1080}.get(cual, 1700))


def poner(cual: str, proyecto: Path, solo_texto: bool = False) -> None:
    suya = AQUI / cual
    for d in ("fuentes/voz", "revision", "material", "marca"):
        (proyecto / d).mkdir(parents=True, exist_ok=True)
    for f in ("guion.md", "publicidad.json", "marca.json"):
        shutil.copy2(suya / f, proyecto / f)
    shutil.copy2(suya / "investigacion.md", proyecto / "fuentes" / "investigacion.md")
    datos, marca = (json.loads((suya / f).read_text(encoding="utf-8")) for f in ("publicidad.json", "marca.json"))
    if productos is None:
        for rel in _imagenes([datos, marca]):
            (proyecto / rel).write_bytes(b"")
        return _la_voz()(proyecto, (suya / "guion.md").read_text(encoding="utf-8"), False)
    guardadas = Path(tempfile.gettempdir()) / f"pruebas-publicidad-{'chicas' if solo_texto else 'grandes'}-{(AQUI / 'productos.py').stat().st_mtime_ns}"
    guardadas.mkdir(exist_ok=True)
    for rel in dict.fromkeys(r for r in _imagenes([datos, marca])):
        hecha = guardadas / Path(rel).name
        if not hecha.exists():
            tmp = hecha.with_name(f"_{hecha.name}")
            _dibujo(rel, solo_texto).save(tmp)
            tmp.replace(hecha)
        shutil.copy2(hecha, proyecto / rel)
    _la_voz()(proyecto, (suya / "guion.md").read_text(encoding="utf-8"), not solo_texto)


def _imagenes(x):
    """Las rutas de imagen que nombra un proyecto."""
    if isinstance(x, str):
        yield from [x] if x.endswith(".png") else []
    elif isinstance(x, (list, dict)):
        for y in x.values() if isinstance(x, dict) else x:
            yield from _imagenes(y)


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if x != "--solo-texto"]
    if len(a) != 2 or a[0] not in CUALES:
        sys.exit(__doc__)
    poner(a[0], Path(a[1]).resolve(), "--solo-texto" in sys.argv)
    print(f"listo: {a[1]}")
