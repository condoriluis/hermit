"""
Escribe src/palabras.ts desde src/datos/voz.json (lo que deja alinear.py/acelerar.py):
la lista [palabra, inicio, fin] en segundos de la que salen los subtítulos y los tiempos.

    python -B -X utf8 <skill>/scripts/escribir_palabras.py      (desde la raíz del proyecto)
"""

import json
import sys
from pathlib import Path

RAIZ = Path.cwd()
ENTRADA = RAIZ / "src" / "datos" / "voz.json"
SALIDA = RAIZ / "src" / "palabras.ts"


def main() -> None:
    if not ENTRADA.exists():
        sys.exit("falta src/datos/voz.json: primero alinear.py (y acelerar.py si acelera la voz)")
    datos = json.loads(ENTRADA.read_text(encoding="utf-8"))
    palabras = datos.get("palabras") or []
    if not palabras:
        sys.exit("src/datos/voz.json no trae palabras")

    filas = []
    for i in range(0, len(palabras), 6):
        trozo = palabras[i:i + 6]
        filas.append("  " + ", ".join(
            f'[{json.dumps(p["w"], ensure_ascii=False)}, {p["s"]:.2f}, {p["e"]:.2f}]' for p in trozo
        ) + ("," if i + 6 < len(palabras) else ""))

    cabecera = (
        "// Palabras de la voz (tiempos en segundos). Lo genera scripts/escribir_palabras.py desde\n"
        "// src/datos/voz.json: no editar a mano, se pisa en cada voz nueva.\n"
    )
    SALIDA.write_text(
        cabecera + "export const PALABRAS: [string, number, number][] = [\n" + "\n".join(filas) + "\n];\n",
        encoding="utf-8", newline="\n",
    )
    print(f"{len(palabras)} palabras -> {SALIDA}")


main()
