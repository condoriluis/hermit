"""
El video de mapas animados, del proyecto a `out/mapas-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `mapa.json`: los lugares, los territorios, las rutas, los flujos, los frentes y los hechos, cada uno con su fuente.
- `guion.md`: lo que se dice, en sus cuatro partes.
- `momentos.json`: qué se ve en cada palabra y el aspecto del mapa.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo en unos segundos, sin red, ni voz, ni render: hasta que cada nombre quepa en su sitio. Lo demás
sale solo: la transcripción, los tiempos, las fotos, el sonido, el mapa, el render por partes, la portada (dentro del video
en vertical; la miniatura en horizontal), `FUENTES.md`, `capitulos.txt` (en la larga) y la hoja de cuadros.
"""

import hashlib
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
import cambiados  # noqa: E402
import candado  # noqa: E402
import capitulos  # noqa: E402
import declaracion  # noqa: E402
import director  # noqa: E402
import letras  # noqa: E402
import monetizar  # noqa: E402
import montaje  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, es_local, traer_items  # noqa: E402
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
# Lo que el video sigue tras la última palabra, para ver el mapa final.
RESPIRO = 1.8
FRONTERAS = ("Las fronteras de otro tiempo son de [Cliopatria](https://github.com/Seshat-Global-History-Databank/cliopatria), Seshat Global History "
             "Databank, con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Están simplificadas para dibujarlas, y son aproximadas.")
HOY = "Las costas, los países de hoy y las zonas en disputa son de [Natural Earth](https://www.naturalearthdata.com), de dominio público."
RELIEVE = "El relieve es el sombreado de [shadedrelief.com](https://www.shadedrelief.com), del paquete basemap-data, con licencia MIT (© 2011 Jeffrey Whitaker)."
# Cómo se ve cada aspecto, para la portada con IA.
MUNDO = {"atlas": "an engraved antique atlas plate on cream paper, pale sage sea with engraved water lines, one territory in oxide red, bold high-contrast serif lettering",
         "noche": "a dark midnight-blue world map made of tiny dots of light, one territory glowing amber, bold clean sans lettering in white",
         "cartel": "a flat cut-paper map with hard shadows, teal sea, cream land, one vermilion country, huge condensed uppercase lettering"}


def guion_en_tiempo(leido: dict) -> tuple[list[dict], list, float]:
    """Los tiempos de cada momento y los subtítulos como si la voz leyera parejo: lo que hace falta para revisar el mapa."""
    dicho = " ".join(p["texto"] for p in leido["partes"])
    guion = palabras_de(dicho)
    lugares = montaje.donde_entra(leido["momentos"], guion)
    total = len(guion) / montaje.VOZ
    subs = [(i / montaje.VOZ, (i + 1) / montaje.VOZ, w) for i, w in enumerate(guion)]
    return [{"t0": a / montaje.VOZ, "t1": b / montaje.VOZ} for a, b in zip(lugares, [*lugares[1:], len(guion)])], subs, total


def comprobar(raiz: Path, formato: str | None, mapa: bool = True) -> dict:
    """Todo lo que se puede saber sin voz: para con cada cosa que falla, agrupada por su archivo. Con `mapa`, también si los
    nombres caben, que pide armar el video entero."""
    leido, malos = montaje.revisar(raiz, formato)
    juntos = [f"{archivo}: {x}" for archivo, xs in malos.items() for x in xs]
    if juntos:
        sys.exit("✗ El video de mapas:\n  " + "\n  ".join(juntos))
    if mapa:
        escenas, subs, total = guion_en_tiempo(leido)
        fallos = director.componer(leido, escenas, subs, total).fallos
        leido["avisos"] += [f.removeprefix("aviso: ") for f in fallos if f.startswith("aviso: ")]
        parar([f for f in fallos if not f.startswith("aviso: ")])
    return leido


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


def anotar_fuentes(raiz: Path, leido: dict, registro: dict) -> None:
    """FUENTES.md: de dónde sale cada dato, cada frontera y cada imagen, con su licencia. Va también en la publicación."""
    mapa = leido["mapa"]
    limpio = lambda s: str(s).replace("|", "/")
    lineas = ["# Fuentes", "", "## Datos", ""]
    for f in mapa["fuentes"].values():
        lineas.append(f"- {f['nombre']}" + (f", {f['fecha']}" if f["fecha"] else "") + "".join(f": {x}" for x in (f["referencia"], f["url"]) if x))
    clio = any(e["clio"] for mo in leido["momentos"] for c in mo["g"].get("cuales", []) for e in c["etapas"])
    clio = clio or any(x["clio"] for mo in leido["momentos"] for x in [*(c["forma"] for c in mo["g"]["con"] if "forma" in c), *(mo["g"][k] for k in ("este", "sobre") if k in mo["g"])])
    lineas += ["", "## El mapa", "", *([f"- {FRONTERAS}"] if clio else []), f"- {HOY}", f"- {RELIEVE}"]
    # Como las leen `cambiados.py` y los demás estilos: lo de los bancos por su número, lo del proyecto por su ruta.
    if registro:
        lineas += ["", "## Imágenes", "", "| Material | Fuente | Licencia | Revisar derechos |", "|---|---|---|---|"]
        lineas += [f"| `{k}` ({v['tipo']}) | {limpio(v.get('pagina') or v['ref'])} | {limpio(v.get('licencia') or 'sin anotar')} | {limpio(v.get('revisar') or '—')} |" for k, v in registro.items()]
    propias = dict.fromkeys(r for mo in leido["momentos"] if (r := str(mo.get("foto") or "").replace("\\", "/")) in mapa["imagenes"])
    if propias:
        lineas += ["", "| Imagen del proyecto | De quién es |", "|---|---|", *(f"| `{r}` | {limpio(mapa['imagenes'][r])} |" for r in propias)]
    (raiz / "FUENTES.md").write_text("\n".join(lineas) + "\n", encoding="utf-8", newline="\n")


def servir(raiz: Path, archivo: Path) -> str:
    """Una foto en `public/material/`, que es lo único que Remotion sirve; su original sigue en `fuentes/`."""
    casa = raiz / "public" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    copia = casa / f"{hashlib.sha1(archivo.read_bytes()).hexdigest()[:12]}{archivo.suffix.lower()}"
    if not copia.exists():
        shutil.copyfile(archivo, copia)
    return f"material/{copia.name}"


def las_fotos(raiz: Path, momentos: list[dict]) -> tuple[dict[int, str], dict, dict]:
    """Las fotos de los momentos, ya en `public/material/`: `{momento: src}`, lo que se bajó con su licencia y los huecos que
    el Editor deja cambiar."""
    registro: dict = {}
    casa = raiz / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    escenas = [{"palabra": mo["palabra"], "vez": mo.get("vez"), "material": [{"foto": mo["foto"]}] if mo.get("foto") else []} for mo in momentos]
    try:
        archivos = [traer_items(raiz, e["material"], k, casa, registro) for k, e in enumerate(escenas)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    if not registro:
        casa.rmdir()
    suyos, huecos = declaracion.con_huecos(raiz, escenas, lambda e: f"{e['palabra']}|{e['vez'] or ''}", es_local, archivos)
    fotos = {}
    for k, grupo in enumerate(archivos):
        for archivo in grupo:
            fotos[k] = servir(raiz, Path(archivo))
            momentos[k]["_hueco"] = suyos[k][0].get("hueco")
    # Las copias de una corrida anterior que ya no salen; lo que puso el usuario ahí no lleva ese nombre.
    for f in (raiz / "public" / "material").glob("*"):
        if re.fullmatch(r"[0-9a-f]{12}\.\w+", f.name) and f"material/{f.name}" not in fotos.values():
            f.unlink()
    return fotos, registro, huecos


def portada(raiz: Path, video: Path, leido: dict, ia: Path | None) -> Path:
    """`portada.png` (y su portada.json): la que hizo la IA si llegó, la que dejó el usuario, o la del estilo con su mapa."""
    png, ficha = raiz / "portada.png", raiz / "portada.json"
    vertical = leido["formato"] == "vertical"
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == "mapas-animados"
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
        declaracion.guardar_json(ficha, {"version": 1, "de": "mapas-animados", "propuesto": titulo_portada(leido["doc"]["portada_titulo"]),
                                         "fuente": f"public/assets/mapas/fonts/{letras.ARCHIVO[letras.ASPECTOS[a]['titulo']]}",
                                         "color": {"atlas": "#2a241b", "noche": "#f3f6ff", "cartel": "#fffaf0"}[a]})
    if vertical:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(png)], check=True)
    return png


def limpiar(raiz: Path) -> None:
    """El proyecto entregado se queda con lo suyo: el video, lo que lo hizo y lo que el Editor necesita."""
    for d in ("out/tmp", "out/partes"):
        shutil.rmtree(raiz / d, ignore_errors=True)
    for f in [*(raiz / "out").glob("_*"), raiz / "revision" / "mezcla.wav"]:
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
        print("✓ mapa.json, guion.md y momentos.json bien: ya puedes generar la voz y lanzar hacer.py de fondo")
        return
    candado.tomar(raiz)
    try:
        hacer(raiz, leido, nombre or re.sub(r"^mapas-", "", raiz.name), con_imagenes(raiz, imagenes))
    finally:
        candado.soltar(raiz)


def hacer(raiz: Path, leido: dict, nombre: str, con: str) -> None:
    doc, momentos, version = leido["doc"], leido["momentos"], leido["version"]
    ancho, alto = montaje.FORMATOS[leido["formato"]]
    reloj = Reloj(raiz)
    for d in ("out", "revision", "public"):
        (raiz / d).mkdir(exist_ok=True)
    piezas(raiz)
    plantilla.al_dia(raiz, SKILL, "Mapas.tsx")
    if not (raiz / "node_modules" / "remotion").is_dir():
        enlazar_modulos(raiz, "mapas-animados", SKILL / "plantilla")
    reloj.paso("voz…")
    voz = la_voz(raiz)
    if not voz:
        sys.exit("✗ Falta la voz en fuentes/voz/ (VOZ.md de video-base).")
    ia = pedir_portada(raiz, con, titulo_portada(doc["portada_titulo"]), f"Style: {MUNDO[leido['aspecto']]}",
                       f"The video is told on one map and answers: {momentos[0].get('titulo') or doc['portada_titulo']}. No flags and no real person's face.",
                       horizontal=ancho > alto, idioma=leido["idioma"])
    total = duracion(voz) + RESPIRO
    # La voz ya está hecha: si no dura lo suyo, se dice y no para.
    for x in capitulos.voz_mal(total, leido["dura"]):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, raiz / "revision" / "transcripcion.json", transcribir, reloj), doc.get("corrige"))
    escenas = tiempos_de_escenas([{k: mo[k] for k in ("palabra", "vez") if k in mo} for mo in momentos], segmentos, total, de="momentos.json")
    if malos := montaje.de_ritmo(momentos, [e["t1"] - e["t0"] for e in escenas], version):
        # La voz ya está hecha: se dice, y solo para lo que no se alcanzaría a ver.
        graves = [m for m in malos if "no da tiempo" in m or "no se siguen" in m]
        print("".join(f"  aviso: {m}\n" for m in malos if m not in graves), end="", flush=True)
        if graves:
            sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(graves))

    reloj.paso("fotos…")
    fotos, registro, huecos = las_fotos(raiz, momentos)
    anotar_fuentes(raiz, leido, registro)

    reloj.paso("mapa…")
    hecho = director.componer(leido, escenas, palabras_tiempo(segmentos, 0.0), total, fotos)
    parar([f for f in hecho.fallos if not f.startswith("aviso: ")])

    reloj.paso("sonido…")
    edicion = hecho.edicion
    edicion["sonido"] = sonar(raiz, voz, hecho.golpes, total)
    edicion["audio"] = f"sonido.wav?v={int((raiz / 'public' / 'sonido.wav').stat().st_mtime)}"
    if huecos:
        edicion["huecos"] = huecos
    # Primero la geometría: el motor en vivo relee en cuanto cambia la edición.
    declaracion.escribir(raiz / "src" / "geometria.json", hecho.geometria)
    declaracion.escribir(raiz / "src" / "edicion.json", edicion)
    # Las fotos que el usuario puso desde el Editor: si falta una se para aquí, y FUENTES.md las nombra.
    cambiados.al_dia(raiz)
    for x in capitulos.escribir(raiz, [(e["t0"], mo["capitulo"]) for mo, e in zip(momentos, escenas) if mo["tipo"] == "capitulo"], edicion["titulo"], total):
        print(f"  aviso: {x}", flush=True)

    reloj.paso("render…")
    comprobar_disco(raiz)
    mudo, tmp, final = (raiz / "out" / f for f in (f"_mapas-{nombre}-video.mp4", f"_mapas-{nombre}.mp4", f"mapas-{nombre}.mp4"))
    dibujar(raiz, mudo, "Mapas")
    ffmpeg("-i", str(mudo), "-i", str(raiz / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
           "-ar", "48000", "-movflags", "+faststart", str(tmp))
    os.replace(tmp, final)

    reloj.paso("portada…")
    png = portada(raiz, final, leido, esperar_portada(raiz, ia, reloj.inicio, "la que se dibuja con su mapa"))

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}"], capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    laminas = [hoja(final, raiz / "revision" / "hoja.png", cada=max(1.5, total / 120)), png]
    limpiar(raiz)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    if doc.get("monetizar"):
        monetizar.al_final(final)
    if any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {raiz / 'capitulos.txt'}.", flush=True)
    print("  El crédito de las fronteras (FUENTES.md) va también en el texto de la publicación.", flush=True)
    reloj.listo(final, laminas)


if __name__ == "__main__":
    main()
