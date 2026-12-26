"""contar.py — de un top con `puestos` a `out/top-<nombre>.mp4`. Lo llama `hacer.py` cuando `top.json` es de los de ahora; uno
de antes, con `escenas`, sigue allí.

Primero lo comprueba todo (`ranking.py`); luego la voz, su transcripción, el material con su licencia, el sonido, la edición
(`components/puestos.py`), el render por partes, la portada dibujada con sus datos y la comprobación del archivo.
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.append(str(SKILL / "components"))  # al final: esto lo importa hacer.py
sys.path.append(str(SKILL / "scripts"))
sys.path.append(str(BASE))
import aspecto  # noqa: E402
import cambiados  # noqa: E402
import candado  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
import puestos  # noqa: E402
from aire import con_aire, respirar  # noqa: E402
from bancos import Falla, fuentes_md, traer_items  # noqa: E402
from capitulos import escribir, rango  # noqa: E402
from disco import guardar_json  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, hoja, segmentos_de, tiempos_de_escenas  # noqa: E402
from narracion import corregir, la_voz, sonar  # noqa: E402
from partes import dibujar  # noqa: E402
from ranking import FORMATOS, con_la_voz, entradas_de, fotos_de, revisar  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

GOLPE = SKILL.parent / "video-base" / "assets" / "sfx" / "golpe.wav"
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
# Quién hizo la portada.png: la del estilo se rehace en cada corrida; una puesta a mano se queda.
DE = "video-top"


def piezas(proyecto: Path, a: dict) -> None:
    """puestos.css y las dos letras de este aspecto, en `public/assets/top/`."""
    casa = proyecto / "public" / "assets" / "top"
    (casa / "fonts").mkdir(parents=True, exist_ok=True)
    shutil.copy2(SKILL / "assets" / "puestos.css", casa)
    for f in aspecto.fuentes_de(a):
        archivo = aspecto.FUENTES[f][0]
        if not (casa / "fonts" / archivo).exists():
            shutil.copy2(FUENTES / archivo, casa / "fonts")


def plantilla_al_dia(proyecto: Path) -> None:
    """La de un top de antes, con `escenas`. `plantilla.al_dia` solo trae lo de TypeScript, y `Puestos.tsx` lee además `portada.json`:
    sin él, tampoco se dibuja lo de antes."""
    plantilla.al_dia(proyecto, SKILL, "Top.tsx")
    src = proyecto / "src"
    if (src / "Puestos.tsx").exists() and not (src / "portada.json").exists():
        shutil.copy2(SKILL / "plantilla" / "src" / "portada.json", src)


def poner_plantilla(proyecto: Path) -> bool:
    """Un proyecto de antes que pasa a `puestos` trae una plantilla que no los dibuja: entra la de ahora y la suya queda en
    `work/`. Una que ya los dibuja no se toca: alguien pudo cambiarla a mano."""
    src, nueva = proyecto / "src", SKILL / "plantilla" / "src"
    if (src / "Puestos.tsx").exists():
        return False
    antes, n = proyecto / "work" / "plantilla-antes", 1
    while antes.exists():
        n += 1
        antes = antes.with_name(f"plantilla-antes-{n}")
    antes.mkdir(parents=True)
    for f in sorted(nueva.glob("*.ts*")) + [nueva / "portada.json"]:
        if (src / f.name).exists():
            shutil.copy2(src / f.name, antes / f.name)
        shutil.copy2(f, src / f.name)
    print(f"  la plantilla del proyecto era de antes: ya es la de ahora (la suya quedó en work/{antes.name}/)", flush=True)
    return True


def anotar_fuentes(proyecto: Path, registro: dict, usadas: list[str], imagenes: dict) -> None:
    """FUENTES.md: la licencia de lo que se bajó de los bancos y de quién es cada imagen que ya estaba en el proyecto."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    propias = [f"| `{r}` | {imagenes[r].replace('|', '/')} |" for r in dict.fromkeys(usadas) if r in imagenes]
    if propias:
        antes = archivo.read_text(encoding="utf-8") + "\n" if archivo.exists() else "# Fuentes\n\n"
        archivo.write_text(antes + "| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias) + "\n", encoding="utf-8", newline="\n")


def foto_de_portada(datos: dict, momentos: list[dict], archivos: list[list]) -> Path | None:
    """La foto del puesto que va en la portada, ya bajada; ninguna si ese puesto va con su silueta."""
    ref = puestos.de_portada(datos).get("foto")
    return next((Path(f) for m, grupo in zip(momentos, archivos) for i, f in zip(fotos_de(datos, m), grupo) if ref and i.get("foto") == ref), None)


def portada(proyecto: Path, datos: dict, formato: str, video: Path, foto: Path | None) -> Path:
    """`portada.png`: la que dejaron el usuario o el agente, o la del estilo, dibujada con los datos del top. En vertical es
    además el primer cuadro del video; en horizontal, la miniatura (PORTADA.md)."""
    png, ficha = proyecto / "portada.png", proyecto / "portada.json"
    try:
        nuestra = json.loads(ficha.read_text(encoding="utf-8")).get("de") == DE
    except (OSError, ValueError, AttributeError):
        nuestra = False
    if nuestra or not png.exists():
        puestos.armar_portada(proyecto, formato, datos, puestos.material_public(proyecto, foto, -1, 0) if foto else None)
        tmp = proyecto / "out" / "_portada.mp4"
        subprocess.run(["node", str(BASE / "render.cjs"), str(tmp), "--id=Portada", "--muted", "--pixel-format=yuv420p", "--color-space=bt709",
                        "--crf=4"], cwd=proyecto, check=True)
        ffmpeg("-i", str(tmp), "-frames:v", "1", "-update", "1", str(png))
        tmp.unlink(missing_ok=True)
        titulo = aspecto.MUNDOS[datos["aspecto"]["mundo"]]["titulo"]
        guardar_json(ficha, {"version": 1, "de": DE, "propuesto": datos["portada_titulo"],
                             "fuente": f"public/assets/top/fonts/{aspecto.FUENTES[titulo][0]}", "color": aspecto.tonos(datos["aspecto"])["letra"]})
    if formato == "vertical":
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(png)], cwd=proyecto, check=True)
    return png


def limpiar(proyecto: Path) -> None:
    """El proyecto entregado se queda con el video, lo que lo hizo y lo que el Editor necesita. `node_modules` es un enlace
    compartido: no se cruza."""
    for d in ("out/tmp", "out/partes"):
        shutil.rmtree(proyecto / d, ignore_errors=True)
    for f in [*(proyecto / "out").glob("_*"), proyecto / "revision" / "mezcla.wav", proyecto / "revision" / "voz-con-aire.wav"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "public/material", "fuentes/material"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def contar(proyecto: Path, formato: str | None = None, nombre: str | None = None, revisa: bool = False) -> None:
    leido, errores = revisar(proyecto, formato)
    if errores:
        sys.exit("✗ El top:\n  " + "\n  ".join(errores))
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}")
    datos, formato, version = leido["datos"], leido["formato"], leido["version"]
    ancho, alto = FORMATOS[formato]
    monetizar.comprobar(proyecto, datos, formato == "vertical", palabras=leido["palabras"])
    if revisa:
        print("✓ el top está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return

    reloj = Reloj(proyecto)
    for d in ("out", "revision", "public"):
        (proyecto / d).mkdir(exist_ok=True)
    piezas(proyecto, datos["aspecto"])
    poner_plantilla(proyecto)
    if not (proyecto / "node_modules" / "remotion").is_dir():
        from nuevo import modulos

        modulos(proyecto)

    reloj.paso("voz…")
    voz = la_voz(proyecto)
    total = duracion(voz)
    reloj.nota("voz", f"{total:.1f} s")

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))
    segmentos, cortes = respirar(datos["momentos"], segmentos)
    voz, total = con_aire(voz, cortes, proyecto / "revision" / "voz-con-aire.wav"), total + sum(c for _, c in cortes)
    # La última imagen se queda un rato tras la última palabra, con la música que se apaga.
    total = max(total, segmentos[-1]["end"] + puestos.COLA) if segmentos else total

    reloj.paso("momentos…")
    momentos_t = tiempos_de_escenas(datos["momentos"], segmentos, total, de="top.json")
    malos, avisos = con_la_voz(leido, momentos_t, total)
    for aviso in avisos:
        print(f"· Aviso: {aviso}", flush=True)
    if malos:
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(malos))

    reloj.paso("material…")
    registro: dict = {}
    pedidos = [fotos_de(datos, m) for m in momentos_t]
    casa = proyecto / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    try:
        archivos = [traer_items(proyecto, p, k, casa, registro) for k, p in enumerate(pedidos)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_fuentes(proyecto, registro, [str(i.get("foto", i.get("clip"))) for p in pedidos for i in p], leido["imagenes"])

    reloj.paso("edición…")
    subs = grupos_de_lineas(palabras_tiempo(segmentos, 0.0), puestos.estilo_de_subtitulos(datos["aspecto"]), ancho, alto)
    edicion, cues = puestos.montar(momentos_t, archivos, proyecto, formato, datos, total, subs, leido["hechos"])

    reloj.paso("sonido…")
    pistas = sonar(proyecto, voz, [(t, GOLPE if n == "golpe" else SKILL / "sfx" / f"{n}.wav", g) for t, n, g in cues], total)
    puestos.guardar(proyecto, edicion, datos, pistas)
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)
    for aviso in escribir(proyecto, entradas_de(momentos_t, datos) if version == "larga" else [], datos["titulo"], total):
        print(f"· Aviso: {aviso}", flush=True)

    reloj.paso("render…")
    nombre = nombre or re.sub(r"^top-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_top-{nombre}-video.mp4", f"_top-{nombre}.mp4", f"top-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Top", cuadros=BASE / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
               "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
        reloj.paso("portada…")
        png = portada(proyecto, datos, formato, final, foto_de_portada(datos, momentos_t, archivos))
    finally:
        candado.soltar(proyecto)

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    mira = [hoja(final, proyecto / "revision" / "hoja.png", cada=max(1.5, total / 120)), png]
    limpiar(proyecto)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(proyecto, datos, formato == "vertical", video=final)
    if any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {proyecto / 'capitulos.txt'}.", flush=True)
    reloj.listo(final, mira)
