"""
Un collage, del proyecto a `out/reel-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `guion.md`: lo que se dice.
- `escenas.json`: la estructura, el elenco, el papel y qué pasa en cada frase.
- `fuentes/investigacion.md`: los hechos, si los hay, y de quién es cada imagen.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional: sin ella se compone una con los tiempos del video.

`--revisa` lo comprueba todo en un segundo, sin red, ni voz, ni render. Lo demás sale solo: la transcripción, los tiempos,
la impresión de las piezas, la música y los efectos, la edición, el render, la portada y la hoja de cuadros.
"""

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
import aspecto  # noqa: E402
import cambiados  # noqa: E402
import candado  # noqa: E402
import director  # noqa: E402
import monetizar  # noqa: E402
import partitura  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, fuentes_md, traer_items  # noqa: E402
from escenas import con_golpes, revisar, segmentos_estimados  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from lugares import FORMATOS  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, pedir_portada, segmentos_de, tiempos_de_escenas, titulo_portada  # noqa: E402
from narracion import corregir, la_voz, sonar  # noqa: E402
from nuevo import modulos, piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
COLA = 1.1  # lo que se queda la última escena después de la voz


def opciones(args: list[str], con_valor: tuple, uso: str) -> dict:
    """Las opciones de la línea de comandos; con una que no existe o sin su valor, dice cómo se usa."""
    fuera, k = {}, 0
    while k < len(args):
        a = args[k]
        if a == "--revisa":
            fuera["revisa"] = True
        elif a[:2] == "--" and a[2:] in con_valor and k + 1 < len(args):
            k += 1
            fuera[a[2:]] = args[k]
        else:
            sys.exit(uso)
        k += 1
    if fuera.get("formato") not in (None, *FORMATOS):
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    return fuera


def leer(proyecto: Path, formato: str | None) -> dict:
    leido, errores = revisar(proyecto, formato)
    if errores:
        sys.exit("✗ El collage:\n  " + "\n  ".join(errores))
    return leido


def traer(proyecto: Path, escenas: list[dict]) -> tuple[list[list], dict]:
    """Las fotos que se enseñan, en `public/`: las del proyecto y las de los bancos, con su licencia."""
    registro: dict = {}
    casa = proyecto / "public" / "material" / "fotos"
    casa.mkdir(parents=True, exist_ok=True)
    archivos = []
    for k, e in enumerate(escenas):
        suyos = []
        for f in traer_items(proyecto, director.fotos_de(e), k, casa, registro) if e.get("foto") else []:
            f = Path(f) if Path(f).is_absolute() else proyecto / f
            if (proyecto / "public").resolve() not in f.resolve().parents:
                shutil.copy2(f, casa / f"e{k + 1}-{f.name}")
                f = casa / f"e{k + 1}-{f.name}"
            suyos.append(f)
        archivos.append(suyos)
    return archivos, registro


def edicion(proyecto: Path, formato: str | None, sonido: dict | None = None) -> dict:
    """`src/edicion.json` con lo que haya: los tiempos de la voz transcrita o, sin ella, estimados. Lo usa `cuadro.py`."""
    leido = leer(proyecto, formato)
    cache = proyecto / "revision" / "transcripcion.json"
    if cache.exists():
        import json
        segmentos = json.loads(cache.read_text(encoding="utf-8"))
    else:
        segmentos = segmentos_estimados(leido["guion"])
    piezas(proyecto)
    archivos, _ = traer(proyecto, leido["escenas"])
    return montar(proyecto, leido, corregir(segmentos, leido["datos"].get("corrige")), segmentos[-1]["end"] + COLA, archivos, sonido)


def montar(proyecto: Path, leido: dict, segmentos: list[dict], total: float, archivos: list[list], sonido=None, escribe: bool = True) -> dict:
    ancho, alto = FORMATOS[leido["formato"]]["ancho"], FORMATOS[leido["formato"]]["alto"]
    escenas_t = con_golpes(tiempos_de_escenas(leido["escenas"], segmentos, total), segmentos)
    palabras = palabras_tiempo(segmentos, 0.0)
    subs = grupos_de_lineas(palabras, director.estilo_de_subtitulos(leido["datos"]["aspecto"]), ancho, alto)
    hecho = director.armar(escenas_t, proyecto, leido["formato"], leido["datos"], total, subs, palabras, archivos, sonido, escribe)
    return {**hecho, "total": total, "escenas": escenas_t}


def anotar_fuentes(proyecto: Path, registro: dict, imagenes: dict) -> None:
    """FUENTES.md: la licencia de lo que se bajó y de quién es cada imagen que ya estaba. Las figuras son del estilo."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    antes = archivo.read_text(encoding="utf-8") + "\n" if archivo.exists() else "# Fuentes\n\n"
    propias = [f"| `{r}` | {q.replace('|', '/')} |" for r, q in imagenes.items()]
    tabla = "| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias) + "\n\n" if propias else ""
    archivo.write_text(antes + tabla + "Las figuras, los objetos, la música y los efectos son del estilo, hechos con sus propios scripts.\n", encoding="utf-8", newline="\n")


def pedir_la_portada(proyecto: Path, datos: dict, con: str, horizontal: bool):
    """La portada con IA, si el usuario eligió con qué."""
    p = aspecto.PAPELES[datos["aspecto"]["papel"]]
    estilo = (f"Style: a handmade cut-paper collage photographed from above. Paper cutouts printed in halftone, with an uneven white scissor edge and real shadows, on a {p['fondos'][0]} sheet; "
              f"accent color {p['tinta']['acento']}, dark ink {p['oscuro']}; torn paper at the bottom; title in a heavy font like {aspecto.LETRAS[datos['aspecto']['letra']]['titulo']}.")
    rival = (datos.get("elenco") or {}).get("rival")
    que = f"The video is a short comedy: «{datos['titulo']}»." + (f" The one opposite the narrator is a {rival}." if rival else "") + " Use the attached cutouts."
    refs = [director.ASSETS / "personas" / datos["elenco"]["yo"] / "sorpresa.webp"] if datos["elenco"]["yo"] != "mio" else list(director.poses_del_usuario(proyecto).values())[:2]
    return pedir_portada(proyecto, con, titulo_portada(datos["portada_titulo"]), estilo, que, refs, horizontal=horizontal)


def poner_portada(proyecto: Path, video: Path, datos: dict, hecha: Path | None, horizontal: bool, segundo: float) -> Path | None:
    """En vertical, el primer cuadro del video; en horizontal, la miniatura (PORTADA.md). Sin una hecha, la de respaldo: el
    título sobre el cuadro del golpe del gancho."""
    portada = proyecto / "portada.png"
    if hecha:
        shutil.copy2(hecha, portada)
    elif not portada.exists() or (proyecto / "portada.json").exists():  # la de respaldo se rehace; una puesta a mano, no
        fondo = proyecto / "revision" / "portada-fondo.png"
        ffmpeg("-ss", f"{segundo:.3f}", "-i", str(video), "-frames:v", "1", str(fondo))
        subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), str(fondo), str(portada), "--titulo", titulo_portada(datos["portada_titulo"]).upper(),
                        "--fuente", str(FUENTES / aspecto.FUENTES[aspecto.LETRAS[datos["aspecto"]["letra"]]["titulo"]][0]), "--color", "#ffe27a",
                        *(["--horizontal"] if horizontal else [])], cwd=proyecto, check=False)
    if not portada.exists():
        print("  ⚠ no salió la portada: hazla según PORTADA.md de video-base", flush=True)
        return None
    if not horizontal:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(portada)], cwd=proyecto, check=False)
    return portada


def limpiar(proyecto: Path) -> None:
    """El proyecto entregado se queda con lo suyo: el video, lo que lo hizo y lo que el Editor necesita."""
    for d in ("out/tmp", "out/partes"):
        shutil.rmtree(proyecto / d, ignore_errors=True)
    for f in [*(proyecto / "out").glob("_*"), proyecto / "revision" / "mezcla.wav", proyecto / "revision" / "portada-fondo.png"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision", "portada"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "public/material/fotos", "portada"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def main() -> None:
    op = opciones(sys.argv[1:], ("en", "formato", "nombre", "imagenes"), __doc__)
    proyecto = Path(op["en"]).resolve() if op.get("en") else Path.cwd()
    if proyecto == SKILL.parent or SKILL.parent in proyecto.parents:
        sys.exit(f"✗ {proyecto} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    leido = leer(proyecto, op.get("formato"))
    datos, formato = leido["datos"], leido["formato"]
    vertical = formato == "vertical"
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}")
    monetizar.comprobar(proyecto, datos, vertical, palabras=len(leido["guion"].split()))
    if op.get("revisa"):
        print("✓ el collage está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return

    reloj = Reloj(proyecto)
    for d in ("out", "revision", "public"):
        (proyecto / d).mkdir(exist_ok=True)
    piezas(proyecto)
    if not (proyecto / "node_modules" / "remotion").is_dir():
        modulos(proyecto)

    reloj.paso("voz…")
    voz = la_voz(proyecto)
    total = duracion(voz) + COLA
    reloj.nota("voz", f"{total - COLA:.1f} s")

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))

    reloj.paso("material…")
    try:
        archivos, registro = traer(proyecto, leido["escenas"])
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_fuentes(proyecto, registro, leido["imagenes"])
    con_ia = pedir_la_portada(proyecto, datos, con_imagenes(proyecto, op.get("imagenes")), not vertical)

    reloj.paso("recorte e impresión…")
    plantilla.al_dia(proyecto, SKILL, "Collage.tsx")
    antes = montar(proyecto, leido, segmentos, total, archivos, escribe=False)

    reloj.paso("sonido…")
    if not any((proyecto / p).exists() for p in ("public/musica.mp3", "musica.mp3")):
        partitura.componer(proyecto / "public" / "musica.wav", antes["escenas"], datos, total)
    pistas = sonar(proyecto, voz, [(t, SFX / f"{nombre}.wav", g) for t, nombre, g in antes["cues"]], total)

    reloj.paso("edición…")
    montar(proyecto, leido, segmentos, total, archivos, pistas)
    cambiados.al_dia(proyecto)

    reloj.paso("render…")
    nombre = op.get("nombre") or re.sub(r"^reel-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_reel-{nombre}-video.mp4", f"_reel-{nombre}.mp4", f"reel-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Collage", cuadros=BASE / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
               "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
    finally:
        candado.soltar(proyecto)

    reloj.paso("portada…")
    e = antes["escenas"][0]
    portada = poner_portada(proyecto, final, datos, esperar_portada(proyecto, con_ia, reloj.inicio, "la del arranque"), not vertical, e.get("tg") or (e["t0"] + e["t1"]) / 2)

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", "{ancho}x{alto}".format(**FORMATOS[formato])],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    mira = [hoja(final, proyecto / "revision" / "hoja.png", cada=max(1.0, total / 100))]
    limpiar(proyecto)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(proyecto, datos, vertical, video=final)
    if registro and any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    reloj.listo(final, mira + ([portada] if portada else []))


if __name__ == "__main__":
    main()
