"""
Un análisis, del proyecto a `out/politica-<nombre>.mp4`, con el contrato del motor (`../video-base/MOTOR.md`). Lo llama
`hacer.py`, que es lo que se corre; los videos de antes, con sus fotos y titulares, no pasan por aquí.

Lo que el agente deja en el proyecto (SKILL.md dice cómo se escribe cada cosa):
- `fuentes/investigacion.md`: los hechos con sus fuentes, y de quién es cada imagen.
- `guion.md`: lo que se dice, en sus seis partes.
- `montaje.json`: qué se ve en cada palabra y cómo se ve este análisis.
- `fuentes/voz/*.wav`, masterizada (VOZ.md); `public/musica.mp3`, opcional.

`--revisa` lo comprueba todo en segundos, sin red, ni voz, ni render. Lo demás sale solo: la transcripción, los tiempos, el
material, el sonido, la edición, el render por partes de un minuto, la portada (dentro del video en vertical; la miniatura
en horizontal), `capitulos.txt` para la descripción de YouTube (en la larga) y la hoja de cuadros.
"""

import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
BASE = SKILL.parent / "video-base" / "scripts"
sys.path.append(str(SKILL / "scripts"))  # al final: hacer.py importa este
sys.path.append(str(SKILL / "components"))
sys.path.append(str(BASE))
import analisis  # noqa: E402
import aspecto  # noqa: E402
import cambiados  # noqa: E402
import candado  # noqa: E402
import monetizar  # noqa: E402
import plantilla  # noqa: E402
from bancos import Falla, anotar_compuestos, anotar_genericas, fuentes_md, traer_items  # noqa: E402
from capitulos import escribir  # noqa: E402
from espacio import comprobar_disco  # noqa: E402
from hermit import duracion, ffmpeg, transcribir  # noqa: E402
from momentos import Reloj, con_imagenes, esperar_portada, hoja, palabras_de, pedir_portada, segmentos_de, tiempos_de_escenas, titulo_portada  # noqa: E402
from narracion import corregir, la_voz, sonar  # noqa: E402
from nuevo import modulos, piezas  # noqa: E402
from partes import dibujar  # noqa: E402
from revisar import FORMATOS, archivos_de, entradas_de, golpes, hechos_de, por_escenas, revisar, ritmo_de_la_voz, tratamiento_de, trozos  # noqa: E402
from subtitulos import palabras_tiempo  # noqa: E402

SFX, MESA = SKILL / "sfx", SKILL / "assets" / "mesa"  # `mesa`: el papel, el sello, la moneda… de este estilo
FUENTES = SKILL.parent / "video-base" / "assets" / "fonts"


# Lo que queda la última imagen cuando la voz termina, y lo que tarda en apagarse la música, en segundos.
COLA, APAGA = 1.4, 1.2


def con_tiempos(escenas: list[dict], segmentos: list[dict], total: float) -> list[dict]:
    """Cada escena con su `t0` y su `t1`, y en `golpes`, el segundo en que entra cada una de sus partes con `palabra` (None, las
    que entran solas)."""
    van, de = golpes(escenas)
    try:
        tiempos = tiempos_de_escenas(van, segmentos, total, de="montaje.json")
    except SystemExit as e:
        sys.exit(por_escenas(str(e), escenas, de))
    fuera = [{**e, "golpes": [None] * len(trozos(e))} for e in escenas]
    for x, (k, j) in zip(tiempos, de):
        if j is None:
            fuera[k]["t0"] = x["t0"]
        else:
            fuera[k]["golpes"][j] = x["t0"]
    for k, e in enumerate(fuera):
        e["t1"] = max(e["t0"] + 0.3, fuera[k + 1]["t0"] if k + 1 < len(fuera) else total)
        if (t := tratamiento_de(e)) in ("version", "declaracion", "documento") and (cuando := cuando_la_dice(e[t].get("marca") or e[t].get("texto") or "", e["t0"], e["t1"], segmentos)) is not None:
            e["t_cita"] = cuando
    return fuera


def cuando_la_dice(cita: str, t0: float, t1: float, segmentos: list[dict]) -> float | None:
    """El segundo en que la voz empieza una cita, por sus tres primeras palabras seguidas; None si la cuenta de otra manera."""
    dichas = [(i, p) for i, _, w in palabras_tiempo(segmentos, 0.0) if t0 <= i < t1 for p in palabras_de(w)]
    empieza = palabras_de(cita)[:3]
    return next((dichas[n][0] for n in range(len(dichas) - len(empieza) + 1) if empieza and [p for _, p in dichas[n:n + len(empieza)]] == empieza), None)


def anotar_fuentes(proyecto: Path, registro: dict, usadas: list[str], imagenes: dict, pruebas: list, sin_numero: list = ()) -> None:
    """FUENTES.md: la licencia de lo que se bajó de los bancos, de quién es cada imagen que ya estaba en el proyecto y las
    fuentes de cada prueba con el número que lleva en pantalla, y las de `sin_numero`, para la descripción del video."""
    archivo = proyecto / "FUENTES.md"
    archivo.unlink(missing_ok=True)
    fuentes_md(proyecto, registro)
    propias = [f"| `{r}` | {imagenes[r].replace('|', '/')} |" for r in dict.fromkeys(usadas) if r in imagenes]
    trozos_ = [archivo.read_text(encoding="utf-8").rstrip() if archivo.exists() else "# Fuentes"]
    if propias:
        trozos_.append("| Imagen del proyecto | De quién es |\n|---|---|\n" + "\n".join(propias))
    trozos_.append("## Las pruebas, para la descripción\n\n" + "\n".join([f"- Prueba {n}: {f}" for n, h in enumerate(pruebas, 1) for f in h.fuentes] + [f"- {f}" for h in sin_numero for f in h.fuentes]))
    archivo.write_text("\n\n".join(trozos_) + "\n", encoding="utf-8", newline="\n")


def pedir_la_portada(proyecto: Path, datos: dict, archivos: list[list[Path]], con: str, horizontal: bool):
    """La portada con IA, si el usuario eligió con qué: con los colores de este análisis y sin la cara de nadie."""
    a = datos["aspecto"]
    color = aspecto.COLORES[a["color"]]
    fotos = [f for grupo in archivos for f in grupo][:2]
    estilo = (f"Style: the cover of a serious public-affairs report. Background {color['fondo']}, one accent color {color['acento']}, text "
              f"{color['letra']}; title in a heavy font like {aspecto.DISENOS[a['diseno']]['titulo']}. One strong object from the story (a document, a "
              "building, a road, a bill). No flags, no party logos, and do not draw any real person's face.")
    que = f"The video is a fact-based analysis titled «{datos['titulo']}». It does not take sides or accuse anyone."
    return pedir_portada(proyecto, con, titulo_portada(datos["portada_titulo"]), estilo, que, fotos, horizontal=horizontal)


def fondo_de_portada(proyecto: Path, datos: dict, escenas: list[dict], archivos: list[list[Path]], horizontal: bool) -> Path:
    """Sobre qué va el título de la portada de respaldo: la primera foto del hecho o, sin ella, la primera prueba en la mesa de este
    diseño."""
    for e, grupo in zip(escenas, archivos):
        if "foto" in e and grupo:
            return Path(grupo[0])
    w, h = (1280, 720) if horizontal else (1080, 1920)
    pagina, destino = proyecto / "revision" / "_fondo-portada.html", proyecto / "revision" / "_fondo-portada.png"
    pagina.write_text(analisis.fondo_de_portada(datos["aspecto"], escenas, w, h), encoding="utf-8", newline="\n")
    subprocess.run(["node", str(SKILL / "scripts" / "captura.mjs"), str(pagina), str(destino), str(w), str(h)], cwd=proyecto, check=False)
    pagina.unlink()
    return destino


def sonido_de(nombre: str) -> Path:
    propio = MESA / f"{nombre}.wav"
    return propio if propio.exists() else SFX / propio.name


def poner_portada(proyecto: Path, video: Path, datos: dict, hecha: Path | None, horizontal: bool, fondo) -> Path | None:
    """En vertical, el primer cuadro del video; en horizontal, la miniatura (PORTADA.md). Sin una hecha, la de respaldo: el
    título en la letra del análisis."""
    portada = proyecto / "portada.png"
    if hecha:
        shutil.copy2(hecha, portada)
    elif not portada.exists() or (proyecto / "portada.json").exists():  # la de respaldo se rehace; una puesta a mano, no
        diseno = aspecto.DISENOS[datos["aspecto"]["diseno"]]
        titulo = titulo_portada(datos["portada_titulo"])
        subprocess.run(["node", str(BASE / "portada_sin_ia.mjs"), str(fondo()), str(portada), "--titulo", titulo.upper() if diseno["mayus"] else titulo,
                        "--fuente", str(FUENTES / aspecto.FUENTES[diseno["titulo"]][0]), "--color", aspecto.COLORES[datos["aspecto"]["color"]]["vivo"],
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
    for f in [*(proyecto / "out").glob("_*"), proyecto / "revision" / "mezcla.wav", proyecto / "revision" / "_fondo-portada.png"]:
        f.unlink(missing_ok=True)
    for carpeta in ("fuentes", "public", "revision"):
        for f in (proyecto / carpeta).rglob("*.huella"):
            f.unlink(missing_ok=True)
    for d in ("work", "public/material"):
        try:
            (proyecto / d).rmdir()  # solo si quedó vacía
        except OSError:
            pass


def apagar(proyecto: Path, pistas: dict, total: float) -> None:
    """El final: la música se apaga con la última imagen en vez de cortarse, en la mezcla y en su pista del Editor."""
    entera, baja = proyecto / "public" / "sonido.wav", proyecto / "revision" / "mezcla.wav"
    ffmpeg("-i", str(entera), "-af", f"afade=t=out:st={total - APAGA:.3f}:d={APAGA}", "-c:a", "pcm_s16le", str(baja))
    os.replace(baja, entera)
    if ganancias := (pistas.get("musica") or {}).get("ganancia"):
        pistas["musica"]["ganancia"] = [round(g * max(0.0, min(1.0, (total - n * 0.05) / APAGA)), 4) for n, g in enumerate(ganancias)]


def analizar(proyecto: Path, formato: str | None = None, nombre: str | None = None, imagenes: str | None = None, revisa: bool = False) -> None:
    leido, errores = revisar(proyecto, formato)
    if leido.get("se_mide"):
        errores += analisis.no_caben(leido)
    if errores:
        sys.exit("✗ El análisis:\n  " + "\n  ".join(errores))
    for aviso in leido["avisos"]:
        print(f"· Aviso: {aviso}")
    datos, formato, version = leido["datos"], leido["formato"], leido["version"]
    monetizar.comprobar(proyecto, datos, formato == "vertical", palabras=leido["palabras"])
    if revisa:
        print("✓ el análisis está bien: ya puedes pedir la voz y lanzar hacer.py de fondo")
        return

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
    hablado = duracion(voz)
    # La pregunta se queda un momento cuando la voz termina, sin pasar del tope de lo que monetiza.
    total = hablado + (max(0.0, min(COLA, monetizar.SEGUNDOS[1] - 0.2 - hablado)) if datos.get("monetizar") else COLA)
    reloj.nota("voz", f"{hablado:.1f} s")

    reloj.paso("transcripción…")
    segmentos = corregir(segmentos_de(voz, proyecto / "revision" / "transcripcion.json", transcribir, reloj), datos.get("corrige"))

    reloj.paso("escenas…")
    escenas_t = con_tiempos(leido["escenas"], segmentos, total)
    if malos := ritmo_de_la_voz(escenas_t, leido, hablado):
        sys.exit("✗ Con la voz de verdad:\n  " + "\n  ".join(malos))

    reloj.paso("material…")
    registro: dict = {}
    pedidos = [archivos_de(e) for e in escenas_t]
    casa = proyecto / "fuentes" / "material"
    casa.mkdir(parents=True, exist_ok=True)
    try:
        archivos = [traer_items(proyecto, p, k, casa, registro) for k, p in enumerate(pedidos)]
    except Falla as f:
        sys.exit(f"✗ {f}")
    numerados = analisis.numeracion(escenas_t)
    anotar_fuentes(proyecto, registro, [i["foto"] for p in pedidos for i in p], leido["imagenes"],
                   [leido["hechos"][h] for h in numerados], [leido["hechos"][h] for h in dict.fromkeys(i for e in escenas_t for i in hechos_de(e)) if h not in numerados])
    anotar_genericas(proyecto, *([e["foto"]["archivo"] for e in escenas_t if "foto" in e and e["foto"].get("ilustra") == v] for v in (True, "ia")))
    anotar_compuestos(proyecto, [f"{d['emisor']}, {d['pagina']}, {d['fecha']}" for e in escenas_t if (d := e.get("documento")) and not d.get("foto")])
    # Lo que puede ir en la portada: ni una imagen que no es la del hecho ni una hecha con IA.
    del_hecho = [[] if "foto" in e and e["foto"].get("ilustra") else grupo for e, grupo in zip(escenas_t, archivos)]
    con_ia = pedir_la_portada(proyecto, datos, del_hecho, con_imagenes(proyecto, imagenes), horizontal)

    reloj.paso("sonido…")
    pistas = sonar(proyecto, voz, [(t, sonido_de(n), g) for t, n, g in analisis.cues_de(escenas_t, leido)], total)
    apagar(proyecto, pistas, total)

    reloj.paso("edición…")
    plantilla.al_dia(proyecto, SKILL, "Politica.tsx")
    analisis.armar(escenas_t, archivos, proyecto, leido, total, analisis.lineas_de(palabras_tiempo(segmentos, 0.0), formato, datos["aspecto"]), pistas)
    # Las fotos que el usuario puso desde el Editor: si falta una se para aquí, y FUENTES.md las nombra.
    cambiados.al_dia(proyecto)
    for aviso in escribir(proyecto, entradas_de(escenas_t) if version == "larga" else [], datos["titulo"], total):
        print(f"· Aviso: {aviso}", flush=True)

    reloj.paso("render…")
    nombre = nombre or re.sub(r"^politica-", "", proyecto.name)
    mudo, tmp, final = (proyecto / "out" / f for f in (f"_politica-{nombre}-video.mp4", f"_politica-{nombre}.mp4", f"politica-{nombre}.mp4"))
    candado.tomar(proyecto)
    try:
        comprobar_disco(proyecto)
        dibujar(proyecto, mudo, "Politica", cuadros=BASE / "cuadros_render.cjs")
        ffmpeg("-i", str(mudo), "-i", str(proyecto / "public" / "sonido.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
               "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(tmp))
        os.replace(tmp, final)
    finally:
        candado.soltar(proyecto)

    reloj.paso("portada…")
    portada = poner_portada(proyecto, final, datos, esperar_portada(proyecto, con_ia, reloj.inicio, "la del arranque"), horizontal,
                            lambda: fondo_de_portada(proyecto, datos, escenas_t, del_hecho, horizontal))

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
