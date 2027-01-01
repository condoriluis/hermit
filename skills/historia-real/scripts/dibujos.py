"""
Los dibujos de una historia en cómic (COMIC.md): la lista de los que pide `momentos.json`, con su pedido entero.

    python -I -B -X utf8 <skill>/scripts/dibujos.py --en <carpeta>

Deja `fuentes/dibujos/pedidos.json`, en el orden en que se piden (primero el que sirve de referencia a cada personaje):
`{"nombre", "formato", "referencias", "pedido", "listo"}`. Cada dibujo se guarda en `fuentes/dibujos/<nombre>.png` (o .jpg, .webp);
uno que ya está no se vuelve a pedir. Uno del usuario se copia ahí con ese mismo nombre.
"""
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(SKILL.parent / "video-base" / "scripts"))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
import revisar  # noqa: E402
from comic_dibujos import CARPETA, Dibujos  # noqa: E402
from disco import guardar_json  # noqa: E402


def pedidos(d: Dibujos) -> list[dict]:
    return [{"nombre": n, "formato": d.formato_de(n), "referencias": d.referencias(n), "pedido": d.prompt(n), "listo": bool(d.archivo(n))} for n in d.orden()]


def main() -> None:
    args = sys.argv[1:]
    if len(args) != 2 or args[0] != "--en":
        sys.exit(__doc__)
    proyecto = Path(args[1]).resolve()
    leido, errores = revisar.revisar(proyecto)
    if errores:
        sys.exit("✗ Primero la historia, que los dibujos salen de ella:\n  " + "\n  ".join(errores))
    if leido["datos"].get("aspecto") != "comic":
        sys.exit('✗ Esta historia no lleva `"aspecto": "comic"`: no se dibuja.')
    lista = pedidos(Dibujos(proyecto, leido["formato"]))
    (proyecto / CARPETA).mkdir(parents=True, exist_ok=True)
    guardar_json(proyecto / CARPETA / "pedidos.json", lista)
    faltan = [p for p in lista if not p["listo"]]
    for p in faltan:
        print(f"  {p['nombre']} ({p['formato']}" + (f", con {', '.join(p['referencias'])} de referencia" if p["referencias"] else "") + ")")
    print(f"✓ {len(lista) - len(faltan)} de {len(lista)} dibujos listos; los pedidos, en {proyecto / CARPETA / 'pedidos.json'}")


if __name__ == "__main__":
    main()
