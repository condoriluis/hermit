"""
Un caso, del proyecto a `out/crimen-<nombre>.mp4`. Lo lanza `hacer.py` (ahí están las opciones) cuando el proyecto nació con el
`nuevo.py` de ahora. Lo que el agente deja en él (SKILL.md dice cómo se escribe cada cosa):

- `fuentes/investigacion.md`: los hechos con sus fuentes, las preguntas abiertas y de quién es cada imagen.
- `guion.md`: lo que se dice, en sus cuatro partes.
- `expediente.json`: qué se ve en cada palabra, quién es quién ante la justicia y cómo se ve este caso.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional: sin ella, la música se hace aquí (`ambiente.py`).

`--revisa` lo comprueba todo en un segundo, sin red, ni voz, ni render. Lo demás sale solo: la transcripción, los tiempos, el
material, la música y el ambiente, la edición, el render por partes de un minuto, la portada (dentro del video en vertical; la
miniatura en horizontal), `capitulos.txt` para la descripción de YouTube (en la larga) y la hoja de cuadros.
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
sys.path.append(str(SKILL / "components"))
sys.path.append(str(BASE))
# Detrás de la base: ahí hay un `musica.py`, el de los proyectos de antes, y `mezcla.py` quiere el suyo. Por eso esto es un
# programa aparte y no un módulo de `hacer.py`.
sys.path.append(str(SKILL / "scripts"))
import ambiente  # noqa: E402
import aspecto  # noqa: E402
import cambiados  # noqa: E402
import candado  # noqa: E402
import expediente  # noqa: E402
import hechos  # noqa: E402
import monetizar  # noqa: E402
import texturas  # noqa: E402
from bancos import Falla, anotar_aparte, anotar_compuestos, anotar_genericas, fuentes_md, traer_items  # noqa: E402
from capitulos import escribir, rango  # noqa: E402
from disco import guardar_json  # noqa: E402
from comp import FPS  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, pedir_portada, segmentos_de, tiempos_de_escenas, titulo_portada  # noqa: E402
from narracion import MUSICA, corregir, la_voz, sonar  # noqa: E402
from nuevo import modulos, piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from pistas import a_public, duracion_wav  # noqa: E402
from revisar import FORMATOS, PARTES, archivos_de, entradas_de, revisar, ritmo_de_la_voz  # noqa: E402
from subtitulos import grupos_de_lineas, palabras_tiempo  # noqa: E402

SFX = SKILL / "sfx"
SIN_NUMPY = ("✗ Falta NumPy, con el que se hacen la música, el ambiente, los efectos y el grano de la mesa: se instala en Hermit, en Opciones → Tu equipo. "
             "Sin él, el video sale igual, solo con la voz y con la mesa lisa.")
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"
# Lo que el cierre se queda en pantalla cuando ya nadie habla: da tiempo a leer la última pregunta y a que la música acabe.
COLA = 2.4
# Cuánto suena la melodía en cada parte del caso, sobre la cama que va siempre (`ambiente.musica`).
CRECE = {PARTES[0]: 0.45, PARTES[1]: 0.75, PARTES[2]: 1.0, PARTES[3]: 0.6}
# A qué volumen va el ambiente: se nota cuando nadie habla y no estorba cuando sí.
LUGAR = 0.10


def tramos_de(momentos_t: list[dict]) -> list[tuple[float, float]]:
    """Cuánto pide la historia de la melodía, y desde qué segundo."""
    fuera: list[tuple[float, float]] = []
    for m in momentos_t:
        g = CRECE.get(m.get("parte"), 0.75)
        if not fuera or (g != fuera[-1][1] and m["t0"] - fuera[-1][0] > 3):
            fuera.append((round(m["t0"], 2), g))
    return fuera


def poner_musica(proyecto: Path, datos: dict, total: float, tramos: list[tuple[float, float]]) -> None:
    """La música del caso en `public/musica.wav`, si el usuario no puso la suya. La hecha aquí se reconoce por su firma en
    `revision/`: con otra época, otro título u otra elección se hace de nuevo; una del usuario no se toca nunca."""
    cual = datos.get("musica") or aspecto.EPOCAS[datos["aspecto"]["epoca"]]["musica"]
    suya, ficha = proyecto / "public" / "musica.wav", proyecto / "revision" / "musica.json"
    try:
        hecha = json.loads(ficha.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        hecha = {}
    es_nuestra = suya.exists() and hecha.get("mide") == suya.stat().st_size and hecha.get("firma") == huella_de(suya)
    if any((proyecto / m).exists() for m in MUSICA if not (m == "public/musica.wav" and es_nuestra)):
        return
    quiere = [cual, datos["titulo"], round(total, 2), [list(t) for t in tramos]]
    if cual == "ninguno":
        if es_nuestra:
            suya.unlink()
        return
    if es_nuestra and hecha.get("de") == quiere:
        return
    ambiente.musica(suya, cual, datos["titulo"], total, tramos)
    guardar_json(ficha, {"de": quiere, "mide": suya.stat().st_size, "firma": huella_de(suya)})


def huella_de(archivo: Path) -> str:
    """Lo que dice un archivo por dentro, en corto."""
    import hashlib

    return hashlib.sha1(archivo.read_bytes()).hexdigest()


def cues_del_lugar(proyecto: Path, datos: dict, total: float) -> list[tuple[float, Path, float]]:
    """El ambiente, de principio a fin: el mismo trozo, encadenado con su fundido, en su propia pista."""
    cual = datos.get("ambiente") or aspecto.EPOCAS[datos["aspecto"]["epoca"]]["ambiente"]
    if cual == "ninguno":
        return []
    archivo = ambiente.lugar(proyecto / "work" / f"ambiente-{cual}.wav", cual, datos["titulo"])
    # La fecha fija: sin ella, cada corrida cambiaría el nombre de su pista.
    os.utime(archivo, (1_700_000_000, 1_700_000_000))
    paso = ambiente.LUGAR_S - ambiente.CRUZA_S
    return [(t * paso, archivo, LUGAR) for t in range(int(total // paso) + 1)]


def solo_la_voz(proyecto: Path, voz: Path, total: float) -> dict:
    """El sonido de un caso donde falta NumPy, con el que se mezcla: la voz, masterizada igual que siempre."""
    cruda, lista = proyecto / "revision" / "mezcla.wav", proyecto / "public" / "sonido.wav"
    ffmpeg("-i", str(voz), "-af", "apad", "-t", f"{total:.3f}", "-ar", "48000", "-ac", "2", str(cruda))
    subprocess.run(["node", str(BASE / "masterizar.mjs"), str(cruda), str(lista), "--pico", "-1.4"], check=True)
    cruda.unlink()
    rel = a_public(voz, "voz", proyecto)
    return {"voz": {"src": rel, "desde": 0, "hasta": round(min(total, duracion_wav(proyecto / "public" / rel)) * FPS), "volumen": 1.0}, "sfx": []}


def anotar_fuentes(proyecto: Path, registro: dict, usadas: list[str], imagenes: dict) -> None:
    """FUENTES.md: la licencia de lo que se bajó de los bancos y de quién es cada imagen que ya estaba en el proyecto."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    propias = [f"| `{r}` | {imagenes[r].replace('|', '/')} |" for r in dict.fromkeys(usadas) if r in imagenes]
    if propias:
        antes = archivo.read_text(encoding="utf-8") + "\n" if archivo.exists() else "# Fuentes\n\n"
        archivo.write_text(antes + "| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias) + "\n", encoding="utf-8", newline="\n")


def anotar_dibujado(proyecto: Path, momentos: list[dict]) -> None:
    """En FUENTES.md, los papeles compuestos con su texto y los croquis de este video."""
    papeles = [m.get("recorte") or m["documento"] for m in momentos if "recorte" in m or "documento" in m]
    anotar_compuestos(proyecto, [f"{d.get('medio') or d['organo']}: {d.get('titular') or d.get('titulo') or d['marca']}" for d in papeles])
    calles = [m["mapa"] for m in momentos if "mapa" in m and "x" in m["mapa"]["paradas"][0]]
    anotar_aparte(proyecto, "Croquis", "Dibujados para el video a partir de lo publicado, sin escala.",
                  [*(m["plano"]["lugar"] for m in momentos if "plano" in m), *(d.get("titulo") or ", ".join(p["nombre"] for p in d["paradas"]) for d in calles)])


def fotos_de_portada(momentos: list[dict], archivos: list[list]) -> list[Path]:
    """Las que pueden ir en la portada: sitios y cosas del caso, nunca una persona ni una imagen que solo ilustra."""
    return [Path(f) for m, grupo in zip(momentos, archivos) if "foto" in m and m.get("muestra") != "persona" and not m.get("ilustra") for f in grupo]


def pedir_la_portada(proyecto: Path, datos: dict, fotos: list[Path], con: str, horizontal: bool):
    """La portada con IA, si el usuario eligió con qué: con los colores de este caso y sus fotos de referencia."""
    a = datos["aspecto"]
    color, epoca = aspecto.COLORES[a["color"]], aspecto.EPOCAS[a["epoca"]]
    estilo = (f"Style: an investigator's desk seen from above under one lamp. Surface {color['mesa']}, papers {color['papel']}, one accent color "
              f"{color['acento']}; title in a font like {epoca['titulo']}. One object or place from the case. No people, no faces, no bodies, no blood, no weapons.")
    que = f"The video follows the open investigation «{datos['titulo']}». Use only the places and objects of the attached photos, and do not suggest who did it."
    return pedir_portada(proyecto, con, titulo_portada(datos["portada_titulo"]), estilo, que, fotos[:2], horizontal=horizontal, idioma="en" if datos.get("idioma") == "en" else "es-419")


def poner_portada(proyecto: Path, video: Path, datos: dict, hecha: Path | None, horizontal: bool, fondo: Path) -> Path | None:
    """En vertical, el primer cuadro del video; en horizontal, la miniatura (PORTADA.md). Sin una hecha, la de respaldo: el
    título en la letra del caso sobre su primera foto."""
    portada = proyecto / "portada.png"
    if hecha:
        shutil.copy2(hecha, portada)
    elif not portada.exists() or (proyecto / "portada.json").exists():  # la de respaldo se rehace; una puesta a mano, no
        a = datos["aspecto"]
        epoca = aspecto.EPOCAS[a["epoca"]]
        titulo = titulo_portada(datos["portada_titulo"])
        subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), str(fondo), str(portada), "--titulo", titulo.upper() if epoca["mayus"] else titulo,
                        "--fuente", str(FUENTES / aspecto.FUENTES[epoca["titulo"]][0]), "--color", aspecto.COLORES[a["color"]]["vivo"],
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
    for f in [*(proyecto / "out").glob("_*"), *(proyecto / "work").glob("ambiente-*.wav"), proyecto / "revision" / "mezcla.wav"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision", "portada"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "public/material", "portada"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def hacer(proyecto: Path, solo_revisa: bool = False, formato: str | None = None, nombre: str | None = None, imagenes: str | None = None) -> None:
    if formato not in (None, *FORMATOS):
        sys.exit('✗ --formato es "vertical" u "horizontal".')
    if not hechos.los_pide(proyecto):
        sys.exit("✗ Este proyecto es de antes y se hace con `escenas.json`. Para un caso con `expediente.json`, crea otro con nuevo.py "
                 "y pasa ahí el guion; este se queda como está.")
    leido, errores = revisar(proyecto, formato)
    if errores:
        sys.exit("✗ El caso:\n  " + "\n  ".join(errores))
    datos, formato, version = leido["datos"], leido["formato"], leido["version"]
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}")
    monetizar.comprobar(proyecto, datos, formato == "vertical", palabras=sum(len(p["texto"].split()) for p in leido["partes"]))
    if solo_revisa:
        print("✓ el caso está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return

    ancho, alto = FORMATOS[formato]
    horizontal, personas = ancho > alto, datos.get("personas") or {}
    reloj = Reloj(proyecto)
    for d in ("out", "revision", "public"):
        (proyecto / d).mkdir(exist_ok=True)
    piezas(proyecto)
    if not (proyecto / "node_modules" / "remotion").is_dir():
        modulos(proyecto)

    reloj.paso("voz…")
    voz = la_voz(proyecto)
    hablado = duracion(voz)
    total = hablado + COLA
    reloj.nota("voz", f"{hablado:.1f} s")

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))

    reloj.paso("momentos…")
    momentos_t = tiempos_de_escenas(leido["momentos"], segmentos, hablado, de="expediente.json")
    if malos := ritmo_de_la_voz(momentos_t, version, hablado, rango(datos, version)):
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(malos))

    momentos_t[-1]["t1"] = total
    habla = palabras_tiempo(segmentos, 0.0)
    expediente.poner_entradas(momentos_t, habla, datos)

    reloj.paso("material…")
    registro: dict = {}
    pedidos = [archivos_de(m, personas) for m in momentos_t]
    casa = proyecto / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    try:
        archivos = [traer_items(proyecto, p, k, casa, registro) for k, p in enumerate(pedidos)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    anotar_fuentes(proyecto, registro, [str(i.get("foto", i.get("clip"))) for p in pedidos for i in p], leido["imagenes"])
    anotar_genericas(proyecto, [str(m.get("foto", m.get("clip"))) for m in momentos_t if m.get("ilustra")])
    anotar_dibujado(proyecto, momentos_t)
    if not registro:
        casa.rmdir()
    fotos = fotos_de_portada(momentos_t, archivos)
    con_ia = pedir_la_portada(proyecto, datos, fotos, con_imagenes(proyecto, imagenes), horizontal)

    reloj.paso("sonido…")
    if texturas.hay_numpy():
        poner_musica(proyecto, datos, total, tramos_de(momentos_t))
        cues = [(t, SFX / f"{n}.wav", g) for t, n, g in expediente.cues_de(momentos_t)] + cues_del_lugar(proyecto, datos, total)
        pistas = sonar(proyecto, voz, sorted(cues, key=lambda q: q[0]), total)
    else:
        print(SIN_NUMPY, flush=True)
        pistas = solo_la_voz(proyecto, voz, total)

    reloj.paso("edición…")
    subs = grupos_de_lineas(habla, expediente.estilo_de_subtitulos(datos["aspecto"]), ancho, alto)
    expediente.armar(momentos_t, archivos, proyecto, formato, datos, total, subs, pistas)
    # Las fotos y los clips que el usuario puso desde el Editor: si falta uno se para aquí, y FUENTES.md los nombra.
    cambiados.al_dia(proyecto)
    for aviso in escribir(proyecto, entradas_de(momentos_t) if version == "larga" else [], datos["titulo"], total):
        print(f"· Aviso: {aviso}", flush=True)

    reloj.paso("render…")
    nombre = nombre or re.sub(r"^crimen-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_crimen-{nombre}-video.mp4", f"_crimen-{nombre}.mp4", f"crimen-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Crimen", cuadros=BASE / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
               "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
    finally:
        candado.soltar(proyecto)

    reloj.paso("portada…")
    portada = poner_portada(proyecto, final, datos, esperar_portada(proyecto, con_ia, reloj.inicio, "la del arranque"), horizontal, fotos[0] if fotos else final)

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
    # Lo que `hacer.py` ya leyó, en su orden: el proyecto, si solo revisa, el formato, el nombre y con qué se hacen las imágenes.
    va, solo, *resto = sys.argv[1:]
    hacer(Path(va), solo == "revisa", *(r or None for r in resto))
