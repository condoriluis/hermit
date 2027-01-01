"""
Una historia real, del proyecto a `out/historia-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]
                                                  [--muda]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `fuentes/investigacion.md`: los hechos con sus fuentes, y de quién es cada imagen.
- `guion.md`: lo que se dice, en sus seis partes.
- `momentos.json`: qué se ve en cada palabra y cómo se ve esta historia.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo en un segundo, sin red, ni voz, ni render. Lo demás sale solo: la transcripción, los tiempos,
el material, el sonido, la edición, el render por partes de un minuto, la portada (dentro del video en vertical; la
miniatura en horizontal), `capitulos.txt` para la descripción de YouTube (en la larga) y la hoja de cuadros.

Con `"aspecto": "comic"` (COMIC.md) lo hace `comic_video.py`, y `--muda` lo dibuja antes de pedir la voz, con los tiempos del
guion.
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
import comic_video  # noqa: E402
import candado  # noqa: E402
import director  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, anotar_compuestos, anotar_genericas, fuentes_md, traer_items  # noqa: E402
from capitulos import escribir, rango  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, pedir_portada, segmentos_de, tiempos_de_escenas, titulo_portada  # noqa: E402
from narracion import corregir, la_voz, sonar  # noqa: E402
from nuevo import modulos, piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from revisar import FORMATOS, archivos_de, entradas_de, revisar, ritmo_de_la_voz  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"


def opciones(args: list[str]) -> dict:
    """Las opciones de la línea de comandos; con una que no existe o sin su valor, dice cómo se usa."""
    fuera = {"revisa": False, "muda": False}
    k = 0
    while k < len(args):
        a = args[k]
        if a in ("--revisa", "--muda"):
            fuera[a[2:]] = True
        elif a in ("--en", "--formato", "--nombre", "--imagenes") and k + 1 < len(args):
            k += 1
            fuera[a[2:]] = args[k]
        else:
            sys.exit(__doc__)
        k += 1
    if fuera.get("formato") not in (None, *FORMATOS):
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    return fuera


def anotar_fuentes(proyecto: Path, registro: dict, usadas: list[str], imagenes: dict) -> None:
    """FUENTES.md: la licencia de lo que se bajó de los bancos y de quién es cada imagen que ya estaba en el proyecto."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    propias = [f"| `{r}` | {imagenes[r].replace('|', '/')} |" for r in dict.fromkeys(usadas) if r in imagenes]
    if propias:
        antes = archivo.read_text(encoding="utf-8") + "\n" if archivo.exists() else "# Fuentes\n\n"
        archivo.write_text(antes + "| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias) + "\n", encoding="utf-8", newline="\n")


def pedir_la_portada(proyecto: Path, datos: dict, archivos: list[list[Path]], con: str, horizontal: bool):
    """La portada con IA, si el usuario eligió con qué: con los colores de esta historia y sus fotos de referencia."""
    a = datos["aspecto"]
    color = aspecto.COLORES[a["color"]]
    fotos = [f for grupo in archivos for f in grupo if Path(f).suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")][:2]
    estilo = (f"Style: the poster of a serious documentary. Background {color['fondo']}, one accent color {color['acento']}, light text "
              f"{color['letra']}; title in a heavy font like {aspecto.LETRAS[a['letra']]['titulo']}. One strong object or place from the "
              "story, treated like an archive photograph with grain. Do not draw any real person's face.")
    que = f"The video tells the true story «{datos['titulo']}»: its rise and its fall. Use only the places and objects of the attached photos."
    return pedir_portada(proyecto, con, titulo_portada(datos["portada_titulo"]), estilo, que, fotos, horizontal=horizontal)


def poner_portada(proyecto: Path, video: Path, datos: dict, hecha: Path | None, horizontal: bool, fondo: Path) -> Path | None:
    """En vertical, el primer cuadro del video; en horizontal, la miniatura (PORTADA.md). Sin una hecha, la de respaldo: el
    título en la letra de la historia sobre `fondo`, su primera foto (un cuadro del video ya lleva letras encima)."""
    portada = proyecto / "portada.png"
    if hecha:
        shutil.copy2(hecha, portada)
    elif not portada.exists() or (proyecto / "portada.json").exists():  # la de respaldo se rehace; una puesta a mano, no
        a = datos["aspecto"]
        letra = aspecto.LETRAS[a["letra"]]
        titulo = titulo_portada(datos["portada_titulo"])
        subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), str(fondo), str(portada), "--titulo", titulo.upper() if letra["mayus"] else titulo,
                        "--fuente", str(FUENTES / aspecto.FUENTES[letra["titulo"]][0]), "--color", aspecto.COLORES[a["color"]]["vivo"],
                        *(["--horizontal"] if horizontal else [])], cwd=proyecto, check=False)
    if not portada.exists():
        print("  ⚠ no salió la portada: hazla según PORTADA.md de video-base", flush=True)
        return None
    if not horizontal:
        subprocess.run(["node", str(BASE / "portada.mjs"), str(video), str(portada)], cwd=proyecto, check=False)
    return portada


def limpiar(proyecto: Path) -> None:
    """El proyecto entregado se queda con lo suyo: el video, lo que lo hizo y lo que el Editor necesita. Lo intermedio se
    rehace en cada corrida. `node_modules` es un enlace compartido: no se cruza."""
    for d in ("out/tmp", "out/partes"):
        shutil.rmtree(proyecto / d, ignore_errors=True)
    for f in [*(proyecto / "out").glob("_*"), proyecto / "revision" / "mezcla.wav"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision", "portada"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "public/material", "portada"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def preparar(proyecto: Path) -> None:
    """Las fuentes del estilo y su node_modules."""
    piezas(proyecto)
    if not (proyecto / "node_modules" / "remotion").is_dir():
        modulos(proyecto)


def main() -> None:
    op = opciones(sys.argv[1:])
    proyecto = Path(op["en"]).resolve() if op.get("en") else Path.cwd()
    if proyecto == SKILL.parent or SKILL.parent in proyecto.parents:
        sys.exit(f"✗ {proyecto} es la carpeta de las skills: pasa la ruta completa de la línea `Carpeta:`.")
    leido, errores = revisar(proyecto, op.get("formato"))
    if errores:
        sys.exit("✗ La historia:\n  " + "\n  ".join(errores))
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}")
    monetizar.comprobar(proyecto, leido["datos"], leido["formato"] == "vertical",
                        palabras=sum(len(p["texto"].split()) for p in leido["partes"]))
    if op["revisa"]:
        print("✓ la historia está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return
    if leido["datos"].get("aspecto") == "comic":
        return comic_video.hacer(proyecto, leido, op, preparar)
    if op["muda"]:
        sys.exit("✗ --muda es del aspecto cómic: ver el video con los tiempos del guion, antes de pedir la voz.")

    datos, formato, version = leido["datos"], leido["formato"], leido["version"]
    ancho, alto = FORMATOS[formato]
    horizontal = ancho > alto
    reloj = Reloj(proyecto)
    for d in ("out", "revision", "public"):
        (proyecto / d).mkdir(exist_ok=True)
    preparar(proyecto)

    reloj.paso("voz…")
    voz = la_voz(proyecto)
    total = duracion(voz)
    reloj.nota("voz", f"{total:.1f} s")

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))

    reloj.paso("momentos…")
    momentos_t = tiempos_de_escenas(leido["momentos"], segmentos, total, de="momentos.json")
    if malos := ritmo_de_la_voz(momentos_t, version, total, rango(datos, version)):
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(malos))

    reloj.paso("material…")
    registro: dict = {}
    pedidos = [archivos_de(m) for m in momentos_t]
    casa = proyecto / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    try:
        archivos = [traer_items(proyecto, p, k, casa, registro) for k, p in enumerate(pedidos)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_fuentes(proyecto, registro, [str(i.get("foto", i.get("clip"))) for p in pedidos for i in p], leido["imagenes"])
    anotar_genericas(proyecto, [str(m.get("foto", m.get("clip"))) for m in momentos_t if m.get("ilustra")])
    anotar_compuestos(proyecto, [f"{d['medio']}, {d['fecha']}: {d.get('titular') or d['marca']}" for m in momentos_t if (d := m.get("documento")) and not d.get("foto")])
    if not registro:
        casa.rmdir()
    del_hecho = [[] if m.get("ilustra") else grupo for m, grupo in zip(momentos_t, archivos)]  # lo que puede ir en la portada
    con_ia = pedir_la_portada(proyecto, datos, del_hecho, con_imagenes(proyecto, op.get("imagenes")), horizontal)

    reloj.paso("sonido…")
    pistas = sonar(proyecto, voz, [(t, SFX / f"{nombre}.wav", g) for t, nombre, g in director.cues_de(momentos_t)], total)

    reloj.paso("edición…")
    plantilla.al_dia(proyecto, SKILL, "Historia.tsx")
    a = datos["aspecto"]
    subs = grupos_de_lineas(palabras_tiempo(segmentos, 0.0), director.estilo_de_subtitulos(a), ancho, alto)
    director.armar(momentos_t, archivos, proyecto, formato, a, leido["hechos"], total, subs, pistas, datos["titulo"])
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)
    for aviso in escribir(proyecto, entradas_de(momentos_t) if version == "larga" else [], datos["titulo"], total):
        print(f"· Aviso: {aviso}", flush=True)

    reloj.paso("render…")
    nombre = op.get("nombre") or re.sub(r"^historia-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_historia-{nombre}-video.mp4", f"_historia-{nombre}.mp4", f"historia-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Historia", cuadros=BASE / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
               "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
    finally:
        candado.soltar(proyecto)

    reloj.paso("portada…")
    fondo = next((f for m, grupo in zip(momentos_t, del_hecho) if "foto" in m for f in grupo), final)
    portada = poner_portada(proyecto, final, datos, esperar_portada(proyecto, con_ia, reloj.inicio, "la del arranque"), horizontal, fondo)

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    mira = [hoja(final, proyecto / "revision" / "hoja.png", cada=max(1.5, total / 120))]
    limpiar(proyecto)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    monetizar.comprobar(proyecto, datos, not horizontal, video=final)
    if registro and any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {proyecto / 'capitulos.txt'}.", flush=True)
    reloj.listo(final, mira + ([portada] if portada else []))


if __name__ == "__main__":
    main()
