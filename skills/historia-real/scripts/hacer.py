"""
Una historia real, del proyecto a `out/historia-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`):

    python -I -B -X utf8 <skill>/scripts/hacer.py [--en <carpeta>] [--revisa] [--formato vertical|horizontal]
                                                  [--nombre <n>] [--imagenes chatgpt|gemini|"<modelo de Flow>"]

`--en <carpeta>` es la ruta completa de la línea `Carpeta:` de Hermit; sin ella, el directorio actual.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `fuentes/investigacion.md`: los hechos con sus fuentes, y de quién es cada imagen.
- `guion.md`: lo que se dice, en sus seis partes.
- `momentos.json`: qué se ve en cada palabra y cómo se ve esta historia.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo en un segundo, sin red, ni voz, ni render. Lo demás sale solo: la transcripción, los tiempos,
el material, el sonido, la edición, el render por partes de un minuto, la portada (dentro del video en vertical; la
miniatura en horizontal), `capitulos.txt` para la descripción de YouTube (en la larga) y la hoja de cuadros.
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
import plantilla  # noqa: E402
from bancos import Falla, fuentes_md, traer_items  # noqa: E402
from comp import FPS  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from mezcla import ganancia, mezclar, volumen_de_musica  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, pedir_portada, segmentos_de, tiempos_de_escenas, titulo_portada  # noqa: E402
from nuevo import modulos, piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from pistas import a_public, duracion_wav  # noqa: E402
from revisar import FORMATOS, archivos_de, capitulos, rango, revisar, ritmo_de_la_voz  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
MUSICA = ("public/musica.mp3", "musica.mp3", "public/musica.wav", "musica.wav")


def opciones(args: list[str]) -> dict:
    """Las opciones de la línea de comandos; con una que no existe o sin su valor, dice cómo se usa."""
    fuera = {"revisa": False}
    k = 0
    while k < len(args):
        a = args[k]
        if a == "--revisa":
            fuera["revisa"] = True
        elif a in ("--en", "--formato", "--nombre", "--imagenes") and k + 1 < len(args):
            k += 1
            fuera[a[2:]] = args[k]
        else:
            sys.exit(__doc__)
        k += 1
    if fuera.get("formato") not in (None, *FORMATOS):
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    return fuera


def la_voz(proyecto: Path) -> Path:
    """La de `fuentes/voz/`; si hay varias, la última. Las rutas viejas (`public/voz.wav`, `voz.wav`) se mudan ahí."""
    carpeta = proyecto / "fuentes" / "voz"
    carpeta.mkdir(parents=True, exist_ok=True)
    for vieja in (proyecto / "public" / "voz.wav", proyecto / "voz.wav"):
        if vieja.exists():
            os.replace(vieja, carpeta / "voz.wav")
    hay = sorted(carpeta.glob("*.wav"), key=lambda p: p.stat().st_mtime)
    if not hay:
        sys.exit("✗ Falta la voz en fuentes/voz/ (VOZ.md de video-base).")
    return hay[-1]


def corregir(segmentos: list[dict], corrige: dict | None) -> list[dict]:
    """Lo que la transcripción oyó mal (un apellido, una marca), como se escribe: lo leen los subtítulos."""
    fuera = []
    for s in segmentos:
        texto = s.get("text", "")
        for oido, escrito in (corrige or {}).items():
            texto = re.sub(rf"(?<!\w){re.escape(oido)}(?!\w)", lambda _, e=escrito: e, texto, flags=re.I)
        fuera.append({**s, "text": texto})
    return fuera


def sonar(proyecto: Path, voz: Path, momentos_t: list[dict], total: float) -> dict:
    """La mezcla masterizada en `public/sonido.wav`, y las pistas por separado del monitor y de la línea de tiempo: los
    mismos efectos, en los mismos segundos y al mismo volumen."""
    cues = [(t, SFX / f"{nombre}.wav", g) for t, nombre, g in director.cues_de(momentos_t)]
    musica = next((proyecto / p for p in MUSICA if (proyecto / p).exists()), None)
    volumen, ganancias = (volumen_de_musica(voz, musica), ganancia(voz, total)) if musica else (0.0, None)
    cruda, lista = proyecto / "revision" / "mezcla.wav", proyecto / "public" / "sonido.wav"
    mezclar(voz, total, cruda, cues, musica, volumen, ganancias)
    # --pico -1.4: el AAC del final sube el pico unas décimas.
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(lista), "--pico", "-1.4"], check=True)
    cruda.unlink()

    final = round(total * FPS)
    rel = a_public(voz, "voz", proyecto)
    pistas: dict = {"voz": {"src": rel, "desde": 0, "hasta": min(final, round(duracion_wav(proyecto / "public" / rel) * FPS)), "volumen": 1.0}}
    if musica:
        pistas["musica"] = {"src": a_public(musica, "musica", proyecto), "desde": 0, "hasta": final, "volumen": volumen, "ganancia": ganancias}
    pistas["sfx"] = []
    for t, archivo, g in cues:
        rel, desde = a_public(archivo, archivo.stem, proyecto), max(0, round(t * FPS))
        if desde < final:
            n = max(1, round(duracion_wav(proyecto / "public" / rel) * FPS))
            pistas["sfx"].append({"src": rel, "desde": desde, "hasta": min(final, desde + n), "volumen": g})
    return pistas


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
    if para_monetizar := leido["datos"].get("monetizar") is True:
        voces = sorted((proyecto / "fuentes" / "voz").glob("*.wav"), key=lambda p: p.stat().st_mtime)
        monetizar.antes(sum(len(p["texto"].split()) for p in leido["partes"]), voces[-1] if voces else None,
                        portada=leido["formato"] == "vertical")
    if op["revisa"]:
        print("✓ la historia está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return

    datos, formato, version = leido["datos"], leido["formato"], leido["version"]
    ancho, alto = FORMATOS[formato]
    horizontal = ancho > alto
    reloj = Reloj(proyecto)
    for d in ("out", "revision", "public"):
        (proyecto / d).mkdir(exist_ok=True)
    piezas(proyecto)
    if not (proyecto / "node_modules" / "remotion").is_dir():
        modulos(proyecto)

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
    if not registro:
        casa.rmdir()
    con_ia = pedir_la_portada(proyecto, datos, archivos, con_imagenes(proyecto, op.get("imagenes")), horizontal)

    reloj.paso("sonido…")
    pistas = sonar(proyecto, voz, momentos_t, total)

    reloj.paso("edición…")
    plantilla.al_dia(proyecto, SKILL, "Historia.tsx")
    a = datos["aspecto"]
    subs = grupos_de_lineas(palabras_tiempo(segmentos, 0.0), director.estilo_de_subtitulos(a), ancho, alto)
    director.armar(momentos_t, archivos, proyecto, formato, a, leido["hechos"], total, subs, pistas, datos["titulo"])
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)
    lista = proyecto / "capitulos.txt"
    if version == "larga":
        lista.write_text(capitulos(momentos_t, datos["titulo"]), encoding="utf-8", newline="\n")
    else:
        lista.unlink(missing_ok=True)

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
    fondo = next((f for m, grupo in zip(momentos_t, archivos) if "foto" in m for f in grupo), final)
    portada = poner_portada(proyecto, final, datos, esperar_portada(proyecto, con_ia, reloj.inicio, "la del arranque"), horizontal, fondo)

    reloj.paso("comprobación…")
    r = subprocess.run(["node", str(BASE / "comprobar.mjs"), str(final), "--tamano", f"{ancho}x{alto}", "--negro-ok"],
                       capture_output=True, text=True, encoding="utf-8")
    print(r.stdout or r.stderr, flush=True)
    mira = [hoja(final, proyecto / "revision" / "hoja.png", cada=max(1.5, total / 120))]
    limpiar(proyecto)
    if r.returncode or "✘" in r.stdout:
        sys.exit("✗ El video no pasa la comprobación: arregla lo que dice arriba y vuelve a correr hacer.py.")
    if para_monetizar:
        monetizar.al_final(final)
    if registro and any(v.get("revisar") for v in registro.values()):
        print("  Derechos por revisar (FUENTES.md): díselo al usuario.", flush=True)
    if version == "larga":
        print(f"  Los capítulos, para la descripción de YouTube, en {lista}.", flush=True)
    reloj.listo(final, mira + ([portada] if portada else []))


if __name__ == "__main__":
    main()
