"""
Las cajas de las piezas de un objeto de prueba, para los tests (que no tienen Manifold):

    python -B -X utf8 server/pruebas-por-dentro/cajas.py <candado|corazon>

Las saca de las mallas que dejó `cuadros.py` en su carpeta temporal. Va cada vez que cambie `objeto.json`.
"""
import json
import sys
import tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI.parents[1] / "skills" / "video-base" / "scripts"))
from disco import guardar_json  # noqa: E402

cual = sys.argv[1]
casa = next((x.parents[1] for x in Path(tempfile.gettempdir()).glob(f"cuadros-dentro-{cual}-*/public/mallas.json")), None)
if not casa:
    sys.exit(f"✗ Primero, cuadros.py {cual} …")
r = lambda v: [round(x, 3) for x in v]
mallas = json.loads((casa / "public" / "mallas.json").read_text(encoding="utf-8"))
guardar_json(AQUI / cual / "cajas.json", {k: {"min": r(v["min"]), "max": r(v["max"]), "cerco": [r(p) for p in v["cerco"][::3]],
                                                    "cortes": {c: {"atras": {"cerco": [r(p) for p in x["atras"]["cerco"][::3]]}} if x.get("atras") else {} for c, x in (v.get("cortes") or {}).items()}} for k, v in mallas.items()}, indent=None)
print(f"listo: {len(mallas)} piezas")
