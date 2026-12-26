"""
Una de las historias inventadas de esta carpeta, puesta en un proyecto recién creado:

    python -B -X utf8 server/pruebas-explicativo/poner.py <corta|larga|antes> <proyecto> [--skill <carpeta>] [--solo-texto]

Las «fotos» se dibujan aquí con Pillow, los modelos 3D son los de `modelos/`, la voz es un tono con un corte por palabra y
sus tiempos salen del propio guion, repartido a 3,1 palabras por segundo: nada se descarga ni se pide a un servicio. Deja
la voz ya medida (`src/datos/voz.json`), así que después basta `hacer.py`, sin `--studio` ni `--audio`. Con `--solo-texto`,
ni dibujos ni tono. `--skill` es la carpeta de la skill con que se hacen los subtítulos (la de este repo si falta).
"""

import hashlib
import json
import math
import random
import re
import shutil
import subprocess
import sys
import wave
from array import array
from pathlib import Path

AQUI = Path(__file__).resolve().parent
VOZ = 3.1
RITMO = 48000
FPS = 30
MARCA = {"nombre": "Canal de Prueba", "habla": "español neutro", "personaje": "perro",
         "cierre": {"red": "youtube", "nombre": "Canal de Prueba", "frase": "Suscríbete al Canal de Prueba."}}


def frases(ruta: Path) -> list[list[dict]]:
    """subtitulos.txt como lo lee alinear.py, sin numpy ni transcriptor."""
    fuera = []
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        if not linea.strip() or linea.startswith("#"):
            continue
        fichas = []
        for tok in linea.split():
            caja = tok.startswith("[") and tok.rstrip(".,;:!?»").endswith("]")
            clave = caja or (tok.startswith("*") and tok.rstrip(".,;:!?»").endswith("*"))
            visto = re.sub(r"[\[\]*]", "", tok)
            dicho = visto
            if "=" in visto:
                visto, dicho = visto.split("=", 1)
            fichas.append({"t": visto.replace("_", " "), "dicho": dicho.replace("_", " ").split(), "clave": clave, "caja": caja, "icono": None})
        fuera.append(fichas)
    return fuera


def voz(proyecto: Path, con_tono: bool) -> None:
    """La voz: cada palabra de los subtítulos en su segundo, y un tono que se abre y se cierra en cada una."""
    palabras, salen, t = [], [], 0.15
    for fr in frases(proyecto / "subtitulos.txt"):
        fila = []
        for x in fr:
            fila.append({"t": x["t"], "i": len(palabras), "clave": x["clave"], "caja": x["caja"], "icono": x["icono"]})
            for w in x["dicho"]:
                palabras.append({"w": w, "s": round(t, 3), "e": round(t + 0.9 / VOZ, 3)})
                t += 1 / VOZ
                if re.search(r"[.?!]»?$", w):
                    t += 0.18
        salen.append({"palabras": fila})
    dura = round(t + 0.25, 3)
    boca = [0.0] * math.ceil(dura * FPS)
    for p in palabras:
        for f in range(int(p["s"] * FPS), min(len(boca), int(p["e"] * FPS))):
            boca[f] = round(math.sin(math.pi * (f / FPS - p["s"]) / (p["e"] - p["s"])) if f / FPS > p["s"] else 0, 3)
    datos = {"duracion": dura, "palabras": palabras, "frases": salen, "boca": boca}
    (proyecto / "src" / "datos" / "voz.json").write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")
    hecha = proyecto / "fuentes" / "voz" / "guion.sha1"
    hecha.parent.mkdir(parents=True, exist_ok=True)
    hecha.write_text(hashlib.sha1((proyecto / "guion.md").read_bytes()).hexdigest() + "\n")
    if con_tono:
        tono(proyecto / "public" / "voz.wav", palabras, dura)


def tono(archivo: Path, palabras: list[dict], dura: float) -> None:
    muestras = array("h", bytes(2 * round(dura * RITMO)))
    largo = round(0.27 * RITMO)
    abre = [math.sin(math.pi * i / largo) for i in range(largo)]
    for k, p in enumerate(palabras):
        nota, i0 = 2 * math.pi * (150 + 35 * math.sin(k * 0.9)) / RITMO, round(p["s"] * RITMO)
        for i in range(min(largo, len(muestras) - i0)):
            muestras[i0 + i] = round(20000 * abre[i] * (math.sin(nota * i) + 0.3 * math.sin(3 * nota * i)) / 1.3)
    if sys.byteorder == "big":
        muestras.byteswap()
    with wave.open(str(archivo), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RITMO)
        w.writeframes(muestras.tobytes())


def dibujos(proyecto: Path) -> None:
    """Las «fotos»: dibujos de línea sobre papel, uno distinto por nombre pedido en momentos.json."""
    from PIL import Image, ImageDraw

    momentos = json.loads((proyecto / "momentos.json").read_text(encoding="utf-8"))["momentos"]
    for src in sorted({m["tarjeta"]["src"] for m in momentos if (m.get("tarjeta") or {}).get("tipo") == "imagen"}):
        azar = random.Random(src)
        im = Image.new("RGB", (1200, 1000), (236, 224, 200))
        d = ImageDraw.Draw(im)
        tinta, rojo = (52, 60, 84), (184, 58, 44)
        for y in range(90, 1000, 58):
            d.line([(60, y), (1140, y)], fill=(208, 194, 168), width=3)
        if "plano" in src:
            d.ellipse([360, 180, 840, 660], outline=tinta, width=12)
            for k in range(24):
                a = k * math.pi / 12
                d.line([(600 + 240 * math.cos(a), 420 + 240 * math.sin(a)), (600 + 280 * math.cos(a), 420 + 280 * math.sin(a))], fill=tinta, width=16)
            for y in range(660, 960, 34):
                d.ellipse([585, y, 615, y + 28], outline=rojo, width=7)
        else:
            for fila in range(11):
                x, y = 120, 112 + fila * 78
                while x < 1040:
                    ancho = azar.randint(24, 120)
                    d.line([(x + q, y + 10 * math.sin(q / 7 + fila)) for q in range(0, ancho, 6)], fill=tinta, width=6)
                    x += ancho + 34
            d.ellipse([700, 560, 1040, 680], outline=rojo, width=10)
        archivo = proyecto / "public" / src
        archivo.parent.mkdir(parents=True, exist_ok=True)
        im.save(archivo, quality=92)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = sys.argv[1:]
    solo_texto = "--solo-texto" in args
    skill = AQUI.parent.parent / "skills" / "video-explicativo"
    if "--skill" in args:
        i = args.index("--skill")
        skill = Path(args[i + 1]).resolve()
        del args[i:i + 2]
    args = [a for a in args if a != "--solo-texto"]
    if len(args) != 2 or args[0] not in ("corta", "larga", "antes") or not (Path(args[1]) / "remotion.config.ts").exists():
        sys.exit(__doc__)
    de, proyecto = AQUI / args[0], Path(args[1]).resolve()
    for archivo in ("guion.md", "momentos.json"):
        shutil.copy(de / archivo, proyecto / archivo)
    (proyecto / "fuentes").mkdir(exist_ok=True)
    if (de / "investigacion.md").exists():
        shutil.copy(de / "investigacion.md", proyecto / "fuentes" / "investigacion.md")
    datos = json.loads((proyecto / "momentos.json").read_text(encoding="utf-8"))
    (proyecto / "src" / "modelos").mkdir(parents=True, exist_ok=True)
    for modelo in sorted({c["modelo"] for c in datos["cosas"].values() if c.get("modelo")}):
        shutil.copy(AQUI / "modelos" / f"{modelo}.tsx.txt", proyecto / "src" / "modelos" / f"{modelo}.tsx")
    # La marca de la card, si no hay una: el cierre se prueba con ella.
    if not (proyecto.parent / "marca.json").exists():
        (proyecto.parent / "marca.json").write_text(json.dumps(MARCA, ensure_ascii=False, indent=2), encoding="utf-8")
    py = [sys.executable, "-B", "-X", "utf8"]
    subprocess.run(py + [str(skill / "scripts" / "marca.py"), "aplicar", str(proyecto)], cwd=proyecto, check=True, stdout=subprocess.DEVNULL)
    if not solo_texto:
        dibujos(proyecto)
    pedido = "import json, sys; sys.path.insert(0, sys.argv[1]); import hacer; hacer.subtitulos(json.load(open('momentos.json', encoding='utf-8')))"
    subprocess.run(py + ["-c", pedido, str(skill / "scripts")], cwd=proyecto, check=True)
    voz(proyecto, not solo_texto)
    print(f"✓ {args[0]} puesta en {proyecto}")


if __name__ == "__main__":
    main()
