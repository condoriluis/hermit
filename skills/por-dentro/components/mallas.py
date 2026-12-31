"""mallas.py — los sólidos del objeto, hechos una vez: `public/objeto.json`, `public/mallas.json` y `public/mallas.bin`.

    cajas = mallar(raiz, leido)

Los hace `scripts/mallar.mjs`, con caché por pieza. Si el video compara el tamaño (`escala`), la cosa conocida entra aquí como
una pieza más (`escala`), a su medida de verdad y apoyada en el mismo piso.
"""
import json
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SKILL = AQUI.parent
sys.path.append(str(SKILL.parent / "video-base" / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(AQUI))
import datos as D  # noqa: E402
from disco import guardar_json  # noqa: E402

NODE = ("node", "--experimental-strip-types", "--no-warnings")


def con_escala(objeto: dict, momentos: list[dict]) -> dict:
    cual = next((mo["escala"] for mo in momentos if mo["tipo"] == "escala"), None)
    return {**objeto, "piezas": {**objeto["piezas"], **D.escala_de(objeto, cual)}} if cual else objeto


def al_lado(objeto: dict, cajas: dict) -> dict:
    """La cosa conocida, a la derecha del objeto y en su mismo piso, un poco adelantada."""
    if "escala" not in objeto["piezas"]:
        return objeto
    suma = lambda id_, lado, e: cajas[id_][lado][e] + (objeto["piezas"][id_].get("en") or [0, 0, 0])[e]
    fijas = [i for i, p in objeto["piezas"].items() if not i.startswith("escala") and i in cajas and not p.get("padre")]
    derecha, piso = max(suma(i, "max", 0) for i in fijas), min(suma(i, "min", 1) for i in fijas)
    c = cajas["escala"]
    en = [round(derecha + (c["max"][0] - c["min"][0]) * 0.62, 4), round(piso - c["min"][1], 4), round(max(suma(i, "max", 2) for i in fijas) * 0.4, 4)]
    return {**objeto, "piezas": {**objeto["piezas"], "escala": {**objeto["piezas"]["escala"], "en": en}}}


def mallar(raiz: Path, leido: dict) -> dict:
    """Las cajas de cada pieza; `leido["objeto"]` queda con la cosa conocida puesta en su sitio."""
    (raiz / "work").mkdir(exist_ok=True)
    pedido = raiz / "work" / "objeto.json"
    guardar_json(pedido, con_escala(leido["objeto"], leido["momentos"]), indent=None)
    if subprocess.run([*NODE, str(SKILL / "scripts" / "mallar.mjs"), str(raiz), str(pedido)]).returncode:
        sys.exit("✗ objeto.json: arregla las piezas de arriba (OBJETO.md).")
    cajas = json.loads((raiz / "public" / "mallas.json").read_text(encoding="utf-8"))
    leido["objeto"] = al_lado(con_escala(leido["objeto"], leido["momentos"]), cajas)
    todas = json.loads((raiz / "public" / "objeto.json").read_text(encoding="utf-8"))
    if "escala" in todas["piezas"]:
        todas["piezas"]["escala"] = leido["objeto"]["piezas"]["escala"]
        guardar_json(raiz / "public" / "objeto.json", todas, indent=None)
    return cajas
