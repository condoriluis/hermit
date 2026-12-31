"""cambiados.py — las fotos y los clips que el usuario puso desde el Editor en lugar de los del estilo.

    from cambiados import al_dia
    al_dia(PROYECTO)          # con src/edicion.json ya escrito y antes de dibujar

Están en `public/edicion.json` → `material`, por el hueco que declara el director (`declaracion.huecos`), y los dibuja la
plantilla (`src/material.ts`). Aquí, antes de cada render: si falta un archivo se para y se dice cuál (nunca sale el del
estilo en su lugar sin decirlo), se avisa de los que ya no van porque el agente cambió lo que había ahí, y `FUENTES.md`
queda con lo que de verdad sale en pantalla.
"""
import json
import re
import sys
from pathlib import Path

FOTO = re.compile(r"tuyo/medio-[0-9a-f]{16}\.(png|jpe?g|webp)")
CLIP = re.compile(r"tuyo/medio-[0-9a-f]{16}\.(mp4|mov|webm)")
# Lo que se añade a FUENTES.md. Se quita y se vuelve a poner cada vez: restaurar el del estilo la deja como estaba.
FUERA = " (ya no sale en el video: el usuario puso otro)"
TITULO = "## Lo que puso el usuario desde el Editor"


def _json(ruta: Path) -> dict:
    try:
        d = json.loads(ruta.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _de(id: str) -> str:
    return id.split("-")[0]


def vigentes(huecos: dict, material: dict) -> dict[str, tuple[str, dict]]:
    """`{hueco: (clave, cambio)}`: el cambio de cada hueco de ahora y con qué clave está guardado. Es la regla de la
    plantilla (`cambiosDe` de `src/material.ts`) y la del servidor; `server/material-render.test.ts` las compara."""
    fuera = {}
    for id, hueco in huecos.items():
        clave = id if id in material else None
        if clave is None and sum(_de(x) == _de(id) for x in huecos) == 1:
            suyos = [x for x, v in material.items() if _de(x) == _de(id) and isinstance(v, dict) and v.get("unico") is True]
            clave = suyos[0] if len(suyos) == 1 else None
        v = material.get(clave) if clave is not None else None
        if not isinstance(v, dict) or not isinstance(v.get("src"), str):
            continue
        tipo = v.get("tipo")
        if (tipo == "foto" and FOTO.fullmatch(v["src"])) or (tipo == "clip" and CLIP.fullmatch(v["src"]) and hueco.get("tipo") != "foto"):
            fuera[id] = (clave, v)
    return fuera


def _nombre(v: dict) -> str:
    return " ".join(re.sub(r"[|`]", " ", str(v.get("nombre") or v["src"])).split())


def _fuentes(proyecto: Path, huecos: dict, suyos: dict) -> None:
    ruta = proyecto / "FUENTES.md"
    antes = ruta.read_text(encoding="utf-8") if ruta.exists() else ""
    texto = antes.replace(FUERA, "")
    if TITULO in texto:
        texto = texto[:texto.index(TITULO)].rstrip("\n") + "\n"
    if suyos:
        lineas = [TITULO, "", "| Material | En lugar de | Licencia |", "|---|---|---|"]
        for id, (_, v) in suyos.items():
            fuente = str(huecos[id].get("fuente") or "")
            texto, hay = re.subn(rf"^(\| `{re.escape(fuente)}` \([a-z]+\))", lambda m: m[1] + FUERA, texto, count=1, flags=re.M)
            # Una imagen que ya estaba en el proyecto va por su ruta («Imagen del proyecto»), en una fila para todas las veces
            # que sale: solo se tacha si ya no sale ninguna (`sigue`: también está donde no se cambia).
            ref = str(huecos[id].get("ref") or "")
            if all(x in suyos and not h.get("sigue") for x, h in huecos.items() if h.get("ref") == ref):
                texto = re.sub(rf"^(\| `{re.escape(ref)}`) \|", lambda m: m[1] + FUERA + " |", texto, count=1, flags=re.M)
            lineas.append(f"| `public/{v['src']}` ({v['tipo']}): {_nombre(v)} | `{fuente if hay else ref or fuente}` | Del usuario |")
        texto = (texto.rstrip("\n") + "\n\n" if texto.strip() else "# Fuentes\n\n") + "\n".join(lineas) + "\n"
    if texto != antes and (texto.strip() or ruta.exists()):
        ruta.write_text(texto, encoding="utf-8")


def al_dia(proyecto: Path) -> dict[str, tuple[str, dict]]:
    """Para con un mensaje si falta un archivo; si no, dice qué va del usuario y pone `FUENTES.md` al día."""
    proyecto = Path(proyecto)
    huecos = _json(proyecto / "src" / "edicion.json").get("huecos")
    material = _json(proyecto / "public" / "edicion.json").get("material")
    huecos = {k: v for k, v in huecos.items() if isinstance(v, dict)} if isinstance(huecos, dict) else {}
    material = material if isinstance(material, dict) else {}
    if not huecos:
        return {}
    suyos = vigentes(huecos, material)
    faltan = [f"«{_nombre(v)}» (public/{v['src']})" for _, v in suyos.values() if not (proyecto / "public" / v["src"]).is_file()]
    if faltan:
        sys.exit("✗ Falta un archivo que el usuario puso en el video desde el Editor: " + ", ".join(faltan)
                 + ". Que elija otro ahí o restaure el del estilo.")
    for id, (_, v) in suyos.items():
        print(f"  va {'la foto' if v['tipo'] == 'foto' else 'el clip'} del usuario «{_nombre(v)}» en lugar de "
              f"{huecos[id].get('fuente')} (lo puso en el Editor)", flush=True)
    usadas = {clave for clave, _ in suyos.values()}
    for clave, v in material.items():
        if clave not in usadas and isinstance(v, dict) and v.get("src"):
            print(f"  ⚠ «{_nombre(v)}», que el usuario puso en el Editor, ya no va en el video: lo que reemplazaba cambió o no se "
                  "sabe cuál es. Sigue guardado; díselo para que lo ponga donde quiera.", flush=True)
    _fuentes(proyecto, huecos, suyos)
    return suyos
