"""
El video de «Por dentro», del proyecto a `out/dentro-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `objeto.json`: el objeto, pieza por pieza, y cómo se mueve (OBJETO.md).
- `hechos.json`: lo que se afirma, cada cosa con su fuente, y lo que se simplificó.
- `guion.md`: lo que se dice, en sus cuatro partes.
- `momentos.json`: qué se ve en cada palabra, el aspecto y el escenario.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo sin red, ni voz, ni render: que las piezas sean sólidos cerrados, que lo que se nombra se vea y
que cada rótulo tenga sitio. La primera vez hace las mallas (un minuto en un objeto con órganos); después solo las que cambian.
Lo demás sale solo: la transcripción, los tiempos, el sonido, el render por partes, la portada (dentro del video en vertical;
la miniatura en horizontal), `FUENTES.md`, `capitulos.txt` (en la larga) y la hoja de cuadros.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(SKILL / "components"))
sys.path.insert(0, str(SKILL / "scripts"))
import candado  # noqa: E402
import capitulos  # noqa: E402
import datos  # noqa: E402
import declaracion  # noqa: E402
import director  # noqa: E402
import letras  # noqa: E402
import mallas  # noqa: E402
import monetizar  # noqa: E402
import montaje  # noqa: E402
from comp import FPS  # noqa: E402
from espacio import comprobar_disco, enlazar_modulos  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from mezcla import ganancia, mezclar, volumen_de_musica  # noqa: E402
from momentos import (Reloj, con_imagenes, esperar_portada, hoja, opcion, palabras_de, parar, pedir_portada,  # noqa: E402
                      segmentos_de, tiempos_de_escenas, titulo_portada)
from nuevo import piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from pistas import a_public, duracion_wav  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
MUSICA = ("public/musica.mp3", "musica.mp3", "public/musica.wav", "musica.wav")
# Lo que el video sigue tras la última palabra, para ver el objeto acabar su gesto.
RESPIRO = 1.8
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"estudio": "a studio product photograph of the object cut open, soft key light, real materials, one plain backdrop, bold clean sans lettering",
         "lamina": "an ink and watercolour technical plate on cream paper, cross-hatched shadows, bold high-contrast serif lettering",
         "cristal": "the object at night with a clear glass shell and its glowing inner parts, black background, bold clean sans lettering in white"}


def en_tiempo(leido: dict) -> tuple[list[dict], list, float]:
    """Los tiempos de cada paso y los subtítulos como si la voz leyera parejo: lo que hace falta para revisar."""
    guion = palabras_de(" ".join(p["texto"] for p in leido["partes"]))
    lugares = montaje.donde_entra(leido["planos"], guion)
    subs = [(i / montaje.VOZ, (i + 1) / montaje.VOZ, w) for i, w in enumerate(guion)]
    return [{"t0": a / montaje.VOZ, "t1": b / montaje.VOZ} for a, b in zip(lugares, [*lugares[1:], len(guion)])], subs, len(guion) / montaje.VOZ


def comprobar(raiz: Path, formato: str | None, entero: bool = True) -> dict:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo. `entero`: también si lo que
    se nombra se ve y si los rótulos caben, que pide las mallas."""
    leido, malos = montaje.revisar(raiz, formato)
    juntos = [f"{archivo}: {x}" for archivo, xs in malos.items() for x in xs]
    if juntos:
        sys.exit("✗ El video de «Por dentro»:\n  " + "\n  ".join(juntos))
    if entero:
        cajas = preparar(raiz, leido)
        parar(director.componer(leido, cajas, *en_tiempo(leido), raiz / "public").fallos)
    return leido


def preparar(raiz: Path, leido: dict) -> dict:
    """Los módulos de la plantilla, las fuentes y las mallas del objeto."""
    piezas(raiz)
    if not (raiz / "node_modules" / "remotion").is_dir():
        enlazar_modulos(raiz, "por-dentro", SKILL / "plantilla")
    return mallas.mallar(raiz, leido)


def la_voz(raiz: Path) -> Path | None:
    """La voz del proyecto: la más nueva de fuentes/voz/."""
    return max((raiz / "fuentes" / "voz").glob("*.wav"), key=lambda p: p.stat().st_mtime, default=None)


def corregir(segmentos: list[dict], corrige: dict | None) -> list[dict]:
    """Lo que la transcripción oyó mal (un nombre, una ciudad), como se escribe: lo leen los subtítulos."""
    fuera = []
    for s in segmentos:
        texto = s.get("text", "")
        for oido, escrito in (corrige or {}).items():
            texto = re.sub(rf"(?<!\w){re.escape(oido)}(?!\w)", lambda _, e=escrito: e, texto, flags=re.I)
        fuera.append({**s, "text": texto})
    return fuera


def sonar(raiz: Path, voz: Path, golpes: list, total: float) -> dict:
    """La mezcla masterizada en `public/sonido.wav`, y las pistas por separado del monitor y de la línea de tiempo: los
    mismos efectos, en los mismos segundos y al mismo volumen."""
    cues = [(t, SFX / f"{nombre}.wav", g) for t, nombre, g in golpes if t < total]
    musica = next((raiz / p for p in MUSICA if (raiz / p).exists()), None)
    volumen, ganancias = (volumen_de_musica(voz, musica), ganancia(voz, total)) if musica else (0.0, None)
    cruda, lista = raiz / "revision" / "mezcla.wav", raiz / "public" / "sonido.wav"
    mezclar(voz, total, cruda, cues, musica, volumen, ganancias)
    # --pico -1.4: el AAC del final sube el pico unas décimas.
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(lista), "--pico", "-1.4"], check=True)
    cruda.unlink()
    fin = round(total * FPS)
    largo = lambda rel: max(1, round(duracion_wav(raiz / "public" / rel) * FPS))
    rel = a_public(voz, "voz", raiz)
    pistas: dict = {"voz": {"src": rel, "desde": 0, "hasta": min(fin, largo(rel)), "volumen": 1.0}}
    if musica:
        pistas["musica"] = {"src": a_public(musica, "musica", raiz), "desde": 0, "hasta": fin, "volumen": volumen, "ganancia": ganancias}
    pistas["sfx"] = []
    for t, archivo, g in cues:
        rel, desde = a_public(archivo, archivo.stem, raiz), max(0, round(t * FPS))
        if desde < fin:
            pistas["sfx"].append({"src": rel, "desde": desde, "hasta": min(fin, desde + largo(rel)), "volumen": g})
    return pistas


def anotar_fuentes(raiz: Path, leido: dict) -> None:
    """FUENTES.md: de dónde sale cada dato y qué se simplificó. Va también en la publicación."""
    h = leido["hechos"]
    lineas = ["# Fuentes", "", "## Datos", ""]
    for x in h["hechos"].values():
        lineas.append(f"- {x['dato']} — " + "; ".join(f"[{h['fuentes'][q]['nombre']}]({h['fuentes'][q]['url']})" for q in x["fuente"]))
    for c in dict.fromkeys(mo["escala"] for mo in leido["momentos"] if mo["tipo"] == "escala"):
        lineas.append(f"- {datos.COSAS[c]['es-419']}: {datos.COSAS[c]['mm']} mm — [{datos.COSAS[c]['fuente']}]({datos.COSAS[c]['url']})")
    lineas += ["", "## Lo que está simplificado", "", *(f"- {s['que']}" for s in h["simplificado"])]
    lineas += ["", "## El modelo", "", "- El objeto es un modelo 3D hecho para este video, sin material de otros. Sus sólidos se calculan con [Manifold](https://github.com/elalish/manifold) "
               "(Apache-2.0) y se dibujan con [three.js](https://threejs.org) (MIT)."]
    (raiz / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")


def portada(raiz: Path, video: Path, leido: dict, ia: Path | None) -> Path:
    """`portada.png` (y su portada.json): la que hizo la IA si llegó, la que dejó el usuario, o la del estilo con su objeto."""
    png, ficha = raiz / "portada.png", raiz / "portada.json"
    vertical = leido["formato"] == "vertical"
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == "por-dentro"
    except (OSError, ValueError):
        nuestra = False
    if ia:
        shutil.copy2(ia, png)
    elif not png.exists() or nuestra:
        tmp = raiz / "out" / "_portada.mp4"
        subprocess.run(["node", str(BASE / "render.cjs"), str(tmp), "--id=Portada", "--muted", "--pixel-format=yuv420p", "--color-space=bt709", "--crf=4"], cwd=raiz, check=True)
        ffmpeg("-i", str(tmp), "-frames:v", "1", "-update", "1", str(png))
        tmp.unlink(missing_ok=True)
    if ia or not png.exists() or nuestra or not ficha.exists():
        a = leido["aspecto"]
        declaracion.guardar_json(ficha, {"version": 1, "de": "por-dentro", "propuesto": titulo_portada(leido["doc"]["portada_titulo"]),
                                         "fuente": f"public/assets/dentro/fonts/{letras.ARCHIVO[letras.ASPECTOS[a]['titulo']]}",
                                         "color": {"estudio": "#fffaf2", "lamina": "#221c17", "cristal": "#f4fbff"}[a]})
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(png)], check=True)
    return png


def limpiar(raiz: Path) -> None:
    """El proyecto entregado se queda con lo suyo: el video, lo que lo hizo y lo que el Editor necesita."""
    for d in ("out/tmp", "out/partes", "work/mallas"):
        shutil.rmtree(raiz / d, ignore_errors=True)
    for f in [*(raiz / "out").glob("_*"), raiz / "revision" / "mezcla.wav", raiz / "work" / "objeto.json"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision", "portada"):
        for f in (raiz / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "portada"):
        try:
            (raiz / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def main() -> None:
    args = sys.argv[1:]
    en, formato, nombre, imagenes = (opcion(args, o) for o in ("--en", "--formato", "--nombre", "--imagenes"))
    if [a for a in args if a != "--revisa"]:
        sys.exit(__doc__)
    if formato is not None and formato not in montaje.FORMATOS:
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    raiz = Path(en).resolve() if en else Path.cwd()
    # La carpeta de las skills no es un proyecto: el video no lo vería nadie.
    if raiz == SKILL.parent or SKILL.parent in raiz.parents:
        sys.exit(f"✗ {raiz} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    revisa = "--revisa" in args
    leido = comprobar(raiz, formato, revisa)
    vertical = leido["formato"] == "vertical"
    if leido["doc"].get("monetizar"):
        voz = la_voz(raiz)
        if not voz:
            monetizar.antes(sum(len(palabras_de(p["texto"])) for p in leido["partes"]), None, portada=vertical)
        elif mal := monetizar.falla(monetizar.medir(voz) + RESPIRO + (monetizar.CUADRO if vertical else 0), "Con esta voz, el video"):
            sys.exit(f"✗ {mal}")
    if revisa:
        for aviso in leido["avisos"]:
            print(f"· Aviso: {aviso}")
        print("✓ objeto.json, hechos.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        hacer(raiz, leido, nombre or re.sub(r"^dentro-", "", raiz.name), con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, leido: dict, nombre: str, con: str) -> None:
    doc, version = leido["doc"], leido["version"]
    ancho, alto = montaje.FORMATOS[leido["formato"]]
    reloj = Reloj(raiz)
    for d in ("out", "revision", "public"):
        (raiz / d).mkdir(exist_ok=True)
    reloj.paso("voz…")
    voz = la_voz(raiz)
    if not voz:
        sys.exit("✗ Falta la voz en fuentes/voz/ (VOZ.md de video-base).")
    ia = pedir_portada(raiz, con, titulo_portada(doc["portada_titulo"]), f"Style: {MUNDO[leido['aspecto']]}",
                       f"The video opens this object and shows how it works inside: {leido['objeto']['nombre']}. No brand names and no person's face.", horizontal=ancho > alto, idioma=leido["idioma"])
    total = duracion(voz) + RESPIRO
    # La voz ya está hecha: si no dura lo suyo, se dice y no para.
    for x in capitulos.voz_mal(total, leido["dura"]):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, raiz / "revision" / "transcripcion.json", transcribir, reloj), doc.get("corrige"))
    escenas = tiempos_de_escenas([{k: p[k] for k in ("palabra", "vez") if k in p} for p in leido["planos"]], segmentos, total, de="momentos.json")
    malos = montaje.ritmo(leido["momentos"], leido["planos"], [e["t1"] - e["t0"] for e in escenas])
    # La voz ya está hecha: se dice, y solo para lo que no se alcanzaría a ver.
    graves = [m for m in malos if "no da tiempo" in m]
    print("".join(f"  aviso: {m}\n" for m in malos if m not in graves), end="", flush=True)
    if graves:
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(graves))

    reloj.paso("objeto…")
    cajas = preparar(raiz, leido)
    anotar_fuentes(raiz, leido)
    hecho = director.componer(leido, cajas, escenas, palabras_tiempo(segmentos, 0.0), total, raiz / "public")
    parar(hecho.fallos)

    reloj.paso("sonido…")
    edicion = hecho.edicion
    edicion["sonido"] = sonar(raiz, voz, hecho.golpes, total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)
    entra = {p["momento"]: e["t0"] for p, e in zip(leido["planos"], escenas) if p["paso"] == 0}
    for x in capitulos.escribir(raiz, [(entra[k], mo["capitulo"]) for k, mo in enumerate(leido["momentos"]) if mo["tipo"] == "capitulo"], edicion["titulo"], total):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, tmp, final = (raiz / "out" / f for f in (f"_dentro-{nombre}-video.mp4", f"_dentro-{nombre}.mp4", f"dentro-{nombre}.mp4"))
    dibujar(raiz, mudo, "Dentro")
    ffmpeg("-i", str(mudo), "-i", str(raiz / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
           "-ar", "48000", "-movflags", "+faststart", str(tmp))
    os.replace(tmp, final)

    reloj.paso("portada…")
    png = portada(raiz, final, leido, esperar_portada(raiz, ia, reloj.inicio, "la que se dibuja con su objeto"))

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}"], capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    laminas = [hoja(final, raiz / "revision" / "hoja.png", cada=max(1.5, total / 120)), png]
    limpiar(raiz)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    if doc.get("monetizar"):
        monetizar.al_final(final)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {raiz / 'capitulos.txt'}.", flush=True)
    print("  Las fuentes (FUENTES.md) van también en el texto de la publicación.", flush=True)
    reloj.listo(final, laminas)


if __name__ == "__main__":
    main()
